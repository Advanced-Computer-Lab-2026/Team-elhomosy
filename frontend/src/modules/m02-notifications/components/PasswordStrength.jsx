/**
 * Four-bar strength meter under the new-password field (shared ot-strength styles).
 * Only a hint for the user: the real rule (8+ characters, a letter and a number) is enforced by the backend.
 */
export function passwordScore(pw = '') {
  let score = 0;
  if (pw.length >= 8) score++;
  if (/[A-Za-z]/.test(pw) && /\d/.test(pw)) score++;
  if (/[a-z]/.test(pw) && /[A-Z]/.test(pw)) score++;
  if (/[^A-Za-z0-9]/.test(pw) || pw.length >= 12) score++;
  return score;
}

const LABELS = ['Too weak', 'Weak', 'Fair', 'Good', 'Strong'];

export default function PasswordStrength({ password }) {
  const score = password ? passwordScore(password) : 0;
  return (
    <div className="ot-flex ot-flexcol ot-gap-1">
      <div className="ot-strength" aria-hidden="true">
        {[0, 1, 2, 3].map((i) => (
          <span key={i} className={`ot-strength__bar${i < score ? ' ot-strength__bar--on' : ''}`} />
        ))}
      </div>
      {password && (
        <span className="ot-text-xs ot-regular ot-muted" aria-live="polite">
          Strength: {LABELS[score]}
        </span>
      )}
    </div>
  );
}
