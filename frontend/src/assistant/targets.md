# Hey Slotify: "show me" targets

The assistant can take the user to a page and ring one thing on it (phase 3a). A reply's open action (or a card link)
may carry `highlight: "<id>"`; after navigating, the driver waits up to 3s for `[data-assist="<id>"]`, scrolls it into
view, glides the ghost cursor to it and shows a ring for 2.5s. A missing target is fine: the page still opens.

## Naming rule

`<page>.<thing>[.<id>]`, **all lowercase**, only `a-z 0-9 . -`, at most 80 characters (backend `contracts.js`
`HIGHLIGHT_REGEX`, which refuses anything else).

| Example | Meaning |
| --- | --- |
| `nav./preferences` | a sidebar link (the driver also finds sidebar links by `href` without an id) |
| `pref.avoidedtimeranges` | the "avoided time ranges" field on Preferences |
| `swap.group.7cs2` | group 7CS2 on the swap page |
| `triage.item.<id>` | one row of a list, by its record id |

## Marking a target (page owners, in your own module)

```jsx
import useAssistTarget from '../../assistant/driver/useAssistTarget';
<section {...useAssistTarget('pref.avoidedtimeranges')}>…</section>
```

## Unsaved changes

A page with a form in progress calls `useAssistDirty(isDirty)`. While any page is dirty the assistant never
navigates by itself; its buttons still work when the user clicks them.

```jsx
import useAssistDirty from '../../assistant/driver/useAssistDirty';
useAssistDirty(form.isDirty);
```

## Registered ids

| Id | Where | Notes |
| --- | --- | --- |
| `hs.panel.title` | assistant panel heading | TEMPORARY test target for phase 3a; remove when a page target exists |
