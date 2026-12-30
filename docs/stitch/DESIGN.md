---
name: 'InstaVault Chrome Extension'
description: 'Dark-first Hue ~255 Cool Obsidian/Slate design system shared across Instagram Web overlays and 360px toolbar popup.'
title: 'InstaVault Chrome Extension'
version: 2.0.0
generated: false
colors:
  primary: '#2563eb'
  on-primary: '#ffffff'
  primary-hover: '#1d4ed8'
  secondary: '#2c313a'
  accent: '#3b82f6'
  neutral: '#161a1f'
  surface: '#161a1f'
  on-surface: '#f5f7fa'
  on-surface-variant: '#9ea7b5'
  surface-dim: '#1e2228'
  surface-container: '#23272d'
  surface-hover: '#2c313a'
  background: '#0c1014'
  text-primary: '#f5f7fa'
  text-secondary: '#9ea7b5'
  text-muted: '#9ea7b5'
  border: 'rgba(226, 232, 240, 0.12)'
  outline: 'rgba(226, 232, 240, 0.18)'
  border-subtle: 'rgba(226, 232, 240, 0.08)'
  error: '#f87171'
  success: '#34d399'
  warning: '#fbbf24'
typography:
  display-lg:
    fontFamily: 'Geist'
    fontSize: 28px
    fontWeight: 600
    lineHeight: 1.25
  headline-lg:
    fontFamily: 'Geist'
    fontSize: 20px
    fontWeight: 600
    lineHeight: 1.3
  headline-md:
    fontFamily: 'Geist'
    fontSize: 16px
    fontWeight: 600
    lineHeight: 1.3
  headline-sm:
    fontFamily: 'Geist'
    fontSize: 15.5px
    fontWeight: 600
    lineHeight: 1.3
  title-lg:
    fontFamily: 'Geist'
    fontSize: 14px
    fontWeight: 600
    lineHeight: 1.35
  body-md:
    fontFamily: 'Geist'
    fontSize: 13px
    fontWeight: 400
    lineHeight: 1.45
  body-sm:
    fontFamily: 'Geist'
    fontSize: 12px
    fontWeight: 400
    lineHeight: 1.45
  label-sm:
    fontFamily: 'Geist'
    fontSize: 12px
    fontWeight: 500
    lineHeight: 1.35
  mono-sm:
    fontFamily: 'Geist Mono'
    fontSize: 12px
    fontWeight: 500
    lineHeight: 1.4
rounded:
  sm: 4px
  DEFAULT: 6px
  md: 8px
  lg: 10px
  xl: 12px
  full: 9999px
spacing:
  unit: 4px
  xs: 4px
  sm: 8px
  md: 12px
  lg: 16px
  xl: 24px
motion:
  fast:
    duration: 150ms
    timingFunction: ease-out
  standard:
    duration: 220ms
    timingFunction: ease-in-out
---

# InstaVault — Design System (Dark-First, Hue ~255 Cool Obsidian/Slate)

## Overview
Strict shared dark-first design system across Instagram Web overlays and the 360px Chrome/Brave toolbar popup (ready for Dashboard later). Built on a cool Obsidian/Slate palette (`Hue ~255`) with zero warm-brown cast and zero neon glow.

**Explorable (decided by Shootout A vs B — do NOT mix both after picking):**
- Border/elevation feel and corner-radius softness: **Sharp Flat** vs **Softer Hybrid Frosted Floating Controls**.

## Colors
- **Host Instagram Backdrop (context only)**: `#0C1014`
- **Surface / Card / Drawer / Dialog**: `#161A1F`
- **Popover / Menu**: `#1E2228`
- **Recessed Well / Muted / Tab Track / Inline Alert**: `#23272D`
- **Hover / Active Neutral**: `#2C313A`
- **Hairline Border**: `rgba(226, 232, 240, 0.12)`
- **Input Border**: `rgba(226, 232, 240, 0.18)`
- **Text Primary**: `#F5F7FA`
- **Text Muted**: `#9EA7B5`
- **Primary Accent**: `#3B82F6` (focus rings, active icons, checkbox rim)
- **Primary CTA Fill**: `#2563EB` (hover `#1D4ED8`, label `#FFFFFF` for `>= 4.5:1` contrast)
- **Online**: `#34D399` (filled circle + `"Online"`)
- **Checking**: `#9EA7B5` (pulsing ring + `"Checking…"`)
- **Offline / Error**: `#F87171` (rounded square + `"Offline"`)
- **Warning**: `#FBBF24` (amber alert icon)

### Color Palette
| Role | Token | Value | Usage |
| :--- | :--- | :--- | :--- |
| Host Backdrop | `colors.background` | `#0C1014` | Instagram Web host canvas context |
| Surface | `colors.surface` | `#161A1F` | Cards, drawers, dialogs, popup root |
| Popover / Menu | `colors.surface-dim` | `#1E2228` | Dropdowns, menus, popovers |
| Recessed Well | `colors.surface-container` | `#23272D` | Tab tracks, wells, inline alerts, muted inputs |
| Hover Neutral | `colors.surface-hover` | `#2C313A` | Neutral hover/active states |
| Primary CTA | `colors.primary` | `#2563EB` | Solid CTA fill (`#1D4ED8` hover, `#FFFFFF` text) |
| Primary Accent | `colors.accent` | `#3B82F6` | Focus rings, active icons, checkbox rim |
| Text Primary | `colors.text-primary` | `#F5F7FA` | Primary headings, body, button labels |
| Text Muted | `colors.text-muted` | `#9EA7B5` | Secondary copy, metadata, checking ring |
| Hairline Border | `colors.border` | `rgba(226, 232, 240, 0.12)` | Panel, card, and divider hairlines |
| Input Border | `colors.outline` | `rgba(226, 232, 240, 0.18)` | Inputs, selects, outline controls |
| Online | `colors.success` | `#34D399` | Filled circle status indicator |
| Offline / Error | `colors.error` | `#F87171` | Rounded square status indicator & errors |
| Warning | `colors.warning` | `#FBBF24` | Amber alert icon |

## Typography & Density
- **UI Font**: `Geist`
- **Monospace Font**: `Geist Mono` (filenames, templates, ports, versions, counts)
- **Tabular Numerals**: `font-variant-numeric: tabular-nums` on all counters, dates, percentages, and ranges.
- **Balanced Compact Density**:
  - Controls, buttons, and inputs: `36px` height
  - Dialog titles: `15.5px` semibold (`-0.02em` tracking)
  - Body text: `13px`
  - Meta & labels: `12px`
- **Icons**: Lucide outline style, `1.75px` stroke, uniform `16px`/`18px` grid, rounded caps.

## Status Coding (Color-Blind Safe)
Always combine **shape + color + text**:
- **Online**: `#34D399` filled circle + `"Online"`
- **Checking**: `#9EA7B5` pulsing ring + `"Checking…"`
- **Offline**: `#F87171` rounded square + `"Offline"`

## Zero-Collision & Behavior Rules
- Never overlap Instagram's wordmark, modal `×` close button, `<` / `>` navigation arrows, Messages pill, `"Add a comment..."` input, post header (`"Follow"` / `"···"`), Stories preview cards, video mute/play overlays, or the `~15px` classic Windows right scrollbar.
- Keep drawer open and selections intact when flipping carousel slides (`?img_index=`).
- No shortcut badge clutter on buttons.
- Visible `#3B82F6` focus rings, WCAG AA contrast (`4.5:1` text / `3:1` controls), clean `forced-colors` & `reduced-motion` support.

## UX Copy Rules
- Always use **"Save"** everywhere (never `"Download"`): `"Save 12 posts"`, `"Save slide"`, `"Save post"`, `"Save reel"`, `"Saving to InstaVault…"`, `"Saved"`.
- Concise, plain-English error messages naming the local app & port (e.g., `"Local app unreachable on :19201"`).

## Components

Component implementations live as individual HTML sticker sheet files in
`components/`. Each file contains the canonical, styled HTML components with
`<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
- **Modal** → `@components/modal.html` — `modal-standard`, `modal-alert`, `modal-drawer`

## Do's and Don'ts
- **Do**: Use semantic tokens from `DESIGN.md` and `tailwind.config.js`, tabular numerals on counts/dates/ports, and shape+color+text for status.
- **Do**: Keep `36px` control heights and crisp `1px` hairline borders.
- **Don't**: Use `"Download"` anywhere in UI copy.
- **Don't**: Mix Shootout A (sharp flat) and Shootout B (softer hybrid frosted floating controls) once a direction is chosen.
- **Don't**: Add shortcut badge clutter to buttons or use warm-brown gray tones.
