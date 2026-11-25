import { Link, useLocation } from "react-router-dom";
import useCameFrom, { originAt } from "../../hooks/useCameFrom";
import cx from "./cx";
import "./backlink.css";

const pathOf = (url) => String(url ?? "").split(/[?#]/)[0];

/**
 * Where "← <parent>" leads: the parent page as the user left it (filters, tab, page), else the parent itself.
 *  1. location.state.from (a URL string, or { to } from useBackLink) when it is the parent page;
 *  2. otherwise the pages this one was opened through (hooks/useCameFrom.js), e.g. list → student → step 1 → step 2;
 *  3. otherwise `to` (opened directly: a refresh, a notification link, a pasted URL).
 * Never history.back(): the result is always the logical parent.
 */
export function useBackHref(to) {
  return useSavedParent(to) ?? to;
}

/** The saved URL of the page at `to` if this page was opened from it (steps 1-2 above), else null. */
export function useSavedParent(to) {
  const { state } = useLocation();
  const trail = useCameFrom();
  const parent = pathOf(to);
  const saved = typeof state?.from === "string" ? state.from : state?.from?.to;
  if (saved && pathOf(saved) === parent) return saved;
  return originAt(trail, parent);
}

/**
 * "← Advising students": a small muted link above the page title of every level-1+ page (never on a sidebar page,
 * never inside a modal or drawer). Rendered as a real link, so it also works with the keyboard and a middle click.
 *   <BackLink to="/advising-students" label="Advising students" />
 */
export default function BackLink({ to, label, className }) {
  const href = useBackHref(to);
  return (
    <Link to={href} className={cx("ot-backlink", className)}>
      <span aria-hidden="true">←</span> {label}
    </Link>
  );
}
