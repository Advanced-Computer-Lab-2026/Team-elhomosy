import Icon from "./Icon";

/** Every list needs one. With filters active, offer "Clear filters" as the action. */
export default function EmptyState({ icon = "search", title, description, action }) {
  return (
    <div className="ot-empty">
      <span className="ot-empty__icon">
        <Icon name={icon} size={20} />
      </span>
      <div className="ot-empty__title">{title}</div>
      {description && <div>{description}</div>}
      {action}
    </div>
  );
}
