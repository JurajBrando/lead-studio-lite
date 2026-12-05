"""The Director: the roles that run on their own, and the numbers they answer to.

One general agent with a hundred tools is a chat box. This is the layer above it: named
roles with their own instructions, their own tool list, a persisted run, a step and
time budget, and a schedule. The master delegates; the others watch one thing each.

Roles
  master        the interface - delegates, decides, reports
  prospector    keeps campaigns topped up with verified, never-contacted leads
  qa            reads drafts before a person approves them
  reply_desk    classifies replies and drafts the answers
  optimizer     weekly: what wins, what loses, with a confidence bound
  deliverability bounce rates, holds, warmup, restoring rested mailboxes
  reporter      the daily digest, in plain numbers

Everything factual is computed here, not asked of a model. The model is used for the
judgement parts only, and every run records what it did and what it cost.
"""
import json
import math
import time

from . import aicopy, config, db, deliver, replydesk

DEFAULTS = {
    "enabled": True,
    "max_steps": 6,
    "max_seconds": 240,
    "daily_runs": 24,
    "objective_cycles": 1,
    "auto_pause": False,          # the optimizer recommends; a person applies
    "digest_hour": 7,
    "optimizer_weekday": 0,       # Monday
}

ROLES = {
    "master": {
        "label": "Outbound Master",
        "tools": set(),
        "prompt": ("You are the Outbound Master. You do not write every email yourself: you "
                   "check the numbers, decide which desk should act, and say what you did. "
                   "When a job needs many steps, delegate it."),
    },
    "prospector": {
        "label": "Pipeline Desk",
        "tools": {"stats", "leads", "domains", "signals", "offers", "sequences", "jobs",
                  "run_job", "app_read", "routes", "delegate"},
        "prompt": ("You are the Pipeline Desk. Your job is one thing: keep the five offers fed "
                   "with leads that are new, verified and never contacted. Find the gaps "
                   "between approved leads and running enrollments, and say exactly which "
                   "job or filter closes each gap."),
    },
    "qa": {
        "label": "Cold Email QA",
        "tools": {"stats", "leads", "offers", "sequences", "app_read", "app_action", "routes"},
        "prompt": ("You are Cold Email QA. You read drafts and campaigns as an auditor: does the "
                   "first line contain a fact about this company, is there a link where there "
                   "must not be one, is the address real, is the lead suppressed, is the claim "
                   "one the offer can support. Name the specific defect, not a general worry."),
    },
    "reply_desk": {
        "label": "Reply Desk",
        "tools": {"stats", "leads", "offers", "inbox", "app_read", "app_action", "routes"},
        "prompt": ("You are the Reply Desk. Every reply is either a question to answer, an "
                   "objection to name, or a no. Say which replies are waiting, what each one "
                   "asked for, and what the answer should contain. Never promise anything the "
                   "offer data does not contain."),
    },
    "optimizer": {
        "label": "Optimizer Desk",
        "tools": {"stats", "sequences", "offers", "leads", "signals", "app_read", "routes"},
        "prompt": ("You are the Optimizer Desk. You compare sequences, angles, job titles and "
                   "industries on reply rate and positive reply rate, never on opens. A test "
                   "needs enough sends before it means anything; say when it does not. Name "
                   "what to switch off and what to try next, with the number behind it."),
    },
    "deliverability": {
        "label": "Deliverability Desk",
        "tools": {"stats", "app_read", "routes", "jobs", "run_job"},
        "prompt": ("You are the Deliverability Desk. You watch bounce rate per sending domain "
                   "and per mailbox, warmup age, and what is resting. A domain above 5% is a "
                   "problem today, not next week. Say which senders to rest and which are safe."),
    },
    "reporter": {
        "label": "Daily Report",
        "tools": {"stats", "app_read", "routes"},
        "prompt": ("You are the daily report. Write five short lines a busy person can read in "
                   "twenty seconds: what went out, what came back, what needs a decision today."),
    },
}

for _spec in ROLES.values():
    if not _spec["tools"]:
        _spec["tools"] = set(ROLES["master"]["tools"]) | {"stats", "app_read", "routes",
                                                          "delegate", "jobs", "run_job"}


def settings():
    out = dict(DEFAULTS)
    out.update(config.load_settings().get("director") or {})
    return out


def _now():
    return int(time.time())


def _day_start():
    return int(time.mktime(time.localtime()[:3] + (0, 0, 0, 0, 0, -1)))


def _kv(key, value=None):
    if value is None:
        row = db.one("SELECT value FROM app_kv WHERE key=?", (key,))
        return row["value"] if row else ""
    db.execute("INSERT INTO app_kv(key, value) VALUES(?,?) ON CONFLICT(key) DO UPDATE "
               "SET value=excluded.value", (key, str(value)))
    return str(value)


def runs_today(role=None):
    sql = "SELECT COUNT(*) FROM director_runs WHERE started_ts>=?"
    args = [_day_start()]
    if role:
        sql += " AND role=?"
        args.append(role)
    return int(db.scalar(sql, tuple(args)) or 0)


def budget():
    s = settings()
    return {"runs_today": runs_today(), "daily_runs": int(s.get("daily_runs") or 24),
            "left": max(0, int(s.get("daily_runs") or 24) - runs_today()),
            "ai_left": aicopy.budget_left(), "enabled": bool(s.get("enabled"))}


# ------------------------------------------------------------------ one role run
def run(role, task, trigger="manual", max_steps=0, extra=""):
    """Run one role once, with its own prompt, tools and budget, and keep the record."""
    from . import operator
    spec = ROLES.get(role) or ROLES["master"]
    s = settings()
    if not s.get("enabled") and trigger != "manual":
        return {"ok": False, "error": "The director is switched off in Settings."}
    if budget()["left"] <= 0 and trigger != "manual":
        return {"ok": False, "error": "Daily director budget reached."}
    steps = max(1, min(12, int(max_steps or s.get("max_steps") or 6)))
    started = _now()
    run_id = db.insert("director_runs", {"role": role, "objective_id": 0, "trigger": trigger,
                                         "status": "running", "started_ts": started})
    prompt = spec["prompt"] + ("\n\n" + extra if extra else "")
    try:
        result = operator.run(task, max_steps=steps, extra_system=prompt,
                              allow=set(spec["tools"]) or None)
    except Exception as exc:                       # noqa: BLE001 - a role never kills the app
        db.update("director_runs", run_id, {"status": "failed", "error": str(exc)[:500],
                                            "finished_ts": _now()})
        return {"ok": False, "error": str(exc), "run": run_id}
    called = result.get("steps") or []
    status = "ok" if result.get("ok") else "failed"
    db.update("director_runs", run_id, {
        "status": status, "steps": len(called),
        "result": str(result.get("answer") or result.get("error") or "")[:8000],
        "error": "" if result.get("ok") else str(result.get("error") or "")[:500],
        "finished_ts": _now()})
    return {"ok": bool(result.get("ok")), "run": run_id, "role": role,
            "answer": result.get("answer") or "", "error": result.get("error") or "",
            "steps": called}


# ------------------------------------------------------------------ facts
def _seq_stats(days=14):
    since = _now() - int(days) * 86400
    rows = db.rows(
        "SELECT e.sequence_id, s.name AS sequence, COUNT(*) AS sends, "
        "SUM(CASE WHEN s.opened_ts>0 THEN 1 ELSE 0 END) AS opens, "
        "SUM(CASE WHEN s.clicked_ts>0 THEN 1 ELSE 0 END) AS clicks "
        "FROM sends s JOIN enrollments e ON e.id=s.enrollment_id "
        "LEFT JOIN sequences s2 ON s2.id=e.sequence_id "
        "LEFT JOIN sequences s ON s.id=e.sequence_id "
        "WHERE s.status='sent' AND s.sent_ts>=? GROUP BY e.sequence_id ORDER BY sends DESC",
        (since,))
    out = []
    for row in rows:
        replies = db.scalar(
            "SELECT COUNT(DISTINCT r.lead_id) FROM replies r JOIN enrollments e ON e.lead_id=r.lead_id "
            "WHERE e.sequence_id=? AND r.is_bounce=0 AND r.received_ts>=?",
            (row["sequence_id"], since))
        positives = db.scalar(
            "SELECT COUNT(DISTINCT r.lead_id) FROM replies r JOIN enrollments e ON e.lead_id=r.lead_id "
            "WHERE e.sequence_id=? AND r.is_bounce=0 AND r.class='positive' AND r.received_ts>=?",
            (row["sequence_id"], since))
        bounces = db.scalar(
            "SELECT COUNT(DISTINCT r.lead_id) FROM replies r JOIN enrollments e ON e.lead_id=r.lead_id "
            "WHERE e.sequence_id=? AND r.is_bounce=1 AND r.received_ts>=?", (row["sequence_id"], since))
        sends = int(row["sends"] or 0)
        row["replies"] = int(replies or 0)
        row["positives"] = int(positives or 0)
        row["bounces"] = int(bounces or 0)
        row["reply_rate"] = (row["replies"] / float(sends)) if sends else 0.0
        row["positive_rate"] = (row["positives"] / float(sends)) if sends else 0.0
        row["bounce_rate"] = (row["bounces"] / float(sends)) if sends else 0.0
        row["wilson"] = wilson(row["positives"], sends)
        out.append(row)
    return out


def wilson(successes, total, z=1.96):
    """The lower bound of the reply rate: a test with 3 sends is not a result."""
    if not total:
        return 0.0
    p = float(successes) / total
    denom = 1 + z * z / total
    centre = p + z * z / (2 * total)
    spread = z * math.sqrt((p * (1 - p) + z * z / (4 * total)) / total)
    return max(0.0, (centre - spread) / denom)


def optimizer(days=14, apply=False, min_sends=120):
    """Compare the sequences on evidence, and name the losers."""
    rows = _seq_stats(days)
    judged = [r for r in rows if int(r["sends"] or 0) >= int(min_sends)]
    judged.sort(key=lambda r: (-r["wilson"], -r["sends"]))
    losers = [r for r in judged if r["positives"] == 0 and r["wilson"] < 0.005]
    winners = judged[:3]
    applied = []
    if apply and settings().get("auto_pause"):
        for row in losers:
            db.execute("UPDATE sequences SET active=0, updated_ts=? WHERE id=?",
                       (_now(), row["sequence_id"]))
            db.event("optimizer_pause", "%s paused: 0 positives in %d sends"
                     % (row["sequence"], row["sends"]))
            applied.append(row["sequence_id"])
    note = ("%d sequences with at least %d sends. Best: %s (%.1f%% positive, %.1f%% reply). "
            "No positive reply in the window: %s." % (
                len(judged), int(min_sends),
                winners[0]["sequence"] if winners else "none",
                (winners[0]["positive_rate"] * 100) if winners else 0.0,
                (winners[0]["reply_rate"] * 100) if winners else 0.0,
                ", ".join(r["sequence"] for r in losers[:5]) or "none"))
    db.insert("director_notes", {"role": "optimizer", "kind": "optimizer",
                                 "body": note[:4000], "created_ts": _now()})
    return {"ok": True, "rows": rows, "judged": judged, "winners": winners,
            "losers": losers, "applied": applied, "note": note,
            "auto_pause": bool(settings().get("auto_pause"))}


# ------------------------------------------------------------------ the digest
def digest():
    """Yesterday in numbers, today's decisions, and the state of every desk."""
    now = _now()
    start = _day_start()
    y0 = start - 86400
    sent_y = int(db.scalar("SELECT COUNT(*) FROM sends WHERE status='sent' AND sent_ts>=? AND sent_ts<?",
                           (y0, start)) or 0)
    sent_t = int(db.scalar("SELECT COUNT(*) FROM sends WHERE status='sent' AND sent_ts>=?",
                           (start,)) or 0)
    bounces_y = int(db.scalar("SELECT COUNT(*) FROM replies WHERE is_bounce=1 AND received_ts>=? "
                              "AND received_ts<?", (y0, start)) or 0)
    replies_y = int(db.scalar("SELECT COUNT(*) FROM replies WHERE is_bounce=0 AND received_ts>=? "
                              "AND received_ts<?", (start - 86400, start)) or 0)
    interested = int(db.scalar("SELECT COUNT(*) FROM leads WHERE status='interested'") or 0)
    pending_drafts = int(db.scalar("SELECT COUNT(*) FROM army_drafts WHERE status='pending'") or 0)
    reply_drafts = int(db.scalar("SELECT COUNT(*) FROM reply_drafts WHERE status='pending'") or 0)
    unread = int(db.scalar("SELECT COUNT(*) FROM replies WHERE is_bounce=0 AND seen=0") or 0)
    real = len(replydesk.queue(200)["queue"])
    held = [row["domain"] for row in db.rows(
        "SELECT domain FROM sender_health WHERE state='hold' ORDER BY rate DESC")]
    resting = int(db.scalar("SELECT COUNT(*) FROM mailboxes WHERE health_state='resting'") or 0)
    rate = (bounces_y / float(sent_y)) if sent_y else 0.0
    usage = aicopy.usage(1)
    lines = [
        "Sent yesterday: %d · today so far: %d" % (sent_y, sent_t),
        "Bounced yesterday: %d (%.1f%%) · replies: %d" % (bounces_y, rate * 100, replies_y),
        "Waiting on you: %d draft(s), %d reply draft(s), %d real conversation(s) of %d unread"
        % (pending_drafts, reply_drafts, real, unread),
        "Interested leads: %d · mailboxes resting: %d" % (interested, resting),
        "Sending domains on hold: %s" % (", ".join(held) if held else "none"),
        "AI calls today: %d of %d" % (usage["calls_today"], usage["budget"]),
    ]
    body = "\n".join(lines)
    db.insert("director_notes", {"role": "reporter", "kind": "digest",
                                 "body": body, "created_ts": now})
    db.event("digest", body.replace("\n", " | ")[:500])
    return {"ok": True, "body": body, "lines": lines, "sent_yesterday": sent_y,
            "sent_today": sent_t, "bounces_yesterday": bounces_y, "reply_rate": rate,
            "pending_drafts": pending_drafts, "reply_drafts": reply_drafts,
            "unread": unread, "held": held, "resting": resting,
            "interested": interested, "ai": usage}


def notes(kind="digest", limit=10):
    return db.rows("SELECT * FROM director_notes WHERE kind=? ORDER BY id DESC LIMIT ?",
                   (kind, max(1, int(limit))))


# ------------------------------------------------------------------ QA before approval
SPAM_WORDS = ("guaranteed", "100% free", "act now", "risk-free", "no obligation",
              "limited time", "click here", "buy now", "make money fast", "urgent")


def qa_draft(draft):
    """The checks a person would make in ten seconds, made in a millisecond."""
    issues = []
    body = str(draft.get("body") or "")
    subject = str(draft.get("subject") or "")
    if draft.get("kind") == "send":
        from . import army
        keep = ""
        if army.settings().get("first_email_link"):
            offer = db.one("SELECT affiliate_url FROM offers WHERE id=?",
                           (int(draft.get("offer_id") or 0),)) or {}
            keep = str(offer.get("affiliate_url") or "")
        if army._strip_links(body, keep) != body:
            issues.append("a link in a first email")
    if len(subject) > 90:
        issues.append("subject is %d characters" % len(subject))
    if not subject.strip():
        issues.append("no subject")
    if len(body) < 180:
        issues.append("body is only %d characters" % len(body))
    low = body.lower()
    for word in SPAM_WORDS:
        if word in low:
            issues.append("spam phrase: %s" % word)
    from . import learning
    offer_name = ""
    if draft.get("offer_id"):
        row = db.one("SELECT name FROM offers WHERE id=?", (int(draft["offer_id"]),)) or {}
        offer_name = row.get("name") or ""
    for violation in learning.enforce(body, offer_name)["violations"]:
        issues.append(violation)
    lead = db.one("SELECT * FROM leads WHERE id=?", (int(draft.get("lead_id") or 0),))
    if lead:
        verdict = deliver.gate(lead.get("email"), lead)
        if not verdict["ok"]:
            issues.append("address: " + verdict["reason"])
        company = (lead.get("company") or "").strip().lower()
        if company and company not in low and company.split()[0] not in low:
            issues.append("the company is never named")
    return issues


def qa_sweep(limit=60):
    """Read the drafts waiting for approval and flag the ones a person should not send."""
    rows = db.rows("SELECT * FROM army_drafts WHERE status IN ('pending','approved') "
                   "ORDER BY id DESC LIMIT ?", (max(1, int(limit)),))
    flagged = []
    for draft in rows:
        issues = qa_draft(draft)
        error = ("QA: " + "; ".join(issues))[:300] if issues else ""
        if error != (draft.get("error") or ""):
            db.update("army_drafts", draft["id"], {"error": error})
        if issues:
            flagged.append({"id": draft["id"], "to": draft.get("to_email"), "issues": issues})
    return {"ok": True, "checked": len(rows), "flagged": len(flagged), "items": flagged}


# ------------------------------------------------------------------ the clock
def tick(trigger="worker"):
    """What runs by itself. Cheap to call often: every part has its own last-run mark."""
    s = settings()
    if not s.get("enabled"):
        return {"ok": True, "skipped": "director off"}
    done = []
    now = _now()
    # 1. reply desk classification, small and often
    last = int(_kv("director_reply_ts") or 0)
    if now - last >= 600:
        _kv("director_reply_ts", now)
        try:
            res = replydesk.auto(int(s.get("max_per_cycle") or 6))
            done.append({"reply_desk": res})
        except Exception as exc:                   # noqa: BLE001
            done.append({"reply_desk_error": str(exc)[:200]})
    # 2. deliverability, every six hours
    last = int(_kv("director_deliver_ts") or 0)
    if now - last >= 21600:
        _kv("director_deliver_ts", now)
        try:
            done.append({"deliverability": deliver.refresh()})
        except Exception as exc:                   # noqa: BLE001
            done.append({"deliverability_error": str(exc)[:200]})
    # 3. the digest, once a day after its hour
    today = time.strftime("%Y-%m-%d")
    if (time.localtime().tm_hour >= int(s.get("digest_hour") or 7)
            and _kv("director_digest_day") != today):
        _kv("director_digest_day", today)
        try:
            done.append({"digest": digest()["body"]})
        except Exception as exc:                   # noqa: BLE001
            done.append({"digest_error": str(exc)[:200]})
    # 4. the optimizer, weekly
    if (time.localtime().tm_wday == int(s.get("optimizer_weekday") or 0)
            and _kv("director_optimizer_week") != "%s-%s" % (today[:4], time.strftime("%W"))):
        _kv("director_optimizer_week", "%s-%s" % (today[:4], time.strftime("%W")))
        try:
            done.append({"optimizer": optimizer()["note"]})
        except Exception as exc:                   # noqa: BLE001
            done.append({"optimizer_error": str(exc)[:200]})
    # 5. standing objectives, one cycle each, at most once a day per objective
    try:
        done.append({"objectives": objectives_tick()})
    except Exception as exc:                       # noqa: BLE001
        done.append({"objectives_error": str(exc)[:200]})
    return {"ok": True, "done": done}


def objectives_tick():
    """Let the master work the open goals the person wrote, one short cycle each."""
    from . import operator
    s = settings()
    if budget()["left"] <= 0:
        return {"skipped": "daily budget"}
    today = time.strftime("%Y-%m-%d")
    worked = []
    for row in db.rows("SELECT * FROM operator_objectives WHERE status IN ('open','active') "
                       "ORDER BY last_ts ASC, id ASC LIMIT 3"):
        if int(row.get("last_ts") or 0) >= _day_start():
            continue
        res = operator.objective_run(row["id"], int(s.get("objective_cycles") or 1))
        worked.append({"id": row["id"], "done": res.get("done"), "steps": res.get("steps")})
        _kv("director_obj_" + today, len(worked))
    return {"worked": worked}


def state(limit=20):
    s = settings()
    runs = db.rows("SELECT * FROM director_runs ORDER BY id DESC LIMIT ?", (max(1, limit),))
    latest = notes("digest", 1)
    return {"ok": True, "settings": s, "roles": [
        {"role": key, "label": spec["label"], "tools": len(spec["tools"])}
        for key, spec in ROLES.items()],
        "runs": runs, "budget": budget(), "digest": latest[0] if latest else None,
        "notes": notes("optimizer", 3), "ai": aicopy.usage(7)}
