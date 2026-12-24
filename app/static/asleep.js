'use strict';
// What the view shows while a server is off: another place, and nobody's playing. Under Minecraft's world is an old mineshaft, and at the edge of
// Zomboid's town is a house with boards on the window. It's dark and closed in there, so you see right away that the server is off. But it isn't empty.
// scenes.js says how a scene works, and events.js when the view is here. Nothing in this file reaches the server.

const COLD = '#6d83b4', DAMP = '#7f9fae', EMBERS = ['255,196,110', '255,138,42', '196,72,26'];

// ---------- the mineshaft ----------

const POST = 118;  // so far apart are the wooden supports, about
const posts = (w) => { const count = Math.max(3, Math.round(w / POST)), step = w / count; return many(count, (i) => step * (i + .5)); };
const torchAt = (w) => { const all = posts(w); return all[Math.floor(all.length / 2)]; };
const tunnelAt = (w) => { const all = posts(w); return (all[all.length - 2] + all[all.length - 1]) / 2; };
function web(pen, x, y, wide, way, strong = .34) {  // in a corner: x, y is the corner, and it hangs to one side
  pen.fillStyle = 'rgba(206,214,232,' + strong + ')';
  const dot = (a, b) => pen.fillRect(x + way * a - .6, y + b, 1.3, 1.3);
  for (const [a, b] of [[1, .16], [.72, .72], [.16, 1]]) for (let i = 0; i < wide; i += 1.7) dot(a * i, b * i);
  for (const ring of [.42, .72, .98]) for (let p = 0; p <= 1; p += .11) { const sag = 1 - Math.sin(p * Math.PI) * .14; dot(wide * ring * (1 - p) * sag, wide * ring * p * sag); }
}
function cart(pen, x, y, rim, load) {
  if (load) load();
  twice(pen, rim, (front) => { pen.fillStyle = front ? '#23242b' : rim; pen.fillRect(x - 12, y - 11, 24, 8); pen.fillRect(x - 13, y - 13, 26, 2.6); pen.fillRect(x - 8, y - 3.4, 5, 3.4); pen.fillRect(x + 3, y - 3.4, 5, 3.4); });
}
function chest(pen, x, y, open = 0) { pen.fillStyle = '#5b3a1a'; pen.fillRect(x - 9, y - 9, 18, 9); pen.fillStyle = '#8a5a28'; pen.fillRect(x - 9, y - 14 - open * 5, 18, 5); pen.fillStyle = '#6d4520'; pen.fillRect(x - 9, y - 10 - open * 5, 18, 1); if (open) { pen.fillStyle = '#140c06'; pen.fillRect(x - 8, y - 9 - open * 5, 16, open * 5); } pen.fillStyle = '#d8d4cc'; pen.fillRect(x - 1.5, y - 10.4 - open * 5, 3, 4); }
function bat(pen, x, y, t, rim, hangs = 0) {
  twice(pen, rim, (front) => {
    pen.translate(x, y); if (hangs) { pen.fillRect(-2.4, 0, 4.8, 8); pen.fillRect(-2, 7, 4, 3.4); pen.fillRect(-3.4, 1, 1.4, 6); pen.fillRect(2, 1, 1.4, 6); return; }
    const up = Math.sin(t * 26) * 3.4; pen.fillRect(-1.8, -2.6, 3.6, 5); pen.fillRect(-2, -4.4, 1.3, 2); pen.fillRect(.7, -4.4, 1.3, 2);
    for (const side of [-1, 1]) { pen.fillRect(side > 0 ? 1.6 : -5.6, -1.6 - up * .5, 4, 2.6); pen.fillRect(side > 0 ? 5 : -9, -1 - up, 4, 2.2); }
    if (front) { pen.fillStyle = '#e9e6df'; pen.fillRect(-1.2, -1.8, .8, .8); pen.fillRect(.5, -1.8, .8, .8); }
  });
}
function crawler(pen, x, y, step, way, rim, { over = 0, tall = 15 } = {}) {  // a cave spider, "over" is on the ceiling
  pen.save(); pen.translate(x, y); if (over) pen.scale(1, -1); blocky(pen, { kind: 'spider', x: 0, y: 0, tall, step, way, rim, color: '#0d1319', eye: '#ff4d3d' }); pen.restore();
}
const flames = (pen, x, y, t, size, strong = 1) => { for (let i = 0; i < 9; i++) { const p = (t * 1.5 + odd(i)) % 1; square(pen, x + (odd(i + 4) - .5) * size * (1 - p * .7), y - p * size * 1.5, size * .34 * (1 - p) + 1, 'rgba(' + EMBERS[Math.floor(p * 2.9)] + ',' + (1 - p) * strong + ')'); } };
const lamp = (pen, x, y, t, strong = 1) => { pen.fillStyle = '#6f431c'; pen.fillRect(x - 1.2, y, 2.4, 8); square(pen, x, y - 1, 3.6, '#ffd98a'); glow(pen, x, y - 1, 46 + Math.sin(t * 9) * 3 + Math.sin(t * 21) * 1.6, '255,160,70,' + .42 * strong); };
function eyes(pen, x, y, wide, color, open) { if (open <= 0) return; pen.fillStyle = color; for (const side of [-1, 1]) pen.fillRect(x + side * wide - 1.2, y - 1.2 * open, 2.4, 2.4 * open); }

VIEWS['minecraft off'] = {
  set: (w) => ({ drips: many(5, () => ({ x: some(.05, .95) * w, from: some(0, 6), every: some(4, 8) })), dust: many(16, () => [Math.random(), Math.random(), some(.4, 1), some(0, 6)]), blocks: many(Math.ceil(w / 8) * 14, () => Math.random()), top: many(Math.ceil(w / 8) + 1, (i) => 1 + Math.round(odd(i) * .9 + odd(i >> 2) * 1.1)), hangs: many(3, () => some(.1, .9) * w) }),
  still(pen, w, h, { blocks, top }) {
    const ground = h - 14, u = 8, light = torchAt(w), hole = tunnelAt(w);
    pen.fillStyle = '#1b1f2b'; pen.fillRect(0, 0, w, h);
    for (let row = 0, i = 0; row < 13; row++) for (let x = 0; x < w; x += u, i++) { const own = blocks[i], near = Math.max(0, 1 - Math.hypot(x - light, row * u - 38) / 120); pen.fillStyle = paint(mixed(mixed([24, 28, 39], [37, 43, 58], own), [74, 58, 52], near * .55)); pen.fillRect(x, row * u, u, u); if (own > .8) { pen.fillStyle = 'rgba(8,10,16,.35)'; pen.fillRect(x + 1, row * u + 5, 5, 1.4); } }
    // What nobody took home
    for (const [at, high, color] of [[.07, 40, '#d9a83c'], [.24, 26, '#7e8aa8'], [.41, 52, '#c2352b'], [.63, 34, '#4568c9'], [.93, 46, '#58d8d2']]) { const x = Math.round(at * w / u) * u; for (const [a, b] of [[1, 1], [5, 2], [3, 5], [6, 6], [0, 6]]) { pen.fillStyle = color; pen.globalAlpha = .62; pen.fillRect(x + a, high + b, 1.9, 1.9); } pen.globalAlpha = 1; }
    // The shaft goes on in there
    for (const [grow, color] of [[0, '#0d0f16'], [5, '#07080d'], [12, '#030406']]) { pen.fillStyle = color; pen.fillRect(hole - 23 + grow, ground - 46 + grow, 46 - grow * 2, 46 - grow); }
    pen.fillStyle = '#090b11'; for (let i = 0; i < top.length; i++) pen.fillRect(i * u, 0, u, top[i] * u);
    pen.fillStyle = '#39445f'; for (let i = 0; i < top.length; i++) pen.fillRect(i * u, top[i] * u, u, 1.2);
    for (const x of posts(w)) {
      const near = Math.max(0, 1 - Math.abs(x - light) / 170), wood = paint(mixed([47, 38, 38], [98, 62, 34], near)), edge = paint(mixed([78, 78, 96], [176, 112, 58], near));
      pen.fillStyle = edge; pen.fillRect(x - 31.4, 18.6, 64, 8); pen.fillStyle = wood; pen.fillRect(x - 30, 20, 60, 7); pen.fillStyle = 'rgba(0,0,0,.3)'; for (const a of [-16, 4, 19]) pen.fillRect(x + a, 23, 8, 1);
      for (const side of [-24, 19]) { pen.fillStyle = edge; pen.fillRect(x + side - 1.2, 26, 6, ground - 26); pen.fillStyle = wood; pen.fillRect(x + side, 26, 5, ground - 26); }
      web(pen, x - 18, 27, 15, 1); if (odd(Math.round(x)) > .35) web(pen, x + 30, 27, 13, 1, .22); if (odd(Math.round(x) + 1) > .4) web(pen, x + 19, 27, 11, -1, .26);
    }
    pen.fillStyle = '#08090e'; pen.fillRect(0, ground, w, 20); pen.fillStyle = '#39445f'; pen.fillRect(0, ground - .6, w, 1.4);
    // Old rails, with pieces missing
    pen.fillStyle = '#40302a'; for (let x = 4, i = 0; x < w; x += 12, i++) if (odd(i) > .16) pen.fillRect(x, ground + 1.4, 6, 2.4);
    pen.fillStyle = '#5b6377'; for (let x = 0, i = 0; x < w; x += 24, i++) if (odd(i + 9) > .2) pen.fillRect(x, ground, 24, 1.5);
  },
  where(stroll, w) { const way = Math.floor(stroll / 38) % 2 ? -1 : 1, along = stroll % 38 / 38; return { x: (way > 0 ? along : 1 - along) * (w + 60) - 30, way }; },
  draw(pen, w, h, t, { drips: all, dust, hangs }, { stroll = t, seen = 1, poked = 99, play: scene } = {}) {
    const ground = h - 14, { x, way } = this.where(stroll, w), hop = Math.sin(Math.min(1, poked / .5) * Math.PI) * 14;
    lamp(pen, torchAt(w), 35, t); flames(pen, torchAt(w), 34, t, 5);
    hangs.forEach((at, i) => bat(pen, at + Math.sin(t * 1.3 + i) * .4, 17, t, '#46536f', 1));
    for (const { x: at, from, every } of all) { const s = (t + from) % every; if (s < .8) { pen.fillStyle = 'rgba(134,166,224,.8)'; pen.fillRect(at, 16 + s * s * 128, 1.4, 3); } else if (s < 1.15) { pen.fillStyle = 'rgba(134,166,224,' + (1.15 - s) * 2 + ')'; for (const side of [-1, 1]) pen.fillRect(at + side * (s - .8) * 18, ground - 1 - Math.sin((s - .8) * 9) * 4, 1.4, 1.4); } }
    for (const [a, b, own, late] of dust) { pen.fillStyle = 'rgba(190,196,216,' + .16 * own + ')'; pen.fillRect(((a + t * .004 * own) % 1) * w, 22 + ((b + t * .008 * own) % 1) * (ground - 26) + Math.sin(t + late) * 2, 1.3, 1.3); }
    if (seen > 0) { pen.save(); pen.globalAlpha = seen; const stops = Math.sin(stroll * 1.3) > .72; crawler(pen, x, ground + 1 - hop, stops ? 0 : stroll * 9, way, COLD); pen.restore(); }
    if (scene) scene(pen, ground + 1, COLD);
  },
};
// Where something steps out of the shaft that goes on, and into the light
const outOf = (pen, w, p, draw) => { pen.save(); pen.globalAlpha *= ease(p); draw(tunnelAt(w)); pen.restore(); };
function hatOn(pen, x, y, way) { pen.fillStyle = REDS; pen.fillRect(x - 4, y - 3, 8, 3); pen.fillRect(x - 3 - way, y - 5.6, 5, 3); pen.fillStyle = SNOWY; pen.fillRect(x - 4.6, y - 1, 9.2, 2); pen.fillRect(x - way * 5 - 1.2, y - 5.6, 2.4, 2.4); }

SCENES['minecraft off'] = [
  { id: 'nest', name: 'cave spiders', time: 14, set: () => ({ all: many(6, (i) => ({ from: i * .75 + some(0, .4), over: i % 3 === 1, tall: some(12, 17), pace: some(.9, 1.2), late: some(0, 6) })) }),
    draw(pen, w, h, t, { all }, { ground, rim }) {
      for (const one of all) { const s = t - one.from, x = -20 + s * (w + 50) / 9 * one.pace; if (s > 0) crawler(pen, x, one.over ? 27 : ground, s * 13 + one.late, 1, rim, one); }
      // One comes down to have a look, and goes back up
      const x = w * .62, down = ease(during(t, 5, 7)) * (1 - ease(during(t, 9.6, 11))), y = 27 + down * 38, turn = Math.sin(t * 1.4) * .16 * down;
      if (down > 0) { pen.fillStyle = 'rgba(206,214,232,.5)'; pen.fillRect(x - .5, 26, 1, y - 30); pen.save(); pen.translate(x, 26); pen.rotate(turn * .3); pen.translate(-x, -26); crawler(pen, x, y + 2, t * 4, Math.floor(t * .9) % 2 ? 1 : -1, rim, { tall: 17 }); pen.restore(); }
    } },
  { id: 'runaway', name: 'a lost minecart', time: 13, set: () => ({ all: many(5, () => [some(-1, 1), some(.6, 1), some(0, 6)]) }),
    draw(pen, w, h, t, { all }, { ground, rim }) {  // nobody's in it. nearly nobody
      const stop = w * .5, comes = 4.4, opens = 6, p = Math.min(1, t / comes), goes = Math.max(0, t - 9.4), x = -30 + (stop + 30) * (1 - (1 - p) ** 2) + goes * goes * (w * .06 + 16), y = ground - 1, lid = ease(during(t, opens, opens + .2)) * (1 - during(t, 8.4, 8.6)), jolt = t < comes ? Math.sin(t * 29) * .6 * (1 - p) : 0;
      cart(pen, x, y + jolt, rim, () => { chest(pen, x, y - 9 + jolt, lid); });
      if (lid) glow(pen, x, y - 24, 16, '255,206,120,' + .3 * lid);
      for (const [side, own, late] of all) { const s = t - opens - late * .1; if (s > 0) bat(pen, x + side * s * 46 + Math.sin(s * 6 + late) * 7 + s * s * side * 14, y - 24 - s * 20 * own + Math.sin(s * 5) * 8, t + late, rim); }
      if (t < comes || goes) for (let i = 0; i < 5; i++) { const q = (t * 3 + i / 5) % 1; square(pen, x - 14 - q * 14, y - Math.sin(q * 3) * 6 * odd(i), 2 * (1 - q), '#ffd98a'); }
    } },
  { id: 'bats', name: 'bats', time: 9, set: () => ({ all: many(15, () => ({ late: some(0, 2.4), high: some(26, 74), pace: some(.8, 1.3), own: some(0, 6) })) }),
    draw(pen, w, h, t, { all }, { rim }) { for (const { late, high, pace, own } of all) { const s = t - late, x = -14 + s * (w + 40) / 5.4 * pace; if (s > 0 && x < w + 20) bat(pen, x, high + Math.sin(s * 3.4 + own) * 11, t + own, rim); } } },
  { id: 'explorer', name: 'an explorer', time: 15.6,
    draw(pen, w, h, t, _, { ground, rim }) {  // came down here alone, and will not do that again
      const stop = w * .5, comes = 5, drops = 6.6, sees = 8.2, runs = Math.max(0, t - sees), x = t < comes ? -24 + (stop + 24) * t / comes : stop - runs * (w * .1 + 66), way = runs || (t > 6 && t < 6.6) ? -1 : 1, hand = [x + way * 9.6, ground - 18], light = '#c9813f';
      glow(pen, ...hand, 74 + Math.sin(t * 9) * 3, '255,166,76,.42');
      steve(pen, x, ground - Math.sin(during(t, sees, sees + .3) * Math.PI) * 9, t < comes ? t * 5.4 : runs ? t * 12 : 0, way, light); square(pen, hand[0], hand[1] + 1, 2, '#6f431c'); square(pen, hand[0], hand[1] - 2.4, 3.4, '#ffd98a');
      const sx = stop + 26, down = ease(during(t, drops, drops + 1.2)), chase = Math.max(0, t - sees - .6), y = 27 + down * (ground - 27);
      if (t > drops - .2 && down < 1) { pen.fillStyle = 'rgba(206,214,232,.55)'; pen.fillRect(sx - .5, 26, 1, y - 32); }
      if (t > drops - .2) crawler(pen, sx - chase * (w * .09 + 40), y, t * (chase ? 14 : 4), -1, rim, { tall: 20 });
      for (let i = 0; i < 3; i++) if (chase > .3) crawler(pen, w + 26 + i * 22 - (chase - .3) * (w * .12 + 58), i === 1 ? 27 : ground, t * 15 + i, -1, rim, { over: i === 1 });
    } },
  { id: 'silverfish', name: 'silverfish', time: 13, set: () => ({ all: many(7, (i) => ({ way: i % 2 ? 1 : -1, pace: some(26, 58), late: some(0, .5) })) }),
    draw(pen, w, h, t, { all }, { ground, rim }) {
      const x = Math.round((w * .4) / 8) * 8, y = ground - 25, breaks = 4.6, crack = during(t, 1.6, breaks), shake = t > 3 && t < breaks ? Math.sin(t * 50) * .7 : 0, back = ease(during(t, 11.6, 12.8)), here = ease(during(t, 0, .8));
      pen.save(); pen.globalAlpha = here * (1 - back);
      if (t < breaks) { pen.fillStyle = '#59637c'; pen.fillRect(x + shake, y, 16, 16); pen.fillStyle = '#424b60'; pen.fillRect(x + 1.4 + shake, y + 1.4, 14.6, 14.6); pen.fillStyle = '#0a0c12'; [[7, 3], [5, 6], [9, 7], [3, 9], [11, 10], [7, 11], [12, 4], [2, 5], [9, 13]].forEach(([a, b], i) => { if (crack > i / 9) pen.fillRect(x + a + shake, y + b, 3, 1.6); }); }
      else { pen.fillStyle = '#07080d'; pen.fillRect(x, y, 16, 16); }
      pen.restore();
      specks(pen, x + 8, y + 16, t - breaks, ['#8b94ab', '#59637c', '#424b60'], 10, 18, 20);
      all.forEach(({ way, pace, late }, i) => {
        const s = t - breaks - late; if (s <= 0) return;
        const fall = Math.min(1, s / .35), runs = Math.max(0, s - .35), a = x + 8 + way * (fall * 9 + runs * pace * (1 + runs * .12) * (w / 700 + .5)), b = y + 14 + (ground - y - 14) * fall * fall;
        for (let k = 3; k >= 0; k--) { const size = [3.6, 4.6, 3.8, 2.4][k], wave = Math.sin(t * 22 + i - k * 1.3) * .9; pen.fillStyle = rim; pen.fillRect(a - way * k * 3.4 - size / 2 - 1, b - size - 1 + wave, size, size); pen.fillStyle = k % 2 ? '#5d6880' : '#7d879e'; pen.fillRect(a - way * k * 3.4 - size / 2, b - size + wave, size, size); }
        pen.fillStyle = '#0a0c12'; pen.fillRect(a + way, b - 3, 1, 1);
      });
    } },
  { id: 'break', name: 'a break', time: 20,
    draw(pen, w, h, t, _, { ground }) {  // no players, no work
      const x = w * .47, light = '#b8733a', here = ease(during(t, 2.4, 3.4)) * (1 - during(t, 17, 18)), off = Math.max(0, t - 17.4), beat = t * 5.6, sway = (n) => Math.max(0, Math.sin(beat + n)) * 2.2 * here;
      const at = (from, stop, late) => { const p = Math.min(1, Math.max(0, (t - late) / 2.6)); return from + (stop - from) * p; };
      pen.save(); pen.globalAlpha = here; glow(pen, x, ground - 9, 78 + Math.sin(t * 9) * 4, '255,150,60,.42'); pen.fillStyle = '#4a2f1a'; pen.fillRect(x - 8, ground - 3, 16, 3); flames(pen, x, ground - 3, t, 11);
      const box = x + 62; pen.fillStyle = '#2b1a10'; pen.fillRect(box - 7, ground - 14, 14, 14); pen.fillStyle = '#6f431c'; pen.fillRect(box - 7, ground - 14, 12.6, 12.6); pen.fillStyle = '#17120f'; pen.fillRect(box - 4, ground - 15, 7, 1.6); pen.fillStyle = '#3a2413'; pen.fillRect(box - 4, ground - 10, 7, 5);
      for (let i = 0; i < 3; i++) { const p = (t * .4 + i / 3) % 1; note(pen, box - 2 + Math.sin(i * 2.4 + t * 1.3) * 8, ground - 17 - p * 34, Math.sin(p * Math.PI) * .85); }
      pen.restore();
      const zx = at(-30, x - 27, 0) - off * 34, sx = at(w + 30, x + 29, .3) + off * 40, cx = at(-60, x - 50, .2) - off * 34;
      mob(pen, 'creeper', cx, ground - sway(1), t < 3 || off ? t * 7 : 0, off ? -1 : 1, light);
      mob(pen, 'zombie', zx, ground - sway(0), t < 2.8 || off ? t * 8 : 0, off ? -1 : 1, light);  // it finally found something to hold its arms out for
      mob(pen, 'skeleton', sx, ground - sway(2.4), t < 3 || off ? t * 8 : 0, off ? 1 : -1, light);
      if (here > .5 && !off) { pen.save(); pen.strokeStyle = '#8a5a2c'; wire(pen, 1.2, [zx + 11, ground - 19 - sway(0)], [x - 5, ground - 15]); square(pen, x - 5, ground - 15, 4, t < 11 ? '#f1ede4' : '#a5662f'); pen.restore(); }  // a marshmallow
    } },
  { id: 'eyes', name: 'who\'s there?', time: 12.6, set: (w) => ({ all: many(9, (i) => ({ x: (.08 + i * .105 + some(-.03, .03)) * w, y: some(40, 86), wide: some(1.8, 3.2), color: ['#ffb25c', '#ff4d3d', '#b9f27c', '#efeeea', '#e39bff'][i % 5], from: some(1.4, 5), blink: some(2, 3.4) })) }),
    draw(pen, w, h, t, { all }) {
      const dark = ease(during(t, .3, 1.3)) * (1 - ease(during(t, 9.3, 9.6)));  // the torch goes out, and then comes back
      pen.fillStyle = 'rgba(3,4,8,' + .86 * dark + ')'; pen.fillRect(0, 0, w, 112);
      for (const one of all) { const s = t - one.from; if (s < 0 || t > 9.3) continue; const f = s % one.blink, open = f < .16 ? Math.abs(f - .08) / .08 : 1; eyes(pen, one.x + Math.sin(t * .8 + one.from) * 1.6 + (t > 7.4 ? (w * .5 - one.x) * .02 * (t - 7.4) : 0), one.y, one.wide, one.color, Math.min(1, s * 5) * open); }
      if (t > 9.3 && t < 10.4) glow(pen, torchAt(w), 34, 90, '255,176,90,' + .4 * (1 - during(t, 9.3, 10.4)));
    } },
  { id: 'slimes', name: 'slime', time: 14,
    draw(pen, w, h, t, _, { ground }) {
      const x = w * .36, hangs = 3, lands = 3.5, splits = 6.4, green = '#5f9d4c', rim = '#a5dd86';
      const blob_ = (a, b, size, squash) => { const wide = size * (1 + squash), tall = size * (1 - squash); pen.fillStyle = rim; pen.fillRect(a - wide / 2 - 1.2, b - tall - 1.2, wide, tall); pen.fillStyle = green; pen.fillRect(a - wide / 2, b - tall, wide, tall); pen.fillStyle = '#3c6f30'; pen.fillRect(a - wide * .26, b - tall * .74, wide * .54, tall * .5); pen.fillStyle = '#122408'; pen.fillRect(a - wide * .16, b - tall * .66, size * .13, size * .13); pen.fillRect(a + wide * .16, b - tall * .66, size * .13, size * .13); pen.fillRect(a, b - tall * .4, size * .1, size * .1); };
      if (t < hangs) { const grow = ease(during(t, .4, hangs)); pen.fillStyle = green; pen.fillRect(x - 2 - grow * 6, 16, 4 + grow * 12, 3 + grow * 9); pen.fillRect(x - 1 - grow * 2, 18 + grow * 9, 2 + grow * 4, grow * 6); return; }
      if (t < splits) { const p = during(t, hangs, lands), give = t > lands ? Math.sin((t - lands) * 13) * .3 * Math.exp(-(t - lands) * 2.4) : -.12 * p; blob_(x, 34 + (ground - 34) * p * p, 22, give); specks(pen, x, ground, t - lands, [green, rim], 16, 10, 12); return; }
      specks(pen, x, ground, t - splits, [green, rim], 16, 20, 14);
      for (const [i, way, size, pace] of [[0, -1, 12, .1], [1, 1, 12, .15], [2, 1, 8, .19], [3, -1, 8, .13]]) { const s = t - splits, hop = s * 1.6 + i * .3, f = hop % 1, high = Math.sin(f * Math.PI) * 15; blob_(x + way * (6 + (Math.floor(hop) + ease(f)) * (w * pace * .55 + 9)), ground - high, size, f < .1 || f > .9 ? .22 : -.08); }
    } },
  { id: 'wrongway', name: 'a wrong turn', time: 15,
    draw(pen, w, h, t, _, { ground, rim }) {  // someone digs, and comes out where they didn't mean to
      const x = Math.round((w * .3) / 8) * 8, taps = [1.4, 2, 2.6, 3.2, 3.8], open = 4.2, shuts = 10.6, broken = [t > open, t > open + .7], y = ground - 27, looks = ease(during(t, 5.3, 5.9)) * (1 - ease(during(t, 9.4, 10))), here = t < 14.2;
      const last = taps.findLast((at) => t > at), since = last ? t - last : 9;
      if (!here) return;
      for (const i of [0, 1]) {
        const top = y + i * 13.5; if (broken[i] && t < shuts + (1 - i) * .5) { pen.fillStyle = '#ffb562'; pen.fillRect(x, top, 15, 13.6); pen.fillStyle = '#7a4a26'; pen.fillRect(x + 3, top + (i ? 0 : 3), 9, 13.6); }
        else if (t > 1.4 && !broken[i]) { pen.fillStyle = 'rgba(8,10,16,.8)'; const crack = Math.min(1, taps.filter((at) => t > at).length / 5); [[7, 3], [4, 5], [9, 7], [3, 9], [11, 9], [6, 11]].forEach(([a, b], k) => { if (i === 0 && crack > k / 6) pen.fillRect(x + a, top + b, 3, 1.5); }); }
        else if (t > shuts) { const s = t - shuts - (1 - i) * .5; pen.globalAlpha = 1 - during(t, 13, 14.2); pen.fillStyle = '#5b6577'; pen.fillRect(x, top, 15, 13.6); pen.fillStyle = '#454e60'; pen.fillRect(x + 1.2, top + 1.2, 13.8, 12.4); pen.fillStyle = '#2f3643'; for (const [a, b] of [[3, 3], [9, 5], [5, 9]]) pen.fillRect(x + a, top + b, 3, 1.6); pen.globalAlpha = 1; if (s > 0 && s < .4) specks(pen, x + 7, top + 13, s, ['#8b94ab', '#59637c'], 8, 10, 8); }
      }
      if (since < .3) for (let i = 0; i < 5; i++) square(pen, x + 7 + (odd(i + last) - .5) * 60 * since, y + 6 + (odd(i + 3) - .6) * 30 * since + 90 * since * since, 2.2, '#7a849b');
      for (const at of [open, open + .7]) specks(pen, x + 7, y + 14, t - at, ['#8b94ab', '#59637c'], 9, 14, 14);
      if (t > open && t < shuts + .5) { glow(pen, x + 7, ground - 14, 54, '255,170,80,.42'); if (looks) { const hop = t > 9 && t < 9.3 ? -3 : 0; steve(pen, x - 2 + looks * 14, ground + hop, 0 + looks * 4, Math.floor((t - 5.9) / 1.1) % 2 ? -1 : 1, '#e0934a'); } }
      if (t > 7 && t < 10.4) { const p = ease(during(t, 7, 8)); mob(pen, 'creeper', x + 58 + (1 - p) * (w * .3 + 40), ground, p < 1 ? t * 8 : 0, -1, rim); } else if (t >= 10.4) mob(pen, 'creeper', x + 58 + (t - 10.4) * (w * .12 + 26), ground, t * 6, 1, rim);
    } },
  { id: 'joyride', name: 'a joyride', time: 9, rare: true,
    draw(pen, w, h, t, _, { ground, rim }) {
      const x = -40 + t / 8.4 * (w + 160), y = ground - 1, shake = Math.sin(t * 31) * .7, hop = Math.max(0, Math.sin(t * 2.6)) ** 6 * 12;
      cart(pen, x, y - hop + shake, rim, () => { blocky(pen, { kind: 'zombie', x, y: y - 4 - hop + shake, tall: 18, step: 1.57, way: 1, rim }); }); cart(pen, x - 30, y + shake, rim, () => { beast(pen, 'chicken', x - 30, y - 8 + shake, 0, 1, rim, { u: 1 }); });
      for (let i = 0; i < 9; i++) { const q = (t * 3 + i / 9) % 1; square(pen, x - 46 - q * 20, y - Math.sin(q * 3) * 9 * odd(i), 2.4 * (1 - q), '#ffd98a'); }
      mob(pen, 'zombie', x - 92, ground, t * 12, 1, rim);  // its turn is next
    } },
  { id: 'deep', name: 'something deep', time: 15, rare: true,
    draw(pen, w, h, t, _, { ground }) {  // best to be very quiet now
      const beat = (t * 1.05) % 1, thump = t > 1 && t < 13.4 ? Math.max(0, 1 - beat * 4) : 0, dark = ease(during(t, .4, 2)) * (1 - ease(during(t, 13, 14.4))), x = w + 46 - during(t, 2.4, 13) * (w + 110), step = t * 2.6;
      pen.fillStyle = 'rgba(2,5,10,' + .55 * dark + ')'; pen.fillRect(0, 0, w, 112);
      for (let i = 0; i < 26; i++) { const p = (t * .55 + odd(i)) % 1; pen.fillStyle = 'rgba(178,186,206,' + .5 * dark * (1 - p) + ')'; pen.fillRect(odd(i + 40) * w, 16 + p * p * 60, 1.4, 1.4); }
      pen.save(); pen.translate(x, ground - Math.abs(Math.sin(step)) * 1.6); pen.scale(-1, 1);
      twice(pen, '#2f6f7d', (front) => {
        const leg = Math.sin(step) * .34; for (const s of [leg, -leg]) { pen.save(); pen.translate(0, -17); pen.rotate(s); pen.fillRect(-4, 0, 8, 17); pen.restore(); }
        pen.fillRect(-10, -45, 21, 29); pen.fillRect(-4, -61, 18, 17); pen.fillRect(-8, -67, 4, 12); pen.fillRect(13, -67, 4, 12); pen.save(); pen.translate(2, -42); pen.rotate(-leg * .8 - .16); pen.fillRect(-4, 0, 8, 31); pen.restore();
        if (front) { pen.fillStyle = 'rgba(92,226,226,' + (.4 + .6 * thump) + ')'; pen.fillRect(-7, -39, 9, 1.8); pen.fillRect(-7, -34, 9, 1.8); pen.fillRect(-7, -29, 9, 1.8); pen.fillRect(-7, -65, 2, 7); pen.fillRect(14, -65, 2, 7); }
      });
      pen.restore(); glow(pen, x + 2, ground - 34, 34 + thump * 10, '60,210,220,' + (.12 + .3 * thump) * dark);
      if (t > 1 && t < 13.4) { pen.strokeStyle = 'rgba(92,226,226,' + .3 * (1 - beat) + ')'; pen.lineWidth = 1.2; pen.beginPath(); pen.ellipse(x, ground + 2, 14 + beat * 70, 2 + beat * 6, 0, 0, 7); pen.stroke(); }
    } },
  { id: 'undertree', name: 'a tree', time: 18, days: 'christmas',
    draw(pen, w, h, t, _, { ground, rim }) {
      const x = w * .5, comes = 4, puts = 4.4, lit = ease(during(t, 6, 6.4)) * (1 - during(t, 16.6, 17.6)), off = Math.max(0, t - 15.6), stands = t > puts, sx = t < comes ? -30 + (x - 24 + 30) * t / comes : x - 24 - off * 40;
      const tree = (a, b, turn = 0) => { pen.save(); pen.translate(a, b); pen.rotate(turn); pen.fillStyle = '#5b3a1a'; pen.fillRect(-2, -5, 4, 5); for (const [wide, high, color] of [[26, 5, '#1f4a31'], [20, 13, '#255a3a'], [14, 21, '#2b6943'], [7, 29, '#33784d']]) { pen.fillStyle = '#4c9a69'; pen.fillRect(-wide / 2 - 1, -high - 9, wide, 8); pen.fillStyle = color; pen.fillRect(-wide / 2, -high - 8, wide, 8); } if (lit) { [[-9, 9], [2, 10], [8, 7], [-5, 17], [5, 18], [-2, 25], [3, 29]].forEach(([c, d], i) => { const on = .45 + .55 * Math.max(0, Math.sin(t * 2.4 + i * 2)); square(pen, c, -d, 2.6, ['#ff8a2a', '#e0483c', '#ffd98a', '#7ebeff'][i % 4]); glow(pen, c, -d, 9, ['255,138,42', '224,72,60', '255,217,138', '126,190,255'][i % 4] + ',' + .5 * on * lit); }); square(pen, 0, -39, 5, '#ffd98a'); glow(pen, 0, -39, 22, '255,217,138,' + .6 * lit); } pen.restore(); };
      pen.save(); pen.globalAlpha = 1 - during(t, 16.8, 17.8); if (lit) glow(pen, x, ground - 18, 86, '255,176,96,' + .26 * lit); if (stands) tree(x, ground); if (t > 8) { const p = during(t, 8, 8.5); present(pen, x + 18, ground - 30 * (1 - p * p), REDS); if (t > 9) present(pen, x + 28, ground - 30 * (1 - during(t, 9, 9.5) ** 2), '#3b5f94'); } pen.restore();
      if (!stands) tree(sx + 13, ground - 13, .5);
      const z = t < 7 ? w + 30 - (w + 30 - x - 46) * ease(during(t, 3.4, 7)) : x + 46 + off * 44, light = lit ? '#c98a50' : rim, joy = lit && !off ? Math.max(0, Math.sin(t * 6)) * 3 : 0;
      mob(pen, 'skeleton', sx, ground - joy, t < comes || off ? t * 6 : 0, off ? -1 : 1, light); hatOn(pen, sx + (off ? -.5 : .5), ground - joy - 26.4, off ? -1 : 1);
      mob(pen, 'zombie', z, ground - (joy ? Math.max(0, Math.sin(t * 6 + 2)) * 3 : 0), t < 7 || off ? t * 7 : 0, off ? 1 : -1, light);
      const c = -30 + (x - 48 + 30) * ease(during(t, 4.4, 8)) - off * 40; mob(pen, 'creeper', c, ground, t < 8 && t > 4.4 || off ? t * 6 : 0, off ? -1 : 1, light);
    } },
];

// ---------- the house ----------

const ROOM = { fire: .1, window: .29, sofa: .51, door: .9 };
const windowAt = (w) => Math.max(76, w * ROOM.window), sofaAt = (w) => w * ROOM.sofa, tvAt = (w) => sofaAt(w) + 66, doorAt = (w) => w * ROOM.door, fireAt = (w) => Math.max(24, w * ROOM.fire);
const PANE = { wide: 62, top: 27, tall: 38 };
const BOARDS = [[-4, 5, .07], [-2, 18, -.05], [-5, 31, .03]];
function nailed(pen, x, y, wide, turn) { pen.save(); pen.translate(x + wide / 2, y); pen.rotate(turn); pen.fillStyle = '#6f7a78'; pen.fillRect(-wide / 2 - 1, -4, wide, 7); pen.fillStyle = '#3b3630'; pen.fillRect(-wide / 2, -3, wide, 7); pen.fillStyle = 'rgba(0,0,0,.3)'; pen.fillRect(-wide * .3, 0, wide * .5, .8); pen.fillStyle = '#8f9a98'; for (const a of [-wide / 2 + 4, wide / 2 - 5]) pen.fillRect(a, -.6, 1.6, 1.6); pen.restore(); }
// Something that's outside: it's only seen between the boards
function beyond(pen, w, draw) {
  const x = windowAt(w) - PANE.wide / 2; pen.save(); pen.beginPath(); pen.rect(x, PANE.top, PANE.wide, PANE.tall); pen.clip(); draw(x); pen.restore();
  for (const [a, b, turn] of BOARDS) nailed(pen, x + a, PANE.top + b, PANE.wide + 8, turn);
  pen.fillStyle = '#4b5653'; pen.fillRect(x + PANE.wide / 2 - 1, PANE.top, 2, PANE.tall); for (const [a, b, turn] of BOARDS) nailed(pen, x + a, PANE.top + b, PANE.wide + 8, turn);
}
const night = (pen, x) => { const sky_ = pen.createLinearGradient(0, PANE.top, 0, PANE.top + PANE.tall); sky_.addColorStop(0, '#3d5670'); sky_.addColorStop(1, '#6d8a9c'); pen.fillStyle = sky_; pen.fillRect(x, PANE.top, PANE.wide, PANE.tall); pen.fillStyle = '#dfe8ee'; blob(pen, x + 46, PANE.top + 11, 5); };
function screen(pen, x, ground, draw) { pen.save(); pen.beginPath(); pen.rect(x - 11, ground - 34, 19, 15); pen.clip(); draw(x - 11, ground - 34, 19, 15); pen.restore(); }
function rat(pen, x, y, t, way, rim, runs, load) {
  twice(pen, rim, (front) => { pen.translate(x, y); pen.scale(way, 1); wire(pen, 1.1, [-5, -2.4], [-9, -1.4 + Math.sin(t * 9) * 1.2], [-13, -3]); for (const a of [-3, 3]) wire(pen, 1.2, [a, -1.6], [a + Math.sin(t * 34 + a) * (runs ? 2 : 0), 0]); blob(pen, 0, -3.4, 5.4, 3); blob(pen, 5.4, -4, 3, 2.2, .2); blob(pen, 3.6, -6.4, 1.5); if (front) { pen.fillStyle = '#ffe2a0'; blob(pen, 6.2, -4.6, .7); if (load) { pen.fillStyle = '#e8b84a'; pen.beginPath(); pen.moveTo(8, -7); pen.lineTo(15, -4); pen.lineTo(8, -2); pen.fill(); } } });
}
const sits = (pen, x, y, tall, way, rim, t) => { pen.save(); pen.beginPath(); pen.rect(x - 40, y - 60, 80, 47); pen.clip(); zed(pen, { x, y: y + 5, tall, step: 1.57, lean: Math.sin(t * .9) * .05, reach: .04, hair: 1, way }); pen.restore(); twice(pen, rim, () => { wire(pen, 4, [x, y - 13], [x + way * 12, y - 12], [x + way * 13, y]); }); };

VIEWS['zomboid off'] = {
  set: () => ({ dust: many(22, () => [Math.random(), Math.random(), some(.4, 1), some(0, 6)]) }),
  still(pen, w, h) {
    const ground = h - 16, x = windowAt(w), left = x - PANE.wide / 2, sofa = sofaAt(w), tv = tvAt(w), door = doorAt(w), fire = fireAt(w);
    const wall = pen.createLinearGradient(0, 0, 0, ground); wall.addColorStop(0, '#10181b'); wall.addColorStop(1, '#25343a'); pen.fillStyle = wall; pen.fillRect(0, 0, w, ground);
    pen.fillStyle = 'rgba(150,190,196,.045)'; for (let a = 0; a < w; a += 14) pen.fillRect(a, 10, 6, ground - 10);
    glow(pen, x, 50, 96, '120,164,190,.2');
    pen.fillStyle = '#0a1012'; pen.fillRect(0, 0, w, 10); pen.fillStyle = '#3a4c52'; pen.fillRect(0, 10, w, 1.4); pen.fillStyle = '#1a2529'; pen.fillRect(0, ground - 6, w, 6); pen.fillStyle = '#42565c'; pen.fillRect(0, ground - 6.6, w, 1);
    // The paper comes off in places
    pen.fillStyle = '#131c1f'; for (const [at, high, wide] of [[.2, 22, 13], [.42, 58, 9], [.72, 18, 11], [.81, 60, 10]]) { const a = at * w; pen.beginPath(); pen.moveTo(a, high); pen.lineTo(a + wide, high + 3); pen.lineTo(a + wide * .7, high + 14); pen.lineTo(a + 2, high + 10); pen.fill(); }
    pen.fillStyle = '#0b1113'; pen.fillRect(0, ground, w, 20); pen.fillStyle = 'rgba(120,154,164,.16)'; for (let a = 0, i = 0; a < w; a += 38, i++) { pen.fillRect(a, ground + 6, 36, .9); pen.fillRect(a - 17, ground + 12, 36, .9); }
    // The window, and the moon on the floor
    pen.fillStyle = '#4b5653'; pen.fillRect(left - 4, PANE.top - 4, PANE.wide + 8, PANE.tall + 8); pen.fillRect(left - 7, PANE.top + PANE.tall + 3, PANE.wide + 14, 3); beyond(pen, w, (a) => night(pen, a));
    for (const [a, b] of [[2, 12], [20, 11], [38, 13]]) { const beam = pen.createLinearGradient(0, PANE.top, 0, ground + 12); beam.addColorStop(0, 'rgba(170,204,224,.17)'); beam.addColorStop(1, 'rgba(170,204,224,.03)'); pen.fillStyle = beam; pen.beginPath(); pen.moveTo(left + a, PANE.top + a * .7); pen.lineTo(left + a + b, PANE.top + a * .7); pen.lineTo(left + a + b + 58, ground + 13); pen.lineTo(left + a + 40, ground + 13); pen.fill(); }
    // The fireplace: cold since a long time
    pen.fillStyle = '#4a5a5f'; pen.fillRect(fire - 21, ground - 39, 42, 4); pen.fillStyle = '#1c282c'; pen.fillRect(fire - 18, ground - 35, 36, 36); pen.fillStyle = '#17211f'; pen.fillRect(fire - 11, 11, 22, ground - 50); pen.fillStyle = 'rgba(127,159,174,.16)'; for (let r = 0; r < 5; r++) for (let c = 0; c < 4; c++) pen.fillRect(fire - 18 + c * 9 + (r % 2 ? 4 : 0), ground - 34 + r * 7, 7, .9);
    pen.fillStyle = '#04070a'; pen.fillRect(fire - 11, ground - 24, 22, 25); pen.fillStyle = '#263236'; pen.fillRect(fire - 8, ground - 3, 16, 3); pen.fillStyle = '#5e6e70'; pen.fillRect(fire - 13, ground - 46, 6, 7); pen.fillRect(fire + 8, ground - 44, 3, 5);
    // A door nobody uses anymore
    pen.fillStyle = '#4b5653'; pen.fillRect(door - 17, ground - 56, 34, 57); pen.fillStyle = '#1d2628'; pen.fillRect(door - 14, ground - 53, 28, 54); pen.fillStyle = '#131a1c'; for (const [a, b] of [[-10, -49], [2, -49], [-10, -26], [2, -26]]) pen.fillRect(door + a, ground + b, 8, 19); pen.fillStyle = '#a8894a'; blob(pen, door - 10, ground - 28, 1.6);
    // The sofa, and the tv
    twice(pen, DAMP, (front) => { pen.fillStyle = front ? '#141d20' : '#58737c'; pen.fillRect(sofa - 27, ground - 27, 10, 26); pen.fillRect(sofa - 27, ground - 14, 52, 11); pen.fillRect(sofa + 17, ground - 19, 9, 17); pen.fillRect(sofa - 25, ground - 3, 4, 6); pen.fillRect(sofa + 20, ground - 3, 4, 6); });
    twice(pen, DAMP, (front) => { pen.fillStyle = front ? '#141b1d' : '#58737c'; pen.fillRect(tv - 17, ground - 15, 34, 16); pen.fillRect(tv - 15, ground - 38, 31, 23); pen.strokeStyle = pen.fillStyle; wire(pen, 1, [tv - 1, ground - 38], [tv - 9, ground - 51]); wire(pen, 1, [tv + 1, ground - 38], [tv + 8, ground - 49]); });
    pen.fillStyle = '#7f9fae'; blob(pen, tv + 12, ground - 32, 1.2); blob(pen, tv + 12, ground - 28, 1.2);
    pen.fillStyle = '#42565c'; pen.fillRect(sofa - 14, 24, 21, 15); pen.fillStyle = '#172124'; pen.fillRect(sofa - 12, 26, 17, 11);  // a picture that hangs crooked in every other house too
    if (w > 640) { const shelf = w * .75; twice(pen, DAMP, (front) => { pen.fillStyle = front ? '#141c1f' : '#4d656d'; pen.fillRect(shelf - 21, ground - 60, 42, 61); }); for (let r = 0; r < 4; r++) { pen.fillStyle = '#0a0f11'; pen.fillRect(shelf - 18, ground - 57 + r * 14.6, 36, 12); for (let b = 0; b < 8; b++) if (odd(r * 9 + b) > .3) { pen.fillStyle = ['#3e4f4a', '#55433b', '#3a4a5c', '#4c4a3a'][Math.floor(odd(r + b * 3) * 4)]; pen.fillRect(shelf - 17 + b * 4.3, ground - 53 + r * 14.6 + odd(b + r) * 2, 3.4, 8 - odd(b + r) * 2); } } }
    pen.strokeStyle = 'rgba(206,220,224,.2)'; for (const [a, way] of [[2, 1], [w - 2, -1]]) { for (const [c, d] of [[24, 3], [17, 14], [4, 22]]) wire(pen, .7, [a, 11], [a + way * c, 11 + d]); for (const s of [.45, .8]) wire(pen, .7, [a + way * 24 * s, 11 + 3 * s], [a + way * 16 * s, 11 + 13 * s], [a + way * 4 * s, 11 + 22 * s]); }
  },
  where(stroll, w) { const way = Math.floor(stroll / 31) % 2 ? -1 : 1, along = Math.min(1, (stroll % 31) / 13); return { x: (way > 0 ? along : 1 - along) * (w + 50) - 25, way }; },  // it crosses the room, and stays away for a while
  draw(pen, w, h, t, { dust }, { stroll = t, seen = 1, poked = 99, play: scene, bare } = {}) {
    const ground = h - 16, { x, way } = this.where(stroll, w), left = windowAt(w) - 31, tv = tvAt(w), hop = Math.sin(Math.min(1, poked / .4) * Math.PI) * 11;
    // The tv only has snow, and it barely lights the room
    const tick = Math.floor(t * 9); screen(pen, tv, ground, (a, b, wide, tall) => { pen.fillStyle = '#55666d'; pen.fillRect(a, b, wide, tall); for (let i = 0; i < 46; i++) { pen.fillStyle = odd(i + tick * 3) > .5 ? 'rgba(204,220,226,.34)' : 'rgba(10,16,20,.4)'; pen.fillRect(a + odd(i * 3 + tick) * wide, b + odd(i * 7 + tick) * tall, 2.4, 1.3); } pen.fillStyle = 'rgba(220,234,240,.16)'; pen.fillRect(a, b + (t * 7 % (tall + 6)) - 4, wide, 3); });
    glow(pen, tv - 2, ground - 26, 44, '150,196,212,' + (.17 + Math.sin(t * 5) * .015 + Math.sin(t * 13) * .01));
    for (const [a, b, own, late] of dust) { const p = (b + t * .012 * own) % 1; pen.fillStyle = 'rgba(206,226,236,' + .42 * own * Math.sin(p * Math.PI) + ')'; pen.fillRect(left + a * 56 + p * 46 + Math.sin(t * .6 + late) * 4, PANE.top + 6 + p * 66, 1.1, 1.1); }
    if (seen > 0) { pen.save(); pen.globalAlpha = seen; const stops = Math.sin(stroll * 1.9) > .8; rat(pen, x, ground + 6 - hop, stroll, way, DAMP, !stops); pen.restore(); }
    // The boards on the door
    const door = doorAt(w); if (!bare) for (const [b, turn] of [[-44, .16], [-29, -.12], [-13, .08]]) nailed(pen, door - 20, ground + b, 40, turn);
    if (scene) scene(pen, ground + 3, DAMP);
  },
};

SCENES['zomboid off'] = [
  { id: 'outside', name: 'someone outside', time: 14, fixed: true, set: () => ({ them: many(4, (i) => ({ ...shuffler(), tall: 46 * some(.94, 1.08), late: i * 1.7 + some(0, .8) })) }),
    draw(pen, w, h, t, { them }, { ground }) {
      beyond(pen, w, (a) => { night(pen, a); for (const one of them) { const s = t - one.late, stop = one === them[1], x = a - 24 + (stop ? Math.min(s, 4) + Math.max(0, s - 7) : s) * 15; if (s > 0) walker(pen, { ...one, x, y: PANE.top + 52, step: one.from + (stop && s > 4 && s < 7 ? 0 : s * 3), color: '#0c1418', way: 1 }); } });
      const passes = Math.max(0, Math.sin(during(t, 2, 11) * Math.PI)); pen.fillStyle = 'rgba(10,16,20,' + .16 * passes + ')'; pen.fillRect(0, 11, w, ground);  // and they take the moon with them
    } },
  { id: 'knock', name: 'a knock', time: 13, fixed: true,
    draw(pen, w, h, t, _, { ground, rim }) {
      const door = doorAt(w), hits = [1.4, 1.9, 3.6, 4, 4.4, 6.4, 6.6, 6.8, 7, 7.2], last = hits.findLast((at) => t > at), since = last ? t - last : 9, hard = last > 6 ? 1.6 : 1;
      if (since < .5) { const p = 1 - since / .5; for (let i = 0; i < 10; i++) { pen.fillStyle = 'rgba(200,212,214,' + p * .7 + ')'; pen.fillRect(door - 16 + odd(i + last * 3) * 32, ground - 58 + since * since * 170 + odd(i) * 30, 1.4, 1.4); } pen.strokeStyle = 'rgba(190,220,232,' + .5 * p + ')'; pen.lineWidth = 1.2; for (const r of [0, 6]) { pen.beginPath(); pen.arc(door - 6, ground - 30, 10 + r + since * 26 * hard, 2.5, 3.8); pen.stroke(); } }
      // The top board gives up
      const falls = Math.max(0, t - 7.3), y = Math.min(ground - 2, ground - 47 + falls * falls * 260), turn = .16 + Math.min(1, falls * 2.4) * 1.3 - ease(during(t, 7.72, 7.9)) * 1.4; if (falls) { pen.fillStyle = '#1d2628'; pen.fillRect(door - 14, ground - 53, 28, 12); pen.globalAlpha = 1 - during(t, 11.6, 12.8); nailed(pen, door - 20, y, 40, turn); pen.globalAlpha = 1; if (t > 7.7 && t < 8.6) puff(pen, door, ground, 22, '150,170,176,' + .3 * (1 - during(t, 7.7, 8.6))); if (t > 11.6) { pen.globalAlpha = during(t, 11.6, 12.8); nailed(pen, door - 20, ground - 47, 40, .16); pen.globalAlpha = 1; } }
      const x = sofaAt(w) - 2, up = ease(during(t, 1.6, 2)) * (1 - ease(during(t, 7.4, 7.6))) + ease(during(t, 9.6, 10.2)) * (1 - ease(during(t, 12, 12.8)));  // somebody was asleep on the sofa
      pen.save(); pen.beginPath(); pen.rect(x - 30, 0, 60, ground - 17); pen.clip(); twice(pen, rim, (front) => { const b = ground - 14 - up * 13; blob(pen, x, b, 5.4); wire(pen, 7, [x, b + 6], [x - 1, b + 18]); if (front) { pen.fillStyle = '#dfeaee'; blob(pen, x + 1.6, b - .6, 1); blob(pen, x + 4.2, b - .6, 1); } }); pen.restore();
    } },
  { id: 'cheese', name: 'some cheese', time: 13.6,
    draw(pen, w, h, t, _, { ground, rim }) {
      const x = w * .5, y = ground + 5, comes = 3, sniff = 4.8, takes = 5.4, runs = Math.max(0, t - takes), other = 5.9; const near = x - 13, a = t < comes ? -20 + (near + 20) * ease(t / comes) : t < sniff ? near : near + 5 * during(t, sniff, takes) + runs * (w * .1 + 46), got = t > takes;
      if (!got) { pen.globalAlpha = ease(during(t, 0, .5)); pen.fillStyle = '#f0c95c'; pen.beginPath(); pen.moveTo(x - 5, y); pen.lineTo(x + 6, y); pen.lineTo(x + 6, y - 6); pen.fill(); pen.fillStyle = '#b98a2a'; blob(pen, x + 3, y - 2, 1); blob(pen, x, y - 1.2, .7); pen.globalAlpha = 1; }
      rat(pen, a, y, t, 1, rim, t < comes || got, got);
      for (let i = 0; i < 4; i++) { const s = t - other - i * .34; if (s > 0) rat(pen, -16 + s * (w * .1 + 52), y + (i % 2) * 2.4, t + i, 1, rim, 1); }  // and the whole family after it
      if (t > 3.2 && t < sniff) { pen.fillStyle = 'rgba(223,234,238,.9)'; const b = Math.min(1, (t - 3.2) * 5); pen.fillRect(a - 1, y - 20 - b * 2, 2, 6); pen.fillRect(a - 1, y - 12 - b * 2, 2, 2); }
    } },
  { id: 'signal', name: 'a signal', time: 13.4, fixed: true, set: () => ({ one: shuffler() }),
    draw(pen, w, h, t, { one }, { ground: floor }) {
      const ground = floor - 3, tv = tvAt(w), on = 2.2, dance = 6.4, off = 11.4, tick = Math.floor(t * 12);
      if (t < on || t > off + .5) return;
      const strong = ease(during(t, on, on + .3)) * (1 - ease(during(t, off, off + .3)));
      glow(pen, tv - 2, ground - 26, 92, (t < dance ? '190,200,190,' : '255,170,96,') + .36 * strong);
      screen(pen, tv, ground, (a, b, wide, tall) => {
        if (t > off) { pen.fillStyle = '#0a1013'; pen.fillRect(a, b, wide, tall); pen.fillStyle = '#e9f4f8'; const p = 1 - during(t, off, off + .4); pen.fillRect(a + wide / 2 * (1 - p), b + tall / 2 - .7, wide * p, 1.4); return; }
        if (t < dance) { ['#d8d8d0', '#cfc24a', '#4fb8bf', '#4fae55', '#b858b0', '#c0463c', '#4158b0'].forEach((color, i) => { pen.fillStyle = color; pen.fillRect(a + i * wide / 7, b, wide / 7 + .5, tall * .72); }); pen.fillStyle = '#12181a'; pen.fillRect(a, b + tall * .72, wide, tall * .28); pen.fillStyle = '#e9f0f2'; for (let i = 0; i < 5; i++) pen.fillRect(a + 3 + i * 2.8, b + tall * .82, 1.8, 1.4); }
        else { const beat = 5 + (t - dance) * 2; pen.fillStyle = '#c0602a'; pen.fillRect(a, b, wide, tall); pen.fillStyle = '#e89a52'; blob(pen, a + wide / 2, b + tall, 9, 6); for (const [off_, tall_] of [[-5.6, 9.5], [5.6, 9.5], [0, 12]]) dancer(pen, { x: a + wide / 2 + off_, y: b + tall - .6, tall: tall_, beat, rim: '#ffcf94', hair: 1 }); }
        if (t < on + .4) for (let i = 0; i < 30; i++) { pen.fillStyle = odd(i + tick) > .5 ? 'rgba(230,240,244,.6)' : 'rgba(10,16,20,.6)'; pen.fillRect(a + odd(i * 3 + tick) * wide, b + odd(i * 7 + tick) * tall, 4, 1.4); }
      });
      if (t > dance && t < off) for (let i = 0; i < 3; i++) { const p = (t * .45 + i / 3) % 1; note(pen, tv - 4 + Math.sin(i * 2.4 + t) * 12, ground - 40 - p * 26, Math.sin(p * Math.PI) * .8); }
      const p = ease(during(t, dance, dance + .9)) * (1 - ease(during(t, off, off + .5)));  // someone looks up from behind the sofa
      if (p > 0) { pen.save(); pen.beginPath(); pen.rect(0, 0, w, ground - 27); pen.clip(); zed(pen, { ...one, hair: 2, x: sofaAt(w) - 27, y: ground + 24 - p * 24, step: 1.57, lean: .1 + Math.sin(t * 6.28) * .1, reach: .05, way: 1 }); pen.restore(); }
    } },
  { id: 'couch', name: 'nothing on', time: 21, fixed: true, set: () => ({ one: { ...shuffler(), hair: 1 }, two: { ...shuffler(), hair: 3 } }),
    draw(pen, w, h, t, { one, two }, { ground, rim }) {  // old habits
      const sofa = sofaAt(w), y = ground, seat = (who, stop, comes, sat, leaves) => {
        const off = Math.max(0, t - leaves), p = ease(during(t, comes, comes + .5)) * (1 - ease(during(t, leaves - .5, leaves)));
        if (t < sat) return;
        if (t > comes + .2 && t < leaves - .2) return sits(pen, stop, y - 1 + (1 - p) * -4, who.tall, 1, rim, t + sat);
        const x = t < comes + .3 ? -26 + (stop + 26) * during(t, sat, comes) : stop - off * (w * .1 + 14); zed(pen, { ...who, x, y: y + 1, step: who.from + t * 4, reach: .5, way: off ? -1 : 1 });
      };
      seat(one, sofa + 5, 5, 0, 17.4); seat(two, sofa - 9, 9, 4, 18);
      if (t > 10 && t < 16.8) { const p = during(t, 11, 11.5) * (1 - during(t, 12.4, 12.8)); pen.fillStyle = '#c0463c'; const hand = sofa + 13, b = y - 17 - p * 7; pen.beginPath(); pen.moveTo(hand - 3.4, b - 5); pen.lineTo(hand + 3.4, b - 5); pen.lineTo(hand + 2.4, b + 2); pen.lineTo(hand - 2.4, b + 2); pen.fill(); pen.fillStyle = '#f2e3b8'; for (const a of [-2.4, 0, 2.4]) blob(pen, hand + a, b - 5.6, 1.5); if (p > .3) for (let i = 0; i < 4; i++) { const s = (t * 1.6 + i / 4) % 1; blob(pen, hand - 2 + i * 1.6, b - 8 - Math.sin(s * 3) * 7 + s * 9, 1); } }  // popcorn
    } },
  { id: 'power', name: 'the power', time: 11.6, fixed: true,
    draw(pen, w, h, t, _, { ground }) {
      const x = w * .4, on = 2.4, dies = 8.6, glows = t < on ? 0 : t < on + .5 ? (Math.sin((t - on) * 13) > 0 ? .5 : .15) : t < 7.4 ? 1 : t < dies ? .55 + .3 * Math.sin(t * 9) : Math.max(0, .4 - (t - dies) * 1.4), here = appears(t, this.time);
      pen.save(); pen.globalAlpha = here; pen.fillStyle = '#4d6067'; pen.fillRect(x - .5, 11, 1.2, 13); pen.fillStyle = glows ? paint(mixed([60, 60, 52], [226, 168, 92], glows)) : '#2c393d'; pen.beginPath(); pen.moveTo(x - 4, 23); pen.lineTo(x + 4, 23); pen.lineTo(x + 11, 32); pen.lineTo(x - 11, 32); pen.fill(); pen.restore();
      if (glows) { const cone = pen.createLinearGradient(0, 32, 0, ground + 8); cone.addColorStop(0, 'rgba(255,200,120,' + .42 * glows + ')'); cone.addColorStop(1, 'rgba(255,200,120,' + .05 * glows + ')'); pen.fillStyle = cone; pen.beginPath(); pen.moveTo(x - 10, 32); pen.lineTo(x + 10, 32); pen.lineTo(x + 62, ground + 9); pen.lineTo(x - 62, ground + 9); pen.fill(); glow(pen, x, 34, 120, '255,190,110,' + .26 * glows); }
      const runs = Math.max(0, t - on - .7); for (let i = 0; i < 3; i++) { const from = x - 26 + i * 25, way = i === 1 ? -1 : 1, a = from + way * runs * (90 + i * 24); if (t > on && a > -20 && a < w + 20) { pen.save(); pen.globalAlpha = t < on + .5 ? glows : 1; rat(pen, a, ground + 4 + i * 1.6, t, way, '#c99a5c', runs > 0); pen.restore(); } }  // so that's who lives here
      if (t > dies && t < dies + .7) for (let i = 0; i < 8; i++) { const s = t - dies; pen.fillStyle = 'rgba(255,206,130,' + (1 - s / .7) + ')'; pen.fillRect(x + (odd(i) - .5) * 60 * s, 32 + s * 20 * odd(i + 2) + 90 * s * s, 1.5, 1.5); }
    } },
  { id: 'stormy', name: 'a storm outside', time: 13, fixed: true, set: () => ({ them: many(6, () => ({ ...shuffler(), tall: 42 * some(.92, 1.1) })), all: many(40, () => [Math.random(), Math.random(), some(.7, 1)]) }),
    draw(pen, w, h, t, { them, all }, { ground }) {
      const here = appears(t, this.time, 1), strong = Math.max(flash(t - 4), flash(t - 7.6), flash(t - 10)), left = windowAt(w) - 31, shown = t > 7.6;
      pen.save(); pen.globalAlpha = here; beyond(pen, w, (a) => {
        pen.fillStyle = paint(mixed([26, 36, 48], [196, 214, 236], strong * .85)); pen.fillRect(a, PANE.top, PANE.wide, PANE.tall);
        if (shown) them.forEach((one, i) => walker(pen, { ...one, x: a + 2 + i * 12, y: PANE.top + 48, step: 1.57 + Math.sin(t * 1.2 + i) * .2, reach: .1, lean: .06, color: '#080d11', way: i % 2 ? 1 : -1 }));  // they weren't there a moment ago
        pen.strokeStyle = 'rgba(176,204,226,.5)'; pen.lineWidth = .8; pen.beginPath(); for (const [x, y, own] of all) { const b = (y + t * 1.9 * own) % 1.2 * PANE.tall; pen.moveTo(a + x * 70 - b * .2, PANE.top + b); pen.lineTo(a + x * 70 - b * .2 - 1.6, PANE.top + b + 6); } pen.stroke();
      }); pen.restore();
      if (strong) { pen.fillStyle = 'rgba(190,212,236,' + .1 * strong + ')'; pen.fillRect(0, 0, w, 112); for (const a of [2, 20, 38]) { pen.fillStyle = 'rgba(206,226,244,' + .26 * strong + ')'; pen.beginPath(); pen.moveTo(left + a, PANE.top + a * .7); pen.lineTo(left + a + 12, PANE.top + a * .7); pen.lineTo(left + a + 72, ground + 10); pen.lineTo(left + a + 42, ground + 10); pen.fill(); } }
      const drip = (t * .9) % 1, px = w * .42; pen.save(); pen.globalAlpha = here; pen.fillStyle = 'rgba(160,196,216,.8)'; pen.fillRect(px, 12 + drip * drip * (ground - 24), 1.4, 3); twice(pen, DAMP, () => { pen.beginPath(); pen.moveTo(px - 7, ground - 6); pen.lineTo(px + 8, ground - 6); pen.lineTo(px + 6, ground + 4); pen.lineTo(px - 5, ground + 4); pen.fill(); }); if (drip < .3) { pen.fillStyle = 'rgba(160,196,216,' + (1 - drip * 3) + ')'; for (const side of [-1, 1]) pen.fillRect(px + side * drip * 20, ground - 8 - Math.sin(drip * 10) * 5, 1.3, 1.3); } pen.restore();
    } },
  { id: 'shelter', name: 'a quiet night', time: 21, fixed: true,
    draw(pen, w, h, t, _, { ground }) {
      const x = w * .41, comes = 4, down = ease(during(t, 4.4, 5)), wakes = 17, off = Math.max(0, t - wakes - .3), lit = ease(during(t, 5.6, 6)) * (1 - ease(during(t, 16.4, 16.8))), y = ground + 4, light = lit ? '#c98e4e' : DAMP, eats = lit && t < 13 ? Math.max(0, Math.sin(t * 2.6)) ** 3 : 0;
      if (lit) { glow(pen, x + 25, y - 9, 66 + Math.sin(t * 8) * 2, '255,176,90,' + .4 * lit); }
      if (t > 5.2 && t < wakes) { pen.fillStyle = '#d9d2bf'; pen.fillRect(x + 23.4, y - 6, 3.2, 6); if (lit) { pen.fillStyle = '#ffd98a'; blob(pen, x + 25, y - 8.4 - Math.sin(t * 11) * .3, 1.3, 2.6); } }
      if (down < 1 || off) alive(pen, { x: t < comes ? -26 + (x + 26) * t / comes : x + off * (w * .11 + 16), y: y + down * (off ? 0 : 6), tall: WALKS, pack: 1, hat: 1, step: t < comes ? t * 5.8 : off ? off * 5.8 : null, rim: DAMP });
      else { sitter(pen, x, y, 1, light); pen.save(); pen.translate(x + 9, y - 9 - eats * 8); pen.fillStyle = '#8f9aa0'; pen.fillRect(-2, -2, 5, 5); pen.fillStyle = '#a8432f'; pen.fillRect(-2, -.8, 5, 2.4); pen.restore(); twice(pen, light, () => blob(pen, x - 12, y - 7, 5.4, 7)); }
      if (t > 7.4 && t < 15) beyond(pen, w, (a) => { night(pen, a); walker(pen, { tall: 46, lean: .2, reach: .6, hair: 2, x: a - 20 + (t - 7.4) * 14, y: PANE.top + 52, step: t * 3, color: '#0c1418', way: 1 }); });
      if (t > 9 && t < 11.6) { const p = Math.min(1, (t - 9) * 4) * (1 - during(t, 11.2, 11.6)); pen.fillStyle = 'rgba(223,234,238,' + .9 * p + ')'; for (const a of [0, 4, 8]) blob(pen, x + 14 + a, y - 31, 1.2); }
    } },
  { id: 'reach', name: 'a hand', time: 13, fixed: true,
    draw(pen, w, h, t, _, { ground, rim }) {
      const left = windowAt(w) - 31, sill = PANE.top + PANE.tall + 3, vase = left + 15, inn = ease(during(t, 1.6, 2.6)) * (1 - ease(during(t, 9, 9.7))), feels = Math.sin(t * 2.2) * 5 * during(t, 2.6, 3.4) * (1 - during(t, 5, 5.4)), tips = during(t, 5.4, 5.7), falls = Math.max(0, t - 5.7), gone = ease(during(t, 11.6, 12.8)), here = ease(during(t, 0, .8));
      const from = [left + 44, PANE.top + 27], elbow = [from[0] - 13 * inn + feels * .4, from[1] + 4 * inn], hand = [from[0] - (25 + tips * 8) * inn + feels, from[1] + 5 * inn - tips * 3];
      const y = Math.min(ground + 2, sill + falls * falls * 190), broke = y >= ground + 2;
      pen.save(); pen.globalAlpha = here * (1 - gone); pen.translate(vase - Math.min(1, tips) * 5 - falls * 12, y);
      if (!broke) { pen.rotate(-tips * .8 - falls * 5); pen.strokeStyle = '#4f7350'; wire(pen, 1.1, [0, -7], [-1, -14]); pen.fillStyle = '#c9654a'; blob(pen, -1, -15, 2.4); pen.fillStyle = '#86a3ac'; blob(pen, 0, -4, 3.4, 4); pen.fillRect(-1.8, -9, 3.6, 3); } else { const s = Math.min(1, (falls - .47) * 3); pen.fillStyle = '#86a3ac'; for (let i = 0; i < 6; i++) pen.fillRect((odd(i) - .5) * 26 * s, -Math.sin(s * 3.14) * 6 * odd(i + 3), 3, 2); pen.strokeStyle = '#4f7350'; wire(pen, 1.1, [3, 0], [10, -1]); pen.fillStyle = '#c9654a'; blob(pen, 11, -1, 2.2); }
      pen.restore();
      if (inn > .02) twice(pen, '#b7d3de', (front) => { pen.strokeStyle = front ? '#1b2a24' : '#b7d3de'; wire(pen, 5, from, elbow, hand); for (const a of [-.7, -.2, .3, .8]) wire(pen, 1.7, hand, [hand[0] - Math.cos(a) * 6, hand[1] + Math.sin(a) * 6 + Math.sin(t * 7 + a * 3) * 1]); });
      if (broke && falls < 1.2) for (let i = 0; i < 2; i++) { pen.strokeStyle = 'rgba(190,220,232,' + .5 * (1 - (falls - .47) / .73) + ')'; pen.lineWidth = 1.1; pen.beginPath(); pen.arc(vase - 11, ground, 8 + i * 6 + (falls - .47) * 20, 3.6, 5.8); pen.stroke(); }
    } },
  { id: 'lodger', name: 'a lodger', time: 15,  fixed: true,
    draw(pen, w, h, t, _, { ground, rim }) {  // a raccoon moved in
      const fire = fireAt(w), y = ground + 3, stop = sofaAt(w) + 38, out = 2.2, comes = 6, naps = 7.4, wakes = 12.2, off = Math.max(0, t - wakes - .3), sleep = ease(during(t, naps - .8, naps)) * (1 - ease(during(t, wakes - .3, wakes))), x = t < comes ? fire + 2 + (stop - fire - 2) * during(t, out + .4, comes) : stop - off * (w * .14 + 30), way = off ? -1 : 1, runs = t > out + .4 && t < comes || off;
      if (t < out) { if (t > .7) for (const side of [-2.4, 2.4]) { pen.fillStyle = '#ffe2a0'; if (t % 1.3 > .12) blob(pen, fire + side, ground - 13, 1.1); } return; }
      pen.save(); pen.globalAlpha = 1 - during(t, 14.2, 14.9); const hop = runs ? Math.abs(Math.sin(t * 12)) * 2 : 0, low = sleep * 3;
      twice(pen, rim, () => { if (sleep < .5) for (const a of [-6, -3, 5, 7]) wire(pen, 2.2, [x + a, y - 5 - hop], [x + a + (runs ? Math.sin(t * 22 + a) * 3 : 0), y]); blob(pen, x, y - 7.4 - hop + low, 9.4 - sleep, 5.2 + sleep); if (sleep < .5) wire(pen, 5, [x - way * 7, y - 8 - hop], [x - way * 14, y - 12 - hop], [x - way * 19, y - 10 - hop]); else wire(pen, 5, [x - 8, y - 5], [x - 1, y - 2], [x + 9, y - 3]); const fx = x + way * (10 - sleep * 3), fy = y - 10 - hop + low * 1.6; blob(pen, fx, fy, 5.4, 4.6); for (const a of [-3.4, 3]) blob(pen, fx + a, fy - 4.2, 1.8); blob(pen, fx + way * 4.6, fy + 1.4, 2.6, 1.8); });
      const fx = x + way * (10 - sleep * 3), fy = y - 10 - hop + low * 1.6; pen.fillStyle = 'rgba(214,220,222,.7)'; pen.fillRect(fx - 4.4, fy - 2.8, 8.8, 1.1); if (sleep < .5) { pen.fillStyle = '#ffe2a0'; for (const a of [-1.4, 2.6]) blob(pen, fx + a * way, fy - .4, .95); pen.strokeStyle = 'rgba(214,220,222,.6)'; wire(pen, 1.3, [x - way * 12, y - 13.4 - hop], [x - way * 12.6, y - 8.6 - hop]); wire(pen, 1.3, [x - way * 16, y - 13.4 - hop], [x - way * 16.6, y - 8.8 - hop]); }
      else for (let i = 0; i < 2; i++) { const p = (t * .45 + i / 2) % 1, s = 2 + p * 2.6, a = x + 14 + p * 9, b = y - 17 - p * 20; pen.strokeStyle = 'rgba(206,226,236,' + Math.sin(p * Math.PI) * .8 + ')'; wire(pen, 1.1, [a, b], [a + s, b], [a, b + s], [a + s, b + s]); }
      pen.restore();
    } },
  { id: 'phone', name: 'a call', time: 16, rare: true, fixed: true, set: () => ({ one: { ...shuffler(), hair: 2 } }),
    draw(pen, w, h, t, { one }, { ground, rim }) {
      const x = w * .4, y = ground + 2, picks = 6.4, hangs = 11.2, here = appears(t, this.time), rings = t < picks && t % 1.9 < 1, stop = x + 15, z = t < 5.8 ? w + 24 - (w + 24 - stop) * during(t, 1.4, 5.8) : stop + Math.max(0, t - 12) * (w * .1 + 16), held = ease(during(t, picks - .3, picks)) * (1 - ease(during(t, hangs - .3, hangs)));
      pen.save(); pen.globalAlpha = here; twice(pen, rim, () => { pen.fillRect(x - 9, y - 19, 18, 2.4); pen.fillRect(x - 1.2, y - 17, 2.4, 17); pen.fillRect(x - 6, y - 1.4, 12, 1.6); });
      const shake = rings ? Math.sin(t * 60) * .8 : 0; pen.fillStyle = '#e07d6c'; pen.fillRect(x - 5 + shake - 1, y - 25, 10, 6); pen.fillStyle = '#8e2f25'; pen.fillRect(x - 5 + shake, y - 24.4, 10, 5.4); pen.fillStyle = '#e9e0d2'; blob(pen, x + shake, y - 21.6, 1.8);
      const cup = [x + shake + held * 13, y - 27 - held * 6 + (rings ? -1 : 0)]; pen.save(); pen.translate(...cup); pen.rotate(held * 1.5); pen.fillStyle = '#b23c30'; pen.fillRect(-7, -1.6, 14, 2.4); pen.fillRect(-7, -1, 3.4, 3.6); pen.fillRect(3.6, -1, 3.4, 3.6); pen.restore(); if (held) { pen.strokeStyle = '#8e2f25'; pen.lineWidth = 1; pen.beginPath(); pen.moveTo(x + 4, y - 20); pen.quadraticCurveTo(x + 9, y - 12, ...cup); pen.stroke(); }
      if (rings) { pen.strokeStyle = 'rgba(233,224,210,.65)'; pen.lineWidth = 1.1; for (const side of [0, Math.PI]) for (const r of [12, 16]) { pen.beginPath(); pen.arc(x, y - 23, r + Math.sin(t * 30), side - .4, side + .4); pen.stroke(); } }
      pen.restore();
      zed(pen, { ...one, x: z, y: y + 2, step: one.from + (t < 5.8 ? t * 3.8 : t > 12 ? t * 4 : 0), reach: held ? .55 : .3, lean: held ? .05 : one.lean, way: t > 12 ? 1 : -1 });
      says(pen, stop + 18, y - 44, 'brains?', Math.min(1, (t - 7.4) * 5) * (1 - during(t, 10.5, 10.8)));
    } },
  { id: 'chimney', name: 'down the chimney', time: 17, days: 'christmas', fixed: true, set: () => ({ one: { ...shuffler(), hair: 0 } }),
    draw(pen, w, h, t, { one }, { ground, rim }) {  // not the one you hoped for
      const x = fireAt(w), y = ground, soot = [1, 1.9, 2.7], lands = 6.2, out = 7.4, legs = ease(during(t, 3, 3.6)) * (t < lands - .2 ? 1 : 0), goes = Math.max(0, t - out - .8), z = x + ease(during(t, out, out + .8)) * 26 + goes * (w * .09 + 8), drops = out + 2.6;
      const box = x + 26 + 1.8 * (w * .09 + 8);
      for (const at of [...soot, lands]) { const s = t - at; if (s > 0 && s < 1.1) { puff(pen, x, y - 5, 12 + s * 15, '120,134,140,' + .5 * (1 - s / 1.1)); for (let i = 0; i < 7; i++) { pen.fillStyle = 'rgba(20,24,26,' + (1 - s) + ')'; pen.fillRect(x + (odd(i + at) - .5) * 24, y - 22 + s * s * 40, 2, 2); } } }
      if (legs) { pen.save(); pen.beginPath(); pen.rect(x - 11, y - 27, 22, 28); pen.clip(); const kick = Math.sin(t * 13) * 3; for (const side of [-1, 1]) { pen.strokeStyle = '#93b0bc'; wire(pen, 5, [x + side * 3 - 1, y - 28], [x + side * 4 + kick * side - 1, y - 22 + legs * 10]); pen.strokeStyle = REDS; wire(pen, 4.4, [x + side * 3, y - 28], [x + side * 4 + kick * side, y - 22 + legs * 10]); pen.strokeStyle = SNOWY; wire(pen, 4.4, [x + side * 4 + kick * side, y - 21 + legs * 10], [x + side * 4 + kick * side, y - 20 + legs * 10]); pen.fillStyle = '#11181a'; blob(pen, x + side * 4 + kick * side + 1.4, y - 16 + legs * 10, 3.6, 2.2); } pen.restore(); }
      if (t > lands) {
        const up = ease(during(t, lands + .3, out)), hat = [z + one.tall * (.1 + one.lean * .4), y + 1 - one.tall * .92]; pen.save(); if (t < out) { pen.beginPath(); pen.rect(x - 11, y - 25, 40, 40); pen.clip(); }
        pen.save(); pen.translate(z, y + 1); pen.rotate((1 - up) * 1.3); zed(pen, { ...one, x: 0, y: 0, step: one.from + goes * 4, reach: .7, way: 1 }); santaHat(pen, hat[0] - z, hat[1] - y - 1, .8); if (t < drops) { pen.fillStyle = '#6b4a2c'; blob(pen, -8, -17, 7, 8); pen.strokeStyle = '#4a321c'; wire(pen, 1.2, [-3, -24], [3, -27]); } pen.restore(); pen.restore();
      }
      if (t > drops) { const s = Math.min(1, (t - drops) / .4); pen.globalAlpha = 1 - during(t, 15.8, 16.8); [REDS, '#2f6b45', '#3b5f94'].forEach((color, i) => present(pen, box - 12 + i * 11, y + 3 + i % 2 * 2 - (1 - s * s) * 14, color)); pen.globalAlpha = 1; }
    } },
];

// ---------- stories ----------

// Longer ones, with someone in them. Some are funny, some aren't: a good dog, a bad bite, a picture on the wall.
const says = (pen, x, y, text, strong) => { if (strong <= 0) return; pen.save(); pen.globalAlpha *= strong; pen.font = '600 8.5px Inter, sans-serif'; const wide = pen.measureText(text).width + 12; pen.fillStyle = '#dfe8ea'; pen.beginPath(); pen.roundRect(x - wide / 2, y - 14, wide, 14, 5); pen.fill(); pen.beginPath(); pen.moveTo(x - 6, y - 1); pen.lineTo(x - 9, y + 5); pen.lineTo(x + 1, y - 1); pen.fill(); pen.fillStyle = '#1b2629'; pen.textAlign = 'center'; pen.fillText(text, x, y - 4); pen.restore(); };
const ponders = (pen, x, y, t, strong) => { for (const i of [0, 1, 2]) { pen.fillStyle = 'rgba(223,234,238,' + strong * (.35 + .6 * Math.max(0, Math.sin(t * 3 - i))) + ')'; blob(pen, x + i * 4, y, 1.2); } };
function candle(pen, x, y, t, lit, tall = 6) { pen.fillStyle = '#d9d2bf'; pen.fillRect(x - 1.6, y - tall, 3.2, tall); if (lit <= 0) return; glow(pen, x, y - tall - 3, 62 + Math.sin(t * 8) * 2, '255,176,90,' + .4 * lit); pen.fillStyle = '#ffd98a'; blob(pen, x, y - tall - 2.4 - Math.sin(t * 11) * .3, 1.3, 2.6 * lit); }
// A dog: it stands (0), sits (1) or lies down (2), and goes from one to the other
function hound(pen, x, y, way, rim, { pose = 0, step = 0, wag = 0, low = 0 } = {}) {
  const all = [[[-8, -11], [6, -12], [11, -18], [6, 0], [-8, 0]], [[-6, -4], [3, -13], [7, -20], [6, 0], [-1, 0]], [[-8, -4], [5, -4], [13, -5], [13, -1], [-3, -1]]], i = Math.min(1, Math.floor(pose)), p = ease(pose - i);
  const [rump, chest, head, front, back] = all[i].map(([a, b], k) => [a + (all[i + 1][k][0] - a) * p, b + (all[i + 1][k][1] - b) * p]), run = (late) => (pose ? 0 : Math.sin(step + late) * 5);
  head[1] += low * 4; twice(pen, rim, () => { pen.translate(x, y); pen.scale(way, 1); for (const [from, to, late] of [[chest, front, 0], [chest, front, 3.1], [rump, back, 1.6], [rump, back, 4.7]]) wire(pen, 2.5, from, [to[0] + run(late), to[1] - (pose ? 0 : Math.max(0, Math.cos(step + late)) * 1.6)]); wire(pen, 7, rump, chest); wire(pen, 5, chest, head); blob(pen, ...head, 3.7); wire(pen, 3, head, [head[0] + 6, head[1] + 1.6]); wire(pen, 2.6, [head[0] - 1, head[1] - 2.6], [head[0] - 4, head[1] + 1 + low * 2]); wire(pen, 2.1, [rump[0] - 2, rump[1] - 1], [rump[0] - 7, rump[1] - 5 + Math.sin(wag) * 3.4 + low * 5], [rump[0] - 9, rump[1] - 8 + Math.sin(wag) * 5 + low * 9]); });
}
const club = (pen, x, y, way, turn, rim) => { const from = [x + way * 5, y - 33]; pen.save(); pen.strokeStyle = rim; wire(pen, 3.4, [from[0] - 1, from[1] - 1], [from[0] + way * Math.sin(turn) * 17 - 1, from[1] - Math.cos(turn) * 17 - 1]); pen.strokeStyle = '#4a3220'; wire(pen, 3, from, [from[0] + way * Math.sin(turn) * 17, from[1] - Math.cos(turn) * 17]); pen.restore(); };
function bones(pen, x, y, tilt = 0, off = 0) {  // sits there, and has for years
  pen.strokeStyle = pen.fillStyle = '#b9bfae'; pen.lineCap = pen.lineJoin = 'round'; wire(pen, 1.8, [x, y], [x - 1, y - 17]); for (const b of [-6, -9.5, -13]) wire(pen, 1.3, [x - 4.4, y + b + 1], [x, y + b], [x + 4.4, y + b + 1]); wire(pen, 1.7, [x, y], [x + 11, y - 1], [x + 12, y + 12]); wire(pen, 1.6, [x - 1, y - 15], [x + 5, y - 8], [x + 11, y - 5]);
  pen.save(); pen.translate(x - 1 + off * 11, y - 21 + off * off * 17); pen.rotate(tilt + off * 5); blob(pen, 0, 0, 4.6, 5); pen.fillRect(-2.4, 3, 5.4, 3.4); pen.fillStyle = '#11181a'; blob(pen, .2, 0, 1.2); blob(pen, 3, 0, 1.1); pen.fillRect(-1, 4.4, 3.6, .8); pen.restore();
}
// To another place, and back, in one move: the camera goes on to the right, and one world runs over into the other. Later it goes on to the right
// again, and is back where it began. What's drawn already is home.
const GOES = 3.2, sheets = [];
function trip(pen, w, t, time, draw) {
  const inn = ease(t / GOES), out = ease((t - time + GOES) / GOES);
  if (inn >= 1 && out <= 0) return draw(pen);
  if (inn <= 0 || out >= 1) return;
  const now = pen.getTransform(), { width, height } = pen.canvas, seam = (1 - (out > 0 ? out : inn)) * width, wide = Math.min(width * .34, (width - seam) * .8, seam * 1.4 + 1);
  const [home, there] = [0, 1].map((i) => { const one = sheets[i] ||= document.createElement('canvas'); if (one.width !== width || one.height !== height) Object.assign(one, { width, height }); const ink = one.getContext('2d'); ink.setTransform(1, 0, 0, 1, 0, 0); ink.globalCompositeOperation = 'source-over'; ink.clearRect(0, 0, width, height); return ink; });
  home.drawImage(pen.canvas, 0, 0);
  there.save(); there.setTransform(now); draw(there); there.restore();
  const [from, to] = out > 0 ? [there, home] : [home, there], soft = to.createLinearGradient(0, 0, wide, 0);
  for (const p of [0, .25, .5, .75, 1]) soft.addColorStop(p, 'rgba(0,0,0,' + ease(p) + ')');
  to.setTransform(1, 0, 0, 1, 0, 0); to.globalAlpha = 1; to.globalCompositeOperation = 'destination-in'; to.fillStyle = soft; to.fillRect(0, 0, width, height);
  pen.save(); pen.globalAlpha = 1; pen.setTransform(1, 0, 0, 1, 0, 0);
  pen.drawImage(from.canvas, seam - width, 0);
  pen.save(); pen.translate(seam * 2, 0); pen.scale(-1, 1); pen.beginPath(); pen.rect(seam - wide - 2, 0, wide + 2, height); pen.clip(); pen.drawImage(from.canvas, seam - width, 0); pen.restore();  // it goes on a bit past its edge, mirrored, so there's something to run over into
  pen.drawImage(to.canvas, seam, 0);
  pen.restore();
}

SCENES['zomboid off'].push(
  { id: 'gooddog', name: 'a good dog', time: 23, fixed: true,
    draw(pen, w, h, t, _, { ground, rim }) {  // still waits for them, every night
      const y = ground + 4, door = doorAt(w), stop = door - 32, comes = 4.4, steps = [7.4, 8, 8.6, 9.2, 9.8, 10.4, 11, 11.6], sits = ease(during(t, 4.8, 5.4)), hopes = during(t, 7.4, 7.8) * (1 - during(t, 12.4, 13)), lies = ease(during(t, 14.4, 15.4)), low = during(t, 12.6, 13.6);
      steps.forEach((at, i) => { const s = t - at; if (s > 0 && s < .7) { pen.strokeStyle = 'rgba(190,220,232,' + .5 * (1 - s / .7) * (1 - Math.abs(i - 3) / 6) + ')'; pen.lineWidth = 1.1; pen.beginPath(); pen.ellipse(door - 24 + i * 7, y - 3, 3 + s * 9, 1 + s * 2, 0, 0, 7); pen.stroke(); } });  // someone walks by out there
      if (hopes) { const x = door - 12 + during(t, 7.4, 12) * 26; pen.fillStyle = 'rgba(4,8,10,' + .75 * hopes + ')'; pen.fillRect(Math.min(x, door + 9), y - 6, 5, 2.4); }
      pen.save(); pen.globalAlpha = 1 - during(t, 21.6, 22.8); hound(pen, t < comes ? -20 + (stop + 20) * t / comes : stop, y, 1, rim, { pose: sits + lies, step: t < comes ? t * 11 : 0, wag: hopes ? t * 20 : t < comes ? t * 8 : Math.sin(t) * .4, low: low * (1 - lies * .6) }); pen.restore();
      if (t > 16.4 && t < 17.6) { pen.fillStyle = 'rgba(206,226,236,' + .3 * Math.sin((t - 16.4) / 1.2 * Math.PI) + ')'; blob(pen, stop + 24 + (t - 16.4) * 5, y - 5, 2.4 + (t - 16.4) * 2, 1.6); }  // a sigh
    } },
  { id: 'bitten', name: 'a bad bite', time: 24.5, set: () => ({ one: { ...shuffler(), tall: WALKS, hair: 2, reach: .7, lean: .24 } }),
    draw(pen, w, h, t, { one }, { ground, rim }) {
      const x = w * .4, y = ground + 4, comes = 5, wax = 1 - during(t, 6, 14.6) * .7, lit = ease(during(t, 6.2, 6.6)) * (1 - ease(during(t, 14.6, 15))), wakes = 17.4, off = Math.max(0, t - 19.6), light = paint(mixed(mixed([127, 159, 174], [201, 142, 78], lit), [116, 150, 96], during(t, 10, 15) * .6)), head = ease(during(t, 11.6, 13.6));
      if (t > 5.8) { candle(pen, x + 26, y, t, lit * (t > 13 ? .7 + .3 * Math.sin(t * 9) : 1), 2 + wax * 6); if (t > 8) { pen.save(); pen.translate(x + 15, y - .6); pen.rotate(-.1); pen.fillStyle = '#cfc8b4'; pen.fillRect(-4, -1.4, 8, 2.4); pen.restore(); } }
      if (t < comes + .4) { const limp = Math.abs(Math.sin(t * 2.6)); alive(pen, { x: -24 + (x + 24) * Math.min(1, t / comes) + limp * 2, y: y + limp * 1.4, tall: WALKS, hat: 1, step: t < comes ? t * 5.2 : null, rim: DAMP }); }
      else if (t < wakes) { pen.save(); pen.translate(x, y); pen.rotate(-head * .16); sitter(pen, 0, 0, 1, light, { up: t > 6.8 && t < 7.8 }); pen.restore(); twice(pen, light, () => { pen.save(); pen.translate(x + 2.4 - head * 2, y - 20 + head * 1.6); pen.beginPath(); pen.arc(0, 0, 3.9, Math.PI, 0); pen.fill(); wire(pen, 1.3, [-4, 0], [6, .4]); pen.restore(); }); const wrap = during(t, 8.4, 9.6); if (wrap) { pen.strokeStyle = '#d9d6ca'; wire(pen, 2.4, [x + 2.6, y - 11], [x + 2.6 + wrap * 1.6, y - 8.6]); } if (t > 9 && t < 14) for (let i = 0; i < 2; i++) { const p = (t * .55 + i / 2) % 1; pen.fillStyle = 'rgba(206,226,236,' + .22 * Math.sin(p * Math.PI) * (1 - head * .7) + ')'; blob(pen, x + 9 + p * 8, y - 20 - p * 4, 1.4 + p * 2.6); } }
      else trips(pen, { ...one, x: x + off * (w * .1 + 10), y, step: one.from + (off ? off * 3.6 : Math.sin(t * 5) * .2), way: 1 }, 1 - ease(during(t, wakes, 19)));
      if (t > 14.7 && t < 16.4) { const p = (t - 14.7) / 1.7; pen.strokeStyle = 'rgba(206,216,220,' + .5 * (1 - p) + ')'; wire(pen, 1.2, [x + 26, y - 5], [x + 26 + Math.sin(t * 4) * 2, y - 11 - p * 6], [x + 27 - Math.sin(t * 4) * 2, y - 17 - p * 10]); }
    } },
  { id: 'breach', name: 'they got in', time: 20, fixed: true, bare: [2.9, 14.2], set: () => ({ one: { ...shuffler(), hair: 1 }, two: { ...shuffler(), hair: 3 } }),
    draw(pen, w, h, t, { one, two }, { ground, rim }) {
      const G = ground - 3, door = doorAt(w), y = ground + 3, x = door - 44, bang = [.7, 1.4, 1.8, 2.5, 2.9], last = bang.findLast((at) => t > at), since = last ? t - last : 9, open = 2.9, hits = [5, 8.2], taps = [11.7, 12.7, 13.7];
      if (since < .4 && t < 3.4) for (let i = 0; i < 12; i++) { const s = since; pen.fillStyle = 'rgba(200,212,214,' + (1 - s / .4) * .8 + ')'; pen.fillRect(door - 18 + odd(i + last * 3) * 34 - s * 40 * odd(i), G - 54 + odd(i + 5) * 48 + s * s * 120, 1.6, 1.6); }
      if (t > open) {
        const shut = ease(during(t, 10.4, 11.2)); pen.fillStyle = '#04080a'; pen.fillRect(door - 14, G - 53, 28, 54); const night_ = pen.createLinearGradient(0, G - 53, 0, G); night_.addColorStop(0, 'rgba(92,124,146,.6)'); night_.addColorStop(1, 'rgba(20,30,36,.4)'); pen.fillStyle = night_; pen.fillRect(door - 14, G - 53, 28, 54);
        const wide = 6 + 22 * shut; pen.fillStyle = '#1d2628'; pen.fillRect(door + 14 - wide, G - 53, wide, 54); pen.fillStyle = '#58737c'; pen.fillRect(door + 14 - wide, G - 53, 1.2, 54);
        [[-44, .16, -58], [-29, -.12, -34], [-13, .08, -76]].forEach(([b, turn, fly], i) => {
          const s = t - open, lands = Math.min(s, .55 + i * .04), gone = 1 - during(t, 10.8, 11.6), back = taps[i];
          if (gone > 0) { pen.save(); pen.globalAlpha = gone; nailed(pen, door - 20 + fly * lands, Math.min(y - 2 - i, G + b - 40 * lands + 280 * lands * lands), 40, turn + (lands < .55 ? s * 9 * (i % 2 ? -1 : 1) : .05 * i)); pen.restore(); }
          if (t > back - .5) { pen.save(); pen.globalAlpha = during(t, back - .5, back - .2); nailed(pen, door - 20, G + b, 40, turn); pen.restore(); }
        });
      }
      // Two come through it
      [[one, 3.1], [two, 6.4]].forEach(([who, from], i) => {
        const hit = hits[i], s = t - from, near = door + 4 - Math.min(1, s / (hit - from)) * 26, down = ease(during(t, hit + .06, hit + .65)), fade = 1 - during(t, 13.4, 15.4); if (s < 0 || fade <= 0) return;
        pen.save(); pen.globalAlpha = fade; stain(pen, near + 16, y + 1, t - hit - .6, 11); felled(pen, { ...who, x: near + down * 5, y: y - i, step: who.from + Math.min(s, hit - from) * 4, way: -1, lost: !i && t > hit ? 'head' : '' }, down); if (!i) piece(pen, 'head', near - 3, y - 28, t - hit, 1, y, 1.1); pen.restore(); spray(pen, near - 2, y - 27, t - hit, 1, 7 + i * 5, 1.5);
      });
      const off = Math.max(0, t - 17), swing = hits.reduce((all, hit) => all + ease(during(t, hit - .12, hit + .06)) * (1 - ease(during(t, hit + .4, hit + .9))), 0), tap = taps.reduce((all, at) => all + Math.max(0, 1 - Math.abs(t - at) * 5), 0), works = ease(during(t, 9.4, 10.4)) * (1 - ease(during(t, 14.4, 15.4))), a = -24 + (x + 24) * Math.min(1, t / 2) + works * 21 - off * (w * .11 + 20), rests = t > 15.4 && t < 17;
      alive(pen, { x: a, y: y + (rests ? 1.4 : 0), tall: WALKS, hat: 1, run: t < 2 ? 1 : 0, step: t < 2 ? t * 11 : off ? off * 5.6 : t > 9.4 && t < 10.4 || t > 14.4 && t < 15.4 ? t * 6 : null, way: off ? -1 : 1, up: off || rests ? 0 : 1, rim });
      if (!off && !rests && t > 1.4) club(pen, a, y, 1, t > 10.8 ? .4 + tap * .9 : -.8 + swing * 2.6, rim);
      if (rests) for (let i = 0; i < 2; i++) { const p = (t * 1.2 + i / 2) % 1; pen.fillStyle = 'rgba(206,226,236,' + .3 * Math.sin(p * Math.PI) + ')'; blob(pen, a + 8 + p * 9, y - 33 - p * 3, 1.6 + p * 2.6); }
    } },
  { id: 'tally', name: 'one more day', time: 17, fixed: true,
    draw(pen, w, h, t, _, { ground, rim }) {
      const y = ground + 3, left = tvAt(w) + 23, x = doorAt(w) - 18, comes = 4, off = Math.max(0, t - 14), lit = ease(during(t, 1, 4)) * (1 - ease(during(t, 14.4, 16.4))), marks = 53, a = t < comes ? w + 24 + (x - w - 24) * t / comes : x + off * 26;
      glow(pen, a - 12, y - 32, 62 + Math.sin(t * 8) * 2, '255,176,90,' + .42 * Math.min(1, lit * 1.4));
      const line = (i, p) => { const five = i % 5 === 4, group = Math.floor(i / 5), gx = left + group % 4 * 9.5, gy = 25 + Math.floor(group / 4) * 11, from = five ? [gx - 1.6, gy + 6.4] : [gx + i % 5 * 1.9, gy], to = five ? [gx + 7.4, gy + 1] : [gx + i % 5 * 1.9 + odd(i) * .7 - .3, gy + 7.4]; wire(pen, .95, from, [from[0] + (to[0] - from[0]) * p, from[1] + (to[1] - from[1]) * p]); };
      pen.strokeStyle = 'rgba(226,216,192,' + .8 * lit + ')'; for (let i = 0; i < marks; i++) line(i, 1);
      if (t > 6) { pen.strokeStyle = 'rgba(255,236,200,' + lit + ')'; line(marks, during(t, 6, 6.5)); }
      if (t > 6 && t < 7) for (let i = 0; i < 4; i++) { const s = t - 6; pen.fillStyle = 'rgba(220,214,196,' + (1 - s) * .7 + ')'; pen.fillRect(left + 22 + odd(i) * 5, 54 + s * s * 40 + odd(i + 2) * 6, 1.1, 1.1); }
      alive(pen, { x: a, y, tall: WALKS, pack: 1, step: t < comes ? t * 5.4 : off ? t * 5.4 : null, way: off ? 1 : -1, up: 1, rim: '#c98e4e' });
    } },
  { id: 'radio', name: 'anyone there?', time: 24,
    draw(pen, w, h, t, _, { ground, rim }) {
      const x = w * .38, y = ground + 4, r = x + 28, here = appears(t, this.time, 1), calls = [2.6, 5.2], answer = 13.4, jump = ease(during(t, answer + .7, answer + 1.1)), light = t > answer ? '#d99a52' : rim, waves = (from, color, inn) => { for (let i = 0; i < 3; i++) { const s = t - from - i * .3; if (s > 0 && s < 1.2) { pen.strokeStyle = 'rgba(' + color + ',' + .75 * Math.sin(s / 1.2 * Math.PI) + ')'; pen.lineWidth = 1.2; const size = inn ? 26 - s * 18 : 5 + s * 18; for (const side of [0, Math.PI]) { pen.beginPath(); pen.arc(r + 6, y - 24, size, side - .6, side + .6); pen.stroke(); } } } };
      pen.save(); pen.globalAlpha = here;
      twice(pen, light, () => { pen.fillRect(r - 9, y - 11, 18, 11); wire(pen, 1.1, [r + 6, y - 11], [r + 6, y - 24]); }); const strong = t > answer ? 1 : .45 + .2 * Math.sin(t * 5); pen.fillStyle = 'rgba(255,180,90,' + strong + ')'; pen.fillRect(r - 6, y - 8.6, 7, 2.6); pen.fillStyle = '#55666d'; blob(pen, r + 5, y - 5, 2.4); glow(pen, r, y - 7, t > answer ? 48 : 17, '255,170,80,' + .36 * strong);
      if (jump < .5) { pen.save(); pen.translate(x, y); pen.rotate(during(t, 8.6, 10) * .12); sitter(pen, 0, 0, 1, light, { up: calls.some((at) => t > at - .2 && t < at + 1.2) }); pen.restore(); }
      else { const off = Math.max(0, t - 21.4); alive(pen, { x: x + 3, y: y - Math.abs(Math.sin(during(t, 14.4, 16) * Math.PI * 2)) * 6, tall: WALKS, step: null, up: t > 14.4 && t < 21, rim: light }); }
      pen.restore();
      for (const at of calls) waves(at, '190,214,226'); ponders(pen, r + 2, y - 33, t, during(t, 7.4, 8) * (1 - during(t, 12.6, 13))); for (const at of [answer, 16, 18.6]) waves(at, '255,184,104', 1);
      if (t > 18) waves(17.3, '190,214,226');
    } },
  { id: 'portrait', name: 'a picture on the wall', time: 21, fixed: true, set: () => ({ one: { ...shuffler(), tall: 38, hair: 1, reach: .3, lean: .16 } }),
    draw(pen, w, h, t, { one }, { ground, rim }) {  // somewhere in there, it knows
      const cx = sofaAt(w) - 3.5, y = ground + 5, stop = cx - 25, comes = 6, off = Math.max(0, t - 16), then = ease(during(t, 8.6, 10)) * (1 - ease(during(t, 13.4, 14.8))), sees = ease(during(t, 6.6, 8)) * (1 - ease(during(t, 16, 18))), warm = '#d99a52';
      glow(pen, cx, 32, 34 + then * 40, '255,186,110,' + (.2 * sees + .3 * then));
      pen.save(); pen.globalAlpha = sees; pen.fillStyle = '#a98a5a'; pen.fillRect(cx - 10.5, 24, 21, 15); pen.fillStyle = '#d8c49a'; pen.fillRect(cx - 8.5, 26, 17, 11); pen.fillStyle = '#3a2c20'; for (const [a, tall] of [[-4.6, 7.4], [0, 4.4], [4.4, 6.8]]) { blob(pen, cx + a, 37 - tall, 1.3); pen.fillRect(cx + a - 1.4, 38.4 - tall, 2.8, tall - 1.4); } pen.restore();
      const x = t < comes ? -22 + (stop + 22) * t / comes : stop + off * (w * .1 + 6);
      if (then < 1) { pen.save(); pen.globalAlpha = 1 - then; zed(pen, { ...one, x, y, step: t < comes || off ? one.from + t * 3.4 : one.from + Math.sin(t * 1.2) * .12, lean: one.lean - sees * .14, reach: one.reach + ease(during(t, 7.4, 8.4)) * (1 - during(t, 15, 16)) * .7, way: 1 }); pen.restore(); }
      if (then > 0) { const sway = Math.sin(t * 2.4) * .16; pen.save(); pen.globalAlpha = then * .95; alive(pen, { x, y, tall: 41, step: 1.57 + sway, rim: warm }); alive(pen, { x: x - 13, y, tall: 24, step: 1.57 - sway * 2, up: 1, rim: warm }); alive(pen, { x: x + 15, y, tall: 38, step: 1.57 + sway, way: -1, rim: warm }); pen.restore(); }
    } },
  { id: 'birthday', name: 'a birthday', time: 23, fixed: true,
    draw(pen, w, h, t, _, { ground, rim }) {  // you take the guests you get
      const x = w * .43, y = ground + 5, here = appears(t, this.time, 1), blown = 15, lit = ease(during(t, 2.2, 2.6)) * (1 - ease(during(t, blown, blown + .15))), light = lit ? '#c98e4e' : rim, guests = t > 5.4 && t < 21.6, party = (a, b, size) => { pen.fillStyle = '#ff8a2a'; pen.beginPath(); pen.moveTo(a - 3.4 * size, b); pen.lineTo(a + 3.4 * size, b); pen.lineTo(a + .4, b - 8 * size); pen.fill(); pen.fillStyle = '#ffe2a0'; blob(pen, a + .4, b - 8.4 * size, 1.3 * size); };
      if (guests) beyond(pen, w, (a) => { night(pen, a); [[14, 1, 5.4, 0], [33, -1, 7, 1], [50, -1, 8.2, 0]].forEach(([b, way, from, hat], i) => { const up = ease(during(t, from, from + .9)) * (1 - ease(during(t, 20, 21.4))), sway = t > 9.6 && t < blown ? Math.sin(t * 3.2) * 2.4 : 0, top = PANE.top + 18 + (1 - up) * 28 + i % 2 * 3; pen.fillStyle = '#0c1418'; blob(pen, a + b + sway, top, 5, 6); blob(pen, a + b + sway * .6, top + 16, 8, 11); if (hat) party(a + b + sway, top - 4.4, .9); }); });
      pen.save(); pen.globalAlpha = here; sitter(pen, x, y, 1, light, { up: t > 16 && t < 17.4 }); party(x + 2.6, y - 21.6, .85);
      pen.fillStyle = '#8f9aa0'; pen.fillRect(x + 21, y - 6, 8, 6); pen.fillStyle = '#a8432f'; pen.fillRect(x + 21, y - 4.4, 8, 3); candle(pen, x + 25, y - 6, t, lit, 3.4); pen.restore();
      if (t > 9.4 && t < blown - .6) for (let i = 0; i < 3; i++) { const p = (t * .34 + i / 3) % 1; note(pen, (i === 1 ? x + 6 : windowAt(w) + 20) + Math.sin(i * 2.4 + t) * 7, (i === 1 ? y - 30 : 60) - p * 22, Math.sin(p * Math.PI) * .7); }
      if (t > 16.2 && t < 20) for (let i = 0; i < 26; i++) { const s = t - 16.2, a = -.4 - odd(i) * 2.4; pen.save(); pen.globalAlpha = here * (1 - during(t, 18.8, 20)); pen.translate(x + 12 + Math.cos(a) * 34 * odd(i + 3) * Math.min(1, s * 2.4) + Math.sin(t * 3 + i) * 1.5, Math.min(y, y - 24 + Math.sin(a) * 22 * Math.min(1, s * 2.6) + s * s * 11)); pen.rotate(t * 3 + i); pen.fillStyle = ['#ff8a2a', '#efeeea', '#7ebeff', '#e0483c'][i % 4]; pen.fillRect(-1, -.7, 2, 1.4); pen.restore(); }
    } },
  { id: 'roommate', name: 'good company', time: 21, fixed: true,
    draw(pen, w, h, t, _, { ground, rim }) {
      const G = ground - 3, sofa = sofaAt(w), y = G - 13, here = appears(t, this.time, 1), offers = ease(during(t, 5, 5.6)) * (1 - ease(during(t, 8, 8.6))), falls = during(t, 9.4, 10), back = ease(during(t, 14, 15)), off = falls * (1 - back), reaches = ease(during(t, 13, 13.6)) * (1 - ease(during(t, 15, 15.6)));
      pen.save(); pen.globalAlpha = here; bones(pen, sofa - 9, y, Math.sin(t * .4) * .05 + during(t, 8.4, 9.4) * .4 * (1 - back), off * 1.2);
      twice(pen, rim, () => { const b = y - 25; blob(pen, sofa + 9, b + (t > 10.4 && t < 12.6 ? .8 : 0), 4, 4.4); wire(pen, 7, [sofa + 8, y - 16], [sofa + 7, y - 2]); wire(pen, 4, [sofa + 8, y - 1], [sofa + 18, y - 2], [sofa + 19, y + 13]); const hand = [sofa + 15 - Math.max(offers, reaches) * 17, y - 10 - offers * 2 - reaches * 8]; wire(pen, 3, [sofa + 7, y - 15], [sofa + 11 - Math.max(offers, reaches) * 7, y - 9], hand); });
      const can = [sofa + 15 - offers * 17, y - 13 - offers * 2]; pen.fillStyle = '#8f9aa0'; if (!reaches) { pen.fillRect(can[0] - 2.4, can[1] - 3, 5, 5.4); pen.fillStyle = '#a8432f'; pen.fillRect(can[0] - 2.4, can[1] - 1.8, 5, 2.6); }
      pen.restore(); ponders(pen, sofa + 5, y - 38, t, during(t, 10.6, 11) * (1 - during(t, 12.4, 12.8)));
      says(pen, sofa + 14, y - 34, 'want some?', during(t, 5.4, 5.7) * (1 - during(t, 7.6, 8))); says(pen, sofa + 14, y - 34, 'same.', during(t, 16.4, 16.7) * (1 - during(t, 18.8, 19.2)));
    } },
  { id: 'hiding', name: 'don\'t breathe', time: 20, fixed: true, set: () => ({ one: { ...shuffler(), hair: 1 }, two: shuffler() }),
    draw(pen, w, h, t, { one, two }, { ground, rim }) {
      const sofa = sofaAt(w), y = ground + 3, x = sofa - 38, stop = sofa + 6, comes = 6, sniffs = 11, turns = 11.8, off = Math.max(0, t - 16.4), low = t > 1.6 && !off;
      if (low) { sitter(pen, x, y, 1, rim); const f = t % 2.7; pen.fillStyle = '#eef5f7'; if (f > .14) { blob(pen, x + 3.4, y - 20, .9); blob(pen, x + 5.6, y - 20, .8); } } else alive(pen, { x: off ? x - off * (w * .12 + 30) : -24 + (x + 24) * t / 1.6, y, tall: WALKS, run: 1, step: t * 11, way: off ? -1 : 1, rim });
      const a = t < comes ? w + 26 + (stop - w - 26) * during(t, 1.6, comes) : t < turns ? stop - during(t, 7.4, 8.6) * 10 : stop - 10 + (t - turns) * (w * .11 + 16);
      zed(pen, { ...one, x: a, y: y + 1, step: one.from + (t < comes || t > turns || t > 7.4 && t < 8.6 ? t * 4 : 0), lean: one.lean + (t > 8.6 && t < sniffs ? .16 + Math.sin(t * 7) * .04 : 0), way: t > turns ? 1 : -1 });
      if (t > 4) zed(pen, { ...two, x: t < 12.4 ? w + 26 - Math.min(5, t - 4) * (w * .06) : w + 26 - w * .3 + (t - 12.4) * (w * .1 + 14), y: y + 2, step: two.from + (t < 9 || t > 12.4 ? t * 4 : 0), way: t < 12.4 ? -1 : 1 });
      if (t > 10.6) rat(pen, sofa - 24 + (t - 10.6) * (w * .15 + 44), y + 3, t, 1, rim, 1);  // saved by a mouse
      if (t > 14 && t < 15.6) { const p = (t - 14) / 1.6; pen.fillStyle = 'rgba(206,226,236,' + .34 * Math.sin(p * Math.PI) + ')'; blob(pen, x + 10 + p * 10, y - 20 - p * 3, 1.6 + p * 4, 1.4 + p * 2.6); }
    } },
  { id: 'street', name: 'out in the street', time: 29, trip: true, fixed: true, set: () => ({ rain: many(70, () => [Math.random(), Math.random(), some(.6, 1)]), them: many(9, shuffler) }),
    draw(pen, w, h, t, { rain, them }) {
      trip(pen, w, t, this.time, (pen) => {
        const v = 27, s = (t - 1) * v, y = 101, x = w * .3 + 0, step = t * 5.4, end = 23.4, stops = t > 21.4, go = Math.min(t, 21.4), far = (go - 1) * v, dark = ease(during(t, 22.6, 22.7)), seen = [w * .36, y - 21];
        const air = pen.createLinearGradient(0, 0, 0, 112); air.addColorStop(0, '#0b1218'); air.addColorStop(1, '#2b3b46'); pen.fillStyle = air; pen.fillRect(0, 0, w, 112);
        const strip = (k, gap, draw_) => { for (let i = Math.floor((far * k - gap) / gap); i * gap - far * k < w + gap; i++) draw_(i * gap - far * k, i); };
        strip(.2, 34, (a, i) => { pen.fillStyle = '#15212a'; const tall = 24 + odd(i) * 34; pen.fillRect(a, 88 - tall, 35, tall); if (odd(i + 8) > .6) pen.fillRect(a + 8, 80 - tall, 2, 9); });
        // Houses. Somebody is still home in one of them
        strip(.55, 122, (a, i) => {
          const tall = 44 + odd(i + 3) * 10, home = i === 2; pen.fillStyle = '#0e171c'; pen.fillRect(a + 8, 96 - tall, 88, tall); pen.beginPath(); pen.moveTo(a, 97 - tall); pen.lineTo(a + 52, 72 - tall); pen.lineTo(a + 104, 97 - tall); pen.fill(); pen.strokeStyle = '#3f5561'; wire(pen, 1, [a, 97 - tall], [a + 52, 72 - tall], [a + 104, 97 - tall]);
          for (const [b, n] of [[20, 0], [66, 1]]) { const lit = home && n ? 1 - ease(during(t, 9.4, 9.8)) : 0; pen.fillStyle = lit > 0 ? paint(mixed([25, 37, 44], [226, 158, 82], lit)) : '#1b2931'; pen.fillRect(a + b, 106 - tall, 17, 15); if (lit) { glow(pen, a + b + 8, 113 - tall, 34, '255,170,80,' + .4 * lit); pen.fillStyle = '#12100e'; blob(pen, a + b + 9, 112 - tall, 2.8, 3); pen.fillRect(a + b + 5, 115 - tall, 8, 6); } if (!home || !n) { pen.fillStyle = '#3b3630'; pen.save(); pen.translate(a + b + 8, 113 - tall); for (const turn of [.3, -.24]) { pen.rotate(turn); pen.fillRect(-11, -1.6, 22, 3.4); } pen.restore(); } }
          pen.fillStyle = '#090f12'; pen.fillRect(a + 45, 74, 13, 22); if (odd(i + 6) > .5) { pen.strokeStyle = '#8e2f25'; wire(pen, 1.6, [a + 47, 78], [a + 56, 92]); wire(pen, 1.6, [a + 56, 78], [a + 47, 92]); }
        });
        pen.fillStyle = '#080d10'; pen.fillRect(0, 95, w, 30); pen.fillStyle = 'rgba(140,170,184,.18)'; pen.fillRect(0, 95, w, 1); strip(1, 46, (a) => pen.fillRect(a, 107, 18, 1.2));
        const at = (place) => place - far;
        // What stands along the way
        strip(1, 210, (a, i) => { const works = i === 1, on = works ? (Math.sin(t * 5) > -.5 ? 1 : .25) : 0; pen.strokeStyle = '#2f3f48'; wire(pen, 2, [a + 40, 96], [a + 40, 34], [a + 54, 30]); if (on) { const cone = pen.createLinearGradient(0, 30, 0, 98); cone.addColorStop(0, 'rgba(255,206,130,' + .4 * on + ')'); cone.addColorStop(1, 'rgba(255,206,130,0)'); pen.fillStyle = cone; pen.beginPath(); pen.moveTo(a + 51, 31); pen.lineTo(a + 58, 31); pen.lineTo(a + 84, 100); pen.lineTo(a + 24, 100); pen.fill(); } });
        const swing = at(w * .3 + 190); twice(pen, '#5d7885', () => { wire(pen, 2, [swing - 26, 96], [swing - 20, 62], [swing + 26, 62], [swing + 32, 96]); for (const [b, late] of [[-9, 0], [12, 1]]) { const a = Math.sin(t * 2.1 + late * 2) * (late ? .06 : .42); wire(pen, .9, [swing + b, 62], [swing + b + Math.sin(a) * 26, 62 + Math.cos(a) * 26]); wire(pen, 2, [swing + b - 4 + Math.sin(a) * 26, 62 + Math.cos(a) * 26], [swing + b + 4 + Math.sin(a) * 26, 62 + Math.cos(a) * 26]); } });  // one still moves
        const car = at(w * .3 + 330), blink = Math.max(0, Math.sin(t * 5)); twice(pen, '#5d7885', () => { pen.beginPath(); pen.moveTo(car - 30, 98); pen.lineTo(car - 30, 87); pen.lineTo(car - 17, 85); pen.lineTo(car - 9, 76); pen.lineTo(car + 11, 76); pen.lineTo(car + 19, 85); pen.lineTo(car + 31, 88); pen.lineTo(car + 31, 98); pen.fill(); blob(pen, car - 18, 98, 5); blob(pen, car + 19, 100, 5, 2.6); }); pen.fillStyle = '#29414c'; pen.fillRect(car - 6, 79, 7, 6); pen.fillRect(car + 3, 79, 7, 6); for (const b of [-29, 28]) { pen.fillStyle = 'rgba(255,150,50,' + blink + ')'; pen.fillRect(car + b, 89, 3, 2.6); glow(pen, car + b + 1, 90, 20, '255,140,40,' + .5 * blink); }
        const cross = at(w * .3 + 445); pen.strokeStyle = '#6a5a44'; wire(pen, 2, [cross, 97], [cross, 80]); wire(pen, 2, [cross - 5, 85], [cross + 5, 85]); pen.fillStyle = '#8a6a48'; blob(pen, cross + 9, 93, 3, 3.6); blob(pen, cross + 9, 88, 2.6); blob(pen, cross + 7, 86, 1); blob(pen, cross + 11, 86, 1);  // somebody left their bear
        // The light, and who's at the end of the street
        const sway = Math.sin(t * 1.6) * .03, on = 1 - dark, hold = [x + 9, y - 22], long = w * .62; if (on) { pen.save(); pen.globalCompositeOperation = 'lighter'; pen.translate(...hold); pen.rotate(.02 + sway); const beam = pen.createLinearGradient(0, 0, long, 0); beam.addColorStop(0, 'rgba(255,232,180,.44)'); beam.addColorStop(1, 'rgba(255,232,180,0)'); pen.fillStyle = beam; pen.beginPath(); pen.moveTo(0, -1); pen.lineTo(long, -28); pen.lineTo(long, 22); pen.lineTo(0, 2); pen.fill(); pen.restore(); }
        them.forEach((one, i) => { const a = at(w * .3 + 548 + w * .22 + i * 13), turned = t > 22 + i * .07; if (a < w + 30) { zed(pen, { ...one, x: a - Math.max(0, t - 23.2) * 22, y: y - 2 + i % 3 * 2, step: one.from + (t > 23.2 ? t * 5 : 0), reach: turned ? one.reach : .2, way: turned ? -1 : 1 }); } });
        const back = Math.max(0, t - 23.4), a = x - back * 62; alive(pen, { x: a, y: y + 2, tall: WALKS, pack: 1, hat: 1, run: back ? 1 : 0, step: stops ? back ? back * 12 : null : step, way: back ? -1 : 1, rim: '#8fb0c0' });
        pen.strokeStyle = 'rgba(170,200,218,.34)'; pen.lineWidth = .8; pen.beginPath(); for (const [b, c, own] of rain) { const d = (c + t * 1.7 * own) % 1 * 118, e = (b * (w + 40) + t * -14 + 4000) % (w + 40); pen.moveTo(e, d); pen.lineTo(e - 2, d + 7); } pen.stroke();
      });
    } },
);

SCENES['minecraft off'].push(
  { id: 'faithful', name: 'a good dog', time: 20,
    draw(pen, w, h, t, _, { ground, rim }) {  // waited here the whole time
      const x = w * .42, comes = 9.4, meets = 13, off = Math.max(0, t - 15.4), here = ease(during(t, 0, .8)), sx = t < meets ? w + 34 + (x + 24 - w - 34) * ease(during(t, comes, meets)) : x + 24 + off * (w * .12 + 14), light = ease(during(t, 8.6, 11)), color = light > .5 ? '#c9813f' : rim;
      const hears = t > 8.6, runs = during(t, 11.4, 12.4) * 9, hop = t > 12.4 && !off ? Math.abs(Math.sin(t * 9)) * 5 : 0, sad = t < 8.6 ? Math.sin(t * .7) : 0;
      pen.save(); pen.globalAlpha = here * (1 - during(t, 18.6, 19.6)); pen.fillStyle = '#7c2a24'; pen.fillRect(x - 38, ground - 7, 22, 5); pen.fillStyle = '#d8d4cc'; pen.fillRect(x - 38, ground - 8, 7, 5); pen.fillStyle = '#5b3a1a'; pen.fillRect(x - 38, ground - 3, 3, 3); pen.fillRect(x - 19, ground - 3, 3, 3); pen.restore();
      if (light) glow(pen, sx - 9, ground - 20, 72 + Math.sin(t * 9) * 3, '255,166,76,' + .42 * light * (1 - during(t, 18.6, 19.6)));
      const dx = x + runs + off * (w * .12 + 14); pen.save(); pen.globalAlpha = here; pen.translate(dx, ground - hop); if (!hears) pen.scale(1, 1); beast(pen, 'dog', 0, 0, off ? t * 11 : hears ? Math.sin(t * 24) * .5 : .2 + Math.sin(t * 1.2) * .1, !hears && sad > .5 ? -1 : 1, color); pen.fillStyle = '#c0352b'; pen.fillRect((!hears && sad > .5 ? -1 : 1) * 4.6 - 1, -10.6, 2, 5); pen.restore();
      if (t > comes) { steve(pen, sx, ground - (t > meets && t < 13.4 ? 3 : 0), t < meets || off ? t * 6 : 0, off ? 1 : -1, '#c9813f'); const hand = sx + (off ? 9 : -9); square(pen, hand, ground - 17, 2, '#6f431c'); square(pen, hand, ground - 20, 3.4, '#ffd98a'); }
      for (const [at, a] of [[12.6, 0], [13.2, 9], [13.8, -6], [14.4, 4]]) heart(pen, dx + a, ground - 22, t - at);
    } },
  { id: 'greed', name: 'diamonds!', time: 21,
    draw(pen, w, h, t, _, { ground, rim }) {
      const ore = Math.round(w * .46 / 8) * 8, top = ground - 25, stop = ore - 13, comes = 3.4, digs = [4.6, 5.2, 5.8, 6.4, 7], out = 7.2, boom = 11.4, here = ease(during(t, 0, .8)), last = digs.findLast((at) => t > at), s = last ? t - last : 9, alive_ = t < boom, x = t < comes ? -24 + (stop + 24) * t / comes : stop, joy = t > 7.8 && t < 9.8 ? Math.abs(Math.sin((t - 7.8) * 6)) * 6 : 0;
      pen.save(); pen.globalAlpha = here * (1 - during(t, 19.6, 20.6));
      if (t < out) { pen.fillStyle = '#4b5468'; pen.fillRect(ore, top, 16, 16); pen.fillStyle = '#3b4356'; pen.fillRect(ore + 1.2, top + 1.2, 14.8, 14.8); for (const [a, b] of [[3, 3], [9, 2], [6, 7], [11, 9], [3, 11], [8, 12]]) { pen.fillStyle = '#58d8d2'; pen.fillRect(ore + a, top + b, 2.6, 2.6); pen.fillStyle = '#c8fffb'; pen.fillRect(ore + a, top + b, 1.1, 1.1); } glow(pen, ore + 8, top + 8, 26, '88,216,210,' + (.22 + .1 * Math.sin(t * 3))); pen.fillStyle = 'rgba(8,10,16,.85)'; [[5, 5], [8, 8], [10, 5], [4, 9], [7, 11]].forEach(([a, b], i) => { if (t > digs[i]) pen.fillRect(ore + a, top + b, 4, 1.4); }); } else { pen.fillStyle = '#07080d'; pen.fillRect(ore, top, 16, 16); }
      pen.restore(); specks(pen, ore + 8, top + 16, t - out, ['#58d8d2', '#4b5468', '#8b94ab'], 10, 16, 16);
      const gem = (a, b, size = 1) => { pen.fillStyle = '#2f9d9a'; pen.fillRect(a - 3.4 * size, b - 3 * size, 6.8 * size, 4 * size); pen.fillStyle = '#6fe6e0'; pen.fillRect(a - 2.4 * size, b - 4 * size, 4.8 * size, 6 * size); pen.fillStyle = '#d6fffc'; pen.fillRect(a - 1.4 * size, b - 3 * size, 1.4 * size, 1.4 * size); };
      if (alive_) { const hit = s < .3 ? 1 - s / .3 : 0, turned = t > 10.7, hand = [x + 9.6, ground - 18 - joy]; steve(pen, x, ground - joy - (turned && t < 11 ? 4 : 0), t < comes ? t * 6 : 0, turned ? -1 : 1, rim); if (t < 7.4) { pen.save(); pen.translate(...hand); pen.rotate(-.5 + hit * 1.2); pen.fillStyle = '#7a4d24'; pen.fillRect(-1, -12, 2, 14); pen.fillStyle = '#a9b2c4'; pen.fillRect(-6, -13, 12, 2.4); pen.fillRect(-7, -11.4, 2.4, 3); pen.fillRect(4.6, -11.4, 2.4, 3); pen.restore(); } if (t > out && !turned) { const p = during(t, out, out + .5), [a, b] = lob(p, [ore + 8, top + 10], [hand[0] + 1, hand[1] - 6], 10); gem(a, b); glow(pen, a, b, 20, '88,216,210,.4'); } }
      const cx = -30 + (stop - 17 + 30) * during(t, 7, 10.2), hiss = during(t, 10.2, boom), swell = 1 + hiss * .16; if (t > 7 && alive_) { blocky(pen, { kind: 'creeper', x: cx, y: ground, tall: 27 * swell, step: t < 10.2 ? t * 7 : 0, way: 1, rim }); if (hiss) { pen.save(); pen.globalAlpha = .42 * Math.max(0, Math.sin(hiss * Math.PI * 4 - 1)); blocky(pen, { kind: 'creeper', x: cx, y: ground, tall: 27 * swell, step: 0, way: 1, rim: '#ffffff', color: '#ffffff', eye: '#ffffff' }); pen.restore(); } }
      const b = t - boom; if (b > 0 && b < 1.6) { const p = b / 1.6; for (let i = 0; i < 11; i++) { const a = odd(i) * 7, far = (10 + odd(i + 3) * 30) * ease(p * 1.6); puff(pen, stop - 6 + Math.cos(a) * far, ground - 14 + Math.sin(a) * far * .6, 13 + p * 14, '214,218,228,' + .5 * (1 - p)); } if (b < .5) glow(pen, stop - 6, ground - 14, 90, '255,214,150,' + .5 * (1 - b * 2)); }
      // What's left, and who gets it
      if (b > 0) { const lands = Math.min(1, b / .7), got = t > 17, px = -20 + (stop + 6) * during(t, 13.4, 17) - Math.max(0, t - 17.5) * (w * .16 + 24); if (!got) { const [a, c] = lob(lands, [stop, ground - 18], [stop + 2, ground - 4], 26); gem(a, c - (lands === 1 ? Math.sin(t * 3) * 1.4 : 0)); } pen.save(); pen.globalAlpha = 1 - during(t, 19, 20.4); pen.translate(stop - 22 * lands, ground - 2 - Math.sin(lands * Math.PI) * 30); pen.rotate(1.6 + (1 - lands) * 8); pen.fillStyle = '#7a4d24'; pen.fillRect(-1, -7, 2, 14); pen.fillStyle = '#a9b2c4'; pen.fillRect(-6, -8, 12, 2.4); pen.restore(); if (t > 13.4) { const way = t > 17.5 ? -1 : 1; beast(pen, 'chicken', px, ground, t < 17 || t > 17.5 ? t * 14 : 0, way, rim, { u: 1 }); if (got) gem(px + way * 9, ground - 12, .8); } }
    } },
  { id: 'cure', name: 'a cure', time: 24,
    draw(pen, w, h, t, _, { ground, rim }) {
      const x = w * .56, stop = x - 44, throws = 4.6, apple = 6.6, cured = 14.6, sick = t < cured, sx = t < 4 ? -24 + (stop + 24) * t / 4 : stop + ease(during(t, 16, 17)) * 21 - Math.max(0, t - 21) * 40, shake = t > 7.2 && sick ? Math.sin(t * 44) * (.5 + during(t, 7.2, cured) * 1.2) : 0, zx = t < 4 ? w + 24 + (x - w - 24) * during(t, 0, 4) : x + Math.max(0, t - 21) * 40, glows = during(t, 7.2, cured) * (sick ? 1 : 1 - during(t, cured, cured + 1.4));
      if (glows) glow(pen, x, ground - 16, 60, '255,170,90,' + .4 * glows);
      if (t < cured + 9.4) beast(pen, 'villager', zx + shake, ground - (t > cured && t < cured + .5 ? Math.sin((t - cured) * 6.3) * 6 : 0), t < 4 || t > 21 ? t * 6 : 0, t > 21 ? 1 : -1, sick ? '#6f9a5c' : '#d99a52', sick ? { eye: '#ff5a48', at: [3, -29] } : {});
      steve(pen, sx, ground, t < 4 || t > 16 && t < 17 || t > 21 ? t * 6 : 0, t > 21 ? -1 : 1, glows > .4 || !sick ? '#c9813f' : rim);
      if (t > throws && t < throws + .6) { const [a, b] = lob((t - throws) / .6, [stop + 9, ground - 20], [x, ground - 14], 22); square(pen, a, b, 5, '#b18be0'); square(pen, a, b - 3.4, 2.4, '#e9e4f4'); } specks(pen, x, ground, t - throws - .6, ['#b18be0', '#d9c6f4', '#7f63ad'], 18, 30, 24);
      if (t > apple - .5 && t < apple + .6) { const [a, b] = lob(during(t, apple, apple + .6), [stop + 10, ground - 20], [x - 5, ground - 20], 12); square(pen, a, b, 5.4, '#f2c64a'); square(pen, a - 1, b - 1, 1.8, '#fff3c0'); square(pen, a, b - 3.6, 1.6, '#6b4122'); }
      if (t > 7.2 && sick) for (let i = 0; i < 12; i++) { const p = (t * .8 + i / 12) % 1, a = i * 2.4 + t * 3; square(pen, x + Math.cos(a) * 11, ground - p * 36, 2.2 * (1 - p) + .6, i % 2 ? '#ffb562' : '#d85a4a'); }
      specks(pen, x, ground, t - cured, ['#ffd98a', '#fff3c0', '#ffb562'], 22, 38, 30); for (const [at, a] of [[17.2, x - 8], [17.8, x + 5], [18.6, x - 14]]) heart(pen, a, ground - 36, t - at);
      if (t > 18.4 && t < 20) { const [a, b] = lob(during(t, 18.4, 19), [x - 6, ground - 18], [stop + 30, ground - 18], 9); square(pen, a, b, 4.6, '#2f9d56'); square(pen, a, b, 2.4, '#7df0a4'); }
    } },
  { id: 'cavein', name: 'run!', time: 15.5, set: () => ({ all: many(46, () => ({ x: Math.random(), own: some(0, .5), size: some(6, 11), gray: Math.random(), from: some(0, 6) })) }),
    draw(pen, w, h, t, { all }, { ground, rim }) {
      const rumble = during(t, .6, 1.6) * (1 - during(t, 6.6, 8)), pace = (w + 70) / 4.4, runs = t - 1.4, x = -30 + runs * pace, gone = 1 - during(t, 13.4, 15);
      pen.save(); pen.translate(Math.sin(t * 38) * .5 * rumble, 0);
      if (runs > 0) { const trip_ = x > w * .55 && x < w * .55 + 30 ? Math.sin((x - w * .55) / 30 * Math.PI) : 0; glow(pen, x + 9, ground - 20, 62, '255,166,76,.4'); pen.save(); pen.translate(x, ground - trip_ * 5); pen.rotate(trip_ * .3); steve(pen, 0, 0, t * 13, 1, '#c9813f'); pen.restore(); square(pen, x + 10, ground - 20, 3.4, '#ffd98a'); }
      for (const { x: at, own, size, gray, from } of all) { const a = at * w * .84, s = runs - (a + 34) / pace - own; if (s <= 0 || gone <= 0) continue; const heap = Math.sin(at * Math.PI) * 19 * gray, y = Math.min(ground - heap, 18 + s * s * 190), lies = y >= ground - heap; pen.save(); pen.globalAlpha = gone; pen.translate(a, y); pen.rotate(lies ? from : from + s * 4); const c = 58 + gray * 36; pen.fillStyle = paint([c + 28, c + 34, c + 48]); pen.fillRect(-size / 2 - .8, -size - .8, size, size); pen.fillStyle = paint([c, c + 5, c + 16]); pen.fillRect(-size / 2, -size, size, size); pen.restore(); const d = s - Math.sqrt((ground - heap - 18) / 190); if (d > 0 && d < 1.5) puff(pen, a, ground - 7, 12 + d * 16, '150,154,170,' + .3 * (1 - d / 1.5)); }
      pen.restore(); const back = ease(during(t, 8.6, 9.4)) * (1 - ease(during(t, 11.8, 12.6))); if (back) { steve(pen, w + 14 - back * 25, ground, t < 9.4 || t > 11.8 ? t * 7 : 0, t > 11.8 ? 1 : -1, '#c9813f'); glow(pen, w - 18, ground - 20, 54, '255,166,76,' + .4 * back); }  // was that all of it?
    } },
  { id: 'farewell', name: 'a goodbye', time: 25,
    draw(pen, w, h, t, _, { ground, rim }) {
      const x = w * .5, stop = x - 26, comes = 4.6, off = Math.max(0, t - 18.6), sx = t < comes ? -26 + (stop + 26) * t / comes : stop - off * (w * .08 + 12), ghost = ease(during(t, 9.6, 11.6)) * .62 * (1 - during(t, 22, 24)), light = '#c9813f', here = ease(during(t, 0, 1)) * (1 - during(t, 23, 24.6));
      glow(pen, sx + (off ? -9 : 9), ground - 20, 66 + Math.sin(t * 9) * 3, '255,166,76,.38'); if (ghost) glow(pen, x - 4, ground - 10, 40, '150,200,255,' + .3 * ghost);
      pen.save(); pen.globalAlpha = here; pen.fillStyle = '#39445f'; pen.fillRect(x + 6, ground - 4, 24, 4); pen.fillStyle = '#6b4a2a'; pen.fillRect(x + 17, ground - 15, 2.6, 12); pen.fillStyle = '#8a6238'; pen.fillRect(x + 9, ground - 22, 18, 10); pen.fillStyle = '#5b3f22'; pen.fillRect(x + 12, ground - 19, 12, 1.2); pen.fillRect(x + 12, ground - 16, 8, 1.2); pen.fillStyle = '#e4e2d6'; pen.fillRect(x + 21, ground - 6, 6, 1.6); pen.fillRect(x + 20, ground - 7, 2, 3.6); pen.fillRect(x + 26, ground - 7, 2, 3.6); if (t > 7) flower(pen, x + 9, ground - 3, '#d23a30', ease(during(t, 7, 7.4))); pen.restore();
      steve(pen, sx, ground, t < comes || off ? t * 5 : 0, off ? -1 : 1, light); if (t < 7 && t > 1) flower(pen, sx + 10, ground - 14, '#d23a30', .8); square(pen, sx + (off ? -10 : 8), ground - 20, 3.2, '#ffd98a');
      if (ghost) { const gx = x - 8 - Math.max(0, t - 19.2) * (w * .08 + 12), away = t > 19.2; pen.save(); pen.globalAlpha = ghost; const all = BEASTS.dog(Math.sin(away ? t * 9 : Math.sin(t * 14) * .3) * .5); pen.translate(gx, ground - 1 - Math.abs(Math.sin(t * 1.6)) * 1.4); pen.scale(away || t < 13 ? -.85 : .85, .85); pen.fillStyle = '#bfe0ff'; for (const [a, b, wide, tall, turn] of all) { pen.save(); pen.translate(a, b); if (turn) pen.rotate(turn); pen.fillRect(-wide / 2, 0, wide, tall); pen.restore(); } pen.restore(); }
      heart(pen, x - 9, ground - 20, t - 13.4); heart(pen, x - 4, ground - 20, t - 15);
    } },
  { id: 'laststand', name: 'the last stand', time: 22, set: () => ({ all: many(5, (i) => ({ from: 1.6 + i * 2.5 + some(0, .5), kind: i === 3 ? 'skeleton' : 'zombie' })) }),
    draw(pen, w, h, t, { all }, { ground, rim }) {
      const x = w * .36, comes = 2, takes = 2.3, off = Math.max(0, t - 20), sx = t < comes ? -24 + (x + 24) * t / comes : x + off * (w * .1 + 40), hits = all.map((one) => one.from + takes), last = hits.findLast((at) => t > at - .12), swing = last ? Math.max(0, 1 - Math.abs(t - last - .06) * 4) : 0, done = t > hits[4] + 1.2, hurt = Math.max(0, 1 - Math.abs(t - hits[3] + 1) * 3), tired = ease(during(t, hits[4] + .8, hits[4] + 1.8));
      glow(pen, sx - 20, ground - 6, 54 + Math.sin(t * 9) * 3, '255,166,76,.34');
      if (t > comes) { pen.save(); pen.globalAlpha = 1 - during(t, 20.6, 21.6); pen.fillStyle = '#6f431c'; pen.fillRect(x - 21, ground - 9, 2.4, 9); square(pen, x - 19.8, ground - 10, 3.6, '#ffd98a'); pen.restore(); }
      all.forEach(({ from, kind }, i) => {
        const hit = hits[i], s = t - from; if (s < 0 || t > hit + 1.5) return; const p = Math.min(1, s / takes), a = w + 24 + (x + 21 - w - 24) * p + (t > hit ? ease(during(t, hit, hit + .35)) * 22 : 0), down = ease(during(t, hit + .25, hit + .7));
        if (t < hit + .8) { pen.save(); pen.translate(a, ground); pen.rotate(down * 1.45); mob(pen, kind, 0, t > hit && t < hit + .35 ? -Math.sin((t - hit) / .35 * Math.PI) * 7 : 0, t < hit ? s * 8 : 0, -1, rim); if (t > hit && t < hit + .5) { pen.globalAlpha = .4; mob(pen, kind, 0, 0, 0, -1, '#ff6a58'); } pen.restore(); }
        const gone = t - hit - .75; if (gone > 0 && gone < .8) for (let k = 0; k < 8; k++) puff(pen, a + 12 + (odd(k) - .5) * 30, ground - 5 - odd(k + 4) * 9 - gone * 14, 5 + gone * 4, '222,226,236,' + .5 * (1 - gone / .8)); if (gone > .1 && gone < 1) { const g = (gone - .1) / .9; square(pen, a + (sx - a) * g * g, ground - 6 - Math.sin(g * Math.PI) * 12, 3, '#b7f27c'); }
        if (kind === 'skeleton' && t > hit - 1.6 && t < hit - 1) { const g = (t - hit + 1.6) / .6; pen.strokeStyle = '#cfd4e0'; wire(pen, 1.3, [a - 10 - (a - sx - 24) * g, ground - 18], [a - 2 - (a - sx - 24) * g, ground - 18]); }
      });
      pen.save(); pen.translate(sx - hurt * 5, ground + tired * (off ? 0 : 1)); steve(pen, 0, 0, t < comes || off ? t * 6 : 0, 1, '#c9813f');
      pen.fillStyle = '#7a5632'; pen.fillRect(5, -20 + tired * 4, 4, 13); pen.fillStyle = '#a9b2c4'; pen.fillRect(8, -20 + tired * 4, 1.2, 13); if (!tired || off) { pen.translate(8, -18); pen.rotate(-.3 + swing * 1.7); pen.fillStyle = '#5b3a1a'; pen.fillRect(-1, -2, 2, 4); pen.fillStyle = '#8b94ab'; pen.fillRect(-3, -3.6, 6, 1.8); pen.fillStyle = '#d5dbe6'; pen.fillRect(-1.2, -16, 2.4, 13); } pen.restore();
      if (hurt) specks(pen, sx + 8, ground - 4, 1 - hurt, ['#cfd4e0'], 6, 18, 6);
      if (done && !off) { const bite = Math.max(0, Math.sin(t * 9)); pen.fillStyle = '#c98a48'; pen.fillRect(sx + 6, ground - 25 - bite * 2, 7, 3.6); if (t < 19) specks(pen, sx + 9, ground - 14, t * 1.6 % .8, ['#e0b070'], 5, 8, 6); }
    } },
  { id: 'lost', name: 'a little one', time: 21.5,
    draw(pen, w, h, t, _, { ground, rim }) {  // even monsters have a home
      const x = w * .4, comes = 4.6, found = 13, off = Math.max(0, t - 15), small = (a, b, step, way) => blocky(pen, { kind: 'zombie', x: a, y: b, tall: 16, step, way, rim }), look = Math.floor(t / 1.1) % 2 ? 1 : -1, big = t < found ? w + 24 + (x + 25 - w - 24) * during(t, 9, found) : x + 25 + off * (w * .1 + 10);
      const sad = t > 6.6 && t < 10, tear = (t * 1.2) % 1; small(t < comes ? -16 + (x + 16) * t / comes : t < 12 ? x : x + ease(during(t, 12, 12.6)) * 12 + off * (w * .1 + 10), ground - (t > 11 && t < 12 ? Math.abs(Math.sin(t * 9)) * 7 : off ? Math.abs(Math.sin(t * 5)) * 4 : 0), t < comes || off || t > 12 && t < 12.6 ? t * 9 : 0, t < comes ? 1 : sad ? -1 : t < 9.6 ? look : 1);
      if (sad) { pen.fillStyle = 'rgba(134,186,240,' + (1 - tear) + ')'; pen.fillRect(x - 5, ground - 12 + tear * tear * 11, 1.8, 2.4); }
      if (t > 9) mob(pen, 'zombie', big, ground, t < found || off ? t * 5 : 0, off ? 1 : -1, rim); heart(pen, x + 14, ground - 31, t - 13.2); heart(pen, x + 21, ground - 34, t - 14);
    } },
  { id: 'ride', name: 'a ride into the deep', time: 29, trip: true, fixed: true, set: () => ({ dust: many(26, () => [Math.random(), Math.random(), some(.5, 1)]) }),
    draw(pen, w, h, t, { dust }) {
      trip(pen, w, t, this.time, (pen) => {
        const v = 118, far = t * v, x = w * .36, y = 94, LONG = 5.2, zoneAt = (s) => Math.max(0, Math.min(4, (s - .4) / LONG)), now = zoneAt(t), kind = Math.floor(now), blend = ease((now - kind - .82) / .18), next = Math.min(4, kind + 1);
        const TONES = [[[24, 28, 39], [52, 58, 76], [109, 131, 180]], [[14, 34, 30], [30, 66, 50], [126, 196, 132]], [[44, 18, 14], [92, 36, 20], [240, 138, 66]], [[30, 20, 48], [66, 42, 100], [186, 140, 240]], [[4, 14, 20], [10, 34, 44], [70, 190, 205]]], [deep, near, rim] = [0, 1, 2].map((i) => mixed(TONES[kind][i], TONES[next][i], blend)), edge = paint(rim);
        const air = pen.createLinearGradient(0, 0, 0, 112); air.addColorStop(0, paint(deep.map((c) => c * .6))); air.addColorStop(1, paint(near)); pen.fillStyle = air; pen.fillRect(0, 0, w, 112);
        const strip = (k, gap, draw_) => { for (let i = Math.floor(far * k / gap) - 1; i * gap - far * k < w + gap; i++) { const a = i * gap - far * k; draw_(a, i, Math.floor(zoneAt((i * gap - w * .4) / (v * k)))); } };
        strip(.22, 16, (a, i) => { const up = Math.round(1 + odd(i) * 2.4 + odd(i >> 2) * 2) * 8, down = Math.round(1 + odd(i + 50) * 2 + odd((i >> 2) + 9) * 3) * 8; pen.fillStyle = paint(mixed(deep, near, .45)); pen.fillRect(a, 0, 16.6, up); pen.fillRect(a, 112 - down - 12, 16.6, down + 12); });
        // What there is to see in each part of it
        strip(.5, 58, (a, i, zone) => {
          const o = odd(i + 20);
          if (zone === 0) { pen.fillStyle = '#4a3527'; pen.fillRect(a, 24, 5, 80); pen.fillRect(a - 16, 22, 37, 6); if (i % 2) glow(pen, a + 2, 40, 34, '255,160,70,.4'), square(pen, a + 2, 38, 3.4, '#ffd98a'); }
          if (zone === 1) for (let k = 0; k < 4; k++) { const b = a + k * 13, long = 18 + odd(i * 4 + k) * 38; pen.fillStyle = '#3f7a45'; for (let c = 8; c < long; c += 4) pen.fillRect(b + (c / 4 % 2 ? 1.4 : -.6), c, 2.4, 4); if (k % 2) { square(pen, b + 1, long, 4.4, '#ffb04a'); glow(pen, b + 1, long, 20, '255,170,70,.42'); } }
          if (zone === 2 && i % 2) { const wide = 9 + o * 9, pour = pen.createLinearGradient(0, 0, 0, 104); pour.addColorStop(0, '#d2521a'); pour.addColorStop(1, '#ffb04a'); pen.fillStyle = pour; pen.fillRect(a, 0, wide, 112); pen.fillStyle = 'rgba(255,226,150,.75)'; for (let k = 0; k < 6; k++) pen.fillRect(a + odd(k + i) * (wide - 3), (odd(k) * 112 + t * 34) % 112, 2.4, 8); glow(pen, a + wide / 2, 74, 62, '255,120,40,.4'); }
          if (zone === 3) for (let k = 0; k < 5; k++) { const b = a + k * 6, tall = 9 + odd(i * 5 + k) * 24, up = i % 2; pen.save(); pen.translate(b, up ? 14 : 100); pen.rotate((k - 2) * .16 * (up ? -1 : 1)); if (up) pen.scale(1, -1); pen.fillStyle = '#d9b8ff'; pen.fillRect(-2.6, -tall - 1, 4.4, tall); pen.fillStyle = ['#7a4fc0', '#9a6be0', '#6a42a8'][k % 3]; pen.fillRect(-1.6, -tall, 4.4, tall); pen.restore(); if (k === 2) glow(pen, b, up ? 26 : 88, 36, '176,120,255,' + (.3 + .14 * Math.sin(t * 2 + i))); }
          if (zone === 4) { pen.fillStyle = '#071318'; const tall = 34 + o * 34; pen.fillRect(a, 112 - tall, 24, tall); pen.fillRect(a - 4, 110 - tall, 32, 6); for (let k = 0; k < 7; k++) square(pen, a + odd(i * 7 + k) * 24, 112 - odd(i * 3 + k) * tall, 2, 'rgba(70,214,220,' + (.35 + .5 * Math.max(0, Math.sin(t * 2.4 + k * 2 + i))) + ')'); if (i % 2) glow(pen, a + 12, 108 - tall, 26, '60,200,220,.28'); }
        });
        // The track on its stilts, with a hole in it over the lava
        const hole = far + 0, gapAt = 14.2 * v + x, gap = 62; pen.fillStyle = '#17131a'; strip(1, 40, (a, i) => { const world = a + far; if (world > gapAt - 8 && world < gapAt + gap) return; pen.fillStyle = edge; pen.fillRect(a - 1, y + 2, 4, 30); pen.fillStyle = '#17131a'; pen.fillRect(a, y + 2, 4, 30); pen.strokeStyle = '#17131a'; wire(pen, 2, [a + 2, y + 5], [a + 22, 116]); });
        if (kind === 2 || next === 2 && blend || kind === 3 && now < 3.2) { const s = kind === 1 ? blend : kind === 3 ? 1 - (now - 3) * 5 : 1; pen.save(); pen.globalAlpha = Math.max(0, s); pen.fillStyle = '#e8681c'; pen.fillRect(0, 107, w, 8); pen.fillStyle = '#ffc05a'; for (let i = 0; i < w / 14; i++) pen.fillRect((i * 14 - far * .9 % 14 + 14), 107 + Math.sin(t * 2 + i) * .8, 7, 1.6); glow(pen, w * .5, 116, w * .4, '255,120,40,.3'); pen.restore(); }
        for (const [a, b] of [[0, gapAt - far], [gapAt + gap - far, w]]) if (b > a) { pen.fillStyle = edge; pen.fillRect(Math.max(0, a), y, Math.min(w, b) - Math.max(0, a), 1.6); pen.fillStyle = '#17131a'; pen.fillRect(Math.max(0, a), y + 1.6, Math.min(w, b) - Math.max(0, a), 2.4); }
        const jump = during(t, 14.2 - .06, 14.2 + gap / v + .1), high = Math.sin(jump * Math.PI) * 21, tilt = jump > 0 && jump < 1 ? (jump - .5) * .5 : Math.sin(t * 7) * .02, shake = jump > 0 && jump < 1 ? 0 : Math.abs(Math.sin(t * 17)) * .9;
        const light = [x + 15, y - 14 - high]; glow(pen, ...light, 74, '255,190,110,.36'); pen.save(); pen.translate(x, y + 1 - high - shake); pen.rotate(tilt); cart(pen, 0, 0, edge, () => { blocky(pen, { kind: 'person', x: 0, y: -2, tall: 24, step: jump > 0 && jump < 1 ? .2 : 1.57, way: 1, rim: edge }); }); square(pen, 14, -11, 3.6, '#ffd98a'); pen.restore();
        if (!(jump > 0 && jump < 1)) for (let i = 0; i < 8; i++) { const q = (t * 3 + i / 8) % 1; square(pen, x - 12 - q * 26, y - Math.sin(q * 3) * 8 * odd(i), 2.2 * (1 - q), '#ffd98a'); } if (jump === 1) specks(pen, x, y + 2, t - 14.2 - gap / v - .1, ['#ffd98a', '#ff8a2a'], 18, 14, 18);
        // In the last part, something looks back
        const eyes_ = during(t, 22, 22.6) * (1 - during(t, 24.8, 25.2)); if (eyes_) { const a = w * .74, b = 44; pen.fillStyle = 'rgba(2,8,12,' + .8 * eyes_ + ')'; pen.fillRect(a - 30, b - 18, 60, 80); pen.fillRect(a - 42, b - 30, 12, 26); pen.fillRect(a + 30, b - 30, 12, 26); const beat = Math.max(0, 1 - (t * 1.05 % 1) * 4); pen.fillStyle = 'rgba(92,226,226,' + eyes_ * (.35 + .6 * beat) + ')'; for (const c of [18, 28, 38]) pen.fillRect(a - 15, b + c, 30, 3); glow(pen, a, b + 28, 60, '60,210,220,' + eyes_ * (.12 + .2 * beat)); }
        strip(1.7, 150, (a, i) => { pen.fillStyle = paint(deep.map((c) => c * .4)); const long = 14 + odd(i) * 24; for (const [b, c] of [[0, 1], [8, .7], [-8, .55], [16, .3]]) pen.fillRect(a + b, 0, 8.4, long * c); });
        for (const [a, b, own] of dust) { pen.fillStyle = paint(rim, .4 * own); pen.fillRect(((a * w - far * .7 * own) % w + w) % w, b * 100, 2.6 * own, 1.2); }
      });
    } },
);

// ---------- what you can do there ----------

// The actions while the server is off. They only start one of the scenes above, on this screen.
const IDLE = {
  minecraft: { name: 'down in the mineshaft', about: 'only on your screen. start the server for the real ones.', list: [
    { id: 'nest', name: 'poke a cobweb', about: 'someone lives there.' }, { id: 'runaway', name: 'push a minecart', about: 'see what\'s in it.' }, { id: 'eyes', name: 'blow out the torch', about: 'what could happen?' }, { id: 'break', name: 'light a campfire', about: 'somebody will come.' }] },
  zomboid: { name: 'inside the house', about: 'only on your screen. start the server for the real ones.', list: [
    { id: 'cheese', name: 'drop some cheese', about: 'don\'t blink.' }, { id: 'signal', name: 'hit the tv', about: 'that always helps.' }, { id: 'power', name: 'try the lamp', about: 'is there power?' }, { id: 'knock', name: 'listen at the door', about: 'it\'s quiet. too quiet.' }] },
};
Object.assign(DRAWN, {
  nest: 'M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9M12 7.4l4 2.3v4.6l-4 2.3-4-2.3V9.7z',
  runaway: 'M2.6 7.4h18.8M4.2 7.4l1.6 8.6h12.4l1.6-8.6M10 18.4a1.8 1.8 0 1 1-3.6 0 1.8 1.8 0 0 1 3.6 0zM17.6 18.4a1.8 1.8 0 1 1-3.6 0 1.8 1.8 0 0 1 3.6 0z',
  eyes: 'M10 12h4v9.4h-4zM10 12l-1.4-3L12 3l3.4 6-1.4 3',
  break: 'M4 20.4l16-4.4M4 16l16 4.4M12 3c.6 3.4 4.6 4.6 4.6 8a4.6 4.6 0 0 1-9.2 0c0-1.8 1.2-2.6 1.8-3.8.8.6 1.2 1 1.4 1.8C11.8 7.4 12.4 5 12 3z',
  cheese: 'M3 17.6V12L17.6 5a6 6 0 0 1 3.4 5.4v7.2zM3 12h18M8.6 15.4h.1M15.4 14.6h.1',
  signal: 'M3.6 8.4h16.8v11.2H3.6zM8 3.2l4 5 4.6-4.4M7 11.6h7v5H7zM17.4 12h.1M17.4 15.4h.1',
  power: 'M12 2.6v4.8M8.6 7.4h6.8l4.6 8H4zM9.6 15.6a2.5 2.5 0 0 0 4.8 0M12 19.6v1.8',
  knock: 'M6 21V3h12v18M3.6 21h16.8M14.8 12.2h.1M2.6 8.6l18.8-2M2.6 14.6l18.8 2.4',
});
