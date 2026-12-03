/* EMC Services portal (services.html), 2026-12-03.
   For EMC Services staff: Ethiopian citizens, and people holding an EMC
   Services role in that company's Discord. The Worker decides who gets in and
   what each person may do; this page only shows what it is given. Nothing on
   this page links into the rest of the site. */
(function () {
  'use strict';
  var API = 'https://earthmc-ethiopia-proxy.ethiopianempire2.workers.dev';
  var LABEL = { recruiting: 'Recruiting', mapart: 'Mapart', claimmap: 'Claim map', media: 'Media', bulk: 'Bulk' };
  var COL = { recruiting: '#2bbd68', mapart: '#f0a73c', claimmap: '#5b9bff', media: '#e5484d', bulk: '#a8a29e' };
  var MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  var state = { tab: 'work', board: null, sel: null, job: null, timer: null };
  var app = document.getElementById('app');

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]; }); }
  function gold(n) { return (Number(n) || 0).toLocaleString('en-US') + 'g'; }
  function day(iso) { var d = new Date(iso); return isNaN(d) ? '' : d.getUTCDate() + ' ' + MONTHS[d.getUTCMonth()]; }
  function ago(iso) {
    var t = Date.parse(iso || ''); if (!isFinite(t)) return '';
    var m = (Date.now() - t) / 60000;
    if (m < 2) return 'just now';
    if (m < 60) return Math.round(m) + 'm ago';
    if (m < 1440) return Math.round(m / 60) + 'h ago';
    var d = Math.round(m / 1440); return d === 1 ? 'yesterday' : d + 'd ago';
  }
  function isMc(n) { return /^[A-Za-z0-9_]{3,16}$/.test(String(n || '')); }
  function face(name, avatar, big) {
    var src = isMc(name) ? 'https://minotar.net/helm/' + encodeURIComponent(name) + '/60' : (avatar || '');
    var init = String(name || '?').replace(/[^A-Za-z0-9]/g, '').slice(0, 2).toUpperCase() || '?';
    var cls = 'face' + (big ? ' lg' : '');
    if (!src) return '<span class="' + cls + '">' + esc(init) + '</span>';
    return '<img class="' + cls + '" src="' + esc(src) + '" alt="" loading="lazy" referrerpolicy="no-referrer" data-init="' + esc(init) + '">';
  }
  /* Broken faces fall back to initials (no inline handlers, so nothing from the API is ever run). */
  document.addEventListener('error', function (e) {
    var img = e.target;
    if (img && img.tagName === 'IMG' && img.classList.contains('face')) {
      var s = document.createElement('span'); s.className = img.className; s.textContent = img.dataset.init || '?';
      img.replaceWith(s);
    }
  }, true);

  async function api(path, opts) {
    var res = await fetch(API + path, Object.assign({ credentials: 'include' }, opts || {}));
    var d = null; try { d = await res.json(); } catch (e) {}
    if (!res.ok) { var err = new Error((d && d.error) || 'Something went wrong'); err.status = res.status; throw err; }
    return d;
  }
  function post(path, body) {
    return api(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
  }
  function friendly(e) {
    var m = e && e.message || '';
    if (/^[a-z_]+$/.test(m)) return 'Something went wrong';
    return m.charAt(0).toUpperCase() + m.slice(1);
  }

  /* --- sign-in and the gate -------------------------------------------------- */
  function loginHref() { return API + '/api/auth/login?redirect=' + encodeURIComponent('/services.html'); }
  function gate(msg, signedIn) {
    $('tabs').hidden = true;
    $('meSlot').innerHTML = signedIn ? '<button type="button" id="signout">Sign out</button>' : '';
    app.innerHTML = '<div class="gate"><div class="logo"><i>ES</i>EMC Services</div><p>' + esc(msg) + '</p>' +
      (signedIn ? '' : '<a class="btn acc" href="' + esc(loginHref()) + '">Sign in with Discord</a>') + '</div>';
    wireSignout();
  }
  function wireSignout() {
    var b = $('signout'); if (!b) return;
    b.addEventListener('click', async function () {
      try { await api('/api/auth/logout', { method: 'POST' }); } catch (e) {}
      location.replace(location.pathname);
    });
  }

  /* --- the shell ---------------------------------------------------------------- */
  function setTab(t) {
    state.tab = t;
    try { sessionStorage.setItem('es-tab', t); } catch (e) {}
    document.querySelectorAll('[data-tab]').forEach(function (b) {
      if (b.dataset.tab === t) b.setAttribute('aria-current', 'page'); else b.removeAttribute('aria-current');
    });
    render();
  }
  document.querySelectorAll('[data-tab]').forEach(function (b) { b.addEventListener('click', function () { setTab(b.dataset.tab); }); });

  function render() {
    if (!state.board) return;
    var s = state.board.stats;
    var badge = $('unreadBadge'); badge.hidden = !s.unread; badge.textContent = s.unread;
    if (state.tab === 'board') renderBoard();
    else if (state.tab === 'messages') renderInbox();
    else if (state.tab === 'earnings') renderEarnings();
    else renderWork();
  }

  function stageText(j) {
    return j.stage === 'ordered' ? 'Open' : j.stage === 'working' ? 'In progress' : j.paidAt ? 'Paid' : 'Done';
  }
  function skills() { return (state.board.me.skills || []); }
  function forYou(j) { return skills().indexOf(j.service) !== -1; }
  function openSorted() {
    return state.board.jobs.filter(function (j) { return j.stage === 'ordered'; })
      .sort(function (a, b) { return (forYou(b) ? 1 : 0) - (forYou(a) ? 1 : 0) || b.score - a.score || a.id - b.id; });
  }

  /* --- Board ---------------------------------------------------------------------- */
  function progLine(j) {
    var p = j.progress; if (!p || j.service !== 'recruiting') return '';
    var pct = Math.min(100, Math.round(p.count / (p.target || 1) * 100));
    return '<div class="pr"><div class="r"><span>' + p.count + ' of ' + p.target + ' joined</span><span>' + pct + '%</span></div>' +
      '<div class="bar8"><i style="width:' + pct + '%"></i></div></div>';
  }
  function jcard(j) {
    var foot = j.worker
      ? face(j.worker.name, j.worker.avatar) + '<span>' + esc(j.worker.name || '') + '</span>'
      : '<span class="tag" style="--c:' + (COL[j.service] || '#a8a29e') + '">' + esc(LABEL[j.service] || j.service) + '</span>' +
        (j.priority ? '<span class="tag" style="--c:#f0a73c">Priority</span>' : '') +
        (forYou(j) ? '<span class="foryou">For you</span>' : '');
    return '<button type="button" class="jc' + (j.isMine ? ' mine' : j.priority && j.stage === 'ordered' ? ' prio' : '') + '" data-open="' + j.id + '">' +
      '<div class="t"><span>' + esc(j.title || LABEL[j.service]) + '</span><b>' + gold(j.pay) + '</b></div>' +
      '<div class="m">#' + j.id + (j.customer ? ' · for ' + esc(j.customer) : '') + ' · ' +
        esc(j.stage === 'ordered' ? 'posted ' + ago(j.createdAt) : j.stage === 'done' ? 'done ' + ago(j.completedAt) : 'taken ' + ago(j.claimedAt)) + '</div>' +
      progLine(j) + '<div class="f">' + foot + '</div></button>';
  }
  function renderBoard() {
    var jobs = state.board.jobs;
    var open = openSorted(), doing = jobs.filter(function (j) { return j.stage === 'working'; }),
        done = jobs.filter(function (j) { return j.stage === 'done' && !j.paidAt; });
    var col = function (t, c, list) {
      return '<div class="col"><h3><i style="--c:' + c + '"></i>' + t + ' <span class="ct">' + list.length + '</span></h3>' +
        (list.length ? list.map(jcard).join('') : '<p class="empty">Nothing here.</p>') + '</div>';
    };
    app.innerHTML = '<div class="head"><h1>Board</h1>' + strip() + '</div><div class="cols">' +
      col('Open', '#5b9bff', open) + col('In progress', '#f0a73c', doing) + col('Done, waiting for pay', '#2bbd68', done) + '</div>';
  }
  function strip() {
    var s = state.board.stats, mo = MONTHS[new Date().getMonth()];
    return '<div class="strip"><div>Earned in ' + mo + '<b class="acc">' + gold(s.earnedThisMonth) + '</b></div>' +
      '<div>Owed to you<b>' + gold(s.owed) + '</b></div><div>Finished in ' + mo + '<b>' + s.finishedThisMonth + '</b></div>' +
      '<div>Average time<b>' + (s.avgDays != null ? s.avgDays + ' days' : '—') + '</b></div></div>';
  }

  /* --- My work ------------------------------------------------------------------ */
  function tk(j, sub) {
    return '<button type="button" class="tk" data-sel="' + j.id + '"' + (state.sel === j.id ? ' aria-current="true"' : '') + '>' +
      '<b>' + esc(j.title || LABEL[j.service]) + (j.unread ? '<span class="dot" title="New message"></span>' : '') + '</b>' +
      '<span class="p">' + gold(j.pay) + '</span><small>#' + j.id + ' · ' + esc(sub) + '</small><small>' + esc(ago(j.claimedAt || j.createdAt)) + '</small></button>';
  }
  function renderWork() {
    var jobs = state.board.jobs;
    var mine = jobs.filter(function (j) { return j.isMine && j.stage === 'working'; });
    var waiting = jobs.filter(function (j) { return j.isMine && j.stage === 'done'; });
    var open = openSorted().slice(0, 8);
    if (state.sel == null) state.sel = (mine[0] || waiting[0] || open[0] || {}).id || null;
    var sub = function (j) {
      return (j.customer || '') + (j.progress ? ' · ' + j.progress.count + ' of ' + j.progress.target : '') + (forYou(j) && j.stage === 'ordered' ? ' · for you' : '');
    };
    var list = '<div class="card list"><h3>Active</h3>' + (mine.length ? mine.map(function (j) { return tk(j, sub(j)); }).join('') : '<p class="none">You have no active jobs.</p>') +
      (waiting.length ? '<h3>Waiting for pay</h3>' + waiting.map(function (j) { return tk(j, (j.customer || '') + ' · done'); }).join('') : '') +
      '<h3>Open, you can take</h3>' + (open.length ? open.map(function (j) { return tk(j, sub(j) || (j.priority ? 'priority' : LABEL[j.service])); }).join('') : '<p class="none">Nothing open right now.</p>') + '</div>';
    app.innerHTML = '<div class="head"><h1>My work</h1>' + strip() + '</div><div class="work">' + list +
      '<div class="card pad" id="detail"><p class="empty">Pick a job.</p></div><div class="card chat" id="chat" hidden></div></div>';
    if (state.sel) loadJob(state.sel);
  }

  async function loadJob(id, keepDraft) {
    var draft = keepDraft && $('msgT') ? $('msgT').value : '';
    var r;
    try { r = await api('/api/services/job?id=' + id); }
    catch (e) { if ($('detail')) $('detail').innerHTML = '<p class="empty">' + esc(e.status === 404 ? 'That job is gone.' : 'Something went wrong.') + '</p>'; return; }
    if (state.sel !== id || state.tab !== 'work' || !$('detail')) return;
    state.job = r;
    var j = r.job;
    var acts = '';
    if (j.stage === 'ordered') acts += '<button class="btn sm acc" data-do="claim">Claim</button>';
    if (j.isMine && j.status === 'active') acts += '<button class="btn sm" data-do="release">Give back</button><button class="btn sm acc" data-do="complete">Mark done</button>';
    var order = ['ordered', 'working', 'done'], at = order.indexOf(j.stage);
    var steps = [['Ordered ' + day(j.createdAt), 'd'], [j.claimedAt ? 'Taken ' + day(j.claimedAt) : 'Taken', at >= 1 ? 'd' : ''],
      ['In progress', at === 1 ? 'c' : at > 1 ? 'd' : ''], [j.completedAt ? 'Done ' + day(j.completedAt) : 'Done', at === 2 ? 'd' : '']];
    var p = j.progress, prog = '';
    if (p) {
      var pct = Math.min(100, Math.round(p.count / (p.target || 1) * 100));
      prog = '<div style="display:flex;justify-content:space-between;font-size:.84rem"><span><b>' + p.count + '</b> of ' + p.target + ' joined' + (p.town ? ' ' + esc(p.town) : '') + '</span>' +
        '<span class="muted">' + (p.checkFailed ? 'Last check failed' : pct + '%') + '</span></div><div class="bar8" style="height:8px;margin:.35rem 0 .2rem"><i style="width:' + pct + '%"></i></div>';
    }
    var html = '<div class="dh"><div><div class="muted" style="font-size:.78rem">#' + j.id + ' · ' + esc(LABEL[j.service] || j.service) + (j.priority ? ' · Priority' : '') + '</div>' +
      '<h2>' + esc(j.title || LABEL[j.service]) + '</h2></div><div class="acts">' + acts + '</div></div><p class="err" id="doErr" hidden></p>' +
      '<div class="steps">' + steps.map(function (s) { return '<div class="' + s[1] + '">' + esc(s[0]) + '</div>'; }).join('') + '</div>' + prog +
      '<div class="facts"><div>Your pay<b>' + gold(j.pay) + '</b></div><div>Customer<b>' + esc(j.customer || '—') + '</b></div>' +
      '<div>Representative<b>' + (j.rep ? face(j.rep.name, j.rep.avatar) + esc(j.rep.name || 'Not named') : '—') + '</b></div></div>' +
      (j.details ? '<p class="sec">Details</p><p class="det">' + esc(j.details) + '</p>' : '');
    if (p && p.names.length) {
      html += '<p class="sec">Latest joins</p><div class="rows">' +
        p.names.slice(0, 8).map(function (n) { return '<div>' + face(n) + esc(n) + '<span class="ok">Joined</span></div>'; }).join('') +
        (j.left || []).slice(-5).map(function (n) { return '<div>' + face(n) + esc(n) + '<span class="no">Left</span></div>'; }).join('') + '</div>';
    }
    $('detail').innerHTML = html;
    $('detail').querySelectorAll('[data-do]').forEach(function (b) {
      b.addEventListener('click', async function () {
        b.disabled = true;
        try {
          if (b.dataset.do === 'claim') await post('/api/jobs/claim', { id: j.id });
          else await post('/api/jobs/update', { id: j.id, action: b.dataset.do });
          await refresh();
        } catch (e) { b.disabled = false; var er = $('doErr'); er.textContent = friendly(e); er.hidden = false; }
      });
    });

    var chat = $('chat');
    if (!r.canTalk) { chat.hidden = true; return; }
    chat.hidden = false;
    var repName = j.rep && j.rep.name ? j.rep.name : 'the customer';
    var msgs = '<div class="sys">' + esc((j.worker && j.worker.name ? j.worker.name : 'You') + ' took this job' + (j.claimedAt ? ' · ' + day(j.claimedAt) : '')) + '</div>' +
      r.messages.map(function (m) {
        var me = m.side === 'worker';
        return '<div class="bub' + (me ? ' mine' : '') + '">' + esc(m.body) + '<small>' + esc((me ? (m.name || 'You') : (m.name || repName)) + ' · ' + ago(m.at)) + '</small></div>';
      }).join('');
    chat.innerHTML = '<div class="ch">' + face(repName, j.rep && j.rep.avatar, true) + '<div><b>' + esc(repName) + '</b><small>Representative' + (j.town ? ' for ' + esc(j.town) : '') + '</small></div></div>' +
      '<div class="msgs" id="msgs">' + msgs + '</div>' +
      (r.canReachRep && j.stage !== 'done'
        ? '<div class="compose"><textarea id="msgT" rows="1" maxlength="1000" placeholder="Message ' + esc(repName) + '"></textarea><button class="btn acc" type="button" id="msgS">Send</button></div><p class="err" id="msgE" hidden></p>'
        : '');
    var box = $('msgs'); box.scrollTop = box.scrollHeight;
    var t = $('msgT'), s = $('msgS');
    if (t) {
      t.value = draft;
      var send = async function () {
        var body = t.value.trim(); if (!body) return;
        s.disabled = true;
        try { await post('/api/services/message', { orderId: j.id, body: body }); t.value = ''; await loadJob(j.id); var t2 = $('msgT'); if (t2) t2.focus(); }
        catch (e) { s.disabled = false; var er = $('msgE'); er.textContent = friendly(e); er.hidden = false; }
      };
      s.addEventListener('click', send);
      t.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(); } });
    }
    var mine = state.board.jobs.filter(function (x) { return x.id === j.id; })[0];
    if (mine && mine.unread) { mine.unread = 0; state.board.stats.unread = Math.max(0, state.board.stats.unread - 1); var bd = $('unreadBadge'); bd.hidden = !state.board.stats.unread; bd.textContent = state.board.stats.unread; }
  }

  /* --- Messages ------------------------------------------------------------------- */
  function renderInbox() {
    var mine = state.board.jobs.filter(function (j) { return j.isMine; })
      .sort(function (a, b) { return (b.unread || 0) - (a.unread || 0) || b.id - a.id; });
    app.innerHTML = '<div class="head"><h1>Messages</h1></div><div class="card inbox">' +
      (mine.length ? mine.map(function (j) {
        return '<button type="button" class="ib" data-sel="' + j.id + '">' + face(j.rep && j.rep.name, j.rep && j.rep.avatar, true) +
          '<span class="x"><b>' + esc(j.rep && j.rep.name ? j.rep.name : (j.customer || 'Customer')) + '</b><span>#' + j.id + ' ' + esc(j.title || LABEL[j.service]) + '</span></span>' +
          (j.unread ? '<span class="n">' + j.unread + ' new</span>' : '') + '</button>';
      }).join('') : '<p class="empty" style="padding:1rem">Take a job to talk with its customer.</p>') + '</div>';
  }

  /* --- Earnings ------------------------------------------------------------------- */
  function renderEarnings() {
    var s = state.board.stats, max = Math.max.apply(null, s.months.map(function (m) { return m.earned; }).concat([1]));
    var bars = '<div class="mbars">' + s.months.map(function (m) {
      return '<div><span>' + gold(m.earned) + '</span><i style="height:' + Math.round(m.earned / max * 100) + '%"></i></div>';
    }).join('') + '</div><div class="max">' + s.months.map(function (m) {
      return '<span>' + MONTHS[Number(m.month.slice(5, 7)) - 1] + '</span>';
    }).join('') + '</div>';
    var paid = state.board.paid.length ? state.board.paid.map(function (j) {
      return '<div><span>' + esc(j.title || LABEL[j.service]) + '</span><span class="muted">#' + j.id + ' · ' + esc(day(j.paidAt)) + '</span><b>' + gold(j.pay) + '</b></div>';
    }).join('') : '<p class="empty">Nothing paid yet.</p>';
    app.innerHTML = '<div class="head"><h1>Earnings</h1>' + strip() + '</div><div class="earn">' +
      '<div class="card pad"><b>Paid to you, by month</b>' + bars + '</div>' +
      '<div class="card pad"><b>Recent payments</b><div class="paid" style="margin-top:.5rem">' + paid + '</div></div></div>';
  }

  /* --- clicks --------------------------------------------------------------------- */
  app.addEventListener('click', function (e) {
    var o = e.target.closest('[data-open],[data-sel]');
    if (!o) return;
    state.sel = Number(o.dataset.open || o.dataset.sel);
    if (state.tab !== 'work') setTab('work');
    else {
      document.querySelectorAll('.tk').forEach(function (b) { if (Number(b.dataset.sel) === state.sel) b.setAttribute('aria-current', 'true'); else b.removeAttribute('aria-current'); });
      loadJob(state.sel);
    }
    if (window.innerWidth < 820) { var d = $('detail'); if (d) d.scrollIntoView({ behavior: 'smooth' }); }
  });

  /* --- loading -------------------------------------------------------------------- */
  async function refresh() {
    state.board = await api('/api/services/board');
    render();
  }
  async function tick() {
    if (document.hidden) return;
    try {
      var b = await api('/api/services/board');
      state.board = b;
      if (state.tab === 'work' && state.sel && $('detail')) {
        var badge = $('unreadBadge'); badge.hidden = !b.stats.unread; badge.textContent = b.stats.unread;
        var focused = document.activeElement && document.activeElement.id === 'msgT';
        await loadJob(state.sel, true);
        if (focused && $('msgT')) $('msgT').focus();
      } else render();
    } catch (e) { /* try again next time */ }
  }

  async function start() {
    var me;
    try { me = await api('/api/services/me'); } catch (e) { gate('Something went wrong. Try again in a minute.', false); return; }
    if (!me.signedIn) { gate('The workplace for EMC Services staff.', false); return; }
    if (!me.canWork && !me.canManage) { gate('This is for EMC Services staff. If you work for us, ask a manager for your role in the EMC Services Discord.', true); return; }
    $('meSlot').innerHTML = face(me.mcName || me.name, me.avatar) + '<span>' + esc(me.name) + '</span><button type="button" id="signout">Sign out</button>';
    wireSignout();
    $('tabs').hidden = false;
    try { await api('/api/services/board').then(function (b) { state.board = b; }); }
    catch (e) { app.innerHTML = '<p class="empty">Something went wrong.</p>'; return; }
    var saved = null; try { saved = sessionStorage.getItem('es-tab'); } catch (e) {}
    setTab(['board', 'work', 'messages', 'earnings'].indexOf(saved) !== -1 ? saved : 'work');
    state.timer = setInterval(tick, 30000);
  }
  start();
})();
