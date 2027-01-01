'use strict';
const $ = (id) => document.getElementById(id);
const gb = (n) => { const v = n / 2 ** 30; return v >= 10 ? String(Math.round(v)) : String(Math.round(v * 10) / 10); };
const mb = (n) => (n < 1e5 ? Math.max(1, Math.round(n / 1e3)) + ' kb' : n < 1e7 ? Math.round(n / 1e5) / 10 + ' mb' : Math.round(n / 1e6) + ' mb');
const big = (n) => (n < 2 ** 30 ? mb(n) : gb(n) + ' gb');  // a backup or a world can be a few mb or a few gb
const clock = (t) => new Date(t).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });

const local = ['localhost', '127.0.0.1'].includes(location.hostname);
let wasOffline = null;
let current = (location.hash.match(/^#(?:console|backups)-([a-z0-9]+)$/) || [])[1] || localStorage.getItem('server') || '', cursor = '', last = null, timer = 0, asking = null, later = null, shown = '', busy = false, turn = 0;

// Where you were when you left, if that's only just now.
function recently() {
  try {
    const away = JSON.parse(localStorage.getItem('away'));
    if (away && Date.now() - away.at < 5 * 60000) return away;
  } catch (error) { /* nothing saved */ }
  return {};
}

// Once in a while at most, so nothing can keep loading the page again and again.
function notLately(what, wait) {
  if (Date.now() - Number(sessionStorage.getItem(what) || 0) < wait) return false;
  sessionStorage.setItem(what, String(Date.now()));
  return true;
}

// The phone app of another panel can show this one inside it, see pcs.js. Its address comes along, and then this page says so with every
// request, because a page inside another one has a sign-in of its own. Only that app can show it: the panel told the browser so.
const framedBy = parent === window ? '' : (new URLSearchParams(location.search).get('app') || '').match(/^(https:\/\/[a-z0-9.-]+(?::\d+)?)?$/)?.[0] || '';
const HOME = framedBy ? '/?app=' + encodeURIComponent(framedBy) : '/', here = () => (framedBy ? HOME : location.pathname);
const tellApp = (what, more) => { if (framedBy) parent.postMessage({ classypanel: what, ...more }, framedBy); };
document.documentElement.classList.toggle('framed', Boolean(framedBy));
let phoneApp = null, resting = false, unproven = false;  // what pcs.js does with more than one pc. another one is showing. and: signed in inside an app, but not yet seen that it lasts
const asleep = () => document.hidden || resting;

// A copy of the page stays on the device, so the app opens right away. It only runs on the panel itself, not in the preview.
const pageBuild = document.documentElement.dataset.build;
if (pageBuild && !framedBy && 'serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js', { updateViaCache: 'none' }).catch(() => {});
if (location.search === '?signin') history.replaceState(null, '', '/' + location.hash);
// A link from a pairing code: it signs this device in. It's taken out of the address first, so it isn't kept anywhere.
const pairing = (location.hash.match(/^#pair=([\w-]{16,64})$/) || [])[1];
// The same goes for a friend's invite link. The code only leaves this page when they press something.
const joining = (location.hash.match(/^#join=([\w-]{8,64})$/) || [])[1];
if (pairing || joining) history.replaceState(null, '', HOME);

// Load the page again, after putting the newest one on the device. If that doesn't work, this one stays for now.
function renew() {
  if (!notLately('renewed', 20000)) return false;
  loadAgain();
  return true;
}
async function loadAgain(asked) {
  const worker = pageBuild && navigator.serviceWorker && navigator.serviceWorker.controller;
  const done = !worker || await new Promise((answer) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = (event) => answer(event.data);
    setTimeout(() => answer(false), asked ? 4000 : 15000);
    worker.postMessage('keep', [port2]);
  });
  if (asked || done && idle()) { sessionStorage.setItem('keepPage', '1'); location.reload(); }
}

// How long to wait for an answer, in seconds. After a phone changes networks, a question can hang for minutes.
function patienceFor(path, body) {
  const what = path.split(/[/?]/).pop(), op = body && body.op;
  if (body instanceof File) return 0;  // an upload takes as long as it takes
  if (!body || ['read', 'extras', 'players'].includes(op) || what === 'rules' || body.do === 'list') return 15;
  return { updates: 240, delete: 150, far: 60, files: 60, notifications: 60 }[what] || 45;
}
const UNSURE = 'no answer came back. your connection may have dropped, so check if it worked before you try again.';
const UNREACHED = 'can\'t reach the panel. check your connection, then try again.';
async function api(path, body) {
  const options = body ? { method: 'POST', headers: { 'X-Classypanel': '1', 'Content-Type': 'application/json' }, body: body instanceof File ? body : JSON.stringify(body) } : {};
  if (framedBy) options.headers = { ...options.headers, 'X-Classypanel-App': framedBy };
  const wait = patienceFor(path, body);
  if (wait) options.signal = AbortSignal.timeout(wait * 1000);
  const response = await fetch(path, { ...options, redirect: 'manual' }).catch((error) => { throw new Error(error.name === 'TimeoutError' && wait > 15 ? UNSURE : UNREACHED); });
  if (response.type === 'opaqueredirect' && framedBy) { tellApp('stuck', { why: 'login' }); throw new Error('signed out of cloudflare'); }  // its sign-in page doesn't open inside another one
  if (response.type === 'opaqueredirect') {  // the Cloudflare login ran out: opening the page from the server brings up its sign-in page
    if (notLately('reloaded', 30000)) { sessionStorage.setItem('keepPage', '1'); location.replace('/?signin' + location.hash); }  // "/" may come from this device, see sw.js
    throw new Error('signed out of cloudflare');
  }
  const data = await response.json().catch(() => null);
  if (!response.ok) throw Object.assign(new Error(data && data.error || (response.status >= 500 ? 'the panel isn\'t answering. it may be restarting, so try again in a minute.' : 'something went wrong')), { status: response.status, data });
  if (!data) throw new Error(UNREACHED);
  if (/^\/api\/(login|join|pair|setup|passkey)$/.test(path) && data.ok) unproven = Boolean(framedBy);
  return data;
}

function day(t) {
  const date = new Date(t), today = new Date(), yesterday = new Date();
  yesterday.setDate(today.getDate() - 1);
  if (date.toDateString() === today.toDateString()) return 'today';
  if (date.toDateString() === yesterday.toDateString()) return 'yesterday';
  return date.toLocaleDateString([], { weekday: 'short', month: 'short', day: 'numeric' });
}

function duration(seconds) {
  const minutes = Math.floor(seconds / 60), hours = Math.floor(minutes / 60), days = Math.floor(hours / 24);
  const say = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');
  if (days) return say(days, 'day') + ' ' + say(hours % 24, 'hour');
  if (hours) return say(hours, 'hour') + ' ' + say(minutes % 60, 'minute');
  return minutes ? say(minutes, 'minute') : 'less than a minute';
}

function showProblem(text) { if (text) buzz([15, 60, 15]); $('problemText').textContent = text || ''; $('problem').hidden = !text; }
$('problemClose').onclick = () => showProblem('');

// ---------- haptics ----------

// A light tap in your hand when something changes: a toggle, another page, or a yes. Sparingly, because too much gets tiresome (Apple and
// Android say the same). Android phones vibrate when a script asks. An iPhone doesn't: since iOS 26.5 it only does it for a finger on a
// real switch. So there the toggles are real switches, and a few buttons have an invisible one on top. The finger lands on its label, the
// button gets that press as always, and nothing else changes. It can be turned off under settings.
const coarse = matchMedia('(pointer: coarse)').matches, vibrates = coarse && 'vibrate' in navigator, switches = coarse && !vibrates && 'switch' in document.createElement('input');
let feels = localStorage.getItem('feel') !== 'off';
function buzz(pattern = 10) { if (vibrates && feels) navigator.vibrate(pattern); }
function feelable(buttons) {
  if (!switches) return;
  for (const button of buttons) {
    const old = button.querySelector('.tap');
    if (old && !feels) old.remove();
    if (old || !feels) continue;
    const label = document.createElement('label'), box = document.createElement('input');
    label.className = 'tap';
    label.setAttribute('aria-hidden', 'true');
    box.type = 'checkbox';
    box.setAttribute('switch', '');
    box.tabIndex = -1;
    // One press gives two clicks: the label's, and then the switch's. The haptic comes right before the second, so that's the one the
    // button gets. This way you feel it before the page does its work, not after.
    label.onclick = (event) => { if (event.target === label) event.stopPropagation(); };
    label.append(box);
    overSwitch(label);
    button.append(label);
  }
}
const FELT = '.views button,.switch button,#tabs button,#logo,#start,#stop,#restart,#confirmYes,#confirmLater';  // the first three are glass bars, see glassBar
function feel() {
  feelable(document.querySelectorAll(FELT));
  if (switches) for (const box of document.querySelectorAll('.switch-box')) if (feels || box === $('feelOn')) box.setAttribute('switch', ''); else box.removeAttribute('switch');
}
if (vibrates) {
  document.addEventListener('click', (event) => { if (event.target.closest('#start,#stop,#restart,#confirmYes,#confirmLater')) buzz(); }, true);  // before the button's own work, so a knock replaces it
  document.addEventListener('change', (event) => { if (event.target.matches('.switch-box')) buzz(); });
  document.addEventListener('input', (event) => { if (event.target.type === 'range') buzz(5); });
}
// Three quick taps, for when the server really starts, stops or restarts. An iPhone gives the first one for the finger. The other two come
// from a script, and iPhones with iOS 26.5 or newer leave those out, so there it's one.
let spare = null;
function knock() {
  buzz([20, 80, 20, 80, 20]);
  if (!switches || !feels) return;
  if (!spare) {
    const box = document.createElement('input');
    spare = document.createElement('label');
    spare.hidden = true;
    box.type = 'checkbox';
    box.setAttribute('switch', '');
    spare.append(box);
    document.body.append(spare);
  }
  for (const wait of [110, 220]) setTimeout(() => spare.click(), wait);
}
$('feelBox').hidden = !vibrates && !switches;
$('feelOn').checked = feels;
$('feelOn').onchange = () => {
  feels = $('feelOn').checked;
  localStorage.setItem('feel', feels ? 'on' : 'off');
  feel();
};

// A short message about something that went fine. It leaves by itself, so nothing that needs doing goes here.
let toasted = 0;
function toast(text, color) {
  clearTimeout(toasted);
  $('toastText').textContent = text;
  $('toast').querySelector('.dot').className = 'dot ' + (color || 'on');
  $('toast').classList.toggle('binned', color === 'trash');  // a can that opens and shuts, instead of the light
  $('toast').classList.add('show');
  buzz([10, 50, 10]);
  toasted = setTimeout(hideToast, 5000);
}
// Small signs of life: a tick on a button that just did its work, a shake for a wrong password, a pulse when the server is up, and faces
// that come and go. Each one answers something, plays once, and is left out for who asks their device for less motion.
function moves(what, frames, time, then, easing, id = '') {
  if (calm.matches || !what.animate) return then && then();
  const one = what.animate(frames, { id, duration: time, easing: easing || 'cubic-bezier(.2,.7,.2,1)' });
  if (then) one.onfinish = one.oncancel = then;
}
// A message that leaves the page fades out where it is, and then what's under it moves up. It counts as gone right away: only the picture of it stays a moment longer.
// The windows do the same. Safari takes a closed one away at once, whatever its style says.
const leaving = new Map();
const fades = window.MutationObserver && new MutationObserver((changes) => {
  for (const box of new Set(changes.map((one) => one.target))) {
    const was = leaving.get(box);
    if (was && (box.tagName === 'DIALOG' ? !box.open : box.hidden)) continue;  // told again that it's gone
    if (was) { leaving.delete(box); was.cancel(); box.style.removeProperty('display'); }
    const dialog = box.tagName === 'DIALOG', before = changes.find((one) => one.target === box).oldValue !== null;
    if (calm.matches || document.hidden || !box.animate || (dialog ? box.open || !before : !box.hidden || before)) continue;
    let how = box.classList.contains('task') ? 'grid' : 'block';
    if (!dialog) {
      box.hidden = false;
      how = getComputedStyle(box).display;
      const there = box.getClientRects().length > 0;
      box.hidden = true;
      if (!there) continue;
    }
    box.style.setProperty('display', how, 'important');
    const fade = box.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 220, easing: 'ease-out', fill: 'forwards' });
    leaving.set(box, fade);
    fade.onfinish = () => {
      const under = [];
      for (let next = dialog ? null : box.nextElementSibling; next; next = next.nextElementSibling) if (!next.hidden) under.push([next, next.getBoundingClientRect().top]);
      leaving.delete(box);
      box.style.removeProperty('display');
      fade.cancel();
      for (const [one, top] of under) { const by = top - one.getBoundingClientRect().top; if (by) moves(one, [{ transform: 'translateY(' + by + 'px)' }, { transform: 'none' }], 220); }
    };
  }
  fades.takeRecords();
});
if (fades) for (const id of ['job', 'waits', 'nobody', 'askFar', 'crash', 'problem']) fades.observe($(id), { attributes: true, attributeFilter: ['hidden'], attributeOldValue: true });
if (fades) for (const box of document.querySelectorAll('dialog')) fades.observe(box, { attributes: true, attributeFilter: ['open'], attributeOldValue: true });
function ticked(button) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), path = document.createElementNS(svg.namespaceURI, 'path');
  for (const old of button.querySelectorAll('.ticks')) old.remove();
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'ticks');
  path.setAttribute('d', 'M6 12.5l4 4 8-9');
  path.setAttribute('pathLength', '1');
  svg.append(path);
  button.append(svg);
  button.classList.add('ticked');
  setTimeout(() => { svg.remove(); if (!button.querySelector('.ticks')) button.classList.remove('ticked'); }, 1200);
}
const shake = (field) => moves(field, [0, -5, 4, -2, 0].map((x) => ({ transform: 'translateX(' + x + 'px)' })), 260);
function hideToast() { $('toast').classList.remove('show'); }
$('toast').onclick = hideToast;

// While its work goes on, a button stays pressed in, and a text link shows a wheel. For a moment at least, so it never just flickers.
async function spin(button, work, label) {
  if (button.classList.contains('busy')) return;
  const before = button.textContent;
  wheel(button, true);
  if (label) button.textContent = label;
  try { return (await Promise.all([work(), new Promise((done) => setTimeout(done, 600))]))[0]; }
  finally {
    wheel(button, false);
    if (label && button.textContent === label) button.textContent = before;
  }
}
// Every wheel goes by the same clock. So one that's drawn again, at the next step or on another page, goes on where the last one was.
function inStep(here) { for (const one of here.getAnimations?.({ subtree: true }) || []) if (one.animationName === 'spin') one.startTime = 0; }
document.addEventListener('animationstart', (event) => { if (event.animationName === 'spin') inStep(event.target); });
function wheel(button, on) {
  button.classList.toggle('busy', on);
  if (on) button.setAttribute('aria-busy', 'true'); else button.removeAttribute('aria-busy');
}

// What's on its way says so: a small wheel with a few words, in the place where it will be. It only shows after a quarter of a second, so what's
// quick never flickers, and what comes in fades in. "waits" does that for a whole box: what's in it is out of sight until "came".
function loading(text) {
  const line = make('p', 'loads');
  line.setAttribute('role', 'status');
  line.append(make('i', 'spin'), text);
  line.since = Date.now();
  return line;
}
const waitLine = (box) => [...box.children].find((one) => one.classList.contains('loads'));
function waits(box, text) {
  if (waitLine(box)) return;
  box.classList.add('waits');
  box.prepend(loading(text));
}
const fadeIn = (box, line) => { if (line && Date.now() - line.since > 250) moves(box, [{ opacity: 0 }, { opacity: 1 }], 200); };
function came(box) {
  const line = waitLine(box);
  if (!line) return;
  box.classList.remove('waits');
  line.remove();
  fadeIn(box, line);
}
// It didn't come. The reason is in the message at the bottom, and here is the way to try again.
function stuck(box, again) {
  const line = waitLine(box);
  if (line) line.replaceChildren('this didn\'t load.', words('try again', () => { line.remove(); box.classList.remove('waits'); again(); }));
}
function looks(id, text) { $(id).replaceChildren(make('i', 'spin'), text); }  // the same, in a line that has its own place

// The logo you see while it opens gives way to the page. The page works right away, the logo only fades on top of it.
function ready() { $('boot').classList.add('gone'); }

function showLogin() {
  ready();
  clearTimeout(timer);
  turn++;
  last = power = saving = null;
  closeMenu();
  closeAsk();
  shrink();
  $('notes').close();
  $('way').close();
  closeTasks(true);
  showProblem('');
  $('panel').hidden = true;
  $('login').hidden = false;
  lightPc();
  $('friendForm').hidden = true;
  $('login').classList.add('asks');  // which form it is comes in a moment, so the wrong one doesn't show first
  $('password').focus();
  // A new panel shows its first-run form instead, until its owner has claimed it.
  api('/api/setup').then((data) => {
    $('loginForm').hidden = data.open;
    $('setupForm').hidden = !data.open;
    if (data.open) $('setupCode').focus();
    if (data.door) friendsDoor(); else ownKey(data.passkey);
  }).catch(() => { /* the sign-in form stays */ }).finally(() => $('login').classList.remove('asks'));
}

let logDay = '';
function addLines(lines, kind, older) {
  if (!lines.length) return;  // most of the time, and measuring costs time too
  const log = $('log');
  const atEnd = log.scrollHeight - log.scrollTop - log.clientHeight < 40 && !fingerIn(log);
  for (const line of lines) {
    const date = new Date(line.time).toDateString();
    if (!older && date !== logDay && (logDay || date !== new Date().toDateString())) log.append(make('div', 'day', day(line.time)));
    if (!older) logDay = date;
    const row = document.createElement('div'), time = document.createElement('time'), text = document.createElement('span');
    row.className = (kind || line.level) + (older ? ' older' : '');
    if (date !== new Date().toDateString()) time.dataset.day = day(line.time);  // shown next to the time when only the problems are
    time.textContent = new Date(line.time).toTimeString().slice(0, 8);
    text.textContent = line.text;
    row.append(time, text);
    log.append(row);
  }
  while (log.childElementCount > (atEnd ? 2000 : 6000)) log.firstElementChild.remove();  // not while you're reading further up: the lines would move away under your finger
  if (atEnd) log.scrollTop = log.scrollHeight;
}

// ---------- the chat ----------

let ids = {};
const faceless = [];  // who has which skin, and the faces that wait for that
let talking = null, chatDay = '', looking = false;

// The console and the chat share one place. The chat counts what you miss while the console is showing.
let feed = localStorage.getItem('feed') === 'chat' ? 'chat' : 'log', missed = 0;
function showFeed(name) {
  if (name !== feed && !SEEK[feed].form.hidden) search(false);
  feed = name;
  if (name === 'chat') missed = 0;
  $('logBox').hidden = name !== 'log';
  $('chatBox').hidden = name !== 'chat';
  $('onlyBad').hidden = name !== 'log';
  $('searchLog').title = name === 'chat' ? 'search the chat' : 'search the console';
  $('searchLog').setAttribute('aria-label', $('searchLog').title);
  $('showLog').setAttribute('aria-pressed', String(name === 'log'));
  $('showChat').setAttribute('aria-pressed', String(name === 'chat'));
  countMissed();
  feeds.place();
  const box = $(name);
  box.scrollTop = box.scrollHeight;
}
function countMissed() {
  $('chatCount').hidden = !missed;
  setText('chatCount', missed > 99 ? '99+' : String(missed));
  $('chatCount').setAttribute('aria-label', missed + ' new');
}

// Only warnings and errors, also the last ones from before what the console shows.
$('onlyBad').onclick = () => {
  const on = $('logBox').classList.toggle('only-bad');
  if (on && !$('searchForm').hidden) search(false);
  $('onlyNote').hidden = !on;  // says what the lit icon means, with a way back
  $('onlyBad').setAttribute('aria-pressed', String(on));
  $('log').scrollTop = $('log').scrollHeight;
};

// Search: the last 90 days of the console or the chat, also what has scrolled out of it. The answers take the place of the live lines
// until you're done.
const SEEK = { log: { form: $('searchForm'), text: $('searchText'), done: $('searchClose'), found: $('found'), note: $('foundNote'), lines: $('foundLines') },
  chat: { form: $('chatSeek'), text: $('chatFind'), done: $('chatDone'), found: $('chatFound'), note: $('chatNote'), lines: $('chatHits') } };
let searchTurn = 0, searchSoon = 0;
function search(on) {
  const seek = SEEK[feed], box = $(feed);
  clearTimeout(searchSoon);
  searchTurn++;
  if (on === seek.form.hidden) $('searchLog').classList.add('moves');
  seek.form.hidden = !on;
  $('searchLog').setAttribute('aria-pressed', String(on));
  if (on && feed === 'log' && $('logBox').classList.contains('only-bad')) $('onlyBad').click();
  seek.found.hidden = true;
  seek.lines.replaceChildren();
  box.parentNode.hidden = false;
  if (on) { seek.text.value = ''; seek.text.focus(); } else box.scrollTop = box.scrollHeight;
}
// The words that were looked for stand out.
function marked(text, low) {
  const at = low ? text.toLowerCase().indexOf(low) : -1;
  return at < 0 ? [text] : [text.slice(0, at), make('mark', '', text.slice(at, at + low.length)), text.slice(at + low.length)];
}
async function find() {
  clearTimeout(searchSoon);
  const where = feed, seek = SEEK[where], words = seek.text.value.trim(), mine = ++searchTurn, id = current;
  seek.found.hidden = words.length < 2;
  $(where).parentNode.hidden = words.length >= 2;
  if (words.length < 2) return;
  looks(seek.note.id, 'searching…');
  seek.lines.setAttribute('aria-busy', 'true');
  let answer = { lines: [] }, note = '';
  try { answer = await api('/api/' + id + '/search?q=' + encodeURIComponent(words) + (where === 'chat' ? '&in=chat' : '')); } catch (error) {
    if (error.status === 401) return showLogin();
    note = error.message;
  }
  if (mine !== searchTurn || id !== current) return;
  seek.lines.removeAttribute('aria-busy');
  const n = answer.lines.length, low = words.replace(/\s+/g, ' ').toLowerCase(), one = where === 'chat' ? ' message' : ' line';
  setText(seek.note.id, note || (!n ? 'nothing found in the last 90 days.' : answer.more ? 'the newest ' + n + one + 's. a longer search finds fewer.' : n + one + (n === 1 ? '' : 's') + ' found.'));
  answer.lines.reverse();
  if (where === 'chat') showHits(answer.lines, low);
  else {
    let date = '';
    seek.lines.replaceChildren(...answer.lines.flatMap((line) => {
      const row = make('div', line.level), text = make('span'), name = day(line.time), head = name === date ? [] : [make('div', 'day', name)];
      date = name;
      text.append(...marked(line.text, low));
      row.append(make('time', '', new Date(line.time).toTimeString().slice(0, 8)), text);
      return [...head, row];
    }));
  }
  seek.lines.scrollTop = seek.lines.scrollHeight;
}
// They look like they do in the chat.
function showHits(lines, low) {
  const live = [talking, chatDay], box = $('chatHits');
  talking = null;
  chatDay = '-';  // so the first one says which day it was too
  box.replaceChildren();
  putChat(box, lines);
  [talking, chatDay] = live;
  for (const words of box.querySelectorAll('p,.nick')) words.replaceChildren(...[...words.childNodes].flatMap((part) => (part.nodeType === 3 ? marked(part.textContent, low) : [part])));
  findFaces();
}
$('searchLog').onclick = () => search(SEEK[feed].form.hidden);
for (const seek of Object.values(SEEK)) {
  seek.done.onclick = () => { search(false); $('searchLog').focus(); };
  seek.text.oninput = () => { clearTimeout(searchSoon); searchSoon = setTimeout(find, 350); };
  seek.text.onkeydown = (event) => { if (event.key === 'Escape') { event.stopPropagation(); event.preventDefault(); seek.done.click(); } };
  seek.form.onsubmit = (event) => { event.preventDefault(); find(); };
}
$('showAll').onclick = () => { $('onlyBad').click(); $('onlyBad').focus(); };

// In the chat, a player's face and name open their page. Only once it's sure that it is a player: a zombie has a name there too.
const hasMods = (data) => Boolean(data && (data.files || data.can?.includes('workshop')));
const hasPlayers = (data) => Boolean(data && (data.files || data.can?.includes('players')));
const isPlayer = (name) => Boolean(Object.hasOwn(ids, name) && ids[name] && hasPlayers(last));
function chatFace(name) {
  const tile = face(name, ids[name]);
  if (!ids[name]) faceless.push({ name, tile });
  tile.dataset.name = name;
  tile.classList.toggle('opens', isPlayer(name));
  return tile;
}
for (const box of [$('chat'), $('chatHits')]) box.addEventListener('click', (event) => {
  const one = event.target.closest && event.target.closest('.opens');
  if (one) openPerson(one.dataset.name || one.textContent);
});

// Names have the color they have in the game.
let colors = {}, looked = 0;
function tint(nick) {
  const color = Object.hasOwn(colors, nick.textContent) ? ' c-' + colors[nick.textContent] : '', name = 'nick' + color + (isPlayer(nick.textContent) ? ' opens' : '');
  if (nick.className !== name) nick.className = name;
  return nick;
}
// What the game says about someone, in the game's colors: joining and leaving is yellow, and an advancement has its name in green, or in
// purple for a challenge. The rest is white. Another player can be named after words like "by".
function newsLine(text, about) {
  const words = make('p', / (joined|left) the game$/.test(text) ? 'came' : ''), won = /^(.* has (made the advancement|completed the challenge|reached the goal) )(\[.+\])$/.exec(text);
  if (about) { words.append(tint(make('span', 'nick', about)), text.slice(about.length)); return words; }  // this game says who it is
  (won ? won[1] : text).split(/(^\w{1,16}(?= )|\b(?:by|escape|fighting|of|to) \w{1,16}\b)/).forEach((part, i) => {
    if (i % 2 === 0) return words.append(part);
    const cut = part.lastIndexOf(' ') + 1;
    words.append(part.slice(0, cut), tint(make('span', 'nick', part.slice(cut))));
  });
  if (won) words.append(make('span', won[2].startsWith('completed') ? 'c-dark_purple' : 'c-green', won[3]));
  return words;
}

// The game tells who's online. Who already left is in the players list.
async function findFaces() {
  if (looking || !hasPlayers(last) || !($('chat').childElementCount || faceless.length) || (!faceless.length && Date.now() - looked < 300000)) return;
  looking = true;
  looked = Date.now();  // the game saves name colors every few minutes, so asking more often is no use
  const id = current;
  try {
    const found = await files({ op: 'players' });
    if (id === current) {
      for (const p of found.players) ids[p.name] = p.id;
      colors = found.colors || {};
    }
  } catch (error) { /* they keep their letter */ }
  looking = false;
  for (const nick of [...$('chat').querySelectorAll('.nick'), ...$('chatHits').querySelectorAll('.nick')]) tint(nick);
  for (const { name, tile } of faceless.splice(0)) {
    if (!ids[name]) continue;
    tile.parentNode?.classList.remove('unsure');
    tile.replaceWith(chatFace(name));
  }
}

function addChat(lines) {
  if (!lines.some((line) => line.chat)) return findFaces();
  const box = $('chat'), atEnd = box.scrollHeight - box.scrollTop - box.clientHeight < 40 && !fingerIn(box);
  putChat(box, lines);
  while (box.childElementCount > 500) box.firstElementChild.remove();
  if (atEnd) box.scrollTop = box.scrollHeight;
  findFaces();
}
function putChat(box, lines) {
  for (const { time, chat } of lines) {
    if (!chat) continue;
    const date = new Date(time).toDateString(), text = chat.text.replace(/\u00a7./g, '');
    if (date !== chatDay && (chatDay || date !== new Date().toDateString())) { box.append(make('p', 'day', day(time))); talking = null; }
    chatDay = date;
    if (!chat.kind) {  // someone joined, left, died or did something special
      const news = make('div', 'news'), words = newsLine(text, chat.about), name = chat.about || (/^(\w{1,16}) /.exec(text) || [])[1];
      words.append(make('time', '', clock(time)));
      if (name) {
        news.append(chatFace(name));
        if (!ids[name]) news.classList.add('unsure');  // the first word may not be a player, so no face until we know
        if (!/ (joined|left) the game$| has (made the advancement|completed the challenge|reached the goal) /.test(text)) news.classList.add('died');
      }
      news.append(words);
      box.append(news);
      talking = null;
      continue;
    }
    const who = chat.kind === 'server' ? '' : chat.who;
    if (!talking || talking.who !== who || talking.by !== chat.by || time - talking.time > 300000) {
      const row = make('div', 'said'), words = make('div'), by = make('div', who ? 'by' : 'by us', who ? undefined : '[Server]');
      if (chat.by) by.append(make('small', '', 'from ' + chat.by));  // someone who helps run it. players only see [Server]
      if (who) by.append(tint(make('span', 'nick', who)));
      let tile;
      if (who) tile = chatFace(who);
      else {
        tile = make('span', 'face');
        const mark = make('img');
        mark.src = 'mark.svg';
        mark.alt = '';
        tile.append(mark);
      }
      by.append(make('time', '', clock(time)));
      words.append(by);
      row.append(tile, words);
      box.append(row);
      talking = { who, by: chat.by, time, words };
    }
    talking.words.append(make('p', chat.kind === 'does' ? 'does' : '', text));
  }
}

// The text starts with a question, which becomes the heading. Red is for what can't be taken back.
function ask(text, label, action, forGood, why, other) {
  const cut = text.indexOf('?') + 1;
  asking = action;
  later = other ? other.action : null;  // a second way to do it, with its own button
  $('confirmLater').hidden = !other;
  $('confirmLater').textContent = other ? other.label : '';
  $('confirmTitle').textContent = text.slice(0, cut);
  $('confirmText').textContent = text.slice(cut).trim();
  $('confirmText').hidden = !$('confirmText').textContent;
  $('whyBox').hidden = !why;
  $('confirmBar').hidden = $('sureBox').hidden = true;
  $('confirmYes').hidden = $('confirmYes').disabled = false;
  $('why').value = $('sure').value = '';
  pickWhy();
  $('confirmNo').textContent = 'cancel';
  $('confirmYes').className = forGood ? 'btn danger' : 'btn solid';
  $('confirmYes').textContent = label;
  feel();  // the new words replaced what was in the buttons
  if (!$('confirm').open) $('confirm').showModal();
  $('confirmNo').focus();
}
// The ready-made reasons fill in the box. Pressing one again empties it.
function pickWhy() { for (const button of $('whys').children) button.setAttribute('aria-pressed', String(button.dataset.why === $('why').value)); }
$('why').oninput = pickWhy;
for (const button of $('whys').children) button.onclick = () => { $('why').value = $('why').value === button.dataset.why ? '' : button.dataset.why; pickWhy(); };
$('why').onkeydown = (event) => { if (event.key === 'Enter') { event.preventDefault(); $('confirmYes').focus(); } };
function closeAsk() { asking = null; $('confirm').close(); }
$('confirm').onclose = () => { if (!$('confirm').open) asking = null; };  // also when it's closed with escape or the back button. it comes a moment later, and by then the next question can be open

// For what throws a whole server away: the button only works once its name is typed.
function askSure(text, name, label, action) {
  ask(text, label, action, true);
  const right = () => $('sure').value.trim().replace(/\s+/g, ' ').toLowerCase() === name.toLowerCase();
  $('sureBox').children[0].textContent = 'type "' + name + '" to delete it';
  $('sureBox').hidden = false;
  $('confirmYes').disabled = true;
  $('sure').oninput = () => { $('confirmYes').disabled = !right(); };
  $('sureBox').onsubmit = (event) => { event.preventDefault(); if (right()) $('confirmYes').click(); };
  $('sure').focus();
}

async function act(action, body) {
  showProblem('');
  busy = true;
  buttons();
  let ok = false;
  try { await api('/api/' + current + '/' + action, body || {}); ok = true; }
  catch (error) { if (error.status === 401) return showLogin(); if (error.data && error.data.instead && error.data.instead.length && action === 'start') askRoom(error.data); else showProblem(error.message); }
  finally { busy = false; }
  await refresh();  // so a wheel turns until the new state is on screen
  return ok;
}

// The start, stop or restart that was pressed here, and the newest backup from before "back up now" was pressed.
let power = null, saving = null;
const POWER = { start: ['starting…', 'the server is online'], restart: ['restarting…', 'the server is back online'], stop: ['stopping…', 'the server is off. the world was saved.'] };
const startedAt = () => last.now - (last.uptime || 0) * 1000;
const newest = () => (last.backups.items[0] || { id: '' }).id;

async function run(action, body) {
  knock();
  const mine = power = { action, since: Date.now(), began: startedAt(), moved: false };
  if (!(await act(action, body)) && power === mine) { power = null; buttons(); }
}

// Is what was pressed finished? The request itself is answered long before the server is really there.
function settle() {
  if (busy) return;
  if (power) {
    const s = last.status, passed = Date.now() - power.since;
    if (['starting', 'stopping'].includes(s)) power.moved = true;
    const there = power.action === 'stop' ? s === 'offline' : s === 'online' && (power.action === 'start' || startedAt() > power.began + 2000);
    // A countdown has its own card, which says when it's done.
    if (there && !working && !(job && job.step === 'done' && !$('job').hidden)) toast(POWER[power.action][1], power.action === 'stop' ? 'off' : 'on');
    if (there || (s === 'crashed' && power.moved) || (!working && passed > 15000)) power = null;
  }
  if (saving !== null && last.backups && !last.backups.running) {
    if (!last.backups.problem && newest() !== saving) toast('backup finished');
    saving = null;
  }
}

// Which of the three is going on, also when it was started by an update or on another device.
function going() {
  if (power) return power.action;
  if (last.status === 'restoring') return null;
  if (working && ['warning', 'stop', 'restart', 'starting'].includes(job.step)) {
    if (job.steps.some((step) => step.id === 'restart')) return 'restart';
    if (job.step !== 'starting') return 'stop';
  }
  return { starting: 'start', stopping: 'stop' }[last.status] || null;
}

function buttons() {
  if (!last || !last.installed) return;
  const s = last.status, off = s === 'offline' || s === 'crashed', now = going();
  $('start').hidden = now ? now !== 'start' : !off;
  $('restart').hidden = now ? now === 'start' : off;
  $('stop').hidden = now ? false : off;
  $('start').disabled = busy || now === 'start';
  $('stop').disabled = busy || off || now === 'stop' || (now === 'restart' && working && job.step !== 'moving') || s === 'stopping' || s === 'restoring';
  $('restart').disabled = $('stop').disabled || now === 'restart';
  for (const action of Object.keys(POWER)) {
    wheel($(action), now === action);
    setText(action, now === action ? POWER[action][0] : action);
  }
  feelable([$('start'), $('restart'), $('stop')]);  // new words replace what was in a button
  drawWaits(now);
  drawCrash(now);
  drawNobody();
  $('command').disabled = $('send').disabled = $('chatText').disabled = $('chatSend').disabled = !last.console || s !== 'online';
  if ($('command').disabled) hideHints();
  if (last.backups) {
    const hold = busy || last.backups.running || s === 'restoring', saves = Boolean(last.backups.running) || saving !== null;
    $('backup').disabled = hold;
    wheel($('backup'), saves);
    setText('backup', saves ? 'backing up…' : 'back up now');
    for (const button of $('backups').querySelectorAll('.item button')) button.disabled = hold;
  }
}

const countdown = () => ' they get a 30 second countdown ' + (last.files ? 'in chat' : 'on their screen') + ' first';
function counted() { return last && last.players && last.players.online ? countdown() + ', and you can still cancel during it.' : ''; }

const reason = () => ({ why: $('why').value.replace(/\p{Cf}/gu, '').trim() });

function who() {
  if (last && last.status === 'not answering') return ' it isn\'t answering, so i can\'t tell if anyone is online.';
  const n = last && last.players ? last.players.online : 0;
  return n ? ' ' + n + (n === 1 ? ' player' : ' players') + ' will be disconnected.' : '';
}

// A row that unfolds what's under it. It stays how you left it when the list is drawn again.
const folded = [];  // every fold, so opening the app again can close them all
function folds(more, rest) {
  const show = (on) => { rest.hidden = !on; more.setAttribute('aria-expanded', String(on)); };
  folded.push(() => show(false));
  more.onclick = () => show(rest.hidden);
}
// A list that can get long is a window of its own (.scrolls): style.css says how high, and the rest of it scrolls. It fades where there's more.
// A list that's only a little too long is there whole, because a few pixels aren't worth scrolling.
function fadeEnds(list) {
  const { scrollTop: at, scrollHeight: all, clientHeight: see } = list;
  if (!mouse.matches) {  // on a phone the fades are there or not, so nearly every step of a scroll changes nothing
    list.classList.toggle('above', at > 4);
    list.classList.toggle('below', all - see - at > 4);
    return;
  }
  list.style.setProperty('--before', Math.max(0, Math.min(28, at)) + 'px');
  list.style.setProperty('--after', Math.max(0, Math.min(44, all - see - at)) + 'px');
}
function fitList(list) {
  const at = list.scrollTop;
  list.classList.remove('whole');
  list.style.maxHeight = '';
  const see = list.clientHeight, over = list.scrollHeight - see, top = list.getBoundingClientRect().top - at;
  if (over >= 48) for (const row of list.children) {  // a row that takes two lines can make it end right after one, and then it looks complete
    const { top: from, height } = row.getBoundingClientRect(), cut = see - (from - top);
    if (cut > height) continue;
    if (cut < height * .3 || cut > height * .7) list.style.maxHeight = Math.round(from - top + height / 2) + 'px';
    break;
  }
  if (over < 48) list.classList.add('whole');
  if (over >= 48 && !list.querySelector('a,button,input')) list.tabIndex = 0; else list.removeAttribute('tabindex');  // so the arrow keys can scroll it
  if (list.scrollTop !== at) list.scrollTop = at;
  fadeEnds(list);
}
const listSizes = new ResizeObserver((all) => { for (const { target } of all) if (target.clientHeight) fitList(target); });
// "of" is what the list is about. Another server or player starts at the top again.
function scrolls(list, of) {
  if (list.dataset.of !== of) { list.dataset.of = of; list.scrollTop = 0; }
  if (!list.dataset.scrolls) {
    list.dataset.scrolls = 'yes';
    list.classList.add('scrolls');
    list.addEventListener('scroll', () => fadeEnds(list), { passive: true });
    listSizes.observe(list);
  }
  fitList(list);
}
// On a phone, the backups are right under the cards: they're about the server too, and the console and the history belong together.
const beside = matchMedia('(min-width: 961px)'), brief = matchMedia('(min-width: 961px) and (min-height: 501px)');  // the same in style.css
const placeBackups = () => $(beside.matches ? 'logsPlace' : 'place').before($('backups'));
beside.addEventListener('change', placeBackups);
placeBackups();
folds($('bannedMore'), $('banned'));
folds($('trashMore'), $('trashRest'));
folds($('devicesMore'), $('devices'));

// The browser saves the file by itself, and shows how far it is. The whole world is in it, so only the owner gets this.
function download(item) {
  const file = make('a');
  file.href = '/api/' + current + '/download?backup=' + item.id;
  file.download = (current === 'minecraft' ? '' : current + '-') + 'server-' + item.id + '.tar.gz';
  document.body.append(file);
  file.click();
  file.remove();
  toast('downloading ' + big(item.size) + (inApp() ? '' : '. your browser shows when it\'s done'), 'wait');
}
// Only the Windows app calls this, because a page can't see how its own download ends. "how" is saved, stopped or broken.
function downloaded(name, how) {
  const what = /server-/.test(name) ? 'the backup' : /copies/.test(name) ? 'the script' : 'the file';
  if (how === 'saved') toast(what + ' is in your downloads folder');
  else toast(how === 'stopped' ? 'download stopped' : what + ' stopped halfway. try it again', how === 'stopped' ? 'off' : 'bad');
  return true;
}

// The newest backup is always in view. The rest are folded away under it.
function drawBackups(data) {
  $('backupProblem').hidden = !data.problem;
  setText('backupProblem', data.problem ? 'the last backup failed. ' + data.problem : '');
  $('backupTest').hidden = !data.untested || (data.items.length > 0 && data.items[0].id > data.untested);  // a newer one takes its place
  // Each computer that keeps copies, and when it last made one. Panels before 1.29.0 only say "copy".
  const copies = (data.copies || (data.copy ? [{ name: data.copy_to, ...data.copy }] : [])).filter((c) => !c.again && !c.soon), late = (c) => !c.time || Date.now() - c.time > 3 * 86400000;
  const bad = copies.some((c) => late(c) || c.failed);
  // One computer reads as a sentence. More read as a list: "last copies: laptop today, 3:57 am; macbook yesterday, 4:02 am."
  const told = (c) => (c.time ? (copies.length > 1 ? c.name + ' ' : 'last copied to ' + c.name + ' ') + day(c.time) + ', ' + clock(c.time) : 'no copy on ' + c.name + ' yet') +
    (c.failed ? ', and its latest try failed' : late(c) && c.time ? ' (has it been off?)' : '');
  const copied = copies.length ? (copies.length > 1 ? 'last copies: ' : '') + copies.map(told).join('; ') + '.' : '';
  // What's coming, and that there's a copy somewhere else, in one quiet line on top of the older ones. A copy that's late gets a line of its own, always in view.
  const next = data.next && data.next > last.now ? 'next one ' + (day(data.next) === 'today' ? 'today' : 'tomorrow') + ', ' + clock(data.next) + '.' : '';
  $('backupNext').hidden = !next && (bad || !copied);
  setText('backupNext', [next, !bad && copied].filter(Boolean).join(' '));
  $('copy').hidden = !bad;
  setText('copy', bad ? copied : '');
  const key = JSON.stringify(data.items) + new Date().toDateString() + last.can?.includes('download');
  if (key === shown) return;
  shown = key;
  const rows = data.items.map((item, i) => {
    const row = make('div', 'item'), text = make('div'), both = make('div', 'buttons'), when = day(item.time) + ', ' + clock(item.time);
    text.append(make('div', 'title', when), make('small', '', (i ? '' : 'newest, ') + big(item.size) + (item.kept ? ', kept from before a version or mode change' : '')));
    const restore = () => ask('restore the backup from ' + when + '? the server stops while it is swapped in. your current world is set aside, not deleted.' + who() + (counted() ? countdown() + '.' : ''), 'restore backup', () => spin(back, () => act('restore', { backup: item.id })));
    const back = link('restore', 'Restore the backup from ' + when, restore);
    const forget = () => ask('delete the backup from ' + when + '? this can\'t be undone.' + (i ? '' : ' it\'s your newest one.') + (copies.some((c) => c.time) ? ' copies on ' + copies.filter((c) => c.time).map((c) => c.name).join(' and ') + ' stay there.' : ''), 'delete backup', async () => { if (await spin(more, () => act('delete', { backup: item.id }))) toast('backup deleted'); }, true);
    const more = dots('Options for the backup from ' + when, () => [
      last.can?.includes('download') && link('download', 'Download the backup from ' + when, () => download(item)),
      ...(data.items.length > 1 ? [link('delete', 'Delete the backup from ' + when, forget, ' danger')] : [])].filter(Boolean));
    const any = last.can?.includes('download') || data.items.length > 1;
    both.append(back, ...(any ? [more] : []));
    row.append(text, both);
    return row;
  });
  const line = $('backupNext');  // it's no news, so with older ones to scroll through it's at the end
  if (rows.length < 2) $('copy').before(line);
  $('backupList').replaceChildren(...(rows.length ? rows : [make('p', '', 'no checked backups yet.')]), ...(rows.length < 2 ? [] : [line]));
  scrolls($('backupList'), current);
}

// The panel was updated while this page was open, so get the new page, unless something is going on here.
let build = '', oldSince = 0;  // when this page was first seen to be an old one
function outdated(data) {
  build = build || data.build;
  const old = data.build !== build || Boolean(pageBuild && !data.build.endsWith('-' + pageBuild));
  oldSince = old ? oldSince || Date.now() : 0;
  return old && idle();
}
// What the menu of pcs says next to the version: only what doesn't happen by itself. The page gets the new one within seconds, unless
// something is open or typed here.
function waitsFor(data) {
  if (oldSince && Date.now() - oldSince > 30000) return { said: 'reload to finish', about: 'the panel was updated. reload this page for the new one', go: () => leaveEditor(() => loadAgain(true)) };
  if (data.newer) return { said: 'get ' + data.newer, about: 'get the new version of classypanel, ' + data.newer, go: () => { leaveEditor(() => { openPage('config'); showPart('release'); installRelease(data.newer); }); } };
  return null;
}
function idle() {
  return !busy && !dirty() && !$('command').value && !$('chatText').value && !document.querySelector('dialog[open]') && $('problem').hidden && !document.querySelector('.busy');
}

let tabs = null, tabShown = '', tabRow = '';
function showTab(id) {
  if (!tabs || id === tabShown) return;
  tabShown = id;
  for (const button of tabs.names) button.setAttribute('aria-pressed', String(button.dataset.id === id));
  tabs.place();
}

const lightOf = (status) => ({ online: 'on', offline: 'off', crashed: 'bad', 'not answering': 'bad' }[status] || 'wait');
let hereShown = null;  // who was online when that was last drawn
// Who's signed in: the owner, or a helper. The page leaves out what a helper can't press, and the panel refuses it too.
const owner = () => !last || !last.me || last.me.role === 'owner';
function drawMe(me) {
  const role = me ? me.role : 'owner';
  if (document.body.dataset.role !== role) document.body.dataset.role = role;
  document.body.dataset.console = me && me.console === false ? 'no' : 'yes';
  $('whoami').hidden = role === 'owner';
  setText('whoami', role === 'owner' ? '' : me.name + ', ' + role);
  setText('myNameNow', role === 'owner' ? '' : me.name);
}

// Someone else signed in on this page. It starts over, so nothing of who was here before is left on it.
let whose = null, startsOver = false;
function changedHands(me) {
  const who = me && me.role !== 'owner' ? String(me.id) : 'owner', other = whose !== null && whose !== who;
  whose = who;
  if (other) { startsOver = true; location.reload(); }
  return startsOver;
}

function draw(data) {
  if (changedHands(data.me)) return;
  if (outdated(data) && renew()) return;
  drawMe(data.me);
  if (!data.servers.some((s) => s.id === data.id)) return switchTo(data.servers[0].id);  // the one this device was on is hidden now
  if ($('version').textContent !== 'version ' + data.version) {
    $('version').textContent = 'version ' + data.version;
    const before = localStorage.getItem('version');
    localStorage.setItem('version', data.version);
    if (before && before !== data.version) toast('updated to version ' + data.version, 'new');
  }
  if (!last || last.id !== data.id) {  // someone can have the same name in both games, with another face
    ids = {};
    colors = {};
    faceless.length = looked = 0;
  }
  last = data;
  current = data.id;
  localStorage.setItem('server', current);  // it opens on this one again, however long it was closed
  setText('host', data.host);
  if (phoneApp) phoneApp.called(data.host, data.version, waitsFor(data));
  if (menu && !menu.from.isConnected) closeMenu();  // its row was drawn again
  $('command').placeholder = 'a command, like ' + (data.can?.includes('options') ? 'players' : 'list');
  ready();
  $('login').hidden = true;
  $('panel').hidden = false;
  $('offline').hidden = true;
  const row = data.servers.map((s) => s.id + ' ' + s.tab).join();
  if (row !== tabRow) {
    if (tabRow) moves($('tabs'), [{ opacity: 0 }, { opacity: 1 }], 220);
    tabRow = row;
    $('tabs').hidden = data.servers.length < 2;  // with one game there's nothing to choose
    $('tabs').classList.toggle('many', data.servers.length > 2);

    const slider = make('i', 'slider');
    slider.hidden = true;
    slider.setAttribute('aria-hidden', 'true');
    $('tabs').replaceChildren(slider, ...data.servers.map((s) => {
      const button = make('button', 'plain');
      button.append(s.tab);
      button.dataset.id = s.id;
      return button;
    }));
    feel();
    tabs = glassBar($('tabs'), (button) => { if (current !== button.dataset.id) pick(button.dataset.id); });
    tabShown = '';
  }
  showTab(current);
  if (tabs) for (const s of data.servers) {
    const button = tabs.names.find((one) => one.dataset.id === s.id), on = s.id === current ? data.status === 'online' : s.on;
    if (!button) continue;
    button.setAttribute('aria-label', s.tab + (on ? ', online' : ', off'));
  }
  $('server').hidden = !data.installed;
  placeFoot();
  $('missing').hidden = data.installed;
  setText('name', data.name);
  $('name').classList.toggle('long', String(data.name).length > 16);  // smaller on a phone, so it doesn't fill the screen
  setText('groupServer', data.name);
  setText('missingName', data.name);
  drawChoose(data);
  if (!data.installed) return drawBuilding(data.building);

  const online = data.status === 'online';
  $('dot').className = 'dot ' + lightOf(data.status);
  lightWorld();
  if (online && upBefore.id === data.id && !upBefore.online) moves($('dot'), [{ boxShadow: '0 0 0 0 rgb(48 164 108/.7)' }, { boxShadow: '0 0 0 12px rgb(48 164 108/0)' }], 900);
  upBefore = { id: data.id, online };
  const tries = data.restarts > 1 ? ' ' + data.restarts + ' times' : '';
  setText('status', { online: 'online for ' + duration(data.uptime || 0) + (data.restarts ? '. it crashed' + tries + ' before that and restarted itself' : ''), starting: data.restarts ? 'it crashed' + tries + ', and is starting again' : 'starting', crashed: 'stopped because of an error', restoring: 'restoring a backup', 'not answering': 'running, but not answering' }[data.status] || data.status);
  setText('players', !online || data.players && !data.players.online ? 'none' : data.players ? data.players.online + ' of ' + data.players.max : 'unknown');
  const here = online && data.players ? data.players : { names: [], ids: {} }, key = data.id + data.status + here.names.join();
  if (key !== hereShown) {
    hereShown = key;
    drawHere(data.id, here);
    if (view === 'players') loadPeople();
  }
  const m = data.memory;
  // Some start commands keep Java from saying what the game itself uses. Then it's what all of it takes, and that isn't a part of what was set.
  const early = m.used && !m.own && data.status === 'starting';
  setText('memory', !m.used ? 'not running' : early ? 'measuring' : gb(m.used) + (m.own && m.limit ? ' of ' + gb(m.limit) : '') + ' gb');
  if (dayOf !== data.id) { dayOf = data.id; for (const what of Object.keys(lately)) $(what + 'Graph').hidden = true; $('dayRow').classList.add('early'); $('dayRow').classList.remove('says'); drawDay(); }  // the other server's day
  drawPlayersBar(online ? data.players : null);
  drawMemoryBar(early ? { ...m, used: null } : m);
  drawDisk(data.disk);
  $('backups').hidden = !data.backups;
  if (logsFor !== data.id) { logsFor = data.id; logsShown = ''; logged = []; $('logs').replaceChildren(loading('getting the history…')); loadLogs(true); }
  if (data.backups) drawBackups(data.backups);
  $('timesBox').hidden = !(data.backups && data.can?.includes('times'));
  $('copiesBox').hidden = !(data.backups && data.can?.includes('copies'));
  $('planBox').hidden = !data.can?.includes('schedule');
  $('backupsBox').hidden = $('timesBox').hidden && $('copiesBox').hidden && $('planBox').hidden;
  $('memoryBox').hidden = !data.can?.includes('memory');
  if (!$('memoryBox').hidden) drawMemory(m); else if (partShown === 'memory') showPart('');
  if (!$('timesBox').hidden) drawTimes(data.backups);
  if (!$('planBox').hidden) drawPlan(data.restarts_at);
  $('views').hidden = !data.files && !data.can?.includes('options');
  $('joinOpen').hidden = !hasPlayers(data);
  if (!$('joinOpen').childNodes.length) nameJoin();
  for (const button of pages) {
    const gone = button.dataset.view === 'mods' ? !hasMods(data) || !owner() : button.dataset.view === 'players' && !hasPlayers(data);
    if (button.hidden !== gone) button.hidden = gone;
  }
  if (coming) land();
  drawJob(data.job);
  if (view === 'config' && owner()) { if (wasOffline !== !online) loadRules(); drawState(); }
  if (wasOffline !== !online) { wasOffline = !online; if (hasMods(data) && owner()) loadExtras(); }  // queued changes may have been applied
  if (data.log.reset) { $('log').replaceChildren(); $('chat').replaceChildren(); logDay = chatDay = ''; talking = null; }
  cursor = data.log.cursor || '';
  if (data.problems) addLines(data.problems, '', true);
  addLines(data.log.lines);
  $('showChat').hidden = !data.chat;
  const wanted = data.chat && localStorage.getItem('feed') === 'chat' ? 'chat' : 'log';
  if (wanted !== feed || $(wanted + 'Box').hidden) showFeed(wanted);
  if (data.players) Object.assign(ids, data.players.ids);
  if (data.chat) addChat([...data.chat, ...data.log.lines]);
  missed = feed === 'chat' || data.log.reset ? 0 : missed + data.log.lines.filter((line) => line.chat && line.chat.kind && line.chat.kind !== 'server').length;
  countMissed();
  settle();
  buttons();
  drawPace(data);
  if (view === 'main' && Date.now() - historyAt > 300000) loadHistory();
  if (!arrived) { arrived = true; fresh(); follow(); }  // a notification may ask for a part of the page
}
let arrived = false;

// Only a slow start gets movement. Starting it right away can nudge the logo.
setTimeout(() => $('boot').classList.add('slow'), 900);

const lightPc = (light) => { const signed = $('login').hidden; tellApp('light', { light, signed }); if (phoneApp) phoneApp.light(light, signed); };
function poll() { if (sliding) timer = setTimeout(poll, 300); else refresh(); }
let misses = 0;  // how many questions in a row got no good answer
async function refresh() {
  clearTimeout(timer);
  if (resting) return;
  const mine = ++turn, asked = Date.now();  // a newer refresh makes this one's answer out of date
  try {
    const data = await api('/api/state?' + new URLSearchParams({ server: current, cursor }));
    if (mine !== turn) return;
    misses = 0;
    unproven = false;
    lightPc('on');
    // A mistake in the page itself isn't a panel that can't be reached.
    try { draw(data); } catch (error) { console.error(error); ready(); $('panel').hidden = false; }
  } catch (error) {
    if (mine !== turn) return;
    if (error.status === 401) {
      lightPc('on');
      if (unproven) tellApp('stuck', { why: 'forgets' });  // the browser didn't keep it, so signing in again won't help
      unproven = false;
      return showLogin();
    }
    if (error.status === 404) current = '';  // that server isn't here any more
    // One miss is normal: a phone that wakes up, or the panel being updated. Saying so right away only makes the page jump.
    if (++misses === 1 && Date.now() - asked < 5000) { if (!asleep()) timer = setTimeout(poll, 1200); return; }
    lightPc('off');
    $('offline').textContent = error.status ? error.message : local ? 'can\'t reach the panel. is the ssh tunnel still open?' : 'can\'t reach the panel right now. it keeps trying by itself.';
    $('offline').hidden = false;
    $('dot').className = 'dot off';  // the last answer may be wrong by now
    lightWorld();
    $('status').textContent = 'unknown right now';
    ready();
    if (!last) $('panel').hidden = false;
  }
  if (!asleep()) timer = setTimeout(poll, 2000);
}

function pick(id) { leaveEditor(() => switchTo(id)); }

// Another server opens on the page you were on. Until its own things are in, the old ones are out of sight and can't be pressed. What
// one server has and the other doesn't goes back a step: a player's page to the players, a section to the settings.
let coming = null;  // { part: the part of the settings that was open } until the server's first answer
function switchTo(id) {
  coming = { part };
  missed = 0;
  closeSettings();
  search(false);
  searchLogs(false);
  closeMenu();
  shrink();
  if (person) showPerson('');
  showWorlds(false);
  closeLink();
  closeFind();
  closeModSet();
  hideOld(true, id);
  historyAt = 0;
  showJoin(false);
  joinAt = null;
  $('peopleSum').textContent = '';
  wasOffline = extras = power = saving = null;
  current = id;
  showTab(id);  // right away, not once the server answers
  cursor = shown = '';
  closeAsk();
  showProblem('');
  refresh();
}

function hideOld(on, id) {
  $('server').classList.toggle('coming', on);
  $('server').classList.toggle('leaving', on);  // the name at the top is still the other one's
  if (on) { const next = last && last.servers.find((one) => one.id === id); looks('coming', next ? 'getting ' + next.tab + '…' : 'getting your server…'); }
  $('coming').hidden = !on;
  for (const box of [document.querySelector('#server .top'), ...document.querySelectorAll('#server .page')]) box.inert = on;
}
async function land() {
  const id = current, open = coming.part;
  coming = null;
  $('server').classList.remove('leaving');
  document.querySelector('#server .top').inert = false;
  const loaded = showView(view);
  if (view === 'config') showPart(open);
  address(view, 'replace', view === 'config' ? part : '');
  await loaded;
  if (id !== current || coming) return;
  hideOld(false);
  if (headed) showSpot(headed);
  headed = '';
}

$('loginForm').onsubmit = async (event) => {
  event.preventDefault();
  await spin(event.submitter || $('loginForm').querySelector('button'), async () => {
    $('loginError').textContent = '';
    try {
      await api('/api/login', { password: $('password').value, ...(!$('helperName').hidden && { name: $('helperName').value.trim() }), ...(!$('loginCode').hidden && { code: $('loginCode').value }) });
      $('password').value = $('loginCode').value = '';
      for (const el of document.querySelectorAll('#loginForm .second')) el.hidden = true;
      cursor = shown = '';
      await refresh();
    } catch (error) {
      if (error.data && error.data.code_needed) {  // the password was right. now the code from their app
        for (const el of document.querySelectorAll('#loginForm .second')) el.hidden = false;
        $('loginCode').value = '';
        $('loginCode').focus();
        if ($('loginCode').hidden === false && error.status === 401) { $('loginError').textContent = ''; return; }
      }
      $('loginError').textContent = error.status ? error.message : 'can\'t reach the panel.';
      if (error.status === 401 || error.status === 403) shake($('loginCode').hidden ? $('password').parentNode : $('loginCode'));
    }
  }, 'signing in…');
};
// A Minecraft server that isn't there yet can be built from its tab, on a new panel.
// When backups run: a few plain choices, and whatever was set some other way.
const TIMES = [[4], [0, 12], [0, 6, 12, 18]];
const hourName = (h) => (h % 12 || 12) + (h < 12 ? ' am' : ' pm');
function timesName(hours) {
  const n = hours.length, apart = 24 / n, even = n > 2 && Number.isInteger(apart) && hours.every((h, i) => h === hours[0] + i * apart);
  const at = n === 1 ? hourName(hours[0]) : hours.slice(0, -1).map(hourName).join(', ') + ' and ' + hourName(hours[n - 1]);
  return (n === 1 ? 'once a day' : n === 2 ? 'twice a day' : n + ' times a day') + (even ? ', every ' + apart + ' hours' : ', at ' + at);
}
function timesReach(hours, keep) {
  const days = keep / hours.length;
  return 'the newest ' + keep + ' are kept, so they go back ' + (days >= 1.5 ? 'about ' + Math.round(days) + ' days' : days >= 1 ? 'a day' : 'about ' + Math.round(days * 24) + ' hours') + '.';
}
function fillTimes(select, hours) {
  const choices = TIMES.some((t) => t.join() === hours.join()) ? TIMES : [...TIMES, hours].sort((a, b) => b.length - a.length || a[0] - b[0]);
  if ([...select.options].map((o) => o.value).join(';') !== choices.map((t) => t.join()).join(';')) {
    select.replaceChildren(...choices.map((t) => new Option(timesName(t), t.join())));
  }
  select.value = hours.join();
}
const pickedHours = (select) => select.value.split(',').map(Number);
function drawTimes(backups) {
  if (document.activeElement === $('times') || $('times').disabled) return;  // not while it's being picked or saved
  fillTimes($('times'), backups.hours);
  setText('timesSum', timesReach(backups.hours, backups.keep));
  sumBackups();
}
// The line on the settings page: how often, and who else keeps them.
let copiers = [];
function sumBackups() {
  setText('backupsSum', [last && last.backups?.hours && timesName(last.backups.hours).split(',')[0], copiers.length && !(last && last.restarts_at) && 'copies on ' + copiers.join(', ')].filter(Boolean).join(', ') + '.' + (last && last.restarts_at ? ' restarts ' + planName(last.restarts_at) + '.' : ''));
}
$('times').onchange = async () => {
  const hours = pickedHours($('times')), before = last.backups.hours;
  $('times').disabled = true;
  try {
    await api('/api/' + current + '/times', { hours });
    last.backups.hours = hours;
    setText('timesSum', timesReach(hours, last.backups.keep));
    sumBackups();
    toast('backups now ' + timesName(hours));
  } catch (error) {
    $('times').value = before.join();
    failed(error);
  } finally {
    $('times').disabled = false;
  }
};

// How much memory the game gets. It's Java's, so it only changes when the game starts. What an amount is good for is from hosting companies'
// measurements and advice in 2026, so it's only a start: from how many gb on, and for whom.
const MEMORY_GOOD = {
  minecraft: [[0, 'too little for most servers.'], [2, 'good for a few friends without mods.'], [4, 'good for up to 20 players, or some mods.'], [6, 'good for a modpack with a few friends.'], [10, 'good for a big modpack, or lots of players.'], [17, 'more than almost any server needs.']],
  zomboid: [[0, 'too little for most servers.'], [3, 'good for a few friends without mods.'], [6, 'good for up to 10 players, or some mods.'], [8, 'good for up to 20 players, or many mods.'], [12, 'good for lots of mods and players.'], [17, 'more than almost any server needs.']],
};
const goodFor = (id, gb) => (MEMORY_GOOD[id] || MEMORY_GOOD.minecraft).findLast(([from]) => gb >= from)[1];
let space = null;  // this computer's memory, with every server in it: see memory_room() in panel.py
const GB = 2 ** 30;
const extra = (id, gb) => (/^zomboid/.test(id) ? 2 : gb * .1 + 300 / 1024);  // what running the game takes besides, in gb, as room.py counts it
// This computer's memory in blocks of 1 gb, like on the overview: each server has its own line, and so do this computer and what's free.
// "set" is what someone chose for a server. The bit that Java takes on top is counted with the computer, so 8 gb is always 8 blocks.
function roomOf(now, about, set, here = () => true) {
  const servers = now.servers.filter((one) => one.most && here(one)).map((one) => {
    const mine = one.id === about && set, gb = mine || one.set || one.most / GB;
    return { id: one.id, name: one.name, gb, more: mine ? extra(one.id, set) : Math.max(0, one.most / GB - gb) };
  });
  servers.sort((a, b) => (b.id === about) - (a.id === about));
  const total = now.total / GB, sold = [2, 4, 6, 8, 12, 16, 20, 24, 32, 40, 48, 64, 96, 128, 192, 256, 384, 512].find((gb) => gb >= total);
  const size = sold && total >= sold * .9 ? sold : Math.ceil(total);  // what's sold as 16 gb says a bit less, because the hardware keeps some
  const wants = (list) => now.system / GB + list.reduce((sum, one) => sum + one.gb + one.more, 0), left = total - wants(servers);
  return { servers, size, left, own: size - servers.reduce((sum, one) => sum + one.gb, 0) - left, alone: total - wants(servers.filter((one) => one.id === about)) };
}
// What to do if it doesn't fit. If it does, the blocks that are free say it.
function roomSays(room) {
  const much = (n) => +Math.max(.1, n).toFixed(1) + ' gb';
  if (room.left >= 0) return [];
  if (room.alone < 0) return [much(-room.alone) + ' more than this pc has.', 'give it less, or the game may stop by itself.'];
  return room.servers.length > 2 ? ['they can\'t all be on at once.', 'together they\'re ' + much(-room.left) + ' too much.'] : ['only one can be on at a time.', 'both together are ' + much(-room.left) + ' too much.'];
}
const roomLines = (room) => [...room.servers.map((one, i) => ({ kind: i ? 'two' : 'one', name: one.name, gb: one.gb, over: i ? 0 : Math.max(0, -room.left) })),
  { kind: 'two', name: 'the pc itself', gb: room.own }, { kind: 'free', name: 'free to allocate', gb: Math.max(0, room.left) }];
// The lines stay on the page, so a change can be seen: a block leaves what's free, and comes in at the server.
function drawBlocks(box, room, words = roomSays(room)) {
  const lines = roomLines(room), across = room.size > 8 ? 16 : 8, key = [room.size, ...lines.map((line) => line.name)].join();
  let per = 1;
  while (room.size / per > 32) per *= 2;
  const first = box.dataset.key !== key;
  if (first) {
    box.dataset.key = key;
    const head = make('p', 'blocks-head', 'this pc has ' + room.size + ' gb' + (per > 1 ? '. one block is ' + per + ' gb' : '')), list = make('ul', 'blocks');
    list.style.setProperty('--across', across);
    list.append(...lines.map((line) => {
      const row = make('li', line.kind), cells = make('span', 'cells');
      cells.setAttribute('aria-hidden', 'true');
      row.append(make('span', 'whose', line.name), make('span', 'much'), cells);
      return row;
    }));
    const said = make('p', 'fits');
    said.setAttribute('role', 'status');
    box.replaceChildren(head, list, said);
  }
  lines.forEach((line, i) => {
    const [, much, cells] = box.children[1].children[i].children, count = line.gb < .05 ? 0 : Math.ceil(line.gb / per - .01), turn = [];
    cells.hidden = !count;
    box.children[1].children[i].hidden = line.kind === 'free' && !line.gb;  // then the words under it say how much is missing
    much.textContent = +line.gb.toFixed(1) + ' gb';
    while (cells.children.length < Math.max(across, Math.ceil(count / across) * across)) { const cell = make('b'); cell.append(make('i')); cells.append(cell); }
    [...cells.children].forEach((cell, n) => {
      const there = n < count, was = cell.classList.contains('there');
      cell.hidden = n >= across && Math.floor(n / across) > Math.floor((Math.max(count, 1) - 1) / across);
      if (there !== was) turn[there ? 'push' : 'unshift'](cell);
      cell.classList.toggle('there', there);
      cell.classList.toggle('near', there && line.over > .01 && (n + 1) * per > line.gb - line.over + .01);
      if (there) cell.children[0].style.width = Math.min(1, line.gb / per - n) * 100 + '%';
    });
    turn.forEach((cell, n) => { cell.style.transitionDelay = first ? '' : Math.round(Math.min(60, 300 / turn.length) * n) + 'ms'; });
  });
  const said = box.children[2], [loud = '', ...rest] = words, text = [loud, ...rest].join(' ');
  said.hidden = !text;
  if (said.textContent !== text) said.replaceChildren(make('strong', '', loud), rest.length ? ' ' + rest.join(' ') : '');
}
const both = (list) => list.join(', ').replace(/, ([^,]*)$/, ' and $1');
async function lookSpace() {
  const id = current;
  try {
    const now = await api('/api/' + id + '/memory', { op: 'look' });
    if (id === current) { space = now; drawMemory(last.memory); }
  } catch (error) { if (error.status === 401) failed(error); else if (!space) $('memoryRoom').hidden = true; }
}
// The most this server can get while the others are off: they can take turns. What was set before may be more than that.
const mostNow = (m) => { let most = m.most; while (space && most > m.least && space.system / GB + most + extra(last.id, most) > space.total / GB) most--; return most; };
let wish = null;  // what's being chosen, until it's saved: the server, and how many gb
const chosenNow = (m) => (wish && wish.id === current ? wish.gb : m.chosen);
function drawMemory(m) {
  const gb = chosenNow(m), most = mostNow(m), full = gb >= most;
  setText('memorySum', m.chosen + ' gb.');
  setText('memoryFor', 'memory for ' + last.name);
  setText('memoryGb', gb + ' gb');
  $('memoryWait').hidden = !m.used || !m.limit || Math.abs(m.limit / GB - gb) < 0.06;
  $('memoryLess').disabled = gb <= m.least;
  $('memoryPlus').disabled = full;
  setText('memoryGood', m.short && gb === m.chosen ? 'it\'s running out of memory. ' + (full ? 'this pc has no more to give, but fewer mods help.' : 'give it a bit more.')
    : gb > most ? 'this pc can give it ' + most + ' gb at most.' : full ? 'that\'s the most this pc can give.' : goodFor(last.id, gb));
  if (partShown !== 'memory') return;
  if (space) { $('memoryRoom').hidden = false; const line = waitLine($('memoryRoom')); drawBlocks($('memoryRoom'), roomOf(space, current, gb)); fadeIn($('memoryRoom'), line); }
}
// It moves right away, and it's saved a moment after the last press.
function pickMemory(gb) {
  const m = last.memory, id = current, to = Math.max(m.least, Math.min(mostNow(m), gb));
  if (to === chosenNow(m)) return;
  if (wish) clearTimeout(wish.timer);
  wish = { id, gb: to, timer: setTimeout(() => keepMemory(id, to), 900) };
  drawMemory(m);
}
async function keepMemory(id, gb) {
  const mine = wish;
  try {
    if (id !== current || gb !== last.memory.chosen) {
      const room = (await api('/api/' + id + '/memory', { gb })).room;
      if (id === current) {
        space = room || space;
        last.memory.chosen = gb;
        toast(last.memory.used ? gb + ' gb from the next restart on' : gb + ' gb from the next start on');
      }
    }
  } catch (error) { failed(error); lookSpace(); }
  if (wish === mine) wish = null;
  if (last && last.memory && last.can?.includes('memory')) drawMemory(last.memory);
}
// One press is one gb. Holding it goes on.
for (const [id, by] of [['memoryLess', -1], ['memoryPlus', 1]]) {
  const button = $(id), step = () => { const now = chosenNow(last.memory); pickMemory(by < 0 ? Math.ceil(now) - 1 : Math.floor(now) + 1); };
  let timer = 0, held = false;
  const stop = () => { clearTimeout(timer); timer = 0; };
  const again = () => { held = true; step(); timer = button.disabled ? 0 : setTimeout(again, 110); };
  button.addEventListener('pointerdown', () => { held = false; stop(); timer = setTimeout(again, 450); });
  for (const type of ['pointerup', 'pointercancel', 'pointerleave']) button.addEventListener(type, stop);
  button.onclick = () => { if (!held) step(); held = false; };
}
// Another game is on, and this one doesn't fit next to it.
function askRoom({ room: now, instead }) {
  const off = both(instead.map((one) => one.name)), room = roomOf(now, current, 0, (one) => one.on || one.id === current);
  const over = +Math.max(.1, -room.left).toFixed(1) + ' gb', playing = instead.filter((one) => one.online), unsure = instead.filter((one) => one.online === null);
  const who = playing.map((one) => (one.names.length ? both(one.names) + (one.names.length === 1 ? ' is' : ' are') : one.online + (one.online === 1 ? ' player is' : ' players are')) + ' playing on ' + one.name + ' and will get a countdown first.').join(' ');
  ask('turn off ' + off.replaceAll('?', '') + ' and start ' + last.name.replaceAll('?', '') + '? they don\'t fit together. ' + (who || (unsure.length ? off + ' doesn\'t say if anyone is playing.' : 'nobody is playing on ' + off + '.')) + ' its world is saved.',
    'turn off and start', () => run('start', { instead: instead.map((one) => one.id) }));
  drawBlocks($('confirmBar'), room, []);
  $('confirmBar').hidden = false;
  if (last.me.role === 'owner' || last.me.console) return;
  $('confirmTitle').textContent = 'not enough memory for ' + last.name;  // they can't turn a server off, so there's nothing to say yes to
  $('confirmText').textContent = 'this pc is ' + over + ' short while ' + off + (instead.length === 1 ? ' is' : ' are') + ' on. ask the owner to turn ' + (instead.length === 1 ? 'it' : 'them') + ' off first.';
  $('confirmYes').hidden = true;
  $('confirmNo').textContent = 'ok';
}
// A restart every day or week. It waits until nobody is online, like "restart when empty".
const DAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const planName = (plan) => 'every ' + (plan.day === null ? 'day' : DAYS[plan.day]) + ' at ' + hourName(plan.hour);
$('planDay').replaceChildren(new Option('never', ''), new Option('every day', 'day'), ...DAYS.map((name, i) => new Option('every ' + name, String(i))));
$('planHour').replaceChildren(...Array.from({ length: 24 }, (_, h) => new Option('at ' + hourName(h), String(h))));
$('planHour').value = '5';
function drawPlan(plan) {
  if ([$('planDay'), $('planHour')].some((one) => one.disabled || one === document.activeElement)) return;  // not while it's being picked or saved
  $('planDay').value = !plan ? '' : plan.day === null ? 'day' : String(plan.day);
  if (plan) $('planHour').value = String(plan.hour);
  $('planAt').hidden = !plan;
  setText('planSum', plan ? 'it waits until nobody has been online for ' + minutes(last.empty_wait) + '.' : 'a fresh start now and then keeps the game quick.');
  sumBackups();
}
$('planDay').onchange = $('planHour').onchange = async () => {
  const day = $('planDay').value, body = day ? { on: true, day: day === 'day' ? null : Number(day), hour: Number($('planHour').value) } : { on: false };
  $('planDay').disabled = $('planHour').disabled = true;
  try {
    last.restarts_at = (await api('/api/' + current + '/schedule', body)).restarts_at;
    toast(last.restarts_at ? 'restarts ' + planName(last.restarts_at) : 'no more planned restarts');
  } catch (error) { failed(error); }
  $('planDay').disabled = $('planHour').disabled = false;
  $('planDay').blur(); $('planHour').blur();
  if (last) drawPlan(last.restarts_at);
};

// ---------- the servers in the row at the top ----------
// The icon at the end of the row opens a box where the owner hides, renames and orders them. Every line stays the same one while it changes, so its eye opens and it glides to its new place.
let shelf = null, renaming = '', held = null, adding = false, addsShown = '';
const shelfRows = new Map();
async function arrange(body) {
  try {
    shelf = await api('/api/servers', body || {});
    drawServers();
    if (body) refresh();
    return true;
  } catch (error) { failed(error); drawServers(); return false; }
}
// What the trash is asked to do takes a moment, and the panel itself restarts on the way. So this asks until it's done, and says if it worked.
async function trashed(body, key, worked) {
  if (!(await arrange(body))) return false;
  for (let left = 900; left && shelf.busy; left--) {
    await new Promise((done) => setTimeout(done, 1000));
    try { shelf = await api('/api/servers', {}); } catch (error) { if (error.status === 401) { failed(error); return false; } }  // otherwise it's restarting
  }
  drawServers();
  refresh();
  if (worked()) return true;
  failed(new Error((shelf.trouble || {})[key] || 'that didn\'t work. nothing was deleted.'));
  return false;
}
function serverRow(id) {
  const line = make('div', 'item'), text = make('div'), name = make('button', 'plain title name'), small = make('small'), grip = make('button', 'plain grip'), look = anEye(), away = make('button', 'away');
  const form = make('form'), input = make('input', 'called'), save = make('button', 'btn small', 'save');
  name.type = grip.type = look.type = away.type = 'button';
  const pencil = make('i');
  pencil.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4.5 19.5l1-4.2L16 4.8a1.8 1.8 0 0 1 2.6 0l.6.6a1.8 1.8 0 0 1 0 2.6L8.7 18.5z"/></svg>';
  name.append(make('span'), pencil);
  grip.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 6.5h.01M15 6.5h.01M9 12h.01M15 12h.01M9 17.5h.01M15 17.5h.01"/></svg>';
  grip.title = 'drag to move';
  away.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg>';
  Object.assign(input, { maxLength: 24, autocomplete: 'off', spellcheck: false, enterKeyHint: 'done' });
  save.type = 'submit';
  form.append(input, save);
  text.append(name, small);
  line.append(grip, text, look, away, form);
  const one = () => shelf.servers.find((s) => s.id === id), close = (back) => { renaming = ''; drawServers(); if (back) name.focus({ preventScroll: true }); };
  name.onclick = () => { renaming = id; input.value = one().tab; drawServers(); input.focus(); input.select(); };
  input.onkeydown = (event) => { if (event.key === 'Escape') { event.stopPropagation(); close(true); } };
  form.onsubmit = (event) => {
    event.preventDefault();
    if (input.value.trim() === one().tab) return close(true);
    spin(save, async () => { if (await arrange({ id, name: input.value })) { close(true); toast(input.value.trim() ? 'renamed' : 'it has its first name again'); } });
  };
  grip.onkeydown = (event) => {
    const ids = shelfIds(), at = ids.indexOf(id), to = { ArrowUp: at - 1, ArrowDown: at + 1, Home: 0, End: ids.length - 1 }[event.key];
    if (to === undefined || held) return;
    event.preventDefault();
    if (to !== at && to >= 0 && to < ids.length) putAt(id, to);
  };
  line.addEventListener('pointerdown', (event) => {  // a finger takes the handle, so that it can scroll everywhere else. a mouse can take any empty place on the line
    if (event.button || held || renaming || shelfRows.size < 2 || !(grip.contains(event.target) || (event.pointerType === 'mouse' && !event.target.closest('button, input')))) return;
    take(line, event, $('rowBox'), (to) => putAt(id, to), drawServers);
  });
  look.onclick = () => showServer(one(), one().hidden);  // an eye and not a switch, or it would look like it turns the server off
  away.onclick = () => removeServer(one());
  return { line, name, small, grip, look, away, form, input };
}
// Dragging one: it follows the pointer, and the others make room. Nothing is moved in the page until it's let go.
const shelfIds = () => [...$('serverList').children].map((line) => [...shelfRows].find(([, row]) => row.line === line)[0]);
function take(line, event, box, put, draw) {
  const list = line.parentNode, lines = [...list.children], from = lines.indexOf(line), high = line.offsetHeight, places = lines.map((one) => [one.offsetTop, one.offsetHeight]);
  const least = places[0][0] - places[from][0], last = places[lines.length - 1], most = last[0] + last[1] - places[from][0] - high, startY = event.clientY, startScroll = box.scrollTop;
  let y = startY, to = from, frame = 0, rest = 0, before = performance.now();
  const follow = () => {
    const by = Math.max(least, Math.min(most, y - startY + box.scrollTop - startScroll)), top = places[from][0] + by;
    line.style.transform = 'translateY(' + by + 'px)';
    to = from;
    lines.forEach((one, i) => {
      if (i === from) return;
      const middle = places[i][0] + places[i][1] / 2, away = i < from ? (top < middle ? high : 0) : (top + high > middle ? -high : 0);
      if (away) to += i < from ? -1 : 1;
      one.style.transform = away ? 'translateY(' + away + 'px)' : '';
    });
  };
  const near = (now) => {  // a long list scrolls along at its ends
    const area = box.getBoundingClientRect(), over = Math.max(0, y - area.bottom + 48) - Math.max(0, area.top + 48 - y), was = box.scrollTop;
    rest = over && held.moved ? rest + Math.sign(over) * Math.max(5, Math.min(48, Math.abs(over))) * Math.min(50, now - before) / 80 : 0;  // the part of a pixel that's left waits for the next frame, so a fast screen doesn't change the speed
    if (Math.trunc(rest)) { box.scrollTop += Math.trunc(rest); rest -= Math.trunc(rest); if (box.scrollTop !== was) follow(); }
    before = now;
    frame = requestAnimationFrame(near);
  };
  const move = (next) => {
    if (next.pointerId !== event.pointerId) return;
    y = next.clientY;
    if (!held.moved && Math.abs(y - startY) < 4) return;
    if (!held.moved) { held.moved = true; list.classList.add('sorting'); line.classList.add('lifted'); }
    follow();
  };
  const end = (keep) => {
    cancelAnimationFrame(frame);
    for (const [name, what] of Object.entries(on)) line.removeEventListener(name, what);
    const { moved } = held;
    held = null;
    if (moved) { if (keep && to !== from) put(to); else draw(); }
    list.classList.remove('sorting');
    line.classList.remove('lifted');
  };
  const on = { pointermove: move, pointerup: (up) => up.pointerId === event.pointerId && end(true), pointercancel: (up) => up.pointerId === event.pointerId && end(false), lostpointercapture: () => end(false) };
  held = { moved: false, drop: () => end(false) };
  for (const [name, what] of Object.entries(on)) line.addEventListener(name, what);
  line.setPointerCapture(event.pointerId);
  frame = requestAnimationFrame(near);
}
let ordering = Promise.resolve(), orders = 0, lastRow = null;
function putAt(id, to) {
  const ids = shelfIds(), one = shelf.servers.find((s) => s.id === id), turn = ++orders;
  ids.splice(ids.indexOf(id), 1);
  ids.splice(to, 0, id);
  lastRow ||= shelf;
  shelf = { ...shelf, servers: [...ids.map((other) => shelf.servers.find((s) => s.id === other)), ...shelf.servers.filter((s) => !ids.includes(s.id))] };
  const order = shelf.servers.map((s) => s.id);
  drawServers();
  setText('rowSays', one.tab + ', ' + (to + 1) + ' of ' + ids.length);
  ordering = ordering.then(async () => {  // one after the other, and only the newest
    if (turn !== orders) return;
    try {
      const answer = await api('/api/servers', { order });
      lastRow = turn === orders ? null : answer;
      if (lastRow) return;
      shelf = answer;
      refresh();
    } catch (error) { if (turn !== orders) return; shelf = lastRow; lastRow = null; failed(error); }
    if (!held) drawServers();
  });
}
function drawServers() {
  if (!shelf) return;
  const all = shelf.servers.filter((one) => !one.removed && (one.installed || !one.hidden)), others = shelf.servers.filter((one) => !all.includes(one)), seen = all.filter((one) => !one.hidden), here = seen.filter((one) => one.installed), list = $('serverList');
  $('serversSort').hidden = shelf.sorted || all.length < 2;
  // One button for every game. What was taken off the list is in there too.
  const games = [...others.filter((one) => !one.installed).map((one) => [one.game, () => addServer(one)]), ...(shelf.another || []).map((game) => [game, () => addAnother(game)])].sort(([a], [b]) => a.localeCompare(b));
  const press = (kind, text, work) => { const one = make('button', kind, text); one.type = 'button'; one.onclick = work; return one; }, back = others.filter((one) => one.installed), trash = shelf.trash || [];
  $('addOpen').hidden = !games.length && !back.length && !trash.length;
  if ($('addOpen').hidden) adding = false;
  $('addOpen').setAttribute('aria-expanded', String(adding));
  $('serverAdd').hidden = !adding;
  const choices = games.map(([game]) => game).join() + '|' + back.map((one) => one.id + one.tab).join() + '|' + trash.map((one) => one.id + one.name + one.size).join();
  if (choices !== addsShown) {  // drawn again only when they change, so a press or a focus isn't lost
    addsShown = choices;
    $('addGames').replaceChildren(...games.map(([game, work]) => press('btn', game, work)));
    $('addBack').replaceChildren(...back.map((one) => press('plain choice', 'put ' + one.tab + ' back', () => addServer(shelf.servers.find((now) => now.id === one.id)))), ...trash.map((one) => {
      const line = press('plain choice', 'put ' + one.name + ' back', () => spin(line, async () => { if (await trashed({ restore: one.id }, 'restore-' + one.id, () => shelf.servers.some((now) => now.id === one.id))) setText('rowSays', one.name + ' is back, and off'); }));
      line.append(make('small', '', 'deleted ' + day(one.deleted) + ', ' + big(one.size)));
      return line;
    }));
    $('addEmpty').hidden = !trash.length;
    setText('addEmpty', trash.length ? 'empty the trash, ' + big(trash.reduce((sum, one) => sum + one.size, 0)) : '');
  }
  const focus = document.activeElement, topOf = (row) => row.line.getBoundingClientRect().top, was = new Map([...shelfRows].map(([id, row]) => [id, row.line.isConnected ? topOf(row) : null]));
  for (const [id, row] of shelfRows) if (!all.some((one) => one.id === id)) { row.line.remove(); shelfRows.delete(id); }
  all.forEach((one, i) => {
    if (!shelfRows.has(one.id)) shelfRows.set(one.id, serverRow(one.id));
    const row = shelfRows.get(one.id), only = !one.hidden && (here.length ? here.length === 1 && here[0] === one : seen.length === 1), called = one.name !== one.tab ? one.name : one.game !== one.tab ? one.game : '';
    if (!list.children[i]) list.append(row.line); else if (list.children[i] !== row.line) list.children[i].before(row.line);
    row.line.classList.toggle('renaming', renaming === one.id);
    row.form.hidden = renaming !== one.id;
    row.name.children[0].textContent = one.tab;
    row.name.setAttribute('aria-label', 'Rename ' + one.tab);
    row.small.className = stopFirst === one.id && one.on ? 'wait' : '';
    // Its light and how it is, like in the menu of pcs, and then what else there is to say.
    const how = !one.installed || row.small.className ? '' : last && last.id === one.id ? last.status : one.status || (one.on ? 'online' : 'offline');
    const more = row.small.className ? 'stop it first, then remove it' : !one.installed ? 'not set up yet' : one.hidden ? 'hidden' : only ? 'the only one, so it stays' : called;
    if (row.small.dataset.says !== how + '|' + more) {
      row.small.dataset.says = how + '|' + more;
      row.small.replaceChildren(...(how ? [make('i', 'dot ' + lightOf(how)), make('span', '', how), ' '] : []), more);
    }
    row.input.placeholder = one.given;
    row.input.setAttribute('aria-label', 'A name for ' + one.tab);
    row.grip.hidden = all.length < 2;
    row.grip.setAttribute('aria-label', 'Move ' + one.tab + ', ' + (i + 1) + ' of ' + all.length + '. use the arrow keys');
    row.line.classList.toggle('unseen', one.hidden);
    row.look.hidden = !one.installed;  // there's nothing to see of it yet, so it's on the list or it isn't
    row.look.disabled = row.away.disabled = only;
    row.away.classList.toggle('not-yet', one.on);
    row.away.setAttribute('aria-label', 'Remove ' + one.tab + ' from the list');
    row.away.title = only ? '' : one.on ? 'stop it first to remove it' : 'remove it from the list';
    row.look.setAttribute('aria-pressed', String(!one.hidden));
    row.look.setAttribute('aria-label', 'show ' + one.tab + ' at the top');
    row.look.title = only ? '' : one.hidden ? 'show it at the top' : 'hide it from the top';
  });
  for (const { line } of shelfRows.values()) { line.style.transform = ''; line.style.transition = 'none'; for (const one of line.getAnimations ? line.getAnimations() : []) if (one.id === 'glide') one.cancel(); }
  const glides = [...shelfRows].map(([id, row]) => [row.line, was.get(id) == null ? 0 : was.get(id) - topOf(row)]);
  for (const [line, by] of glides) { line.style.transition = ''; if (Math.abs(by) > .5) moves(line, [{ transform: 'translateY(' + by + 'px)' }, { transform: 'none' }], 240, null, null, 'glide'); }
  if (focus && focus !== document.activeElement && focus.isConnected) focus.focus({ preventScroll: true });
}
// One press, and it can be pressed again. It only changes the row: a server that's on stays on, with its backups and alerts.
async function showServer(one, on) {
  const before = shelf;
  shelf = { ...shelf, servers: shelf.servers.map((other) => (other.id === one.id ? { ...other, hidden: !on } : other)) };
  drawServers();
  if (!(await arrange({ hidden: shelf.servers.filter((other) => other.hidden).map((other) => other.id) }))) { shelf = before; drawServers(); }
}
$('serversSort').onclick = () => arrange({ order: null });
$('addOpen').onclick = () => {
  adding = !adding;
  drawServers();
  if (!adding) return;
  moves($('serverAdd'), [{ opacity: 0, transform: 'translateY(-6px)' }, { opacity: 1, transform: 'none' }], 200);
  $('serverAdd').scrollIntoView({ block: 'nearest' });
};
// Off the list. Nothing of the server itself is deleted, and "add" brings it back.
const idsOf = (kind, but) => shelf.servers.filter((one) => one[kind] && one.id !== but.id).map((one) => one.id);
let stopFirst = '', stopFirstFor = 0;
async function removeServer(one) {
  if (one.on) {  // unless it was turned off since the menu opened
    if (!(await arrange())) return;
    one = shelf.servers.find((other) => other.id === one.id);
  }
  if (one.on) {
    stopFirst = one.id;
    drawServers();
    setText('rowSays', 'stop ' + one.tab + ' first, then remove it');
    clearTimeout(stopFirstFor);
    stopFirstFor = setTimeout(() => { stopFirst = ''; drawServers(); }, 4000);
    return;
  }
  const go = async () => {
    if (!(await arrange({ removed: [...idsOf('removed', one), one.id] }))) return;
    if (!$('rowBox').hidden) $('rowBox').focus({ preventScroll: true });
    if (one.draft && current === one.id) switchTo(shelf.servers.find((other) => !other.hidden && !other.removed).id);  // its page is gone
  };
  if (!one.installed) return go();
  ask('remove ' + one.tab + ' from the list? its files, worlds and backups all stay, and you can add it back any time.', 'remove', go, false, false,
    one.deletes && { label: 'delete it', action: () => deleteServer(one) });
}
// Its whole folder goes in the trash, where it can be put back from until the owner empties that.
function deleteServer(one) {
  askSure('delete ' + one.tab + '? its worlds, mods, settings and backups go in the trash' + (one.size ? ', ' + big(one.size) : '') + '. until you empty that, you can put it back.', one.tab, 'delete', () => spin($('addOpen'), async () => {
    const elsewhere = () => shelf.servers.find((other) => other.id !== one.id && !other.hidden && !other.removed);
    if (current === one.id && elsewhere()) switchTo(elsewhere().id);  // its page goes away
    if (!(await trashed({ delete: one.id, name: one.tab }, 'delete-' + one.id, () => !shelf.servers.some((other) => other.id === one.id)))) return;
    adding = true;  // unfolded, so it shows where it went and how to put it back
    drawServers();
    setText('rowSays', one.tab + ' is in the trash');
    if (!$('rowBox').hidden) $('rowBox').focus({ preventScroll: true });
  }));
}
$('addEmpty').onclick = () => {
  const names = shelf.trash.map((one) => one.name), all = together(names);
  ask('empty the trash? this deletes ' + all + ' for good, with ' + (names.length > 1 ? 'their' : 'its') + ' worlds and backups. copies on other computers stay there.', 'empty trash', () => spin($('addEmpty'), async () => { if (await trashed({ empty: true }, 'empty', () => !shelf.trash.length)) setText('rowSays', 'the trash is empty'); }), true);
};
async function addServer(one) {
  if (!(await arrange({ hidden: idsOf('hidden', one), removed: idsOf('removed', one) }))) return;
  if (one.installed) return $('rowBox').focus({ preventScroll: true });
  closeRow();
  switchTo(one.id);  // it isn't set up yet, and its page has the steps
}
async function addAnother(game) {  // nothing is made yet: its page asks how it should be
  if (!(await arrange({ add: game }))) return;
  closeRow();
  switchTo(shelf.added);
}
async function openRow() {
  if (!$('rowBox').hidden) return closeRow();
  closeMenu();
  renaming = '';
  adding = false;
  // It opens right away, with what was there last time, and that changes in place once the answer is in.
  if (shelf) drawServers(); else waits($('rowBox'), 'getting your servers…');
  const from = $('rowOpen').getBoundingClientRect(), { clientWidth } = document.documentElement;
  $('rowBox').hidden = false;
  $('rowOpen').setAttribute('aria-expanded', 'true');
  const wide = $('rowBox').offsetWidth, left = Math.max(12, Math.min(clientWidth - wide - 12, from.left + from.width / 2 - wide / 2));
  $('rowBox').style.left = left + 'px';
  $('rowBox').style.top = from.bottom + 10 + 'px';
  $('rowBox').style.transformOrigin = from.left + from.width / 2 - left + 'px 0';
  $('rowBox').focus({ preventScroll: true });
  const had = shelf;
  try {
    const now = await api('/api/servers', {});
    if (shelf === had && !held) { shelf = now; drawServers(); }  // unless something was changed meanwhile
  } catch (error) { failed(error); if (!shelf) closeRow(); }
  came($('rowBox'));
  lookAgain();
}
// The lights stay right for as long as it's open.
let looksAgain = 0;
function lookAgain() {
  clearTimeout(looksAgain);
  if ($('rowBox').hidden) return;
  looksAgain = setTimeout(async () => {
    const had = shelf;
    if (!asleep() && !held && !renaming) try {
      const now = await api('/api/servers', {});
      if (shelf === had && !held && !renaming && !$('rowBox').hidden) { shelf = now; drawServers(); }
    } catch (error) { /* the page itself says so if the panel is gone */ }
    lookAgain();
  }, 5000);
}
function closeRow(back) {
  if ($('rowBox').hidden) return;
  if (held) held.drop();
  $('rowBox').hidden = true;
  $('rowOpen').setAttribute('aria-expanded', 'false');
  if (back) $('rowOpen').focus({ preventScroll: true });
}
$('rowOpen').onclick = openRow;
const inRow = (at) => $('rowBox').contains(at) || $('rowOpen').contains(at) || Boolean(at && at.closest && at.closest('dialog'));
document.addEventListener('pointerdown', (event) => { if (!inRow(event.target)) closeRow(); });
$('rowBox').addEventListener('focusout', (event) => { if (event.relatedTarget && !inRow(event.relatedTarget)) closeRow(); });
$('rowBox').addEventListener('keydown', (event) => { if (event.key === 'Escape') { event.stopPropagation(); if (held) held.drop(); else closeRow(true); } });
window.addEventListener('resize', () => { if (!renaming) closeRow(); });  // a phone's keyboard resizes too
folded.push(() => closeRow());

// A light right of the arrow, only while a server needs someone: the same color as its light in the menu. A crash is over once the server is
// back on, or once its message is closed here.
function drawTrouble({ servers }) {
  const need = servers.filter(({ id, trouble }) => trouble && !(trouble.crash && localStorage.getItem(crashKey(id)) === String(trouble.crash)));
  const lights = need.map((one) => lightOf(one.trouble.status));
  $('rowDot').hidden = !need.length;
  $('rowDot').className = 'dot ' + (lights.includes('bad') ? 'bad' : 'wait');
  $('rowOpen').setAttribute('aria-label', ['Manage servers', ...need.map((one) => one.tab + ' ' + ({ crashed: 'crashed', starting: 'crashed and is starting again' }[one.trouble.status] || 'isn\'t answering'))].join('. '));
}

// A new panel has no servers yet, so it first asks which game it's for. Later the page of a game that isn't set up can put it away.
let choosing = false;
function drawChoose(data) {
  const busyHere = Boolean(data.building && (data.building.running || data.building.lines.length)), ask1 = Boolean(data.choose) && !busyHere && (data.choose === 'first' || choosing);
  $('choose').hidden = !ask1;
  $('missingRest').hidden = ask1;
  document.body.classList.toggle('no-tabs', ask1);  // the last server that's shown keeps its tab, or hiding one looks like hiding both
  $('rowOpen').hidden = ask1;
  drawTrouble(data);
  if ($('tabs').hidden !== ask1) { $('tabs').hidden = ask1; if (!ask1) tabs.place(); }
  if (ask1 && !$('chooseFrom').children.length) pickGames();
  const another = Boolean(data.building && data.building.draft);
  $('notThis').hidden = !owner() || (another ? data.building.running : busyHere) || !(data.choose || data.servers.length > 1);
  setText('notThisGo', another ? 'never mind, don\'t add it' : data.choose ? 'choose another game' : 'don\'t need this? hide ' + (data.servers.find((s) => s.id === data.id) || {}).tab);
}
async function pickGames() {
  waits($('chooseFrom'), 'looking which games there are…');
  try { shelf = await api('/api/servers', {}); } catch (error) { failed(error); return stuck($('chooseFrom'), pickGames); }
  const all = [...shelf.servers].sort((a, b) => a.tab.localeCompare(b.tab)), choice = (text, ids) => {
    const one = make('button', 'btn', text);
    one.type = 'button';
    one.onclick = () => spin(one, async () => {
      choosing = false;
      if (await arrange({ hidden: all.filter((s) => !ids.includes(s.id)).map((s) => s.id), removed: [] })) switchTo(ids[0]);
    });
    return one;
  };
  came($('chooseFrom'));
  $('chooseFrom').replaceChildren(...all.map((one) => choice(one.tab, [one.id])), choice(all.length === 2 ? 'both' : 'all of them', all.map((one) => one.id)));
}
$('notThisGo').onclick = async () => {
  if (last.choose) { choosing = true; drawChoose(last); return $('chooseTitle').focus(); }
  const id = current;
  try { shelf = await api('/api/servers', {}); } catch (error) { return failed(error); }
  if (last.building && last.building.draft) return removeServer(shelf.servers.find((one) => one.id === id));
  await showServer(shelf.servers.find((one) => one.id === id), false);
  toast('hidden. the arrow at the top brings it back');
};

let buildFilled = '';
const BUILD_WORDS = {
  minecraft: { none: 'no minecraft server on this computer yet. choose how it should be, and the panel builds it, with checked backups, the whitelist on, and a console.', memory: '',
    terms: 'i agree to mojang\'s eula', why: 'minecraft\'s server only runs once you do.', first: 'minecraft only runs once you agree to mojang\'s eula.' },
  zomboid: { none: 'no zomboid server on this computer yet. the panel gets it from steam, about 7 gb, and sets it up with checked backups, the whitelist on, and a console. mods, maps and all of its settings come after that.', memory: ' 4 is fine for a few friends.',
    terms: 'i agree to steam\'s subscriber agreement', why: 'the server comes from steam, without an account.', first: 'steam only gives the server to people who agree to its terms.' },
};
// What's different when it's another one, next to what's here.
const ANOTHER = {
  minecraft: { none: 'another minecraft server, next to what you have. it gets its own world, mods, settings and backups.', name: 'players see it in their list of servers.' },
  zomboid: { none: 'another zomboid server, next to what you have. it gets its own saves, mods, settings and backups. the panel gets it from steam, about 7 gb.', name: 'what it\'s called here.' },
};
const buildWords = () => {
  const { building } = last || {}, game = building && BUILD_WORDS[building.game] ? building.game : 'minecraft';
  return { ...BUILD_WORDS[game], ...(building && building.draft && ANOTHER[game]) };
};
// Whether another server can be on together with the ones that are here. If not, it can still be built, and they take turns.
function sayFits() {
  const { room } = last.building || {}, gb = Number($('buildMemory').value), one = room && room.others.length === 1, names = room && room.others.join(' and ');
  if (!room) return;
  $('buildMemoryNote').classList.toggle('low', gb > room.fits);
  setText('buildMemoryNote', gb > room.most ? 'this pc can give it up to ' + room.most + ' gb.' : gb <= room.fits ? 'up to ' + room.fits + ' gb fits while ' + names + (one ? ' is' : ' are') + ' on.'
    : 'too much while ' + names + (one ? ' is' : ' are') + ' on, so they take turns. ' + (room.fits ? room.fits + ' gb would fit.' : 'giving ' + (one ? names : 'one of them') + ' less memory makes room.'));
}
$('buildMemory').oninput = sayFits;
function drawBuilding(building) {
  const going = Boolean(building && (building.running || building.lines.length));
  const words = buildWords(), zomboid = Boolean(building && building.game === 'zomboid');
  $('missingText').textContent = building ? words.none + (building.helpers ? ' your helpers don\'t see it until you choose that in the settings.' : '')
    : 'not installed yet. once this server exists, this page gets the same controls: start and stop, console, players and backups.';
  $('buildForm').hidden = !building || building.running;
  $('adoptBox').hidden = !building || !building.adopt || going;
  $('building').hidden = !going;
  if (!building) return;
  setText('adoptCommand', building.adopt || '');
  if (buildFilled !== current) {
    buildFilled = current;
    $('buildNameRow').hidden = !building.draft;
    $('buildNameNote').textContent = words.name || '';
    $('buildName').value = (last.servers.find((one) => one.id === current) || {}).tab || last.name;
    $('buildMemoryNote').classList.remove('low');
    for (const row of $('buildForm').querySelectorAll('[data-build]')) row.hidden = zomboid;
    $('buildTerms').textContent = words.terms;
    $('buildWhy').textContent = words.why;
    $('buildEula').href = building.eula;
    $('buildAgree').checked = false;
    $('buildError').textContent = '';
    const suggest = building.room ? Math.max(zomboid ? 2 : 1, Math.min(4, building.room.fits || building.room.most)) : zomboid ? Math.max(2, Math.min(4, building.memory - 3)) : building.memory > 14 ? 12 : building.memory > 3 ? building.memory - 2 : 1;
    $('buildMemory').min = zomboid ? 2 : 1;
    $('buildMemory').value = suggest;
    $('buildMemoryNote').textContent = 'this computer has ' + building.memory + ' gb. what\'s left is for the computer itself.' + words.memory;
    $('buildMemory').max = building.room ? building.room.most : 64;
    sayFits();
    fillTimes($('buildTimes'), [0, 12]);
    $('buildTimes').onchange();
  }
  $('buildingTitle').textContent = building.running ? 'building…' : building.failed ? 'the build stopped' : 'built';
  const [step, percent] = buildStep(building.lines);
  $('buildingNow').hidden = !building.running;
  setText('buildingStep', step + (percent === null ? '' : ': ' + percent + '%'));
  if (percent === null) $('buildingBar').removeAttribute('value'); else $('buildingBar').value = percent;
  if (building.failed && !buildFailed) openBuilding(true);  // then those lines are what matters
  buildFailed = Boolean(building.failed);
  setText('buildingLines', building.lines.join('\n').replace(/\x1b?\[\d*m/g, ''));
}
let buildFailed = false;
function openBuilding(on) {
  $('buildingLines').hidden = !on;
  $('buildingMore').setAttribute('aria-expanded', String(on));
  if (on) $('buildingLines').scrollTop = $('buildingLines').scrollHeight;
}
$('buildingMore').onclick = () => openBuilding($('buildingLines').hidden);
// What the build is doing, in words, from the newest line that says so. Steam and Linux write for people who know them.
const BUILD_STEPS = [[/state \(0x\w+\) downloading, progress: ([\d.]+)/, 'downloading the game'], [/state \(0x\w+\) verifying\b.*progress: ([\d.]+)/, 'checking the download'],
  [/state \(0x\w+\) committing, progress: ([\d.]+)/, 'putting the game in place'], [/^The server is ready|fully installed/, 'almost done'], [/^Downloading Zomboid|Steam's downloader|steamcmd/, 'talking to steam'],
  [/^(Downloading|Getting|Installing) .*(minecraft|fabric|neoforge|paper|server)/i, 'getting minecraft'], [/needs Java|^(Get|Hit|Ign):\d|^(Unpacking|Setting up|Preparing to unpack|Selecting) /, 'getting java, which minecraft needs']];
function buildStep(lines) {
  for (let i = lines.length - 1; i >= 0; i--) for (const [pattern, words] of BUILD_STEPS) {
    const found = pattern.exec(lines[i]);
    if (found) return [words, found[1] && /^[\d.]+$/.test(found[1]) ? Math.floor(Number(found[1])) : null];
  }
  return ['getting ready', null];
}
// How full the disk is, and what fills it once the panel has counted that: every server's worlds and backups, and the rest.
let diskShown = '';
function drawDisk(d) {
  setText('disk', gb(d.used) + ' of ' + gb(d.total) + ' gb');
  const parts = d.worlds == null ? [] : [{ name: 'worlds', size: d.worlds, kind: 'one' }, { name: 'backups', size: d.backups, kind: 'two' }, { name: 'other', size: d.used - d.worlds - d.backups, kind: 'system' }];
  const free = d.free ?? d.total - d.used, low = free < d.total / 10, key = [d.total, gb(free), ...parts.map((p) => big(p.size))].join();
  if (key === diskShown) return;
  diskShown = key;
  $('diskBar').hidden = !parts.length;
  const box = roomBar(parts, d.total, 'what fills the disk', big);
  if (low) {  // the end of what's used is orange, whatever it is
    let at = 0;
    box.firstElementChild.replaceWith(stripOf(parts.flatMap((part) => { const from = at, to = at += part.size / d.total, cut = Math.max(from, Math.min(to, NEAR)); return [[part.kind, cut - from], ['near', to - cut]]; })));
  }
  const old = $('diskBar').querySelector('.strip'), now = box.firstElementChild, kinds = (strip) => [...strip.children].map((one) => one.className).join();
  const words = make('small', low ? 'low' : '', (low ? 'only ' : '') + gb(free) + ' gb free'), more = low ? [make('p', 'long', 'delete old backups to make room.')] : [];
  if (old && kinds(old) === kinds(now)) {  // the same pieces, so they only change size
    [...now.children].forEach((one, i) => { if (one.style.getPropertyValue('--long')) old.children[i].style.setProperty('--long', one.style.getPropertyValue('--long')); });
    for (const one of [...$('diskBar').children]) if (one !== old.parentNode) one.remove();
    old.parentNode.children[1].replaceWith(box.children[1]);
    old.parentNode.before(words);
    old.parentNode.after(...more);
  } else { $('diskBar').replaceChildren(words, box, ...more); fitted(now); }
  $('split').replaceChildren(...(parts.length ? [roomBar(parts, d.total, 'what fills the disk', big).lastElementChild] : []));  // it's under the cards, and folded
  drawSplit();
}
function drawSplit() {
  const some = $('split').childElementCount > 0, open = some && localStorage.getItem('splitOpen') === 'yes';
  $('splitMore').disabled = !some;
  $('splitMore').setAttribute('aria-expanded', String(open));
  $('activity').classList.toggle('split-open', open);
}
$('splitMore').onclick = () => { if (localStorage.getItem('splitOpen') === 'yes') localStorage.removeItem('splitOpen'); else localStorage.setItem('splitOpen', 'yes'); drawSplit(); };
// What each kind of server is for, and what the version box means for it.
const KIND_NOTES = {
  modded: ['fabric, so mods from the game page work. you can switch to vanilla and back later.', 'leave it empty for the newest release.'],
  neoforge: ['for mods and modpacks made for neoforge. fabric has the most mods, so pick this if yours need it.', 'leave it empty for the newest one neoforge has finished.'],
  paper: ['runs plugins, and runs faster. it stays a paper server: it can\'t switch to fabric later.', 'leave it empty for the newest one paper has a stable build for.'],
  datapacks: ['minecraft as it comes, with datapacks. you can add fabric, neoforge or forge for mods later, on the game page.', 'leave it empty for the newest release.'],
};
$('buildKind').onchange = () => { [$('buildKindNote').textContent, $('buildVersionNote').textContent] = KIND_NOTES[$('buildKind').value] || KIND_NOTES.modded; };
$('buildKind').onchange();
$('buildTimes').onchange = () => { $('buildTimesNote').textContent = timesReach(pickedHours($('buildTimes')), 12) + ' you can change it later.'; };
$('buildForm').onsubmit = async (event) => {
  event.preventDefault();
  $('buildError').textContent = '';
  if (!$('buildAgree').checked) { $('buildError').textContent = buildWords().first; return; }
  const memory = Number($('buildMemory').value);
  await spin($('buildGo'), async () => {
    try {
      await api('/api/' + current + '/build', { name: $('buildNameRow').hidden ? undefined : $('buildName').value, version: $('buildVersion').value.trim() || 'latest', mode: $('buildKind').value, memory, hours: pickedHours($('buildTimes')), eula: true });
      $('buildForm').hidden = true;
      refresh();
    } catch (error) { if (error.status === 401) return showLogin(); $('buildError').textContent = error.status ? error.message : 'can\'t reach the panel.'; }
  }, 'starting…');
};
// An eye in the same lines as the other icons. A line goes through it while aria-pressed is false.
function anEye() {
  const button = make('button', 'eye'), svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  for (const [name, d] of [['shape', 'M2.8 12C5 7.9 8.2 5.8 12 5.8s7 2.1 9.2 6.2c-2.2 4.1-5.4 6.2-9.2 6.2S5 16.1 2.8 12z'], ['pupil', 'M12 9.2a2.8 2.8 0 1 0 0 5.6a2.8 2.8 0 1 0 0-5.6z'], ['slash', 'M4.5 4.5l15 15']]) {
    const path = document.createElementNS(svg.namespaceURI, 'path');
    path.setAttribute('d', d);
    path.setAttribute('class', name);
    svg.append(path);
  }
  button.append(svg);
  return button;
}
// The eye in a password field. Pressing it shows what you typed. Sending the form always hides the password again.
function withEye(input) {
  const box = make('span', 'secret'), button = anEye();
  button.type = 'button';
  button.setAttribute('aria-label', 'show password');
  if (input.parentNode) input.before(box);
  box.append(input, button);
  const show = (on) => {
    if ((input.type === 'text') === on) return;
    const at = [input.selectionStart, input.selectionEnd], typing = document.activeElement === input;
    input.type = on ? 'text' : 'password';
    if (typing) input.setSelectionRange(...at);  // some browsers put the cursor somewhere else
    button.setAttribute('aria-pressed', String(on));
  };
  button.setAttribute('aria-pressed', 'false');
  button.onmousedown = (event) => event.preventDefault();  // the cursor and the keyboard stay where they are
  button.onclick = () => show(input.type === 'password');
  input.autocapitalize = 'off';
  input.setAttribute('autocorrect', 'off');
  input.spellcheck = false;
  return box;
}
document.querySelectorAll('.login input[type=password],.passes input[type=password]').forEach(withEye);
document.addEventListener('submit', () => { for (const button of document.querySelectorAll('.secret .eye')) if (button.getAttribute('aria-pressed') === 'true') button.onclick(); }, true);

// A helper signs in with their name too. The first time, they bring the invite code instead.
$('asHelper').onclick = () => {
  const on = $('helperName').hidden;
  for (const el of document.querySelectorAll('#loginForm .helper')) el.hidden = !on;
  $('helperName').required = on;
  $('asHelper').textContent = on ? 'i\'m the owner' : 'i\'m not the owner';
  $('ownerName').disabled = on;  // so a password manager keeps the helper's name, not the panel's
  drawKey();
  (on ? $('helperName') : $('password')).focus();
};
$('haveInvite').onclick = () => { $('loginForm').hidden = true; $('joinForm').hidden = false; $('inviteCode').focus(); };
$('joinBack').onclick = () => { $('joinForm').hidden = true; $('loginForm').hidden = false; $('password').focus(); };
$('joinForm').onsubmit = async (event) => {
  event.preventDefault();
  $('joinError').textContent = '';
  if ($('joinPassword').value !== $('joinPasswordAgain').value) { $('joinError').textContent = 'the two passwords aren\'t the same.'; return; }
  await spin(event.submitter || $('joinForm').querySelector('button[type=submit]'), async () => {
    try {
      await api('/api/join', { code: $('inviteCode').value, name: $('joinName').value, password: $('joinPassword').value });
      for (const id of ['inviteCode', 'joinName', 'joinPassword', 'joinPasswordAgain']) $(id).value = '';
      $('joinForm').hidden = true;
      $('loginForm').hidden = false;
      cursor = shown = '';
      await refresh();
    } catch (error) { $('joinError').textContent = error.status ? error.message : 'can\'t reach the panel.'; }
  }, 'joining…');
};

// Signing in. Each thing has a line that says how it is now, and a button that opens its steps in one window. That window ends with a page
// that says it worked and what's different from now on, so nobody has to guess.
let twoStep = null;
function openWay(form, title) {
  for (const one of $('way').querySelectorAll('.way')) one.hidden = one.id !== form;
  for (const input of $('way').querySelectorAll('.way input:not([type=text][hidden])')) input.value = '';
  for (const line of $('way').querySelectorAll('.bad')) line.textContent = '';
  $('wayTick').hidden = true;
  $('passkeyWait').hidden = true;
  setText('wayTitle', title);
  feel();
  if (!$('way').open) $('way').showModal();
}
function wayDone(title, text) {
  openWay('wayDone', title);
  setText('wayText', text);
  $('wayTick').hidden = false;
  buzz([10, 50, 10]);
  $('wayClose').focus();
}
$('wayClose').onclick = () => $('way').close();
for (const button of document.querySelectorAll('.way-no')) button.onclick = () => $('way').close();
const wayError = (id, error) => { if (error.status === 401) { $('way').close(); return showLogin(); } $(id).textContent = error.status ? error.message : 'can\'t reach the panel.'; };

// Two-step sign-in, for whoever is signed in: a key to put in an authenticator app, then a code from it to prove it worked.
async function loadTwoStep() {
  $('pairBox').hidden = !owner() && $('feelBox').hidden;
  setText('pairSum', owner() ? 'add your phone or computer' : 'vibration');
  if (twoStep === null) looks('twoStepSum', 'checking…');
  try { drawTwoStep((await api('/api/two-step', { do: 'status' })).on); } catch { if (twoStep === null) setText('twoStepSum', 'the panel didn\'t answer. open this page again to try once more.'); }
}
function drawTwoStep(on) {
  twoStep = on;
  setText('twoStepSum', on ? 'on. after your password, you type a code from your authenticator app.' : 'off. turn it on to also need a code from an app on your phone, after your password.');
  setText('twoStepChange', on ? 'turn off' : 'set up');
  $('twoStepChange').setAttribute('aria-label', on ? 'turn off two-step sign-in' : 'set up two-step sign-in');
  $('twoStepChange').hidden = false;
  sumSign();
}
function sumSign() {
  const many = passkeysNow.many, two = twoStep === null ? '' : 'two-step is ' + (twoStep ? 'on' : 'off');
  setText('signSum', (owner() ? [many === null ? 'passkeys and password' : many ? many + (many === 1 ? ' passkey' : ' passkeys') : 'no passkeys yet', two] : ['your name', two]).filter(Boolean).join(', ') || 'two-step sign-in');
}
$('twoStepChange').onclick = () => spin($('twoStepChange'), async () => {
  try {
    const data = twoStep ? null : await api('/api/two-step', { do: 'start' });
    openWay('twoStepForm', data ? 'set up two-step sign-in' : 'turn off two-step sign-in?');
    setText('twoStepText', data ? '' : 'your password alone is enough then. to be sure it\'s you, type the code your app shows now.');
    $('twoStepText').hidden = Boolean(data);
    $('twoStepKey').hidden = !data;
    if (data) { setText('twoStepSecret', data.secret); $('twoStepLink').href = data.uri; drawQr($('twoStepQr'), data.qr); }
    setText('twoStepGo', data ? 'turn on' : 'turn off');
    $('twoStepForm').dataset.do = data ? 'confirm' : 'off';
    $('twoStepCode').focus();
  } catch (error) { failed(error); }
});
$('twoStepForm').onsubmit = async (event) => {
  event.preventDefault();
  $('twoStepError').textContent = '';
  await spin($('twoStepGo'), async () => {
    try {
      const data = await api('/api/two-step', { do: $('twoStepForm').dataset.do, code: $('twoStepCode').value });
      drawTwoStep(data.on);
      wayDone(data.on ? 'two-step sign-in is on' : 'two-step sign-in is off', data.on ? 'from now on, signing in with your password also asks for a code from your authenticator app. so keep that app.' : 'you sign in with your password alone. you can take the key out of your authenticator app.');
    } catch (error) { wayError('twoStepError', error); shake($('twoStepCode')); }
  });
};

// Another password for the owner. This device stays signed in, all others have to sign in again.
// What someone who helps is called. Only they can change it once they've joined. Until then the owner can still fix the one on
// the invite. The newest one shows everywhere, and the one from before still signs them in, because a browser may have kept it: see who_is() in panel.py.
let naming = null;  // whose name it is, or null for your own
function changeName(h) {
  naming = h;
  openWay('nameForm', h ? 'change ' + h.name + '\'s name' : 'change your name');
  setText('nameText', h ? 'it\'s the name on their invite. once they\'ve joined, only they can change it.' : 'everyone in this panel sees it next to what you do. only you can change it.');
  $('nameNew').value = h ? h.name : last.me.name;
  $('nameNew').select();
}
$('myNameChange').onclick = () => changeName(null);
$('nameForm').onsubmit = async (event) => {
  event.preventDefault();
  $('nameError').textContent = '';
  await spin($('nameSave'), async () => {
    const h = naming, name = $('nameNew').value.trim().replace(/\s+/g, ' ');
    try {
      if (h) drawHelpers(await api('/api/helpers', { do: 'name', id: h.id, name })); else await api('/api/name', { name });
      if (!h) wayDone('you\'re called ' + name + ' now', 'it shows everywhere, also in the history. if you sign in with a password, use this name. the one from before still works too.');
      else { $('way').close(); toast('saved'); }
      cursor = shown = '';  // the chat has names in it too
      loadLogs(false);
      await refresh();
    } catch (error) { wayError('nameError', error); }
  }, 'saving…');
};
$('passwordChange').onclick = () => { openWay('passwordForm', 'change password'); $('passwordOld').focus(); };
$('passwordForm').onsubmit = async (event) => {
  event.preventDefault();
  $('passwordError').textContent = '';
  if ($('passwordNew').value !== $('passwordAgain').value) { $('passwordError').textContent = 'the two new passwords aren\'t the same.'; return $('passwordAgain').focus(); }
  await spin($('passwordSave'), async () => {
    try {
      await api('/api/password', { old: $('passwordOld').value, new: $('passwordNew').value });
      wayDone('password changed', 'you stay signed in here. everywhere else, sign in again with the new password.');
    } catch (error) { wayError('passwordError', error); }
  }, 'changing…');
};

// The owner's passkeys. Each belongs to the address it was made at, so this says what happens at the others.
let passkeysNow = { here: '', many: null };
const myKey = (id) => { if (id) try { localStorage.setItem('passkey', id); } catch { /* it's only for the words "this device" */ } return localStorage.getItem('passkey'); };  // the one that was made or used here
async function loadPasskeys() {
  if (passkeysNow.many === null && !$('passkeyList').childElementCount) $('passkeyList').append(loading('looking for your passkeys…'));
  try { drawPasskeys(await api('/api/passkey', { do: 'status' })); } catch { waitLine($('passkeyList'))?.remove(); /* the lines stay as they were */ }
}
function drawPasskeys(data, fresh) {
  const list = data.passkeys, places = new Set([data.here, ...list.map((one) => one.host)]), mine = list.find((one) => one.id === myKey() && one.host === data.here);
  $('passwordKeys').hidden = !list.length;
  $('passkeyList').replaceChildren(...list.map((one) => {
    const row = make('div', 'item key-row'), icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), path = document.createElementNS(icon.namespaceURI, 'path'), text = make('div'), title = make('div', 'title name', one.name), buttons = make('div', 'buttons');
    icon.setAttribute('viewBox', '0 0 24 24');
    icon.setAttribute('aria-hidden', 'true');
    path.setAttribute('d', 'M8 8a4 4 0 1 0 0 8a4 4 0 1 0 0-8M12 12h9v3.5M17 12v3');
    icon.append(path);
    if (one === mine) title.append(make('span', 'here', 'this device'));
    text.append(title, make('small', '', 'added ' + day(one.added) + (one.used ? ', last used ' + day(one.used) : ', not used yet')));
    if (places.size > 1) text.append(make('small', '', 'works at ' + one.host));
    const more = dots('Options for the passkey of ' + one.name, () => [link('remove', 'Remove the passkey of ' + one.name, () => ask('remove the ' + one.name + ' passkey? that device signs in with your password then. where you\'re signed in now, you stay signed in.', 'remove', async () => {
      if (await spin(more, async () => { try { drawPasskeys(await api('/api/passkey', { do: 'remove', id: one.id })); return true; } catch (error) { failed(error); } })) toast('passkey removed');
    }, true), ' danger')]);
    buttons.append(more);
    row.append(icon, text, buttons);
    if (one.id === fresh) row.classList.add('fresh');
    return row;
  }));
  const can = Boolean(data.here && passkeys), elsewhere = data.others.filter((place) => !list.some((one) => one.host === place)), some = list.some((one) => one.host === data.here);
  passkeysNow = { here: data.here, many: list.length };
  $('passkeyAdd').hidden = !can;
  $('passkeyAdd').className = 'btn small' + (list.length ? '' : ' solid');
  setText('passkeyAdd', 'add');
  setText('passkeyHere', !can ? 'passkeys' : mine ? 'add another passkey' : list.length ? 'add this device' : 'add a passkey');
  setText('passkeyText', !can ? data.here ? 'this browser can\'t make passkeys here. open the panel in another browser, or on your phone.'
    : data.others.length ? 'they don\'t work at the address you\'re at now. open the panel at ' + data.others.join(' or ') + ' to add one.'
      : 'they need a private address for this panel. set up tailscale first, under "devices".'
    : mine ? 'to add your phone or another computer, open this page there.' : (some || !list.length ? 'sign in here with your face, fingerprint or pin instead of your password.' : 'your passkeys are for another address. add one for ' + data.here + ', where you are now.') + (elsewhere.length && !list.length ? ' it only works at ' + data.here + '.' : ''));
  sumSign();
}
$('passkeyAdd').onclick = () => { openWay('passkeyForm', 'add a passkey'); $('passkeyWord').focus(); };
$('passkeyForm').onsubmit = async (event) => {
  event.preventDefault();
  $('passkeyError').textContent = '';
  await spin($('passkeySave'), async () => {
    const how = 'next time, press "sign in with a passkey". your password keeps working too.';
    try {
      const asked = await api('/api/passkey', { do: 'new', password: $('passkeyWord').value });
      $('passkeyWait').hidden = false;
      const made = await newPasskey(asked);
      if (!made) { $('passkeyError').textContent = 'this passkey doesn\'t work with the panel. try another browser or device.'; return; }
      const data = await api('/api/passkey', { do: 'add', name: deviceName(), ...made }), one = data.passkeys.at(-1);
      myKey(one.id);
      drawPasskeys(data, one.id);
      wayDone('passkey added', 'you can now sign in on this ' + one.name + ' with your face, fingerprint or pin. ' + how);
    } catch (error) {
      if (error.name === 'InvalidStateError') return wayDone('you\'re all set already', 'this device has a passkey for this address. ' + how);  // the browser found it, so there's nothing left to do
      if (error.status) return wayError('passkeyError', error);
      $('passkeyError').textContent = passkeyProblem(error, 'your device stopped before the passkey was saved. press continue to try again.');
    } finally { $('passkeyWait').hidden = true; }
  });
};

// The computers that keep backup copies, and the way to add one: its script comes from here, with this computer's address in it.
let copiesOf = '';  // which server's are in the list
async function loadCopies() {
  const id = current;
  if (copiesOf !== id) { copiesOf = ''; copiers = []; $('copyList').replaceChildren(loading('looking for copies…')); }
  try {
    const data = await api('/api/' + id + '/copies', { do: 'list' });
    if (id === current) drawCopies(data);
  } catch (error) { if (id !== current) return; $('copyList').replaceChildren(...(copiesOf ? $('copyList').children : [])); failed(error); }
}
function drawCopies(data) {
  if (!data || !data.copies) return;
  const list = data.copies;
  copiesOf = current;
  copiers = list.map((c) => c.name);
  sumBackups();
  setText('copiesSum', 'another computer downloads each backup, so you still have your worlds if this pc breaks.');
  $('copyList').replaceChildren(...list.map((c) => {
    const row = make('div', 'item'), text = make('div'), buttons = make('div', 'buttons');
    const late = c.time && Date.now() - c.time > 3 * 86400000;
    text.append(make('div', 'title name', c.name), make('small', c.failed || late ? 'warn' : '', (c.time ? 'last copy ' + day(c.time) + ', ' + clock(c.time) + (c.kept ? ', keeps ' + c.kept : '') : c.again ? 'no copies of this game yet. press "add a computer", and run the new script there once.' : 'no copy yet') +
      (c.failed ? '. its latest try failed: log.txt there says why.' : late ? '. has it been off?' : '')));
    const more = dots('Options for ' + c.name, () => [link('remove', 'Remove ' + c.name, () => ask('stop ' + c.name + ' from downloading backups' + (last && last.servers.length > 1 ? ', of every game' : '') + '? the copies it has stay on it.', 'remove', async () => {
      if (await spin(more, async () => { try { drawCopies(await api('/api/' + current + '/copies', { do: 'remove', name: c.name })); return true; } catch (error) { failed(error); } })) toast(c.name + ' removed');
    }, true), ' danger')]);
    buttons.append(more);
    row.append(text, buttons);
    return row;
  }));
  $('copyWindows').href = '/api/' + current + '/copies/windows';
  $('copyMacLinux').href = '/api/' + current + '/copies/mac-linux';
  setText('copyNote', 'its key can only download checked backups, nothing else. it reaches ' + (data.address ? 'this computer at ' + data.address : 'this computer') + ' over ssh, so it has to be on the same network, or on the same tailscale.');
}
// A whole pasted line has the computer's name at the end. Without one, there's a box for it.
$('copyKey').oninput = () => {
  const [, key, name] = $('copyKey').value.trim().split(/\s+/), fine = name && /^[A-Za-z0-9][A-Za-z0-9._-]{0,29}$/.test(name);
  $('copyName').value = fine ? name : '';
  $('copyName').hidden = !key || fine;
};
// The other steps are about the kind of computer it is, so they come after that.
for (const [button, kind] of [['copyWindows', 'Windows'], ['copyMacLinux', 'MacLinux']]) $(button).addEventListener('click', () => {
  for (const one of ['Windows', 'MacLinux']) $('copyRun' + one).hidden = one !== kind;
  $('copyRest').hidden = $('copyForm').hidden = false;
  toast(inApp() ? 'downloading the script' : 'downloading the script. look in your downloads folder', 'wait');
});
$('copyStart').onclick = () => { $('copySteps').hidden = false; $('copyStart').hidden = true; };
folded.push(() => { $('copySteps').hidden = $('copyRest').hidden = $('copyForm').hidden = true; $('copyStart').hidden = false; });
$('copyForm').onsubmit = async (event) => {
  event.preventDefault();
  await spin($('copyAdd'), async () => {
    try {
      const name = $('copyName').value.trim();
      if (!name) { $('copyName').hidden = false; return $('copyName').focus(); }
      drawCopies(await api('/api/' + current + '/copies', { do: 'add', name, key: $('copyKey').value.trim() }));
      $('copyKey').value = $('copyName').value = '';
      $('copyName').hidden = true;
      toast(name + ' is let in. now press enter in the script');
    } catch (error) { failed(error); }
  }, 'adding…');
};

// ---------- friends, at the address that's on the internet ----------

// Only helpers sign in there, so the page asks for their name, or better, their passkey.
const passkeys = Boolean(window.PublicKeyCredential && navigator.credentials && window.isSecureContext);
let keyHere = false;  // a passkey can sign someone in at this address: a friend's, or the owner's at home
function drawKey() {
  const on = keyHere && ($('loginOthers').hidden || $('helperName').hidden);  // at home it's only the owner's
  $('passkeyGo').hidden = !on;
  $('loginGo').textContent = on ? 'sign in with a password' : 'sign in';
  $('loginGo').className = on ? 'btn' : 'btn solid';
}
function ownKey(there) {
  keyHere = Boolean(there && passkeys);
  drawKey();
  if (!$('passkeyGo').hidden && !$('loginForm').hidden && !$('password').value) $('passkeyGo').focus();
}
function friendsDoor() {
  for (const el of document.querySelectorAll('#loginForm .helper')) el.hidden = false;
  $('helperName').required = true;
  $('ownerName').disabled = true;
  $('loginOthers').hidden = true;
  keyHere = passkeys;
  drawKey();
  (passkeys ? $('passkeyGo') : $('helperName')).focus();
}
const fromText = (text) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const toText = (data) => btoa(String.fromCharCode(...new Uint8Array(data))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
// What a passkey window can come back with, in words. A closed window and a passkey that isn't there look the same on purpose.
function passkeyProblem(error, otherwise) { return error.status ? error.message : error instanceof DOMException ? otherwise : 'can\'t reach the panel.'; }
const keyList = (ids) => (ids || []).map((id) => ({ type: 'public-key', id: fromText(id) }));
// A new passkey, made by this device. Gives what the panel wants to know of it, or nothing if the panel can't use that kind.
async function newPasskey(asked) {
  const made = await navigator.credentials.create({ publicKey: {
    challenge: fromText(asked.challenge), rp: { id: asked.host, name: asked.panel }, user: { id: fromText(asked.id), name: asked.name, displayName: asked.name },
    pubKeyCredParams: asked.kinds.map((alg) => ({ type: 'public-key', alg })), excludeCredentials: keyList(asked.ids), attestation: 'none', timeout: 120000,
    authenticatorSelection: { residentKey: 'required', requireResidentKey: true, userVerification: 'required' } } });
  const key = made.response.getPublicKey && made.response.getPublicKey();
  return key && { client: toText(made.response.clientDataJSON), auth: toText(made.response.getAuthenticatorData()), key: toText(key) };
}
async function welcomeIn() {
  for (const id of ['friendWord', 'friendCode', 'password', 'loginCode']) $(id).value = '';
  $('friendForm').hidden = true;
  $('loginForm').hidden = false;
  cursor = shown = '';
  await refresh();
}
$('passkeyGo').onclick = () => spin($('passkeyGo'), async () => {
  $('loginError').textContent = '';
  try {
    const asked = await api('/api/passkey', { do: 'start' });
    const found = await navigator.credentials.get({ publicKey: { challenge: fromText(asked.challenge), rpId: asked.host, allowCredentials: keyList(asked.ids), userVerification: 'required', timeout: 120000 } });
    myKey(toText(found.rawId));
    await api('/api/passkey', { do: 'finish', id: toText(found.rawId), client: toText(found.response.clientDataJSON), auth: toText(found.response.authenticatorData), signature: toText(found.response.signature) });
    await welcomeIn();
  } catch (error) { $('loginError').textContent = passkeyProblem(error, 'that didn\'t sign you in. try again, or use your password.'); }
});

let friend = null;
async function openInvite() {
  try { friend = await api('/api/invite', { code: joining }); } catch (error) {
    await refresh();  // which shows the sign-in page, unless they're in already
    if (error.status === 404) {  // the owner's own address: there it goes with a password
      if ($('login').hidden) return;
      $('haveInvite').click();
      $('inviteCode').value = joining;
      $('joinName').focus();
    } else if ($('login').hidden) return;  // they joined with this link before, and opened it again from the message
    else $('loginError').textContent = error.status ? error.message : 'can\'t reach the panel.';
    return;
  }
  ready();
  const mod = friend.role === 'moderator';
  setText('friendHello', 'hi ' + friend.name + '.');
  setText('friendText', 'this is the control panel of the game server on ' + friend.host + '. you\'re invited as a ' + friend.role + ': ' + (mod ? 'you can write in the chat, kick and ban players, change the whitelist, and start or restart the server.' : 'you can see how the server is doing, who\'s on and the chat.'));
  setText('friendWordLabel', 'choose a password, at least ' + friend.letters + ' letters');
  setText('friendTip', 'four random words are easy to remember and hard to guess.' + (mod ? ' next comes a code from an authenticator app.' : ''));
  $('friendWord').minLength = friend.letters;
  $('friendName').value = friend.name;
  $('panel').hidden = $('loginForm').hidden = true;
  $('login').hidden = $('friendForm').hidden = false;
  friendWay(!passkeys);
  $('friendNoPasskey').hidden = passkeys;
  $('friendBack').hidden = !passkeys;
}
function friendWay(password) {
  $('friendPasskey').hidden = password;
  $('friendPassword').hidden = !password;
  $('friendWord').required = password;
  const whose = friend && friend.named ? 'this is your name here.' : 'your friend typed this name for you.';
  setText('friendNameNote', password ? whose + ' change it if you like. you sign in with it and your password, and your friend never sees the password.' : whose + ' change it if you like. it\'s what everyone in this panel sees next to what you do.');
  $('friendError').textContent = '';
  (password ? $('friendWord') : $('friendGo')).focus();
}
$('friendOther').onclick = () => friendWay(true);
$('friendBack').onclick = () => friendWay(false);
$('friendCopy').onclick = async () => {
  try { await navigator.clipboard.writeText(location.origin + '/#join=' + joining); toast('copied'); ticked($('friendCopy')); } catch { $('friendError').textContent = 'copy didn\'t work here. go back to the message and copy the link there.'; }
};
$('friendGo').onclick = () => $('friendName').reportValidity() && spin($('friendGo'), async () => {
  const name = $('friendName').value;
  $('friendError').textContent = '';
  try {
    const asked = await api('/api/passkey', { do: 'join', code: joining, name });
    const made = await newPasskey(asked);
    if (!made) { friendWay(true); $('friendError').textContent = 'this passkey doesn\'t work with the panel. choose a password instead.'; return; }
    await api('/api/passkey', { do: 'joined', code: joining, name, ...made });
    await welcomeIn();
  } catch (error) { $('friendError').textContent = passkeyProblem(error, 'no passkey was saved. try again, or use a password instead.'); }
});
$('friendForm').onsubmit = async (event) => {
  event.preventDefault();
  if ($('friendPassword').hidden) return;
  await spin($('friendJoin'), async () => {
    $('friendError').textContent = '';
    try {
      await api('/api/join', { code: joining, name: $('friendName').value, password: $('friendWord').value, ...(!$('friendApp').hidden && { app_code: $('friendCode').value }) });
      $('friendApp').hidden = true;
      await welcomeIn();
    } catch (error) {
      const app = error.data && error.data.two_step;
      if (app) {  // the password is fine. now their authenticator app
        const first = $('friendApp').hidden;
        $('friendApp').hidden = false;
        $('friendTip').hidden = true;
        setText('friendSecret', app.secret);
        $('friendAppLink').href = app.uri;
        drawQr($('friendQr'), app.qr);
        $('friendCode').required = true;
        $('friendCode').focus();
        if (first) return;
      }
      $('friendError').textContent = error.status ? error.message : 'can\'t reach the panel.';
    }
  }, 'joining…');
};

// The address on the internet that invited people use. The first invite opens it, after a yes, and the panel closes it when nobody has access any more.
let doorTimer = 0, doorNow = null, doorWanted = false;  // wanted: the owner said yes, and it isn't open yet
const doorGoing = () => Boolean(doorNow && (doorNow.state === 'busy' || doorNow.state === 'waiting'));
async function loadDoor() {
  clearTimeout(doorTimer);
  try {
    let d = await api('/api/door', { do: 'status' });
    if (doorWanted && d.ready && d.state !== 'busy') {  // it's asked once, and never while it's still closing
      doorWanted = false;
      if (d.state !== 'open' && d.state !== 'waiting') d = await api('/api/door', { do: 'on' });
    }
    drawDoor(d);
  } catch (error) {
    if (!inviting) return failed(error);
    if (error.status && doorNow && doorNow.ready) { doorWanted = false; drawDoor({ ...doorNow, state: 'failed', error: error.message, link: null }); } else watchDoor();  // no answer: the panel restarts once tailscale is set up
  }
}
function watchDoor() {
  clearTimeout(doorTimer);
  doorTimer = setTimeout(() => asleep() || $('configPage').hidden && !$('joinBox').open ? watchDoor() : loadDoor(), 2000);
}
function drawDoor(d) {
  doorNow = d;
  if (d.state === 'open' && inviting) {
    if (inviting.all) { endInvite(); toast('they can sign in from anywhere now'); }
    else if (!inviting.home) inviting.link = 'https://' + d.host.replace(/:443$/, '') + '/#join=' + inviting.code;
  }
  if (d.state === 'waiting' && !inviting) inviting = { all: true };  // the page was closed while tailscale waited for an answer
  drawInvite();
  if (doorGoing() || doorWanted) watchDoor();
}
// What opening it means, once. After that an invite is only a press.
function askDoor(title, yes, action, home) {
  ask(title + '? this gives your panel an address on the internet. strangers can find its sign-in page, but only people you invite can sign in, and they can only do what you allow. it closes by itself when nobody has access any more.', yes, action, false, false, home && { label: 'they\'re at my home', action: home });
}
function openDoor(what) {
  inviting = what;
  doorWanted = true;
  joinStep('link');
  if (doorNow) doorNow = { ...doorNow, state: doorNow.ready ? 'busy' : 'closed', error: null };
  drawInvite();
  return loadDoor();
}
$('doorAgain').onclick = () => spin($('doorAgain'), () => openDoor(inviting));
$('doorCommandCopy').onclick = () => copyText('doorCommand', $('doorCommandCopy'));
$('reachPress').onclick = () => {
  if (inviting) return joinStep('link');
  if (doorNow.state === 'open') return ask('close the address? people you invited can\'t open this panel from outside until you open it again. nobody\'s account is lost.', 'close it', async () => {
    try { drawDoor(await api('/api/door', { do: 'off' })); } catch (error) { failed(error); }
  });
  askDoor('let them in from anywhere', 'open it', () => openDoor({ all: true }));
};

// The owner's helpers: who they are, what they may do, and the code that lets a new one in.
async function loadHelpers() {
  try { drawHelpers(await api('/api/helpers', { do: 'list' })); } catch (error) { failed(error); }
}
function drawHelpers(data) {
  const list = people = data.helpers;
  peopleKnown = true;
  seesShown = JSON.stringify(data);
  setText('helpersSum', list.length ? 'you, ' + list.map((h) => h.name).join(', ') + '.' : 'only you.');
  const helpers = (request, button) => spin(button, async () => {
    try {
      const answer = await api('/api/helpers', request);
      drawHelpers(answer);
      return answer;
    } catch (error) { failed(error); }
  });
  const all = data.all || [];  // the servers, if there's more than one
  if (all.map((one) => one.id).join() !== invitedTo.all) { invitedTo.all = all.map((one) => one.id).join(); invitedTo.ids = all.map((one) => one.id); }
  const drawSees = () => $('helperSees').replaceChildren(...sees(all, 'they', invitedTo.ids, (ids, id) => { invitedTo.ids = ids; drawSees(); popped($('helperSees'), id); }));
  drawSees();
  hideSees();
  if (!list.some((h) => h.id === seeing)) seeing = '';
  const focus = document.activeElement, on = $('helperList').contains(focus) && focus.dataset.server;
  $('helperList').replaceChildren(...list.flatMap((h) => {
    const row = make('div', 'item'), text = make('div'), buttons = make('div', 'buttons');
    const state = h.joined ? 'joined ' + day(h.joined) + (h.how ? ' with ' + h.how : '') : h.invited ? 'invited until ' + day(h.invite_until) + ', ' + clock(h.invite_until) : 'the invite ran out';
    text.append(make('div', 'title name', h.name), make('small', h.expired ? 'warn' : '', h.role + (h.console ? ' with the full console' : '') + (all.length > (h.servers || []).length ? h.servers.length ? ', only for ' + together(all.filter((one) => h.servers.includes(one.id)).map((one) => one.tab)) : ', sees no server' : '') + ', ' + state));
    const more = dots('Options for ' + h.name, () => [
      link('what they can do', 'What ' + h.name + ' can do', () => openRole(h)),
      !h.named && link('change name', 'Change the name of ' + h.name, () => changeName(h)),
      all.length && link('choose servers', 'Choose which servers ' + h.name + ' can see', () => { seeing = h.id; drawHelpers(data); moves($('helperList').querySelector('.sees'), [{ opacity: 0, transform: 'translateY(-6px)' }, { opacity: 1, transform: 'none' }], 200); }),
      link(h.joined ? 'new sign-in link' : 'new link', 'A new invite for ' + h.name, () => spin(more, () => invite(h.name, { do: 'invite', id: h.id }, h.joined))),
      link('remove', 'Remove ' + h.name, () => ask('remove ' + h.name + '? they\'re signed out everywhere right away.', 'remove', async () => { if (await helpers({ do: 'remove', id: h.id }, more)) toast(h.name + ' removed'); }, true), ' danger')].filter(Boolean));
    buttons.append(more);
    row.append(text, buttons);
    if (seeing !== h.id || !all.length) return [row];
    const box = make('div', 'sees');
    // It shows right away. If it didn't work, it's as it was.
    box.append(...sees(all, h.name, h.servers, (ids, id) => {
      drawHelpers({ ...data, helpers: list.map((one) => (one === h ? { ...h, servers: ids } : one)) });
      popped($('helperList'), id);
      const mine = ++seesAsked;
      seesSaved = seesSaved.then(async () => {  // one after the other, so quick presses all count
        let answer;
        try { answer = await api('/api/helpers', { do: 'servers', id: h.id, servers: ids }); } catch (error) { failed(error); }
        if (mine === seesAsked && JSON.stringify(answer) !== seesShown) await (answer ? drawHelpers(answer) : loadHelpers());
      });
    }));
    return [row, box];
  }));
  if (on) for (const button of $('helperList').querySelectorAll('.sees .btn')) if (button.dataset.server === on) button.focus({ preventScroll: true });
  if (inviting && !inviting.all && !list.some((h) => h.id === inviting.id && !h.joined)) endInvite();  // it was used, or cancelled
  drawInvite();
}
// Which servers someone can see: one button for each, and the last one that's on stays on.
let seeing = '', seesShown = '', seesAsked = 0, seesSaved = Promise.resolve();  // whose are unfolded in the list, and the changes on their way
const invitedTo = { all: '', ids: [] };
function sees(all, who, ids, change) {
  return [make('span', '', who + ' can see'), ...all.map((one) => {
    const on = ids.includes(one.id), button = make('button', 'btn small'), tick = make('i');
    tick.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6.5 12.5l3.8 3.8 7.4-8"/></svg>';
    button.append(tick, make('b', '', one.tab));
    button.type = 'button';
    button.dataset.server = one.id;
    button.setAttribute('aria-pressed', String(on));
    button.onclick = () => on && ids.length === 1 ? toast('at least one has to stay on', 'wait') : change(on ? ids.filter((id) => id !== one.id) : all.map((other) => other.id).filter((id) => id === one.id || ids.includes(id)), one.id);
    return button;
  })];
}
function popped(box, id) {  // the one you pressed, drawn again
  for (const button of box.querySelectorAll('.btn')) if (button.dataset.server === id) moves(button.children[0], [{ transform: 'scale(.6)' }, { transform: 'scale(1.12)', offset: .6 }, { transform: 'none' }], 220);
}
let inviting = null, people = [];  // the invite that's shown: its code, its link once there is one, or "all" when the address opens for everyone in the list
// An invite is a link that works from anywhere. If the address isn't open yet, that's asked first.
async function invite(name, request, joined, full) {
  const send = async (home) => {
    try {
      const answer = await api('/api/helpers', request);
      if (full) answer.helpers = (await api('/api/helpers', { do: 'console', id: answer.id, on: true })).helpers;
      inviting = { id: answer.id, name, code: answer.code, link: answer.link, home, until: answer.helpers.find((h) => h.id === answer.id).invite_until };
      if (request.do === 'add') $('helperNew').value = '';
      drawHelpers(answer);
      joinStep('link');
      if (!answer.link && !home) openDoor(inviting);
    } catch (error) { failed(error); }
  };
  let d;
  try { d = await api('/api/door', { do: 'status' }); } catch (error) { return failed(error); }
  drawDoor(d);
  const out = joined ? ' how they sign in now stops working and they\'re signed out, until they use the new link.' : '';
  if (d.unsafe) return showProblem('update classypanel to ' + d.unsafe + ' first. it fixes something that matters for people who come in from outside.');
  if (d.state !== 'open' && d.state !== 'waiting') return askDoor('invite ' + name + ' over the internet', 'invite', () => send(false), () => send(true));
  if (out) return ask('a new link for ' + name + '?' + out, 'make it', () => send(false));
  return send(false);
}
function drawInvite() {
  const now = inviting, d = doorNow || { ready: true, state: 'busy' }, going = doorWanted || doorGoing(), ready = Boolean(now && (now.link || now.home));
  $('inviteBox').hidden = !now;
  $('inviteDone').hidden = $('inviteTick').hidden = !ready;
  if (now) {
    const who = now.all ? 'the people you invited' : now.name, comes = now.all ? 'it goes on by itself.' : 'the link shows up here by itself.', stuck = !ready && d.ready && !going;
    const until = now.until ? ' it works once, until ' + (day(now.until) + ', ' + clock(now.until)).toLowerCase() + '.' : '';
    $('inviteBox').classList.toggle('long', Boolean(now.link));
    $('inviteBox').classList.toggle('made', ready);
    $('inviteText').classList.toggle('bad', stuck);
    setText('inviteText', now.link ? 'send this link to ' + who + ', and only to them. there they choose their own passkey or password, and you never see it.' + until
      : now.home ? who + ' opens this panel at your home, or on your tailscale, and presses "i have an invite code". they choose their own name and password there.' + until
        : !d.ready ? 'one thing first: tailscale. it\'s free, and it carries the connection. paste this on the server, and ' + comes
          : d.link ? 'tailscale asks you once if people may reach this pc from outside. press allow on its page and come back. ' + comes
            : going ? (now.all ? 'opening the address…' : 'making the link for ' + who + '…') : d.error || 'the address didn\'t open.');
    $('inviteCodeLine').hidden = !ready;
    setText('inviteCodeShown', now.link || (now.home ? now.code : ''));
    setText('inviteCopy', now.link ? 'copy the link' : 'copy the code');
    $('doorAllow').hidden = ready || !d.link;
    if (d.link) $('doorAllow').href = d.link;
    $('doorSetup').hidden = ready || d.ready;
    setText('doorCommand', d.setup || '');
    $('doorAgain').hidden = !stuck;
    $('inviteCancel').hidden = Boolean(now.all && going && d.ready);
    setText('inviteCancel', now.all ? 'not now' : 'cancel this invite');
    if (joinNow === 'link') nameStep();
  }
  // Where the people in the list sign in, and the way to close it. An invite that isn't finished comes first.
  const joined = people.some((h) => h.joined), open = d.state === 'open', half = Boolean(now && !ready);
  $('reach').hidden = !(half || (open ? people.length : joined && doorNow && !going && !now));
  $('reachPad').hidden = $('reach').hidden;
  setText('reachText', half ? (now.all ? 'the address for them isn\'t open yet.' : 'the link for ' + now.name + ' isn\'t ready yet.') : open ? 'they sign in at ' + d.host + '.'
    : d.unsafe ? 'the address closed itself, because classypanel ' + d.unsafe + ' fixes something urgent. update the panel, then open it again.' : 'they can only sign in at your home, or on your tailscale.');
  setText('reachPress', half ? 'go on' : open ? 'close this address' : 'let them in from anywhere');
  $('reachPress').hidden = Boolean(d.unsafe) && !half;
}
function endInvite() {  // used, cancelled, or you have the link
  inviting = null;
  doorWanted = false;
  if (joinNow === 'link') showJoin(false);
}

// What each role can do, said in full where you give it. The panel itself holds everyone to this: HELPER_ACTIONS and allowed() in panel.py.
const ROLES = {
  viewer: { line: 'only looks',
    can: ['see how the server is doing and who\'s on', 'read the console, the chat and the history', 'see the players, the whitelist and the address to join'],
    not: ['write in the chat, or change anything', 'invite people to this panel', 'get into your pc'] },
  moderator: { line: 'looks after the players and the server',
    can: ['see everything a viewer sees, and when each player was on', 'write in the chat', 'kick and ban players, and undo a ban', 'change the whitelist, and turn it on or off', 'start and restart the server, and cancel a countdown'],
    full: ['type any command in the game: give items, change the game rules or the world, make operators or admins', 'stop the server, or turn another one off to make room'],
    not: ['stop the server, or type commands in the console', 'change settings, game rules, mods, worlds or backups', 'invite people to this panel', 'get into your pc'] },
};
const FULL = 'they can then type any command in the game: give items, change or destroy the world, make anyone an operator or admin. they get the stop button too. it isn\'t your pc\'s terminal, but a mod or plugin can add commands of its own.';
for (const name in ROLES) setText(name + 'Line', ROLES[name].line);
const roleDots = [...$('rolePick').querySelectorAll('input')], rolePicked = () => roleDots.find((one) => one.checked).value;
function drawRole() {
  const name = rolePicked(), role = ROLES[name], full = name === 'moderator' && $('helperConsole').checked;
  const lines = (title, items, no) => {
    const list = make('ul', no ? 'can no' : 'can');
    list.append(...items.map((text) => { const li = make('li'), mark = make('i'); mark.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + (no ? 'M7 7l10 10M17 7L7 17' : 'M5 12.5l4.5 4.5 10-10') + '"/></svg>'; li.append(mark, make('span', '', text)); return li; }));
    return [make('h3', '', title), list];
  };
  $('roleCan').replaceChildren(...lines('they can', [...role.can, ...(full ? role.full : [])]), ...lines('they can\'t', full ? ['change settings, mods, worlds or backups in this panel', ...role.not.slice(2)] : role.not, true));
  $('consoleBox').hidden = name !== 'moderator';
}
function pickRole(name, full) {
  for (const one of roleDots) one.checked = one.value === name;
  $('helperConsole').checked = Boolean(full);
  drawRole();
}
for (const one of roleDots) one.onchange = drawRole;
$('helperConsole').onchange = drawRole;
setText('consoleNote', 'any command in the game, and the stop button. only for someone you fully trust.');
pickRole('moderator');

// The window for inviting, and for what someone can do. One step at a time: what it's for, then either the message to join the game,
// or who it is and what they can do, and then the link.
let joinNow = '', peopleKnown = false, roleOf = null;
const nameStep = () => setText('joinTitle', { play: 'invite friends to play', help: 'invite someone to help', role: roleOf && 'what ' + roleOf.name + ' can do',
  link: inviting && (inviting.all ? 'open the address' : inviting.link ? inviting.name + '\'s link is ready' : inviting.home ? inviting.name + '\'s code is ready' : 'a link for ' + inviting.name) }[joinNow] || 'invite friends');
function joinStep(step) {
  const was = joinNow;
  joinNow = step;
  if (step) $('joinBox').dataset.step = step;
  if (!step) return showTask($('joinBox'), false);
  $('joinPick').hidden = step !== 'pick';
  $('joinHome').hidden = step !== 'play';
  $('helperForm').hidden = step !== 'help' && step !== 'role';
  $('inviteBack').hidden = !(owner() && (step === 'play' || step === 'help'));
  $('helperWho').hidden = $('helperHow').hidden = step === 'role';
  $('helperNew').required = step === 'help';
  hideSees();
  setText('helperAdd', step === 'role' ? 'save' : 'make the invite link');
  nameStep();
  if (!$('joinBox').open) showTask($('joinBox'), true);
  else if (was !== step) { $('joinBox').querySelector('.sheet').scrollTop = 0; $('joinTitle').focus({ preventScroll: true }); }
}
const hideSees = () => { $('helperSees').hidden = joinNow === 'role' || $('helperSees').children.length < 3; };  // only with more than one server
function openRole(h) {
  roleOf = h;
  pickRole(h.role, h.console);
  joinStep('role');
}
async function openHelp() {
  if (inviting && !inviting.all) return joinStep('link');  // the one you were busy with
  roleOf = null;
  pickRole('moderator');
  joinStep('help');
  if (!peopleKnown) await loadHelpers();
}
$('pickPlay').onclick = () => openJoin('play');
$('pickHelp').onclick = $('helperInvite').onclick = openHelp;
$('inviteBack').onclick = () => joinStep('pick');
$('inviteCancel').onclick = () => spin($('inviteCancel'), async () => {
  if (inviting.all) { endInvite(); return drawInvite(); }
  try { drawHelpers(await api('/api/helpers', { do: 'remove', id: inviting.id })); toast('cancelled'); } catch (error) { failed(error); }
});
$('helperForm').onsubmit = async (event) => {
  event.preventDefault();
  const role = rolePicked(), full = role === 'moderator' && $('helperConsole').checked, h = joinNow === 'role' && roleOf;
  const name = h ? h.name : $('helperNew').value.trim().replace(/\s+/g, ' ');
  const go = () => spin($('helperAdd'), async () => {
    if (!h) return invite(name, { do: 'add', name, role, ...($('helperSees').children.length > 2 && { servers: invitedTo.ids }) }, false, full);
    try {
      if (role !== h.role) drawHelpers(await api('/api/helpers', { do: 'role', id: h.id, role }));
      if (role === 'moderator' && full !== (role === h.role && h.console)) drawHelpers(await api('/api/helpers', { do: 'console', id: h.id, on: full }));
      joinStep('');
      toast('saved');
    } catch (error) { failed(error); }
  }, h ? 'saving…' : 'inviting…');
  if (full && !(h && h.console)) return ask('let ' + name + ' use the full console? ' + FULL + ' only do this for someone you fully trust.', 'allow it', go);
  return go();
};
$('inviteDone').onclick = () => { endInvite(); drawInvite(); };
$('inviteCopy').onclick = async () => {
  try { await navigator.clipboard.writeText($('inviteCodeShown').textContent); toast('copied'); ticked($('inviteCopy')); } catch { showProblem('copy didn\'t work here. select it and copy it by hand.'); }
};

$('setupForm').onsubmit = async (event) => {
  event.preventDefault();
  $('setupError').textContent = '';
  if ($('newPassword').value !== $('newPasswordAgain').value) { $('setupError').textContent = 'the two passwords aren\'t the same.'; return; }
  await spin(event.submitter || $('setupForm').querySelector('button'), async () => {
    try {
      await api('/api/setup', { code: $('setupCode').value, password: $('newPassword').value });
      for (const id of ['setupCode', 'newPassword', 'newPasswordAgain']) $(id).value = '';
      $('setupForm').hidden = true;
      $('loginForm').hidden = false;
      cursor = shown = '';
      await refresh();
    } catch (error) { $('setupError').textContent = error.status ? error.message : 'can\'t reach the panel.'; }
  }, 'setting up…');
};
$('outGo').onclick = () => $('logout').click();
// It only says you're signed out when that's true. 401 is that you already were.
$('logout').onclick = async () => {
  showProblem('');
  wheel($('logout'), true);
  try { await api('/api/logout', {}); showLogin(); } catch (error) { if (error.status === 401) showLogin(); else showProblem('you\'re still signed in here, because the panel didn\'t answer. try again in a moment.'); }
  wheel($('logout'), false);
};
$('start').onclick = () => run('start');
// Minecraft writes the world when it stops, which would spoil a backup that's still being made.
const saved = () => { if (last.backups && last.backups.running) showProblem('a backup is running, and stopping now could spoil it. try again when it\'s done, in about two minutes.'); else return true; };
$('stop').onclick = () => saved() && ask('stop ' + last.name + '? the world is saved first.' + who() + counted(), 'stop server', () => run('stop', reason()), false, counted());
$('restart').onclick = () => saved() && ask('restart ' + last.name + '? the world is saved first.' + who() + counted() + (extras && waiting(extras) ? ' waiting changes stay waiting.' : '') + (patient() ? ' or it can wait until nobody has been online for ' + minutes(last.empty_wait) + '.' : ''), 'restart server', () => run('restart', reason()), false, counted(),
  patient() && { label: 'restart when empty', action: async () => { if (await act('whenempty', { on: true })) toast('it restarts once nobody is online'); } });
// Waiting only makes sense while someone is on.
const patient = () => Boolean(last.players && last.players.online && !last.when_empty);
const minutes = (seconds) => { const n = Math.max(1, Math.ceil(seconds / 60)); return n + (n === 1 ? ' minute' : ' minutes'); };
$('waitsRestart').onclick = () => $('restart').click();
$('waitsCancel').onclick = () => spin($('waitsCancel'), () => act('whenempty', { on: false }));

// The settings that were saved but that the game hasn't read yet, and the restart that waits until nobody is online.
function drawWaits(now) {
  const all = last.unapplied || [], changed = all.filter((key) => !Object.keys(ZOMBOID_LINKS).some((menu) => all.includes('world:' + menu) && 'world:' + menu !== key && Object.keys(ZOMBOID_LINKS[menu]).includes(key.slice(6)))), empty = last.when_empty, left = empty && empty.since && empty.wait - (last.now - empty.since) / 1000;
  $('waits').hidden = !(changed.length || empty) || now !== null;
  if ($('waits').hidden) return;
  const names = [...MINECRAFT.flatMap(([, , , ...groups]) => groups.flatMap(([, ...list]) => list)).filter(([key]) => changed.includes(key)).map(([, name]) => name), ...changed.filter((key) => zomboidNames[key]).map((key) => zomboidNames[key])];
  if (names.length < changed.length) names.push(names.length ? 'more' : changed.length === 1 ? 'a setting' : changed.length + ' settings');
  const said = names.length > 4 ? changed.length + ' settings' : names.length > 1 ? names.slice(0, -1).join(', ') + ' and ' + names.at(-1) : names[0];
  setText('waitsText', changed.length ? 'restart pending: ' + said + ' changed.' : 'restart pending.');
  setText('waitsMore', left ? 'nobody is online. it restarts in about ' + minutes(left) + ', unless someone joins.' : empty ? 'it restarts by itself once nobody has been online for ' + minutes(empty.wait) + '.' : 'the game uses new settings after a restart.');
  $('waitsRestart').disabled = $('restart').disabled;
  $('waitsCancel').hidden = !empty;
}
// A new server's whitelist is on and empty, so not even its owner gets in. The game only says so once someone tries.
let askedWho = '';  // the server whose list was looked at for this, once per visit
async function drawNobody() {
  const id = current;
  if (askedWho !== id && last.status === 'online' && hasPlayers(last) && document.body.dataset.role !== 'viewer') {
    askedWho = id;
    try { const data = await files({ op: 'players' }); if (id === current) roster = { ...data, id }; } catch { setTimeout(() => { if (askedWho === id) askedWho = ''; }, 30000); return; }  // the players page says what's wrong
    if (id !== current || !last) return;
  }
  if (id === current) setTimeout(drawAskFar);
  $('nobody').hidden = !(roster && roster.id === id && roster.whitelist && !roster.players.some((p) => p.listed)) || last.status !== 'online' || view !== 'main' || document.body.dataset.role === 'viewer';
}
// Why the server crashed, until it's closed here or something is done about it. The button does what most likely helps.
const crashKey = (id = current) => 'crash-closed-' + id;
function drawCrash(now) {
  const why = last.why;
  $('crash').hidden = !why || now !== null || localStorage.getItem(crashKey()) === String(why.time) || view !== 'main';
  if ($('crash').hidden) return;
  const mod = why.mod;
  setText('crashTitle', last.name + ' crashed' + (why.kind === 'unknown' ? '.' : ': ' + why.title + '.'));
  setText('crashText', (why.kind === 'unknown' ? why.title + '.' : why.text) + ' that was ' + day(why.time) + ' at ' + clock(why.time) + (last.status === 'online' ? ', and it\'s back on.' : '.'));
  $('crash').classList.toggle('quiet', last.status === 'online');
  const undo = why.changed && !(extras && !extras.undo), chosen = extras && (mod || why.changed) && extras.pending.some((one) => !mod || one.file === mod.file);  // it waits on the game page
  const gone = extras && mod && !(extras[mod.kind] || []).some((one) => one.file === mod.file && one.on);
  const fix = !owner() ? '' : chosen ? 'finish it on the game page' : gone ? '' : !owner() ? '' : mod ? 'disable ' + mod.name : why.kind === 'memory' && last.can?.includes('memory') ? 'change the memory' : undo ? 'undo the last changes' : '';
  $('crashFix').hidden = !fix;
  setText('crashFix', fix);
  $('crashMore').hidden = !(why.details && why.details.length);
  if (!$('crashLines').hidden) setText('crashLines', (why.details || []).join('\n'));
}
$('crashFix').onclick = async () => {
  const { mod, kind } = last.why;
  if ($('crashFix').textContent.startsWith('finish')) return toPending();
  if (!mod && kind === 'memory') { await showView('config'); showPart('memory'); return; }
  // The game page then shows what waits, with the button that tests it and starts the server.
  if (await change(mod ? { op: 'off', kind: mod.kind, file: mod.file } : { op: 'undo' }, $('crashFix'))) return toPending();
};
async function toPending() { await showView('mods'); if (!$('fixes').hidden) showFixes(); }
$('crashMore').onclick = () => {
  const open = $('crashLines').hidden;
  $('crashLines').hidden = !open;
  $('crashMore').setAttribute('aria-expanded', String(open));
  setText('crashMore', open ? 'hide the error' : 'show the error');
  drawCrash(null);
};
$('crashClose').onclick = () => { localStorage.setItem(crashKey(), last.why.time); $('crash').hidden = true; drawTrouble(last); };
$('nobodyAdd').onclick = async () => { await showView('players'); $('allowName').focus(); };
$('backup').onclick = async () => {
  saving = newest();
  if (!(await act('backup'))) { saving = null; buttons(); }
};
// Written like this: "## 1.2.0: What it's about (2026-12-18)", with a "- " line for each change.
function drawNotes(text) {
  let list = null;
  $('notesList').replaceChildren();
  for (const line of text.split('\n')) {
    const head = line.match(/^## ([\d.]+): (.+) \(([\d-]+)\)$/);
    if (head) {
      const part = make('section');
      list = make('ul');
      part.append(make('h3', '', head[2]), make('small', '', 'version ' + head[1] + ', ' + day(head[3] + 'T12:00')), list);
      $('notesList').append(part);
    } else if (list && line.startsWith('- ')) list.append(make('li', '', line.slice(2)));
  }
}
$('notesOpen').onclick = () => spin($('notesOpen'), async () => {
  showProblem('');
  try {
    const response = await fetch('/patch-notes.md', { redirect: 'manual', signal: AbortSignal.timeout(15000) });
    if (!response.ok) throw new Error();
    drawNotes(await response.text());
    $('notes').showModal();
    $('notes').scrollTop = 0;
    noteGoal = null;
    drawNoteNext();
  } catch (error) { showProblem(UNREACHED); }
});
$('notesClose').onclick = () => $('notes').close();
// The arrow goes to the next version. Pressing it again while the page still moves goes one further. It's gone at the last one.
let noteGoal = null;  // where it's on its way to
const noteNext = () => { const box = $('notes'), from = noteGoal ?? box.scrollTop; return [...$('notesList').children].slice(1).map((part) => part.offsetTop - 14).find((top) => top > from + 8); };
function drawNoteNext() {
  const box = $('notes'), end = box.scrollHeight - box.clientHeight, gone = (noteGoal ?? box.scrollTop) >= end - 4 || noteNext() === undefined;
  if (gone && document.activeElement === $('notesNext')) $('notesClose').focus({ preventScroll: true });
  $('notesNext').disabled = gone;
}
$('notes').addEventListener('scroll', drawNoteNext, { passive: true });
$('notes').addEventListener('scrollend', () => { if (noteGoal !== null && Math.abs($('notes').scrollTop - noteGoal) < 3) noteGoal = null; drawNoteNext(); });  // another press ends the move before it early
for (const kind of ['wheel', 'touchmove', 'keydown']) $('notes').addEventListener(kind, (event) => { if (event.target.closest('#notesNext') === null || kind !== 'keydown') noteGoal = null; }, { passive: true });
$('notesNext').onclick = () => {
  const box = $('notes'), top = noteNext();
  if (top === undefined) return;
  noteGoal = calm.matches ? null : Math.min(top, box.scrollHeight - box.clientHeight);
  box.scrollTo({ top, behavior: calm.matches ? 'auto' : 'smooth' });
  drawNoteNext();
};
// Pressing beside a window closes it too. Not while you're typing a reason: then that press only puts the keyboard away.
for (const box of [$('confirm'), $('notes'), $('pcAdd')]) {
  let began = false;
  const beside = (event) => { const { left, right, top, bottom } = box.getBoundingClientRect(); return event.target === box && (event.clientX < left || event.clientX > right || event.clientY < top || event.clientY > bottom); };
  box.addEventListener('pointerdown', (event) => { began = beside(event) && document.activeElement !== $('why'); });
  box.addEventListener('click', (event) => { if (began && beside(event)) box.close(); });
}
$('confirmNo').onclick = closeAsk;
$('confirmYes').onclick = () => { const action = asking; closeAsk(); if (action) action(); };
$('confirmLater').onclick = () => { const action = later; closeAsk(); if (action) action(); };
$('commandForm').onsubmit = async (event) => {
  event.preventDefault();
  const command = $('command').value.trim().replace(/[\u201c\u201d]/g, '"').replace(/[\u2018\u2019]/g, '\'');  // phones like to type curly quotes
  if (!command) return;
  $('command').value = draft = '';
  hideHints();
  showProblem('');
  addLines([{ time: Date.now(), text: '> ' + command }], 'sent');
  if (/^creeper\W*$/i.test(command)) return void setTimeout(() => addLines([{ time: Date.now(), text: 'aw man' }], 'sent'), 500);
  if (typed[typed.length - 1] !== command) typed.push(command);
  typedAt = typed.length;
  try {
    const { reply } = await api('/api/' + current + '/command', { command });
    remember(command);
    if (reply) addLines([{ time: Date.now(), text: reply }], 'sent');
  } catch (error) {
    if (!$('command').value) $('command').value = command;  // so it doesn't have to be typed again
    if (error.status === 401) return showLogin();
    showProblem(error.message);
  }
};
// The game logs what's said here too, so it comes back into the chat that way.
$('chatForm').onsubmit = (event) => {
  event.preventDefault();
  const text = $('chatText').value.replace(/\p{Cf}/gu, '').trim();
  if (!text) return;
  showProblem('');
  spin($('chatSend'), async () => {
    try {
      const { reply } = await api('/api/' + current + '/command', { command: 'say ' + text });
      if (reply) return showProblem(reply);
      $('chatText').value = '';
      $('chat').scrollTop = $('chat').scrollHeight;
      await refresh();
    } catch (error) { if (error.status === 401) return showLogin(); showProblem(error.message); }
  });
};
// The up and down arrows go through the suggestions, and without those they bring back earlier commands.
const typed = [];
let typedAt = 0, draft = '';  // draft is what you were typing before you went back
$('command').onkeydown = (event) => {
  if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey || hintKey(event)) return;
  const to = typedAt + ({ ArrowUp: -1, ArrowDown: 1 }[event.key] || 0);
  if (to === typedAt || to < 0 || to > typed.length) return;
  event.preventDefault();
  if (typedAt === typed.length) draft = $('command').value;
  typedAt = to;
  $('command').value = to < typed.length ? typed[to] : draft;
};

// ---------- suggestions in the console ----------

// suggest.js says what could come next, and this shows it: a list above the box, or on a phone a row to press, like the one on its
// keyboard. Nothing is ever sent by itself. The arrows put a suggestion in the box and the last one leads back to what you typed, so
// Enter always sends exactly what you see. Tab and pressing one fill it in and go on to the next word.
let hints = null;  // { typed: what's in the box, from: where the word begins, options, at: the one that's picked, or -1 }
const known = { id: '', time: 0, people: [], own: {} };  // everyone the server knows, for the names of who isn't online, and its own teams and so on

// What you use often and used lately is suggested first. Each use counts for half after two weeks. It stays on this device, and only has
// commands and names from the game, never what you say or who it was for.
const HALF = 14 * 24 * 3600 * 1000;
let used = {};  // { word: [how much it counts, when that was] }
try { used = Object.assign({}, JSON.parse(localStorage.getItem('used'))); } catch (error) { /* starts empty */ }
const worth = ([count, time]) => count * .5 ** ((Date.now() - time) / HALF);
const adviser = () => (last.files ? suggest : suggestTown);  // each game has its own console
const favorites = () => Object.keys(used).sort((a, b) => worth(used[b]) - worth(used[a]));
function remember(command) {
  if (!globalThis.suggest) return;
  for (const word of adviser().known(command)) used[word] = [(used[word] ? worth(used[word]) : 0) + 1, Date.now()];
  used = Object.fromEntries(favorites().slice(0, 200).map((word) => [word, used[word]]));
  localStorage.setItem('used', JSON.stringify(used));
}

function hideHints() {
  if (!hints) return;
  hints = null;
  $('hints').hidden = true;
  $('command').setAttribute('aria-expanded', 'false');
  $('command').removeAttribute('aria-activedescendant');
}
function peopleToSuggest() {
  const here = (last.players && last.players.names) || [], rest = known.id === current ? known.people : [];
  return [...here.map((name) => ({ ...rest.find((p) => p.name === name), name, online: true })), ...rest.filter((p) => !here.includes(p.name))].filter((p) => (last.files ? /^\w{1,16}$/.test(p.name) : !p.own && !p.name.includes('"')));
}
function showHints(pressed) {
  const box = $('command'), text = box.value;
  if (!globalThis.suggest || !last || !(last.files || last.can?.includes('options')) || box.disabled || document.activeElement !== box || box.selectionStart !== text.length) return hideHints();
  const { from, options } = adviser()(text, peopleToSuggest(), known.id === current ? known.own : {}, favorites());
  if (!options.length) return hideHints();
  hints = { typed: text, from, options, at: -1 };
  const letters = text.length - from;
  $('hints').replaceChildren(...options.map(({ word, note, hit }, i) => {
    const row = make('div', note && /^[^a-z#]/i.test(word) ? 'hint says' : 'hint'), name = make('span');  // a number says nothing without its note, also on a phone
    row.id = 'hint' + i;
    row.setAttribute('role', 'option');
    row.setAttribute('aria-selected', 'false');
    name.append(word.slice(0, hit), make('i', '', word.slice(hit, hit + letters)), word.slice(hit + letters));  // what you'd add stands out, not what's already there
    row.append(name);
    if (note) row.append(make('small', '', note));
    row.onclick = () => takeHint(i, true);
    return row;
  }));
  $('hints').classList.toggle('next', pressed === true);
  $('hints').hidden = false;
  $('hints').scrollLeft = 0;
  box.setAttribute('aria-expanded', 'true');
  box.removeAttribute('aria-activedescendant');
}
function takeHint(i, pressed) {
  const { typed: text, from, options } = hints, { word, more } = options[i], box = $('command');
  box.value = text.slice(0, from) + word + (more ? ' ' : '');
  box.focus();
  box.setSelectionRange(box.value.length, box.value.length);
  box.scrollLeft = box.scrollWidth;
  showHints(pressed);
}
function hintKey(event) {
  if (!hints) return false;
  const { options, at } = hints, box = $('command'), way = { ArrowDown: 1, ArrowUp: -1 }[event.key];
  if (event.key === 'Tab' && !event.shiftKey) takeHint(Math.max(0, at));
  else if (event.key === 'Escape') {
    event.stopPropagation();  // it only closes this, not the big console
    if (at >= 0) box.value = hints.typed;
    hideHints();
  } else if (way) {
    const rows = $('hints').children, to = (at + 1 + way + options.length + 1) % (options.length + 1) - 1;
    if (at >= 0) rows[at].setAttribute('aria-selected', 'false');
    hints.at = to;
    box.value = to < 0 ? hints.typed : hints.typed.slice(0, hints.from) + options[to].word;
    box.setSelectionRange(box.value.length, box.value.length);
    if (to < 0) box.removeAttribute('aria-activedescendant');
    else {
      rows[to].setAttribute('aria-selected', 'true');
      rows[to].scrollIntoView({ block: 'nearest', inline: 'nearest' });
      box.setAttribute('aria-activedescendant', rows[to].id);
    }
  } else return false;
  event.preventDefault();
  return true;
}
$('command').oninput = () => { typedAt = typed.length; showHints(); };
$('command').onblur = hideHints;
// The names of everything in the game are only needed here, so the page opens without waiting for them.
function loadNames() {
  if (globalThis.GAME_NAMES || document.getElementById('gameNames')) return;
  const script = make('script');
  script.id = 'gameNames';
  script.src = $('namesFile').getAttribute('href');
  script.onload = () => { if (hints ? hints.at < 0 : $('command').value) showHints(); };
  script.onerror = () => script.remove();  // the next time you go to the console, it tries again
  document.body.append(script);
}
const things = {};  // zomboid's items and vehicles, for each server
const allThings = async (id) => things[id] ||= await api('/api/' + id + '/options', { op: 'things' });
$('command').onfocus = async () => {
  if (!last || last.files) loadNames();
  if ($('command').value) showHints();
  if (!last || !(last.files || last.can?.includes('options')) || (known.id === current && Date.now() - known.time < 60000)) return;
  const id = current;
  Object.assign(known, { id, time: Date.now(), people: known.id === id ? known.people : [], own: known.id === id ? known.own : {} });
  try {
    const zomboid = !last.files, { players, own } = await files({ op: 'players' });
    if (id !== current) return;
    known.own = own || (zomboid ? known.own : {});
    known.people = players.sort((a, b) => (b.seen || 0) - (a.seen || 0));
    if (hints && hints.at < 0) showHints();
    if (zomboid && owner()) {  // the items, vehicles and settings, which only the owner may read
      const [things, set] = await Promise.all([allThings(id), api('/api/' + id + '/options', { op: 'read' })]);
      if (id !== current) return;
      known.own = { ...things, options: set.game.filter((one) => one.kind !== 'secret') };
      if (hints && hints.at < 0) showHints();
    }
  } catch (error) { known.time = 0; }  // who's online is still suggested
};
$('hints').onmousedown = (event) => event.preventDefault();  // keeps the cursor in the box, and a phone's keyboard open
window.addEventListener('online', () => { if ($('login').hidden) refresh(); });  // back on a network, so don't wait for the old question
// Opening the app starts on the overview with the newest lines. Only a notification, or a reload the panel does by itself, opens somewhere else.
// Leaving it open in the background keeps your page, however long. An iPhone sometimes reloads a web app that waited in the background, to
// free memory, and that looks just like opening it again. So when it comes back within a few minutes of being left, it stays where you were.
function fresh() {
  if (sessionStorage.getItem('keepPage')) return sessionStorage.removeItem('keepPage');
  const away = recently();
  localStorage.removeItem('away');
  if (spotIn(location.hash.slice(1))) return;  // a notification's part of the page comes first
  if (Object.values(NAMES).includes(String(away.page).split('-')[0])) {
    try { history.replaceState(null, '', here() + (away.page && '#' + away.page)); } catch (error) { /* not allowed here */ }
    return;
  }
  address('main', 'replace');
}
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { if (arrived) localStorage.setItem('away', JSON.stringify({ at: Date.now(), page: NAMES[view] && NAMES[view] + (view === 'config' && part ? '-' + spotOf(part) : person ? '-' + encodeURIComponent(person) : ''), server: current })); return; }
  localStorage.removeItem('away');
  if ($('login').hidden) refresh();
});
if (pairing) {
  api('/api/pair', { code: pairing }).then(() => { refresh(); toast('this device is paired'); },
    (error) => refresh().finally(() => { $('loginError').textContent = error.status ? error.message : 'can\'t reach the panel.'; }));
} else if (joining) openInvite();
else refresh();

// ---------- the files page ----------

let view = 'main', opened = null, extras = null;

const files = (request) => api('/api/' + current + '/files', request);

function make(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

// The strip itself: a piece with a round end for each [kind, share of the whole], the next one curved around it, and the rest is free. A piece too small
// to see is left out, and one that's hardly there is a dot.
function stripOf(pieces) {
  const strip = make('div', 'strip'), rest = 1 - pieces.reduce((all, [, share]) => all + share, 0);
  strip.setAttribute('aria-hidden', 'true');
  for (const [kind, share] of [...pieces, ['free', rest]]) {
    if (share < .002) continue;
    const piece = make('i', kind);
    if (kind !== 'free') piece.style.setProperty('--long', share * 100 + '%');
    strip.append(piece);
  }
  return strip;
}
// One strip for something that has a fixed size, like disk space, with what's in it and what's free. "parts" are {name, size, kind}: the kind
// ("system", "one" or "two") is its color. The names and sizes are always under it, so nobody has to go by the colors. For what may not fit,
// see drawBlocks.
function roomBar(parts, total, words, say = (n) => gb(n) + ' gb') {
  const box = make('div', 'roombar'), list = make('ul');
  const line = (kind, name, size) => { const row = make('li'); row.append(make('i', kind), name + ' ', make('span', '', size)); list.append(row); };
  for (const part of parts) line(part.kind, part.name, say(part.size));
  line('free', 'free', say(total - parts.reduce((all, part) => all + part.size, 0)));
  list.setAttribute('aria-label', words + ', ' + say(total) + ' in all');
  box.append(stripOf(parts.map((part) => [part.kind, part.size / Math.max(total, 1)])), list);
  return box;
}

function link(text, label, action, more = '') {
  const button = make('button', 'plain pill' + more, text);
  button.type = 'button';
  button.setAttribute('aria-label', label);
  button.onclick = () => action(button);
  return button;
}

function failed(error) { if (error.status === 401) showLogin(); else showProblem(error.message); }

function dirty() { return settingsDirty(); }

function leaveEditor(then) {
  if (modSetTyped()) return leaveModSet(() => { closeModSet(); leaveEditor(then); });
  if (!dirty()) return then();
  ask('leave without saving? the settings stay as they were last saved.', 'leave', then);
  $('confirmNo').textContent = 'stay here';
}

// A row of names with a glass highlight behind the picked one: the servers, the pages, and the console and the chat. Under a finger or
// the mouse the highlight lifts up, you can slide it, and it goes where you let go.
let sliding = false;  // while it follows a finger, nothing else is drawn
const calm = matchMedia('(prefers-reduced-motion: reduce)'), small = matchMedia('(max-width: 640px)');
function glassBar(bar, choose) {
  const names = [...bar.querySelectorAll('button')], slider = bar.querySelector('.slider');
  let on = null, held = null, letGo = 0, later = 0;
  const rolls = () => bar.classList.contains('rolls');  // more servers than fit: a finger rolls the row, instead of taking the highlight along
  const ends = () => {
    const over = bar.scrollWidth - bar.clientWidth, at = bar.scrollLeft;
    bar.classList.toggle('rolls', over > 1);
    bar.style.setProperty('--before', Math.min(28, Math.max(0, at)) + 'px');
    bar.style.setProperty('--after', Math.min(28, Math.max(0, over - at)) + 'px');
  };
  const place = (to) => {
    const button = to || names.find((b) => b.getAttribute('aria-pressed') === 'true');
    if (!button?.offsetWidth) return;
    if (rolls() && !held && on !== button) bar.scrollTo({ left: button.offsetLeft - (bar.clientWidth - button.offsetWidth) / 2, behavior: slider.hidden || calm.matches ? 'auto' : 'smooth' });
    slider.style.translate = button.offsetLeft + 'px';
    slider.style.width = button.offsetWidth + 'px';
    if (slider.hidden) {  // the first time it's just there, with nothing to slide from
      slider.hidden = false;
      slider.getBoundingClientRect();
      slider.classList.add('moves');
    } else if (on !== button && !held && !calm.matches && small.matches) slider.animate({ scale: [getComputedStyle(slider).scale.replace('none', '1'), '1.14 .9', '1 1'] }, { duration: 320, easing: 'ease-out' });  // glass stretches as it goes
    on = button;
  };
  const nearest = (x) => names.filter((b) => b.offsetWidth).reduce((best, b) => { const box = b.getBoundingClientRect(), far = Math.abs(box.left + box.width / 2 - x); return !best || far < best.far ? { b, far } : best; }, null).b;
  const pressed = (x) => names.find((b) => { const box = b.getBoundingClientRect(); return b.offsetWidth && box.left <= x && x < box.right; }) || nearest(x);  // the middle of a long name can be further away than its neighbor's
  const under = (button) => { for (const b of names) b.classList.toggle('under', b === button); };
  bar.onpointerdown = (event) => {
    if (!event.isPrimary || event.button) return;
    clearTimeout(later);
    later = 0;
    held = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false, frame: 0, time: Date.now(), late: event.pointerType === 'mouse' ? 0 : 28 };
    bar.setPointerCapture(event.pointerId);
    bar.classList.add('held');
    under(pressed(event.clientX));
    if (!rolls()) place(pressed(event.clientX));
  };
  bar.onpointermove = (event) => {
    if (!held || held.id !== event.pointerId) return;
    if (!held.moved) {
      const dx = Math.abs(event.clientX - held.x), dy = Math.abs(event.clientY - held.y);
      if (dy > 8 && dy > dx) return letBe();  // up or down is the page scrolling: the bar lets go and stays as it was
      if (dx <= 6 || dx < dy) return;
      if (rolls()) return letBe();
      // Measure once, because measuring while it moves costs frames.
      const spots = names.filter((b) => b.offsetWidth).map((b) => ({ b, left: b.offsetLeft, width: b.offsetWidth })), first = spots[0], end = spots[spots.length - 1];
      const width = spots.find((spot) => spot.b === nearest(held.x)).width, at = parseFloat(getComputedStyle(slider).translate) || 0;
      const edge = bar.getBoundingClientRect().left + bar.clientLeft, goal = (x) => Math.max(first.left, Math.min(end.left + end.width - width, x - edge - width / 2));
      Object.assign(held, { moved: true, spots, edge, goal, at, gap: at - goal(event.clientX), since: performance.now(), touches: [] });
      slider.style.translate = at + 'px';
      bar.classList.add('drags');
      sliding = true;
      held.frame = requestAnimationFrame(glide);
    }
    const now = performance.now();
    held.touches.push({ x: event.clientX, time: Math.abs(now - event.timeStamp) < 100 ? event.timeStamp : now });
    if (held.touches.length > 8) held.touches.shift();
    const x = event.clientX - held.edge, far = (spot) => Math.abs(spot.left + spot.width / 2 - x);
    const over = held.spots.reduce((best, spot) => far(spot) < far(best) ? spot : best).b;
    if (over !== held.over) { if (held.over) buzz(5); under(held.over = over); }
  };
  // Touches don't come in step with the screen: some frames get two, others none, and that looks like stuttering. So each frame shows
  // where the finger was a moment ago, worked out from the touches before and after it. Phones do the same for their own lists.
  // Measured on an iPhone, a touch is 12 to 16 ms old when it gets here, so with less than about 20 the one after it is often missing.
  // A mouse comes in step with the screen, so that one is followed right away.
  const glide = (now) => {
    if (!held || !held.moved) return;
    held.frame = requestAnimationFrame(glide);
    const when = now - held.late, touches = held.touches;
    let i = touches.length - 1;
    while (i > 0 && touches[i].time > when) i--;
    const a = touches[i], b = touches[i + 1];
    if (!a) return;
    const x = !b || b.time <= a.time ? a.x : a.x + (b.x - a.x) * Math.max(0, Math.min(1, (when - a.time) / (b.time - a.time)));
    // It starts where it was, not under the finger, and closes that gap quickly.
    const at = held.goal(x) + (calm.matches ? 0 : held.gap * Math.exp(-Math.max(0, now - held.since) / 45));
    if (Math.abs(at - held.at) > .05) slider.style.translate = (held.at = at) + 'px';
  };
  bar.onpointerup = bar.onpointercancel = bar.onlostpointercapture = (event) => {
    if (!held || held.id !== event.pointerId || (event.type === 'lostpointercapture' && event.target !== bar)) return;  // a name gives the finger to the bar
    const { moved, time } = held, button = event.type === 'pointerup' && (moved ? nearest : pressed)(event.clientX);  // not when the phone took the touch away
    on = moved ? nearest(event.clientX) : null;  // after sliding it only settles, without the stretch
    cancelAnimationFrame(held.frame);
    held = null;
    sliding = false;
    letGo = Date.now();
    bar.classList.remove('held', 'drags');
    under(null);
    // An iPhone gives its haptic with the click, which comes a moment after this. It leaves the click out when the page changes before that,
    // so then the button waits for it. A long press has no click, so it doesn't wait for that forever.
    if (button && !moved && button.querySelector('.tap') && Date.now() - time < 500) { later = setTimeout(() => { later = 0; choose(button); place(); }, 300); return; }
    if (button) { choose(button); if (!moved) buzz(); }
    place();
  };
  const letBe = () => {
    if (bar.hasPointerCapture(held.id)) bar.releasePointerCapture(held.id);
    held = null;
    letGo = Date.now();  // and the click that may still come chooses nothing
    bar.classList.remove('held');
    under(null);
    on = names.find((b) => b.getAttribute('aria-pressed') === 'true');  // it slides back without the stretch
    place();
  };
  const resized = new ResizeObserver(() => { if (bar.id === 'tabs') ends(); if (!held) place(); });
  if (bar.id === 'tabs') { bar.onscroll = ends; resized.observe(bar); ends(); }
  for (const button of names) {
    button.onclick = () => {
      if (!later && Date.now() - letGo <= 400) return;  // a finger was handled above
      clearTimeout(later);
      later = 0;
      choose(button);
      place();
    };
    resized.observe(button);
  }
  return { names, place };
}
const bar = glassBar($('views'), (button) => openPage(button.dataset.view)), pages = bar.names;
const feeds = glassBar($('feeds'), (button) => { const name = button.id === 'showChat' ? 'chat' : 'log'; localStorage.setItem('feed', name); showFeed(name); });

// The console with the chat, and the logs, can be bigger. On a phone they fill the screen, on a computer the box gets taller and stays that way.
const phone = matchMedia('(max-width: 640px), (max-height: 500px)'), eye = window.visualViewport;
const ROOMS = [
  { at: $('console'), place: $('place'), top: $('feeds'), box: () => $(feed === 'chat' ? 'chatBox' : 'logBox'), stage: $('stage'), shade: $('shade'), button: $('bigger'), saved: 'big' },
  { at: $('logsBox'), place: $('logsPlace'), top: $('logsTitle'), box: () => $('logsFrame'), stage: $('logsStage'), shade: $('logsShade'), button: $('logsBigger'), saved: 'bigLogs' }];
let pinned = [], steady = 0;
const isBig = (room) => room.at.classList.contains('big'), filled = () => phone.matches && ROOMS.find(isBig);  // the one that fills a phone's screen
function grow(room, on) {
  if (!on && room.at === $('logsBox')) wholeLogs();
  const ends = atEnds(), full = on && phone.matches;
  if (full && !isBig(room)) room.place.style.setProperty('--kept', room.at.offsetHeight + 'px');  // so the page behind it doesn't move
  if (!full) room.place.style.removeProperty('--kept');
  room.at.classList.toggle('big', on);
  room.button.setAttribute('aria-pressed', String(on));
  // Nothing behind a full screen can be reached.
  for (let node = room.at; node !== $('panel'); node = node.parentNode) for (const other of node.parentNode.children) if (other !== node) other.inert = full;
  fit(room);
  toEnds(ends);
  if (phone.matches) return;
  pinned = ends;  // the box changes its height bit by bit, and the newest lines stay in view on the way
  clearTimeout(steady);
  steady = setTimeout(() => { pinned = []; }, 400);
}
// On a computer the small history has no search and filter, only the big one does. So neither stays on where you can't see its button.
function wholeLogs() {
  if (!brief.matches) return;
  if ($('logsBad').getAttribute('aria-pressed') === 'true') onlyBadLogs(false);
  searchLogs(false);
}
brief.addEventListener('change', () => { if (!isBig(ROOMS[1])) wholeLogs(); });
function shrink() { if (landing) landing(); if (filled()) grow(filled(), false); }
// On a phone the window grows from its place on the page, and goes back there. Only whole pieces are moved, nothing is stretched or
// laid out again on the way: the top goes up, and the box slides out below it with the newest lines at its bottom edge.
// The light behind the page is there in full screen too, and stays where it is. So the glass looks the same all the way.
let landing = null;
function slide(room, on) {
  if (landing) landing();
  const box = room.box(), spot = () => ({ top: room.top.getBoundingClientRect().top, end: box.getBoundingClientRect().bottom });
  const before = spot();
  grow(room, on);
  if (calm.matches || !room.at.animate) return;
  const after = spot(), small = on ? before : after, full = on ? after : before;
  if (!on) { grow(room, true); room.button.setAttribute('aria-pressed', 'false'); }  // it stays as it is until it's back in its place
  const up = small.top - full.top, under = small.end - full.end - up;
  const timing = { duration: on ? 300 : 240, easing: 'cubic-bezier(.23,1,.32,1)', fill: 'both' };
  const fade = { ...timing, ...(on ? { duration: 160, easing: 'ease-out' } : { easing: 'ease-in-out' }) };
  const way = (big, little) => (on ? [little, big] : [big, little]);
  const moves = [
    room.at.animate({ transform: way('translateY(0)', 'translateY(' + up + 'px)') }, timing),
    box.animate({ transform: way('translateY(0)', 'translateY(' + under + 'px)') }, timing),
    room.shade.animate({ transform: way('translateY(0)', 'translateY(' + -up + 'px)') }, timing),
    room.shade.animate({ opacity: way(1, 0) }, fade),
    room.stage.animate({ opacity: way(0, 1) }, { ...fade, pseudoElement: '::after' })];
  landing = () => {
    landing = null;
    if (!on) grow(room, false);
    for (const move of moves) { move.onfinish = null; move.cancel(); }
    fit(room);
  };
  moves[0].onfinish = landing;
}
const atEnds = () => [$('log'), $('chat'), $('logs')].filter((box) => box.scrollHeight - box.scrollTop - box.clientHeight < 40);
// A new line doesn't pull a box back to its end while a finger is on it, because that finger may be about to scroll up. If it was only a tap,
// the box catches up when the finger lets go.
let finger = null;
const fingerIn = (box) => finger !== null && finger.box === box;
document.addEventListener('touchstart', ({ target }) => {
  const box = target.closest?.('#log,#chat,#logs');
  finger = box ? { box, top: box.scrollTop, end: atEnds().includes(box) } : null;
  if (box) for (const type of ['touchend', 'touchcancel']) target.addEventListener(type, fingerUp, { once: true, passive: true });  // on the line itself, which may be gone from the page by then
}, { capture: true, passive: true });
const fingerUp = (event) => {
  if (!finger || event.touches.length) return;
  const { box, top, end } = finger;
  finger = null;
  if (end && Math.abs(box.scrollTop - top) < 8) toEnds([box]);
};
const toEnds = (boxes) => { for (const box of boxes) box.scrollTop = box.scrollHeight; };
// The keyboard covers the page instead of making it smaller, so the window makes itself as big as what's left. Only while the
// keyboard is open: iPhones can keep an old position after it closes.
function fit(room) {
  const style = room.at.style, ends = atEnds();
  const keys = Boolean(eye) && isBig(room) && phone.matches && eye.scale < 1.01 && document.documentElement.clientHeight - eye.height > 120;
  room.at.classList.toggle('keys', keys);
  if (keys) { style.setProperty('--from', eye.offsetTop + 'px'); style.setProperty('--room', eye.height + 'px'); }
  else { style.removeProperty('--from'); style.removeProperty('--room'); }
  toEnds(ends);
}
if (eye) for (const name of ['resize', 'scroll']) eye.addEventListener(name, () => { if (filled() && !landing) fit(filled()); });
phone.addEventListener('change', () => { if (landing) landing(); for (const room of ROOMS) grow(room, !phone.matches && localStorage.getItem(room.saved) === 'yes'); });
for (const room of ROOMS) {
  if (!phone.matches && localStorage.getItem(room.saved) === 'yes') grow(room, true);
  room.button.onclick = () => {
    const on = room.button.getAttribute('aria-pressed') !== 'true';
    room.button.classList.add('moves');
    if (phone.matches) return slide(room, on);
    grow(room, on);
    localStorage.setItem(room.saved, on ? 'yes' : 'no');
    if (on) room.at.scrollIntoView({ block: 'start', behavior: calm.matches ? 'auto' : 'smooth' });
  };
}
document.addEventListener('keydown', (event) => { if (event.key === 'Escape' && !menu && !document.querySelector('dialog[open]') && filled()) slide(filled(), false); });
const taller = new ResizeObserver(() => toEnds(pinned));
for (const name of ['log', 'chat', 'logs']) taller.observe($(name));

// Glass lights up from within where you press it.
function light(event) {
  const glass = event.target.closest && event.target.closest('.btn,.pill,.dots,.round,.choice,.folder');
  if (!glass) return;
  const box = glass.getBoundingClientRect();
  glass.style.setProperty('--x', event.clientX - box.left + 'px');
  glass.style.setProperty('--y', event.clientY - box.top + 'px');
}
document.addEventListener('pointerdown', light, { passive: true });
document.addEventListener('touchstart', () => {}, { passive: true });  // without this, an iPhone doesn't show that a button is pressed

// A finger that scrolls the page can land on a switch: the settings' toggles, or the invisible ones on top of some buttons for the haptic.
// An iPhone gives that finger to the switch: the page doesn't move, the knob lights up and follows the finger, with a haptic each time it
// crosses. So once the finger has moved more up or down than a tap does, it's scrolling: the switch doesn't get the moves any more, the
// page is scrolled here, and it glides on a little when the finger lets go, like a page does. A tap still goes to the switch, haptic and all.
const SWITCHES = 'input[switch],.switch-box';
let swipe = null, glide = 0;
// A finger on a page that still glides is there to stop it, and not to press what happens to be under it. So that one press is left out. What
// doesn't move along with the page, like the menu at the bottom, always works.
// The same goes for a finger that went up or down before it let go: that was the start of a scroll. A menu you slide through is never part of this.
let rolled = { at: 0, what: null }, stopping = false, letUp = 0, down = null;
const STAYS = 'header,.views,.save-bar,.menu,.switch,.hints,#toast,#problem,input[type=range]';
const across = (dy, dx) => Math.abs(dy) > 8 && Math.abs(dy) > Math.abs(dx) * .7;  // a thumb goes in a curve
document.addEventListener('scroll', (event) => { rolled = { at: performance.now(), what: event.target }; }, { capture: true, passive: true });
document.addEventListener('touchstart', (event) => {
  const { target } = event, page = rolled.what === document, [finger] = event.touches;
  clearTimeout(letUp);
  down = event.touches.length === 1 && target.closest && !target.closest(STAYS) ? { x: finger.clientX, y: finger.clientY } : null;
  stopping = event.touches.length === 1 && Boolean(target.closest) && performance.now() - rolled.at < 90 && (page ? !target.closest('dialog') : rolled.what.contains(target)) && !target.closest(STAYS);
}, { passive: true, capture: true });
for (const type of ['touchend', 'touchcancel']) document.addEventListener(type, (event) => {
  const [finger] = event.changedTouches;
  if (down && finger && across(finger.clientY - down.y, finger.clientX - down.x)) stopping = true;
  if (stopping && event.cancelable) event.preventDefault();  // so a field doesn't open the keyboard either
  clearTimeout(letUp);
  letUp = setTimeout(() => { stopping = false; }, 400);
}, { capture: true });
window.addEventListener('click', (event) => {  // on the window, so it's before everything else
  // Where the row under the finger was drawn again meanwhile, the end of the touch isn't heard. So the press itself is looked at too.
  if (!stopping && !(down && event.pointerType === 'touch' && across(event.clientY - down.y, event.clientX - down.x))) return;
  event.preventDefault();
  event.stopImmediatePropagation();
}, true);
document.addEventListener('touchstart', (event) => {
  cancelAnimationFrame(glide);
  const one = event.touches.length === 1 && event.target.closest, box = one && event.target.closest(SWITCHES + ',.tap');
  const list = one && !box && catching.length ? event.target.closest(WINDOWS) : null;
  swipe = box || list ? { at: event.timeStamp, y: event.touches[0].clientY, x: event.touches[0].clientX, box: roller(), top: roller().scrollTop, list, past: stopping && rolled.what === document, moved: false, ours: false, held: false, marks: [] } : null;
}, { passive: true, capture: true });
// Only the switches themselves listen to the finger. If the whole page did, the phone would ask here first with every scroll it begins, and that
// shows as a stutter when something else is still gliding.
// The windows that scroll listen too, but only shortly after the page has moved: an iPhone then gives the next swipe to the page again, also when
// it starts in a list. So that swipe is taken from its first move, because later is too late, and it scrolls the list here.
// Only that one: what's scrolled here moves at 60 frames a second, and what the phone scrolls by itself at 120.
const WINDOWS = '.scrolls:not(.whole),#log,#foundLines,#chat,#chatHits,#logs';
let catching = [], caught = 0;
const letGo = () => {
  if (swipe && !swipe.over) { caught = setTimeout(letGo, 500); return; }  // not in the middle of a swipe
  for (const box of catching) box.removeEventListener('touchmove', dragOver);
  catching = [];
};
document.addEventListener('scroll', ({ target }) => {
  if (target !== document || mouse.matches) return;
  if (!catching.length) for (const box of catching = [...document.querySelectorAll(WINDOWS)]) box.addEventListener('touchmove', dragOver, { passive: false });
  letGoSoon();
}, { passive: true });
const letGoSoon = () => { clearTimeout(caught); caught = setTimeout(letGo, 1000); };
function dragOver(event) {
  if (!swipe || event.touches.length !== 1 || event.seen) return;
  event.seen = true;  // a switch in a list is heard twice
  const y = event.touches[0].clientY, dy = y - swipe.y, dx = event.touches[0].clientX - swipe.x;
  if (!swipe.moved && swipe.past && event.timeStamp - swipe.at > 180) swipe.past = false;  // it stopped the page and stayed there, so now it's about the list
  if (swipe.list && !swipe.moved && !swipe.past && event.cancelable && Math.abs(dy) >= Math.abs(dx)) { event.preventDefault(); swipe.held = true; }
  if (Math.abs(dy) > 4 && Math.abs(dy) > Math.abs(dx)) document.documentElement.classList.add('swiping');  // the pressed look goes as soon as the finger moves
  if (!swipe.moved && across(dy, dx)) {  // a thumb goes in a curve
    swipe.moved = true;
    swipe.ours = event.cancelable && !(swipe.list && swipe.past);  // not when the page already scrolls by itself
    const list = swipe.list || event.target.closest(WINDOWS);
    if (list && !swipe.past) { swipe.box = list; swipe.top = list.scrollTop; }  // in a list it moves the list and never the page, like the phone does next to the switch. a finger that flicks a gliding page on stays with the page
    document.documentElement.classList.add('swiping');
  }
  if (!swipe.ours) return;
  event.preventDefault();  // the switch doesn't follow the finger, and gives no haptics
  swipe.box.scrollTop = swipe.top - dy;
  swipe.marks.push([event.timeStamp, y]);
  if (swipe.marks.length > 6) swipe.marks.shift();
}
// A finger only flips a switch with a tap or a slide to the side, on a page that lies still. The switch keeps track of that by itself: when its row
// is drawn again under the finger, it isn't in the page any more, and then only the switch still hears what the finger does.
const presses = new WeakMap();
const isSlip = (box) => { const press = presses.get(box); return Boolean(press) && performance.now() - press.at < 700 && press.slip; };
function overSwitch(box) {
  box.addEventListener('touchmove', dragOver, { passive: false });
  if (box.className === 'tap') return box;  // the invisible ones on buttons only give a haptic
  const follow = (event) => {
    const press = presses.get(box), finger = event.changedTouches[0];
    if (!press) return;
    press.at = performance.now();
    if (event.type === 'touchcancel' || !finger || event.touches.length > 1 || across(finger.clientY - press.y, finger.clientX - press.x)) press.slip = true;
  };
  box.addEventListener('touchstart', (event) => {
    const [finger] = event.touches, moved = rolled.what === document || Boolean(rolled.what && rolled.what.contains(box));
    presses.set(box, { x: finger.clientX, y: finger.clientY, at: performance.now(), slip: event.touches.length > 1 || (moved && performance.now() - rolled.at < 200) });
  }, { passive: true });
  for (const type of ['touchmove', 'touchend', 'touchcancel']) box.addEventListener(type, follow, { passive: true });
  for (const type of ['input', 'change']) box.addEventListener(type, takeBack, true);
  return box;
}
for (const box of document.querySelectorAll(SWITCHES)) overSwitch(box);
const scrolled = () => swipe && swipe.moved;
document.addEventListener('touchend', (event) => {
  if (catching.length && !(swipe && swipe.ours)) letGoSoon();  // a finger that stopped the page and lay still for a while
  if (!swipe) return;
  const up = event.changedTouches[0];  // android doesn't tell about the first bit of a swipe, so it's also looked at here
  if (across(up.clientY - swipe.y, up.clientX - swipe.x)) swipe.moved = true;
  if (!swipe.moved) {
    const tap = swipe.held && !stopping && event.cancelable && event.type === 'touchend';
    document.documentElement.classList.remove('swiping');
    swipe = null;
    if (tap) { event.preventDefault(); event.target.click(); }  // a tap that trembled a little: its moves were taken, so the phone may not press it any more
    return;
  }
  document.documentElement.classList.remove('swiping');
  if (swipe.ours && swipe.list) { clearTimeout(caught); caught = setTimeout(letGo); }
  const { marks, box } = swipe, first = marks[0], last = marks[marks.length - 1];
  if (swipe.ours && first && last[0] - first[0] > 0 && !calm.matches) {
    // By time and not by frame, so it's the same glide at 60 and at 360 frames a second. What's less than a pixel isn't lost.
    let speed = (first[1] - last[1]) / (last[0] - first[0]), before = performance.now(), at = box.scrollTop;  // pixels a millisecond
    const step = (now) => {
      const passed = Math.max(0, Math.min(50, now - before));
      before = now;
      speed *= Math.pow(.998, passed);  // like an iPhone's own
      if (Math.abs(speed) < .024) return;
      if (Math.abs(box.scrollTop - at) > 1.5) return;  // it's at its end, or something else moved it
      at += speed * passed;
      box.scrollTop = at;
      glide = requestAnimationFrame(step);
    };
    glide = requestAnimationFrame(step);
  }
  const done = swipe;
  done.over = true;
  setTimeout(() => { if (swipe === done) swipe = null; }, 400);  // the click that may still come. the next swipe may have begun by then, and that one goes on
}, { capture: true });
document.addEventListener('touchcancel', () => { document.documentElement.classList.remove('swiping'); swipe = null; }, { capture: true });
document.addEventListener('click', (event) => {
  if (!scrolled() || !event.target.closest || !event.target.closest(SWITCHES + ',.tap')) return;
  event.preventDefault();  // the switch stays as it was
  event.stopPropagation();  // and the button under it isn't pressed
}, true);
// An iPhone's switch can go over without a click. Then it goes back before anything hears of it: "input" comes first, and "change" after it.
let undone = null;
function takeBack(event) {
  const box = event.target;
  if (!box.matches || !box.matches(SWITCHES) || !(scrolled() || stopping || isSlip(box))) return;
  if (undone !== box) box.checked = !box.checked;
  undone = event.type === 'input' ? box : null;
  event.stopImmediatePropagation();
}
for (const type of ['input', 'change']) window.addEventListener(type, takeBack, true);

// Each page has its own address, so the back button works, and loading the page again brings you back to where you were.
const NAMES = { main: '', players: 'players', mods: 'files', config: 'settings' };
const SPOTS = { console: 'feeds', backups: 'backups' };  // parts of the overview that a notification can open
// "console-zomboid" is the console of that server. Without a server, it's the one that's open.
function spotIn(where) { const [spot, id] = where.split('-'); return SPOTS[spot] && { spot, id }; }
let headed = '';  // the part to show once the other server is in
function showSpot(spot) {
  if (spot === 'console') showFeed('log');
  $(SPOTS[spot]).scrollIntoView({ block: 'center' });
}
function address(name, how, inside) {
  try { history[how + 'State'](null, '', here() + (NAMES[name] && '#' + NAMES[name] + (inside ? '-' + (name === 'config' ? spotOf(inside) : encodeURIComponent(inside)) : ''))); return true; } catch (error) { return false; }  // not allowed here, for example in a preview
}
function openPage(name) {
  if (name === view && name === 'config' && part && !wide.matches) return leavePart();  // and out of what's open in it
  if (name === view && name === 'players' && person) return leavePerson();
  if (name === view) return roller().scrollTo({ top: 0, behavior: calm.matches ? 'auto' : 'smooth' });  // pressing the page you're on goes to its top
  address(name, 'push');
  showView(name);
}
function readable(name) { try { name = decodeURIComponent(name); } catch (error) { return ''; } return /^[^/]{1,50}$/.test(name) ? name : ''; }
function follow() {
  const where = location.hash.slice(1), to = spotIn(where), first = where.split('-')[0], inside = where.slice(first.length + 1), name = Object.keys(NAMES).find((key) => NAMES[key] === first) || 'main';
  if (to && to.id && to.id !== current && last.servers.some((server) => server.id === to.id)) {
    address(view, 'replace', view === 'config' ? part : person);
    return leaveEditor(() => { headed = to.spot; if (view !== 'main') showView('main'); switchTo(to.id); });
  }
  if (name !== view) showView(name);
  if (name === 'config') showPart(partAt(inside));
  if (name === 'players') showPerson(readable(inside));
  if (!to) return;
  address('main', 'replace');
  showSpot(to.spot);
}
window.addEventListener('popstate', () => {
  closeAsk();
  shrink();
  $('notes').close();
  closeTasks();
  if (last && last.installed) follow();
});
// A notification was pressed while the app was already open.
if (pageBuild && navigator.serviceWorker) navigator.serviceWorker.addEventListener('message', (event) => {
  if (phoneApp && event.data && typeof event.data.where === 'string') phoneApp.mine();  // it's about this panel, so back to it
  if (!event.data || typeof event.data.where !== 'string' || !last || !last.installed) return;
  if (event.data.where) history.pushState(null, '', '/#' + event.data.where);
  follow();
});

// The buttons are always in reach, so you may be far down. Start a new page at its top.
function toTop(name) {
  if (roller() !== document.scrollingElement) roller().scrollTop = 0;
  const top = $(name + 'Page').getBoundingClientRect().top + scrollY - (small.matches ? 90 : 160);
  if (scrollY > top) scrollTo(0, Math.max(0, top));
}

// A file that's being edited stays open while you look at another page. Gives a promise when what's on the page has to come first.
function showView(name) {
  if (pages.find((button) => button.dataset.view === name).hidden) name = 'main';  // an address from another server
  closeMenu();
  shrink();
  view = name;
  for (const button of pages) {
    button.setAttribute('aria-pressed', String(button.dataset.view === name));
    $(button.dataset.view + 'Page').hidden = button.dataset.view !== name;
  }
  placeFoot();
  bar.place();
  hold();
  if (sought) seek('');
  if (!$('glanceRest').hidden) openGlance(false);
  if (partShown || name === 'config') showPart('');
  if (person) showPerson('');
  toTop(name);
  if (last && last.installed) drawCrash(going());
  if (name === 'main') { for (const box of [$('log'), $('chat')]) box.scrollTop = box.scrollHeight; loadLogs(true); }
  else if (name === 'players') {
    if (peopleOf !== current) { if (roster && roster.id === current) drawPeople(roster); else waits($('playersHome'), 'looking who has played…'); }  // and not the other server's
    return loadPeople();
  } else if (name !== 'config') { if (!owner()) return; if (!extras) waits($('modsPage'), 'looking at what\'s installed…'); return loadExtras(); }
  else {
    loadTwoStep();
    if (owner()) loadPasskeys();
    loadAlerts();
    if (!owner()) return;  // a helper's settings page has only what's their own
    loadHelpers();
    loadDoor();
    if (last && last.can?.includes('copies')) loadCopies();
    loadRelease();
    return loadSettings();
  }
}

// Updates of classypanel itself. While one goes in, the panel restarts, so a missed answer is tried again.
let releaseTimer = null, releaseFirst = null, releaseGoing = false;
async function loadRelease(body) {
  clearTimeout(releaseTimer);
  if (!releaseFirst) looks('releaseText', 'checking your version…');
  try { drawRelease(await api('/api/panel-update', body || { do: 'status' })); } catch (error) {
    if (releaseGoing) releaseTimer = setTimeout(loadRelease, 2000); else { if (!releaseFirst) setText('releaseText', 'the panel didn\'t answer. open this page again to try once more.'); failed(error); }
  }
}
function drawRelease(r) {
  releaseFirst = releaseFirst || r;  // the version this page was opened on
  releaseGoing = r.running;
  const updated = releaseFirst.current !== r.current;  // the panel came back on the new version
  setText('releaseSum', r.running ? 'updating…' : updated ? 'updated to ' + r.current + '.'
    : r.newest ? r.newest + ' is ready to install.' : (r.checked && !r.error && !r.why ? 'up to date, ' : 'version ') + r.current + '.');
  $('releaseSum').classList.toggle('wait', Boolean(r.newest) && !r.running && !updated);
  setText('releaseText', r.running ? 'downloading, checking and installing it. this takes a minute or so.'
    : updated ? 'it\'s in. reload the page for the new one, and the patch notes say what\'s new.'
    : r.failed ? 'the last update stopped, so nothing changed. the details are below.'
    : r.error ? 'couldn\'t check just now: ' + r.error + '.'
    : r.why ? r.why + '.'
    : r.newest ? 'you have ' + r.current + ', and ' + r.newest + ' is out. your game keeps running.'
    : r.checked ? 'you have ' + r.current + ', the newest one. last checked ' + day(r.checked) + ', ' + clock(r.checked) + '.' : 'you have ' + r.current + '.');
  $('releaseLines').hidden = !(r.running || r.failed) || !r.lines.length;
  setText('releaseLines', r.lines.join('\n'));
  $('releaseGo').hidden = !r.newest || r.running;
  $('releaseCheck').hidden = r.running;
  if (r.newest) $('releaseGo').textContent = 'update to ' + r.newest;
  if (updated && !r.running) { $('releaseGo').hidden = false; $('releaseGo').textContent = 'reload'; }
  $('releaseGo').closest('.get').hidden = $('releaseGo').hidden && $('releaseCheck').hidden;
  if (r.running) releaseTimer = setTimeout(loadRelease, 2000);
  if (updated && !r.running && notLately('updated-' + r.current, 60000)) toast('classypanel ' + r.current + ' is in');
}
$('releaseCheck').onclick = () => spin($('releaseCheck'), () => loadRelease({ do: 'check' }), 'checking');
$('releaseGo').onclick = () => {
  if ($('releaseGo').textContent === 'reload') return location.reload();
  installRelease($('releaseGo').textContent.replace('update to ', ''));
};
function installRelease(version) {
  ask('update classypanel to ' + version + '? once it\'s in, the panel restarts, which takes a few seconds. your games keep running, and nobody is kicked.', 'update', () =>
    spin($('releaseGo'), () => loadRelease({ do: 'install', version })));
}

// Pairing: the owner shows a code, a phone scans it, and it opens the panel already signed in.
function drawQr(box, rows) {
  const size = rows.length + 8, svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), path = document.createElementNS(svg.namespaceURI, 'path');
  let d = '';
  rows.forEach((row, y) => { for (const run of row.matchAll(/1+/g)) d += 'M' + (run.index + 4) + ' ' + (y + 4) + 'h' + run[0].length + 'v1h-' + run[0].length + 'z'; });
  svg.setAttribute('viewBox', '0 0 ' + size + ' ' + size);
  svg.setAttribute('shape-rendering', 'crispEdges');
  svg.setAttribute('role', 'img');
  svg.setAttribute('aria-label', 'code to scan');
  path.setAttribute('d', d);
  path.setAttribute('fill', '#0b0b0c');
  svg.append(path);
  box.replaceChildren(svg);
}
let pairUntil = 0, pairTimer = 0;
async function loadPair(body) {
  clearTimeout(pairTimer);
  const box = $('pairReady').parentNode, first = $('pairReady').hidden && $('pairSetup').hidden;
  if (first) waits(box, 'checking how your devices get in…');
  try { drawPair(await api('/api/pairing', body || { do: 'status' })); } catch (error) {
    if (first || body || error.status === 401) { failed(error); stuck(box, loadPair); } else pairTimer = setTimeout(tickPair, 1000);  // a check of its own that didn't get through tries again
  }
}
function drawPair(p) {
  came($('pairReady').parentNode);
  $('pairReady').hidden = !p.host;
  $('pairSetup').hidden = !!p.host;
  setText('pairCommand', p.setup || '');
  setText('pairStep1', p.kind === 'tailscale' ? 'put tailscale on the phone or computer, and sign in with the same account as this one.'
    : 'on the phone or computer, have your cloudflare login ready. it asks for it first.');
  if (p.url) { drawQr($('pairCode'), p.qr); setText('pairLink', p.url); $('pairCard').classList.remove('used'); }
  const was = pairUntil;
  pairUntil = p.until || 0;
  if (was && !pairUntil && Date.now() < was) {  // it was used, not left to run out
    $('pairCard').classList.add('used');
    setText('pairTime', 'paired. that device is signed in now.');
    toast('a device is paired');
  }
  $('pairCard').hidden = !pairUntil && !$('pairCard').classList.contains('used');
  $('pairCancel').hidden = !pairUntil;
  $('pairCopy').hidden = !pairUntil;
  $('pairLink').hidden = !pairUntil;
  setText('pairGo', pairUntil || $('pairCard').classList.contains('used') ? 'show a new code' : 'show a code');
  $('pairGo').classList.toggle('solid', !pairUntil);  // while a code is up, the code is what stands out
  tickPair();
}
function tickPair() {
  clearTimeout(pairTimer);
  if (!pairUntil) return;
  const left = Math.max(0, pairUntil - Date.now()), m = Math.floor(left / 60000), s = Math.floor(left / 1000) % 60;
  if (!left) { pairUntil = 0; $('pairCard').hidden = true; setText('pairGo', 'show a code'); $('pairGo').classList.add('solid'); $('pairCancel').hidden = $('pairCopy').hidden = true; return; }
  $('pairTime').replaceChildren('works once, for ', make('b', '', m + ':' + String(s).padStart(2, '0')), ' more.');
  // Each few seconds, see if it was used, so this page can say so.
  pairTimer = setTimeout(() => (Math.floor(left / 1000) % 3 ? tickPair() : $('pairRest').hidden || asleep() ? tickPair() : loadPair()), 1000);
}
$('pairGo').onclick = () => spin($('pairGo'), () => loadPair({ do: 'new' }), 'making one…');
$('pairCancel').onclick = () => { pairUntil = 0; $('pairCard').hidden = true; loadPair({ do: 'cancel' }); };
$('pairAgain').onclick = () => spin($('pairAgain'), () => loadPair(), 'checking…');
const copyText = async (id, button) => {
  try { await navigator.clipboard.writeText($(id).textContent); toast('copied'); ticked(button); } catch { showProblem('copy didn\'t work here. select it and copy it by hand.'); }
};
$('pairCopy').onclick = () => copyText('pairLink', $('pairCopy'));
$('pairCommandCopy').onclick = () => copyText('pairCommand', $('pairCommandCopy'));

// The settings page is a list. With room for it, what you pick opens next to the list, and something is always open. On a phone each
// line opens a page of its own. Never deeper than that. The names are for the address.
const PARTS = { backups: 'backups', memory: 'memory', helpers: 'access', alerts: 'notifications', pair: 'devices', sign: 'sign-in', release: 'updates' };
const spotOf = (name) => PARTS[name] || name, partAt = (spot) => Object.keys(PARTS).find((key) => PARTS[key] === spot) || (isSection(spot) ? spot : '');  // the game's own sections have their id there
const wide = matchMedia('(min-width: 900px)');  // style.css has the same number
let part = '', partShown = '', partPushed = false;  // the one you picked, the one you see, and whether the browser's back button leads out of it
localStorage.removeItem('parts');  // where they were kept before 1.25.10
// Next to each other, the list and what you picked each scroll by themselves, and the page stays where it is. A low window has no room for that.
const apart = matchMedia('(min-width: 900px) and (min-height: 540px)');  // the same in style.css
const roller = () => (view === 'config' && apart.matches ? $('configMain') : document.scrollingElement);  // what the page's own scrolling moves
// The version and the patch notes are at the end of the page. When the page itself doesn't scroll, that's the end of the list.
function placeFoot() {
  const foot = $('notesOpen').parentNode, end = view === 'config' && apart.matches && !$('server').hidden ? $('configHome') : $('panel');
  if (foot.parentNode !== end) end.append(foot);
}
apart.addEventListener('change', placeFoot);
// Scroll bars that stay out of the way: a thin line on top of what scrolls, there while you scroll it and gone right after. It waits
// while the mouse is on it, to drag it. Fingers have the phone's own, and a browser that can't put it on top keeps its own bars.
const mouse = matchMedia('(hover: hover) and (pointer: fine)');
if ('popover' in document.documentElement) {
  const page = document.scrollingElement, sizes = (box, across) => (across ? { at: box.scrollLeft, all: box.scrollWidth, see: box.clientWidth } : { at: box.scrollTop, all: box.scrollHeight, see: box.clientHeight });
  const rolls = (box, across) => { const { all, see } = sizes(box, across), how = getComputedStyle(box)[across ? 'overflowX' : 'overflowY']; return see > 40 && all > see + 1 && (how === 'auto' || how === 'scroll' || (box === page && how !== 'hidden')); };
  const area = (box) => (box === page ? new DOMRect(0, 0, page.clientWidth, innerHeight) : box.getBoundingClientRect());
  let moved = { at: 0, on: null };  // what you did last that can scroll. text that comes in scrolls the console too, and that shows nothing
  const heard = (event) => { if (event.type !== 'keydown' || /^(Arrow|Page|Home|End| )/.test(event.key)) moved = { at: performance.now(), on: event.target }; };
  for (const type of ['wheel', 'pointerdown', 'keydown']) window.addEventListener(type, heard, { capture: true, passive: true });
  const bars = [false, true].map((across) => {
    const bar = make('div', across ? 'bar across' : 'bar');
    let box = null, timer = 0, held = null, room = 0;
    bar.popover = 'manual';
    bar.setAttribute('aria-hidden', 'true');
    const gone = () => { if (held || !box) return; if (bar.matches(':hover')) return later(300); bar.classList.remove('on'); clearTimeout(timer); timer = setTimeout(() => { bar.remove(); box = null; }, 260); };
    const later = (wait) => { clearTimeout(timer); timer = setTimeout(gone, wait); };
    const place = () => {
      const { at, all, see } = sizes(box, across), edge = area(box), inset = box === page ? 3 : Math.min(12, see / 10), long = (across ? edge.width : edge.height) - 2 * inset, size = Math.max(32, long * see / all);
      room = long - size;
      const from = inset + room * Math.max(0, Math.min(1, at / (all - see)));
      const spot = across ? [edge.left + from, edge.bottom - 14] : [edge.right - 14, edge.top + from], shape = [across ? size : 14, across ? 14 : size].join();
      if (bar.shape !== shape) { bar.shape = shape; Object.assign(bar.style, { width: (across ? size : 14) + 'px', height: (across ? 14 : size) + 'px' }); }
      bar.style.translate = spot[0] + 'px ' + spot[1] + 'px';  // moving it asks for no new layout
    };
    const show = (one, wait) => {
      const home = one.closest('dialog') || document.body;  // under an open window nothing can be pressed
      if (box !== one || bar.parentNode !== home) { bar.classList.remove('on'); home.append(bar); bar.showPopover(); }
      box = one;
      place();
      void bar.offsetWidth;  // so it also fades in the first time
      bar.classList.add('on');
      later(wait);
    };
    bar.onpointerdown = (event) => {
      if (event.button || !box) return;
      event.preventDefault();
      held = { from: across ? event.clientX : event.clientY, at: sizes(box, across).at };
      bar.setPointerCapture(event.pointerId);
      bar.classList.add('held');
      clearTimeout(timer);
    };
    bar.onpointermove = (event) => {
      if (!held) return;
      const { all, see } = sizes(box, across), to = held.at + ((across ? event.clientX : event.clientY) - held.from) / Math.max(1, room) * (all - see);
      if (across) box.scrollLeft = to; else box.scrollTop = to;
      place();
    };
    bar.onpointerup = bar.onpointercancel = () => { held = null; bar.classList.remove('held'); later(500); };
    bar.addEventListener('wheel', (event) => { if (box) box.scrollBy(across ? { left: event.deltaX || event.deltaY } : { top: event.deltaY }); }, { passive: true });
    let was = new WeakMap();
    return { scrolled(one) {
      const { at } = sizes(one, across), before = was.get(one) ?? 0;
      was.set(one, at);
      if (at === before || !rolls(one, across)) return;
      if (box === one && bar.classList.contains('on')) { place(); if (!held) later(500); return; }
      if (!held && performance.now() - moved.at < 400 && (one === page || one.contains(moved.on))) show(one, 500);
    }, near(one) { if (!held && (box !== one || !bar.classList.contains('on')) && rolls(one, across)) show(one, 700); }, away: gone };
  });
  document.addEventListener('scroll', (event) => { if (mouse.matches) for (const one of bars) one.scrolled(event.target === document ? page : event.target); }, { capture: true, passive: true });
  // Without a wheel: a mouse that rests at the edge for a moment gets it too. One that only passes by never does.
  let rest = 0, spot = null;
  const passes = () => { clearTimeout(rest); spot = null; };
  document.addEventListener('pointermove', (event) => {
    const { clientX: x, clientY: y, target } = event;
    if (spot && Math.abs(x - spot.x) < 4 && Math.abs(y - spot.y) < 4) return;
    passes();
    if (event.buttons || event.pointerType !== 'mouse' || !mouse.matches) return;
    spot = { x, y };
    rest = setTimeout(() => {
      for (let box = target; box && box.nodeType === 1; box = box === page ? null : box.parentElement) {
        if (box.scrollHeight <= box.clientHeight + 1 && box.scrollWidth <= box.clientWidth + 1) continue;
        const edge = area(box);
        if (edge.right - x < 12 && edge.right >= x) bars[0].near(box);
        if (edge.bottom - y < 8 && edge.bottom >= y && box !== page) bars[1].near(box);
      }
    }, 800);
  }, { passive: true });
  for (const type of ['wheel', 'pointerdown', 'keydown']) document.addEventListener(type, passes, { capture: true, passive: true });
  document.documentElement.addEventListener('pointerleave', passes);
  window.addEventListener('resize', () => { for (const one of bars) one.away(); });
  const own = () => document.documentElement.classList.toggle('bars', mouse.matches);
  mouse.addEventListener('change', own);
  own();
}
// A wheel scrolls the page past boxes that scroll themselves: the lists, the console, the chat and the history. One that ends up under the
// mouse meanwhile would take over halfway. So they let the page go on until the wheel has rested for a moment, or the mouse goes to one.
// Fingers have nothing of this: a phone keeps a swipe with what it started on by itself, and on a real iPhone a box that
// was held back even for a moment often didn't scroll at all.
const REST = 700;
let passed = 0, mouseAt = null, wheeled = -Infinity;
const passing = () => document.documentElement.classList.contains('passing');
const pageStill = () => { clearTimeout(passed); mouseAt = null; document.documentElement.classList.remove('passing'); };
const goesOn = () => { clearTimeout(passed); passed = setTimeout(pageStill, REST); };
document.addEventListener('scroll', ({ target }) => {
  if (performance.now() - wheeled > REST || (target !== document && !target.matches?.('.sheet'))) return;
  document.documentElement.classList.add('passing');
  goesOn();
}, { capture: true, passive: true });
document.addEventListener('wheel', () => { wheeled = performance.now(); if (passing()) goesOn(); }, { capture: true, passive: true });  // also at the end of the page, where nothing moves any more
document.addEventListener('touchstart', pageStill, { capture: true, passive: true });  // a screen you can touch, on a computer with a mouse
document.addEventListener('pointermove', ({ pointerType, clientX: x, clientY: y }) => {
  if (pointerType !== 'mouse' || !passing()) return;
  mouseAt ||= { x, y };
  if (Math.hypot(x - mouseAt.x, y - mouseAt.y) > 12) pageStill();
}, { passive: true });
// Next to the columns there's nothing to scroll, so the wheel moves what you're working in.
window.addEventListener('wheel', (event) => {
  if (roller() === document.scrollingElement || event.ctrlKey || event.target.closest('#configHome,#configMain,dialog,.menu,.lay,#problem,textarea,select') || document.scrollingElement.scrollHeight > innerHeight + 1) return;
  $('configMain').scrollBy({ top: event.deltaY * (event.deltaMode === 1 ? 30 : event.deltaMode === 2 ? $('configMain').clientHeight : 1) });
}, { passive: true });
// What's in view: a search goes over what was open, and what was open is back when the search is empty.
function placeParts() {
  const over = seeking() && wide.matches, section = isSection(partShown);
  $('configHome').hidden = Boolean(partShown) && !wide.matches;
  const glanceIn = $(wide.matches ? 'configMain' : 'configPage');  // on a phone it's above the list
  if ($('glanceBox').parentNode !== glanceIn) glanceIn.prepend($('glanceBox'));
  $('setSearch').hidden = !over;
  $('setRest').hidden = over || !section;
  $('setBody').hidden = $('setIntro').hidden = partShown === 'text';
  $('setText').hidden = partShown !== 'text';
  for (const key of Object.keys(PARTS)) $(key + 'Rest').hidden = over || key !== partShown;
  for (const button of document.querySelectorAll('#configHome .folder')) button.setAttribute('aria-current', String(!over && (button.dataset.part || button.id.replace(/More$/, '')) === (partShown === 'text' ? fromPart : partShown)));
  $('rawLine').hidden = over || !section;
  drawTextLine();
}
let fromPart = 'basics';  // where you were before the text
function showPart(name) {
  const mine = (key) => (isSection(key) ? owner() : key in PARTS && (owner() || !$(key + 'Rest').classList.contains('owner-only')) && !(['backups', 'memory', 'pair'].includes(key) && $(key + 'Box').hidden));
  if (name && !mine(name)) name = '';
  const was = partShown;
  part = name;
  partShown = name || (wide.matches && view === 'config' && ['basics', ...Object.keys(PARTS)].find(mine)) || '';
  if (!name) partPushed = false;
  if (partShown === 'text' && was !== 'text') fromPart = isSection(was) ? was : 'basics';
  if (was !== partShown && sought) seek('');
  placeParts();
  if (games() && owner()) drawState();
  if (was === partShown) return;
  closeMenu();
  toTop('config');
  if (wide.matches && !$('glanceRest').hidden) openGlance(false);  // or it's in front of what you picked
  if (apart.matches && view === 'config') document.querySelector('#configHome .folder[aria-current=true]')?.scrollIntoView({ block: 'nearest' });
  if (partShown === 'text') { $('presetBox').hidden = true; setText('setTitle', sectionList().find(({ id }) => id === fromPart).name + ' as text'); openText(textFor(fromPart), true); } else if (isSection(partShown)) drawSection(partShown);
  const back = $(was + 'More') || $('setList').querySelector('[data-part="' + was + '"]') || $('editRaw');
  if (!wide.matches) (partShown ? $(isSection(partShown) ? 'setTitle' : partShown + 'Title') : back).focus({ preventScroll: true });  // next to each other, you stay in the list
  if (partShown === 'pair' && owner()) loadPair();
  if (partShown === 'sign' && owner()) loadPasskeys();
  if (partShown === 'memory') {
    if (!space) { $('memoryRoom').hidden = false; $('memoryRoom').replaceChildren(loading('adding up the memory of this pc…')); }  // later it's what it was, until the answer is in
    drawMemory(last.memory);
    lookSpace();
  }
}
wide.addEventListener('change', () => { if (view === 'config') { showPart(part); drawSearch(); } });
function leavePart() {
  const pushed = partPushed;
  showPart('');
  if (pushed) history.back(); else address('config', 'replace');
}
function openPart(name) {
  if (sought) seek('');
  if (wide.matches) address('config', 'replace', name); else partPushed = address('config', 'push', name);  // the list is still there, so there's nothing to go back to
  showPart(name);
}
for (const name of Object.keys(PARTS)) $(name + 'More').onclick = () => openPart(name);
for (const button of document.querySelectorAll('#configPage .back')) button.onclick = leavePart;
folded.push(() => { if (sought) seek(''); if (partShown) showPart(''); });

// A way back down when you've scrolled up to read something older.
for (const name of ['log', 'chat', 'logs']) {
  const box = $(name), jump = $(name + 'Jump'), show = () => { jump.disabled = box.scrollHeight - box.scrollTop - box.clientHeight < 60; };
  box.addEventListener('scroll', show, { passive: true });
  new MutationObserver(show).observe(box, { childList: true });
  jump.onclick = () => { box.focus({ preventScroll: true }); box.scrollTo({ top: box.scrollHeight, behavior: calm.matches ? 'auto' : 'smooth' }); };
}

// ---------- the last 24 hours ----------

const DAY = 86400;
let historyAt = 0;
async function loadHistory() {
  const id = current;
  historyAt = Date.now();
  try {
    const { points, every } = await api('/api/' + id + '/history');
    if (id !== current) return;
    if ($('activity').querySelector('.level:not([hidden])') || $('activity').classList.contains('turning')) return void (historyAt = Date.now() - 290000);  // someone is pointing at one. again in a moment
    drawHistory(points, every);
  } catch (error) { if (error.status === 401) showLogin(); }  // the numbers are still there
}

// A new server has no last day yet. Under two hours pressing only says when there's something to see, and after that the graphs show all of it,
// however long that is, until it's a day. That way they're always full, and never a dot in an empty box.
let covers = DAY;
function drawHistory(points, every) {
  const end = points.length ? points.at(-1)[0] : 0, from = (test) => (points.find(test) || [Infinity])[0], limit = last.memory.limit;
  covers = end - from(() => true);
  const on = end - from((p) => p[1] !== null);
  if (on < covers / 2) covers = on;  // it was off for most of it, like when the panel was there long before the game
  if (covers > DAY - 1800) covers = DAY;
  // A number the panel only just started to keep, like performance since 2.4.1, waits until it covers the same time as the others.
  const all = (i) => (covers >= 7200 && end - from((p) => p.length > i) >= covers * .9 ? points.filter((p) => p[0] >= end - covers).map((p) => [p[0], p[i] ?? null]) : []);
  hourly($('playersGraph'), all(2), last.players ? last.players.max : seats[last.id] || 20, every);
  // The game's own part, which the panel keeps since 2.4.4. Before that, and when Java doesn't say, it's what all of it takes.
  graph($('memoryGraph'), all(points.some((p) => p[4] != null) ? 4 : 1), every, (most) => Math.max(Math.ceil(most / 2 ** 30) * 2 ** 30, limit || 0), (n) => gb(n) + ' gb');
  graph($('paceGraph'), all(3), every, () => 1, share, true);
  setText('dayPast', (covers >= 7200 ? Math.round(covers / 3600) : 24) + ' hours');
  feelable([$('dayPast')]);
  $('dayRow').classList.remove('early');
  drawDay();
}
// Until then: how long it takes. A new point can take a few minutes to get here, so it's never too early.
function notYet() {
  const left = Math.ceil((7200 - Math.max(0, covers)) / 600 + .5) * 10;
  return last.status === 'offline' ? 'server has to be online for at least 2 hours' : 'still collecting, ' + (left > 100 ? '2 hours' : left > 50 ? 'an hour' : Math.max(10, left) + ' minutes') + ' to go';
}

// Players, memory and performance are a part of a fixed limit, so each is a strip like the disk's: how it is now. One press switches them to
// how the last day went, in the same place. What has nothing to show there stays exactly as it is, and so does the disk.
const lately = { players: '', memory: '', pace: '' };  // what's drawn
let dayOf = '';
const strips = {};  // for each of them, the strip that's on the page, and what it's of
function drawNow(what, used, limit, note = '', instead = '', near = false) {  // "near" its limit: the end of it is orange, and "instead" says what to do
  const full = used && limit ? Math.min(1, used / limit) : 0, key = [last.id, limit, what === 'players' ? used : Math.round(full * 200), note, instead, near].join();
  $(what + 'Cell').classList.toggle('near', near);
  if (key === lately[what] || $('activity').classList.contains('turning')) return;  // while it turns nothing is replaced, or it would jump. the next look does it
  lately[what] = key;
  const bar = $(what + 'Bar'), of = last.id + ' ' + limit, old = strips[what], same = limit && old && old.of === of && old.row.parentNode === bar, row = same ? old.row : limit ? fitted(marksOf(what, used || 0, limit, near)) : null;
  // The same strip stays, so its marks can move to the new value.
  for (const one of [...bar.children]) if (one !== row) one.remove();
  if (!row) bar.replaceChildren(); else if (!same) bar.append(row);
  strips[what] = row && { row, of };
  if (same) shifts.get(row)(used || 0, near);
  const words = note ? make('small', near ? 'low' : '', note) : null;
  if (words) { if (row) row.before(words); else bar.append(words); }
  if (instead) bar.append(make('p', 'long', instead));
}
// The names of who's on are folded away under how many there are. It stays how you left it on this device.
let someHere = false;
function drawFold() {
  const some = someHere, open = localStorage.getItem('whoOpen') === 'yes';
  $('whoMore').disabled = !some;
  $('whoMore').setAttribute('aria-expanded', String(some && open));
  $('activity').classList.toggle('who-open', some && open);
}
$('whoMore').onclick = () => { if (localStorage.getItem('whoOpen') === 'yes') localStorage.removeItem('whoOpen'); else localStorage.setItem('whoOpen', 'yes'); drawFold(); };
// The pictures are as wide as their card. Every bar and gap is a whole number of the screen's own pixels, or some would look
// wider than others. The 24 bars of the last day are the pickiest, so they decide: the widest size up to "room" (in those pixels) where they fit.
function evenBars(room, by = 1) {
  for (let wide = Math.floor(room / by) * by; wide > 60; wide -= by) for (let each = Math.floor(wide / 23); each > 2; each--) {
    const bar = wide - 23 * each;
    if (bar > each * .55) break;
    if (bar >= each * .33) return { wide, each, bar };
  }
  return null;
}
// What each strip draws once it's known how wide it is. A strip gets shorter at the left (--short), and its cell remembers by how much.
// That changes the size it's watched for, so it looks away until the next frame, or the browser calls it a loop.
const marks = new WeakMap(), shifts = new WeakMap(), MOVE = 450, fits = new ResizeObserver((all) => {
  const again = new Set();
  for (const { target } of all) if (!target.isConnected) fits.unobserve(target); else if (sizeUp(target)) for (const row of target.closest('.trend').querySelectorAll('.strip,.plot')) { fits.unobserve(row); again.add(row); }
  if (again.size) requestAnimationFrame(() => { for (const row of again) if (row.isConnected) fits.observe(row); });
});
function sizeUp(row) {
  const cell = row.closest('.trend'), dot = 1 / (window.devicePixelRatio || 1), area = row.getBoundingClientRect();
  if (!cell || !area.width) return false;
  const all = area.width + (parseFloat(getComputedStyle(row).marginLeft) || 0), room = Math.round(all / dot), by = Number.isInteger(1 / dot) ? 1 / dot : 1, wide = (room) => evenBars(room, by)?.wide || Math.floor(room / by) * by;
  const now = Math.floor(room / by) * by, then = wide(room - Math.round(33 / dot));  // 33 is for the numbers at the left
  const right = cell.getBoundingClientRect().right;  // and it starts and ends on a whole pixel, in every column. a whole one of the page's (by) where that can be, because some browsers round to those
  let moved = false;
  for (const [name, value] of [['--short', all - now * dot], ['--short-day', all - then * dot], ['--nudge', Math.round(right / dot / by) * dot * by - right]]) {
    if (Math.abs(value - (parseFloat(cell.style.getPropertyValue(name)) || 0)) < .02) continue;
    cell.style.setProperty(name, value + 'px');
    moved = true;
  }
  marks.get(row)?.(row.matches('.plot') ? then : now, dot);
  return moved;
}
window.addEventListener('resize', () => { drawSplit(); for (const row of $('activity').querySelectorAll('.strip,.plot')) sizeUp(row); });
const fitted = (row) => { fits.observe(row); return row; };
// Marks in a row, so a value has a shape of its own: a block for each gb of memory, a pill for each place on the server, and the lines of a
// meter for how hard it works.
function marksOf(what, used, limit, near) {
  const row = make('div', 'strip marks'), NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg');
  row.setAttribute('aria-hidden', 'true');
  row.append(svg);
  const mark = (className, x, width, height, round) => {
    const one = document.createElementNS(NS, 'rect');
    for (const [name, value] of Object.entries({ class: className, x, y: (12 - height) / 2, width, height, rx: Math.min(round, width / 2) })) one.setAttribute(name, value);
    return one;
  };
  let shape = '', show = () => {};
  marks.set(row, (wide, dot) => {
    if (shape === wide + ' ' + dot) return;  // the same size, so what's moving goes on
    shape = wide + ' ' + dot;
    const full = wide * dot;
    svg.style.width = full + 'px';
    if (what === 'memory') {  // when there are more than 8, a block is for 2 gb, or 4 and so on. the last one that's in use is filled as far as it goes
      const size = Number(gb(limit)) || limit / 2 ** 30;
      let per = 1, gap = Math.round(3 / dot);
      while (size / per > 8) per *= 2;
      const all = size / per, count = Math.ceil(all);
      if (all === count) gap += [0, 1, -1, 2, 3, -2, 4].find((more) => gap + more > 0 && (wide + gap + more) % count === 0) || 0;
      const each = (full + gap * dot) / all, blocks = Array.from({ length: count }, (_, i) => {
        const whole = Math.min(1, all - i), long = Math.max(2, each * whole - gap * dot);
        return { whole, long, is: 0, fill: mark('', i * each, long, 9, 2.5), under: mark('free', i * each, long, 9, 2.5) };
      });
      for (const { fill } of blocks) { fill.setAttribute('width', 0); fill.style.width = '0px'; }
      svg.replaceChildren(...blocks.flatMap(({ under, fill }) => [under, fill]));
      show = (first) => {
        const filled = Math.min(1, used / limit) * all, turn = [];
        blocks.forEach((block, i) => {
          const part = Math.max(0, Math.min(1, (filled - i) / block.whole)), is = part ? Math.max(2, block.long * part) : 0;
          block.fill.setAttribute('class', !part ? '' : near && (i / all >= .74 || filled <= i + block.whole) ? 'one near' : 'one');
          if (is === block.is) return;
          if (is > block.is) turn.push([block, is]); else turn.unshift([block, is]);  // it fills from the left, and empties from the right
        });
        turn.forEach(([block, is], i) => {  // one after the other, together as long as one alone
          block.fill.style.transition = first || calm.matches ? '' : `width ${MOVE / turn.length}ms ${MOVE / turn.length * i}ms ${turn.length > 1 ? 'linear' : 'cubic-bezier(.3,.7,.2,1)'},fill .3s`;
          block.fill.setAttribute('width', block.is = is);
          block.fill.style.width = is + 'px';
        });
      };
      return show(true);
    }
    let many, long, step, tall, count;
    if (what === 'pace') {  // about 3 wide with 3 between them, and just so that the last one ends at the end
      let best = null;
      for (let each = Math.ceil(4.5 / dot); each <= 8 / dot; each++) for (let gap = 1; gap < each; gap++) {
        if ((wide + gap) % each) continue;
        const wrong = Math.abs(each * dot - 6) + Math.abs(gap / each - .5) * 8;
        if (!best || wrong < best.wrong) best = { wrong, each, gap };
      }
      const { each, gap } = best || { each: wide + 1, gap: 1 };
      many = (wide + gap) / each; long = (each - gap) * dot; step = each * dot; tall = 11;
      count = () => Math.round(used / limit * many);
    } else {  // a pill for each, or for every 2, 3 and so on if they don't all fit. all bright only means full, and all dark only means nobody
      const every = Math.ceil(limit / Math.max(1, Math.floor((full + 2) / 4.7)));
      many = Math.ceil(limit / every);
      const gap = Math.max(1.8, Math.min(4, full / many * .3));
      long = (full - gap * (many - 1)) / many; step = long + gap; tall = Math.min(6, Math.max(long, 3));
      count = () => Math.ceil(used / every);
    }
    const all = Array.from({ length: many }, (_, i) => mark('free', i * step, long, tall, tall / 2));
    svg.replaceChildren(...all);
    let was = 0;
    show = (first) => {
      const lit = used >= limit ? many : used ? Math.max(1, Math.min(many - 1, count())) : 0, after = MOVE * .6 / Math.max(1, Math.abs(lit - was));
      all.forEach((one, i) => {
        const turn = lit > was ? i - was : was - 1 - i;  // they light up from the left, and go out from the right
        one.style.transitionDelay = first || turn < 0 || turn >= Math.abs(lit - was) ? '' : Math.round(turn * after) + 'ms';
        one.setAttribute('class', i >= lit ? 'free' : near && i >= Math.min(many * NEAR, lit * .85) ? 'one near' : 'one');
      });
      was = lit;
    };
    show(true);
  });
  shifts.set(row, (value, close) => { used = value; near = close; show(false); });
  return row;
}
const dayBar = glassBar($('dayPick'), (button) => showDay(button === $('dayPast')));
let dayOpen = false;  // opening the app always starts with now, also when it only waited in the background
document.addEventListener('visibilitychange', () => { if (document.hidden && dayOpen) { dayOpen = false; drawDay(); } });
localStorage.removeItem('lastDay');  // where it was kept before 2.4.4
function drawDay() {
  const some = Object.keys(lately).filter((what) => !$(what + 'Graph').hidden), open = dayOpen;
  for (const what of Object.keys(lately)) $(what + 'Cell').classList.toggle('open', open && some.includes(what));
  $('dayRow').classList.toggle('soon', !some.length);
  if (some.length) $('dayRow').classList.remove('says');
  $('dayNow').setAttribute('aria-pressed', String(!(open && some.length)));
  $('dayPast').setAttribute('aria-pressed', String(Boolean(open && some.length)));
  dayBar.place();
  $('activity').classList.toggle('day', open && some.length > 0);
}
let dayTimer = 0;
function showDay(past) {
  if (past === dayOpen) return;
  if (past && $('dayRow').classList.contains('soon')) {  // nothing moves. it says why for a moment
    $('daySays').textContent = notYet();
    $('dayRow').classList.add('says');
    clearTimeout(dayTimer);
    dayTimer = setTimeout(() => { $('dayRow').classList.remove('says'); dayTimer = setTimeout(() => { $('daySays').textContent = ''; }, 300); }, 4000);
    return;
  }
  dayOpen = past;
  clearTimeout(dayTimer);
  $('activity').classList.toggle('turning', !calm.matches);
  dayTimer = setTimeout(() => $('activity').classList.remove('turning'), 400);
  drawDay();
}
const NEAR = .8;  // from here on it's orange, once it's a warning
// A game that uses nearly all of its memory for a moment is fine. "short" is when it stays that way: see Shortage in panel.py.
function drawMemoryBar(m) {
  const more = !owner() ? 'ask the owner to give it more.' : m.chosen < m.most ? 'give it more in the settings.' : 'this pc has no more to give, but fewer mods help.';
  drawNow('memory', m.used, m.limit, !m.used || !m.limit ? '' : m.own ? gb(Math.max(0, m.limit - m.used)) + ' gb free' : 'with what java takes',
    !m.used || !m.short ? '' : (m.short === 'full' ? 'too little for this game, so it may lag or stop. ' : 'the game needs nearly all of it. ') + more, Boolean(m.used && m.short));
}
const seats = {};  // while it's off, as many as there were
function drawPlayersBar(p) {
  if (p && p.max) seats[last.id] = p.max;
  const left = p ? p.max - p.online : 0;
  drawNow('players', p ? p.online : 0, p ? p.max : seats[last.id] || 20, !p || !p.max ? '' : left > 0 ? 'room for ' + left + (p.online ? ' more' : '') : 'full');
}

// A thin line at the left of a graph, from the highest number it goes to down to 0, with a brighter notch at the peak. All the graphs are
// 36 high. Numbers that would touch each move a little away from their notch.
function scaleOf(high, peak, say) {
  const box = make('div', 'scale'), at = 35 * (1 - Math.min(1, peak / high)), text = say(peak), top = say(high), some = parseFloat(text) > 0;
  const add = (words, top, className) => { const one = make('b', className, words); one.style.top = top + 'px'; box.append(one); };
  const up = Math.min(3, Math.max(0, 10 - at)), down = Math.min(3, Math.max(0, at - 26));
  box.setAttribute('aria-hidden', 'true');
  // The line has a small gap at the top notch and at the peak, like the pieces of a strip. At the bottom it joins the line under the graph. The
  // top notch makes way for a peak that's right there.
  const notch = some ? Math.max(0, Math.min(35, Math.round(at - .5))) : null, piece = (className, from, to) => {
    if (to - from < 1) return;
    const one = make('i', className);
    one.style.top = from + 'px';
    one.style.height = to - from + 'px';
    box.append(one);
  };
  if (notch === null || notch > 3) piece('', 0, 1);
  piece('', 35, 36);
  if (notch === null) piece('line', 3, 35);
  else { piece('peak', notch, notch + 1); if (notch > 6) piece('line', 3, notch - 2); if (notch < 32) piece('line', notch + 3, 35); }
  if (!some || text === top) add(top, 0, some ? 'peak' : '');
  else { add(top, -up, ''); add(text, Math.max(10 - up, Math.min(26 + down, at)), 'peak'); }
  add('0', 35.5 + (some && text !== top ? down : 0), '');
  return box;
}
// While you point at a graph or slide over it, a faint line at that height goes across to the scale.
function levelOf() {
  const line = make('div', 'level');
  line.hidden = true;
  return line;
}
// The top of the players' graph: a round, even number a bit above the peak, but not more than there's room for.
function roundUp(want, most, room) {
  let size = 1;
  while (size * 10 < want) size *= 10;
  const round = want <= 4 ? 4 : [1, 1.2, 1.6, 2, 3, 4, 5, 6, 8, 10].map((n) => n * size).find((n) => n >= want && n % 2 === 0);
  return Math.max(most, Math.min(round, room || round));
}

// "8 PM". Where that would be a bare number, the whole time.
const hour = (t) => { const short = new Date(t).toLocaleTimeString([], { hour: 'numeric' }); return /^\d+$/.test(short) ? clock(t) : short; };
// Whole people, so a bar for each hour: the most that were on at once. The last one is this hour, and the bright one is the peak. An hour without a bar has a low mark if
// nobody was on, and nothing at all if the server was off. On a newer server there are 24 bars too, each for a shorter time.
function hourly(box, points, room, every = 300) {
  const now = new Date();
  now.setMinutes(0, 0, 0);
  const long = covers === DAY ? 3600 : covers / 24, first = covers === DAY ? now.getTime() / 1000 - 23 * 3600 : (points.length ? points.at(-1)[0] : 0) - covers, hours = Array(24).fill(null);
  for (const [time, value] of points) {
    // Each point is about the few minutes before it. Short bars can fall between two of them.
    const at = Math.min(23, Math.floor((time - first) / long)), since = long < every * 3 ? Math.floor((time - every - first) / long + .01) : at;
    if (value !== null && time >= first) for (let i = Math.max(0, since); i <= at; i++) hours[i] = Math.max(hours[i] || 0, value);
  }
  box.hidden = hours.filter((one) => one !== null).length < 3;
  if (box.hidden) return box.replaceChildren();
  const most = Math.max(...hours), high = roundUp(most * 1.3, most, room), peak = most ? hours.lastIndexOf(most) : -1, usual = most ? '' : 'nobody';
  const plot = make('div', 'plot bars'), words = make('small', '', usual), NS = 'http://www.w3.org/2000/svg', svg = document.createElementNS(NS, 'svg');
  const bars = hours.map((value, i) => {
    const bar = document.createElementNS(NS, 'rect'), tall = value ? Math.max(4, value / high * 35) : 3;
    bar.setAttribute('class', i === peak ? 'some peak' : value ? 'some' : value === 0 ? 'none' : 'off');
    bar.setAttribute('height', tall);
    bar.setAttribute('y', 35 - tall);
    svg.append(bar);
    return bar;
  });
  svg.setAttribute('aria-hidden', 'true');
  const level = levelOf();
  let step = 1;
  marks.set(plot, (wide, dot) => {
    const { each, bar: long } = evenBars(wide) || { each: wide / 24, bar: wide / 60 };
    step = each * dot;
    svg.style.width = wide * dot + 'px';
    bars.forEach((bar, i) => { bar.setAttribute('x', i * step); bar.setAttribute('width', long * dot); bar.setAttribute('rx', Math.min(1.5, long * dot / 2)); });
  });
  let at = 23;
  const show = (i) => {
    at = Math.max(0, Math.min(23, i));
    bars.forEach((bar, one) => bar.classList.toggle('at', one === at));
    words.textContent = (hours[at] === null ? 'off' : hours[at] || 'nobody') + (at === 23 ? long === 3600 ? ' this hour' : ' now' : ' at ' + (long === 3600 ? hour : clock)((first + at * long) * 1000));
    level.hidden = hours[at] === null;
    level.style.top = Math.min(35, 35 - (hours[at] || 0) / high * 35) + 'px';
  };
  const told = most ? 'peak ' + most + ', after ' + clock((first + peak * long) * 1000) : usual, rest = () => { at = 23; plot.setAttribute('aria-label', told); level.hidden = true; for (const bar of bars) bar.classList.remove('at'); words.textContent = usual; };
  plot.onpointerdown = plot.onpointermove = (event) => { const area = plot.getBoundingClientRect(); show(Math.floor((event.clientX - area.left) / step)); };
  plot.onpointerleave = plot.onpointercancel = plot.onblur = rest;
  plot.onkeydown = (event) => {
    const way = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (way) { event.preventDefault(); show(at + way); plot.setAttribute('aria-label', words.textContent); }
  };
  plot.tabIndex = 0;
  plot.setAttribute('role', 'img');
  plot.append(svg, scaleOf(high, most, String), level);
  rest();
  box.replaceChildren(plot, words);
  fitted(plot);
}

// Performance jumps up and down all the time, so its line is drawn softer. Each moment first counts as the most within half an hour of it (less on a new server), and
// then those are averaged over the same half hours. That way the line reaches the real peak, and it's never below what was measured.
function soften(piece) {
  const wide = Math.max(600, 1800 * covers / DAY), was = piece.map(([, value]) => value), near = (use) => {  // the ones near each moment, which are always next to each other
    let from = 0, to = 0;
    return piece.map(([time]) => {
      while (piece[from][0] < time - wide) from++;
      while (to < piece.length && piece[to][0] <= time + wide) to++;
      return use(from, to, time);
    });
  };
  const most = near((from, to) => Math.max(...was.slice(from, to))), soft = near((from, to, time) => {
    let sum = 0, all = 0;
    for (let i = from; i < to; i++) { const weight = 1.02 + Math.cos((piece[i][0] - time) / wide * Math.PI); sum += most[i] * weight; all += weight; }
    return sum / all;
  });
  soft.forEach((value, i) => { piece[i][1] = value; });
}
// The ink for a line whose end is near its limit: orange up there, and as always under it. It's there all the time, and .near in the styles uses it.
function nearInk(id, svg) {
  const NS = 'http://www.w3.org/2000/svg', ink = document.createElementNS(NS, 'linearGradient');
  for (const [name, value] of Object.entries({ id, gradientUnits: 'userSpaceOnUse', x1: 0, x2: 0, y1: 0, y2: 40 })) ink.setAttribute(name, value);
  for (const [name, at] of [['hot', 1 - NEAR - .02], ['cool', 1 - NEAR + .02]]) {
    const stop = document.createElementNS(NS, 'stop');
    stop.setAttribute('class', name);
    stop.setAttribute('offset', at);
    ink.append(stop);
  }
  svg.style.setProperty('--near', `url(#${id})`);
  return ink;
}
// A small line next to a number, with a dot at the peak. Pointing at it, or the arrow keys, says what it was at that moment.
function graph(box, points, every, top, say, calmer = false) {
  const known = points.filter(([, value]) => value !== null);
  box.hidden = known.length < 3;
  if (box.hidden) return box.replaceChildren();
  const end = points.at(-1)[0], begin = end - covers, values = known.map(([, value]) => value), high = top(Math.max(...values)) || 1;
  const x = (time) => (time - begin) / covers * 100, y = (value) => 40 - Math.min(1, value / high) * 40, NS = 'http://www.w3.org/2000/svg';
  // A new piece after each time the server was off, or the panel.
  const pieces = [];
  let before = null;
  for (const [time, value] of points) {
    if (value === null) { before = null; continue; }
    if (!before || time - before > every * 3) pieces.push([]);
    pieces.at(-1).push([time, value]);
    before = time;
  }
  if (calmer) for (const piece of pieces) soften(piece);
  const drawn = new Map(pieces.flat());
  for (const piece of pieces) for (const point of piece) { point[0] = x(point[0]); point[1] = y(point[1]); }
  const line = (piece) => piece.map(([a, b], i) => (i ? 'L' : 'M') + a.toFixed(2) + ' ' + b.toFixed(1)).join('');
  const svg = document.createElementNS(NS, 'svg');
  svg.setAttribute('viewBox', '0 0 100 40');
  svg.append(nearInk(box.id + 'Near', svg));
  svg.setAttribute('preserveAspectRatio', 'none');
  svg.setAttribute('aria-hidden', 'true');
  for (const piece of pieces) for (const [className, d] of [['area', line(piece) + 'V40H' + piece[0][0].toFixed(2) + 'Z'], ['line', line(piece)]]) {
    const path = document.createElementNS(NS, 'path');
    path.setAttribute('class', className);
    path.setAttribute('d', d);
    svg.append(path);
  }
  const plot = make('div', 'plot'), dot = make('i'), peak = values.lastIndexOf(Math.max(...values)), usual = '', words = make('small', '', usual);
  const level = levelOf();
  let at = peak;
  const place = (point) => { dot.style.left = x(point[0]) + '%'; dot.style.top = y(drawn.get(point[0])) / 40 * 100 + '%'; dot.style.setProperty('--high', 36 - y(drawn.get(point[0])) / 40 * 36 + 'px'); };
  const show = (i) => { at = Math.max(0, Math.min(known.length - 1, i)); place(known[at]); level.hidden = false; level.style.top = Math.min(35, y(drawn.get(known[at][0])) / 40 * 35) + 'px'; words.textContent = say(drawn.get(known[at][0])) + ' at ' + clock(known[at][0] * 1000); };
  const told = 'peak ' + say(values[peak]) + ' at ' + clock(known[peak][0] * 1000), rest = () => { at = peak; plot.setAttribute('aria-label', told); level.hidden = true; place(known[at]); words.textContent = usual; };
  const find = (event) => {
    const area = plot.getBoundingClientRect(), time = begin + (event.clientX - area.left) / area.width * covers;
    show(known.reduce((best, [when], i) => (Math.abs(when - time) < Math.abs(known[best][0] - time) ? i : best), 0));
  };
  plot.onpointerdown = plot.onpointermove = find;
  plot.onpointerleave = plot.onpointercancel = plot.onblur = rest;
  plot.onkeydown = (event) => {
    const step = { ArrowLeft: -1, ArrowRight: 1 }[event.key];
    if (step) { event.preventDefault(); show(at + step); plot.setAttribute('aria-label', words.textContent); }
  };
  plot.tabIndex = 0;
  plot.setAttribute('role', 'img');
  plot.append(svg, scaleOf(high, Math.max(...values), say), level, dot);
  rest();
  box.replaceChildren(plot, words);
  fitted(plot);
}

const share = (n) => Math.min(100, Math.round(n * 100)) + '%';
const PACE = { smooth: ['on', 'running smoothly'], busy: ['wait', 'working hard'], slow: ['bad', 'struggling'] };
function drawPace(data) {
  const pace = data.status === 'online' && data.pace, [color, text] = pace ? (small.matches && pace.word === 'smooth' ? ['on', 'smooth'] : PACE[pace.word]) : ['off', data.status !== 'online' ? 'not running' : 'pace' in data ? 'measuring' : 'unknown'];
  if ($('pace').textContent !== text) $('pace').replaceChildren(...(['wait', 'bad'].includes(color) ? [make('i', 'dot ' + color)] : []), text);
  const load = pace ? pace.load : null;
  const slow = pace && pace.word === 'slow', near = Boolean(pace && (slow || pace.close));
  drawNow('pace', load, text === 'unknown' ? 0 : 1, load === null ? '' : 'at ' + share(load) + ' of its limit', !near ? '' :
    (slow ? 'the game can\'t keep up, so it may lag. ' : 'any busier and it may lag. ') + (/^zomboid/.test(data.id) ? 'fewer zombies often help.' : 'a lower view distance often helps.'), near);
}

// ---------- the logs on the settings page ----------

// Like the chat: the newest at the bottom, and new ones come in by themselves. It stays put while you read older ones.
let logsShown = '', logsFor = '';  // what's drawn, and which server's logs were asked for
async function loadLogs(opening) {
  const id = current;
  try {
    const { events } = await api('/api/' + id + '/events');
    if (id === current) drawLogs(events.reverse(), opening);
  } catch (error) { if (opening) failed(error); }  // later ones just try again
}
setInterval(() => { if (!sliding && view === 'main' && last && last.installed && !asleep() && $('login').hidden) loadLogs(false); }, 15000);

let logged = [];
function drawLogs(events, opening) {
  const box = $('logs'), atEnd = opening || !box.clientHeight || box.scrollHeight - box.scrollTop - box.clientHeight < 40 && !fingerIn(box), now = current + JSON.stringify(events);
  if (now === logsShown) { if (opening) box.scrollTop = box.scrollHeight; return; }
  logsShown = now;
  logged = events;
  showLogs(atEnd);
}
// All of them are here already, so searching and filtering them needs no question to the panel.
function showLogs(atEnd) {
  const box = $('logs'), bad = $('logsBad').getAttribute('aria-pressed') === 'true', low = $('logsForm').hidden ? '' : $('logsText').value.trim().replace(/\s+/g, ' ').toLowerCase(), words = low.length > 1 ? low : '';
  const events = logged.filter((event) => (!bad || event.bad) && event.text.toLowerCase().includes(words)), n = events.length;
  let date = '';
  const rows = events.flatMap((event) => {
    const row = make('p', event.bad ? 'entry bad' : 'entry'), name = day(event.time), head = name === date ? [] : [make('h3', '', name)], text = make('span');
    date = name;
    text.append(...marked(event.text, words));
    row.append(make('time', '', clock(event.time)), text);
    return [...head, row];
  });
  const at = box.scrollTop;
  $('logsNote').hidden = !words;
  setText('logsNote', !words ? '' : n ? n + (n === 1 ? ' line' : ' lines') + ' found.' : 'nothing found in the last 90 days.');
  box.replaceChildren(...(rows.length ? rows : words ? [] : [make('p', '', bad ? 'nothing went wrong lately.' : 'nothing yet.')]));
  if (atEnd) box.scrollTop = box.scrollHeight; else if (box.scrollTop !== at) box.scrollTop = at;
}
// The same three buttons as the console has, on a computer once it's big. One at a time: searching looks through all of them.
function onlyBadLogs(on) {
  $('logsBad').setAttribute('aria-pressed', String(on));
  $('logsOnly').hidden = !on;
  if (on) searchLogs(false);
  showLogs(true);
}
function searchLogs(on) {
  if (on !== $('logsForm').hidden) return;
  $('logsSearch').classList.add('moves');
  $('logsForm').hidden = !on;
  $('logsSearch').setAttribute('aria-pressed', String(on));
  $('logsText').value = '';
  if (on) { onlyBadLogs(false); $('logsText').focus(); } else showLogs(true);
}
$('logsBad').onclick = () => onlyBadLogs($('logsBad').getAttribute('aria-pressed') !== 'true');
$('logsAll').onclick = () => { onlyBadLogs(false); $('logsBad').focus(); };
$('logsSearch').onclick = () => searchLogs($('logsForm').hidden);
$('logsDone').onclick = () => { searchLogs(false); $('logsSearch').focus(); };
$('logsText').oninput = () => showLogs(true);
$('logsText').onkeydown = (event) => { if (event.key === 'Escape') { event.stopPropagation(); event.preventDefault(); $('logsDone').click(); } };
$('logsForm').onsubmit = (event) => event.preventDefault();

// ---------- the players page ----------

// Who's online, on the overview. Someone who joins fades in and someone who leaves fades out, but not when you've only just opened the page.
let hereFor = '';
let upBefore = {};  // whether the server was up at the last look
function drawHere(id, here) {
  const box = $('names'), first = hereFor !== id, old = new Map(first ? [] : [...box.children].filter((one) => !one.dataset.gone).map((one) => [one.dataset.name, one]));
  hereFor = id;
  // So a full house doesn't push the console away: the rest are one press further, on the players page.
  const most = matchMedia('(max-width: 640px)').matches ? 5 : 12, shown = here.names.length > most ? here.names.slice(0, most - 1) : here.names;
  const rows = shown.map((name) => {
    if (old.has(name) && old.get(name).dataset.id === (here.ids[name] || '')) return old.get(name);
    const one = make('button', 'plain who');
    one.type = 'button';
    one.setAttribute('aria-haspopup', 'menu');
    one.setAttribute('aria-label', 'Options for ' + name);
    one.onclick = () => meet(one, name);
    one.dataset.name = name;
    one.dataset.id = here.ids[name] || '';
    one.append(face(name, here.ids[name]), make('span', '', name));
    if (!first && !old.has(name)) moves(one, [{ opacity: 0, scale: .9 }, { opacity: 1, scale: 1 }], 260);
    return one;
  });
  const left = [...old].filter(([name]) => name && !shown.includes(name)).map(([, one]) => one);
  if (shown.length < here.names.length) {
    const rest = make('button', 'plain who', 'and ' + (here.names.length - shown.length) + ' more');
    rest.type = 'button';
    rest.dataset.name = '';
    rest.onclick = () => openPage('players');
    rows.push(rest);
  }
  box.replaceChildren(...rows, ...left);
  someHere = Boolean(rows.length);
  drawFold();
  for (const one of left) { one.dataset.gone = 'yes'; moves(one, [{ opacity: 1, scale: 1 }, { opacity: 0, scale: .9 }], 200, () => one.remove()); }
}

// The front of the head is 8 by 8 pixels of the skin, and the hat layer goes over it. Zomboid's comes as a whole picture. Until it's here,
// or without one, it's a letter.
const faces = new Map();
function face(name, id) {
  const tile = make('span', 'face', name.slice(0, 1));
  tile.setAttribute('aria-hidden', 'true');
  if (!/^[0-9a-f]{32}$/.test(id || '')) return tile;
  const whole = Boolean(last && !last.files);
  if (!faces.has(id)) faces.set(id, new Promise((good, bad) => {
    const picture = new Image();
    picture.onload = () => good(picture);
    picture.onerror = () => { setTimeout(() => faces.delete(id), 60000); bad(new Error('no skin')); };
    picture.src = '/api/' + current + '/skin?player=' + id;
  }));
  faces.get(id).then((picture) => {
    if (whole) { const drawn = make('img', 'whole'); drawn.alt = ''; drawn.src = picture.src; return tile.replaceChildren(drawn); }
    const canvas = make('canvas'), unit = picture.width / 8;
    canvas.width = canvas.height = unit;
    const pen = canvas.getContext('2d');
    pen.drawImage(picture, unit, unit, unit, unit, 0, 0, unit, unit);
    if (picture.height === picture.width) pen.drawImage(picture, unit * 5, unit, unit, unit, 0, 0, unit, unit);  // very old skins have a solid block there
    tile.replaceChildren(canvas);
  }).catch(() => {});
  return tile;
}

// Zomboid's faces need the game's own pictures, and those only come with the game. So the owner picks its folder, and just the ones
// that are needed go to their server.
const folders = 'webkitdirectory' in $('lookFiles') && !matchMedia('(pointer:coarse)').matches;
$('lookHow').hidden = $('lookPick').hidden = !folders;
$('lookElse').hidden = folders;
$('lookButton').onclick = () => { $('lookFiles').value = ''; $('lookFiles').click(); };
// Its name in the game's own lists: from the textures folder on, in small letters. The body's are known by just their name.
function pictureNames(file, wanted) {
  const path = ('/' + (file.webkitRelativePath || file.name)).replace(/\.png$/i, ''), from = path.toLowerCase().indexOf('/textures/');
  const long = path.slice(from < 0 ? 1 : from + 10).toLowerCase(), short = path.split('/').pop();
  // Another folder can have a picture with the same name, so only these two places count.
  return [wanted.has(long) && long, wanted.has(short) && [short, 'body/' + short].includes(long.replace(/[^/]+$/, short)) && short].filter(Boolean);
}
$('lookFiles').onchange = () => {
  const id = current, chosen = [...$('lookFiles').files], send = (request) => api('/api/' + id + '/options', request);
  showProblem('');
  return spin($('lookButton'), async () => {
    try {
      const { pictures, needed } = await send({ op: 'wanted' }), wanted = new Set(pictures), found = new Map();
      for (const file of chosen) {
        if (/\.png$/i.test(file.name) && file.size < 1.5e6) for (const name of pictureNames(file, wanted)) found.set(name, file);
      }
      const without = needed.filter((name) => !found.has(name));
      if (without.length) return showProblem(found.size ? 'that folder has some of the pictures, but not ' + without.slice(0, 3).join(', ') + (without.length > 3 ? ' and ' + (without.length - 3) + ' more' : '') + '. pick the whole textures folder.' : 'the game\'s pictures aren\'t in that folder. pick media, then textures, in the folder of project zomboid.');
      let pack = {}, size = 0, done = 0;
      for (const [name, file] of found) {
        const bytes = new Uint8Array(await file.arrayBuffer());
        let data = '';
        for (let at = 0; at < bytes.length; at += 8192) data += String.fromCharCode(...bytes.subarray(at, at + 8192));
        data = btoa(data);
        if (size && size + data.length > 2e6) { await send({ op: 'pictures', pictures: pack }); pack = {}; size = 0; }
        pack[name] = data;
        size += data.length + name.length + 10;
        if (++done % 25 === 0) $('lookButton').textContent = 'adding ' + done + ' of ' + found.size;
      }
      await send({ op: 'pictures', pictures: pack, last: true });
      faces.clear();
      personAsked = '';
      toast('pictures added');
      if (id === current) await loadPeople();
    } catch (error) { failed(error); } finally { $('lookButton').textContent = 'choose the folder'; }
  });
};
// They change clothes now and then. The game writes that down every few minutes, so that's how often their pictures are looked at again.
setInterval(() => {
  if (asleep() || !last || last.files) return;
  faces.clear();
  for (const picture of document.querySelectorAll('img.whole')) {
    const next = new Image(), was = picture.src;
    next.onload = () => { if (picture.src === was) picture.src = next.src; };
    next.src = was.replace(/&t=\d+$/, '') + '&t=' + Date.now();
  }
}, 120000);

async function loadPeople() {
  const id = current;
  try {
    const data = await files({ op: 'players' });
    if (id === current && last) drawPeople(data);  // not after switching servers or signing out
  } catch (error) { if (id === current) { failed(error); stuck($('playersHome'), () => showView('players')); } }
}

// Minecraft answers in words, also when it didn't do it.
function tellServer(request, button) {
  showProblem('');
  return spin(button, async () => {
    try {
      const { reply } = await api('/api/' + current + '/player', request);
      if (/\bnot\b|already|nothing changed|no player|n't\b|^invalid/i.test(reply.replace(request.name || '', ''))) showProblem(reply.toLowerCase());
      else { toast(/created without password/i.test(reply) ? 'added ' + request.name + ' to the whitelist' : reply || 'done'); $('allowName').value = ''; }
      await loadPeople();
    } catch (error) { failed(error); }
  });
}

// What can be done with a player, for the dots on the players page, and for their name on the overview.
let peopleOf = '';  // which server's players are on the page
let roster = null;  // the last list of players, and which server it's of
const chief = (p) => p.op && (last.files ? 'operator' : { gm: 'game master' }[p.role] || p.role || 'admin');  // what each game calls it
const personOf = (name) => (roster && roster.id === current && roster.players.find((p) => p.name.toLowerCase() === name.toLowerCase())) || { name, id: (last.players && last.players.ids[name]) || (Object.hasOwn(ids, name) && ids[name]) || '' };
const askUnban = (p, go) => ask('unban ' + p.name + '? they can join again right away.', 'unban player', go);
function choicesFor(p, whitelist, more) {
  const go = (what) => tellServer({ do: what, name: p.name }, more), all = document.body.dataset.console !== 'no', here = Boolean(last.players && last.players.names.includes(p.name));
  if (document.body.dataset.role === 'viewer' || last.status !== 'online') return [];
  return [
    p.banned && link('unban', 'Unban ' + p.name, () => askUnban(p, () => go('unban'))),
    !p.banned && all && (p.op ? (last.files ? link('deop', 'Deop ' + p.name, () => ask('deop ' + p.name + '? they can\'t use the operator commands any more, and you can op them again.', 'deop player', () => go('deop'))) :
      link('make normal player', 'Make ' + p.name + ' a normal player', () => ask('make ' + p.name + ' a normal player? they can\'t use the admin commands any more, and you can make them an admin again.', 'make normal player', () => go('deop')))) :
      (last.files ? link('op', 'Op ' + p.name, () => ask('op ' + p.name + '? operators can use every command in the game.', 'op player', () => go('op'))) :
        link('make admin', 'Make ' + p.name + ' an admin', () => ask('make ' + p.name + ' an admin? admins can use every command in the game.', 'make admin', () => go('op'))))),
    !p.banned && !p.listed && link('add to the whitelist', 'Add ' + p.name + ' to the whitelist', () => go('allow')),
    here && link('kick', 'Kick ' + p.name, () => ask('kick ' + p.name + '? they can join again right away.', 'kick player', () => go('kick'))),
    !p.banned && link('ban', 'Ban ' + p.name, () => ask('ban ' + p.name + '? they can\'t join until you unban them.' + (here ? ' they\'re disconnected right away.' : ''), 'ban player', () => go('ban'), true), ' danger'),
    !p.banned && all && !here && p.id && link('remove', 'Remove ' + p.name + ' from this list', () => ask('remove ' + p.name + ' from the list?' + (p.op || p.listed ? ' they\'re ' + [p.op && (last.files ? 'deopped' : 'made a normal player'), p.listed && 'taken off the whitelist'].filter(Boolean).join(' and ') + ' too.' : '') + ' their things in the world are kept' + (whitelist && p.listed ? ', but they can\'t join again until you whitelist them.' : ', and if they join again they\'re back on the list.'), 'remove player', () => tellServer({ do: 'forget', name: p.name, id: p.id }, more), true), ' danger'),
  ].filter(Boolean);
}
// Someone's name was pressed on the overview.
async function meet(one, name) {
  if (menu && menu.from === one) return closeMenu(true);
  if (one.classList.contains('busy')) return;
  if (hasPlayers(last)) try { wheel(one, true); const id = current, data = await files({ op: 'players' }); if (id !== current || !one.isConnected) return; roster = { ...data, id }; } catch (error) { return failed(error); } finally { wheel(one, false); }
  const choices = [personOf(name).id && link('player page', 'Open the page of ' + name, () => openPerson(name)), ...choicesFor(personOf(name), roster && roster.whitelist, one)].filter(Boolean);
  if (choices.length) openMenu(one, choices);
}

// ---------- one player ----------

let person = '', personPushed = false;  // whose page is open, and whether the browser's back button leads out of it
function openPerson(name) {
  personPushed = address('players', 'push', name);
  setText('personFrom', personPushed && view === 'main' ? 'overview' : 'players');  // where the back button leads
  if (view !== 'players') showView('players');
  showPerson(name);
}
function leavePerson() {
  const pushed = personPushed;
  showPerson('');
  if (pushed) history.back(); else address('players', 'replace');
}
$('personBack').onclick = leavePerson;
folded.push(() => { if (person) showPerson(''); });
function showPerson(name) {
  if (name === person) return;
  person = name;
  $('person').hidden = !name;
  $('playersHome').hidden = Boolean(name);
  closeMenu();
  if (!name) { personPushed = false; setText('personFrom', 'players'); return; }
  pats = 0;
  moods = [];
  toTop('players');
  for (const id of ['personPlayed', 'personFirst', 'personDeaths', 'personFar', 'personKills']) setText(id, '…');
  $('visitsBox').hidden = document.body.dataset.role === 'viewer';
  $('visits').replaceChildren(loading('looking at their time here…'));
  $('personFace').replaceChildren();
  $('personWhole').replaceChildren();
  $('personWhole').hidden = true;
  $('personWhole').dataset.id = '';
  drawPerson();
  $('personName').focus({ preventScroll: true });
}
const lasting = (s) => { const m = Math.round(s / 60), h = Math.floor(m / 60); return m < 1 ? 'under a minute' : h < 1 ? m + ' min' : h < 100 && m % 60 ? h + ' h ' + m % 60 + ' min' : h.toLocaleString() + ' h'; };
let personAsked = '';
// All of them, from head to toe, in what they're wearing. Zomboid's are drawn on the server. For Minecraft there's a skin, and that gets
// folded around them here.
function drawWhole(id) {
  if ($('personWhole').dataset.id === id) return;
  if (!$('personWhole').childElementCount) { $('personWhole').append(make('i', 'spin')); $('personWhole').hidden = false; }  // its place is there already, so nothing jumps
  const none = () => { if (person && personOf(person).id === id && !$('personWhole').dataset.id) { $('personWhole').replaceChildren(); $('personWhole').hidden = true; } };
  const put = (picture) => {
    if (!person || personOf(person).id !== id) return;
    $('personWhole').dataset.id = id;
    $('personWhole').replaceChildren(picture);
    $('personWhole').hidden = false;
    moves(picture, [{ opacity: 0, transform: 'translateY(10px)' }, { opacity: 1, transform: 'none' }], 320);
  };
  if (last.files) {
    face('', id);  // it asks for the skin, if nothing did yet
    faces.get(id).then((skin) => put(body(skin))).catch(none);
    return;
  }
  const picture = make('img', 'whole');
  picture.alt = '';
  picture.onerror = none;
  picture.onload = () => {
    put(picture);
    new Image().src = picture.src + '&turned=1';  // so it's there in time
  };
  picture.src = '/api/' + current + '/skin?player=' + id + '&whole=1';
}
// The parts of a player, the farthest away first: how big, where, and where the skin has them, with the layer on top after that.
const BODY = [
  { size: [4, 12, 4], at: [0, 20], skin: [16, 48], over: [0, 48], old: [0, 16] },  // their left leg
  { size: [4, 12, 4], at: [4, 8], skin: [32, 48], over: [48, 48], old: [40, 16], arm: true },
  { size: [4, 12, 4], at: [-4, 20], skin: [0, 16], over: [0, 32] },
  { size: [8, 12, 4], at: [-4, 8], skin: [16, 16], over: [16, 32] },
  { size: [4, 12, 4], at: [-8, 8], skin: [40, 16], over: [40, 32], arm: true },
  { size: [8, 8, 8], at: [-4, 0], skin: [0, 0], over: [32, 0], hat: true }];
// A player, a little from the side and a little from above, like in the inventory. Each side of a part is a piece of the skin, slanted.
function body(skin) {
  const canvas = make('canvas', 'whole'), pen = canvas.getContext('2d'), unit = skin.width / 64, tall = skin.height === skin.width, big = 24;
  const [sin, cos, down, flat] = [Math.sin(.5), Math.cos(.5), Math.sin(.2), Math.cos(.2)];
  canvas.width = 21 * big;
  canvas.height = 37 * big;
  const spot = (x, y, z) => [(x * cos + z * sin + 10.5) * big, (y * flat + (z * cos - x * sin) * down + 2.6) * big];
  // The light comes from above, so a side is darker than the front.
  const shades = [0, .1, .34].map((dark) => {
    const one = make('canvas'), ink = one.getContext('2d', { willReadFrequently: true });
    [one.width, one.height] = [skin.width, skin.height];
    ink.drawImage(skin, 0, 0);
    ink.globalCompositeOperation = 'source-atop';
    ink.fillStyle = 'rgb(0 0 0/' + dark + ')';
    ink.fillRect(0, 0, one.width, one.height);
    return one;
  });
  let slim = false;  // arms can be 3 wide, and then this column of the skin is empty
  try { slim = tall && !shades[0].getContext('2d').getImageData(54 * unit, 20 * unit, unit, 12 * unit).data.some((value, i) => i % 4 === 3 && value); } catch { /* then they're the usual arms */ }
  pen.imageSmoothingEnabled = false;
  const side = (shade, u, v, w, h, from, right, below, mirrored) => {
    const [ox, oy] = spot(...from), [rx, ry] = spot(...right), [bx, by] = spot(...below);
    pen.setTransform((rx - ox) / w, (ry - oy) / w, (bx - ox) / h, (by - oy) / h, ox, oy);
    if (mirrored) pen.transform(-1, 0, 0, 1, w, 0);
    pen.drawImage(shades[shade], u * unit, v * unit, w * unit, h * unit, 0, 0, w + .04, h + .04);  // a hair over the edge, so nothing shines through
  };
  const box = ([w, h, d], [x, y], [u, v], more, mirrored) => {
    const [x0, x1, y0, y1, z0, z1] = [x - more, x + w + more, y - more, y + h + more, -d / 2 - more, d / 2 + more];
    side(0, u + d, v, w, d, [x0, y0, z0], [x1, y0, z0], [x0, y0, z1], mirrored);  // the top
    side(2, mirrored ? u + d + w : u, v + d, d, h, [x0, y0, z0], [x0, y0, z1], [x0, y1, z0], mirrored);  // their right side
    side(1, u + d, v + d, w, h, [x0, y0, z1], [x1, y0, z1], [x0, y1, z1], mirrored);  // the front
  };
  for (const { size: [w, h, d], at: [x, y], skin: from, over, old, arm, hat } of BODY) {
    const thin = arm && slim ? 1 : 0, size = [w - thin, h, d], at = [x < 0 ? x + thin : x, y];
    box(size, at, tall || !old ? from : old, 0, !tall && Boolean(old));
    if (tall) box(size, at, over, hat ? .5 : .25, false);
  }
  return canvas;
}
// How a player is right now, in a few words that you can tell apart at a glance: a green light for who's here, and a label for who helps run it.
const seen = (p, here) => (here ? [make('span', 'dot on'), 'online now'] : [p.seen ? 'last seen ' + day(p.seen) + ', ' + clock(p.seen) : p.played ? 'played before' : 'hasn\'t joined yet']);
const badge = (text) => make('i', 'label', text);
let personDid = '';
async function drawPerson() {
  const p = personOf(person), here = Boolean(last.players && last.players.names.includes(p.name)), name = person, id = current;
  const facts = [p.banned ? ['banned'] : here || p.seen || roster ? seen(p, here) : [], !p.banned && roster && roster.whitelist && !p.listed ? ['not on the whitelist'] : []].filter((one) => one.length);
  setText('personName', p.name);
  $('personName').append(...(chief(p) ? [badge(chief(p))] : []));
  $('personFacts').replaceChildren(...facts.flatMap((one, i) => (i ? [', ', ...one] : one)));
  if ($('personFace').dataset.id !== p.id || !$('personFace').childElementCount) { $('personFace').dataset.id = p.id; $('personFace').replaceChildren(face(p.name, p.id)); }
  // There's room here, so what you can do isn't behind dots. What locks someone out is red, and at the end.
  const choices = choicesFor(p, roster && roster.whitelist, $('personDo')), did = name + id + choices.map((one) => one.textContent).join();
  $('personDo').hidden = !choices.length;
  if (did !== personDid || !$('personDo').childElementCount) {
    personDid = did;
    for (const one of choices) one.className = 'btn small' + (one.classList.contains('danger') ? ' danger' : '');
    $('personDo').replaceChildren(...choices);
  }
  if (!p.id && roster && roster.id === current) return leavePerson();  // nobody here has that name
  if (!p.id || personAsked === p.id) return;
  personAsked = p.id;
  try {
    $('personKillsBox').hidden = last.files;
    drawWhole(p.id);
    setText('personFarWhat', last.files ? 'distance travelled' : 'character survived');
    const found = await api('/api/' + id + '/person?player=' + p.id + '&name=' + encodeURIComponent(p.name));
    if (person !== name || id !== current) return;
    setText('personPlayed', found.played === null ? 'not yet' : lasting(found.played));
    setText('personFirst', found.first ? new Date(found.first).toLocaleDateString([], { month: 'short', day: 'numeric', year: 'numeric' }) : 'unknown');
    setText('personDeaths', found.deaths === null ? 'none' : found.deaths.toLocaleString());
    if (!last.files) setText('personFar', found.dead ? 'died' : !found.character ? 'no character yet' : typeof found.survived !== 'number' ? 'unknown' : found.survived < 48 ? found.survived + ' h' : Math.floor(found.survived / 24) + ' days');
    else setText('personFar', found.travelled === null ? 'nowhere yet' : found.travelled < 1000 ? found.travelled + ' blocks' : (found.travelled / 1000).toLocaleString([], { maximumFractionDigits: found.travelled < 1e5 ? 1 : 0 }) + ' km');
    setText('personKills', typeof found.killed === 'number' ? found.killed.toLocaleString() : 'unknown');
    drawVisits(found.visits);
  } catch (error) { if (person === name) { failed(error); $('visitsBox').hidden = true; } } finally { if (personAsked === p.id) personAsked = ''; }
}
function drawVisits(visits) {
  $('visitsBox').hidden = !visits;  // a viewer doesn't get these
  if (!visits) return;
  const rows = visits.map(([from, to]) => {
    const row = make('div', 'item'), text = make('div'), late = to && day(to) !== day(from);
    text.append(make('div', 'title', day(from)), make('small', '', clock(from) + (to ? ' to ' + (late ? day(to) + ', ' : '') + clock(to) : ', still online')));
    row.append(text, make('span', 'long', lasting(((to || last.now) - from) / 1000)));
    return row;
  });
  const line = waitLine($('visits'));
  $('visits').replaceChildren(...(rows.length ? rows : [make('p', '', 'none seen yet. the panel writes them down from now on.')]));
  fadeIn($('visitsBox').parentNode, line);
  scrolls($('visits'), person);
}
// Pat a friend's head often enough and they do something back. They like you first, and after that you never know, but it's never the same twice in a row.
const turned = (...degrees) => degrees.map((d) => ({ transform: 'rotate(' + d + 'deg)' }));
const CRAFTED = {
  love: { bits: '\u2665', color: '#ff6b81', count: 7 },
  annoyed: { bits: '#!?*', color: '#ff4d3d', count: 6, time: 620,
    face: [0, -6, 6, -6, 6, -5, 5, -3, 0].map((x, i) => ({ transform: 'translateX(' + x + 'px)', filter: i % 8 ? 'sepia(1) saturate(6) hue-rotate(-45deg)' : 'none' })) },
  dancing: { bits: '\u266a\u266b', color: '#7ee787', count: 6, time: 1500, face: turned(0, -14, 14, -14, 14, -14, 14, 0) },
  dizzy: { bits: '\u2605', color: '#ffd84d', count: 6, time: 1000, face: turned(0, 360, 720, 712, 726, 720) },
  sleepy: { bits: 'z', color: '#9ecbff', count: 4, time: 2200, apart: 320,
    face: [0, 12, 14, 12, 14, 0].map((d, i) => ({ transform: 'rotate(' + d + 'deg)', filter: i % 5 ? 'brightness(.45)' : 'none' })) },
  // about to blow up, like a creeper, and then it's only smoke
  hissing: { bits: '\u25cf', color: '#c9c9c9', count: 9, time: 1300, after: 1000,
    face: [1, 1.05, 1.08, 1.13, 1.17, 1.24, 1.3, .2, 1].map((size, i) => ({ transform: 'scale(' + size + ')', filter: i % 2 ? 'brightness(3) grayscale(1)' : 'none' })) },
};
// Zomboid's friends have other things on their mind.
const SURVIVING = {
  love: CRAFTED.love,
  // bitten: they go pale and green, stagger about, and then it was only a scare
  bitten: { bits: ['grr', 'ugh', 'rrr'], color: '#9fc27a', count: 5, time: 2600, apart: 380,
    face: [0, -5, -13, -10, 9, 14, 8, -12, 15, 0].map((d, i, all) => ({ transform: 'rotate(' + d + 'deg) translateX(' + d * .6 + 'px)', filter: i && i < all.length - 1 ? 'sepia(.75) hue-rotate(45deg) saturate(1.6) brightness(.72)' : 'none' })) },
  scratched: { bits: '\u25cf', color: '#c3201f', count: 9, falls: true, time: 700, apart: 60,
    face: [0, -7, 5, -4, 3, 0].map((x, i) => ({ transform: 'translateX(' + x + 'px)', filter: i === 1 || i === 2 ? 'sepia(1) saturate(7) hue-rotate(-50deg)' : 'none' })) },
  // too late for them. the real thing, drawn like their own face, and then they're back
  turned: { bits: ['grrr', 'uuugh', '\u2623'], color: '#9fc27a', count: 9, time: 4200, apart: 420,
    face: [0, -9, -14, -8, 11, 15, 9, -13, -10, 14, 0].map((d) => ({ transform: 'rotate(' + d + 'deg) translate(' + d * .7 + 'px,' + Math.abs(d) * .2 + 'px)' })) },
  // the panic moodle: the heart goes, and the edges close in
  panicking: { bits: '!', color: '#ffb648', count: 7, time: 1800, apart: 200,
    face: [1, 1.13, 1, 1.1, 1, 1, 1.15, 1, 1.12, 1, 1, 1.13, 1].map((size) => ({ transform: 'scale(' + size + ')', filter: size > 1 ? 'contrast(1.35) saturate(.5)' : 'none' })) },
  learning: { bits: ['+1', '\u25b2'], color: '#7ee787', count: 7, time: 800, apart: 90,
    face: [0, 5, -13, 0, -5, 0].map((y) => ({ transform: 'translateY(' + y + 'px)' })) },
  burning: { bits: '\u25b2\u25cf', color: '#ff8a2a', count: 12, time: 1700, apart: 110,
    face: [0, 3, -3, 4, -2, 3, -4, 2, 0].map((x, i) => ({ transform: 'translateX(' + x + 'px)', filter: i % 8 ? 'sepia(1) saturate(4) hue-rotate(-12deg) brightness(' + (i % 2 ? 1.5 : 1.05) + ')' : 'none' })) },
  // a sneeze, which everything nearby has heard now
  sneezing: { bits: ['achoo!'], color: '#d9e6ef', count: 1, time: 1500, after: 950,
    face: ['none', 'rotate(-5deg)', 'rotate(-10deg)', 'rotate(-15deg) translateY(-3px)', 'rotate(17deg) translateY(7px)', 'rotate(-3deg)', 'none'].map((transform) => ({ transform })) },
  drunk: { bits: '\u25cb', color: '#e8c56b', count: 6, time: 2400, apart: 240,
    face: [0, 10, -12, 13, -10, 8, 0].map((d, i) => ({ transform: 'rotate(' + d + 'deg) translateX(' + -d * .5 + 'px)', filter: i % 6 ? 'blur(1.4px) saturate(1.4)' : 'none' })) },
  // the screen goes dark when they sleep, and it's morning again
  asleep: { bits: 'z', color: '#9ecbff', count: 4, time: 2600, apart: 380,
    face: [0, 11, 13, 13, 12, 0].map((d, i) => ({ transform: 'rotate(' + d + 'deg)', filter: 'brightness(' + [1, .35, .12, .12, .5, 1][i] + ')' })) },
};
const theirs = () => (last.files ? CRAFTED : SURVIVING);
let pats = 0, moods = [], mood = '';
function turning(home, time) {
  const own = home.querySelector('.whole'), zombie = new Image(), was = own && own.src;
  if (!own) return;
  zombie.onload = () => { own.src = zombie.src; setTimeout(() => { own.src = was; }, time); };
  zombie.src = was.replace(/&t=\d+$/, '') + '&turned=1';
}
function react(name, home = $('personFace')) {
  const { bits, color, count, face: frames, time, apart = 0, after = 0, falls } = theirs()[mood = name];
  if (frames && home.firstChild) moves(home.firstChild, frames, time, null, 'linear');
  if (name === 'turned') turning(home, time);
  for (let i = 0; i < count; i++) {
    const bit = make('i', 'bit', bits[i % bits.length]), side = (i - (count - 1) / 2) * 9;
    bit.setAttribute('aria-hidden', 'true');
    bit.style.color = color;
    setTimeout(() => {
      home.append(bit);
      moves(bit, [{ opacity: 0, transform: 'translate(' + side + 'px,0) scale(.4)' }, { opacity: 1, offset: .25 }, { opacity: 0, transform: 'translate(' + side * 1.8 + 'px,' + (falls ? 60 + i * 11 % 26 : -46 - i * 13 % 30) + 'px) scale(1.1)' }], 900 + i * 90, () => bit.remove());
    }, after + i * apart);
  }
}
const poke = (home) => () => {
  moves(home, [{ transform: 'none' }, { transform: 'translateY(4px) scale(1.05,.9)' }, { transform: 'translateY(-7px)' }, { transform: 'none' }], 260);
  if (++pats % 5) return;
  buzz([10, 60, 10]);
  if (pats === 5) return react('love', home);
  if (!last.files && pats % 30 === 0) return react('turned', home);  // you had to keep going
  if (!moods.length) moods = Object.keys(theirs()).filter((name) => name !== mood && name !== 'turned').sort(() => Math.random() - .5);
  react(moods.pop(), home);
};
$('personFace').onclick = poke($('personFace'));
$('personWhole').onclick = poke($('personWhole'));

// What friends need to come and play. The button for it is at the top of every page, next to how the server is, because it's what most people
// make a server for. Minecraft takes the port behind the address, and Zomboid asks for it on its own.
let joinAt = null, joinNeeds = [];
function drawJoin(join) {
  joinAt = join;
  if (!join) return joinNow === 'play' && showJoin(false);
  setText('joinAddress', join.address ? homePlace() : 'this computer\'s address');
  $('joinCopy').hidden = !join.address;
  $('joinPortRow').hidden = Boolean(last.files);
  if (farOf !== current) { far = null; closeGuide(); againAt = 0; for (const id of ['farRest', 'farRow', 'farNone']) $(id).hidden = true; $('farMore').setAttribute('aria-expanded', 'false'); setText('farWhat', 'looking at your router…'); }
  if (owner()) { if (farOf !== current || Date.now() - farTime > 300000) loadFar(); }
  else {
    farOf = current;
    $('farRow').hidden = !join.outside;
    if (join.outside) setText('farAddress', join.outside + joinPort());
  }
  setText('joinPort', String(join.port));
  joinNeeds = [last.files && last.game_version && 'minecraft ' + last.game_version, roster && roster.whitelist && 'a place on the whitelist', join.password && 'the server password'].filter(Boolean);
  nameJoin();
}
const joinPort = () => (last.files && joinAt.port !== 25565 ? ':' + joinAt.port : ''), homePlace = () => joinAt.address + joinPort();
// The way in, as a picture: your server, your router, your friends. An orange cross is where it stops, a green tick is what was tried and works, and an open circle is what nobody tried yet.
function nameJoin() {
  const known = !$('farRow').hidden, stuck = Boolean(far && !far.home && (far.trouble || !known && (far.failed || far.router && far.router.shared)));
  if ($('joinOpen').dataset.now !== String(stuck) || !$('joinOpen').childNodes.length) $('joinOpen').replaceChildren(...(stuck ? [make('span', 'dot new')] : []), 'invite friends');
  $('joinOpen').dataset.now = stuck;
  $('joinOpen').setAttribute('aria-label', 'Invite friends' + (stuck ? '. They can\'t reach your server yet' : ''));
  // The picture is always there. While it's looking, a light runs from your server to your friends, and what isn't known yet is a gray shape of the same size.
  const looking = owner() ? !far : !joinAt, blank = looking || !joinAt, trying = guideNow === 'trying', works = Boolean(known && far && far.works);
  $('joinPath').hidden = Boolean(guideNow) && !trying;
  $('joinHome').classList.toggle('looking', blank);
  $('joinHome').setAttribute('aria-busy', String(blank));
  $('sendCopy').disabled = blank;
  if (looking) { if (!$('pathSays').querySelector('.spin')) $('pathSays').replaceChildren(make('i', 'spin'), 'looking at your router…'); } else if (trying) setText('pathSays', '');
  $('joinPath').className = 'path owner-only ' + (looking || trying ? 'looking' : works ? 'good' : !known && far && (far.failed || far.home || far.trouble || (far.router && far.router.shared)) ? 'stopped' : 'maybe');
  if (!joinAt) { setText('sendTitle', 'send them this'); return setText('sendText', 'join my server! open the game, press multiplayer, add server, and type this address: play.example.net'); }  // only its shape shows
  setText('sendTitle', known || !far ? 'send them this' : 'for someone in your own home');
  setText('sendText', joinWords(known ? $('farAddress').textContent : homePlace(), joinAt.port));
  $('homeRow').hidden = $('sendTitle').textContent !== 'send them this';  // it's in the message already
  $('sendCopy').classList.toggle('solid', known || !far);  // what's in the way comes first
  setText('joinNote', [joinNeeds.length && 'they need ' + joinNeeds.join(', ').replace(/, ([^,]*)$/, ' and $1') + '.', last.status === 'offline' && 'your server is off right now, so they can join once it\'s on.', known && !(far && far.address) && 'only send it to people you trust.'].filter(Boolean).join(' '));
}
function showJoin(on) {
  if (on) return joinStep('play');
  if (joinNow === 'link' && inviting && (inviting.link || inviting.home)) { inviting = null; drawInvite(); }  // they have what they came for
  joinStep('');
}
// One button for both kinds of inviting, so the first thing is which one. Only the owner can let someone help.
async function openJoin(step) {
  if (inviting && !inviting.all && step !== 'play') return joinStep('link');
  if (owner() && step !== 'play' && !(guideNow && !['works', 'ask'].includes(guideNow))) {
    if (!joinAt || !roster || roster.id !== current) loadPeople();  // so it's there by the time you've picked
    return joinStep('pick');
  }
  const missing = !joinAt || !roster || roster.id !== current;
  if (missing) joinAt = null;  // that was another server's
  if (['works', 'ask'].includes(guideNow)) closeGuide();  // that was the end of the steps, so it starts with the message again
  nameJoin();
  showJoin(true);
  if (missing) { await loadPeople(); if (!joinAt) showJoin(false); }  // what went wrong is said on the page
}
$('joinOpen').onclick = () => openJoin();
// On a phone it's a button under the card with the players, so the server's name has its line to itself.
const placeInvite = () => { if (small.matches) $('dayRow').prepend($('joinOpen')); else document.querySelector('.top .status').after($('joinOpen')); };
small.addEventListener('change', placeInvite);
placeInvite();
folded.push(() => { if (joinNow === 'play' && !guideNow) showJoin(false); });  // the steps stay, for when you're back from your router
// Friends in their own homes have to get past the router. The box says if they can, and the guide below helps with what's left.
let far = null, farOf = '', farTime = 0;
async function loadFar(body) {
  const id = current;
  farOf = id;
  farTime = Date.now();
  try {
    const found = await api('/api/' + id + '/far', body || { do: 'look' });
    if (id !== current) return null;
    drawFar(found);
    return found;
  } catch (error) {
    if (id !== current) return null;
    if (!far) drawFar({ ports: [], router: {}, tries: Boolean(last.files), broken: true });
    if (body) throw error;
    return null;
  }
}
const farPort = (d) => d.tries && d.ports.length && d.ports[0][0] !== 25565 ? ':' + d.ports[0][0] : '';
const farPlace = () => (far.address || far.outside || '') + farPort(far);
function drawFar(found) {
  far = { ...far, ...found };
  const r = far.router || {}, open = far.on || r.open, sure = far.works || far.given || open, known = Boolean((far.address || far.outside) && (sure || far.address) && !far.failed);
  const left = kept();
  // At the top is the address for friends, or else what's in the way of one, with the button that helps.
  $('farRow').hidden = !known;
  if (known) setText('farAddress', farPlace());
  $('pathSays').replaceChildren(...(!known ? [] : far.works ? [far.by === 'friend' ? 'your friends can get in. one did ' + day(far.works) + '.' : 'your friends can get in. checked ' + day(far.works) + ', ' + clock(far.works) + '.'] :
    ['your friends can probably get in, but it wasn\'t tried from outside yet. ', words(far.tries ? 'check it now' : 'how to check it', () => (far.tries ? tryIt('first') : askFriend()))]));
  $('farNone').hidden = known;
  const [title, why, button] = far.home ? ['only people in your home can play', 'friends in other homes can\'t reach this server.', 'change that'] :
    r.shared ? ['your friends can\'t reach your server yet', 'that\'s because of how your internet provider set up your connection.', 'what can i do?'] :
      far.failed || !far.tries ? ['one last step: your router ' + (far.failed ? 'is' : 'may be') + ' blocking your friends', 'it keeps everyone outside your home out, until you tell it to let people through to your game.', left ? 'go on where i was' : 'help me fix it'] :
        ['can your friends reach your server?', 'most routers block everyone outside your home. see how it is with yours.', left ? 'go on where i was' : 'check now'];
  setText('farTitle', title);
  setText('farWhy', why);
  setText('farGo', button);
  setText('farWhat', far.trouble || (r.shared && !known ? 'it isn\'t possible yet.' : open ? 'your router only lets people through to your game.' : 'your router, step by step.'));
  $('farWhat').className = far.trouble ? 'wait' : '';
  $('farOff').hidden = !far.on;
  setText('ownSays', far.address || 'friends type a name, like play.example.net, instead of numbers.');
  $('ownSays').classList.toggle('given', Boolean(far.address));
  setText('ownGo', far.address ? 'change' : 'set up');
  $('ownGo').setAttribute('aria-label', (far.address ? 'Change' : 'Set up') + ' your own web address');
  setText('farAsks', far.tries ? 'to check it, the panel asks ipify.org for your home\'s address, and mcstatus.io to try it from outside.' : 'the panel asks ipify.org for your home\'s address.');
  setText('farAgain', far.tries && known ? 'check it now' : 'go through the steps');
  setText('farCare', farCare());
  nameJoin();
}
const farCare = () => (roster && roster.whitelist ? 'strangers can find the address too, but only the players on your whitelist get in.' : 'strangers can find the address too, and your whitelist is off, so anyone who finds it can play. the switch for it is on the players page.');
const farOpen = (open) => { $('farRest').hidden = !open; $('farMore').setAttribute('aria-expanded', String(open)); };
const farSwitch = () => spin($('farOff'), async () => {
  try { await loadFar({ do: 'off' }); toast('only people in your home can reach it now'); } catch (error) { drawFar({}); failed(error); }
}, 'asking your router…');
$('farOff').onclick = () => ask('block everyone outside your home again? friends in other homes can\'t reach this server any more, and whoever is playing from there is disconnected. people in your home can still play.', 'block them', farSwitch);
$('farGo').onclick = () => spin($('farGo'), async () => {
  const id = current;
  try { if (far && far.home) await loadFar({ do: 'home', on: false }); } catch (error) { return failed(error); }
  if (id === current && far) startGuide();
});
$('farMore').onclick = () => farOpen($('farRest').hidden);
$('farAgain').onclick = () => { forget(); startGuide(); };

// ---------- getting your friends in, one step at a time ----------
// First it looks if friends get in already. If not, there's one step for a router that lets the panel do it, or three for one that doesn't,
// and then it's tried from outside. It always ends with an answer: it works, it doesn't yet and why, or nobody could check.

const words = (text, action) => { const one = make('button', 'plain words', text); one.type = 'button'; one.onclick = action; return one; };
const HAND = ['open', 'find', 'add', 'check'], AUTO = ['unblock', 'check'];
let guideNow = '', guideTurn = 0, byHand = false;
// Where you were, for when the phone forgot this page while you were at the router's.
function kept() { try { const one = JSON.parse(localStorage.getItem('guide')); return one && one.id === current && Date.now() - one.at < 86400000 ? one.step : ''; } catch { return ''; } }
function forget() { localStorage.removeItem('guide'); }
const autoWay = () => Boolean(far.router && far.router.can && !byHand);

function startGuide() {
  byHand = false;
  const left = kept(), r = far.router || {};
  if (r.shared) return guide('shared');
  if (left) { byHand = HAND.includes(left); return guide(left); }
  if (far.tries && !far.failed) return tryIt('first');
  guide(autoWay() ? 'unblock' : 'start');
}
function closeGuide() {
  guideTurn++;
  guideNow = '';
  $('farGuide').hidden = true;
  $('joinBox').classList.remove('guided');
  $('joinBox').querySelector('.sheet').scrollTop = 0;
  if (far) drawFar({});
}
$('guideLater').onclick = () => { closeGuide(); $('farGo').focus({ preventScroll: true }); };

// Every step: what it's called, what you do and why, and what to press then.
const para = (...parts) => { const p = make('p'); p.append(...parts); return p; }, strong = (text) => make('b', '', text);
const listed = (tag, items) => { const list = make(tag); list.append(...items.map((item, i) => { const li = make('li'), text = make('span'); text.append(...[item].flat()); li.append(make('i', '', tag === 'ol' ? String(i + 1) : '?'), text); return li; })); return list; };
const press = (text, action, solid) => { const one = make('button', 'btn' + (solid ? ' solid' : ''), text); one.type = 'button'; one.onclick = action; return one; };
function copier(text, what, label = 'copy') {
  const one = make('button', label === 'copy' ? 'plain pill' : 'btn solid', label);
  one.type = 'button';
  one.setAttribute('aria-label', what);
  one.onclick = async () => { try { await navigator.clipboard.writeText(text); toast('copied'); ticked(one); } catch { showProblem('copy didn\'t work here. select it and copy it by hand.'); } };
  return one;
}
const joinWords = (place, port) => (last.files ? 'join my minecraft server! open minecraft ' + (last.game_version ? last.game_version + ' ' : '') + '(java edition), press multiplayer, then add server, and type this address: ' + place
  : 'join my project zomboid server! in the game, press join and add a server with this address: ' + place + ' and this port: ' + port + '. pick a username and a password: the first time, they become yours.' + (joinAt && joinAt.password ? ' i\'ll send you the server password too.' : ''));
const invitation = () => joinWords(farPlace(), (far.ports[0] || [16261])[0]);
const sending = () => { const box = make('div', 'send', invitation()); return box; };
function routerForm() {
  const box = make('div', 'fill'), ports = far.ports.map((p) => p[0]), kinds = [...new Set(far.ports.map((p) => p[1].toLowerCase()))].join(' and ');
  const row = (value, what, copy = true) => { const line = make('div'), text = make('div'); text.append(make('div', 'name', String(value)), make('small', '', what)); line.append(text); if (copy) line.append(copier(String(value), 'Copy ' + value)); box.append(line); };
  for (const port of ports) row(port, ports.length > 1 ? 'a port. make a line for each of the two' : 'the port. if there are two boxes for it, fill it in twice');
  row(kinds, 'the protocol, or type', false);
  const me = far.router && far.router.me;
  row(me || 'this computer', 'the device it goes to' + (me ? ': this computer' : '') + '. it can be called internal ip or server ip', Boolean(me));
  row(far.tries ? 'minecraft' : 'zomboid', 'the name. anything works');
  return box;
}
const STEPS = {
  trying: () => ({ title: 'trying your server from outside…', body: [para('the panel asks a website, mcstatus.io, to knock on your server the way a friend would.')] }),
  start: () => ({ title: far.tries ? 'your router is blocking your friends' : 'let your friends past your router', next: 'let\'s start', to: 'open',
    body: [para('it keeps out everyone outside your home. you\'re going to tell it to let people through to your game. ', strong('you do this once, and it takes about five minutes.')),
      listed('ol', ['open your router\'s page', 'find "port forwarding"', 'add your game there', far.tries ? 'the panel checks if it works' : 'a friend tries if it works']),
      para('they can only play. nothing else on your pc opens: not your files, and not this panel. ' + farCare())] }),
  unblock: () => ({ title: far.tries ? 'your router is blocking your friends' : 'let your friends past your router',
    body: [para('it keeps out everyone outside your home. yours lets the panel change that, so it\'s one press.'),
      para(strong('they can only play'), ': nobody gets into your pc, its files or this panel. you can block them again any time.'), para(farCare())],
    buttons: [press('unblock my game', unblock, true), press('i\'ll do it by hand', () => { byHand = true; guide('start'); })] }),
  open: () => {
    const place = far.router && far.router.router, next = press('i\'m in, next', () => guide('find'), !place);
    const away = make('a', 'btn solid', 'open my router\'s page');
    Object.assign(away, { href: 'http://' + place, target: '_blank', rel: 'noopener noreferrer' });
    away.onclick = () => { away.classList.remove('solid'); next.classList.add('solid'); };
    return { title: 'open your router\'s page', buttons: place ? [away, next] : [next],
      body: [place ? para('every router has a settings page. yours is at ', strong(place), '. it opens in a new tab.') : para('every router has a settings page. its address is often on a sticker on the router, and starts with 192.168 or 10.'),
        listed('ul', [[strong('it asks for a password? '), 'it\'s usually not your wifi password. look on the sticker for "admin" or "router password".'],
          [strong('your browser says it isn\'t secure? '), 'that\'s normal for a router. the page is in your own home.'],
          [strong('no page? '), 'some routers only have an app on your phone. use that. the next steps are the same.']])] };
  },
  find: () => {
    const chips = make('div', 'chips');
    chips.append(...['port forwarding', 'port mapping', 'virtual server', 'nat rules'].map((one) => make('span', '', one)));
    return { title: 'find "port forwarding"', next: 'found it, next', to: 'add',
      body: [para('that\'s the list of who your router lets through. look for one of these names in its menu:'), chips,
        para('it\'s often under advanced, firewall, nat or gaming.'), listed('ul', [[strong('can\'t find it? '), 'search the web for the name on your router and "port forwarding".']])] };
  },
  add: () => ({ title: 'add your game to that list', next: far.tries ? 'i saved it, check it' : 'i saved it, next', does: () => (far.tries ? tryIt('last') : askFriend()),
    body: [para('press something like "add" or "new rule" there, and fill this in:'), routerForm(), para(strong('then press save in your router.'), ' does it have more boxes? leave them as they are. if it offers to "reserve" this computer\'s address, say yes, so it keeps working.')] }),
  works: () => {
    const names = roster ? roster.players.filter((p) => p.listed).length : 0, on = roster && roster.whitelist;
    return { title: 'done. your friends can play', good: true, close: 'done',
      body: [para(far.by === 'friend' ? 'a friend got in from outside your home, so it works. ' : 'the panel just tried it, and your server answered from outside your home. ', 'friends can only play: the panel and your files stay out of reach.'),
        para(strong('send this to your friends:')), sending(),
        on ? para(strong('one thing to know: '), 'your whitelist is on, with ' + (names ? count(names, 'name') : 'nobody') + ' on it. a friend who isn\'t on it can\'t get in. ', words('add a friend', () => { showJoin(false); if (view !== 'players') openPage('players'); $('allowName').scrollIntoView({ block: 'center' }); $('allowName').focus({ preventScroll: true }); }))
          : para(strong('one thing to know: '), 'your whitelist is off, so anyone with the address can play. only give it to people you trust, or turn on the whitelist on the players page.'),
        ...(far.address ? [] : [para(strong('stops working one day? '), 'your home\'s address can change. check again here, and send your friends the new one.')])],
      buttons: [copier(invitation(), 'Copy the message for your friends', 'copy the message'), press('done', () => showJoin(false))] };
  },
  ask: () => ({ title: 'last step: ask a friend to join',
    body: [para('if one friend gets in from their own home, all of them can. ', strong('send this to one, while your server is on:')), sending(), para(strong('did they get in?'))],
    buttons: [copier(invitation(), 'Copy the message for your friend', 'copy the message'), press('yes, it works', worked), press('no', async () => { try { await loadFar({ do: 'worked', on: false }); guide('notyet'); } catch (error) { failed(error); } })] }),
  notyet: () => ({ title: 'it doesn\'t work yet', bad: true,
    body: [para((far.tries ? 'your server didn\'t answer from outside your home, so your friends can\'t play yet. ' : 'so your friends can\'t play yet. ') + 'nothing is broken. it\'s usually one of these:'),
      listed('ol', autoWay() ? ['some routers need a minute. check again.', 'turn your router off and on again, wait until your wifi is back, and check again.'].concat(more())
        : [[strong('a number is different. '), words('look at them again', () => guide('add')), ' and compare them with your router.'], [strong('it isn\'t saved or turned on. '), 'look in your router if the line is still there, and if it has a switch.'], [strong('your router needs a restart. '), 'turn it off and on again, and wait until your wifi is back.']].concat(more()))],
    buttons: [far.tries ? press('check again', () => tryIt('last'), true) : press('ask a friend again', () => askFriend(), true), press('go through the steps again', () => { forget(); guide(autoWay() ? 'unblock' : 'start'); })] }),
  shared: () => ({ title: 'your internet provider is in the way', bad: true,
    body: [para('they let several homes share one address, so nobody can find yours from outside. ', strong('you did nothing wrong'), ', and your router can\'t fix this. until it\'s changed, only people in your home can play.'),
      para('ask your provider for an address of your own. it\'s often free. ', strong('you can send them this:')), make('div', 'send', PROVIDER), para('when they\'ve changed it, come back here and check again.'),
      para(strong('they can\'t change it? '), 'there are ways around it that don\'t need your provider or your router. they\'re called tunnels: search the web for "game server tunnel", and look at who runs it and what it costs before you pick one.')],
    buttons: [copier(PROVIDER, 'Copy the message for your provider', 'copy the message'), press('check again', async () => { byHand = false; try { await loadFar(); } catch { /* the check says it */ } if (far.router && far.router.shared) toast('it\'s still shared'); else { forget(); startGuide(); } })] }),
  // A name instead of numbers: one you have, or a new one. The record says that the name is this home.
  own: () => ({ title: 'your own web address',
    body: [para('friends type a name, like play.example.net, instead of numbers. if your home\'s numbers ever change, you change them in one place, and your friends don\'t notice.'),
      ...(far.address ? [para('friends use ', strong(far.address), ' now.')] : [])],
    buttons: [press(far.address ? 'use another one' : 'i have one', () => guide('ownName'), true), press('i need one', () => guide('ownNew')),
      ...(far.address ? [press('use the numbers again', async () => { try { await loadFar({ do: 'address', address: '' }); againAt = 0; closeGuide(); toast('back to your home\'s own address'); } catch (error) { failed(error); } })] : []), press('back', closeGuide)] }),
  ownNew: () => ({ title: 'get a web address',
    body: [para(strong('one of your own, like example.net. '), 'about 10 to 20 dollars a year. ', site('cloudflare', 'https://domains.cloudflare.com/'), ', ', site('porkbun', 'https://porkbun.com/'), ' and ', site('namecheap', 'https://www.namecheap.com/'), ' sell them, and so do many others. look at what it costs after the first year.'),
      para(strong('a free one, like yourname.duckdns.org. '), 'you only choose the first part, at ', site('duck dns', 'https://www.duckdns.org/'), '.'), para('come back here when you have it.')],
    buttons: [press('i have it now', () => guide('ownName'), true), press('back', () => guide('own'))] }),
  ownName: () => {
    const field = make('input'), form = make('form', 'own-name'), label = make('label', 'over', 'the address');
    Object.assign(field, { id: 'ownName', value: ownTyped || far.address || '', placeholder: 'play.example.net', maxLength: 253, autocomplete: 'off', autocapitalize: 'off', spellcheck: false, enterKeyHint: 'next', required: true });
    label.htmlFor = 'ownName';
    form.append(label, field);
    form.onsubmit = (event) => { event.preventDefault(); record(field.value); };
    return { title: 'what should your friends type?', body: [form, para('with a domain of your own you can put any word in front, like play. or mc. and your website, if it has one, stays as it is.')],
      buttons: [press('next', () => form.requestSubmit(), true), press('back', () => guide('own'))] };
  },
  ownRecord: () => {
    const box = make('div', 'fill'), parts = ownTyped.split('.'), front = parts.slice(0, -2).join('.'), free = ownTyped.endsWith('.duckdns.org');
    const row = (value, what, copy = true) => { const line = make('div'), text = make('div'); text.append(make('div', 'name', value), make('small', '', what)); line.append(text); if (copy) line.append(copier(value, 'Copy ' + value)); box.append(line); };
    if (!free) { row('A', 'the type', false); row(front || '@', front ? 'the name, or host' : 'the name, or host. @ is the domain itself'); }
    row(far.outside || 'your home\'s address', far.outside ? (free ? 'the current ip: your home\'s address' : 'the value, or ip address: your home\'s') : 'search the web for "what is my ip" at home', Boolean(far.outside));
    return { title: 'point it to your home', body: [free ? para('on ', site('duck dns', 'https://www.duckdns.org/'), ', fill this in next to your name, and press "update ip":') : para('go to where you got ', strong(parts.slice(-2).join('.')), ' and open its ', strong('dns'), ' page. add a record there with this, and save it:'), box,
      listed('ul', [...(free ? [] : [[strong('is it at cloudflare? '), 'set the record to "dns only", with a gray cloud. the orange one is for websites, and games don\'t get through.']]),
        [strong('your home\'s address can change. '), 'then change it there too. many routers do that for you: look for "dynamic dns" or "ddns" in yours.']])],
      buttons: [press(far.tries ? 'i saved it, check it' : 'i saved it, next', (event) => spin(event.currentTarget, async () => {
        try { await loadFar({ do: 'address', address: ownTyped }); againAt = 0; ownTyped = ''; } catch (error) { return failed(error); }
        if (far.tries) tryIt('own'); else askFriend();
      }), true), press('back', () => guide('ownName'))] };
  },
  off: () => ({ title: 'your server has to be on for this', body: [para('it can only be tried while it\'s on. close this, press start, wait until it says online, and check again.')], buttons: [press('check again', () => tryIt('last'), true)] }),
  unsure: () => ({ title: 'i couldn\'t check it', body: [para('so i don\'t know yet if your friends can get in. what went wrong: ' + guideWhy), para('try again in a minute, or send a friend the message and ask if they get in.'), ...(far.outside || far.address ? [sending()] : [])],
    buttons: [press('check again', () => tryIt('last'), true), ...(far.outside || far.address ? [press('a friend got in', worked)] : [])] }),
};
const PROVIDER = 'hi, i want to run a game server at home for my friends. can you give my connection its own public ipv4 address, instead of a shared one (cgnat)?';
const more = () => (far.address ? [[strong('your web address is new. '), 'it can take a few minutes, and sometimes an hour, until everyone can find it. ', words('look at its record again', () => record(far.address)), '.']] : far.outside ? [[strong('your provider shares your address. '), 'your router\'s page also shows its own internet address, or "wan ip". if that isn\'t ' + far.outside + ', ', words('see what to do', () => guide('shared')), '.']] : []);
let guideWhy = '', ownTyped = '';
const site = (text, to) => Object.assign(make('a', '', text), { href: to, target: '_blank', rel: 'noopener noreferrer' });
// The record needs this home's own address, so that's looked up first.
async function record(typed) {
  const name = typed.trim().toLowerCase().replace(/^https?:\/\//, '').replace(/[/:].*$/, '').replace(/\.$/, '');
  if (!/^([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z][a-z0-9-]*[a-z0-9]$/.test(name)) return showProblem('that doesn\'t look like a web address. it\'s like play.example.net.');
  showProblem('');
  ownTyped = name;
  const turn = guideTurn, go = $('guideDo').querySelector('.solid');
  if (!far.outside) await (go ? spin(go, look, 'looking up your address…') : look());
  if (turn === guideTurn) guide('ownRecord');
  async function look() { try { await loadFar({ do: 'outside' }); } catch { /* then the page says how to find it */ } }
}

function guide(step) {
  const turn = ++guideTurn, way = autoWay() ? AUTO : HAND, at = way.indexOf(step), end = ['works', 'notyet', 'shared', 'unsure', 'off', 'ask'].includes(step);
  const was = guideNow, one = STEPS[step]();
  guideNow = step;
  if (['open', 'find', 'add'].includes(step)) localStorage.setItem('guide', JSON.stringify({ id: current, step, at: Date.now() }));
  if (step === 'works') forget();
  $('farGuide').hidden = false;
  $('joinBox').classList.add('guided');
  // the bars show how far you are, with an orange one for this step. the check is the last one, and it's only full when it works
  const now = end || step === 'trying' && was !== '' && was !== 'first' ? way.length - 1 : at;
  $('guideAt').hidden = step === 'start' || now < 0 || step === 'shared' || Boolean(one.good);
  setText('guideStep', step === 'works' ? 'all done' : 'step ' + (now + 1) + ' of ' + way.length);
  $('guideBars').replaceChildren(...way.map((_, i) => make('i', i < now || step === 'works' ? 'done' : i === now ? 'now' : '')));
  $('guideTick').hidden = !one.good;
  $('farGuide').classList.toggle('good', Boolean(one.good));
  $('guideTitle').replaceChildren(...(one.bad ? [make('span', 'dot new')] : []), one.title);
  $('guideBody').replaceChildren(...one.body);
  const back = !end && at > 0 ? way[at - 1] : step === 'open' ? 'start' : '';
  $('guideDo').replaceChildren(...(one.buttons || []), ...(one.next ? [press(one.next, one.does || (() => guide(one.to)), true)] : []), ...(back ? [press('back', () => guide(back))] : []));
  $('guideLater').hidden = step === 'works' || step.startsWith('own');
  nameJoin();
  if (was) $('guideTitle').focus({ preventScroll: true });
  if (was !== step) $('joinBox').querySelector('.sheet').scrollTop = 0;
  return turn;
}
// Tries it from outside. mcstatus.io gives the same answer for a minute, so a check right after a "no" waits until it really looks again.
let againAt = 0;
async function tryIt(which) {
  if (which === 'first') guideNow = '';
  const turn = guide('trying'), id = current, here = () => turn === guideTurn && id === current;
  if (which !== 'last') $('guideAt').hidden = true;
  while (here() && againAt > Date.now()) {
    setText('guideTitle', 'checking in ' + Math.ceil((againAt - Date.now()) / 1000) + ' seconds…');
    $('guideBody').replaceChildren(para('the website that tries it, mcstatus.io, only looks once a minute.'));
    await new Promise((done) => setTimeout(done, 1000));
  }
  if (!here()) return;
  setText('guideTitle', STEPS.trying().title);
  try {
    const [found] = await Promise.all([loadFar({ do: 'check' }), new Promise((done) => setTimeout(done, 900))]);
    if (!here() || !found) return;
    againAt = found.answers ? 0 : Date.now() + (found.again || 0) * 1000;
    guide(found.answers ? 'works' : which === 'first' ? (far.router && far.router.shared ? 'shared' : autoWay() ? 'unblock' : 'start') : 'notyet');
  } catch (error) {
    if (!here()) return;
    if (error.status === 401) { closeGuide(); return failed(error); }
    guideWhy = error.message;
    guide(last.status === 'online' ? 'unsure' : 'off');
  }
}
const unblock = (event) => spin(event.currentTarget, async () => {
  const id = current;
  try {
    await loadFar({ do: 'on' });
    if (id !== current || guideNow !== 'unblock') return;
    if (far.tries) tryIt('last'); else askFriend();
  } catch (error) {
    if (id !== current) return;
    if (error.status === 401) return failed(error);
    byHand = true;
    guide('start');
    $('guideBody').prepend(para(strong('that didn\'t work, so you do it by hand. '), 'your router said: ' + error.message));
  }
}, 'asking your router…');
// A game the panel can't try itself: it only needs this home's address, and then a friend tries it.
async function askFriend() {
  try { if (!far.address && !far.outside) await loadFar({ do: 'check' }); } catch (error) { guideWhy = error.message; return failed(error); }
  if (guideNow || joinNow === 'play') guide('ask');
}
const worked = async () => { try { await loadFar({ do: 'worked' }); guide('works'); } catch (error) { failed(error); } };
// A new owner is asked once, on the overview, because it's what most people make a server for.
function drawAskFar() { $('askFar').hidden = !last || last.friends !== 'ask' || last.status !== 'online' || view !== 'main' || !$('nobody').hidden; }
$('askFarYes').onclick = async () => {
  try { await api('/api/' + current + '/far', { do: 'home', on: false }); last.friends = 'no'; drawAskFar(); } catch (error) { return failed(error); }
  await openJoin('play');
  if (!far || farOf !== current) await loadFar();
  if (far && $('farRow').hidden) startGuide();
};
$('askFarNo').onclick = () => spin($('askFarNo'), async () => {
  try { await api('/api/' + current + '/far', { do: 'home', on: true }); last.friends = 'home'; farOf = ''; drawAskFar(); toast('okay. it\'s under "invite friends" if you change your mind'); } catch (error) { failed(error); }
});
$('ownGo').onclick = () => { if (far) { ownTyped = ''; guide(far.router && far.router.shared ? 'shared' : 'own'); } };
$('farCopy').onclick = () => copyText('farAddress', $('farCopy'));
$('joinCopy').onclick = () => copyText('joinAddress', $('joinCopy'));
$('sendCopy').onclick = async () => {
  try { await navigator.clipboard.writeText($('sendText').textContent); toast('copied. paste it in a chat with your friends'); ticked($('sendCopy')); } catch { showProblem('copy didn\'t work here. select the message and copy it by hand.'); }
};
$('joinPortCopy').onclick = () => copyText('joinPort', $('joinPortCopy'));

let peopleWait = false;  // the list changed while the menu of someone in it was open
function drawWaiting(from) {
  if (!peopleWait || !roster || roster.id !== current || !last) return;
  if (from.classList.contains('busy')) return setTimeout(drawWaiting, 700, from);  // what was picked is still being done, and its wheel is on those dots
  const back = document.activeElement === from && from.getAttribute('aria-label');
  drawPeople(roster);
  const now = back && [...$('people').querySelectorAll('.dots')].find((one) => one.getAttribute('aria-label') === back);
  if (now) now.focus({ preventScroll: true });
}
function drawPeople(data) {
  // Rows that move or go under an open menu would close it, or leave it next to someone else. So they wait until it's closed.
  if (menu && $('people').contains(menu.from) && peopleOf === current && last.status === 'online') { roster = { ...data, id: current }; peopleWait = true; return; }
  peopleWait = false;
  came($('playersHome'));
  roster = { ...data, id: current };
  peopleOf = current;
  if (person) drawPerson();
  $('allowNote').hidden = Boolean(last.files) || document.body.dataset.role === 'viewer';
  drawJoin(data.join);
  const kinds = data.pictures || { faces: true, clothes: true };
  $('lookBox').hidden = kinds.faces && kinds.clothes;
  setText('lookTitle', kinds.faces ? 'clothes' : 'faces and clothes');
  setText('lookWhat', kinds.faces ? 'see what everyone is wearing too: their clothes, hats, glasses and bags. the panel needs the game\'s pictures of those once, from the same folder as before.' :
    'show everyone the way they look in the game, and what they\'re wearing. the panel draws them with zomboid\'s own pictures, so it needs those from your copy of the game, once.');
  const on = last.status === 'online', here = on && last.players ? last.players : { names: [], ids: {} };
  const people = data.players.map((p) => ({ ...p, here: here.names.includes(p.name) }));
  for (const name of here.names) if (!people.some((p) => p.name === name)) people.push({ name, id: here.ids[name], here: true });
  people.sort((a, b) => b.here - a.here || (b.seen || 0) - (a.seen || 0) || a.name.localeCompare(b.name));
  // One row: the face, the name with what's known under it, and the buttons.
  const draw = (p, facts, choices) => {
    const row = make('div', p.id ? 'item opens' : 'item'), text = make('div'), buttons = make('div', 'buttons');
    const name = make(p.id ? 'button' : 'div', p.id ? 'plain title name' : 'title name', p.name);
    if (p.id) { name.type = 'button'; name.onclick = () => openPerson(p.name); }
    if (chief(p)) name.append(badge(chief(p)));
    const line = make('small'), said = facts.filter((one) => one && one.length);
    line.append(...said.flatMap((one, i) => (i ? [', ', ...[one].flat()] : [one].flat())));
    text.append(name, line);
    buttons.append(...choices());
    for (const button of buttons.children) button.disabled = !on;
    const tile = face(p.name, p.id);
    row.append(tile, text, buttons);
    return row;
  };
  const go = (p, what, button) => tellServer({ do: what, name: p.name }, button);
  const listed = people.filter((p) => p.listed), banned = people.filter((p) => p.banned), played = people.filter((p) => !p.banned && (p.here || p.seen || p.op || p.played));

  $('peopleNote').hidden = on || document.body.dataset.role === 'viewer';
  $('peopleNote').textContent = 'while the server is off, you can only turn the whitelist on or off here.';
  $('people').replaceChildren(...(played.length ? played.map((p) => draw(p, [seen(p, p.here), data.whitelist && !p.listed && 'not on the whitelist'], () => {
    const more = dots('Options for ' + p.name, () => choicesFor(p, data.whitelist, more));
    return [more];
  })) : [make('p', '', 'nobody has played here yet. press "invite friends" at the top, and send them the message.')]));

  setText('peopleSum', here.names.length ? here.names.length + ' online' : '');
  $('bannedMore').hidden = !banned.length;
  if (!banned.length) $('banned').hidden = true;
  $('bannedMore').setAttribute('aria-expanded', String(!$('banned').hidden));
  $('bannedMore').textContent = banned.length + (banned.length === 1 ? ' banned player' : ' banned players');
  $('banned').replaceChildren(...banned.map((p) => draw(p, [p.reason && !p.reason.startsWith('Banned by an operator') ? 'reason: ' + p.reason : seen(p, p.here)], () =>
    [link('unban', 'Unban ' + p.name, (button) => askUnban(p, () => go(p, 'unban', button)))])));
  scrolls($('banned'), current);

  $('listed').replaceChildren(...listed.map((p) => draw(p, [p.banned ? 'banned, so they still can\'t join' : !p.here && !p.seen && 'hasn\'t joined yet'], () =>
    [link('remove', 'Remove ' + p.name + ' from the whitelist', (button) => ask('remove ' + p.name + ' from the whitelist?' + (data.whitelist ? p.op ? ' they help run the server, so they can still join.' : (p.here ? ' they\'re playing now, and leave right away.' : '') + ' they can\'t join until you add them again.' : ' it\'s off right now, so this only matters once you turn it on.'), 'remove player', () => go(p, 'disallow', button), true))])));
  const many = listed.length === 1 ? '1 player' : listed.length + ' players';
  setText('listText', data.whitelist ? listed.length ? 'on. ' + many + ' can join.' : 'on, so nobody can join yet. add yourself and your friends.' : 'off. anyone with the address can join.');
  $('listed').classList.toggle('off', !data.whitelist);
  $('listToggle').checked = data.whitelist;
  $('allow').disabled = !on;
  $('listToggle').disabled = !on && !['offline', 'crashed'].includes(last.status);
  $('listToggle').onchange = () => {
    $('listToggle').checked = data.whitelist;  // it moves once it's true
    if (data.whitelist) ask('turn off the whitelist? anyone with the address can join then. the list itself is kept.', 'turn off whitelist', () => tellServer({ do: 'whitelist-off' }, $('listToggle')));
    else ask('turn on the whitelist? only the ' + many + ' on it can join then.' + (listed.length ? '' : ' that\'s nobody yet, so add yourself first.'), 'turn on whitelist', () => tellServer({ do: 'whitelist-on' }, $('listToggle')));
  };
}
$('allowForm').onsubmit = (event) => {
  event.preventDefault();
  tellServer({ do: 'allow', name: $('allowName').value.trim() }, $('allow'));
};

async function loadExtras() {
  const id = current;
  try {
    const data = await files({ op: 'extras' });
    if (id === current && last) drawExtras(data);
  } catch (error) { if (id === current) { failed(error); stuck($('modsPage'), () => showView('mods')); } }
}

// One button to check, and then download what was found. The downloads go in with the button at the bottom, with the other waiting
// changes, which then says so. "fetching" is while something downloads.
let next = { does: 'check', hashes: [] }, fetching = false;
function updateButton() {
  const button = $('checkUpdates'), count = next.hashes.length;
  $('checkAgain').hidden = next.does === 'check';
  button.disabled = fetching || (working && next.does !== 'check');
  if (button.classList.contains('busy')) return;  // its words say what it's doing
  button.classList.toggle('solid', next.does === 'download');
  setText('checkUpdates', { check: 'check for updates', download: count === 1 ? 'download update' : 'download ' + count + ' updates' }[next.does]);
}

async function getUpdates(hashes, button) {
  showProblem('');
  if (fetching) return;
  if (extras.items) return spin(button, async () => {  // zomboid's come in one go, with a progress bar
    try { drawExtras(await api('/api/' + current + '/updates', { op: 'get', ids: hashes })); await refresh(); } catch (error) { failed(error); }
  }, 'getting started…');
  fetching = true;
  updateButton();
  toast(hashes.length === 1 ? 'downloading the update' : 'downloading ' + hashes.length + ' updates', 'wait');
  const problems = [], id = current;
  let signedOut = false;
  await spin(button, async () => {
    for (const [i, hash] of hashes.entries()) {
      button.textContent = hashes.length === 1 ? 'downloading…' : 'downloading ' + (i + 1) + ' of ' + hashes.length + '…';
      try {
        const data = await api('/api/' + id + '/updates', { op: 'get', hash });
        if (id === current) drawExtras(data);
      }
      catch (error) {
        signedOut = error.status === 401;
        if (signedOut) break;
        problems.push(error.message);
      }
    }
  });
  fetching = false;
  updateButton();
  if (signedOut) return showLogin();
  if (problems.length) { await loadExtras(); showProblem(problems.join(' ')); }
  else toast(hashes.length === 1 ? '1 update downloaded. it goes in at the restart' : hashes.length + ' updates downloaded. they go in at the restart');
}

async function checkUpdates(button) {
  showProblem('');
  if (button.classList.contains('busy')) return;
  if (button === $('checkUpdates')) button.textContent = 'checking…';
  const id = current;
  try {
    const data = await spin(button, () => api('/api/' + id + '/updates', { op: 'check' }));
    if (id !== current || !last) return;  // another server was picked meanwhile, or you signed out
    drawExtras(data);
    toast(news.text, news.found ? 'new' : 'on');
  } catch (error) { failed(error); }
  updateButton();
}
$('checkAgain').onclick = () => checkUpdates($('checkAgain'));
$('checkUpdates').onclick = () => {
  if (next.does === 'download') getUpdates(next.hashes, $('checkUpdates'));
  else checkUpdates($('checkUpdates'));
};

let lastStep = null;
let jobOpen = false, jobShown = '', jobLeft = 0;  // the steps are unfolded; which job is on screen, and how many seconds until it closes by itself
const finished = (step) => ['ready', 'done', 'failed'].includes(step);
const jobKey = (data) => data.time + data.step;
const closedJob = (data) => { if (data) localStorage.setItem('closedJob:' + current, jobKey(data)); return localStorage.getItem('closedJob:' + current); };  // for each server its own
function closeJob() { closedJob(job); $('job').hidden = true; }
// Good news goes away by itself, once there was time to read it. Something that went wrong, or that you have to look at, stays until it's closed.
const staysOpen = (data) => data.step === 'failed' || Boolean(data.look);
const readingTime = (text) => Math.min(20, Math.round(7 + text.length / 15));
const canPoint = matchMedia('(hover:hover)');  // on a phone, what you pressed last counts as pointed at
function jobClock() {
  const box = $('job');
  if (box.hidden || !job || !finished(job.step) || staysOpen(job) || asleep()) return;
  if ((canPoint.matches && box.matches(':hover')) || box.querySelector(':focus-visible')) { jobLeft = Math.max(jobLeft, 3); return; }  // you're still at it
  if (--jobLeft <= 0) closeJob();
}
setInterval(jobClock, 1000);
let job = null, movingSince = 0, ahead = 0;  // ahead: how far the server's clock is in front of this one
function drawJob(data) {
  const clocks = last.now - Date.now();
  if (Math.abs(clocks - ahead) > 1500) ahead = clocks;  // an answer that took a little longer isn't another time, or the progress would go back and forth
  const moving = ['starting', 'stopping'].includes(last.status) ? last.status : null;  // a plain start, stop or restart
  if (!moving) movingSince = 0; else if (!movingSince) movingSince = last.now;
  if (moving && data && data.step === 'done') closedJob(data);  // it's old news once the server stops or starts again
  job = moving && !(data && !['ready', 'done', 'failed'].includes(data.step)) ? { step: 'moving', time: last.now, steps: [{ id: moving, label: 'the server is ' + moving, state: 'now', began: movingSince, expect: last.usual && last.usual[moving] }] } : data;
  const step = job ? job.step : null;
  const text = {
    download: 'the server isn\'t touched by this.',
    ready: 'everything is downloaded. look it over under "game", then restart when it suits you.',
    backup: 'the server stays online during the backup.' + (job && job.alone ? '' : ' if anything goes wrong, it stops before touching your server.'),
    test: job && job.paused ? 'the server is off during the test, because there isn\'t enough memory for both.' : 'this is only a copy. the real server is still online and untouched.',
    warning: 'players see a countdown ' + (last.files ? 'in chat.' : 'on their screen.'),
    swap: 'a copy of the world is set aside first, so everything can go back.',
    restart: 'the server is offline for a moment.',
    starting: 'almost there.',
    undo: 'the server didn\'t come back with the changes.',
    moving: 'this usually takes less than a minute.',
    restore: 'the backup is checked first. then the server goes offline while it\'s put in place.',
    stop: 'the world is saved first.',
    done: job && job.done || 'the changes are in and the server is back online.',
    failed: job && job.error,
  }[step];
  working = Boolean(job) && !finished(step);
  const key = job ? working ? 'working' : jobKey(job) : '';
  if (key !== jobShown) { jobShown = key; jobLeft = readingTime(text || ''); jobOpen = false; }
  const old = !job || (finished(step) && (closedJob() === jobKey(job) || (!staysOpen(job) && last.now - job.ended > 600000))) ||
    (step === 'ready' && extras && !waiting(extras));
  const forge = !old && step === 'failed' && Boolean(job.forge) && owner();
  $('job').hidden = old || !text;
  $('jobForge').hidden = !forge;
  drawForge(forge);
  if ($('jobText').textContent !== (text || '')) $('jobText').textContent = text || '';
  $('job').className = 'notice glass job ' + (job && job.cancelled ? 'quiet' : finished(step) ? step : step === 'undo' ? '' : 'quiet');
  $('jobClose').hidden = working;
  $('jobCancel').hidden = step !== 'warning';
  hold();
  drawSteps();
  if (step !== lastStep) { lastStep = step; if (hasMods(last) && owner()) loadExtras(); }
  sayDownload(step);
}
// A job that only downloads, like mods or a new version of the game: orange when it begins, green when it's all there. The others say
// how they went on their card, and so does a download that went wrong.
let downloadOf = '';  // the server that's getting something
function sayDownload(step) {
  const going = step === 'download' && job.steps.length === 1;
  if (going && !downloadOf) {
    downloadOf = current;
    if (last.now - job.time < 15000) toast('downloading', 'wait');  // not when someone only opens the page halfway
  } else if (!going && downloadOf === current) {
    downloadOf = '';
    if (step === 'ready') toast('download finished');
  }
}

const span = (s) => { s = Math.max(0, Math.round(s)); return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0'); };

// How much of a step is done. A test copy and a download are measured, and the others go by the clock. That slows down at the end, so it never
// stands still, and there's always a bit left until the step is really done. Before a step has run twice its pace is rough, so it slows down sooner.
function stepPart(step, now) {
  if (typeof step.percent === 'number') return step.percent / 100;
  const late = ['copy', 'download'].includes(step.id) ? 3 : 0;  // the measuring starts a moment later, and then it shouldn't have to go back
  const p = Math.max(0, (now - step.began) / 1000 - late) / (step.expect || step.pace || 30);
  if (!step.expect) return 0.9 * (1 - Math.exp(-p));
  return p < 0.8 ? p : 0.95 - 0.15 * Math.exp((0.8 - p) / 0.15);
}
// A step that's done fills its bar before the bar goes.
function fillUp(way, row) {
  const bar = way.firstChild;
  way.classList.add('full');
  row.append(way);
  requestAnimationFrame(() => requestAnimationFrame(() => { bar.value = 100; }));  // it has to be drawn in its new place first
  setTimeout(() => way.remove(), 700);
}
// The rows are kept and updated in place, so the spinner and bar move smoothly.
function drawSteps() {
  drawShort();
  $('steps').hidden = !jobOpen;
  $('jobText').hidden = !(jobOpen && working) && !(job && job.step === 'failed');
  $('jobShort').setAttribute('aria-expanded', String(jobOpen));
  if (!jobOpen) return;
  const steps = (job && job.steps) || [], list = $('steps'), now = Date.now() + ahead;
  while (list.children.length > steps.length) list.lastChild.remove();
  steps.forEach((step, i) => {
    let row = list.children[i];
    if (!row || row.dataset.key !== step.id + step.state) {
      const fresh = make('li', step.state), mark = make('span', 'mark');
      fresh.dataset.key = step.id + step.state;
      if (step.state === 'now') { mark.append(make('i', 'spin')); fresh.setAttribute('aria-current', 'step'); }
      else mark.textContent = { done: '\u2713', failed: '\u2715' }[step.state] || '\u25cb';
      fresh.append(mark, make('span', '', step.label), make('time'));
      if (step.state === 'now') { const way = make('span', 'way'), bar = make('progress'); bar.max = 100; bar.setAttribute('aria-label', step.label); way.append(bar); fresh.append(way, make('small')); }
      const way = step.state === 'done' && row && row.dataset.key === step.id + 'now' && row.querySelector('.way');
      if (row) row.replaceWith(fresh); else list.append(fresh);
      if (way) fillUp(way, fresh);
      if (step.state === 'now') inStep(fresh);
      row = fresh;
    }
    const time = row.querySelector('time');
    if (step.state === 'todo') time.textContent = step.expect ? 'about ' + span(step.expect) : '';
    else if (step.state !== 'now') time.textContent = span(step.seconds);
    else {
      const passed = (now - step.began) / 1000, measured = typeof step.percent === 'number', coming = measured && step.id === 'download';
      // Only a download says its percentage: how long one takes can't be told beforehand. Every other step says its time, so they all look the same.
      time.textContent = span(passed) + (coming || !step.expect ? '' : ' of about ' + span(step.expect));
      row.querySelector('progress').value = stepPart(step, now) * 100;
      row.querySelector('small').textContent = [coming ? step.percent + '%' : '', step.detail || '', step.expect && passed > step.expect * 2 + 30 && !coming ? 'taking longer than usual, but still working.' : ''].filter(Boolean).join(', ');
    }
  });
}
// The part of the circle that breathes reaches to the end of this step, and the solid part slowly fills it. When the step is done, the solid part
// first runs to that end, and from there the next step's part starts. Until then nothing of the next step shows: "from" is where it begins.
let ringStep = null, ringRest = 0, ringNext = null;
function drawRing(step, from, done, end) {
  const ring = $('ring'), now = $('ringNow'), moved = ringStep !== null && step !== ringStep, reach = (circle, to) => { circle.style.strokeDasharray = Math.max(0, to).toFixed(2) + ' 100'; };
  ringStep = step;
  ringNext = () => {
    reach(ring, done);
    ring.style.opacity = done < 0.05 ? 0 : 1;  // its round ends would be a dot
    now.classList.toggle('on', end > done);
    if (end > done) reach(now, end);
  };
  if (moved) {
    ring.classList.add('quick');
    reach(ring, from);
    ring.style.opacity = from ? 1 : 0;
    reach(now, from);
    clearTimeout(ringRest);
    ringRest = setTimeout(() => {
      ringRest = 0;
      ring.classList.remove('quick');
      now.classList.remove('on');  // it's all under the solid part now, so it can begin its breath again, at its brightest, and grow out from there
      void now.getBoundingClientRect();
      ringNext();
    }, 500);
  } else if (!ringRest) ringNext();
}
// One circle for the whole job. Pressing it unfolds the list. Each step gets as much of it as it usually takes. Before
// it has run twice nobody knows that: then it gets an average part, and the line doesn't say how long it still takes.
function drawShort() {
  const steps = (job && job.steps) || [], at = steps.findIndex((s) => s.state === 'now'), step = steps[at];
  if (job && finished(job.step)) {
    drawRing('', 100, 100, 100);
    $('jobShort').querySelector('svg').classList.remove('turning');
    setText('jobStep', { ready: 'ready to restart', done: job.cancelled ? 'cancelled' : 'all done', failed: 'that didn\'t work' }[job.step]);
    setText('jobLeft', job.step === 'failed' ? steps.length ? 'press to see how far it got' : '' : $('jobText').textContent);
    return;
  }
  if (!step) return setText('jobStep', 'getting started');
  const passed = (Date.now() + ahead - step.began) / 1000, single = steps.length === 1 && typeof step.percent !== 'number';
  const measured = typeof step.percent === 'number', turning = job.step === 'moving';
  const part = stepPart(step, Date.now() + ahead), add = (some) => some.reduce((sum, s) => sum + (s.expect || even), 0);
  const known = steps.filter((s) => s.expect), even = known.length ? known.reduce((sum, s) => sum + s.expect, 0) / known.length : 1;
  const total = add(steps), from = add(steps.slice(0, at)), full = add([step]), share = (some) => some / total * 100, rest = measured ? step.expect * (1 - part) : Math.max(0, step.expect - passed);
  const left = steps.slice(at).every((s) => s.expect) ? rest + add(steps.slice(at + 1)) : null;
  if (turning) drawRing(step.id, 25, 25, 25); else drawRing(step.id, share(from), share(from + part * full), share(from + full));
  $('jobShort').querySelector('svg').classList.toggle('turning', turning);
  setText('jobStep', (single ? '' : 'step ' + (at + 1) + ' of ' + steps.length + ': ') + step.label);
  setText('jobLeft', span(passed) + ' so far' + (measured && step.id === 'download' ? ', ' + step.percent + '%' : left === null ? '' : left > 10 ? ', about ' + (left > 90 ? Math.round(left / 60) + ' minutes' : Math.ceil(left / 10) * 10 + ' seconds') + ' left' : ', almost done'));
}
function setText(id, text) { if ($(id).textContent !== text) $(id).textContent = text; }  // so screen readers hear it once
$('jobShort').onclick = () => { jobOpen = !jobOpen; jobLeft = Math.max(jobLeft, jobOpen ? 30 : 5); drawSteps(); };
$('jobClose').onclick = closeJob;
$('jobCancel').onclick = () => spin($('jobCancel'), () => { power = null; return act('cancel'); }, 'cancelling…');
setInterval(() => { if (!sliding && job && working && !$('job').hidden && $('offline').hidden) drawSteps(); }, 1000);

let working = false;
const waiting = (data) => data.pending.length > 0 || Boolean(data.next);
function hold() {
  const stuck = Boolean(extras && extras.problems.length), off = Boolean(last) && ['offline', 'crashed'].includes(last.status);
  $('pending').hidden = working || !extras || !waiting(extras) || view !== 'mods';
  $('fixes').hidden = !extras || working || ($('problems').hidden && $('packProblems').hidden);
  setText('pendingRestart', off ? 'apply and start' : 'apply and restart');
  $('pendingRestart').disabled = working || stuck;
  $('pendingRestart').hidden = stuck;
  $('pendingFix').hidden = !stuck;
  for (const button of [$('pendingClear'), $('upgrade'), $('mode'), $('undo'), ...$('problems').querySelectorAll('button'), ...$('packProblems').querySelectorAll('button')]) button.disabled = working;
  for (const button of [$('addMods'), $('addDatapacks'), $('addPlugins'), $('linkAdd'), $('findFile'), $('addModpacks')]) button.disabled = (working && !job.alone && job.step !== 'moving') || button.classList.contains('busy');
  if (extras) updateButton();
}
function showFixes() {
  $('fixes').scrollIntoView({ behavior: calm.matches ? 'auto' : 'smooth', block: 'center' });
  $('fixesTitle').focus({ preventScroll: true });
}
$('pendingFix').onclick = showFixes;
// The bar at the bottom: how many changes wait, what they are, and what happens when they go in. It floats, so it's there wherever you made one.
const DID = { add: 'added', remove: 'removed', on: 'enabled', off: 'disabled', change: 'changed', update: 'updated', order: 'changed' };
// Up to two by name, and more as how many of each: "3 added, 1 disabled".
function saidChanges(all) {
  if (all.length < 3) return all.map(([name, does]) => name + ' ' + (DID[does] || 'changed')).join(', ');
  const many = {};
  for (const [, does] of all) many[DID[does] || 'changed'] = (many[DID[does] || 'changed'] || 0) + 1;
  return Object.entries(many).map(([does, n]) => n + ' ' + does).join(', ');
}
// One change is named in full, so a press by accident is clear right away.
function drawPending(many, what, more, only) {
  setText('pendingTitle', only ? only[0] + ' will be ' + (DID[only[1]] || 'changed') : count(many, 'change') + ' waiting');
  setText('pendingText', (only ? 'at the next restart' : what) + '. ' + (extras.problems.length ? 'something has to be solved first.' : more));
}

const count = (n, one, many) => n + ' ' + (n === 1 ? one : many || one + 's');
// What kind of server it is, in the words of the page that builds one.
const MODES = { modded: 'fabric', neoforge: 'neoforge', forge: 'forge', datapacks: 'vanilla', plain: 'plain vanilla', paper: 'paper' }, STEAM_MODES = { modded: 'with mods', maps: 'only maps', plain: 'vanilla' };
const MODE_CHOICES = { modded: 'fabric, for mods', neoforge: 'neoforge, for mods', forge: 'forge, for mods', datapacks: 'vanilla, with datapacks', plain: 'plain vanilla, without datapacks' };
const MODE_SAID = { modded: 'with mods', neoforge: 'with neoforge mods', forge: 'with forge mods', maps: 'with only maps', datapacks: 'with only datapacks', plain: 'without mods', paper: 'on paper' };
const MODE_NOTES = { modded: 'runs mods and datapacks.', neoforge: 'runs mods and datapacks.', forge: 'runs mods and datapacks.', datapacks: 'runs datapacks, and no mods.', plain: 'just the game, without mods or datapacks.', paper: 'runs plugins and datapacks. friends join with the normal game.' };
// Whose mods there are for one Minecraft version. Forge goes back the furthest, Fabric began with 1.14, and NeoForge left Forge at 1.20.2.
const LOADERS = { modded: 'fabric', neoforge: 'neoforge', forge: 'forge' };
const since = (game, first) => { const [a, b] = [game, first].map((v) => v.split('.').map(Number)), at = [0, 1, 2].find((i) => (a[i] || 0) !== (b[i] || 0)); return at === undefined || (a[at] || 0) > (b[at] || 0); };
const loadersFor = (game) => ['modded', 'neoforge', 'forge'].filter((mode) => since(game, { modded: '1.14', neoforge: '1.20.2', forge: '1.0' }[mode]));
const ADDONS = ['mods', 'datapacks', 'plugins'];
const ADD_BUTTONS = { modpacks: 'addModpacks', mods: 'addMods', datapacks: 'addDatapacks', plugins: 'addPlugins' };
const isPaper = (data) => Boolean(data && data.setup && data.setup.mode === 'paper');

function prepare(request, button, label) {
  showProblem('');
  return spin(button, async () => {
    try { drawExtras(await api('/api/' + current + '/updates', { op: 'prepare', ...request })); await refresh(); } catch (error) { failed(error); }
  }, label);
}

// Mods made for one of these don't run on another. With mods turned off, the launcher says whose they are.
const whoseMods = (now) => (!now ? '' : LOADERS[now.mode] ? now.mode : (/^(neo)?forge(?=-)/.exec(now.launcher || '') || ['modded'])[0]);
function chooseMode(mode) {
  if (extras.items) return ask({
    plain: 'switch to vanilla, without mods or maps from the workshop? they stay installed, just not used. careful: things from those mods can disappear for good in the places people visit, also when you turn them back on later.' +
      (extras.maps.length ? ' the game also doesn\'t support taking maps out of a save, so it\'s safer to start a new one.' : ''),
    maps: 'switch to only maps? the mods that those maps need stay on. the others stay installed, just not used.' +
      (extras.next_mode === 'modded' ? ' careful: things from those can disappear for good in the places people visit, also when you turn them back on later.' : ''),
    modded: 'switch to playing with your mods and maps? anything you disabled one by one stays disabled.' }[mode], 'get it ready', () => change({ op: 'mode', to: mode }, $('modePick')));
  const lost = (kind) => extras[kind].filter((i) => i.on && (i.info.adds || []).length).map((i) => (i.info.name || i.file) + ' (' + i.info.adds.join(', ') + ')');
  const whose = whoseMods(extras.next || extras.setup);
  const other = Boolean(LOADERS[mode]) && mode !== whose, again = 'switch to ' + LOADERS[mode] + '? your mods and datapacks are used then. anything you disabled one by one stays disabled.';
  const swap = 'every mod gets its version for that, if there is one. mods without one are disabled. friends who play with mods have to switch too.';
  const mods = mode === whose ? [] : lost('mods'), packs = mode === 'plain' ? lost('datapacks') : [];
  const text = ({
    datapacks: 'switch to vanilla? your mods stay installed, just not used.',
    plain: 'switch to plain vanilla, without mods or datapacks? they stay installed, just not used. datapacks you had switched off with a command will be on again when you go back.',
  }[mode] || (other ? 'switch from ' + LOADERS[whose] + ' to ' + LOADERS[mode] + '? ' + swap : again)) + (mods.length ? ' careful: ' + mods.join(', ') + ' may have put things in your world. without the mod, minecraft deletes those for good as it loads each area.' : '') +
    (packs.length ? ' careful: ' + packs.join(', ') + ' shapes the land, so new areas would be made without it and may not line up.' : '') +
    ' nothing changes yet: this gets it ready, and then you choose when to restart.';
  ask(text, 'get it ready', () => prepare({ mode }, $('modePick')));
}

let modesShown = '';
function modeMenu(modes, mode, called = MODE_CHOICES) {
  const names = modes.map((id) => called[id]), key = modes.join() + names.join();
  if (key !== modesShown) { modesShown = key; $('mode').replaceChildren(...modes.map((id, i) => new Option(names[i], id))); }
  if (mode !== 'paper') $('mode').value = mode;
  $('mode').onchange = () => {
    const wanted = $('mode').value;
    $('mode').value = mode;  // it only changes once it's confirmed
    if (wanted !== mode) chooseMode(wanted);
  };
}
// A list in one of those boxes. The longer it is, the thinner its rows.
function fillList(list, rows) {
  list.style.setProperty('--tight', Math.min(1, Math.max(0, (rows.length - 5) / 15)));
  list.classList.add('thins');
  list.replaceChildren(...rows);
  scrolls(list, current);
}
function drawVersion(data) {
  const now = data.setup, next = data.next;
  $('versionText').textContent = now ? 'minecraft ' + now.version : 'unknown';
  $('versionMode').textContent = now ? MODES[now.mode] : 'unknown';
  $('versionNext').hidden = !next;
  const newBuild = next && now && next.mode === 'paper' && next.version === now.version;  // the same minecraft, paper's newer build
  $('versionNext').textContent = !next ? '' : next.pack && next.pack.name ? 'after the restart: ' + next.pack.name + ', on minecraft ' + next.version : newBuild ? 'after the restart: paper build ' + next.launcher.replace(/^.*-|\.jar$/g, '') : 'after the restart: minecraft ' + next.version + ', ' + MODE_SAID[next.mode] + (next.mode === 'neoforge' && /-beta-/.test(next.launcher || '') ? '. neoforge for this version is still a beta' : '');
  const mode = now && (next || now).mode;
  const pack = now && now.pack && now.pack.name ? now.pack : null;  // a world of its own without a modpack has no name there
  $('modePick').hidden = !now || now.mode === 'paper' || Boolean(pack || (next && next.swap));  // a paper server stays one, and a modpack decides for its world
  $('packNow').hidden = !pack;
  if (pack) {
    const page = make('a', '', pack.name + (pack.version ? ' ' + pack.version : ''));
    Object.assign(page, { href: pack.page, target: '_blank', rel: 'noopener noreferrer' });
    $('packNow').replaceChildren('this world is played with the modpack ', page, '. everyone who joins needs that same version of it.');
  }
  $('updateRow').hidden = Boolean(pack);
  modeMenu([...(now ? loadersFor((next || now).version) : []), 'datapacks', 'plain'], mode);
  $('modeNote').textContent = now && !pack ? MODE_NOTES[now.mode] : '';
  $('upgradeRow').hidden = !data.upgrade && !data.build;
  if (data.upgrade) {
    $('upgradeText').replaceChildren(make('div', 'title', 'minecraft ' + data.upgrade + (isPaper(data) ? ' is out on paper.' : ' is out.')), make('small', '', 'players need the same version as the server.'));
    $('upgrade').textContent = 'download ' + data.upgrade;
    $('upgrade').onclick = () => prepare({ version: data.upgrade }, $('upgrade'), 'getting it ready…');
  } else if (data.build) {
    // Paper's fixes for the same minecraft. Players don't need anything new.
    $('upgradeText').replaceChildren(make('div', 'title', 'paper build ' + data.build + ' is out.'), make('small', '', 'fixes for minecraft ' + (data.next || data.setup).version + '. players don\'t need anything new.'));
    $('upgrade').textContent = 'download build ' + data.build;
    $('upgrade').onclick = () => prepare({}, $('upgrade'), 'getting it ready…');
  }
  $('problems').hidden = !data.problems.length;
  $('problems').replaceChildren(...data.problems.map((p) => {
    const row = make('div', 'item'), buttons = make('div', 'buttons');
    row.append(make('div', '', p.text + '.'));
    if (p.id === 'fabricloader') buttons.append(link('get newer fabric', 'Get a newer Fabric', (button) => prepare({ fabric: true }, button)));
    else if (p.java) {
      const java = [8, 11, 17, 21, 25].find((n) => n >= p.java);
      if (java) buttons.append(link('use java ' + java, 'Run the server on Java ' + java, (button) => prepare({ op: 'java', java }, button)));
    } else if (p.kind === 'missing') buttons.append(link('add it', 'Add ' + p.id, (button) => addMissing(p.id, button)));
    buttons.append(link('leave this mod out', 'Leave out ' + p.file, (button) => change({ op: data.mods.some((m) => m.file === p.file) ? 'off' : 'cancel', kind: 'mods', file: p.file }, button)));
    row.append(buttons);
    return row;
  }));
}

// A task gets one window, over the page it belongs to: what it's about, the steps, and at the end what happened and what's next. Only one is
// open at a time. A question on top of it is still a window of its own. What can show up over any page comes along into the window, because
// a page under one can't be pressed.
const TASKS = { joinBox: () => showJoin(false), worldsRest: () => showWorlds(false), findBox: () => closeFind(), linkBox: () => closeLink(), modSetBox: () => leaveModSet(closeModSet), forgeBox: () => showTask($('forgeBox'), false) };
function showTask(box, on) {
  if (on === box.open) return;
  if (!on) { closeMenu(); carry(document.body); return box.close(); }
  for (const id in TASKS) if ($(id).open) $(id).close();
  unfinish(box);
  closeMenu();
  box.showModal();
  carry(box);
  box.querySelector('.sheet').scrollTop = 0;
  box.querySelector('h2').focus({ preventScroll: true });
}
function carry(to) { for (const id of ['drop', 'menu', 'problem', 'toast']) if ($(id).parentNode !== to) to.append($(id)); }
function closeTasks(all) {
  for (const id in TASKS) if ($(id).open) { if (all) showTask($(id), false); else TASKS[id](); }
}
for (const [id, leave] of Object.entries(TASKS)) {
  const box = $(id);
  let began = null;
  box.querySelector('.shut').onclick = leave;
  box.addEventListener('cancel', (event) => { if (event.target !== box) return; event.preventDefault(); leave(); });
  box.addEventListener('close', () => { if (!document.querySelector('.task[open]')) carry(document.body); });
  box.onpointerdown = (event) => { began = event.target; };
  box.addEventListener('click', (event) => { if (event.target === box && began === box && !(id === 'worldsRest' && !$('worldForm').hidden && $('worldName').value.trim())) leave(); });  // next to the window. not when a finger or a selection only ended there
}
// The last page of a task: a tick, what happened, and what you can do now.
function taskDone(box, title, text, buttons) {
  const page = make('div', 'task-done'), tick = $('wayTick').cloneNode(true), actions = make('div', 'actions');
  unfinish(box);
  tick.removeAttribute('id');
  tick.hidden = false;
  page.setAttribute('role', 'status');
  actions.append(...buttons);
  page.append(tick, make('h2', '', title), make('p', '', text), actions);
  box.querySelector('.sheet').append(page);
  box.classList.add('finished');
  buzz([10, 50, 10]);
  buttons[0].focus({ preventScroll: true });
}
function unfinish(box) { box.classList.remove('finished'); box.querySelector('.task-done')?.remove(); }

// The test start worked, but some datapacks or plugins had problems in the log.
function drawPackProblems(data) {
  const test = data.test, kind = test && test.plugins ? 'plugins' : 'datapacks', found = test && !test.ok && test.mark === data.mark && (test.packs || test.plugins);
  $('packProblems').hidden = !found;
  if (!found) return $('packProblems').replaceChildren();
  const rows = Object.entries(found).map(([file, texts]) => {
    const row = make('div', 'item'), text = make('div'), buttons = make('div', 'buttons');
    text.append(make('div', 'title name', file), ...texts.map((t) => make('small', 'warn', t)));
    const added = data.pending.some((c) => c.kind === kind && c.file === file && c.do === 'add');
    buttons.append(link(added ? 'keep it out' : 'disable', (added ? 'Keep out ' : 'Disable ') + file, (button) => change({ op: added ? 'cancel' : 'off', kind, file }, button)));
    row.append(text, buttons);
    return row;
  });
  const head = make('p', '', test.up ? 'minecraft starts, but the test found problems in these ' + kind + ':' : 'these datapacks stop minecraft from starting:');
  $('packProblems').replaceChildren(head, ...rows);
  if (test.up) $('packProblems').append(link('use them anyway', 'Use these ' + kind + ' anyway', (button) => change({ op: 'allow' }, button)));
}

function drawBehind(data) {
  const files = data.behind ? data.behind.files : [];
  $('behind').hidden = !files.length;
  if (files.length) $('behindText').textContent = files.length + (files.length === 1 ? ' datapack was' : ' datapacks were') + ' made for an older minecraft than ' + data.behind.game + ': ' + files.map((f) => f.slice(0, f.toLowerCase().lastIndexOf(' v'))).join(', ') + '.';
}

function bundleNote(result) {
  const count = (list, one, many) => list.length ? [list.length + ' ' + (list.length === 1 ? one : many)] : [];
  const parts = [...count(result.added, 'pack is new or newer and is waiting for a restart', 'packs are new or newer and are waiting for a restart'),
    ...count(result.same, 'is the same as what you have', 'are the same as what you have'), ...count(result.older, 'is older than yours, so it was skipped', 'are older than yours, so they were skipped')];
  return parts.join(', ') + '. your other datapacks stay as they are.';
}

async function addMissing(id, pressed) {
  showProblem('');
  for (const button of $('problems').querySelectorAll('button')) button.disabled = true;
  await spin(pressed, async () => {
    try { drawExtras(await api('/api/' + current + '/updates', { op: 'add', id })); } catch (error) { failed(error); hold(); }
  });
}

function change(request, button, label) {
  showProblem('');
  return spin(button, async () => {
    try { drawExtras(await files(request)); return true; } catch (error) { failed(error); }
  }, label);
}

// Three dots that open a small menu. There's one menu, and it moves to the dots that were pressed. Pressing anywhere else,
// escape, scrolling or picking something closes it.
const sheet = $('menu');
let menu = null;
function dots(label, choices) {
  const button = link('\u00b7\u00b7\u00b7', label, () => openMenu(button, choices()));
  button.className = 'plain dots';
  button.setAttribute('aria-haspopup', 'menu');
  button.setAttribute('aria-expanded', 'false');
  return button;
}
function openMenu(from, choices) {
  const again = menu && menu.from === from;
  closeMenu();
  if (again) return;
  menu = { from, at: scrollY };
  for (const choice of choices) {
    choice.classList.replace('pill', 'choice');
    choice.setAttribute('role', 'menuitem');
    choice.tabIndex = -1;
  }
  sheet.replaceChildren(...choices);
  sheet.hidden = false;
  from.setAttribute('aria-expanded', 'true');
  // Under the dots, or above them when there's no room. It grows out of them.
  const box = from.getBoundingClientRect(), wide = sheet.offsetWidth, tall = sheet.offsetHeight, { clientWidth, clientHeight } = document.documentElement;
  const left = Math.max(12, Math.min(clientWidth - wide - 12, box.right - wide)), above = box.bottom + 4 + tall > clientHeight - (small.matches ? 100 : 12) && box.top - tall > 70;
  sheet.style.left = left + 'px';
  sheet.style.top = (above ? box.top - tall - 4 : box.bottom + 4) + 'px';
  sheet.style.transformOrigin = box.left + box.width / 2 - left + 'px ' + (above ? '100%' : '0%');
  choices[0].focus({ preventScroll: true });
}
function closeMenu(back) {
  if (!menu) return;
  const { from } = menu;
  menu = null;
  sheet.hidden = true;
  from.setAttribute('aria-expanded', 'false');
  if (back) from.focus({ preventScroll: true });
  if (peopleWait) setTimeout(drawWaiting, 0, from);
}
sheet.addEventListener('click', (event) => { if (event.target.closest('.choice')) closeMenu(true); }, true);  // before the choice does its work, which may open a question
sheet.onkeydown = (event) => {
  const all = [...sheet.children], at = all.indexOf(document.activeElement), to = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: -1 }[event.key];
  if (event.key === 'Tab') closeMenu(true);
  else if (to === undefined) return;
  else all.at(to % all.length).focus();
  event.preventDefault();
};
document.addEventListener('pointerdown', (event) => { if (menu && !sheet.contains(event.target) && !menu.from.contains(event.target)) closeMenu(); });
document.addEventListener('keydown', (event) => { if (event.key === 'Escape' && menu) { event.preventDefault(); closeMenu(true); } });  // only the menu, and not the window under it
document.addEventListener('scroll', (event) => { if (menu && event.target.matches?.('.sheet,#configMain,#configHome,.scrolls')) closeMenu(); }, { capture: true, passive: true });
window.addEventListener('scroll', () => { if (menu && Math.abs(scrollY - menu.at) > 8) closeMenu(); }, { passive: true });
window.addEventListener('resize', () => closeMenu());

// Where the name of a mod, plugin or datapack leads to: its page on Modrinth, by the file's fingerprint, and null if it has none there.
// Vanilla Tweaks has one page for all its datapacks, and they're known by their file names.
const TWEAKS = 'https://vanillatweaks.net/picker/datapacks/', modPages = {};
let named = [];  // the names in the lists that don't lead anywhere yet
function leadTo(name, page) { if (page) Object.assign(name, { href: page, target: '_blank', rel: 'noopener noreferrer' }); }
function pageName(kind, info, words) {
  const name = make('a', '', words), page = modPages[info.sha512] || (kind === 'datapacks' && info.made ? TWEAKS : null);
  leadTo(name, page);
  if (!page && info.sha512 && !(info.sha512 in modPages)) named.push([name, info.sha512]);
  return name;
}
async function findPages() {
  if (!named.length) return;
  try { Object.assign(modPages, (await api('/api/' + current + '/updates', { op: 'pages' })).pages); } catch { return; }  // the next time the list is drawn, it asks again
  for (const [name, mark] of named) leadTo(name, modPages[mark]);
  named = named.filter(([, mark]) => !(mark in modPages));  // the list may have been drawn again meanwhile
}

let news = null;  // what the last check found, in a few words
function drawExtras(data) {
  came($('modsPage'));
  const steam = Boolean(data.items);  // zomboid's mods come from the steam workshop
  for (const box of ['workshopBox', 'mapsBox']) $(box).hidden = !steam;
  $('datapacksBox').hidden = steam;
  drawWorlds(data, steam);
  if (steam) return drawWorkshop(data);
  for (const kind of ADDONS) data[kind] = data[kind] || [];  // plugins came with 1.28
  extras = data;
  const waits = data.pending.length, going = data.pending.find((c) => c.kind === 'worlds'), files = waits - (going ? 1 : 0);
  const paper = isPaper(data), newBuild = paper && data.next && data.next.version === data.setup.version;
  const parts = [data.next && (newBuild ? 'paper build ' + data.next.launcher.replace(/^.*-|\.jar$/g, '') : 'minecraft ' + data.next.version + ', ' + MODE_SAID[data.next.mode]),
    files && saidChanges(data.pending.filter((c) => c.kind !== 'worlds' && !c.replaced).map((c) => [(c.info && c.info.name) || ((data[c.kind] || []).find((item) => item.file === c.file) || { info: {} }).info.name || c.file, c.do === 'add' && data.pending.some((old) => old.kind === c.kind && old.replaced === c.file) ? 'update' : c.do])), going && (going.do === 'new' ? 'a new world, ' : 'the switch to ') + going.file].filter(Boolean);
  const unlisted = (data.next && data.next.mode !== 'datapacks' && data.next.mode !== 'plain' && data.next.unlisted) || [];
  if (data.next && data.next.swap) parts.splice(0, 9, data.next.swap === 'new' ? (data.next.pack.name ? 'the modpack ' + data.next.pack.name + ', with its own new world' : 'a new world, ' + going.file + ', on minecraft ' + data.next.version + ', ' + MODE_SAID[data.next.mode]) : 'the world ' + going.file + ', with ' + (data.next.pack && data.next.pack.name ? 'the modpack ' + data.next.pack.name : 'the mods and settings it had'));
  drawVersion(data);
  drawPackProblems(data);
  drawBehind(data);
  const changes = data.next && data.next.swap ? 1 : data.pending.filter((c) => !c.replaced).length + (data.next ? 1 : 0);  // an update is the old file and the new one, and that's one change
  const single = changes === 1 && files && !data.next && data.pending.find((c) => !c.replaced);  // an update is there twice, and it's named after the new file
  const only = single && [(single.info && single.info.name) || ((data[single.kind] || []).find((item) => item.file === single.file) || { info: {} }).info.name || single.file, single.do === 'add' && data.pending.some((old) => old.kind === single.kind && old.replaced === single.file) ? 'update' : single.do];
  drawPending(changes, parts.join(', and '), (data.test && data.test.ok && data.test.mark === data.mark ? 'the test start passed.' : 'a backup and a test on a copy come first.') +
    (unlisted.length ? ' not marked for minecraft ' + data.next.version + ' yet: ' + unlisted.join(', ') + '. the test shows if it works anyway.' : ''), only);
  hold();
  const known = data.updates ? data.updates.files : {};
  const update = (item) => (item.on && item.info.sha512 && known[item.info.sha512]) || {};
  const free = (kind) => data[kind].filter((i) => update(i).state === 'update' && !data.pending.some((c) => c.kind === kind && c.file === i.file));
  const ready = ADDONS.flatMap(free);
  const updates = ready.length + (ready.length === 1 ? ' update available' : ' updates available'), behind = data.behind && data.behind.files.length;
  // Downloaded updates that wait for the restart: the new file says which old one it replaces.
  const here = data.pending.filter((c) => c.do === 'add' && data.pending.some((old) => old.kind === c.kind && old.replaced === c.file)).length;
  $('updateText').textContent = ready.length ? updates : here ? here + (here === 1 ? ' update downloaded' : ' updates downloaded') : !data.updates ? 'not checked yet' :
    data.upgrade || data.build ? 'your ' + (paper ? 'plugins' : 'mods') + ' and datapacks are up to date' : behind ? 'no updates available' : 'you\'re on the latest version';
  next = { does: ready.length ? 'download' : 'check', hashes: ready.map((i) => i.info.sha512) };
  updateButton();
  $('updateNote').textContent = data.updates ? 'checked ' + day(data.updates.time) + ', ' + clock(data.updates.time) + ', for minecraft ' + data.updates.game + '.' + (ready.length ? ' downloads wait here until you choose when to restart.' : here ? (here === 1 ? ' it goes in at the restart.' : ' they go in at the restart.') : '') : (paper ? 'plugins' : 'mods') + ' and datapacks are looked up on modrinth.';
  const found = [data.upgrade && 'minecraft ' + data.upgrade + ' is out', data.build && 'paper build ' + data.build + ' is out', ready.length && updates].filter(Boolean);
  news = data.setup && data.setup.pack && data.setup.pack.name ? { found: false, text: 'the modpack decides the versions in this world' } : { found: found.length > 0, text: found.length ? found.join(', and ') : $('updateText').textContent };
  $('undoRow').hidden = !data.undo;
  const gone = data.trash_all;
  $('modsCount').hidden = !changes;
  $('modsCount').textContent = changes;
  $('modsCount').setAttribute('aria-label', changes + ' waiting');
  drawTrash(data.trash, gone, 'file', (item) => item.file, 'removed and replaced files and worlds stay here until you empty it. a ' + (paper ? 'plugin' : 'mod') + ' you put back gets its settings back too.');
  const says = { add: 'will be added at the restart', remove: 'will be removed at the restart', on: 'will be enabled at the restart', off: 'will be disabled at the restart' };
  const mode = data.setup ? data.setup.mode : '', idles = data.mods.length > 0 && Boolean(data.setup) && !LOADERS[mode];
  $('modsNote').hidden = !idles;
  setText('modsNote', idles ? 'the server is ' + MODES[mode] + ' right now, so these aren\'t used. change the kind of server above to use them.' : '');
  $('mods').parentNode.classList.toggle('idles', idles);
  $('modsBox').hidden = paper;
  drawPacks(data, paper);
  $('pluginsBox').hidden = !paper;
  named = [];
  for (const kind of ADDONS) {
    const names = new Set(data[kind].map((item) => item.file));
    const added = data.pending.filter((c) => c.kind === kind && c.do === 'add' && !names.has(c.file)).map((c) => ({ file: c.file, on: true, info: c.info || {} }));
    const quiet = new Set();  // rows with nothing to do or decide
    const rows = inOrder(data[kind].concat(added)).map((item) => {
      const sets = (data.configs || []).filter((one) => one.of === item.file).map((one) => one.path);
      const wait = data.pending.find((c) => c.kind === kind && c.file === item.file);
      const row = make('div', 'item'), text = make('div'), buttons = make('div', 'buttons');
      const title = item.info.name || item.file;
      text.append(make('div', item.on ? 'title name' : 'title name off'));
      text.lastChild.append(pageName(kind, item.info, title + (item.info.version ? ' ' + item.info.version : '')));
      const game = item.info.made || item.info.game;  // a datapack says it in its file name, and a mod inside
      if (game) text.lastChild.append(make('i', 'made', 'for ' + (game === 'any' ? 'any version' : game)));
      if (wait) text.append(make('small', 'wait', wait.do === 'add' && names.has(item.file) ? 'will be replaced at the restart' : wait.replaced ? 'will be updated at the restart' : says[wait.do] + (wait.do === 'remove' && sets.length ? kind === 'plugins' ? ', with its settings and data' : ', with its settings' : '')));
      const found = update(item);
      if (!wait && found.state === 'update') {
        const line = make('small', 'new', 'update available: ' + found.version + (found.type === 'release' ? '' : ' (' + found.type + ')') + '. '), more = make('a', '', 'what changed');
        more.href = found.page;
        more.target = '_blank';
        more.rel = 'noopener noreferrer';
        more.setAttribute('aria-label', 'What changed in ' + title);
        line.append(more);  // the button above the list downloads it, with the rest
        text.append(line);
        if (found.needs.length) text.append(make('small', 'warn', 'also needs: ' + found.needs.join(', ')));
        if (found.clashes.length) text.append(make('small', 'warn', 'doesn\'t work with: ' + found.clashes.join(', ')));
      } else if (!wait && found.state === 'unknown' && !item.info.made) text.append(make('small', '', 'not found on modrinth. update it by hand.'));
      else if (!wait && found.state === 'none' && !item.info.made) text.append(make('small', '', 'nothing on modrinth for minecraft ' + data.updates.game + '.'));
      if (wait && !['on', 'off'].includes(wait.do)) buttons.append(link('cancel', 'Cancel the change to ' + title, (button) => change({ op: 'cancel', kind, file: item.file }, button), ' danger'));
      else {
        const will = wait ? wait.do === 'on' : item.on;
        buttons.append(onOff(title, will, (box) => change({ op: wait ? 'cancel' : will ? 'off' : 'on', kind, file: item.file }, box)));
        if (!wait) {
        const more = dots('More for ' + title, () => [
          ...(sets.length && kind !== 'datapacks' ? [link('settings', 'Settings of ' + title, () => { closeMenu(); openModSet('settings of ' + title, sets); })] : []),
          link('remove', 'Remove ' + title, () => change({ op: 'remove', kind, file: item.file }, more), ' danger')]);
        buttons.append(more);
        }
      }
      row.append(text, buttons);
      if (wait ? wait.do !== 'add' || names.has(item.file) : found.state !== 'update' || !item.on) quiet.add(row);  // only what's new or has an update comes first, so a row stays where it is when you change it
      return row;
    });
    tally(kind, data[kind].map((item) => { const wait = data.pending.find((c) => c.kind === kind && c.file === item.file); return wait && ['on', 'off'].includes(wait.do) ? wait.do === 'on' : item.on; }));
    listRows(kind, rows, quiet);
  }
  findPages();
  // Paper has settings of its own, which aren't from a plugin.
  const own = (data.configs || []).filter((one) => !one.of).map((one) => one.path);
  $('pluginsFiles').hidden = !own.length;
  $('pluginsFiles').onclick = () => openModSet('settings of paper', own);
}

function drawTrash(list, all, kind, title, about) {
  $('trashBox').hidden = !all.count;
  $('trashMore').textContent = count(all.count, kind) + ', ' + big(all.size);
  $('trashNote').textContent = about;
  $('trash').replaceChildren(...list.map((item) => {
    const row = make('div', 'item'), text = make('div');
    text.append(make('div', 'title name', title(item)), make('small', '', day(item.time) + ', ' + clock(item.time) + ', ' + big(item.size)));
    row.append(text, link('put back', 'Put back ' + title(item), (button) => change({ op: 'restore', kind: item.kind, id: item.id }, button)));
    return row;
  }));
  scrolls($('trash'), current);
}

// By name, with what's disabled at the end.
const titleOf = (item) => item.name || item.info.name || item.file;
const inOrder = (items) => [...items].sort((a, b) => b.on - a.on || titleOf(a).localeCompare(titleOf(b), 'en', { sensitivity: 'base', numeric: true }));

// A switch at the end of a row. It moves right away, and back if it couldn't be done. What it changes waits for the restart, so flipping it
// back only takes that back.
function onOff(title, on, action) {
  const box = overSwitch(make('input', 'switch-box'));
  box.type = 'checkbox';
  box.checked = on;
  box.setAttribute('role', 'switch');
  box.setAttribute('aria-label', title);
  if (switches && feels) box.setAttribute('switch', '');
  box.onchange = async () => { if (!(await action(box))) box.checked = on; };
  return box;
}
const SUMS = { mods: 'sumMods', plugins: 'sumPlugins', datapacks: 'sumDatapacks', workshop: 'sumWorkshop' };
function tally(kind, all) { const on = all.filter(Boolean).length; setText(SUMS[kind], !all.length ? '' : on === all.length ? on + ' enabled' : on + ' of ' + all.length + ' enabled'); }
const NONE = { mods: 'none yet. mods add new things to the game, or make it run better. press "add mods" to look through them.', datapacks: 'none yet. datapacks change small things in the game, and your friends don\'t have to install anything.',
  plugins: 'none yet. plugins add commands and features, and your friends don\'t have to install anything.', workshop: 'none yet. they come from the steam workshop, and your friends get them from steam by themselves.' };

// What is new or has an update comes first, so it's in sight before you scroll. "quiet" are the rows with nothing to do or decide.
function listRows(kind, rows, quiet) {
  const sorted = [...rows.filter((row) => !quiet.has(row)), ...rows.filter((row) => quiet.has(row))];
  $(kind).replaceChildren(...(sorted.length ? sorted : [make('p', '', NONE[kind])]));
  scrolls($(kind), current);
}

// ---------- worlds ----------

// The worlds of a Minecraft server, and the saves of a Zomboid one: the one that's played, the ones that wait, and a new one. Another one
// goes in at a restart, like the other changes, so there's always a backup first.
function drawWorlds(data, steam) {
  const list = data.worlds || [], word = steam ? 'save' : 'world', playing = list.find((one) => one.now);
  $('worldsBox').hidden = !data.worlds;
  const plan = $('worldsRest').dataset;
  plan.word = word;
  setText('worldsTitle', word);
  setText('worldNow', playing ? playing.name : 'none yet');
  $('worldNow').title = playing ? playing.name : '';
  $('worldsOpen').setAttribute('aria-label', 'Change ' + word);
  nameWorlds();
  setText('worldsHow', 'one is played at a time. the others are kept as they are, so you can always go back.');
  setText('worldNew', 'new ' + word);
  setText('worldFormHow', 'it\'s created at the next restart. the ' + word + ' you leave is kept.');
  setText('worldMake', 'create ' + word);
  $('worldName').placeholder = steam ? 'like summer camp' : 'like survival';
  $('worldName').setAttribute('aria-label', 'name of the ' + word);
  $('worldPacksLine').hidden = steam || !data.datapacks.length;
  setText('worldAbout', steam ? 'everyone starts over with a new character. it uses your maps and world settings as they are now, and the whitelist stays.' :
    'everyone starts over with nothing.' + (data.setup && data.setup.pack && data.setup.pack.name ? ' it uses the same modpack.' : ''));
  drawWorldGame(data, steam);
  const going = data.pending.find((c) => (steam ? c.do === 'world' : c.kind === 'worlds')), to = going && (steam ? going.name : going.file);
  const fresh = to && !list.some((one) => !one.now && one.name === to) ? [{ name: to, fresh: true }] : [];
  const others = list.filter((one) => !one.now).length;
  $('worldsNote').hidden = !to && !others;
  setText('worldsNote', to ? 'after the restart: ' + to : count(others, 'other ' + word) + ' kept');
  $('worldsNote').classList.toggle('wait', Boolean(to));
  $('worldOn').hidden = !playing;
  if (playing) { setText('worldOnName', playing.name); $('worldOnNote').dataset.more = (to ? ', until the restart' : '') + (playing.size > 0 ? ', ' + big(playing.size) : ''); }
  lightWorld();
  $('worlds').replaceChildren(...[...list.filter((one) => !one.now), ...fresh].map((one) => {
    const row = make('div', 'item'), text = make('div'), buttons = make('div', 'buttons'), waits = one.name === to;
    text.append(make('div', 'title name', one.name));
    if (one.hardcore) text.lastChild.append(make('i', 'made', 'hardcore'));
    if (waits) text.append(make('small', 'wait', one.fresh ? 'will be created at the restart, and then you play on it' : 'you switch to it at the restart'));
    else text.append(make('small', '', [one.played && 'last played ' + day(one.played), one.size > 0 && big(one.size), one.version && 'minecraft ' + one.version, one.pack && 'modpack: ' + one.pack].filter(Boolean).join(', ')));
    if (one.without && one.without.length) text.append(make('small', 'warn', 'it had mods that are disabled now: ' + one.without.slice(0, 5).join(', ') + (one.without.length > 5 ? ' and more' : '') + '. what came from those is gone if you switch to it without them.'));
    if (waits) buttons.append(link('cancel', 'Cancel going to ' + one.name, (button) => change(steam ? { op: 'cancel', id: 'world' } : { op: 'cancel', kind: 'worlds', file: one.name }, button), ' danger'));
    else {
      const go = make('button', 'btn small', 'switch'), more = dots('More for ' + one.name, () => [
        link('remove', 'Remove ' + one.name, () => change(steam ? { op: 'change', do: 'world-remove', id: one.id } : { op: 'world', do: 'remove', name: one.name }, more), ' danger')]);
      go.type = 'button';
      go.setAttribute('aria-label', 'Switch to ' + one.name);
      go.onclick = async () => { if (await change(steam ? { op: 'change', do: 'world-use', id: one.id } : { op: 'world', do: 'use', name: one.name }, go)) worldSet(one.name, false); };
      buttons.append(go, more);
    }
    row.append(text, buttons);
    return row;
  }));
}
// A new world can also be on another version, older ones too. It gets its own mods then, so nothing of the world you have changes.
let releases = [], releasing = false, gamesShown = '';
function drawWorldGame(data, steam) {
  $('worldGameLine').hidden = steam || !data.setup || data.setup.mode === 'paper';  // paper keeps its worlds in its own way
  if ($('worldGameLine').hidden) { $('worldKindLine').hidden = true; return; }
  const same = data.setup.version + ', like now', games = ['', ...releases], asking = releasing && !releases.length, key = [same, asking, ...releases].join();
  if (key !== gamesShown) {
    gamesShown = key;
    const had = $('worldGame').value;
    $('worldGame').replaceChildren(...games.map((game) => new Option(game || same, game)));
    if (asking) { $('worldGame').append(new Option('getting the other versions…', '-')); $('worldGame').lastChild.disabled = true; }
    $('worldGame').value = games.includes(had) ? had : '';
  }
  const game = $('worldGame').value;
  $('worldKindLine').hidden = !game;
  if (!game) return;
  const kinds = [...loadersFor(game), 'datapacks'];
  if ([...$('worldKind').options].map((one) => one.value).join() !== kinds.join()) {
    const had = $('worldKind').value;
    $('worldKind').replaceChildren(...kinds.map((mode) => new Option(LOADERS[mode] || 'no mods', mode)));
    $('worldKind').value = kinds.includes(had) ? had : kinds[0];
  }
  $('worldPacksLine').hidden = true;
  setText('worldFormHow', 'friends need minecraft ' + game + ' to join. it\'s created at the next restart, and the world you leave keeps its version and its mods.');
  setText('worldKindNote', $('worldKind').value === 'datapacks' ? '' : 'it starts without any, and you add them after the restart.');
}
async function getReleases() {
  const id = current;
  if (releases.length || $('worldGameLine').hidden) return;
  releasing = true;
  if (extras && !extras.items) drawWorlds(extras, false);
  try { ({ releases } = await api('/api/' + id + '/updates', { op: 'releases' })); } catch { /* without the list, it's the version you have */ }
  releasing = false;
  if (id === current && extras && !extras.items) drawWorlds(extras, false);
}
$('worldGame').onchange = $('worldKind').onchange = () => drawWorlds(extras, false);
// The world that's played has the server's own light, so it only says "playing now" while the server is on.
function lightWorld() {
  $('worldOnDot').className = $('dot').className;
  setText('worldOnNote', ($('dot').classList.contains('on') ? 'playing now' : 'the one you\'re on') + ($('worldOnNote').dataset.more || ''));
}
// One window with two pages: the worlds you have, and the form for a new one.
function nameWorlds() { const making = !$('worldForm').hidden, word = $('worldsRest').dataset.word || 'world'; setText('worldsPick', making ? 'new ' + word : word + 's'); }
function showWorlds(on) {
  if (on) showWorldForm(false);
  showTask($('worldsRest'), on);
}
$('worldsOpen').onclick = () => showWorlds(true);
// What opened can be under the bar, or below the window it's in.
function bringUp(box) {
  const inside = box.closest('.sheet'), low = inside ? inside.getBoundingClientRect() : { top: 0, bottom: innerHeight }, top = box.getBoundingClientRect().top, by = top - low.top - (low.bottom - low.top) * .35;
  if (!box.hidden && by > (low.bottom - low.top) * .2) (inside || window).scrollBy({ top: by, behavior: calm.matches ? 'auto' : 'smooth' });
}
function showWorldForm(on) {
  $('worldForm').hidden = !on;
  $('worldList').hidden = on;
  if (on) getReleases();
  else { $('worldGame').value = ''; $('worldName').value = $('worldSeed').value = ''; $('worldType').value = 'minecraft:normal'; $('worldHard').checked = false; $('worldPlaces').checked = true; $('worldKinds').hidden = true; $('worldMore').setAttribute('aria-expanded', 'false'); }
  $('worldMore').parentNode.hidden = Boolean(extras && extras.items);  // zomboid's own start is in its settings
  nameWorlds();
  $('worldsRest').querySelector('.sheet').scrollTop = 0;
}
$('worldMore').onclick = () => { const on = $('worldKinds').hidden; $('worldKinds').hidden = !on; $('worldMore').setAttribute('aria-expanded', String(on)); setText('worldMore', on ? 'fewer options' : 'more options'); };
$('worldNew').onclick = () => { showWorldForm(true); $('worldName').focus({ preventScroll: true }); };
$('worldBack').onclick = () => { showWorldForm(false); $('worldNew').focus({ preventScroll: true }); };
// It's chosen, but not there yet, and that's easy to miss. So the last page says when, and has the button for it.
function worldSet(name, fresh, going) {
  const playing = (extras.worlds || []).find((one) => one.now), now = make('button', 'btn solid', $('pendingRestart').textContent), later = make('button', 'btn', 'later'), done = make('button', 'btn solid', 'done');
  now.type = later.type = done.type = 'button';
  now.onclick = () => { showWorlds(false); applyChanges(); };
  later.onclick = done.onclick = () => showWorlds(false);
  taskDone($('worldsRest'), 'next up: ' + name, (going ? 'everything it needs is downloading. you see how far it is at the top of the page, and then you choose when to restart.' : (fresh ? 'it\'s created' : 'you switch to it') + ' when the server restarts.') +
    (playing ? ' ' + playing.name + ' is kept, so you can always go back.' : ''), going || extras.problems.length || $('pendingRestart').disabled ? [done] : [now, later]);
}
$('worldForm').onsubmit = async (event) => {
  event.preventDefault();
  const name = $('worldName').value.trim(), seed = $('worldSeed').value.trim(), game = $('worldGameLine').hidden ? '' : $('worldGame').value;
  if (game) {
    await prepare({ op: 'fresh', name, seed, version: game, mode: $('worldKind').value, ...($('worldType').value && { type: $('worldType').value }), hardcore: $('worldHard').checked, structures: $('worldPlaces').checked }, $('worldMake'), 'getting it ready…');
    if ($('forgeBox').open) return;
    if (working || (extras.next && extras.next.swap)) worldSet(name, true, working);
    return;
  }
  if (await change(extras.items ? { op: 'change', do: 'world-new', name, seed } : { op: 'world', do: 'new', name, seed, packs: $('worldPacks').checked, ...($('worldType').value && { type: $('worldType').value }), hardcore: $('worldHard').checked, structures: $('worldPlaces').checked }, $('worldMake'), 'getting it ready…')) worldSet(name, true);
};
folded.push(() => showWorlds(false));

// ---------- zomboid's mods and maps ----------

function workshopPicture(item) {
  const tile = make('span', 'face', (/[\p{L}\p{N}]/u.exec(item.name) || [item.name.slice(0, 1)])[0]);
  tile.setAttribute('aria-hidden', 'true');
  if (!item.picture) return tile;
  const picture = make('img', 'whole');
  picture.alt = '';
  picture.onload = () => tile.replaceChildren(picture);
  picture.src = '/api/' + current + '/picture?id=' + item.id;
  return tile;
}
function workshopPage(item, text) {
  const page = make('a', '', text);
  page.href = 'https://steamcommunity.com/sharedfiles/filedetails/?id=' + item.id;
  page.target = '_blank';
  page.rel = 'noopener noreferrer';
  return page;
}
// The one change there is: [its name, what happens to it]. 
function alone({ pending: [one], items }) {
  const name = one.name || (items.find((item) => item.id === one.id) || {}).name;
  return name ? [name, one.do] : null;
}
const alter = (button, what, label) => change({ op: 'change', ...what }, button, label);

function drawWorkshop(data) {
  extras = data;
  const updates = data.items.filter((item) => item.update && !item.wait), here = data.pending.filter((one) => one.do === 'update').length, changes = data.pending.length + (data.next ? 1 : 0), many = data.problems.length;
  $('packsBox').hidden = $('modsBox').hidden = $('pluginsBox').hidden = $('packProblems').hidden = $('behind').hidden = true;
  $('versionText').textContent = data.game.version ? 'zomboid ' + data.game.version : 'unknown until it starts';
  const turned = data.mode !== data.next_mode;
  $('versionMode').textContent = STEAM_MODES[data.mode];
  $('modePick').hidden = !data.items.length;
  modeMenu(data.modes, data.next_mode, STEAM_MODES);
  $('modeNote').textContent = !data.items.length ? 'there are no mods yet.' : data.mode === 'plain' ? 'just the game, without mods or maps from the workshop.' : data.mode === 'maps' ? 'your maps, with the mods they need.' : 'runs your mods and maps from the workshop.';
  $('versionNext').hidden = !data.next && !turned;
  $('versionNext').textContent = 'after the restart: ' + [data.next && 'the newest version of zomboid', turned && MODE_SAID[data.next_mode]].filter(Boolean).join(', ');
  $('upgradeRow').hidden = !data.upgrade;
  if (data.upgrade) {
    $('upgradeText').replaceChildren(make('div', 'title', 'a new version of zomboid is out.'), make('small', '', (data.upgrade.time ? 'from ' + day(data.upgrade.time * 1000) + '. ' : '') + 'players need the same version as the server, and steam updates theirs by itself.'));
    $('upgrade').textContent = 'download it';
    $('upgrade').onclick = () => prepare({}, $('upgrade'), 'getting it ready…');
  }
  $('problems').hidden = !many;
  $('problems').replaceChildren(...data.problems.map((p) => {
    const row = make('div', 'item'), buttons = make('div', 'buttons');
    row.append(make('div', '', p.text + '.'));
    if (p.kind === 'missing') buttons.append(p.from ? link('enable it', 'Enable ' + p.need, (button) => alter(button, data.items.some((item) => item.id === p.from && item.on) ? { do: 'mod', id: p.from, mod: p.need, on: true } : { do: 'on', id: p.from })) :
      link('find it', 'Find ' + p.need + ' on the workshop', () => window.open('https://steamcommunity.com/workshop/browse/?appid=108600&searchtext=' + encodeURIComponent(p.need), '_blank', 'noopener')));
    buttons.append(link('leave this mod out', 'Leave out ' + p.mod, (button) => alter(button, p.item ? { do: 'mod', id: p.item, mod: p.mod, on: false } : { do: 'leave', mod: p.mod })));
    row.append(buttons);
    return row;
  }));
  const going = data.pending.find((one) => one.do === 'world'), others = data.pending.length - (going ? 1 : 0), parts = [data.next && 'a new version of zomboid', others && saidChanges(data.pending.filter((one) => one.do !== 'world').map((one) => [one.name || (data.items.find((item) => item.id === one.id) || {}).name || 'a mod', one.do])), going && (data.worlds.some((one) => one.id && one.name === going.name) ? 'the switch to ' : 'a new save, ') + going.name].filter(Boolean);
  drawPending(changes, parts.join(', and '), 'a backup comes first.' + (updates.length ? ' the ' + (updates.length === 1 ? 'update' : 'updates') + ' that\'s out comes along, because zomboid always starts with the newest version.' : ''), changes === 1 && others && alone(data));
  hold();
  next = { does: updates.length ? 'download' : 'check', hashes: updates.map((item) => item.id) };
  updateButton();
  const found = [data.upgrade && 'a new version of zomboid is out', updates.length && count(updates.length, 'update') + ' available'].filter(Boolean);
  $('updateText').textContent = updates.length ? found[found.length - 1] : here ? count(here, 'update') + ' downloaded' : !data.updates ? 'not checked yet' : data.upgrade ? 'your mods are up to date' : 'you\'re on the latest version';
  $('updateNote').textContent = data.updates ? 'checked ' + day(data.updates.time) + ', ' + clock(data.updates.time) + '.' + (updates.length ? ' downloads wait here until you choose when to restart. until then, players with the new version may not get in.' : here ? (here === 1 ? ' it goes in at the restart.' : ' they go in at the restart.') : '') : 'the game and its mods are looked up on steam.';
  news = { found: found.length > 0, text: found.length ? found.join(', and ') : $('updateText').textContent };
  $('undoRow').hidden = !data.undo;
  $('modsCount').hidden = !changes;
  $('modsCount').textContent = changes;
  $('modsCount').setAttribute('aria-label', changes + ' waiting');
  const idles = data.items.length > 0 && data.mode !== 'modded';
  $('workshopNote').hidden = !idles;
  setText('workshopNote', !idles ? '' : data.mode === 'maps' ? 'only the maps, and what they need, are used right now. change the kind of server above to use the rest.' : 'the server is vanilla right now, so these aren\'t used. change the kind of server above to use them.');
  $('workshop').parentNode.classList.toggle('idles', idles);
  tally('workshop', data.items.map((item) => (['on', 'off'].includes(item.wait) ? item.wait === 'on' : item.on)));
  const waits = { add: 'will be added at the restart', remove: 'will be removed at the restart', on: 'will be enabled at the restart', off: 'will be disabled at the restart', change: 'will be changed at the restart', update: 'will be updated at the restart' }, quiet = new Set();
  listRows('workshop', inOrder(data.items).map((item) => {
    const row = make('div', 'item mod'), text = make('div'), buttons = make('div', 'buttons'), only = item.mods.length === 1 && item.mods[0];
    text.append(make('div', item.on ? 'title name' : 'title name off'));
    text.lastChild.append(workshopPage(item, item.name + (only && only.version && !item.name.includes(only.version) ? ' ' + only.version : '')));
    if (item.mods.length) text.lastChild.append(make('i', 'made', 'for build ' + (item.mods.every((mod) => mod.old) ? '41' : '42')));
    if (item.wait) text.append(make('small', 'wait', waits[item.wait]));
    else if (item.update) text.append(make('small', 'new', 'update available'));
    else text.append(make('small', '', [item.size && big(item.size), item.maps.length && 'has ' + (item.maps.length === 1 ? 'a map' : item.maps.length + ' maps')].filter(Boolean).join(', ')));
    if (item.gone) text.append(make('small', 'warn', 'steam doesn\'t have it any more, so new players can\'t get it.'));
    if (item.mods.length && item.mods.every((mod) => mod.old)) text.append(make('small', 'warn', 'made for build 41, an older version of the game. it does nothing here.'));
    if (item.mods.some((mod) => mod.java && mod.on)) text.append(make('small', 'warn', 'this one changes the game itself, so every player has to set that up by hand.'));
    // Some have more than one mod in them, to pick from.
    if (!only && item.on) for (const mod of item.mods) {
      const line = make('div', 'inner');
      line.append(make('span', mod.on ? 'name' : 'name off', mod.name), mod.old ? make('small', '', 'for build 41') : onOff(mod.name, mod.on, (box) => alter(box, { do: 'mod', id: item.id, mod: mod.id, on: !mod.on })));
      text.append(line);
    }
    const flips = ['on', 'off'].includes(item.wait), will = flips ? item.wait === 'on' : item.on;
    if (!item.wait || flips) buttons.append(onOff(item.name, will, (box) => alter(box, flips ? { do: 'cancel', id: item.id } : { do: will ? 'off' : 'on', id: item.id })));
    if (item.wait && !flips) buttons.append(link('cancel', 'Cancel the change to ' + item.name, (button) => alter(button, { do: 'cancel', id: item.id }), ' danger'));
    else if (!item.wait) {
      const more = dots('More for ' + item.name, () => [link('remove', 'Remove ' + item.name, () => alter(more, { do: 'remove', id: item.id }), ' danger')]);
      buttons.append(more);
    }
    row.append(workshopPicture(item), text, buttons);
    if (item.wait ? item.wait !== 'add' : !item.update || !item.on) quiet.add(row);
    return row;
  }), quiet);
  drawTrash(data.trash, { count: data.trash.length, size: data.trash.reduce((sum, item) => sum + item.size, 0) }, data.trash.some((item) => item.kind) ? 'thing' : 'mod', (item) => item.name, 'removed mods and saves stay here until you empty it.');
  // The first map is on top: where two want the same place, that one is there.
  const order = data.maps.map((map) => map.id), move = (at, to, button) => { const now = [...order]; now.splice(to, 0, ...now.splice(at, 1)); return alter(button, { do: 'maps', order: now }); };
  $('maps').replaceChildren(...data.maps.map((map, at) => {
    const row = make('div', 'item'), text = make('div'), buttons = make('div', 'buttons');
    const plain = map.name === map.id && map.mod;  // whoever made it didn't give it a name
    text.append(make('div', 'title name', plain ? map.mod : map.name), make('small', '', plain || !map.mod || map.mod === map.name ? 'from the workshop' : 'from ' + map.mod));
    if (map.over.length) text.append(make('small', 'warn', 'shares a part of the map with ' + map.over.join(' and ') + '. there, this one is used.'));
    if (data.maps.length > 1) {
      const up = link('\u2191', 'Move ' + map.name + ' up', (button) => move(at, at - 1, button)), down = link('\u2193', 'Move ' + map.name + ' down', (button) => move(at, at + 1, button));
      up.disabled = !at;
      down.disabled = at === data.maps.length - 1;
      buttons.append(up, down);
    }
    row.append(text, buttons);
    return row;
  }), (() => {
    const row = make('div', 'item'), text = make('div');
    text.append(make('div', 'title name', 'Knox Country'), make('small', '', data.maps.length ? 'the game\'s own map, under the others. new places only show up where nobody has been yet.' : 'the game\'s own map.'));
    row.append(text);
    return row;
  })());
}

// Adding: paste a link, see what it is, and then get it.
let offered = [];
function openLink() {
  showTask($('linkBox'), true);
}
function closeLink() { showTask($('linkBox'), false); offer([]); $('linkText').value = ''; }
$('addWorkshop').onclick = $('addMaps').onclick = openLink;
folded.push(closeLink);
function offer(items) {
  offered = items;
  $('linkFound').hidden = $('linkGo').hidden = !items.length;
  $('linkHelp').hidden = items.length > 0;
  $('linkFound').replaceChildren(...items.map((item) => {
    const row = make('div', 'item mod'), text = make('div'), buttons = make('div', 'buttons'), title = make('div', 'title name');
    title.append(workshopPage(item, item.name));
    text.append(title, make('small', '', [big(item.size), item.map && 'a map', item.updated && 'last changed ' + day(item.updated * 1000)].filter(Boolean).join(', ')));
    if (item.extra) text.append(make('small', 'new', 'needed by what you picked.'));
    if (item.banned) text.append(make('small', 'warn', 'steam took this one down.'));
    else if (item.old) text.append(make('small', 'warn', 'made for build 41, an older version of the game. it probably won\'t work.'));
    if (item.have) text.append(make('small', '', 'you already have this one.'));
    else if (items.length > 1) buttons.append(link('leave out', 'Leave out ' + item.name, () => offer(offered.filter((other) => other !== item))));
    row.append(workshopPicture({ ...item, picture: Boolean(item.picture) }), text, buttons);
    return row;
  }));
  const wanted = items.filter((item) => !item.have && !item.banned), size = wanted.reduce((sum, item) => sum + item.size, 0);
  $('linkSum').textContent = wanted.length ? 'together that\'s ' + (size > 1e9 ? (size / 1e9).toFixed(1) + ' gb' : mb(size)) + '. the server stays on, and nothing changes until you restart it.' : 'there\'s nothing new to add.';
  $('linkAdd').hidden = !wanted.length;
  $('linkAdd').textContent = wanted.length > 1 ? 'add these ' + wanted.length : 'add it';
}
$('linkForm').onsubmit = (event) => {
  event.preventDefault();
  const id = current;
  showProblem('');
  return spin($('linkLook'), async () => {
    try {
      const { found, have } = await api('/api/' + id + '/updates', { op: 'look', text: $('linkText').value });
      if (id === current) offer(found.map((item) => ({ ...item, have: have.includes(item.id) })));
    } catch (error) { offer([]); failed(error); }
  }, 'looking…');
};
$('linkAdd').onclick = () => spin($('linkAdd'), async () => {
  try {
    drawExtras(await api('/api/' + current + '/updates', { op: 'add', ids: offered.filter((item) => !item.have && !item.banned).map((item) => item.id) }));
    closeLink();
    await refresh();
  } catch (error) { failed(error); }
}, 'getting started…');

// ---------- finding mods, plugins and datapacks on modrinth ----------

const FRIENDS = { none: 'only the server needs it.', free: 'friends can join without it.', all: 'everyone who joins has to install it too.', own: 'this one is for your own game. on the server it only adds a little.' };
const many = (n) => (n >= 1e6 ? Math.round(n / 1e6) + ' million' : n >= 1e3 ? Math.round(n / 1e3) + ' thousand' : String(n)) + (n === 1 ? ' download' : ' downloads');
let finding = '', findTurn = 0, findFrom = 0;  // which kind the box is open for, and which search is the last one
function openFind(kind) {
  if (finding !== kind) {
    foundEnough(0);
    finding = kind;
    $('findText').value = '';
    $('findEasyLine').hidden = kind !== 'mods';
    $('findOr').hidden = kind === 'modpacks';
    setText('findFile', 'or use a ' + (kind === 'datapacks' ? '.zip' : '.jar') + ' file you have');
    setText('findTitle', 'add ' + kind);
    lookUp();
  }
  showTask($('findBox'), true);
  if (matchMedia('(hover:hover)').matches) $('findText').focus({ preventScroll: true });  // on a phone, the keyboard would cover the list
}
function closeFind() { finding = ''; findTurn++; showTask($('findBox'), false); $('findList').replaceChildren(); $('findMore').hidden = true; }
folded.push(closeFind);
// Once something is added, a bar in the window says so, and that it still needs the restart. The page has the bar for that.
let foundMany = 0;
function foundEnough(n, what = 'nothing changes until you restart.') { foundMany = n; $('findDone').hidden = !n; setText('findCount', n + ' added'); setText('findWhat', what); }
$('findClose').onclick = closeFind;
$('findFile').onclick = () => choose(finding);
$('findForm').onsubmit = (event) => { event.preventDefault(); return spin($('findGo'), () => lookUp()); };
$('findText').addEventListener('input', () => { if (!$('findText').value) lookUp(); });  // emptied: back to what's popular
$('findEasy').onchange = () => lookUp();
$('findMore').onclick = () => spin($('findMore'), () => lookUp(true), 'looking…');

async function lookUp(more) {
  const turn = ++findTurn, id = current, kind = finding, text = $('findText').value.trim(), easy = kind === 'mods' && $('findEasy').checked;
  if (!more) { findFrom = 0; looks('findSay', 'looking…'); $('findList').setAttribute('aria-busy', 'true'); }
  try {
    const reply = await api('/api/' + id + '/updates', { op: 'find', kind, text, easy, from: findFrom });
    if (turn !== findTurn) return;
    $('findList').removeAttribute('aria-busy');
    findFrom += 10;
    const rows = reply.items.map(foundRow);
    if (more) $('findList').append(...rows); else $('findList').replaceChildren(...rows);
    $('findMore').hidden = !reply.more;
    if (kind === 'modpacks') return setText('findSay', !rows.length && !more ? 'nothing found. try fewer words.' : text ? '' : 'popular right now.');
    const off = kind === 'mods' && extras && extras.setup && !LOADERS[(extras.next || extras.setup).mode] ? ' the server is ' + MODES[(extras.next || extras.setup).mode] + ' right now, so mods aren\'t used until you change the kind of server.' : '';
    setText('findSay', (!rows.length && !more ? 'nothing found for minecraft ' + reply.game + '. try fewer words' + (easy ? ', or turn off the switch above' : '') + '. there may be nothing like it for this version.' :
      text ? 'everything here is made for minecraft ' + reply.game + '.' : 'popular for minecraft ' + reply.game + '.') + off);
  } catch (error) {
    if (turn !== findTurn) return;
    $('findList').removeAttribute('aria-busy');
    if (error.status === 401) return failed(error);
    if (!more) { $('findList').replaceChildren(); $('findMore').hidden = true; }
    setText('findSay', error instanceof TypeError ? 'the search didn\'t work. try again in a moment.' : error.message);
  }
}
function foundRow(item) {
  const row = make('div', 'item mod'), text = make('div'), title = make('div', 'title name'), page = make('a', '', item.name), buttons = make('div', 'buttons');
  Object.assign(page, { href: item.page, target: '_blank', rel: 'noopener noreferrer' });
  title.append(page);
  text.append(title, make('small', 'about', item.about), make('small', ''));
  if (item.friends) text.lastChild.append(make('span', item.friends === 'all' ? 'warn' : '', FRIENDS[item.friends]), ' ');
  text.lastChild.append(many(item.downloads) + '.');
  const added = () => buttons.replaceChildren(make('small', '', 'added'));
  if (item.have) added();
  else if (finding === 'modpacks') {
    const mine = [...((extras.packs || {}).list || []), ...((extras.packs || {}).here || [])].some((pack) => pack.page === item.page);
    if (mine) text.append(make('small', 'new', 'you have this one.'));
    const arrow = insideArrow({ id: item.id, name: item.name }, row, true);
    buttons.append(link('add', 'Add ' + item.name, (button) => choosePack(item, button, arrow)), arrow);
  } else buttons.append(link('add', 'Add ' + item.name, (button) => takeIt(item, button, added)));
  const tile = make('span', 'face', item.name.slice(0, 1));
  tile.setAttribute('aria-hidden', 'true');
  if (item.picture) {
    const picture = make('img', 'whole');
    picture.alt = '';
    picture.onload = () => tile.replaceChildren(picture);
    picture.src = '/api/' + current + '/picture?project=' + encodeURIComponent(item.id);
  }
  row.append(tile, text, buttons);
  return row;
}
// ---------- modpacks ----------

// Each modpack has its own version, mods and world, so one is enabled at a time, and otherwise it's your own mods. That's also why two of
// them can't get in each other's way.
function drawPacks(data, paper) {
  const { list = [], home = null, here = [] } = data.packs || {}, next = data.next && data.next.swap ? data.next : null, to = next ? next.pack && next.pack.name ? next.pack.id : 'none' : '';
  $('packsBox').hidden = paper || !data.setup;
  const rows = to && to !== 'none' && !list.some((pack) => pack.id === to) ? [{ ...next.pack, game: next.version, loader: LOADERS[next.mode], fresh: true }, ...list] : list;
  setText('packsNote', rows.length || here.length ? 'a modpack made for your version can go in the world you have. any other gets a world of its own, and one world is played at a time.' :
    'none yet. a modpack is a set of mods that someone put together. one that\'s made for your version can go in the world you have, and any other gets a world of its own.');
  const newer = (data.updates || {}).packs || {}, key = JSON.stringify([rows, here, newer, to, home, data.pending.length]);
  if (key === $('packs').dataset.key) return;  // so that what's open stays open
  $('packs').dataset.key = key;
  $('packs').replaceChildren(...here.map((pack) => packHere(pack, newer[pack.id])), ...rows.map((pack) => {
    const row = make('div', 'item'), text = make('div'), buttons = make('div', 'buttons'), state = make('small', pack.on ? 'state on' : 'state');
    text.append(make('div', pack.on || pack.fresh ? 'title name' : 'title name off'), state);
    text.firstChild.append(packName(pack));
    text.firstChild.append(make('i', 'made', 'for ' + pack.game + ', with ' + pack.loader));
    const goes = pack.on ? Boolean(to) : pack.id === to;
    if (goes) { state.className = 'wait'; state.textContent = pack.fresh ? 'will be added and enabled at the restart' : pack.on ? 'will be disabled at the restart' : 'will be enabled at the restart'; }
    else state.append(make('span', pack.on ? 'dot on' : 'dot off'), pack.on ? 'enabled. you\'re playing it in the world ' + pack.world : 'disabled. its world is saved');
    if (goes) buttons.append(link('cancel', 'Cancel the change to ' + pack.name, (button) => change({ op: 'cancel', kind: 'worlds', file: (data.pending.find((c) => c.kind === 'worlds') || {}).file }, button), ' danger'));
    else if (!pack.on || home) {
      const go = make('button', 'btn small', pack.on ? 'disable' : 'enable');
      go.type = 'button';
      go.setAttribute('aria-label', (pack.on ? 'Disable ' : 'Enable ') + pack.name);
      go.onclick = () => change({ op: 'world', do: 'use', name: pack.on ? home : pack.world }, go);
      buttons.append(go);
    }
    if (!pack.on && !goes && pack.worlds === 1) {
      const more = dots('More for ' + pack.name, () => [link('remove pack and its world', 'Remove ' + pack.name + ' and its world', () => change({ op: 'world', do: 'remove', name: pack.world }, more))]);
      buttons.append(more);
    }
    if (PACK_PAGE.test(pack.page || '')) buttons.append(insideArrow({ id: pack.page.split('/').pop(), version: pack.version, name: pack.name }, row, false));
    row.append(text, buttons);
    return row;
  }));
}
const PACK_PAGE = /^https:\/\/modrinth\.com\/modpack\/[\w-]+$/;
function packName(pack) {
  const name = make('a', '', pack.name + (pack.version ? ' ' + pack.version : ''));
  leadTo(name, PACK_PAGE.test(pack.page || '') ? pack.page : null);
  return name;
}
// A modpack between your own mods. Its switch is for all of its mods at once, and like theirs it waits for the restart.
function packHere(pack, newer) {
  const row = make('div', 'item'), text = make('div'), buttons = make('div', 'buttons'), waits = pack.fresh || pack.from || pack.leaves || pack.on !== pack.will;
  const state = make('small', waits ? 'wait' : pack.on ? 'state on' : 'state'), send = (what, button) => change({ op: 'pack-here', do: what, id: pack.id }, button);
  const title = make('div', pack.on || pack.fresh ? 'title name' : 'title name off');
  title.append(packName(pack), make('i', 'made', 'for ' + pack.game + ', with ' + pack.loader));
  text.append(title, state);
  if (waits) state.textContent = 'will be ' + (pack.fresh ? 'added to your world' : pack.leaves ? 'removed' : pack.from && pack.will ? 'updated' : pack.will ? 'enabled' : 'disabled') + ' at the restart';
  else state.append(make('span', pack.on ? 'dot on' : 'dot off'), pack.on ? 'enabled in your world, ' + (pack.used < pack.mods ? pack.used + ' of ' : '') + count(pack.mods, 'mod') + (pack.settings ? ' and their settings' : '') : 'disabled. its mods are still here');
  if (pack.yours && pack.yours.length && (pack.on || pack.will)) {
    const whose = pack.yours.length < 4 ? together(pack.yours) : pack.yours.length + ' mods';
    text.append(make('small', '', pack.will ? 'your own settings for ' + whose + ' are kept, and come back when you disable it.' : 'your own settings for ' + whose + ' come back.'));
  }
  if (pack.held.length && !pack.leaves) text.append(make('small', '', together(pack.held) + (pack.held.length === 1 ? ' stays' : ' stay') + ' on, because your other mods need ' + (pack.held.length === 1 ? 'it.' : 'them.')));
  if (newer && !waits) {
    const line = make('small', 'new', 'update available: ' + newer + '. ');
    line.append(words('get it', (event) => addHere(pack, event.currentTarget)));
    line.lastChild.setAttribute('aria-label', 'Download the update for ' + pack.name);
    text.append(line);
  }
  if (pack.fresh || pack.from || pack.leaves) buttons.append(link('cancel', 'Cancel the change to ' + pack.name, (button) => send('cancel', button), ' danger'));
  else {
    buttons.append(onOff(pack.name, pack.will, (box) => send(pack.will ? 'off' : 'on', box)));
    if (!waits) {
      const more = dots('More for ' + pack.name, () => [link('remove', 'Remove ' + pack.name, () => ask('remove ' + pack.name.replaceAll('?', '') + '? ' + (pack.brought ? (pack.brought === 1 ? 'the mod' : 'the ' + pack.brought + ' mods') + ' it added ' + (pack.brought === 1 ? 'goes' : 'go') + ' to the trash at the restart.' : '') +
        (pack.brought < pack.mods ? ' the mods you had before it stay' + (pack.on ? '.' : ' disabled.') : '') + (pack.yours && pack.yours.length && pack.on ? ' your own settings come back.' : ''), 'remove modpack', () => send('remove', more), true), ' danger')]);
      buttons.append(more);
    }
  }
  if (PACK_PAGE.test(pack.page || '')) buttons.append(insideArrow({ id: pack.page.split('/').pop(), version: pack.version, name: pack.name, here: true }, row, false));
  row.append(text, buttons);
  return row;
}
// What a modpack brings, in a box under its row. It says how your own mods go with it, and for a new one there's the button to get it.
const insides = new Map();
function insideArrow(pack, row, fresh) {
  const button = make('button', 'round arrow');
  button.type = 'button';
  button.setAttribute('aria-label', 'What\'s in ' + pack.name);
  button.setAttribute('aria-expanded', 'false');
  let box = null;
  const point = () => { const from = button.getBoundingClientRect(); if (box && box.isConnected) box.style.setProperty('--from', Math.max(24, from.left + from.width / 2 - box.getBoundingClientRect().left) + 'px'); };
  const close = () => { if (box) box.remove(); box = null; button.setAttribute('aria-expanded', 'false'); };
  button.shut = close;
  button.point = point;
  // It opens right away, and fills in once Modrinth has answered. What was looked up stays, for the next time.
  button.onclick = async () => {
    if (box) return close();
    for (const other of document.querySelectorAll('.inside-it')) if (other !== button && other.shut) other.shut();  // one at a time
    const id = current, key = JSON.stringify([id, pack.id, pack.version, (extras.mods || []).map((mod) => [mod.file, mod.on]), extras.pending, extras.next]);
    showProblem('');
    const put = (next) => { if (box) box.replaceWith(next); else row.after(next); box = next; point(); };
    button.setAttribute('aria-expanded', 'true');
    if (insides.has(key)) put(insideBox(insides.get(key), fresh, pack.here));
    else {
      const wait = make('div', 'flap pack'), about = make('div', 'about'), say = loading('looking at its mods…');
      about.append(make('h3', '', 'what\'s in ' + pack.name), say);
      wait.append(about);
      put(wait);
      try {
        const found = await api('/api/' + id + '/updates', { op: 'modpack', id: pack.id, version: pack.version || '' });
        insides.set(key, found);
        if (box !== wait || !wait.isConnected) return;  // closed again meanwhile
        put(insideBox(found, fresh, pack.here));
      } catch (error) {
        if (box !== wait) return;
        close();
        return failed(error);
      }
    }
    bringUp(box);
  };
  button.classList.add('inside-it');
  row.classList.add('drops');
  row.addEventListener('click', (event) => { if (!event.target.closest('a,button')) button.click(); });  // the whole row does it too
  return button;
}
window.addEventListener('resize', () => { for (const button of document.querySelectorAll('.inside-it')) button.point(); });

const together = (names) => names.join(', ').replace(/, ([^,]*)$/, ' and $1');
// What adding it means, and if the server may have too little memory for it.
function packNotes(pack) {
  const has = last.memory && (last.memory.chosen || (last.memory.limit || 0) / 2 ** 30);
  const easy = pack.mods.length > 0 && pack.mods.every((mod) => mod.side === 'player' || ['free', 'none'].includes(mod.friends));  // like a pack that only makes the server faster
  return ['it gets a new world of its own, on minecraft ' + pack.game + '. ' + (easy ? 'nobody has to install anything to join.' : 'everyone who joins has to install this modpack, from modrinth.') + (pack.loader === 'forge' ? ' it runs on forge, and you get that from forge\'s own page first.' : ''),
    ...(has && has < 6 && pack.mods.length > 40 ? ['a modpack this size often needs 6 gb of memory or more, and your server has ' + Math.round(has) + '. you can change that in the settings.'] : [])];
}
// The two ways to add one that's made for the version you're on.
function packWays(pack) {
  const card = make('div', 'list ways'), bring = pack.mods.filter((mod) => mod.go), many = (what) => bring.filter((mod) => mod.go === what).length, all = pack.mods.filter((mod) => mod.friends === 'all' && mod.go === 'add').length;
  const have = pack.mods.filter((mod) => mod.have && !mod.go && mod.side !== 'player' && !mod.clash.length).length, out = pack.mods.filter((mod) => mod.clash.length).length, lost = pack.mods.filter((mod) => !mod.page).length;
  const here = ((extras.packs || {}).here || []).find((one) => one.page === pack.page && one.version === pack.version);
  const way = (title, lines, button) => {
    const row = make('div', 'item'), text = make('div'), buttons = make('div', 'buttons');
    text.append(make('div', 'title', title), ...lines.filter(Boolean).map((line) => make('small', '', line)));
    if (button) buttons.append(button);
    row.append(text, buttons);
    card.append(row);
  };
  const press = (words, kind, action) => { const button = make('button', 'btn small' + kind, words); button.type = 'button'; button.onclick = () => action(button); return button; };
  card.append(make('div', 'head', 'where should it go?'));
  const parts = [many('add') && 'adds ' + count(many('add'), 'mod'), many('update') && 'updates ' + many('update'), many('on') && 'turns ' + many('on') + ' back on'].filter(Boolean);
  way('in the world you have', here ? [here.fresh ? 'it goes in at the restart.' : 'it\'s in there already.'] : [
    'your world and your own mods stay. ' + (parts.length ? 'it ' + together(parts) + (have ? ', and you have the other ' + have + ' already.' : '.') : 'you have all of its mods already, so this gives you its settings, and one switch for them.'),
    'the pack\'s own settings for its mods come along. yours are kept, and come back when you disable it.',
    (all ? 'everyone who joins has to install ' + (all === 1 ? 'one of them' : all + ' of them') + ' too.' : many('add') && 'nobody has to install anything to join.'),
    out && count(out, 'mod') + (out === 1 ? ' doesn\'t' : ' don\'t') + ' go with yours, so ' + (out === 1 ? 'it stays' : 'they stay') + ' out.',
    lost && count(lost, 'mod') + (lost === 1 ? ' isn\'t' : ' aren\'t') + ' on modrinth, so ' + (lost === 1 ? 'it stays' : 'they stay') + ' out.'], here ? null : press('add to my world', ' solid', (button) => addHere(pack, button)));
  const [note, memory] = packNotes({ ...pack, ...pack.newest });
  way('in a new world', [note, memory], press('new world', '', (button) => addPack(pack, button)));
  return card;
}
function addHere(pack, button) {
  const id = current;
  showProblem('');
  return spin(button, async () => {
    try {
      drawExtras(await api('/api/' + id + '/updates', { op: 'modpack-here', id: pack.id }));
      closeFind();
      await refresh();
    } catch (error) { failed(error); }
  }, 'getting started…');
}
function insideBox(pack, fresh, here) {
  const box = make('div', 'flap pack'), about = make('div', 'about'), sides = pack.mods.filter((mod) => mod.side === 'player').length, spare = pack.mods.filter((mod) => mod.spare && !mod.have).length;
  box.setAttribute('role', 'group');
  box.setAttribute('aria-label', 'What\'s in ' + pack.name);
  about.append(make('h3', '', 'what\'s in ' + pack.name), make('p', '', 'version ' + pack.version + ', for minecraft ' + pack.game + ' with ' + pack.loader + '. ' + count(pack.mods.length, 'mod') +
    (sides ? ', and ' + sides + ' of those only run in the players\' own game' : '') + '.' +
    (spare ? ' ' + (spare === 1 ? 'one more isn\'t' : spare + ' more aren\'t') + ' needed on a server, so ' + (spare === 1 ? 'it stays' : 'they stay') + ' out.' : '')));
  if (fresh && !pack.fits) {
    const now = extras.next || extras.setup, own = !((now.pack || {}).name), other = own && LOADERS[now.mode] && !now.swap;
    if (other) about.append(make('p', '', 'it can\'t go in the world you have, because that\'s on minecraft ' + now.version + ' with ' + LOADERS[now.mode] + '.'));
    const [note, memory] = packNotes(pack), go = make('button', 'btn small solid', ((extras.packs || {}).list || []).some((one) => one.page === pack.page) ? 'add it once more' : 'add this modpack');
    go.type = 'button';
    go.onclick = () => addPack(pack, go);
    about.append(make('p', '', note));
    if (memory) about.append(make('p', 'warn', memory));
    about.append(go);
  }
  box.append(about);
  if (fresh && pack.fits) box.append(packWays(pack));
  // Your own mods, in groups: what's wrong comes first.
  if (pack.mine.length && !here) {
    const card = make('div', 'list'), group = (state) => pack.mine.filter((mod) => mod.state === state);
    const head = make('div', 'head', 'your own mods next to this pack');
    head.append(make('small', '', pack.fits && fresh ? 'they all stay. what doesn\'t go with one of them isn\'t added.' : 'they stay in your own world, so nothing breaks. it only matters if you add one of them to the pack\'s world too.'));
    card.append(head);
    const line = (dot, title, items) => {
      if (!items.length) return;
      const row = make('div', 'item'), text = make('div'), name = make('div', 'title');
      name.append(make('span', 'dot ' + dot), title + ' (' + items.length + ')');
      text.append(name, ...(typeof items[0] === 'string' ? [make('small', '', together(items))] : items.map((mod) => make('small', '', mod.name + ' doesn\'t go with ' + together(mod.with)))));
      row.append(text);
      card.append(row);
    };
    const names = (state) => group(state).map((mod) => mod.name);
    line('bad', 'not compatible', group('clash'));
    line('on', 'already in the pack', names('in'));
    if (fresh && pack.fits) line('on', 'not in the pack, but should work with it', names('fits'));
    else line('new', 'should work, but not in the pack', names('fits'));
    line('off', 'not made for ' + pack.loader + ' on minecraft ' + pack.game, names('none'));
    line('off', 'not on modrinth, so the panel can\'t tell', names('unknown'));
    box.append(card);
  }
  const card = make('div', 'list'), mods = make('div');
  card.append(make('div', 'head', 'mod list'), mods);
  fillList(mods, pack.mods.map((mod) => {
    const row = make('div', 'item'), text = make('div'), title = make('div', 'title name'), words = mod.name + (mod.version ? ' ' + mod.version : ''), name = mod.page ? make('a', '', words) : words;
    if (mod.page) Object.assign(name, { href: mod.page, target: '_blank', rel: 'noopener noreferrer' });
    title.append(name);
    if (mod.game) title.append(make('i', mod.game === pack.game ? 'made' : 'made other', 'for ' + mod.game));  // another one stands out
    text.append(title);
    row.append(text);
    if (mod.clash.length) row.append(make('small', 'warn', 'not compatible with your ' + together(mod.clash)));
    else if (mod.go === 'update') row.append(make('small', '', 'newer than yours'));
    else if (mod.have && !here) row.append(make('small', '', 'you have this too'));
    else if (mod.spare && !mod.have) row.append(make('small', '', 'left out, no mod needs it'));
    else if (mod.side !== 'both') row.append(make('small', '', mod.side === 'server' ? 'server only' : 'players only'));
    return row;
  }));
  if (pack.other) card.append(make('p', '', 'it also comes with ' + count(pack.other, 'file') + ' for looks and shaders, for the players\' own game.'));
  box.append(card);
  return box;
}
// Straight from the list. It says in short what the box under it says too.
function choosePack(item, button, arrow) {
  const id = current;
  showProblem('');
  return spin(button, async () => {
    try {
      const pack = await api('/api/' + id + '/updates', { op: 'modpack', id: item.id });
      if (id !== current) return;
      if (pack.fits) { if (arrow.getAttribute('aria-expanded') !== 'true') arrow.click(); return; }  // there's a choice, and it's in the box
      if (waiting(extras)) return showProblem('other changes are waiting. restart first, or cancel those.');
      ask('add ' + pack.name.replaceAll('?', '') + '? ' + packNotes(pack).join(' ') + ' nothing changes until you restart.', 'add it', () => addPack(pack, button));
    } catch (error) { failed(error); }
  }, 'looking…');
}
function addPack(pack, button) {
  const id = current;
  showProblem('');
  if (waiting(extras)) return showProblem('other changes are waiting. restart first, or cancel those.');
  return spin(button, async () => {
    try {
      drawExtras(await api('/api/' + id + '/updates', { op: 'play-modpack', id: pack.id }));
      closeFind();
      await refresh();
    } catch (error) { failed(error); }
  }, 'getting started…');
}
function takeIt(item, button, added) {
  const id = current, kind = finding;
  showProblem('');
  return spin(button, async () => {
    try {
      const data = await api('/api/' + id + '/updates', { op: 'take', kind, id: item.id });
      if (id !== current) return;
      drawExtras(data);
      added();
      const others = data.took.slice(1);
      foundEnough(foundMany + 1, item.name + ' is ready' + (others.length ? ', with ' + others.join(', ').replace(/, ([^,]*)$/, ' and $1') + ', which it needs' : '') + '. it goes in at the restart.');
    } catch (error) { failed(error); }
  }, 'adding…');
}

// ---------- the settings files of mods and plugins ----------

let modSet = null;  // the file that's open: {path, text, mark, versions}
let modTurn = null;  // the last one that was asked for, so a slow answer doesn't end up in another file
const modSetTyped = () => Boolean(modSet) && $('modSetText').value !== modSet.text;
function leaveModSet(then) {
  if (!modSetTyped()) return then();
  ask('leave without saving? what you changed in ' + modSet.path.split('/').pop() + ' is lost.', 'leave', () => { $('modSetText').value = modSet.text; then(); });
  $('confirmNo').textContent = 'stay here';
}
function closeModSet() { modSet = modTurn = null; showTask($('modSetBox'), false); $('modSetText').value = ''; }
folded.push(() => { if (!modSetTyped()) closeModSet(); });
function openModSet(title, paths) {
  leaveModSet(() => {
    setText('modSetTitle', title);
    const tail = (path) => path.split('/').slice(1).join('/') || path;
    $('modSetPick').replaceChildren(...paths.map((path) => new Option(tail(path), path)));
    $('modSetFiles').hidden = paths.length < 2;
    showTask($('modSetBox'), true);
    openModFile(paths[0]);
  });
}
$('modSetPick').onchange = () => {
  const path = $('modSetPick').value;
  if (modSet) $('modSetPick').value = modSet.path;  // it only moves once it's sure
  leaveModSet(() => { $('modSetPick').value = path; openModFile(path); });
};
function showModFile(file, note) {
  modSet = file;
  file.text = file.text.replace(/\r\n/g, '\n');  // a text box does that too
  $('modSetText').value = file.text;
  $('modSetText').scrollTop = 0;
  $('modSetOld').hidden = !file.versions.length;
  setText('modSetNote', note || 'the game reads this when it starts, so a change goes in at the next restart. every version you save over is kept.');
}
async function openModFile(path, version) {
  const id = current;
  const mine = modTurn = {};
  modSet = null;
  $('modSetText').value = '';
  $('modSetText').disabled = true;
  $('modSetSave').disabled = true;
  looks('modSetNote', 'opening the file…');
  try {
    const file = await files({ op: 'read', path });
    if (id === current && mine === modTurn) showModFile(file);
  } catch (error) { if (error.status === 401) failed(error); else if (mine === modTurn) setText('modSetNote', error.message); }
  if (mine !== modTurn) return;  // another file was picked meanwhile, or the window is closed
  $('modSetText').disabled = false;
  $('modSetSave').disabled = !modSet;
}
$('modSetSave').onclick = () => modSet && spin($('modSetSave'), async () => {
  const id = current, mine = modTurn, sent = $('modSetText').value;
  try {
    const file = await files({ op: 'write', path: modSet.path, text: sent, mark: modSet.mark });
    if (id !== current) return;
    toast('saved. it goes in at the next ' + (last.status === 'offline' ? 'start' : 'restart'));
    if (mine !== modTurn) return;
    const at = $('modSetText').scrollTop, typed = $('modSetText').value;
    showModFile(file);
    if (typed !== sent) $('modSetText').value = typed;  // someone went on typing
    $('modSetText').scrollTop = at;
  } catch (error) { if (error.status === 401 || mine !== modTurn) failed(error); else setText('modSetNote', error.message); }
}, 'saving…');
// It only fills in the text, so you can look at it first. Saving puts it back.
$('modSetOld').onclick = () => modSet && spin($('modSetOld'), async () => {
  const file = modSet, from = file.versions[0];
  try {
    const old = await files({ op: 'read', path: file.path, version: from });
    if (file !== modSet) return;
    $('modSetText').value = old.text.replace(/\r\n/g, '\n');
    setText('modSetNote', 'this is from ' + day(from) + ', ' + clock(from) + '. press save to use it again.');
  } catch (error) { failed(error); }
});

// ---------- forge ----------

// Forge asks programs not to download it, because the ads on its page pay for it. So whoever runs the server gets it there, gives it
// to the panel, and what was waiting for it goes on by itself.
let forgeShown = '';
function drawForge(on) {
  if (!on) { forgeShown = ''; return showTask($('forgeBox'), false); }
  if (forgeShown === jobKey(job)) return;
  const { game, loader } = job.forge;
  forgeShown = jobKey(job);
  hideToast();  // nothing is downloading while it waits for the file
  setText('forgeTitle', 'get forge for ' + game);
  setText('forgePick', loader ? 'find ' + loader + ' under "all versions", and pick "installer".' : 'pick "installer", under "download recommended" or "latest".');
  $('forgePage').href = 'https://files.minecraftforge.net/net/minecraftforge/forge/index_' + game + '.html';
  if (view === 'mods' && last.now - job.ended < 15000) showTask($('forgeBox'), true);  // you just asked for it. later, it's behind the button on the card
}
$('jobForge').onclick = () => showTask($('forgeBox'), true);
$('forgeFile').onclick = () => choose('forge');
async function giveForge(file) {
  const id = current;
  showProblem('');
  await spin($('forgeFile'), async () => {
    try {
      if (file.size > 100000000) throw new Error('too big. forge\'s installer is smaller than that.');
      const has = await api('/api/' + id + '/upload?' + new URLSearchParams({ kind: 'forge', file: file.name }), file), wanted = job && job.forge;
      if (id !== current) return;
      if (!wanted) return toast('forge ' + has.loader + ' for minecraft ' + has.game + ' is here');
      if (has.game !== wanted.game || (wanted.loader && has.loader !== wanted.loader)) throw new Error('that\'s forge ' + has.loader + ' for minecraft ' + has.game + '. this needs ' + (wanted.loader ? wanted.loader + ' for ' : 'the one for minecraft ') + wanted.game + '.');
      drawExtras(await api('/api/' + id + '/updates', { op: 'again' }));
      await refresh();
    } catch (error) { failed(error); }
  }, 'checking…');
}

function choose(kind) {
  $('picker').accept = kind === 'datapacks' ? '.zip' : '.jar';
  $('picker').value = '';
  $('picker').multiple = kind !== 'forge';
  $('picker').onchange = () => (kind === 'forge' ? giveForge($('picker').files[0]) : addFiles({ [kind]: [...$('picker').files] }, []));
  $('picker').click();
}

// Sends the files one by one. They wait on the files page until you choose when to restart.
async function addFiles(groups, problems) {
  showProblem('');
  const notes = [], id = current, kinds = Object.keys(groups).filter((kind) => groups[kind].length);
  const buttons = kinds.map((kind) => $(ADD_BUTTONS[kind])), labels = buttons.map((button) => button.textContent);
  if (kinds.includes('datapacks')) $('packNote').hidden = true;
  for (const button of buttons) { wheel(button, true); button.textContent = 'uploading…'; }
  hold();
  let out = false, files = 0;
  for (const [kind, file] of kinds.flatMap((kind) => groups[kind].map((file) => [kind, file]))) {
    try {
      if (file.size > 100000000) throw new Error('too big. the limit is 100 mb.');
      const data = await api('/api/' + id + '/upload?' + new URLSearchParams({ kind, file: file.name }), file);
      if (id === current && last) drawExtras(data);
      files++;
      if (data.bundle) notes.push(bundleNote(data.bundle));
    } catch (error) {
      if (error.status === 401) { out = true; break; }
      problems.push(file.name + ': ' + error.message);
    }
  }
  buttons.forEach((button, i) => { wheel(button, false); button.textContent = labels[i]; });
  hold();
  if (out) return showLogin();
  if ($('findBox').open && files > 0) foundEnough(foundMany + files);
  if (notes.length) { $('packNote').textContent = notes.join(' '); $('packNote').hidden = false; }
  showProblem(problems.join(' '));
}

// Files can also be dragged in from the computer, on any page. Without this, the browser would leave the panel and open the file.
let dragged = 0;
const brings = (event) => Boolean(event.dataTransfer) && [...event.dataTransfer.types].includes('Files');
const takes = () => Boolean(last && last.installed && last.files) && $('login').hidden && !document.querySelector('dialog[open]:not(#findBox)');
const canAdd = () => !$('addMods').disabled && !$('addDatapacks').disabled && !$('addPlugins').disabled;
function dropOver() { clearTimeout(dragged); $('drop').hidden = true; }
for (const name of ['dragenter', 'dragover']) window.addEventListener(name, (event) => {
  if (!brings(event)) return;
  event.preventDefault();
  const here = takes(), now = here && canAdd();
  event.dataTransfer.dropEffect = now ? 'copy' : 'none';
  setText('dropTitle', now ? 'drop to add' : 'not right now');
  setText('dropText', now ? '.jar files go to ' + (isPaper(extras) ? 'plugins' : 'mods') + ', and .zip files to datapacks. they wait on the game page until you restart.' : 'something else is still running. try again when it\'s done.');
  $('drop').hidden = !here;
  clearTimeout(dragged);
  dragged = setTimeout(dropOver, 1500);  // it keeps telling where it is, so when that stops, it's gone
});
window.addEventListener('dragleave', (event) => {
  if (event.relatedTarget || $('drop').hidden) return;
  clearTimeout(dragged);
  dragged = setTimeout(dropOver, 120);  // out of the window, unless it's heard from again
});
window.addEventListener('drop', (event) => {
  if (!brings(event)) return;
  event.preventDefault();
  dropOver();
  if (!takes() || !canAdd()) return;
  const everything = [...event.dataTransfer.files], forge = everything.find((file) => /^forge-.*installer.*\.jar$/i.test(file.name)), all = everything.filter((file) => file !== forge), ends = (end) => all.filter((file) => file.name.toLowerCase().endsWith(end));
  const jars = isPaper(extras) ? 'plugins' : 'mods';  // a paper server takes plugins, the rest mods
  const groups = { [jars]: ends('.jar'), datapacks: ends('.zip') }, other = all.filter((file) => !groups[jars].includes(file) && !groups.datapacks.includes(file));
  const problems = other.map((file) => file.name + ': only .jar ' + jars + ' and .zip datapacks can be added here.');
  if (forge && !isPaper(extras)) { openPage('mods'); giveForge(forge); }
  if (other.length === all.length) return showProblem(problems.join(' '));
  if (view !== 'mods') openPage('mods');
  addFiles(groups, problems);
});

// ---------- notifications ----------

// Notifications. Each device asks its maker for an address, and the panel keeps that. See push.py.
const canPush = !framedBy && 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;
const deviceName = () => (navigator.userAgent.match(/iPhone|iPad|Android|Windows|Mac|Linux/) || ['device'])[0].toLowerCase().replace('windows', 'windows computer').replace('mac', 'mac computer').replace('linux', 'linux computer');
const noPush = /iPhone|iPad/.test(navigator.userAgent) ? 'to get these on an iphone or ipad, add the panel to your home screen and open it from there.' : 'this browser can\'t show notifications from the panel.';
let pushKey = '', mine = '';  // the panel's key, and which of the devices this is
const bytes = (text) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
const notifications = (body) => api('/api/notifications', { name: deviceName(), ...body });

// Signs this device up at its maker, or finds the address it already has, and gives that to the panel.
async function signUp() {
  const { pushManager } = await navigator.serviceWorker.ready;
  let address = await pushManager.getSubscription();
  const key = address && address.options && address.options.applicationServerKey;
  if (key && String(new Uint8Array(key)) !== String(bytes(pushKey))) { await address.unsubscribe(); address = null; }  // from before the panel had this key
  address = address || await pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes(pushKey) });
  const { endpoint, keys } = address.toJSON();
  const data = await notifications({ do: 'add', endpoint, p256dh: keys.p256dh, auth: keys.auth });
  mine = data.you;
  return data;
}
// In the Windows app, the app itself asks the panel and shows them, for helpers too. It says here how that's set:
// {notifications, closed, allowed}. The page can't use the app: it can only go to one of a few links, which the app catches.
const inApp = () => window.classypanelApp;
const askApp = (what) => { location.href = 'classypanel://notifications/' + what; };
function drawApp() {
  const app = inApp();
  setText('alertsSum', app ? (!app.allowed || !app.notifications ? 'off in this app.' : app.closed ? 'on, also when the app is closed.' : 'on while the app is open.') : $('alertsOn').checked ? 'on for this device.' : 'off on this device.');
  if (!app) return;
  for (const id of ['alertsLine', 'alertsRest']) $(id).classList.remove('owner-only');
  setText('alertsWhen', owner() ? 'when a server goes down, a backup fails, or this pc runs out of room or memory.' : 'when a server goes down.');
  $('alertsOn').checked = app.notifications && app.allowed;
  $('alertsOn').disabled = !app.allowed;
  $('alertsNote').hidden = app.allowed;
  $('alertsNote').textContent = 'windows has them turned off for classypanel. turn them on in its settings, under system and notifications, and then open this page again.';
  $('alertsApp').hidden = !app.notifications || !app.allowed;
  $('alertsClosed').checked = app.closed;
  if (app.starts) setText('alertsClosedHow', 'it stays by the clock, and starts there with windows.');  // from app 2.0 on
}
const signsOut = () => document.documentElement.classList.toggle('app-signs-out', Boolean(inApp() && inApp().signs_out));  // from app 2.5 on, its own menu does
signsOut();
window.addEventListener('classypanel-app', () => { drawApp(); signsOut(); });
$('alertsClosed').onchange = () => askApp($('alertsClosed').checked ? 'closed-on' : 'closed-off');
$('alertsTest').onclick = () => { askApp('test'); toast('sent. if nothing pops up, "do not disturb" may be on in windows'); };
// What it was last time, until the answer is in, so the toggle doesn't jump.
$('alertsOn').checked = canPush && localStorage.getItem('alerts') === 'on' && Notification.permission === 'granted';
// Addresses can change, so a device that's switched on checks in each time you open these settings.
async function loadAlerts() {
  drawApp();
  if (!owner()) return;  // only the owner has a list of devices
  try {
    let data = await notifications({ do: 'list' });
    pushKey = data.key;
    if (!inApp() && canPush && localStorage.getItem('alerts') === 'on' && Notification.permission === 'granted') data = await signUp();
    else mine = '';
    drawAlerts(data);
  } catch (error) { failed(error); }
}
function drawAlerts(data) {
  const blocked = canPush && Notification.permission === 'denied';
  $('alertsOn').checked = data.devices.some((d) => d.id === mine);
  $('alertsOn').disabled = !canPush || blocked;
  $('alertsNote').hidden = canPush && !blocked;
  $('alertsNote').textContent = blocked ? 'notifications from the panel are blocked on this device. allow them in its settings, and then open this page again.' : noPush;
  drawApp();
  // The list is only for a test, or to turn off a device you don't have at hand.
  const count = data.devices.length;
  $('devicesMore').hidden = !count;
  $('devicesMore').textContent = (count === 1 ? '1 ' + (inApp() ? 'other device gets' : 'device gets') : count + (inApp() ? ' other devices get' : ' devices get')) + ' these';
  if (!count) { $('devices').hidden = true; $('devicesMore').setAttribute('aria-expanded', 'false'); }
  $('devices').replaceChildren(...data.devices.map((d) => {
    const row = make('div', 'item'), text = make('div');
    text.append(make('div', 'title', d.name), make('small', '', (d.id === mine ? 'this device, ' : '') + 'since ' + day(d.time)));
    row.append(text, d.id === mine ? link('send a test', 'Send a test notification to this device', (button) => spin(button, async () => { try { await notifications({ do: 'test', id: d.id }); toast('sent. it should show up in a moment'); } catch (error) { failed(error); } })) :
      link('remove', 'Stop notifications on ' + d.name, (button) => spin(button, async () => { try { drawAlerts(await notifications({ do: 'remove', id: d.id })); } catch (error) { failed(error); } })));
    return row;
  }));
  scrolls($('devices'), '');
}
$('alertsOn').onchange = async () => {
  const on = $('alertsOn').checked;
  if (inApp()) return askApp(on ? 'on' : 'off');
  $('alertsOn').disabled = true;
  wheel($('alertsOn'), true);
  try {
    // Phones only show the question right after a press, so it comes before anything else.
    if (on && (await Notification.requestPermission()) !== 'granted') return loadAlerts();
    if (on) {
      const data = await signUp();
      localStorage.setItem('alerts', 'on');
      drawAlerts(data);
      toast('notifications are on for this device');
    } else {
      localStorage.removeItem('alerts');
      const data = await notifications({ do: 'remove', id: mine });
      mine = '';
      drawAlerts(data);
      const address = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
      if (address) await address.unsubscribe();
    }
  } catch (error) {
    failed(error.status ? error : new Error('this device couldn\'t be signed up for notifications. ' + error.message));
    loadAlerts();
  } finally { wheel($('alertsOn'), false); }
};

for (const kind of [...ADDONS, 'modpacks']) $(ADD_BUTTONS[kind]).onclick = () => openFind(kind);
$('trashEmpty').onclick = () => {
  const n = extras.items ? extras.trash.length : extras.trash_all.count, list = extras.items ? extras.trash : [], what = extras.items && !list.some((item) => item.kind) ? 'mod' : extras.items ? 'thing' : 'file';
  ask('empty the trash? this deletes ' + (n === 1 ? 'the ' + what : 'all ' + n + ' ' + what + 's') + ' in it for good.' + (extras.undo ? ' after that, the last changes can\'t be undone any more.' : ''), 'empty trash', async () => { if (await change({ op: 'empty' }, $('trashEmpty'), 'emptying…')) toast('trash emptied', 'trash'); }, true);
};
$('undo').onclick = () => change({ op: 'undo' }, $('undo'));
// One change is taken back right away. More of them were more work, so that's asked first.
$('pendingClear').onclick = () => {
  const many = Number($('modsCount').textContent), clear = () => change({ op: 'clear' }, $('pendingClear'));
  if (many < 2) return clear();
  ask('take back ' + (many === 2 ? 'both' : 'all ' + many) + ' changes? everything stays as it is on your server now. what you added goes to the trash, so you can still get it back.', 'take them back', clear);
  $('confirmNo').textContent = 'keep them';
};
$('pendingRestart').onclick = applyChanges;
function applyChanges() {
  const players = last.players ? last.players.online : 0, names = players ? last.players.names.join(', ') : '';
  const what = $('pendingRestart').textContent, first = last.files ? ' first there\'s a backup and a test on a copy. if something is wrong, your server stays as it is.' : ' first there\'s a backup, so you can go back.';
  ask(what + '?' + first + (extras.setup && extras.next && extras.next.version !== extras.setup.version ? ' that backup is kept, because a world can\'t go back to an older minecraft version.' : '') + (players && names ? ' ' + names.replace(/, ([^,]*)$/, ' and $1') + (players === 1 ? ' is' : ' are') + ' online and will get a 30 second countdown ' + (last.files ? 'in chat' : 'on their screen') + '.' : who() + counted()), what, () => spin($('pendingRestart'), () => act('apply', { players }), 'getting started…'));
}
startSettings();
window.addEventListener('beforeunload', (event) => { if (!startsOver && (dirty() || modSetTyped())) event.preventDefault(); });
