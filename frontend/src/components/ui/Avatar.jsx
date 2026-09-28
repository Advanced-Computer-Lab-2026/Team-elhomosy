import cx from "./cx";

export const initials = (name = "") =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .filter((w) => !/^(dr|prof|mr|mrs|ms)\.?$/i.test(w))
    .slice(0, 2)
    .map((w) => w[0])
    .join("")
    .toUpperCase() || "?";

/** Initials in a circle. Sizes: 30 tables, 34 sidebar, 40 cards, 56–64 detail headers. `brand` = teal. */
export default function Avatar({ name, size = 32, brand = false, className }) {
  return (
    <span
      className={cx("ot-avatar", brand && "ot-avatar--brand", className)}
      style={{ width: size, height: size, fontSize: Math.round(size * 0.36) }}
      aria-hidden="true"
    >
      {initials(name)}
    </span>
  );
}
