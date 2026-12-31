# InstaVault Control Center (Dashboard & Gallery) — Finalized UI Spec

Finalized specification captured from the Stitch design session and verified directly against Google Stitch project **`MIGRATED COPY of InstaVault Extension UI`** (`projects/3441984249084218371`, screens `20–31`) via the Stitch MCP API.

- **Status:** Finalized design spec (all post-audit defects fixed and re-verified)
- **Shared System:** Same **Option A — Sharp Flat** system as [`stitch-ui-spec.md`](stitch-ui-spec.md) (`4px` `rounded-sm`, Obsidian/Slate Hue ~255, `Geist` + `Geist Mono`, tabular numerals, Lucide `1.75px` outline icons, unified `"Save"` copy, shape+color+text status coding)
- **Local Reference Bundle:** [`stitch/index.html`](stitch/index.html) (`docs/stitch/screens/20-*.html` through `31-*.html`, deduplicated mock photos in `docs/stitch/assets/`, plus [`DESIGN.md`](stitch/DESIGN.md), [`tailwind.config.js`](stitch/tailwind.config.js), and [`manifest.json`](stitch/manifest.json))
- **Scope:** Local Web Control Center & Gallery (`server/ui/`) — Dark-first + matching Light mode twins (`#zen-overlay` / Lightbox media stage stays dark in both themes)

---

## 1. Tokens & Polarity (Identical to Extension)

| Role | Dark | Light | Usage |
| :--- | :--- | :--- | :--- |
| Canvas / Backdrop | `#0C1014` | `#FFFFFF` | Workspace background (and `#zen-overlay` stage in both themes) |
| Surface / Panel / Rail | `#161A1F` | `#FFFFFF` | Cards, sidebar rail, modals, inspector |
| Elevated / Footer / Well | `#1E2228` | `#F3F5F8` | Popovers, recessed drawer, bottom status bar |
| Recessed / Input / Header | `#23272D` | `#F3F5F8` | Tab tracks, table headers, wells, inline alerts |
| Hover / Active Neutral | `#2C313A` | `#E8ECF2` | Row/button hover & active highlights |
| Hairline Border | `rgba(226, 232, 240, 0.12)` | `#E1E5EC` | Panels, dividers, ledger rows |
| Input / Control Border | `rgba(226, 232, 240, 0.18)` | `#CFD6E1` | Inputs, outlines, secondary buttons |
| Text Primary | `#F5F7FA` | `#0F141A` | Headings, body, primary values |
| Text Muted | `#9EA7B5` | `#596373` | Metadata, labels, timestamps |
| Primary CTA Fill | `#2563EB` *(hover `#1D4ED8`, `#FFF` text)* | `#1D4ED8` *(hover `#1E40AF`, `#FFF` text)* | Primary buttons & checked boxes |
| Primary Accent | `#3B82F6` | `#1D4ED8` | Focus rings, active rail bar, active trace |
| Online / Saved | `#34D399` | `#047857` | Filled circle |
| Skipped / Warning (`>75%`) | `#FBBF24` | `#B45309` | Hollow ring (distinct from filled circle!) |
| Offline / Failed / Critical (`>90%`) | `#F87171` | `#DC2626` | Rounded square |

- **Typography:** Self-hosted `Geist` + `Geist Mono` (`.woff2` served locally from `server/ui/fonts/` — zero external CDN dependency), `font-variant-numeric: tabular-nums` on all counters, sizes, clocks, percentages, and table numeric columns.
- **No `Download` text leaks:** Use `"Save"` / `"Saved"` / `"Export"` everywhere in UI copy.

---

## 2. Single-Source-of-Truth Chrome Rules (De-duplicated)

Every piece of status or metadata lives in **one** place:
- **Connection & sync state** (`Online · Idle`, `Syncing @user`, `App offline`): **Topbar status pill** only (plus a quiet pulsing dot on `Live activity` nav item *only while actively syncing*). **No** `IDLE` pill on `Overview`, **no** duplicate `Connected` in bottom bar.
- **Version & local port** (`stats.version` dynamically, e.g., `:19201`): **Sidebar footer** only (plus `localhost:19201` in Offline recovery states when actionable).
- **Keyboard shortcut hint** (`1–5: Views · Ctrl+B: Sidebar`): **Bottom status bar** only (no duplicate `Shortcut | Ctrl+B` row inside the sidebar footer).
- **Totals & Disk %:** Compact counts in sidebar (`4.8k`, `38`); full breakdown inside `Overview` only (never echoed in the bottom status bar).
- **Library status badges:** Items in `Gallery` are saved by definition — omit redundant `SAVED` badges on the happy path; reserve badges for abnormal states (`Missing file`, `Error`).

---

## 3. Persistent Shell — Precision Ledger Rail

- **Sidebar (`228px` expanded / `72px` collapsed, `Ctrl+B`):**
  - Full-bleed hairline ledger rows with subtle `16px` Lucide icons in **both** Open and Collapsed modes (smooth visual continuity on collapse).
  - Left `4px` `#3B82F6` / `#1D4ED8` active edge indicator + subtle row tint.
  - 5 views (`1–5` shortcuts):
    - `Overview` (`1`)
    - `Live activity` (`2`, subtle active-sync indicator only when syncing)
    - `Saved` (`4,820` open / `4.8k` collapsed)
    - `Gallery` (`38`)
    - `Settings` (`5`)
  - Footer: runtime app version + `:19201` (stacked cleanly in `72px` collapsed mode).
- **Topbar (`48px`):** Clickable connection/sync status pill (refreshes stats) on the left; live mono clock + light/dark theme toggle on the right.
- **Bottom Status Bar (`28px`):** Quiet contextual view status on the left (`Local vault ready`, `Live stream active`, `Gallery ready`, `Local vault configuration`) + `1–5: Views · Ctrl+B: Sidebar` on the right.

---

## 4. View Specifications

### 4.1 Overview (`20` Dark, `21` Collapsed, `27` Light)
- 12-column bento grid:
  - **Sync Status:** Current state, 60-second events/sec SVG bar trace (bars match event count — flat baseline when `0 events`), `listening on localhost:19201` (hidden/quiet when redundant), UI uptime.
  - **Vault Totals:** Stacked tabular rows for `Saved`, `Duplicates skipped`, `Profiles`.
  - **Live Tail:** Inline `All | Saved | Skipped` segmented filter, last 6–8 rows (`time`, `@user`, `filename`, `size`, distinct-shape status chip: green circle `SAVED`, amber hollow ring `SKIPPED`, red square `FAILED`), **single** `"View live activity →"` CTA on Overview.
  - **Vault Storage:** Used/total headline, 40-segment discrete gauge (`ok`, `>75%` amber warning, `>90%` red critical), `% used` / `free`.
  - **Profiles:** Filter input, proportional bar meters, `"Open gallery"` & `"View media"` actions.

### 4.2 Live Activity (`22` Dark, `28` Light)
- Active stream status summary (`Active stream · 7 saved · 1 skipped · ...` — no fake `WS Open` or `Batch #204` labels).
- Controls: `All | Saved | Skipped | Errors` filter, text search, `● Live` / `Pause`, `Follow: on/off`, `Copy` log, `Clear` log.
- Click any row to open the **Event Inspector** (`Status`, `Account`, `Filename`, `Timestamp`, formatted raw **JSON payload**, `Copy JSON`).
- Footer status: `"Live stream active"`.

### 4.3 Saved Library & Skipped Duplicates (`23` Dark, `29` Light)
- Primary switcher: **`Saved items`** | **`Skipped duplicates`** (plus compact Skipped preview strip + full `#skipped-view` ledger with `Skipped`, `Profile`, `File`, `Reason: Already exists`, `Remove`, `Clear skipped log`).
- Filter/action bar: `Search file or @user…`, media type filter, `Export CSV`, destructive `Clear history`.
- Multi-select checkboxes (dark bordered unchecked; `#2563EB` checked w/ row highlight) revealing the **Bulk Action Bar** (`N selected | Copy paths | Export CSV | Remove selected | Dismiss`).
- Columns: Checkbox, `Media` (`w-11 whitespace-nowrap`), `File & Local Path`, `Profile`, `Type` (`w-28`, `CAROUSEL 1/4` with `whitespace-nowrap`), `Dimensions`, `Size`, `Saved at ↓`, `Action` (`Copy local path` + optional `Open folder`).

### 4.4 Gallery & Zen Preview (`24` Dark, `30` Light)
- Row 1 toolbar: searchable **Profile picker dropdown** (scales to 38+ profiles + `All`), `Search shortcode, file, @user…`, date range filter, active filter count + `Clear`, media type tabs (`All | Photos | Videos | Carousels | Reels`).
- Row 2 utility bar: `Showing X of Y saved`, inline batch bar (`N selected | Copy paths | Export | Remove`), `Sort` menu (`Newest saved`, `Oldest saved`, `Largest size`, `Smallest size`), `Square | Masonry`, `S | M | L`.
- Cards: top-left media badge (`1/4`, `REEL · 0:28`, `VIDEO · 0:14`), top-right selection checkbox (show subtle outline on hover on desktop, visible on touch), bottom mono shortcode + size strip; `Load more` pagination footer.
- **Inspector Rail:** No redundant `SAVED` pill; `Zen` full-bleed preview toggle (`#zen-overlay` stays dark `#0C1014` in Light mode too!), `< Slide 1 / 4 >`, avatar/`@user`/timestamp, `Shortcode`, `Resolution`, `File size`, `Local path`, actions (`Save copy`, `Reveal`, `Path`, `URL`, `Open`).

### 4.5 Settings & Vault Backup / Restore (`25` Dark, `31` Light)
No fake auth tokens, editable ports, disk-threshold inputs, or duplicate extension toggles (`Save video thumbnail` belongs solely in the Extension modal).
- **Vault Storage Configuration:** `Save directory` input + `Verify path` + inline verification status, 3 **Folder organization** radio cards (`One folder per profile`, `Single flat folder`, `Profile, split by media type`), live monospace **Directory structure preview** ASCII tree, `Save configuration`.
- **Vault Backup & Restore (`SQLite .db`):** `Export Vault Backup`; `Import Vault Backup` file picker (`.db`/`.bak`), `Replace` vs `Merge` mode options, `Also overwrite save directory from backup` toggle + Safety Snapshot reassurance note, `Import Vault Backup` action, inline result status.
- Footer: `"Local vault configuration"` (never `"auto-saved locally"`).

### 4.6 States, Alerts & Modals (`26`)
- Offline state naming `localhost:19201`
- Low storage warning (`>75%` amber) & critical (`>90%` red) states on the 40-segment gauge
- Destructive confirmation `alertdialog` (e.g., Replace database from backup)
- Toast notification stack (success circle, error square, info circle)
- All button labels use valid `text-label-sm font-medium` (no undefined `text-label-md`).

---

## 5. Google Stitch Screen Inventory (`20–31`)

| # | Screen Title | Screen ID | Size | Theme |
| ---: | :--- | :--- | :--- | :--- |
| 20 | Control Center — Overview | `node_15711108762492822430` | `1440×900` | Dark |
| 21 | Control Center — Overview (Collapsed Sidebar) | `node_4604939930036844266` | `1440×900` | Dark |
| 22 | Control Center — Live Activity | `node_7798095589407839933` | `1440×1024` | Dark |
| 23 | Control Center — Saved | `node_9493979383931389627` | `1440×1024` | Dark |
| 24 | Control Center — Gallery | `node_12831325891165774682` | `1440×1024` | Dark |
| 25 | Control Center — Settings | `node_4543273701152064653` | `1440×1024` | Dark |
| 26 | Control Center — States, Alerts & Modals | `node_10500598953206661615` | `1440×1024` | Dark |
| 27 | Control Center — Overview (Light) | `node_10977429304155182963` | `1440×1024` | Light |
| 28 | Control Center — Live Activity (Light) | `node_6322220302658937922` | `1440×1024` | Light |
| 29 | Control Center — Saved (Light) | `node_13059624380297326711` | `1440×1024` | Light |
| 30 | Control Center — Gallery (Light) | `node_17139463304878580773` | `1440×1024` | Light |
| 31 | Control Center — Settings (Light) | `node_2973242439511302533` | `1440×1024` | Light |

---

## 6. Production Implementation Notes (`server/ui/`)

- **Current backend supports out of the box:** Overview stats/disk/60s SSE events, Live Activity Inspector (`JSON` + `Copy JSON`), Saved/Skipped lists + `Load more` (`page`/`limit=100`), CSV export, bulk copy/remove, Gallery Masonry/Square/S-M-L/Sort/Lightbox/Zen, Settings `verifyDir`, folder org, Export/Import Vault Backup.
- **New/optional UI-only or small backend enhancements from the Stitch mockups** (keep progressive — don't break existing API contracts):
  - `Saved`: inline thumbnail column, `Dimensions` metadata, `Open folder` / `Reveal` OS endpoint (or keep `Copy path` primary), numbered page selector vs existing `Load more`.
  - `Gallery`: `Carousels` / `Reels` filter chips, date-range filter, inline batch selection bar, and searchable dropdown replacing the permanent left rail (make sure touch devices still expose checkboxes!).
  - `Overview`: dynamic `stats.version` in sidebar footer (never hardcode `v5.0.1`).
- **Fonts:** Serve self-hosted `Geist` / `Geist Mono` `.woff2` from `server/ui/fonts/` (no Google Fonts CDN).
- **Testing before merging:** `.\dev.ps1 test`, `.\dev.ps1 check`, `node --test server/ui/test/*.test.js`, manual Dark/Light check at `1440×900`, `1280×720`, `1024×768`, and `390×844` (with `server/ui/` isolated from `extension/`).
