# Slotify: GUC University Schedule Management System

A web platform that replaces paper-based advising and scheduling at the German University in Cairo (GUC). Students,
advisors, the coordinator and the administrator each get their own workspace: the administrator sets up terms, courses
and course offerings; the coordinator builds group schedules and decides requests; advisors build schedules for
advising students; and students see their week, request changes and follow every decision.

Built by **Team el-Homosy** for the Advanced Computer Lab course (CSEN 704 / DMET 706), Winter 2026.

---

## Motivation

At GUC, advising students (students on probation, with failed or missing courses, or with an undeclared major) get
their schedules built by hand: paper forms, emails and spreadsheets passed between the student, the advisor and the
coordinator. Nobody sees the whole picture, clashes and over-full groups are found late, and a student cannot tell where
their schedule is waiting.

We wanted one system where:

- every rule (prerequisites, credit-hour allowance, clashes, group capacity, deadlines) is checked **while** the
  schedule is built, not after it is printed;
- every step has an owner and a visible status (Draft → Ready for Student Review → Processed), so a student always
  knows who has to act next;
- every decision (slot changes, course removals, extra hours, graduation plans, exit exams) is recorded with who
  decided it and when.

---

## Build Status

The system runs end to end (React frontend, Express API, MongoDB Atlas). It is **not** perfect. These are the known
issues and limits at the time of submission:

- **The advising scheduling journey still loads in several steps.** The student queue and the Choose courses /
  Assign groups / Review steps were not yet moved to the shared "one skeleton" loading pattern, so on a slow
  connection parts of the page appear one after another.
- **The All students list requests its data twice on first load.** The list's effect depends on a function that
  changes when the filter options arrive. It causes a short re-render, not wrong data.
- **Dashboards make many requests.** The Coordinator home makes about 14 API calls (they now run in parallel), and the
  Admin home makes one extra call per published offering, because the API has no single "dashboard summary" or
  "counts" endpoint. The sidebar badges and tab counts use `limit=1` list requests for the same reason.
- **Some tables scroll horizontally on phones.** Templates and Course catalogue need horizontal scrolling at 390 px.
  The system is designed desktop-first.
- **One reported error when saving a bachelor project** for one seeded student could not be reproduced reliably and is
  still under investigation.

- **After the advising deadline, a processed schedule cannot be reopened by anyone**, including the Coordinator.
  Advisors can still finish drafts after the deadline and get a warning.
- **"An offering is in use" means it has assigned seats.** Unpublishing or deleting an offering is blocked when any of
  its groups has assigned students.
- **Emails** (OTP, reminders, warnings) are only sent when SMTP is configured; otherwise they are printed in the API
  terminal. **Google Calendar sync** only works with Google OAuth credentials, and **gateway payments** use the PayPal
  **sandbox** with a fixed EGP-to-USD rate (`EGP_PER_USD`).
- **The team shares one development database.** `npm run seed` wipes it and refills it with the seed data.
- **There is no automated unit-test suite in the repository.** The API is tested with a Postman collection (see
  [Tests](#tests)) and the UI with a written end-to-end test plan per role.
- **Not deployed.** The project runs locally (`npm run dev`).

---

## Code Style

We follow one set of conventions across all 10 modules (written down in `docs/TEAM_GUIDE.md` and `docs/UI_GUIDE.md`):

**Naming**

- `camelCase` for variables and functions (`assignSlot`, `isDeadlinePassed`), `PascalCase` for React components and
  Mongoose models (`ScheduleJourney`, `CourseOffering`), `UPPER_SNAKE_CASE` for constants (`ROLES`, `DAY_MS`).
- URLs are `kebab-case` (`/slot-change-requests`, `/my-extra-hours`).
- Files are prefixed with their module number: `routes/m07-offerings.routes.js`,
  `controllers/m07-offerings.controller.js`, `frontend/src/modules/m07-offerings/`.
- Enumerated values (roles, statuses, days) always come from `backend/src/constants/enums.js`, never raw strings.

**Backend structure**

- route → controller → model. Business rules that several modules share live in `services/`
  (e.g. `offeringRules.js`, `seats.js`, `termDeadlines.js`, `m09-schedule-rules.js`).
- Every controller is wrapped in `asyncHandler` and reports problems with `throw new ApiError(status, message)`,
  so all errors reach the client in one shape: `{ message, details? }`.
- Every route is protected with `protect` and `authorize(...roles)`; ownership ("students see only their own") is
  checked in the controller. Validation is done in the backend, not only in forms.
- Lists always return `{ items, total, page, limit }` and accept `?search=&<filter>=a,b&page=&limit=`.
- Seat counts change atomically with a conditional `$inc` (never read-modify-save), so two people cannot take the
  last seat at the same time.

**Frontend structure**

- Pages are built only from the shared UI library in `frontend/src/components/ui/` (PageHeader, SearchBar, FilterBar,
  DataTable, Pagination, Modal, ConfirmDialog, Alert, StatusBadge, Skeleton, PageState, …).
- Colours, spacing and radii come from design tokens (`var(--primary)`, `var(--space-4)`), never hex values.
- Search, filters and paging live in the URL (`useUrlFilters`), so every list view can be bookmarked or shared.
- Loading follows one rule: the frame appears at once, the content area shows one skeleton until everything the
  first view needs has arrived, then it appears together.
- Formatting: 2-space indentation, ES modules everywhere (backend `"type": "module"`), semicolons, and short JSDoc
  comments that cite the requirement number a function implements (e.g. `// Req 27`).

**Git**

- Feature branches (`feature/mXX-<name>`), merged into `main` through pull requests. Commit messages follow
  `feat(m07): publish offerings (req 27)`. `main` must always run.

---

## Screenshots

### Signing in

**Sign in with a GUC email.** The card on the left updates as you type.

![Slotify sign-in page](docs/screenshots/01-login.jpg)

### Administrator: setting up the term

**Academic terms.** The term calendar with its teaching weeks and the important dates (swap and advising deadlines).

![Academic terms calendar](docs/screenshots/02-admin-academic-terms.jpg)

**Course offerings.** Each offering's lectures, tutorials and labs, with times, rooms and seats left.

![Course offerings](docs/screenshots/03-admin-course-offerings.jpg)

**User accounts.** Every account by role, with its active or deactivated switch.

![User accounts](docs/screenshots/04-admin-user-accounts.jpg)

### Coordinator: decisions and schedules

**Home.** The term's timeline, progress on advising schedules and study groups, and what needs attention, oldest first.

![Coordinator home dashboard](docs/screenshots/05-coordinator-home.jpg)

**Schedule templates.** A study group's weekly template for normal students.

![Schedule templates](docs/screenshots/06-coordinator-schedule-templates.jpg)

**Advising scheduling: review & process.** What still blocks processing, and the student's weekly schedule.

![Advising scheduling review step](docs/screenshots/07-advising-scheduling-review.jpg)

**Slot changes.** A student's request with the current and new group shown on their week, then approve or reject.

![Slot-change decision](docs/screenshots/08-coordinator-slot-changes.jpg)

### Advising student

**Academic history.** GPA per term, standing, and the transcript by term with a PDF download.

![Academic history and transcript](docs/screenshots/09-student-academic-history.jpg)

**Graduation plan.** The remaining courses placed in the next terms, and the date of graduation.

![Graduation plan](docs/screenshots/10-student-graduation-plan.jpg)

---

## Tech / Framework Used

**MERN stack**

| Layer | Technology |
|---|---|
| Database | **MongoDB Atlas** with **Mongoose 8** (schemas, validation, transactions for seat changes) |
| API | **Node.js 20+** with **Express 5** (ES modules) |
| Frontend | **React 19** with **Vite 8** and **React Router 7** |

**Also used**

| Purpose | Library / service |
|---|---|
| Authentication | `jsonwebtoken` (JWT in an httpOnly cookie), `bcryptjs` (password hashing), `cookie-parser` |
| HTTP client | `axios` |
| Emails (OTP, reminders, warnings) | `nodemailer` |
| PDF documents (schedule, transcript, payment receipts) | `jspdf`, `jspdf-autotable` |
| Online payment | **PayPal REST API** (sandbox) |
| Calendar sync | **Google Calendar API** (OAuth 2.0) |
| Logging and dev tools | `morgan`, `nodemon`, `concurrently`, `dotenv`, `cors` |
| API testing | **Postman** |

---

## Features

The system has four roles. Advising students and normal students see different parts of the system.

**Everyone**

- Sign in with a GUC email (staff `@guc.edu.eg`, students `@student.guc.edu.eg`); deactivated accounts are refused.
- Forgot password with a one-time code (OTP) sent by email.
- Notifications with an unread badge, and a personal home dashboard.

**Administrator**

- Create academic terms, set the current term and its deadlines (advising, swap and others).
- Manage the course catalogue: add, edit and delete courses, or import many from a CSV file (nothing is imported if
  any row is invalid).
- Create course offerings for a term with lecture, tutorial and lab groups, sessions, rooms and capacities; copy
  offerings from a previous term; publish and unpublish (blocked when students already have the offering).
- Activate and deactivate any user account; the account's history is kept.
- Financial records and full activity history, with CSV export.

**Coordinator**

- Add advisors by GUC email, assign or reassign advisors to advising students, remove an advisor from the advising
  system (their history stays).
- Student directory with search, filters and workflow tabs.
- Schedule templates and study groups for normal students.
- Decide requests: slot changes, course removals, extra credit hours, graduation plans and exit exams.
- Work on any advising student's schedule like an advisor, and see each student's processing and reopening history.
- Probation warnings for students on consecutive probation semesters.

**Advisor**

- A queue of their advising students, grouped by what is waiting.
- Build a student's schedule in three steps: **Choose courses** (mandatory and eligible courses, credit-hour
  allowance, bachelor project), **Assign groups** (weekly grid with clashes and full groups shown), **Review &
  process** (every rule checked, then mark ready for the student and process). A processed schedule can be reopened
  with a reason before the advising deadline.
- Request extra credit hours for a student and request course removals.
- Decide slot-change requests of their own students.
- Warnings when the advising deadline is close or has passed.

**Advising student**

- See the schedule the advisor built, review it, and request a slot change before the advising deadline.
- Scheduling preferences for the advisor.
- Pay for approved extra hours from the wallet or through PayPal, or defer to an installment.
- Academic history and transcript, graduation plan (semester 8) and exit-exam requests.

**Normal student**

- See the group schedule from their template, and swap their whole group before the swap deadline.

**Both kinds of student**

- Download the schedule as a PDF and sync it to Google Calendar.

---

## Code Examples

**1. Protecting routes: login check and role check** (`backend/src/middleware/auth.js`)

The user is loaded fresh on every request, so a deactivated account is locked out at once.

```js
export const protect = asyncHandler(async (req, _res, next) => {
  const header = req.headers.authorization;
  const token = req.cookies?.[env.COOKIE_NAME] || (header?.startsWith('Bearer ') ? header.slice(7) : null);
  if (!token) throw new ApiError(401, 'Please log in');
  let payload;
  try {
    payload = verifyToken(token);
  } catch {
    throw new ApiError(401, 'Session expired, please log in again');
  }
  const user = await User.findById(payload.id);
  if (!user) throw new ApiError(401, 'Account no longer exists');
  if (!user.isActive) throw new ApiError(403, 'This account is deactivated');
  req.user = user;
  next();
});

export const authorize =
  (...roles) =>
  (req, _res, next) => {
    if (!roles.includes(req.user.role)) {
      return next(new ApiError(403, 'You are not allowed to do this'));
    }
    next();
  };
```

**2. Taking a seat atomically** (`backend/src/services/seats.js`)

The update only matches when the group still has room, so two advisors cannot take the last seat together.

```js
export async function assignSlot({ offeringId, groupId, session }) {
  const g = toId(groupId);
  const res = await CourseOffering.updateOne(
    { _id: toId(offeringId), $expr: groupWhere(g, HAS_ROOM) },
    { $inc: { 'groups.$[g].assignedCount': 1 } },
    { arrayFilters: [{ 'g._id': g }], session }
  );
  if (res.modifiedCount !== 1) await explainFailure({ offeringId, toGroupId: groupId, session });
}
```

**3. Detecting a clash between two sessions** (`backend/src/services/offeringRules.js`)

```js
export function toMinutes(hhmm) {
  const [h, m] = String(hhmm).split(':').map(Number);
  return h * 60 + m;
}

/** Two sessions overlap when they are on the same day and their time ranges intersect. Back-to-back is fine. */
export function sessionsOverlap(a, b) {
  return a.day === b.day && toMinutes(a.startTime) < toMinutes(b.endTime) && toMinutes(b.startTime) < toMinutes(a.endTime);
}
```

**4. Blocking an unpublish that would break schedules** (`backend/src/services/offeringRules.js`, req 27)

```js
export function assertCanUnpublish(offering) {
  const n = totalAssigned(offering);
  if (n > 0) {
    throw new ApiError(409, `${courseLabel(offering)} cannot be unpublished: ${plural(n, 'student')} already have it in their schedule`);
  }
}
```

**5. Stopping actions after a deadline** (`backend/src/services/termDeadlines.js`)

The deadline day itself stays open until its end.

```js
export function isDeadlinePassed(term, name, now = new Date()) {
  const date = term?.[fieldFor(name)];
  if (!date) return false;
  return now.getTime() >= new Date(date).getTime() + DAY_MS;
}

export async function assertBeforeDeadline(name, actionText = 'do this', now = new Date()) {
  const term = await findCurrentTerm();
  if (!term) throw new ApiError(409, 'No current term is set. Ask an administrator to create one.');
  if (isDeadlinePassed(term, name, now)) {
    throw new ApiError(403, `The ${name} deadline (${dayText(term[fieldFor(name)])}) has passed, so you can no longer ${actionText}.`);
  }
  return term;
}
```

**6. Signing in and setting the session cookie** (`backend/src/controllers/m01-auth.controller.js`)

```js
export const login = asyncHandler(async (req, res) => {
  const email = String(req.body?.email ?? '').trim().toLowerCase();
  const password = String(req.body?.password ?? '');
  if (!email) throw loginError(400, 'Enter your GUC email', 'email');
  // … format and GUC-domain checks …
  const user = await User.findOne({ email }).select('+password');
  if (!user) throw loginError(401, 'No account with this email', 'email');
  const isMatch = await user.comparePassword(password);
  if (!isMatch) throw loginError(401, 'Incorrect password', 'password');
  if (!user.isActive) throw loginError(403, 'This account is deactivated', null);

  const token = signToken(user);
  res.cookie(env.COOKIE_NAME, token, { ...cookieOptions, secure: isProd });
  res.status(200).json({ message: 'Login successful', user: user.toJSON() });
});
```

---

## Installation

**You need**

- [Node.js](https://nodejs.org/) **20.19 or newer** (22 LTS recommended) and npm
- [Git](https://git-scm.com/)
- A MongoDB database: a [MongoDB Atlas](https://www.mongodb.com/atlas) cluster (free tier is enough) or a local
  MongoDB server
- Optional: SMTP credentials (real emails), a Google OAuth client (Calendar sync), PayPal sandbox credentials
  (gateway payments)

**Steps**

```bash
git clone https://github.com/Advanced-Computer-Lab-2026/Team-elhomosy.git
cd Team-elhomosy
npm run install:all                     # installs root, backend and frontend packages

cp backend/.env.example backend/.env    # Windows: copy backend\.env.example backend\.env
```

Edit `backend/.env` (never commit it):

| Variable | Value |
|---|---|
| `MONGO_URI` | Your MongoDB connection string, e.g. `mongodb+srv://<user>:<password>@<cluster>/<database>` or `mongodb://127.0.0.1:27017/acl_team` |
| `JWT_SECRET` | A long random string: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
| `SMTP_*` | Optional. Leave `SMTP_HOST` empty to print emails in the terminal |
| `GOOGLE_*`, `PAYPAL_*` | Optional. Leave empty to switch Calendar sync / PayPal off |

Fill the database with the demo data, then start both servers:

```bash
npm run seed      # WIPES the database in MONGO_URI and fills it; asks you to type the database name to confirm
npm run dev       # API: http://localhost:5000/api   Web: http://localhost:5173
```

Check that the API runs: open http://localhost:5000/api/health.

**Signing in**

Open http://localhost:5173 and sign in with one of the seeded accounts. **Every seeded account's password is
`Password123!`** (the value of `SEED_PASSWORD`). The full list is in [`docs/SEED_ACCOUNTS.md`](docs/SEED_ACCOUNTS.md).

| Role | Email |
|---|---|
| Administrator | `admin@guc.edu.eg` |
| Coordinator | `coordinator@guc.edu.eg` |
| Advisor | `ahmed.mansour@guc.edu.eg` |
| Advising student | `youssef.ibrahim@student.guc.edu.eg` |
| Normal student | `omar.khalil@student.guc.edu.eg` |

A typical advising flow: sign in as the **advisor**, open *Advising scheduling*, pick a student, choose their courses,
assign groups on the weekly grid, then mark the schedule ready. Sign in as the **student** to review it or request a
slot change, then as the **coordinator** to decide the request and process the schedule.

---

## API Reference

Base URL: `http://localhost:5000/api`. All routes except login, password reset and health need a session: the login
sets an httpOnly cookie (browser), or send `Authorization: Bearer <token>` (Postman; `cd backend && npm run token --
coordinator@guc.edu.eg` prints a dev token). Errors always look like `{ "message": "...", "details": ... }`.
Lists return `{ items, total, page, limit }`.

| Method | Route | Who | What it does |
|---|---|---|---|
| `GET` | `/health` | anyone | API is up: `{ ok: true, time }` |
| `POST` | `/auth/login` | anyone | Body `{ email, password }`. Sets the session cookie, returns `{ message, user }`. 401 wrong email/password, 403 deactivated account |
| `POST` | `/auth/logout` | signed in | Clears the session cookie |
| `GET` | `/auth/me` | signed in | The signed-in user `{ user }` |
| `POST` | `/notifications/password/forgot` | anyone | Sends a one-time code to the GUC email |
| `GET` | `/students?search=&page=&limit=` | coordinator, admin | Student directory, paged and filtered |
| `GET` | `/catalogue/terms/current` | signed in | The current term and its deadline status |
| `POST` | `/catalogue/courses/import` | admin | Import courses from CSV; nothing is saved if any row is invalid |
| `GET` | `/offerings?term=&search=&page=&limit=` | admin | Course offerings of a term |
| `POST` | `/offerings` | admin | Create an offering with its groups (draft) |
| `PATCH` | `/offerings/publish` | admin | Publish or unpublish offerings (unpublish is blocked when seats are assigned) |
| `PUT` | `/offerings/drafts/:scheduleId/courses/:courseId/groups` | advisor, coordinator | Choose a course's lecture/tutorial/lab groups in a draft schedule |
| `POST` | `/offerings/my-slot-changes` | student | Request a slot change |
| `POST` | `/advisors/slot-change-requests/:id/decision` | advisor, coordinator | Accept or reject a slot change |
| `POST` | `/schedules/advising-schedules/:id/ready` | advisor, coordinator | Mark a draft ready for the student's review |
| `POST` | `/schedules/advising-schedules/:id/process` | advisor, coordinator | Process a schedule (blocked while requests or payments are pending) |
| `POST` | `/schedules/advising-schedules/:id/reopen` | advisor, coordinator | Reopen a processed schedule with a reason (before the advising deadline) |
| `GET` | `/schedules/me` | student | My schedule for the current term |
| `PATCH` | `/templates/extra-hours/:id/decision` | coordinator | Approve or reject an extra-hours request |
| `POST` | `/profile/my-extra-hours/:id/pay-wallet` | advising student | Pay approved extra hours from the wallet |
| `GET` | `/academic/:studentId/transcript` | student (own), staff | Transcript by academic year |

**Example**

```http
POST /api/auth/login
Content-Type: application/json

{ "email": "coordinator@guc.edu.eg", "password": "Password123!" }
```

```json
{
  "message": "Login successful",
  "user": { "_id": "…", "fullName": "Dr. Salma Farouk", "email": "coordinator@guc.edu.eg", "role": "coordinator", "isActive": true }
}
```

---

## Tests

The API is tested with **Postman**. The collection is in
[`docs/postman/Team-elhomosy.postman_collection.json`](docs/postman/Team-elhomosy.postman_collection.json): import it
in Postman, start the API (`npm run dev`) on a seeded database, and run it with the **Collection Runner** (run the
requests in order; Postman keeps the session cookie between them).

| # | Request | What the test checks |
|---|---|---|
| 1 | `GET /health` | 200 and `ok: true` |
| 2 | `POST /auth/login` with a wrong password | 401 and the message "Incorrect password" |
| 3 | `POST /auth/login` with a deactivated account | 403 and "This account is deactivated" |
| 4 | `POST /auth/login` as the coordinator | 200, `user.role` is `coordinator`, the password is never returned, the session cookie is set |
| 5 | `GET /auth/me` | 200 and the signed-in coordinator |
| 6 | `GET /students?page=1&limit=5` | 200, at most 5 items, `{ items, total, page, limit }` shape |
| 7 | `GET /offerings` as the coordinator | 403: offerings are administrator-only |
| 8 | `GET /catalogue/terms/current` | 200 and a term marked as current |
| 9 | `POST /auth/logout` | 200 |
| 10 | `GET /auth/me` after logout | 401 |

**Results: 24 of 24 checks passed**

![Postman collection run: summary and requests 1-4](docs/screenshots/postman-run.png)

![Postman test detail: requests 5-9](docs/screenshots/postman-test-detail.png)

![Postman test detail: requests 6-10](docs/screenshots/postman-test-detail-2.png)

**Example request: login as the Coordinator** (`POST /auth/login` returns the user and sets the session cookie; the password is never returned)

![Postman example: login request and response](docs/screenshots/postman-login-example.png)

The user interface was tested manually with an end-to-end test plan split by role (setup and advising, student flows,
decisions), run on the seeded data before each release.

---

## Contribute

Contributions are welcome. The project has known issues (see [Build Status](#build-status)), and those are the best
place to start.

1. Fork the repository and create a branch from `main`: `feature/mXX-<short-name>` (or `fix/<what>`).
2. Read `docs/TEAM_GUIDE.md` and `docs/UI_GUIDE.md`; keep to the [Code Style](#code-style) above.
3. Build pages from `frontend/src/components/ui/`, put shared rules in `backend/src/services/`, and add your test
   data to the module's seed file (`backend/src/seed/modules/mXX-*.js`).
4. Before opening a pull request: `git pull origin main`, check that `npm run dev` starts and
   `npm run build --prefix frontend` passes, and run the Postman collection.
5. Open a pull request into `main` that explains what changed and which requirement it covers. Changes to shared files
   (models, `components/ui/`, `enums.js`) go in their own small pull request.

Please never commit `backend/.env` or any password or connection string.

---

## Credits

**Documentation**

- [React](https://react.dev/), [React Router](https://reactrouter.com/), [Vite](https://vite.dev/)
- [Express](https://expressjs.com/), [Mongoose](https://mongoosejs.com/docs/), [MongoDB Atlas](https://www.mongodb.com/docs/atlas/)
- [jsonwebtoken](https://github.com/auth0/node-jsonwebtoken), [bcrypt.js](https://github.com/dcodeIO/bcrypt.js), [Nodemailer](https://nodemailer.com/)
- [jsPDF](https://github.com/parallax/jsPDF) and [jsPDF-AutoTable](https://github.com/simonbengtsson/jsPDF-AutoTable)
- [PayPal Developer: Orders API](https://developer.paypal.com/docs/api/orders/v2/), [Google Calendar API](https://developers.google.com/calendar/api)
- [MDN Web Docs](https://developer.mozilla.org/) for JavaScript, CSS and accessibility
- [Material Design 3](https://m3.material.io/) guidelines for the UI/UX redesign (design tokens, dialogs, tables, steppers)
- [How to de-slopify your designs (UX Collective)](https://uxdesign.cc/how-to-de-slopify-your-designs-4c40c57c1dc9) for making the AI-assisted UI look deliberate instead of generic
- [Postman Learning Center](https://learning.postman.com/) for writing the API tests
- [README template by Great Learning](https://www.mygreatlearning.com/blog/readme-file/)

**Videos and tutorials**

- The Advanced Computer Lab course tutorials and the UI/UX tutorial (GUC, Winter 2026)

**AI assistance**

- Claude (Anthropic) and Claude Code were used for explanations, code review, debugging and drafting parts of the code
  and documentation. All AI-assisted work was reviewed and tested by the team, and the chat logs are submitted with the
  project as the course requires.

**Team el-Homosy**: the ten members of the team, each owning one module of Sprint 1.

---

## License

This project's own code is released under the **MIT License** (see below).

It uses third-party software and services under their own licenses:

| Dependency / service | License |
|---|---|
| React, React Router, Vite, Express, Mongoose, axios, jsonwebtoken, jsPDF, jsPDF-AutoTable, cors, morgan, dotenv | MIT |
| bcryptjs | BSD-3-Clause |
| Nodemailer | MIT-0 |
| PayPal REST API (sandbox) | [PayPal Developer Agreement](https://www.paypal.com/us/legalhub/paypal/developer-agreement) |
| Google Calendar API | [Google APIs Terms of Service](https://developers.google.com/terms) |

```
MIT License

Copyright (c) 2026 Team el-Homosy

Permission is hereby granted, free of charge, to any person obtaining a copy of this software and associated
documentation files (the "Software"), to deal in the Software without restriction, including without limitation the
rights to use, copy, modify, merge, publish, distribute, sublicense, and/or sell copies of the Software, and to permit
persons to whom the Software is furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all copies or substantial portions of the
Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR IMPLIED, INCLUDING BUT NOT LIMITED TO THE
WARRANTIES OF MERCHANTABILITY, FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE AUTHORS OR
COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR
OTHERWISE, ARISING FROM, OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE SOFTWARE.
```
