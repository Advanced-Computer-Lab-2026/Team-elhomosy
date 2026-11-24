/** The normal-students scheduling flow, shown as FlowSteps on Templates and Study groups. */
export const NORMAL_FLOW = [
  { label: 'Templates', to: '/templates' },
  { label: 'Study groups', to: '/student-groups' },
  { label: 'Students get their week' },
];

/** "7CS1" -> { semester: '7', major: 'CS', groupNumber: '1' }; null when the label has another shape. */
export function parseStudyGroup(label) {
  const m = /^(\d+)([A-Z]+)(\d+)$/.exec(label ?? '');
  return m ? { semester: m[1], major: m[2], groupNumber: m[3] } : null;
}
