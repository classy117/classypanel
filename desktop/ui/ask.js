'use strict';
// The app's own pages ask the program with this. What each page may ask is in capabilities/.
const ask = (what, more) => window.__TAURI_INTERNALS__.invoke(what, more);
const $ = (id) => document.getElementById(id);
