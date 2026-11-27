import { useEffect, useState } from "react";
import { Alert, Button, Calendar, DataTable, EmptyState, FilterBar, Modal, NameCell, PageHeader, Pagination, SearchBar, StatusBadge, TextField, useToast } from "../../../components/ui";
import { errorMessage } from "../../../api/client";
import { useAuth } from "../../../context/AuthContext";
import useUrlFilters from "../../../hooks/useUrlFilters";
import {
  decideGraduationPlan,
  fetchGraduationPlanFilterOptions,
  fetchSubmittedGraduationPlans,
} from "../api";

const PAGE_SIZE = 20;
const dateLabel = (value) =>
  value
    ? new Date(value).toLocaleDateString("en-GB", {
        day: "numeric",
        month: "short",
        year: "numeric",
      , timeZone: 'Africa/Cairo' })
    : "—";

const STATUS_FILTER = {
  id: "status",
  label: "Status",
  multiple: true,
  options: [
    { value: "Submitted", label: "Submitted" },
    { value: "Accepted", label: "Accepted" },
    { value: "Rejected", label: "Rejected" },
  ],
};

function PlannedTerms({ terms }) {
  if (!terms?.length) return "No terms recorded";
  return (
    <div className="ot-col">
      {terms.map((term) => (
        <div key={`${term.season}-${term.year}`}>
          <strong>
            {term.season} {term.year}:
          </strong>{" "}
          {term.plannedCourses?.length
            ? term.plannedCourses.join(", ")
            : "No courses"}
        </div>
      ))}
    </div>
  );
}

export default function SubmittedGraduationPlans() {
  const { user } = useAuth();
  const toast = useToast();
  const isCoordinator = user?.role === "coordinator";
  const {
    search,
    setSearch,
    filters,
    setFilters,
    page,
    setPage,
    queryString,
  } = useUrlFilters(["status", "advisor", "date"], { pageSize: PAGE_SIZE });
  const [data, setData] = useState({ items: [], total: 0 });
  const [advisorOptions, setAdvisorOptions] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [optionsError, setOptionsError] = useState("");
  const [decisionFor, setDecisionFor] = useState(null);
  const [note, setNote] = useState("");
  const [saving, setSaving] = useState(false);
  const [decisionError, setDecisionError] = useState(""); // a refusal from the server: the red box
  const [noteError, setNoteError] = useState(""); // the note is missing: under the note field
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!isCoordinator) return undefined;
    let active = true;
    fetchGraduationPlanFilterOptions()
      .then(({ advisors }) => {
        if (active) {
          setAdvisorOptions(
            advisors.map((advisor) => ({
              value: advisor._id,
              label: `${advisor.fullName} (${advisor.email})`,
            })),
          );
        }
      })
      .catch((err) => {
        if (active) setOptionsError(errorMessage(err));
      });
    return () => {
      active = false;
    };
  }, [isCoordinator]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    setError("");
    const params = isCoordinator
      ? Object.fromEntries(new URLSearchParams(queryString))
      : { page, limit: PAGE_SIZE };

    fetchSubmittedGraduationPlans(params)
      .then((result) => {
        if (active) setData(result);
      })
      .catch((err) => {
        if (active) setError(errorMessage(err));
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [isCoordinator, page, queryString, reloadKey]);

  const openDecision = (plan, decision) => {
    setDecisionFor({ ...plan, decision });
    setNote("");
    setDecisionError("");
    setNoteError("");
  };

  const submitDecision = async () => {
    if (!decisionFor || !note.trim()) {
      setNoteError("Enter a response note"); // shown under the note field, not in the red box
      return;
    }
    setSaving(true);
    setDecisionError("");
    try {
      await decideGraduationPlan(
        decisionFor._id,
        decisionFor.decision,
        note.trim(),
      );
      toast(
        decisionFor.decision === "Accepted"
          ? "Graduation plan accepted"
          : "Graduation plan rejected and returned to the advisor as a draft",
      );
      setDecisionFor(null);
      setNote("");
      setReloadKey((key) => key + 1);
    } catch (err) {
      setDecisionError(errorMessage(err));
    } finally {
      setSaving(false);
    }
  };

  const columns = [
    {
      key: "student",
      header: "Student",
      render: (plan) => (
        <NameCell
          name={plan.student?.fullName ?? "Unknown student"}
          sub={plan.student?.student?.studentId ?? plan.student?.email}
        />
      ),
    },
    ...(isCoordinator
      ? [
          {
            key: "advisor",
            header: "Advisor",
            render: (plan) => plan.advisor?.fullName ?? "—",
          },
        ]
      : []),
    {
      key: "status",
      header: "Status",
      render: (plan) => <StatusBadge status={plan.status} />,
    },
    {
      key: "submittedAt",
      header: "Submitted",
      render: (plan) => dateLabel(plan.submittedAt),
    },
    {
      key: "terms",
      header: "Graduation plan",
      render: (plan) => <PlannedTerms terms={plan.terms} />,
    },
    ...(isCoordinator
      ? [
          {
            key: "actions",
            header: "Decision",
            render: (plan) =>
              plan.status === "Submitted" ? (
                <div className="ot-row">
                  <Button
                    size="sm"
                    onClick={() => openDecision(plan, "Accepted")}
                  >
                    Accept
                  </Button>
                  <Button
                    size="sm"
                    variant="danger"
                    onClick={() => openDecision(plan, "Rejected")}
                  >
                    Reject
                  </Button>
                </div>
              ) : (
                "—"
              ),
          },
        ]
      : []),
  ];

  const filtersForCoordinator = [
    STATUS_FILTER,
    {
      id: "advisor",
      label: "Advisor",
      multiple: true,
      options: advisorOptions,
    },
  ];

  return (
    <div className="ot-col">
      <PageHeader
        title="Submitted Graduation Plans"
        showBell={false}
        subtitle={
          isCoordinator
            ? "Submitted plans across all advising students."
            : "Submitted plans for your advising students."
        }
      />
      {error && <Alert tone="danger">{error}</Alert>}
      {optionsError && <Alert tone="danger">{optionsError}</Alert>}
      {isCoordinator && (
        <>
          {/* search and the Filters button on one row */}
          <div className="ot-searchrow">
            <SearchBar
              value={search}
              onSearch={setSearch}
              placeholder="Search by ID, Advisor"
              label="Search by student ID or advisor name or email"
            />
            <FilterBar
              filters={filtersForCoordinator}
              values={filters}
              onChange={setFilters}
              extra={[
                {
                  id: "date",
                  label: "Submission date",
                  summary: filters.date?.[0]
                    ? new Date(`${filters.date[0]}T00:00:00`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" })
                    : "",
                  content: (
                    <Calendar value={filters.date?.[0] ?? ""} onChange={(v) => setFilters({ ...filters, date: v ? [v] : [] })} />
                  ),
                },
              ]}
            />
          </div>
        </>
      )}
      <DataTable
        caption="Submitted graduation plans"
        columns={columns}
        rows={data.items}
        loading={loading}
        empty={
          <EmptyState
            icon="grad"
            title="No submitted graduation plans"
            description="Draft plans are private and do not appear here."
          />
        }
      />
      {(
        <Pagination
          page={page}
          total={data.total}
          pageSize={PAGE_SIZE}
          onChange={setPage}
        />
      )}
      <Modal
        open={Boolean(decisionFor)}
        onClose={() => {
          if (!saving) {
            setDecisionFor(null);
            setDecisionError("");
          }
        }}
        title={
          decisionFor?.decision === "Accepted"
            ? "Accept graduation plan"
            : "Reject graduation plan"
        }
        description={
          decisionFor?.decision === "Accepted"
            ? "Acceptance confirms that the student is expected to graduate within one year."
            : "Rejection returns the plan to the advisor as a private draft for revision."
        }
        footer={
          <>
            <Button
              variant="ghost"
              disabled={saving}
              onClick={() => setDecisionFor(null)}
            >
              Cancel
            </Button>
            <Button
              variant={decisionFor?.decision === "Rejected" ? "danger" : "primary"}
              loading={saving}
              onClick={submitDecision}
            >
              {decisionFor?.decision === "Accepted" ? "Accept plan" : "Reject plan"}
            </Button>
          </>
        }
      >
        <div className="ot-col">
          {decisionError && <Alert tone="danger">{decisionError}</Alert>}
          <TextField
            label="Response note"
            value={note}
            onChange={(event) => {
              setNote(event.target.value);
              setNoteError("");
            }}
            placeholder="Enter the Coordinator's response"
            required
            error={noteError || undefined}
          />
        </div>
      </Modal>
    </div>
  );
}
