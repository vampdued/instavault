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
