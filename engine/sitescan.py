"""One deep read of a business site, turned into findings that carry evidence.

Every check answers the same three things: what is wrong, how it was measured, and what
it costs the business. A finding without a number or a URL is not a finding - it is an
opinion, and opinions do not get answered.

Nothing here sends anything. The page is opened once, in a real browser, because half of
what matters (largest paint, console errors, mobile layout, whether a form exists at all)
cannot be seen in raw HTML.
"""
import os
import re
import time

UA = ('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 '
      '(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36')
LAUNCH_ORDER = ('chrome', 'msedge', None)
NAV_TIMEOUT = 30000
SETTLE_MS = 1200

LCP_JS = """
window.__lsLcp = 0;
try {
  new PerformanceObserver((list) => {
    for (const e of list.getEntries()) window.__lsLcp = e.startTime || 0;
  }).observe({type: 'largest-contentful-paint', buffered: true});
} catch (e) {}
"""

METRICS_JS = """
() => {
  const nav = performance.getEntriesByType('navigation')[0] || {};
  const res = performance.getEntriesByType('resource') || [];
  let bytes = 0, reqs = 0, scripts = 0;
  for (const r of res) {
    bytes += (r.transferSize || r.encodedBodySize || 0); reqs += 1;
    if (r.initiatorType === 'script') scripts += 1;
  }
  const imgs = Array.from(document.images);
  const modern = imgs.filter(i => /\\.(webp|avif)(\\?|$)/i.test(i.currentSrc || i.src || '')).length;
  const big = imgs.filter(i => i.naturalWidth > 2000 || i.naturalHeight > 2000).length;
  const doc = document.documentElement;
  return {
    ttfb: Math.round(nav.responseStart || 0),
    domReady: Math.round(nav.domContentLoadedEventEnd || 0),
    load: Math.round(nav.loadEventEnd || 0),
    bytes, reqs, scripts,
    imgCount: imgs.length, imgModern: modern, imgBig: big,
    lcp: Math.round(window.__lsLcp || 0),
    overflowX: Math.max(0, doc.scrollWidth - window.innerWidth),
    title: (document.title || '').trim(),
    description: (document.querySelector('meta[name="description"]') || {}).content || '',
    h1: Array.from(document.querySelectorAll('h1')).map(h => (h.innerText || '').trim()).filter(Boolean),
    viewport: !!document.querySelector('meta[name="viewport"]'),
    forms: document.querySelectorAll('form').length,
    textareas: document.querySelectorAll('textarea').length,
    emails: Array.from(document.querySelectorAll('input[type="email"], input[name*="mail" i]')).length,
    jsonld: Array.from(document.querySelectorAll('script[type="application/ld+json"]')).map(s => s.textContent).join(' ').slice(0, 4000),
    html: document.documentElement.outerHTML.slice(0, 400000),
    year: (document.body ? document.body.innerText : '').match(/(?:\\u00a9|copyright)\\s*(?:\\d{4}\\s*[-\\u2013]\\s*)?(20\\d{2})/i)
  };
}
"""

GA4_RX = re.compile(r"(gtag\(|googletagmanager\.com/gtag/js|G-[A-Z0-9]{8,})", re.I)
GTM_RX = re.compile(r"(googletagmanager\.com/gtm\.js|GTM-[A-Z0-9]{5,})", re.I)
META_RX = re.compile(r"(connect\.facebook\.net|fbq\(|facebook\.com/tr)", re.I)
SCHEMA_RX = re.compile(r'"(LocalBusiness|Organization|Product|Dentist|HomeAndConstructionBusiness|'
                       r'MedicalBusiness|ProfessionalService)"', re.I)


def launch(pw):
    """Chrome first: the bundled Chromium cannot always start a renderer on this machine."""
    last = None
    for channel in LAUNCH_ORDER:
        try:
            if channel:
                return pw.chromium.launch(channel=channel, headless=True)
            return pw.chromium.launch(headless=True)
        except Exception as exc:                      # noqa: BLE001 - try the next binary
            last = exc
    raise last


def _clean(domain):
    value = str(domain or "").strip().lower()
    value = re.sub(r"^https?://", "", value).split("/")[0].split("?")[0]
    return value if "." in value else ""


def _finding(key, label, severity, ok, evidence, cost, fix, offer):
    return {"key": key, "label": label, "severity": severity, "ok": bool(ok),
            "evidence": evidence, "cost": cost, "fix": fix, "offer": offer}


def scan(domain, shot_dir=""):
    """Open one site, in its own browser."""
    from playwright.sync_api import sync_playwright
    with sync_playwright() as pw:
        browser = launch(pw)
        try:
            return _scan(browser, domain, shot_dir)
        finally:
            try:
                browser.close()
            except Exception:                         # noqa: BLE001
                pass


def scan_many(domains, shot_dir="", stop=None):
    """Several sites in one browser: launching per site costs more than the page."""
    from playwright.sync_api import sync_playwright
    with sync_playwright() as pw:
        browser = launch(pw)
        try:
            for domain in domains:
                if stop is not None and stop():
                    break
                yield _scan(browser, domain, shot_dir)
        finally:
            try:
                browser.close()
            except Exception:                         # noqa: BLE001
                pass


def _scan(browser, domain, shot_dir=""):
    domain = _clean(domain)
    if not domain:
        return {"ok": False, "error": "That is not a domain."}
    started = time.time()
    console_errors, page_errors, sized = [], [], {"bytes": 0}
    ctx = browser.new_context(viewport={"width": 1440, "height": 900}, user_agent=UA,
                              locale="cs-CZ", ignore_https_errors=True)
    try:
        page = ctx.new_page()

        def _count(response):
            try:
                length = int(response.headers.get("content-length") or 0)
                if length:
                    sized["bytes"] += length
            except Exception:                         # noqa: BLE001 - headers are optional
                pass

        page.on("response", _count)
        page.on("console", lambda m: console_errors.append(m.text[:300])
                if m.type == "error" else None)
        page.on("pageerror", lambda e: page_errors.append(str(e)[:300]))
        page.add_init_script(LCP_JS)
        response = None
        try:
            response = page.goto("https://" + domain, wait_until="domcontentloaded",
                                 timeout=NAV_TIMEOUT)
        except Exception:                             # noqa: BLE001 - plain HTTP fallback
            page.goto("http://" + domain, wait_until="domcontentloaded", timeout=NAV_TIMEOUT)
        page.wait_for_timeout(SETTLE_MS)
        m = page.evaluate(METRICS_JS)
        # transferSize is 0 for cross-origin responses without Timing-Allow-Origin, which
        # made a 3 MB page read as empty. The response headers are the reliable number.
        if sized["bytes"] > m.get("bytes", 0):
            m["bytes"] = sized["bytes"]
        final_url = page.url
        status = response.status if response else 0
        shot = ""
        if shot_dir:
            os.makedirs(shot_dir, exist_ok=True)
            shot = os.path.join(shot_dir, re.sub(r"[^a-z0-9.-]", "_", domain) + ".png")
            try:
                page.screenshot(path=shot, full_page=False)
            except Exception:                         # noqa: BLE001 - a shot is nice, not required
                shot = ""
        mobile_overflow = 0
        try:
            page.set_viewport_size({"width": 390, "height": 844})
            page.wait_for_timeout(600)
            mobile_overflow = page.evaluate(
                "() => Math.max(0, document.documentElement.scrollWidth - window.innerWidth)")
        except Exception:                             # noqa: BLE001
            pass
    finally:
        try:
            ctx.close()
        except Exception:                             # noqa: BLE001
            pass

    html = m.get("html") or ""
    findings = []
    https = final_url.lower().startswith("https://")
    findings.append(_finding(
        "https", "No HTTPS", "high", https,
        "The site answered on %s" % ("HTTPS" if https else "plain HTTP"),
        "Chrome marks the site 'Not secure' and some visitors leave at the address bar.",
        "Move the site behind a free certificate and redirect every HTTP request.",
        "hosting"))

    lcp = int(m.get("lcp") or 0)
    findings.append(_finding(
        "speed", "Slow first paint", "high", lcp <= 0 or lcp <= 2500,
        "Largest content painted after %s ms (Google's limit is 2500 ms)" % lcp,
        "Google ranks slow pages lower and roughly half of mobile visitors leave after 3 s.",
        "Compress images, defer the render-blocking scripts, and serve the page from a CDN.",
        "speed"))

    kb = int(m.get("bytes") or 0) // 1024
    findings.append(_finding(
        "weight", "Heavy page", "medium", kb <= 0 or kb <= 2000,
        "The page transferred %s KB across %s requests" % (kb or "an unmeasured", m.get("reqs")),
        "Every extra 100 KB costs about a second on a phone on mobile data.",
        "Convert images to WebP, drop unused scripts, and lazy-load below the fold.",
        "speed"))

    errs = len(console_errors) + len(page_errors)
    findings.append(_finding(
        "errors", "JavaScript errors", "high", errs == 0,
        "%s script error(s) on load: %s" % (errs, "; ".join((console_errors + page_errors)[:2])[:180]),
        "A broken script can leave buttons, menus or the contact form dead for some visitors.",
        "Fix the failing script and check the console on every deploy.",
        "fix"))

    overflow = max(int(m.get("overflowX") or 0), int(mobile_overflow or 0))
    findings.append(_finding(
        "mobile", "Broken on mobile", "high", overflow <= 8,
        "At 390 px the page is %s px wider than the screen" % overflow,
        "Most local searches happen on a phone, and sideways scrolling loses the enquiry.",
        "Make the layout fluid and test the contact page at 390 px.",
        "fix"))

    title = (m.get("title") or "").strip()
    findings.append(_finding(
        "title", "Weak page title", "medium", 15 <= len(title) <= 65,
        "Title is %s characters: '%s'" % (len(title), title[:80]),
        "The title is the line Google shows and the tab a visitor sees.",
        "Write one title per page: service + city + brand.",
        "seo"))

    desc = (m.get("description") or "").strip()
    findings.append(_finding(
        "description", "Missing meta description", "low", 50 <= len(desc) <= 170,
        "Meta description is %s characters" % len(desc),
        "Without it Google writes the snippet itself, usually the wrong sentence.",
        "Add a 150-character description to every service page.",
        "seo"))

    h1s = m.get("h1") or []
    findings.append(_finding(
        "h1", "Unclear main heading", "low", len(h1s) == 1,
        "%s H1 heading(s) on the page" % len(h1s),
        "The H1 is what both Google and a first-time visitor read first.",
        "Use one H1 that names the service and the place.",
        "seo"))

    has_schema = bool(SCHEMA_RX.search(m.get("jsonld") or ""))
    findings.append(_finding(
        "schema", "No structured data", "medium", has_schema,
        "No LocalBusiness/Organization JSON-LD found" if not has_schema else "Structured data present",
        "Without it Google cannot show hours, rating or the map panel in search results.",
        "Add LocalBusiness JSON-LD with name, address, phone and opening hours.",
        "seo"))

    ga, gtm, meta = bool(GA4_RX.search(html)), bool(GTM_RX.search(html)), bool(META_RX.search(html))
    findings.append(_finding(
        "analytics", "No analytics", "high", ga or gtm,
        "GA4: %s, Tag Manager: %s, Meta pixel: %s" % (ga, gtm, meta),
        "You cannot tell which pages bring enquiries, so every marketing decision is a guess.",
        "Install GA4 and Tag Manager and mark the form submit as a conversion.",
        "tracking"))

    findings.append(_finding(
        "pixel", "No ad tracking", "medium", meta,
        "Meta pixel: %s" % meta,
        "Ad money cannot be attributed to a sale, so campaigns cannot be optimised.",
        "Add the Meta pixel and send a conversion event on form submit.",
        "tracking"))

    findings.append(_finding(
        "form", "No contact form on the home page", "high",
        int(m.get("forms") or 0) > 0,
        "%s form(s), %s email field(s)" % (m.get("forms"), m.get("emails")),
        "A visitor who has to hunt for a phone number usually leaves instead.",
        "Put a short form on the home page and every service page.",
        "leadcapture"))

    imgs, modern, big = int(m.get("imgCount") or 0), int(m.get("imgModern") or 0), int(m.get("imgBig") or 0)
    findings.append(_finding(
        "images", "Old image formats", "medium", imgs == 0 or modern >= imgs * 0.5,
        "%s of %s images are WebP/AVIF, %s are over 2000 px" % (modern, imgs, big),
        "Unoptimised photos are usually the single largest part of a slow page.",
        "Re-export the photos as WebP at the size they are displayed.",
        "speed"))

    year = m.get("year")
    year = int(year[1]) if year else 0
    findings.append(_finding(
        "stale", "Stale copyright year", "low",
        not year or year >= time.localtime().tm_year,
        "Footer says %s" % (year or "nothing"),
        "A visitor reads an old year as 'nobody looks after this site'.",
        "Make the year dynamic.",
        "fix"))

    metrics = {k: m.get(k) for k in ("ttfb", "domReady", "load", "bytes", "reqs", "scripts",
                                     "lcp", "overflowX", "forms", "textareas", "emails",
                                     "imgCount", "imgModern", "imgBig")}
    metrics.update({"errors": errs, "title_len": len(title), "h1_count": len(h1s),
                    "year": year, "kb": kb})
    return {"ok": True, "domain": domain, "url": final_url, "status": status,
            "ms": int((time.time() - started) * 1000), "metrics": metrics,
            "findings": [f for f in findings if not f["ok"]], "all": findings,
            "screenshot": shot, "console_errors": console_errors[:5]}


def summary(result, limit=3):
    """The findings worth writing about, strongest first."""
    order = {"high": 0, "medium": 1, "low": 2}
    rows = sorted(result.get("findings") or [], key=lambda f: order.get(f["severity"], 3))
    return rows[:limit]


if __name__ == "__main__":
    import sys
    for r in scan_many(sys.argv[1:], shot_dir=os.path.join(os.path.dirname(__file__), "shots")):
        if not r.get("ok"):
            print(r.get("domain", "?"), "ERR", r.get("error"))
            continue
        print("%s  %s  %sms  lcp=%s kb=%s reqs=%s" % (
            r["domain"], r["url"][:60], r["ms"], r["metrics"]["lcp"],
            (r["metrics"]["bytes"] or 0) // 1024, r["metrics"]["reqs"]))
        for f in summary(r):
            print("   [%s] %s - %s" % (f["severity"], f["label"], f["evidence"][:110]))
