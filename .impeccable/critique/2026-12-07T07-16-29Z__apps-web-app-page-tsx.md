---
target: critique dan audit (landing + dashboard)
total_score: 25
max_score: 40
na_heuristics: 
p0_count: 1
p1_count: 3
timestamp: 2026-12-07T07-16-29Z
slug: apps-web-app-page-tsx
---
# Critique: Quick EDA (landing + dashboard), 2026-12-07

Method: dual-agent (A: design review subagent, B: detector + browser subagent)

## Nielsen heuristics: 25/40 (Acceptable)
| # | Heuristic | Score | Key issue |
|---|---|---|---|
| 1 | Visibility of system status | 3 | Below the lg breakpoint the filter bar is hidden under the header |
| 2 | Match with the real world | 3 | Jargon leaks into the UI: uniq(a)=uniq(b)=uniq(a,b), "Code", "0.5–0.5% each" |
| 3 | User control and freedom | 2 | "Clear session" and "New file" are the same action, with no confirmation |
| 4 | Consistency and standards | 2 | KPI "Duplicates 0" contradicts the "25 rows repeat" check; info checks are blue in the checklist but amber in the drawer |
| 5 | Error prevention | 2 | No guard before clear or before showing sensitive values |
| 6 | Recognition rather than recall | 3 | Sidebar hidden below lg with no replacement |
| 7 | Flexibility and efficiency | 2 | No shortcuts, no URL state, no export |
| 8 | Aesthetic and minimalist design | 3 | Summary paragraph repeats the Key findings chips |
| 9 | Error recovery | 2 | Raw DuckDB parser error shown to the user |
| 10 | Help and documentation | 3 | Summary/Analyst modes, EN/ID toggle and "Code" type are not explained |

## Design specificity
The content is product-specific, but the frame is generic (Stitch Material kit, centred hero, numbered report).

Detector results:
- CLI: 0 findings. The detector only regex-matches .tsx files, so this is weak evidence.
- Browser overlay: 9 findings.
  - Real bug: Term tooltip inherits uppercase from the stat label (ui.tsx:142-159).
  - Real: line length about 120 characters in the summary paragraph.
  - False positives: nested-cards and cramped-padding on the segmented control, the ID placeholder and the preview table wrapper.

## Priority issues
- **P0:** The filtered summary reports the wrong column count (6 on desktop, 3 on mobile, against 11). Cause: engine.worker.ts:246 passes only the visible recomputed columns to summaryFor. Command: harden.
- **P1:** The filter bar (sticky top-14) is hidden under the wrapping header below lg, and there is no mobile navigation. Command: adapt.
- **P1:** The summary has no verdict hierarchy, and the duplicates KPI contradicts the duplicates check. Command: layout, clarify.
- **P1:** Raw parser errors reach the user (Landing.tsx:66). Command: clarify.
- **P2:** The insight engine promotes "nearly even" findings for PII and high-cardinality columns, and email, no_hp and nik are typed categorical. Command: harden.

## Persona red flags
- Alex (power user): no shortcuts, no URL state or export, non-round histogram ticks, unranked cards.
- Sam (assistive technology): drawer has no focus trap, link names are duplicated, no skip link, no h1, chart canvases lack data alternatives, segmented control has no arrow-key support.
- Jordan (first-timer): "EN | ID" language toggle collides with the ID type chip, Summary/Analyst modes are unexplained, nothing shows that charts can be clicked to filter.

## Minor observations
- Privacy pill hidden below md.
- Loading screen has no brand header.
- Date-only values show 00:00:00.
- Chart colour follows chart kind instead of column type.
- Drawer does not label full-dataset stats while a filter is active.
- No skeleton while charts lazy-load.

## Audit: 12/20 (Acceptable)
| Dimension | Score |
|---|---|
| Accessibility | 2 |
| Performance | 3 |
| Responsive | 2 |
| Theming | 3 |
| Implementation integrity | 2 |

Key audit findings:
- Contrast 3.25:1 at QualitySection.tsx:166.
- All 31 interactive elements on the mobile dashboard are under 44px.
- ECharts loads eagerly on the landing page (Dashboard is imported statically in page.tsx:3).
- Chart palette hex values in options.ts are outside the design tokens.

## Questions to consider
- How can the privacy promise be made provable?
- Is the dashboard a report or a triage queue?
- Should uninteresting columns collapse?
