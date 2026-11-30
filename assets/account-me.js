/* The person view of the Accounts page: your own account, or a Manager
   looking at someone's. Rebuilt 2026-11-29 to the rules in "Why our pages
   look AI-made": one main thing (you and your town), real faces and places
   first, plain labels, no ornament. Data comes from GET /api/account, which
   only ever answers for the person themselves or a Manager. */
(function(){
'use strict';
var DAY = 86400000;
var esc = function(s){ return String(s == null ? '' : s).replace(/[&<>"']/g, function(c){
  return { '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]; }); };
var num = function(n){ return (Number(n) || 0).toLocaleString('en-US'); };
var gold = function(n){ return num(n) + 'g'; };
function toMs(v){
  if (v == null || v === '') return null;
  if (typeof v === 'number') return v > 1e12 ? v : v * 1000;
  if (/^\d+$/.test(String(v))) return toMs(Number(v));
  var t = Date.parse(v); return isFinite(t) ? t : null;
}
function date(v, withYear){
  var t = toMs(v); if (t === null) return '';
  return new Date(t).toLocaleDateString('en-GB', withYear === false ? { day:'numeric', month:'short' } : { day:'numeric', month:'short', year:'numeric' });
}
function ago(v){
  var t = toMs(v); if (t === null) return 'never';
  var d = Math.floor((Date.now() - t) / DAY);
  return d <= 0 ? 'today' : d === 1 ? 'yesterday' : d + ' days ago';
}
function ordinal(n){
  var s = ['th','st','nd','rd'], v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}
function bust(name, size){
  return name ? '<img class="am-bust" src="https://minotar.net/armor/bust/' + encodeURIComponent(name) + '/' + (size || 180) +
    '.png" alt="" onerror="this.style.visibility=\'hidden\'">' : '<div class="am-bust am-bust-none"></div>';
}

/* --- pieces ------------------------------------------------------------ */

function hero(a){
  var name = a.mcName || a.discordName || 'Unnamed account';
  var t = a.myTown, g = a.inGame;
  var bits = [];
  if (t) bits.push(t.isMayor ? 'Mayor of ' + esc(t.name) : 'Lives in ' + esc(t.name));
  if (a.standing && a.standing.firstSeen) bits.push('Citizen since ' + esc(date(a.standing.firstSeen)));
  if (a.discordName) bits.push('@' + esc(a.discordName));
  var roles = (a.offices || []).slice();
  if (a.isRepresentative) roles.push('Representative' + (a.region ? ' for ' + a.region : ''));
  var party = a.party ? '<span class="am-party" style="--pc:' + esc(a.party.colour || '#888') + '">' + esc(a.party.name || a.party.abbrev) + '</span>'
    : a.independent ? '<span class="am-party am-ind">Independent</span>' : '';
  var status = g && g.isOnline ? '<span class="am-online">Online now</span>'
    : g && g.lastOnline ? 'Last in game ' + esc(ago(g.lastOnline)) : '';
  return '<header class="am-hero">' + bust(a.mcName, 180) +
    '<div class="am-id">' +
      (a.isSelf ? '<p class="am-kicker">Your account</p>' : '<p class="am-kicker">Account</p>') +
      '<h1>' + esc(name) + '</h1>' +
      '<p class="am-line">' + bits.join('<span class="am-sep"></span>') + '</p>' +
      ((roles.length || party) ? '<p class="am-roles">' + roles.map(esc).join(', ') + (roles.length && party ? ' ' : '') + party + '</p>' : '') +
      (status ? '<p class="am-status">' + status + '</p>' : '') +
    '</div></header>';
}

function alerts(a){
  var list = a.alerts || [];
  if (a.blacklisted) list = [{ level:'urgent', title:'Blacklisted from national funding', body:a.blacklisted }].concat(list);
  if (!list.length) return '';
  var order = { urgent:0, warn:1, info:2 };
  list = list.slice().sort(function(x, y){ return (order[x.level] || 3) - (order[y.level] || 3); });
  return '<section class="am-alerts" aria-label="Needs attention">' + list.map(function(x){
    return '<div class="am-alert ' + esc(x.level) + '"><b>' + esc(x.title) + '</b><span>' + esc(x.body) + '</span></div>';
  }).join('') + '</section>';
}

function meter(used, max){
  if (!max) return '';
  var pct = Math.min(100, Math.round(used / max * 100));
  var over = used > max;
  return '<div class="am-meter' + (over ? ' over' : '') + '" role="img" aria-label="' + used + ' of ' + max + ' chunks"><i style="width:' + pct + '%"></i></div>';
}

function fallClock(lastLogin){
  var t = toMs(lastLogin); if (t === null) return null;
  return Math.floor((t + 42 * DAY - Date.now()) / DAY);
}

function townBlock(a){
  var led = a.towns || [];
  var t = a.myTown;
  if (!t && !led.length){
    return '<section class="am-sec"><h2>Town</h2><p class="am-quiet">' +
      (a.mcName ? 'Not in a town in Ethiopia right now.' : 'Add your Minecraft name to see your town here.') + '</p></section>';
  }
  /* A mayor sees each town they lead in full. A resident sees their town. */
  var rows = led.length ? led : [{ name:t.name, residents:t.residents, chunks:t.chunks, maxChunks:t.maxChunks, balance:t.balance, isOpen:t.open, resident:true }];
  return '<section class="am-sec"><h2>' + (led.length > 1 ? 'Your towns' : 'Your town') + '</h2>' + rows.map(function(x){
    var days = x.resident ? null : fallClock(x.lastLogin);
    var spare = x.maxChunks != null && x.chunks != null ? x.maxChunks - x.chunks : null;
    return '<article class="am-town">' +
      '<div class="am-town-head"><h3>' + esc(x.name) + '</h3>' +
        '<a class="am-link" href="map.html?town=' + encodeURIComponent(x.name) + '">See on the map</a></div>' +
      '<p class="am-town-sub">' + [x.resident ? 'Mayor: ' + esc(t.mayor || 'unknown') : 'You are the mayor',
        x.isOpen ? 'Open to join' : x.isOpen === false || x.isOpen === 0 ? 'Invite only' : null].filter(Boolean).join(' · ') + '</p>' +
      '<div class="am-figs">' +
        '<div class="am-fig"><b>' + num(x.residents) + '</b><span>residents</span></div>' +
        '<div class="am-fig"><b>' + gold(x.balance) + '</b><span>in the town bank</span></div>' +
        (days !== null ? '<div class="am-fig"><b class="' + (days <= 5 ? 'bad' : days <= 14 ? 'warn' : '') + '">' + Math.max(0, days) +
          ' days</b><span>until it falls</span></div>' : '') +
      '</div>' +
      (x.maxChunks ? '<div class="am-claims"><div class="am-claims-top"><span>Claims</span><span><b>' + num(x.chunks) + '</b> of ' + num(x.maxChunks) +
        ' chunks' + (spare !== null ? (spare < 0 ? ' · <span class="bad">' + num(-spare) + ' over the limit</span>' : ' · ' + num(spare) + ' to spare') : '') +
        '</span></div>' + meter(x.chunks, x.maxChunks) + '</div>' : '') +
      (!x.resident && x.grants ? '<p class="am-note">National funding: ' + gold(x.fundedTotal) + ' across ' + x.grants + ' grants, ' +
        x.fulfilled + ' kept' + (x.missed ? ', ' + x.missed + ' missed' : '') + '.</p>' : '') +
    '</article>';
  }).join('') + '</section>';
}

function standing(a){
  var s = a.standing; if (!s) return '';
  var items = [];
  if (s.balanceRank && s.citizens) items.push([ordinal(s.balanceRank), 'richest of ' + num(s.citizens) + ' citizens', gold(s.balance) + ' on hand']);
  if (s.seniorityRank && s.citizens) items.push([num(s.daysInNation) + ' days', 'in the nation', ordinal(s.seniorityRank) + ' longest-serving']);
  if (s.donationRank && s.donors) items.push([ordinal(s.donationRank), 'biggest donor of ' + num(s.donors), gold((a.donations || {}).total) + ' given']);
  if (!items.length) return '';
  return '<section class="am-sec"><h2>Standing</h2><div class="am-rank">' + items.map(function(i){
    return '<div><b>' + esc(i[0]) + '</b><span>' + esc(i[1]) + '</span><small>' + esc(i[2]) + '</small></div>';
  }).join('') + '</div></section>';
}

function votes(a){
  var v = a.votes; if (!v || !v.length) return '';
  var closed = v.filter(function(e){ return e.status === 'closed'; });
  var took = closed.filter(function(e){ return e.voted; }).length;
  var open = v.filter(function(e){ return e.status === 'voting'; })[0];
  var row = v.slice().reverse().map(function(e){
    return '<li class="' + (e.voted ? 'yes' : e.status === 'voting' ? 'now' : 'no') + '" title="' + esc(e.name) + '">' +
      '<i></i><span>' + esc(e.name) + '</span><small>' + (e.voted ? 'Voted ' + esc(date(e.castAt, false))
        : e.status === 'voting' ? 'Voting now' : 'Did not vote') + '</small></li>';
  }).join('');
  return '<section class="am-sec"><h2>Elections</h2>' +
    '<p class="am-lead">' + (closed.length ? 'Voted in <b>' + took + ' of ' + closed.length + '</b> elections' : 'No elections have closed yet') +
    (open && !open.voted && a.isSelf ? '. <a class="am-link" href="elections.html">Vote in ' + esc(open.name) + '</a>' : '') + '</p>' +
    '<ol class="am-votes">' + row + '</ol>' +
    '<p class="am-note">Your choices are secret. Only turnout shows here.</p></section>';
}

/* Gold in and out by month: donations given and pay from work. */
function activity(a){
  var d = (a.donations && a.donations.list) || [], j = (a.jobs && a.jobs.list) || [];
  var months = {}, key = function(v){ var t = toMs(v); if (t === null) return null; var x = new Date(t); return x.getUTCFullYear() + '-' + ('0' + (x.getUTCMonth() + 1)).slice(-2); };
  d.forEach(function(x){ var k = key(x.at); if (k){ months[k] = months[k] || { g:0, e:0 }; months[k].g += x.amount || 0; } });
  j.forEach(function(x){ var k = key(x.paidAt); if (k){ months[k] = months[k] || { g:0, e:0 }; months[k].e += x.pay || 0; } });
  var keys = Object.keys(months).sort();
  if (!keys.length) return '';
  /* The last six months, with empty months shown as empty rather than skipped. */
  var end = new Date(), list = [];
  for (var i = 5; i >= 0; i--){
    var m = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth() - i, 1));
    var k = m.getUTCFullYear() + '-' + ('0' + (m.getUTCMonth() + 1)).slice(-2);
    list.push({ k:k, label:m.toLocaleDateString('en-GB', { month:'short', timeZone:'UTC' }), g:(months[k] || {}).g || 0, e:(months[k] || {}).e || 0 });
  }
  var max = Math.max.apply(null, list.map(function(x){ return Math.max(x.g, x.e); })) || 1;
  var W = 560, H = 150, pad = 22, bw = (W - 20) / list.length, colW = Math.min(18, bw / 3.2);
  var bars = list.map(function(x, i){
    var cx = 10 + bw * i + bw / 2;
    var hg = Math.round((H - pad - 8) * x.g / max), he = Math.round((H - pad - 8) * x.e / max);
    return '<g><rect x="' + (cx - colW - 1) + '" y="' + (H - pad - he) + '" width="' + colW + '" height="' + Math.max(he, x.e ? 2 : 0) + '" rx="3" class="e"><title>' + esc(x.label + ': ' + gold(x.e) + ' earned') + '</title></rect>' +
      '<rect x="' + (cx + 1) + '" y="' + (H - pad - hg) + '" width="' + colW + '" height="' + Math.max(hg, x.g ? 2 : 0) + '" rx="3" class="g"><title>' + esc(x.label + ': ' + gold(x.g) + ' given') + '</title></rect>' +
      '<text x="' + cx + '" y="' + (H - 6) + '" text-anchor="middle">' + esc(x.label) + '</text></g>';
  }).join('');
  var totE = list.reduce(function(s, x){ return s + x.e; }, 0), totG = list.reduce(function(s, x){ return s + x.g; }, 0);
  return '<section class="am-sec"><h2>Gold, last six months</h2>' +
    '<p class="am-legend"><span class="e"></span>Earned from work <b>' + gold(totE) + '</b><span class="g"></span>Given to the treasury <b>' + gold(totG) + '</b></p>' +
    '<svg class="am-chart" viewBox="0 0 ' + W + ' ' + H + '" role="img" aria-label="Gold earned and given by month">' +
      '<line x1="0" x2="' + W + '" y1="' + (H - pad) + '" y2="' + (H - pad) + '"></line>' + bars + '</svg></section>';
}

function lists(a){
  var j = (a.jobs && a.jobs.list) || [], d = (a.donations && a.donations.list) || [];
  var out = '';
  out += '<section class="am-sec am-half"><h2>Work</h2>' + (j.length
    ? '<table class="am-t">' + j.slice(0, 8).map(function(x){
        return '<tr><td>' + esc(x.title || x.service) + '<small>' + esc(x.status === 'done' ? 'Completed ' + date(x.completedAt, false) : x.status === 'claimed' ? 'In progress' : x.status === 'cancelled' ? 'Cancelled' : 'Open') + '</small></td><td class="n">' + gold(x.pay) + '</td></tr>';
      }).join('') + '</table>' + (j.length > 8 ? '<p class="am-note">Showing the latest 8 of ' + j.length + '.</p>' : '')
    : '<p class="am-quiet">No jobs taken yet. <a class="am-link" href="jobs.html">Find work</a></p>') + '</section>';
  out += '<section class="am-sec am-half"><h2>Donations</h2>' + (d.length
    ? '<table class="am-t">' + d.slice(0, 8).map(function(x){
        return '<tr><td>' + esc(x.note || 'Donation') + '<small>' + esc(date(x.at)) + '</small></td><td class="n">' + gold(x.amount) + '</td></tr>';
      }).join('') + '</table>'
    : '<p class="am-quiet">Nothing given yet. <a class="am-link" href="donations.html">How to donate</a></p>') + '</section>';
  return '<div class="am-pair">' + out + '</div>';
}

function details(a){
  var rows = [
    ['Minecraft name', a.mcName ? esc(a.mcName) + (a.mcNameSource ? ' <small>(' + esc(a.mcNameSource === 'manual' ? 'set by a Manager' : 'linked in game') + ')</small>' : '') : 'Not linked'],
    ['Discord', a.discordName ? '@' + esc(a.discordName) : 'Not signed in yet'],
    ['First signed in', esc(date(a.firstSeen)) || 'Never'],
    ['Last visit to the site', esc(date(a.lastSeen)) || 'Never'],
  ];
  if (a.inServer === false) rows.push(['Discord server', 'Not a member']);
  if (a.fundingEver) rows.push(['Old monthly allowances', gold(a.fundingEver) + ' in total']);
  return '<section class="am-sec"><h2>Account details</h2><dl class="am-dl">' + rows.map(function(r){
    return '<div><dt>' + r[0] + '</dt><dd>' + r[1] + '</dd></div>';
  }).join('') + '</dl>' +
  (a.note ? '<p class="am-note">Manager note: ' + esc(a.note) + '</p>' : '') +
  (a.canEdit ? '<p><a class="am-link" href="people.html?q=' + encodeURIComponent(a.discordId) + '">Edit name, party or note</a></p>' : '') +
  '</section>';
}

window.renderAccountPerson = function(a, back){
  return '<div class="am">' + (back || '') + hero(a) + alerts(a) +
    '<div class="am-grid"><div class="am-main">' + townBlock(a) + activity(a) + lists(a) + '</div>' +
    '<aside class="am-side">' + standing(a) + votes(a) + details(a) + '</aside></div></div>';
};
})();
