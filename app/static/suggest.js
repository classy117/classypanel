'use strict';
// What the console suggests while you type a command: the next word, a player, an item, a mob and so on. It only reads the text, the page
// does the rest. commands.js has Minecraft's own list of commands, and names.js the names of everything in the game. Anything they don't
// know, like something from a mod, can still be typed and sent.
(() => {
  const MOST = 8;  // more than that isn't read anyway (Baymard)
  const split = (text) => text.split(' '), noted = (text) => text.split(';').map((one) => { const [word, note = ''] = one.split('|'); return { word, note }; });

  // The everyday ones come first, and say what they do.
  const EVERYDAY = { list: 'who is online', say: 'message to everyone', tp: 'move a player', gamemode: 'creative, survival…', give: 'give a player items', kick: 'disconnect a player',
    time: 'day, night or stop the clock', weather: 'clear, rain or thunder', whitelist: 'who may join', msg: 'private message', effect: 'give or clear effects', difficulty: 'peaceful to hard',
    gamerule: 'rules of the world', ban: 'keep a player out', pardon: 'undo a ban', op: 'make an operator', deop: 'undo an operator', clear: 'empty an inventory', xp: 'give or take experience',
    spawnpoint: 'where a player respawns', summon: 'create a mob', locate: 'find a structure or biome', kill: 'kill players or mobs', seed: 'seed of the world', banlist: 'who is banned', 'save-all': 'save the world now',
    enchant: 'enchant the held item', playsound: 'play a sound', particle: 'show particles', setblock: 'place a block', fill: 'fill an area with a block', title: 'big text on the screen' };
  const RULES = { keep_inventory: 'keep your items when you die', mob_griefing: 'mobs can change blocks', advance_time: 'day and night go on', advance_weather: 'the weather changes',
    players_sleeping_percentage: 'how many have to sleep', spawn_mobs: 'mobs appear by themselves', show_death_messages: 'deaths in the chat', natural_health_regeneration: 'health comes back by itself',
    random_tick_speed: 'how fast plants grow', fall_damage: 'falling hurts', pvp: 'players can hurt each other', immediate_respawn: 'no death screen' };

  // The long lists start with these, and the rest follows from short to long.
  const HANDY = {
    item: 'diamond iron_ingot cooked_beef torch oak_log ender_pearl golden_apple firework_rocket gold_ingot emerald netherite_ingot coal bread arrow bow shield bucket water_bucket redstone stick string '
      + 'stone cobblestone obsidian chest shulker_box elytra totem_of_undying experience_bottle name_tag saddle',
    block: 'air stone dirt grass_block oak_planks glass water lava cobblestone oak_log torch chest glowstone obsidian bedrock barrier',
    mob: 'zombie creeper skeleton villager cow pig sheep chicken horse wolf cat iron_golem spider enderman lightning_bolt allay armor_stand tnt',
    effect: 'speed night_vision regeneration strength jump_boost fire_resistance water_breathing invisibility haste resistance slow_falling glowing saturation instant_health',
    enchantment: 'sharpness efficiency protection unbreaking mending fortune silk_touch looting power infinity feather_falling',
    attribute: 'max_health scale movement_speed jump_strength gravity attack_damage armor step_height block_interaction_range',
    sound: 'entity.player.levelup block.note_block.bell entity.experience_orb.pickup ui.toast.challenge_complete entity.lightning_bolt.thunder entity.ender_dragon.growl entity.creeper.primed ambient.cave entity.villager.no',
    particle: 'heart flame happy_villager totem_of_undying firework cloud end_rod explosion note portal soul_fire_flame smoke cherry_leaves',
    structure: '#village village_plains stronghold fortress ancient_city trial_chambers mansion monument end_city bastion_remnant #shipwreck #ruined_portal #mineshaft pillager_outpost',
    biome: 'cherry_grove mushroom_fields plains desert jungle badlands pale_garden lush_caves deep_dark ice_spikes warm_ocean',
    clock: 'overworld', poi: 'nether_portal home meeting librarian beehive', damage_type: 'generic magic lava fall lightning_bolt', stat: 'play_time mob_kills deaths jump walk_one_cm',
    component: 'enchantments custom_name unbreakable lore max_stack_size damage dyed_color potion_contents stored_enchantments item_model rarity', potion: 'swiftness healing strength night_vision',
    advancement: 'story/mine_diamond story/enter_the_nether end/kill_dragon', loot_table: 'chests/simple_dungeon chests/end_city_treasure chests/ancient_city gameplay/fishing',
  };
  // Short lists, with what it means where the word doesn't say it.
  const COLORS = 'white gray dark_gray black red dark_red gold yellow green dark_green aqua dark_aqua blue dark_blue light_purple dark_purple';
  const range = (name, count) => Array.from({ length: count }, (_, i) => name + '.' + i).join(' ');
  const SLOTS = `weapon.mainhand weapon.offhand armor.head armor.chest armor.legs armor.feet armor.body saddle ${range('hotbar', 9)} ${range('inventory', 27)} ${range('container', 54)} ${range('enderchest', 27)}`;
  const WORDS = {
    bool: 'true;false', gamemode: 'survival;creative;adventure;spectator', dimension: 'overworld;the_nether;the_end', marker: 'day|early morning;noon|the sun is highest;night|it just got dark;midnight|the darkest',
    entity_anchor: 'eyes;feet', swizzle: 'xyz;xz;x;y;z;xy;yz', heightmap: 'world_surface;motion_blocking;motion_blocking_no_leaves;ocean_floor', template_rotation: 'none;clockwise_90;counterclockwise_90;180',
    template_mirror: 'none;front_back;left_right', operation: '+=|add;-=|subtract;*=|multiply;/=|divide;%=|what\'s left after dividing;=|copy;<|the lowest;>|the highest;><|swap',
    scoreboard_slot: 'sidebar|on the right;list|next to names in the player list;below_name|under names in the world;' + split(COLORS).map((c) => 'sidebar.team.' + c + '|only for that team').join(';'),
    team_color: split(COLORS).concat('reset').join(';'), swing_animation: 'whack;stab;none', slot: split(SLOTS).join(';'), slots: [...new Set(split('weapon.mainhand weapon.offhand armor.* hotbar.* inventory.* container.* enderchest.* weapon.* ' + SLOTS))].join(';'),
    criteria: 'dummy|only changed by commands;deathCount|counts deaths;playerKillCount|counts players killed;totalKillCount|counts everything killed;health|shows health;trigger|players can change it;food;air;armor;xp;level',
    turn: '~ ~|as it is now;0 0|south;90 0|west;180 0|north;-90 0|east',
  };

  // Numbers that make sense, and what they mean. What's typed so far is compared without what comes before the last "run".
  const NUMBERS = [
    [/^give \S+ \S+$/, '1;16;64|a full stack'],
    [/^effect give \S+ \S+$/, '30|seconds;60|1 minute;300|5 minutes;1200|20 minutes'],
    [/^effect give \S+ \S+ \S+$/, '0|level 1;1|level 2;2|level 3;4|level 5'],
    [/^(xp|experience) (add|set) \S+$/, '5;10;30;100'],
    [/^time (of \S+ )?add$/, '1000|1 hour in the game;6000|6 hours in the game;1d|1 day in the game'],
    [/^weather \w+$/, '300s|5 minutes;600s|10 minutes;1d|20 minutes'],
    [/^title \S+ times$/, '10t|half a second to appear;0|appears at once'], [/^title \S+ times \S+$/, '70t|stays 3.5 seconds;5s|stays 5 seconds'], [/^title \S+ times \S+ \S+$/, '20t|a second to disappear;0|gone at once'],
    [/^tick rate$/, '20|normal;10|half as fast;40|twice as fast'], [/^tick step$/, '1t|one step;1s|a second'], [/^tick sprint$/, '60s|1 minute;1d|1 day in the game'],
    [/^damage \S+$/, '2|1 heart;10|5 hearts;20|10 hearts'],
    [/^playsound \S+ \S+ \S+ \S+ \S+ \S+$/, '1|normal volume;10|heard from far away'], [/^playsound \S+ \S+ \S+ \S+ \S+ \S+ \S+$/, '1|normal pitch;2|high;0.5|low'],
    [/^gamerule random_tick_speed$/, '3|normal;0|nothing grows;30|10 times as fast'], [/^gamerule players_sleeping_percentage$/, '1|one is enough;50|half of them;100|everyone'], [/^gamerule respawn_radius$/, '10|normal;0|always the same spot'],
    [/^attribute \S+ scale base set$/, '1|normal;0.5|half as big;2|twice as big'], [/^attribute \S+ max_health base set$/, '20|normal, 10 hearts;40|20 hearts'],
    [/^attribute \S+ gravity base set$/, '0.08|normal;0.02|floaty'], [/^attribute \S+ movement_speed base set$/, '0.1|normal for players;0.2|twice as fast'],
    [/^worldborder (set|add)$/, '1000|blocks wide;5000|blocks wide;10000|blocks wide'], [/^setidletimeout$/, '0|never;10|minutes;30|minutes'],
    [/^random (value|roll)$/, '1..6|a die;1..20|a big die;1..100'], [/^scoreboard players (add|remove|set) \S+ \S+$/, '1;5;10'],
    [/^particle \S+ \S+ \S+ \S+ \S+ \S+ \S+$/, '0|speed, standing still;0.1|speed, slow;1|speed, fast'], [/^particle \S+ \S+ \S+ \S+ \S+ \S+ \S+ \S+$/, '10|how many;50|how many;200|how many'],
  ];

  // What can be in the brackets after @e or an item.
  const SELECTOR = { keys: 'type=|kind of mob;distance=|how far away;limit=|how many at most;sort=|nearest, random…;name=;team=;gamemode=;tag=;level=;scores=;x=;y=;z=;dx=;dy=;dz=;x_rotation=;y_rotation=;nbt=;advancements=;predicate=',
    distance: '..5|closer than 5 blocks;..20|closer than 20 blocks;..100|closer than 100 blocks;100..|further than 100 blocks', limit: '1;5;10', sort: 'nearest;furthest;random;arbitrary|doesn\'t matter', level: '30..|30 or more;..5|5 or less' };
  const COMPONENT = { unbreakable: '{}', glider: '{}', intangible_projectile: '{}', enchantments: '{', stored_enchantments: '{', rarity: 'common;uncommon;rare;epic', enchantment_glint_override: 'true|shines;false|doesn\'t shine',
    max_stack_size: '1;16;64;99|the most', damage: '0|like new', dyed_color: '16711680|red;65280|green;255|blue;0|black;16777215|white' };

  const PLACE = /^[~^]?[-+]?[\d.]*$/, NUMBER = /^[-+]?[\d.]+$/, PEOPLE = /^(player|score|(one|names)( player)?)$/;

  // Cut at spaces, but not inside quotes or brackets. The last piece is the one being typed.
  function cut(text) {
    const pieces = [];
    let from = 0, deep = 0, quote = '';
    for (let i = 0; i < text.length; i++) {
      const c = text[i];
      if (quote) { if (c === '\\') i++; else if (c === quote) quote = ''; }
      else if (c === '"' || (c === '\'' && deep)) quote = c;
      else if ('[{('.includes(c)) deep++;
      else if (']})'.includes(c)) deep--;
      else if (c === ' ' && deep < 1) { pieces.push(text.slice(from, i)); from = i + 1; }
    }
    return { pieces, from, open: deep > 0 || quote !== '' };
  }

  function piece(at) {
    const start = COMMANDS[COMMANDS.length - 1];
    return at === '' ? start : typeof at === 'string' ? piece(start[1][at]) : COMMANDS[at];
  }
  function fits(kind, word) {
    if (kind === '3' || kind === '2' || kind === 'turn') return word !== '' && PLACE.test(word);
    if (kind === 'number') return /^[-+\d.]+$/.test(word);
    if (kind === 'time') return /^[\d.]+[dst]?$/.test(word);
    if (kind === 'marker') return /^[a-z]/.test(word);
    if (kind === 'bool' || kind === 'gamemode') return list(kind).some((one) => one.word === word);
    if (PEOPLE.test(kind)) return word !== '' && !NUMBER.test(word) && !/^[~^]/.test(word);
    return word !== '';
  }
  // Everywhere this word can lead to. "wait" counts the numbers of a position that are still to come.
  function step(places, word) {
    const next = [];
    for (const { at, wait } of places) {
      if (wait) { if (PLACE.test(word) && word) next.push({ at, wait: wait - 1 }); continue; }
      const [, words, values] = piece(at);
      if (Object.hasOwn(words, word)) { next.push({ at: words[word], wait: 0 }); continue; }
      for (const [kind, to] of values) if (kind !== 'rest' && fits(kind, word)) next.push({ at: to, wait: kind === '3' ? 2 : kind === '2' || kind === 'turn' ? 1 : 0 });
    }
    return next;
  }

  // A space is easier to type than an underscore on a phone, so to find a name, everything between its words counts as the same.
  const plain = (word) => word.toLowerCase().replace(/[^a-z0-9]/g, '_');
  const lists = {};
  let before = new Map();  // the words you used earlier, and in which place they come
  let everything = null;
  // All names of a kind: [{ word, note, key }]. "item#" also has the tags, which are groups of them. Nothing for a kind that isn't a list.
  function list(kind) {
    if (lists[kind]) return lists[kind];
    let found;
    if (WORDS[kind]) found = noted(WORDS[kind]);
    if (kind === 'command') found = Object.keys(piece('')[1]).map((word) => ({ word, note: EVERYDAY[word] || '' }));
    const names = globalThis.GAME_NAMES, name = kind.replace('#', '');
    if (names && names[name] && !found) {
      const words = split(names[name]).sort((a, b) => a.length - b.length);
      if (names[kind === name ? '' : '#' + name]) words.push(...split(names['#' + name]).map((word) => '#' + word));
      const all = new Set(words);
      found = [...new Set([...split(HANDY[name] || '').filter((word) => all.has(word)), ...words])].filter((word) => kind !== 'mob' || (word !== 'player' && word !== 'fishing_bobber')).map((word) => ({ word, note: '' }));
    }
    if (names && kind === 'criteria') found.push(...split(names.stat).map((word) => ({ word: 'minecraft.custom:minecraft.' + word, note: '' })));
    if (!found) return [];
    for (const one of found) one.key = '_' + plain(one.word);
    return names || WORDS[kind] ? (lists[kind] = found) : found;
  }
  // Names that have these letters at the start, or at the start of one of their words: "sword" finds diamond_sword.
  function search(kind, low) {
    const names = list(kind), again = WORDS[kind] ? [] : names.filter(({ word }) => before.has(word)).sort((a, b) => before.get(a.word) - before.get(b.word)), all = again.length ? new Set([...names.filter(({ word }) => word === low), ...again, ...names]) : names;
    const first = [], second = [], exact = WORDS[kind] && !/^[a-z]/.test(low), key = '_' + plain(low);
    for (const { word, note, key: whole } of all) {
      const hit = low === '' ? 0 : exact ? (word.startsWith(low) ? 0 : -1) : whole.indexOf(key);
      if (hit === 0) first.push({ word, note, hit }); else if (hit > 0) second.push({ word, note, hit });
      if (first.length === MOST) break;
    }
    return [...first, ...second].slice(0, MOST);
  }
  const isName = (kind, word) => list(kind).some((one) => one.word === word.replace('minecraft:', ''));

  // people: [{ name, online, listed, op, banned }], with who's online first. Nobody is offered a command that would do nothing.
  function names(kind, before, people) {
    const [first, second] = before;
    if (kind !== 'player') return people.filter((p) => p.online).map((p) => ({ word: p.name }));
    const wanted = { ban: (p) => !p.banned, pardon: (p) => p.banned, op: (p) => !p.op, deop: (p) => p.op }[first]
      || (first === 'whitelist' ? (p) => (second === 'add' ? !p.listed : p.listed) : () => true);
    return people.filter(wanted).map((p) => ({ word: p.name, note: p.online && people.some((other) => !other.online) ? 'online' : '' }));
  }
  // The @ ones. Only the useful ones show up by themselves, the rest after typing "@".
  function groups(kind, typed, people, as) {
    const one = kind.startsWith('one'), mobs = !kind.endsWith('player'), found = [];
    if (as) found.push({ word: '@s', note: 'the one after "as"' });
    if (!one && people.some((p) => p.online)) found.push({ word: '@a', note: 'everyone online' });
    if (mobs && !one && kind !== 'score') found.push({ word: '@e[type=', note: 'one kind of mob', half: true });
    if (typed) {
      found.push({ word: '@p', note: 'the nearest player' }, { word: '@r', note: 'a random player' });
      if (mobs) found.push({ word: '@n[type=', note: 'the nearest mob of a kind', half: true });
      if (mobs && !one) found.push({ word: '@e', note: 'every mob, item and player' });
    }
    return found;
  }

  // Inside brackets: what can be set, then its values, and then the end. Gives where the word begins and the options, like suggest.
  function inside(typing, kinds, people, own) {
    const open = typing.indexOf('['), name = typing.slice(0, open).replace('minecraft:', ''), body = typing.slice(open + 1);
    const who = /^@[aenprs]$/.test(name) && kinds.some((kind) => PEOPLE.test(kind) && kind !== 'player');
    const item = kinds.some((kind) => kind.startsWith('item')), block = kinds.some((kind) => kind.startsWith('block'));
    if (open < 1 || (!who && !item && !block)) return null;
    let from = 0, deep = 0, quote = '';
    const used = /^@[snp]$/.test(name) ? ['limit', 'sort'] : /^@[ar]$/.test(name) ? ['type'] : [];
    const single = kinds.some((kind) => kind.startsWith('one'));
    for (let i = 0; i < body.length; i++) {
      const c = body[i];
      if (quote) { if (c === '\\') i++; else if (c === quote) quote = ''; }
      else if (c === '"' || c === '\'') quote = c;
      else if ('[{('.includes(c)) deep++;
      else if (']})'.includes(c)) deep--;
      else if (c === ',' && !deep) {  // only a tag, or one with "not" like type=!cow, can be there twice
        const [key, set = ''] = body.slice(from, i).replace('minecraft:', '').split('=');
        if (key.trim() !== 'tag' && set[0] !== '!') used.push(key.trim());
        from = i + 1;
      }
    }
    while (body[from] === ' ') from++;
    const part = body.slice(from), is = part.indexOf('='), half = (o) => ({ ...o, half: true });
    const match = (all, low) => all.map((o) => ({ note: '', ...o, hit: plain(o.word).indexOf(plain(low)) })).filter((o) => o.hit === 0 || (o.hit > 0 && /[^a-z0-9]/i.test(o.word[o.hit - 1])));
    const state = block && (globalThis.BLOCK_STATES || []).find(([, which]) => split(which).includes(name)), settings = state ? state[0].split(';').map((one) => one.split('=')) : [];
    if (is < 0) {  // what to set
      if (quote || deep) return null;
      const low = part.replace('minecraft:', ''), all = who ? noted(SELECTOR.keys) : block ? settings.map(([key]) => ({ word: key + '=' })) : search('component', low).map(({ word, note }) => ({ word: word + '=', note }));
      const left = match(all, low).filter(({ word }) => !used.includes(word.slice(0, -1)));
      return { from: typing.length - low.length, options: left.map(half) };
    }
    const key = part.slice(0, is).replace('minecraft:', '').trim(), not = who && part[is + 1] === '!' ? 1 : 0, value = part.slice(is + 1 + not);
    if (item && /^(stored_)?enchantments$/.test(key) && /^\{[^{}]*$/.test(value)) {
      const one = value.slice(value.lastIndexOf(value.includes(',') ? ',' : '{') + 1).trim(), [which, level] = one.split(':');
      if (level === undefined) return { from: typing.length - which.length, options: search('enchantment', which).map((o) => half({ ...o, word: o.word + ':' })) };
      const most = (globalThis.ENCHANTMENT_LEVELS || {})[which] || 5;
      if (level) return { from: typing.length - level.length, options: NUMBER.test(level) ? [half({ word: level + '}]', note: 'done', hit: 0 }), half({ word: level + ',', note: 'add another', hit: 0 })] : [] };
      return { from: typing.length, options: Array.from({ length: most }, (_, i) => half({ word: String(most - i), note: i ? '' : 'the highest', hit: 0 })) };
    }
    if (quote || (deep && value !== '{')) return null;
    const some = { type: () => search('mob#', value), gamemode: () => search('gamemode', value), team: () => match(own.team || [], value), name: () => match(people.map((p) => ({ word: p.name })), value) };
    const setting = settings.find(([one]) => one === key);
    const known = who ? (some[key] ? some[key]() : match(noted((single && key === 'limit' ? '1' : SELECTOR[key]) || '').filter((o) => o.word), value)) : setting ? match(setting[1].split(',').map((word) => ({ word })), value)
      : key === 'potion_contents' ? search('potion', value) : match(noted(COMPONENT[key] || '').filter((o) => o.word), value);
    const rest = known.filter((o) => o.word !== value).map(half), whole = known.length > rest.length;
    const only = setting || (who && /^(type|gamemode|sort|team)$/.test(key) && !value.includes(':')), count = who && /^(distance|limit|level|d?[xyz]|[xy]_rotation)$/.test(key);
    const done = whole || (!only && (/^(scores|advancements|nbt)$/.test(key) ? value.endsWith('}') : count ? /^[-\d.]*\d(\.\.)?$/.test(value) : /[\w}\]"']$/.test(value) && (!rest.length || NUMBER.test(value))));
    return { from: typing.length - value.length, options: done ? [{ word: value + ']', note: 'done', hit: 0 }, half({ word: value + ',', note: 'add another', hit: 0 }), ...rest] : rest };
  }

  // text is everything up to the cursor. Gives where the word begins, and what could stand there: { word, note, more, hit }.
  // hit is where the typed letters are in the word, and more means that something can follow it after a space.
  // own has the names that only this server knows: { team, objective, function, 'pack on', 'pack off', ip }. used has the words you used
  // earlier, best first. They come first in the long lists, and so do the commands.
  function suggest(text, people, own = {}, used = []) {
    before = new Map(used.map((word, i) => [word, i]));
    const lead = /^\s*\/?(minecraft:)?/.exec(text)[0].length, { pieces, from, open } = cut(text.slice(lead));
    let typing = text.slice(lead + from), start = lead + from;
    const none = { from: text.length, options: [] };
    if (typeof COMMANDS === 'undefined' || (!pieces.length && !typing)) return none;
    const mine = Object.fromEntries(Object.entries(own).map(([kind, all]) => [kind, all.map((word) => ({ word }))]));
    let places = [{ at: '', wait: 0 }];
    const spots = [];  // where a name from a long list could have begun, in case it's typed with spaces
    const look = (count) => { for (const { at, wait } of places) for (const [kind, to] of wait ? [] : piece(at)[2]) if (HANDY[kind.replace('#', '')] || (globalThis.GAME_NAMES || {})[kind.replace('#', '')]) spots.push({ kind, to, count }); };
    look(0);
    pieces.forEach((word, i) => { places = step(places, word); if (i < pieces.length - 1) look(i + 1); });
    const follows = (to) => { const [, words, values] = piece(to); return Object.keys(words).length + values.length > 0; };
    const here = places.flatMap(({ at, wait }) => (wait ? [] : piece(at)[2]));
    if (open && !(typing[0] === '"' && here.some(([kind]) => kind.startsWith('pack')))) {
      const found = inside(typing, here.map(([kind]) => kind), people, mine);
      if (!found || !found.options.length) return none;
      const after = here.some(([, to]) => follows(to));
      return { from: start + found.from, options: found.options.slice(0, MOST).map(({ word, note, hit, half }) => ({ word, note, hit, more: !half && after })) };
    }
    if (typing.startsWith('minecraft:')) { typing = typing.slice(10); start += 10; }

    const found = new Map(), low = typing.toLowerCase();
    const add = ({ word, note = '', half }, more, hit, rank) => {
      if (found.has(word)) found.get(word).more ||= more; else found.set(word, { word, note, more: more && !half, hit, order: (hit ? 100 : 0) + rank * 10 });
    };
    const offer = (one, to, rank) => {
      const hit = one.word.toLowerCase().indexOf(low);
      // In the middle of a word only counts where a part of it begins, and for names of players.
      if (hit < 0 || (hit && rank !== 2 && !/[^a-z0-9]/i.test(one.word[hit - 1]))) return;
      add(one, follows(to), hit, rank);
    };
    const said = pieces.map((word) => word.replace(/ /g, '_').replace('minecraft:', '')), tail = said.slice(said.lastIndexOf('run') + 1).join(' ');
    const there = /(^| )(at|positioned) /.test(said.join(' ')), as = said.slice(0, -1).includes('as');
    const spot = there ? 'the spot after "at"' : 'the world spawn', notes = tail === '' ? EVERYDAY : tail === 'gamerule' ? RULES : null, usual = Object.keys(notes || {});
    for (const { at, wait } of places) {
      if (wait) {  // the rest of a position that began with ~
        const marks = said.slice(wait - 3).filter((word) => /^[~^]/.test(word));
        if (marks.length && /^[~^]?$/.test(typing)) add({ word: Array(wait).fill(marks[0][0]).join(' ') }, follows(at), 0, 1);
        continue;
      }
      const [, words, values] = piece(at);
      for (const [word, to] of Object.entries(words)) offer({ word, note: notes && notes[word] }, to, notes && !usual.includes(word) && !before.has(word) ? 1 : 0);
      for (const [kind, to] of values) {
        if (PEOPLE.test(kind)) {
          for (const one of names(kind, said, people)) offer(one, to, 2);
          if (kind !== 'player') for (const one of groups(kind, low, people, as)) offer(one, to, 3);
        } else if (kind === '3' || kind === '2') {
          if (/^(tp|teleport)$/.test(tail) && !as) continue;  // the console itself can't go anywhere
          if (/^~?$/.test(low)) add({ word: kind === '3' ? '~ ~ ~' : '~ ~', note: spot }, follows(to), 0, 4);
          if (/^\^?$/.test(low) && kind === '3' && there) add({ word: '^ ^ ^3', note: '3 blocks ahead' }, follows(to), 0, 4);
        } else if (mine[kind]) for (const one of mine[kind]) offer(one, to, 1);
        else for (const one of search(kind, low)) add(one, follows(to), one.hit, 1);
        if (kind === 'number' || kind === 'time') {
          const [, help] = NUMBERS.find(([when]) => when.test(tail)) || [], [, enchantment] = /^enchant \S+ (\S+)$/.exec(tail) || [], most = (globalThis.ENCHANTMENT_LEVELS || {})[enchantment];
          if (low === '' && help) for (const one of noted(help)) add(one, follows(to), 0, 2);
          if (low === '' && most) for (let i = most; i; i--) add({ word: String(i), note: i === most ? 'the highest' : '' }, follows(to), 0, 2);
        }
      }
    }

    // "diamond sw" finds diamond_sword too: when nothing else fits, or the first word isn't a name by itself.
    for (const { kind, to, count } of spots) {
      const words = pieces.slice(count), key = [...words, typing].join(' ').replace(/^minecraft:/, '').toLowerCase(), alone = isName(kind, words[0]);
      if (!/^#?[a-z]/.test(key) || (alone && (found.size || !/^[a-z]/.test(low)))) continue;
      const some = search(kind, key).filter((one) => !alone || one.hit === 0);
      if (some.length) return { from: text.length - key.length, options: some.map((one) => ({ ...one, more: follows(to) })) };
    }

    const place = (o) => (notes && before.has(o.word) ? before.get(o.word) - before.size : usual.includes(o.word) ? usual.indexOf(o.word) : 0);
    const options = [...found.values()].sort((a, b) => a.order - b.order || place(a) - place(b)).slice(0, MOST);
    if (options.length === 1 && options[0].word === typing) return none;  // it's already there
    return { from: start, options };
  }
  // The commands and names in a text that was sent, to suggest those first next time. Never anything else, like what you say or type yourself.
  suggest.known = (text) => {
    if (!globalThis.GAME_NAMES || typeof COMMANDS === 'undefined') return [];
    everything ||= new Set(Object.values(GAME_NAMES).flatMap(split));
    const all = cut(text.replace(/^\s*\/?/, '') + ' ').pieces.map((word) => word.replace('minecraft:', '')).filter(Boolean), starts = (i) => !i || all[i - 1] === 'run';
    const said = all.findIndex((word, i) => starts(i) && /^(say|me|msg|tell|w|teammsg|tm|tellraw|title)$/.test(word)), words = said < 0 ? all : all.slice(0, said + 1);
    return [...new Set(words.filter((word, i) => (starts(i) ? Object.hasOwn(piece('')[1], word) : everything.has(word.split('[')[0]))).map((word) => word.split('[')[0]))];
  };
  globalThis.suggest = suggest;
})();

// The same for Zomboid, whose console has far fewer commands. Which ones there are and what comes after them is written down here. The items, the
// vehicles and the settings come from this server's own files (own), so what a mod adds is in there too. Commands that only do something to the one who
// types them, in the game, are left out: here that's nobody. In the game's console names and items go between quotes.
(() => {
  const MOST = 8;
  // A command, what it does, and what comes after it.
  const TOWN = [['players', 'who is online'], ['servermsg', 'message to everyone', 'text'], ['additem', 'give a player items', 'online item count'], ['addvehicle', 'park a car next to a player', 'vehicle online'],
    ['addxp', 'give a player experience', 'online skill'], ['teleportplayer', 'move a player to another', 'online online'], ['teleportto', 'move a player to a spot', 'online place'], ['kickuser', 'disconnect a player', 'online why text'],
    ['banuser', 'keep a player out', 'free ban text'], ['unbanuser', 'undo a ban', 'banned'], ['setaccesslevel', 'admin, moderator…', 'anyone role'], ['godmodeplayer', 'nothing hurts a player', 'online switch'],
    ['invisibleplayer', 'zombies don\'t see a player', 'online switch'], ['noclipplayer', 'walk through walls', 'online switch'], ['startrain', 'rain until you stop it', 'rain'], ['stoprain', 'end the rain'], ['startstorm', 'thunder and rain', 'hours'],
    ['stopweather', 'clear the sky'], ['createhorde', 'zombies around a player', 'horde online'], ['chopper', 'a helicopter for someone', 'chopper'], ['gunshot', 'a shot near someone'], ['lightning', 'lightning near a player', 'online'],
    ['thunder', 'thunder near a player', 'online'], ['save', 'save the world now'], ['changeoption', 'change a server setting', 'option value'], ['showoptions', 'all server settings'], ['reloadoptions', 'read the settings again'],
    ['adduser', 'let someone join', 'new'], ['addusertowhitelist', 'someone online may join again', 'online'], ['addalltowhitelist', 'everyone online may join again'], ['removeuserfromwhitelist', 'take someone off the list', 'listed'],
    ['setpassword', 'a new password for someone', 'anyone new'], ['voiceban', 'mute someone\'s voice', 'online switch'], ['connections', 'who is connected, and how'], ['checkModsNeedUpdate', 'are there newer mods'],
    ['addtosafehouse', 'let someone in a safehouse', 'new'], ['kickfromsafehouse', 'put someone out of a safehouse', 'new'], ['releasesafehouse', 'end a safehouse', 'new'],
    ['removemapsymbolsforuser', 'clear what someone drew on the map', 'anyone'], ['banid', 'ban a steam id', 'new'], ['unbanid', 'undo that', 'new'], ['banip', 'ban an address', 'new'], ['unbanip', 'undo that', 'new'], ['help', 'every command'], ['quit', 'save and stop the server']];
  const AFTER = Object.fromEntries(TOWN.map(([word, , after = '']) => [word.toLowerCase(), after.split(' ')]));
  // Short lists, with what each one means. They're written the way the game wants them.
  const pairs = (text) => text.split(';').map((one) => { const [word, note = ''] = one.split('|'); return { word, note }; });
  const PICK = {
    count: pairs('1;5;10;50'), switch: pairs('-true|on;-false|off'), rain: pairs('20|a drizzle;55|rain;100|pouring'), hours: pairs('6|hours in the game;24|a day in the game'), horde: pairs('10|a few;50|a lot;100|good luck'),
    chopper: pairs('stop|send it away;start|send one'), why: pairs('-r|with a reason'), ban: pairs('-r|with a reason;-ip|their address too'), text: [{ word: '"', note: 'then what you want to say, and another quote', half: true }],
    role: pairs('user|plays along;moderator|keeps order;gm|game master, can give things;overseer|sees and gives a bit more;observer|only looks around;admin|can do everything;priority|always gets in').map((one) => ({ ...one, word: '"' + one.word + '"' })),
    skill: pairs('Woodwork|carpentry;Cooking;Farming;Fishing;Trapping;PlantScavenging|foraging;Doctor|first aid;Electricity|electrical;MetalWelding|welding;Mechanics;Tailoring;Blacksmith|blacksmithing;Masonry;Pottery;Carving;'
      + 'FlintKnapping|knapping;Glassmaking;Butchering;Husbandry|animal care;Tracking;Aiming;Reloading;Axe;Blunt|long blunt;SmallBlunt|short blunt;LongBlade;SmallBlade|short blade;Spear;Maintenance;Fitness;Strength;Sprinting;Lightfoot|lightfooted;Nimble;Sneak|sneaking')
      .map((one) => ({ ...one, word: one.word + '=', half: true })),
  };
  // What comes first before you type, and another name for the cars whose brand says little.
  const FIRST = {
    item: ['Axe', 'Sledgehammer', 'Katana', 'Pistol', 'Bullets9mmBox', 'Shotgun', 'ShotgunShellsBox', 'Bag_ALICEpack', 'FirstAidKit', 'TinnedBeans', 'PetrolCan', 'Generator'].map((name) => 'Base.' + name),
    vehicle: ['CarNormal', 'SmallCar', 'SUV', 'OffRoad', 'SportsCar', 'PickUpTruck', 'Van', 'VanAmbulance', 'CarLightsPolice', 'VanSpiffo'].map((name) => 'Base.' + name),
  };
  const CALLED = { 'Base.CarNormal': 'sedan', 'Base.SmallCar': 'compact', 'Base.SUV': 'suv', 'Base.OffRoad': 'off-road', 'Base.SportsCar': 'sports car', 'Base.PickUpTruck': 'pickup', 'Base.Van': 'van' };
  const WHO = { online: (p) => p.online, anyone: () => true, free: (p) => !p.banned, banned: (p) => p.banned, listed: (p) => p.listed };

  // Cut at spaces, but not between quotes. The last piece is the one being typed.
  function pieces(text) {
    const found = [];
    let from = 0, quote = false;
    for (let i = 0; i < text.length; i++) {
      if (text[i] === '"') quote = !quote;
      else if (text[i] === ' ' && !quote) { if (i > from) found.push(text.slice(from, i)); from = i + 1; }
    }
    return { before: found, from };
  }
  // Where the typed letters begin in a word, if that's where a part of it begins: "ammo" finds BoxOfAmmo and "box of ammo". -1 if it's not there.
  function where(word, low) {
    if (!low) return 0;
    for (let at = word.toLowerCase().indexOf(low); at >= 0; at = word.toLowerCase().indexOf(low, at + 1)) if (!at || !/[a-z0-9]/i.test(word[at - 1]) || (/[A-Z]/.test(word[at]) && /[a-z0-9]/.test(word[at - 1]))) return at;
    return -1;
  }
  function options(kind, before, people, own) {
    if (WHO[kind]) return people.filter(WHO[kind]).filter((p) => kind !== 'online' || before.at(-1) !== '"' + p.name + '"').map((p) => ({ word: '"' + p.name + '"', note: kind !== 'online' && p.online ? 'online' : '' }));
    if (kind === 'item' || kind === 'vehicle') {
      const all = own[kind + 's'] || [], found = new Map(all.map((one) => [one[0], one]));
      return [...new Set([...FIRST[kind].map((id) => found.get(id)).filter(Boolean), ...all])].map(([id, name]) => ({ word: '"' + id + '"', note: CALLED[id] ? CALLED[id] + ', ' + name.toLowerCase() : name.toLowerCase(), named: true }));
    }
    if (kind === 'option') return (own.options || []).map(({ key }) => ({ word: key }));
    if (kind === 'value') {
      const set = (own.options || []).find(({ key }) => key === before.at(-1));
      if (!set) return [];
      const some = set.kind === 'switch' ? [['true', 'on'], ['false', 'off']] : set.kind === 'menu' ? set.choices : set.kind === 'number' ? [[set.usual, 'normal'], [String(set.low), 'the lowest'], [String(set.high), 'the highest']] : [];
      return some.filter(([value], i) => value !== undefined && some.findIndex(([other]) => other === value) === i).map(([value, note]) => ({ word: '"' + value + '"', note: note.toLowerCase() + (value === set.value ? ', as it is now' : '') }));
    }
    return PICK[kind] || [];
  }

  function suggestTown(text, people, own = {}, used = []) {
    const lead = /^\s*\/?/.exec(text)[0].length, { before, from } = pieces(text.slice(lead)), typing = text.slice(lead + from), none = { from: text.length, options: [] };
    if (!before.length && !typing) return none;
    const kinds = before.length ? AFTER[before[0].toLowerCase()] || [] : null, kind = kinds ? kinds[before.length - 1] || '' : 'command';
    if ((kind === 'text' && typing) || /^".*"$/.test(typing)) return none;  // it's your own words, or done
    const all = kinds ? options(kind, before.slice(1), people, own) : TOWN.map(([word, note]) => ({ word, note })), low = typing.replace(/^"/, '').toLowerCase(), first = [], second = [], third = [];
    const rank = new Map(used.map((word, i) => [word, i])), mine = kind === 'command' || kind === 'item' || kind === 'vehicle' || kind === 'skill' ? [...all.filter(({ word }) => rank.has(word)).sort((a, b) => rank.get(a.word) - rank.get(b.word)), ...all.filter(({ word }) => !rank.has(word))] : all;
    for (const { word, note = '', named, half } of mine) {
      const quoted = word[0] === '"' ? 1 : 0, whole = word.slice(quoted).toLowerCase(), bare = whole.replace(/"$/, '');
      const more = !half && Boolean(kinds ? kinds[before.length] : AFTER[whole][0]);
      if (bare === low && !quoted && !more) continue;  // it's all there already
      let hit = where(word.slice(quoted), low), named_at = named || kind === 'skill' ? where(note, low) : -1;
      if (hit < 0 && named_at < 0 && kind === 'command' && low.length > 2) hit = whole.indexOf(low);  // these are written as one word: "horde" finds createhorde
      if (hit < 0 && named_at < 0 && kind === 'command' && low.length > 2) named_at = where(note, low);  // "heli" finds chopper, by what it does
      if (hit < 0 && named_at < 0) continue;
      const one = { word, note, hit: hit < 0 ? word.length : hit + quoted, more };
      // What's called exactly that comes first, then what begins with it.
      (low && (note === low || bare.split('.')[1] === low) ? first : hit === 0 || named_at === 0 ? second : third).push(one);
    }
    return { from: lead + from, options: [...first, ...second, ...third].slice(0, MOST) };
  }
  // Only the command, and the item, vehicle or skill in it. Never who it was for, or what you said.
  suggestTown.known = (text) => {
    const { before: [command = '', ...rest] } = pieces(text.replace(/^\s*\/?/, '') + ' '), after = AFTER[command.toLowerCase()];
    if (!after) return [];
    return [TOWN.find(([word]) => word.toLowerCase() === command.toLowerCase())[0], ...rest.filter((word, i) => (after[i] === 'item' || after[i] === 'vehicle') && /^"[\w-]+\.[\w-]+"$/.test(word)), ...rest.filter((word, i) => after[i] === 'skill' && /^\w+=\d+$/.test(word)).map((word) => word.replace(/\d+$/, ''))];
  };
  globalThis.suggestTown = suggestTown;
})();
