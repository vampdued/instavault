import { $, $$, esc, ic, store as prefStore, fmtBytes, fmtDate, isVid, pl, toast, confirmModal, busy, triggerBlobDownload } from '../utils.js';

export const GALLERY_DENSITY_CONFIG = {
  compact: { minColWidth: 150, gap: 10 },
  standard: { minColWidth: 220, gap: 14 },
  large: { minColWidth: 320, gap: 20 },
};

const DEFAULT_ASPECT_RATIO = 4 / 5;
const MASONRY_MAX_MEDIA_HEIGHT = 760;
const MASONRY_CAPTION_HEIGHT = 28;
const ALL_SCOPE_KEY = '__all__';

const normalizeRelPath = rel => String(rel || '').replace(/\\/g, '/').replace(/^\/+/, '');

const slideNo = (fn, sc) => {
  const m = (sc || '').match(/_([1-9]\d?)$/);
  if (m) return +m[1];
  const n = parseInt(String(fn).replace(/\.[^.]+$/, '').split('_').pop(), 10);
  return !isNaN(n) && n < 100 ? n : 1;
};

const baseKey = it => {
  const sc = (it.shortcode || '').trim();
  if (!sc) return it.filename || 'unknown';
  const m = sc.match(/^(.+)_([1-9]\d?)$/);
  return m ? m[1] : sc;
};

export function groupPosts(items) {
  const map = {};
  items.forEach(it => {
    const k = baseKey(it);
    const p = map[k] ||= { shortcode: k, username: it.username, downloadedAt: it.downloadedAt, items: [] };
    p.items.push(it);
    if (new Date(it.downloadedAt) > new Date(p.downloadedAt)) p.downloadedAt = it.downloadedAt;
  });
  return Object.values(map).map(p => {
    p.items.sort((a, b) => slideNo(a.filename, a.shortcode) - slideNo(b.filename, b.shortcode) || a.filename.localeCompare(b.filename));
    p.fileSize = p.items.reduce((s, i) => s + i.fileSize, 0);
    return p;
  });
}

export function computeMasonryColumnCount(containerWidth, density = 'standard') {
  const cfg = GALLERY_DENSITY_CONFIG[density] || GALLERY_DENSITY_CONFIG.standard;
  const width = Number(containerWidth) || 0;
  if (width <= 0) return 1;
  return Math.max(1, Math.floor((width + cfg.gap) / (cfg.minColWidth + cfg.gap)));
}

export function estimateMasonryCardHeight(colWidth, ratio) {
  const safeWidth = Math.max(120, Number(colWidth) || 220);
  const safeRatio = ratio > 0 ? ratio : DEFAULT_ASPECT_RATIO;
  const mediaHeight = Math.min(MASONRY_MAX_MEDIA_HEIGHT, safeWidth / safeRatio);
  return mediaHeight + MASONRY_CAPTION_HEIGHT;
}

export function distributeMasonryColumns(items, colCount, getEstimatedHeight, initialHeights = null) {
  const count = Math.max(1, Number(colCount) || 1);
  const heights = Array.isArray(initialHeights) && initialHeights.length === count
    ? [...initialHeights]
    : new Array(count).fill(0);
  const columns = Array.from({ length: count }, () => []);

  for (let i = 0; i < items.length; i++) {
    let bestCol = 0;
    for (let c = 1; c < count; c++) {
      if (heights[c] < heights[bestCol] - 0.5) {
        bestCol = c;
      }
    }
    const item = items[i];
    columns[bestCol].push({ item, index: i });
    const h = Number(getEstimatedHeight(item, i));
    heights[bestCol] += h > 0 ? h : estimateMasonryCardHeight(220, DEFAULT_ASPECT_RATIO);
  }

  return { columns, heights };
}

export function shouldRebalanceMasonry(
  heights,
  { threshold = 260, isHovering = false, isLightboxOpen = false, isAppending = false } = {},
) {
  if (isHovering || isLightboxOpen || isAppending) {
    return { rebalance: false, deferred: true, skew: 0 };
  }
  if (!Array.isArray(heights) || heights.length <= 1) {
    return { rebalance: false, deferred: false, skew: 0 };
  }
  if (heights.every(h => !(h > 0))) {
    return { rebalance: false, deferred: false, skew: 0 };
  }
  const skew = Math.max(...heights) - Math.min(...heights);
  return { rebalance: skew > threshold, deferred: false, skew };
}

export function createAspectRatioCache({
  storage = (() => {
    try { return globalThis.localStorage || null; } catch { return null; }
  })(),
  storageKey = 'iv-gl-aspect-v1',
  maxEntries = 600,
} = {}) {
  const map = new Map();

  function loadInitial() {
    if (!storage || typeof storage.getItem !== 'function') return;
    try {
      const raw = storage.getItem(storageKey);
      if (!raw) return;
      const parsed = JSON.parse(raw);
      if (!Array.isArray(parsed)) return;
      for (const entry of parsed) {
        if (!Array.isArray(entry) || entry.length < 3) continue;
        const [k, w, h] = entry;
        if (k && w > 0 && h > 0) {
          map.set(k, { w, h, ratio: w / h });
        }
      }
    } catch {}
  }

  let persistTimer = null;
  function schedulePersist() {
    if (!storage || typeof storage.setItem !== 'function') return;
    if (persistTimer !== null) return;
    persistTimer = setTimeout(() => {
      persistTimer = null;
      try {
        const entries = [];
        for (const [k, v] of map.entries()) {
          entries.push([k, v.w, v.h]);
        }
        storage.setItem(storageKey, JSON.stringify(entries.slice(-maxEntries)));
      } catch {}
    }, 300);
  }

  loadInitial();

  return {
    get(relPath) {
      const key = normalizeRelPath(relPath);
      if (!key) return null;
      const val = map.get(key) || null;
      if (val) {
        // Refresh insertion order for simple LRU eviction
        map.delete(key);
        map.set(key, val);
      }
      return val;
    },
    getRatio(relPath) {
      return this.get(relPath)?.ratio || 0;
    },
    getRatioString(relPath) {
      const entry = this.get(relPath);
      return entry ? `${entry.w} / ${entry.h}` : '';
    },
    set(relPath, width, height) {
      const key = normalizeRelPath(relPath);
      const w = Math.round(Number(width) || 0);
      const h = Math.round(Number(height) || 0);
      if (!key || w <= 0 || h <= 0) return false;
      const existing = map.get(key);
      if (existing && existing.w === w && existing.h === h) return false;
      map.delete(key);
      map.set(key, { w, h, ratio: w / h });
      while (map.size > maxEntries) {
        const oldestKey = map.keys().next().value;
        map.delete(oldestKey);
      }
      schedulePersist();
      return true;
    },
    get size() { return map.size; },
  };
}

function isAbortError(err) {
  return Boolean(
    err && (
      err.code === 'ABORTED' ||
      err.name === 'AbortError' ||
      err.cause?.name === 'AbortError'
    ),
  );
}

export function createGalleryLoader({
  client,
  limit = 200,
  AbortControllerImpl = globalThis.AbortController,
} = {}) {
  const scopes = new Map();
  let activeRequestSeq = 0;
  let activeAbortController = null;
  let inflightPrefetch = null;

  const scopeKeyFor = username => (username ? String(username) : ALL_SCOPE_KEY);

  function ensureScope(username) {
    const key = scopeKeyFor(username);
    if (!scopes.has(key)) {
      scopes.set(key, {
        key,
        username: username || null,
        raw: [],
        posts: [],
        page: 1,
        hasMore: false,
        loaded: false,
        dirty: true,
      });
    }
    return scopes.get(key);
  }

  function hydrateDerivedProfileScope(username) {
    if (!username) return null;
    const allScope = scopes.get(ALL_SCOPE_KEY);
    if (!allScope || !allScope.loaded || allScope.dirty || allScope.hasMore) return null;
    const scope = ensureScope(username);
    if (scope.loaded && !scope.dirty) return scope;
    scope.raw = allScope.raw.filter(it => it.username === username);
    scope.posts = groupPosts(scope.raw);
    scope.page = 1;
    scope.hasMore = false;
    scope.loaded = true;
    scope.dirty = false;
    return scope;
  }

  function getCachedPartialForUser(username) {
    if (!username) return [];
    const allScope = scopes.get(ALL_SCOPE_KEY);
    if (!allScope || !allScope.loaded) return [];
    return allScope.posts.filter(p => p.username === username);
  }

  async function prefetch() {
    const allScope = ensureScope(null);
    if (allScope.loaded && !allScope.dirty) {
      return { scope: allScope, fromCache: true };
    }
    if (inflightPrefetch) return inflightPrefetch;

    inflightPrefetch = (async () => {
      try {
        const batch = await client.listDownloads({ page: 1, limit });
        const list = Array.isArray(batch) ? batch : [];
        allScope.raw = list;
        allScope.posts = groupPosts(list);
        allScope.page = 1;
        allScope.hasMore = list.length >= limit;
        allScope.loaded = true;
        allScope.dirty = false;
        return { scope: allScope, fromCache: false };
      } finally {
        inflightPrefetch = null;
      }
    })();

    return inflightPrefetch;
  }

  async function loadScope(username, { append = false, force = false } = {}) {
    const targetUser = username || null;
    if (!append && !force) {
      const derived = hydrateDerivedProfileScope(targetUser);
      if (derived) {
        return { scope: derived, fromCache: true, stale: false, aborted: false };
      }
      const existing = ensureScope(targetUser);
      if (existing.loaded && !existing.dirty) {
        return { scope: existing, fromCache: true, stale: false, aborted: false };
      }
      if (!targetUser && inflightPrefetch) {
        const reqSeq = ++activeRequestSeq;
        if (activeAbortController) {
          activeAbortController.abort();
          activeAbortController = null;
        }
        try {
          const res = await inflightPrefetch;
          if (reqSeq !== activeRequestSeq) {
            return { scope: null, fromCache: false, stale: true, aborted: false };
          }
          return { ...res, stale: false, aborted: false };
        } catch (err) {
          if (reqSeq !== activeRequestSeq) {
            return { scope: null, fromCache: false, stale: true, aborted: false };
          }
          throw err;
        }
      }
    }

    const scope = ensureScope(targetUser);
    const nextPage = append ? scope.page + 1 : 1;
    const reqSeq = ++activeRequestSeq;
    if (activeAbortController) {
      activeAbortController.abort();
      activeAbortController = null;
    }

    const controller = typeof AbortControllerImpl === 'function' ? new AbortControllerImpl() : null;
    if (controller) activeAbortController = controller;

    try {
      const batch = await client.listDownloads({
        page: nextPage,
        limit,
        username: targetUser || '',
        signal: controller?.signal,
      });

      if (reqSeq !== activeRequestSeq) {
        return { scope: null, fromCache: false, stale: true, aborted: false };
      }

      const list = Array.isArray(batch) ? batch : [];
      scope.raw = append ? scope.raw.concat(list) : list;
      scope.posts = groupPosts(scope.raw);
      scope.page = nextPage;
      scope.hasMore = list.length >= limit;
      scope.loaded = true;
      scope.dirty = false;
      return { scope, fromCache: false, stale: false, aborted: false, appendedCount: list.length };
    } catch (err) {
      if (isAbortError(err) || reqSeq !== activeRequestSeq) {
        return { scope: null, fromCache: false, stale: true, aborted: true };
      }
      throw err;
    } finally {
      if (activeAbortController === controller) {
        activeAbortController = null;
      }
    }
  }

  function invalidateAll() {
    for (const scope of scopes.values()) {
      scope.dirty = true;
    }
  }

  function isReady(username) {
    const scope = scopes.get(scopeKeyFor(username));
    return Boolean(scope && scope.loaded && !scope.dirty);
  }

  function getScope(username) {
    return scopes.get(scopeKeyFor(username)) || null;
  }

  function cancelPending() {
    activeRequestSeq += 1;
    if (activeAbortController) {
      activeAbortController.abort();
      activeAbortController = null;
    }
  }

  return {
    prefetch,
    loadScope,
    invalidateAll,
    isReady,
    getScope,
    getAllScope: () => scopes.get(ALL_SCOPE_KEY) || null,
    getCachedPartialForUser,
    cancelPending,
  };
}

export function buildCardMediaMarkup(item, { username, isVideo, client, index }) {
  const mediaSrc = client.mediaUrl(item);
  const isAboveFold = index < 6;
  const isLcp = index === 0;
  const loadOpt = isAboveFold ? (isLcp ? 'fetchpriority="high"' : '') : 'loading="lazy" decoding="async"';

  if (isVideo) {
    const thumbSrc = typeof client.thumbUrl === 'function' ? client.thumbUrl(item) : '';
    if (thumbSrc) {
      return `<img class="vid-thumb" src="${esc(thumbSrc)}" data-video-src="${esc(mediaSrc)}" alt="Video by @${esc(username)}" ${loadOpt}>`;
    }
    return `<video class="vid-fallback" muted loop playsinline preload="none" data-src="${esc(mediaSrc)}#t=0.001"></video>`;
  }

  return `<img src="${esc(mediaSrc)}" alt="Post by @${esc(username)}" ${loadOpt}>`;
}

export function createVideoFallbackObserver({
  IntersectionObserverImpl = globalThis.IntersectionObserver,
  root = null,
  rootMargin = '200px',
} = {}) {
  function activate(vid) {
    if (!vid) return;
    const src = vid.dataset?.src;
    if (src && !vid.getAttribute('src')) {
      vid.preload = 'metadata';
      vid.setAttribute('src', src);
    }
  }

  if (typeof IntersectionObserverImpl !== 'function') {
    return {
      observe(vid) { activate(vid); },
      disconnect() {},
      activate,
    };
  }

  const observer = new IntersectionObserverImpl((entries, obs) => {
    for (const entry of entries) {
      if (entry.isIntersecting || entry.intersectionRatio > 0) {
        activate(entry.target);
        if (typeof obs?.unobserve === 'function') obs.unobserve(entry.target);
      }
    }
  }, { root, rootMargin });

  return {
    observe(vid) { observer.observe(vid); },
    disconnect() { observer.disconnect(); },
    activate,
  };
}

export function createInfiniteScrollObserver({
  IntersectionObserverImpl = globalThis.IntersectionObserver,
  root = null,
  rootMargin = '400px',
  onLoadMore,
} = {}) {
  if (typeof IntersectionObserverImpl !== 'function' || typeof onLoadMore !== 'function') {
    return {
      observe() {},
      refresh() {},
      disconnect() {},
    };
  }

  let targetEl = null;
  const observer = new IntersectionObserverImpl(entries => {
    for (const entry of entries) {
      if (entry.isIntersecting || entry.intersectionRatio > 0) {
        onLoadMore();
        break;
      }
    }
  }, { root, rootMargin });

  return {
    observe(el) {
      if (!el) return;
      if (targetEl && targetEl !== el) observer.unobserve(targetEl);
      targetEl = el;
      observer.observe(el);
    },
    refresh(el = targetEl) {
      if (!el) return;
      observer.unobserve(el);
      observer.observe(el);
    },
    disconnect() {
      observer.disconnect();
      targetEl = null;
    },
  };
}

export function initGalleryView({ client, store }) {
  let raw = [];
  let posts = [];
  let shown = [];
  let typeF = 'all';
  let galleryQuery = '';
  let dateRange = 'all';
  let sortBy = prefStore.get('gl-sort') || 'newest';
  let profileFilter = '';
  let cur = -1;
  let slide = 0;
  let inspectedIdx = -1;
  let inspectedShortcode = '';
  let inspectedSlide = 0;
  const glSelected = new Set();
  let lastFocus = null;
  let galleryDensity = prefStore.get('gl-density') || 'standard';
  let galleryMode = prefStore.get('gl-mode') || 'masonry';
  let activeHoverCard = null;
  let fallbackObserver = null;
  let lastMasonryColCount = 0;
  let masonryColHeights = [];
  let storiesSignature = '';
  let isAppending = false;
  let infiniteObserver = null;
  let rebalanceTimer = null;
  let rebalanceDeferred = false;
  const glLimit = 200;

  const aspectCache = createAspectRatioCache();
  const loader = createGalleryLoader({ client, limit: glLimit });

  function stopHoverVideo(card) {
    if (!card) return;
    card.classList.remove('playing');
    const hoverVid = card.querySelector('video.vid-hover');
    if (hoverVid) {
      hoverVid.pause();
      hoverVid.removeAttribute('src');
      hoverVid.load();
      hoverVid.remove();
    }
    const fallbackVid = card.querySelector('video.vid-fallback');
    if (fallbackVid) {
      fallbackVid.pause();
      try { fallbackVid.currentTime = 0; } catch {}
    }
  }

  function ensureFallbackObserver() {
    if (!fallbackObserver) {
      fallbackObserver = createVideoFallbackObserver({
        root: $('#mas')?.closest('.gm') || null,
      });
    }
    return fallbackObserver;
  }

  const getGalleryUser = () => store.getState().galleryUser;
  const isReelFile = f => isVid(f) && /(?:^|[_-])reel(?:[_.-]|$)/i.test(String(f || ''));
  const isReelItem = it => isReelFile(it.filename);
  const matchType = it => {
    if (typeF === 'all') return true;
    if (typeF === 'photo') return !isVid(it.filename);
    if (typeF === 'video') return isVid(it.filename);
    if (typeF === 'reel') return isReelFile(it.filename);
    return true;
  };
  const matchPostFilters = p => {
    const galleryUser = getGalleryUser();
    if (galleryUser !== null && p.username !== galleryUser) return false;
    if (typeF === 'carousel' && p.items.length <= 1) return false;
    if (typeF === 'reel' && !p.items.some(isReelItem)) return false;
    if ((typeF === 'photo' || typeF === 'video') && !p.items.some(matchType)) return false;
    if (dateRange !== 'all') {
      const ms = new Date(p.downloadedAt || 0).getTime();
      const windowMs = dateRange === '24h' ? 86400e3 : dateRange === '7d' ? 7 * 86400e3 : 30 * 86400e3;
      if (!ms || Date.now() - ms > windowMs) return false;
    }
    if (galleryQuery) {
      const q = galleryQuery;
      const hit =
        (p.username || '').toLowerCase().includes(q) ||
        `@${(p.username || '').toLowerCase()}`.includes(q) ||
        (p.shortcode || '').toLowerCase().includes(q) ||
        p.items.some(it => (it.filename || '').toLowerCase().includes(q));
      if (!hit) return false;
    }
    return true;
  };
  const isGalleryActive = () => store.getState().activeView === 'gallery';

  function applyGalleryLayout() {
    const mas = $('#mas');
    if (mas) {
      const switching = mas.classList.contains('is-switching');
      mas.className = `mas den-${galleryDensity} mode-${galleryMode}${switching ? ' is-switching' : ''}`;
    }
    document.documentElement.setAttribute('data-density', galleryDensity);
    document.documentElement.setAttribute('data-mode', galleryMode);
    $$('#gl-density .seg').forEach(b => {
      const on = b.dataset.d === galleryDensity;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    });
    $$('#gl-mode .seg').forEach(b => {
      const on = b.dataset.m === galleryMode;
      b.classList.toggle('on', on);
      b.setAttribute('aria-pressed', String(on));
    });
  }

  function closeProfileMenu() {
    const pop = $('#profile-popover');
    const trig = $('#profile-picker-btn');
    if (!pop) return;
    pop.hidden = true;
    pop.classList.remove('open');
    trig?.setAttribute('aria-expanded', 'false');
  }

  function closeDateMenu() {
    const menu = $('#date-menu');
    const trig = $('#date-trigger');
    if (!menu) return;
    menu.hidden = true;
    menu.classList.remove('open');
    trig?.setAttribute('aria-expanded', 'false');
  }

  function openDateMenu() {
    closeSortMenu();
    closeProfileMenu();
    const menu = $('#date-menu');
    const trig = $('#date-trigger');
    if (!menu) return;
    menu.hidden = false;
    menu.classList.add('open');
    trig?.setAttribute('aria-expanded', 'true');
    const activeItem = menu.querySelector('.dd-item.on') || menu.querySelector('.dd-item');
    activeItem?.focus();
  }

  function applyDateSetting() {
    const lbl = $('#date-label');
    const item = $$('#date-menu .dd-item').find(i => i.dataset.val === dateRange) || $('#date-menu .dd-item');
    if (!item) return;
    $$('#date-menu .dd-item').forEach(i => {
      const isSel = i === item;
      i.classList.toggle('on', isSel);
      i.setAttribute('aria-selected', String(isSel));
    });
    const text = item.querySelector('.dd-item-text');
    if (text && lbl) lbl.textContent = text.textContent;
  }

  function openProfileMenu() {
    closeSortMenu();
    closeDateMenu();
    const pop = $('#profile-popover');
    const trig = $('#profile-picker-btn');
    if (!pop) return;
    pop.hidden = false;
    pop.classList.add('open');
    trig?.setAttribute('aria-expanded', 'true');
    $('#profile-search')?.focus();
  }

  function updateActiveFiltersUI() {
    let n = 0;
    if (getGalleryUser() !== null) n++;
    if (typeF !== 'all') n++;
    if (dateRange !== 'all') n++;
    if (galleryQuery) n++;
    const wrap = $('#gl-active-filters');
    const chip = $('#gl-filter-count');
    if (wrap) wrap.hidden = n === 0;
    if (chip) chip.textContent = pl(n, 'filter');
  }

  function updateBatchBar() {
    const bar = $('#gl-batch-bar');
    const cnt = $('#gl-batch-count');
    if (cnt) cnt.textContent = `${glSelected.size.toLocaleString()} selected`;
    if (bar) bar.hidden = glSelected.size === 0;
  }

  function updateGalleryMeta() {
    const loadedCount = posts.length;
    const shownCount = shown.length;
    const fileCount = raw.length;
    if ($('#g-count')) {
      $('#g-count').textContent = shownCount === loadedCount
        ? `Showing ${shownCount.toLocaleString()} ${shownCount === 1 ? 'post' : 'posts'}`
        : `Showing ${shownCount.toLocaleString()} of ${loadedCount.toLocaleString()} loaded posts`;
    }
    if ($('#gl-foot-meta')) {
      $('#gl-foot-meta').textContent = `Loaded ${loadedCount.toLocaleString()} ${loadedCount === 1 ? 'post' : 'posts'} · ${fileCount.toLocaleString()} ${fileCount === 1 ? 'file' : 'files'}`;
    }
    updateActiveFiltersUI();
    updateBatchBar();
  }

  function clearInspector() {
    inspectedIdx = -1;
    inspectedShortcode = '';
    inspectedSlide = 0;
    if ($('#gi-empty')) $('#gi-empty').hidden = false;
    if ($('#gi-detail')) $('#gi-detail').hidden = true;
    if ($('#gi-zen-btn')) $('#gi-zen-btn').disabled = true;
    const gv = $('#gi-vid');
    if (gv) { gv.onloadedmetadata = null; gv.pause(); gv.removeAttribute('src'); gv.load(); gv.hidden = true; }
    const gi = $('#gi-img');
    if (gi) { gi.onload = null; gi.removeAttribute('src'); gi.hidden = true; }
    $$('#mas .card.is-inspected').forEach(c => c.classList.remove('is-inspected'));
  }

  function showInspector(i, s = 0) {
    const p = shown[i];
    if (!p) { clearInspector(); return; }
    inspectedIdx = i;
    inspectedShortcode = p.shortcode || '';
    inspectedSlide = Math.max(0, Math.min(s, p.items.length - 1));
    const it = p.items[inspectedSlide];
    const u = client.mediaUrl(it);
    const gi = $('#gi-img');
    const gv = $('#gi-vid');
    const resRow = $('#gi-res-row');
    const setRes = (w, h) => {
      if (w > 0 && h > 0 && resRow && $('#gi-res')) {
        $('#gi-res').textContent = `${w}×${h}`;
        resRow.hidden = false;
      }
    };
    if (resRow) resRow.hidden = true;
    if (isVid(it.filename)) {
      if (gi) { gi.onload = null; gi.hidden = true; gi.removeAttribute('src'); }
      if (gv) {
        gv.hidden = false;
        gv.onloadedmetadata = () => setRes(gv.videoWidth, gv.videoHeight);
        if (gv.getAttribute('src') !== u) gv.src = u;
        if (gv.readyState >= 1) setRes(gv.videoWidth, gv.videoHeight);
      }
    } else {
      if (gv) { gv.onloadedmetadata = null; gv.pause(); gv.removeAttribute('src'); gv.load(); gv.hidden = true; }
      if (gi) {
        gi.hidden = false;
        gi.alt = `Post by @${p.username || 'unknown'}`;
        gi.onload = () => setRes(gi.naturalWidth, gi.naturalHeight);
        if (gi.getAttribute('src') !== u) gi.src = u;
        if (gi.complete && gi.naturalWidth > 0) setRes(gi.naturalWidth, gi.naturalHeight);
      }
    }
    const multi = p.items.length > 1;
    const uname = p.username || 'unknown';
    if ($('#gi-stepper')) $('#gi-stepper').hidden = !multi;
    if ($('#gi-counter')) $('#gi-counter').textContent = `Slide ${inspectedSlide + 1} / ${p.items.length}`;
    if ($('#gi-av')) $('#gi-av').textContent = uname.slice(0, 2).toUpperCase();
    if ($('#gi-user')) $('#gi-user').textContent = '@' + uname;
    if ($('#gi-date')) $('#gi-date').textContent = fmtDate(it.downloadedAt);
    if ($('#gi-code')) $('#gi-code').textContent = p.shortcode;
    if ($('#gi-size')) $('#gi-size').textContent = fmtBytes(it.fileSize, 1) + (multi ? ` (${fmtBytes(p.fileSize, 1)} post)` : '');
    if ($('#gi-path')) $('#gi-path').textContent = it.localPath || '—';
    if ($('#gi-save-btn')) { $('#gi-save-btn').href = u; $('#gi-save-btn').download = it.filename || 'media'; }
    if ($('#gi-open-tab')) $('#gi-open-tab').href = u;
    if ($('#gi-copy-path')) $('#gi-copy-path').onclick = async () => { try { await navigator.clipboard.writeText(it.localPath || ''); toast('Local path copied', 'success'); } catch { toast('Could not copy path', 'error'); } };
    if ($('#gi-copy-url')) $('#gi-copy-url').onclick = async () => { try { await navigator.clipboard.writeText(location.origin + u); toast('Media URL copied', 'success'); } catch { toast('Could not copy URL', 'error'); } };
    if ($('#gi-empty')) $('#gi-empty').hidden = true;
    if ($('#gi-detail')) $('#gi-detail').hidden = false;
    if ($('#gi-zen-btn')) $('#gi-zen-btn').disabled = false;
    $$('#mas .card').forEach(c => c.classList.toggle('is-inspected', +c.dataset.i === i));
  }

  function closeSortMenu() {
    const sortMenu = $('#sort-menu');
    const sortTrigger = $('#sort-trigger');
    if (!sortMenu) return;
    sortMenu.hidden = true;
    sortMenu.classList.remove('open');
    if (sortTrigger) {
      sortTrigger.classList.remove('open');
      sortTrigger.setAttribute('aria-expanded', 'false');
    }
  }

  function openSortMenu() {
    closeProfileMenu();
    closeDateMenu();
    const sortMenu = $('#sort-menu');
    const sortTrigger = $('#sort-trigger');
    if (!sortMenu) return;
    sortMenu.hidden = false;
    sortMenu.classList.add('open');
    if (sortTrigger) {
      sortTrigger.classList.add('open');
      sortTrigger.setAttribute('aria-expanded', 'true');
    }
    const activeItem = sortMenu.querySelector('.dd-item.on') || sortMenu.querySelector('.dd-item');
    if (activeItem) activeItem.focus();
  }

  function applySortSetting() {
    const sortLabel = $('#sort-label');
    const item = $$('#sort-menu .dd-item').find(i => i.dataset.val === sortBy) || $('#sort-menu .dd-item');
    if (item) {
      $$('#sort-menu .dd-item').forEach(i => {
        const isSel = i === item;
        i.classList.toggle('on', isSel);
        i.setAttribute('aria-selected', isSel);
      });
      const labelSpan = item.querySelector('.dd-item-text');
      if (labelSpan && sortLabel) sortLabel.textContent = labelSpan.textContent;
    }
  }

  function syncStoriesSelection() {
    const galleryUser = getGalleryUser();
    const target = galleryUser ?? '';
    $$('#stories .pl').forEach(btn => {
      btn.setAttribute('aria-selected', String(btn.dataset.u === target));
    });
    const allScope = loader.getAllScope();
    const accounts = store.getState().accounts || [];
    const total = allScope?.loaded && !allScope.hasMore
      ? allScope.posts.length
      : (accounts.length ? accounts.reduce((s, a) => s + (a.count || 0), 0) : posts.length);
    let activeCount = total;
    if (galleryUser) {
      const userScope = loader.getScope(galleryUser);
      if (userScope?.loaded && !userScope.hasMore) activeCount = userScope.posts.length;
      else if (allScope?.loaded && !allScope.hasMore) activeCount = allScope.posts.filter(p => p.username === galleryUser).length;
      else activeCount = accounts.find(a => a.username === galleryUser)?.count ?? posts.filter(p => p.username === galleryUser).length;
    }
    if ($('#active-profile-label')) $('#active-profile-label').textContent = galleryUser ? `@${galleryUser}` : 'All profiles';
    if ($('#active-profile-count')) $('#active-profile-count').textContent = Number(activeCount || 0).toLocaleString();
  }

  function stories({ forceRebuild = false } = {}) {
    const storiesEl = $('#stories');
    if (!storiesEl) return;

    const galleryUser = getGalleryUser();
    const accounts = store.getState().accounts || [];
    const allScope = loader.getAllScope();

    const postCountsByUser = new Map();
    const basePosts = allScope?.loaded ? allScope.posts : posts;
    for (const p of basePosts) {
      postCountsByUser.set(p.username, (postCountsByUser.get(p.username) || 0) + 1);
    }

    const nameSet = new Set();
    const accountCounts = new Map();
    for (const acc of accounts) {
      if (acc && acc.username) {
        nameSet.add(acc.username);
        accountCounts.set(acc.username, acc.count || 0);
      }
    }
    if (allScope?.loaded) {
      for (const it of allScope.raw) {
        if (it.username) nameSet.add(it.username);
      }
    }
    for (const it of raw) {
      if (it.username) nameSet.add(it.username);
    }
    if (galleryUser) nameSet.add(galleryUser);

    const names = [...nameSet];
    const q = profileFilter.toLowerCase();
    const filtered = names.filter(n => !q || n.toLowerCase().includes(q));
    if ($('#g-profiles')) $('#g-profiles').textContent = `${filtered.length}/${names.length}`;

    const totalSavedCount = allScope?.loaded && !allScope.hasMore
      ? allScope.posts.length
      : (accounts.length ? accounts.reduce((s, a) => s + (a.count || 0), 0) : posts.length);

    const countForUser = n => {
      const userScope = loader.getScope(n);
      if (userScope?.loaded && !userScope.hasMore) return userScope.posts.length;
      if (allScope?.loaded && !allScope.hasMore) return postCountsByUser.get(n) || 0;
      return accountCounts.get(n) ?? postCountsByUser.get(n) ?? 0;
    };

    const nextSig = `${totalSavedCount}|${filtered.map(n => `${n}:${countForUser(n)}`).join(',')}`;
    if (!forceRebuild && storiesEl.children.length > 0 && nextSig === storiesSignature) {
      syncStoriesSelection();
      return;
    }

    storiesSignature = nextSig;
    const prevScrollTop = storiesEl.scrollTop;
    const one = (u, label, text, n) => `<button type="button" role="option" class="pl" data-u="${esc(u ?? '')}" aria-selected="${galleryUser === u}"><span class="av">${esc(text)}</span><span>${esc(label)}</span><span class="n">${Number(n || 0).toLocaleString()}</span></button>`;
    storiesEl.innerHTML = one(null, 'All profiles', 'All', totalSavedCount) + filtered.map(n => one(n, '@' + n, n.slice(0, 2), countForUser(n))).join('');
    storiesEl.scrollTop = prevScrollTop;
    syncStoriesSelection();
  }

  function buildCardMarkup(p, i, isSquare) {
    const c = p.items.find(matchType) || p.items[0];
    const v = isVid(c.filename);
    const reel = isReelFile(c.filename);
    const media = buildCardMediaMarkup(c, { username: p.username, isVideo: v, client, index: i });
    const badge = p.items.length > 1
      ? `<span class="bd">${ic('layers', 12)}1/${p.items.length}</span>`
      : reel
        ? `<span class="bd is-reel">${ic('play', 12)}REEL</span>`
        : v
          ? `<span class="bd">${ic('play', 12)}VIDEO</span>`
          : '';
    const rel = normalizeRelPath(c.relativePath);
    let imAttrs = `data-rel="${esc(rel)}"`;
    if (!isSquare) {
      const ratioStr = aspectCache.getRatioString(rel);
      if (ratioStr) {
        imAttrs += ` style="aspect-ratio:${ratioStr}"`;
      } else {
        imAttrs += ' data-pending="true"';
      }
    }
    const isChecked = glSelected.has(p.shortcode);
    const isInsp = inspectedIdx === i;
    return `<article class="card${isChecked ? ' is-checked' : ''}${isInsp ? ' is-inspected' : ''}" data-i="${i}" data-sc="${esc(p.shortcode)}">` +
      `<div class="im" ${imAttrs}>` +
        `<button type="button" class="card-hit" data-open="${i}" aria-label="Inspect post ${esc(p.shortcode)} by @${esc(p.username)}, ${p.items.length} item${p.items.length > 1 ? 's' : ''}">${media}</button>` +
        `${badge}` +
        `<label class="gl-cb-wrap" aria-label="Select ${esc(p.shortcode)}"><input type="checkbox" class="gl-cb iv-checkbox" data-sc="${esc(p.shortcode)}"${isChecked ? ' checked' : ''}></label>` +
      `</div>` +
      `<button type="button" class="card-hit cp" data-open="${i}"><b>${esc(p.shortcode)}</b><span>${fmtBytes(p.fileSize, 1)}</span></button>` +
    `</article>`;
  }

  function markMediaLoaded(mediaEl, width, height) {
    if (!mediaEl) return;
    mediaEl.classList.add('loaded');
    const im = mediaEl.closest('.im');
    if (!im) return;
    const wasPending = im.hasAttribute('data-pending');
    im.removeAttribute('data-pending');
    if (width > 0 && height > 0) {
      const rel = im.dataset.rel;
      const updated = rel ? aspectCache.set(rel, width, height) : false;
      if (galleryMode !== 'square') {
        im.style.aspectRatio = `${Math.round(width)} / ${Math.round(height)}`;
        if (wasPending || updated) {
          scheduleRebalance();
        }
      }
    }
  }

  function sweepCachedMedia(container = $('#mas')) {
    if (!container) return;
    container.querySelectorAll('img').forEach(img => {
      if (img.complete && img.naturalWidth > 0) {
        markMediaLoaded(img, img.naturalWidth, img.naturalHeight);
      }
    });
  }

  function observeNewFallbacks(container = $('#mas')) {
    if (!container) return;
    const fallbacks = [...container.querySelectorAll('video.vid-fallback')].filter(v => !v.getAttribute('src'));
    if (fallbacks.length) {
      const obs = ensureFallbackObserver();
      fallbacks.forEach(vid => obs.observe(vid));
    }
  }

  function getMasonryMetrics(mas) {
    const cfg = GALLERY_DENSITY_CONFIG[galleryDensity] || GALLERY_DENSITY_CONFIG.standard;
    const width = mas?.clientWidth || mas?.parentElement?.clientWidth || 800;
    const colCount = computeMasonryColumnCount(width, galleryDensity);
    const colWidth = Math.max(120, (width - cfg.gap * (colCount - 1)) / colCount);
    return { colCount, colWidth };
  }

  function getPostEstimatedHeight(p, colWidth) {
    const c = p.items.find(matchType) || p.items[0];
    const ratio = aspectCache.getRatio(c?.relativePath);
    return estimateMasonryCardHeight(colWidth, ratio);
  }

  function renderSkeletons(count = 12) {
    const mas = $('#mas');
    if (!mas) return;
    applyGalleryLayout();
    const isSquare = galleryMode === 'square';
    const ratios = ['4 / 5', '1 / 1', '3 / 4', '4 / 5', '9 / 14', '1 / 1'];
    const cards = Array.from({ length: count }, (_, i) => {
      const imStyle = isSquare ? '' : ` style="aspect-ratio:${ratios[i % ratios.length]}"`;
      return `<div class="card is-skeleton" aria-hidden="true"><div class="im" data-pending="true"${imStyle}></div><div class="cp"><span class="sk-line sk-user"></span><span class="sk-line sk-size"></span></div></div>`;
    });

    if (isSquare) {
      lastMasonryColCount = 0;
      masonryColHeights = [];
      mas.innerHTML = cards.join('');
    } else {
      const { colCount, colWidth } = getMasonryMetrics(mas);
      lastMasonryColCount = colCount;
      const { columns, heights } = distributeMasonryColumns(
        cards.map((_, idx) => idx),
        colCount,
        idx => estimateMasonryCardHeight(colWidth, 0.8),
      );
      masonryColHeights = heights;
      mas.innerHTML = columns
        .map(col => `<div class="mas-col">${col.map(({ index }) => cards[index]).join('')}</div>`)
        .join('');
    }
  }

  function getSortedPosts() {
    const by = {
      newest: (a, b) => new Date(b.downloadedAt) - new Date(a.downloadedAt),
      oldest: (a, b) => new Date(a.downloadedAt) - new Date(b.downloadedAt),
      largest: (a, b) => b.fileSize - a.fileSize,
      smallest: (a, b) => a.fileSize - b.fileSize,
    };
    return posts
      .filter(matchPostFilters)
      .sort(by[sortBy] || by.newest);
  }

  function renderGallery() {
    const mas = $('#mas');
    if (!mas) return;

    if (fallbackObserver) {
      fallbackObserver.disconnect();
      fallbackObserver = null;
    }
    stopHoverVideo(activeHoverCard);
    activeHoverCard = null;
    mas.classList.remove('is-switching');
    mas.removeAttribute('aria-busy');

    const galleryUser = getGalleryUser();
    applyGalleryLayout();
    shown = getSortedPosts();
    updateGalleryMeta();

    if (!shown.length) {
      lastMasonryColCount = 0;
      masonryColHeights = [];
      clearInspector();
      mas.innerHTML = `
        <div class="gl-empty">
          <div class="gl-empty-icon">${ic('img', 22)}</div>
          <h3>No media matches this filter</h3>
          <p>${galleryUser ? `No posts found for @${esc(galleryUser)} under selected filters.` : 'Try clearing your filters or switching media type.'}</p>
          <button type="button" class="btn" id="gl-reset-btn">Reset all filters</button>
        </div>`;
      $('#gl-reset-btn').onclick = resetAllFilters;
      return;
    }

    const isSquare = galleryMode === 'square';
    if (isSquare) {
      lastMasonryColCount = 0;
      masonryColHeights = [];
      mas.innerHTML = shown.map((p, i) => buildCardMarkup(p, i, true)).join('');
    } else {
      const { colCount, colWidth } = getMasonryMetrics(mas);
      lastMasonryColCount = colCount;
      const { columns, heights } = distributeMasonryColumns(
        shown,
        colCount,
        p => getPostEstimatedHeight(p, colWidth),
      );
      masonryColHeights = heights;
      mas.innerHTML = columns
        .map(col => `<div class="mas-col">${col.map(({ item, index }) => buildCardMarkup(item, index, false)).join('')}</div>`)
        .join('');
    }

    sweepCachedMedia(mas);
    observeNewFallbacks(mas);
    if (window.innerWidth > 1100) {
      const matchIdx = inspectedShortcode ? shown.findIndex(p => p.shortcode === inspectedShortcode) : -1;
      if (matchIdx >= 0) showInspector(matchIdx, inspectedSlide);
      else showInspector(0, 0);
    }
  }

  function resetAllFilters() {
    typeF = 'all';
    dateRange = 'all';
    galleryQuery = '';
    profileFilter = '';
    glSelected.clear();
    inspectedIdx = -1;
    inspectedShortcode = '';
    if ($('#profile-search')) $('#profile-search').value = '';
    if ($('#gallery-search')) $('#gallery-search').value = '';
    applyDateSetting();
    $$('#types .seg').forEach(x => {
      const on = x.dataset.t === 'all';
      x.classList.toggle('on', on);
      x.setAttribute('aria-pressed', String(on));
    });
    if (getGalleryUser() !== null) store.setGalleryUser(null);
    else loadGallery({ force: false });
  }

  function appendPostsIncremental(nextPosts) {
    const mas = $('#mas');
    if (!mas) return false;
    if (sortBy !== 'newest' || !shown.length || mas.querySelector('.gl-empty, .card.is-skeleton')) {
      return false;
    }

    const existingKeys = new Set(shown.map(p => p.shortcode));
    if (nextPosts.length < shown.length) return false;
    for (let i = 0; i < shown.length; i++) {
      if (nextPosts[i]?.shortcode !== shown[i].shortcode) return false;
    }

    const appended = nextPosts.slice(shown.length);
    if (!appended.length) return true;
    for (const p of appended) {
      if (existingKeys.has(p.shortcode)) return false;
    }

    const startIndex = shown.length;
    shown = nextPosts;
    updateGalleryMeta();

    const isSquare = galleryMode === 'square';
    if (isSquare) {
      const html = appended.map((p, k) => buildCardMarkup(p, startIndex + k, true)).join('');
      mas.insertAdjacentHTML('beforeend', html);
    } else {
      const colEls = [...mas.querySelectorAll(':scope > .mas-col')];
      const { colCount, colWidth } = getMasonryMetrics(mas);
      if (colEls.length !== colCount || masonryColHeights.length !== colCount) {
        return false;
      }
      const measuredHeights = colEls.map(col => col.getBoundingClientRect().height);
      const initialHeights = measuredHeights.some(h => h > 0) ? measuredHeights : masonryColHeights;
      const { columns, heights } = distributeMasonryColumns(
        appended,
        colCount,
        p => getPostEstimatedHeight(p, colWidth),
        initialHeights,
      );
      masonryColHeights = heights;
      columns.forEach((colItems, c) => {
        if (!colItems.length) return;
        const html = colItems.map(({ item, index }) => buildCardMarkup(item, startIndex + index, false)).join('');
        colEls[c].insertAdjacentHTML('beforeend', html);
      });
    }

    sweepCachedMedia(mas);
    observeNewFallbacks(mas);
    return true;
  }

  function rebalanceMasonryIfSkewed() {
    rebalanceTimer = null;
    if (galleryMode !== 'masonry' || !isGalleryActive() || !shown.length) return;
    const mas = $('#mas');
    if (!mas || mas.querySelector('.gl-empty, .card.is-skeleton')) return;

    const colEls = [...mas.querySelectorAll(':scope > .mas-col')];
    const measuredHeights = colEls.map(col => col.getBoundingClientRect().height);
    const isHovering = Boolean(activeHoverCard || mas.querySelector('.card.playing'));
    const isLightboxOpen = cur >= 0 || Boolean($('#lb')?.classList.contains('on'));
    const decision = shouldRebalanceMasonry(measuredHeights, {
      threshold: 260,
      isHovering,
      isLightboxOpen,
      isAppending,
    });

    if (decision.deferred) {
      rebalanceDeferred = true;
      return;
    }
    rebalanceDeferred = false;
    if (!decision.rebalance) return;

    const { colCount, colWidth } = getMasonryMetrics(mas);
    if (colEls.length !== colCount) return;

    const cardByIndex = new Map();
    mas.querySelectorAll('.card:not(.is-skeleton)').forEach(card => {
      cardByIndex.set(Number(card.dataset.i), card);
    });
    if (cardByIndex.size !== shown.length) return;

    const gm = mas.closest('.gm');
    const prevScrollTop = gm ? gm.scrollTop : 0;
    const { columns, heights } = distributeMasonryColumns(
      shown,
      colCount,
      p => getPostEstimatedHeight(p, colWidth),
    );

    columns.forEach((colItems, c) => {
      const frag = document.createDocumentFragment();
      for (const { index } of colItems) {
        const cardEl = cardByIndex.get(index);
        if (cardEl) frag.appendChild(cardEl);
      }
      colEls[c].appendChild(frag);
    });

    const settledHeights = colEls.map(col => col.getBoundingClientRect().height);
    masonryColHeights = settledHeights.some(h => h > 0) ? settledHeights : heights;
    if (gm) gm.scrollTop = prevScrollTop;
  }

  function scheduleRebalance(delayMs = 250) {
    if (galleryMode !== 'masonry') return;
    if (rebalanceTimer !== null) clearTimeout(rebalanceTimer);
    rebalanceTimer = setTimeout(() => rebalanceMasonryIfSkewed(), delayMs);
  }

  function setLoadMoreBusy(busy) {
    const btn = $('#gl-more-btn');
    if (!btn) return;
    btn.disabled = busy;
    btn.textContent = busy ? 'Loading more…' : 'Load more';
  }

  function syncLoadMoreSentinel(hasMore) {
    const wrap = $('#gl-more-wrap');
    if (wrap) wrap.hidden = !hasMore;
    const sentinel = $('#gl-scroll-sentinel');
    if (sentinel) sentinel.hidden = !hasMore;
    if (hasMore && isGalleryActive() && sentinel) {
      ensureInfiniteObserver().refresh(sentinel);
    }
  }

  function ensureInfiniteObserver() {
    if (!infiniteObserver) {
      infiniteObserver = createInfiniteScrollObserver({
        root: $('#mas')?.closest('.gm') || null,
        rootMargin: '400px',
        onLoadMore() {
          if (!isGalleryActive() || isAppending) return;
          const scope = loader.getScope(getGalleryUser());
          if (!scope?.hasMore) return;
          loadGallery({ append: true });
        },
      });
      const sentinel = $('#gl-scroll-sentinel');
      if (sentinel) infiniteObserver.observe(sentinel);
    }
    return infiniteObserver;
  }

  function applyLoadedScope(scope, { append = false } = {}) {
    raw = scope.raw;
    posts = scope.posts;
    const valid = new Set(posts.map(p => p.shortcode));
    for (const sc of [...glSelected]) {
      if (!valid.has(sc)) glSelected.delete(sc);
    }
    stories();

    if (append) {
      const nextShown = getSortedPosts();
      if (!appendPostsIncremental(nextShown)) {
        renderGallery();
      }
      syncLoadMoreSentinel(scope.hasMore);
      return;
    }

    renderGallery();
    syncLoadMoreSentinel(scope.hasMore);
  }

  async function prefetchGallery() {
    try {
      const res = await loader.prefetch();
      if (res?.scope) {
        if (!raw.length && getGalleryUser() === null) {
          raw = res.scope.raw;
          posts = res.scope.posts;
        }
        stories();
        if (isGalleryActive() && getGalleryUser() === null && !$('#mas')?.querySelector('.card:not(.is-skeleton)')) {
          applyLoadedScope(res.scope);
        }
      }
    } catch (e) {
      console.error(e);
    }
  }

  async function loadGallery({ append = false, force = false } = {}) {
    const targetUser = getGalleryUser();
    const mas = $('#mas');

    if (append) {
      if (isAppending) return;
      const scope = loader.getScope(targetUser);
      if (!scope?.hasMore) return;
      isAppending = true;
      setLoadMoreBusy(true);
    } else {
      isAppending = false;
      setLoadMoreBusy(false);
    }

    if (!append && !force && loader.isReady(targetUser)) {
      const cached = loader.getScope(targetUser);
      if (cached) {
        applyLoadedScope(cached);
        return;
      }
    }

    if (!append) {
      const hasRenderedCards = Boolean(mas?.querySelector('.card:not(.is-skeleton)'));
      if (!hasRenderedCards) {
        const partial = targetUser ? loader.getCachedPartialForUser(targetUser) : [];
        if (partial.length) {
          posts = partial;
          renderGallery();
        } else {
          stories();
          renderSkeletons();
        }
      } else {
        // Keep previous items rendered while fetching next profile/update to avoid blank flash
        syncStoriesSelection();
      }
      if (mas) {
        mas.classList.add('is-switching');
        mas.setAttribute('aria-busy', 'true');
      }
      if ($('#g-count') && targetUser) {
        $('#g-count').textContent = `Loading @${targetUser}…`;
      }
    }

    try {
      const res = await loader.loadScope(targetUser, { append, force });
      if (res.stale || res.aborted || !res.scope) return;
      if ((getGalleryUser() || null) !== targetUser) return;
      applyLoadedScope(res.scope, { append });
    } catch (e) {
      if (isAbortError(e)) return;
      console.error(e);
      if (mas) {
        mas.classList.remove('is-switching');
        mas.removeAttribute('aria-busy');
      }
      if (mas?.querySelector('.card.is-skeleton')) {
        renderGallery();
      }
    } finally {
      if (append) {
        isAppending = false;
        setLoadMoreBusy(false);
        const scope = loader.getScope(getGalleryUser());
        if (scope?.hasMore && isGalleryActive()) {
          requestAnimationFrame(() => syncLoadMoreSentinel(true));
        }
      }
    }
  }

  function invalidateCache() {
    loader.invalidateAll();
  }

  function toggleZen() {
    const lb = $('#lb');
    const zenMode = !lb.classList.contains('zen');
    lb.classList.toggle('zen', zenMode);
    const lbi = lb.querySelector('.lbi');
    if (lbi) lbi.inert = zenMode;
    prefStore.set('lb-zen', zenMode);
    if (zenMode) $('#lb-close-top')?.focus();
    else $('#lb-close')?.focus();
    toast(zenMode ? 'Zen full-bleed enabled (Z to restore)' : 'Details panel restored', 'info');
  }

  function openLB(i, s = 0) {
    closeSortMenu();
    closeProfileMenu();
    closeDateMenu();
    const lb = $('#lb'), lbi = $('#lb-img'), lbv = $('#lb-vid');
    const p = shown[i];
    if (!p) return;
    if (activeHoverCard) {
      stopHoverVideo(activeHoverCard);
      activeHoverCard = null;
    }
    if (cur === -1) lastFocus = document.activeElement;
    cur = i;
    slide = Math.max(0, Math.min(s, p.items.length - 1));
    const it = p.items[slide], u = client.mediaUrl(it);
    const uname = p.username || 'unknown';
    if (isVid(it.filename)) {
      lbi.hidden = true; lbv.hidden = false; lbv.src = u; lbv.play().catch(() => {});
    } else {
      lbv.pause(); lbv.removeAttribute('src'); lbv.hidden = true; lbi.hidden = false; lbi.src = u; lbi.alt = `Post by @${uname}`;
    }
    const multi = p.items.length > 1;
    $('#lb-prev').hidden = $('#lb-next').hidden = !multi;
    $('#lb-dots').innerHTML = multi ? p.items.map((_, k) => `<button data-k="${k}" aria-label="Item ${k + 1}" ${k === slide ? 'aria-current="true"' : ''}></button>`).join('') : '';
    $('#lb-counter').textContent = `${slide + 1} / ${p.items.length}`;
    $('#lb-download-quick').href = u;
    $('#lb-download-quick').download = it.filename || 'media';
    $('#lb-download-btn').href = u;
    $('#lb-download-btn').download = it.filename || 'media';
    $('#lb-user').textContent = '@' + uname;
    $('#lb-av').textContent = uname.slice(0, 2).toUpperCase();
    $('#lb-code').textContent = p.shortcode + (multi ? ` · ${slide + 1} of ${p.items.length}` : '');
    $('#lb-date').textContent = fmtDate(it.downloadedAt);
    $('#lb-size').textContent = fmtBytes(it.fileSize) + (multi ? ` (post total ${fmtBytes(p.fileSize)})` : '');
    $('#lb-path').textContent = it.localPath;
    $('#lb-open-tab').href = u;
    $('#lb-copy-path').onclick = async () => { try { await navigator.clipboard.writeText(it.localPath); toast('Local path copied', 'success'); } catch { toast('Could not copy path', 'error'); } };
    $('#lb-copy-url').onclick = async () => { try { await navigator.clipboard.writeText(location.origin + u); toast('Media URL copied', 'success'); } catch { toast('Could not copy URL', 'error'); } };
    lb.classList.add('on');
    const rail = lb.querySelector('.lbi');
    const isZen = lb.classList.contains('zen');
    if (rail) rail.inert = isZen;
    (isZen ? $('#lb-close-top') : $('#lb-close'))?.focus();
  }

  function closeLB() {
    const lb = $('#lb'), lbi = $('#lb-img'), lbv = $('#lb-vid');
    lb.classList.remove('on');
    lbv.pause();
    lbv.removeAttribute('src');
    lbi.removeAttribute('src');
    cur = -1;
    if (lastFocus) lastFocus.focus();
    if (rebalanceDeferred) scheduleRebalance(120);
  }

  function stepLB(d) {
    if (cur < 0) return;
    const n = shown[cur].items.length;
    openLB(cur, (slide + d + n) % n);
  }

  function handleKeydown(e) {
    const lb = $('#lb');
    if (e.key === 'Escape' && !$('#profile-popover')?.hidden) {
      e.preventDefault();
      closeProfileMenu();
      $('#profile-picker-btn')?.focus();
      return true;
    }
    if (e.key === 'Escape' && !$('#date-menu')?.hidden) {
      e.preventDefault();
      closeDateMenu();
      $('#date-trigger')?.focus();
      return true;
    }
    if (!lb || !lb.classList.contains('on')) return false;
    const k = e.key.toLowerCase();
    const lbv = $('#lb-vid');
    if (e.key === 'Escape') closeLB();
    else if (k === 'z') { e.preventDefault(); toggleZen(); }
    else if (k === 'd') { e.preventDefault(); $('#lb-download-quick')?.click(); }
    else if (e.key === 'ArrowLeft') stepLB(-1);
    else if (e.key === 'ArrowRight') stepLB(1);
    else if (e.key === ' ' && lbv && !lbv.hidden && document.activeElement !== lbv) { e.preventDefault(); lbv.paused ? lbv.play() : lbv.pause(); }
    else if (e.key === 'Tab') {
      const f = $$('#lb button:not([hidden]), #lb a:not([hidden]), #lb video[controls]:not([hidden])')
        .filter(el => !el.closest('[inert]') && el.offsetParent !== null);
      if (!f.length) return true;
      const a = f[0], z = f[f.length - 1];
      if (e.shiftKey && document.activeElement === a) { e.preventDefault(); z.focus(); }
      else if (!e.shiftKey && document.activeElement === z) { e.preventDefault(); a.focus(); }
    }
    return true;
  }

  /* Store Subscriptions */
  store.subscribe('viewChanged', ({ view }) => {
    closeSortMenu();
    closeProfileMenu();
    closeDateMenu();
    if (view === 'gallery') {
      applyGalleryLayout();
      const targetUser = getGalleryUser();
      const mas = $('#mas');
      if (loader.isReady(targetUser) && mas?.querySelector('.card:not(.is-skeleton)')) {
        const cached = loader.getScope(targetUser);
        if (cached && cached.raw === raw) {
          if (galleryMode === 'masonry' && mas.clientWidth > 0) {
            const nextColCount = computeMasonryColumnCount(mas.clientWidth, galleryDensity);
            if (nextColCount !== lastMasonryColCount) renderGallery();
          }
          syncLoadMoreSentinel(cached.hasMore);
          return;
        }
      }
      loadGallery();
    }
  });

  store.subscribe('galleryUserChanged', () => {
    glSelected.clear();
    inspectedIdx = -1;
    inspectedShortcode = '';
    syncStoriesSelection();
    if (isGalleryActive()) {
      loadGallery();
    }
  });

  store.subscribe('accountsUpdated', () => {
    if (isGalleryActive() || loader.getAllScope()?.loaded) {
      stories({ forceRebuild: true });
    }
  });

  store.subscribe('downloadsCountChanged', ({ activeView }) => {
    invalidateCache();
    if (activeView === 'gallery') loadGallery({ force: true });
  });

  store.subscribe('databaseImported', ({ activeView }) => {
    invalidateCache();
    if (activeView === 'gallery') loadGallery({ force: true });
  });

  /* ResizeObserver for Horizontal Masonry (re-bucket only on colCount changes) */
  const masEl = $('#mas');
  if (typeof ResizeObserver === 'function' && masEl) {
    const ro = new ResizeObserver(() => {
      if (galleryMode !== 'masonry') return;
      if (!isGalleryActive() || masEl.clientWidth <= 0 || !shown.length) return;
      if (masEl.querySelector('.gl-empty, .card.is-skeleton')) return;
      const nextColCount = computeMasonryColumnCount(masEl.clientWidth, galleryDensity);
      if (nextColCount !== lastMasonryColCount) {
        renderGallery();
      }
    });
    ro.observe(masEl);
  }

  /* DOM Event Handlers */
  if (prefStore.get('lb-zen') === 'true') {
    $('#lb').classList.add('zen');
    const rail = $('#lb').querySelector('.lbi');
    if (rail) rail.inert = true;
  }

  $('#gl-density').onclick = e => {
    const b = e.target.closest('[data-d]');
    if (!b) return;
    galleryDensity = b.dataset.d;
    prefStore.set('gl-density', galleryDensity);
    applyGalleryLayout();
    if (galleryMode === 'masonry' && masEl && masEl.clientWidth > 0 && shown.length) {
      const nextColCount = computeMasonryColumnCount(masEl.clientWidth, galleryDensity);
      if (nextColCount !== lastMasonryColCount) {
        renderGallery();
      }
    }
  };
  $('#gl-mode').onclick = e => {
    const b = e.target.closest('[data-m]');
    if (!b) return;
    const prevMode = galleryMode;
    galleryMode = b.dataset.m;
    prefStore.set('gl-mode', galleryMode);
    applyGalleryLayout();
    if (prevMode !== galleryMode) {
      if (masEl?.querySelector('.card.is-skeleton')) renderSkeletons();
      else if (shown.length) renderGallery();
    }
  };

  let profSearchTimer;
  $('#profile-search').oninput = e => {
    clearTimeout(profSearchTimer);
    profSearchTimer = setTimeout(() => { profileFilter = e.target.value.trim(); stories({ forceRebuild: true }); }, 100);
  };
  $('#stories').onclick = e => {
    const b = e.target.closest('.pl');
    if (!b) return;
    const nextUser = b.dataset.u === '' ? null : b.dataset.u;
    closeProfileMenu();
    $('#profile-picker-btn')?.focus();
    if (nextUser === getGalleryUser()) return;
    store.setGalleryUser(nextUser);
  };
  const profTrigger = $('#profile-picker-btn');
  const profPop = $('#profile-popover');
  if (profTrigger && profPop) {
    profTrigger.onclick = e => {
      e.stopPropagation();
      if (profPop.hidden) openProfileMenu(); else closeProfileMenu();
    };
    profTrigger.onkeydown = e => {
      if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openProfileMenu(); }
    };
    profPop.addEventListener('keydown', e => {
      const opts = [...profPop.querySelectorAll('.pl')];
      if (!opts.length) return;
      const curIdx = opts.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        opts[curIdx < 0 ? 0 : (curIdx + 1) % opts.length].focus();
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        opts[curIdx < 0 ? opts.length - 1 : (curIdx - 1 + opts.length) % opts.length].focus();
      } else if (e.key === 'Home' && document.activeElement !== $('#profile-search')) {
        e.preventDefault();
        opts[0].focus();
      } else if (e.key === 'End' && document.activeElement !== $('#profile-search')) {
        e.preventDefault();
        opts[opts.length - 1].focus();
      } else if (e.key === 'Tab') {
        closeProfileMenu();
      }
    });
    document.addEventListener('pointerdown', e => {
      if (!profPop.hidden && !e.target.closest('#profile-dd')) closeProfileMenu();
    }, true);
    window.addEventListener('blur', closeProfileMenu);
  }
  let glSearchTimer;
  $('#gallery-search')?.addEventListener('input', e => {
    clearTimeout(glSearchTimer);
    glSearchTimer = setTimeout(() => {
      galleryQuery = e.target.value.trim().toLowerCase();
      inspectedIdx = -1;
      renderGallery();
    }, 100);
  });
  const dateTrigger = $('#date-trigger');
  const dateMenu = $('#date-menu');
  if (dateTrigger && dateMenu) {
    applyDateSetting();
    dateTrigger.onclick = e => {
      e.stopPropagation();
      if (dateMenu.hidden || !dateMenu.classList.contains('open')) openDateMenu(); else closeDateMenu();
    };
    document.addEventListener('pointerdown', e => {
      if (!dateMenu.hidden && !e.target.closest('#date-dd')) closeDateMenu();
    }, true);
    window.addEventListener('blur', closeDateMenu);
    dateTrigger.onkeydown = e => {
      if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openDateMenu(); }
    };
    dateMenu.onkeydown = e => {
      const items = [...dateMenu.querySelectorAll('.dd-item')];
      if (!items.length) return;
      const idx = items.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') { e.preventDefault(); items[(idx + 1) % items.length].focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); items[(idx - 1 + items.length) % items.length].focus(); }
      else if (e.key === 'Home') { e.preventDefault(); items[0].focus(); }
      else if (e.key === 'End') { e.preventDefault(); items[items.length - 1].focus(); }
      else if (e.key === 'Escape') { e.preventDefault(); closeDateMenu(); dateTrigger.focus(); }
      else if (e.key === 'Tab') closeDateMenu();
    };
    dateMenu.onclick = e => {
      const item = e.target.closest('.dd-item');
      if (!item) { closeDateMenu(); return; }
      dateRange = item.dataset.val || 'all';
      applyDateSetting();
      closeDateMenu();
      dateTrigger.focus();
      inspectedIdx = -1;
      renderGallery();
    };
  }
  $('#gl-clear-filters')?.addEventListener('click', resetAllFilters);
  $('#gl-batch-clear')?.addEventListener('click', () => {
    glSelected.clear();
    $$('#mas .gl-cb').forEach(cb => { cb.checked = false; cb.closest('.card')?.classList.remove('is-checked'); });
    updateBatchBar();
  });
  $('#gl-batch-copy')?.addEventListener('click', async () => {
    const items = posts.filter(p => glSelected.has(p.shortcode)).flatMap(p => p.items);
    const paths = items.map(it => it.localPath).filter(Boolean).join('\n');
    if (!paths) { toast('No local paths to copy', 'error'); return; }
    try { await navigator.clipboard.writeText(paths); toast(`Copied ${pl(items.length, 'file path')}`, 'success'); }
    catch { toast('Could not copy paths', 'error'); }
  });
  $('#gl-batch-export')?.addEventListener('click', () => {
    const items = posts.filter(p => glSelected.has(p.shortcode)).flatMap(p => p.items);
    if (!items.length) return;
    const csvCell = v => {
      let s = String(v ?? '');
      if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
      return `"${s.replace(/"/g, '""')}"`;
    };
    const header = ['Saved_At', 'Username', 'Shortcode', 'Filename', 'File_Size_Bytes', 'Local_Path'];
    const rows = items.map(i => [csvCell(i.downloadedAt), csvCell(i.username), csvCell(i.shortcode), csvCell(i.filename), Number(i.fileSize) || 0, csvCell(i.localPath)]);
    triggerBlobDownload(new Blob([[header.join(','), ...rows.map(r => r.join(','))].join('\n')], { type: 'text/csv;charset=utf-8;' }), `instavault_gallery_${Date.now()}.csv`);
    toast(`Exported ${pl(items.length, 'record')} to CSV`, 'success');
  });
  $('#gl-batch-del')?.addEventListener('click', async e => {
    const items = posts.filter(p => glSelected.has(p.shortcode)).flatMap(p => p.items);
    if (!items.length) return;
    if (!(await confirmModal(`Remove ${pl(items.length, 'selected file')} from saved records?`, 'Remove records', 'Remove'))) return;
    await busy(e.currentTarget, 'Removing…', async () => {
      let removed = 0, failed = 0;
      for (const it of items) {
        if (!it.id) { failed++; continue; }
        try { await client.deleteDownload(it.id); removed++; } catch { failed++; }
      }
      if (failed === 0) toast(`Removed ${pl(removed, 'record')}`, 'success');
      else if (removed > 0) toast(`Removed ${removed}, failed ${failed}`, 'error');
      else toast('Could not remove selected records', 'error');
      glSelected.clear();
      invalidateCache();
      loadGallery({ force: true });
      store.refreshStats();
    });
  });
  $('#gi-prev')?.addEventListener('click', () => {
    if (inspectedIdx < 0 || !shown[inspectedIdx]) return;
    const n = shown[inspectedIdx].items.length;
    showInspector(inspectedIdx, (inspectedSlide - 1 + n) % n);
  });
  $('#gi-next')?.addEventListener('click', () => {
    if (inspectedIdx < 0 || !shown[inspectedIdx]) return;
    const n = shown[inspectedIdx].items.length;
    showInspector(inspectedIdx, (inspectedSlide + 1) % n);
  });
  $('#gi-zen-btn')?.addEventListener('click', () => {
    if (inspectedIdx >= 0) openLB(inspectedIdx, inspectedSlide);
  });
  $('#gi-img')?.addEventListener('click', () => {
    if (inspectedIdx >= 0) openLB(inspectedIdx, inspectedSlide);
  });
  $('#gi-img')?.addEventListener('keydown', e => {
    if ((e.key === 'Enter' || e.key === ' ') && inspectedIdx >= 0) {
      e.preventDefault();
      openLB(inspectedIdx, inspectedSlide);
    }
  });
  $('#types').onclick = e => {
    const b = e.target.closest('button');
    if (!b) return;
    typeF = b.dataset.t;
    inspectedIdx = -1;
    $$('#types .seg').forEach(x => {
      const on = x === b;
      x.classList.toggle('on', on);
      x.setAttribute('aria-pressed', String(on));
    });
    renderGallery();
    const scope = loader.getScope(getGalleryUser());
    if (scope?.hasMore) syncLoadMoreSentinel(true);
  };
  ensureInfiniteObserver();
  if ($('#gl-more-btn')) $('#gl-more-btn').onclick = () => { loadGallery({ append: true }); };

  const sortTrigger = $('#sort-trigger');
  const sortMenu = $('#sort-menu');
  if (sortTrigger && sortMenu) {
    sortTrigger.onclick = e => {
      e.stopPropagation();
      if (sortMenu.hidden || !sortMenu.classList.contains('open')) openSortMenu(); else closeSortMenu();
    };
    document.addEventListener('pointerdown', e => { if (!sortMenu.hidden && !e.target.closest('#sort-dd')) closeSortMenu(); }, true);
    window.addEventListener('scroll', () => { if (!sortMenu.hidden) closeSortMenu(); }, true);
    window.addEventListener('blur', closeSortMenu);
    sortTrigger.onkeydown = e => {
      if (e.key === 'ArrowDown' || e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openSortMenu(); }
    };
    sortMenu.onkeydown = e => {
      const items = [...sortMenu.querySelectorAll('.dd-item')];
      const currentIndex = items.indexOf(document.activeElement);
      if (e.key === 'ArrowDown') { e.preventDefault(); items[(currentIndex + 1) % items.length].focus(); }
      else if (e.key === 'ArrowUp') { e.preventDefault(); items[(currentIndex - 1 + items.length) % items.length].focus(); }
      else if (e.key === 'Escape') { e.preventDefault(); closeSortMenu(); sortTrigger.focus(); }
      else if (e.key === 'Tab') closeSortMenu();
    };
    sortMenu.onclick = e => {
      const item = e.target.closest('.dd-item');
      if (!item) { closeSortMenu(); return; }
      sortBy = item.dataset.val;
      prefStore.set('gl-sort', sortBy);
      applySortSetting();
      closeSortMenu();
      sortTrigger.focus();
      renderGallery();
    };
  }

  $('#mas').onchange = e => {
    const cb = e.target.closest('.gl-cb');
    if (!cb) return;
    const sc = cb.dataset.sc;
    if (cb.checked) glSelected.add(sc); else glSelected.delete(sc);
    cb.closest('.card')?.classList.toggle('is-checked', cb.checked);
    updateBatchBar();
  };
  $('#mas').onclick = e => {
    if (e.target.closest('.gl-cb-wrap')) return;
    const hit = e.target.closest('.card-hit[data-open]');
    if (!hit) return;
    const idx = +hit.dataset.open;
    if (window.innerWidth > 1100) {
      if (inspectedIdx === idx) openLB(idx, inspectedSlide);
      else showInspector(idx, 0);
    } else {
      openLB(idx, 0);
    }
  };
  $('#mas').addEventListener('load', e => {
    const target = e.target;
    if (!target || typeof target.matches !== 'function') return;
    if (target.matches('img')) {
      markMediaLoaded(target, target.naturalWidth, target.naturalHeight);
    }
  }, true);
  $('#mas').addEventListener('loadedmetadata', e => {
    const target = e.target;
    if (!target || typeof target.matches !== 'function') return;
    if (target.matches('video.vid-fallback')) {
      markMediaLoaded(target, target.videoWidth, target.videoHeight);
    }
  }, true);
  $('#mas').addEventListener('error', e => {
    const target = e.target;
    if (!target || typeof target.matches !== 'function') return;
    if (target.matches('img.vid-thumb')) {
      const videoSrc = target.dataset.videoSrc;
      const card = target.closest('.card');
      const vid = document.createElement('video');
      vid.className = 'vid-fallback';
      vid.muted = true;
      vid.loop = true;
      vid.playsInline = true;
      vid.preload = 'none';
      vid.dataset.src = `${videoSrc}#t=0.001`;
      target.replaceWith(vid);

      const obs = ensureFallbackObserver();
      if (card && (card === activeHoverCard || card.matches(':hover'))) {
        obs.activate(vid);
        vid.play().catch(() => {});
      } else {
        obs.observe(vid);
      }
      return;
    }
    if (target.matches('video.vid-fallback')) {
      const im = target.closest('.im');
      im?.removeAttribute('data-pending');
      const gone = document.createElement('div');
      gone.className = 'gone';
      gone.textContent = 'Video unavailable';
      target.replaceWith(gone);
      return;
    }
    if (target.matches('img')) {
      const im = target.closest('.im');
      im?.removeAttribute('data-pending');
      const gone = document.createElement('div');
      gone.className = 'gone';
      gone.textContent = 'File moved or missing';
      target.replaceWith(gone);
    }
  }, true);
  $('#mas').addEventListener('mouseover', e => {
    const card = e.target.closest('.card:not(.is-skeleton)');
    if (!card || card === activeHoverCard) return;
    const thumbImg = card.querySelector('img.vid-thumb');
    const fallbackVid = card.querySelector('video.vid-fallback');
    if (!thumbImg && !fallbackVid) return;

    if (activeHoverCard && activeHoverCard !== card) {
      stopHoverVideo(activeHoverCard);
    }
    activeHoverCard = card;
    card.classList.add('playing');

    if (thumbImg) {
      const vid = document.createElement('video');
      vid.className = 'vid-hover';
      vid.muted = true;
      vid.loop = true;
      vid.playsInline = true;
      vid.autoplay = true;
      vid.src = thumbImg.dataset.videoSrc;
      thumbImg.insertAdjacentElement('afterend', vid);
      const p = vid.play();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    } else if (fallbackVid) {
      if (!fallbackVid.getAttribute('src') && fallbackVid.dataset.src) {
        fallbackVid.preload = 'auto';
        fallbackVid.src = fallbackVid.dataset.src;
      }
      const p = fallbackVid.play();
      if (p && typeof p.catch === 'function') p.catch(() => {});
    }
  });
  $('#mas').addEventListener('mouseout', e => {
    const card = e.target.closest('.card:not(.is-skeleton)');
    if (!card) return;
    if (e.relatedTarget && card.contains(e.relatedTarget)) return;
    if (activeHoverCard === card) {
      stopHoverVideo(card);
      activeHoverCard = null;
      if (rebalanceDeferred) scheduleRebalance(120);
    }
  });

  $('#lb-zen-toggle').onclick = toggleZen;
  $('#lb-close-top').onclick = closeLB;
  $('#lb-close').onclick = closeLB;
  $('#lb-prev').onclick = () => stepLB(-1);
  $('#lb-next').onclick = () => stepLB(1);
  $('#lb-dots').onclick = e => { const b = e.target.closest('[data-k]'); if (b) openLB(cur, +b.dataset.k); };
  $('#lb').onclick = e => { if (e.target === $('#lb') || e.target.classList.contains('lbm')) closeLB(); };

  return {
    applyGalleryLayout,
    applySortSetting,
    closeSortMenu,
    renderGallery,
    loadGallery,
    prefetchGallery,
    invalidateCache,
    openLB,
    closeLB,
    toggleZen,
    stepLB,
    handleKeydown,
  };
}
