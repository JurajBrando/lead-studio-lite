"""Read-only DuckDB audience and signed-in Codex writer for Army turns."""
import json
from pathlib import Path
import shutil
import subprocess
import tempfile

from . import db, mail


def refill(path, offer_id, batch=128):
    import duckdb

    cursor_key = "army_contacts:%s:%s" % (Path(path).resolve(), offer_id)
    columns = ("email", "domain", "company", "first_name", "last_name", "title", "country",
               "city", "industry", "company_size", "description", "technologies", "website")
    cursor = int(db.scalar("SELECT value FROM app_kv WHERE key=?", (cursor_key,), -1))
    wrapped = False
    with duckdb.connect(path, read_only=True) as source:
        top = source.execute("SELECT COALESCE(max(rowid), -1) FROM leads WHERE offer_id=?",
                             (str(offer_id),)).fetchone()[0]
        # A cursor saved against an older copy of the database can sit past the last row.
        # Start over instead of returning an empty batch forever.
        if top is None or cursor >= int(top):
            cursor, wrapped = -1, True
        rows = source.execute(
            "SELECT rowid, " + ", ".join(columns) + ", why, blockers, source_file FROM leads "
            "WHERE offer_id=? AND rowid>? ORDER BY rowid LIMIT ?", (str(offer_id), cursor, batch)
        ).fetchall()
        if not rows and cursor > -1:
            cursor, wrapped = -1, True
            rows = source.execute(
                "SELECT rowid, " + ", ".join(columns) + ", why, blockers, source_file FROM leads "
                "WHERE offer_id=? AND rowid>? ORDER BY rowid LIMIT ?", (str(offer_id), cursor, batch)
            ).fetchall()

    def stage(conn):
        for rid, *values in rows:
            contact = dict(zip(columns, (v or "" for v in values)))
            email = contact["email"].strip().lower()
            domain = contact["domain"].strip().lower()
            if not mail.valid_email(email) or not domain:
                continue
            if conn.execute("SELECT 1 FROM leads_dropped WHERE email=? LIMIT 1", (email,)).fetchone():
                continue
            contact.update(email=email, domain=domain)
            conn.execute("INSERT OR IGNORE INTO leads (" + ",".join(columns) +
                         ",source,created_ts,updated_ts) VALUES (" + ",".join("?" for _ in columns) +
                         ",?,?,?)", (*contact.values(), "Army DuckDB", db.now(), db.now()))
            lead = conn.execute("SELECT id,status FROM leads WHERE email=?", (email,)).fetchone()
            if not lead or lead["status"] not in ("new", ""):
                continue
            why, blockers, filename = values[-3:]
            profile = dict(contact, blockers=blockers, source_file=filename)
            conn.execute("INSERT OR IGNORE INTO army_source_contacts "
                         "(offer_id,lead_id,domain,company,email,why,profile) VALUES (?,?,?,?,?,?,?)",
                         (offer_id,lead["id"],domain,contact["company"],email,why or "",json.dumps(profile)))
        if rows:
            last = str(rows[-1][0])
            if wrapped:
                conn.execute("INSERT INTO app_kv(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE "
                             "SET value=excluded.value", (cursor_key, last))
            else:
                conn.execute("INSERT INTO app_kv(key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET "
                             "value=CAST(max(CAST(value AS INTEGER),CAST(excluded.value AS INTEGER)) AS TEXT)",
                             (cursor_key, last))
    db.transaction(stage)
    return len(rows)


def write(prompt):
    executable = shutil.which("codex.exe") or shutil.which("codex")
    if not executable:
        raise RuntimeError("Install the Codex CLI and sign in to use the Army writer.")
    with tempfile.TemporaryDirectory(prefix="army-writer-") as directory:
        output = Path(directory) / "message.json"
        schema = Path(directory) / "schema.json"
        schema.write_text(json.dumps({"type":"object","properties":{
            "subject":{"type":"string"},"body":{"type":"string"}},"required":["subject","body"],
            "additionalProperties":False}), encoding="utf-8")
        args = [executable,"exec","--ephemeral","--ignore-user-config","--skip-git-repo-check",
                "--sandbox","read-only","--disable","shell_tool","--disable","unified_exec",
                "--disable","plugins","--disable","apps","--output-schema",str(schema),
                "--output-last-message",str(output),"-"]
        result = subprocess.run(args,cwd=directory,input=prompt,encoding="utf-8",errors="replace",
                                capture_output=True,timeout=150,creationflags=getattr(subprocess,"CREATE_NO_WINDOW",0))
        if result.returncode or not output.exists():
            raise RuntimeError("Codex drafting failed. Check CLI login, network and usage limits.")
        data=json.loads(output.read_text(encoding="utf-8"))
        if not all(isinstance(data.get(k),str) and data[k].strip() for k in ("body","subject")):
            raise ValueError("Codex returned an empty email.")
        return data
