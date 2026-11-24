/**
 * Seed accounts required by the "Evaluation DB" sheet:
 * 1 administrator, 1 coordinator, 5 advisors, 10 advising students (+ normal students).
 *
 * TIP for the OTP demo (req 2): before the evaluation, change a few of these emails to
 * REAL GUC emails of team members, otherwise nobody can receive the one-time password.
 * Every seeded account uses the password SEED_PASSWORD from .env.
 */

export const admin = {
  fullName: "Nour El-Din Hassan",
  email: "admin@guc.edu.eg",
  role: "admin",
};

export const coordinator = {
  fullName: "Dr. Salma Farouk",
  email: "coordinator@guc.edu.eg",
  role: "coordinator",
};

// First 5 are already in the advising system. The last 2 exist as staff but are NOT yet
// in the system, so Module 5 can demo "add an advisor" (req 11).
export const advisors = [
  {
    fullName: "Dr. Ahmed Mansour",
    email: "ahmed.mansour@guc.edu.eg",
    inSystem: true,
  },
  {
    fullName: "Dr. Mariam Khaled",
    email: "mariam.khaled@guc.edu.eg",
    inSystem: true,
  },
  {
    fullName: "Dr. Omar Sherif",
    email: "omar.sherif@guc.edu.eg",
    inSystem: true,
  },
  {
    fullName: "Dr. Heba Youssef",
    email: "heba.youssef@guc.edu.eg",
    inSystem: true,
  },
  {
    fullName: "Dr. Karim Adel",
    email: "karim.adel@guc.edu.eg",
    inSystem: true,
  },
  {
    fullName: "Dr. Laila Samir",
    email: "laila.samir@guc.edu.eg",
    inSystem: false,
  },
  {
    fullName: "Dr. Tarek Nabil",
    email: "tarek.nabil@guc.edu.eg",
    inSystem: false,
  },
];

// advisorIndex refers to the advisors array above (null = not assigned yet -> demo req 14)
// GUC GPA: 0.7 best ... 5.0 worst. Probation when GPA >= 3.70.
export const advisingStudents = [
  {
    fullName: "Youssef Ibrahim",
    studentId: "58-10231",
    major: "CS",
    currentSemester: 7,
    studyGroup: "7CS1",
    gpa: 3.85,
    reasons: ["probation"],
    advisorIndex: 0,
  },
  {
    fullName: "Malak Hany",
    studentId: "58-11420",
    major: "DMET",
    currentSemester: 7,
    studyGroup: "7DMET2",
    gpa: 2.95,
    reasons: ["more_than_two_failed"],
    advisorIndex: 0,
  },
  {
    fullName: "Seif Abdelrahman",
    studentId: "61-20318",
    major: "CS",
    currentSemester: 5,
    studyGroup: "5CS3",
    gpa: 3.1,
    reasons: ["unattended_courses"],
    advisorIndex: 1,
  },
  {
    fullName: "Farida Mostafa",
    studentId: "61-21077",
    major: "UNDECLARED",
    currentSemester: 3,
    studyGroup: "3MET4",
    gpa: 2.4,
    reasons: ["undeclared_major"],
    advisorIndex: 1,
  },
  {
    fullName: "Hamza Wael",
    studentId: "55-30112",
    major: "CS",
    currentSemester: 9,
    studyGroup: "9CS1",
    gpa: 3.95,
    reasons: ["probation", "more_than_two_failed"],
    advisorIndex: 2,
  },
  {
    fullName: "Jana Tamer",
    studentId: "58-12876",
    major: "DMET",
    currentSemester: 7,
    studyGroup: "7DMET1",
    gpa: 2.2,
    reasons: ["transfer"],
    advisorIndex: 2,
  },
  {
    fullName: "Ali Ashraf",
    studentId: "64-10045",
    major: "CS",
    currentSemester: 3,
    studyGroup: "3CS2",
    gpa: 3.72,
    reasons: ["probation"],
    advisorIndex: 3,
  },
  {
    fullName: "Rana Magdy",
    studentId: "55-31940",
    major: "DMET",
    currentSemester: 9,
    studyGroup: "9DMET1",
    gpa: 2.65,
    reasons: ["unattended_courses"],
    advisorIndex: 4,
  },
  {
    fullName: "Mostafa Gamal",
    studentId: "61-22503",
    major: "CS",
    currentSemester: 5,
    studyGroup: "5CS1",
    gpa: 3.3,
    reasons: ["transfer"],
    // Dr. Ahmed Mansour: his draft (33 h) is beyond his 30 h allowance, so his pending extra-hours request EH-0023
    // can really be approved (reqs 83, 87). Nada Essam stays unassigned for the req 14 demo.
    advisorIndex: 0,
  },
  {
    fullName: "Nada Essam",
    studentId: "64-11789",
    major: "DMET",
    currentSemester: 3,
    studyGroup: "3DMET1",
    gpa: 3.4,
    reasons: ["more_than_two_failed"],
    advisorIndex: null,
    enrollmentStatus: "inactive",
  },
];

export const normalStudents = [
  {
    fullName: "Omar Khalil",
    studentId: "58-14002",
    major: "CS",
    currentSemester: 7,
    studyGroup: "7CS1",
    gpa: 1.8,
  },
  {
    fullName: "Salma Adel",
    studentId: "58-14117",
    major: "CS",
    currentSemester: 7,
    studyGroup: "7CS2",
    gpa: 2.1,
  },
  {
    fullName: "Ziad Hisham",
    studentId: "58-14230",
    major: "CS",
    currentSemester: 7,
    studyGroup: "7CS1",
    gpa: 1.5,
  },
  {
    fullName: "Habiba Walid",
    studentId: "58-15311",
    major: "DMET",
    currentSemester: 7,
    studyGroup: "7DMET1",
    gpa: 1.9,
  },
  {
    fullName: "Karim Fathy",
    studentId: "58-15490",
    major: "DMET",
    currentSemester: 7,
    studyGroup: "7DMET2",
    gpa: 2.3,
  },
  {
    fullName: "Lina Sameh",
    studentId: "61-24018",
    major: "CS",
    currentSemester: 5,
    studyGroup: "5CS1",
    gpa: 1.2,
  },
  {
    fullName: "Adham Reda",
    studentId: "61-24155",
    major: "CS",
    currentSemester: 5,
    studyGroup: "5CS2",
    gpa: 2.6,
  },
  {
    fullName: "Mai Osama",
    studentId: "61-25002",
    major: "DMET",
    currentSemester: 5,
    studyGroup: "5DMET1",
    gpa: 2.0,
  },
  {
    fullName: "Yassin Emad",
    studentId: "64-13320",
    major: "CS",
    currentSemester: 3,
    studyGroup: "3CS1",
    gpa: 1.7,
  },
  {
    fullName: "Hana Sherif",
    studentId: "64-13477",
    major: "DMET",
    currentSemester: 3,
    studyGroup: "3DMET1",
    gpa: 2.4,
  },
];

/** "Youssef Ibrahim" -> "youssef.ibrahim@student.guc.edu.eg" */
export const studentEmail = (fullName) =>
  `${fullName.toLowerCase().replace(/\s+/g, ".")}@student.guc.edu.eg`;
