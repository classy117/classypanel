'use strict';
// Pressing the logo types the name it stands for, once: "classy", the "c" turns into the "p" of "panel", and then "classypanel".
// It ends as the logo it was. The same as brand/name.html does for videos. It's drawn on a canvas that is cleared for every frame,
// so nothing of the cursor can stay behind on the screen, and it's sharp on every screen.
//
// Everything follows from one clock: the letters, the turns, and what makes room: the computer's name and the tabs. So they can't get out of step,
// and when the clock waits, all of it waits. It does that while a finger is on the tabs, so what you press stays under your finger.
{
  // In the units of mark.svg: the "c" is a ring around (28.3, 32), and 1.752925 of them are a pixel.
  const WHITE = '#efeeea', ORANGE = '#ff8a2a', R = 12.54, X = 28.3, Y = 32, LEFT = 10.7704, UNIT = 1.752925, REST = 36.79, WIDE = 16.45, TALL = 21.45, FOOT = 39.55, THICK = 9.98;
  const CURL = Math.PI / 2 - (THICK + 3.5) / R;  // where the curled cursor starts on the ring: after the end of the "c", with the gap of the logo
  const ROOM = 8, LONG = 236, SIZE = .6;  // pixels around the drawing, how long it is, and how big the name is next to the logo

  // How far each letter goes to the left and right of its middle, if those sides are round, because round sides stand closer
  // together, and its shape. They are the ones from brand/letters.py, with fewer points.
  const LETTERS = {
    a: [-17.53, 17.53, 1, 0, 'M17.5-0.4L17.4-2.1L17.1-3.8L16.6-5.5L16-7.1L15.3-8.6L14.3-10.1L13.3-11.5L12.1-12.7L10.8-13.8L9.4-14.8L7.9-15.7L6.3-16.4L4.7-16.9L3-17.3L1.3-17.5L-0.4-17.5L-2.1-17.4L-3.8-17.1L-5.5-16.6L-7.1-16L-8.6-15.3L-10.1-14.3L-11.5-13.3L-12.7-12.1L-13.8-10.8L-14.8-9.4L-15.7-7.9L-16.4-6.3L-16.9-4.7L-17.3-3L-17.5-1.3L-17.5 0.4L-17.3 2.8L-16.8 4.9L-16 7.1L-15 9L-13.7 11L-12.2 12.5L-10.6 14L-8.6 15.3L-7.1 16L-5.3 16.7L-3.6 17.1L-1.9 17.4L-0.2 17.5L12.7 17.5L13.4 17.5L14.2 17.2L15 16.9L15.6 16.5L16.2 15.9L16.7 15.3L17.1 14.7L17.3 13.9L17.5 13.2L17.5 12.5ZM7.5 0.2L7.4 1.7L6.9 3.1L6.2 4.3L5.2 5.5L4 6.4L2.7 7L1.3 7.4L-0.2 7.5L-1.7 7.4L-3.1 6.9L-4.3 6.2L-5.5 5.2L-6.4 4L-7 2.7L-7.4 1.3L-7.5-0.2L-7.4-1.7L-6.9-3.1L-6.2-4.3L-5.2-5.5L-4-6.4L-2.7-7L-1.3-7.4L0.2-7.5L1.7-7.4L3.1-6.9L4.3-6.2L5.5-5.2L6.4-4L7-2.7L7.4-1.3Z'],
    e: [-17.53, 17.53, 1, 1, 'M-7.7 5.6L-7.9 5.1L-7.8 4.6L-7.5 4.2L-7 4L15.1 4L15.8 3.9L16.5 3.5L16.8 3.2L17.1 2.9L17.3 2.4L17.4 2L17.5 0.8L17.5-0.4L17.5-1.5L17.3-2.8L16.8-4.9L16.2-6.7L15.3-8.5L14.1-10.4L13.1-11.7L11.9-12.9L10.5-14L9.1-15L7.6-15.8L6-16.5L4.4-17L2.7-17.3L1-17.5L-0.7-17.5L-2.5-17.4L-4.1-17L-5.8-16.5L-7.4-15.9L-8.9-15.1L-10.4-14.1L-11.5-13.2L-12.6-12.2L-13.6-11.1L-14.4-9.9L-15.2-8.7L-15.9-7.4L-16.5-6L-16.9-4.6L-17.2-3.2L-17.4-1.7L-17.5-0.3L-17.5 1.3L-17.3 2.7L-17 4.1L-16.6 5.5L-16.1 6.9L-15.5 8.3L-14.6 9.7L-13.7 10.9L-12.7 12.1L-11.7 13.1L-10.5 14L-9.1 15L-7.9 15.7L-6.3 16.4L-4.7 16.9L-3 17.3L-1.3 17.5L0.1 17.5L1 17.4L1.9 17L2.8 16.4L3.3 15.8L3.7 15.1L3.9 14.4L4 13.6L3.9 12.8L3.7 12.1L3.4 11.4L2.9 10.7L2.1 10.1L1.2 9.7L0.5 9.6L-0.9 9.5L-2.1 9.3L-3.1 9L-4.2 8.6L-5.3 7.9L-6.2 7.2L-7 6.5ZM-6.9-4L-7.3-4.1L-7.7-4.4L-7.9-4.8L-7.9-5.2L-7.8-5.5L-7.4-6L-6.3-7.2L-5-8.1L-3.7-8.8L-2.2-9.3L-0.7-9.5L0.6-9.5L1.9-9.3L3.1-9L4.3-8.5L5.5-7.8L6.6-6.9L7.7-5.6L7.9-5.1L7.9-4.7L7.7-4.4L7.4-4.1L7-4Z'],
    l: [-4.99, 4.99, 0, 0, 'M0-33L-1-32.9L-1.9-32.6L-2.8-32.1L-3.5-31.5L-4.1-30.8L-4.6-29.9L-4.9-29L-5-28L-5 13L-4.8 14L-4.5 14.7L-4 15.5L-3.4 16.2L-2.6 16.8L-1.9 17.2L-1 17.4L0 17.5L1 17.4L1.9 17.2L2.8 16.7L3.5 16.1L4.1 15.3L4.6 14.4L4.9 13.5L5 12.5L5-28.5L4.8-29.2L4.5-30.1L4-31L3.4-31.7L2.6-32.3L1.7-32.7L1-32.9Z'],
    n: [-16.59, 16.59, 0, 0, 'M-12.1-12L-13-10.9L-13.7-9.9L-14.4-8.6L-15.1-7.3L-15.6-5.9L-16-4.5L-16.3-3L-16.5-1.8L-16.6 0L-16.6 13L-16.4 14L-16.1 14.7L-15.7 15.3L-15.1 16.1L-14.2 16.8L-13.3 17.2L-12.1 17.5L-11.1 17.5L-9.9 17.2L-9 16.8L-8.1 16.1L-7.5 15.3L-7.1 14.7L-6.8 14L-6.6 12.8L-6.6-0.2L-6.5-1.5L-6.2-2.6L-5.7-3.7L-5.2-4.6L-4.5-5.5L-3.7-6.2L-2.9-6.8L-1.9-7.2L-1-7.5L0-7.5L1-7.5L1.9-7.2L2.9-6.8L3.7-6.2L4.5-5.5L5.2-4.6L5.7-3.7L6.2-2.6L6.5-1.5L6.6-0.2L6.6 12.8L6.8 14L7.1 14.7L7.5 15.3L8.1 16.1L9 16.8L10.2 17.3L11.1 17.5L12.1 17.5L13.3 17.2L14.2 16.8L15.1 16.1L15.7 15.3L16.2 14.4L16.4 13.8L16.6 12.8L16.6-0L16.4-2.4L16.2-3.9L15.8-5.3L15.4-6.5L14.8-7.8L14.2-9.1L13.4-10.4L12.5-11.6L11.5-12.6L10.2-13.8L8.8-14.8L7.6-15.6L6.1-16.3L4.5-16.9L2.8-17.3L1.2-17.5L-0.5-17.5L-2.2-17.4L-3.9-17L-5.3-16.6L-6.9-16L-8.1-15.3L-9.5-14.3L-10.9-13.2Z'],
    p: [-17.53, 17.53, 0, 1, 'M-7.5 17.9L-7.5 17.4L-7.2 17L-6.8 16.6L-6.3 16.5L-5.8 16.5L-4.3 17L-2.6 17.3L-0.9 17.5L0.6 17.5L2.4 17.4L4.1 17.1L5.7 16.6L7.3 15.9L8.8 15.1L10.1 14.3L11.4 13.3L12.5 12.2L13.7 11L14.6 9.7L15.5 8.3L16.1 6.9L16.7 5.3L17.2 3.6L17.4 1.9L17.5 0.2L17.5-1.5L17.2-3.2L16.8-4.9L16.3-6.5L15.6-8.1L14.7-9.6L13.7-11L12.5-12.2L11.3-13.4L9.9-14.5L8.4-15.4L6.9-16.1L5.3-16.7L3.6-17.2L1.9-17.4L0.2-17.5L-1.5-17.5L-3.2-17.2L-4.9-16.8L-6.5-16.3L-8.1-15.6L-9.6-14.7L-11-13.7L-12.2-12.5L-13.4-11.3L-14.5-9.9L-15.4-8.4L-16.1-6.9L-16.7-5.3L-17.1-3.8L-17.4-2.4L-17.5-0.9L-17.5 25L-17.4 26.1L-16.9 27.3L-16.4 28.1L-15.5 29L-14.7 29.5L-13.7 29.8L-12.8 29.9L-11.8 29.9L-10.8 29.6L-10 29.2L-9.2 28.6L-8.5 27.9L-8.1 27.3L-7.8 26.6L-7.6 25.4ZM7.5 0.2L7.4 1.6L6.9 3.1L6.2 4.3L5.2 5.5L4 6.4L2.7 7L1.3 7.4L-0.2 7.5L-1.6 7.4L-3.1 6.9L-4.3 6.2L-5.5 5.2L-6.4 4L-7 2.7L-7.4 1.3L-7.5-0.2L-7.4-1.6L-6.9-3.1L-6.2-4.3L-5.2-5.5L-4-6.4L-2.7-7L-1.3-7.4L0.2-7.5L1.6-7.4L3.1-6.9L4.3-6.2L5.5-5.2L6.4-4L7-2.7L7.4-1.3Z'],
    s: [-13.43, 14.33, 1, 1, 'M-9.4-14.8L-10.7-13.7L-11.9-12.3L-12.6-10.8L-13.2-9.3L-13.4-7.7L-13.4-6.7L-13.3-5.7L-13-4.1L-12.3-2.6L-11.6-1.6L-10.8-0.7L-10.1-0L-9 0.7L-7.6 1.6L-5.7 2.4L2.3 5.5L2.7 5.8L3 6.2L3.2 6.8L3.3 7.3L3.1 7.9L2.8 8.4L2.3 8.8L1.7 9L0 9.1L-9.2 9.1L-10 9.3L-11 9.6L-11.7 10.1L-12.3 10.7L-12.7 11.4L-13 12.1L-13.2 13.1L-13.2 13.9L-13 14.7L-12.6 15.5L-12 16.3L-11.4 16.8L-10.6 17.2L-9.6 17.5L-9 17.5L0.1 17.5L2.9 17.3L5.3 16.9L6.4 16.6L7.6 16.1L9.3 15.2L10.8 14.2L12 12.9L13 11.5L13.4 10.7L13.8 9.8L14.2 8.1L14.3 7.1L14.3 6.2L14.1 4.5L13.7 2.9L13 1.5L12.3 0.5L11.4-0.4L10.4-1.3L9-2.2L7.4-3.1L5.5-3.9L1.2-5.6L0.8-6L0.5-6.4L0.4-6.8L0.3-7.4L0.5-7.9L0.8-8.5L1.2-8.9L1.8-9.1L2.2-9.1L8.6-9.1L9.6-9.4L10.2-9.6L10.7-9.9L11.2-10.4L11.7-11L12.1-11.7L12.3-12.5L12.4-13.3L12.4-14L12.1-14.8L11.8-15.5L11.2-16.3L10.6-16.8L9.8-17.2L8.8-17.5L8.2-17.5L-0.6-17.5L-3.1-17.3L-5.4-16.8L-6.5-16.4L-7.5-16L-8.6-15.3Z'],
    y: [-16.79, 16.79, 1, 1, 'M-12-17.5L-13-17.4L-14.1-16.9L-15-16.4L-15.7-15.7L-16.3-14.7L-16.6-13.7L-16.8-12.8L-16.7-11.6L-16.4-10.6L-15.9-9.8L-3.4 7.9L-3.2 8.3L-3.1 8.8L-3.2 9.4L-9.2 23.1L-9.5 24L-9.6 24.9L-9.5 25.9L-9.1 27.1L-8.6 27.9L-7.8 28.8L-6.9 29.4L-5.8 29.8L-4.8 29.9L-3.6 29.8L-2.5 29.5L-1.4 28.8L-0.6 27.9L-0.1 27.1L16.4-10.6L16.6-11.3L16.8-12L16.8-12.8L16.7-13.5L16.3-14.7L15.7-15.7L14.8-16.5L13.7-17.1L12.6-17.5L11.3-17.5L10.1-17.2L9-16.7L8.1-15.9L7.4-14.9L2.8-4.4L2.5-4.1L2.2-3.9L1.7-3.7L1.2-3.7L0.7-3.9L0.2-4.3L-7.8-15.5L-8.3-16.1L-9-16.7L-9.9-17.2L-11-17.5Z'],
  };

  // Where each letter's middle is, after the "c" or the "p" of the logo, and where the cursor goes after them.
  const layout = (text, stem) => {
    let end = stem ? X + 17.53 : 41.01, before = 1;
    const places = [...text].map((name) => {
      const [left, right, roundLeft, roundRight] = LETTERS[name], middle = end + 6.8 - 1.2 * (before + roundLeft) - left;
      end = middle + right;
      before = roundRight;
      return [name, middle];
    });
    return { places, cursor: text ? end + 4 : REST };
  };
  const length = (text, stem) => (layout(text, stem).cursor + WIDE - LEFT) / UNIT;

  // What a browser's cubic-bezier() gives.
  const ease = (a, b, c, d, x) => {
    const at = (p, q, t) => 3 * p * t * (1 - t) ** 2 + 3 * q * t * t * (1 - t) + t ** 3;
    let low = 0, high = 1;
    for (let k = 0; k < 20; k++) { const t = (low + high) / 2; if (at(a, c, t) < x) low = t; else high = t; }
    return at(b, d, low);
  };
  const OUT = [.2, .8, .3, 1], BOTH = [.5, 0, .2, 1], SPIN = [.6, 0, .1, 1], FLY = [.1, .5, .4, 1], HALT = [.08, .7, .03, 1];  // SPIN: the same as the turns. HALT: quick, then a long, soft end

  // How much of the name fits, with the computer's name (phones don't show it) and every tab still whole and in reach. On a phone it
  // gets a bit smaller for that, and what's after the tabs always fades out of the way while it plays.
  function measure() {
    const box = (node) => node.getBoundingClientRect(), header = $('logo').parentNode, logo = box($('logo')), host = box($('host')), last = [...$('tabs').children].filter((tab) => tab.offsetWidth).pop(), tabs = box(last || $('tabs')), out = box($('logout')), arrow = $('rowOpen').offsetWidth ? box($('rowOpen')).right - tabs.right : 0;  // the arrow belongs to the tabs, and moves with them
    const beside = (other) => other.top < logo.bottom && other.bottom > logo.top, row = beside(tabs), named = getComputedStyle($('host')).position !== 'absolute', gap = named ? 12 : 8;
    const start = logo.left + parseFloat(getComputedStyle($('logo')).paddingLeft), edge = box(header).right - parseFloat(getComputedStyle(header).paddingRight) - 1;
    const next = named ? host.left : box($('tabs')).left, width = (row ? tabs.right : Math.max(logo.right, next)) - next + gap;  // of what has to move
    const whole = length('lassypanel', 0);
    const till = beside(out) ? out.left - gap : edge, stays = named && till - start - width - arrow >= whole * SIZE, fit = stays ? till - start - width - arrow : edge - start - width;
    return { size: Math.max(.4, Math.min(SIZE, fit / whole)), has: row || named ? next - start - gap : Infinity, stays, row };  // has: the room there already is
  }

  // What happens when. A step is [second, what changes]. A move is [what, second, how long, to, how].
  function script(fits, still) {
    const steps = [], moves = [], turns = [], felt = [0];
    let now = 0;
    const set = (change) => steps.push([now, change]), wait = (time) => { now += time; }, move = (what, long, to, how = OUT, late = 0) => moves.push([what, now + late, still ? 0 : long, to, how]);
    const blink = () => { wait(.34); set({ lit: 0 }); wait(.3); set({ lit: 1 }); };
    const type = (text, beats) => { for (let k = 1; k <= text.length; k++) { set({ text: text.slice(0, k), lit: 1 }); wait(beats[(k - 1) % beats.length]); } };
    const erase = (text, beat, keep = '') => { for (let k = text.length - 1; k >= 0; k--) { set({ text: keep + text.slice(0, k) }); wait(beat); } };
    const aside = () => { if (!fits.stays) move('out', .15, 0); };
    set({ text: '', lit: 1, stem: 0 });
    if (still) {  // for who asks for less motion, the whole name is just there for a moment
      aside(); move('size', 0, fits.size);
      set({ text: 'lassypanel' }); wait(2.5);
      return { steps, moves, turns, felt, length: now, room: () => Math.max(0, length('lassypanel', 0) * fits.size - fits.has) };
    }
    // it gets smaller with a spin of the "c", the cursor out on the way, like when it turns into a "p". at the end the same, back to its size
    const spin = (size) => { set({ lit: 0 }); turns.push([now, 0, 360, 218, 218]); move('size', .48, size, SPIN, .12); wait(.66); set({ lit: 1 }); };
    aside(); spin(fits.size); wait(.12);
    type('lassy', [.12, .08, .1, .07, .08]); blink(); wait(.32);
    erase('lassy', .045); wait(.1);
    // the "c" becomes a "p": the cursor goes out, the turn, and it's back as the stem. then straight on to the "a", with the cursor behind it
    set({ lit: 0 }); turns.push([now, 0, 90, 218, 266]); wait(.5);
    set({ stem: 1 }); felt.push(now); wait(.17);
    type('anel', [.11, .08, .1, .08]); blink(); wait(.32);
    erase('nel', .045, 'a'); set({ text: '', lit: 0 }); wait(.12);
    set({ stem: 0 }); turns.push([now, 90, 360, 266, 218]); wait(.6);
    set({ lit: 1 }); felt.push(now); wait(.3);
    type('lassypanel', [.09, .07, .08, .06, .08, .1, .07, .07, .06, .08]); blink(); blink(); wait(.34);
    // it backspaces as usual, and the cursor doesn't stop: with the same speed it curls up onto the ring, as if it were part of the "c". that
    // knocks the "c" into a spin, that makes it its old size, and near the end the cursor unfolds flat again, in its place
    erase('lassypanel', .035);
    move('curl', .2, 1, FLY); wait(.04);
    // the knock is quick, and then it slows down bit by bit until it stands still
    felt.push(now); turns.push([now, 0, 360, 218, 218, 0, 1.2, HALT]); move('size', 1, 1, HALT); move('out', .2, 1, OUT, .2);
    wait(.38); move('curl', .34, 0, BOTH); wait(.82);
    // and it blinks three times, a little slower than while typing, like the cursor of a computer, before it holds still
    for (let i = 0; i < 3; i++) { wait(.4); set({ lit: 0 }); wait(.36); set({ lit: 1 }); }
    wait(.2);
    return { steps, moves, turns, felt, length: now, room: follow(steps, now, fits) };
  }

  // What follows the name goes along with it, letter by letter, both when it's typed and when it's erased. It knows what comes: at
  // every moment it takes the most room needed shortly before and after, and smooths that over the same time. So it moves in one
  // flow instead of in steps, and the letters never touch it.
  function follow(steps, end, fits) {
    const step = 1 / 120, near = 18, needs = [], most = [], path = [];
    let text = '', stem = 0, k = 0;
    for (let n = 0; n * step <= end + step; n++) {
      for (; k < steps.length && steps[k][0] <= n * step; k++) ({ text = text, stem = stem } = steps[k][1]);
      needs.push(text ? Math.max(0, length(text, stem) * fits.size - fits.has) : 0);
    }
    for (let n = 0; n < needs.length; n++) most.push(Math.max(...needs.slice(Math.max(0, n - near), n + near + 1)));
    for (let n = 0; n < needs.length; n++) {
      let sum = 0, all = 0;
      for (let m = -near; m <= near; m++) { const part = 1 + Math.cos(Math.PI * m / (near + 1)); sum += part * (most[n + m] || 0); all += part; }
      path.push(sum / all);
    }
    return (time) => { const at = Math.min(time / step, path.length - 1.001), low = Math.floor(at); return path[low] + (path[low + 1] - path[low]) * (at - low); };
  }

  function stateAt(film, time) {
    const now = { angle: 0, arc: 218, size: 1, room: film.room(time), out: 1, curl: 0 };
    for (const [at, change] of film.steps) if (at <= time) Object.assign(now, change);
    for (const [what, at, long, to, how] of film.moves) if (time >= at) now[what] += (to - now[what]) * (time >= at + long ? 1 : ease(...how, (time - at) / long));
    // a turn leans back first, unless something knocks it
    for (const [at, from, to, open, closed, lean = .12, long = to - from > 90 ? .48 : .37, how = SPIN] of film.turns) {
      const t = time - at, back = lean ? 10 : 0;
      if (t < 0) continue;
      now.angle = t < lean ? from - back * ease(.3, 0, .6, 1, t / lean) : from - back + (to - from + back) * (t < lean + long ? ease(...how, (t - lean) / long) : 1);
      now.arc = open + (closed - open) * ease(...BOTH, Math.max(0, Math.min(1, (t - lean) / long)));
    }
    return now;
  }

  // A bar with round ends, from x to x + long, its middle at y. As short as it is thick, it's a dot.
  const bar = (c, x, y, long) => {
    const half = THICK / 2;
    c.beginPath();
    c.arc(x + half, y, half, Math.PI / 2, Math.PI * 1.5);
    c.arc(x + Math.max(half, long - half), y, half, -Math.PI / 2, Math.PI / 2);
    c.fill();
  };
  const SHAPES = Object.fromEntries(Object.entries(LETTERS).map(([name, letter]) => [name, typeof Path2D === 'function' ? new Path2D(letter[4]) : null]));

  // The drawing lies exactly on the logo, with room around it.
  function drawing(row) {
    const canvas = document.createElement('canvas'), c = canvas.getContext('2d'), sharp = window.devicePixelRatio || 1, last = {};
    canvas.className = 'film';
    canvas.width = Math.round(LONG * sharp);
    canvas.height = Math.round((20 + 2 * ROOM) * sharp);
    const put = (name, value, work) => { if (last[name] !== value) work(last[name] = value); };  // only what changed
    return { canvas, draw(now) {
      const { places, cursor } = layout(now.text, now.stem), k = sharp / UNIT;
      canvas.dataset.text = now.text;
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.clearRect(0, 0, canvas.width, canvas.height);
      c.setTransform(k, 0, 0, k, -(LEFT - ROOM * UNIT) * k, -(14.4715 - ROOM * UNIT) * k);
      c.translate(LEFT, Y); c.scale(now.size, now.size); c.translate(-LEFT, -Y);
      c.save();
      c.translate(X, Y); c.rotate(now.angle * Math.PI / 180); c.translate(-X, -Y);
      c.strokeStyle = WHITE; c.lineWidth = THICK; c.lineCap = 'round';
      c.beginPath(); c.arc(X, Y, R, Math.PI / 2, (90 + now.arc) * Math.PI / 180); c.stroke();
      c.fillStyle = ORANGE;
      if (now.stem) bar(c, REST, FOOT + THICK / 2, TALL);
      c.restore();
      c.fillStyle = WHITE;
      for (const [name, middle] of places) { c.save(); c.translate(middle, Y); if (SHAPES[name]) c.fill(SHAPES[name]); c.restore(); }
      // the cursor. curled, it lies on the ring, after the end of the "c" with the same gap as in the logo, and it turns with it
      if (now.lit) {
        const curl = now.curl, flat = (s) => [cursor + THICK / 2 + s * (WIDE - THICK), FOOT + THICK / 2], on = (s) => {
          const angle = CURL - s * (WIDE - THICK) / R;
          return [X + R * Math.cos(angle), Y + R * Math.sin(angle)];
        };
        c.save();
        if (curl) { c.translate(X, Y); c.rotate(now.angle * Math.PI / 180); c.translate(-X, -Y); }
        c.strokeStyle = ORANGE; c.lineWidth = THICK; c.lineCap = 'round';
        c.beginPath();
        for (let n = 0; n <= 12; n++) {
          const [a, b] = flat(n / 12), [p, q] = on(n / 12);
          c.lineTo(a + (p - a) * curl, b + (q - b) * curl);
        }
        c.stroke();
        c.restore();
      }
      put('room', now.room.toFixed(2), (room) => { for (const name of row ? ['host', 'tabs', 'rowOpen'] : ['host']) $(name).style.translate = room > 0 ? room + 'px' : ''; });
      put('out', now.out.toFixed(3), (seen) => { for (const one of [$('rowOpen'), $('logout')]) { one.style.opacity = seen < 1 ? seen : ''; one.style.pointerEvents = seen < 1 ? 'none' : ''; } });
    } };
  }

  let stop = null, waits = 0, held = false;  // stop: ends it at once, while it plays. waits: the clock stands still until then. held: a finger is on the tabs
  $('logo').onclick = () => {
    if (stop) return;
    const header = $('logo').parentNode, place = $('logo').querySelector('.turns'), fits = measure(), film = script(fits, calm.matches), { canvas, draw } = drawing(fits.row), wide = innerWidth;
    let time = 0, before = 0, frame = 0;
    const show = (now) => {
      if ($('panel').hidden || innerWidth !== wide) return stop();  // signed out, or the phone was turned
      if (before && now >= waits) time += Math.min(.1, (now - before) / 1000);  // after being away it goes on where it was
      before = now;
      if (time >= film.length) return stop();
      draw(stateAt(film, time));
      frame = requestAnimationFrame(show);
    };
    stop = () => {
      stop = null;
      cancelAnimationFrame(frame);
      draw({ ...stateAt(film, 0), out: 1, room: 0, size: 1 });
      header.classList.remove('names');
      canvas.remove();
    };
    place.append(canvas);
    header.classList.add('names');
    draw(stateAt(film, 0));
    frame = requestAnimationFrame(show);
    buzz(calm.matches ? 10 : film.felt.flatMap((at, k) => (k ? [Math.round((at - film.felt[k - 1]) * 1000) - 14, 14] : [8])));  // with the press, and each time the logo has turned
  };
  // An iPhone gives its click a moment after the finger is gone, so the tabs stay for that too.
  $('tabs').addEventListener('pointerdown', () => { held = true; waits = performance.now() + 5000; });
  for (const type of ['pointerup', 'pointercancel']) window.addEventListener(type, () => { if (held) waits = performance.now() + 350; held = false; }, true);
}
