"""Common Crawl: domain footprint enrichment.

Source: the Common Crawl columnar URL index that Common Crawl publishes in its Hugging Face
bucket - `hf://buckets/commoncrawl/commoncrawl/cc-index/table/cc-main/warc/crawl=<crawl>/...`
- read through `engine.cc_index`. Only the shard that can hold a domain is opened, and inside
it only the row group whose sort-key range covers the domain, so a batch of domains is minutes
instead of a scan of the whole crawl. Nothing here calls `index.commoncrawl.org`, which many
networks cannot resolve.

The second step reads the archive itself: for a few hits the job fetches the WARC record the
index points at from the same bucket
(`huggingface.co/buckets/commoncrawl/commoncrawl/resolve/`) and checks that it parses, so a
footprint is backed by a record that is really there.

The job only enriches the `domains` table: was the site crawled, how many pages
does the index hold, when did the last capture happen. A domain registered last
week with zero pages and a domain with three hundred pages are very different
prospects, and this is the cheapest way to tell them apart.

It never creates leads: a footprint is context, not a lead.

The run summary reports `checked` (queries made) and `hits` (domains the newest
index actually has captures for). A signal is written only when a footprint is
new or its newest capture moved, so a quiet daily run stays quiet.
"""
import json
import time

from .. import cc_fetch, cc_index, cc_warc, db, net
from .base import Job, Context

COLLINFO_URL = "https://index.commoncrawl.org/collinfo.json"
INDEX_URL = "https://index.commoncrawl.org/%s-index?url=%s/*&output=json&limit=%d"
INDEX_PAGE = "https://index.commoncrawl.org/"     # recorded as a signal's source_url
BUCKET_PAGE = "https://huggingface.co/buckets/commoncrawl/commoncrawl"
RECORD_LIMIT = 100                                # captures read per domain query
NO_CAPTURES = "no captures found"
MAX_DELAY = 10.0                                  # never let a bad param stall a run


def _json_records(body):
    """Decode newline-delimited JSON; tolerate a JSON array in case of a change."""
    stripped = body.strip()
    if stripped.startswith("["):
        try:
            data = json.loads(stripped)
        except ValueError:
            data = None
        if isinstance(data, list):
            return data
    records = []
    for line in stripped.splitlines():
        line = line.strip()
        if not line:
            continue
        try:
            record = json.loads(line)
        except ValueError:
            continue                        # malformed line: skip, never raise
        if isinstance(record, dict):
            records.append(record)
    return records


def _stamp_key(stamp):
    """Crawl timestamps are 'YYYYMMDDHHMMSS' strings, so compare them as ints."""
    try:
        return int(str(stamp or "").strip())
    except (TypeError, ValueError):
        return -1


def parse_cc_lines(text_value, domain=""):
    """Parse one Common Crawl index response into a small dict.

    Keys: pages (records that parsed), last_crawl (newest timestamp or ""),
    ok (at least one record parsed) and statuses (HTTP status -> count).
    Never raises: empty bodies, "No Captures found" text and broken lines all
    come back as a zero-page result, which is what a caller wants to store.

    `domain` is accepted so every call site can pass the queried domain; the
    query is already scoped server-side, so nothing is filtered here.
    """
    result = {"pages": 0, "last_crawl": "", "ok": False, "statuses": {}}
    if isinstance(text_value, bytes):
        text_value = text_value.decode("utf-8", "replace")
    body = (text_value or "").strip()
    if not body or body.lower().startswith(NO_CAPTURES):
        return result

    for record in _json_records(body):
        if not str(record.get("url") or "").strip():
            continue                        # not a capture record
        result["pages"] += 1
        status = str(record.get("status") or "").strip()
        if status:
            result["statuses"][status] = result["statuses"].get(status, 0) + 1
        stamp = str(record.get("timestamp") or "").strip()
        if stamp and _stamp_key(stamp) > _stamp_key(result["last_crawl"]):
            result["last_crawl"] = stamp

    result["ok"] = result["pages"] > 0
    return result


def latest_index():
    """Return the newest crawl id, e.g. 'CC-MAIN-2026-43'."""
    try:
        data = net.json_body(COLLINFO_URL, timeout=30)
    except ValueError as e:
        raise net.NetError("Common Crawl collinfo.json is not valid JSON: %s" % e)
    items = data if isinstance(data, list) else [data]
    for item in items:
        if isinstance(item, dict) and str(item.get("id") or "").strip():
            return str(item["id"]).strip()
    raise net.NetError("Common Crawl collinfo.json listed no crawl id.")


def index_url(index_id, domain, limit=RECORD_LIMIT):
    """Build the per-domain query URL for one crawl."""
    return INDEX_URL % (index_id, net.quote(domain), limit)


def _delay_param(ctx):
    try:
        value = float(ctx.param("delay", 0.4))
    except (TypeError, ValueError):
        return 0.4
    return max(0.0, min(value, MAX_DELAY))


def pick_domains(ctx, limit, days):
    """Domains due for a footprint check, plus lead-only domains if asked."""
    cutoff = db.now() - days * 86400
    rows = db.rows(
        "SELECT domain FROM domains WHERE cc_checked_ts=0 OR cc_checked_ts<? "
        "ORDER BY first_seen_ts DESC LIMIT ?", (cutoff, limit))
    domains = [r["domain"] for r in rows if r.get("domain")]
    if not bool(ctx.param("include_lead_domains", True)):
        return domains[:limit]

    # `leads` holds tens of millions of rows here, so do not ask for every distinct domain
    # (a full scan) and then look each one up. Ask the index for only as many lead domains as
    # are still missing from this batch, skipping the ones already in `domains` in the same
    # query. GROUP BY over idx_leads_domain stops once the LIMIT is reached.
    known = {d.lower() for d in domains}
    want = max(0, limit - len(domains))
    if want:
        rows = db.rows(
            "SELECT l.domain AS domain FROM leads l LEFT JOIN domains d ON d.domain=l.domain "
            "WHERE l.domain<>'' AND d.domain IS NULL GROUP BY l.domain LIMIT ?", (want,))
        for lead in rows:
            ctx.check_cancel()
            value = (lead["domain"] or "").strip().lower()
            if not value or "." not in value or value in known:
                continue
            known.add(value)
            domains.append(value)
    return domains[:limit]


def _stamp(value):
    """The index gives a timestamp; the domains table keeps a day."""
    if hasattr(value, "strftime"):
        return value.strftime("%Y-%m-%d")
    return str(value or "")[:10]


def run(ctx):
    try:
        limit = ctx.int_param("limit", 60)
        days = ctx.int_param("days", 30)
        samples = max(0, min(20, ctx.int_param("warc_samples", 5)))
        crawl = (ctx.param("crawl") or "").strip()

        domains = pick_domains(ctx, limit, days)
        if not domains:
            return ctx.summary(ok=True, index="", checked=0, hits=0, warc_ok=0,
                               note="Every known domain is already checked.")

        previous = {}
        for domain in domains:
            row = db.one("SELECT cc_last_crawl FROM domains WHERE domain=?", (domain,)) or {}
            previous[domain] = str(row.get("cc_last_crawl") or "")

        try:
            bands = cc_index.load_bands(crawl=crawl, source="bucket")
        except Exception as exc:                # noqa: BLE001 - reported as the job error
            ctx.warn("the Hugging Face index is not readable: %s" % exc)
            return ctx.summary(ok=False, checked=0, hits=0, warc_ok=0,
                               error="The Hugging Face index is not readable: %s" % exc)
        index = (bands[0].get("crawl") if bands else "") or crawl or "huggingface"
        ctx.log("Hugging Face index: %s (%d shards)" % (index, len(bands)))

        results = cc_index.match(
            domains, bands=bands, source="bucket", sample=samples > 0,
            progress=lambda done, total: ctx.progress(done, total, "Common Crawl index"))
        checked = hits = 0
        for domain in domains:
            entry = results.get(domain) or {}
            checked += 1
            if entry.get("found"):
                hits += 1
            else:
                db.execute("UPDATE domains SET cc_pages=0, cc_last_crawl='' WHERE domain=?",
                           (domain,))
        cc_index.store(results)

        warc_ok = warc_checked = 0
        for domain in domains:
            if warc_checked >= samples:
                break
            sample = (results.get(domain) or {}).get("sample") or {}
            if not sample.get("warc_filename"):
                continue
            warc_checked += 1
            try:
                raw = cc_fetch.fetch_range(sample["warc_filename"], sample["offset"],
                                           sample["length"], source="bucket")
                record = cc_warc.parse_record(raw)
            except Exception as exc:            # noqa: BLE001 - one record only
                ctx.warn("%s: the WARC record did not load: %s" % (domain, exc))
                continue
            if record.get("ok"):
                warc_ok += 1
            results[domain]["warc"] = {"ok": bool(record.get("ok")),
                                       "status": int(record.get("status") or 0),
                                       "url": str(record.get("url") or "")[:300]}
            ctx.log("WARC %s: HTTP %s" % (domain, record.get("status") or "?"))

        for domain in domains:
            entry = results.get(domain) or {}
            if not entry.get("found"):
                continue
            stamp = _stamp(entry.get("last"))
            was = previous.get(domain) or ""
            newly_found = not was and bool(entry.get("pages"))
            changed = bool(was) and bool(stamp) and stamp != was
            if not (newly_found or changed):
                continue
            ctx.add_signal("cc", domain=domain, source="commoncrawl", source_url=BUCKET_PAGE,
                           payload={"pages": entry.get("pages") or 0,
                                    "last_crawl": stamp,
                                    "statuses": entry.get("statuses") or {},
                                    "warc": entry.get("warc") or {}})

        ctx.log("footprint checked %d domains, %d with captures, %d WARC records read"
                % (checked, hits, warc_checked))
        return ctx.summary(ok=True, index=index, checked=checked, hits=hits,
                           warc_ok=warc_ok, warc_checked=warc_checked)
    except Exception as e:                      # noqa: BLE001 - a job must never raise
        ctx.warn("common crawl job failed: %s" % e)
        return ctx.summary(ok=False, error=str(e))


JOBS = [Job(
    key="commoncrawl",
    name="Common Crawl: domain footprint",
    group="Domains",
    description="Checks known and lead domains against the Common Crawl URL index in Common "
                "Crawl's Hugging Face bucket (no index.commoncrawl.org), then reads a sample "
                "WARC record from the same bucket to confirm the capture.",
    run=run,
    schedule="daily 03:00",
    needs_network=True,
    params={"limit": 60, "days": 30, "include_lead_domains": True,
            "crawl": "", "warc_samples": 5},
)]
