import { previewWorkforceQuery } from '@/utils/workforcePlanning'
import { PlanningHours } from '@/components/PlanningHours'
import SearchLocation from '@/components/locationSearchComponent'
import { Button } from '@/components/ui/button'
import {
    Field,
    FieldContent,
    FieldLabel
} from "@/components/ui/field"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"
import { Textarea } from '@/components/ui/textarea'
import { queryClient } from '@/lib/queryClient'
import { cn } from '@/lib/utils'
import customFetch from '@/utils/customFetch'
import { createJobSchema } from '@/utils/schemas'
import type { CreateJobForm, User } from '@/utils/types'
import { zodResolver } from "@hookform/resolvers/zod"
import { QueryClient, useQuery } from '@tanstack/react-query'
import { isAxiosError } from 'axios'
import { AnimatePresence, motion } from 'framer-motion'
import dayjs from "dayjs"
import utc from "dayjs/plugin/utc"
dayjs.extend(utc)
import { AlertTriangle, Calendar, Check, ChevronDown, ChevronLeft, Clock, ListChecks, Loader2, Lock, MapPin, Paperclip, Plus, Save, Settings2, Trash2, Users, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useForm } from "react-hook-form"
import toast from 'react-hot-toast'
import { Form, redirect, useLoaderData, useNavigate, useNavigation, useParams, useSearchParams, useSubmit, type ActionFunctionArgs, type LoaderFunctionArgs, type Params } from 'react-router'
import { Avatar, Input } from '../components/ui'
import { ApplyRatePrompt, ClientCombobox, type ComboboxClient } from '@/components/client/ClientCombobox'
import { isJobLocked } from '@/utils/jobLock'
import { useBackLink } from '@/hooks/useBackLink'
import { Label } from '@/components/ui/label'
import { singleJobChangeRequest } from '@/utils/jobChangeRequests'
import { withCustomPayRates } from "@/utils/workerPay";

type AssignedWorker = CreateJobForm["workers"][number]

// Same minimal bar as the create wizard's DRAFT_REQUIRED_FIELDS — enough to
// be worth calling a saved draft, without demanding the whole form.
const DRAFT_REQUIRED_FIELDS = ["title", "date", "startTime", "endTime"] as const

// Small reusable error renderer so we don't repeat the same JSX everywhere
const FieldError = ({ message }: { message?: string }) => {
    if (!message) return null
    return <p className="text-sm text-red-500 mt-1">{message}</p>
}
export const singleJob = (id: string | undefined) => {
    return ({
        queryKey: ["job", id],
        queryFn: async (): Promise<{ job: CreateJobForm }> => {
            const { data } = await customFetch.get(`/jobs/${id}`)
            return data
        }
    })
}
export const loader = (queryClient: QueryClient) => async ({ params, request }: LoaderFunctionArgs) => {
    const search = Object.fromEntries([
        ...new URL(request.url).searchParams.entries(),
    ]);
    await queryClient.ensureQueryData(singleJob(params.id!))
    return ({
        searchValues: { ...search }
    })


}
const workersQuery = (params: Params) => {
    const { search, sort, page, status, date } = params

    return {
        queryKey: [
            'workers',
            {
                search: search ?? '',
                status: status ?? 'all',
                sort: sort ?? 'asc',
                page: page ?? 1,
                date: date ?? ''
            }
        ],
        queryFn: async () => {
            const { data } = await customFetch.get<any>('/users/users', { params })
            return data
        }
    }
}

export const action = async ({ request, params }: ActionFunctionArgs) => {
    const formData = await request.formData()
    const raw = Object.fromEntries(formData) as Record<string, string>
    const payload: Record<string, unknown> = { ...raw }
    // Only the calendar is a supported return destination; never trust a
    // caller-provided URL for an arbitrary redirect or forward it to the API.
    const calendarReturn = raw.returnTo?.startsWith("/calendar?") ? raw.returnTo : null
    delete payload.returnTo

    // Advanced options — openToClaims/requiresApproval are always present
    // (toggles default to false/true either way); clockInGraceMinutes and
    // geofenceRadiusMeters are real number inputs that are just empty when
    // left blank, meaning "inherit".
    payload.openToClaims = raw.openToClaims === 'true'
    payload.requiresApproval = raw.requiresApproval === 'true'
    if (raw.clockInGraceMinutes) payload.clockInGraceMinutes = Number(raw.clockInGraceMinutes)
    else delete payload.clockInGraceMinutes
    if (raw.geofenceRadiusMeters) payload.geofenceRadiusMeters = Number(raw.geofenceRadiusMeters)
    else delete payload.geofenceRadiusMeters

    // Coordinates arrive as a JSON string from a hidden input — convert back to an object
    if (raw.coordinates) {
        try {
            payload.coordinates = JSON.parse(raw.coordinates)
        } catch {
            delete payload.coordinates
        }
    } else {
        delete payload.coordinates
    }

    // Same JSON-hidden-input pattern as coordinates above.
    if (raw.checklist) {
        try {
            payload.checklist = JSON.parse(raw.checklist)
        } catch {
            delete payload.checklist
        }
    } else {
        delete payload.checklist
    }

    try {
        await customFetch.patch(`/jobs/${params.id}`, payload)

        toast.success('Job edited successfully!')
        queryClient.invalidateQueries({
            queryKey: ["job", params.id],
        });

        queryClient.invalidateQueries({
            queryKey: ["jobs"],
        });
        queryClient.invalidateQueries({queryKey: ["workforce-planning"]});
        queryClient.invalidateQueries({queryKey: ["calendar"]});
        queryClient.invalidateQueries({
            queryKey: ["job-change-requests"],
        });
        // Land back in the inbox this edit came from, if it did.
        return redirect(raw.jobChangeRequestId ? "/requests" : calendarReturn ?? "/jobs")
    } catch (err) {
        let errorM

        if (isAxiosError(err)) {
            errorM = err.response?.data?.msg ?? err.response?.data ?? null
        }

        errorM = errorM ?? (err instanceof Error ? err.message : "Something went wrong")

        toast.error(errorM, { position: 'bottom-center' })

        return errorM
    }
}

export function EditJob() {
    const [searchParams] = useSearchParams()
    const editMode = searchParams.get("edit") == "assigned-workers"
    // alert("editMode : " )
    console.log("this is edit mode : ", searchParams.get("edit"))
    const [workerOpen, setWorkerOpen] = useState(editMode)
    const [saved, setSaved] = useState(false)
    const navigate = useNavigate()
    const onNavigate = (path: string) => navigate(path)
    const back = useBackLink({ to: "/jobs", label: "Jobs" })
    const navigation = useNavigation()
    const submit = useSubmit()
    const formRef = useRef<HTMLFormElement>(null)
    const [submittingAs, setSubmittingAs] = useState<string | null>(null)
    const submitGuardRef = useRef(false)
    const isFormSubmitting = navigation.state === "submitting" || navigation.state === "loading"

    const { searchValues } = useLoaderData() as any
    const id = useParams().id
    const job = useQuery(singleJob(id))?.data?.job
    // Mirrors the backend's own rule (jobController.ts's updateJob): only
    // date/time/pay/charge are locked once a job has already happened —
    // everything else (title, notes, workers, etc.) stays editable, so this
    // page itself must always be reachable rather than gated behind it.
    const locked = job ? isJobLocked(job) : false
    const lockedReason = job?.billingStatus === "invoiced" ? "already been invoiced" : "already happened"
    const [selectedWorkers, setSelectedWorkers] = useState<CreateJobForm["workers"]>(
        job?.workers ? job.workers : []

    )
    const [selectedClient, setSelectedClient] = useState<ComboboxClient | null>(job?.client ?? null)
    // Resent whole on save (including already-done items, so a worker's
    // progress isn't wiped by an unrelated edit) — same local-state +
    // hidden-input pattern as selectedWorkers above, since this form
    // submits from the raw DOM, not RHF state.
    const [checklist, setChecklist] = useState<CreateJobForm["checklist"]>(job?.checklist ?? [])
    const { users } = useQuery<{ users: User[] }>(workersQuery(searchValues))?.data || {
        users: []
    } as {
        users: User[]
    }


    const {
        register,
        setValue,
        watch,
        trigger,
        getValues,
        formState: {
            errors,
        },
    } = useForm<CreateJobForm>({
        resolver: zodResolver(createJobSchema as any),
        defaultValues: {
            ...job,
            // job.client is a populated { _id, name, ... } object (or null when
            // the job has none) — createJobSchema.client is a plain id string,
            // never null/an object (same TS-type-vs-runtime-schema mismatch the
            // resolver above already casts around). The actual submitted value
            // always comes from the hidden input driven by `selectedClient`
            // state below, so this is purely to keep RHF's own validation happy.
            client: (job?.client?._id ?? undefined) as any,
            date: dayjs.utc(job?.date).format("YYYY-MM-DD")
        },
        mode: "onSubmit",
        reValidateMode: "onChange",
    })

    // ── Job-change-request prefill ───────────────────────────────
    // /jobs/:id/edit?jobChangeRequest=<id> — same refresh-safe query-param
    // mechanism as CreateJob.tsx's ?bookingRequest= prefill, applied here
    // instead since a reschedule request targets an EXISTING job rather
    // than creating one. Approval only happens as a side effect of actually
    // submitting this real form (jobChangeRequestId is threaded through as
    // a hidden input below) — never a one-click status flip.
    const jobChangeRequestId = searchParams.get("jobChangeRequest")
    const { data: jobChangeRequest, isLoading: jobChangeRequestLoading, isError: jobChangeRequestLoadError } = useQuery({
        ...singleJobChangeRequest(jobChangeRequestId ?? ""),
        enabled: !!jobChangeRequestId,
    })
    const appliedJobChangeRequestRef = useRef(false)

    useEffect(() => {
        if (!jobChangeRequest || appliedJobChangeRequestRef.current) return
        appliedJobChangeRequestRef.current = true

        setValue("date", dayjs.utc(jobChangeRequest.requestedDate).format("YYYY-MM-DD"), { shouldValidate: true })
        if (jobChangeRequest.requestedStartTime) {
            setValue("startTime", jobChangeRequest.requestedStartTime, { shouldValidate: true })
        }
        if (jobChangeRequest.requestedEndTime) {
            setValue("endTime", jobChangeRequest.requestedEndTime, { shouldValidate: true })
        }
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [jobChangeRequest])

    const startTime = watch("startTime")
    const endTime = watch("endTime")
    const previewDate = watch("date")
    const { data: plan, isFetching: planLoading, isError: planError } = useQuery({
        ...previewWorkforceQuery({ jobId: id, date: typeof previewDate === "string" ? previewDate.slice(0,10) : "", startTime: startTime ?? "", endTime: endTime ?? "",
            requiredWorkers: Math.max(1, Math.floor(Number(watch("requiredWorkers")) || 1)), payRate: Number(watch("payRate")) || 0 }),
        enabled: !!id && !!job && !locked && (workerOpen || selectedWorkers.length > 0) && typeof previewDate === "string" && /^\d{4}-\d{2}-\d{2}$/.test(previewDate.slice(0,10)) && !!startTime && !!endTime && startTime !== endTime,
    })
    const affectedWorkers = plan?.workers.filter(w => selectedWorkers.some(s => s.email === w.email) && (w.conflict || w.availability === "partial" || w.availability === "unavailable" || w.weeks.some(week => week.overTarget))) ?? []
    const priority = watch("priority")
    const address = watch("address")
    const coordinates = watch("coordinates")
    const [advancedOpen, setAdvancedOpen] = useState(false)
    const supervisor = watch("supervisor")
    const openToClaims = watch("openToClaims") ?? false
    const requiresApproval = watch("requiresApproval") ?? true
    const clockInGraceMinutes = watch("clockInGraceMinutes")
    const geofenceMode = watch("geofenceMode")
    const geofenceRadius = watch("geofenceRadiusMeters") ?? 150

    const supervisorUser = users.find(u => u._id === supervisor)
    const advancedSummaryParts: string[] = []
    if (supervisorUser) advancedSummaryParts.push(`Supervisor: ${supervisorUser.fullname}`)
    if (openToClaims) advancedSummaryParts.push(`Open to claims${requiresApproval ? "" : " (auto-approved)"}`)
    if (clockInGraceMinutes) advancedSummaryParts.push(`Grace: ${clockInGraceMinutes}m`)
    if (geofenceMode) advancedSummaryParts.push(`Clock-in location: ${geofenceMode} · ${geofenceRadius}m`)
    const advancedSummary = advancedSummaryParts.length > 0
        ? advancedSummaryParts.join(" · ")
        : "Using company defaults · No supervisor assigned"

    const toggleWorker = (id: string) => {
        const exists = selectedWorkers.some((w) => w.email === id);

        const next: CreateJobForm["workers"] = exists
            ? selectedWorkers.filter((w) => w.email !== id)
            : (() => {
                const worker = users.find((w) => w.email === id);
                return worker
                    ? [...selectedWorkers, {
                        fullname: worker.fullname,
                        email: worker.email,
                        phone: worker.phone ?? "",
                        worker: worker._id,
                        // Remaining AssignedWorker fields (status, job, createdBy, ...)
                        // are zod-defaulted server-side on save — not this component's
                        // job to guess at. (job used to be set to job?.title here,
                        // which is wrong — that field expects the job's ObjectId.)
                    } as AssignedWorker]
                    : selectedWorkers;
            })();

        setSelectedWorkers(next);
        setValue("workers", next, { shouldValidate: true });
    };
    /**
     * Submits programmatically rather than letting <Form> handle it.
     *
     * The previous version did `await handleSubmit(onValid)(); e.preventDefault()`
     * — preventDefault() called after an await is too late to stop React
     * Router's own synchronous submit-interception, so the form submitted
     * regardless of whether RHF validation actually passed. Nothing submits
     * here until `trigger()` has resolved and confirmed validity.
     */
    const doSubmit = async (status: string) => {
        if (submitGuardRef.current) return
        submitGuardRef.current = true

        try {
            const fields = status === "draft" ? DRAFT_REQUIRED_FIELDS : undefined
            const valid = await trigger(fields as any)

            if (!valid) {
                // RHF's own `errors` (from formState) reflects the render this
                // closure was created in, not the one `trigger()` just produced
                // — re-parsing directly against the live values sidesteps that
                // staleness and lets the toast name the actual failing field(s)
                // instead of a generic "something's wrong somewhere".
                const parsed = createJobSchema.safeParse(getValues())
                const fieldNames = !parsed.success
                    ? [...new Set(parsed.error.issues.map(i => i.path.join(".") || "form"))]
                    : []
                console.error("Edit job validation failed:", !parsed.success ? parsed.error.issues : null)

                toast.error(
                    fieldNames.length
                        ? `Please fix: ${fieldNames.join(", ")}`
                        : status === "draft"
                            ? "Please fix the highlighted fields before saving."
                            : "Please fix the highlighted fields before saving changes."
                )
                return
            }

            if (!formRef.current) return

            const fd = new FormData(formRef.current)
            fd.set("status", status)
            setSubmittingAs(status)
            submit(fd, { method: "post" })
        } finally {
            submitGuardRef.current = false
        }
    }

    const jobDuration = (startTime: string, endTime: string) => {
        const [sh, sm] = startTime.split(':').map(Number)
        const [eh, em] = endTime.split(':').map(Number)
        let mins = (eh * 60 + em) - (sh * 60 + sm)

        // Overnight shift: end time rolls into the next day
        if (mins <= 0) {
            mins += 24 * 60
        }

        const h = Math.floor(mins / 60)
        const m = mins % 60
        return `${h}h${m > 0 ? ` ${m}m` : ''}`

    }
    if (saved) {
        return (
            <div className="flex-1 flex items-center justify-center min-h-screen">
                <div className="text-center animate-fade-in">
                    <div className="w-14 h-14 rounded-full bg-emerald-100 flex items-center justify-center mx-auto mb-4">
                        <Check size={24} className="text-emerald-600" />
                    </div>
                    <h2 className="text-lg font-semibold text-foreground">Job Created</h2>
                    <p className="text-sm text-muted-foreground mt-1">Redirecting to Jobs...</p>
                </div>
            </div>
        )
    }

    return (
        <div className=" px-2 pt-2.5 lg:p-6 max-w-3xl mx-auto animate-fade-in">
            {/* Header */}
            <div className="flex items-center gap-3 mb-7">
                <button onClick={() => onNavigate(back.to)} className="w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:bg-muted transition-colors">
                    <ChevronLeft size={16} />
                </button>
                <div>
                    <h1 className="text-xl font-semibold text-foreground tracking-tight">Edit Job</h1>
                    <p className="text-sm text-muted-foreground mt-0.5">Fill in the details to edit the job</p>
                </div>
            </div>

            {jobChangeRequestId && (
                <div className="mb-6 -mt-2 min-w-0">
                    {jobChangeRequestLoading ? (
                        <div className="bg-muted/50 border border-[var(--border)] rounded-xl px-4 py-3 flex items-center gap-2">
                            <Loader2 size={14} className="animate-spin text-muted-foreground shrink-0" />
                            <p className="text-sm text-muted-foreground">Loading change request…</p>
                        </div>
                    ) : jobChangeRequestLoadError || !jobChangeRequest ? (
                        <div className="bg-red-50 border border-red-200 rounded-xl px-4 py-3 flex items-start gap-2.5">
                            <AlertTriangle size={15} className="text-red-500 shrink-0 mt-0.5" />
                            <div className="min-w-0">
                                <p className="text-sm font-semibold text-red-800">Change request unavailable</p>
                                <p className="text-xs text-red-700 mt-0.5">We couldn't use this request to prefill the form — you can still edit the job directly.</p>
                            </div>
                        </div>
                    ) : (
                        <div className="bg-[var(--primary)]/[0.04] border border-[var(--primary)]/15 rounded-xl px-4 py-3 flex items-start gap-2.5">
                            <Calendar size={15} className="text-[var(--primary)] shrink-0 mt-0.5" />
                            <div className="min-w-0 flex-1">
                                <p className="text-sm font-semibold text-foreground">Reviewing a reschedule request</p>
                                <p className="text-xs text-muted-foreground mt-0.5">
                                    Date and time have been prefilled from the client's request — review before saving.
                                </p>
                            </div>
                        </div>
                    )}
                </div>
            )}

            <Form
                ref={formRef}
                onSubmit={(e) => e.preventDefault()}
                className="flex flex-col gap-5"
                method="post"
            >
                {/* Basic Info */}
                <div className="bg-card rounded-xl border border-[var(--border)] p-6">
                    <h2 className="text-sm font-semibold text-foreground mb-4 flex items-center gap-2">
                        <span className="w-5 h-5 rounded-full bg-[var(--primary)] text-white flex items-center justify-center text-[10px] font-bold">1</span>
                        Job Details
                    </h2>
                    <div className="grid grid-cols-1 gap-4">
                        <div>
                            <Input
                                label="Job Name"
                                placeholder="e.g. Canary Wharf Security — Night Shift"
                                {...register("title")}
                                className={cn(errors.title && "border-red-500!")}
                            />
                            <FieldError message={errors.title?.message} />
                        </div>

                        <div>
                            <Input
                                label="Task for this day (optional)"
                                placeholder='e.g. "Clean room 3"'
                                maxLength={500}
                                {...register("task")}
                                className={cn(errors.task && "border-red-500!")}
                            />
                            <p className="text-[11px] text-muted-foreground mt-1">Shown to the worker at the top of the job. Only this job.</p>
                            <FieldError message={errors.task?.message} />
                        </div>

                        <div>
                            <Textarea
                                {...register("description")}
                                placeholder="Brief description of the work required..."
                                className={cn(errors.description && "border-red-500!")}
                            />
                            <FieldError message={errors.description?.message} />
                        </div>

                        <div className="grid sm:grid-cols-2 gap-4">
                            <div>
                                <Label className="text-sm font-medium text-foreground mb-1.5 block">Client</Label>
                                {locked && (
                                    <div className="mb-2 flex items-center gap-2 bg-amber-50 border border-amber-200 rounded-lg px-3.5 py-2.5">
                                        <Lock size={13} className="text-amber-600 shrink-0" />
                                        <p className="text-xs text-amber-800">
                                            This shift has {lockedReason}, so the client is locked.
                                        </p>
                                    </div>
                                )}
                                <ClientCombobox
                                    value={selectedClient}
                                    onChange={setSelectedClient}
                                    disabled={locked}
                                />
                                {/* RHF doesn't track this field as a real input — this is
                                    what actually reaches the <Form>'s FormData on submit. */}
                                <Input type="hidden" name="client" value={selectedClient?._id ?? ''} />
                                <FieldError message={errors.client?.message} />
                            </div>

                            <div>
                                <h2 className="text-sm font-semibold text-foreground mb-4 flex items-center gap-2">
                                    Priority
                                </h2>
                                <RadioGroup defaultValue={job?.priority || "low"} className="w-fit pl-3 flex  flex-wrap" name='priority'>
                                    {[
                                        { value: 'low', label: 'Low Priority', className: "text-foreground" },
                                        { value: 'medium', label: 'Medium Priority', className: "text-amber-500" },
                                        { value: 'high', label: 'High Priority', className: "text-red-500" },
                                    ].map((item) => (
                                        <Field orientation="horizontal">
                                            <RadioGroupItem value={item.value} id={item.value} />
                                            <FieldContent>
                                                <FieldLabel htmlFor={item.value} className={
                                                    cn("font-medium flex flex-col justify-start items-start", item.className)
                                                }>
                                                    {item.label}
                                                    {/* <FieldDescription>
                                                        Standard spacing for most use cases.
                                                    </FieldDescription> */}
                                                </FieldLabel>
                                            </FieldContent>
                                        </Field>
                                    ))}
                                </RadioGroup>

                                {/* <FieldError message={errors.priority?.message} /> */}
                            </div>
                        </div>
                    </div>
                </div>

                {/* Location */}
                <div className="bg-card rounded-xl border border-[var(--border)] p-6">
                    <h2 className="text-sm font-semibold text-foreground mb-4 flex items-center gap-2">
                        <span className="w-5 h-5 rounded-full bg-[var(--primary)] text-white flex items-center justify-center text-[10px] font-bold">2</span>
                        Location
                    </h2>
                    <SearchLocation
                        defaultQuery={job?.location}
                        onSelect={(location) => {
                            setValue("location", location.siteName, { shouldValidate: true })
                            setValue(
                                "address",
                                // Google's formatted address already ends with the town and postcode —
                // appending them again stored "…Corsham SN13 0ES, UK, Corsham, SN13 0ES".
                location.address || [location.city, location.postcode].filter(Boolean).join(", "),
                                { shouldValidate: true }
                            )
                            setValue("coordinates", { lat: location.lat, lng: location.lng }, { shouldValidate: true })
                        }}
                    />
                    <FieldError message={errors.location?.message} />
                    {address && (
                        <>
                            <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
                                <MapPin size={12} className="text-muted-foreground" /> {address}
                            </p>
                            <p className="mt-1 text-[11px] text-muted-foreground">
                                Only the general area above is shown to workers before they're assigned — this exact address is used for directions once someone is.
                            </p>
                        </>
                    )}
                    {/* Coordinates/address ride along as hidden fields — <Form> submits from the
                        DOM, not RHF state, so they need real inputs to reach the action */}
                    <input type="hidden" name="address" value={address ?? ""} />
                    {coordinates && (
                        <input type="hidden" name="coordinates" value={JSON.stringify(coordinates)} />
                    )}

                    {/* Map placeholder */}
                    <div className="mt-3 h-36 rounded-xl bg-muted border border-border flex items-center justify-center overflow-hidden">
                        <div className="text-center">
                            <MapPin size={20} className="text-muted-foreground mx-auto mb-1" />
                            <p className="text-xs text-muted-foreground">Map preview will appear here</p>
                        </div>
                    </div>
                </div>

                {/* Date & Time */}
                <div className="bg-card rounded-xl border border-[var(--border)] p-6">
                    <h2 className="text-sm font-semibold text-foreground mb-4 flex items-center gap-2">
                        <span className="w-5 h-5 rounded-full bg-[var(--primary)] text-white flex items-center justify-center text-[10px] font-bold">3</span>
                        Date & Time
                    </h2>
                    {locked && (
                        <div className="mb-4 flex items-center gap-2 bg-amber-50 border border-amber-200 rounded-lg px-3.5 py-2.5">
                            <Lock size={13} className="text-amber-600 shrink-0" />
                            <p className="text-xs text-amber-800">
                                This shift has {lockedReason}, so its date, time, pay/charge rate, assigned workers, and checklist are locked — title, notes, and other details can still be changed.
                            </p>
                        </div>
                    )}
                    <div className="grid sm:grid-cols-3 gap-4">
                        <div>
                            <Input
                                label="Date"
                                type="date"
                                icon={<Calendar size={14} />}
                                readOnly={locked}
                                {...register("date")}
                                className={cn(errors.date && "border-red-500!",
                                    "max-w-fit w-full",
                                    locked && "opacity-60 cursor-not-allowed pointer-events-none bg-muted"
                                )}
                            />
                            <FieldError message={errors.date?.message} />
                        </div>

                        <div>
                            <Input
                                label="Start Time"
                                type="time"
                                icon={<Clock size={14} />}
                                readOnly={locked}
                                {...register("startTime")}
                                className={cn(errors.startTime && "border-red-500!",
                                    "max-w-fit w-full",
                                    locked && "opacity-60 cursor-not-allowed pointer-events-none bg-muted"

                                )}
                            />
                            <FieldError message={errors.startTime?.message} />
                        </div>

                        <div>
                            <Input
                                label="End Time"
                                type="time"
                                icon={<Clock size={14} />}
                                readOnly={locked}
                                {...register("endTime")}
                                className={cn(errors.endTime && "border-red-500!",
                                    "max-w-fit w-full",
                                    locked && "opacity-60 cursor-not-allowed pointer-events-none bg-muted"
                                )}
                            />
                            <FieldError message={errors.endTime?.message} />
                        </div>
                    </div>
                    {startTime && endTime && (
                        <div className="mt-3 bg-blue-50 border border-blue-100 rounded-lg px-4 py-2.5 flex items-center gap-2">
                            <Clock size={14} className="text-blue-500" />
                            <p className="text-sm text-blue-700">
                                <span className="font-semibold">
                                    {
                                        jobDuration(startTime, endTime)
                                    }
                                </span> shift duration
                            </p>
                        </div>
                    )}
                </div>

                {/* Workers */}
                <div className="bg-card rounded-xl border border-[var(--border)] p-6" id="assigned-worker">
                    <h2 className="text-sm font-semibold text-foreground mb-4 flex items-center gap-2">
                        <span className="w-5 h-5 rounded-full bg-[var(--primary)] text-white flex items-center justify-center text-[10px] font-bold">4</span>
                        Assign Workers
                    </h2>

                    {!locked && affectedWorkers.length > 0 && <p className="mb-3 p-2 rounded-lg bg-amber-50 text-xs text-amber-800">{affectedWorkers.map(w => w.fullname).join(", ")}: review projected weekly hours, overlap or availability before saving.</p>}
                    {!locked && planLoading && <p className="mb-2 text-xs text-muted-foreground">Checking projected workload…</p>}
                    {!locked && planError && <p className="mb-2 text-xs text-muted-foreground">Workload preview unavailable.</p>}
                    {locked && (
                        <div className="mb-4 flex items-center gap-2 bg-amber-50 border border-amber-200 rounded-lg px-3.5 py-2.5">
                            <Lock size={13} className="text-amber-600 shrink-0" />
                            <p className="text-xs text-amber-800">
                                This shift has {lockedReason}, so who's assigned is locked.
                            </p>
                        </div>
                    )}

                    <button
                        type="button"
                        disabled={locked}
                        onClick={() => setWorkerOpen(!workerOpen)}
                        className="w-full flex items-center justify-between h-9 px-3 border border-[var(--border)] rounded-lg text-sm text-muted-foreground hover:bg-muted transition-colors disabled:opacity-60 disabled:cursor-not-allowed disabled:hover:bg-transparent"
                    >
                        <span className="flex items-center gap-2">
                            <Users size={14} className="text-muted-foreground" />
                            {selectedWorkers.length > 0 ? `${selectedWorkers.length} worker${selectedWorkers.length > 1 ? 's' : ''} selected` : 'Select workers...'}
                        </span>
                        <ChevronDown size={14} className={`text-muted-foreground transition-transform ${workerOpen ? 'rotate-180' : ''}`} />
                    </button>

                    {/* Single hidden input carrying the whole array as JSON — matching
                        CreateJob.tsx's convention (one-per-worker with the same `name`
                        would just have the last duplicate win, and an empty selection
                        would render no input at all, silently failing to clear workers). */}
                    {selectedWorkers.length > 0 && (
                        <input type="hidden" name="workers" value={JSON.stringify(withCustomPayRates(selectedWorkers))} />
                    )}
                    <FieldError message={errors.workers?.message as string | undefined} />

                    {workerOpen && (
                        <div className="mt-2 border border-[var(--border)] rounded-xl overflow-hidden animate-fade-in">
                            {users.map((w, i) => {
                                const selected = selectedWorkers.find(sw => sw.email === w.email)
                                return (
                                    <button
                                        type="button"
                                        key={w._id}
                                        onClick={() => toggleWorker(w.email)}
                                        className={`w-full flex items-center gap-3 px-4 py-3 hover:bg-muted transition-colors border-b border-[var(--border)] last:border-0 ${selected ? 'bg-blue-50/40' : ''}`}
                                    >
                                        <Avatar initials={w.fullname.slice(0, 2)} size="sm" index={i} src={w.profilePhoto?.url} />
                                        <div className="flex-1 text-left">
                                            <p className="text-sm font-medium text-foreground">{w.fullname}</p>
                                            {plan?.workers.find(p => p.workerId === w._id) ? <PlanningHours worker={plan.workers.find(p => p.workerId === w._id)!} /> : <p className="text-xs text-muted-foreground">{w.role}</p>}
                                        </div>
                                        <div className={`w-5 h-5 rounded-full border-2 flex items-center justify-center transition-all ${selected ? 'bg-[var(--primary)] border-[var(--primary)]' : 'border-slate-300'}`}>
                                            {selected && <Check size={11} className="text-white" />}
                                        </div>
                                    </button>
                                )
                            })}
                        </div>
                    )}

                    {selectedWorkers.length > 0 && (
                        <div className="flex flex-wrap gap-2 mt-3">
                            {selectedWorkers.map(id => {
                                const w = users.find(w => w.email === id.email)
                                if (!w) return null
                                return (
                                    <div key={id.email} className="flex items-center gap-1.5 bg-blue-50 border border-blue-200 rounded-full pl-1.5 pr-2 py-0.5">
                                        <span className="text-xs font-medium text-blue-700">{w.fullname.split(' ')[0]}</span>
                                        {!locked && (
                                            <button type="button" onClick={() => toggleWorker(id.email)} className="text-blue-400 hover:text-blue-600">
                                                <X size={11} />
                                            </button>
                                        )}
                                    </div>
                                )
                            })}
                        </div>
                    )}
                </div>

                {/* Advanced — collapsed by default so the common case stays a short form */}
                <div className="bg-card rounded-xl border border-[var(--border)] overflow-hidden">
                    <button
                        type="button"
                        onClick={() => setAdvancedOpen(o => !o)}
                        className="w-full flex items-center justify-between px-6 py-4 hover:bg-muted/60 transition-colors"
                    >
                        <span className="flex items-center gap-2.5 min-w-0">
                            <Settings2 size={15} className="text-muted-foreground shrink-0" />
                            <span className="text-left min-w-0">
                                <span className="block text-sm font-semibold text-foreground">Advanced options</span>
                                <span className="block text-[11px] text-muted-foreground truncate">
                                    {advancedSummary}
                                </span>
                            </span>
                        </span>
                        <ChevronDown
                            size={15}
                            className={cn("text-muted-foreground transition-transform shrink-0", advancedOpen && "rotate-180")}
                        />
                    </button>

                    <AnimatePresence initial={false}>
                        {advancedOpen && (
                            <motion.div
                                initial={{ height: 0, opacity: 0 }}
                                animate={{ height: "auto", opacity: 1 }}
                                exit={{ height: 0, opacity: 0 }}
                                transition={{ duration: 0.25, ease: [0.4, 0, 0.2, 1] }}
                                style={{ overflow: "hidden" }}
                                className="min-w-0"
                            >
                                <div className="px-6 pb-6 pt-1 min-w-0 flex flex-col gap-6">
                                    <div className="h-px bg-[var(--border)]" />

                                    {/* Supervisor */}
                                    <div className="min-w-0">
                                        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">
                                            Supervisor
                                        </p>
                                        <p className="text-[11px] text-muted-foreground mb-2">
                                            The person workers should contact on site. Optional.
                                        </p>
                                        <div className="relative max-w-xs min-w-0">
                                            <select
                                                value={supervisor ?? ""}
                                                onChange={e => setValue("supervisor", e.target.value || undefined, { shouldValidate: true })}
                                                className="w-full h-10 pl-3 pr-8 border border-[var(--border)] rounded-lg text-sm text-foreground bg-card focus:outline-none focus:ring-2 focus:ring-[#3B82F6]/30 focus:border-[#3B82F6] appearance-none cursor-pointer transition-all"
                                            >
                                                <option value="">No supervisor assigned</option>
                                                {users.map(u => (
                                                    <option key={u._id} value={u._id}>{u.fullname}</option>
                                                ))}
                                            </select>
                                            <ChevronDown size={12} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground pointer-events-none" />
                                        </div>
                                        {supervisor && <input type="hidden" name="supervisor" value={supervisor} />}
                                    </div>

                                    {/* Internal notes — manager-only, never shown to workers. Worker-visible
                                        instructions stay in the main form (below) since that's the common
                                        case, not an edge case worth burying here. */}
                                    <div className="min-w-0 pt-6 border-t border-[var(--border)]">
                                        <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">
                                            Internal notes
                                        </p>
                                        <p className="text-[11px] text-muted-foreground mb-2">
                                            Internal only — never shown to workers.
                                        </p>
                                        <Textarea
                                            {...register("notes")}
                                            placeholder="Anything the team should know but workers shouldn't see..."
                                            rows={3}
                                        />
                                    </div>

                                    {/* Open shifts */}
                                    <div className="min-w-0 pt-6 border-t border-[var(--border)]">
                                        <div className="flex items-center justify-between gap-3 min-w-0">
                                            <div className="min-w-0">
                                                <p className="text-sm font-semibold text-foreground">Open to claims</p>
                                                <p className="text-[11px] text-muted-foreground mt-0.5">
                                                    Lets any worker claim an unfilled slot on this shift.
                                                </p>
                                            </div>
                                            <button
                                                type="button"
                                                role="switch"
                                                aria-checked={openToClaims}
                                                onClick={() => setValue("openToClaims", !openToClaims, { shouldValidate: true })}
                                                className={cn(
                                                    "relative w-11 h-6 rounded-full transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] focus-visible:ring-offset-1 shrink-0",
                                                    openToClaims ? "bg-[var(--primary)]" : "bg-muted"
                                                )}
                                            >
                                                <motion.span
                                                    layout
                                                    transition={{ type: "spring", stiffness: 500, damping: 35 }}
                                                    className={cn("absolute top-1 w-4 h-4 rounded-full bg-white shadow-sm", openToClaims ? "left-6" : "left-1")}
                                                />
                                            </button>
                                        </div>

                                        <AnimatePresence initial={false}>
                                            {openToClaims && (
                                                <motion.div
                                                    initial={{ opacity: 0, y: -6, height: 0 }}
                                                    animate={{ opacity: 1, y: 0, height: "auto" }}
                                                    exit={{ opacity: 0, y: -6, height: 0 }}
                                                    transition={{ duration: 0.18 }}
                                                    style={{ overflow: "hidden" }}
                                                    className="min-w-0"
                                                >
                                                    <div className="flex items-center justify-between gap-3 min-w-0 mt-4 pl-4 border-l-2 border-border">
                                                        <div className="min-w-0">
                                                            <p className="text-sm font-medium text-foreground">Require approval</p>
                                                            <p className="text-[11px] text-muted-foreground mt-0.5">
                                                                You approve each claim before the shift is theirs.
                                                            </p>
                                                        </div>
                                                        <button
                                                            type="button"
                                                            role="switch"
                                                            aria-checked={requiresApproval}
                                                            onClick={() => setValue("requiresApproval", !requiresApproval, { shouldValidate: true })}
                                                            className={cn(
                                                                "relative w-11 h-6 rounded-full transition-colors duration-200 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#3B82F6] focus-visible:ring-offset-1 shrink-0",
                                                                requiresApproval ? "bg-[var(--primary)]" : "bg-muted"
                                                            )}
                                                        >
                                                            <motion.span
                                                                layout
                                                                transition={{ type: "spring", stiffness: 500, damping: 35 }}
                                                                className={cn("absolute top-1 w-4 h-4 rounded-full bg-white shadow-sm", requiresApproval ? "left-6" : "left-1")}
                                                            />
                                                        </button>
                                                    </div>
                                                </motion.div>
                                            )}
                                        </AnimatePresence>
                                    </div>

                                    {/* Clock-in grace override */}
                                    <div className="min-w-0 pt-6 border-t border-[var(--border)]">
                                        <div className="max-w-xs min-w-0">
                                            <Input
                                                label="Clock-in grace period"
                                                type="number"
                                                min="0"
                                                max="240"
                                                placeholder="e.g. 30"
                                                {...register("clockInGraceMinutes", { valueAsNumber: true })}
                                                className={cn(errors.clockInGraceMinutes && "border-red-500!")}
                                            />
                                            <p className="text-[11px] text-muted-foreground mt-1">
                                                How early a worker can clock in. Leave blank to use your company setting.
                                            </p>
                                            <FieldError message={errors.clockInGraceMinutes?.message} />
                                        </div>
                                    </div>

                                    <div className="pt-6 border-t border-[var(--border)]" />

                                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-1">
                                        Clock-in location check
                                    </p>
                                    <p className="text-[11px] text-muted-foreground -mt-4">
                                        Overrides your company setting for this job only. Useful for sites with poor
                                        signal, or where workers move around a large area.
                                    </p>

                                    <div className="flex flex-col gap-2 min-w-0 -mt-2">
                                        {[
                                            {
                                                value: "",
                                                label: "Use company default",
                                                sub: "Whatever's set in Settings — recommended",
                                            },
                                            {
                                                value: "off",
                                                label: "No location check",
                                                sub: "Workers clock in from anywhere, nothing recorded",
                                            },
                                            {
                                                value: "warn",
                                                label: "Record and flag",
                                                sub: "Always lets them clock in, but flags it if they're off site",
                                            },
                                            {
                                                value: "enforce",
                                                label: "Require them on site",
                                                sub: "Blocks clock-in outside the radius — they'll need you to override it",
                                            },
                                        ].map(opt => (
                                            <Label
                                                key={opt.value}
                                                className={cn(
                                                    "flex items-start gap-3 px-4 py-3 rounded-xl border-2 cursor-pointer transition-all min-w-0",
                                                    (geofenceMode ?? "") === opt.value
                                                        ? "border-[var(--primary)] bg-[var(--primary)]/[0.03]"
                                                        : "border-[var(--border)] hover:border-slate-300"
                                                )}
                                            >
                                                <Input
                                                    type="radio"
                                                    className="sr-only"
                                                    checked={(geofenceMode ?? "") === opt.value}
                                                    onChange={() =>
                                                        setValue(
                                                            "geofenceMode",
                                                            (opt.value === "" ? undefined : (opt.value as "off" | "warn" | "enforce")),
                                                            { shouldValidate: true }
                                                        )
                                                    }
                                                />
                                                <span
                                                    className={cn(
                                                        "mt-0.5 w-4 h-4 rounded-full border-2 flex items-center justify-center shrink-0 transition-colors",
                                                        (geofenceMode ?? "") === opt.value
                                                            ? "border-[var(--primary)] bg-[var(--primary)]"
                                                            : "border-slate-300"
                                                    )}
                                                >
                                                    {(geofenceMode ?? "") === opt.value && (
                                                        <span className="w-1.5 h-1.5 rounded-full bg-white" />
                                                    )}
                                                </span>
                                                <span className="min-w-0">
                                                    <span className="block text-sm font-semibold text-foreground">{opt.label}</span>
                                                    <span className="block text-[11px] text-muted-foreground mt-0.5">{opt.sub}</span>
                                                </span>
                                            </Label>
                                        ))}
                                    </div>

                                    <AnimatePresence initial={false}>
                                        {geofenceMode && geofenceMode !== "off" && (
                                            <motion.div
                                                initial={{ opacity: 0, y: -6, height: 0 }}
                                                animate={{ opacity: 1, y: 0, height: "auto" }}
                                                exit={{ opacity: 0, y: -6, height: 0 }}
                                                transition={{ duration: 0.18 }}
                                                className="-mt-4 max-w-xs min-w-0"
                                            >
                                                <Input
                                                    label="Radius"
                                                    type="number"
                                                    min="25"
                                                    max="5000"
                                                    step="25"
                                                    placeholder="150"
                                                    icon={<MapPin size={13} />}
                                                    {...register("geofenceRadiusMeters", { valueAsNumber: true })}
                                                    className={cn(errors.geofenceRadiusMeters && "border-red-500!")}
                                                />
                                                <p className="text-[11px] text-muted-foreground mt-1">
                                                    Metres from the site. Phone GPS is often 50–100m out indoors, so anything
                                                    under 100m will flag people who are genuinely there.
                                                </p>
                                                <FieldError message={errors.geofenceRadiusMeters?.message} />
                                            </motion.div>
                                        )}
                                    </AnimatePresence>

                                    {!coordinates && geofenceMode && geofenceMode !== "off" && (
                                        <p className="-mt-4 text-xs text-amber-600">
                                            Pick a location above first — without map coordinates there's nothing to
                                            measure against, so this won't do anything.
                                        </p>
                                    )}
                                </div>
                            </motion.div>
                        )}
                    </AnimatePresence>
                </div>

                {/* Hidden inputs for geofence and open-shift toggles — rendered here,
                    outside the collapsible Advanced panel, since <Form> submits from
                    the DOM: living inside `{advancedOpen && ...}` meant these were
                    silently absent (and openToClaims/requiresApproval silently reset
                    to false) on any save made without opening Advanced options. */}
                {geofenceMode && <input type="hidden" name="geofenceMode" value={geofenceMode} />}
                {geofenceMode && geofenceMode !== "off" && geofenceRadius && (
                    <input type="hidden" name="geofenceRadiusMeters" value={String(geofenceRadius)} />
                )}
                <input type="hidden" name="openToClaims" value={String(openToClaims)} />
                <input type="hidden" name="requiresApproval" value={String(requiresApproval)} />
                <input type="hidden" name="checklist" value={JSON.stringify(checklist)} />
                {searchParams.get("returnTo")?.startsWith("/calendar?") && <input type="hidden" name="returnTo" value={searchParams.get("returnTo")!} />}
                {jobChangeRequestId && <input type="hidden" name="jobChangeRequestId" value={jobChangeRequestId} />}

                {/* Instructions & Attachments */}
                <div className="bg-card rounded-xl border border-[var(--border)] p-6">
                    <h2 className="text-sm font-semibold text-foreground mb-4 flex items-center gap-2">
                        <span className="w-5 h-5 rounded-full bg-[var(--primary)] text-white flex items-center justify-center text-[10px] font-bold">5</span>
                        Instructions & Attachments
                    </h2>
                    <Textarea
                        {...register("instructions")}
                        placeholder="Gate code, where to park, who to ask for..."
                        rows={4}
                        className={cn(errors.instructions && "border-red-500!")}
                    />
                    <p className="text-[11px] text-muted-foreground mt-1">Workers assigned to this job will see this.</p>
                    <FieldError message={errors.instructions?.message} />

                    <button type="button" className="mt-3 flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground border border-dashed border-slate-300 rounded-lg w-full py-3 px-4 hover:bg-muted transition-colors">
                        <Paperclip size={14} />
                        Attach files, documents or images
                    </button>
                </div>

                {/* Checklist */}
                <div className="bg-card rounded-xl border border-[var(--border)] p-6">
                    <h2 className="text-sm font-semibold text-foreground mb-1 flex items-center gap-2">
                        <ListChecks size={15} className="text-muted-foreground" />
                        Checklist
                    </h2>
                    <p className="text-[11px] text-muted-foreground mb-3">
                        Optional. Tasks workers can check off on-site — everyone assigned shares the same list.
                    </p>

                    {locked && (
                        <div className="mb-4 flex items-center gap-2 bg-amber-50 border border-amber-200 rounded-lg px-3.5 py-2.5">
                            <Lock size={13} className="text-amber-600 shrink-0" />
                            <p className="text-xs text-amber-800">
                                This shift has {lockedReason}, so the checklist is locked — it's a record of what was actually asked for on-site.
                            </p>
                        </div>
                    )}

                    <div className="flex flex-col gap-2">
                        {checklist.map((item, index) => (
                            <div key={item._id ?? index} className="flex items-center gap-2">
                                <Input
                                    value={item.text}
                                    readOnly={locked}
                                    onChange={e => {
                                        const next = [...checklist]
                                        next[index] = { ...next[index], text: e.target.value }
                                        setChecklist(next)
                                    }}
                                    placeholder="e.g. Clean the oven"
                                    className={cn("flex-1", locked && "opacity-60 cursor-not-allowed pointer-events-none bg-muted")}
                                />
                                {!locked && (
                                    <button
                                        type="button"
                                        onClick={() => setChecklist(checklist.filter((_, i) => i !== index))}
                                        className="w-8 h-8 shrink-0 rounded-lg flex items-center justify-center text-muted-foreground hover:bg-rose-50 hover:text-rose-600 transition-colors"
                                    >
                                        <Trash2 size={14} />
                                    </button>
                                )}
                            </div>
                        ))}
                    </div>

                    {!locked && (
                        <Button
                            type="button"
                            variant="outline"
                            size="sm"
                            className="mt-3"
                            onClick={() => setChecklist([...checklist, { text: "", done: false }])}
                        >
                            <Plus size={13} /> Add item
                        </Button>
                    )}
                </div>

                {/* Actions */}
                <div className="flex items-center gap-3 justify-end pt-2 pb-6">
                    <Button type="button" variant="outline" onClick={() => onNavigate(back.to)} disabled={isFormSubmitting}>
                        Cancel
                    </Button>
                    {/* Once a job is locked (completed/cancelled/already happened/
                        invoiced), its status is frozen — editing notes/workers/etc.
                        here must never flip it back to draft or published as a side
                        effect. "Save as Draft" only ever makes sense for a job that
                        hasn't happened yet, so it's hidden entirely; "Save changes"
                        resubmits the job's own current status instead of hardcoding
                        "published". Status changes a manager actually intends (e.g.
                        completed → cancelled) go through the dedicated Change Status
                        control on the job detail page, not this form. */}
                    {!locked && (
                        <Button type="button" variant="secondary" onClick={() => doSubmit("draft")} disabled={isFormSubmitting}>
                            {submittingAs === "draft" ? (
                                <>
                                    <Loader2 size={15} className="animate-spin" /> Saving…
                                </>
                            ) : (
                                <>
                                    <Save size={15} /> Save as Draft
                                </>
                            )}
                        </Button>
                    )}
                    <Button type="button" onClick={() => doSubmit(locked ? (job?.status ?? "published") : "published")} disabled={isFormSubmitting}>
                        {isFormSubmitting ? (
                            <>
                                <Loader2 size={15} className="animate-spin" /> Saving…
                            </>
                        ) : (
                            "Save changes"
                        )}
                    </Button>
                </div>
            </Form>
        </div>
    )
}
