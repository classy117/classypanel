'use strict';
const ONE = 'M2 .5h6A1.5 1.5 0 0 1 9.5 2v6A1.5 1.5 0 0 1 8 9.5H2A1.5 1.5 0 0 1 .5 8V2A1.5 1.5 0 0 1 2 .5z';
const TWO = 'M1.7 2.5h4.6A1.2 1.2 0 0 1 7.5 3.7v4.6a1.2 1.2 0 0 1-1.2 1.2H1.7A1.2 1.2 0 0 1 .5 8.3V3.7a1.2 1.2 0 0 1 1.2-1.2zM2.7.5h4.8a2 2 0 0 1 2 2v4.8';

let sure = false;  // the first press on a download only asks

async function draw() {
  const now = await ask('bar');
  $('said').textContent = now.name;
  $('name').hidden = !now.panels.length;
  $('name').setAttribute('aria-expanded', now.menu);
  $('name').classList.toggle('news', !!now.newer);
  $('name').title = now.newer ? 'your panels, and a new version of this app' : 'your panels';
  $('loading').hidden = !now.loading;
  if (!now.loading) sure = false;
  $('loading').textContent = sure ? 'stop the download?' : now.loading;
  $('loading').title = 'stop this download';
  $('bigShape').setAttribute('d', now.big ? TWO : ONE);
  $('big').setAttribute('aria-label', now.big ? 'restore' : 'maximize');
  $('bar').classList.toggle('behind', !now.focused);
}

for (const button of ['small', 'big', 'close']) $(button).onclick = () => ask('window', { button });
$('name').onclick = () => ask('menu', { open: $('name').getAttribute('aria-expanded') !== 'true' });
$('loading').onclick = async () => {
  if (sure) await ask('stop_downloads');
  sure = !sure;
  draw();
};
$('loading').onblur = $('loading').onmouseleave = () => { sure = false; draw(); };
addEventListener('contextmenu', (event) => event.preventDefault());
draw();
