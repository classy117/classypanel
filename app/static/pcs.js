'use strict';
// The line at the top of a phone: it says which pc this is, and opens a menu with its version, "sign out" and other pcs, that you or a
// friend run. Those show in a frame, straight from their own address, with a sign-in of their own. Neither page can read or press
// anything in the other: they only send each other the few messages below. The list stays on this device, and has no keys in it.
{
  const MINE = location.origin, ANSWER = 7000;  // ms a pc gets to answer
  // On a computer "sign out" is in the bar at the top, and there are tabs. The Windows app has a menu like this one.
  const app = !framedBy && !window.classypanelDemo, phone = matchMedia('(max-width:640px),(pointer:coarse)'), others = MINE.startsWith('https:');  // only a panel with https can show another
  const icon = (path) => '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="' + path + '"/></svg>', X = icon('M7 7l10 10M17 7L7 17');
  const WORDS = { on: 'online', wait: 'connecting', bad: 'offline' };
  const rows = new Map(), lights = new Map(), checks = new Map();  // by address
  let signed = {}, list = [], open = MINE, frame = null, frameOf = '', waiting = 0, renaming = '', looking = 0, again = 0, why = '', newer = null;

  // [{ at: its address, called: its own name for itself, name: what you call it here }], and this panel's own has its version, which is the app's
  try { list = JSON.parse(localStorage.getItem('pcs')) || []; } catch (error) { /* starts over */ }
  list = Array.isArray(list) ? list.filter((pc) => pc && /^https:\/\/[a-z0-9.-]+(:\d+)?$/.test(pc.at)) : [];
  if (!list.some((pc) => pc.at === MINE)) list.unshift({ at: MINE });
  const one = (at) => list.find((pc) => pc.at === at), short = (at) => at.split('//')[1].split(/[.:]/)[0], given = (pc) => pc.called || short(pc.at), nameOf = (pc) => pc.name || given(pc);
  const save = () => { try { localStorage.setItem('pcs', JSON.stringify(list)); if (open === MINE) localStorage.removeItem('pc'); else localStorage.setItem('pc', open); } catch (error) { /* it's full */ } };
  const called = (at, name) => { const pc = one(at); if (pc && typeof name === 'string' && name && pc.called !== name.slice(0, 60)) { pc.called = name.slice(0, 60); save(); draw(); } };

  function light(at, what, now) {
    if (typeof now === 'boolean' && signed[at] !== now) { signed[at] = now; draw(); }
    if (!WORDS[what] || lights.get(at) === what) return;
    lights.set(at, what);
    draw();
  }

  // Asks a pc if it's there, with its small page out of sight (here.html). Gives its name, or null. With "out", it signs this app out as well.
  function check(at, out) {
    if (!out && checks.has(at)) return checks.get(at);
    if (at === MINE) return fetch('/api/setup', { redirect: 'manual', signal: AbortSignal.timeout(ANSWER) }).then((answer) => (answer.status >= 500 ? null : one(MINE).called || short(MINE)), () => null);
    const asked = new Promise((done) => {
      const ear = Object.assign(make('iframe', 'here-frame'), { src: at + '/here.html?app=' + encodeURIComponent(MINE), title: '' });
      const end = (answer) => { clearTimeout(late); window.removeEventListener('message', hear); ear.remove(); if (!out) checks.delete(at); done(answer); };
      const hear = (event) => {
        if (event.source !== ear.contentWindow || event.origin !== at || !event.data) return;
        if (event.data.classypanel === 'here' && out) return ear.contentWindow.postMessage({ classypanel: 'sign out' }, at);
        if (event.data.classypanel === (out ? 'signed out' : 'here')) end(String(event.data.name || '') || short(at));
      };
      const late = setTimeout(() => end(null), ANSWER);
      window.addEventListener('message', hear);
      ear.setAttribute('sandbox', 'allow-scripts allow-same-origin');
      document.body.append(ear);
    });
    if (!out) checks.set(at, asked);
    return asked;
  }
  // The lights in the list, for as long as it's open. The pc that's showing says it by itself.
  function look() {
    clearTimeout(looking);
    if ($('pcBox').hidden) return;
    looking = setTimeout(look, 15000);
    if (document.hidden) return;
    for (const { at } of list) {
      if (at === open && lights.get(at) === 'on') continue;
      if (!lights.has(at)) light(at, 'wait');
      check(at).then((name) => { called(at, name); if (at !== open || !frame) light(at, name ? 'on' : 'bad'); });
    }
  }

  const drop = () => { if (frame) frame.remove(); frame = null; frameOf = ''; };
  // What the page in the frame has to know: how much room the phone needs at its edges, and if it's the one that's showing.
  function tell() {
    if (!frame || !frame.classList.contains('ready')) return;  // its page isn't in yet, and asks when it is
    const edges = getComputedStyle($('pcTop')), px = (side) => parseFloat(edges['scrollMargin' + side]) || 0;
    frame.contentWindow.postMessage({ classypanel: 'app', bottom: px('Bottom'), left: px('Left'), right: px('Right'), resting: open !== frameOf || document.hidden }, frameOf);
  }
  function away(what) {
    const name = nameOf(one(open));
    why = what;
    clearTimeout(waiting);
    clearTimeout(again);
    if (what === 'off') {
      light(open, 'bad');
      again = setTimeout(retry, 10000);  // it opens by itself once it's back
    }
    setText('pcAwayName', { off: name + ' is offline', login: 'sign in to ' + name, forgets: name + ' can\'t stay open here' }[what]);
    setText('pcAwayWhy', { off: 'it doesn\'t answer. check that it\'s on and that its panel is up to date' + (open.endsWith('.ts.net') ? ', and that tailscale is connected on this phone.' : '.'),
      login: 'a cloudflare login guards this address, and that only opens in the browser.', forgets: 'this phone doesn\'t keep you signed in to it inside another app. updating the phone may help. until then, it works in the browser.' }[what]);
    $('pcAgain').hidden = what === 'login';
    $('pcAway').hidden = false;
    if (frame && what !== 'off') drop();
    else if (frame) frame.classList.remove('ready');
  }
  async function retry() {
    const at = open;
    if (document.hidden) { again = setTimeout(retry, 10000); return false; }
    const name = await check(at);
    if (at !== open || why !== 'off') return true;
    if (name) { load(); return true; }
    again = setTimeout(retry, 10000);
    return false;
  }
  function load(key) {
    drop();
    clearTimeout(again);
    clearTimeout(waiting);
    why = '';
    $('pcAway').hidden = true;
    delete signed[open];  // it says so once it knows
    light(open, 'wait');
    frame = Object.assign(make('iframe'), { src: open + '/?app=' + encodeURIComponent(MINE) + (key ? '#' + key : ''), title: nameOf(one(open)), allow: 'clipboard-write; publickey-credentials-get; publickey-credentials-create' });
    frame.setAttribute('sandbox', 'allow-scripts allow-same-origin allow-forms allow-modals allow-downloads allow-popups allow-popups-to-escape-sandbox');  // it can't take the app itself somewhere else
    frameOf = open;
    $('pcs').append(frame);
    waiting = setTimeout(() => away('off'), ANSWER + 3000);
  }
  // Another pc comes to the front. This panel's own page waits behind it, and one other stays loaded, so going back and forth is quick.
  function show(at, key) {
    if (!one(at)) return;
    const same = at === open;
    open = at;
    resting = at !== MINE;
    clearTimeout(again);
    clearTimeout(waiting);
    $('pcs').hidden = !resting;
    document.documentElement.classList.toggle('elsewhere', resting);
    for (const id of ['panel', 'login']) $(id).inert = resting;
    if (resting) {
      ready();  // its own page may still be opening
      if (frameOf !== at || key || why) load(key);
    } else {
      why = '';
      if (!same) $('login').hidden ? refresh() : showLogin();
    }
    tell();
    save();
    draw();
  }

  window.addEventListener('message', (event) => {
    if (!frame || event.source !== frame.contentWindow || event.origin !== frameOf || !event.data) return;
    const { classypanel: what, light: now, name } = event.data;
    if (what === 'hello') {
      clearTimeout(waiting);
      clearTimeout(again);
      called(frameOf, name);
      why = '';
      $('pcAway').hidden = true;
      frame.classList.add('ready');
      light(frameOf, 'on');
      tell();
    }
    if (what === 'light') light(frameOf, now && (now === 'on' ? 'on' : 'bad'), event.data.signed);
    if (what === 'stuck' && open === frameOf) away(event.data.why === 'login' ? 'login' : 'forgets');
  });
  window.addEventListener('resize', tell);
  document.addEventListener('visibilitychange', () => { tell(); if (!document.hidden) { look(); if (why === 'off') retry(); } });

  // The list. A line opens its pc, the pencil renames it, the dots move it and the x takes it off.
  function row(at) {
    const line = make('div', 'item'), text = make('div'), go = make('button', 'go'), top = make('div', 'called-line'), name = make('b'), pencil = make('button', 'pencil'), small = make('small');
    const grip = make('button', 'plain grip'), off = make('button', 'away'), form = make('form'), input = make('input', 'called'), keep = make('button', 'btn small', 'save');
    go.type = pencil.type = grip.type = off.type = 'button';
    pencil.innerHTML = icon('M4.5 19.5l1-4.2L16 4.8a1.8 1.8 0 0 1 2.6 0l.6.6a1.8 1.8 0 0 1 0 2.6L8.7 18.5z');
    grip.innerHTML = icon('M9 6.5h.01M15 6.5h.01M9 12h.01M15 12h.01M9 17.5h.01M15 17.5h.01');
    pencil.title = 'rename';
    grip.title = 'drag to move';
    off.title = 'remove this pc from the app';
    Object.assign(input, { maxLength: 40, autocomplete: 'off', spellcheck: false, enterKeyHint: 'done' });
    keep.type = 'submit';
    top.append(name, pencil);
    small.append(make('i', 'dot'), make('span'), at.split('//')[1]);
    text.append(go, top, small);
    form.append(input, keep);
    line.append(grip, text, off, form);
    const done = () => { renaming = ''; draw(); pencil.focus({ preventScroll: true }); };
    go.onclick = () => { shut(); show(at); };
    pencil.onclick = () => { renaming = at; input.value = nameOf(one(at)); draw(); input.focus(); input.select(); };
    input.onkeydown = (event) => { if (event.key === 'Escape') { event.stopPropagation(); done(); } };
    form.onsubmit = (event) => {  // only what this app calls it. an empty name gives it its own again
      event.preventDefault();
      const said = input.value.trim(), pc = one(at);
      if (said && said !== given(pc)) pc.name = said; else delete pc.name;
      save();
      done();
    };
    const plain = () => { off.classList.remove('sure'); off.innerHTML = X; };
    off.onclick = () => {  // once to ask, once more to do it. nothing happens to that pc, only to this list
      if (off.classList.contains('sure')) return remove(at);
      off.classList.add('sure');
      off.textContent = 'remove';
    };
    off.onblur = plain;
    plain();
    grip.onkeydown = (event) => {
      const from = list.indexOf(one(at)), to = { ArrowUp: from - 1, ArrowDown: from + 1, Home: 0, End: list.length - 1 }[event.key];
      if (to === undefined || held) return;
      event.preventDefault();
      if (to !== from && to >= 0 && to < list.length) put(at, to);
    };
    line.addEventListener('pointerdown', (event) => {
      if (event.button || held || renaming || !grip.contains(event.target)) return;
      take(line, event, $('pcBox'), (to) => put(at, to), draw);
    });
    return { line, go, name, pencil, small, grip, off, form, input, plain };
  }
  function put(at, to) {
    const pc = one(at);
    list = list.filter((other) => other !== pc);
    list.splice(to, 0, pc);
    save();
    draw();
    setText('pcSays', nameOf(pc) + ', ' + (to + 1) + ' of ' + list.length);
  }
  function remove(at) {
    const pc = one(at);
    if (at === MINE || !pc) return;
    if (open === at) show(MINE);
    if (frameOf === at) drop();
    list = list.filter((other) => other !== pc);
    lights.delete(at);
    save();
    check(at, true);
    draw();
    toast(nameOf(pc) + ' is off the list');
  }

  function draw() {
    const more = app && !inApp() && (list.length > 1 || phone.matches && Boolean(signed[MINE])), pc = one(open);  // with one pc, there's nothing in it before signing in
    document.documentElement.classList.toggle('pcs', more);
    $('pcTop').hidden = !more;
    if (!more) return shut();
    const now = lights.get(open) || 'wait';
    const due = signed[MINE] ? newer : null;
    $('pcDot').hidden = !due;  // no light for how a pc is: the open menu has those. this one is only about an update of the app itself
    setText('pcName', nameOf(pc));
    $('pcLine').setAttribute('aria-label', nameOf(pc) + ', ' + WORDS[now] + (due ? '. an update is waiting' : '') + '. choose another pc');
    setText('pcVersion', one(MINE).version ? 'app ' + one(MINE).version : '');
    $('pcNew').hidden = !due;
    $('pcNew').textContent = due ? due.said : '';
    $('pcNew').setAttribute('aria-label', due ? due.about : '');
    $('pcOut').hidden = !signed[open] || !$('pcAway').hidden;
    $('pcOut').title = 'sign out of ' + nameOf(pc);
    const box = $('pcList'), top = (line) => line.getBoundingClientRect().top, was = new Map([...rows].map(([at, { line }]) => [at, line.isConnected ? top(line) : null])), focus = document.activeElement;
    if (held) return;
    for (const [at, { line }] of rows) if (!one(at)) { line.remove(); rows.delete(at); }
    list.forEach((other, i) => {
      const { at } = other, name = nameOf(other), word = lights.get(at);
      if (!rows.has(at)) rows.set(at, row(at));
      const its = rows.get(at);
      if (!box.children[i]) box.append(its.line); else if (box.children[i] !== its.line) box.children[i].before(its.line);
      its.line.classList.toggle('showing', at === open);
      its.line.classList.toggle('renaming', renaming === at);
      its.form.hidden = renaming !== at;
      its.name.textContent = name;
      its.small.children[0].className = 'dot ' + (word || 'off');
      its.small.children[1].textContent = WORDS[word] || '';
      its.go.setAttribute('aria-label', 'open ' + name + (word ? ', ' + WORDS[word] : ''));
      if (at === open) its.go.setAttribute('aria-current', 'true'); else its.go.removeAttribute('aria-current');
      its.pencil.setAttribute('aria-label', 'rename ' + name);
      its.input.placeholder = given(other);
      its.input.setAttribute('aria-label', 'a name for ' + name);
      its.grip.setAttribute('aria-label', 'move ' + name + ', ' + (i + 1) + ' of ' + list.length + '. use the arrow keys');
      its.grip.hidden = list.length < 2;
      its.off.hidden = at === MINE;  // the app belongs to it
      its.off.setAttribute('aria-label', 'remove ' + name);
    });
    if ($('pcBox').hidden) return;
    for (const { line } of rows.values()) { line.style.transform = ''; line.style.transition = 'none'; for (const moving of line.getAnimations ? line.getAnimations() : []) if (moving.id === 'glide') moving.cancel(); }
    const glides = [...rows].map(([at, { line }]) => [line, was.get(at) == null ? 0 : was.get(at) - top(line)]);
    for (const [line, by] of glides) { line.style.transition = ''; if (Math.abs(by) > .5) moves(line, [{ transform: 'translateY(' + by + 'px)' }, { transform: 'none' }], 240, null, null, 'glide'); }
    if (focus && focus !== document.activeElement && focus.isConnected) focus.focus({ preventScroll: true });
  }

  function shut(back) {
    if ($('pcBox').hidden) return;
    if (held) held.drop();
    renaming = '';
    for (const { plain } of rows.values()) plain();
    $('pcBox').hidden = true;
    $('pcLine').setAttribute('aria-expanded', 'false');
    clearTimeout(looking);
    draw();
    if (back) $('pcLine').focus({ preventScroll: true });
  }
  $('pcLine').onclick = () => {
    if (!$('pcBox').hidden) return shut();
    closeMenu();
    closeRow();
    const from = $('pcLine').getBoundingClientRect(), box = $('pcBox');
    box.style.left = '12px';
    box.style.top = from.bottom + 4 + 'px';
    box.style.transformOrigin = from.left + 20 + 'px 0';
    box.hidden = false;
    $('pcLine').setAttribute('aria-expanded', 'true');
    draw();
    box.focus({ preventScroll: true });
    look();
  };
  const within = (at) => $('pcBox').contains(at) || $('pcTop').contains(at);
  document.addEventListener('pointerdown', (event) => { if (!within(event.target)) shut(); });
  window.addEventListener('blur', () => { if (document.activeElement === frame) shut(); });  // a press in the other pc's page
  $('pcBox').addEventListener('keydown', (event) => { if (event.key === 'Escape') { event.stopPropagation(); if (held) held.drop(); else shut(true); } });
  folded.push(() => shut());

  // The panel in an address, a pairing link or an invite, and the key that may be behind it. Like the Windows app's address.rs.
  function read(text) {
    text = text.trim();
    if (!text) throw new Error('paste its address first.');
    const wrong = 'that doesn\'t look like an address. it should be like https://homebase.example.ts.net';
    let url;
    try { url = new URL(text.includes('://') ? text : 'https://' + text); } catch (error) { throw new Error(wrong); }
    if (url.protocol === 'http:') throw new Error('that address isn\'t private, because it starts with http. panels use https.');
    if (url.protocol !== 'https:' || !url.hostname.includes('.') || url.username || url.password || !/^https:\/\/[a-z0-9.-]+(:\d+)?$/.test(url.origin)) throw new Error(wrong);
    return { at: url.origin, key: (url.hash.match(/^#((?:pair|join)=[\w-]{8,64})$/) || [])[1] || '' };
  }
  $('pcMore').hidden = !others;
  $('pcMoreGo').onclick = () => { shut(); $('pcAddress').value = ''; setText('pcWhy', ''); $('pcAdd').showModal(); $('pcAddress').focus(); };
  $('pcCancel').onclick = () => $('pcAdd').close();
  $('pcAdd').addEventListener('close', () => { $('pcAddress').value = ''; });  // a link can be a key, so it doesn't stay here
  $('pcForm').onsubmit = async (event) => {
    event.preventDefault();
    setText('pcWhy', '');
    try {
      const { at, key } = read($('pcAddress').value);
      if (at === MINE) throw new Error('that\'s the panel this app belongs to. it\'s on the list already.');
      const name = await spin($('pcConnect'), () => check(at), 'connecting…');
      if (!$('pcAdd').open) return;
      if (!name) throw new Error('no panel answers there. check the address, and that its panel is up to date' + (at.endsWith('.ts.net') ? '. a private address also needs tailscale on this phone.' : '. one behind a cloudflare login only opens in the browser.'));
      if (!one(at)) list.push({ at });
      one(at).called = name.slice(0, 60);
      $('pcAdd').close();
      show(at, key);
    } catch (error) { setText('pcWhy', error.message); $('pcAddress').focus(); }
  };
  $('pcAgain').onclick = () => spin($('pcAgain'), async () => { if (why !== 'off') return load(); clearTimeout(again); if (!(await retry())) toast('it still doesn\'t answer', 'bad'); });
  $('pcAlone').onclick = () => window.open(open + '/', '_blank', 'noopener');

  // The app is this panel's own page, also while another pc is showing.
  $('pcNew').onclick = () => { const { go } = newer; shut(); show(MINE); go(); };

  // Of the pc that's showing. Its own page does it.
  $('pcOut').onclick = () => {
    shut();
    if (open === MINE) $('logout').click(); else if (frame && frameOf === open) frame.contentWindow.postMessage({ classypanel: 'sign out' }, frameOf);
  };

  if (app) {
    phoneApp = { light: (what, now) => light(MINE, what && (what === 'on' ? 'on' : 'bad'), now), mine: () => { shut(); show(MINE); }, called: (name, version, news) => { called(MINE, name); if ((news && news.said) !== (newer && newer.said)) { newer = news; draw(); } if (one(MINE).version !== version) { one(MINE).version = version; save(); draw(); } } };
    called(MINE, $('ownerName').value);
    draw();
    phone.addEventListener('change', draw);
    window.addEventListener('classypanel-app', draw);
    const then = localStorage.getItem('pc');  // a link or a notification is about this panel, so that comes first
    if (then && one(then) && !inApp() && !pairing && !joining && !location.hash) show(then);
  }
}

// And the other side: this page is the one in the frame.
if (framedBy) {
  window.addEventListener('message', (event) => {
    if (event.source !== parent || event.origin !== framedBy || !event.data) return;
    if (event.data.classypanel === 'sign out') return $('logout').click();
    if (event.data.classypanel !== 'app') return;
    for (const side of ['bottom', 'left', 'right']) document.documentElement.style.setProperty('--in-' + side, Math.max(0, Math.min(200, Number(event.data[side]) || 0)) + 'px');
    const rests = event.data.resting === true;
    if (rests === resting) return;
    resting = rests;
    if (!resting && $('login').hidden) refresh();
  });
  tellApp('hello', { name: $('ownerName').value });
}
