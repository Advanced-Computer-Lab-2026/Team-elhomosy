import { useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alert, Button, ConfirmDialog, useToast } from '../../../components/ui';
import { saveDraftSchedule } from '../../m06-catalogue/draftScheduleApi';
import { errorMessage } from '../../../api/client';
import { fetchDraft } from '../api';
import { applyGroups, groupsOf, sameGroups } from '../autoArrange';
import CourseGroupsRow from './CourseGroupsRow';
import AutoArrangePanel from './AutoArrangePanel';
// the template editor's Groups step, reused: its week grid, its week summary and its m08-ed-* styles (one look on both pages)
import WeekGrid from '../../m08-templates/components/WeekGrid';
import { WeekSummary, weekBlocks } from '../../m08-templates/components/GroupsStep';
import '../../m08-templates/template-editor.css';
import { JourneyFooter, LockedNotice, SavedStatus, useEditGuard } from '../../m05-advisors/journey/JourneyParts';
import '../assign-groups.css';

/**
 * MODULE 7, reqs 75-78: step 2 "Assign groups" of an advising student's schedule
 * (/advising-students/:id/schedule/groups; the header and stepper come from the journey, ScheduleJourney).
 *   layout    the template editor's Groups step (m08: GroupsStep's WeekGrid / WeekSummary / m08-ed-* styles): left
 *             "Courses", one course open at a time (CourseGroupsRow: each group a toggle, click again to deselect;
 *             full or clashing groups disabled with their reason, so no clash can be made here);
 *             right "<Name>'s week" + "n courses · h credit hours · no clashes", the group picked last dashed
 *   Auto-arrange (Sprint 3, drafts only): the button beside "Courses" swaps the course list for three clash-free weeks (AutoArrangePanel);
 *             the selected one is previewed on the week (dashed), "Use this week" saves all its groups and the toast has Undo
 *   footer    Back (Choose courses) · Saved · Save draft · Next: review
 * Marking ready (req 80) is the next step's action. A schedule that is no longer a draft shows ONE alert and
 * read-only courses. reload(): the journey reloads its draft after a save (the stepper follows).
 */

const TYPES = ['lecture', 'tutorial', 'lab'];
const STATUS = { ready_for_review: 'Ready for Student Review', processed: 'Processed' };

const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

function Skeleton() {
  return (
    <div className="m07-ag-skel" role="status" aria-label="Loading">
      <span style={{ width: '50%', height: 18 }} />
      <span style={{ width: '100%', height: 8 }} />
      <span style={{ width: '100%', height: 88, marginTop: 8 }} />
      <span style={{ width: '100%', height: 88 }} />
      <span style={{ width: '100%', height: 88 }} />
    </div>
  );
}

// onSaved (optional): after Save draft, instead of going to the student's page (Advising scheduling stays on the step)
export default function AssignGroupsStep({ scheduleId, reload, links, data, studentId, onSaved }) {
  const navigate = useNavigate();
  const toast = useToast();
  const [saving, setSaving] = useState(false);
  const [preview, setPreview] = useState(null); // hover / focus preview of a group in the week (display only; nothing is saved)
  const [saveError, setSaveError] = useState('');
  // Req 74: save the draft as it is (it records what is still missing), then back to the student
  const saveDraft = async () => {
    setSaving(true);
    setSaveError('');
    try {
      await saveDraftSchedule(studentId, data?.term?._id);
      toast('Draft saved. You can continue it later.');
      if (onSaved) onSaved();
      else navigate(`/advising-students/${studentId}`, { replace: true }); // the student's page; Back can't reopen the saved step
    } catch (err) {
      setSaveError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };
  const [schedule, setSchedule] = useState(null);
  const [error, setError] = useState('');
  const [openCourse, setOpenCourse] = useState(null); // course id open in place
  const guard = useEditGuard(); // a coordinator is asked once before changing an advisor's draft
  const [arranging, setArranging] = useState(false); // Auto-arrange is open in place of the course list
  const [option, setOption] = useState(null); // the Auto-arrange option previewed on the week (nothing is saved)
  const [replacing, setReplacing] = useState(null); // the option waiting for "Replace the current groups?"
  const [applying, setApplying] = useState(false);
  const [notice, setNotice] = useState(null); // why the last "Use this week" did not work: { tone, title, text }
  const [searches, setSearches] = useState(0); // goes up to make Auto-arrange search again
  const live = useRef(null); // the schedule on the page now (Undo may run after the advisor opened another student)
  live.current = schedule;
  const [picked, setPicked] = useState(null); // the group picked last: dashed on the week until the next pick

  useEffect(() => {
    let cancelled = false;
    setSchedule(null);
    setError('');
    setOpenCourse(null);
    setArranging(false);
    setOption(null);
    setReplacing(null);
    setNotice(null);
    fetchDraft(scheduleId)
      .then((s) => {
        if (cancelled) return;
        setSchedule(s);
        setOpenCourse(s.entries.find((e) => !e.complete)?.course._id ?? null); // start on the first unfinished course
      })
      .catch((err) => !cancelled && setError(errorMessage(err)));
    return () => {
      cancelled = true;
    };
  }, [scheduleId]);

  if (error) {
    return (
      <>
        <section className="m05-jr-card">
          <Alert tone="danger" title="Could not open the groups">
            {error}
          </Alert>
        </section>
        <JourneyFooter back={links[0]} />
      </>
    );
  }
  if (!schedule) {
    return (
      <>
        <section className="m05-jr-card">
          <Skeleton />
        </section>
        <JourneyFooter back={links[0]} />
      </>
    );
  }

  const isDraft = schedule.status === 'draft';
  const entries = schedule.entries;
  const finished = entries.length > 0 && entries.every((e) => e.complete);

  const afterSave = (updated, change) => {
    setSchedule(updated);
    reload?.(); // the stepper, status and issues follow
    if (change.picked) setPicked(change.picked);
  };

  // ---- Auto-arrange: save a whole set of groups (an option, or the previous ones for Undo)
  const saveGroups = async (base, groups) => {
    const updated = await applyGroups(base, groups);
    if (live.current?._id === updated._id) {
      setSchedule(updated);
      setPicked(null);
      setOpenCourse(updated.entries.find((e) => !e.complete)?.course._id ?? null);
    }
    reload?.();
    return updated;
  };
  /** After a failed save: show the draft as it really is now. Returns it, or null when it can't be read or another student is open. */
  const refreshDraft = async (id) => {
    const fresh = await fetchDraft(id).catch(() => null);
    if (!fresh || live.current?._id !== id) return null;
    setSchedule(fresh);
    reload?.();
    return fresh;
  };
  const undoWeek = async (applied, before) => {
    const now = live.current?._id === applied._id ? live.current : applied;
    if (!sameGroups(groupsOf(now), groupsOf(applied))) {
      toast('The groups were changed since, so nothing was undone', { tone: 'danger' }); // never overwrite a later choice
      return;
    }
    try {
      await saveGroups(now, before);
      toast('Previous groups restored');
    } catch (err) {
      toast(`The previous groups could not be restored: ${errorMessage(err)}`, { tone: 'danger', duration: 8000 });
      refreshDraft(now._id);
    }
  };
  const applyWeek = async (chosen) => {
    const before = groupsOf(schedule);
    setReplacing(null);
    setNotice(null);
    setApplying(true);
    try {
      const applied = await saveGroups(schedule, chosen.groups);
      if (live.current?._id === applied._id) {
        setArranging(false);
        setOption(null);
      }
      toast('Week applied', { duration: 10000, action: { label: 'Undo', onClick: () => undoWeek(applied, before) } });
    } catch (err) {
      const message = errorMessage(err);
      const fresh = await refreshDraft(schedule._id);
      if (live.current?._id !== schedule._id || (fresh && fresh.status !== 'draft')) {
        toast(message, { tone: 'danger' }); // another student is open, or the draft was locked meanwhile: the panel is gone
      } else if (err?.response?.status === 409) {
        // somebody took a seat (or changed a group) after the options were found: say so and search again
        setNotice({ tone: 'warning', title: 'That week is no longer available', text: `${message.replace(/(, so this option is no longer available.*|\. Choose another group)?\.?$/, '')}. Nothing was changed, and the options were updated.` });
        setSearches((n) => n + 1);
      } else {
        setNotice({ tone: 'danger', title: 'The week was not applied', text: message });
      }
    } finally {
      setApplying(false);
    }
  };
  // a draft that already has groups is asked about first; an empty one is not
  const chooseWeek = (chosen) => guard(() => (entries.some((e) => TYPES.some((t) => e[t])) ? setReplacing(chosen) : applyWeek(chosen)));

  // slots still without a group (step 3 lists them as issues): shown in the Next button's title, the button stays enabled
  const missing = entries.reduce((n, e) => n + TYPES.filter((t) => e.needs?.[t] && !e[t]).length, 0);
  const nextTitle = isDraft && !finished ? `${missing} slot${missing === 1 ? '' : 's'} missing` : undefined;

  // the right column: the template editor's week (WeekGrid + its blocks "CSEN 701" / "LEC 1 · H1") and summary
  const clashes = (data?.issues ?? []).filter((i) => i.type === 'clash');
  const creditHours = entries.reduce((n, e) => n + (e.course.creditHours ?? 0), 0);
  const weekSessions = [];
  entries.forEach((e, i) =>
    TYPES.forEach((t) => {
      const g = e[t];
      if (!g) return;
      g.sessions.forEach((x) => weekSessions.push({ ...x, code: e.course.code, name: e.course.name, type: t, groupNumber: g.groupNumber, color: i % 5, groupKey: String(g._id) }));
    })
  );
  // the previewed option's week, with each course's own colour
  const previewing = arranging && isDraft ? option : null;
  const optionSessions = (previewing?.sessions ?? []).map((x) => {
    const i = entries.findIndex((e) => e.course._id === x.courseId);
    return { ...x, code: x.courseCode, name: entries[i]?.course.name, color: Math.max(i, 0) % 5, groupKey: 'option' };
  });
  const firstName = data?.student?.fullName?.split(' ')[0] ?? schedule.student?.fullName?.split(' ')[0] ?? 'The student';
  return (
    <>
      <section className="m05-jr-card m07-ag3">
        {!isDraft && (
          <LockedNotice
            text={`Groups are locked because this schedule is ${STATUS[schedule.status] ?? schedule.status}.`}
            reviewTo={links[2]}
            canReopen={schedule.status === 'processed'}
            backToDraft={schedule.status === 'ready_for_review' ? { scheduleId: schedule._id, studentName: schedule.student?.fullName, onDone: reload } : null}
          />
        )}

        {/* the template editor's Groups layout: courses (one open at a time) | the student's week */}
        <div className="m08-ed-split">
          <div className="m08-ed-pick">
            {arranging && isDraft ? (
              <AutoArrangePanel
                schedule={schedule}
                name={firstName}
                selected={option}
                onSelect={setOption}
                onUse={chooseWeek}
                applying={applying}
                notice={notice}
                searches={searches}
                coursesTo={links[0]}
                onClose={() => {
                  setNotice(null);
                  setArranging(false);
                  setOption(null);
                }}
              />
            ) : (
              <>
                <div className="m07-aa-open">
                  <div className="m07-aa-open__text">
                    <h2 className="m08-ed-h2">Courses</h2>
                    <span className="m08-ed-muted">{`${plural(entries.length, 'course')} · ${creditHours} credit hours`}</span>
                  </div>
                  {isDraft && entries.length > 0 && (
                    <Button size="sm" variant="secondary" icon="calendar" onClick={() => setArranging(true)}>
                      Auto-arrange
                    </Button>
                  )}
                </div>
                <ul className="m08-ed-acc">
                  {entries.map((e) => (
                    <CourseGroupsRow
                      key={e.course._id}
                      scheduleId={schedule._id}
                      entry={e}
                      entries={entries}
                      onPreview={(p) => setPreview(p ? { ...p, color: entries.indexOf(e) % 5 } : null)}
                      open={openCourse === e.course._id}
                      readOnly={!isDraft}
                      onToggle={() => setOpenCourse((c) => (c === e.course._id ? null : e.course._id))}
                      onSaved={afterSave}
                      guard={guard}
                    />
                  ))}
                </ul>
              </>
            )}
          </div>

          <div className="m08-ed-week">
            <div className="m08-ed-week__head">
              <h2 className="m08-ed-h2">
                {`${firstName}'s week`}
                {previewing && <span className="m07-aa-tag">Preview, not saved</span>}
              </h2>
              <WeekSummary ed={{ fullRows: entries, creditHours, clashes: previewing ? [] : preview?.state === 'swap' ? [...clashes, { type: 'clash' }] : clashes }} />{/* a previewed clashing group counts while it is shown */}
            </div>
            <WeekGrid
              sessions={weekBlocks(previewing ? optionSessions : weekSessions).map((x) => (preview?.dimKey && x.groupKey === preview.dimKey ? { ...x, className: 'm07-ag-dim' } : preview?.hlKey && x.groupKey === preview.hlKey ? { ...x, className: 'm07-ag-hl' } : x))}
              ghosts={preview?.ghost?.map((x) => ({ ...x, state: preview.state })) ?? []}
              stackClashes
              compact
              twoLine
              rowHeight={64}
              highlightKeys={previewing ? ['option'] : picked ? [picked] : undefined}
            />
            <p className="m08-ed-muted">{previewing ? 'Dashed blocks are the option you selected. Nothing changes until you use it.' : 'The dashed block is the group you just picked. It updates as you choose.'}</p>
          </div>
        </div>
      </section>

      <ConfirmDialog
        open={Boolean(replacing)}
        onClose={() => setReplacing(null)}
        onConfirm={() => applyWeek(replacing)}
        title="Replace the Current Groups?"
        confirmLabel="Use this week"
        tone="primary"
      >
        {`The groups chosen now for ${firstName} are replaced by this week's.`}
      </ConfirmDialog>
      {saveError && (
        <Alert tone="danger" title="Could not save the draft">
          {saveError}
        </Alert>
      )}
      <JourneyFooter back={links[0]} status={<SavedStatus at={schedule.updatedAt} saving={saving} />}>
        {isDraft && (
          <Button variant="secondary" loading={saving} onClick={saveDraft}>
            Save draft
          </Button>
        )}
        <Button variant={isDraft ? 'primary' : 'secondary'} iconRight="arrowRight" title={nextTitle} onClick={() => navigate(links[2])}>
          Next: review
        </Button>
      </JourneyFooter>
    </>
  );
}
