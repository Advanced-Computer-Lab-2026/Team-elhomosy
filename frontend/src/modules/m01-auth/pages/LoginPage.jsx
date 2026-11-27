import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Alert, Button, Icon, PasswordField, TextField, useToast } from '../../../components/ui';
import { useAuth } from '../../../context/AuthContext';
import IdCard from '../components/IdCard';
import '../login.css';

const EMAIL_FORMAT = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const STAFF_DOMAIN = '@guc.edu.eg';
const STUDENT_DOMAIN = '@student.guc.edu.eg';

/** How many single-letter edits (add, remove, change) turn a into b. */
function editDistance(a, b) {
  let prev = Array.from({ length: b.length + 1 }, (_, j) => j);
  for (let i = 1; i <= a.length; i += 1) {
    const row = [i];
    for (let j = 1; j <= b.length; j += 1) row[j] = Math.min(prev[j] + 1, row[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = row;
  }
  return prev[b.length];
}

/**
 * A wrong ending that is a typo of a GUC one ("@studunt.guc.edu.eg", "@guc.edu", 3 letters or fewer off) is an
 * "Incorrect email format"; anything else (e.g. "@gmail.com") is not a GUC email at all: "Use your GUC email".
 */
function domainProblem(email) {
  const typed = email.slice(email.lastIndexOf('@'));
  const nearest = Math.min(editDistance(typed, STUDENT_DOMAIN), editDistance(typed, STAFF_DOMAIN));
  return nearest <= 3 ? 'Incorrect email format' : 'Use your GUC email';
}

/**
 * Checks done in the browser before calling the server (instant feedback).
 * Returns { field, title } for the first problem (one short line), or null when the form can be sent.
 */
function validate(email, password) {
  if (!email) return { field: 'email', title: 'Enter your GUC email' };
  if (!EMAIL_FORMAT.test(email)) return { field: 'email', title: 'Incorrect email format' };
  if (!email.endsWith(STAFF_DOMAIN) && !email.endsWith(STUDENT_DOMAIN)) return { field: 'email', title: domainProblem(email) };
  if (!password) return { field: 'password', title: 'Enter your password' };
  return null;
}

/** Turns a failed login request into { field, title } (the backend sends the field in details). */
function fromServer(err) {
  const { status, data } = err?.response ?? {};
  // No response at all, a gateway error, or a 5xx without our JSON body = the request never reached our API
  // (e.g. the backend is not running: the dev proxy answers 500 with an empty body).
  const unreachable = !err?.response || [502, 503, 504].includes(status) || (status >= 500 && !data?.message);
  if (unreachable) {
    return { field: null, title: "Can't reach the server. Try again." };
  }
  if (status >= 500) {
    return { field: null, title: 'Something went wrong. Try again.' };
  }
  return { field: data?.details?.field ?? null, title: data?.message ?? 'Could not sign in' };
}

/**
 * MODULE 1 (req 1): log in with a GUC email and password. There is no sign-up; only active accounts
 * may log in (the backend checks that). After logging in, the user always lands on their own dashboard ("/"),
 * never on the page open before logging out (another account may not even be allowed to see it).
 */
export default function LoginPage() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const toast = useToast();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null); // { field: 'email' | 'password' | null, title }
  const [capsLock, setCapsLock] = useState(false);
  const emailRef = useRef(null);
  const passwordRef = useRef(null);

  const HOME = '/'; // each role's dashboard

  // Already logged in (e.g. opened /login again): go straight to the app.
  useEffect(() => {
    if (user) navigate(HOME, { replace: true });
  }, [user, navigate]);

  // Show the problem, outline the field it is about, and put the cursor there.
  const showError = (e) => {
    setError(e);
    if (e.field === 'email') emailRef.current?.focus();
    if (e.field === 'password') passwordRef.current?.focus();
  };

  // Editing the field an error is about (or any field, for general errors) hides the error.
  const onEdit = (field, setter) => (event) => {
    setter(event.target.value);
    if (error && (!error.field || error.field === field)) setError(null);
  };

  const trackCapsLock = (event) => setCapsLock(Boolean(event.getModifierState?.('CapsLock')));

  const handleSubmit = async (event) => {
    event.preventDefault();
    const cleanEmail = email.trim().toLowerCase();
    const problem = validate(cleanEmail, password);
    if (problem) return showError(problem);

    setError(null);
    setLoading(true);
    try {
      await login(cleanEmail, password);
      toast('Welcome back.');
      navigate(HOME, { replace: true });
    } catch (err) {
      showError(fromServer(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="m01-login">
      <aside className="m01-login__brand">
        <div className="m01-login__logo">
          <img className="m01-login__logo-img" src="/slotify-icon-light.svg" alt="" width="34" height="34" />
          <span className="ot-wordmark ot-wordmark--on-dark">Slot<span>ify</span></span>
        </div>

        <div className="m01-login__brand-body">
          <IdCard email={email} />
          <h2 className="m01-login__headline">
            Your semester,
            <br />
            scheduled.
          </h2>
          <p className="m01-login__tagline">
            One place for students, advisors, coordinators and administrators to build, review and track GUC schedules.
          </p>
        </div>

        <div className="m01-login__brand-foot">
          <span>
            <Icon name="shield" size={14} /> GUC accounts only
          </span>
          <span>
            <Icon name="calendar" size={14} /> Schedules, advising and history in one place
          </span>
        </div>
      </aside>

      <main className="m01-login__panel">
        {/* noValidate: no browser "Please fill out this field" bubbles; we check and explain errors ourselves. */}
        <form className="m01-login__form" onSubmit={handleSubmit} noValidate>
          <h1 className="m01-login__title">Welcome back</h1>
          <p className="m01-login__subtitle">Sign in with your GUC email and password.</p>

          <TextField
            ref={emailRef}
            label="GUC email"
            icon="mail"
            type="email"
            autoComplete="email"
            value={email}
            onChange={onEdit('email', setEmail)}
            placeholder="name.surname@student.guc.edu.eg"
            error={error?.field === 'email' ? error.title : undefined}
            autoFocus
          />

          <PasswordField
            ref={passwordRef}
            label="Password"
            value={password}
            onChange={onEdit('password', setPassword)}
            onKeyDown={trackCapsLock}
            onKeyUp={trackCapsLock}
            onBlur={() => setCapsLock(false)}
            placeholder="Enter your password"
            error={error?.field === 'password' ? error.title : undefined}
            hint={capsLock ? 'Caps Lock is on.' : undefined}
          />

          <Link to="/forgot-password" className="m01-login__forgot">
            Forgot password?
          </Link>

          {/* an error about a field is shown under that field; the box is only for the rest (deactivated, server down) */}
          {error && !error.field && <Alert tone="danger" title={error.title} />}

          <Button type="submit" variant="primary" block iconRight="arrowRight" loading={loading}>
            {loading ? 'Signing in…' : 'Sign in'}
          </Button>

          <p className="m01-login__note">No sign-up. Accounts are created by the university.</p>
        </form>
      </main>
    </div>
  );
}