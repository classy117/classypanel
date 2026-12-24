'use strict';
// What the stories share: how somebody gets somewhere, falls down, shoots, says something. T is who plays (cast.js).
{
const S = Stage, { clamp, mix, ease, over, span, css, shade, box, oval, line, poly, TAU, chance } = S;
const HOW = { person: { size: .42, walk: 66, run: 118 }, zombie: { size: .43, walk: 50, run: 96, brisk: [44, 96] }, dog: { size: .46, walk: 38, run: 74, brisk: [34, 74] }, deer: { size: .46, walk: 84, run: 140, brisk: [50, 110] }, small: { size: .4, walk: 36, run: 52, brisk: [40, 90] }, box: { size: 1.28, walk: 24, run: 29, brisk: [50, 90] }, kid: { size: .87, walk: 24, run: 29 }, beast: { size: 1.15, walk: 11.4, run: 16, brisk: [30, 70] }, horse: { size: 1.15, walk: 18, run: 30, brisk: [30, 80] }, creeper: { size: 1.24, walk: 11, run: 26, brisk: [30, 60] }, cat: { size: 1.24, walk: 10.8, run: 24, brisk: [30, 70] }, spider: { size: 1, walk: 14, run: 22 }, golem: { size: 1.5, walk: 15.6, run: 17 } };
// Somewhere at each moment, from points [when, where]: straight, with soft corners
const go = (points) => { const raw = (t) => { const i = points.findIndex(([at]) => at > t); if (i === 0) return points[0][1]; if (i < 0) return points.at(-1)[1]; const [a, x] = points[i - 1], [b, y] = points[i]; return mix(x, y, (t - a) / (b - a)); }; return (t) => { let sum = 0; for (let k = -5; k <= 5; k++) sum += raw(t + k * .05); return sum / 11; }; };
const walk = (kind, points) => S.route(points, HOW[kind], points.at(-1)[0] + .6);
const away = (t, x, v) => [[t, x], [t + 24, x + 24 * v]];  // and on, until long after nobody looks anymore
const hold = (t, a, b, soft = .35) => over(t, a, a + soft) * (1 - over(t, b, b + soft));  // from a to b, in and out softly
const GUNS = { pistol: (p) => { box(p, -1, -3, 11, 3.4, '#2b2f3a'); box(p, -1, -2, 3.6, 8, '#4a3a30'); }, rifle: (p) => { p.rotate(-.04); box(p, -14, -3, 12, 5, '#6d4a30'); box(p, -3, -3.4, 28, 3, '#2b2f3a'); box(p, 4, -1, 9, 3, '#6d4a30'); }, bat: (p) => { p.rotate(-.9); poly(p, [[-1, 4], [1.6, 4], [3, -30], [-2.4, -30]], '#b98a56'); box(p, -1.4, 0, 3.4, 5, '#3a2a22'); }, axe: (p) => { p.rotate(-.9); box(p, -1, -28, 2.8, 33, '#8a6038'); poly(p, [[1.4, -29], [10, -32], [11, -19], [1.4, -22]], '#a9b0b8'); }, guitar: (p) => { p.rotate(-.5); p.fillStyle = '#b5703a'; oval(p, -6, 4, 10, 8); oval(p, 5, 1, 7.6, 6.4); p.fillStyle = '#2a1c16'; oval(p, 0, 2.4, 2.8); box(p, 8, -1.6, 26, 3.4, '#5a3a24'); } };
Object.assign(S.Troupe.prototype, {
  guy({ seed = 1, wears, ...more }) { return this.person({ seed, look: S.liveLook(seed, wears), ...more }); },
  // Somebody on a way made by walk(): where they are now, and their steps
  goes(way, t = this.t) { return way(t); },
  shot(x, y, s, way = 1, size = 1) { if (s <= 0 || s > .14) return; this.shine(x + way * 6, y, 60 * size, '#ffd48a', 1); this.after((pen) => { pen.save(); pen.translate(x, y); pen.scale(way * size, size); pen.fillStyle = '#ffe9ae'; poly(pen, [[0, -1], [9, -4], [6, -1], [15, 0], [6, 1.4], [9, 4.4], [0, 1.4]]); pen.restore(); }); },
  // One of them that walks until "at", and then doesn't anymore
  falls(one, { seed, at, lost = '', back = 1, force = 1, y = 0, wears, ...more }) {
    const s = this.t - at, look = S.deadLook(seed, { ...wears, ...(s > 0 && lost ? { lost } : {}) }); delete more.way; if (s <= 0) return this.zombie({ seed, ...more, ...one, y: this.floor + 1 + y, look });
    const p = Math.min(1, s / .42) ** 1.5, bounce = s > .42 && s < .62 ? Math.sin((s - .42) / .2 * Math.PI) * .05 : 0, hx = one.x, hy = this.floor - 30;
    this.drops(hx, hy, s, back, force); this.zombie({ seed, ...more, ...one, look, x: hx + back * 9 * p, y: this.floor + 1.6 + y, moves: 0, down: (back * -Math.sign(one.way) > 0 ? 1 : -1) * (p - bounce), near: null, away: null }); if (lost) this.bit(lost, hx, lost === 'head' ? this.floor - 38 : hy, s, back, S.deadLook(seed, wears), force);
  },
  says(word, x, y, a, b, color = '#ffe2b4') { const p = hold(this.t, a, b, .18), dx = this.dx; if (p > 0) this.after((pen) => { pen.save(); pen.translate(x, y); pen.scale(.7 + .3 * p, .7 + .3 * p); pen.globalAlpha = p; pen.font = '700 9px Arial, Helvetica, sans-serif'; const w = pen.measureText(word).width / 2 + 5, at = x + dx, slid = at > 0 && at < this.w ? clamp(at, w + 5, this.w - w - 5) - at : 0; pen.fillStyle = 'rgba(18,16,26,.78)'; pen.beginPath(); pen.roundRect(slid - w, -9, w * 2, 13, 5); pen.moveTo(-3, 4); pen.lineTo(0, 8); pen.lineTo(3, 4); pen.fill(); pen.textAlign = 'center'; pen.fillStyle = color; pen.fillText(word, slid, .8); pen.restore(); }); },
  prop(name, x, y, w, h, draw, { turn = 0, size = 1, flip = 1, ...more } = {}) { const one = S.once('prop' + name, () => S.piece(w, h, draw, more)), pen = this.ink; if (!turn && size === 1 && flip === 1) return one(pen, x - w / 2, y - h); pen.save(); pen.translate(x, y); pen.rotate(turn); pen.scale(flip, 1); one(pen, -w / 2 * size, -h * size, size); pen.restore(); },
  shadow(x, wide, strong = .4, y = this.floor + 1) { this.ink.fillStyle = 'rgba(5,4,14,' + strong + ')'; oval(this.ink, x, y, wide, 2.2); },
  stars(x, y, p = 1, n = 3) { if (p > 0) this.after((pen) => { for (let i = 0; i < n; i++) { const a = this.clock * 5 + i * TAU / n; pen.fillStyle = 'rgba(255,226,150,' + p + ')'; oval(pen, x + Math.cos(a) * 9, y + Math.sin(a) * 2.6, 1.1); } }); },
  // A star that falls. s is how long ago
  wish(x, y, s, long = 70) { const p = span(s, 0, 1.1); if (p <= 0 || p >= 1) return; this.after((pen) => { const a = x - p * long * 1.5, b = y + p * long * .5, all = pen.createLinearGradient(a, b, a + 26, b - 9); all.addColorStop(0, 'rgba(255,248,226,' + Math.sin(p * Math.PI) + ')'); all.addColorStop(1, 'rgba(255,248,226,0)'); line(pen, 1.3, all, [a, b], [a + 26, b - 9]); }); },
});
Object.assign(S, { HOW, go, walk, away, hold, GUNS });
}
