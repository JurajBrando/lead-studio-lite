'''The A.I. Operator on the dashboard.

Full access: every read endpoint and every action endpoint the UI can call is reachable
through app_read and app_action, and the common jobs have named tools of their own. The
model answers in JSON, so any OpenAI-compatible provider works:

    {"tool": "leads", "arguments": {"query": "dental", "per": 20}}
    {"answer": "..."}

The operator runs on NVIDIA NIM. Its key is read from
data/settings.json -> connectors.nvidia_key, never written in this file.
'''
import json
import re
import threading

from . import config, db, devtools, learning, llm, optools

NVIDIA_BASE = 'https://integrate.api.nvidia.com/v1'
NVIDIA_MODEL = 'minimaxai/minimax-m3.1-flash'
NVIDIA_NAME = 'NVIDIA NIM (Operator)'
MAX_STEPS = 8
RESULT_CHARS = 6000
ANSWER_CHARS = 12000
DONE_RE = re.compile(r'^\s*(done|complete|completed|finished)\b', re.I)

# Subagents: at most three at once, read-only, stoppable between steps.
_SUB_SLOTS = threading.Semaphore(3)
_SUB_STOP = set()
_SUB_LOCK = threading.Lock()
_THREAD = threading.local()
READONLY_TOOLS = {'stats', 'routes', 'app_read', 'leads', 'signals', 'domains', 'inbox',
                  'offers', 'offer_match', 'llm_providers', 'settings', 'sequences', 'jobs'}

ALIASES = {
    'leads': 'lead_search',
    'lead_create': 'lead_create',
    'lead_status': 'lead_set_status',
    'lead_delete': 'lead_delete',
    'lead_import': 'lead_import_csv',
    'sequences': 'sequence_list',
    'enroll': 'enroll_leads',
    'jobs': 'job_list',
    'run_job': 'job_run',
    'signals': 'signals_search',
    'domains': 'domains_search',
    'inbox': 'inbox_recent',
    'offers': 'offers_list',
    'offer_match': 'offer_match',
    'offer_pitch': 'offer_pitch',
    'llm_providers': 'llm_providers',
}

TOOL_HINTS = {
    'stats': '{} - dashboard counters, mailboxes, sequences, worker and settings',
    'routes': '{} - every GET and POST path; routes {"match": "treg"} narrows it to one area',
    'app_read': '{"path": "/api/leads", "query": {"q": "dental", "per": 20}} - call any GET endpoint',
    'app_action': '{"path": "/api/lead/status", "params": {"ids": [1, 2], "status": "interested"}} - call any POST endpoint',
    'leads': '{"per": 50} - search leads; add query, status, country or industry only when the person named them',
    'lead_create': '{"email": "a@b.com", "first_name": "...", "company": "...", "title": "..."}',
    'lead_status': '{"ids": [1, 2], "status": "interested"}',
    'lead_delete': '{"ids": [1, 2]} - permanent, only when the person asked',
    'lead_import': '{"csv": "<full CSV text with an email column>", "name": "file.csv"}',
    'sequences': '{} - list campaigns and their steps',
    'enroll': '{"sequence_id": 1, "lead_ids": [1, 2], "mailbox_id": 1}',
    'jobs': '{} - list automation jobs and schedules',
    'run_job': '{"key": "job_key_from_jobs"}',
    'signals': '{"limit": 50} - add kind only when the person named one',
    'domains': '{"limit": 50} - add query only when the person named one',
    'inbox': '{"limit": 20} - recent replies and bounces',
    'offers': '{} - offers, affiliate links and match counts',
    'offer_match': '{"offer_id": 1, "limit": 25}',
    'offer_pitch': '{"offer_id": 1, "lead_id": 2, "ai": true}',
    'llm_providers': '{} - configured AI providers',
    'send_next': '{} - send the next due email now',
    'settings': '{} - app settings without secrets',
    'fs_list': '{"path": "D:/work"} - files and folders on this computer',
    'fs_read': '{"path": "D:/work/notes.txt", "start": 1, "lines": 80} - read a file',
    'fs_write': '{"path": "...", "content": "...", "mode": "write|append"} - write a file',
    'fs_mkdir': '{"path": "..."} - make a folder',
    'fs_move': '{"path": "...", "to": "..."} - move or rename a file or folder',
    'fs_delete': '{"path": "...", "confirm": true} - delete, only after the person agrees',
    'fs_search': '{"pattern": "regex", "path": "D:/work", "glob": "*.py"} - find text in files',
    'shell': '{"command": "python -m pytest -q", "cwd": "...", "timeout": 60} - run a command',
    'python': '{"code": "print(1)"} - run a short Python script',
    'actions': '{"limit": 30} - what you have already done on this computer',
    'services': '{} - which API keys, LLM providers and MCP servers are connected (values hidden)',
    'mcp_tools': '{"server": "dnsniffer"} - the tools one MCP server offers',
    'mcp_call': '{"server": "dnsniffer", "tool": "search_domains", "arguments": {...}} - call one',
    'mcp_pull': '{"server": "manyreach", "dataset": "campaigns"} - download what a server declares',
    'mcp_items': '{"server": "manyreach", "kind": "campaigns", "limit": 50} - what was downloaded',
    'web_search': '{"query": "dental clinics in Vienna", "limit": 5} - Google results via Serper',
    'find_emails': '{"domain": "acme.com", "limit": 10, "save": true} - addresses via Hunter, saved as leads',
    'save_leads': '{"leads": [{"email": "a@b.com", "company": "..."}]} - write new leads in',
    'ask_llm': '{"prompt": "...", "provider_id": 17} - ask any configured LLM provider',
    'api': '{"service": "serper", "url": "https://google.serper.dev/search"} - call a service with its own key',
    'treg_search': '{"q": "dental", "limit": 20} - Treg company catalog search (needs the Treg token)',
    'treg_verify': '{"emails": "a@b.com"} - Treg email verification',
    'treg_maps': '{"query": "dental clinic Vienna", "limit": 20} - Treg maps search',
    'treg_status': '{} - the Treg token state and its org',
    'delegate': '{"task": "...", "max_steps": 6} - hand a research or analysis job to a background subagent (read-only); it returns an agent_id',
    'agents': '{} - every subagent, its status and a preview of its result',
    'agent_read': '{"id": 3} - one subagent full result',
    'agent_stop': '{"id": 3} - stop a subagent',
    'browser': '{"action": "open|read|click|type|press|select|back|forward|reload|scroll|wait|close", "url": "https://acme.com", "index": 4, "text": "Sign up", "value": "hello@acme.com", "submit": true} - a real Chrome window: read the current page before acting. Use read with filter (label substring) or offset to find more controls. Use the observed index and suggested action. For select use the visible option label as value. For press supply key, for scroll supply signed dy. Verify the outcome on the returned page.',
    'logins': '{} - the website logins saved in Settings: sites, usernames and whether the last sign-in worked (no passwords)',
    'login': '{"site": "acme.com"} - sign in to that site with its saved login and stay signed in; url, username and password also work',
    'save_login': '{"site": "acme.com", "url": "https://acme.com/login", "username": "me@x.com", "password": "...", "notes": "..."} - remember a login (encrypted)',
    'learn': '{} - read the new replies and turn them into lessons for the writers',
    'lessons': '{} - the lessons learned from replies so far',
    'deliver_state': '{} - bounce rate per sending domain, mailboxes resting or on hold, today sends against the daily cap',
    'deliver_refresh': '{} - recompute domain and mailbox health now and rest what must rest',
    'deliver_check': '{"mailbox_id": 12} - check one mailbox and rest it when it must rest',
    'deliver_verify': '{"emails": ["a@b.com"], "limit": 50} - really verify addresses (MX, SMTP, catch-all) and store the result',
    'reply_desk': '{"limit": 40} - replies waiting for an answer, with intent and what each asked for',
    'reply_classify': '{"reply_id": 91, "force": false} - read one reply and record intent, sentiment, objection, wants_video, wants_meeting',
    'reply_draft': '{"reply_id": 91, "goal": "book a call", "tone": "plain"} - write the answer to that reply, in the thread, no links unless asked',
    'reply_update': '{"draft_id": 5, "subject": "...", "body": "..."} - edit a draft before it is sent',
    'reply_reject': '{"draft_id": 5} - drop a draft and its reply from the queue',
    'reply_send': '{"draft_id": 5} - send an approved draft from the mailbox that received the reply',
    'director_state': '{} - the desks, their budget, recent runs and the latest digest',
    'director_run': '{"role": "prospector|qa|reply_desk|optimizer|deliverability|reporter|master", "task": "..."} - run one desk once',
    'digest': '{} - the daily report, computed from the database',
    'optimizer': '{"days": 14, "apply": false, "min_sends": 120} - what wins and loses, with a confidence bound',
    'qa_sweep': '{"limit": 40} - audit the drafts waiting for approval and name the defects',
}

ACTION_HINTS = {
    '/api/lead/save': 'create or update a lead: id?, email, first_name, last_name, company, title, domain, phone, city, country, industry, company_size, technologies, linkedin, website, notes, tags, source, status',
    '/api/lead/status': 'set pipeline status: ids [..], status new|contacted|replied|interested|won|lost|bounced|unsubscribed',
    '/api/lead/delete': 'permanently delete leads: ids [..]',
    '/api/lead/restore': 'restore quarantined leads: ids [..]',
    '/api/lead/import': 'import CSV text: csv, name?',
    '/api/lead/import/path': 'import a CSV or XLSX file on this computer: path',
    '/api/lead/verify': 'verify email addresses: ids? [..], limit?',
    '/api/domain/pull': 'pull domains from the ICP data',
    '/api/domain/enrich': 'enrich domains with contacts',
    '/api/sequence/save': 'create or update a sequence: id?, name, steps [..]',
    '/api/sequence/delete': 'delete a sequence: id',
    '/api/enroll': 'enroll leads: sequence_id, lead_ids [..], mailbox_id?',
    '/api/send/tick': 'send the next due email now',
    '/api/send/test': 'send a test email: mailbox_id?',
    '/api/mailbox/save': 'create or update a mailbox: id?, name, from_name, from_email, smtp_host, smtp_port, smtp_user, smtp_pass, imap_host, imap_port, imap_user, imap_pass, daily_limit',
    '/api/mailbox/delete': 'delete a mailbox: id',
    '/api/mailbox/test': 'test a mailbox: id',
    '/api/inbox/sync': 'sync replies from every mailbox',
    '/api/settings/save': 'save settings: the settings object',
    '/api/jobs/run': 'run an automation job: key',
    '/api/jobs/cancel': 'cancel a running job: key',
    '/api/jobs/update': 'change a job schedule or parameters: key, ...',
    '/api/offer/save': 'create or update an offer: id?, name, url, ...',
    '/api/offer/delete': 'delete an offer: id',
    '/api/offer/pitch': 'write a pitch: offer_id, lead_id, ai?',
    '/api/offer/read': 'read an offer page: id? or url?',
    '/api/radar/parse': 'read a website into an offer: url',
    '/api/radar/offer': 'save the Radar offer and buyer profile',
    '/api/radar/hunt': 'hunt companies for the offer',
    '/api/army/turn_all': 'let every agent write its next draft',
    '/api/army/tick': 'run one agent cycle',
    '/api/army/deploy': 'create agents for free mailboxes',
    '/api/army/soldier/save': 'create or update an agent: id?, name, ...',
    '/api/army/soldier/state': 'pause or activate agents: ids? [..], state',
    '/api/army/draft/send': 'send an approved draft: id',
    '/api/brand/save': 'add a brand to watch: name, domain',
    '/api/brand/scan': 'scan a brand now: id',
    '/api/wipe': 'WIPE the workspace (dangerous)',
    '/api/demo/seed': 'load the demo data',
    '/api/demo/remove': 'remove the demo data',
    '/api/llm/save': 'add an LLM provider: name, base_url, model, api_key, kind, is_default?',
    '/api/llm/default': 'make a provider default: id',
    '/api/llm/test': 'test a provider: id',
    '/api/mcp/call': 'call an MCP tool: name, tool, arguments',
    '/api/osm/search': 'find local businesses on OpenStreetMap',
    '/api/osm/import': 'import the OSM results',
    '/api/osint/scan': 'run an OSINT scan',
    '/api/treg/search': 'search company registry data',
}


def _key():
    connectors = config.load_settings().get('connectors') or {}
    return str(connectors.get('nvidia_key') or '').strip()


def ensure_provider():
    '''The NVIDIA NIM provider, created from the key in settings when it is missing.'''
    key = _key()
    row = db.one('SELECT * FROM llm_providers WHERE base_url=? ORDER BY id LIMIT 1',
                 (NVIDIA_BASE,))
    if row:
        changes = {}
        if key and not str(row.get('api_key') or '').strip():
            changes['api_key'] = key
        if not str(row.get('model') or '').strip():
            changes['model'] = NVIDIA_MODEL
        if changes:
            db.update('llm_providers', row['id'], changes)
            row = db.one('SELECT * FROM llm_providers WHERE id=?', (row['id'],))
        return row
    if not key:
        return None
    provider_id = db.insert('llm_providers', {
        'name': NVIDIA_NAME,
        'kind': 'openai',
        'base_url': NVIDIA_BASE,
        'model': NVIDIA_MODEL,
        'api_key': key,
        'is_default': 0,
        'created_ts': db.now(),
    })
    return db.one('SELECT * FROM llm_providers WHERE id=?', (provider_id,))


def status():
    provider = ensure_provider()
    return {
        'ok': True,
        'configured': bool(provider and str(provider.get('api_key') or '').strip()),
        'provider': provider.get('name') if provider else '',
        'model': provider.get('model') if provider else '',
        'access': 'full',
        'tools': len(TOOL_HINTS) + len(ALIASES),
    }


def _stats():
    """A small, factual summary - the raw state carries 876 mailboxes and floods a model."""
    from . import server
    data = server.r_state()
    boxes = data.get('mailboxes') or []
    active = [b for b in boxes if b.get('active')]
    stats = dict(data.get('stats') or {})
    stats.pop('mailboxes', None)                       # 876 rows; the summary below says it
    out = {
        'ok': True,
        'stats': stats,
        'mailboxes': {'total': len(boxes), 'active': len(active),
                      'sent_today': sum(int(b.get('sent_today') or 0) for b in boxes),
                      'daily_capacity': sum(int(b.get('daily_limit') or 0) for b in active)},
        'sequences': len(data.get('sequences') or []),
        'worker': data.get('worker'),
        'settings': {k: v for k, v in (data.get('settings') or {}).items()
                     if k in ('sending', 'timezone', 'sender_name', 'company_name')},
        'version': data.get('version'),
    }
    try:
        out['soldiers'] = {
            'total': db.scalar('SELECT COUNT(*) FROM soldiers'),
            'active': db.scalar("SELECT COUNT(*) FROM soldiers WHERE state='active'"),
            'drafts_pending': db.scalar("SELECT COUNT(*) FROM army_drafts WHERE status='pending'")}
    except Exception:                                  # noqa: BLE001 - optional table
        pass
    return out


def _safe(handler, params):
    try:
        result = handler(params or {})
    except Exception as exc:                       # noqa: BLE001 - report, do not kill the chat
        return {'ok': False, 'error': str(exc)}
    if isinstance(result, dict):
        return result
    return {'ok': True, 'result': result}


def _int(value, default):
    try:
        return int(value)
    except (TypeError, ValueError):
        return default


def _leads(arguments):
    '''A fast page of leads: no total count and no facets over the 80M+ row table.'''
    per = min(200, max(1, _int(arguments.get('per'), 25)))
    page = max(1, _int(arguments.get('page'), 1))
    where, args = [], []
    query = str(arguments.get('query') or '').strip()
    if query:
        where.append('(email LIKE ? OR company LIKE ? OR first_name LIKE ? OR last_name LIKE ? '
                     'OR domain LIKE ? OR title LIKE ?)')
        args.extend(['%%%s%%' % query] * 6)
    for key in ('status', 'country', 'industry', 'title', 'company_size', 'source'):
        value = str(arguments.get(key) or '').strip()
        if value:
            where.append('lower(%s) LIKE ?' % key)
            args.append('%%%s%%' % value.lower())
    sql = ('SELECT id, email, first_name, last_name, company, title, domain, city, country, '
           'industry, company_size, status FROM leads')
    if where:
        sql += ' WHERE ' + ' AND '.join(where)
    sql += ' ORDER BY id DESC LIMIT ? OFFSET ?'
    rows = db.rows(sql, tuple(args) + (per, (page - 1) * per))
    return {'ok': True, 'leads': rows, 'count': len(rows), 'page': page, 'per': per}


def _flag(value):
    return value is True or str(value).strip().lower() in ('1', 'true', 'yes', 'y')


def _dev(name, arguments):
    '''Files and commands for the main operator. Subagents never reach this.'''
    try:
        if name == 'fs_list':
            return devtools.list_dir(arguments.get('path') or '',
                                     arguments.get('limit') or 300)
        if name == 'fs_read':
            return devtools.read_file(arguments.get('path') or '',
                                      arguments.get('max_bytes') or 400000,
                                      arguments.get('start') or 1,
                                      arguments.get('lines') or 0)
        if name == 'fs_write':
            return devtools.write_file(arguments.get('path') or '',
                                       arguments.get('content'),
                                       arguments.get('mode') or 'write')
        if name == 'fs_mkdir':
            return devtools.make_dir(arguments.get('path') or '')
        if name == 'fs_move':
            return devtools.move_path(arguments.get('path') or '',
                                      arguments.get('to') or '')
        if name == 'fs_delete':
            return devtools.delete_path(arguments.get('path') or '',
                                        _flag(arguments.get('confirm')))
        if name == 'fs_search':
            return devtools.search(arguments.get('pattern') or '',
                                   arguments.get('path') or '',
                                   arguments.get('glob') or '*',
                                   arguments.get('limit') or 100)
        if name == 'shell':
            return devtools.run_shell(arguments.get('command') or '',
                                      arguments.get('cwd') or '',
                                      arguments.get('timeout') or 60)
        if name == 'python':
            return devtools.run_python(arguments.get('code') or '',
                                       arguments.get('timeout') or 120)
        if name == 'actions':
            return {'ok': True, 'actions': devtools.recent(arguments.get('limit') or 30)}
    except Exception as exc:                          # noqa: BLE001 - report, never crash
        return {'ok': False, 'error': '%s failed: %s' % (name, exc)}
    return {'ok': False, 'error': 'Unknown tool: %s' % name}


def _integ(name, arguments):
    '''The app's own API keys and MCP connections.'''
    try:
        if name == 'services':
            return optools.services()
        if name == 'mcp_tools':
            return optools.mcp_tools(arguments.get('server'))
        if name == 'mcp_call':
            return optools.mcp_call(arguments.get('server'), arguments.get('tool'),
                                    arguments.get('arguments'))
        if name == 'mcp_pull':
            return optools.mcp_pull(arguments.get('server'), arguments.get('dataset') or '')
        if name == 'mcp_items':
            return optools.mcp_items(arguments.get('server'), arguments.get('kind') or '',
                                     arguments.get('limit') or 50)
        if name == 'web_search':
            return optools.web_search(arguments.get('query'), arguments.get('limit') or 5)
        if name == 'find_emails':
            return optools.find_emails(arguments.get('domain'), arguments.get('limit') or 10,
                                       _flag(arguments.get('save')))
        if name == 'save_leads':
            return optools.save_leads(arguments.get('leads') or arguments.get('rows'))
        if name == 'ask_llm':
            return optools.ask_llm(arguments.get('prompt'), arguments.get('provider_id'),
                                   arguments.get('system'), arguments.get('max_tokens') or 700)
        if name == 'api':
            return optools.api(arguments.get('url'), arguments.get('method') or 'GET',
                               arguments.get('service') or '', arguments.get('params'),
                               arguments.get('json'), arguments.get('body') or '',
                               arguments.get('headers'))
        if name.startswith('treg_'):
            from . import server
            handler = server.ROUTES_POST.get('/api/treg/' + name.split('_', 1)[1])
            if handler:
                return _safe(handler, arguments)
    except Exception as exc:                          # noqa: BLE001 - report, never crash
        return {'ok': False, 'error': '%s failed: %s' % (name, exc)}
    return {'ok': False, 'error': 'Unknown tool: %s' % name}


def _dispatch(name, arguments):
    arguments = arguments if isinstance(arguments, dict) else {}
    if _readonly() and name not in READONLY_TOOLS:
        return {'ok': False, 'error': 'A subagent may only read the workspace; %s is for the '
                                      'main operator.' % name}
    allowed = getattr(_THREAD, 'allow', None)
    if allowed is not None and name not in allowed:
        return {'ok': False, 'error': '%s is not one of this desk tools. Use one of: %s.'
                % (name, ', '.join(sorted(allowed)))}
    if name == 'stats':
        return _stats()
    if name == 'settings':
        return {'ok': True, 'settings': _stats().get('settings')}
    if name == 'routes':
        from . import server
        match = str(arguments.get('match') or '').strip().lower()
        get = sorted(server.ROUTES_GET)
        post = sorted(server.ROUTES_POST)
        if match:
            get = [item for item in get if match in item]
            post = [item for item in post if match in item]
            if not get and not post:
                return {'ok': False, 'error': 'No endpoint matches %r.' % match}
            return {'ok': True, 'match': match, 'get': get, 'post': post}
        return {'ok': True, 'count': len(get) + len(post), 'get': get, 'post': post,
                'note': 'That is every path. Call routes {"match": "treg"} for one area; '
                        'the common actions are already in your prompt, and app_action runs '
                        'a POST path with its parameters.'}
    if name in ('app_read', 'app_action'):
        from . import server
        path = str(arguments.get('path') or '').strip()
        if path and not path.startswith('/'):
            path = '/api/' + path
        key = 'query' if name == 'app_read' else 'params'
        params = arguments.get(key) if isinstance(arguments.get(key), dict) else {}
        table = server.ROUTES_GET if name == 'app_read' else server.ROUTES_POST
        handler = table.get(path)
        if not handler:
            return {'ok': False, 'error': 'No such endpoint: %s. Call routes for the list.'
                    % path}
        return _safe(handler, params)
    if name == 'send_next':
        from . import server
        return _safe(server.ROUTES_POST['/api/send/tick'], {})
    if name == 'leads':
        return _leads(arguments)
    if name.startswith('fs_') or name in ('shell', 'python', 'actions'):
        return _dev(name, arguments)
    if name in ('services', 'mcp_tools', 'mcp_call', 'mcp_pull', 'mcp_items', 'web_search',
                'find_emails', 'save_leads', 'ask_llm', 'api', 'treg_search', 'treg_verify',
                'treg_maps', 'treg_status'):
        return _integ(name, arguments)
    if name == 'delegate':
        return delegate(arguments)
    if name == 'agents':
        return agents(arguments.get('limit') or 20)
    if name == 'agent_read':
        return agent_read(arguments.get('id'))
    if name == 'agent_stop':
        return agent_stop(arguments.get('id'))
    if name == 'browser':
        from . import webbrowse
        return webbrowse.brief(webbrowse.run(arguments))
    if name == 'logins':
        from . import vault
        return {'ok': True, 'logins': vault.list_all()}
    if name == 'save_login':
        from . import vault
        return vault.save(arguments)
    if name == 'login':
        from . import vault, webbrowse
        return webbrowse.brief(vault.run_login(arguments))
    if name == 'learn':
        return learn()
    if name == 'lessons':
        return lessons()
    if name == 'deliver_state':
        from . import deliver
        return deliver.state(int(arguments.get('limit') or 40))
    if name == 'deliver_refresh':
        from . import deliver
        return deliver.refresh(arguments.get('days'))
    if name == 'deliver_check':
        from . import deliver
        box_id = _int(arguments.get('mailbox_id') or arguments.get('id'), 0)
        if not box_id:
            return {'ok': False, 'error': 'deliver_check needs mailbox_id.'}
        return deliver.check_mailbox(box_id, arguments.get('days'))
    if name == 'deliver_verify':
        from . import deliver
        addresses = arguments.get('emails') or arguments.get('addresses') or []
        if isinstance(addresses, str):
            addresses = [part.strip() for part in addresses.replace(';', ',').split(',')
                         if part.strip()]
        return deliver.verify_list(addresses, _int(arguments.get('limit'), 500))
    if name == 'reply_desk':
        from . import replydesk
        return replydesk.state(_int(arguments.get('limit'), 40))
    if name == 'reply_classify':
        from . import replydesk
        return replydesk.classify(_int(arguments.get('reply_id') or arguments.get('id'), 0),
                                  _flag(arguments.get('force')))
    if name == 'reply_draft':
        from . import replydesk
        return replydesk.draft(_int(arguments.get('reply_id') or arguments.get('id'), 0),
                               str(arguments.get('goal') or ''),
                               str(arguments.get('tone') or ''),
                               _int(arguments.get('offer_id'), 0))
    if name == 'reply_update':
        from . import replydesk
        return replydesk.update(_int(arguments.get('draft_id') or arguments.get('id'), 0),
                                arguments.get('subject'), arguments.get('body'))
    if name == 'reply_reject':
        from . import replydesk
        return replydesk.reject(_int(arguments.get('draft_id') or arguments.get('id'), 0))
    if name == 'reply_send':
        from . import replydesk
        return replydesk.send(_int(arguments.get('draft_id') or arguments.get('id'), 0))
    if name == 'director_state':
        from . import director
        return director.state(_int(arguments.get('limit'), 20))
    if name == 'director_run':
        from . import director
        role = str(arguments.get('role') or 'master').strip().lower()
        if role not in director.ROLES:
            return {'ok': False, 'error': 'No such desk: %s. Use one of: %s.'
                    % (role, ', '.join(sorted(director.ROLES)))}
        task = str(arguments.get('task') or '').strip()
        if not task:
            return {'ok': False, 'error': 'director_run needs a task in plain words.'}
        return director.run(role, task, 'manual', _int(arguments.get('max_steps'), 0),
                            str(arguments.get('extra') or ''))
    if name == 'digest':
        from . import director
        return director.digest()
    if name == 'optimizer':
        from . import director
        return director.optimizer(_int(arguments.get('days'), 14),
                                  _flag(arguments.get('apply')),
                                  _int(arguments.get('min_sends'), 120))
    if name == 'qa_sweep':
        from . import director
        return director.qa_sweep(_int(arguments.get('limit'), 40))
    if name in ALIASES:
        from . import mcp
        return mcp._run_tool(ALIASES[name], arguments)
    from . import server
    guess = re.sub(r'[^a-z0-9/_-]+', '-', str(name).strip().strip('/').lower())
    for candidate in ('/' + guess, '/api/' + guess):
        if candidate in server.ROUTES_POST:
            return _safe(server.ROUTES_POST[candidate], arguments)
        if candidate in server.ROUTES_GET:
            return _safe(server.ROUTES_GET[candidate], arguments)
    return {'ok': False, 'error': 'Unknown tool: %s. Call routes {"match": "..."} for the '
                                  'paths, then app_action with one of them.' % name}


def _tidy(text_value):
    '''A long answer stays whole; a JSON answer the model ran out of room to close is
    still read instead of showing the person a half-written wrapper.'''
    text_value = (text_value or '').strip()
    try:
        whole = json.loads(text_value)
        if isinstance(whole, dict) and whole.get('answer') is not None:
            return str(whole['answer'])[:ANSWER_CHARS]
    except ValueError:
        pass
    cut = text_value.find('"answer"')
    if cut >= 0:
        rest = text_value[cut + 8:].lstrip()
        if rest.startswith(':'):
            rest = rest[1:].lstrip()
        if rest.startswith('"'):
            rest = rest[1:]
            for tail in ('', '"', '"}', '\"}'):
                try:
                    return json.loads('"' + rest + tail)[:ANSWER_CHARS]
                except ValueError:
                    pass
            while rest.endswith('\\'):
                rest = rest[:-1]
                try:
                    return json.loads('"' + rest + '"')[:ANSWER_CHARS]
                except ValueError:
                    continue
    return text_value[:ANSWER_CHARS]


_NARRATION = re.compile(
    r'(?im)^\s*(paragraph|section|step|point)\s+\d+\s*[:.)]'
    r'|^\s*(we|i)\s+(need|must|should|have to|will now|can)\b'
    r'|\blet me (think|write|draft|produce|structure|plan|consider)\b'
    r'|\bthe user asked\b|\bneed to produce\b|\bwe must be careful\b'
    r'|\bneed answer\b')


def _looks_cut(text_value):
    tail = str(text_value or '').strip()[-40:]
    if not tail:
        return True
    return not re.search(r'[.!?:\)\]"`]$', tail)


def _clean_answer(provider, question, draft):
    '''Reasoning models sometimes leak their outline; rewrite it into the reply.'''
    draft = str(draft or '').strip()
    if not draft:
        return draft
    if not _NARRATION.search(draft[:2000]) and not _looks_cut(draft):
        return draft
    notes = draft[:ANSWER_CHARS]
    out = draft
    for _attempt in range(2):
        try:
            fixed = llm.chat([
                {'role': 'system', 'content': 'You turn rough notes into the final reply a '
                 'person reads. Output only the finished reply: plain prose, no notes about '
                 'process, no "paragraph N" labels, no JSON, no preamble. Keep every fact '
                 'and number from the notes. If the notes stop mid-sentence, finish that '
                 'sentence and close the reply properly.'},
                {'role': 'user', 'content': 'Question: %s\n\nNotes:\n%s'
                 % (str(question)[:600], notes)},
            ], provider_id=provider['id'], max_tokens=4096, temperature=0.2, timeout=180)
        except llm.LLMError:
            return draft
        out = _tidy(fixed)
        if _is_placeholder(out):
            return draft
        if not _NARRATION.search(out[:2000]) and not _looks_cut(out):
            return out
        notes = out[:ANSWER_CHARS]
    return out


def _is_placeholder(text_value):
    value = str(text_value or '').strip().strip('"`\'')
    if len(value) < 4:
        return True
    if value.lower() in ('none', 'n/a', 'tbd', 'placeholder', 'see above', 'as above'):
        return True
    if not any(ch.isalnum() for ch in value):
        return True
    return False


def _parse(text_value):
    if not text_value:
        return None
    text_value = text_value.strip()
    text_value = re.sub(r'^```(?:json)?\s*|\s*```$', '', text_value, flags=re.S)
    start = text_value.find('{')
    if start < 0:
        return None
    try:
        data, _ = json.JSONDecoder().raw_decode(text_value[start:])
    except ValueError:
        return None
    return data if isinstance(data, dict) else None


def _coerce(data):
    '''Accept the exact wrapper and the two shapes a small model sometimes writes.'''
    if not isinstance(data, dict):
        return '', {}
    if data.get('answer') is not None:
        return 'answer', data['answer']
    if data.get('tool'):
        arguments = data.get('arguments')
        return str(data['tool']), arguments if isinstance(arguments, dict) else {}
    if len(data) == 1:
        key, value = next(iter(data.items()))
        if key in TOOL_HINTS or key in ALIASES:
            return str(key), value if isinstance(value, dict) else {}
    for key in ('name', 'action', 'function'):
        if data.get(key):
            arguments = data.get('arguments')
            return str(data[key]), arguments if isinstance(arguments, dict) else {}
    return '', {}


def _fix_arguments(tool, payload, data):
    '''Small models put the path outside "arguments", or send a bare string.'''
    if isinstance(payload, dict) and payload:
        return payload
    args = dict(payload) if isinstance(payload, dict) else {}
    if isinstance(payload, str) and payload.strip():
        key = {'shell': 'command', 'python': 'code', 'fs_search': 'pattern',
               'delegate': 'task'}.get(tool, 'path')
        args.setdefault(key, payload.strip())
    if isinstance(data, dict):
        for key in ('path', 'to', 'content', 'mode', 'pattern', 'glob', 'command', 'cwd',
                    'code', 'timeout', 'lines', 'start', 'limit', 'confirm', 'task', 'id',
                    'server', 'tool', 'dataset', 'kind', 'leads', 'rows', 'prompt', 'query',
                    'domain', 'service', 'url', 'system', 'provider_id', 'save', 'method',
                    'action', 'index', 'text', 'value', 'submit', 'key', 'dy', 'ms', 'js',
                    'headed', 'site', 'username', 'password', 'notes'):
            if key not in data or key in args or isinstance(data[key], (dict, list)):
                continue
            if key == 'tool' and str(data[key]) == tool:
                continue
            args[key] = data[key]
    return args


def _render(result):
    try:
        text_value = json.dumps(result, ensure_ascii=False, default=str)
    except (TypeError, ValueError):
        text_value = str(result)
    return text_value[:RESULT_CHARS]


def _preview(result):
    if not isinstance(result, dict):
        return str(result)[:140]
    if result.get('error'):
        return 'error: ' + str(result['error'])[:140]
    for key in ('count', 'total', 'imported', 'created', 'sent', 'found', 'items',
                'leads', 'matches', 'answer'):
        if key in result:
            value = result[key]
            if isinstance(value, list):
                return '%d item(s)' % len(value)
            return '%s: %s' % (key, str(value)[:100])
    return 'ok'


def _objective_rows():
    return db.rows("SELECT * FROM operator_objectives WHERE status IN ('open', 'active') "
                   "ORDER BY id")


def objectives(limit=50):
    """Every standing goal, the ones in progress first."""
    rows = db.rows("SELECT * FROM operator_objectives ORDER BY "
                   "CASE status WHEN 'active' THEN 0 WHEN 'open' THEN 1 "
                   "WHEN 'done' THEN 3 ELSE 2 END, id DESC LIMIT ?", (limit,))
    return {'ok': True, 'objectives': rows}


def objectives_save(text_value):
    """One goal per line; skip blank lines, bullets and goals already on the list."""
    existing = {str(row.get('objective') or '').strip().lower()
                for row in db.rows("SELECT objective FROM operator_objectives "
                                   "WHERE status IN ('open', 'active')")}
    added = 0
    for line in str(text_value or '').splitlines():
        clean = re.sub(r'^\s*(?:[-*\u2022]|\d+[.)])\s*', '', line).strip()
        if len(clean) < 3 or clean.lower() in existing:
            continue
        now = db.now()
        db.insert('operator_objectives', {
            'objective': clean[:1000], 'status': 'open', 'note': '',
            'steps': 0, 'runs': 0, 'created_ts': now, 'updated_ts': now, 'last_ts': 0})
        existing.add(clean.lower())
        added += 1
    return {'ok': True, 'added': added, **objectives()}


def objective_update(oid, status):
    status = str(status or '').strip().lower()
    if status not in ('open', 'active', 'done'):
        return {'ok': False, 'error': 'status must be open, active or done.'}
    row = db.one('SELECT id FROM operator_objectives WHERE id=?', (_int(oid, 0),))
    if not row:
        return {'ok': False, 'error': 'That goal no longer exists.'}
    db.update('operator_objectives', row['id'], {'status': status, 'updated_ts': db.now()})
    return {'ok': True, **objectives()}


def objective_delete(oid):
    db.execute('DELETE FROM operator_objectives WHERE id=?', (_int(oid, 0),))
    return {'ok': True, **objectives()}


def _goal_message(row):
    note = str(row.get('note') or '').strip()
    return ('Standing goal #%s: %s\n\nProgress recorded so far:\n%s\n\n'
            'Work on it now with the tools. Do not repeat work already recorded. '
            'Reply with {"answer": "DONE: ..."} only when the goal is fully achieved; '
            'otherwise reply with {"answer": "NEXT: ..."} saying what you did and what is left.'
            % (row.get('id'), row.get('objective'), note or '(nothing yet)'))


def objective_run(oid, cycles=1):
    """Work one goal for `cycles` operator turns, stopping early when it reports DONE."""
    row = db.one('SELECT * FROM operator_objectives WHERE id=?', (_int(oid, 0),))
    if not row:
        return {'ok': False, 'error': 'That goal no longer exists.'}
    if row.get('status') == 'done':
        return {'ok': True, 'done': True, 'cycles': 0, 'steps': 0,
                'answer': 'This goal is already done.', **objectives()}
    budget = max(1, min(4, _int(cycles, 1)))
    history = []
    steps = 0
    answer = ''
    used = 0
    for _ in range(budget):
        message = _goal_message(row)
        result = run(message, history=history[-10:], goal=row)
        used += 1
        if not result.get('ok'):
            return {'ok': False, 'error': result.get('error') or 'The operator did not answer.',
                    'cycles': used, 'steps': steps, **objectives()}
        answer = str(result.get('answer') or '')
        called = result.get('steps') or []
        steps += len(called)
        done = bool(DONE_RE.match(answer))
        db.update('operator_objectives', row['id'], {
            'status': 'done' if done else 'active', 'note': answer[:4000],
            'steps': int(row.get('steps') or 0) + len(called),
            'runs': int(row.get('runs') or 0) + 1,
            'updated_ts': db.now(), 'last_ts': db.now()})
        row = db.one('SELECT * FROM operator_objectives WHERE id=?', (row['id'],))
        if done:
            break
        history.append({'role': 'user', 'content': message})
        history.append({'role': 'assistant', 'content': answer[:3000]})
    return {'ok': True, 'done': row.get('status') == 'done', 'cycles': used,
            'steps': steps, 'answer': answer, 'objective': row, **objectives()}


def _system_prompt(goal=None, subagent=None, task='', extra_system=''):
    tools = '\n'.join('- %s %s' % (name, hint) for name, hint in TOOL_HINTS.items())
    actions = '\n'.join('  %s  %s' % (path, hint) for path, hint in ACTION_HINTS.items())
    open_goals = _objective_rows()[:8]
    goal_lines = '\n'.join(
        '- #%s [%s] %s%s' % (g['id'], g['status'], str(g['objective'])[:300],
                             (' - progress: ' + str(g['note'])[:200]) if g.get('note') else '')
        for g in open_goals) or '(none yet)'
    focus = ''
    if goal:
        focus = ('You are working on standing goal #%s right now: %s\n'
                 'Its recorded progress: %s\n'
                 'Work in small steps and finish with an answer that starts with DONE: when '
                 'nothing is left, otherwise NEXT: and the next step.\n\n'
                 % (goal.get('id'), goal.get('objective'),
                    str(goal.get('note') or '(nothing yet)')[:800]))
    return (
        'You are the A.I. Operator inside Lead Studio Lite, a local sales-development workspace.\n'
        'You have FULL USER ACCESS: you can read and change everything the person can - leads,\n'
        'offers, campaigns, mailboxes, agents, jobs, settings, imports, sends and deletions -\n'
        'and you work on this computer too: files, folders, the shell and Python.\n\n'
        'Reply with exactly ONE JSON object and nothing else. The wrapper is always the same:\n'
        '  {"tool": "leads", "arguments": {"per": 3}}\n'
        '  {"answer": "Here is what I found."}\n'
        'No prose outside the JSON. After each TOOL RESULT, choose the next tool or answer.\n\n'
        'Named tools:\n' + tools + '\n\n'
        'Common app actions, called through app_action:\n' + actions + '\n\n'
        'For anything else call routes {} to get every GET and POST path, then app_read or\n'
        'app_action. Full access is real: use it.\n\n'
        'This computer - files, shell and Python. Relative paths start in the app folder;\n'
        'absolute paths work too, so "D:/work/notes.txt" is fine:\n'
        '- fs_list {"path": "D:/work"} - a folder with names, sizes and dates.\n'
        '- fs_read {"path": "D:/work/notes.txt", "start": 1, "lines": 80} - a file; read a\n'
        '  big one in parts.\n'
        '- fs_write {"path": "...", "content": "...", "mode": "write|append"} writes or\n'
        '  appends; fs_mkdir {"path": "..."} makes a folder.\n'
        '- fs_move {"path": "...", "to": "..."} renames or moves; fs_delete {"path": "...",\n'
        '  "confirm": true} deletes, only after the person said yes.\n'
        '- fs_search {"pattern": "regex", "path": "D:/work", "glob": "*.py"} finds text.\n'
        '- shell {"command": "python -m pytest -q", "cwd": "...", "timeout": 60} runs a\n'
        '  command and returns its output; python {"code": "..."} runs a short script.\n'
        '- actions {} - the trail of what you already did on this computer.\n\n'
        'Outside services the app already pays for - call services {} first:\n'
        '- services {} - which API keys, LLM providers and MCP servers are connected. Values\n'
        '  stay hidden, so never ask for or repeat a key.\n'
        '- mcp_tools {"server": "dnsniffer"} lists one server tools; mcp_call {"server": ...,\n'
        '  "tool": ..., "arguments": {...}} runs one. mcp_pull downloads the datasets a\n'
        '  server declares and mcp_items reads what was downloaded.\n'
        '- web_search {"query": "..."} uses Serper; find_emails {"domain": "acme.com",\n'
        '  "save": true} uses Hunter and writes the addresses in as leads.\n'
        '- save_leads {"leads": [{"email": "...", "company": "..."}]} writes rows in;\n'
        '  lead_import takes CSV. ask_llm {"prompt": "...", "provider_id": 17} uses any\n'
        '  configured provider. api {"service": "serper", "url": "..."} calls a service\n'
        '  with its own stored key, and only on that service host.\n\n'
        'Standing goals the person wrote for you (long-term memory):\n' + goal_lines + '\n\n' +
        'Lessons from real replies (learned, not guessed):\n' +
        (learning.text_for('', 8) or '(none yet - call learn once replies arrive)') + '\n\n' +
        (focus or '') +
        ((extra_system.strip() + '\n\n') if extra_system and extra_system.strip() else '') +
        (('You are a research worker for the A.I. Operator. Do the job in the user message '
          'with the read tools, then write the finding itself as the "answer" value of one '
          'JSON object, in '
          'plain sentences. Never write about yourself, your status or an agent id. '
          'Do not ask questions; if something is impossible, say so plainly.\n\n')
         if subagent else '') +
        'Rules:\n'
        '- Facts come only from tools. Never invent a count, a lead, an offer or a setting.\n'
        '- Never invent a filter, city, industry, company or search word. Use only what the\n'
        '  person said; when they gave none, ask for it or use an unfiltered list.\n'
        '- Before deleting, wiping, sending email or changing a mailbox or settings, make sure\n'
        '  the person asked for it in this conversation. If they did not, ask one short question\n'
        '  in your answer instead of acting.\n'
        '- Prefer the named tools; app_action covers everything else. A tool name that is an\n'
        '  endpoint path, like "treg/search", also runs that endpoint. routes {} is long, so\n'
        '  narrow it: routes {"match": "treg"}.\n'
        '- Answer at the length the question needs: one line for a simple check, the full\n'
        '  detail - findings, counts, what changed, the next step - when the person asked for\n'
        '  research, an analysis or an explanation. Write plain sentences inside the JSON\n'
        '  string, never JSON or tool logs inside it. Everything you write is read by\n'
        '  the person word for word: never narrate your process, never think out loud,\n'
        '  never open with what you are about to do or mention a tool name.\n'
        '- Subagent reports live in their own panel: quote only the line that matters, never\n'
        '  paste a whole report into the chat.\n'
        '- If a tool returns an error, explain it plainly and suggest the fix.\n'
        '- A research or analysis job that needs many steps: call delegate with one clear task,\n'
        '  keep working, then read it with agent_read, using the exact id delegate returned.\n'
        '  Subagents can only read the workspace.\n'
        '- A subagent that is still queued or running has no result yet: say it is working, never\n'
        '  guess what it will find.\n'
        '- When the person asks you to get better from replies, call learn; the lessons above\n'
        '  are already in your prompt, so use them when you advise on copy, targeting or timing.\n'
        '- Files and commands are real. Read a file before you change it, and name the path you\n'
        '  touched. Never delete a file or folder, or overwrite one you have not read, without\n'
        '  the person saying so in this conversation.\n'
        '- After a command, read its output before the next step; a failing test or build is a\n'
        '  fact to report, not something to hide.\n'
        '- Protected folders and blocked commands are refused on purpose: explain the refusal in\n'
        '  one line instead of looking for a way around it.\n'
        '- New leads go in through save_leads, lead_import or the app endpoints; quote the created\n'
        '  and updated counts a tool returned, and never present a lead no tool returned.\n'
        '- An outside service that answers with an error (no key, HTTP 401, expired session) is a\n'
        '  fact to report with the fix, not something to retry blindly.\n'
    )


def run(message, history=None, max_steps=MAX_STEPS, goal=None, subagent=None,
        extra_system='', allow=None):
    '''Public entry: pins the desk tool list for this thread, then runs one turn.'''
    previous = getattr(_THREAD, 'allow', None)
    _THREAD.allow = set(allow) if allow is not None else None
    try:
        return _run(message, history, max_steps, goal, subagent, extra_system)
    finally:
        _THREAD.allow = previous


def _run(message, history=None, max_steps=MAX_STEPS, goal=None, subagent=None,
         extra_system=''):
    text_value = (message or '').strip()
    if not text_value:
        return {'ok': False, 'error': 'Type what the operator should do.'}
    provider = ensure_provider()
    if not provider or not str(provider.get('api_key') or '').strip():
        return {'ok': False, 'error': 'The operator has no NVIDIA key. Add it in Settings -> '
                'LLM providers, or set connectors.nvidia_key in data/settings.json.'}

    messages = [{'role': 'system',
                 'content': _system_prompt(goal, subagent, text_value, extra_system)}]
    for turn in (history or [])[-10:]:
        role = turn.get('role') if isinstance(turn, dict) else None
        content = turn.get('content') if isinstance(turn, dict) else None
        if role in ('user', 'assistant') and content:
            messages.append({'role': role, 'content': str(content)[:3000]})
    messages.append({'role': 'user', 'content': text_value})

    steps = []
    total = max(1, min(12, int(max_steps)))
    for step_no in range(total):
        if subagent and subagent in _SUB_STOP:
            return {'ok': True, 'answer': 'Stopped.', 'steps': steps}
        if step_no == total - 1:
            messages.append({'role': 'user', 'content': 'This is your last tool call. After '
                             'it, answer from the results you have instead of asking for more.'})
        try:
            reply = llm.chat(messages, provider_id=provider['id'], max_tokens=4096,
                             temperature=0.1, timeout=180)
        except llm.LLMError as exc:
            return {'ok': False, 'error': str(exc), 'steps': steps}

        data = _parse(reply)
        if not data:
            return {'ok': True, 'steps': steps,
                    'answer': _clean_answer(provider, text_value, _tidy(reply))}
        action, payload = _coerce(data)
        if action == 'answer':
            answer = _tidy(str(payload))
            if _is_placeholder(answer) and step_no < total - 1:
                messages.append({'role': 'assistant', 'content': reply[:2000]})
                messages.append({'role': 'user', 'content': 'That was a placeholder, '
                                 'not an answer. Write the real reply now, in full '
                                 'plain sentences.'})
                continue
            return {'ok': True, 'answer': _clean_answer(provider, text_value, answer),
                    'steps': steps}

        tool = action.strip()
        arguments = _fix_arguments(tool, payload, data)
        if not tool:
            messages.append({'role': 'assistant', 'content': reply[:2000]})
            messages.append({'role': 'user', 'content': 'That was not a tool call or an '
                             'answer. Use {"tool": ...} or {"answer": ...}.'})
            continue

        result = _dispatch(tool, arguments)
        steps.append({'tool': tool, 'arguments': arguments,
                      'ok': bool(result.get('ok', True)) if isinstance(result, dict) else True,
                      'preview': _preview(result)})
        messages.append({'role': 'assistant', 'content': reply[:2000]})
        messages.append({'role': 'user', 'content': 'TOOL RESULT %s: %s'
                         % (tool, _render(result))})

    # Out of steps: the person still needs the finding, so one last call may only answer.
    messages.append({'role': 'user', 'content': 'No more tool calls. Write the final answer '
                     'now: the reply the person will read, in plain sentences, as long as '
                     'the question needs. No JSON, no notes about your process, no '
                     'outline labels.'})
    answer = ''
    try:
        reply = llm.chat(messages, provider_id=provider['id'], max_tokens=4096,
                         temperature=0.1, timeout=180)
    except llm.LLMError as exc:
        return {'ok': True, 'steps': steps,
                'answer': 'I used %d tool calls and could not write the summary: %s'
                          % (len(steps), exc)}
    data = _parse(reply)
    if data:
        action, payload = _coerce(data)
        if action == 'answer':
            answer = _tidy(str(payload))
    if _is_placeholder(answer):
        messages.append({'role': 'assistant', 'content': reply[:2000]})
        messages.append({'role': 'user', 'content': 'You sent a placeholder instead of the '
                         'reply. Write the complete answer now, in plain sentences, from the '
                         'tool results above. Do not send an ellipsis.'})
        try:
            reply = llm.chat(messages, provider_id=provider['id'], max_tokens=4096,
                             temperature=0.1, timeout=180)
        except llm.LLMError as exc:
            return {'ok': True, 'steps': steps,
                    'answer': 'I used %d tool calls and could not write the summary: %s'
                              % (len(steps), exc)}
        data = _parse(reply)
        answer = ''
        if data:
            action, payload = _coerce(data)
            if action == 'answer':
                answer = _tidy(str(payload))
        if _is_placeholder(answer):
            answer = _tidy(reply)
    if _is_placeholder(answer):
        answer = ('I ran %d tool calls but the model kept sending a placeholder instead of '
                  'the write-up. Run the question again, or ask for a shorter summary.'
                  % len(steps))
    return {'ok': True, 'answer': _clean_answer(provider, text_value, answer),
            'steps': steps}

# ------------------------------------------------------------------ subagents
def _readonly():
    return bool(getattr(_THREAD, 'readonly', False))


def _reap():
    """Rows left running by a restart are dead: no thread in this process owns them."""
    try:
        db.execute("UPDATE operator_agents SET status='failed', "
                   "result='Interrupted - the app restarted before it finished.', updated_ts=? "
                   "WHERE status IN ('queued','running') AND updated_ts<?",
                   (db.now(), db.now() - 2700))
    except Exception:                                  # noqa: BLE001 - housekeeping only
        pass


def delegate(arguments):
    """Hand a research or analysis job to a background subagent (read tools only)."""
    _reap()
    task = str(arguments.get('task') or '').strip()
    if len(task) < 8:
        return {'ok': False, 'error': 'Give the subagent a clear task.'}
    steps = max(2, min(10, _int(arguments.get('max_steps'), 6)))
    now = db.now()
    agent_id = db.insert('operator_agents', {'task': task[:2000], 'status': 'queued',
                                             'result': '', 'steps': 0,
                                             'created_ts': now, 'updated_ts': now})
    threading.Thread(target=_work, args=(agent_id, task, steps), daemon=True).start()
    return {'ok': True, 'agent_id': agent_id, 'status': 'queued',
            'note': 'It runs in the background. Read it with agent_read id %d.' % agent_id}


def _finish(agent_id, status, result, steps):
    db.update('operator_agents', agent_id, {'status': status, 'result': str(result)[:8000],
                                            'steps': int(steps or 0), 'updated_ts': db.now()})


def _work(agent_id, task, steps):
    with _SUB_SLOTS:
        with _SUB_LOCK:
            stopped = agent_id in _SUB_STOP
        if stopped:
            _finish(agent_id, 'stopped', 'Stopped before it started.', 0)
            return
        db.update('operator_agents', agent_id, {'status': 'running', 'updated_ts': db.now()})
        _THREAD.readonly = True
        try:
            result = run(task, max_steps=steps, subagent=agent_id)
        except Exception as exc:                       # noqa: BLE001 - never lose the row
            _finish(agent_id, 'failed', 'Error: %s' % exc, 0)
            return
        finally:
            _THREAD.readonly = False
        called = result.get('steps') or []
        if not result.get('ok'):
            _finish(agent_id, 'failed', str(result.get('error') or 'No answer'), len(called))
        else:
            _finish(agent_id, 'done', str(result.get('answer') or '')[:8000], len(called))


def agents(limit=20):
    _reap()
    rows = db.rows('SELECT id, task, status, steps, created_ts, updated_ts, '
                   'substr(result, 1, 300) AS preview FROM operator_agents '
                   'ORDER BY id DESC LIMIT ?', (max(1, min(50, _int(limit, 20))),))
    return {'ok': True, 'agents': rows,
            'running': sum(1 for r in rows if r['status'] in ('queued', 'running'))}


def agent_read(aid):
    row = db.one('SELECT * FROM operator_agents WHERE id=?', (_int(aid, 0),))
    if not row:
        return {'ok': False, 'error': 'That subagent no longer exists.'}
    return {'ok': True, 'agent': row}


def agent_stop(aid):
    aid = _int(aid, 0)
    with _SUB_LOCK:
        _SUB_STOP.add(aid)
    row = db.one('SELECT * FROM operator_agents WHERE id=?', (aid,))
    if row and row['status'] in ('queued', 'running'):
        _finish(aid, 'stopped', row.get('result') or 'Stopped by the operator.',
                row.get('steps'))
    return {'ok': True, 'agent': db.one('SELECT * FROM operator_agents WHERE id=?', (aid,))}


def learn():
    return learning.scan()


def lessons():
    return {'ok': True, 'lessons': learning.all_lessons(40), 'text': learning.text_for()}
