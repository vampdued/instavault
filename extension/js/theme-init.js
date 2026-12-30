/**
 * Synchronous FOUC guard for popup color-scheme preference.
 * Externalized to comply with Manifest V3 CSP (script-src 'self').
 */
(function () {
  'use strict';
  try {
    var cs = localStorage.getItem('color-scheme');
    if (cs !== 'light' && cs !== 'dark') {
      var legacy = localStorage.getItem('instavault_theme');
      cs = legacy === 'light' || legacy === 'dark' ? legacy : null;
    }
    var meta = document.querySelector('meta[name="color-scheme"]');
    if (meta) {
      meta.content = cs || 'light dark';
    }
  } catch (e) {
    // Ignore storage access errors; fall back to system preference.
  }
})();
