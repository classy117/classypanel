'use strict';
// Two made-up servers to look around in, one of each game: the panel's real page, with answers from here instead of from a server. The
// Windows app and the demo on the website (see site/build.sh) both use it. It starts from demo.json, where times are how long ago
// something was. What you press really happens, but only on this page: nothing leaves it, and loading it again starts over.
(() => {
  const base = new URL('.', document.currentScript.src), real = window.fetch.bind(window);
  // Each minecraft server has its own mods, worlds and settings. What happens later happens to the one that it was for.
  let using = {};
  const isZ = (server) => /^zomboid/.test(server.id);
  const later = (seconds, work) => { const whose = { ...using }; return setTimeout(() => { const now = { ...using }; use(whose.minecraft); use(whose.zomboid); work(); use(now.minecraft); use(now.zomboid); }, seconds * 1000); }, pick = (list) => list[Math.floor(Math.random() * list.length)];
  const refuse = (error, status = 409) => { throw Object.assign(new Error(error), { status }); };
  const NOT_HERE = 'this is a demo, so that isn\'t in here. everything else you press works, and nothing can break.';
  window.classypanelDemo = true;  // so pcs.js stays out of the way
  const OWNER = { id: '', name: 'owner', role: 'owner', console: true };
  const servers = {};
  let tabs, allTabs, helpers;

  // ---------- what the panel would know ----------

  function fresh(value, now) {
    if (Array.isArray(value)) return value.forEach((one) => fresh(one, now));
    if (!value || typeof value !== 'object') return;
    for (const [key, one] of Object.entries(value)) {
      if (['time', 'next', 'seen', 'first'].includes(key) && Number.isInteger(one)) value[key] = now + one;
      else if (key === 'points') for (const point of one) point[0] += Math.floor(now / 1000);
      else if (key === 'visits') for (const visit of one) visit.forEach((time, i) => { if (Number.isInteger(time)) visit[i] = now + time; });
      else fresh(one, now);
    }
  }

  const ready = real(new URL('demo.json', base)).then((response) => response.json()).then((all) => {
    const now = Date.now();
    fresh(all, now);
    contents = all.packs;
    tabs = allTabs = all.minecraft.state.servers;
    helpers = [{ id: 'h1', name: 'MossyMo', role: 'moderator', console: false, joined: now - 3 * 86400000, invited: false, expired: false, invite_until: null }];
    for (const id of ['minecraft', 'zomboid']) {
      const { state, players, people, events, history, things } = all[id];
      servers[id] = { id, state, list: players, people, events: events.events, history, things, told: [], status: 'online', since: now - state.uptime * 1000, lines: state.log.lines,
        here: [...state.players.names], max: state.players.max, memory: state.memory.used, job: null, waits: null, plan: null, unapplied: [] };
    }
    for (const server of Object.values(servers)) live(server);
  });

  // How the memory of this made-up computer is used, counted the way app/room.py does.
  const ON_ITS_OWN = 1.9;
  let PC = 15.4;
  const may = (server) => { const gb = server.gb || server.state.memory.limit / 2 ** 30; return (isZ(server) ? gb + 2 : gb * 1.1 + .3) * 2 ** 30; };
  function space() {
    const all = Object.values(servers).map((server) => ({ id: server.id, name: server.state.name, on: server.status !== 'offline', used: server.status !== 'offline' ? server.memory : 0, set: server.gb || server.state.memory.limit / 2 ** 30, most: may(server) }));
    return { total: PC * 2 ** 30, free: (PC - ON_ITS_OWN + .5) * 2 ** 30 - all.reduce((sum, one) => sum + one.used, 0), system: ON_ITS_OWN * 2 ** 30, servers: all };
  }
  const soonest = (hours) => Math.min(...[0, 1].flatMap((day) => (hours || []).map((hour) => { const at = new Date(); at.setHours(hour + day * 24, 0, 0, 0); return at.getTime(); })).filter((at) => at > Date.now()));
  function state(server, cursor) {
    const up = server.status === 'online', { state: s, here } = server, from = Number((/^demo-(\d+)$/.exec(cursor) || [])[1] ?? -1), known = from >= 0 && from <= server.lines.length;
    const saving = server.saving && { step: 'backup', alone: true, time: server.saving, error: null, steps: [{ id: 'backup', label: 'back up the world', state: 'now', began: server.saving, expect: 8 }] };
    return { ...s, usual: { starting: 5, stopping: 3 }, game_version: isZ(server) ? '42.19' : '26.4.1', servers: tabs.map((one) => ({ ...one, on: Boolean(servers[one.id]) && servers[one.id].status !== 'offline' })), me: OWNER, now: Date.now(), status: server.status, can: [...s.can.filter((one) => one !== 'schedule'), 'restore', 'times', 'memory', 'copies', 'schedule', isZ(server) ? 'workshop' : 'updates'],
      uptime: ['online', 'starting'].includes(server.status) ? Math.floor((Date.now() - server.since) / 1000) : null,
      players: up ? { online: here.length, max: server.max, names: here, ids: Object.fromEntries(server.list.players.map((p) => [p.name, p.id])) } : null,
      memory: { ...s.memory, own: true, limit: ((up && server.has) || server.gb || s.memory.limit / 2 ** 30) * 2 ** 30, chosen: server.gb || s.memory.limit / 2 ** 30, least: isZ(server) ? 2 : 1, most: Math.floor(isZ(server) ? PC - ON_ITS_OWN - 2 : (PC - ON_ITS_OWN - .3) / 1.1), total: Math.round(PC), used: up ? Math.round(server.memory * (1 + Math.sin(Date.now() / 9000) / 150)) : null }, pace: up ? { ...s.pace, load: s.pace.load + Math.sin(Date.now() / 7000) / 50 } : null,
      log: { reset: !known, cursor: 'demo-' + server.lines.length, lines: server.lines.slice(known ? from : 0) }, unapplied: server.unapplied, when_empty: server.waits, restarts_at: server.plan,
      disk: { ...s.disk, worlds: 9.4e9, backups: Object.values(servers).reduce((all, one) => all + one.state.backups.items.reduce((sum, b) => sum + b.size, 0), 0) },
      job: working(server) ? server.job : saving || server.job, backups: { ...s.backups, next: soonest(s.backups.hours), running: Boolean(server.saving) } };
  }

  // ---------- things that happen ----------

  const say = (server, text, chat) => server.lines.push({ time: Date.now(), level: 'INFO', text, ...(chat && { chat }) });
  const talk = (server, who, text) => say(server, '<' + who + '> ' + text, { who, text, kind: 'says' });
  const tell = (server, text) => say(server, '[Server] ' + text, { who: '', text, kind: 'server' });
  const note = (server, text) => server.events.unshift({ time: Date.now(), text, bad: false });
  const find = (server, name) => server.list.players.find((p) => p.name.toLowerCase() === String(name).toLowerCase());
  const CHATTER = { minecraft: ['anyone got spare iron?', 'the new farm works!', 'brb, making tea', 'creeper. never mind, fence is gone', 'i put your boots back in the chest', 'can we get a road to the mill?', 'sunset looks so good from up here', 'who named the cow gerald'],
    zomboid: ['found a sledgehammer!!', 'don\'t open the garage', 'we need more nails', 'the car is out of gas again', 'it\'s getting dark, come home', 'heard a helicopter, stay inside', 'soup is ready', 'that was a lot of them'] };
  const ANSWERS = ['hi!', 'hey owner', 'ok!', 'thanks for the server', 'yes boss', 'haha'];

  function join(server, name) {
    if (server.status !== 'online' || server.here.includes(name)) return;
    server.here.push(name);
    const one = find(server, name);
    if (one) { one.seen = Date.now(); server.people[one.id]?.visits.unshift([Date.now(), null]); }
    say(server, name + ' joined the game', { who: '', text: name + ' joined the game' });
  }
  function leave(server, name) {
    if (!server.here.includes(name)) return;
    server.here = server.here.filter((one) => one !== name);
    const one = find(server, name), visit = one && server.people[one.id]?.visits[0];
    if (one) one.seen = Date.now();
    if (visit && !visit[1]) visit[1] = Date.now();
    say(server, name + ' left the game', { who: '', text: name + ' left the game' });
  }
  function live(server) {
    const told = [];
    const next = () => later(20 + Math.random() * 30, () => {
      if (server.status === 'online' && server.here.length && !document.hidden) {
        if (told.length === CHATTER[isZ(server) ? 'zomboid' : 'minecraft'].length) told.length = 0;
        const line = pick(CHATTER[isZ(server) ? 'zomboid' : 'minecraft'].filter((one) => !told.includes(one)));
        told.push(line);
        talk(server, pick(server.here), line);
      }
      next();
    });
    next();
    const away = server.list.players.find((p) => !server.here.includes(p.name));
    later(50, () => { if (!find(server, away.name)?.banned && find(server, away.name)) join(server, away.name); });
  }

  // ---------- on, off, and jobs with steps ----------

  const working = (server) => Boolean(server.job) && !['ready', 'done', 'failed'].includes(server.job.step);
  function begin(server, steps, first) {
    server.job = { time: Date.now(), error: null, steps: steps.map(([id, label, expect]) => ({ id, label, expect, state: 'todo' })) };
    step(server, first || steps[0][0]);
  }
  function step(server, id, name) {
    const now = server.job.steps.find((one) => one.state === 'now'), next = server.job.steps.find((one) => one.id === id);
    if (now) Object.assign(now, { state: 'done', seconds: Math.round((Date.now() - now.began) / 1000) });
    if (next) Object.assign(next, { state: 'now', began: Date.now() });
    server.job.step = name || id;
  }
  const finish = (server, done, last = 'done') => { step(server, last); Object.assign(server.job, { done, ended: Date.now() }); };
  function goOff(server) {
    for (const name of [...server.here]) leave(server, name);
    Object.assign(server, { status: 'offline', waits: null, unapplied: [] });
    say(server, 'Saved the game');
    note(server, 'the server stopped');
  }
  function goOn(server, names) {
    Object.assign(server, { status: 'online', since: Date.now() });
    say(server, 'Done! The server is online.');
    server.has = server.gb;
    note(server, 'the server started');
    names.forEach((name, i) => later(3 + i * 3, () => join(server, name)));
  }
  function power(server, action, then = () => {}) {
    const names = server.here.length ? [...server.here] : server.told;
    server.told = names;
    server.status = 'stopping';
    later(3, () => {
      goOff(server);
      if (action === 'stop') return then();
      Object.assign(server, { status: 'starting', since: Date.now() });
      if (working(server)) step(server, 'starting');
      later(5, () => { goOn(server, names); then(); });
    });
  }
  function warned(server, action, why) {
    note(server, action === 'stop' ? 'you stopped the server' : 'you restarted the server');
    if (!server.here.length) return power(server, action);
    const stop = action === 'stop';
    begin(server, stop ? [['warning', 'warn the players', 12], ['stop', 'save and stop the server', 3]] : [['warning', 'warn the players', 12], ['restart', 'save and restart the server', 3], ['starting', 'wait until it\'s online', 5]]);
    tell(server, (why ? 'Reason: ' + why + '. ' : '') + server.state.name + (stop ? ' closes' : ' restarts') + ' in 30 seconds. The world is saved first. (time goes faster in this demo.)');
    server.count = later(12, () => {
      server.count = 0;
      step(server, action);
      power(server, action, () => finish(server, stop ? 'the server is off. the world was saved.' : 'the server is back online.'));
    });
  }
  function save(server, then = () => {}) {
    server.saving = Date.now();
    later(8, () => {
      const items = server.state.backups.items, size = Math.round(items[0] ? items[0].size * 1.004 : server.memory / 2);
      items.unshift({ id: 'demo-' + Date.now(), time: Date.now(), size, kept: false });
      server.saving = 0;
      note(server, 'backup made, ' + (size > 1e9 ? (size / 2 ** 30).toFixed(1) + ' gb' : Math.round(size / 1e6) + ' mb'));
      later(4, () => { server.state.backups.copies.forEach((copy) => { copy.time = Date.now(); note(server, 'backup copied to ' + copy.name); }); });
      then();
    });
  }

  // ---------- players and the console ----------

  function player(server, { do: what, name = '', id }) {
    const { list } = server;
    if (what === 'whitelist-on' || what === 'whitelist-off') { list.whitelist = what === 'whitelist-on'; return 'the whitelist is ' + (list.whitelist ? 'on' : 'off'); }
    if (!/^[A-Za-z0-9_]{1,16}$/.test(name)) refuse('that isn\'t a player name. they have up to 16 letters, numbers and underscores.', 400);
    let one = find(server, name);
    if (!one) list.players.push(one = { id: Array.from({ length: 32 }, () => pick([...'123456789abcdef'])).join(''), name, listed: false, op: false, role: 'user', played: false, banned: false, reason: '', seen: null });
    const n = one.name;
    return {
      allow: () => { one.listed = true; return n + ' is on the whitelist'; },
      disallow: () => { one.listed = false; return n + ' is off the whitelist'; },
      op: () => { one.op = true; one.role = 'admin'; return 'made ' + n + (isZ(server) ? ' an admin' : ' an operator'); },
      deop: () => { one.op = false; one.role = 'user'; return n + ' is a normal player now'; },
      kick: () => { leave(server, n); note(server, 'you kicked ' + n); later(25, () => { if (!one.banned && list.players.includes(one)) join(server, n); }); return 'kicked ' + n; },
      ban: () => { leave(server, n); one.banned = true; note(server, 'you banned ' + n); return 'banned ' + n; },
      unban: () => { one.banned = false; note(server, 'you unbanned ' + n); return 'unbanned ' + n; },
      forget: () => { list.players = list.players.filter((p) => p !== one && p.id !== id); return 'removed ' + n + ' from the list'; },
    }[what]?.() ?? refuse(NOT_HERE, 403);
  }
  // The commands this demo knows, for the console's suggestions, in the shape of commands.js: what can follow, by its place in this list, and
  // the first word last. A real server has all of them, made from the game itself.
  const end = 0, words = (text) => Object.fromEntries(text.split(' ').map((word) => [word, end])), who = 1, said = 2;
  globalThis.COMMANDS = [[1, {}, []], [0, {}, [['player', end]]], [0, {}, [['rest', end]]], [0, words('clear rain thunder'), []], [0, { set: 5 }, []], [0, words('day noon night midnight'), []],
    [0, { list: end, seed: end, say: said, weather: 3, time: 4, kick: who, ban: who, pardon: who, op: who, deop: who }, []]];
  function command(server, text) {
    if (server.status !== 'online') refuse('the server isn\'t online.');
    const [word, ...rest] = text.replace(/^\//, '').split(/\s+/), said = rest.join(' '), known = { kick: 'kick', ban: 'ban', op: 'op', deop: 'deop', pardon: 'unban' }[word];
    if (word === 'say' && said) {
      tell(server, said);
      if (server.here.length) { const who = pick(server.here); later(2.5, () => { if (server.here.includes(who)) talk(server, who, pick(ANSWERS)); }); }
      return '';
    }
    if (word === 'list' || word === 'players') return 'There are ' + server.here.length + ' of a max of ' + server.max + ' players online: ' + server.here.join(', ');
    if (known && said) return player(server, { do: known, name: rest[0] });
    if (word === 'weather' && ['clear', 'rain', 'thunder'].includes(rest[0])) return 'Set the weather to ' + rest[0];
    if (word === 'time' && rest[0] === 'set' && ['day', 'noon', 'night', 'midnight'].includes(rest[1])) return 'Set the time to ' + rest[1];
    const does = { startrain: 'Rain started', stoprain: 'Rain stopped', startstorm: 'Thunderstorm started', stopweather: 'Weather stopped', chopper: 'Chopper launched', gunshot: 'Gunshot fired', lightning: 'Lightning triggered',
      createhorde: 'Horde spawned.', additem: 'Item added.', addvehicle: 'Vehicle spawned.' }[word];
    if (isZ(server) && does) return does;
    if (word === 'seed') return 'Seed: [20261224]';
    return 'in this demo the console only knows a few commands, like list, say, weather, time, kick and ban. on your own server it\'s the game\'s real console.';
  }

  // ---------- mods and worlds ----------

  const item = (file, name, version, made) => ({ file, on: true, size: 900000, info: { name, version, sha512: file, ...made } }), game = '26.4.1';
  let addons = { pending: [], undo: false, mark: 'demo', test: null, setup: { version: game, mode: 'modded', loader: '0.20.1', launcher: 'demo' }, next: null, problems: [], plugins: [], trash: [], upgrade: null, build: null, behind: null,
    updates: { time: Date.now() - 7 * 3600000, game, files: {} },
    mods: [['fabric-api', 'Fabric API', '0.170.0'], ['ferritecore', 'FerriteCore', '8.2.0'], ['krypton', 'Krypton', '0.2.10'], ['lithium', 'Lithium', '0.27.1'], ['scalablelux', 'ScalableLux', '0.3.0'], ['spark', 'spark', '1.10.170']]
      .map(([file, name, version]) => item(file + '-' + version + '.jar', name, version, { game: '26.4' })),
    datapacks: ['armor statues', 'coordinates hud', 'double shulker shells', 'fast leaf decay', 'graves', 'more mob heads', 'multiplayer sleep'].map((name) => item(name + ' v2.0.zip', name, '2.0.0', { made: '26.4' })),
    worlds: [{ name: 'world', now: true, size: 3900000000, played: Date.now(), version: game, hardcore: false }, { name: 'creative plots', now: false, size: 210000000, played: Date.now() - 40 * 86400000, version: '26.3', hardcore: false }] };
  addons.mods[2].on = false;
  const configs = { 'config/ferritecore.mixin.properties': '# replace the way blocks look up their neighbors\nreplaceNeighborLookup = true\n# share the shapes of blocks that look the same\ndeduplicateShapes = true\n',
    'config/spark/config.json': '{\n  "backgroundProfiler": false\n}\n' };
  addons.configs = [{ path: 'config/ferritecore.mixin.properties', of: addons.mods[1].file }, { path: 'config/spark/config.json', of: addons.mods[5].file }];
  // What's in some real modpacks, from demo.json: {version, game, loader, other, mods: [[name, page, side, version, game if it's another]], mine: {name: how it goes with it}}
  let contents = {};
  function packsHere() {
    const now = addons.setup, all = { ...sets, [now.pack ? now.pack.id : 'own']: { setup: now } }, own = addons.worlds.filter((one) => !one.pack);
    return { here: now.pack ? [] : packsMixed(), home: (own.find((one) => one.name === 'world') || own[0] || { name: null }).name, list: Object.values(all).map((one) => one.setup).filter((one) => one.pack && one.pack.name).map(({ pack, version: at, mode }) => {
      const worlds = addons.worlds.filter((one) => one.pack === pack.name);
      return { ...pack, on: Boolean(now.pack && now.pack.id === pack.id), game: at, loader: { modded: 'fabric' }[mode] || mode, world: (worlds[0] || {}).name, worlds: worlds.length };
    }).filter((pack) => pack.worlds).sort((a, b) => b.on - a.on || a.name.localeCompare(b.name)) };
  }
  // A modpack between your own mods: {id, name, version, page, game, loader, names: all of its mods, brought: the ones it added}
  let mixed = [];
  const nameOf = (one) => (one.info && one.info.name) || (addons.mods.find((other) => other.file === one.file) || { info: {} }).info.name;
  function packsMixed() {
    const changes = addons.pending.filter((one) => one.kind === 'mods'), adds = changes.filter((one) => one.do === 'add'), waits = (name) => changes.find((one) => !one.replaced && one.do !== 'add' && nameOf(one) === name);
    mixed = mixed.filter((pack) => !pack.brought.length || pack.brought.some((name) => addons.mods.some((one) => one.info.name === name) || adds.some((one) => nameOf(one) === name)));
    return mixed.map((pack) => {
      const mods = addons.mods.filter((one) => pack.names.includes(one.info.name)), fresh = adds.some((one) => pack.brought.includes(nameOf(one)));
      const will = mods.filter((one) => { const wait = waits(one.info.name); return wait ? wait.do === 'on' : one.on; }), free = (list) => list.filter((one) => one.info.name !== 'Fabric API'), held = !fresh && !free(will).length ? will.map((one) => one.info.name) : [];
      const coming = adds.filter((one) => pack.names.includes(nameOf(one)) && !mods.some((mod) => mod.info.name === nameOf(one))).length;
      return { ...pack, on: free(mods.filter((one) => one.on)).length > 0, will: fresh || free(will).length > 0, fresh, from: null, leaves: pack.brought.length > 0 && !fresh && pack.brought.every((name) => (waits(name) || {}).do === 'remove'), mods: mods.length + coming, used: will.length + coming, held, brought: pack.brought.length, settings: true, yours: ['Lithium'] };
    });
  }
  const takesMods = (id) => !addons.setup.pack && !(addons.next && addons.next.swap) && contents[id].game === addons.setup.version && contents[id].loader === ({ modded: 'fabric' }[addons.setup.mode] || addons.setup.mode);
  function insidePack([id, name]) {
    const pack = contents[id], fits = takesMods(id), goes = (title, where) => { const one = addons.mods.find((other) => other.info.name === title); return !fits || 'px'.includes(where || '-') ? '' : !one ? 'add' : one.on ? '' : 'on'; }, own = (addons.setup.pack && sets.own ? sets.own.mods : addons.mods).map((mod) => mod.info.name), side = { p: 'player', s: 'server' };
    return { id, name, page: packPage(id), version: pack.version, type: 'release', game: pack.game, loader: pack.loader, other: pack.other, fits, newest: { version: pack.version, game: pack.game, loader: pack.loader },
      mods: pack.mods.map(([title, page, where, number, at = pack.game]) => ({ name: title, version: number, game: at, side: side[where] || 'both', page: page ? 'https://modrinth.com/mod/' + page : null, have: own.includes(title), spare: where === 'x', go: goes(title, where), friends: id.startsWith('simply') ? 'free' : null, clash: [] })),
      mine: own.map((title) => ({ name: title, state: pack.mine[title] || 'fits', with: [] })) };
  }
  const extras = () => ({ ...addons, packs: packsHere(), trash_all: { count: addons.trash.length, size: addons.trash.reduce((sum, one) => sum + one.size, 0) } });
  const drop = (kind, file) => { addons.pending = addons.pending.filter((one) => one.kind !== kind || (one.file !== file && one.replaced !== file)); };
  function goIn() {
    if (addons.next && addons.next.swap) {  // the mods of one world go aside, and the other's come in
      const now = addons.setup, { swap, ...to } = addons.next, key = (one) => (one.pack ? one.pack.id : 'own');
      sets[key(now)] = { mods: addons.mods, datapacks: addons.datapacks, configs: addons.configs, setup: now };
      const back = sets[key(to)] || { mods: [], datapacks: [], configs: [], setup: to };
      addons.mods = back.mods.length || swap === 'back' ? back.mods : (to.pack.name ? [...(to.mode === 'modded' ? ['Fabric API', 'Lithium'] : []), 'FerriteCore', 'Architectury', 'JEI', 'Waystones'] : []).map((name) => item(to.pack.id + ' ' + name + '.jar', name, '', { game: to.version }));
      Object.assign(addons, { datapacks: back.datapacks, configs: back.configs, next: null, setup: back.setup });
    }
    for (const { do: what, kind, file, replaced, info } of addons.pending) {
      if (kind === 'worlds') {
        for (const world of addons.worlds) world.now = false;
        let world = addons.worlds.find((one) => one.name === file);
        if (!world) addons.worlds.push(world = { name: file, size: 12000000, version: addons.setup.version, hardcore: false, pack: addons.setup.pack ? addons.setup.pack.name : null });
        Object.assign(world, { now: true, played: Date.now() });
        addons.worlds.sort((a, b) => b.now - a.now);
      } else if (what === 'add') { if (!addons[kind].some((one) => one.file === file)) addons[kind].push(file.startsWith('lithium') ? item(file, 'Lithium', '0.27.2', { game: '26.4' }) : item(file, info?.name || '', info?.version || '', info && { game: '26.4' })); }
      else {
        const one = addons[kind].find((other) => other.file === file);
        if (!one) continue;
        if (what === 'remove') { addons[kind] = addons[kind].filter((other) => other !== one); addons.trash.unshift({ kind, id: String(Date.now()), file, time: Date.now(), size: one.size }); if (replaced) delete addons.updates.files[one.info.sha512]; } else one.on = what === 'on';
      }
    }
    if (addons.next) addons.setup = { ...addons.setup, ...addons.next };
    Object.assign(addons, { pending: [], next: null });
  }
  function apply(server) {
    begin(server, [['backup', 'back up the world', 8], ['copy', 'make a copy to test', 4], ['boot', 'start the copy with the changes', 6], ['warning', 'warn the players', 8], ['restart', 'save and restart the server', 3], ['starting', 'wait until it\'s online', 5]]);
    save(server, () => {
      step(server, 'copy', 'test');
      later(4, () => { step(server, 'boot', 'test'); later(6, () => {
        step(server, 'warning');
        tell(server, 'New things are coming! ' + server.state.name + ' restarts in 30 seconds. (time goes faster in this demo.)');
        server.count = later(8, () => { server.count = 0; step(server, 'restart'); power(server, 'restart', () => { goIn(); finish(server, 'the changes are in and the server is back online.'); }); });
      }); });
    });
  }
  // A few to find, so the search has something to show. On a real server it's all of Modrinth.
  const SHELF = [['veinminer', 'VeinMiner', 'Mine a whole vein of ore at once.', 'free', 118000000], ['simple-voice-chat', 'Simple Voice Chat', 'Talk to the players near you.', 'free', 82000000],
    ['biomes-o-plenty', 'Biomes O\' Plenty', 'More than 50 new biomes, with their own trees and flowers.', 'all', 40000000], ['chunky', 'Chunky', 'Makes the land around your spawn ahead of time, so exploring doesn\'t slow the server down.', 'free', 21000000],
    ['worldedit', 'WorldEdit', 'Build and change big things quickly.', 'none', 12000000]];
  const PACKS = [['cobblemon-fabric', 'Cobblemon Official Modpack [Fabric]', 'The official modpack of the Cobblemon mod, for Fabric!', 11800000, '1.21.1', '1.8.4'], ['better-mc-fabric-bmc2', 'Better MC [FABRIC] - BMC2', 'A Proper Vanilla+ Modpack', 3800000, '1.20.1', 'v40'],
    ['vanilla-perfected', 'Vanilla Perfected', 'A compilation of Vanilla Plus mods & packs to perfect the Minecraft experience.', 2800000, '26.3', '1.0.0+26.3'], ['create-plus', 'Create+', 'A simple, optimized, Vanilla+ pack, with the special exception of Create.', 1600000, '1.19.2', '1.0.2'],
    ['better-mc-forge-bmc4', 'Better MC [FORGE] - BMC4', 'Better MC on Forge, with new bosses, dimensions and quests.', 1500000, '1.20.1', 'v59', 'forge', '47.4.10'],
    ['simply-optimized-up-to-date', 'Simply Optimized & Up to Date', 'A Simply Optimized continuation, updated for the latest Minecraft versions and optimization mods while staying lightweight.', 91000, '26.4.1', '26.4.1-1.0.0']];
  let packPage = (id) => 'https://modrinth.com/modpack/' + id, sets = {};
  // One that was played before, so there's something to enable.
  const COBBLEMON = { id: 'cobblemon', name: PACKS[0][1], version: PACKS[0][5], page: packPage(PACKS[0][0]) };
  sets.cobblemon = { mods: ['Architectury', 'Cobblemon', 'Fabric API', 'FerriteCore', 'JEI', 'Lithium'].map((name) => item('cobblemon ' + name + '.jar', name, '', { game: PACKS[0][4] })), datapacks: [], configs: [], setup: { version: PACKS[0][4], mode: 'modded', launcher: 'demo', pack: COBBLEMON } };
  addons.worlds.push({ name: 'Cobblemon Official Modpack', now: false, size: 640000000, played: Date.now() - 9 * 86400000, version: PACKS[0][4], hardcore: false, pack: COBBLEMON.name });
  const RELEASES = [game, '26.4', '26.3', '26.2', '26.1.2', '26.1.1', '26.1', '1.21.11', '1.21.10', '1.21.8', '1.21.4', '1.21.1', '1.20.6', '1.20.4', '1.20.1', '1.19.4', '1.19.2', '1.18.2', '1.17.1', '1.16.5', '1.15.2', '1.14.4', '1.12.2', '1.8.9', '1.7.10'];
  function found({ kind, text = '', easy }) {
    const words = text.toLowerCase().split(/\s+/).filter(Boolean), file = (id) => id + '.jar';
    if (kind === 'modpacks') return { game, more: false, items: PACKS.filter(([id, name, about]) => words.every((word) => (id + ' ' + name + ' ' + about).toLowerCase().includes(word))).map(([id, name, about, downloads]) => ({ id, name, about, friends: null, downloads, by: '', picture: false, page: packPage(id), have: false })) };
    return { game: (addons.next || addons.setup).version, more: false, items: kind !== 'mods' ? [] : SHELF.filter(([id, name, about, friends]) => words.every((word) => (id + ' ' + name + ' ' + about).toLowerCase().includes(word)) && !(easy && friends === 'all')).map(([id, name, about, friends, downloads]) =>
      ({ id, name, about, friends, downloads, by: '', picture: false, page: 'https://modrinth.com/mod/' + id, have: addons.mods.some((one) => one.file === file(id)) || addons.pending.some((one) => one.file === file(id)) })) };
  }
  // Forge comes from Forge's own page. Here the button only acts as if you got it there.
  const gotForge = new Set();
  let again = null;
  function needsForge(server, body, forge, wanted, loader = null) {
    if (!forge || gotForge.has(wanted + (loader || ''))) return false;
    again = body;
    begin(server, [['download', 'download what it needs']]);
    later(1, () => { step(server, 'failed'); Object.assign(server.job, { ended: Date.now(), error: 'this needs forge for minecraft ' + wanted + '. get its installer on forge\'s page first.', forge: { game: wanted, loader } }); });
    return true;
  }
  function updates(server, body) {
    const { op, hash, mode, version } = body;
    if (op === 'find') return found(body);
    const pack = PACKS.find(([id]) => id === body.id);
    if (op === 'modpack' && pack) return insidePack(pack);
    if (op === 'play-modpack' && pack) {
      if (addons.pending.length || addons.next) refuse('other changes are waiting. restart first, or cancel those.');
      const base = pack[1].replace(/\s*\[.*?\]/g, '').replace(/[^\w .-]/g, '').trim().slice(0, 30);
      let name = base;
      for (let i = 2; addons.worlds.some((one) => one.name === name); i++) name = base + ' ' + i;
      if (needsForge(server, body, pack[6] === 'forge', pack[4], pack[7])) return extras();
      begin(server, [['download', 'download what it needs']]);
      later(5, () => {
        addons.next = { version: pack[4], mode: pack[6] || 'modded', swap: 'new', pack: { id: name, name: pack[1], version: pack[5], page: packPage(pack[0]) } };
        addons.pending = [{ do: 'new', kind: 'worlds', file: name }];
        finish(server, '', 'ready');
      });
      return extras();
    }
    if (op === 'modpack-here' && pack) {
      if (!takesMods(pack[0])) refuse('its mods can\'t go in this world.');
      begin(server, [['download', 'download what it needs']]);
      later(4, () => {
        const mods = contents[pack[0]].mods.filter((one) => !'px'.includes(one[2] || '-')), names = mods.map((one) => one[0]), fresh = mods.filter(([title]) => !addons.mods.some((one) => one.info.name === title));
        for (const one of addons.mods) if (names.includes(one.info.name)) { drop('mods', one.file); if (!one.on) addons.pending.push({ do: 'on', kind: 'mods', file: one.file }); }
        for (const [title, slug, , number] of fresh) { drop('mods', slug + '.jar'); addons.pending.push({ do: 'add', kind: 'mods', file: slug + '.jar', info: { name: title, version: number, game: '26.4', sha512: slug } }); }
        mixed = [...mixed.filter((one) => one.id !== pack[0]), { id: pack[0], name: pack[1], version: pack[5], page: packPage(pack[0]), game: pack[4], loader: 'fabric', names, brought: fresh.map((one) => one[0]) }];
        finish(server, '', 'ready');
      });
      return extras();
    }
    if (op === 'releases') return { releases: RELEASES };
    if (op === 'again' && again) return updates(server, again);
    if (op === 'fresh') {
      const name = String(body.name || '').trim();
      if (addons.pending.length || addons.next) refuse('other changes are waiting. restart first, or cancel those.');
      if (!/^[\w -]{1,40}$/.test(name)) refuse('use letters, numbers, spaces and dashes for the name, at most 40 of them.', 400);
      if (addons.worlds.some((one) => one.name.toLowerCase() === name.toLowerCase())) refuse('there\'s something with that name already. pick another one.');
      if (needsForge(server, body, mode === 'forge', version)) return extras();
      begin(server, [['download', 'download what it needs']]);
      later(5, () => {
        addons.next = { version, mode, swap: 'new', pack: { id: name, name: '' } };
        addons.pending = [{ do: 'new', kind: 'worlds', file: name }];
        finish(server, '', 'ready');
      });
      return extras();
    }
    if (op === 'pages') return { pages: Object.fromEntries([...addons.mods, ...addons.pending].filter((one) => one.info).map(({ info }) => [info.sha512, 'https://modrinth.com/mod/' + (info.name === 'FerriteCore' ? 'ferrite-core' : (SHELF.find((known) => known[1] === info.name) || [info.name.toLowerCase().replace(/ /g, '-')])[0])])) };
    if (op === 'take') {
      const one = SHELF.find(([id]) => id === body.id);
      if (!one) refuse('modrinth doesn\'t have that one.', 404);
      drop('mods', one[0] + '.jar');
      addons.pending.push({ do: 'add', kind: 'mods', file: one[0] + '.jar', info: { name: one[1], version: '', game: '26.4', sha512: one[0] } });
      return { ...extras(), took: [one[1]] };
    }
    if (op === 'check') {
      const old = addons.mods.find((one) => one.info.version === '0.27.1');
      addons.updates = { time: Date.now(), game, files: old ? { [old.info.sha512]: { state: 'update', version: '0.27.2', type: 'release', page: 'https://modrinth.com/mod/lithium', needs: [], clashes: [] } } : {} };
    } else if (op === 'get') {
      const old = addons.mods.find((one) => one.info.sha512 === hash), file = 'lithium-0.27.2.jar';
      if (old) addons.pending.push({ do: 'remove', kind: 'mods', file: old.file, replaced: file }, { do: 'add', kind: 'mods', file });
    } else if (op === 'prepare' && mode && mode !== 'paper' && !version) {
      if (needsForge(server, body, mode === 'forge', addons.setup.version)) return extras();
      begin(server, [['download', 'download what it needs']]);
      later(4, () => { addons.next = mode === addons.setup.mode ? null : { version: addons.setup.version, mode }; finish(server, '', 'ready'); });
    } else refuse(NOT_HERE, 403);
    return extras();
  }

  // ---------- zomboid's mods and saves ----------

  // Real mods from the Workshop, so their pages open. "now" is what the server runs with, "on" is after the restart.
  const mod = (id, name, size, now = true, made = {}) => ({ id, name, size, now, on: now, here: true, mods: [{ id: 'mod-' + id, name, old: false, java: false, least: '', version: '' }], ...made });
  const LIBRARY = '3171167894', START = { trash: [], world: null, checked: Date.now() - 7 * 3600000, ways: ['modded', 'plain'], mode: 'modded', to: 'modded',
    items: [mod('2875848298', 'Common Sense', 3046026), mod('2503622437', 'Skill Recovery Journal', 4473275, true, { newer: true }), mod('3073430075', '\'93 Ford F-Series', 56053596, true, { needs: LIBRARY }),
      mod(LIBRARY, 'that DAMN Library', 44271495), mod('2313387159', 'Better Sorting', 1823379, false)],
    worlds: [{ id: '', name: 'knoxtown', now: true, size: 402000000, played: Date.now(), without: [] }, { id: 'first', name: 'first winter', now: false, size: 188000000, played: Date.now() - 33 * 86400000, without: [] }] };
  let shop = START;
  const MORE = [mod('2847184718', 'Proximity Inventory', 702341), mod('2366717227', 'Swap It', 209856)];
  const waitsFor = (one) => (one.gone ? 'remove' : one.on && !one.now ? (one.here ? 'on' : 'add') : one.now && !one.on ? 'off' : one.on && one.got ? 'update' : null);
  function workshop() {
    const plain = shop.to === 'plain', items = shop.items.map(({ newer, got, needs, gone, now, here, ...one }) => {
      const wait = shop.mode === shop.to ? waitsFor({ ...one, got, gone, now, here }) : null, on = one.on && !gone && !plain;
      return { ...one, on, picture: false, made: 1, unread: false, gone: false, maps: [], mods: one.mods.map((part) => ({ ...part, on })), wait, update: Boolean(on && newer && !got) };
    });
    const pending = items.filter((one) => one.wait).map((one) => ({ do: one.wait, id: one.id, name: one.name }));
    if (shop.mode !== shop.to) pending.push({ do: 'order', id: '', name: 'the mod list' });
    if (shop.world) pending.push({ do: 'world', id: 'world', name: shop.world.name });
    const missing = shop.items.filter((one) => one.needs && items.find((other) => other.id === one.id).on && !items.some((other) => other.id === one.needs && other.on));
    return { game: { version: '42.19', build: '1' }, mode: shop.mode, next_mode: shop.to, modes: shop.ways, trash: shop.trash, worlds: shop.worlds, items, pending, next: null, undo: false, upgrade: null, updates: { time: shop.checked }, maps: [],
      problems: missing.map((one) => ({ kind: 'missing', item: one.id, mod: one.mods[0].id, need: 'that DAMN Library', from: one.needs, text: one.name + ' needs that DAMN Library, which is off' })) };
  }
  function changeShop({ op, to, id, name = '', do: what }) {
    const one = shop.items.find((other) => other.id === id), forget = (other) => Object.assign(other, { on: other.now, gone: false, got: false });
    if (op === 'mode' && shop.ways.includes(to)) shop.to = to;
    else if (op === 'clear') { shop.items = shop.items.filter((other) => other.here); shop.items.forEach(forget); Object.assign(shop, { world: null, to: shop.mode }); }
    else if (op === 'empty') shop.trash = [];
    else if (op === 'cancel' || what === 'cancel') {
      if (id === 'world') shop.world = null;
      else if (one && one.here) forget(one);
      else shop.items = shop.items.filter((other) => other !== one);
    } else if (op === 'restore') {
      const old = shop.trash.find((other) => other.id === id);
      shop.trash = shop.trash.filter((other) => other !== old);
      if (old && old.world) shop.worlds.push(old.world);
      else if (old) shop.items.push({ ...old.item, now: false, on: true, gone: false, got: false });
    } else if (op === 'change' && what === 'world-new') {
      if (!/^[^\x00-\x1f]{1,40}$/.test(name.trim())) refuse('give it a name of at most 40 letters.', 400);
      if (shop.worlds.some((world) => world.name.toLowerCase() === name.trim().toLowerCase())) refuse('there\'s a save with that name already. pick another one.');
      shop.world = { id: null, name: name.trim() };
    } else if (op === 'change' && (what === 'world-use' || what === 'world-remove')) {
      const world = shop.worlds.find((other) => other.id === id && !other.now) || refuse('that save isn\'t there any more.', 404);
      if (what === 'world-use') shop.world = world;
      else { shop.worlds = shop.worlds.filter((other) => other !== world); if (shop.world === world) shop.world = null; shop.trash.unshift({ id: 'world-' + world.id, kind: 'worlds', name: world.name, size: world.size, time: Date.now(), world }); }
    } else if (op === 'change' && one && (what === 'on' || what === 'off' || what === 'mod' || what === 'remove')) {
      if (what === 'remove') Object.assign(one, { on: false, gone: true });
      else Object.assign(one, { on: what === 'mod' ? Boolean(arguments[0].on) : what === 'on', gone: false });
      if (!one.on && !one.here) shop.items = shop.items.filter((other) => other !== one);
    } else if (op !== 'extras') refuse(NOT_HERE, 403);
    return workshop();
  }
  function steam(server, { op, text = '', ids = [] }) {
    if (op === 'check') shop.checked = Date.now();
    else if (op === 'look') {
      const id = (/(?:[?&]id=|^\s*)(\d{6,20})/.exec(text) || [])[1], one = [...MORE, ...shop.items].find((other) => other.id === id);
      if (!one) refuse('this demo can\'t look on steam, so it only knows the link it came with. on your own server any link works.');
      return { found: [{ id: one.id, name: one.name, size: one.size, map: false, updated: null, extra: false, banned: false, old: false, picture: false }], have: shop.items.map((other) => other.id) };
    } else if (op === 'add' || op === 'get') {
      begin(server, [['download', 'download what it needs']]);
      later(4, () => {
        for (const one of MORE) if (op === 'add' && ids.includes(one.id) && !shop.items.some((other) => other.id === one.id)) shop.items.push({ ...one, now: false, on: true, here: false });
        for (const one of shop.items) if (op === 'get' && one.newer && ids.includes(one.id)) one.got = true;
        finish(server, '', 'ready');
      });
    } else refuse(NOT_HERE, 403);
    return workshop();
  }
  function swapMods() {
    const { problems } = workshop();
    if (problems.length) refuse('not yet: ' + problems.map((one) => one.text).join('. ') + '.', 422);
    const server = using.zomboid || servers.zomboid, names = server.here.length ? [...server.here] : server.told, was = server.status === 'online';
    begin(server, [['backup', 'back up the world', 8], ...(server.here.length ? [['warning', 'warn the players', 8]] : []), ['stop', 'save and stop the server', 3], ['swap', 'put the changes in', 2], ['starting', 'wait until it\'s online', 5]]);
    const swap = () => {
      server.told = names;
      step(server, 'stop');
      if (was) server.status = 'stopping';
      later(3, () => {
        if (was) goOff(server);
        step(server, 'swap');
        later(2, () => {
          for (const one of shop.items) {
            if (one.gone) shop.trash.unshift({ id: 'gone-' + one.id, name: one.name, size: one.size, time: Date.now(), item: one });
            if (one.on || one.got) one.newer = false;
            Object.assign(one, { now: one.on, here: true, got: false });
          }
          shop.items = shop.items.filter((one) => !one.gone);
          shop.mode = shop.to;
          if (shop.world) {
            const { world } = shop;
            for (const one of shop.worlds) if (one.now) Object.assign(one, { now: false, id: one.id || 'was-' + Date.now(), played: Date.now() });
            if (world.id === null) shop.worlds.push({ id: '', name: world.name, now: true, size: 9000000, played: Date.now(), without: [] });
            else Object.assign(world, { now: true, played: Date.now() });
            shop.worlds.sort((a, b) => b.now - a.now);
            shop.world = null;
          }
          Object.assign(server, { status: 'starting', since: Date.now() });
          step(server, 'starting');
          later(5, () => { goOn(server, names); finish(server, 'the changes are in and the server is back online.'); });
        });
      });
    };
    save(server, () => {
      if (!server.here.length) return swap();
      step(server, 'warning');
      tell(server, 'New things are coming! ' + server.state.name + ' restarts in 30 seconds. (time goes faster in this demo.)');
      server.count = later(8, () => { server.count = 0; swap(); });
    });
  }

  // ---------- settings ----------

  let properties = '', started = {}, rules = {}, mark = 1;
  function fillSettings() {  // from the page's own list, with how the game comes
    if (properties) return;
    const all = MINECRAFT.flatMap(([, , , ...groups]) => groups.flatMap(([, ...list]) => list)).filter(Array.isArray), mine = { motd: 'oakcraft, come on in', difficulty: 'normal', 'view-distance': '12' };
    properties = all.filter(([key]) => !key.startsWith('rule:')).map(([key, , , , usual]) => key + '=' + (mine[key] ?? usual ?? '')).join('\n') + '\n';
    for (const [key, , , , usual] of all) if (key.startsWith('rule:')) try { rules[key.slice(5)] = JSON.parse(usual); } catch { rules[key.slice(5)] = usual; }
    rules.keep_inventory = true;
    started = lines(properties);
  }
  function use(server) {
    const game = server && (isZ(server) ? 'zomboid' : 'minecraft'), before = using[game];
    if (!server || server === before) return;
    using[game] = server;
    if (isZ(server)) { if (before) before.own = { shop }; shop = server.own ? server.own.shop : START; return; }
    if (before) before.own = { addons, sets, properties, started, rules, mark };
    if (server.own) ({ addons, sets, properties, started, rules, mark } = server.own);
  }
  const lines = (text) => Object.fromEntries(text.split('\n').filter((line) => line.includes('=')).map((line) => [line.slice(0, line.indexOf('=')), line.slice(line.indexOf('=') + 1)]));
  function files(server, body) {
    const { op, kind, file } = body;
    if (op === 'players') return { ...server.list, join: { address: '192.168.1.20', port: isZ(server) ? String(server.port || 16261) : server.port || 25565, password: false } };
    if (isZ(server)) return changeShop(body);
    if (body.path && configs[body.path] !== undefined) {
      if (op === 'write') configs[body.path] = body.text;
      return { path: body.path, mark: 'demo', text: configs[body.path], versions: [], locked: false };
    }
    if (op === 'read' || op === 'write') {
      fillSettings();
      if (body.path !== 'server.properties') refuse(NOT_HERE, 403);
      if (op === 'write') {
        properties = body.text;
        mark++;
        const now = lines(properties);
        if (server.status === 'offline') started = now;
        server.unapplied = Object.keys({ ...started, ...now }).filter((key) => key !== 'white-list' && started[key] !== now[key]);
        server.max = Number(started['max-players']) || server.max;
      }
      return { path: body.path, mark: 'demo-' + mark, text: properties, versions: [], locked: true };
    }
    if (op === 'extras') return extras();
    if (op === 'world') {
      const name = String(body.name || '').trim();
      if (body.do === 'remove') addons.worlds = addons.worlds.filter((one) => one.now || one.name !== name);
      else {
        if (!/^[\w -]{1,40}$/.test(name)) refuse('use letters, numbers, spaces and dashes for the name, at most 40 of them.', 400);
        if (body.do === 'new' && addons.worlds.some((one) => one.name.toLowerCase() === name.toLowerCase())) refuse('there\'s something with that name already. pick another one.');
        const there = addons.worlds.find((one) => one.name === name), its = there ? there.pack ?? null : null, mine = addons.setup.pack ? addons.setup.pack.name : null;
        if (body.do === 'use' && its !== mine) {
          if (addons.pending.length) refuse('other changes are waiting. restart first, or cancel those.');
          addons.next = { ...Object.values(sets).find((one) => (one.setup.pack ? one.setup.pack.name : null) === its).setup, swap: 'back' };
        }
        addons.pending = [...addons.pending.filter((one) => one.kind !== 'worlds'), { do: body.do, kind: 'worlds', file: name }];
      }
    } else if (['on', 'off', 'remove', 'cancel'].includes(op)) {
      const now = kind !== 'worlds' && addons[kind].find((one) => one.file === file);
      if (kind === 'worlds' && addons.next && addons.next.swap) addons.next = null;
      drop(kind, file);
      if (op !== 'cancel' && !(now && op !== 'remove' && now.on === (op === 'on'))) addons.pending.push({ do: op, kind, file });
    } else if (op === 'pack-here') {
      const pack = mixed.find((one) => one.id === body.id), now = packsMixed().find((one) => one.id === body.id), mine = addons.mods.filter((one) => pack.names.includes(one.info.name));
      const set = (one, what) => { drop('mods', one.file); if (what && one.on !== (what === 'on')) addons.pending.push({ do: what, kind: 'mods', file: one.file }); };
      if (body.do === 'cancel') { for (const one of mine) set(one); for (const one of addons.pending.filter((other) => other.do === 'add' && pack.brought.includes(nameOf(other)))) drop('mods', one.file); }
      else if (body.do !== 'remove') { for (const one of mine) if (body.do === 'on' || one.info.name !== 'Fabric API') set(one, body.do); }
      else if (now.brought) { for (const one of mine) if (pack.brought.includes(one.info.name)) { drop('mods', one.file); addons.pending.push({ do: 'remove', kind: 'mods', file: one.file }); } }
      else mixed = mixed.filter((one) => one !== pack);
    } else if (op === 'clear') Object.assign(addons, { pending: [], next: null });
    else if (op === 'empty') addons.trash = [];
    else if (op === 'restore') {
      const one = addons.trash.find((other) => other.id === body.id);
      if (one) { addons.trash = addons.trash.filter((other) => other !== one); addons.pending.push({ do: 'add', kind: one.kind, file: one.file }); }
    } else refuse(NOT_HERE, 403);
    return extras();
  }

  // Some of Zomboid's own settings, as "key | how the game comes | what it is now, if that's something else | what it can be". Two numbers are the
  // lowest and highest, words with slashes are a menu that counts from 1, and without anything it's a switch.
  const LOTS = 'none/insanely rare/extremely rare/rare/normal/common/abundant';
  const OPTIONS = {
    game: `Open|true|false;MaxPlayers|32|16|1 100;Password|||text;PauseEmpty|true;Public|false;PublicName|My PZ Server|knoxtown|text;PublicDescription||a quiet town with loud neighbours|text;ServerWelcomeMessage|Welcome to Project Zomboid Multiplayer!|welcome to knoxtown. shut the door behind you.|text;PVP|true|false;SafetySystem|true;ShowSafety|true;PVPMeleeDamageModifier|30.0||0 500;PVPFirearmDamageModifier|50.0||0 500;PlayerSafehouse|false|true;SafehouseAllowTrepass|true;SafehouseAllowLoot|true|false;SafehouseAllowFire|true;SafehouseAllowRespawn|false|true;SleepAllowed|false|true;SleepNeeded|false;FastForwardMultiplier|40.0||1 100;PlayerRespawnWithSelf|false;GlobalChat|true;VoiceEnable|true;AnnounceDeath|false|true;Voice3D|true;VoiceMaxDistance|100.0||0 100000;DisplayUserName|true;ShowFirstAndLastName|false;MouseOverToSeeDisplayName|true;NoFire|false;AllowDestructionBySledgehammer|true;SledgehammerOnlyInSafehouse|false;ItemNumbersLimitPerContainer|0||0 9000;SpeedLimit|70.0||10 150;DisableVehicleTowing|false;Faction|true;FactionDaySurvivedToCreate|0||0 2147483647;SaveWorldEveryMinutes|0|20|0 2147483647;PerkLogs|true;DoLuaChecksum|true`,
    world: `Zombies|4|5|insane/very high/high/normal/low/none;ZombieRespawn|2|3|high/normal/low/none;ZombieLore.Speed|3||sprinters/fast shamblers/shamblers/random;ZombieLore.Strength|2||superhuman/normal/weak/random;ZombieLore.Toughness|2||tough/normal/fragile/random;ZombieLore.Transmission|1||blood and saliva/saliva only/everyone's infected/none;ZombieLore.Sight|2||eagle/normal/poor/random;ZombieLore.Hearing|2||pinpoint/normal/poor/random;ZombieLore.Memory|2||long/normal/short/none;ZombieLore.ZombiesDragDown|true;ElecShutModifier|14|60|-1 2147483647;WaterShutModifier|14|60|-1 2147483647;GeneratorSpawning|4||${LOTS};DayLength|3|4|15 minutes/30 minutes/1 hour/1 hour, 30 minutes/2 hours/3 hours/4 hours;StartMonth|7||january/february/march/april/may/june/july/august/september/october/november/december;NightDarkness|3||pitch black/dark/normal/bright;FoodLootNew|0.6|1.0|0 4;CannedFoodLootNew|0.6|1.0|0 4;WeaponLootNew|0.6||0 4;RangedWeaponLootNew|0.6||0 4;AmmoLootNew|0.6||0 4;MedicalLootNew|0.6||0 4;ToolLootNew|0.6|1.0|0 4;SurvivalGearsLootNew|0.6||0 4;HoursForLootRespawn|0|168|0 2147483647;MaximumLooted|50||0 200;MultiplierConfig.Global|1.0|2.0|0 1000;MultiplierConfig.GlobalToggle|true;CharacterFreePoints|0||-100 100;MinutesPerPage|2.0|1.0|0 60;StarterKit|false|true;MultiHitZombies|false;StatsDecrease|3||very fast/fast/normal/slow/very slow;EndRegen|3||very fast/fast/normal/slow/very slow;InjurySeverity|2||low/normal/high;Nutrition|true;BoneFracture|true;EnableVehicles|true;CarSpawnRate|3||none/very low/low/normal/high;CarGeneralCondition|2||very low/low/normal/high/very high;VehicleEasyUse|false;InitialGas|2||very low/low/normal/high/very high/full;Helicopter|2||never/once/sometimes/often;MetaEvent|2||never/sometimes/often;Alarm|4||never/extremely rare/rare/sometimes/often/very often;LockedHouses|6||never/extremely rare/rare/sometimes/often/very often;FarmingSpeedNew|1.0||0.1 100;FoodRotSpeed|3||very fast/fast/normal/slow/very slow;NatureAbundance|3||very poor/poor/normal/abundant/very abundant;Temperature|3||very cold/cold/normal/hot/very hot;Rain|3||very dry/dry/normal/rainy/very rainy;ErosionSpeed|3||very fast, 20 days/fast, 50 days/normal, 100 days/slow, 200 days/very slow, 500 days;Map.AllowMiniMap|false|true;Map.AllowWorldMap|true;Map.MapAllKnown|false;HoursForCorpseRemoval|216.0||-1 2147483647;FireSpread|true;ZombieConfig.PopulationMultiplier|0.65|0.15|0 4;ZombieConfig.RespawnHours|72.0|216.0|0 8760;ZombieConfig.RespawnUnseenHours|16.0|48.0|0 8760;ZombieConfig.RespawnMultiplier|0.1|0.05|0 1`,
  };
  const options = Object.fromEntries(Object.entries(OPTIONS).map(([which, text]) => [which, text.split(';').map((one) => {
    const [key, usual, now, can] = one.split('|'), numbers = can && /^(-?[\d.]+) (-?[\d.]+)$/.exec(can);
    return { key, usual, value: now || usual, later: which === 'world' || ['MaxPlayers', 'Public', 'PublicName', 'SaveWorldEveryMinutes', 'VoiceEnable'].includes(key), about: '',
      ...(!can ? { kind: 'switch' } : can === 'text' ? { kind: 'text' } : numbers ? { kind: 'number', low: Number(numbers[1]), high: Number(numbers[2]) } : { kind: 'menu', choices: can.split('/').map((name, i) => [String(i + 1), name]) }) };
  })]));
  const PRESET = { Apocalypse: {}, Outbreak: { ZombieRespawn: '3', StarterKit: 'true', FoodLootNew: '1.0', 'MultiplierConfig.Global': '1.5' }, Rising: { Zombies: '5', ZombieRespawn: '4', 'ZombieLore.Strength': '3', 'ZombieLore.Toughness': '3', StarterKit: 'true' }, Extinction: { Zombies: '2', 'ZombieLore.Speed': '2', FoodLootNew: '0.4', CannedFoodLootNew: '0.4' } };
  function asText(which) {
    if (which === 'game') return options.game.map((one) => one.key + '=' + one.value).join('\n') + '\n';
    const tables = {}, line = (one) => one.key.split('.').pop() + ' = ' + (one.kind === 'text' ? '"' + one.value + '"' : one.value) + ',';
    for (const one of options.world) (tables[one.key.includes('.') ? one.key.split('.')[0] : ''] ||= []).push(line(one));
    const { '': own, ...rest } = tables;
    return 'SandboxVars = {\n' + own.map((one) => '    ' + one + '\n').join('') + Object.entries(rest).map(([name, all]) => '    ' + name + ' = {\n' + all.map((one) => '        ' + one + '\n').join('') + '    },\n').join('') + '}\n';
  }
  function zomboidOptions(server, { op, which, set, name }) {
    if (!isZ(server)) refuse(NOT_HERE, 403);
    if (op === 'read') return { ...options, presets: Object.keys(PRESET) };
    if (op === 'things') return server.things;
    if (op === 'text') return { text: asText(which) };
    if (op === 'preset') return { values: { ...Object.fromEntries(options.world.map((one) => [one.key, one.usual])), ...PRESET[name] } };
    if (op !== 'save') refuse(NOT_HERE, 403);
    for (const [key, value] of Object.entries(set)) {
      const one = options[which].find((other) => other.key === key);
      if (!one || one.value === value) continue;
      one.value = value;
      if (one.later && server.status !== 'offline' && !server.unapplied.includes(which + ':' + key)) server.unapplied = [...server.unapplied, which + ':' + key];
      if (key === 'MaxPlayers' && server.status === 'offline') server.max = Number(value);
    }
    return options;
  }

  // ---------- who has access ----------

  const CLOSED = { state: 'closed', host: null, link: null, unsafe: null, ready: true, setup: '', error: null };
  let entry = { ...CLOSED, state: 'open', host: 'your-pc.example.ts.net:8443' };  // where invited people sign in
  function door(body) {
    if (body.do === 'on') { entry = { ...CLOSED, state: 'busy' }; setTimeout(() => { entry = { ...CLOSED, state: 'open', host: 'your-pc.example.ts.net:8443' }; }, 2500); }
    if (body.do === 'off') entry = { ...CLOSED };
    return { ...entry };
  }
  function access(body) {
    const one = helpers.find((helper) => helper.id === body.id), invite = { joined: null, invited: true, expired: false, invite_until: Date.now() + ((one || body).role === 'viewer' ? 7 : 1) * 86400000 };
    const all = allTabs.filter((tab) => servers[tab.id] && !removed.includes(tab.id)).map(({ id, tab }) => ({ id, tab })), said = () => ({ all: all.length > 1 ? all : [], helpers: helpers.map((helper) => ({ ...helper, named: Boolean(helper.joined || helper.named), servers: (helper.servers || ['minecraft', 'zomboid']).filter((id) => servers[id]) })) });
    const code = () => Array.from({ length: 3 }, () => Array.from({ length: 4 }, () => pick([...'ABCDEFGHJKMNPQRSTUVWXYZ23456789'])).join('')).join('-');
    const invited = (id) => { const made = code(); return { code: made, link: entry.host && 'https://' + entry.host + '/#join=' + made, id, ...said() }; };
    if (body.do === 'add') {
      const name = String(body.name || '').trim();
      if (!/^[A-Za-z0-9_][A-Za-z0-9_ .-]{0,29}$/.test(name)) refuse('a name needs up to 30 letters, numbers, spaces, dots, dashes or underscores', 400);
      if (helpers.some((helper) => helper.name.toLowerCase() === name.toLowerCase())) refuse('there\'s already a helper with that name');
      const id = 'h' + Date.now();
      helpers.push({ id, name, role: body.role, console: false, servers: body.servers, ...invite });
      return invited(id);
    }
    if (one && body.do === 'role') one.role = body.role;
    if (one && body.do === 'name') {
      if (one.joined || one.named) refuse('they\'ve joined, so only they can change their name', 403);
      const name = String(body.name || '').trim();
      if (!/^[A-Za-z0-9_][A-Za-z0-9_ .-]{0,29}$/.test(name)) refuse('a name needs up to 30 letters, numbers, spaces, dots, dashes or underscores', 400);
      if (name.toLowerCase() === 'owner' || helpers.some((helper) => helper !== one && helper.name.toLowerCase() === name.toLowerCase())) refuse('that name is taken. pick another one.');
      for (const server of Object.values(servers)) for (const event of server.events) event.text = event.text.replace(new RegExp('^' + one.name.replace(/\./g, '\\.') + ' '), name + ' ');
      one.name = name;
    }
    if (one && body.do === 'servers') one.servers = body.servers;
    if (one && body.do === 'console') one.console = body.on;
    if (one && body.do === 'invite') { Object.assign(one, { named: Boolean(one.joined || one.named) }, invite); return invited(one.id); }
    if (one && body.do === 'remove') helpers = helpers.filter((helper) => helper !== one);
    if (body.do === 'remove' && !helpers.length) entry = { ...CLOSED };
    return { ...said(), roles: ['moderator', 'viewer'] };
  }

  // ---------- friends outside this home ----------

  function anywhere(server, body) {
    const far = server.far ||= { on: true, address: null, outside: '203.0.113.7', works: null, failed: null, by: null, trouble: null, home: false }, tries = !isZ(server);
    if (body.do === 'on' || body.do === 'off') Object.assign(far, { on: body.do === 'on', works: null, failed: null, by: null, home: false });
    if (body.do === 'address') Object.assign(far, { address: String(body.address || '').trim().toLowerCase() || null, works: null, failed: null, by: null });
    if (body.do === 'home') far.home = body.on;
    if (body.do === 'worked') Object.assign(far, { works: body.on === false ? null : Date.now(), failed: body.on === false ? Date.now() : null, by: 'friend' });
    if (body.do === 'check' && tries && server.status !== 'online') refuse('start the server first. it can only be tried while it\'s on.');
    if (body.do === 'check' && tries) Object.assign(far, { works: far.on ? Date.now() : null, failed: far.on ? null : Date.now(), by: null });
    return { ...far, tries, ports: tries ? [[server.port || 25565, 'TCP']] : [[server.port || 16261, 'UDP'], [(server.port || 16261) + 1, 'UDP']], router: { router: '192.0.2.1', me: '192.168.1.20', can: true, name: '', shared: false, open: far.on },
      ...(body.do === 'check' && tries && { answers: far.on, again: 0 }) };
  }

  // ---------- the page asks ----------

  const QUIET = { 'two-step': { on: false }, passkey: { here: '', others: [], passkeys: [] }, notifications: { key: '', you: '', devices: [] }, pairing: { host: null, setup: '', until: null },
    'panel-update': { current: 'demo', newest: null, checked: null, why: null, error: null, running: false, failed: false, lines: [] } };
  let hidden = [], removed = [], order = null, adding = null, trash = [];
  // Another server of a game that's here: first its page, with what it should be like, and then it's built.
  const called = (id) => id.replace(/\d+$/, ' $&');
  function addAnother(kind) {
    if (adding) return adding.id;
    let n = 2;
    while (servers[kind + n] || trash.some((one) => one.id === kind + n)) n++;
    adding = { id: kind + n, game: kind, port: kind === 'zomboid' ? 16261 + (n - 1) * 2 : 25564 + n, running: false, lines: [] };
    allTabs = [...allTabs, { id: adding.id, tab: called(adding.id) }];
    order = [...inOrder().map((one) => one.id).filter((id) => id !== adding.id), adding.id];
    return adding.id;
  }
  function forget() {
    if (adding.running) refuse('it\'s being set up right now. wait until that\'s done.');
    const { id } = adding, others = (all) => all && all.filter((one) => one !== id);
    adding = null;
    [hidden, removed, order] = [others(hidden), others(removed), others(order)];
    allTabs = allTabs.filter((one) => one.id !== id);
    const kept = order;
    order = null;
    if (inOrder().some((one, i) => one.id !== kept[i])) order = kept;
    delete names[id];
  }
  function room() {
    const now = space(), left = (now.total - now.system - now.servers.reduce((sum, one) => sum + one.most, 0)) / 2 ** 30, most = Math.floor(adding.game === 'zomboid' ? PC - ON_ITS_OWN - 2 : (PC - ON_ITS_OWN - .3) / 1.1);
    return { most, fits: Math.max(0, Math.min(most, Math.floor(adding.game === 'zomboid' ? left - 2 : (left - .3) / 1.1))), others: now.servers.map((one) => one.name) };
  }
  function notBuilt() {
    const { id, running, lines: said, game: kind } = adding, name = names[id] || called(id);
    return { servers: tabs, id, name, me: OWNER, installed: false, now: Date.now(), build: servers.minecraft.state.build, version: servers.minecraft.state.version, host: 'demo', can: [],
      building: { running, failed: false, lines: said, game: kind, memory: Math.round(PC), eula: kind === 'zomboid' ? 'https://store.steampowered.com/subscriber_agreement/' : 'https://aka.ms/MinecraftEULA', adopt: kind === 'zomboid' ? null : 'sudo bash ~/classypanel/deploy/minecraft/new-minecraft.sh --id ' + id + ' --adopt /path/to/your/server', draft: true, room: room() } };
  }
  function buildIt(body) {
    const one = adding, { fits, most } = room();
    if (body.memory > most) refuse('that\'s more than this pc has. it can give this server up to ' + most + ' gb.', 400);
    shelf({ id: one.id, name: body.name || '' });
    one.running = true;
    const zomboid = one.game === 'zomboid', steam = (percent) => ' Update state (0x61) downloading, progress: ' + percent + ' (1 / 1)';
    (zomboid ? [steam('12.40'), steam('48.10'), steam('91.75'), 'The server is ready. Now the panel.'] : ['Downloading Minecraft ' + game + ' from Mojang.', ...(body.mode === 'modded' ? ['Downloading Fabric 0.20.1.'] : []), 'The server is ready. Now the panel.']).forEach((line, i) => later(1 + i * (zomboid ? 1.9 : 2.5), () => one.lines.push(line)));
    later(9, () => {
      const { state: s } = servers[one.game], name = names[one.id] || called(one.id);
      const made = { ...s, id: one.id, name, players: { online: 0, max: 20, names: [], ids: {} }, chat: [], problems: [], log: { lines: [] }, backups: { ...s.backups, items: [], hours: body.hours, copies: [] }, first: undefined };
      const server = servers[one.id] = { id: one.id, port: one.port, state: made, list: { players: [], banned: [], whitelist: true }, people: {}, events: [], history: { ...servers[one.game].history, points: [] }, things: servers[one.game].things, told: [], here: [], lines: made.log.lines,
        max: 20, gb: body.memory, memory: body.memory * .45 * 2 ** 30, status: 'offline', since: Date.now(), job: null, waits: null, plan: null, unapplied: [],
        own: zomboid ? { shop: { ...START, trash: [], world: null, items: [], worlds: [{ id: '', name, now: true, size: 9000000, played: Date.now(), without: [] }] } } : { addons: { ...addons, pending: [], undo: false, next: null, mods: [], datapacks: [], plugins: [], trash: [], configs: [], updates: { time: Date.now(), game, files: {} }, setup: { version: game, mode: body.mode, loader: body.mode === 'modded' ? '0.20.1' : null, launcher: 'demo' },
          worlds: [{ name: 'world', now: true, size: 12000000, played: Date.now(), version: game, hardcore: false }] }, sets: {}, properties: '', started: {}, rules: {}, mark: 1 } };
      note(server, 'you built this server');
      adding = null;
      if (body.memory <= fits) { Object.assign(server, { status: 'starting', since: Date.now() }); later(5, () => goOn(server, [])); }
      shelf({});
    });
    return { ok: true };
  }
  const names = {}, inOrder = () => [...allTabs].sort((a, b) => (order ? order.indexOf(a.id) - order.indexOf(b.id) : 0) || a.tab.localeCompare(b.tab));
  const weighs = ({ state }) => state.backups.items.reduce((sum, item) => sum + item.size, isZ(state) ? 7.4e9 : 1.3e9);
  function shelf(body) {
    const added = body.add ? addAnother(body.add) : null;
    if (adding && body.removed && body.removed.includes(adding.id)) { forget(); body.removed = body.removed.filter((id) => servers[id]); }
    if (body.delete) {
      const server = servers[body.delete], one = allTabs.find(({ id }) => id === body.delete);
      if (server.status !== 'offline') refuse('stop it first, then delete it.');
      trash = [...trash, { id: one.id, name: one.tab, size: weighs(server), deleted: Date.now(), server }];
      delete servers[one.id];
      allTabs = allTabs.filter((other) => other !== one);
      [hidden, removed, order] = [hidden, removed, order].map((all) => all && all.filter((id) => id !== one.id));
    }
    if (body.restore) {
      const one = trash.find(({ id }) => id === body.restore);
      trash = trash.filter((other) => other !== one);
      servers[one.id] = one.server;
      allTabs = [...allTabs, { id: one.id, tab: one.name }];
      if (order) order = [...order, one.id];
    }
    if (body.empty) trash = [];
    if (body.hidden) hidden = body.hidden;
    if (body.removed) removed = body.removed;
    if ('order' in body) order = body.order;
    if ('name' in body) names[body.id] = body.name.trim();
    const given = (id) => (/\d$/.test(id) ? called(id) : id);
    allTabs = allTabs.map(({ id }) => ({ id, game: id.replace(/\d+$/, ''), tab: names[id] || given(id) }));
    for (const one of allTabs) if (servers[one.id]) { const { state } = servers[one.id]; state.first ||= state.name; state.name = names[one.id] || state.first; }
    tabs = inOrder().filter((one) => !hidden.includes(one.id) && !removed.includes(one.id));
    return { trash: trash.map(({ server, ...one }) => one), sorted: !order, added, another: adding ? [] : ['minecraft', 'zomboid'], servers: inOrder().map((one) => ({ ...one, name: servers[one.id] ? servers[one.id].state.name : one.tab, given: given(one.id), installed: Boolean(servers[one.id]), status: servers[one.id] && servers[one.id].status, draft: !servers[one.id], deletes: Boolean(servers[one.id]) && /\d$/.test(one.id), size: servers[one.id] ? weighs(servers[one.id]) : 0,
      hidden: hidden.includes(one.id), removed: removed.includes(one.id), on: Boolean(servers[one.id]) && servers[one.id].status !== 'offline' })) };
  }
  function answer(url, body) {
    const path = url.pathname.split('/api/')[1].split('/'), what = path.pop(), asked = (key) => url.searchParams.get(key) || '';
    if (!path.length && what !== 'state') {
      if (what === 'setup') return { open: false };
      if (what === 'helpers') return access(body || {});
      if (what === 'servers') return shelf(body || {});
      if (what === 'door') return door(body || {});
      if (what === 'password') refuse(NOT_HERE, 403);
      if (body && body.do && !['status', 'list'].includes(body.do)) refuse(NOT_HERE, 403);
      return QUIET[what] || refuse('not found', 404);
    }
    const wanted = path[0] || asked('server') || 'minecraft';
    if (adding && adding.id === wanted) return what === 'state' ? notBuilt() : what === 'build' ? buildIt(body) : refuse('this server isn\'t installed yet');
    const server = servers[wanted] || refuse('not found', 404), { backups } = server.state;
    use(server);
    if (!body) {
      if (what === 'state') return state(server, asked('cursor'));
      if (what === 'events') return { events: server.events };
      if (what === 'history') return server.history;
      if (what === 'person') return server.people[asked('player')] || { played: 0, first: null, deaths: 0, travelled: 0, visits: [] };
      if (what === 'search') return { more: false, lines: server.lines.filter((line) => line.text.toLowerCase().includes(asked('q').toLowerCase()) && (asked('in') !== 'chat' || line.chat)).reverse() };
      refuse('not found', 404);
    }
    if (what === 'upload' && asked('kind') === 'forge') { const wanted = server.job.forge; gotForge.add(wanted.game).add(wanted.game + (wanted.loader || '')); return { ...wanted, loader: wanted.loader || '47.4.10' }; }
    if (what === 'files') return files(server, body);
    if (what === 'far') return anywhere(server, body);
    if (what === 'options') return zomboidOptions(server, body);
    if (what === 'rules') { fillSettings(); return { rules }; }
    if (what === 'rule') { fillSettings(); rules[body.rule] = body.value; return {}; }
    if (what === 'player') return { reply: player(server, body) };
    if (what === 'command') return { reply: command(server, body.command) };
    if (what === 'whenempty') { server.waits = body.on ? { since: null, wait: server.state.empty_wait } : null; return {}; }
    if (what === 'memory') { if (body.op === 'look') return space(); server.gb = body.gb; return { ok: true, gb: body.gb, room: space() }; }
    if (what === 'times') { backups.hours = [...body.hours].sort((a, b) => a - b); return { ok: true, hours: backups.hours }; }
    if (what === 'schedule') { server.plan = body.on ? { day: body.day, hour: body.hour } : null; return { restarts_at: server.plan }; }
    if (what === 'copies') {
      if (body.do === 'add') refuse(NOT_HERE, 403);
      if (body.do === 'remove') backups.copies = backups.copies.filter((copy) => copy.name !== body.name);
      return { copies: backups.copies, address: '', user: '' };
    }
    if (what === 'cancel') {
      if (!server.count) refuse('it\'s too late to cancel. it\'s already going ahead.');
      clearTimeout(server.count);
      server.count = 0;
      tell(server, 'Never mind, ' + server.state.name + ' stays online.');
      for (const one of server.job.steps) if (one.state === 'now') Object.assign(one, { state: 'failed', seconds: Math.round((Date.now() - one.began) / 1000) });
      Object.assign(server.job, { step: 'done', cancelled: true, done: 'the server stayed online, and players were told.', ended: Date.now() });
      return {};
    }
    if (working(server) || ['starting', 'stopping', 'restoring'].includes(server.status)) refuse('the server is busy with something else. try again when that\'s done.');
    if (server.saving) refuse('a backup is running. try again when it\'s done.');
    if (what === 'updates') return isZ(server) ? steam(server, body) : updates(server, body);
    if (what === 'start') {
      const now = space(), others = now.servers.filter((one) => one.on && one.id !== server.id), short = now.system + may(server) + others.reduce((sum, one) => sum + one.most, 0) - now.total;
      if (body.instead) {
        begin(server, [['other', 'turn off ' + others.map((one) => one.name).join(' and '), 12], ['starting', 'wait until it\'s online', 5]]);
        const off = () => { if (body.instead.some((id) => servers[id].status !== 'offline')) return later(1, off); step(server, 'starting'); Object.assign(server, { status: 'starting', since: Date.now() }); later(5, () => { goOn(server, server.told); finish(server, 'the server is online.'); }); };
        for (const id of body.instead) warned(servers[id], 'stop', '');
        later(1, off);
        return {};
      }
      if (short > 0 && others.length) throw Object.assign(new Error('there isn\'t enough memory for ' + server.state.name + ' right now.'), { status: 409, more: { room: now, instead: others.map((one) => ({ id: one.id, name: one.name, online: servers[one.id].here.length, names: servers[one.id].here })) } });
      Object.assign(server, { status: 'starting', since: Date.now() }); later(5, () => goOn(server, server.told));
    } else if (what === 'stop' || what === 'restart') { started = lines(properties); warned(server, what, body.why); }
    else if (what === 'backup') save(server);
    else if (what === 'delete') backups.items = backups.items.filter((one) => one.id !== body.backup);
    else if (what === 'restore') {
      const names = [...server.here];
      for (const name of names) leave(server, name);
      server.status = 'restoring';
      later(6, () => { Object.assign(server, { status: 'starting', since: Date.now() }); note(server, 'an earlier backup was put back'); later(5, () => goOn(server, names)); });
    } else if (what === 'apply') { if (isZ(server)) swapMods(); else apply(server); }
    else refuse(NOT_HERE, 403);
    return {};
  }

  window.fetch = async (what, options = {}) => {
    const url = new URL(what instanceof Request ? what.url : what, location.href);
    if (url.origin !== location.origin) return real(what, options);
    if (!url.pathname.startsWith('/api/')) return real(new URL(url.pathname.split('/').pop() + url.search, base), options);  // on the website the page is in a folder
    await ready;
    let status = 200, said, body = null;
    if (options.method === 'POST') try { body = JSON.parse(options.body); } catch { body = {}; }
    try { said = answer(url, body); } catch (error) {
      if (!error.status) throw error;
      status = error.status;
      said = { ...error.more, error: error.message };
    }
    return new Response(JSON.stringify(said), { status, headers: { 'Content-Type': 'application/json' } });
  };

  // The players' looks were drawn for this demo, in the order of their ids. None of them is from the game.
  const src = Object.getOwnPropertyDescriptor(HTMLImageElement.prototype, 'src');
  Object.defineProperty(HTMLImageElement.prototype, 'src', { ...src, set(value) {
    const asked = /^\/api\/(\w+)\/skin\?player=0*(\w+)/.exec(value), drawn = asked && asked[1] === 'minecraft' && /^[1-5]$/.test(asked[2]);
    src.set.call(this, !asked ? value : drawn ? new URL('skins/' + asked[2] + '.png', base).href : 'data:,');  // without one, the page shows a letter
  } });

  // Looking on Steam starts with a link, so there's one to try.
  document.addEventListener('click', (event) => {
    const box = document.getElementById('linkText');
    if (event.target.closest?.('#addWorkshop,#addMaps') && !box.value) box.value = 'https://steamcommunity.com/sharedfiles/filedetails/?id=' + MORE[0].id;
  });

  // What only makes sense on a panel of your own isn't on the page. On the website, a line on top says what this is.
  const style = document.createElement('style');
  style.textContent = '#logout,#outRow,#alertsLine,#lookBox,#pairBox,#releaseBox,#copyStart{display:none!important}' +
    '#demoLine{position:relative;z-index:1;display:flex;flex-wrap:wrap;align-items:center;justify-content:center;gap:4px 18px;padding:max(8px,env(safe-area-inset-top)) 18px 8px;border-bottom:1px solid rgb(255 138 42/.4);background:rgb(28 18 10);color:var(--soft);font-size:14px;text-align:center}' +
    '#demoLine a{color:var(--ink);line-height:32px;text-underline-offset:3px}';
  document.head.append(style);
  document.addEventListener('click', (event) => {  // no file to pick here, so it goes on as if you did
    if (!event.target.closest('#forgeFile')) return;
    event.stopImmediatePropagation();
    giveForge(new File([''], 'forge-installer.jar'));
  }, true);
  const home = document.currentScript.dataset.home;
  if (home) {
    const line = document.createElement('div'), link = document.createElement('a');
    line.id = 'demoLine';
    link.href = home;
    link.textContent = 'get classypanel';
    line.append('a demo with made-up servers. press anything.', link);
    document.body.prepend(line);
  }
})();
