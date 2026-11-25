import { useLocation } from "react-router-dom";

/**
 * "Where did I come from?" for every breadcrumb, so a page always offers a way back to the page that opened it
 * (navigation is reversible without the browser's Back button).
 *
 * How it works:
 * - <NavTrail> (in AppLayout) records, for every history entry, the page you arrived from: its URL (with filters and
 *   the open request, e.g. /slot-change-requests?open=...) and its name. Stored per history entry in sessionStorage,
 *   so it survives a refresh and the browser's Back / Forward buttons.
 * - PageHeader starts its breadcrumbs from that page (see smartCrumbs). Sidebar clicks start fresh (state.nav).
 * - A link can still say it explicitly: <Link to={...} state={useBackLink("Slot changes")}>.
 */

const STORE_KEY = "ot-nav-trail";
const MAX = 300; // entries kept per map

function load() {
  try {
    const s = JSON.parse(sessionStorage.getItem(STORE_KEY));
    if (s && s.byKey && s.byUrl && s.titles) return s;
  } catch {
    /* storage unavailable or corrupt */
  }
  return { byKey: {}, byUrl: {}, titles: {} };
}
const store = load();
const trim = (map) => {
  const keys = Object.keys(map);
  for (let i = 0; i < keys.length - MAX; i += 1) delete map[keys[i]];
};
const save = () => {
  trim(store.byKey);
  trim(store.byUrl);
  trim(store.titles);
  try {
    sessionStorage.setItem(STORE_KEY, JSON.stringify(store));
  } catch {
    /* storage unavailable: the trail still works until a refresh */
  }
};

const pathOf = (url) => (url ?? "").split("?")[0];
const under = (pathname, base) => pathname === base || pathname.startsWith(`${base}/`);

/** Remember a page's name for its history entry (PageHeader calls this). */
export function rememberTitle(key, title) {
  if (!key || !title || store.titles[key] === title) return;
  store.titles[key] = title;
  save();
}

/**
 * Record a navigation (NavTrail calls this once per new history entry).
 * prev/next = { key, url, pathname }; type = "PUSH" | "REPLACE" | "POP"; fresh = sidebar click; labelOf(pathname)
 * gives a list page's sidebar name.
 */
export function recordVisit({ prev, next, type, fresh, labelOf }) {
  if (!prev || prev.key === next.key || type === "POP") return; // Back/Forward: the entry already has its origin
  const inherit = () => {
    if (store.byKey[prev.key]) store.byKey[next.key] = store.byKey[prev.key];
    if (store.titles[prev.key] && !store.titles[next.key]) store.titles[next.key] = store.titles[prev.key];
  };
  // Same page with other filters / another open request, or a redirect: keep the origin we had
  if (type === "REPLACE" || prev.pathname === next.pathname) {
    inherit();
    save();
    return;
  }
  if (fresh || prev.pathname === "/login") {
    delete store.byKey[next.key];
    save();
    return;
  }
  // Went back to the page we came from (e.g. clicked the first breadcrumb): reuse that page's own origin,
  // so two pages never send each other back and forth.
  let from;
  if (store.byKey[prev.key]?.to === next.url) {
    from = store.byUrl[next.url] ?? null;
  } else {
    from = {
      label: labelOf(prev.pathname) || store.titles[prev.key] || "Back",
      to: prev.url,
    };
  }
  if (from) {
    store.byKey[next.key] = from;
    store.byUrl[next.url] = from;
  } else {
    delete store.byKey[next.key];
  }
  save();
}

/** The page this one was opened from: { label, to } or null. An explicit link state wins. */
export default function useCameFrom() {
  const { state, key } = useLocation();
  const explicit = state?.from;
  if (explicit?.label && explicit?.to) return explicit;
  return store.byKey[key] ?? null;
}

/** For a link that wants to name its own page: <Link state={useBackLink("Slot changes")} ...>. */
export function useBackLink(label) {
  const { pathname, search } = useLocation();
  return { from: { label, to: pathname + search } };
}

/** The chain of origins: where this page came from, where THAT page came from, ... (at most 6, no repeats). */
function chainFrom(from) {
  const chain = [];
  const seen = new Set();
  let o = from;
  while (o && chain.length < 6 && !seen.has(o.to)) {
    chain.push(o);
    seen.add(o.to);
    o = store.byUrl[o.to];
  }
  return chain;
}

/** The URL (filters kept) of the page at `pathname` among the pages this one was opened through, or null (BackLink). */
export function originAt(from, pathname) {
  return chainFrom(from).find((o) => pathOf(o.to) === pathname)?.to ?? null;
}

/**
 * The breadcrumbs a page shows, given the ones it asks for and where the user came from (and where that page came
 * from, and so on):
 * - no origin, or the origin is this page or one of its own sub-pages (going back up): the page's own breadcrumbs;
 * - a crumb that is one of the pages walked through links to the exact URL left (filters, page, open request kept);
 * - the first crumb is replaced by the page the walk started from when that page is not already a crumb:
 *   "Slot changes › Ali Ashraf", "Exit exams › Ali › Academic history", "Slot changes › Ali › Draft schedule".
 */
export function smartCrumbs(crumbs, from, pathname) {
  if (!crumbs?.length || !from) return crumbs;
  const fromPath = pathOf(from.to);
  if (fromPath === pathname || under(fromPath, pathname)) return crumbs;
  const chain = chainFrom(from);
  let lastMatched = -1; // index in the chain of the oldest origin that is also a crumb
  const out = crumbs.map((c) => {
    if (!c.to) return c;
    const k = chain.findIndex((o) => pathOf(o.to) === pathOf(c.to));
    if (k < 0) return c;
    lastMatched = Math.max(lastMatched, k);
    return { ...c, to: chain[k].to };
  });
  const start = chain[lastMatched + 1]; // the page the walk started from, if it is not a crumb yet
  const rootMatched = out[0].to && chain.some((o) => pathOf(o.to) === pathOf(out[0].to));
  if (start && !rootMatched) out[0] = { label: start.label, to: start.to };
  return out;
}
