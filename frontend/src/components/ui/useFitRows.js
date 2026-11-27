import { useCallback, useLayoutEffect, useRef, useState } from "react";

const PHONE = "(max-width: 600px)";

/**
 * How many whole rows fit in the space a list has been given (a flex child that fills what is left of the screen).
 * Optional helper: a list that does not call it is unchanged.
 *   const fit = useFitRows({ rowHeight: 56, page, onPage });   <div className="ot-fit" ref={fit.ref}> …table… </div>
 * - rowHeight: the one fixed height of a row (px). The rows are then stretched evenly (--fit-row) so the last row meets the footer.
 * - reserve: extra px used by other things inside the region (e.g. group headings). min: fewest rows (default 5).
 * - table (default true): the region holds a DataTable, so its header row and the card border are taken off. headHeight (35, the
 *   real header row; a skeleton header must be the same height) is used until the real header exists.
 * - count (optional): (room px) => rows. Replaces the plain "room / rowHeight" when rows are not all alike (group headings, say).
 * - watch: any value; when it changes (e.g. `loading`, the real table replaces a skeleton) the rows are stretched again to the
 *   size already in use. It never changes that size.
 * - On a phone (<= 600px) nothing is measured: `fallback` rows, natural heights.
 * - page / onPage: when the size changes, onPage(newPage) is called so the first visible row stays on screen.
 * Returns { ref, size, ready }.
 * `ready` turns true once, when the size is FINAL: after the web font is here (document.fonts.ready, at most ~1.5 s) and the
 * region is laid out. A list that waits for `ready` before it asks the server therefore asks once. After that the size only
 * changes when the region is really resized (window, sidebar, filters wrapping): a skeleton swap, the data arriving or a late
 * layout shift in the first moments after a load (a ~0.6 s quiet window) re-stretch the rows but keep the size.
 */
export default function useFitRows({ rowHeight, reserve = 0, min = 5, fallback = 10, table = true, headHeight = 35, watch, count, page = 1, onPage }) {
  const [el, setEl] = useState(null);
  const [size, setSize] = useState(null);
  const live = useRef({ page, onPage, size: null, quietUntil: 0 });
  live.current.page = page;
  live.current.onPage = onPage;
  live.current.count = count;
  const ref = useCallback((node) => setEl(node), []);
  const again = useRef(null);

  useLayoutEffect(() => {
    if (!el) return undefined;
    let alive = true;
    let timer;
    let ro;
    let seen = null; // the header row being watched
    let box = null; // the region's size at the last measure (a callback that changes nothing is not a resize)
    // resize = the region really changed size: the size may change. Otherwise only the rows are stretched to the size in use.
    const measure = (resize) => {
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
        const fits = Math.max(min, live.current.count ? live.current.count(body) : Math.floor(body / rowHeight));
        next = !resize && live.current.size != null ? live.current.size : fits;
        el.style.setProperty("--fit-min", `${head + frame + min * rowHeight}px`);
        // spread what is left evenly over the rows, so no gap is left under the last row
        el.style.setProperty("--fit-row", `${Math.floor((Math.max(body, min * rowHeight) / next) * 64) / 64}px`);
      }
      box = { w: el.clientWidth, h: el.clientHeight };
      const prev = live.current.size;
      if (prev === next) return;
      live.current.size = next;
      if (prev != null) {
        const { page: p, onPage: go } = live.current;
        const keep = Math.floor(((p - 1) * prev) / next) + 1; // the page that still shows the first row of the old page
        if (go && keep !== p) go(keep);
      }
      setSize(next);
    };
    const watchHead = () => {
      const head = el.querySelector("thead");
      if (head && head !== seen) {
        if (seen) ro?.unobserve(seen);
        ro?.observe(head);
        seen = head;
      }
    };
    const onResize = () => {
      clearTimeout(timer);
      timer = setTimeout(() => {
        if (!alive) return;
        const quiet = Date.now() < live.current.quietUntil;
        const moved = !box || box.w !== el.clientWidth || box.h !== el.clientHeight;
        measure(moved && !quiet);
        watchHead();
      }, 120);
    };
    again.current = () => {
      live.current.quietUntil = Date.now() + 600;
      measure(false);
      watchHead();
    };

    // Not before the web font is here (its metrics change the header and the rows), so the first size is the final one.
    let started = false;
    const begin = () => {
      if (!alive || started) return;
      started = true;
      live.current.quietUntil = Date.now() + 600;
      measure(true);
      ro = new ResizeObserver(onResize);
      ro.observe(el);
      watchHead();
    };
    const fonts = document.fonts?.ready;
    if (!fonts || window.matchMedia(PHONE).matches) begin();
    else {
      const cap = setTimeout(begin, 1500);
      fonts.then(() => {
        clearTimeout(cap);
        requestAnimationFrame(begin);
      });
    }
    return () => {
      alive = false;
      again.current = null;
      clearTimeout(timer);
      ro?.disconnect();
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
