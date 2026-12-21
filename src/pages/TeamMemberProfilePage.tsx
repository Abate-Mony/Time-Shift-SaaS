// Profile page for owners, admins and managers. Workers keep the worker
// profile (WorkerProfilePage) — its loader redirects management roles here.
import { useState } from 'react'
import {
    ChevronLeft, Mail, Phone, Calendar, MessageSquare, Edit, MoreHorizontal,
    UserMinus, ShieldCheck, Check, X, CalendarOff, Timer, ArrowLeftRight, LogOut, Briefcase,
} from 'lucide-react'
import { useNavigate, useOutletContext, useParams, useSearchParams, type LoaderFunctionArgs } from 'react-router'
import { useQuery, type QueryClient } from '@tanstack/react-query'
import toast from 'react-hot-toast'
import dayjs from 'dayjs'
import relativeTime from 'dayjs/plugin/relativeTime'
import customFetch from '@/utils/customFetch'
import type { FileRef } from '@/utils/types'
import { Badge, Card } from '../components/ui'
import { Button } from '@/components/ui/button'
import {
    DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu'
import { RestrictUserDialog } from '@/components/restriction/RestrictUserDialog'
import {
    createRestriction, getActiveRestrictions, liftRestriction, type CreateRestrictionPayload,
} from '@/utils/api-request-functions'
import { useBackLink } from '@/hooks/useBackLink'
import { queryClient as sharedQueryClient } from '@/lib/queryClient'

dayjs.extend(relativeTime)

// ─── API shape (GET /users/:id/team-profile) ───────────────────────────────

type Role = 'owner' | 'admin' | 'manager'

interface TeamProfileResponse {
    member: {
        _id: string
        fullname: string
        email: string
        phone: string | null
        role: Role
        isActive: boolean
        createdAt: string
        lastLogin: string | null
        profilePhoto: FileRef | null
        addedBy: { fullname: string; role: string } | null
    }
    stats: {
        jobsCreated: number
        jobsCreatedLastMonth: number
        approvals: number
        avgResponseMinutes: number | null
        respondedCount: number
    }
    waiting: {
        total: number
        items: { type: 'time_off' | 'job_change' | 'overtime'; id: string; jobId?: string; title: string; detail: string; createdAt: string }[]
    }
    activity: {
        _id: string
        type: string
        createdAt: string
        job: { _id: string; title: string } | null
        worker: { _id: string; fullname: string } | null
    }[]
    alerts: { event: string; label: string; email: boolean; push: boolean; inApp: boolean }[]
    sessions: { active: number; latestSignIn: string | null }
    shifts: { hasAny: boolean; next: { jobId: string; title: string; date: string; startTime: string } | null }
}

const teamProfileQuery = (id: string) => ({
    queryKey: ['team-profile', id],
    queryFn: async () => {
        const { data } = await customFetch.get<TeamProfileResponse>(`/users/${id}/team-profile`)
        return data
    },
})

export const loader = (queryClient: QueryClient) => async ({ params }: LoaderFunctionArgs) => {
    await queryClient.ensureQueryData(teamProfileQuery(params.id as string))
    return null
}

// ─── Role permissions, in plain English ─────────────────────────────────────
// Mirrors what the backend routes allow each role. Keep in step if that changes.

const PERMISSIONS: { label: string; roles: Role[] }[] = [
    { label: 'Create & edit jobs', roles: ['owner', 'admin', 'manager'] },
    { label: 'Assign workers', roles: ['owner', 'admin', 'manager'] },
    { label: 'Approve timesheets & overtime', roles: ['owner', 'admin', 'manager'] },
    { label: 'Handle time off', roles: ['owner', 'admin', 'manager'] },
    { label: 'Manage clients & sites', roles: ['owner', 'admin', 'manager'] },
    { label: 'View reports', roles: ['owner', 'admin', 'manager'] },
    { label: 'Invoices & billing', roles: ['owner', 'admin'] },
    { label: 'Company settings', roles: ['owner', 'admin'] },
    { label: 'Sign people out of devices', roles: ['owner', 'admin'] },
    { label: 'Plan & payment', roles: ['owner'] },
]

const ROLE_BADGE: Record<Role, string> = {
    owner: 'bg-amber-100 text-amber-800',
    admin: 'bg-blue-100 text-blue-800',
    manager: 'bg-violet-100 text-violet-800',
}

// What *they* did, phrased from their side ("Created …", "Approved …").
const ACTIVITY_VERB: Partial<Record<string, string>> = {
    job_created: 'Created',
    job_updated: 'Edited',
    job_published: 'Published',
    job_cancelled: 'Cancelled',
    job_deleted: 'Deleted',
    workers_assigned: 'Assigned workers to',
    worker_unassigned: 'Removed a worker from',
    assignment_claim_approved: 'Approved a shift claim on',
    assignment_claim_declined: 'Declined a shift claim on',
    assignment_overtime_reviewed: 'Reviewed overtime on',
    assignment_missed_shift_reviewed: 'Reviewed a missed clock-in on',
    assignment_manually_adjusted: 'Adjusted hours on',
    assignment_pay_rate_changed: 'Changed pay rate on',
    assignment_cancelled: 'Cancelled a shift on',
    assignment_no_show: 'Marked a no-show on',
    note_added: 'Added a note to',
}
const ACTIVITY_DOT: Partial<Record<string, string>> = {
    job_created: 'bg-blue-500', job_published: 'bg-blue-400', workers_assigned: 'bg-violet-500',
    assignment_claim_approved: 'bg-emerald-500', assignment_overtime_reviewed: 'bg-amber-500',
    assignment_missed_shift_reviewed: 'bg-amber-500', job_cancelled: 'bg-red-500', assignment_cancelled: 'bg-red-400',
    assignment_no_show: 'bg-red-500', job_deleted: 'bg-red-500',
}

const TABS = [
    { id: 'overview', label: 'Overview' },
    { id: 'activity', label: 'Activity' },
    { id: 'access', label: 'Access & security' },
] as const
type TabId = typeof TABS[number]['id']

function duration(mins: number) {
    if (mins < 60) return `${mins}m`
    if (mins < 60 * 24) return `${Math.floor(mins / 60)}h ${mins % 60}m`
    const days = Math.floor(mins / 1440)
    return `${days} day${days === 1 ? '' : 's'}`
}

const Toggle = ({ on }: { on: boolean }) => (
    <span aria-label={on ? 'On' : 'Off'} className={`inline-flex w-8 h-[18px] rounded-full relative ${on ? 'bg-[var(--primary)]' : 'bg-slate-300 dark:bg-slate-600'}`}>
        <span className={`absolute top-[2px] w-[14px] h-[14px] rounded-full bg-white transition-all ${on ? 'right-[2px]' : 'left-[2px]'}`} />
    </span>
)

// ─── Page ───────────────────────────────────────────────────────────────────

export function TeamMemberProfile() {
    const navigate = useNavigate()
    const { id } = useParams<{ id: string }>()
    const memberId = id as string
    const back = useBackLink({ to: '/team', label: 'Team' })
    const { user: me } = (useOutletContext() as { user?: { _id?: string; role?: string } }) ?? {}
    const [searchParams, setSearchParams] = useSearchParams()
    const tab: TabId = TABS.find(t => t.id === searchParams.get('tab'))?.id ?? 'overview'
    const setTab = (t: TabId) => setSearchParams(p => {
        const n = new URLSearchParams(p)
        if (t === 'overview') n.delete('tab'); else n.set('tab', t)
        return n
    }, { replace: true })

    const { data } = useQuery(teamProfileQuery(memberId))
    const restrictions = useQuery({ queryKey: ['restrictions', 'active'], queryFn: getActiveRestrictions }).data ?? []
    const restriction = restrictions.find(r => (r as unknown as { user: { _id: string } }).user._id === memberId)
    const [showSuspend, setShowSuspend] = useState(false)
    const [suspending, setSuspending] = useState(false)
    const [lifting, setLifting] = useState(false)
    const [signingOut, setSigningOut] = useState(false)

    if (!data) return null
    const { member, stats, waiting, activity, alerts, sessions, shifts } = data

    const myRole = me?.role ?? ''
    const isMe = me?._id === member._id
    const iAmAdminLevel = myRole === 'owner' || myRole === 'admin'
    // Owners can do anything to anyone else; admins can't act on the owner.
    const canManage = !isMe && iAmAdminLevel && !(member.role === 'owner' && myRole !== 'owner')
    const initials = member.fullname.split(' ').map(p => p[0]).slice(0, 2).join('').toUpperCase()
    const lastMonth = dayjs().subtract(1, 'month').format('MMMM')
    const jobsDiff = stats.jobsCreated - stats.jobsCreatedLastMonth

    const handleSignOutEverywhere = async () => {
        if (!window.confirm(`Sign ${member.fullname} out on every device? They'll need to log in again.`)) return
        setSigningOut(true)
        try {
            await customFetch.post(`/users/${member._id}/sign-out-everywhere`)
            toast.success(`${member.fullname.split(' ')[0]} will be signed out everywhere within 15 minutes.`)
            sharedQueryClient.invalidateQueries({ queryKey: ['team-profile', memberId] })
        } catch {
            toast.error("Couldn't sign them out. Try again.")
        } finally {
            setSigningOut(false)
        }
    }

    const handleApplyRestriction = async (payload: Omit<CreateRestrictionPayload, 'user'>) => {
        setSuspending(true)
        try {
            await createRestriction({ user: memberId, ...payload })
            setShowSuspend(false)
        } catch {
            // createRestriction already toasted why — keep the dialog open.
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

    const workerPage = `/workers/${member._id}/worker-profile?as=worker`

    // ── Cards ────────────────────────────────────────────────────────────

    const waitingCard = (
        <Card className="p-5">
            <div className="flex items-center justify-between mb-1">
                <div>
                    <h3 className="text-sm font-semibold text-foreground">Waiting for a manager</h3>
                    <p className="text-xs text-muted-foreground">Open across the company · oldest first</p>
                </div>
                {waiting.total > 0 && <Badge variant="warning">{waiting.total}</Badge>}
            </div>
            {waiting.items.length === 0 ? (
                <p className="text-xs text-muted-foreground py-4">Nothing waiting. All caught up.</p>
            ) : (
                <div className="divide-y divide-border">
                    {waiting.items.map(w => {
                        const meta = {
                            time_off: { icon: CalendarOff, bg: 'bg-violet-50', fg: 'text-violet-600', to: '/time-off' },
                            job_change: { icon: ArrowLeftRight, bg: 'bg-blue-50', fg: 'text-blue-600', to: w.jobId ? `/jobs/${w.jobId}` : '/requests' },
                            overtime: { icon: Timer, bg: 'bg-amber-50', fg: 'text-amber-600', to: w.jobId ? `/jobs/${w.jobId}` : '/jobs' },
                        }[w.type]
                        return (
                            <div key={`${w.type}-${w.id}`} className="flex items-center gap-3 py-2.5">
                                <div className={`w-8 h-8 rounded-lg ${meta.bg} flex items-center justify-center shrink-0`}><meta.icon size={14} className={meta.fg} /></div>
                                <div className="flex-1 min-w-0">
                                    <p className="text-sm font-semibold text-foreground truncate">{w.title}</p>
                                    <p className="text-xs text-muted-foreground truncate">{w.detail} · {dayjs(w.createdAt).fromNow()}</p>
                                </div>
                                <Button variant="outline" size="sm" onClick={() => navigate(meta.to)}>Review</Button>
                            </div>
                        )
                    })}
                </div>
            )}
        </Card>
    )

    const activityList = (limit?: number) => {
        const list = limit ? activity.slice(0, limit) : activity
        return list.length === 0 ? (
            <p className="text-xs text-muted-foreground py-4">No activity yet.</p>
        ) : (
            <div className="flex flex-col">
                {list.map(a => (
                    <div key={a._id} className="flex items-start gap-3 py-2">
                        <span className={`w-2.5 h-2.5 rounded-full mt-1.5 shrink-0 ${ACTIVITY_DOT[a.type] ?? 'bg-slate-400'}`} />
                        <div className="min-w-0">
                            <p className="text-sm text-foreground">
                                <span className="font-semibold">{ACTIVITY_VERB[a.type] ?? a.type.replace(/_/g, ' ')}</span>
                                {a.job && <> <button onClick={() => navigate(`/jobs/${a.job!._id}`)} className="hover:underline">{a.job.title}</button></>}
                                {a.worker && <span className="text-muted-foreground"> · {a.worker.fullname}</span>}
                            </p>
                            <p className="text-[11px] text-muted-foreground">{dayjs(a.createdAt).format('D MMM, HH:mm')}</p>
                        </div>
                    </div>
                ))}
            </div>
        )
    }

    const permissionsCard = (
        <Card className="p-5">
            <h3 className="text-sm font-semibold text-foreground">What {member.role === 'owner' ? 'an owner' : `a ${member.role}`} can do</h3>
            <div className="grid sm:grid-cols-2 gap-x-5 gap-y-1.5 mt-3">
                {PERMISSIONS.map(p => {
                    const ok = p.roles.includes(member.role)
                    return (
                        <div key={p.label} className={`flex items-center gap-2 text-sm ${ok ? 'text-foreground' : 'text-muted-foreground'}`}>
                            {ok ? <Check size={14} className="text-emerald-600 shrink-0" /> : <X size={14} className="text-slate-300 shrink-0" />}
                            {p.label}
                        </div>
                    )
                })}
            </div>
        </Card>
    )

    const alertsCard = (
        <Card className="p-5">
            <h3 className="text-sm font-semibold text-foreground">Alerts {member.fullname.split(' ')[0]} gets</h3>
            <table className="w-full mt-2 text-sm">
                <thead>
                    <tr className="text-[10px] uppercase tracking-wider text-muted-foreground">
                        <th className="text-left font-bold py-1.5">Event</th>
                        <th className="font-bold w-14">Email</th><th className="font-bold w-14">Push</th><th className="font-bold w-14">In-app</th>
                    </tr>
                </thead>
                <tbody>
                    {alerts.map(a => (
                        <tr key={a.event} className="border-t border-border">
                            <td className="py-2 pr-2">{a.label}</td>
                            <td className="text-center"><Toggle on={a.email} /></td>
                            <td className="text-center"><Toggle on={a.push} /></td>
                            <td className="text-center"><Toggle on={a.inApp} /></td>
                        </tr>
                    ))}
                </tbody>
            </table>
            <p className="text-xs text-muted-foreground mt-2">
                Read-only. {isMe ? 'Change these in your Notification settings.' : `${member.fullname.split(' ')[0]} changes these in their own Notification settings.`}
            </p>
        </Card>
    )

    const securityCard = (
        <Card className="p-5">
            <div className="flex items-center justify-between gap-3">
                <h3 className="text-sm font-semibold text-foreground">Signed in</h3>
                {canManage && sessions.active > 0 && (
                    <Button variant="outline" size="sm" onClick={handleSignOutEverywhere} disabled={signingOut} className="text-red-600 border-red-200 hover:bg-red-50">
                        <LogOut size={13} /> {signingOut ? 'Signing out…' : 'Sign out everywhere'}
                    </Button>
                )}
            </div>
            <p className="text-sm text-foreground mt-2">
                {sessions.active === 0 ? 'Not signed in on any device' : `Signed in on ${sessions.active} device${sessions.active === 1 ? '' : 's'}`}
            </p>
            <p className="text-xs text-muted-foreground mt-0.5">
                {member.lastLogin ? `Last login ${dayjs(member.lastLogin).format('D MMM YYYY, HH:mm')}` : 'Never logged in'}
                {sessions.latestSignIn && ` · newest device signed in ${dayjs(sessions.latestSignIn).fromNow()}`}
            </p>
        </Card>
    )

    const dangerCard = canManage && (
        <Card className="p-5 border-red-200">
            <h3 className="text-sm font-semibold text-red-700">Danger zone</h3>
            <div className="flex flex-wrap gap-2 mt-3">
                {restriction ? (
                    <Button variant="outline" size="sm" onClick={handleLift} disabled={lifting}><ShieldCheck size={13} /> {lifting ? 'Lifting…' : 'Lift restriction'}</Button>
                ) : (
                    <Button variant="outline" size="sm" onClick={() => setShowSuspend(true)} className="text-red-600 border-red-200 hover:bg-red-50"><UserMinus size={13} /> Suspend</Button>
                )}
            </div>
        </Card>
    )

    return (
        <div className="p-4 sm:p-6 animate-fade-in">
            <button onClick={() => navigate(back.to)} className="flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground transition-colors mb-4 group">
                <ChevronLeft size={15} className="group-hover:-translate-x-0.5 transition-transform" />
                Back to {back.label}
            </button>

            {/* ── Header ───────────────────────────────────────────────────── */}
            <Card className="mb-4 overflow-hidden">
                <div className="p-5 sm:p-6 flex flex-col lg:flex-row lg:items-start gap-5">
                    <div className="flex items-start gap-4 sm:gap-5 flex-1 min-w-0">
                        {member.profilePhoto?.url ? (
                            <img src={member.profilePhoto.url} alt="" className="w-16 h-16 sm:w-20 sm:h-20 rounded-full object-cover shrink-0" />
                        ) : (
                            <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-full shrink-0 bg-gradient-to-br from-amber-500 to-rose-500 text-white font-bold text-xl sm:text-2xl flex items-center justify-center">{initials}</div>
                        )}
                        <div className="min-w-0">
                            <div className="flex items-center gap-2 flex-wrap">
                                <h1 className="text-xl sm:text-2xl font-bold text-foreground tracking-tight">{member.fullname}</h1>
                                <span className={`px-2.5 py-0.5 rounded-full text-xs font-semibold capitalize ${ROLE_BADGE[member.role]}`}>{member.role}</span>
                                {restriction ? <Badge variant="danger">Suspended</Badge> : member.isActive ? <Badge variant="success">Active</Badge> : <Badge variant="neutral">Inactive</Badge>}
                                {isMe && <Badge variant="info">You</Badge>}
                            </div>
                            <div className="flex flex-wrap gap-x-4 gap-y-1 mt-1.5 text-xs">
                                <a href={`mailto:${member.email}`} className="flex items-center gap-1.5 text-blue-700 hover:underline min-w-0"><Mail size={12} className="shrink-0" /><span className="truncate">{member.email}</span></a>
                                {member.phone && <a href={`tel:${member.phone.replace(/\s+/g, '')}`} className="flex items-center gap-1.5 text-blue-700 hover:underline"><Phone size={12} />{member.phone}</a>}
                                <span className="flex items-center gap-1.5 text-muted-foreground"><Calendar size={12} />Joined {dayjs(member.createdAt).format('D MMM YYYY')}</span>
                            </div>
                            <div className="flex flex-wrap gap-2 mt-3">
                                <span className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-xs text-muted-foreground">
                                    <span className={`w-2 h-2 rounded-full ${member.lastLogin && dayjs().diff(member.lastLogin, 'day') < 1 ? 'bg-emerald-500' : 'bg-slate-400'}`} />
                                    {member.lastLogin ? `Last login ${dayjs(member.lastLogin).fromNow()}` : 'Never logged in'}
                                </span>
                                {shifts.next && (
                                    <button onClick={() => navigate(`/jobs/${shifts.next!.jobId}`)} className="inline-flex items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-xs text-left text-muted-foreground hover:text-foreground">
                                        <Briefcase size={11} />Also works shifts · next {dayjs(shifts.next.date).format('ddd D MMM')}, {shifts.next.startTime}
                                    </button>
                                )}
                            </div>
                        </div>
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                        <Button variant="outline" size="sm" onClick={() => { window.location.href = `mailto:${member.email}` }}><MessageSquare size={13} /> Message</Button>
                        <Button variant="outline" size="sm"><Edit size={13} /> Edit</Button>
                        {shifts.hasAny && <Button variant="outline" size="sm" onClick={() => navigate(workerPage)}><Briefcase size={13} /> Shifts & hours</Button>}
                        {canManage && (
                            <DropdownMenu>
                                <DropdownMenuTrigger asChild>
                                    <button aria-label="More actions" className="w-9 h-9 rounded-lg border border-[var(--border)] flex items-center justify-center text-muted-foreground hover:bg-muted transition-colors"><MoreHorizontal size={15} /></button>
                                </DropdownMenuTrigger>
                                <DropdownMenuContent align="end">
                                    <DropdownMenuItem onClick={handleSignOutEverywhere} disabled={signingOut || sessions.active === 0}><LogOut size={14} /> Sign out everywhere</DropdownMenuItem>
                                    {restriction
                                        ? <DropdownMenuItem onClick={handleLift} disabled={lifting} className="text-emerald-700"><ShieldCheck size={14} /> Lift restriction</DropdownMenuItem>
                                        : <DropdownMenuItem onClick={() => setShowSuspend(true)} className="text-red-600"><UserMinus size={14} /> Suspend</DropdownMenuItem>}
                                </DropdownMenuContent>
                            </DropdownMenu>
                        )}
                    </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 border-t border-border">
                    {[
                        { label: 'Role', value: <span className="capitalize">{member.role}</span> },
                        { label: 'Manages', value: member.role === 'manager' ? 'All sites & clients' : 'Everything' },
                        { label: 'Signed in on', value: `${sessions.active} device${sessions.active === 1 ? '' : 's'}` },
                        { label: 'Added by', value: member.addedBy ? <>{member.addedBy.fullname} <span className="text-muted-foreground font-normal capitalize">({member.addedBy.role})</span></> : <span className="text-muted-foreground font-normal">—</span> },
                    ].map(f => (
                        <div key={f.label} className="px-5 py-3 border-b sm:border-b-0 border-r border-border last:border-r-0">
                            <p className="text-[10px] font-bold uppercase tracking-wider text-muted-foreground">{f.label}</p>
                            <div className="text-sm font-semibold text-foreground mt-1">{f.value}</div>
                        </div>
                    ))}
                </div>
            </Card>

            {/* ── Stats ────────────────────────────────────────────────────── */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4 mb-5">
                <Card className="p-4 sm:p-5">
                    <p className="text-xs font-semibold text-muted-foreground">Jobs created · {dayjs().format('MMMM')}</p>
                    <p className="text-2xl font-bold text-foreground tracking-tight mt-2">{stats.jobsCreated}</p>
                    <p className="text-xs text-muted-foreground mt-1">{jobsDiff === 0 ? `Same as ${lastMonth}` : `${jobsDiff > 0 ? '+' : '−'}${Math.abs(jobsDiff)} vs ${lastMonth}`}</p>
                </Card>
                <Card className="p-4 sm:p-5">
                    <p className="text-xs font-semibold text-muted-foreground">Approvals · {dayjs().format('MMMM')}</p>
                    <p className="text-2xl font-bold text-foreground tracking-tight mt-2">{stats.approvals}</p>
                    <p className="text-xs text-muted-foreground mt-1">overtime, claims, time off, changes</p>
                </Card>
                <Card className="p-4 sm:p-5">
                    <p className="text-xs font-semibold text-muted-foreground">Avg response to requests</p>
                    <p className="text-2xl font-bold text-foreground tracking-tight mt-2">{stats.avgResponseMinutes === null ? '—' : duration(stats.avgResponseMinutes)}</p>
                    <p className="text-xs text-muted-foreground mt-1">{stats.respondedCount ? `${stats.respondedCount} answered · last 30 days` : 'None answered in 30 days'}</p>
                </Card>
                <Card className={`p-4 sm:p-5 ${waiting.total ? 'border-amber-200' : ''}`}>
                    <p className="text-xs font-semibold text-muted-foreground">Waiting for a manager</p>
                    <p className="text-2xl font-bold text-foreground tracking-tight mt-2">{waiting.total}</p>
                    <p className="text-xs text-muted-foreground mt-1">{waiting.items[0] ? `oldest ${dayjs(waiting.items[0].createdAt).fromNow()}` : 'all caught up'}</p>
                </Card>
            </div>

            {/* ── Tabs ─────────────────────────────────────────────────────── */}
            <div role="tablist" className="flex gap-5 sm:gap-6 border-b border-border mb-4 overflow-x-auto">
                {TABS.map(t => (
                    <button key={t.id} role="tab" aria-selected={tab === t.id} onClick={() => setTab(t.id)}
                        className={`pb-2.5 -mb-px text-sm font-semibold whitespace-nowrap border-b-2 transition-colors ${tab === t.id ? 'border-[var(--primary)] text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground'}`}>
                        {t.label}
                    </button>
                ))}
                {shifts.hasAny && (
                    <button onClick={() => navigate(workerPage)} className="pb-2.5 -mb-px text-sm font-semibold whitespace-nowrap border-b-2 border-transparent text-muted-foreground hover:text-foreground">
                        Shifts ↗
                    </button>
                )}
            </div>

            {tab === 'overview' && (
                <div className="grid grid-cols-1 lg:grid-cols-5 gap-4 sm:gap-5">
                    <div className="lg:col-span-3 flex flex-col gap-4 sm:gap-5">
                        {waitingCard}
                        <Card className="p-5">
                            <div className="flex items-center justify-between mb-1">
                                <h3 className="text-sm font-semibold text-foreground">Recent activity</h3>
                                {activity.length > 5 && <button onClick={() => setTab('activity')} className="text-xs font-semibold text-blue-700 hover:underline">View all →</button>}
                            </div>
                            {activityList(5)}
                        </Card>
                    </div>
                    <div className="lg:col-span-2 flex flex-col gap-4 sm:gap-5">
                        {permissionsCard}
                        {alertsCard}
                    </div>
                </div>
            )}

            {tab === 'activity' && (
                <Card className="p-5">
                    <h3 className="text-sm font-semibold text-foreground mb-1">Activity</h3>
                    <p className="text-xs text-muted-foreground mb-2">The last {activity.length} things {isMe ? 'you' : member.fullname.split(' ')[0]} did in OnClockly</p>
                    {activityList()}
                </Card>
            )}

            {tab === 'access' && (
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-4 sm:gap-5">
                    <div className="flex flex-col gap-4 sm:gap-5">{permissionsCard}{securityCard}{dangerCard}</div>
                    <div>{alertsCard}</div>
                </div>
            )}

            {showSuspend && (
                <RestrictUserDialog
                    workerName={member.fullname}
                    onApply={handleApplyRestriction}
                    onClose={() => { if (!suspending) setShowSuspend(false) }}
                />
            )}
        </div>
    )
}
