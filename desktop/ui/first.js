'use strict';
let away = null;

function page(name) {
  for (const one of ['add', 'away', 'opening']) $(one).hidden = one !== name;
}

async function draw() {
  const now = await ask('first');
  away = now.away;
  $('back').hidden = !now.back;
  $('demo').hidden = now.demo;
  $('title').textContent = now.more ? 'add another pc' : 'where\'s your panel?';
  if (now.opening) {
    $('openingName').textContent = 'opening ' + now.opening;
    return page('opening');
  }
  if (away) {
    $('awayName').textContent = away.name + ' is away';
    $('awayWhy').textContent = away.why;
    page('away');
    return $('again').focus();
  }
  page('add');
  $('why').textContent = '';  // not the address: someone may be typing one already
  $('address').focus();
}

$('form').onsubmit = async (event) => {
  event.preventDefault();
  $('why').textContent = '';
  $('go').disabled = true;
  $('go').textContent = 'connecting';
  try {
    await ask('connect', { text: $('address').value });
    $('address').value = '';  // a pairing link is a key, so it doesn't stay here
  } catch (error) {
    $('why').textContent = error;
    $('address').focus();
  }
  $('go').disabled = false;
  $('go').textContent = 'connect';
};
$('back').onclick = () => { $('address').value = ''; ask('back'); };
$('demo').onclick = () => ask('demo').catch((error) => { $('why').textContent = error; });
$('help').onclick = () => ask('help');
$('again').onclick = () => ask('choose', { url: away.url });
$('other').onclick = () => { away = null; page('add'); $('back').hidden = true; $('address').focus(); };
draw();
