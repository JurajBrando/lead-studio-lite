'''Outside services for the A.I. Operator.

The app already holds API keys and MCP connections (Settings -> Connectors, MCP, LLM
providers). This module gives the operator the same reach: it lists what is configured,
calls any tool on any connected MCP server, downloads the datasets a server declares,
searches the web, finds addresses behind a domain and writes new leads into the app.

A key value never reaches the model. services() reports only whether one is set, and a
stored key is attached to a request only when the URL is on that service's own host.
'''
import json
import urllib.error
import urllib.parse
import urllib.request

from . import config, connectors, db, devtools, llm, mcp_client

TIMEOUT = 45
MAX_TEXT = 6000
MAX_ROWS = 500

SERVICES = {
    'hunter': {'host': 'api.hunter.io', 'where': 'query', 'name': 'api_key'},
    'serper': {'host': 'google.serper.dev', 'where': 'header', 'name': 'X-API-KEY'},
    'treg': {'host': 'treg.to', 'where': 'header', 'name': 'X-Treg-Token'},
    'manyreach': {'host': 'app.manyreach.com', 'where': 'header', 'name': 'X-API-Key'},
    'nvidia': {'host': 'integrate.api.nvidia.com', 'where': 'header',
               'name': 'Authorization', 'prefix': 'Bearer '},
}


def _key(service):
    settings = config.load_settings()
    block = settings.get('connectors') or {}
    if service == 'hunter':
        return str(block.get('hunter_key') or '').strip()
    if service == 'serper':
        return str(block.get('serper_key') or '').strip()
    if service == 'treg':
        return str(block.get('treg_key') or '').strip()
    if service == 'manyreach':
        return str((settings.get('manyreach') or {}).get('api_key') or '').strip()
    if service == 'nvidia':
        return str(block.get('nvidia_key') or '').strip()
    if service == 'ai':
        return str(block.get('ai_key') or '').strip()
    return ''


def services():
    '''What the app is connected to. Key values are never returned.'''
    keys = connectors.status()
    providers = []
    for row in llm.list_providers() or []:
        providers.append({'id': row.get('id'), 'name': row.get('name'),
                          'model': row.get('model'), 'has_key': bool(row.get('has_key')),
                          'default': bool(row.get('is_default'))})
    mcp = []
    for item in mcp_client.status_all():
        mcp.append({'server': item.get('name'), 'label': item.get('label'),
                    'connected': bool(item.get('connected')),
                    'open': bool(item.get('open')),
                    'note': (item.get('note') or '')[:200]})
    manyreach = config.load_settings().get('manyreach') or {}
    return {'ok': True,
            'keys': {'hunter': bool(keys.get('hunter')), 'serper': bool(keys.get('serper')),
                     'treg': bool(keys.get('treg')), 'nvidia': bool(_key('nvidia')),
                     'ai_endpoint': bool(keys.get('ai'))},
            'llm_providers': providers,
            'mcp': mcp,
            'manyreach': {'has_key': bool(_key('manyreach')),
                          'connected_at': int(manyreach.get('connected_at') or 0),
                          'last_sync': int(manyreach.get('last_sync') or 0)},
            'note': 'Key values are hidden. Use mcp_tools/mcp_call/mcp_pull for MCP, '
                    'web_search, find_emails, ask_llm, api with service=<name>, or save_leads '
                    'to write rows in.'}


# ------------------------------------------------------------------- MCP
def mcp_tools(server):
    name = str(server or '').strip()
    if not name:
        return {'ok': False, 'error': 'Give the server name - services lists them.'}
    try:
        items = mcp_client.tools(name)
    except mcp_client.McpError as exc:
        return {'ok': False, 'error': str(exc)}
    out = []
    for tool in items[:120]:
        schema = tool.get('schema') or {}
        props = schema.get('properties') if isinstance(schema, dict) else None
        out.append({'name': tool.get('name'),
                    'description': (tool.get('description') or '')[:160],
                    'arguments': sorted(props.keys()) if isinstance(props, dict) else []})
    devtools._log('mcp_tools', name, '%d tools' % len(out))
    return {'ok': True, 'server': name, 'count': len(out), 'tools': out}


def mcp_call(server, tool, arguments=None):
    name = str(server or '').strip()
    which = str(tool or '').strip()
    if not name or not which:
        return {'ok': False, 'error': 'Give the server and the tool (mcp_tools lists them).'}
    args = arguments if isinstance(arguments, dict) else {}
    try:
        answer = mcp_client.call(name, which, args)
    except mcp_client.McpError as exc:
        return {'ok': False, 'error': str(exc)}
    text = str(answer.get('text') or '')
    devtools._log('mcp_call', '%s.%s' % (name, which), 'ok' if answer.get('ok') else 'error')
    return {'ok': bool(answer.get('ok')), 'server': name, 'tool': which,
            'text': text[:MAX_TEXT], 'truncated': len(text) > MAX_TEXT}


def mcp_pull(server, dataset=''):
    try:
        answer = mcp_client.pull(str(server or ''), str(dataset or ''))
    except mcp_client.McpError as exc:
        return {'ok': False, 'error': str(exc)}
    devtools._log('mcp_pull', server, str(answer.get('results'))[:200])
    return answer


def mcp_items(server, kind='', limit=50):
    name = str(server or '').strip()
    if not name:
        return {'ok': False, 'error': 'Give the server name.'}
    try:
        rows = mcp_client.items(name, str(kind or ''))
    except mcp_client.McpError as exc:
        return {'ok': False, 'error': str(exc)}
    out = []
    for row in rows[:max(1, min(500, int(limit or 50)))]:
        data = {}
        try:
            data = json.loads(row.get('payload') or '{}')
        except ValueError:
            data = {}
        out.append({'id': row.get('item_id'), 'name': row.get('name'),
                    'status': row.get('status'),
                    'data': data if len(str(data)) < 800 else '(payload too large)'})
    return {'ok': True, 'server': name, 'count': len(out), 'items': out}


# --------------------------------------------------------------- services
def web_search(query, limit=5):
    text = str(query or '').strip()
    if not text:
        return {'ok': False, 'error': 'Give a search query.'}
    try:
        hits = connectors.serper_search(text, int(limit or 5))
    except connectors.ConnectorError as exc:
        return {'ok': False, 'error': str(exc)}
    devtools._log('web_search', text, '%d hits' % len(hits))
    return {'ok': True, 'query': text, 'hits': hits}


def find_emails(domain, limit=10, save=False):
    text = str(domain or '').strip().lower()
    if not text:
        return {'ok': False, 'error': 'Give a domain, for example acme.com.'}
    try:
        found = connectors.hunter_domain(text, int(limit or 10))
    except connectors.ConnectorError as exc:
        return {'ok': False, 'error': str(exc)}
    rows = []
    for item in found.get('emails') or []:
        rows.append({'email': item.get('email'), 'first_name': item.get('first_name') or '',
                     'last_name': item.get('last_name') or '',
                     'title': item.get('position') or '',
                     'company': found.get('organization') or '', 'domain': text,
                     'source': 'hunter'})
    answer = {'ok': True, 'domain': text, 'pattern': found.get('pattern') or '',
              'count': len(rows), 'emails': rows}
    if save and rows:
        answer['saved'] = save_leads(rows)
    devtools._log('find_emails', text, '%d found' % len(rows))
    return answer


def save_leads(rows):
    '''Write leads in through the app's own save path, skipping suppressed addresses.'''
    if isinstance(rows, dict):
        rows = [rows]
    if not isinstance(rows, list) or not rows:
        return {'ok': False, 'error': 'Give a list of leads, each with at least an email.'}
    from . import server as web
    fields = tuple(getattr(web, 'LEAD_FIELDS', ()))
    created = updated = skipped = 0
    errors = []
    for row in rows[:MAX_ROWS]:
        if not isinstance(row, dict):
            skipped += 1
            continue
        email = str(row.get('email') or '').strip().lower()
        if not email:
            skipped += 1
            continue
        if db.one('SELECT email FROM suppressions WHERE email=?', (email,)) or \
                db.one("SELECT value FROM army_suppress WHERE kind='email' AND value=?",
                       (email,)):
            skipped += 1
            continue
        payload = {}
        for key in fields:
            value = row.get(key)
            if value is not None and str(value).strip():
                payload[key] = value
        payload['email'] = email
        existed = db.one('SELECT id FROM leads WHERE email=?', (email,))
        try:
            answer = web.r_lead_save(payload)
        except Exception as exc:                       # noqa: BLE001 - one bad row only
            errors.append('%s: %s' % (email, exc))
            continue
        if not isinstance(answer, dict) or not answer.get('ok'):
            errors.append('%s: %s' % (email, (answer or {}).get('error')
                                      if isinstance(answer, dict) else 'failed'))
            continue
        if existed:
            updated += 1
        else:
            created += 1
    devtools._log('save_leads', '%d rows' % len(rows),
                  '%d new, %d updated, %d skipped' % (created, updated, skipped))
    return {'ok': created + updated > 0, 'created': created, 'updated': updated,
            'skipped': skipped, 'errors': errors[:10], 'rows': min(len(rows), MAX_ROWS)}


def ask_llm(prompt, provider_id=None, system=None, max_tokens=700):
    text = str(prompt or '').strip()
    if not text:
        return {'ok': False, 'error': 'Give the prompt.'}
    pid = None
    try:
        if str(provider_id or '').strip():
            pid = int(provider_id)
    except (TypeError, ValueError):
        pid = None
    try:
        answer = llm.chat([{'role': 'user', 'content': text}], provider_id=pid,
                          max_tokens=max(50, min(2000, int(max_tokens or 700))),
                          system=str(system or '').strip() or None, timeout=120)
    except llm.LLMError as exc:
        return {'ok': False, 'error': str(exc)}
    devtools._log('ask_llm', text[:200], 'provider %s' % (pid or 'default'))
    return {'ok': True, 'provider_id': pid, 'text': str(answer)[:4000]}


def api(url, method='GET', service='', params=None, json_body=None, body='', headers=None):
    '''One HTTP request. A stored key is attached only to that service's own host.'''
    target = str(url or '').strip()
    if not target.lower().startswith(('http://', 'https://')):
        return {'ok': False, 'error': 'Give a full http:// or https:// URL.'}
    key_name = str(service or '').strip().lower()
    head = {}
    if isinstance(headers, dict):
        head = {str(k): str(v) for k, v in headers.items()}
    if isinstance(params, dict) and params:
        query = urllib.parse.urlencode({k: v for k, v in params.items() if v is not None})
        target += ('&' if '?' in target else '?') + query
    if key_name:
        spec = SERVICES.get(key_name)
        if not spec:
            return {'ok': False, 'error': 'Unknown service %r. Use hunter, serper, treg, '
                                          'manyreach or nvidia.' % service}
        key = _key(key_name)
        if not key:
            return {'ok': False, 'error': 'No %s key is set in Settings -> Connectors.'
                                          % key_name}
        host = (urllib.parse.urlsplit(target).hostname or '').lower()
        if host != spec['host']:
            return {'ok': False, 'error': 'The %s key only goes to %s, not %s.'
                                          % (key_name, spec['host'], host)}
        if spec['where'] == 'query':
            target += ('&' if '?' in target else '?') + urllib.parse.urlencode(
                {spec['name']: key})
        else:
            head[spec['name']] = spec.get('prefix', '') + key
    data = None
    if json_body is not None:
        data = json.dumps(json_body).encode('utf-8')
        head.setdefault('Content-Type', 'application/json')
    elif body:
        data = str(body).encode('utf-8')
    request = urllib.request.Request(target, data=data, headers=head,
                                     method=str(method or 'GET').upper())
    try:
        with urllib.request.urlopen(request, timeout=TIMEOUT) as response:
            raw = response.read(2_000_000).decode('utf-8', 'replace')
            status = response.status
    except urllib.error.HTTPError as exc:
        try:
            raw = exc.read(200_000).decode('utf-8', 'replace')
        except (OSError, ValueError):
            raw = ''
        status = exc.code
    except (urllib.error.URLError, OSError) as exc:
        return {'ok': False, 'error': 'Could not reach %s: %s' % (target, exc)}
    devtools._log('api', '%s %s' % (method, target[:300]), 'HTTP %s' % status)
    text = raw.strip()
    out = {'ok': 200 <= status < 300, 'status': status, 'service': key_name or None}
    if text[:1] in ('{', '['):
        try:
            parsed = json.loads(text)
        except ValueError:
            parsed = None
        if parsed is not None and len(text) <= 12000:
            out['json'] = parsed
            return out
    out['text'] = text[:MAX_TEXT]
    return out