import "./loading.css";
import cx from "./cx";

/**
 * Loading placeholders: plain grey blocks that pulse (no cards, no gradients, still when the user prefers reduced motion).
 * Use them as the `skeleton` of <PageState> so the content area keeps its shape while the data comes.
 *   <Skeleton width={220} height={24} />   one block (a line of text is height 12-14)
 *   <SkeletonPageHeader />                 title, subtitle and the bell's place
 *   <SkeletonTable rows={8} columns={[30, 18, 22, 12]} rowHeight={56} />   a list page (search, chips, header row, rows)
 *   <SkeletonListDetail />                 a list on the left and the open request on the right (split triage pages)
 *   <SkeletonForm fields={6} />            labels and fields in two columns, then the buttons
 *   <SkeletonDetail />                     a detail page: facts, then two sections
 *   <SkeletonPage />                       header + a generic body (used by the app shell before the page is known)
 * Row heights match the real rows (table 56, split list 64, form field 40), so the page does not jump when data arrives.
 */
export function Skeleton({ width, height = 12, radius, className, style }) {
  return <span className={cx("ot-skel", className)} style={{ width, height, borderRadius: radius, ...style }} aria-hidden="true" />;
}

const Busy = ({ label = "Loading", className, children }) => (
  <div className={cx("ot-skelgroup", className)} role="status" aria-busy="true" aria-label={label}>
    {children}
  </div>
);

export function SkeletonPageHeader({ subtitle = true }) {
  return (
    <div className="ot-skelhead" aria-hidden="true">
      <div className="ot-skelhead__text">
        <Skeleton width={220} height={26} />
        {subtitle && <Skeleton width={340} height={12} />}
      </div>
      <Skeleton width={36} height={36} radius="50%" />
    </div>
  );
}

const WIDTHS = [32, 18, 24, 14, 12];
const pct = (n) => `${n}%`;

export function SkeletonTable({ rows = 8, columns = WIDTHS, rowHeight = 56, header = true, toolbar = true, label }) {
  return (
    <Busy label={label} className="ot-skeltable">
      {header && <SkeletonPageHeader />}
      {toolbar && (
        <div className="ot-skeltools" aria-hidden="true">
          <Skeleton width="min(100%, 420px)" height={40} radius="var(--radius-pill)" />
          <Skeleton width={84} height={32} radius="var(--radius-pill)" />
          <Skeleton width={84} height={32} radius="var(--radius-pill)" />
        </div>
      )}
      <div className="ot-skelrows" aria-hidden="true">
        <div className="ot-skelrow ot-skelrow--head" style={{ height: 35 }}>
          {columns.map((w, i) => (
            <Skeleton key={i} width={pct(Math.max(8, w * 0.5))} height={10} />
          ))}
        </div>
        {Array.from({ length: rows }, (_, r) => (
          <div key={r} className="ot-skelrow" style={{ height: rowHeight }}>
            {columns.map((w, i) => (
              <Skeleton key={i} width={pct(Math.max(10, w - ((r * 7 + i * 5) % 12)))} height={12} />
            ))}
          </div>
        ))}
      </div>
    </Busy>
  );
}

export function SkeletonListDetail({ rows = 7, rowHeight = 64, label }) {
  return (
    <Busy label={label} className="ot-skelsplit">
      <div className="ot-skelsplit__list" aria-hidden="true">
        <Skeleton width={150} height={22} />
        <Skeleton width="100%" height={40} radius="var(--radius-pill)" />
        <div className="ot-skelsplit__rows">
          {Array.from({ length: rows }, (_, i) => (
            <div key={i} className="ot-skelsplit__row" style={{ height: rowHeight }}>
              <Skeleton width={8} height={8} radius="50%" />
              <div className="ot-skelsplit__lines">
                <Skeleton width={`${70 - ((i * 9) % 25)}%`} height={14} />
                <Skeleton width={`${50 - ((i * 7) % 20)}%`} height={12} />
              </div>
            </div>
          ))}
        </div>
      </div>
      <div className="ot-skelsplit__detail" aria-hidden="true">
        <Skeleton width="55%" height={24} />
        <Skeleton width="35%" height={14} />
        <div className="ot-skelfacts">
          {Array.from({ length: 6 }, (_, i) => (
            <div key={i} className="ot-skelkv">
              <Skeleton width={70} height={11} />
              <Skeleton width="80%" height={14} />
            </div>
          ))}
        </div>
        <Skeleton width="100%" height={120} />
        <Skeleton width="100%" height={80} />
      </div>
    </Busy>
  );
}

export function SkeletonForm({ fields = 6, header = true, label }) {
  return (
    <Busy label={label} className="ot-skelform">
      {header && <SkeletonPageHeader subtitle={false} />}
      <div className="ot-skelform__grid" aria-hidden="true">
        {Array.from({ length: fields }, (_, i) => (
          <div key={i} className="ot-skelform__field">
            <Skeleton width={90} height={12} />
            <Skeleton width="100%" height={40} />
          </div>
        ))}
      </div>
      <div className="ot-skelform__actions" aria-hidden="true">
        <Skeleton width={96} height={36} radius="var(--radius-button)" />
        <Skeleton width={96} height={36} radius="var(--radius-button)" />
      </div>
    </Busy>
  );
}

export function SkeletonDetail({ header = true, label }) {
  return (
    <Busy label={label} className="ot-skeldetail">
      {header && <SkeletonPageHeader />}
      <div className="ot-skelfacts" aria-hidden="true">
        {Array.from({ length: 8 }, (_, i) => (
          <div key={i} className="ot-skelkv">
            <Skeleton width={80} height={11} />
            <Skeleton width="70%" height={14} />
          </div>
        ))}
      </div>
      <Skeleton width="100%" height={180} className="ot-skel--block" />
      <Skeleton width="100%" height={120} className="ot-skel--block" />
    </Busy>
  );
}

/** A page whose kind is not known yet (the app shell while /auth/me is on its way). */
export function SkeletonPage() {
  return <SkeletonDetail />;
}

export default Skeleton;
