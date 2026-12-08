import crypto from 'node:crypto';
import { ApiError } from '../../utils/ApiError.js';
import { requireActiveAdvisor } from '../../middleware/auth.js';
import { getAction } from './registry.js';
import { isClearYes } from './isClearYes.js';

/**
 * Pending actions (confirm-by-yes). KEPT IN MEMORY in this server process: a restart, or a second server instance,
 * loses them and the user simply asks again. Never stored in the database, never sent to the browser beyond its id.
 *
 *   { id, userId, kind, payload, createdAt, expiresAt (+10 min), baseVersion, requestNo, status }
 *   status: pending | used | cancelled | replaced
 *
 * A pending action runs (confirmPending) ONLY when every check passes, in this order:
 *   1 it belongs to this user          2 it is still pending and not expired
 *   3 this is the user's VERY NEXT chat request after the proposal (requestNo + 1): any other message in between drops it
 *   4 the latest user message is a clear yes (isClearYes)
 *   5 the user may still run this kind (role / student type / active advisor)
 *   then it is marked used (single use), the action's recheck runs, then its execute.
 */

export const PENDING_TTL_MS = 10 * 60 * 1000;
const pending = new Map();
let clock = () => Date.now();

/** TEST ONLY (load check): a fake clock. Never call it in app code. */
export const _setClockForTests = (fn) => {
  clock = fn ?? (() => Date.now());
};
/** TEST ONLY (load check): forget everything. */
export const _resetForTests = () => pending.clear();

setInterval(() => {
  const now = clock();
  for (const [id, p] of pending) if (now > p.expiresAt + PENDING_TTL_MS) pending.delete(id);
}, 5 * 60 * 1000).unref();

function allowed(action, user) {
  if (!action.roles.includes(user?.role)) return false;
  if (user.role === 'student' && action.studentTypes && !action.studentTypes.includes(user.student?.studentType)) return false;
  if (user.role === 'advisor') {
    let blocked = false;
    requireActiveAdvisor({ user }, null, (err) => {
      blocked = Boolean(err);
    });
    if (blocked) return false;
  }
  return true;
}

/** Records a proposal (in memory only) and replaces this user's earlier pending action. ctx = { requestNo } from the chat. */
export function createPending(user, kind, payload, baseVersion, ctx = {}) {
  if (!getAction(kind)) throw new Error(`Unknown action kind ${kind}`);
  const userId = String(user._id);
  for (const p of pending.values()) if (p.userId === userId && p.status === 'pending') p.status = 'replaced';
  const now = clock();
  const entry = {
    id: crypto.randomUUID(),
    userId,
    kind,
    payload,
    createdAt: new Date(now).toISOString(),
    expiresAt: now + PENDING_TTL_MS,
    baseVersion: baseVersion ?? null,
    requestNo: Number.isInteger(ctx.requestNo) ? ctx.requestNo : null,
    status: 'pending',
  };
  pending.set(entry.id, entry);
  return { id: entry.id, expiresAt: new Date(entry.expiresAt).toISOString() };
}

const refuse = (status, reason) => ({ ok: false, status, reason });
const log = (user, kind, result) => console.info(`[assistant] action user=${user?._id} kind=${kind ?? '-'} result=${result}`);

/**
 * Runs a pending action if (and only if) every check passes. Never throws: { ok: true, result } or { ok: false, status, reason }.
 *   ctx = { requestNo, lastUserMessage } from the chat request that is confirming
 */
export async function confirmPending(id, user, ctx = {}) {
  const p = pending.get(String(id ?? ''));
  if (!p) return refuse(404, 'There is no such proposal (it may have expired). Ask again.');
  if (p.userId !== String(user?._id)) {
    log(user, p.kind, 'refused:403');
    return refuse(403, 'This proposal belongs to another user.');
  }
  if (p.status !== 'pending') {
    log(user, p.kind, `refused:${p.status}`);
    return refuse(410, p.status === 'used' ? 'This proposal was already used.' : p.status === 'cancelled' ? 'This proposal was cancelled.' : 'A newer proposal replaced this one.');
  }
  if (clock() > p.expiresAt) {
    p.status = 'expired';
    log(user, p.kind, 'refused:expired');
    return refuse(410, 'This proposal expired (10 minutes). Ask again.');
  }
  if (!Number.isInteger(ctx.requestNo) || p.requestNo === null || ctx.requestNo !== p.requestNo + 1) {
    p.status = 'expired'; // any other message in between drops it
    log(user, p.kind, 'refused:not_next_message');
    return refuse(409, 'A proposal can only be confirmed in your very next message. Ask again.');
  }
  if (!isClearYes(ctx.lastUserMessage)) {
    p.status = 'expired'; // the next message was not a clear yes: the proposal is dropped (a new one is needed)
    log(user, p.kind, 'refused:not_clear_yes');
    return refuse(409, 'Your last message was not a clear yes.');
  }
  const action = getAction(p.kind);
  if (!action || !allowed(action, user)) {
    log(user, p.kind, 'refused:role');
    return refuse(403, 'This change is not available for your account.');
  }

  p.status = 'used'; // single use, before anything runs
  try {
    await action.recheck(p.payload, user, p);
  } catch (err) {
    log(user, p.kind, `refused:recheck_${err?.statusCode ?? 500}`);
    return refuse(err?.statusCode ?? 500, err instanceof ApiError ? err.message : 'Something changed, so nothing was done. Ask again.');
  }
  try {
    const result = await action.execute(p.payload, user);
    log(user, p.kind, 'confirmed');
    return { ok: true, result };
  } catch (err) {
    log(user, p.kind, `failed:${err?.statusCode ?? 500}`);
    return refuse(err?.statusCode ?? 500, err instanceof ApiError ? err.message : 'Something went wrong, so nothing was changed.');
  }
}

/** Cancels this user's pending action. -> { ok, reason? } */
export function cancelPending(id, user) {
  const p = pending.get(String(id ?? ''));
  if (!p || p.userId !== String(user?._id)) return { ok: false, reason: 'There is no such proposal.' };
  if (p.status !== 'pending') return { ok: false, reason: 'This proposal is no longer pending.' };
  p.status = 'cancelled';
  log(user, p.kind, 'cancelled');
  return { ok: true };
}

/** TEST ONLY: one entry's status. */
export const _statusForTests = (id) => pending.get(id)?.status ?? null;
