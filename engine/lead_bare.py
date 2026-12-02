"""Bare domains: the rows that are nothing but a domain, written out and cleared.

A fifth of the list is not a contact at all. The imports and crawls dropped in rows with no
email, no company, no website and no phone - only a domain. The app cannot start a
conversation from such a row, but the domain itself is exactly what an enrichment pass
outside the app wants. So this module does one thing with them: it writes them to a file,
one line per domain with the number of rows that carried it, and - only when asked, and
only after the whole file is on disk - removes those rows.

`bare_condition()` in `lead_clean` is the rule, so this pass and Clean the list always
agree on what a bare row is. Removal copies each row into `leads_dropped` whole, exactly
like every other removal, so "Allow them back" returns it.

The walk reads bounded id windows over the primary key, the same as `lead_clean`: a single
`WHERE <bare>` over 90M rows would answer in minutes and hold Cancel hostage.

Exporting tens of millions of distinct domains cannot be one dict in memory, and the file
is too big to sort in one go, so the sink keeps at most FLUSH domains, writes each full
batch as a sorted chunk next to the result, and merges the chunks at the end. Memory stays
flat; the file comes out sorted and de-duplicated.
"""
import csv
import heapq
import os
import shutil
import time

from . import config, db, lead_clean

WINDOW = 200000
FLUSH = 500000                                  # ~120 MB of domains before a chunk is written
SPACE_FLOOR = 400 * 1024 * 1024                 # never let the export fill the drive
QUARANTINE_REASON = "bare domain export"


class BareExportError(RuntimeError):
    """The export could not be finished, so nothing was removed."""


def _group_sql():
    """Domains of one id window and how many rows carried each, in one pass over it."""
    return ("SELECT lower(trim(domain)) AS domain, COUNT(*) AS hits FROM leads "
            "WHERE id>? AND id<=? AND " + lead_clean.bare_condition() + " GROUP BY 1")


def _folder(folder=""):
    path = (folder or "").strip() or os.path.join(config.DATA_DIR, "bare_domains")
    os.makedirs(path, exist_ok=True)
    return path


def _free_bytes(folder):
    try:
        return shutil.disk_usage(folder).free
    except OSError:
        return None


def _need_space(folder):
    free = _free_bytes(folder)
    if free is not None and free < SPACE_FLOOR:
        raise BareExportError(
            "only %.1f GB left on that drive - stopping before it fills. The list was not "
            "changed." % (free / 1073741824.0))


def _lines(part):
    with open(part, "r", encoding="utf-8") as handle:
        for line in handle:
            domain, _, hits = line.rstrip("\n").partition("\t")
            if domain:
                yield domain, int(hits or 0)


def _merge(parts):
    """Chunks are sorted; walk them together and add up a domain that sits in several."""
    current = ""
    total = 0
    for domain, hits in heapq.merge(*[_lines(part) for part in parts],
                                    key=lambda item: item[0]):
        if domain == current:
            total += hits
            continue
        if current:
            yield current, total
        current, total = domain, hits
    if current:
        yield current, total


class _Sink:
    """One line per domain with its row count, in memory only up to FLUSH entries."""

    def __init__(self, path, fmt):
        self.path = path
        self.fmt = fmt
        self.dir = path + ".parts"
        self.acc = {}
        self.parts = []
        self.domains = 0
        self.rows = 0

    def add(self, domain, hits):
        self.acc[domain] = self.acc.get(domain, 0) + hits
        if len(self.acc) >= FLUSH:
            self._spill()

    def _spill(self):
        if not self.acc:
            return
        _need_space(os.path.dirname(self.path))
        os.makedirs(self.dir, exist_ok=True)
        part = os.path.join(self.dir, "part_%05d.tsv" % (len(self.parts) + 1))
        with open(part, "w", encoding="utf-8", newline="") as handle:
            for domain in sorted(self.acc):
                handle.write("%s\t%d\n" % (domain, self.acc[domain]))
        self.parts.append(part)
        self.acc = {}

    def _write(self, items):
        _need_space(os.path.dirname(self.path))
        tmp = self.path + ".tmp"
        with open(tmp, "w", encoding="utf-8", newline="") as handle:
            if self.fmt == "csv":
                writer = csv.writer(handle, lineterminator="\n")
                writer.writerow(["domain", "hits"])
                for domain, hits in items:
                    writer.writerow([domain, hits])
                    self.domains += 1
                    self.rows += hits
            else:
                for domain, hits in items:
                    handle.write(domain + "\n")
                    self.domains += 1
                    self.rows += hits
        os.replace(tmp, self.path)

    def finish(self):
        if not self.parts:
            self._write(sorted(self.acc.items()))
            self.acc = {}
            return self.domains, self.rows
        self._spill()
        try:
            self._write(_merge(self.parts))
        finally:
            shutil.rmtree(self.dir, ignore_errors=True)
        return self.domains, self.rows

    def abort(self):
        """A stopped run leaves no half-written file and no chunks behind - and keeps the
        file an earlier run wrote, so a cancelled export never destroys a good one."""
        self.acc = {}
        shutil.rmtree(self.dir, ignore_errors=True)
        try:
            os.remove(self.path + ".tmp")
        except OSError:
            pass


def _checkpoint(ctx):
    """Fold a big write-ahead log back into the database: that is disk the list can use."""
    path = config.DB_PATH + "-wal"
    try:
        size = os.path.getsize(path)
    except OSError:
        return
    if size < 512 * 1024 * 1024:
        return
    ctx.log("write-ahead log is %.1f GB - folding it into the database first, this can take "
            "a few minutes" % (size / 1073741824.0))
    try:
        result = db.rows("PRAGMA wal_checkpoint(TRUNCATE)")
    except Exception as exc:                        # noqa: BLE001 - never fatal
        ctx.log("could not checkpoint the log: %s" % exc)
        return
    row = result[0] if result else {}
    if row.get("busy"):
        ctx.log("the log is in use - leaving it alone")
    else:
        ctx.log("log folded back, %.1f GB of the database file were rewritten"
                % (size / 1073741824.0))


def _remove_window(lo, hi, reason, keep=True):
    """Quarantine and delete the bare rows of one id window, in a single commit.

    The window's ids are read once: one commit for the whole window keeps the write-ahead
    log from being flushed thousands of times, and every statement works on primary keys.
    `keep` False skips the copy into `leads_dropped` - the rows are then gone for good, which
    is the difference between waiting for a restore and not missing the disk space at all.
    """
    ids = [row["id"] for row in db.rows(
        "SELECT id FROM leads WHERE id>? AND id<=? AND " + lead_clean.bare_condition(),
        (lo, hi))]
    if not ids:
        return 0
    names = ",".join(name for name, _ddl in db.LEAD_COLUMNS)
    now = db.now()
    batches = [tuple(ids[i:i + 800]) for i in range(0, len(ids), 800)]

    def work(c):
        moved = 0
        for batch in batches:
            marks = ",".join("?" * len(batch))
            if keep:
                c.execute(
                    "INSERT OR REPLACE INTO leads_dropped (%s, reason, dropped_ts) "
                    "SELECT %s, ?, ? FROM leads WHERE id IN (%s)" % (names, names, marks),
                    (reason, now) + batch)
            for table in ("sends", "replies", "enrollments", "signals"):
                c.execute("DELETE FROM %s WHERE lead_id IN (%s)" % (table, marks), batch)
            moved += c.execute("DELETE FROM leads WHERE id IN (%s)" % marks, batch).rowcount
        return moved

    return int(db.transaction(work) or 0)


def count():
    """How many bare rows the list holds. A full scan - the panel asks for it on request."""
    return int(db.scalar("SELECT COUNT(*) FROM leads WHERE " + lead_clean.bare_condition()) or 0)


def run(ctx, fmt="csv", remove=False, folder="", keep=True):
    """Write every bare domain to one file, then - only with remove - delete those rows."""
    fmt = "txt" if str(fmt or "").strip().lower() in ("txt", "text") else "csv"
    remove = bool(remove)
    keep = bool(keep)
    target = _folder(folder)
    name = "bare_domains_%s.%s" % (time.strftime("%Y-%m-%d"), fmt)
    path = os.path.join(target, name)
    reason = "%s %s" % (QUARANTINE_REASON, time.strftime("%Y-%m-%d"))

    total_before = db.scalar("SELECT COUNT(*) FROM leads")
    last_id = db.scalar("SELECT COALESCE(MAX(id),0) FROM leads") or 1
    ctx.log("%d leads in the list; writing %s%s"
            % (total_before, path,
               " - the rows are removed after the file is complete" if remove else
               " - the list is not changed"))
    _checkpoint(ctx)

    sink = _Sink(path, fmt)
    sql = _group_sql()
    cursor = 0
    collected = 0
    try:
        while True:
            ctx.check_cancel()
            stop = min(cursor + WINDOW, last_id)
            for row in db.rows(sql, (cursor, stop)):
                hits = int(row["hits"] or 0)
                collected += hits
                sink.add(row["domain"] or "", hits)
            ctx.progress(stop, last_id, "collecting bare domains")
            if stop * 10 // last_id > cursor * 10 // last_id:
                ctx.log("%d%% | %d rows collected" % (stop * 100 // last_id, collected))
            if stop >= last_id:
                break
            cursor = stop
        domains, rows = sink.finish()
    except BaseException:
        sink.abort()
        raise

    ctx.log("%d domains (%d rows) written to %s" % (domains, rows, path))
    summary = {"ok": True, "file": path, "format": fmt, "domains": domains, "rows": rows,
               "removed": 0, "total_before": total_before}
    if not remove:
        ctx.log("nothing was removed - this was the export only")
        return ctx.summary(**summary)

    ctx.log("removing exactly the rows that were exported - the file is safe on disk")
    removed = 0
    cursor = 0
    try:
        while True:
            ctx.check_cancel()
            stop = min(cursor + WINDOW, last_id)
            removed += _remove_window(cursor, stop, reason, keep=keep)
            ctx.progress(stop, last_id, "removing the exported rows")
            if stop * 10 // last_id > cursor * 10 // last_id:
                ctx.log("%d%% | %d rows removed" % (stop * 100 // last_id, removed))
            if stop >= last_id:
                break
            cursor = stop
    finally:
        db.cache_clear()
        db.event("leads", "bare domain export: %d row(s) removed, %d domain(s) in %s"
                 % (removed, domains, os.path.basename(path)))

    after = db.scalar("SELECT COUNT(*) FROM leads")
    ctx.log("%d rows removed | %d left in the list | the quarantine holds %d"
            % (removed, after, lead_clean.dropped_count()))
    if not keep:
        ctx.log("no copy was kept: these rows cannot be allowed back")
    ctx.log("the database file does not shrink by itself after a delete")
    summary.update({"removed": removed, "total_after": after, "kept_copy": keep,
                    "quarantined": lead_clean.dropped_count()})
    return ctx.summary(**summary)
