import { useEffect, useMemo, useRef, useState } from 'react';
import api from '../../../api/client';
import gucLogo from '../assets/guc-logo.png';
import gucEmblem from '../assets/guc-emblem.png';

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

/** The official GUC logo (emblem + wordmark + "German University in Cairo"). */
function GucLogo() {
  return <img className="idcard__logo" src={gucLogo} alt="GUC German University in Cairo" draggable="false" />;
}

/** Sponsor mark on the back: the name plus a simple circle-and-bars symbol (drawn, not the real artwork). */
function SponsorMark() {
  return (
    <span className="idcard__sponsor">
      Allianz
      <svg viewBox="0 0 20 20" aria-hidden="true">
        <circle cx="10" cy="10" r="8.6" />
        <rect x="5.6" y="8" width="2" height="6" />
        <rect x="9" y="5" width="2" height="9" />
        <rect x="12.4" y="7" width="2" height="7" />
      </svg>
    </span>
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
              <strong className="idcard__back-title">German University in Cairo</strong>
              <span>New Cairo City - postal code 11835</span>
              <span>Tel.: +202 2758 9990-8</span>
              <span>Fax: +202 2758 1041</span>
              <span>Hotline: 16482</span>
              <span>admission@guc.edu.eg</span>
              <SponsorMark />
              <strong className="idcard__web">www.guc.edu.eg</strong>
            </div>
            <span className="idcard__back-rule" aria-hidden="true" />
            {/* The GUC emblem in black and white, cut off by the card's bottom-right corner */}
            <img className="idcard__emblem" src={gucEmblem} alt="" aria-hidden="true" draggable="false" />
            <div className="idcard__back-foot">
              <span>© HID Swiss</span>
              <span className="idcard__serial">1 6B{scrambledId.replace('-', '')} 4210133096</span>
            </div>
          </div>
        </div>
      </div>
      <div className="idcard-shadow" aria-hidden="true" />
      <div className="idcard-hint">TAP TO FLIP · UPDATES AS YOU TYPE</div>
    </div>
  );
}