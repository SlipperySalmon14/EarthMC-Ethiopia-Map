/* Jobs board (2026-12-03)
   The board view, the side charts and the job drawer for jobs.html. Uses the
   page's own helpers (api, post, esc, gold, data, LABEL, jobTitle, load).
   Every action is checked again by the Worker; hiding a button here is only
   tidiness. */
(function () {
  'use strict';
  var SVC_COL = { recruiting: '#1fa055', mapart: '#f2c94c', claimmap: '#4d8dff', media: '#e5484d', bulk: '#a8a29e' };
  var stats = null, openId = null, view = 'board';
  var MONTHS = ['Jan','Feb','Mar','Apr','May','Jun','Jul','Aug','Sep','Oct','Nov','Dec'];
  function el(id) { return document.getElementById(id); }
  function short(iso) { var d = new Date(iso); return isNaN(d) ? '' : d.getUTCDate() + ' ' + MONTHS[d.getUTCMonth()]; }
  function ago(iso) {
    var t = Date.parse(iso || ''); if (!isFinite(t)) return '';
    var m = (Date.now() - t) / 60000;
    if (m < 2) return 'just now';
    if (m < 60) return Math.round(m) + 'm ago';
    if (m < 1440) return Math.round(m / 60) + 'h ago';
    var d = Math.round(m / 1440); return d === 1 ? 'yesterday' : d + ' days ago';
  }
  function isMc(n) { return /^[A-Za-z0-9_]{3,16}$/.test(String(n || '')); }
  /* A face: the Minecraft head where there is a Minecraft name, else the Discord picture, else initials. */
  function face(name, avatar) {
    var src = isMc(name) ? 'https://minotar.net/helm/' + encodeURIComponent(name) + '/44' : (avatar || '');
    var init = esc(String(name || '?').replace(/[^A-Za-z0-9]/g, '').slice(0, 2).toUpperCase() || '?');
    if (!src) return '<span class="face">' + init + '</span>';
    return '<img class="face" src="' + esc(src) + '" alt="" loading="lazy" referrerpolicy="no-referrer" onerror="this.replaceWith(Object.assign(document.createElement(\'span\'),{className:\'face\',textContent:\'' + init + '\'}))">';
  }

  /* --- the view switch ----------------------------------------------------- */
  function setView(v) {
    view = v;
    document.body.classList.toggle('kb-on', v === 'board');
    var t = el('kbTab'); if (t) t.setAttribute('aria-pressed', String(v === 'board'));
    if (v === 'board') {
      document.querySelectorAll('[data-scope]').forEach(function (b) { b.setAttribute('aria-pressed', 'false'); });
      if (typeof TL !== 'undefined' && TL.on) tlShow(false);
      if (scope !== 'live') { scope = 'live'; dept = ''; renderDepts(); }
      document.querySelectorAll('[data-scope]').forEach(function (b) { b.setAttribute('aria-pressed', 'false'); });
      renderKanban();
    }
  }
  document.addEventListener('click', function (e) {
    if (!e.target.closest) return;
    if (e.target.closest('#kbTab')) { setView('board'); return; }
    if (e.target.closest('[data-scope]') || e.target.closest('#tlTab')) {
      view = 'list'; document.body.classList.remove('kb-on');
      var t = el('kbTab'); if (t) t.setAttribute('aria-pressed', 'false');
    }
    if (e.target.closest('#depts [data-d]')) setTimeout(renderKanban, 0);
  }, true);

  /* --- the board ------------------------------------------------------------ */
  function card(j) {
    var pay = j.workerPay != null ? j.workerPay : j.pay;
    var p = j.progress, prog = '';
    if (p && j.service === 'recruiting') {
      var target = j.quantity || 1, n = p.recruited != null ? p.recruited : p.count || 0;
      var pct = Math.min(100, Math.round(n / target * 100));
      prog = '<div class="kb-prog"><div class="kb-r"><span>' + n + ' of ' + target + (j.isMayor ? ' towns' : ' joined') + '</span>' +
        (p.lastError ? '<span class="warn">Check failed</span>' : '<span>' + pct + '%</span>') + '</div>' +
        '<div class="kb-bar"><i style="width:' + pct + '%"></i></div></div>';
    }
    var who = j.assignee
      ? face(j.assigneeMc || j.assignee, null) + '<span>' + esc(j.assignee) + '</span>'
      : '<span class="kb-tag" style="--c:' + (SVC_COL[j.service] || '#7a8a82') + '">' + esc(LABEL[j.service] || j.service) + '</span>' +
        (j.priority ? '<span class="kb-tag" style="--c:#f2c94c">Priority</span>' : '');
    var when2 = j.status === 'queued' ? 'posted ' + ago(j.createdAt)
      : j.status === 'done' ? 'done ' + ago(j.completedAt) : 'taken ' + ago(j.claimedAt);
    return '<button type="button" class="kb-card' + (j.priority && j.status === 'queued' ? ' prio' : '') + (j.isMine ? ' mine' : '') +
      '" data-kb="' + j.id + '"><div class="kb-t"><span>' + esc(jobTitle(j)) + '</span><b>' + gold(pay) + '</b></div>' +
      '<div class="kb-m">#' + j.id + (j.customer ? ' · for ' + esc(j.customer) : '') + ' · ' + esc(when2) + '</div>' +
      prog + '<div class="kb-f">' + who + '</div></button>';
  }
  function column(title, color, list) {
    var sum = list.reduce(function (s, j) { return s + (j.workerPay || 0); }, 0);
    return '<div class="kb-col"><h3><i style="--c:' + color + '"></i>' + title + ' <span class="ct">' + list.length +
      '</span><span class="sum">' + gold(sum) + '</span></h3>' +
      (list.length ? list.map(card).join('') : '<p class="kb-empty">Nothing here.</p>') + '</div>';
  }
  function renderKanban() {
    var host = el('kanban'); if (!host || !window.data || !data.jobs) return;
    var list = data.jobs.filter(function (j) { return !dept || j.service === dept; });
    var open = list.filter(function (j) { return j.status === 'queued'; })
      .sort(function (a, b) { return ((b.priorityScore || {}).score || 0) - ((a.priorityScore || {}).score || 0) || a.id - b.id; });
    var doing = list.filter(function (j) { return j.status === 'active'; })
      .sort(function (a, b) { return (b.isMine ? 1 : 0) - (a.isMine ? 1 : 0) || a.id - b.id; });
    var done = list.filter(function (j) { return j.status === 'done' && !j.paidAt; });
    host.innerHTML = column('Open', '#4d8dff', open) + column('In progress', '#f2c94c', doing) + column('Done, not paid', '#1fa055', done);
  }
  window.renderKanban = renderKanban;
  document.addEventListener('click', function (e) {
    var c = e.target.closest && e.target.closest('[data-kb]');
    if (c) openJob(Number(c.dataset.kb));
  });

  /* --- numbers and charts --------------------------------------------------- */
  function renderKpis() {
    if (window.data && data.summary) {
      el('sOpen').textContent = data.summary.open;
      el('sOpenNote').textContent = data.summary.open ? gold(data.summary.openValue) + ' waiting to be claimed' : 'Nothing waiting';
    }
    if (!stats) return;
    var m = stats.month, now = new Date();
    el('kPaidL').textContent = 'Paid to workers, ' + MONTHS[now.getMonth()];
    el('kPaid').textContent = gold(m.paid);
    if (m.paidLast) {
      var ch = Math.round((m.paid - m.paidLast) / m.paidLast * 100);
      el('kPaidD').innerHTML = '<span class="' + (ch >= 0 ? 'up' : 'down') + '">' + (ch >= 0 ? '+' : '') + ch + '%</span> on ' +
        MONTHS[(now.getMonth() + 11) % 12];
    } else el('kPaidD').textContent = 'Nothing paid last month';
    el('kDoneL').textContent = 'Finished, ' + MONTHS[now.getMonth()];
    el('kDone').textContent = m.finished;
    el('kDoneD').textContent = m.avgDays != null ? 'avg ' + m.avgDays + ' days to finish' : '';
  }
  function renderRail() {
    var host = el('rail'); if (!host) return;
    if (!stats) { host.innerHTML = ''; return; }
    var max = Math.max.apply(null, stats.weeks.map(function (w) { return w.finished; }).concat([1]));
    var bars = '<div class="card"><h4>Jobs finished per week</h4><div class="rbars">' +
      stats.weeks.map(function (w) {
        return '<i style="height:' + Math.round(w.finished / max * 100) + '%" title="Week of ' + esc(short(w.start)) + ': ' + w.finished + '"></i>';
      }).join('') + '</div><div class="rax"><span>' + esc(short(stats.weeks[0].start)) + '</span><span>This week</span></div></div>';

    var total = stats.services.reduce(function (s, x) { return s + x.n; }, 0), donut;
    if (!total) donut = '<div class="card"><h4>Work by service, last 12 weeks</h4><p class="rnone">No finished jobs yet.</p></div>';
    else {
      var off = 0, arcs = '', lg = '';
      stats.services.forEach(function (x) {
        var pct = x.n / total * 100, c = SVC_COL[x.service] || '#a8a29e';
        arcs += '<circle cx="21" cy="21" r="15.9" fill="none" stroke="' + c + '" stroke-width="6" stroke-dasharray="' +
          pct.toFixed(2) + ' ' + (100 - pct).toFixed(2) + '" stroke-dashoffset="' + (-off).toFixed(2) + '" transform="rotate(-90 21 21)"/>';
        off += pct;
        lg += '<div><i style="--c:' + c + '"></i>' + esc(LABEL[x.service] || x.service) + '<b>' + Math.round(pct) + '%</b></div>';
      });
      donut = '<div class="card"><h4>Work by service, last 12 weeks</h4><div class="rdonut"><svg width="84" height="84" viewBox="0 0 42 42" aria-hidden="true">' +
        arcs + '</svg><div class="rlg">' + lg + '</div></div></div>';
    }
    var top = stats.topWorkers.length
      ? stats.topWorkers.map(function (w, i) {
          return '<div><span class="n">' + (i + 1) + '</span>' + face(w.mc || w.name, w.avatar) + '<span>' + esc(w.name) + '</span><b>' + gold(w.earned) + '</b></div>';
        }).join('')
      : '<p class="rnone">Nobody paid yet this month.</p>';
    host.innerHTML = bars + donut + '<div class="card rlead"><h4>Top workers, ' + MONTHS[new Date().getMonth()] + '</h4>' + top + '</div>';
  }
  async function loadStats() {
    try { stats = await api('/api/jobs/stats'); } catch (e) { stats = null; }
    renderKpis(); renderRail();
  }

  /* --- the drawer ----------------------------------------------------------- */
  function closeJob() {
    openId = null;
    var d = el('jd'), b = el('jdBack');
    if (d) d.remove(); if (b) b.remove();
    document.removeEventListener('keydown', escClose);
  }
  function escClose(e) { if (e.key === 'Escape') closeJob(); }

  function stepper(j) {
    var stage = j.stage, order = ['ordered', 'working', 'done'];
    var at = order.indexOf(stage);
    var cells = [
      ['Ordered ' + short(j.createdAt), at >= 0 ? 'd' : ''],
      [j.claimedAt ? 'Taken ' + short(j.claimedAt) : 'Taken', at >= 1 ? 'd' : ''],
      ['In progress', at === 1 ? 'c' : at > 1 ? 'd' : ''],
      [j.completedAt ? 'Done ' + short(j.completedAt) : 'Done', at === 2 ? 'd' : ''],
    ];
    return '<div class="jd-steps">' + cells.map(function (c) { return '<div class="' + c[1] + '">' + esc(c[0]) + '</div>'; }).join('') + '</div>';
  }

  function chatHtml(r) {
    var j = r.job;
    if (!r.canTalk) return '';
    var msgs = r.messages.length ? r.messages.map(function (m) {
      var mine = m.side === 'worker';
      return '<div class="msg' + (mine ? ' me' : '') + '">' + esc(m.body) + '<small>' + esc(mine ? (m.name || 'Worker') : (m.name || 'Customer')) + ' · ' + esc(ago(m.at)) + '</small></div>';
    }).join('') : '<p class="chat-none">No messages yet.</p>';
    var repName = j.rep && j.rep.name ? j.rep.name : 'the customer';
    return '<p class="jd-sec">Customer</p><div class="chat"><div class="chat-h">' + face(repName, j.rep && j.rep.avatar) +
      '<div><b>' + esc(repName) + '</b><small>Representative' + (j.town ? ' for ' + esc(j.town) : '') + '</small></div></div>' +
      '<div class="chat-m" id="chatM">' + msgs + '</div>' +
      (r.canReachRep && j.stage !== 'done'
        ? '<div class="chat-f"><textarea id="chatT" maxlength="1000" rows="1" placeholder="Message ' + esc(repName) + '"></textarea>' +
          '<button class="btn btn-primary btn-sm" type="button" id="chatS">Send</button></div><p class="chat-err" id="chatE" hidden></p>'
        : '') + '</div>';
  }

  /* EthioBank (2026-12-05): the customer can pay from their bank balance.
     A treasurer sends the bill from here; the Worker checks who may. */
  function bankHtml(j, bill) {
    if (!data.canManage || j.paidAt || j.stage === 'cancelled' || !j.rep) return '';
    var st = bill && bill.status;
    if (!st || st === 'void') return '<p class="jd-sec">EthioBank</p><div class="jd-acts"><button class="btn btn-outline btn-sm" data-jd="bill">Bill ' + esc(j.rep.name || 'the customer') + ' through EthioBank</button></div>';
    if (st === 'due') return '<p class="jd-sec">EthioBank</p><p class="jd-det">Bill for ' + gold(bill.amount) + ' sent. Waiting for them to pay. <button class="btn btn-outline btn-sm" data-jd="unbill">Withdraw bill</button></p>';
    if (st === 'paid') return '<p class="jd-sec">EthioBank</p><p class="jd-det">Paid ' + gold(bill.amount) + ' from EthioBank. When you release the pay, it goes into the worker\'s bank account, so don\'t pay them in game. Cancelling refunds the customer automatically.</p>';
    return '';
  }

  function actionsHtml(j, raw) {
    var a = '';
    if (j.stage === 'ordered') a += '<button class="btn btn-primary btn-sm" data-jd="claim">Claim</button>';
    if (j.isMine && j.status === 'active') a += '<button class="btn btn-primary btn-sm" data-jd="complete">Mark done</button><button class="btn btn-outline btn-sm" data-jd="release">Give back</button>';
    if (data.canManage && j.status === 'done' && !j.paidAt) a += '<button class="btn btn-primary btn-sm" data-jd="paid">Release ' + gold(j.pay) + '</button>';
    if (data.canManage) a += '<button class="btn btn-outline btn-sm" data-jd="list">Edit in list</button>';
    return a ? '<div class="jd-acts">' + a + '</div><p class="chat-err" id="jdE" hidden></p>' : '';
  }

  async function openJob(id) {
    closeJob();
    openId = id;
    var back = document.createElement('div'); back.className = 'jd-back'; back.id = 'jdBack';
    back.addEventListener('click', closeJob);
    var d = document.createElement('aside'); d.className = 'jd'; d.id = 'jd';
    d.setAttribute('role', 'dialog'); d.setAttribute('aria-modal', 'true'); d.setAttribute('aria-label', 'Job #' + id);
    d.innerHTML = '<div class="jd-h"><div><small>#' + id + '</small><h2>Loading…</h2></div><button class="jd-x" type="button" aria-label="Close">×</button></div><div class="jd-b"></div>';
    document.body.appendChild(back); document.body.appendChild(d);
    d.querySelector('.jd-x').addEventListener('click', closeJob);
    document.addEventListener('keydown', escClose);
    await fillJob(id);
  }

  async function fillJob(id) {
    var d = el('jd'); if (!d || openId !== id) return;
    var r;
    try { r = await api('/api/services/job?id=' + id); }
    catch (e) { d.querySelector('.jd-b').innerHTML = '<p class="kb-empty">Something went wrong.</p>'; return; }
    if (openId !== id) return;
    var j = r.job, listJob = (data.jobs || []).filter(function (x) { return x.id === id; })[0] || {};
    var p = j.progress;
    var head = '<div><small>#' + j.id + ' · ' + esc(LABEL[j.service] || j.service) + (j.priority ? ' · Priority' : '') + '</small><h2>' +
      esc(jobTitle(listJob.id ? listJob : { title: j.title, service: j.service, quantity: j.quantity })) + '</h2></div><button class="jd-x" type="button" aria-label="Close">×</button>';
    var body = stepper(j);
    if (p) {
      var pct = Math.min(100, Math.round(p.count / (p.target || 1) * 100));
      body += '<div class="kb-prog"><div class="kb-r"><span><b>' + p.count + '</b> of ' + p.target + ' joined' + (p.town ? ' ' + esc(p.town) : '') + '</span>' +
        (p.checkFailed ? '<span class="warn">Last check failed</span>' : '<span>' + pct + '%</span>') + '</div>' +
        '<div class="kb-bar" style="height:8px"><i style="width:' + pct + '%"></i></div></div>';
    }
    body += '<div class="jd-facts"><div>Pay<b>' + gold(j.pay) + '</b></div><div>Customer<b>' + esc(j.customer || '—') + '</b></div>' +
      '<div>Worker<b>' + (j.worker ? face(j.worker.name, j.worker.avatar) + esc(j.worker.name) : 'Nobody yet') + '</b></div></div>';
    body += actionsHtml(j);
    body += bankHtml(j, r.bankBill);
    if (j.details) body += '<p class="jd-sec">Details</p><p class="jd-det">' + esc(j.details) + '</p>';
    body += chatHtml(r);
    if (p && (p.names.length || (j.left || []).length)) {
      body += '<p class="jd-sec">Latest joins</p><div class="jd-list">' +
        p.names.slice(0, 8).map(function (n) { return '<div>' + face(n) + esc(n) + '<span class="ok">Joined</span></div>'; }).join('') +
        (j.left || []).slice(-5).map(function (n) { return '<div>' + face(n) + esc(n) + '<span class="no">Left</span></div>'; }).join('') + '</div>';
    }
    d.querySelector('.jd-h').innerHTML = head;
    d.querySelector('.jd-x').addEventListener('click', closeJob);
    d.querySelector('.jd-b').innerHTML = body;
    var m = el('chatM'); if (m) m.scrollTop = m.scrollHeight;
    wireDrawer(j);
  }

  function wireDrawer(j) {
    var d = el('jd');
    d.querySelectorAll('[data-jd]').forEach(function (b) {
      b.addEventListener('click', async function () {
        var act = b.dataset.jd, err = el('jdE');
        if (act === 'list') {
          closeJob();
          var t = document.querySelector('[data-scope="live"]'); if (t) t.click();
          var q = el('qFilter'); if (q) { q.value = '#' + j.id; q.dispatchEvent(new Event('input')); }
          return;
        }
        b.disabled = true;
        try {
          if (act === 'claim') await post('/api/jobs/claim', { id: j.id });
          else if (act === 'bill') await post('/api/bank/staff/bill', { orderId: j.id });
          else if (act === 'unbill') await post('/api/bank/staff/unbill', { orderId: j.id });
          else await post('/api/jobs/update', { id: j.id, action: act });
          await load(); await fillJob(j.id);
        } catch (e) {
          b.disabled = false;
          if (err) { err.textContent = e.message || 'Something went wrong'; err.hidden = false; }
        }
      });
    });
    var send = el('chatS'), t = el('chatT');
    if (send && t) {
      var go = async function () {
        var body = t.value.trim(); if (!body) return;
        send.disabled = true;
        try {
          await post('/api/services/message', { orderId: j.id, body: body });
          t.value = ''; await fillJob(j.id);
          var t2 = el('chatT'); if (t2) t2.focus();
        } catch (e) {
          send.disabled = false;
          var er = el('chatE'); if (er) { er.textContent = e.message || 'Something went wrong'; er.hidden = false; }
        }
      };
      send.addEventListener('click', go);
      t.addEventListener('keydown', function (e) { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); go(); } });
    }
  }

  /* --- hook into the page's load ------------------------------------------- */
  var realLoad = window.load;
  window.load = async function () {
    var r = await realLoad.apply(this, arguments);
    renderKpis(); renderKanban();
    if (view === 'board') setView('board');
    return r;
  };
  /* The page's first load() already ran before this file; draw now and fetch the charts. */
  /* The page's own renderTabs presses "List"; on the board nothing in that row but Board is pressed. */
  var realTabs = window.renderTabs;
  window.renderTabs = function () {
    var r = realTabs.apply(this, arguments);
    if (view === 'board') document.querySelectorAll('[data-scope]').forEach(function (b) { b.setAttribute('aria-pressed', 'false'); });
    return r;
  };
  /* Wait for the first load() to finish (it sets the footer stamp last), then draw on top of it. */
  function start() {
    var st = el('stamp'), done = st && st.textContent.replace(/\u00a0/g, '').trim();
    if (window.data && data.jobs && done) { renderKpis(); renderKanban(); if (view === 'board') setView('board'); }
    else setTimeout(start, 150);
  }
  setView('board');
  start();
  loadStats();
})();
