import { defineTool, ACTION_TYPES, CARD } from '../../contracts.js';
import { DAYS } from '../../../constants/enums.js';
import { openAction, targetId } from '../system/pages.js';
import { cairoNow, classesOn, freeSlots, nextClass, openItems, resolveDay, upcomingDeadlines, visibleSchedule, weekOf } from '../../services/studentContext.js';

/**
 * Students' everyday tools (Person A), both student types: my week, my status, today's briefing. Read-only.
 * Req 31: only the schedule the student is allowed to see.
 */

const scheduleAction = { type: ACTION_TYPES.OPEN, label: 'Open Weekly schedule', to: '/my-schedule' };
const classText = (c) => `${c.code} ${c.type} ${c.startTime}–${c.endTime} (slot ${c.slot ?? '?'}) in ${c.room}`;
const none = { type: 'object', properties: {}, additionalProperties: false };

// ---------------------------------------------------------------- student_my_week

const studentMyWeek = defineTool({
  name: 'student_my_week',
  description:
    "The student's own visible schedule (Africa/Cairo time, teaching days Saturday to Thursday). question 'next' = the next class from now; 'day' = the classes of a day; 'free' = the free slots of a day. day = a weekday, 'today' or 'tomorrow'. Use it for ANY question about classes, times, rooms or free time.",
  roles: ['student'],
  input: {
    type: 'object',
    properties: {
      day: { type: 'string', enum: [...DAYS, 'today', 'tomorrow'] },
      question: { type: 'string', enum: ['next', 'day', 'free'] },
    },
    additionalProperties: false,
  },
  run: async (input, user) => {
    const { schedule, why } = await visibleSchedule(user);
    if (!schedule) return { summary: `There is no schedule to show yet. ${why}`, data: { visible: false, why }, actions: [scheduleAction] };
    const week = weekOf(schedule);
    const question = input.question ?? (input.day ? 'day' : 'next');
    const day = resolveDay(input.day);

    if (question === 'next') {
      const next = nextClass(week);
      const now = cairoNow();
      return {
        summary: next ? `Your next class is ${next.when === 'today' || next.when === 'tomorrow' ? next.when : `on ${next.when}`}: ${next.name ? `${next.name} · ` : ''}${classText(next)}.` : 'There are no classes in your schedule.',
        data: { visible: true, now: { day: now.day, time: `${String(Math.floor(now.minutes / 60)).padStart(2, '0')}:${String(now.minutes % 60).padStart(2, '0')}`, timeZone: 'Africa/Cairo' }, next },
        // the next class's cell on Weekly Schedule (week.slot.<day>.<slot>)
        actions: [next?.slot ? openAction(user, 'weekly_schedule', scheduleAction.label, targetId('week.slot', next.day, next.slot), {}, scheduleAction) : scheduleAction],
      };
    }
    if (day === 'Friday') return { summary: 'Friday is off: there are no classes on Fridays.', data: { visible: true, day, classes: [], free: [] }, actions: [scheduleAction] };

    const classes = classesOn(week, day);
    const free = freeSlots(week, day);
    if (question === 'free') {
      return {
        summary: free.length === 5 ? `${day} is completely free.` : free.length ? `On ${day} you are free in slot${free.length === 1 ? '' : 's'} ${free.map((s) => `${s.slot} (${s.start}–${s.end})`).join(', ')}.` : `${day} has no free slot.`,
        data: { visible: true, day, free, classes },
        actions: [scheduleAction],
      };
    }
    return {
      summary: classes.length ? `${day}: ${classes.map(classText).join('; ')}.` : `You have no classes on ${day}.`,
      data: { visible: true, day, classes, free },
      actions: [scheduleAction],
      cards: classes.length
        ? [{ type: CARD.LIST, title: day, items: classes.map((c) => ({ label: `${c.startTime}–${c.endTime} · ${c.code} ${c.type}`, detail: `${c.name} · ${c.room} · slot ${c.slot ?? '?'}` })) }]
        : undefined,
    };
  },
});

// ---------------------------------------------------------------- student_my_status

async function statusOf(user) {
  const { term, schedule, why } = await visibleSchedule(user);
  const open = await openItems(user, term);
  return { term, schedule, why, ...open };
}

const studentMyStatus = defineTool({
  name: 'student_my_status',
  description:
    "Where the student's schedule stands (the workflow status and the step it is waiting for, exact app names) and the things that need the student: an open swap request and the swap deadline (normal), pending slot changes, extra hours to pay, preferences not sent, a schedule to review (advising), and unread notifications. Each item has a link.",
  roles: ['student'],
  input: none,
  run: async (_input, user) => {
    const s = await statusOf(user);
    const status = s.workflow.status ?? 'Not Started';
    return {
      summary: `Status: ${status}${s.workflow.blockingStep ? ` (${s.workflow.blockingStep})` : ''}. ${s.items.length ? `Waiting for you: ${s.items.map((i) => i.label).join('; ')}.` : 'Nothing is waiting for you.'}${s.schedule ? '' : ` ${s.why}`}`,
      data: { status, blockingStep: s.workflow.blockingStep, scheduleVisible: Boolean(s.schedule), items: s.items, unreadNotifications: s.unread },
      actions: s.items.slice(0, 1).map((i) => ({ type: ACTION_TYPES.OPEN, label: `Open ${i.label}`, to: i.to, ...(i.highlight && { highlight: i.highlight }) })),
      cards: [{ type: CARD.CHECKLIST, title: `Status: ${status}`, items: s.items.map((i) => ({ label: i.label, done: false, detail: i.detail })) }],
    };
  },
});

// ---------------------------------------------------------------- student_today_briefing

const studentTodayBriefing = defineTool({
  name: 'student_today_briefing',
  description: "What the student has today: today's classes (Cairo time), deadlines in the next 7 days and the top 5 things waiting for them.",
  roles: ['student'],
  input: none,
  run: async (_input, user) => {
    const s = await statusOf(user);
    const today = cairoNow().day;
    const classes = s.schedule ? classesOn(weekOf(s.schedule), today) : [];
    const deadlines = s.term ? upcomingDeadlines(s.term) : [];
    const items = s.items.slice(0, 5);
    const lines = [
      ...classes.map((c) => ({ label: `${c.startTime} ${c.code} ${c.type}`, done: false, detail: `${c.name} · ${c.room}` })),
      ...deadlines.map((d) => ({ label: `${d.name === 'swap' ? 'Swap' : 'Advising'} deadline ${d.daysLeft === 0 ? 'today' : `in ${d.daysLeft} day${d.daysLeft === 1 ? '' : 's'}`}`, done: false, detail: d.label })),
      ...items.map((i) => ({ label: i.label, done: false, detail: i.detail })),
    ];
    return {
      summary: `${today === 'Friday' ? 'Friday is off.' : classes.length ? `Today (${today}): ${classes.map((c) => `${c.startTime} ${c.code}`).join(', ')}.` : `No classes today (${today}).`} ${
        deadlines.length ? `Deadlines this week: ${deadlines.map((d) => `${d.name} on ${d.label}`).join(', ')}.` : 'No deadline in the next 7 days.'
      } ${items.length ? `To do: ${items.map((i) => i.label).join('; ')}.` : 'Nothing waiting for you.'}`,
      data: { today, classes, deadlines, items },
      actions: items.length ? [{ type: ACTION_TYPES.OPEN, label: `Open ${items[0].label}`, to: items[0].to, ...(items[0].highlight && { highlight: items[0].highlight }) }] : [scheduleAction],
      cards: [{ type: CARD.CHECKLIST, title: `Today, ${today}`, items: lines }],
    };
  },
});

export default [studentMyWeek, studentMyStatus, studentTodayBriefing];
