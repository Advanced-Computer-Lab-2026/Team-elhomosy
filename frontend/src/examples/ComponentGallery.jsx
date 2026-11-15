// Every shared component on one page. Open it after installing to check everything renders.
import { useState } from "react";
import {
  PageHeader, Card, CardHeader, Button, IconButton, RowActions, Badge, StatusBadge, Tag, Avatar,
  TextField, PasswordField, Select, Checkbox, Switch, SegmentedControl, Tabs, Stat, KeyValue, Alert, Note,
  EmptyState, Modal, ConfirmDialog, Drawer, FileDropzone, useToast, Icon, ICON_NAMES, Section, Facts, Stepper, FullPage,
} from "../components/ui";

export default function ComponentGallery() {
  const toast = useToast();
  const [season, setSeason] = useState("Winter");
  const [modal, setModal] = useState(false);
  const [confirm, setConfirm] = useState(false);
  const [drawer, setDrawer] = useState(false);
  const [file, setFile] = useState(null);
  const [fullPage, setFullPage] = useState(false);

  return (
    <>
      <PageHeader title="Component gallery" subtitle="Every shared component, as used in the wireframes." actions={<Button variant="primary" icon="plus">New course</Button>} />

      {/* Added with the UI rulebook (.claude/skills/guc-ui): sections instead of cards, facts, steps, full pages */}
      <Section title="Section" description="A titled part of a page with no box. Use it instead of a Card." action={<Button size="sm" onClick={() => setFullPage(true)}>Open a full page</Button>}>
        <Facts rows={[{ label: "Allowance", value: "21 h" }, { label: "Extra hours", value: "+ 3 h" }, { label: "Most allowed", value: "24 h", total: true }]} />
        <Stepper steps={["Student", "Courses and hours", "Review and send"]} current={1} />
      </Section>
      <FullPage
        open={fullPage}
        onClose={() => setFullPage(false)}
        parent="Component gallery"
        title="New offering"
        description="A task that collects new information gets a page like this, not a long pop-up."
        steps={["Course", "Groups", "Review"]}
        step={0}
        footer={<><Button variant="ghost" onClick={() => setFullPage(false)}>Cancel</Button><Button variant="primary">Next</Button></>}
      >
        <TextField label="Course" placeholder="e.g. CSEN 301" />
      </FullPage>

      <div className="ot-grid ot-grid--2">
        <Card>
          <CardHeader title="Buttons" icon="check" />
          <div className="ot-row">
            <Button variant="primary" icon="plus">New course</Button>
            <Button icon="upload">Import CSV</Button>
            <Button variant="ghost">Cancel</Button>
            <Button variant="danger" icon="trash">Delete</Button>
            <Button variant="primary" loading>Saving</Button>
          </div>
          <div className="ot-row">
            <Button size="sm" icon="plus">Add slot</Button>
            <IconButton icon="pencil" label="Edit" />
            <IconButton icon="trash" label="Delete" tone="danger" />
            <RowActions onEdit={() => {}} onDelete={() => setConfirm(true)} />
          </div>
        </Card>

        <Card>
          <CardHeader title="Status and labels" icon="layers" />
          <div className="ot-row">
            {["Not Started", "Draft", "Ready for Student Review", "Processed", "Pending Approval", "Swap Request Open", "Swap Expired"].map((s) => (
              <StatusBadge key={s} status={s} />
            ))}
          </div>
          <div className="ot-row">
            <Badge tone="info" dot={false}>Core</Badge>
            <Tag>CSEN 102</Tag>
            <Tag onRemove={() => {}}>CSEN 202</Tag>
            <Avatar name="Nour Adel" />
            <Avatar name="Dr. Mona Saleh" size={40} brand />
          </div>
        </Card>

        <Card>
          <CardHeader title="Form controls" icon="pencil" />
          <div className="ot-grid ot-grid--2">
            <TextField label="GUC email" icon="mail" placeholder="name@guc.edu.eg" />
            <PasswordField label="Password" placeholder="Enter your password" />
            <Select label="Season" options={["Winter", "Spring", "Summer"]} value={season} onChange={setSeason} />
            <TextField label="Advising deadline" icon="clock" defaultValue="30/02/2027" error="Must be before the term ends" />
          </div>
          <div className="ot-row">
            <Checkbox label="Desired" defaultChecked />
            <Switch label="Published" defaultChecked />
            <SegmentedControl options={["All", "Published", "Drafts"]} />
          </div>
          <Tabs tabs={[{ id: "done", label: "Completed", count: 18 }, { id: "now", label: "Current", count: 5 }, { id: "left", label: "Remaining", count: 21 }]} />
        </Card>

        <Card>
          <CardHeader title="Feedback" icon="info" />
          <Alert tone="danger">Invalid email or password.</Alert>
          <Alert tone="success">Found: Dr. Mona Saleh · GUC staff</Alert>
          <Alert tone="warning" title="Advising closes 10 Oct 2026">Submit your preferences before then.</Alert>
          <Note>Deactivating blocks login. The student's history is kept.</Note>
          <div className="ot-row">
            <Button onClick={() => toast("Advisor added. Email sent.")}>Show toast</Button>
            <Button onClick={() => setModal(true)}>Open modal</Button>
            <Button onClick={() => setDrawer(true)}>Open drawer</Button>
          </div>
        </Card>
      </div>

      <div className="ot-row" style={{ flexWrap: "nowrap" }}>
        <Stat label="GPA" value="1.84" icon="grad" />
        <Stat label="Completed hours" value="96 CH" icon="checkCircle" />
        <Stat label="Wallet balance" value="EGP 2,400" icon="wallet" hint="Updated 12 Sep 2026" />
      </div>

      <Card>
        <CardHeader title="Details" icon="user" />
        <div className="ot-grid ot-grid--4">
          <KeyValue label="Student ID" value="64-12345" />
          <KeyValue label="Major" value="Computer Science" />
          <KeyValue label="Semester" value="5" />
          <KeyValue label="Schedule status" value={<StatusBadge status="Draft" />} />
        </div>
      </Card>

      <Card>
        <CardHeader title="Icons" icon="grid" />
        <div className="ot-grid" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(84px, 1fr))" }}>
          {ICON_NAMES.map((n) => (
            <div key={n} style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 4, fontSize: 11, color: "var(--muted)" }}>
              <Icon name={n} size={20} color="var(--text)" />
              {n}
            </div>
          ))}
        </div>
      </Card>

      <Card>
        <EmptyState icon="wallet" title="No transactions yet" description="Refunds and payments will appear here." />
      </Card>

      <Modal
        open={modal}
        onClose={() => setModal(false)}
        icon="upload"
        title="Import courses from CSV"
        description="New codes are created, existing codes are updated."
        req="128"
        footer={
          <>
            <Button variant="ghost" onClick={() => setModal(false)}>Cancel</Button>
            <Button variant="primary" icon="upload" disabled={!file}>Import</Button>
          </>
        }
      >
        <FileDropzone fileName={file?.name} meta={file ? `${Math.round(file.size / 1024)} KB` : undefined} onFile={setFile} />
      </Modal>

      <ConfirmDialog open={confirm} onClose={() => setConfirm(false)} onConfirm={() => { setConfirm(false); toast("Course deleted"); }} title="Delete CSEN 301?" confirmLabel="Delete course">
        This removes the course from the catalogue. Offerings that use it must be deleted first.
      </ConfirmDialog>

      <Drawer
        open={drawer}
        onClose={() => setDrawer(false)}
        title="Edit course"
        req="18 · 20"
        footer={
          <>
            <Button variant="danger" icon="trash">Delete course</Button>
            <div className="ot-grow" />
            <Button variant="ghost" onClick={() => setDrawer(false)}>Cancel</Button>
            <Button variant="primary" icon="check" onClick={() => { setDrawer(false); toast("Course saved"); }}>Save course</Button>
          </>
        }
      >
        <div className="ot-grid ot-grid--2">
          <TextField label="Course code" icon="book" defaultValue="CSEN 301" />
          <TextField label="Credit hours" defaultValue="6" />
        </div>
        <TextField label="Course name" defaultValue="Data Structures and Algorithms" />
        <Select label="Course type" options={["Core", "Elective", "Huma"]} defaultValue="Core" />
      </Drawer>
    </>
  );
}
