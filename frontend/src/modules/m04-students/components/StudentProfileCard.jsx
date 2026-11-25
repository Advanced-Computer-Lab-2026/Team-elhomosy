import { Fragment, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Icon } from '../../../components/ui';
import api from '../../../api/client';
import { majorLabel } from '../../m05-advisors/utils';

const initials = (name = '') =>
  name
    .split(/\s+/)
    .slice(0, 2)
    .map((w) => w[0] ?? '')
    .join('')
    .toUpperCase();

/**
 * Top of a student's details page (Module 4 /students/:id), in one card: initials, name, the ID and the email,
 * then program, semester and study group, then the GPA (with whether they're clear of probation) and completed hours.
 * Used for normal students, and for advising students when the Coordinator opens them.
 *   back      the page's BackLink, at the top left (instead of breadcrumbs)
 *   actions   the page's buttons, at the right end of the card's facts line (the bell stays alone at the top)
 *   children  a line of extra facts under the card's main row (e.g. Advisor · Reassign | Bachelor)
 */
export default function StudentProfileCard({ student, back = null, breadcrumbs = [], actions = null, children = null }) {
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    let alive = true;
    api
      .get('/notifications/unread-count')
      .then((r) => alive && setUnread(r.data.unreadCount ?? 0))
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const onProbation = student.academicStanding === 'probation';
  const program = [student.faculty, majorLabel(student.major)].filter(Boolean).join(' · ');
  const place = [student.currentSemester && `Semester ${student.currentSemester}`, student.studyGroup && `Group ${student.studyGroup}`]
    .filter(Boolean)
    .join(' · ');
  const crumbs = breadcrumbs.filter(Boolean);
  const bell = (
    <Link to="/notifications" className="ot-bell" aria-label={unread ? `Notifications, ${unread} unread` : 'Notifications'}>
      <Icon name="bell" size={17} />
      {unread > 0 && <span className="ot-bell__dot" />}
    </Link>
  );

  return (
    <div className="m04-profile-wrap">
      <div className="m04-profile-top">
        {back}
        {!back && crumbs.length > 0 && (
          <nav className="ot-crumbs" aria-label="Breadcrumb">
            {crumbs.map((b, i) => (
              <Fragment key={b.label}>
                {i > 0 && <Icon name="chevRight" size={12} />}
                {b.to ? <Link to={b.to}>{b.label}</Link> : <span aria-current="page">{b.label}</span>}
              </Fragment>
            ))}
          </nav>
        )}
        <span className="m04-profile-top__bell">{bell}</span>
      </div>
      <header className="m04-profile">
        <div className="m04-profile__main">
        <span className="m04-profile__avatar" aria-hidden="true">
          {initials(student.fullName)}
        </span>
        <div className="m04-profile__who">
          <h1 className="m04-profile__name">{student.fullName}</h1>
          <span className="m04-profile__ids">
            <span className="m04-profile__id ot-mono">{student.studentId}</span>
            <span aria-hidden="true">·</span>
            <span className="m04-profile__email">
              <Icon name="mail" size={14} />
              {student.email}
            </span>
            {student.isActive === false && <span className="m04-chip m04-chip--red">Account inactive</span>}
            {student.enrollmentStatus === 'inactive' && <span className="m04-chip m04-chip--red">Not enrolled</span>}
          </span>
        </div>
        {(program || place) && (
          <div className="m04-profile__place">
            <b>{program || '—'}</b>
            <span>{place}</span>
          </div>
        )}
        <div className="m04-profile__stats">
          <span className="m04-profile__stat">
            <b className={onProbation ? 'is-danger' : ''}>{student.gpa != null ? Number(student.gpa).toFixed(2) : '—'}</b>
            <span>
              GPA ·{' '}
              <em className={onProbation ? 'is-danger' : 'is-ok'}>
                {onProbation ? 'on probation' : 'clear of probation'}
              </em>
            </span>
          </span>
          <span className="m04-profile__stat">
            <b>{student.completedHours != null ? `${student.completedHours} h` : '—'}</b>
            <span>completed</span>
          </span>
        </div>
        </div>
        {(children || actions) && (
          <div className="m04-profile__more">
            {children}
            {actions && <span className="m04-profile__actions">{actions}</span>}
          </div>
        )}
      </header>
    </div>
  );
}
