'use strict';
// The small window on the world: the strip on the overview and the one in the actions window. This has what the time is and which weather there is, when
// it moves, and what a tap does. What's in it comes from journey.js: a walk that never ends, or a room while the server is off. It also plays what you see
// over the whole page when you do something (shows.js), and the few things there are to find.
//
// Nothing in the view comes from the server except the weather and the hour, and nothing in it reaches the server.
const ease = (x) => { const p = Math.max(0, Math.min(1, x)); return p * p * (3 - 2 * p); };

// ---------- over the whole page ----------

let playing = 0, leaving = 0;
for (const does of ['pointerdown', 'keydown', 'wheel']) document.addEventListener(does, () => { if (playing) leaving ||= performance.now(); }, { passive: true, capture: true });
function play(name, more) {
  const show = SHOWS[gameOf()][name], stage = $('eventsStage'), pen = stage.getContext('2d');
  cancelAnimationFrame(playing);
  if (calm.matches || !show || document.hidden) return;
  if (stage.showPopover) { if (stage.matches(':popover-open')) stage.hidePopover(); stage.showPopover(); } else stage.classList.add('on');
  const w = innerWidth, h = innerHeight, sharp = Math.min(1.5, window.devicePixelRatio || 1);  // sharper isn't seen while it moves, and this is easy on phones
  stage.width = w * sharp;
  stage.height = h * sharp;
  leaving = 0;
  const kept = show.set(w, h, more), time = kept.time || show.time, bangs = [...(show.bang || [])], options = { ...more, back: name === 'leave' };
  let began = 0;
  const frame = (now) => {
    began ||= now;
    const t = (now - began) / 1000;
    if (t >= time || leaving && now - leaving > 250) return endShow();
    pen.setTransform(sharp, 0, 0, sharp, 0, 0);
    pen.clearRect(0, 0, w, h);
    stage.style.opacity = Math.max(0, Math.min(1, t / .3, (time - t) / .7, leaving ? 1 - (now - leaving) / 250 : 1));
    show.draw(pen, w, h, t, kept, options);
    if (bangs.length && t >= bangs[0]) {
      bangs.shift();
      if (show.shake) {
        buzz([20, 30, 30]);
        moves($('events'), [0, -3, 2.5, -1.5, 0].map((x) => ({ transform: 'translate(' + x + 'px)' })), 260, null, 'linear');
      }
    }
    playing = requestAnimationFrame(frame);
  };
  playing = requestAnimationFrame(frame);
}
function endShow() {
  const stage = $('eventsStage');
  cancelAnimationFrame(playing);
  playing = 0;
  if (stage.hidePopover) { if (stage.matches(':popover-open')) stage.hidePopover(); } else stage.classList.remove('on');
  stage.width = stage.height = 1;  // gives its memory back
}

// ---------- what it's like out there ----------

// What it's like in the world now. The panel asks the game, so it also follows when the weather changes by itself.
// "sky" is rain, storm, snow or clear, and "hour" 0 to 24. '' and null are for when the game didn't say: then it's a quiet evening.
let sky = '', hour = null, month = null, asks = 0, waits = 0, askedAt = 0, skyOf = '';
// The game only tells the time now and then. In between, this sundial runs along at the game's own speed, so the sun and the moon glide. "hour" is what
// you see, and sundial.aim where it should be. A small difference is made up for slowly, by going a bit faster or slower. After a big one, when everyone
// slept or someone set the time, the sun travels there in a few seconds. It stands still when the game does.
const sundial = { aim: null, run: 0, moves: null, last: 0, trip: null };  // run: hours in the game for each second here
const apart = (from, to) => ((to - from) % 24 + 36) % 24 - 12;  // the shortest way between two times, in hours
function tick(now) {
  const passed = now - sundial.last, since = Math.max(0, passed);
  sundial.last = now;
  if (hour === null || sundial.aim === null || asleep()) return;
  const pace = sundial.moves ?? Boolean(last.players?.online) ? sundial.run : 0, before = Math.floor(hour * 12);
  sundial.aim = (sundial.aim + pace * since) % 24;
  if (since > 2) { hour = sundial.aim; sundial.trip = null; }  // nobody was looking
  else {
    const off = apart(hour, sundial.aim), ahead = (sundial.aim - hour + 24) % 24;
    if (sundial.trip && Math.abs(apart(sundial.trip.to, sundial.aim)) > 1) sundial.trip = null;  // it changed again on the way
    if (!sundial.trip && ahead > 1.5 && ahead < 22.5) sundial.trip = { from: hour, far: ahead, to: sundial.aim, at: now, takes: 2.4 + ahead / 8 };
    if (sundial.trip) {
      const { from, far, to, at, takes } = sundial.trip, p = (now - at) / takes;
      hour = (from + ease(p) * (far + apart(to, sundial.aim))) % 24;
      if (p >= 1) sundial.trip = null;
    } else { const step = pace * since + off * (1 - Math.exp(-since / 3)); hour = (hour + (pace ? Math.max(0, step) : step) + 24) % 24; }
  }
  if (Math.floor(hour * 12) !== before) sayOutside();
}
// How dark it is (0 to 1), how low the sun is, and the hour for the drawing. The days are longer in summer. In the drawing the sun always comes up at
// the same time, so the hour is stretched to fit. While the server is off it's always night.
function daylight() {
  if (last && asleep()) return { night: 1, low: 0, at: 23 };
  if (hour === null) return { night: 0, low: 1, at: 17.7 };  // the game didn't say: a quiet evening
  const half = month === null ? 6.5 : 6.1 + 1.3 * Math.cos((month - 5.7) / 6 * Math.PI), noon = month === null ? 12 : 13, up = noon - half, down = noon + half, UP = 5.8, DOWN = 18.8;
  const day = ease((hour - up + 1) / 2) * ease((down + 1 - hour) / 2), late = (hour - down + 24) % 24;
  return { night: 1 - day, low: Math.min(1, Math.max(4 * day * (1 - day), 1 - Math.abs(hour - up) / 1.6, 1 - Math.abs(hour - down) / 1.6)), at: hour > up && hour < down ? UP + (hour - up) / (half * 2) * (DOWN - UP) : (DOWN + late / (24 - half * 2) * (24 - DOWN + UP)) % 24 };
}
const outdoors = () => { const { night, low, at } = daylight(), today = season(); return { hour: at, sky, light: { night, low, morning: hour !== null && hour < 12 }, days: today ? [today] : [] }; };
// Special days, by the date where you are
function season(day = new Date()) {
  const at = (day.getMonth() + 1) * 100 + day.getDate();
  return at >= 1218 && at <= 1226 ? 'christmas' : at === 1231 || at === 101 ? 'newyear' : at >= 1025 && at <= 1031 ? 'halloween' : '';
}
// Which stories could happen now: by the weather, by the hour, and a few by the date
function possible(place) { const { sky: weather, light, days } = outdoors(); return Journey.TALES[place].filter((one) => !one.hidden && Journey.fits(one, weather, light, days)); }
// The last few of each place, also the next time the page opens. Otherwise each visit could start with the same one.
let played = null;
function lately(place) {
  try { played ||= JSON.parse(localStorage.getItem('scenes')); } catch { }
  if (!played || typeof played !== 'object') played = {};
  return Array.isArray(played[place]) ? played[place] : (played[place] = []);
}
function keepLately() { try { localStorage.setItem('scenes', JSON.stringify(played)); } catch { } }

// ---------- the view ----------

const TALL = 112;  // how high the drawing is, in its own measure
const panes = {};  // the views that are there, by canvas: the strip on the overview and the one in the window
// Both show the same walk, so what plays on the overview goes on in the window. There's one at a time, and it's a new one for another server or place.
let world = null;
function worldFor(w, sharp) {
  const of = current + ' ' + placeOf();
  if (world?.of !== of) world = { of, last: lately(placeOf()).at(-1), walk: Journey.journey(placeOf(), w, sharp, { memory: lately(placeOf()) }) };
  return world;
}
// Is that view on the screen, with a server that's on or in its sleep? If not it doesn't move and nothing is asked.
const inSight = (id) => !document.hidden && (id === 'eventsView' ? $('events').open : (eventful() || asleep()) && view === 'main' && !$('events').open && panes[id]?.near !== false);
function lookOutside(id) {
  const canvas = $(id), zoom = (canvas.clientHeight || 136) / TALL, w = Math.round((canvas.clientWidth || 500) / zoom), sharp = Math.min(2, window.devicePixelRatio || 1) * zoom;
  const sheet = () => Object.assign(document.createElement('canvas'), { width: w * sharp, height: TALL * sharp }), before = sheet(), changes = panes[id] && panes[id].place !== placeOf();
  if (changes) before.getContext('2d').drawImage(canvas, 0, 0, before.width, before.height);  // the server went on or off: one place fades into the other
  Object.assign(canvas, { width: w * sharp, height: TALL * sharp });
  const pen = canvas.getContext('2d'), here = worldFor(w, sharp), mine = { place: placeOf(), walk: here.walk, wide: canvas.clientWidth, near: panes[id]?.near }, touched = [];
  let since = -1e6, faded = changes ? 0 : 1, gazing = 0, cost = 4;
  panes[id] = mine;
  mine.fade = () => { const old = before.getContext('2d'); old.clearRect(0, 0, before.width, before.height); old.drawImage(canvas, 0, 0); faded = 0; };
  const paintIt = (now) => {
    if (!calm.matches) tick(now / 1000);
    here.walk.fit(w, sharp);
    pen.setTransform(sharp, 0, 0, sharp, 0, 0);
    here.walk.over = touched.length ? (ink) => { for (const one of touched) one.draw(ink, now / 1000 - one.from); } : null;
    here.walk.paint(pen, now / 1000, outdoors(), calm.matches);
    while (touched.length && now / 1000 - touched[0].from > 4) touched.shift();
    if (faded < 1) {
      faded = calm.matches ? 1 : faded + Math.min(.05, (now - since) / 1000);
      pen.save(); pen.setTransform(1, 0, 0, 1, 0, 0); pen.globalAlpha = 1 - ease(faded); pen.drawImage(before, 0, 0); pen.restore();
    }
    const newest = lately(mine.place).at(-1);
    if (newest !== here.last) { here.last = newest; keepLately(); }
    since = now;
  };
  const frame = (now) => {
    gazing = 0;
    if (panes[id] !== mine || !inSight(id)) return;
    if (now - since > (cost > 11 ? 30 : 13)) { const began = performance.now(); paintIt(now); cost += (performance.now() - began - cost) * .04; }  // as smooth as the screen, and half of that where drawing takes long
    gazing = requestAnimationFrame(frame);
  };
  mine.go = () => { if (!gazing && !calm.matches && inSight(id)) gazing = requestAnimationFrame(frame); };
  mine.start = (story) => here.walk.start(story);
  // A tap: on our friend, on who goes along, or anywhere else
  mine.press = (event) => {
    if (calm.matches) return;
    const box = canvas.getBoundingClientRect(), x = (event.clientX - box.left) / box.width * w, y = (event.clientY - box.top) / box.height * TALL, from = performance.now() / 1000, what = touch(here.walk, x, y);
    if (what && touched.length < 6) touched.push({ from, draw: what });
  };
  mine.show = () => paintIt(25000);  // with "reduce motion" on it only draws again when something changes
  paintIt(calm.matches ? 25000 : performance.now());
  mine.go();
}
// The strip on the overview, and the button that opens the actions.
function drawStrip() {
  const strip = $('eventsOpen'), there = Boolean(last && EVENTS[gameOf()] && last.can?.includes('events') && acts());
  strip.hidden = !there;
  if (!there) { delete panes.overView; return; }
  strip.disabled = !eventful() && !asleep();
  if (skyOf !== current) { skyOf = current; sky = ''; hour = month = null; waits = askedAt = 0; delete panes.overView; }
  for (const id of ['overView', 'eventsView']) if (panes[id] && panes[id].place !== placeOf()) { sky = ''; hour = month = null; waits = askedAt = 0; lookOutside(id); }
  sayOutside();
  if (!panes.overView || $('overView').clientWidth && panes.overView.wide !== $('overView').clientWidth) lookOutside('overView');
  wake();
}
// Moves again, and asks again if that's a while ago
function wake() {
  panes.overView?.go();
  if (eventful() && inSight('overView') && Date.now() - askedAt > 20000) askOutside();
}
// Something is different out there, or the game said what time it is
function nowOutside(weather, time, date = month) {
  if (weather === 'rain' && sky === 'snow' && gameOf() === 'minecraft') weather = 'snow';  // the rain that looked like snow stays that way
  const jump = weather !== sky || (time === null) !== (hour === null), atOnce = calm.matches || time === null || hour === null;
  sundial.aim = time;
  if (!jump && date === month && !(atOnce && Math.abs(time - hour) >= .05)) return;
  if ((time === null) !== (hour === null)) for (const pane of Object.values(panes)) pane.fade();  // the weather comes and goes by itself in there
  sky = weather; month = date;
  if (atOnce) { hour = time; sundial.trip = null; }
  if (calm.matches) for (const pane of Object.values(panes)) pane.show();
  sayOutside();
}
const CLOCK = (time) => { const all = Math.floor(time * 60 / 5) * 5 % 1440, hours = Math.floor(all / 60); return (hours % 12 || 12) + ':' + String(all % 60).padStart(2, '0') + (hours < 12 ? ' am' : ' pm'); };
function sayOutside() {
  const words = [{ rain: 'raining', storm: 'a storm', snow: 'snowing', clear: 'clear sky' }[sky], hour !== null && CLOCK(hour)].filter(Boolean).join(', ');
  const now = eventful() ? words : { offline: 'the server is off', starting: 'waking up', stopping: 'going to sleep', restoring: 'putting a backup back' }[last.status] || '';
  setText('eventsNow', now);
  setText('overNow', now);
}
// Asks the game, while you can see it. After you changed something, what you did counts until the game has had time to do it. On the overview it's
// only a glance: that never makes the game save, so there the time since its last save is added.
async function askOutside() {
  clearTimeout(asks);
  const id = current, open = $('events').open;
  let soon = false;
  askedAt = Date.now();
  if (!document.hidden) try {
    const found = await api('/api/' + id + '/outside' + (open ? '' : '?glance=1'));
    if (id !== current || !eventful()) return;
    soon = !found.fresh;
    if (found.fresh || Date.now() > waits) {
      sundial.run = found.day ? 24 / found.day : 0; sundial.moves = found.moves ?? null;
      const more = sundial.moves ?? Boolean(last.players?.online) ? (found.ago || 0) * sundial.run : 0;
      nowOutside(found.weather || '', (found.hour ?? null) === null ? null : (found.hour + more) % 24, found.month);
    }
  } catch (error) { if (error.status === 401 && open) return eventFailed(error); }
  if (id === current && $('events').open) { clearTimeout(asks); asks = setTimeout(askOutside, soon ? 3000 : 10000); }
}

// ---------- things to find ----------

// They only draw something, on this screen: nothing goes to the server.
// A tap in the view gives back what to draw there: our friend waves, the dog or the cat gets a heart, and the sky has a falling star by night and birds
// by day. Indoors a bit of dust comes down.
function touch(walk, x, y) {
  const { me, pet, land, name } = walk, { css, poly, box, over, span, chance } = Stage, square = name.startsWith('minecraft'), out = !land.room, hits = (who, tall) => out && !land.empty && Math.abs(who.x - at(x)) < 16 && y > land.floor - tall;
  function at(a) { return a - walk.face().x + me.x; }
  if (hits(pet, 30) && !(hits(me, 52) && Math.abs(me.x - at(x)) < Math.abs(pet.x - at(x)))) {
    return (ink, t) => { const p = t / 1.7, a = pet.x - me.x + walk.face().x + Math.sin(t * 4) * 3, b = land.floor - 30 - ease(p) * 26, s = Math.min(1, t * 5); if (p >= 1) return;
      ink.save(); ink.globalAlpha = 1 - span(p, .65, 1); ink.translate(a, b); ink.scale(s, s); ink.rotate(Math.sin(t * 5) * .14);
      for (const [d, color] of [[.8, 'rgba(20,8,20,.4)'], [-.5, '#ffd7c4'], [0, '#e2574c']]) { if (square) for (const [c, r, l] of [[-4, -4, 3], [1, -4, 3], [-5, -2, 10], [-4, 0, 8], [-2.5, 2, 5], [-1, 4, 2]]) box(ink, c + d, r + d, l, 2.2, color); else { ink.fillStyle = color; ink.beginPath(); ink.moveTo(d, 5 + d); ink.bezierCurveTo(-9 + d, -1 + d, -5 + d, -8 + d, d, -3 + d); ink.bezierCurveTo(5 + d, -8 + d, 9 + d, -1 + d, d, 5 + d); ink.fill(); } }
      ink.restore(); };
  }
  if (hits(me, 54)) { walk.poke(); return null; }
  if (!out) return (ink, t) => { for (let i = 0; i < 12; i++) { const own = chance(i + Math.floor(x)), p = t / (1.4 + own); if (p >= 1) continue; ink.fillStyle = css('#e9dcc4', .5 * (1 - p)); const a = x + (chance(i * 3 + 1) - .5) * 14 + Math.sin(t * 2 + i) * 2, b = y + p * p * (18 + own * 30), r = .5 + own * .7; ink.fillRect(a, b, r * 1.6, r * 1.6); } };
  if (y > 58 || land.sheltered || sky && sky !== 'clear') return null;
  if (daylight().night > .6) return (ink, t) => {  // a star falls, with a tail of paper ribbon
    const p = t / 1.5; if (p >= 1) return;
    const far = (q) => [x - 74 * q, y + 34 * q + 10 * q * q], [a, b] = far(p), strong = Math.min(1, t * 6) * (1 - span(p, .6, 1));
    ink.save(); ink.globalAlpha = strong;
    for (const [wide, color] of [[2.6, 'rgba(255,196,110,.35)'], [1.2, 'rgba(255,240,206,.8)']]) { const back = far(Math.max(0, p - .42)); const tail = ink.createLinearGradient(...back, a, b); tail.addColorStop(0, 'rgba(255,214,150,0)'); tail.addColorStop(1, color); ink.strokeStyle = tail; ink.lineWidth = wide; ink.beginPath(); for (let q = Math.max(0, p - .42), first = 1; q <= p; q += .03) { ink[first ? 'moveTo' : 'lineTo'](...far(q)); first = 0; } ink.lineTo(a, b); ink.stroke(); }
    const shine = ink.createRadialGradient(a, b, 0, a, b, 20); shine.addColorStop(0, 'rgba(255,226,160,.5)'); shine.addColorStop(1, 'rgba(255,226,160,0)'); ink.fillStyle = shine; ink.fillRect(a - 20, b - 20, 40, 40);
    ink.translate(a, b); ink.rotate(square ? 0 : -t * 2.4);
    for (const [d, color] of [[.7, 'rgba(10,8,20,.4)'], [0, '#ffe3a0']]) if (square) { box(ink, -1.4 + d, -4.2 + d, 2.8, 8.4, color); box(ink, -4.2 + d, -1.4 + d, 8.4, 2.8, color); box(ink, -2.7 + d, -2.7 + d, 5.4, 5.4, color); } else poly(ink, Array.from({ length: 10 }, (_, i) => { const r = i % 2 ? 2 : 4.8, c = i * Math.PI / 5 - Math.PI / 2; return [Math.cos(c) * r + d, Math.sin(c) * r + d]; }), color);
    ink.restore();
  };
  return (ink, t) => { for (let i = 0; i < 5; i++) {  // birds, folded from paper
    const own = chance(i + 4), s = t - i * .09; if (s < 0 || s > 3.4) continue;
    const a = x + (i - 2) * 7 + s * (24 + own * 13), b = y + (chance(i + 20) - .5) * 14 - s * (7 + own * 12) + Math.sin(s * 3 + i) * 1.6, flap = Math.sin(s * 13 + i * 2) * 5, size = Math.min(1, s * 5) * (.8 + own * .35), fur = ['#f6efe0', '#ff9a4a', '#f6efe0', '#f0c25a', '#9ecbe0'][i];
    ink.save(); ink.globalAlpha = 1 - span(s, 2.5, 3.4); ink.translate(a, b); ink.scale(size, size);
    if (square) { box(ink, -4, -1.5, 7, 3.2, fur); box(ink, 2.4, -3.4, 3.4, 3.4, fur); box(ink, 5.6, -2.2, 1.6, 1.3, '#4a3a34'); box(ink, -2.4, flap > 0 ? -1.5 - flap : -.6, 3.6, Math.abs(flap) + 1, Stage.shade(fur, -.22)); }
    else { poly(ink, [[-7, -1], [0, -1.6], [6.6, -2.6], [1, 1.8]], fur); poly(ink, [[-2.6, -1.2], [2.6, -1.4], [-2, -1.4 - flap * 1.5]], Stage.shade(fur, -.18)); poly(ink, [[-1, -1.2], [2.6, -1.4], [-.6, -1.4 - flap * 1.5]], Stage.shade(fur, .1)); }
    ink.restore(); } };
}
// A little march, along the bottom of the page
let parading = false;
function parade(ids) {
  if (parading || calm.matches) return;
  const canvas = make('canvas', 'parade'), w = innerWidth, h = 170, sharp = Math.min(2, window.devicePixelRatio || 1), one = Stage.marches(ids[last && gameOf() === 'minecraft' ? 1 : 0], w, h), pen = canvas.getContext('2d'), from = performance.now();
  Object.assign(canvas, { width: w * sharp, height: h * sharp }); canvas.setAttribute('aria-hidden', 'true');
  document.body.append(canvas); parading = true;
  const frame = (now) => {
    const t = Math.max(0, (now - from) / 1000);
    if (t > one.time || innerWidth !== w) { canvas.remove(); parading = false; return; }
    pen.setTransform(sharp, 0, 0, sharp, 0, 0);
    canvas.style.opacity = Math.min(1, (one.time - t) * 2);
    one.draw(pen, t);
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
  if (season() === 'christmas') { const hat = make('span', 'xmas'); hat.setAttribute('aria-hidden', 'true'); hat.innerHTML = '<svg viewBox="0 0 24 20"><path fill="#ff8d74" d="M3.500 15.600C4.500 7.500 2.600 5.500 1 7 5.600-.6 16.600.5 19.600 15.600z"/><path fill="#c73a2c" d="M4.200 16C5.200 8.300 3.300 6.300 1.700 7.800 6.200.3 17.200 1.300 20.200 16z"/><path fill="#9c2a22" d="M9.500 3.400C14 5 16.600 9.600 17.200 16h3C18 6.300 14 3 9.500 3.400z"/><path fill="#fffaf0" d="M2.200 14.800l2-1 2.200.6 2.200-.8 2.200.8 2.200-.8 2.200.8 2.200-.6 2.400.8 1.400-.2.600 4.200-2 .8-2.400-.4-2.200.6-2.200-.6-2.200.6-2.200-.6-2.200.6-2.200-.6-1.800.2z"/><path fill="#ddd3c4" d="M2 18.200l20-.2-.200.900-2 .8-2.400-.4-2.200.6-2.200-.6-2.200.6-2.200-.6-2.200.6-2.200-.6-1.800.2z"/><path fill="#fffaf0" d="M2.600 5.500l1.500.7 1 1.400-.4 1.600-1.400 1-1.700-.2-1.200-1.200.1-1.700z"/></svg>'; $('logo').append(hat); }
}
