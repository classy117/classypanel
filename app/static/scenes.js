'use strict';
// Little things that happen in the view of the world, on the overview and in the actions window: someone runs from a horde, a snow golem gets built.
// They're only for looking at. Nothing here comes from the server or reaches it. Now and then one plays, picked by chance from the ones that fit
// the weather and the hour. events.js has the view and gives them their turn, and blocks.js has the figures of Minecraft.
//
// A scene: id, time in seconds, set() for what it remembers, and draw(). Only in some weather with "sky", or only by day or by night with "when".
// "when" is also low (the sun, early or late), dawn or dusk, and "days" is for a few special dates. "rare" ones come up less often. Half of the time it's mirrored, so it comes from the other side, unless it's "fixed" to something that stands there. "trip" ones take the view somewhere else, so the weather stays behind. "bare" is from when to when the boards are off the door, in asleep.js.
const FIRST_SCENE = [9, 24], NEXT_SCENE = [35, 100];  // so many seconds after the view opens, and after the one before
const DRY = ['', 'clear'], WET = ['rain', 'storm'];

// Someone who's still alive: upright, and quick if they have to be. "aim" is a pistol (1) or a long gun (2), "up" what their hand holds over their head.
function alive(pen, { x, y, tall, step, way = 1, run = 0, aim = 0, pack = 0, hat = 0, up = 0, rim = '#d9782a' }) {
  const stands = step === null, u = tall / 100, bob = Math.abs(Math.cos(step)) * (1.5 + run * 3), lean = run * 13;  // no step: they stand still
  for (const [off, color] of [[-1.3, rim], [0, DARK]]) {
    pen.save();
    pen.translate(x + off, y + off); pen.scale(u * way, u);
    pen.strokeStyle = pen.fillStyle = color; pen.lineCap = pen.lineJoin = 'round';
    const line = (wide, ...points) => { pen.lineWidth = wide; pen.beginPath(); points.forEach(([a, b], i) => (i ? pen.lineTo(a, b) : pen.moveTo(a, b))); pen.stroke(); };
    const hip = [0, -47 - bob], neck = [lean, -78 - bob];
    for (const side of [0, Math.PI]) {  // the thigh swings, and the knee bends while the foot is off the ground
      const a = stands ? (side ? .09 : -.12) : Math.sin(step + side) * (.42 + run * .4) + run * .18, b = a - (stands ? .06 : Math.max(0, Math.cos(step + side))) * (.5 + run * .9) - run * .1, knee = [hip[0] + Math.sin(a) * 23, hip[1] + Math.cos(a) * 23], foot = [knee[0] + Math.sin(b) * 23, knee[1] + Math.cos(b) * 23];
      line(9, hip, knee, foot); line(6, foot, [foot[0] + 6, foot[1] + 1]);
    }
    line(16, [hip[0], hip[1] - 2], [neck[0], neck[1] + 6]);
    if (pack) { line(13, [neck[0] - 13, neck[1] + 12], [hip[0] - 12, hip[1] - 8]); }
    const shoulder = [neck[0], neck[1] + 5];
    if (aim) {
      line(6, shoulder, [neck[0] + 13, neck[1] + 13], [neck[0] + 27, neck[1] + 4]); line(6, shoulder, [neck[0] + 29, neck[1] + 5]);
      if (aim === 2) line(4.4, [neck[0] + 8, neck[1] + 6], [neck[0] + 52, neck[1] + 2]); else line(4.4, [neck[0] + 28, neck[1] + 1], [neck[0] + 40, neck[1] + 1]);
    } else for (const side of [0, Math.PI]) {
      if (up && side) { line(6, shoulder, [neck[0] + 11, neck[1] + 10], [neck[0] + 13, neck[1] - 8]); continue; }
      const a = -Math.sin(step + side) * (.5 + run * .7), elbow = [shoulder[0] + Math.sin(a) * 15, shoulder[1] + Math.cos(a) * 15], b = a + .35 + run * 1.2;
      line(6, shoulder, elbow, [elbow[0] + Math.sin(b) * 14, elbow[1] + Math.cos(b) * 14]);
    }
    pen.beginPath(); pen.arc(neck[0] + 3, neck[1] - 10, 9, 0, 7); pen.fill();
    if (hat) { pen.beginPath(); pen.arc(neck[0] + 3, neck[1] - 12, 9.6, Math.PI, 0); pen.fill(); line(3.4, [neck[0] - 6, neck[1] - 12], [neck[0] + 18, neck[1] - 11]); }
    pen.restore();
  }
}
// A zombie, with the light of the hour behind it
function zed(pen, one) { walker(pen, { ...one, x: one.x - 1.4, y: one.y - 1.4, color: edges(daylight()).rim }); walker(pen, one); }
// A zombie that goes down, or gets up again: p is how far it's fallen, 0 to 1
function felled(pen, one, p) { pen.save(); pen.translate(one.x, one.y); pen.rotate(-one.way * p * 1.5); zed(pen, { ...one, x: 0, y: 0 }); pen.restore(); }
// What a hit does to a zombie: a short spray, a stain on the road, and now and then something comes off. Dark shapes and a little red, over in a moment.
// It's only for zombies, never for the people. "force" is how hard it's hit: 1 for a shot, more for a car.
const RED = '#a8261b';
function spray(pen, x, y, since, way, seed, force = 1) {
  if (since < 0 || since > .7) return;
  pen.fillStyle = RED;
  for (let i = 0; i < 9 + force * 4; i++) {
    const far = odd(seed + i * 3), p = since / (.3 + odd(seed + i) * .4); if (p >= 1) continue;
    const dot = (1 - p * .6) * (.7 + odd(seed + i * 5) * 1.5);
    pen.beginPath(); pen.arc(x + way * (10 + far * 62) * force * since, y + (odd(seed + i * 7) - .72) * 64 * since + 105 * since * since, dot, 0, 7); pen.fill();
  }
}
function stain(pen, x, y, since, wide) { const p = ease(since / .9); if (p <= 0) return; pen.fillStyle = 'rgba(122,24,17,.75)'; pen.beginPath(); pen.ellipse(x, y, wide * p, 1.7 * p, 0, 0, 7); pen.fill(); }
function piece(pen, kind, x, y, since, way, floor, force = 1) {  // it flies, turning, and stays where it lands
  if (since < 0) return;
  const up = 62 * force ** .5, fall = 250, lands = (up + Math.sqrt(up * up + 2 * fall * Math.max(1, floor - y))) / fall, p = Math.min(since, lands), rolls = ease((since - lands) / .5) * 5 * force;
  for (const [off, color] of [[-1.2, edges(daylight()).rim], [0, DARK]]) {
    pen.save(); pen.translate(x + way * (34 * force * p + rolls) + off, y - up * p + fall * p * p / 2 + off); pen.rotate(way * (kind === 'head' ? 11 * p + rolls * .25 : p / lands * (Math.PI * 2 + .1)));
    pen.strokeStyle = pen.fillStyle = color; pen.lineCap = pen.lineJoin = 'round'; pen.lineWidth = kind === 'leg' ? 3.2 : 2.3; pen.beginPath();
    if (kind === 'head') { pen.arc(0, -2.6, 3.4, 0, 7); pen.rect(-.6, -1.6, 3.8, 2.6); pen.fill(); }
    else { pen.moveTo(-6, 0); pen.lineTo(0, -1.6); pen.lineTo(6, 0); if (kind === 'leg') pen.lineTo(6.6, -3); pen.stroke(); }
    if (!off) { pen.fillStyle = RED; pen.beginPath(); pen.arc(kind === 'head' ? -1 : -6, kind === 'head' ? .6 : 0, 1.4, 0, 7); pen.fill(); }
    pen.restore();
  }
}
// A zombie that dances, seen from the front. A pose is where everything is, with the feet at 0 and 100 for the height:
// hip and head [x, y], the lean of the head, the hands and the feet [x, y], left one first.
const POSES = {
  stand: [[0, -46], [0, -88], .12, [-17, -40], [17, -40], [-9, 0], [9, 0]],
  twitchL: [[-2, -45], [-5, -85], -.5, [-20, -46], [15, -36], [-10, 0], [10, 0]],
  twitchR: [[2, -45], [5, -85], .5, [-15, -36], [20, -46], [-10, 0], [10, 0]],
  clawsR: [[7, -40], [13, -80], .35, [16, -100], [42, -92], [-19, 0], [19, 0]],
  pullR: [[4, -42], [7, -82], .15, [8, -78], [34, -74], [-7, 0], [16, 0]],
  clawsL: [[-7, -40], [-13, -80], -.35, [-42, -92], [-16, -100], [-19, 0], [19, 0]],
  pullL: [[-4, -42], [-7, -82], -.15, [-34, -74], [-8, -78], [-16, 0], [7, 0]],
  clap: [[0, -46], [0, -88], 0, [-3, -120], [3, -120], [-13, 0], [13, 0]],
  slideR: [[11, -36], [2, -76], -.35, [-30, -58], [27, -30], [-22, 0], [17, 0]],
  slideL: [[-11, -36], [-2, -76], .35, [-27, -30], [30, -58], [-17, 0], [22, 0]],
  stompR: [[-4, -45], [2, -84], .25, [-31, -60], [25, -106], [-9, 0], [17, -17]],
  stompL: [[4, -45], [-2, -84], -.25, [-25, -106], [31, -60], [-17, -17], [9, 0]],
  roar: [[0, -36], [0, -78], 0, [-37, -97], [37, -97], [-24, 0], [24, 0]],
};
// Two beats of twitching, claws to the right, to the left, and again, a clap and the slide, stomps, and the big finish
const STEPS = 'stand twitchL twitchR twitchL twitchR clawsR pullR clawsR pullR clawsL pullL clawsL pullL clap slideR clap slideL stompR stompL stompR stompL clawsR clawsL clawsR clawsL roar roar roar'.split(' ');
const settles = (f, takes = .6) => { const p = f / takes, past = f - takes; return p <= 0 ? 0 : p < 1 ? p * p * (3 - 2 * p) : 1 + Math.sin(past * 13) * .05 * Math.exp(-past * 7); };
function dancer(pen, { x, y, tall, hair = 0, beat, coat = '', rim, walks = 0, step = 0, way = 1 }) {  // walks: 1 is a zombie that shuffles along, 0 one that dances
  // Every move glides into place, swings a tiny bit past it and is held until the next beat. A big one takes longer. The hands come just after the body, and a foot that moves is picked up.
  const i = Math.min(STEPS.length - 1, Math.max(0, Math.floor(beat))), f = Math.max(0, beat - i), a = POSES[STEPS[Math.max(0, i - 1)]], b = POSES[STEPS[i]], sink = Math.sin(Math.min(1, f) * Math.PI) ** 2 * 2.6;
  const takes = .46 + Math.min(.26, Math.hypot(b[3][0] - a[3][0], b[3][1] - a[3][1]) / 280), [quick, body, hands] = [0, .03, .1].map((late) => settles(f - late, takes)), when = [body, body, quick, hands, hands, quick, quick], mix = (m, n, k) => m + (n - m) * when[k], lift = (m, n) => Math.min(9, Math.abs(n - m) * .5) * Math.sin(Math.min(1, f / takes) * Math.PI);
  const sway = Math.sin(step), foot = (late) => [Math.sin(step + late) * 14 + way * 2, -Math.max(0, Math.cos(step + late)) * 5];
  const shuffles = walks && [[way * 2, -45 + Math.abs(sway) * 1.6], [way * 11, -83 + Math.abs(sway) * 2], way * .22 + sway * .07, [way * (way < 0 ? 34 : 27), -66 + sway * 4], [way * (way < 0 ? 27 : 34), -66 - sway * 4], foot(0), foot(Math.PI)];
  const over = (m, n) => m + (n - m) * walks;
  const [hip, head, tilt, handL, handR, footL, footR] = b.map((to, k) => { const now = k === 2 ? mix(a[k], to, k) : [mix(a[k][0], to[0], k), mix(a[k][1], to[1], k) + (k < 2 ? sink : k > 4 ? -lift(a[k][0], to[0]) : sink * .6)]; return !walks ? now : k === 2 ? over(now, shuffles[k]) : [over(now[0], shuffles[k][0]), over(now[1], shuffles[k][1])]; });
  const broad = over(13, 9), u = tall / 100, chest = [head[0] * .85 + hip[0] * .15, head[1] + 11];
  // The joint between two points, on the side "out"
  const joint = ([ax, ay], [bx, by], long, out) => { const far = Math.hypot(bx - ax, by - ay) || 1, h = Math.sqrt(Math.max(0, long * long - far * far / 4)); return [(ax + bx) / 2 + (by - ay) / far * h * out, (ay + by) / 2 - (bx - ax) / far * h * out]; };
  for (const [off, color] of [[-1.3, rim], [0, DARK]]) {
    pen.save(); pen.translate(x + off, y + off); pen.scale(u, u); pen.strokeStyle = pen.fillStyle = color; pen.lineCap = pen.lineJoin = 'round';
    const line = (wide, ...points) => { pen.lineWidth = wide; pen.beginPath(); points.forEach(([c, d], n) => (n ? pen.lineTo(c, d) : pen.moveTo(c, d))); pen.stroke(); };
    for (const [foot, side] of [[footL, -1], [footR, 1]]) { const top = [hip[0] + side * over(5, 2), hip[1]]; line(9, top, joint(top, foot, 24.5, over(side, way)), foot); line(6, foot, [foot[0] + over(side, way) * 6, foot[1] + 1]); }
    pen.fillStyle = off ? rim : coat || DARK; pen.beginPath();  // a coat with wide shoulders, and rags at the bottom
    pen.moveTo(chest[0] - broad, chest[1] - 3); pen.lineTo(chest[0] + broad, chest[1] - 3); pen.lineTo(hip[0] + 9, hip[1] - 6);
    for (const [rx, ry] of [[10, 5], [6, 1], [3, 7], [-1, 2], [-5, 8], [-7, 1], [-11, 4]]) pen.lineTo(hip[0] + rx, hip[1] + ry);
    pen.lineTo(hip[0] - 9, hip[1] - 6); pen.fill();
    pen.strokeStyle = pen.fillStyle;
    for (const [hand, side] of [[handL, -1], [handR, 1]]) {
      const top = [chest[0] + side * (broad - 2), chest[1]], reach = Math.hypot(hand[0] - top[0], hand[1] - top[1]), end = reach > 35 ? [top[0] + (hand[0] - top[0]) * 35 / reach, top[1] + (hand[1] - top[1]) * 35 / reach] : hand, elbow = joint(top, end, 18, over(side * Math.max(-1, Math.min(1, (chest[1] - hand[1]) / 12)), way));
      pen.strokeStyle = off ? rim : coat || DARK; line(7, top, elbow, end); pen.strokeStyle = color;
      const points = Math.atan2(end[1] - elbow[1], end[0] - elbow[0]); for (const f of [-.75, -.25, .25, .75]) line(2.2, end, [end[0] + Math.cos(points + f) * 6, end[1] + Math.sin(points + f) * 6], [end[0] + Math.cos(points + f * .4) * 10, end[1] + Math.sin(points + f * .4) * 10 + 1.6]);
    }
    if (coat && !off) { pen.strokeStyle = DARK; for (const side of [-1, 1]) line(1.8, [chest[0] + side * (broad - 2), chest[1]], [(chest[0] + hip[0]) / 2 + side * 2, (chest[1] + hip[1]) / 2 + 3]); }
    pen.fillStyle = pen.strokeStyle = color; line(6, [chest[0], chest[1] - 2], [head[0], head[1]]);
    pen.translate(head[0], head[1]); pen.rotate(tilt); pen.beginPath(); pen.ellipse(0, -7, 8.4, 10, 0, 0, 7); pen.fill();
    if (hair === 1) { pen.beginPath(); pen.moveTo(0, -19); pen.quadraticCurveTo(-13, -19, -11, 5); pen.lineTo(-7, 1); pen.lineTo(7, 1); pen.lineTo(11, 5); pen.quadraticCurveTo(13, -19, 0, -19); pen.fill(); }
    if (hair === 2) { pen.beginPath(); pen.arc(0, -10, 10.4, Math.PI, 0); pen.fill(); }
    if (hair === 3) for (const h of [-6, -2, 2, 6]) line(3, [h, -14], [h * 1.5, -21]);
    if (!off) { pen.fillStyle = rim; for (const side of [-3.2, 3.2]) { pen.beginPath(); pen.arc(side + way * walks * 3.4, -8, 1.3, 0, 7); pen.fill(); } }
    pen.restore();
  }
}
const TOLL = 34, WALKS = 40;  // how tall a zombie and someone alive are here
const shuffler = () => ({ tall: TOLL * some(.92, 1.08), lean: some(.12, .34), reach: some(.5, 1), hair: Math.floor(some(0, 4)), from: some(0, 6) });
function deer(pen, x, y, step, head, rim) {  // head: 0 up, 1 down in the grass
  for (const [off, color] of [[-1.2, rim], [0, DARK]]) {
    pen.save(); pen.translate(x + off, y + off); pen.scale(.42, .42); pen.strokeStyle = pen.fillStyle = color; pen.lineCap = pen.lineJoin = 'round';
    const line = (wide, ...points) => { pen.lineWidth = wide; pen.beginPath(); points.forEach(([a, b], i) => (i ? pen.lineTo(a, b) : pen.moveTo(a, b))); pen.stroke(); };
    for (const [at, late] of [[-24, 0], [-19, 3.1], [19, 1.6], [24, 4.7]]) { const s = Math.sin(step + late) * 9; line(5, [at, -40], [at + s * .5 + (at < 0 ? -3 : 1), -21], [at + s, 0]); }
    pen.beginPath(); pen.ellipse(0, -48, 32, 13, -.05, 0, 7); pen.fill(); line(5, [-31, -53], [-37, -46]);
    const face = [44 + head * 8, -84 + head * 72]; line(11, [24, -52], [38 + head * 4, -72 + head * 46]); line(9, [38 + head * 4, -74 + head * 46], face); line(6, face, [face[0] + 9, face[1] + 5]);
    const top = [38 + head * 6, -80 + head * 56]; for (const way of [-1, .35]) { line(2.6, top, [top[0] + way * 10, top[1] - 14], [top[0] + way * 7, top[1] - 28]); line(2.2, [top[0] + way * 9, top[1] - 13], [top[0] + way * 18 + 3, top[1] - 21]); }
    pen.restore();
  }
}
function umbrella(pen, x, y, rim, lean = 0) {
  pen.save(); pen.translate(x, y); pen.rotate(lean);
  pen.strokeStyle = DARK; pen.lineWidth = 1.4; pen.beginPath(); pen.moveTo(0, 0); pen.lineTo(0, -17); pen.stroke();
  for (const [off, color] of [[-1.3, rim], [0, '#1c1614']]) { pen.fillStyle = color; pen.beginPath(); pen.arc(0, -14 + off, 16, Math.PI, 0); for (let i = 0; i < 4; i++) pen.quadraticCurveTo(12 - i * 8, -18 + off, 8 - i * 8, -14 + off); pen.fill(); }
  pen.restore();
}
function note(pen, x, y, strong) { pen.fillStyle = 'rgba(255,190,110,' + strong + ')'; pen.beginPath(); pen.ellipse(x, y, 2.4, 1.8, -.4, 0, 7); pen.fill(); pen.fillRect(x + 1.4, y - 8, 1.2, 8); pen.fillRect(x + 1.4, y - 8, 4, 1.6); }

// A box figure of Minecraft that isn't one of the game's monsters: pigs and so on, in the same measures as boxes() in blocks.js
const BEASTS = {
  pig: (s) => [[-4.6, -6, 3.4, 6, s], [4.4, -6, 3.4, 6, -s], [-4.6, -6, 3.4, 6, -s], [4.4, -6, 3.4, 6, s], [0, -14, 16, 8.6, 0], [9.4, -16.4, 8, 8, 0], [14, -12.6, 2, 3.4, 0]],
  chicken: (s) => [[-.6, -4.4, 1.3, 4.4, s], [.6, -4.4, 1.3, 4.4, -s], [0, -10.6, 8, 6.4, 0], [4, -15.6, 4, 6.4, 0], [6.8, -13.6, 2.6, 1.8, 0], [-4.6, -11.6, 2.4, 3, 0]],
  dog: (s) => [[-4.4, -6.4, 2.2, 6.4, s], [4, -6.4, 2.2, 6.4, -s], [-4.4, -6.4, 2.2, 6.4, -s], [4, -6.4, 2.2, 6.4, s], [-.4, -11.6, 12.4, 5.4, 0], [7.4, -14.8, 6.2, 6.2, 0], [11.4, -11.8, 3, 3, 0], [5.8, -16.6, 1.8, 2.4, 0], between(-6, -11, -10.4, -15 - s * 2, 1.9)],
  llama: (s) => [[-5, -12, 3, 12, s], [5, -12, 3, 12, -s], [-5, -12, 3, 12, -s], [5, -12, 3, 12, s], [0, -21.4, 15.6, 10, 0], [8.4, -33, 5.6, 14, 0], [11.8, -31, 3.2, 3.6, 0], [7, -35, 1.6, 2.6, 0], [-1.4, -24.4, 8, 9, 0]],
  trader: (s) => [[-1.4, -7, 3.6, 7, s], [1.4, -7, 3.6, 7, -s], [0, -25, 7.6, 20, 0], [.4, -34, 8, 10, 0], [5.4, -28.4, 2.4, 5, 0], [-.6, -35.6, 9, 4, 0, '#2d3f78'], [-3.4, -35.6, 3.6, 13, 0, '#2d3f78'], [-.2, -23, 8.4, 3, 0, '#2d3f78'], [2.8, -20.6, 7, 4, 0]],
  rider: () => [between(0, -13, 6, -9, 4.4), between(6, -9, 6, -2, 4), [0, -24, 4.8, 12, 0], [.4, -32, 8, 8, 0], between(0, -22, 9.4, -20, 3.4)],
  tallone: (s) => [[0, -25, 2.6, 25, s * .7], [0, -25, 2.6, 25, -s * .7], [0, -37, 4.4, 13, 0], [.4, -45, 8, 8, 0], [0, -36, 2.4, 24, -s * .5 - .1], [0, -36, 2.4, 24, s * .5]],
};
function beast(pen, kind, x, y, step, way, rim, { u = 27 / 32, eye, at } = {}) {
  const all = BEASTS[kind](Math.sin(step) * .55);
  pen.save(); pen.translate(x, y); pen.scale(u * way, u);
  for (const [off, color] of [[1.5 / u, rim], [0, DARK]]) { pen.fillStyle = color; for (const [a, b, w, h, turn, own] of all) { pen.fillStyle = color === DARK && own || color; pen.save(); pen.translate(a - off * way, b - off); if (turn) pen.rotate(turn); pen.fillRect(-w / 2, 0, w, h); pen.restore(); } }
  if (eye) { pen.fillStyle = eye; pen.fillRect(at[0], at[1], 2.8, 1.3); }
  pen.restore();
}
const steve = (pen, x, y, step, way, rim) => blocky(pen, { kind: 'person', x, y, tall: 27, step, way, rim });
const mob = (pen, kind, x, y, step, way, rim) => blocky(pen, { kind, x, y, tall: 27, step, way, rim });
function specks(pen, x, y, since, colors, wide = 14, tall = 26, count = 14) { for (let i = 0; i < count; i++) { const p = since / (.5 + odd(i) * .5); if (p > 0 && p < 1) square(pen, x + (odd(i + 3) - .5) * wide * 2, y - odd(i + 7) * tall - p * 9, 3 * (1 - p), colors[i % colors.length]); } }
function snowman(pen, x, y, built, turn, way) {  // three pieces: how many are there, the last one still growing
  pen.save(); pen.translate(x, y); pen.rotate(turn); pen.scale(1.28, 1.28);
  [[11, 0, '#e9edf6', '#aeb6c8'], [9, -10.6, '#f4f6fb', '#b9c1d2'], [8, -19.2, '#e08a2c', '#a85c17']].forEach(([size, low, color, dark], i) => {
    const big = Math.min(1, Math.max(0, built - i)); if (!big) return;
    const s = size * (big < 1 ? big * 1.1 : 1); pen.fillStyle = dark; pen.fillRect(-s / 2, low - s, s, s); pen.fillStyle = color; pen.fillRect(-s / 2 + (way < 0 ? 0 : 1.8), low - s, s - 1.8, s - 1.4);
    if (i === 2 && big === 1) { pen.fillStyle = '#3a1c06'; pen.fillRect(way * 1.6 - 2.4, low - 6, 1.6, 1.6); pen.fillRect(way * 1.6 + .9, low - 6, 1.6, 1.6); pen.fillRect(way * 1.6 - 2.4, low - 3, 4.8, 1.3); }
    if (i === 1 && big === 1) { pen.fillStyle = '#6f431c'; pen.fillRect(-9.4, low - 7, 5.4, 1.4); pen.fillRect(4, low - 7, 5.4, 1.4); }
  });
  pen.restore();
}

const SCENES = {
  zomboid: [
    { id: 'survivors', name: 'survivors', time: 15.4, set: () => ({ us: many(Math.random() < .5 ? 2 : 3, (i) => ({ tall: WALKS * some(.92, 1.06), pack: i % 2 === 0, hat: Math.random() < .5, aim: i % 2 + 1, from: some(0, 6) })), them: many(5, shuffler) }),
      draw(pen, w, h, t, { us, them }, { ground, rim }) {
        const stop = w * .34, comes = 4, goes = 9, falls = [4.9, 5.7, 6.5, 7.4, 8.2], first = [0, .3, 0, .35, .3], comesOff = ['head', '', 'arm', 'head', ''], pace = w * .115 + 12;
        const at = t < comes ? -30 + (stop + 30) * t / comes : t < goes ? stop : stop + (t - goes) * pace, moving = t < comes || t > goes;
        // The one in front shoots what's ahead, and the last one looks out for what comes from behind
        them.forEach((one, i) => { const down = falls[i], since = t - down, behind = i === 4, walked = Math.min(t, down), x = behind ? stop - 40 - w * .22 + (walked - down) * (w * .05 + 5) : w * (.86 + i * .15) - walked * (w * .055 + 4); 
          // Some need two shots. The first one only makes them stagger.
          const away = behind ? -1 : 1, y = ground + (i % 2) * 5, hurt = first[i] ? since + first[i] : -1, jerk = hurt > 0 && since < 0 ? Math.sin(hurt / first[i] * Math.PI) * 3 : 0, high = y - one.tall * (comesOff[i] === 'head' ? .92 : .68), mine = x + away * (jerk + Math.min(9, Math.max(0, since) * 40));
          pen.globalAlpha = 1 - during(t, 13.4, 14.6);
          stain(pen, mine + away * 15, y + 1, since - .25, 11);
          felled(pen, { ...one, x: mine, y, step: one.from + walked * 3.4, way: -away, lost: since > 0 ? comesOff[i] : '' }, Math.min(1, Math.max(0, since) / .34) ** 1.6);
          if (comesOff[i]) piece(pen, comesOff[i], x, high, since, away, y + 1);
          pen.globalAlpha = 1;
          if (hurt > 0) spray(pen, x, y - one.tall * .66, hurt, away, i * 9 + 4);
          spray(pen, x, high, since, away, i * 9);
        });
        us.forEach((one, i) => {
          const last = i === us.length - 1, shots = falls.flatMap((down, n) => ((n === 4 ? last : !i) ? [down - first[n], down] : [])), x = at - i * 19, y = ground + 1 + i * 3, busy = !moving && t < 8.7 && (!i || last), way = last && busy && t > 7.5 ? -1 : 1, shot = shots.findLast((from) => t >= from && t < from + .3), since = shot === undefined ? 9 : t - shot, kick = since < .2 ? (1 - since / .2) * 2 : 0;
          alive(pen, { ...one, x: x - kick * way, y, way, step: moving ? one.from + t * 6.4 : 1.57, aim: busy && (!i || way < 0) ? one.aim : 0, rim });
          if (since < .1) muzzle(pen, x + way * one.tall * (one.aim === 2 ? .56 : .44), y - one.tall * .79, since, 8);
        });
      } },
    { id: 'chase', name: 'a chase', time: 11, set: () => ({ them: many(11, (i) => ({ ...shuffler(), reach: 1, lean: some(.3, .5), back: 46 + i * 11 + some(0, 9) + (i === 10 ? 60 : 0) })), pack: Math.random() < .5 }),
      draw(pen, w, h, t, { them, pack }, { ground, rim }) {
        const x = -30 + t / 10.8 * (w + 320);
        for (const one of them) zed(pen, { ...one, x: x - one.back + Math.sin(t * 1.3 + one.from) * 5, y: ground + 1 + one.from % 1 * 6, step: one.from + t * 8, way: 1 });
        alive(pen, { x, y: ground + 4, tall: WALKS, step: t * 12.5, run: 1, pack, rim });
      } },
    { id: 'car', name: 'a car', time: 9.4, sky: [...DRY, 'snow', 'rain'], set: () => ({ them: many(5, shuffler) }),
      draw(pen, w, h, t, { them }, { ground, rim, dark }) {
        const speed = w * .42 + 130, comes = 4.6, front = 44, x = -120 + (t - comes) * speed, slow = w * .07 + 6; let bump = 0;
        them.forEach((one, i) => {
          const from = w + 14 + i * (w * .085 + 6), hit = (from + 120 - front + comes * speed) / (speed + slow), since = t - hit, meets = from - hit * slow, step = one.from + Math.min(t, hit) * 3.6;
          if (since > 0 && since < .3) bump = Math.sin(since / .3 * Math.PI) * .035;
          if (since < 0) return zed(pen, { ...one, x: from - t * slow, y: ground + 3, step, way: -1 });
          // Every other one goes over the roof. The rest are thrown down in front of it.
          const over = i % 2 === 0, land = over ? .66 : .3, p = Math.min(since, land), high = Math.max(0, p * (land - p) * (over ? 300 : 130)), lies = meets + p * speed * (over ? .3 : .5), lost = ['leg', 'arm', 'head', 'leg', 'arm'][i];
          pen.globalAlpha = 1 - during(t, 8.3, 9.1);
          stain(pen, lies + 12, ground + 5, since - land, 15); if (!over) { pen.fillStyle = 'rgba(122,24,17,' + .6 * Math.min(1, since * 3) + ')'; pen.fillRect(meets, ground + 6, Math.min(1, since * 3) * 46, 1.4); }  // and a track behind the wheels
          pen.save(); pen.translate(lies, ground + 3 - high); pen.rotate(p / land * (over ? 7.7 : 1.45)); zed(pen, { ...one, x: 0, y: 0, step, way: -1, lost }); pen.restore();
          piece(pen, lost, meets, ground - one.tall * .5, since, 1, ground + 5, 1.9 + i % 3 * .35);
          pen.globalAlpha = 1;
          spray(pen, meets, ground - one.tall * .55, since, 1, i * 11, 2.2);
        });
        if (x < w + 200) { for (let i = 0; i < 3; i++) puff(pen, x - 52 - i * 16, ground - 4 - i * 3, 9 + i * 4, '150,130,112,' + (.2 - i * .05)); car(pen, x, ground + 8 - bump * 40, .5, t, -bump + Math.sin(t * 23) * .006, dark ? 1 : .25); }
      } },
    { id: 'deer', name: 'a deer', time: 14, when: 'day', sky: DRY, set: () => ({ one: shuffler() }),
      draw(pen, w, h, t, { one }, { ground, rim }) {
        const stop = w * .58, comes = 4.6, runs = 10.4, down = ease(during(t, 5, 5.7)) * (1 - ease(during(t, 8.6, 9))), fast = Math.max(0, t - runs), x = t < comes ? -30 + (stop + 30) * t / comes : stop + fast * (w * .16 + 90);
        zed(pen, { ...one, x: -20 + Math.max(0, t - 5.6) * w * .062, y: ground + 4, step: one.from + t * 3.4, way: 1 });
        deer(pen, x, ground + 3 - (fast ? Math.abs(Math.sin(fast * 7)) * 8 : 0), t < comes ? t * 5.4 : fast * 14, down, rim);
      } },
    { id: 'umbrellas', name: 'umbrellas', time: 15, sky: WET, set: () => ({ one: shuffler() }),
      draw(pen, w, h, t, { one }, { ground, rim }) {  // the second one has learned something
        const x = -24 + t / 14.6 * (w + 130);
        zed(pen, { ...one, x: x - 72, y: ground + 5, step: t * 5, lean: .14, reach: .75, way: 1 }); umbrella(pen, x - 57, ground - 17, rim, .16);
        alive(pen, { x, y: ground + 3, tall: WALKS, step: t * 5.6, up: 1, rim }); umbrella(pen, x + 5.4, ground - 31, rim);
      } },
    { id: 'slips', name: 'slippery', time: 14, sky: ['snow'], set: () => ({ one: shuffler() }),
      draw(pen, w, h, t, { one }, { ground, rim }) {
        const speed = w * .1 + 6, slip = 4.4, up = 7.6, on = 9, at = -20 + slip * speed, slide = 1 - (1 - during(t, slip, slip + 1.7)) ** 3, far = w * .2 + 20, x = t < slip ? -20 + t * speed : at + slide * far + Math.max(0, t - on) * speed * 1.35;
        const p = ease(during(t, slip, slip + .28)) * (1 - ease(during(t, up, on))), hop = Math.sin(during(t, slip, slip + .3) * Math.PI) * 9;
        if (t > slip && t < slip + 1.6) for (let i = 0; i < 9; i++) { const s = (t * 2.2 + i / 9) % 1; pen.fillStyle = 'rgba(240,243,250,' + (1 - s) * (1 - slide) + ')'; pen.fillRect(x + 8 + s * 16, ground + 3 - Math.sin(s * 3) * 8 * odd(i), 2, 2); }
        felled(pen, { ...one, x, y: ground + 4 - hop, step: t < slip || t > on ? one.from + t * 4.4 : t < slip + 1 ? t * 20 : one.from, reach: 1, way: 1 }, p);
      } },
    { id: 'flashlight', name: 'a flashlight', time: 11.6, when: 'night', set: () => ({ them: many(4, shuffler) }),
      draw(pen, w, h, t, { them }, { ground, rim }) {
        const stop = w * .32, comes = 4, runs = 6.9, x = t < comes ? -30 + (stop + 30) * t / comes : t < runs ? stop : stop - (t - runs) * (w * .1 + 70), y = ground + 3, away = t > runs, on = !away && !(t > 6.45 && t < 6.6), long = w * .3 + 60, from = [x + 13, y - 24], turn = t < comes ? Math.sin(t * 1.3) * .05 : .02;
        const each = (draw) => them.forEach((one, i) => draw({ ...one, x: stop + w * .2 + 34 + i * 15 - (away ? (t - runs) * (w * .06 + 16) : 0), y: ground + 2 + i % 2 * 4, step: one.from + (away ? t * 7 : t * .7), reach: away ? 1 : .15, way: away || t > 6.2 ? -1 : 1 }));
        each((one) => zed(pen, one));
        if (on) {
          const cone = () => { pen.beginPath(); pen.moveTo(...from); pen.lineTo(from[0] + long, from[1] - 25 + turn * long); pen.lineTo(from[0] + long, from[1] + 32 + turn * long); pen.closePath(); }, beam = pen.createLinearGradient(from[0], 0, from[0] + long, 0);
          beam.addColorStop(0, 'rgba(255,240,206,.5)'); beam.addColorStop(1, 'rgba(255,240,206,0)');
          pen.save(); pen.fillStyle = beam; cone(); pen.fill(); cone(); pen.clip(); each((one) => { walker(pen, { ...one, x: one.x - 1.4, y: one.y - 1.4, color: '#f3dcae' }); walker(pen, { ...one, color: '#25201a' }); }); pen.restore();
        }
        alive(pen, { x, y, tall: WALKS, way: away ? -1 : 1, run: away ? 1 : 0, step: t < comes ? t * 6 : away ? t * 12.5 : 1.57, aim: away ? 0 : 1, rim });
      } },
    { id: 'dance', name: 'a dance', time: 26, rare: true, sky: DRY,
      set: (w) => ({ them: [[0, 9, 1.16], [-21, 4, 1.06], [21, 4, 1.06], [-42, 0, 1], [42, 0, 1], ...(w > 460 ? [[-63, -3, .95], [63, -3, .95]] : [])].map(([at, low, big], i) => ({ ...shuffler(), at, low, big, late: i * .05, hair: [2, 1, 3, 0][i % 4] })).reverse() }),
      draw(pen, w, h, t, { them }, { ground, rim }) {  // someone left the music on, and they all know the steps
        const x = w * .5, comes = Math.min(6.4, 4 + w / 300), pace = 1.94, beat = (t - comes) * pace, over = comes + STEPS.length / pace, leave = Math.max(0, t - over), on = ease(during(t, .1, .6)) * (1 - during(t, over + 2.6, over + 3.6)), wide = w * .5 + 30;
        // They take a step along with the claws
        const steps = STEPS.slice(0, Math.max(0, Math.floor(beat) + 1)), step = (name) => (name === 'clawsR' ? 1 : name === 'clawsL' ? -1 : 0), done = steps.slice(0, -1).reduce((sum, name) => sum + step(name), 0), moved = (done + step(steps.at(-1)) * settles(beat - steps.length + 1)) * 5;
        for (const one of them) {
          // They shuffle in, and the last steps turn into the first beat. In the end they shuffle off again.
          const side = one.at < 0 ? -1 : 1, goes = Math.max(0, leave - one.late * 2), away = (wide - Math.abs(one.at) * .35) * ((1 - during(t, 0, comes - one.late * 2)) ** 1.35 + (goes / 4) ** 1.6), walks = leave ? ease(goes / .9) : 1 - ease(during(t, comes - 1 - one.late * 2, comes - one.late * 2 + .15));
          dancer(pen, { x: x + one.at + moved + side * away, y: ground + one.low, tall: TOLL * one.big * 1.06, hair: one.hair, beat, coat: one.low === 9 ? '#6e1712' : '', rim, walks, step: one.from + away / (5 + w / 130), way: leave ? side : -side });
        }
        const box = Math.max(16, x - (w > 460 ? 104 : 84));
        pen.globalAlpha = on;
        for (const [off, color] of [[-1.2, rim], [0, '#1b1512']]) { pen.fillStyle = color; pen.fillRect(box - 11 + off, ground - 9 + off, 22, 13); pen.fillRect(box - 7 + off, ground - 13 + off, 14, 2); }
        for (const side of [-6, 6]) { pen.fillStyle = '#8d6a46'; pen.beginPath(); pen.arc(box + side, ground - 2, 3.4 + Math.abs(Math.sin(beat * Math.PI)) * .8, 0, 7); pen.fill(); }
        for (let i = 0; i < 4; i++) { const p = (t * .42 + i / 4) % 1; note(pen, box + Math.sin(i * 2.4 + t * 1.4) * 16 + (i - 1.5) * 9, ground - 16 - p * 42, Math.sin(p * Math.PI) * .9); }
        pen.globalAlpha = 1;
      } },
  ],
  minecraft: [
    { id: 'creeper', name: 'a creeper', time: 11.5,
      draw(pen, w, h, t, _, { ground, rim }) {
        const stop = w * .52, comes = 4.4, sees = 6.4, bang = 8, x = t < comes ? -24 + (stop + 24) * t / comes : t < sees ? stop : stop + (t - sees) * (w * .12 + 60), near = stop - 26, c = t < sees ? Math.min(near, -90 + t * (near + 90) / 6.2) : near, swell = during(t, sees, bang), jump = Math.sin(during(t, sees - .1, sees + .3) * Math.PI) * 9;
        if (t < bang) { mob(pen, 'creeper', c, ground, t < sees - .2 ? t * 5 : 0, 1, rim); if (swell && Math.sin(swell * swell * 19) > .3) { pen.save(); pen.globalAlpha = .55; blocky(pen, { kind: 'creeper', x: c, y: ground, tall: 27 * (1 + swell * .12), step: 0, way: 1, rim: '', color: '#fff' }); pen.restore(); } }
        steve(pen, x, ground - jump, t < comes ? t * 5.6 : t < sees ? 1.57 : t * 10, t > sees - .5 && t < sees ? -1 : 1, rim);
        smoke(pen, c, ground - 12, 34, t - bang, this.puffs ||= smoky(34), 1.5); if (t > bang && t < bang + .5) glow(pen, c, ground - 10, 60, '255,190,110,' + .5 * (1 - (t - bang) * 2));
      } },
    { id: 'monsters', name: 'a long night', time: 11, when: 'night',
      draw(pen, w, h, t, _, { ground, rim }) {
        const x = -24 + t / 10.6 * (w + 230);
        ['zombie', 'zombie', 'skeleton', 'zombie', 'spider'].forEach((kind, i) => mob(pen, kind, x - 44 - i * 25 - Math.sin(t * 1.7 + i * 2) * 5, ground, t * 8 + i, 1, rim));
        const s = (t % 1.9) / .7; if (s < 1) { pen.fillStyle = '#c9b79a'; pen.fillRect(x - 86 + s * 78, ground - 17 - Math.sin(s * 3.1) * 9, 8, 1.4); }  // the skeleton keeps missing
        steve(pen, x, ground - Math.max(0, Math.sin(t * 6)) * 4, t * 10.5, 1, rim);
      } },
    { id: 'pig', name: 'a pig', time: 12, sky: DRY,
      draw(pen, w, h, t, _, { ground, rim }) {
        const x = -30 + t / 11.6 * (w + 70), bob = Math.abs(Math.sin(t * 7)) * 1.4, y = ground - bob;
        beast(pen, 'pig', x, y, t * 7, 1, rim); beast(pen, 'rider', x - 2, y - 9.4, 0, 1, rim);
        pen.strokeStyle = '#a5743f'; pen.lineWidth = 1.3; pen.beginPath(); pen.moveTo(x + 6, y - 26); pen.lineTo(x + 25, y - 38); pen.stroke(); pen.strokeStyle = 'rgba(230,226,216,.6)'; pen.lineWidth = .8; pen.beginPath(); pen.moveTo(x + 25, y - 38); pen.lineTo(x + 25 + Math.sin(t * 5) * 2, y - 23); pen.stroke();
        square(pen, x + 25 + Math.sin(t * 5) * 2, y - 21, 3.6, '#ff8a2a'); square(pen, x + 25 + Math.sin(t * 5) * 2, y - 24, 2, '#6fbf4a');
      } },
    { id: 'dog', name: 'a dog', time: 13, sky: [...DRY, 'snow'],
      draw(pen, w, h, t, _, { ground, rim }) {  // it keeps running ahead, and comes back to see where you are
        const x = -24 + t / 12.6 * (w + 90), ahead = 10 + Math.sin(t * 1.15 - 1.2) * 42, way = Math.cos(t * 1.15 - 1.2) * 48 + w / 13 > 0 ? 1 : -1;
        beast(pen, 'dog', x + ahead, ground - Math.abs(Math.sin(t * 9)) * 2.4, t * 12, way, rim); steve(pen, x, ground, t * 5.6, 1, rim);
      } },
    { id: 'trader', name: 'a trader', time: 19, sky: DRY, when: 'day',
      draw(pen, w, h, t, _, { ground, rim }) {
        const x = -24 + t / 18.6 * (w + 150);
        pen.strokeStyle = 'rgba(190,150,100,.7)'; pen.lineWidth = 1; for (const i of [0, 1]) { pen.beginPath(); pen.moveTo(x - 4 - i * 36, ground - 13); pen.quadraticCurveTo(x - 14 - i * 36, ground - 11, x - 24 - i * 36, ground - 19); pen.stroke(); }
        for (const i of [1, 0]) beast(pen, 'llama', x - 36 - i * 38, ground, t * 4.4 + i * 1.3, 1, rim);
        beast(pen, 'trader', x, ground, t * 4.6, 1, rim);
      } },
    { id: 'flyer', name: 'elytra', time: 7.2, sky: DRY,
      draw(pen, w, h, t, _, { rim }) {  // down from the clouds, a loop with a rocket, and up and away
        const from = 2.5, to = 4.1, low = 68, mid = w * .4, drift = 26 + w * .04, smooth = (p) => p * p * (3 - 2 * p);
        const path = (at) => {
          if (at < from) return [-40 + (mid + 40) * (at / from), 16 + (low - 16) * smooth(Math.max(0, at / from))];
          if (at < to) { const p = (at - from) / (to - from), a = p * Math.PI * 2; return [mid + drift * p + Math.sin(a) * 23, low - 23 * (1 - Math.cos(a))]; }
          return [mid + drift + (w + 70 - mid - drift) * ((at - to) / 2.9), low - 50 * smooth(Math.min(1, (at - to) / 2.9))];
        };
        const [x, y] = path(t), [ax, ay] = path(t - .07), [bx, by] = path(t + .07), turn = Math.atan2(by - ay, bx - ax), climbs = -Math.sin(turn), burns = (at) => at > 2.1 && at < 5.2;
        for (let i = 0; i < 34; i++) { const back = i * .028 + t % .028, p = i / 34; if (!burns(t - back)) continue; const [px, py] = path(t - back - .16); square(pen, px + Math.sin(i * 5) * p * 5, py + Math.cos(i * 7) * p * 5 + p * p * 8, 4.4 * (1 - p), 'rgba(' + EMBER[Math.floor(p * 2.9)] + ',' + (1 - p) + ')'); }
        // Arms, legs and wings all give a little, each in its own time
        const spread = .5 + .42 * climbs + Math.sin(t * 3.1) * .08, kick = Math.sin(t * 8) * .09;
        for (const [off, color] of [[-1.2, rim], [0, DARK]]) {
          const bar = (px, py, long, thick, angle) => { pen.save(); pen.translate(px, py); pen.rotate(angle); pen.fillStyle = color; pen.fillRect(-long, -thick / 2, long, thick); pen.restore(); };
          const wing = (angle, long, fill) => { pen.save(); pen.translate(2, -2); pen.rotate(angle); pen.fillStyle = off ? rim : fill; for (const [a, b, c, d] of [[-6, -4, 7, 5], [-12, -6, 7, 7], [-18, -6.6, 7, 7], [-23, -6, 6, 5.4], [-27, -5, 5, 3.4]]) pen.fillRect(a * long, b, c * long, d); pen.restore(); };
          pen.save(); pen.translate(x + off, y + off); pen.rotate(turn); pen.scale(1.12, 1.12);
          wing(.95 * spread + .34, .92, '#565a80');
          bar(-7, .6, 11, 2.8, -.05 + climbs * .16 - kick); bar(-7, .2, 11, 2.8, .1 + climbs * .2 + kick);
          bar(3, 1.4, 10, 2.4, -.42 - climbs * .12 + kick * .6);
          bar(4, 0, 12, 4.6, 0);
          pen.save(); pen.translate(4.4, -.4); pen.rotate(-turn * (Math.abs(turn) < 1 ? .45 : 0) - .08); pen.fillStyle = color; pen.fillRect(0, -3.8, 6.6, 6.6); pen.restore();
          wing(.95 * spread + .02, 1, '#8186ad');
          pen.restore();
        }
      } },
    { id: 'golem', name: 'a snow golem', time: 20, sky: ['snow'],
      draw(pen, w, h, t, _, { ground, rim }) {
        const x = w * .46, by = x - 24, comes = 3, puts = [3.4, 4.2, 5], built = puts.reduce((sum, at) => sum + during(t, at, at + .16), 0), leave = 6.6, glide = Math.max(0, t - 6.4), far = Math.min(90, w * .17), ends = 17, wave = Math.min(glide, ends - 6.4) * 1.15;
        const gx = x + Math.sin(wave) * far * ease(glide / 2) + Math.max(0, t - ends) ** 2 * (w * .08 + 20), speed = Math.cos(wave) * (glide > 0 && t < ends ? 1 : 0) + (t > ends ? 1.2 : 0), way = speed < -.05 ? -1 : 1;
        if (glide) { pen.fillStyle = 'rgba(120,132,160,.35)'; pen.fillRect(x - far * ease(glide / 2) - 5, ground + 2, far * 2 * ease(glide / 2) + 10, 1.2); for (let i = 0; i < 6; i++) { const p = (t * 1.8 + i / 6) % 1; square(pen, gx - way * (6 + p * 12), ground - Math.sin(p * 3) * 6 * odd(i), 2.4 * (1 - p), 'rgba(240,243,250,' + Math.abs(speed) * (1 - p) + ')'); } }
        const hop = built === 3 ? Math.abs(Math.sin(during(t, 5.2, 6.4) * Math.PI * 2)) * 8 : 0;
        if (t < leave + 6) steve(pen, t < comes ? -24 + (by + 24) * t / comes : by - Math.max(0, t - leave) * (w * .08 + 12), ground - hop, t < comes || t > leave ? t * 5.6 : 1.57, t > leave ? -1 : 1, rim);
        snowman(pen, gx, ground + 2, built, speed * .12, way);
        for (const at of puts) specks(pen, x, ground, t - at, ['#eef1f8', '#cfd6e4'], 8, 24, 8);
        for (const at of [8.6, 10.9, 13.2, 15.4]) { const s = t - at; if (s > 0 && s < .9) { const side = at % 2 < 1 ? 1 : -1, from = x + Math.sin((at - 6.4) * 1.15) * far; square(pen, from + side * (8 + s * 110), ground - 18 - s * 40 + s * s * 74, 3.4, '#f4f6fb'); } }
      } },
    { id: 'home', name: 'home in the rain', time: 8.6, sky: WET, fixed: true,
      draw(pen, w, h, t, _, { ground, rim }) {
        const door = w * .12 + 21, reach = 6.6, x = w + 20 - (w + 20 - door) * Math.min(1, t / reach), inside = ease(during(t, reach, reach + .3));
        if (inside < 1) { pen.globalAlpha = 1 - inside; steve(pen, x, ground - Math.max(0, Math.sin(t * 5.4)) * 3, t * 10, -1, rim); pen.globalAlpha = 1; for (let i = 0; i < 4; i++) { const p = (t * 3 + i / 4) % 1; square(pen, x + 6 + p * 9, ground - Math.sin(p * 3) * 6, 2 * (1 - p), 'rgba(170,200,240,.8)'); } }
        if (inside) glow(pen, door, ground - 12, 46, '255,176,90,' + .55 * inside * (1 - during(t, 7.8, 8.6)));
      } },
    { id: 'enderman', name: 'an enderman', time: 9.4, sky: WET,
      draw(pen, w, h, t, _, { ground }) {  // it can't stand the rain, and it's raining everywhere
        const jumps = [1, 2.1, 3, 3.8, 4.8, 5.6, 6.5, 8], n = jumps.filter((at) => t > at).length, places = [.62, .3, .78, .44, .68, .22, .54], colors = ['#c77dff', '#8a3ee0', '#d9a8ff'];
        jumps.forEach((at, i) => { for (const place of [places[i - 1], places[i]]) if (place) specks(pen, w * place, ground, t - at, colors, 9, 34, 16); });
        if (n && places[n - 1]) beast(pen, 'tallone', w * places[n - 1] + Math.sin(t * 44) * .9, ground + 1, t * 6, n % 2 ? 1 : -1, '#6f4a94', { eye: '#e39bff', at: [1.4, -41.4] });
      } },
    { id: 'charged', name: 'a charged creeper', time: 11, sky: ['storm'], set: (w, h) => ({ bolt: steps(0, h - 14, 5) }),
      draw(pen, w, h, t, { bolt: line }, { ground, rim }) {
        const hit = 4.4, since = t - hit, stands = Math.min(t, hit) + Math.max(0, t - 6), x = -24 + stands / 9.2 * (w + 60), blue = since > 0, strong = flash(since);
        if (strong) { flare(pen, w, h, '176,196,255', strong); pen.save(); pen.translate(x - line.end, 0); zap(pen, line, strong * .9); pen.restore(); }
        mob(pen, 'creeper', x, ground, stands * 5, 1, blue ? '#7fc4ff' : rim);
        if (blue) { glow(pen, x, ground - 13, 30 + Math.sin(t * 9) * 2, '90,170,255,.4'); for (let i = 0; i < 9; i++) { const a = t * 3 + i * .7; square(pen, x + Math.cos(a * 1.3) * 11, ground - 13 + Math.sin(a * 2.1) * 14, 1.8, 'rgba(170,220,255,' + (.5 + .5 * Math.sin(a * 5)) + ')'); } }
      } },
    { id: 'jockey', name: 'a chicken jockey', time: 8, rare: true, when: 'night',
      draw(pen, w, h, t, _, { ground, rim }) {
        const x = -40 + t / 7.6 * (w + 120), hop = Math.abs(Math.sin(t * 8)) * 2.4;
        steve(pen, x + 58, ground, t * 11, 1, rim); beast(pen, 'chicken', x, ground - hop, t * 15, 1, rim, { u: 1.05 }); blocky(pen, { kind: 'zombie', x: x - 1, y: ground - hop - 7, tall: 16, step: 1.57, way: 1, rim });
      } },
  ],
};

// Which ones could happen now: by the weather, by the hour, and a few by the date
function possible(game) {
  const { night, low } = daylight(), early = hour !== null && hour < 12, now = { night: night > .6, day: night < .5, low: low > .6, dawn: low > .6 && early, dusk: low > .6 && !early }, today = season();
  return SCENES[game].filter((one) => (!one.sky || one.sky.includes(sky)) && (!one.when || now[one.when]) && (!one.days || one.days === today));
}
// The last few of each game, for every view and also the next time the page opens. Otherwise each visit could start with the same one.
let played = null;
function lately(game) {
  try { played ||= JSON.parse(localStorage.getItem('scenes')); } catch { }
  if (!played || typeof played !== 'object') played = {};
  return Array.isArray(played[game]) ? played[game] : (played[game] = []);
}
// Gives a view its scenes. "turn" is the one that plays now, "stroll" since when the one who's always there walks, and "seen" how well you see them.
function director(game, w, h) {
  let next = 0, turn = null, stroll = null, over = 0, poked = -99, waited = 0;
  const before = lately(game), pause = game === 'zomboid' ? 2.6 : 0;  // a zombie you tap goes down for a moment, someone in Minecraft jumps and walks on
  const begin = (one, now) => { turn = { one, from: now, kept: one.set ? one.set(w, h) : null, flip: !one.fixed && Math.random() < .5 }; before.push(one.id); before.splice(0, before.length - 6); try { localStorage.setItem('scenes', JSON.stringify(played)); } catch { } };
  const rests = (now) => waited + Math.min(pause, now - poked);
  return {
    start(id, now = performance.now() / 1000) { const one = SCENES[game].find((scene) => scene.id === id); if (one) begin(one, now); },
    poke(now) { if (turn || now - poked < 3) return; waited = rests(now); poked = now; },
    // What's there at this moment: { stroll, seen, poked, play }
    at(now) {
      next ||= now + some(...FIRST_SCENE);
      if (turn && now - turn.from > turn.one.time + .5) { turn = null; stroll = over = now; waited = 0; poked = -99; next = now + some(...NEXT_SCENE); }
      if (!turn && now > next && now - poked > 3) {
        // Not one of the last few again. What belongs to this weather, this hour or today comes up twice as often.
        const fits = possible(game), late = before.slice(-Math.min(6, Math.floor(fits.length / 2))), all = fits.filter((one) => !late.includes(one.id) && (!one.rare || Math.random() < .25)).flatMap((one) => Array(one.days || one.when || one.sky && !one.sky.includes('clear') ? 2 : 1).fill(one));
        if (all.length) begin(all[Math.floor(Math.random() * all.length)], now); else next = now + 20;
      }
      if (!turn) return { stroll: (stroll === null ? now : now - stroll) - rests(now), seen: stroll === null ? 1 : Math.min(1, now - over), poked: now - poked };
      const { one, from, kept, flip } = turn, t = now - from - .5;  // first the one who's always there makes way
      return { stroll: (stroll === null ? now : now - stroll) - rests(now), seen: Math.max(0, 1 - (now - from) * 2), away: one.trip, bare: one.bare && t > one.bare[0] && t < one.bare[1], play(pen, ground, rim) {
        if (t < 0) return;
        const { night, low } = daylight();
        pen.save(); if (flip) { pen.translate(w, 0); pen.scale(-1, 1); }
        one.draw(pen, w, h, t, kept, { ground, rim, dark: night > .3 || low > .6 || WET.includes(sky) });
        pen.restore();
      } };
    },
  };
}
