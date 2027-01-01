import { useMediaQuery } from 'react-responsive'
import { RecurringScheduleCard } from '@/components/RecurringScheduleCard'
import { calendarJobLink } from '@/components/calendar/calendarLinks'
import { SaveAsTemplateDialog } from "@/components/job-templates/SaveAsTemplateDialog"
import AssignWorkersModal from '@/components/AssignWorkersModal'
import { Input } from '@/components/ui/input'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { backLinkState, useBackLink } from '@/hooks/useBackLink'
import { queryClient } from '@/lib/queryClient'
import { deleteJob, deleteJobAttachment, duplicateJob, manuallyAdjustAssignment, markAssignmentNoShow, resolveAssignmentBreak, reviewAssignmentOvertime, reviewMissedShiftRequest, reviewOpenShiftClaim, updateAssignmentPayRate, updateJobWorkers, uploadJobAttachment } from '@/utils/api-request-functions'
import customFetch from '@/utils/customFetch'
import { formatDate, formatDuration, getShiftProgress } from '@/utils/date'
import { formatCurrency } from '@/utils/format'
import { buildMapUrl, MAP_SERVICES, type MapService } from '@/utils/mapLinks'
import { useMutation, useQuery } from '@tanstack/react-query'
import dayjs from 'dayjs'
import {
    LayoutTemplate, Phone,
    AlertCircle,
    Ban, Banknote, Bot,
    Briefcase,
    Building2,
    Calendar,
    Check,
    CheckCircle2,
    ChevronLeft,
    ChevronRight,
    CircleCheck,
    Clock,
    Coffee,
    Copy,
    Download,
    Edit,
    FileText,
    Flag,
    ListChecks,
    Loader2,
    Lock,
    LogIn, LogOut,
    MapPin,
    MapPinOff,
    MoreHorizontal,
    Navigation,
    Paperclip,
    Pencil,
    Play,
    Plus,
    Receipt,
    Repeat2,
    Send,
    ShieldCheck,
    SquareX,
    Star,
    StickyNote,
    Timer,
    Trash2,
    TriangleAlert,
    UserMinus,
    Users,
    X,
    XCircle,
    XOctagon
} from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import toast from 'react-hot-toast'
import { Link, useNavigate, useParams } from 'react-router'
import { runUndoable } from '@/utils/undoable'
import { Avatar, Card, Divider, PriorityBadge, StarRating, StatusBadge } from '../components/ui'
import { singleJob } from './EditJobPage'

// Same key as the worker app's JobDetailspage.tsx — if the same person uses
// both, their preferred map service carries over.
const PREFERRED_MAP_STORAGE_KEY = "preferredMapService"

import { Button } from '@/components/ui/button'
import {
    Dialog,
    DialogClose,
    DialogContent,
    DialogDescription,
    DialogFooter,
    DialogHeader,
    DialogTitle,
    DialogTrigger,
} from '@/components/ui/dialog'
import { Label } from '@/components/ui/label'
import { Sheet, SheetContent, SheetTrigger } from '@/components/ui/sheet'
import { Textarea } from '@/components/ui/textarea'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import { cn } from '@/lib/utils'
import { getInitials } from '@/utils/getInitials'
import { isJobLocked } from '@/utils/jobLock'
import { parseRateInput } from '@/utils/workerPay'
import type { ActivityType, CreateJobForm } from '@/utils/types'
import type { LucideIcon } from "lucide-react"

export const recordFormatUI: Record<ActivityType, { icon: LucideIcon; className: string; label: string }> = {
    // ── Job lifecycle ──────────────────────────────────────────────
    job_created: { icon: FileText, className: "bg-slate-400", label: "created this job" },
    job_updated: { icon: Pencil, className: "bg-amber-500", label: "updated this job" },
    job_published: { icon: Send, className: "bg-[var(--primary)]", label: "published this job" },
    job_cancelled: { icon: XCircle, className: "bg-red-500", label: "cancelled this job" },
    job_deleted: { icon: Trash2, className: "bg-red-600", label: "deleted this job" },
    job_completed: { icon: CircleCheck, className: "bg-emerald-600", label: "job completed" },

    // ── Staffing ───────────────────────────────────────────────────
    workers_assigned: { icon: Users, className: "bg-violet-500", label: "assigned workers" },
    worker_unassigned: { icon: UserMinus, className: "bg-orange-500", label: "removed a worker" },

    // ── Open shifts ────────────────────────────────────────────────
    assignment_claimed: { icon: Users, className: "bg-violet-400", label: "claimed this shift" },
    assignment_claim_approved: { icon: CheckCircle2, className: "bg-emerald-500", label: "approved the claim" },
    assignment_claim_declined: { icon: XOctagon, className: "bg-red-400", label: "declined the claim" },

    // ── Worker responses ───────────────────────────────────────────
    assignment_accepted: { icon: CheckCircle2, className: "bg-emerald-500", label: "accepted" },
    assignment_declined: { icon: XOctagon, className: "bg-red-400", label: "declined" },

    // ── Shift progress ─────────────────────────────────────────────
    assignment_in_progress: { icon: Play, className: "bg-blue-500", label: "started work" },
    assignment_checked_in: { icon: LogIn, className: "bg-blue-500", label: "clocked in" },
    assignment_break_started: { icon: Coffee, className: "bg-amber-400", label: "started a break" },
    assignment_break_ended: { icon: Play, className: "bg-amber-500", label: "ended their break" },
    assignment_checked_out: { icon: LogOut, className: "bg-emerald-500", label: "clocked out" },
    assignment_completed: { icon: CheckCircle2, className: "bg-emerald-600", label: "completed the shift" },
    assignment_cancelled: { icon: Ban, className: "bg-slate-500", label: "assignment cancelled" },
    assignment_auto_completed: { icon: Bot, className: "bg-slate-400", label: "auto-completed by system" },
    assignment_overtime_flagged: { icon: TriangleAlert, className: "bg-orange-500", label: "flagged overtime for review" },
    assignment_overtime_reviewed: { icon: Flag, className: "bg-slate-500", label: "reviewed overtime" },
    assignment_manually_adjusted: { icon: Pencil, className: "bg-blue-500", label: "recorded hours manually" },
    assignment_no_show: { icon: Ban, className: "bg-rose-500", label: "marked as a no-show" },
    assignment_pay_rate_changed: { icon: Banknote, className: "bg-blue-500", label: "changed a pay rate" },

    // ── Misc ───────────────────────────────────────────────────────
    note_added: { icon: StickyNote, className: "bg-sky-500", label: "added a note" },
}

interface PopulatedRef {
    _id: string
    fullname: string
}

// Matches the GET /activity-logs/:id response — actor and workers come back
// populated with fullname, worker (singular) does not (denormalised for
// querying only, never displayed).
interface ActivityLogEntry {
    _id: string
    job: string
    type: ActivityType
    assignment?: string
    worker?: string
    workers?: PopulatedRef[]
    actor?: PopulatedRef | null
    isSystem?: boolean
    jobDate?: string
    changes?: { field: string; from: unknown; to: unknown }[]
    // Mixed by design — shape varies per event type. assignment_checked_in
    // carries geo-verification fields (see CheckInMetadata below); other
    // event types may put unrelated things here.
    metadata?: Record<string, unknown>
    createdAt: string
    updatedAt: string
}

interface CheckInMetadata {
    minutesLate?: number
    location?: string
    distanceMeters?: number
    flagged?: boolean
    accuracy?: number | null
}

type AssignedWorker = CreateJobForm["workers"][number]

/** "Sam", "Sam and Jordan", "Sam, Jordan and 2 others" — workers still on the job. */
function liveWorkerNames(workers: { fullname?: string; status?: string }[] | undefined) {
    const names = (workers ?? [])
        .filter(w => !["declined", "cancelled"].includes(w.status ?? ""))
        .map(w => (w.fullname ?? "").split(" ")[0])
        .filter(Boolean)
    if (names.length <= 2) return names.join(" and ")
    return `${names.slice(0, 2).join(", ")} and ${names.length - 2} other${names.length - 2 === 1 ? "" : "s"}`
}

function getWorkerBreakMinutes(w: AssignedWorker): number {
    if (!w.breaks?.length) return 0
    const now = dayjs()
    return w.breaks.reduce((total, b) => {
        const start = dayjs(b.startedAt)
        const end = b.endedAt ? dayjs(b.endedAt) : now
        return total + Math.max(end.diff(start, "minute"), 0)
    }, 0)
}

// Trusts the backend's hoursWorked once a shift is checked out (it may factor
// in things this component doesn't know about); computes live from
// checkedInAt otherwise, so an in-progress shift still shows a real number.
function getWorkerMinutes(w: AssignedWorker): number {
    if (w.checkedOutAt && w.hoursWorked) return w.hoursWorked * 60
    if (!w.checkedInAt) return 0
    const start = dayjs(w.checkedInAt)
    const end = w.checkedOutAt ? dayjs(w.checkedOutAt) : dayjs()
    const totalMinutes = Math.max(end.diff(start, "minute"), 0)
    return Math.max(totalMinutes - getWorkerBreakMinutes(w), 0)
}

function describeActivity(entry: ActivityLogEntry): React.ReactNode {
    const type = entry.type ?? 'job_updated'
    const ui = recordFormatUI[type] ?? recordFormatUI.job_updated

    // actor is the worker themselves for self-service events (accept, check-in,
    // break, ...) and the admin/manager for job-level events — already the
    // right "who did this" field for every event type.
    const subject = entry.actor?.fullname ?? "System"

    // workers_assigned is the one batch event — actor did the assigning,
    // but which workers were assigned is worth naming, not just implying.
    const assignedNames = type === 'workers_assigned' ? entry.workers?.map(w => w.fullname).filter(Boolean) : undefined

    // Geo-verification details attached to check-ins — surface them so a
    // late or off-site check-in doesn't get buried in an unread metadata blob.
    const checkIn = type === 'assignment_checked_in' ? (entry.metadata as CheckInMetadata | undefined) : undefined
    const hasCheckInDetail = !!checkIn && (
        checkIn.flagged || (checkIn.minutesLate ?? 0) > 0 || checkIn.distanceMeters != null
        || checkIn.accuracy != null || !!checkIn.location
    )

    return (
        <div className='relative  ml-2 -mb-px'>
            <span className="absolute h-full w-px bg-muted left-1.5 top-0"></span>
            <span className='flex items-center space-x-1.5  py-4 '>
                <span className={cn("size-4 relative z-10 rounded-full flex items-center justify-center shadow-sm", ui.className)}>
                    <ui.icon className={cn(
                        "rounded-full ",

                    )}
                        size={10}
                    ></ui.icon>

                </span>

                <span className="font-semibold text-foreground">{subject} </span>{" "}
                <span className="text-muted-foreground">
                    {ui?.label ?? type}
                    {assignedNames?.length ? `: ${assignedNames.join(", ")}` : ""}
                </span>
            </span>
            <p className="pl-5 text-[10px] text-muted-foreground mt-0.5 font-medium">{dayjs(entry.createdAt).format("DD/MM h:mm A")}</p>

            {hasCheckInDetail && (
                <div className="pl-5 mt-1 flex flex-wrap items-center gap-1.5">
                    {checkIn.flagged && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-red-600 bg-red-50 px-1.5 py-0.5 rounded-full">
                            <AlertCircle size={9} /> Flagged
                        </span>
                    )}
                    {(checkIn.minutesLate ?? 0) > 0 && (
                        <span className="text-[10px] font-medium text-amber-600">
                            {checkIn.minutesLate}m late
                        </span>
                    )}
                    {checkIn.distanceMeters != null && (
                        <span className="text-[10px] text-muted-foreground">
                            ~{Math.round(checkIn.distanceMeters)}m from site
                        </span>
                    )}
                    {checkIn.location && (
                        <span className="text-[10px] text-muted-foreground">
                            near {checkIn.location}
                        </span>
                    )}
                    {checkIn.accuracy != null && (
                        <span className="text-[10px] text-slate-300">
                            (±{Math.round(checkIn.accuracy)}m GPS accuracy)
                        </span>
                    )}
                </div>
            )}
        </div>
    )
}
export function JobDetail() {
    const id = useParams().id
    const navigate = useNavigate()
    const onNavigate = (path: string, state?: object) => navigate(path, state ? { state } : undefined)
    const job = useQuery(singleJob(id))?.data?.job!
    const isDesktop = useMediaQuery({ minWidth: 1024 })
    const attachmentInputRef = useRef<HTMLInputElement>(null)

    // Which invoice(s), if any, already cover this job's billable work.
    // Fixed-price jobs track billing on the Job itself; hourly jobs track it
    // per-worker on their JobAssignment instead (two workers' hours can even
    // end up on different invoices), so those are grouped by invoice id and
    // labelled with whichever worker(s) they cover.
    const invoiceLinks = job?.chargeType === 'fixed'
        ? (job.billingStatus === 'invoiced' && job.invoice ? [{ invoiceId: job.invoice, label: 'View Invoice' }] : [])
        : (() => {
            const byInvoice = new Map<string, string[]>()
            for (const w of job?.workers ?? []) {
                if (w.billingStatus === 'invoiced' && w.invoice) {
                    byInvoice.set(w.invoice, [...(byInvoice.get(w.invoice) ?? []), w.fullname])
                }
            }
            return Array.from(byInvoice.entries()).map(([invoiceId, names]) => ({
                invoiceId,
                label: byInvoice.size > 1 ? `View Invoice — ${names.join(', ')}` : 'View Invoice',
            }))
        })()
    const { data, isLoading } = useQuery({
        queryKey: ["activity", id],
        queryFn: async (): Promise<any> => {
            const { data } = await customFetch.get(`/activity-logs/${id}`)
            return data
        }
    })
    const assignedWorkers = job?.workers ?? []
    console.log("assign workers :", assignedWorkers)

    const anyWorkerInProgress = assignedWorkers.some(w => w.status === "in-progress")

    // Ticks the shift-progress bar below forward every 30s while someone's
    // actually clocked in — no point re-rendering once everyone's finished.
    const [, forceProgressTick] = useState(0)
    useEffect(() => {
        if (!anyWorkerInProgress) return
        const id = setInterval(() => forceProgressTick(t => t + 1), 30_000)
        return () => clearInterval(id)
    }, [anyWorkerInProgress])

    const [preferredMap, setPreferredMap] = useState<MapService>(
        () => (localStorage.getItem(PREFERRED_MAP_STORAGE_KEY) as MapService | null) ?? "google"
    )
    const chooseMapService = (service: MapService) => {
        setPreferredMap(service)
        localStorage.setItem(PREFERRED_MAP_STORAGE_KEY, service)
    }
    const directionsHref = buildMapUrl(preferredMap, {
        lat: job?.coordinates?.lat,
        lng: job?.coordinates?.lng,
        address: job?.address || job?.location,
    })

    const [showApproveModal, setShowApproveModal] = useState(false)
    const [showAssignWorkersModal, setShowAssignWorkersModal] = useState(false)

    const [saveTemplateOpen, setSaveTemplateOpen] = useState(false)
    const duplicateJobMutation = useMutation({
        mutationFn: duplicateJob,
        onSuccess: (res) => {
            queryClient.invalidateQueries({ queryKey: ["jobs"] })
            toast.success("Duplicated as a draft. Set the date and check the details.")
            // Straight to the copy's edit page — a duplicate almost always
            // needs a new date before it's useful.
            const newId = res?.data?.job?._id
            if (newId) navigate(`/jobs/${newId}/edit`, { state: backLinkState(job?.title ?? "Job") })
        },
        onError: (error) => {
            console.error(error)
            toast.error("Failed to duplicate job")
        },
    })

    const uploadAttachmentMutation = useMutation({
        mutationFn: (file: File) => uploadJobAttachment({ jobId: id!, file }),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["job", id] })
            toast.success("Attachment uploaded")
        },
        onError: () => toast.error("Couldn't upload the attachment — try again."),
    })

    const deleteAttachmentMutation = useMutation({
        mutationFn: () => deleteJobAttachment(id!),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["job", id] })
            toast.success("Attachment removed")
        },
        onError: () => toast.error("Couldn't remove the attachment — try again."),
    })

    const removeWorkerMutation = useMutation({
        // Works from the latest cached list, not the one from when the button
        // was pressed: with Undo, several removals can be waiting at once.
        mutationFn: (worker: typeof assignedWorkers[number]) => {
            const current = queryClient.getQueryData<{ job: CreateJobForm }>(["job", id])?.job?.workers ?? assignedWorkers
            return updateJobWorkers(
                id!,
                current.filter(w => w.email !== worker.email),
                `${worker.fullname} removed from this job`
            )
        },
    })

    // Removing a worker: off the list straight away, sent after the Undo toast.
    const removeWorkerWithUndo = (worker: typeof assignedWorkers[number]) => {
        const key = ["job", id]
        runUndoable({
            message: `${worker.fullname} removed from this job`,
            detail: "They won't be told until this closes",
            apply: () => queryClient.setQueryData<{ job: CreateJobForm }>(key, old =>
                old && { ...old, job: { ...old.job, workers: (old.job.workers ?? []).filter(w => w.email !== worker.email) } }),
            revert: () => queryClient.setQueryData<{ job: CreateJobForm }>(key, old =>
                old && { ...old, job: { ...old.job, workers: [...(old.job.workers ?? []).filter(w => w.email !== worker.email), worker] } }),
            commit: () => removeWorkerMutation.mutateAsync(worker),
            onError: () => queryClient.invalidateQueries({ queryKey: key }),
        })
    }

    // Approve/decline a self-claimed open shift that's waiting on this
    // manager's sign-off (job.requiresApproval) — distinct from removing a
    // worker outright, and only ever offered for pendingApproval rows.
    const reviewClaimMutation = useMutation({
        mutationFn: ({ assignmentId, approve }: { assignmentId: string; approve: boolean }) =>
            reviewOpenShiftClaim(assignmentId, approve),
    })

    // Overtime review — a worker who clocked more time than the job's
    // schedule allows sits at overtimeStatus "pending" until a manager
    // approves the extra time, rejects it (caps pay back to schedule), or
    // sets a specific adjusted figure. Independent per worker, so one
    // flagged assignment never blocks resolving (or approving) another.
    const overtimeMutation = useMutation({
        mutationFn: ({ assignmentId, decision, approvedMinutes, checkedOutAt, managerNotes }: {
            assignmentId: string
            decision: "approve" | "reject" | "adjust" | "correct_finish_time"
            approvedMinutes?: number
            checkedOutAt?: string
            managerNotes?: string
        }) => reviewAssignmentOvertime(assignmentId, decision, { approvedMinutes, checkedOutAt, managerNotes }),
        onSuccess: () => setAdjustingId(null),
    })
    // A worker's unfinished break (closeAssignmentAutomatically.ts leaves it
    // unresolved rather than guessing an end time) is a separate action from
    // the overtime decision above — resolving it is required before
    // approve/reject/adjust will run.
    const resolveBreakMutation = useMutation({
        mutationFn: ({ assignmentId, endedAt, cancelled, managerNotes }: {
            assignmentId: string
            endedAt?: string
            cancelled?: boolean
            managerNotes: string
        }) => resolveAssignmentBreak(assignmentId, { endedAt, cancelled, managerNotes }),
        onSuccess: () => setAdjustingId(null),
    })
    const [adjustingId, setAdjustingId] = useState<string | null>(null)
    // Reject-overtime confirm: a 10s CSS-driven countdown bar (animate-shrink-10s,
    // same pattern as JobCard's error-toast bar) auto-rejects when it finishes;
    // closing the dialog early unmounts the bar, so onAnimationEnd never fires.
    const [rejectingId, setRejectingId] = useState<string | null>(null)
    const [adjustMode, setAdjustMode] = useState<"adjust" | "correct_finish_time" | "resolve_break">("adjust")
    const [adjustHours, setAdjustHours] = useState("")
    const [correctedFinishAt, setCorrectedFinishAt] = useState("")
    const [breakEndedAt, setBreakEndedAt] = useState("")
    const [breakCancelled, setBreakCancelled] = useState(false)
    const [actionReason, setActionReason] = useState("")

    // Missed-shift review — the opposite case from overtime above: a worker
    // who never clocked in at all. markMissedShifts.ts (backend cron) flags
    // it, the worker self-reports hours from the app, and this resolves
    // that request. Independent per worker, same as overtime.
    const missedShiftMutation = useMutation({
        mutationFn: ({ assignmentId, decision, approvedStartTime, approvedEndTime, reviewNote }: {
            assignmentId: string
            decision: "approve" | "decline"
            approvedStartTime?: string
            approvedEndTime?: string
            reviewNote?: string
        }) => reviewMissedShiftRequest(assignmentId, decision, { approvedStartTime, approvedEndTime, reviewNote }),
    })
    const [missedShiftTimes, setMissedShiftTimes] = useState<Record<string, { start: string; end: string }>>({})
    const [missedShiftNotes, setMissedShiftNotes] = useState<Record<string, string>>({})

    // Manual hours entry — for a shift with missing/wrong clock data (phone
    // died, forgot to clock in/out) rather than the overtime-review flow
    // above, which only ever applies to a shift that already clocked both
    // in and out and ran long.
    const [manualEntryWorker, setManualEntryWorker] = useState<AssignedWorker | null>(null)
    const [manualHours, setManualHours] = useState("")
    const [manualDate, setManualDate] = useState("")
    const [manualReason, setManualReason] = useState("")
    const manualAdjustMutation = useMutation({
        mutationFn: ({ assignmentId, hoursWorked, reason, workDate }: {
            assignmentId: string
            hoursWorked: number
            reason: string
            workDate?: string
        }) => manuallyAdjustAssignment(assignmentId, hoursWorked, reason, workDate),
        onSuccess: () => {
            setManualEntryWorker(null)
            setManualHours("")
            setManualDate("")
            setManualReason("")
        },
    })
    const openManualEntry = (w: AssignedWorker) => {
        setManualEntryWorker(w)
        setManualHours(job?.minutes ? (job.minutes / 60).toFixed(2) : "")
        setManualDate(job?.date ? dayjs(job.date).format("YYYY-MM-DD") : "")
        setManualReason("")
    }

    // Per-worker pay rate — Time Logs card's own row action, separate from
    // the create/edit-job wizard. Seeded from the worker's current rate
    // (custom or default) every time it opens, same as the manual-entry
    // dialog above, so it never goes stale from an earlier open.
    const [payRateWorker, setPayRateWorker] = useState<AssignedWorker | null>(null)
    const [payRateInput, setPayRateInput] = useState("")
    const payRateMutation = useMutation({
        mutationFn: ({ assignmentId, rate }: { assignmentId: string; rate: number | null }) =>
            updateAssignmentPayRate(assignmentId, rate),
        onSuccess: () => setPayRateWorker(null),
    })
    const openPayRateEditor = (w: AssignedWorker) => {
        setPayRateWorker(w)
        setPayRateInput(String(w.payRate ?? job?.payRate ?? 0))
    }

    // No-show — the mirror of manual hours entry above: the worker was
    // scheduled and never showed at all, as opposed to having worked but
    // missing clock data. Only offered for a worker who never clocked in.
    const [noShowWorker, setNoShowWorker] = useState<AssignedWorker | null>(null)
    const [noShowReason, setNoShowReason] = useState("")
    const noShowMutation = useMutation({
        mutationFn: ({ assignmentId, reason }: { assignmentId: string; reason: string }) =>
            markAssignmentNoShow(assignmentId, reason),
        onSuccess: () => {
            setNoShowWorker(null)
            setNoShowReason("")
        },
    })

    // Geofence inline editor — seeded from `job` fresh every time it opens
    // (not just on mount), so it can't go stale after other edits refetch
    // the job in the background.
    const [geofenceEditOpen, setGeofenceEditOpen] = useState(false)
    const [geofenceModeInput, setGeofenceModeInput] = useState<"" | "off" | "warn" | "enforce">("")
    const [geofenceRadiusInput, setGeofenceRadiusInput] = useState(150)

    const openGeofenceEditor = (open: boolean) => {
        if (open) {
            setGeofenceModeInput(job?.geofenceMode ?? "")
            setGeofenceRadiusInput(job?.geofenceRadiusMeters ?? 150)
        }
        setGeofenceEditOpen(open)
    }

    const updateGeofenceMutation = useMutation({
        // null (not undefined/omitted) so "Use company default" actually
        // clears an existing override server-side, rather than the field
        // just being left untouched by an allowlist-style PATCH handler.
        mutationFn: () => customFetch.patch(`/jobs/${id}`, {
            geofenceMode: geofenceModeInput || null,
            geofenceRadiusMeters: geofenceModeInput && geofenceModeInput !== "off" ? geofenceRadiusInput : null,
        }),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["job", id] })
            toast.success("Clock-in policy updated")
            setGeofenceEditOpen(false)
        },
        onError: () => toast.error("Couldn't update clock-in policy. Try again."),
    })



    // Falls back to this when the worker picked a reason but left the free-text
    // note blank — a plain enum value like "job_took_longer" isn't fit to show.
    const CLOCK_OUT_REASON_LABELS: Record<string, string> = {
        on_time: "Clocked out on time",
        job_took_longer: "Job took longer than expected",
        manager_asked_to_stay: "Asked by a manager to stay",
        forgot_to_clock_out: "Forgot to clock out",
        auto_closed: "Auto-closed by the system",
        other: "Other",
    }

    const MISSED_SHIFT_REASON_LABELS: Record<string, string> = {
        phone_died: "Phone died",
        no_signal: "No signal",
        forgot_to_clock_in: "Forgot to clock in",
        other: "Other",
    }

    // Job-level status only (draft/published/completed/cancelled) — distinct
    // from a worker's own assignment status, which this same `status` field
    // is also reused for elsewhere (see the note on CreateJobForm's status
    // enum in schemas.ts). Anyone who can see this page is already an admin
    // or manager (workers are redirected to /worker), so no extra role gate.
    const [statusEditOpen, setStatusEditOpen] = useState(false)
    // Second entry point (Actions card) — independent open-state from the
    // hero badge's popover, since Radix positions PopoverContent relative to
    // its own trigger; sharing one boolean would pop both open together.
    const [statusEditOpenActions, setStatusEditOpenActions] = useState(false)
    const JOB_STATUSES: { value: "draft" | "published" | "completed" | "cancelled"; label: string }[] = [
        { value: "draft", label: "Draft" },
        { value: "published", label: "Published" },
        // { value: "completed", label: "Completed" },
        // { value: "cancelled", label: "Cancelled" },
    ]

    const updateStatusMutation = useMutation({
        mutationFn: (status: string) => customFetch.patch(`/jobs/${id}`, { status }),
        onSuccess: () => {
            queryClient.invalidateQueries({ queryKey: ["job", id] })
            queryClient.invalidateQueries({ queryKey: ["jobs"] })
            toast.success("Job status updated")
            setStatusEditOpen(false)
        },
        onError: (err: any) =>
            toast.error(err.response?.data?.msg ?? err.response?.data?.message ?? "Couldn't update job status. Try again."),
    })

    // Cancelling: shown as cancelled straight away, but only sent (and the
    // workers told) once the Undo toast closes. A cancelled job can't be
    // re-published, so this short window is the only way back.
    const cancelJobWithUndo = () => {
        const key = ["job", id]
        const before = queryClient.getQueryData<{ job: CreateJobForm }>(key)
        const names = liveWorkerNames(before?.job?.workers)
        runUndoable({
            message: "Job cancelled",
            detail: names ? `${names} won't be told until this closes` : undefined,
            apply: () => {
                queryClient.cancelQueries({ queryKey: key })
                queryClient.setQueryData<{ job: CreateJobForm }>(key, old => old && { ...old, job: { ...old.job, status: "cancelled" } })
            },
            revert: () => queryClient.setQueryData(key, before),
            commit: () => updateStatusMutation.mutateAsync("cancelled"),
            onError: () => queryClient.invalidateQueries({ queryKey: key }),
        })
    }

    // deleteJob itself already toasts success/error and invalidates
    // ["jobs"]/["job", id] — this only needs to navigate away on success and
    // leave the dialog open on failure (e.g. a worker already clocked in)
    // so the user sees why and can cancel instead of losing the job either way.
    const deleteJobMutation = useMutation({
        mutationFn: () => deleteJob(id!),
        onSuccess: () => {
            setDeleteJobModalOpen(false)
            navigate("/jobs")
        },
    })

    // Total minutes across all workers — trusts hoursWorked for a checked-out
    // shift, computes live (minus breaks) for one still in progress.
    const totalMinutes = assignedWorkers.reduce((sum, w) => sum + getWorkerMinutes(w), 0)
    const avgRate = assignedWorkers.length
        ? assignedWorkers.reduce((sum, w) => sum + (w.payRate || 0), 0) / assignedWorkers.length
        : 0
    const estimatedCost = assignedWorkers.reduce((sum, w) => {
        if (w.checkedOutAt && w.totalPay) return sum + w.totalPay
        return sum + (getWorkerMinutes(w) / 60) * (w.payRate || 0)
    }, 0)
    const overtimeWorkersCount = job?.minutes
        ? assignedWorkers.filter(w => !!w.checkedInAt && getWorkerMinutes(w) > job.minutes!).length
        : 0

    // Real backend flag (assignment.overtimeStatus), not just the client-side
    // "worked longer than scheduled" heuristic above — this is what actually
    // gates payroll, and what a manager needs to resolve before approving.
    const pendingOvertimeWorkers = assignedWorkers.filter(w => w.overtimeStatus === "pending")

    // Action buttons for one worker's time log — shared by the desktop table
    // row and the phone card so the two can't drift apart.
    const timeLogActions = (w: (typeof assignedWorkers)[number], labelled = false) => (
                <div className="flex items-center gap-1 shrink-0">
                    <Tooltip>
                        <TooltipTrigger asChild>
                            <button
                                type="button"
                                onClick={e => { e.stopPropagation(); openManualEntry(w) }}
                                className={cn("h-7 rounded-lg flex items-center justify-center gap-1 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors shrink-0", labelled ? "px-2 text-xs font-semibold border border-[var(--border)]" : "w-7")}
                            >
                                <Pencil size={13} />{labelled && "Record hours"}
                            </button>
                        </TooltipTrigger>
                        <TooltipContent>Record hours worked</TooltipContent>
                    </Tooltip>
                    {["pending", "accepted"].includes(w.status ?? "") && !isJobLocked(job) && (
                        <Tooltip>
                            <TooltipTrigger asChild>
                                <button
                                    type="button"
                                    onClick={e => { e.stopPropagation(); openPayRateEditor(w) }}
                                    className={cn("h-7 rounded-lg flex items-center justify-center gap-1 text-muted-foreground hover:bg-muted hover:text-foreground transition-colors shrink-0", labelled ? "px-2 text-xs font-semibold border border-[var(--border)]" : "w-7")}
                                >
                                    <Banknote size={13} />{labelled && "Pay rate"}
                                </button>
                            </TooltipTrigger>
                            <TooltipContent>
                                {w.payRateIsCustom ? `${formatCurrency(w.payRate ?? 0)}/hr · own rate` : "Set own pay rate"}
                            </TooltipContent>
                        </Tooltip>
                    )}
                    {!w.checkedInAt && !["completed", "cancelled", "declined"].includes(w.status ?? "") && (
                        <Tooltip>
                            <TooltipTrigger asChild>
                                <button
                                    type="button"
                                    onClick={e => { e.stopPropagation(); setNoShowWorker(w); setNoShowReason("") }}
                                    className={cn("h-7 rounded-lg flex items-center justify-center gap-1 text-muted-foreground hover:bg-rose-50 hover:text-rose-600 transition-colors shrink-0", labelled ? "px-2 text-xs font-semibold border border-[var(--border)]" : "w-7")}
                                >
                                    <Ban size={13} />{labelled && "No-show"}
                                </button>
                            </TooltipTrigger>
                            <TooltipContent>Mark as no-show</TooltipContent>
                        </Tooltip>
                    )}
                </div>
    )

    const pendingMissedShiftWorkers = assignedWorkers.filter(w => w.missedShiftReviewStatus === "pending")
    const back = useBackLink({ to: "/jobs", label: "Jobs" })
    const [deleteJobModalOpen, setDeleteJobModalOpen] = useState<boolean>(false);
    // ── Redesign: layout helpers ─────────────────────────────────────────
    // On phones the page splits into three tabs (Details / Time & pay /
    // Activity) instead of one very long scroll; from lg up every section
    // shows in the two-column layout, so the tab only hides things below lg.
    const [mobileTab, setMobileTab] = useState<"details" | "pay" | "activity">("details")
    const tabSection = (tab: typeof mobileTab) => cn("flex flex-col gap-5", mobileTab !== tab && "hidden lg:flex")
    const [moreOpen, setMoreOpen] = useState(false)
    const [moreSheetOpen, setMoreSheetOpen] = useState(false)

    // The one thing to do next — header button on desktop, sticky bar on phones.
    const primaryAction: { label: string; icon: LucideIcon; onClick: () => void } | null =
        job?.status === "completed"
            ? invoiceLinks.length > 0
                ? { label: invoiceLinks.length > 1 ? "View invoices" : "View invoice", icon: Receipt, onClick: () => onNavigate(`/invoices/${invoiceLinks[0].invoiceId}`, backLinkState(job.title)) }
                : { label: "Generate invoice", icon: Receipt, onClick: () => onNavigate(`/invoices/new?jobId=${id}`) }
            : job?.status === "in-progress"
                ? { label: "Approve & complete", icon: CheckCircle2, onClick: () => setShowApproveModal(true) }
                : (job?.status === "assigned" || job?.status === "accepted" || job?.status === "draft")
                    ? { label: "Assign workers", icon: Users, onClick: () => onNavigate(`/jobs/${id}/edit?edit=assigned-workers#assigned-worker`, backLinkState(job.title)) }
                    : null

    // Rarer actions — the "⋯" popover on desktop, a bottom sheet on phones.
    // Cancel/Delete open the same dialogs as the Actions card, and only where
    // that card offers them (not on a completed job).
    const moreItems: { label: string; icon: LucideIcon; onClick: () => void; danger?: boolean; disabled?: boolean }[] = [
        { label: duplicateJobMutation.isPending ? "Duplicating…" : "Duplicate", icon: Copy, onClick: () => duplicateJobMutation.mutate(id!), disabled: duplicateJobMutation.isPending },
        { label: "Save as template", icon: LayoutTemplate, onClick: () => setSaveTemplateOpen(true) },
        ...(job?.status !== "completed" && job?.status !== "cancelled"
            ? [{ label: "Cancel job", icon: SquareX, onClick: () => cancelJobWithUndo(), danger: true }]
            : []),
        ...(job?.status !== "completed"
            ? [{ label: "Delete job", icon: Trash2, onClick: () => setDeleteJobModalOpen(true), danger: true }]
            : []),
    ]
    const runMoreItem = (fn: () => void) => { setMoreOpen(false); setMoreSheetOpen(false); fn() }

    const clientPhone = job?.client?.phone?.trim() || ""
    const requiredWorkers = job?.requiredWorkers ?? assignedWorkers.length
    const siteAddress = job?.address || job?.location || ""

    // Hours & money at a glance (Time & pay).
    const approvedTotal = assignedWorkers.some(w => w.approvedMinutes != null)
        ? assignedWorkers.reduce((s, w) => s + (w.approvedMinutes ?? 0), 0)
        : null
    const overtimeTotal = assignedWorkers.reduce((s, w) => s + (w.overtimeMinutes ?? 0), 0)
    const estimatedCharge = job?.chargeType === "fixed"
        ? (job?.chargeAmount ?? null)
        : job?.chargeRate ? (totalMinutes / 60) * job.chargeRate : null
    const estimatedMargin = estimatedCharge != null && estimatedCost > 0 ? estimatedCharge - estimatedCost : null

    const geofenceLabel = job?.geofenceMode === "enforce" ? "Must be on site"
        : job?.geofenceMode === "warn" ? "Record & flag"
            : job?.geofenceMode === "off" ? "Off"
                : "Company default"

    // Progress — what's happened and what's next, from the activity log
    // (for times) plus the job/assignment state (for anything not logged).
    const activityList: ActivityLogEntry[] = data?.activity ?? []
    const firstOf = (type: ActivityType, last = false) => {
        const hits = activityList.filter(a => a.type === type).map(a => a.createdAt).sort()
        return last ? hits[hits.length - 1] : hits[0]
    }
    const toIso = (d: Date | string | undefined | null) => (d ? dayjs(d).toISOString() : "")
    const clockIns = assignedWorkers.map(w => toIso(w.checkedInAt)).filter(Boolean).sort()
    const clockOuts = assignedWorkers.map(w => toIso(w.checkedOutAt)).filter(Boolean).sort()
    const allClockedOut = clockIns.length > 0 && assignedWorkers.filter(w => w.checkedInAt).every(w => w.checkedOutAt)
    const progressSteps: { label: string; done: boolean; at?: string; action?: React.ReactNode }[] = [
        { label: "Job created", done: true, at: firstOf("job_created") },
        { label: "Workers assigned", done: assignedWorkers.length > 0, at: firstOf("workers_assigned") },
        { label: "Accepted", done: assignedWorkers.some(w => ["accepted", "in-progress", "completed"].includes(w.status ?? "")), at: firstOf("assignment_accepted") },
        { label: "Clocked in", done: clockIns.length > 0, at: clockIns[0] },
        { label: "Clocked out", done: allClockedOut, at: clockOuts[clockOuts.length - 1] },
        { label: "Job approved", done: job?.status === "completed", at: firstOf("job_completed", true) },
        {
            label: "Client invoiced",
            done: invoiceLinks.length > 0,
            action: job?.status === "completed" && invoiceLinks.length === 0
                ? <button type="button" onClick={() => onNavigate(`/invoices/new?jobId=${id}`)} className="text-xs font-semibold text-blue-600 hover:text-blue-800">Generate ›</button>
                : undefined,
        },
    ]
    const nextStepIndex = progressSteps.findIndex(s => !s.done)
    return (
        <div className="p-4 sm:p-6 pb-28 lg:pb-6 animate-fade-in">
            {/* Breadcrumb */}
            <div className="flex items-center gap-2 mb-4">
                <button
                    onClick={() => onNavigate(back.to)}
                    className="flex  cursor-pointer items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors group"
                >
                    <ChevronLeft size={15} className="group-hover:-translate-x-0.5 transition-transform" />
                    Back to {back.label}
                </button>
                <span className="text-slate-300">/</span>
                <span className="text-sm text-foreground font-medium truncate max-w-xs">{job.title}</span>
            </div>

            {/* ── Header: title, status, actions and the key facts ─────────── */}
            <Card className="p-5 sm:p-6 mb-4 lg:mb-5">
                <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-4">
                    <div className="min-w-0">
                        <h1 className="text-xl sm:text-2xl font-bold text-foreground leading-tight tracking-tight">{job.title}</h1>
                        <div className="flex flex-wrap items-center gap-1.5 mt-2.5">
                            <Popover open={statusEditOpen} onOpenChange={setStatusEditOpen}>
                                <PopoverTrigger asChild>
                                    <button className="cursor-pointer hover:opacity-80 transition-opacity" title="Change status">
                                        <StatusBadge status={job?.status ?? "accepted"} />
                                    </button>
                                </PopoverTrigger>
                                <PopoverContent align="start" className="w-56 flex flex-col gap-1">
                                    <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide px-1 pb-1">Job status</p>
                                    {JOB_STATUSES.map(opt => (
                                        <button
                                            key={opt.value}
                                            type="button"
                                            disabled={updateStatusMutation.isPending}
                                            onClick={() => updateStatusMutation.mutate(opt.value)}
                                            className={cn(
                                                "flex items-center justify-between px-3 py-2 rounded-lg text-sm text-left transition-colors disabled:opacity-60 disabled:cursor-not-allowed",
                                                job?.status === opt.value
                                                    ? "bg-[var(--primary)]/[0.06] text-[var(--primary)] font-semibold"
                                                    : "text-muted-foreground hover:bg-muted"
                                            )}
                                        >
                                            {opt.label}
                                            {job?.status === opt.value && <Check size={13} />}
                                        </button>
                                    ))}
                                </PopoverContent>
                            </Popover>
                            <PriorityBadge priority={job.priority} />
                            {job.status === "completed" && (
                                invoiceLinks.length > 0
                                    ? <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-300"><Receipt size={11} /> Invoiced</span>
                                    : <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-0.5 rounded-full bg-violet-50 text-violet-700 dark:bg-violet-500/15 dark:text-violet-300"><Receipt size={11} /> Not invoiced</span>
                            )}
                            {pendingOvertimeWorkers.length + pendingMissedShiftWorkers.length > 0 && (
                                <span className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-0.5 rounded-full bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-300">
                                    <Flag size={11} /> {pendingOvertimeWorkers.length + pendingMissedShiftWorkers.length} to review
                                </span>
                            )}
                            {isJobLocked(job) && (
                                <span title="This job has already happened — its date, time, rates, assigned workers and checklist are locked" className="inline-flex items-center gap-1 text-xs font-semibold px-2.5 py-0.5 rounded-full bg-muted text-muted-foreground">
                                    <Lock size={11} /> Locked
                                </span>
                            )}
                        </div>
                    </div>

                    {/* Desktop actions (phones get the sticky bar + sheet below) */}
                    <div className="hidden lg:flex items-center gap-2 shrink-0">
                        <Button
                            variant="outline"
                            onClick={() => onNavigate(`/jobs/${id}/edit`, backLinkState(job.title))}
                            title={isJobLocked(job) ? "This job has already happened — its date, time, rates, assigned workers and checklist are locked, but everything else (title, notes, etc.) can still be edited" : undefined}
                        >
                            <Edit size={14} /> Edit
                        </Button>
                        <Button variant="outline" onClick={() => duplicateJobMutation.mutate(id!)} disabled={duplicateJobMutation.isPending}>
                            <Copy size={14} /> {duplicateJobMutation.isPending ? "Duplicating…" : "Duplicate"}
                        </Button>
                        {primaryAction && (
                            <Button onClick={primaryAction.onClick}>
                                <primaryAction.icon size={14} /> {primaryAction.label}
                            </Button>
                        )}
                        <Popover open={moreOpen} onOpenChange={setMoreOpen}>
                            <PopoverTrigger asChild>
                                <Button variant="outline" size="icon" aria-label="More actions"><MoreHorizontal size={16} /></Button>
                            </PopoverTrigger>
                            <PopoverContent align="end" className="w-52 p-1.5 flex flex-col">
                                {moreItems.map(item => (
                                    <button
                                        key={item.label}
                                        type="button"
                                        disabled={item.disabled}
                                        onClick={() => runMoreItem(item.onClick)}
                                        className={cn(
                                            "flex items-center gap-2.5 px-3 py-2 rounded-lg text-sm text-left transition-colors disabled:opacity-60",
                                            item.danger ? "text-red-600 hover:bg-red-50 dark:hover:bg-red-500/10" : "text-foreground hover:bg-muted"
                                        )}
                                    >
                                        <item.icon size={14} /> {item.label}
                                    </button>
                                ))}
                            </PopoverContent>
                        </Popover>
                    </div>
                </div>

                {/* Key facts — replaces the old seven-row list */}
                <div className="grid grid-cols-2 lg:grid-cols-4 mt-5 border-t border-[var(--border)]">
                    <div className="pt-4 pr-3 lg:pr-5">
                        <p className="text-[10px] text-muted-foreground font-semibold uppercase tracking-wide flex items-center gap-1"><Calendar size={11} /> When</p>
                        <p className="text-sm sm:text-[15px] font-semibold text-foreground mt-1">{formatDate(job.date, "ddd, D MMM YYYY")}</p>
                        <p className="text-xs text-muted-foreground mt-0.5">{job.startTime} – {job.endTime} · {formatDuration(job.minutes)} per worker</p>
                        <Link to={calendarJobLink(id!, job.date)} state={backLinkState(job.title)} className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-800 mt-1">
                            <Calendar size={12} /> View in calendar
                        </Link>
                    </div>
                    <div className="pt-4 pl-3 lg:px-5 border-l border-[var(--border)] min-w-0">
                        <p className="text-[10px] text-muted-foreground font-semibold uppercase tracking-wide flex items-center gap-1"><MapPin size={11} /> Where</p>
                        <p className="text-sm sm:text-[15px] font-semibold text-foreground mt-1 truncate">{job.location || "No location"}</p>
                        {siteAddress && siteAddress !== job.location && <p className="text-xs text-muted-foreground mt-0.5 truncate">{siteAddress}</p>}
                        {directionsHref && (
                            <a href={directionsHref} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 text-xs font-semibold text-blue-600 hover:text-blue-800 mt-0.5">
                                <Navigation size={11} /> Directions
                            </a>
                        )}
                    </div>
                    <div className="pt-4 pr-3 lg:px-5 lg:border-l border-[var(--border)] min-w-0">
                        <p className="text-[10px] text-muted-foreground font-semibold uppercase tracking-wide flex items-center gap-1"><Briefcase size={11} /> Client</p>
                        {job.client?._id ? (
                            <>
                                <Link to={`/clients/${job.client._id}`} state={backLinkState(job.title)} className="block text-sm sm:text-[15px] font-semibold text-foreground hover:text-blue-700 mt-1 truncate">
                                    {job.client.name}
                                </Link>
                                <Link to={`/clients/${job.client._id}`} state={backLinkState(job.title)} aria-label={`View client ${job.client.name}`} className="inline-flex items-center gap-0.5 text-xs font-semibold text-blue-600 hover:text-blue-800 mt-0.5">
                                    View client <ChevronRight size={12} />
                                </Link>
                            </>
                        ) : (
                            <p className="text-sm sm:text-[15px] font-semibold text-foreground mt-1">{job.client?.name ?? "No client"}</p>
                        )}
                        {job.sourceQuote && (
                            <Link
                                to={`/quotes/${typeof job.sourceQuote === 'object' ? job.sourceQuote._id : job.sourceQuote}`}
                                className="flex items-center gap-1 text-xs font-medium text-muted-foreground hover:text-blue-700 mt-1"
                            >
                                <FileText size={11} /> From {typeof job.sourceQuote === 'object' ? job.sourceQuote.quoteNumber : 'accepted quote'} › View quote
                            </Link>
                        )}
                    </div>
                    <div className="pt-4 pl-3 lg:px-5 border-l border-[var(--border)] min-w-0">
                        <p className="text-[10px] text-muted-foreground font-semibold uppercase tracking-wide flex items-center gap-1"><Users size={11} /> Staffing</p>
                        <p className="text-sm sm:text-[15px] font-semibold text-foreground mt-1">
                            {assignedWorkers.length > 0 ? `${assignedWorkers.length} / ${requiredWorkers} filled` : "Unassigned"}
                        </p>
                        {assignedWorkers.length > 0 && (
                            <p className="text-xs text-muted-foreground mt-0.5 truncate">
                                {assignedWorkers.slice(0, 2).map(w => w.fullname).join(", ")}{assignedWorkers.length > 2 ? ` +${assignedWorkers.length - 2}` : ""}
                            </p>
                        )}
                    </div>
                </div>

                {/* Shift progress — how far through the scheduled window this job
                    is right now, while anyone's actually clocked in. Based on the
                    job's own schedule, not any one worker's clock-in time. */}
                {anyWorkerInProgress && (() => {
                    const { percent, isOverTime } = getShiftProgress(job.date, job.startTime, job.endTime)
                    return (
                        <div className="mt-4">
                            <div className="flex items-center justify-between mb-1.5">
                                <p className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wide">Shift progress</p>
                                <p className={`text-[10px] font-bold ${isOverTime ? 'text-rose-600' : 'text-blue-600'}`}>
                                    {isOverTime ? 'Over scheduled time' : `${Math.round(percent)}%`}
                                </p>
                            </div>
                            <div className="h-1.5 rounded-full bg-muted overflow-hidden">
                                <div className={`h-full rounded-full transition-all duration-500 ${isOverTime ? 'bg-rose-500' : 'bg-blue-500'}`} style={{ width: `${percent}%` }} />
                            </div>
                        </div>
                    )
                })()}
            </Card>

            {!isDesktop && job.recurringJob && <div className="lg:hidden mb-4">
                <RecurringScheduleCard key={job.recurringJob} scheduleId={job.recurringJob} jobTitle={job.title} />
            </div>}

            {/* Phones: one-tap actions for when you're out and about */}
            <div className="grid grid-cols-3 gap-2 mb-3 lg:hidden">
                {[
                    { label: "Directions", icon: Navigation, href: directionsHref || undefined, external: true },
                    { label: "Call client", icon: Phone, href: clientPhone ? `tel:${clientPhone}` : undefined },
                    { label: "View client", icon: Briefcase, to: job.client?._id ? `/clients/${job.client._id}` : undefined },
                ].map(a => {
                    const cls = "flex flex-col items-center justify-center gap-1 rounded-xl border border-[var(--border)] bg-card py-3 text-xs font-semibold text-foreground"
                    const inner = <><a.icon size={17} className="text-[var(--primary)]" />{a.label}</>
                    if (a.to) return <Link key={a.label} to={a.to} state={backLinkState(job.title)} className={cls}>{inner}</Link>
                    if (a.href) return <a key={a.label} href={a.href} target={a.external ? "_blank" : undefined} rel="noreferrer" className={cls}>{inner}</a>
                    return <span key={a.label} className={cn(cls, "opacity-40")}>{inner}</span>
                })}
            </div>

            {/* Phones: Details / Time & pay / Activity */}
            <div className="flex gap-1 bg-muted rounded-xl p-1 mb-4 lg:hidden" role="tablist">
                {([["details", "Details"], ["pay", "Time & pay"], ["activity", "Activity"]] as const).map(([value, label]) => (
                    <button
                        key={value}
                        type="button"
                        role="tab"
                        aria-selected={mobileTab === value}
                        onClick={() => setMobileTab(value)}
                        className={cn(
                            "flex-1 py-2 rounded-lg text-sm font-semibold transition-colors",
                            mobileTab === value ? "bg-card text-foreground shadow-sm" : "text-muted-foreground"
                        )}
                    >
                        {label}
                    </button>
                ))}
            </div>
            {/* ── Main content grid ────────────────────────────────────────────── */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">

                {/* Left — 2 cols */}
                <div className="lg:col-span-2 flex flex-col gap-5">
                    <div className={tabSection("details")}>

                        {/* Timesheet review — surfaced here unconditionally (not gated behind
                        the "Approve & Complete" sheet below) because most jobs now
                        auto-complete the instant every worker clocks out, regardless of
                        overtimeStatus. Without this, a flagged shift on an already-
                        "completed" job had no reachable UI to approve/adjust/reject it.
                        Covers two distinct reasons under one overtimeStatus gate: genuine
                        overtime (worked past schedule) and a missed clock-out
                        (closeAssignmentAutomatically.ts force-closed the shift — the
                        recorded finish time is only ever its best automatic guess, never
                        verified) — "approve overtime" is actively misleading for the
                        second case, especially at +0 minutes over. */}
                        {pendingOvertimeWorkers.length > 0 && (() => {
                            const allAutoClosed = pendingOvertimeWorkers.every(w => w.clockOutReason === "auto_closed")
                            const anyAutoClosed = pendingOvertimeWorkers.some(w => w.clockOutReason === "auto_closed")
                            const heading = allAutoClosed
                                ? `Missed clock-out${pendingOvertimeWorkers.length > 1 ? 's' : ''} requiring review`
                                : !anyAutoClosed
                                    ? `${pendingOvertimeWorkers.length} worker${pendingOvertimeWorkers.length > 1 ? 's' : ''} need overtime review`
                                    : "Timesheets requiring review"
                            const subheading = allAutoClosed
                                ? "The system closed these shifts automatically — confirm the recorded finish, correct it, or resolve an unfinished break below."
                                : !anyAutoClosed
                                    ? "Clocked time ran past the scheduled shift — approve, adjust, or reject the extra time below."
                                    : "Some shifts ran over, others were auto-closed for a missed clock-out — each card below shows its own reason."

                            return (
                                <Card className="border-amber-200 bg-amber-50/60">
                                    <div className="px-5 pt-5 pb-4 border-b border-amber-200/70 flex items-center gap-2.5">
                                        <Flag size={14} className="text-amber-600 shrink-0" />
                                        <div>
                                            <h3 className="text-sm font-semibold text-amber-800">{heading}</h3>
                                            <p className="text-xs text-amber-700/80 mt-0.5">{subheading}</p>
                                        </div>
                                    </div>
                                    <div className="p-5 flex flex-col gap-3">
                                        {pendingOvertimeWorkers.map(w => {
                                            const scheduledMinutes = job?.minutes ?? 0
                                            const actual = w.actualMinutes ?? getWorkerMinutes(w)
                                            const over = w.overtimeMinutes || Math.max(0, actual - scheduledMinutes)
                                            const isEditing = adjustingId === w._id
                                            const isAutoClosed = w.clockOutReason === "auto_closed"
                                            const hasOpenBreak = w.breaks?.some(b => b.startedAt && !b.endedAt)

                                            function startEdit(mode: "adjust" | "correct_finish_time" | "resolve_break") {
                                                setAdjustingId(w._id!)
                                                setAdjustMode(mode)
                                                setActionReason("")
                                                if (mode === "adjust") setAdjustHours((scheduledMinutes / 60).toFixed(2))
                                                if (mode === "correct_finish_time") setCorrectedFinishAt(w.checkedOutAt ? dayjs(w.checkedOutAt).format("YYYY-MM-DDTHH:mm") : "")
                                                if (mode === "resolve_break") { setBreakEndedAt(""); setBreakCancelled(false) }
                                            }

                                            return (
                                                <div key={w._id} className="bg-card border border-amber-200 rounded-xl p-3.5 flex flex-col gap-2.5">
                                                    <div className="flex items-center gap-2 min-w-0">
                                                        <Avatar initials={getInitials(w.fullname)} size="sm" index={0} src={w.profilePhoto?.url} />
                                                        <div className="min-w-0">
                                                            <p className="text-sm font-semibold text-foreground truncate">{w.fullname}</p>
                                                            <p className="text-[11px] text-amber-700">
                                                                Worked {formatDuration(actual)} · scheduled {formatDuration(scheduledMinutes)} · +{formatDuration(over)} over
                                                            </p>
                                                        </div>
                                                    </div>

                                                    {(isAutoClosed || hasOpenBreak) && (
                                                        <div className="flex items-center gap-1.5">
                                                            {isAutoClosed && <span className="text-[10px] font-semibold text-amber-800 bg-amber-100 px-1.5 py-0.5 rounded">Missed clock-out</span>}
                                                            {hasOpenBreak && <span className="text-[10px] font-semibold text-rose-700 bg-rose-100 px-1.5 py-0.5 rounded">Unfinished break</span>}
                                                        </div>
                                                    )}

                                                    {(w.clockOutNote || w.clockOutReason) && (
                                                        <p className="text-[11px] text-muted-foreground bg-amber-50 border border-amber-100 rounded-lg px-2.5 py-1.5">
                                                            <span className="font-semibold">Worker's note: </span>
                                                            {w.clockOutNote || CLOCK_OUT_REASON_LABELS[w.clockOutReason ?? ''] || w.clockOutReason}
                                                        </p>
                                                    )}

                                                    {isEditing && adjustMode === "adjust" ? (
                                                        <div className="flex items-center gap-2">
                                                            <Input
                                                                type="number"
                                                                step="0.25"
                                                                min="0"
                                                                autoFocus
                                                                value={adjustHours}
                                                                onChange={e => setAdjustHours(e.target.value)}
                                                                placeholder="Hours to pay"
                                                                className="h-8 flex-1 min-w-0 px-2.5 border border-amber-300 rounded-lg text-xs bg-card focus:outline-none focus:ring-2 focus:ring-amber-300"
                                                            />
                                                            <button
                                                                onClick={() => {
                                                                    const hrs = parseFloat(adjustHours)
                                                                    if (!Number.isFinite(hrs) || hrs < 0) return
                                                                    overtimeMutation.mutate({ assignmentId: w._id!, decision: "adjust", approvedMinutes: Math.round(hrs * 60) })
                                                                }}
                                                                disabled={overtimeMutation.isPending || !adjustHours}
                                                                className="h-8 px-3 rounded-lg bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors shrink-0"
                                                            >
                                                                Save
                                                            </button>
                                                            <button
                                                                onClick={() => setAdjustingId(null)}
                                                                className="h-8 px-2 text-xs text-muted-foreground hover:text-foreground shrink-0"
                                                            >
                                                                Cancel
                                                            </button>
                                                        </div>
                                                    ) : isEditing && adjustMode === "correct_finish_time" ? (
                                                        <div className="flex flex-col gap-2">
                                                            <Input
                                                                type="datetime-local"
                                                                autoFocus
                                                                value={correctedFinishAt}
                                                                onChange={e => setCorrectedFinishAt(e.target.value)}
                                                                className="h-8 px-2.5 border border-amber-300 rounded-lg text-xs bg-card focus:outline-none focus:ring-2 focus:ring-amber-300"
                                                            />
                                                            <Input
                                                                type="text"
                                                                value={actionReason}
                                                                onChange={e => setActionReason(e.target.value)}
                                                                placeholder="Reason (required)"
                                                                className="h-8 px-2.5 border border-amber-300 rounded-lg text-xs bg-card focus:outline-none focus:ring-2 focus:ring-amber-300"
                                                            />
                                                            <div className="flex items-center gap-2">
                                                                <button
                                                                    onClick={() => {
                                                                        if (!correctedFinishAt || !actionReason.trim()) return
                                                                        overtimeMutation.mutate({
                                                                            assignmentId: w._id!, decision: "correct_finish_time",
                                                                            checkedOutAt: new Date(correctedFinishAt).toISOString(), managerNotes: actionReason.trim(),
                                                                        })
                                                                    }}
                                                                    disabled={overtimeMutation.isPending || !correctedFinishAt || !actionReason.trim()}
                                                                    className="h-8 px-3 rounded-lg bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors shrink-0"
                                                                >
                                                                    Save
                                                                </button>
                                                                <button onClick={() => setAdjustingId(null)} className="h-8 px-2 text-xs text-muted-foreground hover:text-foreground shrink-0">
                                                                    Cancel
                                                                </button>
                                                            </div>
                                                        </div>
                                                    ) : isEditing && adjustMode === "resolve_break" ? (
                                                        <div className="flex flex-col gap-2">
                                                            <label className="flex items-center gap-2 text-[11px] text-muted-foreground">
                                                                <input type="checkbox" checked={breakCancelled} onChange={e => setBreakCancelled(e.target.checked)} />
                                                                This break never happened — mark it accidental
                                                            </label>
                                                            {!breakCancelled && (
                                                                <Input
                                                                    type="datetime-local"
                                                                    value={breakEndedAt}
                                                                    onChange={e => setBreakEndedAt(e.target.value)}
                                                                    placeholder="Actual break end time"
                                                                    className="h-8 px-2.5 border border-amber-300 rounded-lg text-xs bg-card focus:outline-none focus:ring-2 focus:ring-amber-300"
                                                                />
                                                            )}
                                                            <Input
                                                                type="text"
                                                                value={actionReason}
                                                                onChange={e => setActionReason(e.target.value)}
                                                                placeholder="Reason (required)"
                                                                className="h-8 px-2.5 border border-amber-300 rounded-lg text-xs bg-card focus:outline-none focus:ring-2 focus:ring-amber-300"
                                                            />
                                                            <div className="flex items-center gap-2">
                                                                <button
                                                                    onClick={() => {
                                                                        if (!actionReason.trim() || (!breakCancelled && !breakEndedAt)) return
                                                                        resolveBreakMutation.mutate({
                                                                            assignmentId: w._id!,
                                                                            ...(breakCancelled ? { cancelled: true } : { endedAt: new Date(breakEndedAt).toISOString() }),
                                                                            managerNotes: actionReason.trim(),
                                                                        })
                                                                    }}
                                                                    disabled={resolveBreakMutation.isPending || !actionReason.trim() || (!breakCancelled && !breakEndedAt)}
                                                                    className="h-8 px-3 rounded-lg bg-amber-600 text-white text-xs font-semibold hover:bg-amber-700 disabled:opacity-40 disabled:cursor-not-allowed transition-colors shrink-0"
                                                                >
                                                                    Save
                                                                </button>
                                                                <button onClick={() => setAdjustingId(null)} className="h-8 px-2 text-xs text-muted-foreground hover:text-foreground shrink-0">
                                                                    Cancel
                                                                </button>
                                                            </div>
                                                        </div>
                                                    ) : hasOpenBreak ? (
                                                        // Approve/reject/adjust refuses server-side while a break is
                                                        // open (reviewAssignmentOvertime) — resolving it is the only
                                                        // action available until then.
                                                        <button
                                                            onClick={() => startEdit("resolve_break")}
                                                            className="h-8 px-3 rounded-lg bg-rose-500 text-white text-xs font-semibold hover:bg-rose-600 transition-colors"
                                                        >
                                                            Resolve unfinished break
                                                        </button>
                                                    ) : (
                                                        <div className="flex items-center gap-2 flex-wrap">
                                                            <button
                                                                onClick={() => overtimeMutation.mutate({ assignmentId: w._id!, decision: "approve" })}
                                                                disabled={overtimeMutation.isPending}
                                                                className="flex-1 h-8 rounded-lg bg-emerald-500 text-white text-xs font-semibold hover:bg-emerald-600 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                                                            >
                                                                {isAutoClosed ? "Confirm recorded finish" : "Approve overtime"}
                                                            </button>
                                                            <button
                                                                onClick={() => startEdit("adjust")}
                                                                disabled={overtimeMutation.isPending}
                                                                className="h-8 px-3 rounded-lg border border-amber-300 text-amber-700 text-xs font-semibold hover:bg-amber-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors shrink-0"
                                                            >
                                                                {isAutoClosed ? "Approve final minutes" : "Adjust"}
                                                            </button>
                                                            {isAutoClosed && (
                                                                <button
                                                                    onClick={() => startEdit("correct_finish_time")}
                                                                    disabled={overtimeMutation.isPending}
                                                                    className="h-8 px-3 rounded-lg border border-amber-300 text-amber-700 text-xs font-semibold hover:bg-amber-100 disabled:opacity-40 disabled:cursor-not-allowed transition-colors shrink-0"
                                                                >
                                                                    Correct finish time
                                                                </button>
                                                            )}
                                                            <Dialog
                                                                open={rejectingId === w._id}
                                                                onOpenChange={open => setRejectingId(open ? (w._id ?? null) : null)}
                                                            >
                                                                <DialogTrigger asChild>
                                                                    <button
                                                                        disabled={overtimeMutation.isPending}
                                                                        className="h-8 px-3 rounded-lg border border-rose-200 text-rose-500 text-xs font-semibold hover:bg-rose-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors shrink-0"
                                                                    >
                                                                        {isAutoClosed ? "Reject extra time" : "Reject"}
                                                                    </button>
                                                                </DialogTrigger>
                                                                <DialogContent showCloseButton={false}>
                                                                    <DialogHeader>
                                                                        <div className="w-10 h-10 rounded-full bg-rose-100 dark:bg-rose-500/15 flex items-center justify-center mb-1">
                                                                            <TriangleAlert size={18} className="text-rose-600 dark:text-rose-400" />
                                                                        </div>
                                                                        <DialogTitle>Rejecting the extra time…</DialogTitle>
                                                                        <DialogDescription>
                                                                            {w.fullname ? <>This caps <span className="font-semibold text-foreground">{w.fullname}</span>&apos;s pay</> : "This caps pay"} back to the scheduled {formatDuration(scheduledMinutes)} and leaves the shift open for them to resubmit their clock-out — unless you cancel.
                                                                        </DialogDescription>
                                                                    </DialogHeader>
                                                                    <div className="h-1.5 rounded-full bg-rose-100 dark:bg-rose-500/20 overflow-hidden">
                                                                        <div
                                                                            key={w._id}
                                                                            className="h-full bg-rose-500 animate-shrink-10s"
                                                                            onAnimationEnd={() => {
                                                                                overtimeMutation.mutate({ assignmentId: w._id!, decision: "reject" })
                                                                                setRejectingId(null)
                                                                            }}
                                                                        />
                                                                    </div>
                                                                    <DialogFooter className="flex items-center justify-center gap-2">
                                                                        <DialogClose asChild>
                                                                            <Button type="button" variant="outline" className="mx-auto">Cancel</Button>
                                                                        </DialogClose>
                                                                    </DialogFooter>
                                                                </DialogContent>
                                                            </Dialog>

                                                        </div>
                                                    )}
                                                </div>
                                            )
                                        })}
                                    </div>
                                </Card>
                            )
                        })()}

                        {/* Missed-shift review — a worker who never clocked in at all
                        (markMissedShifts.ts flagged it) self-reported hours from the
                        app; approve (optionally adjusting the times first) completes
                        the assignment, decline leaves it open for them to resubmit
                        until their original 48h deadline. */}
                        {pendingMissedShiftWorkers.length > 0 && (
                            <Card className="border-amber-200 bg-amber-50/60">
                                <div className="px-5 pt-5 pb-4 border-b border-amber-200/70 flex items-center gap-2.5">
                                    <UserMinus size={14} className="text-amber-600 shrink-0" />
                                    <div>
                                        <h3 className="text-sm font-semibold text-amber-800">
                                            {pendingMissedShiftWorkers.length} missed-shift request{pendingMissedShiftWorkers.length > 1 ? 's' : ''} to review
                                        </h3>
                                        <p className="text-xs text-amber-700/80 mt-0.5">
                                            They never clocked in — review what they say happened before any hours count.
                                        </p>
                                    </div>
                                </div>
                                <div className="p-5 flex flex-col gap-3">
                                    {pendingMissedShiftWorkers.map(w => {
                                        const times = missedShiftTimes[w._id!] ?? {
                                            start: w.missedShiftRequestedStartTime ?? '',
                                            end: w.missedShiftRequestedEndTime ?? '',
                                        }
                                        const note = missedShiftNotes[w._id!] ?? ''
                                        return (
                                            <div key={w._id} className="bg-card border border-amber-200 rounded-xl p-3.5 flex flex-col gap-2.5">
                                                <div className="flex items-center gap-2 min-w-0">
                                                    <Avatar initials={getInitials(w.fullname)} size="sm" index={0} src={w.profilePhoto?.url} />
                                                    <div className="min-w-0">
                                                        <p className="text-sm font-semibold text-foreground truncate">{w.fullname}</p>
                                                        <p className="text-[11px] text-amber-700">
                                                            Requested {w.missedShiftRequestedStartTime}–{w.missedShiftRequestedEndTime} · {MISSED_SHIFT_REASON_LABELS[w.missedShiftReason ?? ''] || w.missedShiftReason}
                                                        </p>
                                                    </div>
                                                </div>

                                                {w.missedShiftNote && (
                                                    <p className="text-[11px] text-muted-foreground bg-amber-50 border border-amber-100 rounded-lg px-2.5 py-1.5">
                                                        <span className="font-semibold">Worker's note: </span>{w.missedShiftNote}
                                                    </p>
                                                )}

                                                <div className="flex items-center gap-2">
                                                    <Input
                                                        type="time"
                                                        value={times.start}
                                                        onChange={e => setMissedShiftTimes(prev => ({ ...prev, [w._id!]: { ...times, start: e.target.value } }))}
                                                        className="h-8 flex-1 min-w-0 px-2.5 border border-amber-300 rounded-lg text-xs bg-card focus:outline-none focus:ring-2 focus:ring-amber-300"
                                                    />
                                                    <span className="text-xs text-amber-700">to</span>
                                                    <Input
                                                        type="time"
                                                        value={times.end}
                                                        onChange={e => setMissedShiftTimes(prev => ({ ...prev, [w._id!]: { ...times, end: e.target.value } }))}
                                                        className="h-8 flex-1 min-w-0 px-2.5 border border-amber-300 rounded-lg text-xs bg-card focus:outline-none focus:ring-2 focus:ring-amber-300"
                                                    />
                                                </div>
                                                <Input
                                                    value={note}
                                                    onChange={e => setMissedShiftNotes(prev => ({ ...prev, [w._id!]: e.target.value }))}
                                                    placeholder="Note to the worker (optional)"
                                                    className="h-8 px-2.5 border border-amber-300 rounded-lg text-xs bg-card focus:outline-none focus:ring-2 focus:ring-amber-300"
                                                />

                                                <div className="flex items-center gap-2">
                                                    <button
                                                        onClick={() => missedShiftMutation.mutate({
                                                            assignmentId: w._id!, decision: "approve",
                                                            approvedStartTime: times.start, approvedEndTime: times.end,
                                                            reviewNote: note || undefined,
                                                        })}
                                                        disabled={missedShiftMutation.isPending || !times.start || !times.end}
                                                        className="flex-1 h-8 rounded-lg bg-emerald-500 text-white text-xs font-semibold hover:bg-emerald-600 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                                                    >
                                                        Approve hours
                                                    </button>
                                                    <button
                                                        onClick={() => missedShiftMutation.mutate({ assignmentId: w._id!, decision: "decline", reviewNote: note || undefined })}
                                                        disabled={missedShiftMutation.isPending}
                                                        className="h-8 px-3 rounded-lg border border-rose-200 text-rose-500 text-xs font-semibold hover:bg-rose-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors shrink-0"
                                                    >
                                                        Decline
                                                    </button>
                                                </div>
                                            </div>
                                        )
                                    })}
                                </div>
                            </Card>
                        )}

                        {/* Instructions — the day's task, manager notes and the
                        attachment for workers, together in one place. */}
                        <Card>
                            <div className="flex items-center justify-between px-5 pt-5 pb-4 border-b border-[var(--border)]">
                                <h3 className="text-sm font-semibold text-foreground">Instructions</h3>
                                <Link to={`/jobs/${id}/edit`} state={backLinkState(job.title)} className="text-xs font-semibold text-blue-600 hover:text-blue-800">Edit</Link>
                            </div>
                            <div className="sr-only">
                                <Input
                                    ref={attachmentInputRef}
                                    type="file"
                                    accept="image/jpeg,image/png,image/webp,application/pdf"
                                    className="sr-only block relative max-w-0 items-center"
                                    onChange={e => {
                                        const file = e.target.files?.[0]
                                        if (file) uploadAttachmentMutation.mutate(file)
                                        e.target.value = ""
                                    }}
                                />
                            </div>
                            <div className="p-5 flex flex-col gap-3">
                                {/* This day's own task */}
                                {job.task?.trim() && (
                                    <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 dark:bg-blue-500/10 dark:border-blue-500/30">
                                        <p className="text-xs font-bold text-blue-700 uppercase tracking-wide dark:text-blue-300">Today's task</p>
                                        <p className="text-sm font-semibold text-foreground mt-1 whitespace-pre-line">{job.task}</p>
                                    </div>
                                )}

                                {/* Notes */}
                                {job.description ? (
                                    <div className="bg-amber-50 border border-amber-200 rounded-xl p-4 dark:bg-amber-500/10 dark:border-amber-500/30">
                                        <div className="flex items-center gap-2 mb-2">
                                            <AlertCircle size={14} className="text-amber-600" />
                                            <p className="text-xs font-bold text-amber-800 uppercase tracking-wide dark:text-amber-300">Manager Notes</p>
                                        </div>
                                        <p className="text-sm text-amber-800 leading-relaxed whitespace-pre-line dark:text-amber-200">{job.description}</p>
                                    </div>
                                ) : !job.task?.trim() && (
                                    <p className="text-sm text-muted-foreground">No notes for this job.</p>
                                )}

                                {/* Attachment — optional file for assigned workers, e.g. a photo of
                                a door passcode or access instructions. */}
                                <div>
                                    {job.attachment ? (
                                        <div className="flex items-center gap-2.5 bg-muted border border-[var(--border)] rounded-xl px-4 py-3">
                                            <Paperclip size={15} className="text-muted-foreground shrink-0" />
                                            <a
                                                href={job.attachment.url}
                                                target="_blank"
                                                rel="noreferrer"
                                                className="text-sm font-medium text-foreground hover:text-foreground underline underline-offset-2 truncate flex-1 min-w-0"
                                            >
                                                {job.attachment.filename}
                                            </a>
                                            <button
                                                type="button"
                                                onClick={() => attachmentInputRef.current?.click()}
                                                disabled={uploadAttachmentMutation.isPending}
                                                className="text-xs font-semibold text-muted-foreground hover:text-foreground shrink-0"
                                            >
                                                Replace
                                            </button>
                                            <button
                                                type="button"
                                                onClick={() => deleteAttachmentMutation.mutate()}
                                                disabled={deleteAttachmentMutation.isPending}
                                                className="text-xs font-semibold text-rose-500 hover:text-rose-700 shrink-0"
                                            >
                                                Remove
                                            </button>
                                        </div>
                                    ) : (
                                        <button
                                            type="button"
                                            onClick={() => attachmentInputRef.current?.click()}
                                            disabled={uploadAttachmentMutation.isPending}
                                            className="flex items-center gap-2 text-sm font-medium text-muted-foreground hover:text-foreground border border-dashed border-[#CBD5E1] rounded-xl px-4 py-3 w-full justify-center hover:bg-muted transition-colors"
                                        >
                                            <Paperclip size={14} />
                                            {uploadAttachmentMutation.isPending ? "Uploading…" : "Add attachment (optional)"}
                                        </button>
                                    )}
                                </div>
                            </div>
                        </Card>

                        {/* Client review — set once via the portal/app's own
                        PATCH /portal/bookings/:id/review, only once this job is
                        completed (see portalController.ts's submitBookingReview).
                        Read-only here; resubmitting from the portal overwrites it
                        in place rather than keeping a history. */}
                        {job.status === 'completed' && (
                            <Card>
                                <div className="px-5 pt-5 pb-4 border-b border-[var(--border)]">
                                    <h3 className="text-sm font-semibold text-foreground">Client Review</h3>
                                </div>
                                {job.clientRating == null ? (
                                    <div className="px-5 py-4 text-sm text-muted-foreground">
                                        The client hasn't rated this job yet.
                                    </div>
                                ) : (
                                    <div className="px-5 py-4 flex flex-col gap-2">
                                        <div className="flex items-center justify-between gap-3">
                                            <StarRating rating={job.clientRating} size="md" />
                                            {job.clientReviewedAt && (
                                                <span className="text-xs text-muted-foreground shrink-0">
                                                    {formatDate(job.clientReviewedAt, 'D MMM YYYY')}
                                                </span>
                                            )}
                                        </div>
                                        {job.clientReviewComment && (
                                            <p className="text-sm text-foreground leading-relaxed">"{job.clientReviewComment}"</p>
                                        )}
                                    </div>
                                )}
                            </Card>
                        )}

                        {/* Checklist — read-only here (add/edit happens on the Edit Job
                        page); this view is so a manager can see progress without
                        having to ask a worker on-site. */}
                        {job.checklist && job.checklist.length > 0 && (
                            <Card>
                                <div className="flex items-center justify-between px-5 pt-5 pb-4 border-b border-[var(--border)]">
                                    <div className="flex items-center gap-2">
                                        <ListChecks size={15} className="text-muted-foreground" />
                                        <h3 className="text-sm font-semibold text-foreground">Checklist</h3>
                                    </div>
                                    <p className="text-xs text-muted-foreground">
                                        {job.checklist.filter(i => i.done).length} / {job.checklist.length} done
                                    </p>
                                </div>
                                <div className="divide-y divide-border">
                                    {job.checklist.map((item, i) => (
                                        <div key={item._id ?? i} className="flex items-center gap-3 px-5 py-3">
                                            {item.done
                                                ? <CircleCheck size={16} className="text-emerald-600 shrink-0" />
                                                : <div className="w-4 h-4 rounded-full border-2 border-slate-300 shrink-0" />
                                            }
                                            <p className={cn("text-sm flex-1 min-w-0", item.done ? "text-muted-foreground line-through" : "text-foreground")}>
                                                {item.text}
                                            </p>
                                        </div>
                                    ))}
                                </div>
                            </Card>
                        )}


                        {/* Location — map, map app choice and the clock-in rule */}
                        <Card>
                            <div className="flex items-center justify-between px-5 pt-5 pb-4 border-b border-[var(--border)]">
                                <div className="min-w-0">
                                    <h3 className="text-sm font-semibold text-foreground">Location</h3>
                                    <p className="text-xs text-muted-foreground mt-0.5 truncate">{siteAddress || job.location || "No address"}</p>
                                </div>
                                {directionsHref && (
                                    <a href={directionsHref} target="_blank" rel="noreferrer" className="flex items-center gap-1.5 text-xs font-semibold text-blue-600 hover:text-blue-800 shrink-0">
                                        <Navigation size={11} /> Directions
                                    </a>
                                )}
                            </div>
                            <div className="p-5 flex flex-col gap-3">
                                {job.coordinates?.lat != null && job.coordinates?.lng != null && (
                                    <iframe
                                        title={`Map of ${job.location}`}
                                        loading="lazy"
                                        className="w-full h-48 rounded-xl border border-[var(--border)] bg-muted"
                                        src={`https://www.openstreetmap.org/export/embed.html?bbox=${job.coordinates.lng - 0.006}%2C${job.coordinates.lat - 0.0035}%2C${job.coordinates.lng + 0.006}%2C${job.coordinates.lat + 0.0035}&layer=mapnik&marker=${job.coordinates.lat}%2C${job.coordinates.lng}`}
                                    />
                                )}
                                {directionsHref && (
                                    <div className="flex items-center gap-1.5">
                                        {MAP_SERVICES.map(service => (
                                            <button
                                                key={service.id}
                                                type="button"
                                                onClick={() => chooseMapService(service.id)}
                                                className={cn(
                                                    "flex-1 text-xs font-semibold px-2.5 py-2 rounded-lg border transition-colors",
                                                    preferredMap === service.id
                                                        ? "bg-slate-800 text-white border-slate-800"
                                                        : "text-muted-foreground border-[var(--border)] hover:bg-muted"
                                                )}
                                            >
                                                {service.label}
                                            </button>
                                        ))}
                                    </div>
                                )}
                                <div className="flex items-center justify-between text-xs">
                                    <span className="text-muted-foreground">Clock-in rule</span>
                                    <span className="font-semibold text-foreground">
                                        {geofenceLabel}{job?.geofenceMode && job.geofenceMode !== "off" && job.geofenceRadiusMeters ? ` · ${job.geofenceRadiusMeters} m` : ""}
                                    </span>
                                </div>
                            </div>
                        </Card>
                    </div>

                    <div className={tabSection("pay")}>
                        {/* Worker time logs */}
                        {assignedWorkers.length > 0 && (
                            <Card>
                                <div className="flex items-center justify-between px-5 pt-5 pb-4 border-b border-[var(--border)]">
                                    <div className="flex items-center gap-2.5">
                                        <div>
                                            <h3 className="text-sm font-semibold text-foreground">Time Logs</h3>
                                            <p className="text-xs text-muted-foreground mt-0.5">Individual clock-in/out records</p>
                                        </div>
                                        {overtimeWorkersCount > 0 && (
                                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-700 bg-amber-100 px-2 py-1 rounded-full">
                                                <Flag size={9} /> {overtimeWorkersCount} over required time
                                            </span>
                                        )}
                                    </div>
                                    <button className="flex items-center gap-1.5 text-xs font-semibold text-muted-foreground hover:text-foreground border border-[var(--border)] rounded-lg px-3 py-1.5 hover:bg-muted transition-colors">
                                        <Download size={12} /> Export
                                    </button>
                                </div>
                                {/* Phones: one card per worker, nothing scrolls sideways. */}
                                <div className="md:hidden divide-y divide-border">
                                    {assignedWorkers.map((w, i) => {
                                        const breakMinutes = getWorkerBreakMinutes(w)
                                        const workedMinutes = getWorkerMinutes(w)
                                        const isOvertime = !!w.checkedInAt && !!job?.minutes && workedMinutes > job.minutes
                                        const missed = !w.checkedInAt && !!w.missedShiftDetectedAt
                                        return (
                                            <div key={w.email} className={cn("px-4 py-3.5", isOvertime && "bg-amber-50/40")}>
                                                <div className="flex items-start justify-between gap-2">
                                                    <button
                                                        type="button"
                                                        onClick={() => onNavigate(`/workers/${w.worker}/worker-profile`, backLinkState(job.title))}
                                                        className="flex items-center gap-2.5 min-w-0 text-left"
                                                    >
                                                        <Avatar initials={getInitials(w.fullname)} size="sm" index={i} src={w.profilePhoto?.url} />
                                                        <span className="text-sm font-semibold text-foreground truncate">{w.fullname}</span>
                                                    </button>
                                                    <div className="flex flex-wrap justify-end gap-1 shrink-0">
                                                        {isOvertime && (
                                                            <span className="inline-flex items-center gap-1 text-[10px] font-semibold text-amber-700 bg-amber-100 px-2 py-0.5 rounded-full">
                                                                <Flag size={9} /> +{formatDuration(workedMinutes - job.minutes!)} over
                                                            </span>
                                                        )}
                                                        {missed && <span className="text-[10px] font-semibold text-rose-700 bg-rose-100 px-2 py-0.5 rounded-full">Missed</span>}
                                                        {w.cancellationType === "no_show" && <span className="text-[10px] font-semibold text-rose-700 bg-rose-100 px-2 py-0.5 rounded-full">No-show</span>}
                                                        {w.manuallyAdjusted && <span className="text-[10px] font-semibold text-blue-700 bg-blue-100 px-2 py-0.5 rounded-full">Manually entered</span>}
                                                    </div>
                                                </div>
                                                {w.checkedInAt ? (
                                                    <>
                                                        <div className="flex items-baseline gap-1.5 mt-2.5 text-[15px] font-bold mono">
                                                            {dayjs(w.checkedInAt).format("HH:mm")}
                                                            <span className="text-muted-foreground font-normal text-xs">→</span>
                                                            {w.checkedOutAt
                                                                ? dayjs(w.checkedOutAt).format("HH:mm")
                                                                : <span className="flex items-center gap-1 text-sm text-blue-600"><span className="w-1.5 h-1.5 bg-blue-500 rounded-full pulse-dot" />Live</span>}
                                                            <span className="text-xs font-normal text-muted-foreground font-sans">
                                                                · {breakMinutes > 0 ? `${formatDuration(breakMinutes)} break` : "no break"}
                                                            </span>
                                                        </div>
                                                        <div className="flex gap-3 mt-1 text-xs text-muted-foreground">
                                                            <span>Billable <b className={isOvertime ? "text-amber-700" : "text-emerald-700"}>{formatDuration(workedMinutes)}</b></span>
                                                            {!!job?.minutes && <span>Booked {formatDuration(job.minutes)}</span>}
                                                            {w.payRateIsCustom && <span>{formatCurrency(w.payRate ?? 0)}/hr own rate</span>}
                                                        </div>
                                                    </>
                                                ) : (
                                                    <p className="text-xs text-muted-foreground mt-2">No clock-in recorded</p>
                                                )}
                                                <div className="flex items-center justify-end gap-1 mt-2.5">
                                                    {timeLogActions(w, true)}
                                                </div>
                                            </div>
                                        )
                                    })}
                                    <div className="flex items-center justify-between px-4 py-3 bg-muted/60">
                                        <p className="text-xs font-bold text-foreground">Estimated Total Billable</p>
                                        <p className="text-xs font-bold text-emerald-700">{formatDuration(totalMinutes)}</p>
                                    </div>
                                </div>

                                <div className="hidden md:block overflow-x-auto"><div className="min-w-[680px]">

                                    {/* Table header */}
                                    <div className="grid grid-cols-[2fr_1fr_1fr_1fr_1fr_auto] gap-4 px-5 py-2.5 bg-muted/60 border-b border-[var(--border)] items-center">
                                        {['Worker', 'Clock In', 'Clock Out', 'Break', 'Billable'].map(h => (
                                            <p key={h} className="text-[10px] font-semibold text-muted-foreground uppercase tracking-wide">{h}</p>
                                        ))}
                                        <span />
                                    </div>

                                    <div className="divide-y divide-border">
                                        {assignedWorkers.map((w, i) => {
                                            const breakMinutes = getWorkerBreakMinutes(w)
                                            const workedMinutes = getWorkerMinutes(w)
                                            // Flag once they've worked past the job's required duration —
                                            // whether still clocked in (live overtime) or already checked
                                            // out, either way it's worth a manager's eyes before payroll.
                                            const isOvertime = !!w.checkedInAt && !!job?.minutes && workedMinutes > job.minutes
                                            return (
                                                <div
                                                    key={w.email}
                                                    className={cn(
                                                        "grid grid-cols-[2fr_1fr_1fr_1fr_1fr_auto] gap-4 px-5 py-3.5 items-center hover:bg-muted/50 transition-colors cursor-pointer",
                                                        isOvertime && "bg-amber-50/40"
                                                    )}
                                                    onClick={() => onNavigate(`/workers/${w.worker}/worker-profile`, backLinkState(job.title))}
                                                >
                                                    <div className="flex items-center gap-2.5">
                                                        <Avatar initials={getInitials(w.fullname)} size="sm" index={i} src={w.profilePhoto?.url} />
                                                        <div>
                                                            <p className="text-sm font-medium text-foreground">{w.fullname}</p>
                                                            <p className="text-[10px] text-muted-foreground">{w.email}</p>
                                                            {w.manuallyAdjusted && (
                                                                <span className="inline-flex items-center gap-1 text-[9px] font-semibold text-blue-700 bg-blue-100 px-1.5 py-0.5 rounded-full mt-1">
                                                                    <Pencil size={8} /> Manually entered
                                                                </span>
                                                            )}
                                                            {w.payRateIsCustom && (
                                                                <span className="inline-flex items-center gap-1 text-[9px] font-semibold text-blue-700 bg-blue-100 px-1.5 py-0.5 rounded-full mt-1">
                                                                    <Banknote size={8} /> {formatCurrency(w.payRate ?? 0)}/hr · own rate
                                                                </span>
                                                            )}
                                                            {w.cancellationType === "no_show" && (
                                                                <span className="inline-flex items-center gap-1 text-[9px] font-semibold text-rose-700 bg-rose-100 px-1.5 py-0.5 rounded-full mt-1">
                                                                    <Ban size={8} /> No-show
                                                                </span>
                                                            )}
                                                        </div>
                                                    </div>
                                                    <p className="text-xs font-semibold text-foreground mono">
                                                        {w.checkedInAt ? dayjs(w.checkedInAt).format("HH:mm") : "—"}
                                                    </p>
                                                    <div>
                                                        {w.checkedOutAt
                                                            ? <p className="text-xs font-semibold text-foreground ">{dayjs(w.checkedOutAt).format("HH:mm")}</p>
                                                            : w.checkedInAt
                                                                ? <span className="flex items-center gap-1 text-xs text-blue-600 font-semibold"><span className="w-1.5 h-1.5 bg-blue-500 rounded-full pulse-dot" />Live</span>
                                                                : <span className="text-xs text-slate-300">—</span>
                                                        }
                                                    </div>
                                                    <p className="text-xs text-muted-foreground mono">{breakMinutes > 0 ? formatDuration(breakMinutes) : "—"}</p>
                                                    <div>
                                                        <p className={cn("text-xs font-semibold mono", isOvertime ? "text-amber-700" : "text-emerald-700")}>
                                                            {w.checkedInAt ? formatDuration(workedMinutes) : "—"}
                                                        </p>
                                                        {isOvertime && (
                                                            <span className="inline-flex items-center gap-1 text-[9px] font-semibold text-amber-700 bg-amber-100 px-1.5 py-0.5 rounded-full mt-1">
                                                                <Flag size={8} /> +{formatDuration(workedMinutes - job.minutes!)} over
                                                            </span>
                                                        )}
                                                    </div>
                                                    {timeLogActions(w)}
                                                </div>
                                            )
                                        })}
                                    </div>

                                    {/* Totals row */}
                                    <div className="grid grid-cols-[2fr_1fr_1fr_1fr_1fr_auto] gap-4 px-5 py-3.5 bg-muted/60 border-t border-[var(--border)]">
                                        <p className="text-xs font-bold text-foreground col-span-4">Estimated Total Billable</p>
                                        <p className="text-xs font-bold text-emerald-700">{formatDuration(totalMinutes)}</p>
                                        <span />
                                    </div>
                                </div></div>
                            </Card>
                        )}

                    </div>

                    <div className={tabSection("activity")}>
                        {/* Activity timeline */}
                        <Card className="p-5">
                            <h3 className="text-sm font-semibold text-foreground mb-5">Activity Timeline</h3>
                            <div className="flex flex-col gap-0 relative">
                                {/* <div className="absolute left-[7px] top-4 bottom-4 w-px bg-muted" /> */}
                                {
                                    data?.activity?.length === 0 && (
                                        <div className="px-5 py-8 text-center">
                                            <div className="w-10 h-10 rounded-full bg-muted flex items-center justify-center mx-auto mb-2">
                                                <FileText size={16} className="text-muted-foreground" />
                                            </div>
                                            <p className="text-xs text-muted-foreground font-medium">No activity yet</p>
                                            <p className="text-[10px] text-muted-foreground mt-0.5">All job activity will appear here</p>
                                        </div>
                                    )
                                }
                                {
                                    data?.activity?.map((entry: ActivityLogEntry, i: number) => (
                                        <div key={i} className="">

                                            <div className="flex-1 min-w-0 pt-px">
                                                <p className="text-sm text-foreground leading-snug">{describeActivity(entry)}</p>
                                            </div>
                                        </div>
                                    ))}
                            </div>
                        </Card>
                    </div>
                </div>

                {/* Right — 1 col */}
                <div className="flex flex-col gap-5">

                    <div className={tabSection("details")}>
                        {isDesktop && job.recurringJob && <RecurringScheduleCard key={job.recurringJob} scheduleId={job.recurringJob} jobTitle={job.title} />}
                        {/* Manager actions */}
                        <Card className="p-5">
                            <h3 className="text-sm font-semibold text-foreground mb-3">Status & actions</h3>
                            <div className="flex flex-col gap-2.5">
                                {job?.status === 'in-progress' && (
                                    <button
                                        onClick={() => setShowApproveModal(true)}
                                        className="w-full h-11 rounded-xl bg-emerald-500 text-white text-sm font-bold hover:bg-emerald-600 active:scale-[0.98] transition-all flex items-center justify-center gap-2 shadow-sm shadow-emerald-500/25"
                                    >
                                        <CheckCircle2 size={15} /> Approve & Complete
                                    </button>
                                )}
                                {job?.status === 'completed' ? (
                                    <>
                                        <div className="w-full h-11 rounded-xl bg-emerald-50 border border-emerald-200 flex items-center justify-center gap-2">
                                            <CheckCircle2 size={14} className="text-emerald-600" />
                                            <span className="text-sm font-semibold text-emerald-700">Job Approved</span>
                                        </div>
                                        {invoiceLinks.length > 0 ? (
                                            invoiceLinks.map(({ invoiceId, label }) => (
                                                <button
                                                    key={invoiceId}
                                                    onClick={() => onNavigate(`/invoices/${invoiceId}`, backLinkState(job.title))}
                                                    className="w-full h-10 rounded-xl bg-card border border-[var(--primary)]/20 text-[var(--primary)] text-sm font-semibold hover:bg-[var(--primary)]/5 transition-colors flex items-center justify-center gap-2"
                                                >
                                                    <Receipt size={13} /> {label}
                                                </button>
                                            ))
                                        ) : (
                                            <button
                                                onClick={() => onNavigate(`/invoices/new?jobId=${id}`)}
                                                className="w-full h-10 rounded-xl bg-[var(--primary)] text-white text-sm font-semibold hover:bg-primary/90 transition-colors flex items-center justify-center gap-2 shadow-sm shadow-[var(--primary)]/20"
                                            >
                                                <Receipt size={13} /> Generate Invoice
                                            </button>
                                        )}
                                    </>
                                ) :
                                    <>
                                        <Sheet>
                                            <SheetTrigger
                                                className={
                                                    cn(
                                                        (job.status === 'cancelled') && "opacity-50 cursor-not-allowed bg-muted"
                                                    )
                                                }
                                                disabled={job.status === 'cancelled' || updateStatusMutation.isPending}
                                            >
                                                <button
                                                    // onClick={() => deleteJob(job!._id as string).then(undefined => {
                                                    //     navigate("/jobs")
                                                    // })}
                                                    className={
                                                        cn("w-full h-10 rounded-xl border border-green-100 bg-green-400 text-sm font-semibold text-white/90 hover:bg-green-500 flex items-center justify-center gap-2 transition-colors mt-1",
                                                            (job.status === 'cancelled') && "cursor-not-allowed  rounded-full"
                                                        )
                                                    }>
                                                    <CheckCircle2 size={15} /> Approve & Complete
                                                </button>
                                            </SheetTrigger>
                                            <SheetContent className="sm:max-w-[405px] rounded-2xl shadow-2xl max-h-fit top-[calc(20%-8rem)] p-o right-10 rounded-sm" side="right">


                                                <div className="bg-card=  w-full max-w-md p-6 animate-fade-in bg-transparent">
                                                    <div className="w-12 h-12 rounded-full bg-emerald-100 flex items-center justify-center mx-auto mb-4">
                                                        <CheckCircle2 size={24} className="text-emerald-600" />
                                                    </div>
                                                    <h3 className="text-base font-bold text-foreground text-center mb-1">Approve this job?</h3>
                                                    <p className="text-sm text-muted-foreground text-center mb-6">This will mark the job as completed and notify all workers. Hours will be submitted for payroll.</p>

                                                    {/* The interactive approve/adjust/reject controls live in the
                                                    always-visible card at the top of the page (reachable whether
                                                    or not this job is already completed) — this just explains
                                                    why the button below is disabled. */}
                                                    {pendingOvertimeWorkers.length > 0 && (
                                                        <div className="mb-5 flex items-center gap-2 bg-amber-50 border border-amber-200 rounded-xl px-3.5 py-3">
                                                            <Flag size={13} className="text-amber-600 shrink-0" />
                                                            <p className="text-xs text-amber-800">
                                                                {pendingOvertimeWorkers.length} worker{pendingOvertimeWorkers.length > 1 ? 's' : ''} still need{pendingOvertimeWorkers.some(w => w.clockOutReason === "auto_closed") ? " timesheet" : " overtime"} review — resolve the flagged card{pendingOvertimeWorkers.length > 1 ? 's' : ''} above before approving.
                                                            </p>
                                                        </div>
                                                    )}

                                                    <div className="bg-muted rounded-xl p-4 mb-5 flex flex-col gap-2">
                                                        {[
                                                            { label: 'Job', value: job?.title.split('—')[0].trim() },
                                                            { label: 'Workers', value: `${assignedWorkers.length} workers` },
                                                            { label: 'Total Hours', value: `${formatDuration(totalMinutes)}` },
                                                            { label: 'Est. Cost', value: `${formatCurrency(estimatedCost)}` },
                                                        ].map(r => (
                                                            <div key={r.label} className="flex items-center justify-between">
                                                                <p className="text-xs text-muted-foreground">{r.label}</p>
                                                                <p className="text-xs font-semibold text-foreground">{r.value}</p>
                                                            </div>
                                                        ))}
                                                    </div>
                                                    <div className="flex gap-3">
                                                        {/* <button
                                                        onClick={() => setShowApproveModal(false)}
                                                        className="flex-1 h-11 rounded-xl border border-[var(--border)] text-sm font-semibold text-muted-foreground hover:bg-muted transition-colors"
                                                    >
                                                        Cancel
                                                    </button> */}
                                                        <button
                                                            onClick={() => updateStatusMutation.mutate("completed", { onSuccess: () => setStatusEditOpenActions(false) })}
                                                            disabled={pendingOvertimeWorkers.length > 0 || updateStatusMutation.isPending}
                                                            title={pendingOvertimeWorkers.length > 0 ? "Resolve the overtime above before approving" : undefined}
                                                            className="flex-1 h-11 rounded-xl bg-emerald-500 text-white text-sm font-bold hover:bg-emerald-600 transition-colors shadow-sm shadow-emerald-500/25 disabled:opacity-40 disabled:cursor-not-allowed"
                                                        >
                                                            Approve Job
                                                        </button>
                                                    </div>
                                                    {pendingOvertimeWorkers.length > 0 && (
                                                        <p className="text-[11px] text-amber-600 text-center mt-2.5">
                                                            Resolve the overtime above before approving this job.
                                                        </p>
                                                    )}
                                                </div>

                                            </SheetContent>
                                        </Sheet>
                                        <Popover open={statusEditOpenActions} onOpenChange={setStatusEditOpenActions}>
                                            <PopoverTrigger asChild disabled={job?.status === 'cancelled'}>
                                                <button
                                                    title={job?.status === 'cancelled' ? "Cannot change status of a cancelled job" : undefined}
                                                    disabled={job?.status === 'cancelled'}
                                                    className={cn("w-full h-10 rounded-xl border border-[var(--border)] text-sm font-semibold text-muted-foreground hover:bg-muted flex items-center justify-center gap-2 transition-colors bg-muted",
                                                        job?.status === 'cancelled' && "opacity-50 cursor-not-allowed"
                                                    )}
                                                >
                                                    <Flag size={13} className="text-muted-foreground" /> Change Status
                                                </button>
                                            </PopoverTrigger>
                                            <PopoverContent align="start" className=" w-56 flex flex-col gap-1">
                                                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide px-1 pb-1">Job status</p>
                                                {JOB_STATUSES.map(opt => (
                                                    <button
                                                        key={opt.value}
                                                        type="button"
                                                        disabled={updateStatusMutation.isPending}
                                                        onClick={() => updateStatusMutation.mutate(opt.value, { onSuccess: () => setStatusEditOpenActions(false) })}
                                                        className={cn(
                                                            "flex items-center justify-between px-3 py-2 rounded-lg text-sm text-left transition-colors disabled:opacity-60 disabled:cursor-not-allowed",
                                                            job?.status === opt.value
                                                                ? "bg-[var(--primary)]/[0.06] text-[var(--primary)] font-semibold"
                                                                : "text-muted-foreground hover:bg-muted"
                                                        )}
                                                    >
                                                        {opt.label}
                                                        {job?.status === opt.value && <Check size={13} />}
                                                    </button>
                                                ))}
                                            </PopoverContent>
                                        </Popover>
                                        <div className="flex gap-2.5 mt-2">
                                            {job.status !== "cancelled" && (
                                                <button
                                                    onClick={cancelJobWithUndo}
                                                    className="flex-1 h-10 rounded-xl border border-amber-200 bg-amber-50 text-sm font-semibold text-amber-700 hover:bg-amber-100 flex items-center justify-center gap-2 transition-colors cursor-pointer mt-1"
                                                >
                                                    <SquareX size={13} />
                                                    Cancel Job
                                                </button>
                                            )}
                                            <Dialog open={deleteJobModalOpen} onOpenChange={setDeleteJobModalOpen}>
                                                <DialogTrigger asChild>
                                                    <button
                                                        className="
      flex-1 h-10 rounded-xl
      border border-red-200
      bg-red-50
      text-sm font-semibold text-red-600
      hover:bg-red-100
      flex items-center justify-center gap-2
      transition-colors cursor-pointer mt-1
    "
                                                    >
                                                        <Trash2 size={13} />
                                                        Delete Job
                                                    </button>
                                                </DialogTrigger>
                                                <DialogContent showCloseButton={false}>
                                                    <DialogHeader>
                                                        <div className="w-10 h-10 rounded-full bg-red-100 dark:bg-red-500/15 flex items-center justify-center mb-1">
                                                            <TriangleAlert size={18} className="text-red-600 dark:text-red-400" />
                                                        </div>
                                                        <DialogTitle>Delete this job?</DialogTitle>
                                                        <DialogDescription>
                                                            {job?.title ? <>This permanently deletes <span className="font-semibold text-foreground">{job.title}</span>,</> : "This permanently deletes the job,"} its attachments, and all assigned-worker records. This can&apos;t be undone.
                                                        </DialogDescription>
                                                    </DialogHeader>
                                                    <div className="flex items-center justify-end w-full gap-2">
                                                        <DialogClose asChild>
                                                            <Button type="button" variant="outline" disabled={deleteJobMutation.isPending}>Cancel</Button>
                                                        </DialogClose>
                                                        <Button
                                                            type="button"
                                                            className="bg-red-500 hover:bg-red-600 text-white"
                                                            size="lg"
                                                            variant="destructive"
                                                            disabled={deleteJobMutation.isPending}
                                                            onClick={() => deleteJobMutation.mutate()}
                                                        >
                                                            {deleteJobMutation.isPending && <Loader2 size={14} className="animate-spin" />}
                                                            {deleteJobMutation.isPending ? "Deleting…" : "Delete Job"}
                                                        </Button>
                                                    </div>
                                                </DialogContent>
                                            </Dialog>

                                        </div>
                                    </>
                                }
                                {(job?.status === 'assigned' || job?.status === 'accepted' || job.status === 'draft') && (
                                    <button
                                        onClick={() => onNavigate(`/jobs/${id}/edit?edit=assigned-workers#assigned-worker`, backLinkState(job.title))}
                                        className="w-full h-11 rounded-xl bg-[var(--primary)] text-white text-sm font-bold  transition-colors flex items-center justify-center gap-2 shadow-sm shadow-[var(--primary)]/20"
                                    >
                                        <Users size={14} /> Assign Workers
                                    </button>
                                )}





                            </div>
                        </Card>

                        {/* Assigned workers */}
                        <Card className="overflow-hidden">
                            <div className="flex items-center justify-between px-5 pt-5 pb-4 border-b border-[var(--border)]">
                                <div>
                                    <h3 className="text-sm font-semibold text-foreground">Assigned Workers</h3>
                                    <p className="text-xs text-muted-foreground mt-0.5">{assignedWorkers.length} assigned</p>
                                </div>
                                <button
                                    onClick={() => setShowAssignWorkersModal(true)}
                                    disabled={isJobLocked(job)}
                                    title={isJobLocked(job) ? "This job has already happened — who's assigned is locked" : undefined}
                                    className="h-7 px-2.5 rounded-lg bg-[var(--primary)]/10 text-[var(--primary)] text-xs font-semibold hover:bg-[var(--primary)]/20 transition-colors flex items-center gap-1 disabled:opacity-40 disabled:cursor-not-allowed disabled:hover:bg-[var(--primary)]/10"
                                >
                                    <Plus size={11} /> Add
                                </button>
                            </div>

                            {assignedWorkers.length === 0 ? (
                                <div className="px-5 py-8 text-center">
                                    <div className="w-10 h-10 rounded-full bg-muted flex items-center justify-center mx-auto mb-2">
                                        <Users size={16} className="text-muted-foreground" />
                                    </div>
                                    <p className="text-xs text-muted-foreground font-medium">No workers assigned</p>
                                    <p className="text-[10px] text-muted-foreground mt-0.5">Add workers to this job</p>
                                </div>
                            ) : (
                                <div className="divide-y divide-border">
                                    {assignedWorkers.map((w, i) => (
                                        <div
                                            key={w.email}
                                            className="flex items-center gap-3 px-5 py-3.5 hover:bg-muted/60 transition-colors cursor-pointer group"
                                            onClick={() => onNavigate(`/workers/${w.worker}/worker-profile`, backLinkState(job.title))}
                                        >

                                            {w.pendingApproval ? (
                                                <Tooltip>
                                                    <TooltipContent className='bg-black'>
                                                        Self-claimed — waiting on your approval
                                                    </TooltipContent>
                                                    <TooltipTrigger asChild>
                                                        <div className="p-1 rounded-full bg-amber-50">
                                                            <AlertCircle size={18} className='text-amber-500' />
                                                        </div>
                                                    </TooltipTrigger>
                                                </Tooltip>
                                            ) : w.status === "completed" ? (
                                                // Worker already clocked in and out — removing them now
                                                // would silently drop a worked (and billable) shift from
                                                // the job. No remove control here; unassign via the
                                                // worker's profile/time logs if a correction is genuinely needed.
                                                <Tooltip>
                                                    <TooltipTrigger asChild>
                                                        <div className="p-1 rounded-full" onClick={e => e.stopPropagation()}>
                                                            <Lock size={16} className='text-slate-300' />
                                                        </div>
                                                    </TooltipTrigger>
                                                    <TooltipContent className='bg-black'>
                                                        <span className='font-black'>{w.fullname}</span> already completed this job — can't be removed
                                                    </TooltipContent>
                                                </Tooltip>
                                            ) : (
                                                <Tooltip>
                                                    <TooltipTrigger asChild
                                                        onClick={e => {
                                                            e.stopPropagation()
                                                            removeWorkerWithUndo(w)
                                                        }}
                                                    >
                                                        <button
                                                            disabled={removeWorkerMutation.isPending}
                                                            className="p-1 cursor-pointer rounded-full hover:bg-muted transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                                                        >
                                                            <X size={20} className='text-rose-400' />
                                                        </button>
                                                    </TooltipTrigger>
                                                    <TooltipContent className='bg-black'>
                                                        Remove <span className='font-black '>{w.fullname}</span>  <br />
                                                        from this job
                                                    </TooltipContent>
                                                </Tooltip>
                                            )}

                                            <Avatar initials={w.fullname?.slice(0, 2)} size="sm" index={i} src={w.profilePhoto?.url} />
                                            <div className="flex-1 min-w-0">
                                                <p className="text-sm font-medium text-foreground group-hover:text-blue-700 transition-colors">{w.fullname}</p>
                                                <p className="text-[10px] text-muted-foreground">{w.email}</p>
                                                {w.payRateIsCustom && (
                                                    <span className="inline-block mt-1 text-[10px] font-semibold rounded-full px-2 py-0.5 bg-blue-100 text-blue-900 dark:bg-blue-500/20 dark:text-blue-200 tabular-nums">
                                                        {formatCurrency(w.payRate ?? 0)}/hr · own rate
                                                    </span>
                                                )}
                                                {(() => {
                                                    // Taker of another worker's offered shift — approving
                                                    // their claim also takes the giver off this job.
                                                    if (w.giveawayFrom && w.pendingApproval) {
                                                        const giver = assignedWorkers.find(g => g._id === w.giveawayFrom)
                                                        return (
                                                            <span className="inline-flex items-center gap-1 mt-1 px-1.5 py-0.5 rounded-md bg-violet-50 text-violet-600 text-[10px] font-semibold">
                                                                <Repeat2 size={10} />
                                                                Taking over from {giver?.fullname ?? "another worker"} — approving removes them
                                                            </span>
                                                        )
                                                    }
                                                    if (w.giveawayOfferedAt && w.status === "accepted") {
                                                        return (
                                                            <span className="inline-flex items-center gap-1 mt-1 px-1.5 py-0.5 rounded-md bg-violet-50 text-violet-600 text-[10px] font-semibold">
                                                                <Repeat2 size={10} />
                                                                {w.giveawayTakenBy ? "Handover awaiting your approval" : "Offering this shift to others"}
                                                            </span>
                                                        )
                                                    }
                                                    return null
                                                })()}
                                            </div>
                                            {w.pendingApproval ? (
                                                <div className="flex items-center gap-1.5">
                                                    <button
                                                        onClick={e => {
                                                            e.stopPropagation()
                                                            reviewClaimMutation.mutate({ assignmentId: w._id!, approve: true })
                                                        }}
                                                        disabled={reviewClaimMutation.isPending}
                                                        className="h-7 px-2.5 rounded-lg bg-emerald-50 text-emerald-600 text-xs font-semibold hover:bg-emerald-100 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                                                    >
                                                        Approve
                                                    </button>
                                                    <button
                                                        onClick={e => {
                                                            e.stopPropagation()
                                                            reviewClaimMutation.mutate({ assignmentId: w._id!, approve: false })
                                                        }}
                                                        disabled={reviewClaimMutation.isPending}
                                                        className="h-7 px-2.5 rounded-lg bg-rose-50 text-rose-500 text-xs font-semibold hover:bg-rose-100 transition-colors disabled:opacity-40 disabled:cursor-not-allowed"
                                                    >
                                                        Decline
                                                    </button>
                                                </div>
                                            ) : (
                                                <div className="flex items-center gap-2">
                                                    <StatusBadge status={w.status} />
                                                    <ChevronLeft size={12} className="text-slate-300 rotate-180" />
                                                </div>
                                            )}
                                        </div>
                                    ))}
                                </div>
                            )}
                        </Card>

                        {/* Clock-in Policy */}
                        <Card className="overflow-hidden border-border/80 shadow-sm">
                            {/* Header */}
                            <div className="flex items-start justify-between gap-4 p-5 pb-4">
                                <div className="flex items-start gap-3">
                                    <div
                                        className={cn(
                                            "flex h-9 w-9 shrink-0 items-center justify-center rounded-xl",
                                            job?.geofenceMode === "enforce"
                                                ? "bg-emerald-50 text-emerald-600"
                                                : job?.geofenceMode === "warn"
                                                    ? "bg-amber-50 text-amber-600"
                                                    : job?.geofenceMode === "off"
                                                        ? "bg-muted text-muted-foreground"
                                                        : "bg-blue-50 text-blue-600"
                                        )}
                                    >
                                        <MapPin size={17} />
                                    </div>

                                    <div>
                                        <h3 className="text-sm font-semibold text-foreground">
                                            Clock-in Policy
                                        </h3>

                                        <p className="mt-0.5 text-xs leading-5 text-muted-foreground">
                                            Control where workers are allowed to clock in
                                        </p>
                                    </div>
                                </div>

                                <Popover
                                    open={geofenceEditOpen}
                                    onOpenChange={openGeofenceEditor}
                                >
                                    <PopoverTrigger asChild>
                                        <button
                                            type="button"
                                            className="
            inline-flex h-8 items-center gap-1.5 rounded-lg
            border border-border bg-card px-2.5
            text-xs font-semibold text-muted-foreground
            shadow-sm transition-all
            hover:border-slate-300 hover:bg-muted hover:text-foreground
          "
                                        >
                                            <Pencil size={12} />
                                            Edit
                                        </button>
                                    </PopoverTrigger>

                                    <PopoverContent
                                        align="end"
                                        className="w-[340px] rounded-xl border-border p-0 shadow-xl"
                                    >
                                        {/* Popover heading */}
                                        <div className="border-b border-border px-4 py-3.5">
                                            <h4 className="text-sm font-semibold text-foreground">
                                                Clock-in location
                                            </h4>

                                            <p className="mt-0.5 text-xs text-muted-foreground">
                                                Choose how location should affect clock-in.
                                            </p>
                                        </div>

                                        <div className="space-y-2 p-4">
                                            {[
                                                {
                                                    value: "",
                                                    label: "Use company default",
                                                    description:
                                                        "Follow the company's standard clock-in policy.",
                                                    icon: Building2,
                                                },
                                                {
                                                    value: "off",
                                                    label: "No location check",
                                                    description:
                                                        "Workers can clock in from any location.",
                                                    icon: MapPinOff,
                                                },
                                                {
                                                    value: "warn",
                                                    label: "Record and flag",
                                                    description:
                                                        "Allow clock-in but flag workers outside the radius.",
                                                    icon: TriangleAlert,
                                                },
                                                {
                                                    value: "enforce",
                                                    label: "Require them on site",
                                                    description:
                                                        "Block clock-in when workers are outside the radius.",
                                                    icon: ShieldCheck,
                                                },
                                            ].map((opt) => {
                                                const Icon = opt.icon;
                                                const selected = geofenceModeInput === opt.value;

                                                return (
                                                    <button
                                                        key={opt.value}
                                                        type="button"
                                                        onClick={() =>
                                                            setGeofenceModeInput(
                                                                opt.value as typeof geofenceModeInput
                                                            )
                                                        }
                                                        className={cn(
                                                            `
                    flex w-full items-start gap-3 rounded-xl border
                    px-3 py-3 text-left transition-all
                  `,
                                                            selected
                                                                ? "border-[var(--primary)] bg-[var(--primary)]/[0.04] ring-1 ring-[var(--primary)]/10"
                                                                : "border-border hover:border-slate-300 hover:bg-muted/70"
                                                        )}
                                                    >
                                                        <div
                                                            className={cn(
                                                                "mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg",
                                                                selected
                                                                    ? "bg-[var(--primary)] text-white"
                                                                    : "bg-muted text-muted-foreground"
                                                            )}
                                                        >
                                                            <Icon size={15} />
                                                        </div>

                                                        <div className="min-w-0 flex-1">
                                                            <div className="flex items-center justify-between gap-2">
                                                                <p
                                                                    className={cn(
                                                                        "text-sm font-medium",
                                                                        selected
                                                                            ? "text-foreground"
                                                                            : "text-foreground"
                                                                    )}
                                                                >
                                                                    {opt.label}
                                                                </p>

                                                                <div
                                                                    className={cn(
                                                                        `
                          flex h-4 w-4 shrink-0 items-center
                          justify-center rounded-full border
                        `,
                                                                        selected
                                                                            ? "border-[var(--primary)] bg-[var(--primary)]"
                                                                            : "border-slate-300"
                                                                    )}
                                                                >
                                                                    {selected && (
                                                                        <Check
                                                                            size={10}
                                                                            strokeWidth={3}
                                                                            className="text-white"
                                                                        />
                                                                    )}
                                                                </div>
                                                            </div>

                                                            <p className="mt-0.5 pr-3 text-xs leading-4 text-muted-foreground">
                                                                {opt.description}
                                                            </p>
                                                        </div>
                                                    </button>
                                                );
                                            })}

                                            {/* Radius */}
                                            {geofenceModeInput &&
                                                geofenceModeInput !== "off" && (
                                                    <div className="mt-4 rounded-xl bg-muted p-3.5">
                                                        <div className="mb-2 flex items-center justify-between">
                                                            <div>
                                                                <p className="text-xs font-semibold text-foreground">
                                                                    Allowed radius
                                                                </p>

                                                                <p className="mt-0.5 text-[11px] text-muted-foreground">
                                                                    Distance from the job location
                                                                </p>
                                                            </div>

                                                            <span className="rounded-md bg-card px-2 py-1 text-xs font-semibold text-foreground shadow-sm ring-1 ring-slate-200">
                                                                {geofenceRadiusInput} m
                                                            </span>
                                                        </div>

                                                        <Input
                                                            type="number"
                                                            min={25}
                                                            max={5000}
                                                            step={25}
                                                            value={geofenceRadiusInput}
                                                            onChange={(e) =>
                                                                setGeofenceRadiusInput(
                                                                    Number(e.target.value)
                                                                )
                                                            }
                                                            className="h-9 bg-card"
                                                        />
                                                    </div>
                                                )}
                                        </div>

                                        {/* Actions */}
                                        <div className="flex items-center justify-end gap-2 border-t border-border bg-muted/50 px-4 py-3">
                                            <button
                                                type="button"
                                                onClick={() => setGeofenceEditOpen(false)}
                                                className="
              h-9 rounded-lg px-3
              text-xs font-semibold text-muted-foreground
              transition-colors hover:bg-muted
            "
                                            >
                                                Cancel
                                            </button>

                                            <button
                                                type="button"
                                                onClick={() => updateGeofenceMutation.mutate()}
                                                disabled={updateGeofenceMutation.isPending}
                                                className="
              h-9 rounded-lg bg-[var(--primary)] px-4
              text-xs font-semibold text-white
              transition-colors
              hover:bg-primary/90
              disabled:cursor-not-allowed disabled:opacity-60
            "
                                            >
                                                {updateGeofenceMutation.isPending
                                                    ? "Saving..."
                                                    : "Save changes"}
                                            </button>
                                        </div>
                                    </PopoverContent>
                                </Popover>
                            </div>

                            {/* Current policy */}
                            <div className="border-t border-border bg-muted/60 px-5 py-4">
                                {job?.geofenceMode === "enforce" ? (
                                    <div className="flex items-center justify-between gap-4">
                                        <div className="flex items-center gap-2">
                                            <span className="relative flex h-2 w-2">
                                                <span className="absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-40" />
                                                <span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
                                            </span>

                                            <div>
                                                <p className="text-sm font-semibold text-foreground">
                                                    On-site required
                                                </p>

                                                <p className="mt-0.5 text-xs text-muted-foreground">
                                                    Workers outside the allowed area cannot clock in.
                                                </p>
                                            </div>
                                        </div>

                                        <span className="shrink-0 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-semibold text-foreground shadow-sm">
                                            {job.geofenceRadiusMeters ?? 150} m
                                        </span>
                                    </div>
                                ) : job?.geofenceMode === "warn" ? (
                                    <div className="flex items-center justify-between gap-4">
                                        <div className="flex items-center gap-2">
                                            <span className="h-2 w-2 shrink-0 rounded-full bg-amber-500" />

                                            <div>
                                                <p className="text-sm font-semibold text-foreground">
                                                    Record & flag
                                                </p>

                                                <p className="mt-0.5 text-xs text-muted-foreground">
                                                    Out-of-range clock-ins are allowed but flagged for review.
                                                </p>
                                            </div>
                                        </div>

                                        <span className="shrink-0 rounded-lg border border-border bg-card px-2.5 py-1.5 text-xs font-semibold text-foreground shadow-sm">
                                            {job.geofenceRadiusMeters ?? 150} m
                                        </span>
                                    </div>
                                ) : job?.geofenceMode === "off" ? (
                                    <div className="flex items-center gap-2">
                                        <span className="h-2 w-2 shrink-0 rounded-full bg-slate-400" />

                                        <div>
                                            <p className="text-sm font-semibold text-foreground">
                                                Location check disabled
                                            </p>

                                            <p className="mt-0.5 text-xs text-muted-foreground">
                                                Workers can clock in regardless of their location.
                                            </p>
                                        </div>
                                    </div>
                                ) : (
                                    <div className="flex items-center gap-2">
                                        <span className="h-2 w-2 shrink-0 rounded-full bg-blue-500" />

                                        <div>
                                            <p className="text-sm font-semibold text-foreground">
                                                Company default
                                            </p>

                                            <p className="mt-0.5 text-xs text-muted-foreground">
                                                This job follows your company's default clock-in policy.
                                            </p>
                                        </div>
                                    </div>
                                )}
                            </div>
                        </Card>
                    </div>

                    <div className={tabSection("pay")}>
                        {/* Hours at a glance */}
                        <Card className="p-5">
                            <div className="flex items-center justify-between mb-4">
                                <h3 className="text-sm font-semibold text-foreground">Hours</h3>
                                {pendingOvertimeWorkers.length > 0
                                    ? <span className="text-[10px] font-semibold text-amber-700 bg-amber-100 px-2 py-1 rounded-full">Review needed</span>
                                    : job.status === "completed" && <span className="text-[10px] font-semibold text-emerald-700 bg-emerald-100 px-2 py-1 rounded-full">Approved</span>}
                            </div>
                            <div className="grid grid-cols-2 gap-2.5">
                                {[
                                    { label: "Scheduled", value: `${formatDuration(job.minutes)}${assignedWorkers.length > 1 ? " each" : ""}` },
                                    { label: "Clocked", value: totalMinutes > 0 ? formatDuration(totalMinutes) : "—" },
                                    { label: "Approved (paid)", value: approvedTotal != null ? formatDuration(approvedTotal) : "—" },
                                    { label: "Overtime", value: overtimeTotal > 0 ? formatDuration(overtimeTotal) : "—" },
                                ].map(t => (
                                    <div key={t.label} className="rounded-xl bg-muted/60 border border-[var(--border)] px-3 py-2.5">
                                        <p className="text-[10px] text-muted-foreground font-semibold uppercase tracking-wide">{t.label}</p>
                                        <p className="text-sm font-bold text-foreground mt-0.5 mono">{t.value}</p>
                                    </div>
                                ))}
                            </div>
                        </Card>
                        {/* Cost estimate */}
                        <Card className="p-5">
                            <h3 className="text-sm font-semibold text-foreground mb-4">Cost Summary</h3>
                            <div className="flex flex-col gap-2.5">
                                {[
                                    { label: 'Workers', value: `${assignedWorkers.length}` },
                                    { label: assignedWorkers.some(w => w.payRateIsCustom) ? 'Default pay rate' : 'Pay Rate', value: job?.payRate ? `${formatCurrency(job.payRate)}/hr` : '—' },
                                    {
                                        label: 'Charge Rate',
                                        value: job?.chargeType === 'fixed'
                                            ? `${formatCurrency(job?.chargeAmount ?? 0)} (fixed)`
                                            : job?.chargeRate ? `${formatCurrency(job.chargeRate)}/hr` : '—',
                                    },
                                    { label: 'Hours each', value: formatDuration(job?.minutes) },
                                    { label: 'Total hours', value: formatDuration(totalMinutes) },
                                    { label: 'Rate (avg actual)', value: avgRate ? `${formatCurrency(avgRate)}/hr` : '—' },
                                ].map(r => (
                                    <div key={r.label} className="flex items-center justify-between">
                                        <p className="text-xs text-muted-foreground">{r.label}</p>
                                        <p className="text-xs font-semibold text-foreground mono">{r.value}</p>
                                    </div>
                                ))}
                                <Divider className="my-1" />
                                <div className="flex items-center justify-between">
                                    <p className="text-sm font-bold text-foreground">Estimated Cost</p>
                                    <p className="text-base font-bold text-foreground mono">{formatCurrency(estimatedCost)}</p>
                                </div>
                                {estimatedCharge != null && (
                                    <div className="flex items-center justify-between">
                                        <p className="text-xs text-muted-foreground">Est. client charge</p>
                                        <p className="text-xs font-semibold text-foreground mono">{formatCurrency(estimatedCharge)}</p>
                                    </div>
                                )}
                                {estimatedMargin != null && (
                                    <div className="flex items-center justify-between">
                                        <p className="text-xs font-semibold text-foreground">Est. margin</p>
                                        <p className={cn("text-sm font-bold mono", estimatedMargin >= 0 ? "text-emerald-700" : "text-rose-600")}>
                                            {formatCurrency(estimatedMargin)}{estimatedCharge ? ` · ${Math.round((estimatedMargin / estimatedCharge) * 100)}%` : ""}
                                        </p>
                                    </div>
                                )}
                            </div>
                        </Card>
                    </div>

                    <div className={tabSection("activity")}>
                        {/* Progress — what's happened, and what's next */}
                        <Card className="p-5">
                            <h3 className="text-sm font-semibold text-foreground mb-3">Progress</h3>
                            {job.status === "cancelled" ? (
                                <div className="flex items-center gap-2 text-sm text-red-600 bg-red-50 border border-red-200 rounded-xl px-3.5 py-3 dark:bg-red-500/10 dark:border-red-500/30">
                                    <XCircle size={15} /> This job was cancelled{firstOf("job_cancelled") ? ` on ${dayjs(firstOf("job_cancelled")).format("D MMM, HH:mm")}` : ""}.
                                </div>
                            ) : (
                                <ol className="relative pl-6">
                                    <span className="absolute left-[7px] top-2 bottom-2 w-px bg-[var(--border)]" />
                                    {progressSteps.map((s, i) => (
                                        <li key={s.label} className="relative flex items-center justify-between gap-3 py-1.5">
                                            <span className={cn(
                                                "absolute -left-6 top-1/2 -translate-y-1/2 size-[15px] rounded-full border-2 bg-card flex items-center justify-center",
                                                s.done ? "bg-emerald-500 border-emerald-500" : i === nextStepIndex ? "border-[var(--primary)]" : "border-slate-300"
                                            )}>
                                                {s.done && <Check size={9} className="text-white" strokeWidth={3} />}
                                            </span>
                                            <span className={cn("text-sm", s.done ? "text-foreground" : i === nextStepIndex ? "font-semibold text-foreground" : "text-muted-foreground")}>
                                                {s.label}
                                            </span>
                                            {s.action ?? (s.done && s.at && (
                                                <span className="text-xs text-muted-foreground shrink-0">{dayjs(s.at).format("D MMM, HH:mm")}</span>
                                            ))}
                                        </li>
                                    ))}
                                </ol>
                            )}
                        </Card>
                    </div>
                </div>
            </div>


            <SaveAsTemplateDialog jobId={id!} jobTitle={job.title} open={saveTemplateOpen} onOpenChange={setSaveTemplateOpen} />

            {/* Phones: main actions stay under your thumb */}
            <div className="lg:hidden fixed inset-x-0 bottom-0 z-30 border-t border-[var(--border)] bg-card/95 backdrop-blur px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] flex items-center gap-2">
                <Button variant="outline" className="h-11" onClick={() => onNavigate(`/jobs/${id}/edit`, backLinkState(job.title))}>
                    <Edit size={15} /> Edit
                </Button>
                {primaryAction ? (
                    <Button className="h-11 flex-1" onClick={primaryAction.onClick}>
                        <primaryAction.icon size={15} /> {primaryAction.label}
                    </Button>
                ) : <span className="flex-1" />}
                <Sheet open={moreSheetOpen} onOpenChange={setMoreSheetOpen}>
                    <SheetTrigger asChild>
                        <Button variant="outline" size="icon" className="h-11 w-11" aria-label="More actions"><MoreHorizontal size={17} /></Button>
                    </SheetTrigger>
                    <SheetContent side="bottom" className="rounded-t-2xl px-2 pb-6">
                        <div className="mx-auto mt-2 mb-1 h-1.5 w-10 rounded-full bg-muted-foreground/30" />
                        {moreItems.map(item => (
                            <button
                                key={item.label}
                                type="button"
                                disabled={item.disabled}
                                onClick={() => runMoreItem(item.onClick)}
                                className={cn(
                                    "flex items-center gap-3 px-4 py-3.5 rounded-xl text-[15px] text-left disabled:opacity-60",
                                    item.danger ? "text-red-600" : "text-foreground"
                                )}
                            >
                                <item.icon size={17} /> {item.label}
                            </button>
                        ))}
                    </SheetContent>
                </Sheet>
            </div>
            <AssignWorkersModal
                // assignedWorkers
                jobId={id!}
                assignedWorkers={assignedWorkers}
                open={showAssignWorkersModal}
                onOpenChange={setShowAssignWorkersModal}
            />

            {/* Manual hours entry — for a worker whose phone died or who
                forgot to clock in/out but still did the work. Sets this
                assignment to completed with the hours the manager enters,
                not a live-computed duration. */}
            <Dialog open={manualEntryWorker !== null} onOpenChange={open => !open && setManualEntryWorker(null)}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Record hours worked</DialogTitle>
                        <DialogDescription>
                            {manualEntryWorker?.fullname} — for a shift with no clock-in, or missing/wrong clock data.
                            This marks the shift as completed with the hours you enter here.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-3">
                        <div className="space-y-1.5">
                            <Label htmlFor="manual-hours">Hours worked</Label>
                            <Input
                                id="manual-hours"
                                type="number"
                                step="0.25"
                                min="0"
                                max="24"
                                value={manualHours}
                                onChange={e => setManualHours(e.target.value)}
                                placeholder={job?.minutes ? `Scheduled: ${formatDuration(job.minutes)}` : "e.g. 3"}
                            />
                        </div>

                        {!manualEntryWorker?.checkedInAt && (
                            <div className="space-y-1.5">
                                <Label htmlFor="manual-date">Date worked</Label>
                                <Input
                                    id="manual-date"
                                    type="date"
                                    value={manualDate}
                                    onChange={e => setManualDate(e.target.value)}
                                />
                            </div>
                        )}

                        <div className="space-y-1.5">
                            <Label htmlFor="manual-reason">Reason</Label>
                            <Textarea
                                id="manual-reason"
                                value={manualReason}
                                onChange={e => setManualReason(e.target.value)}
                                placeholder="e.g. Phone died mid-shift — worker confirmed hours by text"
                                rows={3}
                            />
                        </div>
                    </div>

                    <DialogFooter>
                        <Button variant="outline" onClick={() => setManualEntryWorker(null)} disabled={manualAdjustMutation.isPending}>
                            Cancel
                        </Button>
                        <Button
                            disabled={
                                manualAdjustMutation.isPending ||
                                !manualHours ||
                                !(parseFloat(manualHours) > 0) ||
                                manualReason.trim().length === 0
                            }
                            onClick={() => {
                                if (!manualEntryWorker?._id) return
                                manualAdjustMutation.mutate({
                                    assignmentId: manualEntryWorker._id,
                                    hoursWorked: parseFloat(manualHours),
                                    reason: manualReason.trim(),
                                    workDate: manualDate || undefined,
                                })
                            }}
                        >
                            {manualAdjustMutation.isPending ? "Saving…" : "Record hours"}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Per-worker pay rate — same "custom rate, falls back to the
                job's default" model as the create-job wizard's WorkerPayRates,
                just editable after the fact from the Time Logs card. */}
            <Dialog open={payRateWorker !== null} onOpenChange={open => !open && setPayRateWorker(null)}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Set pay rate</DialogTitle>
                        <DialogDescription>
                            {payRateWorker?.fullname} — overrides the job's default of {formatCurrency(job?.payRate ?? 0)}/hr for this worker only.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-1.5">
                        <Label htmlFor="pay-rate-input">Pay rate</Label>
                        <div className="flex items-center h-10 px-2.5 gap-1 rounded-lg border border-input bg-background focus-within:ring-2 focus-within:ring-ring">
                            <span className="text-sm font-semibold text-muted-foreground">£</span>
                            <input
                                id="pay-rate-input"
                                type="number"
                                inputMode="decimal"
                                step="0.01"
                                min="0"
                                value={payRateInput}
                                onChange={e => setPayRateInput(e.target.value)}
                                className="flex-1 min-w-0 bg-transparent outline-none text-sm font-semibold text-foreground tabular-nums"
                            />
                            <span className="text-xs text-muted-foreground">/hr</span>
                        </div>
                    </div>

                    <DialogFooter>
                        {payRateWorker?.payRateIsCustom && (
                            <Button
                                variant="outline"
                                disabled={payRateMutation.isPending}
                                onClick={() => {
                                    if (!payRateWorker?._id) return
                                    payRateMutation.mutate({ assignmentId: payRateWorker._id, rate: null })
                                }}
                            >
                                Use default
                            </Button>
                        )}
                        <Button variant="outline" onClick={() => setPayRateWorker(null)} disabled={payRateMutation.isPending}>
                            Cancel
                        </Button>
                        <Button
                            disabled={payRateMutation.isPending || parseRateInput(payRateInput) === undefined}
                            onClick={() => {
                                if (!payRateWorker?._id) return
                                const rate = parseRateInput(payRateInput)
                                if (rate === undefined) return
                                payRateMutation.mutate({ assignmentId: payRateWorker._id, rate })
                            }}
                        >
                            {payRateMutation.isPending ? "Saving…" : "Save"}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* No-show — the worker was scheduled and never showed at all,
                as opposed to having worked with missing clock data. */}
            <Dialog open={noShowWorker !== null} onOpenChange={open => !open && setNoShowWorker(null)}>
                <DialogContent>
                    <DialogHeader>
                        <DialogTitle>Mark as no-show</DialogTitle>
                        <DialogDescription>
                            {noShowWorker?.fullname} was scheduled for this shift and never showed up or did any work.
                            This cancels their assignment — if they actually worked but clock data is missing, use
                            "Record hours worked" instead.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-1.5">
                        <Label htmlFor="no-show-reason">Reason</Label>
                        <Textarea
                            id="no-show-reason"
                            value={noShowReason}
                            onChange={e => setNoShowReason(e.target.value)}
                            placeholder="e.g. Never arrived, didn't respond to calls or messages"
                            rows={3}
                        />
                    </div>

                    <DialogFooter>
                        <Button variant="outline" onClick={() => setNoShowWorker(null)} disabled={noShowMutation.isPending}>
                            Cancel
                        </Button>
                        <Button
                            variant="destructive"
                            disabled={noShowMutation.isPending || noShowReason.trim().length === 0}
                            onClick={() => {
                                if (!noShowWorker?._id) return
                                noShowMutation.mutate({ assignmentId: noShowWorker._id, reason: noShowReason.trim() })
                            }}
                        >
                            {noShowMutation.isPending ? "Saving…" : "Mark as no-show"}
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>

            {/* Approve modal */}
            {showApproveModal && (
                <div className="fixed inset-0 bg-black/30 backdrop-blur-sm flex items-center justify-center z-50 p-4 animate-fade-in">
                    <div className="bg-card rounded-2xl shadow-2xl w-full max-w-md p-6 animate-fade-in">
                        <div className="w-12 h-12 rounded-full bg-emerald-100 flex items-center justify-center mx-auto mb-4">
                            <CheckCircle2 size={24} className="text-emerald-600" />
                        </div>
                        <h3 className="text-base font-bold text-foreground text-center mb-1">Approve this job?</h3>
                        <p className="text-sm text-muted-foreground text-center mb-6">This will mark the job as completed and notify all workers. Hours will be submitted for payroll.</p>
                        <div className="bg-muted rounded-xl p-4 mb-5 flex flex-col gap-2">
                            {[
                                { label: 'Job', value: job.title?.split('—')[0]?.trim() },
                                { label: 'Workers', value: `${assignedWorkers.length} workers` },
                                { label: 'Total Hours', value: formatDuration(totalMinutes) },
                                { label: 'Est. Cost', value: formatCurrency(estimatedCost) },
                            ].map(r => (
                                <div key={r.label} className="flex items-center justify-between">
                                    <p className="text-xs text-muted-foreground">{r.label}</p>
                                    <p className="text-xs font-semibold text-foreground">{r.value}</p>
                                </div>
                            ))}
                        </div>
                        <div className="flex gap-3">
                            <button
                                onClick={() => setShowApproveModal(false)}
                                className="flex-1 h-11 rounded-xl border border-[var(--border)] text-sm font-semibold text-muted-foreground hover:bg-muted transition-colors"
                            >
                                Cancel
                            </button>
                            <button
                                onClick={() => updateStatusMutation.mutate("completed", { onSuccess: () => setShowApproveModal(false) })}
                                disabled={updateStatusMutation.isPending}
                                className="flex-1 h-11 rounded-xl bg-emerald-500 text-white text-sm font-bold hover:bg-emerald-600 transition-colors shadow-sm shadow-emerald-500/25 disabled:opacity-60 disabled:cursor-not-allowed"
                            >
                                {updateStatusMutation.isPending ? "Approving..." : "Approve Job"}
                            </button>
                        </div>
                    </div>
                </div>
            )}
        </div>
    )
}
