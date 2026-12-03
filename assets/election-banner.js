/* ===========================================================================
   ELECTION NOTICE  (v2)
   While an election needs something from you: a dot on the sidebar's
   Elections link, and once per phase a small card in the corner that you can
   close. Nothing over the map, nothing once you have voted or applied, and
   nothing on the elections page itself.
   =========================================================================== */
(function () {
  'use strict';

  var API = 'https://earthmc-ethiopia-proxy.ethiopianempire2.workers.dev';
  var KEY = 'ethiopia-election-dismissed';

  function dismissedFor(id, status) {
    try { return localStorage.getItem(KEY) === id + ':' + status; }
    catch (e) { return false; }
  }
  function dismissFor(id, status) {
    try { localStorage.setItem(KEY, id + ':' + status); } catch (e) {}
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, function (c) {
      return { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c];
    });
  }

  /* How long is left, in words. "Closes 14 Oct 19:00" asks the reader to work
     out whether that is soon; "closes in 3 hours" does not. */
  function remaining(iso) {
    if (!iso) return '';
    var ms = new Date(iso).getTime() - Date.now();
    if (isNaN(ms) || ms <= 0) return '';
    var mins = Math.round(ms / 60000);
    if (mins < 60) return 'in ' + mins + ' minute' + (mins === 1 ? '' : 's');
    var hrs = Math.round(mins / 60);
    if (hrs < 48) return 'in ' + hrs + ' hour' + (hrs === 1 ? '' : 's');
    return 'in ' + Math.round(hrs / 24) + ' days';
  }

  function accentOf(live) { return live.status === 'voting' ? '#2bbd68' : '#f2c94c'; }
  function titleOf(live) { return live.status === 'voting' ? 'Voting is open' : 'Nominations are open'; }

  /* A small dot on the Elections link in the sidebar. It stays while the
     election needs something from you, so closing the card loses nothing. */
  function badge(live) {
    var tries = 0;
    (function put() {
      var a = document.querySelector('#nav a.item[href="elections.html"]');
      if (!a) { if (tries++ < 40) setTimeout(put, 250); return; }
      if (a.querySelector('.eb-dot')) return;
      a.style.position = 'relative';
      a.title = titleOf(live);
      var d = document.createElement('span');
      d.className = 'eb-dot';
      d.setAttribute('aria-label', titleOf(live));
      var ic = a.querySelector('i');
      var x = ic ? ic.offsetLeft + ic.offsetWidth - 5 : 24, y = ic ? ic.offsetTop - 3 : 6;
      d.style.cssText = 'position:absolute;top:' + y + 'px;left:' + x + 'px;width:8px;height:8px;' +
        'border-radius:50%;background:' + accentOf(live) + ';box-shadow:0 0 0 2px var(--bg,#0d0f0e);' +
        'pointer-events:none;display:block !important';
      a.appendChild(d);
    })();
  }

  /* A small card in the corner, once per phase. Close it and it is gone until
     the next phase; the sidebar dot still points the way. */
  function card(live) {
    if (document.getElementById('ethElectionNote')) return;
    var voting = live.status === 'voting';
    var left = remaining(voting ? live.closes_at : live.opens_at);
    var accent = accentOf(live);
    var f = 'font-family:var(--font,system-ui,sans-serif);';

    var el = document.createElement('div');
    el.id = 'ethElectionNote';
    el.setAttribute('role', 'status');
    el.style.cssText = f +
      'position:fixed;z-index:9000;width:min(320px,calc(100vw - 32px));' +
      'background:var(--surface-2,#1a1f1d);color:var(--text,#eef1ef);border:1px solid var(--line,#26302b);' +
      'border-radius:14px;padding:14px 40px 14px 16px;box-shadow:0 12px 36px rgba(0,0,0,.45);' +
      'opacity:0;transform:translateY(12px);transition:opacity .25s ease,transform .25s ease';
    el.innerHTML =
      '<button type="button" aria-label="Close" style="position:absolute;top:8px;right:8px;width:26px;height:26px;' +
        'border:0;border-radius:50%;background:transparent;color:var(--text-3,#8a938e);font-size:18px;line-height:1;cursor:pointer">&times;</button>' +
      '<div style="display:flex;align-items:center;gap:7px;font-size:.72rem;font-weight:700;' +
        'letter-spacing:.06em;text-transform:uppercase;color:' + accent + '">' +
        '<span style="width:7px;height:7px;border-radius:50%;background:' + accent + '"></span>' +
        titleOf(live) + '</div>' +
      '<div style="font-size:.95rem;font-weight:700;margin:.3rem 0 .15rem">' + esc(live.name) + '</div>' +
      (left ? '<div style="font-size:.82rem;color:var(--text-2,#a7b0ab)">' +
        (voting ? 'Closes ' : 'Voting opens ') + left + '</div>' : '') +
      '<a href="elections.html" style="display:inline-block;margin-top:.7rem;background:' + accent + ';color:#0b0e0d;' +
        'text-decoration:none;font-size:.82rem;font-weight:700;padding:.4rem .95rem;border-radius:999px">' +
        (voting ? 'Cast your ballot' : 'See candidates') + '</a>';
    if (!document.getElementById('ethElectionNoteCss')) {
      /* Bottom left of the page, clear of the sidebar, the manager "Edit text"
         button on the right, and the phone tab bar. */
      var css = document.createElement('style');
      css.id = 'ethElectionNoteCss';
      css.textContent = '#ethElectionNote{left:calc(var(--nav-w,248px) + 24px);bottom:20px}' +
        '@media (max-width:860px){#ethElectionNote{left:12px;bottom:84px}}';
      document.head.appendChild(css);
    }
    document.body.appendChild(el);
    requestAnimationFrame(function () { el.style.opacity = '1'; el.style.transform = 'none'; });

    var close = function () {
      dismissFor(live.id, live.status);
      el.style.opacity = '0'; el.style.transform = 'translateY(12px)';
      setTimeout(function () { el.remove(); }, 260);
    };
    el.querySelector('button').addEventListener('click', close);
    el.querySelector('a').addEventListener('click', function () { dismissFor(live.id, live.status); });
    document.addEventListener('keydown', function onEsc(e) {
      if (e.key === 'Escape' && document.getElementById('ethElectionNote')) { close(); document.removeEventListener('keydown', onEsc); }
    });
  }

  async function check() {
    try {
      var res = await fetch(API + '/api/elections/live', { credentials: 'include' });
      if (!res.ok) return;
      var data = await res.json();
      var live = data && data.live;
      if (!live || live.acted) return;               // nothing left to ask
      badge(live);
      /* Never over the map: it is full screen and the dot is enough there. */
      if (/map\.html$/i.test(location.pathname)) return;
      if (!dismissedFor(live.id, live.status)) card(live);
    } catch (e) { /* signed out, offline, or the Worker is down: say nothing */ }
  }

  /* Not on the elections page itself: pointing someone at the page they are
     already looking at is noise. */
  if (!/elections\.html$/i.test(location.pathname)) {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', check);
    } else {
      check();
    }
    /* Re-checked every few minutes so a phase change reaches someone who left
       a tab open, which during a vote is most people. */
    setInterval(check, 5 * 60 * 1000);
  }
})();
