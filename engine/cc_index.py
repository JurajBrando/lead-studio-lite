"""Matching domains against the Common Crawl URL index without keeping 170 GB on disk.

The index is the columnar (URL-level) table: `url_surtkey`, `url`, `url_host_registered_domain`,
`fetch_time`, `fetch_status`, `warc_*`. Common Crawl publishes it per crawl in its Hugging Face
bucket, `cc-index/table/cc-main/warc/crawl=<crawl>/subset=warc/part-*.parquet` (300-odd Spark
shards, ~162 GB); the dataset mirror `open-index/ccrawl-urls` carries the same table.

Each shard covers a **narrow band of `url_surtkey`** (one file spans `com,fagenmiller` to
`com,festivalkundalini`), so a lookup does not need the whole dataset:

    1. read every shard's footer once and remember its band  -> table `cc_bands`
    2. for a batch of domains, work out which band holds `com,example` and read only that shard
    3. stream the three columns that matter and aggregate per domain

A shard is still ~530 MB and 7M rows, so this is a batch operation, not a per-domain API. A
lookup reads only the one shard and row group that can hold the domain (seconds); the CDX
endpoint (`index.commoncrawl.org`) is never used because some networks cannot resolve it.

A local copy of the same table (the `M:\\index` folder, say) can be used instead: point
`cc_index.path` at it and the shards are read from disk.
"""
import glob
import json
import os
import urllib.request

from . import config, db

REPO = "open-index/ccrawl-urls"
BUCKET = "hf://buckets/commoncrawl/commoncrawl"
BUCKET_INDEX = "cc-index/table/cc-main/warc"
FIELDS = ("url_host_registered_domain", "fetch_time", "fetch_status")
BATCH = 200000


def ensure_table():
    db.execute(
        "CREATE TABLE IF NOT EXISTS cc_bands (repo TEXT NOT NULL, path TEXT NOT NULL, "
        "key_low TEXT DEFAULT '', key_high TEXT DEFAULT '', rows INTEGER DEFAULT 0, "
        "crawl TEXT DEFAULT '', PRIMARY KEY (repo, path))")


def surtkey(domain):
    """`example.com` -> `com,example`, the order the index sorts a site's URLs in."""
    parts = [part.strip().lower() for part in str(domain or "").strip().split(".") if part.strip()]
    return ",".join(reversed(parts))


def _fsspec():
    import fsspec
    return fsspec


def bucket_crawls():
    """The crawls Common Crawl mirrors in the Hugging Face bucket, newest last."""
    fs = _fsspec().filesystem("hf")
    base = "buckets/commoncrawl/commoncrawl/" + BUCKET_INDEX
    names = []
    for item in fs.ls(base, detail=True):
        name = str(item.get("name") or "")
        if item.get("type") != "directory" or "crawl=" not in name:
            continue
        names.append(name.split("crawl=")[-1])
    return sorted(names)


def bucket_shards(crawl=""):
    """The URL index shards of one crawl in the bucket, as bucket-relative paths."""
    fs = _fsspec().filesystem("hf")
    crawls = [crawl] if crawl else bucket_crawls()[-1:]
    if not crawls:
        return []
    paths = []
    for name in crawls:
        base = "buckets/commoncrawl/commoncrawl/%s/crawl=%s/subset=warc" % (BUCKET_INDEX, name)
        try:
            for item in fs.ls(base, detail=True):
                path = str(item.get("name") or "")
                if path.endswith(".parquet"):
                    paths.append(path.replace("buckets/commoncrawl/commoncrawl/", ""))
        except FileNotFoundError:
            continue
    return sorted(paths)


def _request(url, timeout=40):
    request = urllib.request.Request(url, headers={"User-Agent": "LeadStudioLite/%s" % config.VERSION})
    with urllib.request.urlopen(request, timeout=timeout) as response:
        return json.loads(response.read().decode("utf-8", "replace"))


def shards(repo=REPO, crawl=""):
    """The parquet shards of the index, optionally only one crawl's folder."""
    tree = _request("https://huggingface.co/api/datasets/%s/tree/main?recursive=true" % repo)
    paths = [item.get("path") for item in tree if str(item.get("path") or "").endswith(".parquet")]
    if crawl:
        paths = [path for path in paths if path.split("/")[-2:-1] == [crawl] or crawl in path]
    return sorted(paths)


def _fs():
    from huggingface_hub import HfFileSystem
    return HfFileSystem()


def _opener(source="bucket", repo=REPO, local_dir=""):
    """A function path -> file handle, for the bucket, the dataset mirror or a local folder."""
    if local_dir:
        return lambda path: open(os.path.join(local_dir, os.path.basename(path)), "rb")
    if source == "bucket":
        filesystem = _fsspec().filesystem("hf")
        return lambda path: filesystem.open(BUCKET + "/" + path.lstrip("/"), "rb")
    return lambda path: _fs().open("datasets/%s/%s" % (repo, path), "rb")


def _source_names(source, repo, crawl):
    """(cache key, resolved crawl) for the chosen source.

    The shard list is deliberately not part of this: listing 300 objects in the bucket on
    every run costs more than the cached lookup it would then skip, so it is fetched only
    when the cache misses.
    """
    if source == "bucket":
        name = crawl or (bucket_crawls() or [""])[-1]
        return "bucket:v2:%s" % name, name
    return repo, crawl


def _band_of(parquet, rows):
    index = parquet.schema_arrow.get_field_index("url_surtkey")
    meta = parquet.metadata
    first = meta.row_group(0).column(index).statistics
    last = meta.row_group(meta.num_row_groups - 1).column(index).statistics
    return {"key_low": (first.min or "")[:200] if first else "",
            "key_high": (last.max or "")[:200] if last else "",
            "rows": rows}


def load_bands(repo=REPO, crawl="", refresh=False, limit=0, source="bucket"):
    """Read every shard's footer once (a few KB each) and cache the band it covers.

    Default is the official index in Common Crawl's Hugging Face bucket
    (`cc-index/table/cc-main/warc/crawl=<crawl>/subset=warc/part-*.parquet`), which is the same
    layout as the local `M:\\index` copy. `source="mirror"` reads `open-index/ccrawl-urls` instead.
    """
    ensure_table()
    cache_key, resolved = _source_names(source, repo, crawl)
    cached = db.rows("SELECT * FROM cc_bands WHERE repo=?", (cache_key,))
    if cached and not refresh:
        return cached
    paths = bucket_shards(resolved) if source == "bucket" else shards(repo, resolved)
    if limit:
        paths = paths[:limit]
    opener = _opener(source, repo)
    out = []
    for path in paths:
        with opener(path) as handle:
            parquet = _pf(handle)
            band = _band_of(parquet, parquet.metadata.num_rows)
        crawl_name = path.split("crawl=")[-1].split("/")[0] if "crawl=" in path else ""
        db.execute("INSERT OR REPLACE INTO cc_bands (repo, path, key_low, key_high, rows, crawl) "
                   "VALUES (?,?,?,?,?,?)",
                   (cache_key, path, band["key_low"], band["key_high"], band["rows"], crawl_name))
        out.append({"repo": cache_key, "path": path, "crawl": crawl_name, **band})
    return out


def _pf(handle):
    import pyarrow.parquet as pq
    return pq.ParquetFile(handle)


def _bound_domain(value):
    """`com,blogspot,infidel753)/2006/11/upgrade.html` -> `com,blogspot,infidel753`."""
    return str(value or "").split(")", 1)[0].split("/", 1)[0]


def locate(key, bands):
    """Shards whose band can contain `key` (a surtkey prefix like `com,example`).

    A band's bounds are full sort keys (`com,blogspot,infidel753)/2006/...`), so the comparison
    uses the domain part of each bound: otherwise a key that is a prefix of the bound - the
    common case - would look "less than" the band's start and be missed.
    """
    hits = []
    for band in bands:
        low, high = band.get("key_low") or "", band.get("key_high") or ""
        if not low and not high:
            hits.append(band)
            continue
        if _bound_domain(low) <= key <= _bound_domain(high):
            hits.append(band)
        elif low.startswith(key) or high.startswith(key):
            hits.append(band)
    return hits


def _row_groups_for(parquet, keys):
    """{row group: set(keys)} - only the groups whose url_surtkey range can hold a key."""
    index = parquet.schema_arrow.get_field_index("url_surtkey")
    meta = parquet.metadata
    bounds = []
    for position in range(meta.num_row_groups):
        stats = meta.row_group(position).column(index).statistics
        if stats is None or not stats.min or not stats.max:
            bounds.append((position, "", ""))
        else:
            bounds.append((position, str(stats.min), str(stats.max)))
    plan = {}
    for key in keys:
        for position, low, high in bounds:
            if not low and not high:
                plan.setdefault(position, set()).add(key)
            elif _bound_domain(low) <= key <= _bound_domain(high) \
                    or low.startswith(key) or high.startswith(key):
                plan.setdefault(position, set()).add(key)
    return plan


def _is_later(when, previous):
    if previous is None:
        return True
    try:
        return when > previous
    except TypeError:
        return str(when) > str(previous)


def match(domains, repo=REPO, crawl="", local_dir="", bands=None, limit_shards=0,
          source="bucket", sample=False, progress=None):
    """{domain: pages, last capture, 200s} for the domains that appear in the index.

    Only the shard that can hold a domain is opened, and inside it only the row groups whose
    url_surtkey range covers the domain - seconds per lookup instead of a scan of the whole
    crawl. `sample=True` also keeps one 200 capture per domain, with its WARC file and byte
    range, so the caller can read the record itself.
    """
    import pyarrow as pa
    import pyarrow.compute as pc

    wanted = {}
    for domain in domains:
        clean = str(domain or "").strip().lower()
        if clean:
            wanted[clean] = surtkey(clean)
    results = {domain: {"found": False, "pages": 0, "last": None, "ok": 0, "statuses": {},
                        "sample": None}
               for domain in wanted}
    if not wanted:
        return results

    plan = {}
    if bands:
        # A band list is enough on its own: it works for the Hugging Face shards and for a
        # local copy of the same table, and it keeps a lookup to the one shard that can match.
        for domain, key in wanted.items():
            for band in locate(key, bands):
                path = band["path"]
                if local_dir:
                    path = os.path.join(local_dir, os.path.basename(path))
                    if not os.path.exists(path):
                        continue
                plan.setdefault(path, set()).add(domain)
    elif local_dir:
        for path in sorted(glob.glob(os.path.join(local_dir, "*.parquet"))):
            plan[path] = set(wanted)
    else:
        bands = load_bands(repo, crawl, source=source)
        for domain, key in wanted.items():
            for band in locate(key, bands):
                plan.setdefault(band["path"], set()).add(domain)
    plan = {path: names for path, names in plan.items() if names}
    if limit_shards:
        plan = dict(list(plan.items())[:limit_shards])

    columns = list(FIELDS)
    if sample:
        columns += ["url", "warc_filename", "warc_record_offset", "warc_record_length"]
    opener = _opener(source, repo, local_dir)
    by_key = {key: domain for domain, key in wanted.items()}
    for position, (path, names) in enumerate(sorted(plan.items())):
        with opener(path) as handle:
            parquet = _pf(handle)
            groups = _row_groups_for(parquet, [wanted[name] for name in names])
            for group, keys in sorted(groups.items()):
                table = parquet.read_row_groups([group], columns=columns)
                mask = pc.is_in(table.column("url_host_registered_domain"),
                                value_set=pa.array(sorted(by_key[key] for key in keys)))
                for row in table.filter(mask).to_pylist():
                    entry = results.get(row.get("url_host_registered_domain") or "")
                    if entry is None:
                        continue
                    entry["found"] = True
                    entry["pages"] += 1
                    status = str(row.get("fetch_status") or "")
                    if status:
                        entry["statuses"][status] = entry["statuses"].get(status, 0) + 1
                    if status == "200":
                        entry["ok"] += 1
                    when = row.get("fetch_time")
                    if when is not None and _is_later(when, entry["last"]):
                        entry["last"] = when
                    if sample and status == "200" and row.get("warc_filename"):
                        previous = entry.get("sample")
                        if previous is None or _is_later(when, previous.get("fetch_time")):
                            entry["sample"] = {
                                "url": row.get("url") or "",
                                "fetch_time": when,
                                "warc_filename": row.get("warc_filename") or "",
                                "offset": int(row.get("warc_record_offset") or 0),
                                "length": int(row.get("warc_record_length") or 0)}
        if progress:
            progress(position + 1, len(plan))
    return results


def store(results):
    """Write the matches onto the domains table (cc_pages / cc_last_crawl / cc_checked_ts)."""
    ensure_table()
    now = db.now()
    written = 0
    for domain, entry in results.items():
        if not entry.get("found"):
            db.execute("UPDATE domains SET cc_checked_ts=? WHERE domain=?", (now, domain))
            continue
        last = entry.get("last")
        stamp = ""
        if hasattr(last, "strftime"):
            stamp = last.strftime("%Y-%m-%d")
        elif last:
            stamp = str(last)[:10]
        db.execute("UPDATE domains SET cc_pages=?, cc_last_crawl=?, cc_checked_ts=? "
                   "WHERE domain=?", (int(entry.get("pages") or 0), stamp, now, domain))
        written += 1
    return written


def plan_pages(domains, bands=None, repo=REPO, crawl="", local_dir="", per_domain=2, status=200,
               source="bucket"):
    """Homepage + contact page for many domains, reading each shard **once**.

    The per-domain `pages()` re-opens a shard for every domain; a worklist builder groups the
    domains by the shard that can hold them and scans it once, which is what makes a batch of
    hundreds of thousands practical.
    """
    from . import cc_warc

    wanted = {str(domain or "").strip().lower() for domain in domains if str(domain or "").strip()}
    if not wanted:
        return []
    if bands:
        shard_plan = {}
        for domain in wanted:
            for band in locate(surtkey(domain), bands):
                path = band["path"]
                if local_dir:
                    path = os.path.join(local_dir, os.path.basename(path))
                    if not os.path.exists(path):
                        continue
                shard_plan.setdefault(path, set()).add(domain)
    elif local_dir:
        shard_plan = {path: set(wanted)
                      for path in sorted(glob.glob(os.path.join(local_dir, "*.parquet")))}
    else:
        shard_plan = {}
        for band in load_bands(repo, crawl, source=source):
            shard_plan.setdefault(band["path"], set())
        for domain in wanted:
            for band in locate(surtkey(domain), bands or load_bands(repo, crawl, source=source)):
                shard_plan.setdefault(band["path"], set()).add(domain)

    found = {}
    opener = _opener(source, repo, local_dir)
    for path, names in shard_plan.items():
        if not names:
            continue
        with opener(path) as handle:
            parquet = _pf(handle)
            columns = [name for name in PAGE_FIELDS if name in parquet.schema_arrow.names]
            for batch in parquet.iter_batches(batch_size=200000, columns=columns):
                data = {name: batch.column(index).to_pylist()
                        for index, name in enumerate(columns)}
                hosts = data.get("url_host_registered_domain") or []
                for position, host in enumerate(hosts):
                    if host not in names:
                        continue
                    if status and data.get("fetch_status") and data["fetch_status"][position] != status:
                        continue
                    if not (data.get("warc_filename") or [""])[position]:
                        continue
                    found.setdefault(host, []).append({
                        "url": (data.get("url") or [""])[position],
                        "fetch_time": (data.get("fetch_time") or [None])[position],
                        "warc_filename": data["warc_filename"][position],
                        "offset": int((data.get("warc_record_offset") or [0])[position] or 0),
                        "length": int((data.get("warc_record_length") or [0])[position] or 0)})
    planned = []
    for domain, pages in found.items():
        pages.sort(key=lambda page: (cc_warc.page_score(page["url"]), 0))
        seen, picked = set(), []
        for page in pages:
            kind = "c" if cc_warc.page_score(page["url"]) == 0 else "h"
            if kind in seen:
                continue
            seen.add(kind)
            picked.append({"domain": domain, "kind": kind, **page})
            if len(picked) >= per_domain:
                break
        planned.extend(picked)
    return planned


def pending(limit=25):
    """Domains that have not been looked up in the index yet, real TLDs first."""
    return [row["domain"] for row in db.rows(
        "SELECT domain FROM domains WHERE cc_checked_ts=0 AND domain<>'' "
        "ORDER BY first_seen_ts DESC LIMIT ?", (limit,))]


PAGE_FIELDS = ("url", "url_host_registered_domain", "fetch_time", "fetch_status",
               "warc_filename", "warc_record_offset", "warc_record_length")


def pages(domain, bands=None, repo=REPO, crawl="", local_dir="", max_pages=6, status=200,
          source="bucket"):
    """The archived pages of one domain, with the WARC coordinates to fetch each one.

    Contact/about pages come first, then the homepage, then whatever is left - a domain usually
    publishes its address on one of those.
    """
    from . import cc_warc
    domain = str(domain or "").strip().lower()
    if not domain:
        return []
    key = surtkey(domain)
    plan = []
    if bands:
        plan = [band["path"] for band in locate(key, bands)]
        if local_dir:
            plan = [os.path.join(local_dir, os.path.basename(path)) for path in plan]
            plan = [path for path in plan if os.path.exists(path)]
    elif local_dir:
        plan = sorted(glob.glob(os.path.join(local_dir, "*.parquet")))
    else:
        plan = [band["path"] for band in locate(key, load_bands(repo, crawl, source=source))]

    found = []
    opener = _opener(source, repo, local_dir)
    for path in plan:
        with opener(path) as handle:
            parquet = _pf(handle)
            columns = [name for name in PAGE_FIELDS if name in parquet.schema_arrow.names]
            for batch in parquet.iter_batches(batch_size=200000, columns=columns):
                data = {name: batch.column(index).to_pylist()
                        for index, name in enumerate(columns)}
                hosts = data.get("url_host_registered_domain") or []
                for position, host in enumerate(hosts):
                    if host != domain:
                        continue
                    if status and data.get("fetch_status") and data["fetch_status"][position] != status:
                        continue
                    if not (data.get("warc_filename") or [""])[position]:
                        continue
                    found.append({
                        "url": (data.get("url") or [""])[position],
                        "fetch_time": (data.get("fetch_time") or [None])[position],
                        "warc_filename": data["warc_filename"][position],
                        "offset": int((data.get("warc_record_offset") or [0])[position] or 0),
                        "length": int((data.get("warc_record_length") or [0])[position] or 0)})
    found.sort(key=lambda page: (cc_warc.page_score(page["url"]),
                                 -(page["fetch_time"].timestamp()
                                   if hasattr(page["fetch_time"], "timestamp") else 0)))
    return found[:max_pages]
