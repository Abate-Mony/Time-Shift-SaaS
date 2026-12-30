import { queryClient } from "@/lib/queryClient";
import { isAxiosError } from "axios";
import toast from "react-hot-toast";
import customFetch from "./customFetch";
import type { AdminProfileForm, ClientBillingInfo, CompanyPlanId, CompanyPlanInfo, CompanyProfile, CompanyProfileForm, CreateJobForm, EarningsPeriod, EarningsResponse, EditProfileForm, EligibleWorkResponse, EventNotificationPreference, FileRef, Invoice, InvoiceAdjustmentInput, InvoiceCompanyInfo, InvoiceStatus, JobAttachment, ManagerContact, MyContactsResponse, NotificationEvent, NotificationPreferences, OvertimeItem, OvertimeStatus, PlanCatalogEntry, PlanCatalogResponse, TeamMate, TimesheetSummaryResponse, User, WorkerDocument, WorkLocation } from "./types";
import type {
    AccessLevel,
    AccountRestriction,
    RestrictionCapability,
    RestrictionReason,
    RestrictionRemedy,
} from "@/data/restrictionMockData";

import { getCurrentPosition } from "./getPosition";
import type { Billing } from "./constants/plant";
import type { InvoiceTemplate, InvoiceTemplateInput } from "./types/invoiceTemplate";
import type { Quote, QuoteFormInput } from "./types/quote";
import type { EmailSettings, EmailSettingsResponse, SendTestEmailResult } from "./types/emailSettings";
import type { ApiKeyInfo, CreateApiKeyResponse } from "./types/apiKey";
import type { PublicQuoteLinkInfo } from "./types/quoteLink";
import type { QuoteWorkflowResponse, QuoteWorkflowState } from "./types/quoteWorkflow";
import { withCustomPayRates } from "./workerPay";

// Shape of POST /ai/job-draft's response. Every field on `draft` is a
// best-effort guess the model made from a free-text prompt — nothing here
// is written to the database; CreateJob.tsx only uses it to prefill the
// normal wizard for the manager to review and submit themselves.
export type AIJobDraft = {
    title: string | null;
    description: string | null;
    clientName: string | null;
    // priority/chargeType/openToClaims/requiresApproval are never null on
    // the wire — the backend schema falls back to this app's own form
    // defaults ("medium"/"hourly"/false/true) rather than emitting null,
    // to stay under the structured-output API's nullable-field limit.
    priority: "low" | "medium" | "high" | "urgent";
    date: string | null;
    startTime: string | null;
    endTime: string | null;
    location: string | null;
    address: string | null;
    requiredWorkers: number | null;
    payRate: number | null;
    chargeType: "hourly" | "fixed";
    chargeRate: number | null;
    chargeAmount: number | null;
    instructions: string | null;
    notes: string | null;
    openToClaims: boolean;
    requiresApproval: boolean;
    assumptions: string[];
};

export type AIJobDraftResponse = {
    draft: AIJobDraft;
    matchedClient: { id: string; name: string } | null;
    unmatchedClientName: string | null;
};

export type ActiveAnnouncement = {
    id: string;
    message: string;
    severity: "info" | "warning" | "critical";
};

// GET /announcements/active — platform-admin-pushed messages (maintenance
// windows, incident notices) scoped to this company/plan. See
// AnnouncementBanner.tsx, the only consumer.
export const getActiveAnnouncements = async (): Promise<ActiveAnnouncement[]> => {
    const { data } = await customFetch.get<{ success: true; data: ActiveAnnouncement[] }>("/announcements/active");
    return data.data;
};

// POST /ai/job-draft — turns a free-text prompt into a structured job draft.
// AI-only, no side effects: nothing is saved until the manager reviews and
// submits it through the normal CreateJob wizard.
export const generateJobDraftAI = async (prompt: string): Promise<AIJobDraftResponse> => {
    const { data } = await customFetch.post<AIJobDraftResponse>("/ai/job-draft", { prompt });
    return data;
};

export type AIDashboardInsight = {
    severity: "info" | "warning" | "critical";
    title: string;
    detail: string;
};

export type AIDashboardInsightsResponse = {
    headline: string;
    insights: AIDashboardInsight[];
};

// GET /ai/dashboard-insights — manager-triggered only (never auto-runs on
// dashboard load, since each call is a real billed request). Re-derives its
// summary server-side from the same numbers the dashboard cards show.
export const getDashboardInsightsAI = async (): Promise<AIDashboardInsightsResponse> => {
    const { data } = await customFetch.get<AIDashboardInsightsResponse>("/ai/dashboard-insights");
    return data;
};

export type AIDataAssistantTurn = { role: "user" | "assistant"; content: string };

// POST /ai/data-assistant/chat — read-only Q&A over the company's own jobs/
// invoices/quotes/clients/workers (see the backend's dataAssistantTools.ts
// for the exact whitelisted fields; it never returns contact details, pay
// rates, or identifying documents). Stateless: the full recent history
// rides along on every call rather than being persisted server-side.
export const sendDataAssistantMessage = async (
    message: string,
    history: AIDataAssistantTurn[]
): Promise<{ reply: string }> => {
    const { data } = await customFetch.post<{ reply: string }>("/ai/data-assistant/chat", { message, history });
    return data;
};

// ── Worker documents ────────────────────────────────────────────────────
// Self-service — a worker uploads/removes their own documents (ID,
// right-to-work, certifications, ...). Entirely optional everywhere.

export const getMyDocuments = async (): Promise<WorkerDocument[]> => {
    const { data } = await customFetch.get<{ documents: WorkerDocument[] }>("/documents/me");
    return data.documents;
};

// ── Work Hub (contacts / team / locations) ──────────────────────────────
// All three stay reachable to any worker — just read-only directories
// scoped to their own company, no restriction gating applies.

// GET /workers/me/contacts — the company's active management team, for the
// worker-facing "Contact Manager" screen.
export const getMyContacts = async (): Promise<MyContactsResponse> => {
    const { data } = await customFetch.get<MyContactsResponse>("/workers/me/contacts");
    return data;
};

// GET /workers/me/team — teammates at the worker's company, for the Team
// Directory screen.
export const getMyTeam = async (): Promise<TeamMate[]> => {
    const { data } = await customFetch.get<{ teammates: TeamMate[] }>("/workers/me/team");
    return data.teammates;
};

// GET /workers/me/locations — distinct job sites the worker has been
// scheduled to, most recently worked first.
export const getMyLocations = async (): Promise<WorkLocation[]> => {
    const { data } = await customFetch.get<{ locations: WorkLocation[] }>("/workers/me/locations");
    return data.locations;
};

export const uploadMyDocument = async ({ name, file }: { name: string; file: File }): Promise<WorkerDocument[]> => {
    const formData = new FormData();
    formData.append("name", name);
    formData.append("document", file);
    const { data } = await customFetch.post<{ documents: WorkerDocument[] }>("/documents/me", formData);
    return data.documents;
};

export const deleteMyDocument = async (documentId: string): Promise<WorkerDocument[]> => {
    const { data } = await customFetch.delete<{ documents: WorkerDocument[] }>(`/documents/me/${documentId}`);
    return data.documents;
};

// Admin/manager view of one worker's documents.
export const getWorkerDocuments = async (workerId: string): Promise<{ documents: WorkerDocument[]; workerName: string }> => {
    const { data } = await customFetch.get<{ documents: WorkerDocument[]; workerName: string }>(
        `/documents/worker/${workerId}`
    );
    return data;
};

// ── Job attachment ──────────────────────────────────────────────────────
// Optional single file a manager attaches to a job (e.g. a photo of a door
// passcode) — uploaded separately from the JSON create/update payload since
// it needs multipart/form-data.

export const uploadJobAttachment = async ({ jobId, file }: { jobId: string; file: File }): Promise<JobAttachment> => {
    const formData = new FormData();
    formData.append("attachment", file);
    const { data } = await customFetch.post<{ attachment: JobAttachment }>(`/jobs/${jobId}/attachment`, formData);
    return data.attachment;
};

export const deleteJobAttachment = async (jobId: string): Promise<void> => {
    await customFetch.delete(`/jobs/${jobId}/attachment`);
};

// ── Profile photo ────────────────────────────────────────────────────────
// A personal account setting — any role can set their own. Invalidate the
// shared ["user"] query key after either call so the header/sidebar avatar
// (which reads the same cached user object) picks it up immediately.

export const uploadProfilePhoto = async (file: File): Promise<User> => {
    const formData = new FormData();
    formData.append("photo", file);
    const { data } = await customFetch.post<{ user: User }>("/users/current-user/photo", formData);
    return data.user;
};

export const deleteProfilePhoto = async (): Promise<User> => {
    const { data } = await customFetch.delete<{ user: User }>("/users/current-user/photo");
    return data.user;
};

// ── Company logo ─────────────────────────────────────────────────────────
// Admin-only — a company's logo is a shared, account-wide asset.

export const uploadCompanyLogo = async (file: File): Promise<FileRef> => {
    const formData = new FormData();
    formData.append("logo", file);
    const { data } = await customFetch.post<{ logo: FileRef }>("/companies/logo", formData);
    return data.logo;
};

export const deleteCompanyLogo = async (): Promise<void> => {
    await customFetch.delete("/companies/logo");
};

// ── Invoice templates ────────────────────────────────────────────────────
// Same pool the quote picker reads from too — see quoteModel.ts's comment
// on why templates aren't split per document type.

export const getInvoiceTemplates = async (): Promise<InvoiceTemplate[]> => {
    const { data } = await customFetch.get<{ templates: InvoiceTemplate[] }>("/invoice-templates");
    return data.templates;
};

export const setDefaultInvoiceTemplate = async (templateId: string | null): Promise<string | null> => {
    const { data } = await customFetch.patch<{ defaultInvoiceTemplate: string | null }>("/companies/invoice-template", { templateId });
    return data.defaultInvoiceTemplate;
};

// ── Custom template builder ──────────────────────────────────────────────
// Same "themed knobs" pool as the 10 system presets — never a freeform
// layout designer, see invoiceTemplateController.ts's comment.

export const createInvoiceTemplate = async (payload: InvoiceTemplateInput & { name: string }): Promise<InvoiceTemplate> => {
    const { data } = await customFetch.post<{ template: InvoiceTemplate }>("/invoice-templates", payload);
    return data.template;
};

export const updateInvoiceTemplate = async (id: string, payload: InvoiceTemplateInput): Promise<InvoiceTemplate> => {
    const { data } = await customFetch.patch<{ template: InvoiceTemplate }>(`/invoice-templates/${id}`, payload);
    return data.template;
};

export const deleteInvoiceTemplate = async (id: string): Promise<boolean> => {
    try {
        await customFetch.delete(`/invoice-templates/${id}`);
        toast.success("Template deleted");
        await queryClient.invalidateQueries({ queryKey: ["invoice-templates"] });
        return true;
    } catch (err) {
        toast.error(getApiErrorMessage(err));
        return false;
    }
};

// ── Email & Sending ──────────────────────────────────────────────────────
// Left throwing (not toast-wrapped) for get/update/connect/verify — the
// Email Settings page shows richer inline feedback (DNS record states,
// step errors) than a toast alone, so the caller decides how to surface a
// failure. remove/test are simple one-shot actions, so those keep the
// toast+boolean pattern used elsewhere in this file (cancelInvoice, etc).

export const getEmailSettings = async (): Promise<EmailSettingsResponse> => {
    const { data } = await customFetch.get<EmailSettingsResponse>("/companies/email-settings");
    return data;
};

export const updateEmailSettings = async (payload: {
    senderName?: string;
    replyToEmail?: string;
    senderLocalPart?: string;
}): Promise<EmailSettings> => {
    const { data } = await customFetch.patch<{ settings: EmailSettings }>("/companies/email-settings", payload);
    return data.settings;
};

export const connectEmailDomain = async (domain: string): Promise<EmailSettingsResponse> => {
    const { data } = await customFetch.post<EmailSettingsResponse>("/companies/email-domain", { domain });
    return data;
};

export const verifyEmailDomain = async (): Promise<EmailSettingsResponse> => {
    const { data } = await customFetch.post<EmailSettingsResponse>("/companies/email-domain/verify");
    return data;
};

export const removeEmailDomain = async (): Promise<boolean> => {
    try {
        await customFetch.delete("/companies/email-domain");
        toast.success("Sending domain removed — OnClockly emails will use the fallback address");
        await queryClient.invalidateQueries({ queryKey: ["email-settings"] });
        return true;
    } catch (err) {
        toast.error(getApiErrorMessage(err));
        return false;
    }
};

export const sendTestEmail = async (email: string): Promise<SendTestEmailResult | null> => {
    try {
        const { data } = await customFetch.post<SendTestEmailResult>("/companies/email-domain/test", { email });
        toast.success("Test email sent");
        return data;
    } catch (err) {
        toast.error(getApiErrorMessage(err));
        return null;
    }
};

// ── External API keys ────────────────────────────────────────────────────
// Company-issued credentials for external integrations (a booking website,
// etc.) — see the backend's routes/externalRouter.ts for what a key
// actually unlocks (read-only schedule/client lookups, and creating jobs
// that always land as a draft for a manager to review).

export const getApiKeys = async (): Promise<ApiKeyInfo[]> => {
    const { data } = await customFetch.get<{ apiKeys: ApiKeyInfo[] }>("/companies/api-keys");
    return data.apiKeys;
};

export const createApiKey = async (name: string): Promise<CreateApiKeyResponse | null> => {
    try {
        const { data } = await customFetch.post<CreateApiKeyResponse>("/companies/api-keys", { name });
        await queryClient.invalidateQueries({ queryKey: ["api-keys"] });
        return data;
    } catch (err) {
        toast.error(getApiErrorMessage(err));
        return null;
    }
};

export const revokeApiKey = async (id: string): Promise<boolean> => {
    try {
        await customFetch.delete(`/companies/api-keys/${id}`);
        toast.success("API key revoked");
        await queryClient.invalidateQueries({ queryKey: ["api-keys"] });
        return true;
    } catch (err) {
        toast.error(getApiErrorMessage(err));
        return false;
    }
};

// ── Public quote-request link ───────────────────────────────────────────
// The identifier a company shares publicly (quotes.onclockly.com/<slug>)
// for the unauthenticated quote-request wizard to resolve them by — see
// the backend's publicQuoteIntakeController.ts. Deliberately a separate,
// rotatable value from any API key (companies/api-keys above): this one
// only ever lets a visitor view the public form and submit a lead.

export const getPublicQuoteLink = async (): Promise<PublicQuoteLinkInfo> => {
    const { data } = await customFetch.get<PublicQuoteLinkInfo & { success: true }>("/companies/public-quote-link");
    return { slug: data.slug, url: data.url };
};

export const rotatePublicQuoteLink = async (): Promise<PublicQuoteLinkInfo | null> => {
    try {
        const { data } = await customFetch.post<PublicQuoteLinkInfo & { success: true }>("/companies/public-quote-link/rotate");
        await queryClient.invalidateQueries({ queryKey: ["public-quote-link"] });
        return { slug: data.slug, url: data.url };
    } catch (err) {
        toast.error(getApiErrorMessage(err));
        return null;
    }
};

// ── Quote Workflow ───────────────────────────────────────────────────────
// The admin-editable content behind the public quote-request wizard (see
// the backend's quoteWorkflowModel.ts / quoteWorkflowController.ts). Left
// throwing, not toast-wrapped — the builder page shows per-field Zod
// validation errors (e.g. "duplicate option values") inline/via its own
// toast, same reasoning as Email Settings above.

export const getQuoteWorkflow = async (): Promise<QuoteWorkflowResponse> => {
    const { data } = await customFetch.get<QuoteWorkflowResponse & { success: true }>("/companies/quote-workflow");
    return data;
};

export const saveQuoteWorkflowDraft = async (draft: QuoteWorkflowState): Promise<QuoteWorkflowState> => {
    const { data } = await customFetch.put<{ success: true; draft: QuoteWorkflowState }>("/companies/quote-workflow", draft);
    return data.draft;
};

export const publishQuoteWorkflow = async (): Promise<{ published: QuoteWorkflowState; publishedAt: string }> => {
    const { data } = await customFetch.post<{ success: true; published: QuoteWorkflowState; publishedAt: string }>("/companies/quote-workflow/publish");
    return { published: data.published, publishedAt: data.publishedAt };
};

// ── Quotes ────────────────────────────────────────────────────────────────

export const createQuote = async (payload: QuoteFormInput): Promise<Quote> => {
    const { data } = await customFetch.post<{ quote: Quote }>("/quotes", payload);
    return data.quote;
};

// Draft-only on the backend — the caller is responsible for only offering
// this while the quote is still a draft (see quoteController.ts's
// updateQuote).
export const updateQuote = async (quoteId: string, payload: Partial<QuoteFormInput>): Promise<Quote> => {
    const { data } = await customFetch.patch<{ quote: Quote }>(`/quotes/${quoteId}`, payload);
    return data.quote;
};

export const deleteQuote = async (quoteId: string): Promise<boolean> => {
    try {
        await customFetch.delete(`/quotes/${quoteId}`);
        toast.success("Quote deleted");
        await queryClient.invalidateQueries({ queryKey: ["quotes"] });
        return true;
    } catch (err) {
        toast.error(getApiErrorMessage(err));
        return false;
    }
};

// Emails the quote (PDF attached) to the client and flips draft -> sent —
// see quoteController.ts's sendQuoteHandler. Takes no body: send whatever
// is currently saved, so callers must persist edits (updateQuote) first.
// Covers both the first send and a resend (sent/viewed -> sent again with
// a rotated response link) — the backend now accepts either. templateId
// lets the send-time picker choose a look for this document; omitted, the
// backend reuses whatever's already resolved/locked.
export const sendQuote = async (quoteId: string, templateId?: string): Promise<boolean> => {
    try {
        await customFetch.post(`/quotes/${quoteId}/send`, templateId ? { template: templateId } : {});
        toast.success("Quote sent to client");
        await queryClient.invalidateQueries({ queryKey: ["quotes"] });
        await queryClient.invalidateQueries({ queryKey: ["quote", quoteId] });
        return true;
    } catch (err) {
        toast.error(getApiErrorMessage(err));
        return false;
    }
};

export const cancelQuote = async (quoteId: string, cancellationReason?: string): Promise<boolean> => {
    try {
        await customFetch.patch(`/quotes/${quoteId}/cancel`, { cancellationReason });
        toast.success("Quote cancelled");
        await queryClient.invalidateQueries({ queryKey: ["quotes"] });
        await queryClient.invalidateQueries({ queryKey: ["quote", quoteId] });
        return true;
    } catch (err) {
        toast.error(getApiErrorMessage(err));
        return false;
    }
};

// This app has no in-app account creation (a company admin provisions every
// worker account), so there's nothing to self-service delete here either —
// this sends a documented request to the company's admin(s), who can
// deactivate/remove the account from the web dashboard's Team page.
export const requestAccountDeletion = async (reason?: string): Promise<boolean> => {
    try {
        await customFetch.post("/workers/me/request-deletion", reason ? { reason } : {});
        toast.success("Your request has been sent to your company admin.");
        return true;
    } catch (err) {
        const message = isAxiosError(err)
            ? err.response?.data?.msg ?? err.response?.data?.message ?? "Something went wrong."
            : err instanceof Error
                ? err.message
                : "Something went wrong.";
        toast.error(message);
        return false;
    }
};

export const changeWorkerJobStaus = async (
    jobId: string,
    status: "accepted" | "declined" | "in-progress" | "completed" | "cancelled",
    opts?: { reason?: string; release?: boolean }
): Promise<{ success: boolean; message?: string }> => {
    try {
        // Only clock-in and clock-out are worth locating. Asking for GPS on
        // accept/decline is a permission prompt for no reason.
        const needsLocation = status === "in-progress" || status === "completed";
        const location = needsLocation ? await getCurrentPosition() : undefined;

        await customFetch.patch(`/workers/${jobId}/status`, {
            status,
            ...(location ? { location } : {}),
            ...(opts?.reason ? { reason: opts.reason } : {}),
            ...(opts?.release ? { release: true } : {}),
        });

        toast.success(opts?.release ? "Shift released back to open shifts" : "Job updated successfully");

        await queryClient.invalidateQueries({ queryKey: ["jobs"] })
        await queryClient.invalidateQueries({ queryKey: ["workforce-planning"] });
        await queryClient.invalidateQueries({ queryKey: ["job", jobId] });
        await queryClient.invalidateQueries({ queryKey: ["worker-stats"] });
        if (opts?.release) {
            await queryClient.invalidateQueries({ queryKey: ["open-shifts"] });
        }

        // The shift is over — clear the active job immediately rather than
        // waiting on a refetch, or the clock screen keeps showing a finished shift
        if (status === "completed" || status === "declined") {
            queryClient.setQueryData(["active-job"], { success: true, job: null });
        }
        await queryClient.invalidateQueries({ queryKey: ["active-job"] });

        return { success: true };
    } catch (err) {
        const message = isAxiosError(err)
            ? err.response?.data?.msg ?? err.response?.data?.message ?? "Something went wrong."
            : err instanceof Error
                ? err.message
                : "Something went wrong.";

        toast.error(message);
        return { success: false, message };
    }
};

// Check/uncheck one item on a job's checklist — shared across every worker
// assigned, not per-worker (see jobModel.ts's checklist field). No toast on
// success — this fires on every tap and a toast per checkbox would be noisy;
// the checkbox itself is the feedback.
export const toggleChecklistItem = async (jobId: string, itemId: string, done: boolean): Promise<boolean> => {
    try {
        await customFetch.patch(`/workers/${jobId}/checklist/${itemId}`, { done });
        await queryClient.invalidateQueries({ queryKey: ["job", jobId] });
        return true;
    } catch (err) {
        const message = isAxiosError(err)
            ? err.response?.data?.msg ?? err.response?.data?.message ?? "Something went wrong."
            : err instanceof Error
                ? err.message
                : "Something went wrong.";

        toast.error(message);
        return false;
    }
};

// Worker-facing — self-reports hours for a shift the backend's
// markMissedShifts cron already flagged as missed (never clocked in at
// all). Still needs a manager's approve/decline before any time lands on
// the assignment — see reviewMissedShiftRequest below, and timeshift-
// -mobile's own copy of these two functions.
export const requestMissedShiftReview = async (
    jobId: string,
    assignmentId: string,
    input: { startTime: string; endTime: string; reason: string; note?: string }
): Promise<boolean> => {
    try {
        await customFetch.post(`/workers/assignments/${assignmentId}/missed-shift-request`, input);
        toast.success("Review requested");
        await queryClient.invalidateQueries({ queryKey: ["job", jobId] });
        return true;
    } catch (err) {
        const message = isAxiosError(err)
            ? err.response?.data?.msg ?? err.response?.data?.message ?? "Something went wrong."
            : err instanceof Error
                ? err.message
                : "Something went wrong.";

        toast.error(message);
        return false;
    }
};

// Pulls back a pending request before a manager looks at it — goes back
// to "none" so the worker can resubmit, still bound by the original
// missedShiftReviewDeadline.
export const withdrawMissedShiftRequest = async (jobId: string, assignmentId: string): Promise<boolean> => {
    try {
        await customFetch.delete(`/workers/assignments/${assignmentId}/missed-shift-request`);
        toast.success("Request withdrawn");
        await queryClient.invalidateQueries({ queryKey: ["job", jobId] });
        return true;
    } catch (err) {
        const message = isAxiosError(err)
            ? err.response?.data?.msg ?? err.response?.data?.message ?? "Something went wrong."
            : err instanceof Error
                ? err.message
                : "Something went wrong.";

        toast.error(message);
        return false;
    }
};

// ── Shift-completion note & photos ───────────────────────────────────────
// Both operate on the assignment, not the job — reached from the "shift
// complete" summary screen after the job has already been marked completed
// (and the active-job cache cleared), so ClockScreenPage.tsx must hang onto
// the assignment id itself rather than reading it off the (by then null)
// active job.

export const saveAssignmentNote = async (assignmentId: string, note: string): Promise<boolean> => {
    try {
        await customFetch.patch(`/workers/assignments/${assignmentId}/note`, { note });
        return true;
    } catch (err) {
        const message = isAxiosError(err) ? err.response?.data?.msg ?? "Couldn't save your note." : "Couldn't save your note.";
        toast.error(message);
        return false;
    }
};

export const uploadAssignmentPhoto = async (assignmentId: string, file: File): Promise<FileRef[] | null> => {
    try {
        const formData = new FormData();
        formData.append("photo", file);
        const { data } = await customFetch.post<{ completionPhotos: FileRef[] }>(
            `/workers/assignments/${assignmentId}/photos`,
            formData
        );
        return data.completionPhotos;
    } catch (err) {
        const message = isAxiosError(err) ? err.response?.data?.msg ?? "Couldn't upload that photo." : "Couldn't upload that photo.";
        toast.error(message);
        return null;
    }
};

export const startWorkerBreak = async (jobId: string): Promise<boolean> => {
    try {
        const { data } = await customFetch.patch(`/workers/${jobId}/break/start`);

        toast.success(data?.message ?? "Break started.");

        await queryClient.invalidateQueries({ queryKey: ["active-job"] });
        return true;
    } catch (err) {
        const message =
            isAxiosError(err)
                ? err.response?.data?.msg ??
                err.response?.data?.message ??
                "Something went wrong."
                : err instanceof Error
                    ? err.message
                    : "Something went wrong.";

        toast.error(message);
        return false;
    }
};

export const endWorkerBreak = async (jobId: string): Promise<boolean> => {
    try {
        const { data } = await customFetch.patch(`/workers/${jobId}/break/end`);

        toast.success(data?.message ?? "Break ended.");

        await queryClient.invalidateQueries({ queryKey: ["active-job"] });
        return true;
    } catch (err) {
        const message =
            isAxiosError(err)
                ? err.response?.data?.msg ??
                err.response?.data?.message ??
                "Something went wrong."
                : err instanceof Error
                    ? err.message
                    : "Something went wrong.";

        toast.error(message);
        return false;
    }
};

export const claimOpenShift = async (jobId: string): Promise<boolean> => {
    try {
        const { data } = await customFetch.post(`/workers/open-shifts/${jobId}/claim`);

        toast.success(
            data?.needsApproval
                ? "Claim sent — your manager needs to approve it"
                : "Shift picked up successfully"
        );

        await queryClient.invalidateQueries({ queryKey: ["jobs"] })
        await queryClient.invalidateQueries({ queryKey: ["workforce-planning"] });
        await queryClient.invalidateQueries({ queryKey: ["open-shifts"] });
        return true;
    } catch (err) {
        // A restriction block (403) doesn't carry a `msg`/`message` field —
        // it carries the structured body from restrictionMiddleware, so it
        // needs its own branch or the toast would just say "Something went
        // wrong" for a worker who's actually restricted from claiming.
        const message =
            isAxiosError(err) && err.response?.data?.restricted
                ? err.response.data.message ?? "You're restricted from claiming shifts right now."
                : isAxiosError(err)
                    ? err.response?.data?.msg ??
                    err.response?.data?.message ??
                    "Something went wrong."
                    : err instanceof Error
                        ? err.message
                        : "Something went wrong.";

        toast.error(message);
        return false;
    }
};

export type OvertimeDecision = "approve" | "reject" | "adjust" | "correct_finish_time"

// Resolves a shift whose worked time overran its schedule by more than the
// company's threshold (see workerController.ts's clock-out handler), or
// corrects the recorded finish time itself on any assignment still awaiting
// review — only ever callable while the assignment's overtimeStatus is
// "pending". "approve" pays the full actual time, "reject" caps pay back to
// the scheduled amount, "adjust" sets a manager-chosen figure in between.
// "correct_finish_time" fixes checkedOutAt itself (and recomputes actual/
// overtime minutes from it) — neither the auto-close cron's buffer deadline
// nor a back-to-back discovery's provisional scheduled-end is ever verified
// fact, so this is what lets a manager fix the underlying timestamp, not
// just the pay figure.
export const reviewAssignmentOvertime = async (
    assignmentId: string,
    decision: OvertimeDecision,
    opts?: { approvedMinutes?: number; managerNotes?: string; checkedOutAt?: string }
): Promise<boolean> => {
    try {
        await customFetch.patch(`/workers/assignments/${assignmentId}/overtime`, { decision, ...opts });

        toast.success(
            decision === "approve" ? "Overtime approved" :
                decision === "reject" ? "Capped back to the scheduled time" :
                    decision === "correct_finish_time" ? "Finish time corrected" :
                        "Approved hours adjusted"
        );

        await queryClient.invalidateQueries({ queryKey: ["job"] });
        return true;
    } catch (err) {
        const message =
            isAxiosError(err)
                ? err.response?.data?.msg ??
                err.response?.data?.message ??
                "Something went wrong."
                : err instanceof Error
                    ? err.message
                    : "Something went wrong.";

        toast.error(message);
        return false;
    }
};

// Resolves the one open break on an assignment still awaiting review — see
// resolveAssignmentBreak on the backend. A worker can only ever have one
// open break at a time, so there's never more than one to resolve. Blocks
// reviewAssignmentOvertime's approve/reject/adjust (not correct_finish_time)
// until resolved.
export const resolveAssignmentBreak = async (
    assignmentId: string,
    opts: { endedAt?: string; cancelled?: boolean; managerNotes: string }
): Promise<boolean> => {
    try {
        await customFetch.patch(`/workers/assignments/${assignmentId}/resolve-break`, opts);
        toast.success("Break resolved");
        await queryClient.invalidateQueries({ queryKey: ["job"] });
        return true;
    } catch (err) {
        const message =
            isAxiosError(err)
                ? err.response?.data?.msg ??
                err.response?.data?.message ??
                "Something went wrong."
                : err instanceof Error
                    ? err.message
                    : "Something went wrong.";

        toast.error(message);
        return false;
    }
};

// Records hours worked directly for a shift with missing/wrong clock data —
// worker's phone died, forgot to clock in/out, etc. See
// manuallyAdjustAssignment on the backend: this sets the assignment to
// "completed" and synthesizes checkedInAt/checkedOutAt from the job's
// schedule (or preserves a real checkedInAt if one exists), so the result
// reads like a normal completed shift everywhere else in the app.
export const manuallyAdjustAssignment = async (
    assignmentId: string,
    hoursWorked: number,
    reason: string,
    workDate?: string
): Promise<boolean> => {
    try {
        await customFetch.patch(`/workers/assignments/${assignmentId}/manual-adjustment`, {
            hoursWorked,
            reason,
            workDate,
        });

        toast.success("Hours recorded.");

        await queryClient.invalidateQueries({ queryKey: ["job"] });
        return true;
    } catch (err) {
        const message =
            isAxiosError(err)
                ? err.response?.data?.msg ??
                err.response?.data?.message ??
                "Something went wrong."
                : err instanceof Error
                    ? err.message
                    : "Something went wrong.";

        toast.error(message);
        return false;
    }
};

// Sets or clears one worker's custom pay rate on an existing job, from the
// Time Logs card's own per-row action — no need to resend the whole roster
// through updateJob. `payRate: null` reverts the worker to the job's
// default rate. Only works while the assignment is still pending/accepted
// and the job isn't locked (see jobLock.ts) — the backend enforces the
// same rule independently either way.
export const updateAssignmentPayRate = async (
    assignmentId: string,
    payRate: number | null,
    reason?: string
): Promise<boolean> => {
    try {
        await customFetch.patch(`/workers/assignments/${assignmentId}/pay-rate`, {
            payRate,
            reason,
        });

        toast.success(payRate === null ? "Reverted to the default pay rate." : "Pay rate updated.");

        await queryClient.invalidateQueries({ queryKey: ["job"] });
        return true;
    } catch (err) {
        const message =
            isAxiosError(err)
                ? err.response?.data?.msg ??
                err.response?.data?.message ??
                "Something went wrong."
                : err instanceof Error
                    ? err.message
                    : "Something went wrong.";

        toast.error(message);
        return false;
    }
};

// Records that a scheduled worker never showed up at all — distinct from
// manuallyAdjustAssignment above (worker did the work, clock data's just
// missing/wrong). Reuses the assignment's existing "cancelled" status with
// cancellationType: "no_show" rather than a new status value.
export const markAssignmentNoShow = async (assignmentId: string, reason: string): Promise<boolean> => {
    try {
        await customFetch.patch(`/workers/assignments/${assignmentId}/no-show`, { reason });

        toast.success("Marked as no-show.");

        await queryClient.invalidateQueries({ queryKey: ["job"] });
        return true;
    } catch (err) {
        const message =
            isAxiosError(err)
                ? err.response?.data?.msg ??
                err.response?.data?.message ??
                "Something went wrong."
                : err instanceof Error
                    ? err.message
                    : "Something went wrong.";

        toast.error(message);
        return false;
    }
};

// Resolves a worker's self-reported missed-shift request (they never
// clocked in, markMissedShifts.ts flagged it, they requested review from
// the app) — only ever callable while missedShiftReviewStatus is
// "pending". "approve" synthesizes checkedInAt/checkedOutAt from the given
// (or originally-requested) times and completes the assignment, same
// shape as manuallyAdjustAssignment's result. "decline" leaves it open for
// the worker to resubmit until the original 48h deadline.
export const reviewMissedShiftRequest = async (
    assignmentId: string,
    decision: "approve" | "decline",
    opts?: { approvedStartTime?: string; approvedEndTime?: string; reviewNote?: string }
): Promise<boolean> => {
    try {
        await customFetch.patch(`/workers/assignments/${assignmentId}/missed-shift-request/review`, { decision, ...opts });

        toast.success(decision === "approve" ? "Hours approved" : "Request declined");

        await queryClient.invalidateQueries({ queryKey: ["job"] });
        return true;
    } catch (err) {
        const message =
            isAxiosError(err)
                ? err.response?.data?.msg ??
                err.response?.data?.message ??
                "Something went wrong."
                : err instanceof Error
                    ? err.message
                    : "Something went wrong.";

        toast.error(message);
        return false;
    }
};

export const reviewOpenShiftClaim = async (assignmentId: string, approve: boolean): Promise<boolean> => {
    try {
        await customFetch.patch(`/workers/assignments/${assignmentId}/claim-review`, { approve });

        toast.success(approve ? "Claim approved" : "Claim declined");

        await queryClient.invalidateQueries({ queryKey: ["job"] });
        return true;
    } catch (err) {
        const message =
            isAxiosError(err)
                ? err.response?.data?.msg ??
                err.response?.data?.message ??
                "Something went wrong."
                : err instanceof Error
                    ? err.message
                    : "Something went wrong.";

        toast.error(message);
        return false;
    }
};

export const updateInvoiceStatus = async (invoiceId: string, status: InvoiceStatus) => {
    try {
        await customFetch.patch(`/invoices/${invoiceId}/status`, { status });

        toast.success("Invoice updated successfully");

        await queryClient.invalidateQueries({
            queryKey: ["invoices"],
        });

        await queryClient.invalidateQueries({
            queryKey: ["invoice", invoiceId],
        });
    } catch (err) {
        const message =
            isAxiosError(err)
                ? err.response?.data?.msg ??
                err.response?.data?.message ??
                "Something went wrong."
                : err instanceof Error
                    ? err.message
                    : "Something went wrong.";

        toast.error(message);
    }
};

export const deleteInvoice = async (invoiceId: string): Promise<boolean> => {
    try {
        await customFetch.delete(`/invoices/${invoiceId}`);

        toast.success("Invoice deleted");

        await queryClient.invalidateQueries({ queryKey: ["invoices"] });
        return true;
    } catch (err) {
        const message =
            isAxiosError(err)
                ? err.response?.data?.msg ??
                err.response?.data?.message ??
                "Something went wrong."
                : err instanceof Error
                    ? err.message
                    : "Something went wrong.";

        toast.error(message);
        return false;
    }
};

export const sendInvoice = async (invoiceId: string, templateId?: string): Promise<boolean> => {
    try {
        await customFetch.post(`/invoices/${invoiceId}/send`, templateId ? { template: templateId } : {});

        toast.success("Invoice sent to client");

        await queryClient.invalidateQueries({ queryKey: ["invoices"] });
        await queryClient.invalidateQueries({ queryKey: ["invoice", invoiceId] });
        return true;
    } catch (err) {
        const message =
            isAxiosError(err)
                ? err.response?.data?.msg ??
                err.response?.data?.message ??
                "Something went wrong."
                : err instanceof Error
                    ? err.message
                    : "Something went wrong.";

        toast.error(message);
        return false;
    }
};

// GET /invoices/eligible-work?client=&start=&end= — powers the create-invoice
// picker. Backend recalculates everything server-side; this is read-only.
export const getEligibleWork = async ({
    client,
    start,
    end,
}: {
    client: string;
    start: string;
    end: string;
}): Promise<EligibleWorkResponse> => {
    const { data } = await customFetch.get<EligibleWorkResponse>("/invoices/eligible-work", {
        params: { client, start, end },
    });
    return data;
};

// GET /invoices/billing-info?client= — the client's billing cadence, the
// period currently open for it, and what the last invoice covered.
export const getClientBillingInfo = async (client: string): Promise<ClientBillingInfo> => {
    const { data } = await customFetch.get<ClientBillingInfo>("/invoices/billing-info", {
        params: { client },
    });
    return data;
};

// POST /invoices/draft — creates a draft from selected eligible-work items.
// The backend re-queries and recalculates from the ids alone; amounts are
// never sent from here.
export const createInvoiceDraft = async ({
    client,
    servicePeriod,
    jobIds,
    assignmentIds,
    adjustments,
    issueDate,
    dueDate,
    notes,
    purchaseOrderNumber,
}: {
    client: string;
    servicePeriod: { start: string; end: string };
    jobIds?: string[];
    assignmentIds?: string[];
    adjustments?: InvoiceAdjustmentInput[];
    issueDate?: string;
    dueDate?: string;
    notes?: string;
    purchaseOrderNumber?: string;
}): Promise<Invoice> => {
    const { data } = await customFetch.post("/invoices/draft", {
        client,
        servicePeriod,
        jobIds,
        assignmentIds,
        adjustments,
        issueDate,
        dueDate,
        notes,
        purchaseOrderNumber,
    });
    return data.invoice as Invoice;
};

export const markInvoicePaid = async (
    invoiceId: string,
    payload?: { amountPaid?: number; paymentReference?: string; paymentMethod?: string; paymentNotes?: string }
): Promise<boolean> => {
    try {
        await customFetch.patch(`/invoices/${invoiceId}/mark-paid`, payload ?? {});
        toast.success("Invoice marked as paid");
        await queryClient.invalidateQueries({ queryKey: ["invoices"] });
        await queryClient.invalidateQueries({ queryKey: ["invoice", invoiceId] });
        return true;
    } catch (err) {
        toast.error(getApiErrorMessage(err));
        return false;
    }
};

export const cancelInvoice = async (invoiceId: string, cancellationReason?: string): Promise<boolean> => {
    try {
        await customFetch.patch(`/invoices/${invoiceId}/cancel`, { cancellationReason });
        toast.success("Invoice cancelled");
        await queryClient.invalidateQueries({ queryKey: ["invoices"] });
        await queryClient.invalidateQueries({ queryKey: ["invoice", invoiceId] });
        return true;
    } catch (err) {
        toast.error(getApiErrorMessage(err));
        return false;
    }
};

export const updateWorkerProfile = async (profile: EditProfileForm): Promise<boolean> => {
    try {
        await customFetch.patch("/users/current-user", profile);

        toast.success("Profile updated successfully");

        await queryClient.invalidateQueries({
            queryKey: ["user"],
        });
        return true;
    } catch (err) {
        const message =
            isAxiosError(err)
                ? err.response?.data?.msg ??
                err.response?.data?.message ??
                "Something went wrong."
                : err instanceof Error
                    ? err.message
                    : "Something went wrong.";

        toast.error(message);
        return false;
    }
};

// Admin/manager/owner "Settings > Profile" — same endpoint as
// updateWorkerProfile, just a smaller payload (no email/gender; this page
// keeps email read-only on purpose).
export const updateAdminProfile = async (profile: AdminProfileForm): Promise<boolean> => {
    try {
        await customFetch.patch("/users/current-user", profile);

        toast.success("Profile updated");

        await queryClient.invalidateQueries({
            queryKey: ["user"],
        });
        return true;
    } catch (err) {
        toast.error(getApiErrorMessage(err));
        return false;
    }
};

// ── Company profile ──────────────────────────────────────────────────────
// Name/industry/size/website/registration number — admin AND manager (see
// companyRouter.ts's /profile route; distinct from the operational
// /companies/settings and the logo, both admin-only).
export const getCompanyProfile = async (): Promise<CompanyProfile> => {
    const { data } = await customFetch.get<{ profile: CompanyProfile }>("/companies/profile");
    return data.profile;
};

export const updateCompanyProfile = async (profile: CompanyProfileForm): Promise<boolean> => {
    try {
        await customFetch.patch("/companies/profile", profile);

        toast.success("Company profile updated");

        await queryClient.invalidateQueries({ queryKey: ["company-profile"] });
        // The sidebar/topbar read company.name off the session user object —
        // keep that in sync too so a renamed company shows up immediately.
        await queryClient.invalidateQueries({ queryKey: ["user"] });
        return true;
    } catch (err) {
        toast.error(getApiErrorMessage(err));
        return false;
    }
};

export type UpdateNotificationPreferencesPayload = {
    emailEnabled?: boolean;
    pushEnabled?: boolean;
    inAppEnabled?: boolean;

    events?: Partial<
        Record<
            NotificationEvent,
            Partial<EventNotificationPreference>
        >
    >;
};

export const updateNotificationPreferences = async (
    preferences: UpdateNotificationPreferencesPayload
) => {
    try {
        await customFetch.patch(
            "/notification-preferences/me",
            preferences
        );

        toast.success("Notification preferences saved");

        await queryClient.invalidateQueries({
            queryKey: ["user"],
        });
    } catch (err) {
        console.log(err)
        const message =
            isAxiosError(err)
                ? err.response?.data?.msg ??
                err.response?.data?.message ??
                "Something went wrong."
                : err instanceof Error
                    ? err.message
                    : "Something went wrong.";

        toast.error(message);

        throw err;
    }
};
export const duplicateJob = async (id: string) => {
    return await customFetch.post(`/jobs/duplicate-job/${id}`)
}

// PATCH /jobs/:id has no separate add/remove-worker endpoints — the backend
// diffs the `workers` array you send against the job's current assignments
// (anything missing gets marked removed, anything new gets inserted), so
// both "add" and "remove" are just this same call with a different array.
export const updateJobWorkers = async (
    jobId: string,
    workers: CreateJobForm["workers"],
    successMessage = "Workers updated"
): Promise<boolean> => {
    try {
        await customFetch.patch(`/jobs/${jobId}`, { workers: withCustomPayRates(workers) })

        toast.success(successMessage)

        await queryClient.invalidateQueries({ queryKey: ["job", jobId] })
        await queryClient.invalidateQueries({ queryKey: ["jobs"] })
        await queryClient.invalidateQueries({ queryKey: ["workforce-planning"] })
        return true
    } catch (err) {
        const message = isAxiosError(err)
            ? err.response?.data?.msg ?? err.response?.data?.message ?? "Something went wrong."
            : err instanceof Error
                ? err.message
                : "Something went wrong.";

        toast.error(message)
        return false
    }
}

// Append-only confirmation; no stale client-side roster can unassign a colleague.
export const addJobWorkers = async (jobId: string, workers: { email: string }[], automaticAllocation = false): Promise<boolean> => {
    try {
        await customFetch.patch(`/jobs/${jobId}/assign-workers`, { workers, automaticAllocation })
        toast.success(`${workers.length} worker${workers.length === 1 ? "" : "s"} added`)
        await Promise.all([
            queryClient.invalidateQueries({ queryKey: ["job", jobId] }),
            queryClient.invalidateQueries({ queryKey: ["jobs"] }),
            queryClient.invalidateQueries({ queryKey: ["workforce-planning"] }),
            queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] }),
        ])
        return true
    } catch (err) {
        toast.error(getApiErrorMessage(err))
        return false
    }
}

export type TimesheetPeriodType = "weekly" | "biweekly" | "monthly"

// Blob responses carry JSON error bodies as a Blob too (responseType is
// fixed per-request), so a failed request needs its body read back out as
// text before the usual err.response?.data?.msg extraction works.
const extractBlobErrorMessage = async (err: unknown): Promise<string> => {
    if (!isAxiosError(err)) return err instanceof Error ? err.message : "Something went wrong."

    const data = err.response?.data
    if (data instanceof Blob) {
        try {
            const parsed = JSON.parse(await data.text())
            return parsed?.msg ?? parsed?.message ?? "Something went wrong."
        } catch {
            return "Something went wrong."
        }
    }

    const responseData = data as { msg?: string; message?: string } | undefined
    return responseData?.msg ?? responseData?.message ?? "Something went wrong."
}

export const getNotificationPreferences =
    async () => {
        const { data } = await customFetch.get<{
            success: boolean;
            preferences: NotificationPreferences;
        }>(
            "/notification-preferences/me"
        );

        return data;
    };
export const getTimesheetSummary = async ({
    period,
    start,
    end,
}: {
    period: TimesheetPeriodType;
    start: string;
    end: string;
}) => {
    const { data } =
        await customFetch.get<{
            summary: TimesheetSummaryResponse
        }>(
            "/timesheets/",
            {
                params: {
                    period,
                    startDate: start,
                    endDate: end,
                },
            }
        );
    return data;
};

// Mirrors timeshift-mobile's own getMyEarnings call — same endpoint,
// same response shape (see utils/types.ts's EarningsResponse).
export const getMyEarnings = async ({
    period,
    offset,
}: {
    period: EarningsPeriod;
    offset: number;
}) => {
    const { data } = await customFetch.get<EarningsResponse>(
        "/workers/me/earnings",
        { params: { period, offset } }
    );
    return data;
};

// Mirrors timeshift-mobile's own getMyOvertime call — same endpoint, same
// response shape (see utils/types.ts's OvertimeItem).
export const getMyOvertime = async (status?: OvertimeStatus | "all") => {
    const { data } = await customFetch.get<{ items: OvertimeItem[] }>(
        "/workers/me/overtime",
        { params: status && status !== "all" ? { status } : undefined }
    );
    return data.items;
};

// Admin/manager viewing a specific worker's timesheet summary on-screen —
// mirrors getTimesheetSummary above, just against /timesheets/:id. start/end
// are optional here (unlike the worker's own version, this view has no
// period-paging UI) — omitted, the backend defaults to "the current period".
export const getWorkerTimesheet = async ({
    workerId,
    period,
    start,
    end,
}: {
    workerId: string;
    period: TimesheetPeriodType;
    start?: string;
    end?: string;
}) => {
    const { data } =
        await customFetch.get<{
            start: string;
            end: string;
            summary: TimesheetSummaryResponse
        }>(
            `/timesheets/${workerId}`,
            {
                params: {
                    period,
                    ...(start && end ? { startDate: start, endDate: end } : {}),
                },
            }
        );
    return data;
};

export const downloadTimesheet = async ({
    period,
    start,
    end,
}: {
    period: TimesheetPeriodType;
    start: string;
    end: string;
}): Promise<boolean> => {
    try {
        const response = await customFetch.get(
            "/timesheets/me/pdf",
            {
                params: {
                    period,
                    startDate: start,
                    endDate: end,
                },
                responseType: "blob",
            }
        );

        const blob = new Blob([response.data], { type: "application/pdf" });
        const url = window.URL.createObjectURL(blob);
        const link = document.createElement("a");

        link.href = url;
        link.download = `timesheet-${period}-${start}-${end}.pdf`;

        document.body.appendChild(link);
        link.click();
        link.remove();

        window.URL.revokeObjectURL(url);

        return true;
    } catch (err) {
        toast.error(await extractBlobErrorMessage(err));
        return false;
    }
};

// Admin/manager downloading a specific worker's timesheet — mirrors
// downloadTimesheet above, just against /timesheets/:id/pdf and a plain
// date range rather than the worker's own "period" picker.
export const downloadWorkerTimesheet = async ({
    workerId,
    start,
    end,
}: {
    workerId: string;
    start: string;
    end: string;
}): Promise<boolean> => {
    try {
        const response = await customFetch.get(
            `/timesheets/${workerId}/pdf`,
            {
                params: { startDate: start, endDate: end },
                responseType: "blob",
            }
        );

        const blob = new Blob([response.data], { type: "application/pdf" });
        const url = window.URL.createObjectURL(blob);
        const link = document.createElement("a");

        link.href = url;
        link.download = `timesheet-${workerId}-${start}-${end}.pdf`;

        document.body.appendChild(link);
        link.click();
        link.remove();

        window.URL.revokeObjectURL(url);

        return true;
    } catch (err) {
        toast.error(await extractBlobErrorMessage(err));
        return false;
    }
};
export const deleteJob = async (id: string) => {
    try {
        await customFetch.delete(`/jobs/${id}`)
        queryClient.invalidateQueries({ queryKey: ["jobs"] })
        queryClient.invalidateQueries({ queryKey: ["job",id] })
        toast.success("Job deleted successfully")
    } catch (e: any) {
        // Surfaces the server's specific reason (e.g. a worker already
        // clocked in) instead of a generic message, and rethrows so the
        // caller doesn't treat a blocked delete as success — see
        // JobDetailPage.tsx's delete button, which used to navigate away
        // regardless of whether this actually succeeded.
        toast.error(e?.response?.data?.msg ?? "Failed to delete job, try again later")
        throw e
    }
}

// ─────────────────────────────────────────────
// User restrictions ("suspend a user")
// ─────────────────────────────────────────────

const getApiErrorMessage = (err: unknown): string =>
    isAxiosError(err)
        ? err.response?.data?.msg ?? err.response?.data?.message ?? "Something went wrong."
        : err instanceof Error
            ? err.message
            : "Something went wrong.";

export interface CreateRestrictionPayload {
    user: string
    reason: RestrictionReason
    message: string
    internalNote?: string
    accessLevel: AccessLevel
    restrictions: RestrictionCapability[]
    remedy: RestrictionRemedy
    canAppeal: boolean
    expiresAt?: string
}

// POST /restrictions — admin/manager only. Throws on failure so the caller
// (the RestrictUserDialog flow) can keep its own dialog open and show why,
// rather than this function guessing what the caller should do next.
export const createRestriction = async (payload: CreateRestrictionPayload): Promise<AccountRestriction> => {
    try {
        const { data } = await customFetch.post<{ restriction: AccountRestriction }>("/restrictions", {
            ...payload,
            expiresAt: payload.expiresAt || undefined,
        })
        toast.success(`${payload.accessLevel === "none" ? "Account suspended" : "Restriction applied"}`)
        queryClient.invalidateQueries({ queryKey: ["restrictions"] })
        queryClient.invalidateQueries({ queryKey: ["team"] })
        return data.restriction
    } catch (err) {
        const message = getApiErrorMessage(err)
        toast.error(message)
        throw new Error(message)
    }
}

// GET /restrictions?status=active — admin/manager only. Used to merge each
// team member's current restriction (if any) into the Team list.
export const getActiveRestrictions = async (): Promise<AccountRestriction[]> => {
    const { data } = await customFetch.get<{ restrictions: (AccountRestriction & { user: { _id: string } })[] }>(
        "/restrictions",
        { params: { status: "active", limit: 200 } }
    )
    return data.restrictions
}

export const liftRestriction = async (restrictionId: string, liftReason?: string): Promise<boolean> => {
    try {
        await customFetch.patch(`/restrictions/${restrictionId}/lift`, { liftReason })
        toast.success("Restriction lifted")
        queryClient.invalidateQueries({ queryKey: ["restrictions"] })
        queryClient.invalidateQueries({ queryKey: ["team"] })
        return true
    } catch (err) {
        toast.error(getApiErrorMessage(err))
        return false
    }
}

export const setWorkerWeeklyHoursTarget = async (workerId: string, weeklyHoursTarget: number | null): Promise<boolean> => {
    try {
        await customFetch.patch(`/workers/${workerId}/weekly-hours-target`, { weeklyHoursTarget })
        await Promise.all([
            queryClient.invalidateQueries({ queryKey: ["worker-stats", workerId] }),
            queryClient.invalidateQueries({ queryKey: ["workforce-planning"] }),
            queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] }),
        ])
        toast.success("Weekly hours target updated")
        return true
    } catch (err) {
        toast.error(getApiErrorMessage(err))
        return false
    }
}

export const setWorkerAutoAccept = async (workerId: string, autoAcceptAssignments: boolean): Promise<boolean> => {
    try {
        const { data } = await customFetch.patch<{ acceptedExisting: number }>(`/workers/${workerId}/auto-accept`, { autoAcceptAssignments })
        if (autoAcceptAssignments) {
            toast.success(
                data.acceptedExisting > 0
                    ? `Auto-accept turned on — ${data.acceptedExisting} already-pending shift${data.acceptedExisting === 1 ? '' : 's'} accepted too`
                    : "Shifts will now auto-accept for this worker"
            )
        } else {
            toast.success("Auto-accept turned off")
        }
        queryClient.invalidateQueries({ queryKey: ["worker-stats", workerId] })
        return true
    } catch (err) {
        toast.error(getApiErrorMessage(err))
        return false
    }
}

export const respondToRestrictionAppeal = async (
    restrictionId: string,
    status: "accepted" | "rejected",
    response: string
): Promise<boolean> => {
    try {
        await customFetch.patch(`/restrictions/${restrictionId}/appeal`, { status, response })
        toast.success(status === "accepted" ? "Appeal approved" : "Appeal declined")
        queryClient.invalidateQueries({ queryKey: ["restrictions"] })
        queryClient.invalidateQueries({ queryKey: ["team"] })
        return true
    } catch (err) {
        toast.error(getApiErrorMessage(err))
        return false
    }
}

// GET /restrictions/me — any authenticated user. Never returns internalNote.
export const getMyRestriction = async (): Promise<AccountRestriction | null> => {
    const { data } = await customFetch.get<{ restriction: AccountRestriction | null }>("/restrictions/me")
    return data.restriction
}

// POST /restrictions/me/appeal — the restricted user themselves.
export const submitRestrictionAppeal = async (message: string): Promise<boolean> => {
    try {
        await customFetch.post("/restrictions/me/appeal", { message })
        toast.success("Appeal submitted")
        queryClient.invalidateQueries({ queryKey: ["my-restriction"] })
        return true
    } catch (err) {
        toast.error(getApiErrorMessage(err))
        return false
    }
}

// ─────────────────────────────────────────────
// Analytics
// ─────────────────────────────────────────────

export type AnalyticsRange = "7d" | "30d" | "90d" | "year"

export interface AnalyticsResponse {
    range: AnalyticsRange
    period: { start: string; end: string }
    kpis: {
        totalHours: { value: number; deltaPercent: number | null }
        jobsCompleted: { value: number; deltaPercent: number | null }
        activeWorkers: { value: number; deltaPercent: number | null }
        completionRate: { value: number | null; deltaPercent: number | null }
    }
    hoursTrend: { label: string; hours: number; priorHours: number }[]
    jobStatusBreakdown: { status: string; label: string; count: number }[]
    workerClockInActivity: { label: string; onTime: number; late: number; noShow: number }[]
    regularVsOvertime: { label: string; regular: number; overtime: number }[]
    topWorkers: { workerId: string; fullname: string; hours: number; jobs: number; completionRate: number }[]
    locationPerformance: { location: string; jobs: number; hours: number; completionRate: number }[]
    insights: { peakDay: string | null; avgShiftMinutes: number; overtimeRatePercent: number }
}

export const getAnalytics = async (range: AnalyticsRange): Promise<AnalyticsResponse> => {
    const { data } = await customFetch.get<AnalyticsResponse>("/analytics", { params: { range } })
    return data
}

// ─────────────────────────────────────────────
// Admin/manager dashboard
// ─────────────────────────────────────────────

export interface DashboardStatsJob {
    _id: string
    title: string
    location: string
    startTime: string
    endTime: string
    status: string
    priority?: string
    requiredWorkers?: number
}

export interface DashboardStatsActivity {
    _id: string
    type: string
    actor?: { _id: string; fullname: string } | null
    job?: { _id: string; title: string } | null
    createdAt: string
}

export interface DashboardStatsResponse {
    stats: {
        todaysJobs: { count: number; inProgress: number; deltaFromYesterday: number }
        workersActive: { active: number; total: number }
        hoursThisWeek: { total: number; target: number; targetSource?: "company_override" | "worker_targets" }
        jobsCompleted: { thisMonth: number; deltaPercent: number | null }
    }
    hoursByDay: { day: string; hours: number }[]
    workingNow: {
        assignmentId: string
        worker: { _id: string; fullname: string; profilePhoto?: FileRef | null } | null
        job: { _id: string; title: string; location: string; startTime: string; endTime: string } | null
        checkedInAt: string
    }[]
    todaysJobs: DashboardStatsJob[]
    recentActivity: DashboardStatsActivity[]
    attentionNeeded: { jobId: string; title: string } | null
    pendingOvertime: {
        count: number
        /** Every pending shift grouped per worker, most first (newer backends) */
        byWorker?: { workerId: string; workerName: string; shifts: number; overtimeMinutes: number }[]
        totalMinutes?: number
        items: {
            assignmentId: string
            jobId?: string
            jobTitle?: string
            workerName?: string
            overtimeMinutes?: number
        }[]
    }
}

export const getDashboardStats = async (): Promise<DashboardStatsResponse> => {
    const { data } = await customFetch.get<DashboardStatsResponse>("/users/dashboardstats")
    return data
}

// ─────────────────────────────────────────────
// Notifications
// ─────────────────────────────────────────────

export interface NotificationItem {
    _id: string
    type: string
    title: string
    body: string
    link: string | null
    isRead: boolean
    createdAt: string
    // "action": something waiting on the reader (a request, a review, a gap
    // to fill). "update": news. Set by the server; older servers omit it.
    category?: "action" | "update"
}

export interface NotificationsResponse {
    notifications: NotificationItem[]
    page: number
    totalPages: number
    total: number
    unreadCount: number
    // Unread "action" notifications only — what the bell's badge shows.
    actionUnreadCount?: number
}

export const getNotifications = async (page: number, category?: "action" | "update"): Promise<NotificationsResponse> => {
    const { data } = await customFetch.get<NotificationsResponse>("/notifications", { params: { page, limit: 20, ...(category && { category }) } })
    return data
}

export const markNotificationRead = async (id: string): Promise<void> => {
    await customFetch.patch(`/notifications/${id}/read`)
}

export const markAllNotificationsRead = async (): Promise<void> => {
    await customFetch.patch("/notifications/read-all")
}

// GET /companies/plans — the full pricing-page catalog (all four tiers).
// Replaces the old hand-maintained PLANS array in utils/constants/plant.ts,
// which had already drifted out of sync with the backend's real limits once.
export const getPlanCatalog = async (): Promise<PlanCatalogEntry[]> => {
    const { data } = await customFetch.get<PlanCatalogResponse>("/companies/plans")
    return data.plans
}

// GET /companies/plan — the company's actual plan and what it unlocks.
// Source of truth for the billing pages instead of the old hardcoded
// CURRENT_PLAN_ID mock.
export const getCompanyPlan = async (): Promise<CompanyPlanInfo> => {
    const { data } = await customFetch.get<CompanyPlanInfo>("/companies/plan")
    return data
}

// PATCH /companies/plan — only ever accepts "free" now that real billing
// exists (see the backend note on updateCompanyPlan); starter/professional
// go through createCheckoutSession below instead.
export const updateCompanyPlan = async (plan: CompanyPlanId): Promise<CompanyPlanId> => {
    const { data } = await customFetch.patch<{ plan: CompanyPlanId }>("/companies/plan", { plan })
    return data.plan
}

// POST /companies/plan/checkout-session — starts a real Stripe Checkout for
// a company with no active subscription yet. Returns a hosted Stripe URL;
// callers must do a real browser redirect (window.location.href), not
// react-router navigate — this URL is on stripe.com, not this app.
export const createCheckoutSession = async (plan: "starter" | "professional", billing: Billing): Promise<{ url: string }> => {
    const { data } = await customFetch.post<{ url: string }>("/companies/plan/checkout-session", { plan, billing })
    return data
}

// POST /companies/plan/portal-session — the entry point for cancelling,
// updating the card on file, and viewing invoices once already subscribed.
// Same real-redirect caveat as above.
export const createPortalSession = async (): Promise<{ url: string }> => {
    const { data } = await customFetch.post<{ url: string }>("/companies/plan/portal-session")
    return data
}