# Team Guide: University Schedule Management System (ACL Winter 2026)

Read this once before you write any code. It explains how the repo is organised,
how to run it, and the Git rules that keep ten people from breaking each other's work.

> The project's *graded* README (Sprint 2, 10 marks) must follow the course template.
> This file is our internal guide; the root README.md will be replaced later.

---

## 1. First-time setup (every member)

Install first: **Node.js 20.19+ (or 22 LTS)**, **Git**, **VS Code** and **Postman**.
You do **not** need an Atlas account or local MongoDB: we all use the team's shared Atlas cluster.

```bash
git clone <our-repo-url>
cd <repo>
git checkout main                                 # our only shared branch
git checkout -b feature/mXX-<short-name>          # your module branch (lowercase -b)
npm run install:all                               # installs root + backend + frontend

cp backend/.env.example backend/.env    # Windows PowerShell: copy backend\.env.example backend\.env
```

Now edit `backend/.env`:

| Variable | What to put |
|---|---|
| `MONGO_URI` | The team link, **exactly as the Scrum Master sends it** (same for everyone, see below). |
| `JWT_SECRET` | Any long random string: `node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"` |
| `SMTP_*` | Leave empty for now. Emails are printed in the terminal. |

### Our database setup (MongoDB Atlas): ONE shared database

- There is **one shared Atlas cluster**, `acl-cluster` (free M0). Its IP Access List is `0.0.0.0/0`, so it works from any network.
- There is **one shared login** (`acl_team`) and **one shared database** (`acl_team`). Everyone pastes the **identical link**:
  ```
  mongodb+srv://acl_team:<password>@acl-cluster.<id>.mongodb.net/acl_team?retryWrites=true&w=majority&appName=acl-cluster
  ```
  The Scrum Master sends the full link **privately**. Never paste it in the group chat, in Git, or in an AI chat
  (our AI chat logs are submitted to the course). Nobody edits the link.
- **We all see and change the same data.** Anything you create, edit or delete while testing (an advisor, a term,
  a student's status...) is instantly visible to everyone. Test on the seeded records meant for your module and
  don't delete records other modules rely on.
- **`npm run seed` WIPES the shared database for the whole team**, then refills it with the seed data.
  Rules:
  1. Only seed when needed: after pulling `main` with model/seed changes, or when the data is broken.
  2. **Announce it in the group chat first** ("Seeding acl_team in 5 min") so nobody loses work mid-test.
  3. The script asks you to type the database name (`acl_team`) to confirm. Don't bypass it with `--yes` by hand.
- Evaluation database `acl_eval`: **only the Scrum Master** uses it. On code-freeze day they point the evaluation
  laptop's link at `/acl_eval`, seed it once from the final `main`, and nobody touches it until the evaluation.
- Never print, share or commit `backend/.env`. It is already in `.gitignore`.

Then run:

```bash
npm run seed      # ONLY if the team agreed (see rules above): wipes + refills the shared database
npm run dev       # API on http://localhost:5000/api, React on http://localhost:5173
```

Check that it works: open http://localhost:5000/api/health, then http://localhost:5000/api/advisors/_ping.

**Every seeded account's password is `Password123!`** (from `SEED_PASSWORD`).
Accounts: `admin@guc.edu.eg`, `coordinator@guc.edu.eg`, `ahmed.mansour@guc.edu.eg` (advisor),
`youssef.ibrahim@student.guc.edu.eg` (advising student), `omar.khalil@student.guc.edu.eg` (normal student).

### Testing before Module 1's login is finished
```bash
cd backend
npm run token -- coordinator@guc.edu.eg    # prints a JWT
```
- **Postman:** Authorization tab, then Bearer Token, then paste the token.
- **Browser:** open DevTools console, run `localStorage.setItem('devToken', '<token>')`, then reload.

---

## 2. Project structure: where YOUR code goes

```
backend/src/
  config/          env.js (read .env once), db.js
  constants/       enums.js   <- roles, statuses, majors... use these, never raw strings
  models/          ALL Mongoose models (shared, see section 4)
  middleware/      auth.js (protect, authorize, requireStudentType, requireActiveAdvisor), error.js
  utils/           ApiError, asyncHandler, token, email (sendEmail), notify (createNotification), query (search helpers)
  routes/          mXX-*.routes.js   <- ONE FILE PER MODULE, already mounted in routes/index.js
  controllers/     mXX-*.controller.js   <- create yours here
  services/        shared business logic (e.g. workflow status calculation)
  seed/            index.js + data/ + modules/mXX-*.js  <- your module's seed data
frontend/src/
  api/client.js    axios instance (use it, don't use fetch directly)
  context/         AuthContext (useAuth() gives you the logged-in user)
  components/ui/   SHARED UI LIBRARY (Button, DataTable, FilterBar, PageHeader...) <- build every page from these
  components/      layout/AppLayout (AppShell + Sidebar), common/Placeholder, ProtectedRoute
  styles/          tokens.css + components.css (the design system; never hard-code colours)
  hooks/           useUrlFilters (search/filters/page in the URL), useDebounce...
  config/          navigation.js (THE sidebar, per role), statusTones.js (status colours)
  examples/        StudentsPageExample (pattern for every list page), ComponentGallery (/ui-gallery in dev)
  modules/mXX-*/   routes.jsx + pages/ + components/   <- ONE FOLDER PER MODULE
```

**UI:** read [UI_GUIDE.md](UI_GUIDE.md) before building a page. Every page is `PageHeader` + shared components,
and every list page is `SearchBar → FilterBar → DataTable → Pagination`.

**Golden rule: you edit only your own module's files.** Route files, frontend route lists and
seed files are already split per module and already wired in, so nobody needs to edit
`routes/index.js`, `App.jsx` or `seed/index.js`. That removes most merge conflicts.

If you must change a shared file (a model, `enums.js`, `utils/`, `components/ui/`, `styles/`, `config/navigation.js`):
open a **small separate PR** for just that change, and tell the team in the group chat.

---

## 3. Coding conventions

- **Backend pattern:** route, then controller, then model. A controller looks like this:
  ```js
  export const addAdvisor = asyncHandler(async (req, res) => {
    const { email } = req.body;
    const advisor = await User.findOne({ email: email?.toLowerCase(), role: ROLES.ADVISOR });
    if (!advisor) throw new ApiError(404, 'No advisor with this GUC email');
    // ...
    res.status(201).json({ advisor });
  });
  ```
- **Protect every route:** `router.post('/', protect, authorize(ROLES.COORDINATOR), addAdvisor);`
  Also check ownership inside the controller when the rule says "students see only their own".
- **Errors:** `throw new ApiError(status, message)`. The frontend shows `errorMessage(err)` from `api/client.js`.
- **Responses:** JSON objects. Single records: `{ advisor }`. **Every list endpoint:** `{ items, total, page, limit }`,
  accepting `?search=&<filter>=a,b&page=1&limit=20` (use `paging`, `toArray`, `studentSearch` from `utils/query.js`;
  see [UI_GUIDE.md](UI_GUIDE.md) section 4). Never return passwords (the model already hides them).
- **Frontend:** build pages only from `components/ui` + tokens; no hex colours, no new table/button styles.
- **Naming:** camelCase variables/functions, PascalCase components/models, kebab-case URLs (`/advising-students`).
- **Validation rules belong in the backend.** The frontend can also check, but the backend must not trust it.
- **Statuses are computed, never typed in by hand** (workflow status, remaining capacity, credit hours).

---

## 4. Database overview

### The schema lives in Git, not in Atlas
- The Mongoose models in `backend/src/models/` **are** the schema. Atlas only stores data.
- **Nobody edits the schema or test data by hand in Atlas** (no Atlas UI edits, no Compass edits).
- We never "merge databases". A schema change is a **code change**: PR into `main`, then everyone pulls `main`,
  and **one person** (whoever merged it, after announcing it) runs `npm run seed` once for the shared database.
- Test data belongs in the seed files: your module's `backend/src/seed/modules/mXX-*.js`.

| Change you want | How to do it |
|---|---|
| New model used only by your module | New file in `backend/src/models/` (+ export it in `models/index.js`) on **your feature branch**. |
| Add an **optional** field to a shared model (e.g. `User`) | Small **separate PR** (e.g. branch `chore/user-add-field`), announced in the group chat. |
| Rename or remove a field, or make a field **required** | **Team agreement first** (it can break other modules and the seed), then a separate PR. |
| New or changed test data | Your module's seed file `backend/src/seed/modules/mXX-*.js`. Never by hand in Atlas. |
| New enum value (status, role, major...) | Separate PR to `backend/src/constants/enums.js` (and the frontend copy). |

### Collections

| Collection | Owner | Notes |
|---|---|---|
| `users` | M1/M3 (shared) | Every account. `role` = student / advisor / coordinator / admin. Students have a `student` sub-document (studentId, studentType normal/advising, major, semester, GPA, standing, `assignedAdvisor`, `walletBalance`, `workflow`). Advisors have `advisor.inAdvisingSystem`. |
| `advisorassignments` | M5 | Insert-only history of advisor assign/reassign/unassign. |
| `advisormembershiplogs` | M5 | Insert-only log of advisors added/removed. |
| `notifications` | M2 | In-app notifications. |
| `wallettransactions` | M3 | Wallet history with `balanceAfter`. |
| `terms` | M6 | Academic terms and deadlines. |
| `courses` | M6 | Catalogue. `code` is unique; `prerequisites` are codes; `recommendedFor` = [{major, semester}]. |
| `courseofferings` | M7 | Course + term + groups (lecture/tutorial/lab), each with `sessions`, `maxCapacity`, `assignedCount`; `remainingCapacity` is computed. |
| `scheduletemplates` | M8 | Standard schedule for major + semester + group number. |
| `studentschedules` | M8/M9 | One per student per term. |
| `schedulingpreferences` | M8 | Advising student preferences for a term. |
| `academicrecords` | M10 | One row per course attempt (passed/failed/unattended/in_progress). |
| `scheduleactivities` | Sprint 2 | Processing/reopening history with a staff snapshot. |

Important facts:
- **GUC GPA: 0.7 is best and 5.0 is worst.** Probation means GPA **>= 3.70**.
- Student IDs look like `64-12345` (the regex accepts 4 or 5 digits after the dash).
- Staff emails end in `@guc.edu.eg`; student emails end in `@student.guc.edu.eg`. The model enforces this.
- Capacity changes must use **atomic** updates (`$inc` with a condition), never read, add 1, then save.

---

## 5. Git workflow (read carefully: GitHub use is graded)

### Branches
```
main      <- the ONLY shared branch. Everyone's PRs merge here. It is what gets evaluated, so it must always run.
feature/m05-advisor-management   <- one branch per module, created from main
feature/m05-assign-advisor       <- (optional) short-lived branch for one bigger requirement
chore/<what>                     <- small shared-file changes (e.g. chore/user-add-field)
REPORTS   <- weekly Scrum reports only (Scrum Master)
```
We merge feature branches **straight into `main`** through Pull Requests (the course asks for a working
version on `main`; there is no `dev` branch in our flow).

### Daily flow
```bash
git checkout main
git pull origin main                              # 1. get the latest code
git checkout -b feature/m05-advisor-management    # 2. first time only (lowercase "-b" never overwrites)
# ...work...
git status                                        # 3. check what changed
git add backend/src/routes/m05-advisors.routes.js backend/src/controllers/m05-advisors.controller.js
git commit -m "feat(m05): add advisor by GUC email (req 11)"
git push -u origin feature/m05-advisor-management
```
Keep your branch up to date **by merging, not rebasing**:
```bash
git checkout feature/m05-advisor-management
git pull origin main     # merges the latest main into your branch; fix conflicts here, on YOUR branch
```
When a requirement fully works (front end, back end and database), open a **Pull Request into `main`**,
ask one teammate to review, then merge.

### Keeping `main` safe (every merge changes what gets evaluated)
Before you merge a PR into `main`:
1. Merge the latest `main` into your branch first (`git pull origin main`) and fix any conflicts on your branch.
2. `npm run install:all` if `package.json` changed, then `npm run dev`: the API and web app must start without errors.
3. `npm run build --prefix frontend` must succeed.
4. Click through your pages and one other module's page, to make sure you didn't break shared code.
5. A teammate reviews the PR. Never merge half-finished work: an unfinished page stays on your branch.
6. If you merged something that breaks `main`, fix it immediately or revert it with a new PR (never force-push).

### Rules
- **Never** `git push --force`, never `git rebase` on shared branches, never `git switch -C` / `checkout -B`.
- **Never commit `.env`** or `node_modules`.
- Each member needs **3+ meaningful commits per sprint**, and they are cross-checked with the weekly reports. Commit each requirement separately, with a clear message: `feat(m05): filter advising students by advisor and major (req 52)`.
- Stuck with Git? Run `git status` and ask before running anything risky.

---

## 6. Sprint 1 timeline

| Date | What |
|---|---|
| Thu 1 Oct | Weekly report 1 |
| **Sat 3 Oct** | Backend routes for every module done and tested in Postman |
| Tue 6 Oct 11:59pm | Team complaints deadline |
| **Wed 7 Oct** | All PRs merged into `main` (no merges on 9-10 Oct except urgent fixes) |
| Thu 8 Oct | Weekly report 2 |
| **Fri 9 Oct** | Code freeze: fresh clone of `main`, `npm run seed`, test EVERY requirement on one laptop |
| Sat 10 Oct 11:59pm | Sprint 1 deadline |
