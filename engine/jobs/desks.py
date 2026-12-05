"""The desk jobs: the parts of the outbound system that run on a clock.

Each one is thin on purpose. The logic lives in engine/deliver.py,
engine/replydesk.py and engine/director.py, so the same code answers a button
in the UI, a tool call from the operator, and a schedule here.
"""
from .. import deliver, director, replydesk
from .base import Job


def run_deliverability(ctx):
    """Recompute domain and mailbox health, rest what must rest, restore what recovered."""
    answer = deliver.refresh(ctx.int_param("days", 0) or None)
    ctx.log("%d domains, %d on hold, %d resting, %d restored"
            % (len(answer.get("domains") or []), len(answer.get("hold") or []),
               len(answer.get("rest") or []), len(answer.get("restored") or [])))
    for row in (answer.get("hold") or [])[:20]:
        ctx.log("hold  %s  %.1f%% over %d sends" % (row.get("domain"), 100.0 * float(row.get("rate") or 0),
                                                   int(row.get("sends") or 0)))
    return ctx.summary(ok=True, **answer)


def run_digest(ctx):
    """The daily report: computed numbers, one short paragraph."""
    answer = director.digest()
    for line in str(answer.get("body") or "").splitlines():
        ctx.log(line)
    return ctx.summary(ok=True, body=answer.get("body"), facts=answer.get("facts"))


def run_optimizer(ctx):
    """Weekly: what wins and loses, with a confidence bound. Recommends, does not switch off."""
    answer = director.optimizer(ctx.int_param("days", 14), bool(ctx.param("apply", False)),
                               ctx.int_param("min_sends", 120))
    for line in str(answer.get("note") or "").splitlines():
        ctx.log(line)
    return ctx.summary(ok=True, note=answer.get("note"), winners=len(answer.get("winners") or []),
                       losers=len(answer.get("losers") or []))


def run_reply_sweep(ctx):
    """Classify new replies and draft the answers a person should send."""
    limit = ctx.int_param("limit", 10)
    classify = replydesk.auto(limit)
    drafted = []
    if bool(ctx.param("draft", True)):
        for row in replydesk.queue(limit):
            if row.get("draft_id"):
                continue
            if row.get("intent") in ("bounce", "unsubscribe", "auto_reply", "spam"):
                continue
            res = replydesk.draft(int(row.get("reply_id") or 0))
            if res.get("ok"):
                drafted.append(res.get("draft_id"))
            if ctx.cancelled:
                break
    ctx.log("%d classified, %d drafted" % (len(classify.get("done") or []), len(drafted)))
    return ctx.summary(ok=True, classified=len(classify.get("done") or []), drafted=len(drafted))


JOBS = [
    Job(key="deliverability_refresh",
        name="DELIVERABILITY",
        group="Outbound",
        description="Recomputes bounce rate per sending domain and per mailbox, holds the domains "
                    "above the line, rests the mailboxes that must rest and restores the ones that "
                    "recovered. Every sender reads the same numbers before it writes.",
        run=run_deliverability,
        schedule="daily 05:00",
        needs_network=False,
        params={"days": 0}),
    Job(key="daily_digest",
        name="DAILY DIGEST",
        group="Outbound",
        description="Six lines from the database: what went out, what came back, what is held, "
                    "what needs a decision today.",
        run=run_digest,
        schedule="daily 07:05",
        needs_network=False,
        params={}),
    Job(key="reply_desk_sweep",
        name="REPLY DESK",
        group="Outbound",
        description="Classifies the new replies (question, objection, no, unsubscribe) and drafts "
                    "the answers, which wait for a person to send them.",
        run=run_reply_sweep,
        schedule="daily 08:00",
        needs_network=False,
        params={"limit": 10, "draft": True}),
    Job(key="optimizer_weekly",
        name="OPTIMIZER",
        group="Outbound",
        description="Compares sequences, angles, titles and industries on reply rate with a Wilson "
                    "lower bound, names what to switch off and what to try next. Recommends only.",
        run=run_optimizer,
        schedule="weekly mon 08:00",
        needs_network=False,
        params={"days": 14, "apply": False, "min_sends": 120}),
]