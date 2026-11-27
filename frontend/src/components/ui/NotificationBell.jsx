import { useEffect, useState } from "react";
import { Link, useLocation } from "react-router-dom";
import api from "../../api/client";
import Icon from "./Icon";
import cx from "./cx";

/**
 * The notification bell (the same one PageHeader shows) for pages that have no PageHeader, such as the split request
 * pages (Triage). A dot shows when the user has unread notifications; it is refreshed on every page change.
 */
export default function NotificationBell({ className, notificationsTo = "/notifications" }) {
  const { pathname } = useLocation();
  const [unread, setUnread] = useState(0);
  useEffect(() => {
    let alive = true;
    api
      .get("/notifications/unread-count")
      .then(({ data }) => alive && setUnread(data.unreadCount ?? 0))
      .catch(() => {}); // the bell still works without the dot
    return () => {
      alive = false;
    };
  }, [pathname]);
  return (
    <Link to={notificationsTo} className={cx("ot-bell", className)} aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}>
      <Icon name="bell" size={17} />
      {unread > 0 && <span className="ot-bell__dot" />}
    </Link>
  );
}
