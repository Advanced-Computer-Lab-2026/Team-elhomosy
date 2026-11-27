import "./loading.css";
import Alert from "./Alert";
import Button from "./Button";
import cx from "./cx";

/**
 * The content area of a page is in exactly ONE state:
 *   loading skeleton  ·  error with "Try again"  ·  ready (everything the first view needs is here, it appears together)
 * Put it right under <PageHeader> (the header and the sidebar are always there).
 *
 *   const q = useApi((signal) => parallel({ ... }), [queryString]);
 *   <PageState request={q} skeleton={<SkeletonTable />}>{(data) => <MyView data={data} />}</PageState>
 *
 * request   the useApi result (or pass loading / error / ready / refreshing / onRetry yourself)
 * skeleton  shown while loading (the hook only says "loading" after ~200 ms, so a quick load shows nothing)
 * children  the page, or (data) => the page. Empty-state text belongs inside it: it is only drawn once loading finished.
 * Changing a filter, the search or the page keeps the current content on screen, lightly dimmed, with a slim progress
 * line on top (`refreshing`). A refetch that fails keeps the content and shows the error above it.
 */
export default function PageState({ request, loading, error, ready, refreshing, onRetry, skeleton = null, errorTitle = "Could not load this page", className, children }) {
  const r = request ?? {};
  const isLoading = loading ?? r.loading ?? false;
  const message = error ?? r.error ?? "";
  const isReady = ready ?? r.ready ?? (!isLoading && !message);
  const isRefreshing = refreshing ?? r.refreshing ?? false;
  const retry = onRetry ?? r.retry;

  const retryButton = retry && (
    <>
      {" "}
      <Button size="sm" variant="secondary" onClick={retry}>
        Try again
      </Button>
    </>
  );

  if (!isReady) {
    if (message) {
      return (
        <div className={cx("ot-pstate", className)}>
          <Alert tone="danger" title={errorTitle}>
            {message}
            {retryButton}
          </Alert>
        </div>
      );
    }
    return isLoading ? skeleton : null; // null: still inside the first ~200 ms, the frame alone is on screen
  }

  return (
    <div className={cx("ot-pstate", isRefreshing && "is-refreshing", className)}>
      {isRefreshing && <span className="ot-pstate__bar" role="progressbar" aria-label="Updating" />}
      {message && (
        <Alert tone="danger" title="Could not update this page">
          {message}
          {retryButton}
        </Alert>
      )}
      <div className="ot-pstate__body" aria-busy={isRefreshing || undefined}>
        {typeof children === "function" ? children(r.data) : children}
      </div>
    </div>
  );
}
