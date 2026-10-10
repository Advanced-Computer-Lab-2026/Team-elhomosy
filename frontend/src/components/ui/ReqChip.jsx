/**
 * Used to show which requirement numbers a page covers (a development aid). The team decided (10 Oct) that the app
 * shows NO requirement tags, so this renders nothing. Kept (with its `req` prop) so pages that still pass `req` to
 * PageHeader / Modal / Drawer keep working; there is no need to remove those props.
 */
export default function ReqChip() {
  return null;
}
