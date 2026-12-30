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

test('style.css matches Stitch status chip text token and popup.js validates HTTP(S) URLs', () => {
  const styleCss = read('css/style.css');
  assert.match(styleCss, /\.iv-daemon-chip\.iv-is-offline\s*\{[^}]*color:\s*var\(--iv-fg\)/s);
  const popupJs = read('js/popup.js');
  assert.match(popupJs, /parsed\.protocol !== 'http:' && parsed\.protocol !== 'https:'/);
  assert.match(popupJs, /u\.protocol === 'https:' \? ':443' : ':80'/);
  assert.match(popupJs, /isElementVisible\(lastEditorOpener\)/);
  assert.match(read('popup.html'), /id="daemonStatus"[^>]*role="status"/);
});

test('Phase 2 launcher is bottom-left, drawer uses min-height 382px + CSS Grid stack, and Date helper text matches spec', () => {
  const styleCss = read('css/style.css');
  const appJs = read('js/app.js');
  const psJs = read('js/iv-power-select.js');
  const popupCss = read('css/popup.css');

  assert.match(popupCss, /\.vault-popup\s*\{[^}]*width:\s*100%/s, 'vault-popup must use width: 100% for Windows scrollbars');
  assert.match(styleCss, /\.iv-launcher-dock\s*\{[^}]*left:\s*16px;[^}]*bottom:\s*16px;/s, 'launcher must anchor bottom-left');
  assert.match(styleCss, /\.mdfi-new-menu-div-base\.iv-edge-drawer\s*\{[^}]*width:\s*320px;[^}]*min-height:\s*min\(382px,\s*calc\(100dvh - 88px\)\);/s, 'drawer must be 320px wide with min-height: min(382px, calc(100dvh - 88px))');
  assert.match(styleCss, /\.iv-edge-drawer \.iv-tab-panel\s*\{[^}]*grid-area:\s*1\s*\/\s*1;/s, 'tab panels must stack via CSS Grid');
  assert.match(styleCss, /\.iv-field-error\s*\{[^}]*color:\s*var\(--iv-destructive-text\)/s, 'field error must use WCAG AA destructive text token');
  assert.match(styleCss, /\.iv-seg-tab\s*\{[^}]*border-radius:\s*var\(--iv-r-sm\)/s, 'segmented tabs must use 4px radius token');
  assert.match(styleCss, /\.iv-daemon-chip\s*\{[^}]*border-radius:\s*var\(--iv-r-sm\)/s, 'status chip must use 4px radius token');
  assert.match(appJs, /Matches post publish date \(local time\)\./, 'Date helper text must match spec');
  assert.match(appJs, /iv-launcher-tucked/, 'app.js must toggle tucked launcher on modal routes');
  assert.match(psJs, /let currentN = 12;/, 'power-select default batch size should be 12');
  assert.match(psJs, /Click checkboxes on the grid or pick a batch size\./, 'power-select helper text must match spec');
  assert.match(appJs, /_syncRouteContext/, 'drawer must re-sync route capabilities on reuse and sameContext nav');
  assert.match(styleCss, /\.iv-edge-drawer \.iv-btn-group > :is\(button, input\):focus-visible\s*\{[^}]*outline:\s*2px solid var\(--iv-ring\)/s, 'stepper focus ring must not be clipped and must beat global :focus-visible');
  assert.match(styleCss, /\.iv-launcher-dock\.iv-launcher-tucked:not\(\.iv-drawer-open\)\s*\{\s*min-width:\s*44px;/s, 'coarse-pointer tucked launcher must stay 44px');
  assert.match(styleCss, /\.iv-toggle-row \.iv-switch-label\s*\{[^}]*min-height:\s*40px;/s, 'coarse-pointer toggle label hit area must be >= 40px');
  assert.match(styleCss, /\.iv-toggle-row \.iv-switch::before\s*\{[^}]*inset:\s*-11px -4px;/s, 'coarse-pointer switch must extend hit target to 42x40px (border-box padding offset)');
  assert.match(styleCss, /@media \(min-width: 768px\) and \(pointer: fine\)/, 'desktop launcher expansion must be scoped to fine-pointer >= 768px');
  assert.match(appJs, /applyBulkCheckboxState\(boxes, checked, clearAll\)/, 'buildPowerSelectBar must forward clearAll');
  assert.doesNotMatch(styleCss, /\.iv-seg-tab\[aria-selected="true"\]::after/, 'active segmented tab must match Stitch flat bordered pill (no blue underline)');
});

test('Phase 3 checkboxes, /p/ carousel split-button, /reel/ top-right fallback, and Stories docks match Stitch', () => {
  const styleCss = read('css/style.css');
  const appJs = read('js/app.js');
  const popupCss = read('css/popup.css');

  // Popup progress bar track matches Stitch 10/18 (no inset outline shadow)
  assert.doesNotMatch(popupCss, /progress\.storage-track\s*\{[^}]*box-shadow:/s, 'popup storage track should match Stitch flat borderless well');

  // Dual-rim checkboxes match Stitch 04 tokens and spec sizing
  assert.match(styleCss, /--iv-media-check-bg:\s*rgba\(12,\s*16,\s*20,\s*0\.7\);/);
  assert.match(styleCss, /--iv-media-check-rim:\s*rgba\(12,\s*16,\s*20,\s*0\.9\);/);
  assert.match(styleCss, /\.mdfi-checkbox-container\s*\{[^}]*width:\s*34px;[^}]*height:\s*34px;/s);
  assert.match(styleCss, /\.mdfi-checkbox-container \.mdfi-checkbox-checkmark\s*\{[^}]*width:\s*22px;[^}]*height:\s*22px;/s);

  // /p/ carousel split-button and /reel/ top-right fallback inside media frame
  assert.match(appJs, /This slide \(/, '/p/ split menu must offer This slide option');
  assert.match(appJs, /All slides/, '/p/ split menu must offer All slides option');
  assert.match(appJs, /best\.right - barW - 12/, '/reel/ fallback pill must anchor top-right inside media frame');
  assert.match(appJs, /showCarousel = info\.isCarousel && getCurrentRoute\(\)\.type !== "reel"/, 'only /p/ carousels show split caret');
  assert.match(styleCss, /\.iv-post-bar\.iv-post-bar-fallback \.iv-post-save-btn\s*\{[^}]*background:\s*var\(--iv-card\);/s);

  // /stories/ & /highlights/ card-anchored dock, 768-1279px split popover, mobile 3-col 40px dock
  assert.match(appJs, /static positionStoryBar\(bar\)/, 'story dock must dynamically track active 9:16 card');
  assert.match(appJs, /iv-launcher-above-story/, 'tucked mobile launcher must lift above story dock');
  assert.match(styleCss, /@media \(min-width: 768px\) and \(max-width: 1279px\)\s*\{[^}]*\.iv-story-bar/s);
  assert.match(styleCss, /\.iv-story-bar \.iv-split-menu\s*\{[^}]*min-width:\s*224px;/s);
  assert.match(styleCss, /\.iv-story-bar \.mdfi-stories-btn-base\s*\{[^}]*min-height:\s*40px;/s);
  assert.match(styleCss, /grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\);/);

  // Ultra-critic Round 1 fixes (no clipped focus rings, Home Feed rim, DOM slide index fallback, Stitch Light menu bg)
  assert.doesNotMatch(styleCss, /\.iv-story-primary-group\s*\{[^}]*overflow:\s*hidden/s, 'story split group must not clip :focus-visible outline');
  assert.doesNotMatch(styleCss, /\.iv-post-split-group\s*\{[^}]*overflow:\s*hidden/s, 'post split group must not clip :focus-visible outline');
  assert.match(styleCss, /\.mdfi-checkbox-container input:checked ~ \.mdfi-checkbox-checkmark\s*\{[^}]*background:\s*var\(--iv-accent-brand\);/s, 'checked checkbox fill must use --iv-accent-brand');
  assert.match(styleCss, /\.iv-split-menu\s*\{[^}]*background:\s*var\(--iv-menu-bg\);/s, 'split menu must use --iv-menu-bg (#1E2228 dark / #FFFFFF light matching Stitch 05/07/14/15)');
  assert.match(styleCss, /--iv-menu-bg:\s*#FFFFFF;/);
  assert.match(styleCss, /--iv-menu-bg:\s*#1E2228;/);
  assert.match(appJs, /static findSlideCounterBadge\(scope\)/, 'badge detection must exclude comments/lists/paragraphs');
  assert.match(styleCss, /\.iv-post-bar\.iv-post-bar-fallback \.iv-post-caret-btn\s*\{[^}]*min-height:\s*40px;/s, 'mobile fallback caret must match 40px save button');
  assert.doesNotMatch(appJs, /host\.closest && host\.closest\("article"\)/, 'syncTileCheckedState must allow media frame inside <article>');
  assert.match(appJs, /getCurrentSlideIndex\(scope = null\)/, 'getCurrentSlideIndex must accept scope for DOM fallback');
  assert.match(appJs, /postMediaInFlight/, 'post media cache must deduplicate in-flight requests');
});
