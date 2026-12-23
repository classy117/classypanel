'use strict';
// The events window: the owner makes something happen in the world, like rain or a horde. It opens from the overview, and only for a game that
// has a list in EVENTS. The panel sends it to the game (see "events" in games.py). This has the window, and the list and the drawings of Zomboid;
// blocks.js has those of Minecraft. app.js has the rest of the page.
//
// Everything that moves is drawn here, with shapes of our own. While something plays there's one canvas over the whole page, for a few
// seconds, and it's gone again after. The window has a small view of the world, which only moves while it's open.
//
// An event: id, name, about and "said" (what the window says once it happened). With "levels", "who" or "what" it asks first. "sometimes" is another
// look for the same event, which plays one time in so many.
const EVENTS = {
  zomboid: [
    { name: 'weather', about: 'rain stays until you clear the sky. a storm lasts about a day in the game.', wide: 3, list: [
      { id: 'rain', name: 'rain', said: 'it\'s raining over knox country.', levels: [['a drizzle', 20], ['rain', 55], ['pouring', 100]], ask: 'how hard?' },
      { id: 'storm', name: 'storm', said: 'a storm is rolling in.' },
      { id: 'clear', name: 'clear sky', said: 'the sun is coming through.' }] },
    { name: 'trouble', about: '', people: true, wide: 2, list: [
      { id: 'helicopter', name: 'helicopter', about: 'all zombies hear it.', said: 'you can hear it in the distance.' },
      { id: 'gunshot', name: 'gunshot', about: 'zombies come and look.', said: 'someone fired a shot. they all heard it.' },
      { id: 'lightning', name: 'lightning', about: 'close by, but only a scare.', said: 'that was close, {who}.', who: true, go: 'let it strike' },
      { id: 'horde', name: 'horde', about: 'right around someone.', said: 'they found {who}.', who: true, levels: [['10', 10], ['25', 25], ['50', 50], ['100', 100], ['250', 250]], ask: 'how many?', first: 1, go: 'send them' }] },
    { name: 'gifts', about: '', people: true, wide: 2, list: [
      { id: 'item', name: 'item', about: 'into someone\'s bag.', said: '{who} has it now.', who: true, what: 'items', levels: [['1', 1], ['2', 2], ['5', 5], ['10', 10], ['25', 25]], ask: 'how many?', first: 0, go: 'give it' },
      { id: 'vehicle', name: 'vehicle', about: 'next to someone, outside.', said: 'it\'s parked next to {who}.', who: true, what: 'vehicles', go: 'park it there' }] }],
};
const LEAVE = { id: 'leave', name: 'send it away', about: 'the helicopter turns around.', said: 'it\'s turning around.' };
// What there is to give, of each kind: "all" gets the list, as [id, name, about], "first" is what's shown before you search (nothing means all of it,
// without searching), and "called" is another name for some. "of" keeps the list, so it's asked for once.
const GIVE = { zomboid: {
  items: { find: 'search all items', all: async (id) => (await allThings(id)).items, first: ['Axe', 'Sledgehammer', 'Katana', 'Pistol', 'Bullets9mmBox', 'Shotgun', 'ShotgunShellsBox', 'Bag_ALICEpack', 'FirstAidKit', 'TinnedBeans', 'PetrolCan', 'Generator'].map((name) => 'Base.' + name) },
  vehicles: { find: 'search all vehicles', all: async (id) => (await allThings(id)).vehicles, first: ['CarNormal', 'SmallCar', 'SUV', 'OffRoad', 'SportsCar', 'PickUpTruck', 'Van', 'VanAmbulance', 'CarLightsPolice', 'VanSpiffo'].map((name) => 'Base.' + name),
    called: { 'Base.CarNormal': 'sedan', 'Base.SmallCar': 'compact', 'Base.SUV': 'suv', 'Base.OffRoad': 'off-road', 'Base.SportsCar': 'sports car', 'Base.PickUpTruck': 'pickup', 'Base.Van': 'van' } } } };  // for who doesn't know the game's brands
const DRAWN = {
  rain: 'M7.2 13.6a4.1 4.1 0 0 1-.5-8.2A5.4 5.4 0 0 1 17 6.6a3.6 3.6 0 0 1 .3 7zM8.4 15.4l-1.3 3.4M12.4 15.4l-1.9 5M16.4 15.4l-1.3 3.4',
  storm: 'M7.2 12.6a4.1 4.1 0 0 1-.5-8.2A5.4 5.4 0 0 1 17 5.6a3.6 3.6 0 0 1 .3 7zM12.8 13.4l-3 4.2h3.4l-2 4',
  clear: 'M12 7.4a4.6 4.6 0 1 0 0 9.2 4.6 4.6 0 0 0 0-9.2zM12 2.4v2M12 19.6v2M2.4 12h2M19.6 12h2M5.2 5.2l1.4 1.4M17.4 17.4l1.4 1.4M18.8 5.2l-1.4 1.4M6.6 17.4l-1.4 1.4',
  helicopter: 'M4 5.2h15M11.5 5.4v3M8 8.6h5.6a5 5 0 0 1 5 5v.6a1.4 1.4 0 0 1-1.4 1.4H11a4 4 0 0 1-3.9-3L6.4 10 1.8 9M2 7v4M8.4 18.8h10M11.6 15.8v2.8M15.6 15.8v2.8',
  gunshot: 'M2.6 8h13.2v3.8H11l-.8 1.8H8l-1.6 5.6H3.2L4.6 12 2.6 11zM18.4 9.8h3M17.8 6.6l2-1.8M17.8 13l2 1.8',
  lightning: 'M13.6 2.4L5.4 13.2h5.2L9 21.6l9-12h-5.6z',
  horde: 'M6.6 5.6a2.2 2.2 0 1 0 0 .1zM4.4 9.4h3.4l5 1M4.4 9.4l-.6 6 1.6 5M7.8 10.6l-.8 5 1.8 5M17.6 4.8a2.2 2.2 0 1 0 0 .1zM15.6 8.6h3.2l3 2.2M15.6 8.6l.2 6.4-.8 5.4M18.8 9.6l-.8 5.4 2 5.4',
  item: 'M3.6 8.4L12 4.2l8.4 4.2v8L12 20.6l-8.4-4.2zM3.6 8.4L12 12.6l8.4-4.2M12 12.6v8',
  vehicle: 'M2.6 16.4v-3.6l3-.8 2.4-4h6.4l3.4 4 3.6 1v3.4zM8.4 12h7M9.4 16.6a2 2 0 1 1-4 0 2 2 0 0 1 4 0zM18.8 16.6a2 2 0 1 1-4 0 2 2 0 0 1 4 0z',
  leave: 'M20 12H5M11 5.6L4.6 12l6.4 6.4',
};

const eventful = () => Boolean(last && EVENTS[gameOf()] && last.can?.includes('events') && owner() && last.status === 'online');
const gameOf = () => (last.can?.includes('options') ? 'zomboid' : 'minecraft');
let picked = null, things = {}, helicopters = {};  // the event that's asking: { event, who, what, level }, what there is to give on each server, and until when one is flying

function drawEvents() {
  $('eventsOpen').hidden = !eventful();
  if (!$('events').open) return;
  if (!eventful()) return $('events').close();
  if (picked) return drawWho();
  const nobody = !(last.players && last.players.online), key = [current, nobody, flying()].join();
  if ($('eventsList').dataset.key === key) return;
  $('eventsList').dataset.key = key;
  $('eventsList').replaceChildren(...EVENTS[gameOf()].map((group) => {
    const part = make('section'), tiles = make('div', 'tiles'), off = nobody && group.people, words = off ? 'someone has to be online for these.' : group.about;
    tiles.style.setProperty('--n', group.wide);
    tiles.append(...group.list.map((event) => tile(event.id === 'helicopter' && flying() ? LEAVE : event, off)));
    part.append(make('h3', '', group.name), ...(words ? [make('small', '', words)] : []), tiles);
    return part;
  }));
}
const flying = () => (helicopters[current] || 0) > Date.now();

function tile(event, off) {
  const button = make('button', 'tile'), words = make('span', '', event.name), picture = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), path = document.createElementNS(picture.namespaceURI, 'path');
  button.type = 'button';
  button.disabled = off;
  button.dataset.event = event.id;
  picture.setAttribute('viewBox', '0 0 24 24');
  picture.setAttribute('aria-hidden', 'true');
  path.setAttribute('d', DRAWN[event.id]);
  picture.append(path);
  if (event.about) words.append(make('small', '', event.about));
  button.append(picture, words);
  button.onclick = () => (event.levels || event.who ? askEvent(event) : happen(button, event, {}));
  return button;
}

// app.js calls this once, when the page is there.
function wireEvents() {
  $('eventsOpen').onclick = openEvents;
  $('eventsClose').onclick = () => $('events').close();
  $('events').onclose = () => { picked = null; };
  $('eventBack').onclick = () => { backToEvents(); drawEvents(); };
  $('eventFind').oninput = () => { if (picked && picked.all) drawWhat(); };
  $('eventStep').onsubmit = (submit) => {
    submit.preventDefault();
    if (!$('eventGo').disabled && !$('eventGo').hidden) happen($('eventGo'), picked.event, { who: picked.event.who && picked.who, what: picked.what, amount: picked.level });
  };
}
function openEvents() {
  if (!eventful()) return;
  $('eventsSaid').textContent = '';
  $('eventsList').dataset.key = sky = hour = '';
  backToEvents();
  $('events').showModal();
  drawEvents();
  $('events').scrollTop = 0;
  lookOutside();
}
function backToEvents() {
  picked = null;
  $('eventStep').hidden = true;
  $('eventsList').hidden = false;
}

// ---------- what it asks first ----------

function askEvent(event) {
  picked = { event, who: '', what: null, level: event.levels ? event.levels[event.first || 0][1] : 1 };
  $('eventsList').hidden = true;
  $('eventStep').hidden = false;
  $('eventName').textContent = event.name;
  $('eventAbout').textContent = event.about || '';
  $('eventAbout').hidden = !event.about;
  $('eventWhoBox').hidden = !event.who;
  $('eventWho').dataset.key = '';
  $('eventWhatBox').hidden = !event.what;
  $('eventLevelBox').hidden = !event.levels;
  setText('eventLevelAsk', event.ask || '');
  $('eventGo').hidden = !event.go;
  setText('eventGo', event.go || '');
  // With only this to choose, choosing is enough.
  $('eventLevels').replaceChildren(...(event.levels || []).map(([words, level]) => {
    const button = make('button', 'btn small', words);
    button.type = 'button';
    if (event.go) button.setAttribute('aria-pressed', String(picked.level === level));
    button.onclick = () => {
      if (!event.go) return happen(button, event, { amount: level });
      picked.level = level;
      for (const other of $('eventLevels').children) other.setAttribute('aria-pressed', String(other === button));
    };
    return button;
  }));
  if (event.who) drawWho();
  if (event.what) askWhat(event.what);
  ready2go();
  $('eventName').focus({ preventScroll: true });
}
function ready2go() { $('eventGo').disabled = !picked || picked.event.who && !picked.who || Boolean(picked.event.what) && !picked.what; }

function drawWho() {
  const names = (last.players && last.players.names) || [], key = names.join('\n');
  if (!picked.event.who || $('eventWho').dataset.key === 'for ' + key) return;
  $('eventWho').dataset.key = 'for ' + key;
  if (!names.includes(picked.who)) picked.who = names.length === 1 ? names[0] : '';
  $('eventWho').replaceChildren(...(names.length ? names.map((name) => {
    const button = make('button', 'btn small one');
    button.type = 'button';
    button.append(face(name, last.players.ids[name]), make('span', '', name));
    button.setAttribute('aria-pressed', String(name === picked.who));
    button.onclick = () => {
      picked.who = name;
      for (const other of $('eventWho').children) other.setAttribute('aria-pressed', String(other === button));
      ready2go();
    };
    return button;
  }) : [make('small', '', 'nobody is online any more.')]));
  ready2go();
}

const allThings = async (id) => things[id] ||= await api('/api/' + id + '/options', { op: 'things' });
async function askWhat(kind) {
  const give = GIVE[gameOf()][kind], id = current, asking = picked;
  $('eventFind').value = '';
  $('eventFind').hidden = !give.find;
  $('eventFind').placeholder = give.find || '';
  $('eventFind').setAttribute('aria-label', $('eventFind').placeholder);
  $('eventWhat').replaceChildren(make('small', '', 'one moment…'));
  try {
    asking.all = await give.all(id);
    if (picked === asking && id === current) drawWhat();
  } catch (error) { if (picked === asking) eventFailed(error); }
}
const few = () => (small.matches ? 6 : 12);
function drawWhat() {
  const { find, first, called = {} } = GIVE[gameOf()][picked.event.what], all = picked.all, words = $('eventFind').value.trim().toLowerCase().split(/\s+/).filter(Boolean);
  let found = words.length ? all.filter(([id, name, about]) => words.every((word) => (name + ' ' + about + ' ' + (called[id] || '')).toLowerCase().includes(word))) : first ? first.map((name) => all.find(([id]) => id === name)).filter(Boolean) : all;
  // A name that starts with it comes first
  if (words.length) found.sort((a, b) => b[1].toLowerCase().startsWith(words[0]) - a[1].toLowerCase().startsWith(words[0]) || a[1].length - b[1].length);
  const more = words.length ? found.length - few() : 0;
  if (find) found = found.slice(0, few());
  if (picked.what && !found.includes(picked.what)) found.unshift(picked.what);  // what you picked stays in sight
  $('eventWhat').replaceChildren(...found.map((one) => {
    const button = make('button', 'btn small one', one[1]);
    button.type = 'button';
    if (one[2]) button.title = one[2].toLowerCase();
    if (called[one[0]]) button.append(make('i', '', called[one[0]]));
    button.setAttribute('aria-pressed', String(one === picked.what));
    button.onclick = () => {
      picked.what = one;
      for (const other of $('eventWhat').children) if (other !== button) other.setAttribute('aria-pressed', 'false');
      button.setAttribute('aria-pressed', 'true');
      ready2go();
    };
    return button;
  }), ...(found.length ? more > 0 ? [make('small', '', 'and ' + more + ' more. type a bit more to find those.')] : [] : [make('small', '', 'nothing is called that.')]));
}

// ---------- it happens ----------

function eventFailed(error) {
  if (error.status === 401) { $('events').close(); return showLogin(); }
  saying(error.message, true);
  $('events').scrollTo({ top: 0, behavior: calm.matches ? 'auto' : 'smooth' });
  buzz([15, 60, 15]);
}
function saying(text, bad) {
  $('eventsSaid').textContent = text;
  $('eventsSaid').classList.toggle('bad', Boolean(bad));
  moves($('eventsSaid'), [{ opacity: 0, transform: 'translateY(6px)' }, { opacity: 1, transform: 'none' }], 240);
}
function happen(button, event, { who, what, amount }) {
  const id = current;
  return spin(button, async () => {
    try {
      await api('/api/' + id + '/event', { do: event.id, ...(who && { who }), ...(what && { what: what[0] }), ...(amount && { amount }) });
      if (id !== current || !$('events').open) return;
      if (event.id === 'helicopter') helicopters[id] = Date.now() + 600000;
      if (event.id === 'leave') delete helicopters[id];
      const now = event.sometimes && Math.random() < 1 / event.sometimes.in ? { ...event, ...event.sometimes } : event;
      if (['rain', 'storm', 'clear'].includes(event.id)) sky = now.id;
      if (event.hour) { hour = event.id; lookOutside(); }
      saying(now.said.replace('{who}', who || ''));
      if (picked) backToEvents();
      drawEvents();
      $('events').scrollTo({ top: 0, behavior: calm.matches ? 'auto' : 'smooth' });
      play(now.id, { amount: amount || 1, what: what && what[0], name: what ? (amount > 1 ? amount + ' × ' : '') + what[1] : '' });
    } catch (error) { eventFailed(error); }
  });
}

// ---------- the drawing ----------

const some = (low, high) => low + Math.random() * (high - low), many = (count, work) => Array.from({ length: count }, (_, i) => work(i));
const ease = (x) => { const p = Math.max(0, Math.min(1, x)); return p * p * (3 - 2 * p); };
const DARK = '#0a0908', RIM = '#c9692044', NIGHT = '10,12,18';

// The light of a town that burned long ago, behind whoever walks there
function dusk(pen, w, h, tall, strong = 1) {
  const light = pen.createLinearGradient(0, h - tall, 0, h);
  light.addColorStop(0, 'rgba(255,138,42,0)');
  light.addColorStop(.6, 'rgba(255,138,42,' + .22 * strong + ')');
  light.addColorStop(1, 'rgba(255,138,42,' + .5 * strong + ')');
  pen.fillStyle = light;
  pen.fillRect(0, h - tall, w, tall);
}
function shade(pen, w, h, strong) { pen.fillStyle = 'rgba(' + NIGHT + ',' + strong + ')'; pen.fillRect(0, 0, w, h); }

// Someone who isn't in a hurry any more. x is between the feet, y the ground, tall how high they are, step where they are in their walk,
// lean how far they hang forward, and reach how far they hold out their arms.
function walker(pen, { x, y, tall, step, way = 1, lean = .1, reach = 1, hair = 0, color = DARK }) {
  const u = tall / 100, swing = Math.sin(step), drag = Math.sin(step + 2.5), lift = Math.max(0, Math.cos(step)), bob = Math.abs(Math.cos(step)) * 1.5, hip = [0, -48 + bob], neck = [9 + lean * 40, -80 + bob + lean * 12];
  pen.save();
  pen.translate(x, y);
  pen.scale(u * way, u);
  pen.fillStyle = color;
  // An arm or a leg is a row of points, each with how thick it is there
  const limb = (...points) => {
    points.forEach(([ax, ay, aw], i) => {
      pen.beginPath(); pen.arc(ax, ay, aw / 2, 0, 7); pen.fill();
      if (!i) return;
      const [bx, by, bw] = points[i - 1], far = Math.hypot(ax - bx, ay - by) || 1, nx = (by - ay) / far / 2, ny = (ax - bx) / far / 2;
      pen.beginPath(); pen.moveTo(bx + nx * bw, by + ny * bw); pen.lineTo(ax + nx * aw, ay + ny * aw); pen.lineTo(ax - nx * aw, ay - ny * aw); pen.lineTo(bx - nx * bw, by - ny * bw); pen.fill();
    });
  };
  const leg = (sway, up) => { const foot = [sway * 15 - 1, -4 - up * 6]; limb([...hip, 10.5], [sway * 8 + 4, -25 - up * 2, 8], [...foot, 5.4]); limb([foot[0] - 1.5, foot[1] + 1.6, 4.4], [foot[0] + 8, foot[1] + 2.4 + up * 1.5, 3.2]); };
  const hand = (from, angle) => { for (const turn of [-.5, -.1, .3]) limb([...from, 3], [from[0] + Math.cos(angle + turn) * 7, from[1] + Math.sin(angle + turn) * 7, 1.5]); };
  const arm = (shoulder, up, wave) => {
    const first = 1.35 - up * 1.25 + wave * .1, second = first - .35 - up * .3 + wave * .12, elbow = [shoulder[0] + Math.cos(first) * 17, shoulder[1] + Math.sin(first) * 17], wrist = [elbow[0] + Math.cos(second) * 16, elbow[1] + Math.sin(second) * 16];
    limb([...shoulder, 7.6], [...elbow, 5.8], [...wrist, 3.8]);
    hand(wrist, second + .5);
  };
  leg(drag, 0);  // this one is dragged along
  arm([neck[0] - 5, neck[1] + 7], reach * .6, -swing);
  pen.beginPath();  // a round back, a coat that hangs open, and rags at the bottom
  pen.moveTo(neck[0] + 1, neck[1] - 1);
  pen.quadraticCurveTo(neck[0] - 14, neck[1] - 1, neck[0] - 14 + lean * 6, neck[1] + 13);
  pen.quadraticCurveTo(-9, -60 + bob, -8 - swing, -46 + bob);
  for (const [px, py] of [[-9 - swing * 2, -37], [-5, -41], [-3 - swing, -34], [1, -40], [5 + swing, -35], [7.5, -44]]) pen.lineTo(px, py + bob);
  pen.quadraticCurveTo(neck[0] + 3, -62 + bob, neck[0] + 4, neck[1] + 10);
  pen.quadraticCurveTo(neck[0] + 6, neck[1] + 3, neck[0] + 1, neck[1] - 1);
  pen.fill();
  leg(swing, lift);  // and this one still walks
  arm([neck[0] - 3, neck[1] + 7], reach, swing);
  pen.translate(neck[0] + 1, neck[1] + 1);
  pen.rotate(.3 + lean * .5 + Math.sin(step * .5 + 1) * .1);
  limb([-2, 2, 7], [1, -6, 6]);
  pen.beginPath();  // the head, with the mouth hanging open
  pen.moveTo(-6, -8); pen.quadraticCurveTo(-7.5, -20, 2, -20.5); pen.quadraticCurveTo(9.5, -20.5, 9.5, -13); pen.lineTo(11.4, -9.6); pen.lineTo(9, -8.8); pen.lineTo(9, -7); pen.lineTo(4.5, -6.4); pen.lineTo(8.6, -3); pen.lineTo(7, -.8); pen.lineTo(1, -1.6); pen.quadraticCurveTo(-5, -3, -6, -8);
  pen.fill();
  if (hair === 1) { pen.beginPath(); pen.moveTo(5, -21); pen.quadraticCurveTo(-9, -25, -10, -12); pen.lineTo(-11, 1); pen.lineTo(-7, -2); pen.lineTo(-5, 3); pen.lineTo(-2, -10); pen.fill(); }
  if (hair === 2) { pen.beginPath(); pen.moveTo(-7, -15); pen.quadraticCurveTo(-6, -24, 3, -23.5); pen.quadraticCurveTo(9, -23, 9.6, -16.6); pen.lineTo(16, -15.4); pen.lineTo(15.6, -13.8); pen.fill(); }
  if (hair === 3) for (const [a, b] of [[-6, -17], [-3, -20], [1, -21], [5, -20.5]]) limb([a, b + 2, 4], [a - 3.4, b - 4, 1]);
  pen.restore();
}
const lit = (pen, one) => { walker(pen, { ...one, x: one.x - 1.4, y: one.y - 1.4, color: '#d9782a' }); walker(pen, one); };  // with the light behind them
const strollers = (count, w, tall) => many(count, () => ({ at: some(0, 1), deep: some(0, 1), pace: some(.8, 1.25), from: some(0, 6), tall: tall * some(.88, 1.1), lean: some(.05, .34), reach: some(.1, 1), hair: Math.floor(some(0, 4)) })).sort((a, b) => a.deep - b.deep);

function drops(count) { return many(count, () => [Math.random(), Math.random(), some(.4, 1)]); }
function rain(pen, w, h, t, all, hard, wind = .16) {
  pen.lineCap = 'round';
  for (const near of [0, 1, 2]) {  // three distances, each drawn in one go
    const long = (12 + near * 12) * (.6 + hard * .6), speed = (.9 + near * .45) * (.8 + hard * .5);
    pen.strokeStyle = 'rgba(190,208,226,' + (.14 + near * .13) + ')';
    pen.lineWidth = .8 + near * .5;
    pen.beginPath();
    for (let i = near; i < all.length; i += 3) {
      const [x, y, own] = all[i], down = ((y + t * speed * own) % 1) * (h + long) - long, over = (((x * (1 + wind) - down / h * wind) * w) % (w * 1.1));
      pen.moveTo(over, down); pen.lineTo(over - long * wind, down + long);
    }
    pen.stroke();
  }
  pen.strokeStyle = 'rgba(190,208,226,.32)';  // where they land
  pen.lineWidth = 1;
  pen.beginPath();
  for (let i = 0; i < all.length; i += 6) { const p = (t * 2.4 + all[i][1] * 7) % 1, x = ((all[i][0] * 7.3 + Math.floor(t * 2.4 + all[i][1] * 7) * .37) % 1) * w, y = h - 3 - all[i][2] * 14; pen.moveTo(x + 2 + p * 7, y); pen.ellipse(x, y, 2 + p * 7, 1 + p * 2, 0, 0, Math.PI, true); }
  pen.stroke();
}

// A bolt is a line that keeps changing its mind, with a few side roads.
function bolt(x, top, to, bottom, spread = 1) {
  const line = (a, b, rough) => { let all = [a, b]; for (let r = rough; r > 3; r /= 2) all = all.flatMap((p, i) => (i ? [[(p[0] + all[i - 1][0]) / 2 + some(-r, r), (p[1] + all[i - 1][1]) / 2 + some(-r, r) * .3], p] : [p])); return all; };
  const trunk = line([x, top], [to, bottom], 90 * spread);
  const side = many(4, () => { const from = trunk[Math.floor(some(.15, .7) * trunk.length)]; return line(from, [from[0] + some(-1, 1) * 190 * spread, from[1] + some(60, 200) * spread], 34 * spread); });
  return [trunk, ...side];
}
function strike(pen, lines, strong) {
  pen.save();
  pen.lineCap = pen.lineJoin = 'round';
  pen.globalCompositeOperation = 'lighter';
  lines.forEach((line, i) => {
    for (const [wide, color] of [[22, 'rgba(120,150,255,.10)'], [9, 'rgba(150,180,255,.24)'], [2.8, 'rgba(255,255,255,1)']]) {
      pen.globalAlpha = strong * (i ? .55 : 1);
      pen.lineWidth = i ? wide * .5 : wide;
      pen.strokeStyle = color;
      pen.beginPath(); line.forEach(([x, y], n) => (n ? pen.lineTo(x, y) : pen.moveTo(x, y))); pen.stroke();
    }
  });
  pen.restore();
}
// Bright at once, and then it dies out with one more flicker. Never quick after each other: that's bad for some people's eyes.
const flash = (since) => (since < 0 || since > .7 ? 0 : Math.max(0, 1 - since * 1.7) * (since > .12 && since < .2 ? .45 : 1));

function helicopter(pen, x, y, size, t, way) {
  pen.save();
  pen.translate(x, y);
  pen.scale(size * way, size);
  pen.rotate(.07);
  pen.fillStyle = DARK; pen.strokeStyle = DARK; pen.lineJoin = pen.lineCap = 'round';
  const body = () => {
    pen.beginPath();
    pen.moveTo(66, 8); pen.bezierCurveTo(64, -14, 38, -24, 14, -24); pen.lineTo(-18, -22); pen.bezierCurveTo(-30, -18, -36, -11, -52, -9); pen.lineTo(-126, -12); pen.lineTo(-139, -34); pen.lineTo(-148, -34); pen.lineTo(-141, -3);
    pen.lineTo(-54, 6); pen.bezierCurveTo(-38, 22, -16, 27, 12, 27); pen.bezierCurveTo(44, 27, 66, 22, 66, 8); pen.closePath();
  };
  pen.save(); pen.translate(0, -1.8); pen.fillStyle = '#7c4a22'; body(); pen.fill(); pen.restore();
  body(); pen.fill();
  pen.fillStyle = 'rgba(255,176,98,.4)'; pen.beginPath(); pen.moveTo(59, 3); pen.bezierCurveTo(55, -10, 42, -17, 28, -18); pen.lineTo(29, 3); pen.closePath(); pen.fill();  // someone's in there
  pen.fillStyle = 'rgba(255,176,98,.16)'; pen.fillRect(-4, -14, 22, 16);
  pen.lineWidth = 3.2; pen.beginPath(); pen.moveTo(-16, 26); pen.lineTo(-20, 38); pen.moveTo(28, 26); pen.lineTo(32, 38); pen.moveTo(-40, 39); pen.lineTo(50, 39); pen.quadraticCurveTo(59, 39, 61, 33); pen.moveTo(4, -24); pen.lineTo(4, -35); pen.stroke();
  const turn = Math.cos(t * 34);
  pen.fillStyle = 'rgba(210,200,190,.13)'; pen.beginPath(); pen.ellipse(4, -36, 118, 5, 0, 0, 7); pen.fill();
  pen.strokeStyle = 'rgba(20,18,16,.95)'; pen.lineWidth = 3; pen.beginPath(); pen.moveTo(4 - 118 * turn, -36 - 2 * turn); pen.lineTo(4 + 118 * turn, -36 + 2 * turn); pen.stroke();
  pen.lineWidth = 2; pen.beginPath(); for (const a of [0, 1.57]) { pen.moveTo(-143 - 15 * Math.cos(t * 41 + a), -22 - 15 * Math.sin(t * 41 + a)); pen.lineTo(-143 + 15 * Math.cos(t * 41 + a), -22 + 15 * Math.sin(t * 41 + a)); } pen.stroke();
  if (t % 1 < .5) { const red = pen.createRadialGradient(-141, -36, 0, -141, -36, 26); red.addColorStop(0, 'rgba(255,70,50,.95)'); red.addColorStop(.18, 'rgba(255,60,40,.4)'); red.addColorStop(1, 'rgba(255,60,40,0)'); pen.fillStyle = red; pen.fillRect(-170, -66, 60, 60); }
  pen.restore();
}

function car(pen, x, y, size, t, dip, lights) {
  pen.save();
  pen.translate(x, y);
  pen.scale(size, size);
  if (lights) {
    const beam = pen.createLinearGradient(74, 0, 400, 0);
    beam.addColorStop(0, 'rgba(255,226,170,' + .55 * lights + ')'); beam.addColorStop(1, 'rgba(255,226,170,0)');
    pen.fillStyle = beam; pen.beginPath(); pen.moveTo(88, -30); pen.lineTo(400, -78); pen.lineTo(400, 6); pen.lineTo(88, -20); pen.fill();
  }
  pen.save();
  pen.rotate(dip);
  const shape = () => {
    pen.beginPath(); pen.moveTo(-94, -16); pen.lineTo(-96, -38); pen.quadraticCurveTo(-94, -43, -80, -44); pen.lineTo(-58, -46); pen.lineTo(-38, -68); pen.quadraticCurveTo(-34, -72, -26, -72); pen.lineTo(18, -72); pen.quadraticCurveTo(25, -72, 30, -67);
    pen.lineTo(50, -45); pen.lineTo(82, -40); pen.quadraticCurveTo(93, -37, 94, -28); pen.lineTo(94, -14); pen.closePath();
  };
  pen.save(); pen.translate(0, -2); pen.fillStyle = '#b8652a'; shape(); pen.fill(); pen.restore();
  pen.fillStyle = '#14110f'; shape(); pen.fill();
  pen.fillStyle = 'rgba(255,170,96,.2)';
  pen.beginPath(); pen.moveTo(-48, -47); pen.lineTo(-31, -66); pen.lineTo(-7, -66); pen.lineTo(-7, -47); pen.fill();
  pen.beginPath(); pen.moveTo(-1, -66); pen.lineTo(17, -66); pen.lineTo(37, -47); pen.lineTo(-1, -47); pen.fill();
  pen.fillStyle = 'rgba(255,60,44,.95)'; pen.fillRect(-97, -37, 5, 9);
  pen.fillStyle = lights ? '#fff1cf' : '#6b6257'; pen.fillRect(88, -34, 6, 9);
  pen.restore();
  for (const at of [-58, 56]) {
    pen.fillStyle = '#050505'; pen.beginPath(); pen.arc(at, -14, 16, 0, 7); pen.fill();
    pen.strokeStyle = '#4d443b'; pen.lineWidth = 2.4; pen.beginPath(); pen.arc(at, -14, 7.5, 0, 7); for (let i = 0; i < 5; i++) { const a = x / 14 / size + i * 1.257; pen.moveTo(at, -14); pen.lineTo(at + 7.5 * Math.cos(a), -14 + 7.5 * Math.sin(a)); } pen.stroke();
  }
  pen.restore();
}

function puff(pen, x, y, size, color) { const smoke = pen.createRadialGradient(x, y, 0, x, y, size); smoke.addColorStop(0, 'rgba(' + color + ')'); smoke.addColorStop(1, 'rgba(' + color.replace(/[^,]+$/, '0') + ')'); pen.fillStyle = smoke; pen.fillRect(x - size, y - size, size * 2, size * 2); }
function glow(pen, x, y, size, color) { pen.save(); pen.globalCompositeOperation = 'lighter'; puff(pen, x, y, size, color); pen.restore(); }
function bird(pen, x, y, size, flap) { const up = Math.sin(flap) * size * .5; pen.moveTo(x - size, y - up); pen.quadraticCurveTo(x - size * .4, y - size * .35 - up * .3, x, y); pen.quadraticCurveTo(x + size * .4, y - size * .35 - up * .3, x + size, y - up); }

function title(pen, name, w, y, rise) {
  const font = (size) => { pen.font = '600 ' + size + 'px "Inter Tight",sans-serif'; }, letters = Math.min(34, w * .07);
  font(letters);
  const wide = pen.measureText(name).width;
  if (wide > w - 40) font(letters * (w - 40) / wide);
  pen.save();
  pen.textAlign = 'center'; pen.shadowColor = 'rgba(0,0,0,.9)'; pen.shadowBlur = 14;
  pen.fillStyle = 'rgba(255,255,255,' + rise + ')'; pen.fillText(name.toLowerCase(), w / 2, y);
  pen.restore();
}

// What plays for each event: how long, what it needs to remember, and how a moment looks. "bang" is when the window shakes.
const SHOWS = { zomboid: {
  rain: { time: 5, set: (w, h, { amount }) => ({ all: drops(Math.min(420, w * h / 2600) * (.25 + amount / 100)), hard: amount / 100 }),
    draw(pen, w, h, t, { all, hard }) { shade(pen, w, h, .2 + hard * .22); rain(pen, w, h, t, all, hard); } },
  storm: { time: 6.4, bang: [1, 3.1, 4.9], set: (w, h) => ({ all: drops(Math.min(520, w * h / 2100)), bolts: [[.24, .16], [.78, .86], [.5, .58]].map(([a, b]) => bolt(w * a, -20, w * b, h * some(.6, .86), Math.min(1, w / 900))) }),
    draw(pen, w, h, t, { all, bolts }) {
      shade(pen, w, h, .5);
      this.bang.forEach((at, i) => { const strong = flash(t - at); if (strong) { pen.fillStyle = 'rgba(176,196,255,' + strong * .3 + ')'; pen.fillRect(0, 0, w, h); strike(pen, bolts[i], strong); } });
      rain(pen, w, h, t, all, 1, .34);
    } },
  clear: { time: 5, set: (w) => ({ birds: many(9, (i) => [i * .5 + some(0, .3), some(-26, 26) - Math.abs(i - 4) * 9, some(6, 10), some(9, 12)]), wide: Math.max(w, 700) }),
    draw(pen, w, h, t, { birds, wide }) {
      const up = ease(t / 1.8), x = w * .74, y = h * (.42 - .28 * up);
      const light = pen.createRadialGradient(x, y, 0, x, y, Math.hypot(w, h) * .9);
      light.addColorStop(0, 'rgba(255,214,140,' + .62 * up + ')'); light.addColorStop(.25, 'rgba(255,164,74,' + .26 * up + ')'); light.addColorStop(1, 'rgba(255,138,42,0)');
      pen.fillStyle = light; pen.fillRect(0, 0, w, h);
      pen.save(); pen.translate(x, y); pen.rotate(t * .07); pen.globalCompositeOperation = 'lighter';
      for (let i = 0; i < 12; i++) { pen.rotate(Math.PI / 6); const ray = pen.createLinearGradient(0, 0, wide, 0); ray.addColorStop(0, 'rgba(255,220,160,' + (i % 2 ? .2 : .11) * up + ')'); ray.addColorStop(1, 'rgba(255,220,160,0)'); pen.fillStyle = ray; pen.beginPath(); pen.moveTo(40, -5); pen.lineTo(wide, -wide * .07); pen.lineTo(wide, wide * .07); pen.lineTo(40, 5); pen.fill(); }
      pen.restore();
      pen.fillStyle = 'rgba(255,240,208,' + up + ')'; pen.beginPath(); pen.arc(x, y, 34, 0, 7); pen.fill();
      pen.strokeStyle = 'rgba(20,14,10,.9)'; pen.lineWidth = 2.4; pen.lineCap = 'round'; pen.beginPath();
      for (const [late, high, size, flap] of birds) bird(pen, -90 + (t - .7) * w * .3 - late * 30, h * .34 + high - t * 16, size, t * flap + late * 5);
      pen.stroke();
    } },
  helicopter: { time: 7.4, set: (w, h) => ({ crowd: strollers(Math.round(6 + w / 150), w, Math.min(150, h * .17)), dust: many(46, () => [some(-1, 1), some(0, 1), some(.5, 1.4)]) }),
    draw(pen, w, h, t, { crowd, dust }, { back }) {
      const way = back ? -1 : 1, size = Math.min(1.15, Math.max(.62, w / 1100)), along = -.2 + 1.45 * (t / 7.4), x = way > 0 ? along * w : w - along * w, y = h * .2 + Math.sin(t * 1.7) * 10;
      const aim = x + Math.sin(t * 1.35) * w * .13 + way * 40, wide = Math.min(210, w * .24), from = [x + way * 26 * size, y + 30 * size];
      shade(pen, w, h, .5); dusk(pen, w, h, h * .16, .5);
      const cone = () => { pen.beginPath(); pen.moveTo(from[0] - 7, from[1]); pen.lineTo(from[0] + 7, from[1]); pen.lineTo(aim + wide, h - 4); pen.lineTo(aim - wide, h - 4); pen.closePath(); };
      const beam = pen.createLinearGradient(0, from[1], 0, h);
      beam.addColorStop(0, 'rgba(255,244,214,.62)'); beam.addColorStop(1, 'rgba(255,236,196,.2)');
      pen.save(); pen.globalCompositeOperation = 'lighter'; pen.fillStyle = beam; cone(); pen.fill(); pen.fillStyle = 'rgba(255,238,200,.3)'; pen.beginPath(); pen.ellipse(aim, h - 5, wide, 13, 0, 0, 7); pen.fill(); pen.restore();
      // They all walk to where the light is. In it you can see them.
      const each = (draw) => { for (const one of crowd) { const at = one.at * w, to = Math.sign(aim - at) || 1; draw({ ...one, x: at + to * Math.min(Math.abs(aim - at) * .5, t * 17 * one.pace), y: h - 2 - (1 - one.deep) * 16, step: one.from + t * 4 * one.pace, way: to }); } };
      each((one) => walker(pen, one));
      pen.save(); cone(); pen.clip(); each((one) => { walker(pen, { ...one, x: one.x - 1.5, y: one.y - 2, color: '#f3dcae' }); walker(pen, { ...one, color: '#25201a' }); }); pen.restore();
      pen.fillStyle = 'rgba(255,226,180,.5)';
      for (const [side, high, own] of dust) { const p = (t * own + high) % 1; pen.globalAlpha = (1 - p) * .7; pen.fillRect(aim + side * wide * (.4 + p * 1.2), h - 8 - p * 70 * high, 2.4, 2.4); }
      pen.globalAlpha = 1;
      helicopter(pen, x, y, size, t, way);
    } },
  gunshot: { time: 5, bang: [.5], set(w, h) {
      const x = w * some(.24, .4), y = h * some(.3, .42), out = many(13, (i) => { const a = i / 13 * 6.28 + some(-.2, .2); let far = 9; return many(6, (n) => { far += n ? some(14, 46) : 0; return [x + Math.cos(a + some(-.09, .09)) * far, y + Math.sin(a + some(-.09, .09)) * far]; }); });
      return { x, y, out, birds: many(14, () => [some(.1, .95), some(-1, 1), some(.6, 1.2), some(14, 20)]), crowd: strollers(Math.round(5 + w / 190), w, Math.min(170, h * .2)) }; },
    draw(pen, w, h, t, { x, y, out, birds, crowd }) {
      const since = t - .5, hit = flash(since);
      shade(pen, w, h, .42); dusk(pen, w, h, h * .2, .7);
      if (since < 0) return;
      if (hit) { pen.fillStyle = 'rgba(255,226,170,' + hit * .42 + ')'; pen.fillRect(0, 0, w, h); }
      if (since < .22) glow(pen, x, y, 210, '255,206,120,' + (1 - since / .22) * .95);
      for (const late of [0, .16, .32]) { const p = (since - late) / 1.5; if (p > 0 && p < 1) { pen.strokeStyle = 'rgba(255,214,150,' + (1 - p) * .4 + ')'; pen.lineWidth = 2; pen.beginPath(); pen.arc(x, y, p * Math.max(w, h) * .7, 0, 7); pen.stroke(); } }
      // a hole in the glass
      pen.save(); pen.globalAlpha = 1 - ease((since - 3) / 1.2); pen.lineCap = pen.lineJoin = 'round';
      const far = Math.min(1, since / .09);
      for (const [wide, color, off] of [[2.4, 'rgba(0,0,0,.55)', 1.2], [1.1, 'rgba(255,255,255,.8)', 0]]) {
        pen.strokeStyle = color; pen.lineWidth = wide; pen.beginPath();
        for (const line of out) line.slice(0, 1 + Math.ceil(5 * far)).forEach(([a, b], n) => (n ? pen.lineTo(a + off, b + off) : pen.moveTo(a + off, b + off)));
        if (far === 1) for (const ring of [2, 3]) out.forEach((line, i) => { if ((i + ring) % 4) { const next = out[(i + 1) % out.length]; pen.moveTo(line[ring][0] + off, line[ring][1] + off); pen.lineTo(next[ring][0] + off, next[ring][1] + off); } });
        pen.stroke();
      }
      pen.fillStyle = '#000'; pen.beginPath(); pen.arc(x, y, 9, 0, 7); pen.fill(); pen.strokeStyle = 'rgba(255,255,255,.75)'; pen.lineWidth = 1.6; pen.stroke();
      pen.restore();
      pen.strokeStyle = '#1b1613'; pen.lineWidth = 2.6; pen.lineCap = 'round'; pen.beginPath();
      for (const [at, side, own, flap] of birds) { const up = since * own * h * .42; bird(pen, at * w + side * since * 70, h * .97 - up, 8 * own, t * flap); }
      pen.stroke();
      // and then they stand up, one by one, to see what that was
      for (const one of crowd) { const up = ease((since - .8 - one.from * .16) / .8); if (up) lit(pen, { ...one, x: one.at * w, y: h + one.tall * (1 - up) * 1.05 + 6 - one.deep * 4, step: one.from + since * 1.2, way: x > one.at * w ? 1 : -1, reach: one.reach * .4 }); }
    } },
  lightning: { time: 3.8, bang: [.45], set(w, h) { const to = w * some(.4, .6); return { to, lines: bolt(to + w * some(-.2, .2), -20, to, h - 14, Math.min(1.1, w / 800)), bits: many(42, () => [some(-1, 1), some(.5, 1), some(1.6, 3)]) }; },
    draw(pen, w, h, t, { to, lines, bits }) {
      const since = t - .45, strong = flash(since);
      shade(pen, w, h, .46);
      if (since < 0) return;
      if (strong) { pen.fillStyle = 'rgba(190,206,255,' + strong * .42 + ')'; pen.fillRect(0, 0, w, h); strike(pen, lines, strong); }
      glow(pen, to, h - 12, 240 * (1 - since * .12), '255,150,60,' + Math.max(0, .75 - since * .25));
      for (let i = 0; i < 5; i++) puff(pen, to + Math.sin(i * 2.1 + since) * 26, h - 20 - since * (34 + i * 13), 34 + since * 22, '120,112,106,' + Math.max(0, .26 - since * .075));
      for (const [side, high, size] of bits) { const y = high * 420 * since - 330 * since * since; if (y > 0) { pen.fillStyle = 'rgba(255,' + Math.round(210 - since * 60) + ',120,' + Math.max(0, 1 - since * .55) + ')'; pen.fillRect(to + side * 210 * since, h - 14 - y, size, size); } }
    } },
  horde: { time: 8, set: (w, h, { amount }) => ({ crowd: strollers(Math.round(Math.min(46, 9 + amount * .22) * Math.min(1, .45 + w / 1500)), w, Math.min(230, h * .27)), way: Math.random() < .5 ? 1 : -1 }),
    draw(pen, w, h, t, { crowd, way }) {
      shade(pen, w, h, .5); dusk(pen, w, h, h * .4);
      for (const one of crowd) {
        // From far to near: the ones in front are bigger, darker and lower
        const size = one.tall * (.62 + one.deep * .5), along = -.35 + one.at * .75 + t * .115 * one.pace * (.75 + one.deep * .4), x = (way > 0 ? along : 1 - along) * w;
        if (x > -size && x < w + size) lit(pen, { ...one, tall: size, x, y: h + 6 - (1 - one.deep) * h * .075, step: one.from + t * 4.4 * one.pace, way });
      }
      for (let i = 0; i < 6; i++) puff(pen, (i / 5 + Math.sin(t * .3 + i) * .06) * w, h, w * .2 + 60, '60,38,22,.34');  // dust
    } },
  item: { time: 5.6, set: (w, h, { name }) => ({ name, bits: many(26, () => [some(-1, 1), some(.45, 1), some(5, 11), some(0, 3)]) }),
    draw(pen, w, h, t, { name, bits }) {
      const land = 1.9, p = Math.min(1, t / land), size = Math.min(120, w * .24), x = w / 2 + Math.sin(t * 2.2) * 46 * (1 - p), ground = h - 26, y = -190 + (ground + 190) * (1 - (1 - p) ** 1.5), sway = Math.sin(t * 2.2) * .13 * (1 - p), since = t - land;
      shade(pen, w, h, .34); dusk(pen, w, h, h * .24, .8);
      const drop = 1 - ease(since / .9);
      pen.save(); pen.translate(x, y - size * .9); pen.rotate(sway);
      if (drop > 0) {  // the parachute, which falls over once it's down
        pen.save(); if (since > 0) { pen.translate(size * .9 * (1 - drop), size * .8 * (1 - drop)); pen.rotate((1 - drop) * 1.2); pen.scale(1, .3 + drop * .7); pen.globalAlpha = drop; }
        pen.strokeStyle = 'rgba(239,238,234,.5)'; pen.lineWidth = 1.4; pen.beginPath(); for (const a of [-1, -.5, 0, .5, 1]) { pen.moveTo(a * size * .3, 0); pen.lineTo(a * size, -size * 1.05); } pen.stroke();
        for (let i = 0; i < 4; i++) { pen.fillStyle = i % 2 ? '#efeeea' : '#ff8a2a'; pen.beginPath(); pen.moveTo((i / 2 - 1) * size, -size * 1.05); pen.quadraticCurveTo((i / 2 - 1) * size * .72, -size * 2, 0, -size * 2.02); pen.quadraticCurveTo(((i + 1) / 2 - 1) * size * .72, -size * 2, ((i + 1) / 2 - 1) * size, -size * 1.05); pen.quadraticCurveTo((i / 2 - .75) * size, -size * 1.2, (i / 2 - 1) * size, -size * 1.05); pen.fill(); }
        pen.restore();
      }
      pen.restore();
      const open = ease((since - .5) / .35), give = since > 0 && since < .25 ? Math.sin(since / .25 * Math.PI) * .1 : 0;
      if (open) { const beam = pen.createLinearGradient(0, y - size * 3.4, 0, y - size * .8); beam.addColorStop(0, 'rgba(255,190,110,0)'); beam.addColorStop(1, 'rgba(255,214,150,' + .6 * open + ')'); pen.fillStyle = beam; pen.beginPath(); pen.moveTo(x - size * .5, y - size * .82); pen.lineTo(x - size * 1.15, y - size * 3.4); pen.lineTo(x + size * 1.15, y - size * 3.4); pen.lineTo(x + size * .5, y - size * .82); pen.fill(); }
      pen.save(); pen.translate(x, y); pen.rotate(sway); pen.scale(1 + give, 1 - give);
      const a = size * .55, b = size * .82;
      pen.fillStyle = '#6a431f'; pen.fillRect(-a, -b, a * 2, b); pen.strokeStyle = '#2b1a0c'; pen.lineWidth = 3; pen.beginPath(); for (const n of [.33, .66]) { pen.moveTo(-a, -b * n); pen.lineTo(a, -b * n); } pen.stroke();
      pen.strokeStyle = '#8f5e2f'; pen.lineWidth = size * .1; pen.strokeRect(-a + size * .05, -b + size * .05, a * 2 - size * .1, b - size * .1); pen.beginPath(); pen.moveTo(-a + 8, -8); pen.lineTo(a - 8, -b + 8); pen.stroke();
      pen.translate(-a, -b); pen.rotate(-open * 1.9); pen.fillStyle = '#8f5e2f'; pen.fillRect(-4, -size * .13, a * 2 + 8, size * .13); pen.restore();
      if (since > 0 && since < 1) for (const side of [-1, 1]) puff(pen, x + side * size * (.6 + since * .9), ground, 46 + since * 40, '170,130,96,' + .4 * (1 - since));
      if (!open) return;
      const later = since - .5;
      for (const [side, high, big, turn] of bits) {
        const fade = Math.max(0, 1 - later * .42), up = high * size * 5.4 * later - size * 2.2 * later * later, s = big * fade * (.6 + .4 * Math.sin(later * 9 + turn)), px = x + side * size * 1.9 * later, py = y - size * .8 - up;
        pen.fillStyle = turn > 1.5 ? 'rgba(255,214,140,' + fade + ')' : 'rgba(239,238,234,' + fade + ')'; pen.beginPath(); for (let i = 0; i < 8; i++) { const r = i % 2 ? s * .28 : s, d = i * Math.PI / 4 + turn; pen[i ? 'lineTo' : 'moveTo'](px + Math.cos(d) * r, py + Math.sin(d) * r); } pen.fill();
      }
      title(pen, name, w, y - size * (1.1 + ease(later / .7) * .75), ease(later / .7));
    } },
  vehicle: { time: 5.8, set: (w, h, { name }) => ({ name }),
    draw(pen, w, h, t, { name }) {
      const size = Math.min(1.7, Math.max(1, w / 760)), stop = 1.7, p = Math.min(1, t / stop), x = -230 * size + (w / 2 + 230 * size) * (1 - (1 - p) ** 2.4), ground = h - 12, since = t - stop;
      const dip = p < 1 ? .035 * p : .035 * Math.exp(-since * 5) * Math.cos(since * 13), blink = since > .9 && since < 1.05 || since > 1.25 && since < 1.4;
      shade(pen, w, h, .42); dusk(pen, w, h, h * .24, .9);
      for (let i = 0; i < 6; i++) { const age = t - .35 - i * .22; if (age > 0 && age < 1.5) puff(pen, -230 * size + (w / 2 + 230 * size) * (1 - (1 - Math.min(1, (t - age) / stop)) ** 2.4) - 70 * size, ground - 10 - age * 24, 24 + age * 46, '176,150,128,' + .3 * (1 - age / 1.5)); }
      pen.fillStyle = 'rgba(0,0,0,.6)'; pen.beginPath(); pen.ellipse(x, ground + 1, 104 * size, 6, 0, 0, 7); pen.fill();
      car(pen, x, ground, size, t, dip, since > 2.4 ? 0 : blink ? .25 : 1);
      if (since > .9) {  // beep beep
        for (const late of [.9, 1.25]) { const q = (since - late) / .55; if (q > 0 && q < 1) { pen.strokeStyle = 'rgba(255,220,160,' + (1 - q) + ')'; pen.lineWidth = 2.6; pen.beginPath(); for (const r of [16, 28]) { pen.moveTo(x + (100 + r * (1 + q)) * size, ground - 30 * size); pen.arc(x + 96 * size, ground - 30 * size, r * (1 + q) * size, -.6, .6); } pen.stroke(); } }
        const rise = ease((since - .9) / .6);
        title(pen, name, w, ground - (92 + rise * 14) * size, rise);
      }
    } },
} };
SHOWS.zomboid.leave = SHOWS.zomboid.helicopter;

// One canvas over everything, also over the window. It can't be pressed, and it goes away by itself.
let playing = 0;
function play(name, more) {
  const show = SHOWS[gameOf()][name], stage = $('eventsStage'), pen = stage.getContext('2d');
  cancelAnimationFrame(playing);
  if (calm.matches || !show || document.hidden) return;
  if (stage.showPopover) { if (stage.matches(':popover-open')) stage.hidePopover(); stage.showPopover(); } else stage.classList.add('on');
  const w = innerWidth, h = innerHeight, sharp = Math.min(1.5, window.devicePixelRatio || 1);  // sharper isn't seen while it moves, and this is easy on phones
  stage.width = w * sharp;
  stage.height = h * sharp;
  const kept = show.set(w, h, more), bangs = [...(show.bang || [])], options = { ...more, back: name === 'leave' };
  let began = 0;
  const frame = (now) => {
    began ||= now;
    const t = (now - began) / 1000;
    if (t >= show.time) return endShow();
    pen.setTransform(sharp, 0, 0, sharp, 0, 0);
    pen.clearRect(0, 0, w, h);
    stage.style.opacity = Math.min(1, t / .3, (show.time - t) / .7);
    show.draw(pen, w, h, t, kept, options);
    if (bangs.length && t >= bangs[0]) {
      bangs.shift();
      buzz([40, 30, 70]);
      moves($('events'), [0, -7, 6, -5, 3, -2, 0].map((x, i) => ({ transform: 'translate(' + x + 'px,' + (i % 2 ? 3 : -2) * (i && i < 6) + 'px)' })), 420, null, 'linear');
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

// The view from the window. "set" draws what stands still, once, and "draw" what moves over it, with the weather and the time you made.
let sky = '', hour = '', gazing = 0;
const VIEWS = { zomboid: {  // a road out of town, one of them on it
  set(town, w, h) {
    const ground = h - 16;
    const air = town.createLinearGradient(0, 0, 0, h);
    for (const [at, color] of [[0, '#0e0b0a'], [.45, '#3a1f12'], [.78, '#a4501c'], [.88, '#ff8a2a'], [1, '#1a100a']]) air.addColorStop(at, color);
    town.fillStyle = air; town.fillRect(0, 0, w, h);
    glow(town, w * .72, ground - 6, 90, '255,196,120,.75');
    town.fillStyle = '#4a2612'; town.beginPath(); town.moveTo(0, h);  // the woods, far away
    for (let x = 0; x <= w; x += 5) town.lineTo(x, ground - 13 - Math.abs(Math.sin(x * .7) * 5 + Math.sin(x * .13) * 7) - (x % 10 ? 4 : 0));
    town.lineTo(w, h); town.fill();
    town.fillStyle = '#120c08';
    const house = (x, wide, tall, roof) => { town.fillRect(x, ground - tall, wide, tall + 2); town.beginPath(); town.moveTo(x - 5, ground - tall); town.lineTo(x + wide / 2, ground - tall - roof); town.lineTo(x + wide + 5, ground - tall); town.fill(); };
    house(w * .05, 52, 26, 19); house(w * .05 + 62, 30, 19, 0); house(w * .3, 42, 23, 16); house(w * .87, 48, 27, 20);
    town.fillRect(w * .05 + 38, ground - 46, 7, 14);
    town.fillRect(w * .55, ground - 58, 26, 20); town.beginPath(); town.moveTo(w * .55 - 3, ground - 58); town.lineTo(w * .55 + 13, ground - 68); town.lineTo(w * .55 + 29, ground - 58); town.fill();  // the water tower
    for (const leg of [2, 12, 22]) town.fillRect(w * .55 + leg, ground - 40, 2.4, 40);
    town.fillStyle = '#ffc070'; town.fillRect(w * .3 + 9, ground - 16, 7, 8);  // someone's still home
    town.strokeStyle = '#120c08'; town.lineWidth = 1;
    for (let x = w * .02, step = w / 4.2; x < w + step; x += step) { town.fillStyle = '#120c08'; town.fillRect(x, ground - 62, 2.6, 64); town.fillRect(x - 9, ground - 58, 21, 2.2); town.beginPath(); for (const side of [-8, 10]) { town.moveTo(x + side, ground - 58); town.quadraticCurveTo(x + step / 2 + side, ground - 43, x + step + side, ground - 58); } town.stroke(); }
    town.fillStyle = '#0b0807'; town.fillRect(0, ground, w, 20);
    town.fillStyle = 'rgba(255,190,120,.35)'; for (let x = 6; x < w; x += 34) town.fillRect(x, ground + 9, 15, 1.4);
    return { ground, all: drops(90) };
  },
  draw(pen, w, h, t, { ground, all }) {
    const way = Math.floor(t / 60) % 2 ? -1 : 1, along = (t % 60) / 60;
    if (sky && sky !== 'clear') { shade(pen, w, h, .44); if (sky === 'storm') { const strong = flash(t % 5.3); if (strong) { pen.fillStyle = 'rgba(176,196,255,' + strong * .35 + ')'; pen.fillRect(0, 0, w, h); } } }
    if (sky === 'clear') glow(pen, w * .72, h * .3, 120, '255,220,150,.5');
    walker(pen, { tall: 34, lean: .24, reach: .7, hair: 2, x: (way > 0 ? along : 1 - along) * (w + 60) - 30, y: ground + 6, step: t * 3, way });
    if (sky && sky !== 'clear') rain(pen, w, h, t, all, .3, sky === 'storm' ? .34 : .16);
  } } };
function lookOutside() {
  const view = $('eventsView'), pen = view.getContext('2d'), w = view.clientWidth || 500, h = view.clientHeight || 130, sharp = Math.min(2, window.devicePixelRatio || 1), still = document.createElement('canvas'), scene = VIEWS[gameOf()];
  view.width = still.width = w * sharp;
  view.height = still.height = h * sharp;
  const first = still.getContext('2d');
  first.scale(sharp, sharp);
  const kept = scene.set(first, w, h);
  cancelAnimationFrame(gazing);
  const frame = (now) => {
    if (!$('events').open) { gazing = 0; return; }
    pen.setTransform(1, 0, 0, 1, 0, 0);
    pen.globalAlpha = 1;
    pen.drawImage(still, 0, 0);
    pen.setTransform(sharp, 0, 0, sharp, 0, 0);
    scene.draw(pen, w, h, now / 1000, kept);
    if (!calm.matches) gazing = requestAnimationFrame(frame);
  };
  frame(calm.matches ? 25000 : performance.now());
}
