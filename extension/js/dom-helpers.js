/**
 * InstaVault Pure DOM & Theme Helpers
 * Small, testable helpers shared by app.js to stay resilient against
 * Instagram Web DOM/sidebar redesigns (e.g. PolarisNavigationSimple).
 */
(function (root) {
  'use strict';

  const SHORTCODE_FROM_HREF_RE = /\/(?:p|reel)\/([^/?#]+)/;

  /**
   * Extracts a post or reel shortcode from any Instagram href, including
   * username-prefixed URLs (/<username>/reel/<shortcode>/) and URLs
   * without a trailing slash or with query/hash parameters.
   * @param {string} href
   * @returns {string|null}
   */
  function extractShortcodeFromHref(href) {
    if (typeof href !== 'string' || !href) return null;
    const match = href.match(SHORTCODE_FROM_HREF_RE);
    return match && match[1] ? match[1] : null;
  }

  /**
   * Computes dark-mode state from explicit signals (pure, DOM-optional).
   * Supports Instagram's `__fb-dark-mode` class in addition to legacy flags.
   */
  function detectDarkTheme(signals = {}) {
    const htmlClasses = Array.isArray(signals.htmlClasses) ? signals.htmlClasses : [];
    const bodyClasses = Array.isArray(signals.bodyClasses) ? signals.bodyClasses : [];

    if (
      htmlClasses.includes('__fb-dark-mode') ||
      bodyClasses.includes('__fb-dark-mode') ||
      htmlClasses.includes('dark') ||
      bodyClasses.includes('dark')
    ) {
      return true;
    }
    if (signals.dataTheme === 'dark') return true;
    if (htmlClasses.includes('_a83e') || bodyClasses.includes('_a83e')) return true;
    if (signals.storedTheme === 'dark') return true;

    if (typeof signals.bgColor === 'string' && signals.bgColor) {
      const normalized = signals.bgColor.trim().toLowerCase();
      if (normalized !== 'transparent') {
        const m = normalized.match(
          /^rgba?\(\s*([\d.]+)[,\s]+([\d.]+)[,\s]+([\d.]+)(?:[,/\s]+([\d.]+))?\s*\)$/,
        );
        if (m) {
          const alpha = m[4] !== undefined ? parseFloat(m[4]) : 1;
          if (alpha > 0) {
            const lum = 0.299 * +m[1] + 0.587 * +m[2] + 0.114 * +m[3];
            return lum < 128;
          }
        }
      }
    }

    if (signals.prefersDark) return true;
    return false;
  }

  /**
   * Idempotently ensures the floating InstaVault launcher dock is mounted on
   * document.body (completely decoupled from Instagram's internal sidebar tree).
   */
  function ensureLauncherMounted(doc, createDock, dockSelector = '.iv-launcher-dock') {
    if (!doc || typeof doc.querySelector !== 'function' || typeof createDock !== 'function') {
      return null;
    }
    const existing = doc.querySelector(dockSelector);
    if (existing && existing.isConnected !== false) {
      return existing;
    }
    const host = doc.body || doc.documentElement;
    if (!host || typeof host.appendChild !== 'function') return null;
    const dock = createDock();
    if (!dock) return null;
    host.appendChild(dock);
    return dock;
  }

  const api = {
    SHORTCODE_FROM_HREF_RE,
    extractShortcodeFromHref,
    detectDarkTheme,
    ensureLauncherMounted,
  };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  }
  if (root) {
    root.InstaVaultDomHelpers = api;
  }
})(typeof globalThis !== 'undefined' ? globalThis : typeof window !== 'undefined' ? window : this);
