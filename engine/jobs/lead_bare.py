"""The pass that writes out the bare-domain rows and, when asked, clears them."""
from .. import lead_bare
from .base import Job


def run_bare(ctx):
    return lead_bare.run(ctx,
                         fmt=str(ctx.param("fmt", "csv")),
                         remove=bool(ctx.param("remove", False)),
                         keep=bool(ctx.param("keep", True)),
                         folder=str(ctx.param("folder", "")))


JOBS = [
    Job(key="leads_bare",
        name="Bare domains: export and clear",
        group="Data",
        description="Writes out the leads that are nothing but a domain - no email, company, "
                    "website or phone - one line per domain: a CSV with a hits column (how "
                    "many rows carried that domain) or a plain TXT list, into "
                    "data/bare_domains/. With remove it then deletes exactly the rows it "
                    "exported, and only after the whole file is on disk; they go to the "
                    "quarantine whole, so Allow them back returns them. The default leaves "
                    "the list untouched: run it once, check the file on Results, then run it "
                    "with remove. keep False skips the quarantine copy when disk is short - "
                    "a removed row then cannot be allowed back.",
        run=run_bare,
        schedule="",
        needs_network=False,
        params={"fmt": "csv", "remove": False, "keep": True, "folder": ""}),
]
