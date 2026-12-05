'''Website logins the A.I. Operator can use.

Passwords are encrypted with Windows DPAPI, which ties the ciphertext to this Windows
account on this computer: copying data/logins.json elsewhere gives nothing. The file
is separate from settings.json, the page never receives a password except an explicit
reveal of one entry, and every use is written to operator_actions.
'''
import base64
import ctypes
import ctypes.wintypes as wt
import json
import os
import threading
import time
import urllib.parse

from . import config, db

PATH = os.path.join(config.DATA_DIR, "logins.json")
LOCK = threading.RLock()
FIELDS = ('id', 'site', 'url', 'username', 'notes', 'created_ts', 'last_used_ts',
          'last_ok', 'last_note', 'has_password')


class _Blob(ctypes.Structure):
    _fields_ = [('cbData', wt.DWORD), ('pbData', ctypes.POINTER(ctypes.c_char))]


def _blob(raw):
    buffer = ctypes.create_string_buffer(raw, len(raw))
    return _Blob(len(raw), ctypes.cast(buffer, ctypes.POINTER(ctypes.c_char)))


def _protect(text):
    if not hasattr(ctypes, 'windll'):
        raise RuntimeError('Password encryption needs Windows DPAPI.')
    data = str(text).encode('utf-8')
    out = _Blob()
    ok = ctypes.windll.crypt32.CryptProtectData(
        ctypes.byref(_blob(data)), 'Lead Studio login', None, None, None, 0, ctypes.byref(out))
    if not ok:
        raise RuntimeError('Windows refused to encrypt the password (error %s).'
                           % ctypes.GetLastError())
    try:
        return base64.b64encode(ctypes.string_at(out.pbData, out.cbData)).decode('ascii')
    finally:
        ctypes.windll.kernel32.LocalFree(out.pbData)


def _unprotect(token):
    if not hasattr(ctypes, 'windll'):
        raise RuntimeError('Password decryption needs Windows DPAPI.')
    raw = base64.b64decode(token or '')
    out = _Blob()
    ok = ctypes.windll.crypt32.CryptUnprotectData(
        ctypes.byref(_blob(raw)), None, None, None, None, 0, ctypes.byref(out))
    if not ok:
        raise RuntimeError('This password cannot be decrypted on this Windows account '
                           '(error %s).' % ctypes.GetLastError())
    try:
        return ctypes.string_at(out.pbData, out.cbData).decode('utf-8')
    finally:
        ctypes.windll.kernel32.LocalFree(out.pbData)


def _log(detail, result=''):
    try:
        db.insert('operator_actions', {'kind': 'login', 'detail': str(detail)[:2000],
                                       'result': str(result)[:2000], 'created_ts': db.now()})
    except Exception:                                  # noqa: BLE001 - the trail is optional
        pass


def domain(value):
    '''acme.com from https://www.acme.com/login - the key a login is found by.'''
    text = str(value or '').strip().lower()
    if not text:
        return ''
    if '@' in text and '/' not in text:
        text = text.split('@')[-1]
    if '//' in text:
        text = urllib.parse.urlsplit(text).netloc
    else:
        text = text.split('/')[0]
    text = text.split(':')[0].strip('.')
    if text.startswith('www.'):
        text = text[4:]
    return text


def _load():
    try:
        with open(PATH, encoding='utf-8') as handle:
            data = json.load(handle)
    except (FileNotFoundError, ValueError):
        return {'logins': []}
    if not isinstance(data, dict):
        return {'logins': []}
    rows = data.get('logins')
    data['logins'] = rows if isinstance(rows, list) else []
    return data


def _write(data):
    os.makedirs(os.path.dirname(PATH), exist_ok=True)
    tmp = PATH + '.tmp'
    with open(tmp, 'w', encoding='utf-8') as handle:
        json.dump(data, handle, indent=1)
    os.replace(tmp, PATH)


def _public(row):
    return {'id': row.get('id'), 'site': row.get('site', ''),
            'url': row.get('url', ''), 'username': row.get('username', ''),
            'notes': row.get('notes', ''),
            'created_ts': row.get('created_ts') or 0,
            'last_used_ts': row.get('last_used_ts') or 0,
            'last_ok': bool(row.get('last_ok')),
            'last_note': row.get('last_note', ''),
            'has_password': bool(row.get('password'))}


def list_all():
    with LOCK:
        rows = [_public(row) for row in _load()['logins']]
    rows.sort(key=lambda r: (r['site'] or '').lower())
    return rows


def save(payload):
    '''Create or update one login. A blank password keeps the stored one.'''
    payload = payload if isinstance(payload, dict) else {}
    site = domain(payload.get('site') or payload.get('url'))
    if not site:
        return {'ok': False, 'error': 'A site or login URL is required.'}
    url = str(payload.get('url') or '').strip() or ('https://' + site)
    username = str(payload.get('username') or '').strip()
    password = payload.get('password')
    notes = str(payload.get('notes') or '').strip()
    try:
        row_id = int(payload.get('id') or 0)
    except (TypeError, ValueError):
        row_id = 0
    with LOCK:
        data = _load()
        rows = data['logins']
        existing = next((r for r in rows if int(r.get('id') or 0) == row_id), None) if row_id else None
        if row_id and existing is None:
            return {'ok': False, 'error': 'No login with id %s.' % row_id}
        if existing is None:
            existing = {'id': (max([int(r.get('id') or 0) for r in rows]) + 1) if rows else 1,
                        'created_ts': int(time.time())}
            rows.append(existing)
        existing['site'] = site
        existing['url'] = url
        existing['username'] = username
        existing['notes'] = notes
        if password not in (None, ''):
            existing['password'] = _protect(password)
        elif 'password' not in existing:
            return {'ok': False, 'error': 'A password is required for a new login.'}
        _write(data)
        out = _public(existing)
    _log('login saved for ' + site, 'user ' + username)
    return {'ok': True, 'login': out}


def delete(row_id):
    try:
        row_id = int(row_id or 0)
    except (TypeError, ValueError):
        return {'ok': False, 'error': 'No login id.'}
    with LOCK:
        data = _load()
        keep = [r for r in data['logins'] if int(r.get('id') or 0) != row_id]
        if len(keep) == len(data['logins']):
            return {'ok': False, 'error': 'No login with id %s.' % row_id}
        data['logins'] = keep
        _write(data)
    _log('login deleted', 'id %s' % row_id)
    return {'ok': True, 'deleted': row_id}


def credentials(site=None, row_id=None):
    '''The decrypted login for one site (or id). Never logged, never returned to the page.'''
    with LOCK:
        rows = _load()['logins']
        row = None
        if row_id:
            row = next((r for r in rows if int(r.get('id') or 0) == int(row_id)), None)
        if row is None and site:
            wanted = domain(site)
            row = next((r for r in rows if r.get('site') == wanted), None)
            if row is None and wanted:
                row = next((r for r in rows if wanted in (r.get('site') or '')
                            or (r.get('site') or '') in wanted), None)
        if row is None:
            return None
        try:
            password = _unprotect(row.get('password'))
        except Exception as exc:                       # noqa: BLE001
            return {'id': row.get('id'), 'site': row.get('site'), 'url': row.get('url'),
                    'username': row.get('username'), 'password': '', 'error': str(exc)}
    return {'id': row.get('id'), 'site': row.get('site'), 'url': row.get('url') or
            ('https://' + (row.get('site') or '')), 'username': row.get('username') or '',
            'password': password}


def reveal(row_id):
    found = credentials(row_id=row_id)
    if not found:
        return {'ok': False, 'error': 'No login with that id.'}
    if found.get('error'):
        return {'ok': False, 'error': found['error']}
    _log('password revealed for ' + str(found.get('site')), 'by request')
    return {'ok': True, 'site': found.get('site'), 'username': found.get('username'),
            'password': found.get('password')}


def mark(row_id, ok, note=''):
    try:
        row_id = int(row_id or 0)
    except (TypeError, ValueError):
        return
    with LOCK:
        data = _load()
        for row in data['logins']:
            if int(row.get('id') or 0) == row_id:
                row['last_used_ts'] = int(time.time())
                row['last_ok'] = bool(ok)
                row['last_note'] = str(note or '')[:400]
                _write(data)
                return


def run_login(payload):
    """Sign in with a saved login (or the details given) and remember the outcome."""
    from . import webbrowse
    payload = payload if isinstance(payload, dict) else {}
    row_id = payload.get("id")
    found = None
    if row_id:
        found = credentials(row_id=row_id)
    elif payload.get("site") or payload.get("url"):
        found = credentials(site=payload.get("site") or payload.get("url"))
    if found is None and payload.get("username"):
        found = {"id": 0, "site": domain(payload.get("url")), "url": payload.get("url") or "",
                 "username": payload.get("username"), "password": payload.get("password") or ""}
    if not found:
        return {"ok": False, "error": "No saved login for that site. Add one in Settings > "
                                      "Website logins, or give a username and password."}
    if found.get("error"):
        return {"ok": False, "error": found["error"]}
    result = webbrowse.login(payload.get("url") or found.get("url"), found.get("username"),
                             found.get("password"))
    if found.get("id") and isinstance(result, dict):
        mark(found["id"], result.get("logged_in"), result.get("note"))
    return result
