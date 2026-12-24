'use strict';
// More of the little things that happen in the view of the world. scenes.js says how a scene works and has the figures. They're only for looking at.

// Draws something twice: its edge first, in the light of the hour, and then the dark shape
function twice(pen, rim, draw) { for (const [off, color] of [[-1.2, rim], [0, DARK]]) { pen.save(); pen.translate(off, off); pen.fillStyle = pen.strokeStyle = color; pen.lineCap = pen.lineJoin = 'round'; draw(!off); pen.restore(); } }
function wire(pen, wide, ...points) { pen.lineWidth = wide; pen.beginPath(); points.forEach(([a, b], i) => (i ? pen.lineTo(a, b) : pen.moveTo(a, b))); pen.stroke(); }
function blob(pen, x, y, wide, tall = wide, turn = 0) { pen.beginPath(); pen.ellipse(x, y, wide, tall, turn, 0, 7); pen.fill(); }
const appears = (t, time, takes = .8) => ease(during(t, 0, takes)) * (1 - ease(during(t, time - takes - .2, time - .2)));  // for what doesn't walk in
const lob = (p, from, to, high) => [from[0] + (to[0] - from[0]) * p, from[1] + (to[1] - from[1]) * p - Math.sin(p * Math.PI) * high];
const trips = (pen, one, p) => { pen.save(); pen.translate(one.x, one.y); pen.rotate(one.way * p * 1.45); zed(pen, { ...one, x: 0, y: 0 }); pen.restore(); };  // on its face, where felled() is on its back
const REDS = '#b3261e', SNOWY = '#eef1f8';
const heart = (pen, x, y, since) => { if (since < 0 || since > 1.4) return; pen.save(); pen.globalAlpha *= 1 - since / 1.4; pen.fillStyle = '#e0483c'; for (const [a, b] of [[-1, 0], [1, 0], [-1, 1], [0, 1], [1, 1], [0, 2]]) pen.fillRect(x + a * 2 - 1, y - since * 13 + b * 2, 2, 2); pen.restore(); };
// Someone who sits on the ground or on a roof
function sitter(pen, x, y, way, rim, { up = 0, guitar = 0, t = 0 } = {}) {
  twice(pen, rim, (front) => {
    pen.translate(x, y); pen.scale(way * .4, .4);
    wire(pen, 9, [0, -5], [17, -20], [27, 0]); wire(pen, 15, [0, -9], [3, -31]); blob(pen, 6, -48, 9);
    if (up) wire(pen, 6, [4, -34], [16, -42], [30, -58]); else if (!guitar) wire(pen, 6, [4, -34], [9, -20], [19, -19]);
    if (guitar) { pen.fillStyle = pen.strokeStyle = front ? '#6b4122' : rim; blob(pen, 10, -20, 10, 8); wire(pen, 4, [12, -21], [38, -32]); pen.strokeStyle = front ? DARK : rim; wire(pen, 5.4, [4, -34], [-3, -22], [10, -20 + Math.sin(t * 13) * 3]); wire(pen, 5.4, [5, -34], [20, -22], [28, -29]); }
  });
}
function campfire(pen, x, y, t, size = 1) {
  glow(pen, x, y - 8, 62 + Math.sin(t * 9) * 4 + Math.sin(t * 23) * 2, '255,150,60,.42');
  for (const [wide, tall, color] of [[7, 17, '#d2521a'], [5, 12, '#ff8a2a'], [2.6, 7, '#ffd98a']]) { const sway = Math.sin(t * 7 + tall) * 2; pen.fillStyle = color; pen.beginPath(); pen.moveTo(x - wide * size, y); pen.quadraticCurveTo(x - wide * size, y - tall * .5 * size, x + sway, y - tall * (1 + Math.sin(t * 11 + tall) * .12) * size); pen.quadraticCurveTo(x + wide * size, y - tall * .5 * size, x + wide * size, y); pen.fill(); }
  for (let i = 0; i < 5; i++) { const p = (t * .5 + i / 5) % 1; pen.fillStyle = 'rgba(255,176,90,' + (1 - p) + ')'; pen.fillRect(x + Math.sin(i * 4 + t * 2) * 7, y - 12 - p * 34, 1.4, 1.4); }
  pen.strokeStyle = '#241811'; wire(pen, 3.4, [x - 9, y + 1], [x + 8, y - 2]); wire(pen, 3.4, [x + 9, y + 1], [x - 8, y - 2]);
}
function crow(pen, x, y, way, peck) { pen.save(); pen.translate(x, y); pen.scale(way, 1); wire(pen, 1, [-1, 0], [-1, -3]); wire(pen, 1, [1, 0], [1, -3]); pen.rotate(peck * .8); blob(pen, 0, -5, 4.6, 2.8, -.25); blob(pen, 4, -8, 2.2); wire(pen, 1.4, [5, -8], [8, -7.4]); wire(pen, 2.2, [-3, -4.4], [-8, -3]); pen.restore(); }
function santaHat(pen, x, y, size, way = 1) { pen.save(); pen.translate(x, y); pen.scale(size * way, size); pen.fillStyle = REDS; pen.beginPath(); pen.moveTo(-5, 0); pen.quadraticCurveTo(-3, -9, -10, -8); pen.quadraticCurveTo(1, -14, 5, 0); pen.fill(); pen.fillStyle = SNOWY; pen.fillRect(-6, -1.4, 12, 2.8); blob(pen, -10, -7.6, 2); pen.restore(); }
function fallingStar(pen, x, y, since, long = 70) {  // from x, y, down to the left
  if (since < 0 || since > .9) return;
  const p = since / .9, a = x - p * long * 1.5, b = y + p * long * .42, tail = pen.createLinearGradient(a, b, a + 34, b - 9.5);
  tail.addColorStop(0, 'rgba(255,248,226,' + Math.sin(p * Math.PI) + ')'); tail.addColorStop(1, 'rgba(255,248,226,0)');
  pen.save(); pen.strokeStyle = tail; pen.lineCap = 'round'; wire(pen, 1.7, [a, b], [a + 34, b - 9.5]); pen.restore();
}
function burst(pen, x, y, since, color, size, seed) {  // a round firework
  if (since < 0 || since > 1.8) return;
  const out = 1 - Math.exp(-since * 3.4), fade = 1 - ease((since - .5) / 1.3);
  if (since < .5) glow(pen, x, y, size * 1.5, color + ',' + .22 * (1 - since * 2));
  for (let i = 0; i < 46; i++) { const a = i * 2.4 + seed, far = Math.sqrt((i + 2) / 48) * size * out; pen.fillStyle = 'rgba(' + (i % 4 ? color : '255,246,224') + ',' + fade + ')'; blob(pen, x + Math.cos(a) * far, y + Math.sin(a) * far + since * since * 7, 1.2); }
}
// Up it goes: a spark that climbs until "at"
function climbs(pen, x, y, from, since) { const p = 1 + since / .8; if (p < 0 || p > 1) return; for (let i = 0; i < 5; i++) { const q = p - i * .035; if (q > 0) { pen.fillStyle = 'rgba(255,214,150,' + (1 - i / 5) + ')'; pen.fillRect(x + Math.sin(q * 9) * 1.4, from - (from - y) * ease(q) , 1.6, 1.6); } } }
const PARTY = ['255,138,42', '126,190,255', '255,96,84', '255,214,120', '176,140,255'];

SCENES.zomboid.push(
  { id: 'searchlight', name: 'a searchlight', time: 13.4, when: 'night', sky: DRY, set: () => ({ them: many(6, (i) => ({ ...shuffler(), at: (i + some(.2, .8)) / 6 })) }),
    draw(pen, w, h, t, { them }, { ground, rim }) {
      const pace = (w + 260) / 12.6, x = -110 + t * pace, y = 24 + Math.sin(t * 1.1) * 3, spot = x + 16 + Math.sin(t * 1.5) * 30, floor = ground + 5;
      pen.save(); pen.globalAlpha = appears(t, this.time);
      const each = (draw) => them.forEach((one, i) => { const home = one.at * w, sees = (home + 90) / pace, after = Math.max(0, t - sees); draw({ ...one, x: home + after * 21, y: ground + i % 3 * 3, step: one.from + (after ? after * 6 : t * .8), reach: after ? 1 : .15, lean: after ? .34 : .1, way: after ? 1 : -1 }); });
      each((one) => zed(pen, one));
      const cone = () => { pen.beginPath(); pen.moveTo(x + 6, y + 8); pen.lineTo(spot - 27, floor); pen.quadraticCurveTo(spot, floor + 8, spot + 27, floor); pen.closePath(); }, beam = pen.createLinearGradient(0, y, 0, floor);
      beam.addColorStop(0, 'rgba(226,236,255,.5)'); beam.addColorStop(1, 'rgba(226,236,255,.13)');
      pen.save(); pen.fillStyle = beam; cone(); pen.fill(); pen.fillStyle = 'rgba(226,236,255,.2)'; blob(pen, spot, floor, 27, 4); cone(); pen.clip(); each((one) => { walker(pen, { ...one, x: one.x - 1.4, y: one.y - 1.4, color: '#dfe6f5' }); walker(pen, { ...one, color: '#22242b' }); }); pen.restore();
      helicopter(pen, x, y, .3, t, 1);
      pen.restore();
    } },
  { id: 'fence', name: 'a fence', time: 14.6, set: () => ({ them: many(5, shuffler) }),
    draw(pen, w, h, t, { them }, { ground, rim }) {
      const x = w * .5, gives = 7.4, up = 9.2, down = Math.min(1, Math.max(0, t - gives) / .5) ** 2, y = ground + 4, fade = appears(t, this.time);
      const pushed = t > 3.4 && t < gives ? Math.sin(t * 11) * .03 + during(t, 3.4, gives) * .16 : during(t, gives - .01, gives) * .16;
      pen.save(); pen.globalAlpha = fade; pen.translate(x, y); pen.rotate(pushed + down * (1.5 - .16));
      twice(pen, rim, () => { pen.fillRect(-2, -40, 4.4, 41); pen.fillRect(-3.4, -34, 7, 2.6); pen.fillRect(-3.4, -12, 7, 2.6); }); pen.restore();
      if (down < 1) { pen.save(); pen.globalAlpha = fade * (1 - down); twice(pen, rim, () => wire(pen, 2.6, [x + 16, y], [x + 3, y - 24])); pen.restore(); }
      if (t > gives + .4 && t < gives + 1.4) for (let i = 0; i < 4; i++) puff(pen, x + 8 + i * 12, y - 2, 9 + (t - gives) * 9, '150,130,112,' + .24 * (1 - during(t, gives + .4, gives + 1.4)));
      them.forEach((one, i) => {
        const stop = x - 15 - i * 13, comes = 3.2 + i * .5, falls = Math.min(1, Math.max(0, t - gives - i * .07) / .5) ** 2, rises = ease(during(t, up + i * .3, up + .9 + i * .3)), fast = Math.max(0, t - up - .9 - i * .3), away = w * .1 + 34;
        trips(pen, { ...one, x: (t < comes ? -30 - i * 14 + (stop + 30 + i * 14) * t / comes : stop) + falls * 13 + fast * away, y: y + i % 2 * 3 - (falls && !rises ? 2 : 0), step: one.from + (t < comes ? t * 4 : fast * 6), reach: t > comes - .5 ? .8 + Math.sin(t * 9 + i * 2) * .2 : .6, way: 1 }, falls * (1 - rises));
      });
      const leaves = gives + .1, runs = Math.max(0, t - leaves), man = x + 58 + runs * (w * .17 + 60);  // until then it was a very good fence
      pen.save(); pen.globalAlpha = Math.min(1, t / .8); alive(pen, { x: man, y, tall: WALKS, way: runs || t < 5 ? 1 : -1, run: runs ? 1 : 0, step: runs ? runs * 12.5 : 1.57, rim }); pen.restore();
    } },
  { id: 'barbecue', name: 'a barbecue', time: 15, when: 'day', sky: DRY, set: () => ({ one: shuffler() }),
    draw(pen, w, h, t, { one }, { ground, rim }) {
      const x = w * .38, y = ground + 4, comes = 6.2, throws = 7.2, lands = 8.3, stop = x + 62, meat = Math.min(w - 26, x + 130 + w * .1), after = Math.max(0, t - lands - .2), there = (meat - stop - 12) / 40, took = after > there;
      pen.save(); pen.globalAlpha = appears(t, this.time);
      for (let i = 0; i < 5; i++) { const p = (t * .3 + i / 5) % 1; puff(pen, x + 17 + p * 22 + Math.sin(p * 6 + i) * 4, y - 26 - p * 46, 5 + p * 12, '190,186,180,' + .3 * Math.sin(p * Math.PI)); }
      twice(pen, rim, () => { wire(pen, 1.8, [x + 11, y], [x + 17, y - 15], [x + 23, y]); pen.beginPath(); pen.arc(x + 17, y - 20, 9.6, 0, Math.PI); pen.fill(); });
      glow(pen, x + 17, y - 20, 13, '255,130,50,' + (.3 + Math.sin(t * 8) * .06)); pen.fillStyle = '#5f2617'; pen.fillRect(x + 11, y - 22.4, 6, 2.2); if (t < throws) pen.fillRect(x + 18, y - 22.4 - Math.max(0, Math.sin(t * 2.1)) ** 8 * 9, 6, 2.2);
      alive(pen, { x, y, tall: WALKS, step: 1.57, up: 1, hat: 1, rim });
      if (t > throws) { const p = during(t, throws, lands), [a, b] = lob(p, [x + 8, y - 34], [meat, y], 34); if (!took) { pen.save(); pen.translate(a, b); pen.rotate(p * 9); pen.fillStyle = '#7a3220'; pen.fillRect(-4, -1.6, 8, 3.2); pen.restore(); } }
      pen.restore();
      zed(pen, { ...one, x: t < comes ? w + 30 - (w + 30 - stop) * t / comes : stop + after * 40, y: y + 2, step: one.from + (t < comes ? t * 3.6 : after * 6), reach: t < throws || after ? 1 : .3, way: t < throws + .5 ? -1 : 1 });
    } },
  { id: 'crows', name: 'crows', time: 14, sky: DRY, when: 'day', set: () => ({ one: shuffler(), all: many(9, (i) => ({ at: .2 + (i + some(0, .7)) * .062, low: some(-1, 8), way: Math.random() < .5 ? 1 : -1, own: some(0, 6), late: some(0, .9) })) }),
    draw(pen, w, h, t, { one, all }, { ground, rim }) {
      const pace = (w + 60) / 13, x = w + 26 - t * pace;
      const each = () => { for (const { at, low, way, own, late } of all) {
        const home = w * at, lands = 1.8 + late, flies = (w + 26 - home - 44) / pace + late * .25, y = ground + low;
        if (t < lands) { const p = t / lands, q = 1 - ease(p); pen.lineWidth = 1.8; pen.beginPath(); bird(pen, home - q * (w * .3 + 60), y - 4 - q * 74, 6.4, t * 15 + own); pen.stroke(); }
        else if (t < flies) crow(pen, home + (Math.floor(t * .8 + own) % 3 ? 0 : 2.4), y, Math.floor(t * .55 + own) % 2 ? way : -way, Math.max(0, Math.sin(t * 5.4 + own)) ** 3);
        else { const s = t - flies; pen.lineWidth = 1.8; pen.beginPath(); bird(pen, home - s * (54 + own * 7), y - 6 - s * (36 + own * 3) - s * s * 9, 6.4, t * 17 + own); pen.stroke(); }
      } };
      pen.save(); pen.translate(-.9, -.9); pen.strokeStyle = pen.fillStyle = rim; each(); pen.restore(); pen.save(); pen.strokeStyle = pen.fillStyle = DARK; pen.lineCap = 'round'; each(); pen.restore();
      zed(pen, { ...one, x, y: ground + 4, step: one.from + t * 3.6, reach: 1, way: -1 });
    } },
  { id: 'struck', name: 'struck', time: 13.6, sky: ['storm'], set: (w, h) => ({ one: shuffler(), lines: bolt(some(-30, 30), -12, 0, h - 48, .3) }),
    draw(pen, w, h, t, { one, lines }, { ground, rim }) {
      const hit = 4.2, on = 7, since = t - hit, walked = Math.min(t, hit) + Math.max(0, t - on), x = -24 + walked * (w + 60) / 10.6, y = ground + 4, strong = flash(since), shakes = since > 0 && since < .8 ? Math.sin(t * 60) * 1.6 : 0;
      if (strong) { flare(pen, w, h, '176,196,255', strong); pen.save(); pen.translate(x, 0); strike(pen, lines, strong); pen.restore(); glow(pen, x, y - 20, 50, '170,196,255,' + .5 * strong); }
      zed(pen, { ...one, x: x + shakes, y, step: one.from + walked * 3.6, reach: since > 0 && t < on ? .05 : .8, lean: since > 0 && t < on ? 0 : one.lean, hair: since > 0 ? 3 : 1, way: 1 });
      if (since > 0) for (let i = 0; i < 5; i++) { const p = (t * .7 + i / 5) % 1; puff(pen, x + 3 - p * 10 + Math.sin(i * 3 + t) * 4, y - 30 - p * 30, 4 + p * 8, '176,178,190,' + .5 * Math.sin(p * Math.PI) * Math.max(.25, 1 - since / 9)); }
      if (since > 0 && since < 2.6) for (let i = 0; i < 3; i++) { const p = (t * 1.7 + i / 3) % 1; pen.fillStyle = 'rgba(190,214,255,' + (1 - p) + ')'; pen.fillRect(x + Math.sin(i * 5 + Math.floor(t * 1.7) * 3) * 12, y - 8 - odd(i + Math.floor(t * 1.7)) * 24, 1.8, 1.8); }
    } },
  { id: 'puddle', name: 'a puddle', time: 13, sky: WET, set: () => ({ drops: many(38, () => [some(-1, 1), some(.4, 1), some(1.5, 3.2)]) }),
    draw(pen, w, h, t, { drops: all }, { ground, rim }) {
      const pool = w * .5, hit = 4.6, x = t < hit ? -24 + (pool - 12 + 24) * t / hit : pool - 12 + Math.max(0, t - 8.4) * (w * .1 + 18), stands = t > hit && t < 8.4, since = t - hit, y = ground + 2;
      pen.save(); pen.globalAlpha = appears(t, this.time); pen.fillStyle = 'rgba(120,146,184,.5)'; blob(pen, pool + 12, ground + 8, 40, 3.4); pen.restore();
      alive(pen, { x: x + (stands && since < 1 ? Math.sin(t * 40) : 0), y, tall: WALKS, step: stands ? 1.57 : t * 5.8, way: 1, up: since > 1 && t < 8.2 ? (Math.sin(t * 13) > 0 ? 1 : 0) : 0, rim });  // that's a fist
      const speed = w * .5 + 170, c = pool - 24 + since * speed; if (c < w + 200) { car(pen, c, ground + 11, .5, t, Math.sin(t * 21) * .006, 1); }
      if (since > -.06 && since < 1.2) { const s = since + .06; for (const [side, own, size] of all) { const fall = -92 * own * s + 150 * s * s; if (fall < 6) { pen.fillStyle = 'rgba(186,208,240,' + (1 - s / 1.2) + ')'; blob(pen, pool + 10 + side * (24 + 62 * s), ground + 6 + fall, size * .8); } } }
      if (since > .3) for (let i = 0; i < 5; i++) { const p = (t * 1.5 + i / 5) % 1; pen.fillStyle = 'rgba(186,208,240,' + .8 * (1 - p) * Math.max(0, 1 - since / 7) + ')'; pen.fillRect(x - 7 + odd(i) * 15, y - 30 + p * 28, 1.3, 2.8); }
    } },
  { id: 'snowballs', name: 'snowballs', time: 15.4, sky: ['snow'], set: () => ({ one: shuffler() }),
    draw(pen, w, h, t, { one }, { ground, rim }) {
      const a = w * .27, b = w * .27 + Math.min(150, w * .34), y = ground + 3, flees = 9.7, runs = Math.max(0, t - flees), away = w * .15 + 60, comes = 2.4, inn = (1 - during(t, 0, comes)), zx = Math.min(w, b + 74), hits = 9;
      const men = [{ x: a - inn * (a + 30), way: 1 }, { x: b - inn * (b + 60), way: -1 }], throwsAt = [[3, 0], [4.1, 1], [5.2, 0], [6.3, 1], [7.4, 0], [8.2, 0]], flight = .8;
      zed(pen, { ...one, x: w + 24 - (w + 24 - zx) * during(t, 3.5, hits) - Math.max(0, t - 10.4) * (w * .1 + 40), y: y + 2, step: one.from + (t < hits ? t * 3.4 : Math.max(0, t - 10.4) * 6), reach: t > hits && t < 10.4 ? .2 : .9, way: -1 });
      if (t > hits) { const x = zx - Math.max(0, t - 10.4) * (w * .1 + 40); pen.fillStyle = SNOWY; blob(pen, x - 5, y - one.tall * .92, 4.6, 2.6, -.2); }
      men.forEach((man, i) => {
        const hit = throwsAt.find(([at, by], n) => by !== i && n < 5 && t > at + flight && t < at + flight + .35), throwing = throwsAt.some(([at, by]) => by === i && t > at - .4 && t < at + .1), back = runs > .1 * i || (i && t > 9.3);
        alive(pen, { x: man.x - runs * away - (hit ? man.way * 2 : 0), y, tall: WALKS * (i ? .96 : 1.03), hat: i, way: t < comes ? 1 : runs ? -1 : i && back ? 1 : man.way, run: runs ? 1 : 0, step: t < comes ? t * 6.4 : runs ? runs * 12.5 + i : 1.57, up: throwing ? 1 : 0, rim });
      });
      throwsAt.forEach(([at, by], n) => {
        const last = n === 5, from = [men[by].x + men[by].way * 6, y - 34], to = last ? [zx - 4, y - 32] : [men[1 - by].x, y - 25], p = (t - at) / flight;
        pen.fillStyle = SNOWY; if (p > 0 && p < 1) blob(pen, ...lob(p, from, to, last ? 26 : 15), 2.3);
        const s = t - at - flight; if (s > 0 && s < .5) for (let i = 0; i < 9; i++) { pen.fillStyle = 'rgba(238,241,248,' + (1 - s * 2) + ')'; blob(pen, to[0] + (odd(i + n) - .5) * 52 * s, to[1] + (odd(i + 5) - .7) * 40 * s + 60 * s * s, 1.3); }
      });
    } },
  { id: 'thaw', name: 'a snowman', time: 10.6, sky: ['snow'], set: () => ({ one: { ...shuffler(), hair: 0 } }),
    draw(pen, w, h, t, { one }, { ground, rim }) {
      const x = w * .56, y = ground + 4, out = 5.4, stop = x + 34, passes = 4.4, runs = Math.max(0, t - out - .35), man = t < passes ? -26 + (stop + 26) * t / passes : stop + runs * (w * .16 + 70), goes = Math.max(0, t - out - 1.1);
      if (t < out) {  // it was a very good snowman
        const shake = t > 4.4 ? Math.sin(t * 47) * 1.3 * during(t, 4.4, out) : 0;
        pen.save(); pen.globalAlpha = Math.min(1, t / .8); pen.translate(x + shake, y);
        for (const [b, size] of [[-8, 11], [-22, 8.4], [-34, 6.2]]) { pen.fillStyle = '#aab3c8'; blob(pen, 0, b, size); pen.fillStyle = SNOWY; blob(pen, -.9, b - .9, size - .9); }
        pen.fillStyle = '#171210'; pen.fillRect(-7, -40, 14, 2); pen.fillRect(-4.6, -48, 9.2, 8.4); blob(pen, 1.4, -36, .9); blob(pen, 4.6, -36, .9); pen.fillStyle = '#e8792a'; pen.beginPath(); pen.moveTo(3, -34.6); pen.lineTo(11, -33); pen.lineTo(3, -32.6); pen.fill();
        pen.fillStyle = REDS; pen.fillRect(-6, -29.6, 12, 2.8); pen.fillRect(-5, -28, 3, 9); pen.strokeStyle = '#3b281b'; wire(pen, 1.4, [-7, -23], [-17, -29]); wire(pen, 1.4, [7, -23], [17, -27]); pen.restore();
      } else {
        const zx = x + goes * (w * .1 + 40);
        zed(pen, { ...one, x: zx, y, step: one.from + goes * 6, reach: 1, way: 1 });
        pen.save(); pen.translate(zx + one.tall * (.14 + one.lean * .4), y - one.tall * .97); pen.rotate(.2); pen.fillStyle = '#171210'; pen.fillRect(-7, -2, 14, 2); pen.fillRect(-4.6, -10, 9.2, 8.4); pen.restore();
        const s = t - out; if (s < 1) for (let i = 0; i < 34; i++) { pen.fillStyle = 'rgba(238,241,248,' + (1 - s) + ')'; blob(pen, x + (odd(i) - .5) * (18 + 110 * s), y - odd(i + 9) * 42 - 26 * s + 92 * s * s, 1.2 + odd(i + 4) * 2.6); }
      }
      alive(pen, { x: man, y: y + 1 - Math.sin(during(t, out, out + .3) * Math.PI) * 7, tall: WALKS, way: t > passes && t < out + .35 ? -1 : 1, run: runs ? 1 : 0, step: t < passes ? t * 6 : runs ? runs * 12.5 : 1.57, rim });
    } },
  { id: 'campfire', name: 'a campfire', time: 19, when: 'night', sky: DRY, set: () => ({ one: shuffler() }),
    draw(pen, w, h, t, { one }, { ground }) {
      const x = w * .46, y = ground + 4, light = '#b8682c', comes = 8, stop = x + 74, z = Math.max(0, t - 15.4);
      pen.save(); pen.globalAlpha = appears(t, this.time);
      campfire(pen, x, y + 1, t); sitter(pen, x - 30, y + 1, 1, light, { guitar: 1, t }); sitter(pen, x + 30, y + 1, -1, light);
      for (let i = 0; i < 3; i++) { const p = (t * .36 + i / 3) % 1; note(pen, x - 30 + Math.sin(i * 2.4 + t * 1.3) * 9, y - 26 - p * 36, Math.sin(p * Math.PI) * .8); }
      // This one only came for the music
      zed(pen, { ...one, x: t < comes ? w + 24 - (w + 24 - stop) * t / comes : stop + z * 14, y: y + 1, step: one.from + (t < comes ? t * 3.2 : z * 3.4), reach: t < comes - 1 ? .8 : .05, lean: t < comes || z ? one.lean : Math.sin(t * 3.4) * .2 + .05, way: z ? 1 : -1 });
      pen.restore();
    } },
  { id: 'cart', name: 'a shopping cart', time: 8.4, rare: true, set: () => ({ one: shuffler(), two: shuffler() }),
    draw(pen, w, h, t, { one, two }, { ground, rim }) {
      const x = -50 + t / 8 * (w + 160), y = ground + 6, shake = Math.sin(t * 31) * .5;
      zed(pen, { ...two, x: x - 25, y, step: t * 10, reach: 1, lean: .3, way: 1 });
      zed(pen, { ...one, x: x - 2, y: y - 8 + shake, step: 1.57, tall: 29, reach: .8 + Math.sin(t * 9) * .2, lean: .1, way: 1 });
      twice(pen, rim, (front) => { pen.translate(x, y + shake); pen.fillStyle = front ? '#17120f' : rim; pen.beginPath(); pen.moveTo(-14, -20); pen.lineTo(15, -17); pen.lineTo(11, -7); pen.lineTo(-10, -7); pen.fill(); wire(pen, 1.8, [-19, -23], [-14, -20], [-9, -4], [12, -4]); blob(pen, -8, -1.6, 2); blob(pen, 11, -1.6, 2); if (front) { pen.strokeStyle = rim; pen.globalAlpha *= .5; for (const i of [-8, -2, 4, 10]) wire(pen, .8, [i, -18.4], [i * .82, -7.6]); wire(pen, .8, [-12, -13], [13, -12]); } });
    } },
  { id: 'wish', name: 'a wish', time: 14, when: 'night', sky: DRY, fixed: true,
    draw(pen, w, h, t, _, { ground, rim }) {  // on the roof of the house in the middle
      const x = w * .3 + 21, y = ground - 41;
      pen.save(); pen.globalAlpha = appears(t, this.time); sitter(pen, x - 9, y + 5, 1, rim); sitter(pen, x + 7, y + 4, 1, rim, { up: t > 4.6 && t < 7 }); pen.restore();
      fallingStar(pen, w * .92, 10, t - 4, 90); fallingStar(pen, w * .62, 6, t - 7.2, 50); fallingStar(pen, w * .84, 22, t - 9.1, 60); fallingStar(pen, w * .74, 5, t - 9.7, 80);
    } },
  { id: 'visitors', name: 'visitors', time: 14.4, rare: true, when: 'night', sky: DRY, set: () => ({ one: shuffler() }),
    draw(pen, w, h, t, { one }, { ground, rim }) {
      const x = w * .5, y = ground + 4, over = 4.4, takes = 5, has = 7.6, back = 9.4, drop = 9.9, gone = 11, slow = ease(during(t, 2, over)), zip = Math.max(0, t - gone) ** 2 * 420, sx = x + (1 - slow) * (w * .6 + 60) + zip, sy = 23 + Math.sin(t * 2.4) * 1.6 - Math.min(40, zip * .1);
      const lit = Math.max(ease(during(t, over, takes)) * (1 - ease(during(t, has, has + .3))), ease(during(t, back - .3, back)) * (1 - ease(during(t, drop + .3, drop + .7)))), lift = ease(during(t, takes, has)), falls = during(t, back, drop) ** 2, up = ease(during(t, 10.6, 11.6)), walks = Math.min(t, over) + Math.max(0, t - 11.6);
      if (lit) { const beam = pen.createLinearGradient(0, sy, 0, y + 4); beam.addColorStop(0, 'rgba(150,255,214,' + .55 * lit + ')'); beam.addColorStop(1, 'rgba(150,255,214,' + .16 * lit + ')'); pen.fillStyle = beam; pen.beginPath(); pen.moveTo(sx - 9, sy + 3); pen.lineTo(sx - 25, y + 4); pen.lineTo(sx + 25, y + 4); pen.lineTo(sx + 9, sy + 3); pen.fill(); }
      const high = t < back ? lift * (y - 30) : (1 - falls) * (y - 30), small = t < back ? 1 - during(t, has - .7, has) : during(t, back, back + .2);  // they had a look, and brought it back
      if (small > 0) { const zx = -26 + (x + 22) * Math.min(1, walks / over) + Math.max(0, t - 11.6) * 20; pen.save(); pen.globalAlpha = 1 - during(t, 13.4, 14.2); pen.translate(zx + (t < back ? 0 : 17 * (1 - up)), y - high); pen.scale(small, small); pen.rotate(t < back ? Math.sin(lift * 5) * .35 : -1.5 * (1 - up)); zed(pen, { ...one, x: 0, y: 0, step: one.from + walks * 3.6 + (lift && t < has ? t * 14 : 0), reach: lift && t < has ? .2 : .8, way: 1 }); pen.restore(); }
      if (t > 1.6 && sx < w + 90) {
        glow(pen, sx, sy, 34, '120,240,200,.22'); pen.fillStyle = 'rgba(170,255,226,.5)'; pen.beginPath(); pen.arc(sx, sy - 2, 8, Math.PI, 0); pen.fill();
        twice(pen, '#7fd9bd', () => blob(pen, sx, sy, 22, 4.6)); for (let i = 0; i < 5; i++) { pen.fillStyle = Math.floor(t * 4) % 5 === i ? '#eafff7' : '#3f8f79'; blob(pen, sx - 14 + i * 7, sy + 1.2, 1.3); }
      }
    } },
  { id: 'balloon', name: 'a balloon', time: 23, when: 'low', sky: DRY, set: () => ({ one: shuffler() }),
    draw(pen, w, h, t, { one }, { ground, rim }) {
      const x = -24 + t / 22.6 * (w + 50), y = 34 - Math.sin(t / 22.6 * Math.PI) * 9 + Math.sin(t * .8) * 1.4, burns = Math.max(0, Math.sin(t * 1.1)) ** 6;
      zed(pen, { ...one, x: x - 30 - Math.sin(t * .5) * 9, y: ground + 4, step: t * 4.4, reach: 1, lean: -.1, way: 1 });  // it won't get there
      const shape = (off) => { pen.beginPath(); pen.moveTo(x - 4 + off, y + 17); pen.bezierCurveTo(x - 8, y + 11, x - 16 + off, y + 6, x - 15 + off, y - 5); pen.bezierCurveTo(x - 14, y - 21 + off, x + 14, y - 21 + off, x + 15, y - 5); pen.bezierCurveTo(x + 16, y + 6, x + 8, y + 11, x + 4, y + 17); pen.fill(); };
      pen.fillStyle = rim; shape(-1.2); pen.fillStyle = '#3a1f12'; shape(0); pen.fillStyle = '#7c3c17'; for (const side of [-1, 1]) { pen.beginPath(); pen.moveTo(x + side * 1.6, y + 17); pen.quadraticCurveTo(x + side * 9, y + 3, x + side * 4, y - 17); pen.quadraticCurveTo(x + side * 14, y - 4, x + side * 3.4, y + 17); pen.fill(); }
      if (burns > .05) { glow(pen, x, y + 10, 24, '255,170,80,' + .55 * burns); pen.fillStyle = 'rgba(255,214,130,' + burns + ')'; blob(pen, x, y + 17, 1.4, 4); }
      pen.strokeStyle = pen.fillStyle = DARK; wire(pen, .8, [x - 4, y + 17], [x - 3, y + 24]); wire(pen, .8, [x + 4, y + 17], [x + 3, y + 24]); pen.fillRect(x - 3.6, y + 24, 7.2, 5); blob(pen, x - .6, y + 22, 1.6);
    } },
  { id: 'raccoon', name: 'a raccoon', time: 13.4, when: 'night',
    draw(pen, w, h, t, _, { ground, rim }) {
      const x = w * .74, y = ground + 4, peeks = 3.6, out = 6.4, lands = 6.9, shake = t > 1.6 && t < peeks ? Math.sin(t * 38) * .06 * during(t, 1.6, peeks) : 0, lid = ease(during(t, peeks, peeks + .3)), head = ease(during(t, peeks, peeks + .5)), runs = Math.max(0, t - 8), fade = appears(t, this.time);
      const face = (fx, fy, way, eyes) => { twice(pen, rim, () => { blob(pen, fx, fy, 5.4, 4.6); for (const side of [-3.4, 3]) blob(pen, fx + side, fy - 4.2, 1.8); blob(pen, fx + way * 4.6, fy + 1.4, 2.6, 1.8); }); pen.fillStyle = 'rgba(214,210,200,.65)'; pen.fillRect(fx - 4.4, fy - 2.8, 8.8, 1.1); if (eyes) { pen.fillStyle = '#ffe2a0'; for (const side of [-1.4, 2.6]) blob(pen, fx + side * way, fy - .4, .95); } };
      pen.save(); pen.globalAlpha = fade;
      if (t < out && head) face(x, y - 20 - head * 5, Math.floor(t * 1.4) % 2 ? 1 : -1, t % 1.7 > .12);
      pen.save(); pen.translate(x, y); pen.rotate(shake);
      twice(pen, rim, (front) => { pen.beginPath(); pen.moveTo(-9, -21); pen.lineTo(9, -21); pen.lineTo(7.6, 0); pen.lineTo(-7.6, 0); pen.fill(); if (front) { pen.fillStyle = rim; pen.globalAlpha *= .4; for (const i of [-4.4, 0, 4.4]) pen.fillRect(i - .4, -18, .9, 16); } });
      pen.restore();
      pen.save(); pen.translate(x - 10 - lid * 3, y - 21 + ease(during(t, out, out + .4)) * 19); pen.rotate(shake - lid * .9); twice(pen, rim, () => { pen.fillRect(0, -3, 20, 3); pen.fillRect(8, -5, 4, 2); }); pen.restore();
      pen.restore();
      if (t > out) {
        const p = during(t, out, lands), [a, b] = p < 1 ? lob(p, [x, y - 22], [x - 26, y], 9) : [x - 26 - runs * (w * .14 + 34), y - Math.abs(Math.sin(runs * 11)) * 2.6];
        twice(pen, rim, () => { for (const [i, late] of [[-6, 0], [-3, 2], [5, 1], [7, 3]]) wire(pen, 2.2, [a + i, b - 5], [a + i + Math.sin(runs * 22 + late) * 3, b]); blob(pen, a, b - 7.4, 9.4, 5.2); wire(pen, 5, [a + 7, b - 8], [a + 13, b - 12], [a + 18, b - 11]); });
        pen.strokeStyle = 'rgba(214,210,200,.55)'; wire(pen, 1.3, [a + 11, b - 13], [a + 12.4, b - 8.6]); wire(pen, 1.3, [a + 15, b - 14], [a + 15.6, b - 9.4]); face(a - 10, b - 10, -1, t % 1.7 > .12);
        pen.fillStyle = '#e0a13c'; pen.beginPath(); pen.moveTo(a - 14, b - 8); pen.lineTo(a - 22, b - 9.4); pen.lineTo(a - 17, b - 3.6); pen.fill(); pen.fillStyle = REDS; blob(pen, a - 17.6, b - 7.4, 1);  // the last slice
      }
    } },
  { id: 'sleigh', name: 'a sleigh', time: 13, days: 'christmas', set: () => ({ one: shuffler() }),
    draw(pen, w, h, t, { one }, { ground, rim }) {
      const x = -30 + t / 12.4 * (w + 250), y = 40 + Math.sin(t * 1.2) * 5, at = (back) => 40 + Math.sin((t - back / 60) * 1.2) * 5;
      for (let i = 0; i < 26; i++) { const p = (t * .9 + i / 26) % 1; pen.fillStyle = 'rgba(255,216,140,' + (1 - p) + ')'; pen.fillRect(x - 112 - p * 76, at(112) - 6 + (odd(i) - .5) * 14 + p * 9, 1.6, 1.6); }
      pen.strokeStyle = '#8a5a2c'; wire(pen, .9, [x, y - 11], [x - 88, at(88) - 9]);
      for (let i = 2; i >= 0; i--) { pen.save(); pen.translate(x - i * 27, at(i * 27)); pen.rotate(-.06); pen.scale(.56, .56); deer(pen, 0, 0, t * 11 + i, 0, rim); pen.restore(); }
      glow(pen, x + 12, y - 18, 11, '255,60,44,.7'); pen.fillStyle = '#ff4a38'; blob(pen, x + 12.4, y - 18.6, 1.7);
      const s = x - 98, b = at(98); twice(pen, rim, (front) => { pen.fillStyle = front ? '#7d1a14' : rim; pen.beginPath(); pen.moveTo(s - 14, b - 17); pen.quadraticCurveTo(s - 12, b - 9, s - 2, b - 9); pen.quadraticCurveTo(s + 9, b - 9, s + 11, b - 15); pen.lineTo(s + 11, b - 3); pen.lineTo(s - 13, b - 3); pen.fill(); pen.strokeStyle = front ? '#c08a3e' : rim; wire(pen, 1.4, [s - 15, b], [s + 12, b], [s + 17, b - 5]); });
      pen.fillStyle = '#3d2717'; blob(pen, s - 8, b - 14, 6, 6.4); pen.fillStyle = REDS; blob(pen, s + 3, b - 13, 4.4, 5); pen.fillStyle = '#d8a583'; blob(pen, s + 4, b - 20, 2.8); pen.fillStyle = SNOWY; blob(pen, s + 5, b - 18.4, 2.6, 2); santaHat(pen, s + 3.6, b - 21.6, .52);
      for (const [n, from] of [[0, 4], [1, 6.4], [2, 8.6]]) { const p = during(t, from, from + 3), px = -128 + from / 12.4 * (w + 250) + Math.sin(p * 9) * 5; if (p > 0 && t < 12.6 && px > 0) { const py = 40 + p * (ground - 36); pen.globalAlpha = 1 - during(t, 11.8, 12.6); if (p < 1) { pen.fillStyle = 'rgba(238,241,248,.75)'; pen.beginPath(); pen.arc(px, py - 15, 7, Math.PI, 0); pen.fill(); pen.strokeStyle = 'rgba(238,241,248,.5)'; wire(pen, .6, [px - 7, py - 15], [px, py - 7], [px + 7, py - 15]); } pen.fillStyle = [REDS, '#2f6b45', '#3b5f94'][n]; pen.fillRect(px - 4, py - 7, 8, 7); pen.fillStyle = '#f0d08a'; pen.fillRect(px - .7, py - 7, 1.4, 7); pen.fillRect(px - 2.4, py - 8.4, 4.8, 1.4); pen.globalAlpha = 1; } }
      const zx = w + 26 - t / 12.6 * (w + 56); zed(pen, { ...one, hair: 0, x: zx, y: ground + 5, step: one.from + t * 3.4, reach: .8, way: -1 }); santaHat(pen, zx - one.tall * (.1 + one.lean * .4), ground + 5 - one.tall * .93, .8, -1);
    } },
  { id: 'midnight', name: 'fireworks', time: 15, days: 'newyear', set: (w) => ({ them: many(4, (i) => ({ ...shuffler(), at: .3 + i * .15 })), all: many(11, (i) => ({ x: some(.1, .9) * w, y: some(16, 38), at: 1.4 + i * .95, color: PARTY[i % 5], size: some(18, 28) })) }),
    draw(pen, w, h, t, { them, all }, { ground, rim }) {
      all.forEach((one, i) => { climbs(pen, one.x, one.y, ground, t - one.at); burst(pen, one.x, one.y, t - one.at, one.color, one.size, i); });
      pen.save(); pen.globalAlpha = appears(t, this.time); for (const one of them) zed(pen, { ...one, x: one.at * w, y: ground + 4 + one.from % 1 * 3, step: one.from + t * .6, reach: .05, lean: -.12 + Math.sin(t + one.from) * .03, way: one.from > 3 ? 1 : -1 }); pen.restore();
    } },
  { id: 'sweets', name: 'trick or treat', time: 15.4, days: 'halloween', set: () => ({ them: many(3, () => ({ ...shuffler(), hair: 0, lean: .15 })) }),
    draw(pen, w, h, t, { them }, { ground, rim }) {
      them.forEach((one, i) => {
        const x = -24 - i * 34 + t / 15 * (w + 130), y = ground + 3 + i % 2 * 3, tall = [30, 34, 26][i], head = [x + tall * .17, y - tall * .9], step = one.from + t * 4;
        if (i === 1) { twice(pen, rim, (front) => { pen.fillStyle = front ? '#cfd0d6' : rim; pen.beginPath(); pen.moveTo(x - 7, y - 2); pen.quadraticCurveTo(x - 6, y - 36, x + 4, y - 36); pen.quadraticCurveTo(x + 12, y - 35, x + 12, y - 2); for (let k = 0; k < 4; k++) pen.quadraticCurveTo(x + 9.6 - k * 4.8, y - 6 + Math.sin(step + k) * 1.4, x + 7.2 - k * 4.8, y - 2); pen.fill(); if (front) { pen.fillStyle = '#1b1716'; blob(pen, x + 3.4, y - 28, 1.6, 2.2); blob(pen, x + 8.4, y - 28, 1.6, 2.2); } }); }
        else zed(pen, { ...one, tall, x, y, step, reach: .75, way: 1 });
        if (!i) { pen.fillStyle = '#d96c1b'; blob(pen, ...head, 7, 6); pen.fillStyle = '#4a6b2e'; pen.fillRect(head[0] - 1, head[1] - 9, 2, 3.4); glow(pen, ...head, 15, '255,170,60,.4'); pen.fillStyle = '#ffe08a'; for (const a of [0, 4]) { pen.beginPath(); pen.moveTo(head[0] + a - 1.4, head[1] - .6); pen.lineTo(head[0] + a, head[1] - 3.4); pen.lineTo(head[0] + a + 1.4, head[1] - .6); pen.fill(); } pen.fillRect(head[0] - 1, head[1] + 1.6, 6, 1.3); }
        if (i === 2) twice(pen, rim, () => { blob(pen, head[0], head[1] - 2.4, 9, 1.7); pen.beginPath(); pen.moveTo(head[0] - 5, head[1] - 3); pen.lineTo(head[0] - 4, head[1] - 17); pen.lineTo(head[0] + 5, head[1] - 3); pen.fill(); });
        const hand = [x + 13, y - tall * .52 + Math.sin(step) * 1]; pen.strokeStyle = '#8a5a2c'; pen.lineWidth = 1; pen.beginPath(); pen.arc(...hand, 3.4, Math.PI, 0); pen.stroke(); pen.fillStyle = '#d96c1b'; pen.beginPath(); pen.arc(hand[0], hand[1], 4, 0, Math.PI); pen.fill();
      });
    } },
);

// More box figures of Minecraft, like the ones in scenes.js
Object.assign(BEASTS, {
  villager: (s) => [[-1.4, -7, 3.6, 7, s], [1.4, -7, 3.6, 7, -s], [0, -25, 7.6, 20, 0], [.4, -34, 8, 10, 0], [5.4, -28.4, 2.4, 5, 0], [2.8, -20.6, 7, 4, 0]],
  giant: (s) => [[0, -32, 4.8, 26, -s * .5], [-2, -16, 5, 16, s * .7], [2, -16, 5, 16, -s * .7], [0, -20, 7, 5, 0], [0, -34, 10, 14.6, 0], [2, -43, 8, 10, 0], [7, -37, 2.4, 4.8, 0], [0, -32, 4.8, 26, s * .5, '#17130f']],
  giver: () => [[-2, -16, 5, 16, 0], [2, -16, 5, 16, 0], [0, -20, 7, 5, 0], [0, -34, 10, 14.6, 0], [2, -43, 8, 10, 0], [7, -37, 2.4, 4.8, 0], [0, -32, 4.8, 24, -1.05, '#17130f']],
  sheep: (s) => [[-4.8, -7, 3, 7, s], [4.4, -7, 3, 7, -s], [-4.8, -7, 3, 7, -s], [4.4, -7, 3, 7, s], [0, -18, 16.6, 12, 0], [10, -20.6, 6, 7, 0]],
  fox: (s) => [between(-5, -8, -14, -6 + s * 2, 4.4), [-4.4, -4.8, 2, 4.8, s], [4, -4.8, 2, 4.8, -s], [-4.4, -4.8, 2, 4.8, -s], [4, -4.8, 2, 4.8, s], [-.4, -10, 11.4, 5.6, 0, '#8f4519'], [7.4, -12.6, 6.8, 6, 0, '#a9531f'], [11.6, -9, 2.8, 2.6, 0, '#d8d2c6'], [5.4, -15, 2, 2.6, 0], [8.6, -15, 2, 2.6, 0], between(-12, -6.4, -15, -5.6 + s * 2, 4.4)],
  cat: (s) => [[-4.6, -5, 1.8, 5, s], [3.6, -5, 1.8, 5, -s], [-4.6, -5, 1.8, 5, -s], [3.6, -5, 1.8, 5, s], [-.4, -8.6, 11, 4, 0], [6.6, -12, 5, 5, 0], [9.6, -9.6, 1.6, 2, 0], [5.4, -13.4, 1.4, 1.6, 0], between(-5.6, -7.6, -8.6, -14 - s, 1.5)],
  piglin: (s) => [[0, -12, 4.4, 12, s], [0, -12, 4.4, 12, -s], [0, -24, 4.8, 12.6, 0], [.4, -32, 9, 8, 0], [5.4, -28, 2, 3.4, 0], [-1, -31, 2.4, 5, .3], [0, -23.4, 3.6, 11.6, -s], [0, -23.4, 3.6, 11.6, -1.1], [13, -28, 1.8, 11, .35, '#e0b33a'], [11.2, -18.6, 5, 1.6, .35, '#a5742a']],
});
function present(pen, x, y, color) { pen.fillStyle = color; pen.fillRect(x - 4, y - 8, 8, 8); pen.fillStyle = '#f0d08a'; pen.fillRect(x - 1, y - 8, 2, 8); pen.fillRect(x - 3, y - 10, 6, 2); }
function pumpkin(pen, x, y, size, way) { glow(pen, x, y, size * 1.6, '255,160,60,.4'); pen.fillStyle = '#a44c10'; pen.fillRect(x - size / 2, y - size / 2, size, size); pen.fillStyle = '#e07a22'; pen.fillRect(x - size / 2 + 1, y - size / 2, size - 1.6, size - 1.4); pen.fillStyle = '#ffe08a'; const m = x + way * 1.4, k = size / 9; pen.fillRect(m - 3 * k, y - 1.8 * k, 1.8 * k, 1.8 * k); pen.fillRect(m + 1.2 * k, y - 1.8 * k, 1.8 * k, 1.8 * k); pen.fillRect(m - 2.4 * k, y + 1.4 * k, 4.8 * k, 1.4 * k); }
function phantom(pen, x, y, flap, way, rim) {
  twice(pen, rim, (front) => { pen.translate(x, y); pen.scale(way, 1); const up = Math.sin(flap) * 4; pen.fillRect(-7, -2, 13, 3.6); pen.fillRect(6, -2.6, 5, 3.4); pen.fillRect(-13, -1.4, 6, 2); for (const [a, b, wide] of [[-4, -3 - up * .5, 8], [-6, -5 - up, 7], [-8, -7 - up * 1.4, 5]]) pen.fillRect(a, b, wide, 2.6); if (front) { pen.fillStyle = '#9dff7a'; pen.fillRect(9, -1.6, 1.8, 1.4); } });
}
function bee(pen, x, y, t, way) { pen.fillStyle = 'rgba(226,234,246,.7)'; pen.fillRect(x - 2, y - 5.6 - Math.abs(Math.sin(t * 40)) * 1.6, 4, 2.4); pen.fillStyle = '#e9ab2e'; pen.fillRect(x - 4, y - 3.4, 8, 5.4); pen.fillStyle = '#23170c'; pen.fillRect(x - 1.8, y - 3.4, 1.6, 5.4); pen.fillRect(x + 1.2, y - 3.4, 1.6, 5.4); pen.fillRect(x + way * 3 - .7, y - 1.6, 1.4, 1.6); }
function flower(pen, x, y, color, grown = 1) { pen.fillStyle = '#4a6b2e'; pen.fillRect(x - .7, y - 7 * grown, 1.4, 7 * grown); pen.fillRect(x + .7, y - 3 * grown, 2, 1.4); if (grown > .5) { pen.fillStyle = color; pen.fillRect(x - 2.4, y - 10 * grown, 4.8, 3.6); pen.fillRect(x - 1.2, y - 11.2 * grown, 2.4, 6); pen.fillStyle = '#ffe08a'; pen.fillRect(x - .8, y - 9 * grown, 1.6, 1.6); } }
const afire = (pen, x, y, t, strong, tall = 27) => { if (strong <= 0) return; glow(pen, x, y - tall / 2, 26, '255,140,50,' + .45 * strong); for (let i = 0; i < 16; i++) { const p = (t * 1.6 + odd(i)) % 1; square(pen, x + (odd(i + 4) - .5) * 13, y - p * (tall + 9), 4.4 * (1 - p) + 1, 'rgba(' + EMBER[Math.floor(p * 2.9)] + ',' + (1 - p) * strong + ')'); } };

SCENES.minecraft.push(
  { id: 'poppy', name: 'a poppy', time: 17, when: 'day', sky: DRY,
    draw(pen, w, h, t, _, { ground, rim }) {
      const x = w * .46, comes = 4.6, gives = 5.2, took = 8, goes = 9.6, on = Math.max(0, t - goes), pace = w * .075 + 18, kid = x + 31 + (1 - during(t, 0, comes - .6)) * (w - x) + on * pace, still = t > comes && t < goes, a = t < comes ? -36 + (x + 36) * t / comes : x + on * pace, happy = t > took && t < goes ? Math.abs(Math.sin((t - took) * 7)) * 5 : 0;
      beast(pen, still && t > gives - .3 && t < took + .5 ? 'giver' : 'giant', a, ground, still ? 0 : t * 3.6, 1, rim);
      beast(pen, 'villager', kid, ground - happy - (on ? Math.abs(Math.sin(on * 6)) * 3 : 0), t < comes - .6 || on ? t * 8 : 0, on ? 1 : -1, rim, { u: .5 });
      if (t > gives - .3) { const p = ease(during(t, took - .4, took)); flower(pen, t < took ? a + 21 - p * 1 : kid + (on ? 5 : -5), ground - (t < took ? 14 - p * 4 : 8 + happy), '#d8352a', .8); }
      for (const at of [took + .1, took + .5, took + .9]) heart(pen, x + 26 + (at * 10 % 5) * 2, ground - 24, t - at);
    } },
  { id: 'bees', name: 'bees', time: 16, when: 'day', sky: DRY, set: () => ({ all: many(7, (i) => ({ at: .2 + i * .1 + some(-.02, .02), color: ['#d8352a', '#e9c23a', '#5a86d8', '#e6e4da', '#d970a6'][Math.floor(some(0, 5))] })) }),
    draw(pen, w, h, t, { all }, { ground }) {
      pen.save(); pen.globalAlpha = 1 - ease(during(t, 14.6, 15.8)); all.forEach((one, i) => flower(pen, one.at * w, ground, one.color, ease(during(t, i * .16, .7 + i * .16)))); pen.restore();
      for (let i = 0; i < 3; i++) {
        const stops = [0, 1, 2, 3].map((n) => all[(i * 2 + n * 3) % all.length].at * w), time = t - 1.6 - i * .7, n = Math.floor(time / 2.9), f = time - n * 2.9, from = n < 1 ? -30 : stops[n - 1], to = n < 4 ? stops[n] : w + 40, p = ease(f / 1.7); if (time < 0) continue;
        const over = n > 4, x = over ? w + 60 : from + (to - from) * p, low = ground - 12, y = low - Math.sin(p * Math.PI) * 25 - (n < 1 ? (1 - p) * 40 : 0) - (n >= 4 ? p * 40 : 0) + Math.sin(t * 9 + i) * 1.4; bee(pen, x, y, t + i, to > from ? 1 : -1);
        if (f > 1.7 && n < 4) for (let k = 0; k < 3; k++) { const s = (t * 1.4 + k / 3) % 1; square(pen, x - 4 + k * 4, y + 2 + s * 9, 1.6 * (1 - s), '#ffe08a'); }
      }
    } },
  { id: 'phantoms', name: 'phantoms', time: 16.4, when: 'night', sky: DRY, fixed: true,
    draw(pen, w, h, t, _, { ground, rim }) {
      const x = w * .46, comes = 4, puts = 4.4, lies = 5, wakes = 11.6, packs = 12.4, sleeps = t > lies && t < wakes, man = t < comes ? -24 + (x + 24) * t / comes : x + Math.max(0, t - packs) * (w * .13 + 20), leaves = Math.max(0, t - 6.4);
      for (let i = 0; i < 3; i++) { const a = t * (1.1 + i * .14) + i * 2.1, base = t < comes ? man : x, far = 44 + i * 13, swoop = t < lies ? Math.max(0, Math.sin(t * 1.5 + i * 2)) ** 4 * 26 : 0; phantom(pen, base + Math.cos(a) * far + leaves ** 2 * (13 + i * 5) - Math.max(0, 1.6 - t) * 90, 27 + i * 6 + Math.sin(a * 1.7) * 7 + swoop - leaves * leaves * 2, t * 8 + i * 2, leaves > 1 || -Math.sin(a) > 0 ? 1 : -1, rim); }
      if (t > puts && t < packs) { pen.fillStyle = '#6f431c'; pen.fillRect(x + 2, ground - 4, 30, 2); pen.fillRect(x + 3, ground - 2, 2.4, 2); pen.fillRect(x + 28.6, ground - 2, 2.4, 2); pen.fillStyle = '#9c2a20'; pen.fillRect(x + 2, ground - 9, 21, 5); pen.fillStyle = '#e4e6ec'; pen.fillRect(x + 23, ground - 9, 9, 5); }
      if (sleeps) { square(pen, x + 27, ground - 12, 7, DARK); pen.fillStyle = '#b3352a'; pen.fillRect(x + 3, ground - 11.4, 21, 5); for (let i = 0; i < 3; i++) { const p = (t * .4 + i / 3) % 1, s = 2 + p * 3, a = x + 32 + p * 14, b = ground - 18 - p * 24; pen.strokeStyle = 'rgba(226,232,250,' + Math.sin(p * Math.PI) * .8 + ')'; pen.lineJoin = 'miter'; wire(pen, 1.2, [a, b], [a + s, b], [a, b + s], [a + s, b + s]); } }
      else steve(pen, man, ground, t < comes ? t * 9 : t > packs ? t * 5.6 : 1.57, 1, rim);
      specks(pen, x + 17, ground, t - packs, ['#9c2a20', '#e4e6ec', '#6f431c'], 14, 8, 12);
    } },
  { id: 'sunrise', name: 'sunrise', time: 13, when: 'dawn', sky: DRY,
    draw(pen, w, h, t, _, { ground, rim }) {
      const pace = w * .085 + 10;
      [['zombie', 0, 3, 7.4], ['skeleton', 28, 3.7, 8.2], ['zombie', 58, 4.4, 8.9]].forEach(([kind, back, burns, ends], i) => {
        const hot = Math.max(0, t - burns), x = -20 - back + Math.min(t, burns) * pace + w * .14 + Math.sin(hot * 2.6) * 34, way = hot && Math.cos(hot * 2.6) < 0 ? -1 : 1;
        if (t < ends) { mob(pen, kind, x, ground, t * (hot ? 13 : 5) + i, way, rim); afire(pen, x, ground, t + i, ease(hot / .5)); }
        specks(pen, x, ground, t - ends, ['#d8d4cc', '#a8a49c'], 10, 26, 16); if (kind === 'skeleton' && t > ends) { pen.save(); pen.globalAlpha = 1 - during(t, 11.8, 12.8); pen.fillStyle = '#ded9cb'; pen.fillRect(x - 4, ground - 3, 9, 1.8); pen.fillRect(x - 5, ground - 4, 2, 3.6); pen.fillRect(x + 4, ground - 4, 2, 3.6); pen.restore(); }
      });
      mob(pen, 'creeper', -24 + t / 12.6 * (w + 60), ground, t * 5, 1, rim);  // doesn't mind the sun
    } },
  { id: 'bell', name: 'the bell', time: 12.6, when: 'dusk', sky: DRY, fixed: true,
    draw(pen, w, h, t, _, { ground, rim }) {
      const bell = w * .12 + 21 + Math.min(120, w * .24), door = w * .12 + 21, rings = [1.6, 2.4, 3.2], last = rings.findLast((at) => t > at), swing = last ? Math.sin((t - last) * 9) * .5 * Math.exp(-(t - last) * 1.5) : 0;
      pen.save(); pen.globalAlpha = appears(t, this.time); twice(pen, rim, () => { pen.fillRect(bell - 9, ground - 24, 2.6, 24); pen.fillRect(bell + 7, ground - 24, 2.6, 24); pen.fillRect(bell - 10, ground - 26, 21, 2.6); });
      pen.save(); pen.translate(bell, ground - 23); pen.rotate(swing); pen.fillStyle = '#9c6d1c'; pen.fillRect(-4.6, 0, 9.2, 9); pen.fillStyle = '#eec04a'; pen.fillRect(-4.6, 0, 7.6, 8); pen.fillRect(-5.8, 8, 11.6, 2.4); pen.restore();
      if (last && t - last < .7) { pen.strokeStyle = 'rgba(255,220,140,' + .7 * (1 - (t - last) / .7) + ')'; pen.lineWidth = 1.3; for (const side of [0, Math.PI]) { pen.beginPath(); pen.arc(bell, ground - 17, 12 + (t - last) * 24, side - .5, side + .5); pen.stroke(); } }
      pen.restore();
      const run = w * .16 + 34; let inside = 0;
      [[bell + 19, 3.9, 1, 0], [w * .62, 2.3, 1, 1], [w * .7, 2.7, .55, 1], [w * .82, 2.5, 1, 1]].forEach(([home, goes, size], i) => {
        const at = Math.max(0, t - goes), x = home - at * run, there = goes + (home - door) / run, arrives = 1 - during(t, there - .25, there); inside += during(t, there, there + .2) * (1 - during(t, there + .5, there + 1.1));
        if (arrives > 0) { pen.save(); pen.globalAlpha = Math.min(arrives, ease(during(t, 0, .7))); beast(pen, 'villager', x, ground - (at ? Math.abs(Math.sin(at * 9 + i)) * 2.6 : 0), at * 12, at || !i ? -1 : 1, rim, { u: 27 / 34 * size }); pen.restore(); }
      });
      if (inside) glow(pen, door, ground - 12, 44, '255,176,90,' + .4 * Math.min(1, inside));
    } },
  { id: 'minecart', name: 'a minecart', time: 9.4,
    draw(pen, w, h, t, _, { ground, rim }) {
      const x = -40 + Math.max(0, t - .7) / 8 * (w + 150), y = ground - 2, cart = (a, load) => { load(); twice(pen, rim, (front) => { pen.fillStyle = front ? '#1d1b1c' : rim; pen.fillRect(a - 12, y - 11, 24, 8); pen.fillRect(a - 13, y - 13, 26, 2.6); pen.fillRect(a - 8, y - 3.4, 5, 3.4); pen.fillRect(a + 3, y - 3.4, 5, 3.4); }); };
      pen.save(); pen.globalAlpha = appears(t, this.time, .6); pen.fillStyle = '#6f431c'; for (let a = 3; a < w; a += 12) pen.fillRect(a, ground - 1.4, 5, 2.6); pen.fillStyle = '#a9a7a4'; pen.fillRect(0, ground - 2.6, w, 1.5); pen.restore();
      const shake = Math.sin(t * 27) * .5; cart(x - 34, () => { pen.fillStyle = '#5b3a1a'; pen.fillRect(x - 43, y - 24 + shake, 18, 13); pen.fillStyle = '#8a5a28'; pen.fillRect(x - 42, y - 23 + shake, 16, 4); pen.fillStyle = '#d8d4cc'; pen.fillRect(x - 35.6, y - 20 + shake, 3, 4); });
      cart(x, () => steve(pen, x, y + 1 + shake, 1.57, 1, rim));
      for (let i = 0; i < 7; i++) { const p = (t * 3 + i / 7) % 1; square(pen, x - 50 - p * 16, y - Math.sin(p * 3) * 7 * odd(i), 2 * (1 - p), '#ffd98a'); }
    } },
  { id: 'fishing', name: 'fishing', time: 17, sky: WET,
    draw(pen, w, h, t, _, { ground, rim }) {
      const x = w * .4, pool = x + 26, wide = Math.min(110, w * .28), comes = 3.6, casts = 4.4, bites = [7.6, 11.4], goes = 13.6, man = t < comes ? -24 + (x + 24) * t / comes : x - Math.max(0, t - goes) * (w * .14 + 30), out = t > casts && t < goes - .4, tip = [x + 23, ground - 31];
      pen.save(); pen.globalAlpha = appears(t, this.time); pen.fillStyle = '#16283f'; pen.fillRect(pool, ground - 1, wide, 13); pen.fillStyle = 'rgba(130,170,220,.55)'; pen.fillRect(pool, ground - 1, wide, 1.6); for (let i = 0; i < 4; i++) pen.fillRect(pool + 8 + ((t * 5 + i * 31) % (wide - 24)), ground + 3 + i % 2 * 4, 9, 1); pen.restore();
      steve(pen, man, ground, t < comes || t > goes ? t * 5.6 : 1.57, t > goes ? -1 : 1, rim);
      if (out) {
        const bob = pool + wide * .55, bite = bites.find((at) => t > at - .7 && t < at), pulls = bites.find((at) => t > at && t < at + 1), p = pulls ? t - pulls : 0, first = during(t, casts, casts + .6), end = pulls ? lob(p, [bob, ground - 2], [x + 6, ground - 14], 34) : first < 1 ? lob(first, tip, [bob, ground - 2], 12) : [bob, ground - 2 + (bite ? Math.abs(Math.sin(t * 16)) * 3 : Math.sin(t * 2.4) * .8)];
        pen.strokeStyle = '#8a5a28'; wire(pen, 1.7, [x + 9, ground - 17], tip); pen.strokeStyle = 'rgba(226,230,240,.55)'; pen.lineWidth = .7; pen.beginPath(); pen.moveTo(...tip); pen.quadraticCurveTo((tip[0] + end[0]) / 2, Math.max(tip[1], end[1] - 8), ...end); pen.stroke();
        if (!pulls) { square(pen, end[0], end[1], 3, '#d8352a'); square(pen, end[0], end[1] + 1.4, 2, '#eef1f8'); }
        else if (pulls === bites[0]) { pen.save(); pen.translate(...end); pen.rotate(Math.sin(t * 22) * .4 - .6); pen.fillStyle = '#c96a4a'; pen.fillRect(-5, -2.4, 9, 4.8); pen.fillRect(4, -3.4, 2.6, 6.8); pen.fillStyle = '#1a1210'; pen.fillRect(-3.6, -1.2, 1.4, 1.4); pen.restore(); }
        else { pen.save(); pen.translate(...end); pen.rotate(p * 3); pen.fillStyle = '#7a4a22'; pen.fillRect(-3, -5, 4.6, 8); pen.fillRect(-3, 1, 9, 4); pen.fillStyle = '#4a2b14'; pen.fillRect(-3, 4.4, 9, 1.4); pen.restore(); }  // not every catch is a good one
        for (const at of bites) for (let i = 0; i < 8; i++) { const s = t - at; if (s > 0 && s < .6) square(pen, bob + (odd(i) - .5) * 44 * s, ground - 2 - (30 + odd(i + 3) * 40) * s + 110 * s * s, 2, 'rgba(180,206,242,' + (1 - s / .6) + ')'); }
      }
    } },
  { id: 'changed', name: 'an unlucky pig', time: 13.4, sky: ['storm'], set: (w, h) => ({ line: steps(0, h - 14, 5) }),
    draw(pen, w, h, t, { line }, { ground, rim }) {
      const hit = 4.4, since = t - hit, on = 8, x = -24 + (Math.min(t, hit) + Math.max(0, t - on) * 1.3) / 11.2 * (w + 60), strong = flash(since);
      if (strong) { flare(pen, w, h, '176,196,255', strong); pen.save(); pen.translate(x - line.end, 0); zap(pen, line, strong * .9); pen.restore(); }
      if (since < .12) beast(pen, 'pig', x, ground, t * 6, 1, rim); else beast(pen, 'piglin', x, ground, t > on ? t * 5.4 : 0, t < 7.6 && Math.floor((t - hit) / .9) % 2 ? -1 : 1, rim);  // it has some questions
      smoke(pen, x, ground - 12, 22, since, this.puffs ||= smoky(20), 1.2);
    } },
  { id: 'fox', name: 'a fox', time: 14, sky: ['snow'],
    draw(pen, w, h, t, _, { ground, rim }) {
      const spot = w * .5, comes = 3.8, leaps = 5.6, dives = 6.5, out = 9, x = t < comes ? -24 + (spot - 32 + 24) * t / comes : t < leaps ? spot - 32 : spot + 4 + Math.max(0, t - 10) * (w * .13 + 20), y = ground + 1;
      const drift = appears(t, this.time); pen.fillStyle = 'rgba(228,232,242,' + drift + ')'; pen.fillRect(spot - 17, ground - 3, 40, 4.4); pen.fillRect(spot - 11, ground - 6, 28, 4);
      if (t < leaps) beast(pen, 'fox', x, y + (t > comes ? Math.abs(Math.sin((t - comes) * 5)) * 1.4 : 0), t < comes ? t * 9 : 0, 1, rim);
      else if (t < dives) { const p = during(t, leaps, dives), [a, b] = lob(p, [spot - 32, y], [spot + 3, y - 2], 38); pen.save(); pen.translate(a, b - 7); pen.rotate(-.8 + p * 2.3); beast(pen, 'fox', 0, 7, 1.57, 1, rim); pen.restore(); }
      else if (t < out) { pen.save(); pen.beginPath(); pen.rect(0, 0, w, ground - 4); pen.clip(); pen.translate(spot + 3, y - 7 - Math.sin(t * 13) * .8); pen.rotate(1.5 + Math.sin(t * 13) * .12); beast(pen, 'fox', 0, 7, t * 16, 1, rim); pen.restore(); }
      else beast(pen, 'fox', x, y - Math.sin(during(t, out, out + .4) * Math.PI) * 8, t > 10 ? t * 10 : 0, 1, rim);
      if (t > out) { pen.fillStyle = SNOWY; if (t < 10.6) pen.fillRect(x + 3, y - 12.4 - Math.sin(during(t, out, out + .4) * Math.PI) * 8, 6, 2); }  // still some on its nose
      for (const at of [dives, out]) specks(pen, spot + 3, ground, t - at, [SNOWY, '#cfd6e4'], 16, 18, 18);
    } },
  { id: 'colors', name: 'a special sheep', time: 14, rare: true, when: 'day',
    draw(pen, w, h, t, _, { ground, rim }) {
      const stops = t > 5 && t < 7.4, x = -24 + (Math.min(t, 5) + Math.max(0, t - 7.4)) / 11.4 * (w + 50), hop = stops ? 0 : Math.abs(Math.sin(t * 6)) * 1.6, u = 27 / 32;
      beast(pen, 'sheep', x, ground - hop, stops ? 0 : t * 6, 1, rim); pen.fillStyle = 'hsl(' + t * 70 % 360 + ' 62% 58%)'; pen.fillRect(x - 8.3 * u, ground - hop - 18 * u, 16.6 * u, 12 * u); pen.fillStyle = 'hsl(' + (t * 70 + 24) % 360 + ' 66% 68%)'; pen.fillRect(x - 8.3 * u, ground - hop - 18 * u, 15 * u, 9.6 * u); pen.fillRect(x + 6.6 * u, ground - hop - 21.6 * u, 5.4 * u, 3 * u); pen.fillStyle = '#f2ede2'; pen.fillRect(x + 10.4 * u, ground - hop - 18 * u, 1.5, 1.5);
      if (stops) { heart(pen, x, ground - 24, t - 5.3); heart(pen, x + 8, ground - 22, t - 5.9); }
    } },
  { id: 'dragon', name: 'something big', time: 14, rare: true, when: 'night', sky: DRY,
    draw(pen, w, h, t, _, { rim }) {
      const path = (back) => { const s = (t - back) / 13.6; return [-50 + s * (w + 190), 34 - Math.sin(s * 5) * 10]; }, [x, y] = path(0), flap = Math.sin(t * 3.4), size = 1.15;
      twice(pen, rim, (front) => {
        for (let i = 11; i > 0; i--) { const [a, b] = path(i * 5.4 / (w + 190) * 13.6 + .12); pen.fillRect(a - 2, b - 2.6 + Math.sin(t * 3.4 - i * .5) * 1.6, 5.4, i > 7 ? 3 : 4.4); }
        pen.fillRect(x - 13 * size, y - 5, 26 * size, 9); pen.fillRect(x + 14, y - 5, 9, 5); pen.fillRect(x + 22, y - 7, 11, 7.4); pen.fillRect(x + 32, y - 3.6, 5, 3.6); pen.fillRect(x + 23, y - 9.4, 2, 3);
        const wing = (far, dim) => { pen.fillStyle = front ? dim : rim; for (let i = 0; i < 6; i++) { const lift = flap * (i + 1) * 4.4; pen.fillRect(x - 6 - i * 2.8 + far, y - 5 - lift - (flap > 0 ? 0 : 0), 15 - i * 1.4, 4.6); pen.fillRect(x + 6 - i * 2.8 + far, y - 6 - lift, 3, 5.6); } };
        wing(5, '#15111c'); wing(0, '#1f1a29');
        if (front) { pen.fillStyle = '#e39bff'; pen.fillRect(x + 28, y - 5, 3, 1.6); }
      });
      glow(pen, x + 29, y - 4, 9, '200,120,255,.5');
    } },
  { id: 'watcher', name: 'nobody', time: 13, rare: true, when: 'night',
    draw(pen, w, h, t, _, { ground, rim }) {
      const stop = w * .36, there = w * .74, comes = 4.6, turns = 6.8, back = 8.2, runs = Math.max(0, t - back), x = t < comes ? -24 + (stop + 24) * t / comes : stop - runs * (w * .1 + 70), seen = ease(during(t, 3, 4.4)) * (t < turns ? 1 : 0);
      if (seen) { pen.save(); pen.globalAlpha = seen; blocky(pen, { kind: 'person', x: there, y: ground, tall: 27, step: 0, way: -1, rim: '#3b4664' }); pen.fillStyle = '#fff'; pen.fillRect(there - 3.4, ground - 24.4, 1.8, 1.4); pen.fillRect(there - .2, ground - 24.4, 1.8, 1.4); glow(pen, there - 1, ground - 24, 8, '255,255,255,.5'); pen.restore(); }
      steve(pen, x, ground - Math.sin(during(t, comes, comes + .3) * Math.PI) * 5, t < comes ? t * 5.4 : runs ? t * 12 : 1.57, runs ? -1 : 1, rim);
      const hand = [x + (runs ? -9.6 : 9.6), ground - 18]; square(pen, hand[0], hand[1] + 1, 2, '#6f431c'); square(pen, hand[0], hand[1] - 2.4, 3.4, '#ffd98a'); glow(pen, ...hand, 30 + Math.sin(t * 9) * 2, '255,170,80,.5');
    } },
  { id: 'cat', name: 'a cat', time: 14.4, sky: [...DRY, 'snow'],
    draw(pen, w, h, t, _, { ground, rim }) {
      const stop = w * .5, comes = 5, flees = 5.6, on = 9, man = t < comes ? -24 + (stop + 24) * t / comes : stop + Math.max(0, t - on) * (w * .12 + 16), away = Math.max(0, t - flees), pet = t < 6.4 ? w + 30 - (w + 30 - stop + 26) * ease(during(t, 2.4, 6.4)) : stop - 26 + ease(during(t, 7, 7.8)) * 44 + Math.max(0, t - on) * (w * .12 + 16);
      mob(pen, 'creeper', Math.min(t / comes, 1) * (stop - 34 + 74) - 74 - away * (w * .14 + 50), ground, away ? t * 13 : t < comes ? t * 5 : 0, away ? -1 : 1, rim);
      steve(pen, man, ground, t < comes || t > on ? t * 5.6 : 1.57, away && t < 8 ? -1 : 1, rim);
      beast(pen, 'cat', pet, ground - (t < 6.4 && t > 2.4 ? Math.abs(Math.sin(t * 8)) * 2.4 : 0), t < 6.4 ? t * 13 : t > 7 && t < 7.8 || t > on ? t * 9 : 0, t < 7 ? -1 : t < on ? -1 : 1, rim, { eye: '#a8e05a', at: [7, -10.6] });
      for (const at of [7.7, 8.1, 8.5]) heart(pen, stop + 16 + (at * 10 % 7), ground - 18, t - at);
    } },
  { id: 'delivery', name: 'a delivery', time: 13, days: 'christmas',
    draw(pen, w, h, t, _, { ground, rim }) {
      const x = -30 + t / 12.4 * (w + 230), at = (back) => 42 + Math.sin((t - back / 60) * 1.2) * 5;
      for (let i = 0; i < 22; i++) { const p = (t * .9 + i / 22) % 1; square(pen, x - 112 - p * 70, at(112) - 6 + (odd(i) - .5) * 14 + p * 8, 2.4 * (1 - p) + .6, 'rgba(255,216,140,' + (1 - p) + ')'); }
      pen.strokeStyle = '#8a5a2c'; wire(pen, 1, [x, at(0) - 8], [x - 88, at(88) - 7]);
      for (let i = 2; i >= 0; i--) { beast(pen, 'pig', x - i * 27, at(i * 27), t * 10 + i, 1, rim); pen.fillStyle = '#8a5a2c'; const a = x - i * 27 + 7, b = at(i * 27) - 14; for (const s of [0, 4]) { pen.fillRect(a + s, b - 5, 1.3, 5); pen.fillRect(a + s - 1.6, b - 5.4, 1.6, 1.3); } }
      glow(pen, x + 13, at(0) - 9, 11, '255,60,44,.7'); square(pen, x + 13, at(0) - 9, 3, '#ff4a38');
      const s = x - 100, b = at(100); steve(pen, s + 4, b + 4, 1.57, 1, rim); twice(pen, rim, (front) => { pen.fillStyle = front ? '#7d1a14' : rim; pen.fillRect(s - 15, b - 11, 28, 8); pen.fillRect(s - 15, b - 17, 5, 7); pen.fillStyle = front ? '#c08a3e' : rim; pen.fillRect(s - 16, b - 1, 32, 1.8); }); present(pen, s - 6, b - 10, '#2f6b45');
      pen.fillStyle = REDS; pen.fillRect(s + 1, b - 27, 7.6, 3); pen.fillRect(s, b - 29.4, 5, 3); pen.fillStyle = SNOWY; pen.fillRect(s + .4, b - 24.6, 8.6, 2); pen.fillRect(s - 2.4, b - 29.4, 2.6, 2.6);
      for (const [n, from] of [[0, 4], [1, 6.4], [2, 8.6]]) { const px = -130 + from / 12.4 * (w + 230), p = during(t, from, from + 1.5); if (p > 0 && px > 0) { pen.globalAlpha = 1 - during(t, 11.8, 12.6); present(pen, px, 42 + (ground - 42) * p * p, [REDS, '#2f6b45', '#3b5f94'][n]); pen.globalAlpha = 1; } }
    } },
  { id: 'rockets', name: 'fireworks', time: 15.4, days: 'newyear', set: (w) => ({ all: many(10, (i) => ({ x: w * .5 + some(-.38, .38) * w, y: some(22, 40), at: 2.6 + i * .95, kind: ['ball', 'star', 'ball', 'heart'][i % 4], color: [PARTY[i % 5], '255,246,224'], bits: SPARKS[['ball', 'star', 'ball', 'heart'][i % 4]]() })) }),
    draw(pen, w, h, t, { all }, { ground, rim }) {
      const x = w * .5, comes = 2, leaves = Math.max(0, t - 12.6);
      for (const one of all) { climbs(pen, one.x, one.y, ground, t - one.at); firework(pen, one, t - one.at, 21); }
      steve(pen, t < comes ? -24 + (x + 24) * t / comes : x + leaves * (w * .2 + 24), ground - (t > 3 && !leaves ? Math.max(0, Math.sin(t * 3.3)) * 5 : 0), t < comes ? t * 9 : leaves ? t * 7 : 1.57, 1, rim);
    } },
  { id: 'lanterns', name: 'a costume party', time: 14, days: 'halloween',
    draw(pen, w, h, t, _, { ground, rim }) {
      ['zombie', 'creeper', 'skeleton', 'person'].forEach((kind, i) => { const x = -24 - i * 34 + t / 13.6 * (w + 170), hop = Math.abs(Math.sin(t * 5 + i)) * 2.2; mob(pen, kind, x, ground - hop, t * 5 + i, 1, rim); pumpkin(pen, x + .4, ground - hop - (kind === 'creeper' ? 19 : 24), 9.4, 1); });
    } },
);

// Special days, by the date where you are
function season(day = new Date()) {
  const at = (day.getMonth() + 1) * 100 + day.getDate();
  return at >= 1218 && at <= 1226 ? 'christmas' : at === 1231 || at === 101 ? 'newyear' : at >= 1025 && at <= 1031 ? 'halloween' : '';
}

// A few things to find. They only draw something, on this screen: nothing goes to the server.
// Up in the view: a falling star by night, birds by day
function lookUp(pen, { x, y, night }, since) {
  if (night) return fallingStar(pen, x, y, since, 70);
  if (since > 3) return;
  pen.save(); pen.strokeStyle = DARK; pen.lineWidth = 1.5; pen.globalAlpha = 1 - during(since, 2, 3); pen.beginPath(); for (let i = 0; i < 5; i++) bird(pen, x + (i - 2) * (3 + since * 9) + since * 26, y + odd(i) * 9 - since * (9 + odd(i + 2) * 10), 4.6, since * 15 + i); pen.stroke(); pen.restore();
}
// One of the scenes, along the bottom of the page
let parading = false;
function parade(ids) {
  const one = [...SCENES.zomboid, ...SCENES.minecraft].find((scene) => scene.id === ids[last && gameOf() === 'minecraft' ? 1 : 0]);
  if (parading || calm.matches || !one) return;
  const canvas = make('canvas', 'parade'), w = innerWidth, h = 112, sharp = Math.min(2, window.devicePixelRatio || 1), kept = one.set ? one.set(w, h) : null, pen = canvas.getContext('2d'), from = performance.now();
  Object.assign(canvas, { width: w * sharp, height: h * sharp }); canvas.setAttribute('aria-hidden', 'true');
  document.body.append(canvas); parading = true;
  const frame = (now) => {
    const t = Math.max(0, (now - from) / 1000);
    if (t > one.time || innerWidth !== w) { canvas.remove(); parading = false; return; }
    pen.setTransform(sharp, 0, 0, sharp, 0, 0); pen.clearRect(0, 0, w, h);
    canvas.style.opacity = Math.min(1, (one.time - t) * 2);
    one.draw(pen, w, h, t, kept, { ground: h - 8, rim: '#d9782a', dark: true });
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
}
function wireFinds() {
  const CODE = 'ArrowUp ArrowUp ArrowDown ArrowDown ArrowLeft ArrowRight ArrowLeft ArrowRight b a'.split(' ');
  let taps = [], keys = 0;
  $('version').addEventListener('click', () => { const now = Date.now(); taps = [...taps.filter((at) => now - at < 2500), now]; if (taps.length > 4) { taps = []; parade(['chase', 'jockey']); } });
  document.addEventListener('keydown', ({ key, target }) => {
    if (target.closest?.('input, textarea, select, [contenteditable]')) { keys = 0; return; }
    keys = key === CODE[keys] ? keys + 1 : key === CODE[0] ? (keys === 2 ? 2 : 1) : 0;
    if (keys === CODE.length) { keys = 0; parade(['dance', 'colors']); }
  });
  if (season() === 'christmas') { const hat = make('span', 'xmas'); hat.setAttribute('aria-hidden', 'true'); hat.innerHTML = '<svg viewBox="0 0 24 20"><path fill="#c22e24" d="M4 16C5 8 3 6 1.500 7.500 6 0 17 1 20 16z"/><rect x="2.500" y="14.500" width="19" height="4.600" rx="2.300" fill="#f4f1ea"/><circle cx="2.600" cy="8" r="2.400" fill="#f4f1ea"/></svg>'; $('logo').append(hat); }
}
