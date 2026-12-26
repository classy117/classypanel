'use strict';
// Opens the real page in a made-up browser, to see that it starts, and that the console's suggestions do what they should.
// It knows nothing about looks: no sizes, no styles. Run with: node tests/page.js   (test_panel.py does too, if node is there)
// With "iphone" or "android" after it, it's a phone, and the haptics are tried too.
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
    this.style = { setProperty() {}, removeProperty() {} };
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
  remove() { if (this.parentNode) { const all = this.parentNode.childNodes; all.splice(all.indexOf(this), 1); this.parentNode = null; } }
  replaceChildren(...nodes) { for (const n of [...this.childNodes]) n.remove(); this.data = ''; this.append(...nodes); }
  put(where, nodes) { const parent = this.parentNode, at = parent.childNodes.indexOf(this) + where; const held = parent.childNodes.splice(at); parent.append(...nodes); parent.childNodes.push(...held); }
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
  getBoundingClientRect() { return { left: 0, top: 0, right: 0, bottom: 0, width: 0, height: 0 }; }
  focus() { const old = document.activeElement; if (old === this || this.disabled) return; document.activeElement = this; if (old) old.fire('blur', { bubbles: false }); this.fire('focus', { bubbles: false }); }
  blur() { if (document.activeElement === this) { document.activeElement = document.body; this.fire('blur', { bubbles: false }); } }
  click() { if (!this.disabled) this.fire('click'); }
  setSelectionRange(a) { this.selectionStart = a; } scrollIntoView() {} scrollTo() {} setPointerCapture() {} showModal() { this.open = true; } close() { this.open = false; this.fire('close'); }
  requestSubmit() { this.fire('submit'); } getContext() { return this.pen ||= new Proxy({}, PEN); }
}
for (const [name, key] of Object.entries({ id: 'id', className: 'class', role: 'role', title: 'title', type: 'type', htmlFor: 'for', src: 'src', href: 'href' })) Object.defineProperty(Node.prototype, name, { get() { return this.attributes[key] || ''; }, set(v) { this.attributes[key] = String(v); } });
for (const name of ['hidden', 'disabled', 'checked', 'open', 'inert']) Object.defineProperty(Node.prototype, name, { get() { return name in this.attributes; }, set(v) { if (v) this.attributes[name] = ''; else delete this.attributes[name]; } });

const phone = process.argv[2], buzzes = [];
if (phone === 'iphone') Node.prototype.switch = false;
const window = globalThis, document = new Node('document');
Object.assign(window, { document, heard: {}, addEventListener: Target.prototype.addEventListener, fire: Target.prototype.fire, scrollTo() {}, scrollBy() {}, scrollY: 0, innerHeight: 800, innerWidth: 1200, Node, Option: function (label, value) { const n = new Node('option'); n.textContent = label; n.value = value; return n; }, Image: class {},
  MutationObserver: class { observe() {} }, ResizeObserver: class { observe() {} }, matchMedia: (what) => ({ matches: Boolean(phone) && what.includes('coarse'), addEventListener() {} }), File: class {}, location: { hostname: 'x', search: '', hash: '', pathname: '/', reload() {} }, history: { replaceState() {}, back() {}, pushState() {} } });
window.window = window;
let frames = 1;
window.requestAnimationFrame ||= (work) => setTimeout(() => work(1e6 + 50 * frames++), 5);  // time goes by faster here
window.cancelAnimationFrame ||= clearTimeout;
window.getComputedStyle ||= () => ({ paddingLeft: '10px', paddingRight: '24px', translate: 'none', scale: 'none' });
const store = () => { const all = {}; return { getItem: (k) => all[k] ?? null, setItem: (k, v) => { all[k] = String(v); }, removeItem: (k) => delete all[k] }; };
for (const [name, value] of Object.entries({ localStorage: store(), sessionStorage: store(), navigator: { userAgent: 'test', ...(phone === 'android' && { vibrate: (pattern) => buzzes.push(pattern) }) } })) Object.defineProperty(window, name, { value, configurable: true });
globalThis.Path2D = class {};
document.createElement = (tag) => new Node(tag);
document.createElementNS = (_, tag) => new Node(tag);
document.documentElement = new Node('html');
document.append(document.documentElement);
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
  locked: [], unapplied: [], empty_wait: 180, when_empty: null, pace: null, job: null, backups: { items: [], next: 0, running: false, problem: null, copy: null } };
const amount = (key, value, low, high) => ({ key, value, kind: 'number', low, high, usual: value, whole: Number.isInteger(high) && !String(value).includes('.'), about: '' });
const options = { presets: ['Apocalypse'], game: [amount('MaxPlayers', '8', 1, 254), { key: 'PVP', value: 'true', kind: 'switch', about: 'players can fight', later: false }, { key: 'Open', value: 'true', kind: 'switch', usual: 'true', about: '', later: false }],
  world: [{ key: 'Zombies', value: '4', kind: 'menu', choices: [['1', 'Insane'], ['4', 'Normal']], usual: '4', about: '' }, amount('ZombieConfig.PopulationMultiplier', '0.65', 0, 4), { key: 'SomeMod.Loud', value: 'true', kind: 'switch', about: 'very' }] };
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
  if (end === 'files' && request.op === 'write') Object.assign(properties, { text: request.text, mark: properties.mark + 'a' });
  if (end === 'files' && ['read', 'write'].includes(request.op)) return { ok: true, status: 200, json: async () => ({ ...properties }) };
  if (end === 'rule') rules[request.rule] = request.value;
  if (end === 'options' && request.op === 'things') return { ok: true, status: 200, json: async () => ({ items: [['Base.Axe', 'Firefighter Axe', 'Tool Weapon'], ['Base.Katana', 'Katana', 'Weapon'], ['Base.Pickaxe', 'Pickaxe', 'Tool']], vehicles: [['Base.CarNormal', 'Chevalier Nyala', '']] }) };
  if (end === 'options' && request.op === 'wanted') return { ok: true, status: 200, json: async () => ({ pictures: ['clothes/hat/red', 'clothes/hat/blue', 'Skin'], needed: ['Skin'] }) };
  const answer = { options, event: {}, outside: sky2, rules: { rules }, rule: {}, search: { lines: [{ time: 2, level: 'INFO', text: 'Bea met a Creeper', chat: { who: '', text: 'Bea met a Creeper' } }, { time: 1, level: 'WARN', text: 'a creeper', chat: { who: 'CaveDave', text: 'a creeper', kind: 'says' } }], more: false }, schedule: { restarts_at: { day: null, hour: 5 } },
    person: { played: 5400, first: 1, deaths: 2, travelled: 1500, character: true, dead: false, survived: 93, killed: 1204, visits: Array.from({ length: 10 }, (_, i) => [1e6 - i * 1e5, i ? 1e6 - i * 1e5 + 6e4 : null]) }, state, lock: {}, history: { points: [], every: 300 }, command: { reply: 'ok' }, updates: shop, files: shop ? shop : request && request.op === 'players' && crew ? { whitelist: true, colors: {}, players: crew, pictures: { faces: false, clothes: false }, join: { address: '192.0.2.7', port: '16261', password: false } } : request && request.op === 'players' ? { whitelist: false, colors: {}, own: { team: ['red'], objective: ['deaths'], function: ['graves:load'], 'pack on': ['"file/graves v1.zip"'], 'pack off': [], ip: [] }, players: [person('CaveDave', { seen: 5 }), person('BlockyBea', { op: true }), person('GrieferGreg', { banned: true })] } :
    { pending: [], undo: false, mark: 'm', test: null, setup: { version: '26.4', mode: 'modded', loader: '1' }, next: null, problems: [], mods: [], datapacks: [], trash: [], trash_all: { count: 0, size: 0 }, updates: null, upgrade: null, behind: null } }[end];
  return { ok: true, status: 200, json: async () => structuredClone(answer) };
};
let sky2 = { weather: 'rain', hour: 6.7, month: 7, fresh: true };  // what it's like in the world
let crew = null;  // zomboid's players
let shop = null;  // its add-ons
const broken = [];
process.on('unhandledRejection', (error) => broken.push(error));
const settle = () => new Promise((done) => setTimeout(done, 20));
const until = async (there) => { for (let i = 0; i < 500 && !there(); i++) await settle(); };  // for a busy computer

(async () => {
  for (const [, name] of text('index.html').matchAll(/<script src="\/([\w.]+)"/g)) vm.runInThisContext(text(name), { filename: name });
  await settle();
  const $ = document.getElementById, box = $('command'), shown = () => ($('hints').hidden ? null : $('hints').children.map((row) => row.children[0].textContent));
  assert.equal($('panel').hidden, false, 'the page opens');
  assert.match($('log').textContent, /hello/);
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
    const lock = document.querySelector('.lock'), was = lock.getAttribute('aria-pressed'), before = asked.length, [key] = lock.querySelector('.tap').children;
    key.parentNode.fire('click'); key.fire('click');
    assert.notEqual(lock.getAttribute('aria-pressed'), was); await settle();
    assert.equal(asked.slice(before).filter(([what]) => what === 'lock').length, 1, 'one press locks it once');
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
    const lock = document.querySelector('.lock');
    lock.setAttribute('aria-pressed', 'false'); lock.click(); assert.deepEqual(buzzes.pop(), [8, 45, 16]); await settle();
    lock.setAttribute('aria-pressed', 'true'); lock.click(); assert.deepEqual(buzzes.pop(), [16, 45, 8]); await settle();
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

  // The friends' door says what's going on, and its switch only moves once it's true.
  const door = { ready: true, host: null, link: null, unsafe: null, error: null, setup: '' };
  drawDoor({ ...door, state: 'open', host: 'a.ts.net:8443' }); assert.deepEqual([$('doorOn').checked, $('doorAllow').hidden, $('doorSetup').hidden], [true, true, true]);
  drawDoor({ ...door, state: 'shut', unsafe: '9.0.0' }); assert.equal($('doorOn').checked, false); assert.ok($('doorText').textContent.includes('9.0.0'));
  drawDoor({ ...door, state: 'closed', ready: false, setup: 'sudo x' }); assert.deepEqual([$('doorRest').hidden, $('doorSetup').hidden, $('doorCommand').textContent], [false, false, 'sudo x']);
  drawDoor({ ...door, state: 'closed' }); assert.equal($('doorRest').hidden, true);
  $('doorOn').checked = true; $('doorOn').onchange(); assert.equal($('doorOn').checked, false, 'it asks first'); closeAsk();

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
  for (const name of ['backups', 'helpers', 'alerts', 'pair', 'release']) {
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
  // The logs have the console's three buttons.
  drawLogs([{ time: 1, text: 'the server crashed', bad: true }, { time: 2, text: 'the server started' }, { time: 3, text: 'backup made' }]);
  const listed = () => $('logs').querySelectorAll('.entry').length;
  $('logsBad').click(); assert.deepEqual([listed(), $('logsOnly').hidden], [1, false]);
  $('logsSearch').click(); assert.deepEqual([listed(), $('logsOnly').hidden, $('logsForm').hidden], [3, true, false], 'one at a time');
  $('logsText').value = 'SERVER'; $('logsText').oninput(); assert.deepEqual([listed(), $('logsNote').textContent, $('logs').querySelectorAll('mark').length], [2, '2 lines found.', 2]);
  drawLogs([{ time: 1, text: 'the server crashed', bad: true }, { time: 3, text: 'backup made' }]); assert.equal(listed(), 1, 'what comes in is searched too');
  $('logsDone').click(); assert.deepEqual([listed(), $('logsForm').hidden, $('logsNote').hidden], [2, true, true]);
  $('logsBigger').click(); assert.deepEqual([$('logsBox').classList.contains('big'), $('console').classList.contains('big')], [true, false]); $('logsBigger').click(); assert.equal($('logsBox').classList.contains('big'), false); openPage('config');
  // Someone's own page, and back.
  drawPeople({ whitelist: false, players: [person('CaveDave', { id: 'a'.repeat(32) })] });
  openPage('players'); await settle(); drawPeople({ whitelist: false, players: [person('CaveDave', { id: 'a'.repeat(32) })] });
  $('people').querySelector('button.name').click(); await settle();
  assert.deepEqual([$('person').hidden, $('playersHome').hidden, $('personName').textContent, $('personPlayed').textContent, $('personFar').textContent], [false, true, 'CaveDave', '1 h 30 min', '1.5 km']);
  assert.deepEqual([$('visits').children.length, $('visitsRest').children.length, $('visitsMore').textContent, $('visitsBox').hidden], [8, 2, 'show 2 more', false]);
  drawVisits(undefined); assert.equal($('visitsBox').hidden, true, 'a viewer gets no visits');
  // Five pats for something back: love first, then every other mood once before one comes again, and never the same twice in a row.
  const had = []; for (let i = 1; i <= 60; i++) { $('personFace').onclick(); if (i % 5 === 0) had.push(mood); }
  assert.equal(had[0], 'love'); assert.equal(new Set(had.slice(1, 6)).size, 5); assert.ok(!had.slice(1, 6).includes('love')); assert.ok(had.every((m, i) => m !== had[i - 1]));
  await new Promise((done) => setTimeout(done, 1100)); assert.equal($('personFace').querySelectorAll('.bit').length, 0, 'nothing is left behind');
  $('personBack').click(); $('people').querySelector('.item.opens').querySelector('button').click(); await settle(); assert.equal($('personName').textContent, 'CaveDave', 'the face opens the page too');
  $('personBack').click(); assert.deepEqual([$('person').hidden, $('playersHome').hidden], [true, false]);
  openPage('main'); drawHere('minecraft', { names: ['MossyMo'], ids: {} }); $('names').children[0].click(); await settle(); assert.match($('menu').textContent, /opwhitelistkickban/); closeMenu();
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
  // Mods are in view, and a long list shows ten of them. What's off is said, not warned about.
  const jar = (n) => ({ file: 'mod' + n + '.jar', on: n > 1, info: {} }), extras = { pending: [], undo: false, mark: 'm', test: null, setup: { version: '26.4', mode: 'modded', loader: '1' }, next: null, problems: [], datapacks: [], trash: [], trash_all: { count: 0, size: 0 }, updates: null, upgrade: null, behind: null };
  const list = (n) => { drawExtras({ ...extras, mods: Array.from({ length: n }, (_, i) => jar(i)) }); return [$('mods').children.length, $('modsRest').children.length, $('modsMore').hidden]; };
  assert.deepEqual(list(12), [12, 0, true]); assert.deepEqual(list(30), [10, 20, false]); assert.equal($('modsMore').textContent, 'show 20 more mods');
  $('modsMore').click(); assert.deepEqual([$('modsMore').textContent, $('modsRest').hidden], ['show fewer', false]); $('modsMore').click(); assert.equal($('modsRest').hidden, true);
  assert.equal($('someOffMore').textContent, '2 mods are off');
  $('helpersMore').click(); openPage('config'); assert.deepEqual([view, open()], ['config', []]);
  $('helpersMore').click(); openPage('main'); openPage('config'); assert.deepEqual(open(), [], 'another page and back starts at the list');
  assert.equal($('doorBox').closest('.inside').id, 'helpersRest', 'the switch for the links is where the people are');
  $('helperRole').value = 'viewer'; $('helperRole').onchange(); assert.match($('roleNote').textContent, /^viewers/);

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
  assert.equal(eyes.length, document.querySelectorAll('.secret').length); assert.equal(eyes.length, 6);
  look.click(); assert.deepEqual([$('password').type, look.getAttribute('aria-pressed')], ['text', 'true']);
  look.click(); assert.equal($('password').type, 'password');
  look.click(); $('loginForm').fire('submit'); assert.deepEqual([$('password').type, look.getAttribute('aria-pressed')], ['password', 'false']); await settle();

  // Faces come and go one by one, and the others stay as they are.
  const on = (...names) => { drawHere('minecraft', { names, ids: {} }); return $('names').children.map((one) => one.dataset.name); };
  on('A', 'B'); const [one] = $('names').children;
  assert.deepEqual(on('A', 'C'), ['A', 'C']); assert.equal($('names').children[0], one); assert.deepEqual(on(), []);
  ticked($('inviteCopy')); assert.equal($('inviteCopy').textContent, 'copy', 'a tick changes no words');

  // Zomboid's settings: every one has a name, in a section, and no name is in there twice.
  for (const which of ['game', 'world']) {
    const keys = ZOMBOID[which].trim().split('\n').filter((line) => !/^(==|--)/.test(line)).map((line) => { assert.equal(line.split(' | ').length, 3, line); return line.split(' | ')[0]; });
    assert.equal(new Set(keys).size, keys.length); assert.ok(keys.length > 100);
  }
  Object.assign(state, { id: 'zomboid', name: 'knoxtown', files: false, chat: undefined, can: ['options', 'schedule'], unapplied: ['world:Zombies', 'world:ZombieConfig.PopulationMultiplier'] }); delete state.chat;
  openPage('main'); await refresh(); openPage('config'); await settle();
  assert.deepEqual(document.querySelectorAll('#views button').filter((b) => !b.hidden).map((b) => b.dataset.view), ['main', 'config']);
  assert.match($('waitsText').textContent, /: how many zombies changed/, 'the number that goes with a menu isn\'t mentioned');
  const row = (name, box = 'setBody') => $(box).querySelectorAll('.setting').find((one) => one.children[0].children[0].textContent === name), field = (name, tag, box) => row(name, box).querySelectorAll(tag)[0];
  const put = (name, tag, value, box) => { field(name, tag, box).value = value; field(name, tag, box).fire('input'); }, lines = () => $('setList').querySelectorAll('small.wait').map((one) => one.textContent);
  assert.equal($('setFind').placeholder, 'search all 6 settings'); assert.deepEqual([$('glanceTitle').textContent, $('glance').disabled], ['nothing changed yet', true]);
  openPart('others'); await settle(); assert.equal(row('loud').closest('.box').parentNode.children[0].textContent, 'from some mod', 'what a mod adds gets a part of its own');
  openPart('creatures'); await settle(); assert.equal(field('how many zombies', 'select').value, '4');
  put('how many zombies', 'select', '1'); assert.equal(book.edits.get('world:ZombieConfig.PopulationMultiplier'), '2.5', 'the menu fills in its number');
  assert.ok(dirty()); assert.match($('editNote').textContent, /2 changes/); assert.match($('editWhen').textContent, /after a restart/); assert.deepEqual(lines(), ['2 changes not saved yet']);
  // The same change is everywhere: in the basics, in the search, in the window and in the text.
  openPart('basics'); await settle(); assert.equal(field('how many zombies', 'select').value, '1');
  put('player limit', 'input', '300'); assert.deepEqual([$('editSave').disabled, field('player limit', 'input').getAttribute('aria-invalid')], [true, 'true'], 'too many');
  put('player limit', 'input', '8'); assert.deepEqual([$('editSave').disabled, book.edits.size], [false, 2], 'back to what it was');
  $('setFind').value = 'zombies many'; $('setFind').oninput(); assert.deepEqual([$('setFound').textContent.endsWith(' settings') || $('setFound').textContent === '1 setting', field('how many zombies', 'select', 'setHits').value], [true, '1']);
  $('setFind').value = 'nonsense'; $('setFind').oninput(); assert.match($('setFound').textContent, /nothing by that name/); $('setFind').value = ''; $('setFind').oninput(); assert.equal($('setHits').children.length, 0);
  $('glance').click(); assert.deepEqual([$('glanceRest').hidden, $('glance').getAttribute('aria-expanded')], [false, 'true']); assert.equal(field('how many zombies', 'select', 'changedRows').value, '1');
  row('how many zombies', 'changedRows').querySelector('.put').onclick({ preventDefault() {} }); assert.equal(book.edits.size, 0, 'put back'); put('how many zombies', 'select', '1', 'changedRows');
  put('player limit', 'input', '9'); assert.equal(field('player limit', 'input', 'changedRows').value, '9', 'what changes while it\'s open is added'); put('player limit', 'input', '8', 'changedRows'); assert.equal(field('player limit', 'input').value, '8');
  $('glance').click(); assert.deepEqual([$('glanceRest').hidden, $('changedRows').children.length, book.edits.size], [true, 0, 2]);
  // All of them at once: the menu and the number it filled in. Who can join doesn't count as changed. What's locked stays.
  { const kept = new Map(book.edits), changed = changedOnes(); setItem('game:Open', 'false'); assert.deepEqual(changedOnes(), changed); $('glance').click(); assert.deepEqual([$('revertRow').hidden, $('revertAll').disabled, $('revertKeeps').textContent], [false, false, '']);
    last.locked = ['Zombies']; drawState(); assert.equal($('revertKeeps').textContent, 'the locked one stays.'); last.locked = [];
    $('revertAll').onclick(); assert.deepEqual([changedOnes(), nowOf('game:Open'), $('revertAll').disabled, $('revertRow').hidden, $('glanceTitle').textContent], [[], 'false', true, false, 'nothing changed yet']);
    $('glance').click(); book.edits = kept; drawState(); }
  openPart('text'); await settle(); assert.match($('editText').value, /PVP=true/); $('textFiles').children[1].onclick(); await settle();
  assert.match($('editText').value, /Zombies = 1,[^]*PopulationMultiplier = 2\.5,/);
  const typed = (from, to) => { $('editText').value = $('editText').value.replace(from, to); $('editText').oninput(); return $('editProblem').textContent; }, whole = $('editText').value;
  assert.match(typed('Zombies = 1,', 'Zombies = 9,'), /line 3, Zombies: use one of/); assert.equal($('editSave').disabled, true);
  $('editText').value = whole; assert.match(typed('Zombies = 1,', 'Zombies = 1'), /line 3 needs a comma/); $('editText').value = whole; assert.match(typed('    VERSION = 6,\n', ''), /VERSION is missing/);
  $('editText').value = whole; assert.equal(typed('Loud = true', 'Loud = false'), ''); assert.equal(book.edits.get('world:SomeMod.Loud'), 'false', 'and what you type is a change like the others');
  asked.length = 0; $('editSave').click(); await new Promise((done) => setTimeout(done, 2600));
  assert.deepEqual(asked.filter(([end, r]) => end === 'options' && r.op === 'save').map(([, r]) => r.set), [{ Zombies: '1', 'ZombieConfig.PopulationMultiplier': '2.5', 'SomeMod.Loud': 'false' }]);
  assert.deepEqual([dirty(), $('saveBar').hidden], [false, true]); leavePart();
  // Zomboid's players: other names, other words, and reactions of their own.
  Object.assign(state, { can: ['options', 'schedule', 'chat', 'players'], chat: [{ time: 1, level: 'INFO', text: '', chat: { who: '', text: 'Big Al-2 left the game', about: 'Big Al-2' } }] });
  // The same name in both games is two faces, and the app opens on the server it was on.
  Object.assign(state, { id: 'minecraft', files: true, players: { online: 1, max: 20, names: ['Boss'], ids: { Boss: 'c'.repeat(32) } } }); await refresh(); assert.deepEqual([ids.Boss, localStorage.getItem('server')], ['c'.repeat(32), 'minecraft']);
  Object.assign(state, { id: 'zomboid', files: false, players: { online: 0, max: 8, names: [], ids: {} } }); await refresh(); assert.deepEqual([ids.Boss, localStorage.getItem('server')], [undefined, 'zomboid']);
  crew = [person('Big Al-2', { id: 'a'.repeat(32), listed: true, role: 'user', played: true }), person('Boss', { id: 'b'.repeat(32), op: true, role: 'gm' })];
  await refresh(); openPage('players'); await settle();
  assert.match($('people').textContent, /Boss.*game master/); assert.deepEqual([$('allowNote').hidden, $('lookBox').hidden], [false, false]);
  assert.match($('joinBox').textContent, /192\.0\.2\.7.*16261.*leave the server password empty/);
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
  // Its game page looks and works like Minecraft's: a mode, updates to download first, a trash. Its two locks are its own.
  const lamp = { id: '1000001', name: 'Better Lamps', size: 2e6, picture: false, on: true, made: 1, unread: false, maps: [], update: true, gone: false, wait: null, mods: [{ id: 'Lamps', name: 'Better Lamps', version: '1.2', old: false, java: false, least: '', on: true }] };
  shop = { game: { version: '42.23.0', build: '1' }, mode: 'modded', next_mode: 'modded', modes: ['modded', 'maps', 'plain'], trash: [{ id: '1000003', name: 'Tools', size: 1e6, time: 1 }], items: [lamp, { ...lamp, id: '1000002', name: 'Oak Town', on: false, update: false, mods: [] }],
    worlds: [{ id: '', name: 'Knox', now: true, size: 3e6, played: 1, without: [] }, { id: '17', name: 'Second Town', now: false, size: 2e6, played: 1, without: ['Lamps'] }], pending: [], next: null, undo: false, problems: [], maps: [{ id: 'Oak', name: 'Oak', mod: 'Oak Town', item: '1000002', over: ['Elm'], cells: 1 }, { id: 'Elm', name: 'Elm', mod: 'Elm', item: null, over: [], cells: 1 }], upgrade: null, updates: { time: 1 } };
  Object.assign(state, { can: ['options', 'schedule', 'chat', 'players', 'workshop'], locked: ['Zombies'] }); await refresh(); openPage('mods'); await settle();
  assert.deepEqual([$('workshopBox').hidden, $('mapsBox').hidden, $('datapacksBox').hidden, $('modsBox').hidden, $('trashBox').hidden, $('pending').hidden], [false, false, true, true, false, true]);
  assert.match($('workshop').textContent, /Better Lamps 1\.2for build 42.*update available.*update.*Oak Town.*off/); assert.match($('maps').textContent, /shares a part of the map with Elm.*Knox Country/);
  assert.deepEqual([$('versionText').textContent, $('versionMode').textContent, $('someOffMore').textContent, $('checkUpdates').textContent, $('trashMore').textContent], ['zomboid 42.23.0', 'Modded', '1 mod is off', 'download update', '1 mod, 1 mb']);
  assert.deepEqual([$('worldsTitle').textContent, $('worldNew').textContent, $('worldMake').textContent, $('worldForm').hidden], ['saves', 'new save', 'make save', true]);
  assert.match($('worlds').textContent, /Knox.*in use now.*Second Town.*mods that are off now: Lamps/);
  $('worldNew').click(); assert.equal($('worldForm').hidden, false); $('worldName').value = ' Third '; $('worldSeed').value = 'abc'; asked.length = 0; $('worldForm').requestSubmit(); await settle();
  assert.deepEqual(asked.find(([end]) => end === 'files')[1], { op: 'change', do: 'world-new', name: 'Third', seed: 'abc' }); await new Promise((done) => setTimeout(done, 900)); assert.equal($('worldForm').hidden, true);
  assert.deepEqual([big(3.4e6), big(3.6e9), big(12e9)], ['3.4 mb', '3.4 gb', '11 gb']);  // a small backup isn't "0 gb"
  asked.length = 0; $('checkUpdates').onclick(); await settle(); assert.deepEqual(asked.find(([end]) => end === 'updates')[1], { op: 'get', ids: ['1000001'] });
  $('maps').querySelectorAll('button').find((b) => b.textContent === '\u2193' && !b.disabled).onclick(); await settle(); assert.deepEqual(asked.filter(([end]) => end === 'files').at(-1)[1], { op: 'change', do: 'maps', order: ['Elm', 'Oak'] });
  shop = { ...shop, next_mode: 'plain', pending: [{ do: 'update', id: '1000001', name: 'Better Lamps' }], items: [{ ...lamp, update: false, wait: 'update' }] }; await loadExtras();
  assert.deepEqual([$('pending').hidden, $('pendingRestart').textContent, $('versionNext').textContent, $('mode').value], [false, 'apply update and restart', 'after the restart: Vanilla', 'plain']);
  assert.match($('workshop').textContent, /will be replaced by the new version/);
  shop = null; openPage('config'); await settle();
  openPart('basics'); await settle(); assert.deepEqual([field('how many zombies', 'select').disabled, field('player limit', 'input').disabled], [true, false]); leavePart();
  state.locked = []; vm.runInThisContext("extras = null");
  Object.assign(state, { id: 'minecraft', name: 'oakcraft', files: true, chat: [], can: ['rules'], unapplied: [] }); closeSettings(); openPage('main'); await refresh();
  // Minecraft's settings are the same page, with server.properties and the game rules in it.
  openPage('config'); await settle(); openPart('basics'); await settle(); await settle();
  for (const [, , , ...groups] of MINECRAFT) for (const [, ...list] of groups) for (const one of list) assert.ok(one === '--' || one.length === 5, String(one));
  const keys = MINECRAFT.flatMap(([, , , ...groups]) => groups.flatMap(([, ...list]) => list.filter((one) => one !== '--').map(([key]) => key))); assert.equal(new Set(keys).size, keys.length);
  for (const key of MINECRAFT_BASICS) assert.ok(keys.includes(key), key);
  assert.equal(row('raids'), undefined, 'a rule this version doesn\'t have isn\'t there');
  asked.length = 0; put('player limit', 'input', '30'); field('keep inventory', 'input').checked = true; field('keep inventory', 'input').fire('input');
  assert.match($('editWhen').textContent, /some right away, the rest after a restart/);
  openPart('text'); await settle(); assert.match($('editText').value, /max-players=30/); $('editText').value += 'pvp-mod=1\n'; $('editText').oninput();
  $('editSave').click(); await new Promise((done) => setTimeout(done, 2600));
  assert.equal(properties.text, 'motd=hi\nmax-players=30\nwhite-list=true\nlevel-name=world\nmymod.speed=3\npvp-mod=1\n', 'only those lines');
  assert.deepEqual([asked.filter(([end]) => end === 'rule').map(([, r]) => r), dirty()], [[{ rule: 'keep_inventory', value: true }], false]);
  leavePart(); seek('distance'); assert.match($('setFound').textContent, /^\d settings$/); seek('level-name'); assert.equal($('setFound').textContent, 'level-name is under "edit as text".');
  seek('mymod'); assert.equal($('setFound').textContent, '1 setting'); openPage('main'); openPage('config'); assert.equal($('setFind').value, '', 'leaving starts over');
  openPage('main'); await refresh();
  assert.equal(document.querySelectorAll('#views button').filter((b) => b.hidden).length, 0);

  // Another server opens on the page you're on, also on the same section. Until it's there, nothing of the old one can be pressed.
  const other = async (id) => { switchTo(id); const held = $('playersPage').inert && $('server').classList.contains('coming'); Object.assign(state, id === 'zomboid' ? { id, files: false, can: ['options', 'schedule', 'chat', 'players', 'workshop'] } : { id, files: true, can: ['rules', 'schedule'] }); await settle(); await settle(); assert.deepEqual([held, $('playersPage').inert, $('server').classList.contains('coming')], [true, false, false]); };
  showWorldForm(true); $('worldName').value = 'left over'; await other('zomboid'); assert.deepEqual([$('worldForm').hidden, $('worldName').value], [true, ''], 'a form belongs to one server'); await other('minecraft');
  openPage('players'); await settle(); await other('zomboid'); assert.deepEqual([view, $('playersPage').hidden, $('mainPage').hidden], ['players', false, true]);
  openPage('config'); await settle(); openPart('loot'); await settle(); await other('minecraft'); assert.deepEqual([view, part, book.of], ['config', 'loot', 'minecraft']);
  openPart('performance'); await settle(); await other('zomboid'); assert.deepEqual([view, part], ['config', ''], 'zomboid has no such section'); openPage('main'); await other('minecraft'); assert.equal(view, 'main');

  // The events window: only for the owner, and only while the game that has them is on.
  const does = (id) => $('eventsList').querySelector('[data-event="' + id + '"]'), did = () => asked.filter(([end]) => end === 'event').at(-1)?.[1], step = async (button) => { button.click(); await new Promise((done) => setTimeout(done, 700)); };
  assert.equal($('eventsOpen').hidden, true, 'not without its console');
  await other('zomboid'); Object.assign(state, { can: [...state.can, 'events'], players: { online: 0, max: 20, names: [], ids: {} } }); await refresh();
  const glide = (seconds) => { for (let i = 0; i < seconds * 20; i++) tick(sundial.last + .05); };
  // The strip on the overview: the same view, only a glance, and the way in
  await settle(); assert.deepEqual([$('eventsOpen').hidden, $('eventsOpen').disabled, $('overNow').textContent], [false, false, 'raining, 6:40 am']);
  Object.assign(sky2, { ago: 300, day: 3600 }); await askOutside(); assert.equal($('overNow').textContent, 'raining, 6:40 am', 'the time stands still while nobody plays');
  state.players = { online: 1, max: 20, names: ['BlockyBea'], ids: {} }; await refresh(); await askOutside(); assert.equal($('overNow').textContent, 'raining, 6:40 am', 'the sun doesn\'t jump'); glide(3); assert.equal($('overNow').textContent, 'raining, 8:40 am');
  state.players = { online: 0, max: 20, names: [], ids: {} }; await refresh(); Object.assign(sky2, { ago: 0 }); await askOutside(); glide(8);
  $('eventsOpen').click();
  assert.deepEqual([$('events').open, does('rain').disabled, does('horde').disabled], [true, false, true], 'the weather needs nobody');
  // The window shows what the game says
  await settle(); assert.deepEqual([sky, Number(hour.toFixed(3)), $('eventsNow').textContent], ['rain', 6.7, 'raining, 6:40 am']);
  sky2 = { weather: null, hour: 23.99, month: 7, fresh: true }; await askOutside(); glide(8); assert.deepEqual([sky, $('eventsNow').textContent], ['', '11:55 pm'], 'it leaves out what it doesn\'t know');
  sky2 = { weather: 'clear', hour: null, month: null, fresh: true }; await askOutside(); assert.equal($('eventsNow').textContent, 'clear sky');
  does('rain').click(); assert.equal($('eventGo').hidden, true); await step($('eventLevels').children[2]);
  assert.deepEqual([did(), $('eventsSaid').textContent, $('eventStep').hidden], [{ do: 'rain', amount: 100 }, 'it\'s raining over knox country.', true]);
  sky2 = { weather: 'clear', hour: 12, month: 7, fresh: false }; await askOutside(); assert.equal(sky, 'rain', 'what you did counts until the game had time for it');
  sky2.fresh = true; await askOutside(); assert.deepEqual([sky, hour], ['clear', 12]);
  // Between two answers its own clock runs along, at the game's speed. The sun never jumps, and never goes back while time goes by
  { const near = (a, b, far = .02) => assert.ok(Math.abs(apart(a, b)) < far, a + ' ' + b), says = async (more) => { Object.assign(sky2, more); await askOutside(); };
    await says({ hour: 12, day: 1200, moves: true, ago: 0 }); glide(20); near(hour, 12.4);
    await says({ hour: 12.2 }); near(hour, 12.4); for (let i = 0; i < 30; i++) { const was = hour; glide(1); assert.ok(hour >= was); } near(hour, 12.8);  // the game was slower: it waits
    await says({ hour: 13.1, ago: 5 }); near(hour, 12.8); glide(15); near(hour, 13.5);  // and the other way, for an answer that was five seconds old
    await says({ hour: 13.5, ago: 0, moves: false }); glide(20); near(hour, 13.5); const stood = hour; glide(20); near(hour, stood);  // the game is paused
    await says({ hour: 6, moves: true }); const seen = []; for (let i = 0; i < 6; i++) { glide(1); seen.push(hour); } near(hour, 6.12); assert.ok(new Set(seen.map(Math.floor)).size > 3, 'everyone slept: it goes there by way of the night');
    tick(sundial.last + 100); near(hour, 8.12);  // nobody was looking for a while
    await says({ hour: 12, day: null, moves: null }); glide(8); near(hour, 12); }
  // Every place is drawn in every kind of weather, at every hour, on a phone and on a big screen
  const ink = () => document.createElement('canvas').getContext('2d'), PLACES = ['zomboid', 'minecraft', 'zomboid off', 'minecraft off'];
  for (const place of PLACES) for (const wide of [340, 900]) { const walk = Journey.journey(place, wide, 1), pen = ink(); let t = 1; for (sky of ['', 'clear', 'rain', 'storm', 'snow']) for (hour of [null, 0, 5.5, 12, 18.5]) { for (let i = 0; i < 3; i++) walk.paint(pen, t += .1, outdoors()); walk.paint(pen, t += .1, outdoors(), true); } }
  // Every kind of country has its own villages and at least six views behind it, and each of them can be drawn
  { const land = Journey.LANDS.minecraft, { areas, vistas } = land; for (const [clime, all] of Object.entries(vistas)) { assert.ok(all.length > 5 && new Set(all.map((one) => one.id)).size === all.length, clime); const own = Object.values(areas).filter(([one]) => (one.clime || 'plain') === clime), town = own.flat().filter((one) => one.village); assert.ok(town.length > 9 && own.length > 1, clime + ' has a village'); land.areas = { a: town, b: town };
      for (const one of all) { land.vistas = { ...vistas, [clime]: [one] }; const walk = Journey.journey('minecraft', 700, 1), pen = ink(); for (hour of [12, 23]) for (let t = 1; t < 1.3; t += .1) walk.paint(pen, t + hour, outdoors()); } } Object.assign(land, { areas, vistas }); hour = null; }
  // A story that brings its own land along, like the portal, finds it there in every kind of country, also when someone asks for two at once
  for (const place of ['minecraft', 'zomboid']) { const land = Journey.LANDS[place], { areas } = land, homes = Object.keys(areas).filter((area) => !area.startsWith('_')); for (const home of homes) { land.areas = Object.fromEntries(Object.entries(areas).filter(([area]) => area === home || area.startsWith('_')));
      for (const one of Journey.TALES[place].filter((tale) => tale.area && tale.area !== '_quiet')) for (const first of ['', 'nether', 'highway']) { const walk = Journey.journey(place, 330, 1), pen = ink(); walk.paint(pen, 1, outdoors()); if (first && Journey.TALES[place].some((tale) => tale.id === first)) walk.start(first); walk.start(one.id); walk.paint(pen, 1.1, outdoors()); const { at } = walk.plays.at(-1), own = walk.ahead(at, at + 1)[0], [was] = areas[one.area]; assert.ok(own.one.draw === was.draw, one.id + ' has its own land in ' + home); assert.equal(at - own.x, one.at || 0, one.id); assert.equal(own.one.clime, was.clime || areas[home][0].clime, home); } } land.areas = areas; }
  // The stories in it only come when they fit
  sky = 'snow'; hour = 23; assert.ok(possible('minecraft').some((one) => one.id === 'golem')); assert.ok(!possible('minecraft').some((one) => one.when === 'day' || one.id === 'home'));
  sky = ''; hour = null; for (const place of PLACES) assert.ok(possible(place).length > 2, 'also when the game says nothing');
  // Some come at sunrise, at sunset or on a special date
  {
  const fits = (game) => possible(game).map((one) => one.id), RealDate = Date, dated = (month, day) => { global.Date = class extends RealDate { constructor(...all) { super(...(all.length ? all : [2026, month - 1, day, 12])); } }; };
  assert.deepEqual([[12, 17], [12, 24], [12, 31], [1, 1], [1, 2], [10, 31]].map(([month, day]) => season(new RealDate(2026, month - 1, day))), ['', 'christmas', 'newyear', 'newyear', '', 'halloween']);
  dated(6, 1); sky = 'clear'; month = 6; hour = 5.6; assert.ok(fits('minecraft').includes('sunrise') && !fits('minecraft').includes('bell')); hour = 20.4; assert.ok(!fits('minecraft').includes('sunrise') && fits('minecraft').includes('bell'));
  assert.ok(!possible('zomboid').some((one) => one.days)); dated(12, 24); assert.ok(fits('zomboid').includes('sleigh') && fits('minecraft').includes('delivery') && !fits('minecraft').includes('lanterns')); global.Date = RealDate; sky = ''; hour = month = null;
  }
  // A view that opens later still knows what played last, so it isn't the same one again
  { const env = outdoors(), one = (seconds) => { const walk = Journey.journey('minecraft', 500, 1, { memory: lately('minecraft') }), pen = ink(); let now = 1; walk.paint(pen, now, env); assert.equal(walk.on, null, 'not right away'); while (!walk.on && now < seconds) walk.paint(pen, now += .1, env); assert.ok(walk.on); };
    localStorage.removeItem('scenes'); played = null; for (let i = 0; i < 20; i++) { const was = lately('minecraft').at(-1); one(40); assert.notEqual(lately('minecraft').at(-1), was); keepLately(); played = null; } assert.equal(lately('minecraft').length, 6); }
  // Five quick presses find something, four don't
  { const there = () => document.body.children.filter((one) => one.className === 'parade').length; for (let i = 0; i < 4; i++) $('version').click(); assert.equal(there(), 0); $('version').click(); assert.equal(there(), 1); }
  // Our friend waves when you tap them, the one who goes along gets a heart, and the sky has something too
  { const walk = Journey.journey('zomboid', 500, 1), pen = ink(); sky = 'clear'; hour = 23; walk.paint(pen, 1, outdoors(), true); const { x } = walk.face(); assert.equal(touch(walk, x, 70), null, 'a wave'); for (const spot of [[x + 27, 90], [400, 20]]) { const draw = touch(walk, ...spot); for (let t = 0; t < 4; t += .2) draw(pen, t); } assert.equal(touch(walk, 400, 80), null); hour = 12; touch(walk, 400, 20)(pen, 1); sky = 'rain'; assert.equal(touch(walk, 400, 20), null, 'not behind clouds'); sky = ''; hour = null; }
  // Every story plays from start to end, on a phone and on a big screen, also when the window changes its size halfway. After a trip our friend is home again, and a story in another room stays there.
  if (!phone) for (const place of PLACES) { const all = Journey.TALES[place]; assert.equal(new Set(all.map((one) => one.id)).size, all.length);
    for (const one of all.filter(({ hidden, id }) => !hidden && (!process.env.ONLY || process.env.ONLY === id))) for (const wide of [330, 1000]) {
      const walk = Journey.journey(place, wide, 1), pen = ink(), env = { hour: 21, sky: one.sky?.[0] || '', light: { night: 1, low: 0 }, days: [] }; let now = 1, seen = false;
      walk.paint(pen, now, env); assert.ok(walk.start(one.id)); const until = one.time + 160, was = Journey.LANDS[place].rooms ? Journey.LANDS[one.in || place] : walk.land;
      while (now < until && !(seen && !walk.on && !walk.away)) { walk.paint(pen, now += .1, env); seen ||= walk.on?.from != null; if (Math.abs(now - one.time / 2) < .05) walk.fit(wide + 40, 1.2); }
      assert.ok(seen && !walk.on && !walk.away && walk.land === was, [place, one.id, wide, seen, walk.on?.one.id, walk.on?.from, walk.away, Math.round(now)].join(' ')); } }
  state.players = { online: 2, max: 20, names: ['BlockyBea', 'MossyMo'], ids: {} }; await refresh();
  await step(does('helicopter')); assert.deepEqual([did(), does('helicopter'), Boolean(does('leave'))], [{ do: 'helicopter' }, null, true], 'and then it can be sent away');
  does('horde').click(); assert.equal($('eventGo').disabled, true, 'who?'); $('eventWho').children[1].click(); await step({ click: () => $('eventStep').requestSubmit() }); assert.deepEqual(did(), { do: 'horde', who: 'MossyMo', amount: 25 });
  does('item').click(); await settle(); $('eventWho').children[0].click(); $('eventFind').value = 'axe tool'; $('eventFind').oninput();
  assert.deepEqual($('eventWhat').children.map((one) => one.textContent), ['Pickaxe', 'Firefighter Axe']); $('eventWhat').children[1].click(); await step({ click: () => $('eventStep').requestSubmit() });
  assert.deepEqual([did(), $('eventsSaid').textContent], [{ do: 'item', who: 'BlockyBea', what: 'Base.Axe', amount: 1 }, 'BlockyBea has it now.']);
  for (const [name, show] of [...Object.entries(SHOWS.zomboid), ...Object.entries(SHOWS.minecraft)]) { const kept = show.set(800, 600, { amount: 50, name: 'x', what: 'spider' }); for (let t = 0; t < show.time; t += .1) show.draw(document.createElement('canvas').getContext('2d'), 800, 600, t, kept, { back: name === 'leave' }); }
  // The items it starts with each have a drawing, in the list and coming out of the box
  for (const [game, gifts] of Object.entries(GIFTS)) { assert.deepEqual(Object.keys(gifts).sort(), [...GIVE[game].items.first].sort()); for (const draw of Object.values(gifts)) for (let t = .01; t < 6; t += .1) draw(document.createElement('canvas').getContext('2d'), t); }
  assert.deepEqual([Boolean(giftIcon('Base.Axe')), giftIcon('Base.Nails'), SHOWS.zomboid.item.set(800, 600, { what: 'Base.Nails' }).time], [true, null, 0]);
  does('horde').click(); state.players = { online: 0, max: 20, names: [], ids: {} }; await refresh(); assert.equal($('eventGo').disabled, true, 'they left');
  state.me = { name: 'Ann', role: 'moderator' }; await refresh(); assert.deepEqual([$('events').open, $('eventsOpen').hidden], [false, true]); delete state.me;
  // With the server off the view is somewhere else. The actions there are only for this screen: the server never hears of them
  state.status = 'offline'; await refresh(); assert.deepEqual([$('eventsOpen').hidden, $('eventsOpen').disabled, $('overNow').textContent, panes.overView.place], [false, false, 'the server is off', 'zomboid off']);
  { const before = asked.length; $('eventsOpen').click(); await settle(); assert.deepEqual([$('events').open, does('rain')], [true, null]); does('knock').click(); await until(() => panes.eventsView.walk.on?.one.id === 'knock'); assert.equal(panes.eventsView.walk.on?.one.id, 'knock'); assert.equal(asked.slice(before).filter(([end]) => end === 'event' || end === 'outside').length, 0); }
  for (const game of Object.keys(IDLE)) for (const { id } of IDLE[game].list) assert.ok(DRAWN[id] && Journey.TALES[game + ' off'].some((one) => one.id === id), id);
  state.status = 'online'; await refresh(); assert.deepEqual([$('events').open, Boolean(does('rain')), panes.overView.place], [true, true, 'zomboid'], 'the server is back, and so are the real ones'); $('events').close();
  state.status = 'not answering'; await refresh(); assert.equal($('eventsOpen').disabled, true); state.status = 'online'; state.players = { online: 2, max: 20, names: ['BlockyBea', 'MossyMo'], ids: {} };
  // Zomboid's console: its own commands, with the items, vehicles and settings this server has
  crew = [person('Big Al-2', { listed: true }), person('GrieferGreg', { banned: true }), person('admin', { op: true, own: true })]; openPage('main'); await refresh(); known.time = 0; box.blur(); box.focus(); await settle(); await settle();
  for (const [typing, first] of [['pl', 'players'], ['horde', 'createhorde'], ['additem ', '"BlockyBea"'], ['additem mossy', '"MossyMo"'], ['additem "BlockyBea" ', '"Base.Axe"'], ['additem "BlockyBea" axe', '"Base.Axe"'], ['additem "BlockyBea" "pick', '"Base.Pickaxe"'],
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
  // Minecraft has its own, in the same window
  await other('minecraft'); Object.assign(state, { can: [...state.can, 'events'], players: { online: 1, max: 20, names: ['BlockyBea'], ids: {} } }); await refresh(); $('eventsOpen').click();
  assert.deepEqual([does('helicopter'), does('monsters').disabled], [null, false]); await step(does('midnight')); glide(8); assert.deepEqual([did(), Math.round(hour) % 24, $('eventsSaid').textContent], [{ do: 'midnight' }, 0, 'it\'s the middle of the night.']);
  // Now and then the rain looks like snow here. The game gets the same command.
  const luck = Math.random; Math.random = () => .1; does('rain').click(); await new Promise((done) => setTimeout(done, 700)); assert.deepEqual([did(), sky], [{ do: 'rain' }, 'snow']);
  Math.random = () => .3; await step(does('rain')); assert.deepEqual([sky, $('eventsSaid').textContent], ['rain', 'it\'s raining on everyone\'s roof.']); Math.random = luck;
  does('monsters').click(); await settle(); assert.deepEqual([$('eventFind').hidden, $('eventWhat').children.length, $('eventGo').disabled], [true, 7, true]); $('eventWhat').children[3].click();
  await step({ click: () => $('eventStep').requestSubmit() }); assert.deepEqual(did(), { do: 'monsters', who: 'BlockyBea', what: 'creeper', amount: 5 });
  globalThis.GAME_NAMES = { item: 'diamond golden_apple stone' }; does('item').click(); await settle(); assert.deepEqual([$('eventFind').hidden, $('eventWhat').children.map((one) => one.textContent)], [false, ['diamond', 'golden apple']]);
  $('eventFind').value = 'sto'; $('eventFind').oninput(); assert.deepEqual($('eventWhat').children.map((one) => one.textContent), ['stone']); delete globalThis.GAME_NAMES;
  $('events').close(); state.players = { online: 2, max: 20, names: ['BlockyBea', 'MossyMo'], ids: {} }; state.can = state.can.filter((one) => one !== 'events'); await refresh();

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
  state.installed = true; delete state.building; await refresh();

  // One missed answer is normal, so nothing jumps. After two it says so, and it goes away by itself.
  $('offline').hidden = true;
  away = 2; await refresh(); assert.equal($('offline').hidden, true, 'one miss says nothing');
  await refresh(); assert.equal($('offline').hidden, false, 'two do');
  await refresh(); assert.equal($('offline').hidden, true);
  away = 1; await refresh(); assert.equal($('offline').hidden, true, 'and it starts counting again');
  assert.deepEqual(broken, []);
  console.log('ok');
  process.exit(0);
})().catch((error) => { console.error(error, error.actual, error.expected); process.exit(1); });
