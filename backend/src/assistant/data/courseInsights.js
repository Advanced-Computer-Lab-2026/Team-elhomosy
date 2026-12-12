/**
 * "Hey Slotify" course insights: STUDENT ESTIMATES, never official (Person A, assistant-owned; no model / seed change).
 * They only rank courses and add "Be careful:" warnings in the course planner; they never remove a course.
 *
 *   difficulty     easy | easy-medium | medium | medium-hard | hard | very-hard   (DIFFICULTY_SCORE)
 *   project        small | medium | big          projects are GROUP work unless projectWork: 'individual'
 *   heavyContent   number of lectures (a lot of material)
 *   toughest       among the hardest courses of the programme
 *   timeConsuming  takes a lot of time (assignments, content)
 *   teamMatters    the team / group matters a lot: pick it early
 *   track          '' for now (later: hardware / software / maths ...)
 *   notes          one short sentence
 * Not rated (unknown): the electives and the seminar (SEMR 1001).
 */

export const ESTIMATE_LABEL = 'student estimates';

export const DIFFICULTY_SCORE = Object.freeze({ easy: 1, 'easy-medium': 2, medium: 3, 'medium-hard': 3.5, hard: 4, 'very-hard': 5 });
export const PROJECT_SIZES = Object.freeze(['small', 'medium', 'big']);

const GERMAN = 'German: it depends on the student; study steadily and do not leave it to the exam.';

export const COURSE_INSIGHTS = Object.freeze({
  // semester 1
  'CSEN 102': { difficulty: 'medium', notes: 'Harder with no programming background.' },
  'MATH 103': { difficulty: 'hard', heavyContent: 24 },
  'CHEMp 102': { difficulty: 'easy' },
  'CHEMt 102': { difficulty: 'easy', project: 'small', notes: 'The project is a presentation.' },
  'PHYS 101': { difficulty: 'medium-hard', notes: 'About 16 lectures, some of them tricky.' },
  'EDPT 201': { difficulty: 'easy' },
  // semester 2
  'MATH 203': { difficulty: 'very-hard', heavyContent: 24, toughest: true, timeConsuming: true },
  'PHYS 202': { difficulty: 'medium-hard' },
  'CSEN 202': { difficulty: 'medium', notes: 'Hard after the midterm.' },
  'ENGD 301': { difficulty: 'medium', timeConsuming: true, notes: 'Many assignments.' },
  'ELCT 201': { difficulty: 'medium', project: 'small' },
  // semester 3
  'MATH 301': { difficulty: 'hard', timeConsuming: true, notes: 'A lot of content.' },
  'PHYSp 301': { difficulty: 'easy' },
  'PHYSt 301': { difficulty: 'hard' },
  'ELCT 301': { difficulty: 'very-hard' },
  'CSEN 301': { difficulty: 'very-hard' },
  // semester 4
  'MATH 401': { difficulty: 'easy' },
  'CSEN 403': { difficulty: 'hard', project: 'medium' },
  'CSIS 402': { difficulty: 'medium' },
  'CSEN 401': { difficulty: 'medium', project: 'big', notes: 'The project is most of the grade.' },
  'ELCT 401': { difficulty: 'very-hard', project: 'small' },
  'COMM 401': { difficulty: 'medium-hard', project: 'small', notes: 'Easy until the midterm, hard after it.' },
  // semester 5
  'MATH 501': { difficulty: 'medium' },
  'DMET 501': { difficulty: 'easy' },
  'CSEN 501': { difficulty: 'medium' },
  'CSEN 503': { difficulty: 'easy', project: 'medium' },
  'CSEN 605': { difficulty: 'easy-medium', project: 'big', notes: 'Hardware-heavy, but not overly difficult.' },
  'CSEN 502': { difficulty: 'very-hard', heavyContent: 22, toughest: true, timeConsuming: true },
  'DMET 502': { difficulty: 'hard', project: 'big', notes: 'Medium content; the project is very difficult.' },
  // semester 6
  'CSEN 601': { difficulty: 'medium', project: 'small' },
  'CSEN 602': { difficulty: 'easy', project: 'medium' },
  'MNGT 601': { difficulty: 'easy' },
  'DMET 602': { difficulty: 'easy', notes: 'Very detailed lectures.' },
  'CSEN 603': { difficulty: 'medium-hard', project: 'big', timeConsuming: true },
  'CSEN 604': { difficulty: 'medium', project: 'medium', projectWork: 'individual' },
  'DMET 601': { difficulty: 'medium' },
  'DMET 603': { difficulty: 'hard' },
  // semester 7
  'CSEN 701': { difficulty: 'medium', project: 'medium' },
  'CSEN 702': { difficulty: 'medium', project: 'small' },
  'CSEN 703': { difficulty: 'very-hard', toughest: true, notes: 'Mentally very demanding.' },
  'CSEN 704': { difficulty: 'easy', project: 'big', teamMatters: true, notes: 'The project is 85% of the mark, in a team of 10: the team matters a lot.' },
  'DMET 702': { difficulty: 'medium' },
  'DMET 703': { difficulty: 'medium' },
  'DMET 704': { difficulty: 'medium-hard' },
  'DMET 706': { difficulty: 'very-hard' },
  // semester 9
  'CSEN 901': { difficulty: 'very-hard', toughest: true },
  'CSEN 903': { difficulty: 'medium', project: 'big', notes: 'The project is very important.' },
  'DMET 901': { difficulty: 'hard' },
  'DMET 902': { difficulty: 'medium' },
  'DMET 904': { difficulty: 'medium' },
  // semester 10 (the seminar SEMR 1001 is not rated)
  'HUMA 1001': { difficulty: 'easy' },
  'CSEN 1001': { difficulty: 'very-hard' },
  'CSEN 1002': { difficulty: 'very-hard', project: 'big', notes: 'The project is very difficult.' },
  'CSEN 1003': { difficulty: 'hard' },
  'DMET 1001': { difficulty: 'medium' },
  'DMET 1002': { difficulty: 'medium' },
  'DMET 1003': { difficulty: 'hard' },
  // English
  'AS 102': { difficulty: 'easy' },
  'SM 101': { difficulty: 'easy' },
  'CPS 402': { difficulty: 'medium', teamMatters: true, notes: 'The group matters a lot.' },
  'RPW 401': { difficulty: 'medium', teamMatters: true, notes: 'The group matters a lot.' },
  // German
  'DE 101': { difficulty: 'medium', notes: GERMAN },
  'DE 202': { difficulty: 'medium', notes: GERMAN },
  'DE 303': { difficulty: 'medium-hard', notes: GERMAN },
  'DE 404': { difficulty: 'medium', notes: GERMAN },
});

/** The insight of a course ({ ...fields, track: '' }), or null when it is not rated. */
export function insightOf(code) {
  const i = COURSE_INSIGHTS[code];
  return i ? { track: '', ...i } : null;
}

/** Points of a course's difficulty (null when unknown). */
export const difficultyScoreOf = (code) => {
  const i = COURSE_INSIGHTS[code];
  return i ? DIFFICULTY_SCORE[i.difficulty] ?? null : null;
};
