"""Import changes from the local changedetection.io service into Lead Studio signals."""
import difflib
import ipaddress
import json
import os
import re
import shutil
import socket
import subprocess
from pathlib import Path
from urllib.parse import urlsplit
from urllib.request import HTTPRedirectHandler, ProxyHandler, Request, build_opener
from uuid import UUID

from . import config, db

BASE_URL = "http://127.0.0.1:8793"
KINDS = {"pricing": "page_pricing_changed", "location": "page_location_changed",
         "careers": "page_careers_changed"}
PATH_WORDS = {
    "pricing": r"prices?|pricing|plans|cennik|cenník",
    "location": r"locations?|stores?|offices?|branches|filialen|pobocky|pobočky",
    "careers": r"careers?|jobs?|vacancies|hiring|karriere|kariera|kariéra",
}


class NoRedirect(HTTPRedirectHandler):
    def redirect_request(self, req, fp, code, msg, headers, newurl):
        return None


def start_local_monitor():
    """Start the installed sidecar if its loopback port is not already in use."""
    tool = shutil.which("changedetection.io")
    if not tool:
        return
    try:
        with socket.create_connection(("127.0.0.1", 8793), timeout=0.5):
            return
    except OSError:
        pass
    folder = Path(config.DATA_DIR) / "changedetection"
    folder.mkdir(parents=True, exist_ok=True)
    with (folder / "service.log").open("ab") as log:
        subprocess.Popen([tool, "-h", "127.0.0.1", "-p", "8793", "-d", str(folder), "-l", "WARNING"],
                         stdin=subprocess.DEVNULL, stdout=log, stderr=subprocess.STDOUT,
                         creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0))

def _key():
    value = os.environ.get("LS_CHANGEDETECTION_API_KEY")
    if value:
        return value
    path = Path(config.DATA_DIR) / "changedetection" / "changedetection.json"
    try:
        return json.loads(path.read_text(encoding="utf-8"))["settings"]["application"]["api_access_token"]
    except (OSError, ValueError, KeyError, TypeError):
        return ""


def _read(path, key, as_json=True):
    headers = {"x-api-key": key} if key else {}
    request = Request(BASE_URL + "/api/v1/" + path, headers=headers)
    with build_opener(ProxyHandler({}), NoRedirect()).open(request, timeout=8) as response:
        raw = response.read(4_000_001)
    if len(raw) > 4_000_000:
        raise ValueError("Monitor response exceeds 4 MB.")
    return json.loads(raw) if as_json else raw.decode("utf-8", errors="replace")


def _watch_page(watch):
    url = str(watch.get("url") or "").strip()
    if len(url) > 600 or any(ord(char) < 33 for char in url):
        return None
    parts = urlsplit(url)
    domain = parts.hostname or ""
    if parts.scheme not in ("https", "http") or not domain or "." not in domain or parts.username is not None:
        return None
    try:
        if not ipaddress.ip_address(domain).is_global:
            return None
    except ValueError:
        if domain.endswith((".localhost", ".local", ".internal")):
            return None
    title = str(watch.get("title") or "").strip()
    label, separator, company = title.partition(":")
    if separator and label.lower() in KINDS:
        return url, domain, label.lower(), company.strip()
    for category, words in PATH_WORDS.items():
        if re.search(r"(?:^|[/_.-])(?:" + words + r")(?:$|[/_.-])", parts.path, re.I):
            return url, domain, category, ""
    return None


def _excerpt(before, after):
    def lines(text):
        return [" ".join(line.split()) for line in text.splitlines() if line.strip()]

    old, new = lines(before), lines(after)
    if old == new:
        return ""
    changes = difflib.SequenceMatcher(None, old, new)
    parts = []
    for label, sequence, side in (("Added", new, 3), ("Removed", old, 1)):
        snippets = []
        for opcode in changes.get_opcodes():
            start, end = opcode[side:side + 2]
            if opcode[0] != "equal":
                snippets.extend(sequence[start:min(end, start + 5)])
            if len(snippets) >= 5:
                break
        if snippets:
            parts.append(label + ": " + " | ".join(line[:200] for line in snippets[:5]))
    return "\n".join(parts)


def sync(days=2, cancelled=lambda: False):
    key = _key()
    watches = _read("watch", key)
    if not isinstance(watches, dict):
        raise ValueError("Unexpected watch list from changedetection.io.")
    now = db.now()
    cutoff = now - max(1, days) * 86400
    seen = {(row["source_url"], row["kind"], row["ts"]) for row in db.rows(
        "SELECT source_url, kind, ts FROM signals WHERE source='changedetection.io' AND ts>=?", (cutoff,))}
    result = {"watches": 0, "added": 0, "errors": 0}
    for watch_id, watch in watches.items():
        if cancelled():
            break
        watch_error = False
        try:
            if not isinstance(watch, dict):
                continue
            page = _watch_page(watch)
            if not page:
                continue
            url, domain, category, company = page
            result["watches"] += 1
            watch_error = bool(watch.get("last_error"))
            if int(watch.get("last_changed") or 0) < cutoff:
                continue
            watch_path = "watch/" + str(UUID(watch_id)) + "/history"
            history = _read(watch_path, key)
            timestamps = sorted({int(value) for value in history if str(value).isascii() and str(value).isdigit()})
            kind = KINDS[category]
            for previous, current in zip(timestamps, timestamps[1:]):
                if not cutoff <= current <= now + 300 or (url, kind, current) in seen:
                    continue
                excerpt = _excerpt(_read(f"{watch_path}/{previous}", key, False),
                                   _read(f"{watch_path}/{current}", key, False))
                if not excerpt:
                    continue
                row = db.execute(
                    "INSERT OR IGNORE INTO signals (ts,kind,domain,company,title,source,source_url,payload) "
                    "VALUES (?,?,?,?,?,?,?,?)",
                    (current, kind, domain.removeprefix("www."), company[:200],
                     f"{category.title()} page changed ({current})", "changedetection.io", url,
                     json.dumps({"change": excerpt, "watch_id": watch_id, "previous_ts": previous},
                                ensure_ascii=False)))
                result["added"] += max(0, row.rowcount)
                seen.add((url, kind, current))
        except (OSError, ValueError, TypeError):
            watch_error = True
        finally:
            result["errors"] += int(watch_error)
    return result
