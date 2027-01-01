import { calendarEntityLink } from '@/components/calendar/calendarLinks'
import { useState, type ReactNode } from 'react'
import {
    ChevronLeft, Mail, Phone, Calendar, Clock, MapPin,
    Timer,
    Edit, UserMinus, ShieldCheck, MessageSquare, Plus, Download, MoreHorizontal,
    FileText, Image as ImageIcon, Coffee,
} from 'lucide-react'
import {
    BarChart, Bar, Cell, XAxis, YAxis, Tooltip,
    ResponsiveContainer, CartesianGrid
} from 'recharts'
import { StatusBadge, PriorityBadge, Badge, Card } from '../components/ui'
import { Button } from '@/components/ui/button'
import { Switch } from '@/components/ui/switch'
import {
    DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { redirect, useNavigate, useParams, useSearchParams, type LoaderFunctionArgs } from 'react-router'
import { useQuery, type QueryClient } from '@tanstack/react-query'
import customFetch from '@/utils/customFetch'
import type { FileRef } from '@/utils/types'
import { RestrictUserDialog } from '@/components/restriction/RestrictUserDialog'
import {
    createRestriction,
    downloadWorkerTimesheet,
    getActiveRestrictions,
    getWorkerDocuments,
    getWorkerTimesheet,
    liftRestriction,
    setWorkerAutoAccept,
    setWorkerWeeklyHoursTarget,
    type CreateRestrictionPayload,
    type TimesheetPeriodType,
} from '@/utils/api-request-functions'
import dayjs from 'dayjs'
import { useBackLink } from '@/hooks/useBackLink'

// ─── API shape ──────────────────────────────────────────────────────────────

interface ShiftSummary {
    assignmentId: string
    jobId: string
    title: string
    location: string
    date: string
    startTime: string
    endTime: string
    status: string
}

/** Added to GET /users/:id/stats — see the backend's utils/workerOverview.ts. */
interface WorkerOverview {
    current: (ShiftSummary & {
        checkedInAt: string
        checkInDistanceMeters: number | null
        checkInFlagged: boolean
        onBreak: boolean
    }) | null
    nextShift: ShiftSummary | null
    upcomingShifts: ShiftSummary[]
    upcomingCount: number
    month: {
        hours: number
        lastMonthHours: number
        pay: number
        lastMonthPay: number
        shiftsDone: number
        shiftsHappened: number
    }
    reliability: {
        onTimeRate: number | null
        onTime: number
        late: number
        missed: number
        outOfRange: number
        level: 'good' | 'fair' | 'poor' | null
    }
    usualPayRate: number | null
    payRateVaries: boolean
    usualSites: { location: string; shifts: number }[]
    attention: (ShiftSummary & {
        type: 'overtime' | 'missed_shift_review' | 'out_of_range'
        overtimeMinutes?: number
        distanceMeters?: number | null
    })[]
    timeOff: { startDate: string; endDate: string; status: 'approved' | 'pending'; type: string } | null
}

interface WorkerStatsResponse {
    /** Missing until the backend change is deployed — the page still works without it. */
    overview?: WorkerOverview
    worker: {
        _id: string
        fullname: string
        email: string
        phone: string | null
        role: string
        isActive: boolean
        createdAt: string
        profilePhoto?: FileRef | null
        deletionRequestedAt?: string | null
        autoAcceptAssignments: boolean
        weeklyHoursTarget?: number | null
        effectiveWeeklyHoursTarget?: number
        defaultWorkerWeeklyHours?: number
        weeklyHoursTargetUpdatedAt?: string | null
        weeklyHoursTargetUpdatedBy?: { _id: string; fullname: string } | null
    }
    stats: {
        hoursThisWeek: number
        hoursThisMonth: number
        totalHours: number
        jobsCompleted: number
        totalAssignments: number
        avgHoursPerJob: number
        completionRate: number | null
        acceptanceRate: number | null
        onTimeArrivalRate: number | null
        hoursUtilisationRate: number | null
        noShows: number
        noShowRate: number | null
    }
    hoursTrend: { weekStart: string; hours: number }[]
    jobHistory: {
        _id: string
        jobId: string
        title: string
        location: string
        priority: string
        date: string
        startTime: string
        endTime: string
        status: string
        hours: number
    }[]
    recentActivity: {
        _id: string
        type: string
        job: { _id: string; title: string } | null
        createdAt: string
    }[]
}

const workerStatsQuery = (id: string) => ({
    queryKey: ['worker-stats', id],
    queryFn: async () => {
        const { data } = await customFetch.get<WorkerStatsResponse>(`/users/${id}/stats`)
        return data
    },
})

const restrictionsQuery = () => ({
    queryKey: ['restrictions', 'active'],
    queryFn: getActiveRestrictions,
})

const MANAGEMENT_ROLES = ['owner', 'admin', 'manager']

export const loader = (queryClient: QueryClient) => async ({ params, request }: LoaderFunctionArgs) => {
    const id = params.id as string
    const data = await queryClient.ensureQueryData(workerStatsQuery(id))
    // Owners, admins and managers have their own profile page. Every link
    // in the app points here, so redirect rather than changing them all.
    // "?as=worker" opens this page anyway — for managers who also work shifts.
    const asWorker = new URL(request.url).searchParams.get('as') === 'worker'
    if (!asWorker && MANAGEMENT_ROLES.includes(data.worker.role)) {
        return redirect(`/team/${id}/profile`)
    }
    return null
}


// ─── Activity feed labels ─────────────────────────────────────────────────

const ACTIVITY_LABEL: Partial<Record<string, string>> = {
    assignment_claimed: 'claimed an open shift',
    assignment_claim_approved: 'had their claim approved',
    assignment_claim_declined: 'had their claim declined',
    assignment_accepted: 'accepted a shift',
    assignment_declined: 'declined a shift',
    assignment_in_progress: 'started a shift',
    assignment_checked_in: 'clocked in',
    assignment_break_started: 'started a break',
    assignment_break_ended: 'ended a break',
    assignment_checked_out: 'clocked out',
    assignment_completed: 'completed a shift',
    assignment_cancelled: 'had a shift cancelled',
    assignment_auto_completed: 'was auto-completed by the system',
    assignment_overtime_flagged: 'had overtime flagged for review',
    assignment_overtime_reviewed: 'had overtime reviewed',
}

const ACTIVITY_DOT: Partial<Record<string, string>> = {
    assignment_completed: 'bg-emerald-500',
    assignment_auto_completed: 'bg-emerald-400',
    assignment_claim_approved: 'bg-emerald-500',
    assignment_in_progress: 'bg-blue-500',
    assignment_checked_in: 'bg-blue-500',
    assignment_checked_out: 'bg-blue-400',
    assignment_accepted: 'bg-violet-500',
    assignment_claimed: 'bg-violet-400',
    assignment_declined: 'bg-red-400',
    assignment_claim_declined: 'bg-red-400',
    assignment_cancelled: 'bg-slate-400',
    assignment_overtime_flagged: 'bg-amber-400',
}


// ─── Helpers ────────────────────────────────────────────────────────────────

const gbp = (n: number) => new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' }).format(n)
const shortDay = (d: string) => dayjs(d).format('ddd D MMM')

/** "+6.2h vs November" style comparison; nothing when there's no last month to compare. */
function vsLastMonth(now: number, last: number, unit: (n: number) => string) {
    if (!last && !now) return 'Nothing yet this month'
    if (!last) return `None last month`
    const diff = Math.round((now - last) * 100) / 100
    const month = dayjs().subtract(1, 'month').format('MMMM')
    if (diff === 0) return `Same as ${month}`
    return `${diff > 0 ? '+' : '−'}${unit(Math.abs(diff))} vs ${month}`
}

const RELIABILITY_BADGE = {
    good: { label: 'Good', variant: 'success' },
    fair: { label: 'Fair', variant: 'warning' },
    poor: { label: 'Needs attention', variant: 'danger' },
} as const

const TABS = [
    { id: 'overview', label: 'Overview' },
    { id: 'shifts', label: 'Shifts' },
    { id: 'timesheets', label: 'Timesheets' },
    { id: 'documents', label: 'Documents' },
    { id: 'activity', label: 'Activity' },
] as const
type TabId = typeof TABS[number]['id']

const ChartTooltip = ({ active, payload, label }: { active?: boolean; payload?: { value: number }[]; label?: string }) => {
    if (!active || !payload?.length) return null
    return (
        <div className="bg-card border border-[var(--border)] rounded-xl px-3 py-2.5 shadow-lg">
            <p className="text-[10px] text-muted-foreground mb-0.5">Week of {label}</p>
            <p className="text-sm font-bold text-foreground">{payload[0].value}h</p>
        </div>
    )
}

function WeeklyHoursTargetEditor({ worker }: { worker: WorkerStatsResponse['worker'] }) {
    const [value, setValue] = useState(worker.weeklyHoursTarget == null ? '' : String(worker.weeklyHoursTarget))
    const [saving, setSaving] = useState(false)
    const inherited = worker.defaultWorkerWeeklyHours ?? 40
    const current = worker.weeklyHoursTarget ?? null
    const target = value.trim() === '' ? null : Number(value)
    const invalid = target !== null && (!Number.isFinite(target) || target < 0 || target > 168)
    const effective = worker.effectiveWeeklyHoursTarget ?? current ?? inherited
    const save = async () => {
        if (invalid || target === current || saving) return
        setSaving(true)
        try { await setWorkerWeeklyHoursTarget(worker._id, target) }
        finally { setSaving(false) }
    }
    return (
        <div className="px-5 py-4 border-t border-border flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div>
                <p className="text-sm font-semibold text-foreground">Weekly hours target</p>
                <p className="text-xs text-muted-foreground mt-1">{effective === 0 ? 'No target' : `${effective} hours / week`} · {current === null ? 'Company default' : 'Custom target'}</p>
                {worker.weeklyHoursTargetUpdatedAt && (
                    <p className="text-xs text-muted-foreground">
                        Changed{worker.weeklyHoursTargetUpdatedBy ? ` by ${worker.weeklyHoursTargetUpdatedBy.fullname}` : ''} on {dayjs(worker.weeklyHoursTargetUpdatedAt).format('D MMM YYYY')}
                    </p>
                )}
                <p className="text-xs text-muted-foreground">Scheduling target only; does not change pay or contracted hours.</p>
            </div>
            <div className="flex flex-col gap-1">
                <div className="flex items-center gap-2">
                    <input type="number" min={0} max={168} step="any" aria-label="Custom weekly hours target" placeholder={`Default: ${inherited}h`} value={value}
                        onChange={e => setValue(e.target.value)} disabled={saving}
                        className="w-36 px-3 h-9 text-sm rounded-lg bg-card border border-border focus:outline-none focus:ring-2 focus:ring-primary/30" />
                    <Button size="sm" disabled={invalid || saving || target === current} onClick={save}>{saving ? 'Saving…' : 'Save'}</Button>
                </div>
                <p className={`text-xs ${invalid ? 'text-red-600' : 'text-muted-foreground'}`}>{invalid ? 'Enter 0–168 hours.' : 'Blank = company default; 0 = no target.'}</p>
            </div>
        </div>
    )
}

function ShiftRow({ shift, onClick }: { shift: ShiftSummary; onClick: () => void }) {
    const d = dayjs(shift.date)
    return (
        <button onClick={onClick} className="w-full flex items-center gap-3 py-2.5 text-left group">
            <div className="w-12 shrink-0 rounded-lg bg-muted py-1 text-center leading-tight">
                <span className="block text-[10px] font-bold text-muted-foreground uppercase">{d.format('ddd')}</span>
                <span className="block text-sm font-bold text-foreground">{d.format('D')}</span>
            </div>
            <div className="flex-1 min-w-0">
                <p className="text-sm font-semibold text-foreground truncate group-hover:text-blue-700">{shift.title}</p>
                <p className="text-xs text-muted-foreground truncate">
                    {shift.startTime}–{shift.endTime}{shift.location ? ` · ${shift.location.split(',')[0]}` : ''}
                </p>
            </div>
            {shift.status === 'pending'
                ? <Badge variant="warning">Waiting for reply</Badge>
                : <StatusBadge status={shift.status} />}
        </button>
    )
}

// ─── Page ───────────────────────────────────────────────────────────────────

export function WorkerProfile() {
    const navigate = useNavigate()
    const onNavigate = (path: string) => navigate(path)
    const { id } = useParams<{ id: string }>()
    const workerId = id as string
    const back = useBackLink({ to: "/workers", label: "Workers" })
    const [searchParams, setSearchParams] = useSearchParams()
    const tab: TabId = (TABS.find(t => t.id === searchParams.get('tab'))?.id) ?? 'overview'
    const setTab = (t: TabId) => setSearchParams(p => {
        const next = new URLSearchParams(p)
        if (t === 'overview') next.delete('tab'); else next.set('tab', t)
        return next
    }, { replace: true })

    // All hooks before any early return (the old page declared one after it).
    const { data } = useQuery(workerStatsQuery(workerId))
    const restrictions = useQuery(restrictionsQuery()).data ?? []
    const restriction = restrictions.find(r => (r as unknown as { user: { _id: string } }).user._id === workerId)

    const [activeJobTab, setActiveJobTab] = useState<'all' | 'active' | 'completed'>('all')
    const [showSuspend, setShowSuspend] = useState(false)
    const [suspending, setSuspending] = useState(false)
    const [lifting, setLifting] = useState(false)
    const [savingAutoAccept, setSavingAutoAccept] = useState(false)
    const [downloadingTimesheet, setDownloadingTimesheet] = useState(false)

    const [timesheetPeriod, setTimesheetPeriod] = useState<TimesheetPeriodType>('weekly')
    const { data: timesheetData, isPending: timesheetLoading } = useQuery({
        queryKey: ['worker-timesheet', workerId, timesheetPeriod],
        queryFn: () => getWorkerTimesheet({ workerId, period: timesheetPeriod }),
    })

    const { data: workerDocuments } = useQuery({
        queryKey: ['worker-documents', workerId],
        queryFn: () => getWorkerDocuments(workerId),
    })

    if (!data) return null
    const { worker, stats, hoursTrend, jobHistory, recentActivity, overview } = data

    const filteredJobs = jobHistory.filter(j => {
        if (activeJobTab === 'active') return j.status === 'accepted' || j.status === 'in-progress'
        if (activeJobTab === 'completed') return j.status === 'completed'
        return true
    })

    const trendData = hoursTrend.map((w, i) => ({
        week: dayjs(w.weekStart).format('D MMM'),
        hours: w.hours,
        current: i === hoursTrend.length - 1,
    }))
    const initials = worker.fullname.split(' ').map(p => p[0]).slice(0, 2).join('').toUpperCase()
    const current = overview?.current ?? null
    const documentsCount = workerDocuments?.documents.length

    const handleApplyRestriction = async (payload: Omit<CreateRestrictionPayload, 'user'>) => {
        setSuspending(true)
        try {
            await createRestriction({ user: workerId, ...payload })
            setShowSuspend(false)
        } catch {
            // createRestriction already toasted why — leave the dialog open.
        } finally {
            setSuspending(false)
        }
    }

    const handleLift = async () => {
        if (!restriction?._id) return
        setLifting(true)
        await liftRestriction(restriction._id)
        setLifting(false)
    }

    const handleToggleAutoAccept = async (next: boolean) => {
        setSavingAutoAccept(true)
        await setWorkerAutoAccept(workerId, next)
        setSavingAutoAccept(false)
    }

    const handleDownloadTimesheet = async () => {
        if (!timesheetData) return
        setDownloadingTimesheet(true)
        // Same range the summary is showing, so the PDF matches the screen.
        await downloadWorkerTimesheet({
            workerId,
            start: dayjs(timesheetData.start).format('YYYY-MM-DD'),
            end: dayjs(timesheetData.end).subtract(1, 'day').format('YYYY-MM-DD'),
        })
        setDownloadingTimesheet(false)
    }

    // ── Reusable cards ───────────────────────────────────────────────────

    const timesheetCard = (
        <Card className="p-5">
            <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-semibold text-foreground">Timesheet</h3>
                {timesheetData && (
                    <span className="text-xs text-muted-foreground">
                        {dayjs(timesheetData.start).format('D MMM')} – {dayjs(timesheetData.end).subtract(1, 'day').format('D MMM')}
                    </span>
                )}
            </div>
            <div className="flex items-center gap-1 bg-muted p-1 rounded-lg mb-4">
                {([
                    { id: 'weekly', label: 'Weekly' },
                    { id: 'biweekly', label: 'Bi-weekly' },
                    { id: 'monthly', label: 'Monthly' },
                ] as { id: TimesheetPeriodType; label: string }[]).map(p => (
                    <button
                        key={p.id}
                        onClick={() => setTimesheetPeriod(p.id)}
                        className={`flex-1 py-1.5 rounded-md text-xs font-semibold transition-colors ${timesheetPeriod === p.id ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
                    >
                        {p.label}
                    </button>
                ))}
            </div>
            <div className="flex items-center justify-between py-1.5">
                <span className="text-xs text-muted-foreground">Hours worked</span>
                <span className="text-sm font-bold text-foreground">
                    {timesheetLoading ? '—' : `${timesheetData?.summary.totalHours ?? 0}h`}
                </span>
            </div>
            <div className="flex items-center justify-between py-1.5 mb-4">
                <span className="text-xs text-muted-foreground">Shifts</span>
                <span className="text-sm font-bold text-foreground">
                    {timesheetLoading ? '—' : (timesheetData?.summary.shiftsCount ?? 0)}
                </span>
            </div>
            <button
                onClick={handleDownloadTimesheet}
                disabled={timesheetLoading || downloadingTimesheet || !timesheetData?.summary.hasData}
                className="flex items-center justify-center gap-2 w-full h-9 rounded-xl bg-[var(--primary)] text-white text-xs font-bold hover:bg-primary/90 transition-colors disabled:opacity-40"
            >
                <Download size={13} />
                {downloadingTimesheet ? 'Downloading…' : 'Download PDF'}
            </button>
            {!timesheetLoading && !timesheetData?.summary.hasData && (
                <p className="text-[11px] text-center text-muted-foreground mt-2">No shifts in this period</p>
            )}
        </Card>
    )

    const upcomingCard = (
        <Card className="p-5">
            <div className="flex items-center justify-between mb-1">
                <h3 className="text-sm font-semibold text-foreground">Upcoming shifts</h3>
                {(overview?.upcomingCount ?? 0) > 0 && (
                    <button onClick={() => setTab('shifts')} className="text-xs font-semibold text-blue-700 hover:underline">
                        View all{overview && overview.upcomingCount > 3 ? ` (${overview.upcomingCount})` : ''} →
                    </button>
                )}
            </div>
            {!overview?.upcomingShifts.length ? (
                <p className="text-xs text-muted-foreground py-4">No upcoming shifts.</p>
            ) : (
                <div className="divide-y divide-border">
                    {overview.upcomingShifts.map(s => (
                        <ShiftRow key={s.assignmentId} shift={s} onClick={() => onNavigate(`/jobs/${s.jobId}`)} />
                    ))}
                </div>
            )}
        </Card>
    )

    const chartCard = (
        <Card className="p-5">
            <div className="flex items-center justify-between mb-4">
                <div>
                    <h3 className="text-sm font-semibold text-foreground">Hours per week</h3>
                    <p className="text-xs text-muted-foreground mt-0.5">Last {trendData.length} weeks</p>
                </div>
                <Badge variant="info">This week {stats.hoursThisWeek}h so far</Badge>
            </div>
            <ResponsiveContainer width="100%" height={180}>
                <BarChart data={trendData} margin={{ top: 4, right: 4, bottom: 0, left: 0 }}>
                    <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
                    <XAxis dataKey="week" tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }} axisLine={false} tickLine={false} />
                    {/* Wide enough for "15h" — the old chart cut its labels off. */}
                    <YAxis tick={{ fontSize: 11, fill: 'var(--muted-foreground)' }} axisLine={false} tickLine={false} width={40} allowDecimals={false} tickFormatter={v => `${v}h`} />
                    <Tooltip content={<ChartTooltip />} cursor={{ fill: 'var(--muted)' }} />
                    <Bar dataKey="hours" radius={[5, 5, 0, 0]} maxBarSize={44}>
                        {trendData.map(d => (
                            // This week is still happening, so it's shown lighter.
                            <Cell key={d.week} fill={d.current ? '#93c5fd' : 'var(--primary)'} />
                        ))}
                    </Bar>
                </BarChart>
            </ResponsiveContainer>
        </Card>
    )

    const attentionCard = overview && overview.attention.length > 0 && (
        <Card className="p-5 border-amber-200">
            <div className="flex items-center justify-between mb-1">
                <h3 className="text-sm font-semibold text-foreground">Needs your attention</h3>
                <Badge variant="warning">{overview.attention.length}</Badge>
            </div>
            <div className="divide-y divide-border">
                {overview.attention.map(item => {
                    const meta = {
                        overtime: { icon: Timer, bg: 'bg-amber-50', fg: 'text-amber-600', title: 'Overtime to review', detail: `worked ${item.overtimeMinutes ?? 0} min over`, cta: 'Review' },
                        missed_shift_review: { icon: Clock, bg: 'bg-violet-50', fg: 'text-violet-600', title: 'Missed clock-in to review', detail: 'asked to add their hours', cta: 'Review' },
                        out_of_range: { icon: MapPin, bg: 'bg-red-50', fg: 'text-red-600', title: 'Clocked in out of range', detail: item.distanceMeters != null ? `${Math.round(item.distanceMeters)} m from the site` : 'away from the site', cta: 'View' },
                    }[item.type]
                    return (
                        <div key={`${item.type}-${item.assignmentId}`} className="flex items-start gap-3 py-2.5">
                            <div className={`w-8 h-8 rounded-lg ${meta.bg} flex items-center justify-center shrink-0`}>
                                <meta.icon size={14} className={meta.fg} />
                            </div>
                            <div className="flex-1 min-w-0">
                                <p className="text-sm font-semibold text-foreground">{meta.title}</p>
                                <p className="text-xs text-muted-foreground truncate">{shortDay(item.date)} · {item.title} · {meta.detail}</p>
                            </div>
                            <Button variant="outline" size="sm" onClick={() => onNavigate(`/jobs/${item.jobId}`)}>{meta.cta}</Button>
                        </div>
                    )
                })}
            </div>
        </Card>
    )

    const sitesCard = overview && overview.usualSites.length > 0 && (
        <Card className="p-5">
            <h3 className="text-sm font-semibold text-foreground mb-1">Usually works at</h3>
            <div className="divide-y divide-border">
                {overview.usualSites.map(s => (
                    <div key={s.location} className="flex items-center justify-between gap-3 py-2.5">
                        <span className="text-sm text-foreground truncate">{s.location}</span>
                        <span className="text-xs text-muted-foreground shrink-0">{s.shifts} shift{s.shifts === 1 ? '' : 's'}</span>
                    </div>
                ))}
            </div>
        </Card>
    )

    const documentsCard = (
        <Card className="p-5">
            <h3 className="text-sm font-semibold text-foreground mb-3">Documents</h3>
            {!workerDocuments?.documents.length ? (
                <p className="text-xs text-muted-foreground">No documents uploaded.</p>
            ) : (
                <div className="grid sm:grid-cols-2 gap-2">
                    {workerDocuments.documents.map(doc => (
                        <a
                            key={doc._id}
                            href={doc.url}
                            target="_blank"
                            rel="noreferrer"
                            className="flex items-center gap-2.5 px-3 py-2.5 rounded-xl hover:bg-muted border border-[var(--border)] transition-colors min-w-0"
                        >
                            {doc.mimeType === "application/pdf"
                                ? <FileText size={14} className="text-muted-foreground shrink-0" />
                                : <ImageIcon size={14} className="text-muted-foreground shrink-0" />}
                            <span className="text-sm font-medium text-foreground truncate">{doc.name}</span>
                        </a>
                    ))}
                </div>
            )}
        </Card>
    )

    const activityCard = (
        <Card className="p-5">
            <h3 className="text-sm font-semibold text-foreground mb-4">Recent activity</h3>
            {recentActivity.length === 0 ? (
                <p className="text-xs text-muted-foreground">No activity yet.</p>
            ) : (
                <div className="flex flex-col gap-0">
                    {recentActivity.map((a, i) => (
                        <div key={a._id} className="flex items-start gap-3 pb-4 relative">
                            {i < recentActivity.length - 1 && (
                                <div className="absolute left-[7px] top-5 bottom-0 w-px bg-muted" />
                            )}
                            <span className={`w-3.5 h-3.5 rounded-full shrink-0 mt-0.5 border-2 border-white ring-1 ring-slate-200 ${ACTIVITY_DOT[a.type] ?? 'bg-slate-400'}`} />
                            <div className="flex-1 min-w-0">
                                <p className="text-xs text-foreground leading-relaxed">
                                    {worker.fullname.split(' ')[0]} {ACTIVITY_LABEL[a.type] ?? a.type}{a.job ? ` — ${a.job.title}` : ''}
                                </p>
                                <p className="text-[10px] text-muted-foreground mt-0.5">
                                    {new Date(a.createdAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}
                                </p>
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </Card>
    )

    const historyCard = (
        <Card>
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 pt-5 pb-4 border-b border-[var(--border)]">
                <div>
                    <h3 className="text-sm font-semibold text-foreground">Shift history</h3>
                    <p className="text-xs text-muted-foreground mt-0.5">{jobHistory.length} most recent</p>
                </div>
                <div className="flex items-center gap-1 bg-muted p-1 rounded-lg">
                    {(['all', 'active', 'completed'] as const).map(t => (
                        <button
                            key={t}
                            onClick={() => setActiveJobTab(t)}
                            className={`px-2.5 py-1 rounded-md text-xs font-semibold capitalize transition-colors ${activeJobTab === t ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'}`}
                        >
                            {t}
                        </button>
                    ))}
                </div>
            </div>
            {filteredJobs.length === 0 ? (
                <div className="py-10 text-center"><p className="text-sm text-muted-foreground">No shifts in this category</p></div>
            ) : (
                <div className="divide-y divide-border">
                    {filteredJobs.map(job => (
                        <div
                            key={job._id}
                            className="flex items-center gap-4 px-5 py-3.5 hover:bg-muted/60 transition-colors cursor-pointer group"
                            onClick={() => onNavigate(`/jobs/${job.jobId}`)}
                        >
                            <div className={`w-1.5 h-8 rounded-full shrink-0 ${job.status === 'completed' ? 'bg-emerald-400' : job.status === 'in-progress' ? 'bg-blue-500' : job.status === 'accepted' ? 'bg-violet-400' : 'bg-muted'}`} />
                            <div className="flex-1 min-w-0">
                                <p className="text-sm font-medium text-foreground truncate group-hover:text-blue-700 transition-colors">{job.title}</p>
                                <div className="flex items-center gap-3 mt-0.5">
                                    <span className="flex items-center gap-1 text-xs text-muted-foreground"><Calendar size={10} />{dayjs(job.date).format('D MMM')}</span>
                                    <span className="flex items-center gap-1 text-xs text-muted-foreground"><Clock size={10} />{job.startTime}–{job.endTime}</span>
                                    {job.location && <span className="hidden sm:inline text-xs text-muted-foreground truncate">{job.location.split(',')[0]}</span>}
                                </div>
                            </div>
                            <div className="flex items-center gap-3 shrink-0">
                                <span className="text-xs font-semibold text-muted-foreground mono">{job.hours}h</span>
                                <StatusBadge status={job.status} />
                                <span className="hidden sm:inline"><PriorityBadge priority={job.priority} /></span>
                            </div>
                        </div>
                    ))}
                </div>
            )}
        </Card>
    )

    // ── Header bits ──────────────────────────────────────────────────────

    const statusLine = current ? (
        <div className="mt-3 inline-flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3 py-2 text-sm dark:bg-emerald-950/30 dark:border-emerald-900">
            <span className="mt-1.5 w-2 h-2 rounded-full bg-emerald-500 ring-4 ring-emerald-200 shrink-0" />
            <span>
                <button onClick={() => onNavigate(`/jobs/${current.jobId}`)} className="font-semibold text-foreground hover:underline text-left">
                    {current.onBreak ? 'On a break' : 'Clocked in'} at {current.title}
                </button>
                <span className="text-muted-foreground">
                    {' '}since {dayjs(current.checkedInAt).format('HH:mm')}
                    {current.checkInDistanceMeters != null && ` · ${current.checkInFlagged ? 'out of range' : 'in range'} (${Math.round(current.checkInDistanceMeters)} m)`}
                </span>
            </span>
            {current.onBreak && <Coffee size={14} className="mt-0.5 text-emerald-700 shrink-0" />}
        </div>
    ) : overview?.nextShift ? (
        <div className="mt-3 inline-flex items-center gap-2 rounded-xl border border-border bg-muted/50 px-3 py-2 text-sm">
            <span className="w-2 h-2 rounded-full bg-slate-400 shrink-0" />
            <span className="text-muted-foreground">Not working now · next shift</span>
            <button onClick={() => onNavigate(`/jobs/${overview.nextShift!.jobId}`)} className="font-semibold text-foreground hover:underline truncate text-left">
                {shortDay(overview.nextShift.date)}, {overview.nextShift.startTime} · {overview.nextShift.title}
            </button>
        </div>
    ) : overview ? (
        <div className="mt-3 inline-flex items-center gap-2 rounded-xl border border-border bg-muted/50 px-3 py-2 text-sm text-muted-foreground">
            <span className="w-2 h-2 rounded-full bg-slate-300 shrink-0" />No upcoming shifts
        </div>
    ) : null

    const timeOff = overview?.timeOff
    const facts: { label: string; value: ReactNode }[] = [
        {
            label: 'Usual pay rate',
            value: overview?.usualPayRate != null
                ? <>{gbp(overview.usualPayRate)} /hr{overview.payRateVaries && <span className="block text-[11px] font-normal text-muted-foreground">varies by job</span>}</>
                : <span className="text-muted-foreground font-normal">Set per job</span>,
        },
        {
            label: 'Next shift',
            value: overview?.nextShift
                ? `${shortDay(overview.nextShift.date)} · ${overview.nextShift.startTime}`
                : <span className="text-muted-foreground font-normal">None booked</span>,
        },
        {
            label: 'Auto-accept shifts',
            value: (
                <span className="flex items-center gap-2" title="New shifts assigned to this worker are accepted automatically — no response needed from them.">
                    <Switch checked={worker.autoAcceptAssignments} disabled={savingAutoAccept} onCheckedChange={handleToggleAutoAccept} aria-label="Auto-accept shifts" />
                    {worker.autoAcceptAssignments ? 'On' : 'Off'}
                </span>
            ),
        },
        {
            label: 'Time off',
            value: timeOff
                ? <>{dayjs(timeOff.startDate).format('D MMM')}{dayjs(timeOff.endDate).isSame(timeOff.startDate, 'day') ? '' : ` – ${dayjs(timeOff.endDate).format('D MMM')}`}
                    <span className={`block text-[11px] font-semibold ${timeOff.status === 'approved' ? 'text-emerald-700' : 'text-amber-700'}`}>{timeOff.status === 'approved' ? 'Booked' : 'Waiting for approval'}</span></>
                : <span className="text-muted-foreground font-normal">None booked</span>,
        },
        {
            label: 'Documents',
            value: documentsCount === undefined ? '—'
                : <button onClick={() => setTab('documents')} className="hover:underline">{documentsCount} uploaded</button>,
        },
    ]

    const rel = overview?.reliability
    const statCards = overview ? [
        {
            label: `Hours · ${dayjs().format('MMMM')}`,
            value: `${overview.month.hours}h`,
            sub: vsLastMonth(overview.month.hours, overview.month.lastMonthHours, n => `${n}h`),
        },
        {
            label: `Pay · ${dayjs().format('MMMM')}`,
            value: gbp(overview.month.pay),
            sub: 'approved hours × their rate',
        },
        {
            label: `Shifts done · ${dayjs().format('MMMM')}`,
            value: overview.month.shiftsDone,
            sub: overview.month.shiftsHappened ? `of ${overview.month.shiftsHappened} that have happened` : 'None yet this month',
        },
    ] : [
        // Older backend without `overview`: fall back to what it does send.
        { label: 'Hours this month', value: `${stats.hoursThisMonth}h`, sub: `${stats.totalHours}h all-time` },
        { label: 'Hours this week', value: `${stats.hoursThisWeek}h`, sub: 'so far' },
        { label: 'Shifts completed', value: stats.jobsCompleted, sub: 'all-time' },
    ]

    return (
        <div className="p-4 sm:p-6 animate-fade-in">

            <button
                onClick={() => onNavigate(back.to)}
                className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors mb-4 group"
            >
                <ChevronLeft size={15} className="group-hover:-translate-x-0.5 transition-transform" />
                Back to {back.label}
            </button>

            {/* ── Header ───────────────────────────────────────────────────── */}
            <Card className="mb-4 overflow-hidden">
                <div className="p-5 sm:p-6 flex flex-col lg:flex-row lg:items-start gap-5">
                    <div className="flex items-start gap-4 sm:gap-5 flex-1 min-w-0">
                        <div className={`shrink-0 rounded-full p-[3px] ${current ? 'bg-emerald-500' : 'bg-transparent'}`}>
                            {worker.profilePhoto?.url ? (
                                <img src={worker.profilePhoto.url} alt="" className="w-16 h-16 sm:w-20 sm:h-20 rounded-full object-cover border-2 border-card" />
                            ) : (
                                <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full border-2 border-card bg-gradient-to-br from-sky-500 to-indigo-500 text-white font-bold text-xl sm:text-2xl flex items-center justify-center">
                                    {initials}
                                </div>
                            )}
                        </div>
                        <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                                <h1 className="text-xl sm:text-2xl font-bold text-foreground tracking-tight">{worker.fullname}</h1>
                                <StatusBadge status={restriction ? 'suspended' : worker.isActive ? 'active' : 'suspended'} />
                                <Badge variant="neutral"><span className="capitalize">{worker.role}</span></Badge>
                                {worker.deletionRequestedAt && (
                                    <Badge variant="danger">Deletion requested {dayjs(worker.deletionRequestedAt).format('D MMM')}</Badge>
                                )}
                            </div>
                            <div className="flex flex-wrap gap-x-4 gap-y-1 mt-1.5 text-xs">
                                <a href={`mailto:${worker.email}`} className="flex items-center gap-1.5 text-blue-700 hover:underline min-w-0">
                                    <Mail size={12} className="shrink-0" /><span className="truncate">{worker.email}</span>
                                </a>
                                {worker.phone && (
                                    <a href={`tel:${worker.phone.replace(/\s+/g, '')}`} className="flex items-center gap-1.5 text-blue-700 hover:underline">
                                        <Phone size={12} />{worker.phone}
                                    </a>
                                )}
                                <span className="flex items-center gap-1.5 text-muted-foreground">
                                    <Calendar size={12} />Joined {dayjs(worker.createdAt).format('D MMM YYYY')}
                                </span>
                            </div>
                            {/* Under the name on wide screens; full width below on phones */}
                            <div className="hidden sm:block">{statusLine}</div>
                        </div>
                    </div>
                    {statusLine && <div className="sm:hidden -mt-2 [&>div]:flex [&>div]:w-full">{statusLine}</div>}
                    <div className="flex items-center gap-2 flex-wrap">
                        <Button variant="outline" size="sm" onClick={() => onNavigate(calendarEntityLink('workerId', workerId))}><Calendar size={13} /> View calendar</Button>
                        <Button variant="outline" size="sm"><MessageSquare size={13} /> Message</Button>
                        <Button variant="outline" size="sm"><Edit size={13} /> Edit</Button>
                        <Button size="sm" onClick={() => onNavigate('/create-job')}><Plus size={13} /> Assign job</Button>
                        <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                                <button aria-label="More actions" className="w-9 h-9 rounded-lg border border-[var(--border)] flex items-center justify-center text-muted-foreground hover:bg-muted transition-colors">
                                    <MoreHorizontal size={15} />
                                </button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                                <DropdownMenuItem onClick={() => setSearchParams(previous => { const next = new URLSearchParams(previous); next.set('tab', 'timesheets'); return next })}>View timesheets</DropdownMenuItem>
                                <DropdownMenuItem onClick={() => onNavigate(`/reports/payroll?${new URLSearchParams({ workerId })}`)}>View payroll</DropdownMenuItem>
                                <DropdownMenuItem onClick={() => onNavigate(`/approvals?${new URLSearchParams({ tab: 'overtime', workerId })}`)}>View overtime</DropdownMenuItem>

                                {restriction ? (
                                    <DropdownMenuItem onClick={handleLift} disabled={lifting} className="text-emerald-700">
                                        <ShieldCheck size={14} /> {lifting ? 'Lifting…' : 'Lift restriction'}
                                    </DropdownMenuItem>
                                ) : (
                                    <DropdownMenuItem onClick={() => setShowSuspend(true)} className="text-red-600">
                                        <UserMinus size={14} /> Suspend worker
                                    </DropdownMenuItem>
                                )}
                            </DropdownMenuContent>
                        </DropdownMenu>
                    </div>
                </div>

                {/* Key facts */}
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 border-t border-border">
                    {facts.map(f => (
                        <div key={f.label} className="px-5 py-3 border-b lg:border-b-0 border-r border-border last:border-r-0">
                            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">{f.label}</p>
                            <div className="text-sm font-semibold text-foreground mt-1">{f.value}</div>
                        </div>
                    ))}
                </div>
                {worker.role === 'worker' && <WeeklyHoursTargetEditor
                    key={`${worker._id}:${worker.weeklyHoursTarget ?? 'default'}:${worker.defaultWorkerWeeklyHours ?? 40}:${worker.weeklyHoursTargetUpdatedAt ?? ''}`}
                    worker={worker}
                />}
            </Card>

            {/* ── Stats ────────────────────────────────────────────────────── */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-5">
                {statCards.map(s => (
                    <Card key={s.label} className="p-4 sm:p-5">
                        <p className="text-xs font-semibold text-muted-foreground">{s.label}</p>
                        <p className="text-2xl font-bold text-foreground tracking-tight mt-2">{s.value}</p>
                        <p className="text-xs text-muted-foreground mt-1">{s.sub}</p>
                    </Card>
                ))}
                <Card className="p-4 sm:p-5">
                    <div className="flex items-center justify-between gap-2">
                        <p className="text-xs font-semibold text-muted-foreground">Reliability · 30 days</p>
                        {rel?.level && <Badge variant={RELIABILITY_BADGE[rel.level].variant}>{RELIABILITY_BADGE[rel.level].label}</Badge>}
                    </div>
                    {rel ? (
                        rel.onTimeRate === null ? (
                            <>
                                <p className="text-2xl font-bold text-foreground tracking-tight mt-2">—</p>
                                <p className="text-xs text-muted-foreground mt-1">No shifts in the last 30 days</p>
                            </>
                        ) : (
                            <>
                                <p className="text-2xl font-bold text-foreground tracking-tight mt-2">
                                    {rel.onTimeRate}% <span className="text-xs font-medium text-muted-foreground">on time</span>
                                </p>
                                <p className="text-xs text-muted-foreground mt-1">
                                    {rel.late} late · {rel.missed} missed · {rel.outOfRange} out of range
                                </p>
                            </>
                        )
                    ) : (
                        <>
                            <p className="text-2xl font-bold text-foreground tracking-tight mt-2">{pct(stats.onTimeArrivalRate)}</p>
                            <p className="text-xs text-muted-foreground mt-1">on time · {stats.noShows} no-shows</p>
                        </>
                    )}
                </Card>
            </div>

            {/* ── Tabs ─────────────────────────────────────────────────────── */}
            <div role="tablist" className="flex gap-5 sm:gap-6 border-b border-border mb-4 overflow-x-auto">
                {TABS.map(t => (
                    <button
                        key={t.id}
                        role="tab"
                        aria-selected={tab === t.id}
                        onClick={() => setTab(t.id)}
                        className={`pb-2.5 -mb-px text-sm font-semibold whitespace-nowrap border-b-2 transition-colors ${tab === t.id ? 'border-[var(--primary)] text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'}`}
                    >
                        {t.label}
                        {t.id === 'documents' && documentsCount ? <span className="ml-1.5 text-xs text-muted-foreground">{documentsCount}</span> : null}
                    </button>
                ))}
            </div>

            {tab === 'overview' && (
                <div className="grid grid-cols-1 lg:grid-cols-5 gap-4 sm:gap-5">
                    <div className="lg:col-span-3 flex flex-col gap-4 sm:gap-5">
                        {upcomingCard}
                        {chartCard}
                    </div>
                    <div className="lg:col-span-2 flex flex-col gap-4 sm:gap-5">
                        {attentionCard}
                        {timesheetCard}
                        {sitesCard}
                    </div>
                </div>
            )}

            {tab === 'shifts' && (
                <div className="flex flex-col gap-4 sm:gap-5">
                    {upcomingCard}
                    {historyCard}
                </div>
            )}

            {tab === 'timesheets' && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
                    {timesheetCard}
                    {chartCard}
                </div>
            )}

            {tab === 'documents' && documentsCard}

            {tab === 'activity' && activityCard}

            {showSuspend && (
                <RestrictUserDialog
                    workerName={worker.fullname}
                    onApply={handleApplyRestriction}
                    onClose={() => { if (!suspending) setShowSuspend(false) }}
                />
            )}
        </div>
    )
}

// Shown in the activity feed and as hints elsewhere.
const pct = (n: number | null) => (n === null ? '—' : `${n}%`)

