"""Prepare evidence-backed first emails for the normal Army sender."""
import re
from datetime import date

from .. import army, db, mail
from .base import Job

WRITER = "Focus outbound"
LIMIT = 50


def brand_prospects():
    rows = db.rows("""SELECT email,official_domain,brand,recent_example FROM rp_contacts
        WHERE monthly_distinct>0 AND (lower(role) LIKE '%founder%' OR lower(role) LIKE '%brand manager%')
        ORDER BY monthly_distinct DESC""")
    rows.extend(db.rows("""WITH evidence AS (
        SELECT official_domain AS domain, brand, recent_example FROM rp_contacts WHERE monthly_distinct>0
        UNION ALL
        SELECT json_extract(payload,'$.brand'),company,replace(domain,'.','[.]') FROM signals
        WHERE kind IN ('lookalike_live','lookalike_listed') AND json_valid(payload)
    )
    SELECT DISTINCT l.email,e.domain AS official_domain,e.brand,e.recent_example
    FROM evidence e JOIN leads l ON l.domain=e.domain WHERE lower(l.title) LIKE '%founder%'
    OR (lower(l.title) LIKE '%brand%' AND lower(l.title) LIKE '%manager%')
    ORDER BY e.domain,l.email"""))
    for row in rows:
        domain = row["official_domain"].lower()
        example = row["recent_example"].split("|")[0].strip().lower()
        if re.fullmatch(r"[a-z0-9-]+(?:\[\.\][a-z0-9-]+)+", example):
            yield ("Red Points", row["email"], domain, row["brand"], "A domain resembling " + domain,
                   f"I found {example} in a domain-monitoring record for {domain}. "
                   "Is this one of your authorized domains? If it is unfamiliar, would an introduction "
                   "to the brand protection team at Red Points help?")


def ad_prospects():
    import duckdb
    with duckdb.connect(army.settings()["duckdb_path"], read_only=True) as source:
        ads = source.execute("""SELECT DISTINCT email,lower(website_domain),company,last_ad_shown
            FROM shopify_google_ads_exact WHERE method='domain' AND unique_creatives>=20
            AND last_ad_shown BETWEEN current_date-30 AND current_date
            AND starts_with(sample_creative_page_url,'https://adstransparency.google.com/advertiser/')
            ORDER BY last_ad_shown DESC,email""").fetchall()
    for email, domain, company, shown in ads:
        yield ("HYROS", email, domain, company, "Google Ads attribution at " + domain,
               f"Google Ads Transparency shows an ad for {domain} on {shown:%B %d}. "
               "When you compare Google Ads with store orders, can you tell which campaigns brought in repeat buyers? "
               "Would a two-minute attribution breakdown from HYROS be useful?")


def prospects():
    from itertools import zip_longest
    for pair in zip_longest(brand_prospects(), ad_prospects()):
        yield from (candidate for candidate in pair if candidate is not None)


def run(ctx):
    queued = {}
    if date.today().weekday() >= 5:
        return ctx.summary(queued=0, reason="Weekday sending window")
    for brand, email, domain, company, subject, body in prospects():
        ctx.check_cancel()
        email = (email or "").strip().lower()
        if not mail.valid_email(email) or email.split("@")[-1] != domain or army.suppressed(email, domain, company):
            continue

        def reserve(c):
            c.execute("BEGIN IMMEDIATE")
            count = c.execute("""SELECT count(*) FROM army_drafts WHERE writer=? AND
                (status='approved' OR created_ts>=? OR sent_ts>=?)""",
                (WRITER, army._day_start(), army._day_start())).fetchone()[0]
            if count >= LIMIT:
                return "full"
            replacement = "campaign_redpoints" if brand == "Red Points" else "campaign_hyros"
            if c.execute("SELECT 1 FROM jobs WHERE key=? AND enabled=1", (replacement,)).fetchone():
                return
            if c.execute("SELECT 1 FROM offer_campaign_facts WHERE domain=?", (domain,)).fetchone():
                return
            seen = c.execute("""SELECT 1 FROM army_drafts d JOIN leads l ON l.id=d.lead_id
                WHERE l.domain=? AND (d.writer=? OR d.status IN ('sent','pending','approved'))
                LIMIT 1""", (domain, WRITER)).fetchone()
            if seen or c.execute("""SELECT 1 FROM leads WHERE domain=? AND
                (CAST(last_contact_ts AS INTEGER)>0 OR CAST(replied_ts AS INTEGER)>0 OR status NOT IN ('new','')) LIMIT 1""",(domain,)).fetchone():
                return
            sender = c.execute("""SELECT s.id,s.offer_id FROM soldiers s JOIN offers o ON o.id=s.offer_id
                JOIN mailboxes m ON m.id=s.mailbox_id WHERE o.active AND o.name LIKE ? AND m.active
                AND s.state IN ('active','training') AND m.daily_limit>0 ORDER BY
                (SELECT count(*) FROM army_drafts d WHERE d.soldier_id=s.id AND d.created_ts>=?),s.id LIMIT 1""",
                (brand+" - %", army._day_start())).fetchone()
            if not sender:
                return
            now = db.now()
            c.execute("""INSERT OR IGNORE INTO leads(email,company,domain,source,created_ts,updated_ts)
                VALUES(?,?,?,?,?,?)""",(email,company or domain,domain,WRITER,now,now))
            lead = c.execute("""SELECT id FROM leads WHERE email=? AND lower(domain)=?
                AND status IN ('new','') AND CAST(replied_ts AS INTEGER)=0 AND CAST(last_contact_ts AS INTEGER)=0""",(email,domain)).fetchone()
            if not lead:
                return
            c.execute("""INSERT INTO army_drafts(soldier_id,offer_id,lead_id,to_email,subject,body,
                kind,angle,writer,status,created_ts) VALUES(?,?,?,?,?,?,'send','pain',?,'approved',?)""",
                (*sender,lead[0],email,subject,body,WRITER,now))
            return "added"
        outcome = db.transaction(reserve)
        if outcome == "full":
            break
        if outcome == "added":
            queued[brand] = queued.get(brand,0)+1
    return ctx.summary(queued=queued)


JOBS = [Job("focus_outbound","Red Points and HYROS first emails","Data",
            "Queue up to 50 evidence-backed first emails for the weekday sending window.",
            run, schedule="daily 08:15", needs_network=False)]

