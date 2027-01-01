import { $, $$, ic, hydrateIcons, store as prefStore, fmtBytes, fmtCompact, toast } from './utils.js';
import { daemonClient } from './api.js';
import { VIEWS, NAMES, VIEW_STATUS, appStore } from './state.js';
import { initActivityView } from './views/activity.js';
import { initDownloadsView } from './views/downloads.js';
import { initGalleryView } from './views/gallery.js';
import { initSettingsView } from './views/settings.js';

hydrateIcons();

/* Theme & Clock */
const colorSchemeMeta = document.querySelector('meta[name="color-scheme"]');
const prefersDarkQuery = window.matchMedia?.('(prefers-color-scheme: dark)');

function getStoredColorScheme() {
  const saved = prefStore.get('color-scheme');
  if (saved === 'light' || saved === 'dark') return saved;
  const legacy = prefStore.get('theme');
  if (legacy === 'light' || legacy === 'dark') return legacy;
  return null;
}

function applyColorScheme(stored) {
  if (colorSchemeMeta) {
    colorSchemeMeta.content = stored || 'light dark';
  }
}

function toggleTheme() {
  const systemScheme = prefersDarkQuery?.matches ? 'dark' : 'light';
  const currentScheme = getStoredColorScheme() || systemScheme;
  const targetScheme = currentScheme === 'dark' ? 'light' : 'dark';
  if (targetScheme === systemScheme) {
    try {
      localStorage.removeItem('color-scheme');
      localStorage.removeItem('theme');
    } catch {}
    applyColorScheme(null);
  } else {
    prefStore.set('color-scheme', targetScheme);
    try { localStorage.removeItem('theme'); } catch {}
    applyColorScheme(targetScheme);
  }
}

applyColorScheme(getStoredColorScheme());
$('#theme').onclick = toggleTheme;
window.addEventListener('storage', e => {
  if (e.key === 'color-scheme' || e.key === 'theme') {
    applyColorScheme(getStoredColorScheme());
  }
});
const tick = () => {
  const clockEl = $('#clock');
  if (clockEl) clockEl.textContent = new Date().toLocaleTimeString([], { hour12: false });
};
setInterval(tick, 1000);
tick();

/* Precision Ledger Rail Collapse (228px <-> 72px) */
const rail = m => {
  $('#app').classList.toggle('min', m);
  document.documentElement.classList.toggle('min-rail', m);
  prefStore.set('rail-min', m);
  const btn = $('#sidebar-toggle');
  if (btn) {
    btn.setAttribute('aria-expanded', String(!m));
    const tip = m ? 'Expand sidebar (Ctrl+B)' : 'Collapse sidebar (Ctrl+B)';
    btn.setAttribute('title', tip);
    btn.setAttribute('aria-label', m ? 'Expand sidebar' : 'Collapse sidebar');
    btn.innerHTML = ic(m ? 'panelOpen' : 'panelClose', 16);
  }
};
const toggleRail = () => rail(!$('#app').classList.contains('min'));
rail(prefStore.get('rail-min') === 'true' || (prefStore.get('rail-min') === null && innerWidth < 1024));

const sToggle = $('#sidebar-toggle');
if (sToggle) sToggle.onclick = e => { e.stopPropagation(); toggleRail(); };
const bBrand = $('.brand');
if (bBrand) bBrand.onclick = () => appStore.setView('dashboard');

/* Shell Status, Disk Gauge & Sync Banner (Single Source of Truth) */
const gaugeEl = $('#gauge');
if (gaugeEl) gaugeEl.innerHTML = '<i></i>'.repeat(40);

function renderConnection(ok) {
  const p = $('#pill');
  if (p) {
    p.classList.toggle('off', !ok);
    if (!ok) p.classList.remove('live');
  }
  const curPort = location.port || '19201';
  const offBanner = $('#offline-banner');
  if (offBanner) offBanner.hidden = ok;
  if ($('#offline-title')) $('#offline-title').textContent = `App offline · localhost:${curPort} unreachable`;
  if ($('#rf-port')) {
    $('#rf-port').textContent = ':' + curPort;
    if ($('#rf-port-c')) $('#rf-port-c').textContent = ':' + curPort;
  }
  if (!ok) {
    const pt = $('#pill-t');
    if (pt) pt.textContent = 'App offline';
    const stMain = $('#st-main');
    if (stMain) stMain.textContent = 'Offline';
    const stSub = $('#st-sub');
    if (stSub) stSub.textContent = `Cannot reach InstaVault on localhost:${curPort}. Reconnecting…`;
    const stDot = $('#st-dot');
    if (stDot) stDot.className = 'dot off';
    const dHost = $('#d-host');
    if (dHost) dHost.textContent = `Unreachable on localhost:${curPort}`;
    const navSyncDot = $('#nav-sync-dot');
    if (navSyncDot) navSyncDot.classList.remove('live');
    const riAct = $('[data-view="activity"]');
    if (riAct) riAct.setAttribute('title', 'Live activity (2)');
  } else {
    renderSyncBanner(appStore.getState().activeSync, appStore.getState().latestEvent);
  }
}

function renderSyncBanner(a, latest) {
  const isOffline = appStore.getState().online === false;
  const live = !isOffline && !!(a && a.isActive);
  const isPrep = live && a.stage === 'preparing';
  const p = $('#pill');
  if (p) {
    p.classList.toggle('off', isOffline);
    p.classList.toggle('live', live);
    const pt = $('#pill-t');
    if (pt) {
      if (isOffline) {
        pt.textContent = 'App offline';
      } else {
        pt.textContent = live
          ? (isPrep ? `Preparing ${a.username ? '@' + a.username : 'media'}…` : `Syncing @${a.username || 'unknown'}`)
          : 'Online · Idle';
      }
    }
  }
  const stDot = $('#st-dot');
  if (stDot) stDot.className = 'dot' + (live ? ' live' : isOffline ? ' off' : '');
  const stMain = $('#st-main');
  if (stMain) {
    stMain.textContent = isOffline
      ? 'Offline'
      : live
        ? (isPrep ? `Preparing ${a.username ? '@' + a.username : 'media'}…` : `Syncing @${a.username || 'unknown'}`)
        : 'Idle';
  }
  const navSyncDot = $('#nav-sync-dot');
  if (navSyncDot) navSyncDot.classList.toggle('live', live);
  const riAct = $('[data-view="activity"]');
  if (riAct) riAct.setAttribute('title', live ? `Live activity (2) · Syncing @${a.username || 'unknown'}` : 'Live activity (2)');
  const last = latest || (a && a.liveLogs && a.liveLogs.slice(-1)[0]);
  const stSub = $('#st-sub');
  if (stSub) {
    if (appStore.getState().online === false) {
      stSub.textContent = `Cannot reach InstaVault on localhost:${location.port || '19201'}. Reconnecting…`;
    } else {
      stSub.textContent = live
        ? (isPrep
            ? 'Fetching post metadata from Instagram…'
            : (last
                ? `${last.filename || last.shortcode}${last.size ? ` (${fmtBytes(last.size)})` : ''} — ${last.status === 'completed' ? 'saved' : last.status === 'skipped' ? 'duplicate skipped' : last.status === 'failed' ? 'failed to save' : last.status}`
                : 'Receiving media from browser extension…'))
        : 'Waiting for the extension. Open an Instagram profile to start saving.';
    }
  }
  const dHost = $('#d-host');
  if (dHost) {
    dHost.textContent = appStore.getState().online === false
      ? `Unreachable on localhost:${location.port || '19201'}`
      : live
        ? 'Syncing via extension'
        : 'Extension bridge ready';
  }
}

function renderStatsSummary({ stats, disk, activeSync }) {
  const num = n => (n || 0).toLocaleString();
  const compact = n => fmtCompact(n);
  if ($('#stat-total-dl')) $('#stat-total-dl').textContent = num(stats.totalDownloads);
  if ($('#stat-total-skipped')) $('#stat-total-skipped').textContent = num(stats.totalSkipped);
  if ($('#stat-unique-accounts')) $('#stat-unique-accounts').textContent = num(stats.uniqueAccounts);

  const curPort = location.port || '19201';
  if ($('#rf-ver') && stats.version) {
    const cleanVer = 'v' + String(stats.version).replace(/^v/i, '');
    $('#rf-ver').textContent = cleanVer;
    if ($('#rf-ver-c')) $('#rf-ver-c').textContent = cleanVer;
  }
  if ($('#rf-port')) {
    $('#rf-port').textContent = ':' + curPort;
    if ($('#rf-port-c')) $('#rf-port-c').textContent = ':' + curPort;
  }
  if ($('#settings-meta')) $('#settings-meta').textContent = 'SQLite Config';

  if (disk) {
    if ($('#disk-text')) $('#disk-text').textContent = `${fmtBytes(disk.used)} of ${fmtBytes(disk.total)}`;
    if ($('#disk-pct')) $('#disk-pct').textContent = `${disk.pct}% used`;
    if ($('#disk-free')) $('#disk-free').textContent = `${fmtBytes(disk.free)} free`;
    const gauge = $('#gauge');
    if (gauge) {
      const numF = Math.round(disk.pct / 100 * 40);
      [...gauge.children].forEach((c, i) => {
        const isF = i < numF;
        const tier = disk.pct >= 90 ? 'tier-er' : (disk.pct >= 75 ? 'tier-wn' : 'tier-ok');
        c.className = isF ? `f ${tier}` : '';
      });
      gauge.setAttribute('aria-label', `Vault storage ${disk.pct}% used`);
      gauge.setAttribute('aria-valuenow', String(disk.pct));
    }
    const warnEl = $('#disk-warn');
    if (warnEl) {
      warnEl.hidden = disk.pct < 75;
      if (disk.pct >= 90) { warnEl.textContent = 'Storage Critical (>90%)'; warnEl.className = 'warn er'; }
      else if (disk.pct >= 75) { warnEl.textContent = 'Storage Warning (>75%)'; warnEl.className = 'warn wn'; }
    }
  }

  renderSyncBanner(activeSync, null);
  if ($('#nav-badge-dl')) $('#nav-badge-dl').textContent = num(stats.totalDownloads);
  if ($('#nav-badge-dl-c')) $('#nav-badge-dl-c').textContent = compact(stats.totalDownloads);
  if ($('#nav-badge-gl')) $('#nav-badge-gl').textContent = num(stats.uniqueAccounts);
  if ($('#nav-badge-gl-c')) $('#nav-badge-gl-c').textContent = compact(stats.uniqueAccounts);
  const riDl = $('[data-view="downloads"]');
  if (riDl) riDl.setAttribute('title', `Saved — ${num(stats.totalDownloads)} (3)`);
  const riGl = $('[data-view="gallery"]');
  if (riGl) riGl.setAttribute('title', `Gallery — ${num(stats.uniqueAccounts)} profiles (4)`);

  if ($('#d-up')) $('#d-up').textContent = `UI open ${Math.floor((Date.now() - appStore.getState().startedAt) / 60000)}m`;
}

appStore.subscribe('connectionChanged', ({ online }) => renderConnection(online));
appStore.subscribe('statsUpdated', payload => renderStatsSummary(payload));
appStore.subscribe('syncEvent', ({ activeSync, latest }) => renderSyncBanner(activeSync, latest));
$('#offline-retry-btn')?.addEventListener('click', () => appStore.refreshStats());

/* Navigation via App Store */
appStore.subscribe('viewChanged', ({ view }) => {
  $$('.view').forEach(e => e.classList.toggle('on', e.dataset.viewPanel === view || e.id === 'view-' + view || e.id === view));
  $$('.ri[data-view]').forEach(b => b.dataset.view === view ? b.setAttribute('aria-current', 'page') : b.removeAttribute('aria-current'));
  if ($('#view-h1')) $('#view-h1').textContent = NAMES[view] || 'Overview';
  if ($('#sb-status')) $('#sb-status').textContent = VIEW_STATUS[view] || 'Local vault ready';
  if (location.hash !== '#' + view) history.replaceState(null, '', '#' + view);
  if (view === 'dashboard' || view === 'activity') appStore.refreshStats();
  window.scrollTo(0, 0);
  document.documentElement.scrollTop = 0;
  document.body.scrollTop = 0;
  const ws = $('.workspace');
  if (ws) ws.scrollTop = 0;
  $('#main').scrollTop = 0;
});

document.addEventListener('click', e => {
  const t = e.target.closest('[data-view]');
  if (t) appStore.setView(t.dataset.view);
});
addEventListener('hashchange', () => appStore.setView(location.hash.slice(1)));

/* Initialize Views */
const activityView = initActivityView({ store: appStore });
const downloadsView = initDownloadsView({ client: daemonClient, store: appStore });
const galleryView = initGalleryView({ client: daemonClient, store: appStore });
const settingsView = initSettingsView({ client: daemonClient, store: appStore });

const prefetchGalleryOnIntent = e => {
  const t = e.target.closest('[data-view="gallery"]');
  if (t) galleryView.prefetchGallery();
};
document.addEventListener('pointerover', prefetchGalleryOnIntent);
document.addEventListener('focusin', prefetchGalleryOnIntent);

/* Daemon Refresh on Topbar Pill Click */
const refreshAll = async () => {
  galleryView.invalidateCache();
  const tasks = [
    appStore.refreshStats({ forceAccounts: true }),
    downloadsView.loadDownloads(),
    downloadsView.loadSkipped(),
  ];
  if (appStore.getState().activeView === 'gallery') {
    tasks.push(galleryView.loadGallery({ force: true }));
  } else {
    tasks.push(galleryView.prefetchGallery());
  }
  const [ok] = await Promise.all(tasks);
  if (!ok) throw new Error('Daemon offline');
};
const pill = $('#pill');
if (pill) {
  pill.onclick = async () => {
    if (pill.classList.contains('refreshing')) return;
    pill.classList.add('refreshing');
    try { await refreshAll(); toast('Status and vault stats refreshed', 'success'); }
    catch { toast('Could not reach local app', 'error'); }
    finally { setTimeout(() => pill.classList.remove('refreshing'), 600); }
  };
}

/* Global Keyboard Navigation */
document.addEventListener('keydown', e => {
  if (activityView.handleKeydown(e)) return;
  if (galleryView.handleKeydown(e)) return;
  const mod = e.ctrlKey || e.metaKey;
  const k = e.key.toLowerCase();
  if (mod && k === 'b') { e.preventDefault(); toggleRail(); return; }
  if (!mod && !e.altKey && /^[1-5]$/.test(e.key) && !/INPUT|SELECT|TEXTAREA/.test(document.activeElement?.tagName || '')) {
    appStore.setView(VIEWS[+e.key - 1]);
  }
});

/* Boot */
galleryView.applyGalleryLayout();
galleryView.applySortSetting();
const initHash = location.hash ? location.hash.slice(1) : '';
const startView = initHash === 'skipped' ? 'downloads' : (VIEWS.includes(initHash) ? initHash : 'dashboard');
appStore.setView(startView, { force: true });
if (startView !== 'dashboard' && startView !== 'activity') {
  appStore.refreshStats();
}
if (initHash === 'skipped') downloadsView.tabs(true);
settingsView.loadSettings();

const wsEl = $('.workspace');
if (wsEl) wsEl.addEventListener('scroll', () => { if (wsEl.scrollTop !== 0) wsEl.scrollTop = 0; });
window.scrollTo(0, 0);
document.documentElement.scrollTop = 0;
document.body.scrollTop = 0;
appStore.startRealtimeSync();
if (startView !== 'gallery') {
  setTimeout(() => galleryView.prefetchGallery(), 50);
}
