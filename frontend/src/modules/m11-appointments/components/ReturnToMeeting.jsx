import { useEffect, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { Icon, IconButton } from '../../../components/ui';
import { useAuth } from '../../../context/AuthContext';
import { RETURN_EVENT, readReturn, setReturn } from '../returnToMeeting';
import '../return-to-meeting.css';

/**
 * The bar above any page opened from a meeting (its brief or the planning page): "Back to the meeting · <student>". It follows the advisor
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
    if (pathname.startsWith('/appointments') && readReturn()) setReturn(null); // arrived back (the calendar or the meeting)
  }, [pathname]);

  if (!back || back.userId !== user?._id || pathname.startsWith('/appointments')) return null;
  return (
    <div className="ap-return">
      <Link to={`/appointments/meetings/${back.meetingId}${back.plan ? '/plan' : ''}`} className="ap-return__link">
        <Icon name="arrowLeft" size={15} />
        Back to the meeting · {back.name}
      </Link>
      <IconButton icon="x" label="Hide this bar" onClick={() => setReturn(null)} />
    </div>
  );
}
