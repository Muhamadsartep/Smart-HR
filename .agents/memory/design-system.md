---
name: Design System
description: Visual design decisions for the app — canvas color, card style, nav structure
---

# Design System

## Visual foundation (final agreed spec)
- **Canvas background**: `#F9FAFB` (Tailwind `bg-gray-50`) — body, `html`, `#root`, and `.app-canvas` all set to this
- **Cards / surfaces**: White (`#ffffff`) with `border: 1px solid #E5E7EB` (`border-gray-200`) and minimal shadow `0 1px 3px rgba(0,0,0,0.04)` — NOT heavy shadows, NOT borderless
- **Dark mode cards**: `#1a1d24` background, `border: rgba(255,255,255,0.07)`

**Why:** User provided explicit reference spec: "bg-gray-50 background, white cards, border-gray-200 (subtle borders instead of heavy drop shadows)." Heavy shadow / blue-gray canvas approaches were rejected.

## Navigation
- **Sidebar**: Flush full-height panel, `border-right: 1px solid #E5E7EB`, white background, no floating/rounded-card style
- **Header**: White background, `border-bottom: 1px solid #E5E7EB`, no frosted glass, `height: 64px`
- **Active sidebar item**: Indigo pill background (`#EEF2FF`) — no inset left bar

**Why:** Reference said "no sidebar / top nav only" but sidebar is required for navigation. Compromise: keep sidebar, style it cleanly to match border-based aesthetic.

## Dashboard layout (reference-matching rebuild)
- **Grid**: 4 KPI cards row → asymmetric `xl:grid-cols-3` (2fr charts + 1fr roster table)
- **Charts** (Recharts): Line chart (Present/Absent/Late trends, 8 weeks), Bar chart (dept headcount), progress bars (dept attendance rate)
- **KPI sparklines**: `AreaChart` mini charts inside each KPI card
- **Roster table**: Tabs (All/Present/Late/Absent), search input, paginated rows (8/page), status badges

## CSS / ThemeContext
- `bgDefault` = `#F9FAFB` in ThemeContext — synced with body/html so CssBaseline and CSS class agree
- `MuiCard.root`: `borderRadius: 12`, `border: 1px solid #E5E7EB`, `boxShadow: '0 1px 3px rgba(0,0,0,0.04)'`
- `MuiTableContainer.root`: same border approach
- `MuiPaper.elevation0/1`: border-based, no heavy shadows

## How to apply
- When adding new pages/cards: use `bg-white rounded-xl border border-gray-200 shadow-sm` (Tailwind) or MuiCard (theme handles it)
- Avoid inline `boxShadow` overrides with large blur values — they fight the reference spec
- Do NOT use `m: '12px'` floating-card on sidebar — that was tried and reverted
