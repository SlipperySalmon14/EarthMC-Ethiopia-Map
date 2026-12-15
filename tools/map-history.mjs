/* Map history recorder.
 *
 * Once a day (.github/workflows/map-history.yml) this reads EarthMC's own map
 * file, the markers.json their map and ours load every town from, and keeps a
 * compact copy of who held what: every town's claimed chunks, nation, capital
 * flag, mayor and resident count, with each nation's colours.
 *
 * The map file counts everyone who belongs to a town, including players who
 * have not logged in for 42 days. The in-game /n list does not. So for each
 * town the recorder also asks EarthMC's public town API how many of those
 * residents are still active (one small request per town, a few at a time),
 * and the timelapse ranks nations by that.
 *
 * The day is stored in Cloudflare, by the site's Worker (REGIONS_KV), not in
 * this repo. The Worker can't read a file this size itself (the free plan
 * allows it 10 ms of CPU), so the reading happens here and only the finished,
 * gzipped day is sent. EarthMC's original file goes too, kept 120 days, so a
 * day can be read again if this reading ever needs fixing.
 *
 *   node tools/map-history.mjs                 record today
 *   add --no-active to skip the active-residents count (faster, no split)
 *   node tools/map-history.mjs --wayback       fill in past days from the
 *                                              Wayback Machine, where it has
 *                                              saved copies (Terra Nostra only)
 *   node tools/map-history.mjs --aurora        Ethiopia's corner of the old
 *                                              Terra Aurora map, from the
 *                                              Wayback Machine (Aug 2024 to
 *                                              Apr 2026), for the Record page
 *     --every 3        one day in every 3 (default); 1 = every saved day
 *     --from 2025-02-20 --to 2025-03-10   only these dates
 *     --area africa-middle-east (default), africa, east-africa, everything,
 *            or x0,z0,x1,z1 in Aurora blocks
 *     --nations "Nubia, Egypt"   only these nations in the area (and ours)
 *   node tools/map-history.mjs --file f.json --date 2026-06-29
 *                                              record a copy you have
 *   add --out somefolder to write files locally instead of uploading
 *
 * Environment: HISTORY_URL (the Worker), HISTORY_KEY (the shared secret).
 * Needs Node 18+ and nothing else.
 */
import { readFile, writeFile, mkdir, readdir, rename } from 'node:fs/promises';
import { gzipSync, gunzipSync } from 'node:zlib';
import path from 'node:path';

const SOURCE = 'https://map.earthmc.net/tiles/minecraft_overworld/markers.json';
const WORKER = (process.env.HISTORY_URL || 'https://earthmc-ethiopia-proxy.ethiopianempire2.workers.dev').replace(/\/+$/, '');
const KEY = process.env.HISTORY_KEY || '';
/* Terra Nostra opened to Premium players on 17 April 2026 (public on 1 May).
   Anything saved before that is the old Aurora world: a different map. */
const NOSTRA_FROM = '2026-04-17';
const UA = 'earthmc-ethiopia-map history recorder (GitHub Actions; github.com/slipperysalmon14/earthmc-ethiopia-map)';
const TOWN_API = 'https://api.earthmc.net/map/v1/town/';

const args = process.argv.slice(2);
const arg = (k) => { const i = args.indexOf(k); return i >= 0 ? args[i + 1] : null; };
const has = (k) => args.includes(k);
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

/* ---- reading the map file (the same reading as map.html's) ---- */
const decode = (s) => String(s || '')
  .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
  .replace(/&quot;/g, '"').replace(/&#0?39;|&apos;/g, "'").replace(/&nbsp;/g, ' ');
const lines = (html) => decode(String(html || '')
  .replace(/<br\s*\/?>/gi, '\n').replace(/<\/(div|p|li|details|summary|span|h\d)>/gi, '\n')
  .replace(/<[^>]*>/g, ' '))
  .split('\n').map(l => l.replace(/\s+/g, ' ').trim()).filter(Boolean);
const text = (html) => decode(String(html || '').replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim();
const hex = (c) => (typeof c === 'string' && /^#?[0-9a-f]{6}$/i.test(c.trim())) ? '#' + c.trim().replace('#', '').toLowerCase() : null;

function ringsOf(points){
  const out = [];
  const walk = (a) => {
    if (!Array.isArray(a) || !a.length) return;
    const p = a[0];
    if (p && typeof p === 'object' && !Array.isArray(p) && typeof p.x === 'number'){
      const r = a.filter(q => q && Number.isFinite(q.x) && Number.isFinite(q.z)).map(q => [Math.round(q.x), Math.round(q.z)]);
      if (r.length >= 3) out.push(r);
      return;
    }
    a.forEach(walk);
  };
  walk(points);
  return out;
}

/* Claimed chunks as row runs, [cz, cx, length, ...], filled even-odd so a
   hole in a town stays a hole. */
function runsOf(rings){
  let minZ = Infinity, maxZ = -Infinity;
  rings.forEach(r => r.forEach(p => { if (p[1] < minZ) minZ = p[1]; if (p[1] > maxZ) maxZ = p[1]; }));
  if (!Number.isFinite(minZ) || maxZ - minZ > 16 * 4000) return [];
  const out = [];
  for (let cz = Math.floor(minZ / 16); cz * 16 < maxZ; cz++){
    const zc = cz * 16 + 8, xs = [];
    rings.forEach(r => {
      for (let i = 0, j = r.length - 1; i < r.length; j = i++){
        const zi = r[i][1], zj = r[j][1];
        if ((zi > zc) !== (zj > zc)) xs.push(r[i][0] + (zc - zi) * (r[j][0] - r[i][0]) / (zj - zi));
      }
    });
    xs.sort((a, b) => a - b);
    for (let k = 0; k + 1 < xs.length; k += 2){
      const a = Math.round(xs[k] / 16), b = Math.round(xs[k + 1] / 16);
      if (b > a) out.push(cz, a, b - a);
    }
  }
  return out;
}

function townOf(m){
  const popup = m.popup || '', tooltip = m.tooltip || '';
  let head = (popup.match(/<span[^>]*>([\s\S]*?)<\/span>/i) || [])[1];
  if (!head || !text(head)) head = (popup.match(/<b[^>]*>([\s\S]*?)<\/b>/i) || [])[1] || tooltip;
  const h = text(head);
  const bm = h.match(/^(.*?)\s*\(([^()]*)\)\s*$/);
  const name = (bm ? bm[1] : h).trim().split(/\s+/).join('_');
  if (!name || name.length > 60) return null;
  let nation = bm ? bm[2].trim() : null, capital = false;
  if (nation && /^capital of\s+/i.test(nation)){ capital = true; nation = nation.replace(/^capital of\s+/i, ''); }
  if (nation && /^member of\s+/i.test(nation)) nation = nation.replace(/^member of\s+/i, '');
  if (/\(\s*capital of\b/i.test(text(tooltip))) capital = true;
  if (nation) nation = nation.split(/\s+/).join('_');
  if (nation && /^(no nation|none|-)$/i.test(nation)) nation = null;
  const ls = lines(popup);
  const field = (label) => {
    const i = ls.findIndex(l => l.toLowerCase().startsWith(label.toLowerCase() + ':'));
    return i < 0 ? null : { i, v: ls[i].slice(label.length + 1).trim() };
  };
  const mayor = field('Mayor');
  const res = field('Residents');
  let residents = 0;
  if (res){
    const m2 = res.v.match(/^(\d+)\b/);
    residents = m2 ? parseInt(m2[1], 10) : res.v.split(/,\s*/).filter(Boolean).length;
  }
  const rings = ringsOf(m.points);
  if (!rings.length) return null;
  return {
    name, nation, capital, residents,
    mayor: mayor && mayor.v && !/^none$/i.test(mayor.v) ? mayor.v.split(/\s+/)[0] : null,
    runs: runsOf(rings),
    fill: hex(m.fillColor || m.color), outline: hex(m.color || m.fillColor),
  };
}

/* How many of each town's residents are active.

   Fast way: EarthMC's v4 API answers 100 towns per request, so the whole
   server is about 60 requests (a minute or so). It needs the Republic's API
   key, which only the Worker holds; the Worker's forwarder adds it, so the
   key never touches this repo or the Action's logs. Its numResidents is the
   in-game figure, which counts active residents only. That is checked every
   run against EarthMC's public town lookup for a sample of towns, and if it
   ever stops matching, the slow way is used instead.

   Slow way: the public town lookup, one town per request ("residents" and
   "inactiveResidents" listed apart). Gentle and adaptive: it backs off when
   told to, and logs what EarthMC answered so a slow run can be explained.

   Returns a Map of town name -> active count, or null when too many towns
   went unanswered to trust the day's figures. Only today is ever asked for:
   days already recorded are never fetched or rewritten. */
const SITE_ORIGIN = 'https://slipperysalmon14.github.io';
const SLOW_BUDGET_MS = 100 * 60 * 1000;      // the job itself may run 240 minutes
const enough = (got, total) => total - got <= Math.max(5, total * 0.02);

async function v4Counts(names){
  const out = new Map();
  const target = encodeURIComponent('https://api.earthmc.net/v4/towns');
  let missed = 0;
  for (let i = 0; i < names.length; i += 100){
    if (missed >= 2) return null;                // two batches in a row got nothing: give up on v4
    const batch = names.slice(i, i + 100);
    let ok = false;
    for (let attempt = 1; attempt <= 3 && !ok; attempt++){
      try {
        const res = await fetch(`${WORKER}/?url=${target}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'Origin': SITE_ORIGIN, 'User-Agent': UA },
          body: JSON.stringify({ query: batch, template: { name: true, stats: true } }),
          signal: AbortSignal.timeout(30000),
        });
        if (res.ok){
          const list = await res.json();
          if (Array.isArray(list)) list.forEach(t => {
            if (t && t.name && t.stats && Number.isFinite(t.stats.numResidents)) out.set(t.name, t.stats.numResidents);
          });
          ok = true;
        } else {
          console.log(`v4 batch ${i / 100 + 1}: HTTP ${res.status}`);
          if (res.status === 403 || res.status === 503) return null;   // forwarder refused or has no key
          await sleep(10000 * attempt);
        }
      } catch (e){ console.log(`v4 batch ${i / 100 + 1}: ${e.message}`); await sleep(5000 * attempt); }
    }
    missed = ok ? 0 : missed + 1;
    await sleep(700);   // the key's 180 a minute is shared with the site and bot
  }
  console.log(`v4: ${out.size} of ${names.length} towns answered`);
  return out;
}

async function townLookup(name){
  const res = await fetch(TOWN_API + encodeURIComponent(name), {
    headers: { 'User-Agent': UA, 'Accept': 'application/json' }, signal: AbortSignal.timeout(20000) });
  return res;
}

async function slowCounts(names){
  const out = new Map();
  const started = Date.now();
  const codes = {};
  let next = 0, done = 0, failed = 0, width = 4, pausedUntil = 0, streak = 0, msTotal = 0;
  const one = async (name) => {
    for (let attempt = 1; attempt <= 4; attempt++){
      if (Date.now() - started > SLOW_BUDGET_MS) return;
      if (pausedUntil > Date.now()) await sleep(pausedUntil - Date.now());
      const t0 = Date.now();
      try {
        const res = await townLookup(name);
        msTotal += Date.now() - t0;
        codes[res.status] = (codes[res.status] || 0) + 1;
        if (res.ok){
          const t = await res.json();
          if (t && Array.isArray(t.residents)) out.set(name, t.residents.length);
          if (++streak >= 200 && width < 8){ width++; streak = 0; }
          return;
        }
        if (res.status === 404) return;
        streak = 0;
        if (res.status === 429){
          const wait = Math.min(120, Number(res.headers.get('retry-after')) || 20) * 1000;
          pausedUntil = Math.max(pausedUntil, Date.now() + wait);   // everyone waits, not just this one
          width = Math.max(1, Math.floor(width / 2));
        } else await sleep(3000 * attempt);
      } catch (e){ codes[e.name || 'error'] = (codes[e.name || 'error'] || 0) + 1; await sleep(3000 * attempt); }
    }
  };
  const run = async (k) => {
    while (next < names.length){
      if (k >= width){ await sleep(1000); continue; }
      const name = names[next++];
      await one(name);
      if (!out.has(name)) failed++;
      if (++done % 500 === 0) console.log(`Active residents: ${done} of ${names.length} towns read · ` +
        `${Math.round((Date.now() - started) / 1000)}s · ${width} at a time · answers ${JSON.stringify(codes)} · ` +
        `avg ${Math.round(msTotal / Math.max(1, done))} ms`);
    }
  };
  await Promise.all(Array.from({ length: 8 }, (_, k) => run(k)));
  console.log(`Active residents: ${out.size} of ${names.length} towns answered (${failed} did not) in ` +
    `${Math.round((Date.now() - started) / 1000)}s · answers ${JSON.stringify(codes)}`);
  return out;
}

async function activeCounts(names){
  const v4 = await v4Counts(names).catch(e => { console.log('v4: ' + e.message); return null; });
  if (v4 && enough(v4.size, names.length)){
    // Check it against the public lookup on a spread of towns.
    const sample = names.filter(n => v4.has(n)).filter((_, i, a) => i % Math.max(1, Math.floor(a.length / 40)) === 0).slice(0, 40);
    let same = 0, asked = 0;
    for (const name of sample){
      try {
        const res = await townLookup(name);
        if (res.ok){ const t = await res.json(); if (t && Array.isArray(t.residents)){ asked++; if (t.residents.length === v4.get(name)) same++; } }
      } catch (_e){ /* skip */ }
      await sleep(300);
    }
    console.log(`v4 check: ${same} of ${asked} sampled towns match the public lookup`);
    if (asked >= 10 && same >= asked * 0.9) return v4;
    console.log('v4 does not match the active count; reading town by town instead');
  } else console.log('v4 unavailable; reading town by town instead');
  const slow = await slowCounts(names);
  return enough(slow.size, names.length) ? slow : null;
}

function snapshot(data, date, taken, source, active){
  const layers = Array.isArray(data) ? data : (data && Array.isArray(data.layers) ? data.layers : []);
  const towny = layers.find(l => l && /towny/i.test(String(l.id || l.name || ''))) ||
    layers.find(l => l && Array.isArray(l.markers) && l.markers.some(mk => mk && /polygon/i.test(mk.type || '')));
  if (!towny) throw new Error('no towny layer in the map file');
  const byName = new Map();
  (towny.markers || []).forEach(mk => {
    if (!mk || !/polygon|rectangle/i.test(mk.type || '')) return;
    const t = townOf(mk);
    if (!t) return;
    const had = byName.get(t.name);
    if (had){ had.runs = had.runs.concat(t.runs); had.capital = had.capital || t.capital; return; }
    byName.set(t.name, t);
  });
  const towns = [...byName.values()];
  /* Active residents per town. A town the API did not answer for gets the
     day's overall share of active residents, so one missed town cannot make
     its nation jump; there are at most a handful of these (see activeCounts). */
  if (active){
    let a = 0, all = 0;
    towns.forEach(t => { if (active.has(t.name)){ a += Math.min(active.get(t.name), t.residents); all += t.residents; } });
    const share = all ? a / all : 1;
    towns.forEach(t => { t.active = active.has(t.name) ? Math.min(active.get(t.name), t.residents) : Math.round(t.residents * share); });
  }
  const nations = [], nIndex = new Map();
  towns.forEach(t => {
    if (!t.nation || nIndex.has(t.nation)) return;
    nIndex.set(t.nation, nations.length);
    nations.push([t.nation, t.fill, t.outline]);
  });
  let chunks = 0;
  const rows = towns.map(t => {
    let n = 0; for (let i = 2; i < t.runs.length; i += 3) n += t.runs[i];
    chunks += n;
    const row = [t.name, t.nation ? nIndex.get(t.nation) : -1, t.capital ? 1 : 0, t.residents, t.mayor, t.runs];
    if (active) row.push(t.active);
    return row;
  });
  const fields = ['name', 'nation', 'capital', 'residents (inactive included)', 'mayor', 'runs (cz, cx, length)'];
  if (active) fields.push('active residents');
  return {
    file: { v: 1, date, taken, source, fields, active: !!active, nations, towns: rows },
    summary: { date, source, takenAt: taken, towns: towns.length, nations: nations.length, chunks,
      residents: towns.reduce((s, t) => s + t.residents, 0),
      ...(active ? { active: towns.reduce((s, t) => s + t.active, 0) } : {}),
      top: nations.map(([n], i) => [n, rows.filter(r => r[1] === i).length]).sort((a, b) => b[1] - a[1]).slice(0, 12) },
  };
}

/* Sends a day (and EarthMC's original file) to the Worker, or writes them
   locally with --out. */
async function store(date, text, data, source, taken, active){
  const { file: snap, summary } = snapshot(data, date, taken, source, active || null);
  /* A sanity floor, to catch a file that has changed shape (that reads as
     next to no towns). Lower for old copies: Terra Nostra's first days really
     did have only a few hundred towns. */
  const floor = source === 'wayback' ? 20 : 300;
  if (snap.towns.length < floor){
    // Better no day than a wrong one: the file has probably changed shape.
    throw new Error(`${date}: only ${snap.towns.length} towns read — the map file may have changed format; not saved`);
  }
  const day = gzipSync(Buffer.from(JSON.stringify(snap)), { level: 9 });
  const raw = gzipSync(Buffer.from(text), { level: 9 });
  const line = `${date} (${source}): ${summary.towns} towns, ${summary.nations} nations, ${summary.chunks} chunks, ` +
    `${summary.residents} residents${summary.active !== undefined ? ` (${summary.active} active)` : ' (no active split)'} · ${(day.length / 1024).toFixed(0)} KB`;
  const out = arg('--out');
  if (out){
    await mkdir(out, { recursive: true });
    await writeFile(path.join(out, `${date}.json.gz`), day);
    await writeFile(path.join(out, `${date}.raw.json.gz`), raw);
    await writeFile(path.join(out, `${date}.summary.json`), JSON.stringify(summary) + '\n');
    console.log(line + ' · written to ' + out);
    return;
  }
  if (!KEY) throw new Error('HISTORY_KEY is not set (add it as a repository secret)');
  const put = async (url, body, extra) => {
    for (let attempt = 1; ; attempt++){
      const res = await fetch(url, { method: 'PUT', body, headers: { 'X-History-Key': KEY, 'Content-Type': 'application/gzip', ...(extra || {}) } });
      if (res.ok) return res.json();
      const msg = await res.text();
      if (res.status >= 500 && attempt < 3){ await sleep(5000 * attempt); continue; }
      const err = new Error(`Worker said HTTP ${res.status}: ${msg.slice(0, 200)}`);
      err.worker = res.status;
      throw err;
    }
  };
  await put(`${WORKER}/api/internal/history/${date}`, day, { 'X-History-Summary': encodeURIComponent(JSON.stringify(summary)) });
  /* EarthMC's original file is kept for days read live, so they can be read
     again if this reading ever needs fixing. Not for Wayback days: the
     Wayback Machine already keeps those, and skipping the copy saves one of
     Cloudflare's 1,000 free storage writes a day per day recorded. */
  if (source !== 'wayback') await put(`${WORKER}/api/internal/history/${date}/raw`, raw);
  console.log(line + ' · saved');
}

async function recordToday(){
  const now = new Date();
  const res = await fetch(SOURCE, { headers: { 'User-Agent': UA } });
  if (!res.ok) throw new Error('map file: HTTP ' + res.status);
  const text = await res.text();
  const data = JSON.parse(text);
  /* The town names, read the same way the day is, so the counts line up. */
  let names = [];
  try { names = snapshot(data, 'x', null, 'live', null).file.towns.map(r => r[0]); } catch (_e){ /* store() reports it */ }
  const active = has('--no-active') || !names.length ? null : await activeCounts(names);
  await store(now.toISOString().slice(0, 10), text, data, 'live', now.toISOString(), active);
}

async function recordFile(){
  const date = arg('--date');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) throw new Error('--date must look like 2026-06-29');
  const text = await readFile(arg('--file'), 'utf8');
  await store(date, text, JSON.parse(text), 'file', null);
}

/* The Wayback Machine keeps an index of every copy it has saved of a URL (its
   CDX API), and serves each copy byte for byte with "id_" in the address.
   Copies of a data file like this exist only where someone or something
   saved it, so there may be many days, a few, or none. One per day is taken,
   slowly, and days already recorded are skipped, so it can be run again. */
async function recordWayback(){
  const done = new Set();
  try {
    const idx = await (await fetch(`${WORKER}/history/index.json`)).json();
    (idx.days || []).forEach(d => done.add(d.date));
  } catch (_e){ /* nothing recorded yet */ }

  const cdx = 'https://web.archive.org/cdx/search/cdx?' + new URLSearchParams({
    url: 'map.earthmc.net/tiles/minecraft_overworld/markers.json', matchType: 'prefix',
    output: 'json', fl: 'timestamp,original,statuscode,length', filter: 'statuscode:200',
    from: NOSTRA_FROM.replace(/-/g, ''),
  });
  let rows = null;
  for (let attempt = 1; attempt <= 4 && !rows; attempt++){
    const res = await fetch(cdx, { headers: { 'User-Agent': UA } });
    if (res.ok){ rows = await res.json(); break; }
    console.log(`Wayback index: HTTP ${res.status}, waiting…`);
    await sleep(30000 * attempt);
  }
  if (!rows) throw new Error('the Wayback Machine did not answer');
  const captures = rows.slice(1).map(([ts, original]) => ({ ts, original, date: `${ts.slice(0, 4)}-${ts.slice(4, 6)}-${ts.slice(6, 8)}` }))
    .filter(c => c.date >= NOSTRA_FROM);
  // Every copy of each day, newest first: the latest is the fullest picture
  // of that day, and the earlier ones stand in if it won't download or read.
  const byDay = new Map();
  captures.forEach(c => { let l = byDay.get(c.date); if (!l) byDay.set(c.date, l = []); l.push(c); });
  byDay.forEach(l => l.sort((x, y) => y.ts.localeCompare(x.ts)));
  const todo = [...byDay.keys()].filter(d => !done.has(d)).sort();
  console.log(`Wayback has ${captures.length} saved cop${captures.length === 1 ? 'y' : 'ies'} of the map file since ${NOSTRA_FROM}, ` +
    `on ${byDay.size} day(s); ${todo.length} not recorded yet.`);

  const download = async (c) => {
    const url = `https://web.archive.org/web/${c.ts}id_/${c.original}`;
    for (let attempt = 1; attempt <= 3; attempt++){
      try {
        const res = await fetch(url, { headers: { 'User-Agent': UA } });
        if (res.ok) return await res.text();
        if (res.status === 429 || res.status >= 500){ console.log(`${c.date}: HTTP ${res.status}, waiting…`); await sleep(60000 * attempt); }
        else return null;
      } catch (e){ await sleep(20000 * attempt); }
    }
    return null;
  };

  let saved = 0, failed = 0, refusedInARow = 0;
  for (const date of todo){
    let ok = false, why = 'could not download';
    for (const c of byDay.get(date)){
      const text = await download(c);
      if (text === null){ await sleep(+process.env.GAP_MS || 4000); continue; }
      try {
        await store(date, text, JSON.parse(text), 'wayback', `${date}T${c.ts.slice(8, 10)}:${c.ts.slice(10, 12)}:${c.ts.slice(12, 14)}Z`);
        ok = true; refusedInARow = 0;
        break;
      } catch (e){
        why = e.message;
        if (e.worker){ refusedInARow++; break; }       // Cloudflare's answer, not the copy's fault
      }
      await sleep(+process.env.GAP_MS || 4000);
    }
    if (ok) saved++;
    else { failed++; console.log(`${date}: skipped (${why})`); }
    if (refusedInARow >= 3){
      console.log('Cloudflare refused three days in a row, most likely the free plan\'s 1,000 storage writes for today. ' +
        'Stopping here; run "wayback" again after 7 pm Eastern (midnight UTC) and it carries on from the first missing day.');
      break;
    }
    await sleep(+process.env.GAP_MS || 8000);      // be gentle: one day every few seconds
  }
  console.log(`Done: ${saved} day(s) added from the Wayback Machine, ${failed} skipped.`);
}

/* ---- Terra Aurora: Ethiopia's history on the old map ----

   Aurora ran on this same map address, in the same squaremap format, until
   Terra Nostra took it over. Only Ethiopia's corner of the world is kept from
   each copy (East Africa and Arabia), plus any town anywhere whose own name or
   nation's name is one of ours, so a day is a few dozen KB instead of
   megabytes. Stored apart from the Nostra timelapse, under history/aurora/. */
const AURORA_FROM = '2024-08-14';
const AURORA_TO = '2026-04-16';
/* Chunk coordinates. Aurora was half Nostra's size: x -33280..33080 blocks. */
/* Which part of the old map to keep (--area), in Aurora blocks:
   x0, z0, x1, z1. Aurora was the Earth at about 1 block to 600 m, with the
   prime meridian near x = -100 and the equator near z = 66. Each box is a
   little bigger than its name, so towns on its edges are not cut off. */
const AURORA_AREAS = {
  'africa-middle-east': [-4000, -8500, 12500, 7500],   // Africa, Arabia, the Levant, Turkey, Iran
  'africa':             [-4000, -7000, 10000, 7500],
  'east-africa':        [3500, -5000, 11500, 7000],    // the Horn, Nile, Great Lakes and Arabia
  'everything':         [-40000, -20000, 40000, 20000],
};
function auroraBox(){
  const a = String(arg('--area') || process.env.AURORA_AREA || 'africa-middle-east').trim().toLowerCase();
  let b = AURORA_AREAS[a];
  if (!b){
    const n = a.split(/[\s,]+/).map(Number);
    if (n.length !== 4 || n.some(v => !Number.isFinite(v))) throw new Error(`--area must be one of ${Object.keys(AURORA_AREAS).join(', ')}, or x0,z0,x1,z1`);
    b = [Math.min(n[0], n[2]), Math.min(n[1], n[3]), Math.max(n[0], n[2]), Math.max(n[1], n[3])];
  }
  return { name: a, x0: b[0] / 16, z0: b[1] / 16, x1: b[2] / 16, z1: b[3] / 16 };
}
const AURORA_BOX = auroraBox();
/* --nations "Nubia, Egypt": keep only these nations (and ours) inside the
   area, for the smallest files. Left out: every town in the area. */
const AURORA_ONLY = (() => {
  const v = String(arg('--nations') || process.env.AURORA_NATIONS || '').trim();
  return v ? new Set(v.split(',').map(x => x.trim().replace(/\s+/g, '_').toLowerCase()).filter(Boolean)) : null;
})();
const FOLLOW = /ethiop|abyssin|orientale|addis|holeta|habesha|amhara|tigray|oromia/i;

function inBox(runs){
  for (let i = 0; i + 2 < runs.length; i += 3){
    const cz = runs[i], cx = runs[i + 1], len = runs[i + 2];
    if (cz >= AURORA_BOX.z0 && cz <= AURORA_BOX.z1 && cx + len >= AURORA_BOX.x0 && cx <= AURORA_BOX.x1) return true;
  }
  return false;
}

function auroraSnapshot(data, date, taken){
  const { file, summary } = snapshot(data, date, taken, 'wayback', null);
  if (file.towns.length < 300) throw new Error(`only ${file.towns.length} towns read — not a full map file`);
  const nationName = (i) => (i >= 0 && file.nations[i] ? file.nations[i][0] : '');
  const ours = (r) => FOLLOW.test(r[0]) || FOLLOW.test(nationName(r[1]));
  const wanted = (r) => !AURORA_ONLY || AURORA_ONLY.has(nationName(r[1]).toLowerCase());
  const keep = file.towns.filter(r => ours(r) || (inBox(r[5]) && wanted(r)));
  const nations = [], idx = new Map();
  const rows = keep.map(r => {
    let ni = -1;
    if (r[1] >= 0){
      const n = file.nations[r[1]];
      if (!idx.has(n[0])){ idx.set(n[0], nations.length); nations.push(n); }
      ni = idx.get(n[0]);
    }
    return [r[0], ni, r[2], r[3], r[4], r[5]];
  });
  const region = nations.map(([n], i) => {
    const mine = rows.filter(r => r[1] === i);
    let chunks = 0; mine.forEach(r => { for (let k = 2; k < r[5].length; k += 3) chunks += r[5][k]; });
    const cap = mine.find(r => r[2]);
    return [n, mine.length, chunks, mine.reduce((s, r) => s + r[3], 0), cap ? cap[0] : null];
  }).sort((a, b) => b[1] - a[1]).slice(0, 30);
  return {
    file: { ...file, world: 'aurora', nations, towns: rows, box: AURORA_BOX },
    summary: { ...summary, region, kept: rows.length },
  };
}

async function storeAurora(date, data, taken){
  const { file, summary } = auroraSnapshot(data, date, taken);
  const day = gzipSync(Buffer.from(JSON.stringify(file)), { level: 9 });
  const ours = summary.region.filter(r => FOLLOW.test(r[0])).map(r => `${r[0]} ${r[1]} towns`).join(', ') || 'Ethiopia not on the map';
  const line = `${date} (aurora): ${summary.towns} towns on the server, ${summary.kept} kept · ${ours} · ${(day.length / 1024).toFixed(0)} KB`;
  const out = arg('--out');
  if (out){
    await mkdir(out, { recursive: true });
    await writeFile(path.join(out, `aurora-${date}.json.gz`), day);
    await writeFile(path.join(out, `aurora-${date}.summary.json`), JSON.stringify(summary) + '\n');
    console.log(line + ' · written to ' + out);
    return;
  }
  if (BUNDLE){
    bundle.days[date] = { summary, gz: day.toString('base64') };
    await saveBundle();
    console.log(line + ' · added to ' + BUNDLE);
    return;
  }
  await putAurora(date, day, summary);
  console.log(line + ' · saved');
}

/* A bundle is one file holding the days read on a home computer, so it can be
   uploaded to the repo in one go and sent on by the GitHub Action, which holds
   the key. Only the small trimmed copies go in it. */
const BUNDLE = arg('--bundle');
let bundle = { format: 'ethiopia-aurora-bundle-1', days: {} };
async function loadBundle(file){
  const b = JSON.parse(await readFile(file, 'utf8'));
  if (b.format !== 'ethiopia-aurora-bundle-1' || !b.days) throw new Error(`${file} is not an Aurora bundle`);
  return b;
}
async function saveBundle(){
  await writeFile(BUNDLE + '.part', JSON.stringify(bundle));
  await rename(BUNDLE + '.part', BUNDLE);
}

async function putAurora(date, day, summary){
  if (!KEY) throw new Error('HISTORY_KEY is not set (add it as a repository secret)');
  for (let attempt = 1; ; attempt++){
    const res = await fetch(`${WORKER}/api/internal/history/aurora/${date}`, { method: 'PUT', body: day,
      headers: { 'X-History-Key': KEY, 'Content-Type': 'application/gzip', 'X-History-Summary': encodeURIComponent(JSON.stringify(summary)) } });
    if (res.ok) return;
    const msg = await res.text();
    if (res.status >= 500 && attempt < 3){ await sleep(5000 * attempt); continue; }
    const err = new Error(`Worker said HTTP ${res.status}: ${msg.slice(0, 200)}`);
    err.worker = res.status;
    throw err;
  }
}

/* Days the site already has, plus days already in the bundle. */
async function auroraDone(){
  const done = new Set();
  if (!arg('--out')){
    try {
      const idx = await (await fetch(`${WORKER}/history/aurora/index.json`)).json();
      (idx.days || []).forEach(d => done.add(d.date));
    } catch (_e){ /* nothing recorded yet */ }
  }
  if (BUNDLE){
    try { bundle = await loadBundle(BUNDLE); console.log(`${BUNDLE}: ${Object.keys(bundle.days).length} day(s) already in it.`); }
    catch (e){ if (e.code !== 'ENOENT') throw e; }
    Object.keys(bundle.days).forEach(d => done.add(d));
  }
  return done;
}

/* Sends every day in a bundle that the site doesn't have yet. */
async function uploadBundle(file){
  /* The browser reader splits big downloads: aurora-history.json,
     aurora-history-2.json, ... All parts next to the named file are read. */
  const dir = path.dirname(file), files = [file];
  try { (await readdir(dir)).filter(n => /^aurora-history-\d+\.json$/.test(n)).sort().forEach(n => files.push(path.join(dir, n))); } catch (_e){}
  const b = { days: {} };
  for (const f of files){
    try { Object.assign(b.days, (await loadBundle(f)).days); }
    catch (e){ if (e.code === 'ENOENT' && f !== file) continue; throw e; }
  }
  const done = await auroraDone();
  const dates = Object.keys(b.days).sort().filter(d => !done.has(d) && /^\d{4}-\d{2}-\d{2}$/.test(d));
  console.log(`${files.map(f => path.basename(f)).join(', ')}: ${Object.keys(b.days).length} day(s), ${dates.length} not on the site yet.`);
  let saved = 0;
  for (const date of dates){
    const { summary, gz } = b.days[date];
    try { await putAurora(date, Buffer.from(gz, 'base64'), summary); saved++; console.log(`${date}: saved`); }
    catch (e){
      console.log(`${date}: ${e.message}`);
      if (e.worker){ console.log('Stopping here. If this is the daily storage limit, run it again tomorrow; it carries on.'); break; }
    }
    await sleep(500);
  }
  console.log(`Done: ${saved} day(s) sent.`);
}

/* Old copies of markers.json saved by hand: any file whose name has a date in
   it (2024-10-12 or 20241012), plain or .gz. */
async function recordAuroraDir(dir){
  const done = await auroraDone();
  const names = (await readdir(dir)).sort();
  let saved = 0, skipped = 0;
  for (const name of names){
    const m = /(20\d\d)-?(\d\d)-?(\d\d)/.exec(name);
    if (!m) continue;
    const date = `${m[1]}-${m[2]}-${m[3]}`;
    if (done.has(date)){ skipped++; continue; }
    try {
      let raw = await readFile(path.join(dir, name));
      if (raw[0] === 0x1f && raw[1] === 0x8b) raw = gunzipSync(raw);
      await storeAurora(date, JSON.parse(raw.toString('utf8')), null);
      done.add(date); saved++;
    } catch (e){ console.log(`${name}: could not use it (${e.message})`); }
  }
  console.log(`Done: ${saved} day(s) added from ${dir}, ${skipped} already there.`);
}

/* The Wayback Machine allows only a few downloads a minute and answers 429
   when asked faster, then blocks for longer the more it is asked. So: one
   request at a time with a fixed gap, and on a 429 a long, growing wait (or
   the wait it asks for). If it keeps refusing, stop cleanly; the next run
   carries on from the days already saved. */
const WB_GAP = +process.env.WAYBACK_GAP_MS || 20000;
const WB_PATIENCE = (+process.env.WAYBACK_PATIENCE_MIN || 75) * 60000;
let wbLast = 0, wbWaited = 0;
class WaybackTired extends Error {}
async function waybackGet(url){
  for (let attempt = 1; ; attempt++){
    const gap = wbLast + WB_GAP - Date.now();
    if (gap > 0) await sleep(gap);
    wbLast = Date.now();
    let res;
    try { res = await fetch(url, { headers: { 'User-Agent': UA } }); }
    catch (_e){ if (attempt >= 3) return null; await sleep(30000 * attempt); continue; }
    if (res.ok) return res.text();
    if (res.status !== 429 && res.status < 500) return null;
    if (res.status >= 500 && attempt >= 3) return null;
    const asked = parseInt(res.headers.get('retry-after') || '', 10);
    const wait = Number.isFinite(asked) && asked > 0 ? Math.min(asked * 1000, 1800000)
      : Math.min(300000 * 2 ** (attempt - 1), 1800000);
    if (wbWaited + wait > WB_PATIENCE) throw new WaybackTired('the Wayback Machine keeps saying "too many requests"');
    console.log(`Wayback says wait (HTTP ${res.status}), pausing ${Math.round(wait / 60000)} min…`);
    wbWaited += wait;
    await sleep(wait);
  }
}

async function recordAurora(){
  const from = arg('--from') || AURORA_FROM, to = arg('--to') || AURORA_TO;
  const every = Math.max(1, parseInt(arg('--every') || process.env.AURORA_EVERY || '7', 10) || 7);
  const stopAt = Date.now() + (+process.env.AURORA_MINUTES || 200) * 60000;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(from) || !/^\d{4}-\d{2}-\d{2}$/.test(to)) throw new Error('--from and --to must look like 2025-02-20');
  const done = await auroraDone();
  const cdx = 'https://web.archive.org/cdx/search/cdx?' + new URLSearchParams({
    url: 'map.earthmc.net/tiles/minecraft_overworld/markers.json', matchType: 'prefix',
    output: 'json', fl: 'timestamp,original,statuscode,length', filter: 'statuscode:200',
    from: from.replace(/-/g, ''), to: to.replace(/-/g, '') + '235959',
  });
  const listText = await waybackGet(cdx);
  if (listText === null) throw new Error('the Wayback Machine did not answer');
  const rows = JSON.parse(listText);
  const byDay = new Map();
  rows.slice(1).forEach(([ts, original]) => {
    const date = `${ts.slice(0, 4)}-${ts.slice(4, 6)}-${ts.slice(6, 8)}`;
    if (date < from || date > to) return;
    let l = byDay.get(date); if (!l) byDay.set(date, l = []);
    l.push({ ts, original, date });
  });
  byDay.forEach(l => l.sort((x, y) => y.ts.localeCompare(x.ts)));
  /* One day in every few, counted from the days that have a copy, so a gap in
     the archive doesn't make the next copy get skipped too. */
  const days = [...byDay.keys()].sort();
  const picked = [];
  let last = null;
  for (const d of days){
    if (done.has(d)){ last = d; continue; }
    if (!last || (Date.parse(d) - Date.parse(last)) / 86400000 >= every){ picked.push(d); last = d; }
  }
  console.log(`Keeping ${AURORA_BOX.name}${AURORA_ONLY ? ', only ' + [...AURORA_ONLY].join(', ') : ''}, plus Ethiopia wherever it is.`);
  console.log(`Wayback has Aurora copies on ${days.length} day(s) between ${from} and ${to}; ` +
    `${done.size} already recorded, ${picked.length} to read (one every ${every} day${every === 1 ? '' : 's'}).`);

  let saved = 0, failed = 0, refusedInARow = 0, tired = false;
  for (const date of picked){
    if (Date.now() > stopAt){ console.log('Out of time for this run. Run "aurora" again and it carries on where it stopped.'); break; }
    let ok = false, why = 'could not download';
    for (const c of byDay.get(date).slice(0, 2)){
      let text = null;
      try { text = await waybackGet(`https://web.archive.org/web/${c.ts}id_/${c.original}`); }
      catch (e){ if (e instanceof WaybackTired){ tired = true; why = e.message; break; } throw e; }
      if (text === null) continue;
      try {
        await storeAurora(date, JSON.parse(text), `${date}T${c.ts.slice(8, 10)}:${c.ts.slice(10, 12)}:${c.ts.slice(12, 14)}Z`);
        ok = true; refusedInARow = 0;
        break;
      } catch (e){
        why = e.message;
        if (e.worker){ refusedInARow++; break; }
      }
    }
    if (tired){
      console.log(`Stopping: ${why}. Wait an hour or two, then run "aurora" again; it carries on where it stopped.`);
      break;
    }
    if (ok) saved++;
    else { failed++; console.log(`${date}: skipped (${why})`); }
    if (refusedInARow >= 3){
      console.log('Cloudflare refused three days in a row, most likely the free plan\'s 1,000 storage writes for today. ' +
        'Run "aurora" again tomorrow and it carries on where it stopped.');
      break;
    }
  }
  console.log(`Done: ${saved} Aurora day(s) added, ${failed} skipped.`);
  if (!tired) await auroraTileCheck(to).catch(e => console.log(`Could not check for Aurora map pictures: ${e.message}`));
}

/* Counts the pieces of the Aurora map's own picture (the 512px tiles) that the
   Wayback Machine kept, per zoom level. Nothing is downloaded; this only says
   whether showing the old map behind the old borders is possible. */
async function auroraTileCheck(to){
  const cdx = 'https://web.archive.org/cdx/search/cdx?' + new URLSearchParams({
    url: 'map.earthmc.net/tiles/minecraft_overworld/', matchType: 'prefix',
    output: 'json', fl: 'original', filter: 'mimetype:image/png', collapse: 'urlkey',
    from: '20240623', to: to.replace(/-/g, '') + '235959', limit: '200000',
  });
  const text = await waybackGet(cdx);
  if (text === null) throw new Error('no answer');
  const rows = JSON.parse(text).slice(1);
  const perZoom = {};
  rows.forEach(([u]) => { const m = /minecraft_overworld\/(\d)\/-?\d+_-?\d+\.png/.exec(u); if (m) perZoom[m[1]] = (perZoom[m[1]] || 0) + 1; });
  const list = Object.keys(perZoom).sort().map(z => `zoom ${z}: ${perZoom[z]}`).join(', ');
  console.log(`Aurora map pictures kept by the Wayback Machine: ${list || 'none'}.`);
}

async function recordAuroraFile(){
  const date = arg('--date');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '')) throw new Error('--date must look like 2025-01-07');
  await storeAurora(date, JSON.parse(await readFile(arg('--file'), 'utf8')), null);
}

async function main(){
  if (has('--aurora')){
    if (arg('--upload')) return uploadBundle(arg('--upload'));
    if (arg('--dir')) return recordAuroraDir(arg('--dir'));
    return arg('--file') ? recordAuroraFile() : recordAurora();
  }
  if (has('--wayback')) return recordWayback();
  if (arg('--file')) return recordFile();
  return recordToday();
}

main().catch(err => { console.error('map history:', err.message); process.exit(1); });
