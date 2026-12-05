'''Files and commands for the A.I. Operator.

The operator works on this computer, not only inside the database: it lists and reads
files, writes and edits them, searches a tree, and runs a command or a short Python
script. Every call is logged in operator_actions, so there is a trail of what was done.

The app folder is the default working directory. Absolute paths are allowed, because
the person asked for the whole computer, but the roots that would break the machine
(a drive root, Windows, Program Files, the user profile root) are refused for writes
and deletes, and a short list of catastrophic commands is never run.
'''
import fnmatch
import os
import re
import secrets
import shutil
import subprocess
import sys
import tempfile
import time

from . import config, db

ROOT = config.APP_DIR
MAX_READ = 400_000
MAX_OUTPUT = 8000
MAX_SCAN_FILES = 4000
SKIP_DIRS = {'.git', '.godot', '__pycache__', 'node_modules', '.venv', 'venv', 'dist',
             'build', '.idea', '.vscode'}
BLOCKED = (
    'format ', 'diskpart', 'bcdedit', 'vssadmin delete', 'cipher /w', 'shutdown',
    'rm -rf /', 'mkfs', 'dd if=', 'reg delete hklm', 'takeown /f c:\\',
    'icacls c:\\ /reset', ':(){', 'del /s /q c:\\', 'rd /s /q c:\\', 'rmdir /s /q c:\\',
)


def _log(kind, detail, result=''):
    try:
        db.insert('operator_actions', {'kind': kind, 'detail': str(detail)[:2000],
                                       'result': str(result)[:2000], 'created_ts': db.now()})
    except Exception:                                  # noqa: BLE001 - the trail is optional
        pass


def _path(value, must_exist=False):
    text = str(value or '').strip().strip('"').strip("'")
    if not text:
        return None
    text = os.path.expandvars(os.path.expanduser(text))
    if not os.path.isabs(text):
        text = os.path.join(ROOT, text)
    text = os.path.abspath(text)
    if must_exist and not os.path.exists(text):
        return None
    return text


def _protected(path):
    p = os.path.abspath(path).lower().rstrip('\\')
    if re.fullmatch(r'[a-z]:', p) or not p:
        return True
    drive = os.environ.get('SystemDrive', 'C:')
    for name in ('windows', 'program files', 'program files (x86)', 'programdata'):
        root = os.path.join(drive + os.sep, name).lower().rstrip('\\')
        if p == root or p.startswith(root + os.sep):
            return True
    home = os.path.abspath(os.path.expanduser('~')).lower().rstrip('\\')
    return p == home


def list_dir(path='', limit=300):
    target = _path(path or ROOT, must_exist=True)
    if not target or not os.path.isdir(target):
        return {'ok': False, 'error': 'No such folder: %s' % (path or ROOT)}
    items = []
    try:
        with os.scandir(target) as entries:
            for entry in entries:
                try:
                    stat = entry.stat()
                    items.append({'name': entry.name, 'dir': entry.is_dir(),
                                  'size': 0 if entry.is_dir() else stat.st_size,
                                  'ts': int(stat.st_mtime)})
                except OSError:
                    continue
    except OSError as exc:
        return {'ok': False, 'error': str(exc)}
    items.sort(key=lambda item: (not item['dir'], item['name'].lower()))
    _log('list', target, '%d items' % len(items))
    return {'ok': True, 'path': target, 'count': len(items),
            'items': items[:max(1, min(1000, int(limit or 300)))]}


def read_file(path, max_bytes=MAX_READ, start=1, lines=0):
    if not str(path or '').strip():
        return {'ok': False, 'error': 'Give a file path, for example D:/work/notes.txt.'}
    target = _path(path, must_exist=True)
    if not target or not os.path.isfile(target):
        return {'ok': False, 'error': 'No such file: %s' % path}
    size = os.path.getsize(target)
    if size > 20_000_000:
        return {'ok': False, 'error': 'Too large (%d bytes). Use shell with head or a script.'
                                      % size}
    with open(target, 'rb') as handle:
        raw = handle.read(max(1, min(2_000_000, int(max_bytes or MAX_READ))))
    if b'\x00' in raw[:2000]:
        return {'ok': False, 'error': 'Binary file - read it with a script if you need it.'}
    text = raw.decode('utf-8', errors='replace')
    if lines or start > 1:
        rows = text.splitlines()
        first = max(1, int(start or 1)) - 1
        take = int(lines or 0)
        text = '\n'.join(rows[first:(first + take) if take else None])
    _log('read', target, '%d bytes' % len(raw))
    return {'ok': True, 'path': target, 'bytes': size, 'text': text,
            'truncated': size > len(raw)}


def write_file(path, content, mode='write'):
    target = _path(path)
    if not target:
        return {'ok': False, 'error': 'Give a file path.'}
    if _protected(target):
        return {'ok': False, 'error': 'Refused: that is a system folder.'}
    data = str(content if content is not None else '')
    mode = 'append' if str(mode or '').lower().startswith('a') else 'write'
    if not data and mode == 'write':
        return {'ok': False, 'error': 'Empty content - pass the full text to write.'}
    os.makedirs(os.path.dirname(target) or ROOT, exist_ok=True)
    existed = os.path.exists(target)
    with open(target, 'a' if mode == 'append' else 'w', encoding='utf-8', newline='') as handle:
        handle.write(data)
    _log('write', target, '%s %d chars' % (mode, len(data)))
    return {'ok': True, 'path': target, 'chars': len(data), 'created': not existed}


def make_dir(path):
    target = _path(path)
    if not target:
        return {'ok': False, 'error': 'Give a folder path.'}
    os.makedirs(target, exist_ok=True)
    _log('mkdir', target)
    return {'ok': True, 'path': target}


def move_path(src, dst):
    source = _path(src, must_exist=True)
    target = _path(dst)
    if not source:
        return {'ok': False, 'error': 'No such file: %s' % src}
    if not target:
        return {'ok': False, 'error': 'Give the new path.'}
    if _protected(target):
        return {'ok': False, 'error': 'Refused: that is a system folder.'}
    os.makedirs(os.path.dirname(target) or ROOT, exist_ok=True)
    shutil.move(source, target)
    _log('move', '%s -> %s' % (source, target))
    return {'ok': True, 'from': source, 'to': target}


def delete_path(path, confirm=False):
    target = _path(path, must_exist=True)
    if not target:
        return {'ok': False, 'error': 'No such file or folder: %s' % path}
    if not confirm:
        return {'ok': False, 'error': 'Deleting needs confirm: true. Ask the person first.'}
    if _protected(target) or os.path.abspath(target).lower() == os.path.abspath(ROOT).lower():
        return {'ok': False, 'error': 'Refused: that is the app folder or a system folder.'}
    if os.path.isdir(target):
        shutil.rmtree(target)
    else:
        os.remove(target)
    _log('delete', target)
    return {'ok': True, 'path': target}


def search(pattern, path='', glob='*', limit=100):
    needle = str(pattern or '').strip()
    if len(needle) < 2:
        return {'ok': False, 'error': 'Give at least two characters to search for.'}
    try:
        rx = re.compile(needle, re.I)
    except re.error as exc:
        return {'ok': False, 'error': 'Bad pattern: %s' % exc}
    root = _path(path or ROOT, must_exist=True)
    if not root or not os.path.isdir(root):
        return {'ok': False, 'error': 'No such folder: %s' % (path or ROOT)}
    hits, scanned = [], 0
    for base, dirs, names in os.walk(root):
        dirs[:] = [d for d in dirs if d not in SKIP_DIRS]
        for name in names:
            if not fnmatch.fnmatch(name, glob or '*'):
                continue
            full = os.path.join(base, name)
            scanned += 1
            if scanned > MAX_SCAN_FILES or len(hits) >= int(limit or 100):
                break
            try:
                if os.path.getsize(full) > 1_500_000:
                    continue
                with open(full, 'rb') as handle:
                    raw = handle.read()
            except OSError:
                continue
            if b'\x00' in raw[:1000]:
                continue
            for number, line in enumerate(raw.decode('utf-8', errors='replace').splitlines(), 1):
                if rx.search(line):
                    hits.append({'path': full, 'line': number, 'text': line.strip()[:200]})
                    if len(hits) >= int(limit or 100):
                        break
        if scanned > MAX_SCAN_FILES or len(hits) >= int(limit or 100):
            break
    _log('search', needle, '%d hits in %d files' % (len(hits), scanned))
    return {'ok': True, 'pattern': needle, 'root': root, 'scanned': scanned, 'hits': hits}


def run_shell(command, cwd='', timeout=60):
    cmd = str(command or '').strip()
    if not cmd:
        return {'ok': False, 'error': 'Give a command.'}
    low = ' '.join(cmd.lower().split())
    for bad in BLOCKED:
        if bad in low:
            return {'ok': False, 'error': 'Refused: %r is too destructive to run unattended.'
                                          % bad.strip()}
    work = _path(cwd or ROOT, must_exist=True) or ROOT
    limit = max(5, min(300, int(timeout or 60)))
    started = time.time()
    try:
        proc = subprocess.run(cmd, shell=True, cwd=work, capture_output=True, text=True,
                              errors='replace', timeout=limit)
    except subprocess.TimeoutExpired:
        _log('shell', cmd, 'timeout after %ds' % limit)
        return {'ok': False, 'error': 'Timed out after %ds. Use a shorter command.' % limit}
    except OSError as exc:
        return {'ok': False, 'error': str(exc)}
    out = ((proc.stdout or '') + (proc.stderr or '')).strip()
    _log('shell', cmd, 'exit %s' % proc.returncode)
    return {'ok': proc.returncode == 0, 'exit': proc.returncode, 'cwd': work,
            'seconds': round(time.time() - started, 1),
            'output': out[-MAX_OUTPUT:] or '(no output)'}


def run_python(code, timeout=120):
    source = str(code or '')
    if not source.strip():
        return {'ok': False, 'error': 'Give the script.'}
    path = os.path.join(tempfile.gettempdir(), 'op_%s.py' % secrets.token_hex(4))
    try:
        with open(path, 'w', encoding='utf-8') as handle:
            handle.write(source)
        proc = subprocess.run([sys.executable, path], cwd=ROOT, capture_output=True,
                              text=True, errors='replace',
                              timeout=max(5, min(600, int(timeout or 120))))
    except subprocess.TimeoutExpired:
        _log('python', source[:200], 'timeout')
        return {'ok': False, 'error': 'Timed out.'}
    except OSError as exc:
        return {'ok': False, 'error': str(exc)}
    finally:
        try:
            os.remove(path)
        except OSError:
            pass
    out = ((proc.stdout or '') + (proc.stderr or '')).strip()
    _log('python', source[:200], 'exit %s' % proc.returncode)
    return {'ok': proc.returncode == 0, 'exit': proc.returncode,
            'output': out[-MAX_OUTPUT:] or '(no output)'}


def recent(limit=30):
    return db.rows('SELECT * FROM operator_actions ORDER BY id DESC LIMIT ?',
                   (max(1, min(200, int(limit or 30))),))