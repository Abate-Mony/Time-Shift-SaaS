import { z } from "zod"
import { BUSINESS_TYPES } from "./constants/company"
const breakSchema = z.object({
    startedAt: z.coerce.date(),
    endedAt: z.coerce.date().optional(),
});
export const workerSchema = z.object({
    // The JobAssignment's own id — not known client-side until the backend
    // returns it, hence optional (mirrors createJobSchema's own `_id`).
    _id: z.string().optional(),

    breaks: z.array(breakSchema).default([]).optional(),

    worker: z.string().min(1, "workter id required"),

    fullname: z
        .string()
        .min(1, "Full name is required"),

    email: z
        .string()
        .email("Invalid email address"),

    phone: z
        .string()
        .default(""),

    // Not known client-side at job-creation time (the job doesn't have an id
    // yet, and createdBy comes from the authenticated session) — the backend
    // fills these in on save, so the client must be allowed to omit them.
    job: z
        .string()
        .optional(),

    createdBy: z
        .string()
        .optional(),

    status: z.enum([
        "pending",
        "accepted",
        "declined",
        "in-progress",
        "completed",
        "cancelled",
    ]).default("pending"),

    // True only for a self-claimed open shift on a job with requiresApproval —
    // status stays "pending" either way, this is what tells the two apart.
    pendingApproval: z.boolean().optional(),

    // Open giveaway (see offerShiftGiveaway on the backend). On the giver's
    // assignment: giveawayOfferedAt while their offer is live, and
    // giveawayTakenBy once a taker's claim is waiting on approval. On the
    // taker's assignment: giveawayFrom — the giver's assignment it replaces,
    // so approving that claim also takes the giver off the job.
    giveawayOfferedAt: z.string().nullable().optional(),
    giveawayTakenBy: z.string().nullable().optional(),
    giveawayFrom: z.string().nullable().optional(),

    // Set on clock-out when worked time overran the job's scheduled duration
    // by more than the company's threshold. "pending" means a manager needs
    // to approve/adjust/reject it (see reviewAssignmentOvertime) before the
    // extra time counts toward payroll — approvedMinutes stays capped at the
    // scheduled amount until then.
    actualMinutes: z.number().nullable().optional(),
    approvedMinutes: z.number().nullable().optional(),
    overtimeMinutes: z.number().default(0),
    overtimeStatus: z.enum(["none", "pending", "approved", "rejected"]).default("none"),
    clockOutReason: z.enum([
        "on_time", "job_took_longer", "manager_asked_to_stay", "forgot_to_clock_out", "auto_closed", "other",
    ]).optional(),
    clockOutNote: z.string().optional(),

    // Set when a manager records hours directly instead of the worker
    // clocking in/out themselves — see manuallyAdjustAssignment on the
    // backend. checkedInAt/checkedOutAt are still populated in this case.
    manuallyAdjusted: z.boolean().optional(),
    adjustmentReason: z.string().optional(),

    // The opposite case from overtimeStatus above: a worker who never
    // clocked in at all. markMissedShifts.ts sets missedShiftDetectedAt/
    // missedShiftReviewDeadline once the job's scheduled end has passed
    // with no checkedInAt; the worker can self-report via the app
    // (missedShiftReviewStatus "pending") until that deadline, and
    // reviewMissedShiftRequest resolves it.
    missedShiftDetectedAt: z.coerce.date().nullable().optional(),
    missedShiftReviewDeadline: z.coerce.date().nullable().optional(),
    missedShiftReviewStatus: z.enum(["none", "pending", "approved", "declined"]).default("none"),
    missedShiftRequestedStartTime: z.string().optional(),
    missedShiftRequestedEndTime: z.string().optional(),
    missedShiftReason: z.enum(["phone_died", "no_signal", "forgot_to_clock_in", "other"]).optional(),
    missedShiftNote: z.string().optional(),
    missedShiftRequestedAt: z.coerce.date().optional(),
    // Populated by getJob on the backend — an object once reviewed, absent
    // until then.
    missedShiftReviewedBy: z.object({ _id: z.string(), fullname: z.string() }).nullable().optional(),
    missedShiftReviewedAt: z.coerce.date().optional(),
    missedShiftReviewNote: z.string().optional(),
    missedShiftApprovedStartTime: z.string().optional(),
    missedShiftApprovedEndTime: z.string().optional(),

    // z.coerce.date(), not z.date() — the API returns these as ISO strings
    // (same reasoning as breakSchema above), and a worker who already has
    // real values here (e.g. a completed job's assigned workers) must still
    // pass validation on every subsequent edit, not just a freshly-toggled
    // worker object that happens to omit them.
    acceptedAt: z.coerce.date().optional(),

    declinedAt: z.coerce.date().optional(),

    checkedInAt: z.coerce.date().optional(),

    checkedOutAt: z.coerce.date().optional(),

    completedAt: z.coerce.date().optional(),

    cancellationReason: z
        .string()
        .default(""),

    // "no_show" here (see JobAssignment.ts on the backend) means a manager
    // confirmed the worker never showed at all — distinct from "worker"
    // (they cancelled ahead of time themselves).
    cancellationType: z.enum(["manager", "worker", "job", "no_show"]).optional(),

    workerNotes: z
        .string()
        .default(""),

    managerNotes: z
        .string()
        .default(""),

    hoursWorked: z
        .number()
        .default(0),

    overtimeHours: z
        .number()
        .default(0),

    payRate: z
        .number()
        .default(0),

    // Set by the backend when this worker is paid their own rate instead of
    // the job's default (see utils/workerPay.ts).
    payRateIsCustom: z.boolean().optional(),

    // Request-only: a per-worker rate override sent on create/update.
    customPayRate: z.number().min(0).nullable().optional(),

    totalPay: z
        .number()
        .default(0),

    // Not a form field — server-populated from the worker's User doc
    // wherever this assignment is returned (getJob, getAllJobs, calendar).
    profilePhoto: z
        .object({
            url: z.string(),
            mimeType: z.string().optional(),
            uploadedAt: z.string(),
        })
        .nullable()
        .optional(),

});

export type Worker = z.infer<typeof workerSchema>;
export const checklistItemSchema = z.object({
    // Absent for a new item the admin just added client-side and hasn't
    // saved yet — the backend assigns one on create. Required to target a
    // specific item on toggle (see toggleJobChecklistItem).
    _id: z.string().optional(),
    text: z.string().min(1, "Checklist item can't be empty").max(200),
    done: z.boolean().default(false),
});

export const createJobSchema = z
    .object({
        _id: z.string().optional(),

        title: z.string().min(3, "Job title is required"),

        description: z.string().min(5, "Description is required"),

        // This day's own task ("Clean room 3"), shown to the worker above the description.
        task: z.string().max(500, "Keep the task under 500 characters").optional(),

        // A real Client _id (or omitted/empty — no client is legitimate,
        // e.g. internal/training work). No longer free text.
        client: z.string().optional(),

        createdBy: z.string().optional(),

        priority: z.enum(["low", "medium", "high", "urgent"]).default("medium"),

        // CreateJobForm is reused for both the admin's job shape (status:
        // draft/published/completed/cancelled) and the worker-facing
        // /workers responses, where the backend merges the worker's own
        // JobAssignment status onto this same field (pending/accepted/
        // declined/in-progress/completed/cancelled) — so the type has to
        // cover both meanings even though only one applies in any given
        // response.
        status: z
            .enum(["draft", "published", "assigned", "pending", "accepted", "declined", "in-progress", "completed", "cancelled"])
            .optional(),

        date: z.string().min(1, "Date is required"),
        startTime: z.string().min(1, "Start time is required"),
        endTime: z.string().min(1, "End time is required"),
        minutes: z.number().int().min(0).optional(), // server-derived

        location: z.string().min(1, "Location is required"),
        address: z.string().default(""),
        coordinates: z
            .object({
                lat: z.number(),
                lng: z.number(),
            })
            .optional(),
        // Blank via register(..., { valueAsNumber: true }) reads as NaN, not
        // undefined — strip that here rather than at every registration site.
        geofenceRadiusMeters: z.preprocess(
            v => (typeof v === "number" && Number.isNaN(v) ? undefined : v),
            z.number().int().min(25).max(5000).optional()
        ),

        // ── Staffing ──────────────────────────────────────────────────────
        requiredWorkers: z.number().int().min(1, "At least one worker").default(1),

        // Workers may be empty — an unstaffed job is a legitimate open shift
        workers: z.array(workerSchema).default([]),

        // ── Money ─────────────────────────────────────────────────────────
        payRate: z.number().min(0, "Pay rate can't be negative").default(0),
        chargeType: z.enum(["hourly", "fixed"]).default("hourly"),
        chargeRate: z.number().min(0, "Charge rate can't be negative").default(0),
        chargeAmount: z.number().min(0, "Amount can't be negative").default(0),
        // Job.geofenceMode's own DB default is `null` ("inherit the company
        // setting" — see jobModel.ts), not just "absent" — an edit form
        // loading a real job needs to accept that, not only undefined.
        geofenceMode: z.enum(["off", "warn", "enforce"]).nullable().optional(),
        additional_notes: z.string().optional(),

        // ── Advanced options ─────────────────────────────────────────────
        supervisor: z.string().optional(),
        instructions: z.string().optional(),
        notes: z.string().optional(),
        // Optional worker-facing task list — see jobModel.ts's checklist field.
        checklist: z.array(checklistItemSchema).default([]),
        openToClaims: z.boolean().default(false),
        requiresApproval: z.boolean().default(true),
        autoAccept: z.boolean().default(false),
        // Same NaN-from-blank-input issue as geofenceRadiusMeters above.
        clockInGraceMinutes: z.preprocess(
            v => (typeof v === "number" && Number.isNaN(v) ? undefined : v),
            z.number().int().min(0).max(240).optional()
        ),
    })
    .refine(d => d.chargeType !== "fixed" || d.chargeAmount > 0, {
        message: "Enter a price for fixed-price jobs",
        path: ["chargeAmount"],
    })
    .refine(d => d.workers.length <= d.requiredWorkers, {
        message: "You've assigned more workers than this job needs",
        path: ["workers"],
    });

// Admin/manager/owner "Settings > Profile" — deliberately smaller than
// editProfileSchema below: email isn't editable from this page (kept
// read-only in the UI), and there's no gender field here.
export const adminProfileSchema = z.object({
    fullname: z
        .string()
        .trim()
        .min(1, "Full name is required"),

    phone: z
        .string()
        .trim()
        .optional(),
});

// Settings > Company — admin AND manager (see companyRouter.ts's /profile
// route; every other company-level mutation elsewhere is admin/owner-only,
// this one deliberately isn't). Mirrors the backend's companyProfileSchema
// (companyController.ts) field-for-field; website/registrationNumber allow
// an empty string so either can be cleared, not just set. Company size is
// NOT here — it reads as tied to the subscription plan, not something
// anyone should self-report, so the backend only ever exposes it read-only
// (COMPANY_PROFILE_READ_ONLY_EXTRA_FIELDS) and this schema can't submit it.
export const companyProfileSchema = z.object({
    name: z.string().trim().min(1, "Company name is required").max(200),
    businessType: z.enum(BUSINESS_TYPES),
    website: z.string().trim().max(300, "Keep it under 300 characters").optional().or(z.literal("")),
    registrationNumber: z.string().trim().max(100, "Keep it under 100 characters").optional().or(z.literal("")),
});

export const editProfileSchema = z.object({
    fullname: z
        .string()
        .min(1, "Full name is required"),

    email: z
        .string()
        .email("Invalid email address"),

    phone: z
        .string()
        .optional(),

    gender: z.union([
        z.enum(["Male", "Female", "Other", "Prefer not to say"]),
        z.literal(""),
    ]).optional().transform(v => v === "" ? undefined : v),
});

export const invoiceLineItemSchema = z.object({
    description: z
        .string()
        .min(1, "Description is required"),

    hours: z
        .number()
        .min(0, "Hours can't be negative"),

    rate: z
        .number()
        .min(0, "Rate can't be negative"),
});

export const invoiceSchema = z.object({
    _id: z
        .string()
        .optional(),

    invoiceNumber: z
        .string()
        .optional(),

    job: z
        .string()
        .min(1, "Job is required"),

    client: z
        .string()
        .min(1, "Client is required"),

    issueDate: z
        .string()
        .min(1, "Issue date is required"),

    dueDate: z
        .string()
        .min(1, "Due date is required"),

    lineItems: z
        .array(invoiceLineItemSchema)
        .min(1, "Add at least one line item"),

    notes: z
        .string()
        .optional(),

    status: z.enum([
        "draft",
        "sent",
        "paid",
        "overdue",
        "cancelled",
    ]).optional(),
});