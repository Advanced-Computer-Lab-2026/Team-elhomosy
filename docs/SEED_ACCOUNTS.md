# Seed accounts

Every account of the evaluation seed (`npm run seed`). **Password for all of them: the value of `SEED_PASSWORD` (default `Password123!`).**
Generated from the seeded data (re-generated after the Sprint 2 evaluation seed changes), so names, IDs and statuses are what the database holds right after the seed. **Workflow statuses of students in the review phase are DERIVED by the app** (a pending request, an unpaid approval, a deferral...), so they follow the records.

**Evaluation-list accounts** (see `DEMO_GUIDE.md`, section "TA evaluation list"): `nadine.farouk` (bachelor project), `dina.wahdan` (incomplete draft + clashing group), `zeina.ashour` and `hagar.samy` (pending extra hours EH-0048 / EH-0049), `farah.nasser` (free for a live extra-hours request), `hana.gaber`, `lujain.hamed` and `tasneem.ayman` (review-phase status demos), `laila.hosny` (no schedule, no request), `mayar.sabry` (Auto-arrange: 5 courses, no groups chosen, preferences saved).

## Staff

| Role | Name | Email | Notes |
|---|---|---|---|
| Administrator | Nour El-Din Hassan | `admin@guc.edu.eg` | terms, catalogue, offerings, accounts, financial records, history |
| Advisor | Dr. Ahmed Mansour | `ahmed.mansour@guc.edu.eg` | in the advising system, 11 advising student(s) |
| Advisor | Dr. Heba Youssef | `heba.youssef@guc.edu.eg` | in the advising system, 2 advising student(s) |
| Advisor | Dr. Karim Adel | `karim.adel@guc.edu.eg` | in the advising system, 7 advising student(s) |
| Advisor | Dr. Laila Samir | `laila.samir@guc.edu.eg` | removed from the advising system (their past actions stay in the history, req 12) |
| Advisor | Dr. Mariam Khaled | `mariam.khaled@guc.edu.eg` | in the advising system, 4 advising student(s) |
| Advisor | Dr. Omar Sherif | `omar.sherif@guc.edu.eg` | in the advising system, 6 advising student(s) |
| Advisor | Dr. Tarek Nabil | `tarek.nabil@guc.edu.eg` | account **deactivated** (login refused, req 1 / 10); not in the advising system |
| Coordinator | Dr. Salma Farouk | `coordinator@guc.edu.eg` | the Coordinator: decisions, lists, dashboards |

## Advising students

| Student | ID | Email | Major / sem | GPA / standing | Allowance | Advisor | Workflow status | Schedule (this term) |
|---|---|---|---|---|---|---|---|---|
| Adam Samir | 55-27704 | `adam.samir@student.guc.edu.eg` | DMET 8 | 2.74 good | 24 h | Dr. Karim Adel | Not Started | none |
| Ali Ashraf | 64-10045 | `ali.ashraf@student.guc.edu.eg` | CS 3 | 3.72 probation | 26 h | Dr. Heba Youssef | Change Request Pending | ready_for_review v1 |
| Dina Wahdan | 55-30102 | `dina.wahdan@student.guc.edu.eg` | CS 8 | 2.62 good | 24 h | Dr. Ahmed Mansour | Draft | draft v1 |
| Farah Nasser | 55-30103 | `farah.nasser@student.guc.edu.eg` | CS 8 | 2.62 good | 24 h | Dr. Mariam Khaled | Ready for Student Review | ready_for_review v1 |
| Farida Mostafa | 61-21077 | `farida.mostafa@student.guc.edu.eg` | UNDECLARED 3 | 2.4 good | 34 h | Dr. Mariam Khaled | Draft | draft v1 |
| Hagar Samy | 55-30105 | `hagar.samy@student.guc.edu.eg` | CS 8 | 2.62 good | 24 h | Dr. Heba Youssef | Draft | draft v1 |
| Hamza Wael | 55-30112 | `hamza.wael@student.guc.edu.eg` | CS 9 | 3.95 probation | 18 h | Dr. Omar Sherif | Reopened | draft v2 |
| Hana Gaber | 55-30113 | `hana.gaber@student.guc.edu.eg` | CS 8 | 2.62 good | 24 h | Dr. Omar Sherif | Pending Approval | ready_for_review v1 |
| Jana Tamer | 58-12876 | `jana.tamer@student.guc.edu.eg` | DMET 7 | 2.2 good | 28 h | Dr. Omar Sherif | Awaiting Payment Choice | ready_for_review v1 |
| Jomana Reda | 55-30108 | `jomana.reda@student.guc.edu.eg` | CS 8 | 2.63 good | 24 h | Dr. Ahmed Mansour | Not Started | none |
| Laila Hosny | 58-30101 | `laila.hosny@student.guc.edu.eg` | CS 7 | 2.63 good | 28 h | Dr. Ahmed Mansour | Not Started | none |
| Lujain Hamed | 55-30114 | `lujain.hamed@student.guc.edu.eg` | CS 8 | 2.62 good | 24 h | Dr. Mariam Khaled | Deferred to Next Installment | ready_for_review v2 |
| Malak Hany | 58-11420 | `malak.hany@student.guc.edu.eg` | DMET 7 | 2.95 good | 28 h | Dr. Ahmed Mansour | Change Request Pending | ready_for_review v1 |
| Malek Fawzy | 55-30106 | `malek.fawzy@student.guc.edu.eg` | CS 8 | 2.62 good | 24 h | Dr. Ahmed Mansour | Awaiting Payment Choice | ready_for_review v1 |
| Mariam Fathy | 55-27705 | `mariam.fathy@student.guc.edu.eg` | CS 8 | 2.7 good | 24 h | Dr. Omar Sherif | Not Started | none |
| Mayar Sabry | 55-30116 | `mayar.sabry@student.guc.edu.eg` | CS 8 | 2.62 good | 24 h | Dr. Ahmed Mansour | Draft | draft v1 |
| Mazen Khaled (ACCOUNT DEACTIVATED, enrollment inactive) | 55-27706 | `mazen.khaled@student.guc.edu.eg` | CS 8 | 2.7 good | 24 h | Dr. Omar Sherif | Not Started | none |
| Mostafa Gamal | 61-22503 | `mostafa.gamal@student.guc.edu.eg` | CS 5 | 3.3 good | 30 h | Dr. Ahmed Mansour | Draft | draft v1 |
| Nada Essam (enrollment inactive) | 64-11789 | `nada.essam@student.guc.edu.eg` | DMET 3 | 3.4 good | 34 h | none | Not Started | none |
| Nadine Farouk | 58-30109 | `nadine.farouk@student.guc.edu.eg` | CS 7 | 2.63 good | 28 h | Dr. Ahmed Mansour | Draft | draft v1 |
| Nour Hassan | 55-27614 | `nour.hassan@student.guc.edu.eg` | CS 8 | 2.7 good | 24 h | Dr. Omar Sherif | Not Started | none |
| Rana Magdy | 55-31940 | `rana.magdy@student.guc.edu.eg` | DMET 9 | 2.65 good | 24 h | Dr. Karim Adel | Draft | draft v2 |
| Rawan Lotfy | 58-30107 | `rawan.lotfy@student.guc.edu.eg` | CS 7 | 2.63 good | 28 h | Dr. Ahmed Mansour | Change Request Pending | ready_for_review v1 |
| Salma Fouad | 55-27702 | `salma.fouad@student.guc.edu.eg` | DMET 8 | 2.7 good | 24 h | Dr. Karim Adel | Not Started | none |
| Seif Abdelrahman | 61-20318 | `seif.abdelrahman@student.guc.edu.eg` | CS 5 | 3.1 good | 30 h | Dr. Mariam Khaled | Processed | processed v1 |
| Tarek Nabil | 55-27701 | `tarek.nabil@student.guc.edu.eg` | CS 8 | 2.76 good | 24 h | Dr. Karim Adel | Not Started | none |
| Tasneem Ayman | 55-30115 | `tasneem.ayman@student.guc.edu.eg` | CS 8 | 2.62 good | 24 h | Dr. Karim Adel | Ready to Process | ready_for_review v2 |
| Yara Mohsen | 58-16871 | `yara.mohsen@student.guc.edu.eg` | CS 7 | 3.8 probation | 21 h | Dr. Ahmed Mansour | Not Started | none |
| Youmna Adel | 55-27703 | `youmna.adel@student.guc.edu.eg` | CS 8 | 2.79 good | 24 h | Dr. Karim Adel | Not Started | none |
| Youssef Ibrahim | 58-10231 | `youssef.ibrahim@student.guc.edu.eg` | CS 7 | 3.85 probation | 21 h | Dr. Ahmed Mansour | Change Request Pending | ready_for_review v1 |
| Zeina Ashour | 55-30104 | `zeina.ashour@student.guc.edu.eg` | CS 8 | 2.62 good | 24 h | Dr. Karim Adel | Draft | draft v1 |

## Normal students

| Student | ID | Email | Major / sem | Study group | Workflow status |
|---|---|---|---|---|---|
| Adham Reda | 61-24155 | `adham.reda@student.guc.edu.eg` | CS 5 | 5CS1 | Swap Completed |
| Ahmed Samir | 58-16021 | `ahmed.samir@student.guc.edu.eg` | CS 7 | none | - |
| Farah Sherif | 64-14068 | `farah.sherif@student.guc.edu.eg` | DMET 3 | none | - |
| Habiba Ali Galal | 64-19001 | `habiba.aligalal@student.guc.edu.eg` | CS 7 | none | - |
| Habiba Walid | 58-15311 | `habiba.walid@student.guc.edu.eg` | DMET 7 | 7DMET1 | Swap Request Open |
| Hana Sherif | 64-13477 | `hana.sherif@student.guc.edu.eg` | DMET 3 | 3DMET1 | Schedule Assigned |
| Hassan Tarek | 61-26034 | `hassan.tarek@student.guc.edu.eg` | CS 5 | none | - |
| Karim Ehab | 61-26119 | `karim.ehab@student.guc.edu.eg` | CS 5 | none | - |
| Karim Fathy (ACCOUNT DEACTIVATED) | 58-15490 | `karim.fathy@student.guc.edu.eg` | DMET 7 | 7DMET2 | Schedule Assigned |
| Laila Hassan | 58-16147 | `laila.hassan@student.guc.edu.eg` | CS 7 | none | - |
| Lina Sameh | 61-24018 | `lina.sameh@student.guc.edu.eg` | CS 5 | 5CS2 | Swap Completed |
| Mai Osama | 61-25002 | `mai.osama@student.guc.edu.eg` | DMET 5 | 5DMET1 | Schedule Assigned |
| Mariam Adel | 58-16230 | `mariam.adel@student.guc.edu.eg` | DMET 7 | none | - |
| Mennatallah Ayman | 64-13900 | `mennatallah.ayman@student.guc.edu.eg` | CS 3 | none | Swap Expired |
| Mohamed Nabil | 64-14025 | `mohamed.nabil@student.guc.edu.eg` | CS 3 | none | - |
| Nour Hesham | 58-16058 | `nour.hesham@student.guc.edu.eg` | CS 7 | none | - |
| Omar Fawzy | 58-16276 | `omar.fawzy@student.guc.edu.eg` | DMET 7 | none | - |
| Omar Khalil | 58-14002 | `omar.khalil@student.guc.edu.eg` | CS 7 | 7CS1 | Schedule Assigned |
| Rawan Khaled | 61-26071 | `rawan.khaled@student.guc.edu.eg` | CS 5 | none | - |
| Salma Adel | 58-14117 | `salma.adel@student.guc.edu.eg` | CS 7 | 7CS2 | Swap Request Open |
| Salma Ashraf | 61-26182 | `salma.ashraf@student.guc.edu.eg` | DMET 5 | none | - |
| Yassin Emad | 64-13320 | `yassin.emad@student.guc.edu.eg` | CS 3 | 3CS1 | Swap Withdrawn |
| Youssef Magdy | 58-16113 | `youssef.magdy@student.guc.edu.eg` | CS 7 | none | - |
| Ziad Hisham | 58-14230 | `ziad.hisham@student.guc.edu.eg` | CS 7 | 7CS1 | Swap Request Open |
