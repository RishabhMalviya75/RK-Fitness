# RK FITNESS — Design Preference & Stitch UI Reference

This document consolidates the **RK FITNESS — Athletic Noir** design system and the inventory of exported Google Stitch UI screens located in [`design-preference/`](file:///d:/RK%20fitness/design-preference).

---

## Exported Google Stitch Screens

| Screen | Page Title | Source File |
| :--- | :--- | :--- |
| Home Page | `RK FITNESS — Train Hard. Stay Strong.` | [`rk_fitness_homepage/code.html`](file:///d:/RK%20fitness/design-preference/rk_fitness_homepage/code.html) |
| Membership Plans | `Membership Plans — RK FITNESS` | [`rk_fitness_membership_plans/code.html`](file:///d:/RK%20fitness/design-preference/rk_fitness_membership_plans/code.html) |
| Member Login | `Member Login — RK FITNESS` | [`rk_fitness_member_login/code.html`](file:///d:/RK%20fitness/design-preference/rk_fitness_member_login/code.html) |
| User Registration | `Create Account — RK FITNESS` | [`rk_fitness_user_registration/code.html`](file:///d:/RK%20fitness/design-preference/rk_fitness_user_registration/code.html) |
| Member Dashboard | `Member Dashboard — RK FITNESS` | [`rk_fitness_member_dashboard/code.html`](file:///d:/RK%20fitness/design-preference/rk_fitness_member_dashboard/code.html) |
| Admin Dashboard | `Admin Dashboard — RK FITNESS` | [`rk_fitness_admin_dashboard/code.html`](file:///d:/RK%20fitness/design-preference/rk_fitness_admin_dashboard/code.html) |

Canonical design system file: [`rk_fitness_design_system.md`](file:///d:/RK%20fitness/design-preference/rk_fitness_design_system.md)

---

# Design System: RK FITNESS — Athletic Noir

> High-contrast dark-mode fitness brand system pairing deep black and charcoal surfaces with vibrant orange accents and condensed athletic display typography.

## Overview

RK FITNESS embodies disciplined strength, modern athletic performance, and international boutique gym prestige. Built around the brand tagline **TRAIN HARD. STAY STRONG.**, the interface pairs an uncompromising Deep Black canvas and Charcoal architectural cards with high-energy Vibrant Orange calls to action. The visual language avoids generic SaaS clutter in favor of editorial gym photography, crisp 1px structural borders, condensed display headlines, and generous breathing room.

- **Target Audience:** Performance-driven gym members, prospective athletes, and fitness club administrators.
- **Design Style:** High-Contrast / Bold — dark-first surfaces, sharp typographic hierarchy, disciplined grid alignment, and tactile rounded interactive controls.

## Colors

The palette preserves RK FITNESS's exact brand identity: **Deep Black** (`#080808`) as the primary canvas, **Charcoal** (`#151515`) for elevated cards and navigation surfaces, **Vibrant Orange** (`#FF6B00`) for primary actions and active states, **White** (`#FFFFFF`) for primary typography, and **Light Grey** (`#A0A0A0`) for supporting copy and metadata.

```yaml
colors:
  primary: "#FF6B00"
  primary-hover: "#FF8533"
  on-primary: "#080808"
  primary-container: "#351000"
  on-primary-container: "#FFDBCC"
  surface: "#080808"
  surface-container-low: "#101010"
  surface-container: "#151515"
  surface-container-high: "#1F1F1F"
  on-surface: "#FFFFFF"
  on-surface-variant: "#A0A0A0"
  outline: "#2A2A2A"
  outline-variant: "#3D3D3D"
  success: "#22C55E"
  on-success: "#080808"
  warning: "#F59E0B"
  on-warning: "#080808"
  error: "#DC2626"
  on-error: "#FFFFFF"
```

## Typography

Display and section headings use **Sofia Sans Extra Condensed** in uppercase or bold weights to project athletic authority and maximize hero impact without horizontal bloat. Body copy, form labels, and navigation links use **Alata** for clean geometric legibility on dark surfaces. Metrics, pricing figures, membership IDs, and timestamps use **Source Code Pro** with tabular numerals.

```yaml
typography:
  display-xl:
    fontFamily: "Sofia Sans Extra Condensed"
    fontSize: 72px
    fontWeight: 800
    lineHeight: 74px
    letterSpacing: -0.5px
  display-xl-mobile:
    fontFamily: "Sofia Sans Extra Condensed"
    fontSize: 32px
    fontWeight: 800
    lineHeight: 36px
    letterSpacing: -0.25px
  display-lg:
    fontFamily: "Sofia Sans Extra Condensed"
    fontSize: 52px
    fontWeight: 800
    lineHeight: 56px
    letterSpacing: -0.25px
  display-lg-mobile:
    fontFamily: "Sofia Sans Extra Condensed"
    fontSize: 32px
    fontWeight: 800
    lineHeight: 36px
    letterSpacing: 0px
  headline-lg:
    fontFamily: "Sofia Sans Extra Condensed"
    fontSize: 36px
    fontWeight: 700
    lineHeight: 42px
    letterSpacing: 0px
  headline-lg-mobile:
    fontFamily: "Sofia Sans Extra Condensed"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 32px
    letterSpacing: 0px
  headline-md:
    fontFamily: "Sofia Sans Extra Condensed"
    fontSize: 28px
    fontWeight: 700
    lineHeight: 34px
    letterSpacing: 0.25px
  title-lg:
    fontFamily: "Alata"
    fontSize: 20px
    fontWeight: 400
    lineHeight: 28px
    letterSpacing: 0px
  title-md:
    fontFamily: "Alata"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 24px
    letterSpacing: 0.1px
  body-lg:
    fontFamily: "Alata"
    fontSize: 16px
    fontWeight: 400
    lineHeight: 26px
    letterSpacing: 0px
  body-md:
    fontFamily: "Alata"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 22px
    letterSpacing: 0.1px
  label-lg:
    fontFamily: "Alata"
    fontSize: 14px
    fontWeight: 400
    lineHeight: 20px
    letterSpacing: 0.5px
  label-sm:
    fontFamily: "Alata"
    fontSize: 12px
    fontWeight: 400
    lineHeight: 16px
    letterSpacing: 0.5px
  mono-lg:
    fontFamily: "Source Code Pro"
    fontSize: 24px
    fontWeight: 700
    lineHeight: 30px
    letterSpacing: -0.5px
  mono-md:
    fontFamily: "Source Code Pro"
    fontSize: 14px
    fontWeight: 600
    lineHeight: 20px
    letterSpacing: 0px
```

## Layout & Spacing

Marketing pages use a 12-column fluid grid inside a centered `1280px` max-width container with generous vertical section rhythm (`64px`–`96px`). Dashboards use a persistent `260px` sidebar on desktop (`lg:` and up) paired with a fluid main workspace, collapsing into a slide-over drawer on mobile and tablet. All spacing follows a strict `4px` / `8px` base grid.

```yaml
spacing:
  gutter-xs: 4px
  gutter-sm: 8px
  gutter-md: 16px
  gutter-lg: 24px
  gutter-xl: 32px
  section: 64px
  page-margin: 24px
```

## Elevation & Depth

Depth is achieved through **Tonal Layers** and **Low-Contrast Outlines** rather than heavy drop shadows. Primary canvas sections sit on `surface` (`#080808`), cards and sidebars sit on `surface-container` (`#151515`) with a crisp `1px` `outline` (`#2A2A2A`) border, and interactive hover states step up to `surface-container-high` (`#1F1F1F`) or highlight with a `primary` (`#FF6B00`) border. Highlighted membership tiers use a subtle orange border and warm gradient accent without neon glow blobs.

## Shapes

Cards, form containers, and dashboard panels use a `16px` (`lg`) corner radius for a modern athletic feel. Buttons and form inputs use `8px` (`DEFAULT`) for crisp tactile precision, while status badges and pill tags use `9999px` (`full`).

```yaml
rounded:
  sm: 4px
  DEFAULT: 8px
  md: 12px
  lg: 16px
  xl: 24px
  full: 9999px
```

## Motion & Micro-interaction

Motion is crisp, athletic, and restrained. Button hovers, border highlights, and link transitions respond within `150ms` using `ease-out`. Drawers, modals, and tab panels enter smoothly over `250ms` with deceleration. No looping animations or layout-shifting transitions are used.

```yaml
motion:
  state-change:
    duration: 150ms
    delay: 0ms
    timingFunction: ease-out
  surface-enter:
    duration: 250ms
    delay: 0ms
    timingFunction: cubic-bezier(0.2, 0, 0, 1)
  surface-exit:
    duration: 150ms
    delay: 0ms
    timingFunction: cubic-bezier(0.3, 0, 1, 1)
```

## Voice & Content Strategy

- **Tone of Voice:** Direct, disciplined, motivating, and grounded. Headlines are punchy and imperative; supporting copy is clear and free of fluff.
- **Capitalisation:** Display headlines and primary CTAs use bold uppercase (`BUILD YOUR STRONGEST SELF.`, `JOIN NOW`); navigation, form labels, and table headers use Title Case; body copy uses sentence case.
- **Terminology:** Always use **RK FITNESS**, **Membership** (not subscription), **Member** (not user/customer), and **₹** (INR) with comma grouping (`₹999`, `₹4,999`, `₹8,999`).
- **Button Labels:** Action-oriented (`Join Now`, `Explore Memberships`, `Renew Membership`, `Create Account`, `Add Plan`).

## Components

Component implementations live as individual HTML sticker sheet files in `components/`. Each file contains the canonical, styled HTML components with `<!-- COMPONENT: name -->` comment markers. Read each file before use.

- **Badge** → `@components/badge.html` — `badge-numeric`, `badge-dot`
- **Button** → `@components/button.html` — `button-primary`, `button-icon`, `button-with-icon`
- **Card** → `@components/card.html` — `card-elevated`, `card-action`, `card-interactive`, `card-interactive-2`
- **Input Field** → `@components/input-field.html` — `input-field-text`, `input-field-icon`
- **Table** → `@components/table.html` — `table-standard`, `table-interactive`, `table-selectable`
