import { useEffect, useMemo, useRef, useState } from 'react';
import api from '../../../api/client';

/**
 * MODULE 1: the animated GUC ID card on the login page (decorative; logging in does not depend on it).
 *  - Name and initials come from the email as it is typed ("youssef.ibrahim" -> "Youssef Ibrahim").
 *  - Major / role: randomizes while the part before "@" is typed; once "@" is typed it shows the REAL major
 *    (students) or role (staff) from GET /api/auth/card-preview, which returns nothing else about the account.
 *  - Student ID: always random (scrambles while typing, then settles on a random ID that is stable per email).
 *  - Move the mouse over it to tilt it in 3D; click (or Enter / Space) to flip it to the back.
 */

const MAJOR_LABELS = {
  CS: 'Computer Science & Engineering',
  DMET: 'Digital Media Engineering & Technology',
  UNDECLARED: 'Media Engineering & Technology',
};
const ROLE_LABELS = { admin: 'Administrator', coordinator: 'Academic Coordinator', advisor: 'Academic Advisor' };
// Shown while the user is still typing the part before "@" (randomized every few frames).
const RANDOM_LINES = [
  'Computer Science & Engineering',
  'Digital Media Engineering & Technology',
  'Management Technology',
  'Pharmacy & Biotechnology',
  'Engineering & Materials Science',
  'Applied Arts & Sciences',
  'Architecture & Urban Design',
  'Information Engineering & Technology',
];

const LOCAL_PART = /^[a-z0-9._-]{1,64}$/;
const reducedMotion = () => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

/** Small deterministic hash so the same email always settles on the same random-looking ID. */
function hash(text) {
  let h = 2166136261;
  for (let i = 0; i < text.length; i += 1) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return h >>> 0;
}
const randomId = () => `${String(Math.floor(Math.random() * 100)).padStart(2, '0')}-${String(Math.floor(Math.random() * 100000)).padStart(5, '0')}`;
const idFor = (seed) => {
  const h = hash(seed);
  return `${String(40 + (h % 30)).padStart(2, '0')}-${String(10000 + (h % 90000)).padStart(5, '0')}`;
};

/** "youssef.ibrahim" -> "Youssef Ibrahim" */
const nameFrom = (local) =>
  local
    .split(/[._-]+/)
    .filter(Boolean)
    .map((w) => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');

const initialsOf = (name) =>
  name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w.charAt(0))
    .join('')
    .toUpperCase();

/** Barcode bars generated from the ID, so each ID gets its own pattern. */
function Barcode({ value }) {
  const bars = useMemo(() => {
    let h = hash(value || 'GUC');
    const out = [];
    let x = 0;
    while (x < 190) {
      h = Math.imul(h ^ (h >>> 13), 1274126177) >>> 0;
      const w = 1 + (h % 3);
      out.push({ x, w });
      x += w + 1 + ((h >>> 5) % 3);
    }
    return out;
  }, [value]);
  return (
    <svg className="idcard__barcode" viewBox="0 0 190 30" preserveAspectRatio="none" aria-hidden="true">
      {bars.map((b) => (
        <rect key={b.x} x={b.x} y="0" width={b.w} height="30" />
      ))}
    </svg>
  );
}

/** Simplified GUC mark (three swooshes) + wordmark. */
function GucLogo() {
  return (
    <div className="idcard__logo">
      <svg viewBox="0 0 40 34" className="idcard__mark" aria-hidden="true">
        <path d="M6 30 C2 18 10 6 24 4" className="idcard__mark-red" />
        <path d="M11 30 C9 22 14 13 24 10" className="idcard__mark-yellow" />
        <path d="M16 30 C16 24 20 18 26 16" className="idcard__mark-dark" />
      </svg>
      <div>
        <div className="idcard__wordmark">GUC</div>
        <div className="idcard__uni">German University in Cairo</div>
      </div>
    </div>
  );
}

export default function IdCard({ email = '' }) {
  const value = email.trim().toLowerCase();
  const atIndex = value.indexOf('@');
  const hasAt = atIndex !== -1;
  const local = hasAt ? value.slice(0, atIndex) : value;
  const domain = hasAt ? value.slice(atIndex + 1) : '';

  const [flipped, setFlipped] = useState(false);
  const [tilt, setTilt] = useState({ x: 0, y: 0 });
  const [randomLine, setRandomLine] = useState(RANDOM_LINES[0]);
  const [scrambledId, setScrambledId] = useState('00-00000');
  const [preview, setPreview] = useState(null); // { found, kind, major?, role? } for the current local part
  const previewFor = useRef('');

  // Major / role line randomizes while the part before "@" is being typed.
  const randomizing = Boolean(local) && !hasAt;
  useEffect(() => {
    if (!randomizing || reducedMotion()) return undefined;
    const t = setInterval(() => setRandomLine(RANDOM_LINES[Math.floor(Math.random() * RANDOM_LINES.length)]), 110);
    return () => clearInterval(t);
  }, [randomizing]);

  // The ID scrambles for a moment after every keystroke in the part before "@", then settles.
  useEffect(() => {
    if (!local) {
      setScrambledId('00-00000');
      return undefined;
    }
    if (reducedMotion()) {
      setScrambledId(idFor(local));
      return undefined;
    }
    const t = setInterval(() => setScrambledId(randomId()), 60);
    const stop = setTimeout(() => {
      clearInterval(t);
      setScrambledId(idFor(local));
    }, 450);
    return () => {
      clearInterval(t);
      clearTimeout(stop);
    };
  }, [local]);

  // Once "@" is typed, look up the real major / role for the part before it (short pause first).
  useEffect(() => {
    if (!hasAt || !LOCAL_PART.test(local)) {
      setPreview(null);
      previewFor.current = '';
      return undefined;
    }
    if (previewFor.current === local) return undefined;
    setPreview(null); // never show the previous email's major while the new one loads
    const t = setTimeout(() => {
      previewFor.current = local;
      api
        .get('/auth/card-preview', { params: { local } })
        .then(({ data }) => previewFor.current === local && setPreview(data))
        .catch(() => previewFor.current === local && setPreview({ found: false }));
    }, 250);
    return () => clearTimeout(t);
  }, [hasAt, local]);

  const name = nameFrom(local) || 'Student Name';
  const initials = initialsOf(nameFrom(local)) || 'SN';
  const domainKind = domain.startsWith('student') ? 'student' : domain.startsWith('guc') ? 'staff' : null;
  const kind = preview?.found ? preview.kind : domainKind ?? 'student';

  let line = 'Your major';
  if (randomizing) line = randomLine;
  else if (hasAt && !preview) line = 'Looking up…';
  else if (preview?.found && preview.kind === 'student') line = MAJOR_LABELS[preview.major] ?? preview.major ?? '—';
  else if (preview?.found && preview.kind === 'staff') line = ROLE_LABELS[preview.role] ?? preview.role;
  else if (preview && !preview.found) line = 'No account found';

  const expYear = String((new Date().getFullYear() + 1) % 100).padStart(2, '0');

  const onMove = (event) => {
    if (reducedMotion()) return;
    const r = event.currentTarget.getBoundingClientRect();
    const px = (event.clientX - r.left) / r.width - 0.5;
    const py = (event.clientY - r.top) / r.height - 0.5;
    setTilt({ x: -py * 14, y: px * 18 });
  };
  const flip = () => setFlipped((f) => !f);

  return (
    <div className="idcard-stage">
      <div
        className="idcard-scene"
        role="button"
        tabIndex={0}
        aria-label={flipped ? 'Show the front of the ID card' : 'Flip the ID card'}
        onMouseMove={onMove}
        onMouseLeave={() => setTilt({ x: 0, y: 0 })}
        onClick={flip}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            flip();
          }
        }}
      >
        <div
          className="idcard"
          style={{ transform: `rotateX(${tilt.x}deg) rotateY(${tilt.y + (flipped ? 180 : 0)}deg)` }}
        >
          {/* ---------- Front ---------- */}
          <div className="idcard__face idcard__front">
            <div className="idcard__main">
              <GucLogo />
              <div className="idcard__arabic" lang="ar" dir="rtl">
                الجامعة الألمانية بالقاهرة
              </div>
              <div className="idcard__name">{name}</div>
              <div className={`idcard__line${randomizing ? ' idcard__line--rolling' : ''}`}>{line}</div>
              <div className="idcard__meta">
                <span>{scrambledId}</span>
                <span>EXP 08/{expYear}</span>
              </div>
              <Barcode value={scrambledId} />
            </div>
            <div className="idcard__side">
              <div className="idcard__photo">
                <span className="idcard__initials">{initials}</span>
                <span className="idcard__photo-label">PHOTO · SIS</span>
              </div>
              <div className="idcard__kind">{kind === 'staff' ? 'Staff Identity Card' : 'Student Identity Card'}</div>
              <div className="idcard__status">
                <span className="idcard__holo" aria-hidden="true" />
                <span className="idcard__active">ACTIVE</span>
              </div>
            </div>
          </div>

          {/* ---------- Back ---------- */}
          <div className="idcard__face idcard__back">
            <div className="idcard__back-text">
              <strong>German University in Cairo</strong>
              <span>New Cairo City - postal code 11835</span>
              <span>Tel.: +202 2758 9990-8</span>
              <span>Fax: +202 2758 1041</span>
              <span>Hotline: 16482</span>
              <span>admission@guc.edu.eg</span>
              <span className="idcard__sponsor">Allianz</span>
              <strong className="idcard__web">www.guc.edu.eg</strong>
            </div>
            <svg className="idcard__outline" viewBox="0 0 120 120" aria-hidden="true">
              <path d="M118 6 V118" />
              <path d="M118 30 C80 30 50 46 34 74" />
              <path d="M118 44 C88 46 64 60 52 84" />
              <path d="M20 98 C8 98 4 88 12 80 C22 70 50 70 70 80 C84 88 86 100 72 104 C58 108 40 104 34 96" />
              <path d="M70 80 C80 74 96 72 118 74" />
            </svg>
            <div className="idcard__back-foot">
              <span>HID · NFC</span>
              <span>{scrambledId}</span>
            </div>
          </div>
        </div>
      </div>
      <div className="idcard-shadow" aria-hidden="true" />
      <div className="idcard-hint">TAP TO FLIP · UPDATES AS YOU TYPE</div>
    </div>
  );
}
