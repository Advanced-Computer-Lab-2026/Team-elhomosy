import { Avatar, Icon } from '../../../components/ui';

/**
 * MODULE 4: the first column of the Students table.
 * An active student renders exactly like the shared NameCell (same markup and classes): avatar, bold name, email.
 * A deactivated student (isActive false, Module 3 req 10): grey avatar with a small lock on its corner
 * ("Account deactivated"), muted name and email, and a small muted "Deactivated" line underneath.
 * There is no deactivation date in the data (only User.isActive), so no "since" date is shown.
 */
export default function StudentNameCell({ name, email, active = true }) {
  if (active) {
    return (
      <div className="ot-namecell">
        <Avatar name={name} size={30} />
        <div className="ot-namecell__text">
          <span className="ot-namecell__name">{name}</span>
          {email && <span className="ot-namecell__sub">{email}</span>}
        </div>
      </div>
    );
  }
  return (
    <div className="ot-namecell m04-off">
      <span className="m04-avatar-off" title="Account deactivated" aria-label="Account deactivated" role="img">
        <Avatar name={name} size={30} className="m04-avatar-off__avatar" />
        <span className="m04-avatar-off__badge" aria-hidden="true">
          <Icon name="lock" size={9} strokeWidth={2.4} />
        </span>
      </span>
      <div className="ot-namecell__text">
        <span className="ot-namecell__name">{name}</span>
        {email && <span className="ot-namecell__sub">{email}</span>}
        <span className="m04-off__note">Deactivated</span>
      </div>
    </div>
  );
}
