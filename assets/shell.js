/* ===========================================================================
   Ethiopia · site shell (v1)
   Builds the left navigation (a tab bar on phones), loads who is signed in
   once for the whole page, and draws plain SVG charts. No third-party code.

   Showing or hiding a link here is a convenience, never a lock: every page
   and every Worker route checks the session's roles on the server.

   Pages use it like this:
     <div class="app"><nav class="nav" id="nav"></nav><main class="main">…</main></div>
     <script src="assets/shell.js"></script>
     ETH.ready.then(me => …)           // me = /api/me, or { signedIn:false }
     ETH.line(el, { labels, series:[{ name, color, values }] })
     ETH.donut(el, [{ name, value, color }])
     ETH.bars(el, [{ name, value, color }])
   =========================================================================== */
(function () {
  'use strict';
  var PROXY = 'https://earthmc-ethiopia-proxy.ethiopianempire2.workers.dev';
  var root = document.documentElement;

  /* --- the modern flag and its emblem, drawn here so every page has them --- */
  var STAR = 'M10 3.1L14.06 15.58L3.44 7.87L16.56 7.87L5.94 15.58Z';
  var RAYS = 'M12.47 6.6L14.47 3.85M13.99 11.3L17.23 12.35M10 14.2L10 17.6M6.01 11.3L2.77 12.35M7.53 6.6L5.53 3.85';
  var EMBLEM = "<circle cx='10' cy='10' r='9.6' fill='%230f47af'/><path d='" + STAR + "' fill='none' stroke='%23fcdd09' stroke-width='.85'/><path d='" + RAYS + "' stroke='%23fcdd09' stroke-width='.6' stroke-linecap='round'/>";
  function svgUrl(body, vb) { return 'url("data:image/svg+xml,' + "%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='" + vb + "'%3E" + body.replace(/</g, '%3C').replace(/>/g, '%3E') + '%3C/svg%3E")'; }
  root.style.setProperty('--flag-img', svgUrl("<rect width='60' height='10' fill='%23078930'/><rect y='10' width='60' height='10' fill='%23fcdd09'/><rect y='20' width='60' height='10' fill='%23da121a'/><g transform='translate(20.5 5.5) scale(.95)'>" + EMBLEM + '</g>', '0 0 60 30'));
  root.style.setProperty('--emblem-img', svgUrl(EMBLEM, '0 0 20 20'));

  /* --- icons: 24px outline glyphs, used as masks so they take text colour --- */
  function ic(d) { return svgUrl("<path d='" + d + "' fill='none' stroke='black' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'/>", '0 0 24 24'); }
  var ICONS = {
    home: ic('M3 11l9-7 9 7v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z'),
    map: ic('M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14'),
    gov: ic('M3 21h18M4 10h16M12 3l8 5H4zM6 10v8M10 10v8M14 10v8M18 10v8'),
    vote: ic('M4 13h16v7H4zM8 13l1-8h6l1 8M10 9l1.5 1.5L14 8'),
    money: ic('M12 3v18M17 7.5c0-1.9-2.2-3-5-3s-5 1.1-5 3 2.2 2.7 5 3.5 5 1.6 5 3.5-2.2 3-5 3-5-1.1-5-3'),
    growth: ic('M3 17l6-6 4 4 8-8M15 7h6v6'),
    jobs: ic('M4 8h16v11H4zM9 8V5h6v3M4 13h16'),
    shop: ic('M4 9l1-5h14l1 5M4 9h16v11H4zM9 20v-6h6v6'),
    user: ic('M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21c0-4 3.6-6 8-6s8 2 8 6'),
    admin: ic('M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z'),
  };
  Object.keys(ICONS).forEach(function (k) { root.style.setProperty('--ic-' + k, ICONS[k]); });

  /* --- who may see which link (the Worker decides what they can open) --- */
  var PAGES = [
    { href: 'index.html', key: 'home', en: 'Home', am: 'መነሻ', min: 'public' },
    { href: 'map.html', key: 'map', en: 'Map', am: 'ካርታ', min: 'public' },
    { href: 'government.html', key: 'gov', en: 'Government', am: 'መንግሥት', min: 'public' },
    { href: 'elections.html', key: 'vote', en: 'Elections', am: 'ምርጫ', min: 'citizen' },
    { href: 'treasury.html', key: 'money', en: 'Treasury', am: 'ግምጃ ቤት', min: 'citizen' },
    { href: 'growth.html', key: 'growth', en: 'Growth', am: 'እድገት', min: 'citizen' },
    { href: 'jobs.html', key: 'jobs', en: 'Jobs', am: 'ሥራዎች', min: 'citizen' },
    { href: 'shop.html', key: 'shop', en: 'Shop', am: 'ሱቅ', min: 'citizen' },
    { href: 'account.html', key: 'user', en: 'Accounts', am: 'መዝገቦች', min: 'citizen' },
    { href: 'admin.html', key: 'admin', en: 'Admin', am: 'አስተዳደር', min: 'manager' },
  ];
  var TABBAR = ['home', 'map', 'gov', 'money', 'user'];
  /* Departments in the order the government lists them. Which ones a person
     sees comes from /api/me (me.departments), worked out by the Worker from
     their Discord roles; nothing here grants anything. */
  var DEPTS = {
    home:           { en: 'Home Affairs', am: 'የአገር ውስጥ ጉዳይ', short: 'HA', color: '#1fa055' },
    internal:       { en: 'Internal Affairs', am: 'የውስጥ ጉዳዮች', short: 'IA', color: '#3b7be0' },
    infrastructure: { en: 'Infrastructure', am: 'መሠረተ ልማት', short: 'IN', color: '#ff8a3d' },
    treasury:       { en: 'Treasury', am: 'ግምጃ ቤት', short: 'TR', color: '#fcdd09' },
    state:          { en: 'State', am: 'የውጭ ጉዳይ', short: 'ST', color: '#9b7bff' },
    defense:        { en: 'Defense', am: 'መከላከያ', short: 'DF', color: '#e5484d' },
    electoral:      { en: 'Electoral Office', am: 'የምርጫ ጽ/ቤት', short: 'EL', color: '#2bc0c0' },
    house:          { en: 'House', am: 'ምክር ቤት', short: 'HO', color: '#d0d0d0' },
  };
  var TIERS = ['public', 'unverified', 'perk', 'citizen', 'treasurer', 'manager'];
  function atLeast(tier, min) { return TIERS.indexOf(tier || 'public') >= TIERS.indexOf(min); }

  /* --- language: shared with the old pages' setting --- */
  function lang() { try { return localStorage.getItem('ethiopia-lang') === 'am' ? 'am' : 'en'; } catch (e) { return 'en'; } }
  function applyLang(l) {
    root.setAttribute('data-lang', l); root.setAttribute('lang', l === 'am' ? 'am' : 'en');
    document.querySelectorAll('[data-en]').forEach(function (el) { var t = el.getAttribute('data-' + l); if (t) el.textContent = t; });
    document.querySelectorAll('[data-set-lang]').forEach(function (b) { b.setAttribute('aria-pressed', String(b.getAttribute('data-set-lang') === l)); });
    try { localStorage.setItem('ethiopia-lang', l); } catch (e) { /* private mode */ }
  }

  function el(tag, attrs, kids) {
    var n = document.createElement(tag);
    Object.keys(attrs || {}).forEach(function (k) { if (k === 'text') n.textContent = attrs[k]; else n.setAttribute(k, attrs[k]); });
    (kids || []).forEach(function (c) { if (c) n.appendChild(c); });
    return n;
  }
  function here() { var p = location.pathname.split('/').pop() || 'index.html'; return p; }

  function buildNav(me) {
    var nav = document.getElementById('nav'); if (!nav) return;
    nav.textContent = '';
    var tier = me && me.signedIn ? me.tier : 'public';
    var box1 = el('div', { class: 'nav-box' });
    var brand = el('a', { class: 'brand', href: 'index.html' }, [el('span', { class: 'flag', 'aria-hidden': 'true' }), el('b', { text: 'Ethiopia' }), el('span', { text: 'EarthMC' })]);
    box1.appendChild(brand);
    var tabbar = el('div', { class: 'tabbar' });
    PAGES.forEach(function (p) {
      if (!atLeast(tier, p.min)) return;
      var a = el('a', { class: 'item', href: p.href, style: '--ic:var(--ic-' + p.key + ')' }, [el('i', { 'aria-hidden': 'true' }), el('span', { 'data-en': p.en, 'data-am': p.am, text: p.en })]);
      if (here() === p.href || (here() === '' && p.href === 'index.html')) a.setAttribute('aria-current', 'page');
      box1.appendChild(a);
      if (TABBAR.indexOf(p.key) >= 0) {
        var t = a.cloneNode(true); t.className = ''; tabbar.appendChild(t);
      }
    });
    nav.appendChild(box1);

    var box2 = el('div', { class: 'nav-box grow' });
    var mine = (me && Array.isArray(me.departments)) ? me.departments : [];
    /* Departments are a citizen matter: visitors and visa holders see nothing about them. */
    var deptsShown = mine.length || atLeast(tier, 'citizen');
    if (deptsShown) box2.appendChild(el('div', { class: 'nav-label' }, [el('span', { 'data-en': 'Your departments', 'data-am': 'የእርስዎ መሥሪያ ቤቶች', text: 'Your departments' })]));
    if (!mine.length && deptsShown) {
      box2.appendChild(el('p', { class: 'nav-empty', 'data-en': me && me.signedIn ? 'You are not in a department.' : 'Sign in to see your departments.', 'data-am': me && me.signedIn ? 'በመሥሪያ ቤት ውስጥ የሉም።' : 'መሥሪያ ቤቶችዎን ለማየት ይግቡ።', text: '' }));
    }
    mine.forEach(function (d) {
      var info = DEPTS[d.key]; if (!info) return;
      var href = 'department.html?d=' + encodeURIComponent(d.key);
      var a = el('a', { class: 'nav-dept', href: href, style: '--c:' + info.color }, [
        el('span', { class: 'sq', 'aria-hidden': 'true', text: info.short }),
        el('span', {}, [el('b', { 'data-en': info.en, 'data-am': info.am, text: info.en }), el('small', { text: d.access === 'edit' ? 'Can make changes' : 'View only' })]),
      ]);
      if (location.search.indexOf('d=' + d.key) >= 0) a.setAttribute('aria-current', 'page');
      box2.appendChild(a);
    });
    var foot = el('div', { class: 'nav-foot' });
    var lg = el('div', { class: 'lang', role: 'group', 'aria-label': 'Language' }, [el('button', { type: 'button', 'data-set-lang': 'en', text: 'English' }), el('button', { type: 'button', 'data-set-lang': 'am', text: 'አማርኛ' })]);
    lg.addEventListener('click', function (e) { var b = e.target.closest('[data-set-lang]'); if (b) applyLang(b.getAttribute('data-set-lang')); });
    foot.appendChild(lg);
    /* Preview only: switch between look A and look B. */
    var cur = root.getAttribute('data-look') || 'a';
    var lk = el('div', { class: 'lang look', role: 'group', 'aria-label': 'Preview look' }, [el('button', { type: 'button', 'data-look-set': 'a', text: 'Look A', 'aria-pressed': String(cur === 'a') }), el('button', { type: 'button', 'data-look-set': 'b', text: 'Look B', 'aria-pressed': String(cur === 'b') })]);
    lk.addEventListener('click', function (e) { var b = e.target.closest('[data-look-set]'); if (!b) return; var v = b.getAttribute('data-look-set'); root.setAttribute('data-look', v); try { localStorage.setItem('ethiopia-look', v); } catch (x) {} lk.querySelectorAll('button').forEach(function (x) { x.setAttribute('aria-pressed', String(x === b)); }); });
    foot.appendChild(lk);
    if (false && canTest(me)) {
      var tb = el('button', { type: 'button', class: 'test-open', text: me.testMode ? 'Change test roles' : 'Test as another role' });
      tb.addEventListener('click', openTestDialog);
      foot.appendChild(tb);
    }
    box2.appendChild(foot);
    nav.appendChild(box2);
    nav.appendChild(tabbar);
  }

  /* --- the signed-in person, top right --- */
  function buildMe(me) {
    var slot = document.getElementById('meSlot'); if (!slot) return;
    slot.textContent = '';
    if (me && me.signedIn) {
      var out = el('button', { class: 'btn btn-outline btn-sm', type: 'button', 'data-en': 'Sign out', 'data-am': 'ውጣ', text: 'Sign out' });
      out.addEventListener('click', async function () {
        try { await fetch(PROXY + '/api/auth/logout', { method: 'POST', credentials: 'include' }); } catch (e) { /* offline */ }
        location.reload();
      });
      var img = el('img', { class: 'avatar', alt: '' });
      if (me.avatarUrl && /^https:\/\/cdn\.discordapp\.com\//.test(me.avatarUrl)) img.src = me.avatarUrl;
      else img.hidden = true;
      /* Phones have no side menu, so departments get a button up here. */
      if (Array.isArray(me.departments) && me.departments.length) {
        slot.appendChild(el('a', { class: 'btn btn-outline btn-sm only-phone', href: 'department.html', 'data-en': 'Departments', 'data-am': 'መሥሪያ ቤቶች', text: 'Departments' }));
      }
      if (canTest(me)) {
        var tp = el('button', { type: 'button', class: 'btn btn-outline btn-sm only-phone', text: 'Test' });
        tp.addEventListener('click', openTestDialog); slot.appendChild(tp);
      }
      slot.appendChild(el('span', { class: 'small muted hide-phone', text: me.discordName || '' }));
      slot.appendChild(img);
      slot.appendChild(out);
    } else {
      slot.appendChild(el('a', { class: 'btn btn-light btn-sm', href: PROXY + '/api/auth/login?redirect=' + encodeURIComponent('/' + here()), 'data-en': 'Sign in with Discord', 'data-am': 'በዲስኮርድ ግባ', text: 'Sign in with Discord' }));
    }
  }

  /* --- test mode ------------------------------------------------------------
     Managers can view the site as other roles. The Worker does the real work:
     it answers every request as the chosen roles and saves nothing. This is
     only the switch and the reminder bar. */
  function canTest(me) { return !!(me && (me.testMode || (me.signedIn && me.tier === 'manager'))); }

  function testBar(me) {
    if (!me || !me.testMode) return;
    var t = me.testMode;
    var who = t.mode === 'signedOut' ? 'a signed-out visitor' : t.mode === 'visa' ? 'a visa holder' : (t.roles && t.roles.length ? t.roles.join(', ') : 'someone with no roles');
    var ends = t.expiresAt ? new Date(t.expiresAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }) : '';
    var bar = el('div', { class: 'testbar', role: 'status' }, [
      el('b', { text: 'Test mode' }),
      el('span', { class: 'tb-who', text: 'Viewing as ' + who + '.' }),
      el('span', { class: 'tb-note', text: 'Nothing is saved' + (ends ? ' · ends ' + ends : '') }),
    ]);
    var ch = el('button', { type: 'button', text: 'Change' }); ch.addEventListener('click', openTestDialog);
    var ex = el('button', { type: 'button', class: 'exit', text: 'Exit' }); ex.title = 'Exit test mode';
    ex.addEventListener('click', async function () { ex.disabled = true; await testPost({ off: true }); location.reload(); });
    bar.appendChild(el('span', { class: 'tb-btns' }, [ch, ex]));
    document.body.appendChild(bar);
    document.body.classList.add('has-testbar');
  }

  async function testPost(body) {
    var r = await fetch(PROXY + '/api/preview', { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
    var j = null; try { j = await r.json(); } catch (e) {}
    if (!r.ok || !j || !j.ok) throw new Error((j && (j.detail || j.error)) || ('HTTP ' + r.status));
    return j;
  }

  async function openTestDialog() {
    var old = document.getElementById('testDialog'); if (old) old.remove();
    var d = el('dialog', { id: 'testDialog', class: 'test-dialog', 'aria-labelledby': 'testTitle' });
    var form = el('form', { method: 'dialog' });
    form.appendChild(el('h2', { id: 'testTitle', text: 'Test mode' }));
    form.appendChild(el('p', { class: 'muted', text: 'Use the site as someone else. Votes, payments and edits go nowhere. Ends after two hours.' }));
    var modes = el('div', { class: 'test-modes', role: 'radiogroup' });
    [['roles', 'Chosen roles'], ['signedOut', 'Signed-out visitor'], ['visa', 'Visa holder']].forEach(function (m, i) {
      var id = 'tm-' + m[0];
      var r = el('input', { type: 'radio', name: 'tmode', id: id, value: m[0] }); if (!i) r.checked = true;
      modes.appendChild(el('label', { for: id }, [r, el('span', { text: m[1] })]));
    });
    form.appendChild(modes);
    var list = el('div', { class: 'test-roles' }, [el('p', { class: 'muted', text: 'Loading roles…' })]);
    form.appendChild(list);
    var msg = el('p', { class: 'small test-msg' });
    var go = el('button', { type: 'submit', class: 'btn btn-primary btn-sm', value: 'go', text: 'Start testing' });
    var cancel = el('button', { type: 'button', class: 'btn btn-outline btn-sm', text: 'Cancel' });
    cancel.addEventListener('click', function () { d.close(); });
    form.appendChild(msg);
    form.appendChild(el('div', { class: 'test-actions' }, [cancel, go]));
    d.appendChild(form); document.body.appendChild(d);
    d.showModal();
    modes.addEventListener('change', function () { list.hidden = form.tmode.value !== 'roles'; });

    try {
      var r = await fetch(PROXY + '/api/preview', { credentials: 'include' });
      var j = await r.json();
      if (!r.ok || !j.ok) throw new Error(j.detail || 'Not available');
      list.textContent = '';
      var chosen = (j.current && j.current.roles) || [];
      function group(title, roles) {
        if (!roles.length) return;
        list.appendChild(el('h3', { text: title }));
        var g = el('div', { class: 'test-grid' });
        roles.forEach(function (ro) {
          var cb = el('input', { type: 'checkbox', value: ro.id }); if (chosen.indexOf(ro.id) >= 0) cb.checked = true;
          var dot = el('i'); if (ro.color && /^#[0-9a-f]{6}$/i.test(ro.color)) dot.style.background = ro.color;
          g.appendChild(el('label', {}, [cb, dot, el('span', { text: ro.name })]));
        });
        list.appendChild(g);
      }
      group('Roles the site uses', j.roles.filter(function (x) { return x.usedBySite; }));
      group('Other server roles', j.roles.filter(function (x) { return !x.usedBySite; }));
      if (j.current && j.current.mode !== 'roles') { var m = form.querySelector('#tm-' + j.current.mode); if (m) { m.checked = true; list.hidden = true; } }
    } catch (e) { list.textContent = ''; list.appendChild(el('p', { class: 'muted', text: 'Roles could not be loaded: ' + e.message })); }

    form.addEventListener('submit', async function (ev) {
      ev.preventDefault(); go.disabled = true; msg.textContent = '';
      var mode = form.tmode.value;
      var roles = [].map.call(list.querySelectorAll('input:checked'), function (c) { return c.value; });
      try { await testPost({ mode: mode, roles: roles }); location.reload(); }
      catch (e) { msg.textContent = e.message; go.disabled = false; }
    });
  }


  /* --- admin bar -----------------------------------------------------------
     Managers get the admin tools as a second row of the top bar: one button
     per group, each opening the tools in it. It only links to pages; every
     page and route still checks the person's tier in the Worker. */
  var ADMIN = [
    { key: 'people', en: 'People', items: [
      ['people.html', 'People', 'Everyone in the nation'],
      ['account.html?view=citizens', 'Citizen register', 'Look someone up'],
      ['membership.html', 'Membership', 'Roles vs. who is in game'],
      ['government.html', 'Government', 'Offices, regions, seats'],
      ['elections.html', 'Elections', 'Run elections'] ] },
    { key: 'money', en: 'Money', items: [
      ['treasury.html', 'Treasury', 'Ledger and balance'],
      ['funding.html', 'Funding', 'Town grants'],
      ['donations.html', 'Donations', 'Who gave what'],
      ['jobs.html', 'Job board', 'EMC Services work and pay'],
      ['economy.html', 'Economy', 'Profit by service'],
      ['shop.html', 'Shop', 'Stock and sales'] ] },
    { key: 'land', en: 'Land', items: [
      ['map.html', 'Map', 'Regions and borders'],
      ['war.html', 'War Department', 'Other nations'] ] },
    { key: 'records', en: 'Records', items: [
      ['stats.html', 'Statistics', 'Regions and site use'],
      ['growth.html', 'Growth', 'Citizens over time'],
      ['history.html', 'The record', 'Past months and terms'] ] },
    { key: 'site', en: 'Site', items: [
      ['changes.html', 'Change history', 'See and undo changes'],
      ['admin.html#jobs', 'Scheduled jobs', 'Run updates now'],
      ['admin.html#wording', 'Page wording', 'Edit page text'] ] },
  ];
  function pageOf(href) { return href.split(/[?#]/)[0]; }
  function adminBar(me) {
    if (!(me && me.signedIn && me.tier === 'manager')) return;
    var top = document.querySelector('.top'); if (!top || top.querySelector('.adminbar')) return;
    var bar = el('nav', { class: 'adminbar', 'aria-label': 'Admin tools' });
    bar.appendChild(el('a', { class: 'ab-home', href: 'admin.html', text: 'Admin' }));
    var open = null;
    function close() { if (open) { open.btn.setAttribute('aria-expanded', 'false'); open.panel.hidden = true; open = null; } }
    ADMIN.forEach(function (g) {
      var wrap = el('div', { class: 'ab-group' });
      var here_ = g.items.some(function (it) { return pageOf(it[0]) === here() && (here() !== 'admin.html' || location.hash === '#' + it[0].split('#')[1]); });
      var btn = el('button', { type: 'button', class: 'ab-btn', 'aria-expanded': 'false', text: g.en });
      if (here_) btn.setAttribute('data-here', '');
      var panel = el('div', { class: 'ab-panel', hidden: '' });
      g.items.forEach(function (it) {
        var a = el('a', { href: it[0] }, [el('b', { text: it[1] }), el('span', { text: it[2] })]);
        if (pageOf(it[0]) === here() && it[0].indexOf('#') < 0) a.setAttribute('aria-current', 'page');
        panel.appendChild(a);
      });
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        var was = open && open.btn === btn; close();
        if (!was) { btn.setAttribute('aria-expanded', 'true'); panel.hidden = false; open = { btn: btn, panel: panel }; }
      });
      wrap.appendChild(btn); wrap.appendChild(panel); bar.appendChild(wrap);
    });
    document.addEventListener('click', function (e) { if (open && !open.panel.contains(e.target)) close(); });
    document.addEventListener('keydown', function (e) { if (e.key === 'Escape') close(); });
    var tm = el('button', { type: 'button', class: 'ab-test', text: 'Test mode' });
    tm.title = 'See and use the site as another role. Nothing is saved.';
    tm.addEventListener('click', openTestDialog);
    bar.appendChild(tm);
    top.appendChild(bar);
    top.classList.add('has-adminbar');
  }

  /* Some older pages load this file in <head>, before the shell exists. */
  var domReady = document.readyState === 'loading'
    ? new Promise(function (res) { document.addEventListener('DOMContentLoaded', res, { once: true }); })
    : Promise.resolve();

  var ready = (async function () {
    var me = { signedIn: false };
    try {
      var r = await fetch(PROXY + '/api/me', { credentials: 'include' });
      if (r.ok) me = await r.json();
    } catch (e) { /* signed out or offline */ }
    await domReady;
    buildNav(me); buildMe(me); adminBar(me); testBar(me); applyLang(lang());
    return me;
  })();

  domReady.then(function () {
    var main = document.querySelector('.main');
    if (main) main.addEventListener('scroll', function () { main.classList.toggle('scrolled', main.scrollTop > 40); }, { passive: true });
  });

  /* =========================================================================
     Charts: plain SVG, sized by viewBox so they scale with their box.
     ========================================================================= */
  var NS = 'http://www.w3.org/2000/svg';
  function s(tag, attrs) { var n = document.createElementNS(NS, tag); Object.keys(attrs).forEach(function (k) { n.setAttribute(k, attrs[k]); }); return n; }
  function fmt(n) { return (Number(n) || 0).toLocaleString('en-US'); }
  function nice(max) { if (max <= 0) return 1; var p = Math.pow(10, Math.floor(Math.log10(max))); var m = max / p; return (m <= 1 ? 1 : m <= 2 ? 2 : m <= 5 ? 5 : 10) * p; }

  function line(host, opt) {
    host.textContent = ''; host.classList.add('chart');
    var W = 640, H = opt.height || 220, L = 44, R = 8, T = 10, B = 26;
    var labels = opt.labels || [], series = opt.series || [];
    var all = []; series.forEach(function (x) { all = all.concat(x.values.filter(function (v) { return v != null; })); });
    var lo = opt.zero ? 0 : Math.min.apply(null, all), hi = Math.max.apply(null, all);
    if (!isFinite(lo) || !isFinite(hi)) { host.appendChild(el('p', { class: 'muted small', text: 'No data yet.' })); return; }
    var pad = (hi - lo) * 0.1 || 1; lo = Math.max(opt.zero ? 0 : lo - pad, 0); hi = hi + pad;
    var step = nice((hi - lo) / 4); lo = Math.floor(lo / step) * step; hi = Math.ceil(hi / step) * step;
    var n = labels.length, x = function (i) { return L + (n <= 1 ? 0 : i * (W - L - R) / (n - 1)); }, y = function (v) { return T + (H - T - B) * (1 - (v - lo) / (hi - lo)); };
    var svg = s('svg', { viewBox: '0 0 ' + W + ' ' + H, role: 'img', 'aria-label': opt.title || 'Chart' });
    for (var g = lo; g <= hi + 1e-9; g += step) {
      svg.appendChild(s('line', { class: 'gl', x1: L, x2: W - R, y1: y(g), y2: y(g) }));
      var t = s('text', { class: 'ax', x: L - 8, y: y(g) + 4, 'text-anchor': 'end' }); t.textContent = g >= 10000 ? Math.round(g / 1000) + 'k' : fmt(g); svg.appendChild(t);
    }
    var every = Math.max(1, Math.ceil(n / 6));
    labels.forEach(function (lb, i) { if (i % every && i !== n - 1) return; if (i !== n - 1 && n - 1 - i < every) return; var t = s('text', { class: 'ax', x: x(i), y: H - 6, 'text-anchor': i === 0 ? 'start' : i === n - 1 ? 'end' : 'middle' }); t.textContent = lb; svg.appendChild(t); });
    series.forEach(function (sr) {
      var d = '', a = '';
      sr.values.forEach(function (v, i) { if (v == null) return; d += (d ? 'L' : 'M') + x(i).toFixed(1) + ' ' + y(v).toFixed(1); });
      if (series.length === 1 && d) {
        a = d + 'L' + x(n - 1) + ' ' + y(lo) + 'L' + x(0) + ' ' + y(lo) + 'Z';
        var gid = 'g' + Math.random().toString(36).slice(2);
        var defs = s('defs', {}), lg = s('linearGradient', { id: gid, x1: 0, y1: 0, x2: 0, y2: 1 });
        lg.appendChild(s('stop', { offset: '0', 'stop-color': sr.color, 'stop-opacity': '.35' })); lg.appendChild(s('stop', { offset: '1', 'stop-color': sr.color, 'stop-opacity': '0' }));
        defs.appendChild(lg); svg.appendChild(defs); svg.appendChild(s('path', { d: a, fill: 'url(#' + gid + ')' }));
      }
      svg.appendChild(s('path', { d: d, fill: 'none', stroke: sr.color, 'stroke-width': 2.2, 'stroke-linejoin': 'round', 'stroke-linecap': 'round' }));
    });
    var guide = s('line', { x1: 0, x2: 0, y1: T, y2: H - B, stroke: '#555', 'stroke-dasharray': '3 3', visibility: 'hidden' }); svg.appendChild(guide);
    var dots = series.map(function (sr) { var c = s('circle', { r: 4, fill: sr.color, stroke: '#121212', 'stroke-width': 2, visibility: 'hidden' }); svg.appendChild(c); return c; });
    host.appendChild(svg);
    var tip = el('div', { class: 'tip', hidden: '' }); host.appendChild(tip);
    function move(ev) {
      var r = svg.getBoundingClientRect(), px = (ev.clientX - r.left) / r.width * W;
      var i = Math.round((px - L) / ((W - L - R) / Math.max(n - 1, 1))); i = Math.max(0, Math.min(n - 1, i));
      guide.setAttribute('x1', x(i)); guide.setAttribute('x2', x(i)); guide.setAttribute('visibility', 'visible');
      var parts = [labels[i]];
      series.forEach(function (sr, k) { var v = sr.values[i]; if (v == null) { dots[k].setAttribute('visibility', 'hidden'); return; } dots[k].setAttribute('cx', x(i)); dots[k].setAttribute('cy', y(v)); dots[k].setAttribute('visibility', 'visible'); parts.push(sr.name + ': ' + fmt(v) + (opt.unit || '')); });
      tip.textContent = parts.join('  ·  '); tip.hidden = false;
      tip.style.left = (x(i) / W * r.width) + 'px'; tip.style.top = (y(series[0].values[i] || lo) / H * r.height) + 'px';
    }
    svg.addEventListener('pointermove', move);
    svg.addEventListener('pointerleave', function () { tip.hidden = true; guide.setAttribute('visibility', 'hidden'); dots.forEach(function (d) { d.setAttribute('visibility', 'hidden'); }); });
  }

  function donut(host, parts, opt) {
    host.textContent = ''; host.classList.add('chart'); opt = opt || {};
    var total = parts.reduce(function (a, p) { return a + (p.value || 0); }, 0);
    var svg = s('svg', { viewBox: '0 0 120 120', role: 'img', 'aria-label': opt.title || 'Share', style: 'max-width:' + (opt.size || 200) + 'px' });
    var r = 46, c = 2 * Math.PI * r, off = 0;
    svg.appendChild(s('circle', { cx: 60, cy: 60, r: r, fill: 'none', stroke: '#262626', 'stroke-width': 16 }));
    parts.forEach(function (p) {
      if (!total || !p.value) return;
      var len = c * p.value / total;
      var arc = s('circle', { cx: 60, cy: 60, r: r, fill: 'none', stroke: p.color, 'stroke-width': 16, 'stroke-dasharray': Math.max(len - 1.2, 0) + ' ' + (c - Math.max(len - 1.2, 0)), 'stroke-dashoffset': -off, transform: 'rotate(-90 60 60)' });
      var tt = s('title', {}); tt.textContent = p.name + ': ' + fmt(p.value); arc.appendChild(tt);
      svg.appendChild(arc); off += len;
    });
    var big = s('text', { x: 60, y: 60, 'text-anchor': 'middle', fill: '#f5f5f5', 'font-size': 20, 'font-weight': 800, 'font-family': 'Figtree, sans-serif' }); big.textContent = opt.center != null ? opt.center : fmt(total); svg.appendChild(big);
    var sm = s('text', { x: 60, y: 76, 'text-anchor': 'middle', fill: '#9a9a9a', 'font-size': 9, 'font-weight': 600, 'font-family': 'Figtree, sans-serif' }); sm.textContent = opt.caption || ''; svg.appendChild(sm);
    host.appendChild(svg);
    var lg = el('div', { class: 'legend' });
    parts.forEach(function (p) { var i = el('i', {}); i.style.background = p.color; lg.appendChild(el('span', {}, [i, document.createTextNode(p.name + ' ' + (total ? Math.round(p.value / total * 100) : 0) + '%')])); });
    host.appendChild(lg);
  }

  function bars(host, items, opt) {
    host.textContent = ''; host.classList.add('chart'); opt = opt || {};
    var max = Math.max.apply(null, items.map(function (i) { return i.value || 0; }).concat([1]));
    var wrap = el('div', { class: 'rows' });
    items.forEach(function (it) {
      var bar = el('div', { style: 'height:8px;border-radius:99px;background:#262626;margin-top:.35rem;overflow:hidden' }, [el('div', { style: 'height:100%;border-radius:99px;width:' + (100 * (it.value || 0) / max).toFixed(1) + '%;background:' + (it.color || '#1fa055') })]);
      wrap.appendChild(el('div', { class: 'row', style: 'display:block' }, [
        el('div', { style: 'display:flex;justify-content:space-between;gap:1rem' }, [el('b', { text: it.name }), el('span', { class: 'tnum muted', text: fmt(it.value) + (opt.unit || '') })]), bar]));
    });
    host.appendChild(wrap);
  }

  window.ETH = { ready: ready, line: line, donut: donut, bars: bars, fmt: fmt, PROXY: PROXY, DEPTS: DEPTS, applyLang: applyLang, openTestDialog: openTestDialog, canTest: canTest };
})();
