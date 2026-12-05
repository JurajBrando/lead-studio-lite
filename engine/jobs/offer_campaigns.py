"""Prepare five evidence-based weekday campaigns. Each job switch also controls delivery."""
import re
from functools import partial

import duckdb

from .. import army, db, mail
from .base import Job
from .focus_outbound import ad_prospects, brand_prospects

CAMPAIGNS = {
    "hyros": ("HYROS", "Which ads lose credit for a sale?",
              "If someone clicks an ad on their phone and buys on their laptop, the campaign that earned the sale can look expensive enough to cut. Can you see those orders when you decide which ads to keep running?"),
    "redpoints": ("Red Points", "A second storefront for {{domain}}?",
                  "If shoppers mistake it for your store, the order could go elsewhere and the complaint could still land in your inbox. Is that domain one your team operates?"),
    "dermis": ("Dermis", "When a consultation inquiry goes quiet",
               "Someone asks about a treatment, the front desk gets busy, and by the time someone calls back the patient may have booked elsewhere. At closing time, can your team see which inquiries still need a reply?"),
    "quoteiq": ("QuoteIQ", "After the estimate goes out",
                "Once you've spent time pricing a job, a missed follow-up can hand the work to the next contractor who calls. Can you see which estimates are still waiting on a homeowner before you price the next job?"),
    "micro1": ("micro1", "Licensing the records behind your work",
               "If your team keeps English-language procedures, QA records or project histories, those records may have licensing value. "
               "micro1 pays companies for approved data packages. Would it help if I sent the eligibility details?")
}
# Match terms in the actual company record. Each first line reports only the observed fact.
RULES = {
    "hyros": (("3",), "technologies", r"meta_pixel|facebook_pixel|google_ads", "I came across {domain} while looking at stores using {term}."),
    "dermis": (("6",), "description", r"dermatology|medical spa|med spa|medspa|aesthetic clinic", "I came across your practice while looking at {sector} teams."),
    "quoteiq": (("8","9"), "description", r"pressure washing|roof repair|roof replacement|landscaping services|roofing services", "I saw that your team handles {term}."),
}


def operational_data_contacts():
    # Use a conservative English-market subset. A range crossing 30 needs separate verification.
    markets = ["us", "usa", "united states", "united states of america", "united kingdom",
               "canada", "australia", "new zealand", "ireland"]
    terms = ("standard operating procedures|quality assurance|quality management|technical documentation|"
             "knowledge base|project management|document management|managed services|"
             "contract manufacturing|precision machining|engineering services|manufacturing")
    with duckdb.connect(army.settings()["duckdb_path"], read_only=True) as catalog:
        rows = catalog.execute("""
            SELECT DISTINCT lower(trim(domain)),company,
                regexp_extract(lower(concat_ws(' ',description,web_description)), ?) AS activity
            FROM leads WHERE lower(trim(country)) IN (SELECT unnest(?))
              AND try_cast(regexp_extract(replace(trim(company_size),',',''),'^([0-9]+)',1) AS BIGINT)>=30
              AND regexp_matches(lower(concat_ws(' ',description,web_description)),?)
              AND domain IS NOT NULL AND company IS NOT NULL
            ORDER BY activity,1,2
        """, [terms, markets, terms]).fetchall()
    for domain, company, activity in rows:
        contacts = db.rows("""SELECT email,title FROM leads WHERE domain=? AND email<>'' AND
            status IN ('new','') AND (lower(title) LIKE '%founder%' OR lower(title) LIKE '%chief executive%'
            OR lower(title) LIKE '%chief operating%' OR lower(title) LIKE '%director of operations%'
            OR lower(title) LIKE '%head of operations%' OR lower(title) LIKE '%vice president of operations%'
            OR lower(title) IN ('ceo','coo','president','owner')) ORDER BY id""", (domain,))
        for contact in contacts:
            yield contact["email"], domain, company, f"I saw {activity} mentioned in your company profile."


def candidates(key):
    if key == "micro1":
        yield from operational_data_contacts()
        return
    if key == "redpoints":
        for _, email, domain, company, _, body in brand_prospects():
            yield email, domain, company, body.split(" Is this")[0]
        for r in db.rows("SELECT email,official_domain,brand,recent_example FROM rp_contacts WHERE monthly_distinct>0 ORDER BY monthly_distinct DESC"):
            example = (r["recent_example"] or "").split("|")[0].strip()
            if re.fullmatch(r"[a-z0-9-]+(?:\[\.\][a-z0-9-]+)+", example, re.I):
                yield r["email"], r["official_domain"], r["brand"], f"A domain-monitoring record for {r['official_domain']} lists {example}."
        return
    if key == "hyros":
        for _, email, domain, company, _, body in ad_prospects():
            yield email, domain, company, body.split(" When you")[0]
    ids, column, pattern, line = RULES[key]
    with duckdb.connect(army.settings()["duckdb_path"], read_only=True) as catalog:
        sql = f"""SELECT lower(trim(email)),lower(trim(domain)),company,
                 regexp_extract(lower({column}), ?) AS term FROM leads
                 WHERE offer_id IN (SELECT unnest(?)) AND ok='1'
                 AND lower(trim(domain))=split_part(lower(trim(email)),'@',2)
                 AND regexp_matches(lower({column}), ?) """
        if key == "hyros":
            sql += " AND regexp_matches(lower(technologies),'shopify|woocommerce|magento')"
        sql += " ORDER BY try_cast(score AS DOUBLE) DESC NULLS LAST,domain,email"
        for email, domain, company, term in catalog.execute(sql,[pattern,list(ids),pattern]).fetchall():
            yield email, domain, company, line.format(domain=domain, sector="dermatology" if term=="dermatology" else "aesthetic care", term={"google_ads":"Google Ads","meta_pixel":"Meta Pixel","facebook_pixel":"Facebook Pixel"}.get(term,term))


def prepare(key, ctx):
    name, subject, message = CAMPAIGNS[key]
    job_key = "campaign_"+key
    def setup(c):
        c.execute("BEGIN IMMEDIATE")
        row = c.execute("SELECT sequence_id,daily_target FROM offer_campaigns WHERE job_key=?",(job_key,)).fetchone()
        if row:
            return tuple(row)
        seq = c.execute("INSERT INTO sequences(name,description,created_ts,updated_ts) VALUES(?,?,?,?)",
                        (name+" | First outreach", "100 first emails per weekday. Delivery switch: "+job_key, db.now(), db.now())).lastrowid
        c.execute("INSERT INTO steps(sequence_id,step_no,subject,body) VALUES(?,1,?,?)",
                  (seq,subject,"Hi {{first_name|there}},\n\n{{campaign_fact}}\n\n"+message))
        c.execute("INSERT INTO offer_campaigns(sequence_id,job_key) VALUES(?,?)",(seq,job_key))
        return seq,100
    seq, target = db.transaction(setup)
    queued = 0
    visited = set()
    for email, domain, company, opening in candidates(key):
        ctx.check_cancel()
        email = (email or "").strip().lower()
        domain = (domain or "").strip().lower()
        if not mail.valid_email(email) or email.split("@")[-1]!=domain or email in visited:
            continue
        visited.add(email)
        if army.suppressed(email,domain,company):
            continue
        def add(c):
            c.execute("BEGIN IMMEDIATE")
            used = c.execute("SELECT count(*) FROM enrollments WHERE sequence_id=? AND status<>'superseded' AND (status='running' OR started_ts>=? OR finished_ts>=?)",
                             (seq,army._day_start(),army._day_start())).fetchone()[0]
            if used>=target:
                return "full"
            if c.execute("SELECT 1 FROM offer_campaign_facts WHERE domain=?",(domain,)).fetchone():
                return
            if c.execute("SELECT 1 FROM leads l WHERE l.domain=? AND (cast(last_contact_ts as integer)>0 OR cast(replied_ts as integer)>0 OR status NOT IN ('','new') OR EXISTS (SELECT 1 FROM army_drafts d WHERE d.lead_id=l.id AND d.status IN ('approved','pending','sent')) OR EXISTS (SELECT 1 FROM enrollments e WHERE e.lead_id=l.id)) LIMIT 1",(domain,)).fetchone():
                return
            now=db.now()
            c.execute("INSERT OR IGNORE INTO leads(email,company,domain,source,created_ts,updated_ts) VALUES(?,?,?,?,?,?)",
                      (email,company or domain,domain,job_key,now,now))
            lead=c.execute("SELECT id FROM leads WHERE email=? AND lower(domain)=? AND status IN ('','new') AND lower(coalesce(verify_status,'')) NOT IN ('invalid','bad','bounced','undeliverable')",(email,domain)).fetchone()
            if not lead:
                return
            en=c.execute("INSERT INTO enrollments(sequence_id,lead_id,status,next_run_ts,started_ts) VALUES(?,?,'running',?,?)",
                         (seq,lead[0],now,now)).lastrowid
            c.execute("INSERT INTO offer_campaign_facts VALUES(?,?,?)",(en,domain,opening))
            return "added"
        outcome=db.transaction(add)
        if outcome=="full":
            break
        queued+=outcome=="added"
    return ctx.summary(added=queued,sequence_id=seq,target=target)


JOBS=[]
for key,(name,_,_) in CAMPAIGNS.items():
    job=Job("campaign_"+key,name+" | 100 first emails","Data",
            "Prepare qualified contacts. Enable this job to release its campaign during the sending window.",
            partial(prepare,key),schedule="daily 08:15",needs_network=False)
    job.enabled_by_default=False
    JOBS.append(job)
