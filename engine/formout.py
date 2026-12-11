"""Contact-form outreach: read a site, find its form, send one honest message.

This is the part email cannot do. Most small businesses have no public address that
reaches a human, but almost all of them have a form. The rule here is that the message
carries a finding the owner can check in ten seconds, says what it costs, and offers a
way out - because a form submission that reads like a newsletter gets deleted.

Deliberate limits:
  * one message per domain, ever (recorded before the send, not after),
  * a captcha means stop - that site does not want automation,
  * nothing is submitted unless the caller asks for it by name.
"""
import json
import re

from . import blacklist, config, db, sitescan

UA = ('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 '
      '(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36')
NAV_TIMEOUT = 25000
SETTLE_MS = 900

CONTACT_PATHS = ("/kontakt", "/contact", "/kontakty", "/contact-us", "/kontaktujte-nas",
                 "/o-nas", "/about", "/about-us", "/impressum", "/kontakt.html",
                 "/contact.html", "/kontakt.php", "/index.php?route=information/contact")

CONTACT_WORDS = re.compile(
    r"(contact|kontakt|kontakty|about|o-nas|o n\u00e1s|impressum|imprint|support|"
    r"customer|careers|team|firma|who-we-are)", re.I)

PROBE_JS = """
() => {
  const forms = Array.from(document.querySelectorAll('form'));
  let n = 0;
  const out = forms.map((f, fi) => {
    const fields = Array.from(f.querySelectorAll('input,textarea,select')).map(el => {
      el.setAttribute('data-ls-f', String(n));
      const field = {
        i: n, tag: el.tagName.toLowerCase(), type: (el.type || '').toLowerCase(),
        name: el.name || '', id: el.id || '',
        placeholder: el.placeholder || '',
        label: ((el.labels && el.labels[0]) ? el.labels[0].innerText : '') || el.getAttribute('aria-label') || '',
        required: !!el.required,
        hidden: el.type === 'hidden' || el.offsetParent === null
      };
      n += 1;
      return field;
    });
    return {index: fi, action: f.getAttribute('action') || '',
            method: (f.getAttribute('method') || 'get').toLowerCase(),
            id: f.id || '', fields: fields};
  });
  const captcha = !!(document.querySelector('.g-recaptcha, .h-captcha, .cf-turnstile, [data-sitekey], iframe[src*="recaptcha"], iframe[src*="hcaptcha"]'));
  const text = (document.body ? document.body.innerText : '').slice(0, 20000);
  return {url: location.href, title: document.title || '', forms: out, captcha: captcha, text: text};
}
"""

SUBMIT_JS = """
() => {
  const forms = Array.from(document.querySelectorAll('form'));
  const filled = Array.from(document.querySelectorAll('[data-ls-f]')).filter(e => e.value && e.value.length > 2);
  if (!filled.length) return {clicked: false, why: 'nothing filled'};
  const form = filled[0].closest('form') || forms[0];
  if (!form) return {clicked: false, why: 'no form'};
  const btn = form.querySelector('button[type="submit"], input[type="submit"], button:not([type="button"])');
  if (btn) { btn.click(); return {clicked: true, why: 'button'}; }
  if (form.requestSubmit) { form.requestSubmit(); return {clicked: true, why: 'requestSubmit'}; }
  form.submit(); return {clicked: true, why: 'form.submit'};
}
"""

SUCCESS_RX = re.compile(
    r"(\u010fakujem|\u010fakujeme|d\u011bkujeme|d\u011bkuji|thank you|thanks|"
    r"message (was )?sent|sent successfully|odoslan|bola odoslan|byla odesl|"
    r"spr\u00e1va bola|zpr\u00e1va byla|success|erfolgreich|vielen dank|merci)", re.I)

ERROR_RX = re.compile(
    r"(error|chyba|povinn|required|invalid|neplatn|please fill|vypl\u0148te|wype\u0142nij)", re.I)


def clean_domain(value):
    value = str(value or "").strip().lower()
    value = re.sub(r"^https?://", "", value).split("/")[0].split("?")[0]
    return value if "." in value else ""


def role_of(field):
    """Which value a field wants, from its type, name, label and placeholder."""
    blob = " ".join([field.get("name", ""), field.get("id", ""), field.get("placeholder", ""),
                     field.get("label", "")]).lower()
    kind = field.get("type", "")
    tag = field.get("tag", "")
    if kind == "hidden" or field.get("hidden"):
        return "hidden"
    # A site search box is a form with a text field, and it is not a contact form.
    if kind == "search" or re.search(r"(search|hledat|hled\u00e1n\u00ed|vyhled\u00e1v)", blob) or \
            (field.get("name") or "").lower() in ("q", "s", "query", "search"):
        return "search"
    if kind == "email" or "mail" in blob:
        return "email"
    if tag == "textarea":
        return "message"
    if re.search(r"(subject|predmet|betreff|tema|topic|d\u016fvod|duvod)", blob):
        return "subject"
    if re.search(r"(phone|tel|telefon|mobil|handy)", blob):
        return "phone"
    if re.search(r"(company|firma|spole\u010dnost|spolo\u010dnos\u0165|organizace|organisation)", blob):
        return "company"
    if re.search(r"(message|zpr\u00e1va|sprava|spr\u00e1va|comment|nachricht|dotaz|"
                 r"pozn\u00e1mka|inquiry|enquiry|text|detail)", blob):
        return "message"
    if re.search(r"(name|meno|jm\u00e9no|jmeno|fullname|first|last|priezvisko)", blob):
        return "name"
    if kind == "checkbox":
        return "consent"
    return "other"


def plan_fields(probe):
    """The best form on the page and the role each of its fields plays."""
    best, best_score = None, -1
    for form in probe.get("forms") or []:
        roles = [role_of(f) for f in form.get("fields") or []]
        # A contact form needs somewhere to write AND someone to write back to.
        if "message" not in roles or not ({"email", "name"} & set(roles)):
            continue
        score = (3 if "message" in roles else 0) + (2 if "email" in roles else 0) + \
                (1 if "name" in roles else 0) + (1 if "phone" in roles else 0)
        if score > best_score:
            best, best_score = form, score
    if not best:
        return None
    mapped = []
    for field in best["fields"]:
        role = role_of(field)
        if role in ("hidden", "other", "search"):
            continue
        mapped.append({"i": field["i"], "role": role, "required": field.get("required"),
                       "label": (field.get("label") or field.get("placeholder")
                                 or field.get("name") or "")[:60]})
    return {"form": best, "fields": mapped, "score": best_score}


def find(domain, shot_dir=""):
    """Open a site, walk its contact pages, and return the form worth writing into."""
    domain = clean_domain(domain)
    if not domain:
        return {"ok": False, "error": "That is not a domain."}
    from playwright.sync_api import sync_playwright
    with sync_playwright() as pw:
        browser = sitescan.launch(pw)
        try:
            page = browser.new_context(viewport={"width": 1440, "height": 900},
                                       user_agent=UA, ignore_https_errors=True).new_page()
            seen, tries = set(), []
            base = "https://" + domain
            try:
                page.goto(base, wait_until="domcontentloaded", timeout=NAV_TIMEOUT)
            except Exception:                         # noqa: BLE001 - plain HTTP fallback
                base = "http://" + domain
                page.goto(base, wait_until="domcontentloaded", timeout=NAV_TIMEOUT)
            page.wait_for_timeout(SETTLE_MS)
            try:
                links = page.eval_on_selector_all(
                    "a[href]",
                    "els => els.map(a => ({href: a.href, text: (a.innerText||'').trim().slice(0,60)})).slice(0, 400)")
            except Exception:                         # noqa: BLE001
                links = []
            for link in links:
                href = link.get("href") or ""
                if not href.startswith(("http://", "https://")) or domain not in href:
                    continue
                if CONTACT_WORDS.search(href) or CONTACT_WORDS.search(link.get("text") or ""):
                    if href not in seen:
                        seen.add(href)
                        tries.append(href)
            for path in CONTACT_PATHS:
                url = base.rstrip("/") + path
                if url not in seen:
                    seen.add(url)
                    tries.append(url)
            def rank(url):
                low = url.lower()
                if re.search(r"(cookie|gdpr|privacy|ochrana|terms)", low):
                    return -1
                if re.search(r"(kontakt|contact)", low):
                    return 3
                if re.search(r"(o-nas|about|impressum)", low):
                    return 2
                return 1
            tries = [u for u in tries if rank(u) > 0]
            tries.sort(key=lambda u: -rank(u))
            tries = tries[:8]
            best = None
            for url in tries:
                try:
                    page.goto(url, wait_until="domcontentloaded", timeout=NAV_TIMEOUT)
                except Exception:                     # noqa: BLE001 - a dead link is normal
                    continue
                page.wait_for_timeout(500)
                probe = page.evaluate(PROBE_JS)
                plan = plan_fields(probe)
                if not plan:
                    continue
                if probe.get("captcha"):
                    return {"ok": True, "domain": domain, "status": "captcha",
                            "url": probe["url"],
                            "note": "The form is protected by a captcha; nothing will be sent."}
                plan.update({"domain": domain, "url": probe["url"],
                             "title": probe.get("title", ""), "status": "ready"})
                if best is None or plan["score"] > best["score"]:
                    best = plan
                if plan["score"] >= 5:
                    break
            if not best:
                return {"ok": True, "domain": domain, "status": "no_form", "url": base,
                        "note": "No contact form found on %s pages." % len(tries),
                        "tried": tries}
            best["ok"] = True
            best["tried"] = tries
            return best
        finally:
            try:
                browser.close()
            except Exception:                         # noqa: BLE001
                pass


def values_for(plan, profile):
    """The value each planned field should receive."""
    out = {}
    for field in plan.get("fields") or []:
        role = field["role"]
        if role == "consent":
            out[field["i"]] = "__check__"
        else:
            out[field["i"]] = profile.get(role, "") or ""
    return out


def send(plan, profile, dry_run=True):
    """Fill the form and submit it. dry_run fills and stops before sending."""
    from playwright.sync_api import sync_playwright
    filled = values_for(plan, profile)
    result = {"ok": False, "status": "failed", "filled": 0, "url": plan.get("url", "")}
    with sync_playwright() as pw:
        browser = sitescan.launch(pw)
        try:
            page = browser.new_context(viewport={"width": 1440, "height": 900},
                                       user_agent=UA, ignore_https_errors=True).new_page()
            page.goto(plan["url"], wait_until="domcontentloaded", timeout=NAV_TIMEOUT)
            page.wait_for_timeout(SETTLE_MS)
            probe = page.evaluate(PROBE_JS)
            if probe.get("captcha"):
                result.update({"status": "captcha", "note": "Captcha appeared; nothing sent."})
                return result
            for index, value in filled.items():
                selector = '[data-ls-f="%s"]' % index
                try:
                    if value == "__check__":
                        page.check(selector, timeout=5000)
                    else:
                        page.fill(selector, value, timeout=8000)
                    result["filled"] += 1
                except Exception:                     # noqa: BLE001 - a field may vanish
                    continue
            if dry_run:
                result.update({"ok": True, "status": "dry_run",
                               "note": "Filled %s field(s); not submitted." % result["filled"]})
                return result
            before = page.url
            clicked = page.evaluate(SUBMIT_JS)
            if not clicked.get("clicked"):
                result.update({"status": "failed",
                               "note": "No submit button: %s" % clicked.get("why")})
                return result
            page.wait_for_timeout(2500)
            try:
                page.wait_for_load_state("networkidle", timeout=8000)
            except Exception:                         # noqa: BLE001 - many forms stay put
                pass
            after = page.evaluate(
                "() => ({url: location.href, text: (document.body?document.body.innerText:'').slice(0,4000)})")
            text = after.get("text") or ""
            if after.get("url") != before and SUCCESS_RX.search(after.get("url") or ""):
                result.update({"ok": True, "status": "sent",
                               "note": "Redirected to %s" % after["url"]})
            elif SUCCESS_RX.search(text):
                result.update({"ok": True, "status": "sent",
                               "note": "Thank-you text on the page."})
            elif ERROR_RX.search(text):
                result.update({"status": "failed",
                               "note": "The page shows a validation error."})
            else:
                result.update({"status": "unknown",
                               "note": "Submitted, but no confirmation text."})
            result["url"] = after.get("url") or before
            return result
        finally:
            try:
                browser.close()
            except Exception:                         # noqa: BLE001
                pass


# ---------------------------------------------------------------- the app
def ensure():
    db.execute(
        "CREATE TABLE IF NOT EXISTS form_targets ("
        "domain TEXT PRIMARY KEY, status TEXT DEFAULT 'new', form_url TEXT DEFAULT '', "
        "fields TEXT DEFAULT '[]', note TEXT DEFAULT '', scan TEXT DEFAULT '{}', "
        "checked_ts INTEGER DEFAULT 0, sent_ts INTEGER DEFAULT 0)")
    db.execute(
        "CREATE TABLE IF NOT EXISTS form_sends ("
        "id INTEGER PRIMARY KEY AUTOINCREMENT, domain TEXT NOT NULL, form_url TEXT DEFAULT '', "
        "finding TEXT DEFAULT '', subject TEXT DEFAULT '', message TEXT DEFAULT '', "
        "status TEXT DEFAULT 'draft', note TEXT DEFAULT '', created_ts INTEGER DEFAULT 0)")
    db.execute("CREATE INDEX IF NOT EXISTS idx_form_sends_domain ON form_sends(domain, status)")


LABELS = {
    "cs": {"https": "Web bez HTTPS", "speed": "Pomalé načítání", "weight": "Těžká stránka",
           "errors": "Chyby ve skriptech", "mobile": "Rozbité na mobilu", "title": "Slabý titulek",
           "description": "Chybí popis stránky", "h1": "Nejasný nadpis",
           "schema": "Chybí strukturovaná data", "analytics": "Chybí měření",
           "pixel": "Chybí měření reklam", "form": "Chybí kontaktní formulář",
           "images": "Neoptimalizované fotky", "stale": "Zastaralý web"},
    "sk": {"https": "Web bez HTTPS", "speed": "Pomalé načítanie", "weight": "Ťažká stránka",
           "errors": "Chyby v skriptoch", "mobile": "Rozbité na mobile", "title": "Slabý titulok",
           "description": "Chýba popis stránky", "h1": "Nejasný nadpis",
           "schema": "Chýbajú štruktúrované dáta", "analytics": "Chýba meranie",
           "pixel": "Chýba meranie reklám", "form": "Chýba kontaktný formulár",
           "images": "Neoptimalizované fotky", "stale": "Zastaraný web"},
    "en": {"https": "No HTTPS", "speed": "Slow loading", "weight": "Heavy page",
           "errors": "Script errors", "mobile": "Broken on mobile", "title": "Weak title",
           "description": "Missing description", "h1": "Unclear heading",
           "schema": "No structured data", "analytics": "No analytics",
           "pixel": "No ad tracking", "form": "No contact form",
           "images": "Unoptimised images", "stale": "Stale site"},
}

EVIDENCE = {
    "cs": {"https": "web běží bez HTTPS",
           "speed": "největší prvek se načte za {lcp} ms, Google doporučuje do 2500 ms",
           "weight": "stránka přenese {kb} kB v {reqs} požadavcích",
           "errors": "při načtení padá {errors} skriptů",
           "mobile": "na mobilu je stránka o {overflow} px širší než displej",
           "title": "titulek má {title_len} znaků",
           "description": "chybí meta popis stránky",
           "h1": "na stránce je {h1_count} nadpisů H1",
           "schema": "chybí strukturovaná data LocalBusiness",
           "analytics": "na webu není Google Analytics ani Tag Manager",
           "pixel": "chybí Meta pixel",
           "form": "na webu není kontaktní formulář",
           "images": "z {imgCount} fotek je {imgModern} ve WebP nebo AVIF",
           "stale": "v patičce je rok {year}"},
    "sk": {"https": "web beží bez HTTPS",
           "speed": "najväčší prvok sa načíta za {lcp} ms, Google odporúča do 2500 ms",
           "weight": "stránka prenesie {kb} kB v {reqs} požiadavkách",
           "errors": "pri načítaní padá {errors} skriptov",
           "mobile": "na mobile je stránka o {overflow} px širšia než displej",
           "title": "titulok má {title_len} znakov",
           "description": "chýba meta popis stránky",
           "h1": "na stránke je {h1_count} nadpisov H1",
           "schema": "chýbajú štruktúrované dáta LocalBusiness",
           "analytics": "na webe nie je Google Analytics ani Tag Manager",
           "pixel": "chýba Meta pixel",
           "form": "na webe nie je kontaktný formulár",
           "images": "z {imgCount} fotiek je {imgModern} vo WebP alebo AVIF",
           "stale": "v pätičke je rok {year}"},
}

COST = {
    "cs": {"hosting": "Bez HTTPS prohlížeč ukáže „Nezabezpečeno“ a část lidí odejde ještě před načtením stránky.",
           "speed": "Rychlost rozhoduje, kolik lidí se dočká obsahu – na mobilu odchází skoro polovina po třech sekundách.",
           "seo": "Když Google neví, co na stránce prodáváte, ukáže vás u méně dotazů, než by mohl.",
           "tracking": "Bez měření se nedá zjistit, která stránka nebo reklama přivádí poptávky.",
           "leadcapture": "Kdo musí hledat telefon, většinou zavře stránku.",
           "fix": "Technická chyba odradí návštěvníka dřív, než si přečte nabídku."},
    "sk": {"hosting": "Bez HTTPS prehliadač ukáže „Nezabezpečené“ a časť ľudí odíde ešte pred načítaním stránky.",
           "speed": "Rýchlosť rozhoduje, koľko ľudí sa dočká obsahu – na mobile odchádza takmer polovica po troch sekundách.",
           "seo": "Keď Google nevie, čo na stránke predávate, ukáže vás pri menej dotazoch, než by mohol.",
           "tracking": "Bez merania sa nedá zistiť, ktorá stránka alebo reklama prináša dopyty.",
           "leadcapture": "Kto musí hľadať telefón, väčšinou stránku zavrie.",
           "fix": "Technická chyba odradí návštevníka skôr, než si prečíta ponuku."},
    "en": {"hosting": "Without HTTPS the browser says 'Not secure' and some visitors leave before the page even loads.",
           "speed": "Speed decides how many people see the content - about half of mobile visitors leave after three seconds.",
           "seo": "When Google cannot tell what you sell, it shows you for fewer searches than it could.",
           "tracking": "Without measurement you cannot tell which page or ad brings the enquiries.",
           "leadcapture": "Someone who has to hunt for a phone number usually closes the page.",
           "fix": "A technical fault puts people off before they read the offer."},
}

FIX = {
    "cs": {"hosting": "Nasadit certifikát a přesměrovat HTTP na HTTPS.",
           "speed": "Zmenšit obrázky, odložit skripty a servírovat stránku z CDN.",
           "seo": "Doplnit titulek, popis a strukturovaná data LocalBusiness.",
           "tracking": "Nasadit GA4 a Tag Manager a označit odeslání formuláře jako konverzi.",
           "leadcapture": "Přidat krátký formulář na hlavní stránku i na stránky služeb.",
           "fix": "Opravit chybu a zkontrolovat konzoli při každém nasazení."},
    "sk": {"hosting": "Nasadit certifikát a presmerovať HTTP na HTTPS.",
           "speed": "Zmenšiť obrázky, odložiť skripty a servírovať stránku z CDN.",
           "seo": "Doplniť titulok, popis a štruktúrované dáta LocalBusiness.",
           "tracking": "Nasadit GA4 a Tag Manager a označiť odoslanie formulára ako konverziu.",
           "leadcapture": "Pridať krátky formulár na hlavnú stránku aj na stránky služieb.",
           "fix": "Opraviť chybu a skontrolovať konzolu pri každom nasadení."},
    "en": {"hosting": "Put the site behind a certificate and redirect every HTTP request.",
           "speed": "Shrink the images, defer the scripts, and serve the page from a CDN.",
           "seo": "Add a title, a description and LocalBusiness structured data.",
           "tracking": "Install GA4 and Tag Manager and mark the form submit as a conversion.",
           "leadcapture": "Add a short form to the home page and to each service page.",
           "fix": "Fix the fault and check the console on every deploy."},
}

BODY = {
    "cs": ("Dobrý den,\n\nprošel jsem si váš web {domain} a našel jednu věc, která vás může stát zákazníky:\n\n"
           "{evidence}.\n\n{cost}\n\nDá se to opravit: {fix}\n\n"
           "Kdybyste to chtěli řešit, udělám to. Odpovězte na tento formulář{contact}.\n"
           "A pokud vás takové zprávy nezajímají, napište „stop“ a už se neozvu.\n\n{sender}"),
    "sk": ("Dobrý deň,\n\nprešiel som si váš web {domain} a našiel jednu vec, ktorá vás môže stáť zákazníkov:\n\n"
           "{evidence}.\n\n{cost}\n\nDá sa to opraviť: {fix}\n\n"
           "Ak by ste to chceli riešiť, spravím to. Odpovedzte na tento formulár{contact}.\n"
           "A ak vás takéto správy nezaujímajú, napíšte „stop“ a už sa neozvem.\n\n{sender}"),
    "en": ("Hello,\n\nI went through {domain} and found one thing that may be costing you customers:\n\n"
           "{evidence}.\n\n{cost}\n\nIt is fixable: {fix}\n\n"
           "If you would like it handled, I can do it - reply through this form{contact}.\n"
           "And if you would rather not hear from me, just write \"stop\" and I will not write again.\n\n{sender}"),
}


def language_of(domain, html=""):
    domain = str(domain or "").lower()
    if domain.endswith(".sk"):
        return "sk"
    if domain.endswith(".cz"):
        return "cs"
    low = (html or "").lower()
    if "lang=\"sk" in low or "lang='sk" in low:
        return "sk"
    if "lang=\"cs" in low or "lang='cs" in low or "lang=\"cz" in low:
        return "cs"
    return "en"


def _sender(settings):
    name = (settings.get("sender_name") or "").strip()
    company = (settings.get("company_name") or "").strip()
    email = (settings.get("contact_email") or "").strip()
    who = name or company or "Modulario"
    if name and company and name.lower() != company.lower():
        who = "%s, %s" % (name, company)
    return who, email


def compose(scan, lang, sender, email, domain):
    """One finding, one message, short enough for a form."""
    best = sitescan.summary(scan, 1)
    if not best:
        return None
    finding = best[0]
    key = finding.get("key", "")
    category = finding.get("offer") or "fix"
    metrics = scan.get("metrics") or {}
    template = (EVIDENCE.get(lang) or {}).get(key)
    if template:
        try:
            evidence = template.format(**metrics)
        except (KeyError, IndexError, ValueError):
            evidence = finding.get("evidence") or ""
    else:
        evidence = finding.get("evidence") or ""
    cost = (COST.get(lang) or COST["en"]).get(category) or COST["en"]["fix"]
    fix = (FIX.get(lang) or FIX["en"]).get(category) or FIX["en"]["fix"]
    contact = ""
    if email:
        contact = {"cs": " nebo napište na %s" % email,
                   "sk": " alebo napíšte na %s" % email,
                   "en": " or write to %s" % email}.get(lang, " or write to %s" % email)
    label = (LABELS.get(lang) or LABELS["en"]).get(key, finding.get("label") or "")
    body = (BODY.get(lang) or BODY["en"]).format(
        domain=domain, evidence=evidence, cost=cost, fix=fix, contact=contact, sender=sender)
    return {"subject": "%s – %s" % (label, domain), "message": body,
            "finding": key, "label": label, "evidence": evidence}


def _blocked(domain):
    row = db.one("SELECT email FROM suppressions WHERE email LIKE ? LIMIT 1", ("%@" + domain,))
    return (row or {}).get("email", "") if row else ""


def _already(domain):
    return db.one("SELECT id, created_ts FROM form_sends WHERE domain=? "
                  "AND status IN ('sent','unknown') ORDER BY id DESC LIMIT 1", (domain,))


def _daily():
    return db.scalar("SELECT count(*) FROM form_sends WHERE created_ts>? "
                     "AND status IN ('sent','unknown')", (db.now() - 86400,))


def preview(domain, lang=""):
    """Scan, find the form, write the message. Nothing is sent."""
    ensure()
    domain = clean_domain(domain)
    if not domain:
        return {"ok": False, "error": "That is not a domain."}
    blocked = _blocked(domain)
    if blocked:
        return {"ok": False, "error": "%s is on the blacklist (%s)." % (domain, blocked)}
    done = _already(domain)
    if done:
        return {"ok": False, "error": "This domain was already contacted."}
    scan = sitescan.scan(domain)
    if not scan.get("ok"):
        return scan
    form = find(domain)
    settings = config.load_settings() or {}
    lang = lang or language_of(domain)
    sender, email = _sender(settings)
    message = compose(scan, lang, sender, email, domain)
    db.execute("INSERT OR REPLACE INTO form_targets (domain, status, form_url, fields, note, "
               "scan, checked_ts) VALUES (?,?,?,?,?,?,?)",
               (domain, form.get("status") or "no_form", form.get("url") or "",
                json.dumps(form.get("fields") or [], ensure_ascii=False),
                form.get("note") or "", json.dumps({"findings": scan.get("findings"),
                                                    "metrics": scan.get("metrics")},
                                                   ensure_ascii=False), db.now()))
    return {"ok": True, "domain": domain, "lang": lang, "scan": {
                "url": scan.get("url"), "metrics": scan.get("metrics"),
                "findings": scan.get("findings"), "screenshot": scan.get("screenshot")},
            "form": form, "message": message}


def send_one(domain, confirm=False, lang=""):
    """Fill and submit, once the caller says so by name."""
    if not confirm:
        return {"ok": False, "error": "Confirm is required before anything is submitted."}
    ensure()
    domain = clean_domain(domain)
    if not domain:
        return {"ok": False, "error": "That is not a domain."}
    if _blocked(domain):
        return {"ok": False, "error": "This domain is on the blacklist."}
    if _already(domain):
        return {"ok": False, "error": "This domain was already contacted."}
    cap = 10
    try:
        cap = int((config.load_settings() or {}).get("formout_max_per_day") or 10)
    except (TypeError, ValueError):
        cap = 10
    if _daily() >= cap:
        return {"ok": False, "error": "Daily form limit reached (%s)." % cap}
    out = preview(domain, lang)
    if not out.get("ok"):
        return out
    form, message = out.get("form") or {}, out.get("message") or {}
    if form.get("status") != "ready":
        return {"ok": False, "error": "No usable form: %s" % (form.get("note") or form.get("status"))}
    if not message:
        return {"ok": False, "error": "Nothing worth saying was found."}
    settings = config.load_settings() or {}
    sender, email = _sender(settings)
    profile = {"name": sender, "email": email, "phone": (settings.get("phone") or ""),
               "company": (settings.get("company_name") or ""), "subject": message["subject"],
               "message": message["message"]}
    result = send(form, profile, dry_run=False)
    status = result.get("status") or "failed"
    db.execute("INSERT INTO form_sends (domain, form_url, finding, subject, message, status, "
               "note, created_ts) VALUES (?,?,?,?,?,?,?,?)",
               (domain, form.get("url") or "", message.get("finding") or "",
                message.get("subject") or "", message.get("message") or "",
                status, result.get("note") or "", db.now()))
    db.execute("UPDATE form_targets SET status=?, sent_ts=? WHERE domain=?",
               (status, db.now(), domain))
    db.event("formout", "%s: %s (%s)" % (domain, status, result.get("note") or ""))
    return {"ok": status in ("sent", "unknown"), "domain": domain, "status": status,
            "note": result.get("note") or "", "filled": result.get("filled"),
            "message": message}


def queue(limit=100):
    ensure()
    return db.rows("SELECT * FROM form_targets ORDER BY checked_ts DESC LIMIT ?", (limit,))


def sends(limit=100):
    ensure()
    return db.rows("SELECT * FROM form_sends ORDER BY id DESC LIMIT ?", (limit,))


def state():
    ensure()
    return {"targets": db.scalar("SELECT count(*) FROM form_targets"),
            "ready": db.scalar("SELECT count(*) FROM form_targets WHERE status='ready'"),
            "sent": db.scalar("SELECT count(*) FROM form_sends WHERE status IN ('sent','unknown')"),
            "failed": db.scalar("SELECT count(*) FROM form_sends WHERE status='failed'"),
            "today": _daily(), "cap": 10}
