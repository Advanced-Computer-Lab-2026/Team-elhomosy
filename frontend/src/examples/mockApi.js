// Fake backend so the example runs before the Express API exists.
// It follows the same contract the real API must follow:
//   GET /api/students?search=&type=&major=CS,DMET&status=&page=1&limit=20
//   → { items, total, page, limit }
const FIRST = ["Nour", "Omar", "Mariam", "Youssef", "Salma", "Karim", "Laila", "Hassan", "Farida", "Ziad", "Hana", "Mostafa"];
const LAST = ["Adel", "Khaled", "Tarek", "Samy", "Hany", "Fawzy", "Mostafa", "Ali", "Nasser", "Saad"];
const STATUSES_ADV = ["Not Started", "Draft", "Ready for Student Review", "Pending Approval", "Processed"];
const STATUSES_NORMAL = ["Schedule Assigned", "Swap Request Open"];

const STUDENTS = Array.from({ length: 64 }, (_, i) => {
  const first = FIRST[i % FIRST.length];
  const last = LAST[(i * 7) % LAST.length];
  const advising = i % 3 !== 0;
  return {
    id: `${55 + (i % 10)}-${String(10000 + i * 137).slice(0, 5)}`,
    name: `${first} ${last}`,
    email: `${first}.${last}${i}@student.guc.edu.eg`.toLowerCase(),
    type: advising ? "advising" : "normal",
    major: i % 2 ? "CS" : "DMET",
    semester: String((i % 10) + 1),
    advisor: advising ? ["Dr. Ahmed Nabil", "Dr. Rana Ezz", "Dr. Tamer Fouad"][i % 3] : null,
    status: advising ? STATUSES_ADV[i % STATUSES_ADV.length] : STATUSES_NORMAL[i % 2],
    account: i % 11 === 0 ? "inactive" : "active",
  };
});

export function fetchStudents(queryString) {
  const q = new URLSearchParams(queryString);
  const search = (q.get("search") ?? "").toLowerCase();
  const page = Number(q.get("page") ?? 1);
  const limit = Number(q.get("limit") ?? 20);
  const list = (key) => (q.get(key) ? q.get(key).split(",") : null);
  const filters = { type: list("type"), major: list("major"), semester: list("semester"), status: list("status"), account: list("account") };

  let items = STUDENTS.filter((s) => !search || `${s.id} ${s.name} ${s.email}`.toLowerCase().includes(search));
  Object.entries(filters).forEach(([key, values]) => {
    if (values) items = items.filter((s) => values.includes(s[key])); // OR inside one filter, AND across filters
  });
  const total = items.length;
  items = items.slice((page - 1) * limit, page * limit);
  return new Promise((resolve) => setTimeout(() => resolve({ items, total, page, limit }), 250));
}
