/**
 * Module 11: coming back to a meeting. Leaving the Meetings tab through one of its links remembers the meeting, so the
 * other page can offer "Back to meeting notes"; a note or ticks not saved yet are kept too. Browser tab only
 * (sessionStorage), per user, gone when the tab closes.
 */
const RETURN_KEY = 'slotify.returnToMeeting';
const draftKey = (id) => `slotify.meetingDraft.${id}`;
export const RETURN_EVENT = 'slotify:return-to-meeting';

const read = (key) => {
  try {
    return JSON.parse(sessionStorage.getItem(key));
  } catch {
    return null; // storage unavailable
  }
};
const write = (key, value) => {
  try {
    if (value == null) sessionStorage.removeItem(key);
    else sessionStorage.setItem(key, JSON.stringify(value));
  } catch {
    /* storage unavailable: the links still work */
  }
};

export const readReturn = () => read(RETURN_KEY);
/** value: { meetingId, name, userId } or null */
export const setReturn = (value) => {
  write(RETURN_KEY, value);
  window.dispatchEvent(new Event(RETURN_EVENT));
};

export const readDraft = (id) => read(draftKey(id));
export const saveDraft = (id, value) => write(draftKey(id), value);
