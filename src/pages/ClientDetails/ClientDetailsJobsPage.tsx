import customFetch from "@/utils/customFetch"
import { fmtDate } from "@/utils/recurring"
import type { CreateJobForm } from "@/utils/types"
import { useQuery } from "@tanstack/react-query"
import { Briefcase, Calendar, CalendarRange, Check, ChevronDown, ExternalLink, MapPin, Plus } from "lucide-react"
import { useState } from "react"
import { Link, useSearchParams } from "react-router"
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover"
import { minutesLabel } from "@/utils/approvals"
import {
    CLIENT_JOB_PERIODS,
    clientJobPeriodRange,
    isJobInvoiced,
    rangeLabel,
    summarisePeriod,
    type DateRange,
} from "@/utils/clientJobsPeriod"
import { useClientDetail } from "./ClientDetailContext"
import { backLinkState } from "@/hooks/useBackLink"

function jobStatusStyle(status?: string) {
    if (status === 'published') return 'bg-blue-50 text-blue-700'
    if (status === 'completed') return 'bg-emerald-50 text-emerald-700'
    if (status === 'cancelled') return 'bg-red-50 text-red-500'
    return 'bg-muted text-muted-foreground'
}

const PAGE_SIZE = 200
// Safety stop for very large clients; the tab says so if it's ever reached.
const MAX_PAGES = 10

// All of a client's jobs in the range (or all time), page by page, so a busy
// client's older jobs don't silently drop off after the first page.
const clientJobsQuery = (clientId: string, range: DateRange | null) => ({
    queryKey: ['client-jobs', clientId, range?.start ?? null, range?.end ?? null],
    queryFn: async () => {
        const jobs: CreateJobForm[] = []
        let total = 0
        for (let page = 1; page <= MAX_PAGES; page++) {
            const { data } = await customFetch.get<{ jobs: CreateJobForm[]; totalJobs?: number; totalPages?: number }>('/jobs', {
                params: { client: clientId, limit: PAGE_SIZE, page, sort: 'date_desc', ...(range && { start: range.start, end: range.end }) },
            })
            jobs.push(...data.jobs)
            total = data.totalJobs ?? jobs.length
            if (page >= (data.totalPages ?? 1)) break
        }
        return { jobs, total }
    },
})

function PeriodPicker({ period, range, from, to, onChange }: {
    period: string | null
    range: DateRange | null
    from: string
    to: string
    onChange: (next: { period: string | null; from?: string; to?: string }) => void
}) {
    const [open, setOpen] = useState(false)
    const [customFrom, setCustomFrom] = useState(from)
    const [customTo, setCustomTo] = useState(to)
    const current = CLIENT_JOB_PERIODS.find(p => p.id === period)
    const label = current?.label ?? (period === 'custom' && range ? 'Custom' : 'Any time')

    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
                <button
                    className={`h-8 px-3 rounded-xl text-xs font-semibold flex items-center gap-1.5 border transition-colors ${range
                        ? 'border-[var(--primary)] text-foreground bg-card'
                        : 'border-[var(--border)] text-muted-foreground hover:text-foreground bg-card'}`}
                >
                    <CalendarRange size={13} />
                    {label}
                    {range && <span className="font-normal text-muted-foreground">· {rangeLabel(range)}</span>}
                    <ChevronDown size={12} />
                </button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-80 p-1.5">
                <button
                    onClick={() => { onChange({ period: null }); setOpen(false) }}
                    className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-sm ${!range ? 'bg-[var(--primary)]/[0.06] text-[var(--primary)] font-semibold' : 'hover:bg-muted'}`}
                >
                    Any time {!range && <Check size={13} />}
                </button>
                <div className="h-px bg-[var(--border)] my-1" />
                {CLIENT_JOB_PERIODS.map(p => {
                    const r = clientJobPeriodRange(p.id)!
                    const on = period === p.id
                    return (
                        <button key={p.id}
                            onClick={() => { onChange({ period: p.id }); setOpen(false) }}
                            className={`w-full flex items-center justify-between px-2.5 py-2 rounded-lg text-sm ${on ? 'bg-[var(--primary)]/[0.06] text-[var(--primary)] font-semibold' : 'hover:bg-muted'}`}
                        >
                            <span className="flex items-center gap-1.5">{p.label} {on && <Check size={13} />}</span>
                            <span className={`text-xs font-normal ${on ? '' : 'text-muted-foreground'}`}>{rangeLabel(r)}</span>
                        </button>
                    )
                })}
                <div className="h-px bg-[var(--border)] my-1" />
                <p className="px-2.5 pt-1.5 text-sm font-semibold">Custom range</p>
                <div className="flex gap-1.5 px-2.5 py-2">
                    <label className="flex-1 min-w-0 text-[11px] text-muted-foreground">From
                        <input type="date" value={customFrom} onChange={e => setCustomFrom(e.target.value)}
                            className="mt-0.5 w-full min-w-0 h-8 rounded-lg border border-[var(--border)] bg-card px-1.5 text-xs text-foreground" />
                    </label>
                    <label className="flex-1 min-w-0 text-[11px] text-muted-foreground">To
                        <input type="date" value={customTo} onChange={e => setCustomTo(e.target.value)}
                            className="mt-0.5 w-full min-w-0 h-8 rounded-lg border border-[var(--border)] bg-card px-1.5 text-xs text-foreground" />
                    </label>
                </div>
                <div className="px-2.5 pb-2">
                    <button
                        disabled={!customFrom || !customTo}
                        onClick={() => { onChange({ period: 'custom', from: customFrom, to: customTo }); setOpen(false) }}
                        className="w-full h-8 rounded-lg bg-[var(--primary)] text-white text-xs font-bold disabled:opacity-40"
                    >
                        Apply range
                    </button>
                </div>
            </PopoverContent>
        </Popover>
    )
}

export function ClientDetailsaJobsPage() {
    const { client } = useClientDetail()
    const [searchParams, setSearchParams] = useSearchParams()
    const period = searchParams.get('period')
    const from = searchParams.get('from') ?? ''
    const to = searchParams.get('to') ?? ''
    const range = clientJobPeriodRange(period, { from, to })

    // With a date picked, start on All: "this month" usually means everything in it.
    const [jobFilter, setJobFilter] = useState<'upcoming' | 'past' | 'all'>(range ? 'all' : 'upcoming')
    const { data, isFetching } = useQuery({ ...clientJobsQuery(client._id, range), enabled: !!client._id })
    const jobs = data?.jobs ?? []
    const truncated = !!data && data.total > jobs.length

    const setPeriod = (next: { period: string | null; from?: string; to?: string }) => {
        setSearchParams(prev => {
            const p = new URLSearchParams(prev)
            p.delete('period'); p.delete('from'); p.delete('to')
            if (next.period) p.set('period', next.period)
            if (next.period === 'custom' && next.from && next.to) { p.set('from', next.from); p.set('to', next.to) }
            return p
        }, { replace: true })
        if (next.period) setJobFilter('all')
    }

    const today = new Date().toISOString().slice(0, 10)
    const isUpcoming = (j: CreateJobForm) => (j.date ?? '') >= today && j.status !== 'completed' && j.status !== 'cancelled'
    const filtered = jobs.filter(j => {
        if (jobFilter === 'upcoming') return isUpcoming(j)
        if (jobFilter === 'past') return !isUpcoming(j)
        return true
    })
    const summary = summarisePeriod(filtered)
    const invoiceHref = range
        ? `/invoices/create?client=${client._id}&start=${range.start}&end=${range.end}`
        : null

    return (
        <div>
            <div className="flex items-center justify-between gap-3 mb-4 flex-wrap">
                <div className="flex items-center gap-2 flex-wrap">
                <div className="flex items-center gap-1 bg-muted rounded-xl p-1">
                    {(['upcoming', 'past', 'all'] as const).map(f => (
                        <button key={f} onClick={() => setJobFilter(f)}
                            className={`h-7 px-3 rounded-lg text-xs font-semibold capitalize transition-all ${jobFilter === f ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
                                }`}>
                            {f === 'all' ? `All (${jobs.length})` : f === 'upcoming' ? `Upcoming (${jobs.filter(isUpcoming).length})` : `Past (${jobs.filter(j => !isUpcoming(j)).length})`}
                        </button>
                    ))}
                </div>
                <PeriodPicker key={`${from}:${to}`} period={period} range={range} from={from} to={to} onChange={setPeriod} />
                {range && (
                    <button onClick={() => setPeriod({ period: null })} className="text-xs font-semibold text-[var(--primary)] hover:underline">
                        Clear date
                    </button>
                )}
                </div>
                <div className="flex items-center gap-2 flex-wrap">
                    <Link
                        to={`/calendar?${new URLSearchParams({ clientId: client._id, view: 'month', ...(range ? { start: range.start } : {}) })}`}
                        state={backLinkState(client.name)}
                        className="h-8 px-3 rounded-xl border border-border bg-card text-foreground text-xs font-semibold hover:bg-muted transition-colors flex items-center gap-1.5"
                    >
                        <Calendar size={13} /> View calendar
                    </Link>
                    <Link to={"/create-job"}
                        className="h-8 px-3.5 bg-[var(--primary)] text-white text-xs font-bold rounded-xl hover:bg-primary/90 transition-colors flex items-center gap-1.5"
                    >
                        <Plus size={12} /> Create job
                    </Link>
                </div>
            </div>

            {range && (
                <div className="bg-card border border-[var(--border)] rounded-xl px-5 py-3 mb-3 flex items-center gap-5 flex-wrap">
                    <div>
                        <p className="text-[11px] text-muted-foreground">Jobs</p>
                        <p className="text-base font-bold">{summary.jobs}</p>
                    </div>
                    <div className="w-px h-8 bg-[var(--border)]" />
                    <div>
                        <p className="text-[11px] text-muted-foreground">Hours worked</p>
                        <p className="text-base font-bold">{summary.minutes > 0 ? minutesLabel(summary.minutes) : '0h'}</p>
                    </div>
                    <div className="w-px h-8 bg-[var(--border)]" />
                    <div>
                        <p className="text-[11px] text-muted-foreground">Not invoiced</p>
                        <p className={`text-base font-bold ${summary.notInvoiced > 0 ? 'text-amber-700' : ''}`}>
                            {summary.notInvoiced} job{summary.notInvoiced === 1 ? '' : 's'}
                        </p>
                    </div>
                    <div className="w-px h-8 bg-[var(--border)]" />
                    <div>
                        <p className="text-[11px] text-muted-foreground">Period</p>
                        <p className="text-sm font-bold">{rangeLabel(range)}{isFetching && <span className="ml-2 font-normal text-muted-foreground">Updating…</span>}</p>
                    </div>
                    {invoiceHref && summary.notInvoiced > 0 && (
                        <Link to={invoiceHref} className="ml-auto text-sm font-semibold text-[var(--primary)] hover:underline">
                            Invoice this period →
                        </Link>
                    )}
                </div>
            )}

            {truncated && (
                <p className="text-xs text-amber-700 mb-2">
                    Showing the latest {jobs.length} of {data!.total} jobs. Pick a date range to see older ones.
                </p>
            )}

            {filtered.length === 0 ? (
                <div className="bg-card border border-[var(--border)] rounded-xl flex flex-col items-center justify-center py-12 text-center">
                    <Briefcase size={20} className="text-slate-300 mb-2" />
                    <p className="text-sm text-muted-foreground">
                        {range
                            ? `No ${jobFilter === 'all' ? '' : `${jobFilter} `}jobs for this client in ${rangeLabel(range)}`
                            : `No ${jobFilter} jobs for this client`}
                    </p>
                </div>
            ) : (
                <div className="bg-card border border-[var(--border)] rounded-xl overflow-hidden">
                    {filtered.map((job, i) => (
                        <Link to={`/jobs/${job._id}`}
                            state={backLinkState(client.name)}
                            key={job._id}
                            className={`w-full flex items-center justify-between gap-4 px-5 py-3.5 hover:bg-muted/70 transition-colors text-left ${i > 0 ? 'border-t border-[var(--border)]' : ''}`}
                        >
                            <div className="flex-1 min-w-0">
                                <p className="text-sm font-semibold text-foreground truncate">{job.title}</p>
                                <div className="flex items-center gap-3 mt-0.5 text-xs text-muted-foreground flex-wrap">
                                    {job.date && <span className="flex items-center gap-1"><Calendar size={10} /> {fmtDate(job.date)}</span>}
                                    {(job.startTime || job.endTime) && <span>{job.startTime}–{job.endTime}</span>}
                                    {job.location && (
                                        <span className="flex items-center gap-1 min-w-0"><MapPin size={10} className="shrink-0" /><span className="truncate">{job.location}</span></span>
                                    )}
                                </div>
                            </div>
                            <div className="flex items-center gap-2 shrink-0">
                                {job.status === 'completed' && (
                                    isJobInvoiced(job)
                                        ? <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-emerald-50 text-emerald-700">Invoiced</span>
                                        : <span className="text-xs font-semibold px-2 py-0.5 rounded-full bg-violet-50 text-violet-700">Not invoiced</span>
                                )}
                                <span className={`text-xs font-semibold px-2 py-0.5 rounded-full ${jobStatusStyle(job.status)}`}>
                                    {job.status ? job.status.charAt(0).toUpperCase() + job.status.slice(1) : 'Unknown'}
                                </span>
                                <ExternalLink size={12} className="text-slate-300" />
                            </div>
                        </Link>
                    ))}
                </div>
            )}
        </div>
    )
}
