'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const {
  extractShortcodeFromHref,
  detectDarkTheme,
  ensureLauncherMounted,
} = require('../js/dom-helpers.js');

test('extractShortcodeFromHref extracts shortcodes from /p/, /reel/, and username-prefixed URLs', () => {
  assert.equal(extractShortcodeFromHref('https://www.instagram.com/p/C9abcDEF123/'), 'C9abcDEF123');
  assert.equal(extractShortcodeFromHref('/reel/DhN-daVB9AG/'), 'DhN-daVB9AG');
  assert.equal(extractShortcodeFromHref('/instagram/reel/DhN-daVB9AG/'), 'DhN-daVB9AG');
  assert.equal(extractShortcodeFromHref('/nasa/p/CxYz987654?img_index=2#top'), 'CxYz987654');
  assert.equal(extractShortcodeFromHref('https://www.instagram.com/reel/AbC123'), 'AbC123');
  assert.equal(extractShortcodeFromHref('/explore/'), null);
  assert.equal(extractShortcodeFromHref(''), null);
  assert.equal(extractShortcodeFromHref(null), null);
});

test('detectDarkTheme recognizes Instagram __fb-dark-mode and legacy signals', () => {
  assert.equal(detectDarkTheme({ htmlClasses: ['_9dls', '__fb-dark-mode'] }), true);
  assert.equal(detectDarkTheme({ bodyClasses: ['__fb-dark-mode'] }), true);
  assert.equal(detectDarkTheme({ htmlClasses: ['dark'] }), true);
  assert.equal(detectDarkTheme({ dataTheme: 'dark' }), true);
  assert.equal(detectDarkTheme({ bodyClasses: ['_a83e'] }), true);
  assert.equal(detectDarkTheme({ storedTheme: 'dark' }), true);
  assert.equal(detectDarkTheme({ bgColor: 'rgb(12, 16, 20)' }), true);
  assert.equal(detectDarkTheme({ bgColor: 'rgba(12, 16, 20, 0.9)' }), true);
  assert.equal(detectDarkTheme({ bgColor: 'rgba(0, 0, 0, 0)' }), false);
  assert.equal(detectDarkTheme({ bgColor: 'rgba(0, 0, 0, 0)', prefersDark: true }), true);
  assert.equal(detectDarkTheme({ bgColor: 'rgb(255, 255, 255)', prefersDark: true }), false);
  assert.equal(detectDarkTheme({ bgColor: 'rgb(12, 16, 20)', prefersDark: false }), true);
  assert.equal(detectDarkTheme({ bgColor: 'transparent' }), false);
  assert.equal(detectDarkTheme({ prefersDark: true }), true);

  assert.equal(
    detectDarkTheme({
      htmlClasses: ['_9dls', '_ar44'],
      bodyClasses: ['_ar45'],
      dataTheme: null,
      storedTheme: null,
      bgColor: 'rgb(255, 255, 255)',
      prefersDark: false,
    }),
    false,
  );
});

test('ensureLauncherMounted mounts idempotently on body and re-mounts after removal', () => {
  const children = [];
  const doc = {
    body: {
      appendChild(el) {
        el.isConnected = true;
        children.push(el);
      },
    },
    documentElement: null,
    querySelector(sel) {
      return children.find((c) => c.selector === sel && c.isConnected) || null;
    },
  };

  let created = 0;
  const createDock = () => {
    created++;
    return { selector: '.iv-launcher-dock', id: created, isConnected: false };
  };

  const first = ensureLauncherMounted(doc, createDock);
  const second = ensureLauncherMounted(doc, createDock);
  assert.equal(created, 1);
  assert.equal(first, second);

  // Simulate React/DOM removing the launcher
  first.isConnected = false;
  const remounted = ensureLauncherMounted(doc, createDock);
  assert.equal(created, 2);
  assert.notEqual(remounted, first);
  assert.equal(remounted.isConnected, true);
});
