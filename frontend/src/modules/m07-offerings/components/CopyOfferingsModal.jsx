import { useEffect, useMemo, useState } from 'react';
import { Button, Select, Checkbox, Tag, Alert, Note, Spinner, EmptyState, useToast } from '../../../components/ui';
import M7Modal from './M7Modal';
import { errorMessage } from '../../../api/client';
import { fetchCopyPreview, copyOfferings, fetchForecast } from '../api';
import './seat-outlook.css';

/**
 * MODULE 7, req 24: copy a previous term's offerings into the term chosen on the page.
 *   1. choose the source academic year and season (only terms BEFORE the target are offered)
 *   2. preview: every offering ticked; ones already in the target are skipped; source drafts, season hints and
 *      expected clashes are marked
 *   3. copy: a summary of what was copied, skipped and what clashes, so the admin knows what to review
 * Copies are drafts with no students; the admin reviews them and publishes them on the page.
 *
 *   <CopyOfferingsModal open={open} terms={terms} target={targetTerm} onClose={close} onCopied={(result) => ...} />
 */

const SEASON_ORDER = ['Winter', 'Spring', 'Summer'];
const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

/** { lecture: 1, tutorial: 5, lab: 3 }  ->  "1 L · 5 T · 3 Lab" */
function groupSummary({ lecture, tutorial, lab }) {
  const parts = [lecture && `${lecture} L`, tutorial && `${tutorial} T`, lab && `${lab} Lab`].filter(Boolean);
  return parts.length ? parts.join(' · ') : 'No groups';
}

/**
 * Demand Forecast: after copying, how many of the copied courses look short of seats (an estimate), with a way to review just those.
 * Quiet when everything looks fine or when the forecast can't be loaded.
 */
function SeatLook({ termId, copiedCodes, onReview }) {
  const [look, setLook] = useState(null);
  useEffect(() => {
    let alive = true;
    fetchForecast(termId)
      .then((f) => {
        if (!alive) return;
        const mine = f.courses.filter((c) => copiedCodes.has(c.code) && c.outlook);
        const count = (status) => mine.filter((c) => c.outlook.status === status).length;
        setLook({ short: count('short'), tight: count('tight'), enough: mine.length - count('short') - count('tight'), total: mine.length });
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, [termId, copiedCodes]);
  if (!look || look.total === 0) return null;
  const needy = look.short + look.tight;
  const parts = [
    ['is-short', look.short, 'need seats'],
    ['is-tight', look.tight, 'nearly full'],
    ['is-enough', look.enough, 'enough seats'],
  ];
  return (
    <div className="m07-sizebar" aria-label="Seats of the copied courses">
      <div className="m07-sizebar__top">
        <span>
          Seats of the <b>{plural(look.total, 'copied course')}</b> <span className="m07-sizebar__soft">(an estimate)</span>
        </span>
        {needy > 0 && (
          <Button size="sm" variant="secondary" onClick={onReview}>
            Review the {needy}
          </Button>
        )}
      </div>
      <div className="m07-sizebar__split" role="img" aria-label={parts.map(([, n, word]) => `${n} ${word}`).join(', ')}>
        {parts.map(([cls, n]) => n > 0 && <i key={cls} className={cls} style={{ flexGrow: n }} />)}
      </div>
      <div className="m07-sizebar__legend">
        {parts.map(([cls, n, word]) => n > 0 && (
          <span key={cls}>
            <i className={`m07-sizebar__dot ${cls}`} />
            {`${n} ${word}`}
          </span>
        ))}
      </div>
    </div>
  );
}

/** What happened after copying. */
function CopyResult({ result, termId, onReviewSeats }) {
  const { copied, skipped, conflicts, target } = result;
  const copiedCodes = useMemo(() => new Set(copied.map((c) => c.course?.code ?? c.course)), [copied]);
  return (
    <div className="ot-col">
      <Alert tone={conflicts.length ? 'warning' : 'success'} title={`${plural(copied.length, 'offering')} copied as drafts into ${target.name}`}>
        {skipped.length > 0 && `${skipped.length} skipped because ${skipped.length === 1 ? 'it was' : 'they were'} already there. `}
        {conflicts.length > 0 ? `${plural(conflicts.length, 'clash')} to fix before publishing.` : 'No clashes found.'}
      </Alert>

      {conflicts.length > 0 && (
        <div className="ot-field">
          <span>Clashes to fix (also marked on each offering)</span>
          <ul className="ot-col" style={{ gap: 4, margin: 0, paddingLeft: 18 }}>
            {conflicts.map((c, i) => (
              <li key={i}>
                <strong className="ot-mono">{c.course}</strong> · {c.message}
              </li>
            ))}
          </ul>
        </div>
      )}

      {skipped.length > 0 && (
        <div className="ot-field">
          <span>Skipped (already in {target.name})</span>
          <div className="ot-row" style={{ flexWrap: 'wrap' }}>
            {skipped.map((s) => (
              <Tag key={s.course}>{s.course}</Tag>
            ))}
          </div>
        </div>
      )}

      {termId && <SeatLook termId={termId} copiedCodes={copiedCodes} onReview={onReviewSeats} />}

    </div>
  );
}

export default function CopyOfferingsModal({ open, onClose, terms = [], target, onCopied, onReviewSeats }) {
  const toast = useToast();
  const [year, setYear] = useState('');
  const [season, setSeason] = useState('');
  const [preview, setPreview] = useState(null);
  const [checked, setChecked] = useState([]);
  const [loading, setLoading] = useState(false);
  const [copying, setCopying] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);

  // Only terms that come BEFORE the target can be copied from ("a previous term").
  const previous = useMemo(
    () => (target ? terms.filter((t) => t._id !== target._id && t.termStart && target.termStart && new Date(t.termStart) < new Date(target.termStart)) : []),
    [terms, target]
  );
  const years = [...new Set(previous.map((t) => t.academicYear))].sort().reverse();
  const seasonsFor = (y) => SEASON_ORDER.filter((s) => previous.some((t) => t.academicYear === y && t.season === s));
  const source = previous.find((t) => t.academicYear === year && t.season === season);

  // Opening: start with the same season last time (the usual case), otherwise the most recent earlier term.
  useEffect(() => {
    if (!open) return;
    setResult(null);
    setError('');
    setPreview(null);
    setChecked([]);
    const newestFirst = [...previous].sort((a, b) => new Date(b.termStart) - new Date(a.termStart));
    const start = newestFirst.find((t) => t.season === target?.season) ?? newestFirst[0];
    setYear(start?.academicYear ?? '');
    setSeason(start?.season ?? '');
  }, [open, target?._id]); // eslint-disable-line react-hooks/exhaustive-deps

  // Load the preview whenever the source term changes; tick everything that can be copied.
  useEffect(() => {
    if (!open || !source || !target) {
      setPreview(null);
      return undefined;
    }
    let cancelled = false;
    setLoading(true);
    setError('');
    fetchCopyPreview(source._id, target._id)
      .then((p) => {
        if (cancelled) return;
        setPreview(p);
        setChecked(p.items.filter((i) => !i.alreadyInTarget).map((i) => i._id));
      })
      .catch((err) => {
        if (!cancelled) setError(errorMessage(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [open, source?._id, target?._id]); // eslint-disable-line react-hooks/exhaustive-deps

  const copyable = preview?.items.filter((i) => !i.alreadyInTarget) ?? [];
  const allChecked = copyable.length > 0 && copyable.every((i) => checked.includes(i._id));
  const toggle = (id) => setChecked((current) => (current.includes(id) ? current.filter((x) => x !== id) : [...current, id]));

  const changeYear = (y) => {
    setYear(y);
    if (!seasonsFor(y).includes(season)) setSeason(seasonsFor(y)[0] ?? '');
  };

  const copy = async () => {
    setCopying(true);
    setError('');
    try {
      const res = await copyOfferings({ fromTermId: source._id, toTermId: target._id, offeringIds: checked });
      setResult(res);
      toast(`${plural(res.copied.length, 'offering')} copied as drafts`);
      onCopied?.(res);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setCopying(false);
    }
  };

  const footer = result ? (
    <Button variant="primary" onClick={onClose}>
      Done
    </Button>
  ) : (
    <>
      <Button variant="ghost" onClick={onClose}>
        Cancel
      </Button>
      <Button variant="primary" icon="check" loading={copying} disabled={!checked.length || loading || !source} onClick={copy}>
        {`Copy ${plural(checked.length, 'offering')}`}
      </Button>
    </>
  );

  return (
    <M7Modal
      width={900}
      open={open}
      onClose={onClose}
      title={`Copy Offerings into ${target?.name ?? 'This Term'}`}
      description="Copies are drafts with no students. Review them, fix any clashes, then publish."
      footer={footer}
    >
      {error && <Alert tone="danger">{error}</Alert>}

      {result ? (
        <CopyResult
          result={result}
          termId={target?._id}
          onReviewSeats={() => {
            onReviewSeats?.();
            onClose?.();
          }}
        />
      ) : previous.length === 0 ? (
        <Note>There is no earlier term to copy from.</Note>
      ) : (
        <>
          <div className="ot-row" style={{ alignItems: 'flex-start' }}>
            <Select label="Copy from academic year" options={years.map((y) => ({ value: y, label: y }))} value={year} onChange={changeYear} width={200} />
            <Select label="Season" options={seasonsFor(year).map((s) => ({ value: s, label: s }))} value={season} onChange={setSeason} width={160} />
          </div>

          {loading ? (
            <Spinner />
          ) : preview && preview.items.length === 0 ? (
            <EmptyState icon="layers" title="Nothing to copy" description={`${preview.source.name} has no offerings.`} />
          ) : (
            preview && (
              <>
                <div className="ot-row" style={{ justifyContent: 'space-between' }}>
                  <Checkbox label="Select all" checked={allChecked} disabled={!copyable.length} onChange={() => setChecked(allChecked ? [] : copyable.map((i) => i._id))} />
                  <span className="ot-muted">
                    {checked.length} of {copyable.length} selected
                  </span>
                </div>
                <ul className="ot-col" style={{ gap: 6, listStyle: 'none', margin: 0, padding: 0 }} aria-label="Offerings to copy">
                  {preview.items.map((i) => (
                    <li key={i._id} className="ot-listitem ot-listitem--bordered" style={i.alreadyInTarget ? { opacity: 0.6 } : undefined}>
                      <Checkbox aria-label={`Copy ${i.course.code}`} checked={checked.includes(i._id)} disabled={i.alreadyInTarget} onChange={() => toggle(i._id)} />
                      <span className="ot-listitem__body">
                        <span className="ot-listitem__title ot-mono">{i.course.code}</span>
                        <span className="ot-listitem__sub">
                          {i.course.name} · {groupSummary(i.groupCounts)}
                        </span>
                        {i.alreadyInTarget && <span className="ot-listitem__sub">Already in {preview.target.name}, so it will be skipped</span>}
                        {!i.alreadyInTarget && !i.isPublished && (
                          <span className="ot-listitem__sub">Still a draft in {preview.source.name} (it was never published)</span>
                        )}
                        {i.seasonHint && (
                          <span className="ot-listitem__sub" style={{ color: 'var(--warning)' }}>
                            {i.seasonHint}
                          </span>
                        )}
                        {i.conflicts.map((m, k) => (
                          <span key={k} className="ot-listitem__sub" style={{ color: 'var(--danger)' }}>
                            ⚠ {m}
                          </span>
                        ))}
                      </span>
                      {i.alreadyInTarget ? <Tag>Already there</Tag> : !i.isPublished && <Tag>Draft</Tag>}
                    </li>
                  ))}
                </ul>
              </>
            )
          )}
        </>
      )}
    </M7Modal>
  );
}