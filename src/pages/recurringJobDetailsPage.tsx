import { calendarEntityLink } from '@/components/calendar/calendarLinks'
import { useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import {
    ChevronLeft, Edit2, Pencil, StopCircle, PlayCircle, RotateCcw,
    X, AlertTriangle, Clock, Users, Calendar, Info, MapPin,
} from 'lucide-react'
import {
    fmtDate, fmtDateLong, describeRecurrence, hasRecurringStopIntent, withoutRecurringStopIntent,
    type Frequency, type RecurringDetail, type RecurringOccurrence,
} from '@/utils/recurring'
import { useLocation, useNavigate, useParams, type LoaderFunctionArgs } from 'react-router'
import { backLinkState, useBackLink } from '@/hooks/useBackLink'
import { recurringJobDetailQuery } from '@/utils/recurringQueries'
import { useMutation, useQuery, type QueryClient } from '@tanstack/react-query'
import customFetch from '@/utils/customFetch'
import { queryClient } from '@/lib/queryClient'
import toast from 'react-hot-toast'
import { StatusBadge as JobStatusBadge } from '@/components/ui'
import { shiftHoursFrom, formatHours } from '@/components/create-job/wizardConfig'
import type { FileRef } from '@/utils/types'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { setWorkerAutoAccept } from '@/utils/api-request-functions'
import { formatCurrency } from '@/utils/format'
import { parseRateInput } from '@/utils/workerPay'

// ─── Data ─────────────────────────────────────────────────────────────────────

export const loader = (queryClient: QueryClient) => async ({ params }: LoaderFunctionArgs) => {
    // The card may have cached this schedule; refresh it before displaying
    // cancellation choices, counts and the current active state.
    await queryClient.fetchQuery({ ...recurringJobDetailQuery(params.id as string), staleTime: 0 })
    return null
}

const invalidateSchedule = (id: string) => {
    queryClient.invalidateQueries({ queryKey: ['recurring-job', id] })
    queryClient.invalidateQueries({ queryKey: ['recurring-jobs'] })
    queryClient.invalidateQueries({ queryKey: ['job'] })
    queryClient.invalidateQueries({ queryKey: ['jobs'] })
    queryClient.invalidateQueries({ queryKey: ['calendar'] })
    queryClient.invalidateQueries({ queryKey: ['workforce-planning'] })
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function ScheduleStatusBadge({ active }: { active: boolean }) {
    return (
        <span className={`rounded-full px-2.5 py-1 text-xs font-semibold ${active ? 'bg-emerald-50 text-emerald-700' : 'bg-muted text-muted-foreground'
            }`}>
            {active ? 'Active' : 'Stopped'}
        </span>
    )
}

// ─── Dialog backdrop ──────────────────────────────────────────────────────────

function Backdrop({ children, onClose }: { children: React.ReactNode; onClose: () => void }) {
    return (
        <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.15 }}
            className="fixed inset-0 z-[100] flex items-center justify-center p-4 bg-slate-900/40 backdrop-blur-sm"
            onClick={e => { if (e.target === e.currentTarget) onClose() }}
        >
            <motion.div
                initial={{ opacity: 0, scale: 0.97, y: 8 }}
                animate={{ opacity: 1, scale: 1, y: 0 }}
                exit={{ opacity: 0, scale: 0.97, y: 8 }}
                transition={{ duration: 0.18 }}
                className="w-full max-w-md"
            >
                {children}
            </motion.div>
        </motion.div>
    )
}

// ─── Stop schedule dialog ─────────────────────────────────────────────────────

function StopScheduleDialog({
    upcomingCount,
    onConfirm,
    onClose,
    loading,
}: {
    upcomingCount?: number
    onConfirm: (cancelFutureJobs: boolean) => void
    onClose: () => void
    loading: boolean
}) {
    const [choice, setChoice] = useState<'keep' | 'cancel'>('keep')
    const canCancel = typeof upcomingCount === 'number' && upcomingCount > 0
    const cancelSelected = choice === 'cancel'

    return (
        <Backdrop onClose={() => { if (!loading) onClose() }}>
            <div className="bg-card rounded-2xl shadow-2xl overflow-hidden">
                <div className="px-6 pt-6 pb-5 border-b border-border flex items-start justify-between">
                    <div>
                        <div className="flex items-center gap-2 mb-1">
                            <StopCircle size={16} className="text-muted-foreground" />
                            <h3 className="text-base font-bold text-foreground">Stop this recurring shift?</h3>
                        </div>
                        <p className="text-sm text-muted-foreground">Choose what should happen to shifts that have already been created.</p>
                    </div>
                    <button aria-label="Close confirmation" disabled={loading} onClick={onClose} className="w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:bg-muted transition-colors ml-3 shrink-0">
                        <X size={15} />
                    </button>
                </div>

                <div className="px-6 py-5 flex flex-col gap-3">
                    {/* Option A */}
                    <button
                        type="button"
                        disabled={loading}
                        aria-pressed={!cancelSelected}
                        onClick={() => setChoice('keep')}
                        className={`w-full text-left p-4 rounded-xl border-2 transition-all ${!cancelSelected ? 'border-[var(--primary)] bg-[var(--primary)]/[0.03]' : 'border-border hover:border-slate-300'
                            }`}
                    >
                        <div className="flex items-start gap-3">
                            <div className={`w-4 h-4 rounded-full border-2 mt-0.5 flex items-center justify-center shrink-0 transition-all ${!cancelSelected ? 'border-[var(--primary)]' : 'border-slate-300'}`}>
                                {!cancelSelected && <div className="w-2 h-2 rounded-full bg-[var(--primary)]" />}
                            </div>
                            <div>
                                <p className="text-sm font-bold text-foreground mb-0.5">Stop it repeating</p>
                                <p className="text-sm text-muted-foreground leading-relaxed">
                                    No new shifts will be created. Already scheduled shifts stay as they are.
                                </p>
                            </div>
                        </div>
                    </button>

                    {/* Option B */}
                    <button
                        type="button"
                        disabled={loading || !canCancel}
                        aria-pressed={cancelSelected}
                        onClick={() => setChoice('cancel')}
                        className={`w-full text-left p-4 rounded-xl border-2 transition-all disabled:opacity-60 disabled:cursor-not-allowed ${cancelSelected ? 'border-red-400 bg-red-50/40' : 'border-border hover:border-slate-300'
                            }`}
                    >
                        <div className="flex items-start gap-3">
                            <div className={`w-4 h-4 rounded-full border-2 mt-0.5 flex items-center justify-center shrink-0 transition-all ${cancelSelected ? 'border-red-500' : 'border-slate-300'}`}>
                                {cancelSelected && <div className="w-2 h-2 rounded-full bg-red-500" />}
                            </div>
                            <div>
                                <p className="text-sm font-bold text-foreground mb-0.5">Stop it and cancel upcoming shifts</p>
                                <p className="text-sm text-muted-foreground leading-relaxed">
                                    {upcomingCount == null ? 'The number of eligible shifts could not be verified. Bulk cancellation is unavailable until the schedule is refreshed.' : upcomingCount === 0 ? 'No upcoming shifts are eligible for cancellation.' : <>Stops the schedule and cancels <strong className="text-foreground">{upcomingCount}</strong> upcoming, unstarted shifts. Affected workers who already accepted will be notified.</>}
                                </p>
                            </div>
                        </div>
                    </button>
                </div>

                <div className="px-6 py-4 border-t border-border flex items-center justify-end gap-3">
                    <button disabled={loading} onClick={onClose} className="h-9 px-4 text-sm font-semibold text-muted-foreground border border-border rounded-xl hover:bg-muted transition-colors">
                        Keep schedule running
                    </button>
                    <button
                        onClick={() => onConfirm(cancelSelected)}
                        disabled={loading || (cancelSelected && !canCancel)}
                        className={`h-9 px-5 text-sm font-bold text-white rounded-xl transition-colors disabled:opacity-60 flex items-center gap-2 ${cancelSelected ? 'bg-red-600 hover:bg-red-700' : 'bg-[var(--primary)] hover:bg-primary/90'
                            }`}
                    >
                        {loading && <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />}
                        {loading ? 'Stopping…' : cancelSelected ? canCancel ? `Stop & cancel ${upcomingCount} shifts` : 'Cancel unavailable' : 'Stop schedule'}
                    </button>
                </div>
            </div>
        </Backdrop>
    )
}

// ─── Restart dialog ───────────────────────────────────────────────────────────

function RestartScheduleDialog({
    onConfirm,
    onClose,
    onEditInstead,
    blocked,
    loading,
}: {
    onConfirm: () => void
    onClose: () => void
    onEditInstead: () => void
    blocked: string | null
    loading: boolean
}) {
    if (blocked) {
        return (
            <Backdrop onClose={onClose}>
                <div className="bg-card rounded-2xl shadow-2xl p-6">
                    <div className="w-10 h-10 rounded-full bg-amber-50 flex items-center justify-center mb-4">
                        <AlertTriangle size={18} className="text-amber-500" />
                    </div>
                    <h3 className="text-base font-bold text-foreground mb-1">{"Can't restart this schedule"}</h3>
                    <p className="text-sm text-muted-foreground leading-relaxed mb-5">{blocked}</p>
                    <div className="flex gap-3">
                        <button onClick={onClose} className="flex-1 h-10 border border-border text-sm font-semibold text-muted-foreground rounded-xl hover:bg-muted transition-colors">
                            Close
                        </button>
                        <button onClick={onEditInstead} className="flex-1 h-10 bg-[var(--primary)] text-white text-sm font-bold rounded-xl hover:bg-primary/90 transition-colors">
                            Edit end date
                        </button>
                    </div>
                </div>
            </Backdrop>
        )
    }

    return (
        <Backdrop onClose={onClose}>
            <div className="bg-card rounded-2xl shadow-2xl p-6">
                <div className="flex items-center gap-2 mb-1">
                    <PlayCircle size={16} className="text-[var(--primary)]" />
                    <h3 className="text-base font-bold text-foreground">Restart recurring shift?</h3>
                </div>
                <p className="text-sm text-muted-foreground leading-relaxed mt-1 mb-6">
                    New shifts will be generated from today. Past dates will not be recreated.
                </p>
                <div className="flex items-center justify-end gap-3">
                    <button onClick={onClose} className="h-9 px-4 text-sm font-semibold text-muted-foreground border border-border rounded-xl hover:bg-muted transition-colors">
                        Cancel
                    </button>
                    <button
                        onClick={onConfirm}
                        disabled={loading}
                        className="h-9 px-5 text-sm font-bold text-white bg-[var(--primary)] rounded-xl hover:bg-primary/90 transition-colors disabled:opacity-60 flex items-center gap-2"
                    >
                        {loading && <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />}
                        {loading ? 'Restarting…' : 'Restart schedule'}
                    </button>
                </div>
            </div>
        </Backdrop>
    )
}

// ─── Edit pattern dialog ──────────────────────────────────────────────────────

const DAY_NAMES = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
const FREQUENCIES: { value: Frequency; label: string }[] = [
    { value: 'daily', label: 'Daily' },
    { value: 'weekly', label: 'Weekly' },
    { value: 'monthly', label: 'Monthly' },
]

export interface EditPatternForm {
    title: string
    frequency: Frequency
    interval: number
    daysOfWeek: number[]
    endDate: string
    maxOccurrences: string
    defaultWorkerIds: string[]
    /** worker id → raw rate text, for default workers paid other than the template's rate */
    workerPayRates: Record<string, string>
    startTime: string
    endTime: string
    payRate: string
    chargeType: 'hourly' | 'fixed'
    chargeRate: string
    chargeAmount: string
    geofenceMode: '' | 'off' | 'warn' | 'enforce'
    geofenceRadiusMeters: string
    autoAccept: boolean
}

const GEOFENCE_MODES = [
    { value: '', label: 'Use company default' },
    { value: 'off', label: 'No location check' },
    { value: 'warn', label: 'Record and flag' },
    { value: 'enforce', label: 'Require them on site' },
] as const

function EditPatternDialog({
    detail,
    workers,
    workersLoading,
    onClose,
    onSubmit,
    loading,
}: {
    detail: RecurringDetail
    workers: { _id: string; fullname: string; email: string }[]
    workersLoading: boolean
    onClose: () => void
    onSubmit: (form: EditPatternForm) => void
    loading: boolean
}) {
    const buildFormFromDetail = (d: RecurringDetail): EditPatternForm => ({
        title: d.templateJob.title,
        frequency: d.frequency,
        interval: d.interval,
        daysOfWeek: d.daysOfWeek ?? [],
        endDate: d.endDate ? d.endDate.slice(0, 10) : '',
        maxOccurrences: d.maxOccurrences ? String(d.maxOccurrences) : '',
        defaultWorkerIds: d.defaultWorkers.map(w => w._id),
        workerPayRates: Object.fromEntries(
            (d.workerPayRates ?? []).map(r => [r.worker, String(r.payRate)])
        ),
        startTime: d.templateJob.startTime,
        endTime: d.templateJob.endTime,
        payRate: String(d.templateJob.payRate ?? 0),
        chargeType: d.templateJob.chargeType ?? 'hourly',
        chargeRate: String(d.templateJob.chargeRate ?? 0),
        chargeAmount: String(d.templateJob.chargeAmount ?? 0),
        geofenceMode: d.templateJob.geofenceMode ?? '',
        geofenceRadiusMeters: String(d.templateJob.geofenceRadiusMeters ?? 150),
        autoAccept: !!d.templateJob.autoAccept,
    })

    const [form, setForm] = useState<EditPatternForm>(() => buildFormFromDetail(detail))
    // Never updated after mount — the baseline the Save button compares
    // against to know whether anything has actually changed.
    const initialFormRef = useRef(buildFormFromDetail(detail))

    const toggleDay = (d: number) => setForm(f => ({
        ...f,
        daysOfWeek: f.daysOfWeek.includes(d) ? f.daysOfWeek.filter(x => x !== d) : [...f.daysOfWeek, d].sort(),
    }))
    const toggleWorker = (id: string) => setForm(f => ({
        ...f,
        defaultWorkerIds: f.defaultWorkerIds.includes(id) ? f.defaultWorkerIds.filter(x => x !== id) : [...f.defaultWorkerIds, id],
    }))
    const setWorkerPayRate = (workerId: string, rate: string | undefined) => setForm(f => {
        const next = { ...f.workerPayRates }
        if (rate === undefined) delete next[workerId]
        else next[workerId] = rate
        return { ...f, workerPayRates: next }
    })

    const titleMissing = !form.title.trim()
    const daysMissing = form.frequency === 'weekly' && form.daysOfWeek.length === 0
    const timeMissing = !form.startTime || !form.endTime
    const payRateInvalid = form.payRate !== '' && (Number.isNaN(Number(form.payRate)) || Number(form.payRate) < 0)
    const chargeRateInvalid = form.chargeRate !== '' && (Number.isNaN(Number(form.chargeRate)) || Number(form.chargeRate) < 0)
    const chargeAmountInvalid = form.chargeType === 'fixed' && (form.chargeAmount === '' || Number.isNaN(Number(form.chargeAmount)) || Number(form.chargeAmount) <= 0)
    const radiusInvalid = form.geofenceRadiusMeters !== '' && (Number.isNaN(Number(form.geofenceRadiusMeters)) || Number(form.geofenceRadiusMeters) < 0)

    // Order doesn't carry meaning for either array (days get re-sorted on
    // toggle; worker selection order isn't a thing a manager would notice
    // or intend to change), so compare them as sets, not sequences.
    const sameMembers = (a: (string | number)[], b: (string | number)[]) =>
        a.length === b.length && [...a].sort().every((v, i) => v === [...b].sort()[i])
    const sameRates = (a: Record<string, string>, b: Record<string, string>) => {
        const aKeys = Object.keys(a)
        const bKeys = Object.keys(b)
        return aKeys.length === bKeys.length && aKeys.every(k => a[k] === b[k])
    }

    const initial = initialFormRef.current
    const isDirty =
        form.title.trim() !== initial.title ||
        form.autoAccept !== initial.autoAccept ||
        form.frequency !== initial.frequency ||
        form.interval !== initial.interval ||
        !sameMembers(form.daysOfWeek, initial.daysOfWeek) ||
        form.endDate !== initial.endDate ||
        form.maxOccurrences !== initial.maxOccurrences ||
        !sameMembers(form.defaultWorkerIds, initial.defaultWorkerIds) ||
        !sameRates(form.workerPayRates, initial.workerPayRates) ||
        form.startTime !== initial.startTime ||
        form.endTime !== initial.endTime ||
        form.payRate !== initial.payRate ||
        form.chargeType !== initial.chargeType ||
        form.chargeRate !== initial.chargeRate ||
        form.chargeAmount !== initial.chargeAmount ||
        form.geofenceMode !== initial.geofenceMode ||
        form.geofenceRadiusMeters !== initial.geofenceRadiusMeters

    const canSubmit = !titleMissing && !daysMissing && !timeMissing && !payRateInvalid && !chargeRateInvalid &&
        !chargeAmountInvalid && !radiusInvalid && form.interval >= 1 && isDirty

    const shiftHours = shiftHoursFrom(form.startTime, form.endTime)
    const isOvernight = !!form.startTime && !!form.endTime && form.endTime < form.startTime

    return (
        <Backdrop onClose={onClose}>
            <div className="bg-card rounded-2xl shadow-2xl overflow-hidden flex flex-col max-h-[85vh] w-full max-w-lg">
                <div className="px-6 pt-6 pb-5 border-b border-border flex items-start justify-between shrink-0">
                    <div>
                        <h3 className="text-base font-bold text-foreground">Edit schedule pattern</h3>
                        <p className="text-sm text-muted-foreground mt-0.5">
                            Pending future shifts are regenerated under the new pattern. Shifts a worker already accepted are left as-is.
                        </p>
                    </div>
                    <button onClick={onClose} className="w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:bg-muted transition-colors ml-3 shrink-0">
                        <X size={15} />
                    </button>
                </div>

                <div className="px-6 py-5 flex flex-col gap-5 overflow-y-auto">
                    {/* Name */}
                    <div className="flex flex-col gap-2">
                        <label htmlFor="schedule-title" className="text-sm font-semibold text-foreground">Name</label>
                        <input
                            id="schedule-title"
                            type="text"
                            maxLength={200}
                            value={form.title}
                            onChange={e => setForm(v => ({ ...v, title: e.target.value }))}
                            className={`h-10 px-3 rounded-xl border bg-background text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-primary/30 ${titleMissing ? 'border-red-300' : 'border-border'}`}
                        />
                        <p className="text-xs text-muted-foreground">
                            {titleMissing
                                ? 'A name is required.'
                                : 'Renames upcoming shifts too, including accepted ones. Past shifts keep their old name.'}
                        </p>
                    </div>

                    {/* Frequency */}
                    <div className="flex flex-col gap-2">
                        <label className="text-sm font-semibold text-foreground">Repeats</label>
                        <div className="grid grid-cols-3 gap-2">
                            {FREQUENCIES.map(f => (
                                <button
                                    key={f.value}
                                    type="button"
                                    onClick={() => setForm(v => ({ ...v, frequency: f.value }))}
                                    className={`h-10 rounded-xl text-sm font-semibold border-2 transition-all ${form.frequency === f.value
                                        ? 'border-[var(--primary)] bg-[var(--primary)]/[0.04] text-[var(--primary)]'
                                        : 'border-border text-muted-foreground hover:border-slate-300'
                                        }`}
                                >
                                    {f.label}
                                </button>
                            ))}
                        </div>
                    </div>

                    {/* Interval */}
                    <div className="flex items-center gap-3">
                        <Label className="text-sm font-semibold text-foreground shrink-0">Every</Label>
                        <Input
                            type="number"
                            min={1}
                            value={form.interval}
                            onChange={e => setForm(v => ({ ...v, interval: Math.max(1, Number(e.target.value) || 1) }))}
                            className="w-20 h-9 px-3 border border-border rounded-lg text-sm text-foreground bg-card focus:outline-none focus:ring-2 focus:ring-[var(--primary)]/15 focus:border-[var(--primary)]/40 transition-all"
                        />
                        <span className="text-sm text-muted-foreground">
                            {form.frequency === 'weekly' ? (form.interval === 1 ? 'week' : 'weeks') : form.frequency === 'monthly' ? (form.interval === 1 ? 'month' : 'months') : (form.interval === 1 ? 'day' : 'days')}
                        </span>
                    </div>

                    {/* Shift time */}
                    <div className="flex flex-col gap-2">
                        <label className="text-sm font-semibold text-foreground">Shift time</label>
                        <p className="text-xs text-muted-foreground -mt-1">
                            Applies to future shifts only — already-generated shifts, and any a worker has already accepted, keep their current time.
                        </p>
                        <div className="grid grid-cols-2 gap-3">
                            <div className="flex flex-col gap-1.5">
                                <label className="text-xs text-muted-foreground">Start time</label>
                                <Input
                                    type="time"
                                    value={form.startTime}
                                    onChange={e => setForm(v => ({ ...v, startTime: e.target.value }))}
                                    className="h-9 px-3 border border-border rounded-lg text-sm text-foreground bg-card focus:outline-none focus:ring-2 focus:ring-[var(--primary)]/15 focus:border-[var(--primary)]/40 transition-all"
                                />
                            </div>
                            <div className="flex flex-col gap-1.5">
                                <label className="text-xs text-muted-foreground">End time</label>
                                <Input
                                    type="time"
                                    value={form.endTime}
                                    onChange={e => setForm(v => ({ ...v, endTime: e.target.value }))}
                                    className="h-9 px-3 border border-border rounded-lg text-sm text-foreground bg-card focus:outline-none focus:ring-2 focus:ring-[var(--primary)]/15 focus:border-[var(--primary)]/40 transition-all"
                                />
                            </div>
                        </div>
                        {timeMissing ? (
                            <p className="text-xs text-amber-600 flex items-center gap-1">
                                <Info size={11} /> Start and end time are both required
                            </p>
                        ) : (
                            <div className="bg-blue-50 border border-blue-100 rounded-lg px-3.5 py-2 flex items-center gap-2">
                                <Clock size={13} className="text-blue-500 shrink-0" />
                                <p className="text-sm text-blue-700">
                                    <span className="font-semibold">{formatHours(shiftHours)}</span> shift duration
                                    {isOvernight && <span className="text-blue-500"> · overnight</span>}
                                </p>
                            </div>
                        )}
                    </div>

                    {/* Pay rate / charge rate / charge amount */}
                    <div className="flex flex-col gap-2">
                        <label className="text-sm font-semibold text-foreground">Rates</label>
                        <p className="text-xs text-muted-foreground -mt-1">
                            Applies to future shifts only — already-generated shifts, and any a worker has already accepted, keep their current rate.
                        </p>

                        <div className="flex flex-col gap-1.5">
                            <label className="text-xs text-muted-foreground">Pay rate (£/hr, to the worker)</label>
                            <Input
                                type="number"
                                min={0}
                                step="0.01"
                                value={form.payRate}
                                onChange={e => setForm(v => ({ ...v, payRate: e.target.value }))}
                                className="h-9 px-3 border border-border rounded-lg text-sm text-foreground bg-card focus:outline-none focus:ring-2 focus:ring-[var(--primary)]/15 focus:border-[var(--primary)]/40 transition-all"
                            />
                        </div>

                        <div className="flex flex-col gap-1.5">
                            <label className="text-xs text-muted-foreground">Client billing</label>
                            <div className="grid grid-cols-2 gap-2">
                                {(['hourly', 'fixed'] as const).map(opt => (
                                    <button
                                        key={opt}
                                        type="button"
                                        onClick={() => setForm(v => ({ ...v, chargeType: opt }))}
                                        className={`h-9 rounded-lg text-sm font-semibold border-2 transition-all capitalize ${form.chargeType === opt
                                            ? 'border-[var(--primary)] bg-[var(--primary)]/[0.04] text-[var(--primary)]'
                                            : 'border-border text-muted-foreground hover:border-slate-300'
                                            }`}
                                    >
                                        {opt}
                                    </button>
                                ))}
                            </div>
                        </div>

                        {form.chargeType === 'fixed' ? (
                            <div className="flex flex-col gap-1.5">
                                <label className="text-xs text-muted-foreground">Fixed charge (£ total)</label>
                                <Input
                                    type="number"
                                    min={0}
                                    step="0.01"
                                    value={form.chargeAmount}
                                    onChange={e => setForm(v => ({ ...v, chargeAmount: e.target.value }))}
                                    className="h-9 px-3 border border-border rounded-lg text-sm text-foreground bg-card focus:outline-none focus:ring-2 focus:ring-[var(--primary)]/15 focus:border-[var(--primary)]/40 transition-all"
                                />
                            </div>
                        ) : (
                            <div className="flex flex-col gap-1.5">
                                <label className="text-xs text-muted-foreground">Charge rate (£/hr, to the client)</label>
                                <Input
                                    type="number"
                                    min={0}
                                    step="0.01"
                                    value={form.chargeRate}
                                    onChange={e => setForm(v => ({ ...v, chargeRate: e.target.value }))}
                                    className="h-9 px-3 border border-border rounded-lg text-sm text-foreground bg-card focus:outline-none focus:ring-2 focus:ring-[var(--primary)]/15 focus:border-[var(--primary)]/40 transition-all"
                                />
                            </div>
                        )}

                        {(payRateInvalid || chargeRateInvalid || chargeAmountInvalid) && (
                            <p className="text-xs text-amber-600 flex items-center gap-1">
                                <Info size={11} /> Rates must be zero or a positive number{form.chargeType === 'fixed' ? ' (fixed charge must be greater than zero)' : ''}
                            </p>
                        )}
                    </div>

                    {/* Geofence */}
                    <div className="flex flex-col gap-2">
                        <label className="text-sm font-semibold text-foreground">Location check</label>
                        <p className="text-xs text-muted-foreground -mt-1">
                            Applies to future shifts only — already-generated shifts keep their current setting.
                        </p>
                        <div className="grid grid-cols-2 gap-2">
                            {GEOFENCE_MODES.map(opt => (
                                <button
                                    key={opt.value}
                                    type="button"
                                    onClick={() => setForm(v => ({ ...v, geofenceMode: opt.value }))}
                                    className={`h-9 px-2 rounded-lg text-xs font-semibold border-2 transition-all ${form.geofenceMode === opt.value
                                        ? 'border-[var(--primary)] bg-[var(--primary)]/[0.04] text-[var(--primary)]'
                                        : 'border-border text-muted-foreground hover:border-slate-300'
                                        }`}
                                >
                                    {opt.label}
                                </button>
                            ))}
                        </div>
                        {form.geofenceMode !== 'off' && form.geofenceMode !== '' && (
                            <div className="flex flex-col gap-1.5 mt-1">
                                <label className="text-xs text-muted-foreground">Radius (metres)</label>
                                <Input
                                    type="number"
                                    min={0}
                                    value={form.geofenceRadiusMeters}
                                    onChange={e => setForm(v => ({ ...v, geofenceRadiusMeters: e.target.value }))}
                                    className="h-9 px-3 w-32 border border-border rounded-lg text-sm text-foreground bg-card focus:outline-none focus:ring-2 focus:ring-[var(--primary)]/15 focus:border-[var(--primary)]/40 transition-all"
                                />
                                {radiusInvalid && (
                                    <p className="text-xs text-amber-600 flex items-center gap-1">
                                        <Info size={11} /> Radius must be zero or a positive number
                                    </p>
                                )}
                            </div>
                        )}
                    </div>

                    {/* Days of week */}
                    {form.frequency === 'weekly' && (
                        <div className="flex flex-col gap-2">
                            <label className="text-sm font-semibold text-foreground">Repeat on</label>
                            <div className="flex flex-wrap gap-2">
                                {DAY_NAMES.map((day, i) => (
                                    <button
                                        key={day}
                                        type="button"
                                        onClick={() => toggleDay(i)}
                                        className={`h-9 w-12 rounded-xl text-xs font-bold transition-all border ${form.daysOfWeek.includes(i)
                                            ? 'bg-[var(--primary)] text-white border-[var(--primary)]'
                                            : 'bg-card text-muted-foreground border-border hover:border-slate-300'
                                            }`}
                                    >
                                        {day}
                                    </button>
                                ))}
                            </div>
                            {daysMissing && (
                                <p className="text-xs text-amber-600 flex items-center gap-1">
                                    <Info size={11} /> Select at least one day
                                </p>
                            )}
                        </div>
                    )}

                    {/* End date + max occurrences */}
                    <div className="grid grid-cols-2 gap-3">
                        <div className="flex flex-col gap-1.5">
                            <label className="text-sm font-semibold text-foreground">End date</label>
                            <Input
                                type="date"
                                value={form.endDate}
                                onChange={e => setForm(v => ({ ...v, endDate: e.target.value }))}
                                className="h-9 px-3 border border-border rounded-lg text-sm text-foreground bg-card focus:outline-none focus:ring-2 focus:ring-[var(--primary)]/15 focus:border-[var(--primary)]/40 transition-all"
                            />
                            <p className="text-xs text-muted-foreground">Leave blank for no end date.</p>
                        </div>
                        <div className="flex flex-col gap-1.5">
                            <label className="text-sm font-semibold text-foreground">Max occurrences</label>
                            <Input
                                type="number"
                                min={1}
                                value={form.maxOccurrences}
                                onChange={e => setForm(v => ({ ...v, maxOccurrences: e.target.value }))}
                                placeholder="No limit"
                                className="h-9 px-3 border border-border rounded-lg text-sm text-foreground bg-card focus:outline-none focus:ring-2 focus:ring-[var(--primary)]/15 focus:border-[var(--primary)]/40 transition-all"
                            />
                        </div>
                    </div>

                    {/* Default workers */}
                    <div className="flex flex-col gap-2">
                        <label className="text-sm font-semibold text-foreground">Default workers</label>
                        <p className="text-xs text-muted-foreground -mt-1">Automatically assigned when new shifts are generated.</p>
                        {workersLoading ? (
                            <div className="h-24 rounded-xl bg-muted animate-pulse" />
                        ) : workers.length === 0 ? (
                            <p className="text-sm text-muted-foreground italic">No workers available.</p>
                        ) : (
                            <div className="flex flex-col gap-1 max-h-40 overflow-y-auto border border-border rounded-xl p-2">
                                {workers.map(w => (
                                    <label key={w._id} className="flex items-center gap-2.5 px-2 py-1.5 rounded-lg hover:bg-muted cursor-pointer">
                                        <Input
                                            type="checkbox"
                                            checked={form.defaultWorkerIds.includes(w._id)}
                                            onChange={() => toggleWorker(w._id)}
                                            className="rounded border-slate-300 text-[var(--primary)] focus:ring-[var(--primary)]/30"
                                        />
                                        <span className="text-sm text-foreground">{w.fullname}</span>
                                        <span className="text-xs text-muted-foreground">{w.email}</span>
                                    </label>
                                ))}
                            </div>
                        )}
                    </div>

                    {/* Rate per worker — same model as the create-job wizard's
                        WorkerPayRates: every default worker is on the
                        template's rate unless given their own. Applies to
                        every occurrence generated from here on; shifts
                        already created (especially accepted ones) keep
                        whatever they were assigned at. */}
                    {form.defaultWorkerIds.length > 0 && (
                        <div className="flex flex-col gap-2">
                            <label className="text-sm font-semibold text-foreground">Rate per worker</label>
                            <p className="text-xs text-muted-foreground -mt-1">Default workers paid something other than the template's rate.</p>
                            <ul className="divide-y divide-border border border-border rounded-xl overflow-hidden">
                                {form.defaultWorkerIds.map(id => {
                                    const w = workers.find(w => w._id === id)
                                    if (!w) return null
                                    const raw = form.workerPayRates[id]
                                    const isCustom = raw !== undefined
                                    return (
                                        <li key={id} className="px-3 py-2.5">
                                            <div className="flex flex-wrap items-center gap-2.5">
                                                <div className="flex-1 min-w-32">
                                                    <p className="text-sm font-medium text-foreground truncate">{w.fullname}</p>
                                                    <p className="text-[11px] text-muted-foreground truncate">{w.email}</p>
                                                </div>
                                                {isCustom ? (
                                                    <div className="flex flex-wrap items-center gap-2">
                                                        <label className="flex items-center h-9 w-32 px-2 gap-1 rounded-lg border-2 border-[var(--primary)] bg-card focus-within:ring-2 focus-within:ring-blue-500/40">
                                                            <span className="text-sm font-semibold text-muted-foreground">£</span>
                                                            <input
                                                                type="number"
                                                                inputMode="decimal"
                                                                step="0.01"
                                                                min="0"
                                                                aria-label={`Pay rate for ${w.fullname}`}
                                                                value={raw}
                                                                onChange={e => setWorkerPayRate(id, e.target.value)}
                                                                className="flex-1 min-w-0 bg-transparent outline-none text-sm font-bold text-foreground tabular-nums"
                                                            />
                                                            <span className="text-xs text-muted-foreground">/hr</span>
                                                        </label>
                                                        <button
                                                            type="button"
                                                            onClick={() => setWorkerPayRate(id, undefined)}
                                                            className="h-9 px-2 flex items-center gap-1.5 text-xs font-semibold text-[var(--primary)] hover:underline cursor-pointer"
                                                        >
                                                            <RotateCcw size={13} /> Use default
                                                        </button>
                                                    </div>
                                                ) : (
                                                    <div className="flex items-center gap-2">
                                                        <span className="text-sm font-semibold text-foreground tabular-nums">{formatCurrency(Number(form.payRate) || 0)}/hr</span>
                                                        <button
                                                            type="button"
                                                            onClick={() => setWorkerPayRate(id, form.payRate)}
                                                            className="h-9 px-3 flex items-center gap-1.5 rounded-lg border border-border bg-card text-xs font-semibold text-foreground hover:bg-muted transition-colors"
                                                        >
                                                            <Pencil size={12} /> Set own rate
                                                        </button>
                                                    </div>
                                                )}
                                            </div>
                                        </li>
                                    )
                                })}
                            </ul>
                        </div>
                    )}

                    {/* Auto-accept */}
                    <div className="flex items-start justify-between gap-3 rounded-xl border border-border p-3.5">
                        <div className="min-w-0">
                            <label htmlFor="auto-accept-schedule" className="text-sm font-semibold text-foreground cursor-pointer">Auto-accept this schedule</label>
                            <p className="text-xs text-muted-foreground mt-0.5 leading-relaxed">
                                Shifts generated by this schedule are accepted automatically for its default workers — no response needed. Only applies to this schedule, not other jobs those workers are on.
                            </p>
                        </div>
                        <Switch
                            id="auto-accept-schedule"
                            checked={form.autoAccept}
                            onCheckedChange={next => setForm(v => ({ ...v, autoAccept: next }))}
                            className="mt-0.5 shrink-0"
                        />
                    </div>
                </div>

                <div className="px-6 py-4 border-t border-border flex items-center justify-end gap-3 shrink-0 bg-card">
                    <button onClick={onClose} className="h-9 px-4 text-sm font-semibold text-muted-foreground border border-border rounded-xl hover:bg-muted transition-colors">
                        Cancel
                    </button>
                    <button
                        onClick={() => onSubmit(form)}
                        disabled={!canSubmit || loading}
                        className="h-9 px-5 text-sm font-bold text-white bg-[var(--primary)] rounded-xl hover:bg-primary/90 transition-colors disabled:opacity-60 flex items-center gap-2"
                    >
                        {loading && <span className="w-3.5 h-3.5 border-2 border-white border-t-transparent rounded-full animate-spin" />}
                        {loading ? 'Saving…' : 'Save changes'}
                    </button>
                </div>
            </div>
        </Backdrop>
    )
}

// ─── Pattern card ─────────────────────────────────────────────────────────────

function SchedulePatternCard({ schedule }: { schedule: RecurringDetail }) {
    const FREQ_LABEL: Record<string, string> = { daily: 'Daily', weekly: 'Weekly', monthly: 'Monthly' }

    const rows = [
        { label: 'Repeats', value: FREQ_LABEL[schedule.frequency] ?? schedule.frequency },
        { label: 'Every', value: schedule.interval === 1 ? `1 ${schedule.frequency === 'weekly' ? 'week' : schedule.frequency === 'monthly' ? 'month' : 'day'}` : `${schedule.interval} ${schedule.frequency === 'weekly' ? 'weeks' : schedule.frequency === 'monthly' ? 'months' : 'days'}` },
        schedule.daysOfWeek?.length ? { label: 'Days', value: schedule.daysOfWeek.map((d: number) => DAY_NAMES[d]).join(', ') } : null,
        { label: 'Start date', value: fmtDateLong(schedule.startDate) },
        { label: 'End date', value: schedule.endDate ? fmtDateLong(schedule.endDate) : 'No end date' },
        schedule.maxOccurrences ? { label: 'Max occurrences', value: String(schedule.maxOccurrences) } : null,
        { label: 'Shift time', value: `${schedule.templateJob.startTime}–${schedule.templateJob.endTime}` },
        { label: 'Pay rate', value: `£${schedule.templateJob.payRate.toFixed(2)}/hr` },
        schedule.templateJob.chargeType === 'fixed'
            ? { label: 'Client billing', value: `£${schedule.templateJob.chargeAmount.toFixed(2)} fixed` }
            : { label: 'Client billing', value: `£${schedule.templateJob.chargeRate.toFixed(2)}/hr` },
        { label: 'Location check', value: GEOFENCE_MODES.find(m => m.value === (schedule.templateJob.geofenceMode ?? ''))?.label ?? 'Use company default' },
        { label: 'Auto-accept', value: schedule.templateJob.autoAccept ? 'On for this schedule' : 'Off' },
        schedule.generatedUntil ? { label: 'Generated through', value: fmtDateLong(schedule.generatedUntil) } : null,
    ].filter(Boolean) as { label: string; value: string }[]

    return (
        <div className="bg-card rounded-xl border border-[var(--border)] p-6 ">
            <h3 className="text-sm font-bold text-foreground mb-4">Schedule pattern</h3>
            <div className="flex flex-col gap-0">
                {rows.map((row, i) => (
                    <div key={row.label} className={`flex items-center justify-between py-2.5 ${i < rows.length - 1 ? 'border-b border-slate-50' : ''}`}>
                        <span className="text-sm text-muted-foreground">{row.label}</span>
                        <span className="text-sm font-semibold text-foreground text-right">{row.value}</span>
                    </div>
                ))}
            </div>
        </div>
    )
}

// ─── Default workers card ─────────────────────────────────────────────────────

function DefaultWorkersCard({
    workers,
    recurringJobId,
}: {
    workers: { _id: string; fullname: string; email: string; profilePhoto?: FileRef | null; autoAcceptAssignments?: boolean }[]
    recurringJobId: string
}) {
    const COLORS = ['var(--primary)', '#0D9488', '#7C3AED', '#B45309']
    const [savingId, setSavingId] = useState<string | null>(null)

    const handleToggle = async (workerId: string, next: boolean) => {
        setSavingId(workerId)
        const ok = await setWorkerAutoAccept(workerId, next)
        if (ok) queryClient.invalidateQueries({ queryKey: ['recurring-job', recurringJobId] })
        setSavingId(null)
    }

    return (
        <div className="bg-card rounded-xl border border-[var(--border)] p-6">
            <h3 className="text-sm font-bold text-foreground mb-1">Default workers</h3>
            <p className="text-xs text-muted-foreground mb-4">Automatically assigned when new shifts are generated.</p>
            {workers.length === 0 ? (
                <p className="text-sm text-muted-foreground italic">No default workers. New shifts are created without automatic worker assignments.</p>
            ) : (
                <div className="flex flex-col gap-4">
                    {workers.map((w, i) => (
                        <div key={w._id} className="flex items-center gap-3">
                            {w.profilePhoto?.url ? (
                                <img src={w.profilePhoto.url} alt={w.fullname} className="w-8 h-8 rounded-full object-cover shrink-0" />
                            ) : (
                                <div
                                    className="w-8 h-8 rounded-full flex items-center justify-center text-[11px] font-bold text-white shrink-0"
                                    style={{ background: COLORS[i % COLORS.length] }}
                                >
                                    {w.fullname.split(' ').map(n => n[0]).join('').slice(0, 2)}
                                </div>
                            )}
                            <div className="min-w-0 flex-1">
                                <p className="text-sm font-semibold text-foreground truncate">{w.fullname}</p>
                                <p className="text-xs text-muted-foreground truncate">{w.email}</p>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                                <span className="text-[11px] text-muted-foreground">Auto-accept</span>
                                <Switch
                                    checked={!!w.autoAcceptAssignments}
                                    disabled={savingId === w._id}
                                    onCheckedChange={next => handleToggle(w._id, next)}
                                />
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </div>
    )
}

// ─── Schedule metadata card ───────────────────────────────────────────────────

function ScheduleMetadataCard({ detail }: { detail: RecurringDetail }) {
    const rows = [
        { label: 'Created by', value: detail.createdBy.fullname },
        { label: 'Created', value: fmtDateLong(detail.createdAt) },
        { label: 'Total generated', value: `${detail.occurrenceCount} shifts` },
        { label: 'Upcoming', value: `${detail.upcomingCount} shifts` },
    ]
    return (
        <div className="bg-card rounded-xl border border-[var(--border)] p-5">
            <h3 className="text-xs font-bold uppercase tracking-widest text-muted-foreground mb-3">Schedule details</h3>
            {rows.map(r => (
                <div key={r.label} className="flex items-center justify-between py-1.5">
                    <span className="text-xs text-muted-foreground">{r.label}</span>
                    <span className="text-xs font-semibold text-foreground">{r.value}</span>
                </div>
            ))}
        </div>
    )
}

// ─── Occurrence row ───────────────────────────────────────────────────────────

function OccurrenceRow({
    occ,
    onNavigate,
}: {
    occ: RecurringOccurrence
    onNavigate: (path: string) => void
}) {
    return (
        <button
            onClick={() => onNavigate(`/jobs/${occ._id}`)}
            className="w-full text-left flex items-center gap-4 px-5 py-4 hover:bg-muted/70 transition-colors border-b border-slate-50 last:border-0 group"
        >
            <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-0.5 flex-wrap">
                    <p className="text-xs font-semibold text-muted-foreground">{fmtDate(occ.date)}</p>
                    <p className="text-sm font-semibold text-foreground truncate">{occ.title}</p>
                </div>
                <div className="flex items-center gap-3 flex-wrap">
                    <span className="text-xs text-muted-foreground flex items-center gap-1">
                        <Clock size={10} /> {occ.startTime}–{occ.endTime}
                    </span>
                    {occ.requiredWorkers > 0 && occ.status !== 'completed' && occ.status !== 'cancelled' && (
                        <span className="text-xs text-muted-foreground flex items-center gap-1">
                            <Users size={10} /> {occ.requiredWorkers} workers needed
                        </span>
                    )}
                </div>
            </div>
            <div className="flex items-center gap-2 shrink-0">
                <JobStatusBadge status={occ.status} />
                <ChevronLeft size={14} className="rotate-180 text-slate-300 group-hover:text-muted-foreground transition-colors" />
            </div>
        </button>
    )
}

// ─── Occurrences tabs ─────────────────────────────────────────────────────────

function OccurrencesTabs({
    detail,
    active,
    onNavigate,
}: {
    detail: RecurringDetail
    active: boolean
    onNavigate: (path: string, state?: object) => void
}) {
    const [tab, setTab] = useState<'upcoming' | 'past'>('upcoming')
    const upcoming = detail.occurrences.upcoming
    const past = detail.occurrences.past
    const list = tab === 'upcoming' ? upcoming : past

    return (
        <div className="bg-card rounded-xl border border-[var(--border)] overflow-hidden">
            {/* Header */}
            <div className="px-5 pt-5 pb-0 border-b border-border">
                <h3 className="text-sm font-bold text-foreground mb-3">Generated shifts</h3>
                <div className="flex gap-0">
                    {(['upcoming', 'past'] as const).map(t => (
                        <button
                            key={t}
                            onClick={() => setTab(t)}
                            className={`px-4 py-2 text-sm font-semibold border-b-2 transition-all capitalize -mb-px ${tab === t
                                ? 'border-[var(--primary)] text-[var(--primary)]'
                                : 'border-transparent text-muted-foreground hover:text-foreground'
                                }`}
                        >
                            {t === 'upcoming' ? `Upcoming (${upcoming.length})` : `Past (${past.length})`}
                        </button>
                    ))}
                </div>
            </div>

            <AnimatePresence mode="wait">
                <motion.div
                    key={tab}
                    initial={{ opacity: 0, y: 4 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0 }}
                    transition={{ duration: 0.15 }}
                >
                    {list.length === 0 ? (
                        <div className="px-5 py-10 text-center">
                            <Calendar size={20} className="text-slate-300 mx-auto mb-2" />
                            <p className="text-sm text-muted-foreground">
                                {tab === 'upcoming'
                                    ? active
                                        ? 'No upcoming shifts. More may be generated automatically as this schedule progresses.'
                                        : 'This schedule is stopped and will not create new shifts.'
                                    : 'No past shifts for this schedule yet.'
                                }
                            </p>
                        </div>
                    ) : (
                        list.map(occ => (
                            <OccurrenceRow
                                key={occ._id}
                                occ={occ}
                                onNavigate={path => onNavigate(path, backLinkState(detail.templateJob.title))}
                            />
                        ))
                    )}
                </motion.div>
            </AnimatePresence>
        </div>
    )
}

// ─── Main detail page ─────────────────────────────────────────────────────────

export function RecurringJobDetail() {
    const { id } = useParams() as { id: string }
    const navigate = useNavigate()
    const location = useLocation()
    const back = useBackLink({ to: '/jobs/recurring', label: 'Recurring Shifts' })
    const onNavigate = (path: string, state?: object) => navigate(path, state ? { state } : undefined)

    const { schedule, occurrences, cancellableUpcomingCount } = useQuery(recurringJobDetailQuery(id)).data!
    const detail: RecurringDetail = { ...schedule, occurrences }
    const active = detail.active

    const [stopForId, setStopForId] = useState<string | null>(null)
    useEffect(() => { setStopForId(null) }, [id])
    useEffect(() => { if (!active) setStopForId(null) }, [active])
    // Consume the intent once, with router state preserved, so refresh/dismiss
    // doesn't reopen the dialog or perform any cancellation on its own.
    useEffect(() => {
        if (!hasRecurringStopIntent(location.search)) return
        if (active) setStopForId(id)
        navigate({ pathname: location.pathname, search: withoutRecurringStopIntent(location.search), hash: location.hash }, { replace: true, state: location.state })
    }, [active, id, location.pathname, location.search, location.hash, location.state, navigate])
    const [showRestart, setShowRestart] = useState(false)
    const [showEdit, setShowEdit] = useState(false)
    const [restartError, setRestartError] = useState<string | null>(null)

    const { data: editWorkers, isLoading: editWorkersLoading } = useQuery({
        queryKey: ['recurring-edit-workers'],
        queryFn: async () => {
            const { data } = await customFetch.get<{ users: { _id: string; fullname: string; email: string }[] }>(
                '/users/users',
                { params: { role: 'worker', limit: 100 } }
            )
            return data.users
        },
        enabled: showEdit,
    })

    const stopMutation = useMutation({
        mutationFn: (cancelFutureJobs: boolean) =>
            customFetch.patch(`/recurring-jobs/${id}/cancel`, { cancelFutureJobs }),
        onSuccess: ({ data }) => {
            setStopForId(null)
            invalidateSchedule(id)
            toast.success(data.message)
            if (data.notifiedWorkers?.length) {
                toast(`Workers with an already-accepted shift affected: ${data.notifiedWorkers.join(', ')}`, { duration: 7000 })
            }
        },
        onError: (err: any) => toast.error(err.response?.data?.msg ?? 'Failed to stop the schedule.'),
    })

    const restartMutation = useMutation({
        mutationFn: () => customFetch.patch(`/recurring-jobs/${id}/reactivate`),
        onSuccess: ({ data }) => {
            setShowRestart(false)
            setRestartError(null)
            invalidateSchedule(id)
            toast.success(data.message)
        },
        onError: (err: any) => setRestartError(err.response?.data?.msg ?? 'Failed to restart the schedule.'),
    })

    const editMutation = useMutation({
        mutationFn: (form: EditPatternForm) =>
            customFetch.patch(`/recurring-jobs/${id}`, {
                // Only sent when changed, so a plain pattern edit never touches names
                title: form.title.trim() !== detail.templateJob.title ? form.title.trim() : undefined,
                frequency: form.frequency,
                interval: form.interval,
                daysOfWeek: form.frequency === 'weekly' ? form.daysOfWeek : undefined,
                endDate: form.endDate || null,
                // No way to explicitly clear this server-side today — only
                // send it when set, leave the existing value alone otherwise.
                maxOccurrences: form.maxOccurrences ? Number(form.maxOccurrences) : undefined,
                defaultWorkers: form.defaultWorkerIds,
                workerPayRates: form.defaultWorkerIds
                    .map(id => ({ worker: id, payRate: parseRateInput(form.workerPayRates[id]) }))
                    .filter((r): r is { worker: string; payRate: number } => r.payRate !== undefined),
                startTime: form.startTime,
                endTime: form.endTime,
                payRate: form.payRate === '' ? undefined : Number(form.payRate),
                chargeType: form.chargeType,
                chargeRate: form.chargeRate === '' ? undefined : Number(form.chargeRate),
                chargeAmount: form.chargeAmount === '' ? undefined : Number(form.chargeAmount),
                geofenceMode: form.geofenceMode === '' ? null : form.geofenceMode,
                geofenceRadiusMeters: form.geofenceRadiusMeters === '' ? undefined : Number(form.geofenceRadiusMeters),
                autoAccept: form.autoAccept,
            }),
        onSuccess: ({ data }) => {
            setShowEdit(false)
            invalidateSchedule(id)
            toast.success(
                `Schedule updated.${data.renamedShifts ? ` ${data.renamedShifts} upcoming shift${data.renamedShifts === 1 ? '' : 's'} renamed.` : ''} ${data.regenerated} shift${data.regenerated === 1 ? '' : 's'} regenerated under the new pattern — any already accepted by a worker were left as-is.`,
                { duration: 7000 }
            )
        },
        onError: (err: any) => toast.error(err.response?.data?.msg ?? 'Failed to update the schedule.'),
    })

    // Populated as { name } by the detail endpoint. Never show a bare id.
    const rawClient = detail.templateJob.client
    const clientName = rawClient && typeof rawClient === 'object' ? rawClient.name : null

    const endDatePassed = !!detail.endDate && new Date(detail.endDate) < new Date()

    return (
        <div className="p-6 max-w-8xl mx-x-auto">
            {/* Back link */}
            <button
                onClick={() => onNavigate(back.to)}
                className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors mb-5"
            >
                <ChevronLeft size={15} /> {back.label}
            </button>

            {/* Header */}
            <div className="flex items-start justify-between gap-4 mb-6 flex-wrap">
                <div className="flex-1 min-w-0">
                    <div className="flex items-center gap-3 mb-1.5 flex-wrap">
                        <h1 className="text-xl font-bold text-foreground tracking-tight min-w-0 truncate">
                            {detail.templateJob.title}
                        </h1>
                        <ScheduleStatusBadge active={active} />
                    </div>
                    <p className="text-sm text-muted-foreground mb-1">
                        {describeRecurrence(detail)} · {detail.templateJob.startTime}–{detail.templateJob.endTime}
                        {detail.endDate ? ` · until ${fmtDateLong(detail.endDate)}` : ''}
                    </p>
                    <p className="text-xs text-muted-foreground flex items-center gap-1">
                        <MapPin size={11} />
                        {clientName ? `${clientName} · ` : ''}{detail.templateJob.location}
                    </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                    <button onClick={() => onNavigate(calendarEntityLink('recurringJobId', id), backLinkState(detail.templateJob.title))} className="h-9 px-4 text-sm font-semibold text-muted-foreground border border-border rounded-xl hover:bg-muted flex items-center gap-2">
                        <Calendar size={13} /> View calendar
                    </button>
                    <button
                        onClick={() => setShowEdit(true)}
                        className="h-9 px-4 text-sm font-semibold text-muted-foreground border border-border rounded-xl hover:bg-muted transition-colors flex items-center gap-2"
                    >
                        <Edit2 size={13} /> Edit pattern
                    </button>

                    {active ? (
                        <button
                            onClick={() => setStopForId(id)}
                            className="h-9 px-4 text-sm font-semibold text-red-600 border border-red-200 rounded-xl hover:bg-red-50 transition-colors flex items-center gap-2"
                        >
                            <StopCircle size={13} /> Stop schedule
                        </button>
                    ) : (
                        <button
                            onClick={() => { setRestartError(null); setShowRestart(true) }}
                            className="h-9 px-4 text-sm font-semibold text-white bg-[var(--primary)] rounded-xl hover:bg-primary/90 transition-colors flex items-center gap-2"
                        >
                            <PlayCircle size={13} /> Restart schedule
                        </button>
                    )}
                </div>
            </div>

            {/* Stopped notice */}
            <AnimatePresence>
                {!active && (
                    <motion.div
                        initial={{ opacity: 0, height: 0 }}
                        animate={{ opacity: 1, height: 'auto' }}
                        exit={{ opacity: 0, height: 0 }}
                        className="overflow-hidden mb-5"
                    >
                        <div className="flex items-start gap-3 bg-muted border border-border rounded-xl px-4 py-3.5 text-sm text-muted-foreground">
                            <Info size={15} className="text-muted-foreground shrink-0 mt-0.5" />
                            <span>This schedule is stopped. No new shifts will be generated until it is restarted.</span>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>

            {/* Two-column grid */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
                {/* Left column — cards */}
                <div className="lg:col-span-1 flex flex-col gap-4">
                    <SchedulePatternCard schedule={detail} />
                    <DefaultWorkersCard workers={detail.defaultWorkers} recurringJobId={id} />
                    <ScheduleMetadataCard detail={detail} />
                </div>

                {/* Right column — occurrences */}
                <div className="lg:col-span-2">
                    <OccurrencesTabs detail={detail} active={active} onNavigate={onNavigate} />
                </div>
            </div>

            {/* Dialogs */}
            <AnimatePresence>
                {active && stopForId === id && (
                    <StopScheduleDialog
                        upcomingCount={cancellableUpcomingCount}
                        onConfirm={cancelFutureJobs => stopMutation.mutate(cancelFutureJobs)}
                        onClose={() => { if (!stopMutation.isPending) setStopForId(null) }}
                        loading={stopMutation.isPending}
                    />
                )}
                {showRestart && (
                    <RestartScheduleDialog
                        onConfirm={() => restartMutation.mutate()}
                        onClose={() => { setShowRestart(false); setRestartError(null) }}
                        onEditInstead={() => { setShowRestart(false); setRestartError(null); setShowEdit(true) }}
                        blocked={endDatePassed ? "This schedule's end date has already passed. Set a new end date before reactivating." : restartError}
                        loading={restartMutation.isPending}
                    />
                )}
                {showEdit && (
                    <EditPatternDialog
                        detail={detail}
                        workers={editWorkers ?? []}
                        workersLoading={editWorkersLoading}
                        onClose={() => setShowEdit(false)}
                        onSubmit={form => editMutation.mutate(form)}
                        loading={editMutation.isPending}
                    />
                )}
            </AnimatePresence>
        </div>
    )
}
