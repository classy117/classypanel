// What the public pages can do: copy a line, and show the guide one step at a time.
for (const button of document.querySelectorAll('.copy')) {
  const says = button.textContent, from = button.parentElement.querySelector('pre');
  button.onclick = async () => {
    try { await navigator.clipboard.writeText(from.textContent); button.textContent = 'copied'; }
    catch { getSelection().selectAllChildren(from); button.textContent = 'selected'; }
    setTimeout(() => { button.textContent = says; }, 1600);
  };
}

const steps = [...document.querySelectorAll('.steps .step')];
if (steps.length) {
  const links = [...document.querySelectorAll('.list a')], bar = document.querySelector('.bar'), whole = document.getElementById('whole');
  const numbered = steps.filter((step) => step.id !== 'help').length - 1;  // "done" is a page, not a step
  bar.querySelector('div').innerHTML = '<i></i>'.repeat(numbered);
  const show = (first) => {
    const target = document.getElementById(location.hash.slice(1));
    const step = target?.closest('.steps .step') || steps[0], at = steps.indexOf(step), help = step.id === 'help';
    for (const one of steps) one.classList.toggle('now', one === step);
    links.forEach((link, i) => {
      link.classList.toggle('past', !help && i < at);
      if (i === at) link.setAttribute('aria-current', 'step'); else link.removeAttribute('aria-current');
    });
    bar.hidden = help;
    bar.querySelector('p').textContent = at < numbered ? `step ${at + 1} of ${numbered}` : 'all done';
    [...bar.querySelectorAll('i')].forEach((mark, i) => { mark.className = i < at ? 'past' : i === at ? 'now' : ''; });
    if (target?.matches('details')) target.open = true;
    if (first) return;
    step.querySelector('h2').focus({ preventScroll: true });
    if (document.body.classList.contains('on')) scrollTo({ top: Math.max(0, document.querySelector('.guide').getBoundingClientRect().top + scrollY - 20), behavior: 'instant' });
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
