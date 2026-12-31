import { $, $$, esc, fmtBytes, ic, pl, toast } from '../utils.js';
import { TAG } from '../state.js';

export function initActivityView({ store }) {
  let filter = 'all';
  let tailFilter = 'all';
  let follow = true;
  let streamPaused = false;
  let logSearchQuery = '';
  let activeLogKey = '';
  let lastInspectorTrigger = null;
  let traceCounts = new Array(60).fill(0);

  const getLogs = () => store.getState().logs;
  const logKey = l => (l && (l.shortcode || l.filename)) ? `${l.shortcode || ''}::${l.filename || ''}` : '';
  const safeTime = ts => {
    if (!ts) return '--:--:--';
    const d = new Date(ts);
    return Number.isNaN(d.getTime()) ? '--:--:--' : d.toLocaleTimeString([], { hour12: false });
  };
  const safeDateTime = ts => {
    if (!ts) return '—';
    const d = new Date(ts);
    return Number.isNaN(d.getTime()) ? '—' : d.toLocaleString();
  };

  const chipMarkup = status => {
    const [c, n] = TAG[status] || ['', String(status || '').toUpperCase()];
    return `<span class="s ${c}">${esc(n)}</span>`;
  };

  const lgRow = (l, i = -1) => {
    const [c, n] = TAG[l.status] || ['', String(l.status || '').toUpperCase()];
    const name = String(l.filename || '');
    const timeStr = safeTime(l.timestamp);
    const sizeStr = l.size ? fmtBytes(l.size, 1) : '—';
    const isSel = Boolean(activeLogKey && logKey(l) === activeLogKey);
    const errAttr = l.error ? ` title="${esc(l.error)}"` : '';
    return `<div class="lg ${isSel ? 'active-log' : ''}" data-idx="${i}" role="button" tabindex="0"${isSel ? ' aria-current="true"' : ''}${errAttr}>` +
      `<span class="t">${timeStr}</span>` +
      `<span class="u">@${esc(l.username || 'unknown')}</span>` +
      `<span class="f" title="${esc(name)}">${esc(name)}</span>` +
      `<span class="sz">${sizeStr}</span>` +
      `<span class="st"><span class="s ${c}">${esc(n)}</span></span>` +
      `</div>`;
  };

  function renderSummary() {
    const logs = getLogs();
    const { activeSync, online } = store.getState();
    const isOffline = online === false;
    const live = !isOffline && Boolean(activeSync && activeSync.isActive);
    let saved = 0;
    let skipped = 0;
    let failed = 0;
    for (const l of logs) {
      if (l.status === 'completed') saved++;
      else if (l.status === 'skipped') skipped++;
      else if (l.status === 'failed' || l.status === 'error') failed++;
    }

    const heading = $('#act-heading');
    const pill = $('#act-active-pill');
    const av = $('#act-av');
    const summary = $('#act-summary');
    if (heading) {
      heading.textContent = isOffline
        ? 'App offline'
        : live
          ? `Saving from @${activeSync.username || 'unknown'}`
          : 'Live Event Stream';
    }
    if (pill) pill.hidden = !live;
    if (av) {
      av.innerHTML = live && activeSync.username
        ? esc(activeSync.username.slice(0, 2).toUpperCase())
        : ic('act', 16);
    }
    if (summary) {
      if (isOffline) {
        const port = location.port || '19201';
        summary.innerHTML = `<span class="act-stat">Unreachable on localhost:${esc(port)}. Reconnecting…</span>`;
      } else {
        const prefix = live ? 'Active stream' : 'Listening for events';
        summary.innerHTML =
          `<span class="act-stat">${prefix}</span>` +
          `<span class="act-stats-group">` +
          `<span class="act-lead-sep" aria-hidden="true">·</span>` +
          `<span>${saved} saved</span>` +
          `<span aria-hidden="true">·</span>` +
          `<span>${skipped} skipped</span>` +
          `<span aria-hidden="true">·</span>` +
          `<span>${failed} failed</span>` +
          `</span>`;
      }
    }
  }

  function renderFeed(active) {
    const logs = getLogs();
    const indexed = logs.map((l, i) => ({ l, i }));
    const tailRows = indexed.filter(({ l }) =>
      tailFilter === 'all' ||
      (tailFilter === 'completed' && ['completed', 'downloading'].includes(l.status)) ||
      (tailFilter === 'skipped' && l.status === 'skipped')
    );
    const tailEl = $('#tail');
    if (tailEl) {
      tailEl.innerHTML = tailRows.length
        ? tailRows.slice(-8).map(({ l, i }) => lgRow(l, i)).join('')
        : `<p class="hint">No matching events in recent activity.</p>`;
    }
    const evCount = $('#evcount');
    if (evCount) evCount.textContent = pl(logs.length, 'event');
    renderSummary();

    if (streamPaused && active) return;
    const feed = $('#feed');
    if (activeLogKey) {
      const sel = findSelectedLog();
      if (sel) populateLogDrawer(sel);
      else closeLogDrawer({ restoreFocus: false });
    }
    if (!feed) return;
    const stick = feed.scrollHeight - feed.clientHeight <= feed.scrollTop + 30;
    if (!logs.length) {
      feed.innerHTML = `<p class="hint">Waiting for events from the browser extension…</p>`;
      return;
    }
    const q = logSearchQuery;
    const rows = [];
    logs.forEach((l, i) => {
      const matchStatus =
        filter === 'all' ||
        (filter === 'completed' && ['completed', 'downloading'].includes(l.status)) ||
        (filter === 'skipped' && l.status === 'skipped') ||
        (filter === 'error' && ['failed', 'error'].includes(l.status));
      const statusLabel = (TAG[l.status]?.[1] || '').toLowerCase();
      const user = (l.username || '').toLowerCase();
      const matchQuery =
        !q ||
        user.includes(q) ||
        `@${user}`.includes(q) ||
        (l.filename || '').toLowerCase().includes(q) ||
        (l.shortcode || '').toLowerCase().includes(q) ||
        (l.status || '').toLowerCase().includes(q) ||
        statusLabel.includes(q) ||
        (l.error || '').toLowerCase().includes(q);
      if (matchStatus && matchQuery) rows.push(lgRow(l, i));
    });
    feed.innerHTML = rows.join('') || `<p class="hint">No events match this filter.</p>`;
    if (follow && (stick || active)) feed.scrollTop = feed.scrollHeight;
  }

  function traceBarsMarkup(b, height, maxVal) {
    const idleH = Math.max(2, Math.round(height * 0.08));
    return b.map((v, i) => {
      const h = v > 0 ? Math.max(4, Math.round((v / maxVal) * (height - 4))) : idleH;
      const cls = v > 0 ? 'tb-bar' : 'tb-idle';
      return `<rect data-i="${i}" class="${cls}" x="${i * 10 + 1}" y="${height - h}" width="7" height="${h}" rx="1"/>`;
    }).join('');
  }

  function trace() {
    const logs = getLogs();
    const now = Date.now();
    const b = new Array(60).fill(0);
    logs.forEach(l => {
      const a = Math.floor((now - new Date(l.timestamp)) / 1000);
      if (a >= 0 && a < 60) b[59 - a]++;
    });
    traceCounts = b;
    const total = b.reduce((a, c) => a + c, 0);
    const maxVal = Math.max(2, ...b);
    const overviewSvg = $('#trace');
    if (overviewSvg) overviewSvg.innerHTML = traceBarsMarkup(b, 40, maxVal);
    if ($('#trace-n')) $('#trace-n').textContent = pl(total, 'event');

    const liveSvg = $('#live-trace');
    if (liveSvg) liveSvg.innerHTML = traceBarsMarkup(b, 56, maxVal);
    if ($('#act-trace-n')) $('#act-trace-n').textContent = pl(total, 'event');
    if ($('#act-trace-rate')) $('#act-trace-rate').textContent = `${(total / 60).toFixed(1)} ev/s`;
  }

  function findSelectedLog() {
    if (!activeLogKey) return null;
    return getLogs().find(l => logKey(l) === activeLogKey) || null;
  }

  function populateLogDrawer(l) {
    if ($('#ld-empty')) $('#ld-empty').hidden = true;
    if ($('#ld-detail')) $('#ld-detail').hidden = false;
    if ($('#log-drawer-copy')) $('#log-drawer-copy').disabled = false;
    if ($('#log-drawer-close')) $('#log-drawer-close').hidden = false;
    if ($('#ld-status-chip')) $('#ld-status-chip').innerHTML = chipMarkup(l.status);
    if ($('#ld-user')) $('#ld-user').textContent = '@' + (l.username || 'unknown');
    if ($('#ld-file')) {
      $('#ld-file').textContent = l.filename || '—';
      $('#ld-file').title = l.filename || '';
    }
    if ($('#ld-time')) $('#ld-time').textContent = safeDateTime(l.timestamp);
    if ($('#log-drawer-json')) $('#log-drawer-json').textContent = JSON.stringify(l, null, 2);
  }

  function openLogDrawer(idx, { focusClose = false } = {}) {
    const l = getLogs()[idx];
    if (!l) return;
    const key = logKey(l);
    if (!key) return;
    activeLogKey = key;
    lastInspectorTrigger = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    populateLogDrawer(l);
    const logs = getLogs();
    $$('.lg').forEach(el => {
      const match = logKey(logs[+el.dataset.idx]) === activeLogKey;
      el.classList.toggle('active-log', match);
      if (match) el.setAttribute('aria-current', 'true');
      else el.removeAttribute('aria-current');
    });
    if (focusClose && $('#log-drawer-close')) $('#log-drawer-close').focus();
  }

  function closeLogDrawer({ restoreFocus = false } = {}) {
    const prevKey = activeLogKey;
    activeLogKey = '';
    if ($('#ld-empty')) $('#ld-empty').hidden = false;
    if ($('#ld-detail')) $('#ld-detail').hidden = true;
    if ($('#log-drawer-copy')) $('#log-drawer-copy').disabled = true;
    if ($('#log-drawer-close')) $('#log-drawer-close').hidden = true;
    const logs = getLogs();
    let restoreEl = null;
    $$('.lg').forEach(el => {
      if (!restoreEl && prevKey && el.closest('#feed') && logKey(logs[+el.dataset.idx]) === prevKey) {
        restoreEl = el;
      }
      el.classList.remove('active-log');
      el.removeAttribute('aria-current');
    });
    if (restoreFocus) {
      if (restoreEl) restoreEl.focus();
      else if (lastInspectorTrigger && lastInspectorTrigger.isConnected) lastInspectorTrigger.focus();
      else if ($('#feed')) $('#feed').focus();
    }
    lastInspectorTrigger = null;
  }

  function renderAccountsList() {
    const { dashAccQuery, accounts } = store.getState();
    const q = (dashAccQuery || '').toLowerCase();
    const list = accounts.filter(x => !q || (x.username || '').toLowerCase().includes(q));
    const max = Math.max(1, ...accounts.map(x => x.count || 0));
    const accEl = $('#accounts');
    if (!accEl) return;
    accEl.innerHTML = list.length
      ? list.map(x => {
          const count = Number(x.count || 0).toLocaleString();
          const name = x.username || 'unknown';
          return `<div class="prow">` +
            `<div class="prow-id"><span class="av">${esc(name.slice(0, 2))}</span><b>@${esc(name)}</b></div>` +
            `<span class="prow-count mono tabular">${count} saved</span>` +
            `<div class="meter"><i style="width:${(x.count || 0) / max * 100}%"></i></div>` +
            `<button type="button" class="btn" data-user="${esc(name)}">View media</button>` +
            `</div>`;
        }).join('')
      : `<p class="empty">${accounts.length ? 'No accounts match search' : 'Nothing archived yet. Browse an Instagram profile with the extension active.'}</p>`;
  }

  /* Store Subscriptions */
  store.subscribe('statsUpdated', ({ activeSync }) => {
    renderFeed(Boolean(activeSync && activeSync.isActive));
    trace();
  });

  store.subscribe('syncEvent', ({ live }) => {
    renderFeed(live);
    trace();
  });

  store.subscribe('logsUpdated', () => {
    const { activeSync } = store.getState();
    renderFeed(Boolean(activeSync && activeSync.isActive));
    trace();
  });

  store.subscribe('connectionChanged', () => renderSummary());
  store.subscribe('accountsUpdated', () => renderAccountsList());

  /* DOM Event Handlers */
  if ($('#stream-toggle')) {
    $('#stream-toggle').onclick = () => {
      streamPaused = !streamPaused;
      const btn = $('#stream-toggle');
      const lbl = $('#stream-toggle-lbl');
      btn.classList.toggle('paused', streamPaused);
      btn.classList.toggle('live', !streamPaused);
      btn.classList.toggle('on', !streamPaused);
      btn.setAttribute('aria-label', streamPaused ? 'Paused, click to resume live feed' : 'Live feed active, click to pause');
      btn.setAttribute('title', streamPaused ? 'Resume live event feed' : 'Pause live event feed');
      if (lbl) lbl.textContent = streamPaused ? 'Paused' : 'Live';
      toast(streamPaused ? 'Live feed paused (events still buffering)' : 'Live feed resumed', 'info');
      if (!streamPaused) renderFeed(true);
    };
  }

  let logSearchTimer;
  if ($('#log-search')) {
    $('#log-search').oninput = e => {
      clearTimeout(logSearchTimer);
      logSearchTimer = setTimeout(() => {
        logSearchQuery = e.target.value.trim().toLowerCase();
        renderFeed(false);
      }, 100);
    };
  }

  if ($('#log-drawer-close')) $('#log-drawer-close').onclick = () => closeLogDrawer({ restoreFocus: true });
  if ($('#log-drawer-copy')) {
    $('#log-drawer-copy').onclick = async () => {
      const l = findSelectedLog();
      if (!l) return;
      try {
        await navigator.clipboard.writeText(JSON.stringify(l, null, 2));
        toast('Event JSON copied to clipboard', 'success');
      } catch {
        toast('Could not copy JSON', 'error');
      }
    };
  }

  const bindRowClick = el => {
    if (!el) return;
    el.onclick = e => {
      const row = e.target.closest('.lg[data-idx]');
      if (!row || +row.dataset.idx < 0) return;
      const fromTail = el.id === 'tail';
      if (fromTail) store.setView('activity');
      openLogDrawer(+row.dataset.idx, { focusClose: fromTail });
    };
    el.onkeydown = e => {
      if (e.key === 'Enter' || e.key === ' ') {
        const row = e.target.closest('.lg[data-idx]');
        if (row && +row.dataset.idx >= 0) {
          e.preventDefault();
          const fromTail = el.id === 'tail';
          if (fromTail) store.setView('activity');
          openLogDrawer(+row.dataset.idx, { focusClose: fromTail });
        }
      }
    };
  };
  bindRowClick($('#feed'));
  bindRowClick($('#tail'));

  if ($('#tail-filters')) {
    $('#tail-filters').onclick = e => {
      const b = e.target.closest('button');
      if (!b) return;
      $$('#tail-filters .seg').forEach(x => {
        const on = x === b;
        x.classList.toggle('on', on);
        x.setAttribute('aria-pressed', String(on));
      });
      tailFilter = b.dataset.tf;
      renderFeed(false);
    };
  }

  if ($('#trace')) {
    $('#trace').onmousemove = e => {
      const rect = $('#trace').getBoundingClientRect();
      const x = e.clientX - rect.left;
      const idx = Math.min(59, Math.max(0, Math.floor((x / rect.width) * 60)));
      const tip = $('#trace-tip');
      if (!tip) return;
      tip.style.left = `${(idx / 60) * 100}%`;
      tip.style.opacity = '1';
      tip.textContent = `${59 - idx}s ago: ${traceCounts[idx]} events/sec`;
    };
    $('#trace').onmouseleave = () => { if ($('#trace-tip')) $('#trace-tip').style.opacity = '0'; };
  }

  if ($('#filters')) {
    $('#filters').onclick = e => {
      const b = e.target.closest('button');
      if (!b) return;
      $$('#filters .seg').forEach(x => {
        const on = x === b;
        x.classList.toggle('on', on);
        x.setAttribute('aria-pressed', String(on));
      });
      filter = b.dataset.f;
      renderFeed(false);
    };
  }

  if ($('#autoscroll')) {
    $('#autoscroll').onclick = e => {
      follow = !follow;
      e.currentTarget.classList.toggle('on', follow);
      e.currentTarget.setAttribute('aria-pressed', String(follow));
      e.currentTarget.textContent = 'Follow: ' + (follow ? 'on' : 'off');
      if (follow && $('#feed')) $('#feed').scrollTop = $('#feed').scrollHeight;
    };
  }
  if ($('#clearlog')) {
    $('#clearlog').onclick = () => {
      store.clearLogs();
      closeLogDrawer();
    };
  }
  if ($('#copylog')) {
    $('#copylog').onclick = async () => {
      const logs = getLogs();
      if (!logs.length) return toast('No events to copy');
      try {
        await navigator.clipboard.writeText(
          logs.map(l => {
            const d = l.timestamp ? new Date(l.timestamp) : null;
            const iso = d && !Number.isNaN(d.getTime()) ? d.toISOString() : '';
            return `[${iso}] [${String(l.status).toUpperCase()}] @${l.username} ${l.filename} ${l.size ? fmtBytes(l.size, 1) : ''}`;
          }).join('\n')
        );
        toast('Event log copied to clipboard', 'success');
      } catch { toast('Could not copy log', 'error'); }
    };
  }

  if ($('#dash-acc-search')) {
    $('#dash-acc-search').oninput = e => {
      store.setDashAccQuery(e.target.value.trim().toLowerCase());
      renderAccountsList();
    };
  }
  if ($('#accounts')) {
    $('#accounts').onclick = e => {
      const b = e.target.closest('[data-user]');
      if (b) {
        store.setGalleryUser(b.dataset.user);
        store.setView('gallery');
      }
    };
  }

  function handleKeydown(e) {
    if (store.getState().activeView !== 'activity') return false;
    if ($('#confirm-modal')?.classList.contains('on') || $('#lb')?.classList.contains('on')) return false;
    if (activeLogKey && e.key === 'Escape') {
      closeLogDrawer({ restoreFocus: true });
      return true;
    }
    return false;
  }

  return {
    renderFeed,
    renderSummary,
    trace,
    openLogDrawer,
    closeLogDrawer,
    renderAccountsList,
    handleKeydown,
  };
}
