'use strict';
// The little theatre: a world cut out of paper, layer behind layer, with real light on it. Nothing in it is a picture, it's all drawn here.
//  - A place is a few layers of paper that hang behind each other. Each is cut once, and then only moves. What's further away moves slower and is hazier.
//  - Light is worked out for the whole stage: the hour gives a color to everything, and lamps, fires and windows add theirs. So whoever walks past a
//    lamp is lit by it, and the ground too.
//  - Whoever walks here has joints, and feet that stay where they're put down.
const Stage = (() => {
  const H = 112, TAU = Math.PI * 2;
  const clamp = (x, a = 0, b = 1) => Math.max(a, Math.min(b, x)), mix = (a, b, p) => a + (b - a) * p, blend = (a, b, p) => a.map((x, i) => mix(x, b[i], p));
  const ease = (x) => { const p = clamp(x); return p * p * (3 - 2 * p); }, span = (t, a, b) => clamp((t - a) / (b - a)), over = (t, a, b) => ease(span(t, a, b));
  const back = (x) => { const p = clamp(x) - 1; return 1 + 2.7 * p * p * p + 1.7 * p * p; };  // a little too far, and back
  const settle = (s, speed = 9, damp = 4) => (s <= 0 ? 0 : 1 - Math.exp(-damp * s) * Math.cos(speed * s));  // like a spring
  const odd = (i) => { const x = Math.sin(i * 127.1 + 11.7) * 43758.5453; return x - Math.floor(x); };
  const hex = (color) => (Array.isArray(color) ? color : color.length === 4 ? [...color.slice(1)].map((c) => parseInt(c + c, 16)) : [1, 3, 5].map((i) => parseInt(color.slice(i, i + 2), 16)));
  const css = (color, alpha = 1) => { const [r, g, b] = hex(color); return 'rgba(' + Math.round(r) + ',' + Math.round(g) + ',' + Math.round(b) + ',' + alpha + ')'; };
  const shade = (color, p) => css(blend(hex(color), p < 0 ? [10, 10, 24] : [255, 244, 224], Math.abs(p)));
  const sheet = (w, h) => Object.assign(document.createElement('canvas'), { width: Math.max(1, Math.ceil(w)), height: Math.max(1, Math.ceil(h)) });
  const poly = (pen, points, color) => { if (color) pen.fillStyle = color; pen.beginPath(); points.forEach(([x, y], i) => (i ? pen.lineTo(x, y) : pen.moveTo(x, y))); pen.closePath(); pen.fill(); };
  // Our own square letters, for names and signs on Minecraft's side: each letter, how wide it is, and then a character for every row of it
  const LETTERS = new Map(`A5ehvhhhh B5fhfhhhf C5eh111he D5fhhhhhf E5v1f111v F5v1f1111 G5u1phhhe H5hhvhhhh I37222227 J5ggggghe K5h979hhh L5111111v M5hrlhhhh N5hjlphhh O5ehhhhhe P5fhf1111 Q5ehhhh9m R5fhfhhhh S5u1egghe T5v444444 U5hhhhhhe V5hhhhaa4 W5hhhhlrh X5ha4ahhh Y5ha44444 Z5vg8421v a500eguhu b511djhhf c500eh1he d5ggmphhu e500ehv1u f4c2f2222 g500uhhugf h511djhhh i11011111 j5g0ggghhe k41195359 l21111112 m500bllhh n500fhhhh o500ehhhe p500djhf11 q500mphugg r500dj111 s500u1egf t32272224 u500hhhhu v500hhha4 w500hhllu x500ha4ah y500hhhugf z500v842v 05ehpljhe 15464444v 25ehgc2hv 35ehgcghe 45okihvgg 55v1fgghe 65c21fhhe 75vhg8444 85ehhehhe 95ehhug86 '111 .10000001 ,100000011 !11111101 -5000v +5044v44 (34211124 )31244421 :10010001 &54a4md9m /5g884221 ?5ehg8404 %5h9842ih`.split(' ').map((one) => [one[0], { wide: +one[1], rows: [...one.slice(2)].map((row) => parseInt(row, 32)) }]));
  const letter = (one) => LETTERS.get(one) || LETTERS.get(one.normalize('NFD')[0]) || LETTERS.get('?'), lettersWide = (text) => [...text].reduce((sum, one) => sum + (one === ' ' ? 4 : letter(one).wide + 1), -1);
  // text around x, with its top at y. u: how big one square is
  function pixels(pen, text, x, y, u, color) { pen.fillStyle = color; let at = x - lettersWide(text) * u / 2; for (const one of text) { if (one === ' ') { at += 4 * u; continue; } const { wide, rows } = letter(one); rows.forEach((row, k) => { for (let i = 0; i < wide; i++) if (row >> i & 1) { let n = 1; while (row >> (i + n) & 1) n++; pen.fillRect(at + i * u, y + k * u, n * u + .02, u + .02); i += n; } }); at += (wide + 1) * u; } }
  const box = (pen, x, y, w, h, color) => { pen.fillStyle = color; pen.fillRect(x, y, w, h); };
  const oval = (pen, x, y, a, b = a, turn = 0) => { pen.beginPath(); pen.ellipse(x, y, a, b, turn, 0, TAU); pen.fill(); };
  const line = (pen, wide, color, ...points) => { pen.strokeStyle = color; pen.lineWidth = wide; pen.lineCap = pen.lineJoin = 'round'; pen.beginPath(); points.forEach(([x, y], i) => (i ? pen.lineTo(x, y) : pen.moveTo(x, y))); pen.stroke(); };

  // ---------- the hour ----------
  // For an hour: the sky from top to bottom, the color of the light, the haze far away, and how much the lamps matter
  const HOURS = [
    [0, ['#060a1d', '#0d1838', '#1d3158', '#35507a'], [62, 78, 132], '#27406b', 1],
    [4.6, ['#0a1030', '#1d2350', '#4a3b6b', '#8a5a78'], [84, 86, 140], '#4d4270', 1],
    [6, ['#27386e', '#7a5788', '#e58a72', '#ffd08a'], [214, 158, 142], '#d98f7c', .5],
    [8, ['#3f7db3', '#86b4cd', '#d8dccb', '#fbe6b8'], [246, 226, 196], '#bcd0cd', .05],
    [13, ['#3a80ba', '#7fb6d3', '#c4dcd8', '#eee8cd'], [255, 248, 232], '#b4d2d6', 0],
    [16.6, ['#41719f', '#93aebb', '#efcf9b', '#ffcf86'], [255, 222, 176], '#dcc29c', .05],
    [18.3, ['#2b2d5e', '#84466b', '#ee7743', '#ffc067'], [240, 158, 112], '#cf7050', .5],
    [19.6, ['#12163c', '#3b2a5c', '#994760', '#f08a4e'], [138, 98, 132], '#74406a', .9],
    [21, ['#080d25', '#141d42', '#2e335f', '#5a4a72'], [74, 82, 134], '#333a66', 1],
    [24, ['#060a1d', '#0d1838', '#1d3158', '#35507a'], [62, 78, 132], '#27406b', 1]];
  function hourly(hour) {
    const i = Math.max(1, HOURS.findIndex(([at]) => at >= hour)), [a, b] = [HOURS[i - 1], HOURS[i]], p = ease((hour - a[0]) / (b[0] - a[0]));
    const one = { sky: a[1].map((color, k) => blend(hex(color), hex(b[1][k]), p)), light: blend(a[2], b[2], p), haze: blend(hex(a[3]), hex(b[3]), p), lamps: mix(a[4], b[4], p) };
    const s = (hour - 5.6) / 13.4, m = ((hour - 18.6 + 24) % 24) / 11.6;
    return { ...one, hour, sun: s > -.05 && s < 1.05 ? { along: s, high: Math.sin(clamp(s) * Math.PI) } : null, moon: m < 1 ? { along: m, high: Math.sin(m * Math.PI) } : null };
  }
  const wetter = (air, wet) => { if (!wet) return air; const gray = (c, p) => { const g = c[0] * .3 + c[1] * .5 + c[2] * .2; return blend(c, [g * .56, g * .64, g * .78], p); }; return { ...air, sky: air.sky.map((c) => gray(c, wet * .8)), haze: gray(air.haze, wet * .7), light: gray(air.light, wet * .55), lamps: mix(air.lamps, 1, wet * .7) }; };

  // ---------- paper ----------
  // Cuts something out: a thin bright edge where the light catches it, and its shadow on what hangs behind
  function cut(pen, w, h, sharp, work, { edge = .5, drop = 5, tone = '#fff1d6' } = {}) {
    const one = sheet(w * sharp, h * sharp), ink = one.getContext('2d'); ink.scale(sharp, sharp); work(ink);
    const lit = sheet(one.width, one.height), glare = lit.getContext('2d'); glare.drawImage(one, 0, 0); glare.globalCompositeOperation = 'source-in'; glare.fillStyle = css(tone, edge); glare.fillRect(0, 0, lit.width, lit.height);
    pen.save(); pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.shadowColor = 'rgba(4,4,16,.62)'; pen.shadowBlur = drop * sharp; pen.shadowOffsetX = drop * .3 * sharp; pen.shadowOffsetY = drop * .2 * sharp; pen.drawImage(one, 0, 0);
    pen.shadowColor = 'transparent'; pen.drawImage(lit, -.7 * sharp, -.8 * sharp); pen.drawImage(one, 0, 0); pen.restore();
  }
  let fibers = null;  // the grain of the paper
  function grain() {
    if (fibers) return fibers;
    fibers = sheet(220, 160); const pen = fibers.getContext('2d');
    for (let i = 0; i < 2600; i++) { pen.fillStyle = i % 2 ? 'rgba(255,255,255,.05)' : 'rgba(0,0,0,.075)'; pen.fillRect(odd(i) * 220, odd(i + 5000) * 160, 1, 1); }
    for (let i = 0; i < 90; i++) { pen.strokeStyle = i % 2 ? 'rgba(255,255,255,.045)' : 'rgba(0,0,0,.05)'; pen.lineWidth = .7; const x = odd(i + 90) * 220, y = odd(i + 300) * 160, a = odd(i + 700) * TAU; pen.beginPath(); pen.moveTo(x, y); pen.quadraticCurveTo(x + Math.cos(a) * 5, y + Math.sin(a) * 5, x + Math.cos(a + .6) * 10, y + Math.sin(a + .6) * 10); pen.stroke(); }
    return fibers;
  }

  // ---------- sky ----------
  const heavens = (square) => (pen, w, air, t, camera) => {
    const dot = (x, y, r) => (square ? pen.fillRect(x - r, y - r, r * 2, r * 2) : oval(pen, x, y, r));
      if (air.lamps > .5) for (let i = 0; i < 46; i++) { const x = (odd(i) * 1.1 * w - camera * .012) % w, a = (air.lamps - .5) * 1.6 * (.45 + .4 * Math.sin(t * (.5 + odd(i + 9)) + i)); if (a > 0) { pen.fillStyle = 'rgba(255,244,222,' + a + ')'; dot((x + w) % w, odd(i + 60) * 52, .35 + odd(i + 30) * .5); } }
      for (const [one, color, r] of [[air.sun, air.hour > 16.5 || air.hour < 7.5 ? '#ffd9a0' : '#fff3d2', 8], [air.moon, '#f2ead6', 6.4]]) if (one) { const x = w * (.06 + one.along * .88), y = 88 - one.high * 70; const all = pen.createRadialGradient(x, y, r * .8, x, y, r * 6); all.addColorStop(0, css(color, .34)); all.addColorStop(.3, css(color, .12)); all.addColorStop(1, css(color, 0)); pen.fillStyle = all; pen.fillRect(x - r * 6, y - r * 6, r * 12, r * 12); pen.fillStyle = color; dot(x, y, r); if (one === air.moon) { pen.fillStyle = 'rgba(150,140,140,.3)'; dot(x - 2, y - 1.4, 1.6); dot(x + 1.8, y + 2, 1.1); dot(x + 1.6, y - 2.6, .8); } }
      for (let i = 0; i < 5; i++) { const long = w + 240, x = ((i * 0.23 * long + t * (1 + i * .35) - camera * (.02 + i * .008)) % long + long) % long - 120, y = 14 + odd(i + 4) * 34, s = .7 + odd(i + 8) * .8; pen.fillStyle = css(blend(air.sky[2], [255, 250, 240], .2), .3); if (square) { pen.fillRect(x - 34 * s, y - 2, 68 * s, 5 * s); pen.fillRect(x - 20 * s, y - 2 - 4 * s, 34 * s, 4 * s); continue; } pen.beginPath(); pen.ellipse(x, y, 34 * s, 3.4 * s, 0, 0, TAU); pen.ellipse(x - 10 * s, y - 3 * s, 15 * s, 4 * s, 0, 0, TAU); pen.ellipse(x + 11 * s, y - 2.2 * s, 12 * s, 3.2 * s, 0, 0, TAU); pen.fill(); }
    };

  // ---------- the stage ----------
  // Paints one picture: the sky, the layers behind each other, the place itself with the light on it, and then whoever plays there.
  // Without a sky it's for over the whole page: then only the place and the players are drawn, on whatever is behind.
  function theatre(w, sharp, h = H) {
    const under = sheet(w * sharp, h * sharp), world = sheet(w * sharp, h * sharp), lit = sheet(w * sharp, h * sharp), small = 5, map = sheet(w / small + 1, h / small + 2), layers = new Map(); let redone = false;  // the light on the layers follows one at a time, so no picture takes long
    const place = (pen) => pen.setTransform(sharp, 0, 0, sharp, 0, 0), plain = (pen) => pen.setTransform(1, 0, 0, 1, 0, 0);
    // The hour and the haze on a layer, only again when they changed
    function dressed(layer, air) {
      let one = layers.get(layer);
      if (!one) { const base = sheet(layer.long * sharp, h * sharp), pen = base.getContext('2d'); pen.scale(sharp, sharp); layer.draw(pen, layer.long, (work, more) => cut(pen, layer.long, h, sharp, work, { edge: .3, drop: 4, ...more })); layers.set(layer, one = { base, shown: sheet(base.width, base.height), was: '' }); if (layers.size > 14) layers.delete(layers.keys().next().value); } else { layers.delete(layer); layers.set(layer, one); }  // the one that wasn't used for the longest time goes
      const key = [...air.light, ...air.haze].map((x) => Math.round(x / 2)).join();
      if (one.was !== key && (!one.was || !redone)) { redone = Boolean(one.was); one.was = key; const { base, shown } = one, ink = shown.getContext('2d'), all = [0, 0, shown.width, shown.height]; ink.globalCompositeOperation = 'copy'; ink.drawImage(base, 0, 0); ink.globalCompositeOperation = 'multiply'; ink.fillStyle = css(air.light); ink.fillRect(...all); ink.globalCompositeOperation = 'destination-in'; ink.drawImage(base, 0, 0); ink.globalCompositeOperation = 'source-atop'; const mist = ink.createLinearGradient(0, 0, 0, shown.height); mist.addColorStop(0, css(air.haze, (layer.haze || 0) * .8)); mist.addColorStop(.86, css(blend(air.haze, air.sky[3], .4), Math.min(1, (layer.haze || 0) * 1.25))); ink.fillStyle = mist; ink.fillRect(...all); }
      return one.shown;
    }
    // Draws a layer before it's needed. Says if there was something to do
    let lately = null; const ready = (layer) => { if (!lately || layers.has(layer)) return false; dressed(layer, lately); return true; };
    const roll = (pen, one, long, at, y = 0) => { const wide = long * sharp; let x = -(((at * sharp) % wide) + wide) % wide; for (; x < w * sharp; x += wide) pen.drawImage(one, Math.round(x * 2) / 2, y * sharp); };
    return { w, h, sharp, ready,
      // air: from hourly(). far: the layers. near(pen): the place. lights: also what it adds to. glows(pen): what shines by itself. actors(pen, lights): who plays.
      paint(pen, { air, sky, far = [], drift = 0, clock = 0, lift = 0, lights = [], flare = 0, near, behind, glows, actors, after, front, wind = 1, ground = 96, dims = 1 }) {
        redone = false; lately = air; pen.save(); place(pen); pen.globalAlpha = 1; pen.globalCompositeOperation = 'source-over';
        if (sky) {
          const all = pen.createLinearGradient(0, 0, 0, ground); [0, .42, .8, 1].forEach((at, i) => all.addColorStop(at, css(blend(air.sky[i], [206, 220, 255], flare * .55)))); pen.fillStyle = all; pen.fillRect(0, 0, w, h);
          sky(pen, w, air, clock, drift);
        }
        for (const [layer, strong = 1] of far) if (strong > .01) {
          const shown = dressed(layer, air); pen.globalAlpha = strong; plain(pen); roll(pen, shown, layer.long, drift * layer.k + (layer.own || 0) * clock, lift * layer.k); place(pen);
          if (air.lamps > .3) for (const [x, y, size, color] of layer.windows || []) for (let a = ((x - drift * layer.k) % layer.long + layer.long) % layer.long - layer.long; a < w; a += layer.long) if (a > -9) box(pen, a, y + lift * layer.k, size, size, css(color || '#ffc56e', air.lamps * .8));
          pen.globalAlpha = 1;
        }
        if (behind) behind(pen);
        const flat = under.getContext('2d'), ink = world.getContext('2d'), glowing = map.getContext('2d'), mine = lit.getContext('2d');
        for (const one of [flat, ink]) { plain(one); one.globalAlpha = 1; one.globalCompositeOperation = 'source-over'; one.clearRect(0, 0, under.width, under.height); place(one); }
        if (near) near(flat, lights);
        if (actors) actors(ink, lights);
        plain(glowing); glowing.globalCompositeOperation = 'source-over'; const base = glowing.createLinearGradient(0, 0, 0, map.height), day = blend(air.light, [225, 232, 255], flare); base.addColorStop(0, css(day.map((c) => c * .86))); base.addColorStop(.8, css(day)); base.addColorStop(1, css(day.map((c) => c * .72))); glowing.fillStyle = base; glowing.fillRect(0, 0, map.width, map.height);
        glowing.globalCompositeOperation = 'lighter'; glowing.scale(1 / small, 1 / small);
        const shining = lights.filter((one) => one.strong > .005 && one.size !== 0 && one.x > -(one.size || one.long) && one.x < w + (one.size || one.long));
        for (const one of shining) (one.beam ? beam : pool)(glowing, one, 1);
        const light = (draw, dark) => { mine.globalCompositeOperation = 'copy'; if (dark) { mine.fillStyle = '#07050f'; mine.fillRect(0, 0, lit.width, lit.height); mine.globalCompositeOperation = 'source-over'; } draw(); mine.globalCompositeOperation = 'multiply'; mine.drawImage(map, 0, 0, map.width * small * sharp, map.height * small * sharp); mine.globalCompositeOperation = 'destination-in'; draw(); plain(pen); pen.drawImage(lit, 0, 0); place(pen); };
        if (near) light(() => mine.drawImage(under, 0, 0));
        if (glows) { pen.globalCompositeOperation = 'lighter'; glows(pen); pen.globalCompositeOperation = 'source-over'; }
        if (actors) { plain(glowing); glowing.fillStyle = css([38, 37, 46], air.lamps * (air.stage ?? 1)); glowing.fillRect(0, 0, map.width, map.height); light(() => mine.drawImage(world, 0, 0), true); }  // a bit more light on whoever plays, like on a real stage. On black, so that half see-through shadows stay dark
        pen.globalCompositeOperation = 'lighter'; for (const one of shining) (one.beam ? beam : pool)(pen, one, one.beam ? .3 : one.haze ?? .2); for (const one of shining) if (one.core && one.strong > .1) { pen.fillStyle = css(one.core, Math.min(1, one.strong)); oval(pen, one.x, one.y, one.dot || 1.6); } pen.globalCompositeOperation = 'source-over';
        if (after) after(pen);
        for (const [layer, strong] of front || []) if (strong > .01) { const shown = dressed(layer, { ...air, haze: [16, 14, 24], light: [120, 120, 130] }); plain(pen); pen.globalAlpha = .94 * strong; roll(pen, shown, layer.long, drift * layer.k + Math.sin(clock * .7) * 1.4 * wind); pen.globalAlpha = 1; place(pen); }
        if (sky || near && dims) { pen.fillStyle = pen.createPattern(grain(), 'repeat'); pen.fillRect(0, 0, w, h); }
        if (sky && dims) { const dim = pen.createLinearGradient(0, 0, w, 0); dim.addColorStop(0, 'rgba(5,4,14,.42)'); dim.addColorStop(.12, 'rgba(5,4,14,0)'); dim.addColorStop(.88, 'rgba(5,4,14,0)'); dim.addColorStop(1, 'rgba(5,4,14,.42)'); pen.fillStyle = dim; pen.fillRect(0, 0, w, h); }
        pen.restore();
      } };
  }
  const lampFlicker = (t, seed) => { const s = Math.sin(t * 2.3 + seed) + Math.sin(t * 5.1 + seed * 2); return s > 1.5 ? .35 : .92 + Math.sin(t * 13 + seed) * .05; };
  const flicker = (t, seed = 0) => .9 + Math.sin(t * 9.1 + seed) * .05 + Math.sin(t * 15.7 + seed * 3) * .035 + Math.sin(t * 4.3 + seed) * .03;
  function pool(pen, { x, y, size, color, strong, flat = 1 }, p) { pen.save(); pen.translate(x, y); pen.scale(1, flat); const all = pen.createRadialGradient(0, 0, 0, 0, 0, size); all.addColorStop(0, css(color, Math.min(1, strong * p))); all.addColorStop(.35, css(color, Math.min(1, strong * p) * .5)); all.addColorStop(.7, css(color, strong * p * .13)); all.addColorStop(1, css(color, 0)); pen.fillStyle = all; pen.fillRect(-size, -size, size * 2, size * 2); pen.restore(); }
  function beam(pen, { x, y, turn, long, wide, color, strong }, p) { pen.save(); pen.translate(x, y); pen.rotate(turn); for (const [k, s] of [[1, .4], [.62, .35], [.3, .25]]) { const all = pen.createLinearGradient(0, 0, long, 0); all.addColorStop(0, css(color, Math.min(1, strong * p * s * 1.4))); all.addColorStop(.6, css(color, strong * p * s * .7)); all.addColorStop(1, css(color, 0)); pen.fillStyle = all; pen.beginPath(); pen.moveTo(0, -1.5); pen.lineTo(long, -wide * k); pen.lineTo(long, wide * k); pen.lineTo(0, 1.5); pen.fill(); } pen.restore(); }

  // ---------- figures ----------
  // A limb: a row of points, each with how thick it is there
  function limb(pen, points) { points.forEach(([ax, ay, ar], i) => { pen.beginPath(); pen.arc(ax, ay, ar, 0, TAU); pen.fill(); if (!i) return; const [bx, by, br] = points[i - 1], far = Math.hypot(ax - bx, ay - by) || 1, nx = (by - ay) / far, ny = (ax - bx) / far; pen.beginPath(); pen.moveTo(bx + nx * br, by + ny * br); pen.lineTo(ax + nx * ar, ay + ny * ar); pen.lineTo(ax - nx * ar, ay - ny * ar); pen.lineTo(bx - nx * br, by - ny * br); pen.fill(); }); }
  // The joint between two points, for bones of these lengths, bending to that side
  function joint([ax, ay], [bx, by], one, two, side) { let far = Math.hypot(bx - ax, by - ay) || .01; const most = one + two - .2; if (far > most) { bx = ax + (bx - ax) * most / far; by = ay + (by - ay) * most / far; far = most; } const a = (one * one - two * two + far * far) / (2 * far), h = Math.sqrt(Math.max(0, one * one - a * a)), ux = (bx - ax) / far, uy = (by - ay) / far; return [[ax + ux * a - uy * h * side, ay + uy * a + ux * h * side], [bx, by]]; }
  // Where a foot is while someone walks, so a foot on the ground stays exactly where it is until it's picked up.
  function foot(far, stride, stands, lift) { const p = ((far / stride) % 1 + 1) % 1; if (p < stands) return [stride * stands * (.5 - p / stands), 0, 0]; const q = (p - stands) / (1 - stands), s = ease(q); return [stride * stands * (s - .5), -Math.sin(q * Math.PI) * lift, Math.sin(q * TAU) * .5 + (q < .5 ? .4 : -.3) * Math.sin(q * Math.PI)]; }
  const LOOKS = { hero: { skin: '#e0a27a', hair: '#4a2c20', coat: '#5b6a4c', pants: '#3d4660', shoes: '#3a2a22', scarf: '#ff8a2a', hat: '#ff8a2a', pack: '#8a5a34' }, dead: { skin: '#8fa07c', hair: '#3c3a34', coat: '#6d5f66', pants: '#4b4a52', shoes: '#2c2726', torn: 1 }, dead2: { skin: '#97a386', hair: '#6a4a34', coat: '#7a4a42', pants: '#3f4a58', shoes: '#2c2726', torn: 1 }, dead3: { skin: '#84977e', hair: '#2b2b33', coat: '#5a6f7c', pants: '#55483e', shoes: '#2c2726', torn: 1 } };
  // Someone. x, y: between their feet. far: how far they've walked, moves: 0 (stands) to 1. reach: [x, y] for a hand, from the shoulder. mood: the rest of the pose.
  function person(pen, { x, y, tall = 42, step = 0, moves = 0, way = 1, look = LOOKS.hero, run = 0, lean = 0, crouch = 0, sits = 0, near = null, away = null, head = 0, t = 0, turn = 0, holds = null, dead = 0, light = null, ground = 1, down = 0, blink = 1 }) {
    const u = tall / 100, stride = mix(dead ? 50 : 66, 118, run) , stands = mix(dead ? .68 : .6, .36, run), d = step * stride, lift = mix(dead ? 5 : 11, 24, run) * moves, breath = Math.sin(t * 1.9) * (1 - moves) * .8;
    const p = ((d / stride) % .5 + .5) % .5 * 2, bob = (Math.cos((p - .12) * TAU) * mix(1.7, 4.2, run)) * moves, hipY = -47 + bob * .9 + crouch * 20 - 1.9 * (1 - moves), hipX = (dead ? -1 : 0) + lean * 6;
    const feet = [0, .5].map((late, i) => { const [a, b, c] = foot(d + late * stride, stride, dead && i ? .8 : stands, dead && i ? lift * .35 : lift); const still = i ? -4.5 : 4.5; return [mix(still, a + run * 6, moves) + sits * (22 - i * 3), b, c * moves]; });
    const slope = .06 + lean * .42 + run * .24 + (dead ? .2 : 0) + crouch * .34 * (1 - sits), chestLong = 33, neck = [hipX + Math.sin(slope) * chestLong, hipY - Math.cos(slope) * chestLong - breath * .5], sway = Math.sin(d / stride * TAU);
    const shoulder = [neck[0] - 1, neck[1] + 5], swing = (side) => { const a = sway * side * mix(.42, .95, run) * moves, bend = mix(.22, 1.35, run) + Math.max(0, a) * .5; const e = [shoulder[0] + Math.sin(a + slope * .3) * 15, shoulder[1] + Math.cos(a) * 15]; return [e, [e[0] + Math.sin(a + bend) * 14.5, e[1] + Math.cos(a + bend) * 14.5]]; };
    const arm = (goal, side) => { let rest = swing(side); if (dead) { const wave = Math.sin(t * 1.7 + side) * 2.4 + sway * side * 2; rest = joint(shoulder, [shoulder[0] + 25, shoulder[1] + 1 + side * 4 + wave], 15, 14.5, 1); } const p = goal ? goal[2] ?? 1 : 0; if (p < .005) return rest; const there = [mix(rest[1][0], shoulder[0] + goal[0], p), mix(rest[1][1], shoulder[1] + goal[1], p)], to = joint(shoulder, there, 15, 14.5, 1); return [blend(rest[0], to[0], Math.min(1, p * 1.6)), to[1]]; };
    const armNear = arm(near, 1), armAway = arm(away, -1), skull = [neck[0] + 3 + Math.sin(slope) * 5 + (dead ? 2 : 0), neck[1] - 9.5 + (dead ? 1.5 + sway * moves : 0)], nod = head + slope * .35 + (dead ? .22 + Math.sin(t * .9) * .05 : 0);
    const legs = feet.map(([a, b, c]) => { const [knee, ankle] = joint([hipX, hipY], [a, b - 4.5], 23, 22.5, -1); return { knee, ankle, c }; });
    const shape = (tone) => {
      const c = (color, p = 0) => tone || (p ? shade(color, p) : css(color)), leg = ({ knee, ankle, c: tilt }, dim) => { pen.fillStyle = c(look.pants, dim); limb(pen, [[hipX, hipY, 6.2], [...knee, 4.8], [...ankle, 3.6]]); pen.save(); pen.translate(...ankle); pen.rotate(tilt); pen.fillStyle = c(look.shoes, dim); pen.beginPath(); pen.moveTo(-4, -2); pen.lineTo(3, -2.4); pen.quadraticCurveTo(10, 0, 10, 4.6); pen.lineTo(-4.4, 4.6); pen.closePath(); pen.fill(); pen.restore(); };
      const hold = ([elbow, wrist], dim) => { pen.fillStyle = c(look.coat, dim); limb(pen, [[...shoulder, 5], [...elbow, 4.2], [mix(elbow[0], wrist[0], .72), mix(elbow[1], wrist[1], .72), 3.5]]); pen.fillStyle = c(look.skin, dim); oval(pen, wrist[0], wrist[1], 3.5); if (dead) { const a = Math.atan2(wrist[1] - elbow[1], wrist[0] - elbow[0]); for (const f of [-.5, 0, .5]) limb(pen, [[wrist[0], wrist[1], 1.7], [wrist[0] + Math.cos(a + f + .3) * 6.4, wrist[1] + Math.sin(a + f + .3) * 6.4, 1]]); } };
      if (look.lost !== 'both') hold(armAway, -.34); leg(legs[1], -.3);
      if (look.pack) { pen.fillStyle = c(look.pack, -.05); pen.save(); pen.translate(mix(hipX, neck[0], .6) - 9, mix(hipY, neck[1], .56)); pen.rotate(slope); pen.beginPath(); pen.roundRect(-7.5, -13 - bob * .5, 14, 25, 5); pen.fill(); if (!tone) { pen.fillStyle = shade(look.pack, -.25); pen.fillRect(-7.5, 1 - bob * .5, 10, 1.6); pen.fillStyle = shade('#c7b089', 0); pen.beginPath(); pen.roundRect(-8, -18.5 - bob * .5, 15, 6, 3); pen.fill(); } pen.restore(); }
      if (look.lost !== 'leg') leg(legs[0], 0);
      pen.fillStyle = c(look.coat); pen.beginPath(); const cs = Math.cos(slope), sn = Math.sin(slope), at = (a, b) => [hipX + a * cs + b * sn, hipY + a * sn - b * cs]; const outline = look.torn ? [[-8, -5], [-4, -2], [-1, -7], [3, -2], [7, -5], [7.4, 8], [9, 24], [5, 33], [-5, 33], [-9, 25], [-7.4, 8]] : [[-8.6, -7], [8.4, -7], [7.8, 8], [9.4, 23], [6, 32.5], [-4.6, 33], [-9, 26], [-7.6, 8]]; outline.forEach(([a, b], i) => { const [e, f] = at(a, b); if (i) pen.lineTo(e, f); else pen.moveTo(e, f); }); pen.closePath(); pen.fill();
      if (!tone) { pen.save(); pen.clip(); pen.fillStyle = shade(look.coat, -.3); poly(pen, [at(-12, -8), at(-3, -8), at(-4, 34), at(-12, 34)]); if (!look.torn) { line(pen, 1, shade(look.coat, -.4), at(4.6, -6), at(5.4, 30)); box(pen, ...at(-1, 6), 5, 4, shade(look.coat, .1)); } else { pen.fillStyle = 'rgba(110,26,20,.75)'; oval(pen, ...at(3, 18), 3.4, 5); oval(pen, ...at(5, 8), 1.6, 2.4); } pen.restore(); }
      if (look.lost === 'head') { pen.fillStyle = c('#8e2018'); oval(pen, neck[0], neck[1], 3.4, 2); } else { pen.save(); pen.translate(...skull); pen.rotate(nod); pen.fillStyle = c(look.skin, dead ? 0 : -.12); limb(pen, [[-2, 9, 3], [0, 3, 3]]); pen.fillStyle = c(look.skin); oval(pen, .4, 0, 7.4, 8.4); oval(pen, 7.6, 1.6, 1.8, 1.5);
      if (look.long) { pen.fillStyle = c(look.hair, -.12); pen.beginPath(); pen.moveTo(-7.6, -4); pen.quadraticCurveTo(-13, 8, -9.4, 17 + Math.sin(d * .1) * moves); pen.lineTo(-3, 14); pen.lineTo(-1, 2); pen.fill(); }
      if (!look.bald) { pen.fillStyle = c(look.hair); pen.beginPath(); pen.moveTo(-8, 5); pen.quadraticCurveTo(-10.4, -10, 1, -10.4); pen.quadraticCurveTo(9, -9.6, 7.4, -3); pen.quadraticCurveTo(2, -5, -1, -3); pen.quadraticCurveTo(-3, 1, -4, 6); pen.closePath(); pen.fill(); }
      if (look.beard) { pen.fillStyle = c(look.hair, .06); pen.beginPath(); pen.moveTo(-1, 3); pen.quadraticCurveTo(0, 12, 6.4, 9); pen.quadraticCurveTo(8, 6, 7.4, 3.6); pen.closePath(); pen.fill(); }
      if (look.hat) { const kind = look.cap || 'beanie'; pen.fillStyle = c(look.hat);
        if (kind === 'beanie') { pen.beginPath(); pen.moveTo(-8.6, -1.4); pen.quadraticCurveTo(-9, -11.4, .4, -11); pen.quadraticCurveTo(8.8, -10.6, 8, -2.4); pen.closePath(); pen.fill(); if (!tone) pen.fillStyle = shade(look.hat, -.22); pen.beginPath(); pen.roundRect(-9.2, -4.4, 18, 4.2, 1.8); pen.fill(); pen.fillStyle = c(look.hat, .2); oval(pen, -1, -12, 2.7); }
        else if (kind === 'cap' || kind === 'helmet') { pen.beginPath(); pen.arc(-.4, -3, kind === 'cap' ? 8.7 : 9.6, Math.PI, 0); pen.fill(); if (!tone) pen.fillStyle = shade(look.hat, -.2); pen.fillRect(kind === 'cap' ? -1 : -10, -4.2, kind === 'cap' ? 15 : 21, 2.6); }
        else if (kind === 'cone') { poly(pen, [[-7, -4], [0, -26], [7.4, -4]]); pen.fillRect(-11, -5, 22, 3); if (!tone) { pen.fillStyle = '#f4ead6'; poly(pen, [[-4.6, -11.6], [-2.8, -17], [2.8, -17], [4.8, -11.6]]); } }
        else if (kind === 'santa') { poly(pen, [[-8.6, -4], [-4, -13], [3, -13], [8.4, -4]]); poly(pen, [[-4, -13], [3, -13], [-13, -9 + Math.sin(d * .1) * 2]]); pen.fillStyle = c('#f4efe6'); oval(pen, -13, -7 + Math.sin(d * .1) * 2, 2.8); pen.beginPath(); pen.roundRect(-10, -6, 20, 4.4, 2.2); pen.fill(); }
        else if (kind === 'party') { poly(pen, [[-5, -9], [0, -24], [6, -8]]); if (!tone) { pen.fillStyle = '#fff1c8'; oval(pen, 0, -24, 2.4); line(pen, 1.6, '#fff1c8', [-3, -13], [3.4, -11]); } }
        else if (kind === 'straw') { pen.beginPath(); pen.arc(0, -5, 7.4, Math.PI, 0); pen.fill(); oval(pen, 0, -4.6, 14, 2.4); } }
      if (!tone) { pen.fillStyle = dead ? '#ffd58a' : '#1c1210'; if (blink > .2) oval(pen, 4.4, -.4 + (dead ? -.6 : 0), dead ? 1.5 : 1.1, (dead ? 1.3 : 1.5) * blink); if (dead) { pen.fillStyle = '#2b1512'; pen.save(); pen.translate(4.6, 5); pen.rotate(.25); oval(pen, 0, 0, 2.6, 1.7 + Math.sin(t * 2.3) * .5); pen.restore(); } }
      pen.restore(); }
      if (look.scarf) { const flap = Math.sin(t * 5 + d * .05) * (1.4 + moves * 2); pen.fillStyle = c(look.scarf, -.1); limb(pen, [[neck[0] - 5, neck[1] - .4, 2.6], [neck[0] - 13 - moves * 4 - run * 7, neck[1] + 5 - run * 4 + flap * .5, 2.6], [neck[0] - 18 - moves * 8 - run * 12, neck[1] + 11 - moves * 4 - run * 8 + flap, 2.1]]); pen.fillStyle = c(look.scarf); limb(pen, [[neck[0] - 5, neck[1] - .8, 4], [neck[0] + 5, neck[1] + .6, 4]]); }
      if (holds && !tone) { pen.save(); pen.translate(...armNear[1]); holds(pen); pen.restore(); }
      if (look.lost !== 'arm' && look.lost !== 'both') hold(armNear, .04);
    };
    pen.save(); pen.translate(x, y); pen.scale(u * way, u);
    if (!down && ground > 0) { pen.fillStyle = 'rgba(6,5,16,' + .4 * ground + ')'; oval(pen, hipX * .5, 1.5, 21 - Math.abs(bob), 3.2); }
    pen.rotate(turn + down * -1.5);
    pen.save(); pen.translate(2.6, 1.6); shape('rgba(5,4,16,.34)'); pen.restore();
    const rim = light || [-.7, -.8, '#ffe2b8', .8]; pen.save(); pen.translate(rim[0] * way * 1.9, rim[1] * 1.9); shape(css(rim[2], rim[3])); pen.restore();
    shape(null); pen.restore();
    return { hand: [x + armNear[1][0] * u * way, y + armNear[1][1] * u], head: [x + skull[0] * u * way, y + skull[1] * u] };
  }
  // The edge of a figure is on the side of the light that's closest and strongest, and has its color
  function rimFor(x, y, lights, air) { let best = null, most = .05; for (const one of lights) { if (one.beam) continue; const far = Math.hypot(one.x - x, one.y - y), s = one.strong * Math.max(0, 1 - far / one.size); if (s > most) { most = s; best = one; } } const sky = [-.6, -.75, css(blend(air.sky[3], [226, 232, 255], .3 + air.lamps * .2)), 0.8 + air.lamps * .1]; if (!best) return sky; const a = Math.atan2(best.y - y, best.x - x); return [Math.cos(a) * .95, Math.min(-.25, Math.sin(a)), css(blend(hex(best.color), [255, 255, 255], .35)), clamp(.7 + most)]; }

  // Their dog. pose: 0 stands, 1 sits, 2 lies down
  function hound(pen, { x, y, step = 0, moves = 0, way = 1, pose = 0, t = 0, wag = 1, head = 0, jump = 0, size = .5, light, ground = 1, run = 0, ears = 0, fur = '#b9793f', belly = '#ecd2a6' }) {
    const stride = mix(38, 74, run), d = step * stride, p = ease(pose), q = ease(pose - 1), bob = Math.sin(d / stride * TAU * 2) * 1.3 * moves, rump = [mix(-15, -11, p), mix(mix(-22, -9, p), -8, q) + bob], chest = [mix(12, mix(8, 13, q), p), mix(-24, mix(-27, -8, q), p) - bob], neck = [chest[0] + 6 + q * 3, chest[1] - 7 + q * 2], skull = [neck[0] + 4 + q * 3, neck[1] - 7 + q * 5 + head * 6];
    const legs = [[chest, 0, 0], [chest, .5, 1], [rump, .5, 0], [rump, 0, 1]].map(([from, late, dim], i) => { const [a, b] = foot(d + late * stride, stride, mix(.6, .42, run), mix(6, 11, run) * moves), front = i < 2, rest = front ? [mix(11 + dim * 3, 13, p) + q * 9, 0] : [mix(-13 - dim * 3, -3 + dim * 4, p), 0], to = [mix(rest[0], from[0] + a, moves), rest[1] + b * moves - 1.5]; const [k, e] = joint([from[0], from[1] + 3], to, 11, 11.5, front ? 1 : -1); return { from, k, e, dim }; });
    const shape = (tone) => { const c = (color, s = 0) => tone || (s ? shade(color, s) : css(color)); const leg = ({ from, k, e, dim }) => { pen.fillStyle = c(fur, dim ? -.32 : 0); limb(pen, [[from[0], from[1] + 2, 4.4], [...k, 2.8], [...e, 2.2]]); pen.fillStyle = c(belly, dim ? -.32 : 0); oval(pen, e[0] + 1.4, e[1] + .2, 3, 1.9); };
      for (const one of legs) if (one.dim) leg(one);
      const up = Math.sin(t * 13 * wag) * 7 * Math.min(1, wag); pen.fillStyle = c(fur, -.08); limb(pen, [[rump[0] - 4, rump[1] - 2, 3], [rump[0] - 12, rump[1] - 8 + up * .4 + q * 6, 2.5], [rump[0] - 16, rump[1] - 16 + up + q * 13, 1.6]]);
      pen.fillStyle = c(fur); limb(pen, [[...rump, 8], [mix(rump[0], chest[0], .5), mix(rump[1], chest[1], .5) + .6, 7.4], [...chest, 8.4], [...neck, 5.6], [...skull, 6.4]]); if (!tone) { pen.fillStyle = css(belly); oval(pen, chest[0] + 3.6, chest[1] + 2, 3.6, 5.6, .3); }
      for (const one of legs) if (!one.dim) leg(one);
      pen.save(); pen.translate(...skull); pen.rotate(head * .5 + q * .12); pen.fillStyle = c(belly); limb(pen, [[4, 1.5, 4], [10.5, 2.6, 2.9]]); pen.fillStyle = c(fur); oval(pen, 0, -.6, 6.8, 6.2); pen.fillStyle = c('#7c4a26'); pen.save(); pen.translate(-2, -4); pen.rotate(.5 - ears * .9 + Math.sin(t * 3) * .04 + bob * .05); limb(pen, [[0, 0, 2.6], [-4.4, 6.4, 3]]); pen.restore(); if (!tone) { pen.fillStyle = '#1c1210'; oval(pen, 3.6, -1.4, 1.2, 1.4); oval(pen, 13, 1.2, 1.6, 1.3); } pen.restore();
      pen.strokeStyle = c('#ff8a2a'); pen.lineWidth = 3.2; pen.lineCap = 'round'; pen.beginPath(); pen.moveTo(neck[0] - 4, neck[1] + 1); pen.lineTo(neck[0] + 4.6, neck[1] + 3.4); pen.stroke(); };
    pen.save(); pen.translate(x, y); pen.scale(size * way, size); pen.fillStyle = 'rgba(6,5,16,' + .4 * ground + ')'; oval(pen, 0, 1.4, 23, 3); pen.translate(0, -jump / size); pen.save(); pen.translate(2, 1.6); shape('rgba(5,4,16,.3)'); pen.restore(); const rim = light || [-.7, -.8, '#ffe2b8', .8]; pen.save(); pen.translate(rim[0] * way * 1.7, rim[1] * 1.7); shape(css(rim[2], rim[3])); pen.restore(); shape(null); pen.restore();
  }
  // Follows someone along a path, x for each moment, and counts their steps. That's how feet and ground always agree. It goes round without a jump.
  function trace(at, time, { size, walk, run, brisk = [48, 90], once = false }) {
    const n = Math.round(time * 60), xs = Array.from({ length: n + 1 }, (_, i) => at(i / 60)), steps = [0], runs = [], speeds = [];
    const all = xs[n] - xs[0], x = (i) => (once ? xs[clamp(i, 0, n)] : i < 0 ? xs[i + n] - all : i > n ? xs[i - n] + all : xs[i]);
    for (let i = 0; i <= n; i++) { speeds[i] = (x(i + 7) - x(i - 7)) * 60 / 14; runs[i] = span(Math.abs(speeds[i]), ...brisk); if (i) steps[i] = steps[i - 1] + Math.abs(xs[i] - xs[i - 1]) / (mix(walk, run, runs[i]) * size); }
    const whole = once ? 1 : Math.max(1, Math.round(steps[n])) / (steps[n] || 1);
    return (t) => { const f = ((t % time) + time) % time * 60, i = Math.min(n - 1, Math.floor(f)), p = f - i, v = mix(speeds[i], speeds[i + 1], p); return { x: mix(xs[i], xs[i + 1], p), step: mix(steps[i], steps[i + 1], p) * whole, run: mix(runs[i], runs[i + 1], p), moves: ease(Math.abs(v) / 13), speed: v }; };
  }
  // A few things a hand does after each other, each with how much it's doing that now
  const reach = (...all) => { let one = null; for (const [x, y, p] of all) if (p > .001) one = one ? [mix(one[0], x, p), mix(one[1], y, p), Math.max(one[2], p)] : [x, y, p]; return one; };
  // Where someone goes: points [when, where], straight and with soft corners. They turn around like paper does, over their own middle
  function route(points, how, time = points.at(-1)[0] + 1) {
    const raw = (t) => { const i = points.findIndex(([at]) => at > t); if (i === 0) return points[0][1]; if (i < 0) return points.at(-1)[1]; const [a, x] = points[i - 1], [b, y] = points[i]; return mix(x, y, (t - a) / (b - a)); };
    const at = (t) => { let sum = 0; for (let k = -5; k <= 5; k++) sum += raw(t + k * .045); return sum / 11; }, walked = trace(at, time, { size: 1, walk: 50, run: 90, ...how, once: true });
    const sides = []; let side = Math.sign((points.find(([, x]) => x !== points[0][1]) || [0, points[0][1] + 1])[1] - points[0][1]) || 1; for (let i = 0; i <= time * 20; i++) { const v = at(i / 20 + .1) - at(i / 20 - .1); if (Math.abs(v) > .25) side = Math.sign(v); sides.push(side); }
    return (t) => { const s = clamp(t, 0, time - .02), i = s * 20, near = [-3, -2, -1, 0, 1, 2, 3].reduce((sum, k) => { const j = clamp(i + k, 0, sides.length - 1), f = Math.floor(j); return sum + mix(sides[f], sides[Math.min(sides.length - 1, f + 1)], j - f); }, 0) / 7; const one = walked(s); return { x: one.x, step: one.step, moves: one.moves, run: one.run, way: Math.abs(near) < .12 ? .12 * (Math.sign(near) || 1) : near }; };
  }
  // A path from speeds: [until when, how fast], with soft changes
  function paced(list, time, from = 0) { const n = Math.round(time * 60), out = [from]; let v = list[0][1]; for (let i = 1; i <= n; i++) { const goal = (list.find(([until]) => i / 60 < until) || list[0])[1]; v += clamp(goal - v, -1.5, 1.5) * .9; out[i] = out[i - 1] + v / 60; } return (t) => { const f = clamp(t, 0, time) * 60, i = Math.min(n - 1, Math.floor(f)); return mix(out[i], out[i + 1], f - i); }; }
  // Something that's cut out once, and then only put down
  function piece(w, h, work, options, sharp = 3) { const pad = 8, one = sheet((w + pad * 2) * sharp, (h + pad * 2) * sharp), pen = one.getContext('2d'); pen.scale(sharp, sharp); pen.translate(pad, pad); work(pen, (draw, more) => { cut(pen, w + pad * 2, h + pad * 2, sharp, (ink) => { ink.translate(pad, pad); draw(ink); }, { drop: 3, ...options, ...more }); }); return (ink, x, y, size = 1) => ink.drawImage(one, x - pad * size, y - pad * size, (w + pad * 2) * size, (h + pad * 2) * size); }
  return { route, heavens, reach, trace, paced, piece, H, TAU, clamp, mix, blend, ease, span, over, back, settle, odd, hex, css, shade, sheet, poly, box, oval, line, hourly, wetter, cut, theatre, lampFlicker, pool, beam, flicker, limb, joint, foot, person, LOOKS, rimFor, hound, pixels, lettersWide };
})();
