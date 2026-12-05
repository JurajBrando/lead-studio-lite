'''What the operator learns from real replies, and how the writers use it.

Every reply is evidence: what got answered, what bounced, what people asked for.
scan() turns the new ones into a handful of short rules, stored in
operator_lessons. text_for(offer) puts the most useful ones into the email
prompt, so the next draft is written with what the inbox already taught.
'''
import json
import re

from . import aicopy, config, db, llm

MAX_NEW = 200
MAX_PROMPT_CHARS = 700


def _clean(text, limit):
    return re.sub(r'\s+', ' ', str(text or '')).strip()[:limit]


def _state(key, value=None):
    if value is None:
        row = db.one('SELECT v FROM operator_learn_state WHERE k=?', (key,))
        return str(row['v']) if row else ''
    db.execute('INSERT INTO operator_learn_state(k, v) VALUES(?, ?) '
               'ON CONFLICT(k) DO UPDATE SET v=excluded.v', (key, str(value)))
    return str(value)


def _key(scope, lesson):
    return _clean('%s|%s' % (scope, lesson), 400).lower()


def save(scope, lesson, evidence=''):
    """One lesson, deduplicated; a repeat raises its weight instead of copying it."""
    lesson = _clean(lesson, 600)
    if len(lesson) < 12:
        return 0
    scope = _clean(scope, 80) or 'all'
    key = _key(scope, lesson)
    row = db.one('SELECT id FROM operator_lessons WHERE key=?', (key,))
    now = db.now()
    if row:
        db.execute('UPDATE operator_lessons SET weight=weight+1, updated_ts=?, evidence=? '
                   'WHERE id=?', (now, _clean(evidence, 600), row['id']))
        return 0
    db.insert('operator_lessons', {'key': key, 'scope': scope, 'lesson': lesson,
                                   'evidence': _clean(evidence, 600), 'weight': 1,
                                   'created_ts': now, 'updated_ts': now})
    return 1


def all_lessons(limit=40):
    return db.rows('SELECT * FROM operator_lessons ORDER BY weight DESC, updated_ts DESC '
                   'LIMIT ?', (max(1, int(limit)),))


def lessons_for(offer_name='', limit=6):
    brand = _clean((offer_name or '').split(' - ')[0], 60).lower()
    picked = []
    for row in all_lessons(120):
        scope = _clean(row.get('scope'), 80).lower()
        if not scope or scope == 'all' or (brand and (brand in scope or scope in brand)):
            picked.append(row)
        if len(picked) >= limit:
            break
    return picked


def text_for(offer_name='', limit=6):
    picked = lessons_for(offer_name, limit)
    if not picked:
        return ''
    return '\n'.join('- ' + row['lesson'] for row in picked)[:MAX_PROMPT_CHARS]


_BAN_MARKERS = ('avoid', 'never', 'do not', "don't", 'dont', 'stop ', 'no more')
_QUOTED = re.compile(r'["\u201c]([^"\u201d]{3,60})["\u201d]')


def banned_phrases(offer_name='', limit=12):
    """The exact words the replies taught us not to use.

    Only a rule that forbids something and quotes the phrase is enforceable. Everything
    else a lesson says (which source answers better, when to send) belongs in the prompt,
    not in a checker, because it cannot be read off a finished email.
    """
    out = []
    for row in lessons_for(offer_name, limit):
        lesson = str(row.get('lesson') or '')
        if not any(marker in lesson.lower() for marker in _BAN_MARKERS):
            continue
        for phrase in _QUOTED.findall(lesson):
            phrase = phrase.strip()
            if phrase and phrase.lower() not in [p.lower() for p in out]:
                out.append(phrase)
    return out[:12]


def enforce(body, offer_name=''):
    """Check a finished email against the enforceable lessons. Never rewrites it."""
    text_value = str(body or '')
    low = text_value.lower()
    violations = []
    for phrase in banned_phrases(offer_name):
        if phrase.lower() in low:
            violations.append('Uses a phrase the replies taught us to avoid: "%s"' % phrase)
    return {'ok': not violations, 'violations': violations}


def source_stats():
    """Sends, bounces and replies per address source - the facts behind a lesson."""
    rows = db.rows(
        "SELECT COALESCE(rl.email_source, '') AS source, COUNT(*) AS sends, "
        "SUM(CASE WHEN EXISTS (SELECT 1 FROM replies p WHERE p.lead_id=s.lead_id "
        "AND p.is_bounce=1) THEN 1 ELSE 0 END) AS bounces, "
        "SUM(CASE WHEN EXISTS (SELECT 1 FROM replies p WHERE p.lead_id=s.lead_id "
        "AND p.is_bounce=0) THEN 1 ELSE 0 END) AS replies "
        "FROM sends s LEFT JOIN radar_leads rl ON rl.lead_id=s.lead_id "
        "WHERE s.status='sent' GROUP BY source ORDER BY sends DESC LIMIT 12")
    return [dict(row) for row in rows]


def _provider():
    """The head of the writer chain: the same provider that writes the emails."""
    chain = aicopy.chain()
    return chain[0]['id'] if chain else None


def _parse(text_value):
    text_value = str(text_value or '')
    start = text_value.find('{')
    if start < 0:
        return None
    try:
        data, _ = json.JSONDecoder().raw_decode(text_value[start:])
    except ValueError:
        return None
    return data if isinstance(data, dict) else None


def _rule_lessons(stats):
    """Lessons that need no model: the numbers are the evidence."""
    saved = 0
    by_source = {str(row.get('source') or ''): row for row in stats}
    site = by_source.get('site')
    data = by_source.get('dataset') or by_source.get('army_duckdb')
    if site and data:
        site_rate = (site.get('replies') or 0) / float(site.get('sends') or 1)
        data_rate = (data.get('replies') or 0) / float(data.get('sends') or 1)
        if site_rate > data_rate:
            saved += save(
                'all',
                'Addresses found on the company site answer more often than dataset addresses '
                '(%d replies from %d sends vs %d from %d): prefer site-found contacts.'
                % (site.get('replies') or 0, site.get('sends') or 0,
                   data.get('replies') or 0, data.get('sends') or 0),
                evidence=json.dumps(stats, ensure_ascii=False)[:600])
    total_sends = sum(int(row.get('sends') or 0) for row in stats)
    total_bad = sum(int(row.get('bounces') or 0) for row in stats)
    if total_sends >= 20 and total_bad / float(total_sends) >= 0.15:
        saved += save(
            'all',
            '%d of %d sends bounced (%.0f%%): verify an address before sending and prefer '
            'addresses found on the company site over dataset addresses.'
            % (total_bad, total_sends, 100.0 * total_bad / total_sends),
            evidence=json.dumps(stats, ensure_ascii=False)[:600])
    for row in stats:
        sends = int(row.get('sends') or 0)
        bounces = int(row.get('bounces') or 0)
        if sends >= 5 and bounces >= 3 and bounces / float(sends) >= 0.5:
            saved += save(
                'all',
                'Avoid %s addresses: %d of %d sends bounced.'
                % (row.get('source') or 'unsourced', bounces, sends),
                evidence=json.dumps(row, ensure_ascii=False)[:600])
    return saved


def _llm_lessons(items, stats):
    if not aicopy.chain():
        return 0
    prompt = ('REPLY DATA - real answers to cold emails, oldest first:\n%s\n\n'
              'SEND STATISTICS BY ADDRESS SOURCE:\n%s\n\n'
              'Write at most 5 short rules a copywriter should follow in the next cold emails. '
              'Each rule must be concrete and reusable: wording, subject line, angle, offer, '
              'targeting or timing. Never name a single company or person. Bounces say '
              'something about addresses, not about the copy.\n'
              'A rule about wording that must not be used again: put the exact phrase in '
              'double quotes, so the writers can be checked against it.\n'
              'Answer with JSON only: {"lessons": [{"scope": "all or an offer brand", '
              '"lesson": "..."}]}'
              % (json.dumps(items[:40], ensure_ascii=False)[:6000],
                 json.dumps(stats, ensure_ascii=False)[:1500]))
    try:
        text_value = aicopy.write('You turn real replies into short, reusable copy rules.',
                                  prompt, feature='learning', max_tokens=700,
                                  temperature=0.3, timeout=120)
    except Exception:                                  # noqa: BLE001 - learning is optional
        return 0
    data = _parse(text_value) or {}
    saved = 0
    for item in (data.get('lessons') or [])[:6]:
        if isinstance(item, dict):
            saved += save(item.get('scope') or 'all', item.get('lesson'), evidence='replies')
    return saved


def scan(limit=MAX_NEW):
    """Read the replies since the last scan and turn them into lessons."""
    last = int(_state('last_reply_id') or 0)
    rows = db.rows('SELECT r.*, l.company, l.industry FROM replies r '
                   'LEFT JOIN leads l ON l.id=r.lead_id WHERE r.id>? ORDER BY r.id LIMIT ?',
                   (last, max(1, int(limit))))
    if not rows:
        _state('last_scan_ts', db.now())
        return {'ok': True, 'new': 0, 'saved': 0, 'lessons': all_lessons(10),
                'message': 'No new replies since the last lesson.'}
    items = []
    for row in rows:
        event = db.one('SELECT offer_id FROM army_events WHERE lead_id=? AND offer_id>0 '
                       'ORDER BY id DESC LIMIT 1', (row.get('lead_id') or 0,))
        name = ''
        if event:
            from . import offers
            name = (offers.get(event['offer_id']) or {}).get('name') or ''
        items.append({'offer': name, 'company': _clean(row.get('company'), 80),
                      'industry': _clean(row.get('industry'), 60),
                      'subject': _clean(row.get('subject'), 120),
                      'reply': _clean(row.get('snippet'), 400),
                      'bounce': bool(row.get('is_bounce'))})
    stats = source_stats()
    saved = _rule_lessons(stats)
    saved += _llm_lessons(items, stats)
    _state('last_reply_id', rows[-1]['id'])
    _state('last_scan_ts', db.now())
    return {'ok': True, 'new': len(rows), 'saved': saved, 'stats': stats,
            'lessons': all_lessons(10),
            'message': '%d new replies turned into %d lesson(s).' % (len(rows), saved)}


def auto_learn(hours=6):
    """Called from the worker: learn at most every few hours, only when replies are new."""
    try:
        last = int(_state('last_scan_ts') or 0)
    except ValueError:
        last = 0
    if db.now() - last < hours * 3600:
        return {'ok': True, 'skipped': True, 'saved': 0}
    try:
        pending = db.scalar('SELECT COUNT(*) FROM replies WHERE id>?',
                            (int(_state('last_reply_id') or 0),))
    except ValueError:
        pending = 0
    if not pending:
        return {'ok': True, 'skipped': True, 'saved': 0}
    return scan()
