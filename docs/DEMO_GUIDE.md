# Demo guide (Sprint 2 evaluation)

Order: by requirement number. Every account and record named here exists right after `npm run seed` (see `SEED_ACCOUNTS.md` for the full list).
Password for all accounts: `SEED_PASSWORD` (default `Password123!`). Check the data first with `npm run seed:verify` (read-only).

**Short names used below**
- **COO** = `coordinator@guc.edu.eg` (Dr. Salma Farouk) · **ADM** = `admin@guc.edu.eg` · **Mansour / Mariam / Omar / Heba / Karim** = `<first>.<last>@guc.edu.eg` of the advisors.
- Students: `<first>.<last>@student.guc.edu.eg`.
- "Negative demo" = something the system must refuse.

**Do not run `npm run seed:demo` before the evaluation**: it adds 54 extra users whose GPA does not match their grades and who have no notifications.
**Reset between rehearsals**: re-run `npm run seed` (wipes the database: tell the team first).

---

## Accounts and profile (reqs 1-15)

| Req | Log in as | Where / what to do | Expected |
|---|---|---|---|
| 1 | any; then `tarek.nabil@guc.edu.eg`, `karim.fathy@student...`, `mazen.khaled@student...` | Login page | active accounts log in; the 3 deactivated ones are refused (negative demo) |
| 2 | any student (`omar.khalil`) | Login → Forgot password | an OTP email; with `EMAIL_REDIRECT_TO` set it arrives in the demo inbox (subject shows the real recipient) |
| 3 | any | Sidebar bottom → log out | back to the login page |
| 4 | each role | Profile | own name, email, role (students: ID, type, major, semester, standing, advisor, schedule status) |
| 5 | `youssef.ibrahim` | Bell | read and unread notifications; mark one as read, mark all |
| 6 | COO or ADM | People → All students | 50 students, with workflow status, blocking step, last update (5 normal + advising statuses appear) |
| 7 | COO | All students → search `55-27614` / `Hamza` / `hamza.wael@student.guc.edu.eg` | one student |
| 8 | COO | Filters: type, advisor, major, semester, standing, status, blocking step, account status | filters work alone and together |
| 9 | COO | click a row | student details |
| 10 | ADM | User accounts → toggle `Karim Fathy` | deactivated / active; history kept |
| 11 | COO | People → Advisors → Add advisor → `laila.samir@guc.edu.eg` | her full name appears; she is added (she was removed earlier) |
| 12 | COO | Advisors → Remove advisor → `laila.samir@guc.edu.eg` | removed; **Records → Activity history** still shows her 4 past actions (negative: history is not deleted) |
| 13 | (Laila) with `EMAIL_REDIRECT_TO` | after 11 / 12 | email for "added to / removed from the advising system" |
| 14 | COO | Advising students → `Nada Essam` (no advisor) → Assign → Dr. Heba Youssef; then reassign any student | assignment kept; the reassigned student keeps schedule, requests, plan, advisor history |
| 15 | `youssef.ibrahim` | Profile / home | advisor Dr. Ahmed Mansour + email |

## Terms, catalogue, offerings (reqs 16-27, 128)

| Req | Log in as | Where / what to do | Expected |
|---|---|---|---|
| 16 | ADM | Term setup → Terms → New | all dates (term, teaching, advising deadline, swap deadline) |
| 17 | ADM | edit `Winter 2026/2027` | dates saved. Current term: advising deadline = run day + 14, swap deadline = run day + 10. **"Blocked after the deadline" demo**: Admin sets the current term's advising / swap deadline to yesterday (live edit), then a student's swap request (35) or slot-change request (40) or preference update (57) is refused; set it back afterwards |
| 18-20 | ADM | Course catalogue: create, view, edit | `Spring 2025/2026` and `Winter 2027/2028` terms exist for offerings |
| 21 | ADM | delete `CSEN 1130` (no offering anywhere) | deleted. Negative: try `CSEN 301` (has offerings) → refused |
| 22, 23 | ADM | Offerings → `Winter 2026/2027` → `CSEN 701` | lecture / tutorial / lab groups with day, time, room, capacity, assigned, remaining |
| 24 | ADM | Offerings → Duplicate → source **Spring 2025/2026** → target **Spring 2027/2028** | 4 offerings copied as unpublished drafts; **CSEN 202 is skipped** (already there); a **room / instructor conflict is flagged** for MATH 203 (Sat 08:15, H1, Dr. Rasha Hosny); no students or counts copied |
| 25 | ADM | `CSEN 701` tutorial 1 (4 students) → capacity 2 | refused (below assigned); capacity 6 works |
| 26 | ADM | delete `CSEN 701` tutorial 7 (empty) works; tutorial 1 (4 students) is refused | |
| 27 | ADM | publish `MATH 301` (unpublished) works; unpublish `CSEN 501` (Seif's processed schedule uses it) is refused | |
| 128 | ADM | Course catalogue → Import → `docs/sample_import.csv` | 4 rows (3 new + `CSEN 1082` updated) imported, no duplicates |
|  | ADM | Import → `docs/sample_import_invalid.csv` | row-level errors (row 3 no code, 4 bad hours, 5 bad type, 6 bad season, 7 semester 11, 9 duplicate code); **nothing imported** |

## Normal students: templates and swaps (reqs 28-39, 49)

Study groups: `7CS1/7CS2/7CS3`, `7DMET1/2/3`, `5CS1/5CS2` (+ `5CS3` draft), `5DMET1`, `3CS1`, `3DMET1`.

| Req | Log in as | Where / what to do | Expected |
|---|---|---|---|
| 28, 29 | COO | Normal scheduling → Templates → New / edit `5CS3` (draft) | create / update; published templates are clash-free |
| 30 | COO | Study groups → `Hassan Tarek` (CS 5, no group) → assign `5CS1` | processed schedule built from the template; status "Schedule Assigned" |
| 31 | `omar.khalil` (normal), `jana.tamer` (advising, review-ready), `malek.fawzy`; advisor `omar.sherif`; COO; ADM | My schedule → Weekly schedule | normal: own processed schedule; advising: only after "Ready for Student Review"; staff see drafts too; ADM read-only; days off shown |
| 32, 33 | `omar.khalil` | Registered courses → click a course | credit hours, total, lecture / tutorial / lab details |
| 34 | `omar.khalil` (7CS1, no request) | Swap → eligible groups | only groups with the **exact same course set** (7CS2, 7CS3); not DMET groups |
| 35 | `omar.khalil` | submit a swap asking for `7CS2` | one active request only (a second is refused) |
| 36 | `salma.adel` (7CS2) | Swap → open requests I can complete | the request of someone in 7CS1 (Ziad Hisham has asked 7CS2, 7CS3), **identity hidden**; she has asked 7CS1 (two-way match) |
| 37 | `salma.adel` | complete it | the two schedules exchange group and every slot, both become "Swap Completed"; a second completion is refused |
| 38 | `ziad.hisham`, `adham.reda`, `yassin.emad`, `mennatallah.ayman` | My swap requests | Open, **Completed** (Adham Reda 5CS2 → 5CS1, with Lina Sameh), **Withdrawn**, **Expired** (Mennatallah, Spring 2025/2026) |
| 39 | `ziad.hisham` | withdraw the open request | works; a completed / expired / withdrawn one cannot be withdrawn |
| 49 | `omar.khalil`, `seif.abdelrahman` | schedule → Download / Print | processed schedule file |

## Advising: schedules, requests, statuses (reqs 40-48, 57-82)

Statuses you can show (derived by the app from the records): Not Started (Laila Hosny, Jomana Reda, Tarek Nabil, Youmna Adel, Yara Mohsen, …), **Draft** (Nadine Farouk, Dina Wahdan, Rana Magdy, Mostafa Gamal, Farida Mostafa), **Ready for Student Review** (Farah Nasser), **Change Request Pending** (Youssef Ibrahim, Malak Hany, Ali Ashraf, Rawan Lotfy), **Pending Approval** (Zeina Ashour, Hagar Samy), **Awaiting Payment Choice** (Malek Fawzy, Jana Tamer), **Deferred to Next Installment** (Hana Gaber), **Ready to Process** (Lujain Hamed), **Processed** (Seif Abdelrahman), **Reopened** (Hamza Wael, v2, reason in the history).
(The review-phase statuses follow the requests behind them; nothing is typed in.)

| Req | Log in as | Where / what to do | Expected |
|---|---|---|---|
| 40 | `jana.tamer` | Weekly schedule → click a class → ask for a change + note | allowed only while Ready for Student Review and before the deadline |
| 41 | `youssef.ibrahim` | Pending requests / Past requests | Pending (CSEN 701 tutorial), Rejected (CSEN 703 lecture) with the advisor's note |
| 42 | `youssef.ibrahim` | Withdraw the pending one | works; the rejected one cannot be withdrawn |
| 43 | `ahmed.mansour` then COO | Requests → Slot changes | Mansour: his students' requests; COO: all (also Ali Ashraf's, Jana's, Rawan's) |
| 44, 45 | Mansour / COO | search `58-10231`, `CSEN 701`; filter status / advisor / course / date | |
| 46, 47 | `ahmed.mansour` | open Youssef's request | current slot vs alternatives, remaining seats (`CSEN 701` tutorial 1 is **full**, 2 is **full**, 3 has 1 seat), clashes |
| 48 | `ahmed.mansour` | approve with a free tutorial / reject with a note | seat counts change atomically; the schedule stays Ready until all requests are resolved. Negative: approving into a full group is refused |
| 50-53 | any advisor | Advising students | all advising students (also other advisors'), search, filters (advisor, major, reason, status, pending type), "my students", open any student |
| 54-56 | `rana.magdy`; advisor `karim.adel` | Academic history; Transcript tab; PDF | completed / current / remaining, GPA, hours; years with Winter, Spring, first and second makeups |
| 57 | `seif.abdelrahman` (has preferences) / `omar...` none | Preferences | ranked preferences saved before the deadline |
| 58 | advisor | open Jana / Malak / Seif's schedule | latest preferences + priority order; a student with none (Farida) still gets a schedule |
| 59 | COO / ADM / advisor | student details | reason, allowance (34/30/28/24; probation 26/23/21/18: Ali Ashraf 26, Yara Mohsen 21, Hamza Wael 18), schedule status, bachelor eligibility: `Jana Tamer` "Eligible (1 failed semester 1-6 course)", `Jomana Reda` Eligible, `Mostafa Gamal` Not eligible |
| 60 | `ahmed.mansour` | **`Nadine Farouk`** (CS 7, eligible, DRAFT) → Choose courses | the draft already has the **bachelor project (Winter 2026/2027)**, `CSEN 704` (core) and the two humanities `HUMA 1001` + `SEMR 1001` (published this term); the humanities are extra hours, covered by **EH-0056 (6 h, approved, not paid)**: Allowance line = project + core, "Extra hours with the bachelor project … (paid on top)" line, Process blocked until she pays. Live: on `Laila Hosny` (eligible, no schedule, no request) create the draft → add the project (one click) → add `HUMA 1001` / `SEMR 1001` (offered although semester 10) → Request extra hours. A 3rd humanities / 3rd core / 5th course is refused. Negative: `Mostafa Gamal` / `Ali Ashraf` / `Yara Mohsen` are **Not eligible** (no box) |
| 61, 63 | advisor | `Seif Abdelrahman`, `Hamza Wael` | failed / unattended courses as mandatory; mandatory consume the hours |
| 62 | `ahmed.mansour` | `Laila Hosny` (Not Started, no schedule) → create draft; `mariam.khaled`: `Yara Mohsen` is Mansour's too | preferences shown when present |
| 64-69 | advisor then COO | Requests → Removals; Decisions → Removals | 11 removals: pending (Rana MNGT 601, Jana PHYSt 301, Farida CSEN 202, Youssef PHYSt 301, Ali CSEN 202), 3 approved, 3 rejected. COO: search by student ID / course / advisor name or email, filter, open, approve / reject with a note (approval removes the course from an unprocessed draft) |
| 70-73 | `ahmed.mansour` (Yara, Laila, Mostafa's advisor is Mansour too), `mariam.khaled` (Farida) | **`Yara Mohsen`** (17 courses), **`Laila Hosny`** (5), **`Farida Mostafa`** (3), **`Mostafa Gamal`** (3) | the "You can add" list (no completed, unmet prerequisite or off-season course); add / remove; hours selected / allowed / extra / remaining. The semester-8 students have nothing left to add (everything of semesters 1-7 is passed): do not use them for these steps |
| 74-78 | `mariam.khaled` | `Mostafa Gamal` draft: slots with remaining capacity, assign / change / remove | no overlap; a full group refuses (negative demo) |
| 79, 80 | `ahmed.mansour` | **`Dina Wahdan`** (incomplete draft) → Review: validation list; `Malek Fawzy` | Dina: **"DMET 502: no lab group is chosen"**, next step "Advisor must choose the groups"; Ready only when valid (Malek: no issue, blocked only by his unpaid extra hours) |
| 81 | `omar.sherif` / COO | `Jana Tamer`: blocked while EH-0013 (approved, unpaid) waits; `Youssef`: blocked by his pending slot change; `Seif` is processed | negative demos; the block text names the reason |
| 82 | `mariam.khaled` | reopen Seif's processed schedule with a reason | back to Draft, hidden from Seif, version 2, history entry. **Hamza Wael** is already reopened (reason in the history) |

## Extra hours and payments (reqs 83-102, 127)

Wallets: `youssef.ibrahim` EGP 2,300 (3 rows), `malak.hany` 800, `mostafa.gamal` 800, `seif.abdelrahman` 3,000, `nour.hassan` 5,000.

| Req | Log in as | Where / what to do | Expected |
|---|---|---|---|
| 83 | `mariam.khaled` | Requests → Extra hours → New → **`Farah Nasser`** (CS 8, draft 22 h, a 4 h course beyond 24) | up to +3 over 24 (ask for `DMET 501`, 2 h); `Hamza Wael` refused (probation); over 34 refused; cost 800 / h new, 1,000 / h repeated. Not on `Nour Hassan`: she has no draft and nothing beyond her allowance |
| 84-86 | COO | Decisions → Extra hours | pending: **EH-0048 (Zeina Ashour, CSEN 704, 2 h)**, **EH-0049 (Hagar Samy, CSEN 703, 2 h)**, EH-0050 (Jomana Reda); plus approved (EH-0013 Jana, EH-0030 Malek, EH-0056 Nadine), rejected, withdrawn, paid, deferred, refunded, cancelled; search by student ID; filters |
| 87 | COO | approve EH-0048 (Zeina) or EH-0049 (Hagar) with a note; reject EH-0050 | status Approved, settlement "Awaiting Payment Choice"; hours **not** active yet. All three pending requests pass the approval check (each goes beyond its student's allowance) |
| 88 | `seif.abdelrahman` | Payments → Extra hours (EH-0022) | courses, hours, price / hour, subtotals, total EGP 3,000 |
| 89 | `youssef.ibrahim` | Payments → Wallet | EGP 2,300 = credits and debits with running balance |
| 90, 91 | `seif.abdelrahman` (wallet 3,000 = enough) | EH-0022 → Pay now → wallet | paid, hours active. `malak.hany` (wallet 800 < 3,000) → wallet refused, PayPal sandbox works |
| 92 | `malak.hany` | EH-0021 → add to next installment | deferred charge, hours active, not charged elsewhere |
| 93 | `rana.magdy` | EH-0025 history: a cancelled and a failed PayPal attempt, then paid | retry works on a failed attempt |
| 94 | `rana.magdy`, `jana.tamer` | Receipt (EH-0025) / deferred confirmation (EH-0024) | receipt: method + transaction reference; deferred: installment, amount due, confirmation date, **not** called paid |
| 95, 97 | student / advisor / COO | request history, payment history | decision + settlement status with dates |
| 96 | `omar.sherif` | withdraw a pending request | works; approved / paid / deferred refuse |
| 98-101 | COO / ADM | Records → Financial records | 21 records; search by student ID, request, `PAY-0025-3`, `DEF-0024`; filter date, option, status; open one |
| 102 | COO | refund `PAY-0042-2` (Rana, paid) → wallet credited; cancel `DEF-0046` (Malak, outstanding) | hours revoked, reversal kept. Negative: `PAY-0009-1` (already refunded) cannot be refunded again |
| 127 | COO / ADM | Financial records → filter → Export | CSV of exactly the filtered rows |

## Graduation plans and exit exams (reqs 103-115)

Plans: **Accepted** Rana Magdy (Karim); **Submitted** Mariam Fathy (Omar), Salma Fouad (Karim), Jomana Reda (Mansour); **Draft** Youmna Adel and Adam Samir (Karim). Exit exams: pending Adam Samir (DMET 704), Hamza Wael, Youssef Ibrahim; approved Malak Hany, Jana Tamer; rejected Seif, Ali.

| Req | Log in as | Where / what to do | Expected |
|---|---|---|---|
| 103 | `karim.adel` | Advising students → `Tarek Nabil` → Graduation plan and exit exam → Build plan | one academic year (Winter, Spring, Summer 2027/2028); seasons and prerequisites respected. Every demo student fits the limit: `Nour Hassan` (44 h left) and `Tarek Nabil` (45 h) fit 22 h + 22 h / 22 h + 23 h; to see a term flagged, put everything in one term by hand (over 24 h = red, Submit refused) |
| 104, 105 | `karim.adel` | edit / delete the draft of `Youmna Adel` (complete, 22 h + 22 h) | works while Draft; a submitted plan (Salma Fouad) is read-only |
| 106 | `karim.adel` then `omar.sherif` | the drafts of Youmna / Adam | visible only to Karim; Omar and the COO do not see them |
| 107 | `karim.adel` | submit Youmna's draft (valid); on `Adam Samir`'s draft (8 h placed) try to submit | Youmna's submits; Adam's is blocked and lists the unassigned courses. `Salma Fouad` is already submitted and valid |
| 108 | `karim.adel` | `Tarek Nabil` (one failed course PHYS 202) → Request exit exam | allowed with a reason; a second request is refused; `Youmna Adel` (two failed: ELCT 301, PHYSp 301) is refused (negative) |
| 109 | COO | Decisions → Exit exams → approve Tarek's, reject Adam's | note required; approved: the course may stay unassigned in the plan |
| 110-112 | `omar.sherif` / COO | Decisions → Graduation plans | advisor sees only his own submitted plans (Mariam Fathy); COO all 4; no drafts; filter status / advisor / date; search ID / advisor |
| 113 | COO | accept Salma Fouad's plan with a note; reject Mariam Fathy's | accepted: visible to the student, student counts as graduating within a year (extra hours up to 34); rejected: back to Omar as a private draft |
| 114 | `rana.magdy` | Academics → Graduation plan | her accepted plan (road with terms) |
| 115 | `jana.tamer` / `malak.hany` | Graduation plan | exit-exam status + the Coordinator's response |

## Calendar, notifications, probation, reminders, dashboard, history (reqs 116-126)

| Req | Log in as | Where / what to do | Expected |
|---|---|---|---|
| 116 | `omar.khalil` or `seif.abdelrahman` | connect Google Calendar and sync | needs the demo Google account added as a **test user** in Google Cloud; recurring events in the Cairo timezone |
| 117 | students | bell | only events for their type (swaps for normal students, schedule / payments / plans for advising) |
| 118 | `youssef.ibrahim`, `hamza.wael` | Probation warnings (COO) | two warnings already sent (Youssef once, Hamza twice); "Send again" resends (email in the demo inbox) |
| 119 | `heba.youssef` | after COO assigns Nada Essam; a student's slot-change request | notifications for the advisor |
| 120 | COO | bell / Home | plan submitted, exit-exam, removal, extra-hours, reversal notifications |
| 121 | COO | Home → "Send reminders now" is **not** in the app (it was removed); reminders are sent by the server's timer at 30 / 14 / 7 / 3 / 1 days before the advising deadline | advisors and the COO get a notification listing the open schedules |
| 122 | COO | Home / Decisions | pending-work: every workflow status incl. swaps, grouped by type / request / advisor |
| 123 | COO / ADM | Records → Activity history; a student's details | 67 entries from April to November 2026 (processed, reopened with reasons, incl. Dr. Laila Samir's) |
| 124-126 | COO / ADM | filter by action and date range; search by student ID / staff name / email; Export | |

## TA evaluation list (current term, nothing to edit live except where stated)

| TA item | Log in as | Account / data | What to show |
|---|---|---|---|
| Incomplete draft, conflicting slots | `ahmed.mansour` | **Dina Wahdan** (draft: CSEN 704 + DMET 502, DMET 502's lab unassigned) | Review: missing-slot issue; Assign groups → DMET 502 lab: group 1 is free, **group 2 CLASHES with her CSEN 704 lab** |
| Full group | `mariam.khaled` | CSEN 605 tutorial 1 (2 of 2), CSEN 301 tutorial 5 | refused with "full" (negative demo) |
| Bachelor project + humanities as extra hours | `ahmed.mansour`, COO, then Nadine | **Nadine Farouk** (EH-0056 approved, unpaid, wallet EGP 0) | see req 60; she pays by PayPal sandbox or the Coordinator sees the record |
| Swap allowed / refused | `omar.khalil` (7CS1) | same course set: 7CS2 / 7CS3 (and 7DMET1-3 among themselves); different set: 7CS1 vs a 7DMET group | eligible destinations show only same-set groups |
| Swap states | `omar.khalil`, `ziad.hisham`, `adham.reda`, `yassin.emad`, `mennatallah.ayman` | open, completed, withdrawn, expired | each status |
| Pending requests to decide (at least 3 each) | COO / advisors | slot changes (Youssef, Malak, Ali, Rawan), removals (5), extra hours (EH-0048, EH-0049, EH-0050), exit exams (Adam, Hamza, Youssef), submitted plans (Mariam Fathy, Salma Fouad, Jomana), open swaps (Habiba Walid, Salma Adel, Ziad) | approve, reject, withdraw live |
| Payments: wallet covers / does not | student accounts | covers: **Seif Abdelrahman** (EH-0022, EGP 3,000 = wallet 3,000); does not: **Malak Hany** (EH-0021, wallet 800), **Nadine Farouk** (EH-0056, 4,800, wallet 0) | wallet payment works for Seif and is refused for Malak / Nadine (PayPal sandbox works); failed gateway + paid: `rana.magdy` (EH-0025); deferred: `jana.tamer`, `hana.gaber`; refunded: PAY-0009-1 |
| Review-phase statuses | COO dashboard | Farah (Ready for Student Review), Zeina / Hagar (Pending Approval), Malek / Jana (Awaiting Payment Choice), Hana (Deferred), Lujain (Ready to Process) | one student per status |
| History and reports | COO / ADM | Records → Activity history (67 entries by the advisors, the removed Dr. Laila Samir and the Coordinator, dated Apr to Nov 2026); Financial records (23, many students, statuses and dates) | search, filters by action and date, export |
| Blocked after the deadline | ADM then a student | edit the current term's deadline live (see req 17) | actions refused |

## Negative demos (everything the system must refuse)

Deactivated login (Tarek Nabil, Karim Fathy, Mazen Khaled) · second open swap request · slot change after processing · approving into a full group · extra hours for a probation student (Hamza) / over 34 · wallet payment with too little balance (Malak) · withdrawing an approved / paid request · refunding twice (`PAY-0009-1`) · editing or deleting a submitted plan · exit exam with two failed courses (Youmna) · deleting a course / slot / offering that is in use · lowering a capacity below the assigned count · importing a CSV with one bad row.
