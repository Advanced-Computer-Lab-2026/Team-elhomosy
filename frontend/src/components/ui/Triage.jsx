import { Fragment, createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import Icon from "./Icon";
import Alert from "./Alert";
import { Skeleton } from "./Skeleton";
import useApi from "../../hooks/useApi";
import { invalidateShared, putShared } from "../../api/sharedRead";
import Modal from "./Modal";
import Button from "./Button";
import NotificationBell from "./NotificationBell";
import { PageHeaderExtra } from "./PageHeader";
import cx from "./cx";
import { FilterButton } from "./FilterMenu";
import "./triage.css";

/**
 * Split triage for every request list (slot changes, removals, extra hours, exit exams, graduation plans):
 * the list stays on the left, the open request shows on the right, and the decision bar stays pinned at the
 * bottom of the request, so a reviewer moves through requests without going back.
 *
 *   const triage = useTriageSelection(items, { isPending: (r) => r.status === "pending" });
 *   <TriageLayout title="Slot changes" search={<SearchBar …/>} activeFilters={2}
 *     filters={{ defs: [{ id, label, options, multiple }], values, onChange, extra: [{ id, label, summary, content, onClear }] }}
 *     items={items} openId={triage.openId}
 *     onOpen={triage.select} renderRow={(r) => ({ title, sub, meta, pending })} pager={{ page, total, pageSize, onChange }}>
 *     <TriageDetail crumb="Slot changes / Malak" title="…" status={<StatusBadge …/>}
 *       decision={<DecisionBar note={note} onNote={setNote}>…buttons…</DecisionBar>}>
 *       …the request…
 *     </TriageDetail>
 *   </TriageLayout>
 *
 * The open request lives in the URL (?open=<id>), so refresh, Back and shared links keep it.
 * The filters sit behind one "Filters" button next to the search (with the number of active filters on it); it
 * opens a dropdown with a collapsible section per filter (checkbox lists); active filters show as chips.
 * Phones (≤ 760px) show the list first; opening a request shows it full width with a Back link.
 * Optional: `tools` = a full-width row above the search (e.g. a term picker); `footer` = text for the list's footer
 * (e.g. "9 offerings · 2 drafts"), shown instead of "Showing 1–9 of 9", with the page buttons only when there are
 * more pages. Without them the layout is exactly as before.
 * Optional: `groupOf` = (item) => label; a small uppercase sub-heading ("TO FINISH · 3") is drawn above the first
 * item of each label. Items must already be sorted by group. Without it the list is exactly as before.
 */

const PHONE_QUERY = "(max-width: 760px)";
const isPhone = () => typeof window !== "undefined" && Boolean(window.matchMedia?.(PHONE_QUERY).matches);
const TriageContext = createContext({ close: () => {} });
const ROW_HEIGHT = 67; // one list row (two lines + padding), used until a real row can be measured

/**
 * How many requests fit in the list without scrolling. Pages keep it in state and use it as the page size, so a
 * longer list goes to the next page instead of scrolling:
 *   const [pageSize, setPageSize] = useState(fitPageSize);  …  <TriageLayout onPageSizeChange={setPageSize} …/>
 */
export const fitPageSize = () =>
  typeof window === "undefined" ? 8 : Math.max(3, Math.floor((window.innerHeight - 290) / ROW_HEIGHT));

/**
 * The detail of a request, loaded with useApi: it keeps the previous request on screen (dimmed, with a slim line) until the next one
 * arrives, and takes what the page fetched together with the list (primeTriageDetail) so the first request opens WITH the list.
 *   const q = useTriageDetail("slot", id, (id, signal) => parallel({ request: …, alts: … }));
 *   <PageState request={q} skeleton={<TriageDetailSkeleton />} errorTitle="Could not open this request">{(d) => …}</PageState>
 * A decision calls resetTriageDetails() so the next view of a request is read again.
 */
const detailKey = (kind, id) => `api:triage:${kind}:${JSON.stringify([id])}`;
const lastDetail = new Map(); // kind -> the last request that was on screen, so the next one can replace it without a gap
export function useTriageDetail(kind, id, load, { keepPrevious = true } = {}) {
  const q = useApi((signal) => load(id, signal), [id], { cache: `triage:${kind}`, ttl: 3000 });
  if (q.ready && !q.error) lastDetail.set(kind, q.data);
  const previous = keepPrevious && !q.ready && !q.error ? lastDetail.get(kind) : undefined;
  // Another request was chosen (the page remounts the detail for it): the old one stays, dimmed, until the new one is here.
  if (previous !== undefined) return { ...q, data: previous, ready: true, loading: false, refreshing: true };
  return q;
}
export const primeTriageDetail = (kind, id, value) => putShared(detailKey(kind, id), value);
export const resetTriageDetails = () => invalidateShared("api:triage:");
/**
 * First view of a split page: once the list is here, load the request that opens by itself (the one in ?open=, else the first on a
 * wide screen) and hand it to the detail, so both panes appear together. The detail failing is not an error of the page.
 */
export async function primeFirstDetail(kind, items, openId, load, getId = (item) => item._id) {
  const id = openId || (items.length && !isPhone() ? getId(items[0]) : null);
  if (!id) return;
  try {
    primeTriageDetail(kind, id, await load(id));
  } catch {
    /* the detail pane shows its own error */
  }
}

/** The right pane while the page loads (and the detail's own skeleton): the title, a few facts, two blocks. */
export function TriageDetailSkeleton() {
  return (
    <div className="ot-tri-detail" role="status" aria-busy="true" aria-label="Loading">
      <div className="ot-tri-detail__scroll" aria-hidden="true">
        <Skeleton width="55%" height={24} />
        <Skeleton width="35%" height={14} />
        <div className="ot-tri-facts">
          {[0, 1, 2, 3].map((i) => (
            <div key={i} className="ot-skelkv">
              <Skeleton width={70} height={11} />
              <Skeleton width="80%" height={14} />
            </div>
          ))}
        </div>
        <Skeleton width="100%" height={120} />
        <Skeleton width="100%" height={80} />
      </div>
    </div>
  );
}

/** Wrap a detail's content: while the next request loads, the old one stays, dimmed, with a slim line (and can't be clicked). */
export function TriageRefreshing({ active, children }) {
  return (
    <div className={cx("ot-tri-wrap", active && "is-refreshing")}>
      {active && <span className="ot-pstate__bar" role="progressbar" aria-label="Updating" />}
      {children}
    </div>
  );
}

/** A list row in the shape of a real one (the same markup, so its height is the real row height). */
function SkeletonRow({ i }) {
  const text = (w) => (
    <span className="ot-skel ot-skel--text" style={{ width: w }}>
      {"\u00A0"}
    </span>
  );
  return (
    <div className="ot-tri-row ot-tri-row--skel" aria-hidden="true">
      <span className="ot-tri-row__dot" />
      <span className="ot-tri-row__main">
        <span className="ot-tri-row__top">
          <span className="ot-tri-row__title">{text(`${58 - ((i * 11) % 22)}%`)}</span>
          <span className="ot-tri-row__meta">{text(26)}</span>
        </span>
        <span className="ot-tri-row__sub">{text(`${72 - ((i * 7) % 24)}%`)}</span>
      </span>
    </div>
  );
}

/** "5m", "3h", "2d", then a date: how long a request has been waiting. */
export function timeAgo(value) {
  if (!value) return "";
  const minutes = Math.max(1, Math.round((Date.now() - new Date(value).getTime()) / 60000));
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days}d`;
  return new Date(value).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Africa/Cairo" });
}

/**
 * The open request, kept in ?open=<id>. On a wide screen the first request opens by itself.
 * nextAfter() = the id of the next request still waiting for a decision (to move on after deciding).
 */
export function useTriageSelection(items, { isPending, getId = (item) => item._id } = {}) {
  const [params, setParams] = useSearchParams();
  const openId = params.get("open");

  const select = useCallback(
    (id, { replace = false } = {}) => {
      setParams(
        (prev) => {
          const next = new URLSearchParams(prev);
          if (id) next.set("open", id);
          else next.delete("open");
          return next;
        },
        { replace }
      );
    },
    [setParams]
  );

  const firstId = items.length ? getId(items[0]) : null;
  // On a wide screen the first request is open from the first render (not one render later), so "Pick a request" never shows
  // between the list and the detail. The URL follows in the effect below.
  const openNow = openId || (firstId && !isPhone() ? firstId : null);
  useEffect(() => {
    if (!openId && firstId && !isPhone()) select(firstId, { replace: true });
  }, [openId, firstId, select]);

  const selected = useMemo(() => items.find((item) => getId(item) === openNow) ?? null, [items, openNow, getId]);

  const nextAfter = useCallback(() => {
    const index = items.findIndex((item) => getId(item) === openNow);
    const rest = [...items.slice(index + 1), ...items.slice(0, Math.max(index, 0))];
    const next = rest.find((item) => getId(item) !== openNow && (!isPending || isPending(item)));
    return next ? getId(next) : null;
  }, [items, openNow, isPending, getId]);

  return { openId: openNow, selected, select, nextAfter };
}

export default function TriageLayout({
  title,
  actions,
  search,
  filters,
  activeFilters = 0,
  items = [],
  loading = false,
  refreshing = false,
  error,
  openId,
  onOpen,
  renderRow,
  rowKey = (item) => item._id,
  empty,
  pager,
  onPageSizeChange,
  placeholder = "Choose a request on the left to see its details.",
  tools,
  footer,
  groupOf,
  children,
}) {

  // Page size = the rows that fit in the list area; it follows the window height.
  // The page size is reported once the web font is here (so it is final and the page asks the server once), then only when the
  // list area is really resized.
  const rowsRef = useRef(null);
  useEffect(() => {
    const el = rowsRef.current;
    if (!el || !onPageSizeChange || typeof ResizeObserver === "undefined") return undefined;
    let alive = true;
    let observer;
    let box = null;
    const measure = () => {
      const row = el.querySelector(".ot-tri-row");
      const rowHeight = row?.offsetHeight || ROW_HEIGHT;
      box = el.clientHeight;
      onPageSizeChange(Math.max(3, Math.floor(el.clientHeight / rowHeight)));
    };
    const begin = () => {
      if (!alive || observer) return;
      measure();
      observer = new ResizeObserver(() => el.clientHeight !== box && measure());
      observer.observe(el);
    };
    const fonts = document.fonts?.ready;
    if (!fonts) begin();
    else {
      const cap = setTimeout(begin, 1500);
      fonts.then(() => {
        clearTimeout(cap);
        requestAnimationFrame(begin);
      });
    }
    return () => {
      alive = false;
      observer?.disconnect();
    };
  }, [onPageSizeChange]);

  const firstLoad = loading && !items.length; // nothing to show yet: both panes are one skeleton
  const context = useMemo(() => ({ close: () => onOpen(null) }), [onOpen]);
  // while the Filters dropdown is open, the list and the request behind it blur
  const [filtering, setFiltering] = useState(false);
  const pages = pager ? Math.max(1, Math.ceil((pager.total ?? 0) / pager.pageSize)) : 1;
  const first = pager && pager.total ? (pager.page - 1) * pager.pageSize + 1 : 0;
  const last = pager ? Math.min(pager.total ?? 0, pager.page * pager.pageSize) : 0;

  // A bigger page size (taller window) can leave the current page past the end: go to the last page.
  useEffect(() => {
    if (pager && pager.total > 0 && pager.page > pages) pager.onChange(pages);
  }, [pager, pages]);

  return (
    <TriageContext.Provider value={context}>
      <div className={cx("ot-triage", openId && "has-open", filtering && "is-filtering", firstLoad && "is-loading")}>
        <div className="ot-triage__bell">
          <PageHeaderExtra />
          <NotificationBell />
        </div>
        <aside className="ot-triage__list" aria-label={title}>
          <div className="ot-triage__head">
            <h1 className="ot-triage__title">{title}</h1>
            {actions}
          </div>
          {(tools || search || filters) && (
            <div className="ot-triage__tools">
              {tools && (firstLoad ? <Skeleton width="100%" height={40} className="ot-triage__skel" /> : tools)}
              <div className="ot-triage__searchrow">
                {firstLoad ? (
                  // disabled placeholders where the search and the filters will be
                  <>
                    <Skeleton width="100%" height={40} radius="var(--radius-pill)" className="ot-triage__skel" />
                    {filters && <Skeleton width={40} height={40} radius="var(--radius-pill)" className="ot-triage__skel" />}
                  </>
                ) : (
                  <>
                    {search}
                    {filters && <FilterButton {...filters} count={activeFilters || undefined} onOpenChange={setFiltering} iconOnly />}
                  </>
                )}
              </div>
            </div>
          )}
          {error && (
            <div className="ot-triage__error">
              <Alert tone="danger">{error}</Alert>
            </div>
          )}

          {refreshing && !firstLoad && <span className="ot-pstate__bar" role="progressbar" aria-label="Updating" />}
          <div className={cx("ot-triage__rows", refreshing && !firstLoad && "is-refreshing")} ref={rowsRef} aria-busy={loading || refreshing || undefined}>
            {firstLoad ? (
              <div className="ot-triage__skel" role="status" aria-label="Loading">
                {Array.from({ length: Math.max(3, fitPageSize()) }, (_, i) => (
                  <SkeletonRow key={i} i={i} />
                ))}
              </div>
            ) : !items.length ? (
              <div className="ot-triage__empty">{error ? null : empty}</div>
            ) : (
              <ul role="listbox" aria-label={title}>
                {items.map((item, index) => {
                  const id = rowKey(item);
                  const row = renderRow(item);
                  const on = id === openId;
                  const group = groupOf ? groupOf(item) : null;
                  const newGroup = group != null && (index === 0 || groupOf(items[index - 1]) !== group);
                  return (
                    <Fragment key={id}>
                    {newGroup && (
                      <li role="presentation" className="ot-tri-group">
                        {group}
                      </li>
                    )}
                    <li>
                      <button
                        type="button"
                        id={`ot-tri-row-${id}`}
                        role="option"
                        aria-selected={on}
                        className={cx("ot-tri-row", on && "is-on")}
                        onClick={() => onOpen(id)}
                      >
                        <span className={cx("ot-tri-row__dot", row.pending && "is-pending")} aria-label={row.pending ? "Waiting for a decision" : undefined} />
                        <span className="ot-tri-row__main">
                          <span className="ot-tri-row__top">
                            <span className="ot-tri-row__title">{row.title}</span>
                            {row.meta && <span className="ot-tri-row__meta">{row.meta}</span>}
                          </span>
                          {row.sub && <span className="ot-tri-row__sub">{row.sub}</span>}
                        </span>
                      </button>
                    </li>
                    </Fragment>
                  );
                })}
              </ul>
            )}
          </div>

          {firstLoad && (footer != null || pager) && <div className="ot-triage__pager" aria-hidden="true" />} {/* the footer's place, so the list area keeps its height when the data arrives */}
          {!firstLoad && footer != null && (
            <div className="ot-triage__pager">
              <span aria-live="polite">{footer}</span>
              {pager && pages > 1 && (
                <span className="ot-triage__pager-btns">
                  <button type="button" aria-label="Previous page" disabled={pager.page <= 1} onClick={() => pager.onChange(pager.page - 1)}>
                    <Icon name="chevLeft" size={16} />
                  </button>
                  <span className="ot-triage__pager-page" aria-label={`Page ${pager.page} of ${pages}`}>{pager.page} / {pages}</span>
                  <button type="button" aria-label="Next page" disabled={pager.page >= pages} onClick={() => pager.onChange(pager.page + 1)}>
                    <Icon name="chevRight" size={16} />
                  </button>
                </span>
              )}
            </div>
          )}
          {!firstLoad && footer == null && pager && pager.total > 0 && (
            <div className="ot-triage__pager">
              <span aria-live="polite">
                Showing {first}–{last} of {pager.total}
              </span>
              <span className="ot-triage__pager-btns">
                <button type="button" aria-label="Previous page" disabled={pager.page <= 1} onClick={() => pager.onChange(pager.page - 1)}>
                  <Icon name="chevLeft" size={16} />
                </button>
                <span className="ot-triage__pager-page" aria-label={`Page ${pager.page} of ${pages}`}>{pager.page} / {pages}</span>
                <button type="button" aria-label="Next page" disabled={pager.page >= pages} onClick={() => pager.onChange(pager.page + 1)}>
                  <Icon name="chevRight" size={16} />
                </button>
              </span>
            </div>
          )}

        </aside>

        <section className="ot-triage__detail" aria-live="polite">
          {firstLoad ? (
            <div className="ot-triage__skel">
              <TriageDetailSkeleton />
            </div>
          ) : openId ? (
            children
          ) : (
            <div className="ot-triage__placeholder">
              <Icon name="file" size={28} />
              <span>{placeholder}</span>
            </div>
          )}
        </section>
      </div>
    </TriageContext.Provider>
  );
}

/**
 * The decision of a decided request, the same on every request page: a summary strip (Result · Decided by · Date,
 * plus any `extra` cells such as Settlement), then the reply. The result uses the success / danger tokens, like the
 * status badges. `by` is "You" when the person reading made the decision (pass byMe).
 *   <DecisionSummary approved by="Dr. Salma Farouk" byMe at="23 Nov 2026" replyLabel="Reply to Dr. Omar Sherif" reply="…" />
 */
export function DecisionSummary({ approved, approvedLabel = "Approved", rejectedLabel = "Rejected", by, byMe = false, at, extra = [], replyLabel = "Reply", reply }) {
  return (
    <section className="ot-tri-decision" aria-label="Decision">
      <span className="ot-tri-eyebrow">Decision</span>
      <div className="ot-tri-strip">
        <div>
          <small>Result</small>
          <span className={cx("ot-tri-result", approved ? "is-ok" : "is-bad")}>
            <span className="ot-tri-result__icon">
              <Icon name={approved ? "check" : "x"} size={13} strokeWidth={3} />
            </span>
            {approved ? approvedLabel : rejectedLabel}
          </span>
        </div>
        <div>
          <small>Decided by</small>
          <b>{byMe ? "You" : by ?? "The Coordinator"}</b>
        </div>
        <div>
          <small>Date</small>
          <b>{at ?? "—"}</b>
        </div>
        {extra.map((x) => (
          <div key={x.label}>
            <small>{x.label}</small>
            <span>{x.value}</span>
          </div>
        ))}
      </div>
      {reply && (
        <div className="ot-tri-answer">
          <small>{replyLabel}</small>
          <p>“{reply}”</p>
        </div>
      )}
    </section>
  );
}

/** The open request: crumb, title, status, the request's own content, and the decision bar pinned at the bottom. */
export function TriageDetail({ crumb, title, subtitle, status, decision, children }) {
  const { close } = useContext(TriageContext);
  return (
    <div className="ot-tri-detail">
      <div className="ot-tri-detail__scroll">
        <button type="button" className="ot-tri-back" onClick={close}>
          <Icon name="arrowLeft" size={15} /> Back to the list
        </button>
        {crumb && <div className="ot-tri-crumb">{crumb}</div>}
        {/* the title block is optional: pages can put the request's facts in their own card instead */}
        {title && (
          <div className="ot-tri-head">
            <div className="ot-tri-head__text">
              <h2 className="ot-tri-head__title">{title}</h2>
              {subtitle && <p className="ot-tri-head__sub">{subtitle}</p>}
            </div>
            {status && <div className="ot-tri-head__status">{status}</div>}
          </div>
        )}
        <div className="ot-tri-body">{children}</div>
      </div>
      {decision && <div className="ot-tri-decide">{decision}</div>}
    </div>
  );
}

/** The right-hand side while a request loads (a skeleton) or when it could not be opened (the error, with "Try again" when given). */
export function TriageMessage({ error, title = "Could not open this request", onRetry }) {
  if (!error) return <TriageDetailSkeleton />;
  return (
    <div className="ot-tri-detail">
      <div className="ot-tri-detail__scroll">
        <Alert tone="danger" title={title}>
          {error}
          {onRetry && (
            <>
              {" "}
              <Button size="sm" variant="secondary" onClick={onRetry}>
                Try again
              </Button>
            </>
          )}
        </Alert>
      </div>
    </div>
  );
}

/**
 * The pinned decision bar: a one-line reply to the requester and the decision buttons (children).
 * Mark the approve button with data-triage-approve so the A key presses it.
 * noteError: a problem with the reply itself (e.g. it is required and empty): red border + one line under the reply.
 * error: anything else (the server refused the decision): the red box.
 */
export function DecisionBar({ note, onNote, label = "Reply", placeholder, required = false, maxLength = 1000, error, noteError, hint, children }) {
  return (
    <div className="ot-col" style={{ gap: "var(--space-2)" }}>
      {hint && <div className="ot-tri-decide__hint">{hint}</div>}
      <div className="ot-tri-decide__row">
        {onNote && (
          <input
            className="ot-tri-reply"
            aria-label={required ? `${label} (required)` : `${label} (optional)`}
            aria-invalid={noteError ? true : undefined}
            placeholder={placeholder}
            value={note}
            maxLength={maxLength}
            onChange={(event) => onNote(event.target.value)}
            style={noteError ? { borderColor: "var(--danger)" } : undefined}
          />
        )}
        <div className="ot-tri-decide__actions">{children}</div>
      </div>
      {noteError && (
        <p className="ot-field-error" role="alert" style={{ margin: 0 }}>
          {noteError}
        </p>
      )}
      {error && <Alert tone="danger">{error}</Alert>}
    </div>
  );
}

/** A labelled part of the request (e.g. "Requested change", "Student"). */
export function TriageSection({ title, aside, children }) {
  return (
    <section className="ot-tri-section">
      {(title || aside) && (
        <div className="ot-tri-section__head">
          {title && <h3 className="ot-tri-label">{title}</h3>}
          {aside}
        </div>
      )}
      {children}
    </section>
  );
}

/**
 * Side-by-side choices, the one place cards are used: the current option, the alternatives, a check on the one
 * picked. options: [{ id, title, lines: [node], seats: { taken, max }, note, tone: 'ok'|'bad', current, disabled, tag }]
 */
export function OptionCards({ options, value, onChange, label }) {
  return (
    <div className="ot-tri-options" role="radiogroup" aria-label={label}>
      {options.map((o) => {
        const on = o.id === value;
        const pct = o.seats ? Math.min(100, Math.round((o.seats.taken / Math.max(1, o.seats.max)) * 100)) : null;
        const Tag = o.current || o.disabled ? "div" : "button";
        return (
          <Tag
            key={o.id}
            {...(Tag === "button" ? { type: "button", role: "radio", "aria-checked": on, onClick: () => onChange(o.id) } : {})}
            className={cx("ot-tri-option", on && "is-on", o.current && "is-current", o.disabled && "is-blocked")}
          >
            <span className="ot-tri-option__top">
              <span className="ot-tri-option__title">{o.title}</span>
              {o.current ? (
                <span className="ot-tri-option__tag">Current</span>
              ) : on ? (
                <Icon name="check" size={16} className="ot-tri-option__check" />
              ) : (
                o.tag && <span className="ot-tri-option__tag">{o.tag}</span>
              )}
            </span>
            {o.lines?.map((line, i) => (
              <span key={i} className="ot-tri-option__line">
                {line}
              </span>
            ))}
            {pct !== null && (
              <span className={cx("ot-tri-bar", o.tone === "bad" && "is-bad")} aria-hidden="true">
                <span style={{ width: `${pct}%` }} />
              </span>
            )}
            {o.note && (
              <span className={cx("ot-tri-option__note", o.tone === "bad" && "is-bad", o.tone === "ok" && "is-ok")}>
                {o.tone === "bad" && <Icon name="alert" size={13} />}
                {o.note}
              </span>
            )}
          </Tag>
        );
      })}
    </div>
  );
}

/** A quoted note from the requester ("Student's note: …"). */
export function Quote({ label, text, emptyText = "No note was added.", hideEmpty = false }) {
  if (!text && hideEmpty) return null;
  return (
    <p className="ot-tri-quote">
      <span className="ot-tri-quote__label">{label}: </span>
      {text ? <span>"{text}"</span> : <span className="ot-muted">{emptyText}</span>}
    </p>
  );
}

/** The short "are you sure?" before a decision is saved: says what will happen. tone = 'primary' | 'danger'. */
export function DecisionConfirm({ open, onClose, onConfirm, title, confirmLabel, tone = "primary", loading = false, children }) {
  return (
    <Modal
      open={open}
      onClose={() => !loading && onClose()}
      title={title}
      width={460}
      footer={
        <>
          <Button variant="ghost" onClick={onClose} disabled={loading}>
            Cancel
          </Button>
          <Button variant={tone === "danger" ? "danger" : "primary"} icon={tone === "danger" ? undefined : "check"} loading={loading} onClick={onConfirm}>
            {confirmLabel}
          </Button>
        </>
      }
    >
      {children && <div className="ot-col" style={{ gap: "var(--space-3)", fontSize: 14 }}>{children}</div>}
    </Modal>
  );
}
