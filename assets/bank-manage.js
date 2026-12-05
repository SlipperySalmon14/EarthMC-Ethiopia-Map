/* EthioBank, the Manage tab (2026-12-05). Loaded by bank.js the first time a
   member of staff opens it. The Worker checks every permission again; the
   buttons shown here only follow what it said this person may do.
   Nothing from the API reaches the page without esc(). */
(function () {
  'use strict';
  var X = null;
  var M = { view: 'overview', days: 30, ov: null, accts: null, aq: '', af: 'all', as: 'balance', acct: null, acctTab: 'statement',
            tx: null, txf: { kind: '', from: '', to: '', min: '', who: null }, shop: null, shopDays: 30, barrel: null, audit: null, interest: null };
  var KIND = { deposit: 'Deposit', withdraw_hold: 'Withdrawal', withdraw_return: 'Withdrawal cancelled', order_payment: 'Paid for an order',
    order_income: 'Order payment received', order_refund: 'Order refunded', order_refund_out: 'Order refund paid', worker_pay: 'Pay for a job',
    worker_pay_out: 'Worker paid', adjustment: 'Correction', to_savings: 'Moved to Savings', savings_in: 'From Spending',
    savings_out: 'Moved to Spending', from_savings: 'From Savings', interest: 'Interest' };
  var COL = { in: '#3fb871', out: '#e5574d', gold: '#e0ae4a', grid: '#232926', t3: '#737b76' };

  function $(id) { return document.getElementById(id); }
  function staff() { return X.state.me.staff; }
  function empty(t) { return '<div class="card"><p class="empty" style="padding:1rem">' + X.esc(t) + '</p></div>'; }
  function pill(text, c) { return '<span class="pill" style="--c:' + c + '">' + X.esc(text) + '</span>'; }
  function when(iso) { return iso ? X.dayLabel(iso) + ' ' + X.time(iso) : ''; }
  function personKey(k) { return String(k || '').replace(/^sav:/, ''); }

  async function load(path) {
    try { return await X.api(path); } catch (e) { X.toast(X.friendly(e), true); return null; }
  }
  async function act(path, body, ok) {
    try { var d = await X.post(path, body); X.toast((d && d.detail) || ok); return d; }
    catch (e) { X.toast(X.friendly(e), true); return null; }
  }
  function csv(name, rows) {
    var q = function (v) { v = v == null ? '' : String(v); return /[",\n]/.test(v) || /^[=+\-@]/.test(v) ? '"' + v.replace(/^([=+\-@])/, "'$1").replace(/"/g, '""') + '"' : v; };
    var blob = new Blob([rows.map(function (r) { return r.map(q).join(','); }).join('\n')], { type: 'text/csv' });
    var a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
    setTimeout(function () { URL.revokeObjectURL(a.href); a.remove(); }, 500);
  }

  /* ═══ frame ═══════════════════════════════════════════════════════════ */
  function render() {
    if (X.state.mview) { M.view = X.state.mview; X.state.mview = null; }
    var flags = X.state.staff && X.state.staff.flags ? X.state.staff.flags.total : 0;
    var views = [['overview', 'Overview'], ['accounts', 'Accounts'], ['tx', 'Transactions'], ['shop', 'Shop' + (flags ? ' <span class="badge">' + flags + '</span>' : '')]];
    if (staff().manager) views.push(['audit', 'Audit log']);
    X.app.innerHTML = '<nav class="mnav" id="mnav">' + views.map(function (v) {
      return '<button type="button" data-v="' + v[0] + '" aria-current="' + (M.view === v[0] ? 'page' : 'false') + '">' + v[1] + '</button>';
    }).join('') + (staff().teller ? '' : '<span class="ro">View only</span>') + '</nav><div id="mbody"><p class="loading">Loading…</p></div>';
    $('mnav').onclick = function (e) {
      var b = e.target.closest('button[data-v]'); if (!b) return;
      M.view = b.dataset.v; if (M.view === 'accounts') M.acct = null;
      try { history.replaceState(null, '', '#manage/' + M.view); } catch (e2) {}
      render();
    };
    ({ overview: overview, accounts: accounts, tx: transactions, shop: shop, audit: audit })[M.view]();
  }
  function body(html) { var b = $('mbody'); if (b) b.innerHTML = html; return b; }

  /* ═══ overview ════════════════════════════════════════════════════════ */
  async function overview(reload) {
    if (!M.ov || reload || M.ov.days !== M.days) {
      M.ov = await load('/api/bank/staff/overview?days=' + M.days);
      M.interest = await load('/api/bank/staff/interest');
      if (!M.ov) return body(empty('Couldn\'t load the overview.'));
    }
    var o = M.ov, days = [], byDate = {};
    for (var i = o.days - 1; i >= 0; i--) {
      var d = new Date(Date.now() - i * 864e5).toISOString().slice(0, 10);
      byDate[d] = { d: d, in: 0, out: 0, spent: 0, pay: 0, other: 0, net: 0 }; days.push(byDate[d]);
    }
    var tot = { in: 0, out: 0, spent: 0, pay: 0, interest: 0, fix: 0 };
    o.byDay.forEach(function (r) {
      var x = byDate[r.d]; if (!x) return;
      x.net += r.s;
      if (r.kind === 'deposit') { x.in += r.s; tot.in += r.s; }
      else if (r.kind === 'withdraw_hold' || r.kind === 'withdraw_return') { x.out -= r.s; tot.out -= r.s; }
      else if (r.kind === 'order_payment' || r.kind === 'order_refund') { x.spent -= r.s; tot.spent -= r.s; }
      else if (r.kind === 'worker_pay') tot.pay += r.s;
      else if (r.kind === 'interest') tot.interest += r.s;
      else if (r.kind === 'adjustment') tot.fix += r.s;
    });
    var held = o.startHeld; days.forEach(function (x) { held += x.net; x.held = held; });
    var v = X.state.staff ? X.state.staff.vault : null, totals = X.state.staff ? X.state.staff.totals : null;
    var f = o.flags;
    var todo = [
      [f.disputes, 'withdrawal' + (f.disputes === 1 ? '' : 's') + ' they say weren\'t in the barrel', 'staff'],
      [f.waiting, 'request' + (f.waiting === 1 ? '' : 's') + ' waiting at the teller desk', 'staff'],
      [f.credits, 'deposit barrel payment' + (f.credits === 1 ? '' : 's') + ' to sort out', 'shop'],
      [f.large, 'large deposit barrel payment' + (f.large === 1 ? '' : 's') + ' to look over', 'shop'],
      [f.sales, 'shop sale' + (f.sales === 1 ? '' : 's') + ' where we\'re not sure how many were bought', 'shop'],
      [f.gaps, 'barrel' + (f.gaps === 1 ? '' : 's') + ' that went down while the bot was off', 'shop'],
      [f.frozen, 'account' + (f.frozen === 1 ? '' : 's') + ' on hold', 'accounts'],
      [f.bills, 'bill' + (f.bills === 1 ? '' : 's') + ' waiting for customers to pay', null],
    ].filter(function (t) { return t[0] > 0; });
    var I = M.interest;
    body(
      '<div class="sec-head"><h2>Last ' + o.days + ' days</h2><span class="more seg" id="ovDays">' +
        [7, 30, 90, 365].map(function (d) { return '<button type="button" data-d="' + d + '" aria-pressed="' + (M.days === d) + '">' + (d === 365 ? '1 year' : d + ' days') + '</button>'; }).join('') + '</span></div>' +
      '<div class="card strip five">' +
        '<div><span>Held for customers</span><b class="num">' + X.g(o.held) + '</b></div>' +
        '<div><span>Paid in</span><b class="num ok">' + X.g(tot.in) + '</b></div>' +
        '<div><span>Taken out</span><b class="num">' + X.g(tot.out) + '</b></div>' +
        '<div><span>Spent on services</span><b class="num acc">' + X.g(tot.spent) + '</b></div>' +
        '<div><span>Accounts with gold</span><b class="num">' + X.n(o.accounts) + '</b></div>' +
      '</div>' +
      (v && v.configured && !v.error ? '<div class="card vaultbar ' + (v.difference < 0 ? 'bad' : '') + '"><span>Vault</span><b class="num">' + X.g(v.total) + '</b><span>should hold</span><b class="num">' + X.g(totals.owed) + '</b>' +
        '<span class="vdiff ' + (v.difference < 0 ? 'bad' : 'ok') + '">' + (v.difference < 0 ? 'Missing ' : 'Spare ') + X.g(Math.abs(v.difference)) + '</span></div>' : '') +
      '<div class="ovgrid"><div class="ovmain">' +
        '<div class="card chart"><div class="ch-head"><b>Gold held</b><span class="legend"><i style="--c:' + COL.gold + '"></i>Every balance added up, at the end of each day</span></div>' + areaChart(days) + '</div>' +
        '<div class="card chart"><div class="ch-head"><b>In and out</b><span class="legend"><i style="--c:' + COL.in + '"></i>Paid in <i style="--c:' + COL.out + '"></i>Taken out</span></div>' + barChart(days) + '</div>' +
        '<div class="split"><div><h2>Where it went</h2><div class="card facts">' +
          '<div><span>Paid in</span><b class="num">' + X.g(tot.in) + '</b></div>' +
          '<div><span>Taken out in game</span><b class="num">' + X.g(tot.out) + '</b></div>' +
          '<div><span>Spent on EMC Services</span><b class="num">' + X.g(tot.spent) + '</b></div>' +
          '<div><span>Paid to workers</span><b class="num">' + X.g(tot.pay) + '</b></div>' +
          '<div><span>Interest</span><b class="num">' + X.g(tot.interest) + '</b></div>' +
          '<div><span>Corrections</span><b class="num">' + X.signed(tot.fix) + '</b></div>' +
          '<div><span>EMC Services holds now</span><b class="num">' + X.g(o.emcServices) + '</b></div>' +
        '</div></div><div><h2>Balance sizes</h2><div class="card hbars">' + buckets(o.buckets) + '</div></div></div>' +
      '</div><div class="ovside">' +
        '<h2>Needs a look</h2>' + (todo.length ? '<div class="card rows">' + todo.map(function (t) {
          return '<div class="row todo"' + (t[2] ? ' data-goto="' + t[2] + '"' : '') + '><b class="num">' + X.n(t[0]) + '</b><div class="mid"><div class="s2">' + X.esc(t[1]) + '</div></div>' + (t[2] ? '<span class="chev">›</span>' : '') + '</div>';
        }).join('') + '</div>' : empty('All clear.')) +
        '<h2 class="gap">Biggest balances</h2>' + (o.top.length ? '<div class="card rows">' + o.top.map(function (p, i) {
          return '<div class="row click" data-open="' + X.esc(personKey(p.discordId)) + '"><span class="rank">' + (i + 1) + '</span>' + X.face(p.mc || p.name, p.avatar, 'sm') +
            '<div class="mid"><div class="t">' + X.esc(p.name) + (/^sav:/.test(p.discordId) ? ' <span class="hint">Savings</span>' : '') + '</div></div><div class="amt">' + X.g(p.balance) + '</div></div>';
        }).join('') + '</div>' : empty('No balances yet.')) +
        '<h2 class="gap">Savings interest</h2><div class="card facts">' + (I ? (
          '<div><span>Rate</span><b>' + (I.rate ? X.esc(I.rate) + '% a week' : 'Off') + '</b></div>' +
          '<div><span>In Savings</span><b class="num">' + X.g(I.savings) + ' · ' + X.n(I.accounts) + ' accounts</b></div>' +
          (I.rate ? '<div><span>This week would cost</span><b class="num">' + X.g(I.weeklyCost) + '</b></div>' : '') +
          '<div><span>Last paid</span><b>' + (I.lastPaid ? X.esc(when(I.lastPaid)) : 'Never') + '</b></div>' +
          (I.rate && staff().manager ? '<div><span></span><button class="btn sm gold" type="button" id="payInt">Pay ' + X.esc(I.week) + '</button></div>' : '')) : '') + '</div>' +
      '</div></div>');
    $('ovDays').onclick = function (e) { var b = e.target.closest('button[data-d]'); if (!b) return; M.days = Number(b.dataset.d); overview(true); };
    wireCommon();
    var pi = $('payInt'); if (pi) pi.onclick = function () {
      X.dialog('<h3>Pay interest for ' + X.esc(I.week) + '</h3><p>' + X.g(I.weeklyCost) + ' goes into ' + X.n(I.accounts) + ' Savings accounts. The vault has to cover it, so only pay what profit allows. Each account gets it once a week, however often this is pressed.</p>' +
        '<div class="bt"><button class="btn ghost" value="cancel">Cancel</button><button class="btn gold" value="ok">Pay</button></div>',
        async function () { await X.post('/api/bank/staff/interest', {}); X.toast('Interest paid.'); overview(true); });
    };
  }

  function axisLabels(days, w, pad) {
    var step = Math.max(1, Math.ceil(days.length / 6)), out = '';
    days.forEach(function (x, i) {
      if (i % step && i !== days.length - 1) return;
      var dt = new Date(x.d + 'T12:00:00Z');
      out += '<text x="' + (pad + i * (w - pad * 2) / Math.max(1, days.length - 1)).toFixed(1) + '" y="148" text-anchor="middle">' + dt.getUTCDate() + ' ' + ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'][dt.getUTCMonth()] + '</text>';
    });
    return out;
  }
  function niceMax(v) { if (v <= 0) return 1; var p = Math.pow(10, Math.floor(Math.log10(v))); var m = v / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p; }
  function areaChart(days) {
    var w = 640, h = 130, pad = 14, max = niceMax(Math.max.apply(null, days.map(function (x) { return x.held; }).concat([1])));
    var xs = function (i) { return pad + i * (w - pad * 2) / Math.max(1, days.length - 1); };
    var ys = function (v) { return 8 + (1 - Math.max(0, v) / max) * (h - 16); };
    var line = days.map(function (x, i) { return (i ? 'L' : 'M') + xs(i).toFixed(1) + ' ' + ys(x.held).toFixed(1); }).join(' ');
    var grid = [0, .5, 1].map(function (t) { var y = ys(max * t); return '<line x1="' + pad + '" x2="' + (w - pad) + '" y1="' + y.toFixed(1) + '" y2="' + y.toFixed(1) + '"/><text x="' + (w - pad) + '" y="' + (y - 3).toFixed(1) + '" text-anchor="end">' + X.n(max * t) + '</text>'; }).join('');
    var hits = days.map(function (x, i) { return '<rect x="' + (xs(i) - (w - pad * 2) / days.length / 2).toFixed(1) + '" y="0" width="' + ((w - pad * 2) / days.length).toFixed(1) + '" height="' + h + '"><title>' + x.d + ': ' + X.g(x.held) + '</title></rect>'; }).join('');
    return '<svg class="ch" viewBox="0 0 ' + w + ' 152" role="img" aria-label="Gold held each day"><g class="grid">' + grid + '</g>' +
      '<defs><linearGradient id="hg" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stop-color="' + COL.gold + '" stop-opacity=".25"/><stop offset="1" stop-color="' + COL.gold + '" stop-opacity="0"/></linearGradient></defs>' +
      '<path d="' + line + ' L' + xs(days.length - 1).toFixed(1) + ' ' + ys(0) + ' L' + pad + ' ' + ys(0) + ' Z" fill="url(#hg)"/>' +
      '<path d="' + line + '" fill="none" stroke="' + COL.gold + '" stroke-width="2" vector-effect="non-scaling-stroke" stroke-linejoin="round"/>' +
      '<g class="ax">' + axisLabels(days, w, pad) + '</g><g class="hit">' + hits + '</g></svg>';
  }
  function barChart(days) {
    var w = 640, h = 130, pad = 14, mid = h / 2 + 4;
    var max = niceMax(Math.max.apply(null, days.map(function (x) { return Math.max(x.in, x.out); }).concat([1])));
    var bw = Math.max(2, (w - pad * 2) / days.length * .62);
    var xs = function (i) { return pad + i * (w - pad * 2) / Math.max(1, days.length - 1); };
    var sc = function (v) { return v / max * (h / 2 - 8); };
    var bars = days.map(function (x, i) {
      var cx = xs(i) - bw / 2, out = '';
      if (x.in > 0) out += '<rect x="' + cx.toFixed(1) + '" y="' + (mid - sc(x.in)).toFixed(1) + '" width="' + bw.toFixed(1) + '" height="' + Math.max(1, sc(x.in)).toFixed(1) + '" rx="1.5" fill="' + COL.in + '"/>';
      if (x.out > 0) out += '<rect x="' + cx.toFixed(1) + '" y="' + mid + '" width="' + bw.toFixed(1) + '" height="' + Math.max(1, sc(x.out)).toFixed(1) + '" rx="1.5" fill="' + COL.out + '"/>';
      return out + '<rect class="hitr" x="' + (xs(i) - (w - pad * 2) / days.length / 2).toFixed(1) + '" y="0" width="' + ((w - pad * 2) / days.length).toFixed(1) + '" height="' + h + '"><title>' + x.d + ': +' + X.g(x.in) + ' in, −' + X.g(x.out) + ' out</title></rect>';
    }).join('');
    return '<svg class="ch" viewBox="0 0 ' + w + ' 152" role="img" aria-label="Gold paid in and taken out each day"><g class="grid"><line x1="' + pad + '" x2="' + (w - pad) + '" y1="' + mid + '" y2="' + mid + '"/>' +
      '<text x="' + (w - pad) + '" y="10" text-anchor="end">+' + X.n(max) + '</text><text x="' + (w - pad) + '" y="' + (h + 2) + '" text-anchor="end">−' + X.n(max) + '</text></g>' +
      bars + '<g class="ax">' + axisLabels(days, w, pad) + '</g></svg>';
  }
  function buckets(b) {
    var max = Math.max.apply(null, b.map(function (x) { return x.n; }).concat([1]));
    return b.map(function (x) {
      var label = x.hi == null ? X.n(x.lo) + 'g +' : (x.lo ? X.n(x.lo) : '1') + '–' + X.n(x.hi - 1) + 'g';
      return '<div class="hb"><span>' + label + '</span><i style="width:' + (x.n / max * 100).toFixed(1) + '%"></i><b class="num">' + X.n(x.n) + '</b></div>';
    }).join('');
  }

  function wireCommon() {
    X.app.querySelectorAll('[data-goto]').forEach(function (r) {
      r.onclick = function () {
        if (r.dataset.goto === 'staff') { X.state.tab = 'staff'; X.render(); return; }
        M.view = r.dataset.goto; if (M.view === 'accounts') { M.acct = null; M.af = 'frozen'; } render();
      };
    });
    X.app.querySelectorAll('[data-open]').forEach(function (r) { r.onclick = function () { openAccount(r.dataset.open); }; });
  }

  /* ═══ accounts ════════════════════════════════════════════════════════ */
  async function accounts(reload) {
    if (M.acct) return accountView();
    if (!M.accts || reload) {
      var d = await load('/api/bank/staff/accounts');
      if (!d) return body(empty('Couldn\'t load accounts.'));
      var map = {};
      d.accounts.forEach(function (a) {
        var k = personKey(a.discordId), sav = /^sav:/.test(a.discordId);
        var p = map[k] || (map[k] = { id: k, name: a.name, mc: a.mc, avatar: a.avatar, system: a.system, spending: 0, savings: 0, totalIn: 0, totalOut: 0, last: null, frozen: false, dayCap: null, open: 0 });
        if (sav) p.savings = a.balance; else { p.spending = a.balance; p.frozen = a.frozen; p.dayCap = a.dayCap; p.open = a.open; p.name = a.name; p.mc = a.mc; p.avatar = a.avatar; }
        p.totalIn += a.totalIn; p.totalOut += a.totalOut;
        if (!p.last || (a.last && a.last > p.last)) p.last = a.last;
      });
      M.accts = { list: Object.keys(map).map(function (k) { return map[k]; }), defaultCap: d.defaultCap };
    }
    var q = M.aq.toLowerCase();
    var list = M.accts.list.filter(function (p) {
      if (q && (String(p.name) + ' ' + (p.mc || '') + ' ' + p.id).toLowerCase().indexOf(q) === -1) return false;
      if (M.af === 'gold') return p.spending + p.savings > 0;
      if (M.af === 'frozen') return p.frozen;
      if (M.af === 'limits') return p.dayCap != null;
      if (M.af === 'open') return p.open > 0;
      return true;
    });
    var key = { balance: function (p) { return -(p.spending + p.savings); }, recent: function (p) { return p.last ? -Date.parse(p.last) : 0; }, name: function (p) { return String(p.name).toLowerCase(); }, in: function (p) { return -p.totalIn; } }[M.as];
    list.sort(function (a, b) { var x = key(a), y = key(b); return x < y ? -1 : x > y ? 1 : 0; });
    var sumS = list.reduce(function (s, p) { return s + p.spending; }, 0), sumV = list.reduce(function (s, p) { return s + p.savings; }, 0);
    body(
      '<div class="toolbar"><input class="in" id="aq" placeholder="Search by name or Discord id" value="' + X.esc(M.aq) + '" autocomplete="off">' +
      '<span class="seg" id="af">' + [['all', 'All'], ['gold', 'With gold'], ['open', 'Waiting'], ['frozen', 'On hold'], ['limits', 'Own limit']].map(function (f) {
        return '<button type="button" data-f="' + f[0] + '" aria-pressed="' + (M.af === f[0]) + '">' + f[1] + '</button>'; }).join('') + '</span>' +
      '<select class="in sel" id="as">' + [['balance', 'Biggest balance'], ['recent', 'Most recent'], ['in', 'Most paid in'], ['name', 'Name']].map(function (s) {
        return '<option value="' + s[0] + '"' + (M.as === s[0] ? ' selected' : '') + '>' + s[1] + '</option>'; }).join('') + '</select>' +
      '<button class="btn sm" type="button" id="aCsv">Export</button></div>' +
      '<div class="card tblwrap"><table class="tbl"><thead><tr><th>Account</th><th class="r">Spending</th><th class="r">Savings</th><th class="r hide-s">Paid in</th><th class="r hide-s">Paid out</th><th class="hide-s">Last active</th><th></th></tr></thead><tbody>' +
      (list.length ? list.slice(0, 400).map(function (p) {
        var tags = (p.frozen ? pill('On hold', 'var(--red)') : '') + (p.dayCap != null ? pill('Limit ' + X.g(p.dayCap), 'var(--blue)') : '') + (p.open ? pill(p.open + ' waiting', 'var(--amber)') : '');
        return '<tr class="click" data-open="' + X.esc(p.id) + '"><td><div class="who2">' + X.face(p.mc || p.name, p.avatar, 'sm') + '<span>' + X.esc(p.name) + (p.system ? ' <span class="hint">system</span>' : '') + '</span></div></td>' +
          '<td class="r num">' + X.g(p.spending) + '</td><td class="r num">' + (p.savings ? X.g(p.savings) : '<span class="dim">–</span>') + '</td>' +
          '<td class="r num hide-s">' + X.g(p.totalIn) + '</td><td class="r num hide-s">' + X.g(p.totalOut) + '</td>' +
          '<td class="hide-s dim">' + X.esc(p.last ? X.ago(p.last) : '') + '</td><td class="r">' + tags + '</td></tr>';
      }).join('') : '<tr><td colspan="7" class="dim">Nobody matches.</td></tr>') +
      '</tbody><tfoot><tr><td>' + X.n(list.length) + ' accounts</td><td class="r num">' + X.g(sumS) + '</td><td class="r num">' + X.g(sumV) + '</td><td colspan="4"></td></tr></tfoot></table></div>');
    var aq = $('aq'), t = null;
    aq.oninput = function () { clearTimeout(t); t = setTimeout(function () { M.aq = aq.value; accounts(); var x = $('aq'); x.focus(); x.setSelectionRange(x.value.length, x.value.length); }, 180); };
    $('af').onclick = function (e) { var b = e.target.closest('button[data-f]'); if (b) { M.af = b.dataset.f; accounts(); } };
    $('as').onchange = function () { M.as = this.value; accounts(); };
    $('aCsv').onclick = function () {
      csv('ethiobank-accounts.csv', [['Discord id', 'Name', 'Minecraft', 'Spending', 'Savings', 'Paid in', 'Paid out', 'Last active', 'On hold', 'Withdraw limit']]
        .concat(list.map(function (p) { return [p.id, p.name, p.mc || '', p.spending, p.savings, p.totalIn, p.totalOut, p.last || '', p.frozen ? 'yes' : '', p.dayCap == null ? '' : p.dayCap]; })));
    };
    wireCommon();
  }

  async function openAccount(id) {
    M.view = 'accounts'; M.acctTab = M.acct && M.acct.account.discordId === id ? M.acctTab : 'statement';
    var d = await load('/api/bank/staff/account?id=' + encodeURIComponent(id));
    if (!d) return;
    M.acct = d; M.acct.savLines = null;
    render();
  }

  function accountView() {
    var A = M.acct, a = A.account, P = A.profile, mgr = staff().manager, tel = staff().teller;
    var tabs = [['statement', 'Statement'], ['savings', 'Savings'], ['requests', 'Requests'], ['shop', 'Shop'], ['credits', 'Deposit barrel'], ['bills', 'Bills'], ['notes', 'Notes' + (A.notes.length ? ' (' + A.notes.length + ')' : '')], ['mc', 'Minecraft']];
    var acts = '';
    if (!a.system) {
      if (mgr) acts += '<button class="btn sm" type="button" data-a="adjust">Correct balance</button>';
      if (mgr) acts += '<button class="btn sm' + (P.frozen ? ' gold' : ' ghost danger') + '" type="button" data-a="freeze">' + (P.frozen ? 'Lift hold' : 'Put on hold') + '</button>';
      if (mgr) acts += '<button class="btn sm ghost" type="button" data-a="limit">Withdraw limit</button>';
      if (mgr && P.mcWait) acts += '<button class="btn sm ghost" type="button" data-a="mcwait">Let them withdraw now</button>';
      if (tel) acts += '<button class="btn sm ghost" type="button" data-a="note">Add note</button>';
    }
    acts += '<button class="btn sm ghost" type="button" data-a="csv">Export</button><button class="btn sm ghost" type="button" data-a="tx">All transactions</button>';
    body(
      '<p class="crumb"><button class="link" type="button" id="back">‹ All accounts</button></p>' +
      '<div class="card acct-head">' + X.face(a.mc || a.name, a.avatar, 'lg') +
        '<div class="mid"><div class="t big">' + X.esc(a.name) + ' ' + (P.frozen ? pill('On hold', 'var(--red)') : '') + (P.mcWait ? pill('Name just changed', 'var(--amber)') : '') + '</div>' +
        '<div class="s">' + (a.mc ? 'Minecraft ' + X.esc(a.mc) + (P.mcProven ? ' (proven)' : ' (not proven)') + ' · ' : '') + 'Discord ' + X.esc(a.discordId) +
          (A.totals.since ? ' · since ' + X.esc(X.dayLabel(A.totals.since)) : '') + '</div>' +
        (P.frozen ? '<div class="s warnline">Hold: ' + X.esc(P.frozenReason || '') + '</div>' : '') + '</div>' +
        '<div class="bals"><div><span>Spending</span><b class="num">' + X.g(A.balance) + '</b></div><div><span>Savings</span><b class="num">' + X.g(A.savings) + '</b></div>' +
        '<div><span>Paid in</span><b class="num">' + X.g(A.totals.in) + '</b></div><div><span>Withdraw limit</span><b class="num">' + X.g(P.dayCap != null ? P.dayCap : P.defaultCap) + (P.dayCap != null ? '' : '<small> normal</small>') + '</b></div></div>' +
      '</div>' +
      '<div class="acts-bar">' + acts + '</div>' +
      '<nav class="subnav" id="atabs">' + tabs.map(function (t) { return '<button type="button" data-t="' + t[0] + '" aria-current="' + (M.acctTab === t[0] ? 'page' : 'false') + '">' + t[1] + '</button>'; }).join('') + '</nav>' +
      '<div id="atab"></div>');
    $('back').onclick = function () { M.acct = null; accounts(); };
    $('atabs').onclick = function (e) { var b = e.target.closest('button[data-t]'); if (!b) return; M.acctTab = b.dataset.t; accountView(); };
    X.app.querySelectorAll('.acts-bar [data-a]').forEach(function (b) { b.onclick = function () { accountAction(b.dataset.a); }; });
    accountTab();
  }

  async function accountTab() {
    var A = M.acct, box = $('atab'), html = '';
    var t = M.acctTab;
    if (t === 'statement') html = X.statement(A.lines, false) + (A.more ? '<p class="hint" style="margin-top:.6rem">Older lines are under All transactions.</p>' : '');
    else if (t === 'savings') {
      if (!A.savLines) { box.innerHTML = '<p class="loading">Loading…</p>'; var d = await load('/api/bank/staff/ledger?who=' + encodeURIComponent('sav:' + A.account.discordId) + '&limit=100'); A.savLines = d ? d.lines : []; if (M.acctTab !== 'savings') return; }
      html = A.savLines.length ? '<div class="card rows">' + A.savLines.map(lineRow).join('') + '</div>' : empty('Nothing in Savings yet.');
    }
    else if (t === 'requests') html = A.requests.length ? '<div class="card rows">' + A.requests.map(function (r) {
      return '<div class="row"><div class="mid"><div class="t">' + (r.kind === 'deposit' ? 'Deposit' : 'Withdrawal') + ' ' + statusPill(r.status) + '</div>' +
        '<div class="s">' + X.esc(when(r.createdAt)) + (r.barrel ? ' · ' + X.esc(r.barrel) : '') + (r.reason ? ' · ' + X.esc(r.reason) : '') + (r.note ? ' · ' + X.esc(r.note) : '') + '</div></div>' +
        '<div class="amt">' + X.g(r.amount) + '</div></div>';
    }).join('') + '</div>' : empty('No deposits or withdrawals asked for.');
    else if (t === 'shop') {
      if (!A.shopBuys.length) html = empty(A.account.mc ? 'Nothing bought at the shop.' : 'No Minecraft account linked.');
      else {
        var by = {};
        A.shopBuys.forEach(function (s) { var k = s.shopId || '?'; var x = by[k] || (by[k] = { id: k, what: s.label || (s.service ? (X.SERVICE[s.service] || s.service) + (s.variant ? ' ' + s.variant : '') : s.item), n: 0, q: 0, g: 0 }); x.n++; x.q += s.quantity || 0; x.g += s.gold || 0; });
        html = '<div class="card tblwrap"><table class="tbl"><thead><tr><th>Shop ID</th><th>What</th><th class="r">Times</th><th class="r">Items</th><th class="r">Gold</th></tr></thead><tbody>' +
          Object.keys(by).map(function (k) { var x = by[k]; return '<tr><td class="num">' + X.esc(x.id) + '</td><td>' + X.esc(x.what) + '</td><td class="r num">' + X.n(x.n) + '</td><td class="r num">' + X.n(x.q) + '</td><td class="r num">' + X.g(x.g) + '</td></tr>'; }).join('') +
          '</tbody></table></div><h2 class="gap">Every purchase</h2><div class="card rows">' + A.shopBuys.map(function (s) {
            return '<div class="row"><div class="mid"><div class="t">' + X.esc(s.label || s.item) + ' × ' + X.n(s.quantity) + (s.unsure ? ' ' + pill('Being checked', 'var(--amber)') : '') + '</div><div class="s">Shop ' + X.esc(s.shopId) + ' · ' + X.esc(when(s.at)) + '</div></div><div class="amt">' + X.g(s.gold) + '</div></div>';
          }).join('') + '</div>';
      }
    }
    else if (t === 'credits') html = A.credits.length ? '<div class="card rows">' + A.credits.map(creditRow).join('') + '</div>' : empty('Nothing from deposit barrels.');
    else if (t === 'bills') html = A.bills.length ? '<div class="card rows">' + A.bills.map(function (b) {
      return '<div class="row"><div class="mid"><div class="t">Order #' + X.esc(b.orderId) + (b.title ? ' ' + X.esc(b.title) : '') + ' ' + statusPill(b.status) + '</div><div class="s">' + X.esc(when(b.at)) + '</div></div><div class="amt">' + X.g(b.amount) + '</div></div>';
    }).join('') + '</div>' : empty('No bills.');
    else if (t === 'notes') html = A.notes.length ? '<div class="card rows">' + A.notes.map(function (x) {
      return '<div class="row"><div class="mid"><div class="t wrap">' + X.esc(x.text) + '</div><div class="s">' + X.esc(x.by) + ' · ' + X.esc(when(x.at)) + '</div></div></div>';
    }).join('') + '</div>' : empty('No notes. Only staff can see notes.');
    else if (t === 'mc') {
      var P = A.profile;
      html = '<div class="card facts">' +
        '<div><span>Linked name</span><b>' + X.esc(A.account.mc || 'Not linked') + '</b></div>' +
        '<div><span>How it was linked</span><b>' + (P.mcProven ? 'Proven in game' : A.account.mc ? 'Not proven' : '–') + '</b></div>' +
        '<div><span>Linked</span><b>' + X.esc(P.linkedAt ? when(P.linkedAt) : '–') + '</b></div>' +
        '<div><span>Name last changed</span><b>' + X.esc(P.mcSince ? when(P.mcSince) : 'Not since they joined the bank') + '</b></div>' +
        '<div><span>Withdrawals</span><b>' + (P.mcWait ? 'Waiting 24 hours after a name change' : 'Open') + '</b></div></div>' +
        (P.mcHistory.length ? '<h2 class="gap">Name changes</h2><div class="card rows">' + P.mcHistory.map(function (h) { return '<div class="row"><div class="mid"><div class="t">' + X.esc(h.change) + '</div><div class="s">' + X.esc(when(h.at)) + '</div></div></div>'; }).join('') + '</div>' : '') +
        '<p class="hint" style="margin-top:.6rem">Withdrawals always go to the linked name. People change it themselves with Link on the site.</p>';
    }
    box.innerHTML = html;
  }

  function statusPill(s) {
    var C = { pending: ['Waiting', 'var(--amber)'], approved: ['Approved', 'var(--blue)'], claimed: ['Claimed', 'var(--blue)'], in_barrel: ['In barrel', 'var(--gold)'],
      disputed: ['Disputed', 'var(--red)'], done: ['Done', 'var(--green)'], rejected: ['Not paid', 'var(--red)'], cancelled: ['Cancelled', 'var(--t3)'],
      due: ['Due', 'var(--amber)'], paid: ['Paid', 'var(--green)'], settled: ['Settled', 'var(--green)'], refunded: ['Refunded', 'var(--t3)'], void: ['Withdrawn', 'var(--t3)'] }[s] || [s, 'var(--t3)'];
    return pill(C[0], C[1]);
  }

  function accountAction(a) {
    var A = M.acct, acc = A.account, id = acc.discordId;
    var reopen = function () { openAccount(id); };
    if (a === 'tx') { M.txf = { kind: '', from: '', to: '', min: '', who: { discordId: id, name: acc.name, mc: acc.mc, avatar: acc.avatar } }; M.tx = null; M.view = 'tx'; render(); return; }
    if (a === 'csv') { exportLedger({ who: id }, 'ethiobank-' + (acc.mc || id) + '.csv'); return; }
    if (a === 'adjust') {
      X.dialog('<h3>Correct ' + X.esc(acc.name) + '\'s balance</h3><p>This adds a correction line to their statement. Earlier lines never change. They get a message with your reason.</p>' +
        '<label class="f">Amount (minus to take gold off)<input class="in big" name="adj" inputmode="numeric" placeholder="e.g. -50"></label>' +
        '<label class="f">Reason<input class="in" name="reason" maxlength="200" placeholder="e.g. deposit typed as 500 instead of 50"></label>' +
        '<div class="bt"><button class="btn ghost" value="cancel">Cancel</button><button class="btn gold" value="ok">Add correction</button></div>',
        async function (f) {
          var raw = f.querySelector('[name=adj]').value.replace(/[,\s]/g, '').replace('−', '-');
          if (!/^-?\d+$/.test(raw) || Number(raw) === 0) throw new Error('Enter a whole number, with a minus to take gold off.');
          await X.post('/api/bank/staff/adjust', { discordId: id, amount: Number(raw), reason: f.querySelector('[name=reason]').value });
          X.toast('Correction added.'); M.accts = null; reopen();
        });
    } else if (a === 'freeze') {
      var on = !A.profile.frozen;
      X.dialog('<h3>' + (on ? 'Put ' + X.esc(acc.name) + ' on hold' : 'Lift the hold') + '</h3><p>' + (on
        ? 'While on hold they can still pay in, but nothing goes out: no withdrawals, no spending, and tellers can\'t pay out what\'s already waiting. They get a message with your reason.'
        : 'They can withdraw and spend again straight away. They get a message.') + '</p>' +
        (on ? '<label class="f">Reason<input class="in" name="reason" maxlength="200" placeholder="e.g. checking a report of a stolen account"></label>' : '') +
        '<div class="bt"><button class="btn ghost" value="cancel">Cancel</button><button class="btn gold" value="ok">' + (on ? 'Put on hold' : 'Lift hold') + '</button></div>',
        async function (f) {
          await X.post('/api/bank/staff/freeze', { discordId: id, on: on, reason: on ? f.querySelector('[name=reason]').value : '' });
          X.toast(on ? 'On hold.' : 'Hold lifted.'); M.accts = null; reopen();
        });
    } else if (a === 'limit') {
      X.dialog('<h3>Withdraw limit for ' + X.esc(acc.name) + '</h3><p>The most they can take out in a day. Leave it empty for the normal ' + X.g(A.profile.defaultCap) + '.</p>' +
        '<label class="f">Gold a day<input class="in big" name="cap" inputmode="numeric" value="' + (A.profile.dayCap != null ? X.esc(A.profile.dayCap) : '') + '" placeholder="' + X.esc(A.profile.defaultCap) + '"></label>' +
        '<div class="bt"><button class="btn ghost" value="cancel">Cancel</button><button class="btn gold" value="ok">Save</button></div>',
        async function (f) {
          var raw = f.querySelector('[name=cap]').value.replace(/[,\s]/g, '');
          if (raw && !/^\d+$/.test(raw)) throw new Error('Enter a whole number of gold.');
          await X.post('/api/bank/staff/limit', { discordId: id, dailyCap: raw === '' ? null : Number(raw) });
          X.toast('Saved.'); M.accts = null; reopen();
        });
    } else if (a === 'mcwait') {
      X.dialog('<h3>Let them withdraw now?</h3><p>Their Minecraft name changed in the last day, so withdrawals are paused. Only end the wait if you\'ve checked the new name really is them, for example by talking to them in game.</p>' +
        '<div class="bt"><button class="btn ghost" value="cancel">Cancel</button><button class="btn gold" value="ok">It\'s them</button></div>',
        async function () { await X.post('/api/bank/staff/mc-wait', { discordId: id }); X.toast('Withdrawals are open for them.'); reopen(); });
    } else if (a === 'note') {
      X.dialog('<h3>Note on ' + X.esc(acc.name) + '</h3><p>Only staff see notes.</p><label class="f">Note<textarea class="in" name="text" rows="3" maxlength="500"></textarea></label>' +
        '<div class="bt"><button class="btn ghost" value="cancel">Cancel</button><button class="btn gold" value="ok">Save</button></div>',
        async function (f) { await X.post('/api/bank/staff/note', { discordId: id, text: f.querySelector('[name=text]').value }); X.toast('Saved.'); M.acctTab = 'notes'; reopen(); });
    }
  }

  /* ═══ transactions ════════════════════════════════════════════════════ */
  function txQuery(f, before, limit) {
    var p = [];
    if (f.kind) p.push('kind=' + encodeURIComponent(f.kind));
    if (f.who) p.push('who=' + encodeURIComponent(f.who.discordId || f.who));
    if (f.from) p.push('from=' + f.from);
    if (f.to) p.push('to=' + f.to);
    if (f.min) p.push('min=' + encodeURIComponent(f.min));
    if (before) p.push('before=' + before);
    p.push('limit=' + (limit || 50));
    return '/api/bank/staff/ledger?' + p.join('&');
  }
  function lineRow(l) {
    return '<div class="row"><div class="mid"><div class="t">' + X.esc(l.label) + (l.note ? ' <span class="note2">· ' + X.esc(l.note) + '</span>' : '') + '</div>' +
      '<div class="s">' + X.esc(when(l.at)) + (l.by ? ' · by ' + X.esc(l.by) : '') + '</div></div><div class="amt' + (l.amount > 0 ? ' pos' : '') + '">' + X.signed(l.amount) + '</div></div>';
  }
  async function transactions(more) {
    var f = M.txf;
    if (!M.tx || more) {
      var d = await load(txQuery(f, more && M.tx && M.tx.lines.length ? M.tx.lines[M.tx.lines.length - 1].id : null, 50));
      if (!d) return body(empty('Couldn\'t load transactions.'));
      M.tx = more && M.tx ? { lines: M.tx.lines.concat(d.lines), more: d.more } : { lines: d.lines, more: d.more };
    }
    var opts = '<option value="">Everything</option><option value="in"' + (f.kind === 'in' ? ' selected' : '') + '>Money in</option><option value="out"' + (f.kind === 'out' ? ' selected' : '') + '>Money out</option>' +
      Object.keys(KIND).map(function (k) { return '<option value="' + k + '"' + (f.kind === k ? ' selected' : '') + '>' + KIND[k] + '</option>'; }).join('');
    var sum = M.tx.lines.reduce(function (s, l) { return s + l.amount; }, 0);
    body(
      '<div class="toolbar wrap">' +
        '<select class="in sel" id="tKind">' + opts + '</select>' +
        '<label class="mini">From<input class="in" type="date" id="tFrom" value="' + X.esc(f.from) + '"></label>' +
        '<label class="mini">To<input class="in" type="date" id="tTo" value="' + X.esc(f.to) + '"></label>' +
        '<label class="mini">At least<input class="in" id="tMin" inputmode="numeric" placeholder="0" value="' + X.esc(f.min) + '" style="width:6.5rem"></label>' +
        '<div class="txwho" id="txWhoBox">' + (f.who ? '<span class="chip">' + X.face(f.who.mc || f.who.name, f.who.avatar, 'sm') + X.esc(f.who.name) + '<button type="button" id="tWhoX" aria-label="Clear">×</button></span>' : X.pickerHtml('txw')) + '</div>' +
        '<button class="btn sm ghost" type="button" id="tClear">Clear</button><button class="btn sm" type="button" id="tCsv">Export</button>' +
      '</div>' +
      '<div class="card tblwrap"><table class="tbl"><thead><tr><th>When</th><th>Account</th><th>What</th><th class="hide-s">Note</th><th class="hide-s">By</th><th class="r">Amount</th></tr></thead><tbody>' +
      (M.tx.lines.length ? M.tx.lines.map(function (l) {
        return '<tr><td class="dim nowrap">' + X.esc(when(l.at)) + '</td><td><button class="link plain" type="button" data-open="' + X.esc(personKey(l.account.discordId)) + '">' + X.esc(l.account.name) + '</button>' + (/^sav:/.test(l.account.discordId) ? ' <span class="hint">Savings</span>' : '') + '</td>' +
          '<td>' + X.esc(l.label) + '</td><td class="hide-s dim ell">' + X.esc(l.note || '') + '</td><td class="hide-s dim">' + X.esc(l.by || '') + '</td>' +
          '<td class="r num ' + (l.amount > 0 ? 'pos' : '') + '">' + X.signed(l.amount) + '</td></tr>';
      }).join('') : '<tr><td colspan="6" class="dim">Nothing matches.</td></tr>') +
      '</tbody><tfoot><tr><td colspan="5">' + X.n(M.tx.lines.length) + ' lines shown</td><td class="r num">' + X.signed(sum) + '</td></tr></tfoot></table></div>' +
      (M.tx.more ? '<p style="text-align:center;margin:.8rem 0 0"><button class="btn sm" type="button" id="tMore">Show more</button></p>' : ''));
    var apply = function () { M.tx = null; transactions(); };
    $('tKind').onchange = function () { f.kind = this.value; apply(); };
    $('tFrom').onchange = function () { f.from = this.value; apply(); };
    $('tTo').onchange = function () { f.to = this.value; apply(); };
    $('tMin').onchange = function () { f.min = this.value.replace(/\D/g, ''); apply(); };
    $('tClear').onclick = function () { M.txf = { kind: '', from: '', to: '', min: '', who: null }; apply(); };
    $('tCsv').onclick = function () { exportLedger(f, 'ethiobank-transactions.csv'); };
    var tm = $('tMore'); if (tm) tm.onclick = function () { tm.disabled = true; transactions(true); };
    var wx = $('tWhoX'); if (wx) wx.onclick = function () { f.who = null; apply(); };
    if (!f.who) X.wirePicker('txw', function (p) { f.who = p; apply(); });
    wireCommon();
  }
  async function exportLedger(f, name) {
    X.toast('Getting every line…');
    var rows = [['When (UTC)', 'Account', 'Discord id', 'Which', 'What', 'Note', 'By', 'Amount']], before = null;
    for (var page = 0; page < 20; page++) {
      var d = await load(txQuery(f, before, 500)); if (!d) return;
      d.lines.forEach(function (l) { rows.push([l.at, l.account.name, personKey(l.account.discordId), /^sav:/.test(l.account.discordId) ? 'Savings' : 'Spending', l.label, l.note || '', l.by || '', l.amount]); });
      if (!d.more || !d.lines.length) break;
      before = d.lines[d.lines.length - 1].id;
    }
    csv(name, rows);
  }

  /* ═══ shop ════════════════════════════════════════════════════════════ */
  function creditRow(c) {
    var S = { credited: ['Paid in', 'var(--green)'], check: ['Needs a size', 'var(--amber)'], unmatched: ['No account', 'var(--amber)'], reversed: ['Taken back', 'var(--t3)'] }[c.status] || [c.status, 'var(--t3)'];
    var acts = '';
    if (staff().teller) {
      if (c.status === 'credited') acts += '<button class="btn sm ghost danger" type="button" data-cr="reverse" data-id="' + X.esc(c.eventId) + '">Take back</button>';
      if (c.status === 'credited' && c.flag === 'large') acts += '<button class="btn sm" type="button" data-cr="checked" data-id="' + X.esc(c.eventId) + '">Looks right</button>';
      if (c.status === 'unmatched' || c.status === 'reversed') acts += '<button class="btn sm gold" type="button" data-cr="assign" data-id="' + X.esc(c.eventId) + '">Give to…</button>';
      if (c.status === 'check') acts += '<button class="btn sm gold" type="button" data-size="' + X.esc(c.eventId) + '">Set how many</button>';
    }
    return '<div class="row' + (c.status === 'check' || c.status === 'unmatched' || c.flag === 'large' ? ' flag' : '') + '"><div class="mid"><div class="t">' + X.esc(c.mc || 'Unknown buyer') +
      (c.name && c.name !== c.mc ? ' <span class="hint">→ ' + X.esc(c.name) + '</span>' : '') + ' ' + pill(S[0], S[1]) + (c.flag === 'large' ? ' ' + pill('Large', 'var(--gold)') : '') + '</div>' +
      '<div class="s">Shop ' + X.esc(c.shopId) + ' · ' + X.esc(when(c.at)) + (c.note ? ' · ' + X.esc(c.note) : '') + '</div></div>' +
      '<div class="amt pos">' + X.g(c.amount) + '</div>' + (acts ? '<div class="acts">' + acts + '</div>' : '') + '</div>';
  }

  async function shop(reload) {
    if (!M.shop || reload || M.shop.days !== M.shopDays) {
      M.shop = await load('/api/bank/staff/shop?days=' + M.shopDays);
      if (!M.shop) return body(empty('Couldn\'t load the shop.'));
    }
    var S = M.shop, tel = staff().teller, mgr = staff().manager;
    var canFix = function (dep) { return dep ? tel : mgr; };
    var label = function (r) { return r.label || (r.service ? (X.SERVICE[r.service] || r.service) + (r.variant ? ' ' + r.variant : '') : r.item || '?'); };
    var openCredits = S.credits.filter(function (c) { return c.status === 'check' || c.status === 'unmatched' || c.flag === 'large'; }).length;
    var openGaps = S.gaps.filter(function (x) { return x.status === 'open'; });
    body(
      '<div class="sec-head"><h2>Shop, last ' + S.days + ' days</h2><span class="more seg" id="shDays">' +
        [7, 30, 90].map(function (d) { return '<button type="button" data-d="' + d + '" aria-pressed="' + (M.shopDays === d) + '">' + d + ' days</button>'; }).join('') + '</span></div>' +
      '<div class="card strip"><div><span>Sold</span><b class="num acc">' + X.g(S.totals.gold) + '</b></div><div><span>Sales</span><b class="num">' + X.n(S.totals.sales) + '</b></div>' +
        '<div><span>Barrels that sold</span><b class="num">' + X.n(S.totals.barrels) + '</b></div><div><span>Needs a look</span><b class="num ' + (S.toCheck.length + openGaps.length + openCredits ? 'bad' : 'ok') + '">' + X.n(S.toCheck.length + openGaps.length + openCredits) + '</b></div></div>' +

      (S.toCheck.length ? '<div class="section"><h2>Not sure how many were bought</h2><div class="card rows">' + S.toCheck.map(function (e) {
        var why = e.source === 'check' ? 'The bot counted differently, so we kept ' + X.n(e.trades) : 'Nothing to measure from, so it was saved as 1';
        return '<div class="row flag"><div class="mid"><div class="t">' + X.esc(label(e)) + ' × ' + X.n(e.quantity) + ' · ' + X.esc(e.buyer || 'unknown') + (e.deposit ? ' ' + pill('Deposit barrel', 'var(--gold)') : '') + '</div>' +
          '<div class="s">Shop ' + X.esc(e.shopId) + ' · ' + X.esc(when(e.at)) + ' · ' + X.esc(why) + (e.before != null ? ' · stock ' + X.n(e.before) + ' → ' + X.n(e.after) : e.after != null ? ' · stock after ' + X.n(e.after) : '') + '</div></div>' +
          '<div class="amt">' + X.g(e.gold) + '</div>' + (canFix(e.deposit) ? '<div class="acts"><button class="btn sm gold" type="button" data-size="' + X.esc(e.id) + '">Set how many</button></div>' : '') + '</div>';
      }).join('') + '</div></div>' : '') +

      (S.gaps.length ? '<div class="section"><h2>Sold while the bot was off</h2><div class="card rows">' + S.gaps.map(function (x) {
        var open = x.status === 'open';
        return '<div class="row' + (open ? ' flag' : '') + '"><div class="mid"><div class="t">' + X.esc(x.item || 'Shop ' + x.shopId) + ': ' + X.n(x.trades) + ' sale' + (x.trades === 1 ? '' : 's') + ' missed' +
          (open ? '' : ' ' + pill({ recorded: 'Recorded', dismissed: 'Not a sale', matched: 'Found' }[x.status] || x.status, 'var(--t3)')) + '</div>' +
          '<div class="s">Shop ' + X.esc(x.shopId) + ' · stock ' + X.n(x.from) + ' → ' + X.n(x.to) + ' between ' + X.esc(when(x.fromAt)) + ' and ' + X.esc(when(x.toAt)) + (x.note ? ' · ' + X.esc(x.note) : '') + '</div></div>' +
          '<div class="amt">' + X.g((x.price || 0) * x.trades) + '</div>' +
          (open && canFix(x.deposit) ? '<div class="acts"><button class="btn sm gold" type="button" data-gap="record" data-id="' + x.id + '">Record as sales</button><button class="btn sm ghost" type="button" data-gap="dismiss" data-id="' + x.id + '">Not a sale</button></div>' : '') + '</div>';
      }).join('') + '</div></div>' : '') +

      '<div class="section split"><div><div class="sec-head"><h2>Deposit barrels</h2>' + (mgr ? '<button class="more link" type="button" id="addDep">Add a barrel</button>' : '') + '</div>' +
        (S.depositShops.length ? '<div class="card rows">' + S.depositShops.map(function (d) {
          var b = S.barrels.find(function (x) { return x.shopId === d.shopId; }) || {};
          return '<div class="row"><span class="ic gold">' + X.ICON.in + '</span><div class="mid"><div class="t">' + X.esc(d.label || 'Shop ' + d.shopId) + '</div>' +
            '<div class="s">Shop ' + X.esc(d.shopId) + (b.item ? ' · sells ' + X.esc(b.item) + ' at ' + X.g(b.price) : '') + (b.stock != null ? ' · ' + X.n(b.stock) + ' left' : '') + '</div></div>' +
            (mgr ? '<div class="acts"><button class="btn sm ghost danger" type="button" data-rmdep="' + X.esc(d.shopId) + '">Remove</button></div>' : '') + '</div>';
        }).join('') + '</div>' : empty('None yet. Buying from a deposit barrel pays the gold straight into the buyer\'s account.')) +
      '</div><div><h2>Deposit barrel payments</h2>' + (S.credits.length ? '<div class="card rows scroll">' + S.credits.map(creditRow).join('') + '</div>' : empty('Nothing yet.')) + '</div></div>' +

      '<div class="section"><h2>Sales by barrel</h2><div class="card tblwrap"><table class="tbl"><thead><tr><th>Shop ID</th><th>What</th><th class="r">Sales</th><th class="r">Items</th><th class="r">Gold</th><th class="r hide-s">Buyers</th><th class="r hide-s">Stock</th><th class="hide-s">Last sale</th></tr></thead><tbody>' +
        (S.byShop.length ? S.byShop.map(function (r) {
          return '<tr class="click" data-barrel="' + X.esc(r.shopId) + '"><td class="num">' + X.esc(r.shopId) + '</td><td>' + X.esc(label(r)) + (r.label || r.service ? ' <span class="hint">' + X.esc(r.item || '') + '</span>' : '') +
            (r.deposit ? ' ' + pill('Deposit', 'var(--gold)') : '') + (r.unsure ? ' ' + pill(r.unsure + ' to check', 'var(--amber)') : '') + '</td>' +
            '<td class="r num">' + X.n(r.sales) + '</td><td class="r num">' + X.n(r.quantity) + '</td><td class="r num">' + X.g(r.gold) + '</td><td class="r num hide-s">' + X.n(r.buyers) + '</td>' +
            '<td class="r num hide-s">' + (r.stock != null ? X.n(r.stock) : '–') + '</td><td class="hide-s dim">' + X.esc(r.last ? X.ago(r.last) : '') + '</td></tr>' +
            (M.barrel && M.barrel.shopId === r.shopId ? '<tr class="sub"><td colspan="8">' + barrelSales() + '</td></tr>' : '');
        }).join('') : '<tr><td colspan="8" class="dim">No sales in this period.</td></tr>') + '</tbody></table></div></div>');

    $('shDays').onclick = function (e) { var b = e.target.closest('button[data-d]'); if (!b) return; M.shopDays = Number(b.dataset.d); shop(true); };
    X.app.querySelectorAll('[data-barrel]').forEach(function (tr) {
      tr.onclick = async function () {
        if (M.barrel && M.barrel.shopId === tr.dataset.barrel) { M.barrel = null; return shop(); }
        M.barrel = await load('/api/bank/staff/shop-sales?shopId=' + encodeURIComponent(tr.dataset.barrel)); shop();
      };
    });
    X.app.querySelectorAll('[data-size]').forEach(function (b) { b.onclick = function () { setSize(b.dataset.size); }; });
    X.app.querySelectorAll('[data-gap]').forEach(function (b) { b.onclick = function () { gapAction(Number(b.dataset.id), b.dataset.gap); }; });
    X.app.querySelectorAll('[data-cr]').forEach(function (b) { b.onclick = function () { creditAction(b.dataset.id, b.dataset.cr); }; });
    X.app.querySelectorAll('[data-rmdep]').forEach(function (b) {
      b.onclick = function () {
        X.dialog('<h3>Stop using shop ' + X.esc(b.dataset.rmdep) + ' for deposits?</h3><p>Sales there stop paying into accounts. Nothing already paid in changes.</p><div class="bt"><button class="btn ghost" value="cancel">Cancel</button><button class="btn gold" value="ok">Remove</button></div>',
          async function () { await X.post('/api/bank/staff/deposit-shop', { shopId: b.dataset.rmdep, on: false }); X.toast('Removed.'); shop(true); });
      };
    });
    var ad = $('addDep'); if (ad) ad.onclick = function () {
      var free = S.barrels.filter(function (b) { return !b.service && !b.deposit; });
      X.dialog('<h3>Add a deposit barrel</h3><p>When someone buys from this barrel, the gold they pay goes onto their EthioBank balance. Stock it with something worth nothing on its own, like a paper slip, so it can\'t be resold.</p>' +
        '<label class="f">Barrel<select class="in" name="shop">' + (free.length ? free.map(function (b) { return '<option value="' + X.esc(b.shopId) + '">' + X.esc(b.item || '?') + ' · ' + X.g(b.price) + ' for ' + X.n(b.per || 1) + ' · shop ' + X.esc(b.shopId) + '</option>'; }).join('') : '<option value="">No free barrels</option>') + '</select></label>' +
        '<label class="f">Name (optional)<input class="in" name="label" maxlength="60" placeholder="e.g. Bank lobby, left"></label>' +
        '<div class="bt"><button class="btn ghost" value="cancel">Cancel</button><button class="btn gold" value="ok">Add</button></div>',
        async function (f) {
          var id = f.querySelector('[name=shop]').value; if (!id) throw new Error('Pick a barrel.');
          await X.post('/api/bank/staff/deposit-shop', { shopId: id, on: true, label: f.querySelector('[name=label]').value }); X.toast('Added.'); shop(true);
        });
    };
  }

  function barrelSales() {
    var B = M.barrel; if (!B) return '';
    if (!B.sales.length) return '<p class="dim">No sales.</p>';
    return '<div class="rows inner">' + B.sales.slice(0, 60).map(function (e) {
      var src = { measured: '', bot: '', staff: 'set by staff', check: 'to check', unconfirmed: 'to check' }[e.source] || '';
      return '<div class="row"><div class="mid"><div class="t">' + X.esc(e.buyer || 'Unknown') + ' · ' + X.esc(e.item || '') + ' × ' + X.n(e.quantity) + (src ? ' ' + pill(src, src === 'to check' ? 'var(--amber)' : 'var(--t3)') : '') + (e.credit ? ' ' + pill(e.credit === 'credited' ? 'Paid in' : e.credit, 'var(--gold)') : '') + '</div>' +
        '<div class="s">' + X.esc(when(e.at)) + (e.trades > 1 ? ' · ' + X.n(e.trades) + ' at once' : '') + '</div></div><div class="amt">' + X.g(e.gold) + '</div></div>';
    }).join('') + '</div>';
  }

  function setSize(id) {
    var e = (M.shop && M.shop.toCheck.find(function (x) { return x.id === id; })) || null;
    var each = e && e.priceEach != null ? e.priceEach : null, per = e && e.per != null ? e.per : null;
    X.dialog('<h3>How many did they buy?</h3><p>' + (e ? X.esc(e.buyer || 'Someone') + ' bought ' + X.esc(e.item || '') + ' from shop ' + X.esc(e.shopId) + '. ' : '') +
      'Enter how many times the sign was used' + (each != null ? ' (' + X.g(each) + (per ? ' for ' + X.n(per) : '') + ' each)' : '') + '. Check the shop\'s log or ask the buyer.</p>' +
      '<label class="f">Times bought<input class="in big" name="amount" inputmode="numeric" value="' + (e && e.trades ? X.esc(e.trades) : '') + '"></label><p class="hint" id="sizeHint"></p>' +
      '<div class="bt"><button class="btn ghost" value="cancel">Cancel</button><button class="btn gold" value="ok">Save</button></div>',
      async function (f) {
        var d = await X.post('/api/bank/staff/sale-size', { eventId: id, trades: X.amountOf(f) });
        X.toast(d.credit === 'credited' ? 'Saved, and ' + X.g(d.gold) + ' paid into their account.' : 'Saved: ' + X.n(d.quantity) + ' items, ' + X.g(d.gold) + '.');
        M.acct = null; shop(true);
      });
    var inp = document.querySelector('#dlgForm [name=amount]'), hint = $('sizeHint');
    if (inp && each != null) { var up = function () { var v = Number(inp.value) || 0; hint.textContent = v ? X.n(v * (per || 1)) + ' items, ' + X.g(v * each) : ''; }; inp.oninput = up; up(); }
  }

  function gapAction(id, what) {
    var x = M.shop.gaps.find(function (g) { return g.id === id; }); if (!x) return;
    if (what === 'dismiss') {
      X.dialog('<h3>Not a sale?</h3><p>For when someone took ' + X.n(x.trades * (x.per || 1)) + ' ' + X.esc(x.item || 'items') + ' out by hand.</p><label class="f">Note (optional)<input class="in" name="note" maxlength="200" placeholder="e.g. moved to another barrel"></label>' +
        '<div class="bt"><button class="btn ghost" value="cancel">Cancel</button><button class="btn gold" value="ok">Not a sale</button></div>',
        async function (f) { await X.post('/api/bank/staff/gap', { id: id, action: 'dismiss', note: f.querySelector('[name=note]').value }); X.toast('Done.'); shop(true); });
      return;
    }
    X.dialog('<h3>Record as sales</h3><p>The stock went from ' + X.n(x.from) + ' to ' + X.n(x.to) + ' while the bot was off. Nobody knows who bought' + (x.deposit ? ', so the gold waits here until you give it to the right account.' : '.') + '</p>' +
      '<label class="f">Times bought<input class="in big" name="amount" inputmode="numeric" value="' + X.esc(x.trades) + '"></label>' +
      '<div class="bt"><button class="btn ghost" value="cancel">Cancel</button><button class="btn gold" value="ok">Record</button></div>',
      async function (f) { await X.post('/api/bank/staff/gap', { id: id, action: 'record', trades: X.amountOf(f) }); X.toast('Recorded.'); shop(true); });
  }

  function creditAction(id, what) {
    var c = M.shop ? M.shop.credits.find(function (x) { return x.eventId === id; }) : null;
    if (!c && M.acct) c = M.acct.credits.find(function (x) { return x.eventId === id; });
    if (!c) return;
    var after = function () { if (M.view === 'shop') shop(true); else openAccount(M.acct.account.discordId); };
    if (what === 'checked') { act('/api/bank/staff/shop-credit', { eventId: id, action: 'checked' }, 'Marked as checked.').then(after); return; }
    if (what === 'reverse') {
      X.dialog('<h3>Take ' + X.g(c.amount) + ' back</h3><p>It comes off their balance as a correction, with your reason. If they\'ve already spent it, a manager has to correct the balance instead.</p>' +
        '<label class="f">Why<input class="in" name="reason" maxlength="200" placeholder="e.g. bought by mistake, refunded in game"></label>' +
        '<div class="bt"><button class="btn ghost" value="cancel">Cancel</button><button class="btn gold" value="ok">Take back</button></div>',
        async function (f) { await X.post('/api/bank/staff/shop-credit', { eventId: id, action: 'reverse', reason: f.querySelector('[name=reason]').value }); X.toast('Taken back.'); after(); });
      return;
    }
    var picked = null;
    X.dialog('<h3>Who paid ' + X.g(c.amount) + '?</h3><p>Bought by ' + X.esc(c.mc || 'someone unknown') + ' at shop ' + X.esc(c.shopId) + '. Only give it to someone if you\'re sure it was them.</p>' + X.pickerHtml('asg') +
      '<div class="bt"><button class="btn ghost" value="cancel">Cancel</button><button class="btn gold" value="ok">Pay it in</button></div>',
      async function () {
        if (!picked) throw new Error('Pick who it belongs to.');
        await X.post('/api/bank/staff/shop-credit', { eventId: id, action: 'assign', discordId: picked.discordId }); X.toast('Paid into ' + picked.name + '\'s account.'); after();
      });
    var onPick = function (p) {
      picked = p;
      X.showPicked('asg', p, function () {
        picked = null;
        var box = document.getElementById('asgPick'); var tmp = document.createElement('div'); tmp.innerHTML = X.pickerHtml('asg');
        box.replaceWith(tmp.firstChild); X.wirePicker('asg', onPick);
      });
    };
    X.wirePicker('asg', onPick);
  }

  /* ═══ audit ═══════════════════════════════════════════════════════════ */
  var ACTION = { deposit: 'Deposit recorded', deposit_recorded_needs_second: 'Deposit recorded, needs a second check', deposit_confirmed: 'Deposit confirmed',
    withdraw_requested: 'Withdrawal asked for', withdraw_approved: 'Withdrawal approved', withdraw_claimed: 'Withdrawal claimed', withdraw_paid: 'Withdrawal paid',
    withdraw_rejected: 'Withdrawal not paid', withdraw_cancelled: 'Withdrawal cancelled', deposit_rejected: 'Deposit closed', deposit_cancelled: 'Deposit cancelled',
    adjustment: 'Correction', bill_created: 'Bill sent', bill_paid: 'Bill paid', bill_withdrawn: 'Bill withdrawn', worker_paid: 'Worker paid',
    order_refunded: 'Order refunded', mc_name_changed: 'Minecraft name changed', account_frozen: 'Put on hold', account_unfrozen: 'Hold lifted',
    limit_changed: 'Withdraw limit changed', mc_wait_cleared: 'Name-change wait ended', note_added: 'Note added', auto_deposit: 'Deposit barrel payment',
    shop_credit_assigned: 'Deposit barrel payment given', shop_credit_reversed: 'Deposit barrel payment taken back', shop_credit_checked: 'Large payment checked',
    deposit_barrel_added: 'Deposit barrel added', deposit_barrel_removed: 'Deposit barrel removed', sale_size_set: 'Sale size set',
    shop_gap_recorded: 'Missed sales recorded', shop_gap_dismissed: 'Stock drop marked not a sale', notices_blocked: 'Deposit notices blocked',
    self_limit: 'Own limit changed', self_break: 'Break started', interest_paid: 'Interest paid' };
  async function audit(more) {
    var before = more && M.audit && M.audit.entries.length ? '?before=' + M.audit.entries[M.audit.entries.length - 1].id : '';
    if (!M.audit || more !== undefined) {
      var d = await load('/api/bank/staff/audit' + before); if (!d) return body(empty('Couldn\'t load the log.'));
      M.audit = more && M.audit ? { entries: M.audit.entries.concat(d.entries), more: d.more } : d;
    }
    body('<div class="card rows">' + (M.audit.entries.length ? M.audit.entries.map(function (e) {
      return '<div class="row"><div class="mid"><div class="t">' + X.esc(ACTION[e.action] || String(e.action).replace(/_/g, ' ')) + (e.account ? ' · ' + X.esc(e.account) : '') + '</div>' +
        '<div class="s">' + X.esc(e.actor || 'EthioBank') + ' · ' + X.esc(when(e.at)) + (e.detail ? ' · ' + X.esc(e.detail) : '') + '</div></div>' +
        (e.amount != null ? '<div class="amt">' + (e.action === 'adjustment' ? X.signed(e.amount) : X.g(Math.abs(e.amount))) + '</div>' : '') + '</div>';
    }).join('') : '<p class="empty" style="padding:1rem">Nothing yet.</p>') + '</div>' +
      (M.audit.more ? '<p style="text-align:center;margin:.8rem 0 0"><button class="btn sm" type="button" id="auMore">Show older</button></p>' : ''));
    var am = $('auMore'); if (am) am.onclick = function () { am.disabled = true; audit(true); };
  }

  window.EthioBankManage = {
    init: function (h) { X = h; },
    render: function () { if (X) render(); },
  };
})();
