'use strict';
// The events of Minecraft: the list, and what plays for each. events.js has the window and the stage, and explains how an event is written down.
// Everything here is made of squares, in shapes of our own: black, with a light behind them.
EVENTS.minecraft = [
  { name: 'weather', about: 'after a while it changes by itself again.', wide: 3, list: [
    { id: 'rain', sky: true, name: 'rain', said: 'it\'s raining on everyone\'s roof.', sometimes: { in: 4, id: 'snow', said: 'it\'s raining. where it\'s cold, that\'s snow.' } },
    { id: 'storm', sky: true, name: 'storm', said: 'a thunderstorm is rolling in.' },
    { id: 'clear', sky: true, name: 'clear sky', said: 'the clouds are gone.' }] },
  { name: 'time of day', about: '', wide: 3, list: [
    { id: 'sunrise', name: 'sunrise', said: 'good morning, everyone.', hour: 5.5 },
    { id: 'sunset', name: 'sunset', said: 'the sun is going down. time for bed.', hour: 18.5 },
    { id: 'midnight', name: 'midnight', said: 'it\'s the middle of the night.', hour: 0 }] },
  { name: 'trouble', about: '', people: true, wide: 2, list: [
    { id: 'hiss', name: 'creeper', about: 'only the sound.', said: '{who} heard that.', who: true, go: 'scare them' },
    { id: 'dark', name: 'darkness', about: 'for 15 seconds.', said: '{who} can\'t see a thing.', who: true, go: 'turn off the lights' },
    { id: 'lightning', name: 'lightning', about: 'can start a fire.', said: 'that was close, {who}.', who: true, go: 'let it strike' },
    { id: 'monsters', name: 'monsters', about: 'right around someone.', said: 'they found {who}.', who: true, what: 'monsters', levels: [['3', 3], ['5', 5], ['10', 10], ['20', 20]], ask: 'how many?', first: 1, go: 'send them' }] },
  { name: 'gifts', about: '', people: true, wide: 2, list: [
    { id: 'item', name: 'item', about: 'into someone\'s inventory.', said: '{who} has it now.', who: true, what: 'items', levels: [['1', 1], ['5', 5], ['16', 16], ['64', 64]], ask: 'how many?', first: 0, go: 'give it' },
    { id: 'fireworks', name: 'fireworks', about: 'all around someone.', said: 'look up, {who}!', who: true, go: 'light them' }] }];
GIVE.minecraft = {
  items: { find: 'search all items', all: allItems, first: ['diamond', 'golden_apple', 'ender_pearl', 'cooked_beef', 'iron_ingot', 'torch', 'elytra', 'totem_of_undying', 'netherite_ingot', 'experience_bottle', 'diamond_pickaxe', 'cake'] },
  monsters: { all: async () => ['zombie', 'skeleton', 'spider', 'creeper', 'slime', 'witch', 'pillager'].map((id) => [id, id, '']), called: { creeper: 'does blow up' } } };
Object.assign(DRAWN, {
  sunrise: 'M2.4 18.6h19.2M6.4 18.4a5.6 5.6 0 0 1 11.2 0M3 11.4l1.6 1.2M21 11.4l-1.6 1.2M12 9.4V3M9.2 5.6L12 2.8l2.8 2.8',
  sunset: 'M2.4 18.6h19.2M6.4 18.4a5.6 5.6 0 0 1 11.2 0M3 11.4l1.6 1.2M21 11.4l-1.6 1.2M12 2.6V9M9.2 6.4L12 9.2l2.8-2.8',
  midnight: 'M19.8 14.6A8.2 8.2 0 0 1 9.4 4.2a8.2 8.2 0 1 0 10.4 10.4zM16.4 4.4v3M14.9 5.9h3',
  hiss: 'M7 3h10v8H7zM9 11h6v6H9zM6.4 17h4.8v3.8H6.4zM12.8 17h4.8v3.8h-4.8zM10 6.4v1.2M14 6.4v1.2',
  dark: 'M2.8 12S6 6 12 6s9.2 6 9.2 6-3.2 6-9.2 6-9.2-6-9.2-6zM12 9.4a2.6 2.6 0 1 0 0 5.2 2.6 2.6 0 0 0 0-5.2zM4.4 19.6L19.6 4.4',
  monsters: 'M3.6 3.4h6.2v6.2H3.6zM4.6 9.6h4.2v6.6H4.6zM8.8 11.4h4M4.6 16.2v4.6M8.8 16.2v4.6M14.8 6.6h5.4V12h-5.4zM15.6 12h3.8v4.8h-3.8zM15.6 16.8v4M19.4 16.8v4',
  fireworks: 'M12 9.2V3M12 14.8V21M9.2 12H3M14.8 12H21M10 10L6 6M14 10l4-4M10 14l-4 4M14 14l4 4',
});

// All items are in the names the console suggests as well, which come on their own.
async function allItems() {
  loadNames();
  const script = $('gameNames');
  if (!globalThis.GAME_NAMES && script) await new Promise((done) => { script.addEventListener('load', done); script.addEventListener('error', done); });
  const ids = globalThis.GAME_NAMES?.item ? GAME_NAMES.item.split(' ') : GIVE.minecraft.items.first;
  return ids.map((id) => [id, id.replaceAll('_', ' '), '']);
}

// ---------- the drawing ----------

const blockSize = (w) => Math.round(Math.max(9, Math.min(18, w / 70)));
const square = (pen, x, y, size, color) => { pen.fillStyle = color; pen.fillRect(x - size / 2, y - size / 2, size, size); };
const EMBER = ['255,216,120', '255,138,42', '226,70,30'];

// Land made of blocks, as high as "high" blocks, with trees on it. "draw" puts it on the bottom of the page, with the light on its edges.
function terrain(w, u, high, trees = 0, even = 0) {  // "even" is how far it's flat around the middle
  const a = some(0, 6), b = some(0, 6), tops = many(Math.ceil(w / u) + 1, (i) => Math.max(1, Math.round(high * (.6 + .27 * Math.sin(i * .1 + a) + .13 * Math.sin(i * .31 + b)))));
  tops.forEach((_, i) => { if (Math.abs((i + .5) * u - w / 2) < even) tops[i] = 2; });
  const woods = many(trees, (i) => ({ at: Math.min(tops.length - 1, Math.floor((i + some(.15, .85)) / trees * tops.length)), tall: Math.floor(some(3, 6)) }));
  const top = (x) => tops[Math.max(0, Math.min(tops.length - 1, Math.floor(x / u)))] * u;
  const shape = (pen, h, off) => {
    pen.beginPath();
    tops.forEach((n, i) => pen.rect(i * u - .5, h - n * u + off, u + 1, n * u + 2));
    for (const { at, tall } of woods) {
      const x = at * u, y = h - tops[at] * u + off;
      pen.rect(x + u * .1, y - tall * u, u * .8, tall * u);
      for (const [wide, row] of [[5, 0], [5, 1], [3, 2], [1, 3]]) pen.rect(x - (wide - 1) / 2 * u, y - (tall + row) * u, wide * u, u + .5);
    }
    pen.fill();
  };
  // Snow that stays: on every block and every branch, and a bit more all the time
  const white = (pen, h, deep) => {
    pen.fillStyle = '#e4e8f2';
    pen.beginPath();
    tops.forEach((n, i) => pen.rect(i * u - .5, h - n * u - deep * .4, u + 1, deep));
    for (const { at, tall } of woods) for (const [from, wide, row] of [[-2, 1, 1], [2, 1, 1], [-1, 1, 2], [1, 1, 2], [0, 1, 3]]) pen.rect((at + from) * u, h - (tops[at] + tall + row) * u - deep * .4, wide * u, deep);
    pen.fill();
  };
  return { top, white, draw(pen, h, rim = '#b85f22', color = DARK) { pen.fillStyle = rim; shape(pen, h, -2); pen.fillStyle = color; shape(pen, h, .6); } };
}
// A small house, with someone home
function cabin(pen, x, y, u, lamp, rim = '#b85f22', color = DARK) {
  for (const [off, paint] of [[-1.6, rim], [0, color]]) {
    pen.fillStyle = paint;
    pen.fillRect(x, y - u * 3 + off, u * 6, u * 3 + 1);
    for (let i = 0; i < 4; i++) pen.fillRect(x + (i - 1) * u, y - u * (4 + i) + off, u * (8 - i * 2), u + 1);
    pen.fillRect(x + u * 4.4, y - u * 7.4 + off, u, u * 3);
  }
  if (lamp <= 0) return;
  pen.fillStyle = 'rgba(255,190,104,' + lamp + ')';
  pen.fillRect(x + u, y - u * 2.3, u * 1.2, u * 1.2);
  pen.fillRect(x + u * 3.8, y - u * 2.3, u * 1.2, u * 1.2);
  glow(pen, x + u * 3, y - u * 1.6, u * 5, '255,160,80,' + lamp * .3);
}
const starry = (count) => many(count, () => [Math.random(), Math.random() * .75, some(1.6, 3.4), some(0, 6)]);
function stars(pen, w, h, t, all, strong) { for (const [x, y, size, own] of all) square(pen, x * w, y * h, size, 'rgba(239,238,234,' + strong * (.5 + .5 * Math.sin(t * 1.4 + own)) + ')'); }
// The sun and the moon are square here.
function sun(pen, x, y, size, strong = 1, warm = .5) {
  glow(pen, x, y, size * 4.5, '255,170,80,' + warm * strong);
  for (const [big, alpha] of [[2.3, .1], [1.75, .16], [1.35, .26]]) square(pen, x, y, size * big, 'rgba(255,190,100,' + alpha * strong + ')');
  square(pen, x, y, size, 'rgba(255,238,196,' + strong + ')');
}
function moon(pen, x, y, size, strong = 1) {
  glow(pen, x, y, size * 4, '150,176,255,' + .26 * strong);
  square(pen, x, y, size * 1.4, 'rgba(180,200,255,' + .12 * strong + ')');
  square(pen, x, y, size, 'rgba(232,236,246,' + strong + ')');
  for (const [a, b, s] of [[-.22, -.2, .22], [.2, .06, .3], [-.12, .28, .16]]) square(pen, x + a * size, y + b * size, size * s, 'rgba(170,180,206,' + strong + ')');
}
const cloudy = (count) => many(count, (i) => ({ at: (i + some(0, .7)) / count, high: some(.02, .2), wide: Math.floor(some(7, 14)), pace: some(.6, 1.3), rows: [some(0, .3), some(0, .25), some(.15, .4)] }));
function clouds(pen, w, h, u, all, color, move) {
  pen.fillStyle = color;
  pen.beginPath();
  for (const one of all) {
    const x = move(one), y = one.high * h;
    one.rows.forEach((cut, i) => { const wide = Math.round(one.wide * (1 - cut * (i === 1 ? .2 : 1))) * u * 1.6; pen.rect(Math.round(x + (i === 1 ? 0 : cut * 2 * u * one.wide * .6)), y + i * u * 1.6, wide, u * 1.6 + .5); });
  }
  pen.fill();
}
// Rain falls straight down, in little sticks.
function sticks(pen, w, h, t, all, hard, size = 1) {
  for (const near of [0, 1, 2]) {
    const long = (10 + near * 9) * size, wide = (1.5 + near * .8) * size, speed = (.8 + near * .4) * (.8 + hard * .5);
    pen.fillStyle = 'rgba(' + ['110,140,190', '130,164,214', '160,192,236'][near] + ',' + (.26 + near * .14) + ')';
    pen.beginPath();
    for (let i = near; i < all.length; i += 3) { const [x, y, own] = all[i]; pen.rect(x * w, ((y + t * speed * own) % 1) * (h + long) - long, wide, long); }
    pen.fill();
  }
}
function splashes(pen, w, h, t, all, ground, size = 1) {
  pen.fillStyle = 'rgba(170,200,240,.55)';
  pen.beginPath();
  for (let i = 0; i < all.length; i += 5) {
    const turn = t * 2.2 + all[i][1] * 7, p = turn % 1, x = (all[i][0] * 7.3 + Math.floor(turn) * .37) % 1 * w, y = h - ground(x) - Math.sin(p * Math.PI) * 7 * size;
    pen.rect(x - p * 6 * size, y, 2 * size, 2 * size); pen.rect(x + p * 6 * size, y - 1, 2 * size, 2 * size);
  }
  pen.fill();
}
// Snow takes its time, and swings a little on the way down.
function snow(pen, w, h, t, all, size = 1) {
  for (const near of [0, 1, 2]) {
    const wide = (2.4 + near * 1.8) * size, speed = .1 + near * .055;
    pen.fillStyle = 'rgba(239,242,250,' + (.4 + near * .22) + ')';
    pen.beginPath();
    for (let i = near; i < all.length; i += 3) { const [x, y, own] = all[i]; pen.rect(((x + t * .012 * (near + 1)) % 1) * w + Math.sin(t * 1.3 * own + y * 9) * 12 * size, ((y + t * speed * own) % 1) * (h + wide) - wide, wide, wide); }
    pen.fill();
  }
}
// A bolt goes down in steps, with a few side roads.
function steps(x, bottom, u) {
  const all = [], go = (at, y, to, thick) => { while (y < to) { const down = Math.min(to - y, Math.round(some(2, 6)) * u), next = at + Math.round(some(-3, 3)) * u; all.push([at, y, thick, down + thick]); y += down; if (y < to) { all.push([Math.min(at, next), y, Math.abs(next - at) + thick, thick]); at = next; if (thick > u * .5 && Math.random() < .4) go(at + (Math.random() < .5 ? -2 : 2) * u, y, Math.min(to, y + some(5, 11) * u), u * .3); } } return at; };
  const end = go(x, -u, bottom, u * .66);
  return { all, end };
}
function zap(pen, { all }, strong) {
  pen.save();
  pen.globalCompositeOperation = 'lighter';
  for (const [more, color] of [[14, 'rgba(110,140,255,' + .1 * strong + ')'], [5, 'rgba(150,180,255,' + .26 * strong + ')'], [0, 'rgba(255,255,255,' + strong + ')']]) { pen.fillStyle = color; pen.beginPath(); for (const [x, y, w, h] of all) pen.rect(x - more, y - more, w + more * 2, h + more * 2); pen.fill(); }
  pen.restore();
}
// Fire: squares that go up, from yellow to red. "all" has where each one starts, its size and its own pace.
const embers = (count) => many(count, () => [some(-1, 1), Math.random(), some(.5, 1), some(.7, 1.4)]);
function blaze(pen, x, y, wide, tall, t, all, strong = 1) {
  for (const [side, late, big, pace] of all) { const p = (t * pace + late) % 1, size = wide * .3 * big * (1 - p * .7); square(pen, x + side * wide * .5 * (1 - p * .6) + Math.sin(t * 5 + late * 9) * 2, y - p * tall, size, 'rgba(' + EMBER[Math.floor(p * 2.99)] + ',' + strong * (1 - p * .6) + ')'); }
}
const smoky = (count) => many(count, () => { const a = some(0, 6.28), far = some(.2, 1); return [Math.cos(a) * far, Math.sin(a) * far, some(.5, 1.2), some(60, 150)]; });
function smoke(pen, x, y, size, since, all, time = 1.6) {
  if (since < 0 || since > time) return;
  const p = since / time, out = 1 - (1 - p) ** 3;
  for (const [a, b, big, gray] of all) square(pen, x + a * size * out, y + b * size * .8 * out - p * size * .4, size * .24 * big * (1 - p * .4), 'rgba(' + [gray, gray, gray + 6].map(Math.round) + ',' + (1 - p) * .85 + ')');
}

// Everyone who walks around, from the side, made of boxes. 32 high, with y going down to the ground at 0. A box is where its top is in the middle, how
// wide and high, and how far it's turned. x, y, tall, step and way are the same as for walker() in events.js.
const EYES = { zombie: '#ffb25c', skeleton: '#efeeea', spider: '#ff4d3d', creeper: '#efeeea', witch: '#c9a2ff', pillager: '#ffb25c', slime: '#efeeea' };
const between = (a, b, c, d, wide) => [a, b, wide, Math.hypot(c - a, d - b), Math.atan2(a - c, d - b)];  // a box from one point to another
function boxes(kind, step) {
  const swing = Math.sin(step) * .55, leg = [[0, -12, 4.4, 12, swing], [0, -12, 4.4, 12, -swing]], body = [[0, -24, 4.8, 12.6, 0]], head = [[.4, -32, 8, 8, 0]], hands = Math.sin(step * .5) * .06;
  return {
    person: [...leg, ...body, ...head, [0, -23.4, 3.6, 11.6, -swing], [0, -23.4, 3.6, 11.6, -1.1]],
    zombie: [...leg, ...body, ...head, [.6, -23.2, 3.8, 12, -1.5 + hands], [.6, -21.6, 3.8, 12, -1.42 - hands]],
    skeleton: [[0, -12, 2.2, 12, swing], [0, -12, 2.2, 12, -swing], [0, -24, 2.4, 12.6, 0], [0, -22.6, 4.8, 1.4, 0], [0, -19.8, 4.8, 1.4, 0], [0, -17, 4.4, 1.4, 0], ...head, [.4, -23, 2, 12, -1.5], between(10.4, -31, 13.6, -26.4, 1.5), [13.4, -26.8, 1.6, 9.8, 0], between(13.6, -17.2, 10.4, -12.6, 1.5)],
    pillager: [...leg, [0, -25, 5.6, 16, 0], [.4, -34, 8, 10, 0], [5, -27.6, 2, 4, 0], [.6, -23.2, 3.8, 11, -1.35], [11, -23.6, 9, 1.8, 0], [13.6, -27, 1.6, 8.6, 0]],
    witch: [...leg, [0, -25, 7, 18, 0], [.4, -34, 8, 10, 0], [5.2, -27.6, 2.2, 5, 0], [0, -35, 13, 2, 0], [-.4, -39, 8, 4.4, 0], [-1.4, -42.4, 5, 4, 0], [-2.8, -45, 2.6, 3, 0], [2.4, -20, 7, 4, 0]],
    creeper: [[-3.6, -6, 4.6, 6, swing * .7], [3.6, -6, 4.6, 6, -swing * .7], [-3.6, -6, 4.6, 6, -swing * .7], [3.6, -6, 4.6, 6, swing * .7], [0, -18, 5, 13, 0], [.2, -26, 8, 8, 0]],
    spider: [[-7, -11, 12, 8, 0], [1.6, -9.6, 6, 5.6, 0], [7.6, -11, 8, 8, 0], ...[-4, -.6, 2.8, 6].flatMap((x, i) => { const out = [-9, -4, 4, 9][i], up = Math.max(0, Math.sin(step * 1.6 + i * 1.7)) * 2.4; return [between(x, -6, x + out * .7, -13 - up * .5, 1.6), between(x + out * .7, -13 - up * .5, x + out * 1.3, -up, 1.5)]; })],
    slime: [[0, -16, 16, 16, 0]],
  }[kind];
}
const EYED = { person: [], zombie: [[3, -28.6, 1.4]], skeleton: [[3, -28.6, 1.4]], pillager: [[3.4, -30, 1.3]], witch: [[3.4, -30, 1.3]], creeper: [[2.8, -23, 1.6]], spider: [[10.4, -9, 1.3], [8.4, -9.6, 1]], slime: [[5, -11, 2.2], [.6, -11, 2.2]] };
function blocky(pen, { kind, x, y, tall, step, way = 1, rim = '#d9782a', color = DARK, eye = EYES[kind], size = 1 }) {
  const u = tall / 32 * size, hop = kind === 'slime' ? Math.max(0, Math.sin(step * .8)) : 0, flat = kind === 'slime' ? 1 + Math.sin(step * .8) * .12 : 1;
  const all = boxes(kind, step);
  pen.save();
  pen.translate(x, y - hop * tall * .45);
  pen.scale(u * way / flat, u * flat);
  for (const [paint, off] of [[rim, 1.5 / u], [color, 0]]) {
    if (!paint) continue;
    pen.fillStyle = paint;
    for (const [a, b, w, h, turn] of all) {
      if (!turn) { pen.fillRect(a - w / 2 - off * way, b - off, w, h); continue; }
      pen.save(); pen.translate(a - off * way, b - off); pen.rotate(turn); pen.fillRect(-w / 2, 0, w, h); pen.restore();
    }
  }
  for (const [a, b, s] of EYED[kind]) { pen.fillStyle = eye; pen.fillRect(a - s / 2, b, s, s); }
  pen.restore();
}
const troop = (count) => many(count, () => ({ at: some(0, 1), deep: some(0, 1), pace: some(.85, 1.2), from: some(0, 6) })).sort((a, b) => a.deep - b.deep);

function firework(pen, { x, y, color, kind, bits }, since, reach) {
  if (since < 0 || since > 2.1) return;
  const out = 1 - Math.exp(-since * 3.4), fade = 1 - ease((since - .7) / 1.4);
  if (since < .5) glow(pen, x, y, reach * 1.5, color[0] + ',' + .2 * (1 - since / .5));
  bits.forEach(([a, b, own], i) => {
    const far = kind === 'ball' ? own : 1, px = x + a * far * reach * out, py = y + b * far * reach * out + since * since * reach * .16, blink = since > .8 && Math.sin(since * 16 + i * 2.3) < 0 ? .25 : 1;
    for (const [late, size] of [[0, 6], [.05, 4], [.1, 2.6]]) { const back = 1 - Math.exp(-Math.max(0, since - late) * 3.4); square(pen, late ? x + a * far * reach * back : px, late ? y + b * far * reach * back + (since - late) ** 2 * reach * .16 : py, size, 'rgba(' + color[i % 3 ? 0 : 1] + ',' + fade * blink * (late ? .5 : 1) + ')'); }
  });
}
const SPARKS = {
  ball: () => many(96, () => { const a = some(0, 6.28); return [Math.cos(a), Math.sin(a), Math.sqrt(some(.08, 1))]; }),
  star: () => many(60, (i) => { const side = Math.floor(i / 6), p = i % 6 / 6, at = (n) => { const r = n % 2 ? .42 : 1.05, a = n * Math.PI / 5 - Math.PI / 2; return [Math.cos(a) * r, Math.sin(a) * r]; }, from = at(side), to = at(side + 1); return [from[0] + (to[0] - from[0]) * p, from[1] + (to[1] - from[1]) * p, 1]; }),
  heart: () => many(48, (i) => { const a = i / 48 * 6.283; return [Math.sin(a) ** 3, -(13 * Math.cos(a) - 5 * Math.cos(2 * a) - 2 * Math.cos(3 * a) - Math.cos(4 * a)) / 16, 1]; }),
};

// Someone made of snow: two blocks and a pumpkin. Each lands at its own time, and the pumpkin brings it to life. x and y are where it stands, u is a
// sixteenth of a block, "slide" how fast it goes (-1 to 1) and "wave" how high its arm is.
const LANDS = [1.3, 2.3, 3.3], ALIVE = 3.7;
function golem(pen, x, y, u, t, slide, wave, all) {
  const awake = ease((t - ALIVE) / .25), jump = t > ALIVE && t < ALIVE + .45 ? Math.sin((t - ALIVE) / .45 * Math.PI) : 0, turn = slide * 1.6, give = LANDS.reduce((sum, at) => sum + (t > at && t < at + .22 ? Math.sin((t - at) / .22 * Math.PI) * .07 : 0), 0);
  const part = (a, b, wide, tall, color) => { pen.fillStyle = color; pen.fillRect(a - wide / 2, b, wide, tall); };
  pen.save();
  pen.translate(x, y - jump * u * 7);
  pen.scale(u * (1 + give), u * (1 - give));
  pen.rotate(slide * .13);
  // An arm grows out on each side once it's awake
  if (awake) for (const side of [-1, 1]) {
    pen.save(); pen.translate(side * 5.5, -20); pen.rotate(side * (-.35 - (side > 0 ? wave : 0) - jump * .7 - Math.abs(slide) * .3));
    pen.fillStyle = '#c98a4a'; pen.fillRect(side > 0 ? 0 : -9 * awake, -.5, 9 * awake, 1.6); pen.fillStyle = '#4a2f1a'; pen.fillRect(side > 0 ? 0 : -9 * awake, .1, 9 * awake, 1.5);
    pen.restore();
  }
  [[14, 12.5, 0], [12, 11, 12.5], [10.5, 10.5, 23.5]].forEach(([wide, tall, up], i) => {
    const fall = Math.min(1, (t - LANDS[i] + .45) / .45);
    if (fall <= 0) return;
    const b = -up - tall - (1 - fall * fall) * 90;
    if (i < 2) { part(0, b, wide, tall, '#c3cbe0'); part(-.7, b, wide - 1.4, tall - 1.4, '#eef1f8'); part(-wide * .22, b + tall * .3, 2, 1.4, '#d5dbeb'); part(wide * .16, b + tall * .62, 2.6, 1.4, '#d5dbeb'); return; }
    part(0, b, wide, tall, '#a44c10'); part(-.4, b, wide - .8, tall - 1, '#ef7f22');
    for (const line of [-3.2, 0, 3.2]) part(line, b, .6, tall - 1, '#cf6516');
    part(-.4, b - 1.5, 2, 1.6, '#5d6b2a');
    const face = awake ? 'rgb(255,' + Math.round(200 + 30 * Math.sin(t * 8)) + ',110)' : '#3a1a06', blink = t > 5.2 && t < 5.32 ? .4 : 2.1;
    for (const eye of [-2.5, 2.5]) part(eye + turn, b + 3 + (2.1 - blink) / 2, 2.1, blink, face);
    for (const [at, low] of [[-2.8, 0], [-1.4, .8], [0, 0], [1.4, .8], [2.8, 0]]) part(at + turn, b + 6.4 + low, 1.5, 1.2, face);
  });
  pen.restore();
  if (awake) glow(pen, x + slide * u * 5, y - u * 29, u * 13, '255,170,70,' + .3 * awake);
  LANDS.forEach((at, i) => { const since = t - at; if (since > 0 && since < .7) for (const [a, b, own] of all.slice(i * 12, i * 12 + 12)) square(pen, x + a * u * 7 * (1 + since * 2.2), y - [0, 12.5, 23.5][i] * u - Math.abs(b) * since * u * 34 * own + since * since * u * 50, u * 1.6 * own * (1 - since / .7), i > 1 ? '#ffb066' : '#eef1f8'); });
  if (t > ALIVE && t < ALIVE + .8) for (const [a, b, own] of all) { const since = (t - ALIVE) / .8; square(pen, x + a * u * 26 * ease(since), y - u * 18 + b * u * 22 * ease(since), u * 1.4 * own * (1 - since), 'rgba(255,214,130,' + (1 - since) + ')'); }
}

SHOWS.minecraft = {
  rain: { time: 4.2, set: (w, h) => ({ u: blockSize(w), ground: terrain(w, blockSize(w), 4, Math.round(w / 260)), all: drops(Math.min(270, w * h / 4000)), sky: cloudy(Math.round(4 + w / 300)) }),
    draw(pen, w, h, t, { u, ground, all, sky }) {
      dim(pen, w, h, .44); dusk(pen, w, h, h * .22, .5);
      clouds(pen, w, h, u, sky, 'rgba(70,74,86,.42)', (one) => one.at * w * 1.1 - w * .1 + t * 14 * one.pace);
      sticks(pen, w, h, t, all, .5); ground.draw(pen, h); splashes(pen, w, h, t, all, ground.top);
    } },
  snow: { time: 8, set: (w, h) => ({ u: blockSize(w), ground: terrain(w, blockSize(w), 4, Math.round(w / 220), Math.min(w * .5, 330)), bits: smoky(36), all: drops(Math.min(270, w * h / 4000)), sky: cloudy(Math.round(4 + w / 300)) }),
    draw(pen, w, h, t, { u, ground, all, sky, bits }) {
      const deep = ease((t - .8) / 4.6) * u * .75, big = Math.min(5.4, h * .0062), wide = Math.min(250, w / 2 - big * 15), p = Math.max(0, Math.min(1, (t - 4.3) / 2.7)), at = Math.sin(p * Math.PI * 1.5) * wide, floor = h - ground.top(w / 2) - deep * .4;
      dim(pen, w, h, .5); dusk(pen, w, h, h * .22, .45);
      clouds(pen, w, h, u, sky, 'rgba(104,108,122,.4)', (one) => one.at * w * 1.1 - w * .1 + t * 9 * one.pace);
      ground.draw(pen, h); ground.white(pen, h, deep);
      // It goes to the right, all the way to the left, and leaves snow wherever it has been. And then it waves.
      if (p) { const left = w / 2 + (p > 1 / 3 ? Math.min(0, at) : 0) - big * 7, right = w / 2 + (p > 1 / 3 ? wide : at) + big * 7; pen.fillStyle = '#fff'; for (let x = left, i = 0; x < right; x += big * 2, i++) pen.fillRect(x, floor - big * (i % 3 ? 1.2 : 1.9), Math.min(big * 2 + .5, right - x), big * 2.4); }
      golem(pen, w / 2 + at, floor, big, t, p > 0 && p < 1 ? Math.cos(p * Math.PI * 1.5) : 0, t > 7 ? .5 + .35 * Math.sin((t - 7) * 14) : 0, bits);
      snow(pen, w, h, t, all);
    } },
  storm: { time: 5, bang: [1, 3.1], set(w, h) { const u = blockSize(w), ground = terrain(w, u, 4, Math.round(w / 260)); return { u, ground, all: drops(Math.min(330, w * h / 3300)), sky: cloudy(Math.round(5 + w / 220)), bolts: [.12, .9].map((at) => steps(w * at, h - u * some(4, 9), u)) }; },
    draw(pen, w, h, t, { u, ground, all, sky, bolts }) {
      dim(pen, w, h, .56); dusk(pen, w, h, h * .2, .35);
      this.bang.forEach((at, i) => { const strong = flash(t - at); if (strong) { flare(pen, w, h, '176,196,255', strong); zap(pen, bolts[i], strong); } });
      clouds(pen, w, h, u, sky, 'rgba(46,49,62,.55)', (one) => one.at * w * 1.1 - w * .1 + t * 24 * one.pace);
      sticks(pen, w, h, t, all, 1); ground.draw(pen, h, '#7d8db8'); splashes(pen, w, h, t, all, ground.top);
    } },
  clear: { time: 4.4, set: (w) => ({ u: blockSize(w), ground: terrain(w, blockSize(w), 4, Math.round(w / 260)), sky: cloudy(Math.round(5 + w / 220)) }),
    draw(pen, w, h, t, { u, ground, sky }) {
      const up = ease((t - .3) / 1.6), x = w * .7, y = h * .24, size = u * 3.8;
      dim(pen, w, h, .4 * (1 - up));
      // The light is square as well, and gets weaker in steps
      for (let i = 5; i > 0; i--) square(pen, x, y, size * (1 + i * (1.1 + .06 * Math.sin(t * 1.8 + i))), 'rgba(255,190,100,' + .026 * up + ')');
      sun(pen, x, y, size, up, .14);
      clouds(pen, w, h, u, sky, 'rgba(150,140,136,' + (.45 - .15 * up) + ')', (one) => { const from = one.at * w * 1.1 - w * .1, away = ease((t - .2) / 2.6) * w * 1.15 * one.pace; return from < x - u * 6 ? from - away : from + away; });
      ground.draw(pen, h, '#ffb45e');
    } },
  sunrise: { time: 5.8, set: (w, h) => ({ u: blockSize(w), far: terrain(w, blockSize(w), 9), ground: terrain(w, blockSize(w), 4, Math.round(w / 300)), all: starry(70), late: many(3, (i) => ({ at: .16 + i * .26 + some(-.05, .05), from: some(0, 6), way: i % 2 ? 1 : -1, fire: embers(16), smoke: smoky(18) })) }),
    draw(pen, w, h, t, { u, far, ground, all, late }) {
      const up = ease(t / 4.4), x = w * .3, y = h - u * 3 - up * h * .42;
      dim(pen, w, h, .74 - .4 * up); stars(pen, w, h, t, all, 1 - ease(t / 2.2)); dusk(pen, w, h, h * (.35 + .5 * up), .4 + up * .9);
      sun(pen, x, y, u * 5, .5 + .5 * up); far.draw(pen, h, '#e98a3a', '#3a1c0c');
      ground.draw(pen, h, '#ffb45e');
      // Not everyone likes the morning.
      for (const one of late) {
        const hot = t - 2.2 - one.at * 1.4, tall = Math.min(130, h * .15), run = Math.max(0, hot) * 46, px = one.at * w + one.way * (t * 12 + run), feet = h - ground.top(one.at * w) + 1;
        if (hot < 1.9) { blocky(pen, { kind: 'zombie', x: px, y: feet, tall, step: one.from + t * (hot > 0 ? 11 : 4), way: one.way }); if (hot > 0) { glow(pen, px, feet - tall * .5, tall, '255,130,40,' + .5 * ease(hot * 3)); blaze(pen, px, feet - tall * .1, tall * .5, tall * 1.15, t, one.fire, ease(hot * 3)); } }
        smoke(pen, px, feet - tall * .45, tall * .6, hot - 1.9, one.smoke, 1.3);
      }
    } },
  sunset: { time: 5.4, set: (w, h) => ({ u: blockSize(w), far: terrain(w, blockSize(w), 9), ground: terrain(w, blockSize(w), 3.4, Math.round(w / 340)), all: starry(70), homes: many(Math.max(2, Math.round(w / 330)), (i, n = Math.max(2, Math.round(w / 330))) => ({ x: (i + some(.2, .6)) / n * w, late: some(2.4, 4) })) }),
    draw(pen, w, h, t, { u, far, ground, all, homes }) {
      const down = ease(t / 4.2), x = w * .7, y = h * .5 + down * h * .5;
      dim(pen, w, h, .34 + .4 * down); dusk(pen, w, h, h * (.85 - .45 * down), 1.3 - .7 * down); stars(pen, w, h, t, all, ease((t - 2.4) / 1.8));
      sun(pen, x, y, u * 5, 1 - .25 * down); far.draw(pen, h, '#e98a3a', '#3a1c0c');
      for (const one of homes) cabin(pen, one.x, h - ground.top(one.x + u * 3) + u, u, ease((t - one.late) / .25), '#e98a3a');
      ground.draw(pen, h, '#c96920');
    } },
  midnight: { time: 5.2, set: (w, h) => ({ u: blockSize(w), far: terrain(w, blockSize(w), 9), ground: terrain(w, blockSize(w), 4, Math.round(w / 150)), all: starry(130), eyes: many(Math.round(5 + w / 200), (i) => ({ x: some(.03, .97) * w, y: some(1.5, 5), late: 1.4 + i * .3, color: ['255,77,61', '239,238,234', '255,178,92'][i % 3], own: some(3, 5) })) }),
    draw(pen, w, h, t, { u, far, ground, all, eyes }) {
      const up = ease(t / 3);
      dim(pen, w, h, .45 + .35 * up); stars(pen, w, h, t, all, up); moon(pen, w * (.36 + .18 * up), h * (.72 - .5 * up), u * 4.6, up);
      far.draw(pen, h, '#55628c', '#12151f'); ground.draw(pen, h, '#7d8db8');
      for (const { x, y, late, color, own } of eyes) {
        const open = ease((t - late) / .3) * ((t + own) % own < .16 ? 0 : 1), at = h - y * u * .7;
        if (open) for (const side of [-1, 1]) { glow(pen, x + side * u * .45, at, u * 1.2, color + ',.35'); square(pen, x + side * u * .45, at, u * .42, 'rgba(' + color + ',' + open + ')'); }
      }
    } },
  lightning: { time: 3.4, bang: [.45], shake: true, set(w, h) { const u = blockSize(w), ground = terrain(w, u, 3, Math.round(w / 300)), line = steps(w * some(.42, .58), h - u * 2, u); return { u, ground, line, bits: many(44, () => [some(-1, 1), some(.45, 1), some(4, 9)]), fire: embers(40), smoke: smoky(20) }; },
    draw(pen, w, h, t, { u, ground, line, bits, fire: flames, smoke: gray }) {
      const since = t - .45, strong = flash(since), feet = h - ground.top(line.end);
      dim(pen, w, h, .5); dusk(pen, w, h, h * .18, .4);
      if (strong) { flare(pen, w, h, '190,206,255', strong); zap(pen, line, strong); }
      if (since > 0) { glow(pen, line.end, feet, 230, '255,140,50,' + .36 * Math.min(1, since * 4)); blaze(pen, line.end, feet + 4, u * 8, u * 8, t, flames, ease(since * 3)); smoke(pen, line.end, feet - u * 4, u * 9, since, gray, 2.6); }
      ground.draw(pen, h, strong > .2 ? '#cfdcff' : '#d9782a');
      if (since > 0) for (const [side, high, size] of bits) { const y = high * 420 * since - 330 * since * since; if (y > 0) square(pen, line.end + side * 220 * since, feet - y, size * Math.max(0, 1 - since * .4), 'rgba(' + EMBER[since < .5 ? 0 : 1] + ',' + Math.max(0, 1 - since * .55) + ')'); }
    } },
  hiss: { time: 5.2, bang: [3.6], shake: true, set: (w) => ({ ground: terrain(w, blockSize(w), 3, Math.round(w / 300)), way: Math.random() < .5 ? 1 : -1, smoke: smoky(70) }),
    draw(pen, w, h, t, { ground, way, smoke: gray }) {
      const tall = Math.min(210, h * .26), stop = 2, p = Math.min(1, t / stop), x = w / 2 - way * (1 - p) * (w / 2 + tall * .4), feet = h - ground.top(w / 2) + 3, angry = t - 2.1, swell = ease(angry / 1.5), hiss = angry > 0 ? Math.sin(angry * 6.28 * 1.6) : 0;
      dim(pen, w, h, .5); dusk(pen, w, h, h * .3, .9); ground.draw(pen, h);
      if (t < 3.6) {
        const one = { kind: 'creeper', x: x + (angry > 0 ? Math.sin(t * 70) * 2.4 * swell : 0), y: feet, tall: tall * (32 / 26), step: p < 1 ? t * 9 : 0, way, size: 1 + swell * .16 };
        const pale = Math.max(0, hiss) * (.35 + swell * .55), color = 'rgb(' + [10, 9, 8].map((dark) => Math.round(dark + (236 - dark) * pale)) + ')';
        blocky(pen, { ...one, color, eye: pale > .4 ? DARK : EYES.creeper });
        if (angry > 0) title(pen, 't' + 's'.repeat(Math.min(9, 1 + Math.floor(angry * 7))) + '…', w, feet - tall * 1.32, ease(angry * 4));
      }
      if (t > 3.6 && t < 4) glow(pen, w / 2, feet - tall * .5, tall * 1.3, '255,220,170,' + (4 - t) * .9);
      smoke(pen, w / 2, feet - tall * .5, tall * 1.1, t - 3.6, gray, 1.8);
    } },
  dark: { time: 5, set: (w, h) => ({ eyes: many(5, (i) => { const a = i * 1.257 + some(-.3, .3); return { x: .5 + Math.cos(a) * .4, y: .5 + Math.sin(a) * .38, late: 1.3 + i * .35 }; }) }),
    draw(pen, w, h, t, { eyes }) {
      // It comes closer in squares, and moves with a heart that beats twice.
      const cell = Math.max(24, Math.max(w, h) / 34), beat = Math.max(0, Math.sin(t * 5.6)) ** 6 + .6 * Math.max(0, Math.sin(t * 5.6 - .9)) ** 6, near = 1.25 - ease(t / 1.7) * .98 + ease((t - 3.7) / 1.1) * .98 + beat * .045, long = Math.min(w, h) * .5 + Math.max(w, h) * .2;
      for (let x = 0; x < w; x += cell) for (let y = 0; y < h; y += cell) {
        const far = Math.hypot(x + cell / 2 - w / 2, y + cell / 2 - h / 2) / long, deep = Math.min(5, Math.ceil((far - near) * 14));
        if (deep > 0) { pen.fillStyle = 'rgba(4,5,9,' + [0, .18, .34, .5, .64, .74][deep] + ')'; pen.fillRect(x, y, cell + .5, cell + .5); }
      }
      for (const one of eyes) { const open = ease((t - one.late) / .2) * (1 - ease((t - 3.4) / .3)) * ((t - one.late) % 1.9 > 1.75 ? 0 : 1); if (open > 0) for (const side of [-1, 1]) { const x = one.x * w + side * cell * .32, y = one.y * h; glow(pen, x, y, cell * .8, '255,77,61,' + .4 * open); square(pen, x, y, cell * .26, 'rgba(255,110,80,' + open + ')'); } }
    } },
  monsters: { time: 6.4, set: (w, h, { amount, what }) => ({ ground: terrain(w, blockSize(w), 2), crowd: troop(Math.max(3, Math.round((3 + amount * .8) * Math.min(1, .45 + w / 1500)))), way: Math.random() < .5 ? 1 : -1, kind: boxes(what, 0) ? what : 'zombie' }),
    draw(pen, w, h, t, { ground, crowd, way, kind }) {
      const big = Math.min(160, h * .19) * ({ spider: 1.25, creeper: 1.1, slime: .95 }[kind] || 1);
      dim(pen, w, h, .5); dusk(pen, w, h, h * .28, .8);
      for (const one of crowd) {
        const tall = big * (.6 + one.deep * .5), along = -.35 + one.at * .75 + t * .14 * one.pace * (.75 + one.deep * .4), x = (way > 0 ? along : 1 - along) * w;
        if (x > -tall && x < w + tall) blocky(pen, { kind, tall, x, y: h - 4 - (1 - one.deep) * h * .075, step: one.from + t * 5 * one.pace, way });
      }
      ground.draw(pen, h, '#8a4719');
    } },
  item: { time: 4.8, set: (w, h, { name, what }) => ({ name, what, time: GIFTS.minecraft[what] ? 6.2 : 0, orbs: many(30, () => [some(-1, 1), some(.45, 1), some(5, 11), some(0, 3)]), ground: terrain(w, blockSize(w), 2) }),
    draw(pen, w, h, t, { name, what, orbs, ground, time }) {
      const size = Math.min(150, w * .32), u = size / 14, x = w / 2, rise = ease(t / .7), bounce = t < 1.1 ? Math.sin(Math.min(1, t / 1.1) * Math.PI) * size * .22 : 0, y = h - blockSize(w) * 1.4 + size * 1.2 * (1 - rise) - bounce, open = ease((t - 1.5) / .45), since = t - 1.7;
      dim(pen, w, h, .4); dusk(pen, w, h, h * .26, .8);
      if (open) { pen.save(); pen.globalCompositeOperation = 'lighter'; for (let i = 0; i < 5; i++) { pen.fillStyle = 'rgba(255,206,130,' + (.34 - i * .062) * open + ')'; const wide = size * (.8 + i * .26); pen.fillRect(x - wide / 2, y - size * (.62 + (i + 1) * .5 * open), wide, size * .5 * open + .5); } pen.restore(); glow(pen, x, y - size * .6, size * 1.6, '255,170,80,' + .4 * open); }
      const plank = (a, b, wide, tall, color) => { pen.fillStyle = color; pen.fillRect(x + a * u, y + b * u, wide * u, tall * u); };
      plank(-7, -9, 14, 9, '#20110a'); plank(-6.2, -8.2, 12.4, 7.4, '#8a5626'); plank(-6.2, -5.7, 12.4, .5, '#5c3716'); plank(-6.2, -3.2, 12.4, .5, '#5c3716');
      if (open) { plank(-6.2, -9, 12.4, 1, '#fff0c8'); const up = 5 * (1 - open * .55); plank(-7, -9.4 - up - open * 2.4, 14, up + .6, '#20110a'); plank(-6.2, -8.8 - up - open * 2.4, 12.4, Math.max(0, up - .8), '#6f431c'); } else { plank(-7, -14, 14, 5, '#20110a'); plank(-6.2, -13.2, 12.4, 3.8, '#a3682f'); }
      plank(-1, open ? -9.6 - 5 * (1 - open * .55) * .4 - open * 2.4 : -10.4, 2, 3, '#efeeea');
      ground.draw(pen, h);
      if (since < 0) return;
      for (const [side, high, big, turn] of orbs) { const fade = Math.max(0, 1 - since * .34), up = high * size * 4.4 * since - size * 1.5 * since * since; square(pen, x + side * size * 1.7 * since, y - size * .7 - up, big * fade * (.75 + .25 * Math.sin(since * 9 + turn)), turn > 1.5 ? 'rgba(190,255,90,' + fade + ')' : 'rgba(255,214,120,' + fade + ')'); }
      gift(pen, what, x, y - size * 1.72, size * .86, since);
      title(pen, name, w, y - size * (1.35 + ease(since / .7) * (time ? 1.05 : .5)), ease(since / .7));
    } },
  fireworks: { time: 6, set(w, h) {
      const colors = ['255,138,42', '239,238,234', '90,176,255', '255,86,110', '126,231,135', '255,216,77'], count = w < 600 ? 4 : 5, kinds = ['ball', 'star', 'ball', 'heart', 'ball', 'star', 'ball'];
      return { u: blockSize(w), reach: Math.min(150, Math.max(90, w * .1)), ground: terrain(w, blockSize(w), 3, Math.round(w / 400)), crowd: many(Math.round(3 + w / 420), (i) => ({ at: some(.08, .92), from: i })),
        all: many(count, (i) => ({ x: w * (((i * .37 + .22) % 1) * .72 + .14), y: h * some(.17, .4), at: 1 + i * .72, color: [colors[i % 6], colors[(i + 1) % 6]], kind: kinds[i], bits: SPARKS[kinds[i]]() })) }; },
    draw(pen, w, h, t, { u, reach, ground, crowd, all }) {
      dim(pen, w, h, .6); dusk(pen, w, h, h * .16, .4);
      pen.save(); pen.globalCompositeOperation = 'lighter';
      let light = 0;
      for (const one of all) {
        const up = (t - one.at + .8) / .8;
        if (up > 0 && up < 1) { const from = h - u * 3, y = from + (one.y - from) * (1 - (1 - up) ** 2); for (let i = 0; i < 7; i++) square(pen, one.x + Math.sin(i * 9 + t * 30) * 2, y + i * 9, 5 - i * .6, 'rgba(255,206,130,' + (1 - i / 7) + ')'); }
        firework(pen, one, t - one.at, reach);
        light = Math.max(light, 1 - Math.abs(t - one.at - .25) / .5);
      }
      pen.restore();
      const rim = 'rgb(' + [150 + 105 * light, 80 + 90 * light, 34 + 80 * light].map(Math.round) + ')';
      for (const one of crowd) blocky(pen, { kind: 'person', x: one.at * w, y: h - ground.top(one.at * w) + 1, tall: Math.min(76, h * .09), step: 1.57 + Math.sin(t * 6 + one.from) * .3, way: one.from % 2 ? 1 : -1, rim });
      ground.draw(pen, h, rim);
    } },
};

// The view from the window: a hill with a house on it, and someone with a torch on the way home.
VIEWS.minecraft = {
  set: (w) => ({ all: drops(100), stars: starry(46), clouds: cloudy(4), hill: terrain(w, 7, 5.4) }),
  still(town, w, h, { stars: all, clouds: few, hill }) {
    const u = 7, ground = h - u * 2, light = daylight(), { night, low, sun: day, moon: late } = light, { rim, far } = edges(light), dry = !sky || sky === 'clear', at = (one) => [w * one.along, ground - u * 1.4 - one.high * h * .56];
    air(town, w, h, light);
    if (dry && night > .3) stars(town, w, h * .8, 1, all, night * .9);
    if (day && dry) sun(town, ...at(day), 20 + low * 4, 1, .2 + low * .3);
    if (late && dry && night > .4) moon(town, ...at(late), 20);
    if (dry) clouds(town, w, h, u * .7, few, night > .5 ? 'rgba(150,164,206,.14)' : low > .5 ? 'rgba(255,206,160,.2)' : 'rgba(255,255,255,.42)', (one) => one.at * w);
    else clouds(town, w, h * .5, u, [...few, ...few.map((one) => ({ ...one, at: (one.at + .13) % 1, high: one.high + .1 }))], sky === 'snow' ? 'rgba(150,156,170,.4)' : 'rgba(34,38,50,.6)', (one) => one.at * w - 20);
    hill.draw(town, h, paint(mixed(mixed([128, 134, 116], [35, 43, 69], night), [233, 138, 58], low)), far);
    const dark = night > .5 ? '#0a0b10' : '#120c08';
    town.fillStyle = rim; town.fillRect(0, ground - 1.6, w, 4);
    cabin(town, w * .12, ground, u, night > .3 || low > .5 || !dry ? 1 : 0, rim, dark);
    for (const [x, tall] of [[.04, 3], [.36, 4], [.42, 3], [.9, 4], [.97, 3]]) for (const [off, color] of [[-1.4, rim], [0, dark]]) {
      const left = Math.round(w * x / u) * u;
      town.fillStyle = color; town.fillRect(left + 1, ground - tall * u + off, u - 2, tall * u);
      for (const [wide, row] of [[5, 0], [5, 1], [3, 2], [1, 3]]) town.fillRect(left - (wide - 1) / 2 * u, ground - (tall + row) * u + off, wide * u, u + .5);
    }
    town.fillStyle = '#0b0807'; town.fillRect(0, ground, w, h);
    if (sky === 'snow') { town.fillStyle = '#e4e8f2'; town.fillRect(0, ground - 1.5, w, 3.5); for (const [x, tall] of [[.04, 3], [.36, 4], [.42, 3], [.9, 4], [.97, 3]]) for (const [wide, row] of [[5, 1], [3, 2], [1, 3]]) town.fillRect(Math.round(w * x / u) * u - (wide - 1) / 2 * u, ground - (tall + row) * u - 1, wide * u, 2.4); }
  },
  where(stroll, w) { const way = Math.floor(stroll / 45) % 2 ? -1 : 1, along = stroll % 45 / 45; return { x: (way > 0 ? along : 1 - along) * (w + 60) - 30, way }; },
  draw(pen, w, h, t, { all }, { stroll = t, seen = 1, poked = 99, play: scene, away } = {}) {
    const ground = h - 14, jump = Math.sin(Math.min(1, poked / .5) * Math.PI) * 13, { x, way } = this.where(stroll, w), light = daylight(), dark = light.night > .3 || light.low > .5, rim = light.night > .5 ? '#7d8db8' : '#d9782a';
    if (sky === 'storm') { const strong = flash(t % 7.3); if (strong) flare(pen, w, h, '176,196,255', strong); }
    if (seen > 0) {
      const hand = [x + way * 9.6, ground - 17 - jump];
      pen.globalAlpha = seen;
      blocky(pen, { kind: 'person', x, y: ground + 1 - jump, tall: 27, step: t * 5, way, rim });
      square(pen, hand[0], hand[1] + 1, 2, '#6f431c'); square(pen, hand[0], hand[1] - 2.4, 3.4, '#ffd98a'); if (dark) glow(pen, ...hand, 30 + Math.sin(t * 9) * 2, '255,170,80,' + .5 * seen);
      pen.globalAlpha = 1;
    }
    const act = () => scene && scene(pen, ground + 1, edges(light).rim);
    if (!away) act();
    if (sky === 'snow') snow(pen, w, h, t, all, .6);
    if (sky === 'rain' || sky === 'storm') { sticks(pen, w, h, t, all, .4, .6); splashes(pen, w, h, t, all, () => h - ground, .5); }
    if (away) act();
  } };
