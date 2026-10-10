import { Fragment } from "react";
import { Link } from "react-router-dom";
import Icon from "./Icon";
import ReqChip from "./ReqChip";

/**
 * Top of every signed-in page: breadcrumbs (detail pages only), 24px title (`req` is accepted but not shown),
 * optional subtitle, page actions (primary action rightmost) and the notification bell.
 * breadcrumbs: [{ label: "Students", to: "/students" }, { label: "Nour Adel" }]
 */
export default function PageHeader({ title, subtitle, req, breadcrumbs, actions, unread = 0, notificationsTo = "/notifications", showBell = true }) {
  return (
    <header className="ot-pagehead">
      <div style={{ display: "flex", flexDirection: "column", gap: 3 }}>
        {breadcrumbs?.length > 0 && (
          <nav className="ot-crumbs" aria-label="Breadcrumb">
            {breadcrumbs.map((b, i) => (
              <Fragment key={b.label}>
                {i > 0 && <Icon name="chevRight" size={12} />}
                {b.to ? <Link to={b.to}>{b.label}</Link> : <span aria-current="page">{b.label}</span>}
              </Fragment>
            ))}
          </nav>
        )}
        <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
          <h1 className="ot-pagehead__title">{title}</h1>
          {req && <ReqChip req={req} />}
        </div>
        {subtitle && <div className="ot-pagehead__sub">{subtitle}</div>}
      </div>
      <div className="ot-pagehead__actions">
        {actions}
        {showBell && (
          <Link to={notificationsTo} className="ot-bell" aria-label={unread ? `Notifications, ${unread} unread` : "Notifications"}>
            <Icon name="bell" size={17} />
            {unread > 0 && <span className="ot-bell__dot" />}
          </Link>
        )}
      </div>
    </header>
  );
}
