"""Deliverability: is this address real, and is this sender still trusted?

Two questions decide whether an email may leave the building, and both used to be
answered by hope:

  1. the address - syntax, MX, an optional live RCPT probe, role accounts, catch-alls,
     and the bounce history of that exact address;
  2. the sender - how many of its recent sends bounced, per sending domain, with a
     circuit breaker that stops a domain before it burns the reputation of the other
     nineteen.

One quota lives here too. The sequence sender and the Army both ask `quota(box)`, so
"5 to 10 a day per inbox" is one number, counted once, from the same ledger.

Nothing here sends mail. It only says yes or no, and why.
"""
import time

from . import config, db, mail, verify

DEFAULTS = {
    "smtp_probe": False,          # live RCPT check: accurate, but slow and often greylisted
    "recheck_days": 30,           # how long a verification answer stays good
    "window_days": 14,            # the reputation window
    "min_sends": 20,              # a domain needs this many sends before it can be judged
    "watch_rate": 0.03,           # 3%: watch, keep sending
    "throttle_rate": 0.05,        # 5%: cut the domain to throttle_cap a day per mailbox
    "throttle_min_sends": 25,
    "throttle_cap": 2,
    "hold_rate": 0.25,            # 25%: the domain is broken, stop it
    "hold_min_sends": 25,
    "hold_hours": 24,
    "mailbox_min_sends": 30,      # one bounce in ten sends is not a verdict
    "mailbox_pause_rate": 0.08,   # 8% on one mailbox over 30 sends: rest it
    "mailbox_pause_days": 2,
    "restore_days": 14,           # a rested mailbox may come back after this
    "restore_rate": 0.02,
    "strict_roles": False,        # block info@/sales@ unless they were found on the site
    "allow_catch_all": True,
}

ROLE_PREFIXES = verify.ROLE_PREFIXES


def settings():
    out = dict(DEFAULTS)
    out.update(config.load_settings().get("deliverability") or {})
    return out


def _now():
    return int(time.time())


def _day_start():
    return int(time.mktime(time.localtime()[:3] + (0, 0, 0, 0, 0, -1)))


def sender_domain(box):
    return ((box or {}).get("from_email") or "").strip().lower().rsplit("@", 1)[-1]


def is_role(address):
    local = (address or "").split("@", 1)[0].lower().split("+")[0]
    return local in ROLE_PREFIXES


def on_site(lead):
    """Was this address read from the company's own site? That is the best evidence there is."""
    lead = lead or {}
    return (str(lead.get("source") or "").lower() in ("site", "website", "crawl")
            or "site" in str(lead.get("verify_detail") or "").lower()
            or str(lead.get("email_source") or "").lower() == "site")


# ------------------------------------------------------------------ addresses
def _cached(address, days):
    row = db.one("SELECT * FROM email_checks WHERE address=?", (address,))
    if row and _now() - int(row.get("checked_ts") or 0) < days * 86400:
        return row
    return None


def _store(address, result, source):
    db.execute(
        "INSERT INTO email_checks (address, status, detail, mx, source, checked_ts) "
        "VALUES (?,?,?,?,?,?) ON CONFLICT(address) DO UPDATE SET status=excluded.status, "
        "detail=excluded.detail, mx=excluded.mx, source=excluded.source, "
        "checked_ts=excluded.checked_ts",
        (address, result.get("status") or "unknown", str(result.get("detail") or "")[:400],
         ",".join(result.get("mx") or [])[:400], source, _now()))


def check_address(address, refresh=False):
    """Verify one address, cached. Returns {address, status, detail, mx, cached}."""
    address = (address or "").strip().lower()
    s = settings()
    if not address:
        return {"address": "", "status": "invalid", "detail": "No address.", "mx": []}
    if not refresh:
        row = _cached(address, int(s.get("recheck_days") or 30))
        if row:
            return {"address": address, "status": row["status"], "detail": row["detail"],
                    "mx": [h for h in str(row["mx"] or "").split(",") if h], "cached": True,
                    "checked_ts": row["checked_ts"]}
    try:
        result = verify.verify(address, {"mx": True, "smtp_probe": bool(s.get("smtp_probe"))})
    except Exception as exc:                       # noqa: BLE001 - DNS is outside our control
        return {"address": address, "status": "unknown", "detail": "Check failed: %s" % exc,
                "mx": []}
    _store(address, result, "smtp" if s.get("smtp_probe") else "mx")
    result["address"] = address
    result["cached"] = False
    return result


def gate(address, lead=None, box=None):
    """May this address be mailed? Returns {ok, status, reason}."""
    address = (address or "").strip().lower()
    lead = lead or {}
    if not mail.valid_email(address):
        return {"ok": False, "status": "invalid", "reason": "Not a valid email address."}
    if db.is_suppressed(address):
        return {"ok": False, "status": "suppressed", "reason": "Address is on the suppression list."}
    if str(lead.get("status") or "") == "bounced":
        return {"ok": False, "status": "bounced", "reason": "This address already bounced."}
    result = check_address(address)
    status = str(result.get("status") or "unknown")
    detail = str(result.get("detail") or "")
    if status == "invalid":
        return {"ok": False, "status": status, "reason": detail or "The address does not exist."}
    if status == "risky" and is_role(address) and settings().get("strict_roles") and not on_site(lead):
        return {"ok": False, "status": status,
                "reason": "Role address (%s) that was not found on the company site." % detail}
    if status == "catch_all" and not settings().get("allow_catch_all"):
        return {"ok": False, "status": status, "reason": "Catch-all mailbox, refused by policy."}
    if status == "unknown" and not result.get("mx"):
        return {"ok": False, "status": status,
                "reason": "No mail server answered for this domain."}
    return {"ok": True, "status": status, "reason": detail or status}


def verify_list(addresses, limit=500):
    out = []
    for address in list(addresses)[:limit]:
        out.append(check_address(address))
        time.sleep(0.02)
    return out


# ------------------------------------------------------------------ senders
def _mailboxes_of(domain):
    return [row["id"] for row in db.rows(
        "SELECT id FROM mailboxes WHERE lower(substr(from_email, instr(from_email,'@')+1))=?",
        (domain,))]


def _window(ids, days):
    if not ids:
        return 0, 0
    marks = ",".join("?" for _ in ids)
    since = _now() - days * 86400
    sends = db.scalar("SELECT COUNT(*) FROM sends WHERE mailbox_id IN (%s) AND status='sent' "
                      "AND sent_ts>=?" % marks, tuple(ids) + (since,))
    bounces = db.scalar(
        "SELECT COUNT(DISTINCT r.lead_id) FROM replies r JOIN sends s ON s.lead_id=r.lead_id "
        "WHERE s.mailbox_id IN (%s) AND r.is_bounce=1 AND r.received_ts>=?" % marks,
        tuple(ids) + (since,))
    return int(sends or 0), int(bounces or 0)


def domain_health(domain, days=None):
    s = settings()
    days = int(days or s.get("window_days") or 14)
    row = db.one("SELECT * FROM sender_health WHERE domain=?", (domain,))
    sends, bounces = _window(_mailboxes_of(domain), days)
    rate = (bounces / float(sends)) if sends else 0.0
    state = (row or {}).get("state") or "ok"
    hold_until = int((row or {}).get("hold_until") or 0)
    if state == "hold" and hold_until and hold_until <= _now():
        state = "ok"                        # the hold expired; let the numbers decide again
        hold_until = 0
    # Proportional: a domain at 6% is slowed down, not switched off. Only a domain that
    # is genuinely broken (a quarter of its sends bouncing) stops, because a hold takes
    # every mailbox on it out of service and that is a big, visible decision.
    if sends >= int(s.get("hold_min_sends") or 50) and rate >= float(s.get("hold_rate") or 0.25):
        if state != "hold":
            hold_until = _now() + int(s.get("hold_hours") or 24) * 3600
            db.event("deliver_hold", "%s held at %.1f%% bounce over %d sends"
                     % (domain, rate * 100, sends))
        state = "hold"
    elif (sends >= int(s.get("throttle_min_sends") or 50)
          and rate >= float(s.get("throttle_rate") or 0.05)):
        state = "throttle"
        hold_until = 0
    elif sends >= int(s.get("min_sends") or 20) and rate >= float(s.get("watch_rate") or 0.03):
        state = "watch"
        hold_until = 0
    else:
        state = "ok"
        hold_until = 0
    note = ""
    if state == "hold":
        note = "%.1f%% bounce over %d sends - paused until %s" % (
            rate * 100, sends, time.strftime("%Y-%m-%d %H:%M", time.localtime(hold_until)))
    elif state == "throttle":
        note = ("%.1f%% bounce over %d sends - cut to %d a day per mailbox until it drops"
                % (rate * 100, sends, int(s.get("throttle_cap") or 2)))
    elif state == "watch":
        note = "%.1f%% bounce over %d sends - watch" % (rate * 100, sends)
    return {"domain": domain, "sends": sends, "bounces": bounces, "rate": rate,
            "state": state, "hold_until": hold_until, "note": note, "days": days}


def refresh(days=None):
    """Recompute every sending domain, apply the breaker, and rest the worst mailboxes."""
    s = settings()
    days = int(days or s.get("window_days") or 14)
    domains = [row["domain"] for row in db.rows(
        "SELECT DISTINCT lower(substr(from_email, instr(from_email,'@')+1)) AS domain "
        "FROM mailboxes WHERE from_email LIKE '%@%'")]
    saved = []
    for domain in domains:
        if not domain:
            continue
        health = domain_health(domain, days)
        db.execute(
            "INSERT INTO sender_health (domain, sends, bounces, rate, state, hold_until, note, updated_ts) "
            "VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(domain) DO UPDATE SET sends=excluded.sends, "
            "bounces=excluded.bounces, rate=excluded.rate, state=excluded.state, "
            "hold_until=excluded.hold_until, note=excluded.note, updated_ts=excluded.updated_ts",
            (domain, health["sends"], health["bounces"], health["rate"], health["state"],
             health["hold_until"], health["note"], _now()))
        saved.append(health)
    rested = rest_mailboxes()
    restored = restore_mailboxes()
    return {"ok": True, "domains": saved, "rested": rested, "restored": restored,
            "held": [d["domain"] for d in saved if d["state"] == "hold"]}


def hold_reason(box):
    domain = sender_domain(box)
    if not domain:
        return ""
    row = db.one("SELECT * FROM sender_health WHERE domain=?", (domain,))
    if row and row.get("state") == "hold" and int(row.get("hold_until") or 0) > _now():
        return "Sender domain %s is on a deliverability hold (%s)." % (
            domain, row.get("note") or "too many bounces")
    return ""


def _bad_box(s, sends, rate):
    """Is one mailbox's own record bad enough to rest it?

    One bounce in ten sends is noise. Three in thirty is a pattern, and a mailbox that
    bounces one in five of its first ten sends is dead on arrival.
    """
    if sends >= int(s.get("mailbox_min_sends") or 30) and rate >= float(s.get("mailbox_pause_rate") or 0.08):
        return True
    return sends >= 10 and rate >= 0.20


def rest_mailboxes(days=None):
    """Rest one mailbox whose own bounce rate is far above the domain's."""
    s = settings()
    days = int(days or s.get("window_days") or 14)
    rested = 0
    for box in db.rows("SELECT * FROM mailboxes WHERE active=1"):
        sends, bounces = _window([box["id"]], days)
        rate = (bounces / float(sends)) if sends else 0.0
        if sends < 10:
            continue
        db.execute("UPDATE mailboxes SET bounce_rate=? WHERE id=?", (rate, box["id"]))
        if not _bad_box(s, sends, rate):
            continue
        until = _now() + int(s.get("mailbox_pause_days") or 3) * 86400
        db.execute("UPDATE mailboxes SET active=0, health_state='resting', paused_until=?, "
                   "bench_reason=? WHERE id=?",
                   (until, "%.0f%% bounce over %d sends" % (rate * 100, sends), box["id"]))
        db.event("deliver_rest", "%s rested: %.0f%% bounce over %d sends"
                 % (box.get("from_email"), rate * 100, sends))
        rested += 1
    return rested


def check_mailbox(box_id, days=None):
    """One mailbox, after a bounce: rest it now if its own rate crossed the line."""
    s = settings()
    days = int(days or s.get("window_days") or 14)
    box = db.one("SELECT * FROM mailboxes WHERE id=?", (int(box_id or 0),))
    if not box:
        return {"ok": False, "error": "No such mailbox."}
    sends, bounces = _window([box["id"]], days)
    rate = (bounces / float(sends)) if sends else 0.0
    db.execute("UPDATE mailboxes SET bounce_rate=? WHERE id=?", (rate, box["id"]))
    rested = False
    if int(box.get("active") or 0) and _bad_box(s, sends, rate):
        until = _now() + int(s.get("mailbox_pause_days") or 3) * 86400
        db.execute("UPDATE mailboxes SET active=0, health_state='resting', paused_until=?, "
                   "bench_reason=? WHERE id=?",
                   (until, "%.0f%% bounce over %d sends" % (rate * 100, sends), box["id"]))
        db.event("deliver_rest", "%s rested after a bounce: %.0f%% over %d"
                 % (box.get("from_email"), rate * 100, sends))
        rested = True
    return {"ok": True, "mailbox": box["from_email"], "sends": sends, "bounces": bounces,
            "rate": rate, "rested": rested}


def restore_mailboxes(days=None):
    """Bring back a mailbox that was rested or benched, once its record is clean again."""
    s = settings()
    days = int(days or s.get("window_days") or 14)
    restored = 0
    for box in db.rows("SELECT * FROM mailboxes WHERE active=0 AND "
                       "(health_state IN ('resting','benched') OR bench_reason<>'')"):
        paused = int(box.get("paused_until") or 0)
        if paused and paused > _now():
            continue
        since = int(box.get("restored_ts") or box.get("last_test_ts") or 0)
        if since and _now() - since < int(s.get("restore_days") or 14) * 86400:
            continue
        sends, bounces = _window([box["id"]], days)
        rate = (bounces / float(sends)) if sends else 0.0
        if sends >= 5 and rate > float(s.get("restore_rate") or 0.02):
            continue
        if not str(box.get("smtp_host") or "").strip():
            continue
        db.execute("UPDATE mailboxes SET active=1, health_state='ok', bench_reason='', "
                   "paused_until=0, restored_ts=?, bounce_rate=? WHERE id=?",
                   (_now(), rate, box["id"]))
        db.execute("UPDATE soldiers SET state='training', updated_ts=? WHERE mailbox_id=? "
                   "AND state='benched'", (_now(), box["id"]))
        db.event("deliver_restore", "%s restored (%.1f%% bounce)" % (box.get("from_email"), rate * 100))
        restored += 1
    return restored


# ------------------------------------------------------------------ the one quota
def cap(box):
    """The single sending rule: 5 to 10 a day per inbox, ramped in over two weeks."""
    row = db.one("SELECT state FROM sender_health WHERE domain=?", (sender_domain(box),)) or {}
    return _cap(box, row.get("state") or "ok")


def _cap(box, state="ok"):
    """cap() with the domain's state already in hand, for callers that loop over boxes."""
    box = box or {}
    # The mailbox's own limit is the ceiling; warming up and a throttled domain only lower it,
    # so a box deliberately set to 2 a day is never pushed to 5.
    limit = max(1, min(10, int(box.get("daily_limit") or 5)))
    start = int(box.get("warmup_start_ts") or box.get("created_ts") or 0)
    base = limit
    if start:
        age_days = (_now() - start) / 86400.0
        if age_days < 7:
            base = min(5, limit)
        elif age_days < 14:
            base = min(7, limit)
    if state == "throttle":
        base = min(base, max(1, int(settings().get("throttle_cap") or 2)))
    return base


def warmup_stage(box):
    start = int((box or {}).get("warmup_start_ts") or (box or {}).get("created_ts") or 0)
    if not start:
        return 2
    age = (_now() - start) / 86400.0
    return 0 if age < 7 else (1 if age < 14 else 2)


def used_today(box_id):
    return int(db.scalar("SELECT COUNT(*) FROM sends WHERE mailbox_id=? AND status='sent' "
                         "AND sent_ts>=?", (box_id, _day_start())) or 0)


def quota(box):
    box = box or {}
    cap_value = cap(box)
    used = used_today(box.get("id") or 0)
    return {"cap": cap_value, "used": used, "left": max(0, cap_value - used),
            "warmup_stage": warmup_stage(box), "state": box.get("health_state") or "ok",
            "paused_until": int(box.get("paused_until") or 0)}


def can_send(box):
    """Every sender asks this before writing a row. Returns (ok, reason)."""
    box = box or {}
    if not int(box.get("active") or 0):
        return False, "Mailbox is switched off."
    if int(box.get("paused_until") or 0) > _now():
        return False, "Mailbox is resting until %s." % time.strftime(
            "%Y-%m-%d %H:%M", time.localtime(int(box["paused_until"])))
    reason = hold_reason(box)
    if reason:
        return False, reason
    if quota(box)["left"] <= 0:
        return False, "Mailbox reached its daily limit (%d)." % cap(box)
    return True, ""


def reserve(box, record):
    """Insert the send row and count the quota in one transaction. None = no room."""
    box = box or {}

    def action(conn):
        conn.execute("BEGIN IMMEDIATE")
        used = conn.execute("SELECT COUNT(*) FROM sends WHERE mailbox_id=? AND sent_ts>=? "
                            "AND status IN ('sent','sending')",
                            (box.get("id") or 0, _day_start())).fetchone()[0]
        if used >= cap(box):
            return None
        keys = list(record.keys())
        cur = conn.execute("INSERT INTO sends (%s) VALUES (%s)" % (
            ",".join(keys), ",".join("?" for _ in keys)), [record[k] for k in keys])
        return cur.lastrowid

    return db.transaction(action)


# ------------------------------------------------------------------ state for the UI
def state(limit=40):
    s = settings()
    limit = max(1, int(limit or 40))
    domains = db.rows("SELECT * FROM sender_health ORDER BY rate DESC, sends DESC LIMIT ?",
                      (limit,))
    if not domains:
        refresh()
        domains = db.rows("SELECT * FROM sender_health ORDER BY rate DESC, sends DESC LIMIT ?",
                          (limit,))
    boxes = db.rows(
        "SELECT id, name, from_email, active, health_state, bounce_rate, paused_until, "
        "bench_reason, daily_limit, warmup_start_ts, created_ts FROM mailboxes "
        "ORDER BY active DESC, bounce_rate DESC LIMIT 200")
    for box in boxes:
        box["quota"] = quota(box)
    held = [d for d in domains if d.get("state") == "hold"]
    resting = [b for b in boxes if b.get("health_state") == "resting"]
    active = [b for b in boxes if int(b.get("active") or 0) and b.get("health_state") != "resting"]
    return {"ok": True, "settings": s, "domains": domains, "mailboxes": boxes,
            "held": len(held), "resting": len(resting), "active": len(active),
            "sends_today": sum(int((b.get("quota") or {}).get("used") or 0) for b in active),
            "cap_today": sum(int((b.get("quota") or {}).get("cap") or 0) for b in active),
            "warmup": {"new": sum(1 for b in active if (b.get("quota") or {}).get("warmup_stage") == 0),
                       "ramping": sum(1 for b in active if (b.get("quota") or {}).get("warmup_stage") == 1)},
            "sends_window": sum(int(d.get("sends") or 0) for d in domains),
            "bounces_window": sum(int(d.get("bounces") or 0) for d in domains)}
