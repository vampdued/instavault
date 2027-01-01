import { $, $$, esc, fmtBytes, ic, isVid, pl, toast, confirmModal, busy, triggerBlobDownload } from '../utils.js';

function fmtCompactDate(s) {
  if (!s) return '—';
  const d = new Date(s);
  if (Number.isNaN(d.getTime())) return '—';
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function csvCell(val) {
  let s = String(val ?? '');
  if (/^[=+\-@\t\r]/.test(s)) s = "'" + s;
  return `"${s.replace(/"/g, '""')}"`;
}

export function initDownloadsView({ client, store }) {
  let rawDownloads = [];
  let rawSkipped = [];
  let dlQuery = '';
  let dlTypeFilter = 'all';
  let dlSortCol = 'date';
  let dlSortDir = 'desc';
  const dlSelected = new Set();
  let dlPage = 1;
  const dlLimit = 100;
  let activeTabSkipped = false;

  const rowId = i => String(i.id ?? i.filename ?? '');

  function buildCarouselMap(items) {
    const groups = new Map();
    for (const it of items) {
      if (!it.shortcode) continue;
      if (!groups.has(it.shortcode)) groups.set(it.shortcode, []);
      groups.get(it.shortcode).push(it);
    }
    const meta = new Map();
    for (const list of groups.values()) {
      if (list.length <= 1) continue;
      const ordered = [...list].sort((a, b) => String(a.filename || '').localeCompare(String(b.filename || '')));
      ordered.forEach((it, idx) => {
        meta.set(rowId(it), { pos: idx + 1, total: ordered.length });
      });
    }
    return meta;
  }

  function mediaTypeFor(item, carouselMeta) {
    const c = carouselMeta.get(rowId(item));
    if (c) return { kind: 'carousel', label: `CAROUSEL ${c.pos}/${c.total}`, isReel: false };
    const name = String(item.filename || '');
    if (isVid(name)) {
      const reel = /(?:^|[_-])reel(?:[_.-]|$)/i.test(name);
      return { kind: 'video', label: reel ? 'REEL' : 'VIDEO', isReel: reel };
    }
    return { kind: 'photo', label: 'PHOTO', isReel: false };
  }

  function getFilteredDownloads() {
    const carouselMeta = buildCarouselMap(rawDownloads);
    const q = dlQuery.toLowerCase();
    const list = rawDownloads.filter(i => {
      const matchQuery =
        !q ||
        (i.username || '').toLowerCase().includes(q) ||
        `@${(i.username || '').toLowerCase()}`.includes(q) ||
        (i.filename || '').toLowerCase().includes(q) ||
        (i.localPath || '').toLowerCase().includes(q) ||
        (i.shortcode || '').toLowerCase().includes(q);
      if (!matchQuery) return false;
      if (dlTypeFilter === 'all') return true;
      const info = mediaTypeFor(i, carouselMeta);
      return info.kind === dlTypeFilter;
    });
    return { list: sortDownloads(list), carouselMeta };
  }

  function sortDownloads(list) {
    return list.toSorted((a, b) => {
      let vA, vB;
      if (dlSortCol === 'date') { vA = new Date(a.downloadedAt || 0).getTime() || 0; vB = new Date(b.downloadedAt || 0).getTime() || 0; }
      else if (dlSortCol === 'user') { vA = (a.username || '').toLowerCase(); vB = (b.username || '').toLowerCase(); }
      else if (dlSortCol === 'file') { vA = (a.filename || '').toLowerCase(); vB = (b.filename || '').toLowerCase(); }
      else if (dlSortCol === 'size') { vA = a.fileSize || 0; vB = b.fileSize || 0; }
      if (vA < vB) return dlSortDir === 'asc' ? -1 : 1;
      if (vA > vB) return dlSortDir === 'asc' ? 1 : -1;
      return 0;
    });
  }

  function updateTabCounts() {
    const st = store.getState().stats || {};
    const savedTotal = Number(st.totalDownloads ?? rawDownloads.length) || 0;
    const skipTotal = Number(st.totalSkipped ?? rawSkipped.length) || 0;
    if ($('#dl-tab-saved-n')) $('#dl-tab-saved-n').textContent = savedTotal.toLocaleString();
    if ($('#dl-tab-skip-n')) $('#dl-tab-skip-n').textContent = skipTotal.toLocaleString();
    if ($('#dl-skip-total-chip')) {
      $('#dl-skip-total-chip').textContent = rawSkipped.length < skipTotal
        ? `${rawSkipped.length.toLocaleString()} loaded of ${skipTotal.toLocaleString()}`
        : pl(skipTotal, 'entry', 'entries');
    }
    if ($('#dl-skip-preview-n')) $('#dl-skip-preview-n').textContent = `(${skipTotal.toLocaleString()})`;
  }

  function updateSortHeaders() {
    $$('#panel-d th[data-sort]').forEach(th => {
      const col = th.dataset.sort;
      const isCur = col === dlSortCol;
      th.classList.toggle('sorted', isCur);
      th.setAttribute('aria-sort', isCur ? (dlSortDir === 'asc' ? 'ascending' : 'descending') : 'none');
      const arr = th.querySelector('.s-arr');
      if (arr) arr.textContent = isCur ? (dlSortDir === 'asc' ? '↑' : '↓') : '↕';
    });
  }

  function updateBulkBar() {
    const bar = $('#dl-bulk-bar');
    const countEl = $('#dl-selected-count');
    const allBox = $('#dl-select-all');
    if (bar && countEl) {
      countEl.textContent = dlSelected.size.toLocaleString();
      bar.hidden = activeTabSkipped || dlSelected.size === 0;
    }
    if (allBox) {
      const visibleBoxes = $$('.dl-row-cb');
      const selectedVisible = visibleBoxes.filter(cb => dlSelected.has(cb.dataset.id)).length;
      allBox.checked = visibleBoxes.length > 0 && selectedVisible === visibleBoxes.length;
      allBox.indeterminate = selectedVisible > 0 && selectedVisible < visibleBoxes.length;
    }
  }

  function exportCSV(items) {
    if (!items.length) { toast('No records to export', 'error'); return; }
    const header = ['Saved_At', 'Username', 'Filename', 'File_Size_Bytes', 'Local_Path'];
    const rows = items.map(i => [
      csvCell(i.downloadedAt),
      csvCell(i.username),
      csvCell(i.filename),
      Number(i.fileSize) || 0,
      csvCell(i.localPath),
    ]);
    const csvText = [header.join(','), ...rows.map(r => r.join(','))].join('\n');
    const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
    triggerBlobDownload(blob, `instavault_saved_${Date.now()}.csv`);
    toast(`Exported ${pl(items.length, 'record')} to CSV`, 'success');
  }

  function renderSkippedPreview() {
    const strip = $('#dl-skipped-preview');
    const box = $('#dl-skip-preview-rows');
    if (!strip || !box) return;
    if (!rawSkipped.length || activeTabSkipped) {
      strip.hidden = true;
      box.innerHTML = '';
      return;
    }
    strip.hidden = false;
    const latest = rawSkipped.slice(0, 2);
    box.innerHTML = latest.map(i =>
      `<div class="dl-skip-row">` +
        `<span class="dl-skip-date mono tabular mu">${esc(fmtCompactDate(i.skippedAt))}</span>` +
        `<span class="dl-user-cell">@${esc(i.username)}</span>` +
        `<span class="dl-file-name" title="${esc(i.filename)}">${esc(i.filename)}</span>` +
        `<span class="dl-skip-reason"><span class="dl-ring-wn" aria-hidden="true"></span>Reason: Already exists</span>` +
        `<button type="button" class="btn dng dl-btn-xs" data-skip-id="${esc(i.id)}">Remove</button>` +
      `</div>`
    ).join('');
  }

  function renderDownloads() {
    const { list, carouselMeta } = getFilteredDownloads();
    const tbody = $('#tbody-d');
    if (tbody) {
      tbody.innerHTML = list.length ? list.map(i => {
        const id = rowId(i);
        const isSel = dlSelected.has(id);
        const type = mediaTypeFor(i, carouselMeta);
        const thumb = i.relativePath
          ? `<img class="dl-thumb" src="${esc(client.thumbUrl(i))}" alt="" loading="lazy" decoding="async">`
          : ic(type.kind === 'video' ? 'play' : 'photo', 14);
        return `<tr class="${isSel ? 'selected' : ''}">` +
          `<td class="col-cb"><input type="checkbox" class="dl-row-cb iv-checkbox" data-id="${esc(id)}" aria-label="Select ${esc(i.filename)}" ${isSel ? 'checked' : ''}></td>` +
          `<td class="col-media"><div class="dl-thumb-wrap" data-fallback="${type.kind === 'video' ? 'play' : 'photo'}">${thumb}</div></td>` +
          `<td class="dl-file-cell"><span class="dl-file-name" title="${esc(i.filename)}">${esc(i.filename)}</span><span class="dl-file-path" title="${esc(i.localPath)}">${esc(i.localPath)}</span></td>` +
          `<td class="dl-user-cell">@${esc(i.username)}</td>` +
          `<td class="col-type"><span class="dl-type-badge${type.isReel ? ' is-reel' : ''}">${esc(type.label)}</span></td>` +
          `<td class="num mono mu">${fmtBytes(i.fileSize, 1)}</td>` +
          `<td class="num mono mu">${esc(fmtCompactDate(i.downloadedAt))}</td>` +
          `<td class="num"><button type="button" class="btn dl-btn-sm dl-copy-one" data-path="${esc(i.localPath || '')}" title="Copy local path">${ic('copy', 14)}Copy path</button></td>` +
        `</tr>`;
      }).join('') : `<tr><td colspan="8" class="empty">${rawDownloads.length ? 'No items match filter.' : 'No saved items recorded yet.'}</td></tr>`;
    }
    const showing = $('#dl-showing');
    if (showing) {
      const total = Number(store.getState().stats?.totalDownloads ?? rawDownloads.length) || 0;
      const shown = list.length;
      showing.textContent = dlQuery || dlTypeFilter !== 'all'
        ? `Showing ${shown.toLocaleString()} matching item${shown === 1 ? '' : 's'} (${rawDownloads.length.toLocaleString()} loaded of ${total.toLocaleString()})`
        : `Showing ${rawDownloads.length.toLocaleString()} of ${total.toLocaleString()} saved items`;
    }
    updateTabCounts();
    updateSortHeaders();
    updateBulkBar();
    renderSkippedPreview();
  }

  function renderSkipped() {
    const q = dlQuery.toLowerCase();
    const list = rawSkipped.filter(i =>
      !q ||
      (i.username || '').toLowerCase().includes(q) ||
      `@${(i.username || '').toLowerCase()}`.includes(q) ||
      (i.filename || '').toLowerCase().includes(q)
    );
    const tbody = $('#tbody-s');
    if (tbody) {
      tbody.innerHTML = list.length
        ? list.map(i =>
            `<tr>` +
              `<td class="mono mu">${esc(fmtCompactDate(i.skippedAt))}</td>` +
              `<td class="dl-user-cell">@${esc(i.username)}</td>` +
              `<td class="dl-file-cell"><span class="dl-file-name" title="${esc(i.filename)}">${esc(i.filename)}</span></td>` +
              `<td><span class="tag"><span class="dl-ring-wn" aria-hidden="true"></span>Already exists</span></td>` +
              `<td class="num"><button type="button" class="btn dng dl-btn-sm" data-id="${esc(i.id)}">Remove</button></td>` +
            `</tr>`
          ).join('')
        : `<tr><td colspan="5" class="empty">${rawSkipped.length ? 'No items match filter.' : 'No skipped duplicates.'}</td></tr>`;
    }
    updateTabCounts();
    renderSkippedPreview();
  }

  async function loadDownloads(append = false) {
    try {
      if (!append) dlPage = 1;
      const batch = await client.listDownloads({ page: dlPage, limit: dlLimit });
      rawDownloads = append ? rawDownloads.concat(batch) : batch;
      const validIds = new Set(rawDownloads.map(rowId));
      for (const id of [...dlSelected]) {
        if (!validIds.has(id)) dlSelected.delete(id);
      }
      const wrap = $('#dl-more-wrap');
      if (wrap) wrap.hidden = batch.length < dlLimit;
      renderDownloads();
    } catch (e) { console.error(e); }
  }

  async function loadSkipped() {
    try {
      rawSkipped = await client.listSkipped({ limit: 100 });
      renderSkipped();
    } catch (e) { console.error(e); }
  }

  function tabs(skipped, { focusTab = false } = {}) {
    activeTabSkipped = Boolean(skipped);
    const tabD = $('#tab-d');
    const tabS = $('#tab-s');
    tabD?.setAttribute('aria-selected', String(!activeTabSkipped));
    tabD?.setAttribute('tabindex', activeTabSkipped ? '-1' : '0');
    tabD?.classList.toggle('on', !activeTabSkipped);
    tabS?.setAttribute('aria-selected', String(activeTabSkipped));
    tabS?.setAttribute('tabindex', activeTabSkipped ? '0' : '-1');
    tabS?.classList.toggle('on', activeTabSkipped);
    if ($('#dl-search')) {
      $('#dl-search').setAttribute('aria-label', activeTabSkipped ? 'Search skipped duplicates' : 'Search saved table');
    }
    if ($('#panel-d')) $('#panel-d').hidden = activeTabSkipped;
    if ($('#panel-s')) $('#panel-s').hidden = !activeTabSkipped;
    if ($('#clear-d')) $('#clear-d').hidden = activeTabSkipped;
    if ($('#clear-s')) $('#clear-s').hidden = !activeTabSkipped;
    if ($('#dl-type-filters')) $('#dl-type-filters').hidden = activeTabSkipped;
    if ($('#dl-export-btn')) $('#dl-export-btn').hidden = activeTabSkipped;
    updateBulkBar();
    renderSkippedPreview();
    if (focusTab) (activeTabSkipped ? tabS : tabD)?.focus();
    if (activeTabSkipped) loadSkipped();
    else loadDownloads();
  }

  /* Store Subscriptions */
  store.subscribe('viewChanged', ({ view }) => {
    if (view === 'downloads') {
      loadDownloads();
      loadSkipped();
    }
  });

  store.subscribe('statsUpdated', () => {
    updateTabCounts();
    if (store.getState().activeView === 'downloads' && !activeTabSkipped) {
      renderDownloads();
    }
  });

  store.subscribe('downloadsCountChanged', ({ activeView }) => {
    if (activeView === 'downloads') loadDownloads();
  });

  store.subscribe('databaseImported', () => {
    loadDownloads();
    loadSkipped();
  });

  /* Broken thumbnail graceful fallback (no inline onerror attribute) */
  $('#tbody-d')?.addEventListener('error', e => {
    const img = e.target;
    if (!(img instanceof HTMLImageElement) || !img.classList.contains('dl-thumb')) return;
    const wrap = img.closest('.dl-thumb-wrap');
    if (wrap) wrap.innerHTML = ic(wrap.dataset.fallback || 'photo', 14);
  }, true);

  /* DOM Event Handlers */
  $('#panel-d thead').onclick = e => {
    const btn = e.target.closest('th[data-sort] .th-sort-btn, th[data-sort]');
    const th = btn?.closest('th[data-sort]');
    if (!th) return;
    const col = th.dataset.sort;
    if (dlSortCol === col) dlSortDir = dlSortDir === 'asc' ? 'desc' : 'asc';
    else { dlSortCol = col; dlSortDir = col === 'date' || col === 'size' ? 'desc' : 'asc'; }
    updateSortHeaders();
    renderDownloads();
  };

  $('#tbody-d').onclick = async e => {
    const copyBtn = e.target.closest('.dl-copy-one');
    if (!copyBtn) return;
    const p = copyBtn.dataset.path;
    if (!p) { toast('No local path available', 'error'); return; }
    try {
      await navigator.clipboard.writeText(p);
      toast('Local path copied to clipboard', 'success');
    } catch { toast('Could not copy path', 'error'); }
  };

  $('#dl-type-filters')?.addEventListener('click', e => {
    const b = e.target.closest('button[data-dt]');
    if (!b) return;
    $$('#dl-type-filters .seg').forEach(x => {
      const on = x === b;
      x.classList.toggle('on', on);
      x.setAttribute('aria-pressed', String(on));
    });
    dlTypeFilter = b.dataset.dt;
    renderDownloads();
  });

  $('#dl-select-all').onchange = e => {
    const ch = e.target.checked;
    $$('.dl-row-cb').forEach(cb => {
      const id = cb.dataset.id;
      if (ch) dlSelected.add(id); else dlSelected.delete(id);
      cb.checked = ch;
      cb.closest('tr')?.classList.toggle('selected', ch);
    });
    updateBulkBar();
  };

  $('#tbody-d').onchange = e => {
    const cb = e.target.closest('.dl-row-cb');
    if (!cb) return;
    const id = cb.dataset.id;
    if (cb.checked) dlSelected.add(id); else dlSelected.delete(id);
    cb.closest('tr')?.classList.toggle('selected', cb.checked);
    updateBulkBar();
  };

  $('#dl-bulk-close').onclick = () => {
    dlSelected.clear();
    $$('.dl-row-cb').forEach(cb => { cb.checked = false; cb.closest('tr')?.classList.remove('selected'); });
    updateBulkBar();
  };

  $('#dl-export-btn').onclick = () => {
    const { list } = getFilteredDownloads();
    exportCSV(list);
  };

  $('#dl-bulk-csv').onclick = () => {
    const items = rawDownloads.filter(i => dlSelected.has(rowId(i)));
    exportCSV(items);
  };

  $('#dl-bulk-copy').onclick = async () => {
    const items = rawDownloads.filter(i => dlSelected.has(rowId(i)));
    const paths = items.map(i => i.localPath).filter(Boolean).join('\n');
    if (!paths) { toast('No local paths to copy', 'error'); return; }
    try {
      await navigator.clipboard.writeText(paths);
      toast(`Copied ${pl(items.length, 'file path')} to clipboard`, 'success');
    } catch { toast('Could not copy paths', 'error'); }
  };

  $('#dl-bulk-del').onclick = async e => {
    const items = rawDownloads.filter(i => dlSelected.has(rowId(i)));
    if (!items.length) return;
    if (!(await confirmModal(`Remove ${pl(items.length, 'selected item')} from saved records?`, 'Remove records', 'Remove'))) return;
    await busy(e.currentTarget, 'Removing…', async () => {
      let removed = 0, failed = 0;
      try {
        for (const item of items) {
          if (!item.id) { failed++; continue; }
          try {
            await client.deleteDownload(item.id);
            removed++;
            dlSelected.delete(String(item.id));
          } catch {
            failed++;
          }
        }
        if (failed === 0) toast(`Removed ${pl(removed, 'record')}`, 'success');
        else if (removed > 0) toast(`Removed ${removed}, failed to remove ${failed}`, 'error');
        else toast('Could not remove selected records', 'error');
        loadDownloads();
        store.refreshStats();
      } catch { toast('Could not remove records', 'error'); }
    });
  };

  if ($('#dl-more-btn')) $('#dl-more-btn').onclick = () => { dlPage++; loadDownloads(true); };

  let dlSearchTimer;
  $('#dl-search').oninput = e => {
    clearTimeout(dlSearchTimer);
    dlSearchTimer = setTimeout(() => {
      dlQuery = e.target.value.trim();
      renderDownloads();
      renderSkipped();
    }, 100);
  };

  const removeSkipped = async (btn, id) => {
    await busy(btn, 'Removing…', async () => {
      try {
        await client.deleteSkipped(id);
        loadSkipped();
        store.refreshStats();
      } catch { toast('Could not remove entry', 'error'); }
    });
  };

  $('#tbody-s').onclick = e => {
    const b = e.target.closest('[data-id]');
    if (b) removeSkipped(b, b.dataset.id);
  };

  $('#dl-skip-preview-rows')?.addEventListener('click', e => {
    const b = e.target.closest('[data-skip-id]');
    if (b) removeSkipped(b, b.dataset.skipId);
  });

  $('#open-skipped-tab-btn')?.addEventListener('click', () => tabs(true, { focusTab: true }));

  $('#tab-d').onclick = () => tabs(false);
  $('#tab-s').onclick = () => tabs(true);
  $('#dl-tablist')?.addEventListener('keydown', e => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(e.key)) return;
    e.preventDefault();
    if (e.key === 'Home') tabs(false, { focusTab: true });
    else if (e.key === 'End') tabs(true, { focusTab: true });
    else tabs(!activeTabSkipped, { focusTab: true });
  });

  const clearer = (btn, msg, action, done) => {
    const el = $(btn);
    if (!el) return;
    el.onclick = async e => {
      if (!(await confirmModal(msg, 'Clear log', 'Clear'))) return;
      await busy(e.currentTarget, 'Clearing…', async () => {
        try {
          await action();
          toast(done, 'success');
          loadDownloads();
          loadSkipped();
          store.refreshStats();
        } catch { toast('Could not clear log', 'error'); }
      });
    };
  };
  clearer('#clear-d', 'Clear saved history records? (Files on disk will remain untouched)', () => client.clearDownloads(), 'Saved history cleared');
  clearer('#clear-s', 'Clear skipped duplicates log?', () => client.clearSkipped(), 'Skipped log cleared');
  clearer('#clear-s-preview', 'Clear skipped duplicates log?', () => client.clearSkipped(), 'Skipped log cleared');

  return {
    renderDownloads,
    renderSkipped,
    loadDownloads,
    loadSkipped,
    tabs,
  };
}
