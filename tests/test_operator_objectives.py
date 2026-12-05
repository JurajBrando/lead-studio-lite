"""Unit tests for the operator's standing goals (agentic memory).

Run:  python tests/test_operator_objectives.py

No network and no model: `operator.run` is patched, so the loop logic and the
stored progress are what these tests check.
"""
import os
import sys
import tempfile
import unittest
from unittest import mock

TMP = tempfile.mkdtemp(prefix="ls_goals_")
os.environ["LS_DATA"] = TMP

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

from engine import db, operator  # noqa: E402


def setUpModule():
    db.init_db()


def tearDownModule():
    db.execute("DELETE FROM operator_objectives")
    db.close()


class ObjectivesTests(unittest.TestCase):
    def setUp(self):
        db.execute("DELETE FROM operator_objectives")

    def test_save_one_goal_per_line_and_skip_duplicates(self):
        result = operator.objectives_save("- Find 25 dental leads\n\n2. Enroll them\n"
                                          "Find 25 dental leads")
        self.assertTrue(result["ok"])
        self.assertEqual(result["added"], 2)
        rows = operator.objectives()["objectives"]
        self.assertEqual([row["objective"] for row in rows],
                         ["Enroll them", "Find 25 dental leads"])
        again = operator.objectives_save("Find 25 dental leads")
        self.assertEqual(again["added"], 0)

    def test_update_and_delete(self):
        operator.objectives_save("Draft the first email")
        oid = operator.objectives()["objectives"][0]["id"]
        done = operator.objective_update(oid, "done")
        self.assertEqual(done["objectives"][0]["status"], "done")
        self.assertFalse(operator.objective_update(oid, "nonsense")["ok"])
        deleted = operator.objective_delete(oid)
        self.assertEqual(deleted["objectives"], [])

    def test_run_stops_on_done_and_keeps_progress(self):
        operator.objectives_save("Find leads")
        oid = operator.objectives()["objectives"][0]["id"]
        replies = [
            {"ok": True, "answer": "NEXT: found 10, 15 left",
             "steps": [{"tool": "leads"}]},
            {"ok": True, "answer": "DONE: all 25 found",
             "steps": [{"tool": "lead_create"}]},
        ]
        with mock.patch.object(operator, "run", side_effect=replies) as run:
            result = operator.objective_run(oid, cycles=4)
        self.assertTrue(result["done"])
        self.assertEqual(result["cycles"], 2)
        self.assertEqual(result["steps"], 2)
        row = db.one("SELECT * FROM operator_objectives WHERE id=?", (oid,))
        self.assertEqual(row["status"], "done")
        self.assertIn("DONE", row["note"])
        self.assertEqual(row["runs"], 2)
        self.assertEqual(run.call_count, 2)
        self.assertIn("Find leads", run.call_args_list[0][0][0])

    def test_a_next_answer_keeps_the_goal_active(self):
        operator.objectives_save("Clean the lead list")
        oid = operator.objectives()["objectives"][0]["id"]
        reply = {"ok": True, "answer": "NEXT: removed 40, 60 left", "steps": []}
        with mock.patch.object(operator, "run", return_value=reply):
            result = operator.objective_run(oid, cycles=1)
        self.assertFalse(result["done"])
        row = db.one("SELECT * FROM operator_objectives WHERE id=?", (oid,))
        self.assertEqual(row["status"], "active")

    def test_system_prompt_lists_open_goals(self):
        operator.objectives_save("Find dental leads in Slovakia")
        prompt = operator._system_prompt()
        self.assertIn("Find dental leads in Slovakia", prompt)
        self.assertIn("Standing goals", prompt)


if __name__ == "__main__":
    unittest.main()
