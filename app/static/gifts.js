'use strict';
// What comes out of the box when the owner gives someone one of the items the actions window starts with: each has a drawing of its own, and something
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
function art(pen, rows, colors, each, cell = CELL) {
  const wide = Math.max(...rows.map((row) => row.length));
  rows.forEach((row, y) => { for (let x = 0; x < row.length; x++) { let color = colors[row[x]]; if (color && each) color = each(x, y, color); if (color) { pen.fillStyle = color; pen.fillRect((x - wide / 2) * cell, (y - rows.length / 2) * cell, cell + .7, cell + .7); } } });
}
function shine(pen, x, y, size, strong) { if (strong <= 0) return; pen.fillStyle = 'rgba(255,255,255,' + strong + ')'; for (const [w, h] of [[1, .24], [.24, 1], [.5, .5]]) pen.fillRect(x - size * w / 2, y - size * h / 2, size * w, size * h); }
const blink = (t, late, every = 1.6) => { const p = ((t - late) % every + every) % every; return t > late && p < .5 ? Math.sin(p / .5 * Math.PI) : 0; };
// Something that lies on the ground there turns around, and it's as thick as one square.
function spun(pen, angle, draw) {
  const wide = Math.cos(angle), deep = Math.sin(angle) * CELL;
  for (let i = 0; i < 5; i++) { pen.save(); pen.translate((i / 4 - .5) * deep, 0); pen.scale(Math.abs(wide) < .03 ? .03 : wide, 1); draw(); pen.restore(); }
}
// A block, seen from a corner. Each side is a grid of its own: paint(a, b) gives the color of a square, a to the right and b down.
function cube(pen, size, paint, n = 8) {
  const w = size * .87, h = size * .5;
  for (const [side, dark, ax, ay, bx, by, x, y] of [['top', 0, w / n, h / n, -w / n, h / n, 0, -h * 2], ['left', .22, w / n, h / n, 0, size / n, -w, -h], ['right', .42, w / n, -h / n, 0, size / n, 0, 0]]) {
    pen.save(); pen.transform(ax, ay, bx, by, x, y);
    for (let a = 0; a < n; a++) for (let b = 0; b < n; b++) { const color = paint(a, b, side); if (color) { pen.fillStyle = color; pen.fillRect(a, b, 1.1, 1.1); } }
    if (dark) { pen.fillStyle = 'rgba(0,0,0,' + dark + ')'; pen.fillRect(0, 0, n, n); }
    pen.restore();
  }
}
// Eating it, the way you do there: it goes up and down in front of you, with crumbs, and then it's gone. What it gave you is counted under it.
function eaten(pen, t, draw, crumbs, count) {
  const gone = 2.3, p = during(t, 1, 1.15) * (t < gone), left = 1 - ease(during(t, gone, gone + .12));
  if (left > 0) tilted(pen, 0, Math.sin(t * 24) * 4 * p, -.08 * p, draw, left);
  for (let i = 0; i < 6; i++) bitsOff(pen, (odd(i) - .5) * 24, 14, t - 1.1 - i * .2, 7, crumbs, { seed: i, time: .55, size: 7, wide: 90, up: 40, fall: 260 });
  if (t > gone) for (let i = 0; i < 5; i++) { const at = t - gone - .1 - i * .1, big = at < 0 ? 0 : 1 + .35 * Math.sin(Math.min(1, at / .22) * Math.PI); if (big) tilted(pen, (i - 2) * 33, 0, 0, count, big); }
}
const HEART = ['.oo.oo.', 'oyyoyyo', 'oywyyyo', 'oyyyygo', '.oyygo.', '..ogo..', '...o...'];
const DRUMSTICK = ['..ooo..', '.obabo.', 'obabbbo', 'obbbbdo', '.obbdo.', '..oowo.', '....owo', '.....o.'];
// A bar of metal: its top, its long side and its end, put on the grid. The edges between them catch the light, and what's on the outside is the outline.
const INGOT = (() => {
  const top = [[1, 5.6], [9.6, 1], [15.2, 3.2], [6.4, 8]], side = [[6.4, 8], [15.2, 3.2], [14.6, 7.2], [6.2, 12]], end = [[1, 5.6], [6.4, 8], [6.2, 12], [1.4, 9.4]];
  const inside = (all, x, y) => all.every(([a, b], i) => { const [c, d] = all[(i + 1) % all.length]; return (c - a) * (y - b) - (d - b) * (x - a) >= -.2; });
  const near = ([a, b], [c, d], x, y) => { const p = Math.max(0, Math.min(1, ((x - a) * (c - a) + (y - b) * (d - b)) / ((c - a) ** 2 + (d - b) ** 2))); return Math.hypot(a + (c - a) * p - x, b + (d - b) * p - y) < .55; };
  const at = (x, y) => (!inside(top, x, y) && !inside(end, x, y) && !inside(side, x, y) ? '' : near(end[0], end[1], x, y) || near(side[0], side[1], x, y) ? 'w' : inside(top, x, y) ? (near(top[0], top[1], x, y - .7) ? 'k' : 'l') : inside(end, x, y) ? 'm' : inside(side, x, y) ? (y - 12 > -(x - 6.2) * .57 - 1.4 ? 'e' : 'd') : '');
  const has = (x, y) => at(x + .5, y + .5);
  return Array.from({ length: 14 }, (_, y) => Array.from({ length: 17 }, (_, x) => has(x, y) || (has(x - 1, y) || has(x + 1, y) || has(x, y - 1) || has(x, y + 1) ? 'o' : '.')).join(''));
})();
const ingot = (pen, colors, gleam) => art(pen, INGOT, colors, (x, y, color) => (gleam && Math.abs(x + y - gleam * 32 + 3) < 1.6 && color !== colors.o ? '#fff' : color), 5.9);
// A cut stone, from its facets, the same way
const GEM = (() => {
  const facets = [['a', [4.6, 1], [9.4, 1], [9.6, 5.4], [4.4, 5.4]], ['w', [4.6, 1], [4.4, 5.4], [1, 5.2], [1, 4.4]], ['c', [9.4, 1], [13, 4.4], [13, 5.2], [9.6, 5.4]], ['b', [1, 5.2], [4.4, 5.4], [5.6, 13], [5, 13], [1, 8.6]], ['c', [4.4, 5.4], [9.6, 5.4], [8.4, 13], [5.6, 13]], ['e', [9.6, 5.4], [13, 5.2], [13, 8.6], [9, 13], [8.4, 13]]];
  const at = (x, y) => (facets.find(([, ...all]) => [1, -1].some((way) => all.every(([a, b], i) => { const [c, d] = all[(i + 1) % all.length]; return ((c - a) * (y - b) - (d - b) * (x - a)) * way >= -.1; }))) || [''])[0];
  const has = (x, y) => { const color = at(x + .5, y + .5); return color === 'a' && x - y > 4 ? 'w' : color === 'a' && y > 3 ? 'b' : color === 'c' && x > 9 && y > 3 ? 'd' : color === 'c' && x < 10 && y > 5 && x + y > 15 ? 'd' : color === 'b' && y > 9 ? 'c' : color === 'e' && x + y > 20 ? 'f' : color; };
  return Array.from({ length: 14 }, (_, y) => Array.from({ length: 14 }, (_, x) => has(x, y) || (has(x - 1, y) || has(x + 1, y) || has(x, y - 1) || has(x, y + 1) ? 'o' : '.')).join(''));
})();
const STONES = (a, b) => ['#6f7074', '#7c7d81', '#67686c', '#84858a'][Math.floor(odd(a * 7 + b * 3) * 4)];

const BLOCK_GIFTS = {
  diamond(pen, t) {
    spun(pen, t < 1 ? 0 : (t - 1) * 2.4 * ease(during(t, 1, 1.5)), () => art(pen, GEM, { o: '#0f5a63', w: '#ffffff', a: '#c9fff6', b: '#8ff5e8', c: '#4fe3d2', d: '#25bdb1', e: '#158c90', f: '#0f6f77' }));
    for (const [x, y, late] of [[-22, -20, .5], [24, 6, 1.3], [-4, 28, 2.1], [16, -32, 2.9]]) shine(pen, x, y, 20, blink(t, late, 2.6) * .9);
  },
  golden_apple(pen, t) {
    const shines = during(t, .2, .95) % 1;
    eaten(pen, t, () => art(pen, ['........ss....', '.......st.....', '..oooo.s.ooo..', '.oyyyyoooyygo.', 'oywwyyyyyyyygo', 'oywwyyyyyyyggo', 'oywyyyyyyyyggo', 'oyyyyyyyyyyggo', 'oyyyyyyyyygggo', 'oyyyyyyyyygggo', '.oyyyyyyygggo.', '.ogyyyyygggdo.', '..oggyygggdo..', '...oggoogdo...', '....oo..oo....'],
      { o: '#8a4a08', y: '#f9dc42', w: '#fffde0', g: '#e6a91c', d: '#bb760f', s: '#6b3410', t: '#93511c' }, (x, y, color) => (shines && Math.abs(x + y - shines * 34 + 4) < 1.3 && !/8a4a|6b34|9351/.test(color) ? '#fffde0' : color), 5.9),
      ['#f9dc42', '#e6a91c', '#fffde0'], () => art(pen, HEART, { o: '#3a2604', y: '#f2c62e', w: '#fff7cf', g: '#c78f12' }, null, 3.9));
  },
  ender_pearl(pen, t) {  // you throw it, and you're where it lands
    const pearl = () => { for (let a = 0; a < 12; a++) for (let b = 0; b < 12; b++) { const far = Math.hypot(a - 5.5, b - 5.5), lit = Math.hypot(a - 3.6, b - 3.4); if (far > 6) continue; pen.fillStyle = far > 5.1 ? '#062e2c' : lit < 1.3 ? '#d6fff2' : lit < 2.8 ? '#4fd0ae' : far < 2.2 ? '#0a3b3c' : lit < 5.4 ? '#1d8f7c' : '#12625c'; pen.fillRect((a - 6) * CELL, (b - 6) * CELL, CELL + .7, CELL + .7); } };
    const throws = 1.35, lands = 2.15, p = during(t, throws, lands), hold = ease(during(t, .8, 1.15)), floor = 48, from = [-52, 14], to = [70, floor - 6];
    if (hold) { pen.fillStyle = 'rgba(217,120,42,' + .7 * hold + ')'; pen.fillRect(-94, floor, 188, 2); }
    if (hold && t < lands) blocky(pen, { kind: 'person', x: -70, y: floor, tall: 52 * hold, step: t > throws ? 1.2 : 1.57, way: 1, color: '#33251a' });
    if (t > lands) blocky(pen, { kind: 'person', x: 70, y: floor, tall: 52, step: 1.57 + Math.max(0, .5 - (t - lands)) * 2, way: 1, color: '#33251a' });
    if (p < 1) { const x = p ? from[0] + (to[0] - from[0]) * p : from[0] * hold, y = p ? from[1] + (to[1] - from[1]) * p - Math.sin(p * Math.PI) * 74 : from[1] * hold; tilted(pen, x, y, 0, pearl, 1 - .78 * hold); }
    [[-70, lands], [70, lands]].forEach(([x, at], i) => { for (let n = 0; n < 22; n++) { const since = (t - at) / (.6 + odd(n) * .6); if (since > 0 && since < 1) square(pen, x + (odd(n + i * 40) - .5) * 44, floor - odd(n + 9 + i * 40) * 58 - since * 12, 5 * (1 - since), ['#c77dff', '#8a3ee0', '#6b2bc4'][n % 3]); } });
  },
  cooked_beef(pen, t) {
    eaten(pen, t, () => art(pen, ['........oooo..', '.......offabo.', '......ofabcbeo', '.....ofbabbceo', '...oofabcbabeo', '..ofabbabbcbeo', '.ofbabcbbabceo', 'ofabbbabcbceo.', 'ofbcbabbabeeo.', 'oabbabcbceeo..', '.oabbcbceeo...', '..oeeeeeoo....', '...ooooo......'], { o: '#2a120c', f: '#d49a72', a: '#ad6b4b', b: '#8c4b34', c: '#6c3626', e: '#44211a' }),
      ['#8c4b34', '#ad6b4b', '#44211a'], () => art(pen, DRUMSTICK, { o: '#2b1608', b: '#b5713a', a: '#dda066', d: '#8a4f24', w: '#f2ead8' }, null, 3.7));
    if (t > .1 && t < 1) for (let i = 0; i < 3; i++) { const p = (t * .8 + i / 3) % 1; square(pen, -14 + i * 15 + Math.sin(t * 4 + i) * 3, -40 - p * 22, 5, 'rgba(239,238,234,' + .35 * (1 - p) + ')'); }
  },
  iron_ingot(pen, t) {  // nine of them make a block
    const colors = { o: '#3f4045', w: '#ffffff', k: '#eeeef0', l: '#d6d7da', m: '#aeb0b6', d: '#8b8d94', e: '#6c6e75' }, grid = ease(during(t, .9, 1.15)), made = 2.35, slot = 31;
    if (t < made) {
      if (grid) { pen.globalAlpha = grid; for (let i = 0; i < 9; i++) { const x = (i % 3 - 1) * slot, y = (Math.floor(i / 3) - 1) * slot; square(pen, x, y, slot - 2, '#4a4541'); square(pen, x + 1, y + 1, slot - 5, '#2a2725'); } pen.globalAlpha = 1; }
      tilted(pen, 0, 0, 0, () => ingot(pen, colors, during(t, .2, .9) % 1), 1 - .73 * grid);
      [0, 1, 2, 5, 8, 7, 6, 3].forEach((i, n) => { const p = during(t, 1.2 + n * .11, 1.32 + n * .11); if (p) tilted(pen, (i % 3 - 1) * slot, (Math.floor(i / 3) - 1) * slot - (1 - p) * 8, 0, () => ingot(pen, colors), .27 * p); });
      return;
    }
    const since = t - made;
    tilted(pen, 0, 0, 0, () => cube(pen, 54, (a, b, side) => (a === 0 || b === 0 ? '#f4f4f5' : a === 7 || b === 7 ? '#b9bac0' : side !== 'top' && b % 2 ? '#cfd0d4' : '#dedfe2')), 1 + .16 * Math.sin(Math.min(1, since / .25) * Math.PI));
    for (const [x, y, late] of [[-30, -34, 0], [34, -14, .15], [-14, 30, .3]]) shine(pen, x, y, 18, blink(since, late, 9));
  },
  torch(pen, t) {  // you put it down, and it isn't dark any more
    const put = during(t, .75, 1), down = 13 * ease(put), low = Math.sin(t * 17) * .5 + Math.sin(t * 29) * .5;
    if (put) { glow(pen, 0, -20, 104 + low * 3, '255,164,72,' + .3 * put); glow(pen, 0, -20, 44 + low * 2, '255,206,130,' + .24 * put); }
    if (put) { pen.globalAlpha = put; tilted(pen, 0, 47, 0, () => cube(pen, 30, STONES)); pen.globalAlpha = 1; }
    tilted(pen, 0, down, 0, () => {
      const c = 8; for (let y = 0; y < 8; y++) for (const [x, colors] of [[-c, ['#a98a58', '#94733f', '#9d7d4a']], [0, ['#6d5426', '#57421c', '#624b22']]]) { pen.fillStyle = colors[(y + (x ? 0 : 1)) % 3]; pen.fillRect(x, -16 + y * c, c + .3, c + .3); }
      for (const [x, y, color] of [[-c, -32, '#ffd83d'], [0, -32, '#ff9a1f'], [-c, -24, '#fff3a0'], [0, -24, '#ffffff']]) { pen.fillStyle = color; pen.fillRect(x, y, c + .3, c + .3); }
      if (t) { square(pen, 0, -37 - low, 9, 'rgba(255,140,30,.95)'); square(pen, 0, -42 - low * 1.6, 5, 'rgba(255,196,70,.9)'); }
    }, 1 - .28 * ease(put));
    if (t > 1) for (let i = 0; i < 5; i++) { const p = (t * .5 + odd(i)) % 1; square(pen, (odd(i + 9) - .5) * 12, -26 - p * 34, 4.5 * (1 - p * .5), 'rgba(120,116,112,' + .5 * (1 - p) + ')'); }
  },
  elytra(pen, t) {  // they open, beat a few times, and then you glide, with a rocket to keep going
    const open = ease(during(t, .8, 1.3)), glides = ease(during(t, 2.3, 2.8)), beat = Math.sin((t - 1.1) * 8.5) * open * (1 - glides) + Math.sin(t * 2.6) * .22 * glides, boost = ease(during(t, 2.75, 3)) * (1 - ease(during(t, 3.5, 4))), sway = Math.sin((t - 2.3) * 2.1) * glides;
    const wing = ['ooo.....', 'obbooo..', 'obbbbboo', 'obabbbbo', 'obaabbbo', '.obaabbo', '.obbabdo', '..obbbdo', '..obbdo.', '...obdo.', '...oddo.', '....oo..'], colors = { o: '#2f3040', a: '#c9cce6', b: '#8d90b4', d: '#62658a' };
    if (open) for (let i = 0; i < 8; i++) { const p = (t * (1 + boost * .8) + odd(i)) % 1; pen.fillStyle = 'rgba(220,226,255,' + .34 * Math.sin(p * Math.PI) * open + ')'; pen.fillRect((i - 3.5) * 25 + odd(i + 3) * 12, -62 + p * 124, 2, 14 + boost * 20); }
    if (boost > .02) for (let i = 0; i < 22; i++) { const p = (t * 1.7 + odd(i)) % 1; square(pen, (odd(i + 6) - .5) * 30 * p + sway * 14, 12 + p * 66, 7 * (1 - p * .7), 'rgba(' + EMBER[Math.floor(p * 2.9)] + ',' + (1 - p) * boost + ')'); }
    tilted(pen, sway * 15, -beat * 7 * (1 - glides) - boost * 12, sway * .16, () => {
      // Each one turns outwards from its own shoulder, so they never get into each other. On the way down it's a little shorter, as if it comes towards you.
      for (const side of [-1, 1]) tilted(pen, side * 2, -36, 0, () => { pen.rotate(-(.05 + open * .62 + beat * .3)); pen.translate(4 * CELL - 4, 6 * CELL); art(pen, wing, colors); }, side * (1 + open * .1), 1 - Math.max(0, -beat) * .14);
      pen.fillStyle = '#2f3040'; pen.fillRect(-5, -38, 10, 11); pen.fillStyle = '#62658a'; pen.fillRect(-2.5, -36, 5, 6);
    });
  },
  totem_of_undying(pen, t) {  // back from the dead
    const since = t - 1.1, big = 1 + (since > 0 ? .34 * Math.exp(-since * 1.5) * Math.min(1, since * 6) : 0);
    if (since > 0) { glow(pen, 0, 0, 110, '190,255,110,' + .2 * Math.max(0, 1 - since * .6)); for (let i = 0; i < 40; i++) { const p = Math.min(1, since / (1.2 + odd(i))), a = odd(i + 5) * 6.28, far = (1 - (1 - p) ** 3) * (56 + odd(i + 8) * 50); if (p < 1) square(pen, Math.cos(a) * far, Math.sin(a) * far + p * p * 40, 6 * (1 - p * .5), ['rgba(120,230,90,', 'rgba(255,232,110,', 'rgba(60,170,80,'][i % 3] + (1 - p) + ')'); } }
    spun(pen, since > 0 && since < 1.4 ? ease(since / 1.4) * Math.PI * 2 : 0, () => tilted(pen, 0, 0, 0, () => art(pen, ['....oooooo....', '...oyyyyyyo...', '...oywwyyyo...', '...oyyyyygo...', '...oggyyggo...', '...oeeyyeeo...', '...oeEnnEeo...', '...oyynngyo...', 'ooooggnnggoooo', 'oyygoggggogyyo', 'oggdyyyyygdggo', '.oooywyyggooo.', '...oyyyyggo...', '...odggggdo...', '....oooooo....', '....oygggo....', '....oggdgo....', '.....oooo.....'], { o: '#84420f', y: '#f0db8c', w: '#fffbe6', g: '#d3a757', d: '#a8742f', n: '#c08440', e: '#46e884', E: '#0c9a45' }, null, 5.6), big));
  },
  netherite_ingot(pen, t) {  // the one that doesn't burn: it floats on lava
    const colors = { o: '#150f12', w: '#8f868b', k: '#655d62', l: '#544c51', m: '#40383d', d: '#332b30', e: '#251e22' }, pool = ease(during(t, .8, 1.2)), hits = 1.5, since = t - hits, fall = ease(during(t, .8, 1.15)) * -26 + 26 * during(t, 1.15, hits) ** 2 + (since > 0 ? 20 * Math.exp(-since * 2) * Math.sin(since * 5) + Math.sin(since * 2.6) * 2.4 + 17 * ease(since / .4) : 0), level = 30;
    if (pool) glow(pen, 0, level + 8, 100 * pool, '255,96,24,' + .2 * pool);
    tilted(pen, 0, fall, since > 0 ? Math.sin(since * 2.1) * .05 : 0, () => ingot(pen, colors, during(t, .2, .8) % 1), .95);
    if (!pool) return;
    for (let i = 0; i < 26; i++) for (let j = 0; j < 5; j++) {
      const x = (i - 12.5) * 7, wave = Math.round(Math.sin(i * .7 + t * 1.8) * 1.2 + Math.sin(i * 1.5 - t * 1.2)) * 1.6, hot = Math.sin(i * .9 + j * 1.7 + t * 1.3) + Math.sin(i * .4 - j * 1.1 - t * .9), edge = Math.min(1, (92 * pool - Math.abs(x)) / 26);
      if (edge <= 0) continue;
      pen.globalAlpha = edge * (1 - j * .17); pen.fillStyle = !j ? '#ffc04a' : hot > .9 ? '#ffb03a' : hot > .1 ? '#ff8a1e' : hot > -.9 ? '#e8620f' : '#c4460a'; pen.fillRect(x - 3.5, level + wave + j * 7 - (j ? 3 : 0), 7.3, j ? 7.3 : 4.3);
    }
    pen.globalAlpha = 1;
    if (since > 0) { bitsOff(pen, 0, level, since, 14, ['#ffb03a', '#ff8a1e'], { wide: 70, up: 110, fall: 260, size: 6, time: .8 }); for (let i = 0; i < 5; i++) { const p = (t * .6 + odd(i)) % 1; square(pen, (odd(i + 4) - .5) * 130, level - p * 34, 4 * (1 - p), 'rgba(255,176,58,' + (1 - p) + ')'); } }
  },
  experience_bottle(pen, t) {  // you throw it, and what was in it is yours
    const up = 1, hits = 1.75, since = t - hits, p = during(t, up, hits), floor = 40, bar = ease(during(t, .9, 1.2));
    if (bar) { const got = during(since, .75, 1.6) * .8 + .1; pen.globalAlpha = bar; pen.fillStyle = '#0c1206'; pen.fillRect(-72, floor + 4, 144, 11); for (let i = 0; i < 18; i++) { pen.fillStyle = i / 18 < got ? '#7fe02c' : '#2a3a1a'; pen.fillRect(-70 + i * 7.8, floor + 6, 6.8, 7); } pen.globalAlpha = 1; }
    if (since < 0) return tilted(pen, 0, -Math.sin(p * Math.PI) * 26 + p * p * 12, p * 5, () => art(pen, ['.....oooo.....', '....okkkko....', '....okKKko....', '....okkkko....', '.....oggo.....', '....oigGio....', '...oigxxGio...', '..oigxxxxGio..', '.oigxxwwxxGio.', '.oigxwwwxxGio.', '.oigxxwxxDGio.', '.oigxxxxDDGio.', '..oigxxDDGio..', '...oiGGGGio...', '....oiiiio....', '.....oooo.....'], { o: '#e6f07a', k: '#8a5a1c', K: '#5a3a10', i: '#4c4410', g: '#b8f05e', x: '#7fd43f', w: '#f4ffd0', G: '#4f9f38', D: '#5cb53a' }, null, 5.8), 1 - bar * .3);
    bitsOff(pen, 0, 12, since, 16, ['#e9f7b0', '#dcea6e', '#9fe04e'], { wide: 80, up: 70, size: 6, fall: 240, time: .7 });
    for (let i = 0; i < 14; i++) { const out = ease(since / .5), home = ease(during(since, .6 + i * .06, .95 + i * .06)), a = odd(i) * 6.28, x = Math.cos(a) * 58 * out * (.4 + odd(i + 6) * .8), y = 10 + Math.sin(a) * 30 * out * (.4 + odd(i + 2)) - 14 * out, size = 7 + odd(i + 9) * 5, tone = .5 + .5 * Math.sin(t * 7 + i); if (home < 1) { const px = x + (-70 + 14 * i * .55 - x) * home, py = y + (floor + 9 - y) * home; square(pen, px, py, size, 'rgb(' + Math.round(90 + 90 * tone) + ',210,40)'); square(pen, px, py, size * .5, '#f2ff9a'); } }
  },
  diamond_pickaxe(pen, t) {
    const hits = [1.35, 1.8, 2.25, 2.7], n = hits.filter((at) => t > at).length, next = hits.find((at) => t < at), ready = ease(during(t, .7, 1)), done = hits.at(-1);
    let swing = 0;
    if (next !== undefined) { const up = next - .38, hit = next - .1; swing = (t > hit ? -.75 + .9 * during(t, hit, next) ** 2 : (next === hits[0] ? 0 : .15) - (next === hits[0] ? .75 : .9) * ease(during(t, up, hit))) * ready; } else swing = .15 * (1 - ease(during(t, done, done + .4)));
    const ore = (a, b) => ([[2, 1], [5, 2], [1, 4], [4, 5], [6, 6], [3, 3]].some(([c, d]) => c === a && d === b) ? '#5ff0e2' : [[1, 1], [3, 1], [6, 2], [2, 4], [5, 5], [4, 3]].some(([c, d]) => c === a && d === b) ? '#24b8ad' : STONES(a, b));
    if (ready && n < 4) tilted(pen, 57, 27, 0, () => { const c = 6.2; for (let a = 0; a < 8; a++) for (let b = 0; b < 8; b++) { pen.fillStyle = ore(a, b); pen.fillRect((a - 4) * c, (b - 4) * c, c + .4, c + .4); } if (n) { pen.fillStyle = 'rgba(10,10,12,.8)'; for (let i = 0; i < n * 9; i++) { const arm = i % 5, far = Math.floor(i / 5) + 1, a = arm * 1.26 + .5 + (odd(i) - .5) * .8; pen.fillRect(Math.round(Math.cos(a) * far * .8) * c - c / 2, Math.round(Math.sin(a) * far * .8) * c - c / 2, c * .8, c * .8); } } }, ready);
    hits.slice(0, 3).forEach((at, i) => bitsOff(pen, 34, 20, t - at, 8, ['#7c7d81', '#a0a1a5'], { seed: i, time: .45, size: 5 }));
    if (n === 4) { bitsOff(pen, 57, 27, t - done, 18, ['#7c7d81', '#67686c', '#5ff0e2'], { wide: 70, size: 8, time: .7 }); tilted(pen, 57, 26 + Math.sin(t * 4) * 3, 0, () => spun(pen, (t - done) * 2.4, () => BLOCK_GIFTS.diamond(pen, 0)), .42 * ease(during(t, done, done + .25))); }
    tilted(pen, -38 - 8 * ready, 34 - 2 * ready, swing, () => { pen.translate(38, -34); art(pen, ['...oooooo.....', '..owbbbbcoss..', '...oooobccso..', '......osbbco..', '.....oshobbco.', '....osho.ocbo.', '...osho..obco.', '..osho...obco.', '.osho....obco.', 'osho.....ocdo.', 'oso.......oo..', 'oo............'], { o: '#0c3f38', w: '#d9fff8', b: '#5ff0e2', c: '#2cc4b2', d: '#1c8d82', s: '#6a4a18', h: '#9b7430' }); });
  },
  cake(pen, t) {  // a slice for everyone
    const bites = [1.2, 1.5, 1.8, 2.1, 2.4, 2.7, 3], n = bites.filter((at) => t > at).length, long = 14 - n * 2, w = 3.75, h = 2.15, tall = 4.5, last = bites.at(-1);
    const berries = ['3,2', '4,2', '3,3', '9,3', '10,3', '10,4', '6,6', '7,6', '6,7', '2,9', '3,10', '10,9', '11,9', '10,10', '7,11'];
    const spot = (a, b, z) => [(a - b) * w, (a + b - 14) * h + (z - 3) * tall];  // from the corner at the back: a goes right, b goes left, z goes down
    const face = ([x, y], [ax, ay], [bx, by], wide, high, paint, dark) => { pen.save(); pen.translate(x, y); pen.transform(ax, ay, bx, by, 0, 0); for (let a = 0; a < wide; a++) for (let b = 0; b < high; b++) { pen.fillStyle = paint(a, b); pen.fillRect(a, b, 1.12, 1.12); } pen.fillStyle = 'rgba(40,10,0,' + dark + ')'; pen.fillRect(0, 0, wide, high); pen.restore(); };
    const crust = (a, b) => { const drip = [2, 3, 2, 1, 2, 3, 3, 2, 1, 2, 3, 2, 2, 3][a]; return b < drip ? (b === drip - 1 ? '#efe0c4' : '#fffaf0') : b === 7 ? '#8a4420' : odd(a * 5 + b) > .7 ? '#b85c24' : '#cf7130'; };
    const inner = (a, b) => (b === 0 ? '#fffaf0' : b === 4 ? '#c2342c' : b === 3 && a % 5 === 1 ? '#d9584c' : odd(a * 3 + b * 7) > .72 ? '#dd9a4c' : '#ecb566');
    const shake = bites.reduce((sum, at) => sum + (t > at ? Math.exp(-(t - at) * 14) : 0), 0);
    if (long) tilted(pen, 0, 8 + shake * 2.5, 0, () => {
      face(spot(0, 14, 0), [w, h], [0, tall], long, 8, crust, .06);
      face(spot(long, 14, 0), [w, -h], [0, tall], 14, 8, n ? inner : (a, b) => crust(13 - a, b), n ? .12 : .28);
      face(spot(0, 0, 0), [w, h], [-w, h], long, 14, (a, b) => { const i = berries.indexOf(a + ',' + b); return i >= 0 ? ['#e8433c', '#c9242c', '#ff7a66'][i % 3] : !a || !b || b === 13 || (a === 13 && !n) ? '#efe2c8' : odd(a * 7 + b) > .86 ? '#f7ecd6' : '#ffffff'; }, 0);
    });
    bites.forEach((at, i) => bitsOff(pen, ...spot(13 - i * 2, 9, 4), t - at, 10, ['#cf7130', '#ffffff', '#ecb566', '#c9242c'], { seed: i, time: .55, size: 6 }));
    for (let i = 0; i < 5; i++) { const at = t - last - .2 - i * .1, big = at < 0 ? 0 : 1 + .35 * Math.sin(Math.min(1, at / .22) * Math.PI); if (big) tilted(pen, (i - 2) * 33, 0, 0, () => art(pen, DRUMSTICK, { o: '#2b1608', b: '#b5713a', a: '#dda066', d: '#8a4f24', w: '#f2ead8' }, null, 3.7), big); }
  },
};

// ---------- Zomboid: solid shapes with the fire behind them ----------

const STEEL = '#a9b0b5', IRON = '#5d6468', WOOD = '#9a6a3a', COAL = '#24201d', BLOOD = '#b3352a', BRASS = '#d9a441', LINEN = '#e8e4da';
const paths = {};
const form = (words) => (paths[words] ||= new Path2D(words));
// A shape, written as an SVG path, with light on its left and top. Without "rim" there's none.
function solid(pen, color, words, rim = '#ffb066') {
  if (rim) { pen.save(); pen.translate(-1.5, -1.5); pen.fillStyle = rim; pen.fill(form(words)); pen.restore(); }
  pen.fillStyle = color; pen.fill(form(words));
}
const flat = (pen, color, words) => solid(pen, color, words, '');
function lines(pen, color, wide, words) { pen.strokeStyle = color; pen.lineWidth = wide; pen.lineCap = pen.lineJoin = 'round'; pen.stroke(form(words)); }
const slab = (pen, color, x, y, w, h, rim = '#ffb066') => { if (rim) { pen.fillStyle = rim; pen.fillRect(x - 1.5, y - 1.5, w, h); } pen.fillStyle = color; pen.fillRect(x, y, w, h); };
// Up slowly, down fast: how far a swing is, from 0 (at rest) over -1 (behind you) to 1 (where it lands)
const swung = (t, at) => (t < at - .5 || t > at + .5 ? 0 : t < at - .12 ? -ease(during(t, at - .5, at - .12)) : t < at ? -1 + 2 * during(t, at - .12, at) ** 2 : 1 - ease(during(t, at + .1, at + .5)));
function muzzle(pen, x, y, since, size) { if (since < 0 || since > .1) return; const s = size * (1 - since * 5); glow(pen, x, y, s * 2, '255,190,90,.45'); pen.fillStyle = '#ffe9b0'; pen.beginPath(); for (let i = 0; i < 12; i++) { const r = i % 2 ? s * .35 : s * (i % 4 ? .7 : 1.1), a = i * Math.PI / 6; pen[i ? 'lineTo' : 'moveTo'](x + Math.cos(a) * r, y + Math.sin(a) * r); } pen.fill(); }
// Something that goes from one place to another in a bow. Nothing while it isn't on its way.
function hop(pen, t, at, time, [ax, ay], [bx, by], high, turn, draw) { const p = during(t, at, at + time); if (p > 0 && p < 1) tilted(pen, ax + (bx - ax) * p, ay + (by - ay) * p - Math.sin(p * Math.PI) * high, turn * p, draw); }
function round9(pen) { flat(pen, '#c08a2e', 'M-4 -3H4V11H-4z'); flat(pen, '#e8bb5c', 'M-4 -3H-.6V11H-4z'); flat(pen, '#8d5a1c', 'M-4.6 9H4.6V12H-4.6z'); flat(pen, '#c4744a', 'M-3.8 -3C-3.8 -9 -2 -12 0 -12C2 -12 3.8 -9 3.8 -3z'); flat(pen, '#e59a70', 'M-3 -3C-3 -8 -1.6 -10.6 -.4 -11.4C-1 -8 -1 -6 -1 -3z'); }
function shell(pen) { flat(pen, '#c23a2c', 'M-6 -14Q-6 -16 -4 -16H4Q6 -16 6 -14V6H-6z'); flat(pen, '#e2695a', 'M-4 -15H-1.4V6H-4z'); flat(pen, '#c08a2e', 'M-6.6 4H6.6V13H-6.6z'); flat(pen, '#ecc264', 'M-4 4H-1.4V13H-4z'); flat(pen, '#8d5a1c', 'M-7.4 12H7.4V15H-7.4z'); }

const TOWN_GIFTS = {
  'Base.Axe'(pen, t) {  // there goes a tree
    const hits = [1.35, 2, 2.65], n = hits.filter((at) => t > at).length, s = hits.reduce((sum, at) => sum + swung(t, at), 0), tree = ease(during(t, .6, .95)), falls = ease(during(t, 2.75, 3.5)) ** 2, ready = ease(during(t, .5, .9));
    if (tree) {
      pen.globalAlpha = tree * (1 - during(t, 3.6, 4));
      const bark = (top, bottom) => { slab(pen, '#5c3d20', 27, top, 18, bottom - top); flat(pen, '#4a3018', 'M39 ' + top + 'H45V' + bottom + 'H39z'); for (const [x, y] of [[31, -22], [35, -8], [32, 2], [36, 22], [31, 32]]) if (y > top && y + 9 < bottom) flat(pen, '#402812', 'M' + x + ' ' + y + 'h1.8v9h-1.8z'); };
      bark(12, 49); flat(pen, '#5c3d20', 'M22 50Q27 48 28 42H44Q45 48 50 50z'); if (falls) { flat(pen, '#dcb078', 'M27 12L31 9L35 12L40 8L45 12V14H27z'); }
      tilted(pen, 45, 9, falls * 1.4 + (s > 0 ? Math.sin(t * 40) * .008 : 0), () => { pen.translate(-45, -9); bark(-30, falls ? 10 : 14); for (const [y, w, color] of [[-14, 33, '#26402c'], [-34, 27, '#2e4d34'], [-54, 20, '#38603f']]) solid(pen, color, 'M36 ' + (y - 34) + 'L' + (36 + w) + ' ' + (y + 2) + 'Q' + (36 + w * .6) + ' ' + (y - 3) + ' ' + (36 + w * .4) + ' ' + (y + 5) + 'Q36 ' + (y - 2) + ' ' + (36 - w * .4) + ' ' + (y + 5) + 'Q' + (36 - w * .6) + ' ' + (y - 3) + ' ' + (36 - w) + ' ' + (y + 2) + 'z'); });
      if (n && !falls) flat(pen, '#dcb078', ['', 'M26 4L33 9L26 13z', 'M26 1L39 9L26 14z', 'M26 1L39 9L26 14z'][n]);
      pen.globalAlpha = 1;
    }
    hits.forEach((at, i) => bitsOff(pen, 28, 8, t - at, 10, ['#dcb078', '#8f5e2f'], { size: 5, time: .6, seed: i, wide: 70 }));
    tilted(pen, -8 - 30 * ready, 48, .2 + s * (s < 0 ? .7 : .52), () => {
      solid(pen, WOOD, 'M-4 0L-6 -10L-3.6 -36L-4 -92H4L3.6 -36L2.4 -12L5 -1z'); flat(pen, '#7c5129', 'M1 -88H4L3.6 -36L2.4 -12L5 -1L1 -.6z');
      solid(pen, BLOOD, 'M-6 -91L5 -92Q17 -92 27 -98Q32 -82 27 -63Q19 -74 5 -76L-6 -76L-22 -79L-23 -83z'); flat(pen, '#8d271e', 'M-6 -80L5 -80Q19 -78 27 -63Q19 -74 5 -76L-6 -76L-22 -79z');
      flat(pen, '#cfd6da', 'M22 -95.6L27 -98Q32 -82 27 -63L22 -69Q26 -82 22 -95.6z'); flat(pen, STEEL, 'M-15 -86.6L-23 -83L-22 -79L-15 -77.4z');
    });
  },
  'Base.Sledgehammer'(pen, t) {  // the only way through a wall
    const hits = [1.5, 2.3], n = hits.filter((at) => t > at).length, s = hits.reduce((sum, at) => sum + swung(t, at), 0), wall = ease(during(t, .6, .95)), ready = ease(during(t, .5, .9)), last = t - hits[1];
    if (wall) for (let row = 0; row < 7; row++) for (let i = 0; i < 3; i++) {
      const odd2 = row % 2, x = 34 + i * 20 - (odd2 ? 10 : 0), left = Math.max(34, x), wide = Math.min(74, x + 18) - left, hole = Math.hypot(left + wide / 2 - 38, row * 13 - 44 + 6 - 2) < 34;
      if (wide <= 0) continue;
      const gone = n > 1 && hole, y = -44 + row * 13, fly = gone ? last : 0, off = odd(row * 5 + i) - .3;
      pen.globalAlpha = wall * (gone ? Math.max(0, 1 - fly * 1.3) : 1);
      if (pen.globalAlpha > 0) tilted(pen, left + wide / 2 + fly * (40 + off * 90) + (n && hole ? 1.6 : 0), y + 6 + fly * fly * 150 - fly * 40 * off, fly * off * 5, () => { pen.fillStyle = odd(row * 3 + i) > .5 ? '#94462f' : '#83392a'; pen.fillRect(-wide / 2, -5.5, wide, 11); pen.fillStyle = 'rgba(255,190,140,.22)'; pen.fillRect(-wide / 2, -5.5, wide, 1.6); });
      pen.globalAlpha = 1;
    }
    if (n === 1) { lines(pen, 'rgba(20,12,8,.9)', 2, 'M35 -2L44 -10L42 -20M36 0L48 4L56 0M36 2L42 14L52 18'); }
    hits.forEach((at, i) => bitsOff(pen, 36, 0, t - at, 12 + i * 8, ['#94462f', '#c9b8a4', '#6b6058'], { wide: 80, up: 90, size: 5 + i * 2, time: .7, seed: i }));
    tilted(pen, -4 - 40 * ready, 49, .12 + s * (s < 0 ? .7 : .66), () => {
      solid(pen, WOOD, 'M-3.4 0L-3 -40L-3.6 -84H3.6L3 -40L3.4 0z'); flat(pen, '#7c5129', 'M.8 0V-84H3.6L3 -40L3.4 0z'); solid(pen, COAL, 'M-4.6 1Q-5 -20 -3.8 -26H3.8Q5 -20 4.6 1z'); for (const y of [-20, -14, -8]) flat(pen, '#3a3430', 'M-4.4 ' + y + 'H4.4V' + (y + 2) + 'H-4.4z');
      solid(pen, '#6d757a', 'M-25 -100L-22 -103H22L25 -100V-83L22 -80H-22L-25 -83z'); flat(pen, '#a7b0b5', 'M-22 -103H22L25 -100L18 -98H-18L-25 -100z'); flat(pen, '#565e63', 'M-18 -87H18L25 -83L22 -80H-22L-25 -83z'); flat(pen, '#8b949a', 'M-25 -100L-18 -98V-87L-25 -83z'); flat(pen, '#474e52', 'M25 -100L18 -98V-87L25 -83z'); flat(pen, '#30353a', 'M-4 -103H4V-101H-4z');
    });
  },
  'Base.Katana'(pen, t) {  // one of them came too close
    const cut = 1.85, ready = ease(during(t, .7, 1.1)), raise = ease(during(t, 1.15, 1.65)), p = during(t, cut - .1, cut + .08), back = ease(during(t, 2.5, 3.1)), angle = .45 - raise * .95 + p * 2.5 - back * 1.55, since = t - cut, sinks = ease(during(t, 2.75, 3.3));
    const pivot = [-34 * ready * (1 - back), 36 + 2 * ready];
    if (t > .8 && sinks < 1) {  // cut in two, and the top half slides off
      const one = { x: 64 + 40 * (1 - ease(during(t, .8, 1.5))), y: 50, tall: 92, step: 2 + Math.min(t, cut) * 3, way: -1, lean: .15, reach: .3, hair: 1 };
      const half = (up) => { pen.save(); pen.beginPath(); pen.moveTo(-10, 22); pen.lineTo(120, 2); pen.lineTo(120, up ? -90 : 80); pen.lineTo(-10, up ? -90 : 80); pen.clip(); lit(pen, one); pen.restore(); }, fall = Math.max(0, since - .12);
      pen.save(); pen.beginPath(); pen.rect(-10, -80, 160, 131); pen.clip(); pen.translate(0, sinks * 60); pen.globalAlpha = during(t, .8, .95);
      if (since < 0) lit(pen, one); else { half(false); tilted(pen, fall * 20 + 50, fall * fall * 130, Math.min(1.5, fall * fall * 2.6), () => { pen.translate(-50, 0); half(true); }); }
      pen.restore();
    }
    if (since > -.1 && since < .3) { const fade = 1 - during(since, 0, .3), from = -.5 - Math.PI / 2, to = from + p * 2.5; pen.fillStyle = 'rgba(255,240,214,' + fade * .3 + ')'; pen.beginPath(); pen.arc(...pivot, 92, from, to); pen.arc(pivot[0], pivot[1], 68, to, from + (to - from) * .2, true); pen.fill(); }
    tilted(pen, ...pivot, angle, () => {
      solid(pen, '#dfe5e8', 'M-3 -12C-3 -44 -5 -72 -13 -98C-3 -86 3.6 -52 3.4 -12z', '#fff'); flat(pen, '#9aa4a9', 'M-.4 -12C-.2 -46 -3 -72 -11 -94C-3 -84 3.6 -52 3.4 -12z'); flat(pen, '#f4f7f8', 'M1.8 -12C1.8 -46 -1 -72 -11 -94C-3 -84 3.6 -52 3.4 -12z');
      solid(pen, '#8a6a30', 'M-9 -13H9V-9H-9z'); solid(pen, '#1d1917', 'M-3.6 -9H3.8V24H-3.6z'); for (let i = 0; i < 5; i++) flat(pen, '#c9bfae', 'M.1 ' + (-6 + i * 6) + 'l2.4 2.4l-2.4 2.4l-2.4 -2.4z'); flat(pen, '#8a6a30', 'M-4 22H4.2V25H-4z');
    });
  },
  'Base.Pistol'(pen, t) {
    const shots = [1.2, 1.9, 2.6], last = shots.filter((at) => t > at).at(-1), since = last ? t - last : 9, kick = since < .3 ? Math.exp(-since * 12) : 0;
    tilted(pen, -6 - kick * 7, -2, -kick * .26, () => {
      solid(pen, '#34302d', 'M-37 -11H36V-5Q36 -3 34 -3H12Q12 13 -2 13H-8Q-11 13 -12 17L-17 40Q-18 43 -21 43H-41Q-45 43 -44 39L-35 10Q-34 5 -39 1Q-43 -3 -43 -7Q-42 -11 -37 -11z');  // the frame and the grip
      flat(pen, '#16130f', 'M-7 -3H7Q8 8 -3 8.4H-8Q-10 8 -9 3z'); lines(pen, '#4a4542', 2.8, 'M-1 -3Q-3 2 .4 5.6');  // the trigger
      flat(pen, '#1f1c1a', 'M-31 12Q-23 10 -15.6 13L-21 39H-39.6z'); for (let i = 0; i < 6; i++) flat(pen, '#3d3835', 'M' + (-31.4 - i * 1.3) + ' ' + (15 + i * 4) + 'h15l-.5 1.7h-15z');
      slab(pen, '#8b8d8f', 0, -21, 44, 7, ''); flat(pen, '#c3c6c8', 'M0 -21H44V-19H0z');  // the barrel, which you see through the top
      tilted(pen, -kick * 13, 0, 0, () => { solid(pen, '#4f4a46', 'M-40 -22Q-40 -26 -36 -26H-3L1 -19H21L26 -26H39Q42 -26 42 -23V-11H-40z'); flat(pen, '#6b645f', 'M-37 -26H-3L-1.8 -23.6H-39zM26 -26H39L41 -23.6H24.4z'); flat(pen, '#3d3936', 'M-40 -13.4H42V-11H-40z'); for (let i = 0; i < 5; i++) flat(pen, '#2b2826', 'M' + (-34 + i * 3.4) + ' -22h1.6v10h-1.6z'); flat(pen, '#2b2826', 'M35 -29H39V-26H35zM-36 -29H-29V-26H-36z'); });
      flat(pen, '#2b2826', kick > .3 ? 'M-42 -14L-50 -12L-49 -8L-40 -8z' : 'M-41 -20L-46 -22L-46 -17L-40 -10z');  // the hammer
      muzzle(pen, 54, -17, since, 17);
    });
    shots.forEach((at, i) => { const s = t - at; if (s > 0 && s < .8) tilted(pen, -4 - s * 62 - i * 4, -26 - 100 * s + 220 * s * s, s * 14, () => { flat(pen, BRASS, 'M-5 -2.6H5V2.6H-5z'); flat(pen, '#8d5a1c', 'M-6 -2.6H-4V2.6H-6z'); }); });
  },
  'Base.Bullets9mmBox'(pen, t) {  // out of the box, into a magazine
    const over = ease(during(t, .6, .95)), first = 1.1, count = 8, out = (i) => t > first + i * .24, into = Array.from({ length: count }, (_, i) => i).filter((i) => t > first + i * .24 + .34).length;
    if (over) tilted(pen, 64, 4, .12, () => { pen.globalAlpha = over; for (let i = 0; i < into; i++) tilted(pen, 0, -22 + (into - 1 - i) * 7.6, -Math.PI / 2, () => round9(pen), .8); lines(pen, '#6d757a', 3, 'M-13 -31V40M13 -31V40'); solid(pen, '#3d4246', 'M-14.5 38H14.5V46H-14.5z'); flat(pen, 'rgba(120,130,136,.24)', 'M-12 -24H12V38H-12z'); pen.globalAlpha = 1; });
    tilted(pen, -22 * over, 4, 0, () => {
      for (let row = 0; row < 2; row++) for (let i = 0; i < 8; i++) if (row || i >= count || !out(i)) tilted(pen, -36 + i * 9.6 + (row ? 4 : 0), -8 + row * 8, 0, () => round9(pen), 1.05);
      solid(pen, '#c9b48a', 'M-46 6H46V36H-46z'); flat(pen, '#a8936a', 'M-46 31H46V36H-46z'); flat(pen, '#2f4a68', 'M-46 12H46V27H-46z');
      pen.fillStyle = '#fff'; pen.font = '800 13px "Inter Tight",sans-serif'; pen.textAlign = 'center'; pen.fillText('9 MM', 0, 24.4);
    }, .92);
    for (let i = 0; i < count; i++) hop(pen, t, first + i * .24, .34, [-22 * over + (-36 + i * 9.6) * .92, -4], [62, -28], 34, -Math.PI / 2 + .12, () => round9(pen));
  },
  'Base.Shotgun'(pen, t) {
    const shots = [1.55, 2.75], last = shots.filter((at) => t > at).at(-1), since = last ? t - last : 9, kick = since < .5 ? Math.exp(-since * 9) : 0, pump = [1, 2.1, 3.2].reduce((sum, at) => sum + Math.sin(during(t, at, at + .36) * Math.PI), 0);
    tilted(pen, -kick * 12, 0, -.14 - kick * .14, () => {
      solid(pen, '#8a5630', 'M-88 -2L-50 -8Q-42 -9 -34 -9H-24V5H-29Q-35 6 -39 12Q-43 17 -48 13Q-51 10 -56 11.5L-84 21Q-88 22 -88 18z'); flat(pen, '#6b4022', 'M-88 12L-54 3.4Q-42 0 -34 1H-24V5H-29Q-35 6 -39 12Q-43 17 -48 13Q-51 10 -56 11.5L-84 21Q-88 22 -88 18z'); flat(pen, '#a56b40', 'M-86 0L-50 -6Q-42 -7 -34 -7H-26V-5.6H-34Q-42 -5.6 -50 -4L-86 2.4z'); flat(pen, COAL, 'M-92 -2H-88V21H-92z');
      lines(pen, '#3d3936', 2.6, 'M-26 6Q-25 14 -17 14Q-9 14 -9 6'); lines(pen, '#3d3936', 2.4, 'M-19 6L-17 11');
      slab(pen, '#3a3633', 6, -1, 64, 5); solid(pen, '#57524d', 'M6 -9H88V-3.6H6z'); flat(pen, '#7a746e', 'M6 -9H88V-7.6H6z'); flat(pen, '#3a3633', 'M84 -11.4H86.4V-9H84z');
      solid(pen, '#45403c', 'M-26 -10H8V6H-26z'); flat(pen, '#5e5854', 'M-26 -10H8V-7.6H-26z'); flat(pen, pump > .25 ? '#0c0b0a' : '#6d6761', 'M-14 -6H2V-1H-14z');
      tilted(pen, -pump * 15, 0, 0, () => { solid(pen, '#8a5630', 'M26 -5Q26 -6 28 -6H56Q58 -6 58 -5V6Q58 7 56 7H28Q26 7 26 6z'); for (let i = 0; i < 7; i++) flat(pen, '#5c361c', 'M' + (29 + i * 4) + ' -4h1.7v9.6h-1.7z'); });
      muzzle(pen, 101, -6, since, 26);
    }, .98);
    { const s = t - 2.28; if (s > 0 && s < .9) tilted(pen, -8 - s * 44, -10 - 120 * s + 230 * s * s, s * 9, () => shell(pen), .7); }
  },
  'Base.ShotgunShellsBox'(pen, t) {  // and all in a row
    const over = ease(during(t, .6, .95)), first = 1.1, count = 5;
    tilted(pen, -30 * over, 2, 0, () => {
      solid(pen, '#a8936a', 'M-28 -34L-33 -47H33L28 -34z');  // the flap at the back
      for (let i = 0; i < 4; i++) if (i || t < first + (count - 1) * .3) tilted(pen, -19.5 + i * 13, -33 + (i % 2) * 2, 0, () => shell(pen), .92);
      solid(pen, '#8f2d22', 'M-28 -34H28V46H-28z'); flat(pen, '#74231a', 'M18 -34H28V46H18z'); flat(pen, LINEN, 'M-28 -18H28V26H-28z'); flat(pen, '#cfc9bb', 'M18 -18H28V26H18z');
      tilted(pen, -9, 3, .5, () => shell(pen), 1.05); tilted(pen, 9, 4, .5, () => shell(pen), 1.05);
      pen.fillStyle = '#fff'; pen.font = '800 12px "Inter Tight",sans-serif'; pen.textAlign = 'center'; pen.fillText('12 GA', -3, 40);
    });
    for (let i = 0; i < count; i++) { const at = first + i * .3, x = 18 + i * 17; hop(pen, t, at, .4, [-30, -36], [x, 33], 62, Math.PI * 2, () => shell(pen)); const down = t - at - .4; if (down >= 0) tilted(pen, x, 33 - Math.max(0, Math.sin(Math.min(1, down / .18) * Math.PI)) * 4, 0, () => shell(pen)); }
  },
  'Base.Bag_ALICEpack'(pen, t) {  // everything goes in
    const fits = [1.25, 1.65, 2.05, 2.45], gulp = fits.reduce((sum, at) => sum + Math.sin(during(t, at, at + .24) * Math.PI), 0), open = ease(during(t, .75, 1)) * (1 - ease(during(t, 2.8, 3.05)));
    const things = [() => { flat(pen, '#3f6b63', 'M-8 -10H8V10H-8z'); flat(pen, STEEL, 'M-8.6 -11H8.6V-8H-8.6zM-8.6 8H8.6V11H-8.6z'); }, () => { flat(pen, WOOD, 'M-2 -10H2V14H-2z'); flat(pen, IRON, 'M-9 -14H8V-7H-9z'); }, () => { flat(pen, '#5f8fb5', 'M-5 -8Q-5 -10 -3 -11V-15H3V-11Q5 -10 5 -8V13H-5z'); flat(pen, LINEN, 'M-5 -3H5V5H-5z'); }, () => { flat(pen, LINEN, 'M-9 -7H9V7H-9z'); flat(pen, BLOOD, 'M-1.6 -5H1.6V5H-1.6zM-5 -1.6H5V1.6H-5z'); }];
    tilted(pen, 0, 48, 0, () => {
      lines(pen, '#2b321f', 6, 'M-28 -74Q-46 -58 -44 -26M28 -74Q46 -58 44 -26');  // what goes over your shoulders
      if (open) { solid(pen, '#39422a', 'M-29 -78Q0 -88 29 -78L31 -64H-31z'); flat(pen, '#151910', 'M-26 -76Q0 -83 26 -76L28 -66H-28z'); if (open > .5) tilted(pen, 0, -78, 0, () => { solid(pen, '#56633d', 'M-30 0Q0 -10 30 0L27 -22Q0 -30 -27 -22z'); flat(pen, '#47522f', 'M-26 -3Q0 -12 26 -3L24 -18Q0 -26 -24 -18z'); }, 1, open); }
      fits.forEach((at, i) => hop(pen, t, at - .5, .5, [i % 2 ? 78 : -78, -52], [0, -62], 46, i % 2 ? -4 : 4, things[i]));
      // The bag itself, with folds, and a drawstring you see when it's open
      solid(pen, '#4d5936', 'M-31 -68Q0 -75 31 -68Q38 -52 37 -28L39 -3Q39 2 34 2.6Q0 6 -34 2.6Q-39 2 -39 -3L-37 -28Q-38 -52 -31 -68z'); flat(pen, '#414c2d', 'M20 -70L31 -68Q38 -52 37 -28L39 -3Q39 2 34 2.6L24 3.8Q28 -30 20 -70z'); lines(pen, '#414c2d', 1.6, 'M-24 -60Q-27 -46 -25 -34M-8 -40Q-6 -34 -9 -29');
      if (open) lines(pen, '#8c9566', 1.8, 'M-30 -65Q0 -71 30 -65');
      if (open < .5) { solid(pen, '#5b6840', 'M-31 -70Q-28 -86 0 -87Q28 -86 31 -70L36 -45Q36 -41 32 -40.4Q0 -35 -32 -40.4Q-36 -41 -36 -45z'); flat(pen, '#6d7b4d', 'M-27 -71Q-24 -82 0 -83.6Q14 -83 21 -79Q6 -81 -8 -78Q-22 -75 -27 -66z'); flat(pen, '#4b5733', 'M-36 -45Q0 -39 36 -45Q36 -41 32 -40.4Q0 -35 -32 -40.4Q-36 -41 -36 -45z'); }
      // Three pockets, each with its own flap and a snap
      for (const [x, w] of [[-37, 23], [-12.5, 25], [14, 23]]) { const m = x + w / 2; solid(pen, '#48542f', 'M' + (x + 1) + ' -24H' + (x + w - 1) + 'L' + (x + w) + ' -3Q' + (x + w) + ' .6 ' + (x + w - 3) + ' .8Q' + m + ' 3 ' + (x + 3) + ' .8Q' + x + ' .6 ' + x + ' -3z', '#2f3820'); flat(pen, '#5f6d44', 'M' + x + ' -26H' + (x + w) + 'V-17Q' + m + ' -11 ' + x + ' -17z'); flat(pen, '#768556', 'M' + x + ' -26H' + (x + w) + 'V-24.4H' + x + 'z'); pen.fillStyle = '#1f2417'; pen.beginPath(); pen.arc(m, -16.6, 1.8, 0, 7); pen.fill(); }
      for (const x of [-19, 15]) { slab(pen, '#2b321f', x, open < .5 ? -58 : -38, 4, open < .5 ? 29 : 9, ''); slab(pen, '#a4acb0', x - 2, -35.5, 8, 5.6, ''); slab(pen, '#2b321f', x, -34, 4, 2.6, ''); }
    }, 1 + gulp * .05, 1 - gulp * .06);
  },
  'Base.FirstAidKit'(pen, t) {  // much better
    const open = ease(during(t, .8, 1.1)) * (1 - ease(during(t, 3.1, 3.4))), bar = ease(during(t, 1, 1.3)), health = .22 + .78 * [1.6, 2.1, 2.6].reduce((sum, at) => sum + ease(during(t, at, at + .3)) / 3, 0);
    const things = [() => { flat(pen, LINEN, 'M-10 -9H10V9H-10z'); lines(pen, '#b9b3a4', 1.6, 'M-5 -9V9M0 -9V9M5 -9V9'); flat(pen, '#cfc9bb', 'M10 -9H13V14H10z'); }, () => { flat(pen, '#d98a3a', 'M-7 -8H7V12H-7z'); flat(pen, '#fff', 'M-8 -14H8V-7H-8z'); flat(pen, LINEN, 'M-7 -3H7V6H-7z'); }, () => tilted(pen, 0, 0, .5, () => { flat(pen, '#d9a27a', 'M-14 -5Q-18 0 -14 5H14Q18 0 14 -5z'); flat(pen, '#f0cfb2', 'M-5 -5H5V5H-5z'); })];
    tilted(pen, 0, -4 * bar, 0, () => {
      if (open) { tilted(pen, 0, -12, 0, () => { solid(pen, '#d5d1c6', 'M-42 0V-14Q-42 -26 -30 -26H30Q42 -26 42 -14V0z'); flat(pen, '#b9b4a6', 'M-37 0V-12Q-37 -21 -28 -21H28Q37 -21 37 -12V0z'); }, 1, -.2 + open * 1.2); }
      things.forEach((draw, i) => { const up = ease(during(t, 1.1 + i * .1, 1.5 + i * .1)), use = ease(during(t, 1.6 + i * .5, 1.9 + i * .5)); if (up && use < 1) { pen.globalAlpha = 1 - use; tilted(pen, (i - 1) * 21, -10 - up * 18 - use * 26, 0, draw); pen.globalAlpha = 1; } });
      if (open < .5) { lines(pen, '#8d887c', 5, 'M-14 -40V-48Q-14 -51 -11 -51H11Q14 -51 14 -48V-40'); solid(pen, '#efece4', 'M-42 -12V-26Q-42 -38 -30 -38H30Q42 -38 42 -26V-12z'); flat(pen, '#fff', 'M-39 -26Q-39 -35 -30 -35H30Q34 -35 36 -33H-28Q-36 -33 -36 -24V-14H-39z'); }
      solid(pen, '#efece4', 'M-42 -12H42V28Q42 34 36 34H-36Q-42 34 -42 28z'); flat(pen, '#cfcabd', 'M-42 26H42V28Q42 34 36 34H-36Q-42 34 -42 28z'); flat(pen, '#b9b4a6', 'M-42 -13H42V-10.5H-42z'); flat(pen, '#8d887c', 'M-34 -17H-26V-6H-34zM26 -17H34V-6H26z');
      flat(pen, '#c8352b', open < .5 ? 'M-5 -23H5V-7H21V3H5V19H-5V3H-21V-7H-5z' : 'M-4 -5H4V6H15V14H4V25H-4V14H-15V6H-4z');
    });
    if (bar) { pen.globalAlpha = bar; pen.fillStyle = 'rgba(0,0,0,.6)'; pen.fillRect(-44, 39, 88, 10); pen.fillStyle = 'rgb(' + Math.round(214 - health * 120) + ',' + Math.round(50 + health * 130) + ',52)'; pen.fillRect(-42, 41, 84 * health, 6); pen.globalAlpha = 1; }
  },
  'Base.TinnedBeans'(pen, t) {  // dinner, cold
    const open = ease(during(t, .8, 1.15)), dips = [1.7, 2.45, 3.2], ate = dips.filter((at) => t > at + .2).length, bean = (x, y, a, s = 1) => tilted(pen, x, y, a, () => { flat(pen, '#a8481f', 'M-7 0Q-7 -5 -1 -4.6Q7 -5 7 0Q7 5 2 4Q0 2.6 -2 4Q-7 5 -7 0z'); flat(pen, '#d57a48', 'M-5 -1Q-4 -3.6 0 -3.4Q-2 -2 -5 -1z'); }, s);
    const near = dips.find((at) => t < at + .42), p = near === undefined ? 0 : t < near ? ease(during(t, near - .32, near)) : 1 - ease(during(t, near, near + .4)), full = near !== undefined && t > near;
    tilted(pen, 0, 4, 0, () => {
      flat(pen, '#7d868b', 'M-29 -34Q0 -46 29 -34Q29 -24 0 -23Q-29 -24 -29 -34z');
      if (open) { pen.fillStyle = '#7a2c14'; pen.beginPath(); pen.ellipse(0, -33, 26, 6.6, 0, 0, 7); pen.fill(); for (const [x, y, a] of [[-14, -33, .2], [-2, -35, -.4], [11, -33, .5], [4, -30, .1], [-7, -30, -.2]].slice(ate)) bean(x, y, a, .9); }
      pen.globalAlpha = Math.min(1, p * 5);
      if (open > .9 && p) tilted(pen, 14 + 34 * (1 - p), -40 - 34 * (1 - p), .5, () => { flat(pen, '#c5ccd0', 'M-2 4H2L2.6 -46H-2.6z'); pen.fillStyle = '#dfe5e8'; pen.beginPath(); pen.ellipse(0, 10, 7.4, 10, 0, 0, 7); pen.fill(); if (full) { bean(0, 7, .3, .85); bean(1, 13, -.4, .75); } });
      pen.globalAlpha = 1;
      // The front of the can goes over the spoon
      solid(pen, STEEL, 'M-30 -33Q0 -21 30 -33V38Q0 52 -30 38z'); flat(pen, '#d5dbde', 'M-30 -33Q0 -21 30 -33V-29Q0 -17 -30 -29z'); flat(pen, '#7d868b', 'M-30 34Q0 48 30 34V38Q0 52 -30 38z');
      flat(pen, '#2f6f68', 'M-30 -24Q0 -12 30 -24V30Q0 43 -30 30z'); flat(pen, '#3d877f', 'M-30 -24Q-22 -20 -16 -18.6V36.4Q-24 34 -30 30z'); flat(pen, '#24564f', 'M20 -20L30 -24V30Q26 33 20 34.4z');
      flat(pen, LINEN, 'M-24 6Q0 14 24 6V24Q0 32 -24 24z'); bean(-11, 18, .3); bean(1, 21, -.2); bean(12, 17, .5);
      pen.fillStyle = '#fff'; pen.font = '800 15px "Inter Tight",sans-serif'; pen.textAlign = 'center'; pen.fillText('BEANS', 0, 3);
      if (open < 1) { pen.save(); pen.translate(0, -34); pen.scale(1, 1 - open * .8); pen.translate(0, -open * 30); pen.fillStyle = '#c5ccd0'; pen.globalAlpha = 1 - during(open, .6, 1); pen.beginPath(); pen.ellipse(0, 0, 30, 7.6, 0, 0, 7); pen.fill(); pen.strokeStyle = '#8d9599'; pen.lineWidth = 1.8; pen.beginPath(); pen.ellipse(0, 0, 23, 5.2, 0, 0, 7); pen.moveTo(8, 0); pen.ellipse(3, 0, 5, 2, 0, 0, 7); pen.stroke(); pen.restore(); }
    });
  },
  'Base.PetrolCan'(pen, t) {  // from empty to full
    const tip = ease(during(t, .8, 1.25)) * (1 - ease(during(t, 3, 3.4))), glug = tip > .95 ? Math.sin(t * 14) * .02 : 0, full = during(t, 1.4, 3), over = ease(during(t, .7, 1.1)), size = 1 - .2 * over;
    if (over) tilted(pen, 62, 32, 0, () => {
      pen.fillStyle = '#14110f'; pen.strokeStyle = '#8d9599'; pen.lineWidth = 2.6; pen.beginPath(); pen.arc(0, 8, 24, Math.PI, 0); pen.closePath(); pen.fill(); pen.stroke();
      for (let i = 0; i < 5; i++) { const a = Math.PI * (1.12 + i * .19); pen.strokeStyle = i ? '#d8d4ca' : '#e2503f'; pen.lineWidth = 2; pen.beginPath(); pen.moveTo(Math.cos(a) * 17, 8 + Math.sin(a) * 17); pen.lineTo(Math.cos(a) * 21, 8 + Math.sin(a) * 21); pen.stroke(); }
      const a = Math.PI * (1.12 + .76 * full); pen.strokeStyle = '#ff8a2a'; pen.lineWidth = 2.6; pen.lineCap = 'round'; pen.beginPath(); pen.moveTo(0, 6); pen.lineTo(Math.cos(a) * 15, 6 + Math.sin(a) * 15); pen.stroke();
      pen.fillStyle = '#d8d4ca'; pen.font = '700 8px "Inter Tight",sans-serif'; pen.textAlign = 'center'; pen.fillText('E', -12, 5); pen.fillText('F', 12, 5);
    }, over);
    if (t > 1.3 && t < 3.05) { pen.strokeStyle = '#e8b04e'; pen.lineWidth = 3.4; pen.lineCap = 'round'; pen.beginPath(); pen.moveTo(41, 4); pen.quadraticCurveTo(57, 3, 59, 15); pen.stroke(); for (let i = 0; i < 3; i++) { const p = (t * 2.4 + i / 3) % 1; pen.fillStyle = '#ffd98a'; pen.fillRect(58, 8 + p * 7, 2, 3); } }
    tilted(pen, -5 - 21 * over, 2, tip * .62 + glug, () => {
      lines(pen, '#7d221a', 7, 'M27 -20H38Q43 -20 43 -15V20Q43 27 36 27H27');
      solid(pen, '#c23a2c', 'M-36 -20Q-36 -33 -22 -33H16Q30 -33 30 -20V30Q30 44 16 44H-22Q-36 44 -36 30z'); flat(pen, '#a12c21', 'M10 -33H16Q30 -33 30 -20V30Q30 44 16 44H10Q18 40 18 30V-20Q18 -30 10 -33z'); flat(pen, '#dd6151', 'M-31 -18Q-31 -28 -22 -28H-14Q-25 -26 -25 -16V28H-31z');
      for (const y of [-8, 24]) flat(pen, '#8d271e', 'M-34 ' + y + 'H28V' + (y + 2.6) + 'H-34z');
      pen.fillStyle = '#f3dcae'; pen.font = '800 13px "Inter Tight",sans-serif'; pen.textAlign = 'center'; pen.fillText('GAS', -4, 14);
      solid(pen, COAL, 'M24 -34L36 -26L31 -18L20 -26z'); lines(pen, '#b98a26', 8, 'M34 -30L57 -47L66 -44'); lines(pen, '#e3b13c', 5.4, 'M34 -30L57 -47L66 -44');
    }, size);
  },
  'Base.Generator'(pen, t) {  // the lights are back
    const pulls = [.95, 1.35, 1.75], on = t > 1.85, pull = pulls.reduce((sum, at) => sum + Math.sin(during(t, at - .12, at + .16) * Math.PI), 0), shake = on ? [Math.sin(t * 60) * .9, Math.cos(t * 71) * .7] : [pull * -1.4, 0], lamp = on ? Math.min(1, (t - 1.85) * 3) * (t < 2.2 && Math.sin(t * 24) < 0 ? .6 : 1) : 0, over = ease(during(t, .6, .9)), size = 1 - .12 * over;
    if (over) { pen.globalAlpha = over; lines(pen, '#3a3430', 3, 'M22 26C54 44 72 30 70 -14'); if (lamp) glow(pen, 70, -32, 60, '255,214,130,' + .5 * lamp); flat(pen, lamp ? '#ffe9b0' : '#6b655c', 'M70 -46Q82 -46 82 -34Q82 -28 76 -23V-19H64V-23Q58 -28 58 -34Q58 -46 70 -46z'); flat(pen, IRON, 'M64 -20H76V-12H64z'); pen.globalAlpha = 1; }
    if (on) for (let i = 0; i < 4; i++) { const p = ((t - 1.85) * .7 + i / 4) % 1; if (t - 1.85 > p / .7) puff(pen, -66 - p * 20, 8 - p * 44, 7 + p * 14, '150,142,134,' + .3 * (1 - p)); }
    if (pull > .02) { lines(pen, '#d8d4ca', 2, 'M0 0'); pen.beginPath(); pen.moveTo(-26, 16); pen.lineTo(-40 - pull * 30, 20 + pull * 14); pen.stroke(); slab(pen, '#8d9599', -46 - pull * 30, 15 + pull * 14, 7, 11); }
    tilted(pen, shake[0] - 14 * over, shake[1] + 3, 0, () => {
      lines(pen, '#3a3532', 6, 'M-46 40V-40Q-46 -46 -40 -46H40Q46 -46 46 -40V40'); lines(pen, '#7d766d', 1.8, 'M-47.5 38V-40Q-47.5 -47.5 -40 -47.5H40M44.5 38V-38');
      solid(pen, '#3d3936', 'M-40 -4H40V34H-40z');  // the engine, with its fins and its cap for the cord
      flat(pen, '#6d757a', 'M-38 0H-4V32H-38z'); for (let i = 0; i < 5; i++) flat(pen, '#474e52', 'M-36 ' + (3 + i * 6) + 'H-6v2.6H-36z'); pen.fillStyle = '#24201d'; pen.beginPath(); pen.arc(-21, 16, 9.4, 0, 7); pen.fill(); pen.fillStyle = '#8d9599'; pen.beginPath(); pen.arc(-21, 16, 4, 0, 7); pen.fill();
      flat(pen, '#1c1917', 'M2 0H38V32H2z'); for (const x of [7, 22]) { flat(pen, LINEN, 'M' + x + ' 5h11v11h-11z'); flat(pen, '#24201d', 'M' + (x + 3) + ' 8h1.6v4h-1.6zM' + (x + 6.6) + ' 8h1.6v4h-1.6z'); } flat(pen, on ? '#8fe36b' : '#7a2a20', 'M8 21H14V27H8z'); flat(pen, BRASS, 'M20 22H33V26H20z');
      solid(pen, BLOOD, 'M-42 -28Q-42 -36 -34 -36H34Q42 -36 42 -28V-8Q42 -4 38 -4H-38Q-42 -4 -42 -8z'); flat(pen, '#8d271e', 'M-42 -11H42V-8Q42 -4 38 -4H-38Q-42 -4 -42 -8z'); flat(pen, '#d8645a', 'M-38 -30Q-37 -33 -33 -33H20V-30.4z'); solid(pen, COAL, 'M13 -41H27V-36H13z'); flat(pen, '#3d3936', 'M-26 -23H8V-21H-26zM-26 -18H8V-16H-26z');
      lines(pen, '#3a3532', 6, 'M-46 41H46M-46 -18V20M46 -18V20');
    }, size);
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
