# Sprint 2 Evaluation Seed: Plan (Phase 1, for approval)

Status: **PLAN ONLY. No seed code has been written or run.** Nothing here touches the database. Implementation (Phase 2) starts
only after this plan is approved. The seed will never be run by Claude (`npm run seed` wipes the shared database): you run it
after telling the team.

Source of truth read for this plan: `docs/University Scheduling System Requirements.xlsx` (Functional Requirements 1-128,
MET and DMET Curriculum, Evaluation DB), `CLAUDE.md`, and the whole backend (`models/`, `constants/enums.js`, `services/`,
`controllers/`, `seed/`, `scripts/`). The requirements file is not at `docs/requirements.xlsx`; the official file above is used.

---

## 1. Phase 0 audit: what exists today

### 1.1 Data model (Mongoose, `backend/src/models/`)
User (student / advisor / staff blocks, `student.workflow`, `student.walletBalance`, `advisor.inAdvisingSystem/addedAt/removedAt`),
Term, Course, CourseOffering (groups with `maxCapacity`, `assignedCount`, virtual `remainingCapacity`), ScheduleTemplate, StudentSchedule
(`kind` standard|advising, `status` draft|ready_for_review|processed, `version`, `entries`, `bachelorProject`), SwapRequest,
SlotChangeRequest, MandatoryRemovalRequest, ExtraHoursRequest, FinancialRecord (payments and deferred charges, with `reversal`),
WalletTransaction, AcademicRecord, GraduationPlan, ExitExamRequest, SchedulingPreference, ScheduleActivity, AdvisorAssignment,
AdvisorMembershipLog, Notification, ProbationWarning, DeadlineReminder, CalendarConnection.

### 1.2 Enums used (exact values, never invented)
- Roles `student|advisor|coordinator|admin`; student type `normal|advising`; majors `CS|DMET|UNDECLARED`; standing `good|probation`.
- Advising reasons `probation|more_than_two_failed|unattended_courses|undeclared_major|transfer`.
- Workflow statuses: the 5 normal + 10 advising labels of reqs 6 / 122 (all exist in `enums.js`; no gaps).
- Schedule status `draft|ready_for_review|processed`; swap `Open|Completed|Withdrawn|Expired`; slot change `pending|approved|rejected|withdrawn`;
  removal / exit exam / plan statuses `Pending|Approved|Rejected` / `Draft|Submitted|Accepted|Rejected`.
- Extra hours: request `status` `pending|approved|rejected|paid|withdrawn`; `settlementStatus` (Awaiting Payment Choice, Paid, Deferred to
  Next Installment, Failed, Cancelled, Refunded); `settlementOption` `pay_now|next_installment`. Payment records: FinancialRecord
  `status` (pending, paid, failed, cancelled, outstanding, refunded).
- Activity actions `processed|reopened|back_to_draft`. Slots: 5 GUC slots, Saturday-Thursday, Friday off.

### 1.3 How the derived values are computed in the code (the seed must use the same functions)
| Value | Where it comes from |
|---|---|
| Credit-hour allowance | `utils/advising.js getCreditAllowance(semester, standing)`: 34 / 30 / 28 / 24, probation `ceil(x * 0.75)` = **26 / 23 / 21 / 18** (matches your table) |
| Workflow status + blocking step | **stored** in `User.student.workflow`, written by each action: Module 9 `services/m09-schedule-rules.js WORKFLOW`, the draft builder's "steps left", `services/slotChangeWorkflow.js`, Module 8/9 actions. The coordinator dashboard reads it. |
| Remaining capacity | virtual `max - assignedCount`; seats are taken only through `services/seats.js assignSlot` (atomic `$inc` with a condition) |
| Bachelor eligibility | Module 10 (`m10-academic.controller.js`) from AcademicRecord; limits in `utils/bachelorProject.js` (project + max 2 core + 2 huma) |
| Mandatory candidates | `mandatoryCandidates()` in `m09-schedule-rules.js` (same rule as Module 10) |
| Extra-hours checks and prices | `seed/extraHoursChecks.js` + `limitsFor` in `m08-extra-hours.controller.js`; prices `EXTRA_HOUR_PRICES` (new 800, repeated 1000) |
| Wallet balance | `User.student.walletBalance` plus `WalletTransaction.balanceAfter`; payment code in `m03-payments.controller.js` |
| Activity history | `utils/activity.js` (writes `ScheduleActivity`, snapshots staff name/email/role) |
| Notifications | `services/notificationEvents.js` (one function per event) writing through `utils/notify.js createNotification` |
| Current term | `Term.isCurrent === true` (exactly one); deadlines via `services/termDeadlines.js` (a deadline stays open for its whole day) |

### 1.4 Existing seed
`npm run seed` = `seed/index.js` (WIPES the DB, asks the DB name): users, courses, 2 terms (fixed dates), then module seeds
(M3, M5, M7, M8, M10, M9, M2, M7 requests, M6 draft builder, testData). `npm run seed:demo` (`scripts/seedDemo.js`) adds more on top.
Each module seed file belongs to a different team member. Problems found:
1. **Fixed dates**: `seed/data/terms.js` has the advising deadline on `2026-12-15`. After that day every deadline-gated demo is blocked. Not relative to the run date.
2. **Only 2 terms** (Spring 2025/2026, Winter 2026/2027): no Summer, no multi-year history, no term with an expired deadline, no empty future term for duplication (req 24).
3. `seed/index.js` has a dead function `runSeeds()` (never called); `m10-requests.seed.js` is therefore never executed and would fail anyway (hard-coded student IDs `55-31940`/`64-10045`, codes without the space `CSEN701`).
4. `m10-academic.js` is imported twice under two names in `index.js` (harmless, confusing).
5. Seed data lives in 10 files by 10 authors; no single place states "who to log in as for requirement N".
6. No verify script. No idempotence/determinism guarantee (`seed` wipes, `seed:demo` is "find by natural key").
7. Passwords: `SEED_PASSWORD` env, default `Password123!`.

### 1.5 Integrations (config in `config/env.js`)
- **Email**: `utils/email.js`, SMTP via `SMTP_*`; with no SMTP it prints to the terminal. `EMAIL_REDIRECT_TO` already exists: every email goes to one real inbox with the real recipient in the subject. This is the demo mechanism your prompt asks for (no new code needed).
- **Payments**: `services/paypal.js`, sandbox (`PAYPAL_CLIENT_ID/SECRET`, `PAYPAL_API_BASE` default sandbox, `EGP_PER_USD`). Empty = card payments off. No card numbers stored.
- **Calendar**: `services/googleCalendar.js`, Google only (`GOOGLE_CLIENT_ID/SECRET/REDIRECT_URI`), tokens encrypted, test mode.
- **Timed jobs** (start with the server): probation warning check (req 118) every `PROBATION_CHECK_HOURS` (6), deadline reminders (req 121) at 30/14/7/3/1 days before the advising deadline every 6 h. The seed must not trigger them; the demo can (see section 6).

### 1.6 Spec vs code mismatches (reported, not "fixed")
1. Req 13 "Depends on" shows `46338` in the sheet: a spreadsheet date glitch (should read 11, 12). Ignored.
2. Spec lists "Cancelled" and "Refunded" as request states; in code they are **settlementStatus** values and FinancialRecord statuses, not `ExtraHoursRequest.status`.
3. The workflow status is **stored**, not computed on read (req 6 says "calculated from completed actions"). The seed will write it with the same constants the actions use and `seed:verify` recomputes it from the underlying records.
4. Spec's `XX-XXXX` student ID vs example `64-12345`: code accepts 4 or 5 digits. Seed uses 5 digits.
5. Calendar: spec says "at least one provider": Google only exists. Fine.
6. Curriculum typos (listed in section 8) are already cleaned in `seed/data/courses.js` (the `CHEMp/CHEMt`, `PHYSp/PHYSt` split, `DMET 603` spacing, DMET 502 in 5 (DMET) and 7 (CS)); elective and Seminar codes are placeholders (`CSEN 1076` ... `SEMR 1001`).

---

## 2. Ground rules for the implementation

- **One command**: `npm run seed:reset` (new) resets and reseeds everything; `npm run seed:verify` checks it. `npm run seed` stays as it is for the team's daily use.
- **Where the code goes**: a new self-contained folder `backend/src/seed/evaluation/` (modules: `users, terms, catalogue, offerings, templates, normalStudents, academicHistory, advisingSchedules, requests, payments, graduationPlans, notifications, activityHistory`) plus `backend/scripts/seedReset.js` and `seedVerify.js`. It does **not** edit other members' module seeds, `seed/index.js` or any controller (CLAUDE.md forbids it). Two `package.json` script lines are the only shared edit.
- **Safety**: refuses `NODE_ENV=production`; refuses any database name that is not on an allow-list (`acl_eval`, or a local `127.0.0.1` URI) unless `--i-am-sure`; prints the DB name and requires typing it (as `npm run seed` does). Claude never runs it; you do, after telling the team.
- **Idempotent and deterministic**: it drops and rebuilds; fixed names, emails, IDs, references (`EH-0001`...), no `Math.random`. Dates are **relative to the moment it runs** (`now + 14 days`, history spread over the previous 6-12 months); the term labels (Winter/Spring/Summer, academic years) are computed from the run date so deadlines are still in the future on evaluation day.
- **Derived values come from the app's own functions**: seats via `assignSlot`, allowance via `getCreditAllowance`, activity via `utils/activity.js`, notifications via `notificationEvents.js`, extra-hours checks via `extraHoursChecks.js`, workflow via the Module 9 `WORKFLOW` constants. Direct inserts only where no service exists (history, wallet rows, financial records), computed with the same helpers.
- **No side effects**: emails are suppressed during seeding (`SMTP_HOST` unset for the seed process), no PayPal/Google calls, jobs not started.
- **Passwords**: hashed by the User model. One shared password from `SEED_PASSWORD` (default stays `Password123!`; see question Q3).

---

## 3. Personas (all emails `...@guc.edu.eg` staff, `...@student.guc.edu.eg` students)

### 3.1 Staff
| Code | Person | State | Demos |
|---|---|---|---|
| ADM | Nour El-Din Hassan `admin@guc.edu.eg` | administrator | reqs 10, 16-30, 59, 98-102, 123-128 |
| COO | Dr. Salma Farouk `coordinator@guc.edu.eg` | the coordinator | all coordinator reqs |
| A1 | Dr. Ahmed Mansour | active advisor, 5 students | main advisor demo |
| A2 | Dr. Mariam Khaled | active, 4 students | |
| A3 | Dr. Omar Sherif | active, 4 students | |
| A4 | Dr. Karim Adel | active, 3 students | |
| A5 | Dr. Heba Youssef | active, **0 students** | receives an assignment live (reqs 14, 119) |
| R1 | Dr. Laila Samir | **removed** advisor (`removedAt` set); her processed/reopened entries stay in the history | req 12 |
| P1 | Dr. Tarek Nabil | staff email that exists but is **not yet an advisor** | req 11 (type the email: full name shows), req 13 email |
| X1 | Dr. Sara Fouad | **deactivated** staff account | reqs 1, 10 |

### 3.2 Advising students (17)
GPA on the GUC scale; completed hours equal the seeded grades; every student has an AcademicRecord history, transcripts per year, an advisor (except AS17).
| Code | Student | Major / sem | State and what it demonstrates | Advisor | Workflow status |
|---|---|---|---|---|---|
| AS01 | Youssef Ibrahim | CS 7 | **Probation 2 consecutive semesters** (GPA 3.85, warning email record), allowance 21, preferences ranked, 1 pending + 1 approved + 1 rejected slot-change | A1 | Change Request Pending |
| AS02 | Malak Hany | DMET 7 | **>2 failed in one season**; incomplete draft with every validation issue (missing slot, clash, unpublished, capacity, credit overflow); pending removal (makeup case); **no preferences** | A1 | Draft |
| AS03 | Seif Abdelrahman | CS 5 | **Probation + unattended courses** (allowance 23), mandatory candidates; preferences ranked | A2 | Not Started |
| AS04 | Farida Mostafa | UNDECLARED 3 | **Undeclared major**; no preferences | A2 | Not Started |
| AS05 | Hamza Wael | CS 9 | **Probation 3 semesters** (GPA 3.95), allowance 18, 204 completed hours (**>157: deferral removal**), >2 failed; extra hours blocked | A3 | Reopened (v2, with reason) |
| AS06 | Jana Tamer | DMET 7 | **Transfer**; completed draft, read-only to the student; extra-hours rejected + withdrawn history | A3 | Ready for Student Review |
| AS07 | Ali Ashraf | CS 3 | **Probation** (allowance 26); **mandatory courses use all allowed hours** | A4 | Processed (v1) |
| AS08 | Rana Magdy | DMET 9 | **Graduating within one year** (Accepted plan); extra hours up to 34: paid (wallet), failed + paid (gateway) | A4 | Processed (v3) |
| AS09 | Mostafa Gamal | CS 5 | complete draft, not yet marked ready (hidden from student); **bachelor not eligible** (RPW missing) | A1 | Draft |
| AS10 | Layla Hossam | CS 8 | **Bachelor eligible**; bachelor project (Winter) + 2 core + 2 huma as extra hours **pending approval** | A1 | Pending Approval |
| AS11 | Karim Sameh | CS 6 | extra hours approved (3 h new = EGP 2,400), **wallet EGP 8,000 (sufficient)** | A2 | Awaiting Payment Choice |
| AS12 | Dina Fawzy | DMET 6 | extra hours approved, **wallet EGP 300 (insufficient)**, a failed and a cancelled gateway attempt (retry) | A2 | Awaiting Payment Choice |
| AS13 | Nour Saad | DMET 5 | **deferred charge outstanding**, hours active; a second deferred charge cancellable live | A3 | Deferred to Next Installment |
| AS14 | Tamer Adel | CS 4 | complete valid schedule, no pending item, choices resolved | A4 | Ready to Process (demo: process live) |
| AS15 | Salma Hesham | CS 10 | **exactly one failed course that cannot be repeated** (exit exam); plan Submitted; **1-2 failed sem 1-6 but eligible** for bachelor | A1 | Processed |
| AS16 | Hana Mounir | DMET 8 | bachelor eligible with 1 failed sem 1-6 course; **graduation plan Draft** (private to the creating advisor) | A2 | Draft |
| AS17 | Nada Essam | CS 2 | **no advisor**, enrollment **inactive** (assign live, req 14); no AcademicRecord rows for the current term | none | Not Started (blocking: assign an advisor) |

Also: one **deactivated** advising student (AS18 Mazen Khaled, login blocked, history kept: req 1/10).
Standard allowances are covered by AS14 (sem 4: 34), AS11/12/13 (sem 5-6: 30), AS02/06 (sem 7: 28), AS10 (sem 8+: 24); probation ones by AS07/03/01/05 (26/23/21/18).

### 3.3 Normal students (12) and their schedule state
The CS semester-5 pool has 4 study groups (G1-G4) with the **identical course set**; DMET semester 5 has groups with a **different** set.
| Code | Student (existing names reused) | State |
|---|---|---|
| NS01 | Omar Khalil | **Requester**: CS5 G1, **Open** swap request desiring G2 and G3 |
| NS02 | Salma Adel | **Matcher A**: CS5 G2, sees and can complete the request |
| NS03 | Ziad Hisham | **Matcher B**: CS5 G3, also eligible ("only the first valid completion succeeds") |
| NS04 | Habiba Walid | **Non-desired**: CS5 G4, same subjects, not a desired group: cannot see it |
| NS05 | Lina Sameh | **Non-matching**: DMET5, different course set: cannot see it |
| NS06 / NS07 | Adham Reda / Mai Osama | past **Completed** swap (groups and every slot actually exchanged) |
| NS08 | Yassin Emad | **Withdrawn** request |
| NS09 | Hana Sherif | **Expired** request (from the expired-deadline term) |
| NS10 | Mazen Tarek (new) | **Fresh**: processed schedule, no request: submits a new one live |
| NS11 | Reem Ashraf (new) | **No schedule**: no group (coordinator assigns live, req 30) |
| NS12 | Karim Fathy | **deactivated** normal student |
Workflow statuses covered: Schedule Assigned, Swap Request Open, Swap Completed, Swap Withdrawn, Swap Expired.

---

## 4. Terms, catalogue, offerings (volumes and shape)

- **Terms** (labels computed from the run date; dates relative): 9 past terms (Winter/Spring/Summer of the previous 3 academic years, so transcripts cover 2-4 years incl. first and second makeups); the **previous Spring with its deadlines already passed** (blocked-action and Expired-swap demo; also the **duplication source**); the **current term** in teaching now, advising deadline `now + 14 d`, swap deadline `now + 10 d`; one **empty future Spring** as the duplication target with **one offering already in it** (skip, not overwrite) and a source built so at least one room/instructor conflict is flagged.
- **Catalogue**: all CS and DMET courses from the curriculum sheet (semesters 1-10), English (AS 102, SM 101, CPS 402, RPW 401), German (DE 101-404), HUMA 1001, Seminar, Management 601, the bachelor project, **10 electives** with realistic codes, one course offered only in the other season, one course with no offerings (deletable). `docs/sample_import.csv` (new rows + an update) and `docs/sample_import_invalid.csv` (row-level errors).
- **Offerings**: every needed course published for the past terms and the current term, multiple lecture/tutorial/lab groups (2 hours = 1 session), instructors, eligible major/semester, rooms. Special cases: **full** groups (remaining 0), **almost full** (remaining 1: same-last-seat race), **conflicting** groups, **one unpublished** offering, **one whose unpublishing is blocked** (processed schedules use it), one **slot with assigned students** (delete blocked) and one with none, one **slot whose capacity cannot go below assigned**. `assignedCount` is never hard-coded: it is recounted from the real schedules at the end.
- **Templates**: published, clash-free, for CS5 (groups 1-4, same set) and DMET5 (different set) and a few other major/semester pairs.

---

## 5. Requests and payments (enough pending to approve, reject, withdraw live)
- **Slot change**: Pending x5 (different advisors/courses/dates; one with a full preferred replacement, one that clashes), Approved (replacement shown), Rejected (note), Withdrawn.
- **Mandatory removal**: Pending x3 (makeup / over-157 / restricted pair), Approved, Rejected.
- **Extra hours**: Pending x3 (one probation-ineligible, one over 34), Rejected, Withdrawn, Approved awaiting choice, Paid (wallet), Paid (gateway), Failed gateway, Cancelled gateway, Deferred, Refunded, Cancelled deferred charge. Itemized cost: new EGP 800/h, repeated EGP 1,000/h.
- **Exit exam**: Pending, Approved, Rejected. **Graduation plans**: Draft (visible only to its creator; another advisor cannot see it), Submitted, Accepted (student sees it), Rejected (returned as private draft), one that relies on an approved exit exam.
- **Wallet**: sufficient and insufficient cases; transactions where `balanceAfter` follows the running sum; >= 20 financial records (all statuses, students, options, dates); one refundable paid charge, one cancellable deferred charge, one already refunded. No card data stored.
- **History**: >= 30 `ScheduleActivity` entries (processed, reopened with reasons, several versions) over the last 6-12 months, all advisors incl. R1, the coordinator.
- **Notifications**: read and unread for every account and every event type, each only to the right user, each linking to a real record.

---

## 6. Integrations for the live demo (what you set, nothing to code)
- **Email** (reqs 2, 13, 118): set `SMTP_*` and `EMAIL_REDIRECT_TO=<a Gmail you control>` in `backend/.env`; every email then lands in that inbox with the real recipient in the subject.
- **Probation warning (118)** and **deadline reminders (121)**: the jobs run on server start; the coordinator can also send the probation warning from the Probation warnings page. AS01 / AS05 are due (2+ consecutive semesters). The reminder job sends the stage that applies (the smallest of 30/14/7/3/1 that is >= the days left): with the seed's `now + 14 d` deadline the first check after the server starts sends the **30-day stage** (the 14-day stage follows once 14 days are left). The coordinator can also see the open schedules on the home page.
- **Payments (91, 93)**: PayPal **sandbox**: `PAYPAL_CLIENT_ID/SECRET`; a sandbox buyer account (not a card) approves; to fail a payment cancel on PayPal's page. Documented in `DEMO_GUIDE.md`.
- **Calendar (116)**: Google OAuth in testing mode: you must add the demo Google account as a **test user** in Google Cloud and put the same account in the demo; demo with NS10 (processed schedule) or AS08.

---

## 7. Coverage matrix (every requirement 1-128 + the instructor's bullets)
Accounts use the shared password. "Seed" = what the seed creates so it is demoable.

| Req | Log in as | Seed makes it demoable | Expected result |
|---|---|---|---|
| 1 | any; X1, AS18, NS12 | active + deactivated accounts of every role | active logs in; deactivated refused |
| 2 | any (e.g. NS10) | real-looking emails + `EMAIL_REDIRECT_TO` | OTP mail arrives in the demo inbox |
| 3 | any | n/a | logs out |
| 4 | each role | profile fields filled (student ID, type, major, sem, standing, advisor, schedule status) | own profile only |
| 5 | any | read + unread notifications for everyone | list, mark read |
| 6 | COO / ADM | 17 advising + 12 normal students, every workflow status | list with status, blocking step, last update |
| 7 | COO | unique IDs/names/emails | search finds one student |
| 8 | COO | variety of type/advisor/major/sem/standing/status/step/account | filters work and combine |
| 9 | COO | any row | opens details |
| 10 | ADM | X1, AS18, NS12 inactive; AS-active toggle | login blocked, history kept |
| 11 | COO | P1 (staff email, not advisor) | full name shown, added |
| 12 | COO | R1 removed earlier with history; remove A-live | history kept |
| 13 | P1 / A5 | `EMAIL_REDIRECT_TO` | email on add/remove |
| 14 | COO | AS17 (no advisor), A5 (0 students) | assign/reassign keeps schedule, requests, plans, history |
| 15 | AS01 | advisor set | name + email shown |
| 16 | ADM | terms incl. expired + future | create with all dates; blocked after deadline |
| 17 | ADM | same | update dates |
| 18 | ADM | catalogue | create course |
| 19 | ADM | full catalogue | list + details |
| 20 | ADM | | update |
| 21 | ADM | course with no offerings (deletable) + one used (blocked) | delete rule |
| 22 | ADM | offerings with groups | create offering + slots |
| 23 | ADM | per term | view + details |
| 24 | ADM | previous Spring (source), future Spring (target, 1 existing offering, conflict) | copies as drafts, skips existing, flags conflict |
| 25 | ADM | slot with assigned students | capacity cannot drop below assigned |
| 26 | ADM | slot with students / none | delete blocked / allowed |
| 27 | ADM | one unpublished; one unpublish-blocked | publish/unpublish rule |
| 28 | COO | CS5, DMET5 templates; free pair for a new one | create template |
| 29 | COO | | update template |
| 30 | COO | NS11 (no group) | assign; processed schedule from template |
| 31 | NS10 / AS14 / AS06; A1/COO; ADM | processed, review-ready and incomplete drafts | student sees only allowed; staff see all; ADM read-only |
| 32 | NS10 / AS08 | | registered courses + total hours |
| 33 | NS10 | | course details |
| 34 | NS01 | CS5 pool exact same set; DMET group excluded | only exact-match groups |
| 35 | NS10 | | submit with desired groups; one active only |
| 36 | NS02, NS03 | NS01's open request | visible, requester hidden |
| 37 | NS02 | | atomic swap; NS03 then refused |
| 38 | NS01, NS06, NS08, NS09 | Open/Completed/Withdrawn/Expired | statuses |
| 39 | NS01 | Open + completed/expired ones | withdraw only the open |
| 40 | AS06 / AS01 | review-ready, before deadline | request change + note |
| 41 | AS01 | pending/approved/rejected/withdrawn | statuses + replacement |
| 42 | AS01 | pending; approved one cannot | withdraw pending only |
| 43 | A1 / COO | requests of all advisors | own vs all |
| 44 | A1 / COO | | search by ID/name/course |
| 45 | A1 / COO | | filter by status/advisor/course/date |
| 46 | A1 / COO | | open details |
| 47 | A1 | one request with full and clashing alternatives | compare seats + clashes |
| 48 | A1 | | approve (revalidates, atomic) / reject |
| 49 | NS10 / AS07 | processed schedule | download / print |
| 50 | any advisor | 17 advising students, other advisors' too | full list |
| 51 | any advisor | | search |
| 52 | any advisor | reasons / status / pending types | filters, "my students" |
| 53 | any advisor | | opens other advisors' students |
| 54 | AS08 / A1 | completed + current + remaining courses | history, GPA, hours, semester |
| 55 | AS08 | years incl. makeups | transcript by year |
| 56 | AS08 | | PDF download |
| 57 | AS03 | before deadline | submit/update ranked preferences |
| 58 | A1 | AS01/AS03 with, AS02/AS04 without | preferences shown; none still allowed |
| 59 | COO / ADM / A1 | all reasons, all allowances, bachelor flags | allowance, reason, status, eligibility |
| 60 | A1 | AS10 | bachelor Winter/Spring + 2 core + 2 huma as extra |
| 61 | A1 | AS03, AS05 | failed/unattended as mandatory |
| 62 | A2 | AS04 / AS03 (Not Started) | open draft; preferences shown/absent |
| 63 | A4 | AS07 (mandatory fill all hours) | mandatory first, blocks others |
| 64 | A1 | AS02, AS05, AS15 | request removal with valid reasons |
| 65 | COO | removals Pending/Approved/Rejected | list |
| 66 | COO | | search ID/course/advisor |
| 67 | COO | | filter |
| 68 | COO | | details |
| 69 | COO | pending removals | approve/reject; draft updated |
| 70 | A2 | AS16 | eligible other courses (excludes done / unmet / off-season) |
| 71 | A2 | | add eligible course |
| 72 | A2 | | remove non-mandatory |
| 73 | A2 | | selected / allowed / extra / remaining hours |
| 74 | A1 | AS02 incomplete draft | save and continue |
| 75 | A1 | full/almost-full/free groups | slots with remaining |
| 76 | A1 | almost-full group (remaining 1) | no overlap; atomic seat |
| 77 | A1 | | change slot |
| 78 | A1 | | remove slot |
| 79 | A1 | AS02 | every issue type listed |
| 80 | A1 / A4 | AS09 (valid) / AS02 (blocked) | mark ready only when valid |
| 81 | A4 | AS14 ready; AS01 has pending slot change | process / blocked while pending |
| 82 | A4 | AS07 processed | reopen with reason, hidden, version up |
| 83 | A3 | AS06 +3, AS08 up to 34; AS05 refused; over-34 refused | rules + costs |
| 84 | COO | all EH states | list with checks, cost, decision, settlement, date |
| 85 | COO | | search by student ID |
| 86 | COO | | filters |
| 87 | COO | pending EH x3 | approve/reject; not active until settled |
| 88 | AS11 | approved EH | courses, hours, price, subtotals, total |
| 89 | AS11 / AS12 | wallet rows, balance = sum | balance + history |
| 90 | AS11 | awaiting choice | choose now vs installment |
| 91 | AS11 / AS12 | sufficient / insufficient wallet; PayPal sandbox | wallet or gateway; hours applied after payment |
| 92 | AS11 / AS13 | | deferred charge, hours active, not charged elsewhere |
| 93 | AS12 | failed + cancelled attempts | retry |
| 94 | AS08 / AS13 | paid + deferred | receipt vs deferred confirmation |
| 95 | AS08 / A3 / COO | histories | status + decision history |
| 96 | A3 | pending EH; approved/paid ones refused | withdraw only pending |
| 97 | AS08 / AS13 | payments + deferred | history with option + status |
| 98 | COO / ADM | >= 20 records | list |
| 99 | COO | | search ID/request/references |
| 100 | COO | | filter date/option/status |
| 101 | COO | | open details |
| 102 | COO | refundable paid, cancellable deferred, already refunded | refund once; cancel; revoke hours; history |
| 103 | A4 | AS08, AS15 | create plan, seasons/prereqs respected |
| 104 | A4 | AS16 Draft | update draft; submitted refused |
| 105 | A4 | | delete draft; submitted refused |
| 106 | A2 | AS16 | private draft (other advisor cannot see) |
| 107 | A1 | AS15 | submit complete; blocked with unassigned |
| 108 | A1 | AS15 (one failed); AS05 (>1 failed refused) | exit-exam request with reason |
| 109 | COO | exit exams Pending/Approved/Rejected | decide with note |
| 110 | A1 / COO | submitted plans | advisor own / coordinator all; no drafts |
| 111 | COO | | filter |
| 112 | COO | | search ID/advisor |
| 113 | COO | Submitted plan | accept / reject (returns as private draft) |
| 114 | AS08 | Accepted plan | student sees it |
| 115 | AS15 | exit-exam statuses | status + response |
| 116 | NS10 / AS08 | processed schedule | connect Google, sync |
| 117 | students | events relevant to their type only | right notifications |
| 118 | AS01 / AS05 | consecutive probation semesters, one warning record | warning email |
| 119 | A5 / A1 | assignment, slot-change submitted/withdrawn | notifications |
| 120 | COO | plan submitted, exit-exam, removal, EH, reversal events | notifications |
| 121 | A1 / COO | open schedules (not processed) before the `now + 14 d` deadline | reminder notification at the next server check |
| 122 | COO | every workflow status incl. swaps | pending-work dashboard grouped |
| 123 | COO / ADM | >= 30 entries | history incl. student view |
| 124 | COO / ADM | | filter action + date |
| 125 | COO / ADM | | search ID/staff |
| 126 | COO / ADM | | export |
| 127 | COO / ADM | | export filtered records |
| 128 | ADM | `sample_import.csv`, `sample_import_invalid.csv` | all-or-nothing import, row errors |

**Instructor's checklist rows** (all mapped to the personas above): accounts (all stakeholders, 5 advisors, many students) = section 3;
offerings (previous and current, prerequisites, multi-slot, full, conflicting) = section 4; normal-student swaps (matching, non-matching, existing) = NS01-NS12;
advising situations (probation, mandatory, bachelor, extra hours, exit exam) = AS01-AS17; schedules (none, incomplete, complete, review, processed) = AS03/AS02/AS09/AS06/AS07;
requests (pending and resolved of each type) = section 5; payments (awaiting, sufficient/insufficient wallet, failed gateway, paid, deferred) = AS11/AS12/AS08/AS13;
graduation plans (draft, submitted, accepted) = AS16/AS15/AS08; history/reports = section 5 (>= 30 entries, >= 20 records);
email, payment, calendar configured = section 6; Sprint 1 still working = Phase 3 runs the existing tests.

---

## 8. `seed:verify` invariants (each PASS/FAIL)
Every requirement 1-128 has its seeded records; unique emails and student IDs, correct domains and ID format; `assignedCount` equals real assignments and `remaining = max - assigned >= 0`;
no clash and every required lecture/tutorial/lab slot assigned in every processed or review-ready schedule; every scheduled course has a published offering in that term and prerequisites passed;
hours <= allowance (+ activated extra hours only), no extra hours for probation; allowance matches the 34/30/28/24 and 26/23/21/18 table; stored workflow status equals the rule recomputed from the records;
swap pool: identical course-code sets, <= 1 active request per student; wallet balance = sum of transactions, no request both paid and deferred, refunded records not refundable again;
plan drafts only linked to their creator, only Accepted plans visible to students; GPA / completed hours match the grades; bachelor eligibility matches the rule;
every notification links to a real record of that user; every history entry references a real student, staff member and version.

Curriculum clean-up (already in `seed/data/courses.js`, to be kept): `"CSEN "` trailing space trimmed; `DMET603` becomes `DMET 603`; Chemistry and Physics practical/theory kept as the sheet's separate `CHEMp/CHEMt`, `PHYSp/PHYSt` codes; Advanced Computer Lab kept under its distinct codes `CSEN 704, 903, 1002, DMET 706, 904, 1002`;
DMET 502 is semester 5 for DMET and semester 7 for CS (one course, two placements); elective/Seminar codes are placeholders.

---

## 9. Decisions (answered by Habiba)

- **Q1 Code location**: NO new folder. The work goes into the existing seed code in `backend/src/seed/` (`index.js`, `data/`, `modules/`) and the existing `backend/scripts/` folder (the verify script). `npm run seed` stays THE command (`seed:reset` is only an alias if added).
- **Q2 Database**: NO separate database. The seed uses the team's existing database from `MONGO_URI` (`acl_team`), exactly like `npm run seed` does today. The wipe safeguards of `npm run seed` stay (prompt for the DB name, refuse production). Claude never runs it.
- **Q3 Password**: keep `SEED_PASSWORD` (default `Password123!`).
- **Q4 Names**: keep every existing name and ID; adding accounts is fine.
- **Q5 Existing extras** (`seed:demo`, `testData.js`, the module seeds): keep them **only if correct and consistent**; remove or fix anything invalid or odd. Each one is audited before it is kept.
- **Q6 Credentials**: Habiba provides SMTP inbox / PayPal sandbox / Google test user. Claude never reads or prints `backend/.env`.
- **Q7 Advisor with no students**: Dr. Heba Youssef, OK.

Phase 2 (implementation) is in progress from this point.

---

## 10. Progress (Phase 2/3, first increment)

Checked on a PRIVATE in-memory database (never the shared one): `node scripts/seedVerify.js` = **63 of 66 checks pass** after `npm run seed`
(was 52 of 66 before the fixes).

Done, inside the existing seed code (no new folder, no new database):
- `backend/scripts/seedVerify.js` + `npm run seed:verify`: 66 read-only checks (PASS/FAIL, first offenders listed).
- `seed/data/terms.js`: the current term's dates are relative to the run (advising deadline in 14 days, swap in 10 days). `scripts/seedDemo.js` uses the same relative dates.
- `seed/modules/evaluation-finalize.js` (hooked last in `seed/index.js`): a real COMPLETED swap (schedules exchanged like the API does), a Swap Withdrawn
  student, seat counts recounted from the real schedules (full / one-seat-left groups kept), 59 schedule-activity entries over 8 months (incl. the removed advisor and
  reopen reasons), read + unread notifications for every account.
- `m03-profile.js`: 10 more settled / pending extra-hours rows (financial records 11 -> 21, a wallet history for Mostafa Gamal, 2 pending requests).
- Fixed inconsistent data: plans now one academic year (Rana, Jomana), the real-email test account has no study group (it has no schedule), Nour Hassan's GPA/hours follow her
  grades, the plan demo students are "Not Started" (they have no schedule), one deactivated advising student added (Mazen Khaled).

Still open (the 3 failing checks and the rest of the plan):
1. **Advising statuses the app never writes**: "Pending Approval", "Awaiting Payment Choice", "Deferred to Next Installment", "Ready to Process" exist in `enums.js` but no
   controller sets them (see section 1.3). Decision needed: derive them in the app (Modules 3, 8, 9) or seed them as fixed values.
2. "Reopened" and "Swap Expired" need a previous-term timetable; the previous-term offerings (duplication source with a room/instructor conflict) and an empty future Spring.
3. Probation warning records (req 118), deadline-reminder demo data, `docs/sample_import*.csv`, `SEED_ACCOUNTS.md`, `DEMO_GUIDE.md`.
4. `npm run seed:demo` (extra script) adds 54 users but 16 of them have a stored GPA that does not match their grades and none of them has notifications: not consistent enough to run before the evaluation unless fixed.
