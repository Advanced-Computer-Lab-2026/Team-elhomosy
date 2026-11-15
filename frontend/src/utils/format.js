// The one way the app writes dates, money and hours (see .claude/skills/guc-ui, section 6).
//   formatDate('2026-11-12')         -> "12 Nov 2026"
//   formatDateTime('2026-11-12T14:30') -> "12 Nov 2026, 14:30"
//   formatMoney(2400)                -> "EGP 2,400"
//   formatHours(3)                   -> "3 h"

export const formatDate = (d) => (d ? new Date(d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—');

export const formatDateTime = (d) =>
  d
    ? `${formatDate(d)}, ${new Date(d).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit', hour12: false })}`
    : '—';

export const formatMoney = (n) => `EGP ${Number(n ?? 0).toLocaleString('en-US')}`;

export const formatHours = (n) => `${n ?? 0} h`;
