import { useEffect, useMemo, useState } from 'react';
import { Alert, Button, Checkbox, Icon, IconButton, Modal, Select, Tag, TextField } from '../../../components/ui';
import { errorMessage } from '../../../api/client.js';
import { createCourse, fetchAllCourseCodes, updateCourse } from '../coursesApi.js';
import {
  COURSE_TYPE_OPTIONS,
  FACULTY_OPTIONS,
  MAJOR_OPTIONS,
  SEASON_OPTIONS,
  SEMESTER_OPTIONS,
  blankForm,
  buildPayload,
  formFromCourse,
  sumHours,
  validateCourseForm,
} from '../courseUtils.js';
import '../course-form.css';

// the fields that show their own error line; a server error about anything else goes in the red box
const SHOWN_FIELDS = ['code', 'name', 'creditHours', 'courseType', 'recommendedFor', 'offeringSeasons'];

// The pop-up's two steps, like Module 7's New Offering: the fields of step 1, the rest are on step 2.
const STEPS = ['Course', 'Majors and prerequisites'];
const STEP_1_FIELDS = ['code', 'name', 'lectureHours', 'tutorialHours', 'labHours', 'creditHours', 'courseType', 'faculty'];
const onStep1 = (errs) => Object.keys(errs).some((k) => errs[k] && STEP_1_FIELDS.includes(k));

/** The steps above the fields (the same look as New Offering's). */
function Stepper({ step }) {
  return (
    <ol aria-label="Steps" className="m06-cf__steps">
      {STEPS.map((label, i) => {
        const n = i + 1;
        const state = n < step ? 'done' : n === step ? 'current' : 'todo';
        return (
          <li key={label} className={`m06-cf__step is-${state}`} aria-current={state === 'current' ? 'step' : undefined}>
            <span className="m06-cf__stepdot">{state === 'done' ? <Icon name="check" size={12} /> : n}</span>
            {label}
          </li>
        );
      })}
    </ol>
  );
}

/**
 * One pop-up for both creating (course = null, req 18) and editing (req 20) a course. A centred pop-up in two steps
 * like Module 7's New Offering (course-form.css): 1 Course (code, name, hours, type, faculty), 2 Majors and
 * prerequisites (recommended majors, offering season, prerequisites). It never scrolls. Next checks step 1's fields;
 * Save checks everything and goes back to step 1 when a problem is there.
 */
export default function CourseFormDrawer({ open, course, onClose, onSaved }) {
  const isEdit = Boolean(course);

  const [form, setForm] = useState(blankForm);
  const [errors, setErrors] = useState({});
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);
  const [creditTouched, setCreditTouched] = useState(false);
  const [codes, setCodes] = useState([]);
  const [step, setStep] = useState(1);

  // Each time the pop-up opens, start from the course being edited (or an empty form).
  useEffect(() => {
    if (!open) return;
    setForm(course ? formFromCourse(course) : blankForm());
    setErrors({});
    setFormError('');
    setCreditTouched(false);
    setStep(1);
  }, [open, course]);

  // Load the existing course codes for the prerequisite picker.
  useEffect(() => {
    if (!open) return undefined;
    let ignore = false;
    fetchAllCourseCodes()
      .then((list) => !ignore && setCodes(list))
      .catch(() => {});
    return () => {
      ignore = true;
    };
  }, [open]);

  const clearError = (name) => setErrors((e) => ({ ...e, [name]: undefined }));

  const setText = (name) => (e) => {
    setForm((f) => ({ ...f, [name]: e.target.value }));
    clearError(name);
  };

  const setValue = (name) => (value) => {
    setForm((f) => ({ ...f, [name]: value }));
    clearError(name);
  };

  // The four hours fields take whole numbers only: no e, E, +, - or . from the keyboard (Ctrl / Cmd shortcuts still work),
  // and whatever gets in anyway (a paste of "1e3" or "-2") is cut down to its digits.
  const hoursKeys = (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (['e', 'E', '+', '-', '.'].includes(e.key)) e.preventDefault();
  };
  const digitsOnly = (v) => String(v).replace(/\D/g, '');

  // Changing an hours field recalculates credit hours, unless the admin typed credit hours themselves.
  const setHours = (name) => (e) => {
    const value = digitsOnly(e.target.value);
    setForm((f) => {
      const next = { ...f, [name]: value };
      if (!creditTouched) next.creditHours = String(sumHours(next));
      return next;
    });
    clearError('creditHours');
  };

  const setCredit = (e) => {
    setCreditTouched(true);
    setForm((f) => ({ ...f, creditHours: digitsOnly(e.target.value) }));
    clearError('creditHours');
  };

  // ---- recommended major + semester rows
  const setRow = (index, field) => (value) => {
    setForm((f) => ({
      ...f,
      recommendedFor: f.recommendedFor.map((row, i) => (i === index ? { ...row, [field]: value } : row)),
    }));
    clearError('recommendedFor');
  };
  const addRow = () => setForm((f) => ({ ...f, recommendedFor: [...f.recommendedFor, { major: '', semester: '' }] }));
  const removeRow = (index) =>
    setForm((f) => ({
      ...f,
      recommendedFor:
        f.recommendedFor.length > 1 ? f.recommendedFor.filter((_, i) => i !== index) : [{ major: '', semester: '' }],
    }));

  // ---- seasons and prerequisites
  const toggleSeason = (season) => {
    setForm((f) => ({
      ...f,
      offeringSeasons: f.offeringSeasons.includes(season)
        ? f.offeringSeasons.filter((s) => s !== season)
        : [...f.offeringSeasons, season],
    }));
    clearError('offeringSeasons');
  };

  const addPrerequisite = (code) => {
    if (!code) return;
    setForm((f) => (f.prerequisites.includes(code) ? f : { ...f, prerequisites: [...f.prerequisites, code] }));
  };
  const removePrerequisite = (code) =>
    setForm((f) => ({ ...f, prerequisites: f.prerequisites.filter((c) => c !== code) }));

  // A course can't require itself, and each prerequisite is picked only once.
  const prerequisiteOptions = useMemo(() => {
    const own = form.code.trim().replace(/\s+/g, ' ').toUpperCase();
    return codes.filter((c) => c !== own && !form.prerequisites.includes(c));
  }, [codes, form.code, form.prerequisites]);

  // Step 1 -> 2: only step 1's fields are checked here; the rest are checked on Save.
  const next = () => {
    const found = validateCourseForm(form);
    const mine = Object.fromEntries(Object.entries(found).filter(([k]) => STEP_1_FIELDS.includes(k)));
    setErrors(mine);
    if (!Object.keys(mine).length) setStep(2);
  };

  const save = async () => {
    setFormError('');
    const found = validateCourseForm(form);
    if (Object.keys(found).length) {
      setErrors(found); // each message is shown under its own field, so no red box as well
      if (onStep1(found)) setStep(1);
      return;
    }

    try {
      setSaving(true);
      const payload = buildPayload(form);
      const saved = isEdit ? await updateCourse(course._id, payload) : await createCourse(payload);
      onSaved(saved, isEdit);
    } catch (err) {
      // Validation errors from the backend come as { details: { field: message } }: shown under those fields.
      // The red box is only for an answer that names no field (e.g. the server is down).
      const fieldErrors = err?.response?.data?.details || {};
      setErrors(fieldErrors);
      if (onStep1(fieldErrors)) setStep(1);
      const onAField = Object.keys(fieldErrors).some((k) => SHOWN_FIELDS.includes(k));
      setFormError(onAField ? '' : errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title={isEdit ? `Edit ${course.code}` : 'New Course'}
      description="Follow the MET and DMET curriculum sheet."
      req={isEdit ? '20' : '18'}
      width={760}
      className="m06-cf"
    >
      <Stepper step={step} />
      <div className="m06-cf__body">
        {formError && <Alert tone="danger">{formError}</Alert>}

        {step === 1 && (
          <>

        <div className="m06-cf__row m06-cf__row--name">
          <TextField
            label="Course code"
            placeholder="CSEN 704"
            value={form.code}
            onChange={setText('code')}
            error={errors.code}
          />
          <TextField
            label="Course name"
            placeholder="Advanced Computer Lab"
            value={form.name}
            onChange={setText('name')}
            error={errors.name}
          />
        </div>

        <div className="m06-cf__row m06-cf__row--hours">
          <TextField label="Lecture hours" type="number" min="0" value={form.lectureHours} onChange={setHours('lectureHours')} onKeyDown={hoursKeys} />
          <TextField label="Tutorial hours" type="number" min="0" value={form.tutorialHours} onChange={setHours('tutorialHours')} onKeyDown={hoursKeys} />
          <TextField label="Lab hours" type="number" min="0" value={form.labHours} onChange={setHours('labHours')} onKeyDown={hoursKeys} />
          <TextField
            label="Credit hours"
            type="number"
            min="0"
            hint="Lecture + tutorial + lab"
            value={form.creditHours}
            onChange={setCredit}
            onKeyDown={hoursKeys}
            error={errors.creditHours}
          />
        </div>

        <div className="m06-cf__block">
          <div className="m06-cf__row m06-cf__row--two">
            <Select
              label="Course type"
              options={COURSE_TYPE_OPTIONS}
              value={form.courseType}
              onChange={setValue('courseType')}
              placeholder="Select type"
            />
            <Select label="Faculty" options={FACULTY_OPTIONS} value={form.faculty} onChange={setValue('faculty')} />
          </div>
          {errors.courseType && <div className="m06-cf__error">{errors.courseType}</div>}
        </div>
          </>
        )}

        {step === 2 && (
          <>

        <div className="m06-cf__block">
          <div className="m06-cf__label">Recommended major and semester</div>
          <div className="m06-cf__majors">
            {form.recommendedFor.map((row, index) => (
              <div key={index} className="m06-cf__major">
                <div>
                  <Select
                    label="Major"
                    options={MAJOR_OPTIONS}
                    value={row.major}
                    onChange={setRow(index, 'major')}
                    placeholder="Major"
                  />
                </div>
                <div>
                  <Select
                    label="Semester"
                    options={SEMESTER_OPTIONS}
                    value={row.semester}
                    onChange={setRow(index, 'semester')}
                    placeholder="Semester"
                  />
                </div>
                <IconButton icon="x" label="Remove this row" onClick={() => removeRow(index)} />
              </div>
            ))}
          </div>
          <div>
            <Button size="sm" icon="plus" onClick={addRow}>
              Add another major
            </Button>
          </div>
          {errors.recommendedFor && <div className="m06-cf__error">{errors.recommendedFor}</div>}
        </div>

        <div className="m06-cf__block">
          <div className="m06-cf__label">Offering season</div>
          <div className="m06-cf__seasons">
            {SEASON_OPTIONS.map((season) => (
              <Checkbox
                key={season}
                label={season}
                checked={form.offeringSeasons.includes(season)}
                onChange={() => toggleSeason(season)}
              />
            ))}
          </div>
          {errors.offeringSeasons && <div className="m06-cf__error">{errors.offeringSeasons}</div>}
        </div>

        <div className="m06-cf__block">
          <div className="m06-cf__label">Prerequisites</div>
          <Select
            options={prerequisiteOptions}
            value=""
            onChange={addPrerequisite}
            placeholder="Add a prerequisite"
          />
          <div className="m06-cf__tags">
            {form.prerequisites.length === 0 && <span className="m06-cf__none">None</span>}
            {form.prerequisites.map((code) => (
              <Tag key={code} onRemove={() => removePrerequisite(code)}>
                {code}
              </Tag>
            ))}
          </div>
        </div>
          </>
        )}
      </div>

      {/* the buttons: a bar at the bottom, as in New Offering */}
      <div className="m06-cf__foot">
        <span className="m06-cf__count">{`Step ${step} of ${STEPS.length}`}</span>
        {step === 1 ? (
          <>
            <Button variant="ghost" onClick={onClose} disabled={saving}>
              Cancel
            </Button>
            <Button variant="primary" onClick={next}>
              Next: majors and prerequisites
            </Button>
          </>
        ) : (
          <>
            <Button variant="ghost" onClick={() => setStep(1)} disabled={saving}>
              Back
            </Button>
            <Button variant="primary" icon="check" onClick={save} loading={saving}>
              Save course
            </Button>
          </>
        )}
      </div>
    </Modal>
  );
}
