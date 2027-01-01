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
  assert.match(styleCss, /\.iv-toggle-row \.iv-switch::before,\s*\.iv-settings-thumb-card \.iv-switch::before\s*\{[^}]*inset:\s*-11px -4px;/s, 'coarse-pointer switches must extend hit target to 42x40px (border-box padding offset)');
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

test('Phase 4 centered 420x452px Settings modal, 5-state dialogs, and real batch summary counts match Stitch', () => {
  const styleCss = read('css/style.css');
  const appJs = read('js/app.js');
  const dcJs = read('js/daemon-client.js');

  // CSS brace balance guard
  let depth = 0;
  for (const ch of styleCss) {
    if (ch === '{') depth++;
    else if (ch === '}') depth--;
    assert.ok(depth >= 0, 'style.css has unmatched closing brace');
  }
  assert.equal(depth, 0, 'style.css has unmatched opening brace');

  // Centered 420x452px Option A Settings modal + mobile >=488px with 40px controls
  assert.match(styleCss, /dialog\.mdfi-settings-menu-base,\s*\.mdfi-settings-menu-base\s*\{[^}]*inset:\s*0;[^}]*margin:\s*auto;[^}]*width:\s*420px;[^}]*height:\s*452px;/s);
  assert.match(styleCss, /min-height:\s*min\(488px,\s*calc\(100dvh - 24px\)\);/);
  assert.match(styleCss, /\.iv-token-strip\s*\{[^}]*height:\s*42px;[^}]*overflow-x:\s*auto;/s);
  assert.match(styleCss, /\.iv-field-grid\s*\{[^}]*grid-template-columns:\s*repeat\(3,\s*minmax\(0,\s*1fr\)\);/s);
  assert.match(styleCss, /\.iv-preview-well\s*\{[^}]*height:\s*46px;[^}]*overflow-y:\s*auto;/s);
  assert.match(styleCss, /\.iv-settings-msg-slot\s*\{[^}]*height:\s*36px;/s);

  // All 6 Stitch naming chips & real sanitizer preserving Saved collection subfolder
  assert.match(appJs, /settingsFields:\s*\["username",\s*"date",\s*"shortcode",\s*"index",\s*"caption",\s*"media_type"\]/);
  assert.match(appJs, /Template cannot be empty\. Add a field or reset\./);
  assert.match(appJs, /Folder layout is set in Dashboard Settings\. Duplicates skip automatically\./);
  assert.match(appJs, /this\.Li\(t\.collectionName\)\}\/\$\{n\}/);

  // 5-state board: Checking skeleton, Offline disabled switch, Progress Run in background, Complete summary
  assert.match(styleCss, /\.iv-edge-drawer\.iv-is-checking \.iv-drawer-skeleton\s*\{[^}]*display:\s*flex;/s);
  assert.match(styleCss, /\.iv-edge-drawer\.iv-is-offline \.iv-drawer-thumb-pin \.iv-toggle-row\s*\{[^}]*opacity:\s*0\.5;/s);
  assert.match(appJs, /Connecting…/);
  assert.match(appJs, /Invalid range/);
  assert.match(appJs, /Invalid date/);
  assert.match(appJs, /Run in background/);
  assert.match(appJs, /static minimize\(\)/);
  assert.match(appJs, /static restore\(\)/);
  assert.match(appJs, /Open in Dashboard/);
  assert.match(appJs, /Storage Settings/);
  assert.doesNotMatch(appJs, /Show in Folder/);
  assert.match(appJs, /duplicates?.*skipped/);
  assert.match(dcJs, /res\.data\.status === 'skipped'/);
  assert.match(dcJs, /\bsaved,\s*skipped,\s*failed,/);

  // Option A 4px radii on dialogs (no leftover --iv-r-xl in style.css)
  assert.doesNotMatch(styleCss, /var\(--iv-r-xl\)/, 'Phase 4 must replace legacy --iv-r-xl dialog radii with Option A 4px');

  // Dead Settings legacy code removed
  assert.doesNotMatch(appJs, /\bconst k = \{/, 'dead legacy token editor k must be removed');
  assert.doesNotMatch(appJs, /\bsanitizePattern\(/, 'broken sanitizePattern that stripped <> delimiters must be removed');
  assert.match(appJs, /sanitizeStatic\(val\)/, 'serializeParts must sanitize only static parts');

  // Partial-failure callers must not wipe Complete dialog summary when saved > 0 or skipped > 0
  const unguarded = [...appJs.matchAll(/notAllDwErr/g)].length;
  const guarded = [...appJs.matchAll(/!\((?:t|res)\.saved > 0 \|\| (?:t|res)\.skipped > 0\)/g)].length;
  assert.equal(unguarded, guarded, 'every notAllDwErr caller must guard on !(saved > 0 || skipped > 0)');
});

test('Phase 4 runtime behavior: template round-trip, filename builder, formatSummary, and minimize/restore', () => {
  const vm = require('node:vm');
  const appJs = read('js/app.js');

  function sliceObject(src, startRe, endRe) {
    const sm = src.match(startRe);
    assert.ok(sm, `start marker not found: ${startRe}`);
    const rest = src.slice(sm.index);
    const em = rest.match(endRe);
    assert.ok(em, `end marker not found: ${endRe}`);
    return rest.slice(0, em.index);
  }

  // 1. Settings template parse -> toggleField -> serializeParts -> parse round-trip
  const parseAndXSrc =
    sliceObject(appJs, /const \$ = \{/, /class E \{/) +
    '\nmodule.exports = { $, x };';
  const ctx = {
    module: { exports: {} },
    document: { querySelector: () => null, createElement: () => ({}) },
    window: {},
    console,
    Date,
    Set,
    Array,
    String,
    Object,
    Boolean,
    Number,
    E: { returnToDrawerAfterSettings: false, qe() {} },
    f: { Dt: { fileNamePattern: '<username>_<date>_<shortcode>' } },
  };
  vm.runInNewContext(parseAndXSrc, ctx);
  const { x } = ctx.module.exports;

  const initialParts = x.parsePattern('<username>_<date>_<shortcode>');
  assert.equal(initialParts.filter((p) => p.type === 'field').length, 3);
  const serializedDefault = x.serializeParts(initialParts);
  assert.equal(serializedDefault, '<username>_<date>_<shortcode>', 'serializeParts must preserve < and > delimiters');

  const illegalParts = [
    { type: 'field', value: 'username' },
    { type: 'static', value: '/' },
    { type: 'field', value: 'date' },
  ];
  assert.equal(x.serializeParts(illegalParts), '<username>_<date>', 'illegal static / must sanitize to _ without corrupting field tokens');
  const analysisIllegal = x.analyzeParts(illegalParts);
  assert.deepEqual(analysisIllegal.illegalChars, ['/']);
  assert.equal(analysisIllegal.needsCollisionWarn, true);

  x.currentParts = illegalParts.slice();
  x.renderSettingsState = () => {};
  x.toggleField({}, 'shortcode');
  assert.equal(x.serializeParts(x.currentParts), '<username>_<date>_<shortcode>');
  assert.equal(x.buildPreview(x.currentParts), 'studio.noir_2026-12-30_DC9xK2p.mp4');
  assert.equal(x.analyzeParts([]).isEmpty, true);

  // 2. Filename builder F.Li / F.Mi / F.Wi (local date, real shortcode, index before truncation, dot guard, Saved subfolder)
  const fSrc =
    sliceObject(appJs, /function formatLocalDate\(d\) \{/, /function a\(t\) \{/) +
    '\nconst f = { Nt: "_", Dt: { fileNamePattern: "<username>_<date>_<shortcode>" } };\n' +
    'const MEDIA_EXT_VIDEO = "mp4";\n' +
    sliceObject(appJs, /const \$ = \{/, /x = \{/).replace(/,\s*$/, ';\n') +
    sliceObject(appJs, /class F \{/, /class O \{/) +
    '\nmodule.exports = { F, formatLocalDate };';
  const fCtx = { module: { exports: {} }, Date, String, Number, Object, Array, Set };
  vm.runInNewContext(fSrc, fCtx);
  const { F, formatLocalDate } = fCtx.module.exports;
  const builder = new F();
  builder.Fi = '<username>_<date>_<shortcode>';

  const ts = Math.floor(new Date(2026, 11, 30, 0, 30, 0).getTime() / 1000);
  const expectedLocal = formatLocalDate(new Date(ts * 1000));
  const out = builder.Mi(
    { username: 'studio.noir', shortcode: 'DC9xK2p', id: '999999', dm: '2026-12-29', takenAt: ts, index: 1, fileExt: 'mp4' },
    'profile',
  );
  assert.equal(out, `studio.noir_${expectedLocal}_DC9xK2p_1.mp4`);

  const savedOut = builder.Mi(
    { username: 'studio.noir', shortcode: 'ABC123', collectionName: 'Refs/2026.', takenAt: ts, fileExt: 'jpg' },
    'saved',
  );
  assert.equal(savedOut, `Refs_2026/studio.noir_${expectedLocal}_ABC123.jpg`);
  assert.equal(builder.Li('..'), '_');
  assert.equal(builder.Li('.'), '_');
  assert.equal(builder.Li('folder...   '), 'folder');

  const longOut = builder.Mi(
    { username: 'u'.repeat(280), shortcode: 'XYZ', index: 2, takenAt: ts, fileExt: 'mp4' },
    'profile',
  );
  const stem = longOut.replace(/\.mp4$/, '');
  assert.ok(stem.length <= 255, `stem length ${stem.length} must be <= 255`);
  assert.ok(stem.endsWith('_2'), `truncated stem must preserve carousel index suffix: ${stem.slice(-12)}`);

  // 2b. removePartAt maps removable button index (ignoring non-removable '_' separators)
  const focused = [];
  const fakeBtns = [0, 1, 2, 3].map((n) => ({ focus: () => focused.push(n) }));
  const fakeDlg = {
    querySelectorAll: (sel) => (sel === '#ivTokenStrip .iv-token-remove' ? fakeBtns : []),
    querySelector: () => null,
  };
  x.currentParts = x.parsePattern('<username>_<date>_<shortcode>_<index>');
  x.removePartAt(fakeDlg, 2); // removes <date>, button index 1 -> focuses button 1 (<shortcode>), not button 2 (<index>)
  assert.deepEqual(focused, [1]);

  // 2c. Phase 5 polish: no Download error strings, reduced-motion covers Settings controls, mobile strip 48px
  assert.doesNotMatch(read('js/daemon-client.js'), /Download (?:request )?failed/);
  assert.doesNotMatch(read('js/iv-client.js'), /Background download failed/);
  assert.match(read('css/style.css'), /\.iv-field-chip,\s*\.mdfi-settings-field-head \.restore,/s);
  assert.match(read('css/style.css'), /\.iv-token-strip\s*\{\s*height:\s*48px;\s*min-height:\s*48px;\s*\}/);
  assert.match(read('css/style.css'), /\.iv-field-chip\[aria-pressed="true"\]\s+svg\s*\{\s*color:\s*currentColor;\s*\}/);

  // 3. c.formatSummary and minimize/restore focus behavior
  const cSrc =
    sliceObject(appJs, /class c \{/, /const f = \{/) +
    '\nmodule.exports = { c };';
  const focusCalls = [];
  const launcherEl = { focus: () => focusCalls.push('launcher') };
  const fakeDialog = {
    open: true,
    hidden: false,
    close() { this.open = false; },
    showModal() { this.open = true; },
    setAttribute() {},
    querySelector() { return { focus: () => focusCalls.push('dialog-btn') }; },
  };
  const cCtx = {
    module: { exports: {} },
    O: { downloadingFlag: true },
    E: { updateEdgeBadge() {} },
    Number,
    String,
    Boolean,
    chrome: { i18n: { getMessage: () => '' } },
    document: {
      querySelector(sel) {
        if (sel === '.mdfi-dialog-base') return fakeDialog;
        if (sel === '.mdfi-new-main-btn-div-base') return launcherEl;
        return null;
      },
    },
    clearTimeout,
  };
  vm.runInNewContext(cSrc, cCtx);
  const { c } = cCtx.module.exports;
  assert.equal(c.formatSummary({ saved: 12, skipped: 2, failed: 0 }), '12 saved · 2 duplicates skipped');
  assert.equal(c.formatSummary({ saved: 1, skipped: 1, failed: 1 }), '1 saved · 1 duplicate skipped · 1 failed');
  c.isLoaderActive = true;
  c.minimize();
  assert.equal(c.isMinimized, true);
  assert.equal(fakeDialog.hidden, true);
  assert.deepEqual(focusCalls, ['launcher']);
  assert.equal(c.restore(), true);
  assert.equal(c.isMinimized, false);
  assert.equal(fakeDialog.hidden, false);
  assert.deepEqual(focusCalls, ['launcher', 'dialog-btn']);
});

test('Home Feed fallback classifies root / as home and guards checkboxes from header timestamps and phantom checks', () => {
  const vm = require('node:vm');
  const appJs = read('js/app.js');

  function sliceBetween(src, startRe, endRe) {
    const startMatch = src.match(startRe);
    assert.ok(startMatch, `missing start pattern ${startRe}`);
    const rest = src.slice(startMatch.index);
    const endMatch = rest.match(endRe);
    assert.ok(endMatch, `missing end pattern ${endRe}`);
    return rest.slice(0, endMatch.index);
  }

  // 1. getCurrentRoute & getCurrentCapabilities fallback when InstaVaultRoutes is absent
  const routeSrc =
    sliceBetween(appJs, /function getCurrentRoute\(\)/, /function shortcodeToPk\(/) +
    '\nmodule.exports = { getCurrentRoute, getCurrentCapabilities };';
  const makeRouteCtx = (href, pathname) => {
    const win = {};
    const ctx = {
      module: { exports: {} },
      window: win,
      location: { href, pathname },
    };
    vm.runInNewContext(routeSrc, ctx);
    return ctx.module.exports;
  };
  const rootApi = makeRouteCtx('https://www.instagram.com/', '/');
  const rootRoute = rootApi.getCurrentRoute();
  assert.equal(rootRoute.type, 'home');
  assert.equal(rootRoute.pathname, '/');
  assert.deepEqual(Array.from(rootRoute.segments), []);
  const rootCaps = rootApi.getCurrentCapabilities(rootRoute);
  assert.equal(rootCaps.isHome, true);
  assert.equal(rootCaps.isHomeOrTimeline, true);

  const nonRootApi = makeRouteCtx('https://www.instagram.com/some/path/', '/some/path/');
  const nonRootRoute = nonRootApi.getCurrentRoute();
  assert.equal(nonRootRoute.type, 'unknown');
  assert.equal(nonRootApi.getCurrentCapabilities(nonRootRoute).isHomeOrTimeline, false);

  // 2. D(t) reverts checked state on unknown route or unresolved shortcode, and falls back to B.$i inside <article>
  const dSrc =
    sliceBetween(appJs, /function D\(t\)/, /class U \{/) +
    '\nmodule.exports = { D };';
  function runD({ route, caps, hasArticle, shortcodeFromB, nextSiblingHref }) {
    const added = [];
    const removed = [];
    const synced = [];
    const cb = {
      checked: true,
      parentElement: { hasAttribute: () => false, getAttribute: () => null },
      parentNode: { nextSibling: nextSiblingHref ? { href: nextSiblingHref } : null },
      closest(sel) {
        return sel === 'article' && hasArticle ? {} : null;
      },
    };
    const ctx = {
      module: { exports: {} },
      window: {},
      getCurrentRoute: () => route,
      getCurrentCapabilities: () => caps,
      getReelShortcode: () => null,
      B: { $i: () => shortcodeFromB },
      U: { isSinglePostArticle: () => true },
      C: { xi: (c) => added.push(c), Ei: (c) => removed.push(c), ci: () => added.length },
      syncTileCheckedState: (el) => synced.push(el.checked),
      E: { updateEdgeBadge() {} },
      document: { querySelector: () => null },
    };
    vm.runInNewContext(dSrc, ctx);
    const res = ctx.module.exports.D({ target: cb, silent: true });
    return { cb, res, added, removed, synced };
  }

  const unknownCase = runD({
    route: { type: 'unknown' },
    caps: { isHomeOrTimeline: false, isReelsFeed: false, isSavedPreview: false, isPostOrReel: false },
    hasArticle: true,
    shortcodeFromB: 'ABC123',
  });
  assert.equal(unknownCase.res, null);
  assert.equal(unknownCase.cb.checked, false, 'unknown route must revert checkbox state');
  assert.deepEqual(unknownCase.added, []);

  const missingShortcodeCase = runD({
    route: { type: 'home' },
    caps: { isHomeOrTimeline: true, isReelsFeed: false, isSavedPreview: false, isPostOrReel: false },
    hasArticle: false,
    shortcodeFromB: null,
  });
  assert.equal(missingShortcodeCase.res, null);
  assert.equal(missingShortcodeCase.cb.checked, false, 'unresolved shortcode must revert checkbox state');
  assert.deepEqual(missingShortcodeCase.added, []);

  const articleFallbackCase = runD({
    route: { type: 'profile', username: 'alice' },
    caps: { isHomeOrTimeline: false, isReelsFeed: false, isSavedPreview: false, isPostOrReel: false },
    hasArticle: true,
    shortcodeFromB: 'FEED789',
    nextSiblingHref: null,
  });
  assert.equal(articleFallbackCase.cb.checked, true);
  assert.deepEqual(articleFallbackCase.added, ['FEED789']);
  assert.deepEqual(articleFallbackCase.synced, [true]);

  // 3. U.Ai() guards header/footer/nav links, delegates <article> links to U.getArticleTarget, and filters text-only/tiny media links
  const uSrc =
    sliceBetween(appJs, /static Ai\(\) \{/, /static Si\(\) \{/) +
    '\nmodule.exports = { Ai };';
  const delegated = [];
  const inserted = [];
  const fakeArticle = { id: 'art-1' };
  const fakeArticleTarget = { id: 'media-frame-1' };
  function makeLink({ href, closestMap = {}, rect = { width: 20, height: 14 }, media = null }) {
    const parent = {
      style: {},
      querySelector: () => null,
      insertBefore: (el) => inserted.push({ href, el }),
    };
    return {
      tagName: 'A',
      href,
      parentElement: parent,
      closest: (sel) => {
        if (sel === 'header, footer, nav') return closestMap.chrome || null;
        if (sel === 'article') return closestMap.article || null;
        return null;
      },
      querySelector: (sel) => (sel === 'img, video' ? media : null),
      getBoundingClientRect: () => rect,
    };
  }
  const links = [
    makeLink({ href: 'https://www.instagram.com/user/p/HDR1/', closestMap: { chrome: {} }, rect: { width: 18, height: 16 } }),
    makeLink({ href: 'https://www.instagram.com/user/p/ART1/', closestMap: { article: fakeArticle }, rect: { width: 240, height: 240 } }),
    makeLink({ href: 'https://www.instagram.com/user/p/TXT1/', rect: { width: 18, height: 16 } }),
    makeLink({ href: 'https://www.instagram.com/user/p/TINY1/', rect: { width: 240, height: 240 }, media: { getBoundingClientRect: () => ({ width: 32, height: 32 }) } }),
    makeLink({ href: 'https://www.instagram.com/user/p/GRID1/', rect: { width: 240, height: 300 }, media: { getBoundingClientRect: () => ({ width: 240, height: 300 }) } }),
  ];
  const makeEl = (tag) => ({
    tagName: tag.toUpperCase(),
    style: {},
    setAttribute() {},
    addEventListener() {},
    appendChild() {},
  });
  const aiCtx = {
    module: { exports: {} },
    window: { getComputedStyle: () => ({ position: 'relative' }) },
    document: {
      hidden: false,
      querySelectorAll: (sel) => (sel.includes('a[href*="/p/"]') ? links : []),
      querySelector: () => null,
      createElement: makeEl,
    },
    getCurrentRoute: () => ({ type: 'profile', username: 'alice' }),
    getCurrentCapabilities: () => ({ isPostOrReel: false }),
    resolvePageRoute: () => {},
    randomFallbackId: () => 42,
    D: () => {},
    C: { Pi: () => -1 },
    syncTileCheckedState: () => {},
    clearInterval: () => {},
    setInterval: () => 1,
    U: {
      posts_interval: null,
      isCheckboxesHide: false,
      isSinglePostArticle: (art) => art === fakeArticle,
      getArticleTarget: (art) => (art === fakeArticle ? fakeArticleTarget : null),
      Ti: (target) => delegated.push(target),
      findOutermostMediaFrame: (el) => el,
    },
  };
  vm.runInNewContext(`const _test = { ${uSrc.replace('static Ai()', 'Ai()').replace(/\nmodule\.exports = \{ Ai \};/, '')} }; module.exports = { Ai: _test.Ai };`, aiCtx);
  aiCtx.module.exports.Ai();

  assert.deepEqual(delegated, [fakeArticleTarget], 'article link must delegate to U.getArticleTarget + U.Ti');
  assert.deepEqual(
    inserted.map((x) => x.href),
    ['https://www.instagram.com/user/p/GRID1/'],
    'only large non-chrome non-article media link should receive inline checkbox via U.Ai',
  );
});

test('Shared-parent grid (/saved/all-posts/) mounts one checkbox inside each tile link and resolves shortcode in D(t)', () => {
  const vm = require('node:vm');
  const appJs = read('js/app.js');

  function sliceBetween(src, startRe, endRe) {
    const startMatch = src.match(startRe);
    assert.ok(startMatch, `missing start pattern ${startRe}`);
    const rest = src.slice(startMatch.index);
    const endMatch = rest.match(endRe);
    assert.ok(endMatch, `missing end pattern ${endRe}`);
    return rest.slice(0, endMatch.index);
  }

  // 1. Simulate a 3-tile grid where all <a> links share one parent <div>
  const mountedInside = [];
  const insertedBefore = [];
  const gridParent = {
    style: {},
    querySelector: () => (insertedBefore.length ? { className: 'mdfi-mark-checkbox-base' } : null),
    querySelectorAll: () => tiles,
    insertBefore: (el) => insertedBefore.push(el),
  };
  const makeTile = (href) => {
    const tile = {
      tagName: 'A',
      href,
      style: {},
      children: [],
      parentElement: gridParent,
      previousElementSibling: null,
      closest: () => null,
      querySelector: (sel) => {
        if (sel === 'img, video') return { getBoundingClientRect: () => ({ width: 280, height: 350 }) };
        if (sel === '.mdfi-mark-checkbox-base') {
          return tile.children.length ? { className: 'mdfi-mark-checkbox-base' } : null;
        }
        return null;
      },
      getBoundingClientRect: () => ({ width: 280, height: 350 }),
      appendChild(el) {
        tile.children.push(el);
        mountedInside.push({ href, attrs: el.attrs });
      },
    };
    return tile;
  };
  const tiles = [
    makeTile('https://www.instagram.com/p/TILE1/'),
    makeTile('https://www.instagram.com/p/TILE2/'),
    makeTile('https://www.instagram.com/p/TILE3/'),
  ];

  const makeEl = (tag) => ({
    tagName: tag.toUpperCase(),
    style: {},
    attrs: {},
    setAttribute(k, v) { this.attrs[k] = v; },
    addEventListener() {},
    appendChild() {},
  });

  const uSrc = sliceBetween(appJs, /static Ai\(\) \{/, /static Si\(\) \{/);
  const aiCtx = {
    module: { exports: {} },
    window: { getComputedStyle: () => ({ position: 'static', display: 'block' }) },
    document: {
      hidden: false,
      querySelectorAll: (sel) => (sel.includes('a[href*="/p/"]') ? tiles : []),
      querySelector: () => null,
      createElement: makeEl,
    },
    getCurrentRoute: () => ({ type: 'profile_saved_all', username: 'roxyluxt' }),
    getCurrentCapabilities: () => ({ isPostOrReel: false, isSavedAll: true }),
    resolvePageRoute: () => {},
    randomFallbackId: () => 99,
    D: () => {},
    C: { Pi: () => -1 },
    syncTileCheckedState: () => {},
    clearInterval: () => {},
    setInterval: () => 1,
    U: {
      posts_interval: null,
      isCheckboxesHide: false,
      getArticleTarget: () => null,
      Ti: () => {},
      findOutermostMediaFrame: (el) => el,
    },
  };
  vm.runInNewContext(`const _test = { ${uSrc.replace('static Ai()', 'Ai()')} }; module.exports = { Ai: _test.Ai };`, aiCtx);

  // Run twice to verify idempotency (no duplicate checkboxes on poll ticks)
  aiCtx.module.exports.Ai();
  aiCtx.module.exports.Ai();

  assert.equal(insertedBefore.length, 0, 'shared-parent grid must not insert checkboxes into grid parent');
  assert.deepEqual(
    mountedInside.map((m) => [m.href, m.attrs['data-shortcode']]),
    [
      ['https://www.instagram.com/p/TILE1/', 'TILE1'],
      ['https://www.instagram.com/p/TILE2/', 'TILE2'],
      ['https://www.instagram.com/p/TILE3/', 'TILE3'],
    ],
  );
  assert.ok(tiles.every((t) => t.style.position === 'relative'), 'each tile link must be position: relative');

  // 2. D(t) resolves shortcode from data-shortcode and from closest('a[href*="/p/"]')
  const dSrc = sliceBetween(appJs, /function D\(t\)/, /class U \{/) + '\nmodule.exports = { D };';
  function runSharedD({ dataCode, closestHref }) {
    const added = [];
    const cb = {
      checked: true,
      parentElement: {
        hasAttribute: (k) => k === 'data-shortcode' && Boolean(dataCode),
        getAttribute: (k) => (k === 'data-shortcode' ? dataCode : null),
      },
      parentNode: { nextSibling: null },
      closest(sel) {
        if (sel.includes('a[href*="/p/"]') && closestHref) return { href: closestHref };
        return null;
      },
    };
    const ctx = {
      module: { exports: {} },
      window: {},
      getCurrentRoute: () => ({ type: 'profile_saved_all', username: 'roxyluxt' }),
      getCurrentCapabilities: () => ({ isHomeOrTimeline: false, isReelsFeed: false, isSavedPreview: false, isPostOrReel: false }),
      getReelShortcode: () => null,
      B: { $i: () => null },
      C: { xi: (c) => added.push(c), Ei: () => {}, ci: () => added.length },
      syncTileCheckedState: () => {},
      E: { updateEdgeBadge() {} },
      document: { querySelector: () => null },
    };
    vm.runInNewContext(dSrc, ctx);
    ctx.module.exports.D({ target: cb, silent: true });
    return { cb, added };
  }

  const viaData = runSharedD({ dataCode: 'TILE2', closestHref: null });
  assert.equal(viaData.cb.checked, true);
  assert.deepEqual(viaData.added, ['TILE2']);

  const viaClosest = runSharedD({ dataCode: null, closestHref: 'https://www.instagram.com/p/TILE3/' });
  assert.equal(viaClosest.cb.checked, true);
  assert.deepEqual(viaClosest.added, ['TILE3']);
});

test('mountActivePostMediaCheckbox skips grid thumbnail links inside <a> and U.Ti sets data-shortcode', () => {
  const vm = require('node:vm');
  const appJs = read('js/app.js');

  function sliceBetween(src, startRe, endRe) {
    const startMatch = src.match(startRe);
    assert.ok(startMatch, `missing start pattern ${startRe}`);
    const rest = src.slice(startMatch.index);
    const endMatch = rest.match(endRe);
    assert.ok(endMatch, `missing end pattern ${endRe}`);
    return rest.slice(0, endMatch.index);
  }

  // 1. mountActivePostMediaCheckbox must ignore grid thumbnail images inside <a href="/p/...">
  const fnSrc = sliceBetween(
    appJs,
    /function mountActivePostMediaCheckbox\(\) \{/,
    /for \(let i of t\) \{/,
  );
  const gridThumb = {
    closest: (sel) => (sel.includes('a[href*="/p/"]') ? {} : null),
    getBoundingClientRect: () => ({ width: 216, height: 288 }),
  };
  const standaloneImg = {
    closest: () => null,
    getBoundingClientRect: () => ({ width: 540, height: 675 }),
  };
  const mounted = [];
  function runMount(mediaNodes) {
    mounted.length = 0;
    const scope = {
      querySelectorAll: () => mediaNodes,
    };
    const ctx = {
      getCurrentRoute: () => ({ type: 'post', shortcode: 'DhnveAWALib' }),
      getCurrentCapabilities: () => ({ isPostOrReel: true }),
      document: {
        querySelectorAll: () => [],
        querySelector: (sel) => (sel === 'main' ? scope : null),
        body: scope,
      },
      window: { getComputedStyle: () => ({ position: 'relative' }) },
      U: {
        findOutermostMediaFrame: (el) => ({
          el,
          style: {},
          querySelector: () => null,
        }),
        Ti: (frame, sc) => mounted.push({ el: frame.el, sc }),
      },
    };
    vm.runInNewContext(`${fnSrc}\nmountActivePostMediaCheckbox();`, ctx);
    return mounted.slice();
  }

  assert.deepEqual(runMount([gridThumb]), [], 'grid thumbnail inside <a> must never get U.Ti post checkbox');
  assert.deepEqual(runMount([gridThumb, standaloneImg]).map((m) => m.sc), ['DhnveAWALib']);
  assert.equal(runMount([gridThumb, standaloneImg])[0].el, standaloneImg);

  // 2. U.Ti sets data-shortcode on created checkbox label
  const tiSrc = sliceBetween(appJs, /static Ti\(t, e = null\) \{/, /static isSinglePostArticle\(/);
  const createdLabels = [];
  const tiCtx = {
    B: { $i: () => null },
    C: { Pi: () => -1 },
    D: () => {},
    syncTileCheckedState: () => {},
    document: {
      createElement: (tag) => {
        const el = {
          tagName: tag.toUpperCase(),
          attrs: {},
          setAttribute(k, v) { this.attrs[k] = v; },
          addEventListener() {},
          appendChild() {},
        };
        if (tag === 'label') createdLabels.push(el);
        return el;
      },
    },
  };
  vm.runInNewContext(`const _u = { ${tiSrc.replace('static Ti(', 'Ti(')} }; _u.Ti({ querySelector: () => null, appendChild() {} }, 'DhnveAWALib');`, tiCtx);
  assert.equal(createdLabels.length, 1);
  assert.equal(createdLabels[0].attrs['data-shortcode'], 'DhnveAWALib');
});

test('Multi-post grid wrapped in a single <article> (/saved/all-posts/) mounts a checkbox on every tile', () => {
  const vm = require('node:vm');
  const appJs = read('js/app.js');

  function sliceBetween(src, startRe, endRe) {
    const startMatch = src.match(startRe);
    assert.ok(startMatch, `missing start pattern ${startRe}`);
    const rest = src.slice(startMatch.index);
    const endMatch = rest.match(endRe);
    assert.ok(endMatch, `missing end pattern ${endRe}`);
    return rest.slice(0, endMatch.index);
  }

  const gridArticle = {
    querySelectorAll: () => gridLinks,
  };
  const singleArticle = {
    querySelectorAll: () => [
      { href: 'https://www.instagram.com/user/p/ONLY1/' },
      { href: 'https://www.instagram.com/user/p/ONLY1/' },
    ],
  };
  const inserted = [];
  const delegated = [];
  const makeGridTile = (href) => {
    const parent = {
      style: {},
      querySelector: () => null,
      querySelectorAll: () => [link],
      insertBefore: (el) => inserted.push({ href, shortcode: el.attrs['data-shortcode'] }),
    };
    const link = {
      tagName: 'A',
      href,
      parentElement: parent,
      closest: (sel) => (sel === 'article' ? gridArticle : null),
      querySelector: (sel) =>
        sel === 'img, video' ? { getBoundingClientRect: () => ({ width: 216, height: 288 }) } : null,
      getBoundingClientRect: () => ({ width: 216, height: 288 }),
    };
    return link;
  };
  const gridLinks = [
    makeGridTile('https://www.instagram.com/p/DhnveAWALib/'),
    makeGridTile('https://www.instagram.com/p/Dhph5fLDBH4/'),
    makeGridTile('https://www.instagram.com/p/Dhn7_pYAIkC/'),
  ];

  // Verify U.isSinglePostArticle directly
  const isSingleSrc = sliceBetween(appJs, /static isSinglePostArticle\(article\) \{/, /static getArticleTarget\(/);
  const helperCtx = { window: {} };
  vm.runInNewContext(`const _u = { ${isSingleSrc.replace('static isSinglePostArticle', 'isSinglePostArticle')} }; globalThis.__fn = _u.isSinglePostArticle;`, helperCtx);
  assert.equal(helperCtx.__fn(gridArticle), false, 'grid <article> with 3 shortcodes must NOT be treated as single post');
  assert.equal(helperCtx.__fn(singleArticle), true, 'feed <article> with 1 repeated shortcode MUST be treated as single post');

  // Verify U.Ai() mounts checkboxes on ALL 3 tiles inside the grid <article> without delegating to U.Ti
  const aiSrc = sliceBetween(appJs, /static Ai\(\) \{/, /static Si\(\) \{/);
  const aiCtx = {
    window: { getComputedStyle: () => ({ position: 'relative', display: 'block' }) },
    document: {
      hidden: false,
      querySelectorAll: (sel) => (sel.includes('a[href*="/p/"]') ? gridLinks : []),
      querySelector: () => null,
      createElement: (tag) => ({
        tagName: tag.toUpperCase(),
        style: {},
        attrs: {},
        setAttribute(k, v) { this.attrs[k] = v; },
        addEventListener() {},
        appendChild() {},
      }),
    },
    getCurrentRoute: () => ({ type: 'profile_saved_all', username: 'roxyluxt' }),
    getCurrentCapabilities: () => ({ isPostOrReel: false, isSavedAll: true }),
    resolvePageRoute: () => {},
    randomFallbackId: () => 7,
    D: () => {},
    C: { Pi: () => -1 },
    syncTileCheckedState: () => {},
    clearInterval: () => {},
    setInterval: () => 1,
    U: {
      posts_interval: null,
      isCheckboxesHide: false,
      isSinglePostArticle: helperCtx.__fn,
      getArticleTarget: () => ({ id: 'bad-single-target' }),
      Ti: (target) => delegated.push(target),
      findOutermostMediaFrame: (el) => el,
    },
  };
  vm.runInNewContext(`const _test = { ${aiSrc.replace('static Ai()', 'Ai()')} }; _test.Ai();`, aiCtx);

  assert.deepEqual(delegated, [], 'grid <article> must never delegate to U.getArticleTarget + U.Ti');
  assert.deepEqual(inserted, [
    { href: 'https://www.instagram.com/p/DhnveAWALib/', shortcode: 'DhnveAWALib' },
    { href: 'https://www.instagram.com/p/Dhph5fLDBH4/', shortcode: 'Dhph5fLDBH4' },
    { href: 'https://www.instagram.com/p/Dhn7_pYAIkC/', shortcode: 'Dhn7_pYAIkC' },
  ]);
});
