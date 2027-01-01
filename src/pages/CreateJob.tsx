import { siteDetailQuery } from '@/utils/sites'
import { clientDetailQuery } from '@/utils/clients'
import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { useForm } from "react-hook-form"
import { zodResolver } from "@hookform/resolvers/zod"
import { useQuery } from "@tanstack/react-query"
import { AnimatePresence, motion } from "framer-motion"
import { isAxiosError } from "axios"
import { AlertTriangle, CalendarCheck, ChevronLeft, FileText, Loader2, Sparkles } from "lucide-react"
import toast from "react-hot-toast"
import dayjs from "dayjs"
import {
  Form,
  redirect,
  useBlocker,
  useLoaderData,
  useNavigate,
  useNavigation,
  useSearchParams,
  useSubmit,
  type ActionFunctionArgs,
  type BlockerFunction,
  type Params,
} from "react-router"

import customFetch from "@/utils/customFetch"
import { createJobSchema } from "@/utils/schemas"
import type { User } from "@/utils/types"
import type { ComboboxClient } from "@/components/client/ClientCombobox"
import type { ComboboxSite } from "@/components/site/SiteCombobox"
import { defaultRecurring, type RecurringState } from "@/components/RecurringJobSection"

import { CreateJobProvider, type ScheduleDay, type ScheduleMode, type SelectedWorker } from "@/components/create-job/CreateJobContext"
import { Button } from "@/components/ui/button"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { AIJobDraftDialog } from "@/components/create-job/AIJobDraftDialog"
import { JobAttachmentField } from "@/components/create-job/JobAttachmentField"
import type { AIJobDraftResponse } from "@/utils/api-request-functions"
import { CreateJobStepper } from "@/components/create-job/CreateJobStepper"
import { CreateJobHiddenFields } from "@/components/create-job/CreateJobHiddenFields"
import { singleQuote } from "@/pages/CreateQuote"
import { singleBookingRequest } from "@/utils/bookingRequests"
import { companySettingsQuery } from "@/pages/Settings"
import { WizardFooter } from "@/components/create-job/WizardFooter"
import { JobDetailsStep } from "@/components/create-job/steps/JobDetailsStep"
import { ScheduleStaffingStep } from "@/components/create-job/steps/ScheduleStaffingStep"
import { BillingStep } from "@/components/create-job/steps/BillingStep"
import { PoliciesStep } from "@/components/create-job/steps/PoliciesStep"
import { ReviewStep } from "@/components/create-job/steps/ReviewStep"
import {
  ALL_FIELDS,
  DRAFT_REQUIRED_FIELDS,
  FIELD_STEP_MAP,
  STEP_FIELDS,
  TOTAL_STEPS,
  shiftHoursFrom,
} from "@/components/create-job/wizardConfig"
import { clearAutosavedDraft } from "@/components/create-job/useDraftAutosave"
import { parseRateInput } from "@/utils/workerPay"
import { TemplatePicker } from "@/components/job-templates/TemplatePicker"
import { filledFieldLabels, jobTemplatesQuery, markTemplateUsed, type JobTemplate } from "@/utils/jobTemplates"
import { pastJobsQuery, type PastJob } from "@/utils/pastJobs"

// ─────────────────────────────────────────────────────────────
// Data
// ─────────────────────────────────────────────────────────────

const workersQuery = (params: Params) => ({
  queryKey: [
    "workers",
    {
      search: params.search ?? "",
      status: params.status ?? "all",
      sort: params.sort ?? "asc",
      page: params.page ?? 1,
      role: "worker",
    },
  ],
  queryFn: async () => {
    const { data } = await customFetch.get<any>("/users/users", {
      params: { ...params, role: "worker" },
    })
    return data
  },
})

// ─────────────────────────────────────────────────────────────
// Action — unchanged payload contract
// ─────────────────────────────────────────────────────────────

export const action = async ({ request }: ActionFunctionArgs) => {
  const formData = await request.formData()
  const raw = Object.fromEntries(formData) as Record<string, string>

  const payload: Record<string, unknown> = { ...raw }

  // Invoice fields are handled separately below — not job fields
  delete payload.generateInvoice
  delete payload.invoiceDueDate
  delete payload.invoiceLineItems
  // Which template (if any) filled the form — counted after the job saves.
  const fromTemplate = raw.fromTemplate
  delete payload.fromTemplate

  // The attachment is a File, not JSON-serialisable — uploaded separately
  // below, after the job (and its id) exist. An untouched file input still
  // submits an empty File (name "", size 0), so only a real selection counts.
  const attachmentFile = formData.get("attachment")
  delete payload.attachment

  // FormData is all strings — restore the real types
  payload.isRecurring = raw.isRecurring === "true"
  payload.openToClaims = raw.openToClaims === "true"
  payload.requiresApproval = raw.requiresApproval === "true"
  payload.autoAccept = raw.autoAccept === "true"

  const numeric = [
    "interval",
    "payRate",
    "chargeRate",
    "chargeAmount",
    "requiredWorkers",
    "geofenceRadiusMeters",
    "clockInGraceMinutes",
  ]
  numeric.forEach(key => {
    if (raw[key]) payload[key] = Number(raw[key])
    else delete payload[key]
  })

  // "Several days": only sent when that mode is on (CreateJobHiddenFields)
  const json = ["daysOfWeek", "coordinates", "schedule"]
  json.forEach(key => {
    if (raw[key]) {
      try {
        payload[key] = JSON.parse(raw[key])
      } catch {
        delete payload[key]
      }
    } else {
      delete payload[key]
    }
  })

  if (!raw.endDate) delete payload.endDate
  if (!raw.frequency) delete payload.frequency
  if (!raw.client) delete payload.client
  if (!raw.site) delete payload.site
  if (!raw.supervisor) delete payload.supervisor
  if (!raw.geofenceMode) delete payload.geofenceMode

  try {
    const { data } = await customFetch.post("/jobs", payload)
    const jobId = data?.job?._id ?? data?.templateJob?._id ?? data?._id
    if (fromTemplate) markTemplateUsed(fromTemplate)

    if (raw.status !== "draft" && raw.sourceQuote && data?.job?._id) {
      toast.success(`Job created from ${raw.sourceQuoteNumber || "quote"}`)
    } else if ((data?.createdCount ?? 0) > 1) {
      toast.success(`${data.createdCount} jobs created — one for each day`)
    } else {
      toast.success(
        raw.status === "draft" ? "Draft saved" : "Job created successfully!"
      )
    }

    if (attachmentFile instanceof File && attachmentFile.size > 0) {
      try {
        const jobId = data?.job?._id ?? data?.templateJob?._id ?? data?._id
        const attachmentData = new FormData()
        attachmentData.append("attachment", attachmentFile)
        await customFetch.post(`/jobs/${jobId}/attachment`, attachmentData)
      } catch {
        toast.error(
          "Job created, but the attachment could not be uploaded. You can add it from the job page."
        )
      }
    }

    if (raw.generateInvoice === "true" && raw.invoiceLineItems) {
      try {
        const lineItems = JSON.parse(raw.invoiceLineItems)
        const jobId = data?.job?._id ?? data?.templateJob?._id ?? data?._id
        await customFetch.post("/invoices", {
          job: jobId,
          client: raw.client,
          issueDate: dayjs().format("YYYY-MM-DD"),
          dueDate: raw.invoiceDueDate,
          lineItems,
          status: "draft",
        })
        toast.success("Draft invoice created")
      } catch {
        toast.error(
          "Job created, but the invoice could not be generated. You can create it from the job page."
        )
      }
    }

    // A quote-sourced, real (non-template) job goes straight to its own
    // page — same "traceability" reasoning the Source-quote link on Job
    // Detail exists for. Every other path keeps the existing behaviour.
    if (raw.sourceQuote && data?.job?._id) {
      return redirect(`/jobs/${data.job._id}`)
    }
    return redirect("/jobs")
  } catch (err) {
    let errorM
    if (isAxiosError(err)) {
      errorM = err.response?.data?.msg ?? err.response?.data ?? null
    }
    errorM = errorM ?? (err instanceof Error ? err.message : "Something went wrong")
    toast.error(errorM, { position: "bottom-center" })
    return errorM
  }
}

// ─────────────────────────────────────────────────────────────
// Page
// ─────────────────────────────────────────────────────────────

/** Why a "Several days" selection can't be submitted yet, or null. */
function multiDayProblem(days: ScheduleDay[]): string | null {
  if (days.length === 0) return "Pick at least one day on the calendar."
  const bad = days.find(d => !d.startTime || !d.endTime || d.startTime === d.endTime)
  if (bad) return `Set a start and finish time for ${dayjs(bad.date).format("ddd D MMM")}.`
  if (days.length > 60) return "You can book at most 60 days at once."
  return null
}

export function CreateJob() {
  const navigate = useNavigate()
  const navigation = useNavigation()
  const submit = useSubmit()
  const formRef = useRef<HTMLFormElement>(null)

  // The step lives in the URL, so a refresh keeps you where you were and the
  // browser Back button steps backward rather than leaving the form.
  const [searchParams, setSearchParams] = useSearchParams()
  const currentStep = Math.min(
    Math.max(Number(searchParams.get("step")) || 1, 1),
    TOTAL_STEPS
  )
  const [furthestStep, setFurthestStep] = useState(currentStep)
  const [dir, setDir] = useState(1)
  const [submittingAs, setSubmittingAs] = useState<"draft" | "published" | null>(null)
  const submitGuardRef = useRef(false)

  const isFormSubmitting =
    navigation.state === "submitting" || navigation.state === "loading"

  const { searchValues } = useLoaderData() as any
  const { users = [] } = (useQuery(workersQuery(searchValues)).data ?? {}) as { users: User[] }

  // ── Local (non-RHF) state ─────────────────────────────────
  const [selectedWorkers, setSelectedWorkers] = useState<SelectedWorker[]>([])
  // email → raw rate text, for workers paid something other than the
  // default pay rate. Kept apart from selectedWorkers (which RHF validates
  // against workerSchema) so a half-typed rate never blocks the form.
  const [workerPayRates, setWorkerPayRates] = useState<Record<string, string>>({})
  const setWorkerPayRate = (email: string, rate: string | undefined) =>
    setWorkerPayRates(prev => {
      const next = { ...prev }
      if (rate === undefined) delete next[email]
      else next[email] = rate
      return next
    })
  const [workerOpen, setWorkerOpen] = useState(false)
  // ?recurring=true (e.g. a "New recurring job" link) opens straight into
  // the repeat schedule — seeded into the initial state so it's correct on
  // the very first render, rather than flashing "one day" and correcting
  // itself a tick later via an effect.
  const [recurring, setRecurring] = useState<RecurringState>(() => ({
    ...defaultRecurring(),
    enabled: searchParams.get("recurring") === "true",
  }))
  // "Several days": hand-picked dates, one job per day. "repeat" is the
  // recurring schedule above (recurring.enabled), so it's derived from that.
  const [multiMode, setMultiMode] = useState(false)
  const [multiDays, setMultiDays] = useState<Record<string, { startTime?: string; endTime?: string; task?: string }>>({})
  const [perDayTimes, setPerDayTimes] = useState(false)
  const [perDayTasks, setPerDayTasks] = useState(false)
  const [selectedClient, setSelectedClient] = useState<ComboboxClient | null>(null)
  const [showApplyRate, setShowApplyRate] = useState(false)
  const [previousChargeRate, setPreviousChargeRate] = useState<number | null>(null)
  const [generateInvoice, setGenerateInvoice] = useState(false)
  const [invoiceDueDate, setInvoiceDueDate] = useState(() =>
    dayjs().add(14, "day").format("YYYY-MM-DD")
  )
  const [invoiceRates, setInvoiceRates] = useState<Record<string, number>>({})
  const [aiAssumptions, setAiAssumptions] = useState<string[]>([])
  const [locationMode, setLocationMode] = useState<"site" | "custom">("custom")
  const [selectedSite, setSelectedSite] = useState<ComboboxSite | null>(null)
  // Site shortcut: resolve both records through the existing tenant-scoped API.
  const linkedSiteId = searchParams.get("siteId")
  const linkedSiteQuery = useQuery({ ...siteDetailQuery(linkedSiteId ?? ""), enabled: !!linkedSiteId })
  const linkedSite = linkedSiteQuery.data?.site
  const linkedClientId = typeof linkedSite?.client === "string" ? linkedSite.client : linkedSite?.client?._id
  const linkedClientQuery = useQuery({ ...clientDetailQuery(linkedClientId ?? ""), enabled: !!linkedSiteId && !!linkedClientId })
  const prefilledSiteRef = useRef(false)


  // ── Accepted-quote prefill ──────────────────────────────────
  // /create-job?quote=<id> — reuses CreateQuote.tsx's own authenticated
  // GET /quotes/:id query rather than a bespoke conversion endpoint (the
  // Quote is tenant-scoped there already). The quote id survives a
  // refresh via the URL, never navigation state — see CreateJob's own
  // "must remain refresh-safe" requirement.
  const quoteId = searchParams.get("quote")
  const { data: quoteData, isLoading: quoteLoading, isError: quoteLoadError } = useQuery({
    ...singleQuote(quoteId ?? ""),
    enabled: !!quoteId,
  })
  const sourceQuoteDoc = quoteData?.quote
  const [lockedFromQuote, setLockedFromQuote] = useState<{ quoteId: string; quoteNumber: string; quoteTitle: string } | null>(null)
  const appliedQuoteRef = useRef(false)

  // ── Booking-request prefill ───────────────────────────────
  // /create-job?bookingRequest=<id> — same refresh-safe query-param
  // mechanism as the quote prefill above, cloned rather than reusing
  // sourceQuoteDoc's shape: a booking request only ever carries a loose
  // preference (service/date/notes), never commercial terms, so nothing
  // here locks billing/charge fields the way the quote prefill does.
  const bookingRequestId = searchParams.get("bookingRequest")
  const { data: bookingRequestData, isLoading: bookingRequestLoading, isError: bookingRequestLoadError } = useQuery({
    ...singleBookingRequest(bookingRequestId ?? ""),
    enabled: !!bookingRequestId,
  })
  const sourceBookingRequest = bookingRequestData
  const [lockedFromBookingRequest, setLockedFromBookingRequest] = useState<{ requestId: string; service: string } | null>(null)
  const appliedBookingRequestRef = useRef(false)

  // ── Default pay rate prefill ──────────────────────────────
  // Settings.tsx's "Default pay rate" company setting — reuses its query
  // rather than a bespoke fetch. Applied once payRate is still exactly its
  // untouched 0 default, so it never clobbers a rate the admin already
  // typed, a quote's terms, or an AI draft's suggestion.
  const { data: companySettingsData } = useQuery(companySettingsQuery)
  const appliedDefaultPayRateRef = useRef(false)

  const form = useForm({
    resolver: zodResolver(createJobSchema),
    defaultValues: {
      title: "",
      description: "",
      client: "",
      priority: "medium",
      date: "",
      startTime: "",
      endTime: "",
      workers: [],
      location: "",
      address: "",
      coordinates: undefined,
      payRate: 0,
      chargeRate: 0,
      chargeAmount: 0,
      chargeType: "hourly",
      requiredWorkers: 1,
      geofenceMode: undefined,
      geofenceRadiusMeters: 150,
      supervisor: undefined,
      instructions: "",
      notes: "",
      openToClaims: false,
      requiresApproval: true,
      autoAccept: false,
      clockInGraceMinutes: undefined,
    },
    mode: "onSubmit",
    reValidateMode: "onChange",
  })

  const { watch, setValue, trigger, getValues } = form

  const startTime = watch("startTime")
  const endTime = watch("endTime")
  const payRate = watch("payRate") ?? 0
  const chargeRate = watch("chargeRate") ?? 0
  const chargeAmount = watch("chargeAmount") ?? 0
  const chargeType = watch("chargeType") ?? "hourly"
  // valueAsNumber gives NaN (not undefined) while the field is emptied
  // mid-edit — `?? 1` doesn't catch that, so totalCost/totalCharge below
  // would briefly go NaN too without this check.
  const requiredWorkersRaw = watch("requiredWorkers")
  const requiredWorkers = typeof requiredWorkersRaw === "number" && Number.isFinite(requiredWorkersRaw) ? requiredWorkersRaw : 1

  const shiftHours = shiftHoursFrom(startTime, endTime)

  // ── When: one day / several days / repeats ──────────────────
  const multiDayBlockedReason = lockedFromQuote
    ? "Jobs created from a quote are booked one day at a time."
    : lockedFromBookingRequest
      ? "A booking request is for a single day."
      : null
  const scheduleMode: ScheduleMode = recurring.enabled ? "repeat" : multiMode && !multiDayBlockedReason ? "multi" : "one"
  const setScheduleMode = (mode: ScheduleMode) => {
    setMultiMode(mode === "multi")
    if (recurring.enabled !== (mode === "repeat")) setRecurring({ ...recurring, enabled: mode === "repeat" })
  }
  const scheduleDays: ScheduleDay[] = useMemo(() => {
    if (scheduleMode !== "multi") return []
    return Object.keys(multiDays)
      .sort()
      .map(date => {
        const own = perDayTimes ? multiDays[date] : {}
        const s = own?.startTime || startTime
        const e = own?.endTime || endTime
        const task = perDayTasks ? multiDays[date]?.task?.trim() || undefined : undefined
        return { date, startTime: s, endTime: e, hours: shiftHoursFrom(s, e), task }
      })
  }, [scheduleMode, multiDays, perDayTimes, perDayTasks, startTime, endTime])
  const dayCount = scheduleMode === "multi" ? scheduleDays.length : 1
  const totalHours = scheduleMode === "multi" ? scheduleDays.reduce((sum, d) => sum + d.hours, 0) : shiftHours

  // The form's single `date` follows the first picked day, so the rest of
  // the wizard (validation, recurring summary, quotes) keeps working.
  const firstPickedDay = scheduleDays[0]?.date
  useEffect(() => {
    if (scheduleMode === "multi" && firstPickedDay && form.getValues("date") !== firstPickedDay) {
      form.setValue("date", firstPickedDay, { shouldValidate: !!form.formState.errors.date })
    }
  }, [scheduleMode, firstPickedDay, form])
  // Budgeted cost for the job as staffed, not just whoever's been assigned
  // so far — selectedWorkers.length would under-cost a job that still has
  // open slots (e.g. 1 of 5 required workers picked mid-wizard).
  // Each assigned worker at their own rate (if set), open slots at the default.
  const assignedPay = selectedWorkers.reduce(
    (sum, w) => sum + (parseRateInput(workerPayRates[w.email]) ?? payRate),
    0
  )
  const openSlots = Math.max(Math.max(requiredWorkers, 1) - selectedWorkers.length, 0)
  const totalCost = (assignedPay + openSlots * payRate) * totalHours
  // Mirrors totalCost's scaling — chargeRate bills per worker just like
  // payRate (see invoiceLineItems below, which gives each selected worker
  // their own chargeRate × hours line), so an open shift staffed for several
  // workers should price out as several workers' worth of billing, not one.
  // A fixed price is per job — so per day when booking several days.
  const totalCharge = chargeType === "fixed" ? chargeAmount * dayCount : chargeRate * totalHours * Math.max(requiredWorkers, 1)
  const margin = totalCharge - totalCost

  const invoiceLineItems = useMemo(
    () =>
      selectedWorkers.map(w => ({
        description: w.fullname,
        hours: shiftHours,
        rate: invoiceRates[w.email] ?? chargeRate,
      })),
    [selectedWorkers, shiftHours, invoiceRates, chargeRate]
  )

  // ── Navigation ─────────────────────────────────────────────

  const goToStep = (step: number) => {
    setDir(step > currentStep ? 1 : -1)
    setFurthestStep(f => Math.max(f, step))
    setSearchParams(
      prev => {
        prev.set("step", String(step))
        return prev
      },
      { replace: false }
    )
    window.scrollTo({ top: 0, behavior: "smooth" })
  }

  const goNext = async () => {
    // Checked first: with no days picked the hidden `date` field is empty,
    // and its error has no visible input to point at in this mode.
    if (currentStep === 2 && scheduleMode === "multi") {
      const problem = multiDayProblem(scheduleDays)
      if (problem) {
        toast.error(problem)
        return
      }
    }
    const fields = STEP_FIELDS[currentStep] ?? []
    const valid = fields.length ? await trigger(fields as any) : true
    if (!valid) {
      toast.error("Please fix the highlighted fields before continuing.")
      return
    }
    goToStep(Math.min(currentStep + 1, TOTAL_STEPS))
  }

  const goBack = () => goToStep(Math.max(currentStep - 1, 1))

  // ── Submission ─────────────────────────────────────────────

  /**
   * Submits programmatically rather than letting <Form> handle it.
   *
   * The previous version did `await handleSubmit(onValid)(); e.preventDefault()`
   * — but after an await the event has already been handled, so preventDefault
   * came too late and the form submitted regardless of whether validation
   * passed. Here nothing submits until validation has actually resolved.
   */
  const doSubmit = async (status: "draft" | "published") => {
    // navigation.state (isFormSubmitting) only flips once submit() below
    // actually runs — it doesn't cover the awaited trigger() call just
    // above it, so a second click during that gap would otherwise fire a
    // fully independent, concurrent submission.
    if (submitGuardRef.current) return
    submitGuardRef.current = true

    try {
      // Explicit field list, not trigger() with no arguments: RHF only
      // validates fields it has actually register()-ed, and a step that
      // was never mounted this session (landed straight on Review via the
      // URL, or jumped ahead with the stepper) never registers its inputs —
      // so an argument-less trigger() checks nothing for it and resolves
      // true even though the schema would reject the values.
      if (scheduleMode === "multi") {
        const problem = status === "draft" ? "Drafts are for single-day jobs — publish to book several days" : multiDayProblem(scheduleDays)
        if (problem) {
          toast.error(problem)
          if (status !== "draft" && currentStep !== 2) goToStep(2)
          return
        }
      }

      const fields = status === "draft" ? DRAFT_REQUIRED_FIELDS : ALL_FIELDS
      const valid = await trigger(fields as any)

      if (!valid) {
        const errorFields = Object.keys(form.formState.errors)
        const earliest = Math.min(
          ...errorFields.map(f => FIELD_STEP_MAP[f] ?? TOTAL_STEPS)
        )
        toast.error(
          status === "draft"
            ? "Please fix the highlighted fields before saving."
            : "Please fix the highlighted fields before publishing."
        )
        if (Number.isFinite(earliest) && earliest !== currentStep) goToStep(earliest)
        return
      }

      if (!formRef.current) return

      const fd = new FormData(formRef.current)
      fd.set("status", status)

      // Only the currently active step's <input> elements actually exist in
      // the DOM (each step unmounts when you're on another one), so a
      // FormData built from the DOM alone is missing every field owned by
      // an inactive step — which, since submission only ever happens from
      // Review, means everything from steps 1-4. RHF's own state doesn't
      // have that problem, so layer the real values on top from there.
      // "client" is excluded: it isn't a registered field at all (the
      // combobox drives `selectedClient` directly), so RHF's copy is just
      // the untouched default and would stomp the correct hidden input.
      // "workers" is excluded for the same reason from the other direction:
      // toggleWorker() syncs RHF's copy to the plain roster (no rate info)
      // on every add/remove, but setWorkerPayRate() never does — so RHF's
      // value is always missing customPayRate, while
      // CreateJobHiddenFields's own hidden input (always mounted, so never
      // lost to a step unmounting) already serializes the real,
      // rate-enriched roster. Falling back to RHF here would silently wipe
      // every per-worker pay rate the manager just set.
      const values = getValues() as Record<string, unknown>
      for (const key of ALL_FIELDS) {
        if (key === "client" || key === "workers") continue
        const v = values[key]
        if (v === undefined || v === null || v === "") continue
        fd.set(key, typeof v === "object" ? JSON.stringify(v) : String(v))
      }

      setSubmittingAs(status)
      clearAutosavedDraft()
      submit(fd, { method: "post" })
    } finally {
      submitGuardRef.current = false
    }
  }

  // ── Unsaved-changes guard ───────────────────────────────────
  // Local state (selectedWorkers etc.) isn't tracked by react-hook-form, so
  // isDirty alone would miss "picked workers but never typed into a field".
  const hasUnsavedChanges = form.formState.isDirty || selectedWorkers.length > 0

  const shouldBlock = useCallback<BlockerFunction>(
    ({ currentLocation, nextLocation }) =>
      hasUnsavedChanges && !isFormSubmitting && currentLocation.pathname !== nextLocation.pathname,
    [hasUnsavedChanges, isFormSubmitting]
  )
  const blocker = useBlocker(shouldBlock)
  // AlertDialogAction/Cancel close the dialog themselves, firing
  // onOpenChange(false) in the same tick as our own proceed() call below —
  // this stops that from resetting the navigation right after we told the
  // blocker to proceed with it.
  const leavingRef = useRef(false)

  // A real tab close/refresh can't show our dialog — browsers only ever
  // render their own generic "leave site?" prompt there and ignore any
  // custom text, so this just covers that one case the blocker above can't.
  useEffect(() => {
    const handler = (e: BeforeUnloadEvent) => {
      if (hasUnsavedChanges && !isFormSubmitting) {
        e.preventDefault()
        e.returnValue = ""
      }
    }
    window.addEventListener("beforeunload", handler)
    return () => window.removeEventListener("beforeunload", handler)
  }, [hasUnsavedChanges, isFormSubmitting])

  const handleSaveDraftAndLeave = () => {
    blocker.reset?.()
    doSubmit("draft")
  }

  // ── Client rate handling ──────────────────────────────────

  const handleClientSelect = (client: ComboboxClient | null) => {
    setSelectedClient(client)
    setShowApplyRate(false)

    // A Site belongs to exactly one client — switching clients invalidates
    // whatever site was picked for the old one.
    if (selectedSite && client?._id !== selectedClient?._id) {
      handleSiteSelect(null)
    }

    if (!client?.defaultChargeRate) return

    const current = getValues("chargeRate") ?? 0

    if (current && current !== client.defaultChargeRate) {
      // Already has a rate that differs — ask before overwriting
      setPreviousChargeRate(current)
      setShowApplyRate(true)
      return
    }

    applyRateFrom(client)
  }

  /** Writes to RHF, not just local state — the previous version updated only
   *  the prompt's state, so applying a client rate changed nothing. */
  const applyRateFrom = (client: ComboboxClient) => {
    if (client.defaultChargeType) {
      setValue("chargeType", client.defaultChargeType, { shouldValidate: true })
    }
    if (client.defaultChargeType === "fixed") {
      setValue("chargeAmount", client.defaultChargeRate ?? 0, { shouldValidate: true })
    } else {
      setValue("chargeRate", client.defaultChargeRate ?? 0, { shouldValidate: true })
    }
  }

  const applyClientRate = () => {
    if (selectedClient) applyRateFrom(selectedClient)
    setShowApplyRate(false)
  }

  const keepCurrentRate = () => setShowApplyRate(false)

  // ── Site selection ────────────────────────────────────────
  // Picking a Site prefills location/address/coordinates/geofence from it —
  // the same fields SearchLocation (one-off) sets, so the two paths stay
  // interchangeable right up to submit. Clearing it doesn't blank those
  // fields back out; the manager can still edit them as a one-off from there.
  const handleSiteSelect = (site: ComboboxSite | null) => {
    setSelectedSite(site)
    if (!site) return

    setValue("location", site.name, { shouldValidate: true })
    if (site.formattedAddress) setValue("address", site.formattedAddress, { shouldValidate: true })
    if (site.coordinates?.lat != null) setValue("coordinates", site.coordinates, { shouldValidate: true })
    if (site.geofenceRadiusMeters != null) {
      setValue("geofenceRadiusMeters", site.geofenceRadiusMeters, { shouldValidate: true })
    }
    if (site.geofenceMode) setValue("geofenceMode", site.geofenceMode, { shouldValidate: true })
  }

  useEffect(() => {
    const client = linkedClientQuery.data?.client
    if (prefilledSiteRef.current || !linkedSiteId || !linkedSite || !client ||
      linkedSite.status !== "active" || client.status !== "active" || quoteId || bookingRequestId) return
    prefilledSiteRef.current = true
    if (selectedClient || selectedSite || form.formState.isDirty) return
    handleClientSelect(client)
    setLocationMode("site")
    handleSiteSelect(linkedSite)
  }, [linkedSiteId, linkedSite, linkedClientQuery.data])

  // Applies the accepted Quote's commercial terms exactly once, the moment
  // it first becomes available — never on every refetch/render, or a
  // manager's in-progress schedule edits would get silently clobbered.
  // Only fires once the Quote is confirmed accepted; a draft/sent/declined/
  // expired/cancelled Quote is left alone (see the banner below instead).
  useEffect(() => {
    if (!sourceQuoteDoc || appliedQuoteRef.current) return
    if (sourceQuoteDoc.status !== "accepted") return
    appliedQuoteRef.current = true

    if (sourceQuoteDoc.clientId) {
      handleClientSelect({ _id: sourceQuoteDoc.clientId, name: sourceQuoteDoc.client })
    }

    if (sourceQuoteDoc.site) {
      const addr = sourceQuoteDoc.siteSnapshot?.address
      const formattedAddress = addr
        ? [addr.line1, addr.line2, addr.city, addr.postcode].filter(Boolean).join(", ")
        : undefined
      handleSiteSelect({
        _id: sourceQuoteDoc.site,
        name: sourceQuoteDoc.siteSnapshot?.name ?? "Site",
        formattedAddress,
      })
    }

    setValue("title", sourceQuoteDoc.title, { shouldValidate: true })
    setValue("description", sourceQuoteDoc.description ?? "", { shouldValidate: true })
    setValue("chargeType", sourceQuoteDoc.chargeType, { shouldValidate: true })
    if (sourceQuoteDoc.chargeType === "hourly") {
      setValue("chargeRate", sourceQuoteDoc.chargeRate ?? 0, { shouldValidate: true })
      setValue("chargeAmount", 0, { shouldValidate: true })
    } else {
      setValue("chargeAmount", sourceQuoteDoc.chargeAmount ?? 0, { shouldValidate: true })
      setValue("chargeRate", 0, { shouldValidate: true })
    }

    setLockedFromQuote({ quoteId: sourceQuoteDoc._id, quoteNumber: sourceQuoteDoc.quoteNumber, quoteTitle: sourceQuoteDoc.title })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sourceQuoteDoc])

  // Applies a booking request's details exactly once, the moment it first
  // becomes available. Unlike the quote effect above, this doesn't gate on
  // any status — a booking request is only ever linked here while still
  // "pending" (the backend's own scoping already prevents approving a
  // request twice), so there's no terminal-state banner needed, just a
  // loading/error state and the normal "here's what got prefilled" note.
  useEffect(() => {
    if (!sourceBookingRequest || appliedBookingRequestRef.current) return
    appliedBookingRequestRef.current = true

    const client = sourceBookingRequest.client
    if (client && typeof client !== "string") {
      handleClientSelect({ _id: client._id, name: client.name })
    }

    setValue("title", sourceBookingRequest.service, { shouldValidate: true })
    if (sourceBookingRequest.notes) {
      setValue("description", sourceBookingRequest.notes, { shouldValidate: true })
    }
    setValue("date", dayjs(sourceBookingRequest.preferredDate).format("YYYY-MM-DD"), { shouldValidate: true })
    if (sourceBookingRequest.preferredTime) {
      setValue("startTime", sourceBookingRequest.preferredTime, { shouldValidate: true })
    }

    setLockedFromBookingRequest({ requestId: sourceBookingRequest._id, service: sourceBookingRequest.service })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sourceBookingRequest])

  // ── Job template ───────────────────────────────────────────
  // /create-job?template=<id> (from "Use template" on the Templates tab),
  // or picked from the tiles on step 1. Fills the reusable fields only —
  // client, site, date and workers stay for the manager to choose.
  const templateId = searchParams.get("template")
  const { data: allTemplates } = useQuery({ ...jobTemplatesQuery, enabled: !!templateId || currentStep === 1 })
  const [appliedTemplate, setAppliedTemplate] = useState<JobTemplate | null>(null)

  // ── "You've done a job here before" (PastJobCard) ──────────
  // Once a client and a location are chosen, offer to fill the form from a
  // past job there. Only offered on a blank-slate form: a quote, booking
  // request, template or AI draft has already decided these details.
  const pastJobsSiteId = locationMode === "site" ? selectedSite?._id ?? null : null
  const pastJobsKey = `${selectedClient?._id ?? ""}|${pastJobsSiteId ?? "one-off"}`
  const pastJobsEligible =
    !lockedFromQuote && !lockedFromBookingRequest && !appliedTemplate && aiAssumptions.length === 0 &&
    !!selectedClient && (locationMode === "custom" || !!selectedSite)
  const { data: pastJobs = [] } = useQuery({
    ...pastJobsQuery(selectedClient?._id ?? "", pastJobsSiteId),
    enabled: pastJobsEligible,
  })
  const [pastFill, setPastFill] = useState<{
    title: string
    lastDate: string
    /** field → the value we put there; highlighted while it still holds it */
    prefilled: Record<string, unknown>
    /** field → what it held before, for Undo */
    before: Record<string, unknown>
    workersBefore: SelectedWorker[] | null
  } | null>(null)
  // "No thanks" applies to this client + location only; picking another brings the card back.
  const [pastDismissedFor, setPastDismissedFor] = useState<string | null>(null)

  const applyTemplate = (t: JobTemplate) => {
    const opts = { shouldValidate: false, shouldDirty: true }
    setValue("title", t.title, opts)
    setValue("description", t.description ?? "", opts)
    setValue("priority", t.priority, opts)
    if (t.startTime && t.endTime) {
      setValue("startTime", t.startTime, opts)
      setValue("endTime", t.endTime, opts)
    }
    setValue("requiredWorkers", t.requiredWorkers, opts)
    // An accepted quote's price wins over the template's.
    if (!lockedFromQuote) {
      setValue("chargeType", t.chargeType, opts)
      setValue("chargeRate", t.chargeType === "hourly" ? t.chargeRate : 0, opts)
      setValue("chargeAmount", t.chargeType === "fixed" ? t.chargeAmount : 0, opts)
    }
    // 0 means "use the company default", which is already filled in.
    if (t.payRate > 0) setValue("payRate", t.payRate, opts)
    setValue("instructions", t.instructions ?? "", opts)
    setValue("notes", t.notes ?? "", opts)
    setValue("checklist" as any, t.checklist.map(c => ({ text: c.text, done: false })) as any, opts)
    setValue("openToClaims", t.openToClaims, opts)
    setValue("requiresApproval", t.requiresApproval, opts)
    setValue("autoAccept", t.autoAccept, opts)
    setAppliedTemplate(t)
    setSearchParams(prev => { prev.set("template", t._id); return prev }, { replace: true })
  }

  const clearTemplate = () => {
    const opts = { shouldValidate: false }
    setValue("title", "", opts)
    setValue("description", "", opts)
    setValue("priority", "medium", opts)
    if (appliedTemplate?.startTime) {
      setValue("startTime", "", opts)
      setValue("endTime", "", opts)
    }
    setValue("requiredWorkers", 1, opts)
    if (!lockedFromQuote) {
      setValue("chargeType", "hourly", opts)
      setValue("chargeRate", 0, opts)
      setValue("chargeAmount", 0, opts)
    }
    if (appliedTemplate?.payRate) setValue("payRate", companySettingsData?.settings?.defaultPayRate ?? 0, opts)
    setValue("instructions", "", opts)
    setValue("notes", "", opts)
    setValue("checklist" as any, [] as any, opts)
    setValue("openToClaims", false, opts)
    setValue("requiresApproval", true, opts)
    setValue("autoAccept", false, opts)
    setAppliedTemplate(null)
    setSearchParams(prev => { prev.delete("template"); return prev }, { replace: true })
  }

  // Apply a ?template= link once, when the templates have loaded.
  const appliedTemplateParamRef = useRef(false)
  useEffect(() => {
    if (!templateId || appliedTemplateParamRef.current || !allTemplates) return
    appliedTemplateParamRef.current = true
    const t = allTemplates.find(x => x._id === templateId)
    if (t) applyTemplate(t)
    else {
      toast.error("That template no longer exists.")
      setSearchParams(prev => { prev.delete("template"); return prev }, { replace: true })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [templateId, allTemplates])

  // Applies the company's default pay rate exactly once, the moment it
  // first becomes available — same "apply once" guard as the quote/booking
  // prefills above. Skipped if payRate is no longer its untouched 0 default,
  // so it can't overwrite a value the admin already typed or that a quote/
  // AI draft already set.
  useEffect(() => {
    const defaultPayRate = companySettingsData?.settings?.defaultPayRate
    if (defaultPayRate == null || appliedDefaultPayRateRef.current) return
    appliedDefaultPayRateRef.current = true
    if (getValues("payRate") === 0) {
      setValue("payRate", defaultPayRate, { shouldValidate: true })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [companySettingsData])

  // ── AI draft ───────────────────────────────────────────────
  // Merges only the fields the AI actually returned — never blanks out
  // something the manager already typed. The manager still reviews and
  // submits through the normal wizard; nothing here is auto-saved.
  const applyAIDraft = (response: AIJobDraftResponse) => {
    const { draft, matchedClient, unmatchedClientName } = response

    const setIfPresent = <K extends keyof typeof draft>(field: K, formField: string) => {
      const value = draft[field]
      if (value !== null && value !== undefined) {
        setValue(formField as any, value as any, { shouldValidate: true })
      }
    }

    setIfPresent("title", "title")
    setIfPresent("description", "description")
    setIfPresent("priority", "priority")
    setIfPresent("date", "date")
    setIfPresent("startTime", "startTime")
    setIfPresent("endTime", "endTime")
    setIfPresent("location", "location")
    setIfPresent("address", "address")
    setIfPresent("requiredWorkers", "requiredWorkers")
    setIfPresent("payRate", "payRate")
    setIfPresent("chargeType", "chargeType")
    setIfPresent("chargeRate", "chargeRate")
    setIfPresent("chargeAmount", "chargeAmount")
    setIfPresent("instructions", "instructions")
    setIfPresent("notes", "notes")
    setIfPresent("openToClaims", "openToClaims")
    setIfPresent("requiresApproval", "requiresApproval")

    if (matchedClient) {
      handleClientSelect({ _id: matchedClient.id, name: matchedClient.name })
    }

    setAiAssumptions(draft.assumptions ?? [])
    if (currentStep !== 1) goToStep(1)

    if (unmatchedClientName) {
      toast(
        `AI mentioned "${unmatchedClientName}", which doesn't match a client on file — add them or pick one manually.`,
        { icon: "⚠️" }
      )
    }
    toast.success("Draft generated — review each step before publishing.")
  }

  // ── Workers ────────────────────────────────────────────────

  const toggleWorker = (email: string) => {
    const exists = selectedWorkers.some(w => w.email === email)
    const next = exists
      ? selectedWorkers.filter(w => w.email !== email)
      : (() => {
          const worker = users.find(w => w.email === email)
          return worker
            ? [
                ...selectedWorkers,
                {
                  fullname: worker.fullname,
                  email: worker.email,
                  phone: "",
                  worker: worker._id,
                },
              ]
            : selectedWorkers
        })()

    setSelectedWorkers(next)
    setValue("workers", next as any, { shouldValidate: true })
  }

  const addSuggestedWorkers = (recommended: SelectedWorker[]) => {
    const existingEmails = new Set(selectedWorkers.map(w => w.email))
    const next = [...selectedWorkers, ...recommended.filter(w => !existingEmails.has(w.email))]
    setSelectedWorkers(next)
    setValue("workers", next as any, { shouldValidate: true })
  }

  /** Fills what's still untouched from a past job. Never the date, never per-day tasks. */
  const applyPastJob = (p: PastJob) => {
    const values: Record<string, unknown> = {
      title: p.title,
      description: p.description,
      priority: p.priority,
      startTime: p.startTime,
      endTime: p.endTime,
      requiredWorkers: p.requiredWorkers,
      instructions: p.instructions,
      autoAccept: p.autoAccept,
      openToClaims: p.openToClaims,
      requiresApproval: p.requiresApproval,
    }
    // 0 means "the company default", which is already filled in.
    if (p.payRate > 0) values.payRate = p.payRate
    if (!lockedFromQuote) {
      values.chargeType = p.chargeType
      if (p.chargeType === "fixed") values.chargeAmount = p.chargeAmount
      else values.chargeRate = p.chargeRate
    }

    const prefilled: Record<string, unknown> = {}
    const before: Record<string, unknown> = {}
    for (const [name, value] of Object.entries(values)) {
      if (value === "" || value === null || value === undefined) continue
      // Anything the manager has typed or changed themselves stays as it is.
      if (form.getFieldState(name as any).isDirty) continue
      before[name] = getValues(name as any)
      setValue(name as any, value as any, { shouldDirty: true, shouldValidate: false })
      prefilled[name] = value
    }

    // The same people as last time — only if nobody's been picked yet.
    let workersBefore: SelectedWorker[] | null = null
    if (selectedWorkers.length === 0 && p.workers.length > 0) {
      workersBefore = selectedWorkers
      const next = p.workers.map(w => ({ fullname: w.fullname, email: w.email, phone: w.phone ?? "", worker: w._id }))
      setSelectedWorkers(next)
      setValue("workers", next as any, { shouldValidate: false })
    }

    setPastFill({ title: p.title, lastDate: p.lastDate, prefilled, before, workersBefore })
  }

  const undoPastJob = () => {
    if (!pastFill) return
    for (const [name, value] of Object.entries(pastFill.before)) {
      setValue(name as any, value as any, { shouldDirty: true, shouldValidate: false })
    }
    if (pastFill.workersBefore) {
      setSelectedWorkers(pastFill.workersBefore)
      setValue("workers", pastFill.workersBefore as any, { shouldValidate: false })
    }
    setPastFill(null)
  }

  // A template or AI draft applied afterwards takes over — drop the "filled in from" note.
  useEffect(() => {
    if (pastFill && (appliedTemplate || aiAssumptions.length > 0)) setPastFill(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appliedTemplate, aiAssumptions.length])

  // Watch exactly the filled fields, so a highlight clears as soon as one is edited.
  const prefilledNames = pastFill ? Object.keys(pastFill.prefilled) : []
  const prefilledValues = watch((prefilledNames.length ? prefilledNames : ["__none__"]) as any) as unknown[]
  const stillPrefilled = new Set(
    prefilledNames.filter((name, i) => Object.is(prefilledValues[i], pastFill!.prefilled[name]))
  )

  // ── Render ─────────────────────────────────────────────────

  const stepVariants = {
    enter: (d: number) => ({ x: d > 0 ? 16 : -16, opacity: 0 }),
    center: { x: 0, opacity: 1 },
    exit: (d: number) => ({ x: d > 0 ? -16 : 16, opacity: 0 }),
  }

  const ctx = {
    form,
    users,
    selectedWorkers,
    toggleWorker,
    addSuggestedWorkers,
    workerPayRates,
    setWorkerPayRate,
    workerOpen,
    setWorkerOpen,
    recurring,
    setRecurring,
    scheduleMode,
    setScheduleMode,
    multiDays,
    setMultiDays,
    perDayTimes,
    setPerDayTimes,
    perDayTasks,
    setPerDayTasks,
    scheduleDays,
    multiDayBlockedReason,
    selectedClient,
    handleClientSelect,
    showApplyRate,
    previousChargeRate,
    applyClientRate,
    keepCurrentRate,
    locationMode,
    setLocationMode,
    selectedSite,
    handleSiteSelect,
    lockedFromQuote,
    lockedFromBookingRequest,
    pastJobs,
    pastJobsOffered: pastJobsEligible && pastJobs.length > 0,
    pastFill: pastFill ? { title: pastFill.title, lastDate: pastFill.lastDate } : null,
    applyPastJob,
    undoPastJob,
    pastDismissed: pastDismissedFor === pastJobsKey,
    dismissPastJobs: () => setPastDismissedFor(pastJobsKey),
    reopenPastJobs: () => setPastDismissedFor(null),
    isPrefilled: (name: string) => stillPrefilled.has(name),
    generateInvoice,
    setGenerateInvoice,
    invoiceDueDate,
    setInvoiceDueDate,
    invoiceRates,
    setInvoiceRates,
    invoiceLineItems,
    shiftHours,
    totalHours,
    totalCost,
    totalCharge,
    margin,
    goToStep,
  }

  return (
    <CreateJobProvider value={ctx}>
      <div className="p-4 sm:p-6 max-w-3xl mx-auto animate-fade-in min-w-0">
        {/* Header */}
        <div className="flex items-center gap-3 mb-6 min-w-0">
          <button
            type="button"
            onClick={() => navigate(lockedFromQuote ? `/quotes/${lockedFromQuote.quoteId}` : lockedFromBookingRequest ? "/requests" : "/jobs")}
            className="w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:bg-muted transition-colors shrink-0"
          >
            <ChevronLeft size={16} />
          </button>
          <div className="min-w-0 flex-1">
            <h1 className="text-xl font-semibold text-foreground tracking-tight truncate">
              Create new job
            </h1>
            <p className="text-sm text-muted-foreground mt-0.5 truncate">
              Fill in the details to assign work to your team
            </p>
          </div>
          <AIJobDraftDialog onDraftReady={applyAIDraft} />
        </div>

        {quoteId && (
          <div className="mb-6 -mt-2 min-w-0">
            {quoteLoading ? (
              <div className="bg-muted/50 border border-[var(--border)] rounded-xl px-4 py-3 flex items-center gap-2">
                <Loader2 size={14} className="animate-spin text-muted-foreground shrink-0" />
                <p className="text-sm text-muted-foreground">Loading quote details…</p>
              </div>
            ) : quoteLoadError || !sourceQuoteDoc ? (
              <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 flex items-start gap-2.5">
                <AlertTriangle size={15} className="text-red-500 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-red-800">Quote unavailable</p>
                  <p className="text-xs text-red-700 mt-0.5">We couldn't use this quote to create a job.</p>
                  <button
                    type="button"
                    onClick={() => setSearchParams(prev => { prev.delete("quote"); return prev })}
                    className="text-xs font-semibold text-red-700 underline mt-1.5"
                  >
                    Create job without quote
                  </button>
                </div>
              </div>
            ) : sourceQuoteDoc.status !== "accepted" ? (
              <div className="bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 flex items-start gap-2.5">
                <AlertTriangle size={15} className="text-amber-500 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-amber-800">This quote hasn't been accepted yet</p>
                  <p className="text-xs text-amber-700 mt-0.5">Only accepted quotes can be converted into jobs.</p>
                  <div className="flex items-center gap-3 mt-1.5">
                    <button type="button" onClick={() => navigate(`/quotes/${sourceQuoteDoc._id}`)} className="text-xs font-semibold text-amber-800 underline">
                      View quote
                    </button>
                    <button
                      type="button"
                      onClick={() => setSearchParams(prev => { prev.delete("quote"); return prev })}
                      className="text-xs font-semibold text-amber-800 underline"
                    >
                      Create job without quote
                    </button>
                  </div>
                </div>
              </div>
            ) : (
              <div className="bg-[var(--primary)]/[0.04] border border-[var(--primary)]/15 rounded-xl px-4 py-3 flex items-start gap-2.5">
                <FileText size={15} className="text-[var(--primary)] shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-foreground">Creating job from accepted quote</p>
                  <p className="text-xs text-muted-foreground mt-0.5 truncate">
                    {sourceQuoteDoc.quoteNumber} · {sourceQuoteDoc.title} — client and billing details have been prefilled from the accepted quote.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => navigate(`/quotes/${sourceQuoteDoc._id}`)}
                  className="text-xs font-semibold text-[var(--primary)] shrink-0 hover:underline"
                >
                  View quote
                </button>
              </div>
            )}
          </div>
        )}

        {bookingRequestId && (
          <div className="mb-6 -mt-2 min-w-0">
            {bookingRequestLoading ? (
              <div className="bg-muted/50 border border-[var(--border)] rounded-xl px-4 py-3 flex items-center gap-2">
                <Loader2 size={14} className="animate-spin text-muted-foreground shrink-0" />
                <p className="text-sm text-muted-foreground">Loading booking request…</p>
              </div>
            ) : bookingRequestLoadError || !sourceBookingRequest ? (
              <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 flex items-start gap-2.5">
                <AlertTriangle size={15} className="text-red-500 shrink-0 mt-0.5" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-red-800">Booking request unavailable</p>
                  <p className="text-xs text-red-700 mt-0.5">We couldn't use this request to create a job.</p>
                  <button
                    type="button"
                    onClick={() => setSearchParams(prev => { prev.delete("bookingRequest"); return prev })}
                    className="text-xs font-semibold text-red-700 underline mt-1.5"
                  >
                    Create job without this request
                  </button>
                </div>
              </div>
            ) : (
              <div className="bg-[var(--primary)]/[0.04] border border-[var(--primary)]/15 rounded-xl px-4 py-3 flex items-start gap-2.5">
                <CalendarCheck size={15} className="text-[var(--primary)] shrink-0 mt-0.5" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-foreground">Creating job from a booking request</p>
                  <p className="text-xs text-muted-foreground mt-0.5 truncate">
                    {sourceBookingRequest.service} — client and preferred date have been prefilled. Review and confirm before saving; site, timing, and billing still need to be set.
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => navigate("/requests")}
                  className="text-xs font-semibold text-[var(--primary)] shrink-0 hover:underline"
                >
                  View requests
                </button>
              </div>
            )}
          </div>
        )}

        {aiAssumptions.length > 0 && (
          <div className="mb-6 -mt-2 bg-[var(--primary)]/[0.04] border border-[var(--primary)]/15 rounded-xl px-4 py-3 min-w-0">
            <p className="text-xs font-semibold text-[var(--primary)] uppercase tracking-wide mb-1.5">
              AI draft — double-check these
            </p>
            <ul className="text-sm text-muted-foreground space-y-1 list-disc list-inside">
              {aiAssumptions.map((note, i) => (
                <li key={i}>{note}</li>
              ))}
            </ul>
          </div>
        )}

        {linkedSiteId && currentStep === 1 && (
          linkedSiteQuery.isError || linkedClientQuery.isError || linkedSite?.status === "inactive" || linkedClientQuery.data?.client.status === "inactive"
            ? <p className="mb-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-800">The original site or client is unavailable. Select an active one before creating the job.</p>
            : linkedSiteQuery.isLoading || linkedClientQuery.isLoading
              ? <p className="mb-3 text-xs text-muted-foreground">Loading site and client details…</p>
              : selectedSite?._id === linkedSiteId
                ? <p className="mb-3 text-xs text-muted-foreground">Site and client preselected. Review the details before scheduling.</p>
                : null
        )}
        {currentStep === 1 && (
          <TemplatePicker
            activeId={appliedTemplate?._id ?? null}
            onPick={t => {
              if (appliedTemplate?._id === t._id) return
              const title = getValues("title")
              if (title && !appliedTemplate && !window.confirm(`Replace what you've typed with the “${t.name}” template?`)) return
              applyTemplate(t)
            }}
          />
        )}

        {appliedTemplate && (
          <div className="mb-6 -mt-2 bg-violet-50 border border-violet-200 rounded-xl px-4 py-3 flex items-start gap-2.5 min-w-0">
            <Sparkles size={15} className="text-violet-600 shrink-0 mt-0.5" />
            <div className="min-w-0 flex-1">
              <p className="text-sm font-semibold text-violet-950">Filled from “{appliedTemplate.name}”</p>
              <p className="text-xs text-violet-800 mt-0.5">
                Set: {filledFieldLabels(appliedTemplate).join(", ")}. Change anything you like; the template itself won't change.
                {lockedFromQuote && " The price comes from the accepted quote."}
              </p>
            </div>
            <button type="button" onClick={clearTemplate} className="text-xs font-semibold text-violet-700 shrink-0 hover:underline">
              Clear template
            </button>
          </div>
        )}

        <CreateJobStepper
          currentStep={currentStep}
          furthestStep={furthestStep}
          onStepClick={goToStep}
        />

        {/* Submission is driven by doSubmit(), not by the browser — see the
            comment there. onSubmit is a belt-and-braces guard against a stray
            Enter keypress submitting a half-filled form. */}
        <Form
          ref={formRef}
          method="post"
          onSubmit={e => e.preventDefault()}
          className="min-w-0"
        >
          {/* Rendered once, outside the steps, so unmounting a step can't
              silently drop values from the submitted FormData */}
          <CreateJobHiddenFields />
          {appliedTemplate && <input type="hidden" name="fromTemplate" value={appliedTemplate._id} />}
          <JobAttachmentField />

          <AnimatePresence mode="wait" custom={dir}>
            <motion.div
              key={currentStep}
              custom={dir}
              variants={stepVariants}
              initial="enter"
              animate="center"
              exit="exit"
              transition={{ duration: 0.18, ease: [0.4, 0, 0.2, 1] }}
              className="min-w-0"
            >
              {currentStep === 1 && <JobDetailsStep />}
              {currentStep === 2 && <ScheduleStaffingStep />}
              {currentStep === 3 && <BillingStep />}
              {currentStep === 4 && <PoliciesStep />}
              {currentStep === 5 && <ReviewStep />}
            </motion.div>
          </AnimatePresence>

          <WizardFooter
            currentStep={currentStep}
            isSubmitting={isFormSubmitting}
            submittingAs={submittingAs}
            onBack={goBack}
            onNext={goNext}
            onSaveDraft={() => doSubmit("draft")}
            draftDisabledReason={scheduleMode === "multi" ? "Drafts are for single-day jobs — publish to book several days" : undefined}
            onPublish={() => doSubmit("published")}
            onCancel={() => navigate(lockedFromQuote ? `/quotes/${lockedFromQuote.quoteId}` : lockedFromBookingRequest ? "/requests" : "/jobs")}
          />
        </Form>

        <AlertDialog
          open={blocker.state === "blocked"}
          onOpenChange={(open) => {
            if (!open && !leavingRef.current) blocker.reset?.()
            leavingRef.current = false
          }}
        >
          <AlertDialogContent>
            <AlertDialogHeader>
              <div className="w-10 h-10 rounded-full bg-amber-100 dark:bg-amber-500/15 flex items-center justify-center mb-1">
                <AlertTriangle size={18} className="text-amber-600 dark:text-amber-400" />
              </div>
              <AlertDialogTitle>Leave without saving?</AlertDialogTitle>
              <AlertDialogDescription>
                You have unsaved changes on this job. Leaving now discards them — or save what you've entered so far as a draft and finish it later.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter className="sm:justify-between">
              <AlertDialogCancel>Keep editing</AlertDialogCancel>
              <div className="flex gap-2">
                <Button
                  type="button"
                  variant="outline"
                  disabled={scheduleMode === "multi" || submittingAs !== null}
                  title={scheduleMode === "multi" ? "Drafts are for single-day jobs — publish to book several days" : undefined}
                  onClick={handleSaveDraftAndLeave}
                >
                  {submittingAs === "draft" && <Loader2 size={14} className="animate-spin" />}
                  Save as draft
                </Button>
                <AlertDialogAction
                  className="bg-red-600 hover:bg-red-700"
                  onClick={() => { leavingRef.current = true; blocker.proceed?.() }}
                >
                  Leave without saving
                </AlertDialogAction>
              </div>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </CreateJobProvider>
  )
}
