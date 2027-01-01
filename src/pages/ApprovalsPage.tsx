// Approvals: one inbox for everything waiting on a manager — overtime,
// missed clock-ins, time off and job changes. Overtime is handled right here
// (approve / adjust / reject, singly or in bulk, with history); the other
// tabs list what's waiting and link to where it's decided today.
import { useMemo, useState } from 'react'
import { runUndoable } from '@/utils/undoable'
import { useNavigate, useSearchParams, type LoaderFunctionArgs } from 'react-router'
import { useQuery, type QueryClient } from '@tanstack/react-query'
import dayjs from 'dayjs'
import relativeTime from 'dayjs/plugin/relativeTime'
import { Check, ChevronDown, ChevronRight, Coffee, Download, X } from 'lucide-react'
import { cn } from '@/lib/utils'
import { Card } from '@/components/ui'
import { Button } from '@/components/ui/button'
import { reviewAssignmentOvertime } from '@/utils/api-request-functions'
import {
    approvalsSummaryQuery, invalidateApprovals, jobChangeApprovalsQuery, minutesLabel, missedShiftApprovalsQuery,
    overtimeApprovalsQuery, reviewOvertimeInBulk, timeOffApprovalsQuery,
    type OvertimeItem, type OvertimeStatusFilter,
} from '@/utils/approvals'

dayjs.extend(relativeTime)

const TABS = [
    { id: 'overtime', label: 'Overtime', count: 'overtime' },
    { id: 'missed', label: 'Missed clock-ins', count: 'missedShifts' },
    { id: 'time-off', label: 'Time off', count: 'timeOff' },
    { id: 'job-changes', label: 'Job changes', count: 'jobChanges' },
] as const
type TabId = typeof TABS[number]['id']

const STATUS_FILTERS: { id: OvertimeStatusFilter; label: string }[] = [
    { id: 'pending', label: 'Pending' },
    { id: 'approved', label: 'Approved' },
    { id: 'adjusted', label: 'Adjusted' },
    { id: 'rejected', label: 'Rejected' },
    { id: 'all', label: 'All' },
]

const DECISION_PILL: Record<string, string> = {
    pending: 'bg-amber-100 text-amber-800',
    approved: 'bg-emerald-100 text-emerald-800',
    adjusted: 'bg-blue-100 text-blue-800',
    rejected: 'bg-red-100 text-red-800',
}

const gbp = (n: number) => new Intl.NumberFormat('en-GB', { style: 'currency', currency: 'GBP' }).format(n)
const time = (iso: string | null) => (iso ? dayjs(iso).format('HH:mm') : '—')
const extraPay = (items: OvertimeItem[]) => items.reduce((s, i) => s + (i.overtimeMinutes / 60) * (i.payRate || 0), 0)

export const loader = (queryClient: QueryClient) => async (_: LoaderFunctionArgs) => {
    await queryClient.ensureQueryData(approvalsSummaryQuery())
    return null
}

// ─── Overtime tab ───────────────────────────────────────────────────────────

function OvertimeRow({ item, selected, onToggle, showHistory, onReject }: {
    item: OvertimeItem; selected: boolean; onToggle: () => void; showHistory: boolean
    /** Reject with an Undo toast instead of sending straight away. */
    onReject: () => void
}) {
    const navigate = useNavigate()
    const [adjusting, setAdjusting] = useState(false)
    const [hours, setHours] = useState(Math.floor(item.actualMinutes / 60))
    const [mins, setMins] = useState(item.actualMinutes % 60)
    const [busy, setBusy] = useState(false)
    const pending = item.decision === 'pending'

    const act = async (decision: 'approve' | 'reject' | 'adjust') => {
        if (decision === 'reject') { onReject(); return }
        setBusy(true)
        const ok = await reviewAssignmentOvertime(item.assignmentId, decision,
            decision === 'adjust' ? { approvedMinutes: hours * 60 + mins } : undefined)
        setBusy(false)
        if (ok) { setAdjusting(false); await invalidateApprovals() }
    }

    return (
        <div className={cn('grid grid-cols-[24px_1fr] md:grid-cols-[24px_110px_1fr_110px_110px_70px_110px_minmax(250px,auto)] items-center gap-x-3 gap-y-2 px-4 py-3 border-b border-border last:border-b-0', adjusting && 'bg-blue-50/50')}>
            <span>
                {/* An open break blocks approving, so it can't be bulk-selected either */}
                {pending && !item.hasOpenBreak && (
                    <input type="checkbox" checked={selected} onChange={onToggle} aria-label={`Select ${item.job.title} on ${dayjs(item.job.date).format('D MMM')}`} className="w-4 h-4 accent-[var(--primary)]" />
                )}
            </span>
            {/* Phones: one stacked block. md+: grid columns. */}
            <div className="md:contents">
                <div><span className="text-sm font-semibold text-foreground">{dayjs(item.job.date).format('ddd D MMM')}</span>
                    {pending && item.ageHours != null && <p className={cn("text-[10px]",item.overdue ? "text-red-700 font-semibold" : "text-muted-foreground")}>{item.overdue ? "Overdue · " : "Waiting "}{item.ageHours >= 24 ? `${Math.floor(item.ageHours / 24)}d ${item.ageHours % 24}h` : `${item.ageHours}h`}</p>}
                </div>
                <button onClick={() => navigate(`/jobs/${item.job._id}`)} className="block md:inline text-sm text-left text-foreground hover:underline truncate">{item.job.title}</button>
                <span className="text-sm text-muted-foreground"><span className="md:hidden">Scheduled </span>{item.job.startTime}–{item.job.endTime}</span>
                <span className="text-sm text-muted-foreground"><span className="md:hidden"> · clocked </span>{time(item.checkedInAt)}–{time(item.checkedOutAt)}</span>
                <span className="text-sm font-bold text-amber-700"><span className="md:hidden"> · </span>+{minutesLabel(item.overtimeMinutes)}</span>
                <span className="hidden md:block">
                    <span className={cn('inline-flex rounded-full px-2.5 py-0.5 text-xs font-bold capitalize', DECISION_PILL[item.decision ?? 'pending'])}>{item.decision}</span>
                </span>
            </div>
            <div className="col-start-2 md:col-start-auto flex flex-wrap items-center gap-2 md:justify-end">
                {pending && item.hasOpenBreak ? (
                    <Button variant="outline" size="sm" onClick={() => navigate(`/jobs/${item.job._id}`)}><Coffee size={13} /> Resolve break first</Button>
                ) : pending && adjusting ? (
                    <>
                        <span className="text-xs text-muted-foreground">Pay for</span>
                        <input type="number" min={0} max={24} value={hours} onChange={e => setHours(Math.max(0, Number(e.target.value) || 0))} aria-label="Hours" className="w-14 h-8 rounded-lg border border-blue-300 px-2 text-sm" />
                        <span className="text-xs text-muted-foreground">h</span>
                        <input type="number" min={0} max={59} step={5} value={mins} onChange={e => setMins(Math.min(59, Math.max(0, Number(e.target.value) || 0)))} aria-label="Minutes" className="w-14 h-8 rounded-lg border border-blue-300 px-2 text-sm" />
                        <span className="text-xs text-muted-foreground">m</span>
                        <Button size="sm" disabled={busy} onClick={() => act('adjust')}>Save</Button>
                        <Button variant="outline" size="sm" onClick={() => setAdjusting(false)}>Cancel</Button>
                    </>
                ) : pending ? (
                    <>
                        <Button size="sm" disabled={busy} onClick={() => act('approve')} className="bg-emerald-600 hover:bg-emerald-700 text-white"><Check size={13} /> Approve</Button>
                        <Button variant="outline" size="sm" disabled={busy} onClick={() => setAdjusting(true)}>Adjust</Button>
                        <Button variant="outline" size="sm" disabled={busy} onClick={() => act('reject')} className="text-red-600 border-red-200 hover:bg-red-50"><X size={13} /> Reject</Button>
                    </>
                ) : showHistory ? (
                    <span className="text-xs text-muted-foreground text-right">
                        <span className={cn('md:hidden inline-flex rounded-full px-2 py-0.5 mr-1.5 font-bold capitalize', DECISION_PILL[item.decision ?? 'pending'])}>{item.decision}</span>
                        Paid {minutesLabel(item.approvedMinutes ?? item.actualMinutes)}
                        {item.decision === 'adjusted' && <> (clocked {minutesLabel(item.actualMinutes)})</>}
                        {item.reviewedBy && <> · {item.reviewedBy}</>}
                        {item.reviewedAt && <> · {dayjs(item.reviewedAt).format('D MMM, HH:mm')}</>}
                    </span>
                ) : null}
            </div>
        </div>
    )
}

function OvertimeTab({ workerId, clearWorker }: { workerId: string; clearWorker: () => void }) {
    const [status, setStatus] = useState<OvertimeStatusFilter>('pending')
    const [month, setMonth] = useState(dayjs().format('YYYY-MM'))
    const [overdueOnly, setOverdueOnly] = useState(false)
    const [groupByWorker, setGroupByWorker] = useState(true)
    const [selected, setSelected] = useState<Set<string>>(new Set())
    const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
    const [bulkBusy, setBulkBusy] = useState(false)
    // Rejections waiting behind an Undo toast: hidden from the list, not sent yet.
    const [holding, setHolding] = useState<Set<string>>(new Set())
    const hold = (ids: string[], on: boolean) => setHolding(h => {
        const n = new Set(h); ids.forEach(id => (on ? n.add(id) : n.delete(id))); return n
    })

    // Fewer than this many shifts: reject with Undo. More: still ask first.
    const UNDO_LIMIT = 5
    const rejectWithUndo = (ids: string[]) => runUndoable({
        message: ids.length === 1 ? 'Overtime rejected' : `Overtime rejected on ${ids.length} shifts`,
        detail: `Paid for the scheduled time only. ${ids.length === 1 ? "The worker won't" : "Workers won't"} be told until this closes.`,
        apply: () => { hold(ids, true); setSelected(new Set()) },
        revert: () => hold(ids, false),
        // reviewOvertimeInBulk reports its own successes and failures; any
        // that failed come back into the list when it refreshes.
        commit: () => reviewOvertimeInBulk(ids, 'reject').finally(() => hold(ids, false)),
    })

    const { data: unfilteredItems = [], isPending, isError, refetch } = useQuery({ ...overtimeApprovalsQuery(status, status === 'pending' ? null : month), refetchInterval: 60_000 })
    const allItems = useMemo(() => workerId ? unfilteredItems.filter(i => i.worker._id === workerId) : unfilteredItems, [workerId, unfilteredItems])
    const overdueCount = allItems.filter(i => i.overdue).length
    const items = useMemo(() => {
        const visible = allItems.filter(i => !holding.has(i.assignmentId))
        return status === 'pending' && overdueOnly ? visible.filter(i => i.overdue) : visible
    }, [status, overdueOnly, allItems, holding])
    const pendingItems = items.filter(i => i.decision === 'pending' && !i.hasOpenBreak)
    const selectedItems = pendingItems.filter(i => selected.has(i.assignmentId))

    const groups = useMemo(() => {
        if (!groupByWorker) return [{ key: 'all', name: '', items }]
        const map = new Map<string, { key: string; name: string; items: OvertimeItem[] }>()
        for (const i of items) {
            const key = i.worker._id ?? i.worker.fullname
            const g = map.get(key) ?? { key, name: i.worker.fullname, items: [] }
            g.items.push(i)
            map.set(key, g)
        }
        return [...map.values()].sort((a, b) => b.items.length - a.items.length)
    }, [items, groupByWorker])

    const toggle = (id: string) => setSelected(s => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n })
    const selectGroup = (ids: string[], on: boolean) => setSelected(s => { const n = new Set(s); ids.forEach(id => (on ? n.add(id) : n.delete(id))); return n })

    const bulk = async (decision: 'approve' | 'reject', ids: string[]) => {
        const verb = decision === 'approve' ? 'Approve' : 'Reject'
        if (decision === 'reject' && ids.length < UNDO_LIMIT) { rejectWithUndo(ids); return }
        if (decision === 'reject' && !window.confirm(`${verb} overtime on ${ids.length} shift${ids.length === 1 ? '' : 's'}? They'll be paid for the scheduled time only.`)) return
        setBulkBusy(true)
        await reviewOvertimeInBulk(ids, decision)
        setBulkBusy(false)
        setSelected(new Set())
    }

    const exportCsv = () => {
        const rows = [['Date', 'Worker', 'Job', 'Scheduled', 'Clocked', 'Over (min)', 'Decision', 'Paid (min)', 'Reviewed by', 'Reviewed at']]
        for (const i of items) {
            rows.push([
                dayjs(i.job.date).format('YYYY-MM-DD'), i.worker.fullname, i.job.title, `${i.job.startTime}-${i.job.endTime}`,
                `${time(i.checkedInAt)}-${time(i.checkedOutAt)}`, String(i.overtimeMinutes), i.decision ?? '',
                String(i.approvedMinutes ?? ''), i.reviewedBy ?? '', i.reviewedAt ? dayjs(i.reviewedAt).format('YYYY-MM-DD HH:mm') : '',
            ])
        }
        const csv = rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(',')).join('\n')
        const a = document.createElement('a')
        a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' }))
        a.download = `overtime-${status}${status === 'pending' ? '' : `-${month}`}.csv`
        a.click()
        URL.revokeObjectURL(a.href)
    }

    return (
        <>
            {workerId && <div className="flex items-center justify-between mb-3 rounded-lg border border-border px-3 py-2 text-xs"><span>Worker: {allItems[0]?.worker.fullname ?? 'Selected worker'}</span><button type="button" onClick={clearWorker} className="text-primary font-semibold hover:underline">Clear worker filter</button></div>}
            <div className="flex flex-wrap items-center justify-between gap-3 mb-3">
                <div className="flex flex-wrap gap-2">
                    {STATUS_FILTERS.map(f => (
                        <button key={f.id} onClick={() => { setStatus(f.id); setOverdueOnly(false); setSelected(new Set()) }}
                            className={cn('px-3 py-1.5 rounded-full border text-xs font-semibold transition-colors',
                                status === f.id ? 'bg-[var(--primary)] text-white border-[var(--primary)]' : 'bg-card border-[var(--border)] text-muted-foreground hover:text-foreground')}>
                            {f.label}{f.id === 'pending' && status === 'pending' && allItems.length ? ` ${allItems.length}` : ''}
                        </button>
                    ))}
                </div>
                <div className="flex flex-wrap items-center gap-2">
                    {status !== 'pending' && (
                        <input type="month" value={month} max={dayjs().format('YYYY-MM')} onChange={e => setMonth(e.target.value || dayjs().format('YYYY-MM'))} aria-label="Month" className="h-8 rounded-lg border border-[var(--border)] bg-card px-2 text-xs" />
                    )}
                    <button onClick={() => setGroupByWorker(g => !g)} className="h-8 px-3 rounded-lg border border-[var(--border)] bg-card text-xs font-semibold text-foreground">
                        Group: {groupByWorker ? 'by worker' : 'none'}
                    </button>
                    <Button variant="outline" size="sm" onClick={exportCsv} disabled={!items.length}><Download size={13} /> Export</Button>
                </div>
            </div>
            {status === 'pending' && <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
                <p className="text-xs text-muted-foreground">Pending reviews never expire. Overdue after 72 hours.</p>
                <button type="button" aria-pressed={overdueOnly} onClick={() => {setOverdueOnly(v=>!v);setSelected(new Set())}} className={cn('px-3 py-1.5 rounded-lg text-xs font-semibold border',overdueOnly ? 'bg-red-100 border-red-300 text-red-800' : 'bg-card border-border text-red-700')}>Overdue ({overdueCount})</button>
            </div>}

            <Card className="overflow-hidden">
                {isPending ? (
                    <p className="text-sm text-muted-foreground p-6">Loading…</p>
                ) : isError ? (
                    <div className="p-6 text-center text-sm text-muted-foreground">Unable to load overtime reviews. <Button size="sm" variant="outline" onClick={() => refetch()}>Retry</Button></div>
                ) : items.length === 0 ? (
                    <div className="p-10 text-center">
                        <p className="text-sm font-semibold text-foreground">{status === 'pending' ? overdueOnly ? 'No overdue reviews.' : 'No overtime waiting. All caught up.' : 'Nothing here for this month.'}</p>
                    </div>
                ) : (
                    groups.map(g => {
                        const groupPendingIds = g.items.filter(i => i.decision === 'pending' && !i.hasOpenBreak).map(i => i.assignmentId)
                        const allOn = groupPendingIds.length > 0 && groupPendingIds.every(id => selected.has(id))
                        const isCollapsed = collapsed.has(g.key)
                        const total = g.items.reduce((s, i) => s + i.overtimeMinutes, 0)
                        return (
                            <div key={g.key}>
                                {groupByWorker && (
                                    <div className="flex flex-wrap items-center gap-3 px-4 py-3 bg-muted/40 border-b border-border">
                                        {groupPendingIds.length > 0 ? (
                                            <input type="checkbox" checked={allOn} onChange={e => selectGroup(groupPendingIds, e.target.checked)} aria-label={`Select all for ${g.name}`} className="w-4 h-4 accent-[var(--primary)]" />
                                        ) : <span className="w-4" />}
                                        <span className="w-8 h-8 rounded-full bg-gradient-to-br from-orange-500 to-rose-500 text-white text-xs font-bold flex items-center justify-center">
                                            {g.name.split(' ').map(p => p[0]).slice(0, 2).join('').toUpperCase()}
                                        </span>
                                        <p className="flex-1 min-w-0 text-sm">
                                            <span className="font-semibold text-foreground">{g.name}</span>
                                            <span className="text-muted-foreground"> · {g.items.length} shift{g.items.length === 1 ? '' : 's'} · </span>
                                            <span className="font-bold text-amber-700">+{minutesLabel(total)}</span>
                                            <span className="text-muted-foreground"> over in total</span>
                                        </p>
                                        {groupPendingIds.length > 1 && (
                                            <Button size="sm" disabled={bulkBusy} onClick={() => bulk('approve', groupPendingIds)} className="bg-emerald-600 hover:bg-emerald-700 text-white">
                                                <Check size={13} /> Approve all {groupPendingIds.length}
                                            </Button>
                                        )}
                                        <button onClick={() => setCollapsed(c => { const n = new Set(c); if (n.has(g.key)) n.delete(g.key); else n.add(g.key); return n })}
                                            className="text-xs font-semibold text-muted-foreground hover:text-foreground inline-flex items-center gap-1" aria-expanded={!isCollapsed}>
                                            {isCollapsed ? <><ChevronRight size={13} /> Show</> : <><ChevronDown size={13} /> Hide</>}
                                        </button>
                                    </div>
                                )}
                                {!isCollapsed && (
                                    <>
                                        <div className="hidden md:grid grid-cols-[24px_110px_1fr_110px_110px_70px_110px_minmax(250px,auto)] gap-x-3 px-4 py-2 border-b border-border text-[10px] font-bold uppercase tracking-wider text-muted-foreground">
                                            <span /><span>Date</span><span>Job</span><span>Scheduled</span><span>Clocked</span><span>Over</span><span>Status</span><span className="text-right">{status === 'pending' ? 'Action' : 'Outcome'}</span>
                                        </div>
                                        {g.items.map(i => (
                                            <OvertimeRow key={i.assignmentId} item={i} selected={selected.has(i.assignmentId)} onToggle={() => toggle(i.assignmentId)} showHistory={status !== 'pending'} onReject={() => rejectWithUndo([i.assignmentId])} />
                                        ))}
                                    </>
                                )}
                            </div>
                        )
                    })
                )}
            </Card>

            {selectedItems.length > 0 && (
                <div className="sticky bottom-4 mt-4 flex flex-wrap items-center gap-3 rounded-xl bg-[#0F172A] text-white px-4 py-3 shadow-xl">
                    <span className="text-sm font-bold">{selectedItems.length} selected</span>
                    <span className="text-xs text-white/60">
                        +{minutesLabel(selectedItems.reduce((s, i) => s + i.overtimeMinutes, 0))} · {gbp(extraPay(selectedItems))} extra pay
                    </span>
                    <span className="flex-1" />
                    <button onClick={() => setSelected(new Set())} className="h-8 px-3 rounded-lg border border-white/20 text-xs font-semibold hover:bg-white/10">Clear</button>
                    <button disabled={bulkBusy} onClick={() => bulk('reject', selectedItems.map(i => i.assignmentId))} className="h-8 px-3 rounded-lg border border-red-400/40 text-red-200 text-xs font-semibold hover:bg-red-500/10 disabled:opacity-50">Reject {selectedItems.length}</button>
                    <button disabled={bulkBusy} onClick={() => bulk('approve', selectedItems.map(i => i.assignmentId))} className="h-8 px-3 rounded-lg bg-emerald-600 text-xs font-bold hover:bg-emerald-700 disabled:opacity-50">
                        {bulkBusy ? 'Working…' : `✓ Approve ${selectedItems.length}`}
                    </button>
                </div>
            )}
        </>
    )
}

// ─── Other tabs: what's waiting, linking to where it's decided ──────────────

function SimpleList({ rows, empty }: { rows: { key: string; title: string; detail: string; when: string | null; cta: string; to: string }[]; empty: string }) {
    const navigate = useNavigate()
    return (
        <Card className="overflow-hidden">
            {rows.length === 0 ? (
                <p className="p-10 text-center text-sm font-semibold text-foreground">{empty}</p>
            ) : rows.map(r => (
                <div key={r.key} className="flex flex-wrap items-center gap-3 px-4 py-3 border-b border-border last:border-b-0">
                    <div className="flex-1 min-w-0">
                        <p className="text-sm font-semibold text-foreground">{r.title}</p>
                        <p className="text-xs text-muted-foreground">{r.detail}{r.when ? ` · asked ${dayjs(r.when).fromNow()}` : ''}</p>
                    </div>
                    <Button variant="outline" size="sm" onClick={() => navigate(r.to)}>{r.cta}</Button>
                </div>
            ))}
        </Card>
    )
}

function MissedTab() {
    const { data = [] } = useQuery(missedShiftApprovalsQuery())
    return <SimpleList empty="No missed clock-ins waiting." rows={data.map(i => ({
        key: i.assignmentId,
        title: `${i.worker.fullname} — ${i.job.title}`,
        detail: `${dayjs(i.job.date).format('ddd D MMM')} · scheduled ${i.job.startTime}–${i.job.endTime}${i.requestedStartTime ? ` · says they worked ${i.requestedStartTime}–${i.requestedEndTime}` : ''}${i.note ? ` · "${i.note}"` : ''}`,
        when: i.requestedAt, cta: 'Review', to: `/jobs/${i.job._id}`,
    }))} />
}

function TimeOffTab() {
    const { data = [] } = useQuery(timeOffApprovalsQuery())
    return <SimpleList empty="No time-off requests waiting." rows={data.map(i => ({
        key: i.id,
        title: `${i.worker.fullname} — ${i.type.replace(/_/g, ' ')}`,
        detail: `${dayjs(i.startDate).format('D MMM')}${dayjs(i.endDate).isSame(i.startDate, 'day') ? '' : ` – ${dayjs(i.endDate).format('D MMM')}`}${i.reason ? ` · "${i.reason}"` : ''}`,
        when: i.requestedAt, cta: 'Review', to: '/time-off',
    }))} />
}

function JobChangesTab() {
    const { data = [] } = useQuery(jobChangeApprovalsQuery())
    return <SimpleList empty="No job change requests waiting." rows={data.map(i => ({
        key: i.id,
        title: `${i.type === 'cancel' ? 'Cancel' : 'Reschedule'} — ${i.job.title}`,
        detail: `${dayjs(i.job.date).format('ddd D MMM')} · from ${i.requestedBy}${i.reason ? ` · "${i.reason}"` : ''}`,
        when: i.requestedAt, cta: 'Review', to: '/requests',
    }))} />
}

// ─── Page ───────────────────────────────────────────────────────────────────

export function Approvals() {
    const [params, setParams] = useSearchParams()
    const tab: TabId = TABS.find(t => t.id === params.get('tab'))?.id ?? 'overtime'
    const { data: summary } = useQuery({ ...approvalsSummaryQuery(), refetchInterval: 60_000 })

    return (
        <div className="p-4 sm:p-6 animate-fade-in">
            <div className="mb-4">
                <h1 className="text-2xl font-bold text-foreground tracking-tight">Approvals</h1>
                <p className="text-sm text-muted-foreground mt-0.5">Everything waiting for a manager, in one place</p>
            </div>

            <div role="tablist" className="flex gap-1 border-b border-border mb-4 overflow-x-auto">
                {TABS.map(t => {
                    const n = summary?.counts[t.count] ?? 0
                    const on = tab === t.id
                    return (
                        <button key={t.id} role="tab" aria-selected={on}
                            onClick={() => setParams(p => { const x = new URLSearchParams(p); x.set('tab', t.id); return x }, { replace: true })}
                            className={cn('px-3 pb-2.5 -mb-px text-sm font-semibold whitespace-nowrap border-b-2 transition-colors inline-flex items-center gap-2',
                                on ? 'border-[var(--primary)] text-foreground' : 'border-transparent text-muted-foreground hover:text-foreground')}>
                            {t.label}
                            <span className={cn('rounded-full px-2 text-xs font-bold', n ? 'bg-amber-100 text-amber-800' : 'bg-muted text-muted-foreground')}>{n}</span>
                        </button>
                    )
                })}
            </div>

            {tab === 'overtime' && <>
                {!!summary?.overtime.overdueCount && <div className="mb-3 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-800">{summary.overtime.overdueCount} overtime {summary.overtime.overdueCount === 1 ? 'review is' : 'reviews are'} overdue. Prioritise these before preparing payroll.</div>}
                <OvertimeTab key={params.get('workerId') ?? ''} workerId={params.get('workerId') ?? ''} clearWorker={() => setParams(previous => { const next = new URLSearchParams(previous); next.delete('workerId'); return next })} />
            </>}
            {tab === 'missed' && <MissedTab />}
            {tab === 'time-off' && <TimeOffTab />}
            {tab === 'job-changes' && <JobChangesTab />}
        </div>
    )
}
