/* EMC Services: a customer's live view of their orders (orders.html), 2026-12-03.
   Opened from EthioBot's /orders. The link carries a one-time code in the
   address-bar fragment (never sent to any server but ours); it is swapped at
   once for a 7-day customer token that opens only this customer's orders.
   The page sends no site cookies and no site session: it is not part of the
   rest of the site. */
(function () {
  'use strict';
  var API = 'https://earthmc-ethiopia-proxy.ethiopianempire2.workers.dev';
  var KEY = 'emc-customer';
  var LABEL = { recruiting: 'Recruiting', mapart: 'Mapart', claimmap: 'Claim map', media: 'Media', bulk: 'Bulk' };
  var MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  var app = document.getElementById('app');
  var state = { data: null, openChat: null, focus: null };

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]; }); }
  function day(iso) { var d = new Date(iso); return isNaN(d) ? '' : d.getUTCDate() + ' ' + MONTHS[d.getUTCMonth()]; }
  function ago(iso) {
    var t = Date.parse(iso || ''); if (!isFinite(t)) return '';
    var m = (Date.now() - t) / 60000;
    if (m < 2) return 'now';
    if (m < 60) return Math.round(m) + 'm';
    if (m < 1440) return Math.round(m / 60) + 'h';
    return Math.round(m / 1440) + 'd';
  }
  function isMc(n) { return /^[A-Za-z0-9_]{3,16}$/.test(String(n || '')); }
  function face(name, avatar) {
    var src = isMc(name) ? 'https://minotar.net/helm/' + encodeURIComponent(name) + '/44' : (avatar || '');
    var init = String(name || '?').replace(/[^A-Za-z0-9]/g, '').slice(0, 2).toUpperCase() || '?';
    if (!src) return '<span class="face">' + esc(init) + '</span>';
    return '<img class="face" src="' + esc(src) + '" alt="" loading="lazy" referrerpolicy="no-referrer" data-init="' + esc(init) + '">';
  }
  document.addEventListener('error', function (e) {
    var img = e.target;
    if (img && img.tagName === 'IMG' && img.classList.contains('face')) {
      var s = document.createElement('span'); s.className = 'face'; s.textContent = img.dataset.init || '?'; img.replaceWith(s);
    }
  }, true);

  function token() { try { return localStorage.getItem(KEY) || ''; } catch (e) { return ''; } }
  function keep(t) { try { localStorage.setItem(KEY, t); } catch (e) {} }
  function forget() { try { localStorage.removeItem(KEY); } catch (e) {} }

  /* Test mode: a portal manager seeing this page as one of their customers.
     Uses the manager's own sign-in; the Worker checks it and saves nothing. */
  var VIEW = ''; try { VIEW = sessionStorage.getItem('es-view') || ''; } catch (e) {}
  if (!/^customer:\d+$/.test(VIEW)) VIEW = '';
  async function api(path, opts) {
    opts = opts || {};
    var headers = new Headers(opts.headers || {});
    if (VIEW) {
      var st = ''; try { st = localStorage.getItem('ethiopia-session') || ''; } catch (e) {}
      if (st) headers.set('Authorization', 'Bearer ' + st);
      headers.set('X-Portal-View', VIEW);
    } else { var t = token(); if (t) headers.set('X-Customer-Token', t); }
    var res = await fetch(API + path, Object.assign({}, opts, { headers: headers, credentials: 'omit' }));
    var d = null; try { d = await res.json(); } catch (e) {}
    if (!res.ok) { var err = new Error((d && d.error) || 'Something went wrong'); err.status = res.status; throw err; }
    return d;
  }
  function post(path, body) {
    return api(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  }

  function toast() {
    var t = document.createElement('div'); t.className = 'toast'; t.textContent = 'Test mode: not saved';
    document.body.appendChild(t); setTimeout(function () { t.remove(); }, 2200);
  }
  function out(msg) {
    $('meSlot').innerHTML = '';
    app.innerHTML = '<div class="gate"><div class="logo"><i>ES</i>EMC Services</div><p>' + esc(msg) + '</p></div>';
  }

  /* --- one order -------------------------------------------------------------- */
  function seg(o) {
    var cls = o.stage === 'done' ? ['d','d','d','d'] : o.stage === 'working' ? ['d','d','c',''] : ['d','','',''];
    return '<div class="seg">' + cls.map(function (c) { return '<i class="' + c + '"></i>'; }).join('') + '</div>' +
      '<div class="sl"><span>Ordered</span><span>Taken</span><span>In progress</span><span>Done</span></div>';
  }
  function status(o) {
    if (o.stage === 'done') return 'Finished' + (o.completedAt ? ' ' + day(o.completedAt) : '');
    if (o.stage === 'working') return (o.worker && o.worker.name ? o.worker.name : 'Someone') + ' is working on it';
    return 'Waiting for a worker · ordered ' + day(o.createdAt);
  }
  function chatHtml(o) {
    var msgs = o.messages.length ? o.messages.map(function (m) {
      var mine = m.side === 'customer';
      return '<div class="bub' + (mine ? ' mine' : '') + '">' + esc(m.body) + '<small>' + esc((mine ? 'You' : (m.name || 'EMC Services')) + ' · ' + ago(m.at)) + '</small></div>';
    }).join('') : '<p class="sys">No messages yet.</p>';
    var can = o.stage !== 'done';
    return '<div class="chat" id="chat' + o.id + '"><div class="msgs" id="msgs' + o.id + '">' + msgs + '</div>' +
      (can ? '<div class="compose"><textarea id="t' + o.id + '" rows="1" maxlength="1000" placeholder="' +
        esc(o.worker && o.worker.name ? 'Message ' + o.worker.name : 'Message EMC Services') + '"></textarea>' +
        '<button class="btn acc" type="button" data-send="' + o.id + '">Send</button></div><p class="err" id="e' + o.id + '" hidden></p>' : '') + '</div>';
  }
  function orderCard(o) {
    var p = o.progress, big = '', feed = '';
    if (p) big = '<div class="big">' + p.count + '<span> of ' + p.target + ' joined</span></div>';
    var events = [];
    if (p) p.names.slice(0, 3).forEach(function (n) { events.push({ html: face(n) + '<span>' + esc(n) + ' joined ' + esc(p.town || '') + '</span>', at: null }); });
    var last = o.messages.filter(function (m) { return m.side === 'worker'; }).slice(-1)[0];
    if (last && state.openChat !== o.id) events.push({ html: face(last.name) + '<span>' + esc((last.name || 'EMC Services') + ': ' + (last.body.length > 70 ? last.body.slice(0, 70) + '…' : last.body)) + '</span>', at: last.at });
    if (events.length) feed = '<div class="feed">' + events.map(function (e) { return '<div>' + e.html + (e.at ? '<small>' + esc(ago(e.at)) + '</small>' : '') + '</div>'; }).join('') + '</div>';
    var open = state.openChat === o.id;
    return '<div class="card oc" id="o' + o.id + '"><div class="t"><span>' + esc(o.title || LABEL[o.service] || o.service) + '</span><span class="muted">#' + o.id + '</span></div>' +
      '<div class="st">' + esc(status(o)) + '</div>' + big + seg(o) + feed +
      '<div class="acts"><button class="btn" type="button" data-chat="' + o.id + '">' + (open ? 'Hide messages' : 'Messages' + (o.unread ? ' (' + o.unread + ' new)' : '')) + '</button></div>' +
      (open ? chatHtml(o) : '') + '</div>';
  }

  function render() {
    var d = state.data, draft = {};
    document.querySelectorAll('textarea[id^="t"]').forEach(function (t) { draft[t.id] = t.value; });
    var active = d.orders.filter(function (o) { return o.stage !== 'done'; })
      .sort(function (a, b) { return (b.stage === 'working' ? 1 : 0) - (a.stage === 'working' ? 1 : 0) || b.id - a.id; });
    var done = d.orders.filter(function (o) { return o.stage === 'done'; });
    $('meSlot').innerHTML = VIEW ? '' : '<button type="button" id="leave">Sign out</button>';
    if (!VIEW) $('leave').addEventListener('click', async function () {
      try { await post('/api/orders/signout', {}); } catch (e) {}
      forget(); out('Signed out. Run /orders in Discord to come back.');
    });
    app.innerHTML = '<h1>Your orders</h1><div class="who">' + (d.name ? 'Signed in as ' + esc(d.name) + ' · ' : '') + '<span class="live">Live</span></div>' +
      (active.length ? active.map(orderCard).join('') : '<p class="empty">Nothing in progress right now.</p>') +
      (done.length ? '<details class="done-list"' + (state.doneOpen ? ' open' : '') + '><summary>' + done.length + ' finished order' + (done.length > 1 ? 's' : '') + '</summary>' + done.map(orderCard).join('') + '</details>' : '');
    Object.keys(draft).forEach(function (k) { var t = $(k); if (t) t.value = draft[k]; });
    if (state.openChat) { var b = $('msgs' + state.openChat); if (b) b.scrollTop = b.scrollHeight; }
    var det = app.querySelector('details'); if (det) det.addEventListener('toggle', function () { state.doneOpen = det.open; });
  }

  app.addEventListener('click', async function (e) {
    var c = e.target.closest('[data-chat]');
    if (c) {
      var id = Number(c.dataset.chat);
      state.openChat = state.openChat === id ? null : id;
      if (state.openChat) {
        var o = state.data.orders.filter(function (x) { return x.id === id; })[0];
        if (o && o.unread) { o.unread = 0; post('/api/orders/read', { orderId: id }).catch(function () {}); }
      }
      render();
      var t = $('t' + id); if (t) t.focus();
      return;
    }
    var s = e.target.closest('[data-send]');
    if (s) send(Number(s.dataset.send), s);
  });
  app.addEventListener('keydown', function (e) {
    if (e.key === 'Enter' && !e.shiftKey && e.target.id && /^t\d+$/.test(e.target.id)) {
      e.preventDefault(); send(Number(e.target.id.slice(1)), app.querySelector('[data-send="' + e.target.id.slice(1) + '"]'));
    }
  });
  async function send(id, btn) {
    var t = $('t' + id); if (!t) return;
    var body = t.value.trim(); if (!body) return;
    if (btn) btn.disabled = true;
    try { var sr = await post('/api/orders/message', { orderId: id, body: body }); t.value = ''; if (sr && sr.preview) toast(); await refresh(); var t2 = $('t' + id); if (t2) t2.focus(); }
    catch (e) {
      if (btn) btn.disabled = false;
      var er = $('e' + id); if (er) { er.textContent = e.status === 401 ? 'Your link has run out. Run /orders in Discord again.' : (e.message || 'Something went wrong'); er.hidden = false; }
    }
  }

  async function refresh() {
    var focused = document.activeElement && document.activeElement.id;
    state.data = await api('/api/orders/mine');
    render();
    if (focused && $(focused)) $(focused).focus();
  }

  function testBar() {
    var label = ''; try { label = sessionStorage.getItem('es-view-label') || ''; } catch (e) {}
    var b = document.createElement('div'); b.className = 'testbar';
    b.innerHTML = '<b>Test mode</b><span>Viewing as ' + esc(label || 'a customer') + '. Nothing you do here is saved.</span>' +
      '<button type="button" class="btn sm" id="testExit">Exit test mode</button>';
    document.body.insertBefore(b, document.body.children[1] || null);
    $('testExit').addEventListener('click', function () {
      try { sessionStorage.removeItem('es-view'); sessionStorage.removeItem('es-view-label'); } catch (e) {}
      location.href = 'services.html';
    });
  }

  async function start() {
    if (VIEW) {
      testBar();
      try { await refresh(); } catch (e) { out('Something went wrong.'); }
      $('meSlot').innerHTML = '';
      return;
    }
    /* A fresh link from Discord: swap the code for a token, then wipe it from the address bar. */
    var m = /[#&]c=([a-f0-9]{64})/.exec(location.hash || '');
    var f = /[#&]o=(\d+)/.exec(location.hash || '');
    if (location.hash) { try { history.replaceState(null, '', location.pathname); } catch (e) { location.hash = ''; } }
    if (m) {
      try { var r = await post('/api/orders/redeem', { code: m[1] }); keep(r.token); }
      catch (e) { if (!token()) { out(e.status === 410 || e.status === 400 ? 'This link has expired or was already used. Run /orders in Discord for a new one.' : 'Something went wrong. Try again in a minute.'); return; } }
    }
    if (f) state.openChat = Number(f[1]);
    if (!token()) { out('Run /orders in Discord to see your orders here.'); return; }
    try { await refresh(); }
    catch (e) {
      if (e.status === 401) { forget(); out('Your link has run out. Run /orders in Discord for a new one.'); }
      else out('Something went wrong. Try again in a minute.');
      return;
    }
    if (state.openChat) { var el = $('o' + state.openChat); if (el) el.scrollIntoView(); }
    setInterval(function () { if (!document.hidden) refresh().catch(function () {}); }, 20000);
  }
  start();
})();
