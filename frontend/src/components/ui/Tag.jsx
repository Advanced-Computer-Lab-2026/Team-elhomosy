import Icon from "./Icon";

/** Square label for neutral facts: course codes, prerequisites, student type. Pass onRemove for an x button. */
export default function Tag({ children, onRemove }) {
  return (
    <span className="ot-tag">
      {children}
      {onRemove && (
        <button type="button" className="ot-tag__x" aria-label={`Remove ${children}`} onClick={onRemove}>
          <Icon name="x" size={12} />
        </button>
      )}
    </span>
  );
}
