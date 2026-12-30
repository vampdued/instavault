const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const EXT_DIR = path.resolve(__dirname, '..');

function read(relPath) {
  return fs.readFileSync(path.join(EXT_DIR, relPath), 'utf8');
}

test('manifest exposes self-hosted /fonts/* and all bundled woff2 files exist', () => {
  const manifest = JSON.parse(read('manifest.json'));
  const war = manifest.web_accessible_resources || [];
  const hasFonts = war.some(
    (entry) =>
      Array.isArray(entry.resources) &&
      entry.resources.includes('/fonts/*') &&
      Array.isArray(entry.matches) &&
      entry.matches.includes('https://*.instagram.com/*'),
  );
  assert.equal(hasFonts, true, 'manifest web_accessible_resources must include /fonts/* for instagram.com');

  const expectedFonts = [
    'geist-latin.woff2',
    'geist-latin-ext.woff2',
    'geist-mono-latin.woff2',
    'geist-mono-latin-ext.woff2',
  ];
  for (const file of expectedFonts) {
    const full = path.join(EXT_DIR, 'fonts', file);
    assert.equal(fs.existsSync(full), true, `missing font file ${file}`);
    assert.ok(fs.statSync(full).size > 1000, `font file ${file} unexpectedly empty`);
  }
  for (const license of ['OFL-Geist.txt', 'OFL-Geist-Mono.txt']) {
    const full = path.join(EXT_DIR, 'fonts', license);
    assert.equal(fs.existsSync(full), true, `missing font license ${license}`);
  }
});

test('popup and stylesheets have zero external font/icon CDN requests and zero inline scripts', () => {
  const popupHtml = read('popup.html');
  const popupCss = read('css/popup.css');
  const styleCss = read('css/style.css');

  for (const [name, text] of [
    ['popup.html', popupHtml],
    ['css/popup.css', popupCss],
    ['css/style.css', styleCss],
  ]) {
    assert.doesNotMatch(text, /fonts\.googleapis\.com/i, `${name} must not reference Google Fonts`);
    assert.doesNotMatch(text, /fonts\.gstatic\.com/i, `${name} must not reference gstatic fonts`);
    assert.doesNotMatch(text, /unpkg\.com/i, `${name} must not reference unpkg CDN`);
    assert.doesNotMatch(text, /cdn\.tailwindcss\.com/i, `${name} must not reference Tailwind CDN`);
  }

  // Every <script> in popup.html must load an external src (MV3 CSP)
  const scripts = [...popupHtml.matchAll(/<script\b([^>]*)>/gi)];
  assert.ok(scripts.length >= 2, 'popup.html should load external scripts');
  for (const match of scripts) {
    assert.match(match[1], /\bsrc=["'][^"']+["']/, `popup.html script must have src: ${match[0]}`);
  }

  // Self-hosted @font-face paths
  assert.match(popupCss, /url\(['"]\.\.\/fonts\/geist-latin\.woff2['"]\)/);
  assert.match(popupCss, /url\(['"]\.\.\/fonts\/geist-mono-latin\.woff2['"]\)/);
  assert.match(styleCss, /url\(['"]chrome-extension:\/\/__MSG_@@extension_id__\/fonts\/geist-latin\.woff2['"]\)/);
  assert.match(styleCss, /url\(['"]chrome-extension:\/\/__MSG_@@extension_id__\/fonts\/geist-mono-latin\.woff2['"]\)/);
});

test('messages.json and popup UI copy unify on Save with zero Download leaks', () => {
  const messages = JSON.parse(read('_locales/en/messages.json'));
  for (const [key, entry] of Object.entries(messages)) {
    assert.doesNotMatch(
      String(entry.message || ''),
      /\bdownload(s|ed|ing)?\b/i,
      `messages.json key "${key}" must not use "Download": ${entry.message}`,
    );
  }
  assert.match(messages.downloadReqErr.message, /:19201/, 'downloadReqErr must name :19201');
  assert.match(messages.dwErr.message, /:19201/, 'dwErr must name :19201');

  const popupHtml = read('popup.html');
  assert.doesNotMatch(popupHtml, /\bdownload(s|ed|ing)?\b/i, 'popup.html copy must not leak Download');
});

test('popup.css enforces Option A 4px radii, auto-height, and shape-coded status pills', () => {
  const popupCss = read('css/popup.css');
  assert.doesNotMatch(popupCss, /body\s*\{[^}]*min-height:\s*440px/s, 'popup body must auto-height (no min-height: 440px)');
  assert.doesNotMatch(popupCss, /\.vault-popup\s*\{[^}]*min-height:\s*440px/s, 'vault-popup must auto-height');
  assert.match(popupCss, /--radius-sm:\s*4px;/);
  assert.match(popupCss, /font-size:\s*28px;/);
  assert.match(popupCss, /\.status-online \.status-shape\s*\{[^}]*border-radius:\s*var\(--radius-full\)/s);
  assert.match(popupCss, /\.status-checking \.status-shape\s*\{[^}]*background-color:\s*transparent/s);
  assert.match(popupCss, /\.status-offline \.status-shape\s*\{[^}]*border-radius:\s*2px/s);
  assert.match(popupCss, /\.vault-popup\.is-editing-server\s+#offlineView/s);
});

test('style.css uses WCAG AA destructive text token on offline chip and popup.js validates HTTP(S) URLs', () => {
  const styleCss = read('css/style.css');
  assert.match(styleCss, /\.iv-daemon-chip\.iv-is-offline\s*\{[^}]*color:\s*var\(--iv-destructive-text\)/s);
  const popupJs = read('js/popup.js');
  assert.match(popupJs, /parsed\.protocol !== 'http:' && parsed\.protocol !== 'https:'/);
  assert.match(popupJs, /u\.protocol === 'https:' \? ':443' : ':80'/);
  assert.match(popupJs, /isElementVisible\(lastEditorOpener\)/);
  assert.match(read('popup.html'), /id="daemonStatus"[^>]*role="status"/);
});
