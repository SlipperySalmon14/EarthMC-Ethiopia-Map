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

  /* Test mode: a manager seeing the portal as someone else. The Worker checks
     the real session is a manager's, and saves nothing while it is on. */
  var VIEW = ''; try { VIEW = sessionStorage.getItem('es-view') || ''; } catch (e) {}
  async function api(path, opts) {
    opts = Object.assign({ credentials: 'include' }, opts || {});
    if (VIEW) { var hh = new Headers(opts.headers || {}); hh.set('X-Portal-View', VIEW); opts.headers = hh; }
    var res = await fetch(API + path, opts);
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
    else if (state.tab === 'manage' && state.manage) renderManage();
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
    if (state.manage && j.status === 'done' && !j.paidAt) acts += '<button class="btn sm acc" data-do="paid">Release ' + gold(j.pay) + '</button>';
    if (state.manage && j.status !== 'cancelled' && !j.paidAt) acts += '<button class="btn sm" data-do="cancel">Cancel job</button>';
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
      (j.details ? '<p class="sec">Details</p><p class="det">' + esc(j.details) + '</p>' : '') +
      (state.manage && (j.stage === 'ordered' || j.stage === 'working') ? assignHtml(j) : '');
    if (p && p.names.length) {
      html += '<p class="sec">Latest joins</p><div class="rows">' +
        p.names.slice(0, 8).map(function (n) { return '<div>' + face(n) + esc(n) + '<span class="ok">Joined</span></div>'; }).join('') +
        (j.left || []).slice(-5).map(function (n) { return '<div>' + face(n) + esc(n) + '<span class="no">Left</span></div>'; }).join('') + '</div>';
    }
    $('detail').innerHTML = html;
    wireAssign(j);
    $('detail').querySelectorAll('[data-do]').forEach(function (b) {
      b.addEventListener('click', async function () {
        b.disabled = true;
        try {
          if (b.dataset.do === 'cancel' && !window.confirm('Cancel job #' + j.id + '? The customer gets their money back.')) { b.disabled = false; return; }
          if (b.dataset.do === 'claim') await post('/api/jobs/claim', { id: j.id });
          else await post('/api/jobs/update', { id: j.id, action: b.dataset.do });
          if (VIEW) notSaved();
          await refresh();
        } catch (e) { b.disabled = false; var er = $('doErr'); er.textContent = friendly(e); er.hidden = false; }
      });
    });

    var chat = $('chat');
    if (!r.canTalk) { chat.hidden = true; return; }
    chat.hidden = false;
    var repName = j.rep && j.rep.name ? j.rep.name : 'the customer';
    var msgs = (j.claimedAt ? '<div class="sys">' + esc((j.worker && j.worker.name ? j.worker.name : 'You') + ' took this job · ' + day(j.claimedAt)) + '</div>' : '') +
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
        try { await post('/api/services/message', { orderId: j.id, body: body }); t.value = ''; if (VIEW) notSaved(); await loadJob(j.id); var t2 = $('msgT'); if (t2) t2.focus(); }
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

  /* --- managers: test mode ---------------------------------------------------------- */
  function viewLabel() { try { return sessionStorage.getItem('es-view-label') || ''; } catch (e) { return ''; } }
  function exitTest() {
    try { sessionStorage.removeItem('es-view'); sessionStorage.removeItem('es-view-label'); } catch (e) {}
    location.replace(location.pathname);
  }
  function showBanner() {
    if (!VIEW) return;
    var b = document.createElement('div'); b.className = 'testbar';
    b.innerHTML = '<b>Test mode</b><span>Viewing as ' + esc(viewLabel() || 'someone else') + '. Nothing you do here is saved.</span>' +
      '<button type="button" class="btn sm" id="testExit">Exit test mode</button>';
    document.body.insertBefore(b, document.body.children[1] || null);
    $('testExit').addEventListener('click', exitTest);
  }
  function notSaved() {
    var t = document.createElement('div'); t.className = 'toast'; t.textContent = 'Test mode: not saved';
    document.body.appendChild(t); setTimeout(function () { t.remove(); }, 2200);
  }
  function openTestDialog() {
    var ov = state.overview || { staff: [], customers: [] };
    var back = document.createElement('div'); back.className = 'dlg-back';
    var people = ov.staff.map(function (s) { return { kind: 'employee', id: s.discordId, name: s.name || s.discordId, avatar: s.avatar, mc: s.mcName,
        note: s.manager ? 'Manager' : (s.skills || []).map(function (k) { return LABEL[k] || k; }).join(', ') || (s.emc ? 'Employee' : 'Ethiopian worker') }; })
      .concat(ov.customers.map(function (c) { return { kind: 'customer', id: c.discordId, name: c.name || c.discordId, note: c.orders + ' order' + (c.orders === 1 ? '' : 's') }; }));
    back.innerHTML = '<div class="dlg" role="dialog" aria-modal="true" aria-label="Test mode"><div class="dlg-h"><b>See the portal as</b><button type="button" class="jd-x" id="dlgX" aria-label="Close">×</button></div>' +
      '<input id="dlgQ" placeholder="Search a name" autocomplete="off">' +
      '<div class="dlg-l" id="dlgL"></div><p class="muted" style="font-size:.78rem;margin:.6rem 0 0">Nothing you do in test mode is saved or sent.</p></div>';
    document.body.appendChild(back);
    function list(q) {
      q = (q || '').toLowerCase();
      var rows = [{ kind: 'stranger', id: '', name: 'Someone who isn’t staff', note: 'What a visitor sees' }].concat(people)
        .filter(function (p) { return !q || String(p.name).toLowerCase().indexOf(q) !== -1; });
      var group = function (k, title) {
        var r = rows.filter(function (p) { return p.kind === k; });
        return r.length ? '<p class="dlg-g">' + title + '</p>' + r.map(function (p) {
          return '<button type="button" class="dlg-r" data-kind="' + p.kind + '" data-id="' + esc(p.id) + '" data-name="' + esc(p.name) + '">' +
            (p.kind === 'stranger' ? '<span class="face">?</span>' : face(p.mc || p.name, p.avatar)) + '<span>' + esc(p.name) + '</span><small>' + esc(p.note) + '</small></button>';
        }).join('') : '';
      };
      $('dlgL').innerHTML = group('employee', 'Staff') + group('customer', 'Customers') + group('stranger', 'Other');
    }
    list('');
    $('dlgQ').addEventListener('input', function () { list(this.value); });
    $('dlgQ').focus();
    var close = function () { back.remove(); };
    $('dlgX').addEventListener('click', close);
    back.addEventListener('click', function (e) {
      if (e.target === back) { close(); return; }
      var r = e.target.closest('.dlg-r'); if (!r) return;
      var v = r.dataset.kind === 'stranger' ? 'stranger' : r.dataset.kind + ':' + r.dataset.id;
      try {
        sessionStorage.setItem('es-view', v);
        sessionStorage.setItem('es-view-label', r.dataset.kind === 'stranger' ? 'someone who isn’t staff' :
          r.dataset.name + (r.dataset.kind === 'customer' ? ' (customer)' : ''));
        sessionStorage.removeItem('es-tab');
      } catch (e2) {}
      if (r.dataset.kind === 'customer') location.href = 'orders.html'; else location.replace(location.pathname);
    });
  }

  /* --- managers: data ------------------------------------------------------------------ */
  async function loadOverview() {
    try { state.overview = await api('/api/services/manage/overview'); } catch (e) { state.overview = null; }
    if (state.tab === 'manage') renderManage();
  }
  function staffList() { return (state.overview && state.overview.staff) || []; }
  function assignHtml(j) {
    var opts = '<option value="">Nobody (back on the board)</option>' + staffList().map(function (s) {
      var cur = j.worker && j.worker.name && (s.name === j.worker.name || s.mcName === j.worker.name);
      return '<option value="' + esc(s.discordId) + '"' + (cur ? ' selected' : '') + '>' + esc(s.name || s.discordId) +
        (s.active ? ' · ' + s.active + ' active' : '') + '</option>';
    }).join('');
    return '<p class="sec">Assign</p><div class="assign"><select id="asSel">' + opts + '</select>' +
      '<button class="btn sm" type="button" id="asGo">Assign</button></div><p class="err" id="asErr" hidden></p>';
  }
  function wireAssign(j) {
    var go = $('asGo'); if (!go) return;
    go.addEventListener('click', async function () {
      go.disabled = true;
      try {
        await post('/api/services/manage/assign', { id: j.id, discordId: $('asSel').value || null });
        if (VIEW) notSaved();
        await refresh(); loadOverview();
      } catch (e) { go.disabled = false; var er = $('asErr'); er.textContent = friendly(e); er.hidden = false; }
    });
  }

  /* --- managers: the Manage tab ------------------------------------------------------- */
  function renderManage() {
    var ov = state.overview;
    if (!ov) { app.innerHTML = '<div class="head"><h1>Manage</h1></div><p class="empty">Loading…</p>'; return; }
    var jobs = state.board.jobs;
    var waiting = jobs.filter(function (j) { return j.stage === 'done' && !j.paidAt; });
    var unassigned = jobs.filter(function (j) { return j.stage === 'ordered'; });
    var row = function (j, right) {
      return '<button type="button" class="ib" data-sel="' + j.id + '"><span class="x"><b>' + esc(j.title || LABEL[j.service]) + '</b><span>#' + j.id +
        (j.customer ? ' · ' + esc(j.customer) : '') + (j.worker ? ' · ' + esc(j.worker.name || '') : '') + '</span></span><b>' + esc(right) + '</b></button>';
    };
    var staff = staffList().length ? '<table class="tbl"><thead><tr><th>Name</th><th>Role</th><th>Active</th><th>Finished, 90 days</th><th>Paid, 30 days</th><th>Avg time</th></tr></thead><tbody>' +
      staffList().map(function (s) {
        var role = s.manager ? 'Manager' : (s.skills || []).length ? s.skills.map(function (k) { return LABEL[k] || k; }).join(', ') : s.emc ? 'Employee' : 'Ethiopian worker';
        return '<tr><td><span class="who">' + face(s.mcName || s.name, s.avatar) + esc(s.name || s.discordId) + '</span></td><td>' + esc(role) + '</td><td>' + (s.active || 0) +
          '</td><td>' + (s.finished || 0) + '</td><td>' + gold(s.earned30 || 0) + '</td><td>' + (s.avgDays != null ? s.avgDays + ' days' : '—') + '</td></tr>';
      }).join('') + '</tbody></table>' : '<p class="empty">No staff yet.</p>';
    var convo = ov.threads.length ? ov.threads.map(function (t) {
      return '<button type="button" class="ib" data-sel="' + t.orderId + '"><span class="x"><b>#' + t.orderId + ' ' + esc(t.title || '') +
        '</b><span>' + esc((t.last.name || (t.last.side === 'customer' ? 'Customer' : 'Worker')) + ': ' + (t.last.body || '')) + '</span></span>' +
        '<small class="muted" style="white-space:nowrap">' + t.count + ' · ' + esc(ago(t.last.at)) + '</small></button>';
    }).join('') : '<p class="empty" style="padding:1rem">No messages yet.</p>';

    app.innerHTML = '<div class="head"><h1>Manage</h1><div class="strip" style="align-items:center"><button class="btn acc" type="button" id="postOpen">Post a job</button></div></div>' +
      '<div id="postBox" hidden></div>' +
      '<div class="mg">' +
        '<section><h2 class="h2">Waiting for pay <span class="muted">' + waiting.length + '</span></h2><div class="card inbox">' +
          (waiting.length ? waiting.map(function (j) { return row(j, gold(j.pay)); }).join('') : '<p class="empty" style="padding:1rem">Nobody is waiting.</p>') + '</div>' +
        '<h2 class="h2">Not taken yet <span class="muted">' + unassigned.length + '</span></h2><div class="card inbox">' +
          (unassigned.length ? unassigned.map(function (j) { return row(j, 'posted ' + ago(j.createdAt)); }).join('') : '<p class="empty" style="padding:1rem">Every job has someone.</p>') + '</div></section>' +
        '<section><h2 class="h2">Conversations <span class="muted">' + ov.threads.length + '</span></h2><div class="card inbox convo">' + convo + '</div></section>' +
      '</div>' +
      '<h2 class="h2">Staff</h2><div class="card" style="overflow-x:auto">' + staff + '</div>';
    $('postOpen').addEventListener('click', togglePost);
  }

  function rateFor(service, prio) {
    var rs = (state.overview.rates || []).filter(function (r) { return r.service === service && !r.variant; });
    return rs.filter(function (r) { return r.priority === prio; })[0] || rs.filter(function (r) { return !r.priority; })[0] || null;
  }
  function togglePost() {
    var box = $('postBox');
    if (!box.hidden) { box.hidden = true; return; }
    var svcs = state.overview.services || ['recruiting', 'mapart', 'claimmap', 'media', 'bulk'];
    box.innerHTML = '<div class="card pad post"><div class="grid">' +
      '<label>Service<select id="pSvc">' + svcs.map(function (s) { return '<option value="' + esc(s) + '">' + esc(LABEL[s] || s) + '</option>'; }).join('') + '</select></label>' +
      '<label>How many<input id="pQty" inputmode="numeric" value="1"></label>' +
      '<label>Customer pays, each<input id="pPrice" inputmode="numeric"></label>' +
      '<label>Company keeps, each<input id="pCut" inputmode="numeric"></label>' +
      '<label class="w2">Title<input id="pTitle" maxlength="120" placeholder="e.g. Recruit 10 to Rome"></label>' +
      '<label>Customer<input id="pCust" maxlength="80" placeholder="Who ordered it"></label>' +
      '<label class="rel">Representative<input id="pRep" autocomplete="off" placeholder="Search a name"><span class="pick" id="pPick" hidden></span></label>' +
      '<label id="pTownL">Town<input id="pTown" maxlength="60" placeholder="For recruiting"></label>' +
      '<label class="chk"><input type="checkbox" id="pPrio"> Priority</label>' +
      '<label class="w3">Details<textarea id="pDet" maxlength="1000" rows="2" placeholder="Anything the worker needs to know"></textarea></label>' +
      '</div><div class="post-f"><span id="pSum" class="muted"></span><button class="btn acc" type="button" id="pGo">Post the job</button></div><p class="err" id="pErr" hidden></p></div>';
    box.hidden = false;
    var rep = null;
    function fill() {
      var r = rateFor($('pSvc').value, $('pPrio').checked);
      if (r) { $('pPrice').placeholder = r.unitPrice; $('pCut').placeholder = r.unitCut; } else { $('pPrice').placeholder = ''; $('pCut').placeholder = ''; }
      $('pTownL').hidden = $('pSvc').value !== 'recruiting';
      sum();
    }
    function num(id) { var v = $(id).value.trim() || $(id).placeholder; return v === '' ? NaN : Number(v); }
    function sum() {
      var q = num('pQty'), p = num('pPrice'), c = num('pCut');
      $('pSum').textContent = isFinite(q) && isFinite(p) && isFinite(c) ? 'Customer pays ' + gold(q * p) + ' · worker gets ' + gold(q * (p - c)) : '';
    }
    ['pSvc', 'pPrio'].forEach(function (id) { $(id).addEventListener('change', fill); });
    ['pQty', 'pPrice', 'pCut'].forEach(function (id) { $(id).addEventListener('input', sum); });
    var timer = null;
    $('pRep').addEventListener('input', function () {
      rep = null; clearTimeout(timer);
      var q = this.value.trim();
      if (q.length < 2) { $('pPick').hidden = true; return; }
      timer = setTimeout(async function () {
        var d; try { d = await api('/api/services/manage/people?q=' + encodeURIComponent(q)); } catch (e) { return; }
        var pick = $('pPick');
        pick.innerHTML = d.people.length ? d.people.map(function (p) {
          return '<button type="button" data-rep="' + esc(p.discordId) + '" data-name="' + esc(p.name) + '">' + face(p.name, p.avatar) + esc(p.name) +
            (p.discordName && p.discordName !== p.name ? ' <small>' + esc(p.discordName) + '</small>' : '') + '</button>';
        }).join('') : '<span class="muted" style="padding:.4rem .6rem;display:block">Nobody by that name has signed in yet. Paste their Discord ID instead.</span>';
        pick.hidden = false;
      }, 250);
    });
    $('pPick').addEventListener('click', function (e) {
      var b = e.target.closest('[data-rep]'); if (!b) return;
      rep = b.dataset.rep; $('pRep').value = b.dataset.name; $('pPick').hidden = true;
    });
    $('pGo').addEventListener('click', async function () {
      var err = $('pErr'); err.hidden = true;
      var raw = $('pRep').value.trim();
      var repId = rep || (/^\d{15,22}$/.test(raw) ? raw : '');
      if (raw && !repId) { err.textContent = 'Pick the representative from the list, or paste their Discord ID.'; err.hidden = false; return; }
      var body = { service: $('pSvc').value, priority: $('pPrio').checked, quantity: Number($('pQty').value || 1),
        title: $('pTitle').value.trim(), customer: $('pCust').value.trim(), details: $('pDet').value.trim(), town: $('pTown').value.trim() };
      if (!$('pPrice').value.trim() && !$('pPrice').placeholder) { err.textContent = 'Enter a price.'; err.hidden = false; return; }
      if ($('pPrice').value.trim()) body.unitPrice = Number($('pPrice').value);
      if ($('pCut').value.trim()) body.unitCut = Number($('pCut').value);
      if (repId) body.representative = repId;
      this.disabled = true;
      try {
        var r = await post('/api/jobs', body);
        if (VIEW) notSaved();
        $('postBox').hidden = true;
        await refresh();
        if (r && r.id) { state.sel = r.id; setTab('work'); }
      } catch (e) { this.disabled = false; err.textContent = friendly(e); err.hidden = false; }
    });
    fill();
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
    showBanner();
    var me;
    try { me = await api('/api/services/me'); } catch (e) { gate('Something went wrong. Try again in a minute.', false); return; }
    if (!me.signedIn) { gate('The workplace for EMC Services staff.', false); return; }
    if (!me.canWork && !me.canManage) { gate('This is for EMC Services staff. If you work for us, ask a manager for your role in the EMC Services Discord.', true); return; }
    state.manage = !!me.canManage && !VIEW;
    $('meSlot').innerHTML = (state.manage ? '<button type="button" id="testBtn">Test mode</button>' : '') +
      face(me.mcName || me.name, me.avatar) + '<span>' + esc(me.name) + '</span>' +
      (VIEW ? '' : '<button type="button" id="signout">Sign out</button>');
    wireSignout();
    if ($('testBtn')) $('testBtn').addEventListener('click', openTestDialog);
    $('tabs').hidden = false;
    $('manageTab').hidden = !state.manage;
    if (state.manage) loadOverview();
    try { await api('/api/services/board').then(function (b) { state.board = b; }); }
    catch (e) { app.innerHTML = '<p class="empty">Something went wrong.</p>'; return; }
    var saved = null; try { saved = sessionStorage.getItem('es-tab'); } catch (e) {}
    setTab(['board', 'work', 'messages', 'earnings'].concat(state.manage ? ['manage'] : []).indexOf(saved) !== -1 ? saved : 'work');
    state.timer = setInterval(tick, 30000);
  }
  start();
})();
