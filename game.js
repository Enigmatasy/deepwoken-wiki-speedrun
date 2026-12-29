(() => {
'use strict';

const WIKI = 'https://deepwoken.fandom.com';
const $ = id => document.getElementById(id);

/* ---------- Link map ---------- */

const G = window.WIKI_GRAPH;
const ids = new Map(G.titles.map((t, i) => [t, i]));
const incoming = new Uint16Array(G.titles.length);
G.links.forEach(l => l?.forEach(i => incoming[i]++)); // null means the article isn't mapped

// Pages that make poor race endpoints: subpages, wiki housekeeping, change logs.
const DULL = /\/|^\?\?\?|^(Administrators|Editing|Staff|Sandbox|Test)\b|\b(Wiki|Update|Updates|Changelog|Patch|Gallery|Disambiguation)\b|disambiguation/i;
const all = G.titles.map((_, i) => i).filter(i => !DULL.test(G.titles[i]));
const goals = all.filter(i => incoming[i] >= 2);

// G.extra holds the game's own links, used in Pathfinder mode (`pass`). On their own they connect every
// article to every other, so a race can be finished whatever happens on the wiki.
// rules: { nav: navigation boxes allowed, pass: Pathfinder on, otherwise Vow of Iron }
const linksOf = (i, rules) => (G.links[i] || []).concat(rules.pass ? G.extra[i] : [], rules.nav ? G.nav[i] : []);

function explore(from, rules) {
  const dist = new Int16Array(G.titles.length).fill(-1);
  const prev = new Int32Array(G.titles.length).fill(-1);
  const queue = [from];
  dist[from] = 0;
  for (let q = 0; q < queue.length; q++) {
    for (const n of linksOf(queue[q], rules)) {
      if (dist[n] < 0) { dist[n] = dist[queue[q]] + 1; prev[n] = queue[q]; queue.push(n); }
    }
  }
  return { dist, prev };
}

function shortest(fromTitle, toTitle, rules) {
  const a = ids.get(fromTitle), b = ids.get(toTitle);
  if (a === undefined || b === undefined) return null;
  const { dist, prev } = explore(a, rules);
  if (dist[b] < 0) return null;
  const path = [];
  for (let i = b; i >= 0; i = prev[i]) path.unshift(G.titles[i]);
  return path;
}

function pickRace(rules, random = Math.random) {
  const any = list => list[Math.floor(random() * list.length)];
  for (;;) {
    const from = any(all);
    const { dist } = explore(from, rules);
    // Never offer a goal one passage away, even with passages off: the daily race serves both.
    const ends = goals.filter(i => dist[i] >= 2 && dist[i] <= 4 && !G.extra[from].includes(i));
    if (ends.length) return [G.titles[from], G.titles[any(ends)]];
  }
}

function seeded(text) { // small repeatable random generator for the daily race
  let h = 2166136261;
  for (const c of text) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return () => {
    h = (h + 0x6D2B79F5) | 0;
    let t = Math.imul(h ^ (h >>> 15), 1 | h);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/* ---------- Wiki access ---------- */

const cache = new Map();

async function wikiParse(title, extra = {}) {
  const key = title + JSON.stringify(extra);
  if (cache.has(key)) return cache.get(key);
  const url = `${WIKI}/api.php?${new URLSearchParams({
    action: 'parse', page: title, prop: 'text', redirects: 1, disableeditsection: 1,
    format: 'json', formatversion: 2, origin: '*', ...extra })}`;
  const res = await fetch(url, { signal: AbortSignal.timeout(20000) });
  if (res.status === 429) throw new Error('The wiki is asking for a pause. Wait a minute, then try again.');
  if (!res.ok) throw new Error(`The wiki answered with error ${res.status}.`);
  const data = await res.json();
  if (data.error) {
    const err = new Error(data.error.code === 'missingtitle' ? `The wiki has no article called "${title}".` : 'The wiki could not show that article.');
    err.gone = data.error.code === 'missingtitle';
    throw err;
  }
  const page = { title: data.parse.title, html: data.parse.text };
  cache.set(key, page);
  return page;
}

// Current names of the given articles, or null for any that no longer exist.
async function currentNames(titles) {
  const res = await fetch(`${WIKI}/api.php?${new URLSearchParams({
    action: 'query', titles: titles.join('|'), redirects: 1, format: 'json', formatversion: 2, origin: '*' })}`,
  { signal: AbortSignal.timeout(8000) });
  const { query } = await res.json();
  const moved = new Map((query.redirects || []).map(m => [m.from, m.to]));
  const live = new Set(query.pages.filter(p => !p.missing).map(p => p.title));
  return titles.map(t => { const now = moved.get(t) || t; return live.has(now) ? now : null; });
}

const NOT_ARTICLE = /^(Media|Special|Talk|User|User talk|Deepwoken Wiki|Deepwoken Wiki talk|Project|File|Image|File talk|MediaWiki|MediaWiki talk|Template|Template talk|Help|Help talk|Category|Category talk|Forum|Forum talk|GeoJson|User blog|User blog comment|Blog|Blog talk|Module|Module talk|Message Wall|Thread|Board|Board Thread|Topic|Map|Map talk):/i;

function articleLink(href) { // returns {title, section} for links that count as moves
  let url;
  try { url = new URL(href, WIKI); } catch { return null; }
  if (url.origin !== WIKI || !url.pathname.startsWith('/wiki/') || url.search) return null;
  let title, section;
  try {
    title = decodeURIComponent(url.pathname.slice(6)).replace(/_/g, ' ').trim();
    section = decodeURIComponent(url.hash.slice(1));
  } catch { return null; }
  return title && !NOT_ARTICLE.test(title) ? { title, section } : null;
}

/* Article HTML comes from a public wiki, so only known-safe tags and attributes survive.
   Nodes are moved into the page directly and never turned back into text. */
const TAGS = new Set(('A ABBR ARTICLE ASIDE B BDI BIG BLOCKQUOTE BR CAPTION CENTER CITE CODE COL COLGROUP DD DEL DFN DIV DL DT EM FIGCAPTION FIGURE FONT ' +
  'H1 H2 H3 H4 H5 H6 HR I IMG INS KBD LI MARK NAV OL P PRE Q RP RT RUBY S SAMP SECTION SMALL SPAN STRIKE STRONG STYLE SUB SUP TABLE TBODY TD TFOOT TH THEAD TIME TR TT U UL VAR WBR').split(' '));
const ATTRS = new Set('class id style title alt width height colspan rowspan align valign color size bgcolor border cellpadding cellspacing start value data-src data-hash'.split(' '));
const IMAGE = /^https:\/\/(static\.wikia\.nocookie\.net|images\.wikia\.com)\//;

function clean(html, nav) {
  const root = new DOMParser().parseFromString(html, 'text/html').body;
  if (!nav) root.querySelectorAll('.navbox').forEach(n => n.remove());
  root.querySelectorAll('noscript, .embedvideo, .embedvideo-lazymedia, .info-icon, .mw-editsection, .toctogglespan, .wds-tabs__arrow-left, .wds-tabs__arrow-right').forEach(n => n.remove());

  for (const el of [...root.querySelectorAll('*')]) {
    if (!root.contains(el)) continue;
    if (!TAGS.has(el.tagName)) { el.remove(); continue; }
    if (el.tagName === 'STYLE' && !el.dataset.mwDeduplicate) { el.remove(); continue; }

    const href = el.getAttribute('href');
    const src = el.dataset.src || el.getAttribute('src');
    for (const { name } of [...el.attributes]) if (!ATTRS.has(name)) el.removeAttribute(name);
    if (el.id) el.id = `w-${el.id}`; // keeps wiki ids clear of the game's own

    if (el.tagName === 'IMG') {
      el.removeAttribute('data-src');
      if (!IMAGE.test(src || '')) { el.remove(); continue; }
      el.loading = 'lazy';
      el.referrerPolicy = 'no-referrer';
      el.src = src;
    } else if (el.tagName === 'A') {
      const link = href && !el.classList.contains('new') && articleLink(href);
      if (link) {
        el.href = '#';
        el.dataset.title = link.title;
        el.dataset.section = link.section;
        el.draggable = false;
      } else if (href && href[0] === '#') {
        el.href = '#';
        try { el.dataset.jump = decodeURIComponent(href.slice(1)); } catch { el.dataset.jump = href.slice(1); }
      } else {
        const span = document.createElement('span');
        span.className = 'dead';
        span.append(...el.childNodes);
        el.replaceWith(span);
      }
    }
  }
  return root;
}

/* ---------- The game's own links ---------- */

// Article names worth linking when they turn up as plain text, grouped by first word.
const names = new Map();
for (const i of all) {
  const t = G.titles[i];
  if (!/^[A-Z]/.test(t) || /[()]/.test(t) || !(t.includes(' ') || t.length >= 6)) continue;
  const first = t.match(/^\w+/)[0];
  if (!names.has(first)) names.set(first, []);
  names.get(first).push(t);
}
names.forEach(l => l.sort((a, b) => b.length - a.length));

function gameLink(title, text = title) {
  const a = document.createElement('a');
  a.href = '#';
  a.className = 'ours';
  a.title = `${title} (link added by this game)`;
  a.dataset.title = title;
  a.dataset.section = '';
  a.draggable = false;
  a.textContent = text;
  return a;
}

// Links the first plain mention of every article the page names but doesn't link.
function linkMentions(root, here) {
  const taken = new Set([here]);
  root.querySelectorAll('a[data-title]').forEach(a => taken.add(a.dataset.title));
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, n =>
    n.parentElement.closest('a, h1, h2, h3, h4, h5, h6, style, pre, .dead, .toc, .wds-tabs, .navbox, .notice-container')
      ? NodeFilter.FILTER_REJECT : NodeFilter.FILTER_ACCEPT);
  const nodes = [];
  while (walker.nextNode()) nodes.push(walker.currentNode);
  for (const node of nodes) {
    const text = node.data, parts = [], word = /[A-Z]\w*/g;
    let done = 0;
    for (let m; (m = word.exec(text)); ) {
      if (m.index && /[\w'’-]/.test(text[m.index - 1])) continue;
      const title = names.get(m[0])?.find(t => text.startsWith(t, m.index) && !/[\w-]/.test(text[m.index + t.length] || ''));
      if (!title) continue;
      word.lastIndex = m.index + title.length;
      if (taken.has(title)) continue;
      taken.add(title);
      parts.push(text.slice(done, m.index), gameLink(title));
      done = word.lastIndex;
    }
    if (parts.length) node.replaceWith(...parts, text.slice(done));
  }
}

function drawPassages(...titles) { // the first title we have a map entry for
  const id = titles.map(t => ids.get(t)).find(i => i !== undefined);
  const list = id === undefined ? [G.titles.indexOf('Etrea')] : G.extra[id];
  $('passages').replaceChildren(...list.map(i => {
    const li = document.createElement('li');
    li.append(gameLink(G.titles[i]));
    return li;
  }));
}

/* ---------- Race ---------- */

let race = null;
const showOnly = id => {
  ['lobby', 'race', 'result'].forEach(s => { $(s).hidden = s !== id; });
  Scene.screen(id);
};

const clock = {
  total: 0, since: null,
  start() { if (this.since === null) this.since = performance.now(); },
  stop() { if (this.since !== null) { this.total += performance.now() - this.since; this.since = null; } },
  get ms() { return this.total + (this.since === null ? 0 : performance.now() - this.since); },
};

function fmt(ms) {
  const t = Math.floor(ms / 100), s = Math.floor(t / 10), h = Math.floor(s / 3600);
  const mm = Math.floor(s / 60) % 60, ss = String(s % 60).padStart(2, '0');
  return `${h ? `${h}:${String(mm).padStart(2, '0')}` : mm}:${ss}.${t % 10}`;
}
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

async function startRace(from, to, rules, find) {
  const run = race = { from, to, goal: to, rules, find, clicks: 0, path: [], back: [], here: null, busy: false, over: false };
  clock.total = 0; clock.since = null;
  $('peek').textContent = to;
  $('passage-bar').hidden = $('added').hidden = !rules.pass;
  $('trail').replaceChildren();
  $('content').replaceChildren();
  $('passages').replaceChildren();
  $('title').textContent = '';
  resetQuit();
  drawHud();
  showOnly('race');
  // One spare history entry, so the browser's Back button acts as the game's.
  if (!history.state?.race) history.pushState({ race: true }, '');
  run.busy = true;
  $('race').classList.add('busy');
  $('failed').hidden = true;
  $('loading').hidden = false;
  const live = await currentNames([from, to]).catch(() => null); // if this fails, visit() will report it
  if (run !== race || run.over) return;
  run.busy = false;
  if (live?.includes(null)) {
    toLobby();
    choose('surprise');
    return toast('The wiki removed one of those articles, so here is a new race');
  }
  if (live) run.goal = live[1];
  visit(from, { first: true });
}

async function visit(title, { first = false, back = false, section = '' } = {}) {
  const run = race;
  if (!run || run.busy || run.over) return;
  run.busy = true;
  clock.stop();
  $('race').classList.add('busy');
  $('failed').hidden = true;
  $('loading').hidden = false;
  try {
    const page = await wikiParse(title);
    if (run !== race || run.over) return;
    const body = clean(page.html, run.rules.nav);
    if (run.rules.pass) linkMentions(body, page.title);
    const same = page.title === run.here;
    if (!same) {
      if (!first) run.clicks++;
      if (back) run.back.pop(); else if (run.here) run.back.push(run.here);
      run.here = page.title;
      run.path.push({ title: page.title, ms: Math.round(clock.ms), back });
      $('title').textContent = page.title;
      $('source').href = `${WIKI}/wiki/${encodeURIComponent(page.title.replace(/ /g, '_'))}`;
      $('content').replaceChildren(...body.childNodes);
      drawPassages(page.title, title);
      drawTrail();
      if (page.title === run.goal) return finish(true);
    }
    run.busy = false;
    drawHud();
    $('race').classList.remove('busy');
    $('page').focus({ preventScroll: true });
    scrollTo(0, 0);
    if (section) jump(section);
    clock.start();
  } catch (err) {
    if (run !== race || run.over) return;
    run.busy = false;
    $('why').textContent = err.gone ? err.message
      : `${/^The wiki/.test(err.message) ? err.message : "Couldn't reach the Deepwoken Wiki."} The clock is stopped and this click hasn't been counted.`;
    $('retry').hidden = !!err.gone;
    $('stay').textContent = first ? 'Back to setup' : 'Stay here';
    $('retry').onclick = () => visit(title, { first, back, section });
    $('stay').onclick = () => {
      $('failed').hidden = true;
      if (first) return toLobby();
      $('race').classList.remove('busy');
      clock.start();
    };
    $('failed').hidden = false;
  } finally {
    if (run === race) $('loading').hidden = true;
  }
}

function goBack() {
  if (race?.back.length && $('failed').hidden) visit(race.back.at(-1), { back: true });
}

function jump(id) {
  const target = document.getElementById(`w-${id}`);
  if (!target) return;
  scrollTo(0, target.getBoundingClientRect().top + scrollY - document.querySelector('.hud').offsetHeight - 12);
}

function drawHud() {
  $('time').textContent = fmt(clock.ms);
  $('clicks').textContent = race.clicks;
  $('back').disabled = !race.back.length;
}

function drawTrail() {
  const li = document.createElement('li');
  li.textContent = race.here;
  $('trail').append(li);
  $('trail').scrollLeft = $('trail').scrollWidth;
}

setInterval(() => { if (race && !race.over) $('time').textContent = fmt(clock.ms); }, 100);

/* ---------- Result ---------- */

const KEY = 'deepwoken-speedrun';
const store = {
  get runs() { try { const r = JSON.parse(localStorage.getItem(KEY)); return Array.isArray(r) ? r : []; } catch { return []; } },
  set runs(list) { try { localStorage.setItem(KEY, JSON.stringify(list)); } catch { /* storage is off */ } },
};

function finish(won) {
  clock.stop();
  race.over = true;
  race.ms = Math.round(clock.ms);
  $('race').classList.remove('busy');
  $('loading').hidden = $('failed').hidden = true;

  const ideal = shortest(race.from, race.to, race.rules);
  const best = ideal ? ideal.length - 1 : null;
  $('verdict').textContent = won ? `You reached ${race.to}` : `You never reached ${race.to}`;
  $('r-time').textContent = fmt(race.ms);
  $('r-clicks').textContent = race.clicks;
  $('r-best').textContent = best ?? 'Unknown';

  let note = ideal ? 'Here is how it could have gone.' : 'We know of no route either.';
  if (won) {
    const past = store.runs.filter(r => r.from === race.from && r.to === race.to && sameRules(rulesOf(r), race.rules));
    const record = past.length ? Math.min(...past.map(r => r.ms)) : null;
    note = record === null ? 'First time on this route.'
      : race.ms < record ? `New personal best, ${fmt(record - race.ms)} faster than before.`
      : `Your best on this route is still ${fmt(record)}.`;
    if (best !== null && race.clicks < best) note += ' You beat the shortest route we knew.';
    else if (race.clicks === best) note += ' You matched the shortest known route.';
    store.runs = [{ from: race.from, to: race.to, ...race.rules, ms: race.ms, clicks: race.clicks, at: Date.now() }, ...store.runs].slice(0, 200);
  }
  $('note').textContent = note;

  const knot = (text, small, end) => {
    const li = document.createElement('li');
    li.append(text);
    if (small) { const s = document.createElement('small'); s.textContent = small; li.append(s); }
    if (end) li.className = 'end';
    return li;
  };
  $('r-path').replaceChildren(...race.path.map((p, i) =>
    knot(p.title, i ? fmt(p.ms) + (p.back ? ', went back' : '') : '', won && i === race.path.length - 1)));
  $('r-ideal-box').hidden = !ideal;
  if (ideal) $('r-ideal').replaceChildren(...ideal.map((t, i) => knot(t, i && isPassage(ideal[i - 1], t, race.rules) ? 'Pathfinder link' : '', i === ideal.length - 1)));

  race.won = won;
  showOnly('result');
  scrollTo(0, 0);
  $('verdict').focus({ preventScroll: true });
}

// Runs saved before passages could be switched off were all played with them on.
const rulesOf = r => ({ nav: !!r.nav, pass: r.pass !== false });
const sameRules = (a, b) => a.nav === b.nav && a.pass === b.pass;

function isPassage(a, b, rules) {
  const from = ids.get(a), to = ids.get(b);
  return rules.pass && !linksOf(from, { ...rules, pass: false }).includes(to);
}

let quitTimer;
function resetQuit() { clearTimeout(quitTimer); $('quit').classList.remove('sure'); $('quit').textContent = 'Give up'; }

function challengeLink(r) {
  const p = new URLSearchParams({ from: r.from, to: r.to });
  if (r.rules.nav) p.set('nav', 1);
  if (!r.rules.pass) p.set('passages', 0);
  if (r.won) { p.set('ms', r.ms); p.set('clicks', r.clicks); }
  return `${location.href.split('#')[0]}#${p}`;
}

async function copy(text) {
  try { await navigator.clipboard.writeText(text); toast('Challenge link copied'); }
  catch { prompt('Copy this link:', text); }
}

let toastTimer;
function toast(text) {
  $('toast').textContent = text;
  $('toast').hidden = false;
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { $('toast').hidden = true; }, 2600);
}

/* ---------- Article preview ---------- */

function firstWords(root) {
  root.querySelectorAll('aside, table, figure, style, h2, h3, .notice-container, .quote-template, .toc').forEach(n => n.remove());
  return [...root.querySelectorAll('p, li')].map(p => p.textContent.trim()).find(t => t.length > 30) || root.textContent.trim();
}

async function about(title) {
  $('about-title').textContent = title;
  $('about-text').textContent = 'Loading.';
  $('about-img').hidden = true;
  if (!$('about').open) $('about').showModal();
  try {
    const page = await wikiParse(title, { section: 0 });
    if ($('about-title').textContent !== title) return;
    const root = clean(page.html, false);
    const img = root.querySelector('.pi-image img') || [...root.querySelectorAll('img')].find(i => !i.closest('.notice-container') && +i.getAttribute('width') >= 80);
    if (img) { $('about-img').src = img.src; $('about-img').hidden = false; }
    // Some articles have no introduction and open with a "Description" section instead.
    const text = firstWords(root) || firstWords(clean((await wikiParse(title, { section: 1 }).catch(() => ({ html: '' }))).html, false));
    if ($('about-title').textContent !== title) return;
    $('about-text').textContent = !text ? 'The wiki has no introduction for this article.' : text.length > 420 ? `${text.slice(0, 420).replace(/\s+\S*$/, '')}…` : text;
  } catch {
    $('about-text').textContent = "Couldn't load a description from the wiki.";
  }
}

/* ---------- Lobby ---------- */

let level = 'surprise', pair = null;

const lobbyRules = () => ({ nav: $('nav').checked, pass: $('pass').checked });

function setRace(from, to, rules) {
  if (rules) { $('nav').checked = rules.nav; $('pass').checked = rules.pass; }
  pair = [from, to];
  drawRace();
}

// With passages on every article connects to every other, so any pair may be typed in.
// With them off only pairs with a known route are offered, and the boxes just show them.
function drawRace() {
  const rules = lobbyRules();
  $('mode-name').textContent = rules.pass ? 'Pathfinder' : 'Vow of Iron';
  $('mode-note').textContent = rules.pass ? 'Extra links connect every article. Type in any two.' : "Only the wiki's own links. Your race is picked for you.";
  Scene.mode(!rules.pass);
  ['from', 'to'].forEach((id, i) => {
    $(id).value = $(`${id}-show`).textContent = pair[i];
    $(`${id}-box`).hidden = !rules.pass;
    $(`${id}-show`).hidden = rules.pass;
  });
  const path = pair[0] === pair[1] ? null : shortest(...pair, rules);
  $('route').textContent = path ? `Can be done in ${plural(path.length - 1, 'click')}.` : 'Those are the same article. Choose a different one.';
  $('go').disabled = !path;
}

function rulesChanged() {
  if (pair[0] !== pair[1] && shortest(...pair, lobbyRules())) return drawRace();
  choose('surprise');
  toast('No known route with these rules, so here is a new race');
}

function markLevel(name) {
  level = name;
  document.querySelectorAll('[data-level]').forEach(b => b.setAttribute('aria-pressed', b.dataset.level === name));
}

function choose(name) {
  $('challenge').hidden = true;
  markLevel(name);
  if (name !== 'daily') return setRace(...pickRace(lobbyRules()));
  const day = new Date().toISOString().slice(0, 10); // UTC, so everyone gets the same race
  // Picked from the wiki's own links, so it is the same race with passages on or off.
  setRace(...pickRace({ nav: false, pass: false }, seeded(day)));
}

// The random button: one of two names per visit, letters hopping one at a time
// while a single rainbow slides across all of them.
function dressSurprise() {
  const button = $('surprise'), text = Math.random() < 0.5 ? 'Surprise Me' : "I'm Feeling Lucky Today";
  button.setAttribute('aria-label', text);
  const letters = [...text].map(c => {
    const s = document.createElement('span');
    s.ariaHidden = 'true';
    s.textContent = c;
    return s;
  });
  button.replaceChildren(...letters);
  const align = () => letters.forEach(s => s.style.setProperty('--x', `${-s.offsetLeft}px`));
  align();
  document.fonts?.ready.then(align);
  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  const hop = 170, visible = letters.filter(s => s.textContent !== ' '), n = visible.length;
  visible.forEach((s, i) => s.animate([
    { transform: 'none', offset: 0, easing: 'cubic-bezier(.2,.7,.4,1)' },
    { transform: 'translateY(-11px)', offset: 0.5 / n, easing: 'cubic-bezier(.6,0,.8,.3)' },
    { transform: 'none', offset: 1 / n },
    { transform: 'none', offset: 1 },
  ], { duration: hop * n, delay: hop * i, iterations: Infinity }));
}

function toLobby() {
  race = null;
  clock.stop();
  drawLog();
  showOnly('lobby');
  scrollTo(0, 0);
}

function drawLog() {
  const runs = store.runs;
  $('log').hidden = !runs.length;
  $('runs').replaceChildren(...runs.slice(0, 12).map(r => {
    const li = document.createElement('li'), b = document.createElement('button');
    b.type = 'button';
    b.title = 'Set up this race again';
    const name = document.createElement('span'), time = document.createElement('b'), clicks = document.createElement('span');
    name.textContent = `${r.from} to ${r.to}`;
    time.textContent = fmt(r.ms);
    clicks.textContent = plural(r.clicks, 'click');
    b.append(name, time, clicks);
    b.onclick = () => { $('challenge').hidden = true; markLevel(''); setRace(r.from, r.to, rulesOf(r)); scrollTo({ top: 0 }); };
    li.append(b);
    return li;
  }));
}

// Article search box. pair[slot] only ever changes to a real article.
function combo(slot, input, list) {
  let options = [], active = -1;
  const close = () => { list.hidden = true; active = -1; input.setAttribute('aria-expanded', 'false'); input.removeAttribute('aria-activedescendant'); };
  const take = title => { close(); if (title !== pair[slot]) { pair[slot] = title; markLevel(''); $('challenge').hidden = true; } drawRace(); };
  const paint = () => {
    list.replaceChildren(...options.map((t, i) => {
      const li = document.createElement('li');
      li.id = `${list.id}-${i}`;
      li.role = 'option';
      li.ariaSelected = String(i === active);
      li.textContent = t;
      li.onpointerdown = e => { e.preventDefault(); take(t); };
      return li;
    }));
    if (active >= 0) input.setAttribute('aria-activedescendant', `${list.id}-${active}`);
  };
  input.addEventListener('focus', () => input.select());
  input.addEventListener('input', () => {
    const q = input.value.trim().toLowerCase();
    const rank = t => { const l = t.toLowerCase(); return l === q ? 0 : l.startsWith(q) ? 1 : l.includes(q) ? 2 : 3; };
    const found = [[], [], []];
    if (q) all.forEach(i => found[rank(G.titles[i])]?.push(G.titles[i]));
    options = found.flat().slice(0, 8);
    active = options.length ? 0 : -1;
    list.hidden = !options.length;
    input.setAttribute('aria-expanded', String(!list.hidden));
    paint();
    $('route').textContent = q && !options.length ? 'No article has that name.' : 'Choose an article from the list.';
    $('go').disabled = true;
  });
  input.addEventListener('keydown', e => {
    if (e.key === 'Enter' && (!list.hidden || $('go').disabled)) {
      e.preventDefault();
      if (active >= 0) take(options[active]);
    } else if (e.key === 'Escape') { close(); drawRace(); }
    else if (!list.hidden && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
      e.preventDefault();
      active = (active + (e.key === 'ArrowDown' ? 1 : -1) + options.length) % options.length;
      paint();
    }
  });
  input.addEventListener('blur', () => { // a full name typed out counts; anything else is undone
    const typed = input.value.trim().toLowerCase();
    const i = all.find(n => G.titles[n].toLowerCase() === typed);
    take(i === undefined ? pair[slot] : G.titles[i]);
  });
}

function readChallenge() {
  const p = new URLSearchParams(location.hash.slice(1));
  const from = p.get('from'), to = p.get('to');
  const rules = { nav: p.get('nav') === '1', pass: p.get('passages') !== '0' };
  if (from === to || !shortest(from, to, rules)) return false;
  markLevel('');
  setRace(from, to, rules);
  const ms = Number(p.get('ms')), clicks = Number(p.get('clicks'));
  $('challenge').textContent = ms > 0 && ms < 36e6 && Number.isInteger(clicks) && clicks > 0
    ? `You've been challenged. Beat ${fmt(ms)} in ${plural(clicks, 'click')}.` : "You've been challenged to this race.";
  $('challenge').hidden = false;
  return true;
}

/* ---------- Wiring ---------- */

dressSurprise();
document.querySelectorAll('[data-level]').forEach(b => { b.onclick = () => choose(b.dataset.level); });
$('nav').onchange = $('pass').onchange = rulesChanged;
combo(0, $('from'), $('from-list'));
combo(1, $('to'), $('to-list'));
$('peek-lobby').onclick = () => about(pair[1]);
$('peek').onclick = () => about(race.to);
$('setup').onsubmit = e => {
  e.preventDefault();
  startRace(...pair, lobbyRules(), $('find').checked);
};
$('clear').onclick = () => { if (confirm('Clear every run in your logbook?')) { store.runs = []; drawLog(); } };

const follow = e => {
  const tab = e.target.closest('.wds-tabs__tab');
  if (tab) {
    const box = tab.closest('.wds-tabber'), n = [...tab.parentElement.children].indexOf(tab);
    const panels = [...box.children].filter(c => c.classList.contains('wds-tab__content'));
    [...tab.parentElement.children].forEach((t, i) => t.classList.toggle('wds-is-current', i === n));
    panels.forEach((c, i) => c.classList.toggle('wds-is-current', i === n));
    e.preventDefault();
    return;
  }
  const a = e.target.closest('a');
  if (!a) return;
  e.preventDefault();
  if (a.dataset.jump !== undefined) jump(a.dataset.jump);
  else if (a.dataset.title) visit(a.dataset.title, { section: a.dataset.section });
};
$('content').addEventListener('click', follow);
$('passages').addEventListener('click', follow);
$('content').addEventListener('auxclick', e => { if (e.target.closest('a')) e.preventDefault(); });

$('back').onclick = goBack;
$('quit').onclick = () => {
  if ($('quit').classList.contains('sure')) { resetQuit(); return finish(false); }
  $('quit').classList.add('sure');
  $('quit').textContent = 'Really?';
  quitTimer = setTimeout(resetQuit, 3000);
};
$('again').onclick = () => startRace(race.from, race.to, race.rules, race.find);
$('new').onclick = () => { toLobby(); choose('surprise'); };
$('share').onclick = () => copy(challengeLink(race));

addEventListener('keydown', e => {
  if (!race || race.over || !race.find) return;
  if (((e.ctrlKey || e.metaKey) && /^[fg]$/i.test(e.key)) || e.key === 'F3') {
    e.preventDefault();
    toast('Find in page is off for this race');
  }
});
addEventListener('popstate', () => {
  if (!race || race.over) return;
  history.pushState({ race: true }, '');
  goBack();
});
addEventListener('hashchange', () => { if (!race) readChallenge(); });

drawLog();
if (!readChallenge()) choose('surprise');
Scene.screen('lobby');
Scene.start();
})();
