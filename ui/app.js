/* Lead Studio Lite - single-page UI. Vanilla JS, no build step, no dependencies. */
(function () {
  'use strict';

  var TOKEN = (document.querySelector('meta[name="ls-token"]') || {}).content || '';
  var state = {
    data: null,
    view: 'dashboard',
    leads: { items: [], total: 0, page: 1, pages: 1, dropped: 0, q: '', status: '',
             filters: { sort: 'newest', country: '', title: '', industry: '', must_industry: '',
                        company_size: '', location: '', technologies: '', source: '' },
             facets: null, showFilters: false },
    selection: new Set(),
    find: { domain: '', offer: '', offers: null, brief: null, read: null, db: null,
            items: [], total: 0, took: 0, offset: 0, busy: false, error: '', searched: false,
            scan: null, verify: null, recover: null, auto: null },
    inboxFilter: 'all',
    inboxClass: 'human',
    signalKind: '',
    offers: [],
    offerCat: '',
    upgrades: [],
    upgradesLoaded: false,
    chatHistory: [],
    operatorHistory: [],
    operatorStatus: null,
    operatorBusy: false,
    objectives: null,
    goalsBusy: false,
    llmProviders: null,
    llmPresets: [],
    social: null,
    blacklist: null,
    blacklistQ: '',
    domains: { items: [], total: 0, page: 1, pages: 1, q: '', source: '', stats: null, sources: [] },
    busy: false
  };

  var ICONS = {
    grid: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="3" width="7" height="7" rx="1.5"/><rect x="14" y="3" width="7" height="7" rx="1.5"/><rect x="3" y="14" width="7" height="7" rx="1.5"/><rect x="14" y="14" width="7" height="7" rx="1.5"/></svg>',
    users: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="9" cy="8" r="3.2"/><path d="M2.8 20c.6-3.4 3.1-5.2 6.2-5.2s5.6 1.8 6.2 5.2"/><path d="M16.5 5.6a3 3 0 0 1 0 5.6M18 14.6c2 .6 3.2 2.3 3.4 5"/></svg>',
    flow: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="4" width="7" height="5" rx="1.5"/><rect x="14" y="15" width="7" height="5" rx="1.5"/><path d="M10 6.5h4a3 3 0 0 1 3 3v5.5"/></svg>',
    mail: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="3" y="5" width="18" height="14" rx="2.5"/><path d="m3.5 7 8.5 6 8.5-6"/></svg>',
    send: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M21 3 10.5 13.5M21 3l-6.5 18-4-7.5L3 9.5 21 3Z"/></svg>',
    cog: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="3.2"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.9-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.9.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.9 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1A1.7 1.7 0 0 0 4.6 9a1.7 1.7 0 0 0-.3-1.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.9.3H9A1.7 1.7 0 0 0 10 3.1V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.9-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.9V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1Z"/></svg>',
    search: '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>',
    bolt: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M13 2 4.5 13.5H11l-1 8.5L19.5 10H13l0-8Z"/></svg>',
    radar: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4.5"/><path d="M12 12 18 6"/></svg>',
    shield: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 3 5 6v5c0 4.5 3 8 7 10 4-2 7-5.5 7-10V6l-7-3Z"/><path d="m9 12 2 2 4-4"/></svg>',
    tag: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M20.6 13.4 12 22l-9-9 8.6-8.6a2 2 0 0 1 1.4-.6H19a2 2 0 0 1 2 2v5.2a2 2 0 0 1-.4 1.4Z"/><circle cx="16.5" cy="7.5" r="1.3"/></svg>',
    target: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r="1"/></svg>',
    pulse: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M3 12h4l2.5-6 4 12 2.5-6h5"/></svg>',
    video: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><rect x="2.5" y="5" width="14" height="14" rx="2.5"/><path d="m16.5 10.5 5-3v9l-5-3v-3Z"/></svg>',
    globe: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.6 2.6 2.6 15.4 0 18M12 3c-2.6 2.6-2.6 15.4 0 18"/></svg>',
    army: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 3 4 7v5c0 4.4 3.4 8.2 8 9 4.6-.8 8-4.6 8-9V7l-8-4Z"/><path d="m8.5 12 2 2 2-3.5 2 3.5 1-1.5"/></svg>',
    sparkles: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8"><path d="M12 3.5 13.7 9l5.3 1.7-5.3 1.8L12 18l-1.7-5.5L5 10.7 10.3 9 12 3.5Z"/><path d="M18.5 16.5 19.2 19l2.3.7-2.3.8-.7 2.5-.8-2.5-2.2-.8 2.2-.7.8-2.5Z"/></svg>'
  };

  var $ = function (sel, root) { return (root || document).querySelector(sel); };
  var $$ = function (sel, root) { return Array.prototype.slice.call((root || document).querySelectorAll(sel)); };
  function h(v) {
    return String(v === null || v === undefined ? '' : v).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }
  // The Upgrades shelf is a read-only list hard-coded in engine/upgrades.py. It is its own
  // thing: not the offers table, not Radar, and it reads no file, so it survives a reset.
  function loadUpgrades() {
    if (state.upgradesLoaded) return Promise.resolve(state.upgrades);
    return call('/api/upgrades').then(function (res) {
      state.upgrades = (res && res.upgrades) || [];
      state.upgradesLoaded = true;
      return state.upgrades;
    });
  }
  function num(n) { return (n === null || n === undefined) ? '0' : Number(n).toLocaleString(); }
  function pct(a, b) { return b ? Math.round((a / b) * 100) + '%' : '0%'; }
  function ts(v) { return v ? new Date(v * 1000) : null; }
  function fmtDate(v) {
    var d = ts(v);
    if (!d) return '—';
    return d.toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  }
  function fmtEta(seconds) {
    seconds = Math.max(0, Math.round(seconds || 0));
    if (seconds < 60) return seconds + 's';
    var minutes = Math.floor(seconds / 60);
    var rest = seconds % 60;
    if (minutes < 60) return minutes + 'm' + (rest ? ' ' + rest + 's' : '');
    var hours = Math.floor(minutes / 60);
    return hours + 'h ' + (minutes % 60) + 'm';
  }

  function fmtWhen(v) {
    var d = ts(v);
    if (!d) return '—';
    var diff = Math.floor((Date.now() - d.getTime()) / 1000);
    if (diff < 0) {
      var ahead = -diff;
      if (ahead < 60) return 'in <1m';
      if (ahead < 3600) return 'in ' + Math.round(ahead / 60) + 'm';
      if (ahead < 86400) return 'in ' + Math.round(ahead / 3600) + 'h';
      return 'in ' + Math.round(ahead / 86400) + 'd';
    }
    if (diff < 60) return 'just now';
    if (diff < 3600) return Math.floor(diff / 60) + 'm ago';
    if (diff < 86400) return Math.floor(diff / 3600) + 'h ago';
    if (diff < 604800) return Math.floor(diff / 86400) + 'd ago';
    return fmtDate(v);
  }

  // ------------------------------------------------------------------ api
  function call(path, body) {
    var opts = { method: body === undefined ? 'GET' : 'POST', headers: { 'X-LS-Token': TOKEN } };
    if (body !== undefined) {
      opts.headers['Content-Type'] = 'application/json';
      opts.body = JSON.stringify(body);
    }
    return fetch(path, opts).then(function (r) {
      return r.json().catch(function () { return { ok: false, error: 'Server returned HTTP ' + r.status }; });
    }).catch(function () {
      // The app can die or be restarted while the page is open. Without this, every caller
      // that disables a button before awaiting it would leave the button stuck forever.
      return { ok: false, error: 'The app is not responding. Is Lead Studio still running?' };
    });
  }

  // ------------------------------------------------------------------ ui bits
  function toast(msg, kind) {
    var box = $('#toasts');
    var el = document.createElement('div');
    el.className = 'toast ' + (kind || '');
    el.textContent = msg;
    box.appendChild(el);
    setTimeout(function () { el.remove(); }, kind === 'err' ? 6500 : 3800);
  }

  function openModal(opts) {
    var root = $('#modal-root');
    root.innerHTML = '<div class="overlay"><div class="modal ' + (opts.wide ? 'wide' : '') + '">' +
      '<div class="modal-head"><div><h2>' + h(opts.title) + '</h2>' +
      (opts.subtitle ? '<div class="card-sub">' + h(opts.subtitle) + '</div>' : '') + '</div>' +
      '<div class="spacer"></div><button class="x" data-close>&times;</button></div>' +
      '<div class="modal-body">' + opts.body + '</div>' +
      (opts.footer ? '<div class="modal-foot">' + opts.footer + '</div>' : '') +
      '</div></div>';
    $$('[data-close]', root).forEach(function (b) { b.onclick = closeModal; });
    root.querySelector('.overlay').addEventListener('mousedown', function (e) {
      if (e.target.classList.contains('overlay')) closeModal();
    });
    if (opts.onMount) opts.onMount(root);
    return root;
  }
  function closeModal() { $('#modal-root').innerHTML = ''; }
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeModal(); });

  function statusBadge(s) {
    var map = { new: 'blue', contacted: 'violet', replied: 'green', interested: 'green',
      won: 'green', lost: 'grey', bounced: 'red', unsubscribed: 'red' };
    return '<span class="badge ' + (map[s] || 'grey') + '">' + h(s || 'new') + '</span>';
  }
  function verifyBadge(s) {
    var map = { valid: 'green', risky: 'amber', invalid: 'red', unverified: 'grey' };
    return '<span class="badge ' + (map[s] || 'grey') + '">' + h(s || 'unverified') + '</span>';
  }

  // ------------------------------------------------------------------ data
  function refresh() {
    return call('/api/state').then(function (res) {
      if (!res.ok) { toast(res.error || 'Could not load state', 'err'); return; }
      state.data = res;
      paintChrome();
      render();
      loadUpgrades().then(function () {
        paintChrome();
        if (state.view === 'army' || state.view === 'dashboard') render();
        railLoad();
      });
    }).catch(function () {
      $('#view').innerHTML = '<div class="empty"><div class="big">The app is not responding</div>' +
        '<p>Make sure the black command window (or LeadStudio.exe) is still open, then reload.</p>' +
        '<button class="btn" data-act="reload">Reload</button></div>';
    });
  }

  var LEAD_FILTER_KEYS = ['country', 'title', 'industry', 'must_industry', 'company_size',
                          'location', 'technologies', 'source'];
  var LEAD_SORTS = [
    { key: 'newest', label: 'Newest first' },
    { key: 'company', label: 'Company A-Z' },
    { key: 'country', label: 'Country A-Z' },
    { key: 'title', label: 'Job title A-Z' },
    { key: 'size', label: 'Company size' }
  ];

  function leadFilterBadge() {
    var button = $('#lead-filter-toggle');
    if (!button) return;
    var active = LEAD_FILTER_KEYS.filter(function (key) { return state.leads.filters[key]; }).length;
    button.textContent = 'Filters' + (active ? ' (' + active + ')' : '');
    button.classList.toggle('primary', active > 0);
  }

  var LEAD_FILTER_FIELDS = {
    'f-country': 'country', 'f-source': 'source', 'f-size': 'company_size',
    'f-location': 'location', 'f-title': 'title', 'f-industry': 'industry',
    'f-must': 'must_industry', 'f-tech': 'technologies'
  };
  var leadTicker = null;
  var leadStatusTimer = null;

  // What the panel shows: applied filters with the not-yet-applied edits on top, so typing
  // survives a re-render (opening the panel, sorting, a job finishing).
  function leadFilterPending(f) {
    var merged = {}, key;
    for (key in (f || {})) merged[key] = f[key];
    for (key in (state.leads.pending || {})) merged[key] = state.leads.pending[key];
    return merged;
  }

  function leadPendingCount() {
    var q = state.leads;
    var n = 0;
    Object.keys(q.pending || {}).forEach(function (key) {
      if (String(q.pending[key] || '') !== String((q.filters || {})[key] || '')) n += 1;
    });
    return n;
  }

  function paintLeadFilterDirty() {
    var button = $('#lead-apply-filters');
    var hint = $('#lead-apply-hint');
    var n = leadPendingCount();
    if (button) {
      button.classList.toggle('primary', n > 0);
      button.textContent = n > 0 ? 'Apply filters (' + n + ')' : 'Apply filters';
    }
    if (hint) {
      hint.textContent = n > 0
        ? n + ' change' + (n === 1 ? '' : 's') + ' waiting - a comma separates several values.'
        : 'A comma separates several values. The list updates when you press Apply.';
    }
  }

  function applyLeadFilters() {
    var q = state.leads;
    var pending = q.pending || {};
    Object.keys(pending).forEach(function (key) { q.filters[key] = pending[key]; });
    q.pending = {};
    q.page = 1;
    state.selection.clear();
    paintLeadFilterDirty();
    leadFilterBadge();
    loadLeads();
  }

  function leadProgressStart() {
    var bar = $('#lead-progress');
    var status = $('#lead-load-status');
    if (bar) {
      bar.hidden = false;
      bar.classList.add('running');
    }
    if (!status) return;
    var started = Date.now();
    status.textContent = 'Searching the contacts...';
    clearInterval(leadTicker);
    leadTicker = setInterval(function () {
      var el = $('#lead-load-status');
      if (!el) return;
      var seconds = (Date.now() - started) / 1000;
      el.textContent = 'Searching the contacts... ' +
        (seconds >= 10 ? seconds.toFixed(0) : seconds.toFixed(1)) + ' s';
    }, 250);
  }

  function leadProgressStop(message) {
    clearInterval(leadTicker);
    leadTicker = null;
    var bar = $('#lead-progress');
    if (bar) {
      bar.hidden = true;
      bar.classList.remove('running');
    }
    var status = $('#lead-load-status');
    if (!status) return;
    status.textContent = message || '';
    clearTimeout(leadStatusTimer);
    if (message) leadStatusTimer = setTimeout(function () {
      var el = $('#lead-load-status');
      if (el && el.textContent === message) el.textContent = '';
    }, 9000);
  }

  function loadLeads() {
    var q = state.leads;
    var f = q.filters || {};
    var qs = '?page=' + q.page + '&per=50&q=' + encodeURIComponent(q.q) +
      '&status=' + encodeURIComponent(q.status) + '&sort=' + encodeURIComponent(f.sort || 'newest');
    LEAD_FILTER_KEYS.forEach(function (key) {
      if (f[key]) qs += '&' + key + '=' + encodeURIComponent(f[key]);
    });
    q.seq = (q.seq || 0) + 1;
    var seq = q.seq;
    var started = Date.now();
    leadProgressStart();
    return call('/api/leads' + qs).then(function (res) {
      if (seq !== q.seq) return res;      // a slower, older search finished late: ignore it
      leadProgressStop(res.ok
        ? num(res.total) + ' contact' + (res.total === 1 ? '' : 's') + ' match in ' +
          ((Date.now() - started) / 1000).toFixed(2) + ' s'
        : (res.error || 'The search failed'));
      if (res.ok) {
        state.leads.items = res.leads;
        state.leads.total = res.total;
        state.leads.pages = res.pages;
        state.leads.dropped = res.dropped || 0;
        state.leads.facets = res.facets || state.leads.facets;
        var totalEl = $('#lead-total');
        if (totalEl) totalEl.textContent = num(res.total) + ' contacts in this workspace.';
        leadFilterBadge();
      }
      if (state.view !== 'leads') return res;
      var box = $('#lead-table');
      if (box) {
        box.innerHTML = leadsTableHtml();
        wireLeadTable();
      } else {
        render();
      }
      return res;
    });
  }

  function paintChrome() {
    var d = state.data;
    if (!d) return;
    $('#brand-ver').textContent = 'v' + d.version + ' · local-first SDR';
    $('#nav-leads').textContent = num(d.stats.leads_total);
    $('#nav-seqs').textContent = num(d.stats.sequences);
    $('#nav-inbox').textContent = num(d.stats.replies_total);
    if ($('#nav-blacklist')) {
      $('#nav-blacklist').textContent = num((state.blacklist && state.blacklist.total) ||
        (d.stats && d.stats.suppressed) || 0);
    }
    var auto = d.automation || {};
    if ($('#nav-jobs')) $('#nav-jobs').textContent = num(auto.due || 0);
    if ($('#nav-signals')) $('#nav-signals').textContent = num(auto.signals_new || 0);
    if ($('#nav-brands')) $('#nav-brands').textContent = num(auto.brands || 0);
    if ($('#nav-offers')) {
      $('#nav-offers').textContent = num(state.upgradesLoaded ? state.upgrades.length : 0);
    }
    var w = d.worker || {};
    var running = w.running;
    var last = w.last_tick_result || {};
    var text;
    if (!running) text = 'queue stopped';
    else if (last.reason) text = 'queue idle';
    else if (last.action === 'sent') text = 'sending...';
    else text = 'queue active';
    var sending = d.settings.sending || {};
    $('#worker-text').textContent = text + ' · ' + (sending.enabled ? 'sending on' : 'sending off');
    $('#worker-text').title = (w.last_tick_result && w.last_tick_result.reason) || '';
    var dot = $('#worker-dot');
    dot.className = 'dot ' + (running ? 'on' : 'off');
    $$('.nav-item').forEach(function (n) {
      var nav = n.dataset.nav;
      var on = nav === 'dashboard' ? DAILY.indexOf(state.view) >= 0 : nav === state.view;
      n.classList.toggle('active', on);
    });
    $$('[data-ico]').forEach(function (n) { if (!n.innerHTML) n.innerHTML = ICONS[n.dataset.ico] || ''; });
  }

  // ------------------------------------------------------------------ views
  var DAILY = ['dashboard', 'signals', 'automation', 'results', 'brands'];

  function dailyTabs(active) {
    var labels = { dashboard: 'Dashboard', signals: 'Signals', automation: 'Automation',
                   results: 'Results', brands: 'Brands', match: 'Match' };
    return '<div class="toolbar" style="margin-bottom:14px">' +
      DAILY.map(function (v) {
        var on = v === active;
        return '<button class="btn' + (on ? ' primary' : '') + ' sm" data-nav="' + v + '">' +
          labels[v] + '</button>';
      }).join('') + '</div>';
  }

  // The five steps, in the order the app is meant to be used. Every page keeps its own name.
  var PIPELINE = [
    { v: 'radar', n: 1, label: 'Research', hint: 'the offer' },
    { v: 'leads', n: 2, label: 'Companies', hint: 'people + emails' },
    { v: 'sequences', n: 3, label: 'Campaign', hint: 'the emails' },
    { v: 'army', n: 4, label: 'Send', hint: 'personal agents' },
    { v: 'inbox', n: 5, label: 'Replies', hint: 'and bookings' }
  ];

  function pipelineBar(view) {
    return '<div class="pipeline">' + PIPELINE.map(function (s) {
      return '<button class="pipe-step' + (s.v === view ? ' on' : '') + '" data-nav="' + s.v + '">' +
        '<span class="pipe-n">' + s.n + '</span><span><b>' + s.label + '</b> ' +
        '<span class="pipe-h">' + s.hint + '</span></span></button>';
    }).join('') + '</div>';
  }

  // The dashboard re-renders on a timer and after every action; keep what is being typed.
  var DRAFT_IDS = ['op-input', 'op-goal-text'];

  function captureDrafts() {
    var out = {};
    DRAFT_IDS.forEach(function (id) {
      var el = document.getElementById(id);
      if (!el || !el.value) return;
      out[id] = { value: el.value, focused: document.activeElement === el,
                  start: el.selectionStart, end: el.selectionEnd };
    });
    return out;
  }

  function restoreDrafts(out) {
    Object.keys(out || {}).forEach(function (id) {
      var el = document.getElementById(id);
      if (!el) return;
      el.value = out[id].value;
      if (!out[id].focused) return;
      el.focus();
      try { el.setSelectionRange(out[id].start, out[id].end); } catch (e) {}
    });
  }

  function render() {
    var drafts = captureDrafts();
    var d = state.data;
    if (!d) {
      if (state.view !== 'find') return;
      d = {};
    }
    var view = $('#view');
    var html = '';
    if (state.view === 'dashboard') html = viewDashboard(d);
    else if (state.view === 'find') html = viewFind(d);
    else if (state.view === 'results') html = viewResults(d);
    else if (state.view === 'leads') html = viewLeads(d);
    else if (state.view === 'domains') html = viewDomains(d);
    else if (state.view === 'osint') html = viewOsint(d);
    else if (state.view === 'sequences') html = viewSequences(d);
    else if (state.view === 'inbox') html = viewInbox(d);
    else if (state.view === 'blacklist') html = viewBlacklist(d);
    else if (state.view === 'automation') html = viewAutomation(d);
    else if (state.view === 'signals') html = viewSignals(d);
    else if (state.view === 'brands') html = viewBrands(d);
    else if (state.view === 'offers') html = viewOffers(d);
    else if (state.view === 'match') html = viewMatch(d);
    else if (state.view === 'radar') html = viewRadar(d);
    else if (state.view === 'army') html = viewArmy(d);
    else if (state.view === 'mailboxes') html = viewMailboxes(d);
    else if (state.view === 'ads') html = viewAds(d);
    else if (state.view === 'agent') html = viewAgent(d);
    else if (state.view === 'settings') html = viewSettings(d);
    else if (state.view === 'social') {
      if (!state.social) {
        loadSocial();
        view.innerHTML = '<div class="empty"><div class="big">Opening the workshop...</div></div>';
        return;
      }
      if (SOCIAL.rendered) return;      // keep whatever the user has typed in the form
      view.innerHTML = viewSocial();
      wireSocial();
      SOCIAL.rendered = true;
      return;
    }
    if (DAILY.indexOf(state.view) >= 0) html = dailyTabs(state.view) + html;
    if (PIPELINE.some(function (s) { return s.v === state.view; })) html = pipelineBar(state.view) + html;
    document.body.classList.toggle('wide-browser',
      state.view === 'dashboard' && RA.ovTab === 'browser');
    view.innerHTML = html;
    restoreDrafts(drafts);
    if (state.view === 'leads') wireLeads();
    if (state.view === 'domains') wireDomains();
    if (state.view === 'leads') startLeadPoll();
    if (state.view === 'leads') wireLeads();
    if (state.view === 'leads' && state.leads && state.leads.items && state.leads.items.length) wireLeadTable();
    if (state.view === 'settings') wireSettings();
    if (state.view === 'mailboxes') wireMailboxes();
    if (state.view === 'inbox') wireInbox();
    if (state.view === 'blacklist') wireBlacklist();
    if (state.view === 'sequences') wireSequences();
    if (state.view === 'ads') wireAds();
    if (state.view === 'agent') wireAgent();
    if (state.view === 'results') wireResults();
  }

  function pageHead(title, sub, actions) {
    return '<div class="topbar"><div><h1>' + h(title) + '</h1>' +
      (sub ? '<div class="sub">' + sub + '</div>' : '') + '</div><div class="spacer"></div>' +
      (actions || '') + '</div>';
  }

  // ---- dashboard
  function viewDashboard(d) {
    var s = d.stats;
    var replyRate = pct(s.replies_total, s.sends_total);
    var onboarded = d.settings.onboarded;
    var checklist = [
      { done: d.mailboxes.length > 0, title: 'Connect a mailbox', hint: 'SMTP for sending, IMAP to catch replies.', go: 'mailboxes' },
      { done: s.offers > 0, title: 'Add the offer you sell', hint: 'Paste the website, Radar reads it and fills the buyer profile.', go: 'radar' },
      { done: s.leads_total > 0, title: 'Have companies to work', hint: 'Import contacts, pull domains, or hunt them from Radar.', go: 'leads' },
      { done: s.sequences > 0, title: 'Write the campaign', hint: 'Two or three short emails beat one long one.', go: 'sequences' },
      { done: s.sends_total > 0, title: 'Send your first batch', hint: 'The Army paces them out of your own mailbox.', go: 'army' }
    ];
    var doneCount = checklist.filter(function (c) { return c.done; }).length;

    var html = pageHead('Dashboard', 'Your outreach at a glance.',
      '<button class="btn" data-act="demo">' + (s.leads_total ? 'Reset demo data' : 'Try the demo') + '</button>' +
      '<button class="btn" data-act="import">Import leads</button>' +
      '<button class="btn primary" data-act="tick">Send next now</button>');

    html += '<div class="inbox-tabs" style="margin-bottom:12px">' +
      '<button class="chip' + (RA.ovTab === 'browser' ? '' : ' on') + '" data-ov-tab="today">Today</button>' +
      '<button class="chip' + (RA.ovTab === 'browser' ? ' on' : '') + '" data-ov-tab="browser">Browser</button>' +
      '</div>';

    if (RA.ovTab === 'browser') {
      html += browserPanel();
      html += operatorCard(d);
      setTimeout(wireDashboard, 0);
      setTimeout(wireOperator, 0);
      setTimeout(wireBrowser, 0);
      return html;
    }

    html += operatorCard(d);

    var setupCard = '';
    if (!onboarded || doneCount < checklist.length) {
      setupCard = '<div class="card"><div class="card-head"><h2>Get set up</h2>' +
        '<div class="spacer"></div><span class="badge ' + (doneCount >= checklist.length ? 'green' : 'blue') + '">' +
        doneCount + ' of ' + checklist.length + '</span></div><div class="checklist">' +
        checklist.map(function (c, i) {
          return '<div class="ci"><div class="mark ' + (c.done ? 'done' : '') + '">' + (c.done ? '✓' : (i + 1)) + '</div>' +
            '<div class="grow"><strong>' + h(c.title) + '</strong><div class="hint">' + h(c.hint) + '</div></div>' +
            (c.done ? '' : '<button class="btn sm" data-go="' + c.go + '">Start</button>') + '</div>';
        }).join('') + '</div></div>';
    }
    html += setupCard
      ? '<div class="grid cols-2" style="margin-bottom:14px;align-items:start">' + setupCard +
        operatorGoalsCard() + '</div>'
      : operatorGoalsCard();

    html += '<div class="grid cols-4" style="margin-bottom:14px">' +
      kpi('Leads', num(s.leads_total), num(s.leads_new) + ' never contacted', '') +
      kpi('Sent today', num(s.sends_today), num(s.sends_week) + ' in the last 7 days', 'accent') +
      kpi('Replies', num(s.replies_total), replyRate + ' of everything sent', 'green') +
      kpi('In sequence', num(s.running), num(s.due_now) + ' due right now', 'amber') +
      '</div>';

    var dl = d.deliver || {};
    if (dl.cap_today) {
      var dlTone = dl.held ? 'red' : (dl.resting ? 'amber' : 'green');
      html += '<div class="card tight" style="margin-bottom:14px"><div class="row" style="align-items:center;gap:12px">' +
        '<span class="badge ' + dlTone + '">Sender health</span>' +
        '<span class="small">' + num(dl.sends_today) + ' of ' + num(dl.cap_today) + ' today</span>' +
        '<span class="small dim">' + num(dl.held || 0) + ' domain(s) on hold &middot; ' +
        num(dl.resting || 0) + ' mailbox(es) resting</span>' +
        '<div class="spacer"></div><a class="btn sm ghost" href="#mailboxes">Open</a></div></div>';
    }

    var stages = ['new', 'contacted', 'replied', 'interested', 'won'];
    var maxStage = Math.max.apply(null, stages.map(function (k) { return s.by_status[k] || 0; }).concat([1]));
    html += '<div class="grid cols-2">';
    html += '<div class="card"><div class="card-head"><h2>Lead pipeline</h2><div class="spacer"></div>' +
      '<span class="badge grey">' + num(s.leads_total) + ' leads</span></div><div class="bars">' +
      stages.map(function (k) {
        var v = s.by_status[k] || 0;
        return '<div class="bar-row"><div>' + h(k) + '</div><div class="bar-track">' +
          '<div class="bar-fill" style="width:' + Math.round((v / maxStage) * 100) + '%"></div></div>' +
          '<div class="n">' + num(v) + '</div></div>';
      }).join('') +
      '<div class="bar-row"><div>lost / bounced</div><div class="bar-track"><div class="bar-fill" ' +
      'style="width:' + Math.round((((s.by_status.lost || 0) + (s.by_status.bounced || 0)) / maxStage) * 100) +
      '%;background:var(--red)"></div></div><div class="n">' + num((s.by_status.lost || 0) + (s.by_status.bounced || 0)) +
      '</div></div></div></div>';

    html += '<div class="card"><div class="card-head"><h2>Sending capacity</h2><div class="spacer"></div>' +
      '<span class="badge ' + (s.due_now ? 'blue' : 'grey') + '">' + num(s.due_now) + ' due</span></div>';
    if (!d.mailboxes.length) {
      html += '<div class="empty" style="padding:22px"><div class="big">No mailbox yet</div>' +
        '<p class="small">Add your SMTP and IMAP details and Lead Studio sends from your own inbox.</p>' +
        '<button class="btn primary sm" data-go="mailboxes">Add a mailbox</button></div>';
    } else {
      html += d.mailboxes.map(function (b) {
        var used = Math.min(100, Math.round((b.sent_today / Math.max(1, b.daily_limit)) * 100));
        return '<div class="usage"><div style="min-width:96px" class="small">' + h(b.name) + '</div>' +
          '<div class="track"><div class="fill" style="width:' + used + '%;background:' +
          (used > 85 ? 'var(--amber)' : 'var(--green)') + '"></div></div>' +
          '<div class="small dim nowrap">' + b.sent_today + '/' + b.daily_limit + '</div></div>';
      }).join('');
      html += '<div class="sep"></div><div class="small muted">The queue sends one email at a time, ' +
        'respects each mailbox daily cap and waits between sends.</div>';
    }
    html += '</div></div>';

    html += '<div class="card mt"><div class="card-head"><h2>Recent activity</h2><div class="spacer"></div>' +
      '<button class="btn sm ghost" data-act="events">Refresh</button></div><div class="list" id="events-list">' +
      '<div class="small dim">Loading...</div></div></div>';

    setTimeout(loadEvents, 30);
    setTimeout(wireDashboard, 0);
    setTimeout(wireOperator, 0);
    return html;
  }

  function kpi(label, value, sub, cls) {
    return '<div class="card kpi"><div class="label">' + h(label) + '</div>' +
      '<div class="value ' + (cls || '') + '">' + value + '</div>' +
      '<div class="delta">' + h(sub) + '</div></div>';
  }

  function loadEvents() {
    call('/api/events?limit=12').then(function (res) {
      var box = $('#events-list');
      if (!box) return;
      if (!res.ok || !res.events.length) {
        box.innerHTML = '<div class="small dim">Nothing yet. Import leads or add a mailbox to get started.</div>';
        return;
      }
      box.innerHTML = res.events.map(function (e) {
        return '<div class="list-item"><div class="avatar">' + h((e.kind || '?').slice(0, 2)) + '</div>' +
          '<div class="grow"><div class="small">' + h(e.detail || e.kind) + '</div>' +
          '<div class="t-sub">' + h(e.kind) + ' · ' + fmtWhen(e.ts) + '</div></div></div>';
      }).join('');
    });
  }

  function wireDashboard() {
    $$('[data-go]').forEach(function (b) {
      b.onclick = function () { state.view = b.dataset.go; render(); };
    });
    $$('[data-ov-tab]').forEach(function (b) {
      b.onclick = function () {
        RA.ovTab = b.dataset.ovTab || 'today';
        render();
      };
    });
  }

  // ---- Browser: a real Chrome the operator drives, under Overview
  function browserPanel() {
    return '<div class="card browser-card" id="browser-card">' +
      '<div class="card-head"><div><h2>Live browser</h2>' +
      '<div class="card-sub">A real Chrome page. Click anywhere on it to click the site, then just type - your keys go to the page.</div></div>' +
      '<div class="spacer"></div><span class="badge grey" id="browser-state">idle</span>' +
      '<button class="btn sm ghost shrink" id="browser-close">Close browser</button></div>' +
      '<div class="row browser-bar">' +
      '<input type="text" id="browser-url" placeholder="https://example.com" autocomplete="off">' +
      '<button class="btn primary shrink" id="browser-go">Go</button>' +
      '<button class="btn sm ghost shrink" id="browser-back">Back</button>' +
      '<button class="btn sm ghost shrink" id="browser-reload">Reload</button>' +
      '<button class="btn sm ghost shrink" id="browser-show">Open in my browser</button></div>' +
      '<div class="browser-grid">' +
      '<div class="browser-main">' +
      '<div class="browser-shot" id="browser-shot"><div class="empty small">No page open yet. Type a URL and press Go.</div></div>' +
      '<div class="browser-foot small dim"><span id="browser-hint">Click the page to use it, then type. Enter, Tab and Backspace work too.</span>' +
      '<span class="spacer"></span><span id="browser-keys-note"></span></div>' +
      '<input type="text" id="browser-keys" class="browser-keys" autocomplete="off" spellcheck="false" aria-label="Type into the page">' +
      '</div>' +
      '<div class="browser-side"><div class="small dim" id="browser-title">-</div>' +
      '<div class="browser-els" id="browser-els"></div></div></div>' +
      '<div class="browser-log small" id="browser-log"></div>' +
      '</div>';
  }

  function browserNote(text) {
    var log = $('#browser-log');
    if (!log || !text) return;
    var line = document.createElement('div');
    line.className = 'bline';
    line.textContent = '> ' + text;
    log.insertBefore(line, log.firstChild);
    while (log.childNodes.length > 40) log.removeChild(log.lastChild);
  }

  function browserCall(path, body, note) {
    var badge = $('#browser-state');
    if (badge) { badge.textContent = 'working...'; badge.className = 'badge amber'; }
    call(path, body).then(function (res) {
      if (res && res.ok === false && res.error) browserNote(res.error);
      else if (note) browserNote(note);
      renderBrowser(res);
    });
  }

  function renderBrowser(st) {
    var shotBox = $('#browser-shot');
    if (!shotBox) return;
    var badge = $('#browser-state');
    if (!st || st.ok === false) {
      shotBox.innerHTML = '<div class="empty small">' + h((st && st.error) || 'The browser did not answer.') + '</div>';
      if (badge) { badge.textContent = 'error'; badge.className = 'badge red'; }
      return;
    }
    if (badge) {
      badge.textContent = st.idle ? 'idle' : 'live';
      badge.className = 'badge ' + (st.idle ? 'grey' : 'green');
    }
    if (st.typed !== undefined) return;        // a keystroke reply carries no page picture
    var urlBox = $('#browser-url');
    if (urlBox && st.url && document.activeElement !== urlBox) urlBox.value = st.url;
    var titleBox = $('#browser-title');
    if (titleBox) {
      titleBox.innerHTML = st.idle ? 'Nothing open.' :
        '<strong>' + h(st.title || '(no title)') + '</strong><br>' + h(st.url);
    }
    if (st.shot) {
      shotBox.innerHTML = '<img alt="page" src="' + st.shot + '">';
    } else if (st.idle) {
      shotBox.innerHTML = '<div class="empty small">No page open yet. Type a URL and press Go.</div>';
    }
    var els = $('#browser-els');
    if (!els) return;
    if (!st.elements || !st.elements.length) {
      els.innerHTML = st.idle ? '' : '<div class="small dim">No clickable elements found.</div>';
      return;
    }
    els.innerHTML = st.elements.map(function (e) {
      var action = e.action || 'click';
      var field = action === 'type' || action === 'select';
      return '<div class="bel"><span class="tag">' + h(e.tag) + '</span>' +
        '<span class="grow">' + h(e.label || '(no label)') + '</span>' +
        (field ? '<input class="bel-in" data-bel-in="' + e.i + '" placeholder="value">' : '') +
        '<button class="btn sm" data-bel-act="' + action + '" data-bel-idx="' + e.i + '">' +
        (action === 'select' ? 'Select' : field ? 'Type' : 'Click') + '</button></div>';
    }).join('');
    $$('[data-bel-act]').forEach(function (b) {
      b.onclick = function () {
        var i = Number(b.dataset.belIdx);
        var act = b.dataset.belAct;
        var body = { action: act, index: i };
        if (act === 'type' || act === 'select') {
          var inp = $('[data-bel-in="' + i + '"]');
          body.value = inp ? inp.value : '';
          body.submit = false;
        }
        browserCall('/api/browser/act', body, act + ' #' + i);
      };
    });
  }

  function wireBrowser() {
    var go = $('#browser-go');
    var urlBox = $('#browser-url');
    if (go) go.onclick = function () {
      var url = urlBox ? urlBox.value.trim() : '';
      if (!url) return;
      browserCall('/api/browser/open', { url: url }, 'open ' + url);
    };
    if (urlBox) urlBox.onkeydown = function (ev) { if (ev.key === 'Enter' && go) go.click(); };
    var back = $('#browser-back');
    if (back) back.onclick = function () { browserCall('/api/browser/act', { action: 'back' }, 'back'); };
    var reload = $('#browser-reload');
    if (reload) reload.onclick = function () { browserCall('/api/browser/act', { action: 'reload' }, 'reload'); };
    var close = $('#browser-close');
    if (close) close.onclick = function () { browserCall('/api/browser/close', {}, 'browser closed'); };
    var show = $('#browser-show');
    if (show) show.onclick = function () {
      var url = urlBox ? urlBox.value.trim() : '';
      if (!url) { browserNote('Open a page first, then send it to your browser.'); return; }
      call('/api/browser/show', { url: url }).then(function (res) {
        browserNote(res && res.ok ? 'opened in your own browser: ' + url : ((res && res.error) || 'could not open'));
      });
    };
    wirePage();
    browserCall('/api/browser/state', undefined, '');   // GET: the state route takes no body
  }

  // The page picture is the page: a click is a click, and keys go to the site.
  function wirePage() {
    var box = $('#browser-shot');
    var cap = $('#browser-keys');
    if (!box) return;
    box.onclick = function (ev) {
      var img = box.querySelector('img');
      if (!img || ev.target !== img) return;
      var r = img.getBoundingClientRect();
      if (!r.width) return;
      var scale = r.width / 1440;                 // the browser viewport width in webbrowse.py
      var x = Math.round((ev.clientX - r.left) / scale);
      var y = Math.round((ev.clientY - r.top) / scale);
      if (cap) { try { cap.focus({ preventScroll: true }); } catch (e) { cap.focus(); } }
      var note = $('#browser-keys-note');
      if (note) note.textContent = 'click ' + x + ', ' + y;
      browserCall('/api/browser/act', { action: 'mouse', x: x, y: y }, 'click ' + x + ',' + y);
    };
    if (!cap) return;
    var buf = '';
    var flushTimer = null;
    var shotTimer = null;
    function refreshShot() {
      if (shotTimer) clearTimeout(shotTimer);
      shotTimer = setTimeout(function () {
        call('/api/browser/act', { action: 'read' }).then(renderBrowser);
      }, 650);
    }
    function flush() {
      if (flushTimer) { clearTimeout(flushTimer); flushTimer = null; }
      if (!buf) return;
      var text = buf;
      buf = '';
      call('/api/browser/act', { action: 'keys', text: text, key: '' }).then(function (res) {
        if (res && res.ok === false && res.error) browserNote(res.error);
      });
      refreshShot();
    }
    function sendKey(k) {
      flush();
      call('/api/browser/act', { action: 'keys', text: '', key: k }).then(function (res) {
        if (res && res.ok === false && res.error) { browserNote(res.error); return; }
        if (k === 'Enter' || k === 'Tab') refreshShot();
      });
    }
    var SPECIAL = ['Enter', 'Tab', 'Backspace', 'Delete', 'Escape', 'ArrowUp', 'ArrowDown',
                   'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown'];
    cap.onkeydown = function (ev) {
      if (ev.ctrlKey || ev.metaKey || ev.altKey) return;      // leave app shortcuts alone
      var k = ev.key;
      if (SPECIAL.indexOf(k) >= 0) {
        ev.preventDefault();
        sendKey(k);
        return;
      }
      if (k && k.length === 1) {
        ev.preventDefault();
        buf += k;
        if (flushTimer) clearTimeout(flushTimer);
        flushTimer = setTimeout(flush, 220);
      }
    };
    cap.onblur = function () { flush(); };
  }

  // ---- A.I. Operator: the full-access agent that sits above Get set up
  function operatorCard(d) {
    var st = state.operatorStatus || {};
    var ready = !!st.configured;
    var badge = ready ? ((st.provider || 'NVIDIA NIM') + ' - ' + (st.model || ''))
                      : 'checking the NVIDIA connection...';
    return '<div class="card operator" id="operator-card" style="margin-bottom:14px">' +
      '<div class="card-head">' +
      '<div class="op-mark">AI</div>' +
      '<div><h2>A.I. Operator</h2><div class="card-sub">Full user access - the workspace, your files, the terminal and every connected service.</div></div>' +
      '<div class="spacer"></div>' +
      '<span class="badge ' + (ready ? 'green' : 'grey') + '" id="op-status">' + h(badge) + '</span>' +
      '<button class="btn sm ghost" id="op-learn">Learn</button>' +
      '<button class="btn sm ghost" id="op-clear">Clear</button>' +
      '</div>' +
      '<div class="op-log" id="op-log"></div>' +
      '<div class="op-agents" id="op-agents"></div>' +
      '<div class="op-agent-view" id="op-agent-view" style="display:none"></div>' +
      '<div class="op-suggest" id="op-suggest">' +
      ['What should I do today?', 'Find 25 leads for my best offer', 'Check my connections', 'Run the next send', 'Learn from my replies'].map(function (s) {
        return '<button class="chip op-chip" data-op="' + h(s) + '">' + h(s) + '</button>';
      }).join('') +
      '</div>' +
      '<div class="row" style="margin-top:10px">' +
      '<input type="text" id="op-input" placeholder="Tell the operator what to do - it has full access to the workspace and this computer" autocomplete="off">' +
      '<button class="btn primary" id="op-send" style="max-width:96px">Run</button>' +
      '</div>' +
      '<div class="hint small dim" style="margin-top:8px">NVIDIA NIM. It can read and change the workspace, write files, run commands, and use every API key and MCP server in Settings; destructive actions only run when you ask for them.</div>' +
      '</div>';
  }

  // ---- A.I. Operator: standing goals, kept as long-term memory
  var GOAL_BUDGET = 6;

  function operatorGoalsCard() {
    var goals = state.objectives || [];
    var open = goals.filter(function (g) { return g.status !== 'done'; }).length;
    return '<div class="card operator-goals" id="op-goals">' +
      '<div class="card-head"><div><h2>Daily goals</h2>' +
      '<div class="card-sub">Long-term memory - the operator keeps working through these until they are done.</div></div>' +
      '<div class="spacer"></div><span class="badge ' + (open ? 'blue' : 'grey') + '" id="op-goals-count">' +
      open + ' open</span></div>' +
      '<div class="op-goal-list" id="op-goal-list"><div class="small dim">Loading...</div></div>' +
      '<textarea id="op-goal-text" rows="3" placeholder="One goal per line - e.g. Find 25 dental leads in Slovakia, enroll them, then draft the first email"></textarea>' +
      '<div class="row" style="margin-top:8px">' +
      '<button class="btn primary sm" id="op-goal-save">Add goals</button>' +
      '<button class="btn sm" id="op-goal-run-all">Run open goals</button>' +
      '<button class="btn sm ghost" id="op-goal-stop" style="display:' +
      (state.goalsBusy ? '' : 'none') + '">Stop</button>' +
      '</div>' +
      '<div class="hint small dim" id="op-goal-status" style="margin-top:6px">It records its progress after each run, so it picks up where it stopped.</div>' +
      '</div>';
  }

  function renderObjectives() {
    var box = $('#op-goal-list');
    if (!box) return;
    var goals = state.objectives || [];
    if (!goals.length) {
      box.innerHTML = '<div class="op-empty">No goals yet. Write today\'s goals below.</div>';
      return;
    }
    box.innerHTML = goals.map(function (g) {
      var st = g.status || 'open';
      var done = st === 'done';
      var note = String(g.note || '').replace(/^(done|next):\s*/i, '');
      return '<div class="op-goal ' + h(st) + '">' +
        '<div class="op-goal-top"><span class="badge ' + (done ? 'green' : (st === 'active' ? 'amber' : 'grey')) + '">' + h(st) + '</span>' +
        '<div class="grow"><strong>' + h(g.objective) + '</strong>' +
        (note ? '<div class="t-sub">' + h(note.slice(0, 220)) + '</div>' : '') +
        (g.steps ? '<div class="t-sub dim">' + g.steps + ' tool call(s), ' + g.runs + ' run(s)</div>' : '') +
        '</div></div>' +
        '<div class="row" style="margin-top:6px">' +
        (done ? '' : '<button class="btn sm" data-goal-run="' + g.id + '">' + (st === 'active' ? 'Continue' : 'Run') + '</button>') +
        (done ? '<button class="btn sm ghost" data-goal-open="' + g.id + '">Reopen</button>' : '<button class="btn sm ghost" data-goal-done="' + g.id + '">Done</button>') +
        '<button class="btn sm ghost" data-goal-del="' + g.id + '">Remove</button>' +
        '</div></div>';
    }).join('');
    updateGoalsBadge();
  }

  function updateGoalsBadge() {
    var badge = $('#op-goals-count');
    if (!badge) return;
    var open = (state.objectives || []).filter(function (g) { return g.status !== 'done'; }).length;
    badge.textContent = open + ' open';
    badge.className = 'badge ' + (open ? 'blue' : 'grey');
  }

  function loadObjectives() {
    if (!$('#op-goal-list')) return;
    call('/api/operator/objectives').then(function (r) {
      if (!r || !r.ok) {
        var box = $('#op-goal-list');
        if (box) box.innerHTML = '<div class="small dim">' + h((r && r.error) || 'Could not load goals.') + '</div>';
        return;
      }
      state.objectives = r.objectives || [];
      renderObjectives();
    });
  }

  function goalStatus(text, bad) {
    var box = $('#op-goal-status');
    if (!box) return;
    box.textContent = text;
    box.style.color = bad ? 'var(--red)' : '';
  }

  function saveObjectives() {
    var box = $('#op-goal-text');
    if (!box) return;
    var text = box.value.trim();
    if (!text) { goalStatus('Write at least one goal first.', true); return; }
    call('/api/operator/objective/save', { text: text }).then(function (r) {
      if (!r || !r.ok) { goalStatus((r && r.error) || 'Could not save the goals.', true); return; }
      box.value = '';
      state.objectives = r.objectives || [];
      renderObjectives();
      goalStatus(r.added ? r.added + ' goal(s) added.' : 'Those goals are already on the list.');
    });
  }

  function setGoalStatus(id, status) {
    call('/api/operator/objective/update', { id: id, status: status }).then(function (r) {
      if (!r || !r.ok) { goalStatus((r && r.error) || 'Could not update the goal.', true); return; }
      state.objectives = r.objectives || [];
      renderObjectives();
    });
  }

  function removeGoal(id) {
    call('/api/operator/objective/delete', { id: id }).then(function (r) {
      if (!r || !r.ok) { goalStatus((r && r.error) || 'Could not remove the goal.', true); return; }
      state.objectives = r.objectives || [];
      renderObjectives();
    });
  }

  function stopGoals() {
    state.goalsBusy = false;
    var stop = $('#op-goal-stop');
    if (stop) stop.style.display = 'none';
    goalStatus('Stopped. Press Continue on a goal to pick it up again.');
  }

  function runGoalQueue(ids, index, budget) {
    if (!state.goalsBusy) return;
    if (index >= ids.length) {
      state.goalsBusy = false;
      var stop = $('#op-goal-stop');
      if (stop) stop.style.display = 'none';
      goalStatus('Finished this pass. Press Run open goals again to keep going.');
      return;
    }
    var id = ids[index];
    var goal = (state.objectives || []).filter(function (g) { return g.id === id; })[0] || {};
    goalStatus('Working on "' + String(goal.objective || '').slice(0, 70) + '" - step ' +
      (GOAL_BUDGET - budget + 1) + ' of ' + GOAL_BUDGET + '...');
    call('/api/operator/objective/run', { id: id, cycles: 1 }).then(function (r) {
      if (!state.goalsBusy) return;
      if (!r || !r.ok) {
        goalStatus((r && r.error) || 'The operator did not answer.', true);
        state.goalsBusy = false;
        var stop = $('#op-goal-stop');
        if (stop) stop.style.display = 'none';
        return;
      }
      state.objectives = r.objectives || state.objectives;
      renderObjectives();
      if (r.done || budget <= 1) {
        setTimeout(function () { runGoalQueue(ids, index + 1, GOAL_BUDGET); }, 400);
      } else {
        setTimeout(function () { runGoalQueue(ids, index, budget - 1); }, 400);
      }
    });
  }

  function runGoals(ids) {
    if (state.goalsBusy || !ids.length) return;
    state.goalsBusy = true;
    var stop = $('#op-goal-stop');
    if (stop) stop.style.display = '';
    runGoalQueue(ids, 0, GOAL_BUDGET);
  }

  function renderOperatorLog() {
    var log = $('#op-log');
    if (!log) return;
    if (!state.operatorHistory.length) {
      log.innerHTML = '<div class="op-empty">Ask for a campaign, a list, a send or a cleanup - or press ' +
        '<b>What should I do today?</b> The operator reads the workspace first, then acts.</div>';
      return;
    }
    log.innerHTML = state.operatorHistory.map(function (m) {
      if (m.role === 'step') {
        return '<div class="op-step ' + (m.ok ? 'ok' : 'bad') + '">' +
          '<span>' + (m.ok ? 'done' : 'failed') + '</span> ' + h(m.tool) +
          (m.preview ? ' <span class="dim">' + h(m.preview) + '</span>' : '') + '</div>';
      }
      var mine = m.role === 'user';
      return '<div class="op-msg ' + (mine ? 'me' : 'ai') + '">' +
        h(m.content).replace(/\n/g, '<br>') + '</div>';
    }).join('');
    log.scrollTop = log.scrollHeight;
  }

  var agentsTimer = null;

  function renderOperatorAgents(rows) {
    var box = $('#op-agents');
    if (!box) return;
    if (!rows || !rows.length) { box.innerHTML = ''; return; }
    box.innerHTML = '<div class="hint small dim" style="margin-top:8px">Subagents - click one to open its report here, outside the chat</div>' +
      rows.slice(0, 8).map(function (a) {
        var cls = a.status === 'done' ? 'ok' : (a.status === 'failed' ? 'bad' : '');
        return '<div class="op-step ' + cls + '" data-agent="' + a.id + '" style="cursor:pointer">' +
          '<span>' + h(a.status) + '</span> #' + a.id + ' ' + h(String(a.task || '').slice(0, 90)) +
          (a.preview ? ' <span class="dim">' + h(String(a.preview).slice(0, 90)) + '</span>' : '') +
          '</div>';
      }).join('');
  }

  function loadOperatorAgents() {
    call('/api/operator/agents').then(function (r) {
      if (r && r.ok) renderOperatorAgents(r.agents);
    });
  }

  function wireOperator() {
    renderOperatorLog();
    var send = $('#op-send');
    if (send) send.onclick = sendOperator;
    var input = $('#op-input');
    if (input) input.onkeydown = function (e) { if (e.key === 'Enter') sendOperator(); };
    $$('.op-chip').forEach(function (b) {
      b.onclick = function () {
        var box = $('#op-input');
        if (box) box.value = b.dataset.op;
        sendOperator();
      };
    });
    var learn = $('#op-learn');
    if (learn) learn.onclick = function () {
      learn.disabled = true;
      call('/api/operator/learn', {}).then(function (r) {
        learn.disabled = false;
        state.operatorHistory.push({ role: 'assistant',
          content: (r && (r.message || r.error)) || 'No reply.' });
        renderOperatorLog();
      });
    };
    var agentBox = $('#op-agents');
    if (agentBox) agentBox.onclick = function (e) {
      var row = e.target.closest('[data-agent]');
      if (!row) return;
      call('/api/operator/agent/read', { id: Number(row.dataset.agent) }).then(function (r) {
        if (!r || !r.ok) return;
        var a = r.agent || {};
        var view = $('#op-agent-view');
        if (!view) return;
        view.style.display = '';
        view.innerHTML = '<div class="op-agent-head"><span>Subagent #' + h(String(a.id)) + ' - ' +
          h(String(a.status || '')) + '</span><button class="btn sm ghost" id="op-agent-close">Hide</button></div>' +
          '<div class="op-agent-task">' + h(String(a.task || '')) + '</div>' +
          '<pre class="op-agent-body">' + h(String(a.result || '(no result yet)')) + '</pre>';
        var close = $('#op-agent-close');
        if (close) close.onclick = function () { view.style.display = 'none'; view.innerHTML = ''; };
      });
    };
    loadOperatorAgents();
    if (agentsTimer) clearInterval(agentsTimer);
    agentsTimer = setInterval(function () {
      if (!$('#op-agents')) { clearInterval(agentsTimer); agentsTimer = null; return; }
      loadOperatorAgents();
    }, 5000);
    var clear = $('#op-clear');
    if (clear) clear.onclick = function () {
      state.operatorHistory = [];
      renderOperatorLog();
    };
    var goalSave = $('#op-goal-save');
    if (goalSave) goalSave.onclick = saveObjectives;
    var goalRunAll = $('#op-goal-run-all');
    if (goalRunAll) goalRunAll.onclick = function () {
      var ids = (state.objectives || []).filter(function (g) { return g.status !== 'done'; })
        .map(function (g) { return g.id; });
      if (!ids.length) { goalStatus('No open goals - add one first.', true); return; }
      runGoals(ids);
    };
    var goalStop = $('#op-goal-stop');
    if (goalStop) goalStop.onclick = stopGoals;
    var goalList = $('#op-goal-list');
    if (goalList) goalList.onclick = function (e) {
      var b = e.target.closest('button');
      if (!b) return;
      if (b.dataset.goalRun) runGoals([Number(b.dataset.goalRun)]);
      else if (b.dataset.goalDone) setGoalStatus(Number(b.dataset.goalDone), 'done');
      else if (b.dataset.goalOpen) setGoalStatus(Number(b.dataset.goalOpen), 'open');
      else if (b.dataset.goalDel) removeGoal(Number(b.dataset.goalDel));
    };
    loadObjectives();
    if (!state.operatorStatus) {
      call('/api/operator/status').then(function (r) {
        if (!r || !r.ok) return;
        state.operatorStatus = r;
        var badge = $('#op-status');
        if (!badge) return;
        badge.className = 'badge ' + (r.configured ? 'green' : 'amber');
        badge.textContent = r.configured
          ? ((r.provider || 'NVIDIA NIM') + ' - ' + (r.model || '')) : 'no NVIDIA key';
      });
    }
  }

  function sendOperator() {
    if (state.operatorBusy) return;
    var input = $('#op-input');
    if (!input) return;
    var message = input.value.trim();
    if (!message) return;
    input.value = '';
    state.operatorHistory.push({ role: 'user', content: message });
    renderOperatorLog();
    state.operatorBusy = true;
    var btn = $('#op-send');
    if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spin"></span>'; }
    var log = $('#op-log');
    if (log) {
      var wait = document.createElement('div');
      wait.className = 'op-step';
      wait.id = 'op-wait';
      wait.innerHTML = '<span class="spin"></span> working - it runs the tools first, then writes the answer; a long briefing can take a few minutes';
      log.appendChild(wait);
      log.scrollTop = log.scrollHeight;
    }
    call('/api/operator', {
      message: message,
      history: state.operatorHistory.slice(0, -1).slice(-10)
    }).then(function (r) {
      var wait = $('#op-wait');
      if (wait) wait.remove();
      state.operatorBusy = false;
      if (btn) { btn.disabled = false; btn.textContent = 'Run'; }
      if (!r || !r.ok) {
        state.operatorHistory.push({ role: 'assistant', content: (r && r.error) || 'The operator did not answer.' });
      } else {
        (r.steps || []).forEach(function (s) {
          state.operatorHistory.push({ role: 'step', tool: s.tool, ok: s.ok, preview: s.preview });
        });
        state.operatorHistory.push({ role: 'assistant', content: r.answer || '(no answer)' });
      }
      renderOperatorLog();
      loadOperatorAgents();
      if (r && r.ok && (r.steps || []).length) setTimeout(function () { refresh(); }, 500);
    });
  }

  // ---- leads
  function leadFilterOptions(items, current, anyLabel) {
    return '<option value="">' + h(anyLabel) + '</option>' + (items || []).map(function (value) {
      return '<option value="' + h(value) + '"' + (value === current ? ' selected' : '') + '>' +
        h(value) + '</option>';
    }).join('');
  }

  function leadFilterField(label, id, value, placeholder) {
    return '<div class="field"><label>' + h(label) + '</label>' +
      '<input type="text" id="' + id + '" value="' + h(value || '') + '" placeholder="' +
      h(placeholder || '') + '"></div>';
  }

  function leadFilterPanel(facets, f) {
    var sizes = (facets.sizes || []).map(function (value) {
      return '<option value="' + h(value) + '"' + (f.company_size === value ? ' selected' : '') +
        '>' + h(value) + '</option>';
    }).join('');
    return '<div class="sep"></div><div class="grid cols-4" style="gap:12px">' +
      '<div class="field"><label>Country</label><select id="f-country">' +
      leadFilterOptions(facets.countries, f.country, 'Any country') + '</select></div>' +
      '<div class="field"><label>Source</label><select id="f-source">' +
      leadFilterOptions(facets.sources, f.source, 'Any source') + '</select></div>' +
      '<div class="field"><label>Company size</label><select id="f-size">' +
      '<option value="">Any size</option>' + sizes +
      '<option value="unknown"' + (f.company_size === 'unknown' ? ' selected' : '') +
      '>unknown</option></select></div>' +
      leadFilterField('Location (city or country)', 'f-location', f.location,
                      'e.g. Bratislava') +
      leadFilterField('Job title', 'f-title', f.title, 'e.g. marketing') +
      leadFilterField('Industries - any of', 'f-industry', f.industry,
                      'e.g. saas, manufacturing') +
      leadFilterField('Must have industries - all of', 'f-must', f.must_industry,
                      'e.g. manufacturing') +
      leadFilterField('Technologies - any of', 'f-tech', f.technologies,
                      'e.g. shopify, wordpress') +
      '</div>' +
      '<div class="toolbar" style="margin:12px 0 0">' +
      '<button class="btn primary" id="lead-apply-filters">Apply filters</button>' +
      '<span class="small dim" id="lead-apply-hint">A comma separates several values. ' +
      'The list updates when you press Apply.</span>' +
      '<div class="spacer" style="flex:1"></div>' +
      '<button class="btn sm ghost" data-act="lead-clear">Clear filters</button></div>';
  }

  function wireLeads() {
    var view = $('#view');
    if (!view || view.dataset.dropWired) return;
    view.dataset.dropWired = '1';
    view.ondragover = function (e) { e.preventDefault(); };
    view.ondrop = function (e) {
      if (!e.dataTransfer || !e.dataTransfer.files.length) return;
      e.preventDefault();
      importModal(e.dataTransfer.files[0]);
    };
  }

  function leadCleanModal() {
    var q = state.leads;
    openModal({
      title: 'Clean the list',
      subtitle: num(q.dropped) + ' quarantined - kept whole, and they can be allowed back',
      wide: true,
      body: '<div class="small dim">Removes leads that can never start a conversation: a gmail, ' +
        'yahoo or other private mailbox with no website or own domain behind it (a company ' +
        'name, an industry, a job title or a city alone does not count - so a personal ' +
        'address in a government or fishery import goes), an address that is not an address, ' +
        'and rows with no email, company, site or phone at all. A gmail lead that names a ' +
        'website stays. Removed leads are kept whole in a quarantine and can be allowed ' +
        'back.</div>' +
        '<div class="toolbar" style="margin:14px 0 0">' +
        '<button class="btn sm" data-act="lead-clean" data-dry="1">Preview</button>' +
        '<button class="btn sm primary" data-act="lead-clean" data-dry="0">Clean</button>' +
        '<div class="spacer" style="flex:1"></div>' +
        '<button class="btn sm ghost" data-act="lead-restore">Allow them back</button>' +
        '</div><div data-live="leads_clean_all"></div>',
      onMount: function () { paintJobLive(); }
    });
  }

  function bareDomainsModal() {
    openModal({
      title: 'Bare domains',
      subtitle: 'Rows that hold a domain and nothing else - export them, then clear them out',
      wide: true,
      body: '<div class="small dim">These are the leads with no email, no company, no website ' +
        'and no phone behind them - only a domain. They cannot start a conversation, but the ' +
        'domain is what an enrichment pass outside the app wants. The export writes one line ' +
        'per domain and changes nothing: a CSV has a hits column (how many rows carried that ' +
        'domain), a TXT is just the domains. Export and delete writes the whole file first and ' +
        'removes the rows only once it is complete; they are kept in the quarantine whole, so ' +
        '"Allow them back" returns them.</div>' +
        '<div class="toolbar" style="margin:14px 0 0">' +
        '<button class="btn sm" data-act="lead-bare" data-fmt="csv" data-remove="0">Export to CSV</button>' +
        '<button class="btn sm" data-act="lead-bare" data-fmt="txt" data-remove="0">Export to TXT</button>' +
        '<div class="spacer" style="flex:1"></div>' +
        '<button class="btn sm danger" data-act="lead-bare" data-fmt="csv" data-remove="1">Export and delete</button>' +
        '</div>' +
        '<label class="small dim" style="display:flex;gap:8px;align-items:center;margin-top:10px">' +
        '<input type="checkbox" id="bare-keep" checked> keep a copy in the quarantine, so ' +
        'Allow them back returns them (clear it when disk is short - then they are gone for good)</label>' +
        '<div data-live="leads_bare"></div>' +
        '<div class="small dim mt">The file lands in data/bare_domains/ and shows up on the ' +
        'Results tab. Run the export once to see the count and the file, then run it with ' +
        'delete. A cancelled run leaves the list as it was, and a run that runs low on disk ' +
        'stops before it fills the drive.</div>',
      onMount: function () { paintJobLive(); }
    });
  }

  function osmModal() {
    var found = state.osm || {};
    openModal({
      title: 'Find local businesses (OpenStreetMap)',
      subtitle: 'Free, no key, data ODbL',
      wide: true,
      body: '<div class="grid cols-3">' +
        '<div class="field"><label>What to look for</label>' +
        '<input id="osm-text" placeholder="roofers in Slovakia, dentists, Bratislava, yoga studio"></div>' +
        '<div class="field"><label>Where (optional)</label>' +
        '<input id="osm-area" placeholder="country, region or city"></div>' +
        '<div class="field"><label>How many</label>' +
        '<input type="number" id="osm-limit" value="200" min="5" max="1000"></div>' +
        '</div>' +
        '<div class="toolbar" style="margin-top:10px">' +
        '<button class="btn primary" data-act="osm-search">Find businesses</button>' +
        '<button class="btn" data-act="osm-import">Import the ones with a contact</button></div>' +
        '<div id="osm-result" class="small dim mt">' +
        (found.category ? osmSummary(found) : 'Any trade or business type works - an unknown ' +
          'term is matched against the name/craft/shop tags, and the answer is cached.') +
        '</div>' +
        '<div class="small dim mt">Data &copy; OpenStreetMap contributors, ODbL. Emailing people ' +
        'found this way is your GDPR call.</div>'
    });
  }

  // ---- find clients: a domain in, the companies that need it out
  function findChips(list, act) {
    return (list || []).map(function (v) {
      return '<span class="chip" data-act="' + act + '" data-v="' + h(v) +
        '" title="Click to remove">' + h(v) + ' &times;</span>';
    }).join('');
  }

  function viewFind(d) {
    var f = state.find;
    var db = f.db || {};
    var html = pageHead('Find clients',
      'Pick what you sell. It shows the companies stored on this computer that already ' +
      'fit that offer - or paste a website and it works the profile out for you.',
      (f.brief || f.offer) ? '<button class="btn" data-act="find-reset">Start over</button>' : '');

    if (db.exists === false) {
      return html + '<div class="callout"><strong>The company database is not there.</strong> ' +
        'Put icp_exports.duckdb in <span class="mono">data/icp_exports/</span>, then reopen this page.' +
        '<div class="small dim" style="margin-top:6px">' + h(db.path || '') + '</div></div>';
    }

    html += '<div class="card">' +
      '<div class="card-head"><h2><span class="step-chip">1</span>What you sell</h2>' +
      '<div class="spacer"></div><span class="small dim">' + num(db.rows || 0) + ' rows - ' +
      num(db.domains || 0) + ' companies' + (db.size_gb ? ' - ' + db.size_gb + ' GB' : '') + '</span></div>' +
      findOffers(f) +
      '<div class="find-or">or read a website</div>' +
      '<div class="row"><div class="field grow"><label>Domain</label>' +
      '<input id="find-domain" placeholder="yourcompany.com" autocomplete="off" value="' + h(f.domain) + '"></div>' +
      '<div style="align-self:flex-end"><button class="btn" data-act="find-run"' +
      (f.busy ? ' disabled' : '') + '>' + (f.busy ? 'Working...' : 'Read the site') +
      '</button></div></div>';
    if (f.error) html += '<div class="small err" style="margin-top:8px">' + h(f.error) + '</div>';
    html += '</div>';

    if (f.offer) {
      var o = findOffer(f, f.offer);
      html += '<div class="card" style="margin-top:14px">' +
        '<div class="card-head"><h2><span class="step-chip">2</span>' + h(f.offer) + '</h2>' +
        '<div class="spacer"></div><span class="badge green">matched to this offer</span></div>' +
        (o && o.description ? '<div class="small" style="margin-bottom:10px">' + h(o.description) + '</div>' : '') +
        '<div class="row"><div class="field"><label>Company size</label><select id="find-size">' +
        [['', 'Any size'], ['small', 'Small (1-50)'], ['mid', 'Mid (50-500)'], ['large', 'Large (500+)']]
          .map(function (x) {
            return '<option value="' + x[0] + '"' + ((f.brief.size || '') === x[0] ? ' selected' : '') +
              '>' + x[1] + '</option>';
          }).join('') + '</select></div>' +
        '<div class="field grow"><label>Country (blank = worldwide)</label>' +
        '<input id="find-country" placeholder="e.g. United States" value="' + h(f.brief.country || '') + '"></div></div>' +
        '<div class="toolbar"><button class="btn primary" data-act="find-search"' +
        (f.busy ? ' disabled' : '') + '>' + (f.busy ? 'Searching...' : 'Find the leads') + '</button>' +
        '<span class="small dim">' + (f.searched ? num(f.total) + ' companies match' : '') + '</span></div>' +
        '<div class="toolbar find-actions">' +
        '<button class="btn sm" data-act="find-scan"' +
        (f.scan && f.scan.status === 'running' ? ' disabled' : '') + '>' +
        (f.scan && f.scan.status === 'running' ? 'Scanning...' : 'Scan files for leads') + '</button>' +
        '<button class="btn sm" data-act="find-verify"' + (f.items.length ? '' : ' disabled') + '>' +
        (f.verify && f.verify.busy ? 'Verifying...' : 'Verify emails') + '</button>' +
        '<button class="btn sm primary" data-act="find-auto"' + (f.items.length ? '' : ' disabled') +
        '>Start the automatic system</button>' +
        '<span class="small dim">Scan any CSV, Excel, JSON, Parquet, DuckDB or SQLite file for this offer.</span>' +
        '</div>' + findFlowStrip(f) + '</div>';

      if (f.searched) html += findTable(f);
      return html;
    }

    if (!f.brief) {
      return html + '<div class="empty" style="margin-top:18px"><div class="big">Pick one above.</div>' +
        '<p class="small dim">Every offer in Radar already has its buyers scored in this database. ' +
        'Click an offer to see the companies that fit it, with the contact and the reason.</p></div>';
    }

    var b = f.brief;
    html += '<div class="card" style="margin-top:14px">' +
      '<div class="card-head"><h2><span class="step-chip">2</span>Who needs it</h2><div class="spacer"></div>' +
      '<span class="badge ' + (b.source === 'llm' ? 'green' : 'grey') + '">' +
      (b.source === 'llm' ? 'written by your LLM' : 'drafted from the site') + '</span></div>' +
      '<div class="small" style="margin-bottom:10px">' +
      h(b.summary || 'No description on the site - describe the product yourself.') + '</div>' +
      '<div class="field"><label>Buyer industries - click one to remove</label><div class="merge-chips">' +
      (findChips(b.industries, 'find-del-ind') || '<span class="small dim">none yet - add one below</span>') + '</div>' +
      '<div class="row" style="margin-top:8px"><input id="find-industry" class="grow" ' +
      'placeholder="add an industry, e.g. real estate" autocomplete="off">' +
      '<button class="btn sm shrink" data-act="find-add-ind">Add</button></div></div>' +
      '<div class="field"><label>Contact roles - the titles it looks for</label><div class="merge-chips">' +
      (findChips(b.roles, 'find-del-role') || '<span class="small dim">any</span>') + '</div></div>' +
      '<div class="row"><div class="field"><label>Company size</label><select id="find-size">' +
      [['', 'Any size'], ['small', 'Small (1-50)'], ['mid', 'Mid (50-500)'], ['large', 'Large (500+)']]
        .map(function (o) {
          return '<option value="' + o[0] + '"' + ((b.size || '') === o[0] ? ' selected' : '') + '>' + o[1] + '</option>';
        }).join('') + '</select></div>' +
      '<div class="field grow"><label>Country (blank = worldwide)</label>' +
      '<input id="find-country" placeholder="e.g. United States" value="' + h(b.country || '') + '"></div></div>' +
      '<div class="field"><label>Narrow it down - words that appear on a buyer\'s own site</label>' +
      '<div class="merge-chips">' + (findChips(b.keywords, 'find-del-kw') || '<span class="small dim">none</span>') + '</div>' +
      '<div class="row" style="margin-top:8px"><input id="find-kw" class="grow" ' +
      'placeholder="add a word, e.g. survey" autocomplete="off">' +
      '<button class="btn sm shrink" data-act="find-add-kw">Add</button></div></div>' +
      '<div class="toolbar"><button class="btn primary" data-act="find-search"' +
      (f.busy ? ' disabled' : '') + '>' + (f.busy ? 'Searching...' : 'Search the database') + '</button>' +
      '<span class="small dim">' +
      (!(b.industries || []).length && !(b.keywords || []).length
        ? 'Add an industry or a word first'
        : (f.searched ? num(f.total) + ' companies match' : '')) + '</span></div></div>';

    if (!f.searched) return html;
    return html + findTable(f);
  }

  function findOffers(f) {
    var list = f.offers || [];
    if (!list.length) return '<div class="small dim">Reading your offers...</div>';
    return '<div class="find-offers">' + list.map(function (o) {
      return '<button class="find-offer' + (f.offer === o.name ? ' on' : '') +
        '" data-act="find-offer" data-v="' + h(o.name) + '">' +
        '<span class="find-offer-name">' + h(o.name) + '</span>' +
        '<span class="find-offer-n">' + (o.in_db ? num(o.qualified) + ' leads fit' : 'not in the database') +
        '</span></button>';
    }).join('') + '</div>';
  }

  function findOffer(f, name) {
    var list = f.offers || [];
    for (var i = 0; i < list.length; i++) {
      if (list[i].name === name) return list[i];
    }
    return null;
  }

  function findTable(f) {
    var html = '<div class="card" style="margin-top:14px;padding:0">' +
      '<div class="toolbar" style="padding:12px 14px;margin:0;border-bottom:1px solid var(--line);flex-wrap:wrap;gap:8px">' +
      '<h2 style="margin:0;font-size:15px"><span class="step-chip">3</span>Companies</h2>' +
      '<span class="small dim">' + num(f.total) + ' match - showing ' + f.items.length +
      ' - ' + num(f.took) + ' ms</span><div class="spacer"></div>' +
      '<button class="btn sm" data-act="find-import"' + (f.items.length ? '' : ' disabled') +
      '>Add these to Leads</button>' +
      (f.offset + f.items.length < f.total ? '<button class="btn sm" data-act="find-more">More</button>' : '') +
      '</div>';
    if (!f.items.length) {
      return html + '<div class="empty"><div class="big">No company matched</div>' +
        '<p class="small dim">Remove a filter, or widen the size.</p></div></div>';
    }
    html += '<div class="table-wrap"><table><thead><tr><th>Company</th><th>Industry</th>' +
      '<th>Size</th><th>Country</th><th>Contact</th><th>Why it fits</th></tr></thead><tbody>' +
      f.items.map(function (it) {
        return '<tr><td><div class="t-email">' +
          (it.rank ? '<span class="fit-rank" title="Fit score">' + it.rank.toFixed(1) + '</span>' : '') +
          h(it.company) + '</div>' +
          '<div class="t-sub"><a href="' + h(it.website) + '" target="_blank" rel="noopener">' +
          h(it.domain) + '</a></div></td>' +
          '<td class="small">' + h(it.industry || '-') + '</td>' +
          '<td class="small">' + h(findSize(it.company_size)) + '</td>' +
          '<td class="small">' + h(it.country || '-') + '</td>' +
          '<td><div class="t-email">' + h(it.contact || '-') + '</div>' +
          '<div class="t-sub">' + h(it.title || '') + '</div>' +
          (it.email ? '<div class="t-sub mono">' + h(it.email) + '</div>' : '') +
          (it.verify_status ? '<div class="t-sub" title="' + h(it.verify_detail || '') + '">' +
            verifyBadge(it.verify_status) + '</div>' : '') + '</td>' +
          '<td class="small find-why"><span title="' + h(it.why || '') + '">' +
          h(it.why || '') + '</span>' +
          (it.blockers ? '<span class="blocker">' + h(it.blockers) + '</span>' : '') + '</td></tr>';
      }).join('') + '</tbody></table></div>';
    return html + '</div>';
  }

  function findSize(value) {
    if (!value) return '-';
    return /^[0-9]+$/.test(value) ? num(value) + ' emp' : value;
  }

  function findVerifyActions(f) {
    var valid = 0, invalid = 0, missing = 0;
    (f.items || []).forEach(function (it) {
      if (it.verify_status === 'valid') valid++;
      if (it.verify_status === 'invalid') invalid++;
      if (!it.email) missing++;
    });
    var need = invalid + missing;
    var r = f.recover || {};
    var html = '<div class="find-flow">' +
      '<span class="small dim">Work the verified list:</span>' +
      '<button class="btn sm primary" data-act="find-send-valid"' + (valid ? '' : ' disabled') +
      '>Send ' + num(valid) + ' valid to the automatic system</button>' +
      '<button class="btn sm" data-act="find-recover"' +
      (need && r.status !== 'running' ? '' : ' disabled') + '>Find emails from websites (' +
      num(need) + ')</button>';
    if (r.status === 'running') {
      html += '<span class="small dim">reading ' + num(r.checked || 0) + ' of ' +
        num(r.total || need) + ' sites' + (r.stage ? ' - ' + h(r.stage) : '') + '</span>';
    } else if (r.status === 'done') {
      html += '<span class="small">recovered ' + num(r.found || 0) + ' of ' +
        num(r.total || need) + (r.note ? ' - ' + h(r.note) : '') + '</span>';
    } else if (r.status === 'error') {
      html += '<span class="small err">' + h(r.error || 'The lookup failed.') + '</span>';
    }
    return html + '</div>';
  }

  function findFlowStrip(f) {
    var out = '';
    var s = f.scan;
    if (s) {
      out += '<div class="find-flow">' +
        '<span class="badge ' + (s.status === 'done' ? 'green' : s.status === 'error' ? 'red' : 'amber') +
        '">' + h(s.status === 'running' ? 'scanning' : s.status) + '</span>' +
        '<span class="small">' + num(s.scanned || 0) + ' rows read - ' +
        num(s.matched || 0) + ' leads found' +
        (s.files && s.files.length ? ' in ' + s.files.length + ' file' + (s.files.length === 1 ? '' : 's') : '') +
        (s.note ? ' - ' + h(s.note) : '') + (s.error ? ' - ' + h(s.error) : '') + '</span>' +
        (s.status === 'running' ? '<span class="small dim">reading...</span>' : '') +
        '</div>';
    }
    if (f.verify) {
      out += '<div class="find-flow">' +
        '<span class="badge ' + (f.verify.busy ? 'amber' : 'green') + '">' +
        (f.verify.busy ? 'checking' : 'verified') + '</span>' +
        '<span class="small">' + num(f.verify.valid || 0) + ' valid, ' +
        num(f.verify.risky || 0) + ' risky, ' + num(f.verify.invalid || 0) + ' invalid</span></div>';
      if (!f.verify.busy) out += findVerifyActions(f);
    }
    if (f.auto && f.auto.data) {
      var a = f.auto.data;
      var j = a.job || {};
      var status = j.status || 'ready';
      out += '<div class="find-flow auto">' +
        '<span class="badge ' + (status === 'error' ? 'red' : status === 'running' ? 'amber' : 'green') +
        '">' + h(status === 'running' ? (j.stage || 'starting') : status) + '</span>' +
        '<span class="small">' + num((a.soldiers || []).length) + ' mailboxes - ' +
        num((a.counts || {}).waiting || 0) + ' waiting - ' +
        num((a.drafts || {}).pending || 0) + ' drafts - ' +
        num((a.drafts || {}).approved || 0) + ' ready - ' +
        num(a.sent || 0) + ' sent - ' + num(a.replies || 0) + ' replies</span>' +
        (j.error ? '<span class="small err">' + h(j.error) + '</span>' : '') +
        (j.tick && j.tick.notes && j.tick.notes.length
          ? '<span class="small dim">' + h(j.tick.notes.join(' ')) + '</span>' : '') +
        '<span class="small dim">' + (a.army && a.army.review_first
          ? 'Drafts wait for review.' : 'Auto-send is on for all agents.') +
        ' Replies are checked every 10 minutes.</span>' +
        '<a class="btn sm ghost" href="#army">Open agents</a>' +
        '<button class="btn sm ghost" data-act="find-auto-refresh">Refresh</button></div>';
    }
    return out;
  }

  function viewLeads(d) {
    var q = state.leads;
    var f = q.filters || {};
    var facets = q.facets || { countries: [], sources: [], sizes: [] };
    var active = LEAD_FILTER_KEYS.filter(function (key) { return f[key]; }).length;
    var html = pageHead('Leads',
      '<span id="lead-total">' + num(q.total) + ' contacts in this workspace.</span>',
      '<button class="btn" data-act="lead-clean-open">Clean the list</button>' +
      '<button class="btn" data-act="osm-open">Find businesses (OSM)</button>' +
      '<button class="btn" data-act="export">Export CSV</button>' +
      '<button class="btn" data-act="export-parquet">Export Parquet</button>' +
      '<button class="btn" data-act="export-duckdb">Export DuckDB</button>' +
      '<button class="btn" data-act="bulk-data">Bulk data</button>' +
      '<button class="btn" data-act="linkedin-data">LinkedIn data</button>' +
      '<button class="btn primary" data-act="add-lead">Add lead</button>');


    html += '<div class="card" id="contacts-import" style="margin-bottom:12px">' +
      '<div class="card-head"><h2>Import contacts</h2><div class="spacer"></div>' +
      '<span class="small dim">CSV · XLSX · JSON · Parquet · DuckDB · SQLite</span></div>' +
      '<div class="row" style="align-items:center;gap:12px">' +
      '<div class="grow small dim">Drop a file anywhere on this page, or press Import contacts. ' +
      'Every row in the file is read; a run that stops continues from where it stopped.</div>' +
      '<button class="btn primary" data-act="import">Import contacts</button></div></div>';


    html += '<div class="card tight"><div class="toolbar" style="margin:0">' +
      '<div class="search grow"><span class="s-ico">' + ICONS.search + '</span>' +
      '<input type="search" id="lead-search" placeholder="Search name, company, email or description" value="' +
      h(q.q) + '"></div>' +
      '<select id="lead-status" style="max-width:150px">' +
      ['', 'new', 'contacted', 'replied', 'interested', 'won', 'lost', 'bounced', 'unsubscribed']
        .map(function (s) {
          return '<option value="' + s + '"' + (q.status === s ? ' selected' : '') + '>' +
            (s ? s[0].toUpperCase() + s.slice(1) : 'All statuses') + '</option>';
        }).join('') + '</select>' +
      '<select id="lead-sort" style="max-width:160px">' + LEAD_SORTS.map(function (sort) {
        return '<option value="' + sort.key + '"' +
          ((f.sort || 'newest') === sort.key ? ' selected' : '') + '>' + h(sort.label) +
          '</option>';
      }).join('') + '</select>' +
      '<button class="btn sm' + (active ? ' primary' : '') + '" id="lead-filter-toggle">Filters' +
      (active ? ' (' + active + ')' : '') + '</button>' +
      '<button class="btn sm" data-act="verify">Verify emails</button>' +
      '</div>' +
      '<div class="lead-progress" id="lead-progress" hidden><div class="fill"></div></div>' +
      '<div class="small dim" id="lead-load-status"></div>' +
      (q.showFilters ? leadFilterPanel(facets, leadFilterPending(f)) : '') + '</div>';

    html += '<div id="lead-table" class="mt">' +
      ((state.leads.items && state.leads.items.length) ? leadsTableHtml() : '') + '</div>';
    return html;
  }

  function leadsTableHtml() {
    var q = state.leads;
    if (!q.items.length) {
      return '<div class="card"><div class="empty"><div class="big">No leads match</div>' +
        '<p>Nothing under these filters. Clear them, or import a file - an email is welcome but ' +
        'not required.</p><button class="btn primary" data-act="import">Import a file</button> ' +
        '<button class="btn" data-act="lead-clear">Clear filters</button></div></div>';
    }
    var html = '<div class="card tight" style="padding:0">' +
      '<div class="toolbar" style="padding:10px 12px;margin:0;border-bottom:1px solid var(--line)">' +
      '<label class="check"><input type="checkbox" id="sel-all"> Select page</label>' +
      '<span class="small dim" id="sel-count">' + state.selection.size + ' selected</span>' +
      '<div class="spacer" style="flex:1"></div>' +
      '<button class="btn sm" data-act="enroll-sel">Enroll selected</button>' +
      '<button class="btn sm danger" data-act="delete-sel">Delete</button>' +
      '</div><div class="table-wrap"><table><thead><tr>' +
      '<th style="width:30px"></th><th>Lead</th><th>Company</th><th>Industry</th><th>Size</th>' +
      '<th>Status</th><th>Verified</th><th>Last contact</th><th></th></tr></thead><tbody>' +
      q.items.map(function (l) {
        return '<tr data-lead="' + l.id + '">' +
          '<td><input type="checkbox" class="row-sel" data-id="' + l.id + '"' +
          (state.selection.has(l.id) ? ' checked' : '') + '></td>' +
          '<td><div class="t-email">' + h(l.email || l.company || '—') +
          (l.email ? '' : ' <span class="badge grey">no email</span>') + '</div>' +
          '<div class="t-sub">' + h([l.first_name, l.last_name].filter(Boolean).join(' ') ||
            (l.email ? '—' : (l.title || ''))) + '</div></td>' +
          '<td>' + (l.email
            ? '<div>' + h(l.company || '—') + '</div><div class="t-sub">' +
              h([l.title, l.city].filter(Boolean).join(' · ') || l.domain || '') + '</div>'
            : '<div class="small">' + h((l.description || '—').slice(0, 80)) + '</div>' +
              '<div class="t-sub">' + h(l.domain || '') + '</div>') + '</td>' +
          '<td class="small">' + h((l.industry || '—').slice(0, 70)) + '</td>' +
          '<td class="small dim nowrap">' + h(l.company_size || '—') + '</td>' +
          '<td>' + statusBadge(l.status) + '</td>' +
          '<td>' + verifyBadge(l.verify_status) + '</td>' +
          '<td class="small dim nowrap">' + fmtDate(l.last_contact_ts) + '</td>' +
          '<td class="right nowrap"><button class="btn sm ghost" data-edit="' + l.id +
          '">Edit</button></td></tr>';
      }).join('') + '</tbody></table></div></div>';

    html += '<div class="toolbar mt"><span class="small dim">Page ' + q.page + ' of ' + q.pages +
      ' · ' + num(q.total) + ' matching</span>' +
      '<div class="spacer" style="flex:1"></div>' +
      '<button class="btn sm" data-page="prev"' + (q.page <= 1 ? ' disabled' : '') +
      '>Previous</button>' +
      '<button class="btn sm" data-page="next"' + (q.page >= q.pages ? ' disabled' : '') +
      '>Next</button></div>';
    return html;
  }

  function wireLeadTable() {
    var all = $('#sel-all');
    if (all) all.onchange = function () {
      state.leads.items.forEach(function (l) {
        if (all.checked) state.selection.add(l.id); else state.selection.delete(l.id);
      });
      render();
    };
    $$('.row-sel').forEach(function (cb) {
      cb.onchange = function () {
        var id = Number(cb.dataset.id);
        if (cb.checked) state.selection.add(id); else state.selection.delete(id);
        var counter = $('#sel-count');
        if (counter) counter.textContent = state.selection.size + ' selected';
      };
    });
    $$('[data-edit]').forEach(function (button) {
      button.onclick = function () { editLead(Number(button.dataset.edit)); };
    });
    $$('[data-page]').forEach(function (button) {
      button.onclick = function () {
        state.leads.page += button.dataset.page === 'next' ? 1 : -1;
        state.selection.clear();
        loadLeads();
      };
    });
  }

  function wireLeads() {
    var q = state.leads;
    var search = $('#lead-search');
    if (search) {
      var timer;
      search.oninput = function () {
        clearTimeout(timer);
        timer = setTimeout(function () {
          q.q = search.value;
          q.page = 1;
          state.selection.clear();   // ticks on rows that are no longer listed must not act on them
          loadLeads();
        }, 260);
      };
    }
    var status = $('#lead-status');
    if (status) status.onchange = function () {
      q.status = status.value;
      q.page = 1;
      state.selection.clear();
      loadLeads();
    };
    var sort = $('#lead-sort');
    if (sort) sort.onchange = function () {
      q.filters.sort = sort.value;
      q.page = 1;
      loadLeads();
    };
    var toggle = $('#lead-filter-toggle');
    if (toggle) toggle.onclick = function () {
      q.showFilters = !q.showFilters;
      render();
    };
    q.pending = q.pending || {};
    Object.keys(LEAD_FILTER_FIELDS).forEach(function (id) {
      var el = $('#' + id);
      if (!el) return;
      var key = LEAD_FILTER_FIELDS[id];
      var changed = function () {
        q.pending[key] = el.value;
        paintLeadFilterDirty();
      };
      el.oninput = changed;
      el.onchange = changed;
      el.onkeydown = function (event) {
        if (event.key === 'Enter') {
          event.preventDefault();
          applyLeadFilters();
        }
      };
    });
    var applyButton = $('#lead-apply-filters');
    if (applyButton) applyButton.onclick = applyLeadFilters;
    paintLeadFilterDirty();
    wireLeadTable();
  }

  // ---- domains
  function loadDomains() {
    var q = state.domains;
    return call('/api/domain/list?page=' + q.page + '&per=50&q=' + encodeURIComponent(q.q) +
                '&source=' + encodeURIComponent(q.source)).then(function (res) {
      if (res.ok) {
        q.items = res.domains || [];
        q.total = res.total;
        q.pages = res.pages;
        q.stats = res.stats;
        q.sources = res.sources || [];
        var nav = $('#nav-domains');
        if (nav) nav.textContent = num(res.stats.total);
      }
      if (state.view === 'domains') render();
    });
  }

  function ccDate(stamp) {
    var value = String(stamp || '');
    if (value.length < 8) return '—';
    return value.slice(0, 4) + '-' + value.slice(4, 6) + '-' + value.slice(6, 8);
  }

  function osmSummary(r) {
    if (!r || !r.ok) return '';
    return '<div class="small"><b>' + num(r.total) + '</b> businesses · <b>' +
      num(r.with_email) + '</b> with an email · <b>' + num(r.website_only) +
      '</b> website only · <b>' + num(r.phone_only) + '</b> phone only' +
      (r.cached ? ' <span class="badge grey">cached</span>' : '') + '</div>' +
      '<div class="small dim">' + h(r.place || '') + ' · ' + h((r.tags || []).join(', ')) + '</div>';
  }

  var OSINT_JOBS = ['phishing', 'scam_radar', 'brand_watch'];

  function loadOsintJobs() {
    var box = $('#osint-jobs');
    if (!box) return;
    call('/api/jobs').then(function (res) {
      if (!res.ok) { box.innerHTML = '<div class="small dim">' + h(res.error) + '</div>'; return; }
      var jobs = (res.jobs || []).filter(function (job) { return OSINT_JOBS.indexOf(job.key) >= 0; });
      if (!jobs.length) {
        box.innerHTML = '<div class="empty"><div class="big">No scam jobs registered</div></div>';
        return;
      }
      box.innerHTML = jobs.map(function (j) {
        var last = j.last_run || {};
        var badge = j.running ? '<span class="badge blue">running</span>'
          : (j.enabled ? '<span class="badge green">scheduled</span>' : '<span class="badge grey">off</span>');
        return '<div class="card tight" style="margin-bottom:10px">' +
          '<div class="card-head" style="margin-bottom:6px"><div><h3>' + h(j.name) + '</h3>' +
          '<div class="card-sub">' + h(j.description) + '</div></div><div class="spacer"></div>' + badge + '</div>' +
          '<div class="toolbar" style="margin:0">' +
          '<input type="text" class="job-sched" data-key="' + h(j.key) + '" value="' + h(j.schedule || '') +
          '" placeholder="daily 06:30" style="max-width:170px">' +
          '<label class="check"><input type="checkbox" class="job-en" data-key="' + h(j.key) + '"' +
          (j.enabled ? ' checked' : '') + '> enabled</label>' +
          '<button class="btn sm" data-run="' + h(j.key) + '"' + (j.running ? ' disabled' : '') + '>Run now</button>' +
          '<button class="btn sm ghost" data-log="' + h(j.key) + '">Results</button>' +
          '<div class="spacer" style="flex:1"></div>' +
          '<span class="small dim nowrap">' + (last.started_ts ?
            (last.status === 'ok' ? 'last ok ' : 'last failed ') + fmtWhen(last.started_ts) : 'never run') +
          (j.next_run_ts ? ' · next ' + fmtWhen(j.next_run_ts) : ' · manual') + '</span></div></div>';
      }).join('');
      wireAutomation();
    });
  }

  function viewOsint(d) {
    var o = (d && d.osint) || {};
    var rp = o.red_points || {};
    var html = pageHead('OSINT - fake shops & scams',
      'The Red Points side of the business: which domains are faking the brands you protect, ' +
      'what the watchers found, and what happens next.',
      '<button class="btn" data-act="osint-refresh">Refresh</button>');
    html += '<div class="grid cols-4" style="margin-bottom:14px">' +
      kpi('Fake shops', num(o.fake_shops), 'matched against your brands', 'red') +
      kpi('Candidates', num(o.candidates), 'dorks + certificates', 'accent') +
      kpi('Lookalikes', num(o.lookalikes), 'from the brand watch', 'amber') +
      kpi('Domains profiled', num(o.profiled), 'identified from the site', '') + '</div>';

    html += '<div class="card mt" style="margin-bottom:14px">' +
      '<div class="card-head"><h2>Red Points - brand protection</h2>' +
      '<div class="spacer"></div><span class="small dim">affiliate</span></div>' +
      '<div class="small dim">' + h(rp.name || 'Red Points - brand protection') + '</div>' +
      '<div class="toolbar mt"><a class="btn primary" href="' + h(rp.affiliate_url || 'https://www.redpoints.com/request-demo-affiliate/?referredid=255256383275') + '" target="_blank" rel="noopener sponsored">Open Red Points</a>' +
      '<span class="small dim">Affiliate link - we may earn a commission.</span></div></div>';

    html += '<div class="nav-label" style="padding-left:2px">Scam jobs</div>' +
      '<div class="small dim" style="margin:-4px 0 10px 2px">The watchers run from here; what ' +
      'they find lands in this tab and in the Daily feed.</div>' +
      '<div id="osint-jobs"><div class="small dim">Loading the jobs...</div></div>';
    setTimeout(loadOsintJobs, 20);

    html += '<div class="card"><div class="card-head"><h2>Fake-shop radar</h2><div class="spacer"></div>' +
      '<span class="small dim">domains-monitor feed x the brands you protect</span></div>' +
      '<div class="field"><label>Domains feed (zip, txt or URL)</label>' +
      '<input id="osint-source" placeholder="C:\\path\\dailyupdate.zip  or  https://...zip"></div>' +
      '<div class="field mt"><label>Brands to protect (one per line, optional)</label>' +
      '<textarea id="osint-brands" rows="3" placeholder="type a few brand names, or leave empty to use the brands saved on the server"></textarea></div>' +
      '<div class="toolbar mt"><button class="btn primary" data-act="osint-scan">Run the radar</button>' +
      '<span class="small dim">' + num(o.brands) + ' brands saved</span></div>' +
      '<div id="osint-result" class="small dim mt"></div></div>';

    var keys = o.keys || {};
    html += '<div class="card mt"><div class="card-head"><h2>Dork sweep (Serper)</h2>' +
      '<div class="spacer"></div>' + (keys.serper ? '<span class="badge green">Serper key set</span>'
        : '<span class="badge grey">no Serper key</span>') + '</div>' +
      '<div class="grid cols-2"><div class="field"><label>Brands</label>' +
      '<textarea id="osint-dork-brands" rows="2" placeholder="Nike' + '\n' + 'Adidas"></textarea></div>' +
      '<div class="field"><label>Their own domains (dropped from the results)</label>' +
      '<input id="osint-dork-own" placeholder="nike.com, adidas.com"></div></div>' +
      '<div class="toolbar mt"><button class="btn primary" data-act="osint-dorks">Run the sweep</button>' +
      '<span class="small dim">official store · shop now · outlet · site:myshopify.com</span></div>' +
      '<div id="osint-dorks-result" class="small dim mt"></div></div>';

    html += '<div class="card mt"><div class="card-head"><h2>Certificate discovery (crt.sh)</h2>' +
      '<div class="spacer"></div><span class="small dim">free, no key</span></div>' +
      '<div class="field"><label>Brands</label>' +
      '<textarea id="osint-crt-brands" rows="2" placeholder="Nike"></textarea></div>' +
      '<div class="toolbar mt"><button class="btn primary" data-act="osint-discover">Find domains in certificates</button>' +
      '<span class="small dim">finds fakes before any scam feed does</span></div>' +
      '<div id="osint-crt-result" class="small dim mt"></div></div>';

    html += '<div class="card mt"><div class="card-head"><h2>Treg tools</h2>' +
      '<div class="spacer"></div><span class="small dim">one token, pay per call</span></div>' +
      '<div class="grid cols-3"><div class="field"><label>Verify emails</label>' +
      '<input id="treg-emails" placeholder="a@b.com, c@d.com"></div>' +
      '<div class="field"><label>Google Maps businesses</label>' +
      '<input id="treg-maps" placeholder="coffee Bratislava"></div>' +
      '<div class="field"><label>&nbsp;</label><div class="toolbar" style="margin:0">' +
      '<button class="btn primary" data-act="treg-verify">Verify</button>' +
      '<button class="btn" data-act="treg-maps-run">Find places</button></div></div></div>' +
      '<div id="treg-result" class="small dim mt">Email verification is usually free on a public route, otherwise about $0.001; ' +
      'Maps costs a fraction of a cent per call.</div></div>';

    html += '<div class="card mt"><div class="card-head"><h2>Recent fake shops</h2></div>' +
      ((o.recent_fake_shops || []).length
        ? '<div class="table-wrap"><table><thead><tr><th>Domain</th><th>Brand</th><th>Why</th></tr></thead><tbody>' +
          o.recent_fake_shops.map(function (row) {
            return '<tr><td class="mono">' + h(row.domain) + '</td><td>' + h(row.company) +
              '</td><td class="small dim">' + h(row.title) + '</td></tr>';
          }).join('') + '</tbody></table></div>'
        : '<div class="small dim">Nothing yet - run the radar on a feed.</div>') + '</div>';
    return html;
  }

  function viewDomains(d) {
    var q = state.domains;
    var s = q.stats || {};
    var html = pageHead('Domains', num(q.total) +
      ' domains in the catalogue - pulled from open data, enriched with Common Crawl.',
      '<button class="btn" data-act="domain-sync">Import lead domains</button>' +
      '<button class="btn" data-act="domain-refresh">Refresh</button>');

    html += '<div class="grid cols-4" style="margin-bottom:14px">' +
      kpi('Domains', num(s.total), 'in the catalogue', 'accent') +
      kpi('Crawled', num(s.crawled), 'seen by Common Crawl', 'green') +
      kpi('With MX', num(s.with_mx), 'can receive mail', '') +
      kpi('New this week', num(s.new_week), num(s.leads) + ' domains have leads', 'amber') +
      '</div>';

    var dns = s.dnsniffer || {};
    var ll = s.live_list || {};
    var llBadge = ll.exists
      ? (num(ll.parts) + ' part' + (ll.parts === 1 ? '' : 's') + ', ' +
         (ll.bytes / 1e9).toFixed(1) + ' GB')
      : 'file missing';
    html += '<div class="card" style="margin-bottom:14px" id="domain-bulk-card">' +
      '<div class="card-head"><h2>Run on every domain</h2><div class="spacer"></div>' +
      '<span class="small dim">seven passes over the whole list - each is a background job ' +
      'you can cancel, and a domain with a contact becomes a lead</span></div>' +
      '<div class="grid cols-3">' +
      '<div class="card sv-ad-card" style="background:var(--panel-2)" id="domain-clean-card">' +
      '<div class="card-head"><h3>Clean the catalogue</h3><div class="spacer"></div>' +
      '<span class="badge grey">' + num(s.dropped) + ' quarantined</span></div>' +
      '<div class="small dim" style="min-height:52px">Drops the rows that cannot become a ' +
      'contact: phone numbers and addresses in the domain column, wildcards, IP addresses ' +
      'and test names - and with DNS on, names that no longer exist.</div>' +
      '<label class="check small"><input type="checkbox" id="clean-dns" checked> Check DNS ' +
      'too (slower: drops names that no longer exist)</label>' +
      '<div class="toolbar" style="margin:10px 0 0">' +
      '<button class="btn sm" data-act="domain-clean" data-dry="1">Preview</button>' +
      '<button class="btn sm primary" data-act="domain-clean" data-dry="0">Clean</button>' +
      '<button class="btn sm ghost" data-act="domain-restore" title="Forget the quarantine, ' +
      'so an import may add those domains again">Allow back</button></div>' +
      '<div data-live="domains_clean_all"></div></div>' +
      '<div class="card sv-ad-card" style="background:var(--panel-2)" id="domain-dns-card">' +
      '<div class="card-head"><h3>DNSniffer: keep live websites</h3><div class="spacer"></div>' +
      '<span class="badge ' + (dns.api_key ? 'green' : 'grey') + '" id="dns-badge">' +
      (dns.api_key ? 'API key set' : 'keyless: MCP search') + '</span></div>' +
      '<div class="small dim" style="min-height:52px">Asks the DNSniffer index of about 380 ' +
      'million domains seen in zone files and Certificate Transparency about each one. A ' +
      '"seen live" test, not an HTTP fetch. Without a key the free public search is used.</div>' +
      '<label class="check small"><input type="checkbox" id="dns-cert"> Also require a ' +
      'certificate (stricter)</label>' +
      '<label class="check small"><input type="checkbox" id="dns-redo"> Re-check domains ' +
      'already checked</label>' +
      '<div class="row" style="margin-top:8px;gap:6px">' +
      '<input type="password" id="dns-key" class="grow" placeholder="' +
      (dns.api_key ? 'API key saved - paste a new one'
                   : 'API key (optional, exact and faster)') + '">' +
      '<button class="btn sm" data-act="dns-key-save">Save</button></div>' +
      '<div class="toolbar" style="margin:10px 0 0">' +
      '<button class="btn sm" data-act="domain-dns" data-dry="1">Preview</button>' +
      '<button class="btn sm primary" data-act="domain-dns" data-dry="0">Clean</button></div>' +
      '<div data-live="domains_dnsniffer_all"></div></div>' +
      '<div class="card sv-ad-card" style="background:var(--panel-2)" id="domain-live-card">' +
      '<div class="card-head"><h3>Live websites list</h3><div class="spacer"></div>' +
      '<span class="badge ' + (ll.exists ? 'green' : 'grey') + '">' + h(llBadge) +
      '</span></div>' +
      '<div class="small dim" style="min-height:52px">The DNSniffer dataset you downloaded: ' +
      'reads the ZIP once and keeps only the catalogue domains that appear in it. Exact, no ' +
      'key, no quota - ten to fifteen minutes for the full export.</div>' +
      '<div class="row" style="margin-top:8px;gap:6px">' +
      '<input type="text" id="live-path" class="grow" value="' + h(ll.path || '') +
      '" placeholder="C:\\...\\all_domains.zip"></div>' +
      '<div class="row" style="margin-top:6px;gap:6px">' +
      '<button class="btn sm" data-act="live-browse">Browse...</button>' +
      '<label class="check small" style="margin-left:8px"><input type="checkbox" id="live-dry"> ' +
      'Preview only (reads the whole file, removes nothing)</label></div>' +
      '<div class="toolbar" style="margin:10px 0 0">' +
      '<button class="btn sm primary" data-act="live-check">Check every domain</button></div>' +
      '<div data-live="domains_live_list_all"></div></div>' +
      '</div>' +
      '<div class="small dim" style="margin-top:10px">These three only remove rows: what goes ' +
      'goes to the quarantine (Allow back), the leads table is never touched, and a domain ' +
      'that already has a lead is kept.</div>' +
      '<div class="sep"></div>' +
      '<div class="grid cols-4">' + [
        ['domains_mx_all', 'Check MX',
          'DNS only: can the domain receive mail at all? Unchecked and stale domains run ' +
          'first, so pressing it again continues rather than repeating.'],
        ['domains_cc_all', 'Common Crawl + contacts',
          'Index lookup, then the homepage and contact/about page from the archive: ' +
          'description, e-mail, phone and a link to the contact page.'],
        ['domains_osm_all', 'OpenStreetMap',
          'Backend lookup for the business behind each domain: name, category, address, ' +
          'e-mail, phone and opening hours.'],
        ['domains_scrape_all', 'Scrape sites',
          'A normal crawler pass over the live site (robots.txt respected): contacts, name ' +
          'and description.']
      ].map(function (item) {
        return '<div class="card sv-ad-card" style="background:var(--panel-2)">' +
          '<div class="card-head"><h3>' + h(item[1]) + '</h3></div>' +
          '<div class="small dim" style="min-height:56px">' + h(item[2]) + '</div>' +
          '<div class="toolbar" style="margin:10px 0 0">' +
          '<button class="btn sm primary" data-act="domain-bulk" data-key="' + h(item[0]) +
          '">Run on all</button></div>' +
          '<div data-live="' + h(item[0]) + '"></div></div>';
      }).join('') + '</div></div>';

    html += '<div class="card"><div class="card-head"><h2>Pull from open data</h2>' +
      '<div class="spacer"></div><span class="small dim">streamed from Hugging Face - only new domains are stored</span></div>' +
      '<div class="grid cols-3">' + (q.sources || []).map(function (src) {
        return '<div class="card sv-ad-card" style="background:var(--panel-2)">' +
          '<div class="card-head"><h3>' + h(src.label) + '</h3><div class="spacer"></div>' +
          '<span class="badge grey">' + num(src.rows) + '</span></div>' +
          '<div class="small dim">' + h(src.note) + '</div>' +
          '<div class="small dim mt">' + h(src.license) + ' · <span class="mono">' +
          h(src.dataset) + '</span></div>' +
          '<div class="toolbar" style="margin:12px 0 0">' +
          '<input type="number" id="pull-' + h(src.key) + '" value="2000" min="1" max="200000" style="max-width:96px">' +
          '<button class="btn sm primary" data-act="domain-pull" data-source="' + h(src.key) + '">Pull</button>' +
          '<a class="btn sm ghost" href="' + h(src.url) + '" target="_blank" rel="noopener">Open</a>' +
          '</div></div>';
      }).join('') + '</div></div>';

    html += '<div class="card mt" id="profile-card"><div class="card-head"><h2>Identify a bare ' +
      'domain</h2><div class="spacer"></div><span class="small dim">title, description, emails, ' +
      'phones</span></div>' +
      '<div class="toolbar"><input id="osint-domain" placeholder="example.sk" style="max-width:260px">' +
      '<button class="btn primary" data-act="osint-profile">Profile it</button>' +
      '<button class="btn" data-act="osint-profile-new">Profile 20 leads with no email</button></div>' +
      '<div id="osint-profile-result" class="small dim mt">Turns a domain with no email into ' +
      'something the enrichment and the offer fit can use.</div></div>';

    html += '<div class="card tight mt" style="padding:0">' +
      '<div class="toolbar" style="padding:10px 12px;margin:0;border-bottom:1px solid var(--line)">' +
      '<div class="search grow"><span class="s-ico">' + ICONS.search + '</span>' +
      '<input type="search" id="domain-search" placeholder="Search a domain" value="' + h(q.q) + '"></div>' +
      '<select id="domain-source" style="max-width:220px">' +
      '<option value="">All sources</option>' +
      (q.sources || []).map(function (src) {
        return '<option value="' + h(src.key) + '"' + (q.source === src.key ? ' selected' : '') +
          '>' + h(src.label) + '</option>';
      }).join('') +
      '<option value="commoncrawl-hf"' + (q.source === 'commoncrawl-hf' ? ' selected' : '') +
      '>Common Crawl host index</option></select>' +
      '</div>' +
      (q.items.length
        ? '<div class="table-wrap"><table><thead><tr><th>Domain</th><th>Source</th>' +
          '<th class="num">CC pages</th><th>Last crawl</th><th>MX</th><th class="num">Leads</th>' +
          '<th></th></tr></thead><tbody>' + q.items.map(function (dom) {
            var ddata = dom.data || {};
            var contactUrl = /^https?:/i.test(ddata.contact_url || '') ? ddata.contact_url : '';
            var contactBit = (ddata.emails && ddata.emails.length) ? ddata.emails[0]
              : (ddata.phone || (ddata.phones && ddata.phones[0]) || '');
            return '<tr><td><div class="t-email">' + h(dom.domain) + '</div>' +
              '<div class="t-sub">' + h(dom.name || ddata.title || '') + '</div>' +
              (contactBit ? '<div class="t-sub mono">' + h(contactBit) + '</div>' : '') + '</td>' +
              '<td>' + (dom.source ? '<span class="badge grey">' + h(dom.source) + '</span>' : '—') + '</td>' +
              '<td class="num">' + (dom.cc_pages ? num(dom.cc_pages) : '—') + '</td>' +
              '<td class="small dim nowrap">' + (dom.cc_last_crawl ? ccDate(dom.cc_last_crawl) : '—') + '</td>' +
              '<td>' + (dom.mx_status
                ? '<span class="badge ' + (dom.mx_status === 'ok' ? 'green'
                  : dom.mx_status === 'none' ? 'red' : 'grey') + '">' + h(dom.mx_status) + '</span>'
                : '—') + '</td>' +
              '<td class="num">' + (dom.leads ? num(dom.leads) : '—') + '</td>' +
              '<td class="right nowrap">' +
              (contactUrl ? '<a class="btn sm ghost" href="' + h(contactUrl) +
                '" target="_blank" rel="noopener">Contact page</a>' : '') +
              '<button class="btn sm ghost" data-act="domain-enrich" data-domain="' + h(dom.domain) + '">Check</button>' +
              '<button class="btn sm" data-act="domain-scrape" data-domain="' + h(dom.domain) + '">Scrape</button>' +
              '</td></tr>';
          }).join('') + '</tbody></table></div>'
        : '<div class="empty"><div class="big">No domains yet</div><p>Pull a slice from one of the ' +
          'sources above, press <strong>Import lead domains</strong> to take the domain of every ' +
          'lead you already have (with an email or not), or let the weekly Common Crawl job add them.</p></div>') +
      '</div>';

    html += '<div class="toolbar mt"><span class="small dim">Page ' + q.page + ' of ' + q.pages + '</span>' +
      '<div class="spacer" style="flex:1"></div>' +
      '<button class="btn sm" data-dpage="prev"' + (q.page <= 1 ? ' disabled' : '') + '>Previous</button>' +
      '<button class="btn sm" data-dpage="next"' + (q.page >= q.pages ? ' disabled' : '') + '>Next</button></div>';
    return html;
  }

  function wireDomains() {
    var search = $('#domain-search');
    if (search) {
      var timer;
      search.oninput = function () {
        clearTimeout(timer);
        timer = setTimeout(function () {
          state.domains.q = search.value;
          state.domains.page = 1;
          loadDomains();
        }, 260);
      };
    }
    var select = $('#domain-source');
    if (select) select.onchange = function () {
      state.domains.source = select.value;
      state.domains.page = 1;
      loadDomains();
    };
    $$('[data-dpage]').forEach(function (button) {
      button.onclick = function () {
        state.domains.page += button.dataset.dpage === 'next' ? 1 : -1;
        loadDomains();
      };
    });
    if (DOM_TIMER) { clearInterval(DOM_TIMER); DOM_TIMER = null; }
    state.domainRunning = state.domainRunning || [];
    pollDomainJobs();
    DOM_TIMER = setInterval(pollDomainJobs, 2500);
  }

  function scrapeModal(result) {
    var emails = result.emails || [];
    openModal({
      title: 'Scrape ' + (result.domain || ''),
      subtitle: result.ok ? 'Read from the live site, robots.txt respected.'
        : 'Could not read the site.',
      body: (result.error ? '<div class="callout" style="border-left-color:var(--red)">' +
          h(result.error) + '</div>' : '') +
        (result.title ? '<div class="small"><strong>' + h(result.title) + '</strong></div>' : '') +
        (result.description ? '<div class="small dim">' + h(result.description) + '</div>' : '') +
        '<div class="list mt">' + (emails.length ? emails.map(function (email) {
          return '<div class="file-row"><span class="grow mono small">' + h(email) + '</span>' +
            '<button class="btn sm" data-act="add-scraped" data-email="' + h(email) +
            '" data-domain="' + h(result.domain) + '">Add as lead</button></div>';
        }).join('') : '<div class="small dim">No addresses found on the pages read.</div>') +
        '</div>' +
        ((result.phones || []).length ? '<div class="small dim mt">Phones: ' +
          h(result.phones.join(', ')) + '</div>' : '') +
        ((result.pages || []).length ? '<div class="small dim mt">Read: ' +
          h(result.pages.join(', ')) + '</div>' : '') +
        (result.blocked_by_robots ? '<div class="small dim mt">robots.txt disallows crawling ' +
          'this site, so it was not read.</div>' : ''),
      footer: '<button class="btn" data-close>Close</button>'
    });
  }

  // ---- sequences
  // ---- sequences: the campaign table
  function seqFolder(name) {
    var clean = String(name || '').replace(/^\[[A-Z]+\]\s*/, '');
    return clean.split('|')[0].trim() || 'Other';
  }

  function seqTag(name) {
    var clean = String(name || '').replace(/^\[[A-Z]+\]\s*/, '');
    var parts = clean.split('|').map(function (p) { return p.trim(); });
    return parts.length > 1 ? parts[1] : 'Other';
  }

  function seqVisible(d) {
    var query = (state.seqQuery || '').toLowerCase();
    return (d.sequences || []).filter(function (s) {
      if (state.seqFolder && seqFolder(s.name) !== state.seqFolder) return false;
      if (state.seqTag && seqTag(s.name) !== state.seqTag) return false;
      if (state.seqStatus && s.status !== state.seqStatus) return false;
      if (query && (s.name || '').toLowerCase().indexOf(query) < 0) return false;
      return true;
    });
  }

  function seqNumber(value, pctOf, dashWhenZero) {
    var number = Number(value || 0);
    if (!number && dashWhenZero) return '<div class="dim">-</div>';
    var text = num(number);
    if (pctOf && number) {
      return '<div>' + text + '</div><div class="small dim">' +
        Math.round((number / pctOf) * 100) + '%</div>';
    }
    return '<div>' + text + '</div>';
  }

  function viewSequences(d) {
    var sequences = d.sequences || [];
    var folders = [], tags = [];
    sequences.forEach(function (s) {
      var folder = seqFolder(s.name), tag = seqTag(s.name);
      if (folders.indexOf(folder) < 0) folders.push(folder);
      if (tags.indexOf(tag) < 0) tags.push(tag);
    });
    folders.sort(); tags.sort();
    var rows = seqVisible(d);

    var html = pageHead('Campaigns', 'Campaigns, their prospects and what came back. ' +
      num(sequences.length) + ' in this workspace.',
      '<button class="btn primary" data-act="new-sequence">Create campaign</button>');

    html += '<div class="card tight" style="margin-bottom:12px"><div class="toolbar" style="margin:0">' +
      '<select id="seq-folder" style="max-width:150px"><option value="">All Folders</option>' +
      folders.map(function (f) {
        return '<option value="' + h(f) + '"' + (state.seqFolder === f ? ' selected' : '') + '>' +
          h(f) + '</option>';
      }).join('') + '</select>' +
      '<select id="seq-tag" style="max-width:150px"><option value="">All Tags</option>' +
      tags.map(function (t) {
        return '<option value="' + h(t) + '"' + (state.seqTag === t ? ' selected' : '') + '>' +
          h(t) + '</option>';
      }).join('') + '</select>' +
      '<select id="seq-status" style="max-width:150px"><option value="">All Statuses</option>' +
      ['draft', 'running', 'paused', 'finished'].map(function (status) {
        return '<option value="' + status + '"' + (state.seqStatus === status ? ' selected' : '') +
          '>' + status.charAt(0).toUpperCase() + status.slice(1) + '</option>';
      }).join('') + '</select>' +
      '<input type="search" id="seq-search" placeholder="Search campaigns" style="max-width:220px" value="' +
      h(state.seqQuery || '') + '">' +
      '<div class="spacer" style="flex:1"></div>' +
      '<a class="btn sm ghost" href="#settings">Settings</a></div></div>';

    if (!sequences.length) {
      return html + '<div class="card"><div class="empty"><div class="big">No campaigns yet</div>' +
        '<p>A campaign is a series of emails with delays: day 0 intro, day 3 follow-up, day 7 close.</p>' +
        '<button class="btn primary" data-act="new-sequence">Create the first one</button></div></div>';
    }

    var totals = { prospects: 0, reached: 0, opened: 0, clicked: 0, replied: 0, interested: 0, won: 0, last24: 0 };
    rows.forEach(function (s) {
      var m = s.metrics || {};
      Object.keys(totals).forEach(function (key) { totals[key] += Number(m[key] || 0); });
    });

    html += '<div class="card" style="padding:0"><div class="table-wrap"><table class="campaigns">' +
      '<thead><tr><th>Campaign</th><th class="num">prospects</th><th class="num">Reached</th>' +
      '<th class="num">opened</th><th class="num">clicked</th><th class="num">resp.</th>' +
      '<th class="num">inter.</th><th class="num">opp.</th><th class="num">24h</th>' +
      '<th class="num">Actions</th></tr></thead><tbody>' +
      rows.map(function (s) {
        var m = s.metrics || {};
        var when = s.created_ts ? fmtDate(s.created_ts) : '';
        return '<tr><td><div><strong>' + h(s.name) + '</strong> ' +
          '<span class="badge ' + (s.status === 'running' ? 'green' :
            s.status === 'paused' ? 'amber' : 'grey') + '">' + h(s.status) + '</span>' +
          (s.source ? ' <span class="badge grey">' + h(s.source) + '</span>' : '') + '</div>' +
          '<div class="small dim">' + h(when) + ' · ' + num(m.senders || 0) + ' senders · ' +
          num((s.steps || []).length) + ' steps' +
          (s.stats_at ? ' · stats ' + fmtWhen(s.stats_at) : '') + '</div></td>' +
          '<td class="num">' + seqNumber(m.prospects) + '</td>' +
          '<td class="num">' + seqNumber(m.reached) + '</td>' +
          '<td class="num">' + seqNumber(m.opened, m.reached, s.source) + '</td>' +
          '<td class="num">' + seqNumber(m.clicked, m.reached, s.source) + '</td>' +
          '<td class="num">' + seqNumber(m.replied, m.reached, s.source) + '</td>' +
          '<td class="num">' + seqNumber(m.interested, 0, s.source) + '</td>' +
          '<td class="num">' + seqNumber(m.won, m.prospects, s.source) + '</td>' +
          '<td class="num">' + seqNumber(m.last24, 0, s.source) + '</td>' +
          '<td class="num"><div class="nowrap">' +
          '<button class="btn sm ghost" data-enroll="' + s.id + '">Enroll</button> ' +
          '<button class="btn sm" data-edit-seq="' + s.id + '">Open</button> ' +
          '<button class="btn sm danger" data-del-seq="' + s.id + '">Delete</button>' +
          '</div></td></tr>';
      }).join('') + '</tbody><tfoot><tr>' +
      '<td><strong>Showing ' + num(rows.length) + ' of ' + num(sequences.length) + ' campaigns</strong></td>' +
      '<td class="num"><strong>' + num(totals.prospects) + '</strong></td>' +
      '<td class="num"><strong>' + num(totals.reached) + '</strong></td>' +
      '<td class="num"><strong>' + num(totals.opened) +
        (totals.reached ? '<div class="small dim">' + Math.round((totals.opened / totals.reached) * 100) + '%</div>' : '') +
        '</strong></td>' +
      '<td class="num"><strong>' + num(totals.clicked) + '</strong></td>' +
      '<td class="num"><strong>' + num(totals.replied) + '</strong></td>' +
      '<td class="num"><strong>' + num(totals.interested) + '</strong></td>' +
      '<td class="num"><strong>' + num(totals.won) +
        (totals.prospects ? '<div class="small dim">' + Math.round((totals.won / totals.prospects) * 100) + '%</div>' : '') +
        '</strong></td>' +
      '<td class="num"><strong>' + num(totals.last24) + '</strong></td><td></td></tr></tfoot></table></div></div>';

    html += '<div class="small dim mt">Opened, clicked and replied are percentages of Reached; ' +
      'opp. is won over prospects. 24h counts the sends of the last day. A campaign imported ' +
      'from a sending platform shows that platform\'s numbers and the moment they were pulled.</div>';
    return html;
  }

  function wireSequences() {
    var folder = $('#seq-folder');
    if (folder) folder.onchange = function () { state.seqFolder = folder.value; render(); };
    var tag = $('#seq-tag');
    if (tag) tag.onchange = function () { state.seqTag = tag.value; render(); };
    var status = $('#seq-status');
    if (status) status.onchange = function () { state.seqStatus = status.value; render(); };
    var search = $('#seq-search');
    if (search) {
      search.oninput = function () {
        state.seqQuery = search.value;
        render();
        var again = $('#seq-search');
        if (again && document.activeElement !== again) {
          again.focus();
          again.setSelectionRange(again.value.length, again.value.length);
        }
      };
    }

    $$('[data-edit-seq]').forEach(function (b) {
      b.onclick = function () { sequenceEditor(Number(b.dataset.editSeq)); };
    });
    $$('[data-del-seq]').forEach(function (b) {
      b.onclick = function () {
        if (!confirm('Delete this sequence? Leads enrolled in it stop receiving it.')) return;
        call('/api/sequence/delete', { id: Number(b.dataset.delSeq) }).then(function (r) {
          if (r.ok) { toast('Sequence deleted'); refresh(); } else toast(r.error, 'err');
        });
      };
    });
    $$('[data-enroll]').forEach(function (b) {
      b.onclick = function () { enrollModal(Number(b.dataset.enroll)); };
    });
  }

  // ---- inbox
  function viewInbox(d) {
    var boxes = d.mailboxes || [];
    var imap = boxes.filter(function (b) { return b.imap_host; }).length;
    var html = pageHead('Inbox', 'One inbox for every mailbox. Replies and bounces are collected from ' +
      'all of them, matched to the lead, and the sequence stops.',
      '<button class="btn ghost" data-ra="sort-replies-inbox">Sort replies</button>' +
      '<button class="btn" data-act="sync">Check all mailboxes</button>');
    if (!boxes.length) {
      html += '<div class="callout"><strong>No mailbox yet.</strong> Add one in <em>Mailboxes</em> — ' +
        'every mailbox you add feeds this same list, and sending rotates across them.</div>';
    } else if (!imap) {
      html += '<div class="callout"><strong>Replies need IMAP.</strong> Add an IMAP server to a mailbox in ' +
        'Mailboxes so Lead Studio can see who answered, and stop their sequence automatically.</div>';
    }
    var sentTotal = (d.stats || {}).sends_total || 0;
    var replyTotal = (d.stats || {}).replies_total || 0;
    html += '<div class="inbox-tabs">' +
      '<button class="chip' + (RA.inboxTab === 'sent' || RA.inboxTab === 'desk' ? '' : ' on') + '" data-inbox-tab="replies">Replies ' +
      num(replyTotal) + '</button>' +
      '<button class="chip' + (RA.inboxTab === 'sent' ? ' on' : '') + '" data-inbox-tab="sent">Sent ' +
      num(sentTotal) + '</button>' +
      '<button class="chip' + (RA.inboxTab === 'desk' ? ' on' : '') + '" data-inbox-tab="desk">Reply desk ' +
      num((d.desks || {}).reply_waiting || 0) + '</button></div>';
    html += '<div class="card" id="inbox-card"><div class="small dim">Loading...</div></div>';
    setTimeout(function () { loadInbox(RA.inboxMailbox || 0); }, 20);
    return html;
  }

  function loadInbox(mailboxId) {
    RA.inboxMailbox = Number(mailboxId) || 0;
    if (RA.inboxTab === 'sent') { loadSent(RA.inboxMailbox); return; }
    if (RA.inboxTab === 'desk') { loadDesk(); return; }
    call('/api/inbox?limit=200' + (mailboxId ? '&mailbox_id=' + mailboxId : '') + (RA.inboxClass ? '&class=' + RA.inboxClass : '')).then(function (res) {
      var card = $('#inbox-card');
      if (!card) return;
      if (!res.ok) { card.innerHTML = '<div class="small dim">' + h(res.error) + '</div>'; return; }
      var boxes = res.mailboxes || [];
      var head = '<div class="card-head"><h2>Unified inbox</h2><div class="spacer"></div>' +
        '<span class="badge ' + (res.unread ? 'blue' : 'grey') + '">' + num(res.unread) + ' unread</span> ' +
        '<select id="inbox-box" style="max-width:270px"><option value="0">All mailboxes · ' +
        num(boxes.length) + '</option>' + boxes.map(function (b) {
          return '<option value="' + b.id + '"' + (Number(mailboxId) === b.id ? ' selected' : '') +
            '>' + h(b.name) + (b.unread ? ' · ' + b.unread + ' new' : '') +
            ' (' + num(b.total) + ')</option>';
        }).join('') + '</select> <select id="inbox-class" style="max-width:190px"><option value="">All kinds</option>' +
        ['human', 'positive', 'not_now', 'reply', 'auto_reply', 'unsub', 'bounce', 'unsorted'].map(function (k) {
          var n = (res.classes || {})[k] || 0;
          return '<option value="' + k + '"' + (RA.inboxClass === k ? ' selected' : '') + '>' + (k === 'human' ? 'human replies' : k.replace('_', ' ')) + ' (' + n + ')</option>';
        }).join('') + '</select></div>' +
        (res.orphans ? '<div class="small dim">' + num(res.orphans) +
          ' replies came from a mailbox that has since been removed.</div>' : '');
      if (!res.replies.length) {
        card.innerHTML = head + '<div class="empty"><div class="big">' + (RA.inboxClass === 'human' ? 'No human replies yet' : 'No replies yet') + '</div>' +
          '<p>When someone answers one of your emails it lands here, their sequence stops, ' +
          'and their status flips to replied.</p></div>';
      } else {
        card.innerHTML = head + '<div class="list">' + res.replies.map(function (r) {
          return '<div class="list-item"><div class="avatar">' +
            h((r.from_email || '?').slice(0, 2).toUpperCase()) + '</div>' +
            '<div class="grow"><div><strong>' + h(r.subject || '(no subject)') + '</strong> ' +
            (r.seen ? '' : '<span class="badge blue">new</span> ') +
            replyClassBadge(r) +
            (r.mailbox_name ? ' <span class="badge grey">' + h(r.mailbox_name) + '</span>' : '') +
            '</div><div class="t-sub">' + h(r.from_email) + (r.company ? ' · ' + h(r.company) : '') +
            ' · ' + fmtWhen(r.received_ts) + '</div>' +
            (r.snippet ? '<div class="small muted" style="margin-top:4px">' + h(r.snippet) + '</div>' : '') +
            '</div><div class="nowrap">' + replyClassSelect(r) + ' ' +
            '<button class="btn sm" data-thread-reply="' + r.id + '">Open</button> ' +
            (r.seen ? '' : '<button class="btn sm ghost" data-seen="' + r.id + '">Mark read</button>') +
            '</div></div>';
        }).join('') + '</div>';
        $$('[data-seen]').forEach(function (b) {
          b.onclick = function () {
            call('/api/inbox/seen', { id: Number(b.dataset.seen) }).then(function () {
              loadInbox(mailboxId); refresh();
            });
          };
        });
        $$('[data-thread-reply]').forEach(function (b) {
          b.onclick = function () { openThread({ reply_id: Number(b.dataset.threadReply) }); };
        });
      }
      var select = $('#inbox-box');
      if (select) {
        select.onchange = function () { loadInbox(Number(select.value) || 0); };
      }
      var csel = $('#inbox-class');
      if (csel) csel.onchange = function () { RA.inboxClass = csel.value; loadInbox(Number(($('#inbox-box') || {}).value || 0)); };
    });
  }

  function wireInbox() {
    $$('[data-inbox-tab]').forEach(function (b) {
      b.onclick = function () {
        RA.inboxTab = b.dataset.inboxTab || 'replies';
        $$('[data-inbox-tab]').forEach(function (o) { o.classList.toggle('on', o === b); });
        loadInbox(RA.inboxMailbox || 0);
      };
    });
  }

  // The sent half of the inbox: every email any mailbox sent, newest first.
  function loadSent(mailboxId) {
    call('/api/sends?limit=200' + (mailboxId ? '&mailbox_id=' + mailboxId : '')).then(function (res) {
      var card = $('#inbox-card');
      if (!card) return;
      if (!res.ok) { card.innerHTML = '<div class="small dim">' + h(res.error) + '</div>'; return; }
      var boxes = res.mailboxes || [];
      var head = '<div class="card-head"><h2>Sent</h2><div class="spacer"></div>' +
        '<span class="badge grey">' + num(res.total) + ' sent</span> ' +
        '<span class="badge blue">' + num(res.today) + ' today</span> ' +
        '<select id="inbox-box" style="max-width:270px"><option value="0">All mailboxes - ' +
        num(boxes.length) + '</option>' + boxes.map(function (b) {
          return '<option value="' + b.id + '"' + (Number(mailboxId) === b.id ? ' selected' : '') +
            '>' + h(b.name) + (b.today ? ' - ' + b.today + ' today' : '') +
            ' (' + num(b.total) + ')</option>';
        }).join('') + '</select></div>';
      if (!res.sends.length) {
        card.innerHTML = head + '<div class="empty"><div class="big">Nothing sent yet</div>' +
          '<p>Every email any mailbox sends shows up here, and opens with what came back.</p></div>';
      } else {
        card.innerHTML = head + '<div class="list">' + res.sends.map(function (s) {
          var badge = s.status === 'sent' ? 'green' : (s.status === 'failed' ? 'red' : 'amber');
          return '<div class="list-item"><div class="avatar">' +
            h((s.to_email || '?').slice(0, 2).toUpperCase()) + '</div>' +
            '<div class="grow"><div><strong>' + h(s.subject || '(no subject)') + '</strong> ' +
            '<span class="badge ' + badge + '">' + h(s.status || 'sent') + '</span> ' +
            (s.mailbox_name ? '<span class="badge grey">' + h(s.mailbox_name) + '</span>' : '') +
            (s.opens ? ' <span class="badge blue">' + num(s.opens) + ' opens</span>' : '') +
            (s.clicks ? ' <span class="badge violet">' + num(s.clicks) + ' clicks</span>' : '') +
            '</div><div class="t-sub">' + h(s.to_email) + (s.company ? ' - ' + h(s.company) : '') +
            ' - ' + fmtWhen(s.sent_ts) + '</div>' +
            (s.error ? '<div class="small" style="color:var(--red);margin-top:4px">' + h(s.error) +
              '</div>' : '') +
            '</div><div class="nowrap"><button class="btn sm" data-thread-send="' + s.id +
            '">Open</button></div></div>';
        }).join('') + '</div>';
        $$('[data-thread-send]').forEach(function (b) {
          b.onclick = function () { openThread({ send_id: Number(b.dataset.threadSend) }); };
        });
      }
      var select = $('#inbox-box');
      if (select) select.onchange = function () { loadSent(Number(select.value) || 0); };
    });
  }

  // One conversation: what we sent first, then what came back.
  function openThread(params) {
    var url = '/api/thread?' + (params.reply_id ? 'reply_id=' + params.reply_id
                                                : 'send_id=' + params.send_id);
    call(url).then(function (res) {
      if (!res.ok) { toast(res.error || 'Could not open that email', 'err'); return; }
      if (params.reply_id) {
        call('/api/inbox/seen', { id: params.reply_id }).then(function () { refresh(); });
      }
      var lead = res.lead || {};
      var who = lead.name || lead.email || '';
      var count = res.messages.length;
      var target = threadTarget(res, params);
      openModal({
        title: (res.messages[0] || {}).subject || '(no subject)',
        subtitle: (who ? who + ' - ' : '') + num(count) + ' message' + (count === 1 ? '' : 's') +
          (res.mailbox ? ' - ' + res.mailbox : ''),
        wide: true,
        body: threadHtml(res) + threadComposer(res, target),
        footer: '<button class="btn ghost" data-close>Close</button>' +
          (target.reply_id ? '<button class="btn ghost" id="thread-ai">Draft with AI</button>' : '') +
          '<button class="btn primary" id="thread-send">Send reply</button>',
        onMount: function (root) { wireThread(root, target); }
      });
    });
  }

  // What the box at the bottom answers: the reply the thread was opened from, the last
  // reply in it, or - when nothing came back yet - the send itself, as a follow-up.
  function threadTarget(res, params) {
    var last = null, picked = null;
    (res.messages || []).forEach(function (m) {
      if (m.kind !== 'reply') return;
      last = m;
      if (params.reply_id && Number(m.id) === Number(params.reply_id)) picked = m;
    });
    var reply = picked || last;
    if (reply) {
      return { reply_id: reply.id, subject: reply.subject || '',
               to: reply.from || (res.lead || {}).email || '' };
    }
    return { send_id: params.send_id || 0, subject: '',
             to: (res.lead || {}).email || '' };
  }

  function threadComposer(res, target) {
    var subject = String(target.subject || (res.messages[0] || {}).subject || '');
    subject = /^re:/i.test(subject) ? subject : 'Re: ' + subject;
    return '<div class="thread-compose">' +
      '<div class="compose-head"><strong>Reply</strong>' +
      (res.mailbox ? ' <span class="small dim">from ' + h(res.mailbox) + '</span>' : '') +
      (target.to ? ' <span class="small dim">to ' + h(target.to) + '</span>' : '') +
      '</div>' +
      '<input type="text" id="thread-subject" value="' + h(subject) + '" placeholder="Subject">' +
      '<textarea id="thread-body" rows="7" placeholder="Write your reply..."></textarea>' +
      '<div class="small dim">Ctrl+Enter sends. Nothing leaves until you press Send reply.</div>' +
      '</div>';
  }

  function wireThread(root, target) {
    var send = root.querySelector('#thread-send');
    var ai = root.querySelector('#thread-ai');
    var subj = root.querySelector('#thread-subject');
    var body = root.querySelector('#thread-body');
    var draftId = 0;

    function doSend() {
      var text = (body.value || '').trim();
      if (!text) { toast('Write the reply first', 'err'); body.focus(); return; }
      if (!confirm('Send this reply now?')) return;
      send.disabled = true;
      send.textContent = 'Sending...';
      var payload = { subject: subj.value, body: text };
      if (target.reply_id) payload.reply_id = target.reply_id;
      else payload.send_id = target.send_id;
      if (draftId) payload.draft_id = draftId;
      call('/api/thread/reply', payload).then(function (r) {
        if (!r.ok) {
          toast(r.error || 'Send failed', 'err');
          send.disabled = false;
          send.textContent = 'Send reply';
          return;
        }
        toast('Reply sent to ' + (r.to || 'them'));
        openThread({ send_id: r.send_id });
        refresh();
      });
    }

    if (send) send.onclick = doSend;
    if (body) body.onkeydown = function (e) {
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') { e.preventDefault(); doSend(); }
    };
    if (ai) ai.onclick = function () {
      ai.disabled = true;
      ai.textContent = 'Writing...';
      call('/api/replydesk/draft', { reply_id: target.reply_id }).then(function (r) {
        ai.disabled = false;
        ai.textContent = 'Draft with AI';
        if (!r.ok) { toast(r.error || 'The writer did not answer', 'err'); return; }
        var d = r.draft || {};
        draftId = d.id || 0;
        subj.value = d.subject || subj.value;
        body.value = d.body || '';
        body.focus();
        toast('Draft ready - read it before sending');
      });
    };
  }

  function threadHtml(res) {
    var html = res.note ? '<div class="callout small">' + h(res.note) + '</div>' : '';
    html += '<div class="thread">' + res.messages.map(function (m) {
      var sent = m.kind === 'sent';
      var meta = '<div class="thread-meta">' + (sent ? '<strong>Sent</strong>' : '<strong>Reply</strong>') +
        ' &middot; ' + (sent ? 'you &rarr; ' + h(m.to || '') : h(m.from || '') + ' &rarr; you') +
        ' &middot; ' + fmtWhen(m.ts) +
        (m.mailbox ? ' &middot; ' + h(m.mailbox) : '') +
        (!sent && m.class ? ' &middot; ' + h(m.class.replace('_', ' ')) : '') +
        (sent && m.status && m.status !== 'sent' ? ' &middot; ' + h(m.status) : '') + '</div>';
      return '<div class="thread-msg ' + (sent ? 'thread-sent' : 'thread-reply') + '">' + meta +
        '<div class="thread-subject">' + h(m.subject || '(no subject)') + '</div>' +
        '<div class="thread-body">' + h(m.body || m.snippet || '(no text)') + '</div>' +
        (!sent && !m.full ? '<div class="small dim" style="margin-top:6px">Only the preview was ' +
          'stored for this one.</div>' : '') +
        '</div>';
    }).join('') + '</div>';
    return html;
  }

  // ---- automation
  function viewAutomation(d) {
    var auto = d.automation || {};
    var html = pageHead('Automation', 'Daily and weekly enrichment jobs. They run while the app is open.',
      '<button class="btn" data-act="run-due">Run due now</button>' +
      '<button class="btn primary" data-act="run-all">Run everything</button>');
    html += '<div class="callout"><strong>' + num(auto.enabled || 0) + ' jobs enabled</strong> · ' +
      num(auto.due || 0) + ' due now · ' + num(auto.signals || 0) + ' signals collected · ' +
      num(auto.domains || 0) + ' domains enriched. Schedules use this computer\'s local time; ' +
      'the app must be open for them to fire.</div>';
    html += '<div id="jobs-box"><div class="small dim">Loading jobs...</div></div>';
    setTimeout(loadJobs, 20);
    return html;
  }

  function loadJobs() {
    call('/api/jobs').then(function (res) {
      var box = $('#jobs-box');
      if (!box) return;
      if (!res.ok) { box.innerHTML = '<div class="small dim">' + h(res.error) + '</div>'; return; }
      var groups = {};
      res.jobs.forEach(function (j) { (groups[j.grp] = groups[j.grp] || []).push(j); });
      var order = ['Domains', 'Signals', 'Data', 'AI'];
      var notes = {
        Domains: 'First. New domains land, their mail server is checked, Common Crawl says whether ' +
          'the site is real, and the contact finder looks for an address.',
        Signals: 'Then. Bankruptcy, fraud, brand and hiring signals, read off the domains that just ' +
          'came in.',
        Data: 'Then. Whatever CSV or Excel files were dropped in data/imports are folded in.',
        AI: 'Last, once the data is there. The AI reads each lead and writes the segment and the ' +
          'cold-email angle. Optional: it needs a provider.'
      };
      var names = Object.keys(groups).sort(function (a, b) {
        var left = order.indexOf(a), right = order.indexOf(b);
        return (left < 0 ? 99 : left) - (right < 0 ? 99 : right);
      });
      var html = '';
      names.forEach(function (grp, index) {
        var rank = order.indexOf(grp);
        html += '<div class="nav-label" style="padding-left:2px">' +
          (rank >= 0 ? (rank + 1) + ' · ' : '') + h(grp) + '</div>' +
          (notes[grp] ? '<div class="small dim" style="margin:-4px 0 10px 2px">' + h(notes[grp]) +
            '</div>' : '');
        groups[grp].forEach(function (j) {
          var last = j.last_run || {};
          var badge = j.running ? '<span class="badge blue">running</span>'
            : (j.enabled ? '<span class="badge green">scheduled</span>' : '<span class="badge grey">off</span>');
          html += '<div class="card tight" style="margin-bottom:10px">' +
            '<div class="card-head" style="margin-bottom:6px"><div><h3>' + h(j.name) + '</h3>' +
            '<div class="card-sub">' + h(j.description) + '</div></div><div class="spacer"></div>' + badge + '</div>' +
            '<div class="toolbar" style="margin:0">' +
            '<input type="text" class="job-sched" data-key="' + h(j.key) + '" value="' + h(j.schedule || '') +
            '" placeholder="daily 06:30" style="max-width:170px">' +
            '<label class="check"><input type="checkbox" class="job-en" data-key="' + h(j.key) + '"' +
            (j.enabled ? ' checked' : '') + '> enabled</label>' +
            '<button class="btn sm" data-run="' + h(j.key) + '"' + (j.running ? ' disabled' : '') + '>Run now</button>' +
            '<button class="btn sm ghost" data-log="' + h(j.key) + '">Results</button>' +
            '<div class="spacer" style="flex:1"></div>' +
            '<span class="small dim nowrap">' + (last.started_ts ?
              (last.status === 'ok' ? 'last ok ' : 'last failed ') + fmtWhen(last.started_ts) : 'never run') +
            (j.next_run_ts ? ' · next ' + fmtWhen(j.next_run_ts) : ' · manual') + '</span></div>' +
            '<div class="joblive" data-live="' + h(j.key) + '"></div></div>';
        });
      });
      box.innerHTML = html || '<div class="empty"><div class="big">No jobs registered</div></div>';
      wireAutomation();
      paintJobLive();
      pollAutomation();
    });
  }

  var AUTO_TIMER = null;
  var DOM_TIMER = null;
  var LEAD_TIMER = null;
      var BOX_TIMER = null;

      function pollBoxJobs() {
        if (state.view !== 'mailboxes') {
          if (BOX_TIMER) { clearInterval(BOX_TIMER); BOX_TIMER = null; }
          return;
        }
        call('/api/jobs/live', {}).then(function (r) {
          var live = (r && r.running) || [];
          var before = (state.boxRunning || []).map(function (j) { return j.key; }).join(',');
          var now = live.map(function (j) { return j.key; }).join(',');
          state.running = live;
          state.boxRunning = live;
          paintJobLive();
          if (before !== now && /mailboxes_/.test(before + ',' + now)) refresh();
        });
      }

  function pollDomainJobs() {
    if (state.view !== 'domains') return;
    call('/api/jobs/live', {}).then(function (r) {
      var live = (r && r.running) || [];
      var now = live.map(function (j) { return j.key; }).join(',');
      var before = (state.domainRunning || []).map(function (j) { return j.key; }).join(',');
      state.running = live;
      state.domainRunning = live;
      paintJobLive();
      if (before !== now && /domains_/.test(before + ',' + now)) {
        loadDomains();
      }
    });
  }

  function startLeadPoll() {
    if (LEAD_TIMER) clearInterval(LEAD_TIMER);
    pollLeadJobs();
    LEAD_TIMER = setInterval(pollLeadJobs, 2500);
  }

  function pollLeadJobs() {
    if (state.view !== 'leads') {
      if (LEAD_TIMER) { clearInterval(LEAD_TIMER); LEAD_TIMER = null; }
      return;
    }
    call('/api/jobs/live', {}).then(function (r) {
      var live = (r && r.running) || [];
      var now = live.map(function (j) { return j.key; }).join(',');
      var before = (state.leadRunning || []).map(function (j) { return j.key; }).join(',');
      state.running = live;
      state.leadRunning = live;
      paintJobLive();
      if (before !== now && /leads_clean_all|leads_bare/.test(before + ',' + now)) {
        loadLeads();
      }
    });
  }

  function paintJobLive() {
    var live = state.running || [];
    var byKey = {};
    live.forEach(function (j) { byKey[j.key] = j; });
    $$('[data-live]').forEach(function (slot) {
      var j = byKey[slot.dataset.live];
      slot.innerHTML = j ? runningBar(j, true) : '';
      if (j) wireCancel(slot);
    });
  }

  function pollAutomation() {
    if (AUTO_TIMER) clearInterval(AUTO_TIMER);
    AUTO_TIMER = setInterval(function () {
      if (state.view !== 'automation') { clearInterval(AUTO_TIMER); AUTO_TIMER = null; return; }
      call('/api/jobs/live', {}).then(function (r) {
        var live = (r && r.running) || [];
        var was = (state.running || []).map(function (x) { return x.key; }).join(',');
        state.running = live;
        paintJobLive();
        // a job that just stopped changes its badge and its last-run line
        if (live.map(function (x) { return x.key; }).join(',') !== was) loadJobs();
      });
    }, 2000);
  }

  function wireAutomation() {
    $$('[data-run]').forEach(function (b) {
      b.onclick = function () {
        b.disabled = true; b.innerHTML = '<span class="spin"></span> running';
        call('/api/jobs/run', { key: b.dataset.run, async: true }).then(function (r) {
          if (r.ok) toast('Started - watch it in Results');
          else toast((r.error || r.status || 'Failed'), 'err');
          loadJobs(); refresh();
        });
      };
    });
    $$('.job-en').forEach(function (cb) {
      cb.onchange = function () {
        call('/api/jobs/update', { key: cb.dataset.key, enabled: cb.checked }).then(function (r) {
          if (!r.ok) toast(r.error, 'err');
          loadJobs();
        });
      };
    });
    $$('.job-sched').forEach(function (input) {
      input.onchange = function () {
        call('/api/jobs/update', { key: input.dataset.key, schedule: input.value }).then(function (r) {
          if (!r.ok) return toast(r.error, 'err');
          toast('Schedule saved'); loadJobs();
        });
      };
    });
    $$('[data-log]').forEach(function (b) {
      b.onclick = function () { openJobResults(b.dataset.log); };
    });
  }

  // ---- a running job: phase, bar, elapsed, cancel
  function runningBar(j, compact) {
    var pct = j.percent || 0;
    var bits = [];
    if (j.phase) bits.push(h(j.phase));
    if (j.total) bits.push(num(Math.round(j.done)) + ' / ' + num(Math.round(j.total)));
    if (j.eta) bits.push(fmtEta(j.eta) + ' left');
    bits.push(fmtEta(j.elapsed) + ' elapsed');
    return '<div class="jobrun' + (compact ? ' compact' : '') + '">' +
      '<div class="progress"><div class="fill" style="width:' +
      (pct ? Math.max(2, pct) + '%' : '100%') +
      (pct ? '' : ';opacity:.35') + '"></div></div>' +
      '<div class="row small" style="margin-top:4px;align-items:center">' +
      '<span class="grow dim">' + (pct ? pct + '% · ' : '') + bits.join(' · ') + '</span>' +
      (j.cancel
        ? '<span class="dim small">stopping...</span>'
        : '<button class="btn sm" data-cancel="' + h(j.key) + '">Cancel</button>') +
      '</div></div>';
  }

  function wireCancel(scope) {
    $$('[data-cancel]', scope).forEach(function (b) {
      b.onclick = function () {
        var key = b.dataset.cancel;
        if (!confirm('Stop ' + key + '? It stops at its next checkpoint; work already ' +
                     'committed is kept.')) return;
        b.disabled = true; b.textContent = 'Stopping...';
        call('/api/jobs/cancel', { key: key }).then(function (r) {
          if (!r.ok) { b.disabled = false; b.textContent = 'Cancel'; toast(r.error, 'err'); }
          else toast(r.note || 'Stopping...');
        });
      };
    });
  }

  // ---- Results: every recent run and the files it wrote
  function viewResults(d) {
    var runs = state.runs;
    var head = pageHead('Results',
      'What the jobs actually produced - the files, their row counts, and the rows themselves. ' +
      'Open one instead of reading a log.',
      '<button class="btn" data-act="results-refresh">Refresh</button>');
    if (!runs) return head + '<div class="small dim">Loading...</div>';
    var live = state.running || [];
    var liveHtml = '';
    if (live.length) {
      liveHtml = '<div class="card" style="margin-bottom:16px">' +
        '<div class="row" style="align-items:center"><strong>Running now</strong>' +
        '<span class="grow"></span><span class="small dim">' + live.length +
        ' job' + (live.length > 1 ? 's' : '') + ' · refreshing</span></div>' +
        live.map(function (j) {
          return '<div style="margin-top:10px">' +
            '<div class="row small"><span class="grow"><strong>' + h(j.name || j.key) +
            '</strong> <span class="dim">' + h(j.key) + '</span></span></div>' +
            runningBar(j) +
            '<pre class="imp-log" style="max-height:150px;margin-top:6px">' +
            h((j.lines || []).slice(-12).join('\n') || '(no output yet)') + '</pre></div>';
        }).join('') + '</div>';
    }
    if (!runs.length) return head + liveHtml +
      '<div class="callout small">No job has finished yet.</div>';
    return head + liveHtml + '<table class="table small"><thead><tr><th>Job</th><th>When</th>' +
      '<th>Status</th><th>What it did</th><th>Files</th><th></th></tr></thead><tbody>' +
      runs.map(function (r) {
        var counts = Object.keys(r.counts || {}).slice(0, 4).map(function (k) {
          return h(k) + ' ' + num(r.counts[k]);
        }).join(' · ');
        var files = (r.files || []).length;
        var rows = (r.files || []).reduce(function (a, f) { return a + (f.rows || 0); }, 0);
        return '<tr>' +
          '<td>' + h(r.key) + '</td>' +
          '<td class="dim">' + fmtWhen(r.finished_ts || r.started_ts) + '</td>' +
          '<td>' + (r.status === 'ok'
            ? '<span style="color:var(--green,#4ade80)">ok</span>'
            : '<span style="color:var(--red,#f87171)">' + h(r.status || '?') + '</span>') + '</td>' +
          '<td class="dim">' + (counts || (r.error ? h(String(r.error).slice(0, 80)) : '-')) + '</td>' +
          '<td>' + (files ? files + ' file' + (files > 1 ? 's' : '') +
                    (rows ? ' · ' + num(rows) + ' rows' : '') : '<span class="dim">-</span>') + '</td>' +
          '<td style="text-align:right"><button class="btn sm" data-jobres="' + h(r.key) +
          '">Open</button></td></tr>';
      }).join('') + '</tbody></table>';
  }

  function wireResults() {
    wireCancel();
    $$('[data-jobres]').forEach(function (b) {
      b.onclick = function () { openJobResults(b.dataset.jobres); };
    });
    var refresh = $('[data-act="results-refresh"]');
    if (refresh) {
      refresh.onclick = function () {
        state.runs = null; render();
        loadRuns().then(function () { render(); });
      };
    }
  }

  function loadRuns() {
    return call('/api/job/results/recent?limit=25').then(function (r) {
      state.runs = (r && r.runs) || [];
      state.running = (r && r.running) || [];
      return state.runs;
    });
  }

  var RESULTS_TIMER = null;

  function pollResults() {
    if (RESULTS_TIMER) clearInterval(RESULTS_TIMER);
    RESULTS_TIMER = setInterval(function () {
      if (state.view !== 'results') { clearInterval(RESULTS_TIMER); RESULTS_TIMER = null; return; }
      call('/api/jobs/live', {}).then(function (r) {
        var live = (r && r.running) || [];
        var was = (state.running || []).length;
        state.running = live;
        // a job finishing means there is a new result to list
        if (live.length !== was) { loadRuns().then(function () { render(); }); }
        else if (live.length) { render(); }
      });
    }, 2000);
  }

  // ---- what a job produced: the files, openable, not just a log
  function openJobResults(key) {
    openModal({
      wide: true, title: 'Last run: ' + key,
      body: '<div class="small dim" id="jr-head">Loading...</div>' +
            '<div class="toolbar" style="margin:10px 0 6px">' +
            '<button class="btn sm" id="jr-tab-results">Results</button>' +
            '<button class="btn sm ghost" id="jr-tab-log">Log</button></div>' +
            '<div id="jr-body"></div>',
      footer: '<button class="btn" data-close>Close</button>'
    });
    var state = { data: null, tab: 'results' };

    function head(d) {
      if (d.note) return '<span class="dim">' + h(d.note) + '</span>';
      var bits = [];
      if (d.status) bits.push(d.status);
      if (d.finished_ts) bits.push(fmtWhen(d.finished_ts));
      var sum = d.summary || {};
      Object.keys(sum).forEach(function (k) {
        var v = sum[k];
        if (v === null || v === '' || typeof v === 'object') return;
        if (k === 'warnings' && !v) return;
        bits.push(h(k) + ': ' + h(String(v)));
      });
      return bits.join(' · ');
    }

    function renderResults(d) {
      var files = d.files || [];
      if (!files.length) {
        return '<div class="callout small">This run named no output files. ' +
               'If it wrote one, have the job return its path in the summary.</div>';
      }
      return '<table class="table small"><thead><tr><th>File</th><th>Kind</th>' +
        '<th style="text-align:right">Rows</th><th style="text-align:right">Size</th>' +
        '<th></th></tr></thead><tbody>' +
        files.map(function (f, i) {
          return '<tr><td title="' + h(f.path) + '">' + h(f.name) + '</td>' +
            '<td class="dim">' + h(f.kind || '') + '</td>' +
            '<td style="text-align:right">' + (f.rows == null ? '-' : num(f.rows)) + '</td>' +
            '<td style="text-align:right">' + (f.size_mb || 0) + ' MB</td>' +
            '<td style="text-align:right">' + (f.ok
              ? '<button class="btn sm" data-prev="' + i + '">Open</button>'
              : '<span class="dim small">' + h(f.error || '') + '</span>') + '</td></tr>';
        }).join('') + '</tbody></table><div id="jr-prev" class="mt"></div>';
    }

    function wire() {
      var body = $('#jr-body');
      if (!body) return;
      body.querySelectorAll('[data-prev]').forEach(function (btn) {
        btn.onclick = function () {
          var f = (state.data.files || [])[parseInt(btn.getAttribute('data-prev'), 10)];
          if (!f) return;
          var out = $('#jr-prev');
          out.innerHTML = '<div class="small dim">Reading ' + h(f.name) + '...</div>';
          call('/api/job/preview?path=' + encodeURIComponent(f.path) + '&limit=50')
            .then(function (p) {
              if (!p.ok) { out.innerHTML = '<div class="callout small">' + h(p.error) + '</div>'; return; }
              var head2 = '<div class="small dim" style="margin:10px 0 6px">' + h(f.name) +
                (p.total != null ? ' · ' + num(p.total) + ' rows' : '') +
                (p.table ? ' · table ' + h(p.table) : '') + ' · first ' + p.rows.length + '</div>';
              if (!p.cols.length) { out.innerHTML = head2 + '<div class="small dim">(empty)</div>'; return; }
              out.innerHTML = head2 +
                '<div style="overflow:auto;max-height:46vh"><table class="table small"><thead><tr>' +
                p.cols.map(function (c) { return '<th>' + h(c) + '</th>'; }).join('') +
                '</tr></thead><tbody>' +
                p.rows.map(function (r) {
                  return '<tr>' + r.map(function (c) {
                    return '<td title="' + h(c) + '">' + h(String(c).slice(0, 80)) + '</td>';
                  }).join('') + '</tr>';
                }).join('') + '</tbody></table></div>';
            });
        };
      });
    }

    function draw() {
      var body = $('#jr-body');
      if (!body || !state.data) return;
      body.innerHTML = state.tab === 'log'
        ? '<pre class="mono small" style="white-space:pre-wrap;max-height:52vh;overflow:auto">' +
          h(state.data.log || '(no log)') + '</pre>'
        : renderResults(state.data);
      var rb = $('#jr-tab-results'), lb = $('#jr-tab-log');
      if (rb && lb) {
        rb.className = 'btn sm' + (state.tab === 'results' ? '' : ' ghost');
        lb.className = 'btn sm' + (state.tab === 'log' ? '' : ' ghost');
      }
      if (state.tab === 'results') wire();
    }

    call('/api/job/results?key=' + encodeURIComponent(key)).then(function (d) {
      state.data = d;
      var hd = $('#jr-head');
      if (hd) hd.innerHTML = head(d);
      var rb = $('#jr-tab-results'), lb = $('#jr-tab-log');
      if (rb) rb.onclick = function () { state.tab = 'results'; draw(); };
      if (lb) lb.onclick = function () { state.tab = 'log'; draw(); };
      draw();
    });
  }

  // ---- signals
  // ---- daily: what the jobs found, aimed at what you sell
  function viewSignals(d) {
    var html = pageHead('Daily',
      'Everything the jobs found, scored against the offers you sell - then turned into a lead, ' +
      'an email or a campaign.',
      '<button class="btn" data-act="signals-seen">Mark all seen</button>' +
      '<button class="btn" data-act="run-due">Run due jobs</button>');
    html += '<div class="card tight" id="daily-target" style="margin-bottom:12px">' +
      '<div class="small dim">Loading...</div></div>';
    html += '<div class="card mt" id="hot-card"><div class="card-head"><h2>TODAY HOT LIST</h2>' +
      '<div class="spacer"></div><span class="small dim">heat · offer · first email question</span></div>' +
      '<div class="toolbar"><button class="btn primary" data-act="hot-build">Build today\'s hot list</button>' +
      '<button class="btn" data-act="page-change-sync">Sync page changes</button>' +
      '<a class="btn" href="http://127.0.0.1:8793/" target="_blank" rel="noopener noreferrer">Manage watched pages</a>' +
      '<span class="small dim" id="hot-note">Watch public pricing, location and careers pages. Use a title such as Pricing: Company for custom URLs.</span></div>' +
      '<div id="hot-result" class="small dim mt"></div></div>';
    html += '<div class="card tight" id="signal-filter" style="margin-bottom:12px">' +
      '<div class="small dim">Loading...</div></div>';
    html += '<div class="card" id="signals-box" style="padding:0">' +
      '<div class="small dim" style="padding:16px">Loading findings...</div></div>';
    setTimeout(loadSignals, 20);
    return html;
  }

  function loadSignals() {
    var url = '/api/signals?limit=300' +
      (state.signalKind ? '&kind=' + encodeURIComponent(state.signalKind) : '') +
      (state.dailyOffer ? '&offer_id=' + state.dailyOffer : '') +
      (state.dailyOnlyMatch ? '&min_fit=1' : '');
    call(url).then(function (res) {
      var target = $('#daily-target'), filter = $('#signal-filter'), box = $('#signals-box');
      if (!target || !filter || !box) return;
      if (!res.ok) { box.innerHTML = '<div class="small dim" style="padding:16px">' + h(res.error) + '</div>'; return; }
      var offers = res.offers || [];
      target.innerHTML = '<div class="row" style="align-items:flex-end;gap:12px">' +
        '<div class="field" style="max-width:320px"><label>What you sell</label>' +
        '<select id="daily-offer"><option value="0">Score against every offer</option>' +
        offers.map(function (offer) {
          return '<option value="' + offer.id + '"' +
            (Number(state.dailyOffer) === offer.id ? ' selected' : '') + '>' + h(offer.name) + '</option>';
        }).join('') + '</select></div>' +
        '<div class="field" style="max-width:230px"><label>&nbsp;</label>' +
        '<label class="check small"><input type="checkbox" id="daily-only"' +
        (state.dailyOnlyMatch ? ' checked' : '') + '> Only findings that match</label></div>' +
        '<div class="grow small dim">' + num(res.matching) + ' of ' + num(res.total) +
        ' findings fit ' + (offers.length ? 'your offers' : 'nothing yet') + '.' +
        (offers.length ? '' : ' Add keywords to an offer in Radar so findings can be scored.') + '</div></div>';
      var kinds = res.kinds || [];
      filter.innerHTML = '<div class="toolbar" style="margin:0"><span class="small dim">' +
        num(res.total) + ' findings · ' + num(res.unseen) + ' new</span>' +
        '<div class="spacer" style="flex:1"></div><span class="chip' +
        (state.signalKind ? '' : ' on') + '" data-kind="">All</span>' +
        kinds.map(function (k) {
          return '<span class="chip' + (state.signalKind === k.kind ? ' on' : '') +
            '" data-kind="' + h(k.kind) + '">' + h(k.kind) + ' ' + num(k.n) + '</span>';
        }).join('') + '</div>';
      if (!res.signals.length) {
        box.innerHTML = '<div class="empty" style="padding:36px"><div class="big">Nothing to work with</div>' +
          '<p>Open <strong>Automation</strong> and run a job, or clear the filters above. ' +
          'Each job writes what it finds here.</p></div>';
      } else {
        box.innerHTML = '<div class="list">' + res.signals.map(function (s) {
          var fit = s.fit ? '<span class="badge ' + (s.fit >= 50 ? 'green' : 'amber') + '">' +
            s.fit + '% fit</span>' : '<span class="badge grey">no match</span>';
          return '<div class="list-item"><div class="avatar">' +
            h((s.kind || '?').slice(0, 2).toUpperCase()) + '</div>' +
            '<div class="grow"><div>' + (s.seen ? '' : '<span class="badge blue">new</span> ') +
            '<span class="badge grey">' + h(s.kind) + '</span> ' + fit + ' <strong>' +
            h(s.company || s.domain || s.title || '') + '</strong></div>' +
            '<div class="t-sub">' + h([s.domain, s.title, s.offer].filter(Boolean).join(' · ')) +
            ' · ' + fmtWhen(s.ts) + '</div>' +
            (s.matched && s.matched.length ? '<div class="small dim">matches: ' +
              h(s.matched.join(', ')) + '</div>' : '') +
            (s.source_url ? '<div class="small"><a href="' + h(s.source_url) +
              '" target="_blank" rel="noopener">' + h(s.source || 'source') + '</a></div>' : '') +
            '</div><div class="nowrap">' +
            '<button class="btn sm" data-daily-email="' + s.id + '">Email</button> ' +
            '<button class="btn sm" data-daily-campaign="' + s.id + '">Campaign</button> ' +
            '<button class="btn sm ghost" data-promote="' + s.id + '">To lead</button>' +
            '</div></div>';
        }).join('') + '</div>';
        $$('[data-daily-email]').forEach(function (b) {
          b.onclick = function () { dailyEmail(Number(b.dataset.dailyEmail)); };
        });
        $$('[data-daily-campaign]').forEach(function (b) {
          b.onclick = function () { dailyCampaign(Number(b.dataset.dailyCampaign)); };
        });
        $$('[data-promote]').forEach(function (b) {
          b.onclick = function () { promoteSignal(Number(b.dataset.promote)); };
        });
      }
      $$('[data-kind]').forEach(function (chip) {
        chip.onclick = function () {
          state.signalKind = chip.dataset.kind || '';
          loadSignals();
        };
      });
      var offerSelect = $('#daily-offer');
      if (offerSelect) {
        offerSelect.onchange = function () {
          state.dailyOffer = Number(offerSelect.value) || 0;
          loadSignals();
        };
      }
      var only = $('#daily-only');
      if (only) {
        only.onchange = function () { state.dailyOnlyMatch = only.checked; loadSignals(); };
      }
    });
  }

  function dailyMailboxes() {
    var boxes = (state.data && state.data.mailboxes) || [];
    return boxes.filter(function (b) { return b.active !== 0 && b.smtp_host; });
  }

  function dailyEmail(id) {
    call('/api/signals/draft', { id: id, offer_id: state.dailyOffer || 0 }).then(function (r) {
      if (!r.ok) return toast(r.error || 'Could not write that email', 'err');
      var boxes = dailyMailboxes();
      openModal({
        title: 'Email from this finding',
        body: '<div class="row"><div class="field"><label>To</label>' +
          '<input type="email" id="de-to" value="' + h(r.to || '') + '" placeholder="info@company.com"></div>' +
          '<div class="field"><label>From mailbox</label><select id="de-box">' +
          (boxes.length ? boxes.map(function (b) {
            return '<option value="' + b.id + '">' + h(b.name) + ' — ' +
              b.sent_today + '/' + b.daily_limit + ' today</option>';
          }).join('') : '<option value="0">no mailbox yet</option>') + '</select></div></div>' +
          '<div class="field"><label>Subject</label>' +
          '<input type="text" id="de-subject" value="' + h(r.subject) + '"></div>' +
          '<div class="field"><label>Body</label>' +
          '<textarea id="de-body" rows="10">' + h(r.body) + '</textarea></div>' +
          '<div class="small dim">Written from <strong>' + h(r.offer) + '</strong>' +
          (r.used_ai ? ' with the AI provider' : ' using the offer pitch') +
          '. Merge fields such as {{first_name}} are filled from the lead when it sends.</div>',
        footer: '<button class="btn" data-close>Cancel</button>' +
          '<button class="btn" id="de-save">Save as lead only</button>' +
          '<button class="btn primary" id="de-send">Send now</button>',
        onMount: function (root) {
          $('#de-save', root).onclick = function () {
            call('/api/signals/promote', { id: id, email: $('#de-to', root).value }).then(function (res) {
              if (!res.ok) return toast(res.error, 'err');
              toast('Lead saved');
              closeModal(); refresh();
            });
          };
          $('#de-send', root).onclick = function () {
            call('/api/signals/contact', {
              id: id, email: $('#de-to', root).value,
              subject: $('#de-subject', root).value, body: $('#de-body', root).value,
              mailbox_id: Number($('#de-box', root).value || 0)
            }).then(function (res) {
              if (!res.ok) return toast(res.error || 'The email did not go out', 'err');
              toast('Sent from ' + res.mailbox + ' to ' + res.to);
              closeModal(); loadSignals(); refresh();
            });
          };
        }
      });
    });
  }

  function dailyCampaign(id) {
    var sequences = (state.data && state.data.sequences) || [];
    openModal({
      title: 'Put this finding in a campaign',
      body: (sequences.length
        ? '<div class="field"><label>Sequence</label><select id="dc-seq">' +
          sequences.map(function (s) {
            return '<option value="' + s.id + '">' + h(s.name) + ' · ' +
              num((s.steps || []).length) + ' steps</option>';
          }).join('') + '</select></div>' +
          '<div class="field"><label>Email address <span class="dim">(optional)</span></label>' +
          '<input type="email" id="dc-email" placeholder="info@company.com - empty uses info@domain">' +
          '<div class="hint">The finding becomes a lead, is attached as a note, and enters the ' +
          'sequence at step one.</div></div>'
        : '<div class="callout"><strong>No sequence yet.</strong> Create one in Sequences, then come back.</div>'),
      footer: '<button class="btn" data-close>Cancel</button>' +
        (sequences.length ? '<button class="btn primary" id="dc-go">Add to sequence</button>' : ''),
      onMount: function (root) {
        if (!sequences.length) return;
        $('#dc-go', root).onclick = function () {
          call('/api/signals/campaign', {
            id: id, sequence_id: Number($('#dc-seq', root).value),
            email: $('#dc-email', root).value, offer_id: state.dailyOffer || 0
          }).then(function (r) {
            if (!r.ok) return toast(r.error || 'Could not enrol that lead', 'err');
            toast('In "' + r.sequence + '" as ' + r.email);
            closeModal(); loadSignals(); refresh();
          });
        };
      }
    });
  }

  function promoteSignal(id) {
    openModal({
      title: 'Turn this finding into a lead',
      body: '<div class="field"><label>Email address</label>' +
        '<input type="email" id="pr-email" placeholder="info@company.com">' +
        '<div class="hint">The finding only knows the company or domain. Add the address you want to ' +
        'contact; the finding is attached to the lead as a note.</div></div>',
      footer: '<button class="btn" data-close>Cancel</button>' +
        '<button class="btn primary" id="pr-go">Create lead</button>',
      onMount: function (root) {
        $('#pr-go', root).onclick = function () {
          call('/api/signals/promote', { id: id, email: $('#pr-email', root).value }).then(function (r) {
            if (!r.ok) return toast(r.error, 'err');
            toast(r.existing ? 'Added to the existing lead' : 'Lead created');
            closeModal(); refresh();
          });
        };
      }
    });
  }

  // ---- ads: one page, one tab per platform
  var ADS_TABS = [
    { key: 'metricool', label: 'Metricool Ads' },
    { key: 'hyros', label: 'HYROS Ad Tracking' },
    { key: 'plai', label: 'PLAI' },
    { key: 'datafast', label: 'DataFast' }
  ];

  function viewAds(d) {
    var tab = state.adsTab || 'metricool';
    var html = pageHead('Ads',
      'The advertising stack in one place: Metricool for the ad accounts, then the tracking and ' +
      'management tools on their own sub-tab.');
    html += '<div class="card mb"><div class="card-head"><h2>Meta Ad Library - HYROS ICP</h2>' +
      '<div class="spacer"></div><span class="small dim">free, no key</span></div>' +
      '<div class="grid cols-3"><div class="field"><label>Keywords</label>' +
      '<input id="osint-meta-keywords" placeholder="shopify store, skincare, supplements"></div>' +
      '<div class="field"><label>Country code</label><input id="osint-meta-country" value="SK"></div>' +
      '<div class="field"><label>&nbsp;</label>' +
      '<button class="btn primary" data-act="osint-meta">Find advertisers</button></div></div>' +
      '<div id="osint-meta-result" class="small dim mt">Stores running Meta ads are the people ' +
      'who need attribution most - the Ad Library answers without a key.</div></div>';

    html += '<div class="toolbar" style="margin-bottom:12px">' + ADS_TABS.map(function (t) {
      return '<button class="btn sm ' + (tab === t.key ? 'primary' : 'ghost') +
        '" data-act="ads-tab" data-tab="' + t.key + '">' + h(t.label) + '</button>';
    }).join('') + '</div>';
    if (tab === 'metricool') {
      html += state.social
        ? '<div id="ads-metricool">' + svBodyAds() + '</div>'
        : '<div class="callout"><strong>Metricool loads with the Social tab.</strong> ' +
          '<button class="btn sm" data-act="ads-social">Load the connection here</button></div>';
    } else {
      var platform = (d.ads || []).filter(function (p) { return p.name === tab; })[0];
      html += platform ? adsPlatformCard(platform)
        : '<div class="small dim">That platform is not defined.</div>';
    }
    html += '<div id="ads-out" class="mt"></div>';
    return html;
  }

  function adsPlatformCard(p) {
    return '<div class="card"><div class="card-head"><h2>' + h(p.label) + '</h2>' +
      '<div class="spacer"></div>' +
      '<span class="badge ' + (p.has_key ? 'green' : 'grey') + '">' +
      (p.has_key ? 'key saved' : 'no key') + '</span>' +
      (p.last_test ? ' <span class="badge ' + (p.last_ok ? 'green' : 'red') + '">' +
        (p.last_ok ? 'last test ok' : 'last test failed') + '</span>' : '') +
      '</div><div class="small muted">' + h(p.note) + ' <a href="' + h(p.docs) +
      '" target="_blank" rel="noopener">Docs</a></div>' +
      '<div class="row"><div class="field"><label>API key</label>' +
      '<input type="password" id="ads-key" placeholder="' +
      (p.has_key ? 'a key is saved - paste a new one to replace it' : 'paste the key') + '"></div>' +
      '<div class="field" style="max-width:180px"><label>Auth header</label>' +
      '<input type="text" value="' + h(p.auth) + '" disabled></div></div>' +
      '<div class="row"><div class="field"><label>Base URL</label>' +
      '<input type="text" id="ads-base" value="' + h(p.base_url) + '" placeholder="https://..."></div>' +
      '<div class="field"><label>Path <span class="dim">(optional)</span></label>' +
      '<input type="text" id="ads-path" value="' + h(p.path) + '" placeholder="/leads"></div></div>' +
      '<button class="btn primary" data-act="ads-save" data-name="' + p.name + '">Save</button> ' +
      '<button class="btn" data-act="ads-test" data-name="' + p.name + '">Test</button> ' +
      '<button class="btn" data-act="ads-pull" data-name="' + p.name + '">Pull</button>' +
      '<div class="hint small dim">Nothing is guessed: the call goes to the base URL and path you ' +
      'give, with ' + h(p.auth) + ' auth, and the raw JSON comes back below.</div>' +
      (p.name === 'hyros'
        ? '<div class="sep"></div><div class="toolbar">' +
          '<button class="btn sm" data-act="hyros-accounts">Ad accounts</button>' +
          '<button class="btn sm" data-act="hyros-attribution">Attribution · 30 days</button>' +
          '<button class="btn sm ghost" data-act="hyros-mcp">Add the Hyros MCP server</button></div>' +
          '<div class="hint small dim">The first two use the published paths ' +
          '(<span class="mono">GET /api/v1.0/ad-accounts</span>, ' +
          '<span class="mono">GET /api/v1.0/attribution</span>) from ' +
          '<a href="https://api-docs.hyros.com/" target="_blank" rel="noopener">api-docs.hyros.com</a>. ' +
          'The MCP server at <span class="mono">mcp.hyros.com/mcp</span> is registered with the same ' +
          'key as a token connection.</div>'
        : '') + '</div>';
  }

  function adsRowsHtml(title, rows) {
    if (!rows || !rows.length) return '';
    var keys = Object.keys(rows[0]).slice(0, 7);
    return '<div class="card" style="background:var(--panel-2)"><div class="card-head"><h3>' +
      h(title) + '</h3><div class="spacer"></div><span class="badge grey">' + num(rows.length) +
      '</span></div><div class="table-wrap"><table><thead><tr>' +
      keys.map(function (k) { return '<th>' + h(k) + '</th>'; }).join('') + '</tr></thead><tbody>' +
      rows.slice(0, 100).map(function (row) {
        return '<tr>' + keys.map(function (k) {
          var value = row[k];
          return '<td class="small">' + h(typeof value === 'object' && value !== null
            ? JSON.stringify(value).slice(0, 80) : value) + '</td>';
        }).join('') + '</tr>';
      }).join('') + '</tbody></table></div></div>';
  }

  function wireAds() { }

  // ---- HYROS AIR: a paid Hyros service, this page is its client
  function loadHyros() {
    return call('/api/hyros', {}).then(function (r) {
      if (!r.ok) return;
      state.hyros = r;
      if (state.view === 'agent') render();
    });
  }

  function viewAgent(d) {
    var info = state.hyros;
    var html = pageHead('HYROS AIR Sales Agent',
      'HYROS AIR is a paid Hyros service - subscribe to it and manage it at Hyros. This page is ' +
      'only the client: it reads what the agent did in your account with your HYROS API key.',
      '<a class="btn" href="' + h((info && info.links && info.links.product) ||
        'https://hyros.com/enterprise') + '" target="_blank"' +
      ((info && info.links && info.links.affiliate) ? ' rel="noopener sponsored"' : ' rel="noopener"') +
      '>Hyros Enterprise</a>' +
      '<a class="btn" href="' + h((info && info.links && info.links.api) ||
        'https://api-docs.hyros.com/') + '" target="_blank" rel="noopener">API docs</a>');
    if (!info) {
      setTimeout(loadHyros, 20);
      return html + '<div class="card"><div class="small dim">Loading the HYROS connection...</div></div>';
    }
    html += '<div class="callout"><strong>What this is.</strong> HYROS AIR is an AI sales agent sold ' +
      'by Hyros, not something this app runs. Everything it produces lives in your Hyros account, ' +
      'and the HYROS API exposes it with the same key the Ad Tracking tab stores. Nothing on this ' +
      'page is generated locally.' +
      ((info.links && info.links.affiliate)
        ? ' The Hyros Enterprise button opens the link from your Upgrades shelf, which is an affiliate ' +
          'link: we may earn a commission at no extra cost to you.' : '') + '</div>';
    html += '<div class="card"><div class="card-head"><h2>Connection</h2><div class="spacer"></div>' +
      '<span class="badge ' + (info.has_key ? 'green' : 'amber') + '">' +
      (info.has_key ? 'HYROS API key saved' : 'no HYROS API key') + '</span></div>' +
      '<div class="small muted">' + h(info.note) + '</div>' +
      '<div class="small dim mono mt">' + h(info.base_url) + '</div>' +
      '<div class="small dim">Hyros also runs an official MCP server at ' +
      '<span class="mono">mcp.hyros.com/mcp</span> - add it from Ads → HYROS Ad Tracking.</div>' +
      (info.has_key
        ? '<div class="toolbar mt">' +
          ['leads', 'sales', 'calls'].map(function (kind) {
            return '<button class="btn sm" data-act="hyros-pull" data-kind="' + kind + '">Pull ' +
              h(kind) + (info.last_count ? '' : '') + '</button>';
          }).join(' ') + '</div>' +
          (info.last_pull ? '<div class="small dim">Last pull: ' + num(info.last_count) +
            ' rows · ' + fmtWhen(info.last_pull) + '</div>' : '')
        : '<div class="mt"><button class="btn primary" data-act="hyros-key">Add the HYROS API key</button>' +
          '<div class="hint small dim">It is the same key as Ads → HYROS Ad Tracking.</div></div>') +
      '</div>';
    html += '<div id="hyros-out" class="mt"></div>';
    html += '<details class="card mt"><summary class="small dim">Endpoint paths (from the Hyros ' +
      'API, editable if they change)</summary><div class="row mt">' +
      Object.keys(info.paths || {}).map(function (kind) {
        return '<div class="field"><label>' + h(kind) + '</label>' +
          '<input type="text" id="hyros-path-' + h(kind) + '" value="' + h(info.paths[kind]) + '"></div>';
      }).join('') + '</div><button class="btn sm" data-act="hyros-paths">Save paths</button>' +
      '</details>';
    return html;
  }

  function wireAgent() { }

  // ---- upgrades: the affiliate tool shelf (read-only, hard-coded in engine/upgrades.py)
  function viewOffers(d) {
    var html = pageHead('Upgrades', 'Your own affiliate tools and links. This shelf is read-only.',
      '');
    html += '<div class="callout"><strong><span id="upgrade-count">' +
      num(state.upgradesLoaded ? state.upgrades.length : 0) + '</span>' +
      ' recommended tools</strong> - pick the ones you need, sign up directly with the provider. ' +
      'Some links are affiliate links: we may earn a commission at no extra cost to you. ' +
      'Lead Studio works without any of them.</div>';
    html += '<div id="offer-tabs" class="toolbar" style="margin-bottom:10px"></div>';
    html += '<div id="offers-box"><div class="small dim">Loading tools...</div></div>';
    setTimeout(paintUpgradesFromShelf, 20);
    return html;
  }

  function splitKeywords(value) {
    return String(value || '').split(',').map(function (k) { return k.trim(); }).filter(Boolean);
  }

  function paintUpgradesFromShelf() {
    loadUpgrades().then(function (list) {
      state.upgrades = list;
      paintChrome();
      if (state.view === 'offers') paintUpgrades();
    });
  }

  function paintUpgrades() {
    var box = $('#offers-box');
    if (!box) return;
    var list = state.upgrades || [];
    var countEl = $('#upgrade-count');
    if (countEl) countEl.textContent = num(list.length);
    if (!list.length) {
      box.innerHTML = '<div class="card"><div class="empty"><div class="big">No tools in the shelf</div>' +
        '<p>The shelf is built into the app in <span class="mono">engine/upgrades.py</span>. ' +
        'It is separate from the offers you manage in Radar.</p></div></div>';
      return;
    }
    box.innerHTML = '<div class="grid cols-2">' + list.map(function (o) {
      var host = ((o.url || '').replace(/^https?:\/\//, '').split('/')[0] || 'site').replace(/^www\./, '');
      return '<div class="card" data-cat="' + h(o.category || 'other') + '"><div class="card-head"><div><h2>' + h(o.name) + '</h2>' +
        '<div class="card-sub">' + h(o.category || 'other') + '</div></div>' +
        '<div class="spacer"></div>' + (o.commission ?
          '<span class="badge grey">' + h(o.commission) + '</span>' : '') + '</div>' +
        '<div class="small muted" style="min-height:34px">' + h((o.description || '').slice(0, 140)) + '</div>' +
        (o.free ? '<div class="small" style="margin-top:8px"><strong>' + h(o.free) + '</strong></div>' : '') +
        (o.terms ? '<div class="small dim" style="margin-top:4px">' + h(o.terms) + '</div>' : '') +
        '<div style="margin:10px 0 12px">' + (o.url ?
          '<a class="btn primary big" href="' + h(o.url) + '" target="_blank" rel="noopener sponsored">Visit ' +
          h(host) + ' &rarr;</a>' :
          '<span class="btn big" style="opacity:.45;cursor:default">No link yet</span>') + '</div>' +
        '<div class="merge-chips">' + splitKeywords(o.keywords).slice(0, 6).map(function (k) {
          return '<span class="chip">' + h(k) + '</span>';
        }).join('') + '</div>' +
        '<div class="toolbar mt" style="margin-bottom:0">' +
        '<button class="btn sm" data-open-upgrade="' + o.id + '">What it does</button></div></div>';
    }).join('') + '</div>';

    drawOfferTabs();
    $$('[data-open-upgrade]').forEach(function (b) {
      b.onclick = function () { upgradeInfo(Number(b.dataset.openUpgrade)); };
    });
  }

  function upgradeInfo(id) {
    var o = (state.upgrades || []).filter(function (x) { return x.id === id; })[0];
    if (!o) return;
    openModal({
      wide: true, title: 'Recommended tool',
      body: '<div class="callout"><strong>' + h(o.name) + '</strong> - ' + h(o.category || 'other') +
        (o.commission ? ' - ' + h(o.commission) : '') + '</div>' +
        '<p class="small">' + h(o.description || 'No description in the pack.') + '</p>' +
        (o.free ? '<div class="field"><label>Free option</label>' + h(o.free) + '</div>' : '') +
        (o.terms ? '<div class="field"><label>Terms</label>' + h(o.terms) + '</div>' : '') +
        '<div class="field"><label>Where to sign up</label>' +
        (o.url ? '<a href="' + h(o.url) + '" target="_blank" rel="noopener sponsored">' + h(o.url) + '</a>' :
          '<span class="dim">not set</span>') + '</div>' +
        '<div class="merge-chips">' + splitKeywords(o.keywords).map(function (k) {
          return '<span class="chip">' + h(k) + '</span>';
        }).join('') + '</div>' +
        '<div class="sep"></div><div class="small muted">This shelf is display-only and fixed in the app. ' +
        'It has nothing to do with the offers you manage in Radar.</div>',
      footer: '<button class="btn" data-close>Close</button>' +
        (o.url ? '<a class="btn primary" href="' + h(o.url) + '" target="_blank" rel="noopener sponsored">Visit site &rarr;</a>' : '')
    });
  }

  function offerEditor(id) {
    if (!id) return openOfferEditor(null);
    call('/api/offers').then(function (res) {
      var row = ((res && res.offers) || []).filter(function (x) {
        return Number(x.id) === Number(id);
      })[0];
      if (!row) return toast('That offer no longer exists - pick another.', 'err');
      openOfferEditor(row);
    }).catch(function () { toast('Could not load the offer', 'err'); });
  }

  function openOfferEditor(o) {
    o = o || {};
    var id = o.id ? Number(o.id) : null;
    openModal({
      wide: true,
      title: id ? 'Edit offer' : 'New offer',
      subtitle: 'What you sell. Radar uses these fields to analyse the offer and hunt companies that fit.',
      body: '<div class="row"><div class="field"><label>Offer name</label>' +
        '<input type="text" id="of-name" value="' + h(o.name || '') + '" placeholder="Automated bookkeeping for clinics"></div>' +
        '<div class="field"><label>Category</label>' +
        '<input type="text" id="of-cat" value="' + h(o.category || '') + '" placeholder="accounting"></div></div>' +
        '<div class="field"><label>Your website or offer page (optional)</label>' +
        '<div class="row" style="gap:8px;align-items:center"><input type="text" id="of-link" style="flex:1" value="' +
        h(o.affiliate_url || '') + '" placeholder="https://your-company.com/the-offer">' +
        '<button class="btn sm" type="button" id="of-read" title="Open this page and fill the fields below from it">' +
        'Read the website</button></div>' +
        '<div class="hint">Your own page. This is not an affiliate link and never appears on the Upgrades shelf.</div>' +
        '<div class="hint small dim" id="of-read-status"></div></div>' +
        '<div class="field"><label>What the customer gets</label>' +
        '<textarea id="of-desc" rows="3" placeholder="Monthly bookkeeping, payroll and reporting for small clinics.">' + h(o.description || '') + '</textarea></div>' +
        '<div class="field"><label>Who it fits (comma separated keywords)</label>' +
        '<input type="text" id="of-keywords" value="' + h(o.keywords || '') + '" placeholder="dental, clinic, bookkeeping, payroll">' +
        '<div class="hint">Matched against each lead\'s industry, tags, company, title and notes, and used by the Radar card.</div></div>' +
        '<div class="row"><div class="field"><label>Pitch subject</label>' +
        '<input type="text" id="of-subject" value="' + h(o.pitch_subject || '') + '" placeholder="{{first_name|Hi}} - a thought for {{company}}"></div></div>' +
        '<div class="field"><label>Pitch body</label>' +
        '<textarea id="of-body" rows="6" placeholder="Hi {{first_name|there}}, ...">' + h(o.pitch_body || '') + '</textarea>' +
        '<div class="hint">Merge fields: {{first_name}}, {{company}}, {{offer_link}}, {{offer_description}}.</div></div>',
      footer: '<button class="btn" data-close>Cancel</button>' +
        '<button class="btn primary" id="of-save">Save offer</button>',
      onMount: function (root) {
        var readBtn = $('#of-read', root);
        if (readBtn) readBtn.onclick = function () {
          var url = ($('#of-link', root).value || '').trim();
          if (!url) return toast('Paste the website first', 'err');
          var label = readBtn.textContent;
          readBtn.disabled = true; readBtn.textContent = 'Reading...';
          call('/api/offer/read', { url: url }).then(function (r) {
            readBtn.disabled = false; readBtn.textContent = label;
            if (!r.ok) return toast(r.error || 'Could not read that page', 'err');
            var f = r.fields || {};
            var filled = [];
            [['of-name', 'name'], ['of-cat', 'category'], ['of-desc', 'description'],
             ['of-keywords', 'keywords']].forEach(function (pair) {
              var el = $('#' + pair[0], root);
              var value = String(f[pair[1]] || '').trim();
              if (el && value && !el.value.trim()) { el.value = value; filled.push(pair[1]); }
            });
            var kept = ['name', 'category', 'description', 'keywords'].filter(function (key) {
              return filled.indexOf(key) < 0 && String(f[key] || '').trim();
            });
            var status = $('#of-read-status', root);
            if (status) status.textContent = (filled.length
              ? 'Filled from the page: ' + filled.join(', ') + '.'
              : 'Read ' + (r.url || url) + ' - every field already had text.') +
              (kept.length ? ' Kept your own: ' + kept.join(', ') + '.' : '') +
              (filled.length || kept.length ? ' Check it, then save.' : '');
            toast(filled.length ? 'Filled ' + filled.length + ' field(s) from the page'
                                : 'Read the page - your text was kept');
          }).catch(function () {
            readBtn.disabled = false; readBtn.textContent = label;
            toast('Could not reach the app', 'err');
          });
        };
        $('#of-save', root).onclick = function () {
          var body = {
            id: id || null,
            name: $('#of-name', root).value, category: $('#of-cat', root).value,
            affiliate_url: $('#of-link', root).value,
            keywords: $('#of-keywords', root).value, description: $('#of-desc', root).value,
            pitch_subject: $('#of-subject', root).value, pitch_body: $('#of-body', root).value
          };
          call('/api/offer/save', body).then(function (r) {
            if (!r.ok) return toast(r.error, 'err');
            toast('Offer saved'); closeModal();
            if (r.id) { RA.offerId = Number(r.id); try { localStorage.setItem('ls-radar-offer', String(RA.offerId)); } catch (e) { /* private */ } }
            if (state.view === 'radar') { radarLoad(true); } else { refresh(); }
          });
        };
      }
    });
  }

  function offerMatches(id) {
    call('/api/offer/matches?limit=40&offer_id=' + id).then(function (res) {
      if (!res.ok) return toast(res.error, 'err');
      var rows = res.matches || [];
      var body = '<div class="small dim" style="margin-bottom:10px">' + rows.length +
        ' lead(s) match <strong>' + h(res.offer.name) + '</strong>, best first.</div>';
      if (!rows.length) {
        body += '<div class="empty" style="padding:24px"><div class="big">No matches yet</div>' +
          '<p class="small">Add keywords that describe who needs this offer, or import more leads ' +
          'with an industry column.</p></div>';
      } else {
        body += '<div class="list">' + rows.map(function (m) {
          return '<div class="list-item"><div class="avatar">' + h((m.lead.email || '?').slice(0, 2).toUpperCase()) +
            '</div><div class="grow"><div><strong>' + h(m.lead.company || m.lead.email) + '</strong>' +
            ' <span class="badge blue">score ' + m.score + '</span></div>' +
            '<div class="t-sub">' + h(m.lead.email) + ' · ' + h([m.lead.industry, m.lead.city].filter(Boolean).join(' · ')) +
            '</div></div><div class="nowrap"><button class="btn sm" data-pitch="' + m.lead.id + '">Pitch</button></div></div>';
        }).join('') + '</div>';
      }
      openModal({
        wide: true, title: 'Matched leads: ' + res.offer.name, body: body,
        footer: '<button class="btn" data-close>Close</button>',
        onMount: function (root) {
          $$('[data-pitch]', root).forEach(function (b) {
            b.onclick = function () { pitchModal(res.offer.id, Number(b.dataset.pitch)); };
          });
        }
      });
    });
  }

  function pitchModal(offerId, leadId) {
    function render(useAi) {
      call('/api/offer/pitch', { offer_id: offerId, lead_id: leadId, ai: useAi }).then(function (r) {
        if (!r.ok) return toast(r.error, 'err');
        var body = (r.ai_error ? '<div class="callout"><strong>AI unavailable.</strong> ' +
          h(r.ai_error) + ' Using the template instead.</div>' : '') +
          '<div class="field"><label>Subject</label><input type="text" id="pitch-subject" value="' + h(r.subject) + '"></div>' +
          '<div class="field"><label>Body</label><textarea id="pitch-body" rows="11">' + h(r.body) + '</textarea></div>' +
          (r.link ? '<div class="small dim">Offer link: ' + h(r.link) + '</div>' : '');
        openModal({
          wide: true,
          title: 'Pitch: ' + r.offer,
          subtitle: r.used_ai ? 'Drafted by your default LLM provider - edit before sending.' :
            'From your template - edit before sending.',
          body: body,
          footer: '<button class="btn" data-close>Close</button>' +
            (r.used_ai ? '' : '<button class="btn" id="pitch-ai">Draft with AI</button>') +
            '<button class="btn primary" id="pitch-copy">Copy</button>',
          onMount: function (root) {
            var aiBtn = $('#pitch-ai', root);
            if (aiBtn) aiBtn.onclick = function () { render(true); };
            $('#pitch-copy', root).onclick = function () {
              var text = $('#pitch-subject', root).value + '\n\n' + $('#pitch-body', root).value;
              if (navigator.clipboard) navigator.clipboard.writeText(text);
              toast('Copied to clipboard');
            };
          }
        });
      });
    }
    render(false);
  }

  function offerConnections(id) {
    call('/api/offer/connections?offer_id=' + id).then(function (res) {
      if (!res.ok) return toast(res.error, 'err');
      var rows = res.connections || [];
      var body = '<div class="small dim" style="margin-bottom:10px">How a customer gets connected to ' +
        '<strong>' + h(res.offer.name) + '</strong> once they say yes.</div>';
      body += rows.length ? '<div class="list">' + rows.map(function (c) {
        var conf = c.config_masked || {};
        var detail = Object.keys(conf).map(function (k) { return k + ': ' + conf[k]; }).join(' · ');
        return '<div class="list-item"><div class="avatar">' + h(c.kind.slice(0, 2).toUpperCase()) + '</div>' +
          '<div class="grow"><div><strong>' + h(c.label) + '</strong> <span class="badge grey">' +
          h(c.kind) + '</span></div><div class="t-sub">' + h(detail) + '</div></div>' +
          '<div class="nowrap"><button class="btn sm danger" data-del-conn="' + c.id + '">Remove</button></div></div>';
      }).join('') + '</div>' : '<div class="small dim">No connections yet.</div>';
      body += '<div class="sep"></div><div class="row"><div class="field" style="max-width:150px">' +
        '<label>Type</label><select id="conn-kind"><option value="link">link</option>' +
        '<option value="api_key">api_key</option><option value="mcp">mcp</option>' +
        '<option value="webhook">webhook</option></select></div>' +
        '<div class="field"><label>Label</label><input type="text" id="conn-label" placeholder="Customer portal"></div></div>' +
        '<div class="field"><label>Value (URL, key or MCP command)</label>' +
        '<input type="text" id="conn-value" placeholder="https://app.example.com/connect"></div>' +
        '<button class="btn sm" id="conn-add">Add connection</button>';
      openModal({
        wide: true, title: 'Connections: ' + res.offer.name, body: body,
        footer: '<button class="btn" data-close>Close</button>',
        onMount: function (root) {
          $$('[data-del-conn]', root).forEach(function (b) {
            b.onclick = function () {
              call('/api/offer/connection/delete', { id: Number(b.dataset.delConn) }).then(function (r) {
                if (r.ok) { toast('Removed'); offerConnections(id); } else toast(r.error, 'err');
              });
            };
          });
          $('#conn-add', root).onclick = function () {
            var payload = { offer_id: id, kind: $('#conn-kind', root).value,
              label: $('#conn-label', root).value, value: $('#conn-value', root).value };
            call('/api/offer/connection/add', payload).then(function (r) {
              if (!r.ok) return toast(r.error, 'err');
              toast('Connection saved'); offerConnections(id);
            });
          };
        }
      });
    });
  }

  function llmCard(d) {
    var s = d.llm || {};
    var providers = state.llmProviders || [];
    return '<div class="card mt" id="llm-card"><div class="card-head"><h2>LLM providers</h2>' +
      '<div class="spacer"></div>' + (s.configured
        ? '<span class="badge green">' + h(s.default) + ' · ' + h(s.model) + '</span>'
        : '<span class="badge amber">none configured</span>') + '</div>' +
      '<div class="small muted" style="margin-bottom:10px">Bring your own model: OpenAI, Anthropic ' +
      '(Claude), DeepSeek, Ollama (local; the cloud is pay-as-you-go since Nov 2026) or any ' +
      'OpenAI-compatible endpoint. The default one ' +
      'powers AI enrichment and pitch drafting. Providers that share a base URL act as one pool: a ' +
      'call rotates through the keys and moves on when one is out of quota.</div>' +
      (s.pooled ? '<div class="small dim" style="margin-bottom:10px">Pool: ' + s.pooled +
        ' keys on ' + h(s.pool_base || '') + '</div>' : '') +
      (providers.length ? '<div class="list">' + providers.map(function (p) {
        return '<div class="list-item"><div class="avatar">' + h(p.name.slice(0, 2).toUpperCase()) + '</div>' +
          '<div class="grow"><div><strong>' + h(p.name) + '</strong> ' +
          (p.is_default ? '<span class="badge green">default</span>' : '') +
          (p.has_key ? ' <span class="badge grey">key saved</span>' : ' <span class="badge amber">no key</span>') +
          '</div><div class="t-sub">' + h(p.model) + ' · ' + h(p.base_url) + '</div></div>' +
          '<div class="nowrap">' +
          (p.is_default ? '' : '<button class="btn sm ghost" data-llm-default="' + p.id + '">Make default</button> ') +
          '<button class="btn sm" data-llm-test="' + p.id + '">Test</button> ' +
          '<button class="btn sm danger" data-llm-del="' + p.id + '">Remove</button></div></div>';
      }).join('') + '</div>' : '<div class="small dim">No provider added yet.</div>') +
      '<div class="sep"></div><div class="row">' +
      '<div class="field" style="max-width:190px"><label>Preset</label><select id="llm-preset">' +
      (state.llmPresets || []).map(function (p) {
        return '<option value="' + h(p.id) + '">' + h(p.label) + '</option>';
      }).join('') + '</select></div>' +
      '<div class="field"><label>Name</label><input type="text" id="llm-name" placeholder="My OpenAI"></div>' +
      '<div class="field"><label>Model</label><input type="text" id="llm-model" placeholder="gpt-4o-mini"></div></div>' +
      '<div class="row"><div class="field"><label>Base URL</label>' +
      '<input type="text" id="llm-base" placeholder="https://api.openai.com/v1"></div>' +
      '<div class="field"><label>API key</label><input type="password" id="llm-key" placeholder="sk-..."></div></div>' +
      '<button class="btn primary" data-act="llm-add">Add provider</button></div>';
  }

  function wireLlm() {
    var preset = $('#llm-preset');
    if (preset) {
      preset.onchange = function () {
        var p = (state.llmPresets || []).filter(function (x) { return x.id === preset.value; })[0];
        if (!p) return;
        $('#llm-base').value = p.base_url || '';
        $('#llm-model').value = p.model || '';
        $('#llm-name').value = p.label || '';
      };
    }
    $$('[data-llm-default]').forEach(function (b) {
      b.onclick = function () {
        call('/api/llm/default', { id: Number(b.dataset.llmDefault) }).then(function (r) {
          if (!r.ok) return toast(r.error, 'err');
          toast('Default provider updated'); loadLlm(); refresh();
        });
      };
    });
    $$('[data-llm-test]').forEach(function (b) {
      b.onclick = function () {
        b.disabled = true; b.textContent = 'Testing...';
        call('/api/llm/test', { id: Number(b.dataset.llmTest) }).then(function (r) {
          b.disabled = false; b.textContent = 'Test';
          if (r.ok) toast(r.provider + ' answered: "' + r.reply + '"');
          else toast(r.error || 'Test failed', 'err');
        });
      };
    });
    $$('[data-llm-del]').forEach(function (b) {
      b.onclick = function () {
        if (!confirm('Remove this provider?')) return;
        call('/api/llm/delete', { id: Number(b.dataset.llmDel) }).then(function (r) {
          if (r.ok) { toast('Removed'); loadLlm(); refresh(); } else toast(r.error, 'err');
        });
      };
    });
  }

  // ---- MCP connections (another server the app calls, not the app as a server)
  function mcpCard(d) {
    var list = d.mcp || [];
    var mr = d.manyreach || { counts: {} };
    var ls = mr.leads_sync || {};
    var leadsNote = !ls.page ? 'No walk yet.'
      : num(ls.prospects || 0) + ' prospects read, ' + num(ls.added || 0) + ' new leads' +
        (ls.complete ? ' - the whole CRM is in' : ' - stopped at page ' + num(ls.page));
    var up = mr.uploads || {};
    var uploadNote = !up.cursor ? 'Nothing uploaded yet.'
      : num(up.uploaded || 0) + ' sent (' + num(up.inserted || 0) + ' new, ' +
        num(up.updated || 0) + ' enriched)' +
        (up.complete ? ' - all sent' : ' - stopped at ' + num(up.cursor));
    return '<div class="card mt" id="mcp-card"><div class="card-head"><h2>MCP connections</h2>' +
      '<div class="spacer"></div><span class="small dim">remote MCP servers this app calls</span></div>' +
      '<div class="small muted" style="margin-bottom:10px">Manyreach runs over its own MCP server ' +
      '(Streamable HTTP + OAuth). Connecting opens the browser once; the tokens stay in ' +
      '<span class="mono">data/settings.json</span> on this computer and never in the repository.</div>' +
      (list.length ? '<div class="list">' + list.map(function (c) {
        return '<div class="list-item"><div class="avatar">' +
          h((c.label || c.name).slice(0, 2).toUpperCase()) + '</div>' +
          '<div class="grow"><div><strong>' + h(c.label) + '</strong> ' +
          (c.connected ? '<span class="badge green">connected</span>'
            : '<span class="badge grey">not connected</span>') +
          (c.expired ? ' <span class="badge amber">expired</span>' : '') + '</div>' +
          '<div class="t-sub">' + h(c.note) + '</div>' +
          '<div class="t-sub mono">' + h(c.url) + '</div></div>' +
          '<div class="nowrap">' +
          (c.connected
            ? '<button class="btn sm" data-mcp-pull="' + h(c.name) + '">Download</button> ' +
              '<button class="btn sm" data-mcp-tools="' + h(c.name) + '">Tools</button> ' +
              '<button class="btn sm danger" data-mcp-off="' + h(c.name) + '">Disconnect</button>'
            : '<button class="btn sm primary" data-mcp-on="' + h(c.name) + '">Connect</button>') +
          '</div></div>';
      }).join('') + '</div>' : '<div class="small dim">No MCP connection defined.</div>') +
      '<div class="sep"></div>' +
      '<div class="small muted">Or skip OAuth: paste the Manyreach REST API key ' +
      '(<span class="mono">X-API-Key</span>). It paginates 1000 rows a page and fills the same lists.</div>' +
      '<div class="row"><div class="field"><label>Manyreach API key</label>' +
      '<input type="password" id="mr-key" placeholder="' +
      (mr.has_key ? 'a key is saved - paste a new one to replace it' : 'paste the API key') +
      '"></div><div class="field"><label>&nbsp;</label>' +
      '<button class="btn" data-act="mr-save">Save key</button> ' +
      '<button class="btn primary" data-act="mr-sync"' + (mr.has_key ? '' : ' disabled') +
      '>Sync campaigns &amp; senders</button></div></div>' +
      '<div class="small dim">' + (mr.has_key
        ? (num((mr.counts || {}).campaigns || 0) + ' campaigns and ' +
           num((mr.counts || {}).senders || 0) + ' senders stored' +
           (mr.last_sync ? ' · last sync ' + fmtWhen(mr.last_sync) : ''))
        : 'No API key yet.') + '</div>' +
      '<div class="small dim" style="margin-top:6px">' +
      ((mr.in_app && (mr.in_app.mailboxes || mr.in_app.sequences))
        ? 'In the app: <strong>' + num(mr.in_app.mailboxes) + ' mailboxes</strong> and <strong>' +
          num(mr.in_app.sequences) + ' sequences</strong> came from Manyreach. '
        : '') +
      (((mr.counts || {}).senders || (mr.counts || {}).campaigns)
        ? '<button class="btn sm" data-act="mr-import">Put senders in Mailboxes, campaigns in Sequences</button>'
        : '') + '</div>' +
      '<div class="sep"></div>' +
      '<div class="small muted">The CRM\'s own prospect list, read straight from ' +
      '<span class="mono">/api/v2/prospects</span> into Leads. Addresses already in Leads are ' +
      'skipped, so running it again only brings in what is new.</div>' +
      '<div class="toolbar" style="margin-bottom:0">' +
      '<button class="btn primary" data-act="mr-leads"' + (mr.has_key ? '' : ' disabled') +
      '>Read leads from Manyreach CRM</button>' +
      '<span class="small dim">' + leadsNote + '</span></div>' +
      '<div class="sep"></div>' +
      '<div class="small muted">Send the other way: every lead with an email goes to the CRM\'s ' +
      '<span class="mono">/api/v2/prospects/bulk</span>, 100 at a time. An address the CRM has ' +
      'never seen is added; one it already holds is updated in place, so this both uploads and ' +
      'enriches.</div>' +
      '<div class="toolbar" style="margin-bottom:0">' +
      '<button class="btn primary" data-act="mr-upload"' + (mr.has_key ? '' : ' disabled') +
      '>Upload to Manyreach</button>' +
      '<select id="mr-up-source"><option value="leads">from Leads</option>' +
      '<option value="domains">from Domains</option></select>' +
      '<span class="small dim">' + uploadNote + '</span></div>' +
      '<div class="sep"></div><div class="row">' +
      '<div class="field"><label>Add another MCP server</label>' +
      '<input type="text" id="mcp-name" placeholder="Instantly"></div>' +
      '<div class="field"><label>MCP URL</label>' +
      '<input type="text" id="mcp-url" placeholder="https://mcp.instantly.ai/mcp/your-key"></div>' +
      '<div class="field"><label>Token <span class="dim">(optional)</span></label>' +
      '<input type="password" id="mcp-token" placeholder="for servers without OAuth"></div></div>' +
      '<button class="btn" data-act="mcp-add">Add server</button>' +
      '<div class="hint small dim mt">Known remote servers: Instantly ' +
      '(<span class="mono">https://mcp.instantly.ai/mcp/&lt;key&gt;</span>), lemlist and Apify ' +
      '(both OAuth). Smartlead publishes SSE only, which this client does not speak.</div>' +
      '<div id="mcp-out" class="mt"></div></div>';
  }

  function renderMcpItems(name, items) {
    var box = $('#mcp-out');
    if (!box) return;
    function block(title, rows, withStatus) {
      return '<div class="card" style="background:var(--panel-2)">' +
        '<div class="card-head"><h3>' + h(title) + '</h3><div class="spacer"></div>' +
        '<span class="badge grey">' + rows.length + '</span></div>' +
        (rows.length
          ? '<div class="table-wrap"><table><thead><tr><th>Name</th><th>Status</th></tr></thead>' +
            '<tbody>' + rows.map(function (row) {
              return '<tr><td class="small">' + h(row.name) + '</td>' +
                '<td><span class="badge ' + (row.status === 'warmup' ? 'amber' : 'grey') + '">' +
                h(row.status || '-') + '</span></td></tr>';
            }).join('') + '</tbody></table></div>'
          : '<div class="small dim">nothing stored yet</div>') + '</div>';
    }
    var campaigns = (items || []).filter(function (item) { return item.kind === 'campaigns'; });
    var senders = (items || []).filter(function (item) { return item.kind === 'senders'; });
    box.innerHTML = '<div class="small dim" style="margin-bottom:8px">Stored from ' + h(name) +
      ', refreshed on demand.</div><div class="grid cols-2">' +
      block('Campaigns', campaigns) + block('Senders', senders) + '</div>';
  }

  function renderMcpTools(name, tools) {
    var box = $('#mcp-out');
    if (!box) return;
    if (!tools || !tools.length) {
      box.innerHTML = '<div class="small dim">That server exposes no tools.</div>';
      return;
    }
    box.innerHTML = '<div class="card" style="background:var(--panel-2)">' +
      '<div class="card-head"><h3>' + h(name) + ' tools</h3><div class="spacer"></div>' +
      '<span class="badge grey">' + tools.length + '</span></div>' +
      '<div class="field"><label>Tool</label><select id="mcp-tool">' + tools.map(function (tool) {
        return '<option value="' + h(tool.name) + '">' + h(tool.name) + '</option>';
      }).join('') + '</select></div>' +
      '<div class="hint small dim" id="mcp-tool-desc">' +
      h(tools[0].description || '') + '</div>' +
      '<div class="field"><label>Arguments <span class="dim">(JSON)</span></label>' +
      '<textarea id="mcp-args" rows="3"></textarea></div>' +
      '<button class="btn primary" id="mcp-run">Run</button>' +
      '<div id="mcp-answer" class="mt"></div></div>';

    var select = $('#mcp-tool');
    var args = $('#mcp-args');
    var describe = function () {
      var tool = tools.filter(function (x) { return x.name === select.value; })[0] || tools[0];
      $('#mcp-tool-desc').textContent = tool.description || '';
      var skeleton = {};
      Object.keys((tool.schema && tool.schema.properties) || {}).forEach(function (key) {
        var type = (tool.schema.properties[key] || {}).type;
        skeleton[key] = type === 'number' || type === 'integer' ? 0
          : (type === 'array' ? [] : '');
      });
      args.value = JSON.stringify(skeleton, null, 1);
    };
    select.onchange = describe;
    describe();

    $('#mcp-run').onclick = function () {
      var answer = $('#mcp-answer');
      answer.innerHTML = '<div class="small dim">Calling...</div>';
      call('/api/mcp/call', { name: name, tool: select.value, arguments: args.value })
        .then(function (r) {
          if (!r.ok) {
            answer.innerHTML = '<div class="callout" style="border-left-color:var(--red)">' +
              h(r.error || 'The tool failed') + '</div>';
            return;
          }
          answer.innerHTML = '<pre class="log">' +
            h(r.text || JSON.stringify(r.result, null, 1)) + '</pre>';
        });
    };
  }

  function wireMcp() {
    $$('[data-mcp-on]').forEach(function (button) {
      button.onclick = function () {
        var name = button.dataset.mcpOn;
        button.disabled = true;
        call('/api/mcp/start', { name: name }).then(function (r) {
          button.disabled = false;
          if (!r.ok) return toast(r.error || 'Could not start the sign-in', 'err');
          if (r.open) {                      // the server takes no token at all
            toast(r.message || 'Connected - this server needs no sign-in', 'ok');
            refresh();
            return;
          }
          window.open(r.url, '_blank');
          toast('Approve the sign-in in the browser tab');
          var tries = 0;
          var timer = setInterval(function () {
            tries += 1;
            if (tries > 24) { clearInterval(timer); return; }
            call('/api/mcp/status', {}).then(function (state_res) {
              var row = (state_res.connections || []).filter(function (c) {
                return c.name === name;
              })[0];
              if (state_res.ok && row && row.connected) {
                clearInterval(timer);
                toast('Connected', 'ok');
                refresh();
              }
            });
          }, 5000);
        });
      };
    });
    $$('[data-mcp-pull]').forEach(function (button) {
      button.onclick = function () {
        var name = button.dataset.mcpPull;
        var box = $('#mcp-out');
        button.disabled = true;
        if (box) box.innerHTML = '<div class="small dim">Downloading campaigns and senders...</div>';
        call('/api/mcp/pull', { name: name }).then(function (r) {
          button.disabled = false;
          if (!r.ok) {
            var reason = (r.results || []).filter(function (row) { return !row.ok; })
              .map(function (row) { return row.error; }).join(' ');
            if (box) box.innerHTML = '<div class="callout" style="border-left-color:var(--red)">' +
              h(r.error || reason || 'The download failed') + '</div>';
            return;
          }
          renderMcpItems(name, r.items || []);
          toast((r.items || []).length + ' records stored');
        });
      };
    });
    $$('[data-mcp-off]').forEach(function (button) {
      button.onclick = function () {
        call('/api/mcp/disconnect', { name: button.dataset.mcpOff }).then(function (r) {
          if (!r.ok) return toast(r.error, 'err');
          toast('Disconnected');
          refresh();
        });
      };
    });
    $$('[data-mcp-tools]').forEach(function (button) {
      button.onclick = function () {
        var name = button.dataset.mcpTools;
        var box = $('#mcp-out');
        if (box) box.innerHTML = '<div class="small dim">Asking ' + h(name) + '...</div>';
        call('/api/mcp/tools', { name: name }).then(function (r) {
          if (!r.ok) {
            if (box) box.innerHTML = '<div class="callout" style="border-left-color:var(--red)">' +
              h(r.error) + '</div>';
            return;
          }
          renderMcpTools(name, r.tools || []);
        });
      };
    });
  }

  function loadLlm() {
    return call('/api/llm/providers').then(function (res) {
      if (!res.ok) return;
      state.llmProviders = res.providers || [];
      state.llmPresets = res.presets || [];
      if (state.view === 'settings') render();
    });
  }

  // ---- offers: category tabs + per-offer workspace
  function drawOfferTabs() {
    var box = $('#offer-tabs');
    if (!box) return;
    var offers = state.upgrades || [];
    var cats = [];
    offers.forEach(function (o) {
      var c = o.category || 'other';
      if (cats.indexOf(c) < 0) cats.push(c);
    });
    cats.sort();
    var html = '<span class="chip" data-tab="">all ' + offers.length + '</span>';
    cats.forEach(function (c) {
      var n = offers.filter(function (o) { return (o.category || 'other') === c; }).length;
      html += '<span class="chip" data-tab="' + h(c) + '">' + h(c) + ' ' + n + '</span>';
    });
    box.innerHTML = html;
    $$('[data-tab]', box).forEach(function (chip) {
      var on = (chip.dataset.tab || '') === (state.offerCat || '');
      chip.style.borderColor = on ? 'var(--accent)' : '';
      chip.style.color = on ? '#cfe0ff' : '';
      chip.onclick = function () {
        state.offerCat = chip.dataset.tab || '';
        drawOfferTabs();
      };
    });
    $$('[data-cat]').forEach(function (card) {
      card.style.display = (!state.offerCat || card.dataset.cat === state.offerCat) ? '' : 'none';
    });
  }

  // ---- match: describe your business -> leads that fit
  function viewMatch(d) {
    var llmOk = (d.llm || {}).configured;
    var html = pageHead('Match', 'Describe what you sell, or paste your website - the app finds the leads that fit.');
    html += '<div class="callout' + (llmOk ? ' green' : '') + '">' +
      (llmOk ? 'Using <strong>' + h(d.llm.default) + '</strong> to read your description.'
             : 'No LLM provider: matching falls back to keyword extraction. Add a provider in Settings for better results.') +
      '</div>';
    html += '<div class="card"><div class="field"><label>What do you sell, and to whom?</label>' +
      '<textarea id="match-text" rows="5" placeholder="We provide automated bookkeeping and monthly reporting for small accounting firms and ecommerce stores in the EU..."></textarea></div>' +
      '<div class="row"><div class="field"><label>...or a website to read</label>' +
      '<input type="text" id="match-url" placeholder="acme.com"></div>' +
      '<div class="field" style="max-width:120px"><label>Leads</label>' +
      '<input type="number" id="match-limit" value="25" min="5" max="200"></div></div>' +
      '<button class="btn primary" data-act="run-match">Find matching leads</button></div>' +
      '<div id="match-results"></div>';
    return html;
  }

  function runMatch() {
    var text = ($('#match-text') || {}).value || '';
    var url = ($('#match-url') || {}).value || '';
    if (!text.trim() && !url.trim()) return toast('Describe your business or paste a website', 'err');
    var box = $('#match-results');
    box.innerHTML = '<div class="card"><div class="small dim">Reading and scoring leads...</div></div>';
    call('/api/match', { text: text, url: url, limit: Number(($('#match-limit') || {}).value || 25) })
      .then(function (r) {
        if (!r.ok) { box.innerHTML = '<div class="callout">' + h(r.error) + '</div>'; return; }
        var p = r.profile || {};
        var head = '<div class="small dim" style="margin:12px 0">' + num(r.found) + ' of ' + num(r.scanned) +
          ' leads match · keywords: ' + h((p.keywords || []).slice(0, 8).join(', ')) +
          (p.used_ai ? ' · read by AI' : '') + (p.ai_error ? ' · ' + h(p.ai_error) : '') + '</div>';
        if (!r.matches.length) {
          box.innerHTML = head + '<div class="card"><div class="empty" style="padding:24px">' +
            '<div class="big">Nothing matched</div><p class="small">Try more concrete words ' +
            '(the industry and the job title of the person you want), or import more leads.</p></div></div>';
          return;
        }
        var offers = '';
        box.innerHTML = head + '<div class="card tight" style="padding:0"><div class="toolbar" style="padding:10px 12px;margin:0;border-bottom:1px solid var(--line)">' +
          '<span class="small dim">These are your own leads, scored against what you described.</span></div><div class="list">' +
          r.matches.map(function (m) {
            return '<div class="list-item"><div class="avatar">' + h((m.lead.email || '?').slice(0, 2).toUpperCase()) +
              '</div><div class="grow"><div><strong>' + h(m.lead.company || m.lead.email) + '</strong> ' +
              '<span class="badge blue">score ' + m.score + '</span></div>' +
              '<div class="t-sub">' + h(m.lead.email) + ' · ' + h([m.lead.industry, m.lead.title, m.lead.city].filter(Boolean).join(' · ')) +
              '</div><div class="small dim">' + h(m.reason) + '</div></div>' +
              '<div class="nowrap"><button class="btn sm ghost" data-copy-email="' + h(m.lead.email) + '">Copy email</button></div></div>';
          }).join('') + '</div></div>';
        $$('[data-copy-email]').forEach(function (b) {
          b.onclick = function () {
            if (navigator.clipboard) navigator.clipboard.writeText(b.dataset.copyEmail);
            toast('Copied ' + b.dataset.copyEmail);
          };
        });
      });
  }

  function renderChat() {
    var log = $('#chat-log');
    if (!log) return;
    if (!state.chatHistory.length) {
      log.innerHTML = '<div class="small dim">Ask it anything about this workspace. It can search leads, ' +
        'run jobs, add offers and read signals - it cannot delete or send email.</div>';
      return;
    }
    log.innerHTML = state.chatHistory.map(function (m) {
      var mine = m.role === 'user';
      var body = m.tool ? '<div class="small dim">used tool: ' + h(m.tool) + '</div>' : '';
      return '<div style="align-self:' + (mine ? 'flex-end' : 'flex-start') + ';max-width:88%;' +
        'background:' + (mine ? 'var(--accent-soft)' : 'var(--panel-2)') + ';border:1px solid var(--line);' +
        'border-radius:10px;padding:8px 11px"><div class="small">' + h(m.content).replace(/\n/g, '<br>') + '</div>' + body + '</div>';
    }).join('');
    log.scrollTop = log.scrollHeight;
  }

  function wireChat() {
    renderChat();
    var send = $('#chat-send');
    if (send) send.onclick = sendChat;
    var input = $('#chat-input');
    if (input) input.onkeydown = function (e) { if (e.key === 'Enter') sendChat(); };
  }

  function sendChat() {
    var input = $('#chat-input');
    if (!input) return;
    var message = input.value.trim();
    if (!message) return;
    input.value = '';
    state.chatHistory.push({ role: 'user', content: message });
    renderChat();
    var btn = $('#chat-send');
    if (btn) { btn.disabled = true; btn.innerHTML = '<span class="spin"></span>'; }
    call('/api/chat', { message: message, history: state.chatHistory.slice(-8) }).then(function (r) {
      if (btn) { btn.disabled = false; btn.textContent = 'Send'; }
      if (!r.ok) {
        state.chatHistory.push({ role: 'assistant', content: r.error || 'Failed.' });
      } else {
        (r.steps || []).forEach(function (s) {
          state.chatHistory.push({ role: 'assistant', content: 'Running ' + s.tool + '...', tool: s.tool });
        });
        state.chatHistory.push({ role: 'assistant', content: r.answer || '(no answer)' });
      }
      renderChat();
    });
  }

  function connectMailbox(id, provider) {
    call('/api/oauth/start', { mailbox_id: id, provider: provider }).then(function (r) {
      if (!r.ok) return toast(r.error, 'err');
      window.open(r.url, '_blank');
      toast('Finish the sign-in in the new tab, then reload');
    });
  }

  // ---- brands (lookalike & scam watch)
  function viewBrands(d) {
    var auto = d.automation || {};
    var html = pageHead('Brands', 'Watch any number of businesses for copies, lookalikes and scam clones.',
      '<button class="btn" data-act="import-brands">Import list</button>');
    html += '<div class="callout"><strong>' + num(auto.brands || 0) + ' brands watched</strong> · ' +
      num(auto.brand_findings || 0) + ' findings so far. The scan builds the names a fake shop would ' +
      'use, checks which are registered and accepting mail, and cross-checks the new-domain and ' +
      'phishing feeds. It rotates through the list, so a large list is covered over several runs.</div>';

    html += '<div class="card tight" style="margin-bottom:12px"><div class="toolbar" style="margin:0">' +
      '<input type="text" id="brand-name" placeholder="Brand name (optional)" style="max-width:220px">' +
      '<input type="text" id="brand-domain" placeholder="acme.com" style="max-width:220px">' +
      '<button class="btn primary" data-act="add-brand">Add brand</button>' +
      '<div class="spacer" style="flex:1"></div>' +
      '<span class="small dim">Scan a brand now to see its case file immediately.</span></div></div>';

    html += '<div id="brands-box"><div class="small dim">Loading brands...</div></div>';
    setTimeout(loadBrands, 20);
    return html;
  }

  function loadBrands() {
    call('/api/brands').then(function (res) {
      var box = $('#brands-box');
      if (!box) return;
      if (!res.ok) { box.innerHTML = '<div class="small dim">' + h(res.error) + '</div>'; return; }
      if (!res.brands.length) {
        box.innerHTML = '<div class="card"><div class="empty"><div class="big">No brands monitored yet</div>' +
          '<p>Add the domain of a brand you want to protect - your own, or a client\'s. ' +
          'Brand watch then looks for lookalike registrations, fake shops and phishing listed ' +
          'against that name.</p></div></div>';
        return;
      }
      box.innerHTML = '<div class="card tight" style="padding:0"><div class="table-wrap"><table><thead><tr>' +
        '<th>Brand</th><th class="num">Live lookalikes</th><th class="num">New registrations</th>' +
        '<th class="num">Listed</th><th>Last scan</th><th></th></tr></thead><tbody>' +
        res.brands.map(function (b) {
          return '<tr><td><div class="t-email">' + h(b.name) + '</div>' +
            '<div class="t-sub">' + h(b.domain) + '</div></td>' +
            '<td class="num">' + (b.live ? '<span class="badge red">' + num(b.live) + '</span>' : '0') + '</td>' +
            '<td class="num">' + num(b.nrd) + '</td>' +
            '<td class="num">' + num(b.listed) + '</td>' +
            '<td class="small dim nowrap">' + (b.last_scan_ts ? fmtWhen(b.last_scan_ts) : 'never') + '</td>' +
            '<td class="right nowrap">' +
            '<button class="btn sm" data-scan="' + b.id + '">Scan now</button> ' +
            '<button class="btn sm ghost" data-cases="' + b.id + '">Cases</button> ' +
            '<button class="btn sm danger" data-del-brand="' + b.id + '">Remove</button></td></tr>';
        }).join('') + '</tbody></table></div></div>';
      $$('[data-scan]').forEach(function (btn) {
        btn.onclick = function () {
          btn.disabled = true; btn.innerHTML = '<span class="spin"></span> scanning';
          call('/api/brand/scan', { id: Number(btn.dataset.scan) }).then(function (r) {
            btn.disabled = false; btn.textContent = 'Scan now';
            if (!r.ok) return toast(r.error, 'err');
            toast(r.count ? r.count + ' finding(s) for ' + r.brand : 'No new findings for ' + r.brand);
            loadBrands(); refresh();
            if (r.count) brandCases(Number(btn.dataset.scan));
          });
        };
      });
      $$('[data-cases]').forEach(function (btn) {
        btn.onclick = function () { brandCases(Number(btn.dataset.cases)); };
      });
      $$('[data-del-brand]').forEach(function (btn) {
        btn.onclick = function () {
          if (!confirm('Stop monitoring this brand? Its findings stay in the Signals feed.')) return;
          call('/api/brand/delete', { id: Number(btn.dataset.delBrand) }).then(function (r) {
            if (r.ok) { toast('Removed'); loadBrands(); refresh(); } else toast(r.error, 'err');
          });
        };
      });
    });
  }

  function brandCases(id) {
    call('/api/brand/cases?brand_id=' + id).then(function (res) {
      if (!res.ok) return toast(res.error, 'err');
      var b = res.brand;
      var body = '<div class="toolbar" style="margin:0 0 10px"><span class="small dim">' +
        num(res.cases.length) + ' findings for ' + h(b.domain) + '</span>' +
        '<div class="spacer" style="flex:1"></div>' +
        '<a class="btn sm" href="/brand/cases.csv?brand_id=' + id + '&t=' + encodeURIComponent(TOKEN) + '">Export CSV</a></div>';
      if (!res.cases.length) {
        body += '<div class="empty" style="padding:24px"><div class="big">No copies found</div>' +
          '<p class="small">Nothing registered looks like this brand right now. Run the scan again ' +
          'after the next new-domain feed arrives.</p></div>';
      } else {
        body += '<div class="list">' + res.cases.map(function (c) {
          var payload = {};
          try { payload = JSON.parse(c.payload || '{}'); } catch (e) {}
          var cls = c.kind === 'lookalike_live' ? (payload.has_mail ? 'red' : 'amber')
            : (c.kind === 'lookalike_listed' ? 'violet' : 'blue');
          return '<div class="list-item"><div class="avatar">' + h(c.domain.slice(0, 2).toUpperCase()) +
            '</div><div class="grow"><div><span class="badge ' + cls + '">' + h(c.kind.replace('lookalike_', '')) +
            '</span> <strong>' + h(c.domain) + '</strong></div>' +
            '<div class="t-sub">' + h(c.title || '') + (payload.has_mail ? ' · accepts mail' : '') +
            (payload.score ? ' · score ' + payload.score : '') + ' · ' + fmtWhen(c.ts) + '</div></div>' +
            '<div class="nowrap"><a class="btn sm ghost" href="https://' + h(c.domain) +
            '" target="_blank" rel="noopener">Open</a></div></div>';
        }).join('') + '</div>';
      }
      openModal({
        wide: true, title: 'Case file: ' + b.name, subtitle: b.domain + ' - nothing here is proof of ' +
          'fraud, only that the name exists. Verify before you accuse anyone.',
        body: body, footer: '<button class="btn" data-close>Close</button>'
      });
    });
  }

  function importBrands() {
    openModal({
      title: 'Import brands to watch',
      subtitle: 'One per line: "Brand name, domain.com" or just the domain.',
      body: '<div class="field"><textarea id="bi-text" rows="10" placeholder="Acme Widgets, acme.com&#10;other-brand.com"></textarea>' +
        '<div class="hint">Up to a few thousand lines. Duplicates are ignored, and a URL is reduced ' +
        'to its domain.</div></div>',
      footer: '<button class="btn" data-close>Cancel</button>' +
        '<button class="btn primary" id="bi-go">Import</button>',
      onMount: function (root) {
        $('#bi-go', root).onclick = function () {
          call('/api/brand/import', { text: $('#bi-text', root).value }).then(function (r) {
            if (!r.ok) return toast(r.error, 'err');
            toast('Imported ' + r.added + ' brand(s)'); closeModal(); loadBrands(); refresh();
          });
        };
      }
    });
  }

  // ---- mailboxes
  function viewMailboxes(d) {
    var html = pageHead('Mailboxes', 'Send from your own inbox - no third-party sender in the middle.',
      '<button class="btn primary" data-act="new-box">Add mailbox</button>');
    html += '<div class="card" id="deliver-card" style="margin-bottom:14px">' +
      '<div class="small dim">Reading sender health...</div></div>';
    setTimeout(loadDeliver, 20);
    html += '<div class="card" style="margin-bottom:14px" id="box-setup-card">' +
      '<div class="card-head"><h2>Bulk setup from a senders sheet</h2><div class="spacer"></div>' +
      '<span class="small dim">address, password, SMTP and IMAP in one CSV</span></div>' +
      '<div class="small dim">A Manyreach export carries no passwords, so those mailboxes can ' +
      'never sign in. This reads the provider sheet (email, password, smtp_host, smtp_port, ' +
      'smtp_security, imap_host, imap_port, connect_now), fills the mailbox that already has ' +
      'that address instead of duplicating it, and never blanks a saved password.</div>' +
      '<div class="row" style="margin-top:12px;align-items:end;gap:10px">' +
      '<div class="grow field"><label>Senders CSV on this computer</label>' +
      '<input type="text" id="box-csv" placeholder="C:\\...\\SEZNAM_SENDERS.csv"></div>' +
      '<button class="btn" data-act="box-csv-browse">Browse...</button>' +
      '<button class="btn primary" data-act="box-csv-import">Import</button></div>' +
      '<label class="check" style="margin-top:10px"><input type="checkbox" id="box-csv-all"> ' +
      'Activate every row (leave off: only rows marked connect_now = yes go live, the rest ' +
      'are imported paused as reserve)</label>' +
      '<label class="check" style="margin-top:8px"><input type="checkbox" id="box-csv-eu" checked> ' +
      'Also fill this password into every Seznam (.eu) mailbox that has none and turn them on ' +
      '(one Seznam account holds aliases on many of the same domains)</label>' +
      '<div id="box-csv-result" class="small dim" style="margin-top:8px"></div>' +
      '<div class="sep"></div>' +
      '<div class="row" style="align-items:end;gap:10px">' +
      '<div class="grow field"><label>Only these domains (comma separated, blank = all)</label>' +
      '<input type="text" id="box-scope" placeholder=".eu for every Seznam address, or efficientads.eu"></div>' +
      '<button class="btn" data-act="box-test-all">Test every login</button>' +
      '<button class="btn" data-act="box-send-all">Send a real test from each</button></div>' +
      '<div class="small dim" style="margin-top:6px">Testing signs in over SMTP and IMAP and ' +
      'stores the result on the mailbox card. Sending puts one short real message in each ' +
      'inbox, spaced out; a blank destination sends it to the mailbox itself.</div>' +
      '<div data-live="mailboxes_test_all"></div><div data-live="mailboxes_send_test"></div>' +
      '<div class="sep"></div>' +
      '<div class="row" style="align-items:end;gap:10px">' +
      '<div class="grow field"><label>Provider DNS sheet (optional; blank checks the sender ' +
      'domains themselves)</label>' +
      '<input type="text" id="box-dns" placeholder="C:\\...\\SEZNAM_DNS_records.csv"></div>' +
      '<button class="btn" data-act="box-dns-check">Check SPF / DKIM / DMARC</button></div>' +
      '<div id="box-dns-result" class="small dim" style="margin-top:8px"></div></div>';
    if (!d.mailboxes.length) {
      html += '<div class="card"><div class="empty"><div class="big">No mailbox connected</div>' +
        '<p>You need an SMTP server to send and an IMAP server to read replies. Gmail, Outlook and most ' +
        'providers need an <strong>app password</strong> - your normal password will be refused.</p>' +
        '<button class="btn primary" data-act="new-box">Add your first mailbox</button>' +
        '<div class="small dim" style="margin-top:14px">Common values: smtp.gmail.com:587 (STARTTLS), ' +
        'smtp-mail.outlook.com:587, smtp.zoho.eu:465 (SSL).</div></div></div>';
      return html;
    }
    html += '<div class="grid cols-2">';
    d.mailboxes.forEach(function (b) {
      var used = Math.min(100, Math.round((b.sent_today / Math.max(1, b.daily_limit)) * 100));
      html += '<div class="card"><div class="card-head"><div><h2>' + h(b.name) + '</h2>' +
        '<div class="card-sub">' + h(b.from_email) + '</div></div><div class="spacer"></div>' +
        '<span class="badge ' + (b.active ? 'green' : 'grey') + '">' + (b.active ? 'active' : 'paused') + '</span></div>' +
        (b.last_test_ts ? '<div class="small" style="margin:6px 0 0;color:' +
          (b.last_test_ok ? 'var(--green)' : 'var(--red)') + '">' +
          (b.last_test_ok ? 'SMTP ok' : 'SMTP failed') +
          (b.last_imap_ok ? ', IMAP ok' : (b.imap_host ? ', IMAP not confirmed' : '')) +
          (b.last_test_detail ? ' - ' + h(b.last_test_detail) : '') + '</div>' : '') +
        '<div class="small muted">SMTP ' + h(b.smtp_host || '—') + ':' + h(b.smtp_port) + ' · ' + h(b.smtp_security) +
        '<br>IMAP ' + h(b.imap_host || 'not set') + (b.imap_host ? ':' + h(b.imap_port) : '') + '</div>' +
        '<div class="usage mt"><div class="small">today</div><div class="track"><div class="fill" ' +
        'style="width:' + used + '%"></div></div><div class="small dim">' + b.sent_today + '/' + b.daily_limit + '</div></div>' +
        '<div class="toolbar" style="margin:0"><button class="btn sm" data-test-box="' + b.id + '">Test connection</button>' +
        '<button class="btn sm" data-send-test="' + b.id + '">Send test email</button>' +
        '<button class="btn sm" data-oauth="google:' + b.id + '">Connect Google</button>' +
        '<button class="btn sm" data-oauth="microsoft:' + b.id + '">Connect Microsoft</button>' +
        '<button class="btn sm" data-edit-box="' + b.id + '">Edit</button>' +
        '<button class="btn sm danger" data-del-box="' + b.id + '">Remove</button></div></div>';
    });
    html += '</div>';
    return html;
  }

  function wireMailboxes() {
    if (BOX_TIMER) clearInterval(BOX_TIMER);
    pollBoxJobs();
    BOX_TIMER = setInterval(pollBoxJobs, 2500);

    $$('[data-edit-box]').forEach(function (b) {
      b.onclick = function () { mailboxForm(Number(b.dataset.editBox)); };
    });
    $$('[data-del-box]').forEach(function (b) {
      b.onclick = function () {
        if (!confirm('Remove this mailbox? Sent emails stay in the history.')) return;
        call('/api/mailbox/delete', { id: Number(b.dataset.delBox) }).then(function (r) {
          if (r.ok) { toast('Mailbox removed'); refresh(); } else toast(r.error, 'err');
        });
      };
    });
    $$('[data-test-box]').forEach(function (b) {
      b.onclick = function () {
        b.disabled = true; b.textContent = 'Testing...';
        call('/api/mailbox/test', { id: Number(b.dataset.testBox) }).then(function (r) {
          b.disabled = false; b.textContent = 'Test connection';
          if (r.ok) toast('SMTP works' + (r.imap === 'ok' ? ' and IMAP works' : '') + '. Ready to send.');
          else toast((r.smtp_detail || 'SMTP failed') + (r.imap === 'failed' ? ' | IMAP: ' + r.imap_detail : ''), 'err');
        });
      };
    });
    $$('[data-send-test]').forEach(function (b) {
      b.onclick = function () { sendTest(Number(b.dataset.sendTest)); };
    });
    $$('[data-oauth]').forEach(function (b) {
      b.onclick = function () {
        var parts = b.dataset.oauth.split(':');
        connectMailbox(Number(parts[1]), parts[0]);
      };
    });
  }

  function dnsTable(r) {
    var rows = (r.domains || []).map(function (d) {
      var badge = function (ok, text, state) {
        return ok ? '<span class="badge green">' + h(text) + '</span>'
                  : '<span class="badge ' + (state === 'amber' ? 'amber' : 'red') + '">' + h(text) + '</span>';
      };
      return '<tr><td class="mono">' + h(d.domain) + '</td>' +
        '<td>' + badge(d.spf === 'ok', 'SPF ' + d.spf) + '</td>' +
        '<td>' + badge(d.dkim_ok === 3, 'DKIM ' + d.dkim_ok + '/3', 'amber') + '</td>' +
        '<td>' + badge(d.dmarc === 'ok', 'DMARC ' + d.dmarc) + '</td>' +
        '<td class="small dim">' +
        ((d.issues && d.issues.length) ? d.issues.map(h).join('<br>') : 'ok') +
        ((d.leftovers && d.leftovers.length)
          ? '<br><span style="color:var(--amber)">' + d.leftovers.map(h).join('<br>') + '</span>' : '') +
        '</td></tr>';
    }).join('');
    return '<div class="small" style="margin-bottom:6px">' + num(r.passing) + ' of ' +
      num(r.checked) + ' domains have SPF, all three DKIM CNAMEs and DMARC.</div>' +
      '<div class="table-wrap"><table class="table small"><thead><tr><th>Domain</th><th>SPF</th>' +
      '<th>DKIM</th><th>DMARC</th><th>Notes</th></tr></thead><tbody>' + rows +
      '</tbody></table></div>';
  }

  // ---- settings
  function viewSettings(d) {
    var s = d.settings, send = s.sending || {}, tr = s.tracking || {}, vf = s.verify || {};
    var html = pageHead('Settings', 'Sending rules, tracking and your own details.');
    html += '<div class="grid cols-2">';

    html += '<div class="card"><div class="card-head"><h2>Sending rules</h2></div>' +
      '<label class="check" style="margin-bottom:12px"><input type="checkbox" id="set-enabled"' +
      (send.enabled ? ' checked' : '') + '> Sending enabled</label>' +
      '<div class="row"><div class="field"><label>Start hour</label>' +
      '<input type="number" id="set-ws" min="0" max="23" value="' + h(send.window_start) + '"></div>' +
      '<div class="field"><label>End hour</label>' +
      '<input type="number" id="set-we" min="0" max="23" value="' + h(send.window_end) + '"></div></div>' +
      '<div class="row"><div class="field"><label>Gap between sends (seconds)</label>' +
      '<input type="number" id="set-gap" min="5" max="3600" value="' + h(send.gap_seconds) + '"></div>' +
      '<div class="field"><label>Random jitter (seconds)</label>' +
      '<input type="number" id="set-jitter" min="0" max="600" value="' + h(send.jitter_seconds) + '"></div></div>' +
      '<label class="check"><input type="checkbox" id="set-weekdays"' + (send.weekdays_only ? ' checked' : '') +
      '> Only send on weekdays</label>' +
      '<div class="hint small dim" style="margin-top:8px">A realistic gap is 40-120 seconds. ' +
      'The daily cap per mailbox is set on each mailbox.</div></div>';

    html += '<div class="card"><div class="card-head"><h2>Your details</h2></div>' +
      '<div class="field"><label>Your name (used as {{sender_name}})</label>' +
      '<input type="text" id="set-sender" value="' + h(s.sender_name) + '" placeholder="e.g. Alex"></div>' +
      '<div class="field"><label>Company</label>' +
      '<input type="text" id="set-company" value="' + h(s.company_name) + '" placeholder="e.g. Acme Ltd"></div>' +
      '<div class="field"><label>Signature</label>' +
      '<textarea id="set-signature" rows="3" placeholder="Added under every email">' +
      h(s.signature || '') + '</textarea>' +
      '<div class="hint">Added above the unsubscribe line. Leave it blank to use your name and the sending address.</div></div>' +
      '<div class="field"><label>Contact email (sent in API user agents)</label>' +
      '<input type="text" id="set-contact" value="' + h(s.contact_email || '') + '" placeholder="you@company.com">' +
      '<div class="hint">Some public APIs ask automated clients to identify themselves. This is used only in the user agent.</div></div>' +
      '<div class="field"><label>Public address for tracking links</label>' +
      '<input type="text" id="set-track-base" value="' + h(tr.base_url) + '" placeholder="http://127.0.0.1:' + d.port + '">' +
      '<div class="hint">Leave as the local address for open tracking on this machine only. ' +
      'For tracking from a public URL, put a tunnel address here.</div></div>' +
      '<label class="check"><input type="checkbox" id="set-track"' + (tr.enabled ? ' checked' : '') +
      '> Track opens and clicks</label>' +
      '<div class="sep"></div><label class="check"><input type="checkbox" id="set-mx"' + (vf.mx ? ' checked' : '') +
      '> Check MX records when verifying</label>' +
      '<label class="check" style="margin-top:8px"><input type="checkbox" id="set-smtp"' + (vf.smtp_probe ? ' checked' : '') +
      '> Also probe the mail server (slower, sometimes blocked)</label>' +
      '<div class="toolbar mt"><button class="btn primary" data-act="save-settings">Save settings</button></div></div>';

    html += '</div>';

    html += '<div class="card mt"><div class="card-head"><h2>Mailbox sign-in (Google / Microsoft)</h2></div>' +
      '<div class="small muted" style="margin-bottom:10px">Google Workspace and Microsoft 365 no longer accept plain ' +
      'passwords for IMAP/SMTP. Register an OAuth client once, paste the ids here, then use ' +
      '<strong>Connect Google / Connect Microsoft</strong> on a mailbox card.</div>' +
      '<div class="small dim" style="margin-bottom:10px">Redirect URI to register: <span class="mono">' +
      h(((d.oauth || {}).redirect_uri) || '') + '</span></div>' +
      '<div class="row"><div class="field"><label>Google client id</label>' +
      '<input type="text" id="set-gcid" value="' + h(((s.oauth || {}).google_client_id) || '') + '"></div>' +
      '<div class="field"><label>Google client secret ' +
      (((s.oauth || {}).has_google_client_secret) ? '<span class="badge green">saved</span>' : '') + '</label>' +
      '<input type="password" id="set-gsecret" placeholder="leave blank to keep"></div></div>' +
      '<div class="row"><div class="field"><label>Microsoft client id</label>' +
      '<input type="text" id="set-mcid" value="' + h(((s.oauth || {}).microsoft_client_id) || '') + '"></div>' +
      '<div class="field"><label>Microsoft client secret ' +
      (((s.oauth || {}).has_microsoft_client_secret) ? '<span class="badge green">saved</span>' : '') + '</label>' +
      '<input type="password" id="set-msecret" placeholder="leave blank to keep"></div></div></div>';

    html += '<div class="card mt" id="logins-card"><div class="card-head"><div>' +
      '<h2>Website logins</h2>' +
      '<div class="card-sub">The operator signs in to these sites on its own. Passwords are encrypted ' +
      'for this Windows account and never leave this computer.</div></div>' +
      '<div class="spacer"></div><button class="btn sm primary" data-act="new-login">Add login</button></div>' +
      '<div id="logins-list"><div class="small dim">Loading...</div></div>' +
      '<div class="hint small dim" style="margin-top:8px">Ask the operator "log in to acme.com and open ' +
      'the invoices page" - it uses the saved login, keeps the session, and tells you when a site asks ' +
      'for a verification code.</div></div>';

    html += llmCard(d);

    html += mcpCard(d);

    html += '<div class="card mt"><div class="card-head"><h2>Connectors (optional)</h2>' +
      '<div class="spacer"></div>' +
      ['hunter', 'ai', 'serper'].map(function (k) {
        var on = (s.connector_status || {})[k];
        return '<span class="badge ' + (on ? 'green' : 'grey') + '" style="margin-left:4px">' +
          k + (on ? ' on' : ' off') + '</span>';
      }).join('') + '</div>' +
      '<div class="small muted" style="margin-bottom:12px">Every connector is optional and off until ' +
      'you add a key. Keys are stored in <span class="mono">data/settings.json</span> on this computer ' +
      'and are never sent anywhere except to the service they belong to.</div>' +
      '<div class="row"><div class="field"><label>Hunter.io API key ' +
      (s.connectors && s.connectors.has_hunter ? '<span class="badge green">saved</span>' : '') + '</label>' +
      '<input type="password" id="set-hunter" placeholder="' +
      (s.connectors && s.connectors.has_hunter ? 'leave blank to keep' : 'find addresses behind a domain') + '"></div>' +
      '<div class="field"><label>Serper API key ' +
      (s.connectors && s.connectors.has_serper ? '<span class="badge green">saved</span>' : '') + '</label>' +
      '<input type="password" id="set-serper" placeholder="' +
      (s.connectors && s.connectors.has_serper ? 'leave blank to keep' : 'company name -> website') + '"></div></div>' +
      '<div class="row"><div class="field"><label>AI base URL</label>' +
      '<input type="text" id="set-aibase" value="' + h((s.connectors && s.connectors.ai_base) || '') +
      '" placeholder="https://api.openai.com/v1"></div>' +
      '<div class="field"><label>AI model</label>' +
      '<input type="text" id="set-aimodel" value="' + h((s.connectors && s.connectors.ai_model) || '') +
      '" placeholder="gpt-4o-mini"></div>' +
      '<div class="field"><label>AI API key ' +
      (s.connectors && s.connectors.has_ai ? '<span class="badge green">saved</span>' : '') + '</label>' +
      '<input type="password" id="set-aikey" placeholder="' +
      (s.connectors && s.connectors.has_ai ? 'leave blank to keep' : 'optional') + '"></div></div>' +
      '<div class="hint small dim">Any OpenAI-compatible endpoint works: OpenAI, DeepSeek ' +
      '(<span class="mono">https://api.deepseek.com/v1</span>), Ollama Cloud, or a local server. ' +
      'Used only by the AI enrichment job.</div></div>';

    html += '<div class="card mt"><div class="card-head"><h2>Data and privacy</h2></div>' +
      '<div class="small muted">Everything is stored in <span class="mono">' + h(d.data_dir || 'data/') +
      '</span> on this computer. No account, no cloud, no telemetry.</div>' +
      '<div class="toolbar mt"><button class="btn" data-act="export">Export all leads as CSV</button>' +
      '<button class="btn" data-act="demo">Load demo data</button>' +
      '<button class="btn danger" data-act="wipe">Delete all data</button></div></div>';

    html += '<div class="card mt"><div class="card-head"><h2>Diagnostics</h2><div class="spacer"></div>' +
      '<button class="btn sm" data-act="diag">Run check</button></div><div id="diag-box" class="small dim">' +
      'Version ' + h(d.version) + ' · ' + h(d.python) + '</div></div>';

    var legal = d.legal || {};
    html += '<div class="card mt"><div class="card-head"><h2>Legal notice</h2></div>' +
      '<div class="small muted">' + h(legal.not_affiliated ||
        'This is an independent project, not affiliated with Metricool.') + '</div>' +
      '<div class="small muted mt">' + h(legal.affiliate_note ||
        'The Metricool links in this app are affiliate links.') + '</div>' +
      '<div class="small dim mt">Metricool&rsquo;s own terms and privacy policy apply to your ' +
      'account. This app is provided as is, under the ' + h(legal.licence || 'MIT') + ' licence, ' +
      'without warranty. You are responsible for the messages you send and for the data you ' +
      'import (GDPR, CAN-SPAM, PECR and local equivalents).</div>' +
      '<div class="toolbar mt"><a class="btn sm" href="' +
      h(legal.signup_url || 'https://my.mtr.cool/NEMGNE') +
      '" target="_blank" rel="noopener sponsored">Metricool (affiliate link)</a></div></div>';
    return html;
  }

  // ---- Website logins: encrypted credentials the operator can sign in with
  function loadLogins() {
    call('/api/logins').then(function (res) {
      var box = $('#logins-list');
      if (!box) return;
      var rows = (res && res.logins) || [];
      state.logins = rows;
      if (!rows.length) {
        box.innerHTML = '<div class="empty" style="padding:16px"><div class="small dim">No saved logins ' +
          'yet. Add one and the operator can sign in by itself.</div></div>';
        return;
      }
      box.innerHTML = '<div class="list">' + rows.map(function (l) {
        var badge = l.last_used_ts
          ? '<span class="badge ' + (l.last_ok ? 'green' : 'red') + '">' +
            (l.last_ok ? 'last sign-in ok' : 'last sign-in failed') + '</span> '
          : '';
        return '<div class="list-item"><div class="avatar">' +
          h((l.site || '?').slice(0, 2).toUpperCase()) + '</div>' +
          '<div class="grow"><div><strong>' + h(l.site) + '</strong> ' + badge +
          (l.has_password ? '' : '<span class="badge amber">no password saved</span>') + '</div>' +
          '<div class="t-sub">' + h(l.username || '(no username)') +
          (l.url ? ' - ' + h(l.url) : '') + '</div>' +
          (l.last_note ? '<div class="small dim">' + h(l.last_note) + '</div>' : '') + '</div>' +
          '<div class="nowrap">' +
          '<button class="btn sm" data-login-test="' + l.id + '">Test login</button> ' +
          '<button class="btn sm ghost" data-login-edit="' + l.id + '">Edit</button> ' +
          '<button class="btn sm danger" data-login-del="' + l.id + '">Remove</button></div></div>';
      }).join('') + '</div>';
      $$('[data-login-test]').forEach(function (b) {
        b.onclick = function () {
          b.disabled = true;
          b.textContent = 'Signing in...';
          call('/api/logins/login', { id: Number(b.dataset.loginTest) }).then(function (r) {
            if (r && r.ok && r.logged_in) toast('Signed in');
            else toast((r && (r.note || r.error)) || 'Sign-in failed', 'err');
            loadLogins();
          });
        };
      });
      $$('[data-login-edit]').forEach(function (b) {
        b.onclick = function () { loginForm(Number(b.dataset.loginEdit)); };
      });
      $$('[data-login-del]').forEach(function (b) {
        b.onclick = function () {
          if (!confirm('Remove this saved login?')) return;
          call('/api/logins/delete', { id: Number(b.dataset.loginDel) }).then(function (r) {
            if (r.ok) { toast('Login removed'); loadLogins(); } else toast(r.error, 'err');
          });
        };
      });
    });
  }

  function loginForm(id) {
    var row = (state.logins || []).filter(function (l) { return l.id === id; })[0] || {};
    openModal({
      title: id ? 'Edit login' : 'Add a website login',
      subtitle: 'The operator fills these in for you. The password is encrypted for this Windows account.',
      body: '<div class="row"><div class="grow field"><label>Site</label>' +
        '<input type="text" id="lg-site" value="' + h(row.site || '') + '" placeholder="acme.com"></div>' +
        '<div class="grow field"><label>Login page URL</label>' +
        '<input type="text" id="lg-url" value="' + h(row.url || '') + '" placeholder="https://acme.com/login"></div></div>' +
        '<div class="field"><label>Username or email</label>' +
        '<input type="text" id="lg-user" value="' + h(row.username || '') + '" autocomplete="off"></div>' +
        '<div class="field"><label>Password ' + (row.has_password ? '<span class="badge green">saved</span>' : '') + '</label>' +
        '<input type="password" id="lg-pass" autocomplete="new-password" placeholder="' +
        (row.has_password ? 'leave blank to keep' : '') + '"></div>' +
        '<div class="field"><label>Note (optional)</label>' +
        '<input type="text" id="lg-notes" value="' + h(row.notes || '') + '" placeholder="e.g. the invoice portal"></div>',
      footer: '<button class="btn" data-close>Cancel</button>' +
        '<button class="btn primary" id="lg-save">Save login</button>',
      onMount: function (root) {
        $('#lg-save', root).onclick = function () {
          var body = {
            id: id || 0,
            site: $('#lg-site', root).value.trim(),
            url: $('#lg-url', root).value.trim(),
            username: $('#lg-user', root).value.trim(),
            password: $('#lg-pass', root).value,
            notes: $('#lg-notes', root).value.trim()
          };
          if (!body.site && !body.url) return toast('Add the site or its login page', 'err');
          call('/api/logins/save', body).then(function (r) {
            if (!r.ok) return toast(r.error, 'err');
            toast('Login saved');
            closeModal();
            loadLogins();
          });
        };
      }
    });
  }

  function wireSettings() {
    wireLlm();
    wireMcp();
    var add = $('[data-act="new-login"]');
    if (add) add.onclick = function () { loginForm(0); };
    loadLogins();
  }

  // ------------------------------------------------------------------ actions
  function findSync() {
    var f = state.find;
    if (!f.brief) return;
    var size = $('#find-size'), country = $('#find-country');
    if (size) f.brief.size = size.value;
    if (country) f.brief.country = country.value.trim();
  }

  function loadFindOffers() {
    if (state.find.offers) return;
    call('/api/find/offers').then(function (r) {
      state.find.offers = r.ok ? (r.items || []) : [];
      render();
    });
  }

  function mergeFindItems(items) {
    var f = state.find;
    var seen = {};
    (f.items || []).forEach(function (it) {
      var key = (it.email || '').toLowerCase() || it.domain;
      if (key) seen[key] = 1;
    });
    var added = 0;
    (items || []).forEach(function (it) {
      var key = (it.email || '').toLowerCase() || it.domain;
      if (!key || seen[key]) return;
      seen[key] = 1;
      f.items.push(it);
      added++;
    });
    f.searched = true;
    if (!f.total || f.total < f.items.length) f.total = f.items.length;
    return added;
  }

  function findItemKey(it) {
    return ((it.email_old || it.email || '').toLowerCase() + '|' +
      (it.domain || '').toLowerCase());
  }

  function mergeFindRecovered(updated) {
    var f = state.find;
    var index = {};
    (f.items || []).forEach(function (it, i) { index[findItemKey(it)] = i; });
    var changed = 0;
    (updated || []).forEach(function (it) {
      var at = index[findItemKey(it)];
      if (at === undefined) return;
      f.items[at] = it;
      changed++;
    });
    var counts = { valid: 0, risky: 0, invalid: 0 };
    (f.items || []).forEach(function (it) {
      if (it.verify_status && counts[it.verify_status] !== undefined) {
        counts[it.verify_status]++;
      }
    });
    if (f.verify) {
      f.verify = { busy: false, valid: counts.valid, risky: counts.risky,
                   invalid: counts.invalid };
    }
    return changed;
  }

  function pollFindRecover(jobId) {
    var f = state.find;
    var offer = f.offer;
    call('/api/find/recover/status?job_id=' + encodeURIComponent(jobId)).then(function (r) {
      if (state.find !== f || f.offer !== offer) return;
      if (!r.ok) {
        f.recover = { status: 'error', error: r.error || 'Could not read the lookup.' };
        render();
        return;
      }
      if (r.status === 'running') {
        f.recover = { status: 'running', checked: r.checked || 0, found: r.found || 0,
                      total: r.total || 0, stage: r.stage || '' };
        render();
        setTimeout(function () { pollFindRecover(jobId); }, 2500);
        return;
      }
      mergeFindRecovered(r.items || []);
      f.recover = { status: r.status === 'done' ? 'done' : 'error', checked: r.checked || 0,
                    found: r.found || 0, total: r.total || 0, note: r.note || '',
                    error: r.error || '' };
      render();
      if (r.status === 'done') {
        toast('Recovered ' + (r.found || 0) + ' of ' + (r.total || 0) +
          ' addresses from company websites', 'ok');
      }
    });
  }

  function pollFindScan(jobId) {
    var f = state.find;
    var offer = f.offer;
    call('/api/find/scan/status?job_id=' + encodeURIComponent(jobId)).then(function (r) {
      if (state.find !== f || f.offer !== offer) return;
      if (!r.ok) {
        f.scan = { status: 'error', error: r.error || 'The scan failed.' };
        render();
        return;
      }
      f.scan = { status: r.status, scanned: r.scanned || 0, matched: r.matched || 0,
                 files: r.files || [], error: r.error || '', note: r.note || '',
                 took: r.took_ms || 0 };
      if (r.status === 'running') {
        render();
        setTimeout(function () { pollFindScan(jobId); }, 1200);
        return;
      }
      if (r.status === 'done') {
        var added = mergeFindItems(r.items || []);
        if (added) {
          toast(added + ' lead' + (added === 1 ? '' : 's') + ' found in the file' +
            ((r.files || []).length > 1 ? 's' : ''));
        } else {
          toast('No new company in those files matched this offer.', 'err');
        }
      }
      render();
    });
  }

  function openFindAuto(items) {
    var f = state.find;
    if (!items || !items.length) return;
    var withEmail = items.filter(function (it) {
      return (it.email || '').indexOf('@') > 0;
    }).length;
    if (!withEmail) return toast('None of these leads has an email address yet.', 'err');
    var onlyValid = items.length !== f.items.length;
    var root = openModal({
      title: 'Start the automatic system',
      subtitle: f.offer + (onlyValid ? ' - ' + num(items.length) + ' verified valid' : ''),
      wide: true,
      body: '<div class="small">This loads the ' + num(items.length) + ' leads' +
        (onlyValid ? ' that verified valid' : ' on this page') + ' (' + num(withEmail) +
        ' with an email) into the sending army for this offer, uses the mailboxes already ' +
        'assigned to it, reads each company website for a personal first line, and writes ' +
        'one unique email per contact.</div>' +
        '<div class="callout" style="margin-top:12px"><strong>Nothing sends until you choose.</strong> ' +
        'Queue drafts first to review every email, or send automatically inside the sending window. ' +
        'Send automatically turns off draft review for the whole Army, not only this offer. ' +
        'Replies are monitored every 10 minutes.</div>' +
        '<div class="small dim" style="margin-top:8px">The Army writes in small batches, ' +
        'so a long list fills up over time.</div>',
      footer: '<button class="btn" data-close>Cancel</button>' +
        '<button class="btn" id="find-auto-review">Queue drafts for review</button>' +
        '<button class="btn primary" id="find-auto-send">Send automatically</button>'
    });
    $('#find-auto-review', root).onclick = function () { closeModal(); launchFindAuto(false, items); };
    $('#find-auto-send', root).onclick = function () { closeModal(); launchFindAuto(true, items); };
  }

  function launchFindAuto(sendNow, chosen) {
    var f = state.find;
    var offer = f.offer;
    var items = (chosen || f.items).slice();
    f.auto = { data: null, error: '', busy: true };
    render();
    call('/api/find/auto', { offer: offer, items: items, send_now: sendNow }).then(function (r) {
      if (state.find !== f) return;
      if (!r.ok) {
        f.auto = { data: null, error: r.error || 'Could not start.', busy: false };
        render();
        return toast(f.auto.error, 'err');
      }
      toast(sendNow ? 'Sending automatically...' : 'Drafts are being written...');
      pollFindAuto();
    });
  }

  function pollFindAuto() {
    var f = state.find;
    if (!f || !f.offer || !f.auto) return;
    var offer = f.offer;
    f.autoTick = (f.autoTick || 0) + 1;
    var tick = f.autoTick;
    call('/api/find/auto/status?offer=' + encodeURIComponent(offer)).then(function (r) {
      if (state.find !== f || f.offer !== offer || tick !== f.autoTick) return;
      if (!r.ok) {
        f.auto = { data: f.auto.data, error: r.error || 'Could not read the status.', busy: false };
        render();
        return;
      }
      f.auto = { data: r, error: '', busy: false };
      render();
      var job = r.job || {};
      if (job.status === 'running' && state.view === 'find') setTimeout(pollFindAuto, 4000);
    });
  }

  var actions = {
    reload: function () { window.location.reload(); },
    'bl-sweep': function (el) {
      el.disabled = true; el.textContent = 'Scanning...';
      call('/api/blacklist/sweep', { limit: 2000 }).then(function (r) {
        el.disabled = false; el.textContent = 'Scan inbox for refusals';
        if (!r.ok) { toast(r.error || 'Scan failed', 'err'); return; }
        toast(r.added ? ('Blocked ' + r.added + ' more address' + (r.added === 1 ? '' : 'es'))
          : 'No new refusals found');
        loadBlacklist();
      });
    },
    'bl-add': function () {
      var address = $('#bl-address'), reason = $('#bl-reason');
      var email = address ? address.value.trim() : '';
      if (!email) { toast('Type an address first', 'err'); return; }
      call('/api/blacklist/add', { address: email, reason: reason ? reason.value.trim() : '' })
        .then(function (r) {
          if (!r.ok) { toast(r.error || 'Could not add it', 'err'); return; }
          toast(r.added ? (email + ' is blocked') : (email + ' was already blocked'));
          if (address) address.value = '';
          if (reason) reason.value = '';
          loadBlacklist();
        });
    },
    'bl-search': function () {
      var search = $('#bl-search');
      state.blacklistQ = search ? search.value.trim() : '';
      loadBlacklist();
    },
    'find-offer': function (el) {
      var f = state.find;
      var name = el.dataset.v || '';
      if (!name) return;
      f.offer = name;
      f.domain = '';
      f.brief = { offer: name, industries: [], keywords: [], roles: [], size: '', country: '' };
      f.items = []; f.total = 0; f.offset = 0; f.searched = false; f.error = '';
      f.scan = null; f.verify = null; f.recover = null; f.auto = null;
      actions['find-search']();
    },
    'find-run': function () {
      var f = state.find;
      var input = $('#find-domain');
      f.domain = (input ? input.value : f.domain).trim();
      if (!f.domain) return toast('Type your domain first', 'err');
      f.offer = '';
      f.busy = true; f.error = ''; f.searched = false; f.items = []; f.total = 0;
      f.scan = null; f.verify = null; f.recover = null; f.auto = null;
      render();
      call('/api/find/analyze', { domain: f.domain }).then(function (r) {
        f.busy = false;
        if (!r.ok) { f.error = r.error || 'Could not read that site.'; render(); return; }
        f.brief = r.brief; f.read = r.read;
        f.brief.offer = '';
        render();
        actions['find-search']();
      });
    },
    'find-search': function () {
      var f = state.find;
      if (!f.brief || f.busy) return;
      findSync();
      f.brief.offer = f.offer || '';
      f.busy = true; f.error = ''; f.offset = 0; f.verify = null; f.recover = null; render();
      call('/api/find/search', { brief: f.brief, limit: 50, offset: 0 }).then(function (r) {
        f.busy = false;
        if (!r.ok) { f.error = r.error || 'Search failed.'; render(); return; }
        f.items = r.items || []; f.total = r.total || 0; f.took = r.took_ms || 0;
        f.searched = true; render();
      });
    },
    'find-more': function () {
      var f = state.find;
      if (!f.brief || f.busy) return;
      f.busy = true; render();
      var offset = f.offset + f.items.length;
      f.brief.offer = f.offer || '';
      call('/api/find/search', { brief: f.brief, limit: 50, offset: offset }).then(function (r) {
        f.busy = false;
        if (!r.ok) { f.error = r.error || 'Search failed.'; render(); return; }
        f.offset = offset;
        f.items = f.items.concat(r.items || []);
        f.total = r.total || f.total; render();
      });
    },
    'find-scan': function () {
      var f = state.find;
      if (!f.offer || (f.scan && f.scan.status === 'running')) return;
      call('/api/dialog/pick', {
        title: 'Choose files to scan for ' + f.offer,
        extensions: ['csv', 'tsv', 'txt', 'xlsx', 'xls', 'json', 'parquet', 'duckdb', 'sqlite', 'db'],
        multi: true
      }).then(function (r) {
        if (!r.ok) return toast(r.error || 'Could not open the file picker.', 'err');
        if (r.cancelled) return;
        var paths = r.paths || (r.path ? [r.path] : []);
        if (!paths.length) return;
        f.scan = { status: 'running', scanned: 0, matched: 0, files: [], error: '', note: '' };
        render();
        call('/api/find/scan', { paths: paths, offer: f.offer, brief: f.brief || {}, max_rows: 25000 })
          .then(function (start) {
            if (state.find !== f) return;
            if (!start.ok) {
              f.scan = { status: 'error', error: start.error || 'Could not start the scan.' };
              render();
              return;
            }
            pollFindScan(start.job_id);
          });
      });
    },
    'find-verify': function () {
      var f = state.find;
      if (!f.items.length || (f.verify && f.verify.busy)) return;
      f.verify = { busy: true, valid: 0, risky: 0, invalid: 0 };
      render();
      call('/api/find/verify', { items: f.items.slice(0, 500), limit: 200 }).then(function (r) {
        if (state.find !== f) return;
        if (!r.ok) {
          f.verify = null;
          render();
          return toast(r.error || 'Could not verify the list.', 'err');
        }
        f.items = r.items || f.items;
        var res = r.results || {};
        f.verify = { busy: false, valid: res.valid || 0, risky: res.risky || 0,
                     invalid: res.invalid || 0 };
        render();
        toast('Checked ' + (r.checked || 0) + ': ' + f.verify.valid + ' valid, ' +
          f.verify.risky + ' risky, ' + f.verify.invalid + ' invalid');
      });
    },
    'find-auto': function () {
      openFindAuto(state.find.items.slice());
    },
    'find-send-valid': function () {
      var f = state.find;
      var valid = (f.items || []).filter(function (it) {
        return it.verify_status === 'valid';
      });
      if (!valid.length) return toast('No verified valid addresses on this list.', 'err');
      openFindAuto(valid);
    },
    'find-recover': function () {
      var f = state.find;
      var targets = (f.items || []).filter(function (it) {
        return !it.email || it.verify_status === 'invalid';
      });
      if (!targets.length) return toast('Every address on this list is present.', 'err');
      f.recover = { status: 'running', checked: 0, found: 0, total: targets.length,
                    stage: 'reading sites' };
      render();
      call('/api/find/recover', { items: targets }).then(function (r) {
        if (state.find !== f) return;
        if (!r.ok) {
          f.recover = { status: 'error', error: r.error || 'Could not start the lookup.' };
          render();
          return toast(f.recover.error, 'err');
        }
        pollFindRecover(r.job_id);
      });
    },
    'find-auto-refresh': function () {
      if (state.find.auto) {
        state.find.autoTick = 0;
        pollFindAuto();
      }
    },
    'find-add-ind': function () {
      var el = $('#find-industry');
      var value = el ? el.value.trim() : '';
      if (!value) return;
      findSync();
      var list = state.find.brief.industries || [];
      if (list.indexOf(value) < 0) list.push(value);
      state.find.brief.industries = list.slice(0, 8);
      render();
    },
    'find-del-ind': function (el) {
      findSync();
      state.find.brief.industries = (state.find.brief.industries || []).filter(function (x) {
        return x !== el.dataset.v;
      });
      render();
    },
    'find-add-kw': function () {
      var el = $('#find-kw');
      var value = el ? el.value.trim() : '';
      if (!value) return;
      findSync();
      var list = state.find.brief.keywords || [];
      if (list.indexOf(value) < 0) list.push(value);
      state.find.brief.keywords = list.slice(0, 8);
      render();
    },
    'find-del-kw': function (el) {
      findSync();
      state.find.brief.keywords = (state.find.brief.keywords || []).filter(function (x) {
        return x !== el.dataset.v;
      });
      render();
    },
    'find-del-role': function (el) {
      findSync();
      state.find.brief.roles = (state.find.brief.roles || []).filter(function (x) {
        return x !== el.dataset.v;
      });
      render();
    },
    'find-import': function () {
      var f = state.find;
      if (!f.items.length) return;
      var btn = $('[data-act="find-import"]');
      if (btn) { btn.disabled = true; btn.textContent = 'Adding...'; }
      call('/api/find/import', { items: f.items }).then(function (r) {
        if (btn) { btn.disabled = false; btn.textContent = 'Add these to Leads'; }
        if (!r.ok) return toast(r.error || 'Could not add them.', 'err');
        toast(r.added + ' added to Leads' + (r.skipped ? ', ' + r.skipped + ' already there' : ''), 'ok');
      });
    },
    'find-reset': function () {
      state.find = { domain: '', offer: '', offers: state.find.offers, brief: null, read: null,
                     db: state.find.db, items: [], total: 0, took: 0, offset: 0,
                     busy: false, error: '', searched: false,
                     scan: null, verify: null, recover: null, auto: null };
      render();
    },
    'social-refresh': function () { svCaptureForm(); loadSocial(); },
    'social-make': function () {
      svCaptureForm();
      var spec = svSpec();
      if (!spec.media) return toast('Pick a picture or a video', 'err');
      if (svKind(spec.media) === 'image' && !spec.audio) {
        return toast('A picture needs an audio track: the audio sets the length', 'err');
      }
      var btn = $('[data-act="social-make"]');
      if (btn) { btn.disabled = true; btn.textContent = 'Starting...'; }
      call('/api/social/make', { spec: spec }).then(function (r) {
        if (btn) { btn.disabled = false; btn.textContent = 'Make the video'; }
        if (!r.ok) return toast(r.error, 'err');
        toast('Rendering - the log below updates live');
        svTaskBadge('running');
        pollTask(r.task);
      });
    },
    'social-cancel': function () {
      if (!SOCIAL.task) return;
      call('/api/social/cancel', { id: SOCIAL.task }).then(function (r) {
        toast(r.ok ? 'Cancelled' : 'Could not cancel that render', r.ok ? 'ok' : 'err');
      });
    },
    'sv-tab': function (el) {
      if (SOCIAL.tab === 'create') svCaptureForm();
      SOCIAL.tab = el.dataset.tab || 'create';
      SOCIAL.rendered = false;
      render();
    },
    'sv-month': function (el) {
      SOCIAL.month += Number(el.dataset.step) || 0;
      SOCIAL.plan = null;
      SOCIAL.rendered = false;
      render();
      svLoadSection('planner', true);
    },
    'sv-thread': function (el) {
      SOCIAL.thread = el.dataset.id;
      SOCIAL.rendered = false;
      render();
    },
    'sv-demo': function () {
      svCaptureForm();
      SOCIAL.demo = !SOCIAL.demo;
      SOCIAL.rendered = false;
      render();
      if (!SOCIAL.demo) svAutoLoad();
    },
    'sv-section': function (el) {
      var name = el.dataset.section;
      if (SV_SECTION_SLOT[name]) SOCIAL[SV_SECTION_SLOT[name]] = null;
      toast('Asking Metricool...');
      svLoadSection(name, true);
    },
    'sv-legal': function () {
      var legal = svLegal();
      openModal({
        title: 'Legal notice',
        body: '<div class="small muted">' + h(legal.not_affiliated ||
          'This is an independent project, not affiliated with Metricool.') + '</div>' +
          '<div class="small muted mt">' + h(legal.affiliate_note ||
            'The Metricool links in this app are affiliate links.') + '</div>' +
          '<div class="small dim mt">Metricool&rsquo;s own terms and privacy policy apply to your ' +
          'account. This app is provided as is, under the MIT licence, without warranty. You are ' +
          'responsible for the messages you send and for the data you import (GDPR, CAN-SPAM, ' +
          'PECR and local equivalents).</div>' +
          '<div class="toolbar mt"><a class="btn sm" href="' +
          h(legal.signup_url || 'https://my.mtr.cool/NEMGNE') +
          '" target="_blank" rel="noopener sponsored">Metricool (affiliate link)</a>' +
          '<a class="btn sm ghost" href="#settings" data-close>Settings</a></div>',
        footer: '<button class="btn" data-close>Close</button>'
      });
    },
    'sv-reply': function () {
      var text = svVal('sv-reply');
      if (!text.trim()) return toast('Write the reply first', 'err');
      if (SOCIAL.demo) return toast('Sample data: nothing was sent to anyone');
      call('/api/social/reply', { conversation: SOCIAL.thread, text: text }).then(function (r) {
        if (!r.ok) return toast(r.error || 'Metricool refused the reply', 'err');
        toast('Reply sent', 'ok');
        SOCIAL.rendered = false;
        svLoadSection('inbox', true);
      });
    },
    'sv-note': function (el) {
      var id = el.dataset.id || SOCIAL.thread;
      openModal({
        title: 'Internal note',
        subtitle: 'Kept in this app. A note is never sent to the network.',
        body: '<div class="field"><label>Note</label>' +
          '<textarea id="sv-note-text" rows="4" placeholder="What the team should know"></textarea></div>',
        footer: '<button class="btn" data-close>Cancel</button>' +
          '<button class="btn primary" id="sv-note-save">Save note</button>',
        onMount: function (root) {
          $('#sv-note-save', root).onclick = function () {
            var text = $('#sv-note-text', root).value.trim();
            if (!text) return toast('Write the note first', 'err');
            SOCIAL.notes[id] = (SOCIAL.notes[id] || []).concat([text]);
            closeModal();
            SOCIAL.rendered = false;
            render();
          };
        }
      });
    },
    'sv-assign': function (el) {
      var id = el.dataset.id || SOCIAL.thread;
      openModal({
        title: 'Assign this conversation',
        subtitle: 'Kept in this app as the owner of the thread.',
        body: '<div class="field"><label>Teammate</label>' +
          '<input type="text" id="sv-assign-name" value="' + h(SOCIAL.assign[id] || '') + '" ' +
          'placeholder="a name, or leave empty to unassign"></div>',
        footer: '<button class="btn" data-close>Cancel</button>' +
          '<button class="btn primary" id="sv-assign-save">Save</button>',
        onMount: function (root) {
          $('#sv-assign-save', root).onclick = function () {
            var name = $('#sv-assign-name', root).value.trim();
            if (name) SOCIAL.assign[id] = name;
            else delete SOCIAL.assign[id];
            closeModal();
            SOCIAL.rendered = false;
            render();
          };
        }
      });
    },
    'mc-on': function () {
      call('/api/social/metricool/start', {}).then(function (r) {
        if (!r.ok) return toast(r.error, 'err');
        window.open(r.url, '_blank');
        toast('Approve the access in the browser tab');
        var tries = 0;
        var timer = setInterval(function () {
          tries += 1;
          if (tries > 24) { clearInterval(timer); return; }
          call('/api/social/state').then(function (st) {
            if (st.ok && st.metricool.connected) {
              clearInterval(timer);
              toast('Metricool connected', 'ok');
              SOCIAL.workspace = null;
              SOCIAL.workspaceTried = false;
              SOCIAL.inbox = SOCIAL.plan = SOCIAL.ads = SOCIAL.reports = null;
              loadSocial();
            }
          });
        }, 5000);
      });
    },
    'mc-off': function () {
      call('/api/social/metricool/disconnect', {}).then(function (r) {
        toast(r.ok ? 'Disconnected' : 'Could not disconnect', r.ok ? 'ok' : 'err');
        SOCIAL.workspace = null;
        SOCIAL.workspaceTried = false;
        SOCIAL.inbox = SOCIAL.plan = SOCIAL.ads = SOCIAL.reports = null;
        loadSocial();
      });
    },
    'mc-tools': function () {
      toast('Asking Metricool for its tools...');
      call('/api/social/workspace?refresh=1').then(function (r) {
        if (!r.ok) return toast(r.error || 'Could not read the tools', 'err');
        SOCIAL.workspace = r;
        SOCIAL.workspaceTried = true;
        SOCIAL.rendered = false;
        render();
        toast(r.count + ' tools');
      });
    },
    'mc-schedule': function () {
      svCaptureForm();
      var nets = $$('[data-sv-net]').filter(function (cb) { return cb.checked; })
        .map(function (cb) { return cb.value; });
      var caption = svVal('sv-caption').trim();
      if (!caption) return toast('Write the caption first', 'err');
      call('/api/social/metricool/schedule', {
        caption: caption, when: svVal('sv-when'), networks: nets,
        media_url: svVal('sv-media-url'), video: svVal('sv-video')
      }).then(function (r) {
        if (!r.ok) { toast(r.error || 'Metricool refused it', 'err'); resultBox('sv-mc-post', r); return; }
        toast('Sent to Metricool');
        resultBox('sv-mc-post', r);
        SOCIAL.plan = null;
      });
    },
    import: function () { importModal(); },
    'hyros-accounts': function () {
      var out = $('#ads-out');
      if (out) out.innerHTML = '<div class="small dim">Reading ad accounts from Hyros...</div>';
      call('/api/ads/hyros/accounts', {}).then(function (r) {
        if (!out) return;
        if (!r.ok) {
          out.innerHTML = '<div class="callout" style="border-left-color:var(--red)">' +
            h(r.error) + '</div>';
          return;
        }
        out.innerHTML = adsRowsHtml('Ad accounts', r.rows) ||
          '<pre class="log">' + h(JSON.stringify(r.raw, null, 1).slice(0, 4000)) + '</pre>';
      });
    },
    'hyros-attribution': function () {
      var out = $('#ads-out');
      if (out) out.innerHTML = '<div class="small dim">Reading attribution for the last 30 days...</div>';
      call('/api/ads/hyros/attribution', { days: 30 }).then(function (r) {
        if (!out) return;
        if (!r.ok) {
          out.innerHTML = '<div class="callout" style="border-left-color:var(--red)">' +
            h(r.error) + '</div>';
          return;
        }
        out.innerHTML = '<div class="small dim">' + h((r.window || []).join(' to ')) + '</div>' +
          (adsRowsHtml('Attribution', r.rows) ||
            '<pre class="log">' + h(JSON.stringify(r.raw, null, 1).slice(0, 4000)) + '</pre>');
      });
    },
    'hyros-mcp': function () {
      call('/api/ads/hyros/mcp', {}).then(function (r) {
        if (!r.ok) return toast(r.error || 'Could not add the MCP server', 'err');
        toast('Hyros MCP server added - see MCP connections in Settings');
        refresh();
      });
    },
    'ads-tab': function (button) {
      state.adsTab = button.dataset.tab;
      render();
    },
    'ads-social': function () {
      loadSocial().then(function () { render(); });
    },
    'ads-save': function (button) {
      var name = button.dataset.name;
      call('/api/ads/save', {
        name: name, api_key: svVal('ads-key'), base_url: svVal('ads-base'), path: svVal('ads-path')
      }).then(function (r) {
        if (!r.ok) return toast(r.error || 'Could not save that', 'err');
        toast('Saved');
        refresh();
      });
    },
    'ads-test': function (button) {
      call('/api/ads/test', { name: button.dataset.name }).then(function (r) {
        var out = $('#ads-out');
        if (!r.ok) {
          if (out) out.innerHTML = '<div class="callout" style="border-left-color:var(--red)">' + h(r.error) + '</div>';
          return toast(r.error || 'The test failed', 'err');
        }
        toast('Answered HTTP ' + r.status);
        if (out) out.innerHTML = '<pre class="log">' + h(JSON.stringify(r.data, null, 1).slice(0, 4000)) + '</pre>';
        refresh();
      });
    },
    'ads-pull': function (button) {
      var out = $('#ads-out');
      if (out) out.innerHTML = '<div class="small dim">Calling ' + h(button.dataset.name) + '...</div>';
      call('/api/ads/pull', { name: button.dataset.name, path: svVal('ads-path') }).then(function (r) {
        if (!out) return;
        if (!r.ok) {
          out.innerHTML = '<div class="callout" style="border-left-color:var(--red)">' + h(r.error) + '</div>';
          return;
        }
        out.innerHTML = '<div class="small dim">' + h(r.url) + ' · HTTP ' + r.status + '</div>' +
          '<pre class="log">' + h(JSON.stringify(r.data, null, 1).slice(0, 6000)) + '</pre>';
      });
    },
    'hyros-key': function () {
      state.adsTab = 'hyros';
      go('ads');
    },
    'hyros-pull': function (button) {
      var out = $('#hyros-out');
      if (out) out.innerHTML = '<div class="small dim">Reading ' + h(button.dataset.kind) +
        ' from Hyros...</div>';
      call('/api/hyros/pull', { kind: button.dataset.kind, limit: 100 }).then(function (r) {
        if (!r.ok) {
          if (out) out.innerHTML = '<div class="callout" style="border-left-color:var(--red)">' +
            h(r.error) + '</div>';
          return;
        }
        var rows = r.rows || [];
        if (!out) return;
        if (!rows.length) {
          out.innerHTML = '<div class="small dim">Nothing came back. The raw answer:</div>' +
            '<pre class="log">' + h(JSON.stringify(r.raw, null, 1).slice(0, 4000)) + '</pre>';
          return;
        }
        var keys = Object.keys(rows[0]).slice(0, 6);
        out.innerHTML = '<div class="card" style="background:var(--panel-2)"><div class="card-head">' +
          '<h3>' + h(r.kind) + '</h3><div class="spacer"></div><span class="badge grey">' +
          num(r.count) + '</span></div><div class="table-wrap"><table><thead><tr>' +
          keys.map(function (k) { return '<th>' + h(k) + '</th>'; }).join('') + '</tr></thead><tbody>' +
          rows.slice(0, 100).map(function (row) {
            return '<tr>' + keys.map(function (k) {
              var value = row[k];
              return '<td class="small">' + h(typeof value === 'object' && value !== null
                ? JSON.stringify(value).slice(0, 80) : value) + '</td>';
            }).join('') + '</tr>';
          }).join('') + '</tbody></table></div></div>';
        refresh();
      });
    },
    'hyros-paths': function () {
      var paths = {};
      ['leads', 'sales', 'calls'].forEach(function (kind) {
        var el = $('#hyros-path-' + kind);
        if (el) paths[kind] = el.value;
      });
      call('/api/hyros/paths', { paths: paths }).then(function (r) {
        if (!r.ok) return toast(r.error || 'Could not save', 'err');
        toast('Saved');
        loadHyros();
      });
    },
    'mr-save': function () {
      var key = svVal('mr-key');
      if (!key) return toast('Paste the API key first', 'err');
      call('/api/manyreach/key', { key: key }).then(function (r) {
        if (!r.ok) return toast(r.error || 'That key was refused', 'err');
        toast('Connected to ' + ((r.account && r.account.title) || 'Manyreach'));
        refresh();
      });
    },
    'mr-sync': function () {
      toast('Downloading campaigns and senders from the API...');
      call('/api/manyreach/sync', {}).then(function (r) {
        if (!r.ok) return toast(r.error || 'The sync failed', 'err');
        var counts = r.counts || {};
        var imported = r.imported || {};
        toast(num(counts.campaigns || 0) + ' campaigns, ' + num(counts.senders || 0) +
          ' senders · put ' + num(imported.mailboxes || 0) + ' in Mailboxes and ' +
          num(imported.sequences || 0) + ' in Sequences');
        refresh().then(function () { renderMcpItems('manyreach', r.items || []); });
      });
    },
    'mr-import': function () {
      call('/api/manyreach/import', {}).then(function (r) {
        if (!r.ok) return toast(r.error || 'The import failed', 'err');
        toast(num(r.mailboxes) + ' mailboxes, ' + num(r.sequences) + ' sequences added' +
          (r.mailboxes_without_password
            ? ' · ' + num(r.mailboxes_without_password) + ' need the SMTP password' : ''));
        refresh();
      });
    },
    'mr-leads': function () {
      call('/api/jobs/run', { key: 'manyreach_leads', async: true }).then(function (r) {
        if (!r.ok) return toast(r.error || 'Could not start the walk', 'err');
        toast('Reading the CRM - it carries on where it stopped');
        refresh();
      });
    },
    'mr-upload': function () {
      var source = ($('#mr-up-source') || {}).value || 'leads';
      call('/api/jobs/run', { key: 'manyreach_upload', async: true, params: { source: source } })
        .then(function (r) {
          if (!r.ok) return toast(r.error || 'Could not start the upload', 'err');
          toast('Sending to Manyreach - it carries on where it stopped');
          refresh();
        });
    },
    'mcp-add': function () {
      var name = svVal('mcp-name'), url = svVal('mcp-url'), token = svVal('mcp-token');
      if (!name || !url) return toast('A name and an MCP URL are required', 'err');
      call('/api/mcp/custom', { name: name, url: url, token: token }).then(function (r) {
        if (!r.ok) return toast(r.error || 'Could not add that server', 'err');
        toast('Server added');
        refresh();
      });
    },
    'bulk-data': function () { bulkDataModal(); },
    'linkedin-data': function () { linkedinModal(); },
    'lead-apply': function () { state.leads.page = 1; loadLeads(); },
    'lead-clear': function () {
      var q = state.leads;
      LEAD_FILTER_KEYS.forEach(function (key) { q.filters[key] = ''; });
      q.filters.sort = 'newest';
      q.pending = {};
      q.q = '';
      q.status = '';
      q.page = 1;
      state.selection.clear();
      render();
      loadLeads();
    },
    'osint-refresh': function () { refresh(); },
    'osint-scan': function (el) {
      var box = $('#osint-result');
      if (el) el.disabled = true;
      if (box) box.innerHTML = 'Scanning the feed...';
      call('/api/osint/scan', { source: ($('#osint-source') || {}).value || '',
        brands: ($('#osint-brands') || {}).value || '', limit: 5000 }).then(function (r) {
        if (el) el.disabled = false;
        if (!r.ok) { if (box) box.innerHTML = '<span style="color:var(--red)">' + h(r.error) + '</span>'; return; }
        if (box) box.innerHTML = '<div><b>' + num(r.scanned) + '</b> domains scanned against <b>' +
          num(r.brands) + '</b> brands: <b>' + num(r.hit_count) + '</b> fake shops</div>' +
          (r.hits || []).slice(0, 30).map(function (hit) {
            return '<div class="small mono">' + h(hit.domain) + ' ~ ' + h(hit.brand) + ' <span class="dim">(' + h(hit.why) + ')</span></div>';
          }).join('');
        toast(num(r.hit_count) + ' fake shops found');
        refresh();
      });
    },
    'treg-verify': function (el) {
      var box = $('#treg-result');
      if (el) el.disabled = true;
      if (box) box.innerHTML = 'Verifying...';
      call('/api/treg/verify', { emails: ($('#treg-emails') || {}).value || '' }).then(function (r) {
        if (el) el.disabled = false;
        if (!r.ok) { if (box) box.innerHTML = '<span style="color:var(--red)">' + h(r.error) + '</span>'; return; }
        if (box) box.innerHTML = r.results.map(function (row) {
          return '<div>' + h(row.email || '') + ' - <b>' + h(row.status || 'error') + '</b>' +
            (row.provider ? ' <span class="dim">via ' + h(row.provider) + (row.free ? ' · free' : '') + '</span>' : '') +
            (row.error ? ' <span style="color:var(--red)">' + h(row.error) + '</span>' : '') + '</div>';
        }).join('');
      });
    },
    'treg-maps-run': function (el) {
      var box = $('#treg-result');
      if (el) el.disabled = true;
      if (box) box.innerHTML = 'Asking Google Maps through treg...';
      call('/api/treg/maps', { query: ($('#treg-maps') || {}).value || '' }).then(function (r) {
        if (el) el.disabled = false;
        if (!r.ok) { if (box) box.innerHTML = '<span style="color:var(--red)">' + h(r.error) + '</span>'; return; }
        if (box) box.innerHTML = '<div><b>' + num(r.count) + '</b> places · cost $' +
          ((r.charged_micro || 0) / 1e6).toFixed(5) + '</div>' + (r.places || []).slice(0, 20).map(function (p) {
            return '<div class="small">' + h(p.name) + ' <span class="dim">' + h(p.address) +
              (p.phone ? ' · ' + h(p.phone) : '') + '</span></div>';
          }).join('');
      });
    },
    'osint-dorks': function (el) {
      var box = $('#osint-dorks-result');
      if (el) el.disabled = true;
      if (box) box.innerHTML = 'Running the dorks...';
      call('/api/osint/dorks', { brands: ($('#osint-dork-brands') || {}).value || '',
        own: ($('#osint-dork-own') || {}).value || '', per_brand: 5 }).then(function (r) {
        if (el) el.disabled = false;
        if (!r.ok) { if (box) box.innerHTML = '<span style="color:var(--red)">' + h(r.error) + '</span>'; return; }
        if (box) box.innerHTML = '<div><b>' + num(r.candidates.length) + '</b> candidates from <b>' +
          num(r.brands) + '</b> brands</div>' + r.candidates.slice(0, 30).map(function (row) {
            return '<div class="small">' + h(row.domain) + ' <span class="dim">~ ' + h(row.brand) +
              ' (' + h(row.query) + ')</span></div>';
          }).join('');
        toast(num(r.candidates.length) + ' fake-shop candidates');
        refresh();
      });
    },
    'osint-discover': function (el) {
      var box = $('#osint-crt-result');
      if (el) el.disabled = true;
      if (box) box.innerHTML = 'Asking certificate transparency...';
      call('/api/osint/discover', { brands: ($('#osint-crt-brands') || {}).value || '' }).then(function (r) {
        if (el) el.disabled = false;
        if (!r.ok) { if (box) box.innerHTML = '<span style="color:var(--red)">' + h(r.error) + '</span>'; return; }
        if (box) box.innerHTML = '<div><b>' + num(r.count) + '</b> domains in certificates</div>' +
          (r.candidates || []).slice(0, 40).map(function (row) {
            return '<div class="small">' + h(row.domain) + ' <span class="dim">~ ' + h(row.brand) + '</span></div>';
          }).join('');
        toast(num(r.count) + ' certificate candidates');
        refresh();
      });
    },
    'osint-meta': function (el) {
      var box = $('#osint-meta-result');
      if (el) el.disabled = true;
      if (box) box.innerHTML = 'Asking the Ad Library...';
      call('/api/osint/meta-ads', { keywords: ($('#osint-meta-keywords') || {}).value || '',
        country: ($('#osint-meta-country') || {}).value || '' }).then(function (r) {
        if (el) el.disabled = false;
        if (!r.ok) { if (box) box.innerHTML = '<span style="color:var(--red)">' + h(r.error) + '</span>'; return; }
        if (box) box.innerHTML = '<div><b>' + num(r.found) + '</b> advertisers</div>' +
          (r.advertisers || []).slice(0, 40).map(function (row) {
            return '<div class="small">' + h(row.page) + ' <span class="dim">' + h(row.domain || row.page_url || '') + '</span></div>';
          }).join('');
        refresh();
      });
    },
    'osint-profile': function (el) {
      var box = $('#osint-profile-result');
      if (el) el.disabled = true;
      call('/api/osint/profile', { domain: ($('#osint-domain') || {}).value || '' }).then(function (r) {
        if (el) el.disabled = false;
        if (!r.ok) { if (box) box.innerHTML = '<span style="color:var(--red)">' + h(r.error) + '</span>'; return; }
        if (box) box.innerHTML = '<div><b>' + h(r.domain) + '</b> - ' + h(r.business || 'unknown') +
          '</div><div class="small">' + h(r.title) + '</div><div class="small dim">' + h(r.description) +
          '</div><div class="small">Emails: ' + h(r.emails || 'none') + ' | Phones: ' + h(r.phones || 'none') + '</div>';
        refresh();
      });
    },
    'osint-profile-new': function (el) {
      var box = $('#osint-profile-result');
      if (el) el.disabled = true;
      if (box) box.innerHTML = 'Visiting 20 domains...';
      call('/api/osint/profile', { limit: 20 }).then(function (r) {
        if (el) el.disabled = false;
        if (!r.ok) return toast(r.error || 'Could not profile the domains', 'err');
        if (box) box.innerHTML = '<div><b>' + num(r.profiled) + '</b> domains profiled</div>' +
          (r.domains || []).map(function (row) {
            return '<div class="small">' + h(row.domain) + ' - ' + h(row.title || '') + '</div>';
          }).join('');
        toast(num(r.profiled) + ' domains profiled');
        refresh();
      });
    },
    'domain-refresh': function () { loadDomains(); },
    'page-change-sync': function (el) {
      if (el) el.disabled = true;
      var note = $('#hot-note');
      if (note) note.textContent = 'Importing page changes…';
      call('/api/jobs/run', { key: 'page_changes' }).then(function (r) {
        if (el) el.disabled = false;
        var summary = r.summary || {};
        var message = r.ok ? num(summary.watches) + ' watched pages · ' + num(summary.added) +
          ' new changes · ' + num(summary.errors) + ' watch errors' : (r.error || 'Could not import changes.');
        if (note) note.textContent = message;
        if (r.ok) {
          var build = $('#hot-card [data-act="hot-build"]');
          if (build) build.click();
        }
      });
    },
    'hot-build': function (el) {
      var box = $('#hot-result');
      if (el) el.disabled = true;
      if (box) box.innerHTML = 'Building...';
      call('/api/hot/today', { limit: 300, table: true }).then(function (r) {
        if (el) el.disabled = false;
        if (!r.ok) {
          if (box) box.innerHTML = '<div style="color:var(--red)">' + h(r.error) + '</div>';
          return;
        }
        var c = r.counts || {};
        var rows = r.rows || [];
        if (!rows.length) {
          if (box) box.innerHTML = 'No signals in the last two days yet - run the Daily jobs first.';
          return;
        }
        if (box) {
          box.innerHTML = '<div class="small"><b>' + num(c.total) + '</b> rows · <b>' + num(c.HOT) +
            '</b> hot · <b>' + num(c.WARM) + '</b> warm · <b>' + num(c.with_email) +
            '</b> with an email</div><div class="table-wrap mt"><table><thead><tr>' +
            '<th>Heat</th><th>Offer</th><th>Signal</th><th>Reason</th><th>First email question</th>' +
            '<th>Email</th><th>Company</th><th>Confidence</th><th>Detected</th><th>Evidence</th></tr></thead><tbody>' +
            rows.map(function (row) {
              return '<tr><td><span class="badge ' + (row.heat === 'HOT' ? 'red' : 'amber') + '">' +
                h(row.heat) + '</span></td><td>' + h(row.offer || '—') + '</td><td class="small">' +
                h(row.signal) + '</td><td class="small">' + h(row.reason) + '</td>' +
                '<td class="small" style="max-width:360px">' + h(row['first email question']) + '</td>' +
                '<td class="small">' + h(row.email || '—') + '</td><td>' + h(row.company || '') +
                '</td><td class="small dim">' + h(row['email confidence']) + '</td><td class="small">' +
                h(row['detected at'] || '') + '</td><td class="small" style="min-width:220px;white-space:pre-line">' +
                h(row.evidence || '') + (/^https?:\/\//i.test(row['source link'] || '')
                  ? '<br><a href="' + h(row['source link']) + '" target="_blank" rel="noopener noreferrer">Source page</a>' : '') + '</td></tr>';
            }).join('') + '</tbody></table></div>' +
            '<div class="small dim mt">CSV: <span class="mono">' + h(r.path || '') + '</span></div>';
        }
        if (r.path) toast('Hot list written to ' + r.path.split('\\').pop());
      });
    },
    'osm-search': function (el) {
      var text = ($('#osm-text') || {}).value || '';
      var area = ($('#osm-area') || {}).value || '';
      var limit = Number(($('#osm-limit') || {}).value) || 200;
      var box = $('#osm-result');
      if (!text.trim()) return toast('Type what to look for, e.g. roofers in Slovakia', 'err');
      if (el) el.disabled = true;
      if (box) box.innerHTML = '<div class="small dim">Searching OpenStreetMap - a whole country ' +
        'can take half a minute...</div>';
      call('/api/osm/search', { text: text, area: area, limit: limit }).then(function (r) {
        if (el) el.disabled = false;
        if (!r.ok) {
          if (box) box.innerHTML = '<div class="small" style="color:var(--red)">' + h(r.error) + '</div>';
          return;
        }
        state.osm = r;
        if (box) box.innerHTML = osmSummary(r);
      });
    },
    'osm-import': function (el) {
      var found = state.osm || {};
      var box = $('#osm-result');
      if (el) el.disabled = true;
      call('/api/osm/import', {
        category: found.category || '', area: found.area || '', limit: 5000
      }).then(function (r) {
        if (el) el.disabled = false;
        if (!r.ok) return toast(r.error || 'Could not import the OpenStreetMap rows', 'err');
        toast(num(r.imported) + ' contacts imported from OpenStreetMap');
        if (box) box.innerHTML = osmSummary(state.osm || {}) +
          '<div class="small mt">Imported <b>' + num(r.imported) + '</b> of ' + num(r.examined) +
          ' rows with a contact.</div>';
        loadDomains();
        loadLeads();
      });
    },
    'domain-sync': function (el) {
      if (el) el.disabled = true;
      call('/api/domain/sync', {}).then(function (r) {
        if (el) el.disabled = false;
        if (!r.ok) return toast(r.error || 'Could not read the leads', 'err');
        toast(r.added ? (num(r.added) + ' domains added from leads')
          : 'Every lead domain is already in the catalogue');
        loadDomains();
      });
    },
    'domain-pull': function (el) {
      var source = el.dataset.source;
      var input = $('#pull-' + source);
      var limit = Number(input ? input.value : 2000) || 2000;
      var label = el.textContent;
      el.disabled = true;
      el.textContent = 'Pulling...';
      call('/api/domain/pull', { source: source, limit: limit }).then(function (r) {
        el.disabled = false;
        el.textContent = label;
        if (!r.ok) return toast(r.error || 'Could not pull that source', 'err');
        toast(num(r.added) + ' new domains, ' + num(r.known) + ' already known');
        state.domains.page = 1;
        loadDomains();
      });
    },
    'domain-enrich': function (el) {
      var body = (el && el.dataset && el.dataset.domain)
        ? { domains: [el.dataset.domain] } : { limit: 3 };
      if (el) el.disabled = true;
      toast('Asking Common Crawl - it can take half a minute...');
      call('/api/domain/enrich', body).then(function (r) {
        if (el) el.disabled = false;
        if (!r.ok) return toast(r.error || 'Common Crawl is not reachable', 'err');
        if (!r.checked) {
          toast(r.note || ('No answer from the index' + (r.errors && r.errors.length
            ? ': ' + r.errors[0] : '')), 'err');
        } else {
          toast(r.hits + ' of ' + r.checked + ' have captures' +
            (r.errors && r.errors.length ? ' · ' + r.errors.length + ' timed out' : ''));
        }
        loadDomains();
      });
    },
    'domain-scrape': function (el) {
      var domain = el.dataset.domain;
      var label = el.textContent;
      el.disabled = true;
      el.textContent = 'Reading...';
      call('/api/domain/scrape', { domain: domain }).then(function (r) {
        el.disabled = false;
        el.textContent = label;
        if (!r.ok) return toast(r.error || 'Could not read that site', 'err');
        scrapeModal(r);
        loadDomains();
      });
    },
    'box-csv-browse': function (el) {
      el.disabled = true;
      call('/api/dialog/pick', { title: 'Choose the senders CSV', extensions: ['csv', 'txt'] })
        .then(function (r) {
          el.disabled = false;
          if (!r.ok) return toast(r.error || 'Could not open the file dialog', 'err');
          if (r.cancelled) return;
          var picked = r.paths || (r.path ? [r.path] : []);
          if (picked.length && $('#box-csv')) $('#box-csv').value = picked[0];
        });
    },
    'box-csv-import': function (el) {
      var path = (($('#box-csv') || {}).value || '').trim();
      if (!path) return toast('Choose or paste the senders CSV first', 'err');
      var all = !!($('#box-csv-all') && $('#box-csv-all').checked);
      var eu = !!($('#box-csv-eu') && $('#box-csv-eu').checked);
      var label = el.textContent;
      el.disabled = true;
      el.textContent = 'Importing...';
      call('/api/mailbox/import', { path: path, activate: all ? 'all' : 'yes',
          fill_suffix: eu ? '.eu' : '' }).then(function (r) {
        el.disabled = false;
        el.textContent = label;
        var box = $('#box-csv-result');
        if (!r.ok) {
          if (box) box.innerHTML = '<span style="color:var(--red)">' + h(r.error) + '</span>';
          return toast(r.error, 'err');
        }
        var line = num(r.created) + ' new, ' + num(r.updated) + ' updated, ' +
          num(r.with_password) + ' with a password, ' + num(r.active) + ' active, ' +
          num(r.paused) + ' paused, ' + num(r.skipped) + ' skipped';
        if (r.filled) line += '; ' + num(r.filled) + ' .eu boxes given the password, ' +
          num(r.activated) + ' turned on';
        var detail = line + (r.errors && r.errors.length
          ? '<br><span style="color:var(--amber)">' + r.errors.slice(0, 5).map(h).join('<br>') + '</span>' : '');
        if (box) box.innerHTML = detail;
        toast('Senders imported: ' + line);
        refresh().then(function () {
          var out = $('#box-csv-result');
          if (out) out.innerHTML = detail;
        });
      });
    },
    'box-test-all': function (el) {
      var domains = (($('#box-scope') || {}).value || '').trim();
      var label = el.textContent;
      el.disabled = true;
      el.textContent = 'Starting...';
      call('/api/jobs/run', { key: 'mailboxes_test_all', async: true, params: { domains: domains } })
        .then(function (r) {
          el.disabled = false;
          el.textContent = label;
          if (!r.ok) return toast(r.error || 'Could not start the login test', 'err');
          toast('Testing mailbox logins - the bar shows progress');
          pollBoxJobs();
        });
    },
    'box-send-all': function (el) {
      var domains = (($('#box-scope') || {}).value || '').trim();
      if (!confirm('Send one real test email from every active mailbox' +
          (domains ? ' on ' + domains : '') + '? Each is sent to the mailbox itself.')) return;
      var label = el.textContent;
      el.disabled = true;
      el.textContent = 'Starting...';
      call('/api/jobs/run', { key: 'mailboxes_send_test', async: true, params: { domains: domains } })
        .then(function (r) {
          el.disabled = false;
          el.textContent = label;
          if (!r.ok) return toast(r.error || 'Could not start the send', 'err');
          toast('Sending one test message per mailbox - the bar shows progress');
          pollBoxJobs();
        });
    },
    'box-dns-check': function (el) {
      var path = (($('#box-dns') || {}).value || '').trim();
      var label = el.textContent;
      var box = $('#box-dns-result');
      el.disabled = true;
      el.textContent = 'Checking...';
      if (box) box.innerHTML = '<div class="small dim">Reading DNS - a few seconds...</div>';
      call('/api/mailbox/dns', { path: path }).then(function (r) {
        el.disabled = false;
        el.textContent = label;
        if (!r.ok) {
          if (box) box.innerHTML = '<span style="color:var(--red)">' + h(r.error) + '</span>';
          return toast(r.error, 'err');
        }
        if (box) box.innerHTML = dnsTable(r);
        toast(num(r.passing) + ' of ' + num(r.checked) + ' domains are complete');
      });
    },
    'domain-bulk': function (el) {
      var key = el.dataset.key;
      var label = el.textContent;
      el.disabled = true;
      el.textContent = 'Starting...';
      call('/api/jobs/run', { key: key, async: true, params: { all: true } }).then(function (r) {
        el.disabled = false;
        el.textContent = label;
        if (!r.ok) return toast(r.error || 'Could not start that pass', 'err');
        toast('Started: ' + (r.name || key) + ' - the bar shows its progress');
        pollDomainJobs();
      });
    },
    'live-browse': function (el) {
      el.disabled = true;
      call('/api/dialog/pick', { title: 'Choose the live websites list',
                                 extensions: ['zip', 'csv', 'txt'] })
        .then(function (r) {
          el.disabled = false;
          if (!r.ok) return toast(r.error || 'Could not open the file dialog', 'err');
          if (r.cancelled) return;
          var picked = r.paths || (r.path ? [r.path] : []);
          if (picked.length && $('#live-path')) $('#live-path').value = picked[0];
        });
    },
    'live-check': function (el) {
      var path = (($('#live-path') || {}).value || '').trim();
      if (!path) return toast('Choose the live websites file first', 'err');
      var dry = !!($('#live-dry') && $('#live-dry').checked);
      if (!dry && !confirm('Read the whole live-websites list and quarantine every catalogue ' +
          'domain it does not contain? Leads stay, a domain with a lead is kept, and removed ' +
          'domains can be allowed back.')) return;
      var label = el.textContent;
      el.disabled = true;
      el.textContent = 'Starting...';
      call('/api/jobs/run', { key: 'domains_live_list_all', async: true,
          params: { path: path, dry_run: dry } }).then(function (r) {
        el.disabled = false;
        el.textContent = label;
        if (!r.ok) return toast(r.error || 'Could not start the check', 'err');
        toast((dry ? 'Preview started' : 'Live-websites check started') +
          ' - it reads the whole file, the bar shows its progress');
        pollDomainJobs();
      });
    },
    'domain-clean': function (el) {
      var dry = el.dataset.dry === '1';
      var dns = !!($('#clean-dns') && $('#clean-dns').checked);
      if (!dry && !confirm('Remove every junk and dead domain from the catalogue? Leads ' +
          'stay; removed domains are quarantined and can be allowed back.')) return;
      var label = el.textContent;
      el.disabled = true;
      el.textContent = 'Starting...';
      call('/api/jobs/run', { key: 'domains_clean_all', async: true,
          params: { dry_run: dry, dns: dns } }).then(function (r) {
        el.disabled = false;
        el.textContent = label;
        if (!r.ok) return toast(r.error || 'Could not start the clean-up', 'err');
        toast((dry ? 'Preview started' : 'Clean-up started') +
          ' - the bar shows its progress');
        pollDomainJobs();
      });
    },
    'dns-key-save': function (el) {
      var input = $('#dns-key');
      var value = ((input && input.value) || '').trim();
      if (!value) return toast('Paste the DNSniffer API key first', 'err');
      el.disabled = true;
      el.textContent = 'Saving...';
      call('/api/settings/save', { settings: { connectors: { dnsniffer_key: value } } })
        .then(function (r) {
          el.disabled = false;
          el.textContent = 'Save key';
          if (!r || r.ok === false) {
            return toast((r && r.error) || 'Could not save the key', 'err');
          }
          if (input) input.value = '';
          var badge = $('#dns-badge');
          if (badge) {
            badge.className = 'badge green';
            badge.textContent = 'API key set';
          }
          toast('DNSniffer key saved - checks now use the exact lookup');
        });
    },
    'domain-dns': function (el) {
      var dry = el.dataset.dry === '1';
      var cert = !!($('#dns-cert') && $('#dns-cert').checked);
      var redo = !!($('#dns-redo') && $('#dns-redo').checked);
      if (!dry && !confirm('Remove every domain DNSniffer does not list as a live ' +
          'website? They go to the quarantine; leads stay, and a domain with a lead is ' +
          'kept.')) return;
      var label = el.textContent;
      el.disabled = true;
      el.textContent = 'Starting...';
      call('/api/jobs/run', { key: 'domains_dnsniffer_all', async: true,
          params: { all: true, dry_run: dry, require_cert: cert, refresh: redo } })
        .then(function (r) {
          el.disabled = false;
          el.textContent = label;
          if (!r.ok) return toast(r.error || 'Could not start the DNSniffer check', 'err');
          toast((dry ? 'Preview started' : 'DNSniffer check started') +
            ' - the bar shows its progress');
          pollDomainJobs();
        });
    },
    'domain-restore': function (el) {
      if (!confirm('Allow every quarantined domain back into the catalogue? Imports can ' +
          'then add them again; nothing is restored until an import runs.')) return;
      var label = el.textContent;
      el.disabled = true;
      el.textContent = 'Clearing...';
      call('/api/domain/restore', {}).then(function (r) {
        el.disabled = false;
        el.textContent = label;
        if (!r.ok) return toast(r.error || 'Could not clear the quarantine', 'err');
        toast('Quarantine cleared: ' + num(r.cleared) + ' domains may be imported again');
        loadDomains();
      });
    },
    'lead-clean-open': function () { leadCleanModal(); },
    'lead-bare-open': function () { bareDomainsModal(); },
    'osm-open': function () { osmModal(); },
    'lead-bare': function (el) {
      var remove = el.dataset.remove === '1';
      var fmt = el.dataset.fmt === 'txt' ? 'txt' : 'csv';
      var keep = !!($('#bare-keep') && $('#bare-keep').checked);
      if (remove && !confirm('Write every bare domain to a file, then remove those rows ' +
          'from the list?' + (keep ? ' They go to the quarantine whole and can be allowed back.'
            : ' No copy is kept - this cannot be undone.'))) return;
      var label = el.textContent;
      el.disabled = true;
      el.textContent = 'Starting...';
      call('/api/jobs/run', { key: 'leads_bare', async: true,
          params: { fmt: fmt, remove: remove, keep: keep } }).then(function (r) {
        el.disabled = false;
        el.textContent = label;
        if (!r.ok) return toast(r.error || 'Could not start the export', 'err');
        toast((remove ? 'Export and delete started' : 'Export started') +
          ' - the bar shows its progress, the file shows on Results');
        startLeadPoll();
      });
    },
    'lead-clean': function (el) {
      var dry = el.dataset.dry === '1';
      if (!dry && !confirm('Remove every lead with no usable contact? They are kept in a ' +
          'quarantine and can be allowed back.')) return;
      var label = el.textContent;
      el.disabled = true;
      el.textContent = 'Starting...';
      call('/api/jobs/run', { key: 'leads_clean_all', async: true,
          params: { dry_run: dry } }).then(function (r) {
        el.disabled = false;
        el.textContent = label;
        if (!r.ok) return toast(r.error || 'Could not start the clean-up', 'err');
        toast((dry ? 'Preview started' : 'Clean-up started') +
          ' - the bar shows its progress');
        startLeadPoll();
      });
    },
    'lead-restore': function (el) {
      if (!confirm('Put every quarantined lead back into the list?')) return;
      var label = el.textContent;
      el.disabled = true;
      el.textContent = 'Restoring...';
      call('/api/lead/restore', {}).then(function (r) {
        el.disabled = false;
        el.textContent = label;
        if (!r.ok) return toast(r.error || 'Could not restore the leads', 'err');
        toast('Restored ' + num(r.restored) + ' lead(s)' +
          (r.skipped ? ' - ' + num(r.skipped) + ' kept in quarantine' : ''));
        loadLeads();
      });
    },
    'add-scraped': function (el) {
      call('/api/lead/save', {
        email: el.dataset.email, domain: el.dataset.domain, source: 'crawl'
      }).then(function (r) {
        if (!r.ok) return toast(r.error, 'err');
        el.disabled = true;
        el.textContent = 'Added';
        toast('Lead added');
      });
    },
    export: function () { window.location.href = '/export.csv?t=' + encodeURIComponent(TOKEN); },
    'export-parquet': function () { window.location.href = '/export.parquet?t=' + encodeURIComponent(TOKEN); },
    'export-duckdb': function () { window.location.href = '/export.duckdb?t=' + encodeURIComponent(TOKEN); },
    'add-lead': function () { leadForm(null); },
    'new-sequence': function () { sequenceEditor(null); },
    'new-box': function () { mailboxForm(null); },
    'enroll-sel': function () {
      if (!state.selection.size) return toast('Select some leads first');
      enrollModal(null, Array.from(state.selection));
    },
    'delete-sel': function () {
      if (!state.selection.size) return toast('Select some leads first');
      if (!confirm('Delete ' + state.selection.size + ' lead(s)? This cannot be undone.')) return;
      call('/api/lead/delete', { ids: Array.from(state.selection) }).then(function (r) {
        if (r.ok) { toast('Deleted ' + r.deleted); state.selection.clear(); refresh(); loadLeads(); }
        else toast(r.error, 'err');
      });
    },
    verify: function () {
      toast('Checking addresses...');
      call('/api/lead/verify', { limit: state.selection.size ? 500 : 200, ids: Array.from(state.selection) })
        .then(function (r) {
          if (!r.ok) return toast(r.error, 'err');
          toast('Checked ' + r.checked + ': ' + (r.results.valid || 0) + ' valid, ' +
            (r.results.risky || 0) + ' risky, ' + (r.results.invalid || 0) + ' invalid');
          refresh(); loadLeads();
        });
    },
    tick: function () {
      toast('Running the queue...');
      call('/api/send/tick', { force: false }).then(function (r) {
        if (r.ok && r.action === 'sent') toast('Sent to ' + r.to);
        else toast(r.reason || r.error || 'Nothing due');
        refresh();
      });
    },
    sync: function () {
      toast('Checking the inbox...');
      call('/api/inbox/sync', {}).then(function (r) {
        if (!r.ok) return toast(r.error || 'Sync failed', 'err');
        var msg = r.new_replies + ' new repl' + (r.new_replies === 1 ? 'y' : 'ies') + ', ' +
          r.new_bounces + ' bounce(s)';
        toast((r.errors && r.errors.length) ? msg + ' · ' + r.errors[0] : msg,
          (r.errors && r.errors.length) ? 'err' : 'ok');
        loadInbox(); refresh();
      });
    },
    events: loadEvents,
    'run-due': function () {
      call('/api/jobs').then(function (r) {
        var due = (r.jobs || []).filter(function (j) { return j.enabled && j.next_run_ts &&
          j.next_run_ts <= Math.floor(Date.now() / 1000); });
        if (!due.length) return toast('Nothing is due right now.');
        toast('Running ' + due.length + ' due job(s)...');
        var chain = Promise.resolve();
        due.forEach(function (j) {
          chain = chain.then(function () { return call('/api/jobs/run', { key: j.key }); });
        });
        chain.then(function () { toast('Due jobs finished'); refresh(); });
      });
    },
    'run-all': function () {
      if (!confirm('Run every enabled job now? Some download tens of megabytes.')) return;
      call('/api/jobs').then(function (r) {
        var list = (r.jobs || []).filter(function (j) { return j.enabled && j.available; });
        toast('Running ' + list.length + ' jobs, this can take a while...');
        var chain = Promise.resolve();
        list.forEach(function (j) {
          chain = chain.then(function () { return call('/api/jobs/run', { key: j.key }); });
        });
        chain.then(function () { toast('All jobs finished'); refresh(); loadJobs(); });
      });
    },
    'signals-seen': function () {
      call('/api/signals/seen', { all: true }).then(function (r) {
        if (!r.ok) return toast(r.error, 'err');
        toast('Marked as seen'); loadSignals(); refresh();
      });
    },
    'add-brand': function () {
      var domain = ($('#brand-domain') || {}).value || '';
      var name = ($('#brand-name') || {}).value || '';
      if (!domain.trim()) return toast('Enter a domain first', 'err');
      call('/api/brand/save', { name: name.trim(), domain: domain.trim() }).then(function (r) {
        if (!r.ok) return toast(r.error, 'err');
        toast('Brand added');
        $('#brand-domain').value = '';
        $('#brand-name').value = '';
        loadBrands(); refresh();
      });
    },
    'import-brands': importBrands,
    'new-offer': function () { offerEditor(null); },
    'run-match': runMatch,
    'llm-add': function () {
      var payload = {
        name: ($('#llm-name') || {}).value,
        model: ($('#llm-model') || {}).value,
        base_url: ($('#llm-base') || {}).value,
        api_key: ($('#llm-key') || {}).value
      };
      if (!payload.name || !payload.model || !payload.base_url) {
        return toast('Name, model and base URL are required', 'err');
      }
      call('/api/llm/save', payload).then(function (r) {
        if (!r.ok) return toast(r.error, 'err');
        toast('Provider added');
        ['#llm-name', '#llm-model', '#llm-base', '#llm-key'].forEach(function (sel) {
          if ($(sel)) $(sel).value = '';
        });
        loadLlm().then(function () { render(); });
        refresh();
      });
    },
    demo: function () {
      var has = state.data.stats.leads_total > 0;
      call(has ? '/api/demo/remove' : '/api/demo/seed', {}).then(function (r) {
        if (!r.ok) return toast(r.error, 'err');
        toast(has ? 'Demo data removed' : 'Demo data loaded');
        refresh();
      });
    },
    'save-settings': function () {
      var conn = {};
      [['set-hunter', 'hunter_key'], ['set-aikey', 'ai_key'], ['set-serper', 'serper_key'], ['set-treg', 'treg_key']]
        .forEach(function (pair) {
          var el = $('#' + pair[0]);
          if (el && el.value.trim()) conn[pair[1]] = el.value.trim();
        });
      var aiBase = $('#set-aibase'), aiModel = $('#set-aimodel');
      if (aiBase) conn.ai_base = aiBase.value.trim();
      if (aiModel) conn.ai_model = aiModel.value.trim();
      var oauthCfg = {
        google_client_id: ($('#set-gcid') || {}).value || '',
        microsoft_client_id: ($('#set-mcid') || {}).value || ''
      };
      if (($('#set-gsecret') || {}).value) oauthCfg.google_client_secret = $('#set-gsecret').value;
      if (($('#set-msecret') || {}).value) oauthCfg.microsoft_client_secret = $('#set-msecret').value;
      var payload = {
        sender_name: $('#set-sender').value.trim(),
        company_name: $('#set-company').value.trim(),
        signature: ($('#set-signature') || {}).value ? $('#set-signature').value : '',
        contact_email: ($('#set-contact') || {}).value ? $('#set-contact').value.trim() : '',
        offers_locked: $('#set-offers-locked') ? $('#set-offers-locked').checked : true,
        sending: {
          enabled: $('#set-enabled').checked,
          window_start: Number($('#set-ws').value || 8),
          window_end: Number($('#set-we').value || 18),
          gap_seconds: Number($('#set-gap').value || 45),
          jitter_seconds: Number($('#set-jitter').value || 30),
          weekdays_only: $('#set-weekdays').checked
        },
        tracking: { enabled: $('#set-track').checked, base_url: $('#set-track-base').value.trim() },
        verify: { mx: $('#set-mx').checked, smtp_probe: $('#set-smtp').checked },
        connectors: conn,
        oauth: oauthCfg,
        onboarded: true
      };
      call('/api/settings/save', { settings: payload }).then(function (r) {
        if (r.ok) { toast('Settings saved'); refresh(); } else toast(r.error, 'err');
      });
    },
    wipe: function () {
      if (!confirm('Delete every lead, sequence, email and reply on this computer? There is no undo.')) return;
      if (!confirm('Really delete everything? Export a CSV first if you are unsure.')) return;
      call('/api/wipe', {}).then(function (r) {
        if (r.ok) { toast('All data deleted'); refresh(); } else toast(r.error || 'Failed', 'err');
      });
    },
    diag: function () {
      call('/api/diagnose').then(function (r) {
        var box = $('#diag-box');
        if (!box) return;
        box.innerHTML = '<div class="mono small">' + h(JSON.stringify(r, null, 2)) + '</div>';
      });
    }
  };

  // ---- lead form
  function leadForm(id) {
    var lead = null;
    if (id) {
      lead = state.leads.items.filter(function (x) { return x.id === id; })[0] || null;
    }
    var f = lead || {};
    openModal({
      title: lead ? 'Edit lead' : 'Add a lead',
      body: '<div class="row"><div class="field"><label>Email <span class="dim">(optional)</span></label>' +
        '<input type="email" id="lf-email" value="' + h(f.email || '') + '" ' +
        'placeholder="name@company.com"></div>' +
        '<div class="field"><label>Status</label><select id="lf-status">' +
        ['new', 'contacted', 'replied', 'interested', 'won', 'lost', 'bounced', 'unsubscribed'].map(function (s) {
          return '<option value="' + s + '"' + (f.status === s ? ' selected' : '') + '>' + s + '</option>';
        }).join('') + '</select></div></div>' +
        '<div class="row"><div class="field"><label>First name</label>' +
        '<input type="text" id="lf-first" value="' + h(f.first_name || '') + '"></div>' +
        '<div class="field"><label>Last name</label>' +
        '<input type="text" id="lf-last" value="' + h(f.last_name || '') + '"></div></div>' +
        '<div class="row"><div class="field"><label>Company</label>' +
        '<input type="text" id="lf-company" value="' + h(f.company || '') + '"></div>' +
        '<div class="field"><label>Job title</label>' +
        '<input type="text" id="lf-title" value="' + h(f.title || '') + '"></div></div>' +
        '<div class="row"><div class="field"><label>Domain</label>' +
        '<input type="text" id="lf-domain" value="' + h(f.domain || '') + '"></div>' +
        '<div class="field"><label>Website</label>' +
        '<input type="text" id="lf-website" value="' + h(f.website || '') + '" placeholder="https://..."></div></div>' +
        '<div class="row"><div class="field"><label>City</label>' +
        '<input type="text" id="lf-city" value="' + h(f.city || '') + '"></div>' +
        '<div class="field"><label>Country</label>' +
        '<input type="text" id="lf-country" value="' + h(f.country || '') + '"></div></div>' +
        '<div class="row"><div class="field"><label>Phone</label>' +
        '<input type="text" id="lf-phone" value="' + h(f.phone || '') + '"></div>' +
        '<div class="field"><label>Industry</label>' +
        '<input type="text" id="lf-industry" value="' + h(f.industry || '') + '" placeholder="accounting"></div></div>' +
        '<div class="row"><div class="field"><label>Company size</label><select id="lf-size">' +
        ['', '1-10', '11-50', '51-200', '201-500', '501-1000', '1000+'].map(function (size) {
          return '<option value="' + size + '"' + (f.company_size === size ? ' selected' : '') +
            '>' + (size || '- unknown -') + '</option>';
        }).join('') + '</select></div>' +
        '<div class="field"><label>Technologies <span class="dim">(comma separated)</span></label>' +
        '<input type="text" id="lf-tech" value="' + h(f.technologies || '') +
        '" placeholder="shopify, klaviyo"></div></div>' +
        '<div class="row"><div class="field"><label>LinkedIn</label>' +
        '<input type="text" id="lf-linkedin" value="' + h(f.linkedin || '') + '"></div>' +
        '<div class="field"><label>Tags</label>' +
        '<input type="text" id="lf-tags" value="' + h(f.tags || '') + '" placeholder="comma, separated"></div></div>' +
        '<div class="field"><label>Description <span class="dim">(what the company does)</span></label>' +
        '<textarea id="lf-description" rows="3">' + h(f.description || '') + '</textarea></div>' +
        '<div class="field"><label>Notes</label><textarea id="lf-notes" rows="2">' + h(f.notes || '') + '</textarea></div>',
      footer: '<button class="btn" data-close>Cancel</button>' +
        '<button class="btn primary" id="lf-save">' + (lead ? 'Save changes' : 'Add lead') + '</button>',
      onMount: function (root) {
        $('#lf-save', root).onclick = function () {
          // Every field the form shows is sent back: the API only writes what it receives.
          var body = {
            id: lead ? lead.id : null,
            email: $('#lf-email', root).value,
            status: $('#lf-status', root).value,
            first_name: $('#lf-first', root).value,
            last_name: $('#lf-last', root).value,
            company: $('#lf-company', root).value,
            title: $('#lf-title', root).value,
            domain: $('#lf-domain', root).value,
            website: $('#lf-website', root).value,
            city: $('#lf-city', root).value,
            country: $('#lf-country', root).value,
            phone: $('#lf-phone', root).value,
            industry: $('#lf-industry', root).value,
            company_size: $('#lf-size', root).value,
            technologies: $('#lf-tech', root).value,
            linkedin: $('#lf-linkedin', root).value,
            tags: $('#lf-tags', root).value,
            description: $('#lf-description', root).value,
            notes: $('#lf-notes', root).value
          };
          call('/api/lead/save', body).then(function (r) {
            if (!r.ok) return toast(r.error, 'err');
            toast('Saved'); closeModal(); refresh(); loadLeads();
          });
        };
      }
    });
  }
  function editLead(id) { leadForm(id); }

  // ---- import
  function impCallout(r) {
    if (!r.ok) {
      return '<div class="callout" style="border-left-color:var(--red)"><strong>Import failed.</strong> ' +
        h(r.error || 'Unknown error') + '</div>';
    }
    return '<div class="callout green"><strong>' + num(r.imported) + ' new contacts imported.</strong> ' +
      (r.no_email ? num(r.no_email) + ' of them have no email yet. ' : '') +
      (r.existing_email ? num(r.existing_email) + ' already existed. ' : '') +
      (r.duplicates ? num(r.duplicates) + ' duplicate rows in the file. ' : '') +
      (r.invalid ? num(r.invalid) + ' invalid addresses. ' : '') +
      (r.updated ? num(r.updated) + ' existing leads updated. ' : '') +
      (r.skipped_blank ? num(r.skipped_blank) + ' rows had nothing to identify them. ' : '') +
      (r.not_business ? num(r.not_business) + ' skipped as not a business contact. ' : '') +
      (r.lead_domains ? num(r.lead_domains) + ' of their domains added to the catalogue. ' : '') +
      (r.stopped_at_limit ? 'Stopped at the row limit. ' : '') +
      '<div class="small dim" style="margin-top:6px">Mapped: ' +
      h(Object.keys(r.mapped || {}).join(', ') || 'nothing') +
      (r.table ? ' &middot; table: ' + h(r.table) : '') +
      (r.examined ? ' &middot; ' + num(r.examined) + ' rows read' : '') + '</div></div>';
  }

  function importModal(dropFile, startOnPath) {
    openModal({
      title: 'Import contacts',
      subtitle: 'CSV, TSV, JSON, Excel, Parquet, DuckDB or SQLite. An email is welcome but no longer ' +
        'required: a company with a description is a contact too. Over 40 MB? Use ' +
        '<b>File on this computer</b>, where there is no size limit.',
      body: '<div class="sv-tabs" style="margin-bottom:14px">' +
        '<button class="sv-tab on" data-imp-mode="upload">Upload a file</button>' +
        '<button class="sv-tab" data-imp-mode="path">File on this computer</button>' +
        '</div>' +
        '<div class="progress hidden" id="imp-progress" style="margin-bottom:12px">' +
        '<div class="fill" id="imp-fill"></div></div>' +
        '<div id="imp-upload">' +
        '<div class="drop" id="drop"><div class="big">Drop a file here</div>' +
        '<div class="small">or click to choose - CSV, TSV, JSON, Excel, Parquet, DuckDB, SQLite</div>' +
        '</div>' +
      '<div id="imp-upload-result" class="mt"></div>' +
        '</div>' +
        '<div id="imp-path" class="hidden">' +
        '<div class="field"><label>Path on this computer</label>' +
        '<div class="row"><div class="grow"><input type="text" id="imp-path-input" ' +
        'placeholder="C:\\Users\\...\\leads.parquet"></div>' +
        '<button class="btn" id="imp-browse" style="flex:0 0 auto" ' +
        'title="Find the file in a window">Browse...</button></div>' +
        '<div class="hint">The window opens on this computer. A big file is read where it is, ' +
        'nothing is copied.</div></div>' +
        '<div class="toolbar"><button class="btn" id="imp-check">Check the file</button>' +
        '<span class="small dim" id="imp-info"></span></div>' +
        '<div id="imp-tables"></div>' +
        '<div class="row"><div class="field"><label>Filter <span class="dim">(SQL WHERE, DuckDB ' +
        'or SQLite only)</span></label><input type="text" id="imp-where" ' +
        'placeholder="best_email IS NOT NULL"></div>' +
        '<label class="check"><input type="checkbox" id="imp-only-email"> ' +
        'Only rows that have an email</label>' +
        '<label class="check"><input type="checkbox" id="imp-business"> ' +
        'Only business contacts</label>' +
      '<label class="check"><input type="checkbox" id="imp-restart"> ' +
      'Start this file from the beginning</label>' +
        '<div class="toolbar" style="margin-top:12px;flex-wrap:wrap;gap:8px">' +
        '<button class="btn primary" id="imp-run">Import from this file</button>' +
        '<button class="btn" id="imp-resume">Resume where it stopped</button>' +
        '<button class="btn" id="imp-restart-btn">Restart from the beginning</button>' +
        '<span class="small dim" id="imp-resume-info"></span></div>' +
        '</div>' +
        '<div class="row mt" style="gap:14px;flex-wrap:wrap">' +
        '<label class="small"><input type="checkbox" id="imp-delete-after"> ' +
        'Delete each original file after it imports cleanly</label>' +
        '<label class="small"><input type="checkbox" id="imp-show-log" checked> Show log</label>' +
        '</div>' +
        '<div id="imp-queue" class="mt"></div>' +
        '<div id="imp-result" class="mt"></div>' +
        '<pre id="imp-log" class="imp-log mt hidden"></pre>' +
        '<div class="sep"></div><div class="small dim">Recognised columns: email, first name, ' +
        'last name, company, title, domain, website, description (the company description), ' +
        'phone, city, country, industry, linkedin, notes, tags, source. Duplicates are skipped, ' +
        'and every row needs an email, a company, a domain or a name to identify it. ' +
        '<b>Only business contacts</b> skips a gmail, yahoo or other private mailbox with no ' +
        'website and no own domain behind it, and rows that are nothing but a name - the same ' +
        'rule as Clean the list.</div>' +
        '<label class="check mt"><input type="checkbox" id="imp-update"> ' +
        'Fill empty fields on existing leads</label>',
      footer: '<button class="btn" data-close>Done</button>',
      onMount: function (root) {
        var modeButtons = $$('[data-imp-mode]', root);
        modeButtons.forEach(function (button) {
          button.onclick = function () {
            modeButtons.forEach(function (x) { x.classList.toggle('on', x === button); });
            $('#imp-upload', root).classList.toggle('hidden', button.dataset.impMode !== 'upload');
            $('#imp-path', root).classList.toggle('hidden', button.dataset.impMode !== 'path');
          };
        });

        if (startOnPath) {
          modeButtons.forEach(function (button) {
            if (button.dataset.impMode === 'path' && button.onclick) button.onclick();
          });
        }

        // ---- upload
        var drop = $('#drop', root);
        var input = document.createElement('input');
        input.type = 'file';
        input.accept = '.csv,.tsv,.txt,.json,.xlsx,.xlsm,.parquet,.duckdb,.ddb,.db,.sqlite,.sqlite3';
        input.style.display = 'none';
        root.appendChild(input);
        drop.onclick = function () { input.click(); };
        drop.ondragover = function (e) { e.preventDefault(); drop.classList.add('over'); };
        drop.ondragleave = function () { drop.classList.remove('over'); };
        drop.ondrop = function (e) {
          e.preventDefault(); drop.classList.remove('over');
          if (e.dataTransfer.files.length) handleFile(e.dataTransfer.files[0]);
        };
        input.onchange = function () { if (input.files.length) handleFile(input.files[0]); };

        // A request body is read whole by the server (64 MB) and base64 makes it a third
        // bigger. A larger file is imported from its path instead, which streams.
        var UPLOAD_MAX_BYTES = 40 * 1024 * 1024;

        function handleFile(file) {
          var prog = $('#imp-progress', root), fill = $('#imp-fill', root);
          var box = $('#imp-upload-result', root);
          if (file.size > UPLOAD_MAX_BYTES) {
            if (prog) prog.classList.add('hidden');
            if (box) {
              box.innerHTML = '<div class="callout"><b>' + h(file.name) + '</b> is ' +
                Math.round(file.size / 1048576) + ' MB. Copying a file through the page is ' +
                'limited to 40 MB, but <b>File on this computer</b> has no size limit: choose ' +
                'the file there and it is read where it lies, without copying it.</div>';
            }
            modeButtons.forEach(function (button) {
              if (button.dataset.impMode === 'path' && button.onclick) button.onclick();
            });
            toast(file.name + ' is too large to copy through the page - choose it here instead',
                  'err');
            return;
          }
          if (prog) prog.classList.remove('hidden');
          if (fill) fill.style.width = '20%';
          if (box) {
            box.innerHTML = '<div class="small dim">Reading <b>' + h(file.name) + '</b> (' +
              Math.round(file.size / 1024) + ' KB)...</div>';
          }
          var reader = new FileReader();
          reader.onload = function () {
            var bytes = new Uint8Array(reader.result);
            var b64 = '';
            for (var i = 0; i < bytes.length; i += 0x8000) {
              b64 += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
            }
            b64 = btoa(b64);
            if (fill) fill.style.width = '60%';
            startImport({
              name: file.name, b64: b64,
              update_existing: $('#imp-update', root).checked,
              only_email: $('#imp-only-email', root).checked,
              business_only: $('#imp-business', root).checked
            }, root, 'imp-upload-result');
          };
          reader.readAsArrayBuffer(file);
        }

        // ---- a file on this computer (the LEAD_INDEX files are gigabytes)
        $('#imp-browse', root).onclick = function () {
          var button = this;
          var label = button.textContent;
          button.disabled = true;
          button.textContent = 'Opening...';
          call('/api/dialog/pick', {
            title: 'Choose one or more files to import',
            multi: true,
            extensions: ['csv', 'tsv', 'txt', 'xlsx', 'xlsm', 'parquet', 'duckdb', 'ddb',
                         'db', 'sqlite', 'sqlite3']
          }).then(function (r) {
            button.disabled = false;
            button.textContent = label;
            if (!r.ok) return toast(r.error || 'Could not open the file dialog', 'err');
            if (r.cancelled) return;
            var picked = r.paths || (r.path ? [r.path] : []);
            if (!picked.length) return;
            queue = picked.map(function (x) { return { path: x, state: 'waiting' }; });
            $('#imp-path-input', root).value = picked[0];
            renderQueue();
            if (picked.length === 1) check();
            else toast(picked.length + ' files queued - press Import to run them one by one');
          });
        };
        $('#imp-check', root).onclick = function () { check(); showResumeState(); };
        $('#imp-resume', root).onclick = function () { runOne({ restart: false }); };
        $('#imp-restart-btn', root).onclick = function () {
          if (!confirm('Start this file from row 1 again? Rows already imported are skipped as ' +
                       'duplicates, but the whole file is read again.')) return;
          runOne({ restart: true });
        };
        setTimeout(showResumeState, 200);
        $('#imp-run', root).onclick = function () { run(); };

        function check() {
          var path = $('#imp-path-input', root).value.trim();
          if (!path) return toast('Paste the path to a file first', 'err');
          var box = $('#imp-tables', root);
          box.innerHTML = '<div class="small dim">Reading the file...</div>';
          call('/api/lead/inspect', { path: path }).then(function (r) {
            if (!r.ok) {
              box.innerHTML = '<div class="callout" style="border-left-color:var(--red)">' +
                h(r.error) + '</div>';
              return;
            }
            showInfo(r);
          });
        }

        function showInfo(info) {
          var box = $('#imp-tables', root);
          var head = '<div class="small dim">' + h(info.name) + ' &middot; ' + h(info.kind) +
            ' &middot; ' + info.size_mb + ' MB' +
            (info.rows ? ' &middot; ' + num(info.rows) + ' rows' : '') + '</div>';
          var tables = (info.tables && info.tables.length > 1)
            ? '<div class="field mt"><label>Table</label><select id="imp-table">' +
              info.tables.map(function (t) {
                return '<option value="' + h(t.name) + '"' +
                  (t.name === info.table ? ' selected' : '') + '>' + h(t.name) +
                  (t.rows ? '  (' + num(t.rows) + ')' : '') + '</option>';
              }).join('') + '</select></div>'
            : '';
          var columns = (info.columns && info.columns.length)
            ? '<div class="small dim mt">Columns: ' +
              h(info.columns.slice(0, 20).join(', ')) +
              (info.columns.length > 20 ? ', ...' : '') + '</div>'
            : '';
          box.innerHTML = head + tables + columns;
          var select = $('#imp-table', root);
          if (select) {
            select.onchange = function () {
              call('/api/lead/inspect', { path: info.path, table: select.value })
                .then(function (next) { if (next.ok) showInfo(next); });
            };
          }
        }

        if (dropFile) setTimeout(function () { handleFile(dropFile); }, 60);

        var queue = [];

        function baseName(x) { return String(x || '').split(/[\\/]/).pop(); }

        function renderQueue() {
          var box = $('#imp-queue', root);
          if (!box) return;
          if (!queue.length) { box.innerHTML = ''; return; }
          var icon = { waiting: '&middot;', running: '&rarr;', done: '&check;',
                       failed: '&times;', deleted: '&check;' };
          box.innerHTML = '<div class="small dim" style="margin-bottom:4px">' +
            queue.length + ' file(s) queued</div>' +
            queue.map(function (item, i) {
              return '<div class="row small" style="gap:8px;align-items:center">' +
                '<span style="width:14px;opacity:.7">' + (icon[item.state] || '&middot;') + '</span>' +
                '<span class="grow' + (item.state === 'failed' ? '' : '') + '">' +
                h(baseName(item.path)) + '</span>' +
                '<span class="dim">' + h(item.note || item.state) + '</span>' +
                (item.state === 'done'
                  ? '<button class="btn small" data-del="' + i + '">Delete file</button>' : '') +
                '</div>';
            }).join('');
          box.querySelectorAll('[data-del]').forEach(function (b) {
            b.onclick = function () {
              var item = queue[parseInt(b.getAttribute('data-del'), 10)];
              if (!item) return;
              if (!confirm('Delete ' + baseName(item.path) + ' from disk? This cannot be undone.')) return;
              b.disabled = true; b.textContent = 'Deleting...';
              call('/api/lead/file/delete', { path: item.path }).then(function (r) {
                if (!r.ok) { b.disabled = false; b.textContent = 'Delete file';
                             return toast(r.error || 'Could not delete it', 'err'); }
                item.state = 'deleted'; item.note = 'deleted';
                toast('Deleted ' + baseName(item.path));
                renderQueue();
              });
            };
          });
        }

        function logLines(lines) {
          var el = $('#imp-log', root), show = $('#imp-show-log', root);
          if (!el) return;
          if (show && !show.checked) { el.classList.add('hidden'); return; }
          if (!lines || !lines.length) return;
          el.classList.remove('hidden');
          var atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 40;
          el.textContent = lines.join('\n');
          if (atBottom) el.scrollTop = el.scrollHeight;
        }

        function runQueue(i) {
          if (i >= queue.length) {
            toast('All ' + queue.length + ' file(s) processed');
            refresh(); loadLeads();
            return;
          }
          var item = queue[i];
          item.state = 'running'; item.note = 'importing'; renderQueue();
          $('#imp-path-input', root).value = item.path;
          startImport(bodyFor(item.path), root, null, function (ok, result) {
            item.state = ok ? 'done' : 'failed';
            item.note = ok ? (num(result.imported || 0) + ' imported' +
                              ((result.deleted || []).length ? ', file deleted' : ''))
                           : 'failed';
            if (ok && (result.deleted || []).length) item.state = 'deleted';
            renderQueue();
            runQueue(i + 1);
          });
        }

        function bodyFor(path, opts) {
          function valueOf(id) { var el = $('#' + id, root); return el ? el.value : ''; }
          function checkedOf(id) { var el = $('#' + id, root); return !!(el && el.checked); }
          var body = {
            path: path,
            limit: 0,
            where: valueOf('imp-where'),
            restart: checkedOf('imp-restart'),
            update_existing: checkedOf('imp-update'),
            only_email: checkedOf('imp-only-email'),
            business_only: checkedOf('imp-business'),
            delete_after: checkedOf('imp-delete-after')
          };
          var select = $('#imp-table', root);
          if (select && select.value) body.table = select.value;
          if (opts) { for (var k in opts) { if (opts.hasOwnProperty(k)) body[k] = opts[k]; } }
          return body;
        }

        function showResumeState() {
          var info = $('#imp-resume-info', root);
          var path = ($('#imp-path-input', root) || {}).value;
          if (!info) return;
          if (!path || !path.trim()) { info.textContent = ''; return; }
          var select = $('#imp-table', root);
          call('/api/lead/import/state', {
            path: path.trim(),
            table: select ? select.value : '',
            where: (($('#imp-where', root) || {}).value || '')
          }).then(function (r) {
            if (!r.ok || !r.found || !r.offset_rows) {
              info.textContent = 'no saved position - Import and Resume do the same thing';
              return;
            }
            info.textContent = r.finished
              ? 'this file finished at row ' + num(r.offset_rows) + ' - use Restart to redo it'
              : 'stopped at row ' + num(r.offset_rows) + ' - Resume continues from there';
          });
        }

        function runOne(overrides) {
          var path = (($('#imp-path-input', root) || {}).value || '').trim();
          if (!path) return toast('Paste the path to a file first', 'err');
          queue = [{ path: path, state: 'running', note: 'importing' }];
          renderQueue();
          startImport(bodyFor(path, overrides), root, null, function (ok, result) {
            queue[0].state = ok ? ((result.deleted || []).length ? 'deleted' : 'done') : 'failed';
            queue[0].note = ok ? (num(result.imported || 0) + ' imported') : 'failed';
            renderQueue();
            showResumeState();
          });
        }

        function run() {
          var pathEl = $('#imp-path-input', root);
          var path = pathEl ? pathEl.value.trim() : '';
          if (!path) return toast('Paste the path to a file first', 'err');
          function valueOf(id) { var el = $('#' + id, root); return el ? el.value : ''; }
          function checkedOf(id) { var el = $('#' + id, root); return !!(el && el.checked); }
          var body = {
            path: path,
            limit: 0,
            where: valueOf('imp-where'),
            restart: checkedOf('imp-restart'),
            update_existing: checkedOf('imp-update'),
            only_email: checkedOf('imp-only-email'),
            business_only: checkedOf('imp-business')
          };
          var select = $('#imp-table', root);
          if (select) body.table = select.value;
          var box = $('#imp-result', root);
          if (queue.length > 1) {
            if (box) box.innerHTML = '<div class="small dim">Running ' + queue.length +
              ' files one by one...</div>';
            return runQueue(0);
          }
          queue = [{ path: path, state: 'running', note: 'importing' }];
          renderQueue();
          if (box) box.innerHTML = '<div class="small dim">Starting the import of ' +
            h(path.split(/[\\/]/).pop()) + '...</div>';
          startImport(bodyFor(path), root, null, function (ok, result) {
            queue[0].state = ok ? ((result.deleted || []).length ? 'deleted' : 'done') : 'failed';
            queue[0].note = ok ? (num(result.imported || 0) + ' imported') : 'failed';
            renderQueue();
          });
        }

        function startImport(body, scope, boxId, onDone) {
          var box = $('#' + (boxId || 'imp-result'), scope), bar = $('#imp-progress', scope), fill = $('#imp-fill', scope);
          if (bar) bar.classList.remove('hidden');
          if (fill) fill.style.width = '2%';
          if (box) box.innerHTML = '<div class="small dim">Starting the import...</div>';
          call('/api/lead/import' + (body.path ? '/path' : ''), body).then(function (r) {
            if (!r.ok || !r.import_id) {
              if (box) {
                box.innerHTML = '<div class="callout" style="border-left-color:var(--red)">' +
                  h(r.error || 'The import did not start') + '</div>';
              }
              if (onDone) onDone(false, {});
              return;
            }
            watchImport(r.import_id, scope, boxId, onDone);
          });
        }

        function watchImport(importId, scope, boxId, onDone) {
          var box = $('#' + (boxId || 'imp-result'), scope), bar = $('#imp-progress', scope), fill = $('#imp-fill', scope);
          if (bar) bar.classList.remove('hidden');
          var timer = setInterval(function () {
            call('/api/import/progress', { id: importId }).then(function (r) {
              if (!r.ok) {
                clearInterval(timer);
                if (box) box.innerHTML = '<div class="callout">' + h(r.error) + '</div>';
                if (onDone) onDone(false, {});
                return;
              }
              logLines(r.lines);
              var percent = r.percent || 0;
              if (fill) fill.style.width = Math.max(2, percent) + '%';
              if (r.finished) {
                clearInterval(timer);
                if (fill) fill.style.width = '100%';
                if (r.error) {
                  box.innerHTML = '<div class="callout" style="border-left-color:var(--red)">' +
                    h(r.error) + '</div>';
                  if (onDone) onDone(false, {});
                  return;
                }
                var result = r.result || {};
                if (result.cancelled) {
                  box.innerHTML = '<div class="callout"><strong>Import stopped.</strong> ' +
                    'Rows already written were kept.</div>';
                  if (onDone) onDone(false, result);
                  return;
                }
                box.innerHTML = impCallout(result);
                if (result.ok) {
                  toast(num(result.imported || 0) + ' contacts imported' +
                        ((result.deleted || []).length ? ' - original deleted' : ''));
                  if (!onDone) { refresh(); loadLeads(); }
                }
                if (onDone) onDone(!!result.ok, result);
                return;
              }
              var parts = [r.phase || 'working'];
              if (percent) parts.push(percent + '%');
              if (r.read_rows) parts.push(num(r.read_rows) + ' read');
              if (r.imported_rows) parts.push(num(r.imported_rows) + ' imported');
              if (!r.read_rows && !r.imported_rows && r.rows) parts.push(num(r.rows) + ' rows');
              if (r.total > 1) {
                parts.push(num(Math.round(r.done)) + ' / ' + num(Math.round(r.total)));
              }
              if (r.eta > 0) parts.push(fmtEta(r.eta) + ' left');
              else if (r.rate) parts.push(num(Math.round(r.rate)) + ' a second');
              if (box) box.innerHTML = '<div class="small dim">' + h(parts.join(' · ')) + '</div>';
            });
          }, 500);
        }
      }
    });
  }

  // ---- bulk data (the files too big for the folder, published on Hugging Face)
  function bulkDataModal() {
    var hf = (state.data && state.data.hf) || {};
    var files = hf.files || [];
    openModal({
      title: 'Bulk data on Hugging Face',
      subtitle: 'The two files too big for this folder: the scraped contact table and the domain list.',
      body: '<div class="small muted">Published as a public dataset at ' +
        '<a href="' + h(hf.url || '#') + '" target="_blank" rel="noopener">' +
        h(hf.dataset || 'huggingface.co') + '</a>. The Common Crawl job reads the host index ' +
        'from the Hub as well, so new domains keep arriving.</div>' +
        '<div class="list mt">' + files.map(function (f) {
          return '<div class="list-item"><div class="avatar">' +
            h((f.name || '?').slice(0, 2).toUpperCase()) + '</div>' +
            '<div class="grow"><div><strong>' + h(f.label || f.name) + '</strong> ' +
            '<span class="mono small dim">' + h(f.name) + '</span></div>' +
            '<div class="small dim">' + h(f.note || '') + '</div></div>' +
            '<a class="btn sm" href="' + h(f.url || '#') + '" target="_blank" rel="noopener">' +
            'Download</a></div>';
        }).join('') + '</div>' +
        '<div class="small dim mt">Downloads land in your browser folder. To use one, ' +
        'Leads &rarr; Import &rarr; File on this computer, and point it at the file.</div>',
      footer: '<button class="btn" data-close>Close</button>'
    });
  }

  // ---- leads.cm LinkedIn: download into data/linkedin.db, then pull slices into Leads
  function linkedinModal() {
    var timer = null;
    function statusBoxes(prefix, picked) {
      return ['valid', 'good', 'risky'].map(function (st) {
        return '<label class="check"><input type="checkbox" data-' + prefix + '="' + st + '"' +
          (picked.indexOf(st) >= 0 ? ' checked' : '') + '> ' + st + '</label>';
      }).join(' ');
    }
    function picked(root, prefix) {
      return $$('[data-' + prefix + ']', root).filter(function (el) { return el.checked; })
        .map(function (el) { return el.getAttribute('data-' + prefix); });
    }
    var root = openModal({
      wide: true,
      title: 'LinkedIn data (leads.cm)',
      subtitle: 'About 105 million contacts in 237 countries, saved as linkedin.db in the folder ' +
        'you choose (data/ by default). Only contacts with an email are kept; bounced addresses ' +
        'are dropped.',
      body: '<div id="li-status" class="small dim">Loading...</div>' +
        '<div class="card tight mt"><div class="card-head"><h3>Download</h3></div>' +
        '<div class="row"><div class="field"><label>Countries</label>' +
        '<input type="text" id="li-countries" value="all" placeholder="all, or: Slovakia, Czech Republic">' +
        '</div></div>' +
        '<div class="row" style="align-items:end"><div class="field"><label>Save to folder</label>' +
        '<input type="text" id="li-path" placeholder="data (default)" autocomplete="off"></div>' +
        '<button class="btn" id="li-browse" style="flex:0 0 auto" ' +
        'title="Choose the folder in a window">Browse...</button></div>' +
        '<div class="small dim" id="li-path-note" style="margin:4px 0 10px"></div>' +
        '<div id="li-move-box"></div>' +
        '<div class="small">Email status to keep (only United States files have one): ' +
        statusBoxes('dl', ['valid', 'good', 'risky']) + '</div>' +
        '<label class="check small"><input type="checkbox" id="li-unchecked" checked> ' +
        'also keep countries without a status (bounce list removed, not verified)</label>' +
        '<div class="toolbar mt" style="margin-bottom:0">' +
        '<button class="btn primary" id="li-start">Start download</button>' +
        '<span class="small dim">Stop any time - it carries on from the next file. ' +
        'It stops by itself below 8 GB free disk.</span></div>' +
        '<div id="li-live" class="mt"></div></div>' +
        '<div class="card tight mt"><div class="card-head"><h3>Pull into Leads</h3></div>' +
        '<div class="row"><div class="field"><label>Countries</label>' +
        '<input type="text" id="lp-countries" placeholder="Slovakia, Czech Republic"></div>' +
        '<div class="field"><label>Job title contains</label>' +
        '<input type="text" id="lp-titles" placeholder="CEO, owner, operations"></div></div>' +
        '<div class="row"><div class="field"><label>Industry contains</label>' +
        '<input type="text" id="lp-industries" placeholder="manufacturing, machinery"></div>' +
        '<div class="field"><label>How many</label>' +
        '<input type="number" id="lp-limit" value="500" min="1" max="100000"></div></div>' +
        '<div class="small">Email status: ' + statusBoxes('pl', ['valid', 'good']) +
        ' <label class="check"><input type="checkbox" data-pl="unchecked"> unchecked</label></div>' +
        '<div class="toolbar mt" style="margin-bottom:0">' +
        '<button class="btn" id="lp-preview">Preview</button>' +
        '<button class="btn primary" id="lp-pull">Pull into Leads</button></div>' +
        '<div id="lp-out" class="mt"></div></div>',
      footer: '<button class="btn" data-close>Close</button>',
      onMount: function (r) {
        $('#li-start', r).onclick = function () {
          var params = { countries: $('#li-countries', r).value || 'all',
            statuses: picked(r, 'dl').join(','),
            no_status: $('#li-unchecked', r).checked ? 'keep' : 'skip',
            dest: ($('#li-path', r).value || '').trim() };
          if (!params.statuses && params.no_status === 'skip') {
            toast('Pick at least one status to keep.', 'err'); return;
          }
          call('/api/jobs/run', { key: 'linkedin_download', async: true, params: params })
            .then(function (res) {
              if (!res.ok) toast(res.error, 'err'); else toast('Download started');
              paint();
            });
        };
        $('#li-browse', r).onclick = function () {
          var b = this; b.disabled = true; b.textContent = 'Choosing...';
          call('/api/linkedin/folder', {}).then(function (res) {
            b.disabled = false; b.textContent = 'Browse...';
            if (!res.ok) {
              if (!res.cancelled) toast(res.error || 'Could not open the folder dialog', 'err');
              return;
            }
            var inp = $('#li-path', r);
            if (inp) inp.value = res.folder || '';
            if (res.can_move) offerMove(res.path, res.before_folder, r);
            paint();
          });
        };
        var pathInput = $('#li-path', r);
        if (pathInput) pathInput.onchange = function () {
          var value = (pathInput.value || '').trim();
          if (!value) return;
          call('/api/linkedin/path', { path: value }).then(function (res) {
            if (!res.ok) { toast(res.error || 'That folder cannot be used', 'err'); return; }
            pathInput.value = res.folder || value;
            paint();
          });
        };
        function pullParams() {
          return { countries: $('#lp-countries', r).value, titles: $('#lp-titles', r).value,
            industries: $('#lp-industries', r).value, statuses: picked(r, 'pl').join(','),
            limit: Number($('#lp-limit', r).value) || 500 };
        }
        $('#lp-preview', r).onclick = function () {
          var p = pullParams();
          var qs = Object.keys(p).map(function (k) {
            return k + '=' + encodeURIComponent(k === 'limit' ? 25 : p[k]);
          }).join('&');
          $('#lp-out', r).innerHTML = '<div class="small dim">Searching...</div>';
          call('/api/linkedin/search?' + qs).then(function (res) {
            if (!res.ok) { $('#lp-out', r).innerHTML = '<div class="callout small">' + h(res.error) + '</div>'; return; }
            $('#lp-out', r).innerHTML = res.rows.length ? '<table class="table small"><thead><tr>' +
              '<th>Name</th><th>Title</th><th>Company</th><th>Country</th><th>Email</th><th>Status</th>' +
              '</tr></thead><tbody>' + res.rows.map(function (x) {
                return '<tr><td>' + h(x.first_name + ' ' + x.last_name) + '</td><td>' + h(x.title) +
                  '</td><td>' + h(x.company || '') + '</td><td>' + h(x.country) + '</td><td class="mono">' +
                  h(x.email) + '</td><td>' + h(x.status) + '</td></tr>';
              }).join('') + '</tbody></table><div class="small dim">First 25 matches not yet in Leads.</div>'
              : '<div class="callout small">Nothing matches (or it is all pulled already).</div>';
          });
        };
        $('#lp-pull', r).onclick = function () {
          var b = this; b.disabled = true;
          call('/api/jobs/run', { key: 'linkedin_to_leads', params: pullParams() }).then(function (res) {
            b.disabled = false;
            var s = res.summary || res;
            if (res.ok === false) { toast(res.error || 'Pull failed', 'err'); return; }
            toast(num(s.created || 0) + ' new leads added');
            $('#lp-out', r).innerHTML = '<div class="callout small">' + num(s.matched || 0) +
              ' matched - ' + num(s.created || 0) + ' added to Leads - ' + num(s.skipped || 0) +
              ' were already there</div>';
          });
        };
        paint();
        timer = setInterval(function () {
          if (!document.body.contains(r.querySelector('#li-status'))) { clearInterval(timer); return; }
          paint();
        }, 4000);
      }
    });
    function offerMove(path, beforeFolder, host) {
      var box = $('#li-move-box', host || root);
      if (!box) return;
      if (!path) { box.innerHTML = ''; box.removeAttribute('data-for'); return; }
      if (box.getAttribute('data-for') === path) return;
      box.setAttribute('data-for', path);
      box.innerHTML = '<div class="callout small mt">The linkedin.db already downloaded is ' +
        'still in <span class="mono">' + h(beforeFolder || '') + '</span>. ' +
        '<button class="btn sm" id="li-move">Move it to the new folder</button></div>';
      var mv = $('#li-move', host || root);
      if (!mv) return;
      mv.onclick = function () {
        mv.disabled = true;
        call('/api/linkedin/move', { to: path }).then(function (m) {
          if (!m.ok) { mv.disabled = false; toast(m.error || 'Could not move it', 'err'); return; }
          box.innerHTML = '<div class="callout small mt">Moved to <span class="mono">' +
            h(m.path) + '</span></div>';
          box.removeAttribute('data-for');
          toast(m.moved ? 'Database moved' : (m.note || 'Nothing to move'));
          paint();
        });
      };
    }
    function paint() {
      call('/api/linkedin/status').then(function (st) {
        var box = root.querySelector('#li-status');
        if (!box) return;
        if (!st.ok) { box.innerHTML = h(st.error || 'No status'); return; }
        var pct = st.files_total ? Math.round(st.files_done * 100 / st.files_total) : 0;
        var counted = st.counted;
        box.innerHTML = '<div class="row" style="gap:18px;flex-wrap:wrap">' +
          '<span><strong>' + num(st.contacts || 0) + '</strong> contacts kept</span>' +
          '<span><strong>' + num(st.files_done || 0) + '</strong> of ' + num(st.files_total) +
          ' files read (' + pct + '%)</span>' +
          '<span>linkedin.db <strong>' + st.db_gb + ' GB</strong></span>' +
          '<span>free disk <strong>' + st.free_gb + ' GB</strong></span></div>' +
          (counted ? '<div class="small dim">Last full count: ' + num(counted.contacts) + ' unique contacts at ' +
            num(counted.companies) + ' companies - ' + Object.keys(counted.by_status || {}).map(function (k) {
              return h(k) + ' ' + num(counted.by_status[k]);
            }).join(' - ') + '</div>' : '');
        var inp = root.querySelector('#li-path');
        if (inp && document.activeElement !== inp) inp.value = st.folder || '';
        var note = root.querySelector('#li-path-note');
        if (note && document.activeElement !== inp) {
          note.innerHTML = st.exists
            ? 'linkedin.db <span class="mono">' + h(st.path) + '</span> - ' +
              num(st.contacts || 0) + ' contacts kept there.'
            : 'No linkedin.db in that folder yet - the download starts from the first file.';
        }
        var moveBox = root.querySelector('#li-move-box');
        if (moveBox) {
          if (st.can_move && st.prev_path) offerMove(st.path, st.prev_folder || '');
          else if (moveBox.getAttribute('data-for')) {
            moveBox.innerHTML = ''; moveBox.removeAttribute('data-for');
          }
        }
      });
      call('/api/jobs/live').then(function (res) {
        var live = root.querySelector('#li-live');
        if (!live) return;
        var j = (res.running || []).filter(function (x) { return x.key === 'linkedin_download'; })[0];
        var start = root.querySelector('#li-start');
        if (start) start.disabled = !!j;
        live.innerHTML = j ? runningBar(j) + '<pre class="imp-log" style="max-height:140px;margin-top:6px">' +
          h((j.lines || []).slice(-8).join('\n')) + '</pre>' : '';
        wireCancel(live);
      });
    }
  }
  
  // ---- sequence editor
  function sequenceEditor(id) {
    var seq = id ? (state.data.sequences.filter(function (s) { return s.id === id; })[0]) : null;
    var steps = seq ? seq.steps.map(function (s) {
      return { delay_days: s.delay_days, subject: s.subject, body: s.body };
    }) : [{ delay_days: 0, subject: '', body: '' }];

    function stepsHtml() {
      return steps.map(function (st, i) {
        return '<div class="step-card" data-step="' + i + '"><div class="step-head">' +
          '<span class="step-no">' + (i + 1) + '</span>' +
          '<div class="step-delay">' + (i === 0 ? 'sends right away' : 'wait') + '</div>' +
          (i > 0 ? '<input type="number" min="0" max="90" style="width:70px" data-delay="' + i + '" value="' + st.delay_days + '">' : '') +
          (i > 0 ? '<span class="step-delay">days after the previous one</span>' : '') +
          '<div class="step-actions"><button class="btn sm ghost" data-add-step="' + i + '">+ step below</button>' +
          (steps.length > 1 ? '<button class="btn sm danger" data-del-step="' + i + '">Remove</button>' : '') +
          '</div></div>' +
          '<div class="field"><input type="text" data-subject="' + i + '" placeholder="Subject" value="' + h(st.subject) + '"></div>' +
          '<div class="field" style="margin:0"><textarea data-body="' + i + '" rows="6" placeholder="Body">' + h(st.body) + '</textarea>' +
          '<div class="merge-chips">' + ['first_name|there', 'company', 'title', 'city', 'sender_name']
            .map(function (m) {
              return '<span class="chip" data-chip="' + i + '">{{' + m + '}}</span>';
            }).join('') + '</div></div></div>';
      }).join('');
    }

    openModal({
      wide: true,
      title: seq ? 'Edit sequence' : 'New sequence',
      subtitle: 'Each step sends after the delay you set. Replies stop the sequence automatically.',
      body: '<div class="row"><div class="field"><label>Sequence name</label>' +
        '<input type="text" id="sq-name" value="' + h(seq ? seq.name : '') + '" placeholder="Cold outreach - 3 touches"></div>' +
        '<div class="field"><label>Description</label>' +
        '<input type="text" id="sq-desc" value="' + h(seq ? seq.description : '') + '" placeholder="Optional"></div></div>' +
        '<div id="sq-steps" class="steps">' + stepsHtml() + '</div>' +
        '<div class="toolbar mt"><button class="btn sm" id="sq-add">+ Add step</button></div>',
      footer: '<button class="btn" data-close>Cancel</button>' +
        '<button class="btn primary" id="sq-save">Save sequence</button>',
      onMount: function (root) {
        var box = $('#sq-steps', root);
        function syncFromDom() {
          $$('[data-subject]', box).forEach(function (el) {
            steps[Number(el.dataset.subject)].subject = el.value;
          });
          $$('[data-body]', box).forEach(function (el) {
            steps[Number(el.dataset.body)].body = el.value;
          });
          $$('[data-delay]', box).forEach(function (el) {
            steps[Number(el.dataset.delay)].delay_days = Math.max(0, Number(el.value) || 0);
          });
        }
        function repaint() { box.innerHTML = stepsHtml(); }
        box.addEventListener('click', function (e) {
          var t = e.target;
          if (t.dataset.addStep !== undefined) {
            syncFromDom();
            var at = Number(t.dataset.addStep);
            steps.splice(at + 1, 0, { delay_days: 3, subject: '', body: '' });
            repaint();
          } else if (t.dataset.delStep !== undefined) {
            syncFromDom();
            steps.splice(Number(t.dataset.delStep), 1);
            repaint();
          } else if (t.dataset.chip !== undefined) {
            var i = Number(t.dataset.chip);
            var ta = box.querySelector('[data-body="' + i + '"]');
            var chip = t.textContent;
            var pos = ta.selectionStart || 0;
            ta.value = ta.value.slice(0, pos) + chip + ta.value.slice(ta.selectionEnd || pos);
            steps[i].body = ta.value;
            ta.focus();
          }
        });
        $('#sq-add', root).onclick = function () {
          syncFromDom();
          var last = steps[steps.length - 1];
          steps.push({ delay_days: Math.max(3, (last.delay_days || 0) + 3), subject: '', body: '' });
          repaint();
        };
        $('#sq-save', root).onclick = function () {
          syncFromDom();
          var body = {
            id: seq ? seq.id : null,
            name: $('#sq-name', root).value.trim(),
            description: $('#sq-desc', root).value.trim(),
            steps: steps.filter(function (s) { return (s.subject || '').trim() || (s.body || '').trim(); })
          };
          if (!body.name) return toast('Give the sequence a name', 'err');
          if (!body.steps.length) return toast('Add at least one step with a subject or body', 'err');
          call('/api/sequence/save', body).then(function (r) {
            if (!r.ok) return toast(r.error, 'err');
            toast('Sequence saved'); closeModal(); refresh();
          });
        };
      }
    });
  }

  // ---- enroll
  function enrollModal(sequenceId, preselected) {
    var d = state.data;
    if (!d.sequences.length) return toast('Create a sequence first', 'err');
    var seqs = d.sequences;
    var boxes = d.mailboxes.filter(function (b) { return b.active; });
    var selected = preselected || [];
    var newCount = d.stats.leads_new;
    openModal({
      title: 'Enroll leads',
      body: '<div class="field"><label>Sequence</label><select id="en-seq">' +
        seqs.map(function (s) {
          return '<option value="' + s.id + '"' + (sequenceId === s.id ? ' selected' : '') + '>' +
            h(s.name) + ' (' + s.steps.length + ' steps)</option>';
        }).join('') + '</select></div>' +
        '<div class="field"><label>Who</label>' +
        (selected.length ? '<label class="check"><input type="radio" name="who" value="sel" checked> ' +
          selected.length + ' selected lead(s)</label>' : '') +
        '<label class="check"><input type="radio" name="who" value="new"' + (selected.length ? '' : ' checked') + '> ' +
        'All ' + newCount + ' leads with status "new"</label></div>' +
        '<div class="field"><label>Send from</label><select id="en-box">' +
        (boxes.length ? boxes.map(function (b) {
          return '<option value="' + b.id + '">' + h(b.name) + ' — ' + b.sent_today + '/' + b.daily_limit + ' today</option>';
        }).join('') : '<option value="0">No mailbox configured yet</option>') + '</select>' +
        '<div class="hint">Only one mailbox sends per enrollment. Add more later for rotation.</div></div>' +
        (boxes.length ? '' : '<div class="callout"><strong>No mailbox yet.</strong> You can enroll leads now, but ' +
          'nothing sends until you add SMTP details in Mailboxes.</div>'),
      footer: '<button class="btn" data-close>Cancel</button>' +
        '<button class="btn primary" id="en-go">Enroll</button>',
      onMount: function (root) {
        $('#en-go', root).onclick = function () {
          var who = (root.querySelector('input[name=who]:checked') || {}).value || 'new';
          var body = {
            sequence_id: Number($('#en-seq', root).value),
            mailbox_id: Number($('#en-box', root).value || 0)
          };
          if (who === 'sel') body.leads = selected;
          else body.filter = 'new';
          call('/api/enroll', body).then(function (r) {
            if (!r.ok) return toast(r.error, 'err');
            toast('Added ' + r.added + ' lead(s), skipped ' + r.skipped);
            closeModal(); refresh();
          });
        };
      }
    });
  }

  // ---- mailbox form
  function mailboxForm(id) {
    var b = id ? state.data.mailboxes.filter(function (x) { return x.id === id; })[0] || {} : {};
    openModal({
      wide: true,
      title: id ? 'Edit mailbox' : 'Add a mailbox',
      subtitle: 'Use an app password, not your normal login.',
      body: '<div class="row"><div class="field"><label>Name</label>' +
        '<input type="text" id="mb-name" value="' + h(b.name || '') + '" placeholder="Sales inbox"></div>' +
        '<div class="field"><label>From email</label>' +
        '<input type="email" id="mb-email" value="' + h(b.from_email || '') + '" placeholder="you@company.com"></div></div>' +
        '<div class="row"><div class="field"><label>From name</label>' +
        '<input type="text" id="mb-fromname" value="' + h(b.from_name || '') + '" placeholder="Your name"></div>' +
        '<div class="field"><label>Reply-to (optional)</label>' +
        '<input type="text" id="mb-replyto" value="' + h(b.reply_to || '') + '"></div></div>' +
        '<h3 style="margin:6px 0 10px">SMTP - sending</h3>' +
        '<div class="row"><div class="field"><label>Host</label>' +
        '<input type="text" id="mb-smtp" value="' + h(b.smtp_host || '') + '" placeholder="smtp.gmail.com"></div>' +
        '<div class="field" style="max-width:110px"><label>Port</label>' +
        '<input type="number" id="mb-smtpport" value="' + h(b.smtp_port || 587) + '"></div>' +
        '<div class="field" style="max-width:150px"><label>Security</label><select id="mb-smtpsec">' +
        ['starttls', 'ssl', 'none'].map(function (s) {
          return '<option value="' + s + '"' + (b.smtp_security === s ? ' selected' : '') + '>' + s + '</option>';
        }).join('') + '</select></div></div>' +
        '<div class="row"><div class="field"><label>Username</label>' +
        '<input type="text" id="mb-smtpuser" value="' + h(b.smtp_user || '') + '"></div>' +
        '<div class="field"><label>Password ' + (b.has_smtp_pass ? '<span class="badge green">saved</span>' : '') + '</label>' +
        '<input type="password" id="mb-smtppass" placeholder="' + (b.has_smtp_pass ? 'leave blank to keep' : 'app password') + '"></div></div>' +
        '<h3 style="margin:6px 0 10px">IMAP - reading replies</h3>' +
        '<div class="row"><div class="field"><label>Host</label>' +
        '<input type="text" id="mb-imap" value="' + h(b.imap_host || '') + '" placeholder="imap.gmail.com"></div>' +
        '<div class="field" style="max-width:110px"><label>Port</label>' +
        '<input type="number" id="mb-imapport" value="' + h(b.imap_port || 993) + '"></div></div>' +
        '<div class="row"><div class="field"><label>Username</label>' +
        '<input type="text" id="mb-imapuser" value="' + h(b.imap_user || '') + '"></div>' +
        '<div class="field"><label>Password ' + (b.has_imap_pass ? '<span class="badge green">saved</span>' : '') + '</label>' +
        '<input type="password" id="mb-imappass" placeholder="' + (b.has_imap_pass ? 'leave blank to keep' : 'app password') + '"></div></div>' +
        '<div class="row"><div class="field"><label>Daily send limit</label>' +
        '<input type="number" id="mb-limit" min="1" max="500" value="' + h(b.daily_limit || 30) + '">' +
        '<div class="hint">Start low. Raise it over a few weeks.</div></div>' +
        '<div class="field"><label>Signature</label>' +
        '<textarea id="mb-sig" rows="3" placeholder="Appended to every email">' + h(b.signature || '') + '</textarea></div></div>',
      footer: '<button class="btn" data-close>Cancel</button>' +
        '<button class="btn" id="mb-test">Test connection</button>' +
        '<button class="btn primary" id="mb-save">Save mailbox</button>',
      onMount: function (root) {
        function payload() {
          return {
            id: b.id || null, name: $('#mb-name', root).value, from_email: $('#mb-email', root).value,
            from_name: $('#mb-fromname', root).value, reply_to: $('#mb-replyto', root).value,
            smtp_host: $('#mb-smtp', root).value, smtp_port: Number($('#mb-smtpport', root).value || 587),
            smtp_security: $('#mb-smtpsec', root).value, smtp_user: $('#mb-smtpuser', root).value,
            smtp_pass: $('#mb-smtppass', root).value, imap_host: $('#mb-imap', root).value,
            imap_port: Number($('#mb-imapport', root).value || 993), imap_user: $('#mb-imapuser', root).value,
            imap_pass: $('#mb-imappass', root).value, daily_limit: Number($('#mb-limit', root).value || 30),
            signature: $('#mb-sig', root).value, active: true
          };
        }
        $('#mb-save', root).onclick = function () {
          call('/api/mailbox/save', payload()).then(function (r) {
            if (!r.ok) return toast(r.error, 'err');
            toast('Mailbox saved'); closeModal(); refresh();
          });
        };
        $('#mb-test', root).onclick = function () {
          var btn = this;
          call('/api/mailbox/save', payload()).then(function (r) {
            if (!r.ok) return toast(r.error, 'err');
            btn.disabled = true; btn.textContent = 'Testing...';
            call('/api/mailbox/test', { id: r.id }).then(function (t) {
              btn.disabled = false; btn.textContent = 'Test connection';
              if (t.ok) toast('SMTP ok' + (t.imap === 'ok' ? ', IMAP ok' : '') + '. You are ready to send.');
              else toast((t.smtp_detail || 'SMTP failed') + (t.imap === 'failed' ? ' | IMAP: ' + t.imap_detail : ''), 'err');
              refresh();
            });
          });
        };
      }
    });
  }

  function sendTest(boxId) {
    openModal({
      title: 'Send a test email',
      body: '<div class="field"><label>Send to</label>' +
        '<input type="email" id="ts-to" placeholder="you@company.com"></div>' +
        '<div class="small dim">This sends one real email through the mailbox, so you can confirm it lands ' +
        'in the inbox and not in spam.</div>',
      footer: '<button class="btn" data-close>Cancel</button><button class="btn primary" id="ts-go">Send test</button>',
      onMount: function (root) {
        $('#ts-go', root).onclick = function () {
          var btn = this;
          btn.disabled = true; btn.textContent = 'Sending...';
          call('/api/send/test', { mailbox_id: boxId, to: $('#ts-to', root).value }).then(function (r) {
            btn.disabled = false; btn.textContent = 'Send test';
            if (r.ok) { toast('Test email sent to ' + r.to); closeModal(); }
            else toast(r.error || 'Failed', 'err');
          });
        };
      }
    });
  }

﻿  // ------------------------------------------------------------------ social
  // One workspace, five panes: the composer, the Metricool inbox, the planner, the ad
  // panels and the reporting cards. Everything that needs an account is read through
  // Metricool's MCP server; everything that does not (the renderer) works on its own.
  var SOCIAL = {
    timer: null, task: null, tab: 'create', rendered: false, workspace: null,
    workspaceTried: false, inbox: null, plan: null, ads: null, reports: null,
    demo: false, thread: null, month: 0, form: null, duration: null,
    notes: {}, assign: {}, captionTouched: false
  };

  var SV_TABS = [
    { key: 'create', label: 'Create' },
    { key: 'inbox', label: 'Inbox' },
    { key: 'planner', label: 'Planner' },
    { key: 'ads', label: 'Ads' },
    { key: 'reports', label: 'Reporting' }
  ];

  var SV_NETWORKS = ['instagram', 'facebook', 'tiktok', 'youtube', 'linkedin', 'x'];
  var SV_SECTION_SLOT = { inbox: 'inbox', planner: 'plan', ads: 'ads', reports: 'reports' };

  function loadSocial(rerender) {
    return call('/api/social/state').then(function (r) {
      if (!r.ok) { toast(r.error || 'Could not load the Social tab', 'err'); return; }
      state.social = r;
      if (rerender !== false) { SOCIAL.rendered = false; render(); }
    });
  }

  // ------------------------------------------------------------------ small helpers
  function svVal(id) { var el = $('#' + id); return el ? el.value : ''; }
  function svChecked(id) { var el = $('#' + id); return !!(el && el.checked); }
  function svSet(id, value) { var el = $('#' + id); if (el) el.value = value; }

  function svKind(name) {
    var lower = String(name || '').toLowerCase();
    if (/\.(mp3|wav|m4a|aac|flac|ogg|opus|wma)$/.test(lower)) return 'audio';
    if (/\.(jpg|jpeg|png|webp|bmp)$/.test(lower)) return 'image';
    if (/\.(mp4|mov|webm|mkv)$/.test(lower)) return 'video';
    return '';
  }

  function svFileOptions(items, placeholder, emptyText, selected) {
    var body = items.length ? items.map(function (f) {
      return '<option value="' + h(f.name) + '"' + (f.name === selected ? ' selected' : '') + '>' +
        h(f.name) + '  (' + f.mb + ' MB)</option>';
    }).join('') : '';
    return '<option value="">' + h(items.length ? placeholder : (emptyText || placeholder)) + '</option>' + body;
  }

  function svMediaOptions(v, selected) {
    var html = '<option value="">- none -</option>';
    if (v.images.length) {
      html += '<optgroup label="Pictures">' + v.images.map(function (f) {
        return '<option value="' + h(f.name) + '"' + (f.name === selected ? ' selected' : '') + '>' +
          h(f.name) + '  (' + f.mb + ' MB)</option>';
      }).join('') + '</optgroup>';
    }
    if (v.videos.length) {
      html += '<optgroup label="Videos">' + v.videos.map(function (f) {
        return '<option value="' + h(f.name) + '"' + (f.name === selected ? ' selected' : '') + '>' +
          h(f.name) + '  (' + f.mb + ' MB)</option>';
      }).join('') + '</optgroup>';
    }
    return html;
  }

  function svDraft(key, fallback) {
    if (!SOCIAL.form || SOCIAL.form[key] === undefined) return fallback;
    return SOCIAL.form[key];
  }

  function svCaptureForm() {
    if (!$('#sv-title')) return;
    SOCIAL.form = {
      title: svVal('sv-title'), description: svVal('sv-desc'), caption: svVal('sv-caption'),
      when: svVal('sv-when'), audio: svVal('sv-audio'), media: svVal('sv-media'),
      format: svVal('sv-format'), size: svVal('sv-size'),
      networks: $$('[data-sv-net]').filter(function (cb) { return cb.checked; })
        .map(function (cb) { return cb.value; })
    };
  }

  function svParse(text) {
    try { return JSON.parse(text); } catch (e) { return null; }
  }

  // The MCP answer is whatever the tool felt like sending: text, a JSON object, or a
  // list buried somewhere in it. Find the first non-empty array of objects.
  function svFirstList(value, depth) {
    if (depth > 4 || value === null || value === undefined) return null;
    if (Array.isArray(value)) {
      if (value.length && typeof value[0] === 'object' && value[0] !== null) return value;
      for (var i = 0; i < value.length; i += 1) {
        var inner = svFirstList(value[i], depth + 1);
        if (inner) return inner;
      }
      return null;
    }
    if (typeof value !== 'object') return null;
    var keys = Object.keys(value);
    for (var k = 0; k < keys.length; k += 1) {
      var found = svFirstList(value[keys[k]], depth + 1);
      if (found) return found;
    }
    return null;
  }

  function svField(row, keys, fallback) {
    for (var i = 0; i < keys.length; i += 1) {
      var value = row[keys[i]];
      if (value !== undefined && value !== null && value !== '') return value;
    }
    return fallback;
  }

  function svInitials(name) {
    var parts = String(name || '?').trim().split(/\s+/).slice(0, 2);
    return parts.map(function (p) { return p.charAt(0).toUpperCase(); }).join('') || '?';
  }

  function svAgo(minutes) {
    if (minutes === null || minutes === undefined || isNaN(minutes)) return '';
    var m = Math.max(0, Math.round(Number(minutes)));
    if (m < 1) return 'now';
    if (m < 60) return m + 'm';
    if (m < 1440) return Math.round(m / 60) + 'h';
    return Math.round(m / 1440) + 'd';
  }

  function svNetwork(name) {
    var key = String(name || '').toLowerCase();
    return '<span class="sv-net">' + h(key || 'network') + '</span>';
  }

  // Every link that leaves for Metricool goes through the affiliate link, and every one of
  // them is marked rel="sponsored". The disclosure sits right under the connection bar.
  function svMetricoolUrl() {
    var m = (state.social && state.social.metricool) || {};
    return m.signup_url || m.app_url || 'https://app.metricool.com';
  }

  function svLegal() {
    return (state.data && state.data.legal) || {};
  }

  // ------------------------------------------------------------------ sample data
  // Only shown when the operator asks for it, always labelled. It exists so the layout
  // can be read without a connected account, not to look like real numbers.
  function svSampleInbox() {
    return {
      metrics: { first: 42, open: 12, satisfaction: 96, volume: 128 },
      conversations: [
        { id: 'c1', name: 'Petra Kováčová', network: 'instagram', channel: 'DM',
          snippet: 'Hi! How much is the Pro plan for two brands?', unread: 2, minutes: 6,
          mine: true, messages: [
            { from: 'them', text: 'Hi! We run two small brands and post every day.', at: '09:12' },
            { from: 'them', text: 'How much is the Pro plan for two brands?', at: '09:13' },
            { from: 'me', text: 'Hi Petra - the Pro plan covers two brands and unlimited scheduling.', at: '09:31' }
          ] },
        { id: 'c2', name: 'Marek z Trnavy', network: 'facebook', channel: 'Comment',
          snippet: 'Does this work with a Slovak interface?', unread: 1, minutes: 34,
          mine: false, messages: [
            { from: 'them', text: 'Does this work with a Slovak interface?', at: '08:40' }
          ] },
        { id: 'c3', name: '@lucia.builds', network: 'x', channel: 'Mention',
          snippet: 'Great thread on carousels, saved it.', unread: 0, minutes: 128,
          mine: false, messages: [
            { from: 'them', text: 'Great thread on carousels, saved it.', at: '06:55' }
          ] },
        { id: 'c4', name: 'Dana Horváth', network: 'linkedin', channel: 'DM',
          snippet: 'Can we book a walkthrough next week?', unread: 1, minutes: 210,
          mine: true, messages: [
            { from: 'them', text: 'Can we book a walkthrough next week?', at: '05:10' }
          ] }
      ]
    };
  }

  function svSamplePlan() {
    var base = new Date();
    base.setDate(1);
    var day = function (n) {
      return svDayKey(new Date(base.getFullYear(), base.getMonth(), n));
    };
    return {
      posts: [
        { date: day(3), time: '09:00', text: 'Behind the scenes', networks: ['instagram', 'tiktok'] },
        { date: day(4), time: '18:30', text: 'Carousel: 5 hooks', networks: ['instagram'] },
        { date: day(9), time: '12:00', text: 'Client result', networks: ['linkedin', 'facebook'] },
        { date: day(11), time: '08:15', text: 'Short: one tip', networks: ['tiktok', 'youtube'] },
        { date: day(17), time: '17:00', text: 'Poll: what next?', networks: ['x', 'facebook'] },
        { date: day(19), time: '10:00', text: 'Newsletter teaser', networks: ['linkedin'] },
        { date: day(24), time: '19:45', text: 'Reel: before / after', networks: ['instagram', 'tiktok'] }
      ],
      best: [
        [0, 0, 1, 2, 3, 1], [0, 1, 2, 3, 2, 1], [1, 1, 2, 2, 1, 0],
        [0, 1, 2, 3, 3, 2], [1, 2, 3, 3, 2, 1], [0, 0, 1, 1, 1, 0], [1, 2, 2, 1, 1, 0]
      ]
    };
  }

  function svSampleAds() {
    return {
      platforms: { meta: true, google: true, tiktok: false },
      campaigns: [
        { name: 'Spring retargeting', platform: 'Meta', spend: 1240, results: 86, cpa: 14.4, status: 'active' },
        { name: 'Brand search', platform: 'Google', spend: 860, results: 41, cpa: 21.0, status: 'active' },
        { name: 'Lookalike 1%', platform: 'Meta', spend: 640, results: 19, cpa: 33.7, status: 'learning' },
        { name: 'Broad match test', platform: 'Google', spend: 310, results: 7, cpa: 44.3, status: 'paused' }
      ]
    };
  }

  // ------------------------------------------------------------------ answer → rows
  function svConversationsOf(answer) {
    var list = svFirstList(answer && (answer.result || answer.data || answer), 0);
    if (!list) return null;
    return list.slice(0, 40).map(function (row, index) {
      var snippet = String(svField(row, ['text', 'message', 'snippet', 'lastMessage', 'content', 'body'], ''));
      return {
        id: String(svField(row, ['id', 'conversationId', 'conversation_id', 'threadId', 'thread_id'], 'c' + index)),
        name: String(svField(row, ['name', 'author', 'user', 'username', 'from', 'sender'], 'Conversation ' + (index + 1))),
        network: String(svField(row, ['network', 'platform', 'channel', 'source'], '')),
        channel: String(svField(row, ['channel', 'type', 'kind'], 'Message')),
        snippet: snippet,
        unread: Number(svField(row, ['unread', 'unreadCount', 'unread_count', 'pending'], 0)) || 0,
        minutes: Number(svField(row, ['waitingMinutes', 'minutes', 'ageMinutes', 'age'], 0)) || 0,
        messages: []
      };
    });
  }

  function svPostsOf(answer) {
    var list = svFirstList(answer && (answer.result || answer.data || answer), 0);
    if (!list) return null;
    return list.slice(0, 120).map(function (row, index) {
      var when = String(svField(row, ['date', 'when', 'scheduledAt', 'scheduled_at', 'publishedAt', 'time'], ''));
      return {
        id: 'p' + index,
        date: when.slice(0, 10),
        time: when.length > 10 ? when.slice(11, 16) : '',
        text: String(svField(row, ['text', 'caption', 'content', 'title', 'message'], 'Post ' + (index + 1))),
        networks: [].concat(svField(row, ['networks', 'network', 'platform', 'platforms'], []) || []).map(String),
        status: String(svField(row, ['status', 'state'], 'scheduled'))
      };
    }).filter(function (post) { return /^\d{4}-\d{2}-\d{2}$/.test(post.date); });
  }

  function svCampaignsOf(answer) {
    var list = svFirstList(answer && (answer.result || answer.data || answer), 0);
    if (!list) return null;
    return list.slice(0, 40).map(function (row, index) {
      return {
        name: String(svField(row, ['name', 'campaign', 'campaignName', 'title'], 'Campaign ' + (index + 1))),
        platform: String(svField(row, ['platform', 'network', 'source', 'publisher'], '')),
        spend: Number(svField(row, ['spend', 'cost', 'amount', 'budget'], 0)) || 0,
        results: Number(svField(row, ['results', 'conversions', 'leads', 'clicks'], 0)) || 0,
        cpa: Number(svField(row, ['cpa', 'costPerResult', 'cost_per_lead'], 0)) || 0,
        status: String(svField(row, ['status', 'state'], ''))
      };
    });
  }

  // ------------------------------------------------------------------ shell
  function viewSocial() {
    var s = state.social;
    var m = s.metricool;
    var v = s.video;
    var html = pageHead('Social',
      'Make the video, then plan, publish and measure it with Metricool.',
      '<button class="btn" data-act="social-refresh">Refresh</button>' +
      (SOCIAL.tab === 'create'
        ? '<button class="btn primary" data-act="social-make">Make the video</button>' : ''));

    html += svMetricoolBar(m);
    if (SOCIAL.demo) {
      html += '<div class="callout"><strong>Sample data.</strong> These rows are made up so the ' +
        'layout can be read without an account. Nothing here comes from Metricool.</div>';
    }
    html += svTabBar();
    if (SOCIAL.tab === 'inbox') html += svBodyInbox();
    else if (SOCIAL.tab === 'planner') html += svBodyPlanner();
    else if (SOCIAL.tab === 'ads') html += svBodyAds();
    else if (SOCIAL.tab === 'reports') html += svBodyReports();
    else html += svBodyCreate(v);
    return html;
  }

  function svMetricoolBar(m) {
    var connected = m.connected;
    var coverage = '';
    if (SOCIAL.workspace) {
      var keys = Object.keys(SOCIAL.workspace.capabilities || {}).filter(function (key) {
        return SOCIAL.workspace.capabilities[key];
      });
      coverage = SOCIAL.workspace.count + ' tools · ' + (keys.length ? 'covers ' + keys.join(', ') : 'no matching section');
    }
    return '<div class="sv-mcbar' + (connected ? ' on' : '') + '">' +
      '<span class="dot ' + (connected ? 'on' : 'off') + '"></span>' +
      '<div class="grow"><strong>' + (connected ? 'Metricool connected' : 'Metricool not connected') + '</strong>' +
      '<div class="small dim">' + (connected
        ? h(coverage || m.note)
        : 'Connect once: the inbox, the planner, the ad panels and the reports all read from it.') +
      '</div></div>' +
      '<div class="sv-mcbar-actions">' +
      (connected
        ? '<button class="btn sm" data-act="mc-tools">Load tools</button>' +
          '<button class="btn sm danger" data-act="mc-off">Disconnect</button>'
        : '<a class="btn sm primary" href="' + h(svMetricoolUrl()) +
          '" target="_blank" rel="noopener sponsored">Get Metricool</a>' +
          '<button class="btn sm" data-act="mc-on">I have an account - connect</button>') +
      '<button class="btn sm ghost" data-act="sv-demo">' +
      (SOCIAL.demo ? 'Hide sample data' : 'Show sample data') + '</button>' +
      '</div></div>' +
      '<div class="sv-disclosure">Metricool links here are affiliate links: if you open an account ' +
      'through one, this project may earn a commission at no extra cost to you. It is not ' +
      'affiliated with Metricool. <button class="linkish" data-act="sv-legal">Legal notice</button></div>';
  }

  function svTabBar() {
    return '<div class="sv-tabs">' + SV_TABS.map(function (tab) {
      var on = tab.key === SOCIAL.tab;
      return '<button class="sv-tab' + (on ? ' on' : '') + '" data-act="sv-tab" data-tab="' +
        tab.key + '">' + h(tab.label) + '</button>';
    }).join('') + '</div>';
  }

  function svIntro(title, sub, bullets) {
    return '<div class="card sv-intro"><h2>' + h(title) + '</h2>' +
      '<p class="small muted">' + h(sub) + '</p>' +
      (bullets && bullets.length ? '<div class="sv-features">' + bullets.map(function (b) {
        return '<div class="sv-feature"><strong>' + h(b[0]) + '</strong>' +
          '<div class="small dim">' + h(b[1]) + '</div></div>';
      }).join('') + '</div>' : '') +
      '</div>';
  }

  function svEmpty(title, text, action) {
    return '<div class="empty sv-empty"><div class="big">' + h(title) + '</div>' +
      '<p class="small">' + h(text) + '</p>' + (action || '') + '</div>';
  }

  function svAnswerBlock(slot, answer) {
    if (!answer) return '';
    var text = answer.text || '';
    return '<div class="mt"><div class="sv-answer-head"><span class="small dim">' +
      (answer.tool ? 'tool: <span class="mono">' + h(answer.tool) + '</span>' : 'answer') +
      '</span>' + (answer.arguments && Object.keys(answer.arguments).length
        ? '<span class="small dim mono">' + h(JSON.stringify(answer.arguments)) + '</span>' : '') +
      '</div><pre class="log">' + h(text || JSON.stringify(answer.result || answer, null, 1)) + '</pre></div>';
  }

  // ------------------------------------------------------------------ create
  function svDepsLine(deps) {
    if (deps && deps.ready) return '<span class="badge green">renderer ready</span>';
    var missing = [];
    if (!deps || !deps.ffmpeg) missing.push('ffmpeg');
    if (!deps || !deps.pillow) missing.push('Pillow');
    return '<span class="badge amber">needs ' + h(missing.join(' + ')) + '</span>';
  }

  function svBodyCreate(v) {
    var title = svDraft('title', '');
    var description = svDraft('description', '');
    var caption = svDraft('caption', '');
    var when = svDraft('when', '');
    var networks = svDraft('networks', []);
    var fmt = svDraft('format', '9:16');
    var size = svDraft('size', '1080p');
    var media = svDraft('media', '');
    var audio = svDraft('audio', '');

    var html = '<div class="grid cols-2">';

    // ---- the form
    html += '<div class="card"><div class="card-head"><h2>New video</h2><div class="spacer"></div>' +
      svDepsLine(v.deps) + '</div>' +
      '<div class="drop" id="sv-drop"><div class="big">Drop audio, a picture or a video</div>' +
      '<div class="small">or click to choose - copied into ' + h(v.dirs.inputs) + '</div>' +
      '<input type="file" id="sv-file" multiple class="hidden" ' +
      'accept="audio/*,image/*,video/*"></div>' +
      '<div class="field mt"><label>Title</label>' +
      '<input type="text" id="sv-title" maxlength="120" value="' + h(title) + '" ' +
      'placeholder="What the video is about"></div>' +
      '<div class="row"><div class="field"><label>Audio <span class="dim">(sets the length)</span></label>' +
      '<select id="sv-audio">' + svFileOptions(v.audio, '- none -', 'drop an audio file first', audio) +
      '</select></div>' +
      '<div class="field"><label>Picture or video</label>' +
      '<select id="sv-media">' + svMediaOptions(v, media) + '</select></div></div>' +
      '<div class="field"><label>Description <span class="dim">(drawn on a picture, used as the caption)</span></label>' +
      '<textarea id="sv-desc" rows="4" placeholder="The caption for the post">' + h(description) + '</textarea></div>' +
      '<div class="row"><div class="field"><label>Format</label><select id="sv-format">' +
      v.formats.map(function (f) {
        return '<option value="' + h(f.key) + '"' + (f.key === fmt ? ' selected' : '') + '>' +
          h(f.label) + '</option>';
      }).join('') + '</select></div>' +
      '<div class="field"><label>Size</label><select id="sv-size">' +
      v.sizes.map(function (s) {
        return '<option value="' + h(s.key) + '"' + (s.key === size ? ' selected' : '') + '>' +
          h(s.label) + '</option>';
      }).join('') + '</select></div></div>' +
      '<div class="sv-summary" id="sv-summary">MP4 - H.264 + AAC</div>' +
      '<div class="toolbar" style="margin-top:12px;margin-bottom:0">' +
      '<button class="btn primary" data-act="social-make">Make the video</button>' +
      '<button class="btn sm ghost hidden" id="sv-cancel" data-act="social-cancel">Cancel</button>' +
      '</div></div>';

    // ---- publish
    html += '<div class="card"><div class="card-head"><h2>Publish through Metricool</h2>' +
      '<div class="spacer"></div><span class="badge ' +
      (state.social.metricool.connected ? 'green' : 'grey') + '">' +
      (state.social.metricool.connected ? 'connected' : 'not connected') + '</span></div>' +
      '<div class="field"><label>Video</label><select id="sv-video">' +
      svFileOptions(v.outputs, '- newest -', 'nothing rendered yet') + '</select></div>' +
      '<div class="field"><label>Caption</label>' +
      '<textarea id="sv-caption" rows="3" placeholder="The text that goes with the post">' +
      h(caption) + '</textarea></div>' +
      '<div class="row"><div class="field"><label>When</label>' +
      '<input type="text" id="sv-when" value="' + h(when) + '" placeholder="2026-11-20 18:00"></div>' +
      '<div class="field"><label>Media URL</label>' +
      '<input type="text" id="sv-media-url" placeholder="https://.../video.mp4"></div></div>' +
      '<div class="field"><label>Networks</label><div class="sv-nets">' +
      SV_NETWORKS.map(function (name) {
        return '<label class="check"><input type="checkbox" data-sv-net value="' + name + '"' +
          (networks.indexOf(name) >= 0 ? ' checked' : '') + '>' + h(name) + '</label>';
      }).join('') + '</div></div>' +
      '<button class="btn primary" data-act="mc-schedule">Schedule in Metricool</button>' +
      '<div class="hint small dim" style="margin-top:8px">Metricool fetches the file itself, so it ' +
      'needs a public URL: the domain or tunnel already pointing at this app, or a file you ' +
      'uploaded in Metricool.</div>' +
      '<div id="sv-mc-post" class="mt"></div></div>';

    html += '</div>';  // end grid

    // ---- log + finished videos
    html += '<div class="grid cols-2 mt">';
    html += '<div class="card"><div class="card-head"><h2>Render</h2><div class="spacer"></div>' +
      '<span id="sv-task-badge" class="badge grey">idle</span></div>' +
      '<pre class="log" id="sv-log">Nothing rendered in this session.</pre></div>';
    html += '<div class="card"><div class="card-head"><h2>Finished videos</h2><div class="spacer"></div>' +
      '<span class="small dim sv-path" title="' + h(v.dirs.output) + '">' + h(v.dirs.output) + '</span></div>' +
      '<div id="sv-preview"></div><div id="sv-outputs">' + svOutputRows(v.outputs) + '</div></div>';
    html += '</div>';
    return html;
  }

  function svOutputRows(items) {
    if (!items.length) return '<div class="small dim">No videos yet.</div>';
    return items.map(function (f) {
      var url = '/api/social/file?kind=output&name=' + encodeURIComponent(f.name);
      return '<div class="file-row"><span class="grow">' + h(f.name) + '</span>' +
        '<span class="small dim nowrap">' + f.mb + ' MB</span>' +
        '<a class="btn sm" href="' + url + '" download>Download</a>' +
        '<button class="btn sm" data-sv-preview="' + h(f.name) + '">Preview</button>' +
        '<button class="btn sm ghost" data-sv-del="output" data-sv-name="' + h(f.name) + '" ' +
        'title="Remove">&times;</button></div>';
    }).join('');
  }

  function svSummary() {
    var box = $('#sv-summary');
    if (!box) return;
    var fmt = svVal('sv-format') || '16:9';
    var size = svVal('sv-size') || '1080p';
    var table = {
      '16:9': { '1080p': [1920, 1080], '720p': [1280, 720], '480p': [854, 480] },
      '9:16': { '1080p': [1080, 1920], '720p': [720, 1280], '480p': [480, 854] },
      '1:1': { '1080p': [1080, 1080], '720p': [720, 720], '480p': [480, 480] },
      '4:5': { '1080p': [1080, 1350], '720p': [720, 900], '480p': [480, 600] }
    };
    var dims = (table[fmt] || table['16:9'])[size] || [1920, 1080];
    var media = svKind(svVal('sv-media'));
    var what = media === 'video' ? 'source video scaled and cropped'
      : media === 'image' ? 'still cover held for the audio' : 'add a picture or a video';
    var length = SOCIAL.duration
      ? ' - audio ' + Math.floor(SOCIAL.duration / 60) + ':' +
        ('0' + Math.round(SOCIAL.duration % 60)).slice(-2) : '';
    box.innerHTML = '<span class="mono">' + dims[0] + ' x ' + dims[1] + '</span> - MP4, H.264 + AAC 30 fps - ' +
      '<span class="dim">' + h(what) + length + '</span>';
  }

  function svProbeAudio() {
    SOCIAL.duration = null;
    svSummary();
    var name = svVal('sv-audio');
    if (!name || svKind(name) !== 'audio') return;
    var probe = new Audio('/api/social/file?kind=input&name=' + encodeURIComponent(name));
    probe.addEventListener('loadedmetadata', function () {
      if (!isFinite(probe.duration)) return;
      SOCIAL.duration = probe.duration;
      svSummary();
    });
    probe.addEventListener('error', function () { });
    probe.load();
  }

  function svSpec() {
    return {
      title: svVal('sv-title'),
      description: svVal('sv-desc'),
      audio: svVal('sv-audio'),
      media: svVal('sv-media'),
      format: svVal('sv-format'),
      size: svVal('sv-size')
    };
  }

  // ------------------------------------------------------------------ inbox
  function svBodyInbox() {
    var answer = SOCIAL.demo ? null : SOCIAL.inbox;
    var sample = SOCIAL.demo ? svSampleInbox() : null;
    var conversations = sample ? sample.conversations
      : (answer ? (svConversationsOf(answer) || []) : []);
    var metrics = sample ? sample.metrics : null;
    if (!sample && conversations.length) {
      metrics = {
        first: Math.round(conversations.reduce(function (sum, c) { return sum + (c.minutes || 0); }, 0) /
          Math.max(1, conversations.length)),
        open: conversations.length,
        satisfaction: null,
        volume: conversations.length
      };
    }

    var html = svIntro('Manage all your conversations in one place',
      'Reply to messages from Instagram, Facebook, X and more without switching apps. ' +
      'Your team and your clients in a single inbox.',
      [['Reply from a unified inbox', 'Centralize direct messages, comments and mentions from all your networks in one place.'],
       ['Collaborate with your team in real time', 'Assign conversations, leave internal notes and respond faster with shared workflows.'],
       ['Measure your response time', 'Customer service metrics: average response time, volume and satisfaction.']]);

    if (metrics) {
      html += '<div class="grid cols-4 mt">' +
        kpi('Avg first response', metrics.first === null ? '-' : svAgo(metrics.first), 'first reply', 'green') +
        kpi('Open', num(metrics.open), 'waiting for an answer', 'amber') +
        kpi('Satisfaction', metrics.satisfaction === null ? '-' : metrics.satisfaction + '%', 'from replies', '') +
        kpi('Volume', num(metrics.volume), 'last 7 days', 'accent') + '</div>';
    }

    if (!conversations.length) {
      html += '<div class="card mt">' + svEmpty(
        state.social.metricool.connected ? 'No conversations came back' : 'No network connected yet',
        state.social.metricool.connected
          ? 'Metricool answered, but this account exposes no conversation list. The raw answer is below when there is one.'
          : 'Connect Metricool, or show the sample data to see how the inbox is laid out.',
        (state.social.metricool.connected
          ? '<button class="btn" data-act="sv-section" data-section="inbox">Ask Metricool again</button>'
          : '<button class="btn primary" data-act="mc-on">Connect Metricool</button> ' +
            '<button class="btn" data-act="sv-demo">Show sample data</button>')) +
        '</div>';
      if (answer) html += '<div class="card mt">' + svAnswerBlock('sv-inbox', answer) + '</div>';
      return html;
    }

    if (!SOCIAL.thread || !conversations.some(function (c) { return c.id === SOCIAL.thread; })) {
      SOCIAL.thread = conversations[0].id;
    }
    var current = conversations.filter(function (c) { return c.id === SOCIAL.thread; })[0] || conversations[0];

    html += '<div class="sv-inbox mt"><div class="card sv-list"><div class="toolbar">' +
      '<span class="grow"><strong>' + num(conversations.length) + '</strong> conversations</span>' +
      (state.social.metricool.connected && !SOCIAL.demo
        ? '<button class="btn sm" data-act="sv-section" data-section="inbox">Refresh</button>' : '') +
      '</div><div class="sv-convs">' + conversations.map(function (c) {
        return '<div class="sv-conv' + (c.id === current.id ? ' on' : '') +
          '" data-act="sv-thread" data-id="' + h(c.id) + '">' +
          '<div class="avatar">' + h(svInitials(c.name)) + '</div>' +
          '<div class="grow"><div class="sv-conv-top"><strong>' + h(c.name) + '</strong>' +
          '<span class="small dim">' + h(svAgo(c.minutes)) + '</span></div>' +
          '<div class="small dim sv-clip">' + h(c.snippet) + '</div>' +
          '<div class="sv-conv-meta">' + svNetwork(c.network) +
          (c.channel ? '<span class="small dim">' + h(c.channel) + '</span>' : '') +
          (c.unread ? '<span class="badge blue">' + c.unread + ' new</span>' : '') +
          '</div></div></div>';
      }).join('') + '</div></div>';

    html += '<div class="card sv-thread"><div class="card-head"><div class="avatar">' +
      h(svInitials(current.name)) + '</div><div><h2>' + h(current.name) + '</h2>' +
      '<div class="small dim">' + h(current.network || 'network') + ' - ' + h(current.channel || 'message') +
      '</div></div><div class="spacer"></div>' +
      (SOCIAL.assign[current.id]
        ? '<span class="badge violet">' + h(SOCIAL.assign[current.id]) + '</span>' : '') +
      '<button class="btn sm" data-act="sv-note" data-id="' + h(current.id) + '">Internal note</button>' +
      '<button class="btn sm" data-act="sv-assign" data-id="' + h(current.id) + '">Assign</button></div>' +
      '<div class="sv-messages">' + svMessages(current) + svNotes(current.id) + '</div>' +
      '<div class="sv-reply"><textarea id="sv-reply" rows="3" ' +
      'placeholder="Write the reply..."></textarea><div class="toolbar" style="margin:8px 0 0">' +
      '<span class="grow small dim" id="sv-note-hint">Answering ' + h(current.name) + '</span>' +
      '<button class="btn primary" data-act="sv-reply">Send reply</button></div></div>' +
      '</div></div>';
    return html;
  }

  function svMessages(conversation) {
    if (conversation.messages && conversation.messages.length) {
      return conversation.messages.map(function (m) {
        return '<div class="sv-msg ' + (m.from === 'me' ? 'me' : 'them') + '">' +
          '<div class="sv-bubble">' + h(m.text) + '</div>' +
          '<div class="small dim">' + h(m.at || '') + '</div></div>';
      }).join('');
    }
    return '<div class="sv-msg them"><div class="sv-bubble">' + h(conversation.snippet || 'No message body.') +
      '</div><div class="small dim">' + h(svAgo(conversation.minutes)) + '</div></div>' +
      '<div class="small dim mt">Thread contents come from Metricool once a reply tool is available.</div>';
  }

  function svNotes(threadId) {
    var notes = SOCIAL.notes[threadId] || [];
    return notes.map(function (note) {
      return '<div class="sv-note"><span class="badge amber">note</span>' +
        '<div class="small">' + h(note) + '</div></div>';
    }).join('');
  }

  // ------------------------------------------------------------------ planner
  function svMonthBase() {
    var now = new Date();
    return new Date(now.getFullYear(), now.getMonth() + SOCIAL.month, 1);
  }

  function svDayKey(date) {
    return date.getFullYear() + '-' + ('0' + (date.getMonth() + 1)).slice(-2) + '-' +
      ('0' + date.getDate()).slice(-2);
  }

  function todayOffset(days) {
    var date = new Date();
    date.setDate(date.getDate() + days);
    return svDayKey(date);
  }

  function svMonthCells() {
    var base = svMonthBase();
    var start = (base.getDay() + 6) % 7;          // Monday first
    var days = new Date(base.getFullYear(), base.getMonth() + 1, 0).getDate();
    var cells = [];
    for (var i = 0; i < start; i += 1) cells.push(null);
    for (var d = 1; d <= days; d += 1) cells.push(new Date(base.getFullYear(), base.getMonth(), d));
    while (cells.length % 7) cells.push(null);
    return cells;
  }

  function svBodyPlanner() {
    var answer = SOCIAL.demo ? null : SOCIAL.plan;
    var sample = SOCIAL.demo ? svSamplePlan() : null;
    var posts = (sample && { posts: sample.posts }) || (answer ? { posts: svPostsOf(answer) } : null);
    posts = (posts && posts.posts) || [];
    var best = (sample && sample.best) || null;
    var today = svDayKey(new Date());
    var byDay = {};
    posts.forEach(function (post) {
      byDay[post.date] = (byDay[post.date] || []).concat([post]);
    });

    var html = svIntro('Plan, schedule and publish your content across all your networks',
      'Organize your editorial calendar, schedule posts and keep your brand consistent.',
      [['Visual content calendar', 'See all your planned content in a drag and drop calendar and reorganize it with one click.'],
       ['Schedule across all networks at once', 'Publish to Instagram, Facebook, TikTok, X and LinkedIn from a single place.'],
       ['Find your best time to publish', 'Analyze when your audience is most active and schedule during peak hours.']]);

    html += '<div class="card mt"><div class="card-head">' +
      '<button class="btn sm" data-act="sv-month" data-step="-1">&larr;</button>' +
      '<h2>' + h(svMonthBase().toLocaleDateString(undefined, { month: 'long', year: 'numeric' })) + '</h2>' +
      '<button class="btn sm" data-act="sv-month" data-step="1">&rarr;</button>' +
      '<div class="spacer"></div>' +
      '<span class="badge ' + (posts.length ? 'blue' : 'grey') + '">' +
      num(posts.length) + ' planned</span>' +
      (state.social.metricool.connected && !SOCIAL.demo
        ? '<button class="btn sm" data-act="sv-section" data-section="planner">Refresh</button>' : '') +
      '</div><div class="sv-cal">' +
      ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map(function (day) {
        return '<div class="sv-cal-head">' + day + '</div>';
      }).join('') +
      svMonthCells().map(function (date) {
        if (!date) return '<div class="sv-cell empty"></div>';
        var key = svDayKey(date);
        var items = byDay[key] || [];
        return '<div class="sv-cell' + (key === today ? ' today' : '') + '">' +
          '<div class="sv-day">' + date.getDate() + '</div>' +
          items.slice(0, 3).map(function (post) {
            return '<div class="sv-post" title="' + h(post.text) + '">' +
              (post.time ? '<span class="sv-time">' + h(post.time) + '</span>' : '') +
              h(post.text) + '</div>';
          }).join('') +
          (items.length > 3 ? '<div class="small dim">+' + (items.length - 3) + ' more</div>' : '') +
          '</div>';
      }).join('') +
      '</div></div>';

    html += '<div class="grid cols-2 mt">';
    html += '<div class="card"><div class="card-head"><h2>Best time to publish</h2><div class="spacer"></div>' +
      (best ? '<span class="badge grey">sample</span>' : '') + '</div>' +
      (best ? svHeat(best) :
        '<div class="small muted">Connect Metricool to see when your audience is active. ' +
        'Until then this stays empty on purpose.</div>') +
      '</div>';
    html += '<div class="card"><div class="card-head"><h2>Connect social networks</h2></div>' +
      '<div class="small muted" style="margin-bottom:10px">Connect your accounts to unlock analytics, ' +
      'scheduling and content management. Accounts are connected in Metricool itself; this app ' +
      'reads and writes through its MCP server.</div>' +
      '<div class="sv-networks">' + SV_NETWORKS.map(function (name) {
        var live = (sample && /instagram|tiktok/.test(name)) || false;
        return '<div class="sv-network"><span class="sv-dot"></span><span class="grow">' + h(name) + '</span>' +
          (live ? '<span class="badge green">connected</span>'
            : '<a class="btn sm" href="' + h(svMetricoolUrl()) +
              '" target="_blank" rel="noopener sponsored">Connect</a>') + '</div>';
      }).join('') + '</div></div>';
    html += '</div>';
    return html;
  }

  function svHeat(rows) {
    var days = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
    var hours = ['00', '04', '08', '12', '16', '20'];
    var html = '<div class="sv-heat"><div></div>' + hours.map(function (hour) {
      return '<div class="sv-heat-hour">' + hour + '</div>';
    }).join('');
    rows.forEach(function (row, index) {
      html += '<div class="sv-heat-day">' + days[index] + '</div>' + row.map(function (value) {
        return '<div class="sv-heat-cell l' + value + '"></div>';
      }).join('');
    });
    html += '</div><div class="small dim mt">Darker is busier. The sample pattern is fixed; a ' +
      'connected account fills it from your own analytics.</div>';
    return html;
  }

  // ------------------------------------------------------------------ ads
  function svBodyAds() {
    var answer = SOCIAL.demo ? null : SOCIAL.ads;
    var sample = SOCIAL.demo ? svSampleAds() : null;
    var campaigns = sample ? sample.campaigns : (answer ? svCampaignsOf(answer) : null) || [];
    var live = (sample && sample.platforms) || {};

    var html = svIntro('Manage your advertising campaigns',
      'Centralize the performance of your ads across all platforms and make data-driven decisions.',
      [['Meta Ads', 'Manage your Facebook and Instagram ads from a unified panel.'],
       ['Google Ads', 'Analyze search, display, keywords and recommendation campaigns.'],
       ['TikTok Ads', 'Centralize the performance of your TikTok campaigns.']]);

    var totalSpend = campaigns.reduce(function (sum, c) { return sum + (c.spend || 0); }, 0);
    var totalResults = campaigns.reduce(function (sum, c) { return sum + (c.results || 0); }, 0);
    html += '<div class="grid cols-3 mt">' + [['meta', 'Meta Ads', 'Facebook and Instagram'],
      ['google', 'Google Ads', 'Search, display, keywords'], ['tiktok', 'TikTok Ads', 'TikTok campaigns']]
      .map(function (row) {
        var on = !!live[row[0]];
        return '<div class="card sv-ad-card"><div class="card-head"><h2>' + h(row[1]) + '</h2>' +
          '<div class="spacer"></div><span class="badge ' + (on ? 'green' : 'grey') + '">' +
          (on ? 'connected' : 'not connected') + '</span></div>' +
          '<div class="small dim">' + h(row[2]) + '</div>' +
          '<div class="toolbar" style="margin:12px 0 0">' +
          '<a class="btn sm" href="' + h(svMetricoolUrl()) +
          '" target="_blank" rel="noopener sponsored">' + (on ? 'Open' : 'Connect') + '</a>' +
          (state.social.metricool.connected && !SOCIAL.demo
            ? '<button class="btn sm" data-act="sv-section" data-section="ads">Load</button>' : '') +
          '</div></div>';
      }).join('') + '</div>';

    html += '<div class="card mt"><div class="card-head"><h2>Campaigns</h2><div class="spacer"></div>' +
      '<span class="small dim">' + (campaigns.length
        ? num(Math.round(totalSpend)) + ' spend - ' + num(totalResults) + ' results'
        : 'nothing loaded') + '</span></div>';
    if (!campaigns.length) {
      html += svEmpty('No ad accounts connected',
        'Connect Meta, Google or TikTok in Metricool and their campaigns show up here.',
        '<a class="btn primary" href="' + h(svMetricoolUrl()) +
        '" target="_blank" rel="noopener sponsored">Open Metricool</a>');
    } else {
      html += '<div class="table-wrap"><table><thead><tr><th>Campaign</th><th>Platform</th>' +
        '<th class="num">Spend</th><th class="num">Results</th><th class="num">Cost / result</th>' +
        '<th>Status</th></tr></thead><tbody>' + campaigns.map(function (c) {
          return '<tr><td>' + h(c.name) + '</td><td>' + svNetwork(c.platform) + '</td>' +
            '<td class="num">' + num(Math.round(c.spend)) + '</td>' +
            '<td class="num">' + num(c.results) + '</td>' +
            '<td class="num">' + (c.cpa ? c.cpa.toFixed(1) : '-') + '</td>' +
            '<td><span class="badge ' + (c.status === 'paused' ? 'grey'
              : c.status === 'learning' ? 'amber' : 'green') + '">' + h(c.status || '-') +
            '</span></td></tr>';
        }).join('') + '</tbody></table></div>';
      html += '<div class="small dim mt">Planning for these campaigns lives in the ' +
        '<button class="btn sm ghost" data-act="sv-tab" data-tab="planner">Planner</button> tab.</div>';
    }
    html += '</div>';
    if (answer) html += '<div class="card mt">' + svAnswerBlock('sv-ads', answer) + '</div>';
    return html;
  }

  // ------------------------------------------------------------------ reporting
  function svBodyReports() {
    var answer = SOCIAL.demo ? null : SOCIAL.reports;
    var cards = [
      ['Reports', 'Generate pre-designed reports with data from the social networks you choose for a ' +
        'specific period. Customize them with your logo and colors, and export them as PDF or PPT.'],
      ['Campaign dashboards', 'Group content by campaign or topic, manually or automatically. Analyze ' +
        'their combined performance to measure the real impact of each action.'],
      ['Metricool Studio', 'Create custom views without technical skills. Choose which charts, metrics ' +
        'and insights to display for one brand or multiple at once.'],
      ['Looker Studio', 'Connect your data to Looker Studio and build dashboards with complete freedom ' +
        'in design, structure and visualization.'],
      ['Hashtag Tracker', 'Monitor and analyze the use of a hashtag on X or Instagram and get data on ' +
        'its performance.']
    ];
    var connected = state.social.metricool.connected;
    var html = svIntro('Turn your data into reports or dashboards',
      'Ready to analyze, share, or present to your clients.',
      [['Reports', 'Pre-designed reports, your logo and colors, exported as PDF or PPT.'],
       ['Campaign dashboards', 'Content grouped by campaign or topic, with combined performance.'],
       ['Metricool Studio', 'Custom views built without technical skills.']]);

    if (!connected && !SOCIAL.demo) {
      html += '<div class="card mt"><div class="sv-empty-brand">' +
        '<div><strong>Your brand has no connected networks</strong>' +
        '<div class="small muted">Connect social networks or switch brands to start analyzing your data.</div></div>' +
        '<div class="spacer"></div><button class="btn primary" data-act="mc-on">Connect Metricool</button>' +
        '<button class="btn" data-act="sv-demo">Show sample data</button></div></div>';
    }

    html += '<div class="grid cols-3 mt">' + cards.map(function (card, index) {
      return '<div class="card sv-report"><div class="card-head"><h2>' + h(card[0]) + '</h2>' +
        '<div class="spacer"></div>' +
        (index === 4 ? '<span class="badge amber">25&euro;/day</span>' : '') + '</div>' +
        '<div class="small muted">' + h(card[1]) + '</div>' +
        (index === 4
          ? '<div class="toolbar" style="margin:12px 0 0"><a class="btn sm" ' +
            'href="https://metricool.com/hashtag-tracker/" target="_blank" rel="noopener">More information</a></div>'
          : '') +
        '</div>';
    }).join('') + '</div>';

    html += '<div class="card mt"><div class="card-head"><h2>Your data</h2><div class="spacer"></div>' +
      (connected && !SOCIAL.demo
        ? '<button class="btn sm" data-act="sv-section" data-section="reports">Load from Metricool</button>'
        : '') + '</div>' +
      (answer ? '' : '<div class="small muted">' +
        (SOCIAL.demo ? 'Sample numbers are on so the cards can be read. Connect Metricool to load your own.'
          : connected ? 'Pick a period and load the numbers your account exposes.'
            : 'Nothing is loaded yet: connect Metricool, or show the sample data to see the layout.') +
        '</div>') +
      (answer ? svAnswerBlock('sv-reports', answer) : '') + '</div>';
    return html;
  }

  // ------------------------------------------------------------------ wiring
  function svAutoLoad() {
    if (!state.social || !state.social.metricool.connected || SOCIAL.demo) return;
    if (SOCIAL.tab === 'inbox') svLoadSection('inbox');
    else if (SOCIAL.tab === 'planner') svLoadSection('planner');
    else if (SOCIAL.tab === 'ads') svLoadSection('ads');
    else if (SOCIAL.tab === 'reports') svLoadSection('reports');
  }

  function svLoadSection(name, force) {
    var slot = SV_SECTION_SLOT[name];
    if (!slot) return Promise.resolve();
    if (SOCIAL[slot] && !force) return Promise.resolve();
    if (!state.social || !state.social.metricool.connected) return Promise.resolve();
    var query = '/api/social/section?name=' + encodeURIComponent(name);
    if (name === 'planner') {
      query += '&from=' + svDayKey(svMonthBase()) + '&to=' + todayOffset(0);
    } else if (name === 'reports') {
      query += '&from=' + todayOffset(-30) + '&to=' + todayOffset(0);
    }
    return call(query).then(function (r) {
      SOCIAL[slot] = r;
      if (SOCIAL.tab === name) { SOCIAL.rendered = false; render(); }
    });
  }

  function svLoadWorkspace(force) {
    if (!state.social || !state.social.metricool.connected) return Promise.resolve();
    if (SOCIAL.workspace && !force) return Promise.resolve();
    if (SOCIAL.workspaceTried && !force) return Promise.resolve();
    SOCIAL.workspaceTried = true;
    return call('/api/social/workspace' + (force ? '?refresh=1' : '')).then(function (r) {
      if (r.ok) SOCIAL.workspace = r;
      SOCIAL.rendered = false;
      render();
    });
  }

  function uploadFiles(files) {
    var list = Array.prototype.slice.call(files || []);
    if (!list.length) return;
    var picked = {};
    var chain = Promise.resolve();
    list.forEach(function (file) {
      chain = chain.then(function () {
        return new Promise(function (resolve) {
          if (file.size > 400 * 1024 * 1024) {
            toast(file.name + ' is larger than 400 MB', 'err');
            return resolve();
          }
          var reader = new FileReader();
          reader.onload = function () {
            var b64 = String(reader.result || '').split(',')[1] || '';
            call('/api/social/upload', { name: file.name, b64: b64 }).then(function (r) {
              if (!r.ok) toast(file.name + ': ' + r.error, 'err');
              else if (r.kind) picked[r.kind] = r.name;
              resolve();
            });
          };
          reader.onerror = function () { toast('Could not read ' + file.name, 'err'); resolve(); };
          reader.readAsDataURL(file);
        });
      });
    });
    chain.then(function () {
      toast('Files copied in');
      svCaptureForm();
      if (SOCIAL.form) {
        if (picked.audio && !SOCIAL.form.audio) SOCIAL.form.audio = picked.audio;
        var media = picked.video || picked.image;
        if (media && !SOCIAL.form.media) SOCIAL.form.media = media;
      }
      SOCIAL.rendered = false;
      loadSocial();
    });
  }

  function wireSocial() {
    var drop = $('#sv-drop'), input = $('#sv-file');
    if (drop && input) {
      drop.onclick = function () { input.click(); };
      input.onchange = function () { uploadFiles(input.files); input.value = ''; };
      ['dragenter', 'dragover'].forEach(function (ev) {
        drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.add('over'); });
      });
      ['dragleave', 'drop'].forEach(function (ev) {
        drop.addEventListener(ev, function (e) { e.preventDefault(); drop.classList.remove('over'); });
      });
      drop.addEventListener('drop', function (e) { uploadFiles(e.dataTransfer.files); });
    }

    var desc = $('#sv-desc'), caption = $('#sv-caption');
    if (desc && caption) {
      desc.addEventListener('input', function () {
        if (!SOCIAL.captionTouched) caption.value = desc.value;
      });
      caption.addEventListener('input', function () { SOCIAL.captionTouched = true; });
    }
    if (desc && !caption) desc.addEventListener('input', function () { });

    ['sv-format', 'sv-size', 'sv-media'].forEach(function (id) {
      var el = $('#' + id);
      if (el) el.addEventListener('change', function () { svSummary(); svFillMediaUrl(); });
    });
    var audioSel = $('#sv-audio');
    if (audioSel) audioSel.addEventListener('change', svProbeAudio);
    svSummary();
    svProbeAudio();

    $$('[data-sv-del]').forEach(function (btn) {
      btn.onclick = function (e) {
        e.preventDefault();
        e.stopPropagation();
        if (!confirm('Remove ' + btn.dataset.svName + '?')) return;
        call('/api/social/remove', { kind: btn.dataset.svDel, name: btn.dataset.svName })
          .then(function (r) {
            if (!r.ok) return toast(r.error, 'err');
            svCaptureForm();
            loadSocial();
          });
      };
    });
    $$('[data-sv-preview]').forEach(function (btn) {
      btn.onclick = function () {
        var box = $('#sv-preview');
        if (!box) return;
        var url = '/api/social/file?kind=output&name=' + encodeURIComponent(btn.dataset.svPreview);
        box.innerHTML = '<video class="video-preview" controls src="' + url + '"></video>' +
          '<div class="small dim mt">' + h(btn.dataset.svPreview) + '</div>';
      };
    });
    var outputs = state.social && state.social.video.outputs;
    if (outputs && outputs.length && $('#sv-preview') && !$('#sv-preview').innerHTML) {
      var newest = outputs[0];
      $('#sv-preview').innerHTML = '<video class="video-preview" controls src="/api/social/file?kind=output&name=' +
        encodeURIComponent(newest.name) + '"></video>';
    }
    svFillMediaUrl();

    var running = (state.social.video.running || [])[0];
    var last = (state.social.video.tasks || [])[0];
    if (running) pollTask(running.id);
    else if (last) { svTaskBadge(last.status); svLog((last.log || []).join('\n')); }

    svLoadWorkspace(false);
    svAutoLoad();
  }

  function svFillMediaUrl() {
    var select = $('#sv-video'), field = $('#sv-media-url');
    if (!select || !field) return;
    var base = ((state.data && state.data.settings && state.data.settings.tracking) || {}).base_url || '';
    var outputs = (state.social && state.social.video.outputs) || [];
    var name = select.value || (outputs.length ? outputs[0].name : '');
    if (base && name && !field.value) {
      field.value = base.replace(/\/+$/, '') + '/t/v/' + encodeURIComponent(name);
    }
    select.onchange = function () {
      var picked = select.value || (outputs.length ? outputs[0].name : '');
      field.value = (base && picked)
        ? base.replace(/\/+$/, '') + '/t/v/' + encodeURIComponent(picked) : field.value;
    };
  }

  function svLog(text) {
    var el = $('#sv-log');
    if (el) { el.textContent = text; el.scrollTop = el.scrollHeight; }
  }

  function svTaskBadge(status) {
    var el = $('#sv-task-badge');
    if (!el) return;
    var map = { running: 'blue', ok: 'green', failed: 'red', cancelled: 'amber' };
    el.className = 'badge ' + (map[status] || 'grey');
    el.textContent = status;
    var cancel = $('#sv-cancel');
    if (cancel) cancel.classList.toggle('hidden', status !== 'running');
  }

  function pollTask(id) {
    SOCIAL.task = id;
    if (SOCIAL.timer) clearInterval(SOCIAL.timer);
    SOCIAL.timer = setInterval(function () {
      call('/api/social/task?id=' + encodeURIComponent(id)).then(function (r) {
        if (!r.ok || !r.task) { clearInterval(SOCIAL.timer); return; }
        var t = r.task;
        svTaskBadge(t.status);
        svLog((t.log || []).join('\n') || 'Waiting for the first line...');
        if (t.status !== 'running') {
          clearInterval(SOCIAL.timer);
          SOCIAL.timer = null;
          toast(t.status === 'ok' ? 'Video ready' : ('Render ' + t.status + ': ' + (t.error || '')),
            t.status === 'ok' ? 'ok' : 'err');
          loadSocial();
        }
      });
    }, 1500);
  }

  function resultBox(slot, result) {
    var box = $('#' + slot);
    if (!box) return;
    var text = result.text || '';
    box.innerHTML = '<pre class="log">' + h(text || JSON.stringify(result.result || result, null, 1)) + '</pre>' +
      (result.tool ? '<div class="small dim mt">tool: ' + h(result.tool) + '</div>' : '');
  }


  // ================================================================== RADAR + ARMY
  // Radar finds and approves -> Army writes and sends, levels up -> Inbox sorts replies -> XP.
  var RA = { radar: null, offerId: Number(localStorage.getItem('ls-radar-offer') || 0) || 0,
             live: null, open: {}, poll: null, army: null, drafts: null, armyPoll: null,
             filter: 'all', tableLimit: 60,
             brief: null, assistUrl: '', assisting: false, assistAt: 0, llm: null,
             inboxTab: 'replies', inboxMailbox: 0, deliver: null, director: null };
  var RA_ACTIONS = {};

  function raPct(v) { return Math.round((Number(v) || 0) * 100); }
  function raBar(v, color) {
    return '<div class="bar-track" style="height:6px"><div class="bar-fill" style="width:' + raPct(v) +
      '%;height:100%;background:' + (color || 'var(--accent)') + '"></div></div>';
  }
  function raLines(v) { return (v || []).join('\n'); }
  function raSplit(v, sep) {
    return String(v || '').split(sep || /\n|,/).map(function (x) { return x.trim(); }).filter(Boolean);
  }
  function raConf(c) {
    c = Number(c) || 0;
    var color = c >= 70 ? 'green' : c >= 30 ? 'amber' : 'red';
    return '<span class="badge ' + color + '" title="How far this address can be trusted">' + c + '%</span>';
  }

  // ------------------------------------------------------------------ radar: data
  function radarOffersOf(res) {
    return (res && res.offers) || [];
  }

  function radarLoad(keepScroll) {
    var y = window.scrollY;
    return loadUpgrades().then(function () {
      return call('/api/radar/state' + (RA.offerId ? '?offer_id=' + RA.offerId : '')).then(function (res) {
        if (!res.ok) { toast(res.error || 'Radar did not load', 'err'); return; }
        RA.radar = res;
        var offers = radarOffersOf(res);
        state.offers = offers;
        var chosen = offers.filter(function (o) { return o.id === RA.offerId; })[0];
        if (!chosen && offers.length) {
          RA.offerId = offers[0].id;
          try { localStorage.setItem('ls-radar-offer', String(RA.offerId)); } catch (e) { /* private */ }
          return call('/api/radar/state?offer_id=' + RA.offerId).then(function (next) {
            if (next.ok) { RA.radar = next; state.offers = radarOffersOf(next); }
            if (state.view === 'radar') { paintRadar(); if (keepScroll) window.scrollTo(0, y); }
            radarPoll();
          });
        }
        if (state.view === 'radar') {
          paintRadar();
          if (keepScroll) window.scrollTo(0, y);
        }
        radarPoll();
      });
    });
  }

  function radarPoll() {
    clearTimeout(RA.poll);
    if (state.view !== 'radar' || !RA.radar || !RA.radar.run || !RA.radar.run.running) return;
    RA.poll = setTimeout(function () {
      call('/api/radar/state?offer_id=' + RA.offerId).then(function (res) {
        if (!res.ok || state.view !== 'radar') return;
        var wasRunning = RA.radar && RA.radar.run && RA.radar.run.running;
        RA.radar = res;
        if (res.run.running) {
          var bar = $('#hunt-progress'); var ph = $('#hunt-phase');
          if (bar) bar.style.width = raPct(res.run.progress) + '%';
          if (ph) ph.textContent = res.run.phase || 'working...';
          radarPoll();
        } else if (wasRunning) {
          paintRadar();
          toast('The hunt finished');
        }
      });
    }, 1500);
  }

  function viewRadar() {
    setTimeout(function () { if (RA.radar) paintRadar(); radarLoad(true); }, 10);
    return '<div id="radar-root"><div class="empty"><p>Loading the radar...</p></div></div>';
  }

  // ------------------------------------------------------------------ radar: paint
  function paintRadar() {
    var root = $('#radar-root');
    if (!root) return;
    var r = RA.radar;
    var offers = radarOffersOf(r);
    if (offers.length && (!r.offer || !offers.filter(function (o) { return o.id === r.offer.id; }).length)) return;
    var head = pageHead('Radar', 'Step 1: read the business link, then Edit offer for the offer and buyer profile. ' +
      'Step 2: hunt the signals, leads and domains for the companies that fit. ' +
      'Step 3: approve the best - the agents send them.',
      '<button class="btn primary" data-ra="new-offer">+ New offer</button>' +
      '<button class="btn" data-nav="army">Open agents &rarr;</button>');
    if (!offers.length) {
      root.innerHTML = head + '<div class="card"><div class="empty"><div class="big">No offer yet</div>' +
        '<p>Add the offer you sell. Radar turns it into an offer card, reads the website and the ideal ' +
        'customer profile, and hunts the companies that fit.</p>' +
        '<button class="btn primary" data-ra="new-offer">Add the first offer</button></div></div>';
      return;
    }
    var html = head;
    html += '<div class="toolbar" style="margin-bottom:14px;gap:8px;flex-wrap:wrap">' +
      '<select id="ra-offer" style="max-width:360px">' + offers.map(function (o) {
        return '<option value="' + o.id + '"' + (o.id === RA.offerId ? ' selected' : '') + '>' + h(o.name) +
          (o.active ? '' : ' (inactive)') + '</option>';
      }).join('') + '</select>' +
      '<button class="btn sm" data-ra="edit-offer">Edit offer</button>' +
      '<button class="btn sm primary" data-ra="find-leads">Find leads for this offer</button>' +
      '<button class="btn sm ghost" data-ra="delete-offer" title="Removes the offer and its connections. ' +
      'The Upgrades shelf is a separate read-only file and is never touched.">Delete offer</button>' +
      '<button class="btn sm" data-ra="match-leads">Match my leads</button>' +
      (r.territory ? '<span class="small dim">Territory: ' + num(r.territory.approved || 0) + ' waiting · ' +
        num(r.territory.drafted || 0) + ' drafted · ' + num(r.territory.sent || 0) + ' sent</span>' : '') +
      '<div class="spacer"></div><button class="btn sm ghost" data-ra="live">Score my signals now</button></div>';

    html += radarAssistantHtml(r);
    html += radarHuntHtml(r);
    html += '<div id="ra-live"></div>';
    html += radarRowsHtml(r);
    root.innerHTML = html;
    var sel = $('#ra-offer');
    if (sel) sel.onchange = function () {
      RA.offerId = Number(sel.value); RA.live = null; RA.open = {};
      RA.ai = null; RA.aiMatches = null; RA.aiText = ''; RA.aiUrl = '';
      try { localStorage.setItem('ls-radar-offer', String(RA.offerId)); } catch (e) { /* private */ }
      radarLoad();
    };
    if (RA.live) paintLive();
    raLoadLlm();
    setTimeout(wireChat, 20);
  }

  // ------------------------------------------------------------------ radar: the assistant
  var RA_ASSIST_STEPS = [
    'fetching the site',
    'reading /pricing and /about',
    'extracting what you sell and to whom',
    'listing product keywords',
    'searching "alternatives to ..."',
    'checking the candidates',
    'keeping the closest ones',
    'finding the team named on the site',
    'building the company profile - clustering use cases',
    'matching pains to buyers',
    'scoring campaign ideas',
    'writing campaign briefs'
  ];

  function raLogHtml(steps, running, at) {
    if (!steps || !steps.length) return '';
    return '<div class="log" id="ra-assist-log">' + steps.map(function (s, i) {
      var label = typeof s === 'string' ? s : s.label;
      var detail = typeof s === 'string' ? '' : (s.detail || '');
      var mark, dim;
      if (running) { mark = i === at ? '&rsaquo;' : '&middot;'; dim = i !== at; }
      else { mark = s.ok === false ? '-' : '&#10003;'; dim = s.ok === false; }
      return '<div' + (dim ? ' class="dim"' : '') + '>' + mark + ' ' + h(label) +
        (detail ? ' <span class="dim">- ' + h(detail) + '</span>' : '') + '</div>';
    }).join('') + '</div>';
  }

  function raChips(items, key) {
    return (items || []).map(function (x) {
      var label = key ? (x[key] || '') : x;
      var title = key && x.why ? ' title="' + h(x.why) + '"' : '';
      return label ? '<span class="chip"' + title + '>' + h(label) + '</span>' : '';
    }).join('');
  }

  function raEmailDraft(row) {
    var b = RA.brief || {};
    var idea = (b.ideas || [])[0] || {};
    var brief = idea.brief || {};
    var offers = radarOffersOf(RA.radar);
    var offer = offers.filter(function (o) { return o.id === (b.offer_id || RA.offerId); })[0] ||
      (RA.radar && RA.radar.offer) || {};
    var link = offer.affiliate_url || b.url || '';
    var lines = String(brief.body || '').split('\n');
    if (row && row.angle) lines.splice(2, 0, row.angle, '');
    return { subject: brief.subject || '',
             body: lines.join('\n').replace(/\{\{offer_link\}\}/g, link || '{{offer_link}}') };
  }

  function raOutreachHtml(r) {
    var hunt = r.hunt;
    var run = r.run || {};
    var rows = (hunt && hunt.rows) || [];
    var withMail = rows.filter(function (x) { return x.email; });
    var passing = rows.filter(function (x) { return x.pass; });
    var html = '<div class="mt" style="border-top:1px solid var(--line);padding-top:12px">' +
      '<div class="card-head" style="margin:0 0 8px"><h2 style="font-size:13px">The outreach list</h2>' +
      '<div class="spacer"></div>' +
      (run.running ? '<span class="badge amber"><span class="spin"></span> hunting</span>'
        : (rows.length ? '<span class="badge ' + (withMail.length ? 'green' : 'grey') + '">' +
          num(withMail.length) + ' with an address</span>' : '')) +
      '<button class="btn sm' + (rows.length ? ' ghost' : ' primary') + '" data-ra="' +
      (run.running ? 'stop' : 'hunt') + '">' + (run.running ? 'Stop' : (rows.length ? 'Hunt again' : 'Hunt the companies')) +
      '</button></div>';
    if (!rows.length) {
      html += '<div class="small dim">The list fills from your signals, your leads and the domain catalogue. ' +
        'Hunt queries the company index, scores the fit, ranks the list, reads the best sites and finds an ' +
        'address. It runs in the background, so you can leave this page.</div>';
      return html + '</div>';
    }
    var sources = hunt.sources || {}, funnel = hunt.funnel || {};
    html += raLogHtml([
      { label: 'querying the company index', detail: num((sources.signals || 0) + (sources.leads || 0) +
        (sources.catalogue || 0)) + ' candidate(s): ' + num(sources.signals || 0) + ' signals, ' +
        num(sources.leads || 0) + ' leads, ' + num(sources.catalogue || 0) + ' catalogue' },
      { label: 'scoring fit for the companies that take mail', detail: num(funnel.checked || 0) +
        ' checked, ' + num(funnel.kept || 0) + ' kept' },
      { label: 'ranking the outreach list', detail: 'best score ' + Math.round((rows[0] || {}).rank || 0) },
      { label: 'finding decision makers', detail: num(withMail.length) + ' address(es) on ' +
        num(rows.length) + ' companies' },
      { label: 'assembling the contact list', detail: num(passing.length) + ' passing the card' }
    ], false, -1);
    html += '<div class="list" style="margin-top:10px">' + withMail.slice(0, 5).map(function (x, i) {
      var draft = raEmailDraft(x);
      return '<div class="list-item" style="align-items:flex-start;padding:7px 0">' +
        '<div style="min-width:40px"><span class="badge blue">' + Math.round(x.rank || 0) + '</span></div>' +
        '<div class="grow"><div><strong>' + h(x.name || x.domain) + '</strong> ' +
        '<a class="t-sub" href="https://' + h(x.domain) + '" target="_blank" rel="noopener">' + h(x.domain) + '</a></div>' +
        '<div class="t-sub">' + h(x.email) + ' <span class="dim">' + h(x.email_note || '') + '</span> ' +
        (x.email_confidence ? raConf(x.email_confidence) : '') + '</div>' +
        (x.why ? '<div class="small dim">' + h(x.why) + '</div>' : '') +
        '<details style="margin-top:4px"><summary class="small dim" style="cursor:pointer">The first email</summary>' +
        '<div class="small mt"><strong>Subject:</strong> ' + h(draft.subject) + '</div>' +
        '<pre class="log" style="max-height:210px">' + h(draft.body) + '</pre>' +
        '<button class="btn sm ghost" data-ra="copy-email" data-i="' + i + '">Copy the email</button></details>' +
        '</div></div>';
    }).join('') + '</div>';
    if (!withMail.length) {
      html += '<div class="small dim mt">No address was found on the kept companies yet. The Hunt "Why?" row ' +
        'shows what each site did show.</div>';
    }
    html += '<div class="hint small dim" style="margin-top:8px">The draft is the top campaign brief from this ' +
      'read, with the company\'s own opening line. Edit it before it goes anywhere.</div>';
    return html + '</div>';
  }

  function raAssistResultHtml() {
    var b = RA.brief;
    if (!b || !b.ok) return '';
    var p = b.profile || {}, team = b.team || {}, pains = b.pains || {};
    var ideas = b.ideas || [];
    var offer = radarOffersOf(RA.radar).filter(function (o) { return o.id === b.offer_id; })[0];
    var saved = b.saved
      ? '<span class="badge green">saved to ' + h((offer && offer.name) || 'the offer card') + '</span>'
      : '<span class="badge grey">not saved - ' +
        (b.offer_id ? 'that offer no longer exists' : 'no offer selected') + '</span>';
    var pages = (b.pages || []).map(function (pg) {
      return '<a href="' + h(pg.url) + '" target="_blank" rel="noopener">/' + h(pg.label) + '</a>';
    }).join(' &middot; ');
    var sig = b.signals || {};
    var sigKinds = sig.kinds || {};
    var kindOrder = ['ads', 'meta_advertiser', 'hiring', 'profile', 'qualified', 'change',
      'new_domain', 'phishing', 'mx_missing'];
    var kindNames = { ads: 'ad spenders', meta_advertiser: 'Meta advertisers', hiring: 'hiring',
      profile: 'qualified sites', qualified: 'qualified sites', change: 'site changes',
      new_domain: 'new domains', phishing: 'copycat sites', mx_missing: 'dead mailboxes',
      osm_match: 'places', osm_batch: 'places', hot_list: 'hot list', cc: 'crawls',
      pipeline_handoff: 'hand-offs' };
    var sigKindChips = Object.keys(sigKinds).sort(function (a, b) {
      var ia = kindOrder.indexOf(a), ib = kindOrder.indexOf(b);
      return (ia < 0 ? 99 : ia) - (ib < 0 ? 99 : ib) || sigKinds[b] - sigKinds[a];
    }).slice(0, 8).map(function (k) {
      return '<span class="chip">' + h((kindNames[k] || k) + ' ' + num(sigKinds[k])) + '</span>';
    }).join('');
    return '<div class="mt" style="border-top:1px solid var(--line);padding-top:12px">' +
      '<div class="toolbar" style="margin:0 0 10px;gap:8px">' + saved +
      '<span class="small dim">' + h(b.host) + ' &middot; ' + String(b.seconds || 0) + 's &middot; ' + pages + '</span>' +
      '<div class="spacer"></div><button class="btn sm ghost" data-ra="assist-close">Clear</button></div>' +
      raLogHtml(b.steps || [], false, -1) +
      '<div class="grid cols-2" style="align-items:start;margin-top:14px">' +
      '<div><h2 style="font-size:13px;margin:0 0 8px">What they sell and to whom</h2>' +
      '<div><strong>' + h(p.name || b.host) + '</strong>' +
      (p.category ? ' <span class="chip">' + h(p.category) + '</span>' : '') +
      (p.buyer_role ? ' <span class="badge blue">buys: ' + h(p.buyer_role) + '</span>' : '') +
      (Number(p.price) ? ' <span class="badge green">$' + num(p.price) + '/mo</span>' : '') + '</div>' +
      (p.summary ? '<div class="small mt">' + h(p.summary) + '</div>' : '') +
      (p.description ? '<div class="small dim mt">' + h(String(p.description).slice(0, 500)) + '</div>' : '') +
      ((p.use_cases || []).length ? '<div class="small dim mt">Use cases on the site</div><div class="merge-chips">' +
        raChips(p.use_cases, 'name') + '</div>' : '') +
      ((p.keywords || []).length ? '<div class="small dim mt">Words the site leans on</div><div class="merge-chips">' +
        raChips(p.keywords) + '</div>' : '') +
      (((p.industries || []).length || (p.countries || []).length) ? '<div class="small dim mt">' +
        (p.industries || []).map(h).join(' &middot; ') +
        ((p.industries || []).length && (p.countries || []).length ? ' &middot; ' : '') +
        (p.countries || []).map(h).join(' &middot; ') + '</div>' : '') +
      '</div>' +
      '<div><h2 style="font-size:13px;margin:0 0 8px">The team on the site</h2>' +
      ((team.people || []).length ? '<div class="list">' + team.people.map(function (x) {
        return '<div class="list-item" style="padding:5px 0"><div class="grow"><strong>' + h(x.name) + '</strong> ' +
          '<span class="t-sub">' + h(x.role) + ' &middot; /' + h(x.page) + '</span></div></div>';
      }).join('') + '</div>' : '<div class="small dim">No person is named next to a role on the pages read.</div>') +
      ((team.emails || []).length ? '<div class="small dim mt">Mailboxes on the site</div><div class="merge-chips">' +
        team.emails.map(function (x) { return '<span class="chip">' + h(x.email) + '</span>'; }).join('') +
        '</div>' : '') +
      '</div></div>' +
      '<div class="grid cols-2" style="align-items:start;margin-top:14px">' +
      '<div><h2 style="font-size:13px;margin:0 0 8px">Rivals and pains</h2>' +
      ((b.rivals || []).length ? '<div class="small dim">Named as the alternative</div><div class="merge-chips">' +
        raChips(b.rivals) + '</div>' : '<div class="small dim">No rival was found for this business.</div>') +
      ((b.alternatives || []).length ? '<div class="small dim mt">Checked as alternatives</div><div class="merge-chips">' +
        b.alternatives.map(function (a) {
          return '<span class="chip" title="' + h(String(a.score || 0) + ' word(s) in common') + '">' +
            h(a.domain) + '</span>';
        }).join('') + '</div>' : '') +
      ((pains.signals || []).length ? '<div class="small dim mt">Pain words this offer answers</div>' +
        '<div class="merge-chips">' + raChips(pains.signals) + '</div>' : '') +
      ((pains.solves || []).length ? '<div class="small dim mt">Already solved by</div><div class="merge-chips">' +
        raChips(pains.solves) + '</div>' : '') +
      '</div>' +
      '<div><h2 style="font-size:13px;margin:0 0 8px">Campaign ideas, best first</h2>' +
      '<div class="list">' + ideas.map(function (idea, i) {
        var brief = idea.brief || {};
        var score = Number(idea.score) || 0;
        return '<div class="list-item" style="align-items:flex-start;padding:7px 0">' +
          '<div style="min-width:40px"><span class="badge ' + (score >= 70 ? 'green' : score >= 45 ? 'blue' : 'grey') +
          '">' + score + '</span></div><div class="grow">' +
          '<div><strong>' + h(idea.title) + '</strong> <span class="small dim">' + h(idea.angle || '') + '</span></div>' +
          '<div class="t-sub">to ' + h(brief.send_to || idea.segment || '') + '</div>' +
          '<details style="margin-top:4px"><summary class="small dim" style="cursor:pointer">The brief</summary>' +
          '<div class="small mt"><strong>Subject:</strong> ' + h(brief.subject || '') + '</div>' +
          '<pre class="log" style="max-height:190px">' + h(brief.body || '') + '</pre>' +
          '<button class="btn sm ghost" data-ra="copy-brief" data-i="' + i + '">Copy the brief</button></details>' +
          '</div></div>';
      }).join('') + '</div></div></div>' +
      '<div style="margin-top:16px;border-top:1px solid var(--line);padding-top:12px">' +
      '<h2 style="font-size:13px;margin:0 0 8px">From your job results</h2>' +
      (sig.total ? '<div class="small dim">' + num(sig.total) + ' finding(s) from the last ' +
        h(String(sig.days || 180)) + ' days are read together with this page - the hunt ranks ' +
        'and explains companies with them too.</div>' +
        '<div class="merge-chips mt">' + sigKindChips + '</div>' +
        ((sig.words || []).length ? '<div class="small dim mt">Words the jobs keep turning up</div>' +
          '<div class="merge-chips">' + raChips(sig.words) + '</div>' : '') +
        ((sig.flags || []).length ? '<div class="small dim mt">Flags the qualifying jobs found</div>' +
          '<div class="merge-chips">' + raChips(sig.flags) + '</div>' : '') +
        ((sig.markets || []).length ? '<div class="small dim mt">Where those companies sit</div>' +
          '<div class="merge-chips">' + raChips(sig.markets) + '</div>' : '') +
        ((sig.samples || []).length ? '<div class="small dim mt">A few of them</div>' +
          '<div class="merge-chips">' + sig.samples.slice(0, 6).map(function (s) {
            return '<span class="chip">' + h(s.company || s.domain) + ' &middot; ' + h(s.kind) + '</span>';
          }).join('') + '</div>' : '')
        : '<div class="small dim">No job results yet - the daily jobs in Automation fill them.</div>') +
      '</div>' +
      '</div>';
  }

  function raChatCardHtml() {
    var llm = RA.llm || {};
    return '<div class="card" id="chat-card" style="margin-bottom:14px">' +
      '<div class="card-head"><h2>Ask the workspace</h2><div class="spacer"></div>' +
      '<span class="badge ' + (llm.configured ? 'green' : 'grey') + '" id="chat-llm">' +
      h(llm.configured ? (llm.default || 'LLM ready') : 'checking the LLM provider...') + '</span></div>' +
      '<div class="card-sub" style="margin-bottom:10px">A free-form question about the workspace: which leads fit ' +
      'this offer, what ran last week, add an offer. It needs an LLM provider in Settings; the link reader above ' +
      'does not.</div>' +
      '<div id="chat-log" style="max-height:240px;overflow:auto;display:flex;flex-direction:column;gap:8px;margin-bottom:10px"></div>' +
      '<div class="row"><input type="text" id="chat-input" placeholder="e.g. which of my leads fit this offer?">' +
      '<button class="btn primary" id="chat-send" style="max-width:96px">Send</button></div></div>';
  }

  function radarAssistantHtml(r) {
    var offer = (r && r.offer) || {};
    var busy = !!RA.assisting;
    var html = '<div class="card" id="ra-assistant" style="margin-bottom:14px">' +
      '<div class="card-head"><h2>Assistant</h2><div class="spacer"></div>' +
      (offer.id ? '<span class="small dim">reads into: <strong>' + h(offer.name) + '</strong></span>'
                : '<span class="badge grey">no offer yet</span>') + '</div>' +
      '<div class="card-sub" style="margin-bottom:10px">Paste a business link once. It reads the home page and ' +
      '/about, /pricing, /team and /contact, searches the businesses that compete with it, then writes the offer, ' +
      'the team named on the site, the rivals, the pains and six scored campaign briefs. It also reads every ' +
      'finding your daily jobs wrote - ad spenders, hiring, qualified sites and their flags - so the hunt aims ' +
      'with all of it, not only this page. Plain rules - no AI provider needed.</div>' +
      '<div class="row" style="align-items:flex-end">' +
      '<div class="field" style="flex:1;margin:0"><label>Business or offer link</label>' +
      '<input type="text" id="ra-assist-url" value="' + h(RA.assistUrl || offer.affiliate_url || '') +
      '" placeholder="venys.sk"></div>' +
      '<div class="field" style="max-width:210px;margin:0"><button class="btn primary" data-ra="assist" ' +
      'id="ra-assist-btn"' + (busy ? ' disabled' : '') + '>' +
      (busy ? '<span class="spin"></span>' : 'Read the business') + '</button></div></div>' +
      '<div class="hint small dim">With an offer selected, what it reads is saved onto that offer\'s card (fields ' +
      'that are still empty) and Hunt targets with it: who buys, the use cases, the pains, the needs it found and ' +
      'the words and kinds your job results keep turning up. Every hunt re-reads those results. Without an offer ' +
      'it is a dry read and nothing is written.</div>' +
      '<div id="ra-assist-log">' + (busy ? raLogHtml(RA_ASSIST_STEPS, true, RA.assistAt || 0) : '') + '</div>' +
      '<div id="ra-assist-out">' + raAssistResultHtml() + '</div>' +
      (RA.brief && RA.brief.ok ? raOutreachHtml(r) : '') +
      '</div>';
    return html + raChatCardHtml();
  }

  function raLoadLlm() {
    if (RA.llm !== null) return;
    RA.llm = { configured: false };
    call('/api/llm/providers').then(function (res) {
      RA.llm = res.ok ? (res.status || { configured: false }) : { configured: false };
      var badge = $('#chat-llm');
      if (!badge) return;
      badge.className = 'badge ' + (RA.llm.configured ? 'green' : 'grey');
      badge.textContent = res.ok
        ? (RA.llm.configured ? (RA.llm.default || 'LLM ready') : 'no LLM provider')
        : 'LLM status unknown';
    });
  }

  function aiResultHtml() {
    var p = RA.ai;
    if (!p) return '';
    var chips = (p.keywords || []).slice(0, 14).map(function (k) {
      return '<span class="chip">' + h(k) + '</span>';
    }).join('');
    var place = [p.industry, p.segment].filter(Boolean).map(h).join(' &middot; ');
    return '<div class="callout' + (p.used_ai ? ' green' : '') + '" style="margin:8px 0 10px">' +
      '<div class="small"><strong>' + (p.used_ai ? 'Read by AI' : 'Keyword extraction') + '</strong>' +
      (p.used_ai ? '' : ' - add an LLM provider in Settings for a model read') + '</div>' +
      (p.summary ? '<div class="mt">' + h(p.summary) + '</div>' : '') +
      (place ? '<div class="small dim mt">' + place + '</div>' : '') +
      '<div class="merge-chips">' + chips + '</div>' +
      '<div class="toolbar mt" style="margin-bottom:0">' +
      '<button class="btn sm primary" data-ra="apply-ai">Apply to card</button>' +
      '<button class="btn sm ghost" data-ra="match-leads">Match my leads' +
      (RA.aiMatches ? ' (' + num(RA.aiMatches.length) + ')' : '') + '</button>' +
      '</div></div>';
  }

  function radarOfferFormHtml(r) {
    var c = r.card || {};
    var w = r.weights || {};
    var cats = ['<option value="">(none)</option>'].concat((r.categories || []).map(function (k) {
      return '<option' + (k === c.category ? ' selected' : '') + '>' + h(k) + '</option>';
    })).join('');
    var sizes = ['', 'solo', 'small', 'medium', 'large'].map(function (k) {
      return '<option value="' + k + '"' + (k === c.min_size ? ' selected' : '') + '>' + (k || '(any)') + '</option>';
    }).join('');
    function ta(id, label, value, hint, rows) {
      return '<div class="field"><label>' + label + '</label><textarea id="' + id + '" rows="' + (rows || 2) + '">' +
        h(value) + '</textarea>' + (hint ? '<div class="hint">' + hint + '</div>' : '') + '</div>';
    }
    var weights = ['fit', 'pain', 'timing', 'pay'].map(function (k) {
      var labels = { fit: 'Fit', pain: 'Pain', timing: 'Timing', pay: 'Can pay' };
      return '<div class="field" style="margin-bottom:6px"><label>' + labels[k] + ' &times; <span id="w-' + k + '-v">' +
        Number(w[k] == null ? 1 : w[k]).toFixed(1) + '</span></label><input type="range" min="0" max="2" step="0.1" ' +
        'data-w="' + k + '" id="w-' + k + '" value="' + (w[k] == null ? 1 : w[k]) + '"></div>';
    }).join('');
    var sub = h(r.offer.name) + (r.offer.category ? ' &middot; ' + h(r.offer.category) : '');
    if (r.offer.affiliate_url) sub += ' &middot; <a href="' + h(r.offer.affiliate_url) + '" target="_blank" rel="noopener">offer page</a>';
    return '<div class="card-sub" style="margin-bottom:10px">' + sub + '</div>' +
      '<div class="small dim" style="margin:0 0 12px">Filled from the Assistant\'s read of the business. ' +
      'Only what the site showed is here - correct anything it read wrong.</div>' +
      '<details' + (RA.aiOpen ? ' open' : '') + ' style="margin:0 0 12px">' +
      '<summary class="small dim" style="cursor:pointer">AI analysis: offer, website and ideal customer profile</summary>' +
      '<div class="field mt"><label>The offer and the customer it fits</label>' +
      '<textarea id="ra-ai-text" rows="4" placeholder="What you sell, the problem it solves, who buys it, the price.">' +
      h(RA.aiText || r.offer.description || '') + '</textarea>' +
      '<div class="hint">Paste a paragraph. The AI extracts the industry, the segment and the words that describe ' +
      'who needs it. Apply them to the card, then Hunt.</div></div>' +
      '<div class="row"><div class="field"><label>Website to read (optional)</label>' +
      '<input type="text" id="ra-ai-url" value="' + h(RA.aiUrl || r.offer.affiliate_url || '') + '" placeholder="your-company.com"></div>' +
      '<div class="field" style="max-width:190px;align-self:flex-end">' +
      '<button class="btn sm primary" data-ra="analyze">Analyze with AI</button></div></div>' +
      '<div id="ra-ai-out">' + aiResultHtml() + '</div></details>' +
      '<div class="row"><div class="field"><label>Kind of offer</label><select id="c-category">' + cats + '</select></div>' +
      '<div class="field"><label>Buyer</label><input type="text" id="c-buyer" value="' + h(c.buyer_role) + '" placeholder="founder, practice manager..."></div></div>' +
      '<div class="field"><label>Problem it solves</label><input type="text" id="c-problem" value="' + h(c.problem) + '"></div>' +
      '<div class="row"><div class="field"><label>Price / month</label><input id="c-price" type="number" value="' + h(c.price || 0) + '"></div>' +
      '<div class="field"><label>Smallest company</label><select id="c-size">' + sizes + '</select></div>' +
      '<div class="field"><label>Email language</label><input type="text" id="c-language" value="' + h(c.language) + '" placeholder="auto from country"></div></div>' +
      '<div class="row"><div class="field"><label>Countries</label><input type="text" id="c-countries" value="' + h((c.countries || []).join(', ')) + '" placeholder="Slovakia, Czechia"></div>' +
      '<div class="field"><label>Industries</label><input type="text" id="c-industries" value="' + h((c.industries || []).join(', ')) + '" placeholder="manufacturing, dental"></div></div>' +
      ta('c-keywords', 'Keywords (fit)', (c.keywords || []).join(', '), 'Words a fitting company would have on its site or in its row.') +
      '<div class="row">' + ta('c-must', 'Must have (one per line, a|b = either)', raLines(c.must_have), '', 3) +
      ta('c-out', 'Out (one per line)', raLines(c.disqualify), '', 3) + '</div>' +
      '<div class="row">' + ta('c-competitors', 'Competitors (a switch)', (c.competitors || []).join(', ')) +
      ta('c-complements', 'Works with', (c.complements || []).join(', ')) + '</div>' +
      '<div class="row">' + ta('c-pain', 'Pain words (override)', (c.pain_signals || []).join(', '),
        'Default for this kind: ' + h(((r.pain_profile || {}).signals || []).slice(0, 6).join(', ') || '-')) +
      ta('c-solved', 'Already solved by', (c.solved_by || []).join(', '),
        'Default: ' + h(((r.pain_profile || {}).solves || []).slice(0, 6).join(', ') || '-')) + '</div>' +
      '<details><summary class="small dim" style="cursor:pointer;margin-bottom:8px">Score weights</summary>' + weights + '</details>';
  }

  function radarOfferModal() {
    var r = RA.radar || {};
    var offer = r.offer || {};
    openModal({
      title: 'Offer and buyer profile',
      wide: true,
      subtitle: offer.name ? offer.name : '',
      body: radarOfferFormHtml(r),
      footer: '<button class="btn" data-close>Cancel</button>' +
              '<button class="btn primary" id="c-save">Save card</button>',
      onMount: function (root) {
        $$('[data-w]', root).forEach(function (inp) {
          inp.oninput = function () {
            var out = $('#w-' + inp.dataset.w + '-v', root);
            if (out) out.textContent = Number(inp.value).toFixed(1);
          };
        });
        var save = $('#c-save', root);
        if (save) save.onclick = function () {
          var btn = this;
          btn.disabled = true;
          saveCard().then(function (res) {
            btn.disabled = false;
            if (!res.ok) return toast(res.error, 'err');
            closeModal();
            toast('Offer and buyer profile saved');
            radarLoad(true);
          });
        };
      }
    });
  }

  function radarCardHtml(r) {
    var c = r.card || {};
    var w = r.weights || {};
    var cats = ['<option value="">(none)</option>'].concat((r.categories || []).map(function (k) {
      return '<option' + (k === c.category ? ' selected' : '') + '>' + h(k) + '</option>';
    })).join('');
    var sizes = ['', 'solo', 'small', 'medium', 'large'].map(function (k) {
      return '<option value="' + k + '"' + (k === c.min_size ? ' selected' : '') + '>' + (k || '(any)') + '</option>';
    }).join('');
    function ta(id, label, value, hint, rows) {
      return '<div class="field"><label>' + label + '</label><textarea id="' + id + '" rows="' + (rows || 2) + '">' +
        h(value) + '</textarea>' + (hint ? '<div class="hint">' + hint + '</div>' : '') + '</div>';
    }
    var weights = ['fit', 'pain', 'timing', 'pay'].map(function (k) {
      var labels = { fit: 'Fit', pain: 'Pain', timing: 'Timing', pay: 'Can pay' };
      return '<div class="field" style="margin-bottom:6px"><label>' + labels[k] + ' &times; <span id="w-' + k + '-v">' +
        Number(w[k] == null ? 1 : w[k]).toFixed(1) + '</span></label><input type="range" min="0" max="2" step="0.1" ' +
        'data-w="' + k + '" id="w-' + k + '" value="' + (w[k] == null ? 1 : w[k]) + '"></div>';
    }).join('');
    return '<div class="card"><div class="card-head"><h2>Offer card</h2><div class="spacer"></div>' +
      '<button class="btn sm primary" data-ra="save-card">Save card</button></div>' +
      '<div class="card-sub" style="margin-bottom:10px">' + h(r.offer.name) +
      (r.offer.affiliate_url ? ' · <a href="' + h(r.offer.affiliate_url) + '" target="_blank" rel="noopener">link</a>' : '') +
      ' · <a href="#offers">edit in Toolbox</a></div>' +
      '<div class="row"><div class="field"><label>Kind of offer</label><select id="c-category">' + cats + '</select></div>' +
      '<div class="field"><label>Buyer</label><input type="text" id="c-buyer" value="' + h(c.buyer_role) + '" placeholder="founder, practice manager..."></div></div>' +
      '<div class="field"><label>Problem it solves</label><input type="text" id="c-problem" value="' + h(c.problem) + '"></div>' +
      '<div class="row"><div class="field"><label>Price / month</label><input id="c-price" type="number" value="' + h(c.price || 0) + '"></div>' +
      '<div class="field"><label>Smallest company</label><select id="c-size">' + sizes + '</select></div>' +
      '<div class="field"><label>Email language</label><input type="text" id="c-language" value="' + h(c.language) + '" placeholder="auto from country"></div></div>' +
      '<div class="row"><div class="field"><label>Countries</label><input type="text" id="c-countries" value="' + h((c.countries || []).join(', ')) + '" placeholder="Slovakia, Czechia"></div>' +
      '<div class="field"><label>Industries</label><input type="text" id="c-industries" value="' + h((c.industries || []).join(', ')) + '" placeholder="manufacturing, dental"></div></div>' +
      ta('c-keywords', 'Keywords (fit)', (c.keywords || []).join(', '), 'Words a fitting company would have on its site or in its row.') +
      '<div class="row">' + ta('c-must', 'Must have (one per line, a|b = either)', raLines(c.must_have), '', 3) +
      ta('c-out', 'Out (one per line)', raLines(c.disqualify), '', 3) + '</div>' +
      '<div class="row">' + ta('c-competitors', 'Competitors (a switch)', (c.competitors || []).join(', ')) +
      ta('c-complements', 'Works with', (c.complements || []).join(', ')) + '</div>' +
      '<div class="row">' + ta('c-pain', 'Pain words (override)', (c.pain_signals || []).join(', '),
        'Default for this kind: ' + h(((r.pain_profile || {}).signals || []).slice(0, 6).join(', ') || '—')) +
      ta('c-solved', 'Already solved by', (c.solved_by || []).join(', '),
        'Default: ' + h(((r.pain_profile || {}).solves || []).slice(0, 6).join(', ') || '—')) + '</div>' +
      '<details><summary class="small dim" style="cursor:pointer;margin-bottom:8px">Score weights</summary>' + weights + '</details>' +
      '</div>';
  }

function fullToggle(hunt) {
  var Q = String.fromCharCode(34);
  var on = (hunt && hunt.params && hunt.params.full) ? ' checked' : '';
  return '<div class=' + Q + 'field' + Q + '><label>Scope</label><label class=' + Q + 'small' + Q +
    ' style=' + Q + 'display:flex;align-items:center;gap:6px' + Q + '><input type=' + Q + 'checkbox' + Q +
    ' id=' + Q + 'h-full' + Q + on + '> scan the whole database</label></div>';
}

function radarHuntHtml(r) {
    var hunt = r.hunt;
    var run = r.run || {};
    var mine = run.running && hunt && run.hunt_id === hunt.id;
    var all = !!(hunt && hunt.params && hunt.params.pull === 'all');
    var exportOn = !!(hunt && hunt.params && hunt.params.auto_export);
    var html = '<div class="card"><div class="card-head"><h2><span class="step-chip">2</span>Hunt the companies</h2><div class="spacer"></div>' +
      (run.running ? '<button class="btn sm" data-ra="stop">Stop</button>' :
        '<button class="btn primary" data-ra="hunt">Hunt</button>') + '</div>' +
      '<div class="row"><div class="field"><label>How much to pull and keep</label><select id="h-mode">' +
      '<option value="default"' + (all ? '' : ' selected') + '>Default (2,000 pulled, best 200 kept)</option>' +
      '<option value="all"' + (all ? ' selected' : '') + '>All - no pull or keep limit</option></select>' +
      '<div class="hint small dim">All reads every source until it runs out or the scan budget ends; a full scan can run for an hour.</div></div>' +
      '<div class="field"><label>Export</label><label class="small" style="display:flex;align-items:center;gap:6px">' +
      '<input type="checkbox" id="h-export"' + (exportOn ? ' checked' : '') + '> export the ideal leads after the hunt</label>' +
      '<div class="hint small dim">One CSV per offer in data/hunt_exports.</div></div>' + fullToggle(hunt) + '</div>';
    var t = (hunt && hunt.params && hunt.params.targeting) || null;
    var card = r.card || {};
    var buyer = (t && t.buyer_role) || card.buyer_role || '';
    var cases = (t && t.use_cases) || [];
    var pains = (t && t.pains) || card.pain_signals || [];
    var source = (t && t.source) || '';
    var sig = (t && t.signals) || (card.targeting && card.targeting.signals) || null;
    var chips = [];
    if (buyer) chips.push('buys: ' + h(buyer));
    if (cases.length) chips.push('use cases: ' + h(cases.slice(0, 3).join(', ')));
    if (pains.length) chips.push('pains: ' + h(pains.slice(0, 3).join(', ')));
    if (source) chips.push('from the read of ' + h(source));
    if (sig && sig.total) {
      var kindOrder = ['ads', 'meta_advertiser', 'hiring', 'profile', 'change', 'new_domain'];
      var sigBits = kindOrder.filter(function (k) { return sig.kinds && sig.kinds[k]; }).slice(0, 3)
        .map(function (k) { return k + ' ' + num(sig.kinds[k]); });
      chips.push(h('job results ' + num(sig.total) + (sigBits.length ? ': ' + sigBits.join(', ') : '')));
    }
    html += '<div class="small dim" style="margin:-4px 0 10px">' + (chips.length ? 'Targets ' + chips.join(' &middot; ') :
      'Targets the card only. Run the Assistant on this offer\'s site to add who it sells to.') + '</div>';
    if (run.running) {
      html += '<div class="small" id="hunt-phase">' + h(run.phase || 'starting...') + '</div>' +
        '<div class="progress"><div class="fill" id="hunt-progress" style="width:' + raPct(run.progress) + '%"></div></div>' +
        (mine ? '' : '<div class="small dim mt">Another offer\'s hunt is running.</div>');
    }
    if (hunt) {
      html += '<div class="bars mt">' + (hunt.stages || []).map(function (s, i) {
        var top = (hunt.stages[0] || [0, 0, 1])[2] || 1;
        return '<div class="bar-row"><span>' + h(s[1]) + '</span><div class="bar-track"><div class="bar-fill" style="width:' +
          Math.max(2, Math.round(100 * s[2] / top)) + '%;height:100%;background:' + (i >= 4 ? 'var(--green)' : 'var(--accent)') +
          '"></div></div><span class="right">' + num(s[2]) + '</span></div>';
      }).join('') + '</div>';
      var dropped = Object.keys(hunt.dropped || {}).sort(function (a, b) { return hunt.dropped[b] - hunt.dropped[a]; });
      if (dropped.length) {
        html += '<div class="small dim mt">Left out: ' + dropped.slice(0, 6).map(function (k) {
          return h(k) + ' (' + num(hunt.dropped[k]) + ')';
        }).join(' · ') + '</div>';
      }
      if (hunt.note) html += '<div class="callout mt">' + h(hunt.note) + '</div>';
      html += '<div class="small dim mt">' + h(hunt.status) + ' · ' + fmtWhen(hunt.ts) +
        (hunt.sources ? ' · from signals ' + num(hunt.sources.signals || 0) + ', leads ' + num(hunt.sources.leads || 0) +
          ', catalogue ' + num(hunt.sources.catalogue || 0) : '') + '</div>';
    } else if (!run.running) {
      html += '<div class="small dim">No hunt for this offer yet. The hunt reads your signals, your leads and the ' +
        'domain catalogue, keeps the companies that pass the card and can receive mail, reads the best sites and ' +
        'finds an address. Nothing is sent.</div>';
    }
    var fresh = r.fresh || [];
    html += '<div class="card-head mt" style="margin-top:16px"><h2 style="font-size:14px">Fresh triggers</h2>' +
      '<span class="small dim">&nbsp;last 3 days, fitting this offer</span></div>';
    html += fresh.length ? '<div class="list">' + fresh.map(function (f) {
      return '<div class="list-item" style="padding:6px 0"><div class="grow"><strong>' + h(f.company || f.domain) + '</strong> ' +
        '<span class="badge violet">' + h(f.kind) + '</span><div class="t-sub">' + h(f.title) + ' · ' + fmtWhen(f.ts) + '</div></div></div>';
    }).join('') + '</div>' : '<div class="small dim">None right now - the daily jobs in Automation feed these.</div>';
    return html + '</div>';
  }

  function radarRowsHtml(r) {
    var hunt = r.hunt;
    if (!hunt || !(hunt.rows || []).length) return '';
    var rows = hunt.rows.filter(function (x) {
      if (RA.filter === 'pass') return x.pass && !x.approved && !x.skipped;
      if (RA.filter === 'approved') return x.approved;
      if (RA.filter === 'blocked') return !x.pass;
      return !x.skipped;
    });
    var waiting = hunt.rows.filter(function (x) {
      return x.pass && x.email && !x.approved && !x.skipped && (x.email_confidence || 0) >= (r.approve_min || 30);
    }).length;
    var filters = [['all', 'All'], ['pass', 'Passing'], ['approved', 'Approved'], ['blocked', 'Blocked']].map(function (f) {
      return '<button class="btn sm' + (RA.filter === f[0] ? ' primary' : ' ghost') + '" data-ra="filter" data-f="' + f[0] + '">' + f[1] + '</button>';
    }).join('');
    var html = '<div class="card mt" style="margin-top:14px;padding:0"><div class="toolbar" style="padding:12px 14px;margin:0;border-bottom:1px solid var(--line);flex-wrap:wrap;gap:8px">' +
      '<h2 style="margin:0;font-size:15px"><span class="step-chip">3</span>Best companies from the hunt</h2>' + filters + '<div class="spacer"></div>' +
      '<span class="small dim">' + num(waiting) + ' ready (passing, address &ge; ' + (r.approve_min || 30) + '%)</span>' +
      '<input id="ra-top" type="number" min="1" max="500" value="' + Math.min(25, Math.max(1, waiting)) + '" style="width:70px">' +
      '<button class="btn sm primary" data-ra="approve-top"' + (waiting ? '' : ' disabled') + '>Approve top</button></div>';
    html += '<div class="table-wrap"><table class="campaigns"><thead><tr><th>Company</th><th style="width:150px">Score</th>' +
      '<th>Address</th><th>Why now</th><th style="width:170px"></th></tr></thead><tbody>';
    html += rows.slice(0, RA.tableLimit).map(function (x) {
      var open = RA.open[x.domain];
      var status = x.approved ? '<span class="badge green">approved</span>' :
        (!x.pass ? '<span class="badge red" title="' + h((x.blockers || []).join('; ')) + '">blocked</span>' : '');
      var row = '<tr><td><strong>' + h(x.name || x.domain) + '</strong> ' + status + (x.fresh ? ' <span class="badge violet">fresh</span>' : '') +
        '<div class="t-sub"><a href="https://' + h(x.domain) + '" target="_blank" rel="noopener">' + h(x.domain) + '</a>' +
        [x.industry, x.country, x.size].filter(Boolean).map(function (v) { return ' · ' + h(v); }).join('') + '</div></td>' +
        '<td><div style="display:flex;align-items:center;gap:8px"><strong style="font-size:17px">' + Math.round(x.rank || 0) +
        '</strong><div style="flex:1;display:grid;gap:3px" title="fit ' + raPct(x.fit) + ' · pain ' + raPct(x.pain) +
        ' · timing ' + raPct(x.timing) + ' · pay ' + raPct(x.pay) + '">' + raBar(x.fit) + raBar(x.pain, 'var(--red)') +
        raBar(x.timing, 'var(--amber)') + raBar(x.pay, 'var(--green)') + '</div></div></td>' +
        '<td>' + (x.email ? h(x.email) + ' ' + raConf(x.email_confidence) + '<div class="t-sub">' + h(x.email_note || '') + '</div>'
          : '<span class="small dim">no address found</span>') + '</td>' +
        '<td class="small">' + h(x.why || '') + '</td>' +
        '<td class="nowrap right"><button class="btn sm ghost" data-ra="why" data-d="' + h(x.domain) + '">' + (open ? 'Less' : 'Why?') + '</button>' +
        (x.approved ? '' : (x.email ? ' <button class="btn sm" data-ra="approve" data-d="' + h(x.domain) + '">Approve</button>' : '') +
          ' <button class="btn sm ghost" data-ra="skip" data-d="' + h(x.domain) + '" title="Hide from this hunt">Skip</button>') +
        '</td></tr>';
      if (open) {
        var site = x.site || {};
        var q = site.qualify || {};
        row += '<tr><td colspan="5" style="background:var(--panel-2)"><div class="grid cols-2 small" style="gap:18px">' +
          '<div><div><b>Opening angle:</b> ' + h(x.angle || '—') + '</div>' +
          '<div class="mt"><b>Fit</b> ' + raPct(x.fit) + ' · <b>Pain</b> ' + raPct(x.pain) + ' · <b>Timing</b> ' + raPct(x.timing) +
          ' · <b>Can pay</b> ' + raPct(x.pay) + ' · strict score ' + (x.score || 0) + '</div>' +
          ((x.blockers || []).length ? '<div class="mt" style="color:var(--red)"><b>Blocked:</b> ' + h(x.blockers.join('; ')) + '</div>' : '') +
          '<div class="mt"><b>Tools seen:</b> ' + h((x.tools || []).join(', ') || '—') + '</div>' +
          (q.reason ? '<div class="mt"><b>Buying signal:</b> ' + h(q.reason) + ' (' + h(q.verdict || '') + ')</div>' : '') +
          ((x.evidence || []).length ? '<div class="mt"><b>Findings:</b> ' + x.evidence.map(function (e) {
            return h(e.kind) + ': ' + h(e.title); }).join(' · ') + '</div>' : '') + '</div>' +
          '<div><div><b>' + h(site.title || 'Site') + '</b></div><div class="muted">' + h(site.description || '') + '</div>' +
          '<div class="dim mt" style="max-height:110px;overflow:auto">' + h((site.text || x.description || '').slice(0, 700)) + '</div>' +
          (x.approved ? '' : '<div class="mt"><button class="btn sm ghost" data-ra="never" data-d="' + h(x.domain) +
            '">Never contact this domain</button></div>') + '</div></div></td></tr>';
      }
      return row;
    }).join('');
    html += '</tbody></table></div>';
    if (rows.length > RA.tableLimit) {
      html += '<div style="padding:10px 14px"><button class="btn sm ghost" data-ra="more">Show ' +
        Math.min(60, rows.length - RA.tableLimit) + ' more</button></div>';
    }
    return html + '</div>';
  }

  function paintLive() {
    var box = $('#ra-live');
    if (!box || !RA.live) return;
    var L = RA.live;
    box.innerHTML = '<div class="card mt" style="margin-top:14px"><div class="card-head"><h2>Scored from your signals</h2>' +
      '<span class="small dim">&nbsp;' + num(L.total) + ' with a score · ' + num(L.blocked) + ' blocked by the card</span>' +
      '<div class="spacer"></div><button class="btn sm ghost" data-ra="live-close">Close</button></div>' +
      (L.rows.length ? '<div class="list">' + L.rows.slice(0, 30).map(function (x) {
        return '<div class="list-item"><div class="grow"><strong>' + h(x.name || x.domain) + '</strong> <span class="badge blue">' +
          x.score + '</span><div class="t-sub">' + h(x.domain) + ' · ' + h(x.why) + '</div></div></div>';
      }).join('') + '</div>' : '<div class="small dim">Nothing your feeds found scores above zero for this card yet. Run a Hunt - it also reads sites.</div>') +
      '</div>';
  }

  // ------------------------------------------------------------------ radar: actions
  function cardFromForm() {
    if (!$('#c-category')) return null;
    return {
      category: $('#c-category').value, buyer_role: $('#c-buyer').value, problem: $('#c-problem').value,
      price: Number($('#c-price').value || 0), min_size: $('#c-size').value, language: $('#c-language').value,
      countries: raSplit($('#c-countries').value, ','), industries: raSplit($('#c-industries').value, ','),
      keywords: raSplit($('#c-keywords').value, ','), must_have: raSplit($('#c-must').value, '\n'),
      disqualify: raSplit($('#c-out').value, '\n'), competitors: raSplit($('#c-competitors').value, ','),
      complements: raSplit($('#c-complements').value, ','), pain_signals: raSplit($('#c-pain').value, ','),
      solved_by: raSplit($('#c-solved').value, ',')
    };
  }
  function weightsFromForm() {
    var w = {};
    ['fit', 'pain', 'timing', 'pay'].forEach(function (k) { var el = $('#w-' + k); w[k] = el ? Number(el.value) : 1; });
    return w;
  }
  function saveCard() {
    var card = cardFromForm();
    if (!card) return Promise.resolve({ ok: true, skipped: true });
    return call('/api/radar/card', { offer_id: RA.offerId, card: card, weights: weightsFromForm() });
  }

  RA_ACTIONS['save-card'] = function (b) {
    b.disabled = true;
    saveCard().then(function (res) {
      b.disabled = false;
      if (!res.ok) return toast(res.error, 'err');
      toast('Card saved'); radarLoad(true);
    });
  };
  RA_ACTIONS.hunt = function (b) {
    b.disabled = true;
    saveCard().then(function () {
    var all = $('#h-mode') && $('#h-mode').value === 'all';
    return call('/api/radar/hunt', { offer_id: RA.offerId, pull: all ? 'all' : 2000,
                                       keep: all ? 'all' : 200,
                                       full: !!($('#h-full') && $('#h-full').checked),
                                       auto_export: !!($('#h-export') && $('#h-export').checked) });
    }).then(function (res) {
      b.disabled = false;
      if (!res.ok) return toast(res.error, 'err');
      toast('Hunting - you can leave this page, it keeps going'); radarLoad(true);
    });
  };
  RA_ACTIONS.stop = function () { call('/api/radar/stop', {}).then(function () { toast('Stopping after the current step'); }); };
  RA_ACTIONS.filter = function (b) { RA.filter = b.dataset.f; RA.tableLimit = 60; paintRadar(); };
  RA_ACTIONS.more = function () { RA.tableLimit += 60; paintRadar(); };
  RA_ACTIONS.why = function (b) { RA.open[b.dataset.d] = !RA.open[b.dataset.d]; var y = window.scrollY; paintRadar(); window.scrollTo(0, y); };
  RA_ACTIONS.approve = function (b) {
    var row = (RA.radar.hunt.rows || []).filter(function (x) { return x.domain === b.dataset.d; })[0] || {};
    if ((row.email_confidence || 0) < (RA.radar.approve_min || 30) &&
        !window.confirm('The address ' + row.email + ' is only ' + (row.email_confidence || 0) + '% sure. Approve anyway?')) return;
    b.disabled = true;
    call('/api/radar/approve', { hunt_id: RA.radar.hunt.id, domains: [b.dataset.d], allow_low: true }).then(function (res) {
      if (!res.ok) { b.disabled = false; return toast(res.error, 'err'); }
      if (res.errors && res.errors.length) toast(res.errors[0], 'err'); else toast('Approved - it joins the territory');
      radarLoad(true);
    });
  };
  RA_ACTIONS['approve-top'] = function (b) {
    b.disabled = true;
    call('/api/radar/approve', { hunt_id: RA.radar.hunt.id, top: Number($('#ra-top').value || 25) }).then(function (res) {
      b.disabled = false;
      if (!res.ok) return toast(res.error, 'err');
      toast('Approved ' + res.approved + (res.skipped_low_confidence ? ' · ' + res.skipped_low_confidence + ' skipped (unsure address)' : ''));
      radarLoad(true);
    });
  };
  RA_ACTIONS.skip = function (b) {
    call('/api/radar/skip', { hunt_id: RA.radar.hunt.id, domain: b.dataset.d }).then(function () { radarLoad(true); });
  };
  RA_ACTIONS.never = function (b) {
    if (!window.confirm('Never contact ' + b.dataset.d + ' from the agents?')) return;
    call('/api/radar/skip', { hunt_id: RA.radar.hunt.id, domain: b.dataset.d, never: true }).then(function () {
      toast('Blocked ' + b.dataset.d); radarLoad(true);
    });
  };
  RA_ACTIONS.live = function (b) {
    b.disabled = true;
    call('/api/radar/live?offer_id=' + RA.offerId).then(function (res) {
      b.disabled = false;
      if (!res.ok) return toast(res.error, 'err');
      RA.live = res; paintLive();
    });
  };
  RA_ACTIONS['live-close'] = function () { RA.live = null; var box = $('#ra-live'); if (box) box.innerHTML = ''; };
  RA_ACTIONS['new-offer'] = function () {
    openModal({
      title: 'New offer', wide: true,
      subtitle: 'The offer you sell. Radar builds its card and hunts the companies that fit.',
      body: '<div class="row"><div class="field"><label>Name</label><input type="text" id="no-name" placeholder="Bookkeeping for dental clinics"></div>' +
        '<div class="field"><label>Your website or offer page (optional)</label>' +
        '<div class="row" style="gap:8px;align-items:center"><input type="text" id="no-link" style="flex:1" placeholder="https://your-company.com">' +
        '<button class="btn sm" type="button" id="no-read" title="Open this page and fill the fields below from it">Read the website</button></div>' +
        '<div class="hint small dim" id="no-read-status"></div></div>' +
        '<div class="field"><label>The offer</label><textarea id="no-text" rows="9" placeholder="What it is, the problem it solves, who buys it, the price.\n' +
        'Must have: runs paid ads.\nOut: agencies and freelancers.\nCompetitors: Triple Whale, Northbeam.\n' +
        'Countries: United States, United Kingdom.\nIndustries: ecommerce, supplements.\nPrice $230 per month."></textarea>' +
        '<div class="hint">Lines starting with <b>Must</b>, <b>Out:</b>, <b>Competitors:</b>, <b>Countries:</b>, <b>Industries:</b> and a price are picked into the card. You can analyse it with AI and edit it after.</div></div>',
      footer: '<button class="btn" data-close>Cancel</button><button class="btn primary" id="no-save">Create offer and card</button>',
      onMount: function (root) {
        var readBtn = $('#no-read', root);
        if (readBtn) readBtn.onclick = function () {
          var url = ($('#no-link', root).value || '').trim();
          if (!url) return toast('Paste the website first', 'err');
          var label = readBtn.textContent;
          readBtn.disabled = true; readBtn.textContent = 'Reading...';
          call('/api/offer/read', { url: url }).then(function (r) {
            readBtn.disabled = false; readBtn.textContent = label;
            if (!r.ok) return toast(r.error || 'Could not read that page', 'err');
            var f = r.fields || {};
            var filled = [];
            var nameEl = $('#no-name', root);
            if (nameEl && !nameEl.value.trim() && f.name) { nameEl.value = f.name; filled.push('name'); }
            var textEl = $('#no-text', root);
            if (textEl && !textEl.value.trim()) {
              var lines = [];
              if (f.description) lines.push(f.description);
              if (f.keywords) lines.push('Keywords: ' + f.keywords);
              if (f.price) lines.push('Price $' + f.price + ' per month');
              if (lines.length) { textEl.value = lines.join('\n\n'); filled.push('the offer text'); }
            }
            var status = $('#no-read-status', root);
            if (status) status.textContent = filled.length
              ? 'Read ' + (r.url || url) + ' into: ' + filled.join(', ') + '. Check it, then create the offer.'
              : 'Read the page, but those fields already had text.';
            toast(filled.length ? 'Filled from the page' : 'Nothing new to fill');
          }).catch(function () {
            readBtn.disabled = false; readBtn.textContent = label;
            toast('Could not reach the app', 'err');
          });
        };
        $('#no-save', root).onclick = function () {
          var btn = this; btn.disabled = true;
          call('/api/radar/offer', { name: $('#no-name').value, affiliate_url: $('#no-link').value, text: $('#no-text').value })
            .then(function (res) {
              btn.disabled = false;
              if (!res.ok) return toast(res.error, 'err');
              closeModal(); RA.offerId = res.offer_id; RA.ai = null; RA.aiMatches = null; RA.aiText = '';
              toast('Offer created - analyse it, then Hunt');
              refresh(); radarLoad();
            });
        };
      }
    });
  };
  function radarOfferIdOf(b) {
    return Number((b && b.dataset && b.dataset.offerId) || RA.offerId || 0);
  }
  RA_ACTIONS['edit-offer'] = function (b) {
    var id = radarOfferIdOf(b);
    if (!id) return toast('Pick an offer first', 'err');
    radarOfferModal();
  };
  RA_ACTIONS['delete-offer'] = function (b) {
    var id = radarOfferIdOf(b);
    var o = radarOffersOf(RA.radar).filter(function (x) { return x.id === id; })[0];
    if (!o) return toast('Pick an offer first', 'err');
    if (!confirm('Delete the offer "' + o.name + '"?\n\nThis removes the offer and its connections.')) return;
    call('/api/offer/delete', { id: id }).then(function (res) {
      if (!res.ok) return toast(res.error, 'err');
      toast('Deleted: ' + o.name);
      if (RA.offerId === id) { RA.offerId = 0; RA.ai = null; RA.aiMatches = null; RA.live = null; }
      radarLoad(true); refresh();
    });
  };
  RA_ACTIONS['match-leads'] = function () {
    if (!RA.offerId) return toast('Pick an offer first', 'err');
    offerMatches(RA.offerId);
  };
  RA_ACTIONS['find-leads'] = function () {
    var offers = radarOffersOf(RA.radar);
    var o = offers.filter(function (x) { return x.id === RA.offerId; })[0] || (RA.radar && RA.radar.offer);
    if (!o || !o.name) return toast('Pick an offer first', 'err');
    state.find.offer = o.name;
    state.find.domain = '';
    state.find.brief = { offer: o.name, industries: [], keywords: [], roles: [], size: '', country: '' };
    state.find.items = []; state.find.total = 0; state.find.offset = 0;
    state.find.searched = false; state.find.error = '';
    go('find');
    actions['find-search']();
  };
  RA_ACTIONS.analyze = function (b) {
    RA.aiText = ($('#ra-ai-text') || {}).value || '';
    RA.aiUrl = ($('#ra-ai-url') || {}).value || '';
    RA.aiOpen = true;
    if (!RA.aiText.trim() && !RA.aiUrl.trim()) return toast('Paste the offer or a website first', 'err');
    b.disabled = true;
    call('/api/match', { text: RA.aiText, url: RA.aiUrl, limit: 5 }).then(function (res) {
      b.disabled = false;
      if (!res.ok) return toast(res.error, 'err');
      RA.ai = res.profile || null;
      RA.aiMatches = res.matches || [];
      var out = $('#ra-ai-out');
      if (out) out.innerHTML = aiResultHtml();
      paintRadar();
    });
  };
  RA_ACTIONS['apply-ai'] = function () {
    if (!RA.ai) return toast('Analyze the offer first', 'err');
    var kws = (RA.ai.keywords || []).slice(0, 15);
    if ($('#c-keywords')) {
      var have = raSplit($('#c-keywords').value, ',');
      var haveLower = have.map(function (x) { return x.toLowerCase(); });
      kws.forEach(function (k) {
        if (haveLower.indexOf(k.toLowerCase()) < 0) { have.push(k); haveLower.push(k.toLowerCase()); }
      });
      $('#c-keywords').value = have.join(', ');
    }
    if ($('#c-industries') && RA.ai.industry) {
      var inds = raSplit($('#c-industries').value, ',');
      var indsLower = inds.map(function (x) { return x.toLowerCase(); });
      if (indsLower.indexOf(RA.ai.industry.toLowerCase()) < 0) inds.push(RA.ai.industry);
      $('#c-industries').value = inds.join(', ');
    }
    if ($('#c-buyer') && !$('#c-buyer').value && RA.ai.segment) $('#c-buyer').value = RA.ai.segment;
    saveCard().then(function (res) {
      if (!res.ok) return toast(res.error, 'err');
      toast('Card updated from the AI profile'); RA.aiOpen = true; radarLoad(true);
    });
  };

  RA_ACTIONS.assist = function (b) {
    var input = $('#ra-assist-url');
    var url = ((input && input.value) || '').trim();
    if (!url) { toast('Paste a link first', 'err'); return; }
    RA.assistUrl = url;
    RA.assisting = true; RA.assistAt = 0;
    var log = $('#ra-assist-log');
    if (log) log.innerHTML = raLogHtml(RA_ASSIST_STEPS, true, 0);
    if (b) { b.disabled = true; b.innerHTML = '<span class="spin"></span>'; }
    var tick = setInterval(function () {
      if (!RA.assisting) return;
      RA.assistAt = Math.min(RA_ASSIST_STEPS.length - 1, (RA.assistAt || 0) + 1);
      var live = $('#ra-assist-log');
      if (live) live.innerHTML = raLogHtml(RA_ASSIST_STEPS, true, RA.assistAt);
    }, 1200);
    var y = window.scrollY;
    call('/api/radar/assistant', { url: url, offer_id: RA.offerId || 0 }).then(function (res) {
      clearInterval(tick);
      RA.assisting = false;
      if (!res.ok) {
        var box = $('#ra-assist-log');
        if (box) box.innerHTML = '<div class="small" style="color:var(--red)">' +
          h(res.error || 'Could not read that link') + '</div>';
        if (b) { b.disabled = false; b.textContent = 'Read the business'; }
        toast(res.error || 'Could not read that link', 'err');
        return;
      }
      RA.brief = res;
      paintRadar();
      window.scrollTo(0, y);
      if (res.saved) radarLoad(true);
      if (res.saved) toast('Read ' + res.host + ' and saved it to this offer');
      else if (RA.offerId) toast('Read ' + res.host + ' - it could not be saved');
      else toast('Read ' + res.host + ' - pick an offer to save it');
    }).catch(function () {
      clearInterval(tick);
      RA.assisting = false;
      if (b) { b.disabled = false; b.textContent = 'Read the business'; }
      var box = $('#ra-assist-log');
      if (box) box.innerHTML = '<div class="small" style="color:var(--red)">The app did not answer. ' +
        'Is it still starting?</div>';
    });
  };

  RA_ACTIONS['assist-close'] = function () { RA.brief = null; paintRadar(); };

  RA_ACTIONS['copy-brief'] = function (b) {
    var idea = ((RA.brief || {}).ideas || [])[Number(b.dataset.i)] || {};
    var brief = idea.brief || {};
    var text = 'Subject: ' + (brief.subject || '') + '\n\n' + (brief.body || '');
    if (navigator.clipboard) navigator.clipboard.writeText(text);
    toast('Copied the brief');
  };

  RA_ACTIONS['copy-email'] = function (b) {
    var hunt = RA.radar && RA.radar.hunt;
    var withMail = (((hunt || {}).rows) || []).filter(function (x) { return x.email; });
    var row = withMail[Number(b.dataset.i)];
    if (!row) return toast('That row is gone - hunt again', 'err');
    var draft = raEmailDraft(row);
    var text = 'Subject: ' + draft.subject + '\n\n' + draft.body;
    if (navigator.clipboard) navigator.clipboard.writeText(text);
    toast('Copied the email for ' + (row.name || row.domain));
  };

  // ------------------------------------------------------------------ army: data
  function armyLoad(keepScroll) {
    var y = window.scrollY;
    return Promise.all([call('/api/army/state'), call('/api/army/drafts?status=pending'), call('/api/army/turn_all/status')]).then(function (res) {
      if (!res[0].ok) { toast(res[0].error || 'Agents did not load', 'err'); return; }
      RA.army = res[0];
      RA.army.writeBatch = res[2];
      RA.drafts = res[1].ok ? res[1].drafts : [];
      if (state.view === 'army') {
        paintArmy();
        if (keepScroll) window.scrollTo(0, y);
      }
    });
  }

  function viewArmy() {
    setTimeout(function () { if (RA.army) paintArmy(); armyLoad(true); }, 10);
    clearInterval(RA.armyPoll);
    RA.armyPoll = setInterval(function () {
      if (state.view !== 'army') { clearInterval(RA.armyPoll); return; }
      if (document.activeElement && /TEXTAREA|INPUT|SELECT/.test(document.activeElement.tagName)) return;
      armyLoad(true);
    }, 10000);
    return '<div id="army-root"><div class="empty"><p>Loading agents...</p></div></div>';
  }

  // ------------------------------------------------------------------ agents: paint
  function armyCounts(A) {
    var c = { active: 0, training: 0, paused: 0, benched: 0, sentToday: 0, queue: 0, owned: 0,
              unassigned: 0, drafts: 0, sent: 0, replies: 0, positives: 0 };
    (A.soldiers || []).forEach(function (s) {
      c[s.state] = (c[s.state] || 0) + 1;
      var en = s.energy || {}; var t = s.totals || {};
      c.sentToday += Number(en.used || 0);
      c.queue += Number(s.queue || 0);
      c.owned += Number(s.owned || 0);
      c.drafts += Number(s.drafts || 0);
      c.sent += Number(t.sent || 0);
      c.replies += Number(t.replies || 0);
      c.positives += Number(t.positives || 0);
    });
    (A.offers || []).forEach(function (o) { c.unassigned += Number(o.unassigned || 0); });
    return c;
  }

  function paintArmy() {
    var root = $('#army-root');
    if (!root) return;
    var A = RA.army;
    A.offers = A.offers || [];
    var c = armyCounts(A);
    var working = c.active + c.training;
    var states = [];
    if (c.paused) states.push(num(c.paused) + ' paused');
    if (c.benched) states.push(num(c.benched) + ' benched');
    if (c.training) states.push(num(c.training) + ' learning');
    var html = pageHead('Agents', 'Each agent owns one mailbox and one offer. It works only its own leads and writes one personal email per company from what their website says.',
      '<button class="btn" data-ra="recruit">+ New agent</button>' +
      '<button class="btn" data-ra="turn-all"' + (A.writeBatch && A.writeBatch.running ? ' disabled' : '') + '>Write for all</button>' +
      '<button class="btn" data-ra="draft-refresh">Refresh drafts</button>' +
      '<button class="btn ghost" data-ra="pause-all">Pause all</button>' +
      '<button class="btn ghost" data-ra="resume-all">Resume all</button>');
    if (!A.mailboxes.length) {
      html += '<div class="callout"><strong>No mailbox yet.</strong> Every agent needs its own inbox. ' +
        '<a href="#mailboxes">Add mailboxes</a> - or sync your Manyreach senders in Settings - then come back.</div>';
    }
    if (!A.offers.length) {
      html += '<div class="callout"><strong>No offer yet.</strong> <a href="#radar">Paste one on the Radar</a> - agents sell offers.</div>';
    }
    html += '<div class="card" id="desk-card" style="margin-bottom:14px">' +
      '<div class="small dim">Reading the desks...</div></div>';
    setTimeout(loadDesks, 20);
    html += '<div class="grid cols-4">' +
      '<div class="card tight kpi"><div class="label">Agents</div><div class="value">' + num(working) + '</div>' +
      '<div class="delta">' + (states.length ? states.join(' · ') : 'all working') + '</div></div>' +
      '<div class="card tight kpi"><div class="label">Leads waiting</div><div class="value">' + num(c.queue + c.unassigned) + '</div>' +
      '<div class="delta">' + num(c.queue) + ' assigned · ' + num(c.unassigned) + ' unassigned</div></div>' +
      '<div class="card tight kpi"><div class="label">Drafts waiting</div><div class="value">' + num(A.drafts_pending) + '</div>' +
      '<div class="delta">' + num(A.drafts_approved) + ' approved in the send queue</div></div>' +
      '<div class="card tight kpi"><div class="label">Sent today</div><div class="value">' + num(c.sentToday) + '</div>' +
      '<div class="delta">' + num(c.sent) + ' all time · ' + num(c.replies) + ' replies · ' + num(c.positives) + ' positive</div></div>' +
      '</div>';
    var tick = Math.max(1, Number((A.settings || {}).tick_minutes || 5));
    var perDay = Math.floor(600 / tick);
    var ceiling = (A.mailboxes || []).filter(function (m) { return m.active; }).reduce(function (a, m) {
      return a + Number(m.daily_limit || 0);
    }, 0);
    html += '<div class="callout" style="margin-top:14px"><strong>Sending pace.</strong> The team sends 1 email every ' + num(tick) +
      ' min inside the sending window - about <b>' + num(perDay) + '/day</b> for the whole team. The mailboxes allow <b>' + num(ceiling) +
      '/day</b>.' + (perDay < ceiling ? ' The tick is the bottleneck, not the mailboxes.' : '') + '</div>';
    html += armyOfferTableHtml(A);
    html += armyDraftsHtml(A);
    var AV = RA.agentView || (RA.agentView = { offer: 0, q: '', all: false });
    var agents = A.soldiers.filter(function (s) {
      if (AV.offer && s.offer_id !== AV.offer) return false;
      if (AV.q) {
        var hay = ((s.name || '') + ' ' + (s.from_email || '') + ' ' + (s.offer_name || '')).toLowerCase();
        if (hay.indexOf(AV.q.toLowerCase()) < 0) return false;
      }
      return true;
    });
    var shown = AV.all ? agents : agents.slice(0, 24);
    html += '<div class="card-head" style="margin:18px 0 10px"><h2>Agents</h2><span class="small dim">&nbsp;' + num(A.soldiers.length) +
      ' total · ' + num(A.free_mailboxes.length) + ' free mailbox' + (A.free_mailboxes.length === 1 ? '' : 'es') +
      '</span><div class="spacer"></div>' + (A.free_mailboxes.length ? '<button class="btn sm" data-ra="recruit">+ New agent</button>' : '') + '</div>';
    if (!A.soldiers.length) {
      html += '<div class="card"><div class="empty"><div class="big">No agents yet</div><p>' +
        (A.mailboxes.length ? 'Press <b>Add agents</b> to put one on every free mailbox in one click - on one offer, or spread across several.'
          : 'Add a mailbox first.') + '</p>' +
        (A.mailboxes.length && A.offers.length ? '<button class="btn primary" data-ra="deploy">Add agents</button>' : '') + '</div></div>';
    } else {
      html += '<div class="toolbar" style="margin-bottom:10px;gap:8px">' +
        '<select id="agent-offer-filter" style="max-width:260px"><option value="0">All offers</option>' + A.offers.map(function (o) {
          return '<option value="' + o.id + '"' + (AV.offer === o.id ? ' selected' : '') + '>' + h(o.name) + '</option>';
        }).join('') + '</select>' +
        '<input id="agent-search" type="search" placeholder="Search name, mailbox or offer" value="' + h(AV.q) + '" style="max-width:260px">' +
        '<span class="small dim">' + num(agents.length) + ' matching</span><div class="spacer"></div>' +
        (agents.length > 24 ? '<button class="btn sm ghost" data-ra="agent-show-all">' + (AV.all ? 'Show first 24' : 'Show all ' + num(agents.length)) + '</button>' : '') +
        '</div>' +
        '<div class="grid cols-3">' + shown.map(function (s) { return agentCardHtml(s, A); }).join('') + '</div>';
    }
    html += '<details class="card fold mt" style="margin-top:14px"><summary>Writer &amp; sending settings</summary>' +
      '<div class="details-body">' + armyWriterHtml(A) + '</div></details>';
    html += '<details class="fold mt" style="margin-top:14px"><summary class="card">Progress &amp; learning</summary>' +
      '<div class="grid cols-2" style="margin-top:14px;align-items:start">' + armyMissionHtml(A) + armyRanksHtml(A) + '</div>' +
      '<div class="grid cols-2" style="margin-top:14px;align-items:start">' + armyBoardHtml(A) + armyDoctrineHtml(A) + '</div>' +
      '<div style="margin-top:14px">' + armyActivityHtml(A) + '</div></details>';
    root.innerHTML = html;
    var aof = $('#agent-offer-filter');
    if (aof) aof.onchange = function () { RA.agentView.offer = Number(aof.value) || 0; paintArmy(); };
    var asr = $('#agent-search');
    if (asr) asr.onchange = function () { RA.agentView.q = asr.value.trim(); paintArmy(); };
    $$('[data-soldier-offer]').forEach(function (sel) {
      sel.onchange = function () {
        call('/api/army/soldier/save', { id: Number(sel.dataset.soldierOffer), offer_id: Number(sel.value) }).then(function (res) {
          if (!res.ok) return toast(res.error, 'err');
          toast('Offer changed'); armyLoad(true);
        });
      };
    });
    $$('[data-soldier-angle]').forEach(function (sel) {
      sel.onchange = function () {
        call('/api/army/soldier/save', { id: Number(sel.dataset.soldierAngle), angle: sel.value }).then(function (res) {
          if (!res.ok) return toast(res.error, 'err');
          toast(sel.value ? 'Angle locked to ' + sel.value : 'Auto picks the angle'); armyLoad(true);
        });
      };
    });
    $$('[data-army-toggle]').forEach(function (inp) {
      inp.onchange = function () {
        var body = {}; body[inp.dataset.armyToggle] = inp.checked;
        call('/api/army/settings', body).then(function (res) {
          if (!res.ok) return toast(res.error, 'err');
          toast('Saved'); armyLoad(true);
        });
      };
    });
    var wsel = $('#army-writer');
    if (wsel) wsel.onchange = function () {
      call('/api/army/settings', { writer_provider_id: Number(wsel.value) }).then(function () { toast('Writer set'); armyLoad(true); });
    };
  }

  function armyWriterHtml(A) {
    var w = A.writer || {};
    var s = A.settings || {};
    function tog(key, label, hint) {
      return '<label class="check" style="margin:6px 0" title="' + h(hint) + '"><input type="checkbox" data-army-toggle="' + key + '"' +
        (s[key] ? ' checked' : '') + '> ' + label + '</label>';
    }
    var html = '';
    if (s.duckdb_path) html += '<div class="small">Contact source: <code>' + h(s.duckdb_path) + '</code></div>';
    if (w.configured) {
      html += '<div class="small">Messages are written by <b>' + h(w.name) + '</b> <span class="dim">' + h(w.model) + '</span></div>';
      if ((w.providers || []).length > 1) {
        html += '<div class="field mt"><select id="army-writer">' + w.providers.map(function (p) {
          return '<option value="' + p.id + '"' + (p.id === w.provider_id ? ' selected' : '') + '>' + h(p.name) + ' · ' + h(p.model) + '</option>';
        }).join('') + '</select></div>';
      }
    } else {
      html += '<div class="small dim">No AI writer yet - agents fall back to the offer\'s pitch template.</div>';
    }
    if (!w.openrouter) {
      html += '<div class="mt"><div class="field" style="margin-bottom:6px"><label>OpenRouter API key</label>' +
        '<input id="or-key" type="password" placeholder="sk-or-..."></div><div class="field" style="margin-bottom:6px"><label>Model</label>' +
        '<input type="text" id="or-model" value="openai/gpt-4o-mini"></div>' +
        '<button class="btn sm primary" data-ra="openrouter">Connect OpenRouter</button> ' +
        '<a class="small" href="https://openrouter.ai/keys" target="_blank" rel="noopener">get a key</a></div>';
    } else {
      html += '<div class="mt"><button class="btn sm ghost" data-ra="openrouter-model">Change OpenRouter model</button></div>';
    }
    html += '<div class="sep" style="margin:10px 0"></div>' +
      tog('review_first', 'Review every message before it goes out', 'Agents write drafts; you approve them below.') +
      tog('auto', 'Agents work on their own (every ' + (s.tick_minutes || 5) + ' min)', 'Off: agents only move when you press Write next.') +
      tog('include_link', 'Put the offer link in the email', 'Adds the affiliate link and the disclosure under the message.') +
      tog('followups', 'Follow-ups after the first email', 'One follow-up 3 days after an unanswered email.');
    return html;
  }

  function armyMissionHtml(A) {
    var m = A.mission || {};
    var pct = Math.min(100, Math.round(100 * (m.progress || 0) / (m.target || 3)));
    return '<div class="card"><div class="card-head"><h2>Weekly goal</h2><div class="spacer"></div>' +
      '<span class="badge ' + (m.done ? 'green' : 'amber') + '">' + m.xp + ' XP</span></div>' +
      '<div style="font-weight:600">' + h(m.title) + '</div>' +
      '<div class="progress"><div class="fill" style="width:' + pct + '%;background:' + (m.done ? 'var(--green)' : 'var(--amber)') + '"></div></div>' +
      '<div class="small dim mt">' + num(m.progress) + ' / ' + num(m.target) + ' this week' +
      (m.leader ? ' · <b>' + h(m.leader) + '</b> leads with ' + m.leader_count : '') + (m.paid ? ' · paid out' : '') + '</div>' +
      '<div class="grid cols-3 mt" style="gap:8px;margin-top:14px">' +
      '<div class="kpi" style="padding:8px"><div class="label">Drafts</div><div class="value" style="font-size:20px">' + num(A.drafts_pending) + '</div></div>' +
      '<div class="kpi" style="padding:8px"><div class="label">Queued</div><div class="value" style="font-size:20px">' + num(A.drafts_approved) + '</div></div>' +
      '<div class="kpi" style="padding:8px"><div class="label">Unsorted</div><div class="value" style="font-size:20px">' + num(A.unsorted_replies) + '</div></div></div>' +
      (A.unsorted_replies ? '<button class="btn sm ghost mt" data-ra="sort-replies">Sort replies now</button>' : '') +
      '</div>';
  }

  function armyRanksHtml(A) {
    return '<div class="card"><div class="card-head"><h2>Levels</h2><span class="small dim">&nbsp;send 5 · reply 10 · positive 50 XP</span></div>' +
      '<div class="list">' + A.ranks.map(function (r, i) {
        return '<div class="list-item" style="padding:5px 0"><div class="avatar" style="width:26px;height:26px;font-size:11px">' + (i + 1) +
          '</div><div class="grow"><strong>' + h(r.name) + '</strong> <span class="small dim">' + num(r.xp) + ' XP</span>' +
          '<div class="t-sub">' + h(r.unlock) + '</div></div></div>';
      }).join('') + '</div></div>';
  }

  function armyDraftsHtml(A) {
    var batch = A.writeBatch || {};
    var progress = batch.checked == null ? '' :
      '<div class="callout mt">' + (batch.running ? 'Qualifying leads · ' : 'Batch results · ') +
      num(batch.checked) + ' checked · ' + num(batch.drafted) + ' drafted · ' +
      num(batch.held) + ' held for review' + (batch.error ? ' · ' + h(batch.error) : '') + '</div>';
    var list = RA.drafts || [];
    var rejectAll = '<button class="btn sm" data-ra="reject-all">Reject all drafts</button>';
    if (!list.length) {
      return progress + ((A.settings.review_first && A.soldiers.length) ? '<div class="callout mt" style="margin-top:14px">No drafts waiting. ' +
        'Press <b>Write next</b> on an agent (or <b>Write for all</b>) - it picks the best company in its own leads and writes to it. ' + rejectAll + '</div>' : rejectAll);
    }
    return progress + '<div class="card mt" style="margin-top:14px"><div class="card-head"><h2>Drafts to review</h2>' +
      '<span class="small dim">&nbsp;' + num(list.length) + ' drafts · approved ones go out inside the sending window, one gap at a time</span>' +
      '<div class="spacer"></div><button class="btn sm" data-ra="approve-all">Approve all</button>' + rejectAll + '</div>' +
      list.map(function (d) {
        return '<div class="list-item" style="align-items:flex-start;border-top:1px solid var(--line);padding:12px 0">' +
          '<div class="grow"><div><strong>' + h(d.company || d.domain || d.to_email) + '</strong> ' +
          '<span class="badge grey">' + h(d.to_email) + '</span> <span class="badge violet">' + h(d.angle || '') + '</span> ' +
          (d.kind === 'followup' ? '<span class="badge amber">follow-up</span> ' : '') +
          '<span class="small dim">' + h(d.soldier_name || '') + ' · ' + h(d.offer_name || '') + ' · ' + h(d.writer || '') + '</span></div>' +
          (d.why ? '<div class="t-sub">' + h(d.why) + '</div>' : '') +
          '<input type="text" class="mt" data-draft-subject="' + d.id + '" value="' + h(d.subject) + '" style="margin-top:8px;font-weight:600">' +
          '<textarea data-draft-body="' + d.id + '" rows="7" style="margin-top:6px">' + h(d.body) + '</textarea></div>' +
          '<div style="display:flex;flex-direction:column;gap:6px;min-width:150px">' +
          '<button class="btn sm primary" data-ra="draft-send" data-id="' + d.id + '">Send now</button>' +
          '<button class="btn sm" data-ra="draft-approve" data-id="' + d.id + '">Approve (queue)</button>' +
          '<select data-draft-angle="' + d.id + '"><option value="">rewrite as...</option>' + A.angles.map(function (a) {
            return '<option value="' + a + '">' + a + '</option>'; }).join('') + '</select>' +
          '<button class="btn sm ghost" data-ra="draft-rewrite" data-id="' + d.id + '">Rewrite</button>' +
          '<button class="btn sm ghost" data-ra="draft-reject" data-id="' + d.id + '">Reject</button>' +
          '<button class="btn sm ghost" data-ra="draft-never" data-id="' + d.id + '" style="color:var(--red)">Never this company</button></div></div>';
      }).join('') + '</div>';
  }

  function agentCardHtml(s, A) {
    var rk = s.rank || {};
    var en = s.energy || {};
    var hl = s.health || {};
    var t = s.totals || {};
    var st = { training: ['learning', 'blue'], active: ['working', 'green'], paused: ['paused', 'grey'],
               benched: ['benched', 'red'] }[s.state] || [s.state || 'idle', 'grey'];
    var enLeft = Math.max(0, Number(en.limit || 0) - Number(en.used || 0) - Number(en.queued || 0));
    var offerSel = '<select data-soldier-offer="' + s.id + '" style="font-size:12px;padding:4px 6px">' +
      '<option value="0">(no offer)</option>' + A.offers.map(function (o) {
        return '<option value="' + o.id + '"' + (o.id === s.offer_id ? ' selected' : '') + '>' + h(o.name) + '</option>';
      }).join('') + '</select>';
    var angleSel = '<select data-soldier-angle="' + s.id + '" style="font-size:12px;padding:4px 6px"><option value="">angle: auto</option>' +
      A.angles.map(function (a) {
        return '<option value="' + a + '"' + (s.angle_locked && s.angle === a ? ' selected' : '') + '>' + h(a) + '</option>';
      }).join('') + '</select>';
    var action = s.state === 'paused'
      ? '<button class="btn sm" data-ra="sstate" data-id="' + s.id + '" data-state="active">Resume</button>'
      : s.state === 'benched'
        ? '<button class="btn sm" data-ra="sstate" data-id="' + s.id + '" data-state="active">Unbench</button>'
        : '<button class="btn sm ghost" data-ra="sstate" data-id="' + s.id + '" data-state="paused">Pause</button>';
    return '<div class="card"><div class="card-head" style="margin-bottom:8px">' +
      '<div class="avatar" style="background:var(--accent-soft)">' + h((s.name || '?').slice(0, 2).toUpperCase()) + '</div>' +
      '<div style="margin-left:8px;min-width:0"><div style="font-weight:700">' + h(s.name) + '</div>' +
      '<div class="t-sub" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">' + h(s.from_email || s.mailbox_name || 'no mailbox') + '</div></div>' +
      '<div class="spacer"></div><span class="badge ' + st[1] + '">' + h(st[0]) + '</span>' +
      (s.mailbox_active ? '' : ' <span class="badge red">mailbox off</span>') + '</div>' +
      '<div class="small"><b>Offer:</b> ' + h(s.offer_name || 'none') + '</div>' +
      '<div style="display:grid;gap:6px;margin-top:8px">' + offerSel + angleSel + '</div>' +
      '<div class="grid cols-3" style="gap:8px;margin-top:12px">' +
      '<div class="kpi" style="padding:6px 8px"><div class="label">Own leads</div><div class="value" style="font-size:18px">' + num(s.queue) + '</div>' +
      '<div class="delta">' + num(s.owned) + ' owned</div></div>' +
      '<div class="kpi" style="padding:6px 8px"><div class="label">Drafts</div><div class="value" style="font-size:18px">' + num(s.drafts) + '</div>' +
      '<div class="delta">pending</div></div>' +
      '<div class="kpi" style="padding:6px 8px"><div class="label">Today</div><div class="value" style="font-size:18px">' + num(en.used) + '/' + num(en.limit) + '</div>' +
      '<div class="delta">' + (s.mailbox_active ? num(enLeft) + ' left' : 'mailbox off') + '</div></div></div>' +
      '<div class="small dim" style="margin-top:10px">Sent <b style="color:var(--text)">' + num(t.sent || 0) + '</b> · replies <b style="color:var(--text)">' +
      num(t.replies || 0) + '</b> · positive <b style="color:var(--text)">' + num(t.positives || 0) + '</b> · last active ' +
      (s.last_ts ? fmtWhen(s.last_ts) : 'never') + '</div>' +
      '<div class="small dim" style="margin-top:4px">Lv ' + num(rk.level || 1) + ' ' + h(rk.name || '') + ' · ' + num(rk.xp || 0) + ' XP · mailbox ' +
      '<span style="color:' + (hl.status === 'ok' ? 'var(--green)' : hl.status === 'watch' ? 'var(--amber)' : 'var(--red)') + '">' + h(hl.status || '?') + '</span></div>' +
      '<div class="toolbar" style="margin:12px 0 0;gap:6px;flex-wrap:wrap">' +
      '<button class="btn sm primary" data-ra="turn" data-id="' + s.id + '"' + (s.state === 'paused' || s.state === 'benched' || !s.mailbox_id || !s.mailbox_active ? ' disabled' : '') + '>Write next</button>' +
      action +
      '<button class="btn sm ghost" data-ra="edit-soldier" data-id="' + s.id + '">Edit</button>' +
      '<button class="btn sm ghost" data-ra="dismiss" data-id="' + s.id + '">Dismiss</button></div></div>';
  }

  function armyOfferTableHtml(A) {
    var rows = A.offers.map(function (o) {
      var team = A.soldiers.filter(function (s) { return s.offer_id === o.id; });
      var working = team.filter(function (s) { return (s.state === 'active' || s.state === 'training') && s.mailbox_id > 0; }).length;
      var queue = 0, drafts = 0, sent = 0, replies = 0;
      team.forEach(function (s) {
        queue += Number(s.queue || 0); drafts += Number(s.drafts || 0);
        sent += Number((s.totals || {}).sent || 0); replies += Number((s.totals || {}).replies || 0);
      });
      var un = Number(o.unassigned || 0);
      var canBalance = un > 0 && working > 0;
      return '<tr><td><b>' + h(o.name) + '</b></td><td class="right">' + num(team.length) + '</td>' +
        '<td class="right">' + num(queue) + '</td>' +
        '<td class="right">' + num(un) + (canBalance ? ' <button class="btn sm ghost" style="margin-left:6px;padding:2px 8px" data-ra="rebalance" data-id="' + o.id + '">Balance</button>' : '') + '</td>' +
        '<td class="right">' + num(drafts) + '</td><td class="right">' + num(sent) + '</td><td class="right">' + num(replies) + '</td></tr>';
    }).join('');
    return '<div class="card mt" style="margin-top:14px"><div class="card-head"><h2>Leads by offer</h2>' +
      '<span class="small dim">&nbsp;each offer\'s leads stay with its own agents</span><div class="spacer"></div>' +
      '<button class="btn sm ghost" data-ra="rebalance-all">Balance all offers</button></div>' +
      '<table><thead><tr><th>Offer</th><th class="right">Agents</th><th class="right">Assigned leads</th><th class="right">Unassigned</th>' +
      '<th class="right">Drafts</th><th class="right">Sent</th><th class="right">Replies</th></tr></thead><tbody>' +
      (rows || '<tr><td colspan="7" class="dim">No offers yet.</td></tr>') + '</tbody></table></div>';
  }

  function armyBoardHtml(A) {
    return '<div class="card"><div class="card-head"><h2>Leaderboard</h2><span class="small dim">&nbsp;this week</span></div>' +
      (A.leaderboard.length ? '<table><thead><tr><th>#</th><th>Agent</th><th>Level</th><th class="right">Sent</th><th class="right">Replies</th>' +
        '<th class="right">Positive</th><th class="right">XP</th></tr></thead><tbody>' + A.leaderboard.map(function (r, i) {
          return '<tr><td>' + (i + 1) + '</td><td><b>' + h(r.name) + '</b></td><td>' + h(r.rank) + '</td><td class="right">' + num(r.sent) +
            '</td><td class="right">' + num(r.replies) + '</td><td class="right">' + num(r.positives) + '</td><td class="right">' + num(r.week_xp) + '</td></tr>';
        }).join('') + '</tbody></table>' : '<div class="small dim">No sends yet.</div>') + '</div>';
  }

  function armyDoctrineHtml(A) {
    var rows = A.doctrine || [];
    return '<div class="card"><div class="card-head"><h2>What works</h2><span class="small dim">&nbsp;which angle earns replies, per offer · judged after ' +
      A.bandit_min + ' sends each</span></div>' +
      (rows.length ? '<table><thead><tr><th>Offer</th><th>Angle</th><th class="right">Sends</th><th class="right">Replies</th>' +
        '<th class="right">Positive</th><th class="right">Rate</th></tr></thead><tbody>' + rows.map(function (r) {
          return '<tr><td>' + h(r.offer || '') + '</td><td>' + h(r.angle) + (r.ready ? '' : ' <span class="badge grey">learning</span>') +
            '</td><td class="right">' + num(r.sends) + '</td><td class="right">' + num(r.replies) + '</td><td class="right">' + num(r.positives) +
            '</td><td class="right">' + Math.round(r.rate * 1000) / 10 + '%</td></tr>';
        }).join('') + '</tbody></table>' : '<div class="small dim">Every send is counted against its angle (' + A.angles.join(', ') +
        '). Until each has ' + A.bandit_min + ' sends, agents rotate them; after that the best one gets most of the work.</div>') + '</div>';
  }

  function armyActivityHtml(A) {
    var icons = { send: '✉', followup: '↻', drafted: '✎', positive: '★', reply: '↩', not_now: '⏸', unsub: '⊘',
      bounce: '⚠', auto_reply: '⌛', rank: '▲', benched: '⛔', graduated: '🎓', recruited: '+', send_failed: '✕', unbenched: '↑' };
    return '<div class="card mt" style="margin-top:14px"><div class="card-head"><h2>Activity</h2></div>' +
      ((A.events || []).length ? '<div class="list">' + A.events.map(function (e) {
        return '<div class="list-item" style="padding:5px 0"><div style="width:22px;text-align:center">' + (icons[e.kind] || '·') +
          '</div><div class="grow small"><b>' + h(e.soldier_name || 'Team') + '</b> ' + h(e.kind.replace('_', ' ')) +
          (e.angle ? ' <span class="badge grey">' + h(e.angle) + '</span>' : '') + ' <span class="dim">' + h(e.detail || '') + '</span></div>' +
          '<div class="small dim nowrap">' + fmtWhen(e.ts) + '</div></div>';
      }).join('') + '</div>' : '<div class="small dim">Quiet so far.</div>') + '</div>';
  }

  // ------------------------------------------------------------------ army: actions
  function armyAfter(res, okText) {
    if (!res.ok) { toast(res.error || 'That did not work', 'err'); return armyLoad(true); }
    if (okText) toast(okText);
    return armyLoad(true);
  }
  RA_ACTIONS.rebalance = function (b) {
    b.disabled = true;
    call('/api/army/rebalance', { offer_id: Number(b.dataset.id) }).then(function (res) {
      armyAfter(res, res.ok ? 'Moved ' + num(res.moved || 0) + ' leads to this offer\'s agents' : '');
    });
  };
  RA_ACTIONS['agent-show-all'] = function () {
    var AV = RA.agentView || (RA.agentView = { offer: 0, q: '', all: false });
    AV.all = !AV.all;
    paintArmy();
  };
  RA_ACTIONS['rebalance-all'] = function (b) {
    var A = RA.army || {};
    var offers = (A.offers || []).filter(function (o) {
      if (!Number(o.unassigned || 0)) return false;
      return (A.soldiers || []).some(function (s) {
        return s.offer_id === o.id && (s.state === 'active' || s.state === 'training') && s.mailbox_id > 0;
      });
    });
    if (!offers.length) return toast('Every offer already has its leads assigned');
    b.disabled = true; b.textContent = 'Balancing...';
    var moved = 0, failed = '';
    offers.reduce(function (chain, o) {
      return chain.then(function () {
        return call('/api/army/rebalance', { offer_id: o.id }).then(function (res) {
          if (res.ok) moved += Number(res.moved || 0); else failed = res.error || failed;
        });
      });
    }, Promise.resolve()).then(function () {
      b.disabled = false; b.textContent = 'Balance all offers';
      toast('Moved ' + num(moved) + ' leads' + (failed ? ' · ' + failed : ''), failed ? 'err' : '');
      armyLoad(true);
    });
  };
  RA_ACTIONS.openrouter = function (b) {
    var key = ($('#or-key') || {}).value || '';
    if (!key.trim()) return toast('Paste the OpenRouter key first', 'err');
    b.disabled = true;
    call('/api/army/openrouter', { api_key: key, model: ($('#or-model') || {}).value || '' }).then(function (res) {
      b.disabled = false;
      if (res.ok && res.test && !res.test.ok) toast('Saved, but the test failed: ' + res.test.error, 'err');
      armyAfter(res, res.ok && res.test && res.test.ok ? 'OpenRouter connected - agents write with it now' : '');
    });
  };
  RA_ACTIONS['openrouter-model'] = function () {
    var w = RA.army.writer || {};
    openModal({
      title: 'OpenRouter model', subtitle: 'Any model id from openrouter.ai/models, e.g. openai/gpt-4o-mini or anthropic/claude-3.5-haiku.',
      body: '<div class="field"><label>Model</label><input type="text" id="orm" value="' + h(w.model || 'openai/gpt-4o-mini') + '"></div>' +
        '<div class="field"><label>New key (blank keeps the saved one)</label><input id="ork" type="password"></div>',
      footer: '<button class="btn" data-close>Cancel</button><button class="btn primary" id="orm-save">Save &amp; test</button>',
      onMount: function (root) {
        $('#orm-save', root).onclick = function () {
          call('/api/army/openrouter', { api_key: $('#ork').value, model: $('#orm').value }).then(function (res) {
            closeModal();
            if (res.ok && res.test && !res.test.ok) toast('Saved, but the test failed: ' + res.test.error, 'err');
            armyAfter(res, res.ok && res.test && res.test.ok ? 'Model saved and tested' : '');
          });
        };
      }
    });
  };
  RA_ACTIONS.deploy = function () {
    var A = RA.army;
    if (!A.offers.length) return toast('Add an offer on the Radar first', 'err');
    openModal({
      title: 'Add agents', wide: true,
      subtitle: A.free_mailboxes.length + ' free mailbox(es) get an agent each. Tick the offers they should sell.',
      body: '<div class="list">' + A.offers.map(function (o) {
        return '<label class="check list-item" style="padding:6px 0"><input type="checkbox" data-dep-offer="' + o.id + '"' +
          (o.territory ? ' checked' : '') + '> <span class="grow"><b>' + h(o.name) + '</b> <span class="small dim">' + num(o.territory) +
          ' approved companies · ' + num(o.soldiers) + ' agent(s)</span></span></label>';
      }).join('') + '</div>' +
        '<div class="field mt"><label>How</label><select id="dep-mode">' +
        '<option value="spread">Spread across the ticked offers (more agents where the leads are)</option>' +
        '<option value="same">Everyone on the first ticked offer</option></select></div>' +
        '<label class="check"><input type="checkbox" id="dep-reassign"> Also re-assign the agents I already have</label>',
      footer: '<button class="btn" data-close>Cancel</button><button class="btn primary" id="dep-go">Add agents</button>',
      onMount: function (root) {
        $('#dep-go', root).onclick = function () {
          var ids = $$('[data-dep-offer]', root).filter(function (c) { return c.checked; }).map(function (c) { return Number(c.dataset.depOffer); });
          if (!ids.length) return toast('Tick at least one offer', 'err');
          call('/api/army/deploy', { offer_ids: ids, mode: $('#dep-mode').value, reassign: $('#dep-reassign').checked }).then(function (res) {
            closeModal();
            armyAfter(res, res.ok ? 'Added ' + res.created + ' new agent' + (res.reassigned ? ', re-assigned ' + res.reassigned : '') : '');
          });
        };
      }
    });
  };
  function soldierForm(s) {
    var A = RA.army;
    var boxes = s ? A.mailboxes : A.free_mailboxes;
    openModal({
      title: s ? 'Edit ' + s.name : 'New agent',
      body: '<div class="row"><div class="field"><label>Name</label><input type="text" id="sf-name" value="' + h(s ? s.name : '') + '" placeholder="auto"></div>' +
        '<div class="field"><label>Mailbox</label><select id="sf-box"' + (s ? ' disabled' : '') + '>' + boxes.map(function (b) {
          return '<option value="' + b.id + '"' + (s && s.mailbox_id === b.id ? ' selected' : '') + '>' + h(b.name) + ' · ' + h(b.from_email) + '</option>';
        }).join('') + '</select></div></div>' +
        '<div class="row"><div class="field"><label>Offer</label><select id="sf-offer"><option value="0">(none)</option>' + A.offers.map(function (o) {
          return '<option value="' + o.id + '"' + (s && s.offer_id === o.id ? ' selected' : '') + '>' + h(o.name) + '</option>';
        }).join('') + '</select></div>' +
        '<div class="field"><label>Writes in</label><select id="sf-lang">' + [['auto', 'auto (from the company\'s country)'], ['en', 'English'],
          ['sk', 'Slovak'], ['cs', 'Czech'], ['de', 'German'], ['pl', 'Polish'], ['hu', 'Hungarian']].map(function (l) {
          return '<option value="' + l[0] + '"' + ((s ? s.language : 'auto') === l[0] ? ' selected' : '') + '>' + l[1] + '</option>';
        }).join('') + '</select></div></div>' +
        '<div class="field"><label>Persona / voice (optional)</label><textarea id="sf-persona" rows="3" placeholder="Writes like a founder who ran an ecommerce brand; short, dry, no buzzwords.">' +
        h(s ? s.persona : '') + '</textarea></div>',
      footer: '<button class="btn" data-close>Cancel</button><button class="btn primary" id="sf-save">Save</button>',
      onMount: function (root) {
        $('#sf-save', root).onclick = function () {
          var body = { name: $('#sf-name').value, offer_id: Number($('#sf-offer').value), language: $('#sf-lang').value,
                       persona: $('#sf-persona').value };
          if (s) body.id = s.id; else body.mailbox_id = Number($('#sf-box').value);
          call('/api/army/soldier/save', body).then(function (res) { if (res.ok) closeModal(); armyAfter(res, 'Saved'); });
        };
      }
    });
  }
  RA_ACTIONS.recruit = function () {
    if (!RA.army.free_mailboxes.length) return toast('Every mailbox already has an agent. Add a mailbox first.', 'err');
    soldierForm(null);
  };
  RA_ACTIONS['edit-soldier'] = function (b) {
    soldierForm(RA.army.soldiers.filter(function (s) { return s.id === Number(b.dataset.id); })[0]);
  };
  RA_ACTIONS.dismiss = function (b) {
    if (!window.confirm('Dismiss this agent? Its XP is lost, its mailbox is freed and its drafts are dropped.')) return;
    call('/api/army/soldier/delete', { id: Number(b.dataset.id) }).then(function (res) { armyAfter(res, 'Dismissed'); });
  };
  RA_ACTIONS.sstate = function (b) {
    call('/api/army/soldier/state', { id: Number(b.dataset.id), state: b.dataset.state }).then(function (res) { armyAfter(res, 'Done'); });
  };
  RA_ACTIONS['pause-all'] = function () {
    call('/api/army/soldier/state', { everyone: true, state: 'paused' }).then(function (res) { armyAfter(res, 'All agents paused'); });
  };
  RA_ACTIONS['resume-all'] = function () {
    call('/api/army/soldier/state', { everyone: true, state: 'active' }).then(function (res) { armyAfter(res, 'All agents working'); });
  };
  RA_ACTIONS.turn = function (b) {
    b.disabled = true; b.textContent = 'Writing...';
    call('/api/army/turn', { id: Number(b.dataset.id) }).then(function (res) {
      if (res.ok) toast(res.drafted ? 'Draft ready for ' + (res.company || res.to) : 'Sent to ' + res.to);
      armyAfter(res);
    });
  };
  RA_ACTIONS['draft-refresh'] = function () { armyLoad(true); };
  RA_ACTIONS['turn-all'] = function (button) {
    button.disabled = true;
    call('/api/army/turn_all', {}).then(function (res) {
      if (!res.ok) toast(res.error || 'Could not qualify leads', 'err');
      return armyLoad(true);
    }).catch(function () {
      button.disabled = false;
      toast('Could not reach LeadStudio', 'err');
    });
  };
  RA_ACTIONS['sort-replies-inbox'] = function () {
    call('/api/army/replies/sort', {}).then(function (res) {
      if (!res.ok) return toast(res.error, 'err');
      toast('Sorted ' + (res.sorted || 0) + ' replies'); loadInbox(Number(($('#inbox-box') || {}).value || 0));
    });
  };
  RA_ACTIONS['sort-replies'] = function () {
    call('/api/army/replies/sort', {}).then(function (res) { armyAfter(res, 'Sorted ' + (res.sorted || 0) + ' replies'); });
  };
  function draftEdits(id) {
    var s = $('[data-draft-subject="' + id + '"]'); var bd = $('[data-draft-body="' + id + '"]');
    return call('/api/army/draft/update', { id: id, subject: s ? s.value : undefined, body: bd ? bd.value : undefined });
  }
  RA_ACTIONS['draft-send'] = function (b) {
    var id = Number(b.dataset.id); b.disabled = true; b.textContent = 'Sending...';
    draftEdits(id).then(function () { return call('/api/army/draft/send', { id: id }); }).then(function (res) {
      armyAfter(res, res.ok ? 'Sent to ' + res.to : '');
    });
  };
  RA_ACTIONS['draft-approve'] = function (b) {
    var id = Number(b.dataset.id);
    draftEdits(id).then(function () { return call('/api/army/draft/approve', { ids: [id] }); }).then(function (res) {
      armyAfter(res, 'Queued - it goes out in the sending window');
    });
  };
  RA_ACTIONS['reject-all'] = function (button) {
    if (!window.confirm('Reject all unsent drafts, including approved drafts and drafts held for evidence?')) return;
    button.disabled = true;
    call('/api/army/draft/reject-all', {}).then(function (res) {
      armyAfter(res, 'Rejected ' + (res.rejected || 0) + ' drafts');
    }).finally(function () { button.disabled = false; });
  };
  RA_ACTIONS['approve-all'] = function () {
    var ids = (RA.drafts || []).map(function (d) { return d.id; });
    Promise.all(ids.map(draftEdits)).then(function () { return call('/api/army/draft/approve', { all: true }); }).then(function (res) {
      armyAfter(res, 'Queued ' + res.approved + ' - they go out in the sending window');
    });
  };
  RA_ACTIONS['draft-rewrite'] = function (b) {
    var id = Number(b.dataset.id); var sel = $('[data-draft-angle="' + id + '"]');
    b.disabled = true; b.textContent = 'Writing...';
    call('/api/army/draft/rewrite', { id: id, angle: sel ? sel.value : '' }).then(function (res) { armyAfter(res, 'Rewritten'); });
  };
  RA_ACTIONS['draft-reject'] = function (b) {
    call('/api/army/draft/reject', { id: Number(b.dataset.id) }).then(function (res) { armyAfter(res, 'Rejected'); });
  };
  RA_ACTIONS['draft-never'] = function (b) {
    if (!window.confirm('Reject and never contact this company from the agents?')) return;
    call('/api/army/draft/reject', { id: Number(b.dataset.id), never: true }).then(function (res) { armyAfter(res, 'Blocked'); });
  };

  // ------------------------------------------------------------------ inbox: reply classes
  var REPLY_CLASS_BADGE = { positive: 'green', not_now: 'amber', unsub: 'red', bounce: 'red', auto_reply: 'grey', reply: 'blue' };
  function replyClassBadge(r) {
    var c = r['class'] || (r.is_bounce ? 'bounce' : '');
    if (!c) return '<span class="badge grey" title="Not sorted yet">unsorted</span>';
    return '<span class="badge ' + (REPLY_CLASS_BADGE[c] || 'grey') + '">' + h(c.replace('_', ' ')) + '</span>';
  }
  function replyClassSelect(r) {
    var c = r['class'] || '';
    return '<select data-reply-class="' + r.id + '" style="font-size:12px;padding:3px 6px;max-width:130px" title="Correct the sorting">' +
      ['', 'positive', 'not_now', 'reply', 'auto_reply', 'unsub', 'bounce'].map(function (k) {
        return '<option value="' + k + '"' + (k === c ? ' selected' : '') + '>' + (k ? k.replace('_', ' ') : 'sort as...') + '</option>';
      }).join('') + '</select>';
  }

  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-ra]');
    if (t && RA_ACTIONS[t.dataset.ra] && !t.disabled) { e.preventDefault(); RA_ACTIONS[t.dataset.ra](t, e); }
  });
  document.addEventListener('change', function (e) {
    var t = e.target.closest('[data-reply-class]');
    if (!t || !t.value) return;
    call('/api/army/reply/class', { id: Number(t.dataset.replyClass), 'class': t.value }).then(function (res) {
      if (!res.ok) return toast(res.error, 'err');
      toast('Sorted as ' + res['class'].replace('_', ' ') + ' - XP and the lead updated');
      if (typeof loadInbox === 'function') loadInbox(Number(($('#inbox-box') || {}).value || 0));
    });
  });


  // ================================================================== RIGHT RAIL
  // Always visible: what is running, today's reach / replies / positives, leads, army, offers, hot.
  var RAIL = { data: null, timer: null, collapsed: false };
  try { RAIL.collapsed = localStorage.getItem('ls-rail') === 'closed'; } catch (e) { /* private */ }

  function railApply() {
    document.body.classList.toggle('rail-closed', RAIL.collapsed);
    var t = $('#rail-toggle');
    if (t) t.textContent = RAIL.collapsed ? '‹' : '›';
    if (t) t.title = RAIL.collapsed ? 'Show the live panel' : 'Hide the live panel';
  }

  function railLoad() {
    clearTimeout(RAIL.timer);
    if (RAIL.collapsed) { RAIL.timer = setTimeout(railLoad, 30000); return; }
    call('/api/rail').then(function (res) {
      if (res && res.ok) { RAIL.data = res; railPaint(); }
      var busy = res && res.ok && (res.running || []).length;
      RAIL.timer = setTimeout(railLoad, document.hidden ? 60000 : (busy ? 4000 : 15000));
    });
  }

  function railStat(label, value, sub, color, go) {
    return '<div class="rail-stat"' + (go ? ' data-nav="' + go + '" style="cursor:pointer"' : '') + '><div class="rail-v"' +
      (color ? ' style="color:' + color + '"' : '') + '>' + value + '</div><div class="rail-l">' + label + '</div>' +
      (sub ? '<div class="rail-s">' + sub + '</div>' : '') + '</div>';
  }

  function railStop(r) {
    if (r.key === undefined || r.key === null || r.key === '') return '';
    return '<button class="rail-stop" data-stop-kind="' + h(r.kind) + '" data-stop-key="' + h(String(r.key)) + '"' +
      (r.cancel ? ' disabled' : '') + ' title="Stop it and keep what is already saved">' +
      (r.cancel ? 'Stopping' : 'Stop') + '</button>';
  }

  function railPaint() {
    var box = $('#rail-body');
    if (!box || !RAIL.data) return;
    var d = RAIL.data, t = d.today, L = d.leads, A = d.army;
    var html = '';
    // running work
    html += '<div class="rail-sec"><div class="rail-h">Running now <span class="badge ' + (d.running.length ? 'blue' : 'grey') + '">' +
      d.running.length + '</span></div>';
    if (d.running.length) {
      html += d.running.map(function (r) {
        var go = r.kind === 'hunt' ? 'radar' : r.kind === 'job' ? 'results' : r.kind === 'import' ? 'leads' : '';
        return '<div class="rail-job"' + (go ? ' data-nav="' + go + '"' : '') + '><div class="rail-job-top"><span class="spin"></span><b>' + h(r.name) +
          '</b><span class="dim">' + (r.percent ? r.percent + '%' : '') + '</span>' + railStop(r) + '</div>' +
          '<div class="rail-s">' + h(r.phase || '') + (r.eta ? ' · ' + fmtEta(r.eta) + ' left' : '') +
          (r.rows ? ' · ' + num(r.rows) + ' rows' : '') + '</div>' +
          '<div class="progress" style="margin-top:5px;height:4px"><div class="fill" style="width:' + (r.percent || 3) + '%"></div></div></div>';
      }).join('');
    } else {
      html += '<div class="rail-s">Nothing running.' + ((d.recent_runs || []).length ? ' Last: ' + d.recent_runs.slice(0, 2).map(function (r) {
        return h(r.job_key) + ' <span style="color:' + (r.status === 'ok' ? 'var(--green)' : 'var(--red)') + '">' + h(r.status) + '</span>';
      }).join(', ') : '') + '</div>';
    }
    html += '</div>';
    // today
    var capTxt = t.capacity ? 'of ' + num(t.capacity) + ' capacity' : '';
    html += '<div class="rail-sec"><div class="rail-h">Today</div><div class="rail-grid">' +
      railStat('Reached', num(t.sent), capTxt + (t.army_sent ? (capTxt ? ' · ' : '') + num(t.army_sent) + ' by the army' : ''), '', 'sequences') +
      railStat('Replies', num(t.replies), t.sent ? Math.round(t.reply_rate * 1000) / 10 + '% reply rate' : '', '', 'inbox') +
      railStat('Positive', num(t.positive), t.bounces ? num(t.bounces) + ' bounces' : '', 'var(--green)', 'inbox') +
      railStat('To approve', num(t.drafts), t.queued ? num(t.queued) + ' queued to send' : '', t.drafts ? 'var(--amber)' : '', 'army') +
      '</div>' + (t.unread ? '<div class="rail-s" data-nav="inbox" style="cursor:pointer;margin-top:6px">✉ ' + num(t.unread) + ' unread in the inbox</div>' : '') + '</div>';
    // army
    html += '<div class="rail-sec" data-nav="army" style="cursor:pointer"><div class="rail-h">Agents <span class="badge ' + (A.total ? 'violet' : 'grey') + '">' +
      num(A.total) + ' agents</span></div><div class="rail-s">' + num(A.active) + ' working · ' + num(A.training) + ' learning' +
      (A.paused ? ' · ' + num(A.paused) + ' paused' : '') + (A.benched ? ' · <span style="color:var(--red)">' + num(A.benched) + ' benched</span>' : '') + '</div>';
    if (A.mission && A.mission.target) {
      html += '<div class="rail-s" style="margin-top:4px">Weekly goal ' + num(A.mission.progress) + '/' + num(A.mission.target) + ' positive' +
        (A.mission.leader ? ' · ' + h(A.mission.leader) + ' leads' : '') + '</div><div class="progress" style="height:4px;margin-top:4px">' +
        '<div class="fill" style="background:var(--amber);width:' + Math.min(100, Math.round(100 * A.mission.progress / A.mission.target)) + '%"></div></div>';
    }
    html += '</div>';
    // leads
    html += '<div class="rail-sec"><div class="rail-h" data-nav="leads" style="cursor:pointer">Leads <span class="dim">' + num(L.total) + '</span></div>' +
      '<div class="rail-grid">' + railStat('New today', '+' + num(L.new_today), num(L.signals_today) + ' new signals', '', 'leads') +
      railStat('Territory', num(L.territory), 'approved, waiting', '', 'radar') + '</div>' +
      '<div class="rail-funnel">' + [['new', L.new], ['contacted', L.contacted], ['replied', L.replied], ['interested', L.interested], ['won', L.won]].map(function (x) {
        return '<div><span>' + x[0] + '</span><b>' + num(x[1]) + '</b></div>';
      }).join('') + '</div></div>';
    // offers
    var railOffers = d.offers || [];
    if (railOffers.length) {
      html += '<div class="rail-sec"><div class="rail-h" data-nav="radar" style="cursor:pointer">Offers</div>' + railOffers.map(function (o) {
        return '<div class="rail-row" data-nav="radar"><span class="grow">' + h(o.name) + '</span><span class="dim" title="agents · leads · sent today · positive today">' +
          o.soldiers + ' · ' + num(o.territory) + ' · ' + num(o.sent_today) + '✉' + (o.positive_today ? ' · <b style="color:var(--green)">' + o.positive_today + '★</b>' : '') + '</span></div>';
      }).join('') + '</div>';
    }
    // hot
    var icon = { positive: '★', signal: '⚡', radar: '◎' };
    html += '<div class="rail-sec"><div class="rail-h">Hot today</div>' + ((d.hot || []).length ? d.hot.map(function (x) {
      return '<div class="rail-hot" data-nav="' + x.go + '"><span class="rail-ic ' + x.kind + '">' + (icon[x.kind] || '·') + '</span><div class="grow"><b>' +
        h(x.title) + '</b><div class="rail-s">' + h(x.detail) + '</div></div></div>';
    }).join('') : '<div class="rail-s">Nothing hot yet today. Positive replies, fresh signals that fit your offers and the best unapproved Radar finds show up here.</div>') + '</div>';
    html += '<div class="rail-s" style="text-align:right;margin-top:8px">updated ' + new Date(d.ts * 1000).toLocaleTimeString() + '</div>';
    box.innerHTML = html;
    $$('[data-stop-kind]', box).forEach(function (b) {
      b.onclick = function (ev) {
        ev.preventDefault(); ev.stopPropagation();
        b.disabled = true; b.textContent = 'Stopping';
        call('/api/jobs/cancel', { kind: b.dataset.stopKind, key: b.dataset.stopKey }).then(function (res) {
          if (!res || !res.ok) {
            b.disabled = false; b.textContent = 'Stop';
            toast((res && res.error) || 'Could not stop it.', 'err');
            return;
          }
          toast(res.note || 'Stopping');
          setTimeout(railLoad, 900);
        });
      };
    });
  }

  (function bootRail() {
    var t = $('#rail-toggle');
    if (t) t.onclick = function () {
      RAIL.collapsed = !RAIL.collapsed;
      try { localStorage.setItem('ls-rail', RAIL.collapsed ? 'closed' : 'open'); } catch (e) { /* private */ }
      railApply();
      if (!RAIL.collapsed) railLoad();
    };
    railApply();
    document.addEventListener('visibilitychange', function () { if (!document.hidden) railLoad(); });
    setTimeout(railLoad, 300);
  })();


  // ---- blacklist: the addresses that must never be emailed again
  function loadBlacklist() {
    var q = state.blacklistQ ? '?q=' + encodeURIComponent(state.blacklistQ) : '';
    return call('/api/blacklist' + q).then(function (r) {
      if (!r.ok) { toast(r.error || 'Could not load the blacklist', 'err'); return r; }
      state.blacklist = r;
      paintChrome();
      if (state.view === 'blacklist') render();
      return r;
    });
  }

  function blacklistWhy(reason) {
    var low = String(reason || '').toLowerCase();
    var cls = low.indexOf('bounce') >= 0 ? 'grey'
      : (low.indexOf('unsub') >= 0 || low.indexOf('not interested') >= 0 ||
         low.indexOf('stop') >= 0 || low.indexOf('remove me') >= 0 ||
         low.indexOf('thank') >= 0) ? 'red' : 'amber';
    return '<span class="badge ' + cls + '">' + h(reason || 'blocked') + '</span>';
  }

  function viewBlacklist(d) {
    var b = state.blacklist;
    var html = pageHead('Blacklist',
      'Anyone here is never contacted again. A reply that says unsubscribe, not interested ' +
      'or stop emailing is added automatically, and every sender checks this list first.',
      '<button class="btn" data-act="bl-sweep">Scan inbox for refusals</button>');
    if (!b) {
      setTimeout(loadBlacklist, 20);
      return html + '<div class="empty"><div class="big">Reading the blacklist...</div></div>';
    }
    html += '<div class="grid cols-4" style="margin-bottom:14px">' +
      kpi('On the list', num(b.total), 'addresses never contacted', '') +
      kpi('Asked to stop', num(b.asked), 'unsubscribes and refusals', 'red') +
      kpi('Bounces', num(b.bounced), 'dead addresses', '') +
      kpi('Blocked leads', num(b.leads_unsubscribed), 'marked unsubscribed', '') + '</div>';
    html += '<div class="card" style="margin-bottom:14px">' +
      '<div class="row" style="align-items:end;gap:10px;flex-wrap:wrap">' +
      '<div class="field grow"><label>Search the list</label>' +
      '<input type="text" id="bl-search" placeholder="address, company or reason" value="' +
      h(state.blacklistQ) + '"></div>' +
      '<button class="btn" data-act="bl-search">Search</button>' +
      '<div class="spacer" style="flex:1"></div>' +
      '<div class="field grow"><label>Add an address</label>' +
      '<input type="text" id="bl-address" placeholder="person@company.com"></div>' +
      '<div class="field"><label>Why</label>' +
      '<input type="text" id="bl-reason" placeholder="asked by phone" style="width:180px"></div>' +
      '<button class="btn primary" data-act="bl-add">Add</button></div>' +
      '<div class="small dim" style="margin-top:8px">Adding an address stops every queued email ' +
      'to it and marks the lead unsubscribed. Removing one is the only way back in.</div></div>';
    html += '<div class="card" style="padding:0">';
    if (!b.entries.length) {
      html += '<div class="empty"><div class="big">' +
        (state.blacklistQ ? 'Nothing matches that search' : 'Nobody is blocked yet') +
        '</div><p>' + (state.blacklistQ ? 'Try a shorter search.' :
        'The first unsubscribe reply will show up here.') + '</p></div>';
    } else {
      html += '<div class="table-wrap"><table><thead><tr><th>Address</th><th>Company</th>' +
        '<th>Why</th><th>Added</th><th></th></tr></thead><tbody>' +
        b.entries.map(function (e) {
          var who = [e.first_name, e.last_name].filter(Boolean).join(' ');
          return '<tr><td><div class="t-email">' + h(e.email) + '</div>' +
            (who ? '<div class="t-sub">' + h(who) + '</div>' : '') + '</td>' +
            '<td class="small">' + h(e.company || e.domain || '-') + '</td>' +
            '<td class="small">' + blacklistWhy(e.reason) + '</td>' +
            '<td class="small dim nowrap">' + (e.created_ts ? fmtDate(e.created_ts) : '-') + '</td>' +
            '<td class="right nowrap"><button class="btn sm ghost" data-bl-remove="' +
            h(e.email) + '">Remove</button></td></tr>';
        }).join('') + '</tbody></table></div>';
    }
    html += '</div>';
    return html;
  }

  function wireBlacklist() {
    $$('[data-bl-remove]').forEach(function (b) {
      b.onclick = function () {
        var email = b.dataset.blRemove;
        if (!confirm('Remove ' + email + ' from the blacklist? They can be emailed again.')) return;
        call('/api/blacklist/remove', { address: email }).then(function (r) {
          if (!r.ok) { toast(r.error || 'Could not remove it', 'err'); return; }
          toast(email + ' removed from the blacklist');
          loadBlacklist();
        });
      };
    });
    var search = $('#bl-search');
    if (search) {
      search.onkeydown = function (e) {
        if (e.key === 'Enter') { state.blacklistQ = search.value.trim(); loadBlacklist(); }
      };
    }
    var address = $('#bl-address');
    if (address) address.onkeydown = function (e) { if (e.key === 'Enter') actions['bl-add'](); };
  }

  var VIEWS = ['dashboard', 'find', 'radar', 'army', 'leads', 'osint', 'domains', 'sequences', 'inbox', 'blacklist', 'automation', 'signals', 'results', 'brands', 'offers', 'match', 'social', 'ads', 'agent', 'mailboxes', 'settings'];

  function go(view) {
    if (view === 'daily') view = 'dashboard';
    if (view === 'match') view = 'radar';
    if (VIEWS.indexOf(view) < 0) view = 'dashboard';
    state.view = view;
    SOCIAL.rendered = false;
    if (location.hash !== '#' + view) history.replaceState(null, '', '#' + view);
    if (view === 'leads') loadLeads();
    if (view === 'find' && !state.find.db) {
      call('/api/find/status').then(function (r) { state.find.db = r; render(); });
    }
    if (view === 'find' && !state.find.offers) loadFindOffers();
    if (view === 'domains') loadDomains().then(function () { render(); });
    if (view === 'settings' && !state.llmProviders) loadLlm();
    if (view === 'blacklist') loadBlacklist();
    if (view === 'results') {
      state.runs = null;
      loadRuns().then(function () { render(); pollResults(); });
    }
    render();
    paintChrome();
  }

  // ---- design: dark by default, light on request, remembered on this computer
  function themeNow() {
    return document.documentElement.getAttribute('data-theme') === 'light' ? 'light' : 'dark';
  }

  function paintTheme() {
    var button = $('#theme-toggle');
    if (button) button.textContent = themeNow() === 'light' ? 'Dark design' : 'Light design';
  }

  function setTheme(value) {
    if (value === 'light') document.documentElement.setAttribute('data-theme', 'light');
    else document.documentElement.removeAttribute('data-theme');
    try { localStorage.setItem('ls-theme', value); } catch (e) { /* private mode */ }
    paintTheme();
  }

  (function bootTheme() {
    try {
      if (localStorage.getItem('ls-theme') === 'light') {
        document.documentElement.setAttribute('data-theme', 'light');
      }
    } catch (e) { /* private mode */ }
  })();

  document.addEventListener('click', function (e) {
    var t = e.target.closest('[data-nav]');
    if (t) { go(t.dataset.nav); return; }
    if (e.target.closest('#theme-toggle')) {
      setTheme(themeNow() === 'light' ? 'dark' : 'light');
      return;
    }
    var a = e.target.closest('[data-act]');
    if (a && actions[a.dataset.act]) { actions[a.dataset.act](a, e); }
  });

  window.addEventListener('hashchange', function () {
    var v = (location.hash || '').replace('#', '');
    if (v !== state.view) go(v);
  });

  // ---- desks: sender health, the reply desk and the director
  function fmtRate(v) {
    return (Math.round((Number(v) || 0) * 1000) / 10).toFixed(1) + '%';
  }

  function loadDeliver() {
    call('/api/deliver/state?limit=25').then(function (r) {
      var box = $('#deliver-card');
      if (!box) return;
      RA.deliver = r;
      box.innerHTML = renderDeliver(r);
    });
  }

  function renderDeliver(r) {
    if (!r || !r.ok) {
      return '<div class="small dim">' + h((r || {}).error || 'Could not read sender health.') + '</div>';
    }
    var head = '<div class="card-head"><h2>Sender health</h2><div class="spacer"></div>' +
      '<span class="small dim">' + num(r.sends_today) + ' of ' + num(r.cap_today) + ' today, ' +
      num(r.active) + ' sending</span>' +
      ' <button class="btn sm" data-act="deliver-refresh">Recheck now</button>' +
      ' <button class="btn sm ghost" data-act="deliver-restore">Bring rested back</button></div>';
    var warn = '';
    if (r.held) {
      warn += '<div class="callout small" style="margin:10px 0"><strong>' + num(r.held) +
        ' domain(s) on hold.</strong> Their bounce rate crossed the line in the last day, so no ' +
        'sender writes from them until it recovers.</div>';
    }
    if (r.resting) {
      warn += '<div class="callout small" style="margin:10px 0"><strong>' + num(r.resting) +
        ' mailbox(es) resting.</strong> They come back by themselves after two clean weeks, or ' +
        'with the button above once the cause is fixed.</div>';
    }
    var rows = (r.domains || []).filter(function (d) { return Number(d.sends) > 0; }).slice(0, 14);
    var table = rows.length
      ? '<div style="overflow:auto"><table class="table small"><thead><tr><th>Domain</th>' +
        '<th>Sends</th><th>Bounces</th><th>Rate</th><th>State</th></tr></thead><tbody>' +
        rows.map(function (d) {
          var tone = d.state === 'hold' ? 'red' : (Number(d.rate) >= 0.03 ? 'amber' : 'green');
          return '<tr><td>' + h(d.domain) + '</td><td>' + num(d.sends) + '</td><td>' +
            num(d.bounces) + '</td><td><span class="badge ' + tone + '">' + fmtRate(d.rate) +
            '</span></td><td>' + h(d.state || 'ok') + '</td></tr>';
        }).join('') + '</tbody></table></div>'
      : '<div class="small dim">No sends in the window yet.</div>';
    var warm = r.warmup || {};
    return head + warn + '<div class="small dim" style="margin-bottom:8px">Warmup: ' +
      num(warm.new || 0) + ' new (5 a day), ' + num(warm.ramping || 0) + ' ramping (7 a day), ' +
      'the rest at their own limit up to 10.</div>' + table;
  }

  function loadDesk() {
    var card = $('#inbox-card');
    if (!card) return;
    card.innerHTML = '<div class="small dim">Reading the reply desk...</div>';
    call('/api/replydesk/state?limit=60').then(function (r) {
      var box = $('#inbox-card');
      if (!box) return;
      box.innerHTML = renderDesk(r);
      wireDesk();
    });
  }

  function deskIntent(q) {
    var map = { interested: 'green', question: 'blue', objection: 'amber', not_now: 'grey',
                referral: 'violet', unsubscribe: 'red', auto_reply: 'grey', wrong_person: 'grey' };
    var intent = q.intent || 'unread';
    return '<span class="badge ' + (map[intent] || 'grey') + '">' +
      h(String(intent).replace(/_/g, ' ')) + '</span>';
  }

  function renderDesk(r) {
    if (!r || !r.ok) {
      return '<div class="small dim">' + h((r || {}).error || 'Could not read the reply desk.') + '</div>';
    }
    var auto = (r.settings || {}).auto_send;
    var head = '<div class="card-head"><h2>Reply desk</h2><div class="spacer"></div>' +
      '<span class="badge ' + (auto ? 'amber' : 'grey') + '">' +
      (auto ? 'auto-send on' : 'you approve every send') + '</span>' +
      ' <button class="btn sm ghost" data-act="desk-refresh">Refresh</button></div>' +
      '<div class="small dim" style="margin:6px 0 12px">Every reply is read once, sorted by what ' +
      'the person wants, and answered inside its own thread. Only a person sends unless ' +
      'auto-send is switched on.</div>';
    var drafts = {};
    (r.drafts || []).forEach(function (d) { drafts[d.id] = d; });
    var rows = r.queue || [];
    if (!rows.length) {
      return head + '<div class="empty"><div class="big">Nothing waiting</div><p>Replies that ask ' +
        'a question or want something land here with a draft answer.</p></div>';
    }
    return head + '<div class="list">' + rows.map(function (q) {
      var d = drafts[q.draft_id];
      var asked = [];
      if (q.wants_video) asked.push('wants the video');
      if (q.wants_meeting) asked.push('wants a call');
      if (q.objection) asked.push('objection: ' + q.objection);
      return '<div class="list-item" style="align-items:flex-start"><div class="avatar">' +
        h((q.from_email || '?').slice(0, 2).toUpperCase()) + '</div>' +
        '<div class="grow"><div><strong>' + h(q.subject || '(no subject)') + '</strong> ' +
        deskIntent(q) + (q.mailbox_name ? ' <span class="badge grey">' + h(q.mailbox_name) + '</span>' : '') +
        '</div><div class="t-sub">' + h(q.from_email) + (q.company ? ' &middot; ' + h(q.company) : '') +
        (q.title ? ' &middot; ' + h(q.title) : '') + ' &middot; ' + fmtWhen(q.received_ts) + '</div>' +
        (q.snippet ? '<div class="small muted" style="margin-top:4px">' + h(q.snippet) + '</div>' : '') +
        (asked.length ? '<div class="small dim" style="margin-top:4px">' + h(asked.join(' - ')) + '</div>' : '') +
        (d ? '<div style="margin-top:10px"><input type="text" id="desk-subj-' + d.id + '" value="' +
             h(d.subject || '') + '" style="width:100%;margin-bottom:6px">' +
             '<textarea id="desk-body-' + d.id + '" rows="7" style="width:100%">' + h(d.body || '') +
             '</textarea><div class="small dim" style="margin-top:4px">written by ' +
             h(d.writer || 'the writer') + '</div></div>' : '') +
        '</div><div class="nowrap">' +
        '<button class="btn sm ghost" data-desk-open="' + q.id + '">Thread</button> ' +
        (d ? '<button class="btn sm" data-desk-save="' + d.id + '">Save</button> ' +
             '<button class="btn sm primary" data-desk-send="' + d.id + '">Send</button> ' +
             '<button class="btn sm ghost" data-desk-reject="' + d.id + '">Drop</button>'
           : '<button class="btn sm primary" data-desk-reply="' + q.id + '">Draft answer</button>') +
        '</div></div>';
    }).join('') + '</div>';
  }

  function deskSave(id, say, then) {
    var subj = $('#desk-subj-' + id);
    var body = $('#desk-body-' + id);
    var payload = { draft_id: id };
    if (subj) payload.subject = subj.value;
    if (body) payload.body = body.value;
    call('/api/replydesk/update', payload).then(function (r) {
      if (!r.ok) { toast(r.error || 'Could not save', 'err'); return; }
      if (say) toast('Saved');
      if (then) then();
    });
  }

  function wireDesk() {
    $$('[data-desk-open]').forEach(function (b) {
      b.onclick = function () { openThread({ reply_id: Number(b.dataset.deskOpen) }); };
    });
    $$('[data-desk-reply]').forEach(function (b) {
      b.onclick = function () {
        b.disabled = true;
        b.textContent = 'Writing...';
        call('/api/replydesk/draft', { reply_id: Number(b.dataset.deskReply) }).then(function (r) {
          if (!r.ok) toast(r.error || 'The writer did not answer', 'err');
          loadDesk();
        });
      };
    });
    $$('[data-desk-save]').forEach(function (b) {
      b.onclick = function () { deskSave(Number(b.dataset.deskSave), true); };
    });
    $$('[data-desk-send]').forEach(function (b) {
      b.onclick = function () {
        var id = Number(b.dataset.deskSend);
        if (!confirm('Send this answer now?')) return;
        b.disabled = true;
        deskSave(id, false, function () {
          call('/api/replydesk/send', { draft_id: id }).then(function (r) {
            if (!r.ok) { toast(r.error || 'Send failed', 'err'); b.disabled = false; return; }
            toast('Answer sent');
            loadDesk();
            refresh();
          });
        });
      };
    });
    $$('[data-desk-reject]').forEach(function (b) {
      b.onclick = function () {
        call('/api/replydesk/reject', { draft_id: Number(b.dataset.deskReject) }).then(function () {
          loadDesk();
        });
      };
    });
  }

  var DESK_TASKS = {
    master: 'Read the numbers and say which desk should act next and why.',
    prospector: 'Find where an offer has leads but no campaign, or a campaign with too few leads, ' +
      'and name the job or filter that closes each gap.',
    qa: 'Audit the drafts waiting for approval and name the specific defect in each bad one.',
    reply_desk: 'List the replies waiting for an answer, what each person asked for, and what the ' +
      'answer must contain.',
    optimizer: 'Compare the sequences, angles, titles and industries on reply rate, and name what ' +
      'to switch off and what to try next.',
    deliverability: 'Say which sending domains and mailboxes must rest today, and which are safe ' +
      'to send from.',
    reporter: 'Write the daily report in five short lines.'
  };

  function loadDesks() {
    call('/api/director/state').then(function (r) {
      var box = $('#desk-card');
      if (!box) return;
      RA.director = r;
      box.innerHTML = renderDesks(r);
    });
  }

  function renderDesks(r) {
    if (!r || !r.ok) {
      return '<div class="small dim">' + h((r || {}).error || 'The desks are not answering.') + '</div>';
    }
    var b = r.budget || {};
    var digest = r.digest || null;
    var head = '<div class="card-head"><h2>Desks</h2><div class="spacer"></div>' +
      '<span class="small dim">' + num(b.runs_today) + ' of ' + num(b.daily_runs) + ' runs today, ' +
      num(b.ai_left) + ' writer calls left</span>' +
      ' <button class="btn sm ghost" data-act="desks-digest">Write the digest</button>' +
      ' <button class="btn sm ghost" data-act="desks-optimize">Optimize</button></div>';
    var roles = (r.roles || []).map(function (x) {
      return '<button class="chip" data-act="desks-run" data-role="' + h(x.role) + '">' +
        h(x.label) + '</button>';
    }).join(' ');
    var body = digest && digest.body
      ? '<pre class="mono small" style="white-space:pre-wrap;margin:10px 0 0">' + h(digest.body) + '</pre>'
      : '<div class="small dim" style="margin-top:8px">No digest yet. One is written every morning ' +
        'after the hour set in Settings.</div>';
    return head + '<div class="row" style="flex-wrap:wrap;gap:6px;margin:8px 0 0">' + roles +
      '</div>' + body;
  }

  actions['deliver-refresh'] = function (el) {
    el.disabled = true;
    call('/api/deliver/refresh', {}).then(function (r) {
      if (!r.ok) toast(r.error || 'Could not recheck', 'err');
      else toast('Held ' + num((r.hold || []).length) + ', resting ' + num((r.rest || []).length));
      loadDeliver();
      refresh();
    });
  };
  actions['deliver-restore'] = function (el) {
    el.disabled = true;
    call('/api/deliver/restore', {}).then(function (r) {
      if (!r.ok) toast(r.error || 'Failed', 'err');
      else toast(num((r.restored || []).length) + ' mailbox(es) back');
      loadDeliver();
      refresh();
    });
  };
  actions['desk-refresh'] = function () { loadDesk(); };
  actions['desks-run'] = function (el) {
    var role = el.dataset.role || 'master';
    var label = el.textContent;
    el.disabled = true;
    el.textContent = label + '...';
    call('/api/director/run', { role: role, task: DESK_TASKS[role] || DESK_TASKS.master })
      .then(function (r) {
        el.disabled = false;
        el.textContent = label;
        if (!r.ok) { toast(r.error || 'That desk could not run', 'err'); return; }
        openModal({ title: label, wide: true,
          body: '<pre class="mono small" style="white-space:pre-wrap;max-height:60vh;overflow:auto">' +
            h(r.answer || '(no answer)') + '</pre>' });
        loadDesks();
      });
  };
  actions['desks-digest'] = function (el) {
    el.disabled = true;
    call('/api/director/digest', {}).then(function (r) {
      el.disabled = false;
      if (!r.ok) { toast(r.error || 'No digest', 'err'); return; }
      openModal({ title: 'Daily digest',
        body: '<pre class="mono small" style="white-space:pre-wrap">' + h(r.body || '') + '</pre>' });
      loadDesks();
    });
  };
  actions['desks-optimize'] = function (el) {
    el.disabled = true;
    call('/api/director/optimizer', {}).then(function (r) {
      el.disabled = false;
      if (!r.ok) { toast(r.error || 'No result', 'err'); return; }
      openModal({ title: 'Optimizer',
        body: '<pre class="mono small" style="white-space:pre-wrap;max-height:60vh;overflow:auto">' +
          h(r.note || '(nothing to compare yet)') + '</pre>' });
      loadDesks();
    });
  };

  var initial = (location.hash || '').replace('#', '');
  if (VIEWS.indexOf(initial) >= 0) state.view = initial;
  paintTheme();
  if (state.view === 'find') render();
  refresh();
  if (state.view === 'leads') loadLeads();
  if (state.view === 'domains') loadDomains();
  if (state.view === 'find' && !state.find.db) {
    call('/api/find/status').then(function (r) { state.find.db = r; render(); });
  }
  if (state.view === 'find') loadFindOffers();
  setInterval(function () {
    if (!$('#view') || state.view !== 'dashboard' || state.goalsBusy) return;
    var el = document.activeElement;             // never wipe a half-written message
    if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA') && $('#view').contains(el)) return;
    refresh();
  }, 30000);
})();
