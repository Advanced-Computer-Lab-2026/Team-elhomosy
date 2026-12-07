// Import models from here: import { User, Course } from '../models/index.js';
export { User } from "./User.js";
export { AdvisorAssignment } from "./AdvisorAssignment.js";
export { AdvisorMembershipLog } from "./AdvisorMembershipLog.js";
export { ScheduleActivity } from "./ScheduleActivity.js";
export { Notification } from "./Notification.js";
export { WalletTransaction } from "./WalletTransaction.js";
export { Term } from "./Term.js";
export { Course } from "./Course.js";
export { CourseOffering } from "./CourseOffering.js";
export { ScheduleTemplate } from "./ScheduleTemplate.js";
export { StudentSchedule } from "./StudentSchedule.js";
export {
  SchedulingPreference,
  PREFERENCE_KEYS,
} from "./SchedulingPreference.js";
export { AcademicRecord } from "./AcademicRecord.js";
export {
  SlotChangeRequest,
  SLOT_CHANGE_STATUSES,
  SLOT_CHANGE_STATUS_VALUES,
} from "./SlotChangeRequest.js";
export {
  ExtraHoursRequest,
  EXTRA_HOUR_PRICES,
  SETTLEMENT_STATUSES,
} from "./ExtraHoursRequest.js";
export {
  FinancialRecord,
  SETTLEMENT_OPTIONS,
  PAYMENT_METHODS,
  FINANCIAL_STATUSES,
} from "./FinancialRecord.js"; // Module 3 (reqs 90-94, 97, 102), read by Module 4
export {
  SwapRequest,
  SWAP_STATUSES,
  SWAP_STATUS_VALUES,
} from "./SwapRequest.js"; // Module 8 (reqs 35-39)
export { MandatoryRemovalRequest } from "./MandatoryRemovalRequest.js";

export { GraduationPlan } from "./GraduationPlan.js";
export { CalendarConnection } from "./CalendarConnection.js";
export {
  ProbationWarning,
  PROBATION_WARNING_STATUSES,
} from "./ProbationWarning.js";
export { ExitExamRequest } from "./ExitExamRequest.js";
export { DeadlineReminder } from "./DeadlineReminder.js"; // Module 2 (req 121)
export { Appointment, OfficeHourSlot, APPOINTMENT_TOPICS, APPOINTMENT_STATUSES, SLOT_TAKING_STATUSES, CANCELLED_BY } from "./Appointment.js"; // Module 11 (advising appointments)
