import { useCallback, useLayoutEffect, useRef, useState } from "react";

const PHONE = "(max-width: 600px)";

/**
 * How many whole rows fit in the space a list has been given (a flex child that fills what is left of the screen).
 * Optional helper: a list that does not call it is unchanged.
 *   const fit = useFitRows({ rowHeight: 56, page, onPage });   <div className="ot-fit" ref={fit.ref}> …table… </div>
 * - rowHeight: the one fixed height of a row (px). The rows are then stretched evenly (--fit-row) so the last row meets the footer.
 * - reserve: extra px used by other things inside the region (e.g. group headings). min: fewest rows (default 5).
 * - table (default true): the region holds a DataTable, so its header row and the card border are taken off (headHeight is used
 *   until the real header exists). Pass false for a plain list.
 * - count (optional): (room px) => rows. Replaces the plain "room / rowHeight" when rows are not all alike (group headings, say).
 * - watch: any value; the size is measured again when it changes (e.g. `loading`, when the real table replaces a skeleton).
 * - On a phone (<= 600px) nothing is measured: `fallback` rows, natural heights.
 * - page / onPage: when the size changes, onPage(newPage) is called so the first visible row stays on screen.
 * Returns { ref, size, ready }. ready is false until the first measure (a server-paged list waits for it).
 * Measured again (debounced) whenever the region is resized: window, sidebar, filters wrapping, …
 */
export default function useFitRows({ rowHeight, reserve = 0, min = 5, fallback = 10, table = true, headHeight = 41, watch, count, page = 1, onPage }) {
  const [el, setEl] = useState(null);
  const [size, setSize] = useState(null);
  const live = useRef({ page, onPage, size: null });
  live.current.page = page;
  live.current.onPage = onPage;
  live.current.count = count;
  const ref = useCallback((node) => setEl(node), []);
  const again = useRef(null);

  useLayoutEffect(() => {
    if (!el) return undefined;
    const measure = () => {
      let next = fallback;
      if (window.matchMedia(PHONE).matches) {
        el.style.removeProperty("--fit-row");
        el.style.removeProperty("--fit-min");
      } else {
        const cs = getComputedStyle(el);
        const room = el.clientHeight - parseFloat(cs.paddingTop) - parseFloat(cs.paddingBottom) - reserve;
        const head = table ? el.querySelector("thead")?.offsetHeight ?? headHeight : 0;
        const frame = table ? 2 : 0; // the card's border
        const body = room - head - frame;
        next = Math.max(min, live.current.count ? live.current.count(body) : Math.floor(body / rowHeight));
        el.style.setProperty("--fit-min", `${head + frame + min * rowHeight}px`);
        // spread what is left evenly over the rows, so no gap is left under the last row
        el.style.setProperty("--fit-row", `${Math.floor((Math.max(body, min * rowHeight) / next) * 64) / 64}px`);
      }
      const prev = live.current.size;
      live.current.size = next;
      if (prev != null && prev !== next) {
        const { page: p, onPage: go } = live.current;
        const keep = Math.floor(((p - 1) * prev) / next) + 1; // the page that still shows the first row of the old page
        if (go && keep !== p) go(keep);
      }
      setSize(next);
    };
    let timer;
    let seen = null; // the header row being watched: its height changes when the web font arrives
    const ro = new ResizeObserver(() => {
      clearTimeout(timer);
      timer = setTimeout(run, 120);
    });
    function run() {
      measure();
      const head = el.querySelector("thead");
      if (head && head !== seen) {
        if (seen) ro.unobserve(seen);
        ro.observe(head);
        seen = head;
      }
    }
    again.current = run;
    run();
    ro.observe(el);
    document.fonts?.ready.then(run);
    return () => {
      again.current = null;
      clearTimeout(timer);
      ro.disconnect();
    };
  }, [el, rowHeight, reserve, min, fallback, table, headHeight]);

  useLayoutEffect(() => {
    again.current?.();
  }, [watch]);

  // A short list: its footer ("Showing 1-3 of 3" + the page buttons, the next sibling .ot-fit-foot) sits right under the
  // last row instead of at the bottom of the screen. A full page has no slack, so its footer stays at the bottom.
  // transform (not a margin), so moving the footer never changes the space the list is measured in.
  useLayoutEffect(() => {
    const foot = el?.nextElementSibling;
    if (!foot?.classList.contains("ot-fit-foot")) return;
    if (window.matchMedia(PHONE).matches) {
      foot.style.transform = "";
      return;
    }
    const used = Array.from(el.children).reduce((n, c) => n + c.offsetHeight, 0);
    const slack = Math.floor(el.clientHeight - used);
    foot.style.transform = slack > 4 ? `translateY(-${slack}px)` : "";
  });

  return { ref, size: size ?? fallback, ready: size != null };
}
