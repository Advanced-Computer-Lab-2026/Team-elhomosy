// Previous term (for transcripts/history) and the current term (for schedules).
// The CURRENT term's dates are relative to the moment the seed runs, so its deadlines are still in the future on
// evaluation day (advising deadline in 14 days, swap deadline in 10 days). The academic labels stay Winter 2026/2027.
const DAY = 24 * 60 * 60 * 1000;
const inDays = (n) => new Date(new Date(Date.now() + n * DAY).toISOString().slice(0, 10)); // midnight UTC, like the other dates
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
    termStart: inDays(-75),
    termEnd: inDays(75),
    teachingStart: inDays(-68),
    teachingEnd: inDays(35),
    advisingDeadline: inDays(14), // always in the future on the day the seed runs, so no action is blocked during the demo
    swapDeadline: inDays(10),
    isCurrent: true,
  },
];
