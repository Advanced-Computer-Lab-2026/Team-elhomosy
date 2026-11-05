# Module 9: Schedule Lifecycle (owner: Layal)

Sprint 2 · branches `feature/m09-removal-review` (reqs 65-68) and `feature/m09-schedule-lifecycle-2` (reqs 69, 79-82)

Contents: [Reqs 65-68](#reqs-65-68-coordinator-review-of-mandatory-course-removal-requests) ·
[Req 69](#req-69-approve-or-reject-a-removal-request) ·
[Reqs 79-82](#reqs-79-82-advising-schedule-lifecycle-validate-ready-process-reopen)

> **Reminder:** a requirement only scores if it works end to end: page + API + database. No partial marks.
> Evaluation is on a fresh clone of `main` with the seeded database, and nothing may be edited during it.

---

## Reqs 65-68: Coordinator review of mandatory-course removal requests

### 1. TL;DR

- Advisors ask for a **mandatory course** (failed or unattended) to be removed from an advising student's schedule.
  The **Coordinator** lists, searches, filters and opens these requests.
- The list shows the **current term** only (all statuses, newest first). The details page explains **why the course is
  mandatory** from the student's academic record.
- Approve / reject (req 69) is built on the same details page: see [Req 69](#req-69-approve-or-reject-a-removal-request).
- No new model: the requests are Hana Sakr's `MandatoryRemovalRequest` (`backend/src/models/MandatoryRemovalRequest.js`).

### 2. Requirements (from the official xlsx)

| Req | Who | I should be able to… |
|---|---|---|
| **65** | Coordinator | view a list of mandatory-course removal requests |
| **66** | Coordinator | search mandatory-course removal requests using a student ID, course code or Advisor's name or GUC email |
| **67** | Coordinator | filter mandatory-course removal requests by Advisor, request status and submission date |
| **68** | Coordinator | view and select a request from the displayed search or filter results to open its details |
| 69 *(own section below)* | Coordinator | approve or reject a request and provide a response note. Approval removes the course from the mandatory list and any unprocessed draft schedule; rejection leaves it mandatory |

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
| D9 | "Why it's mandatory" uses a **compact copy of Module 10's rule** (never passed + latest attempt failed or unattended) and its makeup labels. Since reqs 79-82 it lives in `backend/src/services/m09-schedule-rules.js` (`mandatoryStatus`, `mandatoryCandidates`). | Keep in sync with `getMandatoryCandidates` / `placeAttempts` in `m10-academic.controller.js` if that rule changes. |
| D10 | Course name and credit hours are looked up in the catalogue **by code** (the request only stores the code). Missing code → "Not in the catalogue". | |
| D11 | The details page keeps the list's search / filters / page: the row click passes `location.search` in router state, and the breadcrumb links back to it. | Same pattern as Module 5. |
| D12 | Req 69 placeholder: a **Decision** card. Pending → "Waiting for the Coordinator's decision" + a code comment where Approve / Reject go. Nothing clickable. | Built since: see [Req 69](#req-69-approve-or-reject-a-removal-request). |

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
- **Req 69**: built, see its own section.
- **Sidebar**: "Removal Requests" in `config/navigation.js` (coordinator), merged in the `chore/nav-removal-requests` PR.

---

## Req 69: Approve or reject a removal request

### 1. TL;DR

- On the removal request's details page (`/removal-requests/:id`), the **Coordinator** approves or rejects a **Pending**
  request with a **required response note**.
- **Approved**: the course stops being mandatory **this term**. Module 10's mandatory candidates and Module 9's
  validation (req 79) skip it, and it is **taken out of the student's current-term draft or ready-for-review schedule**
  (seats given back). A processed schedule is not changed.
- **Rejected**: nothing else changes; the course stays mandatory.

### 2. Decisions

| # | Decision | Why |
|---|---|---|
| E1 | Coordinator only (`protect, authorize(ROLES.COORDINATOR)`); a response note is **required** for both answers (max 1000 characters) and is stored as `coordinatorNotes`, with `reviewedBy` and `reviewedAt`. | Req 69. |
| E2 | Only a **Pending** request can be decided: the update is conditional on `status: 'Pending'`, so a second click or a second Coordinator gets **409**. | No double decisions. |
| E3 | An approved removal counts for **the current term only** (`MandatoryRemovalRequest.term` = the current term). A removal approved in an earlier term does not apply now. | A deferral postpones a course, it doesn't cancel it. |
| E4 | On approval, the course is removed from the student's **current-term advising schedule if it is `draft` or `ready_for_review`**: each chosen group's seat is given back with `releaseSlot()` (`services/seats.js`) and the entry is pulled, **in the same transaction** as the decision. Status and version of the schedule don't change. **Processed schedules are not changed** (reopen first, req 82). | Req 69: "removes the course from … any unprocessed draft schedule". |
| E5 | If a slot-change request for that course **in that schedule** is still pending, approval is **blocked with 409** "Resolve the pending slot-change request for this course first". The slot-change request itself is not changed. | Its group would disappear under it. |
| E6 | **Module 10 change** (agreed with Hana Sakr, the only edit outside Module 9): `getMandatoryCandidates` in `m10-academic.controller.js` skips courses with an **Approved** removal for the **current term**. Exactly: the import adds `Term, MandatoryRemovalRequest`; the header comment now describes the rule; before the loop, `MandatoryRemovalRequest.distinct('courseCode', { student, term: current, status: 'Approved' })`; in the loop, `if (removed.has(latest.courseCode)) continue;`. | One rule for "mandatory" across modules. |
| E7 | After approval, the "Why it's mandatory" card shows a **"Removed (approved)"** badge; the failed / unattended attempt stays under it, and the note says which term the removal covers. | The record still explains why it *was* mandatory. |

### 3. Backend

| Method + path | Body | Response |
|---|---|---|
| `PATCH /api/schedules/removal-requests/:id/decision` | `{ decision: 'Approved' \| 'Rejected', note }` | `{ request, scheduleChange }` |

`request` has the same shape as req 68's details. `scheduleChange` is `{ removedFrom: 'draft' | 'ready_for_review', courseCode }`
when the course was taken out of a schedule, else `null`.

Errors: **400** invalid id, unknown decision, missing note or note over 1000 characters · **403** not the Coordinator ·
**404** not found · **409** already decided, decided at the same moment, a pending slot-change request for the course, or
the schedule changed at the same moment.

Code: `decideRemovalRequest` and `removeFromSchedule` in `controllers/m09-removal-requests.controller.js`
(the req 68 details shape is built by the shared `requestDetails()`).

### 4. Frontend

`RemovalRequestDetailsPage.jsx`, **Decision** card:
- **Pending**: a note explaining both outcomes, then **Approve removal** (primary) and **Reject** (secondary). Each opens
  a Modal with a required **Response note** field (inline error when empty). Success updates the page in place and shows
  a toast ("Request approved. CSEN 202 was removed from the student's draft schedule." when that happened); a failure
  shows "The decision was not saved" in the card.
- **Decided**: reviewed by (name + role), reviewed at, the Coordinator's note (unchanged from req 68).

### 5. No seed case

None of the seeded pending requests' courses is in a draft or ready schedule (no failed course has a published offering
this term), so `scheduleChange` stays `null` in the demo and the "pending slot-change request" 409 can't be reached with
seeded data. Both paths are implemented.

### 6. Test checklist (Coordinator, freshly seeded database)

- [ ] Farida's **Pending CSEN 202** → Approve with a note → status **Approved**, "Dr. Salma Farouk (Coordinator)", the note, a "Removed (approved)" badge; toast "Request approved."
- [ ] Module 10's mandatory candidates for Farida (`GET /api/academic/<her _id>/mandatory-candidates`) no longer list CSEN 202.
- [ ] Rana's **Pending MNGT 601** → Reject with a note → **Rejected**; MNGT 601 is still a Module 10 candidate.
- [ ] Approve / Reject without a note → inline error; Postman without `note` → 400.
- [ ] Deciding an Approved / Rejected request (e.g. Malak's PHYS 202) → 409; an advisor token → 403.

---

## Reqs 79-82: Advising schedule lifecycle (validate, ready, process, reopen)

### 1. TL;DR

- New pages **"Advising schedules"** (`/advising-schedules`, list) and its **details** (`/advising-schedules/:id`) for
  **Advisors** (their own advising students only) and the **Coordinator** (everyone).
- The details page shows the student, a **weekly view**, every course with its lecture / tutorial / lab groups, the
  **validation issues** (79) and what else **blocks processing**, and the one action that fits the status:
  **Mark ready for student review** (80), **Process schedule** (81) or **Reopen schedule** (82).
- Every action keeps `StudentSchedule.status` **and** `User.student.workflow` (status + blocking step) in step, runs in
  **one Mongo transaction**, and is validated in the backend. Process and reopen are recorded in the **activity history**
  with Module 1's `logActivity()` (shown on Module 1's `/activity-history`, Coordinator and Admin).

### 2. Requirements (from the official xlsx)

| Req | Who | I should be able to… | Rule |
|---|---|---|---|
| **79** | Advisor, Coordinator | view all validation issues in a draft before processing | Missing mandatory courses or slots, prerequisites, unpublished offerings, clashes, capacity, allowed / approved hours. |
| **80** | Advisor, Coordinator | mark a complete, valid schedule Ready for Student Review | Only with every course and slot assigned and no blocking issue; gives the student read-only access and enables slot-change requests. |
| **81** | Advisor, Coordinator | process a valid schedule | Blocked while any slot-change request is pending or an approval / payment choice is unresolved; recorded in the activity history. |
| **82** | Advisor, Coordinator | reopen a processed schedule with a reason | Returns to draft, hidden from the student until ready again; the reason is required and recorded. |

### 3. States

```
            80 Mark ready                81 Process                     82 Reopen (reason)
  draft ───────────────────▶ ready_for_review ─────────────▶ processed ─────────────────────▶ draft (version + 1)
  (v1)                                                                                         └─ then 80 again
```

| Action | `StudentSchedule` | `student.workflow` (status / blocking step) | Activity history |
|---|---|---|---|
| 80 Ready | `draft` → `ready_for_review` | Ready for Student Review / Student is reviewing the schedule | – |
| 81 Process | `ready_for_review` → `processed`, `processedAt` = now | Processed / – | `processed`, current version |
| 82 Reopen | `processed` → `draft`, `version + 1`, `processedAt` cleared | Reopened / Advisor must update the schedule and mark it ready | `reopened`, new version, with the reason |

The values live in `WORKFLOW` and `SCHEDULE_STATUS` in `services/m09-schedule-rules.js`.

### 4. Decisions

| # | Decision | Why |
|---|---|---|
| L1 | **Who:** an Advisor sees and acts only on their **current** advising students' schedules (same rule as Module 7's draft code), the Coordinator on everyone; `requireActiveAdvisor` locks out an advisor removed from the system. Another advisor's schedule → **403**. Admins and students → **403**. | Decision 2. |
| L2 | The shared rules are in **`backend/src/services/m09-schedule-rules.js`** (a Module 9 file in the shared `services/` folder): `validateSchedule`, `processBlockers`, `mandatoryCandidates`, `mandatoryStatus`, `WORKFLOW`, `SCHEDULE_STATUS`, `ISSUE_TYPES`. Used by both Module 9 controllers and the seed's self-check. | One rule, also checked by the seed. |
| L3 | **Validation (79)** – every issue blocks Ready and Process: **missing slot** (the offering has groups of a type the entry hasn't chosen, or the chosen group no longer exists), **unpublished** offering, **clash** between any two chosen groups (`sessionsOverlap`), group **over capacity** (`assignedCount > maxCapacity`), **prerequisite** not passed (`Course.prerequisites` vs passed AcademicRecord rows), **credit hours** over `getCreditAllowance(semester, standing)`, **missing mandatory** course (a candidate – never passed, latest attempt failed or unattended – with a **published offering this term**, not in the schedule, no Approved removal this term). | Decisions 5, 6. |
| L4 | **Approved extra hours are not counted yet**: the allowance is the standard one, and the page always shows a note saying so. `ExtraHoursRequest` has no hours or term (Habiba informed). | Decision 7. |
| L5 | **Process blockers (81)**: a **pending slot-change request** on this schedule, or an **extra-hours request** of the student that is `pending`, or `approved` but not `paid` ("approval / payment unresolved"). Shown as blockers on the page and in the 409. | Decision 8. |
| L6 | Only **`ready_for_review` → processed**, only **`processed` → reopened**; a draft must be marked ready first. Each status change is a **conditional update** on `{ status, version }`, so two people acting at once get 409 instead of a double action. | No skipped steps, no races. |
| L7 | **Reopen** needs a reason (max 500 characters, also enforced by `logActivity` and the `ScheduleActivity` model). The entry is logged at the **new** version. Seats are kept. | Decision 3. |
| L8 | **Student side (82)**: a **reopened** schedule (draft with `version > 1`) shows **"Your advisor is updating your schedule"** on My Schedule and Registered Courses, with no course list (and a course URL answers 404 with that message). A first draft that was never ready (version 1) keeps "Schedule not uploaded yet" and the academic-record course list. | Decision 4 + follow-up. |
| L9 | The **weekly view** reuses Module 8's `WeekGrid` as is (like My Schedule). Only chosen groups are drawn; WeekGrid outlines two classes in the same slot in red, and the Validation card lists each clash. | No shared file edited. |

### 5. Backend

Files: `services/m09-schedule-rules.js`, `controllers/m09-advising-schedules.controller.js`,
`controllers/m09-schedules.controller.js` (student side), `routes/m09-schedules.routes.js` (mounted at `/api/schedules`).

| Req | Method + path | Response |
|---|---|---|
| list | `GET /advising-schedules?search=&status=draft,ready_for_review,processed&advisor=<id>,none&major=CS,DMET,UNDECLARED&page=&limit=` | `{ items, total, page, limit, term }` (current term, most recently updated first; `advisor` is ignored for an Advisor) |
| list | `GET /advising-schedules/filter-options` | `{ advisors: [{ _id, fullName }] }` (Coordinator; empty for an Advisor) |
| 79 | `GET /advising-schedules/:id` | `{ schedule }` |
| 80 | `POST /advising-schedules/:id/ready` | `{ schedule }` |
| 81 | `POST /advising-schedules/:id/process` | `{ schedule }` |
| 82 | `POST /advising-schedules/:id/reopen` with `{ reason }` | `{ schedule }` |

List item: `{ _id, status, version, updatedAt, processedAt, student: { _id, fullName, studentId, major, currentSemester },
advisor: { _id, fullName } | null, courseCount, creditHours, workflow: { status, blockingStep } }`.

`schedule`:
```
{ _id, status, version, processedAt, updatedAt, term: { _id, name },
  student: { _id, fullName, email, studentId, major, currentSemester, academicStanding, completedHours, workflow },
  advisor: { _id, fullName, email } | null,
  entries: [{ course: { _id, code, name, creditHours }, offering: { _id, isPublished, instructors }, isMandatory,
              slots: [{ type, group: { _id, groupNumber, sessions[], maxCapacity, assignedCount } | null }] }],
  totals: { creditHours, allowance },
  validation: { issues: [{ type, courseCode?, message }], notes: [string], blockers: [{ type, message }],
                canMarkReady, canProcess, canReopen, readyReason, processReason } }
```
Issue types: `missing_slot`, `unpublished`, `clash`, `over_capacity`, `prerequisite`, `credit_hours`, `missing_mandatory`.
Blocker types: `slot_change`, `extra_hours`.

Errors: **400** bad filter / missing or too long reason · **403** another advisor's student, or not an advisor /
coordinator · **404** not found or not an advising schedule · **409** wrong status ("Only a draft…", "Only a schedule
that is ready…", "Only a processed…"), no courses, validation issues (`details.issues`), blockers (`details.blockers`),
or changed at the same moment.

Student side (`m09-schedules.controller.js`): `GET /me` adds `updating`, `GET /me/courses` adds `updating` (and returns
no courses when it is true), `GET /me/courses/:id` answers 404 "Your advisor is updating your schedule…" (L8).

### 6. Frontend

Files in `frontend/src/modules/m09-schedules/`: `advisingSchedules.js` (API calls, labels, `entriesToWeekSessions`),
`pages/AdvisingSchedulesPage.jsx`, `pages/AdvisingScheduleDetailsPage.jsx`, `advising-schedules.css` (`m09-as-*`, tokens
only), `routes.jsx`, plus `pages/MySchedulePage.jsx` and `pages/RegisteredCoursesPage.jsx` for L8.

| Path | Roles | Page |
|---|---|---|
| `/advising-schedules` | advisor, coordinator | PageHeader → SearchBar (student ID, full name, GUC email) → FilterBar (Status, Advisor *Coordinator only*, Major, count, Clear all) → DataTable (Student, Major · Semester, Advisor *Coordinator only*, Status, Version, Courses · hours, Updated) → Pagination. |
| `/advising-schedules/:id` | advisor, coordinator | Header with status and the one action; cards: Student (incl. workflow + blocking step), Validation (issues grouped by type, blockers, the extra-hours note), Weekly view, Courses (Lecture / Tutorial / Lab cells with sessions, rooms and seats, or "Not chosen"). Ready and Process confirm with a ConfirmDialog; Reopen opens a Modal with a required reason. A blocked action stays visible and disabled, with the reason on hover and in a note. |

Sidebar: not in `config/navigation.js` yet (separate chore PR); open by typing the URL.

### 7. Seed (`backend/src/seed/modules/m09-schedules.js`)

Module 9's seed runs after Module 10 and **before** Module 7's slot-change seed, which skips students who already have a
schedule, so Module 9 only uses students Module 7 doesn't. All seats go through `services/seats.js`.

| Student | Advisor | Schedule (current term) | Workflow | Tests |
|---|---|---|---|---|
| Seif Abdelrahman | Dr. Mariam Khaled | **processed v1**: CSEN 501, MATH 501, all slots, valid; one `processed` activity entry by his advisor | Processed | 82 reopen → 80 → 81 again |
| Farida Mostafa | Dr. Mariam Khaled | **draft v1**: ELCT 301 (lecture, tutorial, lab), valid, 6 / 34 h | Draft / Advisor must mark the schedule ready | 80 → 81 → 82 |
| Mostafa Gamal | none (Coordinator only) | **draft v1** with issues: DMET 703 (prerequisite DMET 603), CSEN 503 (unpublished, no groups), a MATH 501 tutorial that clashes, 33 / 30 h | Draft / Coordinator must assign an advisor | 79 |
| Jana Tamer | – | (her schedule comes from Module 7) + **ExtraHoursRequest EH-0013**: approved, not paid | – | 81 blocked by extra hours |

From **Module 7's seed** (not changed by Module 9): **Hamza, Rana** – drafts with missing slots · **Youssef** – ready, 1
pending slot-change request · **Ali** – ready, 2 pending slot-change requests and a prerequisite issue (CSEN 301 needs
CSEN 202) · **Malak** – ready, valid, nothing pending · **Jana** – ready, valid, blocked by EH-0013.

**Self-check** (stops the seed with `Module 9 seed (schedules): …`, using `validateSchedule`): Seif processed v1 with
workflow Processed, one activity entry and no issues; Farida's draft has no issues; Mostafa's draft has `missing_slot`,
`unpublished`, `clash`, `prerequisite` and `credit_hours`; exactly one approved EH-0013 for Jana.

**No seed case** (implemented, not demoable with seeded data): **missing mandatory course** (no failed course has a
published offering this term) and **group over capacity** (`services/seats.js` never lets a group go over).

### 8. Testing

**API** (`cd backend; npm run token -- coordinator@guc.edu.eg`, Postman → Bearer token)

```
GET  /api/schedules/advising-schedules                      -> 9 schedules (Coordinator)
GET  /api/schedules/advising-schedules?status=draft         -> Farida, Mostafa, Hamza, Rana
GET  /api/schedules/advising-schedules?advisor=none         -> Mostafa
GET  /api/schedules/advising-schedules/<Mostafa's id>       -> 5 issue types, canMarkReady false
POST /api/schedules/advising-schedules/<Mostafa's id>/ready -> 409 with details.issues
POST /api/schedules/advising-schedules/<Jana's id>/process  -> 409 with details.blockers (EH-0013)
POST /api/schedules/advising-schedules/<Seif's id>/reopen   -> 400 without { reason }
```

**Evaluation checklist** (freshly seeded database)

- [ ] **79** Coordinator: `/advising-schedules` lists 9; Dr. Mariam Khaled sees only Seif and Farida; Dr. Ahmed Mansour opening Farida's schedule → 403.
- [ ] **79** Mostafa: issues grouped as Missing slots, Unpublished offerings, Timetable clashes, Prerequisites not passed, Credit hours over the allowance; the weekly view outlines the clash in red; "33 of 30 credit hours".
- [ ] **79** Farida and Seif: "No validation issues"; Hamza and Rana: missing slots; Ali: prerequisite issue + 2 pending slot changes; the extra-hours note is always shown.
- [ ] **80** Farida: Mark ready → Ready for Student Review, workflow "Ready for Student Review / Student is reviewing the schedule"; as Farida, My Schedule now shows ELCT 301; Module 7 can no longer change her groups (409).
- [ ] **80** Mostafa / Hamza: the button is disabled with "Not ready for student review yet: …".
- [ ] **81** Malak (or Farida after 80): Process → Processed, processedAt shown, workflow "Processed"; a `processed` row on `/activity-history` with your name; the student can download the schedule.
- [ ] **81** Youssef / Ali: blocked by pending slot-change requests; Jana: blocked by EH-0013 (approved, not paid).
- [ ] **82** Seif: Reopen without a reason → inline error; with a reason → Draft, version 2, workflow "Reopened / Advisor must update the schedule and mark it ready", a `reopened` v2 row with the reason on `/activity-history`.
- [ ] **82** As Seif: My Schedule and Registered Courses say "Your advisor is updating your schedule" (no course list); as Farida before 80 (version 1): "Schedule not uploaded yet" + her in-progress courses.
- [ ] **82** Seif: Mark ready → Ready (he sees it again) → Process → `processed` v2 in the history.

### 9. Commits (branch `feature/m09-schedule-lifecycle-2`)

| Commit | Message |
|---|---|
| `76c4b42` | feat(m09): seed advising schedules and extra hours for the schedule lifecycle (reqs 79-82) |
| `65fa889` | feat(m09): advising schedules list and validation issues before processing (req 79) |
| `c504f06` | feat(m09): mark a valid draft ready for student review (req 80) – backend |
| `83e919c` | feat(m09): ready button and weekly view of the draft on the schedule details page (reqs 79, 80) – the req 80 button and the req 79 weekly view, committed together |
| `c248d4b` | feat(m09): process a valid schedule, blocked by pending requests (req 81) |
| `761934c` | feat(m09): reopen a processed schedule with a reason, hidden from the student while updated (req 82) |
| `a5393aa` | feat(m09): approve or reject a mandatory-course removal request with a note (req 69) – includes the Module 10 change (E6) |

### 10. Dependencies & coordination

- **Module 1** (Youssef Ayman): we call `logActivity()` for process and reopen. His standalone activity seed
  (`m01-activity.js`) skips when history already exists; after `npm run seed`, Seif's entry exists.
- **Module 7**: we read drafts its controller builds (it only edits `draft` schedules), use `services/seats.js` and
  `sessionsOverlap`, and rely on its seeded drafts, ready schedules and slot-change requests.
- **Module 8**: we reuse `WeekGrid` as is.
- **Module 10** (Hana Sakr agreed): the E6 change in `getMandatoryCandidates`; Module 9 keeps a copy of the candidate rule in `services/m09-schedule-rules.js` (keep in sync).
- **Extra hours** (Habiba, Dana): EH-0013 is seeded for Jana; `ExtraHoursRequest` has no hours / term, so approved hours aren't counted (L4).
- **Sidebar**: "Advising schedules" for advisor and coordinator in `config/navigation.js` (chore PR).
