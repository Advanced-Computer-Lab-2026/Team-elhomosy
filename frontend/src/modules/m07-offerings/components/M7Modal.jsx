import { FullPage } from '../../../components/ui';

/**
 * MODULE 7's forms (new offering, add groups, copy offerings, edit group, request a change). They collect new
 * information, so they open as a full page (breadcrumb back, buttons at the bottom), not a pop-up.
 * The props stay the same as before, so every caller works unchanged:
 *   <M7Modal open title="..." description="..." parent="Course offerings" footer={<buttons/>} onClose={close}>...</M7Modal>
 */
export default function M7Modal({ parent = 'Course offerings', ...props }) {
  return <FullPage parent={parent} {...props} />;
}
