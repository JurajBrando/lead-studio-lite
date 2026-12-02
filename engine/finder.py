"""Find clients from a domain, on the local company export.

The flow Explee sells, without the account: read the site, draft who needs it,
search the company database, score the matches, hand back contacts with a
reason. Nothing here needs a key. When an LLM provider is set in Settings it
writes the brief; otherwise a category map does, and every field stays
editable before the search runs.
"""
import json
import os
import re
import threading
import time

from . import config, db, llm, site_read

DEFAULT_DB = os.path.join(config.DATA_DIR, "icp_exports", "icp_exports.duckdb")

# What the site says -> the buyers it implies, the people to reach and the
# words that narrow the list. Order matters: the first match wins for the
# headline category, all matches contribute industries.
CATEGORIES = [
    (r"\b(form|forms|survey|surveys|questionnaire|typeform|jotform|poll|polls)\b",
     ["marketing & advertising", "education", "computer software", "market research", "human resources"],
     ["head of marketing", "marketing manager", "operations manager", "head of operations"],
     ["form", "survey", "registration", "application", "lead capture"]),
    (r"\b(crm|sales pipeline|salesforce|pipedrive|deal flow|sales enablement)\b",
     ["real estate", "insurance", "marketing & advertising", "computer software", "construction"],
     ["head of sales", "sales manager", "founder", "revenue operations"],
     ["sales team", "pipeline", "crm", "lead management"]),
    (r"\b(email marketing|newsletter|email campaign|deliverability|mailchimp|klaviyo)\b",
     ["marketing & advertising", "retail", "computer software", "internet", "e-learning"],
     ["head of marketing", "email marketing manager", "growth lead"],
     ["email marketing", "newsletter", "campaign"]),
    (r"\b(attribution|ad tracking|analytics|tracking pixel|conversion api|measurement)\b",
     ["marketing & advertising", "computer software", "retail", "internet", "financial services"],
     ["head of marketing", "growth lead", "performance marketing manager"],
     ["advertising", "attribution", "conversion", "tracking"]),
    (r"\b(project management|task management|kanban|sprint|work management|asana|monday)\b",
     ["computer software", "information technology and services", "construction", "marketing & advertising", "design"],
     ["operations manager", "project manager", "head of operations"],
     ["project management", "team workflow", "operations"]),
    (r"\b(recruit|recruiting|hiring|applicant tracking|talent|staffing|onboarding)\b",
     ["human resources", "staffing and recruiting", "computer software", "education", "health care"],
     ["head of talent", "recruiter", "hr manager", "people operations"],
     ["hiring", "recruitment", "applicant", "talent"]),
    (r"\b(accounting|bookkeeping|invoice|invoicing|payroll|expense|quickbooks|xero)\b",
     ["accounting", "financial services", "computer software", "retail", "construction"],
     ["controller", "finance manager", "accountant", "owner"],
     ["accounting", "invoice", "bookkeeping", "payroll"]),
    (r"\b(ecommerce|e-commerce|shopify|online store|checkout|cart|merchant)\b",
     ["retail", "consumer goods", "apparel & fashion", "food & beverages", "internet"],
     ["ecommerce manager", "head of ecommerce", "founder", "marketing manager"],
     ["ecommerce", "online store", "checkout", "merchant"]),
    (r"\b(seo|search engine|content marketing|backlink|keyword research|blog)\b",
     ["marketing & advertising", "internet", "computer software", "publishing", "retail"],
     ["head of marketing", "seo manager", "content lead"],
     ["seo", "content", "search", "traffic"]),
    (r"\b(helpdesk|help desk|support ticket|customer support|live chat|intercom|zendesk)\b",
     ["computer software", "information technology and services", "retail", "telecommunications", "financial services"],
     ["head of support", "customer success manager", "operations manager"],
     ["support", "helpdesk", "customer service", "tickets"]),
    (r"\b(scheduling|booking|appointment|calendar|calendly|reservation)\b",
     ["health, wellness and fitness", "medical practice", "education", "professional training & coaching", "hospitality"],
     ["practice manager", "office manager", "operations manager", "owner"],
     ["appointment", "booking", "schedule", "reservation"]),
    (r"\b(ppc|google ads|paid search|ad spend|media buying|campaign management)\b",
     ["marketing & advertising", "retail", "real estate", "internet", "consumer goods"],
     ["head of marketing", "media buyer", "performance marketing manager"],
     ["advertising", "campaign", "media buying", "ppc"]),
    (r"\b(social media|instagram|tiktok|linkedin post|content calendar|community)\b",
     ["marketing & advertising", "retail", "media production", "education", "consumer goods"],
     ["social media manager", "head of marketing", "content lead"],
     ["social media", "content", "community", "campaign"]),
    (r"\b(video|editing|creator|youtube|podcast|streaming)\b",
     ["media production", "marketing & advertising", "entertainment", "education", "publishing"],
     ["head of content", "creative director", "video producer"],
     ["video", "content", "production", "creator"]),
    (r"\b(design|figma|ui kit|brand kit|creative|graphic)\b",
     ["design", "marketing & advertising", "computer software", "architecture & planning", "publishing"],
     ["design lead", "creative director", "head of marketing"],
     ["design", "creative", "brand", "ui"]),
    (r"\b(cybersecurity|security|penetration|compliance|soc 2|iso 27001|vulnerability)\b",
     ["information technology and services", "financial services", "computer software", "government administration", "health care"],
     ["ciso", "head of security", "it manager", "compliance manager"],
     ["security", "compliance", "risk", "cyber"]),
    (r"\b(legal|law firm|contract|matter management|paralegal|clm)\b",
     ["law practice", "legal services", "insurance", "real estate", "financial services"],
     ["managing partner", "general counsel", "operations manager"],
     ["legal", "contract", "matter", "law firm"]),
    (r"\b(healthcare|clinic|patient|medical|ehr|emr|practice management|dental)\b",
     ["hospital & health care", "medical practice", "health, wellness and fitness", "mental health care", "insurance"],
     ["practice manager", "clinic owner", "medical director", "operations manager"],
     ["clinic", "patient", "practice", "healthcare"]),
    (r"\b(logistics|freight|shipping|supply chain|warehouse|fleet|delivery)\b",
     ["transportation/trucking/railroad", "logistics and supply chain", "wholesale", "manufacturing", "retail"],
     ["operations manager", "logistics manager", "supply chain manager"],
     ["logistics", "shipping", "warehouse", "fleet"]),
    (r"\b(ai|artificial intelligence|machine learning|llm|data pipeline|etl|data warehouse)\b",
     ["computer software", "information technology and services", "financial services", "marketing & advertising", "health care"],
     ["cto", "head of data", "vp engineering", "head of product"],
     ["data", "ai", "analytics", "engineering"]),
    (r"\b(payment|payments|fintech|billing|subscription|stripe|invoicing platform)\b",
     ["financial services", "banking", "retail", "computer software", "insurance"],
     ["finance manager", "controller", "head of finance", "founder"],
     ["payment", "billing", "finance", "subscription"]),
    (r"\b(website builder|web hosting|domain|wordpress|webflow|landing page)\b",
     ["marketing & advertising", "computer software", "retail", "internet", "design"],
     ["head of marketing", "web manager", "founder"],
     ["website", "hosting", "landing page", "web"]),
    (r"\b(developer|devops|api|sdk|ci/cd|infrastructure|kubernetes|monitoring)\b",
     ["computer software", "information technology and services", "internet", "financial services", "telecommunications"],
     ["cto", "vp engineering", "engineering manager", "devops lead"],
     ["developer", "engineering", "infrastructure", "api"]),
    (r"\b(learning management|lms|e-learning|course|training|student|school)\b",
     ["e-learning", "education management", "higher education", "primary/secondary education", "professional training & coaching"],
     ["head of learning", "programme director", "dean", "training manager"],
     ["course", "training", "student", "learning"]),
    (r"\b(property|real estate|landlord|tenant|listing|rental)\b",
     ["real estate", "property management", "construction", "insurance", "hospitality"],
     ["broker", "property manager", "owner", "head of sales"],
     ["property", "listing", "rental", "real estate"]),
    (r"\b(restaurant|hospitality|hotel|cafe|menu|reservation|kitchen)\b",
     ["restaurants", "hospitality", "food & beverages", "retail", "events services"],
     ["owner", "general manager", "operations manager"],
     ["restaurant", "hotel", "menu", "booking"]),
    (r"\b(manufactur|factory|industrial|erp|inventory|production planning)\b",
     ["manufacturing", "machinery", "industrial automation", "wholesale", "building materials"],
     ["operations director", "plant manager", "supply chain manager"],
     ["manufacturing", "production", "inventory", "factory"]),
    (r"\b(nonprofit|non-profit|charity|donor|fundraising|volunteer)\b",
     ["nonprofit organization management", "fund-raising", "education", "health care", "civic & social organization"],
     ["executive director", "development director", "head of fundraising"],
     ["donor", "fundraising", "charity", "volunteer"]),
]

STOP = set("""a an the and or of to for in on with by from your you our we us it is are be
this that these those at as can will just all any more most other some such no nor not only
own same so than too very s t don now new free best better easy simple simplest beautiful
fast quick start started get got make made build built create created use used using
platform tool tools software app apps service services company companies business
team teams work works working way ways help helps helping need needs want wants
without within into over under about above below between through during before after
up down out off again further once here there when where why how what which who whom
online world worlds people person user users customer customers""".split())

SIZE_SQL = {
    "small": ("regexp_matches(lower(coalesce(company_size,'')), "
              "'(\\b1-10\\b|\\b1-50\\b|\\b1 to 4\\b|\\b5 to 9\\b|\\b10 to 19\\b|\\b20 to 49\\b|\\b11-50\\b)"
              "|small|startup|self')"),
    "mid": ("regexp_matches(lower(coalesce(company_size,'')), "
            "'(\\b50 to 99\\b|\\b100 to 249\\b|\\b250 to 499\\b|\\b51-200\\b|\\b201-500\\b|\\b50-99\\b"
            "|\\b100-249\\b|\\b250-499\\b|\\b50\\b|\\b100\\b|\\b250\\b)|medium|growing|emerging')"),
    "large": ("regexp_matches(lower(coalesce(company_size,'')), "
              "'(\\b500 to 999\\b|\\b1,000 to 4,999\\b|\\b5,000 to 9,999\\b|\\b501-1000\\b|\\b1001-5000\\b"
              "|\\b5001-10000\\b|\\b10001\\+\\b)|\\b(1000|5000|10000)\\b|large|enterprise')"),
}

SIZE_OFFER = {
    "small": "(%s OR TRY_CAST(li_employees AS INTEGER) BETWEEN 1 AND 49)" % SIZE_SQL["small"],
    "mid": "(%s OR TRY_CAST(li_employees AS INTEGER) BETWEEN 50 AND 499)" % SIZE_SQL["mid"],
    "large": "(%s OR TRY_CAST(li_employees AS INTEGER) >= 500)" % SIZE_SQL["large"],
}

JUNK_TITLES = {"home", "home page", "homepage", "welcome", "index", "untitled",
               "homepage - ", "start", "main"}

_CON = {"path": None, "con": None}
_DB_LOCK = threading.RLock()


class FinderError(Exception):
    pass


def db_path():
    settings = config.load_settings() or {}
    path = (settings.get("finder_db") or "").strip()
    return path or DEFAULT_DB


def _connect():
    path = db_path()
    if not path or not os.path.exists(path):
        raise FinderError("The company database is not there: %s" % (path or "no path set"))
    with _DB_LOCK:
        if _CON["con"] is not None and _CON["path"] == path:
            return _CON["con"]
        try:
            import duckdb
        except Exception as exc:                   # noqa: BLE001
            raise FinderError("duckdb is not installed: %s" % exc)
        con = duckdb.connect(path, read_only=True)
        _CON["path"], _CON["con"] = path, con
        return con


def status():
    path = db_path()
    exists = bool(path) and os.path.exists(path)
    out = {"ok": True, "path": path, "exists": exists, "rows": 0, "domains": 0,
           "size_gb": 0, "updated": ""}
    if not exists:
        return out
    try:
        stat = os.stat(path)
        out["size_gb"] = round(stat.st_size / 1e9, 2)
        out["updated"] = time.strftime("%Y-%m-%d %H:%M", time.localtime(stat.st_mtime))
        with _DB_LOCK:
            con = _connect()
            out["rows"] = con.execute("SELECT count(*) FROM leads").fetchone()[0]
            out["domains"] = con.execute("SELECT count(DISTINCT domain) FROM leads").fetchone()[0]
    except Exception as exc:                       # noqa: BLE001
        out["error"] = str(exc)
    return out


def normalise_domain(raw):
    text = (raw or "").strip().lower()
    text = re.sub(r"^https?://", "", text)
    text = text.split("/")[0].split("?")[0].split("@")[-1]
    text = re.sub(r":\d+$", "", text)
    text = text.strip(".")
    if text.startswith("www."):
        text = text[4:]
    if "." not in text or " " in text:
        return ""
    return text


def _unique(values):
    seen, out = set(), []
    for value in values:
        key = str(value).strip().lower()
        if key and key not in seen:
            seen.add(key)
            out.append(str(value).strip())
    return out


def _rx(values):
    values = [v for v in values if v]
    if not values:
        return ""
    return "|".join(re.escape(v.lower()) for v in values)


def _clean_list(values, limit=8):
    if isinstance(values, str):
        values = [v for v in re.split(r"[,;\n]", values)]
    return _unique([str(v).strip()[:60] for v in (values or []) if str(v).strip()])[:limit]


def _site_words(fields):
    text = " ".join([fields.get("name") or "", fields.get("description") or "",
                     fields.get("keywords") or ""]).lower()
    words = re.findall(r"[a-z][a-z-]{2,}", text)
    return [w for w in words if w not in STOP][:12]


def _brief_from_site(host, fields, note):
    text = " ".join([fields.get("name") or "", fields.get("description") or "",
                     fields.get("keywords") or "", host]).lower()
    matched = []
    for pattern, industries, roles, words in CATEGORIES:
        if re.search(pattern, text, re.I):
            matched.append((industries, roles, words))
    industries, roles, words = [], [], []
    for ind, role, word in matched:
        industries += ind
        roles += role
        words += word
    if not industries:
        words = _site_words(fields)
    return {
        "domain": host,
        "name": fields.get("name") or host,
        "summary": fields.get("description") or "",
        "category": (matched[0][0][0] if matched else ""),
        "industries": _unique(industries)[:8],
        "roles": _unique(roles)[:6],
        "keywords": _unique(words)[:8],
        "size": "",
        "country": "",
        "note": note,
        "source": "rules",
    }


def _llm_brief(host, fields, base):
    provider = None
    try:
        provider = llm.get()
    except Exception:                              # noqa: BLE001
        provider = None
    if not provider:
        return base
    system = ("You are a B2B targeting analyst. Reply with JSON only.")
    prompt = (
        "Company website: %s\nName: %s\nWhat the site says: %s\n\n"
        "Write the buyer profile for this product. Return JSON with keys: "
        "summary (one sentence), industries (4-6 buyer industries, lowercase, "
        "as a company database would name them), roles (3-5 job titles to contact), "
        "keywords (4-8 words that appear on a buyer's own website). JSON only." %
        (host, fields.get("name") or host, fields.get("description") or ""))
    try:
        raw = llm.chat([{"role": "user", "content": prompt}], system=system,
                       max_tokens=500, temperature=0.2)
        start, end = raw.find("{"), raw.rfind("}")
        data = json.loads(raw[start:end + 1]) if start >= 0 and end > start else {}
    except Exception:                              # noqa: BLE001
        return base
    brief = dict(base)
    if data.get("summary"):
        brief["summary"] = str(data["summary"])[:600]
    if isinstance(data.get("industries"), list) and data["industries"]:
        brief["industries"] = _clean_list(data["industries"], 8)
    if isinstance(data.get("roles"), list) and data["roles"]:
        brief["roles"] = _clean_list(data["roles"], 6)
    if isinstance(data.get("keywords"), list) and data["keywords"]:
        brief["keywords"] = _clean_list(data["keywords"], 8)
    brief["source"] = "llm"
    return brief


def analyse(domain):
    host = normalise_domain(domain)
    if not host:
        return {"ok": False, "error": "That does not look like a domain. Try example.com"}
    site = {}
    try:
        site = site_read.read_site("https://" + host) or {}
    except Exception as exc:                       # noqa: BLE001
        site = {"ok": False, "note": str(exc)}
    fields = site.get("fields") or {}
    note = site.get("note") or ""
    if not fields.get("description"):
        note = (note + " " if note else "") + "The site gave no description - edit the profile below."
    brief = _brief_from_site(host, fields, note)
    brief = _llm_brief(host, fields, brief)
    return {"ok": True, "brief": brief,
            "read": {"url": site.get("url") or ("https://" + host),
                     "name": fields.get("name") or host,
                     "summary": fields.get("description") or "",
                     "note": note,
                     "ok": bool(site.get("ok"))}}


def search(brief, limit=50, offset=0):
    limit = max(1, min(200, int(limit or 50)))
    offset = max(0, int(offset or 0))
    offer = (brief.get("offer") or "").strip()
    if offer:
        return _search_offer(offer, brief, limit, offset)
    inds = _clean_list(brief.get("industries"))
    kws = _clean_list(brief.get("keywords"), 6)
    roles = _clean_list(brief.get("roles"), 5)
    band = (brief.get("size") or "").strip().lower()
    country = (brief.get("country") or "").strip().lower()
    if not inds and not kws:
        return {"ok": False, "error": "Add at least one industry or one word to search by."}
    ind_rx, kw_rx, role_rx = _rx(inds), _rx(kws), _rx(roles)

    where = ["domain IS NOT NULL", "domain <> ''"]
    where_params = []
    if ind_rx:
        where.append("regexp_matches(lower(coalesce(industry,'')), ?)")
        where_params.append(ind_rx)
    elif kw_rx:
        where.append("regexp_matches(lower(coalesce(description,'')), ?)")
        where_params.append(kw_rx)
    else:
        where.append("coalesce(trim(description),'') <> ''")
    if band in SIZE_SQL:
        where.append(SIZE_SQL[band])
    if country:
        where.append("contains(lower(coalesce(country,'')), ?)")
        where_params.append(country)

    score_parts, score_params = [], []
    if ind_rx:
        score_parts.append("CASE WHEN regexp_matches(lower(coalesce(industry,'')), ?) THEN 4.0 ELSE 0 END")
        score_params.append(ind_rx)
    if kw_rx:
        score_parts.append("CASE WHEN regexp_matches(lower(coalesce(description,'')), ?) THEN 2.0 ELSE 0 END")
        score_params.append(kw_rx)
        score_parts.append("CASE WHEN regexp_matches(lower(coalesce(company,'')), ?) THEN 1.0 ELSE 0 END")
        score_params.append(kw_rx)
    if role_rx:
        score_parts.append("CASE WHEN regexp_matches(lower(coalesce(title,'')), ?) THEN 1.5 ELSE 0 END")
        score_params.append(role_rx)
    score_parts.append("CASE WHEN coalesce(email,'') <> '' THEN 0.5 ELSE 0 END")
    score = " + ".join(score_parts)

    sql = """
WITH hit AS (
  SELECT domain, company, industry, company_size, country, city, website,
         description, technologies, email, first_name, last_name, title,
         (%s) AS score
  FROM leads
  WHERE %s
), ranked AS (
  SELECT *, row_number() OVER (
      PARTITION BY domain
      ORDER BY score DESC, (coalesce(email,'') <> '') DESC
  ) AS rn
  FROM hit
)
SELECT domain, company, industry, company_size, country, city, website,
       description, technologies, email, first_name, last_name, title, score
FROM ranked
WHERE rn = 1
ORDER BY score DESC, (coalesce(email,'') <> '') DESC,
         (coalesce(trim(description),'') <> '') DESC, hash(domain)
LIMIT ? OFFSET ?
""" % (score, " AND ".join(where))

    started = time.time()
    con = _connect()
    params = score_params + where_params + [limit, offset]
    with _DB_LOCK:
        rows = con.execute(sql, params).fetchall()
    took = int((time.time() - started) * 1000)

    total_sql = "SELECT count(DISTINCT domain) FROM leads WHERE %s" % " AND ".join(where)
    try:
        with _DB_LOCK:
            total = con.execute(total_sql, where_params).fetchone()[0]
    except Exception:                              # noqa: BLE001
        total = 0

    items = []
    for row in rows:
        (domain, company, industry, size, ctry, city, website, description,
         technologies, email, first, last, title, score) = row
        items.append({
            "domain": domain or "",
            "company": company or domain or "",
            "industry": industry or "",
            "company_size": size or "",
            "country": ctry or "",
            "city": city or "",
            "website": website or (("https://" + domain) if domain else ""),
            "description": (description or "")[:300],
            "technologies": (technologies or "")[:200],
            "email": email or "",
            "contact": " ".join([x for x in [first, last] if x]).strip(),
            "title": title or "",
            "score": round(float(score or 0), 1),
            "why": _why(industry, size, ctry, technologies, email, title),
        })
    return {"ok": True, "items": items, "total": total, "took_ms": took,
            "limit": limit, "offset": offset,
            "filters": {"industries": inds, "keywords": kws, "roles": roles,
                        "size": band, "country": country}}


_OFFERS_CACHE = {"at": 0, "data": None}


def offers():
    """The offers saved in Radar, with how many qualified companies each one has."""
    now = time.time()
    if _OFFERS_CACHE["data"] and now - _OFFERS_CACHE["at"] < 600:
        return _OFFERS_CACHE["data"]
    started = time.time()
    con = _connect()
    with _DB_LOCK:
        rows = con.execute("""
            SELECT offer,
                   count(DISTINCT CASE WHEN ok = '1' THEN domain END) AS qualified,
                   count(DISTINCT domain) AS total
            FROM leads
            WHERE coalesce(offer, '') <> ''
            GROUP BY offer
        """).fetchall()
    counts = {r[0]: {"qualified": int(r[1] or 0), "total": int(r[2] or 0)} for r in rows}

    saved = []
    try:
        saved = db.rows("SELECT name, description, keywords FROM offers ORDER BY id")
    except Exception:                              # noqa: BLE001 - the counts still work
        saved = []

    items, seen = [], set()
    for row in saved:
        if isinstance(row, dict):
            name = row.get("name") or ""
            description = row.get("description") or ""
            keywords = row.get("keywords") or ""
        else:
            name, description, keywords = row
        counts_for = counts.get(name) or {}
        items.append({
            "name": name,
            "description": description or "",
            "keywords": keywords or "",
            "qualified": counts_for.get("qualified", 0),
            "total": counts_for.get("total", 0),
            "in_db": name in counts,
        })
        seen.add(name)
    for name, counts_for in counts.items():
        if name in seen:
            continue
        items.append({"name": name, "description": "", "keywords": "",
                      "qualified": counts_for["qualified"],
                      "total": counts_for["total"], "in_db": True})
    items.sort(key=lambda x: (-x["qualified"], x["name"]))
    data = {"ok": True, "items": items, "took_ms": int((time.time() - started) * 1000)}
    _OFFERS_CACHE.update({"at": now, "data": data})
    return data


def _search_offer(offer, brief, limit, offset):
    inds = _clean_list(brief.get("industries"), 6)
    band = (brief.get("size") or "").strip().lower()
    country = (brief.get("country") or "").strip().lower()
    ind_rx = _rx(inds)

    where = ["offer = ?", "ok = '1'", "domain IS NOT NULL", "domain <> ''"]
    params = [offer]
    if ind_rx:
        where.append("regexp_matches(lower(coalesce(li_industry, industry, '')), ?)")
        params.append(ind_rx)
    if band in SIZE_OFFER:
        where.append(SIZE_OFFER[band])
    if country:
        where.append("contains(lower(coalesce(country, '')), ?)")
        params.append(country)

    sql = """
WITH hit AS (
  SELECT domain, company, industry, company_size, country, city, website,
         description, technologies, email, first_name, last_name, title,
         why, blockers, crm_name, crm_title, crm_company,
         li_company_name, li_industry, li_employees,
         TRY_CAST(rank AS DOUBLE) AS rnk,
         row_number() OVER (
             PARTITION BY domain
             ORDER BY TRY_CAST(rank AS DOUBLE) DESC, (coalesce(email, '') <> '') DESC
         ) AS rn
  FROM leads
  WHERE %s
)
SELECT domain, company, industry, company_size, country, city, website,
       description, technologies, email, first_name, last_name, title,
       why, blockers, crm_name, crm_title, crm_company,
       li_company_name, li_industry, li_employees, rnk
FROM hit
WHERE rn = 1
ORDER BY rnk DESC, (coalesce(email, '') <> '') DESC, hash(domain)
LIMIT ? OFFSET ?
""" % " AND ".join(where)

    started = time.time()
    con = _connect()
    with _DB_LOCK:
        rows = con.execute(sql, params + [limit, offset]).fetchall()
    took = int((time.time() - started) * 1000)

    total = 0
    try:
        with _DB_LOCK:
            total = con.execute(
                "SELECT count(DISTINCT domain) FROM leads WHERE %s" % " AND ".join(where),
                params).fetchone()[0]
    except Exception:                              # noqa: BLE001 - the rows still show
        total = 0

    items = []
    for row in rows:
        (domain, company, industry, size, ctry, city, website, description,
         technologies, email, first, last, title, why, blockers, crm_name,
         crm_title, crm_company, li_company, li_industry, li_employees,
         rank) = row
        domain = (domain or "").strip()
        company = _company_name(domain, company, li_company, crm_company)
        items.append({
            "domain": domain,
            "company": company,
            "industry": (li_industry or industry or "").strip(),
            "company_size": (li_employees or size or "").strip(),
            "country": (ctry or "").strip(),
            "city": (city or "").strip(),
            "website": (website or "").strip() or (("https://" + domain) if domain else ""),
            "description": (description or "")[:300],
            "technologies": (technologies or "")[:200],
            "email": (email or "").strip(),
            "contact": _person_name(crm_name, first, last),
            "title": _job_title(crm_title, title),
            "rank": round(float(rank or 0), 1),
            "score": round(float(rank or 0), 1),
            "why": (why or "").strip(),
            "blockers": (blockers or "").replace("|", ", ").strip(),
        })
    return {"ok": True, "items": items, "total": total, "took_ms": took,
            "limit": limit, "offset": offset,
            "offer": offer,
            "filters": {"industries": inds, "keywords": [], "roles": [],
                        "size": band, "country": country}}


def _company_name(domain, company, li_company, crm_company):
    for value in (li_company, company):
        value = (value or "").strip()
        if value and value.lower() != domain.lower():
            return value
    value = (crm_company or "").strip()
    if value:
        return value.title()
    return domain


def _person_name(crm_name, first, last):
    name = (crm_name or "").strip()
    if name:
        return " ".join(w.capitalize() if w.isupper() else w for w in name.split())
    return " ".join(x for x in [(first or "").strip(), (last or "").strip()] if x).strip()


def _job_title(crm_title, title):
    value = (crm_title or "").strip() or (title or "").strip()
    if value.lower() in JUNK_TITLES or value.lower().startswith("home"):
        return ""
    return value


def _why(industry, size, country, technologies, email, title):
    parts = []
    if industry:
        parts.append(str(industry))
    if size:
        parts.append(str(size))
    if country:
        parts.append(str(country))
    tech = (technologies or "").strip()
    if tech:
        parts.append("uses " + tech.split(",")[0].strip())
    if email:
        parts.append("named contact" + ((" - " + title) if title else ""))
    return " - ".join(parts[:4])


def import_leads(items):
    if not isinstance(items, list) or not items:
        return {"ok": False, "error": "Nothing to add."}
    now = int(time.time())
    rows = []
    for item in items[:500]:
        email = (item.get("email") or "").strip()
        if not email and not (item.get("domain") or "").strip():
            continue
        name = (item.get("contact") or "").strip().split(" ", 1)
        rows.append({
            "email": email,
            "first_name": name[0] if name else "",
            "last_name": name[1] if len(name) > 1 else "",
            "company": (item.get("company") or "").strip()[:200],
            "title": (item.get("title") or "").strip()[:200],
            "domain": (item.get("domain") or "").strip()[:200],
            "country": (item.get("country") or "").strip()[:80],
            "industry": (item.get("industry") or "").strip()[:120],
            "company_size": (item.get("company_size") or "").strip()[:40],
            "technologies": (item.get("technologies") or "").strip()[:400],
            "description": (item.get("description") or "").strip()[:800],
            "website": (item.get("website") or "").strip()[:300],
            "source": "find",
            "tags": "find",
            "notes": (item.get("why") or "")[:400],
            "created_ts": now,
            "updated_ts": now,
        })
    if not rows:
        return {"ok": True, "added": 0, "skipped": 0}
    keys = list(rows[0].keys())
    sql = "INSERT OR IGNORE INTO leads (%s) VALUES (%s)" % (
        ", ".join(keys), ", ".join("?" for _ in keys))
    values = [[row[k] for k in keys] for row in rows]

    def write(c):
        before = c.total_changes
        c.executemany(sql, values)
        return c.total_changes - before

    added = db.transaction(write)
    return {"ok": True, "added": added, "skipped": len(rows) - added}
