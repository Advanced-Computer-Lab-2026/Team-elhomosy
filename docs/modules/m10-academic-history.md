# Module 10: Academic History & Transcripts (owner: Layal)

Sprint 1 · 4 requirements · 11 marks · branch `feature/m10-academic-history`

> **Reminder:** a requirement only scores if it works end to end: page + API + database. No partial marks.
> Evaluation is on a fresh clone of `main` with the seeded database, and nothing may be edited during it.

---

## 1. TL;DR

- An **advising student** sees their own academic history (summary, completed, current and remaining courses) and the
  transcript of any attended academic year, and downloads that transcript as a **PDF**.
- **Advisors** (in the advising system) and **coordinators** see the same for **any advising student**, plus the student's
  **mandatory-course candidates** (failed and unattended courses).
- Everything is **derived** from `AcademicRecord` rows (one row per course attempt). No new models, nothing is ever written
  by the API.
- Backend = 1 route file + 1 controller. Frontend = 2 pages sharing one view. Seed = attempt rows for all 10 advising students.

---

## 2. Requirements (from the official xlsx)

| Req | Who | I should be able to… | Rule I MUST follow | Marks |
|---|---|---|---|---|
| **54** | Advising Student / Advisor / Coordinator | view a student's academic history: completed courses with grades, current courses, remaining courses | Show the student's **Advisor, major, GPA, completed hours, current semester**. Every remaining course shows **credit hours, prerequisites and offering season**. A student sees **only their own**; advisors and coordinators see **any advising student**. | 3 |
| **55** | Advising Student / Advisor / Coordinator | select an attended academic year and view its transcript | Includes **Winter, Spring, Summer, first-makeup and second-makeup** results where applicable. A student sees only their own. | 3 |
| **56** | Advising Student / Advisor / Coordinator | download the displayed transcript as a PDF | A student downloads only their own. | 3 |
| **61** | Advisor / Coordinator | view an advising student's failed and unattended courses as mandatory-course candidates | Failed and unattended courses are mandatory **unless an approved removal applies**. | 2 |

Connected requirements owned by others / later sprints:

| Req | Owner | Connection to Module 10 |
|---|---|---|
| 59, 60 (Sprint 2) | – | Bachelor-project eligibility. For Sprint 1 the bachelor project is **always** a remaining course (see 3.5). |
| 63, 64 (Sprint 2) | – | Mandatory courses in the schedule and **removal requests**. Req 61 shows candidates only; no removal logic yet. Req 64's makeup rule shaped the seed. |
| 53 | Module 5 | "Academic history" button on `/advising-students/:id` → my staff page. |
| 9 | Module 4 | "Academic history" button on `/students/:id` (coordinator, advising students only) → my staff page. |

---

## 3. Key concepts (read this before the code)

### 3.1 One row per attempt
```
AcademicRecord { student, course, courseCode, creditHours, academicYear: "2024/2025",
                 season: Winter | Spring | Summer | First Makeup | Second Makeup,
                 grade: A+ … D | F | FA | null, status: passed | failed | unattended | in_progress }
```
- **Completed** = the passing attempt of each course. **Current** = `in_progress` rows (never under remaining).
- **Unattended** rows are stored with grade `'F'` and always shown as **F**.
- **Remaining** is NOT stored: curriculum of the major − passed − in progress (+ elective slots + bachelor row).

### 3.2 Transcript sections and makeups
Within one academic year: **Winter → Winter makeup → Spring → Summer → Spring makeup** (there is no Summer makeup).
A section appears only if it has results; in-progress rows never appear on a transcript.

A makeup row (`First Makeup` / `Second Makeup`) belongs to the makeup of the season of the student's **original failed or
unattended regular attempt** of that course:
- first makeup → the latest such attempt in the **same** academic year;
- second makeup → the latest such attempt in the **previous** academic year (a second makeup is one year after the first);
- the row's own `academicYear` decides the transcript year. Its name gets "(first makeup)" / "(second makeup)".
- Fallbacks (the seed never needs them): Summer origin → Spring makeup; no origin found → Winter makeup.

### 3.3 GPA rules
Grade points (best value of each GUC range): A+ 0.7, A 1.0, A- 1.3, B+ 1.7, B 2.0, B- 2.3, C+ 2.7, C 3.0, C- 3.3, D+ 3.7,
D 4.0, F 5.0, FA 5.0, unattended 5.0.
- **Section GPA** (transcript): credit-hour weighted over every row in the section, **every fail included as it happened**.
- **Overall GPA** shown in the summary is the stored `student.gpa` (not recalculated). The seed was built so that the
  recalculated value matches it (rule D1): passed courses with their passing grade + every never-passed course **once** at 5.0.
  A fail that was later passed does not count; in-progress rows never count.

### 3.4 Elective slots
The Excel curriculum has placeholder slots **Elective I** and **Elective II** in semesters 9 and 10 (4 slots, 4 credit hours,
no prerequisites). Remaining shows the open **slots**, not the 10 elective catalogue courses. Each passed **or in-progress**
elective fills one slot, in order (sem 9 I, sem 9 II, sem 10 I, sem 10 II). A failed elective leaves its slot open.
Offering season shown for slots: **Winter, Spring** (same as the elective catalogue courses).

### 3.5 Bachelor project (semester 8)
A fixed row defined only in the controller (`BACHELOR_PROJECT`, not in the catalogue): code "—", 2 credit hours,
"Winter, Spring", prerequisites "All semester 1–6 courses and all English courses including RPW".
**Sprint 1 decision: always remaining** (commented in code; may change with reqs 59/60).

### 3.6 Undeclared major
Instead of the remaining list (bachelor row included) the page shows exactly
"Remaining courses will appear once a major is declared." (`remaining.declared === false`). Everything else shows normally.

### 3.7 Mandatory-course candidates (req 61)
Courses never passed whose **latest attempt** (in time order, makeups placed as in 3.2) is failed or unattended.
Reason "Failed" / "Unattended" + when (e.g. "Spring makeup (first) 2025/2026"). A course whose latest attempt is in progress
is not a candidate. No removal logic in Sprint 1.

---

## 4. Decisions

| # | Question | Decision |
|---|---|---|
| D1 | Which not-yet-passed attempts count in the overall GPA? | The latest failed/unattended attempt of a never-passed course, once, at 5.0. Unattended counts. |
| D2 | Stored grade of an unattended row | `'F'` (status `unattended`) |
| D3 | Offering season of elective slots | "Winter, Spring" |
| D4 | Way back from the staff page | The **path** decides (updated 8 Oct): `/students/:id/academic-history` → back to `/students/:id`; `/advising-students/:id/academic-history` → back to `/advising-students/:id`. `?from=students` is only kept so old links redirect a coordinator to the `/students/...` URL. |
| Q1 | Remaining order | By the course's semester for the student's major, then code; bachelor at 8; slots at the end of 9 / 10. A **Semester** column is shown. |
| Q4 | Second makeup in the seed | Only for students with 1–2 failed courses, where **unattended counts as failed**. |
| Q6 | Inactive student (Nada Essam) | No in-progress rows. |
| Q7 | PDF student header | Full name, student ID, GUC email, faculty, major, current semester, overall GPA, completed hours (+ the academic year). |
| Q8 | Staff opening a normal student / non-student / unknown id | 404 "Advising student not found"; malformed id → 400. |
| Q9 | Student's own URL | `me` (their own `_id` is also accepted); any other id → 403. |
| Q10 | Default transcript year | The newest year with final results. |
| Q13 | Response shapes | `history` is one object; `mandatory-candidates` follows the list contract `{ items, total, page, limit }`. |
| Q14 | Tab state | In the URL (`?tab=`), so refresh keeps it and `?from=` survives. |

---

## 5. Backend implementation

**Files (mine):** `backend/src/routes/m10-academic.routes.js`, `backend/src/controllers/m10-academic.controller.js`,
`backend/src/seed/modules/m10-academic.js`.
**Uses (don't edit):** `models/index.js`, `middleware/auth.js` (`protect`, `authorize`, `requireActiveAdvisor`),
`utils/{ApiError, asyncHandler, query}.js`, `constants/enums.js`. `GRADE_POINTS` lives in my controller (no shared-file change).

### 5.1 Endpoints (mounted at `/api/academic`, all behind `protect`)

| Req | Method & path | Who | Request | Response |
|---|---|---|---|---|
| 54 | `GET /api/academic/:studentId/history` | advising student (`me`), advisor (active), coordinator | – | `{ student, completed, current, remaining: { declared, items }, transcriptYears }` |
| 55, 56 | `GET /api/academic/:studentId/transcript?year=2024/2025` | same | `year` required, `YYYY/YYYY` | `{ student, academicYear, sections: [{ key, label, gpa, creditHours, rows }] }` |
| 61 | `GET /api/academic/:studentId/mandatory-candidates` | advisor (active), coordinator | `?page=&limit=` (default limit 100) | `{ items: [{ courseCode, courseName, creditHours, reason, season, academicYear, whenLabel }], total, page, limit }` |

`student` = `{ _id, fullName, email, studentId, faculty, major, currentSemester, gpa, completedHours, advisor: { _id, fullName } | null }`.

### 5.2 Errors

| Status | When |
|---|---|
| 400 | malformed student id · missing year · year not like `2025/2026` |
| 401 | not logged in |
| 403 | admin · normal student · advising student asking for another student · advisor removed from the advising system · student on req 61 |
| 404 | target is not an advising student · no transcript results in that year |

### 5.3 Controller structure
`resolveStudent(req)` (who may see whom) → `loadAttempts(studentId)` (records + course, each placed in a section and in time
by `placeAttempts`) → one handler per requirement: `getHistory`, `getTranscript`, `getMandatoryCandidates`.

---

## 6. Frontend implementation

**Files (all in `frontend/src/modules/m10-academic/`):**
```
routes.jsx                            /academic-history (advising_student) + /advising-students/:id/academic-history (advisor, coordinator)
                                      + /students/:id/academic-history (coordinator), same staff page
api.js                                fetchHistory, fetchTranscript, fetchMandatoryCandidates
pages/AcademicHistoryPage.jsx         student page: PageHeader + <AcademicHistoryView studentId="me" />
pages/StudentAcademicHistoryPage.jsx  staff page: breadcrumb back to the origin + <AcademicHistoryView studentId={id} staff />
components/AcademicHistoryView.jsx    loads the history; summary card + Tabs (?tab=)
components/SummaryCard.jsx            advisor, major, GPA, completed hours, current semester, student ID
components/CompletedCourses.jsx       code, course, credit hours, grade, term
components/CurrentCourses.jsx         code, course, credit hours, term
components/RemainingCourses.jsx       semester, code, course, credit hours, prerequisites, offering season (or the undeclared note)
components/TranscriptPanel.jsx        year Select + "Download transcript PDF" + one table per section with its GPA
components/MandatoryCandidates.jsx    staff only: code, course, credit hours, reason badge, when + rule note
pdf/transcriptPdf.js                  builds the PDF (jsPDF), loaded only when the button is clicked
```

### 6.1 What each role sees
| Role | Sees |
|---|---|
| Advising student | Sidebar "Academic History" → `/academic-history`: Completed · Current · Remaining · Transcript (+ PDF). No mandatory tab. |
| Advisor (in the system) | `/advising-students/:id/academic-history` (from Module 5's button): the same tabs + **Mandatory candidates**. |
| Coordinator | The same page at `/advising-students/:id/academic-history` (from Module 5) or `/students/:id/academic-history` (from Module 4). |
| Admin, Normal student | No link anywhere; the staff URLs lead to `/forbidden`; the API returns 403. |

### 6.2 Way back (breadcrumb, no browser back button needed)
The staff page has two URLs. The **path** decides the breadcrumb, and the sidebar highlights the matching section.

| URL | Who | Breadcrumb | Sidebar |
|---|---|---|---|
| `/advising-students/:id/academic-history` | advisor, coordinator | Advising students (`/advising-students`) › {name} (`/advising-students/:id`) › Academic history | Advising Students |
| `/students/:id/academic-history` | coordinator | Students (`/students`) › {name} (`/students/:id`) › Academic history | Students |

`?from=` no longer chooses the breadcrumb. It has one job left: a **coordinator** opening the old link
`/advising-students/:id/academic-history?from=students` is redirected (replace, `?tab=` kept) to
`/students/:id/academic-history`. Advisors are never redirected (they can't open `/students/...`); for them, and for a
missing `from` or `from=advising-students`, the path's own trail applies.

Links for teammates:
- Module 5 (`/advising-students/:id`): `/advising-students/${id}/academic-history` (the existing `?from=advising-students` is harmless)
- Module 4 (`/students/:id`): `/students/${id}/academic-history`, only for **advising** students and only for the
  **coordinator** (hide it from admins). The old `/advising-students/${id}/academic-history?from=students` still works via the redirect.

---

## 7. PDF (req 56)
- `jspdf@4.2.1` + `jspdf-autotable@5.0.8` (exact versions, installed with
  `npm install --prefix frontend --save-exact jspdf@4.2.1 jspdf-autotable@5.0.8`). npm warns about install scripts for
  `core-js` (a jsPDF dependency; funding message only) and `fsevents` (optional macOS watcher): **not needed**, don't approve.
- Contents: "German University in Cairo", "Academic transcript · {year}", the student header (D/Q7), every section shown on
  screen in the same order with its rows and "Section GPA x.xx · N credit hours", and "Generated on {date}" + page numbers.
- File name `transcript-<studentId>-<2024-2025>.pdf`.
- Built from the transcript already fetched from the protected API, so a student can only export their own.
- PDF colours are greys set as RGB numbers (jsPDF can't read CSS tokens).

---

## 8. Seed (`backend/src/seed/modules/m10-academic.js`)

The seed checks itself: it recalculates each student's GPA (D1) and passed hours and **stops before inserting** if the GPA is
more than 0.05 off, on the other side of 3.70, or the hours differ. It only updates `completedHours` of Hamza (204) and Rana
(207): the base seed's 240 is impossible for semester 9 (the catalogue has 209 h up to semester 7). Nothing else on users changes.

| Student | Major / sem | Reasons | GPA stored → seed | Hours | 2nd makeup | Mandatory candidates |
|---|---|---|---|---|---|---|
| Youssef Ibrahim | CS 7 | probation | 3.85 → 3.852 | 180 | ✓ PHYSt 301 | PHYSt 301 |
| Malak Hany | DMET 7 | >2 failed (Spring 2024/25) | 2.95 → 2.940 | 180 | – | PHYS 202 |
| Seif Abdelrahman | CS 5 | unattended | 3.10 → 3.099 | 120 | – | EDPT 201 (U), DE 303 (U), COMM 401 |
| Farida Mostafa | UNDECLARED 3 | undeclared | 2.40 → 2.400 | 60 | – | CSEN 202 |
| Hamza Wael | CS 9 | probation, >2 failed (Winter 2025/26) | 3.95 → 3.949 | **204** | – | CSEN 702 |
| Jana Tamer | DMET 7 | transfer | 2.20 → 2.201 | 180 | ✓ PHYSt 301 | PHYSt 301 |
| Ali Ashraf | CS 3 | probation | 3.72 → 3.721 | 60 | – | CSEN 202 |
| Rana Magdy | DMET 9 | unattended | 2.65 → 2.645 | **207** | – | DE 404 (U), MNGT 601 (U) |
| Mostafa Gamal | CS 5 | transfer | 3.30 → 3.299 | 120 | – | PHYSt 301, MATH 401, CSEN 401 |
| Nada Essam | DMET 3 (inactive) | >2 failed (Winter 2025/26) | 3.40 → 3.402 | 60 | – | CHEMp 102, CHEMt 102 |

Summer results to demo the Summer section: Hamza SM 101 (2022/23), Jana DE 202 (2023/24), Youssef RPW 401 (2024/25).
Electives: Hamza has 2 in progress, Rana 1 passed (DMET 1072) + 1 in progress (DMET 1050).
Remember: the database is **shared**; seeding wipes it for everyone → **announce first**.

---

## 9. Testing

### 9.1 API (backend running with `npm run dev`)
```bash
cd backend
npm run token -- youssef.ibrahim@student.guc.edu.eg      # copy the token
curl -H "Authorization: Bearer <token>" http://localhost:5000/api/academic/me/history
curl -H "Authorization: Bearer <token>" "http://localhost:5000/api/academic/me/transcript?year=2024/2025"
# as coordinator / advisor, with a student _id:
curl -H "Authorization: Bearer <token>" http://localhost:5000/api/academic/<studentId>/mandatory-candidates
```
Postman works the same way: Authorization tab → Bearer Token.

### 9.2 Evaluation checklist (run on a freshly seeded database)
- [ ] **54 student:** youssef.ibrahim → Academic History → Dr. Ahmed Mansour, CS, 3.85, 180, semester 7; Completed (41) with grades;
      Current (5 semester-7 courses); Remaining (14) with PHYSt 301, Bachelor project (—, 2 h, RPW text), semester 9/10 courses and
      4 elective slots, each with credit hours, prerequisites and season.
- [ ] **54 staff:** advisor ahmed.mansour opens Rana Magdy (not his student) → allowed; only the 2 semester-10 elective slots remain.
      Coordinator opens Farida Mostafa → "Remaining courses will appear once a major is declared."
- [ ] **54 access:** youssef's token with Malak's id → 403; admin / omar.khalil: no link, URL → /forbidden, API → 403.
- [ ] **55:** youssef 2024/2025 → Winter (3.96), Winter makeup (PHYSt 301 first makeup, 5.00), Spring (3.70), Summer (RPW 401, 3.00);
      2025/2026 → Winter makeup "Physics III (Theory) (second makeup)"; Seif 2024/2025 → EDPT 201 shows F, Spring makeup German 2 (first makeup) D.
- [ ] **56:** "Download transcript PDF" → the PDF matches the screen, with GUC name, student header and generated date.
- [ ] **61:** advisor opens Seif → EDPT 201 (Unattended, Winter 2024/2025), COMM 401 (Failed, Spring makeup (first) 2025/2026),
      DE 303 (Unattended, Winter 2025/2026); a student never sees the tab and the API gives 403.
- [ ] **Removed advisor:** after Module 5 removes an advisor, that advisor gets 403 on every Module 10 endpoint.
- [ ] **Way back:** coordinator at `/students/<id>/academic-history` → breadcrumb Students › {name}, sidebar "Students";
      advisor or coordinator at `/advising-students/<id>/academic-history` → Advising students › {name};
      coordinator at the old `...?from=students&tab=transcript` link → lands on `/students/<id>/academic-history?tab=transcript`.

---

## 10. Dependencies & coordination
| With | What |
|---|---|
| **Module 1** | `GET /api/auth/me` + login: no signed-in page renders without them |
| Module 5 | "Academic history" button on `/advising-students/:id` → `/advising-students/${id}/academic-history` |
| Module 4 | Button on `/students/:id` → `/students/${id}/academic-history`, coordinator + advising students only |
| Scrum Master | Evaluation DB sheet says majors are CS/DMET, but the seed has Farida as UNDECLARED |

---

## 11. Git workflow for this module
- Branch `feature/m10-academic-history`, PRs into `main` (no `dev`). Merge the latest `main` into the branch first
  (`git pull origin main`, never rebase), check `npm run dev` and `npm run build --prefix frontend`, then open the PR.
- PR 1 (merged): seed, backend for 54/55/61, student page. PR 2: staff page + req 61 UI, PDF (56), this doc.
- Commit messages like `feat(m10): ... (req 56)`. Never commit `.env`, `node_modules`, `dist`.
