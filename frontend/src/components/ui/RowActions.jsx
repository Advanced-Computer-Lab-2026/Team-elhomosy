import IconButton from "./IconButton";

/**
 * Pencil + bin pair for the last column of editable table rows.
 * Clicks don't bubble to the row, so clickable rows and actions can coexist.
 * Always confirm deletes with <ConfirmDialog>.
 */
export default function RowActions({ onEdit, onDelete, editLabel = "Edit", deleteLabel = "Delete" }) {
  return (
    <div className="ot-rowactions" onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
      {onEdit && <IconButton icon="pencil" label={editLabel} onClick={onEdit} />}
      {onEdit && onDelete && <span className="ot-rowactions__sep" aria-hidden="true" />}
      {onDelete && <IconButton icon="trash" label={deleteLabel} tone="danger" onClick={onDelete} />}
    </div>
  );
}
