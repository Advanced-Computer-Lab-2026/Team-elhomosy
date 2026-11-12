# Module 2: Notifications, Emails & Calendar Sync

Owner: Ammar. Sprint 2 requirements: 114, 115, 116, 117, 118, 119, 120, 121.

## 1. Notification event names (final list, use these)

Every in-app notification has a `type`. Use the constants, never a typed string:

```js
import { createNotification } from '../utils/notify.js';
import { NOTIFICATION_TYPES } from '../constants/enums.js';

try {
  await createNotification({
    userId: student._id,                       // who receives it
    title: 'Slot-change request approved',     // short, sentence case
    message: 'Your CSEN 501 tutorial moved to group 4.',      // one line for the list
    details: 'Longer text shown when the notification is opened (optional).',
    sender: 'Dr. Ahmed Mansour (Advisor)',     // optional, empty = the system
    type: NOTIFICATION_TYPES.SLOT_CHANGE_DECIDED,
    link: '/my-schedule',                      // page that opens from the notification (optional)
  });
} catch (err) {
  console.error('Notification failed:', err.message); // never undo the real action because a notification failed
}
```

Send the notification right after your action succeeds, from your own controller. Req 117 says a student only gets
events about their own type and their own requests, so send it to that student only.

| Constant | Value | Receiver | Sent by (module, req) |
| --- | --- | --- | --- |
| `PASSWORD_CHANGED` | `password_changed` | the user | M2, req 2 |
| **Advisor (req 119)** | | | |
| `ADVISOR_ASSIGNED` | `advisor_assigned` | the advisor | M5, req 14 (already sent) |
| `SLOT_CHANGE_SUBMITTED` | `slot_change_submitted` | the student's assigned advisor | M7, req 40 |
| `SLOT_CHANGE_WITHDRAWN` | `slot_change_withdrawn` | the student's assigned advisor | M7, req 42 |
| **Normal student (req 117)** | | | |
| `SCHEDULE_READY` | `schedule_ready` | the normal student | M8, req 30 (placed in a group) |
| `SWAP_REQUEST_OPEN` | `swap_request_open` | the requesting student | M8, req 35 |
| `SWAP_COMPLETED` | `swap_completed` | both students of the swap | M8, req 37 |
| **Advising student (req 117)** | | | |
| `SCHEDULE_READY_FOR_REVIEW` | `schedule_ready_for_review` | the advising student | M9, req 80 |
| `SLOT_CHANGE_DECIDED` | `slot_change_decided` | the advising student | M5, req 48 (approved or rejected) |
| `SCHEDULE_PROCESSED` | `schedule_processed` | the advising student | M9, req 81 |
| `SCHEDULE_REOPENED` | `schedule_reopened` | the advising student | M9, req 82 (include the reason) |
| `EXTRA_HOURS_DECIDED` | `extra_hours_decided` | the advising student | M8, req 87 |
| `PAYMENT_COMPLETED` | `payment_completed` | the advising student | M3, req 91 |
| `DEFERRED_CHARGE_ADDED` | `deferred_charge_added` | the advising student | M3, req 92 |
| `REFUND_ISSUED` | `refund_issued` | the advising student | M4, req 102 (refund or cancelled deferred charge) |
| `GRADUATION_PLAN_DECIDED` | `graduation_plan_decided` | the advising student | M4, req 113 |
| `EXIT_EXAM_DECIDED` | `exit_exam_decided` | the advising student | M10, req 109 |
| `PROBATION_WARNING` | `probation_warning` | the advising student | M2, req 118 (sent automatically, with an email) |
| **Coordinator (req 120)** | | | |
| `GRADUATION_PLAN_SUBMITTED` | `graduation_plan_submitted` | every coordinator | M10, req 107 |
| `EXIT_EXAM_REQUESTED` | `exit_exam_requested` | every coordinator | M10, req 108 |
| `MANDATORY_REMOVAL_REQUESTED` | `mandatory_removal_requested` | every coordinator | M10, req 64 |
| `EXTRA_HOURS_REQUESTED` | `extra_hours_requested` | every coordinator | M8, req 83 |
| `FINANCIAL_REVERSAL_REQUESTED` | `financial_reversal_requested` | every coordinator | M3/M4, a refund or cancellation that needs action |
| **Advisor and coordinator (req 121)** | | | |
| `ADVISING_DEADLINE_REMINDER` | `advising_deadline_reminder` | advisor of each open schedule + coordinator | M2, req 121 |
| `GENERAL` | `general` | anyone | anything else |

Need a new event? Ask Ammar to add it to `NOTIFICATION_TYPES` (backend `constants/enums.js` and the frontend copy in
`frontend/src/constants/enums.js`). In development, `createNotification` warns in the terminal when a `type` is not in
the list.

### One-line helpers (reqs 117, 119, 120): `services/notificationEvents.js`

For the workflow events below, call the helper instead of writing the notification yourself. Each one builds the full
title/message/details/link, applies req 117 (advising-only events never reach a normal student), sends coordinator
events to every active coordinator, and **never throws** (a failed notification is only logged).

| Helper | Event | Called from |
| --- | --- | --- |
| `notifyScheduleReady(studentId, req.user)` | `SCHEDULE_READY_FOR_REVIEW` | M9 req 80 (wired) |
| `notifyScheduleProcessed(studentId, req.user)` | `SCHEDULE_PROCESSED` (+ re-syncs a connected calendar) | M9 req 81 (wired) |
| `notifyScheduleReopened(studentId, reason, req.user)` | `SCHEDULE_REOPENED` (+ `FINANCIAL_REVERSAL_REQUESTED` to coordinators when the student has paid/deferred extra hours) | M9 req 82 (wired) |
| `notifyDeferredChargeAdded(charge)` | `DEFERRED_CHARGE_ADDED` | M3 req 92 (wired) |
| `notifyReversal(record, req.user)` | `REFUND_ISSUED` (refund or cancelled deferred charge) | M3/M4 req 102 (wired) |
| `notifyExitExamRequested(request, req.user)` | `EXIT_EXAM_REQUESTED` | M10 req 108 (wired) |
| `notifyExitExamDecided(request, req.user)` | `EXIT_EXAM_DECIDED` (student + advisor) | M10 req 109 (wired) |
| `notifyMandatoryRemovalRequested(request, req.user)` | `MANDATORY_REMOVAL_REQUESTED` | M10 req 64 (wired) |
| `notifyGraduationPlanSubmitted(plan, req.user)` | `GRADUATION_PLAN_SUBMITTED` | M10 req 107 (wired) |
| `notifyPaymentCompleted(record)` | `PAYMENT_COMPLETED` | **M3 req 91: add after a successful wallet/gateway payment** |
| `notifyGraduationPlanDecided(plan, req.user)` | `GRADUATION_PLAN_DECIDED` (student only when accepted, + advisor) | **M4 req 113: add after accept/reject** |

Already sent by their modules with `createNotification`: `ADVISOR_ASSIGNED` (M5), `SLOT_CHANGE_SUBMITTED` /
`SLOT_CHANGE_WITHDRAWN` (M7), `SLOT_CHANGE_DECIDED` (M5), `SWAP_REQUEST_OPEN` / `SWAP_COMPLETED` (M8),
`EXTRA_HOURS_REQUESTED` / `EXTRA_HOURS_DECIDED` (M8).

## 2. Calendar sync (req 116)

Normal and Advising Students connect Google Calendar on **Calendar Sync** (`/calendar-sync`) and sync their
**processed** schedule. The backend uses OAuth 2.0: the student signs in on Google's page, and we only store the OAuth
tokens (encrypted). No password is ever asked for or stored.

Each assigned lecture, tutorial and lab session becomes a weekly repeating event from the term's `teachingStart` to its
`teachingEnd`, in `Africa/Cairo` time, with course code and name, slot type and group, time, room and instructor.

| Route | Who | What |
| --- | --- | --- |
| `GET /api/notifications/calendar` | student | connection + processed schedule preview |
| `GET /api/notifications/calendar/google/connect` | student | `{ url }` of Google's consent page |
| `GET /api/notifications/calendar/google/callback` | Google redirect | saves the connection, syncs, redirects to the page |
| `POST /api/notifications/calendar/sync` | student | replaces the synced events with the current schedule |
| `DELETE /api/notifications/calendar` | student | removes the events, revokes access, deletes the tokens |

**Module 9 (process / reopen, reqs 81-82):** after a schedule is processed again you can refresh a connected
student's calendar with `await syncCalendarForStudent(student)` from `services/googleCalendar.js`. It never throws and
does nothing if the student has no calendar connected.

### Setting up the Google OAuth app (once, by whoever runs the demo)
1. https://console.cloud.google.com/ > create a project > **APIs & Services > Library** > enable **Google Calendar API**.
2. **OAuth consent screen**: User type *External*, app name "GUC Scheduling", your email as support/developer contact.
   Scopes: `openid`, `.../auth/userinfo.email`, `.../auth/calendar.events`. Publishing status: *Testing*.
   Under **Test users** add the Google account of every person who will connect a calendar (max 100).
3. **Credentials > Create credentials > OAuth client ID** > *Web application*. Authorized redirect URI:
   `http://localhost:5000/api/notifications/calendar/google/callback`
4. Put the client ID and secret in `backend/.env` (`GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`), keep
   `GOOGLE_REDIRECT_URI` equal to the URI from step 3, restart the backend. Never commit them.

While the app is in *Testing*, Google shows a "Google hasn't verified this app" screen: click **Continue**.

## 3. Probation warning email (req 118)

An active advising student whose `student.academicStanding` is `probation` and whose
`student.consecutiveProbationSemesters` is **2 or more** gets the warning email at their GUC address, plus an in-app
notification. It says that if they do not leave probation in the following semester they may be exposed to
termination from the university.

- Sent automatically: when the server starts and every `PROBATION_CHECK_HOURS` (default 6).
- Once per student per term (`probationwarnings` collection, unique on student + term), so several servers sharing one
  database never send it twice.
- **Probation Warnings** page (`/probation-warnings`, advisors, coordinator, admin): who is on probation and whether
  the email was sent. The coordinator can **Send due warnings** now or **Send again** for one student.
- A module that updates standing at the end of a semester can trigger it immediately:
  `await sendDueProbationWarnings({ studentIds: [student._id] })` from `services/probationWarnings.js`.
- Seed: Youssef Ibrahim (58-10231, 2 semesters) and Hamza Wael (55-30112, 3 semesters) are due, so they get the email
  the first time the server starts after `npm run seed`. Ali Ashraf (1 semester) is not due yet.

To receive the email in a real inbox for the demo, set `SMTP_*` and `EMAIL_REDIRECT_TO` in `backend/.env`
(see `.env.example`). Without SMTP the email is printed in the API terminal.

## 4. Graduation plan page (reqs 114, 115)

Advising students have **Graduation Plan** (`/my-graduation-plan`):
- Req 114: `GET /api/notifications/my-graduation-plan` returns only the student's **Accepted** plan (drafts, submitted
  and rejected plans are never returned), with course names and credit hours per term.
- Req 115: `GET /api/notifications/my-exit-exams` returns the student's exit-exam requests with status and the
  Coordinator's response note (the note is hidden while the request is Pending).
- Seed (section 4 of `seed/modules/m02-notifications.js`): Rana Magdy (55-31940) has an accepted plan and an approved
  exit exam; Malak Hany (58-11420) has a plan under review (so her page correctly shows no plan) and a pending exit exam.

## 5. Advising deadline reminders (req 121)

Before the current term's `advisingDeadline` (Module 6, req 16), every Advisor gets an in-app reminder listing their
advising students whose schedule is still open (not started, draft or ready for student review), and every
Coordinator gets the totals.
- Automatic: `ADVISING_REMINDER_DAYS` (default `7,3,1`) days before the deadline, checked at start-up and every
  `DEADLINE_REMINDER_CHECK_HOURS` (default 6). Once per person per reminder (`deadlinereminders` collection, unique on
  recipient + term + reminder), so restarts and several servers never repeat it.
- **Deadline Reminders** page (`/deadline-reminders`, advisor: own students, coordinator: everyone): the open schedules
  (search + status filter), the deadline, the last reminder you got and the next automatic one. The Coordinator can
  **Remind advisors now** (`POST /api/notifications/deadline-reminders/run`), which is how to demo it before the
  7-day window opens.
