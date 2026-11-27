import { useRef } from 'react';
import { useLocation, useNavigationType } from 'react-router-dom';
import { recordVisit } from '../../hooks/useCameFrom';

/**
 * Records where each page was opened from (hooks/useCameFrom.js), so breadcrumbs can lead back there.
 * It records during render, before the new page renders, so the page's first breadcrumb is already right.
 * items = the role's sidebar items: a list page's origin is named like its sidebar link ("Slot changes").
 */
export default function NavTrail({ items = [] }) {
  const location = useLocation();
  const type = useNavigationType();
  const prev = useRef(null);

  if (prev.current?.key !== location.key) {
    const next = { key: location.key, url: location.pathname + location.search, pathname: location.pathname };
    const labelOf = (pathname) => items.find((i) => i.to === pathname)?.label;
    recordVisit({ prev: prev.current, next, type, fresh: Boolean(location.state?.nav), labelOf });
    prev.current = next;
  }
  return null;
}
