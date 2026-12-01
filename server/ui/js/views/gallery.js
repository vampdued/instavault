import { $, $$, esc, ic, store as prefStore, fmtBytes, fmtDate, isVid, toast } from '../utils.js';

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
  let sortBy = prefStore.get('gl-sort') || 'newest';
  let profileFilter = '';
  let cur = -1;
  let slide = 0;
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
  const matchType = it => typeF === 'all' || (typeF === 'video') === isVid(it.filename);
  const isGalleryActive = () => store.getState().activeView === 'gallery';

  function applyGalleryLayout() {
    const mas = $('#mas');
    if (mas) {
      const switching = mas.classList.contains('is-switching');
      mas.className = `mas den-${galleryDensity} mode-${galleryMode}${switching ? ' is-switching' : ''}`;
    }
    document.documentElement.setAttribute('data-density', galleryDensity);
    document.documentElement.setAttribute('data-mode', galleryMode);
    $$('#gl-density .seg').forEach(b => b.classList.toggle('on', b.dataset.d === galleryDensity));
    $$('#gl-mode .seg').forEach(b => b.classList.toggle('on', b.dataset.m === galleryMode));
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
      btn.setAttribute('aria-pressed', String(btn.dataset.u === target));
    });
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
    const one = (u, label, text, n) => `<button class="pl" data-u="${esc(u ?? '')}" aria-pressed="${galleryUser === u}"><span class="av">${esc(text)}</span><span>${esc(label)}</span><span class="n">${n}</span></button>`;
    storiesEl.innerHTML = one(null, 'All profiles', 'All', totalSavedCount) + filtered.map(n => one(n, '@' + n, n.slice(0, 2), countForUser(n))).join('');
    storiesEl.scrollTop = prevScrollTop;
  }

  function buildCardMarkup(p, i, isSquare) {
    const c = p.items.find(matchType) || p.items[0];
    const v = isVid(c.filename);
    const media = buildCardMediaMarkup(c, { username: p.username, isVideo: v, client, index: i });
    const badge = p.items.length > 1 ? `<span class="bd">${ic('layers', 12)}${p.items.length}</span>` : v ? `<span class="bd">${ic('play', 12)}</span>` : '';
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
    return `<button class="card" data-i="${i}" aria-label="Open post by @${esc(p.username)}, ${p.items.length} item${p.items.length > 1 ? 's' : ''}"><div class="im" ${imAttrs}>${media}${badge}</div><div class="cp"><b>@${esc(p.username)}</b><span>${fmtBytes(p.fileSize, 1)}</span></div></button>`;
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
    const galleryUser = getGalleryUser();
    const by = {
      newest: (a, b) => new Date(b.downloadedAt) - new Date(a.downloadedAt),
      oldest: (a, b) => new Date(a.downloadedAt) - new Date(b.downloadedAt),
      largest: (a, b) => b.fileSize - a.fileSize,
      smallest: (a, b) => a.fileSize - b.fileSize,
    };
    return posts
      .filter(p => (galleryUser === null || p.username === galleryUser) && p.items.some(matchType))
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
    $('#g-count').textContent = `${shown.length} saved`;

    if (!shown.length) {
      lastMasonryColCount = 0;
      masonryColHeights = [];
      mas.innerHTML = `
        <div class="gl-empty">
          <div class="gl-empty-icon">${ic('img', 22)}</div>
          <h3>No media matches this filter</h3>
          <p>${galleryUser ? `No posts found for @${esc(galleryUser)} under selected filters.` : 'Try clearing your account filter or switching media type.'}</p>
          <button class="btn" id="gl-reset-btn">Reset all filters</button>
        </div>`;
      $('#gl-reset-btn').onclick = () => {
        store.setGalleryUser(null);
        typeF = 'all';
        profileFilter = '';
        $('#profile-search').value = '';
        $$('#types .seg').forEach(x => x.setAttribute('aria-pressed', x.dataset.t === 'all'));
        loadGallery({ force: false });
      };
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
    $('#g-count').textContent = `${shown.length} saved`;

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
    if (!wrap) return;
    wrap.hidden = !hasMore;
    if (hasMore && isGalleryActive()) {
      ensureInfiniteObserver().refresh(wrap);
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
      const wrap = $('#gl-more-wrap');
      if (wrap) infiniteObserver.observe(wrap);
    }
    return infiniteObserver;
  }

  function applyLoadedScope(scope, { append = false } = {}) {
    raw = scope.raw;
    posts = scope.posts;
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
    prefStore.set('lb-zen', zenMode);
    toast(zenMode ? 'Zen full-bleed enabled (Z to restore)' : 'Details panel restored', 'info');
  }

  function openLB(i, s = 0) {
    closeSortMenu();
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
    if (isVid(it.filename)) {
      lbi.hidden = true; lbv.hidden = false; lbv.src = u; lbv.play().catch(() => {});
    } else {
      lbv.pause(); lbv.removeAttribute('src'); lbv.hidden = true; lbi.hidden = false; lbi.src = u; lbi.alt = `Post by @${p.username}`;
    }
    const multi = p.items.length > 1;
    $('#lb-prev').hidden = $('#lb-next').hidden = !multi;
    $('#lb-dots').innerHTML = multi ? p.items.map((_, k) => `<button data-k="${k}" aria-label="Item ${k + 1}" ${k === slide ? 'aria-current="true"' : ''}></button>`).join('') : '';
    $('#lb-counter').textContent = `${slide + 1} / ${p.items.length}`;
    $('#lb-download-quick').href = u;
    $('#lb-download-quick').download = it.filename || 'media';
    $('#lb-download-btn').href = u;
    $('#lb-download-btn').download = it.filename || 'media';
    $('#lb-user').textContent = '@' + p.username;
    $('#lb-av').textContent = p.username.slice(0, 2).toUpperCase();
    $('#lb-code').textContent = p.shortcode + (multi ? ` · ${slide + 1} of ${p.items.length}` : '');
    $('#lb-date').textContent = fmtDate(it.downloadedAt);
    $('#lb-size').textContent = fmtBytes(it.fileSize) + (multi ? ` (post total ${fmtBytes(p.fileSize)})` : '');
    $('#lb-path').textContent = it.localPath;
    $('#lb-open-tab').href = u;
    $('#lb-copy-path').onclick = async () => { try { await navigator.clipboard.writeText(it.localPath); toast('Local path copied', 'success'); } catch { toast('Could not copy path', 'error'); } };
    $('#lb-copy-url').onclick = async () => { try { await navigator.clipboard.writeText(location.origin + u); toast('Media URL copied', 'success'); } catch { toast('Could not copy URL', 'error'); } };
    lb.classList.add('on');
    $('#lb-close').focus();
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
      const f = $$('#lb button:not([hidden]), #lb a:not([hidden]), #lb video[controls]:not([hidden])');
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
  if (prefStore.get('lb-zen') === 'true') $('#lb').classList.add('zen');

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
    if (nextUser === getGalleryUser()) return;
    store.setGalleryUser(nextUser);
  };
  $('#types').onclick = e => {
    const b = e.target.closest('button');
    if (!b) return;
    typeF = b.dataset.t;
    $$('#types .seg').forEach(x => x.setAttribute('aria-pressed', x === b));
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

  $('#mas').onclick = e => { const c = e.target.closest('.card:not(.is-skeleton)'); if (c) openLB(+c.dataset.i, 0); };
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
