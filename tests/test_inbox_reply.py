"""A reply can be answered from the inbox itself, without the reply desk."""
import os
import sys
import tempfile
import unittest
from unittest import mock

if not os.environ.get("LS_DATA"):
    os.environ["LS_DATA"] = tempfile.mkdtemp(prefix="ls_thread_reply_")

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
if ROOT not in sys.path:
    sys.path.insert(0, ROOT)

from engine import db, mail, replydesk, server  # noqa: E402


class InboxReplyTests(unittest.TestCase):
    def setUp(self):
        db.init_db()
        db.execute("DELETE FROM replies WHERE from_email LIKE '%thread-reply-test.com'")
        db.execute("DELETE FROM sends WHERE to_email LIKE '%thread-reply-test.com'")
        db.execute("DELETE FROM mailboxes WHERE from_email LIKE '%thread-reply-test.com'")
        db.execute("DELETE FROM suppressions WHERE email LIKE '%thread-reply-test.com'")
        self.box = db.insert("mailboxes", {
            "name": "Inbox reply", "from_email": "sender@thread-reply-test.com",
            "smtp_host": "smtp.test", "smtp_port": 587, "smtp_user": "sender",
            "smtp_pass": "x", "imap_host": "imap.test", "active": 1, "daily_limit": 5,
            "created_ts": db.now()})
        self.reply = db.insert("replies", {
            "mailbox_id": self.box, "from_email": "lead@thread-reply-test.com",
            "subject": "Re: brand protection", "snippet": "Send the video please",
            "message_id": "<original@thread-reply-test.com>",
            "received_ts": db.now(), "seen": 0})

    def tearDown(self):
        db.execute("DELETE FROM replies WHERE from_email LIKE '%thread-reply-test.com'")
        db.execute("DELETE FROM sends WHERE to_email LIKE '%thread-reply-test.com'")
        db.execute("DELETE FROM mailboxes WHERE from_email LIKE '%thread-reply-test.com'")
        db.execute("DELETE FROM suppressions WHERE email LIKE '%thread-reply-test.com'")

    def test_an_answer_goes_out_in_the_thread(self):
        with mock.patch.object(mail, "smtp_send", return_value=(True, "<answer@test>")) as sent:
            result = replydesk.answer(self.reply, body="Here is the video link.")
        self.assertTrue(result["ok"], result)
        self.assertEqual(result["to"], "lead@thread-reply-test.com")
        self.assertTrue(result["subject"].lower().startswith("re:"))
        kwargs = sent.call_args.kwargs
        self.assertEqual(kwargs.get("in_reply_to"), "<original@thread-reply-test.com>")
        row = db.one("SELECT * FROM sends WHERE to_email=?", ("lead@thread-reply-test.com",))
        self.assertEqual(row["status"], "sent")
        self.assertEqual(row["mailbox_id"], self.box)
        self.assertEqual(db.one("SELECT desk_state FROM replies WHERE id=?", (self.reply,))["desk_state"],
                         "answered")

    def test_an_empty_answer_is_refused(self):
        result = replydesk.answer(self.reply, body="   ")
        self.assertFalse(result["ok"])
        self.assertEqual(db.scalar("SELECT COUNT(*) FROM sends WHERE to_email=?",
                                   ("lead@thread-reply-test.com",)), 0)

    def test_an_unsubscribe_is_never_answered(self):
        db.execute("UPDATE replies SET intent='unsubscribe' WHERE id=?", (self.reply,))
        result = replydesk.answer(self.reply, body="Sorry about that.")
        self.assertFalse(result["ok"])
        self.assertEqual(db.scalar("SELECT COUNT(*) FROM sends WHERE to_email=?",
                                   ("lead@thread-reply-test.com",)), 0)

    def test_a_sent_email_can_be_followed_up(self):
        send_id = db.insert("sends", {
            "lead_id": 0, "mailbox_id": self.box, "to_email": "lead@thread-reply-test.com",
            "subject": "Brand protection", "body": "Hello", "status": "sent",
            "message_id": "<first@thread-reply-test.com>", "sent_ts": db.now()})
        with mock.patch.object(mail, "smtp_send", return_value=(True, "<second@test>")) as sent:
            result = replydesk.answer(send_id=send_id, body="Following up on this.")
        self.assertTrue(result["ok"], result)
        self.assertEqual(sent.call_args.kwargs.get("in_reply_to"), "<first@thread-reply-test.com>")

    def test_the_route_reaches_the_same_sender(self):
        with mock.patch.object(mail, "smtp_send", return_value=(True, "<route@test>")):
            result = server.r_thread_reply({"reply_id": self.reply, "body": "Thanks."})
        self.assertTrue(result["ok"], result)

    def test_the_reply_desk_send_is_unchanged(self):
        draft_id = db.insert("reply_drafts", {
            "reply_id": self.reply, "mailbox_id": self.box, "subject": "Re: brand protection",
            "body": "Here is the video.", "writer": "test", "status": "pending",
            "created_ts": db.now()})
        with mock.patch.object(mail, "smtp_send", return_value=(True, "<desk@test>")):
            result = replydesk.send(draft_id)
        self.assertTrue(result["ok"], result)
        self.assertEqual(db.one("SELECT status FROM reply_drafts WHERE id=?", (draft_id,))["status"],
                         "sent")


if __name__ == "__main__":
    unittest.main(verbosity=2)
