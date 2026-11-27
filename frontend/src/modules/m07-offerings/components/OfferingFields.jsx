import { useState } from 'react';
import { Button, Select, TextField, Tag, Note } from '../../../components/ui';
import { MAJORS } from '../../../constants/enums';

/**
 * MODULE 7: the two form pieces shared by the "New offering" and "Edit details" drawers.
 *   <InstructorsField value={names} onChange={setNames} draft={text} onDraftChange={setText} />
 *   <EligibleGroupsField value={groups} onChange={setGroups} />
 */

export const MAJOR_LABEL = { CS: 'CS', DMET: 'DMET', UNDECLARED: 'Undeclared' };
export const eligibleLabel = ({ major, semester }) => `${MAJOR_LABEL[major] ?? major} · Sem ${semester}`;
const sameEligible = (a, b) => a.major === b.major && a.semester === b.semester;

/** A name typed in the box but not added yet still counts when the form is saved. */
export const withDraft = (names, draft) => {
  const name = draft.trim();
  return name && !names.includes(name) ? [...names, name] : names;
};

/** Instructors as removable tags. Type a name, then press Enter or Add. */
export function InstructorsField({ value, onChange, draft, onDraftChange }) {
  const add = () => {
    const name = draft.trim();
    if (!name) return;
    if (!value.includes(name)) onChange([...value, name]);
    onDraftChange('');
  };

  return (
    <div className="m07-block m07-block--instructors">
      <div className="ot-row" style={{ alignItems: 'flex-end' }}>
        <TextField
          label="Instructors"
          placeholder="e.g. Dr. Amr Talaat"
          value={draft}
          onChange={(e) => onDraftChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              add();
            }
          }}
        />
        <Button className="m07-add" icon="plus" onClick={add} disabled={!draft.trim()}>
          Add
        </Button>
      </div>
      {value.length > 0 && (
        <div className="ot-row" style={{ flexWrap: 'wrap' }}>
          {value.map((name) => (
            <Tag key={name} onRemove={() => onChange(value.filter((n) => n !== name))}>
              {name}
            </Tag>
          ))}
        </div>
      )}
    </div>
  );
}

/** Eligible major/semester groups as removable tags, plus a small "add one" row. */
export function EligibleGroupsField({ value, onChange, emptyHint = 'None yet.' }) {
  const [major, setMajor] = useState('CS');
  const [semester, setSemester] = useState('');
  const [error, setError] = useState('');

  const add = () => {
    const number = Number(semester);
    if (!Number.isInteger(number) || number < 1 || number > 10) {
      setError('Enter a semester from 1 to 10');
      return;
    }
    const group = { major, semester: number };
    if (!value.some((g) => sameEligible(g, group))) onChange([...value, group]);
    setSemester('');
    setError('');
  };

  return (
    <div className="m07-block">
      <div className="m07-block__head">
        <span className="m07-label">Eligible groups</span>
        <div className="ot-row" style={{ alignItems: 'flex-start' }}>
          <Select label="Major" options={MAJORS.map((m) => ({ value: m, label: MAJOR_LABEL[m] ?? m }))} value={major} onChange={setMajor} width={150} />
          <TextField
            label="Semester"
            type="number"
            min={1}
            max={10}
            placeholder="1 to 10"
            value={semester}
            onChange={(e) => {
              setSemester(e.target.value);
              setError('');
            }}
            error={error}
          />
          <div style={{ paddingTop: 22 }}>
            <Button className="m07-add" icon="plus" onClick={add} disabled={!semester}>
              Add
            </Button>
          </div>
        </div>
      </div>
      {value.length > 0 ? (
        <div className="ot-row" style={{ flexWrap: 'wrap' }}>
          {value.map((g) => (
            <Tag key={`${g.major}-${g.semester}`} onRemove={() => onChange(value.filter((x) => !sameEligible(x, g)))}>
              {eligibleLabel(g)}
            </Tag>
          ))}
        </div>
      ) : (
        <Note>{emptyHint}</Note>
      )}
    </div>
  );
}
