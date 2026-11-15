# CLAUDE.md: Team-elhomosy (GUC ACL Winter 2026)

Project brief for Claude Code sessions of every team member. Read `docs/TEAM_GUIDE.md` and `docs/UI_GUIDE.md` too.

## Project
- Course: GUC Advanced Computer Lab (CSEN 704 / DMET 706), Winter 2026. ~10 members, 1 Scrum Master.
- "University Schedule Management System": replaces paper-based advising at GUC.
- Stack: MongoDB Atlas + Mongoose 8, Express 5, React 19 + Vite, React Router 7, Node. Backend is ES modules.
- Roles (DB `User.role`): `student` | `advisor` | `coordinator` | `admin`. Students have `student.studentType`
  `normal` (group schedule from a template, can swap whole groups) or `advising` (Advisor builds the schedule:
  Draft -> Ready for Student Review -> Processed).

## Source of truth (docs/)
- `University Scheduling System Requirements.xlsx`: OFFICIAL. Sheets: Functional Requirements (128 reqs), Non-functional
  (UI/UX rubric), MET and DMET Curriculum, Evaluation DB (data that must be in MongoDB at evaluation).
- `ACL Course Information.pdf`: grading, deadlines, Git rules, README rubric.
- `Sprint 1 Plan Modules, Requirements & Marks.pdf`: Sprint 1 split into 10 modules.
- Never modify or delete these three files. If code or instructions contradict them, say so.

## Grading rules that affect code
- A requirement scores ONLY if it works end to end (frontend + backend + database). No partial marks.
- Evaluation: fresh clone of `main` on ONE laptop, pre-seeded DB, no code or DB edits allowed.
- Each member needs 3+ meaningful commits per sprint. Sprint 1: 46 reqs / 121 marks, due Sat 10 Oct 2026 23:59.

## Sprint 1 modules (one owner each)
1 Auth + App Shell (1, 3) | 2 Email, OTP & Notifications (2, 5, 13) | 3 Profile, Accounts & Wallet (4, 10, 15, 89) |
4 Student Directory (6-9) | 5 Advisor Management (11, 12, 14, 50-53) | 6 Terms & Catalogue + seed (16-21, 128) |
7 Course Offerings (22, 23, 25-27) | 8 Templates & Preferences (28-30, 34, 57, 58) | 9 Schedule Viewing (31-33, 49) |
10 Academic History & Transcripts (54-56, 61)

## Domain facts
- Staff emails end `@guc.edu.eg`, students `@student.guc.edu.eg` (the User model enforces it). IDs like `64-12345`.
- GUC GPA is reversed: 0.7 best, 5.0 worst. Probation = GPA >= 3.70.
- Workflow statuses are DERIVED from completed actions, never picked in a form. Use `constants/enums.js`.
- Curriculum: "2 hours = 1 session", so a group can meet several times a week (`CourseOffering.groups[].sessions[]`).
- Capacity changes must be atomic (`$inc` with a condition), never read-modify-save.

## Folder structure
```
backend/src/  config/ (env.js, db.js) · constants/enums.js · models/ (ALL shared Mongoose models)
              middleware/auth.js (protect, authorize, requireStudentType, requireActiveAdvisor), error.js
              utils/ (ApiError, asyncHandler, token, email=sendEmail, notify=createNotification, query=studentSearch/toArray/paging)
              routes/mXX-*.routes.js (one per module, already mounted in routes/index.js) · controllers/ · services/
              seed/index.js + data/ (users, courses from the curriculum, terms) + modules/mXX-*.js
backend/scripts/devToken.js
frontend/src/ api/client.js (axios) · context/AuthContext · components/ui/ (SHARED UI LIBRARY) · styles/ (tokens, components)
              hooks/ (useUrlFilters...) · config/navigation.js (sidebar) + statusTones.js · examples/
              modules/mXX-*/ routes.jsx + pages/ + components/ (collected by modules/registry.js)
```

## Edit only your module's files
- Backend: `routes/mXX-*.routes.js`, `controllers/mXX-*.controller.js`, `seed/modules/mXX-*.js`, new models for your module.
- Frontend: `src/modules/mXX-*/**`. Do NOT edit `App.jsx`, `routes/index.js`, `seed/index.js`, `registry.js`.
- Shared files (models, `enums.js`, `utils/`, `components/ui/`, `styles/`, `config/navigation.js`) change only in a
  small separate PR (e.g. `chore/user-add-field`) announced to the team.

## Coding conventions (from docs/TEAM_GUIDE.md)
- Backend: route -> controller -> model. Wrap controllers in `asyncHandler`, throw `new ApiError(status, msg)`.
- Protect every route: `router.post('/', protect, authorize(ROLES.COORDINATOR), handler)`; check ownership in the
  controller when a rule says "students see only their own". Validation lives in the backend.
- Responses: single record `{ advisor }`; every list `{ items, total, page, limit }` accepting
  `?search=&<filter>=a,b&page=&limit=` (use `paging`, `toArray`, `studentSearch`).
- Use enums from `constants/enums.js`, never raw strings. camelCase vars, PascalCase components/models, kebab-case URLs.
- Frontend: build pages ONLY from `components/ui` (PageHeader first; lists = SearchBar -> FilterBar -> DataTable ->
  Pagination with `useUrlFilters`). Tokens only (`var(--primary)`), no hex colours. Statuses via `<StatusBadge>`.
  Deletes via `<ConfirmDialog>`, success via `useToast()`, errors via `<Alert>` + `errorMessage(err)`.
- Pages are registered in the module's `routes.jsx` (`path`, `element`, `roles`, `public`); sidebar links live in
  `config/navigation.js` and must match those paths. Roles in routes: `student|advisor|coordinator|admin|normal_student|advising_student`.
- UI rulebook: before creating, changing or reviewing any frontend page or component, follow the `guc-ui` skill
  (`.claude/skills/guc-ui/SKILL.md`): no AI-slop tells, the four states, copy rules, the design-brief template.

## Database rules (ONE shared database)
- One Atlas cluster `acl-cluster`, one login `acl_team`, one database `acl_team` for the whole team. Everyone uses the
  identical `MONGO_URI` in `backend/.env`. `acl_eval` is only for evaluation (Scrum Master seeds it once on code-freeze day).
- The schema lives in the Mongoose models in Git, not in Atlas. Never edit schema or data by hand in Atlas.
  Test data goes in `backend/src/seed/modules/mXX-*.js`.
- `npm run seed` WIPES the shared database for everyone. Never run it without the user confirming the team was told.
  It prompts for the database name; do not pass `--yes` unless the user explicitly asks.
- Adding an optional field to a shared model = separate PR; renaming/removing/making required = team agreement first.

## Secrets (strict)
- NEVER print, cat, echo, log or commit `backend/.env`, `MONGO_URI`, passwords or `JWT_SECRET`. Mask if needed:
  `mongodb+srv://acl_team:****@...`. Never write a real password into any file or chat; use `<password>` placeholders.
- AI chat logs are submitted to the course: never ask the user to paste credentials.

## Run / seed / test
```bash
npm run install:all                 # root + backend + frontend
cp backend/.env.example backend/.env   # then set MONGO_URI (team link) and JWT_SECRET
npm run seed                        # ONLY after announcing it (wipes the shared DB)
npm run dev                         # API http://localhost:5000/api, web http://localhost:5173
npm run build --prefix frontend     # production build check
cd backend; npm run token -- coordinator@guc.edu.eg   # dev JWT for Postman: Authorization: Bearer <token>
```
- Health: `GET /api/health`; module ping: `GET /api/<mount>/_ping` (e.g. `/api/advisors/_ping`).
- Seeded accounts (password `SEED_PASSWORD`, default `Password123!`): admin@guc.edu.eg, coordinator@guc.edu.eg,
  ahmed.mansour@guc.edu.eg (advisor), youssef.ibrahim@student.guc.edu.eg (advising), omar.khalil@student.guc.edu.eg (normal).
- Dev UI gallery: `/ui-gallery` (dev only). The frontend needs `GET /api/auth/me` (Module 1) to show signed-in pages.

## Git rules (course rules; GitHub use is graded)
- Branches: `main` is the ONLY shared branch (no `dev`); it is what gets evaluated, so it must always run.
  Work on `feature/mXX-<name>` (or `chore/<what>`) created from `main`.
- Merge via Pull Requests into `main`, only when the feature fully works; before merging, `git pull origin main` into the
  branch, check `npm run dev` starts and `npm run build --prefix frontend` passes. Update branches by merging, never rebasing.
- NEVER `git push --force`, never rebase shared branches, never `git switch -C` / `git checkout -B`.
- Commit messages: `feat(m05): add advisor by GUC email (req 11)`. Never commit `.env`, `node_modules`, `dist`.
- Claude: do not run git commands that change state (add/commit/push/checkout/merge/reset...) unless the user asks;
  prefer giving the user the commands. Read-only git (`status`, `log`, `diff`, `branch -a`) is fine.
