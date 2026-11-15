---
name: guc-ui
description: The UI rulebook of the GUC Scheduling app (Team el-Homosy). Use it whenever you create, change, restyle or review any frontend page or component in frontend/src (pages, modals, forms, tables, empty states, copy), and before asking AI for a design. It lists the 18 "AI slop" tells to avoid, the UX principles from the ACL UI/UX workshop, the copy rules, a design-brief template and a checklist to verify a page.
---

# GUC Scheduling UI rulebook

Sources: `docs/UI_GUIDE.md` (the shared library and its rules), the ACL UI/UX workshop slides and the TA's tips
(CSEN704, Nov 2026), Maya Brennan, "How to de-slopify your designs" (UX Collective, Sep 2026), and
Material Design 3 (reference below). If this file and `UI_GUIDE.md` ever disagree, fix both so they match.

Reference (Material Design 3, recommended by the TA): rules https://m3.material.io · foundations (layout, spacing,
accessibility) https://m3.material.io/foundations · tokens https://m3.material.io/foundations/design-tokens ·
components (dialogs, search, tables) https://m3.material.io/components · colour shades https://m3.material.io/theme-builder.
Use them for **principles** (section 9 lists the ones we adopt). We do not install MUI or Material Web: our
components stay `components/ui` and our tokens stay `styles/tokens.css`.

> Good UI is a series of decisions you can defend. Make the user's next step obvious. Make every exception intentional.

## 0. How to work (every UI task)

1. **Understand** the user and the journey (section 1) before touching code. Open the page as that role.
2. **Explore**: for anything bigger than a small fix, propose **two options with trade-offs** first. No code yet.
3. **Choose**: pick one and say why in one sentence.
4. **Build** only from `components/ui` + tokens (section 3). Edit only your own module; shared changes go in a
   separate `chore/...` PR.
5. **Verify** with the checklist in section 8 (states, phone width, build).

**Test edge cases while you build, not at the end:** an empty list, a filter with no results, a slow network, an
error from the server, a very long name, a phone screen. The test that matters most: **can a first-time user finish
the task without help?**

**Reject or modify at least one AI suggestion per feature and write why** ("Claude suggested a stat row; I removed it
because the coordinator only needs the pending count"). The AI chat logs are graded; this shows you own the design.

Never ask the AI to "make it modern / beautiful / less vibecoded". Name the exact element and the exact change
(section 7 has the brief template).

## 1. Think like the user: design the journey, not the screen

Each page answers: **who is here, what are they trying to do, what is their next step?**
Requirements say WHAT; the layout decides HOW. Put the page's main action where the journey expects it.

| Role | Main journey |
| --- | --- |
| Normal student | My Schedule → Swap Groups → send a swap request → accept one |
| Advising student | Preferences → review schedule → slot-change request → settle extra hours |
| Advisor | Advising Students → build draft → extra hours → Ready for Student Review → process |
| Coordinator | Dashboard → review requests (slot changes, removals, extra hours, graduation plans) → templates, groups |
| Admin | Terms, catalogue, offerings, user accounts, financial records |

A page that only shows data still ends with the next step (a button, a link, or an empty state with an action).

## 2. The 18 slop tells: never ship these

| # | Tell | Rule in this app |
| --- | --- | --- |
| 1 | Gradient + glow buttons | Buttons are flat `Button` variants only (primary, secondary, ghost, danger). No gradients, glows, coloured shadows. |
| 2 | Emoji as icons | Icons come from `<Icon name="…">` only (alert, calendar, clock, pin, check, x …). No emoji or symbol characters (⚠ 📅 ✅) in UI text. |
| 3 | Heavy shadows | Only the shadow tokens: `--shadow-xs` (rare), `--shadow-popover` (menus), `--shadow-modal`, `--shadow-drawer`. Cards use a border, not a shadow. |
| 4 | Boring / formulaic layouts | Don't default to "header + 3 stat tiles + table". The layout follows the journey (section 1). Stat tiles only when the numbers drive a decision. |
| 5 | Overly verbose + visually dense | Subtitle: one short line or none. No `Note` unless it prevents a real mistake. No helper text that repeats the label. Remove text before adding any. |
| 6 | Elements wrapped in cards | **Cards are for one situation only: comparing items side by side** (like plans on Netflix or products on Amazon): e.g. the swap groups a student chooses between. Everything else (profiles, details pages, forms, dashboards, settings) uses section headings, spacing and dividers. **No cards on profile pages.** Never a card inside a card, never a boxed tile per field. |
| 7 | Glassmorphism | No blur, frosted or translucent panels. |
| 8 | Rounded everything | Use the radius tokens only (`--radius-*`); never `borderRadius: 999` or a raw number. Pills only for badges, filter chips, switches. |
| 9 | Inconsistent spacing | Spacing only from `--space-1…8` (4, 8, 12, 16, 20, 24, 32 px) and the layout helpers `ot-row`, `ot-col`, `ot-grid ot-grid--2/3/4`. Related things closer, unrelated sections further apart. No raw `gap: 6`, `padding: '14px 0 4px'`. |
| 10 | Basic / random fonts | Only `--font-sans` (DM Sans) and `--font-mono`. Text size comes from the components; no inline `fontSize`. Need a size the library lacks? Add a helper class to the library (chore PR). |
| 11 | No visual hierarchy | **One primary button per area, and the main action is clear by its colour** (the only teal filled button). Secondary actions are secondary/ghost; destructive is `danger` and goes through `ConfirmDialog`. The page title is the biggest text. |
| 12 | Default chart-library colours | If a chart is ever added, its colours come from the tokens (`--primary`, `--course-1…5-*`, status colours). |
| 13 | Purple / indigo or muted amber palettes | The brand is teal (`--primary`). Purple only means "open request" (`--purple`); amber only means "waiting" (`--warning`). Never as decoration. |
| 14 | Decorative gradient orbs | No blobs, orbs, glowing backgrounds, decorative gradients. |
| 15 | No organic / real elements | Prefer real content (real names, codes, dates, rooms) over placeholders and illustrations. |
| 16 | Side borders on everything | No coloured left borders on alerts, cards, rows or list items. Status uses `StatusBadge`/`Alert` tones. |
| 17 | Weird floating animations | No floating, bouncing or decorative motion. Only the spinner and the library's own transitions. |
| 18 | Neon on dark | No dark neon panels or glowing borders. |

## 3. Design system: tokens, not random values

- **Colours:** only `var(--…)` tokens from `styles/tokens.css`. Never a hex, `rgb()` or a named colour in a page.
- **Statuses:** always `<StatusBadge status="…">`; new statuses go in `config/statusTones.js` (one place decides colours).
- **Components:** build pages ONLY from `components/ui` (`PageHeader`, `Button`, `DataTable`, `SearchBar`,
  `FilterBar`, `Modal`, `Drawer`, `ConfirmDialog`, `Alert`, `EmptyState`, `KeyValue`, `Tabs` …). Don't re-make a
  modal, filter, table or badge in your module. Missing piece → add it to the library in a `chore/ui-…` PR.
- **Styling:** prefer the `ot-` classes. Inline `style={{}}` only for one-off layout that has no class yet, and only
  with tokens. No new module stylesheets that restyle library components.
- **Icons:** `<Icon>` only; icon-only buttons always have a `label`.

## 4. Usability

- **Lists:** `PageHeader` → `SearchBar` → `FilterBar` → `DataTable` → `Pagination`, with `useUrlFilters`.
- **Search first:** the search bar filters the list as the user types (debounced), no "Search" button needed.
- **Filters (progressive disclosure):** next to the search, show only the **2–3 most important** filter chips. All the
  other filters go behind one **"All filters"** button that opens a window (`Drawer` or `Modal`) listing every filter.
  Active filters show as chips with a clear-all.
- **Tables:** no sideways scrolling. Show only the **most important columns** (about 4–6) and give each row a
  **"View"** action that opens the full details. Extra info lives in the details, not in more columns.
- **Row actions:** easy to find: a visible labelled button or `RowActions` at the end of the row, never only on hover.
- **Pop-up or page:**
  - Pop-ups (`Modal`, `ConfirmDialog`) are **only for short confirmations** and tiny edits (one or two fields).
    **A pop-up with a long scroll is wrong.**
  - Anything that asks for **new information** (create a request, build a schedule, a multi-part form) **opens its own
    page**. If it has several parts, show them as **steps with milestones** (Step 1 Courses → Step 2 Hours → Step 3
    Review) and a Back / Next / Submit footer.
- **Forms that are pleasant to fill:** group fields under small headings, labels above fields, fields in an `ot-grid`
  (2–4 columns). Use the control that fits the choice: `SegmentedControl` or chips for 2–4 options, `Switch` for on/off,
  a selectable list for picking items, `Select` only for long lists. Show a live summary of what will be sent (totals,
  cost) next to the form. A hint shows an example ("e.g. 58-12876"), not a repeat of the label. The submit button says
  what it does ("Send request").
- **Schedules:** the week grid to compare timing; a list when the question is "what's next" or on small screens.

## 5. Real-world behaviour: beyond the happy path

Every action has four states. Design all of them:

| State | How |
| --- | --- |
| Default | The next step is obvious. |
| Loading | Always visible, because the internet may be slow. A page or table that is loading shows a `Spinner` in its place (never a blank page or "No data" before the data arrives). A button that is sending shows `Button loading` and is disabled so it can't be sent twice. |
| Success | `useToast()` with a short past-tense message naming the thing: "Request EH-0029 sent". |
| Error / conflict | `<Alert tone="danger">` next to the thing that failed, text from `errorMessage(err)`. Say what happened and what to do next: "Another student already accepted this request. Refresh the page." |

- **Empty states** explain the situation and offer the next step (`EmptyState` with a description and, if possible,
  an action), never just "No data". When a filter returns nothing, the white space is unavoidable: keep the search and
  filters in place and fill it with an `EmptyState` that says what was searched and offers "Clear filters".
- **Responsive:** check every page at 400 px wide: no sideways page scroll, tables scroll inside their own box,
  primary actions full width on phones.
- **Accessibility:** text contrast from tokens (already AA), every field has a label, keyboard can reach every action.

## 6. Copy rules

- Sentence case everywhere ("Save term", not "Save Term"). No exclamation marks. No emoji.
- Say the specific thing: "No students match '58-1'", not "No results". "Term saved", not "Successfully saved!".
- Toasts: short, past tense. Errors: what happened + what to do. Buttons: verb + object ("Approve request").
- One date format: "12 Nov 2026" (with time: "12 Nov 2026, 14:30"). Money: "EGP 2,400". Hours: "3 h".
- Never show requirement numbers ("Req 83") in the UI.
- No middle-dot chains as sentences. "58-12876 · CS · Semester 7" is fine as metadata under a name, not in prose.

## 7. Design-brief template (use it instead of "make it better")

```
User and goal:   <role> wants to <task> so that <outcome>.
Keep:            <requirements / data / actions that must stay>.
Use:             components/ui (<which>) and tokens only; follow .claude/skills/guc-ui.
Remove:          <the slop tells you see: extra cards, Notes, stat tiles, long subtitle …>.
Ask:             Suggest two layouts with pros and cons. Do not write code yet.
Verify:          <the journey to click through>, the four states, 400 px width, `npm run build --prefix frontend`.
```

## 8. Verify before opening a PR

- [ ] None of the 18 tells (section 2). Search your diff for `#` hex, `style={{`, `fontSize`, `borderRadius`, emoji.
- [ ] One primary button per area; destructive actions use `ConfirmDialog`.
- [ ] Cards only for comparing items side by side; none on profiles or details pages; no card inside a card.
- [ ] Pop-ups are short confirmations only; anything collecting new information is its own page (with steps if long).
- [ ] Search + 2–3 filters + "All filters"; tables show the key columns with a "View" action and no sideways scroll.
- [ ] Default, loading, success and error states work (try a slow network in DevTools and a real failure, e.g. a deadline passed).
- [ ] A first-time user can finish the task without help.
- [ ] Empty states explain and offer a next step.
- [ ] Works at 400 px wide; no sideways page scroll.
- [ ] Copy follows section 6; no requirement numbers in the UI.
- [ ] You clicked through the role's journey on `npm run dev`, and `npm run build --prefix frontend` passes.
- [ ] Your AI log shows at least one suggestion you rejected or changed, with the reason.

## 9. Material Design 3 rules we adopt

Taken from the Material Web docs (material-web.dev: theming, button, dialog, chip, elevation). Mapped to our library:

- **Button emphasis.** M3 ranks buttons by emphasis. Ours map like this:
  - `primary` = M3 *filled*: the final action that completes the flow ("Send request", "Approve", "Save"). One per area.
  - `secondary` = M3 *outlined*: important actions that are not the main one.
  - `ghost` = M3 *text*: lowest priority ("Cancel", "Clear filters", several options side by side).
  - `danger`: destructive, always through `ConfirmDialog`.
  - We keep our `--radius-button` shape, not M3's full pill (see tell 8).
- **Colour roles, not colours.** Every surface colour has a matching text colour (M3's `on-` pairs). Text on
  `--primary` uses `--on-primary`, text on a surface uses `--text` or `--muted`. Never pick a text
  colour by eye.
- **Tokens in three layers:** reference values (the palette) → system roles (`--primary`, `--surface`, `--danger`) →
  component tokens. Pages only use system roles or components, never the raw palette.
- **Type roles:** a small fixed set of roles (display, headline, title, body, label). Ours: the page title (PageHeader),
  section headings, body text and labels. Don't invent new sizes per page.
- **Elevation:** at rest, surfaces sit flat or nearly flat. Shadows are for things that float above the page (menus,
  modals, drawers) and for hover or drag. M3 warns about "shadow creep": don't add shadows to separate content;
  use spacing or a border.
- **Dialogs:** headline + short content + actions. Use them for prompts that need a response (confirm, delete,
  error). Give a dialog without a headline an `aria-label`, and keep focus trapped inside it (our `Modal` does).
- **Filter chips:** grouped in one row as a set; a good alternative to checkboxes; selected chips are clearly marked
  and removable.
- **Theme colours:** Material Theme Builder (m3.material.io/theme-builder) makes a full set of shades from one brand
  colour. Use it only when adding a new token shade, then put the value in `tokens.css` (chore PR).

## 10. Claude skills to use for UI work

| Step | Skill | Use it for |
| --- | --- | --- |
| Rules | `guc-ui` (this file) | Loads by itself on any frontend task. |
| Audit | `design:design-critique` | Give it a screenshot of a page as a role. It reports hierarchy, clutter and consistency problems. Then check its findings against this file. |
| Audit | `design:design-system` | Sweep your module's code for hardcoded values (inline styles, hex, `fontSize`, raw spacing) and components that duplicate `components/ui`. |
| Fix | `design:ux-copy` | Rewrite subtitles, empty states, errors, toasts and button labels to follow section 6. |
| Redesign | `frontend-design:frontend-design` | Only for a larger rework (a dashboard, the login page, turning a long pop-up into a step-by-step page). Always with the design brief (section 7) and "two options, no code yet". |
| Verify | `design:accessibility-review` | Final pass: contrast, labels, keyboard, focus. |

Each skill's suggestions are input, not orders: if one conflicts with this file, this file wins. Note the suggestion
you rejected and why in your AI log (section 0).
