import { createContext, useContext } from "react"
import type { UseFormReturn } from "react-hook-form"
import type { RecurringState } from "@/components/RecurringJobSection"
import type { ComboboxClient } from "@/components/client/ClientCombobox"
import type { PastJob } from "@/utils/pastJobs"
import type { ComboboxSite } from "@/components/site/SiteCombobox"
import type { CreateJobForm, User } from "@/utils/types"

/** How the job is scheduled: a single date, hand-picked dates, or a repeat pattern. */
export type ScheduleMode = "one" | "multi" | "repeat"

/** A day in a "Several days" booking, with its effective times. */
export type ScheduleDay = { date: string; startTime: string; endTime: string; hours: number; task?: string }

export type SelectedWorker = {
  fullname: string
  email: string
  phone: string
  worker: string
}

/**
 * Context is used here purely to avoid drilling ~15 props through five step
 * components inside a single route. It is NOT a cross-page state store —
 * everything lives in one component tree, so there's nothing to lose on
 * navigation. Durable persistence is the draft record, not this.
 */
export interface CreateJobContextValue {
  form: UseFormReturn<any>

  users: User[]

  selectedWorkers: SelectedWorker[]
  toggleWorker: (email: string) => void
  addSuggestedWorkers: (workers: SelectedWorker[]) => void
  /** email → raw rate text for workers paid other than the default */
  workerPayRates: Record<string, string>
  /** Pass undefined to put the worker back on the default rate */
  setWorkerPayRate: (email: string, rate: string | undefined) => void
  workerOpen: boolean
  setWorkerOpen: (open: boolean) => void

  recurring: RecurringState
  setRecurring: (next: RecurringState) => void

  selectedClient: ComboboxClient | null
  handleClientSelect: (client: ComboboxClient | null) => void
  showApplyRate: boolean
  previousChargeRate: number | null
  applyClientRate: () => void
  keepCurrentRate: () => void

  // "site" = pick a reusable Site belonging to the selected client; "custom"
  // = the existing one-off address search. Sites are optional — a job never
  // requires one.
  locationMode: "site" | "custom"
  setLocationMode: (mode: "site" | "custom") => void
  selectedSite: ComboboxSite | null
  handleSiteSelect: (site: ComboboxSite | null) => void

  // Set once an accepted Quote's defaults have been applied (see
  // CreateJob.tsx's quote-prefill effect) — locks Client/Site/Billing type/
  // rate in JobDetailsStep and BillingStep so a Job created from a Quote
  // can't silently diverge from what the client actually accepted. The
  // backend enforces the same rule independently either way.
  lockedFromQuote: { quoteId: string; quoteNumber: string; quoteTitle: string } | null

  // Set once a client-portal booking request's details have been applied
  // (see CreateJob.tsx's booking-request-prefill effect) — unlike
  // lockedFromQuote, this doesn't lock anything: a request only ever
  // carries a client's loose preference (service/date/notes), never
  // commercial terms, so staff is expected to fill in and adjust
  // everything else normally. It's purely for the banner + the hidden
  // bookingRequestId field the backend uses to mark the request approved.
  lockedFromBookingRequest: { requestId: string; service: string } | null

  // ── "You've done a job here before" (PastJobCard) ──
  /** Kinds of job previously done for this client/location, most frequent first */
  pastJobs: PastJob[]
  /** True when the card should be offered (client + location chosen, nothing else filled the form) */
  pastJobsOffered: boolean
  /** Set once the manager chose "Use these details" — drives the green note and the Review line */
  pastFill: { title: string; lastDate: string } | null
  applyPastJob: (p: PastJob) => void
  undoPastJob: () => void
  /** "No thanks" was clicked for the current client + location */
  pastDismissed: boolean
  dismissPastJobs: () => void
  reopenPastJobs: () => void
  /** Whether a field still holds the value filled in from a past job (shown highlighted) */
  isPrefilled: (name: string) => boolean

  generateInvoice: boolean
  setGenerateInvoice: (on: boolean) => void
  invoiceDueDate: string
  setInvoiceDueDate: (date: string) => void
  invoiceRates: Record<string, number>
  setInvoiceRates: React.Dispatch<React.SetStateAction<Record<string, number>>>
  invoiceLineItems: { description: string; hours: number; rate: number }[]

  // ── When ("Several days" booking) ──
  scheduleMode: ScheduleMode
  setScheduleMode: (mode: ScheduleMode) => void
  /** date (YYYY-MM-DD) → per-day time overrides and task; keys are the picked days */
  multiDays: Record<string, { startTime?: string; endTime?: string; task?: string }>
  setMultiDays: React.Dispatch<React.SetStateAction<Record<string, { startTime?: string; endTime?: string; task?: string }>>>
  perDayTimes: boolean
  setPerDayTimes: (on: boolean) => void
  /** "Different tasks on some days" — each picked day can have its own task */
  perDayTasks: boolean
  setPerDayTasks: (on: boolean) => void
  /** Picked days with their effective times, sorted — empty unless mode is "multi" */
  scheduleDays: ScheduleDay[]
  /** Why "Several days" can't be used here (quote / booking request), or null */
  multiDayBlockedReason: string | null

  // Derived
  shiftHours: number
  /** Shift hours across every day (= shiftHours unless booking several days) */
  totalHours: number
  totalCost: number
  totalCharge: number
  margin: number

  goToStep: (step: number) => void
}

const CreateJobContext = createContext<CreateJobContextValue | null>(null)

export const CreateJobProvider = CreateJobContext.Provider

export function useCreateJob() {
  const ctx = useContext(CreateJobContext)
  if (!ctx) throw new Error("useCreateJob must be used inside CreateJobProvider")
  return ctx
}
