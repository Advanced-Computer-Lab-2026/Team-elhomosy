# Module 9: Schedule Lifecycle (owner: Layal)

Sprint 2 · branch `feature/m09-removal-review`

> **Reminder:** a requirement only scores if it works end to end: page + API + database. No partial marks.
> Evaluation is on a fresh clone of `main` with the seeded database, and nothing may be edited during it.

---

## Reqs 65-68: Coordinator review of mandatory-course removal requests

### 1. TL;DR

- Advisors ask for a **mandatory course** (failed or unattended) to be removed from an advising student's schedule.
  The **Coordinator** lists, searches, filters and opens these requests.
- The list shows the **current term** only (all statuses, newest first). The details page explains **why the course is
  mandatory** from the student's academic record.
- Approve / reject (req 69) is **not** built yet. The details page has a marked place for it.
- No new model: the requests are Hana Sakr's `MandatoryRemovalRequest` (`backend/src/models/MandatoryRemovalRequest.js`).

### 2. Requirements (from the official xlsx)

| Req | Who | I should be able to… |
|---|---|---|
| **65** | Coordinator | view a list of mandatory-course removal requests |
| **66** | Coordinator | search mandatory-course removal requests using a student ID, course code or Advisor's name or GUC email |
| **67** | Coordinator | filter mandatory-course removal requests by Advisor, request status and submission date |
| **68** | Coordinator | view and select a request from the displayed search or filter results to open its details |
| 69 *(later PR)* | Coordinator | approve or reject a request and provide a response note. Approval removes the course from the mandatory list and any unprocessed draft schedule; rejection leaves it mandatory |

Valid removal cases (sheet): an incorrect mandatory designation due to first- or second-makeup eligibility, or deferral
when the student completed more than 157 hours or would otherwise take restricted pairs of CS, Math or Physics courses
in the same term. Students always receive a first makeup; a second makeup is available only with one or two failed courses.

### 3. The model (read only, owned by Hana Sakr)

`student`, `advisor` (User refs), `courseCode` (String), `reasonType`
(`wrong_designation_makeup` | `deferral_over_157_hours` | `deferral_restricted_pair`), `reason` (the Advisor's text),
`term` (Term ref), `status` (`Pending` | `Approved` | `Rejected`, default `Pending`), `reviewedBy`, `reviewedAt`,
`coordinatorNotes`, timestamps (`createdAt` = submission date).
Partial unique index: **one Pending request per student + course** (a rejected request can be resubmitted).

### 4. Decisions

| # | Decision | Why |
|---|---|---|
| D1 | **Coordinator only**, in the frontend (`roles: ['coordinator']`) and the backend (`protect, authorize(ROLES.COORDINATOR)`). Advisors, admins and students get **403**. | The requirements are the Coordinator's. |
| D2 | The list shows the **current term** (`Term.isCurrent`), all statuses, newest first. **No term filter.** The subtitle names the term. The details page opens a request of **any** term. | Requests are reviewed during that term's advising. |
| D3 | The **Advisor** column and filter use the stored **`request.advisor`** (who submitted it), not the student's current advisor. | Matches the model and stays correct after a reassignment. (Module 5's slot-change page uses the current advisor; ours differs on purpose.) |
| D4 | One search box over **student ID, course code, Advisor name, Advisor email**: case-insensitive, partial, regex-escaped. Spaces in course codes are optional (`csen202` finds `CSEN 202`). Student **names** are not searched (req 66 doesn't list them). | Req 66. |
| D5 | Filters: **Advisor**, **Status**, **Reason type** (all multi) and **Submitted** date range. OR inside a filter, AND across filters and the search. Everything lives in the URL (`useUrlFilters`) and resets to page 1. | Req 67 (+ reason type as a useful extra). |
| D6 | The date chip is **Module 5's `DateRangeFilter`**, imported as is (plus its styles from `m05-advisors/slot-changes.css`). Same contract as Module 5: the URL keeps `YYYY-MM-DD`, the page sends ISO start / end of the **local** day, the backend uses `$gte` / `$lte` on `createdAt`. | One look and one behaviour for "Submitted" across the app. If Module 5 renames its `.m05-drp*` classes, tell Module 9. |
| D7 | FilterBar's own "Clear all" is hidden (CSS, only inside our filter row) and the page draws its own after the **Submitted** chip, with the shared `ot-filterbar__clear` class. It clears chips **and dates**, keeps the search, and also shows when only a date range is set. | FilterBar renders "Clear all" before anything placed after it. No shared file is edited. |
| D8 | Status and reason-type values are validated against the **model's enum** (`schema.path(...).enumValues`), so there are no raw strings and no change to `enums.js`. Reason-type **labels** live in Module 9 (`removalRequests.js`). | Shared files change only in separate PRs. |
| D9 | "Why it's mandatory" uses a **compact copy of Module 10's rule** (never passed + latest attempt failed or unattended) and its makeup labels, in our controller. Module 10's file is not edited. | Keep in sync with `getMandatoryCandidates` / `placeAttempts` in `m10-academic.controller.js` if that rule changes. |
| D10 | Course name and credit hours are looked up in the catalogue **by code** (the request only stores the code). Missing code → "Not in the catalogue". | |
| D11 | The details page keeps the list's search / filters / page: the row click passes `location.search` in router state, and the breadcrumb links back to it. | Same pattern as Module 5. |
| D12 | Req 69 placeholder: a **Decision** card. Pending → "Waiting for the Coordinator's decision" + a code comment where Approve / Reject go. Nothing clickable. | Built in the req 69 PR. |

### 5. Backend

Files: `backend/src/controllers/m09-removal-requests.controller.js`, `backend/src/routes/m09-schedules.routes.js`
(mounted at `/api/schedules`).

| Req | Method + path | Response |
|---|---|---|
| 65-67 | `GET /api/schedules/removal-requests?search=&advisor=<id>,<id>&status=Pending,Approved&reasonType=a,b&from=<ISO>&to=<ISO>&page=&limit=` | `{ items, total, page, limit, term: { _id, name } \| null }` |
| 67 | `GET /api/schedules/removal-requests/filter-options` | `{ advisors: [{ _id, fullName }] }`: the Advisors with a request in the current term |
| 68 | `GET /api/schedules/removal-requests/:id` | `{ request }` |

List item:
```
{ _id, status, reasonType, createdAt,
  student: { _id, fullName, studentId }, course: { code, name }, advisor: { _id, fullName, email } }
```
Details:
```
{ _id, status, reasonType, reason, createdAt, reviewedAt, coordinatorNotes,
  term: { _id, name },
  student: { _id, fullName, email, studentId, major, currentSemester, completedHours },
  course: { code, name, creditHours },
  advisor: { _id, fullName, email },
  reviewedBy: { _id, fullName, role } | null,
  mandatory: { isCandidate, result: 'failed' | 'unattended' | null, whenLabel, attempts, explanation } }
```
`mandatory` reads only this student's AcademicRecord rows for this course:

| Case | `isCandidate` | Shown |
|---|---|---|
| never passed, latest attempt failed / unattended | `true` | "Failed – Spring makeup (first) 2025/2026" + attempts on record |
| passed at some point | `false` | "Passed in …, so it is no longer mandatory." |
| latest attempt in progress | `false` | "Currently in progress (…), so it is not a mandatory candidate." |
| no rows | `false` | "No attempt of this course is on the student's academic record." |

Errors: **401** not logged in · **403** not the Coordinator · **400** invalid id, advisor id, status, reason type or date
(`Unknown status: Foo`, `Invalid from date`, …) · **404** request not found. No current term → the list is empty with `term: null`.

### 6. Frontend

Files in `frontend/src/modules/m09-schedules/`: `routes.jsx`, `removalRequests.js` (API calls, labels, date helpers),
`pages/RemovalRequestsPage.jsx`, `pages/RemovalRequestDetailsPage.jsx`, `removal-requests.css` (`m09-rr-*`, tokens only).

| Path | Page |
|---|---|
| `/removal-requests` | PageHeader (subtitle = current term) → SearchBar → filter row (Advisor · Status · Reason type · Submitted · Clear all · "Showing x of y") → DataTable (Student = name + ID, Course = code + name, Reason type, Advisor = name + email, Submitted, Status) → Pagination. EmptyState with "Clear filters" when nothing matches. |
| `/removal-requests/:id` | Breadcrumbs back to the same list · title "<code> removal request" + StatusBadge · cards: Request (reason type, term, submitted, status, Advisor's reason), Student, Course, Advisor, Why it's mandatory, Decision. |

Sidebar: not in `config/navigation.js` yet (shared file, separate chore PR). Until then, open the page by typing the URL.

### 7. Seed (`backend/src/seed/modules/m09-schedules.js`, runs after Module 10)

11 requests. Every course is a real mandatory candidate in Module 10's records, and every advisor is the student's
assigned advisor. Current-term dates are relative to the seed time ("N days ago"), so the date presets keep working.
Reviewed requests: `reviewedBy` = the Coordinator (Dr. Salma Farouk). No StudentSchedule is created or changed.

| # | Term | Student (advisor) | Course | Reason type | Status | Submitted |
|---|---|---|---|---|---|---|
| 1 | Winter 2026/2027 | Ali Ashraf (Heba Youssef) | CSEN 202 | wrong_designation_makeup | Rejected | 20 days ago |
| 2 | Winter 2026/2027 | Malak Hany (Ahmed Mansour) | PHYS 202 | deferral_over_157_hours | Approved | 18 days ago |
| 3 | Winter 2026/2027 | Seif Abdelrahman (Mariam Khaled) | COMM 401 | wrong_designation_makeup | Rejected | 16 days ago |
| 4 | Winter 2026/2027 | Hamza Wael (Omar Sherif) | CSEN 702 | deferral_restricted_pair | Approved | 12 days ago |
| 5 | Winter 2026/2027 | Rana Magdy (Karim Adel) | MNGT 601 | deferral_over_157_hours | Pending | 9 days ago |
| 6 | Winter 2026/2027 | Jana Tamer (Omar Sherif) | PHYSt 301 | deferral_over_157_hours | Pending | 6 days ago |
| 7 | Winter 2026/2027 | Farida Mostafa (Mariam Khaled) | CSEN 202 | wrong_designation_makeup | Pending | 3 days ago |
| 8 | Winter 2026/2027 | Youssef Ibrahim (Ahmed Mansour) | PHYSt 301 | deferral_restricted_pair | Pending | 1 day ago |
| 9 | Winter 2026/2027 | Ali Ashraf (Heba Youssef) | CSEN 202 (resubmitted) | wrong_designation_makeup | Pending | today |
| 10 | Spring 2025/2026 | Seif Abdelrahman (Mariam Khaled) | DE 303 | wrong_designation_makeup | Rejected | 15 Feb 2026 |
| 11 | Spring 2025/2026 | Rana Magdy (Karim Adel) | DE 404 | deferral_over_157_hours | Approved | 17 Feb 2026 |

Why each reason fits: over-157 rows have more than 157 completed hours; restricted-pair rows have the paired CS courses
in progress (Hamza: CSEN 901/903, Youssef: CSEN 701-704); Farida and Ali have one failed course (second makeup open);
Seif's makeup claim is rejected (three failed/unattended courses), and so is the unattended DE 303 (no makeup).
Mostafa Gamal and Nada Essam have no advisor, so they have no requests.

**Self-check** (the seed stops with `Module 9 seed (removal requests): …`): every student / course / term resolves, each
course is a candidate, the advisor is the assigned one, the hours and in-progress pairs hold, and after inserting:
11 total, 9 in the current term, 5 Pending / 3 Approved / 3 Rejected, at least 3 advisors, all 3 reason types.

### 8. Testing

**API** (`npm run dev`, then `cd backend; npm run token -- coordinator@guc.edu.eg`, Postman → Bearer token)

```
GET /api/schedules/removal-requests                         -> total 9, term.name "Winter 2026/2027"
GET /api/schedules/removal-requests?search=csen202          -> 3
GET /api/schedules/removal-requests?status=Pending          -> 5
GET /api/schedules/removal-requests/filter-options          -> 5 advisors
GET /api/schedules/removal-requests/<id>                    -> { request } with mandatory
GET /api/schedules/removal-requests?status=Foo              -> 400
GET /api/schedules/removal-requests/abc                     -> 400
```

**Evaluation checklist** (freshly seeded database, logged in as `coordinator@guc.edu.eg`)

- [ ] **65** `/removal-requests` shows 9 requests for Winter 2026/2027, newest first (Ali's Pending CSEN 202 on top); the 2 Spring 2025/2026 requests are not listed.
- [ ] **65** Columns: student name + ID, course code + name, reason type label, advisor name + email, submitted date, coloured status.
- [ ] **65** An advisor (`ahmed.mansour@guc.edu.eg`), the admin or a student cannot open the page; the API answers 403.
- [ ] **66** Search `64-10045` → 2 · `csen202` / `CSEN 202` → 3 · `mansour` → 2 · `karim.adel@` → 1 · `(` → 0, no error.
- [ ] **67** Status = Pending → 5 · Approved + Rejected → 4 · Advisor = Dr. Omar Sherif → 2 · Reason type = over 157 hours → 3.
- [ ] **67** Submitted = Last 7 days → 4 (Jana, Farida, Youssef, Ali) · a custom range works and includes its last day.
- [ ] **67** Filters + search combine (`csen202` + Rejected → 1); refresh keeps them; "Clear all" sits after Submitted and clears chips and dates; "Clear filters" in the empty state clears everything.
- [ ] **68** Clicking a row opens its details; the breadcrumb returns to the same filtered list.
- [ ] **68** Ali's Pending CSEN 202: "Failed – Spring makeup (first) 2025/2026", Decision card says it is waiting (nothing clickable).
- [ ] **68** Malak's PHYS 202 (Approved): reviewed by "Dr. Salma Farouk (Coordinator)", reviewed at, coordinator note.
- [ ] **68** Rana's MNGT 601: "Unattended – Spring 2024/2025".

### 9. Commits

| Commit | Message |
|---|---|
| `9fc2f4d` | feat(m09): seed mandatory-course removal requests (reqs 65-68) |
| `97e0046` | feat(m09): list removal requests for the coordinator (req 65) |
| `9ec0c56` | feat(m09): search removal requests by student ID, course or advisor (req 66) |
| `07aebfa` | feat(m09): removal request details page (req 68). **Also contains req 67** (Advisor / Status / Reason type / Submitted filters, filter-options endpoint, the Clear all placement); there is no separate req 67 commit. |

### 10. Dependencies & coordination

- **Hana Sakr** (model owner): any change to `MandatoryRemovalRequest` fields or enum values affects our filters and seed.
- **Module 5** (Hagras): we import `DateRangeFilter` and `slot-changes.css` (`.m05-drp*` classes).
- **Module 10**: "Why it's mandatory" copies its candidate rule and makeup labels (D9); our seed relies on its AcademicRecord rows.
- **Req 69** (later PR): add Approve / Reject + response note in the Decision card; approval must also remove the course from any unprocessed draft schedule.
- **Sidebar**: one entry in `config/navigation.js` (chore PR).
