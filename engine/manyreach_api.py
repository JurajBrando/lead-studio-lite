"""Manyreach through its public REST API v2.

The MCP connection (`engine/mcp_client.py`) is the agent-friendly way in; this is the plain
API, which needs one header - `X-API-Key: <guid>` - and paginates up to 1000 rows a page, so
a full account fits in a couple of requests. It writes the same `mcp_items` rows the MCP
download writes, so the card shows one list whichever way the data arrived.

Spec: https://app.manyreach.com/openapi/v2.json (v2.21.0 at the time of writing).
"""
import json
import re
import time
import urllib.error
import urllib.parse
import urllib.request

from . import config, db

BASE = "https://app.manyreach.com/api/v2"
BLOCK = "manyreach"
MAX_PAGES = 25
PAGE_SIZE = 1000


def _block():
    return dict((config.load_settings().get(BLOCK) or {}))


def _save(patch):
    settings = config.load_settings()
    block = dict(settings.get(BLOCK) or {})
    block.update(patch)
    settings[BLOCK] = block
    config.save_settings(settings)
    return block


def key():
    return str(_block().get("api_key") or "").strip()


def _request(path, params=None):
    token = key()
    if not token:
        return {"ok": False, "error": "No Manyreach API key yet - paste it first."}
    url = BASE + path
    if params:
        url += "?" + urllib.parse.urlencode(params)
    request = urllib.request.Request(url, headers={
        "X-API-Key": token, "Accept": "application/json",
        "User-Agent": "LeadStudioLite/%s (local app)" % config.VERSION})
    try:
        with urllib.request.urlopen(request, timeout=45) as response:
            body = response.read().decode("utf-8", "replace")
            return {"ok": True, "data": json.loads(body or "{}")}
    except urllib.error.HTTPError as exc:
        raw = ""
        try:
            raw = exc.read().decode("utf-8", "replace")
        except (OSError, ValueError):
            pass
        if exc.code == 401:
            return {"ok": False, "error": "Manyreach rejected that API key."}
        if exc.code == 429:
            return {"ok": False, "error": "Manyreach rate limit hit (60 requests a minute). "
                                          "Wait a moment and try again."}
        return {"ok": False, "error": "Manyreach answered HTTP %s: %s" % (exc.code, raw[:200])}
    except (urllib.error.URLError, OSError) as exc:
        return {"ok": False, "error": "Could not reach Manyreach: %s" % exc}


def _post(path, body, params=None, timeout=210):
    """POST a JSON body and read the JSON answer - the write half of `_request`."""
    token = key()
    if not token:
        return {"ok": False, "error": "No Manyreach API key yet - paste it first."}
    url = BASE + path
    if params:
        url += "?" + urllib.parse.urlencode({k: v for k, v in params.items() if v not in (None, "")})
    request = urllib.request.Request(
        url, data=json.dumps(body, default=str).encode("utf-8"), method="POST",
        headers={"X-API-Key": token, "Content-Type": "application/json",
                 "Accept": "application/json",
                 "User-Agent": "LeadStudioLite/%s (local app)" % config.VERSION})
    try:
        with urllib.request.urlopen(request, timeout=timeout) as response:
            return {"ok": True, "data": json.loads(response.read().decode("utf-8", "replace") or "{}")}
    except urllib.error.HTTPError as exc:
        raw = ""
        try:
            raw = exc.read().decode("utf-8", "replace")
        except (OSError, ValueError):
            pass
        if exc.code == 401:
            return {"ok": False, "error": "Manyreach rejected that API key."}
        if exc.code == 429:
            return {"ok": False, "rate_limited": True,
                    "error": "Manyreach rate limit hit (60 requests a minute)."}
        if exc.code == 422:
            return {"ok": False, "error": "Manyreach refused the batch: %s" % raw[:300]}
        return {"ok": False, "error": "Manyreach answered HTTP %s: %s" % (exc.code, raw[:200])}
    except (urllib.error.URLError, OSError) as exc:
        return {"ok": False, "error": "Could not reach Manyreach: %s" % exc}


def account():
    answer = _request("/account")
    if not answer["ok"]:
        return answer
    data = answer["data"]
    return {"ok": True, "account": {"id": data.get("id"), "title": data.get("title") or "",
                                    "key_type": data.get("keyType") or ""}}


def set_key(value):
    value = str(value or "").strip()
    if not value:
        return {"ok": False, "error": "Paste the API key first."}
    previous = key()
    _save({"api_key": value})
    answer = account()
    if not answer["ok"]:
        _save({"api_key": previous})            # never keep a key that does not work
        return answer
    _save({"connected_at": int(time.time())})
    return {"ok": True, "account": answer.get("account")}


def _collect(path, page_key="page", limit_key="limit", extra=None, max_pages=MAX_PAGES):
    """Every row of a list endpoint, page by page.

    Manyreach returns `pagination.totalItems`, so the loop stops on the real total rather than
    guessing from a short page.
    """
    rows, page, seen, total = [], 1, set(), 0
    while page <= max_pages:
        query = dict(extra or {})
        query[page_key] = page
        query[limit_key] = PAGE_SIZE
        answer = _request(path, query)
        if not answer["ok"]:
            return answer, rows
        data = answer["data"]
        batch = data.get("items") or []
        fresh = 0
        for item in batch:
            marker = item.get("campaignId") or item.get("senderId") or json.dumps(item, sort_keys=True)
            if marker in seen:
                continue
            seen.add(marker)
            rows.append(item)
            fresh += 1
        total = int((data.get("pagination") or {}).get("totalItems") or total or 0)
        if not batch or not fresh or (total and len(rows) >= total):
            break
        if len(batch) < PAGE_SIZE and not total:
            break
        page += 1
    return {"ok": True, "total": total}, rows


def campaigns():
    return _collect("/campaigns", page_key="pageQuery.page", limit_key="pageQuery.limit")


def senders():
    return _collect("/senders")


def _store(kind, rows):
    """Same rows the MCP download writes, so the card shows one list."""
    from .mcp_client import _item_row
    records, now = [], db.now()
    for item in rows:
        if not isinstance(item, dict):
            continue
        item_id, label, state = _item_row(kind, item)
        if not item_id:
            continue
        records.append({"connection": BLOCK, "kind": kind, "item_id": item_id,
                        "name": label[:200], "status": state[:40],
                        "payload": json.dumps(item, default=str)[:8000],
                        "updated_ts": now})
    if records:
        db.execute("DELETE FROM mcp_items WHERE connection=? AND kind=?", (BLOCK, kind))
        db.insert_many("mcp_items", records)
    return len(records)


def sync():
    """Download every campaign and sender into `mcp_items`."""
    answer_campaigns, campaign_rows = campaigns()
    answer_senders, sender_rows = senders()
    errors = [answer["error"] for answer in (answer_campaigns, answer_senders) if not answer["ok"]]
    if not answer_campaigns["ok"] and not answer_senders["ok"]:
        return {"ok": False, "error": errors[0] if errors else "Manyreach did not answer."}
    counts = {}
    if answer_campaigns["ok"]:
        counts["campaigns"] = _store("campaigns", campaign_rows)
    if answer_senders["ok"]:
        counts["senders"] = _store("senders", sender_rows)
    _save({"last_sync": db.now(), "last_counts": counts})
    db.event("manyreach", "API sync: %s" % ", ".join("%s %d" % item for item in counts.items()))
    imported = import_into_app()
    result = {"ok": True, "counts": counts, "errors": errors, "imported": imported}
    return result


def status():
    block = _block()
    counts = {kind: db.scalar("SELECT COUNT(*) FROM mcp_items WHERE connection=? AND kind=?",
                              (BLOCK, kind)) for kind in ("campaigns", "senders")}
    return {"has_key": bool(key()),
            "connected_at": int(block.get("connected_at") or 0),
            "last_sync": int(block.get("last_sync") or 0),
            "counts": counts,
            "in_app": {"mailboxes": db.scalar(
                            "SELECT COUNT(*) FROM mailboxes WHERE source='manyreach'"),
                       "sequences": db.scalar(
                            "SELECT COUNT(*) FROM sequences WHERE name LIKE '[MR] %'")},
            "base_url": BASE,
            "docs": "https://app.manyreach.com/api#v2",
            "leads_sync": dict(block.get("leads_sync") or {}),
            "uploads": dict(block.get("uploads") or {})}


# ------------------------------------------------------- prospects -> the leads table
# /prospects is the CRM address book itself: one row per contact, the fields Manyreach shows
# in its Prospects tab, `validationStatus` being Manyreach's own verdict on the address.
PROSPECT_COLUMNS = ("email", "first_name", "last_name", "company", "title", "domain", "phone",
                    "city", "country", "industry", "company_size", "website", "linkedin", "tags",
                    "notes", "source", "status", "verify_status", "verify_detail", "created_ts",
                    "updated_ts")
VERIFY_MAP = {"valid": "valid", "invalid": "invalid", "catchall": "risky", "risky": "risky",
              "disposable": "invalid", "unknown": "unverified", "unvalidated": "unverified"}
INSERT_LEAD_SQL = ("INSERT OR IGNORE INTO leads (%s) VALUES (%s)" %
                   (", ".join(PROSPECT_COLUMNS), ", ".join("?" for _ in PROSPECT_COLUMNS)))


def prospects_page(page=1, limit=PAGE_SIZE):
    """One page of the CRM address book. 1000 rows a page is the API's maximum."""
    return _request("/prospects", {"page": max(1, int(page)),
                                   "limit": max(1, min(PAGE_SIZE, int(limit)))})


def _prospect_row(item, now):
    """One Manyreach prospect as a `leads` row, or None when the address is unusable."""
    email = str(item.get("email") or "").strip().lower()
    if "@" not in email or email.startswith("@") or email.endswith("@") or len(email) > 320:
        return None
    # Manyreach prefixes every number with "ph:" and joins several with ";" - keep the first.
    phone = str(item.get("phone") or "").replace("ph:", "").split(";")[0].strip()
    tags = item.get("tags")
    if isinstance(tags, (list, tuple)):
        tags = ", ".join(str(t) for t in tags)
    verdict = str(item.get("validationStatus") or "").strip()
    domain = str(item.get("domain") or "").strip().lower() or email.rsplit("@", 1)[-1]
    return {
        "email": email,
        "first_name": str(item.get("firstName") or "")[:120],
        "last_name": str(item.get("lastName") or "")[:120],
        "company": str(item.get("company") or "")[:200],
        "title": str(item.get("jobPosition") or "")[:200],
        "domain": domain[:200],
        "phone": phone[:60],
        "city": str(item.get("city") or "")[:120],
        "country": str(item.get("country") or "")[:80],
        "industry": str(item.get("industry") or "")[:120],
        "company_size": str(item.get("companySize") or "")[:60],
        "website": str(item.get("website") or "")[:300],
        "linkedin": str(item.get("personalSocial") or "")[:300],
        "tags": str(tags or "")[:300],
        "notes": str(item.get("notes") or "")[:500],
        "source": "manyreach",
        "status": "new",
        "verify_status": VERIFY_MAP.get(verdict.lower(), "unverified"),
        "verify_detail": ("Manyreach: %s" % verdict) if verdict else "",
        "created_ts": now, "updated_ts": now,
    }


def pull_leads(page=1, limit=PAGE_SIZE):
    """Read one page of prospects and add the new addresses to `leads`.

    `idx_leads_email` is unique and the insert ignores duplicates, so walking the same pages
    again never rewrites a lead and never raises on an address that is already there.
    """
    answer = prospects_page(page=page, limit=limit)
    if not answer["ok"]:
        return answer
    data = answer["data"]
    items = data.get("items") or []
    now = db.now()
    rows = [row for row in (_prospect_row(item, now) for item in items) if row]
    added = 0
    if rows:
        values = [tuple(row[column] for column in PROSPECT_COLUMNS) for row in rows]
        cursor = db.transaction(lambda c: c.executemany(INSERT_LEAD_SQL, values))
        added = max(0, int(cursor.rowcount or 0))
    return {"ok": True, "page": int(page), "seen": len(items), "usable": len(rows),
            "added": added, "skipped": len(rows) - added,
            "total": int((data.get("pagination") or {}).get("totalItems") or 0)}


# ------------------------------------------------------- into the app itself
def _text_of(value):
    """The campaign body is HTML; a sequence step is plain text."""
    import html as html_mod
    import re as re_mod
    text = re_mod.sub(r"<br\s*/?>|</p>|</div>", "\n", value or "", flags=re_mod.I)
    text = re_mod.sub(r"<[^>]+>", "", text)
    text = html_mod.unescape(text)
    return "\n".join(line.strip() for line in text.splitlines() if line.strip())


def _smtp_security(port):
    if int(port or 0) == 465:
        return "ssl"
    if int(port or 0) == 25:
        return "none"
    return "starttls"


def _sequence_stats(item):
    """The campaign's own numbers, as Manyreach shows them in its campaign table."""
    senders = [part for part in str(item.get("fromEmails") or "").split(",") if part.strip()]
    return {
        "source": "manyreach",
        "external_id": item.get("campaignId"),
        "prospects": int(item.get("prospectCount") or 0),
        "reached": int(item.get("sentCount") or 0),
        "opened": int(item.get("openCount") or 0),
        "clicked": int(item.get("clickCount") or 0),
        "replied": int(item.get("replyCount") or 0),
        "interested": int(item.get("interestedCount") or 0),
        "won": int(item.get("conversionCount") or 0),
        "bounced": int(item.get("bounceCount") or 0),
        "senders": len(senders),
        "status": str(item.get("status") or ""),
        "created_at": str(item.get("createdAt") or ""),
        "synced_ts": db.now(),
    }


def _created_ts(iso):
    """'2026-11-11T17:18:42.527Z' -> epoch seconds (0 when unparsable)."""
    from datetime import datetime, timezone
    try:
        text = str(iso or "").replace("Z", "+00:00")
        return int(datetime.fromisoformat(text).astimezone(timezone.utc).timestamp())
    except (TypeError, ValueError):
        return 0


def campaign_totals(campaign_id, date_start="", date_end=""):
    """GET /campaigns/{id}/stats - the opens, clicks and replies as time series, summed."""
    if not campaign_id:
        return {"ok": False, "error": "No campaign id."}
    params = {}
    if date_start:
        params["dateStart"] = date_start
    if date_end:
        params["dateEnd"] = date_end
    path = "/campaigns/%d/stats" % int(campaign_id)
    if params:
        path += "?" + urllib.parse.urlencode(params)
    answer = _request(path)
    if not answer["ok"]:
        return answer
    data = answer.get("data") or {}

    def total(key):
        """A series is {"count": [...], "openCount": [...]} with nulls where nothing happened."""
        series = data.get(key)
        if isinstance(series, dict):
            values = series.get("count") or series.get("openCount") or []
        elif isinstance(series, list):
            values = series
        else:
            values = []
        value = 0
        for point in values:
            if isinstance(point, (int, float)):
                value += point
            elif isinstance(point, dict):
                for field in ("value", "count", "total", "y"):
                    if isinstance(point.get(field), (int, float)):
                        value += point[field]
                        break
        return value

    return {"ok": True, "opened": total("opensSeries"), "clicked": total("clicksSeries"),
            "replied": total("replySeries"), "sent": total("sentSeries")}


def import_into_app():
    """Senders become mailboxes, campaigns become one-step sequences.

    Both keep their Manyreach mark in the name (`[MR]` for sequences) or the `source` column
    (mailboxes), so a second import never duplicates them, and a mailbox with no password is
    created inactive - it is visible and editable, but the send queue will not touch it until
    the password is filled in.
    """
    rows = db.rows("SELECT kind, payload FROM mcp_items WHERE connection=?", (BLOCK,))
    known_boxes = {str(row["from_email"] or "").lower() for row in db.rows("SELECT from_email FROM mailboxes")}
    known_sequences = {str(row["name"] or "").lower() for row in db.rows("SELECT name FROM sequences")}
    added_boxes = skipped_boxes = no_password = inactive = 0
    added_sequences = skipped_sequences = updated_sequences = 0
    lookups = 0
    now = db.now()
    for row in rows:
        try:
            item = json.loads(row["payload"] or "{}")
        except ValueError:
            continue
        if row["kind"] == "senders":
            email = str(item.get("email") or "").strip().lower()
            if not email or email in known_boxes:
                skipped_boxes += 1
                continue
            smtp_port = int(item.get("customSmtpPort") or 587)
            password = ""            # the API never returns it
            active = 0 if item.get("disconnected") else 1
            if not password:
                no_password += 1
                active = 0
            db.insert("mailboxes", {
                "name": (item.get("fromName") or email)[:80],
                "from_name": str(item.get("fromName") or "")[:120],
                "from_email": email, "reply_to": str(item.get("replyTo") or "")[:200],
                "smtp_host": str(item.get("customSmtpServer") or "")[:200],
                "smtp_port": smtp_port, "smtp_security": _smtp_security(smtp_port),
                "smtp_user": str(item.get("customSmtpUsername") or email)[:200],
                "smtp_pass": password,
                "imap_host": str(item.get("customImapServer") or "")[:200],
                "imap_port": int(item.get("customImapPort") or 993),
                "imap_user": str(item.get("customImapUsername") or email)[:200],
                "imap_pass": password,
                "daily_limit": int(item.get("dailyLimit") or 30),
                "signature": str(item.get("signature") or "")[:4000],
                "active": active, "last_send_ts": 0, "created_ts": now,
                "auth_type": "password", "source": "manyreach"})
            known_boxes.add(email)
            added_boxes += 1
            inactive += 1 if not active else 0
        elif row["kind"] == "campaigns":
            name = str(item.get("name") or "").strip()
            if not name:
                skipped_sequences += 1
                continue
            label = ("[MR] " + name)[:120]
            stats = _sequence_stats(item)
            # The list endpoint reports prospects, sends, replies and conversions but leaves
            # opens and clicks at zero; those live in the campaign's own stats series.
            if int(item.get("sentCount") or 0) > 0 and not stats["opened"] and lookups < 25:
                lookups += 1
                series = campaign_totals(
                    item.get("campaignId"),
                    date_start=str(item.get("createdAt") or "")[:10],
                    date_end="")
                if series.get("ok"):
                    stats["opened"] = int(series.get("opened") or 0)
                    stats["clicked"] = int(series.get("clicked") or 0)
                    stats["replied"] = max(stats["replied"], int(series.get("replied") or 0))
                    stats["series_ts"] = db.now()
            encoded = json.dumps(stats)
            existing = db.one("SELECT * FROM sequences WHERE lower(name)=?", (label.lower(),))
            if existing:
                # The campaign is already here: refresh its numbers, never touch its steps.
                if (existing.get("stats_json") or "") != encoded:
                    db.update("sequences", existing["id"],
                              {"stats_json": encoded,
                               "created_ts": (_created_ts(item.get("createdAt"))
                                              or existing.get("created_ts") or now)})
                    updated_sequences += 1
                else:
                    skipped_sequences += 1
                continue
            sequence_id = db.insert("sequences", {"name": label,
                                                  "created_ts": _created_ts(item.get("createdAt")) or now,
                                                  "active": 1, "stats_json": encoded})
            db.insert("steps", {
                "sequence_id": sequence_id, "step_no": 1, "delay_days": 0,
                "subject": str(item.get("subject") or name)[:200],
                "body": _text_of(item.get("body"))[:8000]})
            known_sequences.add(label.lower())
            added_sequences += 1
    if added_boxes or added_sequences:
        db.event("manyreach", "imported %d mailboxes, %d sequences" % (added_boxes, added_sequences))
    return {"ok": True, "mailboxes": added_boxes, "mailboxes_skipped": skipped_boxes,
            "mailboxes_without_password": no_password, "sequences": added_sequences,
            "sequences_updated": updated_sequences,
            "sequences_skipped": skipped_sequences}


# ------------------------------------------------------- Leads -> prospects (bulk upload)
# POST /prospects/bulk is an upsert keyed on the address: an address Manyreach has never seen
# is inserted, one it already holds is updated in place. The same call therefore uploads a lead
# and enriches the copy already in the CRM.
EMAIL_RE = re.compile(r"[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}")


def is_valid_email(email):
    email = str(email or "").strip()
    if "@" not in email or len(email) > 256:
        return False
    if any(char in email for char in " \t()<>,;\n"):
        return False
    local, _, domain = email.rpartition("@")
    return bool(local) and "." in domain


def _doc(raw):
    """A domain row's `data` column as {field: [text, ...]} - the shape the exporter uses."""
    try:
        doc = json.loads(raw) if raw else {}
    except (TypeError, ValueError):
        return {}
    if not isinstance(doc, dict):
        return {}
    out = {}
    for key, value in doc.items():
        if isinstance(value, (list, tuple)):
            cleaned = [str(v) for v in value if v not in (None, "")]
        elif value in (None, ""):
            cleaned = []
        else:
            cleaned = [str(value)]
        if cleaned:
            out[key] = cleaned
    return out


def _texts(value):
    if isinstance(value, (list, tuple)):
        return [str(v).strip() for v in value if str(v).strip()]
    text = str(value or "").strip()
    return [text] if text else []


def emails_in_record(record):
    """Every valid address any field of a domain record holds, deduplicated."""
    found, seen = [], set()
    for values in record.values():
        for value in _texts(values):
            for email in EMAIL_RE.findall(value):
                lowered = email.lower()
                if lowered not in seen and is_valid_email(lowered):
                    seen.add(lowered)
                    found.append(lowered)
    return found


def _put(prospect, key, value, limit):
    text = str(value or "").strip()
    if text:
        prospect[key] = text[:limit]


def _site(value):
    text = str(value or "").strip()
    if text and not text.lower().startswith("http"):
        text = "https://" + text
    return text


def _first(record, keys):
    for key in keys:
        values = _texts(record.get(key))
        if values:
            return values[0]
    return ""


def prospect_from_lead(row):
    """One `leads` row as a Manyreach prospect (new address inserted, known one updated)."""
    email = str(row.get("email") or "").strip().lower()
    prospect = {"email": email[:256]}
    _put(prospect, "domain", str(row.get("domain") or "").strip().lower()
         or email.rpartition("@")[2], 180)
    _put(prospect, "firstName", row.get("first_name"), 512)
    _put(prospect, "lastName", row.get("last_name"), 512)
    _put(prospect, "company", row.get("company"), 512)
    _put(prospect, "jobPosition", row.get("title"), 512)
    _put(prospect, "phone", row.get("phone"), 512)
    _put(prospect, "city", row.get("city"), 512)
    _put(prospect, "country", row.get("country"), 512)
    _put(prospect, "industry", row.get("industry"), 512)
    _put(prospect, "companySize", row.get("company_size"), 32)
    _put(prospect, "website", _site(row.get("website")), 512)
    _put(prospect, "personalSocial", row.get("linkedin"), 512)
    notes = "; ".join(part for part in (row.get("description"), row.get("notes")) if part)
    _put(prospect, "notes", notes, 6000)
    # The app's own bookkeeping rides along in spare custom fields, so it shows in the CRM.
    _put(prospect, "custom1", row.get("tags"), 2000)
    _put(prospect, "custom2", row.get("source"), 2000)
    _put(prospect, "custom3", row.get("verify_detail"), 2000)
    return prospect


_TAKEN = ("company", "company_name", "name", "business", "website", "url", "site", "web",
          "phone", "telephone", "tel", "phone_number", "city", "town", "location",
          "country", "country_code", "industry", "industry_name", "sector", "category",
          "email", "domain")


def prospect_from_domain(domain, record, email):
    """A domain record plus one address, as a Manyreach prospect (the exporter's own mapping)."""
    prospect = {"email": email[:256], "domain": str(domain or "").strip().lower()[:180]}
    _put(prospect, "company", _first(record, ("company", "company_name", "name", "business")), 512)
    _put(prospect, "website", _site(_first(record, ("website", "url", "site", "web"))), 512)
    _put(prospect, "phone", _first(record, ("phone", "telephone", "tel", "phone_number")), 512)
    _put(prospect, "city", _first(record, ("city", "town", "location")), 512)
    _put(prospect, "country", _first(record, ("country", "country_code")), 512)
    _put(prospect, "industry", _first(record, ("industry", "industry_name", "sector", "category")), 512)
    prefix = email.split("@")[0]
    parts = [part for part in prefix.split(".") if part]
    _put(prospect, "firstName", (parts[0] if parts else prefix).capitalize(), 512)
    if len(parts) > 1:
        _put(prospect, "lastName", parts[-1].capitalize(), 512)
    slot = 1
    for key, values in record.items():
        if slot > 20:
            break
        if key in _TAKEN or not values:
            continue
        joined = "; ".join(text[:100] for text in _texts(values)[:5])
        if joined:
            prospect["custom%d" % slot] = joined[:2000]
            slot += 1
    return prospect


def bulk_upload(prospects, list_id=None, campaign_id=None):
    """POST /prospects/bulk - up to 100 prospects a call, upserted on the address."""
    rows = [p for p in (prospects or []) if str(p.get("email") or "").strip()][:100]
    if not rows:
        return {"ok": True, "sent": 0, "inserted": 0, "updated": 0, "duplicates": 0}
    params = {}
    if list_id:
        params["listId"] = int(list_id)
    if campaign_id:
        params["campaignId"] = int(campaign_id)
    answer = _post("/prospects/bulk", {"prospects": rows}, params)
    if not answer["ok"]:
        return answer
    data = answer["data"] or {}
    return {"ok": True, "sent": len(rows),
            "inserted": int(data.get("prospectsInserted") or 0),
            "updated": int(data.get("prospectsUpdated") or 0),
            "duplicates": int(data.get("duplicatesInBatch") or 0)}
