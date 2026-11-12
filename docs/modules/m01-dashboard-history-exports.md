# Module 1 (Sprint 2): Coordinator Dashboard, Activity History & Exports (owner: Youssef Ayman)

Sprint 2 · reqs 122-127 · backend in `/api/auth` (routes/m01-auth.routes.js) · frontend in `src/modules/m01-auth/`

> A requirement only scores if it works end to end: page + API + database. No partial marks.

## 1. Requirements

| Req | Who | What | Page | API |
|---|---|---|---|---|
| **122** | Coordinator | Pending-work dashboard: every student's workflow status, blocking step and requests awaiting action, grouped by student type, request type and Advisor | `/pending-work` | `GET /api/auth/pending-work` |
| **123** | Coordinator / Admin | View the automatically recorded schedule processing / reopening history | `/activity-history`, student details card | `GET /api/auth/activity-history` |
| **124** | Coordinator / Admin | Filter the history by action type and date range | `/activity-history` | `?action=&from=&to=` |
| **125** | Coordinator / Admin | Search the history by student ID or staff name / GUC email | `/activity-history` | `?search=` |
| **126** | Coordinator / Admin | Export the displayed history | Export CSV button (history page + student card) | `GET /api/auth/activity-history/export` |
| **127** | Coordinator / Admin | Export filtered extra-hours financial records | `/exports/financial-records` | `GET /api/auth/financial-records/export` (+ `/preview`) |

## 2. Activity history (123-126)

- Model: `models/ScheduleActivity.js` (the Sprint 2 "ActivityLog"). **Insert-only**: never update or delete rows.
- Write entries ONLY with `logActivity()` from `utils/activity.js` (Module 9 calls it when it processes or reopens a schedule):

```js
import { logActivity } from '../utils/activity.js';
await logActivity({ student, action: 'processed', scheduleVersion: schedule.version, performedBy: req.user });
await logActivity({ student, action: 'reopened', scheduleVersion: schedule.version, performedBy: req.user, reason });
```

- Each entry keeps a **snapshot** of the staff member (name, email, role) and the student ID, so the history stays correct
  after an advisor is removed (req 12).
- A reopening needs a reason (checked by both `logActivity()` and the model).
- The list and the export share one filter builder, so the CSV always holds exactly what the page shows (every page of it).

## 3. Pending-work dashboard (122)

- **Statuses are read, never written.** Workflow status and blocking step come from `User.student.workflow`, which the
  other modules derive from completed actions. An advising student with no status yet is shown as "Not Started".
- **Requests awaiting action** are counted live from each collection:

| Type | Collection | Open when | Waiting on |
|---|---|---|---|
| Group swap (normal) | SwapRequest | `status: 'Open'` | Another student |
| Slot change | SlotChangeRequest | `status: 'pending'` | Advisor / Coordinator |
| Mandatory-course removal | MandatoryRemovalRequest | `status: 'Pending'` | Coordinator |
| Extra hours approval | ExtraHoursRequest | `status: 'pending'` | Coordinator |
| Extra hours settlement | ExtraHoursRequest | `approved` + `settlementStatus: 'Awaiting Payment Choice'` | Student |
| Exit exam | ExitExamRequest | `status: 'Pending'` | Coordinator |
| Graduation plan | GraduationPlan | `status: 'Submitted'` | Coordinator |

- Filters: `search`, `studentType`, `status`, `advisor` (an id, or `none`), `requestType`, `attention` (`blocked`, `pending`).
  The group cards on the page are clickable and set these filters.
- Students who need attention come first (most open requests, then blocked).

## 4. Exports (126, 127)

- CSV writer: `services/m01-csv.js`. UTF-8 BOM (Excel shows Arabic names correctly), RFC 4180 quoting, CRLF lines,
  dates in Cairo time, and a formula-injection guard (cells starting with `= + - @` get a leading `'`).
- At most 10,000 rows per file; a bigger export answers 400 and asks to narrow the filters.
- Req 127 uses the **same** search and filters as Module 4's Financial Records page (reqs 99, 100): student ID / name /
  email, request ID or reference, transaction or deferred-charge reference, `status`, `settlementOption`, `date`.
  If Module 4 changes its filters, change `financialFilter()` in `controllers/m01-exports.controller.js` too.

## 5. How to test

```bash
cd backend; npm run token -- coordinator@guc.edu.eg     # Authorization: Bearer <token>
GET  /api/auth/pending-work?attention=pending
GET  /api/auth/activity-history?action=reopened&search=58-
GET  /api/auth/activity-history/export?action=reopened   # downloads activity-history-<date>.csv
GET  /api/auth/financial-records/export?status=paid      # downloads financial-records-<date>.csv
```

In the browser, as the Coordinator: Pending Work, Activity History (Export CSV) and Export Records in the sidebar.
The Administrator sees Activity History and Export Records (the dashboard is the Coordinator's only).
