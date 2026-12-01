import test from 'node:test';
import assert from 'node:assert/strict';
import { createDaemonClient } from '../js/api.js';
import {
  buildCardMediaMarkup,
  createVideoFallbackObserver,
  createInfiniteScrollObserver,
  computeMasonryColumnCount,
  distributeMasonryColumns,
  shouldRebalanceMasonry,
  createAspectRatioCache,
  createGalleryLoader,
} from '../js/views/gallery.js';

test('buildCardMediaMarkup renders lazy img thumbnail for videos and photo img for images', () => {
  const client = createDaemonClient({ baseUrl: 'http://localhost:19201' });

  const videoMarkup = buildCardMediaMarkup(
    { relativePath: 'alice\\clip_1.mp4' },
    { username: 'alice', isVideo: true, client, index: 8 },
  );
  assert.match(videoMarkup, /<img class="vid-thumb"/);
  assert.match(videoMarkup, /src="http:\/\/localhost:19201\/api\/thumb\/alice\/clip_1\.mp4"/);
  assert.match(videoMarkup, /data-video-src="http:\/\/localhost:19201\/api\/media\/alice\/clip_1\.mp4"/);
  assert.match(videoMarkup, /loading="lazy"/);
  assert.doesNotMatch(videoMarkup, /<video/);

  const photoMarkup = buildCardMediaMarkup(
    { relativePath: 'alice\\photo_1.jpg' },
    { username: 'alice', isVideo: false, client, index: 0 },
  );
  assert.match(photoMarkup, /<img src="http:\/\/localhost:19201\/api\/media\/alice\/photo_1\.jpg"/);
  assert.match(photoMarkup, /fetchpriority="high"/);
  assert.doesNotMatch(photoMarkup, /vid-thumb/);
});

test('createVideoFallbackObserver activates metadata preload and unobserves intersecting videos', () => {
  const observed = [];
  const unobserved = [];
  let observerCb = null;

  class MockIntersectionObserver {
    constructor(cb, options) {
      observerCb = cb;
      this.options = options;
    }
    observe(el) { observed.push(el); }
    unobserve(el) { unobserved.push(el); }
    disconnect() { this.disconnected = true; }
  }

  const obs = createVideoFallbackObserver({ IntersectionObserverImpl: MockIntersectionObserver });
  const attrs = {};
  const vidA = {
    preload: 'none',
    dataset: { src: '/api/media/a.mp4#t=0.001' },
    getAttribute: k => attrs[k] ?? null,
    setAttribute: (k, v) => { attrs[k] = v; },
  };
  const vidB = {
    preload: 'none',
    dataset: { src: '/api/media/b.mp4#t=0.001' },
    getAttribute: () => null,
    setAttribute: () => { throw new Error('should not activate non-intersecting video'); },
  };

  obs.observe(vidA);
  obs.observe(vidB);
  assert.equal(observed.length, 2);

  observerCb(
    [
      { target: vidA, isIntersecting: true, intersectionRatio: 0.5 },
      { target: vidB, isIntersecting: false, intersectionRatio: 0 },
    ],
    { unobserve: el => unobserved.push(el) },
  );

  assert.equal(vidA.preload, 'metadata');
  assert.equal(attrs.src, '/api/media/a.mp4#t=0.001');
  assert.deepEqual(unobserved, [vidA]);
});

test('computeMasonryColumnCount matches density breakpoints and container widths', () => {
  assert.equal(computeMasonryColumnCount(0, 'standard'), 1);
  assert.equal(computeMasonryColumnCount(220, 'standard'), 1);
  assert.equal(computeMasonryColumnCount(453, 'standard'), 1);
  assert.equal(computeMasonryColumnCount(454, 'standard'), 2);
  assert.equal(computeMasonryColumnCount(950, 'standard'), 4);
  assert.equal(computeMasonryColumnCount(950, 'compact'), 6);
  assert.equal(computeMasonryColumnCount(950, 'large'), 2);
});

test('distributeMasonryColumns flows horizontally left-to-right and supports incremental append', () => {
  const items = [
    { id: 'p0', h: 300 },
    { id: 'p1', h: 120 },
    { id: 'p2', h: 200 },
    { id: 'p3', h: 100 },
    { id: 'p4', h: 100 },
  ];

  const { columns, heights } = distributeMasonryColumns(items, 3, item => item.h);
  // First row goes left-to-right across columns 0, 1, 2
  assert.equal(columns[0][0].item.id, 'p0');
  assert.equal(columns[1][0].item.id, 'p1');
  assert.equal(columns[2][0].item.id, 'p2');
  // Shortest after row 1 is col 1 (120), then col 2 (200) since col 1 becomes 220
  assert.equal(columns[1][1].item.id, 'p3');
  assert.equal(columns[2][1].item.id, 'p4');
  assert.deepEqual(heights, [300, 220, 300]);

  // Incremental append places p5 into shortest column (col 1 at 220) without moving earlier cards
  const next = distributeMasonryColumns([{ id: 'p5', h: 90 }], 3, item => item.h, heights);
  assert.equal(next.columns[1][0].item.id, 'p5');
  assert.deepEqual(next.heights, [300, 310, 300]);
});

test('createAspectRatioCache normalizes paths, persists ratios, and evicts LRU entries', () => {
  const storeData = new Map();
  const mockStorage = {
    getItem: k => storeData.get(k) ?? null,
    setItem: (k, v) => storeData.set(k, v),
  };

  const cache = createAspectRatioCache({ storage: mockStorage, maxEntries: 2 });
  assert.equal(cache.set('\\alice\\a.jpg', 1080, 1350), true);
  assert.equal(cache.getRatioString('alice/a.jpg'), '1080 / 1350');
  assert.ok(Math.abs(cache.getRatio('alice/a.jpg') - 0.8) < 1e-6);

  cache.set('alice/b.jpg', 1000, 1000);
  // Touch a.jpg so b.jpg becomes least-recently used
  assert.ok(cache.get('alice/a.jpg'));
  cache.set('alice/c.jpg', 1080, 1920);

  assert.equal(cache.size, 2);
  assert.equal(cache.get('alice/b.jpg'), null);
  assert.equal(cache.getRatioString('alice/a.jpg'), '1080 / 1350');
  assert.equal(cache.getRatioString('alice/c.jpg'), '1080 / 1920');
});

test('createGalleryLoader caches prefetch, derives complete profiles, and guards stale profile switches', async () => {
  const calls = [];
  const sampleRows = [
    { shortcode: 'SC1', username: 'alice', filename: 'a.jpg', fileSize: 100, downloadedAt: '2026-01-02T00:00:00Z' },
    { shortcode: 'SC2', username: 'bob', filename: 'b.jpg', fileSize: 200, downloadedAt: '2026-01-01T00:00:00Z' },
  ];

  const client = {
    async listDownloads({ page, limit, username }) {
      calls.push({ page, limit, username: username || '' });
      return username ? sampleRows.filter(r => r.username === username) : sampleRows;
    },
  };

  const loader = createGalleryLoader({ client, limit: 200 });
  const pre = await loader.prefetch();
  assert.equal(pre.fromCache, false);
  assert.equal(pre.scope.posts.length, 2);

  // Subsequent loadScope(null) hits cache with zero extra requests
  const cachedAll = await loader.loadScope(null);
  assert.equal(cachedAll.fromCache, true);
  assert.equal(calls.length, 1);

  // Complete all-scope (length < limit) derives profile scope locally with zero requests
  const aliceDerived = await loader.loadScope('alice');
  assert.equal(aliceDerived.fromCache, true);
  assert.equal(aliceDerived.scope.posts.length, 1);
  assert.equal(calls.length, 1);

  // Race guard: simulate slow alice request followed quickly by bob request (limit=1 so hasMore=true)
  const deferred = {};
  const racingClient = {
    listDownloads({ username, signal }) {
      return new Promise((resolve, reject) => {
        if (signal) {
          signal.addEventListener('abort', () => {
            const err = new Error('Aborted');
            err.name = 'AbortError';
            reject(err);
          });
        }
        deferred[username || 'all'] = { resolve, signal };
      });
    },
  };

  const racingLoader = createGalleryLoader({ client: racingClient, limit: 1 });
  const pAlice = racingLoader.loadScope('alice');
  const pBob = racingLoader.loadScope('bob');

  assert.equal(deferred.alice.signal.aborted, true);
  assert.equal(deferred.bob.signal.aborted, false);

  deferred.bob.resolve([{ shortcode: 'SC_BOB', username: 'bob', filename: 'b.jpg', fileSize: 50, downloadedAt: '2026-01-03T00:00:00Z' }]);
  const bobRes = await pBob;
  const aliceRes = await pAlice;

  assert.equal(bobRes.stale, false);
  assert.equal(bobRes.scope.username, 'bob');
  assert.equal(aliceRes.aborted, true);
  assert.equal(aliceRes.scope, null);

  // Invalidation marks cache dirty so next load refetches
  racingLoader.invalidateAll();
  assert.equal(racingLoader.isReady('bob'), false);
});

test('createInfiniteScrollObserver triggers onLoadMore on intersection and supports refresh', () => {
  const observed = [];
  const unobserved = [];
  let observerCb = null;

  class MockIntersectionObserver {
    constructor(cb, options) {
      observerCb = cb;
      this.options = options;
    }
    observe(el) { observed.push(el); }
    unobserve(el) { unobserved.push(el); }
    disconnect() { this.disconnected = true; }
  }

  let loadCalls = 0;
  const sentinel = { id: 'gl-more-wrap' };
  const obs = createInfiniteScrollObserver({
    IntersectionObserverImpl: MockIntersectionObserver,
    rootMargin: '400px',
    onLoadMore: () => { loadCalls += 1; },
  });

  obs.observe(sentinel);
  assert.deepEqual(observed, [sentinel]);

  observerCb([{ target: sentinel, isIntersecting: false, intersectionRatio: 0 }]);
  assert.equal(loadCalls, 0);

  observerCb([{ target: sentinel, isIntersecting: true, intersectionRatio: 0.1 }]);
  assert.equal(loadCalls, 1);

  obs.refresh();
  assert.deepEqual(unobserved, [sentinel]);
  assert.deepEqual(observed, [sentinel, sentinel]);
});

test('shouldRebalanceMasonry enforces skew threshold, hidden fallback, and hover/lightbox guardrails', () => {
  assert.deepEqual(shouldRebalanceMasonry([1200, 1100, 1050]), { rebalance: false, deferred: false, skew: 150 });
  assert.deepEqual(shouldRebalanceMasonry([1600, 1000, 1200]), { rebalance: true, deferred: false, skew: 600 });
  assert.deepEqual(shouldRebalanceMasonry([0, 0, 0]), { rebalance: false, deferred: false, skew: 0 });
  assert.deepEqual(shouldRebalanceMasonry([1600, 1000, 1200], { isHovering: true }), { rebalance: false, deferred: true, skew: 0 });
  assert.deepEqual(shouldRebalanceMasonry([1600, 1000, 1200], { isLightboxOpen: true }), { rebalance: false, deferred: true, skew: 0 });
  assert.deepEqual(shouldRebalanceMasonry([1600, 1000, 1200], { isAppending: true }), { rebalance: false, deferred: true, skew: 0 });
});
