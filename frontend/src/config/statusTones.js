// The ONE place that decides which colour each workflow status gets.
// Add new statuses here, never style a status inside a page.
export const STATUS_TONES = {
  // neutral: not started yet
  "Not Started": "neutral",
  Draft: "neutral",
  "Swap Withdrawn": "neutral",
  Withdrawn: "neutral",
  // info: ready / in review
  "Ready for Student Review": "info",
  "Ready for Review": "info",
  "Ready to Process": "info",
  Upcoming: "info",
  Submitted: "info",
  // success: done
  "Schedule Assigned": "success",
  Processed: "success",
  "Swap Completed": "success",
  Published: "success",
  Active: "success",
  Approved: "success",
  Accepted: "success",
  // warning: waiting on someone
  "Change Request Pending": "warning",
  "Pending Approval": "warning",
  "Awaiting Payment Choice": "warning",
  Pending: "warning",
  Outstanding: "warning", // Module 3: a deferred charge still owed
  Paid: "success", // Module 3
  Cancelled: "neutral", // Module 3
  Refunded: "info", // Module 3
  // purple: an open request
  "Swap Request Open": "purple",
  Reopened: "purple",
  "Deferred to Next Installment": "purple", // the amount waits for the next installment (UI audit C4)
  Deferred: "purple",
  // danger: error / expired
  "Swap Expired": "neutral", // expired = nothing more to do (UI audit C4)
  Expired: "neutral",
  Deactivated: "danger",
  Failed: "danger",
  Rejected: "danger",
};

export const toneForStatus = (status) => STATUS_TONES[status] ?? "neutral";
