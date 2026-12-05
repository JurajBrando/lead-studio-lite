'''A real browser for the A.I. Operator and the Overview > Browser tab.

Playwright's sync API is bound to the thread that started it, so one Chromium lives in
a worker thread and every call posts a job to that thread and waits for the answer:

    open_url("https://example.com")  -> url, title, text, elements, screenshot
    act("click", index=3)            -> the same state after the action
    close()

Each navigation, click and form submission leaves one audit row in operator_actions,
so the trail of what the agent did stays readable beside its other work.
'''
import base64
import os
import threading
import time

from . import config, db

VIEWPORT = {'width': 1440, 'height': 1000}
UA = ('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 '
      '(KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36')
TEXT_CHARS = 7000
MAX_ELEMENTS = 90
CMD_TIMEOUT = 100
PAGE_TIMEOUT = 25000
# Cookies and sessions live here, so a site stays signed in between runs.
PROFILE_DIR = os.path.join(config.DATA_DIR, 'browser-profile')
# The bundled Chromium cannot start a renderer on some locked-down Windows setups;
# the installed Chrome and Edge always can, so they come first.
LAUNCH_ORDER = ['chrome', 'msedge']

SNAP_JS = r'''
({next, limit}) => {
  const ids = window.__leadStudioControlIds ||= new WeakMap();
  const selector = 'a[href],button,input,textarea,select,summary,[onclick],[contenteditable="true"],[role="button"],[role="link"],[role="tab"],[role="checkbox"],[role="option"],[role="combobox"],[role="menuitem"],[role="switch"]';
  const controls = [];
  function visit(root) {
    for (const el of root.querySelectorAll('*')) {
      if (el.shadowRoot) visit(el.shadowRoot);
      if (!el.matches(selector) || el.disabled) continue;
      const r = el.getBoundingClientRect();
      if (!r.width || !r.height || getComputedStyle(el).visibility === 'hidden') continue;
      controls.push({el, onscreen: r.bottom > 0 && r.top < innerHeight});
    }
  }
  visit(document);
  controls.sort((a,b) => Number(b.onscreen) - Number(a.onscreen));
  return controls.slice(0,limit).map(({el}) => {
    if (!ids.has(el)) ids.set(el,next++);
    const i = ids.get(el);
    el.setAttribute('data-ls-idx',String(i));
    const tag = el.localName;
    let label = el.getAttribute('aria-label') || Array.from(el.labels || [], l => l.innerText).join(' ') || el.innerText || el.placeholder || el.title || el.name || el.id || tag;
    if (tag === 'select') label += ' (' + Array.from(el.options, o => o.label).join(' | ') + ')';
    const action = tag === 'select' ? 'select' : el.isContentEditable || tag === 'textarea' || (tag === 'input' && !['checkbox','radio','button','submit','file','image','reset','range','color'].includes(el.type)) ? 'type' : 'click';
    return {i, tag, action, label: label.trim().slice(0,110), href:(el.getAttribute('href') || '').slice(0,140)};
  });
}
'''


def _log(kind, detail, result=''):
    try:
        db.insert('operator_actions', {'kind': kind, 'detail': str(detail)[:2000],
                                       'result': str(result)[:2000], 'created_ts': db.now()})
    except Exception:                                  # noqa: BLE001 - the trail is optional
        pass


def _url(value):
    url = str(value or '').strip()
    if not url:
        return ''
    if not url.lower().startswith(('http://', 'https://', 'file://')):
        if ' ' not in url and '.' in url.split('/')[0]:
            url = 'https://' + url
        else:
            url = 'https://duckduckgo.com/?q=' + url.replace(' ', '+')
    return url


class _Session(threading.Thread):
    daemon = True

    def __init__(self):
        threading.Thread.__init__(self, name='ls-browser')
        self.jobs = __import__('queue').Queue()
        self.headed = False
        self.pw = None
        self.browser = None
        self.context = None
        self.page = None
        self.alive = False

    # ---- worker loop -------------------------------------------------------
    def run(self):
        try:
            from playwright.sync_api import sync_playwright
        except Exception as exc:                       # noqa: BLE001
            self.pw = None
            self.jobs.put(('__fail__', {'error': 'Playwright is not installed: %s' % exc}, None, None))
        else:
            try:
                self.pw = sync_playwright().start()
            except Exception as exc:                   # noqa: BLE001
                self.pw = None
                self.jobs.put(('__fail__', {'error': 'Playwright did not start: %s' % exc}, None, None))
        while True:
            op, kw, ev, box = self.jobs.get()
            if op == 'stop':
                break
            if op == '__fail__':
                self.failure = kw.get('error')
                break
            try:
                box['out'] = getattr(self, '_' + op)(**kw)
            except Exception as exc:                   # noqa: BLE001 - report, never kill the app
                box['err'] = '%s: %s' % (type(exc).__name__, exc)
            finally:
                ev.set()
        self._shutdown()

    def _shutdown(self):
        try:
            if self.context:
                self.context.close()
        except Exception:                              # noqa: BLE001
            pass
        try:
            if self.browser:
                self.browser.close()
        except Exception:                              # noqa: BLE001
            pass
        self.alive = False
        try:
            if self.pw:
                self.pw.stop()
        except Exception:                              # noqa: BLE001
            pass
        self.pw = None                                 # a stopped Playwright cannot be reused
        self.browser = None
        self.context = None
        self.page = None

    # ---- browser lifecycle -------------------------------------------------
    def _ensure(self, headed=None):
        if headed is not None and bool(headed) != self.headed and self.alive:
            self._shutdown()
        if self.alive:
            try:
                page = self._current()
                if page is not None and not page.is_closed():
                    return page
            except Exception:                          # noqa: BLE001 - relaunch below
                pass
            self._shutdown()
        if not self.pw:
            try:
                from playwright.sync_api import sync_playwright
                self.pw = sync_playwright().start()   # close() stopped it; start it again
            except Exception as exc:                   # noqa: BLE001
                raise RuntimeError('Playwright did not start: %s' % exc)
        self.headed = bool(headed) if headed is not None else self.headed
        args = ['--disable-blink-features=AutomationControlled', '--no-first-run',
                '--no-default-browser-check', '--disable-notifications']
        last = None
        for channel in LAUNCH_ORDER:
            try:
                os.makedirs(PROFILE_DIR, exist_ok=True)
                self.context = self.pw.chromium.launch_persistent_context(
                    PROFILE_DIR, headless=not self.headed, channel=channel, args=args,
                    viewport=VIEWPORT, user_agent=UA, locale='en-US',
                    ignore_https_errors=True)
                self.context.set_default_timeout(PAGE_TIMEOUT)
                self.browser = getattr(self.context, 'browser', None)
                self.page = self.context.pages[0] if self.context.pages else self.context.new_page()
                self.channel = channel
                self.alive = True
                break
            except Exception as exc:                   # noqa: BLE001 - try the next browser
                last = exc
                self.context = None
                self.alive = False
        if not self.alive:
            raise RuntimeError('No browser could start (%s). Install Chrome or Edge.'
                               % (last or 'none found'))
        return self.page

    def _current(self):
        pages = [p for p in (self.context.pages if self.context else []) if not p.is_closed()]
        if pages:
            self.page = pages[-1]
        elif self.context:
            self.page = self.context.new_page()
        return self.page

    # ---- snapshots ---------------------------------------------------------
    def _snap(self, shot=True):
        page = self._current()
        text = ''
        try:
            text = page.evaluate("() => document.body ? document.body.innerText : ''") or ''
        except Exception:                              # noqa: BLE001
            text = ''
        els = []
        self.targets = {}
        for frame in page.frames:
            try:
                rows = frame.evaluate(SNAP_JS, {'next': getattr(self, 'next_index', 0), 'limit': MAX_ELEMENTS})
            except Exception:
                continue  # A frame can detach during navigation.
            for row in rows:
                self.targets[row['i']] = frame
                self.next_index = max(getattr(self, 'next_index', 0), row['i'] + 1)
            els.extend(rows)
        out = {'ok': True, 'url': page.url, 'headed': self.headed, 'elements': els,
               'text': text[:TEXT_CHARS], 'text_len': len(text),
               'tabs': len(self.context.pages) if self.context else 1}
        try:
            out['title'] = page.title()
        except Exception:                              # noqa: BLE001
            out['title'] = ''
        if shot:
            try:
                raw = page.screenshot(type='jpeg', quality=55)
                out['shot'] = 'data:image/jpeg;base64,' + base64.b64encode(raw).decode('ascii')
            except Exception as exc:                   # noqa: BLE001
                out['shot_error'] = str(exc)
        return out

    def _settle(self, ms=900):
        try:
            self._current().wait_for_timeout(ms)
        except Exception:                              # noqa: BLE001
            pass

    # ---- operations --------------------------------------------------------
    def _state(self, shot=True):
        if not self.browser:
            return {'ok': True, 'idle': True, 'url': '', 'title': '', 'text': '',
                    'elements': [], 'headed': self.headed}
        return self._snap(shot)

    def _open(self, url='', headed=None):
        page = self._ensure(headed)
        target = _url(url)
        if not target:
            raise ValueError('No URL given.')
        page.goto(target, wait_until='domcontentloaded', timeout=45000)
        self._settle(1100)
        state = self._snap()
        _log('browser', 'open ' + state.get('url', target), state.get('title', ''))
        return state

    def _act(self, action='read', index=None, text=None, value=None, submit=False,
             key='Enter', dy=700, ms=900, url='', js='', headed=None, x=None, y=None):
        page = self._ensure(headed)
        action = (action or 'read').strip().lower()
        if action in ('read', 'state', 'snapshot'):
            return self._snap()
        if action in ('open', 'goto', 'visit'):
            return self._open(url or text or '', headed)
        if action == 'back':
            page.go_back(timeout=PAGE_TIMEOUT)
            self._settle()
            return self._snap()
        if action == 'forward':
            page.go_forward(timeout=PAGE_TIMEOUT)
            self._settle()
            return self._snap()
        if action in ('reload', 'refresh'):
            page.reload(timeout=PAGE_TIMEOUT)
            self._settle()
            return self._snap()
        if action in ('mouse', 'mclick', 'tap'):
            if x is None or y is None:
                raise ValueError('Give x and y for a click on the page.')
            page.mouse.click(float(x), float(y))
            self._settle(900)
            state = self._snap()
            _log('browser', 'click %s,%s on %s' % (int(float(x)), int(float(y)), state.get('url', '')))
            return state
        if action in ('keys', 'keyboard', 'type_here'):
            if text:
                page.keyboard.type(str(text))
            if key:
                page.keyboard.press(str(key))
            return {'ok': True, 'url': page.url, 'typed': bool(text), 'key': key or ''}
        if action == 'scroll':
            page.mouse.wheel(0, int(dy or 700))
            self._settle(500)
            return self._snap()
        if action in ('wait', 'sleep'):
            self._settle(int(ms or 1500))
            return self._snap()
        if action == 'links':
            links = page.evaluate(
                "() => Array.from(document.querySelectorAll('a[href]'))"
                ".map(a => (a.innerText || '').trim().slice(0, 80) + ' -> ' + a.href).slice(0, 120)")
            return {'ok': True, 'url': page.url, 'links': links}
        if action == 'js':
            result = page.evaluate(js or '1')
            return {'ok': True, 'url': page.url, 'result': result}
        if action == 'close':
            self._shutdown()
            return {'ok': True, 'idle': True, 'url': '', 'title': '', 'text': '',
                    'elements': [], 'headed': self.headed}
        target = page
        selector = None
        if index is not None and str(index) != '':
            target = getattr(self, 'targets', {}).get(int(index))
            if target is None or target.page != page or target.is_detached():
                raise ValueError('Control expired. Read the page and choose a current index.')
            selector = '[data-ls-idx="%s"]' % int(index)
        elif text:
            selector = 'text=%s' % text
        if action == 'click':
            if not selector:
                raise ValueError('Give the element index from the page list, or its text.')
            target.click(selector, timeout=15000)
            self._settle()
            state = self._snap()
            _log('browser', 'click %s on %s' % (text or ('#' + str(index)), state.get('url', '')))
            return state
        if action in ('type', 'fill', 'input'):
            if not selector:
                raise ValueError('Give the element index from the page list, or its text.')
            payload = value
            if payload is None and index is not None and text is not None:
                payload = text                      # small models often put the text in "text"
            target.fill(selector, '' if payload is None else str(payload), timeout=15000)
            if submit:
                target.press(selector, key or 'Enter')
                self._settle(1500)
                _log('browser', 'submit %s on %s' % (text or ('#' + str(index)), page.url))
            else:
                self._settle(300)
            return self._snap()
        if action == 'submit':
            if selector:
                target.press(selector, key or 'Enter')
            else:
                page.keyboard.press(key or 'Enter')
            self._settle(1600)
            _log('browser', 'submit on %s' % page.url)
            return self._snap()
        if action in ('press', 'key'):
            target.press(selector or 'body', key or 'Enter')
            self._settle()
            return self._snap()
        if action in ('select', 'choose'):
            if not selector:
                raise ValueError('Give the element index of the select.')
            target.select_option(selector, label=str(value)) if value else None
            self._settle(400)
            return self._snap()
        raise ValueError('Unknown browser action: %s' % action)

    # ---- logging in --------------------------------------------------------
    def _login(self, url='', username='', password='', user_selector='', pass_selector=''):
        page = self._ensure()
        if url:
            page.goto(_url(url), wait_until='domcontentloaded', timeout=45000)
            self._settle(1000)
        found = page.evaluate(LOGIN_JS) or {}
        if not found.get('ok') and not pass_selector:
            raise RuntimeError('No password field on %s.' % page.url)
        pwd_sel = pass_selector or '[data-ls-pw="1"]'
        usr_sel = user_selector or '[data-ls-user="1"]'
        if not user_selector and not found.get('user'):
            raise RuntimeError('No email or username field beside the password on %s.' % page.url)
        page.fill(usr_sel, str(username or ''))
        page.fill(pwd_sel, str(password or ''))
        submitted = False
        try:
            page.press(pwd_sel, 'Enter')
            submitted = True
        except Exception:                              # noqa: BLE001 - try the button instead
            submitted = False
        if not submitted:
            for sel in ('button[type="submit"]', 'input[type="submit"]',
                        'button:has-text("Sign in")', 'button:has-text("Log in")',
                        'button:has-text("Login")', 'button:has-text("Continue")'):
                try:
                    if page.is_visible(sel, timeout=700):
                        page.click(sel, timeout=3000)
                        submitted = True
                        break
                except Exception:                      # noqa: BLE001 - next candidate
                    continue
        self._settle(2500)
        try:
            page.wait_for_load_state('domcontentloaded', timeout=8000)
        except Exception:                              # noqa: BLE001 - the page may not navigate
            pass
        self._settle(1200)
        check = page.evaluate(CHECK_JS) or {}
        signed_in = not check.get('password') and not check.get('otp')
        if signed_in:
            note = 'signed in'
        elif check.get('otp'):
            note = 'the site asked for a verification code'
        elif check.get('wrong'):
            note = 'the site rejected the password'
        else:
            note = 'still on the sign-in page'
        state = self._snap()
        state.update({'logged_in': bool(signed_in), 'needs_2fa': bool(check.get('otp')),
                      'note': note, 'submitted': submitted,
                      'page_url': check.get('url') or page.url})
        _log('login %s' % (check.get('url') or ''), note)
        return state



LOGIN_JS = r'''
() => {
  const visible = (el) => el && el.offsetParent !== null && el.getBoundingClientRect().width > 0;
  const pws = Array.from(document.querySelectorAll('input[type="password"]')).filter(visible);
  if (!pws.length) return {ok: false, reason: 'no password field'};
  const pw = pws[0];
  pw.setAttribute('data-ls-pw', '1');
  const scope = pw.form || document;
  const inputs = Array.from(scope.querySelectorAll('input')).filter(el => el !== pw && visible(el) &&
    !['password','hidden','checkbox','radio','submit','button','image','file','search']
      .includes((el.type || 'text').toLowerCase()));
  const before = inputs.filter(el => el.compareDocumentPosition(pw) & Node.DOCUMENT_POSITION_FOLLOWING);
  const pick = before.length ? before[before.length - 1] : (inputs[0] || null);
  if (pick) pick.setAttribute('data-ls-user', '1');
  return {ok: true, user: !!pick, userType: pick ? (pick.type || 'text') : ''};
}
'''

CHECK_JS = r'''
() => {
  const visible = (el) => el && el.offsetParent !== null && el.getBoundingClientRect().width > 0;
  const pw = Array.from(document.querySelectorAll('input[type="password"]')).filter(visible);
  const text = document.body ? document.body.innerText.slice(0, 6000) : '';
  return {
    password: pw.length > 0,
    otp: /(verification code|two[- ]factor|2[- ]step|authenticator|enter the code|one[- ]time code|security code)/i.test(text),
    wrong: /(incorrect|invalid|wrong password|try again|not recognised|not recognized|does not match|couldn.t find your account)/i.test(text),
    url: location.href, title: document.title
  };
}
'''

_ACTOR = None
_ACTOR_LOCK = threading.Lock()


def _actor():
    global _ACTOR
    with _ACTOR_LOCK:
        if _ACTOR is None or not _ACTOR.is_alive():
            _ACTOR = _Session()
            _ACTOR.start()
        return _ACTOR


def _call(op, timeout=CMD_TIMEOUT, **kw):
    session = _actor()
    event = threading.Event()
    box = {}
    session.jobs.put((op, kw, event, box))
    if not event.wait(timeout):
        global _ACTOR
        with _ACTOR_LOCK:
            _ACTOR = None                               # abandon the wedged thread
        return {'ok': False, 'error': 'The browser did not answer in %ss; it was reset.'
                % timeout}
    if 'err' in box:
        return {'ok': False, 'error': box['err']}
    return box.get('out') or {'ok': False, 'error': 'The browser returned nothing.'}


def running():
    return bool(_ACTOR and _ACTOR.is_alive() and getattr(_ACTOR, 'alive', False))


def state(shot=True):
    if _ACTOR is None:
        return {'ok': True, 'idle': True, 'url': '', 'title': '', 'text': '',
                'elements': [], 'headed': False}
    return _call('state', shot=shot)


def open_url(url, headed=None):
    return _call('open', url=url, headed=headed)


def act(action='read', **kw):
    return _call('act', action=action, **kw)


def close():
    if _ACTOR is None:
        return {'ok': True, 'idle': True}
    return _call('act', action='close')


def run(arguments):
    '''One entry point for the operator: every field is optional.'''
    arguments = arguments if isinstance(arguments, dict) else {}
    action = str(arguments.get('action') or '').strip().lower()
    if not action:
        action = 'open' if arguments.get('url') else 'read'
    # A visible window cannot start from the app's own process on every Windows setup,
    # so the operator always gets headless; the panel can send the page to a real browser.
    headed = None
    result = act(action, index=arguments.get('index'), text=arguments.get('text'),
                 value=arguments.get('value'), submit=bool(arguments.get('submit')),
                 key=arguments.get('key') or '', dy=arguments.get('dy') or 700,
                 ms=arguments.get('ms') or 900, url=arguments.get('url') or '',
                 js=arguments.get('js') or '', headed=headed, x=arguments.get('x'), y=arguments.get('y'))
    if not isinstance(result, dict):
        return result
    result = dict(result)
    result.pop('shot', None)                  # a base64 image would flood the model's context
    text = result.get('text') or ''
    if len(text) > 3500:
        result['text'] = text[:3500]
        result['text_note'] = 'cut at 3500 characters of %d; use links, js or scroll for more' % len(text)
    elements = result.get('elements')
    if isinstance(elements, list):
        query = str(arguments.get('filter') or '').strip().casefold()
        matches = [el for el in elements if query in el['label'].casefold()]
        offset = max(0, int(arguments.get('offset') or 0))
        result['elements'] = [{k: el[k] for k in ('i', 'action', 'label')}
                              for el in matches[offset:offset + 16]]
        result['elements_note'] = '%d matches, offset %d. Use read with filter or offset for more.' % (len(matches), offset)
        result['text'] = result.get('text', '')[:1400]
    return result


def login(url='', username='', password='', user_selector='', pass_selector=''):
    """Sign in to a site: fills the email and password fields and submits the form."""
    return _call('login', url=url, username=username, password=password,
                 user_selector=user_selector, pass_selector=pass_selector)


def brief(result):
    """The same result without the picture and long text, for a model's context."""
    if not isinstance(result, dict):
        return result
    out = dict(result)
    out.pop('shot', None)
    text = out.get('text') or ''
    if len(text) > 3000:
        out['text'] = text[:3000]
    elements = out.get('elements')
    if isinstance(elements, list) and len(elements) > 40:
        out['elements'] = elements[:40]
    return out
