# Hey Slotify: "show me" targets

The assistant can take the user to a page and ring one thing on it. A reply's open action (or a card link) may carry
`highlight: "<id>"`. After navigating, the driver waits up to 3s for `[data-assist="<id>"]`, scrolls it into view,
glides the ghost cursor to it and shows a ring for 2.5s. A missing target is fine: the page still opens.

## Naming rule

`<page>.<thing>[.<id>]`, built with `assistId(...parts)` (frontend) / `targetId(...parts)` (backend, `tools/system/pages.js`):
parts joined with `.`, lowercased, spaces removed, `/` -> `-`, anything outside `a-z 0-9 . -` dropped, at most 80.
`('week.course', 'CSEN 701')` -> `week.course.csen701`, `('gradplan.term', 'Winter-2027/2028')` -> `gradplan.term.winter-2027-2028`.

The backend only sends ids listed for that page in `pages.js` `TARGETS` (exact ids or anchored patterns). **A new id
needs both: the tag on the page AND the entry in `pages.js`** (the load check compares them).

## Marking a target (page owners, in your own files)

```jsx
import { assistTarget } from '../../../assistant/driver/assistId';
<Button {...assistTarget('week.pending')}>…</Button>                               // a fixed id
{groups.map((g) => <li key={g._id} {...assistTarget('swap.group', g.studyGroup)}>…</li>)}  // inside a list
```

`assistTarget` is a plain function, safe in loops and after early returns. `useAssistTarget(...)` (driver/) returns the
same thing for top-level use. Spread it on an element that already exists: no new elements, no logic.

## Unsaved changes

A page with a form in progress calls `useAssistDirty(dirty)` (before any early return). While any page is dirty the
assistant never navigates by itself; its buttons still work when the user clicks them.

## Tabs

Tab buttons are not tagged (the shared `Tabs` has no per-tab attribute). Instead `pages.js` opens the page on the tab
that shows the target, with the `?tab=` the page already reads:

| Target | Opens |
| --- | --- |
| `swap.group.*` | `/swap-groups?tab=find` |
| `swap.myrequest` | `/swap-groups?tab=mine` |
| `swap.tab.find` / `swap.tab.requests` / `swap.tab.mine` | that tab (no ring) |
| `eh.request.*` | `/my-extra-hours?tab=topay` while it awaits a payment choice, else `?tab=past` |
| `eh.tab.topay` / `eh.tab.past` | that tab (no ring) |

## Registered ids

| Page | Id | Element | File | Owner |
| --- | --- | --- | --- | --- |
| Weekly Schedule | `week.slot.<day>.<1-5>` (saturday-thursday) | a class cell of the week grid | `m08-templates/components/WeekGrid.jsx` (`assistPrefix="week.slot"`, set by MySchedulePage) | Habiba Wael (WeekGrid), Layal Maged (m09) |
| Weekly Schedule | `week.course.<code>` | a registered course row | `m09-schedules/components/MyWeekPanels.jsx` | Layal Maged (m09) |
| Weekly Schedule | `week.pending` | "Pending requests" button (advising, before processing) | `m09-schedules/pages/MySchedulePage.jsx` | Layal Maged (m09) |
| Weekly Schedule | `week.past` | "Past requests" button (advising) | `m09-schedules/pages/MySchedulePage.jsx` | Layal Maged (m09) |
| Weekly Schedule | `week.calendar` | "Sync calendar" button (once processed) | `m09-schedules/pages/MySchedulePage.jsx` | Layal Maged (m09) |
| Scheduling Preferences | `pref.<kind>` (desireddaysoff, avoideddays, preferreddays, avoidedtimeranges, preferredtimeranges, preferredgroups) | a kind's row in "My ranked list" (only kinds with items) | `m08-templates/pages/PreferencesPage.jsx` | Habiba Wael (m08) |
| Scheduling Preferences | `pref.note` | the note to the advisor (edit or read-only) | same | Habiba Wael (m08) |
| Scheduling Preferences | `pref.save` | "Save preferences" button | same | Habiba Wael (m08) |
| Scheduling Preferences | `pref.deadline` | "Open until … / Closed on …" | same | Habiba Wael (m08) |
| Swap Groups | `swap.group.<group>` | a group card on Find a Group | `m08-templates/pages/SwapGroupsPage.jsx` | Habiba Wael (m08) |
| Swap Groups | `swap.myrequest` | my open request on My Requests | same | Habiba Wael (m08) |
| My Extra Hours | `eh.request.eh-<4 digits>` | a To Pay request card / a past request's reference | `m03-profile/pages/MyExtraHoursPage.jsx` | Salma (m03) |
| Wallet | `wallet.balance` | the balance summary | `m03-profile/components/WalletBalanceCard.jsx` | Salma (m03) |
| Wallet | `wallet.history` | the transaction history | `m03-profile/pages/WalletPage.jsx` | Salma (m03) |
| Academic History | `history.gpa` | the Cumulative GPA | `m10-academic/components/RecordAside.jsx` | Hana Sakr (m10) |
| Academic History | `history.course.<code>` | a course row (Transcript term / Mandatory) or its code (Current) | `m10-academic/components/SemesterCards.jsx`, `AcademicHistoryView.jsx` | Hana Sakr (m10) |
| Graduation Plan | `gradplan.term.<season>-<yyyy>-<yyyy>` | a term on the road | `m02-notifications/components/GraduationRoad.jsx` | Module 2 owner |
| Home (students) | `home.deadlines` | the welcome band with the deadline timeline | `pages/dashboard/StudentHomeParts.jsx` | Module 1 owner |
| Home (students) | `home.attention` | "Needs your attention" | same | Module 1 owner |

`AcademicHistoryView`, `SemesterCards`, `GraduationRoad`, `RecordAside` and the Attention block also show on staff and
coordinator pages; the tags do nothing there (staff pages list no targets in `pages.js`).
