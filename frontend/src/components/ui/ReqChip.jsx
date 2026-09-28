import Icon from "./Icon";

/** Shows which requirement numbers a page covers. Development aid for Sprint evaluations. */
export default function ReqChip({ req }) {
  return (
    <span className="ot-req">
      <Icon name="check" size={12} strokeWidth={2.4} />
      Req {req}
    </span>
  );
}
