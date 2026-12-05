/* EthioBank (bank.html), 2026-12-05.
   One balance for every Ethiopia and EMC Services account. The Worker makes
   every decision and checks every number; this page only asks and shows.
   Nothing from the API is ever put into the page without esc(). */
(function () {
  'use strict';
  var API = 'https://earthmc-ethiopia-proxy.ethiopianempire2.workers.dev';
  var MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  var SERVICE = { recruiting: 'Recruiting', mapart: 'Mapart', claimmap: 'Claim map', media: 'Media', bulk: 'Bulk' };
  var app = document.getElementById('app');
  var state = { tab: 'account', acct: 'spending', me: null, lines: [], more: false, purchases: null, buyTab: 'orders', staff: null, pick: null, lookup: null, audit: null };

  function $(id) { return document.getElementById(id); }
  function esc(s) { return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) { return { '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]; }); }
  function n(v) { return (Number(v) || 0).toLocaleString('en-US'); }
  function g(v) { return n(v) + 'g'; }
  function signed(v) { return (v > 0 ? '+' : v < 0 ? '−' : '') + n(Math.abs(v)) + 'g'; }
  function dayLabel(iso) {
    var d = new Date(iso); if (isNaN(d)) return '';
    var t = new Date(); var y = new Date(Date.now() - 864e5);
    if (d.toDateString() === t.toDateString()) return 'Today';
    if (d.toDateString() === y.toDateString()) return 'Yesterday';
    return d.getDate() + ' ' + MONTHS[d.getMonth()] + (d.getFullYear() !== t.getFullYear() ? ' ' + d.getFullYear() : '');
  }
  function time(iso) { var d = new Date(iso); return isNaN(d) ? '' : String(d.getHours()).padStart(2, '0') + ':' + String(d.getMinutes()).padStart(2, '0'); }
  function ago(iso) {
    var t = Date.parse(iso || ''); if (!isFinite(t)) return '';
    var m = (Date.now() - t) / 60000;
    if (m < 2) return 'just now';
    if (m < 60) return Math.round(m) + ' min ago';
    if (m < 1440) return Math.round(m / 60) + ' h ago';
    var d = Math.round(m / 1440); return d === 1 ? 'yesterday' : d + ' days ago';
  }
  function isMc(x) { return /^[A-Za-z0-9_]{3,16}$/.test(String(x || '')); }
  function face(name, avatar, size) {
    var src = isMc(name) ? 'https://minotar.net/helm/' + encodeURIComponent(name) + '/64' : (avatar || '');
    var init = String(name || '?').replace(/[^A-Za-z0-9]/g, '').slice(0, 2).toUpperCase() || '?';
    var cls = 'face' + (size ? ' ' + size : '');
    if (!src) return '<span class="' + cls + '">' + esc(init) + '</span>';
    return '<img class="' + cls + '" src="' + esc(src) + '" alt="" loading="lazy" referrerpolicy="no-referrer" data-init="' + esc(init) + '">';
  }
  document.addEventListener('error', function (e) {
    var img = e.target;
    if (img && img.tagName === 'IMG' && img.classList.contains('face')) {
      var s = document.createElement('span'); s.className = img.className; s.textContent = img.dataset.init || '?';
      img.replaceWith(s);
    }
  }, true);

  var ICON = {
    in: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 4v12M5 11l5 5 5-5"/></svg>',
    out: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"><path d="M10 16V4M5 9l5-5 5 5"/></svg>',
    order: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 5h12l-1.2 8.2a1.5 1.5 0 0 1-1.5 1.3H6.7a1.5 1.5 0 0 1-1.5-1.3L4 5zM7.5 5V4a2.5 2.5 0 0 1 5 0v1"/></svg>',
    fix: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M4 10h12M10 4v12"/></svg>',
    box: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M3.5 6.5h13v9.5h-13zM3.5 6.5l1.5-2.5h10l1.5 2.5M8 10h4"/></svg>',
    wait: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><circle cx="10" cy="10" r="6.5"/><path d="M10 6.5V10l2.2 1.6"/></svg>',
    work: '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M3.5 7.5h13v8h-13zM7.5 7.5V5.5h5v2"/></svg>',
  };
  ICON.move = '<svg viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 7h11l-3-3M16 13H5l3 3"/></svg>';
  var KIND_ICON = { deposit: 'in', withdraw_hold: 'out', withdraw_return: 'in', order_payment: 'order', order_refund: 'in',
                    order_income: 'in', order_refund_out: 'out', worker_pay: 'work', worker_pay_out: 'out', adjustment: 'fix',
                    to_savings: 'move', savings_in: 'move', savings_out: 'move', from_savings: 'move', interest: 'in' };

  /* --- API ---------------------------------------------------------------- */
  async function api(path, opts) {
    opts = Object.assign({ credentials: 'include' }, opts || {});
    var res = await fetch(API + path, opts);
    var d = null; try { d = await res.json(); } catch (e) {}
    if (!res.ok || (d && d.ok === false)) {
      var err = new Error((d && (d.detail || d.error)) || 'Something went wrong');
      err.status = res.status; err.code = d && d.error; throw err;
    }
    return d;
  }
  function post(path, body) { return api(path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body || {}) }); }
  function friendly(e) {
    var m = (e && e.message) || '';
    if (!m || /^[a-z_]+$/.test(m)) return 'Something went wrong. Try again.';
    return m.charAt(0).toUpperCase() + m.slice(1);
  }
  var toastTimer = null;
  function toast(msg, bad) {
    var t = $('toast'); t.textContent = msg; t.className = 'toast' + (bad ? ' bad' : ''); t.hidden = false;
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { t.hidden = true; }, 3800);
  }

  /* --- dialog --------------------------------------------------------------
     One <dialog>, filled per use. onOk gets the form and returns a promise;
     an error is shown inside the dialog and the dialog stays open. */
  function dialog(html, onOk) {
    var d = $('dlg'), f = $('dlgForm');
    f.innerHTML = html + '<p class="err" id="dlgErr" hidden></p>';
    d.showModal();
    var first = f.querySelector('input,textarea'); if (first) first.focus();
    f.onsubmit = async function (e) {
      var sub = e.submitter;
      if (!sub || sub.value !== 'ok') return;   // Cancel closes
      e.preventDefault();
      var errEl = $('dlgErr'); errEl.hidden = true;
      sub.disabled = true;
      try { await onOk(f); d.close(); }
      catch (err) { errEl.textContent = friendly(err); errEl.hidden = false; }
      finally { sub.disabled = false; }
    };
    f.querySelectorAll('[data-quick]').forEach(function (b) {
      b.addEventListener('click', function () { var i = f.querySelector('input[name=amount]'); if (i) { i.value = b.dataset.quick; i.focus(); } });
    });
  }
  function amountOf(f) {
    var v = String((f.querySelector('input[name=amount]') || {}).value || '').replace(/[,\s]/g, '');
    if (!/^\d+$/.test(v) || Number(v) <= 0) throw new Error('Enter a whole number of gold.');
    return Number(v);
  }

  /* --- sign-in ------------------------------------------------------------ */
  function loginHref() { return API + '/api/auth/login?redirect=' + encodeURIComponent('/bank.html'); }
  function gate() {
    $('tabs').hidden = true; $('meSlot').innerHTML = '';
    app.innerHTML =
      '<div class="gate"><h1>Your gold, one account.</h1>' +
      '<p>Pay in gold with a teller, then spend it on EMC Services or take it back out whenever you like.</p>' +
      '<a class="btn gold" href="' + esc(loginHref()) + '">Sign in with Discord</a>' +
      '<div class="points"><div><b>Pay in, in game</b>Hand gold to a teller and it shows up here.</div>' +
      '<div><b>Spend anywhere</b>Pay for EMC Services orders straight from your balance.</div>' +
      '<div><b>Always yours</b>Withdraw to your Minecraft account whenever you want.</div></div></div>';
  }

  function header() {
    var me = state.me;
    $('tabs').hidden = false;
    $('staffTab').hidden = !me.staff.viewer;
    $('manageTab').hidden = !me.staff.viewer;
    $('testBar').hidden = !me.testMode;
    document.querySelectorAll('#tabs button').forEach(function (b) {
      b.setAttribute('aria-current', b.dataset.tab === state.tab ? 'page' : 'false');
    });
    $('meSlot').innerHTML =
      (me.citizen ? '<a href="index.html">Ethiopia</a>' : '') +
      face(me.mcName || me.name, me.avatar, 'sm') + '<span class="nm">' + esc(me.name) + '</span>' +
      '<button type="button" id="signout">Sign out</button>';
    $('signout').onclick = async function () {
      try { await api('/api/auth/logout', { method: 'POST' }); } catch (e) {}
      location.reload();
    };
  }
  document.getElementById('tabs').addEventListener('click', function (e) {
    var b = e.target.closest('button[data-tab]'); if (!b) return;
    state.tab = b.dataset.tab; try { history.replaceState(null, '', '#' + state.tab); } catch (e2) {}
    render();
  });

  async function load() {
    try { state.me = await api('/api/bank/me'); }
    catch (e) { app.innerHTML = '<p class="empty">The bank could not be reached. Refresh in a minute.</p>'; return; }
    if (!state.me.signedIn) { gate(); return; }
    if (location.hash === '#staff' && state.me.staff.viewer) state.tab = 'staff';
    if (location.hash.indexOf('#manage') === 0 && state.me.staff.viewer) { state.tab = 'manage'; state.mview = location.hash.split('/')[1] || 'overview'; }
    await Promise.all([loadHistory(true), state.me.staff.viewer ? loadQueue() : null]);
    render();
  }
  async function refresh() {
    try { state.me = await api('/api/bank/me'); } catch (e) {}
    await loadHistory(true);
    state.purchases = null;
    if (state.me.staff.viewer) await loadQueue();
    render();
  }
  async function loadHistory(reset) {
    var before = !reset && state.lines.length ? '?before=' + state.lines[state.lines.length - 1].id : '';
    try {
      var q = state.acct === 'savings' ? 'acct=savings' : '';
      var d = await api('/api/bank/history' + (before ? before + (q ? '&' + q : '') : (q ? '?' + q : '')));
      state.lines = reset ? d.lines : state.lines.concat(d.lines);
      state.more = d.more;
    } catch (e) { if (reset) state.lines = []; }
  }
  async function loadQueue() {
    try { state.staff = await api('/api/bank/staff/queue'); } catch (e) { state.staff = null; }
    var badge = $('queueBadge');
    var count = state.staff ? state.staff.queue.length : 0;
    badge.hidden = !count; badge.textContent = count;
  }

  function render() {
    if (!state.me || !state.me.signedIn) return;
    header();
    if (state.tab === 'staff' && state.me.staff.viewer) renderStaff();
    else if (state.tab === 'manage' && state.me.staff.viewer) renderManage();
    else renderAccount();
  }

  /* ═══ the customer's account ═════════════════════════════════════════════ */

  /* Balance over the lines loaded, oldest to newest, as a quiet line. */
  function spark(lines) {
    var pts = lines.slice().reverse().map(function (l) { return l.balanceAfter; });
    if (pts.length < 3) return '';
    var max = Math.max.apply(null, pts), min = Math.min.apply(null, pts.concat([0]));
    var span = max - min || 1, w = 300, h = 70;
    var d = pts.map(function (v, i) {
      return (i ? 'L' : 'M') + (i * w / (pts.length - 1)).toFixed(1) + ' ' + (h - 4 - (v - min) / span * (h - 8)).toFixed(1);
    }).join(' ');
    return '<svg class="spark" viewBox="0 0 300 70" preserveAspectRatio="none" aria-hidden="true">' +
      '<defs><linearGradient id="sg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="#e0ae4a" stop-opacity=".28"/><stop offset="1" stop-color="#e0ae4a" stop-opacity="0"/></linearGradient></defs>' +
      '<path d="' + d + ' L300 70 L0 70 Z" fill="url(#sg)"/><path d="' + d + '" fill="none" stroke="#e0ae4a" stroke-width="1.6" vector-effect="non-scaling-stroke"/></svg>';
  }

  function renderAccount() {
    var me = state.me;
    var notes = '';
    if (me.withdrawBlock === 'no_mc') {
      notes += '<div class="card note warn"><b>Link your Minecraft account.</b> We pay withdrawals to the account linked here, so you need one before you can take gold out.' +
        '<div><button class="btn sm gold" type="button" id="linkBtn">Link with EarthMC</button></div></div>';
    } else if (me.withdrawBlock === 'mc_new') {
      notes += '<div class="card note warn"><b>Your Minecraft name just changed.</b> To keep your gold safe, withdrawals open again 24 hours after a change.</div>';
    }
    if (me.frozen) notes = '<div class="card note warn"><b>Your account is on hold.</b> You can still pay in, but nothing can go out until a Treasurer lifts the hold.</div>' + notes;
    var L = me.limits_self || {};
    var limitBits = [];
    if (L.breakUntil) limitBits.push('On a break until ' + dayLabel(L.breakUntil) + ' ' + time(L.breakUntil));
    [['spend_day', 'a day'], ['spend_week', 'a week']].forEach(function (k) {
      var x = L[k[0]]; if (x && x.value != null) limitBits.push(g(x.value) + ' ' + k[1] + ' (' + g(Math.max(0, x.value - ((L.spent || {})[k[0] === 'spend_day' ? 'day' : 'week'] || 0))) + ' left)');
    });
    var html =
      '<div class="top">' +
        '<div class="card bal">' +
          '<div class="who">' + face(me.mcName || me.name, me.avatar) + '<span>' + esc(me.mcName || me.name) + '</span></div>' +
          '<div class="label">Spending</div>' +
          '<div class="amount">' + n(me.balance) + '<small>g</small></div>' +
          '<div class="sub"><span class="in">+' + g(me.in30) + ' in</span><span class="out">−' + g(me.out30) + ' out</span><span>last 30 days</span></div>' +
          spark(state.lines) +
          '<div class="acts"><button class="btn gold" type="button" id="depBtn">' + ICON.in.replace('<svg', '<svg width="16" height="16"') + 'Deposit</button>' +
          '<button class="btn" type="button" id="wdBtn"' + (me.balance > 0 ? '' : ' disabled') + '>' + ICON.out.replace('<svg', '<svg width="16" height="16"') + 'Withdraw</button></div>' +
        '</div>' +
        '<div class="side">' + notes +
          '<div class="card sav"><div><span class="lbl">Savings</span><b class="num">' + g(me.savings || 0) + '</b>' +
            (me.interestRate ? '<span class="hint">Earns ' + esc(me.interestRate) + '% a week</span>' : '') + '</div>' +
            '<button class="btn sm" type="button" id="moveBtn">Move</button></div>' +
          '<div class="card facts">' +
            '<div><span>Paid out to</span><b>' + esc(me.mcName || 'Not linked') + '</b></div>' +
            '<div><span>Waiting to be paid out</span><b class="num">' + g(me.held) + '</b></div>' +
            '<div><span>Most you can withdraw a day</span><b class="num">' + g(me.limits.dailyWithdraw) + '</b></div>' +
            '<div><span>Your spending limit</span><b>' + (limitBits.length ? esc(limitBits.join(' · ')) : 'None') + ' <button class="link" type="button" id="limBtn">Change</button></b></div>' +
          '</div>' +
        '</div>' +
      '</div>';

    if (me.bills.length) {
      html += '<div class="section"><h2>To pay</h2><div class="card rows">' + me.bills.map(function (b) {
        return '<div class="row"><span class="ic gold">' + ICON.order + '</span><div class="mid"><div class="t">' +
          esc(b.title || (SERVICE[b.service] || b.service)) + '</div><div class="s">Order #' + esc(b.orderId) + ' · ' + esc(SERVICE[b.service] || b.service || '') + (b.quantity > 1 ? ' × ' + n(b.quantity) : '') + '</div></div>' +
          '<div class="amt">' + g(b.amount) + '</div>' +
          '<div class="acts"><button class="btn sm gold" type="button" data-pay="' + b.id + '">Pay</button></div></div>';
      }).join('') + '</div></div>';
    }

    var ready = me.requests.filter(function (r) { return r.kind === 'withdraw' && (r.status === 'in_barrel' || r.status === 'disputed'); });
    var going = me.requests.filter(function (r) { return ready.indexOf(r) === -1; });
    if (ready.length) {
      html += '<div class="section"><h2>Ready to collect</h2><div class="card rows">' + ready.map(function (r) {
        var disputed = r.status === 'disputed';
        return '<div class="row collect"><span class="ic gold">' + ICON.box + '</span><div class="mid"><div class="t">' + esc(r.barrel || 'A bank barrel') + '</div>' +
          '<div class="s">' + (disputed ? 'You said it wasn\'t there. The Treasurer is looking into it.' : 'Take it out, then press Got it · put there ' + esc(ago(r.filledAt))) + '</div></div>' +
          '<div class="amt">' + g(r.amount) + '</div>' +
          '<div class="acts"><button class="btn sm gold" type="button" data-got="' + r.id + '">' + (disputed ? 'Found it' : 'Got it') + '</button>' +
          (disputed ? '' : '<button class="btn sm ghost" type="button" data-missing="' + r.id + '">It wasn\'t there</button>') + '</div></div>';
      }).join('') + '</div></div>';
    }
    if (going.length) {
      var WSUB = { pending: 'Waiting for a teller', approved: 'Approved, waiting for a teller', claimed: 'A teller is putting it in a barrel for you' };
      html += '<div class="section"><h2>In progress</h2><div class="card rows">' + going.map(function (r) {
        var dep = r.kind === 'deposit';
        var what = dep ? 'Deposit' : 'Withdrawal';
        var sub = dep
          ? (r.firstBy ? 'Received, waiting for a second check' : 'Bring the gold to a teller in game')
          : (WSUB[r.status] || 'Waiting for a teller');
        var cancellable = !(dep && r.firstBy);
        return '<div class="row"><span class="ic">' + ICON.wait + '</span><div class="mid"><div class="t">' + esc(what) + '</div>' +
          '<div class="s">' + esc(sub) + ' · ' + esc(ago(r.createdAt)) + '</div></div>' +
          '<div class="amt' + (dep ? ' pos' : '') + '">' + (dep ? '+' : '−') + g(r.amount) + '</div>' +
          (cancellable ? '<div class="acts"><button class="btn sm ghost" type="button" data-cancel="' + r.id + '">Cancel</button></div>' : '') + '</div>';
      }).join('') + '</div></div>';
    }

    html += '<div class="section split"><div><div class="sec-head"><h2>Activity</h2><span class="more seg" id="acctSeg">' +
      '<button type="button" data-a="spending" aria-pressed="' + (state.acct === 'spending') + '">Spending</button>' +
      '<button type="button" data-a="savings" aria-pressed="' + (state.acct === 'savings') + '">Savings</button></span></div>' + statement(state.lines, state.more) + '</div>' +
      '<div><div class="sec-head"><h2>Purchases</h2><span class="more seg" id="buySeg">' +
      '<button type="button" data-b="orders" aria-pressed="' + (state.buyTab === 'orders') + '">Services</button>' +
      '<button type="button" data-b="shop" aria-pressed="' + (state.buyTab === 'shop') + '">Megashop</button></span></div>' +
      '<div id="buys"><div class="card"><p class="empty" style="padding:1rem">Loading…</p></div></div></div></div>';
    app.innerHTML = html;
    wireAccount();
    renderPurchases();
  }

  function statement(lines, more) {
    if (!lines.length) return '<div class="card"><p class="empty" style="padding:1rem">Nothing yet. Your deposits, withdrawals and payments will show here.</p></div>';
    var out = '<div class="card rows" id="stmt">', last = '';
    lines.forEach(function (l) {
      var dl = dayLabel(l.at);
      if (dl !== last) { out += '<div class="day">' + esc(dl) + '</div>'; last = dl; }
      var ic = KIND_ICON[l.kind] || 'fix';
      out += '<div class="row"><span class="ic' + (l.amount > 0 ? ' in' : '') + '">' + ICON[ic] + '</span>' +
        '<div class="mid"><div class="t">' + esc(l.label) + '</div><div class="s">' + esc(l.note || '') + (l.note ? ' · ' : '') + esc(time(l.at)) + '</div></div>' +
        '<div class="amt' + (l.amount > 0 ? ' pos' : '') + '">' + signed(l.amount) + '<small>' + g(l.balanceAfter) + '</small></div></div>';
    });
    out += '</div>';
    if (more) out += '<p style="text-align:center;margin:.8rem 0 0"><button class="btn sm" type="button" id="moreBtn">Show older</button></p>';
    return out;
  }

  async function renderPurchases() {
    var box = $('buys'); if (!box) return;
    if (!state.purchases) {
      try { state.purchases = await api('/api/bank/purchases'); }
      catch (e) { box.innerHTML = '<div class="card"><p class="empty" style="padding:1rem">Couldn\'t load your purchases.</p></div>'; return; }
      box = $('buys'); if (!box) return;
    }
    var p = state.purchases;
    if (state.buyTab === 'orders') {
      if (!p.orders.length) { box.innerHTML = '<div class="card"><p class="empty" style="padding:1rem">No EMC Services orders yet.</p></div>'; return; }
      var STAGE = { ordered: ['Ordered', 'var(--blue)'], working: ['In progress', 'var(--amber)'], done: ['Done', 'var(--green)'], cancelled: ['Cancelled', 'var(--t3)'] };
      box.innerHTML = '<div class="card rows">' + p.orders.map(function (o) {
        var st = STAGE[o.stage] || STAGE.ordered;
        var how = o.refunded ? 'Refunded to your balance' : o.billDue ? 'Waiting for payment' : o.paidWithBank ? 'Paid from EthioBank' : 'Paid in game';
        return '<div class="row"><span class="ic">' + ICON.order + '</span><div class="mid"><div class="t">' + esc(o.title || SERVICE[o.service] || o.service) + '</div>' +
          '<div class="s">#' + esc(o.id) + ' · ' + esc(SERVICE[o.service] || o.service) + (o.quantity > 1 ? ' × ' + n(o.quantity) : '') + ' · ' + esc(how) + '</div></div>' +
          '<div class="amt">' + g(o.total) + '<small><span class="pill" style="--c:' + st[1] + '">' + st[0] + '</span></small></div></div>';
      }).join('') + '</div>';
    } else {
      if (!state.me.mcName) { box.innerHTML = '<div class="card"><p class="empty" style="padding:1rem">Link your Minecraft account to see what you bought at the megashop.</p></div>'; return; }
      if (!p.shop.length) { box.innerHTML = '<div class="card"><p class="empty" style="padding:1rem">Nothing bought at the megashop yet.</p></div>'; return; }
      box.innerHTML = '<div class="card rows">' + p.shop.map(function (s) {
        var what = s.label || (s.service ? (SERVICE[s.service] || s.service) + (s.variant ? ' ' + s.variant : '') : s.item);
        return '<div class="row"><span class="ic">' + ICON.order + '</span><div class="mid"><div class="t">' + esc(what) + (s.quantity ? ' × ' + n(s.quantity) : '') + '</div>' +
          '<div class="s">' + (s.label || s.service ? esc(s.item) + ' · ' : '') + esc(dayLabel(s.at)) + ' · ' + esc(time(s.at)) + (s.unsure ? ' · being checked' : '') + '</div></div><div class="amt">' + g(s.gold) + '</div></div>';
      }).join('') + '</div>';
    }
  }

  function wireAccount() {
    var me = state.me;
    var seg2 = $('acctSeg'); if (seg2) seg2.onclick = async function (e) {
      var b = e.target.closest('button[data-a]'); if (!b || b.dataset.a === state.acct) return;
      state.acct = b.dataset.a; await loadHistory(true); renderAccount();
    };
    var mv = $('moveBtn'); if (mv) mv.onclick = function () {
      dialog('<h3>Move gold</h3><p>Spending pays for services and withdrawals. Savings keeps gold to one side. Moving is instant.</p>' +
        '<div class="seg dir" id="dirSeg"><button type="button" data-d="savings" aria-pressed="true">To Savings</button><button type="button" data-d="spending" aria-pressed="false">To Spending</button></div>' +
        '<p class="hint" id="dirHint">From Spending (' + g(me.balance) + ')</p>' +
        '<label class="f">Amount<input class="in big" name="amount" inputmode="numeric" autocomplete="off" placeholder="0"></label>' +
        '<div class="bt"><button class="btn ghost" value="cancel">Cancel</button><button class="btn gold" value="ok">Move</button></div>',
        async function (f) {
          var to = f.querySelector('#dirSeg [aria-pressed="true"]').dataset.d;
          await post('/api/bank/transfer', { amount: amountOf(f), to: to });
          toast('Moved to ' + (to === 'savings' ? 'Savings' : 'Spending') + '.'); await refresh();
        });
      $('dirSeg').onclick = function (e) {
        var b = e.target.closest('button[data-d]'); if (!b) return;
        $('dirSeg').querySelectorAll('button').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
        $('dirHint').textContent = b.dataset.d === 'savings' ? 'From Spending (' + g(me.balance) + ')' : 'From Savings (' + g(me.savings || 0) + ')';
      };
    };
    var lim = $('limBtn'); if (lim) lim.onclick = function () {
      var L = me.limits_self || {};
      var row = function (k, label) {
        var x = L[k] || {};
        return '<label class="f">' + label + '<input class="in" name="' + k + '" inputmode="numeric" autocomplete="off" placeholder="No limit" value="' + (x.value != null ? esc(x.value) : '') + '"></label>' +
          (x.pending ? '<p class="hint">Changes to ' + (x.pending.value == null ? 'no limit' : g(x.pending.value)) + ' ' + esc(dayLabel(x.pending.at)) + ' at ' + esc(time(x.pending.at)) + '</p>' : '');
      };
      dialog('<h3>Your spending limits</h3><p>A lower limit starts now. A higher one, or none, starts 24 hours after you ask.</p>' +
        row('spend_day', 'Most I can spend a day') + row('spend_week', 'Most I can spend a week') +
        row('casino_day', 'Casino, a day') + row('casino_week', 'Casino, a week') +
        '<label class="f">Take a break from spending<select class="in" name="brk"><option value="">No</option><option value="1">1 day</option><option value="3">3 days</option><option value="7">7 days</option><option value="30">30 days</option></select></label>' +
        (L.breakUntil ? '<p class="hint">You\'re on a break until ' + esc(dayLabel(L.breakUntil)) + ' ' + esc(time(L.breakUntil)) + '. It can\'t be ended early.</p>' : '') +
        '<div class="bt"><button class="btn ghost" value="cancel">Cancel</button><button class="btn gold" value="ok">Save</button></div>',
        async function (f) {
          var later = false;
          for (var k of ['spend_day', 'spend_week', 'casino_day', 'casino_week']) {
            var raw = f.querySelector('[name=' + k + ']').value.replace(/[,\s]/g, '');
            var cur = L[k] && L[k].value != null ? String(L[k].value) : '';
            if (raw === cur) continue;
            if (raw && !/^\d+$/.test(raw)) throw new Error('Limits are whole gold, or empty for none.');
            var d = await post('/api/bank/limits', { kind: k, value: raw ? Number(raw) : null });
            if (!d.now) later = true;
          }
          var brk = f.querySelector('[name=brk]').value;
          if (brk) await post('/api/bank/limits', { kind: 'break', days: Number(brk) });
          toast(later ? 'Saved. Higher limits start in 24 hours.' : 'Saved.'); await refresh();
        });
    };
    var dep = $('depBtn'); if (dep) dep.onclick = function () {
      dialog('<h3>Deposit gold</h3><p>Tell us how much you\'re bringing, then hand it to a teller in game. It reaches your balance when they confirm.</p>' +
        '<label class="f">Amount<input class="in big" name="amount" inputmode="numeric" autocomplete="off" placeholder="0"></label>' +
        '<div class="quick"><button type="button" data-quick="64">64</button><button type="button" data-quick="256">256</button><button type="button" data-quick="1000">1,000</button></div>' +
        '<label class="f">Note for the teller (optional)<input class="in" name="note" maxlength="200" placeholder="e.g. online around 8pm"></label>' +
        '<div class="bt"><button class="btn ghost" value="cancel">Cancel</button><button class="btn gold" value="ok">Let the tellers know</button></div>',
        async function (f) {
          await post('/api/bank/deposit-notice', { amount: amountOf(f), note: f.querySelector('[name=note]').value });
          toast('The tellers know you\'re coming.'); await refresh();
        });
    };
    var wd = $('wdBtn'); if (wd) wd.onclick = function () {
      if (!me.canWithdraw) { toast(me.withdrawBlock === 'no_mc' ? 'Link your Minecraft account first.' : 'Withdrawals open 24 hours after a name change.', true); return; }
      dialog('<h3>Withdraw gold</h3><p>A teller puts it in a barrel for <b>' + esc(me.mcName) + '</b> and tells you where. The gold comes off your balance now and comes back if it can\'t be paid.</p>' +
        '<label class="f">Amount<input class="in big" name="amount" inputmode="numeric" autocomplete="off" placeholder="0"></label>' +
        '<div class="quick"><button type="button" data-quick="' + me.balance + '">All of it (' + g(me.balance) + ')</button></div>' +
        (me.limits.twoPerson ? '<p class="hint">' + g(me.limits.twoPerson) + ' or more is checked by two members of staff, so it can take a little longer.</p>' : '') +
        '<div class="bt"><button class="btn ghost" value="cancel">Cancel</button><button class="btn gold" value="ok">Withdraw</button></div>',
        async function (f) {
          var a = amountOf(f);
          if (a > me.balance) throw new Error('Your balance is ' + g(me.balance) + '.');
          await post('/api/bank/withdraw', { amount: a });
          toast('Asked. We\'ll message you when it\'s in a barrel.'); await refresh();
        });
    };
    var link = $('linkBtn'); if (link) link.onclick = async function () {
      link.disabled = true;
      try { var d = await post('/api/bank/link'); toast('Linked to ' + d.mcName + '.'); await refresh(); }
      catch (e) {
        toast(friendly(e), true); link.disabled = false;
      }
    };
    app.querySelectorAll('[data-pay]').forEach(function (b) {
      b.onclick = function () {
        var bill = me.bills.find(function (x) { return String(x.id) === b.dataset.pay; }); if (!bill) return;
        dialog('<h3>Pay ' + g(bill.amount) + '</h3><p>For order #' + esc(bill.orderId) + (bill.title ? ', ' + esc(bill.title) : '') + '. You\'ll have ' + g(me.balance - bill.amount) + ' left. If the order is cancelled you get it all back.</p>' +
          (me.balance < bill.amount ? '<p class="err">Your balance is ' + g(me.balance) + '. Deposit ' + g(bill.amount - me.balance) + ' more first.</p>' : '') +
          '<div class="bt"><button class="btn ghost" value="cancel">Cancel</button><button class="btn gold" value="ok"' + (me.balance < bill.amount ? ' disabled' : '') + '>Pay now</button></div>',
          async function () { await post('/api/bank/bills/pay', { id: bill.id }); toast('Paid.'); await refresh(); });
      };
    });
    app.querySelectorAll('[data-got]').forEach(function (b) {
      b.onclick = async function () {
        b.disabled = true;
        try { await post('/api/bank/collected', { id: Number(b.dataset.got) }); toast('Enjoy it.'); await refresh(); }
        catch (e) { toast(friendly(e), true); b.disabled = false; }
      };
    });
    app.querySelectorAll('[data-missing]').forEach(function (b) {
      b.onclick = function () {
        dialog('<h3>It wasn\'t there?</h3><p>The Treasurer will check the barrel and either sort it out or put the gold back on your balance. Only say this if you\'ve looked.</p>' +
          '<label class="f">Anything we should know (optional)<input class="in" name="note" maxlength="200" placeholder="e.g. barrel was empty at 9pm"></label>' +
          '<div class="bt"><button class="btn ghost" value="cancel">Back</button><button class="btn gold" value="ok">Tell the Treasurer</button></div>',
          async function (f) { await post('/api/bank/missing', { id: Number(b.dataset.missing), note: f.querySelector('[name=note]').value }); toast('The Treasurer will look into it.'); await refresh(); });
      };
    });
    app.querySelectorAll('[data-cancel]').forEach(function (b) {
      b.onclick = async function () {
        b.disabled = true;
        try { await post('/api/bank/cancel', { id: Number(b.dataset.cancel) }); toast('Cancelled.'); await refresh(); }
        catch (e) { toast(friendly(e), true); b.disabled = false; }
      };
    });
    var more = $('moreBtn'); if (more) more.onclick = async function () { more.disabled = true; await loadHistory(false); renderAccount(); };
    var seg = $('buySeg'); if (seg) seg.onclick = function (e) {
      var b = e.target.closest('button[data-b]'); if (!b) return;
      state.buyTab = b.dataset.b;
      seg.querySelectorAll('button').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); });
      renderPurchases();
    };
  }

  /* ═══ tellers ═══════════════════════════════════════════════════════════ */

  function renderStaff() {
    var s = state.staff;
    if (!s) { app.innerHTML = '<p class="empty">Couldn\'t load the teller desk. Refresh in a minute.</p>'; return; }
    var can = s.staff.teller;
    var v = s.vault;
    var vaultCell = !v.configured
      ? '<div><span>In the vault</span><b class="num" style="color:var(--t3)">Not set</b></div>'
      : v.error ? '<div><span>In the vault</span><b class="num bad">Can\'t read</b></div>'
      : '<div><span>In the vault</span><b class="num">' + g(v.total) + '</b></div>';
    var diffCell = v.configured && !v.error
      ? '<div><span>' + (v.difference >= 0 ? 'Spare' : 'Missing') + '</span><b class="num ' + (v.difference >= 0 ? 'ok' : 'bad') + '">' + signed(v.difference) + '</b></div>'
      : '<div><span>EMC Services holds</span><b class="num acc">' + g(s.totals.emcServices) + '</b></div>';
    var html =
      '<div class="card strip"><div><span>Should be in the vault</span><b class="num">' + g(s.totals.owed) + '</b></div>' + vaultCell + diffCell +
      '<div><span>Accounts with gold</span><b class="num">' + n(s.totals.people) + '</b></div></div>' +
      (v.configured && !v.error && v.difference < 0 ? '<div class="card note warn" style="margin-bottom:1rem"><b>The vault holds less than it should.</b> Check today\'s deposits and withdrawals before paying anything else out.</div>' : '') +
      (s.flags && s.flags.total ? '<div class="card note flagnote"><b>' + n(s.flags.total) + ' shop ' + (s.flags.total === 1 ? 'sale needs' : 'sales need') + ' a look.</b> ' +
        esc([s.flags.credits ? n(s.flags.credits) + ' deposit barrel' : '', s.flags.gaps ? n(s.flags.gaps) + ' missed while the bot was off' : '', s.flags.sales ? n(s.flags.sales) + ' not sure how many' : ''].filter(Boolean).join(', ')) +
        ' <button class="link" type="button" data-goto="shop">Open</button></div>' : '') +
      '<h2>Waiting</h2>' + queueHtml(s, can) +
      '<div class="split section"><div>' + (can ? '<h2>Record gold you received</h2><div class="card form" id="depForm">' + pickerHtml('dep') +
        '<label class="f">Amount<input class="in big" id="depAmt" inputmode="numeric" autocomplete="off" placeholder="0"></label>' +
        '<label class="f">Note (optional)<input class="in" id="depNote" maxlength="200" placeholder="e.g. traded at spawn"></label>' +
        '<p class="hint">' + g(s.twoPerson) + ' or more waits for a second member of staff to confirm.</p>' +
        '<p class="err" id="depErr" hidden></p><div><button class="btn gold" type="button" id="depGo">Record deposit</button></div></div>' : '') + '</div>' +
      '<div><h2>Look up an account</h2><div class="card form">' + pickerHtml('look') + '</div><div id="lookBox"></div></div>' +
      '</div>' +
      '<div class="section"><h2>Recently handled</h2>' + recentHtml(s.recent) + '</div>' +
      (s.staff.manager ? '<div class="section"><div class="sec-head"><h2>Audit log</h2><button class="more link" type="button" id="auditBtn">' + (state.audit ? 'Refresh' : 'Show') + '</button></div><div id="auditBox">' + auditHtml() + '</div></div>' : '');
    app.innerHTML = html;
    wireStaff();
  }

  function who(a) {
    return face(a.mc || a.name, a.avatar) + '<div class="mid"><div class="t">' + esc(a.name) + '</div>';
  }

  function queueHtml(s, can) {
    if (!s.queue.length) return '<div class="card"><p class="empty" style="padding:1rem">Nothing waiting.</p></div>';
    return '<div class="card rows">' + s.queue.map(function (r) {
      var dep = r.kind === 'deposit', acts = '', sub;
      var ownNote = r.own ? ' · yours, so another teller has to handle it' : '';
      if (dep) {
        if (r.needsSecond) {
          sub = 'Received by a teller, needs a second check';
          if (can && !r.firstByMe && !r.own) acts = '<button class="btn sm gold" data-act="approve" data-id="' + r.id + '">Confirm</button>';
        } else {
          sub = 'Says they\'re bringing it' + (r.note ? ': ' + r.note : '');
          if (can && !r.own) acts = '<button class="btn sm gold" data-act="received" data-id="' + r.id + '">Received</button>';
        }
      } else {
        var mgr = s.staff.manager, mine = r.claimedByMe;
        sub = 'For ' + (r.mcName || '?');
        if (r.status === 'pending' && r.big) {
          sub += ' · needs approval';
          if (can && !r.own) acts = '<button class="btn sm" data-act="approve" data-id="' + r.id + '">Approve</button>';
        } else if (r.status === 'pending' || r.status === 'approved') {
          if (r.big && r.firstByMe) sub += ' · you approved, someone else pays';
          else if (can && !r.own) acts = '<button class="btn sm gold" data-act="claim" data-id="' + r.id + '">Claim</button>';
        } else if (r.status === 'claimed') {
          sub += mine ? ' · yours: put it in a barrel' : ' · claimed by ' + r.claimedBy;
          if (mine) acts = '<button class="btn sm gold" data-act="barrel" data-id="' + r.id + '">Put in barrel</button><button class="btn sm ghost" data-act="unclaim" data-id="' + r.id + '">Give back</button>';
          else if (mgr) acts = '<button class="btn sm ghost" data-act="unclaim" data-id="' + r.id + '">Unclaim</button>';
        } else if (r.status === 'in_barrel') {
          sub += ' · in ' + (r.barrel || 'a barrel') + ', waiting for them to collect';
          if (can && !r.own && (!mine || mgr)) acts = '<button class="btn sm" data-act="collected" data-id="' + r.id + '">Collected</button>';
        } else if (r.status === 'disputed') {
          sub += ' · says ' + (r.barrel || 'the barrel') + ' was empty' + (r.reason ? ': ' + r.reason : '');
          if (mgr && !r.own) acts = '<button class="btn sm" data-act="collected" data-id="' + r.id + '">They got it</button>';
        }
      }
      var barrelStage = r.status === 'in_barrel' || r.status === 'disputed';
      if (can && !r.own && (!barrelStage || s.staff.manager)) {
        acts += '<button class="btn sm ghost danger" data-act="reject" data-id="' + r.id + '">' + (dep ? 'Close' : barrelStage ? 'Put back on balance' : 'Can\'t pay') + '</button>';
      }
      return '<div class="row' + (r.status === 'disputed' ? ' flag' : '') + (r.own ? ' own' : '') + '">' + who(r.account) + '<div class="s">' + esc(sub + ownNote) + ' · ' + esc(ago(r.createdAt)) + '</div></div>' +
        '<div class="amt' + (dep ? ' pos' : '') + '">' + (dep ? '+' : '−') + g(r.amount) + '</div>' +
        (acts ? '<div class="acts">' + acts + '</div>' : '') + '</div>';
    }).join('') + '</div>';
  }

  function recentHtml(list) {
    if (!list.length) return '<div class="card"><p class="empty" style="padding:1rem">Nothing handled yet.</p></div>';
    var WORD = { done: ['Done', 'var(--green)'], rejected: ['Not paid', 'var(--red)'], cancelled: ['Cancelled', 'var(--t3)'] };
    return '<div class="card rows">' + list.map(function (r) {
      var w = WORD[r.status] || [r.status, 'var(--t3)'];
      return '<div class="row">' + who(r.account) + '<div class="s">' + (r.kind === 'deposit' ? 'Deposit' : 'Withdrawal') + (r.barrel ? ' · ' + esc(r.barrel) : '') + (r.reason ? ' · ' + esc(r.reason) : '') + ' · ' + esc(ago(r.doneAt || r.createdAt)) + '</div></div>' +
        '<div class="amt">' + g(r.amount) + '<small><span class="pill" style="--c:' + w[1] + '">' + esc(w[0]) + '</span></small></div></div>';
    }).join('') + '</div>';
  }

  function auditHtml() {
    var a = state.audit;
    if (!a) return '';
    if (!a.entries.length) return '<div class="card"><p class="empty" style="padding:1rem">Nothing yet.</p></div>';
    return '<div class="card rows">' + a.entries.map(function (e) {
      var A = { deposit: 'Deposit', deposit_recorded_needs_second: 'Deposit recorded, waiting for a second check', deposit_confirmed: 'Deposit confirmed',
        withdraw_requested: 'Withdrawal asked for', withdraw_approved: 'Withdrawal approved', withdraw_paid: 'Withdrawal paid',
        withdraw_rejected: 'Withdrawal not paid', withdraw_cancelled: 'Withdrawal cancelled', deposit_rejected: 'Deposit closed', deposit_cancelled: 'Deposit cancelled',
        adjustment: 'Correction', bill_created: 'Bill sent', bill_paid: 'Bill paid', bill_withdrawn: 'Bill withdrawn', worker_paid: 'Worker paid',
        order_refunded: 'Order refunded', mc_name_changed: 'Minecraft name changed' };
      return '<div class="row"><div class="mid"><div class="t">' + esc(A[e.action] || String(e.action).replace(/_/g, ' ')) + (e.account ? ' · ' + esc(e.account) : '') + '</div>' +
        '<div class="s">' + esc(e.actor || 'system') + ' · ' + esc(dayLabel(e.at)) + ' ' + esc(time(e.at)) + (e.detail ? ' · ' + esc(e.detail) : '') + '</div></div>' +
        (e.amount != null ? '<div class="amt">' + (e.action === 'adjustment' ? signed(e.amount) : g(Math.abs(e.amount))) + '</div>' : '') + '</div>';
    }).join('') + '</div>';
  }

  function pickerHtml(id) {
    return '<div id="' + id + 'Pick"><label class="f">Who<input class="in" id="' + id + 'Q" placeholder="Minecraft or Discord name" autocomplete="off"></label>' +
      '<div class="results" id="' + id + 'Res" hidden></div></div>';
  }

  /* Person search shared by "record a deposit" and "look up an account". */
  function wirePicker(id, onPick) {
    var q = $(id + 'Q'), res = $(id + 'Res'), timer = null, seq = 0;
    if (!q) return;
    q.oninput = function () {
      clearTimeout(timer);
      var v = q.value.trim();
      if (v.length < 2) { res.hidden = true; return; }
      timer = setTimeout(async function () {
        var mine = ++seq;
        try {
          var d = await api('/api/bank/staff/find?q=' + encodeURIComponent(v));
          if (mine !== seq) return;
          res.innerHTML = d.people.length ? d.people.map(function (p, i) {
            return '<button type="button" data-i="' + i + '">' + face(p.mc || p.name, p.avatar, 'sm') +
              '<span>' + esc(p.name) + (p.mc && p.discordName ? ' <span class="hint">' + esc(p.discordName) + '</span>' : '') + '</span>' +
              '<span class="bal">' + g(p.balance) + '</span></button>';
          }).join('') : '<p class="empty" style="padding:.6rem .8rem">Nobody found. They need to sign in here once.</p>';
          res.hidden = false;
          res.querySelectorAll('button[data-i]').forEach(function (b) { b.onclick = function () { res.hidden = true; onPick(d.people[Number(b.dataset.i)]); }; });
        } catch (e) { res.hidden = true; }
      }, 220);
    };
  }

  function showPicked(id, p, onClear) {
    var box = $(id + 'Pick');
    box.innerHTML = '<label class="f">Who</label><div class="picked">' + face(p.mc || p.name, p.avatar) + '<div class="mid"><div class="t">' + esc(p.name) + '</div>' +
      '<div class="s hint">Balance ' + g(p.balance) + '</div></div><button class="btn sm ghost" type="button" id="' + id + 'Clear">Change</button></div>';
    $(id + 'Clear').onclick = onClear;
  }

  async function staffAct(path, body, okMsg) {
    try {
      var d = await post(path, body);
      toast((d && d.detail) || okMsg);
      await refresh();
    } catch (e) { toast(friendly(e), true); }
  }

  function wireStaff() {
    var s = state.staff;
    app.querySelectorAll('[data-goto]').forEach(function (b) { b.onclick = function () { state.tab = 'manage'; state.mview = b.dataset.goto; render(); }; });
    /* queue buttons */
    app.querySelectorAll('[data-act]').forEach(function (b) {
      b.onclick = function () {
        var r = s.queue.find(function (x) { return String(x.id) === b.dataset.id; }); if (!r) return;
        var act = b.dataset.act;
        if (act === 'received') {
          dialog('<h3>Gold received from ' + esc(r.account.name) + '</h3><p>Enter what you actually got, which may differ from what they said.</p>' +
            '<label class="f">Amount<input class="in big" name="amount" inputmode="numeric" value="' + esc(r.amount) + '"></label>' +
            '<div class="bt"><button class="btn ghost" value="cancel">Cancel</button><button class="btn gold" value="ok">Record</button></div>',
            async function (f) {
              var d = await post('/api/bank/staff/deposit', { requestId: r.id, amount: amountOf(f) });
              toast(d.waiting ? 'Recorded. A second member of staff needs to confirm it.' : 'Added to their balance.'); await refresh();
            });
        } else if (act === 'approve') {
          dialog('<h3>' + (r.kind === 'deposit' ? 'Confirm ' : 'Approve ') + g(r.amount) + '</h3><p>' +
            (r.kind === 'deposit' ? 'Another teller says they received this from ' + esc(r.account.name) + '. Confirm only if you\'ve checked it, for example the vault went up by this much.'
              : esc(r.account.name) + ' wants to withdraw this to ' + esc(r.mcName || '?') + '. After you approve, a different member of staff pays it.') + '</p>' +
            '<div class="bt"><button class="btn ghost" value="cancel">Cancel</button><button class="btn gold" value="ok">' + (r.kind === 'deposit' ? 'Confirm' : 'Approve') + '</button></div>',
            async function () { await post('/api/bank/staff/approve', { requestId: r.id }); toast(r.kind === 'deposit' ? 'Confirmed. It\'s on their balance.' : 'Approved.'); await refresh(); });
        } else if (act === 'claim' || act === 'unclaim') {
          staffAct('/api/bank/staff/' + act, { requestId: r.id }, act === 'claim' ? 'It\'s yours. Put ' + g(r.amount) + ' in a barrel for ' + (r.mcName || 'them') + '.' : 'Given back.');
        } else if (act === 'barrel') {
          var opts = (s.barrels || []).map(function (x) { return '<button type="button" data-b="' + esc(x) + '">' + esc(x) + '</button>'; }).join('');
          dialog('<h3>Put ' + g(r.amount) + ' in a barrel</h3><p>Use a barrel only <b>' + esc(r.mcName || 'they') + '</b> can open. We\'ll send them where it is.</p>' +
            '<label class="f">Which barrel<input class="in" name="barrel" maxlength="120" placeholder="e.g. Bank, barrel 3 (-1200, 64, 340)"></label>' +
            (opts ? '<div class="quick" id="barrelPick">' + opts + '</div>' : '') +
            '<div class="bt"><button class="btn ghost" value="cancel">Not yet</button><button class="btn gold" value="ok">It\'s in the barrel</button></div>',
            async function (f) {
              var where = f.querySelector('[name=barrel]').value.trim(); if (where.length < 2) throw new Error('Say which barrel, so they can find it.');
              await post('/api/bank/staff/barrel', { requestId: r.id, barrel: where }); toast('Done. They\'ve been told where it is.'); await refresh();
            });
          var bp = $('barrelPick'); if (bp) bp.onclick = function (e) { var x = e.target.closest('button[data-b]'); if (x) $('dlgForm').querySelector('[name=barrel]').value = x.dataset.b; };
        } else if (act === 'collected') {
          dialog('<h3>Mark as collected?</h3><p>Only if ' + esc(r.account.name) + ' has taken the ' + g(r.amount) + ' from ' + esc(r.barrel || 'the barrel') + '. They get a message saying so.</p>' +
            '<div class="bt"><button class="btn ghost" value="cancel">Back</button><button class="btn gold" value="ok">Collected</button></div>',
            async function () { await post('/api/bank/staff/collected', { requestId: r.id }); toast('Marked collected.'); await refresh(); });
        } else if (act === 'reject') {
          var inBarrel = r.status === 'in_barrel' || r.status === 'disputed';
          dialog('<h3>' + (r.kind === 'deposit' ? 'Close this deposit' : inBarrel ? 'Put it back on their balance' : 'Can\'t pay this') + '</h3><p>' +
            (inBarrel ? 'Take the gold back out of the barrel first, or be sure it was lost. ' : '') +
            (r.kind === 'withdraw' ? 'The gold goes back on their balance. ' : '') + 'They get a message with your reason.</p>' +
            '<label class="f">Why<input class="in" name="reason" maxlength="200" placeholder="e.g. couldn\'t find them online"></label>' +
            (r.kind === 'deposit' && !r.firstBy ? '<label class="check"><input type="checkbox" name="block"> Stop them sending deposit notices for a week</label>' : '') +
            '<div class="bt"><button class="btn ghost" value="cancel">Back</button><button class="btn gold" value="ok">Close it</button></div>',
            async function (f) {
              var why = f.querySelector('[name=reason]').value.trim(); if (!why) throw new Error('Say why, so they know what to do.');
              var blk = f.querySelector('[name=block]');
              await post('/api/bank/staff/reject', { requestId: r.id, reason: why, block: !!(blk && blk.checked) }); toast('Closed.'); await refresh();
            });
        }
      };
    });

    /* record a deposit */
    if (s.staff.teller && $('depGo')) {
      var resetDep = function () { state.pick = null; renderStaff(); };
      wirePicker('dep', function (p) { state.pick = p; showPicked('dep', p, resetDep); });
      if (state.pick) showPicked('dep', state.pick, resetDep);
      $('depGo').onclick = async function () {
        var err = $('depErr'); err.hidden = true;
        var v = $('depAmt').value.replace(/[,\s]/g, '');
        if (!state.pick) { err.textContent = 'Pick who the gold is from.'; err.hidden = false; return; }
        if (!/^\d+$/.test(v) || Number(v) <= 0) { err.textContent = 'Enter a whole number of gold.'; err.hidden = false; return; }
        $('depGo').disabled = true;
        try {
          var d = await post('/api/bank/staff/deposit', { discordId: state.pick.discordId, amount: Number(v), note: $('depNote').value });
          toast(d.waiting ? 'Recorded. A second member of staff needs to confirm it.' : g(v) + ' added to ' + state.pick.name + '.');
          state.pick = null; await refresh();
        } catch (e) { err.textContent = friendly(e); err.hidden = false; $('depGo').disabled = false; }
      };
    }

    /* look up */
    var resetLook = function () { state.lookup = null; renderStaff(); };
    wirePicker('look', function (p) { openLookup(p.discordId); });
    if (state.lookup) { showPicked('look', Object.assign({}, state.lookup.account, { balance: state.lookup.balance }), resetLook); drawLookup(); }

    var ab = $('auditBtn'); if (ab) ab.onclick = async function () {
      try { state.audit = await api('/api/bank/staff/audit'); } catch (e) { toast(friendly(e), true); return; }
      $('auditBox').innerHTML = auditHtml(); ab.textContent = 'Refresh';
    };
  }

  /* The manager's panel lives in its own file, loaded the first time it's
     opened, so customers never download it. */
  var manageLoading = null;
  function renderManage() {
    if (window.EthioBankManage) { window.EthioBankManage.render(); return; }
    app.innerHTML = '<p class="loading">Loading…</p>';
    if (!manageLoading) {
      manageLoading = new Promise(function (ok, bad) {
        var sc = document.createElement('script'); sc.src = 'assets/bank-manage.js?v=1'; sc.onload = ok; sc.onerror = bad; document.head.appendChild(sc);
      });
    }
    manageLoading.then(function () {
      window.EthioBankManage.init({ app: app, state: state, api: api, post: post, esc: esc, n: n, g: g, signed: signed, dayLabel: dayLabel, time: time, ago: ago,
        face: face, dialog: dialog, toast: toast, friendly: friendly, amountOf: amountOf, statement: statement, pickerHtml: pickerHtml, wirePicker: wirePicker,
        showPicked: showPicked, render: render, refresh: refresh, ICON: ICON, SERVICE: SERVICE });
      if (state.tab === 'manage') window.EthioBankManage.render();
    }, function () { manageLoading = null; app.innerHTML = '<p class="empty">Couldn\'t load the panel. Refresh the page.</p>'; });
  }

  async function openLookup(id) {
    try { state.lookup = await api('/api/bank/staff/account?id=' + encodeURIComponent(id)); }
    catch (e) { toast(friendly(e), true); return; }
    renderStaff();
  }

  function drawLookup() {
    var L = state.lookup, box = $('lookBox'); if (!L || !box) return;
    box.innerHTML = '<div style="margin-top:.8rem">' + statement(L.lines, false) + '</div>' +
      (state.staff.staff.manager ? '<p style="margin:.8rem 0 0"><button class="btn sm" type="button" id="adjBtn">Correct this balance</button></p>' : '');
    var adj = $('adjBtn'); if (adj) adj.onclick = function () {
      dialog('<h3>Correct ' + esc(L.account.name) + '\'s balance</h3><p>This adds a correction line to their statement. It never changes or removes an earlier line. They get a message with your reason.</p>' +
        '<label class="f">Amount (minus to take gold off)<input class="in big" name="adj" inputmode="numeric" placeholder="e.g. -50"></label>' +
        '<label class="f">Reason<input class="in" name="reason" maxlength="200" placeholder="e.g. deposit typed as 500 instead of 50"></label>' +
        '<div class="bt"><button class="btn ghost" value="cancel">Cancel</button><button class="btn gold" value="ok">Add correction</button></div>',
        async function (f) {
          var raw = f.querySelector('[name=adj]').value.replace(/[,\s]/g, '').replace('−', '-');
          if (!/^-?\d+$/.test(raw) || Number(raw) === 0) throw new Error('Enter a whole number, with a minus to take gold off.');
          await post('/api/bank/staff/adjust', { discordId: L.account.discordId, amount: Number(raw), reason: f.querySelector('[name=reason]').value });
          toast('Correction added.'); await openLookup(L.account.discordId);
        });
    };
  }

  load();
  /* Keep the teller queue fresh while the desk is open, gently. */
  setInterval(function () {
    if (document.hidden || !state.me || !state.me.staff || !state.me.staff.viewer || state.tab === 'manage') return;
    if ($('dlg').open) return;
    loadQueue().then(function () { if (state.tab === 'staff' && !document.activeElement.matches('input')) renderStaff(); });
  }, 45000);
})();
