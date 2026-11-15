import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Button, Card, Icon, Note, PasswordField, ReqChip, TextField } from '../../../components/ui';
import { errorMessage } from '../../../api/client';
import { requestOtp, verifyOtp, resetPassword } from '../api';
import Stepper from '../components/Stepper';
import OtpInput from '../components/OtpInput';
import PasswordStrength from '../components/PasswordStrength';

/**
 * MODULE 2: Reset password with a one-time password sent to the GUC email (req 2). Public page.
 * Steps: 1 email -> 2 six-digit code -> 3 new password -> done (back to log in).
 */
const STEPS = ['Email', 'Code', 'New password'];
const GUC_EMAIL = /@(student\.)?guc\.edu\.eg$/i;
const PASSWORD_RULE = /^(?=.*[A-Za-z])(?=.*\d).{8,}$/;

export default function ForgotPasswordPage() {
  const [step, setStep] = useState(0);
  const [email, setEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [info, setInfo] = useState(null); // { expiresInMinutes }
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [resendIn, setResendIn] = useState(0);
  const [touched, setTouched] = useState(false);

  // Resend countdown
  useEffect(() => {
    if (resendIn <= 0) return undefined;
    const t = setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [resendIn]);

  const run = async (fn) => {
    setError('');
    setLoading(true);
    try {
      await fn();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setLoading(false);
    }
  };

  const sendCode = (e) => {
    e?.preventDefault();
    setTouched(true);
    if (!GUC_EMAIL.test(email.trim())) return;
    run(async () => {
      const data = await requestOtp(email.trim());
      setInfo(data);
      setResendIn(data.resendInSeconds ?? 60);
      setOtp('');
      setStep(1);
    });
  };

  const checkCode = (e) => {
    e.preventDefault();
    run(async () => {
      try {
        await verifyOtp(email.trim(), otp);
      } catch (err) {
        setOtp(''); // let the user type the code again
        throw err;
      }
      setStep(2);
    });
  };

  const savePassword = (e) => {
    e.preventDefault();
    setTouched(true);
    if (!PASSWORD_RULE.test(password) || password !== confirm) return;
    run(async () => {
      await resetPassword(email.trim(), otp, password);
      setStep(3);
    });
  };

  const startOver = () => {
    setStep(0);
    setOtp('');
    setPassword('');
    setConfirm('');
    setError('');
    setTouched(false);
  };

  const emailError = touched && step === 0 && !GUC_EMAIL.test(email.trim())
    ? 'Enter your GUC email (@guc.edu.eg or @student.guc.edu.eg)'
    : undefined;
  const passwordError = touched && step === 2 && !PASSWORD_RULE.test(password)
    ? 'At least 8 characters, including a letter and a number'
    : undefined;
  const confirmError = touched && step === 2 && confirm !== password ? 'Passwords do not match' : undefined;

  return (
    <main style={{ minHeight: '100vh', background: 'var(--bg)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 'var(--space-4)' }}>
      <Card style={{ width: '100%', maxWidth: 460, display: 'flex', flexDirection: 'column', gap: 'var(--space-4)', padding: 'var(--space-8)' }}>
        <div className="ot-row" style={{ gap: 'var(--space-2)', alignItems: 'center' }}>
          <span className="ot-sidebar__logo" aria-hidden="true">
            <Icon name="calendar" size={18} strokeWidth={2.2} />
          </span>
          <strong style={{ font: '700 15px var(--font-sans)' }}>GUC Scheduling</strong>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-1)' }}>
          <div className="ot-row" style={{ gap: 'var(--space-2)', alignItems: 'center' }}>
            <h1 className="ot-pagehead__title">Reset password</h1>
            <ReqChip req="2" />
          </div>
          <span className="ot-pagehead__sub">
            {step === 0 && 'We will email a one-time password to your GUC email.'}
            {step === 1 && 'Enter the 6-digit code we emailed you.'}
            {step === 2 && 'Choose a new password for your account.'}
            {step === 3 && 'All done.'}
          </span>
        </div>

        {step < 3 && <Stepper steps={STEPS} current={step} />}

        {error && <Alert tone="danger">{error}</Alert>}

        {step === 0 && (
          <form onSubmit={sendCode} noValidate style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
            <TextField
              label="GUC email"
              icon="mail"
              type="email"
              autoComplete="email"
              placeholder="name@student.guc.edu.eg"
              autoFocus
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              error={emailError}
            />
            <Button type="submit" variant="primary" block loading={loading} icon="send">
              Send code
            </Button>
          </form>
        )}

        {step === 1 && (
          <form onSubmit={checkCode} style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
            <Alert tone="info" title={`Code sent to ${email.trim()}`}>
              If an active account uses this email, the code arrives within a minute and expires in{' '}
              {info?.expiresInMinutes ?? 10} minutes. Check your spam folder too.
            </Alert>
            <OtpInput value={otp} onChange={setOtp} disabled={loading} autoFocus />
            <Button type="submit" variant="primary" block loading={loading} disabled={otp.length !== 6}>
              Verify code
            </Button>
            <div className="ot-row" style={{ justifyContent: 'space-between' }}>
              <Button variant="ghost" size="sm" icon="arrowLeft" onClick={startOver}>
                Use a different email
              </Button>
              <Button variant="ghost" size="sm" disabled={resendIn > 0 || loading} onClick={sendCode}>
                {resendIn > 0 ? `Resend code in ${resendIn}s` : 'Resend code'}
              </Button>
            </div>
          </form>
        )}

        {step === 2 && (
          <form onSubmit={savePassword} noValidate style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
            <PasswordField
              label="New password"
              autoComplete="new-password"
              autoFocus
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              error={passwordError}
            />
            <PasswordStrength password={password} />
            <PasswordField
              label="Confirm new password"
              autoComplete="new-password"
              value={confirm}
              onChange={(e) => setConfirm(e.target.value)}
              error={confirmError}
            />
            <Note>Use at least 8 characters, including a letter and a number.</Note>
            <Button type="submit" variant="primary" block loading={loading} icon="key">
              Reset password
            </Button>
            {error && (
              <Button variant="ghost" size="sm" onClick={startOver}>
                Request a new code
              </Button>
            )}
          </form>
        )}

        {step === 3 && (
          <>
            <Alert tone="success" title="Password updated">
              You can now log in with your new password. We also emailed you a confirmation.
            </Alert>
            <Button as={Link} to="/login" variant="primary" block icon="arrowRight">
              Back to log in
            </Button>
          </>
        )}

        {step < 3 && (
          <Link to="/login" style={{ font: '500 13px var(--font-sans)', color: 'var(--primary)', textAlign: 'center' }}>
            Back to log in
          </Link>
        )}
      </Card>
    </main>
  );
}
