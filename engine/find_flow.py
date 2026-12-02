"""The rest of the Find loop: scan a file, verify the list, start the army.

The Find page already searches the company export. This module adds the three
steps Explee sells as one flow:

  scan()      read any CSV, Excel, JSON, Parquet, DuckDB or SQLite file and keep
              the rows that look like buyers for the offer that is open.
  verify()    check the addresses in the open list (MX by default) and write
              the verdict back to the lead when it is already stored.
  start_auto() stage the list for the offer, reuse the soldiers and mailboxes
              that already send for it, and let the normal Army tick write and
              queue (or send) one personalised email per contact.

The long parts run in a background thread. The page polls a job id, so a click
never blocks the browser and the same code works for a 10-row CSV and a 25k-row
export.
"""
import json
import os
import re
import threading
import time

from . import army, config, crawl, db, importer, mail, net, site_read, verify

MAX_SCAN_ROWS = 25000
MAX_VERIFY = 500
MAX_STAGE = 500
MAX_RECOVER = 60
AUTO_ENRICH = 10                 # read at most this many company sites while staging
SCAN_SECONDS = 120
RECOVER_SECONDS = 240
JOB_TTL = 3600

# Offer keywords are a buying profile, not a search query. These words appear on
# almost every company site, so a hit on one of them alone is not a lead.
STOP = set("""the and for with your you our that this from are was were will can all
any more most about into than then them they their there here what when where which
who how not but its have has had does did get got make made just one two new free
now best top use used using page home site click learn read see works work pick could
would should everything instantly together think bring build custom plug seconds
thousands countless start today book demo contact pricing software platform tool
business company solution solutions service services app product products online
system systems data digital global quality professional reliable modern simple smart
enterprise employees employee team teams""".split())

_JOBS = {}
_JOBS_LOCK = threading.Lock()
_AUTO = {}
_AUTO_LOCK = threading.Lock()


def _norm(value):
    return re.sub(r"\s+", " ", str(value or "")).strip().lower()


def _offer_by_name(name):
    name = (name or "").strip()
    if not name:
        return None
    return db.one("SELECT * FROM offers WHERE name = ? COLLATE NOCASE", (name,))


def _prune():
    cutoff = time.time() - JOB_TTL
    with _JOBS_LOCK:
        for key in [k for k, v in _JOBS.items() if v.get("started", 0) < cutoff]:
            _JOBS.pop(key, None)


def _public(job):
    if not job:
        return None
    keys = ("status", "stage", "scanned", "matched", "total_rows", "files", "error",
            "note", "took_ms", "staged", "added", "skipped", "soldiers", "enriched",
            "tick", "checked", "found", "total")
    out = {key: job.get(key) for key in keys if key in job}
    out["started"] = job.get("started")
    return out


def _job_update(job_id, **fields):
    with _JOBS_LOCK:
        job = _JOBS.get(job_id)
        if job:
            job.update(fields)


def _auto_update(offer_id, **fields):
    with _AUTO_LOCK:
        job = _AUTO.get(offer_id)
        if job:
            job.update(fields)


# ------------------------------------------------------------------ terms
def _offer_terms(offer):
    """The phrases and single words that make a company look like a buyer."""
    phrases = []
    raw = (offer.get("keywords") or "") + "," + (offer.get("category") or "")
    for part in re.split(r"[,;|\n]+", raw):
        text = _norm(part)
        if len(text) < 3 or text in phrases:
            continue
        if re.fullmatch(r"[\d\s\-+]+", text):       # size bands, not buyers
            continue
        phrases.append(text)
    tokens = []
    for word in re.findall(r"[a-z0-9][a-z0-9+&.-]{2,}", _norm(raw)):
        word = word.strip(".-")
        if len(word) >= 3 and word not in STOP and word not in tokens:
            tokens.append(word)
    return phrases[:40], tokens[:80]


def _columns(headers):
    """target field -> the header that holds it, using the importer's aliases."""
    normed = {}
    for header in headers or []:
        normed.setdefault(importer.norm_header(header), header)
    found = {}
    for field, aliases in importer.ALIASES.items():
        for want in aliases:
            key = importer.norm_header(want)
            if key in normed:
                found[field] = normed[key]
                break
    return found


def _values(row, cols):
    out = {}
    for field, header in cols.items():
        out[field] = row.get(header, "")
    return out


def _score(values, phrases, tokens):
    hay = _norm(" ".join(str(v or "") for v in values.values()))
    if not hay:
        return 0.0, []
    industry = _norm(values.get("industry"))
    score = 0.0
    hits = []
    for phrase in phrases:
        if phrase and phrase in hay:
            score += 3.0
            hits.append(phrase)
            if phrase in industry:
                score += 2.0
    for token in tokens:
        if token in hay:
            score += 1.0
            if token in industry:
                score += 2.0
            if token not in hits:
                hits.append(token)
    if values.get("email"):
        score += 0.5
    return score, hits[:6]


def _passes(values, brief):
    brief = brief or {}
    country = _norm(brief.get("country"))
    if country and country not in _norm(values.get("country")):
        return False
    band = (brief.get("size") or "").strip().lower()
    if band:
        bucket = importer.size_bucket(values.get("company_size"))
        if bucket:
            small = bucket in ("1-10", "11-50")
            mid = bucket in ("51-200", "201-500")
            if band == "small" and not small:
                return False
            if band == "mid" and not mid:
                return False
            if band == "large" and bucket not in ("501-1000", "1000+"):
                return False
    return True


def _item(values, score, hits):
    email = importer.clean_email(values.get("email"))
    domain = (importer.clean_domain(values.get("domain"))
              or importer.clean_domain(values.get("website"))
              or (email.rsplit("@", 1)[-1] if "@" in email else ""))
    domain = importer.clean_domain(domain) or domain
    company = (values.get("company") or "").strip()[:200] or domain
    first = (values.get("first_name") or "").strip()
    last = (values.get("last_name") or "").strip()
    if not first and not last:
        first, last = importer.split_name(values.get("name") or "")
    contact = " ".join(x for x in [first, last] if x).strip()
    website = (values.get("website") or "").strip()
    if not website and domain:
        website = "https://" + domain
    industry = (values.get("industry") or "").strip()
    size = importer.size_bucket(values.get("company_size")) or (values.get("company_size") or "").strip()
    country = (values.get("country") or "").strip()
    why = " - ".join(x for x in [industry, size, country] if x)
    if hits:
        why = (why + " - matched " if why else "matched ") + ", ".join(hits)
    return {
        "domain": domain,
        "company": company,
        "industry": industry,
        "company_size": size,
        "country": country,
        "city": (values.get("city") or "").strip(),
        "website": website,
        "description": (values.get("description") or "")[:300],
        "technologies": (values.get("technologies") or "")[:200],
        "email": email,
        "contact": contact,
        "title": (values.get("title") or "").strip(),
        "score": round(score, 1),
        "rank": round(score, 1),
        "why": why,
        "blockers": "",
    }


def _sql_quote(value):
    return "'" + str(value or "").replace("'", "''") + "'"


def _offer_where(info, offer, headers):
    """A DuckDB/SQLite export with offer columns is filtered before it is read."""
    if info.get("kind") not in ("duckdb", "sqlite"):
        return ""
    normed = {importer.norm_header(h) for h in headers or []}
    parts = []
    if "offer" in normed and offer.get("name"):
        parts.append("offer = " + _sql_quote(offer["name"]))
    elif "offer_id" in normed and offer.get("id"):
        parts.append("offer_id = %d" % int(offer["id"]))
    if "ok" in normed:
        parts.append("ok = '1'")
    return " AND ".join(parts)


# ------------------------------------------------------------------ scan
def start_scan(paths, offer_name, brief=None, max_rows=MAX_SCAN_ROWS):
    paths = [str(p) for p in (paths or []) if str(p or "").strip()]
    if not paths:
        return {"ok": False, "error": "Choose a file to scan first."}
    offer = _offer_by_name(offer_name)
    if not offer:
        return {"ok": False, "error": "Pick one of your offers first."}
    try:
        cap = max(500, min(200000, int(max_rows or MAX_SCAN_ROWS)))
    except (TypeError, ValueError):
        cap = MAX_SCAN_ROWS
    _prune()
    job_id = "scan-%d" % int(time.time() * 1000)
    with _JOBS_LOCK:
        _JOBS[job_id] = {
            "ok": True, "id": job_id, "status": "running", "scanned": 0,
            "matched": 0, "total_rows": 0, "files": [], "items": [], "error": "",
            "note": "", "took_ms": 0, "started": time.time(), "max_rows": cap,
        }
    thread = threading.Thread(target=_scan_worker,
                              args=(job_id, paths, offer, brief or {}, cap),
                              name="find-scan", daemon=True)
    thread.start()
    return {"ok": True, "job_id": job_id}


def scan_status(job_id):
    with _JOBS_LOCK:
        job = _JOBS.get(job_id or "")
        if not job:
            return {"ok": False, "error": "That scan is gone. Start it again."}
        out = _public(job)
        if job.get("status") == "done":
            out["items"] = list(job.get("items") or [])
    out["ok"] = True
    return out


def _scan_worker(job_id, paths, offer, brief, max_rows):
    started = time.time()
    deadline = started + SCAN_SECONDS
    phrases, tokens = _offer_terms(offer)
    found = []
    seen = set()
    scanned = 0
    total_rows = 0
    files = []
    note = ""
    error = ""
    try:
        for path in paths:
            if scanned >= max_rows or time.time() >= deadline:
                break
            info = importer.inspect_source(path)
            if not info.get("ok"):
                files.append({"path": path, "name": os.path.basename(path),
                              "error": info.get("error") or "Could not open it."})
                continue
            table = info.get("table") or ""
            headers = info.get("columns") or []
            where = _offer_where(info, offer, headers)
            try:
                headers, rows = importer.iter_source_rows(
                    path, table=table, where=where, limit=max_rows)
            except Exception as exc:                 # noqa: BLE001 - one bad file
                files.append({"path": path, "name": info.get("name") or os.path.basename(path),
                              "error": str(exc)[:200]})
                continue
            cols = _columns(headers)
            file_rows = 0
            file_hits = 0
            for row in rows:
                scanned += 1
                file_rows += 1
                if scanned % 500 == 0:
                    _job_update(job_id, scanned=scanned, matched=len(found),
                                total_rows=total_rows, files=list(files))
                if scanned >= max_rows or time.time() >= deadline:
                    break
                values = _values(row, cols)
                if not _passes(values, brief):
                    continue
                score, hits = _score(values, phrases, tokens)
                if score < 1.0:
                    continue
                item = _item(values, score, hits)
                key = (item.get("email") or "").lower() or item.get("domain") or ""
                if not key or key in seen:
                    continue
                seen.add(key)
                found.append(item)
                file_hits += 1
            files.append({"path": path, "name": info.get("name") or os.path.basename(path),
                          "scanned": file_rows, "matched": file_hits,
                          "rows": info.get("rows")})
            if isinstance(info.get("rows"), int):
                total_rows += int(info.get("rows") or 0)
            else:
                total_rows += file_rows
        if time.time() >= deadline and scanned < max_rows:
            note = "Stopped after %ss - raise the row cap to scan more." % SCAN_SECONDS
        found.sort(key=lambda x: (-x["score"], not bool(x["email"]), x["company"].lower()))
        _job_update(job_id, status="done", scanned=scanned, matched=len(found),
                    total_rows=total_rows, files=files, items=found[:MAX_STAGE],
                    note=note, took_ms=int((time.time() - started) * 1000))
    except Exception as exc:                         # noqa: BLE001 - report, never crash
        error = str(exc)[:300]
        _job_update(job_id, status="error", error=error, scanned=scanned,
                    matched=len(found), files=files,
                    took_ms=int((time.time() - started) * 1000))


# ------------------------------------------------------------------ verify
def verify_items(items, limit=200):
    items = [dict(x) for x in (items or [])]
    if not items:
        return {"ok": False, "error": "Search or scan some leads first."}
    try:
        limit = max(1, min(MAX_VERIFY, int(limit or 200)))
    except (TypeError, ValueError):
        limit = 200
    opts = config.load_settings().get("verify", {})
    counts = {"valid": 0, "risky": 0, "invalid": 0, "unknown": 0}
    out = []
    for index, item in enumerate(items):
        if index >= limit:
            out.append(item)
            continue
        email = (item.get("email") or "").strip()
        if not email:
            item["verify_status"] = ""
            item["verify_detail"] = "No email to check."
            out.append(item)
            continue
        result = verify.verify(email, opts)
        item["verify_status"] = result["status"]
        item["verify_detail"] = result["detail"]
        counts[result["status"]] = counts.get(result["status"], 0) + 1
        out.append(item)

    checked = [x for x in out if x.get("email") and x.get("verify_status")]

    def write(conn):
        for item in checked:
            conn.execute("UPDATE leads SET verify_status=?, verify_detail=?, updated_ts=? "
                         "WHERE email=?", (item["verify_status"], item.get("verify_detail") or "",
                                           db.now(), item["email"]))

    if checked:
        try:
            db.transaction(write)
        except Exception:                            # noqa: BLE001 - the list still shows
            pass
    db.event("verify", "%d addresses checked from Find" % len(checked))
    return {"ok": True, "items": out, "checked": len(checked), "results": counts}


# -------------------------------------------------------------- find emails
def _needs_email(item):
    status = (item.get("verify_status") or "").lower()
    email = (item.get("email") or "").strip()
    if status == "invalid":
        return True
    return not email or "@" not in email


def _item_domain(item):
    for value in (item.get("domain"), item.get("website")):
        host = net.domain_of(value or "")
        if host:
            return host
    email = (item.get("email") or "").strip()
    if "@" in email:
        return net.domain_of(email.rsplit("@", 1)[-1])
    return ""


def start_recover(items, limit=MAX_RECOVER):
    """Read the company site for every invalid or missing address and pick a live one."""
    items = [dict(x) for x in (items or [])]
    targets = [x for x in items if _needs_email(x)]
    if not targets:
        return {"ok": False, "error": "No invalid or missing addresses to look up."}
    try:
        cap = max(1, min(MAX_RECOVER, int(limit or MAX_RECOVER)))
    except (TypeError, ValueError):
        cap = MAX_RECOVER
    targets = targets[:cap]
    _prune()
    job_id = "recover-%d" % int(time.time() * 1000)
    with _JOBS_LOCK:
        _JOBS[job_id] = {
            "ok": True, "id": job_id, "status": "running", "stage": "reading sites",
            "checked": 0, "found": 0, "total": len(targets), "items": [], "error": "",
            "note": "", "took_ms": 0, "started": time.time(),
        }
    thread = threading.Thread(target=_recover_worker, args=(job_id, targets),
                              name="find-recover", daemon=True)
    thread.start()
    return {"ok": True, "job_id": job_id, "total": len(targets)}


def recover_status(job_id):
    with _JOBS_LOCK:
        job = _JOBS.get(job_id or "")
        if not job:
            return {"ok": False, "error": "That lookup is gone. Start it again."}
        out = _public(job)
        if job.get("status") == "done":
            out["items"] = list(job.get("items") or [])
    out["ok"] = True
    return out


def _recover_worker(job_id, targets):
    started = time.time()
    deadline = started + RECOVER_SECONDS
    opts = config.load_settings().get("verify", {})
    updated = []
    checked = found = 0
    note = ""
    try:
        for item in targets:
            if time.time() >= deadline:
                note = "Stopped at the time limit - run it again for the rest."
                break
            checked += 1
            domain = _item_domain(item)
            if not domain:
                item["recover_note"] = "No domain to read."
                updated.append(item)
                _job_update(job_id, checked=checked, found=found)
                continue
            _job_update(job_id, stage="reading " + domain, checked=checked, found=found)
            try:
                site = crawl.crawl_domain(domain, max_pages=3, pause=0.3)
            except Exception as exc:                 # noqa: BLE001 - one site, not the job
                site = {"emails": [], "error": str(exc)}
            picked = picked_status = picked_detail = ""
            for candidate in (site.get("emails") or [])[:5]:
                result = verify.verify(candidate, opts)
                if result.get("status") == "valid":
                    picked, picked_status = candidate, "valid"
                    picked_detail = result.get("detail") or ""
                    break
                if not picked and result.get("status") == "risky":
                    picked, picked_status = candidate, "risky"
                    picked_detail = result.get("detail") or ""
            if picked:
                item["email_old"] = item.get("email") or ""
                item["email"] = picked
                item["verify_status"] = picked_status
                item["verify_detail"] = ("Found on the company site. " + picked_detail).strip()
                item["recover_note"] = "found " + picked
                if not item.get("website"):
                    item["website"] = "https://" + domain
                found += 1
            else:
                item["recover_note"] = "No working address on the site."
            updated.append(item)
            _job_update(job_id, checked=checked, found=found)
        _job_update(job_id, status="done", stage="done", items=updated, note=note,
                    took_ms=int((time.time() - started) * 1000))
    except Exception as exc:                         # noqa: BLE001 - report, never crash
        _job_update(job_id, status="error", error=str(exc)[:300], items=updated,
                    took_ms=int((time.time() - started) * 1000))


# ------------------------------------------------------------------ auto
def start_auto(offer_name, items, send_now=False, stage_only=False, limit=MAX_STAGE):
    offer = _offer_by_name(offer_name)
    if not offer:
        return {"ok": False, "error": "Pick one of your offers first."}
    items = [dict(x) for x in (items or [])]
    if not items:
        return {"ok": False, "error": "Search or scan some leads first."}
    try:
        limit = max(1, min(MAX_STAGE, int(limit or MAX_STAGE)))
    except (TypeError, ValueError):
        limit = MAX_STAGE
    offer_id = int(offer["id"])
    with _AUTO_LOCK:
        current = _AUTO.get(offer_id)
        if current and current.get("status") == "running":
            return {"ok": True, "already": True, "job": _public(current)}
        _AUTO[offer_id] = {
            "ok": True, "status": "running", "stage": "staging", "staged": 0,
            "added": 0, "skipped": 0, "soldiers": 0, "enriched": 0,
            "error": "", "started": time.time(), "took_ms": 0, "tick": None,
        }
    thread = threading.Thread(
        target=_auto_worker,
        args=(offer, items[:limit], bool(send_now), bool(stage_only)),
        name="find-auto", daemon=True)
    thread.start()
    return {"ok": True, "offer_id": offer_id, "job": _public(_AUTO.get(offer_id))}


def _auto_worker(offer, items, send_now, stage_only):
    offer_id = int(offer["id"])
    started = time.time()
    try:
        _auto_update(offer_id, stage="reading websites")
        enriched = _enrich(items, AUTO_ENRICH)
        _auto_update(offer_id, enriched=enriched, stage="staging leads")
        staged, added, skipped = _stage(offer, items)
        _auto_update(offer_id, staged=staged, added=added, skipped=skipped,
                     stage="finding mailboxes")
        soldiers = _soldiers(offer_id)
        if not soldiers:
            army.deploy([offer_id])
            soldiers = _soldiers(offer_id)
        if not soldiers:
            raise RuntimeError("No soldier has a free mailbox for this offer. Add a mailbox, "
                               "or pause a soldier on another offer first.")
        _auto_update(offer_id, soldiers=len(soldiers))
        army.save_settings({"auto": True, "review_first": not send_now})
        if stage_only:
            _auto_update(offer_id, status="done", stage="staged",
                         tick={"ok": True, "action": "staged"},
                         took_ms=int((time.time() - started) * 1000))
            return
        _auto_update(offer_id, stage="writing" if not send_now else "sending")
        result = {}
        for _ in range(3):
            result = army.tick(force=True, offer_id=offer_id)
            if result.get("action") != "busy":
                break
            time.sleep(5)
        if not result.get("drafted") and not result.get("sent"):
            notes = list(result.get("notes") or [])
            notes.append("No email was written this tick - check the Army writer in Settings.")
            result["notes"] = notes
        _auto_update(offer_id, status="done", stage="automatic", tick=result,
                     took_ms=int((time.time() - started) * 1000))
    except Exception as exc:                         # noqa: BLE001 - the page shows it
        _auto_update(offer_id, status="error", error=str(exc)[:300],
                     took_ms=int((time.time() - started) * 1000))


def _enrich(items, limit):
    """Read a few company sites so the writer has a real observation to use."""
    done = 0
    for item in items[:limit]:
        if done >= limit:
            break
        if not (item.get("website") or item.get("domain")):
            continue
        url = item.get("website") or ("https://" + item["domain"])
        try:
            html = net.text(url, timeout=12, retries=0)
            if len(html or "") < 200:
                continue
            fields = site_read.read_html(html, net.domain_of(url))
        except Exception:                            # noqa: BLE001 - a dead site is fine
            continue
        item["site_name"] = fields.get("name") or ""
        item["site_description"] = fields.get("description") or ""
        item["site_keywords"] = fields.get("keywords") or ""
        if not item.get("description"):
            item["description"] = fields.get("description") or ""
        done += 1
    return done


def _soldiers(offer_id):
    return db.rows("SELECT s.id, s.name, s.state, s.xp, s.mailbox_id, m.from_email "
                   "FROM soldiers s LEFT JOIN mailboxes m ON m.id=s.mailbox_id "
                   "WHERE s.offer_id=? AND s.state IN ('training','active') ORDER BY s.id",
                   (offer_id,))


def _profile(item, email, domain):
    first = (item.get("contact") or "").strip().split(" ", 1)
    profile = {
        "company": (item.get("company") or domain or "")[:200],
        "domain": domain,
        "email": email,
        "first_name": first[0] if first else "",
        "last_name": first[1] if len(first) > 1 else "",
        "title_person": (item.get("title") or "")[:200],
        "industry": (item.get("industry") or "")[:200],
        "company_size": (item.get("company_size") or "")[:60],
        "country": (item.get("country") or "")[:80],
        "city": (item.get("city") or "")[:80],
        "description": (item.get("description") or "")[:800],
        "technologies": (item.get("technologies") or "")[:400],
        "website": (item.get("website") or "")[:300],
        "blockers": (item.get("blockers") or "")[:500],
    }
    if item.get("site_name"):
        profile["title"] = item["site_name"][:200]
    text = " ".join(x for x in [item.get("site_description"), item.get("site_keywords")] if x)
    if text:
        profile["text"] = text[:2000]
    return profile


def _stage(offer, items):
    """Insert the leads and queue them for this offer's soldiers."""
    offer_id = int(offer["id"])
    unique = []
    seen = set()
    for item in items:
        email = importer.clean_email(item.get("email"))
        domain = (importer.clean_domain(item.get("domain"))
                  or (email.rsplit("@", 1)[-1] if "@" in email else ""))
        domain = importer.clean_domain(domain) or domain
        if not email or not domain or not mail.valid_email(email) or email in seen:
            continue
        seen.add(email)
        unique.append((item, email, domain))
    staged = added = skipped = 0
    owners = [r["id"] for r in db.rows(
        "SELECT id FROM soldiers WHERE offer_id=? AND state IN ('training','active') "
        "AND mailbox_id>0 ORDER BY id", (offer_id,))]
    load = {r["soldier_id"]: int(r["n"] or 0) for r in db.rows(
        "SELECT soldier_id, COUNT(*) n FROM army_source_contacts WHERE offer_id=? "
        "AND status='waiting' AND soldier_id>0 GROUP BY soldier_id", (offer_id,))}

    def pick_owner():
        if not owners:
            return 0
        return min(owners, key=lambda o: (load.get(o, 0), o))

    def write(conn):
        nonlocal staged, added, skipped
        for item, email, domain in unique:
            if conn.execute("SELECT 1 FROM leads_dropped WHERE email=? LIMIT 1",
                            (email,)).fetchone():
                skipped += 1
                continue
            lead = conn.execute("SELECT id,status FROM leads WHERE email=? LIMIT 1",
                                (email,)).fetchone()
            if lead:
                lead_id = lead["id"]
                if (lead["status"] or "new") not in ("new", ""):
                    skipped += 1
                    continue
            else:
                first = (item.get("contact") or "").strip().split(" ", 1)
                now = db.now()
                cursor = conn.execute(
                    "INSERT OR IGNORE INTO leads (email,first_name,last_name,company,title,"
                    "domain,city,country,industry,company_size,technologies,description,"
                    "website,source,tags,notes,created_ts,updated_ts) "
                    "VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)",
                    (email, first[0] if first else "", first[1] if len(first) > 1 else "",
                     (item.get("company") or "")[:200], (item.get("title") or "")[:200],
                     domain[:200], (item.get("city") or "")[:80],
                     (item.get("country") or "")[:80], (item.get("industry") or "")[:120],
                     (item.get("company_size") or "")[:40],
                     (item.get("technologies") or "")[:400],
                     (item.get("description") or "")[:800],
                     (item.get("website") or "")[:300], "find-auto", "find-auto",
                     (item.get("why") or "")[:400], now, now))
                if not cursor.rowcount:
                    lead = conn.execute("SELECT id,status FROM leads WHERE email=? LIMIT 1",
                                        (email,)).fetchone()
                    if not lead:
                        skipped += 1
                        continue
                    lead_id = lead["id"]
                    if (lead["status"] or "new") not in ("new", ""):
                        skipped += 1
                        continue
                else:
                    lead_id = cursor.lastrowid
                    added += 1
            profile = _profile(item, email, domain)
            owner = pick_owner()
            cursor = conn.execute(
                "INSERT OR IGNORE INTO army_source_contacts "
                "(offer_id,lead_id,domain,company,email,why,profile,status,soldier_id) "
                "VALUES (?,?,?,?,?,?,?,'waiting',?)",
                (offer_id, lead_id, domain[:200], (item.get("company") or "")[:200], email,
                 (item.get("why") or "")[:400], json.dumps(profile, ensure_ascii=False), owner))
            if cursor.rowcount:
                if owner:
                    load[owner] = load.get(owner, 0) + 1
                staged += 1
            else:
                skipped += 1

    db.transaction(write)
    return staged, added, skipped


def auto_status(offer_name):
    offer = _offer_by_name(offer_name)
    if not offer:
        return {"ok": False, "error": "Pick one of your offers first."}
    offer_id = int(offer["id"])
    with _AUTO_LOCK:
        job = _public(_AUTO.get(offer_id))
    soldiers = _soldiers(offer_id)
    counts = {}
    for row in db.rows("SELECT status, count(*) n FROM army_source_contacts "
                       "WHERE offer_id=? GROUP BY status", (offer_id,)):
        counts[row["status"]] = int(row["n"] or 0)
    drafts = {}
    for row in db.rows("SELECT status, count(*) n FROM army_drafts "
                       "WHERE offer_id=? GROUP BY status", (offer_id,)):
        drafts[row["status"]] = int(row["n"] or 0)
    events = {}
    for row in db.rows("SELECT kind, count(*) n FROM army_events WHERE offer_id=? "
                       "AND kind IN ('send','reply','positive','not_now','unsub','bounce',"
                       "'auto_reply') GROUP BY kind", (offer_id,)):
        events[row["kind"]] = int(row["n"] or 0)
    replies = sum(events.get(kind, 0) for kind in
                  ("reply", "positive", "not_now", "unsub", "bounce", "auto_reply"))
    settings = army.settings()
    return {"ok": True, "offer": offer["name"], "offer_id": offer_id,
            "soldiers": soldiers, "counts": counts, "drafts": drafts,
            "sent": events.get("send", 0), "replies": replies,
            "army": {"auto": bool(settings.get("auto")),
                     "review_first": bool(settings.get("review_first", True))},
            "job": job}
