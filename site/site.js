// What the public pages can do: copy a line, show the guide one step at a time, and answer a press like the panel does (ticked, light and
// swiping in app/static/app.js).
function tick(box) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg'), path = document.createElementNS(svg.namespaceURI, 'path');
  for (const old of box.querySelectorAll('.ticks')) old.remove();
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.setAttribute('class', 'ticks');
  path.setAttribute('d', box.matches('.btn') ? 'M6 12.5l4 4 8-9' : 'M7.5 12.3l3 3 6-6.7');
  path.setAttribute('pathLength', '1');
  svg.append(path);
  box.append(svg);
  return svg;
}
function ticked(button) {
  const svg = tick(button);
  button.classList.add('ticked');
  setTimeout(() => { svg.remove(); if (!button.querySelector('.ticks')) button.classList.remove('ticked'); }, 1200);
}

document.addEventListener('pointerdown', (event) => {
  const glass = event.target.closest('.btn,.doors a,.list a,summary');
  if (!glass) return;
  const box = glass.getBoundingClientRect();
  glass.style.setProperty('--x', event.clientX - box.left + 'px');
  glass.style.setProperty('--y', event.clientY - box.top + 'px');
}, { passive: true });
// a finger that scrolls lights nothing up. without the first one, an iPhone doesn't show that a button is pressed
document.addEventListener('touchstart', () => document.documentElement.classList.remove('swiping'), { passive: true });
document.addEventListener('touchmove', () => document.documentElement.classList.add('swiping'), { passive: true });

const told = document.createElement('p');  // for screen readers: a tick says nothing there
told.setAttribute('role', 'status');
told.style.cssText = 'position:absolute;width:1px;height:1px;overflow:hidden;clip-path:inset(50%)';
document.body.append(told);

for (const button of document.querySelectorAll('.copy')) {
  const says = button.textContent, from = button.parentElement.querySelector('pre');
  button.onclick = async () => {
    try { await navigator.clipboard.writeText(from.textContent); ticked(button); told.textContent = 'copied'; }
    catch { getSelection().selectAllChildren(from); button.textContent = 'selected'; setTimeout(() => { button.textContent = says; }, 1600); }
  };
}

// a download starts out of sight, so the page says where it went and what comes next
for (const link of document.querySelectorAll('.get')) {
  link.addEventListener('click', () => {
    ticked(link);
    const says = link.closest('.do').parentElement.querySelector('.says');
    says.hidden = false;
  });
}

const steps = [...document.querySelectorAll('.steps .step')];
if (steps.length) {
  const links = [...document.querySelectorAll('.list a')], bar = document.querySelector('.bar'), whole = document.getElementById('whole');
  const numbered = steps.filter((step) => step.id !== 'help').length - 1;  // "done" is a page, not a step
  bar.querySelector('div').innerHTML = '<i></i>'.repeat(numbered);
  let before = -1;
  const show = (first) => {
    const target = document.getElementById(location.hash.slice(1));
    const step = target?.closest('.steps .step') || steps[0], at = steps.indexOf(step), help = step.id === 'help';
    document.body.classList.toggle('moved', !first);
    for (const one of steps) one.classList.toggle('now', one === step);
    links.forEach((link, i) => {
      const past = !help && i < Math.min(at, numbered), circle = link.querySelector('i');
      if (past && !link.classList.contains('past')) tick(circle).classList.toggle('still', first);  // only a step you just finished draws its tick
      if (!past) circle?.querySelector('.ticks')?.remove();
      link.classList.toggle('past', past);
      if (i === at) link.setAttribute('aria-current', 'step'); else link.removeAttribute('aria-current');
    });
    bar.hidden = help;
    const words = bar.querySelector('p');
    words.textContent = at < numbered ? `step ${at + 1} of ${numbered}` : 'all done';
    if (!first && at === before + 1 && at < numbered) {  // on a phone the list isn't there, so the step you finished gets its tick here
      const went = document.createElement('span'), circle = document.createElement('span');
      went.className = 'went';
      went.append(`step ${at} done`, circle);
      words.append(went);
      tick(circle);
    }
    [...bar.querySelectorAll('i')].forEach((mark, i) => { mark.className = i < at ? 'past' : i === at ? 'now' : ''; });
    before = at;
    if (target?.matches('details')) target.open = true;
    if (first) return;
    step.querySelector('h2').focus({ preventScroll: true });
    if (document.body.classList.contains('on')) scrollTo({ top: Math.max(0, document.querySelector('.guide').getBoundingClientRect().top + scrollY - (bar.offsetHeight ? bar.offsetHeight + 40 : 20)), behavior: 'instant' });
  };
  document.body.classList.add('on');
  whole.hidden = false;
  whole.onclick = () => {
    const on = document.body.classList.toggle('on');
    whole.textContent = on ? 'show all steps on one page' : 'show one step at a time';
    scrollTo({ top: 0, behavior: 'instant' });
  };
  addEventListener('hashchange', () => show(false));
  show(true);
  if (location.hash) scrollTo({ top: 0, behavior: 'instant' });
}
