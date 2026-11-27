/**
 * MET & DMET curriculum, taken from the "MET and DMET Curriculum" sheet.
 * Format: [code, name, lecture, tutorial, lab, prerequisites[], placements[[major, semester]], courseType]
 *
 * Assumptions (check with your Product Manager):
 *  - creditHours = lecture + tutorial + lab hours (the sheet's "Total Hours").
 *  - Odd semesters are offered in Winter, even semesters in Spring.
 *  - English courses spread over semesters 1-4, German 1-4 in semesters 1-4.
 *  - Seminar code and the 10 electives are PLACEHOLDERS (the sheet only says "xxxx").
 */
const BOTH = (s) => [['CS', s], ['DMET', s]];
const CS = (s) => [['CS', s]];
const DM = (s) => [['DMET', s]];

const raw = [
  // ---- Semester 1 ----
  ['CSEN 102', 'Introduction to Computer Science', 2, 2, 2, [], BOTH(1)],
  ['MATH 103', 'Mathematics', 4, 4, 0, [], BOTH(1)],
  ['CHEMp 102', 'Chemistry (Practical)', 0, 0, 2, [], BOTH(1)],
  ['CHEMt 102', 'Chemistry (Theory)', 2, 2, 0, [], BOTH(1)],
  ['PHYS 101', 'Physics', 3, 2, 0, [], BOTH(1)],
  ['EDPT 201', 'Production Technology', 1, 2, 0, [], BOTH(1)],
  // ---- Semester 2 ----
  ['MATH 203', 'Mathematics I', 4, 4, 0, ['MATH 103'], BOTH(2)],
  ['PHYS 202', 'Physics II', 3, 2, 0, ['PHYS 101'], BOTH(2)],
  ['CSEN 202', 'Introduction to Computer Programming', 2, 2, 2, ['CSEN 102'], BOTH(2)],
  ['ENGD 301', 'Engineering Drawing & Design', 1, 2, 0, [], BOTH(2)],
  ['ELCT 201', 'Digital Logic Design', 2, 2, 0, [], BOTH(2)],
  // ---- Semester 3 ----
  ['MATH 301', 'Mathematics III', 4, 4, 0, ['MATH 103', 'MATH 203'], BOTH(3)],
  ['PHYSp 301', 'Physics III (Practical)', 0, 0, 2, [], BOTH(3)],
  ['PHYSt 301', 'Physics III (Theory)', 3, 2, 0, ['PHYS 101', 'PHYS 202'], BOTH(3)],
  ['ELCT 301', 'Electric Circuits I', 2, 2, 2, [], BOTH(3)],
  ['CSEN 301', 'Data Structures and Algorithms', 2, 2, 2, ['CSEN 102', 'CSEN 202'], BOTH(3)],
  // ---- Semester 4 ----
  ['MATH 401', 'Mathematics IV: Probability and Statistics', 2, 2, 0, ['MATH 103', 'MATH 203', 'MATH 301'], BOTH(4)],
  ['CSEN 403', 'Concepts of Programming Languages', 2, 2, 0, ['CSEN 202'], BOTH(4)],
  ['CSIS 402', 'Computer Organization and System Programming', 2, 2, 0, ['ELCT 201'], BOTH(4)],
  ['CSEN 401', 'Computer Programming Lab', 2, 0, 2, ['CSEN 202', 'CSEN 301'], BOTH(4)],
  ['ELCT 401', 'Electric Circuits II', 2, 2, 2, ['ELCT 301'], BOTH(4)],
  ['COMM 401', 'Signal and System Theory', 2, 2, 2, ['MATH 103'], BOTH(4)],
  // ---- Semester 5 ----
  ['MATH 501', 'Mathematics V (Discrete Math)', 2, 2, 0, [], BOTH(5)],
  ['DMET 501', 'Introduction to Media Engineering', 2, 2, 0, ['CSEN 202'], BOTH(5)],
  ['CSEN 501', 'Data Base I', 2, 2, 2, [], BOTH(5)],
  ['CSEN 503', 'Introduction to Communication Networks', 2, 2, 0, ['CSEN 301'], BOTH(5)],
  ['CSEN 605', 'Digital System Design', 2, 2, 0, [], BOTH(5)],
  ['CSEN 502', 'Theory of Computation', 4, 2, 0, ['CSEN 202'], CS(5)],
  ['DMET 502', 'Computer Graphics', 2, 2, 2, ['CSEN 202', 'CSEN 301'], [...DM(5), ...CS(7)]],
  // ---- Semester 6 ----
  ['CSEN 601', 'Computer System Architecture', 2, 2, 2, ['ELCT 201', 'CSIS 402'], BOTH(6)],
  ['CSEN 602', 'Operating Systems', 2, 2, 0, ['CSEN 301'], BOTH(6)],
  ['MNGT 601', 'Introduction to Management', 2, 0, 0, [], BOTH(6), 'huma'],
  ['DMET 602', 'Network and Media Lab', 2, 0, 2, ['CSEN 503'], BOTH(6)],
  ['CSEN 603', 'Software Engineering', 2, 0, 2, [], CS(6)],
  ['CSEN 604', 'Data Bases II', 2, 0, 2, ['CSEN 501'], CS(6)],
  ['DMET 601', 'Web Technologies and Usability', 2, 0, 2, ['CSEN 202'], DM(6)],
  ['DMET 603', 'Digital Signal Processing', 2, 2, 0, ['COMM 401'], DM(6)],
  // ---- Semester 7 ----
  ['CSEN 701', 'Embedded System Architecture', 3, 2, 0, [], BOTH(7)],
  ['CSEN 703', 'Analysis and Design of Algorithms', 2, 2, 0, [], CS(7)],
  ['CSEN 702', 'Microprocessors', 3, 2, 0, ['CSEN 601'], CS(7)],
  ['CSEN 704', 'Advanced Computer Lab', 0, 0, 4, [], CS(7)],
  ['DMET 702', 'Visualization and Animation', 3, 2, 2, ['CSEN 202', 'CSEN 301', 'DMET 502'], DM(7)],
  ['DMET 703', 'Video and Audio Technology', 2, 2, 0, ['DMET 603'], DM(7)],
  ['DMET 704', 'Multimedia & Networking', 2, 2, 0, ['CSEN 503'], DM(7)],
  ['DMET 706', 'Advanced Media Lab', 0, 0, 4, [], DM(7)],
  // ---- Semester 8: Bachelor project (no courses in the sheet) ----
  // ---- Semester 9 ----
  ['DMET 901', 'Computer Vision', 2, 2, 0, ['DMET 502'], BOTH(9)],
  ['CSEN 901', 'Artificial Intelligence', 2, 2, 0, ['CSEN 301'], CS(9)],
  ['CSEN 903', 'Advanced Computer Lab', 0, 0, 4, [], CS(9)],
  ['DMET 902', 'Advanced Video Processing', 2, 2, 0, ['DMET 603', 'DMET 703'], DM(9)],
  ['DMET 904', 'Advanced Media Lab', 0, 0, 4, [], DM(9)],
  // ---- Semester 10 ----
  ['HUMA 1001', 'Project Management', 2, 2, 0, [], BOTH(10), 'huma', ['Winter', 'Spring']], // req 60: taken with the bachelor project in Winter or Spring
  ['SEMR 1001', 'Seminar', 2, 0, 0, [], BOTH(10), 'huma', ['Winter', 'Spring']], // placeholder code; req 60 (Winter or Spring)
  ['CSEN 1001', 'Computer and Network Security', 2, 2, 0, [], CS(10)],
  ['CSEN 1002', 'Advanced Computer Lab', 0, 0, 4, [], CS(10)],
  ['CSEN 1003', 'Compiler', 2, 2, 0, ['CSEN 502'], CS(10)],
  ['DMET 1001', 'Image Processing', 2, 2, 0, ['DMET 603'], DM(10)],
  ['DMET 1002', 'Advanced Media Lab', 0, 0, 4, [], DM(10)],
  ['DMET 1003', 'Audio and Acoustics', 2, 2, 0, ['DMET 603', 'COMM 401'], DM(10)],
  // ---- English (core) ----
  ['AS 102', 'English for Academic Purposes', 2, 0, 0, [], BOTH(1)],
  ['SM 101', 'Scientific Methods', 2, 0, 0, [], BOTH(2)],
  ['CPS 402', 'Communication and Presentation Skills', 2, 0, 0, [], BOTH(3)],
  ['RPW 401', 'Research Paper Writing', 2, 0, 0, [], BOTH(4)],
  // ---- German (humanities) - the sheet lists no prerequisites for these ----
  ['DE 101', 'German 1', 4, 0, 0, [], BOTH(1), 'huma'],
  ['DE 202', 'German 2', 4, 0, 0, [], BOTH(2), 'huma'],
  ['DE 303', 'German 3', 4, 0, 0, [], BOTH(3), 'huma'],
  ['DE 404', 'German 4', 4, 0, 0, [], BOTH(4), 'huma'],
];

// 10 electives (placeholder codes/names) for semesters 9 & 10, both majors
const electives = [
  ['CSEN 1076', 'Natural Language Processing'],
  ['CSEN 1082', 'Mobile Application Development'],
  ['CSEN 1095', 'Data Engineering'],
  ['CSEN 1113', 'Cloud Computing'],
  ['CSEN 1121', 'Machine Learning'],
  ['CSEN 1130', 'Blockchain Fundamentals'],
  ['DMET 1050', 'Augmented and Virtual Reality'],
  ['DMET 1061', 'Human-Computer Interaction'],
  ['DMET 1072', '3D Modeling and Rendering'],
  ['DMET 1084', 'Game Design and Development'],
].map(([code, name]) => [code, name, 2, 2, 0, [], [...BOTH(9), ...BOTH(10)], 'elective', ['Winter', 'Spring']]);

const ENGLISH_GERMAN = /^(AS|SM|CPS|RPW|DE) /;

function seasonsFor(code, placements) {
  if (ENGLISH_GERMAN.test(code)) return ['Winter', 'Spring', 'Summer'];
  const set = new Set(placements.map(([, s]) => (s % 2 === 1 ? 'Winter' : 'Spring')));
  return [...set];
}

export const courses = [...raw, ...electives].map(
  ([code, name, lec, tut, lab, prerequisites, placements, courseType = 'core', seasons]) => ({
    code,
    name,
    lectureHours: lec,
    tutorialHours: tut,
    labHours: lab,
    creditHours: lec + tut + lab,
    courseType,
    faculty: 'MET',
    recommendedFor: placements.map(([major, semester]) => ({ major, semester })),
    offeringSeasons: seasons || seasonsFor(code, placements),
    prerequisites,
  })
);
