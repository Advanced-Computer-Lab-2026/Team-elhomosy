import { useEffect, useMemo, useRef, useState } from "react";
import { Alert, Button, ConfirmDialog, EmptyState, Icon, Spinner, useToast } from "../../../components/ui";
import api, { errorMessage } from "../../../api/client";
import {
  createGraduationPlan,
  deleteGraduationPlan,
  fetchEligibility,
  fetchExitExam,
  fetchGraduationPlan,
  submitGraduationPlan,
  updateGraduationPlan,
} from "../api";
import ExitExamCard from "./ExitExamCard";

/**
 * MODULE 10, reqs 103-107: the advisor builds the graduation plan on the ROAD the Coordinator reads: the next Spring,
 * Summer and Winter (one year, reqs 103 and 113), each stop with its hours against the limit, plus an Exit exam lane
 * (instead of a term). Under each stop are the courses only that term can take, in prerequisite order, each with a
 * tick. A course offered in more than one of the three terms is NOT repeated: it waits in "Offered in more than one
 * term" with one button per term, and once placed it sits under that term only (with "Move to ..."). A course that
 * cannot be ticked says why ("after CSEN 601"). Courses offered in none of the terms are listed apart; the exit exam
 * lane shows the one failed course an exit exam could cover and its status, and opens the request. "Suggest a plan" fills every course it can; a failed course nobody can place is
 * covered by an exit exam (requested at the bottom). "Save draft" keeps an unfinished plan; "Create/Update plan" needs
 * every rule to hold; both stay a PRIVATE draft that only this advisor sees, can update (104) and delete (105).
 * "Submit plan" (107) re-checks every rule and makes the plan read-only. The server re-checks every rule too.
 */

const SEASON_SEQ = ["Winter", "Spring", "Summer"];
const termIndex = (year, season) => Number(String(year).slice(0, 4)) * 3 + SEASON_SEQ.indexOf(season);
const termFromIndex = (i) => {
  const start = Math.floor(i / 3);
  return { season: SEASON_SEQ[i % 3], year: `${start}/${start + 1}` };
};
const termValue = (t) => `${t.season}|${t.year}`;
const termLabel = (t) => `${t.season} ${t.year}`;
const SHORT = { Winter: "W", Spring: "Sp", Summer: "Su" };

/**
 * The next terms after the latest one on record (in-progress courses first, else the latest completed).
 * A student with no record yet counts from the running term (`running`, from the catalogue).
 */
function nextTerms(history, running) {
  const rows = [...history.current, ...history.completed].filter((r) => SEASON_SEQ.includes(r.season));
  const seen = rows.map((r) => termIndex(r.academicYear, r.season));
  if (running) seen.push(termIndex(running.year, running.season)); // the running term has no results yet but is not plannable
  if (seen.length === 0) return [];
  const latest = Math.max(...seen);
  // The plan is ONE academic year: the next Winter, Spring and Summer, all with the same year (Winter 2027/2028,
  // Spring 2027/2028, Summer 2027/2028). The next Winter always opens the next academic year, whatever term is running.
  const year = Math.floor(latest / 3) + 1;
  return SEASON_SEQ.map((_, k) => termFromIndex(year * 3 + k));
}

const codeOf = (r) => (r.courseCode && r.courseCode !== "—" ? r.courseCode : r.courseName.split(" (")[0]);

export default function GraduationPlanBuilder({ history, studentId, canStart = true }) {
  const toast = useToast();
  const { remaining } = history;
  const [existing, setExisting] = useState(null); // the newest plan this advisor may see, or null
  const [loadingPlan, setLoadingPlan] = useState(true);
  const [assignment, setAssignment] = useState({}); // planKey -> "Season|Year"
  const [hint, setHint] = useState("");
  const [limit, setLimit] = useState(null); // credit-hour allowance per term
  const [exit, setExit] = useState(null); // { candidate, requests }
  const [exitKey, setExitKey] = useState(0);
  const [openReq, setOpenReq] = useState(0); // opens the exit-exam request form
  const [saving, setSaving] = useState(null); // 'draft' | 'full' | null
  const [errors, setErrors] = useState([]);
  const errorRef = useRef(null);

  // a new error is brought into view: the buttons are at the bottom, the message is at the top
  useEffect(() => {
    if (errors.length > 0) errorRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
  }, [errors]);
  const [warnings, setWarnings] = useState([]);
  const [savedNote, setSavedNote] = useState("");
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [submitOpen, setSubmitOpen] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    setLoadingPlan(true);
    fetchGraduationPlan(studentId)
      .then(({ plan }) => {
        if (cancelled) return;
        setExisting(plan);
        if (plan?.status === "Draft") {
          const next = {};
          for (const t of plan.terms) for (const key of t.plannedCourses) next[key] = `${t.season}|${t.year}`;
          setAssignment(next);
        }
      })
      .catch((err) => {
        if (!cancelled) setErrors([errorMessage(err)]);
      })
      .finally(() => {
        if (!cancelled) setLoadingPlan(false);
      });
    fetchEligibility(studentId)
      .then((e) => !cancelled && setLimit(e?.creditAllowance ?? null))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [studentId]);

  useEffect(() => {
    let cancelled = false;
    fetchExitExam(studentId)
      .then((d) => !cancelled && setExit(d))
      .catch(() => !cancelled && setExit(null));
    return () => {
      cancelled = true;
    };
  }, [studentId, exitKey]);
  // a request made or decided elsewhere (the overview, another tab, the Coordinator) shows here without a reload
  useEffect(() => {
    const again = () => document.visibilityState === "visible" && setExitKey((k) => k + 1);
    document.addEventListener("visibilitychange", again);
    window.addEventListener("focus", again);
    const timer = setInterval(again, 20000);
    return () => {
      document.removeEventListener("visibilitychange", again);
      window.removeEventListener("focus", again);
      clearInterval(timer);
    };
  }, []);

  // The running term: where the count starts for a student with no academic record yet
  const [running, setRunning] = useState(undefined); // undefined = loading, null = none
  useEffect(() => {
    let cancelled = false;
    api
      .get("/catalogue/terms/current")
      .then(({ data }) => !cancelled && setRunning(data?.term ? { season: data.term.season, year: data.term.academicYear } : null))
      .catch(() => !cancelled && setRunning(null));
    return () => {
      cancelled = true;
    };
  }, []);

  // The next terms, plus any term already used by the saved draft.
  const terms = useMemo(() => {
    const extra = existing?.status === "Draft" ? existing.terms.map(({ season, year }) => ({ season, year })) : [];
    const seen = new Set();
    return [...nextTerms(history, running), ...extra]
      .filter((t) => !seen.has(termValue(t)) && seen.add(termValue(t)))
      .sort((a, b) => SEASON_SEQ.indexOf(a.season) - SEASON_SEQ.indexOf(b.season) || String(a.year).localeCompare(String(b.year))); // the columns always read Winter, Spring, Summer
  }, [history, existing, running]);
  // the date of column i: rules about "earlier" use the date, not the column's place
  const when = (i) => termIndex(terms[i].year, terms[i].season);
  const lastIdx = terms.reduce((m, _, i) => (m < 0 || when(i) > when(m) ? i : m), -1);

  const items = remaining.items;
  const passed = useMemo(() => new Map(history.completed.map((r) => [r.courseCode, r])), [history]);
  const inProgress = useMemo(() => new Map(history.current.map((r) => [r.courseCode, r])), [history]);
  const termPos = useMemo(() => new Map(terms.map((t, i) => [termValue(t), i])), [terms]);
  const byCode = useMemo(() => new Map(items.filter((i) => i.courseCode && i.courseCode !== "—").map((i) => [i.courseCode, i])), [items]);

  // an approved exit exam covers one course: it may stay out of every term
  const coveredCode = exit?.requests?.find((r) => r.status === "Approved")?.courseCode ?? null;
  const covered = (item) => Boolean(coveredCode) && item.courseCode === coveredCode;

  /** A prerequisite as the plan sees it: passed, in progress now, placed in term i, still to place, or not tracked. */
  const prereqState = (code, assign) => {
    if (passed.has(code)) return { kind: "passed", row: passed.get(code) };
    if (inProgress.has(code)) return { kind: "current", row: inProgress.get(code) };
    const dep = byCode.get(code);
    if (dep) {
      const v = assign[dep.planKey];
      return v ? { kind: "placed", index: termPos.get(v), label: v.replace("|", " "), item: dep } : { kind: "unplaced", item: dep };
    }
    return { kind: "ok" };
  };

  // Req 27: a course is only listed in a KNOWN term (one with a Term document) where it has a published offering. A forecast term
  // (no Term document) has nothing to check, and electives / the bachelor project have no offering.
  const knownTerms = useMemo(() => new Set(remaining.knownTerms ?? []), [remaining]);
  const isKnown = (t) => knownTerms.has(termValue(t));
  const isPublished = (item, t) => item.kind !== "course" || !isKnown(t) || (item.publishedIn ?? []).includes(termValue(t));
  const offersIn = (item, t) => item.offeringSeasons.includes(t.season) && isPublished(item, t);

  /** Can this course sit in term index ti? Season, prerequisites placed earlier, and courses that need it later. */
  const check = (item, ti, assign) => {
    const term = terms[ti];
    if (!item.offeringSeasons.includes(term.season)) return { ok: false, short: "Not offered", reason: `Not offered in ${term.season}` };
    if (!isPublished(item, term)) return { ok: false, short: "Not published", reason: `No published offering in ${termLabel(term)}` };
    for (const code of item.prerequisites ?? []) {
      const st = prereqState(code, assign);
      if (st.kind === "unplaced") return { ok: false, short: `Needs ${code} first`, reason: `Place ${code} first` };
      if (st.kind === "placed" && when(st.index) >= when(ti)) return { ok: false, short: `After ${code}`, reason: `${code} must come in an earlier term` };
    }
    for (const other of items) {
      if (other.planKey === item.planKey || !other.prerequisites?.includes(item.courseCode)) continue;
      const v = assign[other.planKey];
      if (v != null && when(termPos.get(v)) <= when(ti)) return { ok: false, short: `Before ${other.courseCode}`, reason: `${other.courseCode} needs it in an earlier term` };
    }
    return { ok: true };
  };

  const hoursIn = (value, assign) => items.filter((r) => assign[r.planKey] === value).reduce((s, r) => s + r.creditHours, 0);

  if (loadingPlan) return <Spinner />;
  if (!remaining.declared) {
    return (
      <div className="ot-col">
        {existing?.status === "Draft" && existing.coordinatorNotes && (
          <Alert tone="warning" title="Coordinator feedback">
            {existing.coordinatorNotes}
          </Alert>
        )}
        <Alert tone="info">A graduation plan can be created once the student has declared a major.</Alert>
      </div>
    );
  }
  if (existing && existing.status !== "Draft") {
    return (
      <div className="ot-col">
        <Alert tone="info">This student's graduation plan is {existing.status.toLowerCase()}. A submitted plan is read-only: it cannot be updated or deleted.</Alert>
        {existing.terms.map((t) => (
          <div key={termValue(t)}>
            <strong>{termLabel(t)}:</strong> {t.plannedCourses.join(", ")}
          </div>
        ))}
        {existing.exitExamCourse && (
          <div>
            <strong>Exit exam:</strong> {existing.exitExamCourse}
          </div>
        )}
      </div>
    );
  }
  if (!existing && !canStart) {
    return <Alert tone="info">A graduation plan is made in semester 8, when three terms are left. This student has no plan to continue.</Alert>;
  }
  if (terms.length === 0 && running === undefined) return <Spinner />;
  if (terms.length === 0) {
    return <Alert tone="info">There is no running term yet, so the next terms to plan are not known. Ask the Coordinator to set the current term.</Alert>;
  }

  const hasDraft = existing?.status === "Draft";
  const unplaced = items.filter((r) => !assignment[r.planKey] && !covered(r));
  const placedCount = items.filter((r) => assignment[r.planKey]).length;
  const coveredCount = items.filter(covered).length;
  const done = placedCount + coveredCount;

  const place = (planKey, value) => {
    setAssignment((prev) => {
      const next = { ...prev };
      if (value) next[planKey] = value;
      else delete next[planKey];
      return next;
    });
    setSavedNote("");
    setHint("");
  };

  /** Fill every course that can go somewhere, earliest valid term first, keeping each term within the hour limit. */
  const suggest = () => {
    const next = { ...assignment };
    const todo = items.filter((r) => !next[r.planKey] && !covered(r)).sort((a, b) => a.semester - b.semester || a.courseCode.localeCompare(b.courseCode));
    const order = terms.map((_, i) => i).sort((a, b) => when(a) - when(b)); // the earliest term first, by date
    let progress = true;
    while (progress) {
      progress = false;
      for (const item of todo) {
        if (next[item.planKey]) continue;
        let target = -1;
        for (const i of order) {
          if (target >= 0) break;
          const ok = check(item, i, next).ok;
          const room = limit == null || hoursIn(termValue(terms[i]), next) + item.creditHours <= limit;
          if (ok && room) target = i;
        }
        if (target >= 0) {
          next[item.planKey] = termValue(terms[target]);
          progress = true;
        }
      }
    }
    const left = todo.filter((r) => !next[r.planKey]);
    setAssignment(next);
    setSavedNote("");
    setHint(
      left.length === 0
        ? "Every course has a term. Check the plan, then save it as a draft."
        : `${left.length} ${left.length === 1 ? "course doesn't" : "courses don't"} fit${limit != null ? ` the ${limit} h limit` : ""}: ${left.map(codeOf).join(", ")}. Place ${left.length === 1 ? "it" : "them"} by hand or use an exit exam.`,
    );
  };

  const buildPayload = () =>
    [...terms]
      .sort((a, b) => termIndex(a.year, a.season) - termIndex(b.year, b.season)) // sent in date order
      .map((t) => ({
        season: t.season,
        year: t.year,
        courses: items.filter((r) => assignment[r.planKey] === termValue(t)).map((r) => r.planKey),
      }))
      .filter((t) => t.courses.length > 0);

  /** The server lists every problem; show it short: the unplaced courses as ONE line, the rest capped. */
  const summarize = (list) => {
    const unplaced = [];
    const rest = [];
    for (const e of list) {
      const m = /^(\S+(?: \S+)?) \(.*\) is not assigned to any term\.$/.exec(e) ?? /^(\S+) is not assigned to any term\.$/.exec(e);
      if (m) unplaced.push(m[1]);
      else rest.push(e);
    }
    const out = [];
    if (unplaced.length) out.push(`${unplaced.length} ${unplaced.length === 1 ? "course is" : "courses are"} not placed in a term: ${unplaced.join(", ")}.`);
    out.push(...rest.slice(0, 3));
    if (rest.length > 3) out.push(`…and ${rest.length - 3} more.`);
    return out;
  };

  const showError = (err) => {
    const data = err?.response?.data;
    setErrors(err?.response?.status === 422 && Array.isArray(data?.errors) ? summarize(data.errors) : [errorMessage(err)]);
  };

  const save = async (draft) => {
    const payload = buildPayload();
    if (payload.length === 0) {
      setErrors(["Place at least one course in a term."]);
      return;
    }
    setSaving(draft ? "draft" : "full");
    setErrors([]);
    setWarnings([]);
    setSavedNote("");
    try {
      const call = hasDraft ? updateGraduationPlan : createGraduationPlan; // req 104 updates, req 103/106 creates
      const result = await call(studentId, payload, { draft });
      setExisting(result.plan);
      setWarnings(result.warnings ?? []);
      const s = result.summary;
      setSavedNote(
        draft
          ? `Draft saved: ${s.courses} courses planned, ${s.unassigned} still not assigned.`
          : `Plan saved as a private draft: all ${s.courses} remaining courses are assigned.`,
      );
      toast(draft ? "Draft saved" : "Graduation plan saved as a draft");
    } catch (err) {
      showError(err);
    } finally {
      setSaving(null);
    }
  };

  const submitPlan = async () => {
    const payload = buildPayload();
    setSubmitting(true);
    setErrors([]);
    setWarnings([]);
    setSavedNote("");
    try {
      const result = await submitGraduationPlan(studentId, payload);
      setExisting(result.plan); // status is now Submitted, so the page switches to the read-only view
      toast("Graduation plan submitted");
    } catch (err) {
      showError(err);
    } finally {
      setSubmitting(false);
      setSubmitOpen(false);
    }
  };

  const removeDraft = async () => {
    setDeleting(true);
    try {
      await deleteGraduationPlan(studentId);
      setExisting(null);
      setAssignment({});
      setErrors([]);
      setWarnings([]);
      setSavedNote("");
      toast("Draft deleted");
    } catch (err) {
      setErrors([errorMessage(err)]);
    } finally {
      setDeleting(false);
      setConfirmOpen(false);
    }
  };

  const busy = saving !== null || submitting;
  const nowLabel = history.current?.[0]?.termLabel ?? "";
  const examLine = exit?.request ? `Exit exam ${exit.request.status.toLowerCase()}.` : "No exit-exam request.";
  /** The prerequisites of a course in one short run of words: passed, in progress, placed in a term, still to place. */
  const needs = (item) =>
    (item.prerequisites ?? []).map((code) => {
      const st = prereqState(code, assignment);
      const tone = st.kind === "passed" || st.kind === "current" ? "ok" : st.kind === "placed" ? "plan" : st.kind === "unplaced" ? "warn" : "plain";
      const text = st.kind === "passed" ? "passed" : st.kind === "current" ? "in progress" : st.kind === "placed" ? `in ${st.label}` : st.kind === "unplaced" ? "not placed yet" : "";
      return { code, tone, text, title: st.kind === "passed" ? `Passed in ${st.row.termLabel}` : undefined };
    });
  const neverOffered = (item) => !assignment[item.planKey] && !terms.some((t) => offersIn(item, t));

  // prerequisite order: a course comes after the remaining courses it needs
  const depth = (() => {
    const memo = new Map();
    const walk = (item, seen = new Set()) => {
      if (memo.has(item.planKey)) return memo.get(item.planKey);
      if (seen.has(item.planKey)) return 0;
      seen.add(item.planKey);
      const d = Math.max(0, ...(item.prerequisites ?? []).map((c) => (byCode.get(c) ? walk(byCode.get(c), seen) + 1 : 0)));
      memo.set(item.planKey, d);
      return d;
    };
    items.forEach((i) => walk(i));
    return memo;
  })();
  const byOrder = (a, b) => (depth.get(a.planKey) ?? 0) - (depth.get(b.planKey) ?? 0) || a.semester - b.semester || codeOf(a).localeCompare(codeOf(b));
  // the terms a course can go to; the term a saved draft already has stays in the list, so the draft is never silently changed
  const offeredIdx = (r) => terms.map((t, i) => (offersIn(r, t) || assignment[r.planKey] === termValue(t) ? i : -1)).filter((i) => i >= 0);
  // a course shows under ONE term: the only one that offers it, or the one it is placed in; never twice
  const colItems = (ti) =>
    items
      .filter((r) => {
        if (covered(r)) return false;
        const placedIn = assignment[r.planKey];
        if (placedIn) return placedIn === termValue(terms[ti]);
        const idx = offeredIdx(r);
        return idx.length === 1 && idx[0] === ti;
      })
      .sort(byOrder);
  const flexible = items.filter((r) => !covered(r) && !assignment[r.planKey] && offeredIdx(r).length > 1).sort(byOrder);
  const nowhere = items.filter((r) => !covered(r) && neverOffered(r)).sort(byOrder);

  const metaLines = (r) => {
    const q = needs(r);
    return (
      <>
        {q.map((x) => (
          <span key={x.code} className={`m10-pb__need is-${x.tone}`} title={x.title}>
            <Icon name={x.tone === "ok" ? "check" : x.tone === "warn" ? "alert" : "clock"} size={12} />
            needs {x.code}
            {x.text ? ` · ${x.text}` : ""}
          </span>
        ))}
        {!q.length && r.prerequisitesText && <span className="m10-pb__need is-plain">needs {r.prerequisitesText}</span>}
      </>
    );
  };

  // the exit exam lane: the one failed course an exit exam could cover, and where its request stands
  const examRequests = exit?.requests ?? [];
  const examReq = examRequests.find((r) => r.status === "Approved") ?? examRequests[0] ?? null; // the list is newest first
  const examCode = examReq?.courseCode ?? exit?.candidate?.courseCode ?? null;
  const examItem = examCode ? byCode.get(examCode) : null;
  const examName = examItem?.courseName ?? exit?.candidate?.courseName ?? examReq?.courseName ?? "";

  /** One course under one term: tick it to place it there. */
  const item = (r, ti) => {
    const value = termValue(terms[ti]);
    const here = assignment[r.planKey] === value;
    const res = here ? { ok: true } : check(r, ti, { ...assignment, [r.planKey]: undefined });
    const adds = !here && res.ok && limit != null && hoursIn(value, { ...assignment, [r.planKey]: undefined }) + r.creditHours > limit;
    const can = here || res.ok;
    return (
      <li key={r.planKey} className={`m10-pb__item${here ? " is-here" : ""}${!can ? " is-blocked" : ""}`}>
        <button
          type="button"
          className="m10-pb__tick"
          role="checkbox"
          aria-checked={here}
          disabled={!can}
          onClick={() => place(r.planKey, here ? null : value)}
          aria-label={here ? `Take ${codeOf(r)} out of ${termLabel(terms[ti])}` : `Place ${codeOf(r)} in ${termLabel(terms[ti])}`}
          title={!can ? res.reason : adds ? `Placing it here goes over the ${limit} h limit` : undefined}
        >
          {here && <Icon name="check" size={14} />}
        </button>
        <div className="m10-pb__itemtext">
          <span className="m10-pb__line">
            <b className="m10-pb__code">{codeOf(r)}</b>
            <span className="m10-pb__hours">{r.creditHours} h</span>
          </span>
          {r.courseCode && r.courseCode !== "—" && <span className="m10-pb__name">{r.courseName}</span>}
          <span className="m10-pb__meta">
            {metaLines(r)}
            {here && !isPublished(r, terms[ti]) && <span className="m10-pb__need is-warn">not published in {termLabel(terms[ti])}</span>}
            {!can && <span className="m10-pb__need is-warn">{res.reason}</span>}
            {adds && <span className="m10-pb__need is-warn">over the {limit} h limit</span>}
          </span>
          {here && offeredIdx(r).length > 1 && (
            <span className="m10-pb__termbtns is-inline" role="group" aria-label={`Term for ${codeOf(r)}`}>
              {offeredIdx(r).map((j) => {
                const active = j === ti;
                const ok = active || check(r, j, { ...assignment, [r.planKey]: undefined }).ok;
                return (
                  <button
                    key={j}
                    type="button"
                    className={`m10-pb__termbtn${active ? " is-active" : ""}`}
                    disabled={!ok}
                    aria-pressed={active}
                    onClick={() => !active && place(r.planKey, termValue(terms[j]))}
                    title={active ? "Placed here" : ok ? `Move it to ${termLabel(terms[j])}` : check(r, j, { ...assignment, [r.planKey]: undefined }).reason}
                  >
                    {terms[j].season}
                  </button>
                );
              })}
            </span>
          )}
        </div>
      </li>
    );
  };

  return (
    <div className="m10-pb">
      {existing?.status === "Draft" && existing.coordinatorNotes && (
        <Alert tone="warning" title="Coordinator feedback">
          {existing.coordinatorNotes}
        </Alert>
      )}

      <div className="m10-pb__top">
        <div>
          <h2 className="m10-pb__title">Build the plan</h2>
          <p className="m10-pb__sub">
            Put every remaining course in the next Winter, Spring or Summer (always in this order): the student graduates after the latest of them. {hasDraft ? "This is a private draft: only you see it until it is submitted." : "Nothing is saved until you press Save draft."}
          </p>
        </div>
        <Button icon="sliders" variant="secondary" onClick={suggest} disabled={unplaced.length === 0}>
          Suggest a plan
        </Button>
      </div>

      {errors.length > 0 && (
        <div ref={errorRef} tabIndex={-1} style={{ outline: "none" }}>
          <Alert tone="danger" title="The plan can't be saved yet">
            {errors.length === 1 ? (
              errors[0]
            ) : (
              <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
                {errors.map((e) => (
                  <li key={e}>{e}</li>
                ))}
              </ul>
            )}
          </Alert>
        </div>
      )}
      {warnings.length > 0 && (
        <Alert tone="warning" title="Fix these before submitting">
          <ul style={{ margin: "6px 0 0", paddingLeft: 18 }}>
            {warnings.map((w) => (
              <li key={w}>{w}</li>
            ))}
          </ul>
        </Alert>
      )}

      <div className="m10-pb__progress" role="img" aria-label={`${done} of ${items.length} courses placed`}>
        <span className="m10-pb__bar">
          <i style={{ width: `${items.length ? (done / items.length) * 100 : 0}%` }} />
        </span>
        <span className="m10-pb__count">
          <b>{done}</b> of {items.length} courses placed
          {coveredCount > 0 && ` (${coveredCount} by exit exam)`}
        </span>
      </div>
      {hint && <p className="m10-pb__hint">{hint}</p>}

      <p className="m10-pb__now">
        <Icon name="check" size={14} />
        <b>Now · {nowLabel || "this term"}</b> <span>{examLine}</span>
      </p>

      <div className="m10-gp__scroll">
        <ol className="m10-gp__road m10-pb__road" style={{ gridTemplateColumns: `repeat(${terms.length}, minmax(240px, 1fr)) minmax(230px, 0.85fr)` }}>
          {terms.map((t, i) => {
            const value = termValue(t);
            const hours = hoursIn(value, assignment);
            const over = limit != null && hours > limit;
            const last = i === lastIdx;
            const list = colItems(i);
            return (
              <li key={value} className={`m10-gp__step tone-${{ Winter: 2, Spring: 1, Summer: 0 }[t.season] ?? i % 3} m10-pb__stop${over ? " is-over" : ""}`}>
                <div className="m10-gp__head">
                  <span className="m10-gp__dot" title={t.season}>{SHORT[t.season]}</span>
                  {last && (
                    <span className="m10-gp__dot is-end" title={`Graduation, after ${termLabel(t)}`}>
                      <Icon name="grad" size={14} />
                    </span>
                  )}
                </div>
                <strong className="m10-gp__term">
                  {termLabel(t)}
                  <span className={over ? "is-bad" : ""}>
                    {hours}
                    {limit != null ? ` / ${limit}` : ""} h
                  </span>
                </strong>
                <span className="m10-pb__meterbar">
                  <i style={{ width: `${limit ? Math.min(100, (hours / limit) * 100) : hours ? 100 : 0}%` }} />
                </span>
                {over && <span className="m10-pb__overtext">{hours - limit} h over the limit</span>}
                <span className="m10-pb__offered">
                  Offered in {t.season}
                  {!isKnown(t) && " · no offerings yet"}
                </span>
                <ul className="m10-pb__items">
                  {list.map((r) => item(r, i))}
                  {list.length === 0 && <li className="m10-pb__none">No remaining course is offered in {t.season}.</li>}
                </ul>
              </li>
            );
          })}

          <li className="m10-gp__step m10-pb__lane">
            <div className="m10-gp__head">
              <span className="m10-gp__dot is-lane">
                <Icon name="file" size={14} />
              </span>
            </div>
            <strong>Exit exam</strong>
            <span className="m10-pb__offered">Instead of a term</span>
            {!examCode ? (
              <p className="m10-pb__lanenote">No course qualifies yet. An exit exam covers exactly one remaining failed course that no term can take.</p>
            ) : (
              <div className="m10-pb__laneitem">
                <span className="m10-pb__line">
                  <b className="m10-pb__code">{examCode}</b>
                  {examItem && <span className="m10-pb__hours">{examItem.creditHours} h</span>}
                </span>
                <span className="m10-pb__name">{examName}</span>
                {examReq?.status === "Approved" ? (
                  <span className="m10-pb__need is-ok">
                    <Icon name="check" size={12} /> Approved: it stays out of the terms
                  </span>
                ) : examItem && assignment[examItem.planKey] ? (
                  <span className="m10-pb__need is-ok">
                    <Icon name="check" size={12} /> Placed in {assignment[examItem.planKey].replace("|", " ")}: no exit exam needed. Take it out of the term if you want an exit exam instead.
                  </span>
                ) : examReq?.status === "Pending" ? (
                  <span className="m10-pb__need is-warn">
                    <Icon name="clock" size={12} /> Waiting for the Coordinator. Until it is approved, place the course in a term.
                  </span>
                ) : examReq?.status === "Rejected" ? (
                  <span className="m10-pb__need is-warn">
                    <Icon name="alert" size={12} /> Rejected: place {examCode} in a term of the plan.
                  </span>
                ) : (
                  <>
                    <span className="m10-pb__need is-plain">The only failed course left. If no term can take it, request an exit exam.</span>
                    <Button size="sm" variant="secondary" icon="file" onClick={() => setOpenReq((n) => n + 1)}>
                      Request exit exam
                    </Button>
                  </>
                )}
              </div>
            )}
          </li>
        </ol>
      </div>

      {flexible.length > 0 && (
        <section className="m10-pb__flex" aria-label="Courses offered in more than one term">
          <h3 className="m10-pb__h3">
            Offered in more than one term: choose where <span>{flexible.length}</span>
          </h3>
          <ul className="m10-pb__items">
            {flexible.map((r) => (
              <li key={r.planKey} className="m10-pb__item">
                <div className="m10-pb__itemtext">
                  <span className="m10-pb__line">
                    <b className="m10-pb__code">{codeOf(r)}</b>
                    <span className="m10-pb__hours">{r.creditHours} h</span>
                  </span>
                  {r.courseCode && r.courseCode !== "—" && <span className="m10-pb__name">{r.courseName}</span>}
                  <span className="m10-pb__meta">{metaLines(r)}</span>
                </div>
                <div className="m10-pb__termbtns">
                  {offeredIdx(r).map((ti) => {
                    const res = check(r, ti, { ...assignment, [r.planKey]: undefined });
                    const adds = res.ok && limit != null && hoursIn(termValue(terms[ti]), assignment) + r.creditHours > limit;
                    return (
                      <button
                        key={termValue(terms[ti])}
                        type="button"
                        className={`m10-pb__termbtn${adds ? " is-full" : ""}`}
                        disabled={!res.ok}
                        onClick={() => place(r.planKey, termValue(terms[ti]))}
                        title={!res.ok ? res.reason : adds ? `Placing it here goes over the ${limit} h limit` : `Place it in ${termLabel(terms[ti])}`}
                      >
                        {terms[ti].season}
                      </button>
                    );
                  })}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {nowhere.length > 0 && (
        <section className="m10-pb__nowhere" aria-label="Courses no next term offers">
          <h3 className="m10-pb__h3">Not offered in any of the next three terms</h3>
          <ul className="m10-pb__items">
            {nowhere.map((r) => (
              <li key={r.planKey} className="m10-pb__item is-blocked">
                <span className="m10-pb__tick is-none" aria-hidden="true">
                  <Icon name="alert" size={13} />
                </span>
                <div className="m10-pb__itemtext">
                  <span className="m10-pb__line">
                    <b className="m10-pb__code">{codeOf(r)}</b>
                    <span className="m10-pb__hours">{r.creditHours} h</span>
                  </span>
                  <span className="m10-pb__name">{r.courseName}</span>
                  <span className="m10-pb__meta">
                    <span className="m10-pb__need is-warn">
                      offered only in {r.offeringSeasons.join(" and ")}
                      {exit?.candidate?.courseCode === r.courseCode ? ": an exit exam can cover this course" : ": an exit exam may be needed"}
                    </span>
                  </span>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      {coveredCount > 0 && (
        <p className="m10-pb__hint">
          <Icon name="check" size={13} /> Covered by the approved exit exam: {items.filter(covered).map(codeOf).join(", ")}. It stays out of the terms.
        </p>
      )}

      {/* the request form of the Exit exam lane (the lane itself shows the status) */}
      <ExitExamCard studentId={studentId} onChanged={() => setExitKey((k) => k + 1)} openRequest={openReq} modalOnly />

      <div className="m10-pb__actions">
        <span className="m10-pb__status">{savedNote || `${unplaced.length} not placed`}</span>
        <div className="ot-row" style={{ gap: "var(--space-2)", flexWrap: "wrap" }}>
          {hasDraft && (
            <Button variant="danger" icon="trash" disabled={busy} onClick={() => setConfirmOpen(true)}>
              Delete draft
            </Button>
          )}
          <Button icon="file" loading={saving === "draft"} disabled={busy && saving !== "draft"} onClick={() => save(true)}>
            Save draft
          </Button>
          <Button variant={hasDraft ? "secondary" : "primary"} icon="check" loading={saving === "full"} disabled={busy && saving !== "full"} onClick={() => save(false)}>
            {hasDraft ? "Update plan" : "Create plan"}
          </Button>
          {hasDraft && (
            <Button variant="primary" icon="check" disabled={busy} onClick={() => setSubmitOpen(true)}>
              Submit plan
            </Button>
          )}
        </div>
      </div>

      {items.length === 0 && <EmptyState icon="checkCircle" title="No remaining courses" />}

      <ConfirmDialog open={confirmOpen} onClose={() => setConfirmOpen(false)} onConfirm={removeDraft} title="Delete this draft?" confirmLabel="Delete draft" loading={deleting}>
        The draft graduation plan will be removed. This cannot be undone.
      </ConfirmDialog>

      <ConfirmDialog open={submitOpen} onClose={() => setSubmitOpen(false)} onConfirm={submitPlan} title="Submit this graduation plan?" confirmLabel="Submit plan" tone="primary" loading={submitting}>
        Every rule is checked again. Once submitted, the plan becomes read-only while it waits for the Coordinator's decision, so you can no longer update or delete it.
      </ConfirmDialog>
    </div>
  );
}
