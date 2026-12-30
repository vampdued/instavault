/**
 * InstaVault Toolbar Popup Controller
 * Manages live daemon telemetry, connection health checks, theme state, and tab navigation
 * backed by the unified InstaVaultDaemonClient.
 */

(function () {
  'use strict';

  const POLL_INTERVAL_MS = 3000;
  const FETCH_TIMEOUT_MS = 2500;

  const daemon = window.InstaVaultDaemonClient.createDaemonClient({
    defaultTimeoutMs: FETCH_TIMEOUT_MS,
  });

  // DOM Elements
  const vaultPopup = document.getElementById('app');
  const daemonStatus = document.getElementById('daemonStatus');
  const statusText = document.getElementById('statusText');
  const themeToggleBtn = document.getElementById('themeToggleBtn');
  const onlineView = document.getElementById('onlineView');
  const offlineView = document.getElementById('offlineView');
  const activeSyncCard = document.getElementById('activeSyncCard');
  const activeSyncLabel = document.getElementById('activeSyncLabel');
  const extUpdateBanner = document.getElementById('extUpdateBanner');

  // Telemetry Elements
  const statTotalDownloads = document.getElementById('statTotalDownloads');
  const statUniqueAccounts = document.getElementById('statUniqueAccounts');
  const statTotalSkipped = document.getElementById('statTotalSkipped');
  const storageUsageRatio = document.getElementById('storageUsageRatio');
  const storageProgressBar = document.getElementById('storageProgressBar');
  const storageFreeText = document.getElementById('storageFreeText');
  const footerDir = document.getElementById('footerDir');

  // Action Buttons & Config
  const btnOpenVault = document.getElementById('btnOpenVault');
  const btnVaultPort = document.getElementById('btnVaultPort');
  const offlineHostDisplay = document.getElementById('offlineHostDisplay');
  const serverAddressDisplay = document.getElementById('serverAddressDisplay');
  const btnLaunchInstagram = document.getElementById('btnLaunchInstagram');
  const btnLaunchInstagramOffline = document.getElementById('btnLaunchInstagramOffline');
  const btnOpenSkipped = document.getElementById('btnOpenSkipped');
  const btnOpenSettings = document.getElementById('btnOpenSettings');
  const btnChangeServer = document.getElementById('btnChangeServer');
  const btnChangeServerOffline = document.getElementById('btnChangeServerOffline');
  const btnRetryConnection = document.getElementById('btnRetryConnection');

  const serverEditorForm = document.getElementById('serverEditorForm');
  const serverUrlInput = document.getElementById('serverUrlInput');
  const serverUrlError = document.getElementById('serverUrlError');
  const btnCancelServer = document.getElementById('btnCancelServer');

  let pollTimer = null;
  let isChecking = false;
  let lastEditorOpener = null;

  function renderSyncBanner(sync) {
    if (!activeSyncCard) return;
    if (sync && sync.isActive) {
      activeSyncCard.classList.remove('hidden');
      const action = sync.stage === 'preparing' ? 'Preparing Media' : 'Saving Posts';
      const target = sync.username ? `@${sync.username}` : 'In progress…';
      if (activeSyncLabel) {
        activeSyncLabel.textContent = `${action} · ${target}`;
      }
    } else {
      activeSyncCard.classList.add('hidden');
    }
  }

  function connectSSE() {
    daemon.connectEvents({
      onSync(data) {
        if (data && data.activeSync) {
          renderSyncBanner(data.activeSync);
        }
        if (data && data.latest && (data.latest.status === 'completed' || data.latest.status === 'skipped')) {
          checkDaemon();
        }
      },
    });
  }

  function validateServerUrl(raw) {
    const trimmed = String(raw || '').trim();
    if (!trimmed) {
      return { ok: false, error: 'Enter an http:// or https:// app URL (e.g. http://localhost:19201).' };
    }
    const hasScheme =
      /^[a-zA-Z][a-zA-Z\d+\-.]*:\/\//.test(trimmed) ||
      /^(javascript|data|mailto|file|blob|about|vbscript):/i.test(trimmed);
    const candidate = hasScheme ? trimmed : `http://${trimmed}`;
    let parsed;
    try {
      parsed = new URL(candidate);
    } catch (_) {
      return { ok: false, error: 'Enter a valid URL such as http://localhost:19201.' };
    }
    if (parsed.protocol !== 'http:' && parsed.protocol !== 'https:') {
      return { ok: false, error: 'Only http:// and https:// URLs are supported (default :19201).' };
    }
    if (!parsed.hostname) {
      return { ok: false, error: 'Include a host name (e.g. http://localhost:19201).' };
    }
    return { ok: true, url: parsed.origin + parsed.pathname.replace(/\/+$/, '') };
  }

  function setServerUrlError(message) {
    if (serverUrlError) {
      if (message) {
        serverUrlError.textContent = message;
        serverUrlError.classList.remove('hidden');
      } else {
        serverUrlError.textContent = '';
        serverUrlError.classList.add('hidden');
      }
    }
    if (serverUrlInput) {
      if (message) {
        serverUrlInput.setAttribute('aria-invalid', 'true');
        serverUrlInput.setAttribute('aria-describedby', 'serverEditorHint serverUrlError');
      } else {
        serverUrlInput.removeAttribute('aria-invalid');
        serverUrlInput.setAttribute('aria-describedby', 'serverEditorHint');
      }
    }
  }

  function updateServerDisplay() {
    const baseUrl = daemon.getCachedBaseUrl();
    let portText = '';
    let hostText = baseUrl || 'localhost:19201';
    try {
      const u = new URL(baseUrl);
      portText = u.port ? `:${u.port}` : u.protocol === 'https:' ? ':443' : ':80';
      hostText = u.host || 'localhost:19201';
    } catch (_) {
      portText = '';
    }
    if (btnVaultPort) {
      btnVaultPort.textContent = portText;
      btnVaultPort.classList.toggle('hidden', !portText);
    }
    if (offlineHostDisplay) offlineHostDisplay.textContent = hostText;
    if (serverAddressDisplay) serverAddressDisplay.textContent = hostText;
  }

  function setEditorExpanded(expanded) {
    if (vaultPopup) {
      vaultPopup.classList.toggle('is-editing-server', expanded);
    }
    if (btnChangeServer) {
      btnChangeServer.setAttribute('aria-expanded', String(expanded));
      btnChangeServer.classList.toggle('is-active', expanded);
    }
    if (btnChangeServerOffline) {
      btnChangeServerOffline.setAttribute('aria-expanded', String(expanded));
    }
  }

  function isElementVisible(el) {
    return Boolean(el && el.isConnected && !el.closest('.hidden'));
  }

  function openServerEditor(opener) {
    if (!serverEditorForm || !serverUrlInput) return;
    lastEditorOpener = opener || null;
    serverUrlInput.value = daemon.getCachedBaseUrl();
    setServerUrlError('');
    serverEditorForm.classList.remove('hidden');
    setEditorExpanded(true);
    serverUrlInput.focus();
    serverUrlInput.select();
  }

  function closeServerEditor(restoreFocus = false) {
    if (!serverEditorForm) return;
    const wasOpen = !serverEditorForm.classList.contains('hidden');
    serverEditorForm.classList.add('hidden');
    setServerUrlError('');
    setEditorExpanded(false);
    if (restoreFocus && wasOpen) {
      const target = isElementVisible(lastEditorOpener)
        ? lastEditorOpener
        : isElementVisible(btnChangeServerOffline)
          ? btnChangeServerOffline
          : isElementVisible(btnChangeServer)
            ? btnChangeServer
            : null;
      if (target && typeof target.focus === 'function') {
        target.focus();
      }
    }
    lastEditorOpener = null;
  }

  async function saveServerUrl(e) {
    if (e) e.preventDefault();
    if (!serverUrlInput) return;
    const check = validateServerUrl(serverUrlInput.value);
    if (!check.ok) {
      setServerUrlError(check.error);
      serverUrlInput.focus();
      return;
    }
    closeServerEditor(true);
    await daemon.setBaseUrl(check.url);
    updateServerDisplay();
    setStatus('checking', 'Checking…');
    checkDaemon();
  }

  // =========================================================================
  // Helper: Open Tab in Chrome
  // =========================================================================
  function openUrl(url) {
    if (typeof chrome !== 'undefined' && chrome.tabs && chrome.tabs.create) {
      chrome.tabs.create({ url });
    } else {
      window.open(url, '_blank');
    }
  }

  // =========================================================================
  // Theme Manager (syncs <meta name="color-scheme">)
  // =========================================================================
  const colorSchemeMeta = document.querySelector('meta[name="color-scheme"]');
  const prefersDarkQuery = window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)');

  function getStoredColorScheme() {
    try {
      const cs = localStorage.getItem('color-scheme');
      if (cs === 'light' || cs === 'dark') return cs;
      const legacy = localStorage.getItem('instavault_theme');
      if (legacy === 'light' || legacy === 'dark') return legacy;
    } catch (_) {}
    return null;
  }

  function isCurrentThemeLight() {
    const stored = getStoredColorScheme();
    if (stored) return stored === 'light';
    return prefersDarkQuery ? !prefersDarkQuery.matches : false;
  }

  function updateThemeButtonTitle() {
    if (!themeToggleBtn) return;
    const isLight = isCurrentThemeLight();
    themeToggleBtn.setAttribute(
      'title',
      isLight ? 'Switch to dark theme' : 'Switch to light theme',
    );
  }

  function applyTheme(theme) {
    if (colorSchemeMeta) {
      colorSchemeMeta.content = theme === 'light' || theme === 'dark' ? theme : 'light dark';
    }
    updateThemeButtonTitle();
  }

  function initTheme() {
    const localScheme = getStoredColorScheme();
    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      chrome.storage.local.get(['colorScheme', 'theme'], function (result) {
        const stored = (result && (result.colorScheme === 'light' || result.colorScheme === 'dark'))
          ? result.colorScheme
          : (result && (result.theme === 'light' || result.theme === 'dark'))
            ? result.theme
            : localScheme;
        applyTheme(stored);
      });
    } else {
      applyTheme(localScheme);
    }

    if (prefersDarkQuery && typeof prefersDarkQuery.addEventListener === 'function') {
      prefersDarkQuery.addEventListener('change', () => {
        if (!getStoredColorScheme()) {
          updateThemeButtonTitle();
        }
      });
    }

    window.addEventListener('storage', (e) => {
      if (e.key === 'color-scheme' || e.key === 'instavault_theme') {
        applyTheme(getStoredColorScheme());
      }
    });
  }

  function toggleTheme() {
    const systemScheme = prefersDarkQuery && prefersDarkQuery.matches ? 'dark' : 'light';
    const currentScheme = getStoredColorScheme() || systemScheme;
    const targetScheme = currentScheme === 'dark' ? 'light' : 'dark';
    const nextStored = targetScheme === systemScheme ? null : targetScheme;

    applyTheme(nextStored);

    try {
      if (nextStored) {
        localStorage.setItem('color-scheme', nextStored);
      } else {
        localStorage.removeItem('color-scheme');
      }
      localStorage.removeItem('instavault_theme');
    } catch (_) {}

    if (typeof chrome !== 'undefined' && chrome.storage && chrome.storage.local) {
      if (nextStored) {
        chrome.storage.local.set({ colorScheme: nextStored });
        chrome.storage.local.remove('theme');
      } else {
        chrome.storage.local.remove(['colorScheme', 'theme']);
      }
    }
  }

  // =========================================================================
  // Formatters
  // =========================================================================
  function formatNumber(num) {
    if (num === null || num === undefined || isNaN(num)) return '0';
    return Number(num).toLocaleString();
  }

  function formatBytes(bytes) {
    if (!bytes || bytes <= 0) return '0 B';
    const units = ['B', 'KB', 'MB', 'GB', 'TB'];
    const i = Math.min(units.length - 1, Math.floor(Math.log(bytes) / Math.log(1024)));
    return (bytes / Math.pow(1024, i)).toFixed(1) + ' ' + units[i];
  }

  // =========================================================================
  // Telemetry Fetcher & Renderer
  // =========================================================================
  function setStatus(state, message) {
    if (!daemonStatus) return;
    daemonStatus.classList.remove('status-online', 'status-offline', 'status-checking');
    if (state === 'online') {
      daemonStatus.classList.add('status-online');
      if (statusText) statusText.textContent = message || 'Online';
    } else if (state === 'offline') {
      daemonStatus.classList.add('status-offline');
      if (statusText) statusText.textContent = message || 'Offline';
    } else {
      daemonStatus.classList.add('status-checking');
      if (statusText) statusText.textContent = message || 'Checking…';
    }
  }

  async function checkDaemon() {
    if (isChecking) return;
    isChecking = true;

    try {
      const result = await daemon.pollHealth({ timeoutMs: FETCH_TIMEOUT_MS });
      if (result.online) {
        renderOnline(result.stats || {}, result.settings || null);
        connectSSE();
      } else {
        console.warn('[InstaVault HUD] Daemon unreachable:', result.error);
        daemon.closeEvents();
        renderOffline();
      }
    } finally {
      isChecking = false;
    }
  }

  function renderOnline(stats, settings) {
    setStatus('online', 'Online');

    if (onlineView) onlineView.classList.remove('hidden');
    if (offlineView) offlineView.classList.add('hidden');

    if (statTotalDownloads) statTotalDownloads.textContent = formatNumber(stats.totalDownloads);
    if (statUniqueAccounts) statUniqueAccounts.textContent = formatNumber(stats.uniqueAccounts);
    if (statTotalSkipped) statTotalSkipped.textContent = formatNumber(stats.totalSkipped);

    if (extUpdateBanner) {
      let extVer = '1.0.0';
      if (typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getManifest) {
        extVer = chrome.runtime.getManifest().version || '1.0.0';
      }
      if (stats.minExtensionVersion && daemon.isVersionOutdated(extVer, stats.minExtensionVersion)) {
        extUpdateBanner.classList.remove('hidden');
      } else {
        extUpdateBanner.classList.add('hidden');
      }
    }

    renderSyncBanner(stats.activeSync);

    if (stats.diskTotal && stats.diskTotal > 0) {
      const total = stats.diskTotal;
      const free = Math.max(0, Math.min(total, stats.diskFree || 0));
      const used = Math.max(0, total - free);
      const exactPercent = Math.min(100, Math.max(0, (used / total) * 100));

      if (storageUsageRatio) storageUsageRatio.textContent = `${formatBytes(used)} / ${formatBytes(total)}`;
      if (storageProgressBar) {
        storageProgressBar.value = exactPercent;
        storageProgressBar.setAttribute('aria-valuenow', String(Math.round(exactPercent)));
      }
      if (storageFreeText) storageFreeText.textContent = `${formatBytes(free)} free`;
    } else {
      if (storageUsageRatio) storageUsageRatio.textContent = '-- / --';
      if (storageProgressBar) {
        storageProgressBar.value = 0;
        storageProgressBar.setAttribute('aria-valuenow', '0');
      }
      if (storageFreeText) storageFreeText.textContent = 'Storage telemetry unavailable';
    }

    if (footerDir) {
      if (settings && settings.baseDir) {
        footerDir.textContent = settings.baseDir;
        footerDir.title = `Vault Storage: ${settings.baseDir}`;
      } else {
        footerDir.textContent = 'Default folder';
      }
    }
  }

  function renderOffline() {
    setStatus('offline', 'Offline');

    if (onlineView) onlineView.classList.add('hidden');
    if (offlineView) offlineView.classList.remove('hidden');
    if (activeSyncCard) activeSyncCard.classList.add('hidden');
    if (extUpdateBanner) extUpdateBanner.classList.add('hidden');

    if (footerDir) footerDir.textContent = 'App offline';
  }

  // =========================================================================
  // Event Bindings
  // =========================================================================
  function bindEvents() {
    if (themeToggleBtn) themeToggleBtn.addEventListener('click', toggleTheme);

    if (btnOpenVault) btnOpenVault.addEventListener('click', () => openUrl(daemon.buildDashboardUrl()));
    if (btnLaunchInstagram) btnLaunchInstagram.addEventListener('click', () => openUrl('https://www.instagram.com'));
    if (btnLaunchInstagramOffline) btnLaunchInstagramOffline.addEventListener('click', () => openUrl('https://www.instagram.com'));

    if (btnOpenSkipped) btnOpenSkipped.addEventListener('click', () => openUrl(daemon.buildDashboardUrl('#skipped')));
    if (btnOpenSettings) btnOpenSettings.addEventListener('click', () => openUrl(daemon.buildDashboardUrl('#settings')));

    if (btnChangeServer) {
      btnChangeServer.addEventListener('click', () => {
        if (serverEditorForm && !serverEditorForm.classList.contains('hidden')) {
          closeServerEditor(true);
        } else {
          openServerEditor(btnChangeServer);
        }
      });
    }
    if (btnChangeServerOffline) {
      btnChangeServerOffline.addEventListener('click', () => {
        if (serverEditorForm && !serverEditorForm.classList.contains('hidden')) {
          closeServerEditor(true);
        } else {
          openServerEditor(btnChangeServerOffline);
        }
      });
    }

    if (serverUrlInput) {
      serverUrlInput.addEventListener('input', () => {
        if (serverUrlInput.getAttribute('aria-invalid') === 'true') {
          setServerUrlError('');
        }
      });
    }
    if (serverEditorForm) {
      serverEditorForm.addEventListener('submit', saveServerUrl);
      serverEditorForm.addEventListener('keydown', (e) => {
        if (e.key === 'Escape') {
          e.preventDefault();
          closeServerEditor(true);
        }
      });
    }
    if (btnCancelServer) btnCancelServer.addEventListener('click', () => closeServerEditor(true));

    if (btnRetryConnection) {
      btnRetryConnection.addEventListener('click', () => {
        setStatus('checking', 'Checking…');
        checkDaemon();
      });
    }
  }

  // =========================================================================
  // Initialization
  // =========================================================================
  document.addEventListener('DOMContentLoaded', async () => {
    try {
      initTheme();
    } catch (e) {
      console.warn('[InstaVault HUD] initTheme error:', e);
    }

    try {
      bindEvents();
    } catch (e) {
      console.error('[InstaVault HUD] bindEvents error:', e);
    }

    try {
      const footerVer = document.getElementById('footerVer');
      if (footerVer && typeof chrome !== 'undefined' && chrome.runtime && chrome.runtime.getManifest) {
        const v = chrome.runtime.getManifest().version;
        if (v) footerVer.textContent = `v${v}`;
      }
    } catch (e) {
      console.warn('[InstaVault HUD] manifest version error:', e);
    }

    await daemon.getBaseUrl();
    updateServerDisplay();
    checkDaemon();

    pollTimer = setInterval(checkDaemon, POLL_INTERVAL_MS);
  });

  window.addEventListener('pagehide', () => {
    if (pollTimer) clearInterval(pollTimer);
    daemon.closeEvents();
  });
})();
