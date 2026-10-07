import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Alert, Button, Card, CardHeader, PageHeader, PasswordField, TextField, useToast } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { useAuth } from '../../../context/AuthContext';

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
    <div style={{ maxWidth: 520, margin: '40px auto 0', padding: '0 16px' }}>
      <PageHeader title="Log in" subtitle="Use your GUC account to access the scheduling system." showBell={false} />

      <Card style={{ marginTop: 18 }}>
        <CardHeader title="Sign in" icon="lock" />

        <form onSubmit={handleSubmit} style={{ display: 'grid', gap: 18, marginTop: 8 }}>
          {error && (
            <Alert tone="danger" title="Login failed">
              {error}
            </Alert>
          )}

          <TextField
            label="Email"
            icon="mail"
            type="email"
            autoComplete="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            placeholder="name@guc.edu.eg or name@student.guc.edu.eg"
            required
          />

          <PasswordField
            label="Password"
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            placeholder="Enter your password"
            required
          />

          <div style={{ textAlign: 'right', marginTop: -8 }}>
            <Link to="/forgot-password" style={{ color: 'var(--primary)', fontWeight: 600, fontSize: 13 }}>
              Forgot password?
            </Link>
          </div>

          <Button type="submit" variant="primary" size="md" block loading={loading}>
            {loading ? 'Signing in…' : 'Sign in'}
          </Button>
        </form>
      </Card>
    </div>
  );
}