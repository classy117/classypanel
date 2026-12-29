'use strict';
// Another panel's phone app loads this small page, out of sight, to see if this panel answers (see pcs.js). It says so to that app
// only, with the name of this pc, which the sign-in page shows to anyone too. And it signs the app out when this pc is taken off its list.
{
  const app = new URLSearchParams(location.search).get('app'), say = (what) => parent.postMessage({ classypanel: what, name: document.title }, app);
  if (parent !== window && /^https:\/\/[a-z0-9.-]+(:\d+)?$/.test(app || '')) {
    const headers = { 'X-Classypanel': '1', 'X-Classypanel-App': app, 'Content-Type': 'application/json' };
    addEventListener('message', (event) => {
      if (event.source !== parent || event.origin !== app || !event.data || event.data.classypanel !== 'sign out') return;
      fetch('/api/logout', { method: 'POST', headers, body: '{}' }).catch(() => {}).then(() => say('signed out'));
    });
    say('here');
  }
}
