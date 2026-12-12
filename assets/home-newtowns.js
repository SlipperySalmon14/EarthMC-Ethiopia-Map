/* Home Affairs · New towns.
 *
 * The Secretary plans a town (spot, chunks, budget), sends Home Affairs staff
 * to found it, and asks the Treasury for the gold. Founders post progress.
 * The Treasury approves and records what it hands over.
 *
 * Also mounted on the Treasury workspace (mode 'treasury') for approvals.
 * The Worker checks every action; this page only hides what you can't do.
 * Every value from the API goes in with textContent. */
(function () {
  'use strict';
  var PROXY = (window.ETH && ETH.PROXY) || '';
  var host = null, mode = 'home', D = null, cur = null, staff = null, plans = null, busy = false;

  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  function btn(text, cls, fn) { var b = el('button', cls || 'btn btn-outline btn-sm', text); b.type = 'button'; if (fn) b.addEventListener('click', fn); return b; }
  function g(n) { return (window.ETH && ETH.fmt ? ETH.fmt(n || 0) : String(n || 0)) + 'g'; }
  function num(n) { return window.ETH && ETH.fmt ? ETH.fmt(n || 0) : String(n || 0); }
  function input(type, val, ph, label) {
    var i = el('input', 'nt-in'); i.type = type; if (val != null) i.value = val; if (ph) i.placeholder = ph;
    if (label) i.setAttribute('aria-label', label); i.autocomplete = 'off'; i.spellcheck = false; return i;
  }
  function field(label, control, hint) {
    var w = el('label', 'nt-field'); w.appendChild(el('span', 'nt-lab', label)); w.appendChild(control);
    if (hint) w.appendChild(el('span', 'nt-hint', hint)); return w;
  }
  var FACES = ['#e8a87c', '#7cc6e8', '#b4e87c', '#e87cb6', '#c9a6ff', '#ffd36e', '#7ce8c9', '#ff9a7c'];
  function face(name) {
    name = String(name || '?'); var h = 0; for (var i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
    var f = el('span', 'hp-face', name.replace(/[^A-Za-z0-9]/g, '').slice(0, 2).toUpperCase());
    f.style.setProperty('--fc', FACES[h % FACES.length]); f.setAttribute('aria-hidden', 'true'); return f;
  }
  function ago(iso) {
    var m = (Date.now() - Date.parse(iso)) / 60000; if (!isFinite(m)) return '';
    if (m < 1) return 'just now';
    if (m < 60) return Math.round(m) + ' min ago';
    if (m < 1440) return Math.round(m / 60) + ' h ago';
    var d = Math.round(m / 1440); return d === 1 ? 'yesterday' : d + ' days ago';
  }
  function lastOn(r) {
    if (r.online) return 'Online now';
    if (r.lastOnline == null) return 'Unknown';
    var m = (Date.now() - r.lastOnline) / 60000;
    if (m < 60) return Math.max(1, Math.round(m)) + ' min ago';
    if (m < 1440) return Math.round(m / 60) + ' h ago';
    var d = Math.floor(m / 1440); return d === 1 ? 'Yesterday' : d + ' days ago';
  }
  var STATUS = { draft: 'Planning', asked: 'Waiting on the Treasury', approved: 'Being founded', done: 'Founded', cancelled: 'Cancelled' };
  function pill(st) { return el('span', 'st nt-st ' + st, STATUS[st] || st); }

  function api(path, body) {
    return fetch(PROXY + path, body ? { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : { credentials: 'include' })
      .then(function (r) {
        return r.json().catch(function () { return {}; }).then(function (j) {
          if (!r.ok || j.ok === false) { var e = new Error(j.detail || 'Something went wrong. Try again in a minute.'); e.status = r.status; throw e; }
          return j;
        });
      }, function () { throw new Error('The site couldn\'t be reached. Check your connection.'); });
  }
  function closed(e) { return e && (e.status === 401 || e.status === 403) && !e.message; }
  function flash(where, msg, bad) {
    var p = where.querySelector('.nt-flash'); if (!p) { p = el('p', 'nt-flash'); where.appendChild(p); }
    p.textContent = msg; p.classList.toggle('bad', !!bad);
  }
  function setHash(h) { if (mode !== 'home') return; try { history.replaceState(null, '', h); } catch (e) { /* file:// */ } }

  /* ---------------- list ---------------- */
  function load() {
    return api('/api/dept/home/newtowns').then(function (j) { D = j; return j; });
  }
  function show(h, opts) {
    host = h; mode = (opts && opts.mode) || 'home';
    host.textContent = ''; host.appendChild(el('p', 'muted', 'Loading…'));
    var want = mode === 'home' ? (location.hash.match(/^#newtowns=(\d+)/) || [])[1] : null;
    load().then(function () { if (want) open(Number(want)); else drawList(); }, function (e) {
      host.textContent = '';
      host.appendChild(el('p', 'muted', e.status === 401 || e.status === 403
        ? 'Discord no longer shows you in Home Affairs, so this is closed to you.' : e.message));
    });
  }

  function stepsOf(p) {
    var L = p.live || {};
    var ok = L.exists && !L.error;
    var pickIsMayor = ok && p.mayorPick && L.mayor && L.mayor.toLowerCase() === p.mayorPick.toLowerCase();
    return [
      { k: 'team', t: 'Founders picked', done: p.founders.length > 0 },
      { k: 'gold', t: 'Gold approved', done: p.approved > 0 },
      { k: 'town', t: 'Town made', done: !!ok },
      { k: 'nation', t: 'In Ethiopia', done: !!(ok && L.nation === 'Ethiopia') },
      { k: 'res', t: 'Residents', done: !!(ok && L.residents && L.residents.length >= p.targetResidents) },
      { k: 'mayor', t: 'Mayor handed over', done: !!pickIsMayor },
      { k: 'discord', t: 'Mayor in the Discord', done: !!(pickIsMayor && (L.mayorDiscord === true || p.discordDone)) },
      { k: 'build', t: 'Starter build', done: !!p.buildDone },
    ];
  }

  function drawList() {
    cur = null; setHash('#newtowns');
    host.textContent = '';
    var P = D.projects;
    if (mode === 'treasury') {
      var want = P.filter(function (p) { return p.status === 'asked' || (p.status === 'approved' && p.approved > p.paid); });
      if (!want.length) { host.appendChild(el('p', 'empty', 'Nothing waiting.')); return; }
      var gridT = el('div', 'nt-grid'); want.forEach(function (p) { gridT.appendChild(card(p)); }); host.appendChild(gridT);
      return;
    }
    var open_ = P.filter(function (p) { return p.status === 'draft' || p.status === 'asked' || p.status === 'approved'; });
    var figs = el('div', 'grid figs nt-figs');
    [[open_.length, 'towns being planned or founded', true], [P.filter(function (p) { return p.status === 'asked'; }).length, 'waiting on the Treasury'],
     [P.filter(function (p) { return p.status === 'done'; }).length, 'founded'], [g(P.reduce(function (a, p) { return a + (p.paid || 0); }, 0)), 'paid out so far']]
      .forEach(function (f) { var c = el('div', 'card stat' + (f[2] ? ' lead' : '')); c.appendChild(el('span', 'v', String(f[0]))); c.appendChild(el('span', 'k', f[1])); figs.appendChild(c); });
    host.appendChild(figs);

    var head = el('div', 'sec-head nt-head'); head.appendChild(el('h2', 'h-sec', 'New towns'));
    if (D.access === 'edit') head.appendChild(btn('Plan a new town', 'btn btn-light btn-sm', function () { drawForm(null); }));
    host.appendChild(head);

    var mine = open_.filter(function (p) { return p.mine; });
    if (mine.length) {
      host.appendChild(el('h3', 'nt-sub', 'You\'re founding'));
      var gm = el('div', 'nt-grid'); mine.forEach(function (p) { gm.appendChild(card(p)); }); host.appendChild(gm);
      host.appendChild(el('h3', 'nt-sub', 'All plans'));
    }
    if (!P.length) {
      host.appendChild(el('p', 'empty', D.access === 'edit' ? 'No new towns yet. Plan one to get started.' : 'No new towns yet.'));
      return;
    }
    var gridA = el('div', 'nt-grid');
    P.forEach(function (p) { if (!(p.mine && open_.indexOf(p) >= 0)) gridA.appendChild(card(p)); });
    host.appendChild(gridA);
  }

  function card(p) {
    var c = el('button', 'card nt-card ' + p.status); c.type = 'button';
    var top = el('div', 'nt-card-top');
    var nm = el('div'); nm.appendChild(el('b', 'nt-name', p.townName || p.name));
    nm.appendChild(el('span', 'nt-meta', p.x != null ? 'X ' + p.x + ', Z ' + p.z + (p.chunks ? ' · ' + p.chunks + ' chunks' : '') : ''));
    top.appendChild(nm); top.appendChild(pill(p.status)); c.appendChild(top);
    var facts = el('div', 'nt-facts');
    var fs = el('span', 'nt-people');
    p.founders.slice(0, 5).forEach(function (f) { fs.appendChild(face(f.name || f.discordName)); });
    fs.appendChild(el('span', '', p.founders.length ? p.founders.map(function (f) { return f.name || f.discordName; }).join(', ') : 'No founders yet'));
    facts.appendChild(fs);
    facts.appendChild(el('span', 'nt-money', p.approved ? g(p.paid) + ' of ' + g(p.approved) + ' paid' : p.total ? g(p.total) + ' budget' : 'No budget yet'));
    c.appendChild(facts);
    c.addEventListener('click', function () { open(p.id); });
    return c;
  }

  /* ---------------- one town ---------------- */
  function open(id) {
    if (busy) return; busy = true;
    host.textContent = ''; host.appendChild(el('p', 'muted', 'Loading…'));
    api('/api/dept/home/newtowns/one?id=' + encodeURIComponent(id)).then(function (j) {
      busy = false; cur = j.project; setHash('#newtowns=' + cur.id); drawDetail();
    }, function (e) { busy = false; host.textContent = ''; host.appendChild(el('p', 'muted', e.message)); host.appendChild(btn('Back', 'linkbtn', back)); });
  }
  function back() { load().then(drawList, drawList); }
  function reload() { return api('/api/dept/home/newtowns/one?id=' + cur.id).then(function (j) { cur = j.project; drawDetail(); }); }
  function act(path, body, where, okMsg) {
    return api(path, body).then(function () { return reload().then(function () { if (okMsg) flash(host.querySelector('.nt-top') || host, okMsg); }); },
      function (e) { flash(where, e.message, true); });
  }

  function drawDetail() {
    var p = cur, L = p.live || null, edit = D.access === 'edit', founder = p.mine && !!D.access;
    var canStep = (edit || founder) && (p.status !== 'done' && p.status !== 'cancelled');
    host.textContent = '';
    host.appendChild(btn('← ' + (mode === 'treasury' ? 'Waiting for gold' : 'New towns'), 'linkbtn nt-back', back));

    /* header */
    var top = el('div', 'card nt-top ' + p.status);
    var row = el('div', 'nt-top-row');
    var t = el('div'); t.appendChild(el('b', 'nt-title', p.townName || p.name));
    var sub = [];
    if (p.townName && p.townName !== p.name) sub.push('Planned as ' + p.name);
    if (p.x != null) sub.push('X ' + p.x + ', Z ' + p.z);
    if (p.chunks) sub.push(p.chunks + ' chunks');
    if (p.planTown) sub.push('from the map plan');
    t.appendChild(el('span', 'nt-meta', sub.join(' · ')));
    row.appendChild(t); row.appendChild(pill(p.status)); top.appendChild(row);
    if (p.note) top.appendChild(el('p', 'nt-note', p.note));
    var acts = el('div', 'nt-acts');
    if (p.x != null) {
      var a = el('a', 'btn btn-light btn-sm', 'Open on the map');
      a.href = 'map.html?goto=' + encodeURIComponent(p.x + ',' + p.z) + (p.mine ? '&found=' + encodeURIComponent(p.planTown || p.name) : '');
      acts.appendChild(a);
      var cp = btn('Copy coordinates', 'btn btn-outline btn-sm', function () {
        if (navigator.clipboard) navigator.clipboard.writeText(p.x + ' ' + p.z).then(function () { cp.textContent = 'Copied'; setTimeout(function () { cp.textContent = 'Copy coordinates'; }, 1400); });
      }); acts.appendChild(cp);
    }
    if (edit && mode === 'home') {
      var st = p.status;
      if (st !== 'done' && st !== 'cancelled') acts.appendChild(btn('Edit', 'btn btn-outline btn-sm', function () { drawForm(p); }));
      if (st === 'draft' && p.total > 0) acts.appendChild(btn('Ask the Treasury for ' + g(p.total), 'btn btn-primary btn-sm', function () { act('/api/dept/home/newtowns/status', { id: p.id, action: 'ask' }, top, 'Sent to the Treasury.'); }));
      if (st === 'asked') acts.appendChild(btn('Take the request back', 'btn btn-outline btn-sm', function () { act('/api/dept/home/newtowns/status', { id: p.id, action: 'unask' }, top); }));
      if ((st === 'approved' || st === 'draft') && p.townName) acts.appendChild(btn('Mark as founded', 'btn btn-primary btn-sm', function () { act('/api/dept/home/newtowns/status', { id: p.id, action: 'done' }, top, 'Marked as founded.'); }));
      if (st === 'done' || st === 'cancelled') acts.appendChild(btn('Reopen', 'btn btn-outline btn-sm', function () { act('/api/dept/home/newtowns/status', { id: p.id, action: 'reopen' }, top); }));
      if (st !== 'done' && st !== 'cancelled') acts.appendChild(btn('Cancel plan', 'linkbtn nt-danger', function (ev) {
        var b = ev.currentTarget; if (b.dataset.sure) return act('/api/dept/home/newtowns/status', { id: p.id, action: 'cancel' }, top);
        b.dataset.sure = '1'; b.textContent = 'Cancel it? Click again';
      }));
    }
    top.appendChild(acts);
    if (p.denyReason && p.status !== 'asked') top.appendChild(el('p', 'nt-warn', 'The Treasury turned down the last request: ' + p.denyReason));
    host.appendChild(top);

    var cols = el('div', 'nt-cols'); var left = el('div', 'nt-col'), right = el('div', 'nt-col');
    cols.appendChild(left); cols.appendChild(right); host.appendChild(cols);

    /* steps */
    var steps = stepsOf(p), doneN = steps.filter(function (s) { return s.done; }).length;
    var sc = el('div', 'card nt-steps');
    var sh = el('div', 'head'); sh.appendChild(el('b', '', 'Progress')); sh.appendChild(el('span', 'small muted', doneN + ' of ' + steps.length)); sc.appendChild(sh);
    var bar = el('div', 'nt-bar'); var bi = el('span'); bi.style.width = Math.round(doneN / steps.length * 100) + '%'; bar.appendChild(bi); sc.appendChild(bar);
    if (L && L.error) sc.appendChild(el('p', 'nt-warn', L.error + ' The town checks below may be out of date.'));
    var ol = el('ol', 'nt-list');
    steps.forEach(function (s) {
      var li = el('li', s.done ? 'done' : ''); li.appendChild(el('span', 'nt-tick', s.done ? '✓' : ''));
      var body = el('div', 'nt-step'); body.appendChild(el('b', '', s.t));
      stepDetail(s.k, p, L, canStep, edit, body);
      li.appendChild(body); ol.appendChild(li);
    });
    sc.appendChild(ol);
    left.appendChild(sc);

    /* residents */
    if (L && L.exists && L.residents && L.residents.length) {
      var rc = el('div', 'card nt-res');
      var rh = el('div', 'head'); rh.appendChild(el('b', '', 'Residents of ' + L.name)); rh.appendChild(el('span', 'small muted', L.residents.length + ' of ' + p.targetResidents + ' wanted')); rc.appendChild(rh);
      var tbl = el('table', 't'); var tb = el('tbody');
      L.residents.forEach(function (r) {
        var tr = el('tr'); var td = el('td'); var line = el('span', 'nt-line'); line.appendChild(face(r.name)); line.appendChild(el('b', '', r.name));
        if (L.mayor && L.mayor.toLowerCase() === r.name.toLowerCase()) line.appendChild(el('span', 'tag nt-tag-ok', 'Mayor'));
        if (p.founders.some(function (f) { return f.name && f.name.toLowerCase() === r.name.toLowerCase(); })) line.appendChild(el('span', 'tag nt-tag', 'Founder'));
        td.appendChild(line); tr.appendChild(td);
        tr.appendChild(el('td', 'nt-last' + (r.online ? ' on' : ''), lastOn(r)));
        tr.appendChild(el('td', 'small muted hide-sm', r.linked ? 'Discord linked' : ''));
        tb.appendChild(tr);
      });
      tbl.appendChild(tb); rc.appendChild(tbl); left.appendChild(rc);
    }

    /* founders */
    right.appendChild(foundersCard(p, edit && mode === 'home' && p.status !== 'done' && p.status !== 'cancelled'));
    /* gold */
    right.appendChild(goldCard(p));
    /* log */
    var lc = el('div', 'card nt-log'); lc.appendChild(el('b', 'nt-log-h', 'Updates'));
    if (canStep) {
      var f = el('form', 'nt-post'); var ti = input('text', '', 'Post an update', 'Post an update'); ti.maxLength = 500;
      var pb = btn('Post', 'btn btn-light btn-sm'); pb.type = 'submit'; f.appendChild(ti); f.appendChild(pb);
      f.addEventListener('submit', function (e) { e.preventDefault(); if (!ti.value.trim()) return; act('/api/dept/home/newtowns/progress', { id: p.id, note: ti.value }, f); });
      lc.appendChild(f);
    }
    if (!p.log.length) lc.appendChild(el('p', 'empty', 'Nothing yet.'));
    p.log.forEach(function (x) {
      var it = el('div', 'nt-log-it ' + x.kind); var tx = el('div');
      tx.appendChild(el('b', '', x.actor || 'Someone')); tx.appendChild(document.createTextNode(' ' + (x.kind === 'note' ? '' : x.text.charAt(0).toLowerCase() + x.text.slice(1))));
      if (x.kind === 'note') tx.appendChild(el('span', 'nt-said', x.text));
      it.appendChild(tx); it.appendChild(el('span', 'small muted', ago(x.at))); lc.appendChild(it);
    });
    right.appendChild(lc);
  }

  function stepDetail(k, p, L, canStep, edit, body) {
    var ok = L && L.exists && !L.error;
    var line = function (t) { body.appendChild(el('span', 'nt-why', t)); };
    if (k === 'team') { line(p.founders.length ? p.founders.map(function (f) { return f.name || f.discordName; }).join(', ') : 'Add Home Affairs staff on the right.'); return; }
    if (k === 'gold') {
      if (p.approved) line(g(p.approved) + ' approved by ' + (p.approvedBy || 'the Treasury') + (p.paid ? ', ' + g(p.paid) + ' paid' : ''));
      else line(p.status === 'asked' ? 'Waiting on the Treasury.' : p.total ? 'Not asked for yet.' : 'Set a budget first.');
      return;
    }
    if (k === 'town') {
      if (ok) line(L.name + (L.chunks != null ? ' · ' + L.chunks + ' chunks' : '') + (L.ruined ? ' · fallen' : ''));
      else if (p.townName && L && !L.exists) line(p.townName + ' isn\'t on the server any more.');
      else line('Go to the spot and run /t new <name>, then link it here.');
      if (canStep) {
        var f = el('form', 'nt-inline'); var i = input('text', p.townName || '', 'Town name in game', 'Town name in game'); i.maxLength = 40;
        var b = btn(p.townName ? 'Change' : 'Link town', 'btn btn-outline btn-sm'); b.type = 'submit'; f.appendChild(i); f.appendChild(b);
        f.addEventListener('submit', function (e) { e.preventDefault(); b.disabled = true; b.textContent = 'Checking…'; act('/api/dept/home/newtowns/progress', { id: p.id, townName: i.value }, f).then(function () { b.disabled = false; }); });
        body.appendChild(f);
      }
      return;
    }
    if (k === 'nation') { line(ok ? (L.nation === 'Ethiopia' ? 'Joined.' : L.nation ? 'In ' + L.nation + ' at the moment.' : 'Not in a nation yet. Get it invited into Ethiopia.') : 'Once the town is made.'); return; }
    if (k === 'res') { line(ok ? (L.residents.length + ' of ' + p.targetResidents + ' wanted') : 'Recruit once the town is made. Aim for ' + p.targetResidents + '.'); return; }
    if (k === 'mayor') {
      if (!ok) { line('Once there are residents, pick the best one to run it.'); return; }
      var pickIsMayor = p.mayorPick && L.mayor && L.mayor.toLowerCase() === p.mayorPick.toLowerCase();
      if (pickIsMayor) line(p.mayorPick + ' is mayor.');
      else if (p.mayorPick) line('Hand it to ' + p.mayorPick + ' with /t set mayor ' + p.mayorPick + '. Mayor now: ' + (L.mayor || 'nobody') + '.');
      else line('Pick the resident best suited to run it. Mayor now: ' + (L.mayor || 'nobody') + '.');
      if (canStep) {
        var sel = el('select', 'nt-in'); sel.setAttribute('aria-label', 'Pick the mayor');
        var o0 = el('option', '', 'Pick the mayor…'); o0.value = ''; sel.appendChild(o0);
        L.residents.forEach(function (r) {
          if (p.founders.some(function (f) { return f.name && f.name.toLowerCase() === r.name.toLowerCase(); })) return;
          var o = el('option', '', r.name + ' · ' + lastOn(r).toLowerCase()); o.value = r.name; if (p.mayorPick === r.name) o.selected = true; sel.appendChild(o);
        });
        var w = el('div', 'nt-inline'); w.appendChild(sel);
        w.appendChild(btn('Save', 'btn btn-outline btn-sm', function () { act('/api/dept/home/newtowns/progress', { id: p.id, mayorPick: sel.value }, w); }));
        body.appendChild(w);
      }
      return;
    }
    if (k === 'discord') {
      if (!p.mayorPick) { line('Once the mayor is picked.'); return; }
      if (L && L.mayorDiscord === true) { line(p.mayorPick + ' is in the server.'); return; }
      line(L && L.mayorDiscord === false ? p.mayorPick + ' linked a Discord that isn\'t in our server yet. Send them the invite.'
        : 'Can\'t tell yet. Ask ' + p.mayorPick + ' to link their Discord with /discord link in game, or tick this once they\'ve joined.');
      if (canStep) body.appendChild(tick(p.discordDone, 'They\'ve joined', function (v) { return act('/api/dept/home/newtowns/progress', { id: p.id, discordDone: v }, body); }));
      return;
    }
    if (k === 'build') {
      line(p.buildDone ? 'Done.' : 'Roads, a few buildings, whatever the plan says' + (p.chunks ? ' across ' + p.chunks + ' chunks.' : '.'));
      if (canStep) body.appendChild(tick(p.buildDone, 'Done', function (v) { return act('/api/dept/home/newtowns/progress', { id: p.id, buildDone: v }, body); }));
    }
  }
  function tick(on, label, fn) {
    var l = el('label', 'nt-check'); var c = document.createElement('input'); c.type = 'checkbox'; c.checked = !!on;
    c.addEventListener('change', function () { c.disabled = true; fn(c.checked); });
    l.appendChild(c); l.appendChild(document.createTextNode(' ' + label)); return l;
  }

  function foundersCard(p, canEdit) {
    var c = el('div', 'card nt-team');
    var h = el('div', 'head'); h.appendChild(el('b', '', 'Founders')); c.appendChild(h);
    if (!p.founders.length) c.appendChild(el('p', 'empty', 'Nobody yet.'));
    p.founders.forEach(function (f) {
      var r = el('div', 'nt-person'); r.appendChild(face(f.name || f.discordName));
      var t = el('div', 'nt-pt'); var b = el('b', '', f.name || f.discordName);
      t.appendChild(b); if (f.lead) t.appendChild(el('span', 'tag nt-tag-ok', 'Lead'));
      t.appendChild(el('span', 'nt-meta', f.mayorOf ? 'Mayor of ' + f.mayorOf + ', so can\'t move town easily' : (f.discordName ? '@' + f.discordName : '')));
      r.appendChild(t);
      if (canEdit) {
        var a = el('div', 'nt-pa');
        if (!f.lead) a.appendChild(btn('Make lead', 'linkbtn', function () { act('/api/dept/home/newtowns/founders', { id: p.id, lead: f.discordId }, c); }));
        a.appendChild(btn('Remove', 'linkbtn', function () { act('/api/dept/home/newtowns/founders', { id: p.id, remove: f.discordId }, c); }));
        r.appendChild(a);
      }
      c.appendChild(r);
    });
    if (canEdit) {
      var w = el('div', 'nt-inline nt-add');
      var sel = el('select', 'nt-in'); sel.setAttribute('aria-label', 'Add a founder');
      var o0 = el('option', '', 'Loading staff…'); o0.value = ''; sel.appendChild(o0); sel.disabled = true;
      var add = btn('Add', 'btn btn-outline btn-sm', function () { if (sel.value) act('/api/dept/home/newtowns/founders', { id: p.id, add: sel.value }, c); });
      w.appendChild(sel); w.appendChild(add); c.appendChild(w);
      (staff ? Promise.resolve({ staff: staff }) : api('/api/dept/home/newtowns/staff')).then(function (j) {
        staff = j.staff; sel.textContent = ''; sel.disabled = false;
        var on = {}; p.founders.forEach(function (f) { on[f.discordId] = 1; });
        var left = staff.filter(function (s) { return !on[s.discordId]; });
        var first = el('option', '', left.length ? 'Add Home Affairs staff…' : 'Everyone in Home Affairs is on it'); first.value = ''; sel.appendChild(first);
        left.forEach(function (s) {
          var bits = [s.name || s.discordName];
          bits.push(s.mayorOf ? 'mayor of ' + s.mayorOf : 'free to move');
          if (s.founding) bits.push('on ' + s.founding + ' other plan' + (s.founding === 1 ? '' : 's'));
          if (!s.name) bits.push('no Minecraft name linked');
          var o = el('option', '', bits.join(' · ')); o.value = s.discordId; sel.appendChild(o);
        });
      }, function () { sel.textContent = ''; var o = el('option', '', 'Staff couldn\'t be loaded'); o.value = ''; sel.appendChild(o); });
      c.appendChild(el('p', 'nt-hint', 'Staff who aren\'t mayors are listed first. They need to have signed in on this site once.'));
    }
    return c;
  }

  function goldCard(p) {
    var c = el('div', 'card nt-gold');
    var h = el('div', 'head'); h.appendChild(el('b', '', 'Gold from the nation bank')); c.appendChild(h);
    var lines = el('div', 'nt-lines');
    (p.budget || []).forEach(function (l) { var r = el('div', 'nt-li'); r.appendChild(el('span', '', l.label)); r.appendChild(el('span', 'gold', g(l.gold))); lines.appendChild(r); });
    var tot = el('div', 'nt-li tot'); tot.appendChild(el('span', '', 'Budget')); tot.appendChild(el('span', 'gold', g(p.total))); lines.appendChild(tot);
    if (p.approved) { var ap = el('div', 'nt-li'); ap.appendChild(el('span', '', 'Approved')); ap.appendChild(el('span', 'gold', g(p.approved))); lines.appendChild(ap); }
    if (p.paid) { var pd = el('div', 'nt-li'); pd.appendChild(el('span', '', 'Paid out')); pd.appendChild(el('span', 'gold', g(p.paid))); lines.appendChild(pd); }
    c.appendChild(lines);

    if (p.payments.length) {
      c.appendChild(el('span', 'nt-lab', 'Payments'));
      p.payments.forEach(function (x) {
        var r = el('div', 'nt-pay'); var t = el('div');
        t.appendChild(el('b', 'gold', g(x.amount))); t.appendChild(document.createTextNode(' to ' + x.to));
        t.appendChild(el('span', 'nt-meta', 'by ' + (x.by || '?') + ', ' + ago(x.at) + (x.note ? ' · ' + x.note : '')));
        r.appendChild(t);
        if (x.received) r.appendChild(el('span', 'st handled', 'Received'));
        else if (x.mine) r.appendChild(btn('I got it', 'btn btn-primary btn-sm', function () { act('/api/dept/home/newtowns/received', { paymentId: x.id }, c); }));
        else r.appendChild(el('span', 'st', 'Not confirmed'));
        c.appendChild(r);
      });
    }

    if (D.gold && (p.status === 'asked' || p.status === 'approved')) {
      var tw = el('div', 'nt-tres'); c.appendChild(tw);
      if (p.status === 'asked') {
        tw.appendChild(el('b', 'nt-tres-h', 'Home Affairs is asking for ' + g(p.total) + (p.approved ? ' in total (' + g(p.approved) + ' approved before)' : '')));
        var amt = input('number', p.total, '', 'Gold to approve'); amt.min = 1; amt.max = p.total;
        var why = input('text', '', 'Reason, if turning it down', 'Reason'); why.maxLength = 300;
        var r1 = el('div', 'nt-inline'); r1.appendChild(field('Gold to approve', amt));
        r1.appendChild(btn('Approve', 'btn btn-primary btn-sm', function () { act('/api/dept/home/newtowns/decide', { id: p.id, action: 'approve', amount: Number(amt.value) }, tw, 'Approved.'); }));
        tw.appendChild(r1);
        var r2 = el('div', 'nt-inline'); r2.appendChild(why);
        r2.appendChild(btn('Turn down', 'btn btn-outline btn-sm', function () { act('/api/dept/home/newtowns/decide', { id: p.id, action: 'deny', reason: why.value }, tw); }));
        tw.appendChild(r2);
      }
      var left = p.approved - p.paid;
      if (left > 0 && p.founders.length) {
        tw.appendChild(el('b', 'nt-tres-h', 'Record a payment'));
        tw.appendChild(el('p', 'nt-hint', 'Hand the gold over in game first, then record it here. ' + g(left) + ' left to pay.'));
        var pa = input('number', left, '', 'Gold paid'); pa.min = 1; pa.max = left;
        var to = el('select', 'nt-in'); to.setAttribute('aria-label', 'Paid to');
        p.founders.forEach(function (f) { var o = el('option', '', f.name || f.discordName); o.value = f.discordId; if (f.lead) o.selected = true; to.appendChild(o); });
        var nt = input('text', '', 'Note (optional)', 'Note'); nt.maxLength = 200;
        var r3 = el('div', 'nt-pay-form'); r3.appendChild(field('Gold', pa)); r3.appendChild(field('Paid to', to)); r3.appendChild(field('Note', nt));
        tw.appendChild(r3);
        tw.appendChild(btn('Record payment', 'btn btn-light btn-sm', function (ev) {
          ev.currentTarget.disabled = true;
          act('/api/dept/home/newtowns/pay', { id: p.id, amount: Number(pa.value), to: to.value, note: nt.value }, tw, 'Payment recorded in the ledger.');
        }));
      } else if (left > 0) tw.appendChild(el('p', 'nt-hint', 'Payments go to a founder. Home Affairs hasn\'t added any yet.'));
    }
    return c;
  }

  /* ---------------- plan form ---------------- */
  function drawForm(p) {
    host.textContent = '';
    host.appendChild(btn('← ' + (p ? p.townName || p.name : 'New towns'), 'linkbtn nt-back', function () { p ? open(p.id) : drawList(); }));
    var c = el('form', 'card nt-form'); host.appendChild(c);
    c.appendChild(el('h2', 'nt-form-h', p ? 'Edit plan' : 'Plan a new town'));
    var costs = D.costs || { townCost: 64, chunkCost: 16 };

    var name = input('text', p ? p.name : '', 'e.g. Lalibela', 'Town name'); name.maxLength = 40; name.required = true;
    c.appendChild(field('Name', name, 'It can change when the town is made.'));

    /* where */
    var where = el('div', 'nt-field'); where.appendChild(el('span', 'nt-lab', 'Where'));
    var chips = el('div', 'chips'); var fromPlan = !!(p ? p.planTown : true);
    var cA = el('button', 'chip', 'From a map plan'), cB = el('button', 'chip', 'Coordinates'); cA.type = cB.type = 'button';
    chips.appendChild(cA); chips.appendChild(cB); where.appendChild(chips);
    var planBox = el('div', 'nt-where'), xyBox = el('div', 'nt-where nt-xy');
    var planSel = el('select', 'nt-in'); planSel.setAttribute('aria-label', 'Town from a map plan'); planBox.appendChild(planSel);
    var x = input('number', p && p.x != null ? p.x : '', 'X', 'X'), z = input('number', p && p.z != null ? p.z : '', 'Z', 'Z');
    xyBox.appendChild(field('X', x)); xyBox.appendChild(field('Z', z));
    where.appendChild(planBox); where.appendChild(xyBox);
    var whereHint = el('span', 'nt-hint'); where.appendChild(whereHint);
    c.appendChild(where);
    function setWhere(v) {
      fromPlan = v; cA.setAttribute('aria-pressed', String(v)); cB.setAttribute('aria-pressed', String(!v));
      planBox.hidden = !v; xyBox.hidden = v;
      whereHint.textContent = v ? 'Draw the town in the map\'s Planning tab (New town), save it as a plan, and it shows up here.' : 'Its home block. Founders get it on their map.';
    }
    cA.addEventListener('click', function () { setWhere(true); }); cB.addEventListener('click', function () { setWhere(false); });
    var o0 = el('option', '', 'Loading map plans…'); o0.value = ''; planSel.appendChild(o0);
    (plans ? Promise.resolve({ plans: plans }) : api('/api/dept/home/newtowns/plans')).then(function (j) {
      plans = j.plans; planSel.textContent = '';
      var f = el('option', '', plans.length ? 'Pick a town…' : 'No new towns in saved map plans yet'); f.value = ''; planSel.appendChild(f);
      plans.forEach(function (t, i) {
        var o = el('option', '', t.town + ' · ' + t.planName + ' · ' + t.chunks + ' chunks'); o.value = String(i);
        if (p && p.planId === t.planId && p.planTown === t.town) o.selected = true; planSel.appendChild(o);
      });
      if (!plans.length && !p) setWhere(false);
    }, function () { planSel.textContent = ''; var o = el('option', '', 'Map plans couldn\'t be loaded'); o.value = ''; planSel.appendChild(o); });
    planSel.addEventListener('change', function () {
      var t = plans && plans[Number(planSel.value)]; if (!t || planSel.value === '') return;
      if (!name.value.trim()) name.value = t.town;
      if (t.chunks) { chunks.value = t.chunks; syncChunkLine(); }
    });
    setWhere(fromPlan);

    var chunks = input('number', p ? p.chunks : 9, '', 'Chunks'); chunks.min = 1; chunks.max = 2000;
    var target = input('number', p ? p.targetResidents : 5, '', 'Residents to recruit'); target.min = 1; target.max = 100;
    var two = el('div', 'nt-two'); two.appendChild(field('Chunks', chunks)); two.appendChild(field('Residents to recruit', target)); c.appendChild(two);

    /* budget */
    var bw = el('div', 'nt-field'); bw.appendChild(el('span', 'nt-lab', 'Budget'));
    var rows = el('div', 'nt-brows'); bw.appendChild(rows);
    var total = el('div', 'nt-btotal'); bw.appendChild(total);
    function addRow(label, gold) {
      var r = el('div', 'nt-brow');
      var l = input('text', label, 'What it\'s for', 'What it\'s for'); l.maxLength = 60;
      var v = input('number', gold, '0', 'Gold'); v.min = 0; v.max = 1000000;
      var x_ = btn('×', 'linkbtn nt-x', function () { r.remove(); sum(); }); x_.setAttribute('aria-label', 'Remove line');
      l.addEventListener('input', sum); v.addEventListener('input', function () { r.dataset.touched = '1'; sum(); });
      r.appendChild(l); r.appendChild(v); r.appendChild(x_); rows.appendChild(r);
    }
    function lines() {
      return Array.prototype.map.call(rows.children, function (r) { var i = r.querySelectorAll('input'); return { label: i[0].value.trim(), gold: Math.max(0, parseInt(i[1].value, 10) || 0) }; })
        .filter(function (l) { return l.label; });
    }
    function sum() { total.textContent = 'Total ' + g(lines().reduce(function (a, l) { return a + l.gold; }, 0)); }
    function syncChunkLine() {
      Array.prototype.forEach.call(rows.children, function (r) {
        var i = r.querySelectorAll('input');
        if (i[0].value.trim().toLowerCase() === 'chunks' && !r.dataset.touched) i[1].value = Math.max(0, (parseInt(chunks.value, 10) || 1) - 1) * costs.chunkCost;
      }); sum();
    }
    chunks.addEventListener('input', syncChunkLine);
    if (p && p.budget && p.budget.length) p.budget.forEach(function (l) { addRow(l.label, l.gold); });
    else { addRow('Town', costs.townCost); addRow('Chunks', Math.max(0, (parseInt(chunks.value, 10) || 1) - 1) * costs.chunkCost); addRow('Starter build', 0); }
    bw.appendChild(btn('Add a line', 'linkbtn nt-addline', function () { addRow('', 0); }));
    sum();
    c.appendChild(bw);
    if (p && p.status === 'approved') c.appendChild(el('p', 'nt-hint', 'Going over the ' + g(p.approved) + ' already approved sends it back to the Treasury.'));

    var note = el('textarea', 'nt-in'); note.maxLength = 1000; note.value = p ? p.note : ''; note.placeholder = 'What the town is for, what to build first';
    c.appendChild(field('Notes', note));

    var save = btn(p ? 'Save' : 'Save plan', 'btn btn-light btn-sm'); save.type = 'submit';
    var bar = el('div', 'nt-acts'); bar.appendChild(save); c.appendChild(bar);
    c.addEventListener('submit', function (e) {
      e.preventDefault(); if (busy) return;
      var body = { name: name.value, chunks: Number(chunks.value), targetResidents: Number(target.value), budget: lines(), note: note.value };
      if (p) body.id = p.id;
      if (fromPlan) {
        var t = plans && planSel.value !== '' ? plans[Number(planSel.value)] : null;
        if (!t) return flash(c, 'Pick a town from a map plan, or switch to coordinates.', true);
        body.planId = t.planId; body.planTown = t.town;
      } else { body.x = x.value; body.z = z.value; }
      busy = true; save.disabled = true;
      api('/api/dept/home/newtowns/save', body).then(function (j) { busy = false; load(); open(j.id); },
        function (err) { busy = false; save.disabled = false; flash(c, err.message, true); });
    });
  }

  window.HomeNewTowns = { show: show };
})();
