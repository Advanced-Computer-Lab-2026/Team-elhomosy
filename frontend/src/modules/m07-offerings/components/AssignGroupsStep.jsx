import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Alert, Button, Icon, useToast } from '../../../components/ui';
import { saveDraftSchedule } from '../../m06-catalogue/draftScheduleApi';
import { errorMessage } from '../../../api/client';
import { fetchDraft } from '../api';
import { TYPE_LABEL } from '../groupText';
import CourseChooser from './CourseChooser';
import { Chip, JourneyFooter, LockedNotice, MiniBar } from '../../m05-advisors/journey/JourneyParts';
import '../assign-groups.css';

/**
 * MODULE 7, reqs 75-78: step 2 "Assign groups" of an advising student's schedule
 * (/advising-students/:id/schedule/groups; the header and stepper come from the journey, ScheduleJourney).
 *   progress  "x of y courses ready" + a thin bar
 *   courses   the course being worked on is open in place (CourseChooser); the others are closed blocks with
 *             what is chosen / missing and one secondary "Choose groups" button (one course open at a time)
 *   footer    Back (Choose courses) · Next: review
 * Marking ready (req 80) is the next step's action. A schedule that is no longer a draft shows ONE alert and
 * read-only courses. reload(): the journey reloads its draft after a save (the stepper follows).
 */

const TYPES = ['lecture', 'tutorial', 'lab'];
const STATUS = { ready_for_review: 'Ready for Student Review', processed: 'Processed' };

const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

/** A closed course: code + name, what is chosen / missing, one secondary button. */
function ClosedCourse({ entry, onOpen, readOnly = false }) {
  return (
    <section className="m07-course" aria-label={`${entry.course.code} ${entry.course.name}`}>
      <div className="m07-course__head">
        <span className="m07-course__title">
          <strong className="ot-mono">{entry.course.code}</strong> {entry.course.name}
        </span>
        {!readOnly && (
          <Button size="sm" variant="secondary" onClick={onOpen}>
            {entry.complete ? 'Change groups' : 'Choose groups'}
          </Button>
        )}
      </div>
      <span className="m07-course__needs">
        {TYPES.filter((t) => entry.needs?.[t]).map((t) =>
          entry[t] ? (
            <span key={t} className="m07-need is-ok">
              <Icon name="check" size={13} />
              {`${TYPE_LABEL[t]} ${entry[t].groupNumber}`}
            </span>
          ) : (
            <span key={t} className="m07-need is-todo">
              <span className="m07-need__ring" aria-hidden="true" />
              {`${TYPE_LABEL[t]} not chosen`}
            </span>
          )
        )}
      </span>
    </section>
  );
}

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

  useEffect(() => {
    let cancelled = false;
    setSchedule(null);
    setError('');
    setOpenCourse(null);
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
  // the next unfinished course AFTER this one (never wrapping back to earlier ones)
  const nextAfter = (list, courseId) => list.slice(list.findIndex((e) => e.course._id === courseId) + 1).find((e) => !e.complete) ?? null;

  const afterSave = (courseId, updated) => {
    const current = updated ?? schedule;
    if (updated) {
      setSchedule(updated);
      reload?.(); // the stepper and status follow
    }
    setOpenCourse(nextAfter(current.entries, courseId)?.course._id ?? null);
  };

  // slots still without a group (step 3 lists them as issues): shown in the button's title, the button stays enabled
  const missing = entries.reduce((n, e) => n + TYPES.filter((t) => e.needs?.[t] && !e[t]).length, 0);
  const nextTitle = isDraft && !finished ? `${missing} slot${missing === 1 ? '' : 's'} missing` : undefined;

  // one compact line on top: how many courses are ready + a clash chip that scrolls to the first clashing course
  const ready = schedule.completeCourses;
  const clashes = (data?.issues ?? []).filter((i) => i.type === 'clash');
  const toClash = () => {
    const code = clashes[0]?.courseCode;
    const el = code && document.querySelector(`.m07-ag-course[data-code="${CSS.escape(code)}"]`);
    if (!el) return;
    el.scrollIntoView({ behavior: 'smooth', block: 'center' });
    el.querySelector('button, a')?.focus({ preventScroll: true });
  };
  return (
    <>
      <section className="m05-jr-card m07-ag-step">
        {!isDraft && (
          <LockedNotice
            text={`Groups are locked because this schedule is ${STATUS[schedule.status] ?? schedule.status}.`}
            reviewTo={links[2]}
            canReopen={schedule.status === 'processed'}
          />
        )}

        <div className="m07-ag-summary">
          <strong>{`${ready} of ${plural(entries.length, 'course')} ready`}</strong>
          <MiniBar value={ready} max={entries.length} label="Courses ready" tone={finished ? 'success' : 'primary'} />
          {clashes.length === 0 ? (
            <Chip tone="neutral">Clashes: none</Chip>
          ) : (
            <button type="button" className="m07-ag-clash" onClick={toClash} title={clashes[0].message}>
              {clashes.length === 1 ? '1 clash' : `${clashes.length} clashes`}
            </button>
          )}
        </div>

        <div className="m07-courses">
          {entries.map((e) => (
            <div key={e.course._id} className="m07-ag-course" data-code={e.course.code}>
              {isDraft && e.course._id === openCourse ? (
                <CourseChooser
                  scheduleId={schedule._id}
                  entry={e}
                  hasNext={Boolean(nextAfter(entries, e.course._id))}
                  onCancel={() => setOpenCourse(null)}
                  onSaved={(updated) => afterSave(e.course._id, updated)}
                />
              ) : (
                <ClosedCourse entry={e} readOnly={!isDraft} onOpen={() => setOpenCourse(e.course._id)} />
              )}
            </div>
          ))}
        </div>
      </section>

      {saveError && (
        <Alert tone="danger" title="Could not save the draft">
          {saveError}
        </Alert>
      )}
      <JourneyFooter back={links[0]}>
        {isDraft && schedule.updatedAt && (
          <span className="m06-cc-saved">{`Saved ${new Date(schedule.updatedAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`}</span>
        )}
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
