import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Button, EmptyState, Icon, IconButton, Spinner } from '../../../components/ui';
import { DAYS } from '../../../constants/enums';
import { errorMessage } from '../../../api/client';
import { USE_SAMPLE, loadOptions } from '../autoArrange';
import { shortDay } from '../groupText';
import '../auto-arrange.css';

/**
 * MODULE 7, Sprint 3 "Auto-arrange": up to three clash-free weeks for an advising student's draft, best first, each with the
 * preferences it meets and misses. It takes the place of the course list in step 2 (Assign groups), so the student's week
 * stays visible beside it. The selected option is previewed on that week (the best one at first); nothing is saved until
 * "Use this week".
 *   schedule   the draft (fetchDraft) · name  the student's first name · onClose()  back to the course list
 *   selected   the previewed option · onSelect(option | null) (a stable function) · onUse(option) · applying
 *   notice     why the last "Use this week" failed: { tone, title, text } · searches  a new number searches again
 *   coursesTo  step 1 (Choose courses), offered when the courses have no clash-free week
 */

const plural = (n, w) => `${n} ${w}${n === 1 ? '' : 's'}`;

/** The six teaching days: teal = classes that day, grey = off. */
function DayStrip({ sessions }) {
  const busy = new Set(sessions.map((s) => s.day));
  const off = DAYS.filter((d) => !busy.has(d));
  return (
    <div className="m07-aa-days" role="img" aria-label={off.length ? `Days off: ${off.join(', ')}` : 'Classes every day'}>
      {DAYS.map((d) => (
        <span key={d} className={`m07-aa-day${busy.has(d) ? ' is-busy' : ''}`}>
          {shortDay(d)}
        </span>
      ))}
    </div>
  );
}

function OptionCard({ option, number, selected, onSelect, onUse, applying }) {
  const wishes = option.satisfied.length + option.missed.length;
  const gaps = option.gaps === 0 ? 'no gaps' : plural(option.gaps, 'gap');
  return (
    <li className={`m07-aa-card${selected ? ' is-selected' : ''}`}>
      <div className="m07-aa-card__head">
        <h3>
          {/* the whole card is the click target (its ::after) */}
          <button type="button" className="m07-aa-pick" aria-pressed={selected} disabled={applying} onClick={onSelect}>
            {`Option ${number}`}
          </button>
        </h3>
        {number === 1 && <span className="m07-aa-best">Best match</span>}
        <span className="m07-aa-sum">{wishes ? `${option.satisfied.length} of ${plural(wishes, 'preference')} · ${gaps}` : gaps}</span>
      </div>
      <DayStrip sessions={option.sessions} />
      {wishes > 0 && (
        <ul className="m07-aa-why">
          {option.satisfied.map((text) => (
            <li key={text} className="is-met">
              <Icon name="check" size={14} />
              <span>{text}</span>
            </li>
          ))}
          {option.missed.map((text) => (
            <li key={text}>
              <Icon name="x" size={14} />
              <span>{`Not met: ${text.charAt(0).toLowerCase()}${text.slice(1)}`}</span>
            </li>
          ))}
        </ul>
      )}
      {selected && (
        <div className="m07-aa-use">
          <Button size="sm" variant="primary" icon="check" loading={applying} onClick={onUse}>
            Use this week
          </Button>
        </div>
      )}
    </li>
  );
}

export default function AutoArrangePanel({ schedule, name, selected, onSelect, onUse, applying = false, notice, searches = 0, coursesTo, onClose }) {
  const [result, setResult] = useState(null); // { options, stoppedEarly, reason }
  const [error, setError] = useState('');
  const headRef = useRef(null);
  const latest = useRef(0); // only the newest search may set the result
  const scheduleRef = useRef(schedule);
  scheduleRef.current = schedule;

  const search = useCallback(async () => {
    const mine = ++latest.current;
    setResult(null);
    setError('');
    onSelect(null);
    try {
      const data = await loadOptions(scheduleRef.current);
      if (mine !== latest.current) return;
      setResult(data);
      onSelect(data.options[0] ?? null);
    } catch (err) {
      if (mine === latest.current) setError(errorMessage(err));
    }
  }, [onSelect]);

  useEffect(() => {
    headRef.current?.focus(); // the panel replaced the button that opened it
    search();
    return () => {
      latest.current += 1;
    };
  }, [schedule._id, searches, search]);

  const options = result?.options ?? [];
  const ranked = options.some((o) => o.satisfied.length + o.missed.length > 0);
  return (
    <section className="m07-aa" aria-labelledby="m07-aa-title">
      <div className="m07-aa__head">
        <h2 id="m07-aa-title" className="m08-ed-h2" tabIndex={-1} ref={headRef}>
          Auto-arrange
        </h2>
        <IconButton icon="x" label="Back to the courses" disabled={applying} onClick={onClose} />
      </div>

      {notice && (
        <Alert tone={notice.tone} title={notice.title}>
          {notice.text}
        </Alert>
      )}
      {error && (
        <Alert tone="danger" title="Could not arrange the week">
          {error}{' '}
          <Button size="sm" variant="secondary" onClick={search}>
            Try again
          </Button>
        </Alert>
      )}
      {!result && !error && <Spinner label="Trying combinations…" />}
      {result && options.length === 0 && (
        <EmptyState
          icon="calendar"
          title={result.stoppedEarly ? 'No week found in time' : 'No clash-free week'}
          description={result.reason ?? (result.stoppedEarly ? 'There are too many combinations to try them all.' : 'These courses have no groups that fit together.')}
          action={
            result.stoppedEarly ? (
              <Button size="sm" variant="secondary" onClick={search}>
                Try again
              </Button>
            ) : (
              <Button size="sm" variant="secondary" as={Link} to={coursesTo}>
                Change the courses
              </Button>
            )
          }
        />
      )}

      {options.length > 0 && (
        <>
          <p className="m08-ed-muted">
            {USE_SAMPLE ? `Clash-free weeks. Sample ranking, not ${name}'s preferences yet.` : ranked ? `Clash-free weeks, ranked by ${name}'s preferences.` : `Clash-free weeks, ranked by fewest gaps. ${name} saved no preferences.`}
            {result.stoppedEarly && ' These are the best found so far.'}
          </p>
          <ol className="m07-aa-list">
            {options.map((o, i) => (
              <OptionCard key={i} option={o} number={i + 1} selected={selected === o} onSelect={() => onSelect(o)} onUse={() => onUse(o)} applying={applying} />
            ))}
          </ol>
        </>
      )}
    </section>
  );
}
