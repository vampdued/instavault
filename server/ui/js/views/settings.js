import { $, $$, toast, busy, confirmModal, fmtBytes, triggerBlobDownload } from '../utils.js';

function buildTreePreview(mode, rawBase) {
  const base = (String(rawBase || '').trim() || '[Save Directory]').replace(/[\\/]+$/, '');
  if (mode === 'flat') {
    return `${base}/\n├── studio.noir_2026-12-30_DC9xK2p_01.jpg\n└── kuro.frames_2026-12-27_DA4mN9r_reel.mp4`;
  }
  if (mode === 'profile_type') {
    return `${base}/\n└── studio.noir/\n    ├── photos/\n    │   └── studio.noir_2026-12-30_DC9xK2p_01.jpg\n    └── videos/\n        └── studio.noir_2026-12-27_DA4mN9r_reel.mp4`;
  }
  return `${base}/\n├── studio.noir/\n│   ├── studio.noir_2026-12-30_DC9xK2p_01.jpg\n│   └── studio.noir_2026-12-30_DC9xK2p_02.jpg\n└── kuro.frames/\n    └── kuro.frames_2026-12-27_DA4mN9r_reel.mp4`;
}

function updateTreePreview() {
  const selected = document.querySelector('input[name=fs]:checked')?.value || 'profile';
  const baseDir = $('#base-dir')?.value || '';
  const pre = $('#tree-pre');
  if (pre) pre.textContent = buildTreePreview(selected, baseDir);
}

function updateImportModeUI() {
  const mode = document.querySelector('input[name=import-mode]:checked')?.value || 'replace';
  const wrap = $('#overwrite-basedir-wrap');
  if (wrap) wrap.hidden = mode !== 'replace';
}

function setStatusBadge(elId, textId, ok, message) {
  const statusEl = $(elId);
  const textEl = $(textId);
  if (!statusEl || !textEl) return;
  statusEl.hidden = false;
  statusEl.className = ok ? 'dir-status' : 'dir-status invalid';
  const dot = statusEl.querySelector('.dot');
  if (dot) dot.className = ok ? 'dot ok' : 'dot off';
  textEl.textContent = message;
}

export function initSettingsView({ client, store }) {
  function syncBackupMeta() {
    const meta = $('#backup-meta');
    if (!meta) return;
    const total = Number(store.getState().stats?.totalDownloads || 0);
    meta.textContent = total > 0 ? `${total.toLocaleString()} saved rows` : 'SQLite snapshot';
  }

  async function loadSettings() {
    try {
      const d = await client.getSettings();
      if (d.baseDir && $('#base-dir')) $('#base-dir').value = d.baseDir;
      if (d.folderStructure) {
        const r = document.querySelector(`input[name=fs][value="${d.folderStructure}"]`);
        if (r) r.checked = true;
      }
      updateTreePreview();
      syncBackupMeta();
    } catch (e) { console.error(e); }
  }

  /* Store Subscriptions */
  store.subscribe('viewChanged', ({ view }) => {
    if (view === 'settings') loadSettings();
  });

  store.subscribe('statsUpdated', syncBackupMeta);

  store.subscribe('databaseImported', () => {
    loadSettings();
  });

  /* DOM Event Handlers */
  $$('input[name=fs]').forEach(r => r.addEventListener('change', updateTreePreview));
  $('#base-dir')?.addEventListener('input', updateTreePreview);
  $$('input[name=import-mode]').forEach(r => r.addEventListener('change', updateImportModeUI));
  updateImportModeUI();
  updateTreePreview();

  $('#verify-dir-btn').onclick = async e => {
    const path = $('#base-dir').value.trim();
    if (!path) {
      setStatusBadge('#dir-status', '#dir-status-text', false, 'Please enter a directory path');
      return;
    }
    await busy(e.currentTarget, 'Checking…', async () => {
      try {
        const d = await client.verifyDir(path);
        const msg = d.message || (d.valid ? 'Folder verified' : 'Invalid folder path');
        setStatusBadge('#dir-status', '#dir-status-text', Boolean(d.valid), msg);
        toast(msg, d.valid ? 'success' : 'error');
      } catch {
        setStatusBadge('#dir-status', '#dir-status-text', false, 'Could not reach InstaVault to verify path');
        toast('Could not verify path', 'error');
      }
    });
  };

  $('#sform').onsubmit = async e => {
    e.preventDefault();
    await busy($('#save'), 'Saving…', async () => {
      try {
        await client.saveSettings({
          baseDir: $('#base-dir').value.trim(),
          folderStructure: document.querySelector('input[name=fs]:checked').value,
        });
        toast('Settings saved successfully', 'success');
      } catch { toast('Could not save settings', 'error'); }
    });
  };

  const exportBtn = $('#export-db-btn');
  if (exportBtn) {
    exportBtn.onclick = async e => {
      await busy(e.currentTarget, 'Exporting…', async () => {
        try {
          const { blob, filename } = await client.exportDatabase();
          triggerBlobDownload(blob, filename);
          toast(`Exported ${filename}`, 'success');
        } catch (err) {
          toast(err.message || 'Could not export Vault Backup', 'error');
        }
      });
    };
  }

  const fileInput = $('#import-db-file');
  const pickBtn = $('#pick-db-btn');
  const fileLabel = $('#import-file-label');
  const importBtn = $('#import-db-btn');

  if (pickBtn && fileInput) {
    pickBtn.onclick = () => fileInput.click();
    fileInput.onchange = () => {
      const f = fileInput.files?.[0];
      if (f) {
        fileLabel.textContent = `${f.name} (${fmtBytes(f.size)})`;
        if (importBtn) importBtn.disabled = false;
      } else {
        fileLabel.textContent = 'No file selected';
        if (importBtn) importBtn.disabled = true;
      }
    };
  }

  if (importBtn && fileInput) {
    importBtn.onclick = async e => {
      const f = fileInput.files?.[0];
      if (!f) return;

      const mode = document.querySelector('input[name=import-mode]:checked')?.value || 'replace';
      const overwriteBaseDir = mode === 'replace' && !!$('#overwrite-basedir')?.checked;

      const msg = mode === 'replace'
        ? `Replace the current database with "${f.name}" (${fmtBytes(f.size)})? Existing saved and skipped records will be replaced. An automatic Safety Snapshot will be saved to your backups folder first.`
        : `Merge "${f.name}" (${fmtBytes(f.size)}) into the current database? Missing records will be added without overwriting existing local rows or settings. An automatic Safety Snapshot will be saved first.`;

      const ok = await confirmModal(
        msg,
        mode === 'replace' ? 'Replace database from Vault Backup?' : 'Merge Vault Backup?',
        mode === 'replace' ? 'Replace database' : 'Merge backup',
      );
      if (!ok) return;

      await busy(e.currentTarget, 'Importing…', async () => {
        try {
          const d = await client.importDatabase({ file: f, mode, overwriteBaseDir });

          const verb = d.mode === 'merge' ? 'Merged' : 'Restored';
          const parts = [
            `${verb}: ${d.downloadsAdded} saved, ${d.skippedAdded} skipped`,
            `Totals: ${d.totalDownloads} saved, ${d.totalSkipped} skipped`,
          ];
          if (d.pathsRebased > 0) parts.push(`${d.pathsRebased} paths rebased`);
          if (d.safetySnapshot) parts.push(`Safety Snapshot: ${d.safetySnapshot}`);

          const summary = parts.join(' · ');
          setStatusBadge('#import-status', '#import-status-text', true, summary);
          toast(`Vault Backup ${verb.toLowerCase()} successfully`, 'success');

          fileInput.value = '';
          fileLabel.textContent = 'No file selected';
          importBtn.disabled = true;
          await loadSettings();
        } catch (err) {
          const errMsg = err?.status ? err.message : 'Could not reach InstaVault to import backup';
          setStatusBadge('#import-status', '#import-status-text', false, errMsg);
          toast(err?.status ? err.message : 'Could not import Vault Backup', 'error');
        }
      });
    };
  }

  return {
    loadSettings,
  };
}
