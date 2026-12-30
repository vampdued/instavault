/**
 * InstaVault Power-Select Toolbar
 * Option A Sharp Flat stepper ([ - | N | + ]) paired with fixed-width "First N".
 * Updates DOM in place so :hover, :active, and keyboard focus never drop.
 */
(() => {
  'use strict';

  const CHECK_SQ_SVG =
    '<svg class="iv-ps-ico iv-ps-ico-accent" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect width="18" height="18" x="3" y="3" rx="2"/><path d="m9 12 2 2 4-4"/></svg>';
  const ERASER_SVG =
    '<svg class="iv-ps-ico iv-ps-ico-muted" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m7 21-4.3-4.3c-1-1-1-2.5 0-3.4l9.6-9.6c1-1 2.5-1 3.4 0l5.6 5.6c1 1 1 2.5 0 3.4L13 21"/><path d="M22 21H7"/><path d="m5 11 9 9"/></svg>';
  const MINUS_SVG =
    '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/></svg>';
  const PLUS_SVG =
    '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14"/><path d="M12 5v14"/></svg>';
  const DEFAULT_HINT = 'Click checkboxes on the grid or pick a batch size.';

  function buildPowerSelectBar(applyBulkCheckboxState, options = {}) {
    const min = 1;
    const max = 500;
    const defaultHint = options.hint || DEFAULT_HINT;
    let currentN = 12;

    const wrap = document.createElement('div');
    wrap.className = 'iv-power-select';
    wrap.innerHTML = `
      <div class="iv-ps-row">
        <button type="button" class="iv-ps-btn" data-act="all" title="Select all loaded posts">${CHECK_SQ_SVG}<span>Select all</span></button>
        <button type="button" class="iv-ps-btn" data-act="clear" title="Clear all selections" disabled>${ERASER_SVG}<span>Clear</span></button>
      </div>
      <div class="iv-ps-stepper-row">
        <div class="iv-btn-group" role="group" aria-label="Post count">
          <button type="button" class="iv-ps-btn iv-btn-step" data-step="-1" aria-label="Decrease count" title="Decrease by 1 (Shift+Click for 5)">${MINUS_SVG}</button>
          <input type="number" id="ivPsNum" class="iv-ps-num" inputmode="numeric" min="${min}" max="${max}" value="${currentN}" aria-label="First posts to select" aria-describedby="ivPsHint">
          <button type="button" class="iv-ps-btn iv-btn-step" data-step="1" aria-label="Increase count" title="Increase by 1 (Shift+Click for 5)">${PLUS_SVG}</button>
        </div>
        <button type="button" class="iv-ps-btn iv-ps-apply" data-act="first" aria-label="Select first ${currentN} posts">First N</button>
      </div>
      <div class="iv-ps-slot">
        <p class="iv-ps-hint" id="ivPsHint"></p>
      </div>
    `;

    const numInput = wrap.querySelector('.iv-ps-num');
    const decBtn = wrap.querySelector('[data-step="-1"]');
    const incBtn = wrap.querySelector('[data-step="1"]');
    const firstBtn = wrap.querySelector('[data-act="first"]');
    const clearBtn = wrap.querySelector('[data-act="clear"]');
    const hintEl = wrap.querySelector('#ivPsHint');
    if (hintEl) hintEl.textContent = defaultHint;

    const clamp = (val) => {
      const parsed = parseInt(val, 10);
      if (!Number.isFinite(parsed)) return currentN;
      return Math.min(max, Math.max(min, parsed));
    };

    const syncStepperUi = (val, updateInput) => {
      currentN = val;
      if (numInput && updateInput) numInput.value = String(val);
      if (firstBtn) {
        firstBtn.textContent = 'First N';
        firstBtn.setAttribute('aria-label', `Select first ${val} posts`);
        firstBtn.setAttribute('title', `Select first ${val} posts`);
      }
      if (decBtn) decBtn.disabled = val <= min;
      if (incBtn) incBtn.disabled = val >= max;
    };

    const syncSelectionCount = (count) => {
      if (clearBtn) clearBtn.disabled = !count || count <= 0;
    };

    const setHint = (msg) => {
      if (hintEl) hintEl.textContent = msg || defaultHint;
    };

    const getVisibleBoxes = () =>
      Array.from(document.querySelectorAll('.mdfi-mark-checkbox-base')).filter((cb) => {
        const container = cb.closest('.mdfi-checkbox-container');
        return container && container.style.display !== 'none';
      });

    const applyFirst = () => {
      const raw = numInput ? parseInt(numInput.value, 10) : currentN;
      const n = Math.min(max, Math.max(min, Number.isFinite(raw) ? raw : 12));
      syncStepperUi(n, true);
      const boxes = getVisibleBoxes();
      if (boxes.length === 0) {
        setHint('No loaded posts found on this page yet.');
        return;
      }
      applyBulkCheckboxState(boxes.slice(0, n), true);
      applyBulkCheckboxState(boxes.slice(n), false);
      if (n > boxes.length) {
        setHint(`Selected all ${boxes.length} loaded posts (${n} requested).`);
      } else {
        setHint(defaultHint);
      }
    };

    wrap.addEventListener('click', (ev) => {
      ev.stopPropagation();
      const stepBtn = ev.target.closest('[data-step]');
      if (stepBtn && !stepBtn.disabled) {
        const delta = Number(stepBtn.dataset.step) * (ev.shiftKey ? 5 : 1);
        syncStepperUi(Math.min(max, Math.max(min, currentN + delta)), true);
        setHint(defaultHint);
        return;
      }
      const btn = ev.target.closest('[data-act]');
      if (!btn || btn.disabled) return;
      const act = btn.dataset.act;
      const boxes = getVisibleBoxes();
      if (act === 'all') {
        if (boxes.length === 0) {
          setHint('No loaded posts found on this page yet.');
          return;
        }
        applyBulkCheckboxState(boxes, true);
        setHint(defaultHint);
      } else if (act === 'clear') {
        applyBulkCheckboxState(boxes, false, true);
        setHint(defaultHint);
      } else if (act === 'first') {
        applyFirst();
      }
    });

    if (numInput) {
      numInput.addEventListener('input', () => {
        const parsed = parseInt(numInput.value, 10);
        if (Number.isFinite(parsed)) {
          syncStepperUi(Math.min(max, Math.max(min, parsed)), false);
        }
      });
      numInput.addEventListener('change', () => {
        syncStepperUi(clamp(numInput.value), true);
      });
      numInput.addEventListener('keydown', (ev) => {
        if (ev.key === 'Enter') {
          ev.preventDefault();
          if (ev.isComposing || ev.keyCode === 229) return;
          applyFirst();
        }
      });
    }

    syncStepperUi(currentN, true);
    wrap._syncSelectionCount = syncSelectionCount;
    return wrap;
  }

  window.InstaVaultPowerSelect = {
    buildPowerSelectBar,
  };
})();
