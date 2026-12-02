"""Tests for the bare-domain export and the removal that follows it.

Offline, a throwaway data folder: the export is the only thing that may touch these rows,
and it must never remove a row it did not write to the file first.
"""
import csv
import os
import tempfile
import unittest

TMP = tempfile.mkdtemp(prefix="ls_bare_")
os.environ["LS_DATA"] = TMP
os.environ["LS_PORT"] = "8798"

import sys
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

from engine import db, lead_bare, lead_clean  # noqa: E402
from engine.jobs import lead_bare as job_module  # noqa: E402
from engine.jobs.base import Context  # noqa: E402

db.init_db()


def add(**fields):
    row = {"created_ts": db.now(), "updated_ts": db.now()}
    row.update(fields)
    return db.insert("leads", row)


class BareDomainTests(unittest.TestCase):
    def setUp(self):
        db.execute("DELETE FROM leads")
        db.execute("DELETE FROM leads_dropped")
        db.execute("DELETE FROM sends")
        self.folder = os.path.join(TMP, "bare")
        self.bare_a = add(domain="aaa-example.com")
        self.bare_a2 = add(domain="AAA-example.com")          # same domain, other case
        self.bare_b = add(domain="bbb-example.com")
        self.with_email = add(email="jane@acme-test.com", domain="acme-test.com")
        self.with_company = add(company="Acme Ltd", domain="acme-ltd.com")
        self.with_site = add(website="https://acme-site.com", domain="acme-site.com")
        self.linkedin = add(domain="linkedin-person.com",
                            linkedin="https://linkedin.com/in/somebody")
        self.placeholder = add(domain="n/a")

    def run_job(self, **params):
        job = job_module.JOBS[0]
        return job.run(Context(job, dict(params, folder=self.folder)))

    def read_rows(self, path):
        with open(path, "r", encoding="utf-8", newline="") as handle:
            return list(csv.DictReader(handle))

    def test_export_writes_one_line_per_domain_and_changes_nothing(self):
        before = db.scalar("SELECT COUNT(*) FROM leads")
        result = self.run_job(fmt="csv", remove=False)
        self.assertTrue(result["ok"])
        self.assertEqual(result["domains"], 2)
        self.assertEqual(result["rows"], 3)
        self.assertEqual(result["removed"], 0)
        rows = self.read_rows(result["file"])
        self.assertEqual([r["domain"] for r in rows],
                         ["aaa-example.com", "bbb-example.com"])
        self.assertEqual(rows[0]["hits"], "2")         # the same domain in two rows
        self.assertEqual(db.scalar("SELECT COUNT(*) FROM leads"), before)
        self.assertEqual(db.scalar("SELECT COUNT(*) FROM leads_dropped"), 0)

    def test_txt_export_is_the_plain_list(self):
        result = self.run_job(fmt="txt", remove=False)
        self.assertTrue(result["file"].endswith(".txt"))
        with open(result["file"], encoding="utf-8") as handle:
            lines = [line.strip() for line in handle if line.strip()]
        self.assertEqual(lines, ["aaa-example.com", "bbb-example.com"])

    def test_remove_quarantines_exactly_the_exported_rows(self):
        db.execute("INSERT INTO sends (lead_id, subject) VALUES (?, ?)",
                   (self.bare_a, "hello"))
        result = self.run_job(fmt="csv", remove=True)
        self.assertEqual(result["removed"], 3)
        left = {row["id"] for row in db.rows("SELECT id FROM leads")}
        self.assertNotIn(self.bare_a, left)
        self.assertNotIn(self.bare_b, left)
        for kept in (self.with_email, self.with_company, self.with_site,
                     self.linkedin, self.placeholder):
            self.assertIn(kept, left)
        dropped = {row["id"] for row in db.rows("SELECT id FROM leads_dropped")}
        self.assertEqual(dropped, {self.bare_a, self.bare_a2, self.bare_b})
        self.assertEqual(db.scalar("SELECT COUNT(*) FROM sends"), 0)
        self.assertTrue(os.path.isfile(result["file"]))

    def test_allow_back_restores_the_removed_rows(self):
        self.run_job(fmt="csv", remove=True)
        back = lead_clean.restore()
        self.assertEqual(back["restored"], 3)
        self.assertEqual(db.scalar("SELECT COUNT(*) FROM leads_dropped"), 0)
        self.assertEqual(lead_bare.count(), 3)

    def test_remove_without_a_copy_leaves_nothing_to_restore(self):
        result = self.run_job(fmt="csv", remove=True, keep=False)
        self.assertEqual(result["removed"], 3)
        self.assertFalse(result["kept_copy"])
        self.assertEqual(db.scalar("SELECT COUNT(*) FROM leads_dropped"), 0)
        self.assertEqual(db.scalar("SELECT COUNT(*) FROM leads"), 5)

    def test_count_matches_the_export(self):
        self.assertEqual(lead_bare.count(), 3)
        self.assertEqual(self.run_job(fmt="csv", remove=False)["rows"], 3)


if __name__ == "__main__":
    unittest.main(verbosity=2)
