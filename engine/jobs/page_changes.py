"""Bring changedetection.io page evidence into the daily signal pipeline."""
from .. import page_changes
from .base import Job


def run(ctx):
    try:
        result = page_changes.sync(days=ctx.int_param("days", 2), cancelled=lambda: ctx.cancelled)
    except (OSError, ValueError):
        return ctx.summary(ok=False, error="Could not read changedetection.io on port 8793. Check that the local monitor is running and its API key is valid.")
    ctx.check_cancel()
    ctx.log("%(watches)d watched pages, %(added)d new changes, %(errors)d watches with errors" % result)
    return ctx.summary(ok=True, **result)


JOBS = [Job(key="page_changes", name="Public page changes", group="Signals",
            description="Imports pricing, location and careers changes from changedetection.io.",
            run=run, schedule="daily 10:15", needs_network=False, params={"days": 2})]
