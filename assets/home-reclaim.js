/* Home Affairs · Reclaim tab.
 *
 * A fallen town stays a ruin for 72 hours and any of its residents can bring
 * it back with /t reclaim. This finds them: every resident, inactive ones
 * included, with when they were last on and the Discord they linked in game.
 *
 * Reads GET /api/dept/home/reclaim?town=, which the Worker only answers for
 * Home Affairs. Every value from the API goes in with textContent. */
(function () {
  'use strict';
  var PROXY = (window.ETH && ETH.PROXY) || '';
  var host = null, data = null, filter = 'all', busy = false, tick = null;
  var fallen = null, fallenErr = null, scope = (function () { try { return localStorage.getItem('rcScope') || 'ethiopia'; } catch (e) { return 'ethiopia'; } })();
  var COST = 128;

  function el(tag, cls, text) { var n = document.createElement(tag); if (cls) n.className = cls; if (text != null) n.textContent = text; return n; }
  var FACES = ['#e8a87c', '#7cc6e8', '#b4e87c', '#e87cb6', '#c9a6ff', '#ffd36e', '#7ce8c9', '#ff9a7c'];
  function face(name) {
    var h = 0; for (var i = 0; i < name.length; i++) h = (h * 31 + name.charCodeAt(i)) >>> 0;
    var f = el('span', 'hp-face', name.replace(/[^A-Za-z0-9]/g, '').slice(0, 2).toUpperCase());
    f.style.setProperty('--fc', FACES[h % FACES.length]); f.setAttribute('aria-hidden', 'true'); return f;
  }
  function lastOn(r) {
    if (r.online) return 'Online now';
    if (r.lastOnline == null) return 'Unknown';
    var m = (Date.now() - r.lastOnline) / 60000;
    if (m < 60) return Math.max(1, Math.round(m)) + ' min ago';
    if (m < 1440) return Math.round(m / 60) + ' h ago';
    var d = Math.floor(m / 1440);
    if (d < 60) return d === 1 ? 'Yesterday' : d + ' days ago';
    return new Date(r.lastOnline).toLocaleDateString(undefined, { month: 'short', year: 'numeric' });
  }
  function left(ms) {
    if (ms <= 0) return 'Time is up';
    var h = Math.floor(ms / 3600000), m = Math.floor(ms % 3600000 / 60000);
    return h ? h + ' h ' + m + ' min left' : m + ' min left';
  }
  function copy(text, btn) {
    var done = function () { var t = btn.textContent; btn.textContent = 'Copied'; setTimeout(function () { btn.textContent = t; }, 1400); };
    if (navigator.clipboard) navigator.clipboard.writeText(text).then(done, function () {});
  }

  function form() {
    var f = el('form', 'rc-find'); f.setAttribute('role', 'search');
    var q = el('input', 'search'); q.type = 'search'; q.name = 'town'; q.placeholder = 'Town name, e.g. Hershey';
    q.setAttribute('aria-label', 'Town name'); q.autocomplete = 'off'; q.spellcheck = false;
    if (data) q.value = data.town.name;
    var b = el('button', 'btn btn-light btn-sm', 'Find residents'); b.type = 'submit';
    f.appendChild(q); f.appendChild(b);
    f.addEventListener('submit', function (e) { e.preventDefault(); lookup(q.value); });
    return f;
  }

  function lookup(town) {
    town = String(town || '').trim(); if (!town || busy) return;
    busy = true; data = null; draw('Looking up ' + town + '…');
    try { history.replaceState(null, '', '#reclaim=' + encodeURIComponent(town)); } catch (e) { /* file:// */ }
    fetch(PROXY + '/api/dept/home/reclaim?town=' + encodeURIComponent(town), { credentials: 'include' })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { return { r: r, j: j }; }); })
      .then(function (x) {
        busy = false;
        if (x.r.status === 401 || x.r.status === 403) return draw('Discord no longer shows you in Home Affairs, so this is closed to you.');
        if (!x.j.ok) return draw(x.j.detail || 'That didn\'t work. Try again in a minute.');
        data = x.j; filter = 'all'; draw();
      }, function () { busy = false; draw('The site couldn\'t be reached. Check your connection.'); });
  }

  function draw(msg) {
    if (!host) return;
    clearInterval(tick);
    host.textContent = '';
    host.appendChild(form());
    if (msg) { host.appendChild(el('p', 'muted rc-msg', msg)); return; }
    if (!data) { fallenList(); return; }
    var back = el('button', 'linkbtn rc-back', '← Fallen towns'); back.type = 'button';
    back.addEventListener('click', function () { data = null; try { history.replaceState(null, '', '#reclaim'); } catch (e) {} draw(); });
    host.insertBefore(back, host.firstChild);
    var t = data.town, c = data.counts;

    /* The town, and how long is left */
    var card = el('div', 'card rc-town' + (t.ruined ? ' ruined' : ''));
    var top = el('div', 'rc-town-top');
    var name = el('div');
    name.appendChild(el('b', 'rc-name', t.name.replace(/_/g, ' ')));
    var sub = [t.nation ? t.nation.replace(/_/g, ' ') : 'No nation', t.chunks != null ? t.chunks + ' chunks' : null, t.x != null ? t.x + ', ' + t.z : null].filter(Boolean).join(' · ');
    name.appendChild(el('span', 'small muted rc-sub', sub));
    top.appendChild(name);
    var stamp = el('div', 'rc-left');
    top.appendChild(stamp);
    card.appendChild(top);
    if (t.ruined && t.gone) {
      var bar = el('div', 'rc-bar'); var fill = el('span'); bar.appendChild(fill); card.appendChild(bar);
      var paint = function () {
        var ms = t.gone - Date.now(), share = Math.max(0, Math.min(1, ms / (72 * 3600000)));
        stamp.textContent = left(ms);
        stamp.className = 'rc-left' + (ms < 12 * 3600000 ? ' urgent' : '');
        fill.style.width = (share * 100) + '%';
      };
      paint(); tick = setInterval(paint, 30000);
      card.appendChild(el('p', 'small rc-how', 'Ruined ' + new Date(t.ruinedAt).toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' }) + '. Any resident below can bring it back with /t reclaim for ' + COST + 'g.'));
    } else if (t.ruined) {
      stamp.textContent = 'Ruined';
      card.appendChild(el('p', 'small rc-how', 'Any resident below can bring it back with /t reclaim for ' + COST + 'g.'));
    } else {
      stamp.textContent = 'Not fallen';
      stamp.className = 'rc-left ok';
      card.appendChild(el('p', 'small rc-how', 'This town hasn\'t fallen' + (t.mayor ? '. Mayor: ' + t.mayor : '') + '.'));
    }
    host.appendChild(card);

    var figs = el('div', 'grid rc-figs');
    [[c.all, 'residents'], [c.linked, 'Discord linked'], [c.online, 'online now']].forEach(function (f, i) {
      var s = el('div', 'card stat' + (i === 1 ? ' lead' : '')); s.appendChild(el('span', 'v', String(f[0]))); s.appendChild(el('span', 'k', f[1])); figs.appendChild(s);
    });
    host.appendChild(figs);

    /* The list */
    var list = el('div', 'card rc-list');
    var tools = el('div', 'tools');
    var chips = el('div', 'chips'); chips.setAttribute('role', 'group'); chips.setAttribute('aria-label', 'Show');
    [['all', 'Everyone'], ['linked', 'Discord linked'], ['online', 'Online now']].forEach(function (o) {
      var b = el('button', 'chip', o[1]); b.type = 'button'; b.setAttribute('aria-pressed', String(filter === o[0]));
      b.addEventListener('click', function () { filter = o[0]; draw(); });
      chips.appendChild(b);
    });
    tools.appendChild(chips);
    var linked = data.residents.filter(function (r) { return r.discordId; });
    if (linked.length) {
      var cp = el('button', 'btn btn-outline btn-sm', 'Copy pings');
      cp.type = 'button'; cp.title = 'Paste into a Discord message to ping everyone with Discord linked';
      cp.addEventListener('click', function () { copy(linked.map(function (r) { return '<@' + r.discordId + '>'; }).join(' '), cp); });
      tools.appendChild(cp);
    }
    list.appendChild(tools);

    var rows = data.residents.filter(function (r) {
      return filter === 'linked' ? !!r.discordId : filter === 'online' ? r.online : true;
    });
    if (!rows.length) {
      list.appendChild(el('p', 'empty', filter === 'online' ? 'Nobody from this town is online.' : 'Nobody here has linked their Discord.'));
    } else {
      var wrap = el('div', 'table-wrap'), tb = el('table', 't'), th = el('thead'), hr = el('tr');
      ['Player', 'Last online', 'Discord'].forEach(function (h, i) { var x = el('th', i === 1 ? 'hide-sm' : '', h); hr.appendChild(x); });
      th.appendChild(hr); tb.appendChild(th);
      var body = el('tbody');
      rows.forEach(function (r) {
        var tr = el('tr');
        var who = el('td'), w = el('div', 'hp-who'); w.appendChild(face(r.name));
        var nm = el('div'); nm.appendChild(el('b', '', r.name));
        if (!r.stillResident) nm.appendChild(el('span', 'hp-tag', 'Left the town'));
        if (r.hidden) nm.appendChild(el('span', 'hp-tag', 'Hidden from the API'));
        nm.appendChild(el('span', 'sub show-sm', lastOn(r)));
        w.appendChild(nm); who.appendChild(w); tr.appendChild(who);
        var lo = el('td', 'hide-sm rc-last' + (r.online ? ' on' : ''), lastOn(r)); tr.appendChild(lo);
        var dc = el('td', 'rc-dc');
        if (r.discordId) {
          var a = el('a', 'rc-user', r.discordName ? '@' + r.discordName : 'Discord user');
          a.href = 'https://discord.com/users/' + r.discordId; a.target = '_blank'; a.rel = 'noopener noreferrer';
          var line = el('div', 'rc-line'); line.appendChild(a);
          var cb = el('button', 'linkbtn', 'Copy'); cb.type = 'button';
          cb.addEventListener('click', function () { copy(r.discordName ? '@' + r.discordName : r.discordId, cb); });
          line.appendChild(cb); dc.appendChild(line);
          if (r.discordDisplay && String(r.discordDisplay).toLowerCase() !== String(r.discordName || '').toLowerCase()) dc.appendChild(el('span', 'sub', r.discordDisplay));
        } else {
          dc.appendChild(el('span', 'muted', r.hidden ? '—' : 'Not linked'));
        }
        tr.appendChild(dc);
        body.appendChild(tr);
      });
      tb.appendChild(body); wrap.appendChild(tb); list.appendChild(wrap);
    }
    host.appendChild(list);
    if (c.hidden) host.appendChild(el('p', 'small muted rc-msg', c.hidden + (c.hidden === 1 ? ' resident has' : ' residents have') + ' opted out of the EarthMC API, so there\'s nothing more on them.'));
  }

  function loadFallen() {
    fetch(PROXY + '/api/dept/home/reclaim/fallen', { credentials: 'include' })
      .then(function (r) { return r.json().catch(function () { return {}; }).then(function (j) { if (!r.ok || !j.ok) throw new Error(j.detail || 'HTTP ' + r.status); return j; }); })
      .then(function (j) { fallen = j; fallenErr = null; if (j.cost) COST = j.cost; if (!data && !busy) draw(); },
            function () { fallenErr = 'The fallen towns couldn\'t be loaded. Try again in a minute.'; if (!data && !busy) draw(); });
  }

  function fallenList() {
    var head = el('div', 'sec-head rc-head');
    head.appendChild(el('h2', 'h-sec', 'Fallen towns'));
    var chips = el('div', 'chips'); chips.setAttribute('role', 'group'); chips.setAttribute('aria-label', 'Nations');
    [['ethiopia', 'Ethiopia'], ['allies', 'With allies']].forEach(function (o) {
      var b = el('button', 'chip', o[1]); b.type = 'button'; b.setAttribute('aria-pressed', String(scope === o[0]));
      b.addEventListener('click', function () { scope = o[0]; try { localStorage.setItem('rcScope', scope); } catch (e) {} draw(); });
      chips.appendChild(b);
    });
    head.appendChild(chips);
    host.appendChild(head);

    if (!fallen) { host.appendChild(el('p', 'muted rc-msg', fallenErr || 'Loading…')); if (!fallenErr) return; }
    var all = fallen ? fallen.towns.filter(function (t) { return scope === 'allies' || !t.ally; }) : [];
    var live = all.filter(function (t) { return t.status === 'ruined' && (!t.gone || t.gone > Date.now()); });
    var ended = all.filter(function (t) { return live.indexOf(t) < 0; });

    if (fallen && !live.length) {
      var calm = el('div', 'card rc-calm');
      calm.appendChild(el('b', '', scope === 'allies' ? 'No Ethiopian or allied town is in ruins.' : 'No Ethiopian town is in ruins.'));
      calm.appendChild(el('span', 'small muted', 'When one falls it shows up here within 10 minutes, with everyone who can reclaim it.'));
      host.appendChild(calm);
    }
    if (live.length) {
      var list = el('div', 'rc-fallen');
      live.forEach(function (t) { list.appendChild(fallenCard(t)); });
      host.appendChild(list);
    }
    if (ended.length) {
      host.appendChild(el('h3', 'rc-sub-h', 'Last 7 days'));
      var tbl = el('div', 'card rc-ended');
      ended.forEach(function (t) {
        var row = el('div', 'rc-ended-row');
        var n = el('span'); n.appendChild(el('b', '', t.name.replace(/_/g, ' '))); n.appendChild(el('span', 'small muted', ' ' + t.nation.replace(/_/g, ' ')));
        row.appendChild(n);
        row.appendChild(el('span', 'st ' + (t.status === 'reclaimed' ? 'handled' : 'lost'), t.status === 'reclaimed' ? 'Reclaimed' : 'Lost'));
        tbl.appendChild(row);
      });
      host.appendChild(tbl);
    }
    if (fallen && scope === 'allies') host.appendChild(el('p', 'small muted rc-msg', fallen.allies.length
      ? 'Allies: ' + fallen.allies.map(function (a) { return a.replace(/_/g, ' '); }).join(', ') + '.'
      : 'Ethiopia has no allies set in game.'));
    host.appendChild(el('p', 'small muted rc-msg', 'Looking for another town? Search above. A fallen town stays a ruin for 72 hours, and any of its residents can bring it back with /t reclaim for ' + COST + 'g.'));
  }

  function fallenCard(t) {
    var s = t.summary || {};
    var none = t.summary && !s.suitable;
    var c = el('button', 'card rc-fc' + (none ? ' none' : '')); c.type = 'button';
    c.setAttribute('aria-label', 'Show who can reclaim ' + t.name);
    c.addEventListener('click', function () { lookup(t.name); });
    var top = el('div', 'rc-town-top');
    var nm = el('div');
    var title = el('b', 'rc-name', t.name.replace(/_/g, ' '));
    nm.appendChild(title);
    nm.appendChild(el('span', 'small muted rc-sub', [t.ally ? t.nation.replace(/_/g, ' ') + ' (ally)' : t.nation.replace(/_/g, ' '), t.chunks != null ? t.chunks + ' chunks' : null].filter(Boolean).join(' · ')));
    top.appendChild(nm);
    var ms = t.gone ? t.gone - Date.now() : null;
    top.appendChild(el('span', 'rc-left' + (ms != null && ms < 12 * 3600000 ? ' urgent' : ''), ms != null ? left(ms) : 'Ruined'));
    c.appendChild(top);
    if (ms != null) { var bar = el('div', 'rc-bar'); var f = el('span'); f.style.width = Math.max(0, Math.min(100, ms / (72 * 36000))) + '%'; bar.appendChild(f); c.appendChild(bar); }
    var facts = el('div', 'rc-facts');
    if (!t.summary) facts.appendChild(el('span', 'muted', 'Checking residents…'));
    else if (none) facts.appendChild(el('span', 'rc-warn', 'Nobody suitable: no one active in 2 weeks or on Discord'));
    else {
      facts.appendChild(el('span', '', s.suitable + ' of ' + s.residents + ' could reclaim'));
      facts.appendChild(el('span', '', s.linked + ' on Discord'));
      if (s.best) facts.appendChild(el('span', 'rc-best', 'Best bet: ' + s.best.name + ' · ' + lastOn(s.best).toLowerCase()));
    }
    c.appendChild(facts);
    return c;
  }

  function show(h) {
    host = h;
    if (!host.firstChild) {
      loadFallen();
      var m = /[#&]reclaim=([^&]+)/.exec(location.hash || '');
      if (m) { lookup(decodeURIComponent(m[1])); return; }
      draw();
    }
    var q = host.querySelector('input'); if (q && !data) q.focus();
  }
  window.HomeReclaim = { show: show };
})();
