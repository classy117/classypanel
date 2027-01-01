'use strict';
// Opens the real page in a made-up browser, to see that it starts, and that the console's suggestions do what they should.
// It knows nothing about looks: no sizes, no styles. Run with: node tests/page.js   (test_panel.py does too, if node is there)
// With "iphone" or "android" after it, it's a phone, and the haptics are tried too. With "app", it's one with more pcs.
const fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
// The console's lists aren't shipped: python3 app/lists.py make 26.4 tests/lists makes them from Mojang's server, once.
const STATIC = path.join(__dirname, '../app/static/'), LISTS = path.join(__dirname, 'lists/');
const text = (name) => fs.readFileSync((['commands.js', 'names.js'].includes(name) ? LISTS : STATIC) + name, 'utf8');

const NOTHING = { addColorStop() {}, width: 9 }, DRAWS = () => NOTHING, PEN = { get: (all, name) => all[name] || DRAWS, set: (all, name, value) => { all[name] = value; return true; } };
class Event { constructor(type, more) { Object.assign(this, { type, bubbles: true, defaultPrevented: false }, more); } preventDefault() { this.defaultPrevented = true; } stopPropagation() { this.stopped = true; } }
class Target {
  constructor() { this.heard = {}; }
  addEventListener(type, work, first) { (this.heard[(first === true ? 'first ' : '') + type] ||= []).push(work); }
  removeEventListener() {}
  fire(type, more) {
    const event = new Event(type, { target: this, ...more });
    for (const work of (this !== document && document.heard['first ' + type]) || []) work.call(document, event);
    for (let at = this; at && !event.stopped; at = event.bubbles ? at.parentNode || (at === document ? window : null) : null) {
      event.currentTarget = at;
      for (const work of [at['on' + type], ...(at.heard[type] || [])]) if (work) work.call(at, event);
    }
    return event;
  }
}
const camel = (name) => name.replace(/-(\w)/g, (_, c) => c.toUpperCase());
class Node extends Target {
  get nodeType() { return this.tagName === '#TEXT' ? 3 : 1; }
  constructor(tag) { super(); Object.assign(this, { tagName: tag.toUpperCase(), childNodes: [], attributes: {}, parentNode: null, data: '', value: '', scrollTop: 0, scrollHeight: 0, clientHeight: 0, offsetHeight: 0, offsetWidth: 0 });
    this.style = { setProperty() {}, removeProperty() {}, getPropertyValue: () => '' };
    this.dataset = new Proxy({}, { get: (_, k) => this.attributes['data-' + k], set: (_, k, v) => { this.attributes['data-' + k] = String(v); return true; } });
    const list = () => (this.attributes.class || '').split(/\s+/).filter(Boolean), put = (all) => { this.attributes.class = [...new Set(all)].join(' '); };
    this.classList = { contains: (c) => list().includes(c), add: (...c) => put([...list(), ...c]), remove: (...c) => put(list().filter((x) => !c.includes(x))), replace: (a, b) => put(list().map((x) => (x === a ? b : x))),
      toggle: (c, on = !list().includes(c)) => { put(on ? [...list(), c] : list().filter((x) => x !== c)); return on; } };
  }
  get children() { return this.childNodes.filter((n) => n.tagName !== '#TEXT'); }
  get firstElementChild() { return this.children[0] || null; } get lastChild() { return this.childNodes.at(-1) || null; } get childElementCount() { return this.children.length; }
  get textContent() { return this.data + this.childNodes.map((n) => n.textContent).join(''); }
  set textContent(value) { this.replaceChildren(...(value === '' ? [] : [String(value)])); }
  get isConnected() { return this === document.documentElement || Boolean(this.parentNode && this.parentNode.isConnected); }
  get options() { return this.children; }
  setAttribute(k, v) { this.attributes[k] = String(v); } getAttribute(k) { return this.attributes[k] ?? null; } removeAttribute(k) { delete this.attributes[k]; } hasAttribute(k) { return k in this.attributes; }
  append(...nodes) { for (let n of nodes) { if (!(n instanceof Node)) { const t = new Node('#text'); t.data = String(n); n = t; } n.remove(); n.parentNode = this; this.childNodes.push(n); } }
  prepend(...nodes) { const held = this.childNodes.splice(0); this.append(...nodes); this.childNodes.push(...held); }
  remove() { if (this.parentNode) { const all = this.parentNode.childNodes; all.splice(all.indexOf(this), 1); this.parentNode = null; } }
  replaceChildren(...nodes) { for (const n of [...this.childNodes]) n.remove(); this.data = ''; this.append(...nodes); }
  put(where, nodes) { for (const n of nodes) if (n !== this && n instanceof Node) n.remove(); const parent = this.parentNode, at = parent.childNodes.indexOf(this) + where; const held = parent.childNodes.splice(at); parent.append(...nodes); parent.childNodes.push(...held); }
  after(...nodes) { this.put(1, nodes); } before(...nodes) { this.put(0, nodes); } replaceWith(...nodes) { this.put(0, nodes); this.remove(); }
  contains(node) { for (; node; node = node.parentNode) if (node === this) return true; return false; }
  matches(selector) { return selector.split(',').some((one) => {
    const parts = one.trim().replace(/\s*>\s*/g, ' ').split(/\s+(?![^[(]*[\])])/), fits = (node, part) => {
      part = part.replace(/:not\(([^)]*)\)/g, (_, no) => { if (node.matches(no)) part = null; return ''; });
      return [...part.matchAll(/([#.]?)([\w-]+)|\[([\w-]+)(?:="?([^\]"]*)"?)?\]/g)].every(([, kind, name, key, value]) => (key ? key in node.attributes && (value === undefined || node.attributes[key] === value) : kind === '#' ? node.id === name : kind === '.' ? node.classList.contains(name) : node.tagName === name.toUpperCase()));
    };
    if (!fits(this, parts.pop())) return false;
    let at = this.parentNode;
    while (parts.length && at) { if (fits(at, parts.at(-1))) parts.pop(); at = at.parentNode; }
    return !parts.length;
  }); }
  querySelectorAll(selector) { return this.children.flatMap((n) => [...(n.matches(selector) ? [n] : []), ...n.querySelectorAll(selector)]); }
  querySelector(selector) { return this.querySelectorAll(selector)[0] || null; }
  closest(selector) { for (let n = this; n; n = n.parentNode) if (n.matches(selector)) return n; return null; }
  cloneNode() { const same = new Node(this.tagName.toLowerCase()); Object.assign(same.attributes, this.attributes); same.append(...this.childNodes.map((n) => (n.cloneNode ? n.cloneNode() : n))); return same; }
  getBoundingClientRect() { return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }; }
  focus() { const old = document.activeElement; if (old === this || this.disabled) return; document.activeElement = this; if (old) old.fire('blur', { bubbles: false }); this.fire('focus', { bubbles: false }); }
  blur() { if (document.activeElement === this) { document.activeElement = document.body; this.fire('blur', { bubbles: false }); } }
  click() { if (!this.disabled) this.fire('click'); }
  setSelectionRange(a) { this.selectionStart = a; } select() {} scrollIntoView() {} scrollTo() {} scrollBy() {} setPointerCapture() {} showModal() { this.open = true; } close() { this.open = false; this.fire('close'); }
  requestSubmit() { this.fire('submit'); } getContext() { return this.pen ||= new Proxy({}, PEN); }
}
for (const [name, key] of Object.entries({ id: 'id', className: 'class', role: 'role', title: 'title', type: 'type', htmlFor: 'for', src: 'src', href: 'href' })) Object.defineProperty(Node.prototype, name, { get() { return this.attributes[key] || ''; }, set(v) { this.attributes[key] = String(v); } });
for (const name of ['hidden', 'disabled', 'checked', 'open', 'inert']) Object.defineProperty(Node.prototype, name, { get() { return name in this.attributes; }, set(v) { if (v) this.attributes[name] = ''; else delete this.attributes[name]; } });

const inPhoneApp = process.argv[2] === 'app', phone = inPhoneApp ? '' : process.argv[2], buzzes = [];
if (phone === 'iphone') Node.prototype.switch = false;
const window = globalThis, document = new Node('document');
Object.assign(window, { document, heard: {}, addEventListener: Target.prototype.addEventListener, removeEventListener() {}, fire: Target.prototype.fire, scrollTo() {}, scrollBy() {}, scrollY: 0, innerHeight: 800, innerWidth: 1200, Node, Option: function (label, value) { const n = new Node('option'); n.textContent = label; n.value = value; return n; }, Image: class {},
  MutationObserver: class { observe() {} }, ResizeObserver: class { observe() {} }, matchMedia: (what) => ({ matches: Boolean(phone || inPhoneApp) && what.includes('coarse'), addEventListener() {} }), File: class {}, location: { hostname: 'x', origin: 'https://x.example', search: '', hash: '', pathname: '/', reload() {} }, history: { replaceState() {}, back() {}, pushState() {} } });
window.window = window.parent = window;
let frames = 1;
window.requestAnimationFrame ||= (work) => setTimeout(() => work(1e6 + 50 * frames++), 5);  // time goes by faster here
window.cancelAnimationFrame ||= clearTimeout;
window.getComputedStyle ||= () => ({ paddingLeft: '10px', paddingRight: '24px', translate: 'none', scale: 'none' });
const store = () => { const all = {}; return { getItem: (k) => all[k] ?? null, setItem: (k, v) => { all[k] = String(v); }, removeItem: (k) => delete all[k] }; };
for (const [name, value] of Object.entries({ localStorage: store(), sessionStorage: store(), navigator: { userAgent: 'test', credentials: {}, ...(phone === 'android' && { vibrate: (pattern) => buzzes.push(pattern) }) } })) Object.defineProperty(window, name, { value, configurable: true });
globalThis.Path2D = class {};
document.createElement = (tag) => new Node(tag);
document.createElementNS = (_, tag) => new Node(tag);
document.documentElement = new Node('html');
document.append(document.documentElement);
document.scrollingElement = document.documentElement;
document.getElementById = (id) => document.querySelector('#' + id);
document.hidden = false;
let open = document.documentElement;
for (const [, close, tag, inside, words] of text('index.html').replace(/<!--.*?-->|<!doctype[^>]*>|<style>.*?<\/style>/gs, '').matchAll(/<(\/?)([\w-]+)((?:"[^"]*"|[^>"])*)>|([^<]+)/g)) {
  if (words) { if (words.trim()) open.append(words); continue; }
  if (tag === 'html') continue;
  if (close) { if (open.tagName === tag.toUpperCase()) open = open.parentNode; continue; }
  const node = new Node(tag);
  for (const [, name, value = ''] of inside.matchAll(/([\w-]+)(?:="([^"]*)")?/g)) node.attributes[name] = value;
  if ('value' in node.attributes) node.value = node.attributes.value;
  open.append(node);
  if (!/^(meta|link|img|input|path|rect|br)$/.test(tag) && !inside.endsWith('/')) open = node;
}
document.body = document.querySelector('body');
document.body.append = (script) => {  // a script the page asks for later
  Node.prototype.append.call(document.body, script);
  if (script.tagName !== 'SCRIPT') return;
  setTimeout(() => { vm.runInThisContext(text(script.src.slice(1)), { filename: script.src }); script.onload(); }, 5);
};
document.activeElement = document.body;

// A small server behind it
const asked = [];
let refuse = null, away = 0;
const state = { servers: [{ id: 'minecraft', tab: 'minecraft' }, { id: 'zomboid', tab: 'zomboid' }], id: 'minecraft', name: 'oakcraft', installed: true, host: 'homebase', now: Date.now(), build: 'x', version: '1', status: 'online', restarts: 0, uptime: 5000, can: ['rules', 'schedule'],
  players: { online: 2, max: 20, names: ['BlockyBea', 'MossyMo'], ids: {} }, memory: { used: 1e9, limit: 5e9 }, disk: { used: 1e9, total: 9e9 }, log: { reset: true, cursor: 'c', lines: [{ time: Date.now(), level: 'INFO', text: 'hello' }] }, chat: [], problems: [], files: true, console: true,
 unapplied: [], empty_wait: 180, when_empty: null, pace: null, job: null, backups: { items: [], next: 0, running: false, problem: null, copy: null } };
const number = (key, value, low, high) => ({ key, value, kind: 'number', low, high, usual: value, whole: Number.isInteger(high) && !String(value).includes('.'), about: '' });
const options = { presets: ['Apocalypse'], game: [number('MaxPlayers', '8', 1, 254), { key: 'PVP', value: 'true', kind: 'switch', about: 'players can fight', later: false }, { key: 'Open', value: 'true', kind: 'switch', usual: 'true', about: '', later: false }],
  world: [{ key: 'Zombies', value: '4', kind: 'menu', choices: [['1', 'Insane'], ['4', 'Normal']], usual: '4', about: '' }, number('ZombieConfig.PopulationMultiplier', '0.65', 0, 4), { key: 'SomeMod.Loud', value: 'true', kind: 'switch', about: 'very' }] };
const texts = { game: '# players can fight\nPVP=true\n\nMaxPlayers=8\n', world: 'SandboxVars = {\n    VERSION = 6,\n    Zombies = 4,\n    ZombieConfig = {\n        PopulationMultiplier = 0.65,\n    },\n    SomeMod = {\n        Loud = true,\n    },\n}\n' };
const properties = { path: 'server.properties', mark: 'a', text: 'motd=hi\nmax-players=20\nwhite-list=true\nlevel-name=world\nmymod.speed=3\n' }, rules = { keep_inventory: false, pvp: true, random_tick_speed: 3 };
const person = (name, more) => ({ id: '', name, listed: false, op: false, banned: false, reason: '', seen: 1, ...more });
window.fetch = async (where, { body } = {}) => {
  const request = body && JSON.parse(body), end = String(where).split('?')[0].split('/').pop();
  if (end === 'state' && away) { away--; throw new Error('no connection'); }
  asked.push([end, request]);
  if (end === 'command' && refuse) return { ok: false, status: 502, json: async () => ({ error: refuse }) };
  if (end === 'options' && request.op === 'save') for (const [key, value] of Object.entries(request.set)) options[request.which].find((one) => one.key === key).value = value;
  if (end === 'options' && request.op === 'text') return { ok: true, status: 200, json: async () => ({ text: texts[request.which] }) };
  if (end === 'player' && /^whitelist-/.test(request.do)) properties.text = properties.text.replace(/white-list=\w+/, 'white-list=' + (request.do === 'whitelist-on'));
  if (end === 'files' && request.op === 'write') Object.assign(properties, { text: request.text, mark: properties.mark + 'a' });
  if (end === 'files' && ['read', 'write'].includes(request.op)) return { ok: true, status: 200, json: async () => ({ ...properties }) };
  if (end === 'rule') rules[request.rule] = request.value;
  if (end === 'options' && request.op === 'things') return { ok: true, status: 200, json: async () => ({ items: [['Base.Axe', 'Firefighter Axe', 'Tool Weapon'], ['Base.Katana', 'Katana', 'Weapon'], ['Base.Pickaxe', 'Pickaxe', 'Tool']], vehicles: [['Base.CarNormal', 'Chevalier Nyala', '']] }) };
  if (end === 'options' && request.op === 'wanted') return { ok: true, status: 200, json: async () => ({ pictures: ['clothes/hat/red', 'clothes/hat/blue', 'Skin'], needed: ['Skin'] }) };
  const answer = { options, password: { ok: true }, logout: { ok: true }, rules: { rules }, rule: {}, search: { lines: [{ time: 2, level: 'INFO', text: 'Bea met a Creeper', chat: { who: '', text: 'Bea met a Creeper' } }, { time: 1, level: 'WARN', text: 'a creeper', chat: { who: 'CaveDave', text: 'a creeper', kind: 'says' } }], more: false }, schedule: { restarts_at: { day: null, hour: 5 } },
    person: { played: 5400, first: 1, deaths: 2, travelled: 1500, character: true, dead: false, survived: 93, killed: 1204, visits: Array.from({ length: 10 }, (_, i) => [1e6 - i * 1e5, i ? 1e6 - i * 1e5 + 6e4 : null]) }, state, lock: {}, history: { points: [], every: 300 }, command: { reply: 'ok' }, player: { reply: 'ok' }, updates: shop, files: shop ? shop : request && request.op === 'players' && crew ? { whitelist: true, colors: {}, players: crew, pictures: { faces: false, clothes: false }, join: { address: '192.0.2.7', port: '16261', password: false } } : request && request.op === 'players' ? { whitelist: false, colors: {}, own: { team: ['red'], objective: ['deaths'], function: ['graves:load'], 'pack on': ['"file/graves v1.zip"'], 'pack off': [], ip: [] }, players: [person('CaveDave', { seen: 5 }), person('BlockyBea', { op: true }), person('GrieferGreg', { banned: true })] } :
    { pending: [], undo: false, mark: 'm', test: null, setup: { version: '26.4', mode: 'modded', loader: '1' }, next: null, problems: [], mods: [], datapacks: [], trash: [], trash_all: { count: 0, size: 0 }, updates: null, upgrade: null, behind: null } }[end];
  return { ok: true, status: 200, json: async () => structuredClone(answer) };
};
let crew = null;  // zomboid's players
let shop = null;  // its add-ons
const broken = [];
process.on('unhandledRejection', (error) => broken.push(error));
const settle = () => new Promise((done) => setTimeout(done, 20));
const until = async (there) => { for (let i = 0; i < 500 && !there(); i++) await settle(); };  // for a busy computer

// Next to the pc's name there's only a light for an update that waits for someone.
async function pcNews($) {
  const shown = () => [$('pcDot').hidden, $('pcNew').hidden, $('pcNew').textContent];
  assert.deepEqual(shown(), [true, true, ''], 'nothing waits');
  const was = last;
  phoneApp.called('homebase', '1', waitsFor({ newer: '99.0.0' })); assert.deepEqual(shown(), [false, false, 'get 99.0.0']);
  phoneApp.light('off', false); assert.equal($('pcTop').hidden, true, 'only for who is signed in');
  phoneApp.light('bad', true); assert.deepEqual([$('pcTop').hidden, $('pcDot').hidden, $('pcDot').className], [false, false, 'dot new'], 'an update is all it says, also while the pc is off'); phoneApp.light('on', true);
  oldSince = Date.now() - 1000; assert.equal(waitsFor({}), null, 'the page gets the new one by itself');
  oldSince = Date.now() - 60000; phoneApp.called('homebase', '1', waitsFor({ newer: '99.0.0' })); assert.equal($('pcNew').textContent, 'reload to finish');
  oldSince = 0; phoneApp.called('homebase', '1', waitsFor({ newer: null })); assert.deepEqual(shown(), [true, true, '']);
  last = was;
}
// Another pc's page can't really load here, so it's played by hand. What browsers do with it was tried with real ones.
async function morePcs($) {
  await pcNews($);
  const MAPLE = 'https://maple.example.net:8443', rows = () => $('pcList').children.map((line) => line.querySelector('b').textContent), says = () => $('pcList').querySelectorAll('small').map((one) => one.children[1].textContent);
  const frames = (name) => document.querySelectorAll('iframe').filter((one) => one.src.includes(name)), said = [];
  const from = (one, origin, data) => { one.contentWindow ||= { postMessage: (what, to) => said.push([what.classypanel, what.resting, to]) }; window.fire('message', { source: one.contentWindow, origin, data }); };
  assert.deepEqual([$('pcTop').hidden, $('pcName').textContent, $('pcOut').hidden, $('pcList').querySelector('.grip').hidden, $('pcList').querySelector('.away').hidden], [false, 'homebase', false, true, true], 'one pc: the line is there, with nothing to move or remove');
  const add = async (text) => { $('pcMoreGo').onclick(); $('pcAddress').value = text; const done = $('pcForm').onsubmit(new Event('submit')); await settle(); return done; };
  for (const [text, why] of [['', /first/], ['maple', /doesn't look like/], ['http://maple.example.net', /isn't private/], ['ftp://maple.example.net', /doesn't look like/], ['https://me:pw@maple.example.net', /doesn't look like/], ['https://x.example/a', /belongs to/]]) { await add(text); assert.match($('pcWhy').textContent, why, text); }
  const adding = add(MAPLE + '/some/page#join=ABCD-EFGH-JKMN');
  await until(() => frames('/here.html').length);
  assert.equal(frames('/here.html')[0].src, MAPLE + '/here.html?app=https%3A%2F%2Fx.example');
  from(frames('/here.html')[0], 'https://evil.example', { classypanel: 'here', name: 'evil' });
  await settle();
  assert.equal($('pcName').textContent, 'homebase', 'only that address can answer');
  from(frames('/here.html')[0], MAPLE, { classypanel: 'here', name: 'maple\'s pc' });
  await adding;
  const other = frames('/?app=')[0];
  assert.equal(other.src, MAPLE + '/?app=https%3A%2F%2Fx.example#join=ABCD-EFGH-JKMN');
  assert.ok(!JSON.stringify([localStorage.getItem('pcs'), localStorage.getItem('pc')]).includes('ABCD'), 'the key isn\'t kept');
  const pcSays = () => $('pcLine').getAttribute('aria-label').match(/, (\w+)\. /)[1];  // no light, but a screen reader hears it
  assert.deepEqual([$('pcName').textContent, pcSays(), $('pcAddress').value, resting, $('panel').inert], ['maple\'s pc', 'connecting', '', true, true]);
  const before = asked.length; await refresh(); assert.equal(asked.length, before, 'its own page rests meanwhile');
  from(other, MAPLE, { classypanel: 'hello', name: 'maple\'s pc' });
  assert.deepEqual([pcSays(), other.classList.contains('ready'), said.at(-1)], ['online', true, ['app', false, MAPLE]]);
  from(other, MAPLE, { classypanel: 'light', light: 'off' }); assert.equal(pcSays(), 'offline');
  from(other, 'https://evil.example', { classypanel: 'light', light: 'on' }); assert.equal(pcSays(), 'offline');
  from(other, MAPLE, { classypanel: 'light', light: 'on' });
  $('pcLine').onclick(); await settle();
  assert.deepEqual([rows(), says()], [['homebase', 'maple\'s pc'], ['online', 'online']]);
  const [mine, hers] = $('pcList').children;
  assert.deepEqual([$('pcVersion').textContent, $('pcOut').hidden], ['app 1', true], 'nobody is known to be signed in there yet');
  from(other, MAPLE, { classypanel: 'light', light: 'on', signed: true }); assert.equal($('pcOut').hidden, false);
  $('pcOut').onclick(); assert.deepEqual([said.at(-1)[0], $('pcBox').hidden, $('login').hidden], ['sign out', true, true], 'only of that pc');
  from(other, MAPLE, { classypanel: 'light', signed: false }); assert.deepEqual([$('pcOut').hidden, pcSays()], [true, 'online']);
  $('pcLine').onclick(); await settle();
  assert.deepEqual([mine.querySelector('.away').hidden, hers.querySelector('.away').hidden], [true, false], 'the app belongs to its own panel');
  hers.querySelector('.pencil').onclick(); hers.querySelector('input').value = 'next door'; hers.querySelector('form').onsubmit(new Event('submit')); assert.deepEqual([rows(), $('pcName').textContent], [['homebase', 'next door'], 'next door']);
  hers.querySelector('.pencil').onclick(); hers.querySelector('input').value = ' '; hers.querySelector('form').onsubmit(new Event('submit')); assert.deepEqual(rows(), ['homebase', 'maple\'s pc'], 'its own name again');
  hers.querySelector('.grip').onkeydown(new Event('keydown', { key: 'ArrowUp' })); assert.deepEqual([rows(), JSON.parse(localStorage.getItem('pcs')).map((pc) => pc.at)], [['maple\'s pc', 'homebase'], [MAPLE, 'https://x.example']]);
  mine.querySelector('.go').onclick(); await settle();
  assert.deepEqual([$('pcs').hidden, resting, $('panel').inert, asked.length > before, said.at(-1), $('pcBox').hidden, localStorage.getItem('pc')], [true, false, false, true, ['app', true, MAPLE], true, null]);
  phoneApp.mine(); assert.equal($('pcs').hidden, true);
  hers.querySelector('.go').onclick(); assert.deepEqual([frames('/?app=')[0] === other, localStorage.getItem('pc')], [true, MAPLE], 'it was still there');
  from(other, MAPLE, { classypanel: 'stuck', why: 'forgets' });
  assert.deepEqual([$('pcAway').hidden, /can't stay open/.test($('pcAwayName').textContent), frames('/?app=').length], [false, true, 0]);
  $('pcLine').onclick(); const x = hers.querySelector('.away'); x.onclick(); assert.deepEqual([x.textContent, rows().length], ['remove', 2]); x.onclick(); await settle();
  const last = frames('/here.html').at(-1); from(last, MAPLE, { classypanel: 'here', name: '' });
  assert.equal(said.at(-1)[0], 'sign out');
  from(last, MAPLE, { classypanel: 'signed out' });
  assert.deepEqual([$('pcTop').hidden, $('pcs').hidden, resting, JSON.parse(localStorage.getItem('pcs')).length, last.isConnected], [false, true, false, 1, false]);
  $('pcLine').onclick(); $('pcOut').onclick(); await settle(); assert.deepEqual([asked.at(-1)[0] === 'setup' || asked.some(([end]) => end === 'logout'), $('login').hidden, $('pcTop').hidden], [true, false, true], 'signed out, with nothing left in the menu');
}

(async () => {
  Object.assign(window, { isSecureContext: true, PublicKeyCredential: {} });  // it can make passkeys
  for (const [, name] of text('index.html').matchAll(/<script src="\/([\w.]+)"/g)) vm.runInThisContext(text(name), { filename: name });
  await settle();
  const $ = document.getElementById, box = $('command'), shown = () => ($('hints').hidden ? null : $('hints').children.map((row) => row.children[0].textContent));
  assert.equal($('panel').hidden, false, 'the page opens');
  assert.match($('log').textContent, /hello/);
  if (inPhoneApp) { await morePcs($); assert.deepEqual(broken, []); console.log('ok'); process.exit(0); }
  assert.equal($('pcTop').hidden, !phone, 'on a computer, sign out is in the bar at the top');
  const type = (value) => { box.focus(); box.value = value; box.selectionStart = value.length; box.fire('input'); };
  const key = (name, more) => box.fire('keydown', { key: name, ...more });

  assert.equal(typeof globalThis.GAME_NAMES, 'undefined', 'the long lists are only loaded when you go to the console');
  box.focus();
  await settle();
  assert.equal(shown(), null, 'nothing pops up before you type');
  type('ki');
  assert.deepEqual(shown(), ['kick', 'kill']);
  assert.equal(box.getAttribute('aria-expanded'), 'true');
  assert.ok(key('Tab').defaultPrevented);
  assert.equal(box.value, 'kick ');
  assert.deepEqual(shown(), ['BlockyBea', 'MossyMo', '@a'], 'the names follow right away');

  // The arrows show each one in the box, and go around through what you typed.
  key('ArrowDown'); assert.equal(box.value, 'kick BlockyBea');
  key('ArrowDown'); assert.equal(box.value, 'kick MossyMo');
  assert.equal($(box.getAttribute('aria-activedescendant')).getAttribute('aria-selected'), 'true');
  key('ArrowDown'); key('ArrowDown'); assert.equal(box.value, 'kick ');
  assert.equal(box.getAttribute('aria-activedescendant'), null);
  key('ArrowUp'); assert.equal(box.value, 'kick @a');
  key('Escape'); assert.deepEqual([box.value, shown()], ['kick ', null], 'escape puts back what you typed');
  assert.ok(!key('Tab').defaultPrevented, 'without suggestions, tab moves on as usual');

  type('ban '); assert.deepEqual(shown(), ['BlockyBea', 'MossyMo', 'CaveDave'], 'online first, and nobody who is banned already');
  type('pardon '); assert.deepEqual(shown(), ['GrieferGreg']);
  type('ban dave'); assert.deepEqual(shown(), ['CaveDave']);
  $('hints').children[0].click();
  assert.equal(box.value, 'ban CaveDave ');
  assert.equal(asked.filter(([what]) => what === 'command').length, 0, 'nothing is sent until you send it');
  assert.ok($('hints').fire('mousedown').defaultPrevented, 'pressing one keeps the keyboard open');
  type('tp 10 64 '); assert.equal(shown(), null);

  // Items, by any word of the name, and with spaces too.
  type('give BlockyBea '); assert.equal(shown()[0], 'diamond');
  type('give BlockyBea diamond_sw'); assert.deepEqual(shown(), ['diamond_sword']);
  type('give BlockyBea diamond sw'); assert.deepEqual(shown(), ['diamond_sword']);
  key('ArrowDown'); assert.equal(box.value, 'give BlockyBea diamond_sword');
  key('ArrowDown'); assert.equal(box.value, 'give BlockyBea diamond sw');
  key('Tab'); assert.equal(box.value, 'give BlockyBea diamond_sword ');
  assert.ok(!$('hints').classList.contains('next'), 'nothing moves while you use the keys');
  type('give BlockyBea sword'); assert.ok(shown().length > 4 && shown().every((name) => name.includes('sword')));
  type('give BlockyBea minecraft:elyt'); key('Tab'); assert.equal(box.value, 'give BlockyBea minecraft:elytra ');
  type('give BlockyBea diamond_sword '); assert.deepEqual([shown(), $('hints').children[0].classList.contains('says')], [['1', '16', '64'], false]);
  type('give BlockyBea torch'); key('Tab'); assert.ok($('hints').children[2].classList.contains('says'), 'a number keeps its note on a phone');
  type('give BlockyBea diamond 5'); assert.equal(shown(), null);
  type('clear MossyMo dirt'); assert.equal(shown()[0], 'dirt');

  // Mobs, effects, sounds, places and what else there is in the game.
  for (const [typing, first] of [['summon ', 'zombie'], ['summon iron g', 'iron_golem'], ['effect give MossyMo night v', 'night_vision'], ['effect give MossyMo speed 60 ', '0'], ['enchant MossyMo sharpness ', '5'], ['time set ', 'day'],
    ['locate structure ', '#village'], ['locate biome ch', 'cherry_grove'], ['playsound cow hurt', 'entity.cow.hurt'], ['setblock ~ ', '~ ~'], ['setblock 0 0 0 oak_log[', 'axis='], ['gamerule keep', 'keep_inventory'], ['execute as @a at @s run summon pig ', '~ ~ ~'],
    ['kill @e[', 'type='], ['kill @e[type=zombie', 'zombie]'], ['kill @e[type=cow,limit=5', '5]'], ['give MossyMo diamond_sword[enchantments={sharpness:5', '5}]'],
    ['team join ', 'red'], ['scoreboard players add MossyMo ', 'deaths'], ['datapack disable gra', '"file/graves v1.zip"'], ['function ', 'graves:load']]) { type(typing); assert.equal((shown() || [])[0], first, typing); }
  for (const typing of ['say summon ', 'tp MossyMo 1 64 ', 'kill @e[type=nothing', 'give MossyMo diamond 1 ', 'time set day ', 'summon mod:thing']) { type(typing); assert.equal(shown(), null, typing); }
  type('kill @'); assert.ok(shown().includes('@e')); type('kill '); assert.ok(!shown().includes('@e'), 'killing everything isn\'t suggested by itself');
  type('kill @e[ty'); key('Tab'); assert.equal(box.value, 'kill @e[type='); $('hints').children[0].click(); assert.equal(box.value, 'kill @e[type=zombie');
  assert.ok($('hints').classList.contains('next'));
  key('Tab'); assert.deepEqual([box.value, shown()], ['kill @e[type=zombie]', null]);
  type('give MossyMo beacon'); $('commandForm').fire('submit'); await settle();
  type('give MossyMo '); assert.deepEqual(shown().slice(0, 2), ['beacon', 'diamond'], 'what you used before comes first');
  for (const command of ['give MossyMo cake', 'give MossyMo cake', 'say torch', 'execute run say elytra']) { type(command); $('commandForm').fire('submit'); await settle(); }
  type('give MossyMo '); assert.deepEqual(shown().slice(0, 3), ['cake', 'beacon', 'diamond'], 'most used first');
  type('g'); assert.equal(shown()[0], 'give', 'also for commands');
  assert.deepEqual(Object.keys(JSON.parse(localStorage.getItem('used'))).sort(), ['beacon', 'cake', 'execute', 'give', 'say'], 'never who it was for, or what you said');

  // Enter sends what's in the box, never something you didn't pick.
  type('li');
  assert.ok(shown().includes('list'));
  $('commandForm').fire('submit');
  await settle();
  assert.deepEqual(asked.filter(([what]) => what === 'command').at(-1)[1], { command: 'li' });
  assert.deepEqual([box.value, shown()], ['', null]);
  key('ArrowUp'); assert.equal(box.value, 'li', 'without suggestions, the arrows bring back earlier commands');
  key('ArrowDown'); assert.equal(box.value, '');
  refuse = 'no answer';
  type('seed'); $('commandForm').fire('submit'); await settle();
  assert.equal(box.value, 'seed', 'a command that failed stays in the box');
  refuse = null;
  type('w'); assert.ok(shown()); box.blur(); assert.equal(shown(), null);

  // Haptics: an iPhone needs a finger on a real switch, and an Android phone vibrates.
  openPage('config'); await settle(); openPart('basics'); await settle();
  const players = document.querySelectorAll('#views button')[1], rule = document.querySelector('#setBody .switch-box');
  leavePart(); openPage('main'); await settle();
  assert.equal($('feelBox').hidden, !phone);
  assert.equal(rule.hasAttribute('switch'), phone === 'iphone');
  if (phone === 'iphone') {
    const tap = players.querySelector('.tap'), [inside] = tap.children;
    let presses = 0;
    players.addEventListener('click', () => presses++);
    const at = () => document.querySelectorAll('#views button').findIndex((b) => b.getAttribute('aria-pressed') === 'true'), finger = (type) => bar.fire(type, { isPrimary: true, button: 0, pointerId: 1, clientX: 1 }), bar = $('views');
    players.offsetWidth = 50;
    finger('pointerdown'); finger('pointerup');
    assert.equal(at(), 0, 'nothing changes before the haptic, or an iphone leaves it out');
    tap.fire('click'); assert.deepEqual([at(), presses], [0, 0]);
    inside.fire('click');  // what a browser does for one press on a label
    assert.deepEqual([at(), presses], [1, 1], 'the button is pressed once');
    await new Promise((done) => setTimeout(done, 450)); document.querySelectorAll('#views button')[0].click();
    finger('pointerdown'); finger('pointerup'); assert.equal(at(), 0);
    await new Promise((done) => setTimeout(done, 330)); assert.equal(at(), 1, 'without a click it still goes there');
    players.offsetWidth = 0;
    ask('sure? yes.', 'do it', () => {}); assert.ok($('confirmYes').querySelector('.tap')); assert.equal($('confirmYes').textContent, 'do it');
    ask('sure? yes.', 'again', () => {}); assert.equal($('confirmYes').querySelectorAll('.tap').length, 1); closeAsk();
    assert.ok($('stop').querySelector('.tap')); run('restart'); await settle(); buttons();
    for (const name of ['stop', 'restart']) assert.equal($(name).querySelectorAll('.tap').length, 1, 'still there with new words on it');
    assert.ok($('logo').querySelector('.tap'));
    $('feelOn').checked = false; $('feelOn').fire('change');
    assert.deepEqual([players.querySelector('.tap'), rule.hasAttribute('switch'), $('feelOn').hasAttribute('switch')], [null, false, true], 'turned off');
  } else if (phone) {
    buzzes.length = 0;
    players.offsetWidth = 50;
    for (const type of ['pointerdown', 'pointerup']) $('views').fire(type, { isPrimary: true, button: 0, pointerId: 1, clientX: 1 });
    assert.equal(players.getAttribute('aria-pressed'), 'true'); players.offsetWidth = 0;
    rule.fire('change'); toast('done'); showProblem('no'); showProblem('');
    assert.deepEqual(buzzes, [10, 10, [10, 50, 10], [15, 60, 15]]);
    buzzes.length = 4;
    $('logo').click(); $('logo').click(); assert.deepEqual(buzzes.pop().length, 7); assert.equal(buzzes.length, 4);
    $('stop').click(); assert.equal(buzzes.at(-1), 10); $('confirmYes').click();
    assert.deepEqual(buzzes.slice(5), [10, [20, 80, 20, 80, 20]], 'a triple tap when the server stops'); await settle();
    buzzes.length = 4;
    $('feelOn').checked = false; $('feelOn').fire('change'); rule.fire('change');
    assert.equal(buzzes.length, 4, 'turned off');
  } else { players.click(); assert.equal(players.querySelector('.tap'), null); }

  // The logo types its name once, a press while it does changes nothing, and nothing of it stays behind.
  const film = () => $('logo').querySelectorAll('.film').length, seen = new Set();
  assert.equal(film(), phone === 'android' ? 1 : 0);
  $('logo').click(); $('logo').click(); assert.equal(film(), 1);
  for (let k = 0; k < 400 && film(); k++) { seen.add($('logo').querySelector('.film').dataset.text.length); await new Promise((done) => setTimeout(done, 5)); }
  assert.deepEqual([film(), $('logo').parentNode.classList.contains('names'), $('tabs').style.translate || '', $('logout').style.opacity, $('host').style.translate], [0, false, '', '', '']);
  assert.ok(seen.has(10) && seen.has(4), 'classypanel, and panel');
  $('logo').click(); $('panel').hidden = true; for (let k = 0; k < 100 && film(); k++) await settle(); assert.equal(film(), 0, 'signing out ends it'); $('panel').hidden = false;

  // An invite opens the friends' address by itself, after a yes, and says what it's waiting for.
  {
  const door = { state: 'closed', ready: true, host: null, link: null, unsafe: null, error: null, setup: '' }, real = api, asked = [];
  let doorSays = door, invited = [];
  api = async (path, body) => {
    if (path === '/api/door') { asked.push(body.do); if (body.do === 'on') doorSays = { ...door, state: 'waiting', link: 'https://login.tailscale.com/x' }; return doorSays; }
    if (path !== '/api/helpers') return real(path, body);
    asked.push(body.do);
    invited = body.do === 'remove' ? [] : [{ id: 'n1', name: 'sam', role: 'viewer', invited: true, invite_until: Date.now() + 1e8 }];
    return { code: 'ABCD-EFGH-JKMN', link: doorSays.host ? 'https://' + doorSays.host + '/#join=ABCD-EFGH-JKMN' : null, id: 'n1', helpers: invited };
  };
  const shows = () => ['inviteBox', 'inviteCodeLine', 'doorAllow', 'doorSetup', 'doorAgain', 'reach'].filter((id) => !$(id).hidden && (id === 'reach' || !$('inviteBox').hidden));
  const wait = async () => { for (let k = 0; k < 6; k++) await new Promise((done) => setTimeout(done)); };
  drawHelpers({ helpers: [] }); drawDoor(door); assert.deepEqual(shows(), [], 'nobody invited, nothing to say');
  await invite('sam', { do: 'add' }); assert.deepEqual([asked.join(), $('confirm').open, $('confirmLater').hidden], ['status', true, false], 'it asks before anything happens');
  closeAsk(); assert.deepEqual(shows(), []);
  await invite('sam', { do: 'add' }); $('confirmYes').onclick(); await wait();
  assert.deepEqual([asked.join(), shows().join()], ['status,status,add,status,on', 'inviteBox,doorAllow,reach'], 'tailscale wants a yes too');
  drawDoor({ ...door, state: 'open', host: 'a.ts.net:443' });
  assert.deepEqual([$('inviteCodeShown').textContent, shows().join()], ['https://a.ts.net/#join=ABCD-EFGH-JKMN', 'inviteBox,inviteCodeLine,reach'], 'the same code, as a link');
  drawDoor({ ...door, state: 'busy' }); inviting = null; doorSays = { ...door, ready: false, setup: 'sudo x' }; asked.length = 0;
  await openDoor({ id: 'n1', name: 'sam', code: 'ABCD-EFGH-JKMN' }); assert.deepEqual([shows().join(), $('doorCommand').textContent, asked.join()], ['inviteBox,doorSetup,reach', 'sudo x', 'status'], 'without tailscale it says what to do');
  doorSays = door; await loadDoor(); assert.equal(asked.join(), 'status,status,on', 'and goes on by itself once that is done');
  drawDoor({ ...door, state: 'failed', error: 'no luck' }); assert.deepEqual([shows().join(), $('inviteText').textContent], ['inviteBox,doorAgain,reach', 'no luck']);
  drawHelpers({ helpers: [] }); assert.deepEqual(shows(), [], 'cancelled');
  // People from before, with the address closed: it stays closed until the owner says yes.
  asked.length = 0; doorSays = door; drawDoor(door); drawHelpers({ helpers: [{ id: 'o1', name: 'old', role: 'viewer', joined: 1 }] }); await loadDoor();
  assert.deepEqual([shows().join(), asked.join(), $('reachPress').textContent], ['reach', 'status', 'let them in from anywhere']);
  $('reachPress').onclick(); assert.equal($('confirm').open, true); closeAsk(); assert.equal(asked.join(), 'status');
  drawDoor({ ...door, unsafe: '9.0.0' }); assert.deepEqual([$('reachPress').hidden, $('reachText').textContent.includes('9.0.0')], [true, true]);
  // At home a code is enough, and nothing opens.
  asked.length = 0; doorSays = { ...door, unsafe: '9.0.0' }; await invite('sam', { do: 'add' }); assert.equal($('confirm').open, false, 'an urgent update goes first'); $('problem').hidden = true;
  drawDoor(door); doorSays = door; await invite('sam', { do: 'add' }); $('confirmLater').onclick(); await wait();
  assert.deepEqual([$('inviteCodeShown').textContent, asked.includes('on')], ['ABCD-EFGH-JKMN', false]);
  $('inviteDone').onclick(); assert.deepEqual([inviting, $('joinBox').open, joinNow], [null, false, ''], 'you have the code, so the window closes');
  // One button for both kinds of inviting: it asks which, and a role says in full what it can do.
  { const said = () => $('roleCan').textContent, submit = async () => { await $('helperForm').onsubmit({ preventDefault() {} }); await wait(); };
    await openJoin(); assert.deepEqual([$('joinBox').open, $('joinPick').hidden, $('joinHome').hidden, $('helperForm').hidden, $('inviteBack').hidden], [true, false, true, true, true]);
    $('pickHelp').onclick(); await wait(); assert.deepEqual([$('joinPick').hidden, $('helperForm').hidden, $('inviteBack').hidden, rolePicked()], [true, false, false, 'moderator']);
    assert.match(said(), /kick and ban.*they can't.*stop the server.*game rules/); $('helperConsole').checked = true; drawRole(); assert.match(said(), /type any command.*they can't/); assert.doesNotMatch(said(), /they can't.*stop the server/);
    pickRole('viewer'); assert.match(said(), /they can't.*write in the chat/); assert.equal($('consoleBox').hidden, true);
    $('inviteBack').onclick(); assert.equal($('joinPick').hidden, false); showJoin(false); assert.equal($('joinBox').open, false);
    // Someone who's there gets another role in the same window, and the full console is always asked first.
    const h = { id: 'm', name: 'Mo', role: 'viewer', joined: 1 }, sent = [], before = api; api = async (path, body) => { sent.push(body.do + (body.role || body.on || '')); return { helpers: [h] }; };
    openRole(h); assert.deepEqual([$('helperWho').hidden, $('inviteBack').hidden, $('joinTitle').textContent, $('helperAdd').textContent], [true, true, 'what Mo can do', 'save']);
    pickRole('moderator', true); await submit(); assert.deepEqual([$('confirm').open, sent], [true, []]); $('confirmYes').onclick(); await new Promise((done) => setTimeout(done, 700)); assert.deepEqual([sent, $('joinBox').open], [['rolemoderator', 'consoletrue'], false]);
    const me = last.me; last.me = { id: 'h', name: 'x', role: 'viewer' }; joinNow = ''; await openJoin(); assert.notEqual(joinNow, 'pick', 'only the owner lets people help'); showJoin(false); last.me = me; api = before; }
  // Which servers someone can see: only there with more than one, quick presses all count, and the last one stays on.
  { const mo = (servers) => ({ helpers: [{ id: 'm', name: 'Mo', role: 'viewer', joined: 1, servers }], all: [{ id: 'minecraft', tab: 'minecraft' }, { id: 'zomboid', tab: 'nights' }, { id: 'minecraft2', tab: 'sky' }] }), sent = [];
    const pills = (box) => $(box).querySelectorAll('.sees .btn'), line = () => $('helperList').querySelector('small').textContent;
    drawHelpers({ helpers: [{ id: 'm', name: 'Mo', role: 'viewer', joined: 1 }] }); assert.equal($('helperSees').hidden, true);
    api = async (path, body) => { sent.push(body.servers.join()); return mo(body.servers); };
    drawHelpers(mo(['minecraft', 'zomboid', 'minecraft2'])); assert.equal($('helperSees').hidden, false); assert.doesNotMatch(line(), /only for/);
    seeing = 'm'; drawHelpers(mo(['minecraft', 'zomboid', 'minecraft2'])); pills('helperList')[0].onclick(); pills('helperList')[2].onclick(); assert.match(line(), /only for nights,/);
    await seesSaved; assert.deepEqual([sent, pills('helperList').map((one) => one.getAttribute('aria-pressed'))], [['zomboid,minecraft2', 'zomboid'], ['false', 'true', 'false']]);
    pills('helperList')[1].onclick(); assert.equal(sent.length, 2); assert.match($('toastText').textContent, /at least one/);
    api = async (path, body) => { if (body.do === 'list') return mo(['zomboid']); throw new Error('no luck'); }; pills('helperList')[0].onclick(); await seesSaved; assert.match(line(), /only for nights,/); showProblem(''); seeing = ''; }
  clearTimeout(doorTimer); api = real; drawHelpers({ helpers: [] });
  }

  drawAlerts({ devices: [] }); assert.deepEqual([$('devicesMore').hidden, $('devices').hidden], [true, true]);
  drawAlerts({ devices: [{ id: 'a', name: 'iphone', time: 1 }, { id: 'b', name: 'pc', time: 1 }] });
  assert.equal($('devicesMore').textContent, '2 devices get these'); assert.equal($('devices').hidden, true);
  $('devicesMore').click(); assert.equal($('devices').hidden, false);

  if (phone) await new Promise((done) => setTimeout(done, 450));  // right after a finger, a click is the same press
  for (const button of document.querySelectorAll('#views button')) { button.click(); await settle(); }
  assert.equal($('configPage').hidden, false, 'every page opens');

  // Settings: a list, and a page behind each line that leads back to it. Pressing the page's own name leads back too.
  const open = () => document.querySelectorAll('#configPage .inside').filter((one) => !one.hidden).map((one) => one.id);
  assert.deepEqual([$('configHome').hidden, open()], [false, []]);
  for (const name of ['backups', 'helpers', 'alerts', 'pair', 'sign', 'release']) {
    $(name + 'More').click(); await settle(); assert.deepEqual([$('configHome').hidden, open()], [true, [name + 'Rest']], name);
    $(name + 'Rest').querySelector('.back').click(); await settle(); assert.deepEqual([$('configHome').hidden, open()], [false, []], name);
  }
  for (const name of ['basics', 'joining', 'world', 'text']) {
    openPart(name); await settle(); assert.deepEqual([$('configHome').hidden, open()], [true, ['setRest']], name);
    $('setRest').querySelector('.back').click(); await settle(); assert.deepEqual([$('configHome').hidden, open()], [false, []], name);
  }
  // With room for it, the list stays, something is always open next to it, and pressing "settings" again doesn't close it.
  openPage('main'); await settle(); wide.matches = true; openPage('config'); await settle();
  const lit = () => document.querySelectorAll('#configHome .folder').filter((one) => one.getAttribute('aria-current') === 'true').map((one) => one.id || one.dataset.part);
  assert.deepEqual([$('configHome').hidden, open(), lit()], [false, ['setRest'], ['basics']]);
  $('alertsMore').click(); await settle(); openPage('config'); assert.deepEqual([$('configHome').hidden, open(), lit()], [false, ['alertsRest'], ['alertsMore']]);
  assert.equal($('alertsBox').children.at(-1).id, 'devices', 'the devices are at the bottom');
  wide.matches = false; showPart(part); assert.deepEqual([$('configHome').hidden, open()], [true, ['alertsRest']], 'a window made narrow keeps what you picked');
  wide.matches = true; showPart(''); assert.deepEqual(open(), ['setRest']);
  // A helper has only what's their own.
  const was = last.me; last.me = { id: 'h', name: 'x', role: 'viewer' }; showPart('joining'); assert.deepEqual(open(), ['pairRest']); last.me = was; showPart('');
  openPage('main'); await settle(); assert.deepEqual(open(), []); wide.matches = false; openPage('config'); await settle(); assert.deepEqual([$('configHome').hidden, open()], [false, []]);
  openPage('main'); drawLogs([{ time: 1, text: 'the server started' }]); assert.match($('logs').textContent, /the server started/);
  // A progress window that ended well closes by itself. One that needs you stays, and so does one you point at or that you unfolded a moment ago.
  { const box = $('job'), end = (more) => drawJob({ step: 'done', time: ++ends, ended: last.now, steps: [], done: 'the server is back online.', ...more }), wait = (n) => { for (let i = 0; i < n; i++) jobClock(); return box.hidden; }; let ends = 100;
    end(); assert.deepEqual([wait(7), wait(5)], [false, true]); drawJob({ step: 'done', time: ends, ended: last.now, steps: [], done: 'x' }); assert.equal(box.hidden, true, 'it stays closed');
    end({ done: 'x'.repeat(150) }); assert.deepEqual([wait(14), wait(6)], [false, true], 'longer words get more time');
    end({ look: true }); assert.equal(wait(100), false); end({ step: 'failed', error: 'no' }); assert.equal(wait(100), false); end({ step: 'download', steps: [{ id: 'download', label: 'x', state: 'now', began: 1, expect: 5 }] }); assert.equal(wait(100), false);
    end(); const seen = box.querySelector; box.querySelector = (what) => (what === ':focus-visible' ? {} : seen.call(box, what)); assert.equal(wait(60), false); box.querySelector = seen; assert.equal(wait(12), true);
    end(); $('jobShort').onclick(); assert.deepEqual([wait(25), wait(10)], [false, true]); drawJob(null); }
  // Before a step has run twice, nothing says how long it takes.
  { const at = (left, now, todo) => { drawJob({ step: 'backup', time: 1, steps: [{ id: 'backup', label: 'x', state: 'now', began: last.now - 5000, expect: now, percent: null }, { id: 'boot', label: 'y', state: 'todo', expect: todo }] }); if ($('steps').hidden) $('jobShort').onclick(); const rows = $('steps').children; assert.equal(/left|done/.test($('jobLeft').textContent), left); return [/of about/.test(rows[0].querySelector('time').textContent), rows[0].querySelector('progress').value > 0 && rows[0].querySelector('progress').value < 95, rows[1].querySelector('time').textContent]; };
    assert.deepEqual([at(false, null, null), at(false, 25, null), at(true, 25, 35)], [[false, true, ''], [true, true, ''], [true, true, 'about 0:35']]); drawJob(null); }
  // Every step says its time. Only a download has a percentage too.
  { const says = (id, more) => { drawJob({ step: id, time: 1, steps: [{ id, label: 'x', state: 'now', began: last.now - 5000, expect: 25, percent: null, ...more }] }); if ($('steps').hidden) $('jobShort').onclick(); const row = $('steps').children[0]; return [row.querySelector('time').textContent.includes('of about 0:25'), row.querySelector('small').textContent]; };
    assert.deepEqual([says('backup'), says('copy', { percent: 41 }), says('download', { percent: 41, detail: 'a.jar' })], [[true, ''], [true, ''], [false, '41%, a.jar']]); drawJob(null); }
  // The line with the next backup is at the end of them. It's still there after the list is drawn again, and with only one backup left.
  { const some = (n) => ({ items: Array.from({ length: n }, (_, i) => ({ id: '2026-12-0' + (9 - i) + '-12-00', time: 1e12 - i * 1e8, size: 1e9 })), next: Date.now() + 9e6, copy: null });
    const home = () => $('backupNext').parentNode.id || $('backupNext').parentNode.className;
    assert.deepEqual([3, 3, 2, 1, 1, 0, 3].map((n) => { drawBackups(some(n)); return [home() === 'backupList', $('backupList').children.length]; }), [[true, 4], [true, 4], [true, 3], [false, 1], [false, 1], [false, 1], [true, 4]]); }
  // The logs have the console's three buttons.
  drawLogs([{ time: 1, text: 'the server crashed', bad: true }, { time: 2, text: 'the server started' }, { time: 3, text: 'backup made' }]);
  const listed = () => $('logs').querySelectorAll('.entry').length;
  $('logsBad').click(); assert.deepEqual([listed(), $('logsOnly').hidden], [1, false]);
  $('logsSearch').click(); assert.deepEqual([listed(), $('logsOnly').hidden, $('logsForm').hidden], [3, true, false], 'one at a time');
  $('logsText').value = 'SERVER'; $('logsText').oninput(); assert.deepEqual([listed(), $('logsNote').textContent, $('logs').querySelectorAll('mark').length], [2, '2 lines found.', 2]);
  drawLogs([{ time: 1, text: 'the server crashed', bad: true }, { time: 3, text: 'backup made' }]); assert.equal(listed(), 1, 'what comes in is searched too');
  $('logsDone').click(); assert.deepEqual([listed(), $('logsForm').hidden, $('logsNote').hidden], [2, true, true]);
  $('logsBigger').click(); assert.deepEqual([$('logsBox').classList.contains('big'), $('console').classList.contains('big')], [true, false]); $('logsBigger').click(); assert.equal($('logsBox').classList.contains('big'), false);
  // On a computer the small one has no search and filter, so they go off with the big one.
  $('logsBad').click(); assert.equal(listed(), 1); $('logsBigger').click(); $('logsBigger').click(); assert.equal(listed(), 1, 'a phone keeps them');
  brief.matches = true; $('logsBigger').click(); assert.equal(listed(), 1); $('logsBigger').click(); assert.deepEqual([listed(), $('logsOnly').hidden, $('logsBad').getAttribute('aria-pressed')], [2, true, 'false']);
  $('logsBigger').click(); $('logsSearch').click(); $('logsText').value = 'crashed'; $('logsText').oninput(); assert.equal(listed(), 1); $('logsBigger').click(); assert.deepEqual([listed(), $('logsForm').hidden, $('logsNote').hidden], [2, true, true]); brief.matches = false;
  openPage('config');
  // Someone's own page, and back.
  drawPeople({ whitelist: false, players: [person('CaveDave', { id: 'a'.repeat(32) })] });
  openPage('players'); await settle(); drawPeople({ whitelist: false, players: [person('CaveDave', { id: 'a'.repeat(32) })] });
  $('people').querySelector('button.name').click(); await settle();
  assert.deepEqual([$('person').hidden, $('playersHome').hidden, $('personName').textContent, $('personPlayed').textContent, $('personFar').textContent], [false, true, 'CaveDave', '1 h 30 min', '1.5 km']);
  assert.deepEqual([$('visits').children.length, $('visits').classList.contains('scrolls'), $('visitsBox').hidden], [10, true, false]);
  drawVisits(undefined); assert.equal($('visitsBox').hidden, true, 'a viewer gets no visits');
  // Five pats for something back: love first, then every other mood once before one comes again, and never the same twice in a row.
  const had = []; for (let i = 1; i <= 60; i++) { $('personFace').onclick(); if (i % 5 === 0) had.push(mood); }
  assert.equal(had[0], 'love'); assert.equal(new Set(had.slice(1, 6)).size, 5); assert.ok(!had.slice(1, 6).includes('love')); assert.ok(had.every((m, i) => m !== had[i - 1]));
  await new Promise((done) => setTimeout(done, 1100)); assert.equal($('personFace').querySelectorAll('.bit').length, 0, 'nothing is left behind');
  $('personBack').click(); $('people').querySelector('.item.opens').querySelector('button').click(); await settle(); assert.equal($('personName').textContent, 'CaveDave', 'the face opens the page too');
  $('personBack').click(); assert.deepEqual([$('person').hidden, $('playersHome').hidden], [true, false]);
  openPage('main'); drawHere('minecraft', { names: ['MossyMo'], ids: {} }); $('names').children[0].click(); await settle(); assert.match($('menu').textContent, /opadd to the whitelistkickban/); closeMenu();
  // Someone joins while the menu of someone else is open: it stays, and the list changes once it's closed.
  openPage('players'); await settle(); drawPeople({ whitelist: false, players: [person('CaveDave')] });
  $('people').querySelector('.dots').click(); const opened = menu.from, rows = $('people').children.length; assert.equal($('menu').hidden, false);
  drawPeople({ whitelist: false, players: [person('AnnaBanana'), person('CaveDave')] });
  assert.deepEqual([$('menu').hidden, opened.isConnected, $('people').children.length], [false, true, rows], 'the menu stays');
  closeMenu(true); await settle(); assert.deepEqual([$('menu').hidden, opened.isConnected, $('people').children.length], [true, false, rows + 1], 'and then the list is drawn');
  openPage('main');
  assert.doesNotMatch(text('style.css'), /(^|\n|,)\.(inside )?back\{display:none/, 'only settings can do without a way back');
  // In the chat, a player's name and face open their page, and a creeper's name doesn't.
  ids.CaveDave = 'a'.repeat(32); drawPeople({ whitelist: false, players: [person('CaveDave', { id: ids.CaveDave })] }); addChat([{ time: 1, chat: { who: 'CaveDave', text: 'hi', kind: 'says' } }, { time: 2, chat: { text: 'CaveDave was blown up by Creeper' } }]);
  const press = (node) => { node.click(); const at = person_(); showPerson(''); return at; }, person_ = () => (view === 'players' && !$('person').hidden ? $('personName').textContent : '');
  const nicks = $('chat').querySelectorAll('.nick').slice(-3), tiles = $('chat').querySelectorAll('.face').slice(-2);
  assert.deepEqual([...nicks, ...tiles].map((one) => { openPage('main'); return press(one); }), ['CaveDave', 'CaveDave', '', 'CaveDave', 'CaveDave']); openPage('main');
  // Searching the console, and back to the live lines.
  $('searchLog').click(); assert.equal($('searchForm').hidden, false); assert.ok($('searchLog').classList.contains('moves')); $('searchText').value = 'creeper'; $('searchForm').fire('submit'); await until(() => !$('found').hidden && $('foundLines').children.length);
  assert.deepEqual([$('found').hidden, $('log').parentNode.hidden, $('foundNote').textContent, $('foundLines').querySelectorAll('mark').map((m) => m.textContent)], [false, true, '2 lines found.', ['creeper', 'Creeper']]);
  $('searchClose').click(); assert.deepEqual([$('found').hidden, $('log').parentNode.hidden, $('searchForm').hidden], [true, false, true]);
  // The same in the chat, and going back to the console ends it.
  localStorage.setItem('feed', 'chat'); showFeed('chat'); assert.equal($('searchLog').title, 'search the chat'); $('searchLog').click(); $('chatFind').value = 'creeper'; asked.length = 0; $('chatSeek').fire('submit'); await until(() => !$('chatFound').hidden && $('chatHits').children.length);
  assert.deepEqual([$('chatFound').hidden, $('chat').parentNode.hidden, $('chatNote').textContent, $('chatHits').querySelectorAll('mark').map((m) => m.textContent)], [false, true, '2 messages found.', ['creeper', 'Creeper']]);
  assert.equal($('chatHits').querySelectorAll('.nick')[0].textContent, 'CaveDave');
  localStorage.removeItem('feed'); showFeed('log'); assert.deepEqual([$('chatFound').hidden, $('chat').parentNode.hidden, $('chatSeek').hidden, $('found').hidden], [true, false, true, true]);
  // A planned restart.
  drawPlan(null); assert.equal($('planAt').hidden, true); $('planDay').value = 'day'; $('planHour').value = '5'; await $('planDay').onchange();
  assert.deepEqual([asked.at(-1), $('planAt').hidden], [['schedule', { on: true, day: null, hour: 5 }], false]); last.restarts_at = null; openPage('config'); await settle();
  // The whitelist's switch asks first, and says how it is.
  drawPeople({ whitelist: false, players: [person('CaveDave', { listed: true })] });
  assert.deepEqual([$('listToggle').checked, $('listed').classList.contains('off'), $('listText').textContent], [false, true, 'off. anyone with the address can join.']);
  $('listToggle').checked = true; $('listToggle').onchange(); assert.deepEqual([$('listToggle').checked, $('confirm').open], [false, true]); closeAsk();
  drawPeople({ whitelist: true, players: [person('CaveDave', { listed: true })] }); assert.deepEqual([$('listToggle').checked, $('listText').textContent], [true, 'on. 1 player can join.']);
  // Friends in their own homes: a switch if the router can do it, or else the steps, with everything filled in.
  const near = { router: '192.0.2.1', me: '192.0.2.7', name: '', shared: false, open: false, can: false }, way = { ports: [[25565, 'TCP']], on: false, address: null, outside: null, works: null, trouble: null, tries: true };
  const farIs = (more) => { closeGuide(); forget(); far = null; drawFar({ ...way, router: near, ...more }); return [$('farRow').hidden, $('farNone').hidden, $('farGo').textContent]; }, able = { ...near, can: true };
  const at = () => [guideNow, $('guideAt').hidden ? '' : $('guideStep').textContent], go = (text) => { const one = $('farGuide').querySelectorAll('button').find((b) => b.textContent === text); assert.ok(one, text + ' isn\'t in: ' + $('farGuide').textContent); one.onclick({ currentTarget: one }); };
  assert.deepEqual(farIs({}), [true, false, 'check now']); assert.equal(farIs({ home: true })[2], 'change that'); assert.equal(farIs({ router: { ...able, shared: true } })[2], 'what can i do?');
  assert.deepEqual(farIs({ failed: 5, outside: '1.2.3.4', router: { ...able, open: true }, on: true }), [true, false, 'help me fix it'], 'an address that doesn\'t work isn\'t offered');
  farIs({ router: { ...able, open: true }, on: true, outside: '1.2.3.4' }); assert.deepEqual([$('farRow').hidden, $('farAddress').textContent, $('farOff').hidden], [false, '1.2.3.4', false]); assert.match($('pathSays').textContent, /wasn't tried from outside yet.*check it now/);
  drawFar({ works: 5 }); assert.match($('pathSays').textContent, /^your friends can get in\. checked/); drawFar({ trouble: 'your router doesn\'t answer any more.' }); assert.equal($('farWhat').textContent, 'your router doesn\'t answer any more.');
  farIs({ address: 'play.example.net', ports: [[25570, 'TCP']] }); assert.deepEqual([$('farRow').hidden, $('farAddress').textContent], [false, 'play.example.net:25570']);
  // The guide by hand: a step at a time, back and forth, and where you were is kept.
  farIs({ failed: 5, outside: '1.2.3.4' }); startGuide(); assert.deepEqual([at(), $('joinBox').classList.contains('guided')], [['start', ''], true]);
  go('let\'s start'); assert.deepEqual(at(), ['open', 'step 1 of 4']); assert.deepEqual($('guideBars').children.map((bar) => bar.className), ['now', '', '', '']); assert.equal($('guideDo').querySelectorAll('a')[0].href, 'http://192.0.2.1'); go('i\'m in, next'); assert.deepEqual(at(), ['find', 'step 2 of 4']); go('back'); go('i\'m in, next'); go('found it, next');
  assert.deepEqual(at(), ['add', 'step 3 of 4']); assert.deepEqual($('guideBody').querySelectorAll('.name').map((n) => n.textContent), ['25565', 'tcp', '192.0.2.7', 'minecraft']);
  $('guideLater').onclick(); assert.deepEqual([guideNow, $('farGo').textContent, $('joinBox').classList.contains('guided')], ['', 'go on where i was', false]); startGuide(); assert.equal(guideNow, 'add');
  guide('notyet'); assert.deepEqual(at(), ['notyet', 'step 4 of 4']); go('look at them again'); assert.equal(guideNow, 'add'); guide('notyet'); go('see what to do'); assert.equal(guideNow, 'shared');
  drawFar({ works: Date.now(), failed: null }); guide('works'); assert.deepEqual([at(), kept(), $('guideTick').hidden], [['works', ''], '', false]); assert.match($('guideBody').textContent, /type this address: 1\.2\.3\.4/); go('done'); assert.deepEqual([joinNow, $('joinBox').open], ['', false], 'it closes with the page it shows, and starts over the next time'); await openJoin('play'); assert.equal(guideNow, ''); showJoin(false);
  // While it looks, the picture is there already, and it moves. The same while it tries.
  { const had = far, look = () => [$('joinPath').hidden, /looking/.test($('joinPath').className), $('sendCopy').disabled]; far = null; nameJoin(); assert.deepEqual(look(), [false, true, true]); assert.equal($('pathSays').textContent, 'looking at your router…'); far = had;
    drawFar({}); assert.equal(look()[1], false); guide('trying'); assert.deepEqual(look().slice(0, 2), [false, true]); guide('find'); assert.equal($('joinPath').hidden, true); closeGuide(); assert.equal($('joinPath').hidden, false); }
  // A web address of your own: what to fill in where you got it, with this home's address in it.
  drawFar({ address: null, outside: '1.2.3.4' }); $('ownGo').onclick(); go('i have one'); $('farGuide').querySelectorAll('input')[0].value = 'https://Play.Example.net:25565/'; await record($('farGuide').querySelectorAll('input')[0].value);
  assert.deepEqual([guideNow, $('guideBody').querySelectorAll('.name').map((one) => one.textContent)], ['ownRecord', ['A', 'play', '1.2.3.4']]); go('back'); assert.equal(guideNow, 'ownName');
  await record('nonsense'); assert.equal(guideNow, 'ownName'); showProblem(''); await record('me.duckdns.org'); assert.deepEqual($('guideBody').querySelectorAll('.name').map((one) => one.textContent), ['1.2.3.4']); closeGuide();
  // A router that lets the panel do it has one step, and a game that can't be tried ends with a friend.
  farIs({ failed: 5, router: able }); startGuide(); assert.deepEqual(at(), ['unblock', 'step 1 of 2']); go('i\'ll do it by hand'); assert.equal(guideNow, 'start'); go('let\'s start'); assert.deepEqual(at(), ['open', 'step 1 of 4']);
  farIs({ tries: false, outside: '1.2.3.4', ports: [[16261, 'UDP'], [16262, 'UDP']] }); startGuide(); go('let\'s start'); go('i\'m in, next'); go('found it, next'); assert.deepEqual($('guideBody').querySelectorAll('.name').slice(0, 3).map((n) => n.textContent), ['16261', '16262', 'udp']);
  go('i saved it, next'); await settle(); assert.deepEqual(at(), ['ask', 'step 4 of 4']); guide('notyet'); assert.equal(guideNow, 'notyet'); go('ask a friend again'); await settle(); assert.equal(guideNow, 'ask'); farIs({});
  // The overview asks once who will play. Someone who has an answer, or who isn't the owner, doesn't see it.
  const seenOn = view; view = 'main'; const before = [last.friends, last.status]; last.status = 'online'; $('nobody').hidden = true;
  for (const [says, hidden] of [['ask', false], ['yes', true], ['home', true], ['no', true], [undefined, true]]) { last.friends = says; drawAskFar(); assert.equal($('askFar').hidden, hidden, says); }
  [last.friends, last.status] = before; view = seenOn; drawAskFar();
  // Mods are in view, and a long list scrolls by itself. What's off is said, not warned about.
  const jar = (n) => ({ file: 'mod' + n + '.jar', on: n > 1, info: {} }), extras = { pending: [], undo: false, mark: 'm', test: null, setup: { version: '26.4', mode: 'modded', loader: '1' }, next: null, problems: [], datapacks: [], trash: [], trash_all: { count: 0, size: 0 }, updates: null, upgrade: null, behind: null };
  const list = (n) => { drawExtras({ ...extras, mods: Array.from({ length: n }, (_, i) => jar(i)) }); return $('mods').children.length; };
  assert.deepEqual([list(12), list(30)], [12, 30], 'all of them are in the list');
  { const box = $('mods'); box.scrollTop = 90; list(29); assert.equal(box.scrollTop, 90, 'it stays where you were when it is drawn again'); box.dataset.of = 'another'; list(30); assert.equal(box.scrollTop, 0, 'another server starts at the top'); }
  drawExtras({ ...extras, mods: [['zoom', true], ['Beta', false], ['mod10', true], ['alpha', false], ['Mod2', true]].map(([name, on]) => ({ file: name + '.jar', on, info: { name } })) });
  assert.deepEqual($('mods').children.map((row) => row.querySelector('.title').textContent), ['Mod2', 'mod10', 'zoom', 'alpha', 'Beta'], 'by name, and what is disabled last');
  assert.deepEqual([$('sumMods').textContent, $('mods').querySelectorAll('.switch-box').length], ['3 of 5 enabled', 5], 'a switch on each, and how many are on'); list(30);
  // A name leads to its page on Modrinth once that's known, and a datapack from Vanilla Tweaks to theirs.
  const leads = (kind) => $(kind).querySelectorAll('.title a').map((a) => a.href || null), real = window.fetch; let looked = 0;
  window.fetch = async (where, more) => { if (!String(where).endsWith('/updates')) return real(where, more); looked++; return { ok: true, status: 200, json: async () => ({ pages: { a1: 'https://modrinth.com/mod/a', b1: null } }) }; };
  {  // a modpack between your own mods: one row, with one switch
    const pack = { id: 'p1', name: 'Calm', version: '2', page: 'https://modrinth.com/modpack/calm', game: '26.4', loader: 'fabric', on: true, will: true, fresh: false, from: null, leaves: false, mods: 11, used: 10, held: [], brought: 7, settings: true, yours: [] };
    const said = (more, updates = null) => { drawExtras({ ...extras, mods: [], updates, packs: { list: [], home: 'world', here: [{ ...pack, ...more }] } }); return $('packs').children[0].children[0].children.slice(1).map((line) => line.textContent); };
    assert.deepEqual(said({}), ['enabled in your world, 10 of 11 mods and their settings']);
    assert.deepEqual([said({ yours: ['Lithium'] })[1], said({ yours: ['a', 'b', 'c', 'd'], will: false })[1], said({ yours: ['Lithium'], on: false, will: false }).length], ['your own settings for Lithium are kept, and come back when you disable it.', 'your own settings for 4 mods come back.', 1]);
    assert.deepEqual(said({ will: false, held: ['Fabric API'] }), ['will be disabled at the restart', 'Fabric API stays on, because your other mods need it.']);
    assert.deepEqual([said({ fresh: true }), said({ from: '1' }), said({ leaves: true, will: false })].flat(), ['will be added to your world at the restart', 'will be updated at the restart', 'will be removed at the restart']);
    assert.deepEqual(said({}, { time: 1, game: '26.4', files: {}, packs: { p1: '3' } })[1], 'update available: 3. get it');
  }
  const linked = { ...extras, mods: ['a1', 'b1'].map((sha512) => ({ file: sha512 + '.jar', on: true, info: { name: sha512, sha512 } })), datapacks: [{ file: 'graves v1 (MC 26.4).zip', on: true, info: { name: 'graves', made: '26.4', sha512: 'c1' } }] };
  drawExtras(linked); drawExtras(linked); assert.deepEqual([leads('mods'), leads('datapacks')], [[null, null], ['https://vanillatweaks.net/picker/datapacks/']]);
  await settle(); assert.deepEqual(leads('mods'), ['https://modrinth.com/mod/a', null]); const times = looked;
  drawExtras(linked); await settle(); assert.deepEqual([leads('mods')[0], looked], ['https://modrinth.com/mod/a', times], 'known by now'); window.fetch = real;
  // A new world can be on any version, with the mods that version has. What a world of its own is called isn't a modpack.
  assert.deepEqual(['1.7.10', '1.14', '1.20.1', '1.20.2', '26.4.1'].map((v) => loadersFor(v).length), [1, 2, 2, 3, 3]);
  const own = { ...extras, mods: [], worlds: [{ name: 'world', now: true }], setup: { ...extras.setup, pack: { id: '1', name: '' } } };
  releases = ['26.4.1', '1.20.1', '1.12.2']; drawExtras(own); assert.equal($('packNow').hidden, true); assert.equal($('worldKindLine').hidden, true);
  $('worldGame').value = '1.12.2'; $('worldGame').onchange(); assert.deepEqual([$('worldKindLine').hidden, $('worldKind').options.map((o) => o.value)], [false, ['forge', 'datapacks']]);
  $('worldGame').value = '26.4.1'; $('worldGame').onchange(); assert.deepEqual($('worldKind').options.map((o) => o.value), ['modded', 'neoforge', 'forge', 'datapacks']);
  drawExtras({ ...own, next: { version: '1.12.2', mode: 'forge', swap: 'new', pack: { id: '2', name: '' } }, pending: [{ do: 'new', kind: 'worlds', file: 'old' }] });
  assert.equal($('pendingText').textContent, 'a new world, old, on minecraft 1.12.2, with forge mods. a backup and a test on a copy come first.');
  drawExtras({ ...own, problems: [{ file: 'a.jar', kind: 'version', id: 'java', text: 'a needs java 16', java: 16 }], mods: [jar(2)] }); assert.equal($('problems').querySelectorAll('button')[0].textContent, 'use java 17');
  releases = []; $('worldGame').value = ''; drawExtras(own);
  $('helpersMore').click(); openPage('config'); assert.deepEqual([view, open()], ['config', []]);
  $('helpersMore').click(); openPage('main'); openPage('config'); assert.deepEqual(open(), [], 'another page and back starts at the list');
  assert.equal($('reach').closest('.inside').id, 'helpersRest', 'the address for people is where the people are');
  assert.match($('viewerLine').textContent + $('moderatorLine').textContent, /looks/);

  // In the Windows app, the app says how its notifications are set, and catches the links that change that.
  assert.equal($('alertsApp').hidden, true, 'a browser has no such app');
  const went = []; Object.defineProperty(location, 'href', { set: (to) => went.push(to), configurable: true });
  const app = (more) => { window.classypanelApp = { notifications: true, closed: false, allowed: true, ...more }; window.fire('classypanel-app'); return [$('alertsOn').checked, $('alertsOn').disabled, $('alertsNote').hidden, $('alertsApp').hidden, $('alertsClosed').checked]; };
  assert.deepEqual(app(), [true, false, true, false, false]); assert.equal($('alertsRest').classList.contains('owner-only') || $('alertsLine').classList.contains('owner-only'), false, 'helpers get them too');
  assert.deepEqual(app({ closed: true }), [true, false, true, false, true]); assert.deepEqual(app({ notifications: false }), [false, false, true, true, false]);
  assert.deepEqual(app({ allowed: false }), [false, true, false, true, false]); app(); drawAlerts({ devices: [{ id: 'a', name: 'iphone', time: 1 }] });
  assert.deepEqual([$('alertsOn').checked, $('devicesMore').textContent], [true, '1 other device gets these']);
  $('alertsOn').checked = false; $('alertsOn').onchange(); $('alertsClosed').checked = true; $('alertsClosed').onchange(); $('alertsTest').onclick();
  assert.deepEqual(went, ['off', 'closed-on', 'test'].map((what) => 'classypanel://notifications/' + what)); delete window.classypanelApp;

  // The eye shows the password and hides it again, and sending the form always hides it.
  const eyes = document.querySelectorAll('.eye'), look = $('password').parentNode.querySelector('.eye');
  assert.equal(eyes.length, document.querySelectorAll('.secret').length); assert.equal(eyes.length, 10);
  look.click(); assert.deepEqual([$('password').type, look.getAttribute('aria-pressed')], ['text', 'true']);
  look.click(); assert.equal($('password').type, 'password');
  look.click(); $('loginForm').fire('submit'); assert.deepEqual([$('password').type, look.getAttribute('aria-pressed')], ['password', 'false']); await settle();

  // Faces come and go one by one, and the others stay as they are.
  const on = (...names) => { drawHere('minecraft', { names, ids: {} }); return $('names').children.map((one) => one.dataset.name); };
  on('A', 'B'); const [one] = $('names').children;
  assert.deepEqual(on('A', 'C'), ['A', 'C']); assert.equal($('names').children[0], one); assert.deepEqual(on(), []);
  ticked($('inviteCopy')); assert.equal($('inviteCopy').textContent, 'copy the code', 'a tick changes no words');

  // Zomboid's settings: every one has a name, in a section, and no name is in there twice.
  for (const which of ['game', 'world']) {
    const keys = ZOMBOID[which].trim().split('\n').filter((line) => !/^(==|--)/.test(line)).map((line) => { assert.ok(line.split(' | ').length > 2, line); return line.split(' | ')[0]; });
    assert.equal(new Set(keys).size, keys.length); assert.ok(keys.length > 100);
  }
  Object.assign(state, { id: 'zomboid', name: 'knoxtown', files: false, chat: undefined, can: ['options', 'schedule'], unapplied: ['world:Zombies', 'world:ZombieConfig.PopulationMultiplier'] }); delete state.chat;
  openPage('main'); await refresh(); openPage('config'); await settle();
  assert.deepEqual(document.querySelectorAll('#views button').filter((b) => !b.hidden).map((b) => b.dataset.view), ['main', 'config']);
  assert.match($('waitsText').textContent, /: zombie count changed/, 'the number that goes with a menu isn\'t mentioned');
  const row = (name, box = 'setBody') => $(box).querySelectorAll('.setting').find((one) => one.children[0].children[0].textContent === name), field = (name, tag, box) => row(name, box).querySelectorAll(tag)[0];
  const put = (name, tag, value, box) => { field(name, tag, box).value = value; field(name, tag, box).fire('input'); }, lines = () => $('setList').querySelectorAll('small.wait').map((one) => one.textContent);
  assert.equal($('setFind').placeholder, 'search all 6 settings'); assert.deepEqual([$('glanceTitle').textContent, $('glance').disabled], ['everything is on default', true]);
  openPart('others'); await settle(); assert.equal(row('loud').closest('.box').parentNode.children[0].textContent, 'from some mod', 'what a mod adds gets a part of its own');
  openPart('creatures'); await settle(); assert.equal(field('zombie count', 'select').value, '4');
  { const all = $('setBody').querySelectorAll('.setting'), of = (one) => one.querySelectorAll('input,select,textarea').find((control) => control.id && control.id === one.htmlFor);
    assert.deepEqual([all.length > 0, all.filter((one) => !of(one)).length, new Set(all.map((one) => one.htmlFor)).size], [true, 0, all.length], 'a setting\'s words belong to its control, not to the reset button in it'); }
  put('zombie count', 'select', '1'); assert.equal(book.edits.get('world:ZombieConfig.PopulationMultiplier'), '2.5', 'the menu fills in its number');
  assert.ok(dirty()); assert.match($('editNote').textContent, /2 changes/); assert.match($('editWhen').textContent, /needs a restart/); assert.deepEqual(lines(), ['2 changes not saved yet']);
  // The same change is everywhere: in the basics, in the search, in the window and in the text.
  openPart('basics'); await settle(); assert.equal(field('zombie count', 'select').value, '1');
  put('player limit', 'input', '300'); assert.deepEqual([$('editSave').disabled, field('player limit', 'input').getAttribute('aria-invalid')], [true, 'true'], 'too many');
  put('player limit', 'input', '8'); assert.deepEqual([$('editSave').disabled, book.edits.size], [false, 2], 'back to what it was');
  $('setFind').value = 'zombie count'; $('setFind').oninput(); assert.deepEqual([$('setFound').textContent.endsWith(' settings') || $('setFound').textContent === '1 setting', field('zombie count', 'select', 'setHits').value], [true, '1']);
  $('setFind').value = 'nonsense'; $('setFind').oninput(); assert.match($('setFound').textContent, /nothing by that name/); $('setFind').value = ''; $('setFind').oninput(); assert.equal($('setHits').children.length, 0);
  $('glance').click(); assert.deepEqual([$('glanceRest').hidden, $('glance').getAttribute('aria-expanded')], [false, 'true']); assert.equal(field('zombie count', 'select', 'changedRows').value, '1');
  row('zombie count', 'changedRows').querySelector('.put').onclick({ preventDefault() {} }); assert.equal(book.edits.size, 0, 'put back'); put('zombie count', 'select', '1', 'changedRows');
  put('player limit', 'input', '9'); assert.equal(field('player limit', 'input', 'changedRows').value, '9', 'what changes while it\'s open is added'); put('player limit', 'input', '8', 'changedRows'); assert.equal(field('player limit', 'input').value, '8');
  $('glance').click(); assert.deepEqual([$('glanceRest').hidden, $('changedRows').children.length, book.edits.size], [true, 0, 2]);
  // All of them at once: the menu and the number it filled in. Who can join doesn't count as changed.
  { const kept = new Map(book.edits), changed = changedOnes(); setItem('game:Open', 'false'); assert.deepEqual(changedOnes(), changed); $('glance').click(); assert.deepEqual([$('revertRow').hidden, $('revertAll').disabled], [false, false]);
    $('revertAll').onclick(); assert.deepEqual([changedOnes(), nowOf('game:Open'), $('revertAll').disabled, $('revertRow').hidden, $('glanceTitle').textContent], [[], 'false', true, false, 'everything is on default']);
    $('glance').click(); book.edits = kept; drawState(); }
  openPart('text'); await settle(); assert.match($('editText').value, /PVP=true/); $('textFiles').children[1].onclick(); await settle();
  assert.match($('editText').value, /Zombies = 1,[^]*PopulationMultiplier = 2\.5,/);
  const typed = (from, to) => { $('editText').value = $('editText').value.replace(from, to); $('editText').oninput(); return $('editProblem').textContent; }, whole = $('editText').value;
  assert.match(typed('Zombies = 1,', 'Zombies = 9,'), /line 3, Zombies: use one of/); assert.equal($('editSave').disabled, true);
  $('editText').value = whole; assert.match(typed('Zombies = 1,', 'Zombies = 1'), /line 3 needs a comma/); $('editText').value = whole; assert.match(typed('    VERSION = 6,\n', ''), /VERSION is missing/);
  $('editText').value = whole; assert.equal(typed('Loud = true', 'Loud = false'), ''); assert.equal(book.edits.get('world:SomeMod.Loud'), 'false', 'and what you type is a change like the others');
  asked.length = 0; $('editSave').click(); await new Promise((done) => setTimeout(done, 2600));
  assert.deepEqual(asked.filter(([end, r]) => end === 'options' && r.op === 'save').map(([, r]) => r.set), [{ Zombies: '1', 'ZombieConfig.PopulationMultiplier': '2.5', 'SomeMod.Loud': 'false' }]);
  // The bar stays to say it's saved, with the restart that's needed, until you've answered.
  assert.deepEqual([dirty(), $('saveBar').hidden, $('editNote').textContent, $('editSave').hidden, $('editRestart').hidden], [false, false, 'saved', true, false]);
  $('editLater').click(); assert.equal($('saveBar').hidden, true); leavePart();
  // A number says what it counts, and what some of its values mean.
  { const about = (text) => aboutNumber(text), say = (text, n) => amount(about(text), n);
    assert.deepEqual([say('days', '1'), say('days', '216.0'), say('%, slide', '50'), say('', '9'), say('blocks/s', '1')], ['1 day', '216 days', '50%', '9', '1 blocks/s']);
    assert.deepEqual(about('minutes, per=60, 0=never, 5').picks, [['0', 'never'], ['5', '5 minutes']]); assert.equal(about('minutes, per=60, 0=never').per, 60);
    assert.deepEqual(['0', '0.05', '0.2', '0.4', '0.6', '2', '3'].map((n) => lootWord(Number(n))), ['none', 'insanely rare', 'extremely rare', 'rare', 'normal', 'common', 'abundant']);
    assert.deepEqual([needsOf('!PVP', 'game'), needsOf('Speed!=4', 'world'), needsOf('', 'game')], [{ id: 'game:PVP', off: true, not: false, value: undefined }, { id: 'world:Speed', off: false, not: true, value: '4' }, null]);
    const was = book.edits; book.edits = new Map([['game:PVP', 'false']]); assert.deepEqual([lacks({ needs: needsOf('PVP', 'game') }), lacks({ needs: needsOf('!PVP', 'game') })], ['turn on "pvp" first.', '']); book.edits = was; }
  // What needs another setting names one that's there.
  for (const which of ['game', 'world']) { const known = new Set(ZOMBOID[which].split('\n').map((line) => line.split(' | ')[0])); for (const line of ZOMBOID[which].split('\n')) { const need = needsOf(line.split(' | ')[4], which); if (need) assert.ok(known.has(need.id.slice(which.length + 1)), line); } }
  for (const [, , , ...groups] of MINECRAFT) for (const [, ...list] of groups) for (const one of list) if (one[5] && one !== '--') assert.ok(MINECRAFT.some(([, , , ...all]) => all.some(([, ...items]) => items.some((item) => item[0] === needsOf(one[5], 'file').id.slice(5)))), one[0]);
  // Signing in: every window ends with a page that says it worked.
  $('passkeyAdd').onclick(); assert.deepEqual([$('way').open, $('passkeyForm').hidden, $('wayTick').hidden, $('wayDone').hidden], [true, false, true, true]);
  wayDone('passkey added', 'x'); assert.deepEqual([$('passkeyForm').hidden, $('wayTick').hidden, $('wayTitle').textContent], [true, false, 'passkey added']); $('wayClose').onclick(); assert.equal($('way').open, false);
  { const key = (id, host) => ({ id, host, name: 'iphone', added: 1, used: null }), look = () => [$('passkeyHere').textContent, $('passkeyList').querySelectorAll('.here').length, $('signSum').textContent.split(',')[0]];
    localStorage.removeItem('passkey'); drawPasskeys({ here: 'a.ts.net', others: [], passkeys: [] }); assert.deepEqual(look(), ['add a passkey', 0, 'no passkeys yet']);
    drawPasskeys({ here: 'a.ts.net', others: [], passkeys: [key('1', 'a.ts.net')] }); assert.deepEqual(look(), ['add this device', 0, '1 passkey']);
    myKey('1'); drawPasskeys({ here: 'a.ts.net', others: [], passkeys: [key('1', 'a.ts.net')] }); assert.deepEqual(look(), ['add another passkey', 1, '1 passkey']); localStorage.removeItem('passkey'); }
  // The row at the top: the last one that's shown stays, a hidden one that's still on says so, and a name of your own.
  { const one = (id, more) => ({ id, tab: id, game: id, name: id + ' one', given: id, installed: true, hidden: false, on: true, ...more }), rows = () => $('serverList').querySelectorAll('small').map((line) => line.textContent), flips = () => $('serverList').querySelectorAll('.eye');
    shelf = { sorted: true, servers: [one('minecraft'), one('zomboid', { tab: 'nights', name: 'nights' })] }; drawServers(); assert.deepEqual([rows(), flips().map((flip) => flip.disabled), $('serversSort').hidden, $('addOpen').hidden], [['online minecraft one', 'online zomboid'], [false, false], true, true]);
    { const grips = $('serverList').querySelectorAll('.grip'), key = (at, name) => { let kept = false; grips[at].onkeydown({ key: name, preventDefault() { kept = true; } }); return kept; };
      assert.deepEqual([grips.map((grip) => [grip.hidden, grip.getAttribute('aria-label')]), key(0, 'ArrowUp'), key(0, 'Tab')], [[[false, 'Move minecraft, 1 of 2. use the arrow keys'], [false, 'Move nights, 2 of 2. use the arrow keys']], true, false]); assert.deepEqual(shelfIds(), ['minecraft', 'zomboid']); }
    flips()[1].onclick(); assert.deepEqual([$('confirm').open, rows()[1], flips()[1].getAttribute('aria-pressed')], [false, 'online hidden', 'false']);  // no question, and it's there at once
    shelf = { sorted: false, servers: [one('minecraft', { hidden: true }), one('zomboid')] }; drawServers(); assert.deepEqual([rows(), flips().map((flip) => flip.disabled)], [['online hidden', 'online the only one, so it stays'], [false, true]]);
    shelf = { sorted: true, servers: [one('minecraft'), one('zomboid', { installed: false, hidden: true })] }; drawServers(); assert.deepEqual([rows().length, $('addOpen').hidden, $('serverAdd').hidden, $('serverAdd').textContent], [1, false, true, 'zomboid']);
    { const was = last, lights = () => $('serverList').querySelectorAll('small').map((line) => line.children[0].className); last = { id: 'minecraft', status: 'starting' };  // each has its light: the one on this page the way it is there
      shelf = { sorted: true, servers: [one('minecraft', { status: 'online' }), one('zomboid', { on: false, status: 'crashed' })] }; drawServers(); assert.deepEqual([rows(), lights()], [['starting minecraft one', 'crashed zomboid one'], ['dot wait', 'dot bad']]); last = was; }
    // Right of the arrow: a light only while a server needs someone, with the color it has in the menu, until it's over or its message is closed.
    { const lit = (...troubles) => { drawTrouble({ servers: troubles.map((trouble, i) => ({ id: 's' + i, tab: 'tab' + i, trouble })) }); return $('rowDot').hidden ? '' : $('rowDot').className; };
      assert.deepEqual([lit(null, undefined), lit(null, { status: 'crashed', crash: 5 }), lit({ status: 'not answering' }), lit({ status: 'starting', crash: 5 }), lit({ status: 'starting', crash: 5 }, { status: 'crashed', crash: 6 })], ['', 'dot bad', 'dot bad', 'dot wait', 'dot bad']);
      assert.equal($('rowOpen').getAttribute('aria-label'), 'Manage servers. tab0 crashed and is starting again. tab1 crashed');
      localStorage.setItem('crash-closed-s0', 5); assert.deepEqual([lit({ status: 'crashed', crash: 5 }), lit({ status: 'crashed', crash: 6 }), lit({ status: 'not answering' })], ['', 'dot bad', 'dot bad'], 'closing one says nothing about the next'); localStorage.removeItem('crash-closed-s0'); }
    // One button for every game, which unfolds. While one is being added, there's nothing more to add.
    shelf = { sorted: true, another: ['minecraft', 'zomboid'], servers: [one('minecraft'), one('zomboid')] }; drawServers(); $('addOpen').onclick(); assert.deepEqual([$('serverAdd').hidden, $('addOpen').getAttribute('aria-expanded'), $('addGames').children.map((game) => game.textContent)], [false, 'true', ['minecraft', 'zomboid']]);
    shelf = { sorted: true, another: [], servers: [one('minecraft'), one('minecraft2', { installed: false, draft: true })] }; drawServers(); assert.deepEqual([rows()[1], $('addOpen').hidden, $('serverAdd').hidden], ['not set up yet', true, true]);
    // The x: not while it's on, one question that says what stays, and "add" brings it back.
    { const off = () => $('serverList').querySelectorAll('.away'); shelf = { sorted: true, servers: [one('minecraft'), one('zomboid', { on: false })] }; drawServers();
      const real = arrange; arrange = async () => true; await off()[0].onclick(); arrange = real; assert.deepEqual([$('confirm').open, rows()[0]], [false, 'stop it first, then remove it']); stopFirst = ''; clearTimeout(stopFirstFor); drawServers();
      off()[1].onclick(); assert.deepEqual([$('confirm').open, $('confirmTitle').textContent], [true, 'remove zomboid from the list?']); assert.match($('confirmText').textContent, /files, worlds and backups all stay/); closeAsk();
      shelf = { sorted: true, servers: [one('minecraft'), one('zomboid', { on: false, removed: true })] }; drawServers(); assert.deepEqual([rows(), off().map((x) => x.disabled), $('serverAdd').textContent], [['online the only one, so it stays'], [true], 'put zomboid back']); }
    // Deleting: only for the ones added in the panel, only with the name typed, and it can be put back until the trash is emptied.
    { const real = arrange, sent = [], sure = (text) => { $('sure').value = text; $('sure').oninput(); return $('confirmYes').disabled; }; arrange = async (body) => { sent.push(body); return true; };
      shelf = { sorted: true, servers: [one('minecraft', { on: false }), one('minecraft2', { on: false, tab: 'Sky  Block'.replace('  ', ' '), deletes: true, size: 2e9 })] }; drawServers();
      const off = $('serverList').querySelectorAll('.away'); off[0].onclick(); assert.equal($('confirmLater').hidden, true); closeAsk();
      off[1].onclick(); assert.equal($('confirmLater').textContent, 'delete it'); $('confirmLater').onclick(); $('confirm').onclose();  // a browser says it's closed after the next question is open
      assert.deepEqual([$('confirmTitle').textContent, $('sureBox').hidden, $('confirmYes').disabled, sure('sky'), sure('')], ['delete Sky Block?', false, true, true, true]);
      $('sureBox').onsubmit({ preventDefault() {} }); assert.deepEqual([$('confirm').open, sent, sure(' sky block ')], [true, [], false]);
      $('confirmYes').onclick(); await new Promise((done) => setTimeout(done, 20)); assert.deepEqual(sent, [{ delete: 'minecraft2', name: 'Sky Block' }]);
      ask('go?', 'yes', () => {}); assert.deepEqual([$('sureBox').hidden, $('confirmYes').disabled, $('sure').value], [true, false, '']); closeAsk();
      shelf = { sorted: true, another: [], servers: [one('minecraft')], trash: [{ id: 'minecraft2', name: 'Sky Block', size: 2e9, deleted: Date.now() }] }; drawServers();
      assert.deepEqual([$('addOpen').hidden, $('addEmpty').hidden], [false, false]); assert.match($('addBack').textContent, /^put Sky Block back/);
      $('addEmpty').onclick(); assert.match($('confirmText').textContent, /deletes Sky Block for good, with its worlds/); closeAsk(); arrange = real; }
    // The panel restarts on the way, so the page keeps asking until it's done. If it didn't work, it says why.
    { const real = [arrange, api]; let left = 2; const one2 = one('minecraft2', { on: false }), end = (more) => ({ sorted: true, servers: [one('minecraft')], trash: [], ...more });
      arrange = async () => { shelf = end({ servers: [one('minecraft'), one2], busy: { do: 'delete', id: 'minecraft2' } }); return true; };
      const gone = () => !shelf.servers.some((now) => now.id === 'minecraft2');
      api = async (path) => { if (path !== '/api/servers') return real[1](path); if (left-- > 1) throw new Error('restarting'); return end(); };
      assert.equal(await trashed({ delete: 'minecraft2' }, 'delete-minecraft2', gone), true); assert.equal(rows().length, 1);
      api = async (path) => (path === '/api/servers' ? end({ servers: [one('minecraft'), one2], trouble: { 'delete-minecraft2': 'it has a backup going' } }) : real[1](path));
      assert.equal(await trashed({ delete: 'minecraft2' }, 'delete-minecraft2', gone), false); assert.match($('problem').textContent, /backup going/); showProblem(''); [arrange, api] = real; }
    // One left still has its tab. Without it, hiding one looked like hiding both.
    drawChoose({ id: 'minecraft', servers: [{ id: 'minecraft', tab: 'minecraft' }] }); assert.equal($('tabs').hidden, false);
    drawChoose({ id: 'zomboid', choose: 'again', servers: [{ id: 'zomboid', tab: 'zomboid' }] }); assert.deepEqual([$('choose').hidden, $('notThisGo').textContent], [true, 'choose another game']);
    drawChoose({ id: 'zomboid', servers: [{ id: 'minecraft', tab: 'minecraft' }, { id: 'zomboid', tab: 'zomboid' }] }); assert.deepEqual([$('notThis').hidden, $('notThisGo').textContent], [false, 'don\'t need this? hide zomboid']); shelf = null; }
  // Zomboid's players: other names, other words, and reactions of their own.
  Object.assign(state, { can: ['options', 'schedule', 'chat', 'players'], chat: [{ time: 1, level: 'INFO', text: '', chat: { who: '', text: 'Big Al-2 left the game', about: 'Big Al-2' } }] });
  // The same name in both games is two faces, and the app opens on the server it was on.
  Object.assign(state, { id: 'minecraft', files: true, players: { online: 1, max: 20, names: ['Boss'], ids: { Boss: 'c'.repeat(32) } } }); await refresh(); assert.deepEqual([ids.Boss, localStorage.getItem('server')], ['c'.repeat(32), 'minecraft']);
  Object.assign(state, { id: 'zomboid', files: false, players: { online: 0, max: 8, names: [], ids: {} } }); await refresh(); assert.deepEqual([ids.Boss, localStorage.getItem('server')], [undefined, 'zomboid']);
  crew = [person('Big Al-2', { id: 'a'.repeat(32), listed: true, role: 'user', played: true }), person('Boss', { id: 'b'.repeat(32), op: true, role: 'gm' })];
  await refresh(); openPage('players'); await settle();
  assert.match($('people').textContent, /Boss.*game master/); assert.deepEqual([$('allowNote').hidden, $('lookBox').hidden], [false, false]);
  assert.match($('joinBox').textContent, /16261.*192\.0\.2\.7/); assert.deepEqual([$('joinOpen').textContent, $('joinBox').open], ['invite friends', false]);
  await $('joinOpen').onclick(); assert.deepEqual([$('joinBox').open, $('toast').parentNode === $('joinBox')], [true, true], 'messages come along into the window'); $('joinBox').querySelector('.shut').onclick(); assert.deepEqual([$('joinBox').open, $('toast').parentNode === document.body], [false, true]);
  { const had = far, path = () => [/stopped|maybe|good/.exec($('joinPath').className)[0], $('sendTitle').textContent, $('homeRow').hidden];
    far = null; drawFar({ tries: true, ports: [[16261, 'UDP']], router: {}, failed: 5, outside: '1.2.3.4' }); assert.deepEqual(path(), ['stopped', 'for someone in your own home', true]); assert.ok($('joinOpen').querySelector('.dot'), 'a dot, because friends can\'t get in');
    drawFar({ failed: null, given: true }); assert.deepEqual(path(), ['maybe', 'send them this', false]); drawFar({ works: Date.now() }); assert.deepEqual(path(), ['good', 'send them this', false]); assert.match($('sendText').textContent, /1\.2\.3\.4/); far = had; nameJoin(); }
  assert.match(joinWords('1.2.3.4', 16261), /this address: 1\.2\.3\.4 and this port: 16261\. pick a username/);
  // Only what's needed goes out of the folder, by its place in it. The body's pictures are known by their name.
  const file = (path) => ({ name: path.split('/').pop(), size: 3, webkitRelativePath: path, arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer });
  $('lookFiles').files = [file('textures/Cow.png'), file('textures/Clothes/Hat/Red.png'), file('textures/other/Red.png')]; asked.length = 0; await $('lookFiles').onchange();
  assert.match($('problem').textContent, /not Skin/); assert.ok(!asked.some(([, r]) => r && r.op === 'pictures'));
  $('lookFiles').files = [...$('lookFiles').files, file('textures/Body/Skin.png')]; await $('lookFiles').onchange();
  assert.deepEqual(asked.filter(([, r]) => r && r.op === 'pictures').map(([, r]) => r), [{ op: 'pictures', pictures: { 'clothes/hat/red': 'AQID', Skin: 'AQID' }, last: true }]);
  openPerson('Big Al-2'); await settle(); assert.deepEqual([$('personName').textContent, $('personFarWhat').textContent, $('personFar').textContent, $('personKills').textContent], ['Big Al-2', 'character survived', '3 days', '1,204']);
  const kinds = new Set(); for (let i = 1; i <= 60; i++) { $('personFace').onclick(); if (i % 5 === 0) kinds.add(mood); }
  assert.ok(kinds.has('turned') && kinds.has('love') && !kinds.has('hissing'));
  assert.equal(readable(encodeURIComponent('Big Al-2')), 'Big Al-2'); assert.equal(readable('%'), '');
  leavePerson(); crew = null; roster = null;
  // Its game page looks and works like Minecraft's: a mode, updates to download first, a trash.
  const lamp = { id: '1000001', name: 'Better Lamps', size: 2e6, picture: false, on: true, made: 1, unread: false, maps: [], update: true, gone: false, wait: null, mods: [{ id: 'Lamps', name: 'Better Lamps', version: '1.2', old: false, java: false, least: '', on: true }] };
  shop = { game: { version: '42.23.0', build: '1' }, mode: 'modded', next_mode: 'modded', modes: ['modded', 'maps', 'plain'], trash: [{ id: '1000003', name: 'Tools', size: 1e6, time: 1 }], items: [lamp, { ...lamp, id: '1000002', name: 'Oak Town', on: false, update: false, mods: [] }],
    worlds: [{ id: '', name: 'Knox', now: true, size: 3e6, played: 1, without: [] }, { id: '17', name: 'Second Town', now: false, size: 2e6, played: 1, without: ['Lamps'] }], pending: [], next: null, undo: false, problems: [], maps: [{ id: 'Oak', name: 'Oak', mod: 'Oak Town', item: '1000002', over: ['Elm'], cells: 1 }, { id: 'Elm', name: 'Elm', mod: 'Elm', item: null, over: [], cells: 1 }], upgrade: null, updates: { time: 1 } };
  Object.assign(state, { can: ['options', 'schedule', 'chat', 'players', 'workshop'] }); await refresh(); openPage('mods'); await settle();
  assert.deepEqual([$('workshopBox').hidden, $('mapsBox').hidden, $('datapacksBox').hidden, $('modsBox').hidden, $('trashBox').hidden, $('pending').hidden], [false, false, true, true, false, true]);
  assert.match($('workshop').textContent, /Better Lamps 1\.2for build 42.*update available(?!. get it).*Oak Town/); assert.match($('maps').textContent, /shares a part of the map with Elm.*Knox Country/);
  assert.deepEqual([$('versionText').textContent, $('versionMode').textContent, $('sumWorkshop').textContent, $('checkUpdates').textContent, $('trashMore').textContent], ['zomboid 42.23.0', 'with mods', '1 of 2 enabled', 'download update', '1 mod, 1 mb']);
  assert.deepEqual([$('worldsTitle').textContent, $('worldNew').textContent, $('worldMake').textContent, $('worldsRest').open], ['save', 'new save', 'create save', false]);
  assert.equal($('worldOn').textContent, 'Knoxplaying now, 3 mb'); assert.match($('worldOnDot').className, /\bon\b/); assert.doesNotMatch($('worlds').textContent, /Knox/);
  assert.match($('worlds').textContent, /Second Town.*mods that are disabled now: Lamps/);
  asked.length = 0; { const flip = $('workshop').querySelectorAll('.switch-box').find((b) => !b.checked); flip.checked = true; flip.fire('change'); flip.fire('click'); } await settle(); assert.deepEqual(asked.find(([end]) => end === 'files')[1], { op: 'change', do: 'on', id: '1000002' }); await new Promise((done) => setTimeout(done, 900));
  assert.equal($('worldsNote').textContent, '1 other save kept'); $('worldsOpen').click(); assert.deepEqual([$('worldsRest').open, $('worldsPick').textContent, $('worldForm').hidden, $('worldList').hidden], [true, 'saves', true, false]);
  asked.length = 0; $('worlds').querySelectorAll('button').find((b) => b.textContent === 'switch').onclick(); await settle(); assert.deepEqual(asked.find(([end]) => end === 'files')[1], { op: 'change', do: 'world-use', id: '17' }); await new Promise((done) => setTimeout(done, 900));
  assert.deepEqual([$('worldsRest').classList.contains('finished'), $('worldsRest').querySelector('.task-done').querySelector('h2').textContent], [true, 'next up: Second Town'], 'it says that it worked'); $('worldsRest').querySelector('.task-done').querySelectorAll('button').at(-1).onclick(); assert.equal($('worldsRest').open, false); $('worldsOpen').click(); assert.equal($('worldsRest').classList.contains('finished'), false);
  $('worldNew').click(); assert.deepEqual([$('worldForm').hidden, $('worldList').hidden, $('worldsPick').textContent], [false, true, 'new save']); $('worldName').value = ' Third '; $('worldSeed').value = 'abc'; asked.length = 0; $('worldForm').requestSubmit(); await settle();
  assert.deepEqual(asked.find(([end]) => end === 'files')[1], { op: 'change', do: 'world-new', name: 'Third', seed: 'abc' }); await new Promise((done) => setTimeout(done, 900)); assert.match($('worldsRest').querySelector('.task-done').textContent, /next up: Third.*Knox is kept/); closeTasks(true); assert.equal($('worldsRest').open, false);
  assert.deepEqual([big(3.4e6), big(3.6e9), big(12e9)], ['3.4 mb', '3.4 gb', '11 gb']);  // a small backup isn't "0 gb"
  asked.length = 0; $('checkUpdates').onclick(); await settle(); assert.deepEqual(asked.find(([end]) => end === 'updates')[1], { op: 'get', ids: ['1000001'] });
  $('maps').querySelectorAll('button').find((b) => b.textContent === '\u2193' && !b.disabled).onclick(); await settle(); assert.deepEqual(asked.filter(([end]) => end === 'files').at(-1)[1], { op: 'change', do: 'maps', order: ['Elm', 'Oak'] });
  shop = { ...shop, next_mode: 'plain', pending: [{ do: 'update', id: '1000001', name: 'Better Lamps' }], items: [{ ...lamp, update: false, wait: 'update' }] }; await loadExtras();
  assert.deepEqual([$('pending').hidden, $('pendingRestart').textContent, $('versionNext').textContent, $('mode').value, $('pendingTitle').textContent], [false, 'apply and restart', 'after the restart: without mods', 'plain', 'Better Lamps will be updated']);
  assert.match($('workshop').textContent, /will be updated at the restart/);
  asked.length = 0; $('pendingClear').onclick(); await settle(); assert.deepEqual(asked.find(([end]) => end === 'files')[1], { op: 'clear' }, 'one change goes back right away');
  shop = { ...shop, pending: [{ do: 'update', id: '1000001', name: 'Better Lamps' }, { do: 'order', id: '', name: 'the mod list' }] }; await loadExtras(); assert.equal($('pendingTitle').textContent, '2 changes waiting');
  asked.length = 0; $('pendingClear').onclick(); await settle(); assert.deepEqual([asked.some(([end]) => end === 'files'), $('confirmNo').textContent, $('confirmYes').classList.contains('danger')], [false, 'keep them', false], 'more of them are asked about'); closeAsk();
  shop = null; openPage('config'); await settle();
  vm.runInThisContext("extras = null");
  Object.assign(state, { id: 'minecraft', name: 'oakcraft', files: true, chat: [], can: ['rules'], unapplied: [] }); closeSettings(); openPage('main'); await refresh();
  // Minecraft's settings are the same page, with server.properties and the game rules in it.
  openPage('config'); await settle(); openPart('basics'); await settle(); await settle();
  for (const [, , , ...groups] of MINECRAFT) for (const [, ...list] of groups) for (const one of list) assert.ok(one === '--' || one.length === 5 || one.length === 6, String(one));
  const keys = MINECRAFT.flatMap(([, , , ...groups]) => groups.flatMap(([, ...list]) => list.filter((one) => one !== '--').map(([key]) => key))); assert.equal(new Set(keys).size, keys.length);
  for (const key of MINECRAFT_BASICS.flatMap(([, ...keys]) => keys)) assert.ok(keys.includes(key), key);
  assert.equal(row('raids'), undefined, 'a rule this version doesn\'t have isn\'t there');
  asked.length = 0; put('player limit', 'input', '30'); field('keep inventory', 'input').checked = true; field('keep inventory', 'input').fire('input');
  assert.match($('editWhen').textContent, /some of them need a restart/);
  openPart('text'); await settle(); assert.match($('editText').value, /max-players=30/); $('editText').value += 'pvp-mod=1\n'; $('editText').oninput();
  $('editSave').click(); await new Promise((done) => setTimeout(done, 2600));
  assert.equal(properties.text, 'motd=hi\nmax-players=30\nwhite-list=true\nlevel-name=world\nmymod.speed=3\npvp-mod=1\n', 'only those lines');
  assert.deepEqual([asked.filter(([end]) => end === 'rule').map(([, r]) => r), dirty()], [[{ rule: 'keep_inventory', value: true }], false]);
  // The owner's passkeys: which address each is for, what to do at the others, and no form where there can't be one.
  { const one = { id: 'k1', host: 'a.ts.net', name: 'iphone', added: Date.now() };
    drawPasskeys({ here: '', others: ['a.ts.net', 'b.example'], passkeys: [] });
    assert.match($('passkeyText').textContent, /open the panel at a\.ts\.net or b\.example/); assert.equal($('passkeyAdd').hidden && $('passwordKeys').hidden, true);
    drawPasskeys({ here: 'a.ts.net', others: ['b.example'], passkeys: [one] });
    assert.match($('passkeyList').textContent, /iphone.*added.*not used yet/); assert.match($('signSum').textContent, /^1 passkey/); assert.equal($('passkeyAdd').hidden, false); assert.equal($('passwordKeys').hidden, false);
    drawPasskeys({ here: 'a.ts.net', others: [], passkeys: [] }); }
  { $('passwordChange').click(); assert.equal($('passwordForm').hidden, false); $('passwordOld').value = 'the old one'; $('passwordNew').value = 'a new password'; $('passwordAgain').value = 'another one'; asked.length = 0; $('passwordForm').requestSubmit(); await settle();
    assert.deepEqual([asked.length, $('passwordError').textContent], [0, 'the two new passwords aren\'t the same.']); $('passwordAgain').value = 'a new password'; $('passwordForm').requestSubmit(); await until(() => $('passwordForm').hidden); assert.deepEqual([$('wayTitle').textContent, $('wayDone').hidden], ['password changed', false]); $('wayClose').onclick();
    assert.deepEqual([asked.find(([end]) => end === 'password')?.[1], $('passwordForm').hidden, $('passwordOld').value], [{ old: 'the old one', new: 'a new password' }, true, '']); }
  // The message with a resource pack is words here, and json in the file. What's more than words stays as it is.
  assert.deepEqual(['{"text":"take it"}', '"take it"', 'take it', '', '{"text":"a","color":"red"}'].map(promptText), ['take it', 'take it', 'take it', '', '{"text":"a","color":"red"}']);
  assert.deepEqual(['say "hi"', '', '{"text":"a","color":"red"}', '12'].map(promptLine), ['{"text":"say \\"hi\\""}', '', '{"text":"a","color":"red"}', '{"text":"12"}']);
  setItem('file:resource-pack-prompt', 'take it'); assert.match(wholeFile(), /^resource-pack-prompt=\{"text"\\:"take it"\}$/m); assert.equal(inFile(wholeFile(), book.items.get('file:resource-pack-prompt')), 'take it'); discardSettings(); await settle();
  // The whitelist is a switch here too. It goes through the game, which writes it in the file itself, so there's nothing to restart for.
  openPart('basics'); await settle(); { const list = field('whitelist', 'input'); assert.equal(list.checked, true); asked.length = 0; list.checked = false; list.fire('input'); assert.equal($('editWhen').textContent, 'not saved yet. works right away.');
    $('editSave').click(); await new Promise((done) => setTimeout(done, 900)); assert.equal($('editNote').textContent, 'saved'); assert.deepEqual(asked.filter(([end, r]) => end === 'player' || (end === 'files' && r.op === 'write')), [['player', { do: 'whitelist-off' }]]); assert.match(book.file.shown, /white-list=false/);
    assert.deepEqual([$('editRestart').hidden, nowOf('file:white-list')], [true, 'false']); closeKept(); }
  // The text is at the end of each section that has a file, and in its place comes the way back. Only game rules have no file.
  openPart('joining'); await settle(); { const line = () => [$('rawLine').hidden, $('editRaw').hidden, $('editBack').hidden]; assert.deepEqual(line(), [false, false, true]);
    $('editRaw').click(); await settle(); assert.deepEqual([partShown, $('setTitle').textContent, ...line()], ['text', 'joining as text', false, true, false]); $('editBack').click(); if (!wide.matches) showPart('joining');  /* what the browser's own back does */ await settle(); assert.deepEqual([partShown, ...line()], ['joining', false, false, true]);
    assert.deepEqual(['basics', 'joining', 'loot'].map(textFor), ['file', 'file', '']); openPart('loot'); await settle(); assert.deepEqual(line(), [false, true, true]); openPart('sign'); assert.equal($('rawLine').hidden, true); }
  // An expert's setting only shows once it's not normal.
  { const spare = [...book.items.values()].find((item) => item.spare && item.kind === 'switch'); assert.equal(showable(spare), false); setItem(spare.id, spare.usual === 'true' ? 'false' : 'true'); assert.equal(showable(spare), true); discardSettings(); await settle(); }
  leavePart(); seek('distance'); assert.match($('setFound').textContent, /^\d settings$/); seek('level-name'); assert.equal($('setFound').textContent, 'level-name is under "edit as text".');
  seek('mymod'); assert.equal($('setFound').textContent, '1 setting'); openPage('main'); openPage('config'); assert.equal($('setFind').value, '', 'leaving starts over');
  openPage('main'); await refresh();
  assert.equal(document.querySelectorAll('#views button').filter((b) => b.hidden).length, 0);

  // Another server opens on the page you're on, also on the same section. Until it's there, nothing of the old one can be pressed.
  const other = async (id) => { switchTo(id); const held = $('playersPage').inert && $('server').classList.contains('coming'); Object.assign(state, id === 'zomboid' ? { id, files: false, can: ['options', 'schedule', 'chat', 'players', 'workshop'] } : { id, files: true, can: ['rules', 'schedule'] }); await settle(); await settle(); assert.deepEqual([held, $('playersPage').inert, $('server').classList.contains('coming')], [true, false, false]); };
  $('worldsOpen').click(); $('worldNew').click(); $('worldName').value = 'left over'; await other('zomboid'); assert.equal($('worldsRest').open, false, 'a window belongs to one server'); $('worldsOpen').click(); assert.deepEqual([$('worldForm').hidden, $('worldName').value], [true, '']); closeTasks(true); await other('minecraft');
  openPage('players'); await settle(); await other('zomboid'); assert.deepEqual([view, $('playersPage').hidden, $('mainPage').hidden], ['players', false, true]);
  openPage('config'); await settle(); openPart('loot'); await settle(); await other('minecraft'); assert.deepEqual([view, part, book.of], ['config', 'loot', 'minecraft']);
  openPart('performance'); await settle(); await other('zomboid'); assert.deepEqual([view, part], ['config', ''], 'zomboid has no such section'); openPage('main'); await other('minecraft'); assert.equal(view, 'main');

  // Zomboid's console: its own commands, with the items, vehicles and settings this server has
  await other('zomboid'); state.players = { online: 2, max: 20, names: ['BlockyBea', 'MossyMo'], ids: {} };
  crew = [person('Big Al-2', { listed: true }), person('GrieferGreg', { banned: true }), person('admin', { op: true, own: true })]; openPage('main'); await refresh(); known.time = 0; box.blur(); box.focus(); await settle(); await settle();
  for (const [typing, first] of [['pl', 'players'], ['horde', 'createhorde'], ['heli', 'chopper'], ['clear', 'stopweather'], ['additem ', '"BlockyBea"'], ['additem mossy', '"MossyMo"'], ['additem "BlockyBea" ', '"Base.Axe"'], ['additem "BlockyBea" axe', '"Base.Axe"'], ['additem "BlockyBea" "pick', '"Base.Pickaxe"'],
    ['addvehicle nyala', '"Base.CarNormal"'], ['addvehicle "Base.CarNormal" ', '"BlockyBea"'], ['teleportplayer "BlockyBea" ', '"MossyMo"'], ['addxp "MossyMo" carp', 'Woodwork='], ['unbanuser ', '"GrieferGreg"'], ['banuser big', '"Big Al-2"'], ['setaccesslevel "Big Al-2" mod', '"moderator"'],
    ['changeoption maxp', 'MaxPlayers'], ['changeoption PVP ', '"true"'], ['godmodeplayer "MossyMo" ', '-true'], ['servermsg ', '"'], ['kickuser "MossyMo" -r ', '"']]) { type(typing); assert.equal((shown() || [])[0], first, typing); }
  for (const typing of ['servermsg "horde', 'servermsg "to all"', 'additem "BlockyBea" "Base.Nothing', 'players', 'players ', 'nothing ', 'unbanuser "Big', 'teleportto "MossyMo" 10']) { type(typing); assert.equal(shown(), null, typing); }
  type('unbanuser admin'); assert.equal(shown(), null, 'the console\'s own account isn\'t somebody');
  type('additem big'); assert.equal(shown(), null, 'not online');
  type('addi'); key('Tab'); assert.equal(box.value, 'additem '); key('Tab'); key('Tab'); assert.equal(box.value, 'additem "BlockyBea" "Base.Axe" '); assert.equal(shown()[0], '1');
  type('additem "BlockyBea" firefighter'); assert.match($('hints').textContent, /"Base\.Axe".*firefighter axe/);
  localStorage.removeItem('used'); used = {}; for (const command of ['additem "BlockyBea" "Base.Pickaxe" 2', 'servermsg "Base.Katana for all"', 'addxp "MossyMo" Axe=5']) { type(command); $('commandForm').fire('submit'); await settle(); }
  assert.deepEqual(Object.keys(JSON.parse(localStorage.getItem('used'))).sort(), ['"Base.Pickaxe"', 'Axe=', 'additem', 'addxp', 'servermsg'], 'never who it was for, or what you said');
  type('additem "BlockyBea" '); assert.equal(shown()[0], '"Base.Pickaxe"', 'what you used before comes first'); type(''); box.blur(); crew = null;
  // The console does what a server can, and nothing else asks the game to do something
  await other('minecraft'); type('weather '); assert.deepEqual(shown(), ['clear', 'rain', 'thunder']); type(''); box.blur();

  // A game that isn't there yet: its tab builds it, each with its own questions
  const both = (more) => Object.assign(state, { installed: false, building: { running: false, failed: false, lines: [], memory: 16, eula: 'https://example.com/' + more.game, adopt: null, ...more } });
  const asks = () => $('buildForm').querySelectorAll('[data-build]').map((row) => row.hidden);
  const visit = async (id) => { Object.assign(state, { id, name: id }); pick(id); await settle(); await refresh(); };
  both({ game: 'zomboid' }); await visit('zomboid');
  assert.deepEqual([$('server').hidden, $('buildForm').hidden, $('adoptBox').hidden, asks(), $('buildMemory').value, $('buildEula').href], [true, false, true, [true, true], '4', 'https://example.com/zomboid']);
  assert.match($('missingText').textContent, /zomboid.*steam/); assert.match($('buildTerms').textContent, /steam/);
  $('buildForm').fire('submit'); await settle(); assert.match($('buildError').textContent, /terms/);
  $('buildAgree').checked = true; $('buildForm').fire('submit'); await until(() => asked.some(([what]) => what === 'build')); const { memory, hours, eula } = asked.findLast(([what]) => what === 'build')[1]; assert.deepEqual([memory, hours, eula], [4, [0, 12], true]);
  both({ game: 'minecraft', adopt: 'sudo bash x' }); await visit('minecraft'); assert.deepEqual([asks(), $('buildAgree').checked, $('buildMemory').value, $('adoptBox').hidden], [[false, false], false, '12', false]); assert.match($('missingText').textContent, /minecraft/);
  // The build says what it does in words. The technical lines stay folded, until it fails.
  for (const [line, says] of [[' \x1b[0mUpdate state (0x61) downloading, progress: 62.34 (4513943508 / 7240773647)', ['downloading the game', 62]], ['Get:2 http://example.com noble/main amd64 java', ['getting java, which minecraft needs', null]],
    ['something else', ['getting ready', null]]]) assert.deepEqual(buildStep([line, 'a line about nothing']), says);
  both({ game: 'zomboid', running: true, lines: ['Update state (0x101) committing, progress: 5.0 (1 / 2)'] }); await refresh();
  assert.deepEqual([$('buildingStep').textContent, $('buildingNow').hidden, $('buildingLines').hidden], ['putting the game in place: 5%', false, true]);
  both({ game: 'zomboid', failed: true, lines: ['ERROR: no'] }); await refresh();
  assert.deepEqual([$('buildingNow').hidden, $('buildingLines').hidden], [true, false]);
  state.installed = true; delete state.building; await refresh();

  // Two functions with one name: the last one quietly wins, and what used the first breaks.
  const names = [...text('app.js').matchAll(/^(?:async )?function (\w+)/gm)].map(([, name]) => name);
  assert.deepEqual(names.filter((name, i) => names.indexOf(name) !== i), []);

  // The last 24 hours on the overview: one switch for all the graphs, each with its peak on a small scale, and what you point at in words.
  await other('minecraft'); openPage('main');
  const dayTimes = Array.from({ length: 48 }, (_, i) => Date.now() / 1000 - 86000 + i * 1800), scale = (what) => $(what + 'Graph').querySelectorAll('b').map((one) => one.textContent), G = 2 ** 30;
  drawHistory(dayTimes.map((time) => [time, G, 0, 0]), 1800);
  hourly($('playersGraph'), dayTimes.map((time, i) => [time, i === 30 ? 5 : 1]), 20);
  graph($('memoryGraph'), dayTimes.map((time, i) => [time, (i === 9 ? 5.7 : 3) * G]), 1800, () => 8 * G, (n) => gb(n) + ' gb');
  graph($('paceGraph'), dayTimes.map((time, i) => [time, i === 20 ? .9 : .1]), 1800, () => 1, share, true);
  drawDay();
  assert.deepEqual([scale('players'), scale('memory'), scale('pace')], [['8', '5', '0'], ['8 gb', '5.7 gb', '0'], ['100%', '90%', '0']], 'a softer line still has the real peak');
  assert.equal($('activity').classList.contains('day'), false);
  showDay(true); assert.deepEqual([$('dayPast').getAttribute('aria-pressed'), $('dayNow').getAttribute('aria-pressed')], ['true', 'false']); assert.deepEqual([$('activity').classList.contains('day'), $('memoryCell').classList.contains('open'), $('paceCell').classList.contains('open')], [true, true, true]);
  showDay(false); assert.deepEqual([$('activity').classList.contains('day'), $('memoryCell').classList.contains('open')], [false, false]);
  const plot = $('memoryGraph').querySelector('.plot'), level = plot.querySelector('.level');
  assert.equal(level.hidden, true); plot.fire('keydown', { key: 'ArrowRight' }); assert.equal(level.hidden, false); assert.match($('memoryGraph').querySelector('small').textContent, /^3 gb at /);
  plot.onblur(); assert.equal(level.hidden, true); assert.match(plot.getAttribute('aria-label'), /^peak 5.7 gb at /);
  hourly($('playersGraph'), dayTimes.map((time) => [time, 0]), 20); assert.deepEqual([scale('players'), $('playersGraph').querySelector('small').textContent], [['4', '0'], 'nobody']);
  assert.deepEqual([roundUp(6.5, 5, 20), roundUp(26, 20, 20), roundUp(1.3, 1, 1), roundUp(185, 143, 250)], [8, 20, 1, 200], 'never more than there is room for');
  for (const [room, by] of [[423, 3], [282, 2], [94, 1], [117, 1]]) { const { wide, each, bar } = evenBars(room, by); assert.deepEqual([wide <= room, wide % by, wide], [true, 0, 23 * each + bar], '24 bars that fit exactly'); }
  // While it turns nothing is replaced, or it would jump.
  $('activity').classList.remove('turning'); drawNow('memory', 3 * G, 5 * G);
  const strip = $('memoryBar').querySelector('.strip'), bright = () => strip.querySelectorAll('rect').filter((one) => one.getAttribute('class') === 'one').length; $('activity').classList.add('turning'); drawNow('memory', 1 * G, 5 * G); assert.equal($('memoryBar').querySelector('.strip'), strip);
  $('activity').classList.remove('turning'); drawNow('memory', 1 * G, 5 * G); assert.equal($('memoryBar').querySelector('.strip'), strip, 'the same strip, so it can move');
  drawNow('memory', 4 * G, 5 * G, 'a', 'b'); assert.deepEqual([...$('memoryBar').children].map((one) => one.textContent), ['a', '', 'b']);
  marks.get(strip)(141, 1); assert.equal(bright(), 4); drawNow('memory', 2 * G, 5 * G); assert.equal(bright(), 2); assert.equal($('memoryBar').children.length, 1);
  drawNow('memory', 1 * G, 8 * G); assert.notEqual($('memoryBar').querySelector('.strip'), strip, 'another size is another strip');
  // Memory is a block for each gb, and more than 8 are for 2 gb each, or 4.
  const blocks = (used, limit) => { const row = marksOf('memory', used * G, limit * G); marks.get(row)(141, 1); const all = [...row.querySelectorAll('rect')], of = (name) => all.filter((one) => one.getAttribute('class') === name); return [of('free').length, of('one').length, Math.round(all.filter((one) => one.getAttribute('class') === 'free').reduce((most, one) => Math.max(most, Number(one.getAttribute('x')) + Number(one.getAttribute('width'))), 0))]; };
  assert.deepEqual([[2.9, 5], [0, 5], [5, 5], [6, 5], [4.6, 8], [9.1, 16], [18, 32], [.4, .5], [3, 4.5], [2.9, 5.04]].map((one) => blocks(...one)), [[5, 3, 141], [5, 0, 141], [5, 5, 141], [5, 5, 141], [8, 5, 141], [8, 5, 141], [8, 5, 141], [1, 1, 141], [5, 3, 141], [5, 3, 141]]);

  // Close to a limit: the end of the strip turns orange, and a line says what to do. Until then nothing changes.
  const hot = (...args) => { const row = marksOf(...args); marks.get(row)(141, 1); const of = (name) => row.querySelectorAll('rect').filter((one) => one.getAttribute('class') === name).length; return [of('one'), of('one near')]; };
  assert.deepEqual([hot('memory', 3.9 * G, 4 * G, false), hot('memory', 3.9 * G, 4 * G, true), hot('memory', 7.5 * G, 8 * G, true), hot('memory', .95 * G, G, true)], [[4, 0], [3, 1], [6, 2], [0, 1]]);
  assert.equal(hot('pace', .9, 1, false)[1], 0); assert.ok(hot('pace', .9, 1, true)[1] > 0); assert.ok(hot('pace', .3, 1, true)[1] > 0, 'also when only the game says that it is behind');
  const long = (what) => $(what + 'Bar').querySelector('.long')?.textContent || '', mem = (more) => drawMemoryBar({ used: 3.9 * G, limit: 4 * G, own: true, chosen: 4, most: 7, short: null, ...more });
  mem(); assert.deepEqual([long('memory'), $('memoryCell').classList.contains('near')], ['', false], 'nearly full for a moment is fine');
  const am = last.me; last.me = { role: 'moderator' }; mem({ short: 'close' }); assert.match(long('memory'), /ask the owner to give it more/); last.me = { role: 'owner' };
  mem({ short: 'close' }); assert.match(long('memory'), /^the game needs nearly all of it. give it more in the settings/); assert.equal($('memoryCell').classList.contains('near'), true);
  mem({ short: 'full', chosen: 7 }); assert.match(long('memory'), /^too little for this game.*no more to give/); last.me = am;
  mem({ own: false }); assert.equal($('memoryBar').querySelector('small').textContent, 'with what java takes');
  mem({ used: null, short: 'full' }); assert.deepEqual([long('memory'), $('memoryCell').classList.contains('near')], ['', false], 'off');
  const paced = (word, close, load) => drawPace({ id: last.id, status: 'online', pace: { word, close, load } });
  paced('busy', false, .8); assert.equal(long('pace'), ''); paced('busy', true, .9); assert.match(long('pace'), /^any busier and it may lag/); paced('slow', true, 1); assert.match(long('pace'), /can't keep up/); paced('smooth', false, .2);
  const filled = (free) => { drawDisk({ total: 100 * G, used: (100 - free) * G, free: free * G, worlds: 20 * G, backups: 30 * G }); return [$('diskBar').querySelectorAll('i.near').length > 0, long('disk')]; };
  assert.deepEqual([filled(11), filled(5)], [[false, ''], [true, 'delete old backups to make room.']]);

  // What's on its way says so, and what was there is out of sight until then.
  { const box = document.createElement('div'); box.append(document.createElement('b')); waits(box, 'getting it…'); waits(box, 'getting it…');
    assert.deepEqual([box.children.length, box.classList.contains('waits'), box.textContent, box.children[0].getAttribute('role')], [2, true, 'getting it…', 'status']);
    let again = 0; stuck(box, () => again++); assert.match(box.textContent, /didn't load.*try again/); box.querySelector('button').onclick(); assert.deepEqual([again, box.children.length, box.classList.contains('waits')], [1, 1, false]);
    waits(box, 'getting it…'); came(box); came(box); assert.deepEqual([box.children.length, box.classList.contains('waits')], [1, false]); }

  // A finger that scrolls, or stops a page that glides, presses nothing. A real tap always works, and the glass menus never take part.
  { const row = document.querySelector('#setList .folder'), menu = document.querySelector('#views button'), box = document.createElement('input'); box.type = 'checkbox'; box.className = 'switch-box'; $('setList').append(box);
    const hear = (on, type, target, more) => { const event = { type, target, cancelable: true, kept: true, ...more, preventDefault() { this.kept = false; }, stopImmediatePropagation() { this.kept = false; }, stopPropagation() {} }; for (const work of on.heard[(on === window || /^(input|change)$/.test(type) ? 'first ' : '') + type] || []) work(event); return event.kept; };
    const press = (target, move = 0) => { hear(document, 'touchstart', target, { touches: [{ clientX: 50, clientY: 50 }] }); hear(document, 'touchend', target, { touches: [], changedTouches: [{ clientX: 50, clientY: 50 + move }] }); return hear(window, 'click', target); };
    assert.deepEqual([press(row), press(row, 5), press(row, -12), press(row), press(menu, 30)], [true, true, false, true, true]);
    hear(document, 'scroll', document); assert.deepEqual([press(row), press(menu)], [false, true], 'it only stops the page'); await new Promise((done) => setTimeout(done, 100)); assert.equal(press(row), true);
    // an iphone's switch goes over by itself, without a click, and goes back before anything hears of it
    press(box, 12); box.checked = true; assert.deepEqual([hear(window, 'input', box), hear(window, 'change', box), box.checked], [false, false, false]);
    press(box); box.checked = true; assert.deepEqual([hear(window, 'input', box), hear(window, 'change', box), box.checked], [true, true, true]); box.remove();
    // a row that is drawn again under the finger: the page hears nothing any more, and the switch still does
    { let asked = 0; const lost = onOff('a mod', true, async () => { asked++; return true; }), at = (type, y, x = 50) => hear(lost, type, lost, { touches: [{ clientX: x, clientY: y }], changedTouches: [{ clientX: x, clientY: y }] });
      const flip = () => { lost.checked = !lost.checked; const passed = [hear(lost, 'input', lost), hear(lost, 'change', lost)].every(Boolean); if (passed) lost.onchange(); return [passed, lost.checked, asked]; };
      at('touchstart', 50); at('touchmove', 70); at('touchend', 90); assert.deepEqual(flip(), [false, true, 0], 'a swipe over it');
      at('touchstart', 50); at('touchmove', 90); at('touchend', 50); assert.deepEqual(flip(), [false, true, 0], 'and back again');
      at('touchstart', 50); at('touchcancel', 50); assert.deepEqual(flip(), [false, true, 0], 'taken away by the phone');
      hear(document, 'scroll', document); await new Promise((done) => setTimeout(done, 120)); at('touchstart', 50); at('touchend', 50); assert.deepEqual(flip(), [false, true, 0], 'the end of a glide');
      await new Promise((done) => setTimeout(done, 420)); at('touchstart', 50); at('touchend', 52); assert.deepEqual(flip(), [true, false, 1], 'a tap');
      at('touchstart', 50); at('touchmove', 52, 80); at('touchend', 52, 80); assert.deepEqual(flip(), [true, true, 2], 'a slide to the side'); }
    // on a phone, a swipe on a list right after the page moved is the list's: the page would take it otherwise. beside it, and later, the phone does it
    const list = $('log'), line = document.createElement('p'), was = list.scrollTop; list.append(line);
    const swiped = () => { list.scrollTop = 100; hear(document, 'touchstart', line, { timeStamp: 1, touches: [{ clientX: 50, clientY: 150 }] });
      let kept = true; for (const y of [145, 130, 110]) { const event = { type: 'touchmove', target: line, cancelable: true, timeStamp: 300, touches: [{ clientX: 50, clientY: y }], preventDefault() { kept = false; } }; for (const work of list.heard.touchmove || []) work(event); }
      const at = list.scrollTop; hear(document, 'touchend', line, { touches: [], changedTouches: [{ clientX: 50, clientY: 110 }] }); cancelAnimationFrame(glide); return [kept, at]; };
    clearTimeout(caught); swipe = null; letGo(); assert.deepEqual(swiped(), [true, 100]); hear(document, 'scroll', document); assert.deepEqual(swiped(), mouse.matches ? [true, 100] : [false, 140]);
    await new Promise((done) => setTimeout(done, 30)); assert.deepEqual([catching.length, swiped()], [0, [true, 100]], 'only the first one, because the phone scrolls smoother by itself');
    clearTimeout(caught); swipe = null; letGo(); assert.deepEqual([catching.length, swiped()], [0, [true, 100]]); line.remove(); list.scrollTop = was; }

  // A new server has no last day: nothing to press for two hours, then graphs that are full with what there is.
  const past = (minutes, load = () => .2, know = () => 3 * G) => Array.from({ length: minutes / 5 + 1 }, (_, i) => { const ago = minutes - i * 5, p = [Date.now() / 1000 - ago * 60, know(ago), know(ago) === null ? null : 1]; if (load(ago) !== undefined) p.push(load(ago)); return p; });
  const dayShown = () => [$('dayRow').classList.contains('soon') ? '' : $('dayPast').textContent, ...['players', 'memory', 'pace'].map((what) => !$(what + 'Graph').hidden)], noDay = ['', false, false, false], said = () => { showDay(true); return $('dayRow').classList.contains('says') && $('daySays').textContent; };
  drawHistory([], 300); assert.deepEqual([dayShown(), said()], [noDay, 'still collecting, 2 hours to go']);
  drawHistory(past(20), 300); assert.deepEqual(dayShown(), noDay, 'a dot in an empty box says nothing');
  assert.deepEqual([said(), dayOpen, $('activity').classList.contains('day')], ['still collecting, 2 hours to go', false, false], 'nothing moves');
  drawHistory(past(60), 300); assert.equal(said(), 'still collecting, an hour to go');
  drawHistory(past(90), 300); assert.equal(said(), 'still collecting, 40 minutes to go');
  last.status = 'offline'; assert.equal(said(), 'server has to be online for at least 2 hours'); last.status = 'online';
  drawHistory(past(120), 300); assert.deepEqual(dayShown(), ['2 hours', true, true, true]);
  assert.equal($('playersGraph').querySelectorAll('.some').length, 24, 'no holes between the points');
  assert.match($('memoryGraph').querySelector('.line').getAttribute('d'), /^M0.00 .*L100.00 /, 'the line is as wide as the graph');
  drawHistory(past(300), 300); assert.equal(dayShown()[0], '5 hours');
  drawHistory(past(1435, (ago) => (ago < 180 ? .2 : undefined)), 300); assert.deepEqual(dayShown(), ['24 hours', true, true, false], 'performance waits until it has the whole day');
  dayOpen = true; drawDay(); assert.deepEqual([$('memoryCell').classList.contains('open'), $('paceCell').classList.contains('open')], [true, false]);
  drawHistory(past(20), 300); assert.deepEqual([dayShown(), $('activity').classList.contains('day'), $('memoryCell').classList.contains('open')], [noDay, false, false]); dayOpen = false;
  drawHistory(past(1435, () => .2, (ago) => (ago < 240 ? 3 * G : null)), 300); assert.equal(dayShown()[0], '4 hours', 'the panel was there long before the game');
  drawHistory(past(1435, () => .2, (ago) => (ago < 1000 ? 3 * G : null)), 300); assert.equal(dayShown()[0], '24 hours', 'off for the night');

  // Coming back to the app is always about now, also when it only waited in the background.
  dayOpen = true; drawDay(); document.hidden = true; document.fire('visibilitychange'); assert.deepEqual([dayOpen, $('activity').classList.contains('day')], [false, false]); document.hidden = false;

  // Who's on is folded under how many, and stays how you left it.
  drawHere('minecraft', { names: ['MossyMo'], ids: {} }); $('whoMore').click(); assert.equal($('activity').classList.contains('who-open'), true); $('whoMore').click(); assert.equal($('activity').classList.contains('who-open'), false);

  // Memory in blocks of 1 gb: what someone set is what they count, and what doesn't fit is orange.
  const inside = (total, system, ...list) => ({ total: total * G, system: system * G, servers: list.map(([id, set, on]) => ({ id, name: id, set, on, most: (id === 'zomboid' ? set + 2 : set * 1.1 + .3) * G })) });
  const drawn = (room) => { const box = document.createElement('div'); drawBlocks(box, room); return [...box.children[1].children].map((row) => [...row.children[2].children].map((cell) => (cell.classList.contains('near') ? 'x' : cell.classList.contains('there') ? 'o' : '')).join('')); };
  const pair = inside(15.4, 1.9, ['zomboid', 6, true], ['minecraft', 8, true]), alone = inside(15.4, 1.9, ['minecraft', 8, true]);
  assert.deepEqual(drawn(roomOf(alone, 'minecraft', 8)), ['oooooooo', 'oooo', 'ooooo']); assert.deepEqual(roomSays(roomOf(alone, 'minecraft', 8)), []);
  assert.deepEqual(drawn(roomOf(pair, 'minecraft', 8)), ['ooooxxxx', 'oooooo', 'oooooo', ''], 'the one it is about first'); assert.equal(roomSays(roomOf(pair, 'minecraft', 8)).join(' '), 'only one can be on at a time. both together are 3.6 gb too much.');
  assert.deepEqual(roomSays(roomOf(pair, 'minecraft', 4)), []);
  assert.match(roomSays(roomOf(alone, 'minecraft', 14)).join(' '), /^2.2 gb more than this pc has. give it less/);
  assert.equal(roomOf(pair, 'zomboid', 0, (one) => one.id === 'zomboid').servers.length, 1, 'only the ones that stay on');
  assert.deepEqual([3.8, 7.7, 15.4, 31.2, 62.6, 125.5, 13].map((gb) => roomOf(inside(gb, 1), 'x', 0).size), [4, 8, 16, 32, 64, 128, 13]);
  assert.deepEqual([62.6, 125.5].map((gb) => drawn(roomOf(inside(gb, 1), 'x', 0)).join('').length <= 33), [true, true], 'a block is more on a big one');
  { const was = [space, last.id]; last.id = 'minecraft'; space = pair; assert.deepEqual([mostNow({ least: 1, most: 14 }), mostNow({ least: 1, most: 9 })], [12, 9], 'as if it is the only one on'); [space, last.id] = was; }
  assert.deepEqual([1, 2, 5, 9, 40].map((gb) => goodFor('minecraft', gb)[0] + goodFor('zomboid', gb)[0]), ['tt', 'gt', 'gg', 'gg', 'mm']);

  // One missed answer is normal, so nothing jumps. After two it says so, and it goes away by itself.
  $('offline').hidden = true;
  away = 2; await refresh(); assert.equal($('offline').hidden, true, 'one miss says nothing');
  await refresh(); assert.equal($('offline').hidden, false, 'two do');
  await refresh(); assert.equal($('offline').hidden, true);
  away = 1; await refresh(); assert.equal($('offline').hidden, true, 'and it starts counting again');

  // The game page is the owner's. A helper's page doesn't ask for it, also not when a job goes on.
  { const was = { ...state }; Object.assign(state, { id: 'minecraft', files: true, can: ['rules'], me: { id: 'h1', name: 'Bea', role: 'moderator' } }); whose = 'h1'; const from = asked.length;
    for (const step of ['backup', 'online']) { state.job = { time: 1, began: 1, ended: 2, error: null, step, steps: [] }; await refresh(); await settle(); }
    showView('mods'); await settle(); assert.deepEqual([view, asked.slice(from).filter(([end, request]) => end === 'files' && request.op === 'extras').length], ['main', 0]);
    for (const key in state) delete state[key]; Object.assign(state, was); whose = null; await refresh(); }
  // Signing out only says so when the panel did it. Someone else on the same page gets a new one.
  { const answer = window.fetch, me = state.me, reload = location.reload; let again = 0; location.reload = () => { again++; };
    window.fetch = async (where, more) => { if (String(where).endsWith('logout')) throw new Error('no connection'); return answer(where, more); };
    await $('logout').onclick(); assert.deepEqual([$('login').hidden, /still signed in/.test($('problem').textContent)], [true, true], 'no answer'); window.fetch = answer;
    await refresh(); assert.equal(again, 0); $('login').hidden = false; state.me = { id: 'h1', name: 'Bea', role: 'viewer' }; await refresh(); assert.deepEqual([again, $('login').hidden], [1, false], 'nothing of the other one is shown');
    state.me = me; startsOver = false; whose = null; $('login').hidden = true; location.reload = reload; }
  assert.deepEqual(broken, []);
  console.log('ok');
  process.exit(0);
})().catch((error) => { console.error(error, error.actual, error.expected); process.exit(1); });
