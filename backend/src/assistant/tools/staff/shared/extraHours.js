import { ApiError } from '../../../../utils/ApiError.js';
import { ExtraHoursRequest } from '../../../../models/index.js';
import { getExtraHoursRequest } from '../../../../controllers/m08-extra-hours.controller.js';
import { callHandler } from './callHandler.js';

/**
 * Hey Slotify staff tools (Person B): one extra-hours request exactly as its page shows it (Module 8, reqs 84 and 87),
 * including the live approval checks (`liveChecks`, pending requests only). Shared by the brief and the note drafter.
 * READ-ONLY.
 */

/** "eh 56", "EH-0056", "EH56" -> "EH-0056" (the stored form). */
export function toReference(text) {
  const digits = String(text).match(/\d+/)?.[0];
  if (!digits) throw new ApiError(400, 'Give the request number, like EH-0056');
  return `EH-${digits.padStart(4, '0')}`;
}

/** The request as the page receives it: { _id, reference, student, advisor, courses, totalHours, amount, decision, liveChecks, ... }. */
export async function loadExtraHoursRequest(referenceText, user) {
  const reference = toReference(referenceText);
  const found = await ExtraHoursRequest.findOne({ reference }, '_id').lean();
  if (!found) throw new ApiError(404, `There is no extra-hours request ${reference}`);
  const body = await callHandler(getExtraHoursRequest, { params: { id: String(found._id) }, user });
  const r = body?.request;
  if (!r || !r.reference) throw new ApiError(500, 'The extra-hours page changed its data, so the assistant needs an update');
  return r;
}

export const egp = (n) => `EGP ${Number(n ?? 0).toLocaleString('en-US')}`;
export const plural = (n, one, many = `${one}s`) => `${n} ${n === 1 ? one : many}`;
