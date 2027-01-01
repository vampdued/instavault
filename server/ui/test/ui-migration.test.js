import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fmtCompact } from '../js/utils.js';
import { NAMES, TAG, VIEW_STATUS } from '../js/state.js';

const UI_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = rel => fs.readFileSync(path.join(UI_DIR, rel), 'utf8');

test('Phase 1 self-hosted Geist & Geist Mono fonts exist with OFL licenses and zero CDN requests', () => {
  const fonts = [
    'geist-latin.woff2',
    'geist-latin-ext.woff2',
    'geist-mono-latin.woff2',
    'geist-mono-latin-ext.woff2',
    'OFL-Geist.txt',
    'OFL-Geist-Mono.txt',
  ];
  for (const name of fonts) {
    const p = path.join(UI_DIR, 'fonts', name);
    assert.equal(fs.existsSync(p), true, `missing font/license file ${name}`);
    assert.ok(fs.statSync(p).size > 1000, `unexpectedly small file ${name}`);
  }

  for (const file of ['index.html', 'styles.css']) {
    const text = read(file);
    assert.doesNotMatch(text, /fonts\.googleapis\.com/i, `${file} must not load Google Fonts CDN`);
    assert.doesNotMatch(text, /fonts\.gstatic\.com/i, `${file} must not load gstatic CDN`);
    assert.doesNotMatch(text, /unpkg\.com/i, `${file} must not load unpkg CDN`);
    assert.doesNotMatch(text, /cdn\.tailwindcss\.com/i, `${file} must not load Tailwind CDN`);
  }

  const css = read('styles.css');
  assert.match(css, /url\(['"]\/fonts\/geist-latin\.woff2['"]\)/);
  assert.match(css, /url\(['"]\/fonts\/geist-mono-latin\.woff2['"]\)/);
});

test('Phase 1 Option A CSS has balanced braces, 4px radii, dark lightbox backdrop, and de-duplicated shell', () => {
  const css = read('styles.css');
  let depth = 0;
  for (const ch of css) {
    if (ch === '{') depth++;
    else if (ch === '}') depth--;
    assert.ok(depth >= 0, 'styles.css has unmatched closing brace');
  }
  assert.equal(depth, 0, 'styles.css has unmatched opening brace');

  assert.match(css, /--r-sm:\s*4px;/);
  assert.match(css, /--bg:\s*light-dark\(#FFFFFF,\s*#0C1014\);/);
  assert.match(css, /--s1:\s*light-dark\(#FFFFFF,\s*#161A1F\);/);
  assert.match(css, /--s2:\s*light-dark\(#F3F5F8,\s*#1E2228\);/);
  assert.match(css, /--ln:\s*light-dark\(#E1E5EC,\s*rgba\(226,\s*232,\s*240,\s*0\.12\)\);/);
  assert.match(css, /--pri:\s*light-dark\(#1D4ED8,\s*#2563EB\);/);
  assert.match(css, /grid-template-columns:\s*228px minmax\(0,\s*1fr\);/);
  assert.match(css, /grid-template-columns:\s*72px minmax\(0,\s*1fr\);/);
  assert.match(css, /#lb\s*\{[^}]*background:\s*#0C1014;/s, 'lightbox backdrop must remain dark #0C1014 in both themes');
  assert.doesNotMatch(css, /backdrop-filter:/, 'Option A Sharp Flat avoids frosted glass backdrop-filter clutter');

  const html = read('index.html');
  const mainJs = read('js/main.js');
  assert.doesNotMatch(html, /v5\.0\.1/, 'index.html must not hardcode v5.0.1');
  assert.doesNotMatch(mainJs, /v5\.0\.1/, 'main.js must not hardcode v5.0.1');
  assert.doesNotMatch(html, /id="sb-conn"/, 'bottom status bar must not duplicate topbar connection state');
  assert.doesNotMatch(html, /id="sb-disk"/, 'bottom status bar must not duplicate Overview disk %');
  assert.doesNotMatch(html, /id="sb-cnt"/, 'bottom status bar must not duplicate Overview totals');
  assert.match(html, /1–5: Views · Ctrl\+B: Sidebar/, 'bottom status bar must hold single shortcut hint');
  assert.match(html, /id="rf-ver"/, 'sidebar footer must display runtime version');
  assert.match(html, /id="rf-port"/, 'sidebar footer must display runtime port');
  assert.match(css, /--wn-text:\s*light-dark\(#92400E,\s*#FBBF24\);/, 'light warning badge text must pass WCAG AA');
  assert.match(css, /\.prow b\s*\{[^}]*display:\s*block;/s, 'Overview profile handle must stack cleanly above saved count');
  assert.match(css, /\.tb\s*\{\s*padding-top:\s*env\(safe-area-inset-top\);/, 'mobile topbar must honor safe-area-inset-top');
  assert.match(css, /\.mas\.mode-square \.gone,\s*\.card \.im\[style\*="aspect-ratio"\] \.gone/, 'gallery missing-media tile must fill aspect-ratio slot');

  const manifestPath = path.resolve(UI_DIR, '../../docs/stitch/manifest.json');
  const manifestBytes = fs.readFileSync(manifestPath);
  assert.notEqual(manifestBytes[0], 0xef, 'docs/stitch/manifest.json must not have a UTF-8 BOM');
  assert.ok(JSON.parse(manifestBytes.toString('utf8')));
});

test('Phase 1 utilities & state labels follow Save copy unification and compact formatting', () => {
  assert.equal(fmtCompact(0), '0');
  assert.equal(fmtCompact(38), '38');
  assert.equal(fmtCompact(999), '999');
  assert.equal(fmtCompact(4820), '4.8k');
  assert.equal(fmtCompact(12400), '12k');
  assert.equal(fmtCompact(1250000), '1.3m');
  assert.equal(NAMES.downloads, 'Saved');
  assert.equal(TAG.completed[1], 'SAVED');
  assert.equal(TAG.skipped[1], 'SKIPPED');
  assert.equal(TAG.failed[1], 'FAILED');
  assert.equal(VIEW_STATUS.dashboard, 'Local vault ready');
  assert.equal(VIEW_STATUS.activity, 'Live stream active');
  assert.equal(VIEW_STATUS.settings, 'Local vault configuration');
});

test('Phase 2 Overview and Live activity have zero fake labels, real 60s trace, and Event Inspector', () => {
  const html = read('index.html');
  const activityJs = read('js/views/activity.js');
  const mainJs = read('js/main.js');
  const css = read('styles.css');

  assert.doesNotMatch(html, /WS Open|Batch #|4\.8 MB\/s|req\/s|>Duration</, 'Live activity must not invent fake labels');
  assert.doesNotMatch(activityJs, /WS Open|Batch #|4\.8 MB\/s|req\/s/, 'activity.js must not invent fake labels');
  assert.match(activityJs, /store\.getState\(\)\.activeView !== 'activity'/, 'activity Esc handler must not swallow keys on other views');
  assert.match(html, /id="filters" role="group"/, 'Live activity filter buttons should use role=group + aria-pressed');
  assert.match(html, /id="tail-filters"[\s\S]*aria-pressed="true"/, 'Overview tail filters must include initial aria-pressed');
  assert.match(css, /\.live-ctrl-dot/, 'forced-colors must style .live-ctrl-dot');
  assert.match(css, /#view-activity\.on \{ height: auto; \}/, 'mobile/tablet Live activity must let Event Stream grow comfortably');
  assert.match(html, /id="live-trace"/, 'Live activity must render 60s throughput trace');
  assert.match(html, /id="ld-detail"/, 'Event Inspector must render structured detail pane');
  assert.match(html, /id="log-drawer-copy"/, 'Event Inspector must include Copy JSON button');
  assert.match(activityJs, /toLocaleString\(\)/, 'Profiles rows must format saved counts with locale separators');
  assert.match(css, /\.pill\.live \.dot/, 'forced-colors must handle .pill.live .dot');
  assert.match(css, /bottom:\s*calc\(96px \+ env\(safe-area-inset-bottom\)\)/, 'mobile toasts must clear bottom tab rail');
  assert.match(mainJs, /Cannot reach InstaVault on localhost:/, 'offline renderSyncBanner must preserve offline #st-sub copy');
  assert.match(mainJs, /Extension bridge ready/, 'Overview must not echo port outside sidebar footer when online');
  assert.match(activityJs, /const logKey = l => \(l && \(l\.shortcode \|\| l\.filename\)\) \? `\$\{l\.shortcode \|\| ''\}::\$\{l\.filename \|\| ''\}` : '';/, 'logKey must match state.js upsert key without timestamp');
  assert.match(activityJs, /populateLogDrawer\(sel\)/, 'Event Inspector must refresh live on in-place log updates');
  assert.doesNotMatch(html, /id="stream-toggle"[^>]*aria-pressed/, '#stream-toggle must not invert aria-pressed with changing Live/Paused label');
  assert.match(mainJs, /const live = !isOffline && !!\(a && a\.isActive\);/, 'offline state must clear live sync indicators');
  assert.match(css, /\.act-side \{[^}]*min-height:\s*0;/s, '.act-side must allow shrinking on 1280x720 viewports');
  assert.match(css, /#ld-status-chip \.s \{ background: var\(--s1\); \}/, 'Inspector status chip must stand out against .ld-meta-card well');
});

test('Phase 3 Saved library & Skipped duplicates use real fields, unified Save copy, and inline Bulk Bar', () => {
  const html = read('index.html');
  const dlJs = read('js/views/downloads.js');
  const css = read('styles.css');

  assert.doesNotMatch(dlJs, /No downloads recorded|download history|download records|instavault_downloads_|Downloaded_At/i, 'downloads.js must unify on Saved copy with zero Download leaks');
  assert.doesNotMatch(html, /<th>Dimensions<\/th>|Open folder/, 'Saved library must not invent fake Dimensions column or unbacked Open folder button');
  assert.match(html, /id="dl-skipped-preview"/, 'Saved library must include compact Skipped duplicates preview strip');
  assert.match(html, /id="dl-type-filters" role="group"/, 'Saved library media type filter must use role=group');
  assert.match(html, /id="dl-more-btn"/, 'Saved library must preserve Load more pagination');
  assert.match(html, /id="tab-d"[^>]*aria-controls="panel-d"/, 'Saved tabs must expose aria-controls');
  assert.match(html, /id="feed" tabindex="-1"/, 'Phase 2 P2 nit: #feed focus target must accept programmatic focus');
  assert.match(css, /\.ld-json-wrap \{[^}]*min-height:\s*0;/s, 'Phase 2 P2 nit: .ld-json-wrap must allow inner scrolling');
  assert.match(css, /\.iv-checkbox:checked/, 'Option A checkbox styling must be defined');
  assert.match(dlJs, /CAROUSEL \$\{c\.pos\}\/\$\{c\.total\}/, 'downloads.js must derive real carousel badge counts from loaded shortcode groups');
  assert.match(dlJs, /client\.thumbUrl\(i\)/, 'downloads.js must render Media thumbnails via client.thumbUrl');
  assert.match(dlJs, /addEventListener\('error'/, 'downloads.js must handle broken thumbnails without inline onerror');
  assert.match(css, /--cb-border:\s*light-dark\(#6E7A8D,\s*rgba\(226,\s*232,\s*240,\s*0\.45\)\);/, 'unchecked checkbox border must pass WCAG 1.4.11 >= 3:1');
  assert.match(html, /th data-sort="date"[^>]*aria-sort="descending"/, 'default sorted header must expose initial aria-sort');
  assert.match(html, /class="th-sort-btn"/, 'table sort headers must use keyboard-focusable buttons');
  assert.match(dlJs, /ArrowLeft/, 'library tablist must support arrow-key navigation');
  assert.match(css, /\.iv-checkbox:checked::after \{ border-color: HighlightText; \}/, 'forced-colors checked checkbox tick must use HighlightText');
  assert.match(dlJs, /if \(\/\^\[=\+\\-@\\t\\r\]\/\.test\(s\)\)/, 'CSV export must guard against formula injection');
});

test('Phase 4 Gallery & Zen Lightbox preserve exports, keep dark stage in Light mode, and omit redundant SAVED badges', () => {
  const html = read('index.html');
  const glJs = read('js/views/gallery.js');
  const css = read('styles.css');

  assert.match(html, /id="profile-picker-btn"/, 'Gallery must use scalable searchable profile picker dropdown');
  assert.match(html, /id="date-trigger"[^>]*aria-controls="date-menu"/, 'Gallery must use custom Sharp Flat date range dropdown');
  assert.doesNotMatch(html, /<select[^>]*id="date-filter"/, 'Gallery date filter must not use unstyled native select');
  assert.match(html, /id="gl-active-filters"/, 'Gallery must show active filter count and Clear');
  assert.match(html, /id="gl-batch-bar"/, 'Gallery must provide inline batch selection bar');
  assert.match(html, /id="gl-inspector"/, 'Gallery must render Inspector rail on desktop');
  assert.doesNotMatch(html, /id="gi-detail"[\s\S]*>SAVED</, 'Gallery Inspector must not show redundant SAVED pill');
  assert.doesNotMatch(glJs, /SAVED/, 'Gallery cards must not render redundant SAVED badges');
  assert.doesNotMatch(glJs, /0:28|0:14/, 'Gallery must not invent fake video durations');
  assert.match(css, /#lb\s*\{[^}]*background:\s*#0C1014;/s, 'Zen Lightbox must stay dark #0C1014 in both themes');
  assert.match(css, /@media \(hover: none\), \(pointer: coarse\)[\s\S]*\.gl-cb-wrap/, 'touch/coarse pointers must keep selection checkboxes visible');
  assert.match(glJs, /data-open="/, 'Gallery cards must use separate button and checkbox sibling markup');
  assert.match(css, /\.iv-checkbox:focus-visible(?:,\s*\.iv-switch:focus-visible)? \{ outline-color: Highlight; \}/, 'Phase 3 P2 nit: forced-colors checkbox focus ring');
  assert.match(html, /id="gl-scroll-sentinel"/, 'Infinite scroll sentinel must live inside scrolling .gm container');
  assert.match(html, /id="profile-picker-btn"[^>]*aria-controls="profile-popover"/, 'Profile picker must expose aria-controls');
  assert.match(css, /#lb\.zen \.lbi \{[^}]*visibility:\s*hidden;/s, 'Zen mode must hide .lbi from focus and screen readers');
  assert.match(css, /#lb:not\(\.zen\) #lb-close-top \{ display: none; \}/, 'Lightbox must not display duplicate close buttons');
  assert.match(css, /\.gi-stage img, \.gi-stage video \{[^}]*object-fit:\s*contain;/s, 'Inspector stage must not crop portrait media');
});

test('Phase 5 Settings, States, Modals, and copy unification have zero Download leaks or invented settings', () => {
  const html = read('index.html');
  const setJs = read('js/views/settings.js');
  const glJs = read('js/views/gallery.js');
  const css = read('styles.css');

  assert.doesNotMatch(setJs, /\[Download Directory\]|Existing download and skip|downloadsAdded\} downloads|totalDownloads\} downloads/i, 'settings.js must unify on Saved copy');
  assert.doesNotMatch(html, /auto-saved locally|Save video thumbnail|auth token|disk threshold/i, 'Settings must not invent fake features or auto-saved claim');
  assert.doesNotMatch(html, /placeholder="C:\\Users\\Name\\Downloads/i, 'Save directory placeholder must not reference Downloads');
  assert.match(html, /id="offline-banner"[^>]*role="alert"/, 'Offline recovery banner must use role=alert');
  assert.match(html, /id="confirm-close"/, 'Destructive alertdialog must include close button');
  assert.match(html, /Changes apply to subsequent saves/, 'Settings footer must accurately state save behavior');
  assert.match(css, /\.toast\.warning \.toast-shape \{[^}]*background:\s*transparent;/s, 'Warning toast must use hollow ring shape');
  assert.match(css, /\.iv-switch:checked::before/, 'Settings overwrite toggle must use Option A square switch');
  assert.match(glJs, /const uname = p\.username \|\| 'unknown';/, 'Phase 4 P2 nit: openLB must guard null username');
  assert.match(glJs, /!el\.closest\('\[inert\]'\) && el\.offsetParent !== null/, 'Phase 4 P2 nit: Lightbox focus trap must skip inert controls');

  // Verify zero visible "Download" text leaks across index.html (ignoring API ids/attributes like download / view-downloads)
  const visibleText = html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<!--[\s\S]*?-->/g, ' ')
    .replace(/<[^>]+>/g, ' ');
  assert.doesNotMatch(visibleText, /\bdownloads?\b/i, 'Visible UI copy in index.html must not contain Download/Downloads');
});
