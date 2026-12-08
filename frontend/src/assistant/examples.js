/**
 * The example questions the panel shows when a chat is empty: 3 per role or student type.
 * Copy of EXAMPLE_QUESTIONS in backend/src/assistant/systemPrompt.js; keep in sync.
 */
export const EXAMPLE_QUESTIONS = Object.freeze({
  normal: ['When is the swap deadline?', 'What is the current term?', 'Which deadlines are coming up?'],
  advising: ['When is the advising deadline?', 'What is the current term?', 'Which deadlines are coming up?'],
  advisor: ['What do I need to do today?', 'Which of my students have no draft yet?', 'Brief me on Youssef Ibrahim.'],
  coordinator: ['What is waiting for my decision?', 'Tell me about EH-0056.', 'Which groups are almost full?'],
  admin: ['Is the next term ready?', 'Which offerings are unpublished?', 'What happens if I move the swap deadline to 10 Dec?'],
});

/** 'normal' | 'advising' for students, otherwise the role (same rule as the backend's audienceOf). */
export const audienceOf = (user) => (user?.role === 'student' ? (user.student?.studentType === 'advising' ? 'advising' : 'normal') : user?.role);

export const examplesFor = (user) => EXAMPLE_QUESTIONS[audienceOf(user)] ?? [];
