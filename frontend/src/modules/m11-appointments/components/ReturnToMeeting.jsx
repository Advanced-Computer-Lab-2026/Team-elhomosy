import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Icon, IconButton } from '../../../components/ui';
import { useAuth } from '../../../context/AuthContext';
import { RETURN_EVENT, readReturn, setReturn } from '../returnToMeeting';
import '../return-to-meeting.css';

/**
 * The bar above any page opened from a meeting's brief: "Back to meeting notes · <student>". It follows the advisor
 * from page to page until they go back (the Appointments page clears it) or close it.
 */
export default function ReturnToMeeting() {
  const { user } = useAuth();
  const { pathname } = useLocation();
  const [back, setBack] = useState(readReturn);

  useEffect(() => {
    const sync = () => setBack(readReturn());
    window.addEventListener(RETURN_EVENT, sync);
    return () => window.removeEventListener(RETURN_EVENT, sync);
  }, []);

  useEffect(() => {
    if (pathname === '/appointments' && readReturn()) setReturn(null); // arrived back
  }, [pathname]);

  if (!back || back.userId !== user?._id || pathname === '/appointments') return null;
  return (
    <div className="ap-return">
      <Link to={`/appointments?meeting=${back.meetingId}`} className="ap-return__link">
        <Icon name="arrowLeft" size={15} />
        Back to meeting notes · {back.name}
      </Link>
      <IconButton icon="x" label="Hide this bar" onClick={() => setReturn(null)} />
    </div>
  );
}
