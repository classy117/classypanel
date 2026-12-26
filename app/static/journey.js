'use strict';
// The walk that never ends. A server that's on has a friend who walks through its world, with a dog in Zomboid and a cat in Minecraft, and the view goes
// along. The land is made of pieces that are put down one after the other, always in another order. Stories wait further down the road: whoever is in one is
// there already when it comes into view, or walks in from the side, and stays behind when the two walk on. So nobody ever pops up or disappears.
//
// A land: far (what hangs behind it, slower the further it is), areas (the pieces), floor, sky, and maybe "room", which stands still and is drawn once.
// A story: id, name, time in seconds, play(T, k) and what it needs. T is who can play (cast.js), T.t how long it's going on (0 as long as it waits),
// and T.L and T.R the edges of the picture. Its own middle is 0. set() makes k. "stand" is where our friend stops, "me" and "pet" what the two do in it.
// Only in some weather with "sky" and at some hours with "when" (day, night, low, dawn, dusk), "days" is for a few dates, "rare" ones come less often.
// "land" is for one that goes to another world and back, behind a curtain.
// A land can have more than one kind of country ("climes"): each with its own ground, hills, colors and weather. A piece says which one it's in, and they
// blend into each other on the way. "where" is for a story that only happens in some of them, "never" for the ones it doesn't fit. In a cold one the rain
// is snow, and there's always some on the ground. Indoors there can be more than one room ("rooms"), and a story says which with "in".
const Journey = (() => {
  const S = Stage, { clamp, mix, ease, over, span, css, box, oval, TAU, chance } = S, H = 112;
  const LANDS = {}, TALES = {}, REST = [16, 44], FIRST = [6, 13], AFTER = 4.5;  // seconds. Indoors a story stays a bit after its end, for who's still on the way out
  const some = (a, b) => a + Math.random() * (b - a);

  // The land from here to there. Pieces are cut out once and then kept for a while.
  function terrain(land, fine, seed = Math.floor(Math.random() * 1e6)) {
    const list = [], cutouts = new Map(), dressed = new Map(); let end = land.inOrder || -1500, count = seed, area = null, left = 0, last = [], view = null; const been = [], looked = [];
    const add = (one) => { if (land.vistas && view?.clime !== (one.clime || 'plain')) look(one.clime || 'plain'); list.push({ x: end, one, seed: count, view: view?.one }); end += one.long; count++; if (list.length > 60) list.shift(); };
    // What's far behind it: another view for every area, and not one that was there not long ago
    const look = (clime) => { const all = land.vistas[clime], late = looked.filter((one) => all.includes(one)).slice(-Math.ceil(all.length * .6)), free = all.filter((one) => !late.includes(one)); const one = free[Math.floor(chance(count * 5.9 + 1) * free.length)] || all[0]; view = { clime, one }; looked.push(one); if (looked.length > 40) looked.shift(); };
    // Somewhere else, and not where it has just been: with many kinds of country it takes a while until one comes back
    const kind = (name) => land.areas[name]?.[0].clime, enter = (to) => { const names = Object.keys(land.areas).filter((name) => !name.startsWith('_')), late = been.slice(-Math.floor(names.length * .7)), free = names.filter((name) => !late.includes(name) && name !== area), other = free.filter((name) => kind(name) !== kind(area)); const from = other.length ? other : free; area = to || (from.length ? from[Math.floor(chance(count * 3.1) * from.length)] : names[0]); been.push(area); if (been.length > 12) been.shift(); left = 3 + Math.floor(chance(count * 1.7) * 3); last = []; if (land.vistas) look(kind(area) || 'plain'); };
    const grow = (to) => { while (end < to) {
      if (left <= 0) { enter(null); }
      const all = land.areas[area]; if (land.inOrder) { add(all[(count - seed) % all.length]); continue; } const free = all.filter((one) => !last.includes(one)); const one = free[Math.floor(chance(count * 7.3) * free.length)] || all[0]; last.push(one); if (last.length > Math.min(3, all.length - 1)) last.shift(); left--; add(one); } };
    const sheetOf = (one) => { let made = cutouts.get(one); if (made) { cutouts.delete(one); cutouts.set(one, made); return made; } made = S.sheet((one.long + 1) * fine, H * fine); const pen = made.getContext('2d'); pen.scale(fine, fine); const cut = (work, more) => S.cut(pen, one.long + 1, H, fine, work, more); (land.under || (() => 0))(pen, one.long, cut, one); one.draw(pen, one.long, cut); (land.ground || (() => 0))(pen, one.long + 1, cut, one); cutouts.set(one, made); if (cutouts.size > 10) cutouts.delete(cutouts.keys().next().value); return made; };
    return { fit(now) { fine = now; cutouts.clear(); }, grow, get end() { return end; }, 
      // Puts down what a story brings along, like a portal or a dock, in the colors of the country it's in. For "_quiet" that's a clearing of that country
      plan(name, n, from) { grow(from); const clime = list.at(-1)?.one.clime, own = name === '_quiet' && land.quiet?.[clime], all = own || land.areas[name], at = end; for (let i = 0; i < n; i++) { const one = all[i % all.length], key = name + i % all.length + clime; if (!own && clime && !dressed.has(key)) dressed.set(key, { ...one, clime }); add(own || !clime ? one : dressed.get(key)); } if (!land.climes) { area = null; left = 0; } return at; },
      // Goes on in this kind of country, for a story that needs it
      reach(climes, from) { grow(from); if (!climes.includes(list.at(-1)?.one.clime)) enter(Object.keys(land.areas).filter((name) => climes.includes(kind(name)))[0]); left = Math.max(left, 4); const at = end; grow(end + 700); return at; },
      // Which kinds there are around here, and how much of each. Together that's 1
      around(x, reach) { const all = {}, f = (a) => ease((a + reach) / (reach * 2)); for (const { x: a, one } of list) { const p = f(a + one.long - x) - f(a - x); if (p > 0) all[one.clime || 'plain'] = (all[one.clime || 'plain'] || 0) + p; } return all; },
      // The same for the views, in the order they come in
      views(x, reach) { const all = [], f = (a) => ease((a + reach) / (reach * 2)); for (const { x: a, one, view } of list) { const p = f(a + one.long - x) - f(a - x); if (p <= 0 || !view) continue; const was = all.find((it) => it[0] === view); if (was) was[1] += p; else all.push([view, p]); } return all; }, ahead: (from) => [...new Set(list.filter(({ x, one }) => x + one.long > from).map((one) => one.view))].filter(Boolean),
      at(x) { grow(x + 1); return list.find((one) => x >= one.x && x < one.x + one.one.long)?.one; },
      seen(a, b) { grow(b + 400); return list.filter(({ x, one }) => x < b && x + one.long > a); }, ready(a, b) { for (const { one } of this.seen(a, b)) if (!cutouts.has(one)) { sheetOf(one); return; } }, sheetOf };
  }

  // Which stories could happen now
  function fits(one, sky, light, days, clime, cold) {
    if (clime && (one.where && !one.where.includes(clime) || one.never?.includes(clime))) return false; const seen = !cold ? [sky || 'clear'] : sky && sky !== 'clear' ? ['snow'] : ['clear', 'snow'];
    if (one.days && !days.includes(one.days)) return false; if (one.sky && !one.sky.some((is) => seen.includes(is))) return false; const { night, low, morning } = light; return !one.when || (one.when === 'day' ? night < .3 && low < .7 : one.when === 'night' ? night > .7 : one.when === 'low' ? low > .5 : one.when === 'dawn' ? low > .5 && morning : low > .5 && !morning); }

  function journey(name, w, sharp, { memory = [] } = {}) {
    let stage = S.theatre(w, sharp); let home = LANDS[name]; const troupe = new S.Troupe(), tales = TALES[name] || [], boxed = name.startsWith('minecraft');
    const rooms = home.rooms; if (rooms) home = LANDS[rooms[Math.floor(Math.random() * rooms.length)]]; let stays = 2 + Math.floor(Math.random() * 3), land = home, ground = home.room ? null : terrain(home, sharp), room = null, last = 0, clock = Math.random() * 100, wet = 0, white = 0, storm = 0, next = some(...FIRST), hurry = 0, began = false, poked = -9, weights = new Map(), curtain = null, saved = null, left = null, leaves = 0;
    const me = { x: 0, v: 0, step: 0, moves: 0, run: 0, way: 1, y: 0 }, pet = { x: -26, v: 0, step: 0, moves: 0, run: 0, way: 1, own: 0, pose: 0, still: 0 }, eye = { x: -w * .4, v: 0 }; let plays = [], on = null;
    const roomy = () => land.room && !land.moves;

    // ----- which country it is -----
    const climes = home.climes, clime = (x) => (climes && ground && land === home ? ground.at(x)?.clime || 'plain' : 'plain'), cold = (x, reach = 60) => { if (!climes || land !== home) return 0; let sum = 0; const all = ground.around(x, reach); for (const name in all) if (climes[name]?.cold) sum += all[name]; return sum; };
    const suits = (one, x) => [x - 70, x + 30, x + 130].every((a) => { const is = clime(a); return !one.never?.includes(is) && (!one.where || one.where.includes(is)); });

    // ----- stories -----
    function begin(one, quick) {
      const stand = one.stand ?? -62, view = clamp(w * .5, 0, 420);
      let at = roomy() ? w / 2 : one.here ? me.x - stand + one.here : Math.max(eye.x + w + (one.wide || 110) + 20, me.x - stand + 40);
      if (one.area) at = ground.plan(one.area, one.pieces || 4, at - 40) + (one.at || 0); else { const needs = one.where || climes && ground && !white && one.sky?.join() === 'snow' && Object.keys(climes).filter((name) => climes[name].cold); if (needs && ground && !suits({ where: needs }, at)) at = ground.reach(needs, at) + 230; }
      const cam = roomy() ? 0 : Math.min(at - view, at + stand - 34), k = { L: cam - at, R: cam - at + w, w, spot: at, floor: land.floor, seed: Math.floor(Math.random() * 1000) };
      k.J = api; k.clime = clime(at); Object.assign(k, one.set?.(k)); const play = { one, k, at, cam, stop: at + stand, from: null, land, cues: 0 }; plays.push(play); on = play; if (roomy() || land.empty) play.from = clock; hurry = quick ? 1 : 0;
      memory.push(one.id); memory.splice(0, memory.length - 6);
    }
    const begin1 = (one) => { const to = LANDS[one.in || name]; stays--; if (rooms && to !== land) { stays = 1 + Math.floor(Math.random() * 3); go(null, 'plain', { close: 1.3, open: 1.6, into: to, start: () => begin(one) }); } else if (one.dusk) go(null, 'plain', { close: .9, start: () => begin(one) }); else begin(one); };
    function pick(env) {
      const x = roomy() || !climes ? 0 : Math.max(eye.x + w + 130, me.x + 102), is = clime(x), icy = climes?.[is]?.cold, all = tales.filter((one) => !one.hidden && fits(one, env.sky, env.light, env.days, climes && is, icy) && (!climes || one.area || suits(one, x)) && (!rooms || (LANDS[one.in || name] === land) === stays > 0)), late = memory.slice(-Math.min(6, Math.floor(all.length / 2))), free = all.filter((one) => !late.includes(one.id) && (!one.rare || Math.random() < .25)).flatMap((one) => Array(one.where || icy && one.sky?.[0] === 'snow' ? 4 : one.days || one.when || one.sky && !one.sky.includes('clear') ? 2 : 1).fill(one));
      return free[Math.floor(Math.random() * free.length)];
    }
    const steps = (who, moved, dt, size, walk, run) => { const v = dt ? Math.abs(moved) / dt : 0; who.speed = mix(who.speed ?? 0, v, 1 - Math.exp(-dt * 14)); who.run = span(who.speed, ...run); who.step += Math.abs(moved) / (mix(...walk, who.run) * size); who.moves = ease(who.speed / 12); };
    const turns = (who, to, dt) => { who.way += (to - who.way) * (1 - Math.exp(-dt * 13)); };

    function move(dt, env) {
      const story = on, t = story && story.from !== null ? clock - story.from : null, gait = boxed ? [[24, 29], [50, 90]] : [[66, 118], [48, 90]], size = boxed ? 1.28 : .42;
      me.act = null; pet.act = null;
      if (curtain && curtain.to === 'home' && on && on.land !== home) { me.act = on.one.me?.(clock - on.from, on.k, troupe) || {}; }
      if (story && t !== null && story.one.cues) while (story.cues < story.one.cues.length && t >= story.one.cues[story.cues][0]) story.one.cues[story.cues++][1](api, story.k);
      if (story && t !== null && t > story.one.time) { on = null; next = clock + some(...(roomy() ? [7, 20] : REST)); hurry = 0; }
      else if (story && t !== null) { me.act = story.one.me?.(t, story.k, troupe) || {}; pet.act = story.one.pet?.(t, story.k, troupe) || null; }
      if (!on && !roomy() && !curtain && clock > next) { if (saved) next = clock + 9; else { const one = pick(env); if (one) begin(one); else next = clock + 15; } }
      if (roomy() && on?.one.dusk && t > on.one.time - .9 && !curtain) go(null, 'plain', { close: .9 });
      if (!on && roomy() && !curtain && clock > next) { const one = pick(env); if (one) begin1(one); else next = clock + 15; }
      if (roomy()) return;
      if (land.empty) { const goal = on?.one.eye ? on.one.eye(clock - on.from, on.k) : 9; eye.v += clamp(goal - eye.v, -dt * 60, dt * 60); eye.x += eye.v * dt; me.x = eye.x + w * .4; return; }
      // our friend
      const before = me.x; let goal = hurry ? 88 : boxed ? 30 : 31;
      if (on && me.act) { me.x = on.stop + (me.act.dx || 0); me.v = dt ? (me.x - before) / dt : 0; }
      else { if (on) { const far = on.stop - me.x; goal = Math.min(goal, Math.max(0, far) * 2.4); if (far < .6) { me.x = on.stop; goal = me.v = 0; on.from ??= clock; } } me.v += clamp(goal - me.v, -dt * 90, dt * 70); me.x += me.v * dt; if (on && me.x > on.stop) me.x = on.stop; }
      if (on && on.from === null && on.one.lead && (on.stop - me.x) / Math.max(8, me.v) < on.one.lead) on.early ??= clock;
      const moved = me.act?.ride ? 0 : me.x - before; steps(me, moved, dt, size, gait[0], gait[1]); turns(me, me.act?.way ?? 1, dt);
      // and who goes along
      const was = pet.x, lead = boxed ? -30 + Math.sin(clock * .13) * 7 : 27 + Math.sin(clock * .17) * 9; pet.own = clamp(pet.own + (pet.act ? dt : -dt) / .7, 0, 1);
      const follows = me.x + lead; pet.v += ((follows - pet.x) * 9 - pet.v * 5) * dt + (me.v) * dt * 5 * (me.act ? 0 : 1) - 0; if (me.act) pet.v *= Math.exp(-dt * 2); pet.free = (pet.free ?? pet.x) + pet.v * dt; if (Math.abs(pet.free - follows) > 200) pet.free = follows;
      pet.x = mix(pet.free, on && pet.act ? on.stop + (pet.act.dx ?? lead) : pet.free, ease(pet.own)); if (!pet.act && pet.own > 0 && pet.lastAct !== undefined) pet.x = mix(pet.free, pet.lastAct, ease(pet.own)); if (pet.act) { pet.lastAct = on.stop + (pet.act.dx ?? lead); if (pet.own >= 1) { pet.free = pet.x; pet.v = 0; } }
      steps(pet, me.act?.ride || pet.act?.ride ? 0 : pet.x - was, dt, boxed ? 1.24 : .46, boxed ? [10.8, 24] : [38, 74], boxed ? [30, 70] : [34, 74]); const pace = dt ? (pet.x - was) / dt : 0; turns(pet, pet.act?.way ?? (Math.abs(pace) > 6 ? Math.sign(pace) : Math.sign(pet.way) || 1), dt); pet.still = pet.speed < 3 ? pet.still + dt : 0; const sits = pet.act?.pose ?? (pet.still > 1.6 ? 1 : 0); pet.pose += clamp(sits - pet.pose, -dt * 2.4, dt * 2.4);
      // the view
      const wants = on && on.from !== null ? (me.act?.follow ? me.x - w * .42 : on.cam) : me.x - w * .4, soft = eye.soft = clamp(me.act?.follow ? 4 : 1.7, (eye.soft ?? 1.7) - dt * 1.6, (eye.soft ?? 1.7) + dt * 1.6); eye.v += ((wants - eye.x) * soft * soft - eye.v * 2 * soft) * dt + (me.act?.follow || !on || on.from === null ? (me.v - (eye.push || 0)) * 1 : 0) * 0; eye.x += eye.v * dt; if (!on || on.from === null || me.act?.follow) eye.x += me.v * dt * .0;
    }

    // ----- a picture -----
    const x0of = () => (roomy() ? 0 : eye.x);
    // The light and the haze of where it is, on top of those of the hour
    function colored(air, mood, snowing) {
      let { light, haze, sky } = air; const lum = Math.max(...light) / 255;
      for (const name in mood) { const { tint } = climes[name] || {}; if (!tint) continue; const p = mood[name]; if (tint.light) light = S.blend(light, light.map((v, i) => v * tint.light[i]), p); if (tint.haze) { const to = tint.haze.map((v, i) => v * light[i] / 255 * 1.05); haze = S.blend(haze, to, p * tint.strong); sky = sky.map((one, i) => S.blend(one, to, p * tint.strong * [.1, .25, .4, .5][i])); } }
      if (snowing > .02) light = S.blend(light, [206, 220, 246], snowing * .22 * (1 - air.lamps * .5)); void lum; return { ...air, light, haze, sky };
    }
    // The hills of each country behind each other, the next one slowly over the last, so there's never a hole in between
    function hills(mood, which) {
      const names = Object.keys(climes).filter((name) => mood[name] > .004), list = [];
      if (which === 'front') return names.map((name) => [climes[name].front || land.front, clamp(mood[name] * 1.1 - .05)]);
      for (let k = 0; k < land.far.length; k++) { let sum = 0; for (const name of names) { sum += mood[name]; const p = clamp((mood[name] / sum - .012 * k) / (1 - .024 * k)), layer = (climes[name].far || land.far)[k]; if (sum === mood[name]) list.push([layer, 1]); else if (p > .01) list.push([layer, p]); } }
      return list;
    }
    // The same for the views: the next one comes over the last, and only then does the last one go. So the land is always closed, whatever its shape
    function behind(x) { const all = ground.views(x, 330), most = Math.max(...all.map(([, p]) => p)), list = []; for (let k = 0; k < land.far.length; k++) for (const [one, p] of all) { const strong = clamp(p / most * 1.12 - .06); if (one.far[k] && !list.some(([was]) => was === one.far[k])) list.push([one.far[k], strong]); } return list; }
    function draw(pen, env) {
      const { hour, sky } = env, snowy = white, inside = land.air, air0 = S.wetter(S.hourly(hour), Math.min(1, wet)), mood = climes && land === home ? (ground.grow(x0of() + w + 400), ground.around(x0of() + w * .5, 330)) : null, air = inside ? inside(air0, clock, env) : mood ? colored(air0, mood, Math.max(snowy, Math.min(1, wet) * cold(x0of() + w / 2, 200))) : snowy > .02 ? { ...air0, light: S.blend(air0.light, [206, 220, 246], snowy * .22 * (1 - air0.lamps * .5)) } : air0, x0 = roomy() ? 0 : eye.x, lights = [], late = [], floor = land.floor, dark = air.lamps;
      const bolt = storm > .4 && !land.sheltered ? clock % 7.3 : 9, flare = Math.max(bolt < .1 ? .8 : bolt < .16 ? .2 : bolt < .32 ? .6 : Math.max(0, .5 - (bolt - .32) * 1.6), env.flare || 0) * (bolt < 2 ? 1 : 0);
      const seen = roomy() ? [] : ground.seen(x0 - 60, x0 + w + 60);
      const put = (T, at, t) => T.on(T.ink, { turf: climes?.[clime(at)], air, lights, t, clock, dx: at - x0, w, floor, later: late });
      stage.paint(pen, { air, drift: x0, clock, lights, flare: land.flare ?? flare, ground: land.horizon || 96, wind: 1 + storm,
        sky: land.sky, far: mood ? (land.vistas ? behind(x0 + w * .5) : hills(mood)) : land.far ? land.far.map((layer) => [layer, 1]) : [], front: mood ? hills(mood, 'front') : land.front ? [[land.front, 1]] : [], lift: land.lift || 0,
        behind: (ink) => { troupe.ink = ink; land.behind?.(ink, w, clock, x0, env); for (const play of plays) if (play.one.behind && play.land === land) { put(troupe, play.at, Math.max(0, play.from === null ? 0 : clock - play.from)); ink.save(); ink.translate(play.at - x0, 0); play.one.behind(troupe, play.k); ink.restore(); } },
        near: (ink) => {
          if (dark > .2 && !roomy()) for (const play of plays) if (play.land === land) lights.push({ x: play.at - x0, y: 58, size: 150, color: '#93a4dc', strong: .34 * dark, haze: 0 });
          if (roomy()) { if (!room) { room = S.sheet(w * sharp, H * sharp); const own = room.getContext('2d'); own.scale(sharp, sharp); land.room(own, w, (work, more) => S.cut(own, w, H, sharp, work, more)); } ink.save(); ink.setTransform(1, 0, 0, 1, 0, 0); ink.drawImage(room, 0, 0); ink.restore(); for (const lamp of land.lamps?.(w, clock, plays) || []) lights.push(lamp); return; }
          for (const { x, one } of seen) { ink.save(); ink.setTransform(1, 0, 0, 1, 0, 0); ink.drawImage(ground.sheetOf(one), Math.round((x - x0) * sharp * 2) / 2, 0); ink.restore(); }
          if (mood) for (let i = 1; i < seen.length; i++) if (seen[i].one.clime !== seen[i - 1].one.clime) seam(ink, Math.round((seen[i].x - x0) * sharp * 2) / 2 / sharp, climes[seen[i - 1].one.clime || 'plain'], climes[seen[i].one.clime || 'plain'], seen[i].seed);
          if (snowy > .02 && land.snows !== false) { ink.save(); ink.globalAlpha = Math.min(1, snowy); for (const { x, one, seed } of seen) if (!climes?.[one.clime]?.cold) { ink.save(); ink.translate(x - x0, 0); snowOn(ink, one, seed, land); ink.restore(); } ink.restore(); }
          for (const { x, one } of seen) for (const lamp of one.lamps || []) { const a = x + lamp.x - x0; if (a < -lamp.size || a > w + lamp.size) continue; const strong = lamp.strong * (lamp.always ? 1 : dark) * (lamp.flickers ? S.lampFlicker(clock, x + lamp.x) : 1), it = { ...lamp, x: a, strong }; lights.push(it); if (lamp.down) lights.push({ beam: true, x: a, y: lamp.y, turn: Math.PI / 2, long: (lamp.down - lamp.y) * 1.25, wide: 34, color: lamp.color, strong: strong * .5 }, { x: a, y: lamp.down, size: 50, flat: .3, color: lamp.color, strong: strong * .62 }); }
        },
        glows: (ink) => { if (roomy()) return land.glows?.(ink, w, clock, plays, dark); for (const { x, one, seed } of seen) for (const [a, y, glow] of one.glows || []) { ink.save(); ink.translate(x + a - x0, y); glow(ink, dark, clock + seed * 3.7, seed); ink.restore(); } for (const play of plays) if (play.land === land) for (const [a, y, glow] of play.one.glows || []) { ink.save(); ink.translate(play.at + a - x0, y); glow(ink, dark, clock); ink.restore(); } },
        actors: (ink) => {
          const T = troupe; T.ink = ink;
          if (roomy()) { put(T, w / 2, clock); ink.save(); ink.translate(w / 2, 0); if (land.folk) { const play = plays.findLast((one) => one.land === land && one.from > 0); if (play) T.t = clock - play.from; land.folk(T, play, w, env); } ink.restore(); }
          const inWay = (x) => plays.some((play) => play.land === land && Math.abs(play.at - x) < (play.one.clear ?? 90));
          for (const { x, one, seed } of seen) if (one.folk) { put(T, x, clock); ink.save(); ink.translate(x - x0, 0); one.folk(T, seed, inWay(x + one.long / 2), env); ink.restore(); }
          for (const layer of [0, 1]) {
            if (layer === 1 && !roomy() && !land.empty) { put(T, 0, clock); ink.save(); ink.translate(-x0, 0); pair(T); ink.restore(); }
            for (const play of plays) { const act = layer ? play.one.front : play.one.play; if (!act || play.land !== land) continue; put(T, play.at, play.from === null ? 0 : clock - play.from); ink.save(); ink.translate(play.at - x0, 0); act(T, play.k); ink.restore(); }
          }
        },
        after: (ink) => { for (const [dx, one] of late) { ink.save(); ink.translate(dx, 0); one(ink); ink.restore(); } if (!land.sheltered) weather(ink, x0); land.after?.(ink, w, clock, x0, env, mood && ((x, name) => ground.around(x, 90)[name] || 0)); if (up) up(ink); } });
      if (curtain) drawCurtain(pen);
    }
    let up = null;
    function pair(T) {
      const a = me.act || {}, looks = !me.act && on && on.from !== null, wave = clock - poked, hi = wave > 0 && wave < 1.6 ? over(wave, 0, .25) * (1 - over(wave, 1.2, 1.6)) : 0, y = land.floor + 1 + (a.dy || 0), umbrella = wet > .5 && !white && !land.sheltered && !a.busy;
      const mine = on && plays.includes(on) ? on.at : me.x; const own = (draw) => { if (!draw) return; T.dx += mine; T.L -= mine; T.R -= mine; T.ink.save(); T.ink.translate(mine, 0); T.t = on && on.from !== null ? clock - on.from : 0; T.me = me.hand ? [me.hand[0] - mine, me.hand[1]] : null; draw(T); T.ink.restore(); T.dx -= mine; T.L += mine; T.R += mine; }; own(a.back);
      const animal = () => { const b = pet.act || {}; if (a.nopet || b.gone) return; const more = { x: pet.x, y: land.floor + 1.6 + (b.dy || 0), step: pet.step, moves: b.moves ?? pet.moves, run: pet.run, way: Math.abs(pet.way) < .12 ? .12 : pet.way, pose: pet.pose, head: b.head || 0 }; if (boxed) T.cat({ ...more, y: land.floor + 1 + (b.dy || 0), up: b.jump || 0, air: b.air || 0, tail: 1 + hi }); else T.dog({ ...more, wag: b.wag ?? (pet.pose > .5 ? .5 : .8) + hi, ears: b.ears || (looks ? .6 : 0), jump: (b.jump || 0) + Math.abs(Math.sin(wave * 7)) * 4 * hi }); };
      if (!boxed || pet.behind) animal();
      if (!a.gone) {
        if (boxed) { const holds = a.holds, near = a.near ?? (hi ? mix(0, 2.5 + Math.sin(wave * 14) * .3, hi) : null); me.hand = T.boxman({ x: me.x, y, step: me.step, moves: a.ride ? 0 : me.moves, way: Math.abs(me.way) < .12 ? .12 : me.way, up: a.hop || 0, near, away: a.away ?? null, head: a.head || 0, crouch: a.crouch || 0, lean: a.lean || 0, sits: a.sits || 0, holds, turn: a.turn || 0, wings: a.wings ?? null, rides: a.rides || 0, ...(a.blink ? { blink: a.blink } : {}), look: a.look || S.BOXY.hero }); }
        else { const near = a.near || (hi ? [10, -26 + Math.sin(wave * 14) * 3, hi] : umbrella ? [9, 6, 1] : null); const p = T.person({ x: me.x, y: y - (a.hop || 0), step: me.step, moves: a.ride ? 0 : me.moves, run: me.run, way: Math.abs(me.way) < .12 ? .12 : me.way, near, away: a.away || null, head: a.head || 0, crouch: a.crouch || 0, lean: a.lean || 0, sits: a.sits || 0, turn: a.turn || 0, holds: a.holds, down: a.down || 0, look: a.look || S.HERO, ...(a.blink ? { blink: a.blink } : {}) }); if (umbrella) T.umbrella(p.hand[0], p.hand[1], { color: '#c4563a', lean: .08 + me.run * .3 }); me.hand = p.hand; }
      }
      if (boxed && !pet.behind) animal();
      own(a.over);
    }
    // Where it's cold the rain comes down as snow. At the edge of the cold there's a bit of both
    function snowfall(ink, x0) { ink.fillStyle = '#f4f7ff'; for (let i = 0, n = w * (.16 + .08 * storm); i < n; i++) { const own = .5 + chance(i) * .7, p = (clock * .13 * own + chance(i + 5)) % 1, x = ((chance(i + 71) * (w + 30) + Math.sin(clock * own + i) * 7 - x0 * (.5 + own * .5)) % (w + 30) + w + 30) % (w + 30) - 15, much = Math.max(white, Math.min(1, wet * 1.2) * cold(x + x0)), r = .5 + own * .8; if (much < .03) continue; ink.globalAlpha = .85 * Math.min(1, much); ink.fillRect(x, p * 118 - 4, r * 1.7, r * 1.7); } ink.globalAlpha = 1; }
    function weather(ink, x0) {
      if (climes && land === home && (white > .03 || wet > .03)) snowfall(ink, x0);
      if (wet > .03 && !(white > .5)) { const n = w * (.16 + .12 * wet); ink.strokeStyle = 'rgba(206,220,244,' + .34 * Math.min(1, wet) + ')'; ink.lineWidth = .6; ink.beginPath(); for (let i = 0; i < n; i++) { const p = (clock * (2 + chance(i) * .8) + chance(i + 11)) % 1, x = ((chance(i + 31) * (w + 40) - x0 * (.6 + chance(i) * .5)) % (w + 40) + w + 40) % (w + 40) - 6 - p * 12, y = p * 124 - 10; if (climes && chance(i + 200) < cold(x + x0)) continue; if (boxed) { ink.moveTo(x, y); ink.lineTo(x, y + 7); } else { ink.moveTo(x, y); ink.lineTo(x - 1.4 - storm * 2, y + 8); } } ink.stroke(); ink.strokeStyle = 'rgba(214,226,246,.4)'; ink.beginPath(); for (let i = 0; i < w * .05; i++) { const q = clock * 1.6 + chance(i + 90), p = q % 1, x = ((chance(i + Math.floor(q) * 7) * w * 3 - x0) % w + w) % w, y = land.floor - 4 + chance(i) * 11; if (climes && cold(x + x0) > .4) continue; ink.moveTo(x + 2.6 * p, y); ink.ellipse(x, y, 2.6 * p, .8 * p, 0, 0, TAU); } ink.stroke(); }
      if (white > .03 && !(climes && land === home)) { ink.fillStyle = 'rgba(244,247,255,' + .85 * Math.min(1, white) + ')'; ink.beginPath(); for (let i = 0; i < w * .16; i++) { const own = .5 + chance(i) * .7, p = (clock * .13 * own + chance(i + 5)) % 1, x = ((chance(i + 71) * (w + 30) + Math.sin(clock * own + i) * 7 - x0 * (.5 + own * .5)) % (w + 30) + w + 30) % (w + 30) - 15, y = p * 118 - 4, r = .5 + own * .8; if (boxed) ink.rect(x, y, r * 1.7, r * 1.7); else { ink.moveTo(x + r, y); ink.arc(x, y, r, 0, TAU); } } ink.fill(); }
    }
    // From one world to another: something closes over the view, and opens again on the other side
    function drawCurtain(pen) {
      const s = clock - curtain.from, p = s < curtain.close ? ease(s / curtain.close) : 1 - ease((s - curtain.close - .15) / curtain.open); if (p <= 0) return;
      pen.save(); pen.setTransform(sharp, 0, 0, sharp, 0, 0); const { kind } = curtain;
      if (kind === 'swirl' || kind === 'void') { const size = 8, reach = Math.hypot(w, H) * .62, cx = clamp(curtain.x(), 0, w), cy = 70; for (let x = 0; x < w; x += size) for (let y = 0; y < H; y += size) { const far = Math.hypot(x - cx, (y - cy) * 1.2) / reach / Math.max(1, .7 + Math.abs(cx - w / 2) / w), q = clamp(p * 1.7 - far * .7 - chance(x * 3 + y) * .14, 0, 1); if (q <= 0) continue; const v = Math.sin(x * .05 + clock * 2 + Math.sin(y * .07 - clock * 1.4) * 2) * .5 + .5; pen.fillStyle = kind === 'swirl' ? css(S.blend([70, 24, 128], [172, 92, 226], v), Math.min(1, q * 1.5)) : css(S.blend([6, 8, 16], [18, 46, 52], v), Math.min(1, q * 1.5)); pen.fillRect(x, y, size + .3, size + .3); if (kind === 'void' && chance(x * 7 + y * 13) > .86) { pen.fillStyle = css('#8fe6cf', q * (.4 + .6 * Math.sin(clock * 3 + x))); pen.fillRect(x + 3, y + 3, 1.4, 1.4); } } }
      else if (kind === 'water') { const top = H * (1.12 - p * 1.3); pen.fillStyle = '#1d5a80'; pen.beginPath(); pen.moveTo(0, H); for (let x = 0; x <= w; x += 8) pen.lineTo(x, top + Math.sin(x * .05 + clock * 3) * 3); pen.lineTo(w, H); pen.fill(); pen.fillStyle = 'rgba(190,235,245,.5)'; pen.beginPath(); for (let x = 0; x <= w; x += 8) pen[x ? 'lineTo' : 'moveTo'](x, top + Math.sin(x * .05 + clock * 3) * 3); for (let x = w; x >= 0; x -= 8) pen.lineTo(x, top + 3 + Math.sin(x * .05 + clock * 3 + .5) * 3); pen.fill(); }
      else { pen.fillStyle = css(curtain.color || '#05040c', p); pen.fillRect(0, 0, w, H); }
      pen.restore();
    }
    const go = (to, kind, { close = .9, open = 1.1, x, start, into } = {}) => { if (curtain) return; curtain = { kind, close, open, into, from: clock, to, x: x || (() => me.x - eye.x), start }; };

    const api = { name, me, pet, stage, get w() { return w; }, get away() { return !!saved; }, get plays() { return plays; }, get on() { return on; }, get land() { return land; }, get clock() { return clock; }, get shut() { const s = curtain ? clock - curtain.from : 0; return !curtain ? 0 : s < curtain.close ? s / curtain.close : Math.max(0, 1 - (s - curtain.close - .15) / curtain.open); }, ahead: (a, b) => (ground ? ground.seen(a, b).filter(({ x, one }) => x < b && x + one.long > a) : []), set over(draw) { up = draw; },
      // Another size of window, like when the actions open: the same walk goes on in there
      fit(wide, fine) {
        if (wide === w && fine === sharp) return;
        w = wide; sharp = fine; stage = S.theatre(w, sharp); room = left = null; leaves = 0; ground?.fit(sharp); saved?.ground?.fit(sharp);
        for (const play of plays) { if (play.land.room && !play.land.moves) play.at = w / 2; const cam = play.cam = play.land.room && !play.land.moves ? 0 : Math.min(play.at - clamp(w * .5, 0, 420), play.stop - 34); Object.assign(play.k, { L: cam - play.at, R: cam - play.at + w, w }); }
        eye.x = on && on.from !== null && on.land === land && !me.act?.follow && !land.empty ? on.cam : me.x - w * .4; if (saved) saved.eye.x = saved.me.x - w * .4;
      },
      // Someone wants to see this one now. What's playing indoors ends behind a curtain, and out on the road our friend hurries to it.
      start(id) {
        const one = tales.find((tale) => tale.id === id) || Object.values(TALES).flat().find((tale) => tale.hidden && tale.id === id); if (!one) return false;
        const clear = () => { plays = plays.filter((play) => play.from !== null && !(roomy() && play.land === land)); on = null; };
        if (one.hidden || !curtain && !saved && !roomy()) { if (on && on.from === null) plays = plays.filter((play) => play !== on); on = null; begin(one, !one.hidden); return true; }
        if (!curtain && !saved && !plays.length) { begin1(one); return true; }
        const then = () => { clear(); begin(one, true); };
        if (curtain && !curtain.done) Object.assign(curtain, { to: saved ? 'home' : null, into: rooms && !saved ? LANDS[one.in || name] : null, start: then }); else { curtain = null; go(saved ? 'home' : null, 'plain', { close: .45, into: rooms && !saved ? LANDS[one.in || name] : null, start: then }); }
        return true;
      },
      poke() { if (clock - poked > 2) poked = clock; },
      // now in seconds, env: { hour, sky, light, days }
      paint(pen, now, env, still) {
        const dt = clamp(now - last, 0, .1) * (last ? 1 : 0); last = now;
        if (!still) { clock += dt; if (!began) { began = true; next = clock + some(...FIRST); wet = -1; } }
        const rain = env.sky === 'rain' ? .8 : env.sky === 'storm' ? 1 : 0, snow = env.sky === 'snow' ? 1 : 0, quick = still || wet < 0 ? 1 : 1 - Math.exp(-dt * .9); wet = wet < 0 ? rain : wet + (rain - wet) * quick; white += (snow - white) * (quick === 1 ? 1 : 1 - Math.exp(-dt * .5)); storm += ((env.sky === 'storm') - storm) * quick;
        if (still) { me.x ||= 0; eye.x = me.x - w * .4; pet.x = me.x + (boxed ? -30 : 27); pet.pose = 1; }
        else for (let i = 0; i < 2; i++) move(dt / 2, env);
        if (curtain && clock - curtain.from > curtain.close && !curtain.done) { const { to, start } = curtain; curtain.done = 1; if (to === 'home') { land = home; ground = saved.ground; Object.assign(me, saved.me); Object.assign(eye, saved.eye); pet.x = pet.free = me.x - 20; pet.own = 0; saved = null; } else if (to) { saved ||= { ground, me: { x: me.x, v: 0 }, eye: { x: eye.x, v: 0 } }; land = LANDS[to]; ground = land.room ? null : terrain(land, sharp); room = null; me.x = 0; eye.x = -w * .4; eye.v = land.speed || 0; pet.x = pet.free = -26; } if (curtain.into) { land = home = curtain.into; ground = room = left = null; leaves = 0; plays = []; on = null; } if (on && on.land !== land) { on = null; next = clock + some(...REST); } start?.(); }
        if (curtain && clock - curtain.from > curtain.close + curtain.open + .2) curtain = null;
        const were = plays.length; plays = plays.filter((play) => play === on || (play.land !== land ? play.land === home : roomy() ? clock - play.from < play.one.time + AFTER : play.from === null ? eye.x < play.at + 200 : eye.x < play.at + (play.one.trail || play.one.wide || 110) + 60 || clock - play.from < play.one.time));
        // What's left of a story indoors goes slowly: the last picture of it fades over the empty room
        if (roomy() && !still && plays.length < were && !curtain) { left = S.sheet(w * sharp, H * sharp); left.getContext('2d').drawImage(pen.canvas, 0, 0); leaves = 1; }
        draw(pen, env);
        if (leaves > 0) { leaves -= dt / 1.2; pen.save(); pen.setTransform(1, 0, 0, 1, 0, 0); pen.globalAlpha = ease(leaves); pen.drawImage(left, 0, 0); pen.restore(); if (leaves <= 0) left = null; }
        if (!still && !roomy()) { ground.ready(eye.x + w, eye.x + w + 260); if (land.vistas) for (const one of ground.ahead(eye.x + w / 2 + 330)) if (one.far.some((layer) => stage.ready(layer))) break; }  // what comes next is cut out before it's needed, one at a time
      }, go, face: () => ({ x: me.x - eye.x, y: land.floor - 20 }) };
    return api;
  }
  // Where two kinds of country meet the blocks of one stand between those of the other, fewer the further it is
  function seam(pen, x, a, b, seed) { const B = 8; for (let i = -9; i < 9; i++) { const p = .5 - Math.abs(i + .5) / 19, other = i < 0 ? b : a; if (chance(seed * 3 + i * 7) > p * 1.5 || !other?.top) continue; box(pen, x + i * B, 96.4, B + .2, 6.6, other.top[i & 1]); if (other.bits) for (let k = 0; k < 3; k++) box(pen, x + (i + k / 3) * B, 102.6, B / 3 + .1, 1 + Math.floor(chance(i * 5 + k + seed) * 3) * 1.3, other.top[i & 1]); } }
  // Snow on the ground and on the roofs of a piece of land
  function snowOn(pen, one, seed, land) { pen.fillStyle = '#eef2fa'; if (land.square) { for (let x = 0; x < one.long; x += 4) pen.fillRect(x, land.floor - 5 - (chance(seed + x) > .6 ? 1 : 0), 4.2, 3.4 + Math.floor(chance(x + seed * 3) * 3) * 1.2); for (const [x, y, w] of one.tops || []) for (let a = 0; a < w; a += 4) pen.fillRect(x + a, y - 1.6, 4.2, 2 + Math.floor(chance(a + y) * 3) * 1.1); } else { pen.beginPath(); pen.moveTo(0, land.floor + 1); pen.lineTo(0, land.floor - 8); for (let x = 0, n = Math.max(1, Math.round(one.long / 34)), s = one.long / n; x < one.long - 1; x += s) pen.quadraticCurveTo(x + s / 2, land.floor - 8.8 - chance(seed + x) * 2.4, x + s, land.floor - 8); pen.lineTo(one.long + 1, land.floor + 1); for (let n = Math.max(1, Math.round(one.long / 46)), s = one.long / n, x = one.long; x > 1; x -= s) pen.quadraticCurveTo(x - s / 2, land.floor + 1.6 + chance(x + seed) * 2.6, x - s, land.floor + 1); pen.fill(); for (const [x, y, w, slope = 0] of one.tops || []) { pen.save(); pen.translate(x, y); pen.rotate(slope); pen.beginPath(); pen.moveTo(-1, 1.6); pen.quadraticCurveTo(0, -2.6, 4, -2.4); pen.lineTo(w - 4, -2.4); pen.quadraticCurveTo(w, -2.6, w + 1, 1.6); for (let a = w; a > 0; a -= 7) pen.quadraticCurveTo(a - 3.5, 1.4 + chance(a + x) * 3, a - 7, 1); pen.fill(); pen.restore(); } } }
  return { LANDS, TALES, journey, fits };
})();
