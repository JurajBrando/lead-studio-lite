"""The blacklist: addresses that must never be emailed again.

An unsubscribe is an instruction, not an objection to overcome. Every path that
learns one - a reply saying "unsubscribe", the List-Unsubscribe link, a plain
"not interested" or "stop emailing", an inbox subject line - writes the address
here, and every sender in the app already refuses an address on this list. This
module is the one place that decides what "never again" means: the suppression
row the send gate reads, the Army's own block list, and the enrollments that
would otherwise keep mailing the person.

Bounces share the same table because the effect is the same - the address must
not be contacted. The reason tells the two apart on the Blacklist page.
"""
import re

from . import config, db, mail

MAX_REASON = 300

# A reply quotes the message it answers. Our own footer carries "Unsubscribe:"
# and the thread header carries the rest, so the person's words are the lines
# above the first quote marker. Without this a positive reply that quotes the
# footer would look like an unsubscribe.
_FOOTER_RX = re.compile(r"(?i)^(unsubscribe\s*:|mailto:|list-unsubscribe)")
_QUOTE_RX = re.compile(r"(?i)(wrote:|original message|-{2,}\s*original|sent from my|"
                       r"^from:\s.+\@|^sent:\s|^to:\s|^subject:\s)")

# Deliberately blunt: a false positive costs one lead, a missed unsubscribe
# costs the sending domain's reputation.
_REFUSALS = (
    ("unsubscribe", re.compile(r"un-?subscrib\w*", re.I)),
    ("opt out", re.compile(r"opt[-\s]?out", re.I)),
    ("remove me", re.compile(r"\b(remove|take|delete)\s+me\b|\bremove my (email|address|name)\b", re.I)),
    ("stop emailing", re.compile(r"\bstop (emailing|sending|contacting|mailing|writing)\b|"
                                 r"\bdo not (contact|email|mail|write)\b|"
                                 r"\bdon'?t (contact|email|mail|write)\b", re.I)),
    ("leave me alone", re.compile(r"\bleave me alone\b|\bno more (emails|messages|contact)\b", re.I)),
    ("not interested", re.compile(r"\bnot interested\b|\bno,?\s+thanks?\b|\bno,?\s+thank you\b", re.I)),
    ("please remove", re.compile(r"\bplease (remove|delete)\b", re.I)),
    ("odhlasit", re.compile(r"odhl[aá][sš]\w*", re.I)),
    ("nechcem", re.compile(r"nechcem\s+(dost[aá]va[tť]|by[tť]\s+kontaktovan\w*)", re.I)),
    ("nezadam", re.compile(r"ne[zž]el[aá]m si|ne[zž]iadam", re.I)),
    ("vymazat", re.compile(r"vyma[zž]\w*", re.I)),
    ("nepiste", re.compile(r"nepi[sš]te\w*|neposielajte\w*", re.I)),
    ("wypisz", re.compile(r"\bwypisz\b|nie interesuje", re.I)),
    ("abbestellen", re.compile(r"\babbestellen\b|\babmelden\b|\baustragen\b|"
                               r"kein interesse|nicht interessiert", re.I)),
)

# "I am away" is not a refusal, even when the autoresponder quotes our footer.
_AUTO_RX = re.compile(r"(?i)\b(automatic reply|auto-?reply|autoreply|out of office|"
                      r"out-of-office|on vacation|annual leave|maternity leave|"
                      r"abwesenheit|automatick\w+ odpov|mimo kancel|na dovolen|"
                      r"delivery status notification|undeliverable|"
                      r"do not reply to this (email|message))\b")


def normalize(address):
    return str(address or "").strip().strip("<>").lower()


def _clean(text, limit=MAX_REASON):
    return re.sub(r"\s+", " ", str(text or "")).strip()[:limit]


def _own_text(text):
    """The reply's own lines: no quoted thread, no footer, no signature block."""
    kept = []
    for raw in str(text or "").splitlines():
        line = raw.strip()
        if not line:
            continue
        if line.startswith(">"):
            continue
        if _FOOTER_RX.match(line):
            continue
        if line == "--" or line.startswith("-- "):
            break
        if _QUOTE_RX.search(line) and len(line) < 300:
            break
        kept.append(line)
    return " ".join(kept)[:4000]


def refusal(text):
    """The phrase that means "do not contact me", or "" when there is none."""
    own = _own_text(text)
    if not own:
        return ""
    auto = bool(_AUTO_RX.search(own))
    for label, rx in _REFUSALS:
        if not rx.search(own):
            continue
        if auto and label not in ("unsubscribe", "opt out"):
            continue
        return label
    return ""


def add(address, reason="", source="manual"):
    """Block one address everywhere: suppression, Army block list, enrollments."""
    raw = str(address or "").strip().strip("<>")
    email = normalize(raw)
    if not mail.valid_email(email):
        return {"ok": False, "error": "Not a valid email address."}
    reason = _clean(reason) or "blacklisted"
    if source and source.lower() not in reason.lower():
        reason = _clean("%s (%s)" % (reason, source))
    already = db.is_suppressed(email)
    db.add_suppression(email, reason)
    try:
        from . import army
        army.suppress("email", email, reason)
    except Exception as exc:                       # noqa: BLE001 - suppression is already written
        config.log("blacklist: army suppress failed for %s: %s" % (email, exc))
    ts = db.now()
    stopped = 0
    for lead in db.rows("SELECT id, status FROM leads WHERE email IN (?, ?)", (email, raw)):
        if lead.get("status") != "unsubscribed":
            db.update("leads", lead["id"], {"status": "unsubscribed", "updated_ts": ts})
        cur = db.execute("UPDATE enrollments SET status='unsubscribed', finished_ts=? "
                         "WHERE lead_id=? AND status IN ('running','paused')", (ts, lead["id"]))
        stopped += max(0, int(getattr(cur, "rowcount", 0) or 0))
    if not already:
        db.event("blacklist", "%s added: %s" % (email, reason))
    return {"ok": True, "email": email, "added": not already, "stopped": stopped}


def remove(address):
    """Take an address off the list. It is the person's explicit decision to re-allow it."""
    raw = str(address or "").strip().strip("<>")
    email = normalize(raw)
    if not email:
        return {"ok": False, "error": "Nothing to remove."}
    was = db.is_suppressed(email)
    db.execute("DELETE FROM suppressions WHERE email=?", (email,))
    db.execute("DELETE FROM army_suppress WHERE kind='email' AND value=?", (email,))
    ts = db.now()
    for lead in db.rows("SELECT id FROM leads WHERE email IN (?, ?) AND status='unsubscribed'",
                        (email, raw)):
        sent = db.scalar("SELECT COUNT(*) FROM sends WHERE lead_id=? AND status='sent'", (lead["id"],))
        db.update("leads", lead["id"], {"status": "contacted" if sent else "new", "updated_ts": ts})
    db.event("blacklist", "%s removed from the blacklist" % email)
    return {"ok": True, "email": email, "removed": bool(was)}


def entries(limit=500, search=""):
    where, args = "", []
    search = _clean(search, 80)
    if search:
        where = "WHERE s.email LIKE ? OR s.reason LIKE ?"
        args = ["%" + search + "%", "%" + search + "%"]
    return db.rows(
        "SELECT s.email, s.reason, s.created_ts, l.company, l.first_name, l.last_name, l.domain "
        "FROM suppressions s LEFT JOIN leads l ON l.email=s.email OR l.email=upper(s.email) " + where +
        " ORDER BY s.created_ts DESC, s.email LIMIT ?", tuple(args) + (int(limit),))


def state(q=None):
    q = q or {}
    limit = max(1, min(2000, int(q.get("limit") or 500)))
    total = int(db.scalar("SELECT COUNT(*) FROM suppressions") or 0)
    bounced = int(db.scalar("SELECT COUNT(*) FROM suppressions "
                            "WHERE lower(reason) LIKE '%bounce%'") or 0)
    asked = int(db.scalar("SELECT COUNT(*) FROM suppressions WHERE lower(reason) LIKE '%unsub%' "
                          "OR lower(reason) LIKE '%not interested%' OR lower(reason) LIKE '%stop%' "
                          "OR lower(reason) LIKE '%remove me%' OR lower(reason) LIKE '%opt out%' "
                          "OR lower(reason) LIKE '%thank%'") or 0)
    return {"ok": True, "entries": entries(limit, q.get("q") or ""), "total": total,
            "asked": asked, "bounced": bounced, "manual": max(0, total - asked - bounced),
            "leads_unsubscribed": int(db.scalar(
                "SELECT COUNT(*) FROM leads WHERE status='unsubscribed'") or 0)}


def sweep(limit=2000):
    """Find refusals already sitting in the inbox and block them retroactively."""
    rows = db.rows(
        "SELECT r.id, r.lead_id, r.from_email, r.subject, r.snippet, r.intent, r.class, "
        "l.email AS lead_email FROM replies r LEFT JOIN leads l ON l.id=r.lead_id "
        "LEFT JOIN suppressions s ON s.email=lower(COALESCE(NULLIF(r.from_email,''), l.email)) "
        "WHERE r.is_bounce=0 AND s.email IS NULL ORDER BY r.id DESC LIMIT ?",
        (max(1, int(limit)),))
    added = []
    for row in rows:
        body = db.one("SELECT body FROM reply_bodies WHERE reply_id=?", (row["id"],)) or {}
        text = "\n".join([row.get("subject") or "", body.get("body") or row.get("snippet") or ""])
        hit = refusal(text)
        if not hit and (row.get("intent") == "unsubscribe" or row.get("class") == "unsub"):
            hit = "unsubscribe"
        if not hit:
            continue
        addr = row.get("from_email") or row.get("lead_email") or ""
        result = add(addr, "reply #%s: %s" % (row["id"], hit), "reply")
        if not result.get("ok"):
            continue
        added.append(result["email"])
        db.update("replies", row["id"], {"intent": "unsubscribe", "class": "unsub",
                                         "classified_ts": db.now()})
    if added:
        db.event("blacklist", "sweep blocked %d address(es): %s" % (len(added), ", ".join(added[:10])))
    return {"ok": True, "scanned": len(rows), "added": len(added), "addresses": added[:50]}
