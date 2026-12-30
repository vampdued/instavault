# InstaVault Extension UI Redesign — Finalized Spec

Finalized specification captured from the UX interview and verified directly against Google Stitch project **`MIGRATED COPY of InstaVault Extension UI`** (`projects/3441984249084218371`) via the Stitch MCP API.

- **Status:** Finalized design spec (all 4 post-audit Stitch bugs fixed and re-verified)
- **Local Reference Bundle:** [`stitch/index.html`](stitch/index.html) (all 19 offline-linked HTML screens in `docs/stitch/screens/`, deduplicated mock photos in `docs/stitch/assets/`, plus [`DESIGN.md`](stitch/DESIGN.md), [`tailwind.config.js`](stitch/tailwind.config.js), and [`manifest.json`](stitch/manifest.json))
- **Scope:** Injected Instagram Web extension overlays + `360px` browser toolbar popup (`server/ui/` Dashboard & Gallery remain untouched for now, designed to adopt these same tokens later)
- **Visual Direction:** **Option A — Sharp Flat** (`4px` `rounded-sm` corners, solid opaque surfaces, `1px` hairline borders, minimal shadows, zero frosted glass clutter)
- **Polarity:** Dark-first (auto-follows Instagram theme on overlays, OS/toggle on popup) + matching Light mode twin

---

## 1. Design Tokens (Shared System)

### Typography & Density
- **UI Font:** `Geist` (headings, body, buttons, tabs)
- **Monospace Font:** `Geist Mono` (filenames, token templates, ports, versions, counts)
- **Numerals:** `font-variant-numeric: tabular-nums` on all counters, dates, percentages, and ranges
- **Icons:** Lucide outline style, `1.75px` stroke, uniform `16px`/`18px` grid, rounded caps
- **Type Scale:**
  - `display-lg`: `28px` / `1.25` / `600` (popup hero metric `Saved Media`)
  - `headline-lg`: `20px` / `1.3` / `600`
  - `headline-md`: `16px` / `1.3` / `600`
  - `headline-sm`: `15.5px` / `1.3` / `600` (`-0.02em` tracking — dialog/drawer titles)
  - `title-lg`: `14px` / `1.35` / `600`
  - `body-md`: `13px` / `1.45` / `400`
  - `body-sm`: `12px` / `1.45` / `400`
  - `label-sm`: `12px` / `1.35` / `500`
  - `mono-sm`: `12px` / `1.4` / `500`
- **Balanced Compact Density:** `36px` standard buttons/inputs (`h-9`), `40px` minimum on touch/coarse-pointer controls (`h-10`), `44px` hit target on mobile launcher & media checkboxes.
- **Radii (Option A — Sharp Flat):** `sm: 4px` (primary controls, cards, drawers, dialogs, toggle switches), `DEFAULT: 6px`, `md: 8px`, `lg: 10px`, `xl: 12px`, `full: 9999px` (progress tracks, Online dot, IG native pills).
- **Spacing Unit:** `4px` (`xs: 4px`, `sm: 8px`, `md: 12px`, `lg: 16px`, `xl: 24px`).
- **Motion:** `fast: 150ms ease-out`, `standard: 220ms ease-in-out` (respects `prefers-reduced-motion: reduce`).

### Color Palette (Cool Obsidian/Slate, Hue ~255 — WCAG AA)

| Role | Dark Token | Light Token | Usage |
| :--- | :--- | :--- | :--- |
| Host IG Backdrop *(context)* | `#0C1014` | `#FFFFFF` | Instagram Web host canvas |
| Surface / Card / Drawer / Dialog | `#161A1F` | `#FFFFFF` | Drawers, dialogs, popup root |
| Popover / Menu / Footer Well | `#1E2228` | `#F3F5F8` | Menus, popovers, recessed drawer footer |
| Recessed Well / Tab Track / Alert | `#23272D` | `#F3F5F8` | Tab tracks, input wells, inline alerts |
| Hover / Active Neutral | `#2C313A` | `#E8ECF2` | Neutral hover/active states |
| Hairline Border | `rgba(226, 232, 240, 0.12)` | `#E1E5EC` | Panel, card, and divider hairlines |
| Input / Control Border | `rgba(226, 232, 240, 0.18)` | `#CFD6E1` | Inputs, selects, outlined buttons |
| Text Primary | `#F5F7FA` | `#0F141A` | Primary headings, body, labels |
| Text Muted | `#9EA7B5` | `#596373` | Secondary copy, helper text, metadata |
| Primary CTA Fill | `#2563EB` *(hover `#1D4ED8`, `#FFF` text)* | `#1D4ED8` *(hover `#1E40AF`, `#FFF` text)* | Solid action buttons (`>= 4.5:1`) |
| Primary Accent | `#3B82F6` | `#1D4ED8` | Focus rings, active icons, checkbox fill/rim |
| Online Status | `#34D399` | `#047857` | Filled circle + `"Online"` |
| Checking Status | `#9EA7B5` | `#596373` | Pulsing ring + `"Checking…"` |
| Offline / Error | `#F87171` | `#DC2626` | Rounded square + `"Offline"` & validation errors |
| Warning | `#FBBF24` | `#B45309` | Amber alert / update-required banners |

---

## 2. UX Copy, Status & Zero-Collision Rules

### Copy Rules
- **Action Verb:** Always use **"Save"** everywhere — never `"Download"` (e.g., `"Save 12 posts"`, `"Save slide"`, `"Save post"`, `"Save reel"`, `"Saving to InstaVault…"`, `"Saved"`).
- **Error Copy:** Plain-English cause naming the local app & port (e.g., `"Local app unreachable on :19201. Start InstaVault to save media."`).
- **No shortcut badge clutter** on buttons.

### Color-Blind-Safe Status Coding
Always combine **shape + color + text**:
- **Online:** filled circle + green + `"Online"`
- **Checking:** pulsing ring + muted + `"Checking…"`
- **Offline:** rounded square + red + `"Offline"`

### Zero-Collision Rules (Instagram Web)
Injected controls must **never** cover:
- Instagram wordmark (top-left)
- Modal `×` close button (top-right)
- `<` / `>` post/story navigation arrows
- `Messages` pill (bottom-right)
- `Add a comment...` input
- Post header (`Follow` / `···`)
- Adjacent Stories preview cards
- Video mute/play overlays
- Classic Windows right-edge scrollbar (`~15px`)

### Persistence & Accessibility
- Keep the archive drawer open and selections intact across carousel slide flips (`?img_index=`).
- Visible `#3B82F6` focus rings (light: `#1D4ED8`), keyboard-accessible segmented tabs (`Tab` / Arrow keys), `Esc` closes drawer/dialog.
- Support `forced-colors: active` and `prefers-reduced-motion: reduce`.
- WCAG AA contrast (`>= 4.5:1` text, `>= 3:1` UI controls).

---

## 3. Component & Layout Specifications

### 3.1 Universal Launcher (Bottom-Left)
- **Desktop anchor:** Bottom-left corner (above IG sidebar footer — clear of right scrollbar, `Messages` pill, Stories previews, and mid-height `>` arrow).
- **Default state:** Compact `40×40px` square icon button with InstaVault mark, shape+color status dot, and dynamic selection count badge.
- **Hover state:** Smoothly expands to reveal `"InstaVault"` label.
- **On `/p/`, `/reel/`, `/stories/` modals:** Collapses to a tiny tucked bottom-left chip (icon + status dot + count badge).

### 3.2 Docked Archive Drawer (`320px` wide)
- **Anchor:** Slides open from bottom-left launcher (`320px` fixed width even on `1920px+`, capped height with inner scroll on short viewports).
- **Height Standardization (critical for bottom-left anchor):**
  - Use **`min-height: 382px`** (or CSS Grid cell stacking in production, **NOT** rigid `height` with `overflow: hidden`) so switching between peer tabs produces **`0px` vertical shift** on both the header/tab bar and the footer CTA.
  - Controls sit top-aligned right below the segmented tab bar.
  - Shared divider + `"Save video thumbnail"` switch + footer metadata + primary CTA are pinned to the bottom (`margin-top: auto`).
  - Range/Date leave calm `~24px` breathing room above the divider (do not stretch inputs).
- **Header:** Brand mark + `"InstaVault"` + status pill + Settings gear + Close `×` (`shrink-0`).
- **3 Segmented Tabs:**
  1. **Select:** Row 1 (`Select all` / `Clear`), Row 2 (`− [12] +` stepper + `First N`), helper line `"Click checkboxes on the grid or pick a batch size."`
  2. **Range:** 2-up numeric inputs (`From` / `To`), helper line `"Actual count may be lower than To."`
  3. **Date:** 2-up date inputs (`From` / `To` with calendar icons), 1-line helper `"Matches post publish date (local time)."` *(keeps row rhythm consistent and reserves a `0px`-shift slot for inline validation errors).*
- **Shared Footer:** Route pill (`Profile · @studio.noir`) + tabular count (`12 selected`) above full-width primary CTA (`Save 12 posts`).

### 3.3 Media Checkboxes (Grid / Home Feed / Saved / Reels / Carousels)
- **Placement:** Always-visible top-left on the media container (never covering avatar, username, `Follow`, or `···`).
- **Sizing:** `22px` visual rounded-square box inside `34px` desktop / `44px` mobile hit target.
- **Legibility:** Dual-rim style (dark translucent backing + crisp white border + outer rim) so it reads clearly on pure-white, dark, and blue photos. Checked state fills with accent blue + white checkmark + thin inset rim around the tile.
- **Carousels:** Single checkbox on the post/carousel card in grids/feeds (saves full carousel); per-slide choice lives inside the open `/p/` modal.

### 3.4 `/p/` Post & Carousel Modal
- **Primary placement:** Inline split-button directly **left of Instagram's Bookmark icon** inside the action row (`"Save post ▾"`, shrinking cleanly to `"Save ▾"` in tight gaps).
- **Carousel menu:** `This slide (3 / 8)` / `All slides (8)`.
- **Bottom-left chip:** Remains tucked and clear of `<` arrow and `×` close button.

### 3.5 `/reel/` Modal & Viewer
- **Primary placement:** Inline `"Save reel"` button left of Bookmark icon.
- **Fallback placement:** Subtle floating `"Save reel"` pill anchored **top-right inside the video frame** (well clear of bottom-right audio mute and center play/pause overlays).

### 3.6 `/stories/` & `/highlights/` Floating Action Bar
- **Placement:** Horizontally centered **directly below the active 9:16 Story card** (aligned to the card across wide & narrow desktop; clears wordmark, `×`, preview cards, and native reply bar).
- **Wide desktop (`>= 1280px`):** All 3 actions side-by-side:
  - Stories mode: `Save slide` *(primary)* `|` `Save story` `|` `All stories`
  - Highlights mode: `Save slide` *(primary)* `|` `This highlight` `|` `All highlights`
- **Narrow desktop (`1024px`–`1279px`):** Collapses into a single split-button `Save slide ▾` opening an upward popover with the secondary actions.
- **Mobile (`<= 767px`):** Compact horizontal 3-button bar (`40px` min height) positioned cleanly above the native reply input.

### 3.7 Centered Settings Modal (`420×452px` desktop zero-shift spec)
- Opens **centered** on screen with blurred backdrop (no longer docked right-edge).
- **Contents:**
  - Header: `"Settings · Naming & media"` + Close `×`
  - `"Save video thumbnail"` switch card
  - `"File naming template"` + `"Reset to default"`
  - Single-row horizontal-scrolling token strip (`42px` height, visible thin scrollbar)
  - Always-visible `3×2` field toggle grid (`username`, `date`, `shortcode`, `index`, `caption`, `media_type`) — eliminates dropdown clipping/layout shift
  - `2`-line scrollable `Geist Mono` preview well (`46px` height — never clips `.mp4` extension)
  - Reserved message slot (`36px` height) for helper note / empty-template error / illegal-char & collision warning
  - Footer: `"Dashboard Settings ↗"` + `"Cancel"` + `"Save"`
- **Mobile (`390px`):** `min-h-[488px]` with all interactive controls (including Close `×`, `Reset`, and the 6 field toggles) at **`>= 40px` (`h-10`)**.

### 3.8 UI States (5-Card Board)
1. **Checking (`min-h-[382px]`):** Pulsing ring `"Checking…"` pill + shimmer skeleton rows matching exact tab/input/toggle geometry + disabled `"Connecting…"`.
2. **Offline (`min-h-[382px]`):** Red square `"Offline"` pill + neutral muted inline alert (`"Local app unreachable on :19201. Start InstaVault to save media."`) + `Retry` button + muted/disabled `"Save video thumbnail"` switch aligned above footer + disabled primary CTA.
3. **Validation Error (`min-h-[382px]`):** Red input border/ring + inline error icon/text in the reserved helper slot (`0px` shift) + disabled CTA.
4. **Saving Progress (centered `360px` dialog):** `"Saving to InstaVault…"` + tabular `%` + `8px` blue pill bar + `"Saved locally on your device"` + `"Run in background"` (minimizes to bottom-left badge) + `"Cancel"`.
5. **Saved Complete (centered `360px` dialog):** Emerald `100%` bar + `"Saved to InstaVault"` + summary (`"12 saved · 2 duplicates skipped"`) + `"Open in Dashboard"`, `"Show in Folder"`, `"Close"`.

### 3.9 Browser Toolbar Popup (`360px`, Auto-Height)
Unlike peer tabs inside the drawer, Chrome toolbar popups naturally auto-size to `<body>` — **do not** force `Offline` to match `Online`'s height.
- **Header:** Brand mark + `"InstaVault / Sync Companion"` + status pill (`Online` circle / `Offline` square) + theme toggle icon.
- **Online State:**
  - Asymmetric hero card: `"Saved Media"` + `text-display-lg` (`28px` semibold `tabular-nums`) + `"Backed up locally"`
  - 2-up telemetry grid: `Profiles` | `Duplicates Skipped`
  - `Local Storage` card: ratio (`18.4 GB / 500 GB`) + `8px` progress bar matching exact `%` (`w-[4%]` for `3.68%`) + free space
  - Action deck: primary `"Open Dashboard"` with right-aligned mono `:19201`, secondary `"Open Instagram"`, quick links `Skipped Log · Settings · Server URL`
- **Banners & Inline URL Editor:**
  - Amber update-required warning (`chrome://extensions`)
  - Blue pulsing active-sync banner (`Saving Posts · @studio.noir`)
  - Inline `App Server URL` form (`http://localhost:19201`, default `:19201` / dev `:19202`, `Cancel` / `Save`)
- **Offline State:** Diagnostic card naming `localhost:19201`, `Retry Connection`, `Open Instagram`, `Change Server URL`.
- **Footer:** Truncated storage path (`Geist Mono`) + extension version (`v5.0.1`).

### 3.10 Responsive Breakpoints
- **`1920×1080` Ultra-Wide:** Drawer stays locked at `320px`; Stories dock stays centered strictly to active Story card.
- **`1280×720` Laptop:** `/p/` modal uses compact inline `"Save ▾"` left of Bookmark; bottom-left chip clears `<` arrow.
- **`1024×768` Narrow Desktop:** Stories bar collapses to `"Save slide ▾"` split-button directly below Story card.
- **`390×844` Mobile Web:** Drawer converts to bottom sheet (`max-h: 70dvh`) above IG bottom nav; `44px` hit-target launcher & checkboxes; `>= 40px` height on all touch buttons/inputs; compact horizontal Story dock above reply input.

---

## 4. Google Stitch Screen Inventory (19 Screens)

Project: `MIGRATED COPY of InstaVault Extension UI` (`projects/3441984249084218371`)

| # | Screen Title | Screen ID | Size | Theme |
| ---: | :--- | :--- | :--- | :--- |
| 01 | Profile Grid & Drawer — Option A (Sharp Flat) | `node_1704061051256754167` | `1440×900` | Dark |
| 02 | Profile Grid — Collapsed Launcher (@studio.noir) | `node_13078541256761718125` | `1440×900` | Dark |
| 03 | InstaVault Drawer — Select / Range / Date Showcase | `node_4497787851817936224` | `1100×410` | Dark |
| 04 | Home Feed, Saved & Reels — Checkboxes Board | `node_12022758114068653055` | `1440×900` | Dark |
| 05 | Post Modal (/p/) — Carousel & Inline Save | `node_12661568618857871772` | `1440×900` | Dark |
| 06 | Reel Modal (/reel/) — Primary & Fallback Placements | `node_2888918736339788513` | `1440×900` | Dark |
| 07 | Stories & Highlights — Wide & Collapsed Docks | `node_2226471529664612600` | `1440×900` | Dark |
| 08 | Settings Modal — Naming & Media Preferences | `node_12381392301906450189` | `1440×900` | Dark |
| 09 | UI State Board — Checking, Offline, Error, Saving & Saved | `node_1694698443897821160` | `1440×900` | Dark |
| 10 | Toolbar Popup (360px) — Online, Banners & Offline | `node_8616394242137319359` | `1440×900` | Dark |
| 11 | Responsive Breakpoints — 1920, 1280, 1024 & 390 | `node_15969021875349431606` | `1440×1070` | Dark |
| 12 | Profile Grid & Launcher — Light Mode | `node_13546799957649565733` | `1440×900` | Light |
| 13 | InstaVault Drawer — Select / Range / Date Showcase (Light) | `node_17790866912369131801` | `1100×410` | Light |
| 14 | Post Modal (/p/) — Carousel & Inline Save (Light) | `node_9446661378705608763` | `1440×900` | Light |
| 15 | Stories & Highlights — Wide & Collapsed Docks (Light) | `node_13885686295815606596` | `1440×900` | Light |
| 16 | Settings Modal — Naming & Media Preferences (Light) | `node_8588685750458426880` | `1440×900` | Light |
| 17 | UI State Board — Checking, Offline, Error, Saving & Saved (Light) | `node_492286681769718599` | `1440×900` | Light |
| 18 | Toolbar Popup (360px) — Online, Banners & Offline (Light) | `node_9544226885261328463` | `1440×900` | Light |
| 19 | Settings Modal (Light) — Stress Test (6 Worst-Case Scenarios) | `node_16928480219045108392` | `1440×1185` | Light |

### Verified Post-Audit Fixes (All Passing)
1. **Popup hero & storage bar (`10`, `18`):** `text-display-sm` → `text-display-lg` (`28px`); bar fill `w-6` → `w-[4%]` matching `aria-valuenow="4"`.
2. **Drawer showcases (`03`, `13`):** `h-[382px] overflow-hidden` → `min-h-[382px]`; added `shrink-0` to Dark Column 1 `<header>`.
3. **UI State Boards (`09`, `17`):** `h-[365px] overflow-hidden` → `min-h-[382px]`; added muted/disabled `"Save video thumbnail"` switch row on `Offline` for matching baseline.
4. **Settings mobile stress test (`19` Case 06):** `min-h-[488px]`; Close `×`, `Reset`, and all 6 field toggles bumped to `h-10` (`40px`).

---

## 5. Production Implementation Map

When implementing this spec in code:

| Surface | Files | Key Changes |
| :--- | :--- | :--- |
| Injected tokens & styles | [`extension/css/style.css`](../extension/css/style.css) | Option A `4px` radii, Obsidian/Slate `#0C1014`/`#161A1F`/`#1E2228`/`#23272D` + Light tokens, Geist/Geist Mono stacks, bottom-left launcher & `320px` `min-height: 382px` drawer (CSS Grid tab stack recommended), centered Settings `420×452px` zero-shift layout, bottom-center Story dock + narrow split menu, `40px`/`44px` coarse-pointer targets |
| Injected behavior | [`extension/js/app.js`](../extension/js/app.js), [`extension/js/iv-power-select.js`](../extension/js/iv-power-select.js), [`extension/js/dom-helpers.js`](../extension/js/dom-helpers.js) | Add `Date` 1-line helper, Story dock card-anchored positioning + narrow split popover, `/p/` carousel `This slide / All slides` split menu, `/reel/` top-right media-frame fallback, `Run in background` minimize option, Settings 3×2 toggle grid + horizontal token strip, `?img_index=` selection persistence |
| Copy strings | [`extension/_locales/en/messages.json`](../extension/_locales/en/messages.json) | Replace remaining `"Download"` strings with `"Save"`, standardize error messages mentioning `:19201` |
| Toolbar popup | [`extension/popup.html`](../extension/popup.html), [`extension/css/popup.css`](../extension/css/popup.css), [`extension/js/popup.js`](../extension/js/popup.js) | Option A `4px` radii, Geist/Geist Mono, shared Obsidian/Slate + Light tokens, `28px` hero metric, accurate storage bar %, shape+color+text status pill |
| Dashboard *(future)* | `server/ui/` | Out of scope for this pass — reuse Section 1 tokens when unifying later |

### Verification Checklist (Before Merging Implementation)
- [ ] Run extension unit tests (`node --test extension/test/*.test.js` or repo runner) and `.\dev.ps1 test` / `.\dev.ps1 check`
- [ ] Manually test Instagram Dark & Light modes on: Profile Grid, Home Feed, Saved, Reels, `/p/` carousel (`?img_index=` flips), `/reel/`, `/stories/`, `/highlights/`
- [ ] Verify zero overlap at `1920×1080`, `1440×900`, `1280×720`, `1024×768`, and `390×844` (with classic Windows scrollbars enabled)
- [ ] Verify `0px` vertical shift when clicking `Select → Range → Date → Select`
- [ ] Verify keyboard navigation (`Tab`, Arrow keys on tabs, `Esc` closes drawer/dialogs), `forced-colors`, and `prefers-reduced-motion`
