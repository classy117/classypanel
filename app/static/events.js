'use strict';
// The actions window: the owner makes something happen in the world, like rain or a horde. In the code those are events. It opens from the overview, and only for a game that
// has a list in EVENTS. The panel sends it to the game (see "events" in games.py). This has the lists and the window. view.js has the small window on the
// world and plays what you see: shows.js for the actions, gifts.js for what comes out of the box, and journey.js for the walk that never ends.
//
// An event: id, name, about and "said" (what the window says once it happened). With "levels", "who" or "what" it asks first. "sometimes" is another
// look for the same event, which plays one time in so many.
const EVENTS = {
  zomboid: [
    { name: 'weather', about: 'rain stays until you clear the sky. a storm lasts about a day in the game.', wide: 3, list: [
      { id: 'rain', sky: true, name: 'rain', said: 'it\'s raining over knox country.', levels: [['a drizzle', 20], ['rain', 55], ['pouring', 100]], ask: 'how hard?' },
      { id: 'storm', sky: true, name: 'storm', said: 'a storm is rolling in.' },
      { id: 'clear', sky: true, name: 'clear sky', said: 'the sun is coming through.' }] },
    { name: 'trouble', about: '', people: true, wide: 2, list: [
      { id: 'helicopter', name: 'helicopter', about: 'all zombies hear it.', said: 'you can hear it in the distance.' },
      { id: 'gunshot', name: 'gunshot', about: 'far off. zombies hear it.', said: 'someone fired a shot, far away.' },
      { id: 'lightning', name: 'lightning', about: 'a flash and thunder, no bolt.', said: 'the sky lit up over {who}.', who: true, go: 'light up the sky' },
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

// ---------- minecraft ----------

EVENTS.minecraft = [
  { name: 'weather', about: 'after a while it changes by itself again.', wide: 3, list: [
    { id: 'rain', sky: true, name: 'rain', said: 'it\'s raining on everyone\'s roof.', sometimes: { in: 4, id: 'snow', said: 'it\'s raining. where it\'s cold, that\'s snow.' } },
    { id: 'storm', sky: true, name: 'storm', said: 'a thunderstorm is rolling in.' },
    { id: 'clear', sky: true, name: 'clear sky', said: 'the clouds are gone.' }] },
  { name: 'time of day', about: '', wide: 3, list: [
    { id: 'sunrise', name: 'sunrise', said: 'good morning, everyone.', hour: 5.5 },
    { id: 'sunset', name: 'sunset', said: 'the sun is going down. time for bed.', hour: 18.5 },
    { id: 'midnight', name: 'midnight', said: 'it\'s the middle of the night.', hour: 0 }] },
  { name: 'trouble', about: '', people: true, wide: 2, list: [
    { id: 'hiss', name: 'creeper', about: 'only the sound.', said: '{who} heard that.', who: true, go: 'scare them' },
    { id: 'dark', name: 'darkness', about: 'for 15 seconds.', said: '{who} can\'t see a thing.', who: true, go: 'turn off the lights' },
    { id: 'lightning', name: 'lightning', about: 'can start a fire.', said: 'that was close, {who}.', who: true, go: 'let it strike' },
    { id: 'monsters', name: 'monsters', about: 'right around someone.', said: 'they found {who}.', who: true, what: 'monsters', levels: [['3', 3], ['5', 5], ['10', 10], ['20', 20]], ask: 'how many?', first: 1, go: 'send them' }] },
  { name: 'gifts', about: '', people: true, wide: 2, list: [
    { id: 'item', name: 'item', about: 'into someone\'s inventory.', said: '{who} has it now.', who: true, what: 'items', levels: [['1', 1], ['5', 5], ['16', 16], ['64', 64]], ask: 'how many?', first: 0, go: 'give it' },
    { id: 'fireworks', name: 'fireworks', about: 'all around someone.', said: 'look up, {who}!', who: true, go: 'light them' }] }];
GIVE.minecraft = {
  items: { find: 'search all items', all: allItems, first: ['diamond', 'golden_apple', 'ender_pearl', 'cooked_beef', 'iron_ingot', 'torch', 'elytra', 'totem_of_undying', 'netherite_ingot', 'experience_bottle', 'diamond_pickaxe', 'cake'] },
  monsters: { all: async () => ['zombie', 'skeleton', 'spider', 'creeper', 'slime', 'witch', 'pillager'].map((id) => [id, id, '']), called: { creeper: 'does blow up' } } };
Object.assign(DRAWN, {
  sunrise: 'M2.4 18.6h19.2M6.4 18.4a5.6 5.6 0 0 1 11.2 0M3 11.4l1.6 1.2M21 11.4l-1.6 1.2M12 9.4V3M9.2 5.6L12 2.8l2.8 2.8',
  sunset: 'M2.4 18.6h19.2M6.4 18.4a5.6 5.6 0 0 1 11.2 0M3 11.4l1.6 1.2M21 11.4l-1.6 1.2M12 2.6V9M9.2 6.4L12 9.2l2.8-2.8',
  midnight: 'M19.8 14.6A8.2 8.2 0 0 1 9.4 4.2a8.2 8.2 0 1 0 10.4 10.4zM16.4 4.4v3M14.9 5.9h3',
  hiss: 'M7 3h10v8H7zM9 11h6v6H9zM6.4 17h4.8v3.8H6.4zM12.8 17h4.8v3.8h-4.8zM10 6.4v1.2M14 6.4v1.2',
  dark: 'M2.8 12S6 6 12 6s9.2 6 9.2 6-3.2 6-9.2 6-9.2-6-9.2-6zM12 9.4a2.6 2.6 0 1 0 0 5.2 2.6 2.6 0 0 0 0-5.2zM4.4 19.6L19.6 4.4',
  monsters: 'M3.6 3.4h6.2v6.2H3.6zM4.6 9.6h4.2v6.6H4.6zM8.8 11.4h4M4.6 16.2v4.6M8.8 16.2v4.6M14.8 6.6h5.4V12h-5.4zM15.6 12h3.8v4.8h-3.8zM15.6 16.8v4M19.4 16.8v4',
  fireworks: 'M12 9.2V3M12 14.8V21M9.2 12H3M14.8 12H21M10 10L6 6M14 10l4-4M10 14l-4 4M14 14l4 4',
});

// All items are in the names the console suggests as well, which come on their own.
async function allItems() {
  loadNames();
  const script = $('gameNames');
  if (!globalThis.GAME_NAMES && script) await new Promise((done) => { script.addEventListener('load', done); script.addEventListener('error', done); });
  const ids = globalThis.GAME_NAMES?.item ? GAME_NAMES.item.split(' ') : GIVE.minecraft.items.first;
  return ids.map((id) => [id, id.replaceAll('_', ' '), '']);
}

// ---------- while a server is off ----------

// What you can do then. It only starts one of the stories in the view, on this screen.
const IDLE = {
  minecraft: { name: 'out in the dark', about: 'only on your screen. start the server for the real ones.', list: [
    { id: 'nest', name: 'poke a cobweb', about: 'someone lives there.' }, { id: 'runaway', name: 'push a minecart', about: 'see what\'s in it.' }, { id: 'eyes', name: 'blow out the torch', about: 'what could happen?' }, { id: 'break', name: 'light a campfire', about: 'somebody will come.' },
    { id: 'icicle', name: 'shout in an ice cave', about: 'mind your head.' }, { id: 'statues', name: 'turn your back', about: 'on the pale garden, that is.' }] },
  zomboid: { name: 'inside the house', about: 'only on your screen. start the server for the real ones.', list: [
    { id: 'cheese', name: 'drop some cheese', about: 'don\'t blink.' }, { id: 'signal', name: 'hit the tv', about: 'that always helps.' }, { id: 'power', name: 'try the lamp', about: 'is there power?' }, { id: 'knock', name: 'listen at the door', about: 'it\'s quiet. too quiet.' },
    { id: 'radio', name: 'turn the radio on', about: 'is anyone there?' }, { id: 'phone', name: 'wait by the phone', about: 'who still calls?' }] },
};
Object.assign(DRAWN, {
  nest: 'M12 3v18M4.2 7.5l15.6 9M4.2 16.5l15.6-9M12 7.4l4 2.3v4.6l-4 2.3-4-2.3V9.7z',
  runaway: 'M2.6 7.4h18.8M4.2 7.4l1.6 8.6h12.4l1.6-8.6M10 18.4a1.8 1.8 0 1 1-3.6 0 1.8 1.8 0 0 1 3.6 0zM17.6 18.4a1.8 1.8 0 1 1-3.6 0 1.8 1.8 0 0 1 3.6 0z',
  eyes: 'M10 12h4v9.4h-4zM10 12l-1.4-3L12 3l3.4 6-1.4 3',
  break: 'M4 20.4l16-4.4M4 16l16 4.4M12 3c.6 3.4 4.6 4.6 4.6 8a4.6 4.6 0 0 1-9.2 0c0-1.8 1.2-2.6 1.8-3.8.8.6 1.2 1 1.4 1.8C11.8 7.4 12.4 5 12 3z',
  icicle: 'M3 4h18M5.4 4l2.2 8 2.2-8M9.8 4L13 20.4 16.2 4M16.2 4l1.6 6 1.6-6',
  statues: 'M9 10h6v11H9zM9 10V6.4h6V10M9.4 6.4L7 2.8M14.6 6.4L17 2.8M9 13.4L4.4 10.2M15 13.4l4.6-3.2M10.8 8.2h.1M13.2 8.2h.1',
  cheese: 'M3 17.6V12L17.6 5a6 6 0 0 1 3.4 5.4v7.2zM3 12h18M8.6 15.4h.1M15.4 14.6h.1',
  signal: 'M3.6 8.4h16.8v11.2H3.6zM8 3.2l4 5 4.6-4.4M7 11.6h7v5H7zM17.4 12h.1M17.4 15.4h.1',
  radio: 'M3 9h18v11.4H3zM6.6 9L17 3M8 12.2a2.6 2.6 0 1 1 0 5.2 2.6 2.6 0 0 1 0-5.2zM14 12.6h4M14 16.6h4',
  phone: 'M3 10.4c0-7 18-7 18 0v1.4h-5.2V9.4H8.2v2.4H3zM8.2 11.8L5 20.4h14l-3.2-8.6M12 13.6a2 2 0 1 1 0 4 2 2 0 0 1 0-4z',
  power: 'M12 2.6v4.8M8.6 7.4h6.8l4.6 8H4zM9.6 15.6a2.5 2.5 0 0 0 4.8 0M12 19.6v1.8',
  knock: 'M6 21V3h12v18M3.6 21h16.8M14.8 12.2h.1M2.6 8.6l18.8-2M2.6 14.6l18.8 2.4',
});

// ---------- the window ----------

const acts = () => owner() || last.version === 'demo';  // the owner, and who looks around in the Windows app's demo
const eventful = () => Boolean(last && EVENTS[gameOf()] && last.can?.includes('events') && acts() && last.status === 'online');
// Off, or on its way on or off. Then the view is somewhere else, and the actions only do something there.
const asleep = () => Boolean(last && EVENTS[gameOf()] && last.can?.includes('events') && acts() && ['offline', 'starting', 'stopping', 'restoring'].includes(last.status));
const placeOf = () => gameOf() + (asleep() ? ' off' : '');
const gameOf = () => (last.can?.includes('options') ? 'zomboid' : 'minecraft');
let picked = null, things = {}, helicopters = {};  // the event that's asking: { event, who, what, level }, what there is to give on each server, and until when one is flying

function drawEvents() {
  drawStrip();
  if (!$('events').open) return;
  if (!eventful() && !asleep()) return $('events').close();
  setText('eventsAbout', asleep() ? 'nobody\'s playing now, but it isn\'t empty here.' : 'things you can make happen in the world, right now.');
  if (asleep()) { if (picked) backToEvents(); return drawIdle(); }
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
function drawIdle() {
  const { name, about, list } = IDLE[gameOf()], key = [current, 'off'].join();
  if ($('eventsList').dataset.key === key) return;
  $('eventsList').dataset.key = key;
  const part = make('section'), tiles = make('div', 'tiles');
  tiles.style.setProperty('--n', 2);
  tiles.append(...list.map((event) => { const button = tile(event, calm.matches); button.onclick = () => { $('eventsSaid').textContent = ''; panes.eventsView?.start(event.id); $('events').scrollTo({ top: 0, behavior: 'smooth' }); }; return button; }));
  part.append(make('h3', '', name), make('small', '', calm.matches ? 'your device asks for less motion, so these stay still.' : about), tiles);
  $('eventsList').replaceChildren(part);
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
  if (window.IntersectionObserver) new IntersectionObserver((all) => { if (panes.overView) { panes.overView.near = all.at(-1).isIntersecting; wake(); } }).observe($('overView'));
  $('eventsView').onclick = (event) => panes.eventsView?.press(event);
  $('eventsClose').onclick = () => $('events').close();
  $('events').onclose = () => { picked = null; delete panes.eventsView; wake(); };
  $('eventBack').onclick = () => { backToEvents(); drawEvents(); };
  $('eventFind').oninput = () => { if (picked && picked.all) drawWhat(); };
  $('eventStep').onsubmit = (submit) => {
    submit.preventDefault();
    if (!$('eventGo').disabled && !$('eventGo').hidden) happen($('eventGo'), picked.event, { who: picked.event.who && picked.who, what: picked.what, amount: picked.level });
  };
}
function openEvents() {
  if (!eventful() && !asleep()) return;
  $('eventsSaid').textContent = '';
  $('eventsList').dataset.key = '';
  backToEvents();
  $('events').showModal();
  drawEvents();
  $('events').scrollTop = 0;
  lookOutside('eventsView');
  sayOutside();
  if (eventful()) askOutside();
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
    const button = make('button', 'btn small one'), drawn = giftIcon(one[0]);
    button.type = 'button';
    button.append(...(drawn ? [drawn] : []), make('span', '', one[1]));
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
      if (event.sky || event.hour !== undefined) {
        waits = Date.now() + 20000;
        if (event.sky && now.id !== 'snow' && sky === 'snow') sky = 'rain';  // this time it's just rain
        nowOutside(event.sky ? now.id : sky, event.hour ?? hour);
        clearTimeout(asks); asks = setTimeout(askOutside, 6000);
      }
      saying(now.said.replace('{who}', who || ''));
      if (picked) backToEvents();
      drawEvents();
      $('events').scrollTo({ top: 0, behavior: calm.matches ? 'auto' : 'smooth' });
      play(now.id, { amount: amount || 1, what: what && what[0], name: what ? (amount > 1 ? amount + ' × ' : '') + what[1] : '' });
    } catch (error) { eventFailed(error); }
  });
}
