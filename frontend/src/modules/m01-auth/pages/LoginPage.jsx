import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Alert, Button, Icon, PasswordField, TextField, useToast } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { useAuth } from '../../../context/AuthContext';
import '../login.css';

// Decorative weekly timetable on the brand panel: 'on' = booked slot, 'mid' = half-bright, '' = free.
const GRID = [
  ['on', 'mid', 'mid', 'on', 'mid'],
  ['mid', '', '', '', 'on'],
  ['', 'mid', 'on', 'mid', 'mid'],
  ['', '', '', '', 'mid'],
  ['mid', '', '', '', ''],
  ['mid', '', '', '', 'mid'],
];

/**
 * MODULE 1 (req 1): log in with a GUC email and password. There is no sign-up; only active accounts
 * may log in (the backend checks that). After logging in, the user goes back to the page they asked for.
 */
export default function LoginPage() {
  const { user, login } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const toast = useToast();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const from = location.state?.from?.pathname || '/';

  // Already logged in (e.g. opened /login again): go straight to the app.
  useEffect(() => {
    if (user) navigate(from, { replace: true });
  }, [user, navigate, from]);

  const handleSubmit = async (event) => {
    event.preventDefault();
    setError('');
    setLoading(true);
    try {
      await login(email.trim(), password);
      toast('Welcome back.');
      navigate(from, { replace: true });
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="m01-login">
      <aside className="m01-login__brand" aria-hidden="true">
        <div className="m01-login__logo">
          <span className="m01-login__logo-tile">
            <Icon name="calendar" size={18} strokeWidth={2.2} />
          </span>
          GUC Scheduling
        </div>

        <div className="m01-login__brand-body">
          <div className="m01-login__grid">
            {GRID.flat().map((state, i) => (
              <span key={i} className={`m01-login__cell${state ? ` m01-login__cell--${state}` : ''}`} />
            ))}
          </div>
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
        <form className="m01-login__form" onSubmit={handleSubmit}>
          <h1 className="m01-login__title">Welcome back</h1>
          <p className="m01-login__subtitle">Sign in with your GUC email and password.</p>

          <TextField
            label="GUC email"
            icon="mail"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="name@guc.edu.eg or @student.guc.edu.eg"
            required
            autoFocus
          />

          <PasswordField
            label="Password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="Enter your password"
            required
          />

          <Link to="/forgot-password" className="m01-login__forgot">
            Forgot password?
          </Link>

          {error && <Alert tone="danger">{error}</Alert>}

          <Button type="submit" variant="primary" block iconRight="arrowRight" loading={loading}>
            {loading ? 'Signing in…' : 'Sign in'}
          </Button>

          <p className="m01-login__note">No sign-up. Accounts are created by the university.</p>
        </form>
      </main>
    </div>
  );
}