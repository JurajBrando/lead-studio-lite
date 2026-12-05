"""The writing chain: one prompt, several providers, a record of what each cost.

The old writer had one provider. When its account ran out of credits, 543 drafts died
and the whole campaign stopped - not because the copy was bad, but because nothing
else was asked. This module keeps an ordered chain and walks it: the configured writer
first, then the operator's provider, then any other provider that has a key.

Every call is written to `ai_usage` (characters in, characters out, ok, error), so the
Optimizer can see what the machine is actually spending, and a daily call budget stops
a loop from draining an account overnight.
"""
import time

from . import config, db, llm

DEFAULTS = {"daily_calls": 600, "max_attempts": 4, "timeout": 120}


class WriterError(Exception):
    """Every provider in the chain failed. `errors` says how each one failed."""

    def __init__(self, message, errors=None):
        Exception.__init__(self, message)
        self.errors = list(errors or [])


def settings():
    out = dict(DEFAULTS)
    out.update(config.load_settings().get("writer") or {})
    return out


def _ids(value):
    if isinstance(value, (list, tuple)):
        return [int(v) for v in value if str(v).strip().lstrip("-").isdigit()]
    return []


def chain():
    """Provider rows in the order they should be tried, without duplicates."""
    s = config.load_settings()
    army = s.get("army") or {}
    wanted = _ids(s.get("writer_chain")) or _ids((s.get("writer") or {}).get("chain"))
    for value in (army.get("writer_provider_id"), s.get("writer_provider_id")):
        try:
            pid = int(value or 0)
        except (TypeError, ValueError):
            pid = 0
        if pid > 0:
            wanted.append(pid)
    try:
        from . import operator
        row = operator.ensure_provider()
        if row and str(row.get("api_key") or "").strip():
            wanted.append(row["id"])
    except Exception:                              # noqa: BLE001 - optional
        pass
    out, seen = [], set()
    for pid in wanted:
        row = llm.get(pid)
        if row and row.get("id") not in seen:
            seen.add(row.get("id"))
            out.append(row)
    for row in db.rows("SELECT * FROM llm_providers WHERE is_default=1 "
                       "ORDER BY last_test_ok DESC, id"):
        if row["id"] not in seen:
            seen.add(row["id"])
            out.append(row)
    for row in db.rows("SELECT * FROM llm_providers ORDER BY last_test_ok DESC, id LIMIT 12"):
        if row["id"] not in seen and str(row.get("api_key") or "").strip():
            seen.add(row["id"])
            out.append(row)
    return out


def available():
    return bool(chain())


def _day_start():
    return int(time.mktime(time.localtime()[:3] + (0, 0, 0, 0, 0, -1)))


def calls_today():
    return int(db.scalar("SELECT COUNT(*) FROM ai_usage WHERE ts>=?", (_day_start(),)) or 0)


def budget_left():
    s = settings()
    return max(0, int(s.get("daily_calls") or 600) - calls_today())


def _record(provider, feature, chars_in, chars_out, ok, error=""):
    try:
        db.insert("ai_usage", {"ts": int(time.time()),
                               "provider_id": int((provider or {}).get("id") or 0),
                               "feature": str(feature or "")[:60],
                               "model": str((provider or {}).get("model") or "")[:120],
                               "chars_in": int(chars_in or 0), "chars_out": int(chars_out or 0),
                               "ok": 1 if ok else 0, "error": str(error or "")[:300]})
    except Exception:                              # noqa: BLE001 - accounting is never fatal
        pass


def write(system, prompt, feature="copy", max_tokens=1200, temperature=0.6, timeout=None,
          max_attempts=None):
    """Ask each provider in turn until one answers. Returns {text, provider, errors}."""
    s = settings()
    if budget_left() <= 0:
        raise WriterError("Daily AI call budget reached (%d)." % int(s.get("daily_calls") or 600))
    rows = chain()
    if not rows:
        raise WriterError("No LLM provider is configured.")
    limit = max(1, int(max_attempts or s.get("max_attempts") or 4))
    errors = []
    for provider in rows[:limit]:
        chars_in = len(str(system or "")) + len(str(prompt or ""))
        try:
            text = llm.chat([{"role": "user", "content": prompt}], provider_id=provider.get("id"),
                            max_tokens=max_tokens, temperature=temperature, system=system,
                            pool=False, max_tries=1, timeout=int(timeout or s.get("timeout") or 120))
        except Exception as exc:                   # noqa: BLE001 - try the next provider
            errors.append("%s: %s" % (provider.get("name") or provider.get("id"), str(exc)[:200]))
            _record(provider, feature, chars_in, 0, False, str(exc)[:300])
            continue
        _record(provider, feature, chars_in, len(text or ""), True)
        return {"text": text, "provider": provider, "errors": errors,
                "writer": "%s · %s" % (provider.get("name") or "LLM", provider.get("model") or "")}
    raise WriterError("Every writing provider failed: " + " | ".join(errors[-3:]), errors)


def ask(prompt, feature="ask", system=None, **kwargs):
    """The text only, for callers that do not care which provider answered."""
    return write(system, prompt, feature=feature, **kwargs)["text"]


def usage(days=7):
    since = int(time.time()) - max(1, int(days)) * 86400
    rows = db.rows(
        "SELECT COALESCE(NULLIF(feature,''),'other') AS feature, provider_id, model, "
        "COUNT(*) AS calls, SUM(ok) AS ok, SUM(chars_in) AS chars_in, "
        "SUM(chars_out) AS chars_out FROM ai_usage WHERE ts>=? GROUP BY feature, provider_id, model "
        "ORDER BY calls DESC", (since,))
    return {"days": int(days), "rows": rows, "calls_today": calls_today(),
            "budget": int(settings().get("daily_calls") or 600), "left": budget_left(),
            "providers": [{"id": p.get("id"), "name": p.get("name"), "model": p.get("model"),
                           "key": bool(str(p.get("api_key") or "").strip())} for p in chain()]}