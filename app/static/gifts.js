'use strict';
// What comes out of the box when the owner gives someone one of the items the events window starts with: each has a drawing of its own, and something
// it does. Every other item only shows its name. events.js and blocks.js have the box, and call gift().
//
// A drawing gets the pen, with the item's middle at 0,0 and 100 for its height, and t: the seconds since it came out. It's calm until 1, so a small
// still one (t = 0) can sit in the list. These are shapes of our own, not the games' pictures.
const odd = (i) => { const x = Math.sin(i * 12.9898 + 4.1) * 43758.5453; return x - Math.floor(x); };  // "random", but the same for every frame
const during = (t, from, to) => Math.max(0, Math.min(1, (t - from) / (to - from)));
// Small pieces that fly off from x, y and fall. "up" is how hard they're thrown.
function bitsOff(pen, x, y, since, count, colors, { wide = 60, up = 90, size = 5, fall = 160, seed = 0, time = 1 } = {}) {
  if (since <= 0 || since >= time) return;
  for (let i = 0; i < count; i++) { const n = seed * 50 + i, s = size * (.6 + odd(n) * .8) * (1 - since / time * .6); pen.fillStyle = colors[i % colors.length]; pen.globalAlpha = 1 - (since / time) ** 3; pen.fillRect(x + (odd(n + .3) - .5) * 2 * wide * since - s / 2, y - up * (.4 + odd(n + .6)) * since + fall * since * since - s / 2, s, s); }
  pen.globalAlpha = 1;
}
function tilted(pen, x, y, angle, draw, wide = 1, tall = wide) { pen.save(); pen.translate(x, y); pen.rotate(angle); pen.scale(wide, tall); draw(); pen.restore(); }

// ---------- Minecraft: squares on a grid of 16 ----------

const CELL = 6.25;
// Rows of letters, each a color. "each" can change a square, or leave it out by giving nothing.
function art(pen, rows, colors, each) {
  const wide = Math.max(...rows.map((row) => row.length));
  rows.forEach((row, y) => { for (let x = 0; x < row.length; x++) { let color = colors[row[x]]; if (color && each) color = each(x, y, color); if (color) { pen.fillStyle = color; pen.fillRect((x - wide / 2) * CELL, (y - rows.length / 2) * CELL, CELL + .7, CELL + .7); } } });
}
function shine(pen, x, y, size, strong) { if (strong <= 0) return; pen.fillStyle = 'rgba(255,255,255,' + strong + ')'; for (const [w, h] of [[1, .24], [.24, 1], [.5, .5]]) pen.fillRect(x - size * w / 2, y - size * h / 2, size * w, size * h); }
const blink = (t, late, every = 1.6) => { const p = ((t - late) % every + every) % every; return t > late && p < .5 ? Math.sin(p / .5 * Math.PI) : 0; };
const INGOT = ['....oooooooo', '...owlllllmo', '..owllllllmo', '.owllllllmmo', 'owwwwwwwmmdo', 'ommmmmmmddo.', 'ommmmmmddo..', 'oooooooo....'];
const ingot = (pen, colors, t, gleam) => art(pen, INGOT, colors, (x, y, color) => (gleam && Math.abs(x + y - gleam * 26 + 4) < 1.6 && color !== colors.o ? '#fff' : color));

const BLOCK_GIFTS = {
  diamond(pen, t) {
    const spin = t > 1 && t < 2.2 ? Math.cos(during(t, 1, 2.2) * Math.PI * 4) : 1;
    tilted(pen, 0, 0, 0, () => art(pen, ['...oooooooo...', '..owwbbbbcco..', '.owwbbbbbccdo.', 'owwbbbbbbcccdo', 'oooowwwwwwoooo', '.obbwbbbbcddo.', '..obbwbbcddo..', '...obbwcddo...', '....obwddo....', '.....obdo.....', '......oo......'], { o: '#0f4a52', w: '#e2fffb', b: '#7ff0e6', c: '#46cfc8', d: '#259a9b' }), spin || .02, 1);
    for (const [x, y, late] of [[-26, -24, .4], [30, -4, 1], [-6, 26, 1.6], [22, -30, 2.2]]) shine(pen, x, y, 26, blink(t, late, 2.4));
  },
  golden_apple(pen, t) {
    const beat = 1 + Math.max(0, Math.sin((t - 1) * 5)) * .07 * (t > 1);
    if (t > .6) for (let i = 0; i < 8; i++) tilted(pen, 0, 0, i * Math.PI / 4 + t * .5, () => { pen.fillStyle = 'rgba(255,214,90,' + .3 * during(t, .6, 1.4) + ')'; pen.fillRect(44, -4, 26, 8); pen.fillRect(76, -2.5, 12, 5); });
    tilted(pen, 0, 0, 0, () => art(pen, ['.......s...', '......s.ll.', '..ooo.sooo.', '.oyywosyygo', 'oywwyyyyyggo', 'oywyyyyyyggo', 'oyyyyyyyyggo', 'oyyyyyyygggo', 'oyyyyyygggdo', '.oyyyygggdo.', '..oyygoggo..', '...oo..oo...'], { o: '#7a4a08', y: '#ffd23e', w: '#fff6c4', g: '#f0a81e', d: '#c67c10', s: '#6b4522', l: '#6fae3a' }), beat);
    for (let i = 0; i < 9; i++) { const p = (t * .6 + odd(i)) % 1; if (t > .8) square(pen, (odd(i + 20) - .5) * 90, 40 - p * 110, 5 * (1 - p), 'rgba(255,236,150,' + (1 - p) + ')'); }
  },
  ender_pearl(pen, t) {  // gone, and somewhere else
    const jumps = [1.1, 2, 2.9], places = [[0, 0], [-62, -14], [58, 10], [0, 0]], n = jumps.filter((at) => t > at).length, before = jumps[n] === undefined ? 1 : 1 - during(t, jumps[n] - .16, jumps[n]), after = n ? during(t, jumps[n - 1], jumps[n - 1] + .18) : 1, [x, y] = places[n];
    tilted(pen, x, y, 0, () => { for (let a = 0; a < 12; a++) for (let b = 0; b < 12; b++) { const far = Math.hypot(a - 5.5, b - 5.5); if (far > 6) continue; const lit = Math.hypot(a - 3.6, b - 3.4); pen.fillStyle = far > 5.1 ? '#062e2c' : lit < 1.3 ? '#d6fff2' : lit < 2.8 ? '#4fd0ae' : Math.hypot(a - 5.5, b - 5.5) < 2.2 ? '#0a3b3c' : lit < 5.4 ? '#1d8f7c' : '#12625c'; pen.fillRect((a - 6) * CELL, (b - 6) * CELL, CELL + .7, CELL + .7); } }, Math.max(.01, Math.min(before, after)));
    jumps.forEach((at, i) => { for (const place of [places[i], places[i + 1]]) bitsOff(pen, ...place, t - at, 16, ['#c77dff', '#8a3ee0', '#5b1fa8'], { wide: 70, up: 60, fall: 20, size: 7, seed: i, time: .8 }); });
  },
  cooked_beef(pen, t) {
    const bites = [1.2, 1.8, 2.4].filter((at) => t > at).length;
    art(pen, ['......oooo..', '....oobbbbo.', '..oobbfbbbbo', '.obbbffbbbbo', 'obbffbbbbrdo', 'obbbbbbrrdo.', 'obbfbbrrddo.', 'owbbbrrddo..', 'oowbbrddo...', '.oowwddo....', '...oooo.....'], { o: '#3a1a0c', b: '#a65a2e', f: '#d08a50', r: '#8a4423', d: '#6a3018', w: '#e8c9a0' }, (x, y, color) => (x > 12 - bites * 3 + (y % 3 ? 0 : 1) ? null : color));
    [1.2, 1.8, 2.4].forEach((at, i) => bitsOff(pen, 30 - i * 19, 0, t - at, 9, ['#a65a2e', '#d08a50', '#6a3018'], { seed: i, time: .7, size: 6 }));
    if (t > .1 && t < 1.4) for (let i = 0; i < 3; i++) { const p = (t * .8 + i / 3) % 1; square(pen, -18 + i * 16 + Math.sin(t * 4 + i) * 3, -36 - p * 26, 6, 'rgba(239,238,234,' + .5 * (1 - p) + ')'); }
  },
  iron_ingot(pen, t) {  // one more, and one more
    const colors = { o: '#3d3f45', w: '#ffffff', l: '#e2e4e8', m: '#b9bcc4', d: '#878b95' }, down = (at) => (1 - during(t, at - .3, at) ** 2) * -90;
    const lower = 22 * ease(during(t, .7, 1.1));
    tilted(pen, -20 * lower / 22, lower, 0, () => ingot(pen, colors, t, during(t, .2, .9) % 1), .86);
    if (t > .9) tilted(pen, 22, 22 + down(1.2), 0, () => ingot(pen, colors, t), .86);
    if (t > 1.4) tilted(pen, 1, -16 + down(1.7), 0, () => ingot(pen, colors, t, during(t, 2.1, 2.9) % 1), .86);
    for (const [at, x, y] of [[1.2, 22, 44], [1.7, 1, 6]]) bitsOff(pen, x, y, t - at, 8, ['#fff', '#ffd98a'], { up: 40, seed: at, time: .4, size: 4 });
    shine(pen, -22, -26, 24, blink(t, 2.8, 9));
  },
  torch(pen, t) {
    const on = t < .02 ? 1 : ease(during(t, .7, .9)), low = Math.sin(t * 17) * .08 + Math.sin(t * 29) * .05;
    if (on && t) glow(pen, 0, -26, 120 * (1 + low) * on, '255,160,60,' + .55 * on);
    for (const [x, y, w, h, color] of [[-7, -16, 14, 66, '#3a2412'], [-5, -14, 5, 62, '#a8743c'], [0, -14, 5, 62, '#7a4e26'], [-7, -26, 14, 11, '#241a14']]) { pen.fillStyle = color; pen.fillRect(x, y, w, h); }
    for (const [wide, tall, color] of [[20, 26, '#f0641e'], [14, 19, '#ffab3a'], [7, 11, '#fff3c0']]) { const h = tall * on * (1 + low * 2); pen.fillStyle = color; pen.fillRect(-wide / 2, -24 - h, wide, h); pen.fillRect(-wide / 4 + Math.sin(t * 13) * 2, -24 - h * 1.35, wide / 2, h * .4); }
    if (on && t > .9) for (let i = 0; i < 8; i++) { const p = (t * .9 + odd(i)) % 1; square(pen, (odd(i + 9) - .5) * 26 + Math.sin(t * 5 + i) * 5, -46 - p * 60, 5 * (1 - p), 'rgba(255,' + Math.round(200 - p * 120) + ',80,' + (1 - p) + ')'); }
  },
  elytra(pen, t) {
    const flap = t < .9 ? 0 : Math.sin((t - .9) * 7) * (1 - during(t, 2.4, 2.8)), glide = ease(during(t, 2.4, 3)), wing = ['ooo.....', 'obbooo..', 'obbbbboo', 'obabbbbo', 'obaabbbo', '.obaabbo', '.obbabdo', '..obbbdo', '..obbdo.', '...obdo.', '...oddo.', '....oo..'];
    tilted(pen, Math.sin(t * 1.8) * 16 * glide, -during(t, .9, 2.4) * 10, Math.sin(t * 1.8) * .3 * glide, () => {
      for (const side of [-1, 1]) tilted(pen, side * 2, 0, side * (-.12 - glide * .5) + side * flap * .3, () => { pen.translate(4 * CELL, 0); art(pen, wing, { o: '#2f3040', a: '#c9cce6', b: '#8d90b4', d: '#62658a' }); }, side * (.85 + flap * .25 + glide * .2), 1);
      pen.fillStyle = '#2f3040'; pen.fillRect(-4, -36, 8, 10);
    });
    if (t > 1) for (let i = 0; i < 6; i++) { const p = (t * 1.3 + odd(i)) % 1; pen.fillStyle = 'rgba(220,226,255,' + .5 * Math.sin(p * Math.PI) + ')'; pen.fillRect((odd(i + 3) - .5) * 150, -60 + p * 130, 2.5, 22); }
  },
  totem_of_undying(pen, t) {  // back from the dead
    const since = t - 1.1, big = 1 + (since > 0 ? .4 * Math.exp(-since * 1.6) * Math.min(1, since * 8) : 0);
    if (since > 0) { glow(pen, 0, 0, 130, '190,255,110,' + .5 * Math.max(0, 1 - since * .5)); for (let i = 0; i < 46; i++) { const p = Math.min(1, since / (1.2 + odd(i))), a = odd(i + 5) * 6.28, far = (1 - (1 - p) ** 3) * (60 + odd(i + 8) * 70); if (p < 1) square(pen, Math.cos(a) * far, Math.sin(a) * far + p * p * 40, 7 * (1 - p * .5), ['rgba(120,230,90,', 'rgba(255,232,110,', 'rgba(60,170,80,'][i % 3] + (1 - p) + ')'); } }
    tilted(pen, 0, 0, since > 0 && since < .6 ? Math.sin(since * 26) * .12 : 0, () => art(pen, ['...oooooo...', '..owyyyygo..', '..oyyyyygo..', '..oeeyeego..', '..oyyyyygo..', 'ooooyggoooo.', 'oywyyyyyyggo', 'oogyyrryggoo', '..oyyrrygo..', '..oyyyyggo..', '...oyyggo...', '...oyggdo...', '....oooo....'], { o: '#6b4708', y: '#f8d04a', w: '#fff4bc', g: '#dc9f28', d: '#b57a18', e: since > 0 ? '#eaffc2' : '#3f9b46', r: '#3f9b46' }), big);
  },
  netherite_ingot(pen, t) {  // heavy
    const up = ease(during(t, .8, 1.15)) * 34, drop = during(t, 1.3, 1.45), y = 10 - up * (1 - drop * drop), since = t - 1.45, hit = since > 0 && since < .3 ? Math.sin(since / .3 * Math.PI) : 0, colors = { o: '#141013', w: '#9b8a8c', l: '#5c5054', m: '#453a3e', d: '#2c2427' };
    if (since > 0) { for (const late of [0, .14]) { const p = (since - late) / .7; if (p > 0 && p < 1) { pen.fillStyle = 'rgba(255,170,90,' + .7 * (1 - p) + ')'; for (const side of [-1, 1]) pen.fillRect(side * (40 + p * 80) - 8, 34, 16, 5); } } glow(pen, 0, 24, 90, '255,100,30,' + .5 * Math.min(1, since * 4)); }
    tilted(pen, 0, y + hit * 4, 0, () => ingot(pen, colors, t, during(t, 2.3, 3.1) % 1), 1.05 + hit * .1, 1.05 - hit * .16);
    if (since > 0) for (let i = 0; i < 14; i++) { const p = (since * .7 + odd(i)) % 1; square(pen, (odd(i + 4) - .5) * 100, 38 - p * 90, 7 * (1 - p), 'rgba(' + EMBER[Math.floor(p * 2.9)] + ',' + Math.min(1, since * 2) * (1 - p) + ')'); }
  },
  experience_bottle(pen, t) {  // it breaks, and you catch what was in it
    const since = t - 1.5, wobble = t > .8 && since < 0 ? Math.sin(t * 30) * .1 * during(t, .8, 1.5) : 0;
    if (since < 0) {
      if (t) glow(pen, 0, 10, 70, '170,255,90,.35');
      tilted(pen, 0, 0, wobble, () => art(pen, ['....oooo....', '....occo....', '...oooooo...', '....owgo....', '...owggdo...', '..owyyyydo..', '.owyyxyyydo.', '.oyyxxxyydo.', '.oyyyxyyydo.', '.oyyyyyyddo.', '..oyyyyddo..', '...oooooo...'], { o: '#2b3a40', c: '#a8743c', w: '#eaffff', g: '#9fc4cc', d: '#6b8f3a', y: '#b6e84a', x: '#f3ffb4' }));
      return;
    }
    bitsOff(pen, 0, 0, since, 18, ['#eaffff', '#9fc4cc', '#b6e84a'], { wide: 90, up: 80, size: 8, time: .9 });
    for (let i = 0; i < 16; i++) { const a = odd(i) * 6.28 + since * (1.4 + odd(i + 2)), far = 20 + 46 * ease(since / .7) * (.5 + odd(i + 6) * .8), size = 8 + odd(i + 9) * 7, bright = .6 + .4 * Math.sin(t * 9 + i); square(pen, Math.cos(a) * far, Math.sin(a) * far * .8, size, 'rgba(110,200,40,' + bright + ')'); square(pen, Math.cos(a) * far, Math.sin(a) * far * .8, size * .5, 'rgba(240,255,140,' + bright + ')'); }
  },
  diamond_pickaxe(pen, t) {
    const hits = [1.2, 1.75, 2.3], n = hits.filter((at) => t > at).length, next = hits.find((at) => t < at), swing = t < .8 ? 0 : next === undefined ? -.3 * (1 - during(t, 2.3, 2.8)) : (t > next - .14 ? -.7 + 1.6 * during(t, next - .14, next) : .9 - 1.6 * ease(during(t, next - .45, next - .14))) * during(t, .8, 1);
    const stone = ease(during(t, .5, .8));
    if (stone && n < 3) tilted(pen, 56, 34, 0, () => { for (let a = 0; a < 7; a++) for (let b = 0; b < 7; b++) { const gem = [[1, 1], [2, 1], [5, 2], [4, 3], [1, 4], [2, 5], [5, 5]].some(([c, d]) => c === a && d === b); pen.fillStyle = odd(a * 7 + b) < n * .2 ? '#1b1b1d' : gem ? '#7ff0e6' : odd(a + b * 9) > .5 ? '#77787c' : '#66676b'; pen.fillRect((a - 3.5) * CELL, (b - 3.5) * CELL, CELL + .7, CELL + .7); } }, stone);
    if (n === 3) { bitsOff(pen, 56, 34, t - 2.3, 20, ['#77787c', '#66676b', '#7ff0e6'], { wide: 80, size: 9, time: .9 }); tilted(pen, 56, 30 + Math.sin(t * 4) * 4, 0, () => BLOCK_GIFTS.diamond(pen, 0), .34 * ease(during(t, 2.3, 2.6))); }
    hits.slice(0, 2).forEach((at, i) => bitsOff(pen, 40, 20, t - at, 10, ['#77787c', '#a0a1a5'], { seed: i, time: .5, size: 6 }));
    tilted(pen, -16, 26, swing, () => { pen.translate(16, -26); art(pen, ['....ooooo...', '...owbbbcoo.', '....ooobbcso', '.......osbdo', '......ohsobo', '.....ohmo.oco', '....ohmo..odo', '...ohmo...odo', '..ohmo.....o', '.ohmo.......', 'ohmo........', 'ooo.........'], { o: '#123c42', w: '#e2fffb', b: '#7ff0e6', c: '#46cfc8', d: '#259a9b', s: '#8a5a2c', h: '#a8743c', m: '#6b4522' }); });
  },
  cake(pen, t) {
    const eaten = [1.2, 1.75, 2.3].filter((at) => t > at).length, right = 48 - eaten * 20, wide = right + 48;
    const layer = (y, h, color, x = -48, w = wide) => { pen.fillStyle = color; pen.fillRect(x, y, w, h); };
    layer(-22, 58, '#4a2a14'); layer(-19, 52, '#c07a3e', -45, wide - 6); layer(5, 6, '#a4322c', -45, wide - 6); layer(-19, 15, '#fff6ea', -45, wide - 6);
    for (let i = 0; i < 8; i++) if (-45 + i * 12 + 7 < right) layer(-5, 5 + (i % 3) * 4, '#fff6ea', -45 + i * 12, 7);
    if (eaten) { layer(-19, 52, '#e0a566', right - 5, 4); layer(5, 6, '#d8463c', right - 5, 4); }
    [-36, -16, 4, 24].forEach((x, i) => { if (x + 14 < right) { layer(-32 - (i % 2) * 2, 13, '#8f1d1d', x, 13); layer(-30 - (i % 2) * 2, 9, '#e0382f', x + 2, 9); layer(-30 - (i % 2) * 2, 3, '#ffb0a4', x + 3, 3); } });
    [1.2, 1.75, 2.3].forEach((at, i) => bitsOff(pen, 38 - i * 20, 0, t - at, 12, ['#c07a3e', '#fff6ea', '#e0382f'], { seed: i, time: .7, size: 6 }));
  },
};

// ---------- Zomboid: solid shapes with the fire behind them ----------

const STEEL = '#a9b0b5', IRON = '#5d6468', WOOD = '#8f5e2f', COAL = '#24201d', BLOOD = '#a83226';
function solid(pen, color, points, rim = '#ffb066') {
  for (const [paint, off] of [[rim, -1.6], [color, 0]]) { pen.fillStyle = paint; pen.beginPath(); points.forEach(([x, y], i) => pen[i ? 'lineTo' : 'moveTo'](x + off, y + off)); pen.closePath(); pen.fill(); }
}
const slab = (pen, color, x, y, w, h, rim) => solid(pen, color, [[x, y], [x + w, y], [x + w, y + h], [x, y + h]], rim);
// Up slowly, down fast: how far a swing is, from 0 (at rest) over -1 (behind you) to 1 (where it lands)
const swung = (t, at) => (t < at - .55 || t > at + .6 ? 0 : t < at - .12 ? -ease(during(t, at - .55, at - .12)) : t < at ? -1 + 2 * during(t, at - .12, at) ** 2 : 1 - ease(during(t, at + .15, at + .6)));
function muzzle(pen, x, y, since, size) { if (since < 0 || since > .13) return; const s = size * (1 - since * 4); glow(pen, x, y, s * 2.4, '255,190,90,.7'); pen.fillStyle = '#ffe9b0'; pen.beginPath(); for (let i = 0; i < 12; i++) { const r = i % 2 ? s * .35 : s * (i % 4 ? .7 : 1.1), a = i * Math.PI / 6; pen[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * r, y + Math.sin(a) * r); } pen.fill(); }
// Something that jumps out of a box: up, over, and gone
function popped(pen, count, t, from, draw, every = .16) { for (let i = 0; i < count; i++) { const since = t - from - i * every; if (since > 0 && since < 1.3) { const side = (i % 2 ? 1 : -1) * (14 + odd(i) * 40); tilted(pen, (odd(i + 3) - .5) * 40 + side * since, -14 - (150 + odd(i + 7) * 40) * since + 170 * since * since, since * (4 + odd(i + 5) * 5) * Math.sign(side), draw); } } }
function round9(pen) { slab(pen, '#d9a441', -4, -4, 8, 15); pen.fillStyle = '#b8653a'; pen.beginPath(); pen.moveTo(-4, -4); pen.quadraticCurveTo(-3.6, -13, 0, -13); pen.quadraticCurveTo(3.6, -13, 4, -4); pen.fill(); }
function shell(pen) { slab(pen, '#b8332a', -5, -14, 10, 20); slab(pen, '#d9a441', -5.6, 6, 11.2, 8); }
function carton(pen, t, color, label, word) {
  const open = ease(during(t, .9, 1.15));
  slab(pen, COAL, -34, -10, 68, 8); slab(pen, color, -36, -4, 72, 40); pen.fillStyle = label; pen.fillRect(-36, 8, 72, 16);
  pen.fillStyle = '#fff'; pen.font = '700 12px "Inter Tight",sans-serif'; pen.textAlign = 'center'; pen.fillText(word, 0, 20.5);
  tilted(pen, -36, -4, -open * 2.1, () => slab(pen, color, 0, -12, 72, 12));
}
const TOWN_GIFTS = {
  'Base.Axe'(pen, t) {  // and there's a log for it
    const hit = 1.55, s = swung(t, hit), log = ease(during(t, .5, .85)), split = ease(during(t, hit, hit + .35));
    if (log) for (const side of [-1, 1]) tilted(pen, 46 + side * split * 20, 50, side * split * .7, () => { slab(pen, '#6f4824', side < 0 ? -14 : 0, -34 * log, 14, 34 * log); pen.fillStyle = '#d8a868'; pen.fillRect(side < 0 ? -14 : 0, -34 * log, 14, 5); if (split) pen.fillRect(side < 0 ? -3 : 0, -34, 3, 34); });
    bitsOff(pen, 46, 18, t - hit, 14, ['#d8a868', '#8f5e2f'], { size: 5, time: .7 });
    tilted(pen, -22, 44, .1 + s * (s < 0 ? .75 : .62), () => { slab(pen, WOOD, -4, -88, 8, 92); solid(pen, BLOOD, [[-9, -90], [10, -92], [16, -88], [16, -70], [10, -68], [-9, -70]]); solid(pen, STEEL, [[16, -90], [34, -98], [38, -80], [34, -60], [16, -69]]); pen.fillStyle = '#eef2f4'; pen.fillRect(34, -92, 2.4, 26); });
  },
  'Base.Sledgehammer'(pen, t) {
    const hit = 1.6, s = swung(t, hit), since = t - hit;
    if (since > 0) { const far = Math.min(1, since / .12), fade = 1 - ease(during(since, 1, 1.7)); pen.strokeStyle = 'rgba(255,190,120,' + fade + ')'; pen.lineWidth = 2.4; pen.beginPath(); for (let i = 0; i < 7; i++) { const a = Math.PI + i * Math.PI / 6; let x = 52, y = 46; pen.moveTo(x, y); for (let n = 0; n < 3; n++) { x += Math.cos(a) * 15 * far + (odd(i * 3 + n) - .5) * 12; y += -Math.sin(a) * -7 * far * (n ? .4 : .1) + 2; pen.lineTo(x, y); } } pen.stroke(); }
    if (since > 0 && since < .5) { pen.strokeStyle = 'rgba(255,220,170,' + (1 - since * 2) + ')'; pen.lineWidth = 3; pen.beginPath(); pen.ellipse(52, 46, 20 + since * 150, 5 + since * 30, 0, 0, 7); pen.stroke(); }
    bitsOff(pen, 52, 44, since, 18, ['#8a8580', '#5a5550', '#ffb066'], { wide: 100, up: 130, size: 7, time: .9 });
    tilted(pen, -30, 44, .15 + s * (s < 0 ? .7 : 1.05), () => { slab(pen, WOOD, -4, -84, 8, 88); slab(pen, IRON, -24, -102, 48, 24); pen.fillStyle = '#8d9599'; pen.fillRect(-24, -102, 48, 5); pen.fillStyle = '#3f4548'; pen.fillRect(-24, -102, 6, 24); pen.fillRect(18, -102, 6, 24); });
  },
  'Base.Katana'(pen, t) {
    const cuts = [1.3, 2.1], blade = () => { solid(pen, '#dfe5e8', [[-2.6, 14], [-3.4, -40], [1, -72], [4, -40], [3, 14]], '#fff'); pen.fillStyle = '#8f989d'; pen.fillRect(.6, -52, 1.6, 66); slab(pen, '#d9a441', -9, 13, 18, 4); slab(pen, COAL, -3.4, 17, 7, 34); pen.fillStyle = BLOOD; for (let i = 0; i < 4; i++) pen.fillRect(-3.4, 20 + i * 8, 7, 3); };
    let angle = .5;
    cuts.forEach((at, i) => { const way = i ? -1 : 1, p = during(t, at - .12, at); if (t > at - .5) angle = way * (1.5 - 3 * p * p) * ease(during(t, at - .5, at - .15)) + angle * (1 - ease(during(t, at - .5, at - .15))); });
    angle += (.5 - angle) * ease(during(t, 2.5, 3));
    cuts.forEach((at, i) => { const since = t - at + .06, fade = 1 - since / .5; if (since < 0 || fade < 0) return; pen.save(); pen.rotate(-Math.PI / 2); pen.scale(1, i ? -1 : 1); pen.fillStyle = 'rgba(255,240,214,' + fade * .85 + ')'; pen.beginPath(); pen.arc(0, 0, 80, -1.5, 1.5); pen.arc(-16, 0, 74, 1.35, -1.35, true); pen.fill(); pen.restore(); });
    tilted(pen, 0, 0, angle, blade, 1.02);
  },
  'Base.Pistol'(pen, t) {
    const shots = [1.2, 1.8, 2.4], last = shots.filter((at) => t > at).at(-1), since = last ? t - last : 9, kick = since < .3 ? Math.exp(-since * 12) : 0;
    tilted(pen, -10 - kick * 9, 0, -kick * .32, () => {
      slab(pen, '#33302d', -26, -4, 60, 11); solid(pen, '#2a2725', [[-28, 2], [-6, 2], [-13, 42], [-36, 42]]); pen.fillStyle = '#4a4541'; for (let i = 0; i < 4; i++) pen.fillRect(-27 - i * 2.2, 12 + i * 7, 14, 2.4);
      pen.strokeStyle = '#2a2725'; pen.lineWidth = 3.4; pen.beginPath(); pen.arc(3, 9, 8, 0, Math.PI); pen.stroke(); pen.fillStyle = '#2a2725'; pen.fillRect(1, 6, 2.6, 7);
      slab(pen, '#57524d', -30 - kick * 14, -20, 72, 15); pen.fillStyle = '#3a3632'; for (let i = 0; i < 4; i++) pen.fillRect(-26 + i * 4 - kick * 14, -18, 2, 11); pen.fillStyle = '#1b1816'; pen.fillRect(2 - kick * 14, -18, 15, 5); pen.fillRect(36 - kick * 14, -24, 4, 4);
      muzzle(pen, 52, -13, since, 24);
    });
    shots.forEach((at, i) => { const s = t - at; if (s > 0 && s < .9) tilted(pen, 2 - s * 70 - i * 4, -20 - 110 * s + 210 * s * s, s * 16, () => slab(pen, '#d9a441', -5, -2.4, 10, 4.8)); });
  },
  'Base.Bullets9mmBox'(pen, t) { popped(pen, 9, t, 1.15, () => round9(pen)); if (t < 1.2) for (let i = 0; i < 5; i++) tilted(pen, -24 + i * 12, -8, 0, () => round9(pen), t > 1 ? 1 : 0.01); carton(pen, t, '#4c5b3c', BLOOD, '9 MM'); },
  'Base.ShotgunShellsBox'(pen, t) { popped(pen, 7, t, 1.15, () => shell(pen), .2); carton(pen, t, '#8a2f24', COAL, '12 GAUGE'); },
  'Base.Shotgun'(pen, t) {
    const shots = [1.5, 2.6], last = shots.filter((at) => t > at).at(-1), since = last ? t - last : 9, kick = since < .5 ? Math.exp(-since * 8) : 0, pump = [1, 2.1].reduce((sum, at) => sum + Math.sin(during(t, at, at + .34) * Math.PI), 0);
    tilted(pen, -kick * 15, 0, -.12 - kick * .2, () => {
      solid(pen, WOOD, [[-74, -4], [-40, -8], [-20, -7], [-20, 5], [-38, 6], [-70, 19], [-77, 17]]); slab(pen, '#3d3936', -22, -10, 32, 16); slab(pen, '#57524d', 8, -9, 66, 5.4); slab(pen, '#3d3936', 8, -2, 54, 5);
      slab(pen, '#a56c36', 22 - pump * 17, -5, 26, 11); pen.fillStyle = '#6f4824'; for (let i = 0; i < 4; i++) pen.fillRect(26 - pump * 17 + i * 5.4, -4, 2, 9);
      pen.strokeStyle = '#3d3936'; pen.lineWidth = 3; pen.beginPath(); pen.arc(-10, 7, 7, 0, Math.PI); pen.stroke();
      muzzle(pen, 86, -6, since, 38);
    });
    if (last) bitsOff(pen, 80, -14, since, 12, ['#ffe9b0', '#ffb066'], { wide: 110, up: 30, fall: 60, size: 3, time: .45, seed: last });
    { const s = t - 2.24; if (s > 0 && s < 1) tilted(pen, -6 - s * 40, -12 - 130 * s + 200 * s * s, s * 11, () => shell(pen), .8); }
  },
  'Base.Bag_ALICEpack'(pen, t) {  // everything goes in
    const fits = [1.1, 1.5, 1.9, 2.3], gulp = fits.reduce((sum, at) => sum + Math.sin(during(t, at, at + .26) * Math.PI), 0), flap = ease(during(t, .7, .95)) * (1 - ease(during(t, 2.6, 2.8)));
    fits.forEach((at, i) => { const p = during(t, at - .6, at); if (p > 0 && p < 1) tilted(pen, (i % 2 ? 80 : -80) * (1 - p), -40 - Math.sin(p * Math.PI * .9) * 50 + p * 10, p * 7, () => [() => slab(pen, STEEL, -7, -9, 14, 18), () => slab(pen, BLOOD, -9, -7, 18, 14), () => slab(pen, '#d9a441', -5, -10, 10, 20), () => slab(pen, '#e8e4da', -8, -8, 16, 16)][i]()); });
    tilted(pen, 0, 46, 0, () => {
      slab(pen, COAL, -40, -66, 8, 56); slab(pen, COAL, 32, -66, 8, 56);
      solid(pen, '#4f5a38', [[-32, 0], [-36, -30], [-32, -74], [-24, -82], [24, -82], [32, -74], [36, -30], [32, 0]]);
      for (const x of [-34, 12]) { slab(pen, '#434d30', x, -30, 22, 24); pen.fillStyle = '#5f6b45'; pen.fillRect(x, -30, 22, 8); } slab(pen, '#434d30', -9, -32, 18, 27); pen.fillStyle = '#5f6b45'; pen.fillRect(-9, -32, 18, 9);
      tilted(pen, 0, -82, 0, () => { solid(pen, '#5f6b45', [[-30, 0], [30, 0], [34, 36], [-34, 36]]); for (const x of [-18, 14]) { pen.fillStyle = COAL; pen.fillRect(x, 4, 4, 38); pen.fillStyle = '#d9a441'; pen.fillRect(x - 1.5, 30, 7, 6); } }, 1, 1 - flap * 1.5);
    }, 1 + gulp * .09, 1 - gulp * .1);
  },
  'Base.FirstAidKit'(pen, t) {
    const beats = [1.2, 1.8, 2.4, 3], beat = beats.reduce((sum, at) => sum + Math.sin(during(t, at, at + .24) * Math.PI), 0);
    if (t > .8) {  // it's still there
      const upto = during(t, .8, 3.2) * 200 - 100, wave = (x) => { const p = ((x + 100) % 50) / 50; return p < .3 ? 0 : p < .36 ? -8 : p < .42 ? 34 : p < .5 ? -44 : p < .56 ? 16 : 0; };
      pen.strokeStyle = 'rgba(255,110,90,' + (1 - during(t, 3.2, 3.8)) + ')'; pen.lineWidth = 3; pen.lineJoin = 'round'; pen.beginPath(); for (let x = -100; x <= upto; x += 2) pen[x > -100 ? 'lineTo' : 'moveTo'](x, wave(x)); pen.stroke();
    }
    tilted(pen, 0, 4, 0, () => { pen.strokeStyle = '#d8d4ca'; pen.lineWidth = 5; pen.strokeRect(-13, -40, 26, 14); slab(pen, '#b3352a', -44, -30, 88, 62); pen.fillStyle = '#8d271e'; pen.fillRect(-44, 14, 88, 3); pen.fillStyle = '#d8d4ca'; pen.fillRect(-28, 11, 9, 9); pen.fillRect(19, 11, 9, 9); tilted(pen, 0, -4, 0, () => { pen.fillStyle = '#fff'; pen.fillRect(-5, -16, 10, 32); pen.fillRect(-16, -5, 32, 10); }, 1 + beat * .28); }, 1 + beat * .04);
  },
  'Base.TinnedBeans'(pen, t) {
    const open = ease(during(t, .9, 1.2));
    popped(pen, 14, t, 1.15, () => { pen.fillStyle = '#c4562a'; pen.beginPath(); pen.ellipse(0, 0, 7, 4.6, 0, 0, 7); pen.fill(); pen.fillStyle = '#f0a070'; pen.fillRect(-3, -2.6, 3, 1.6); }, .12);
    pen.fillStyle = '#7a2c14'; pen.beginPath(); pen.ellipse(0, -30, 28, 7, 0, 0, 7); pen.fill();
    solid(pen, STEEL, [[-30, -30], [-26, -26], [0, -23], [26, -26], [30, -30], [30, 40], [15, 45], [-15, 45], [-30, 40]]);
    solid(pen, '#c23f2c', [[-30, -16], [0, -10], [30, -16], [30, 30], [0, 36], [-30, 30]], '#c23f2c'); pen.fillStyle = '#f3dcae'; pen.beginPath(); pen.ellipse(0, 11, 19, 13, 0, 0, 7); pen.fill();
    pen.fillStyle = '#a34422'; for (const [x, y, a] of [[-7, 9, .4], [5, 7, -.5], [0, 15, .1]]) { pen.beginPath(); pen.ellipse(x, y, 6, 4, a, 0, 7); pen.fill(); }
    tilted(pen, -29, -31, -open * 1.9, () => { pen.fillStyle = '#ffb066'; pen.beginPath(); pen.ellipse(29, -1, 30, 7.4, 0, 0, 7); pen.fill(); pen.fillStyle = '#c5ccd0'; pen.beginPath(); pen.ellipse(29, 0, 29, 7, 0, 0, 7); pen.fill(); pen.strokeStyle = '#7d858a'; pen.lineWidth = 2; pen.beginPath(); pen.ellipse(29, 0, 21, 4.6, 0, 0, 7); pen.stroke(); });
  },
  'Base.PetrolCan'(pen, t) {
    const tip = ease(during(t, .8, 1.2)) * (1 - ease(during(t, 2.9, 3.3))), glug = tip > .9 ? Math.sin(t * 15) * .03 : 0, pool = ease(during(t, 1.3, 3));
    if (pool) { pen.fillStyle = 'rgba(214,150,60,.55)'; pen.beginPath(); pen.ellipse(66, 50, 32 * pool, 6 * pool, 0, 0, 7); pen.fill(); }
    if (t > 1.1 && t < 3.1) for (let i = 0; i < 7; i++) { const p = (t * 1.8 + i / 7) % 1; pen.fillStyle = '#e8a94a'; pen.beginPath(); pen.ellipse(60 + p * 6, -14 + p * p * 62, 2.8, 5.4, 0, 0, 7); pen.fill(); }
    tilted(pen, -8, 10, tip * .8 + glug, () => {
      solid(pen, '#b3352a', [[-32, -20], [-22, -32], [16, -32], [32, -16], [32, 40], [-32, 40]]); pen.strokeStyle = '#7d221a'; pen.lineWidth = 4; pen.beginPath(); pen.moveTo(-20, -8); pen.lineTo(20, 28); pen.moveTo(20, -8); pen.lineTo(-20, 28); pen.stroke();
      pen.strokeStyle = '#b3352a'; pen.lineWidth = 6; pen.beginPath(); pen.moveTo(-20, -32); pen.lineTo(-16, -43); pen.lineTo(8, -43); pen.lineTo(12, -32); pen.stroke();
      solid(pen, '#d9a441', [[18, -28], [26, -20], [54, -44], [49, -50]]);
    });
  },
  'Base.Generator'(pen, t) {
    const on = t > 1.5, pulls = [.9, 1.2, 1.5], pull = pulls.reduce((sum, at) => sum + Math.sin(during(t, at - .1, at + .12) * Math.PI), 0), shake = on ? [Math.sin(t * 70) * 1.4, Math.cos(t * 83) * 1.1] : [pull * 2, 0], lamp = on ? Math.min(1, (t - 1.5) * 3) * (t < 1.9 && Math.sin(t * 40) < 0 ? .6 : 1) : 0;
    if (on) for (let i = 0; i < 5; i++) { const p = ((t - 1.5) * .8 + i / 5) % 1; if (t - 1.5 > p / .8) puff(pen, -52 - p * 34, -6 - p * 46, 9 + p * 18, '150,142,134,' + .45 * (1 - p)); }
    pen.strokeStyle = COAL; pen.lineWidth = 3; pen.beginPath(); pen.moveTo(34, 16); pen.bezierCurveTo(74, 30, 78, -10, 66, -34); pen.stroke();  // and there's light
    if (lamp) glow(pen, 66, -46, 74, '255,214,130,' + .75 * lamp);
    pen.fillStyle = lamp ? '#fff0c4' : '#6b655c'; pen.beginPath(); pen.arc(66, -47, 10, 0, 7); pen.fill(); slab(pen, IRON, 61, -39, 10, 7);
    tilted(pen, ...shake, 0, () => {
      slab(pen, BLOOD, -42, -32, 78, 24); pen.fillStyle = '#d8d4ca'; pen.fillRect(-8, -26, 24, 6); slab(pen, IRON, -40, -8, 40, 40); pen.fillStyle = '#3f4548'; for (let i = 0; i < 5; i++) pen.fillRect(-36, -3 + i * 7, 26, 3); slab(pen, '#3d3936', 0, -8, 36, 40);
      pen.fillStyle = on ? '#8fe36b' : '#6b2a22'; pen.fillRect(6, 0, 7, 7); pen.fillStyle = '#d8d4ca'; pen.fillRect(18, 2, 11, 11); pen.fillRect(18, 17, 11, 9);
      pen.strokeStyle = COAL; pen.lineWidth = 5; pen.strokeRect(-46, -36, 86, 72); slab(pen, COAL, -56, -6, 14, 8);
      if (pull) { pen.strokeStyle = '#d8d4ca'; pen.lineWidth = 2; pen.beginPath(); pen.moveTo(-22, 12); pen.lineTo(-22 - pull * 40, 12 - pull * 20); pen.stroke(); slab(pen, COAL, -27 - pull * 40, 7 - pull * 20, 6, 11); }
    });
  },
};

const GIFTS = { zomboid: TOWN_GIFTS, minecraft: BLOCK_GIFTS };
// The item over the open box, or nothing if we have no drawing of it. "since" counts from when the box opens; it's up there after 0.6 seconds.
function gift(pen, what, x, y, size, since) {
  const draw = GIFTS[gameOf()][what], up = ease(since / .6);
  if (!draw || up <= 0) return;
  pen.save();
  pen.translate(x, y + (1 - up) * size * .9 + Math.sin(since * 2.4) * size * .025);
  pen.scale(size / 100 * (.3 + up * .7), size / 100 * (.3 + up * .7));
  draw(pen, Math.max(.01, since - .2));
  pen.restore();
}
// A small still one, for in the list
function giftIcon(what) {
  const draw = GIFTS[gameOf()][what];
  if (!draw) return null;
  const canvas = make('canvas', 'gift'), pen = canvas.getContext('2d');
  canvas.width = canvas.height = 84;
  canvas.setAttribute('aria-hidden', 'true');
  pen.translate(42, 42);
  pen.scale(.64, .64);
  draw(pen, 0);
  return canvas;
}
