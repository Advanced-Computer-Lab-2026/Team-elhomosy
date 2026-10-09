# Module 4: Student Directory (reqs 6, 7, 8, 9)

Coordinator and Administrator. One page for **every** GUC student, Normal and Advising. The coordinator's former
"Advising Students" page is merged into it (see Module 5, decision D10). Advisors keep `/advising-students` (reqs 50-53).

## Backend (`/api/students`, coordinator + admin only)
| Req | Endpoint | Notes |
|---|---|---|
| 6, 7, 8 | `GET /api/students?search=&type=&advisor=&major=&semester=&standing=&status=&blockingStep=&active=&reason=&pendingType=&page=&limit=` | `{ items, total, page, limit }`. Values in one filter = OR, different filters = AND. `advisor=none` = unassigned advising students; `status=none` / `blockingStep=none` = not set yet. |
| 8 | `GET /api/students/filter-options` | `{ advisors, blockingSteps, semesters }` for the filter chips (from the data). |
| 9 | `GET /api/students/:id` | `{ student, advisorHistory }` (history only for advising students). |

Student shape (shared with Module 5): `backend/src/services/students.js`. Workflow status, blocking step and last
update are read from `student.workflow`, which the workflow actions set (never typed into a form).

## Frontend
- `/students` (`pages/StudentsPage.jsx`): SearchBar → FilterBar → DataTable → Pagination with `useUrlFilters`.
  Columns: student (name + GUC email), ID, type (**Normal / Advising** tag, plus "Deactivated" when the account is off),
  major · semester, assigned advisor (advising only), workflow status + last update, blocking step, and
  Assign / Reassign (coordinator, advising rows only, req 14 from Module 5).
- `/students/:id` (`pages/StudentDetailsPage.jsx` → `components/StudentDetailsView.jsx`, also used by Module 5):
  scheduling / advising card, student card, **Weekly schedule** (req 31, `components/StudentScheduleCard.jsx`) and
  advisor history (advising students). Administrators only read.

## Evaluation checklist
1. Coordinator → Students: 21 seeded students, both tags visible, nothing scrolls sideways at 1366px.
2. Search `64-10045`, `ali`, `ali.ashraf@student.guc.edu.eg` → Ali Ashraf.
3. Each filter (type, advisor incl. Unassigned, major, semester, standing, status, blocking step, account status) narrows the list; Clear filters resets.
4. Open a normal student → weekly schedule shown. Open an advising student → "Schedule not uploaded yet".
5. Admin: same list and details, no Assign / Reassign buttons. Advisor: `/api/students` returns 403.
