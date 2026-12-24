'use strict';
const make = (tag, more, ...inside) => { const one = Object.assign(document.createElement(tag), more); one.append(...inside); return one; };

async function draw() {
  const now = await ask('bar');
  $('list').replaceChildren(...now.panels.map((panel) => {
    const off = make('button', { className: 'off', title: 'remove this panel from the app' });
    off.setAttribute('aria-label', 'remove ' + panel.name);
    off.innerHTML = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 7l10 10M17 7L7 17"/></svg>';
    // once to ask, once more to do it. nothing happens to the panel itself, only to this list
    off.onclick = () => {
      if (off.classList.contains('sure')) return ask('remove', { url: panel.url });
      off.classList.add('sure');
      off.textContent = 'remove';
    };
    off.onblur = () => { if (off.classList.contains('sure')) draw(); };
    const name = make('button', {}, make('b', {}, panel.name), make('small', {}, panel.url === 'http://demo.localhost' ? 'made up, to look around in' : new URL(panel.url).host));
    name.onclick = () => ask('choose', { url: panel.url });
    if (panel.url === now.open) name.setAttribute('aria-current', 'true');
    return make('div', { className: panel.url === now.open ? 'one on' : 'one' }, name, off);
  }));
  $('update').hidden = !now.newer;
  $('update').textContent = 'get the new version, ' + now.newer;
  $('version').textContent = 'app ' + now.version;
  // also while it's hidden: the program shows it once it knows the size
  size();
}
const size = () => ask('menu_size', { height: $('menu').offsetHeight });
new ResizeObserver(size).observe($('menu'));

$('update').onclick = () => ask('update');
$('add').onclick = () => ask('add');
addEventListener('blur', () => ask('menu', { open: false }));
addEventListener('contextmenu', (event) => event.preventDefault());
addEventListener('keydown', (event) => {
  if (event.key === 'Escape') ask('menu', { open: false });
  const step = { ArrowDown: 1, ArrowUp: -1 }[event.key];
  if (!step) return;
  event.preventDefault();
  const all = [...document.querySelectorAll('.one>button:first-child,.menu>button:not([hidden])')], at = all.indexOf(document.activeElement);
  all[(at + step + all.length) % all.length].focus();
});
