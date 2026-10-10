# Shared UI library (Ocean Teal)

The common React components for the GUC University Schedule Management System. They match the agreed Sprint 1
wireframes and the Ocean Teal design system. **Every page is built from these pieces.** Don't restyle them inside
a page. If something is missing, add it to the library in its own PR so everyone gets it.

## 1. Where it lives (already installed)

It works with our stack as-is (React 19 + React Router 7). **Do not install `react-router-dom@6`.**

```
frontend/src/
├── styles/
│   ├── tokens.css          colours, fonts, spacing, radius, shadows (CSS variables)
│   └── components.css      all component styles (ot- classes)
├── components/ui/          the components + index.js
├── hooks/                  useUrlFilters, useDebounce, useDismiss, useControllable
├── config/
│   ├── navigation.js       sidebar items per role + navRoleOf(user)
│   └── statusTones.js      workflow status → colour (the only place colours are decided)
└── examples/               a full Students page, a component gallery and a mock API
```

Already wired for you:
- `main.jsx` imports `tokens.css`, then `components.css`, then `index.css`, and wraps the app in `<ToastProvider>`.
- `components/layout/AppLayout.jsx` is the `<AppShell>` + `<Sidebar>` layout route for every signed-in page.
- **Component gallery:** run `npm run dev`, log in (or use a dev token), then open http://localhost:5173/ui-gallery.
  It is a dev-only route showing every component.

## 2. Using a component

```jsx
// from a page in src/modules/mXX-name/pages/
import { Button, DataTable, FilterBar, SearchBar, StatusBadge } from "../../../components/ui";
import { useUrlFilters } from "../../../hooks";
```

| Group | Components |
| --- | --- |
| Actions | `Button`, `IconButton`, `RowActions` |
| Status & labels | `Badge`, `StatusBadge`, `Tag`, `Avatar` (no requirement tags in the app: `ReqChip` and every `req` prop render nothing) |
| Forms | `TextField`, `PasswordField`, `Select` (dropdown), `Checkbox`, `Switch`, `SegmentedControl`, `Tabs` |
| Search & filters | `SearchBar`, `FilterBar`, `FilterChip` + the `useUrlFilters` hook |
| Content | `Card`, `CardHeader`, `Stat`, `KeyValue`, `Alert`, `Note`, `EmptyState`, `Spinner` |
| Data | `DataTable`, `NameCell`, `Pagination` |
| Page frame | `AppShell`, `Sidebar`, `PageHeader` |
| Overlays | `Modal`, `ConfirmDialog`, `Drawer`, `FileDropzone`, `ToastProvider` + `useToast` |
| Icons | `Icon` (53 names, see the gallery; add missing ones from lucide-react) |

Every component file starts with a comment explaining when to use it.

## 3. Rules everyone follows

1. **Page structure:** `<PageHeader>` first, then content. List pages always go `SearchBar → FilterBar → DataTable → Pagination`
   (copy `examples/StudentsPageExample.jsx`, but call the real API through `api/client.js`, not `mockApi.js`).
2. **No hard-coded styles.** Use `var(--primary)`, `var(--space-4)` and the other tokens, plus the layout helpers `ot-row`, `ot-col`,
   `ot-grid ot-grid--2/3/4`. Never write a hex colour in a page.
3. **One primary button per card.** Delete buttons use `variant="danger"`, and every delete goes through `<ConfirmDialog>`.
4. **Statuses always use `<StatusBadge status="…" />`.** New statuses go in `config/statusTones.js`.
5. **Filters are chips, never dropdowns above a table.** Use `Select` for picking a value inside forms.
6. **Forms:** labels above fields and fields in an `ot-grid` (2–4 columns), not one long column. Longer create/edit forms go in a
   `Drawer`; short tasks go in a `Modal`.
7. **Feedback:** `useToast()` confirms a finished action ("Term saved"). `<Alert>` shows errors next to the thing that failed
   (use `errorMessage(err)` from `api/client.js` for the text).
8. **Sidebar items** come from `config/navigation.js` only. A page's URL and who may open it come from your module's
   `routes.jsx`; the `to` in `navigation.js` must match that `path`.
9. **Icons, no emoji.** Icon-only buttons always get a `label`.
10. **Sentence case** for all text: "Save term", "Workflow status".

## 4. Filtering: frontend and backend contract

`useUrlFilters` keeps search, filters and the page number in the URL, so refresh, back and shared links all work:

```jsx
const { search, setSearch, filters, setFilters, page, setPage, pageSize, queryString } = useUrlFilters(["type", "major", "status"]);

useEffect(() => {
  api.get(`/students?${queryString}`).then(({ data }) => setData(data));
}, [queryString]);

<SearchBar value={search} onSearch={setSearch} placeholder="Search by student ID, full name or GUC email" />
<FilterBar filters={FILTERS} values={filters} onChange={setFilters} resultLabel={`Showing ${data.items.length} of ${data.total}`} />
<Pagination page={page} total={data.total} pageSize={pageSize} onChange={setPage} />
```

The URL and API request look like this:

`GET /api/students?search=nour&type=advising&major=CS,DMET&page=1&limit=20`

**Every list endpoint must return:**

```json
{ "items": [ ... ], "total": 412, "page": 1, "limit": 20 }
```

**Backend (Express + Mongoose)**, using the helpers in `backend/src/utils/query.js`:
- `search` is a case-insensitive regex over the searchable fields (`studentSearch(req.query.search)` for students).
- Each filter becomes `{ field: { $in: toArray(req.query.major) } }`, so multiple values inside one filter mean OR and different
  filters mean AND.
- `const { page, limit, skip } = paging(req.query)`, then `.skip(skip).limit(limit)` and `countDocuments` with the same
  query for `total`.

`examples/mockApi.js` does exactly this in memory, so you can build pages before the API is ready.

## 5. Adding or changing a shared component

- Put it in `components/ui/`, add its styles to `components.css` using the `ot-` prefix and tokens, and export it from
  `components/ui/index.js`.
- Add it to `examples/ComponentGallery.jsx`.
- Open a **separate PR** (e.g. `chore/ui-add-timeline`) and ask one teammate to review. Shared components affect every page.
