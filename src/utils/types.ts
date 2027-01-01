import type z from "zod";
import type { adminProfileSchema, companyProfileSchema, createJobSchema, editProfileSchema, invoiceLineItemSchema, invoiceSchema, Worker } from "./schemas";
import type { ClientAddress, ClientContact, ClientStatus, ChargeType } from "./types/client";

// A job/assignment's billable-unit state — fixed-price jobs track this on
// the Job itself, hourly jobs track it per JobAssignment instead (see the
// backend note on Job.billingStatus for why they're split).
export type BillingStatus = "not_billable" | "pending" | "ready" | "invoiced";

// A Job's `client` field: `createJobSchema.client` (below) is the plain
// string _id a form submits, but a job read back from the API carries a
// populated reference — list responses just {_id, name}, detail responses
// the fuller shape. This is the read-side shape.
export interface JobClientRef {
  _id: string;
  name: string;
  status?: ClientStatus;
  contacts?: ClientContact[];
  phone?: string;
  billingEmail?: string;
  address?: ClientAddress;
  defaultChargeType?: ChargeType;
  defaultChargeRate?: number;
}

export type UserRole = "owner" | "admin" | "manager" | "worker";

// A completely separate authorization axis from UserRole — OnClockly staff
// operating the platform itself, not a role inside any one company. Never
// display this merged with `role` (see the platform console's own "Company
// role" / "Platform access" split).
export type PlatformRole = "super_admin" | "support_admin" | "billing_admin";

// export type NotificationPreferences = {
//   jobAssigned: boolean;
//   jobCancelled: boolean;
//   shiftReminder: boolean;
//   scheduleChanged: boolean;
//   payment: boolean;
//   email: boolean;
//   push: boolean;
//   sms: boolean;
// };

/** The shift a worker is clocked into right now (from /users/users). */
export type CurrentShift = {
  assignmentId: string;
  job?: { _id: string; title: string; location?: string; startTime?: string; endTime?: string } | null;
  checkedInAt: string;
  checkInDistanceMeters?: number | null;
  checkInFlagged?: boolean;
  onBreak?: boolean;
};

export type User = {
  currentShift?: CurrentShift | null;
  _id: string;
  email: string;
  fullname: string;
  role: UserRole;
  platformRole?: PlatformRole | null;
  isVerified: boolean;
  isActive: boolean;
  lastLogin?: string | null;
  createdAt: string;
  updatedAt: string;
  phone?: string;
  gender?: "Male" | "Female" | "Other" | "Prefer not to say"
  password?: string;
  confirmPassword?: string;
  notificationPreferences?: NotificationPreferences;
  // Personal account setting — any role can set their own.
  profilePhoto?: FileRef | null;
};

// A single uploaded file reference with no display filename — a profile
// photo or company logo, as opposed to JobAttachment/WorkerDocument which
// are shown to the user by name.
export interface FileRef {
  url: string;
  mimeType?: string;
  uploadedAt: string;
}

// A worker's self-uploaded document (ID, right-to-work, certifications,
// ...). Optional everywhere it's used — nothing in this app requires a
// worker to have any on file.
export interface WorkerDocument {
  _id: string;
  name: string;
  url: string;
  mimeType?: string;
  uploadedAt: string;
}

// ── Contacts (GET /workers/me/contacts) ──────────────────────────────────────
// Who a worker can reach at their company — just the active management
// team, not every user. Mirrors the mobile app's identical type.

export interface ManagerContact {
  _id: string;
  fullname: string;
  role: "manager" | "admin" | "owner";
  email: string | null;
  phone: string | null;
  photoUrl: string | null;
}

export interface MyContactsResponse {
  company: {
    name: string;
    phone: string | null;
    website: string | null;
    logoUrl: string | null;
  };
  managers: ManagerContact[];
}

// ── Team directory (GET /workers/me/team) ────────────────────────────────────
// Deliberately lighter than ManagerContact — no phone/email, since sharing
// a manager's contact details is their own choice (getMyContacts above),
// not something every coworker should see about every other by default.

export interface TeamMate {
  _id: string;
  fullname: string;
  role: "owner" | "admin" | "manager" | "worker";
  photoUrl: string | null;
}

// ── Work locations (GET /workers/me/locations) ───────────────────────────────

export interface WorkLocation {
  location: string;
  address: string | null;
  coordinates: { lat: number; lng: number } | null;
  lastWorkedAt: string;
  visitCount: number;
}

// Optional single file a manager attaches to a job — e.g. a photo of a door
// passcode or access instructions — visible to assigned workers.
export interface JobAttachment {
  url: string;
  filename: string;
  mimeType?: string;
  uploadedAt: string;
}

// export const defaultNotificationPreferences: NotificationPreferences = {
//   jobAssigned: true,
//   jobCancelled: true,
//   shiftReminder: true,
//   scheduleChanged: true,
//   payment: true,
//   email: true,
//   push: true,
//   sms: false,
// };
export type CreateJobForm = Omit<z.infer<typeof createJobSchema>, "client" | "workers"> & {
  // Overrides the schema's plain-string form value — see JobClientRef above.
  client?: JobClientRef | null;
  // billingStatus/invoice aren't form fields — they're read-only state the
  // API attaches to a saved job/assignment once invoicing has touched it.
  workers: (Worker & { billingStatus?: BillingStatus; invoice?: string | null })[];
  billingStatus?: BillingStatus;
  invoice?: string | null;
  // The worker's OWN assignment on this job — only present on the response
  // from GET /workers/:id (the worker-facing single-job view), which
  // overrides `status` with the assignment's own status and nests the rest
  // here. Not present on the admin-facing GET /jobs/:id response, which
  // instead exposes every assignment via `workers` above.
  workerJobDetails?: Worker | null;
  // Not a form field — server-populated once a manager uploads a file via
  // its own endpoint (see uploadJobAttachment).
  attachment?: JobAttachment | null;
  // Optional reusable Site this job was scheduled against. `site` is just
  // the id; `siteSnapshot` is the historical name/contact/instructions as
  // they were at scheduling time — never re-synced if the Site changes later.
  site?: string | null;
  recurringJob?: string | null;
  siteSnapshot?: import("./types/site").JobSiteSnapshot | null;
  // Set when this Job was created from an accepted Quote — see
  // jobController.ts's resolveSourceQuote. Read-only once a Job exists;
  // only ever written by CreateJob.tsx's quote-prefill flow.
  sourceQuote?: string | { _id: string; quoteNumber: string } | null;
  // Set once the client rates a completed booking from the client portal/app
  // (PATCH /portal/bookings/:id/review) — read-only here, null until then.
  // Resubmitting overwrites these in place rather than appending a history.
  clientRating?: number | null;
  clientReviewComment?: string | null;
  clientReviewedAt?: string | null;
};
// Payload shape sent to the API (post-transform: no empty-string gender).
export type EditProfileForm = z.output<typeof editProfileSchema>;
// Shape react-hook-form works with (pre-transform: gender can be "" from the placeholder option).
export type EditProfileFormInput = z.input<typeof editProfileSchema>;

export type AdminProfileForm = z.infer<typeof adminProfileSchema>;

export type CompanyProfileForm = z.infer<typeof companyProfileSchema>;

// GET /companies/profile's actual response — the editable fields above plus
// "size", which the backend only ever exposes read-only (it reads as tied
// to the subscription plan, not something this form can submit — see
// companyController.ts's COMPANY_PROFILE_READ_ONLY_EXTRA_FIELDS).
export interface CompanyProfile extends CompanyProfileForm {
    size: string;
}

export type InvoiceLineItem = z.infer<typeof invoiceLineItemSchema>;
export type InvoiceForm = z.infer<typeof invoiceSchema>;
export type InvoiceStatus = NonNullable<InvoiceForm["status"]>;

// A line item as the server actually returns it — richer than the manual
// form's {description, hours, rate}: `type` distinguishes fixed line items
// (no meaningful "hours") from hourly ones, and job/assignment trace back
// to the source work. date/startTime/endTime/location are a snapshot taken
// at invoice creation — absent on adjustment lines and on legacy items
// created before this shape existed (those render as a generic charge).
export type InvoiceLineItemDisplay = InvoiceLineItem & {
  type?: "hourly" | "fixed" | "adjustment";
  quantity?: number;
  amount?: number;
  job?: string | null;
  assignment?: string | null;
  date?: string | null;
  startTime?: string | null;
  endTime?: string | null;
  location?: string | null;
  workerName?: string | null;
};

export interface ClientSnapshot {
  name: string;
  billingEmail?: string;
  vatNumber?: string;
  phone?: string;
  contactName?: string;
  address?: {
    line1?: string;
    line2?: string;
    city?: string;
    county?: string;
    postcode?: string;
    country?: string;
  };
}

// Server-side invoice: the form payload plus computed/derived fields.
export type Invoice = Omit<InvoiceForm, "lineItems"> & {
  _id: string;
  invoiceNumber: string;
  status: InvoiceStatus;
  subtotal: number;
  total: number;
  createdAt: string;
  updatedAt: string;
  lineItems: InvoiceLineItemDisplay[];
  // Present on invoices created from the eligible-work flow — absent (or
  // empty) on ones from the older single-job manual form.
  jobs?: string[];
  assignments?: string[];
  clientSnapshot?: ClientSnapshot;
  servicePeriod?: { start: string; end: string };
  vatRate?: number;
  vatAmount?: number;
  amountPaid?: number;
  purchaseOrderNumber?: string;
  paymentReference?: string;
  paymentMethod?: "bank_transfer" | "card" | "cash" | "direct_debit" | "other";
  paymentNotes?: string;
  cancellationReason?: string;
};

export type BillingFrequency = "per_job" | "weekly" | "fortnightly" | "monthly" | "manual";

export interface EligibleWorkItem {
  jobId: string;
  assignmentId?: string;
  title: string;
  date: string;
  startTime: string;
  endTime: string;
  location: string;
  chargeType: "hourly" | "fixed";
  workerName?: string;
  approvedMinutes?: number;
  quantity: number;
  rate: number;
  amount: number;
}

// A completed shift held out of `items` because its overtime hasn't been
// reviewed yet — no safe "approved" figure exists to bill until then.
export interface PendingReviewItem {
  jobId: string;
  assignmentId: string;
  title: string;
  date: string;
  workerName: string;
  reason: "overtime_pending";
}

export interface EligibleWorkResponse {
  success: boolean;
  client: {
    _id: string;
    name: string;
    defaultChargeType: "hourly" | "fixed";
    defaultChargeRate: number;
    paymentTermsDays: number;
    billingEmail?: string;
  };
  period: { start: string; end: string };
  items: EligibleWorkItem[];
  pendingReview: PendingReviewItem[];
  summary: { jobs: number; assignments: number; totalMinutes: number; subtotal: number };
}

// Mirrors the server's PLAN_LIMITS shape (src/utils/constant.ts) — the
// server is the source of truth for what each tier actually gets; this is
// only the wire shape of GET/PATCH /companies/plan's response.
export type CompanyPlanId = "free" | "starter" | "professional" | "enterprise";

export interface PlanLimits {
  maxWorkers: number; // -1 = unlimited
  maxJobsPerMonth: number; // -1 = unlimited
  features: {
    gpsVerification: boolean;
    recurringJobs: boolean;
    openShifts: boolean;
    advancedReports: boolean;
    aiJobAssistant: boolean;
    aiDashboardInsights: boolean;
    aiDataAssistant: boolean;
    externalApiAccess: boolean;
  };
}

export interface CompanyPlanInfo {
  success: boolean;
  plan: CompanyPlanId;
  maxWorkers: number;
  limits: PlanLimits;
  hasStripeCustomer: boolean;
  subscriptionStatus: string | null;
  currentPeriodEnd: string | null;
  cancelAtPeriodEnd: boolean;
  // Every company gets a 30-day, no-card Professional trial automatically
  // at signup (not something chosen from Checkout) — isOnTrial is false
  // once it ends, or the moment a real paid Stripe subscription starts,
  // whichever comes first. trialEndsAt is only ever non-null when
  // isOnTrial is true.
  isOnTrial: boolean;
  trialEndsAt: string | null;
}

// GET /companies/plans — the pricing-page catalog for all four tiers.
// Every number/feature bullet here is composed server-side from the same
// PLAN_LIMITS that actually gets enforced, so this can't drift from what a
// company can really do the way a hand-maintained frontend copy already did
// once. Only `name`/`tagline`/pricing/`ctaLabel`/`highlighted` are pure
// marketing copy with no enforcement meaning.
export interface PlanCatalogEntry {
  id: CompanyPlanId;
  name: string;
  tagline: string;
  monthlyPrice: number | null; // null = custom/contact sales
  annualPrice: number | null;
  annualMonthly: number | null;
  ctaLabel: string;
  highlighted: boolean;
  features: string[];
  notIncluded?: string[];
}

export interface PlanCatalogResponse {
  success: boolean;
  plans: PlanCatalogEntry[];
}

export interface BillingPeriodRange {
  start: string;
  end: string;
}

// Powers the "Billing schedule" panel on the create-invoice page — the
// client's cadence, the period currently open for it (null for
// per_job/manual clients, which have no fixed grouping window), and what
// the last real invoice covered.
export interface ClientBillingInfo {
  success: boolean;
  billingFrequency?: BillingFrequency;
  billingDayOfWeek?: number;
  billingDayOfMonth?: number;
  paymentTermsDays: number;
  currentPeriod: BillingPeriodRange | null;
  lastInvoice: { invoiceNumber: string; issueDate: string; servicePeriod?: BillingPeriodRange } | null;
}

export interface InvoiceAdjustmentInput {
  description: string;
  type: "charge" | "discount";
  amount: number;
}

// Live-joined onto GET /invoices/:id, not stored on the Invoice itself —
// see the backend note on why company details aren't snapshotted the way
// clientSnapshot is.
export interface InvoiceCompanyInfo {
  name: string;
  phone?: string;
  country?: string;
  website?: string;
}
export type GeofenceMode = "off" | "warn" | "enforce";
export type Currency = "GBP" | "USD" | "EUR";
export type WeekStartsOn = "monday" | "sunday";

// Company-wide policy — durations are stored as integer minutes throughout.
export interface CompanySettings {
  clockInGraceMinutes?: number;
  lateThresholdMinutes: number;
  // How many minutes past the scheduled end a clock-out can run before it's
  // flagged for manager review (see workerController's overtime check on
  // clock-out) — separate from lateThresholdMinutes, which flags a late
  // clock-IN instead.
  lateClockOutThresholdMinutes?: number;
  autoClockOutEnabled: boolean;
  payFromScheduledStart: boolean;

  geofenceMode: GeofenceMode;
  defaultGeofenceRadiusMeters: number;

  breaksArePaid: boolean;
  autoDeductBreakMinutes: number;
  autoDeductAfterMinutes: number;

  overtimeThresholdMinutes: number;
  overtimeMultiplier: number;
  weeklyHoursTarget: number;
  defaultWorkerWeeklyHours?: number;
  currency: Currency;
  defaultPayRate: number;

  timezone: string;
  weekStartsOn: WeekStartsOn;
  generateAheadDays: number;
  openShiftsEnabled: boolean;
  openShiftsRequireApproval: boolean;
  paymentRemindersEnabled: boolean;
  autoGenerateRecurringInvoices: boolean;

  // Read-only here — see companyController.ts's COMPANY_READ_ONLY_EXTRA_FIELDS.
  // Written via setDefaultInvoiceTemplate (PATCH /companies/invoice-template),
  // not the bulk settings PATCH this type otherwise mirrors.
  defaultInvoiceTemplate?: string | null;
}
export type NotificationChannel =
  | "email"
  | "push"
  | "inApp";

export type NotificationEvent =
  | "job_assigned"
  | "job_accepted"
  | "job_declined"
  | "worker_checked_in"
  | "worker_late"
  | "worker_checked_out"
  | "job_completed"
  | "geofence_warning"
  | "overtime_review_reminder"
  | "timesheet_submitted"
  | "timesheet_approved"
  | "timesheet_rejected"
  | "time_off_requested"
  | "time_off_reviewed"
  | "shift_time_changed"
  | "shift_auto_closed"
  | "missed_shift_review_requested"
  | "shift_unfilled"
  | "shift_unfilled_urgent"
  | "job_starting_soon"
  | "booking_request_submitted"
  | "job_change_request_submitted"
  | "quote_request_submitted"
  | "quote_request_unaddressed"
  | "booking_reviewed";

export type EventNotificationPreference = {
  email: boolean;
  push: boolean;
  inApp: boolean;
};

export interface NotificationPreferences {
  _id?: string;

  user?: string;
  company?: string;

  emailEnabled: boolean;
  pushEnabled: boolean;
  inAppEnabled: boolean;

  events: Record<
    NotificationEvent,
    EventNotificationPreference
  >;
}
export const ACTIVITY_TYPES = [
  "job_created",
  "job_updated",
  "job_published",
  "job_cancelled",
  "workers_assigned",       // batch event — one entry even if multiple workers assigned at once
  "assignment_claimed",
  "assignment_claim_approved",
  "assignment_claim_declined",
  "assignment_accepted",
  "assignment_declined",
  "assignment_checked_in",
  "assignment_checked_out",
  "assignment_completed",
  "assignment_cancelled",
  "assignment_in_progress",
  "assignment_overtime_flagged",
  "assignment_overtime_reviewed",
  "note_added",
  "job_deleted",
  "job_completed",
  "worker_unassigned",
  "assignment_break_started",
  "assignment_break_ended",
  "assignment_auto_completed",
  "assignment_manually_adjusted",
  "assignment_no_show",
  "assignment_pay_rate_changed"
] as const;
export type ActivityType = (typeof ACTIVITY_TYPES)[number];

export type TimesheetPeriodType =
  | "weekly"
  | "biweekly"
  | "monthly";

// NOTE: shape is a best guess — confirm the real field names against a live
// /timesheets/ response and adjust. This describes one shift/job the worker
// worked in the requested period, not a co-worker on a job (which is what
// CreateJobForm["workers"] — the type this replaced — actually describes).
export interface TimesheetAssignment {
  _id?: string;
  title?: string;
  date?: string;
  startTime?: string;
  endTime?: string;
  minutes?: number;
}

export interface TimesheetSummaryResponse {
  success: boolean;
  totalMinutes: number;
  shiftsCount: number;
  hasData: boolean;
  totalJobs:number,
  totalHours:number,
  assignments: TimesheetAssignment[]
}

// ── Earnings (GET /workers/me/earnings) — mirrors timeshift-mobile's
// utils/types.ts, same endpoint and response shape. ───────────────────────
export type EarningsPeriod = "week" | "month";

export interface EarningsTotals {
  amount: number;
  minutes: number;
  shifts: number;
}

export interface EarningsShift {
  assignmentId: string;
  job: { _id: string; title: string; date: string; startTime: string; endTime: string; minutes: number };
  kind: "earned" | "upcoming"; // completed vs. accepted/in-progress (estimate)
  minutes: number;
  payRate: number;
  amount: number;
  overtimePendingMinutes: number;
}

export interface EarningsResponse {
  period: { type: EarningsPeriod; offset: number; start: string; end: string };
  earned: EarningsTotals;
  upcoming: EarningsTotals;
  shifts: EarningsShift[];
  pendingOvertimeAmount: number;
}

// ── Overtime (GET /workers/me/overtime) — mirrors timeshift-mobile's
// utils/types.ts, same endpoint and response shape. ───────────────────────
export type OvertimeStatus = "pending" | "approved" | "rejected";

export interface OvertimeItem {
  assignmentId: string;
  job: { _id: string; title: string; date: string; location: string };
  actualMinutes: number;
  approvedMinutes: number;
  overtimeMinutes: number;
  overtimeStatus: OvertimeStatus;
  overtimeReviewedAt: string | null;
  managerNotes: string | null;
  checkedOutAt: string | null;
}

export type AssignmentStatus = 'pending' | 'accepted' | 'declined' | 'in-progress' | 'completed' | 'cancelled'

export interface WorkerRecurringShift {
  jobId: string
  assignmentId: string
  date: string
  startTime: string
  endTime: string
  location?: string
  status: AssignmentStatus
}

export interface WorkerRecurringGroup {
  recurringJobId: string
  title: string
  location?: string
  client?: string
  recurrenceLabel: string
  startTime: string
  endTime: string
  pendingCount: number
  acceptedCount: number
  declinedCount: number
  upcomingCount: number
  nextShift?: { jobId: string; assignmentId: string; date: string; startTime: string; endTime: string }
  shifts: WorkerRecurringShift[]
}
export type DialogState = 'confirm' | 'loading' | 'success' | 'partial' | 'error' | 'empty'
