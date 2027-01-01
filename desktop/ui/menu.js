'use strict';
const make = (tag, more, ...inside) => { const one = Object.assign(document.createElement(tag), more); one.append(...inside); return one; };

const icon = (path) => '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + path + '"/></svg>';
const rows = new Map();  // every line stays the same one while it changes, so it can glide to its new place
let now = null, renaming = '', held = null;

function row(url) {
  const line = make('div'), grip = make('button', { className: 'grip', title: 'drag to move', innerHTML: icon('M9 6.5h.01M15 6.5h.01M9 12h.01M15 12h.01M9 17.5h.01M15 17.5h.01') });
  const go = make('button', { className: 'go' }), name = make('b'), pencil = make('button', { className: 'pencil', title: 'rename', innerHTML: icon('M4.5 19.5l1-4.2L16 4.8a1.8 1.8 0 0 1 2.6 0l.6.6a1.8 1.8 0 0 1 0 2.6L8.7 18.5z') });
  const off = make('button', { className: 'off', title: 'remove this pc from the app' });
  const input = make('input', { maxLength: 40, autocomplete: 'off', spellcheck: false }), form = make('form', {}, input, make('button', {}, 'save'));
  const light = make('i', { className: 'lamp' }), says = make('span', { className: 'says' });
  const host = url === 'http://demo.localhost' ? 'made up, to look around in' : new URL(url).host;
  line.append(grip, make('div', { className: 'who' }, go, make('span', {}, name, pencil), make('small', {}, light, says, host)), off, form);
  const one = () => now.panels.find((panel) => panel.url === url), done = () => { renaming = ''; show(); pencil.focus(); };
  go.onclick = () => ask('choose', { url });
  // only what this app calls it. an empty name gives it its own again
  pencil.onclick = () => { renaming = url; input.value = one().name; show(); input.focus(); input.select(); };
  input.onkeydown = (event) => { if (event.key === 'Escape') { event.stopPropagation(); done(); } };
  form.onsubmit = async (event) => { event.preventDefault(); await ask('rename', { url, name: input.value }); done(); };
  // once to ask, once more to do it. nothing happens to the panel itself, only to this list
  off.onclick = () => {
    if (off.classList.contains('sure')) return ask('remove', { url });
    off.classList.add('sure');
    off.textContent = 'remove';
  };
  off.onblur = () => plain();
  const plain = () => { off.classList.remove('sure'); off.innerHTML = icon('M7 7l10 10M17 7L7 17'); };
  plain();
  grip.onkeydown = (event) => {
    const urls = now.panels.map((panel) => panel.url), at = urls.indexOf(url), to = { ArrowUp: at - 1, ArrowDown: at + 1, Home: 0, End: urls.length - 1 }[event.key];
    if (to === undefined || held) return;
    event.preventDefault();
    event.stopPropagation();
    if (to !== at && to >= 0 && to < urls.length) putAt(url, to);
  };
  line.onpointerdown = (event) => { if (!event.button && !held && !renaming && rows.size > 1 && !event.target.closest('.pencil,.off')) take(url, event); };
  return { line, grip, go, name, pencil, off, form, input, light, says };
}

// Dragging one: it follows the pointer, and the others make room. A press that doesn't move is still a press.
function take(url, event) {
  const list = $('list'), { line } = rows.get(url), lines = [...list.children], from = lines.indexOf(line), high = line.offsetHeight, places = lines.map((one) => [one.offsetTop, one.offsetHeight]);
  const least = places[0][0] - places[from][0], last = places[lines.length - 1], most = last[0] + last[1] - places[from][0] - high, startY = event.clientY, startScroll = list.scrollTop;
  let y = startY, to = from, frame = 0, rest = 0, before = performance.now();
  const follow = () => {
    const by = Math.max(least, Math.min(most, y - startY + list.scrollTop - startScroll)), top = places[from][0] + by;
    line.style.transform = 'translateY(' + by + 'px)';
    to = from;
    lines.forEach((one, i) => {
      if (i === from) return;
      const middle = places[i][0] + places[i][1] / 2, away = i < from ? (top < middle ? high : 0) : (top + high > middle ? -high : 0);
      if (away) to += i < from ? -1 : 1;
      one.style.transform = away ? 'translateY(' + away + 'px)' : '';
    });
  };
  const near = (time) => {  // a long list scrolls along at its ends
    const area = list.getBoundingClientRect(), over = Math.max(0, y - area.bottom + 36) - Math.max(0, area.top + 36 - y), was = list.scrollTop;
    rest = over ? rest + Math.sign(over) * Math.max(5, Math.min(48, Math.abs(over))) * Math.min(50, time - before) / 80 : 0;  // the part of a pixel that's left waits for the next frame, so a fast screen doesn't change the speed
    if (Math.trunc(rest)) { list.scrollTop += Math.trunc(rest); rest -= Math.trunc(rest); if (list.scrollTop !== was) follow(); }
    before = time;
    frame = requestAnimationFrame(near);
  };
  const move = (next) => {
    if (next.pointerId !== event.pointerId) return;
    y = next.clientY;
    if (!held.moved) {
      if (Math.abs(y - startY) < 5) return;
      held.moved = true;
      line.setPointerCapture(event.pointerId);  // from here on it isn't a press on the name any more
      list.classList.add('sorting');
      line.classList.add('lifted');
      frame = requestAnimationFrame(near);
    }
    follow();
  };
  const end = (keep) => {
    cancelAnimationFrame(frame);
    for (const [name, what] of Object.entries(on)) removeEventListener(name, what);
    const { moved } = held;
    held = null;
    if (moved) { if (keep && to !== from) putAt(url, to); else show(); }
    list.classList.remove('sorting');
    line.classList.remove('lifted');
  };
  const on = { pointermove: move, pointerup: () => end(true), pointercancel: () => end(false) };
  held = { moved: false, drop: () => end(false) };
  for (const [name, what] of Object.entries(on)) addEventListener(name, what);
}
function putAt(url, to) {
  const panels = now.panels.filter((panel) => panel.url !== url);
  panels.splice(to, 0, now.panels.find((panel) => panel.url === url));
  now.panels = panels;
  show();
  $('says').textContent = panels[to].name + ', ' + (to + 1) + ' of ' + panels.length;
  ask('order', { urls: panels.map((panel) => panel.url) });
}

async function draw() {
  const news = await ask('bar');
  now = news;
  if (!held) show();
}
function show() {
  const list = $('list'), top = (line) => line.getBoundingClientRect().top, was = new Map([...rows].map(([url, { line }]) => [url, line.isConnected ? top(line) : null])), focus = document.activeElement;
  for (const [url, { line }] of rows) if (!now.panels.some((panel) => panel.url === url)) { line.remove(); rows.delete(url); }
  now.panels.forEach((panel, i) => {
    if (!rows.has(panel.url)) rows.set(panel.url, row(panel.url));
    const { line, grip, go, name, pencil, off, form, input, light, says } = rows.get(panel.url), open = panel.url === now.open;
    if (list.children[i] !== line) list.insertBefore(line, list.children[i] || null);
    line.classList.add('one');
    line.classList.toggle('on', open);
    line.classList.toggle('renaming', renaming === panel.url);
    form.hidden = renaming !== panel.url;
    grip.hidden = now.panels.length < 2;
    grip.setAttribute('aria-label', 'move ' + panel.name + ', ' + (i + 1) + ' of ' + now.panels.length + '. use the arrow keys');
    name.textContent = panel.name;
    // the same light as a server's in the panel, with a word, so the color isn't all there is
    const word = { on: 'online', wait: 'connecting', off: 'offline', login: 'sign in to see' }[panel.light] || '';
    light.className = 'lamp ' + (panel.light === 'off' ? 'away' : panel.light);
    light.hidden = !word;
    says.textContent = word;
    go.setAttribute('aria-label', 'open ' + panel.name + (word && ', ' + word));
    if (open) go.setAttribute('aria-current', 'true'); else go.removeAttribute('aria-current');
    pencil.setAttribute('aria-label', 'rename ' + panel.name);
    input.placeholder = panel.given;
    input.setAttribute('aria-label', 'a name for ' + panel.name);
    off.setAttribute('aria-label', 'remove ' + panel.name);
  });
  for (const { line } of rows.values()) { line.style.transform = ''; line.style.transition = 'none'; for (const one of line.getAnimations()) if (one.id === 'glide') one.cancel(); }
  const glides = [...rows].map(([url, { line }]) => [line, was.get(url) == null ? 0 : was.get(url) - top(line)]);
  for (const [line, by] of glides) {
    line.style.transition = '';
    if (Math.abs(by) > .5 && !matchMedia('(prefers-reduced-motion: reduce)').matches) line.animate([{ transform: 'translateY(' + by + 'px)' }, { transform: 'none' }], { id: 'glide', duration: 240, easing: 'cubic-bezier(.2,.7,.2,1)' });
  }
  if (focus !== document.activeElement && focus.isConnected) focus.focus({ preventScroll: true });
  $('add').textContent = now.panels.some((panel) => panel.url !== 'http://demo.localhost') ? 'add another pc' : 'add a pc';
  $('update').hidden = !now.newer;
  $('update').textContent = 'get ' + now.newer;
  $('update').title = 'get the new version of this app';
  $('update').setAttribute('aria-label', 'get the new version of this app, ' + now.newer);
  $('version').textContent = 'app ' + now.version;
  // of the one that's showing, if someone is signed in to it
  const showing = now.panels.find((panel) => panel.url === now.open);
  $('out').hidden = !(showing && now.signed_in);
  if (showing) $('out').title = 'sign out of ' + showing.name;
  // also while it's hidden: the program shows it once it knows the size
  size();
}
const size = () => ask('menu_size', { height: $('menu').offsetHeight });
new ResizeObserver(size).observe($('menu'));

$('update').onclick = () => ask('update');
$('add').onclick = () => ask('add');
$('out').onclick = () => ask('sign_out', { url: now.open });
addEventListener('blur', () => {  // it starts plain the next time it opens
  if (held) held.drop();
  if (renaming) { renaming = ''; show(); }
  ask('menu', { open: false, lost: true });
});
addEventListener('contextmenu', (event) => event.preventDefault());
addEventListener('keydown', (event) => {
  if (event.key === 'Escape') return held && held.moved ? held.drop() : ask('menu', { open: false });
  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
  if (!step || event.target.tagName === 'INPUT') return;
  event.preventDefault();
  const all = [...document.querySelectorAll('.one:not(.renaming) .go,.menu>button,.end button:not([hidden])')], at = all.indexOf(document.activeElement);
  all[(at + step + all.length) % all.length].focus();
});
draw();
