// Previous term (for transcripts/history) and the current term (for schedules).
export const terms = [
  {
    academicYear: '2025/2026',
    season: 'Spring',
    termStart: new Date('2026-02-07'),
    termEnd: new Date('2026-06-30'),
    teachingStart: new Date('2026-02-14'),
    teachingEnd: new Date('2026-05-28'),
    advisingDeadline: new Date('2026-02-28'),
    swapDeadline: new Date('2026-02-21'),
    isCurrent: false,
  },
  {
    academicYear: '2026/2027',
    season: 'Winter',
    termStart: new Date('2026-09-12'),
    termEnd: new Date('2027-01-31'),
    teachingStart: new Date('2026-09-19'),
    teachingEnd: new Date('2026-12-31'),
    advisingDeadline: new Date('2026-12-15'), // after the Sprint 2 evaluations, so actions aren't blocked during the demo
    swapDeadline: new Date('2026-12-15'),
    isCurrent: true,
  },
];
