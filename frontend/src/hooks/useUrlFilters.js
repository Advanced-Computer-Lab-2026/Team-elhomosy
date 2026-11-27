import { useCallback, useMemo, useRef } from "react";
import { useSearchParams } from "react-router-dom";

/**
 * Keeps search, filters and page in the URL, as the Filtering guide says:
 *   /students?search=nour&type=advising&major=CS,DMET&page=2
 *
 * const { search, setSearch, filters, setFilters, page, setPage, queryString } =
 *   useUrlFilters(["type", "major", "status"]);
 *
 * - filters is { type: ["advising"], major: ["CS", "DMET"] } (only active keys)
 * - changing search or filters resets page to 1
 * - queryString is ready to send to the API: `/api/students?${queryString}`
 * - several calls in a row (setSearch("") then setFilters({}), as every "Clear filters" button does) all apply:
 *   each one starts from the result of the previous one, not from the URL as it was before the click.
 * - clearAll() drops the search, every filter and the page in one step; setParam({ tab: "x" }) sets any other key.
 */
export default function useUrlFilters(filterKeys, { pageSize = 20 } = {}) {
  const [params, setParams] = useSearchParams();

  const search = params.get("search") ?? "";
  const page = Math.max(1, Number(params.get("page")) || 1);

  const filters = useMemo(() => {
    const out = {};
    filterKeys.forEach((key) => {
      const raw = params.get(key);
      if (raw) out[key] = raw.split(",").filter(Boolean);
    });
    return out;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params, filterKeys.join("|")]);

  // The URL as the last call left it: React Router's functional setParams(prev => ...) hands every call in the same
  // click the SAME old URL, so only the last call would win and "Clear filters" would clear just one thing.
  const latest = useRef(params);
  latest.current = params;

  const update = useCallback(
    (changes, { resetPage = true } = {}) => {
      const next = new URLSearchParams(latest.current);
      Object.entries(changes).forEach(([key, value]) => {
        const empty = value == null || value === "" || (Array.isArray(value) && value.length === 0);
        if (empty) next.delete(key);
        else next.set(key, Array.isArray(value) ? value.join(",") : String(value));
      });
      if (resetPage) next.delete("page");
      latest.current = next;
      setParams(next, { replace: true });
    },
    [setParams]
  );

  const setSearch = useCallback((value) => update({ search: value }), [update]);

  const setFilters = useCallback(
    (nextFilters) => {
      const changes = {};
      filterKeys.forEach((key) => {
        changes[key] = nextFilters[key] ?? [];
      });
      update(changes);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [update, filterKeys.join("|")]
  );

  const clearAll = useCallback(() => {
    const changes = { search: "" };
    filterKeys.forEach((key) => {
      changes[key] = "";
    });
    update(changes);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [update, filterKeys.join("|")]);

  const setPage = useCallback((value) => update({ page: value > 1 ? value : null }, { resetPage: false }), [update]);

  const queryString = useMemo(() => {
    const q = new URLSearchParams();
    if (search) q.set("search", search);
    Object.entries(filters).forEach(([key, values]) => q.set(key, values.join(",")));
    q.set("page", String(page));
    q.set("limit", String(pageSize));
    return q.toString();
  }, [search, filters, page, pageSize]);

  return { search, setSearch, filters, setFilters, clearAll, setParam: update, page, setPage, pageSize, queryString };
}
