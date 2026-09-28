/** Joins class names, skipping false/undefined: cx("a", on && "b") */
export default function cx(...parts) {
  return parts.filter(Boolean).join(" ");
}
