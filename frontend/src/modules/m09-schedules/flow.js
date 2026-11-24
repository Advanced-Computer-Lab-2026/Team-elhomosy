/**
 * The advising-students scheduling flow, shown as FlowSteps on the LISTS (Assign groups with nothing open, Advising
 * schedules). Once a student is open, the pages show that student's own steps instead (StudentScheduleSteps).
 */
export const ADVISING_FLOW = [
  { label: 'Pick a student', to: '/advising-students?status=Not%20Started' }, // courses are chosen on each student's page
  { label: 'Assign groups', to: '/assign-groups' },
  { label: 'Review & process', to: '/advising-schedules' },
];
