/* Home Affairs · People and Shortlist tabs.
 *
 * Reads GET /api/dept/home/people once and draws from it. Writes go to
 * /api/dept/home/shortlist and /api/dept/home/people/settings, which the
 * Worker refuses to anyone but the Secretary and Vice Secretary whatever this
 * page shows. Every value from the API goes in with textContent, never HTML. */
(function () {
  'use strict';
  var PROXY = (window.ETH && ETH.PROXY) || '';
  var ROLES = {
    overall: { label: 'Overall', c: '#e8e8e8', blurb: 'Best all round' },
    mayor:   { label: 'Mayor',   c: '#2bbd68', blurb: 'Runs a town day to day' },
    holder:  { label: 'Holder',  c: '#3b7be0', blurb: 'Keeps a quiet town from falling' },
    sniper:  { label: 'Sniper',  c: '#fcdd09', blurb: 'Takes falling land at new day' },
  };
  var STATUS = { shortlisted: 'Shortlisted', approached: 'Approached', agreed: 'Agreed', placed: 'Placed in a town', declined: 'Not interested' };
  var SHORT = { shortlisted: 'Shortlisted', approached: 'Approached', agreed: 'Agreed', placed: 'Placed', declined: 'Not interested' };
  var STRONG = 70;
  var OFF = Math.round(-new Date().getTimezoneOffset() / 60);   // viewer's hours from UTC

  var data = null, loading = null, canEdit = false;
  var state = { role: 'overall', q: '', region: '', mayors: false, sel: null, shown: 25 };

  /* ---------- helpers ---------- */
  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function fmt(n) { return (Number(n) || 0).toLocaleString('en-US'); }
  function loc(h) { return ((h + OFF) % 24 + 24) % 24; }
  function hh(h) { return String(h).padStart(2, '0') + ':00'; }
  function lastTxt(d) { return d == null ? 'Unknown' : d === 0 ? 'Today' : d === 1 ? 'Yesterday' : d + ' days ago'; }
  function ago(iso) {
    var m = (Date.now() - Date.parse(iso)) / 60000; if (!isFinite(m)) return '';
    if (m < 60) return Math.max(1, Math.round(m)) + ' min ago';
    if (m < 1440) return Math.round(m / 60) + ' h ago';
    return Math.round(m / 1440) + ' days ago';
  }
  var FACES = ['#e8a87c', '#7cc6e8', '#b4e87c', '#e87cb6', '#c9a6ff', '#ffd36e', '#7ce8c9', '#ff9a7c'];
  function face(p, lg) {
    var h = 0; for (var i = 0; i < (p.name || '').length; i++) h = (h * 31 + p.name.charCodeAt(i)) >>> 0;
    var f = el('span', 'hp-face' + (lg ? ' lg' : ''), (p.name || '?').replace(/[^A-Za-z0-9]/g, '').slice(0, 2).toUpperCase());
    f.style.setProperty('--fc', FACES[h % FACES.length]); f.setAttribute('aria-hidden', 'true'); return f;
  }
  function score(p, role) { return role === 'overall' ? p.overall : p.score[role]; }
  function fit(v) {
    var f = el('div', 'hp-fit'); f.appendChild(el('b', '', v));
    var b = el('div', 'bar'); var s = el('span'); s.style.width = Math.max(0, Math.min(100, v)) + '%'; b.appendChild(s); f.appendChild(b); return f;
  }
  function strip(p) {
    var s = el('div', 'hp-strip'); s.setAttribute('role', 'img');
    s.setAttribute('aria-label', 'On ' + p.activeDays + ' of the last 30 days');
    for (var i = 29; i >= 0; i--) { var on = (p.daysMask >>> i) & 1; var c = el('i', on ? 'on' : ''); c.title = i === 0 ? 'Today' : i + ' days ago'; s.appendChild(c); }
    return s;
  }
  function api(path, body) {
    return fetch(PROXY + path, body ? { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : { credentials: 'include' })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok) { var e = new Error(j.detail || 'Could not save (HTTP ' + r.status + ').'); e.status = r.status; throw e; } return j; }); });
  }
  function load() {
    if (data) return Promise.resolve(data);
    if (!loading) loading = api('/api/dept/home/people').then(function (j) { data = j; canEdit = j.access === 'edit'; return j; }, function (e) { loading = null; throw e; });
    return loading;
  }
  function byUuid(u) { return data.people.filter(function (p) { return p.uuid === u; })[0]; }

  /* ---------- People tab ---------- */
  function people(host) {
    host.textContent = '';
    var P = data.people;
    var free = P.filter(function (p) { return !p.mayor; });

    var roles = el('div', 'hp-roles'); roles.setAttribute('role', 'group'); roles.setAttribute('aria-label', 'Rank by');
    Object.keys(ROLES).forEach(function (k) {
      var b = el('button'); b.type = 'button'; b.style.setProperty('--rc', ROLES[k].c);
      b.setAttribute('aria-pressed', String(state.role === k));
      var t = el('b'); t.appendChild(el('i')); t.appendChild(document.createTextNode(ROLES[k].label)); b.appendChild(t);
      b.appendChild(el('span', '', ROLES[k].blurb));
      var n = free.filter(function (p) { return score(p, k) >= STRONG; }).length;
      b.appendChild(el('em', '', n + (n === 1 ? ' strong fit' : ' strong fits')));
      b.addEventListener('click', function () { state.role = k; state.shown = 25; state.sel = null; people(host); });
      roles.appendChild(b);
    });
    host.appendChild(roles);

    if (!data.tracking.enough) {
      host.appendChild(el('p', 'hp-note', data.tracking.since
        ? 'Play times have been recorded since ' + new Date(data.tracking.since).toLocaleDateString([], { day: 'numeric', month: 'short' }) + '. Until there is a full week of them, activity is judged by last login only.'
        : 'Play times start recording once the Worker update is live. Until there is a week of them, activity is judged by last login only.'));
    }

    var F = data.figures, figs = el('div', 'grid figs'); figs.style.marginTop = '1rem';
    [[fmt(F.withoutTown), 'citizens without a town of their own', 'lead'], [fmt(F.activeWeek), 'of them on in the last week'],
     [fmt(F.canFound), 'could afford a new town'], [fmt(F.agreed), 'agreed to take a town']].forEach(function (f) {
      var c = el('div', 'card stat ' + (f[2] || '')); c.appendChild(el('span', 'v', f[0])); c.appendChild(el('span', 'k', f[1])); figs.appendChild(c);
    });
    host.appendChild(figs);

    /* toolbar */
    var tools = el('div', 'hp-tools');
    var q = el('input', 'search'); q.type = 'search'; q.placeholder = 'Find a player or town'; q.setAttribute('aria-label', 'Find a player or town'); q.value = state.q;
    var reg = el('select'); reg.setAttribute('aria-label', 'Region');
    var o0 = el('option', '', 'All regions'); o0.value = ''; reg.appendChild(o0);
    data.regions.forEach(function (r) { var o = el('option', '', r.region); o.value = r.region; if (r.region === state.region) o.selected = true; reg.appendChild(o); });
    var mb = el('button', 'chip', 'Include mayors'); mb.type = 'button'; mb.setAttribute('aria-pressed', String(state.mayors));
    tools.appendChild(q); tools.appendChild(reg); tools.appendChild(mb);
    host.appendChild(tools);

    var lay = el('div', 'hp-lay'); var listCard = el('div', 'card hp-list'); var panel = el('div', 'card hp-panel');
    lay.appendChild(listCard); lay.appendChild(panel); host.appendChild(lay);

    function filtered() {
      var s = state.q.toLowerCase();
      return P.filter(function (p) {
        if (!state.mayors && p.mayor) return false;
        if (state.region && (p.region || 'No region') !== state.region) return false;
        if (s && (p.name || '').toLowerCase().indexOf(s) < 0 && (p.town || '').toLowerCase().indexOf(s) < 0) return false;
        return true;
      }).sort(function (a, b) { return score(b, state.role) - score(a, state.role) || (b.gold - a.gold); });
    }
    function drawList() {
      var list = filtered(); listCard.textContent = '';
      listCard.style.setProperty('--rc', ROLES[state.role].c);
      if (!list.length) { listCard.appendChild(el('p', 'empty', 'Nobody matches.')); panel.hidden = true; return; }
      panel.hidden = false;
      if (!state.sel || !list.some(function (p) { return p.uuid === state.sel; })) state.sel = list[0].uuid;
      var t = el('table', 't'), th = el('thead'), hr = el('tr');
      [['', ''], ['Player', ''], [ROLES[state.role].label + ' fit', ''], ['Gold', 'n hide-sm'], ['Last 30 days', 'hide-sm'], ['Shortlist', 'hide-sm']].forEach(function (h) { hr.appendChild(el('th', h[1], h[0])); });
      th.appendChild(hr); t.appendChild(th);
      var body = el('tbody');
      list.slice(0, state.shown).forEach(function (p, i) {
        var tr = el('tr', p.uuid === state.sel ? 'sel' : ''); tr.tabIndex = 0;
        tr.appendChild(el('td', 'hp-rk', i + 1));
        var w = el('td'), who = el('div', 'hp-who'); who.appendChild(face(p));
        var nm = el('div'); var b = el('b', '', p.name); nm.appendChild(b);
        if (p.mayor) nm.appendChild(el('span', 'hp-tag', 'Mayor'));
        nm.appendChild(el('span', 'sub', (p.mayor ? 'Mayor' : p.rank === 'No town rank' ? 'Resident' : p.rank) + ' in ' + (p.town || 'no town')));
        who.appendChild(nm); w.appendChild(who); tr.appendChild(w);
        var f = el('td'); f.appendChild(fit(score(p, state.role))); tr.appendChild(f);
        tr.appendChild(el('td', 'n hide-sm', fmt(p.gold) + 'g'));
        var sd = el('td', 'hide-sm'); sd.appendChild(strip(p)); tr.appendChild(sd);
        var st = el('td', 'hide-sm'); st.appendChild(p.shortlist ? el('span', 'st ' + p.shortlist.status, SHORT[p.shortlist.status]) : el('span', 'muted', '—')); tr.appendChild(st);
        function pick() {
          state.sel = p.uuid; drawList();
          if (window.matchMedia('(max-width: 1150px)').matches) panel.scrollIntoView({ behavior: 'smooth', block: 'start' });
        }
        tr.addEventListener('click', pick);
        tr.addEventListener('keydown', function (e) { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(); } });
        body.appendChild(tr);
      });
      t.appendChild(body); listCard.appendChild(t);
      if (list.length > state.shown) {
        var more = el('button', 'btn btn-outline btn-sm', 'Show more (' + (list.length - state.shown) + ' left)'); more.type = 'button'; more.style.margin = '.6rem .5rem';
        more.addEventListener('click', function () { state.shown += 50; drawList(); });
        listCard.appendChild(more);
      }
      drawPanel(panel, byUuid(state.sel), function () { drawList(); });
    }
    q.addEventListener('input', function () { state.q = q.value.trim(); state.shown = 25; drawList(); });
    reg.addEventListener('change', function () { state.region = reg.value; state.shown = 25; drawList(); });
    mb.addEventListener('click', function () { state.mayors = !state.mayors; mb.setAttribute('aria-pressed', String(state.mayors)); drawList(); });
    drawList();

    /* stats */
    var sh = el('div', 'sec-head'); sh.appendChild(el('h2', 'h-sec', 'Across the nation')); host.appendChild(sh);
    var two = el('div', 'hp-two'); host.appendChild(two);
    two.appendChild(heatCard());
    two.appendChild(regionCard());
    var two2 = el('div', 'hp-two'); two2.style.marginTop = '12px'; host.appendChild(two2);
    two2.appendChild(spreadCard(free));
    two2.appendChild(settingsCard(host));
  }

  /* ---------- profile panel ---------- */
  function drawPanel(panel, p, redraw) {
    panel.textContent = ''; if (!p) return;
    var role = state.role === 'overall' ? p.best : state.role;
    panel.style.setProperty('--rc', ROLES[role].c);
    var ph = el('div', 'hp-ph'); ph.appendChild(face(p, true));
    var t = el('div'); t.appendChild(el('h2', '', p.name));
    t.appendChild(el('span', 'sub', (p.mayor ? 'Mayor' : p.rank === 'No town rank' ? 'Resident' : p.rank) + ' in ' + (p.town || 'no town') + (p.region ? ' · ' + p.region : '')));
    ph.appendChild(t); panel.appendChild(ph);

    var four = el('div', 'hp-four');
    ['overall', 'mayor', 'holder', 'sniper'].forEach(function (k) {
      var d = el('div', k === role || (k === 'overall' && state.role === 'overall') ? 'on' : ''); d.style.setProperty('--rc', ROLES[k].c);
      d.appendChild(el('span', '', ROLES[k].label)); d.appendChild(el('b', '', score(p, k))); four.appendChild(d);
    });
    panel.appendChild(four);

    var lb = el('div', 'hp-lbl'); lb.appendChild(el('span', '', 'Why ' + p.score[role] + ' as ' + ROLES[role].label.toLowerCase()));
    if (state.role === 'overall') lb.appendChild(el('span', '', 'best fit'));
    panel.appendChild(lb);
    var why = el('div', 'hp-why');
    var span = data.tracking.enough ? data.tracking.days : 30;
    var detail = {
      activity: p.activeDays + ' of ' + span + ' days', weekly: p.activeDays + ' of ' + span + ' days', recent: lastTxt(p.lastDays),
      gold: fmt(p.gold) + 'g', found: fmt(p.gold) + 'g', tenure: p.tenure + ' days', tenure2: p.tenure + ' days',
      gaps: p.maxGap == null ? lastTxt(p.lastDays) : p.maxGap === 0 ? 'Never away a day' : 'Longest away ' + p.maxGap + (p.maxGap === 1 ? ' day' : ' days'), exp: p.rank,
      discord: p.discord ? 'Linked' : 'Not linked', jobs: p.jobs + (p.jobs === 1 ? ' job' : ' jobs'),
      newday: p.ndDays + ' new days', hours: p.hoursPlayed + ' hours',
    };
    data.model[role].forEach(function (m, i) {
      var pts = p.pts[role][i];
      var r = el('div'), wt = el('div', 'wt'); wt.appendChild(el('b', '', m.label)); wt.appendChild(el('span', '', detail[m.key] + ' · ' + Math.round(pts) + '/' + m.max)); r.appendChild(wt);
      var bar = el('div', 'bar'), s = el('span'); s.style.width = (100 * pts / m.max) + '%'; bar.appendChild(s); r.appendChild(bar);
      why.appendChild(r);
    });
    panel.appendChild(why);

    var l2 = el('div', 'hp-lbl'); l2.appendChild(el('span', '', 'Last 30 days')); l2.appendChild(el('span', '', p.activeDays + ' days on')); panel.appendChild(l2);
    panel.appendChild(strip(p));

    var l3 = el('div', 'hp-lbl'); l3.appendChild(el('span', '', 'When they play')); l3.appendChild(el('span', '', 'your time · new day in yellow')); panel.appendChild(l3);
    var hrs = new Array(24).fill(0); p.hrs.forEach(function (v, h) { hrs[loc(h)] = v; });
    var nd = loc(data.settings.newDayHour), mx = Math.max.apply(null, hrs.concat([1]));
    var hb = el('div', 'hp-hours'); hb.setAttribute('role', 'img'); hb.setAttribute('aria-label', 'Hours of the day they are usually online');
    hrs.forEach(function (v, h) { var b = el('i', h === nd ? 'nd' : ''); b.style.height = Math.max(3, 100 * v / mx) + '%'; b.title = hh(h) + ' · ' + v + (v === 1 ? ' day' : ' days'); hb.appendChild(b); });
    panel.appendChild(hb);
    var ax = el('div', 'hp-ax'); ['00', '06', '12', '18', '23'].forEach(function (x) { ax.appendChild(el('span', '', x)); }); panel.appendChild(ax);

    var facts = el('div', 'hp-facts');
    [['Gold', fmt(p.gold) + 'g'], ['Last on', lastTxt(p.lastDays)], ['In Ethiopia', p.tenure + ' days'], ['Discord', p.discord ? 'Linked' : 'Not linked'],
     ['Jobs finished', fmt(p.jobs)], ['Hours this month', fmt(p.hoursPlayed)]].forEach(function (f) {
      var d = el('div', '', f[0]); d.appendChild(el('b', '', f[1])); facts.appendChild(d);
    });
    panel.appendChild(facts);
    panel.appendChild(shortlistBox(p, role, redraw));
  }

  function shortlistBox(p, role, redraw) {
    var box = el('div', 'hp-act');
    var s = p.shortlist;
    if (s) {
      var line = el('div'); line.appendChild(el('span', 'st ' + s.status, STATUS[s.status]));
      line.appendChild(el('span', 'small muted', '  as ' + ROLES[s.role].label.toLowerCase() + (s.by ? ' · ' + s.by : '') + ' · ' + ago(s.at)));
      box.appendChild(line);
      if (s.note) box.appendChild(el('p', 'small', s.note));
    }
    if (!canEdit) { if (!s) box.appendChild(el('span', 'small muted', 'Not on the shortlist.')); return box; }

    var rs = el('select'); rs.setAttribute('aria-label', 'Role');
    ['mayor', 'holder', 'sniper'].forEach(function (k) { var o = el('option', '', 'As ' + ROLES[k].label.toLowerCase()); o.value = k; if ((s ? s.role : role) === k) o.selected = true; rs.appendChild(o); });
    var ta = el('textarea'); ta.maxLength = 300; ta.placeholder = 'Note (optional)'; ta.setAttribute('aria-label', 'Note'); ta.value = (s && s.note) || '';
    var btns = el('div', 'row-btns'); var err = el('span', 'hp-err');
    var next = !s ? [['shortlisted', 'Add to shortlist', 'btn-primary']]
      : [['approached', 'Approached'], ['agreed', 'Agreed'], ['placed', 'Placed'], ['declined', 'Not interested'], ['removed', 'Remove']]
        .filter(function (x) { return x[0] !== s.status; });
    next.forEach(function (x) {
      var b = el('button', 'btn btn-sm ' + (x[2] || 'btn-outline'), x[1]); b.type = 'button';
      b.addEventListener('click', function () {
        btns.querySelectorAll('button').forEach(function (z) { z.disabled = true; }); err.textContent = '';
        api('/api/dept/home/shortlist', { uuid: p.uuid, role: rs.value, status: x[0], note: ta.value })
          .then(function (j) { p.shortlist = j.shortlist; data.figures.agreed = data.people.filter(function (q) { return q.shortlist && q.shortlist.status === 'agreed'; }).length; data.log.unshift({ player_name: p.name, role: rs.value, status: x[0], note: ta.value, by_name: j.shortlist ? j.shortlist.by : '', at: new Date().toISOString() }); redraw(); })
          .catch(function (e) { err.textContent = e.message; btns.querySelectorAll('button').forEach(function (z) { z.disabled = false; }); });
      });
      btns.appendChild(b);
    });
    box.appendChild(rs); box.appendChild(ta); box.appendChild(btns); box.appendChild(err);
    return box;
  }

  /* ---------- stats cards ---------- */
  function heatCard() {
    var c = el('div', 'card'), hd = el('div', 'head'); hd.appendChild(el('b', '', 'When Ethiopia is online')); hd.appendChild(el('span', 'small muted', 'last 2 weeks, your time')); c.appendChild(hd);
    var grid = [0, 1, 2, 3, 4, 5, 6].map(function () { return new Array(24).fill(null); });
    var mx = 0;
    data.heat.forEach(function (x) {
      var h = x.h + OFF, d = x.d; if (h >= 24) { h -= 24; d = (d + 1) % 7; } if (h < 0) { h += 24; d = (d + 6) % 7; }
      grid[d][h] = x.a; if (x.a > mx) mx = x.a;
    });
    if (!data.heat.length) { c.appendChild(el('p', 'muted small', 'No readings yet.')); return c; }
    var nd = loc(data.settings.newDayHour);
    var hm = el('div', 'hp-heat'); hm.setAttribute('role', 'img'); hm.setAttribute('aria-label', 'Average Ethiopians online by day and hour');
    hm.appendChild(el('span'));
    for (var h = 0; h < 24; h++) hm.appendChild(el('span', 'hd', h % 3 ? '' : String(h).padStart(2, '0')));
    ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].forEach(function (name, d) {
      hm.appendChild(el('span', '', name));
      for (var h2 = 0; h2 < 24; h2++) {
        var v = grid[d][h2], i = el('i', h2 === nd ? 'nd' : '');
        if (v != null) i.style.background = 'rgba(43,189,104,' + (0.1 + 0.9 * v / (mx || 1)).toFixed(2) + ')';
        i.title = name + ' ' + hh(h2) + ' · ' + (v == null ? 'no data' : v + ' online on average');
        hm.appendChild(i);
      }
    });
    c.appendChild(hm);
    var best = null; grid.forEach(function (row, d) { row.forEach(function (v, h3) { if (v != null && (!best || v > best.v)) best = { d: d, h: h3, v: v }; }); });
    var lg = el('div', 'legend'); lg.style.marginTop = '.7rem';
    var a = el('span'), ai = el('i'); ai.style.cssText = 'background:none;box-shadow:inset 0 0 0 1.5px var(--yellow)'; a.appendChild(ai); a.appendChild(document.createTextNode('New day, ' + hh(nd))); lg.appendChild(a);
    if (best) lg.appendChild(el('span', '', 'Busiest: ' + ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'][best.d] + ' ' + hh(best.h)));
    c.appendChild(lg);
    return c;
  }

  function regionCard() {
    var c = el('div', 'card hp-reg'), hd = el('div', 'head'); hd.appendChild(el('b', '', 'Regions')); c.appendChild(hd);
    var lg = el('div', 'legend'); lg.style.marginBottom = '.4rem';
    [['Mayors', '#fcdd09'], ['Strong candidates', '#2bbd68'], ['Other citizens', '#3a3a3a']].forEach(function (x) { var s = el('span'), i = el('i'); i.style.background = x[1]; s.appendChild(i); s.appendChild(document.createTextNode(x[0])); lg.appendChild(s); });
    c.appendChild(lg);
    var top = Math.max.apply(null, data.regions.map(function (r) { return r.citizens; }).concat([1]));
    data.regions.forEach(function (r) {
      var row = el('div', 'row'), t2 = el('div', 'top2'); t2.appendChild(el('b', '', r.region));
      t2.appendChild(el('span', '', r.mayors + (r.mayors === 1 ? ' mayor · ' : ' mayors · ') + r.strong + ' strong · ' + r.citizens + (r.citizens === 1 ? ' citizen' : ' citizens'))); row.appendChild(t2);
      var st = el('div', 'stack'); st.style.width = (100 * r.citizens / top) + '%';
      [[r.mayors, '#fcdd09'], [r.strong, '#2bbd68'], [r.citizens - r.mayors - r.strong, '#3a3a3a']].forEach(function (x) { var s = el('span'); s.style.cssText = 'height:100%;background:' + x[1] + ';width:' + (100 * Math.max(0, x[0]) / (r.citizens || 1)) + '%'; st.appendChild(s); });
      row.appendChild(st);
      row.style.cursor = 'pointer'; row.title = 'Show ' + r.region + ' in the list';
      row.addEventListener('click', function () { state.region = r.region; var host = c.closest('[data-hp]'); people(host); host.scrollIntoView({ behavior: 'smooth' }); });
      c.appendChild(row);
    });
    if (!data.regions.length) c.appendChild(el('p', 'muted small', 'No regions set yet.'));
    return c;
  }

  function spreadCard(free) {
    var c = el('div', 'card'), hd = el('div', 'head'); hd.appendChild(el('b', '', 'Where the strong fits are')); hd.appendChild(el('span', 'small muted', 'citizens without a town, score ' + STRONG + '+')); c.appendChild(hd);
    var parts = ['mayor', 'holder', 'sniper'].map(function (k) { return { name: ROLES[k].label, value: free.filter(function (p) { return p.score[k] >= STRONG; }).length, color: ROLES[k].c }; });
    var holder = el('div'); c.appendChild(holder);
    if (window.ETH && ETH.bars) ETH.bars(holder, parts, { unit: ' people' });
    return c;
  }

  function settingsCard(host) {
    var c = el('div', 'card'), hd = el('div', 'head'); hd.appendChild(el('b', '', 'Score settings')); c.appendChild(hd);
    var S = data.settings;
    if (!canEdit) {
      c.appendChild(el('p', 'small muted', 'A new town costs ' + fmt(S.townCost) + 'g. New day is at ' + hh(loc(S.newDayHour)) + ' your time.'));
      return c;
    }
    var f = el('form', 'hp-set');
    var l1 = el('label', '', 'Gold to found a town'); var i1 = el('input'); i1.type = 'number'; i1.min = 1; i1.step = 1; i1.value = S.townCost; l1.appendChild(i1);
    var l2 = el('label', '', 'New day (your time)'); var i2 = el('select');
    for (var h = 0; h < 24; h++) { var o = el('option', '', hh(h)); o.value = h; if (h === loc(S.newDayHour)) o.selected = true; i2.appendChild(o); }
    i2.style.cssText = 'background:var(--surface-3);color:var(--text);border:0;border-radius:6px;padding:.45rem .6rem;font:inherit';
    l2.appendChild(i2);
    var b = el('button', 'btn btn-primary btn-sm', 'Save'); b.type = 'submit';
    var msg = el('span', 'small');
    f.appendChild(l1); f.appendChild(l2); f.appendChild(b); f.appendChild(msg);
    f.addEventListener('submit', function (e) {
      e.preventDefault(); b.disabled = true; msg.textContent = '';
      var utc = ((+i2.value - OFF) % 24 + 24) % 24;
      api('/api/dept/home/people/settings', { townCost: parseInt(i1.value, 10), newDayHour: utc })
        .then(function () { data = null; loading = null; return load(); })
        .then(function () { people(host); })
        .catch(function (err) { msg.textContent = err.message; msg.className = 'hp-err'; b.disabled = false; });
    });
    c.appendChild(f);
    return c;
  }

  /* ---------- Shortlist tab ---------- */
  function shortlist(host) {
    host.textContent = '';
    var kan = el('div', 'hp-kan');
    ['shortlisted', 'approached', 'agreed', 'placed'].forEach(function (st) {
      var list = data.people.filter(function (p) { return p.shortlist && p.shortlist.status === st; });
      var col = el('div', 'card'), h = el('h4'); h.appendChild(el('span', '', STATUS[st])); h.appendChild(el('span', '', list.length)); col.appendChild(h);
      list.forEach(function (p) { col.appendChild(mini(p, host)); });
      if (!list.length) col.appendChild(el('p', 'small muted', st === 'shortlisted' ? 'Pick people from the People tab.' : 'Nobody yet.'));
      kan.appendChild(col);
    });
    host.appendChild(kan);

    var no = data.people.filter(function (p) { return p.shortlist && p.shortlist.status === 'declined'; });
    if (no.length) {
      var sh = el('div', 'sec-head'); sh.appendChild(el('h2', 'h-sec', 'Not interested')); host.appendChild(sh);
      var row = el('div', 'hp-kan'); no.forEach(function (p) { row.appendChild(mini(p, host)); }); host.appendChild(row);
    }

    var sh2 = el('div', 'sec-head'); sh2.appendChild(el('h2', 'h-sec', 'Recent changes')); host.appendChild(sh2);
    var log = el('div', 'card'); log.style.padding = '.4rem'; var rows = el('div', 'rows');
    data.log.slice(0, 20).forEach(function (n) {
      var r = el('div', 'row'), a = el('div'); a.appendChild(el('b', '', n.player_name || ''));
      a.appendChild(el('span', 'sub', (n.status === 'removed' ? 'Removed from shortlist' : STATUS[n.status] || n.status) + ' as ' + (ROLES[n.role] ? ROLES[n.role].label.toLowerCase() : n.role) + (n.note ? ' · ' + n.note : '')));
      r.appendChild(a); r.appendChild(el('span', 'small muted', (n.by_name || '') + ' · ' + ago(n.at))); rows.appendChild(r);
    });
    if (!data.log.length) rows.appendChild(el('p', 'empty', 'Nothing yet.'));
    log.appendChild(rows); host.appendChild(log);
  }

  function mini(p, host) {
    var s = p.shortlist, m = el('div', 'hp-mini'); m.style.setProperty('--rc', ROLES[s.role].c);
    var tp = el('div', 'tp'); tp.appendChild(face(p)); var nm = el('b', '', p.name); tp.appendChild(nm);
    tp.appendChild(el('span', 'rl', ROLES[s.role].label + ' ' + p.score[s.role])); m.appendChild(tp);
    nm.addEventListener('click', function () { state.sel = p.uuid; state.role = s.role; state.q = p.name; window.HomePeople.show('people'); });
    if (s.note) m.appendChild(el('p', '', s.note));
    m.appendChild(el('small', '', (p.town || 'no town') + ' · ' + (s.by || '') + ' · ' + ago(s.at)));
    if (canEdit) {
      var sel = el('select'); sel.setAttribute('aria-label', 'Move ' + p.name);
      [['', 'Move to…']].concat(Object.keys(STATUS).filter(function (k) { return k !== s.status; }).map(function (k) { return [k, STATUS[k]]; })).concat([['removed', 'Remove']])
        .forEach(function (x) { var o = el('option', '', x[1]); o.value = x[0]; sel.appendChild(o); });
      sel.addEventListener('change', function () {
        if (!sel.value) return; sel.disabled = true;
        api('/api/dept/home/shortlist', { uuid: p.uuid, role: s.role, status: sel.value, note: s.note || '' })
          .then(function (j) { data.log.unshift({ player_name: p.name, role: s.role, status: sel.value, note: s.note, by_name: j.shortlist ? j.shortlist.by : '', at: new Date().toISOString() }); p.shortlist = j.shortlist; data.figures.agreed = data.people.filter(function (q) { return q.shortlist && q.shortlist.status === 'agreed'; }).length; shortlist(host); })
          .catch(function (e) { sel.disabled = false; m.appendChild(el('span', 'hp-err', e.message)); });
      });
      m.appendChild(sel);
    }
    return m;
  }

  /* ---------- tabs ---------- */
  var hosts = null;
  function show(which) {
    if (!hosts) return;
    Object.keys(hosts.panes).forEach(function (k) { hosts.panes[k].hidden = k !== which; });
    hosts.tabs.forEach(function (b) { b.setAttribute('aria-selected', String(b.getAttribute('data-tab') === which)); });
    if ((which === 'reclaim' && /^#reclaim/.test(location.hash)) || (which === 'newtowns' && /^#newtowns/.test(location.hash))) { /* keep the item in the link */ }
    else try { history.replaceState(null, '', which === 'towns' ? location.pathname + location.search : '#' + which); } catch (e) { /* file:// */ }
    if (which === 'towns') return;
    if (which === 'reclaim') { if (window.HomeReclaim) HomeReclaim.show(hosts.panes.reclaim); return; }
    if (which === 'newtowns') { if (window.HomeNewTowns) HomeNewTowns.show(hosts.panes.newtowns); return; }
    var host = hosts.panes[which];
    if (!data) { host.textContent = ''; host.appendChild(el('p', 'muted', 'Loading…')); }
    load().then(function () { which === 'people' ? people(host) : shortlist(host); }, function (e) {
      host.textContent = '';
      host.appendChild(el('p', 'muted', e.status === 401 || e.status === 403
        ? 'Discord no longer shows you in Home Affairs, so this is closed to you.'
        : 'This could not be loaded right now. Try again in a minute.'));
    });
  }
  function init() {
    var tabs = document.querySelectorAll('[data-tab]'); if (!tabs.length) return;
    hosts = { tabs: Array.prototype.slice.call(tabs), panes: { towns: document.getElementById('haTowns'), people: document.getElementById('haPeople'), shortlist: document.getElementById('haShortlist'), reclaim: document.getElementById('haReclaim'), newtowns: document.getElementById('haNewTowns') } };
    hosts.tabs.forEach(function (b) { b.addEventListener('click', function () { show(b.getAttribute('data-tab')); }); });
    var start = (location.hash || '').slice(1);
    if (start === 'people' || start === 'shortlist') show(start);
    else if (/^reclaim/.test(start)) show('reclaim');
    else if (/^newtowns/.test(start)) show('newtowns');
  }
  window.HomePeople = { init: init, show: show };
})();
