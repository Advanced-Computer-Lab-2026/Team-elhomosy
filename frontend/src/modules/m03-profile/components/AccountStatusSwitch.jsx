import { useState } from 'react';
import api, { errorMessage } from '../../../api/client';
import { useAuth } from '../../../context/AuthContext';
import { Switch, ConfirmDialog, Alert, useToast } from '../../../components/ui';

/**
 * Req 10: an administrator activates or deactivates a user account.
 * Placed on Module 4's student details page:
 *   <AccountStatusSwitch userId={student._id} isActive={student.isActive} onChange={(isActive) => ...} />
 * Other roles see the current status but cannot change it.
 */
export default function AccountStatusSwitch({ userId, isActive, onChange }) {
  const { user } = useAuth();
  const toast = useToast();
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const isAdmin = user?.role === 'admin';

  const save = async (next) => {
    setSaving(true);
    setError('');
    try {
      const { data } = await api.patch(`/profile/users/${userId}/status`, { isActive: next });
      onChange?.(data.user.isActive);
      toast(next ? 'Account activated' : 'Account deactivated');
      setConfirmOpen(false);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="ot-col">
      <Switch
        label="Account active"
        checked={isActive}
        disabled={!isAdmin || saving}
        onChange={(next) => (next ? save(true) : setConfirmOpen(true))}
      />
      {error && <Alert tone="danger">{error}</Alert>}
      <ConfirmDialog
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        onConfirm={() => save(false)}
        title="Deactivate this account?"
        confirmLabel="Deactivate"
        loading={saving}
      >
        The user will no longer be able to log in. All their academic, scheduling and audit history is kept, and the
        account can be activated again at any time.
      </ConfirmDialog>
    </div>
  );
}
