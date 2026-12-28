'use strict';
// The settings of both games. They look and work the same: sections in the list, the basics first, one search over all of them, one bar
// to save with, a box that unfolds with what you changed, and the files as text. What there is to set is in minecraft.js and zomboid.js, and
// app.js has the rest of the page.
//
// Every setting is an item: { id, key, which, name, about, kind, usual, value }. "which" is where it lives: "file" is server.properties,
// "rule" a game rule, "game" and "world" are Zomboid's two files. "usual" is how the game comes. "value" is what the server has, and null
// while that's not known. What you change waits in "edits", by its id, until you save.
let book = null;  // { of: the server's id, items, edits, wrong, sections, presets, raw } once they're here
let sought = '';  // what you're searching for
// Who gets in, what the server is called and what it's linked to. These aren't changes to the game, so they're never in the box with changes.
const SERVERS_OWN = [
  'white-list', 'enforce-whitelist', 'online-mode', 'prevent-proxy-connections', 'accepts-transfers', 'enable-query', 'query.port', 'motd', 'bug-report-link', 'status-contact-details',
  'resource-pack', 'require-resource-pack', 'resource-pack-prompt', 'resource-pack-sha1', 'resource-pack-id', 'level-seed',
  'Open', 'AutoCreateUserInWhiteList', 'Password', 'Public', 'PublicName', 'PublicDescription', 'ServerWelcomeMessage', 'DiscordEnable', 'DiscordToken', 'DiscordChatChannel', 'DiscordLogChannel', 'DiscordCommandChannel', 'WebhookAddress',
];
const WHITELIST = ['white-list', 'Open'];  // the switch for these is on the players page, where it works right away
let drawn = [];  // every row on the page: { id, area, row, show }. a setting can be in more than one place
const same = (a, b) => a === b || (a !== '' && b !== '' && Number(a) === Number(b));
const games = () => (last && last.can?.includes('options') ? 'zomboid' : last && last.can?.includes('rules') ? 'minecraft' : '');  // whose settings there are
const nowOf = (id) => (book.edits.has(id) ? book.edits.get(id) : book.items.get(id).value);

// ---------- the sections ----------

// [id, name, what's in it], and the basics are always the first. These are known before the settings are here, so an address works right away.
function sectionList() {
  const game = games(), known = (game === 'zomboid' ? ZOMBOID_SECTIONS : game ? MINECRAFT : []).map(([id, name, line]) => ({ id, name, line }));
  return !game ? [] : [{ id: 'basics', name: 'the basics', line: 'the ones most people change.' }, ...known, ...(book && book.sections.others ? [{ id: 'others', name: 'other', line: game === 'zomboid' ? 'from your mods, and what\'s new in the game.' : 'from your mods.' }] : [])];
}
const isSection = (name) => name === 'text' ? Boolean(games()) : sectionList().some(({ id }) => id === name);

function newBook(items, sections, basics) {
  const all = new Map(items.map((item) => [item.id, item]));
  for (const groups of Object.values(sections)) for (const group of groups) { group.top = group.top.filter((id) => all.has(id)); group.rest = group.rest.filter((id) => all.has(id)); }
  if (sections.others && !sections.others.some((group) => group.top.length + group.rest.length)) delete sections.others;
  sections.basics = [{ name: '', top: basics.filter((id) => all.has(id)), rest: [] }];
  book = { of: current, items: all, edits: new Map(), wrong: new Set(), sections, presets: [], raw: null };
  for (const [section, groups] of Object.entries(sections)) if (section !== 'basics') for (const group of groups) for (const id of [...group.top, ...group.rest]) Object.assign(all.get(id), { section, group: group.name });
  for (const item of all.values()) item.say = [item.name, item.about, item.key, item.key.replace(/[-_.]/g, ''), (item.choices || []).map(([, label]) => label).join(' '), item.group, sectionList().find(({ id }) => id === item.section)?.name].join(' ').toLowerCase();
}

// ---------- changes ----------

// A spare one is only on the page once it's different from normal.
const showable = (item) => !item.gone && !(item.spare && (nowOf(item.id) === null || same(nowOf(item.id), item.usual)));
// Different from how the game comes, with what you changed. Who gets in, what the server is called and what it's linked to don't count:
// those are yours to fill in, so they have no normal, and "revert all" should never open the server or lock someone out.
function differs(id) {
  const item = book.items.get(id), now = nowOf(id);
  if (!showable(item) || item.usual === undefined || item.kind === 'secret' || SERVERS_OWN.includes(item.key) || (now === null && !book.edits.has(id))) return false;
  return item.kind === 'number' ? !same(now, item.usual) : now !== item.usual;
}
const changedOnes = () => (book ? [...book.items.keys()].filter(differs) : []);
function putEdit(id, value) {
  const item = book.items.get(id);
  if (item.kind === 'secret' ? value === '' && !item.set : item.kind === 'number' ? same(value, item.value) : value === item.value) book.edits.delete(id); else book.edits.set(id, value);
}
function setItem(id, value, from) {
  const done = [id];
  book.wrong.delete(id);
  putEdit(id, value);
  for (const [key, one] of linkedTo(book.items.get(id).key, value)) { const other = 'world:' + key; if (book.items.has(other)) { book.wrong.delete(other); putEdit(other, one); done.push(other); } }
  for (const one of drawn) if (done.includes(one.id) && one !== from) one.show(nowOf(one.id));
  drawState();
}
const settingsDirty = () => Boolean(book) && (book.edits.size > 0 || book.wrong.size > 0 || Boolean(book.file && wholeFile() !== book.file.shown));

function said(item, value) {
  if (item.kind === 'switch') return (value === 'true') !== Boolean(item.flip) ? 'on' : 'off';
  if (item.kind === 'menu') return ((item.choices.find(([one]) => one === value) || [])[1] || value).toLowerCase();
  return value === '' ? 'nothing' : value.length > 30 ? 'what it was' : item.kind === 'number' ? String(Number(toPage(item, value))) : value;
}

// ---------- a row ----------

// A number in ticks or milliseconds is in seconds on the page. What's below 0 has a meaning of its own, so that stays.
const toPage = (item, value) => (item.per && Number(value) > 0 ? String(Number(value) / item.per) : value);
const toGame = (item, value) => (item.per && Number(value) > 0 ? String(Math.round(Number(value) * item.per)) : value);
const boundsOf = (item) => (item.high >= 1e9 ? item.low + ' or more' : 'from ' + item.low + ' to ' + toPage(item, item.high));
const numberRule = (item) => 'use a ' + (item.whole && !item.per ? 'whole ' : '') + 'number ' + (item.high >= 1e9 ? 'of ' : '') + boundsOf(item) + '.';
const fitsNumber = (item, value) => (item.whole ? /^-?\d{1,10}$/ : /^-?\d{1,10}(\.\d{1,6})?$/).test(value) && Number(value) >= item.low && Number(value) <= item.high;
function whitelistRow(id, area) {
  const row = make('button', 'folder goes'), text = make('span', '', 'whitelist');
  row.type = 'button';
  text.append(make('small', '', said(book.items.get(id), nowOf(id)) + '.' + ' change it on the players page.'));
  row.append(text);
  row.onclick = () => openPage('players');
  drawn.push({ id, area, row, show() {} });
  return row;
}

// "area" is where it's drawn, so that place can be drawn again without the others. In a search and in the box with changes it also says where it
// lives, and in that box there's a button to put it back.
function settingRow(id, area) {
  const item = book.items.get(id), { key, kind, name } = item, row = make('label', 'setting'), text = make('span'), problem = make('small', 'bad'), notes = [], one = { id, area, row };
  const control = make(kind === 'menu' ? 'select' : kind === 'text' || kind === 'line' ? 'textarea' : 'input');
  if (item.about) notes.push(item.about);
  if (WHITELIST.includes(key)) return whitelistRow(id, area);
  // How it normally is, once it's something else. What it can be is said when it can't be what was typed.
  if ((kind === 'number' || kind === 'menu') && area !== 'changed' && item.usual !== undefined && item.usual !== '' && item.value !== null && !same(item.value, item.usual) && said(item, item.usual) !== 'normal') notes.push('normally ' + said(item, item.usual) + '.');
  problem.setAttribute('role', 'alert');
  text.append(make('span', '', name));
  if (notes.length) text.append(make('small', '', notes.join(' ')));
  if (area !== 'page') text.append(make('small', 'where', 'in ' + sectionList().find((section) => section.id === item.section).name));
  text.append(problem);
  if (kind === 'menu') {
    control.append(...item.choices.map(([value, label]) => new Option(label.toLowerCase(), value)));
    if (item.choices.some(([, label]) => label.length > 16)) row.classList.add('picks');  // on a phone it goes under its name, instead of squeezing it
  }
  else if (kind === 'number') {
    control.type = item.slide ? 'range' : 'number';
    if (!item.slide && item.high >= 1e6) row.classList.add('long');  // room for all of its digits
    control.min = toPage(item, item.low);
    control.max = toPage(item, item.high);
    control.step = item.whole && !item.per ? 1 : 'any';
    control.inputMode = item.low < 0 ? 'text' : item.whole && !item.per ? 'numeric' : 'decimal';
    if (!item.slide) control.onwheel = () => control.blur();  // scrolling the page with the mouse on a number shouldn't change it
  } else if (kind === 'switch') { control.type = 'checkbox'; control.className = 'switch-box'; control.setAttribute('role', 'switch'); }
  else if (kind === 'secret') { control.type = 'password'; control.autocomplete = 'off'; row.classList.add('wide'); }
  else { control.rows = 1; control.maxLength = 2000; row.classList.add('wide'); }
  control.spellcheck = false;
  const number = item.slide && make('output', 'number');
  const slid = (value) => {  // the number next to the slider, and how far the track is filled
    number.textContent = value;
    control.style.setProperty('--at', (value - item.low) / (item.high - item.low));
  };
  one.show = (value) => {
    problem.textContent = '';
    control.removeAttribute('aria-invalid');
    const unknown = value === null;  // a game rule while the server is off
    control.disabled = unknown;
    if (kind === 'switch') control.checked = !unknown && (value === 'true') !== Boolean(item.flip);
    else if (kind === 'secret') { control.value = value || ''; control.placeholder = item.set ? 'there is one. type another to replace it' : 'none yet'; }
    else {
      if (kind === 'menu' && !unknown && ![...control.options].some((option) => option.value === value)) control.append(new Option(value, value));  // whatever it says now stays a choice
      const shown = kind === 'number' ? toPage(item, value) : value;
      if (control.value !== shown) control.value = unknown ? '' : shown;
      if (item.slide) slid(value);
    }
  };
  control.oninput = () => {
    const line = key === 'ServerWelcomeMessage' ? ' <LINE> ' : ' ';
    const value = kind === 'switch' ? String(control.checked !== Boolean(item.flip)) : kind === 'line' || (kind === 'text' && item.which !== 'file') ? control.value.replace(/\s*\n\s*/g, line) : kind === 'text' ? control.value : toGame(item, control.value.trim());
    const fine = kind !== 'number' || fitsNumber(item, value);
    if (item.slide) slid(value);
    problem.textContent = fine ? '' : numberRule(item);
    control.setAttribute('aria-invalid', String(!fine));
    if (fine) return setItem(id, kind === 'number' && item.whole ? String(Number(value)) : value, one);
    book.wrong.add(id);
    drawState();
  };
  if (item.slide) {
    // The knob only looks held once you really move it. A finger that scrolls the page over the slider is a pointer that gets
    // cancelled right away, and phones count it as :active, so that isn't used for the look.
    // Some phones also move the knob to where the finger landed. When that finger turns out to scroll, the value goes back.
    let soon = 0, touched = null;
    const hold = (on) => { clearTimeout(soon); control.classList.toggle('held', on); };
    control.addEventListener('pointerdown', (event) => {
      if (event.pointerType === 'mouse') return hold(true);
      touched = { value: control.value, sure: false };
      clearTimeout(soon);
      soon = setTimeout(() => { if (touched) touched.sure = true; hold(true); }, 150);
    });
    control.addEventListener('input', () => { if (!touched || touched.sure) hold(true); });
    control.addEventListener('pointercancel', () => {
      const was = touched;
      touched = null;
      hold(false);
      if (was && control.value !== was.value) { control.value = was.value; control.oninput(); }
    });
    for (const event of ['pointerup', 'lostpointercapture', 'blur', 'change']) control.addEventListener(event, () => { if (event !== 'lostpointercapture') touched = null; hold(false); });
    const both = make('span', 'slide');
    number.setAttribute('aria-hidden', 'true');  // a slider says its own number
    control.setAttribute('aria-label', name);
    both.append(control, number);
    row.classList.add('slides');
    row.append(text, both);
  } else if (kind === 'menu') {
    const both = make('span', 'pop');  // draws the arrows
    both.append(control);
    row.append(text, both);
  } else if (kind === 'secret') {
    control.setAttribute('aria-label', name);
    row.append(text, withEye(control));
  } else row.append(text, control);
  if (area === 'changed') {
    one.put = make('button', 'plain words put');
    one.put.type = 'button';
    one.put.textContent = item.usual === '' ? 'empty it' : 'revert to ' + said(item, item.usual);
    one.put.onclick = (event) => { event.preventDefault(); setItem(id, item.usual); };
    row.append(one.put);
  }
  drawn.push(one);
  one.show(nowOf(id));
  mark(one);
  return row;
}
function mark(one) {
  one.row.classList.toggle('changed', book.edits.has(one.id) || book.wrong.has(one.id));
  if (one.put) one.put.hidden = !differs(one.id);
}

// ---------- drawing them ----------

const settingCard = (ids, area) => { const card = make('div', 'glass box'); card.append(...ids.map((id) => settingRow(id, area))); return card; };
// A place is drawn again. A number that can't be right isn't in your changes, so when its row goes, it's as it was.
function clearArea(area) {
  for (const one of drawn) if (one.area === area && book && !drawn.some((other) => other !== one && other.id === one.id)) book.wrong.delete(one.id);
  drawn = drawn.filter((one) => one.area !== area);
}

const rulesOff = (ids) => ids.some((id) => book.items.get(id).which === 'rule' && book.items.get(id).value === null);
function drawSection(id) {
  const section = sectionList().find((one) => one.id === id), box = $('setBody');
  setText('setTitle', section.name);
  setText('setLine', section.line);
  clearArea('page');
  $('presetBox').hidden = id !== 'basics' || !book || !book.presets.length;
  if (!book) return box.replaceChildren();
  let off = false;
  const parts = (book.sections[id] || []).map((group) => {
    const seen = (ids) => ids.filter((one) => showable(book.items.get(one)));
    let top = seen(group.top), rest = seen(group.rest);
    if (rest.length < 3 || !top.length) { top = [...top, ...rest]; rest = []; }  // too few to fold away
    if (!top.length) return null;
    off = off || rulesOff([...top, ...rest]);
    const part = make('section'), card = settingCard(top, 'page');
    if (group.name) part.append(make('h3', '', group.name));
    if (rest.length) {
      const more = make('button', 'plain fold', 'show ' + rest.length + ' more');
      more.type = 'button';
      more.setAttribute('aria-expanded', 'false');
      more.onclick = () => { const rows = rest.map((one) => settingRow(one, 'page')); more.replaceWith(...rows); feel(); (rows[0].querySelector('input,select,textarea') || more).focus({ preventScroll: true }); };
      card.append(more);
    }
    part.append(card);
    return part;
  });
  $('setOff').hidden = !off;
  box.replaceChildren(...parts.filter(Boolean));
  feel();
}

function hits() {
  const wanted = sought.toLowerCase().split(/\s+/).filter(Boolean), found = [...book.items.values()].filter((item) => showable(item) && wanted.every((word) => item.say.includes(word))).map((item) => item.id), n = found.length, first = found.slice(0, 40);
  // The file has a few more in it than this page shows.
  const fresh = !n && book.file && wanted.join(' ').length > 2 && ['seed', 'kind of world', 'type', 'flat', 'amplified', 'large biomes', 'hardcore', 'villages and other structures'].some((one) => one.includes(wanted.join(' ')));
  const spare = !n && [...book.items.values()].find((item) => !item.gone && item.spare && wanted.every((word) => item.say.includes(word)));
  const line = spare ? spare.key : !n && book.file && [...book.file.shown.matchAll(lineOf('([a-z][\\w.-]*)'))].map((one) => one[1]).find((key) => wanted.every((word) => (key + ' ' + key.replace(/[-.]/g, '')).includes(word)));
  setText('setFound', n ? n + (n === 1 ? ' setting' : ' settings') + (n > first.length ? ', and the first ' + first.length + ' are here' : '') : fresh ? 'you choose that when you create a new world, on the game page.' : line ? line + ' is under "edit as text".' : 'nothing by that name. try another word.');
  return n ? [settingCard(first, 'search')] : [];
}
const seeking = () => Boolean(sought && book);
// The results take the place of the section, and on a phone of the list, under what you're typing.
function drawSearch() {
  clearArea('search');
  const on = seeking(), rows = on ? hits() : [];
  $('setFound').hidden = !on;
  $('setHits').hidden = !on;
  $('setHits').replaceChildren(...rows);
  $('setLists').hidden = on && !wide.matches;
  $(wide.matches ? 'setSearch' : 'setHere').append($('setHits'));
  feel();
}
function seek(text) {
  sought = text.trim();
  if ($('setFind').value.trim() !== sought) $('setFind').value = text;
  placeParts();
  drawSearch();
}

// The list, the box with how many are changed, and the bar to save with.
function drawState() {
  const game = games(), sections = sectionList(), edits = book ? [...new Set([...book.edits.keys(), ...book.wrong])] : [], early = Boolean(book && book.early);
  $('groupServer').closest('section').hidden = !game && $('backupsBox').hidden;
  $('setBox').hidden = $('setSeek').hidden = $('editRaw').hidden = !game || early;
  $('setEarly').hidden = !early;
  if (!game) { $('glanceBox').hidden = true; return; }
  if ($('setList').children.length !== sections.length || $('setList').dataset.game !== game) {
    $('setList').dataset.game = game;
    $('setList').replaceChildren(...sections.map(({ id, name, line }) => {
      const part = make('section', 'part'), head = make('h3'), button = make('button', 'folder'), text = make('span', '', name);
      button.type = 'button';
      button.dataset.part = id;
      text.append(make('small', '', line));
      button.append(text);
      button.onclick = () => openPart(id);
      head.append(button);
      part.append(head);
      return part;
    }));
    placeParts();
  }
  for (const button of $('setList').querySelectorAll('.folder')) {
    const { id, line } = sections.find((one) => one.id === button.dataset.part), n = id === 'basics' ? 0 : edits.filter((one) => book.items.get(one)?.section === id).length, note = button.querySelector('small');
    note.textContent = n ? n + (n === 1 ? ' change' : ' changes') + ' not saved yet' : line;
    note.classList.toggle('wait', n > 0);
  }
  if ($('setFind').placeholder === '' || book) $('setFind').placeholder = book && !early ? 'search all ' + [...book.items.values()].filter(showable).length + ' settings' : 'search all settings';
  for (const one of drawn) mark(one);
  drawGlance();
  drawBar(edits.filter((one) => one !== 'the text').length);
}

function drawGlance() {
  const n = changedOnes().length, box = $('glanceBox'), open = !$('glanceRest').hidden;
  box.hidden = !book || Boolean(book.early) || (Boolean(partShown) && !wide.matches);
  $('glance').disabled = !n && !open;
  box.classList.toggle('calm', !n);
  setText('glanceCount', String(n));
  setText('glanceTitle', n ? (n === 1 ? 'setting' : 'settings') + ' changed from normal' : 'nothing changed yet');
  setText('glanceText', n ? (open ? 'each one also has its own place in the settings.' : 'a quick look at what you\'ve changed so far.') : 'the game plays how its makers meant it.');
  if (open) { growGlance(); drawRevert(); }
}

let settling = false;  // just saved: the bar stays where it is until its tick has been seen
function drawBar(n) {
  const changed = settingsDirty();
  $('saveBar').hidden = !changed && !settling;
  $('editSave').disabled = !changed || book.wrong.size > 0;
  if (!changed) return;
  // When it's used: a game rule right away, server.properties and Zomboid's world after a restart, and of Zomboid's other file it depends.
  const later = [...book.edits.keys()].map((id) => book.items.get(id).later), off = last.status === 'offline' || last.status === 'crashed';
  if (!later.length && !book.wrong.size) later.push(true);  // something else in the text
  const when = off || !later.length ? '' : later.every(Boolean) ? 'after a restart.' : later.some(Boolean) ? 'some right away, the rest after a restart.' : 'right away, also while people are playing.';
  setText('editNote', (n > 1 ? n + ' changes' : n ? '1 change' : 'changes') + ' not saved yet');
  setText('editWhen', when && 'the game uses ' + (n > 1 ? 'them ' : 'it ') + when);
}

// ---------- what you changed ----------

// It unfolds under the box. What you put back stays in there until it's closed, so nothing moves away under your finger.
function openGlance(on) {
  clearArea('changed');
  $('changedRows').replaceChildren(...(on ? changedOnes().map((id) => settingRow(id, 'changed')) : []));
  $('revertRow').hidden = !on || !changedOnes().length;
  $('glanceRest').hidden = !on;
  $('glance').setAttribute('aria-expanded', String(on));
  if (on) feel();
  if (book) drawState();
}
// All of them at once. Like every change it waits for the save button, and "discard" takes it back. The button stays until the box is
// closed, so nothing jumps.
function drawRevert() {
  const any = changedOnes().length > 0;
  if (any) $('revertRow').hidden = false;
  $('revertAll').disabled = !any;
}
function revertAll() {
  // Some menus fill in numbers of their own, so it looks again until there's nothing left.
  for (let round = 0; round < 3; round++) for (const id of changedOnes()) setItem(id, book.items.get(id).usual);
}
// Something changed further down while it's open. It's added, and the page moves along, so what you're using stays where it is.
function growGlance() {
  const fresh = changedOnes().filter((id) => !drawn.some((one) => one.area === 'changed' && one.id === id)), tall = $('glanceBox').offsetHeight;
  if (!fresh.length) return;
  $('changedRows').append(...fresh.map((id) => settingRow(id, 'changed')));
  feel();
  if (view === 'config') scrollBy(0, $('glanceBox').offsetHeight - tall);
}

// ---------- getting them ----------

async function loadSettings() {
  if (!owner() || !games() || settingsDirty()) return;
  const id = current, game = games();
  try {
    const data = await (game === 'zomboid' ? api('/api/' + id + '/options', { op: 'read' }) : files({ op: 'read', path: 'server.properties' }));
    if (id !== current || settingsDirty()) return;  // unless you already started
    if (game === 'zomboid') showZomboid(data); else { showMinecraft(data); loadRules(); }
  } catch (error) { failed(error); }
}
// They're here, or here again. Only what's different is drawn again when the same settings are on the page.
function showSettings(fresh) {
  if (fresh && !$('glanceRest').hidden) openGlance(true);  // these are other rows now
  if (fresh || !drawn.some((one) => one.area === 'page')) { drawState(); if (isSection(partShown) && partShown !== 'text') drawSection(partShown); if (partShown === 'text') openText(); if (sought) drawSearch(); }
  else { for (const one of drawn) if (!book.wrong.has(one.id)) one.show(nowOf(one.id)); drawState(); }
}
function closeSettings() {
  book = null;
  openGlance(false);
  drawn = [];
  seek('');
  $('setBody').replaceChildren();
  $('editText').value = '';
  $('saveBar').hidden = $('presetBox').hidden = $('glanceBox').hidden = true;
  editProblem('');
}

// ---------- minecraft ----------

const lineOf = (key) => new RegExp('^[ \\t]*' + key + '[ \\t]*[=:][ \\t]*(.*)$', 'gm');
function getSetting(text, key, usual) {
  const found = [...text.matchAll(lineOf(key.replace(/\./g, '\\.')))].pop();
  return !found ? usual : found[1].replace(/\\(u[0-9a-fA-F]{4}|.)/g, (all, c) => (c.length > 1 ? String.fromCharCode(parseInt(c.slice(1), 16)) : { n: '\n', t: '\t', r: '\r', f: '\f' }[c] || c));
}
function putSetting(text, key, value) {
  const line = key + '=' + value.replace(/[\\=:#!]/g, '\\$&').replace(/\n/g, '\\n').replace(/^ /, '\\ ');
  const found = [...text.matchAll(lineOf(key.replace(/\./g, '\\.')))].pop();
  return found ? text.slice(0, found.index) + line + text.slice(found.index + found[0].length) : text.replace(/\n*$/, '\n') + line + '\n';
}
const fileItems = () => [...book.items.values()].filter((item) => item.which === 'file');
const inFile = (text, item) => { const value = getSetting(text, item.key, item.usual ?? ''); return item.kind === 'switch' ? value.toLowerCase() : item.key === 'resource-pack-prompt' ? promptText(value) : value; };
// The game wants this one line as json, like {"text":"hi"}. On the page it's only the words. What says more than that, like a color, stays as it is.
const asJson = (text) => { try { return JSON.parse(text); } catch { return undefined; } };
function promptText(value) {
  const found = asJson(value);
  return typeof found === 'string' ? found : found && !Array.isArray(found) && typeof found.text === 'string' && Object.keys(found).length === 1 ? found.text : value;
}
const promptLine = (words) => { const found = asJson(words); return !words || (found && typeof found === 'object') ? words : JSON.stringify({ text: words }); };
const forFile = (item, value) => (item.key === 'resource-pack-prompt' ? promptLine(value) : value);
// server.properties the way it will be: what you typed in the text, if you did, with your other changes in it. What this page has no
// control for stays as it is.
function wholeFile() {
  return fileItems().reduce((text, item) => (book.edits.has(item.id) && inFile(text, item) !== book.edits.get(item.id) ? putSetting(text, item.key, forFile(item, book.edits.get(item.id))) : !book.edits.has(item.id) && inFile(text, item) !== item.value ? putSetting(text, item.key, forFile(item, item.value)) : text), book.file.typed);
}

function minecraftItem([id, name, about, kind, usual]) {
  const rule = id.startsWith('rule:'), key = rule ? id.slice(5) : id, item = { id: rule ? id : 'file:' + key, key, which: rule ? 'rule' : 'file', name, about, usual, value: null, later: !rule, spare: MINECRAFT_SPARE.includes(key) };
  if (typeof kind === 'string') item.kind = kind;
  else if (typeof kind[0] === 'number') Object.assign(item, { kind: 'number', low: kind[0], high: kind[1], slide: kind[2] === 'slide', per: Number(kind[2]) || 0, whole: true });
  else Object.assign(item, { kind: 'menu', choices: kind.map((one) => [].concat(one, one).slice(0, 2)) });
  return item;
}
const itemId = (id) => (id.startsWith('rule:') ? id : 'file:' + id);
function showMinecraft(data) {
  const all = MINECRAFT.flatMap(([, , , ...groups]) => groups.flatMap(([, ...list]) => list.filter((one) => one !== '--').map(minecraftItem))), known = new Set(all.map((item) => item.key));
  // What's in the file and has no control: what a mod adds, or a newer Minecraft.
  const others = [...new Set([...data.text.matchAll(lineOf('([\\w.-]+)'))].map((one) => one[1]))].filter((key) => !TEXT_ONLY.includes(key) && !known.has(key));
  const made = [...all.map((item) => item.id), ...others].join(), fresh = !book || book.of !== current || book.made !== made;
  if (fresh) {
    const sections = Object.fromEntries(MINECRAFT.map(([id, , , ...groups]) => [id, groups.map(([name, ...list]) => { const fold = list.indexOf('--'), ids = (part) => part.map((one) => itemId(one[0])); return { name, top: ids(fold < 0 ? list : list.slice(0, fold)), rest: ids(fold < 0 ? [] : list.slice(fold + 1)) }; })]));
    if (others.length) sections.others = [{ name: '', top: others.slice(0, 8).map(itemId), rest: others.slice(8).map(itemId) }];
    newBook([...all, ...others.map((key) => minecraftItem([key, key.replace(/[-_.]/g, ' '), '', /^(true|false)$/i.test(getSetting(data.text, key, '')) ? 'switch' : 'line', undefined]))], sections, MINECRAFT_BASICS.map(itemId));
    book.made = made;
  }
  book.file = { path: data.path, mark: data.mark, shown: data.text, typed: data.text };
  for (const item of fileItems()) item.value = inFile(data.text, item);
  showSettings(fresh);
}

// The game rules. The game keeps these in the world, so they're only known while it runs.
async function loadRules() {
  const page = book, ready = Boolean(last && last.console && last.status === 'online');
  if (!page || !page.file) return;
  let rules = null;
  if (ready) try { ({ rules } = await api('/api/' + page.of + '/rules', {})); } catch (error) { if (error.status === 401) return showLogin(); }
  if (page !== book) return;
  let moved = false;
  for (const item of page.items.values()) {
    if (item.which !== 'rule') continue;
    const gone = Boolean(rules) && !(item.key in rules), value = rules && !gone ? String(rules[item.key]) : null;
    moved = moved || gone !== Boolean(item.gone) || (value === null) !== (item.value === null);
    item.gone = gone;
    item.value = value;
    if (page.edits.get(item.id) === value || value === null) page.edits.delete(item.id);
  }
  const typing = document.activeElement && document.activeElement.closest('#setBody,#setHits') && ['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName) && document.activeElement.type !== 'checkbox';
  showSettings(moved && !typing);
}

// Minecraft writes this file again each time it starts. So if it changed since it was opened, put the same changes in the new one.
async function saveFile(file, text) {
  const write = (what, mark) => files({ op: 'write', path: file.path, text: what, mark });
  try { return await write(text, file.mark); } catch (error) {
    const redo = (onto) => fileItems().reduce((all, item) => { const wanted = inFile(text, item); return wanted === inFile(file.shown, item) ? all : putSetting(all, item.key, forFile(item, wanted)); }, onto);
    if (error.status !== 409 || redo(file.shown) !== text) throw error;  // something else was edited too, as text
    const fresh = await files({ op: 'read', path: file.path });
    if (fresh.mark === file.mark) throw error;  // it was something else
    return write(redo(fresh.text), fresh.mark);
  }
}

// ---------- saving ----------

const pruned = (page) => { for (const [id, value] of [...page.edits]) { page.edits.delete(id); if (page === book) putEdit(id, value); } };  // what's in now is no change any more
async function saveMinecraft(page) {
  const { file } = page, text = wholeFile();
  if (text !== file.shown) {
    const typed = file.typed, data = await saveFile(file, text);
    if (page !== book) return;
    page.file = { path: data.path, mark: data.mark, shown: data.text, typed: file.typed === typed ? data.text : file.typed };
    for (const item of fileItems()) item.value = inFile(data.text, item);
    pruned(page);
    if (page.raw && page.file.typed === data.text) keepPlace(data.text);
  }
  for (const [id, value] of [...page.edits]) {
    const item = page.items.get(id);
    if (item.which !== 'rule') continue;
    await api('/api/' + page.of + '/rule', { rule: item.key, value: JSON.parse(value) });
    item.value = value;
    if (page.edits.get(id) === value) page.edits.delete(id);
  }
}
// Put the saved text in the box. The cursor stays where it was.
function keepPlace(text) {
  const box = $('editText'), at = [box.selectionStart, box.selectionEnd], down = box.scrollTop, across = box.scrollLeft;
  if (box.value === text) return;
  box.value = text;
  if (document.activeElement === box) box.setSelectionRange(...at);
  box.scrollTop = down;
  box.scrollLeft = across;
}

async function saveSettings() {
  const page = book, button = $('editSave'), held = document.activeElement === button;
  if (!page || button.disabled) return;
  const later = [...page.edits.keys()].map((id) => page.items.get(id).later), off = last.status === 'offline' || last.status === 'crashed';
  let done = false;
  editProblem('');
  await spin(button, async () => {
    try {
      await (page.file ? saveMinecraft(page) : saveZomboid(page));
      done = settling = true;
      toast(off ? 'saved, for the next start' : later.length && !later.some(Boolean) ? 'saved, and in use right away' : 'saved. restart the server when it suits you');
      refresh();
    } catch (error) { if (error.status === 401) return showLogin(); editProblem(error.message); }
    if (page === book) showSettings(false);
  }, 'saving…');
  if (!done) return;
  ticked(button);
  setTimeout(() => {
    settling = false;
    if (book) drawState();
    if (held && document.activeElement === document.body) $(partShown && isSection(partShown) ? 'setTitle' : 'glance').focus({ preventScroll: true });  // the button that was pressed is gone
  }, 1300);
}
function editProblem(text) { $('editProblem').textContent = text || ''; $('editProblem').hidden = !text; }

function discardSettings() {
  book.edits.clear();
  book.wrong.clear();
  if (book.file) book.file.typed = book.file.shown;
  editProblem('');
  showSettings(false);
  if (book.raw) { book.raw = null; if (partShown === 'text') openText(); }
  loadSettings();  // the server may have written to the file since
}

// ---------- the same as text ----------

// For who's used to it. It's always the same settings: what you change here shows in the controls, and the other way around.
const TEXTS = { file: 'server.properties', game: 'server', world: 'world' };
async function openText(which) {
  const page = book;
  if (!page || page.early) return;
  which = which || page.raw || (page.file ? 'file' : 'game');
  const kept = page.wrong.has('the text') && page.raw === which;  // there's still something wrong in it, so don't throw it away
  $('textFiles').hidden = Boolean(page.file);
  for (const button of $('textFiles').children) button.setAttribute('aria-pressed', String(button.dataset.file === which));
  $('editText').setAttribute('aria-label', 'the ' + TEXTS[which] + ' settings as text');
  setText('textNote', page.file ? 'this is server.properties. the game rules aren\'t in it, because minecraft keeps those in the world.' : 'lines that start with ' + (which === 'game' ? '#' : '--') + ' are zomboid\'s own notes, and it writes those again by itself.');
  if (kept) return;
  if (page.file) { page.raw = which; keepPlace(wholeFile()); return; }
  try {
    const { text } = await api('/api/' + page.of + '/options', { op: 'text', which });
    if (page !== book) return;
    page.raw = which;
    page.text = text;
    keepPlace(writeText(which, text));
  } catch (error) { failed(error); }
}
function typedText() {
  const text = $('editText').value;
  if (!book || !book.raw) return;
  book.wrong.delete('the text');
  let problem = '';
  if (book.file) {
    book.file.typed = text;
    for (const item of fileItems()) putEdit(item.id, inFile(text, item));
  } else try { takeText(book.raw, text); } catch (error) { problem = error.message; book.wrong.add('the text'); }
  editProblem(problem);
  drawState();
}

// app.js calls this once, when the page is there.
function startSettings() {
  $('setFind').oninput = () => seek($('setFind').value);
  $('setFind').onkeydown = (event) => { if (event.key === 'Escape' && $('setFind').value) { event.stopPropagation(); seek(''); } };
  $('glance').onclick = () => openGlance($('glanceRest').hidden);
  $('revertAll').onclick = revertAll;
  folded.push(() => openGlance(false));
  $('editSave').onclick = saveSettings;
  $('editDiscard').onclick = () => ask('discard your changes? the settings go back to what was last saved.', 'discard changes', discardSettings, true);
  $('editRaw').onclick = () => openPart('text');
  $('editText').oninput = typedText;
  for (const button of $('textFiles').children) button.onclick = () => { if (book.wrong.has('the text')) $('editText').focus(); else openText(button.dataset.file); };  // the problem is right below it
  document.addEventListener('keydown', (event) => { if (event.key === 's' && (event.ctrlKey || event.metaKey) && view === 'config' && settingsDirty()) { event.preventDefault(); saveSettings(); } });
  $('presetPick').onchange = () => { const name = $('presetPick').value; $('presetPick').value = ''; if (name) usePreset(name); };
}
