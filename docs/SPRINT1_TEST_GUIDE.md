# Sprint 1 test guide (shared database `acl_team`, seeded 10 Oct 2026)

Every account uses the password **`Password123!`**. Start the app with `npm run dev` (web: http://localhost:5173).
After logging in, every account lands on its own dashboard.

## Accounts

| Role | Email | Why use it |
|---|---|---|
| Administrator | `admin@guc.edu.eg` | Terms, catalogue, CSV import, offerings, user accounts, student list (read-only) |
| Coordinator | `coordinator@guc.edu.eg` | Students, advisors, templates, student groups |
| Advisor (the one used for testing) | `ahmed.mansour@guc.edu.eg` | Youssef Ibrahim, Malak Hany, Mostafa Gamal and the test students below are his |
| Other advisors in the system | `mariam.khaled@`, `omar.sherif@`, `heba.youssef@`, `karim.adel@guc.edu.eg` | |
| Advisor NOT in the system | `laila.samir@guc.edu.eg` | Use for "add advisor" (req 11) |
| Advisor NOT in the system, **deactivated** | `tarek.nabil@guc.edu.eg` | Cannot log in; adding him fails (deactivated) |
| Advising student (probation, has wallet, no preferences) | `youssef.ibrahim@student.guc.edu.eg` | Academic history, wallet, first preference submission |
| Advising student (has preferences, wallet) | `malak.hany@student.guc.edu.eg` | |
| Advising student (**processed schedule**, preferences) | `seif.abdelrahman@student.guc.edu.eg` | Advising student who already has a schedule |
| Advising student **without an advisor** | `nada.essam@student.guc.edu.eg` (enrollment-inactive) | Assign advisor (req 14) |
| Advising student (complete valid draft, ready to mark ready) | `mostafa.gamal@student.guc.edu.eg` | Draft with every group chosen, no issues |
| Normal student (7CS1, has swap destinations) | `omar.khalil@student.guc.edu.eg` | Schedule, courses, swap groups |
| Normal student (DMET) | `habiba.walid@student.guc.edu.eg` | |
| Normal students in **no group** (13 of them) | e.g. `youssef.magdy@student.guc.edu.eg`, `laila.hassan@student.guc.edu.eg` | Assign to a group (req 30) |
| Normal student, **deactivated** | `karim.fathy@student.guc.edu.eg` | Cannot log in; reactivate (req 10) |
| Real GUC email (OTP demo) | `habiba.aligalal@student.guc.edu.eg` | Receives the reset code for real (if SMTP is set in `.env`) |

What is seeded: 1 admin, 1 coordinator, 7 advisors (5 in the system), advising and normal students, all 76 CS/DMET courses incl.
10 electives, the current term (Winter 2026/2027, advising and swap deadlines 15 Dec 2026) plus three future terms (Spring and
Summer 2026/2027, Winter 2027/2028) with published offerings and a few unpublished drafts (MATH 301, CSEN 503 this term), study-group
templates, schedules, academic records, preference sets, wallet transactions, advisor history and notifications.
Every seeded schedule passes the same validation the pages use, and every request follows the rules the app enforces.

### Test students (all advising students, password above, email = `first.last@student.guc.edu.eg`)
| Student (id) | Advisor | What to test |
|---|---|---|
| Laila Hosny (58-30101) | Dr. Ahmed Mansour | **No schedule at all**: create the draft (req 62); bachelor-project eligible, no mandatory courses |
| Dina Wahdan (55-30102) | Dr. Ahmed Mansour | Semester 8, valid draft, **no graduation plan yet**: build one (reqs 103-107) |
| Jomana Reda (55-30108) | Dr. Ahmed Mansour | Semester 8 with a **submitted, valid graduation plan**: the Coordinator accepts or rejects it (reqs 107, 110) |
| Farah Nasser (55-30103) | Dr. Mariam Khaled | Valid draft (22 of 24 h): ask for 2 extra hours for DMET 501 (req 83) |
| Zeina Ashour (55-30104) | Dr. Karim Adel | Valid draft (22 of 24 h): ask for 2 extra hours for CSEN 704 (req 83) |
| Hagar Samy (55-30105) | Dr. Heba Youssef | Valid draft (22 of 24 h): ask for 2 extra hours for CSEN 703 (req 83) |
| Malek Fawzy (55-30106) | Dr. Ahmed Mansour | Ready schedule + **approved, unpaid** extra hours EH-0030: Process is blocked (req 81) |
| Rawan Lotfy (58-30107) | Dr. Ahmed Mansour | Ready schedule + **pending slot-change request**: Process is blocked (req 81) |
| Yara Mohsen (58-16871) | Dr. Ahmed Mansour | Failed mandatory CSEN 301 is offered this term: the Review step reports it as missing (req 63) |

CSEN 605 tutorial 1 is full (2 of 2 seats, held by Farah and Zeina); tutorials 2 and 3 have free seats.

## Requirements

### Module 1: Auth (reqs 1, 3)
- **1 Log in:** log in with each account above. Also try: empty fields, `abc` (bad format), `x@gmail.com` (not GUC),
  `nobody@guc.edu.eg` (no account), a wrong password (Caps Lock hint), `karim.fathy@...` (deactivated). Each shows a specific
  red message on the right field. Watch the ID card: it fills the name as you type, and after "@" shows the real major / role.
- **3 Log out:** sidebar bottom-left button → back to the login page. Log in as another account → its own dashboard.

### Module 2: Email, OTP & notifications (reqs 2, 5, 13)
- **2 Reset password:** "Forgot password?" → `habiba.aligalal@student.guc.edu.eg` → code arrives by email → new password →
  log in with it. (Without SMTP in `.env` the code is printed in the API terminal.)
- **5 Notifications:** any account → Notifications: open one (pop-up), mark one read, "Mark all as read"; the unread count updates.
- **13 Advisor emails:** coordinator adds `laila.samir@guc.edu.eg` (req 11) and removes an advisor (req 12) → an email is sent to them.

### Module 3: Profile, accounts & wallet (reqs 4, 10, 15, 89)
- **4 Profile:** My Profile for each role: name, email, role; students also ID, type, major, semester, standing, advisor, schedule status.
- **10 Activate / deactivate:** admin → User Accounts → reactivate `karim.fathy@...` → he can log in; deactivate him again → login refused.
  His academic and schedule data stays.
- **15 My advisor:** `youssef.ibrahim@...` → My Profile shows Dr. Ahmed Mansour and his email.
- **89 Wallet:** `youssef.ibrahim@...` → Wallet: balance + credits/debits with amount, date, reference, balance after.
  `ali.ashraf@...` shows the empty wallet.

### Module 4: Student directory (reqs 6, 7, 8, 9) — coordinator or admin → Students
- **6** All students with a **Normal / Advising** tag, email, ID, major·semester, advisor (advising only), workflow status, blocking step, last update.
- **7** Search `64-10045`, `ali`, `ali.ashraf@student.guc.edu.eg`.
- **8** Filters: student type, advisor (incl. Unassigned), major, semester, academic standing (Probation), workflow status,
  blocking step, account status (Deactivated → Karim Fathy). Combine two, then "Clear filters".
- **9** Click a row → details: for Omar Khalil the weekly schedule shows; for Youssef Ibrahim "Schedule not uploaded yet".

### Module 5: Advisor management (reqs 11, 12, 14, 50-53)
- **11** Coordinator → Advisors → Add advisor → `laila.samir@guc.edu.eg` → her name shows → confirm.
  Try `tarek.nabil@...` (deactivated), `x@gmail.com`, an existing advisor → clear errors.
- **12** Remove advisor by email (e.g. `karim.adel@guc.edu.eg`) → warning about their students → they become unassigned.
- **14** Coordinator → Students → filter Advisor: Unassigned → Assign (Nada Essam); Reassign someone → the details page shows the advisor history.
- **50-53** `ahmed.mansour@...` → Advising Students: all 10 advising students; search; filters (Advisor → Me, major,
  advising reason, schedule status, pending request); open a student → advising details, schedule, advisor history.

### Module 6: Terms & catalogue (reqs 16-21, 128) — admin
- **16/17** Academic Terms: create a term with all 6 dates; edit Winter 2026/2027's dates.
- **18-21** Course Catalogue: create, view details, edit, delete a course; filter electives (10).
- **128** Import courses from a CSV: a file with a bad row shows row-level errors; a valid file creates new codes and updates existing ones.

### Module 7: Course offerings (reqs 22, 23, 25, 26, 27) — admin → Course Offerings
- **22** New offering with instructors, eligible groups and lecture/tutorial/lab groups (day, time, room, capacity).
- **23** Pick the term → open an offering → all its groups.
- **25/26** Edit / delete an offering or one group.
- **27** Publish a draft (MATH 301 or CSEN 503); unpublishing an offering used by a processed schedule is blocked.

### Module 8: Templates, groups, swaps, preferences (reqs 28, 29, 30, 34, 57, 58) — coordinator unless stated
- **28/29** Schedule Templates: create a template (major, semester, group), pick groups on the grid; edit one.
- **30** Student Groups: assign a no-group student (e.g. Youssef Magdy) to a group → he now has a processed schedule.
- **34** `omar.khalil@...` → Swap Groups: 7CS2 and 7CS3 with full weekly schedules; mark as desired (blocked after the swap deadline).
- **57** `youssef.ibrahim@...` → Preferences: submit for the first time; `malak.hany@...` updates hers.
- **58** Advisor/coordinator → open Malak Hany → Preferences: ranked list + last update time.

### Module 9: Schedule viewing (reqs 31, 32, 33, 49)
- **31** `omar.khalil@...` → My Schedule (weekly grid with course names, rooms, days off). `seif.abdelrahman@...` → his processed
  advising schedule. Staff see schedules on student details.
- **32** Registered Courses: courses, credit hours, total. `youssef.ibrahim@...` sees his 5 current courses (24 hours).
- **33** Open a course: lecture/tutorial/lab groups with day, time, room, instructors. For Youssef: "Schedule not uploaded yet".
- **49** `omar.khalil@...` → My Schedule → Print / Download PDF.

### Module 10: Academic history (reqs 54, 55, 56, 61)
- **54** `youssef.ibrahim@...` → Academic History: completed (grades), current, remaining (credit hours, prerequisites, season).
  Advisor/coordinator: open any advising student → Academic history.
- **55** Transcript tab → pick an academic year → Winter, Spring, Summer and makeups.
- **56** Download the transcript PDF.
- **61** Advisor/coordinator → a student's academic history → mandatory-course candidates (failed and unattended courses).

## Reseeding
`npm run seed` wipes `acl_team` for everyone: announce it first. `npm run seed:notifications --prefix backend` only adds
notifications to accounts that have none.
