# Module 5: Advisor Management (owner: Mohamed)

Sprint 1 · 7 requirements · 14 marks · branch `feature/m05-advisor-management`

> **Reminder:** a requirement only scores if it works end to end: page + API + database. No partial marks.
> Evaluation is on a fresh clone of `main` with the seeded database, and nothing may be edited during it.

---

## 1. TL;DR

- The **Coordinator** manages who is an advisor (**add / remove** by GUC email) and **who advises which advising student** (assign / reassign).
- **Advisors** see **all** advising students in one list with **search**, **filters** (including "my students") and a **details page**.
- The database already has everything we need: no new models. Add/remove is a **flag**, assignment history is an **insert-only log**.
- Backend = 1 route file + 1 controller. Frontend = 3 pages built from the shared UI library. Seed = history rows.

---

## 2. Requirements (from the official xlsx)

| Req | Who | I should be able to… | Rule I MUST follow | Marks |
|---|---|---|---|---|
| **11** | Coordinator | add an advisor using the advisor's GUC email | When a valid email is entered, the advisor's **full name is displayed** | 2 |
| **12** | Coordinator | remove an advisor from the advising system using their GUC email | Removing an advisor **does not delete their previous actions** from the schedule activity history | 2 |
| **14** | Coordinator | assign or reassign an advisor to an advising student | Reassignment **preserves** the student's schedule, requests, plans **and advisor history** | 2 |
| **50** | Advisor | view a list of advising students | **All** advising students (also other advisors'). Show **assigned advisor, workflow status, blocking step, last update time**. IDs like `64-12345` | 2 |
| **51** | Advisor | search by student ID, full name or GUC email | Search covers **all** advising students | 2 |
| **52** | Advisor | filter by **Advisor, major, advising reason, schedule status, pending-request type** | Filters **combine** and can be **cleared**. The advisor can pick **themselves** = "My assigned students" | 2 |
| **53** | Advisor | select a student from the results to open their advising details | **Any** advisor may open **any** student | 2 |

Connected requirements owned by others (don't build them, but trigger/feed them):

| Req | Owner | Connection to Module 5 |
|---|---|---|
| 13 | Module 2 | Advisor receives an **email** when added/removed → **my add/remove code calls `sendEmail()`** |
| 15 | Module 3 | Advising student sees their advisor's name + email → reads the `assignedAdvisor` **I** set |
| 119 (Sprint 2) | - | Advisor notified when assigned a student → one `createNotification()` call in my assign action |
| 54, 58, 61 | Modules 10, 8 | Advisor views a student's history / preferences / mandatory courses → embedded in or linked from **my details page** |

**Sprint 1 plan note:** "Coordinate with Module 4 to share one table + search + filter component." Done: we both use the
shared UI library (`DataTable`, `SearchBar`, `FilterBar`, `useUrlFilters`).

---

## 3. Key concepts (read this before the code)

### 3.1 "In the advising system" is a flag, not an account
Advisors are ordinary `User` documents with `role: 'advisor'`. There is **no sign-up**: the account already exists.
"Adding" an advisor = switching `user.advisor.inAdvisingSystem` to `true`; "removing" = switching it to `false`.
We **never delete the user**, so every record that points to them (schedule activity history, assignment history) stays valid.
That is how req 12's rule is satisfied.

```
User (role: 'advisor')
└─ advisor: { inAdvisingSystem: true|false, addedAt, removedAt }
```

A removed advisor keeps their login but loses advisor features: the `requireActiveAdvisor` middleware blocks them (403).

### 3.2 Current advisor vs. advisor history
```
User (role: 'student', studentType: 'advising')
└─ student.assignedAdvisor  → the CURRENT advisor (one ObjectId, fast to filter)

AdvisorAssignment (insert-only, one row per change)
   { student, advisor, previousAdvisor, action: 'assigned'|'reassigned'|'unassigned', reason, performedBy, createdAt }
```
Req 14 "preserves advisor history" = we **add a row** every time and never edit/delete rows. Reassignment changes
**only** `assignedAdvisor` (+ workflow timestamps). Schedules, requests and plans live in other collections and are
never touched, which satisfies "preserves schedule, requests, plans".

### 3.3 Membership log
`AdvisorMembershipLog { advisor, action: 'added'|'removed', performedBy, createdAt }`: one row per add/remove.
Useful for auditing and as proof in the demo.

### 3.4 Workflow fields (read-only for us)
Each advising student has `student.workflow = { status, blockingStep, pendingRequestTypes[], updatedAt }`.
The status is **derived** by the system (Sprint 2 fills most of it). We **display and filter** it, we never let a user pick it.
We only update it in one place: when an advisor is assigned, the blocking step changes from
"Coordinator must assign an advisor" → "Advisor must create the draft schedule", and `updatedAt` = now.

### 3.5 Seeded data we rely on (`backend/src/seed/data/users.js`)
| Who | State | Used to demo |
|---|---|---|
| Dr. Ahmed Mansour, Dr. Mariam Khaled, Dr. Omar Sherif, Dr. Heba Youssef, Dr. Karim Adel | in the system | list, filters, remove |
| **Dr. Laila Samir, Dr. Tarek Nabil** | advisor accounts **not** in the system | **req 11 (add)** |
| 8 advising students | have an advisor | list/filters/reassign |
| **Mostafa Gamal, Nada Essam** | **no advisor** | **req 14 (assign)** |

All 10 advising students are "Not Started" now (their statuses change in Sprint 2).

---

## 4. Decisions (write them in the PR description and say them in the demo)

| # | Question | Decision (default) |
|---|---|---|
| D1 | What is a "valid email" for req 11? | Ends with `@guc.edu.eg`, a user with **role advisor** exists, the account is **active**, and they are **not already** in the system. |
| D2 | What happens to a removed advisor's students (req 12)? | **Decided (30 Sep): they become unassigned** (history row `unassigned` each, blocking step back to "Coordinator must assign an advisor"). The confirm dialog warns "This advisor has N assigned students". |
| D7 | How does the coordinator remove an advisor (req 12)? | **Decided (7 Oct): both ways.** "Remove advisor" button → type the GUC email → name shown → confirm; or the bin icon on an advisor's row → confirm dialog. |
| D9 | UI simplification (8 Oct) | Advisors page lists **only advisors in the system** (no "not in the system" list, no row delete buttons, no tabs); add/remove both by GUC email from the header buttons. Assign / Reassign (req 14) moved to a button on each row of **Advising Students**, shown **only to the coordinator** (the coordinator sidebar links to that page). No requirement-number chips on Module 5 pages or pop-ups. This replaces D5 and the row-remove part of D7. |
| D10 | One Students page for the coordinator (9 Oct) | Module 4's **Students** page and the coordinator's **Advising Students** page are merged into `/students` (Coordinator + Administrator, reqs 6-9): every student with a **Normal / Advising tag**, all req 8 filters plus advising reason and pending request, and Assign / Reassign (req 14) on advising rows for the coordinator only. `/advising-students` stays the **Advisor's** page (reqs 50-53); coordinators opening it are redirected to `/students?type=advising`. Both details pages use one component (`m04-students/components/StudentDetailsView.jsx`) with a **Weekly schedule** card (req 31): the schedule for normal students, and "Schedule not uploaded yet" for advising students until their advisor publishes one. Shared student shape: `backend/src/services/students.js`. This replaces D6 and the "coordinator sidebar links to that page" part of D9. |
| D11 | Slot-change request review, Sprint 2 (4 Nov) | Reqs 43-46 at `/slot-change-requests` (Advisor + Coordinator; API `/api/advisors/slot-change-requests`, controller `m05-slot-changes.controller.js`). **Scope (req 43):** an Advisor sees the requests of the students **currently** assigned to them, so a reassigned student's older requests move to the new advisor (req 14); the Coordinator sees all. Opening another advisor's request returns "not found". **Search (44):** student ID, student name or course code (spaces optional: "csen701"). **Filters (45):** status, course, submission date range (inclusive local days) and Advisor, which is shown **only to the Coordinator** (an Advisor only has their own students). **Details (46):** current slot (days, times, rooms, seats), student note, student and schedule status, and, once reviewed, the replacement slot, reviewer and response note; withdrawn requests show when. The requests are Module 7's model and seed; compare / approve / reject (reqs 47-48) come next. |
| D12 | Comparing and deciding slot-change requests, Sprint 2 (11 Nov) | Reqs 47-48 on the request details page (pending requests only), API `GET /api/advisors/slot-change-requests/:id/alternatives` and `POST .../:id/decision`, same scope as D11. **Compare (47):** every other group of the same course and type with days, times, rooms, remaining seats and clashes. Clashes are checked against the student's classes **except the one group being replaced**, so the course's other components stay in (a new tutorial can't clash with the same course's lecture). Full or clashing groups are listed with the reason but can't be chosen; a week preview shows the timetable with the chosen group. **Decide (48):** approve (pick the exact group) or reject, optional response note (max 500), with a confirmation. Approval runs in **one transaction**: the schedule must still be Ready for Student Review and still hold the requested group, the new group is re-checked (type, clashes), the seat moves with Module 7's `moveSlot` (atomic, 409 when full), the schedule entry is updated, and the request is claimed only if it is **still pending** (two reviewers can't both decide it). The schedule stays Ready for Student Review. Afterwards `syncSlotChangeWorkflow` clears "Change Request Pending" when nothing is pending, and the student gets a `SLOT_CHANGE_DECIDED` notification linking to `/schedule-changes`. |
| D8 | Demo data for the status / pending-request filters (req 52)? | **Decided (7 Oct): keep it honest.** All advising students stay "Not Started" with no pending requests until Sprint 2 creates real ones; the filters work, and other values correctly return "No advising students match". |
| D3 | Can you assign an advisor who is not in the system? | No → 400. |
| D4 | Can you assign to a normal student? | No → 400 (only advising students have advisors). |
| D5 | Where does the coordinator assign advisors (req 14)? | On **my** Advisors page, tab "Assignments", so it stays inside Module 5 (the coordinator sidebar has no "Advising Students" link). |
| D6 | Can the coordinator also open the advising-students list/details? | Yes (the routes allow `coordinator`), but the graded actor for 50-53 is the **Advisor**. |

---

## 5. Backend implementation

**Files (all mine):**
- `backend/src/routes/m05-advisors.routes.js`: routes (already mounted at `/api/advisors`)
- `backend/src/controllers/m05-advisors.controller.js`: **new**, the logic
- `backend/src/seed/modules/m05-advisors.js`: seed history rows

**Uses (don't edit):** `models/index.js`, `middleware/auth.js`, `utils/{ApiError, asyncHandler, query, email, notify}.js`, `constants/enums.js`.

### 5.1 Endpoints

| Req | Method & path | Who | Request | Response |
|---|---|---|---|---|
| 11, 52 | `GET /api/advisors` | coordinator, advisor | `?search=&inSystem=true&page=&limit=` | `{ items: [{ _id, fullName, email, advisor: {inAdvisingSystem, addedAt}, assignedCount }], total, page, limit }` |
| 11 | `GET /api/advisors/lookup` | coordinator | `?email=` | `{ advisor: { _id, fullName, email } }` · 400 bad domain · 404 no advisor account · 409 already in system |
| 11 (+13) | `POST /api/advisors` | coordinator | `{ email }` | `201 { advisor }` |
| 12 (+13) | `DELETE /api/advisors/:email` | coordinator | - | `{ advisor, unassignedStudents: N }` · 404 / 409 not in system |
| 14 | `PATCH /api/advisors/students/:id/advisor` | coordinator | `{ advisorId }` | `{ student }` · 400 not advising / advisor not in system / same advisor |
| 50-52 | `GET /api/advisors/students` | advisor (active), coordinator | `?search=&advisor=me,<id>,none&major=&reason=&status=&pendingType=&page=&limit=` | `{ items: [student + advisor name], total, page, limit }` |
| 53 | `GET /api/advisors/students/:id` | advisor (active), coordinator | - | `{ student, advisorHistory: [...] }` |

> Route order matters: declare `/lookup` and `/students...` **before** `/:email`, or Express will treat "students" as an email.

### 5.2 Routes file (shape)
```js
router.use(protect); // every Module 5 route needs a login
const coord = authorize(ROLES.COORDINATOR);
const staff = [authorize(ROLES.ADVISOR, ROLES.COORDINATOR), requireActiveAdvisor];

router.get('/', authorize(ROLES.COORDINATOR, ROLES.ADVISOR), listAdvisors);
router.get('/lookup', coord, lookupAdvisor);                           // req 11
router.post('/', coord, addAdvisor);                                   // req 11
router.get('/students', ...staff, listAdvisingStudents);               // reqs 50-52
router.get('/students/:id', ...staff, getAdvisingStudent);             // req 53
router.patch('/students/:id/advisor', coord, assignAdvisor);           // req 14
router.delete('/:email', coord, removeAdvisor);                        // req 12
```

### 5.3 Controller logic (key parts)

**Shared helper: find a valid advisor by email (D1)**
```js
async function findAdvisorByEmail(rawEmail) {
  const email = String(rawEmail || '').trim().toLowerCase();
  if (!email.endsWith(EMAIL_DOMAINS.STAFF)) throw new ApiError(400, 'Enter a GUC staff email (@guc.edu.eg)');
  const advisor = await User.findOne({ email, role: ROLES.ADVISOR });
  if (!advisor) throw new ApiError(404, 'No advisor account with this GUC email');
  if (!advisor.isActive) throw new ApiError(400, 'This account is deactivated');
  return advisor;
}
```

**Add (req 11 + 13)**
```js
const advisor = await findAdvisorByEmail(req.body.email);
if (advisor.advisor?.inAdvisingSystem) throw new ApiError(409, `${advisor.fullName} is already in the advising system`);
advisor.advisor.inAdvisingSystem = true;   // set fields directly (don't spread a Mongoose sub-document)
advisor.advisor.addedAt = new Date();
advisor.advisor.removedAt = null;
await advisor.save();
await AdvisorMembershipLog.create({ advisor: advisor._id, action: 'added', performedBy: req.user._id });
await sendEmail({ to: advisor.email, subject: 'You were added to the advising system', text: `Dear ${advisor.fullName}, ...` }); // req 13
res.status(201).json({ advisor });
```
If the email fails, the add must still succeed: wrap `sendEmail` in try/catch and log the error.

**Remove (req 12 + 13), with default D2**
```js
// flag off + removedAt, membership log 'removed', email
// then unassign their students, one history row each:
const students = await User.find({ 'student.assignedAdvisor': advisor._id }, '_id');
await User.updateMany({ 'student.assignedAdvisor': advisor._id }, {
  $set: { 'student.assignedAdvisor': null, 'student.workflow.blockingStep': 'Coordinator must assign an advisor',
          'student.workflow.updatedAt': new Date() } });
await AdvisorAssignment.insertMany(students.map((s) => ({
  student: s._id, advisor: null, previousAdvisor: advisor._id, action: 'unassigned',
  reason: 'Advisor removed from the advising system', performedBy: req.user._id })));
```
Nothing is deleted: `ScheduleActivity` rows keep their staff snapshot (req 12 rule).

**Assign / reassign (req 14)**
```js
const student = await User.findOne({ _id: req.params.id, role: ROLES.STUDENT, 'student.studentType': STUDENT_TYPES.ADVISING });
if (!student) throw new ApiError(404, 'Advising student not found');                 // D4
const advisor = await User.findOne({ _id: req.body.advisorId, role: ROLES.ADVISOR, 'advisor.inAdvisingSystem': true });
if (!advisor) throw new ApiError(400, 'Choose an advisor who is in the advising system'); // D3
const previous = student.student.assignedAdvisor;
if (previous?.equals(advisor._id)) throw new ApiError(400, 'This advisor is already assigned');
student.student.assignedAdvisor = advisor._id;
if (student.student.workflow.blockingStep === 'Coordinator must assign an advisor')
  student.student.workflow.blockingStep = 'Advisor must create the draft schedule';
student.student.workflow.updatedAt = new Date();
await student.save();                                                   // touches NOTHING else → req 14 rule
await AdvisorAssignment.create({ student: student._id, advisor: advisor._id, previousAdvisor: previous ?? null,
  action: previous ? 'reassigned' : 'assigned', performedBy: req.user._id });
await createNotification({ userId: advisor._id, title: 'New advising student', type: 'advisor_assigned',
  message: `${student.fullName} (${student.student.studentId}) was assigned to you.`, link: `/advising-students/${student._id}` });
```

**List + search + filters (reqs 50-52)**: the filtering contract from `docs/UI_GUIDE.md`
```js
const q = req.query;
const filter = { role: ROLES.STUDENT, 'student.studentType': STUDENT_TYPES.ADVISING, ...studentSearch(q.search) };

const advisors = toArray(q.advisor);            // e.g. ['me', '66f...'] or ['none']
if (advisors) {
  const ids = advisors.map((a) => (a === 'me' ? req.user._id : a === 'none' ? null : a));
  filter['student.assignedAdvisor'] = { $in: ids };
}
if (toArray(q.major))       filter['student.major'] = { $in: toArray(q.major) };
if (toArray(q.reason))      filter['student.advisingReasons'] = { $in: toArray(q.reason) };
if (toArray(q.status))      filter['student.workflow.status'] = { $in: toArray(q.status) };
if (toArray(q.pendingType)) filter['student.workflow.pendingRequestTypes'] = { $in: toArray(q.pendingType) };

const { page, limit, skip } = paging(q);
const [items, total] = await Promise.all([
  User.find(filter).populate('student.assignedAdvisor', 'fullName email')
      .sort({ 'student.workflow.updatedAt': -1 }).skip(skip).limit(limit),
  User.countDocuments(filter),
]);
res.json({ items, total, page, limit });
```
Values inside one filter = OR, different filters = AND, no filters = everything (req 52 "combined and cleared").
Validate ids (`mongoose.isValidObjectId`) → 400 instead of a crash.

**Details (req 53)**: the same advising-student query by `_id` + `AdvisorAssignment.find({ student }).sort({createdAt:-1})
.populate('advisor previousAdvisor performedBy', 'fullName email')` → `{ student, advisorHistory }`.

---

## 6. Frontend implementation

**Files (all in `frontend/src/modules/m05-advisors/`):**
```
routes.jsx                      already registers /advisors, /advising-students, /advising-students/:id
api.js                          NEW: small wrappers around api/client.js (lookupAdvisor, addAdvisor, ...)
constants.js                    NEW: FILTERS definitions for the list page
pages/AdvisorsPage.jsx          reqs 11, 12, 14 (coordinator)
pages/AdvisingStudentsPage.jsx  reqs 50-52 (advisor)
pages/AdvisingStudentDetailsPage.jsx  req 53 (advisor)
components/AddAdvisorModal.jsx
components/AssignAdvisorModal.jsx
```
Sidebar links already exist in `config/navigation.js` (Coordinator → "Advisors", Advisor → "Advising Students").
Build **only** from `components/ui` (see `docs/UI_GUIDE.md`); no custom colours.

### 6.1 `/advisors`: Coordinator (reqs 11, 12, 14)
- `PageHeader title="Advisors" req="11 · 12 · 14"` + primary action **"Add advisor"**.
- `Tabs`: **Advisors** | **Assignments**.
- **Advisors tab:** `DataTable` (Name via `NameCell`, email, added on, assigned students count) + a **Remove** action →
  `ConfirmDialog` ("Remove Dr. X? They have N assigned students; they'll become unassigned. Their past actions stay in the history.")
  → `DELETE` → `useToast()("Advisor removed. Email sent.")`.
- **AddAdvisorModal:** `TextField label="Advisor's GUC email" icon="mail"`; after typing stops (`useDebounce`) call `/lookup`:
  - success → `<Alert tone="success">Found: Dr. Laila Samir</Alert>` and the **Add advisor** button enables (**req 11: full name displayed**)
  - error → `<Alert tone="danger">{errorMessage(err)}</Alert>`, button disabled
- **Assignments tab:** `SearchBar` + `DataTable` of advising students (ID, name, current advisor or "Unassigned" badge) with an
  **Assign / Reassign** button → **AssignAdvisorModal** (`Select` of in-system advisors) → `PATCH` → toast.

### 6.2 `/advising-students`: Advisor (reqs 50-52)
Copy `src/examples/StudentsPageExample.jsx`, replace `mockApi` with `api.get('/advisors/students?' + queryString)`.
- `useUrlFilters(['advisor', 'major', 'reason', 'status', 'pendingType'])`
- `FILTERS`:
  - Advisor (multiple): **`{ value: 'me', label: 'Me (my assigned students)' }`** + `{ value: 'none', label: 'Unassigned' }` + every advisor from `GET /api/advisors?inSystem=true`
  - Major: CS, DMET, UNDECLARED · Reason: `ADVISING_REASON_LABELS` · Status: `ADVISING_WORKFLOW_STATUSES` · Pending request: `PENDING_REQUEST_TYPE_LABELS` (from `constants/enums.js`)
- Columns: Student (`NameCell` name + email) · ID (`ot-mono`) · Major · Sem · Reasons (`Tag`s) · **Assigned advisor** · **Workflow status** (`StatusBadge`) · **Blocking step** · **Last update** (date)
- Row click → `/advising-students/:id` (**req 53**). `Pagination` under the table.

### 6.3 `/advising-students/:id`: Advisor (req 53)
- `PageHeader` with breadcrumbs `Advising students › {name}`, `req="53"`.
- `Card` "Student" → `ot-grid ot-grid--4` of `KeyValue`: Student ID, email, major, semester, GPA, academic standing,
  enrollment status, advising reasons, **assigned advisor**, **workflow status** (`StatusBadge`), **blocking step**, last update.
- `Card` "Advisor history" → `DataTable`: date, action, advisor, previous advisor, by.
- Placeholders/links for Module 10 (academic history 54, mandatory courses 61) and Module 8 (preferences 58). Agree with those owners.

---

## 7. Seed (`backend/src/seed/modules/m05-advisors.js`)
- For each of the 5 in-system advisors → `AdvisorMembershipLog { action: 'added', performedBy: coordinator }`.
- For each of the 8 assigned advising students → `AdvisorAssignment { action: 'assigned', advisor, performedBy: coordinator }`.
- Leave Laila, Tarek (not in system) and Mostafa, Nada (unassigned) untouched: they are the live demo.
- Remember: the database is **shared**; running the seed wipes it for everyone → **announce first**.

---

## 8. Testing

### 8.1 API (PowerShell, backend running with `npm run dev`)
```powershell
cd backend
npm run token -- coordinator@guc.edu.eg        # copy the token
$h = @{ Authorization = "Bearer <paste token>" }
Invoke-RestMethod "http://localhost:5000/api/advisors/lookup?email=laila.samir@guc.edu.eg" -Headers $h
Invoke-RestMethod http://localhost:5000/api/advisors -Method Post -Headers $h -ContentType 'application/json' -Body '{"email":"laila.samir@guc.edu.eg"}'
Invoke-RestMethod "http://localhost:5000/api/advisors/students?advisor=none" -Headers $h
```
Postman works the same way: Authorization tab → Bearer Token.

### 8.2 Evaluation checklist (run on a freshly seeded database)
- [ ] 11: Coordinator types `laila.samir@guc.edu.eg` → "Dr. Laila Samir" appears → Add → appears in the list, email printed/sent
- [ ] 11: wrong domain / unknown email / already added → clear error, nothing changes
- [ ] 12: Remove Dr. Karim Adel → gone from the list, his students unassigned, email printed/sent, history rows still there
- [ ] 12: Removed advisor logs in → advising pages give "not part of the advising system"
- [ ] 14: Assign Mostafa Gamal → advisor shown; reassign Youssef Ibrahim → history shows both rows
- [ ] 50: Advisor sees **all 10** advising students with advisor, status, blocking step, last update
- [ ] 51: Search `64-10045`, `Hamza`, `jana.tamer@student` → correct results
- [ ] 52: Advisor = Me → only mine; combine Major = CS + Reason = Probation; Clear all → everything back
- [ ] 53: Click any row (also another advisor's student) → details open

---

## 9. Dependencies & coordination
| With | What | When |
|---|---|---|
| **Module 1** (Scrum Master) | `GET /api/auth/me` + login: **no signed-in page renders without them** | ASAP; I build the backend first |
| Module 2 | Req 13 email: I call `sendEmail()` directly; they may replace the text with a template helper later | Tell them this week |
| Module 3 | Req 15 reads `student.assignedAdvisor` + populate `fullName email` | FYI |
| Module 4 | Same filter keys/labels for the same data | FYI |
| Modules 8, 10 | Components/links on my details page (58, 54, 61) | After their pages exist |

---

## 10. Git workflow for this module
- Branch: `feature/m05-advisor-management`. One commit per requirement group, messages like `feat(m05): ... (req 11)`.
- Team flow (agreed 30 Sep): **no `dev` branch**. Branch from `main`, PR straight into `main`, one teammate reviews, then merge.
- `main` is what gets evaluated, so only merge when the feature fully works, after the checks in TEAM_GUIDE section 5
  ("Keeping main safe"). Never force-push or rebase.
- The backend-only steps before Thursday can be merged as one PR once all four work, or kept on the branch until the pages are done.
  Don't merge a half-finished requirement.

---

## 11. Manual steps for Mohamed (in order)

1. **Publish the updated docs** (the new main-only flow + this guide) with a small PR into `main`:
   ```powershell
   git fetch origin
   git checkout -b chore/docs-main-flow origin/main   # start from GitHub's latest main; your uncommitted edits come along
   git add docs/TEAM_GUIDE.md CLAUDE.md docs/modules/m05-advisor-management.md
   git commit -m "docs: switch to main-only git flow and add Module 5 guide"
   git push -u origin chore/docs-main-flow
   ```
   Then on GitHub: open a PR `chore/docs-main-flow` → `main`, and merge it. **Tell the team in the group chat:**
   "No more `dev` branch. Branch from `main`, PR into `main`, and test before merging (TEAM_GUIDE section 5)."
2. **Create the Module 5 branch** from the updated `main` and publish it:
   ```powershell
   git checkout main
   git pull origin main
   git checkout -b feature/m05-advisor-management
   git push -u origin feature/m05-advisor-management
   ```
3. *(Optional, after telling the team)* delete the unused `dev` branch on GitHub (Branches page → bin icon). It has nothing that isn't in `main`.
4. **Decide D2** (removed advisor's students: unassign *(default)* or block).
5. **Message Module 2**: "For req 13 I call `sendEmail({ to, subject, text })` on advisor add/remove; replace the text with your template later if you want."
6. **Message Module 1**: "Please merge `GET /api/auth/me` + login early; every page needs it."
7. After each implementation step below: **test it** (section 8.1), then **commit it yourself** with the given message.
8. Before testing the seed: **announce in the group chat** "Re-seeding acl_team in 5 min", then `npm run seed` and type `acl_team`.
9. Thursday: send the Scrum Master your part of the weekly report (section 13) with your commit hashes (`git log --oneline`).

---

## 12. What we implement before Thursday's report (Wed 30 Sep → Thu 1 Oct)

All backend: fully testable in PowerShell/Postman **without** Module 1. Four meaningful commits:

| # | Step | Files | Test | Commit message |
|---|---|---|---|---|
| 1 | Seed membership + assignment history | `seed/modules/m05-advisors.js` | announce → `npm run seed` → rows exist | `feat(m05): seed advisor membership log and assignment history` |
| 2 | Lookup + add + remove advisors (+ req 13 email trigger) | `routes/m05-advisors.routes.js`, `controllers/m05-advisors.controller.js` | lookup/add/remove Laila; error cases | `feat(m05): add and remove advisors by GUC email (reqs 11, 12)` |
| 3 | Assign / reassign + history + notification | same | assign Mostafa, reassign Youssef | `feat(m05): assign or reassign an advisor to an advising student (req 14)` |
| 4 | List + search + filters + details API | same | `?search=`, `?advisor=me`, combined filters, `/students/:id` | `feat(m05): advising students list, search, filters and details API (reqs 50-53)` |

**After Thursday** (target: PR merged by **Wed 7 Oct**, code freeze **Fri 9 Oct**):
| Day | Work | Commit |
|---|---|---|
| Fri 2 - Sat 3 Oct | Advisors page: list, add modal with name lookup, remove confirm, assignments tab | `feat(m05): advisors page with add, remove and assign (reqs 11, 12, 14)` |
| Sun 4 - Mon 5 Oct | Advising students list + details pages | `feat(m05): advising students list with search and filters (reqs 50-52)`, `feat(m05): advising student details page (req 53)` |
| Tue 6 Oct | Full checklist (8.2) on a fresh seed, fix bugs, open PR | `fix(m05): ...` as needed |

---

## 13. Weekly report text (Thursday 1 Oct)
> **Mohamed, Module 5 (Advisor Management).**
> Done: project base setup (repo structure, models, seed, shared DB, shared UI, team docs). Module 5 backend for reqs 11, 12, 14 and
> 50-53: add/remove advisors by GUC email with name lookup, assign/reassign with preserved history, advising-students list with
> search, combinable filters ("my students") and details; seed history data. Tested with Postman.
> Commits: `<hash>` base, `<hash>` seed, `<hash>` add/remove, `<hash>` assign, `<hash>` list/details.
> Next: the three Module 5 pages (Advisors, Advising students, Student details), end-to-end testing, PR by 7 Oct.
> Blockers: signed-in pages need Module 1's `/auth/me` + login.
