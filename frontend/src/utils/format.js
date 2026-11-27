// The ONE place that decides how dates, times and money look (UI audit G1, G2).
//   formatDate('2026-11-27')          -> "27 Nov 2026"
//   formatDateTime('2026-11-27T12:30') -> "27 Nov 2026, 14:30"   (24-hour, Cairo time)
//   formatMoney(1000)                 -> "EGP 1,000"
// Use these instead of writing a new toLocaleDateString call in a page.

export const TIME_ZONE = 'Africa/Cairo';

export const formatDate = (value, empty = '—') =>
  value ? new Date(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: TIME_ZONE }) : empty;

export const formatDateTime = (value, empty = '—') =>
  value
    ? new Date(value).toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: TIME_ZONE })
    : empty;

export const formatMoney = (amount) => `EGP ${Number(amount ?? 0).toLocaleString('en-US')}`;
