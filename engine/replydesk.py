"""The Reply Desk: what did they actually ask for, and what do we write back?

A cold email that gets answered is worth more than the other nine hundred, and until now
the answer stopped at a keyword label. This module reads the reply with the model, keeps
the intent and the objection, and writes the next message in the same thread - the video
link, the report, the answer to the question - for a person to approve.

Nothing is sent without approval unless Settings says otherwise, and a reply never
carries a tracking pixel or an unsubscribe footer: it is a conversation, not a campaign.
"""
import email.utils
import json
import re
import secrets
import time

from . import aicopy, blacklist, config, db, deliver, mail

DEFAULTS = {
    "auto_send": False,          # never mail a lead without a person seeing the draft
    "tone": "plain, warm, brief",
    "goal": "answer what they asked, then offer the next small step",
    "max_per_cycle": 6,          # classifications per background pass
    "include_video": True,       # allow the offer's link in a reply when they ask for it
}

INTENTS = ("interested", "question", "objection", "not_now", "wrong_person",
           "unsubscribe", "auto_reply", "other")

CLASS_BY_INTENT = {"interested": "positive", "not_now": "not_now", "unsubscribe": "unsub",
                   "auto_reply": "auto_reply"}


def settings():
    out = dict(DEFAULTS)
    out.update(config.load_settings().get("replydesk") or {})
    return out


def _now():
    return int(time.time())


def _clean(text, limit):
    return re.sub(r"\s+", " ", str(text or "")).strip()[:limit]


def _json(text):
    start = str(text or "").find("{")
    if start < 0:
        return {}
    try:
        data, _ = json.JSONDecoder().raw_decode(str(text)[start:])
        return data if isinstance(data, dict) else {}
    except ValueError:
        return {}


def _reply_row(reply_id):
    return db.one(
        "SELECT r.*, l.email AS lead_email, l.first_name, l.last_name, l.company, l.title, "
        "l.industry, l.country, l.status AS lead_status, m.name AS mailbox_name, "
        "m.from_email AS mailbox_email FROM replies r "
        "LEFT JOIN leads l ON l.id=r.lead_id LEFT JOIN mailboxes m ON m.id=r.mailbox_id "
        "WHERE r.id=?", (int(reply_id or 0),))


def _body_of(reply):
    if not reply:
        return ""
    row = db.one("SELECT body FROM reply_bodies WHERE reply_id=?", (reply["id"],))
    if row and row.get("body"):
        return row["body"]
    return reply.get("snippet") or ""


def _offer_for(lead_id):
    event = db.one("SELECT offer_id FROM army_events WHERE lead_id=? AND offer_id>0 "
                   "ORDER BY id DESC LIMIT 1", (int(lead_id or 0),))
    if not event:
        return None
    from . import offers
    return offers.get(event["offer_id"])


def _last_send(lead_id):
    return db.one("SELECT * FROM sends WHERE lead_id=? AND status='sent' ORDER BY id DESC LIMIT 1",
                  (int(lead_id or 0),))


# ------------------------------------------------------------------ classification
def classify(reply_id, force=False):
    """Read one reply into intent, sentiment, objection and the next step."""
    reply = _reply_row(reply_id)
    if not reply:
        return {"ok": False, "error": "That reply no longer exists."}
    if reply.get("is_bounce"):
        return {"ok": True, "reply": reply, "skipped": "bounce"}
    if reply.get("intent") and not force:
        return {"ok": True, "reply": reply, "cached": True}
    body = _body_of(reply)
    offer = _offer_for(reply.get("lead_id"))
    refusal = blacklist.refusal((reply.get("subject") or "") + "\n" + body)
    prompt = (
        "A cold email got this answer. Work out what the person wants.\n\n"
        "WHAT WE SENT:\n%s\n\nWHAT THEY WROTE:\n%s\n\n"
        "Answer with JSON only:\n"
        '{"intent": "interested|question|objection|not_now|wrong_person|unsubscribe|auto_reply|other",'
        ' "sentiment": "positive|neutral|negative", "objection": "one short phrase or empty",'
        ' "wants_video": true|false, "wants_meeting": true|false,'
        ' "summary": "one sentence in their words", "next_step": "one sentence"}'
        % (_clean((_last_send(reply.get("lead_id")) or {}).get("body"), 1500),
           _clean(body, 2500))
    )
    data = {}
    error = ""
    if refusal:
        # "unsubscribe", "not interested", "stop emailing": no model needed, and no
        # draft may ever be written for it.
        data = {"intent": "unsubscribe", "sentiment": "negative", "objection": refusal,
                "summary": "asked not to be contacted again"}
    else:
        try:
            got = aicopy.write("You classify sales replies. Facts only, no invention.",
                               prompt, feature="reply_classify", max_tokens=400, temperature=0.1)
            data = _json(got["text"])
        except Exception as exc:                   # noqa: BLE001 - fall back to keywords
            error = str(exc)[:200]
    intent = str(data.get("intent") or "").strip().lower()
    if intent not in INTENTS:
        from . import army
        guessed = army.classify(body, "bounce" if reply.get("is_bounce") else "")
        intent = {"positive": "interested", "not_now": "not_now", "unsub": "unsubscribe",
                  "auto_reply": "auto_reply", "bounce": "other"}.get(guessed, "other")
    cls = CLASS_BY_INTENT.get(intent, "reply")
    patch = {"intent": intent, "sentiment": str(data.get("sentiment") or "")[:20],
             "objection": str(data.get("objection") or "")[:200],
             "wants_video": 1 if data.get("wants_video") else 0,
             "wants_meeting": 1 if data.get("wants_meeting") else 0,
             "desk_state": reply.get("desk_state") or "new", "desk_ts": _now(),
             "class": cls, "classified_ts": _now()}
    if data.get("summary") and cls != "unsub":
        patch["snippet"] = str(data["summary"])[:400]
    db.update("replies", reply["id"], patch)
    if cls == "unsub":
        blacklist.add(reply.get("from_email") or reply.get("lead_email") or "",
                      "unsubscribe reply #%s" % reply["id"], "reply")
    try:
        from . import army
        army.apply_reply({**reply, **patch}, cls)
    except Exception as exc:                       # noqa: BLE001 - the label is still saved
        error = (error + " | apply: " + str(exc))[:300]
    fresh = _reply_row(reply["id"])
    return {"ok": True, "reply": fresh, "intent": intent, "class": cls,
            "objection": patch["objection"], "wants_video": bool(patch["wants_video"]),
            "wants_meeting": bool(patch["wants_meeting"]), "error": error}


def auto(limit=None):
    """Classify the replies that have no intent yet. Cheap, and safe to run often."""
    limit = int(limit or settings().get("max_per_cycle") or 6)
    rows = db.rows("SELECT id FROM replies WHERE is_bounce=0 AND COALESCE(intent,'')='' "
                   "ORDER BY id DESC LIMIT ?", (max(1, limit),))
    done = []
    for row in rows:
        done.append(classify(row["id"]))
    return {"ok": True, "classified": len(done),
            "intents": [d.get("intent") for d in done if d.get("ok")]}


# ------------------------------------------------------------------ drafting
# A reply that says "I am away" is not a conversation. These are the phrases the
# senders actually receive, in the languages their lists are in; matching the text
# is more reliable than trusting a classifier that has never seen "Autosvar".
AUTO_MARKERS = (
    "automatic reply", "autoreply", "auto-reply", "autosvar", "automatyczna",
    "automatische antwort", "reponse automatique", "réponse automatique",
    "respuesta automatica", "respuesta automática", "risposta automatica",
    "автоответ", "автоматическ", "out of office", "out-of-office",
    "undeliverable", "delivery status notification", "no longer with",
    "has left the company", "left the company", "parental leave", "on vacation",
    "annual leave", "maternity leave", "abwesenheit", "vacation reply",
    "on holiday", "currently away",
    "thank you for your message", "thanks for your message",
    "thank you for contacting", "your message has been received",
    "we have received your", "dzielkujemy", "dziekujemy",
    "vielen dank fuer ihre nachricht", "vielen dank für ihre nachricht",
)


def _autoish(subject, snippet):
    text_value = ("%s %s" % (subject or "", snippet or "")).lower()
    return any(marker in text_value for marker in AUTO_MARKERS)


def queue(limit=60):
    """Replies worth an answer, with whatever draft already exists."""
    rows = db.rows(
        "SELECT r.id, r.lead_id, r.mailbox_id, r.from_email, r.subject, r.snippet, r.received_ts, "
        "r.class, r.intent, r.sentiment, r.objection, r.wants_video, r.wants_meeting, "
        "r.desk_state, l.company, l.first_name, l.title, m.name AS mailbox_name, "
        "d.id AS draft_id, d.status AS draft_status, d.subject AS draft_subject "
        "FROM replies r LEFT JOIN leads l ON l.id=r.lead_id "
        "LEFT JOIN mailboxes m ON m.id=r.mailbox_id "
        "LEFT JOIN reply_drafts d ON d.id=(SELECT MAX(id) FROM reply_drafts WHERE reply_id=r.id) "
        "WHERE r.is_bounce=0 AND COALESCE(r.class,'') IN ('positive','reply','') "
        "AND COALESCE(r.desk_state,'') <> 'answered' "
        "AND COALESCE(r.intent,'') NOT IN ('unsubscribe','auto_reply','wrong_person') "
        "AND lower(COALESCE(r.subject,'')) NOT LIKE '%automatic reply%' "
        "AND lower(COALESCE(r.subject,'')) NOT LIKE '%autoreply%' "
        "AND lower(COALESCE(r.subject,'')) NOT LIKE '%auto-reply%' "
        "AND lower(COALESCE(r.subject,'')) NOT LIKE '%automatyczna%' "
        "AND lower(COALESCE(r.subject,'')) NOT LIKE '%out of office%' "
        "AND lower(COALESCE(r.subject,'')) NOT LIKE '%undeliverable%' "
        "AND lower(COALESCE(r.subject,'')) NOT LIKE '%delivery status notification%' "
        "ORDER BY CASE COALESCE(r.desk_state,'') WHEN 'new' THEN 0 WHEN 'classified' THEN 1 "
        "WHEN 'drafted' THEN 2 ELSE 3 END, r.received_ts DESC LIMIT ?", (max(1, limit),))
    rows = [row for row in rows if not _autoish(row.get("subject"), row.get("snippet"))]
    return {"ok": True, "queue": rows,
            "waiting": sum(1 for r in rows if not r.get("draft_id")),
            "drafts": db.rows("SELECT * FROM reply_drafts WHERE status='pending' "
                              "ORDER BY id DESC LIMIT 20")}


def context(reply_id):
    """The thread and the offer, as text, for a prompt or for the UI."""
    reply = _reply_row(reply_id)
    if not reply:
        return ""
    send = _last_send(reply.get("lead_id")) or {}
    offer = _offer_for(reply.get("lead_id")) or {}
    parts = ["FROM US: %s\n%s" % (send.get("subject") or "", _clean(send.get("body"), 1800)),
             "FROM THEM: %s\n%s" % (reply.get("subject") or "", _clean(_body_of(reply), 2200)),
             "LEAD: %s · %s · %s" % (reply.get("lead_email") or reply.get("from_email"),
                                     reply.get("company") or "", reply.get("title") or ""),
             "OFFER: %s\n%s" % (offer.get("name") or "", _clean(offer.get("description"), 700)),
             "THEIR OBJECTION: %s" % (reply.get("objection") or "none recorded")]
    return "\n\n".join(parts)


def draft(reply_id, goal="", tone="", offer_id=0):
    """Write the answer to one reply. Stored as pending; nothing is sent here."""
    reply = _reply_row(reply_id)
    if not reply:
        return {"ok": False, "error": "That reply no longer exists."}
    if not reply.get("intent"):
        classify(reply_id)
        reply = _reply_row(reply_id)
    if reply.get("intent") == "unsubscribe" or db.is_suppressed(reply.get("from_email")):
        return {"ok": False, "error": "They asked to be left alone; no draft is written."}
    offer = _offer_for(reply.get("lead_id")) or {}
    s = settings()
    link = ""
    if s.get("include_video") and (reply.get("wants_video") or reply.get("intent") == "interested"):
        link = (offer.get("affiliate_url") or "").strip()
    from . import learning
    prompt = (
        "%s\n\nWrite the reply to their message.\n"
        "Goal: %s\nTone: %s\n"
        "Rules: answer what they actually asked first; two short paragraphs at most; no\n"
        "signature and no unsubscribe line (added automatically); never invent a fact, a\n"
        "price or a promise; if they asked for a video or a report and one is given below,\n"
        "say it is attached/linked in one line.\n"
        "%s\n"
        "Reply with JSON only: {\"subject\": \"Re: ...\", \"body\": \"...\"}"
        % (context(reply_id), _clean(goal or s.get("goal"), 300), _clean(tone or s.get("tone"), 120),
           ("\nLINK TO OFFER WHEN THEY ASK: %s\n" % link) if link else "",
           ))
    taught = learning.text_for(offer.get("name") or "", 4)
    if taught:
        prompt += "\nWHAT REPLIES TAUGHT US:\n" + taught
    try:
        got = aicopy.write("You write replies inside an existing email thread, in the voice "
                           "of the sender who wrote the first message. Plain, human, brief.",
                           prompt, feature="reply_draft", max_tokens=700, temperature=0.5)
    except Exception as exc:                       # noqa: BLE001 - report, do not crash
        return {"ok": False, "error": "No writer available: %s" % exc}
    data = _json(got["text"])
    body = str(data.get("body") or "").strip()
    if not body:
        return {"ok": False, "error": "The writer returned no reply body."}
    subject = str(data.get("subject") or "").strip() or ("Re: " + (reply.get("subject") or ""))
    if not subject.lower().startswith("re:"):
        subject = "Re: " + subject
    now = _now()
    draft_id = db.insert("reply_drafts", {
        "reply_id": reply["id"], "lead_id": int(reply.get("lead_id") or 0),
        "mailbox_id": int(reply.get("mailbox_id") or 0), "offer_id": int(offer.get("id") or 0),
        "subject": subject[:200], "body": body[:12000], "writer": got["writer"],
        "status": "pending", "created_ts": now})
    db.update("replies", reply["id"], {"desk_state": "drafted", "desk_ts": now})
    return {"ok": True, "draft": db.one("SELECT * FROM reply_drafts WHERE id=?", (draft_id,)),
            "writer": got["writer"]}


def update(draft_id, subject=None, body=None):
    row = db.one("SELECT * FROM reply_drafts WHERE id=?", (int(draft_id or 0),))
    if not row:
        return {"ok": False, "error": "That draft no longer exists."}
    patch = {}
    if subject is not None:
        patch["subject"] = str(subject)[:200]
    if body is not None:
        patch["body"] = str(body)[:12000]
    if patch:
        db.update("reply_drafts", row["id"], patch)
    return {"ok": True, "draft": db.one("SELECT * FROM reply_drafts WHERE id=?", (row["id"],))}


def reject(draft_id):
    row = db.one("SELECT * FROM reply_drafts WHERE id=?", (int(draft_id or 0),))
    if not row:
        return {"ok": False, "error": "That draft no longer exists."}
    db.update("reply_drafts", row["id"], {"status": "rejected"})
    return {"ok": True}


def _deliver(box, to, subject, body, in_reply_to="", lead_id=0):
    """Put one message on the wire and record it. Shared by the desk and the inbox."""
    frm = (box.get("from_email") or "").strip()
    msg_id = email.utils.make_msgid(domain=frm.split("@")[-1] if "@" in frm else None)
    record = {"enrollment_id": 0, "step_id": 0, "lead_id": int(lead_id or 0),
              "mailbox_id": box["id"], "to_email": to, "subject": subject,
              "body": body, "message_id": msg_id, "token": secrets.token_hex(8),
              "status": "sending", "sent_ts": _now(), "error": "", "attempts": 1}
    send_id = deliver.reserve(box, record)
    if not send_id:
        return {"ok": False, "error": "Mailbox reached its daily limit."}
    html = mail.plain_to_html(body)
    ok, detail = mail.smtp_send(box, to, subject, body, html,
                                unsub_mailto=frm, message_id=msg_id,
                                in_reply_to=in_reply_to)
    ts = _now()
    if not ok:
        db.update("sends", send_id, {"status": "failed", "error": str(detail)[:500], "sent_ts": ts})
        return {"ok": False, "error": detail, "send_id": send_id}
    db.update("sends", send_id, {"status": "sent", "message_id": detail or msg_id, "sent_ts": ts})
    db.execute("UPDATE mailboxes SET last_send_ts=? WHERE id=?", (ts, box["id"]))
    return {"ok": True, "send_id": send_id, "message_id": detail or msg_id, "ts": ts}


def send(draft_id):
    """Send an approved reply in its thread, counting against the mailbox's one quota."""
    row = db.one("SELECT * FROM reply_drafts WHERE id=?", (int(draft_id or 0),))
    if not row:
        return {"ok": False, "error": "That draft no longer exists."}
    if row["status"] not in ("pending", "approved"):
        return {"ok": False, "error": "That draft was already handled."}
    reply = _reply_row(row["reply_id"])
    if not reply:
        return {"ok": False, "error": "The reply this answers is gone."}
    if reply.get("intent") == "unsubscribe" or db.is_suppressed(reply.get("from_email")):
        return {"ok": False, "error": "They asked to be left alone; nothing is sent."}
    box = db.one("SELECT * FROM mailboxes WHERE id=?",
                 (int(row.get("mailbox_id") or reply.get("mailbox_id") or 0),))
    if not box:
        box = db.one("SELECT * FROM mailboxes WHERE id=?", (int(reply.get("mailbox_id") or 0),))
    if not box:
        return {"ok": False, "error": "No mailbox to answer from."}
    ok, why = deliver.can_send(box)
    if not ok:
        return {"ok": False, "error": why}
    to = (reply.get("from_email") or "").strip().lower()
    if not mail.valid_email(to):
        return {"ok": False, "error": "Their address is not valid."}
    result = _deliver(box, to, row["subject"], row["body"],
                      in_reply_to=reply.get("message_id") or "",
                      lead_id=int(reply.get("lead_id") or 0))
    if not result["ok"]:
        db.update("reply_drafts", row["id"], {"status": "failed",
                                              "error": str(result["error"])[:300]})
        return {"ok": False, "error": result["error"]}
    db.update("reply_drafts", row["id"], {"status": "sent", "sent_ts": result["ts"],
                                          "message_id": result["message_id"]})
    db.update("replies", reply["id"], {"desk_state": "answered", "desk_ts": result["ts"]})
    db.event("reply_sent", "%s answered %s" % ((box.get("from_email") or ""), to))
    return {"ok": True, "send_id": result["send_id"], "to": to, "subject": row["subject"]}


def answer(reply_id=0, send_id=0, subject="", body="", draft_id=0):
    """Send a message typed in the inbox, inside the thread it answers.

    reply_id answers an inbound message; send_id writes a follow-up to the address we
    already emailed. The mailbox that owns the thread sends it, so the quota, the warmup
    stage and the sending window all apply exactly as they do to a drafted answer.
    """
    body = str(body or "").strip()
    if not body:
        return {"ok": False, "error": "Write something first."}
    reply = _reply_row(reply_id) if int(reply_id or 0) else None
    sent = None
    if not reply and int(send_id or 0):
        sent = db.one(
            "SELECT s.*, l.email AS lead_email, m.name AS mailbox_name, "
            "m.from_email AS mailbox_email FROM sends s "
            "LEFT JOIN leads l ON l.id=s.lead_id LEFT JOIN mailboxes m ON m.id=s.mailbox_id "
            "WHERE s.id=?", (int(send_id),))
        if not sent:
            return {"ok": False, "error": "That email is no longer in the workspace."}
    if not reply and not sent:
        return {"ok": False, "error": "Pick the message you are answering."}
    if reply:
        if reply.get("is_bounce"):
            return {"ok": False, "error": "That one is a bounce, not a person."}
        refusal = blacklist.refusal((reply.get("subject") or "") + "\n" + _body_of(reply))
        if refusal:
            blacklist.add(reply.get("from_email"), "reply #%s: %s" % (reply["id"], refusal), "reply")
            return {"ok": False, "error": "They asked to be left alone; nothing is sent."}
        if reply.get("intent") == "unsubscribe" or db.is_suppressed(reply.get("from_email")):
            return {"ok": False, "error": "They asked to be left alone; nothing is sent."}
    source = reply or sent
    to = str((reply.get("from_email") if reply else sent.get("to_email")) or "").strip().lower()
    if not mail.valid_email(to):
        return {"ok": False, "error": "Their address is not valid."}
    box = db.one("SELECT * FROM mailboxes WHERE id=?", (int(source.get("mailbox_id") or 0),))
    if not box:
        return {"ok": False, "error": "The mailbox this thread belongs to is gone."}
    ok, why = deliver.can_send(box)
    if not ok:
        return {"ok": False, "error": why}
    subject = str(subject or "").strip()[:200]
    if not subject:
        subject = "Re: " + str(source.get("subject") or "").strip()
    if not subject.lower().startswith("re:"):
        subject = "Re: " + subject
    result = _deliver(box, to, subject, body,
                      in_reply_to=str(source.get("message_id") or ""),
                      lead_id=int(source.get("lead_id") or 0))
    if not result["ok"]:
        return {"ok": False, "error": result["error"]}
    ts = result["ts"]
    if reply:
        db.update("replies", reply["id"], {"desk_state": "answered", "desk_ts": ts})
        db.event("reply_sent", "%s answered %s" % ((box.get("from_email") or ""), to))
    else:
        db.event("followup_sent", "%s wrote to %s" % ((box.get("from_email") or ""), to))
    if int(draft_id or 0):
        draft = db.one("SELECT * FROM reply_drafts WHERE id=?", (int(draft_id),))
        if draft and draft.get("status") == "pending":
            db.update("reply_drafts", draft["id"], {"status": "sent", "sent_ts": ts,
                                                   "message_id": result["message_id"]})
    return {"ok": True, "send_id": result["send_id"], "to": to, "subject": subject,
            "mailbox": box.get("name") or ""}


def state(limit=60):
    q = queue(limit)
    counts = {row["k"]: row["n"] for row in db.rows(
        "SELECT COALESCE(NULLIF(intent,''),'unread') AS k, COUNT(*) AS n FROM replies "
        "WHERE is_bounce=0 GROUP BY k")}
    drafts = db.rows("SELECT status, COUNT(*) AS n FROM reply_drafts GROUP BY status")
    return {"ok": True, **q, "intents": counts,
            "draft_counts": {row["status"]: row["n"] for row in drafts},
            "settings": settings()}
