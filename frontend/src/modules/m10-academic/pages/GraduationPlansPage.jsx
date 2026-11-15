import SubmittedGraduationPlans from "../components/SubmittedGraduationPlans";

/**
 * MODULE 10, reqs 110-113: the submitted graduation plans as their own page (a tab of the Coordinator's Requests).
 * Coordinator: every submitted plan, with search, filters and the accept / reject decision. Advisor: the plans they
 * submitted. Private drafts never appear (req 106).
 */
export default function GraduationPlansPage() {
  return <SubmittedGraduationPlans />;
}
