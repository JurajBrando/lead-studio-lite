"""Read the Manyreach CRM's own prospect list into Leads.

`engine/manyreach_api.py` talks to https://app.manyreach.com/api/v2 with the X-API-Key
header. `/prospects` is the account's address book - about 8.6 million rows on a full
account, 1000 a page - so it runs as a job instead of inside an HTTP request: it is
resumable, cancellable between pages and it reports progress.

`pull_leads` ignores addresses that are already in Leads (`idx_leads_email` is unique), so
a repeat run only ever adds what is new. The page it reached is kept in settings, so a run
that was stopped carries on where it left off.
"""
import time

from .. import config, db, manyreach_api
from .base import Job

BLOCK = "manyreach"
PAGE = manyreach_api.PAGE_SIZE


def _state():
    return dict((config.load_settings().get(BLOCK) or {}).get("leads_sync") or {})


def _save_state(patch):
    settings = config.load_settings()
    block = dict(settings.get(BLOCK) or {})
    state = dict(block.get("leads_sync") or {})
    state.update(patch)
    block["leads_sync"] = state
    settings[BLOCK] = block
    config.save_settings(settings)
    return state


def _truthy(value):
    return str(value or "").strip().lower() in ("1", "yes", "true", "on", "again", "restart")


def run_leads(ctx):
    if not manyreach_api.key():
        return {"ok": False, "error": "No Manyreach API key yet - paste it in Settings first."}
    start_over = _truthy(ctx.param("start_over"))
    state = {} if start_over else _state()
    if state.get("complete") and not start_over:
        ctx.log("the last walk finished at page %s - set start_over to walk the CRM again"
                % state.get("page"))
        return ctx.summary(ok=True, already_done=True, prospects=int(state.get("prospects") or 0),
                           leads_added=int(state.get("added") or 0),
                           already_in_leads=int(state.get("skipped") or 0))
    limit = max(1, min(PAGE, ctx.int_param("page_size", PAGE)))
    max_pages = max(0, ctx.int_param("max_pages", 0))
    page = max(0, int(state.get("page") or 0))
    seen = int(state.get("prospects") or 0) if page else 0
    added = int(state.get("added") or 0) if page else 0
    skipped = int(state.get("skipped") or 0) if page else 0
    total = int(state.get("total") or 0)
    walked = 0
    while True:
        ctx.check_cancel()
        answer = manyreach_api.pull_leads(page=page + 1, limit=limit)
        if not answer.get("ok"):
            if walked:
                ctx.warn("stopping after %d pages: %s" % (walked, answer.get("error")))
                break
            return {"ok": False, "error": answer.get("error") or "Manyreach did not answer."}
        page += 1
        walked += 1
        seen += answer["seen"]
        added += answer["added"]
        skipped += answer["skipped"]
        total = answer["total"] or total
        ctx.progress(seen, total, "page %d" % page)
        ctx.log("page %d: %d prospects, %d new leads (run total %d)" %
                (page, answer["seen"], answer["added"], added))
        _save_state({"page": page, "total": total, "prospects": seen, "added": added,
                     "skipped": skipped, "last_ts": db.now(), "complete": False})
        if not answer["seen"] or (total and seen >= total) or (max_pages and walked >= max_pages):
            break
    complete = bool(total) and seen >= total
    _save_state({"page": page, "total": total, "prospects": seen, "added": added,
                 "skipped": skipped, "last_ts": db.now(), "complete": complete})
    ctx.log("%s: %d prospects read, %d new leads, %d already in Leads" %
            ("walked the whole CRM" if complete else "stopped early - run again to carry on",
             seen, added, skipped))
    return ctx.summary(ok=True, pages=page, prospects=seen, leads_added=added,
                       already_in_leads=skipped, complete=complete)


# ------------------------------------------------------- the other direction: Leads -> CRM
# POST /api/v2/prospects/bulk, 100 prospects a call, upserted on the address: an address the CRM
# has never seen is inserted, one it already holds is updated in place. One run therefore both
# uploads the app's leads and enriches the copies the CRM already has.
BATCH = 100
MIN_SECONDS_BETWEEN_CALLS = 1.1        # 60 requests a minute, with room to spare


def _upload_state():
    return dict((config.load_settings().get(BLOCK) or {}).get("uploads") or {})


def _save_upload_state(patch):
    settings = config.load_settings()
    block = dict(settings.get(BLOCK) or {})
    state = dict(block.get("uploads") or {})
    state.update(patch)
    block["uploads"] = state
    settings[BLOCK] = block
    config.save_settings(settings)
    return state


def _scan(source, cursor, limit):
    """The next page of source rows, in a stable order, after `cursor`."""
    if source == "domains":
        return db.rows("SELECT rowid AS rid, domain, data FROM domains WHERE rowid > ? "
                       "ORDER BY rowid LIMIT ?", (cursor, limit))
    return db.rows("SELECT * FROM leads WHERE email <> '' AND id > ? ORDER BY id LIMIT ?",
                   (cursor, limit))


def _prospects_from(source, rows):
    """The prospects in one scanned page (a domains row can hold several addresses)."""
    if source == "domains":
        prospects = []
        for row in rows:
            record = manyreach_api._doc(row.get("data"))
            for email in manyreach_api.emails_in_record(record):
                prospects.append(
                    manyreach_api.prospect_from_domain(row.get("domain"), record, email))
        return prospects
    return [manyreach_api.prospect_from_lead(row) for row in rows
            if manyreach_api.is_valid_email(row.get("email"))]


def _source_total(source):
    if source == "domains":
        return int(db.scalar("SELECT MAX(rowid) FROM domains") or 0)
    return int(db.scalar("SELECT COUNT(*) FROM leads WHERE email <> ''") or 0)


def run_upload(ctx):
    if not manyreach_api.key():
        return {"ok": False, "error": "No Manyreach API key yet - paste it in Settings first."}
    source = str(ctx.param("source", "leads") or "leads").strip().lower()
    if source not in ("leads", "domains"):
        return {"ok": False, "error": "source has to be 'leads' or 'domains'."}
    start_over = _truthy(ctx.param("start_over"))
    state = {} if start_over else _upload_state()
    if state.get("source") and state["source"] != source:
        state = {}                          # a cursor belongs to one source only
    if state.get("complete") and not start_over:
        ctx.log("the last upload finished - set start_over to send everything again")
        return ctx.summary(ok=True, already_done=True, uploaded=int(state.get("uploaded") or 0),
                           inserted=int(state.get("inserted") or 0),
                           updated=int(state.get("updated") or 0))
    batch = max(1, min(BATCH, ctx.int_param("batch_size", BATCH)))
    max_prospects = max(0, ctx.int_param("max_prospects", 0))
    list_id = ctx.int_param("list_id", 0)
    campaign_id = ctx.int_param("campaign_id", 0)
    cursor = int(state.get("cursor") or 0)
    scanned = int(state.get("scanned") or 0)
    uploaded = int(state.get("uploaded") or 0)
    inserted = int(state.get("inserted") or 0)
    updated = int(state.get("updated") or 0)
    total = _source_total(source)

    def saved(patch=None):
        return _save_upload_state(dict({"source": source, "cursor": cursor, "scanned": scanned,
                                        "uploaded": uploaded, "inserted": inserted,
                                        "updated": updated, "last_ts": db.now(),
                                        "complete": False}, **(patch or {})))

    while True:
        ctx.check_cancel()
        rows = _scan(source, cursor, batch)
        if not rows:
            break
        cursor = int(rows[-1]["rid"] if source == "domains" else rows[-1]["id"])
        scanned += len(rows)
        prospects = _prospects_from(source, rows)
        if max_prospects:
            prospects = prospects[:max(0, max_prospects - uploaded)]
        ctx.progress(cursor if source == "domains" else scanned, total,
                     "%d uploaded" % uploaded)
        sent = bool(prospects)
        if sent:
            answer = manyreach_api.bulk_upload(prospects, list_id or None, campaign_id or None)
            if not answer["ok"] and answer.get("rate_limited"):
                ctx.warn("rate limit - waiting a minute")
                time.sleep(61)
                answer = manyreach_api.bulk_upload(prospects, list_id or None, campaign_id or None)
            if not answer["ok"]:
                saved()
                if uploaded:
                    ctx.warn("stopping after %d prospects: %s" % (uploaded, answer.get("error")))
                    break
                return {"ok": False, "error": answer.get("error")}
            uploaded += answer["sent"]
            inserted += answer["inserted"]
            updated += answer["updated"]
            ctx.log("%d sent (%d new, %d enriched) - run total %d" %
                    (answer["sent"], answer["inserted"], answer["updated"], uploaded))
        saved()
        if max_prospects and uploaded >= max_prospects:
            break
        if sent:
            time.sleep(MIN_SECONDS_BETWEEN_CALLS)

    complete = not max_prospects
    saved({"complete": complete})
    ctx.log("%s: %d %s rows scanned, %d prospects sent (%d new, %d enriched)" %
            ("uploaded everything" if complete else "stopped early - run again to carry on",
             scanned, source, uploaded, inserted, updated))
    return ctx.summary(ok=True, source=source, scanned=scanned, uploaded=uploaded,
                       inserted=inserted, updated=updated, complete=complete)


JOBS = [
    Job(key="manyreach_leads",
        name="Manyreach CRM: read every prospect into Leads",
        group="Data",
        description="Walks the Manyreach CRM address book (/api/v2/prospects) and adds every "
                    "contact that has an email to Leads. Addresses already there are skipped, so "
                    "a second run only brings in what is new. Stop it any time - the next run "
                    "carries on from the page it reached.",
        run=run_leads,
        schedule="",
        needs_network=True,
        params={"start_over": "", "page_size": PAGE, "max_pages": 0}),
    Job(key="manyreach_upload",
        name="Manyreach CRM: upload Leads there (and enrich what is already in the CRM)",
        group="Data",
        description="Sends every lead that has an email to the CRM's /api/v2/prospects/bulk, "
                    "100 a call. An address Manyreach has never seen is added; one it already "
                    "holds is updated in place, so the same run uploads and enriches. The source "
                    "is the app's Leads by default, or its Domains (rows whose data holds an "
                    "email). Stop it any time - the next run carries on from where it stopped.",
        run=run_upload,
        schedule="",
        needs_network=True,
        params={"source": "leads", "batch_size": BATCH, "max_prospects": 0,
                "list_id": 0, "campaign_id": 0, "start_over": ""}),
]
