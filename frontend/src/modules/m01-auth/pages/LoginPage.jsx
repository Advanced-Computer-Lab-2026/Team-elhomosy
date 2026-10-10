import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Alert, Button, Icon, PasswordField, TextField, useToast } from '../../../components/ui';
import { useAuth } from '../../../context/AuthContext';
import IdCard from '../components/IdCard';
import '../login.css';

const EMAIL_FORMAT = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
const STAFF_DOMAIN = '@guc.edu.eg';
const STUDENT_DOMAIN = '@student.guc.edu.eg';

/**
 * Checks done in the browser before calling the server (instant feedback).
 * Returns { field, title, hint } for the first problem, or null when the form can be sent.
 */
function validate(email, password) {
  if (!email) return { field: 'email', title: 'Enter your GUC email.' };
  if (!EMAIL_FORMAT.test(email)) {
    return { field: 'email', title: "That doesn't look like an email address.", hint: 'Use the format name@guc.edu.eg.' };
  }
  if (!email.endsWith(STAFF_DOMAIN) && !email.endsWith(STUDENT_DOMAIN)) {
    return {
      field: 'email',
      title: 'Use your GUC email.',
      hint: `Staff emails end with ${STAFF_DOMAIN} and student emails with ${STUDENT_DOMAIN}.`,
    };
  }
  if (!password) return { field: 'password', title: 'Enter your password.' };
  return null;
}

/** Turns a failed login request into { field, title, hint } (the backend sends field + hint in details). */
function fromServer(err) {
  const { status, data } = err?.response ?? {};
  // No response at all, a gateway error, or a 5xx without our JSON body = the request never reached our API
  // (e.g. the backend is not running: the dev proxy answers 500 with an empty body).
  const unreachable = !err?.response || [502, 503, 504].includes(status) || (status >= 500 && !data?.message);
  if (unreachable) {
    return { field: null, title: "Can't reach the server.", hint: 'Check your internet connection and try again.' };
  }
  if (status >= 500) {
    return { field: null, title: 'Something went wrong on our side.', hint: 'Please try again in a moment.' };
  }
  return { field: data?.details?.field ?? null, title: data?.message ?? 'Could not sign in.', hint: data?.details?.hint };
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
  const [error, setError] = useState(null); // { field: 'email' | 'password' | null, title, hint? }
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
          <span className="m01-login__logo-tile">
            <Icon name="calendar" size={18} strokeWidth={2.2} />
          </span>
          GUC Scheduling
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
            className={error?.field === 'email' ? 'ot-field--error' : undefined}
            aria-invalid={error?.field === 'email' || undefined}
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
            className={error?.field === 'password' ? 'ot-field--error' : undefined}
            aria-invalid={error?.field === 'password' || undefined}
            hint={capsLock ? 'Caps Lock is on.' : undefined}
          />

          <Link to="/forgot-password" className="m01-login__forgot">
            Forgot password?
          </Link>

          {error && (
            <Alert tone="danger" title={error.title}>
              {error.hint}
            </Alert>
          )}

          <Button type="submit" variant="primary" block iconRight="arrowRight" loading={loading}>
            {loading ? 'Signing in…' : 'Sign in'}
          </Button>

          <p className="m01-login__note">No sign-up. Accounts are created by the university.</p>
        </form>
      </main>
    </div>
  );
}