import { Link } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { ArrowUpRight, Info, Loader2, Repeat2, StopCircle } from 'lucide-react'
import { recurringJobDetailQuery } from '@/utils/recurringQueries'
import { describeRecurrence, recurringScheduleLink } from '@/utils/recurring'
import { backLinkState } from '@/hooks/useBackLink'

/** Only mounted for generated occurrences; never infer status from the occurrence. */
export function RecurringScheduleCard({ scheduleId, jobTitle }: {
    scheduleId: string
    jobTitle: string
}) {
    const { data, isPending, isError, refetch } = useQuery(recurringJobDetailQuery(scheduleId))
    const schedule = data?.schedule
    const active = schedule?.active === true && !isError
    const state = backLinkState(jobTitle)
    return (
        <section className="bg-card rounded-xl border border-border p-5 space-y-3" aria-label="Recurring schedule">
            <div className="flex items-start gap-3">
                <div className="shrink-0 rounded-xl bg-primary/10 text-primary p-2.5">
                    <Repeat2 size={20} aria-hidden />
                </div>
                <div className="min-w-0 flex-1">
                    <div className="flex items-center flex-wrap gap-2">
                        <h3 className="text-sm font-semibold text-foreground">Recurring schedule</h3>
                        {schedule && !isError && <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${active ? 'bg-emerald-50 text-emerald-700 dark:bg-emerald-900/50 dark:text-emerald-200' : 'bg-muted text-muted-foreground'}`}>
                            {active ? 'Active' : 'Stopped'}
                        </span>}
                    </div>
                    {schedule && !isError && <p className="text-xs text-muted-foreground mt-1 leading-relaxed">
                        {describeRecurrence(schedule)}{schedule.templateJob && ` · ${schedule.templateJob.startTime}–${schedule.templateJob.endTime}`}
                    </p>}
                    {isPending && <p className="flex items-center gap-1.5 text-xs text-muted-foreground mt-1"><Loader2 size={12} className="animate-spin" /> Loading schedule…</p>}
                </div>
            </div>
            <p className="flex items-start gap-2 text-xs text-muted-foreground leading-relaxed">
                <Info size={14} className="shrink-0 mt-0.5" aria-hidden />
                {schedule && !isError && !active ? 'This schedule is stopped. No new shifts will be generated.' : 'This job is part of a recurring schedule.'}
            </p>
            {isError ? <div className="rounded-lg bg-muted p-2.5 flex items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>Could not load the schedule.</span>
                <button type="button" onClick={() => refetch()} className="text-primary font-semibold underline">Retry</button>
            </div> : null}
            <Link to={recurringScheduleLink(scheduleId)} state={state} className="inline-flex text-xs font-semibold text-blue-600 hover:underline dark:text-blue-400 items-center gap-1.5">
                View recurring schedule <ArrowUpRight size={13} aria-hidden />
            </Link>
            {active && <Link to={recurringScheduleLink(scheduleId, true)} state={state}
                className="flex h-10 w-full items-center justify-center gap-2 rounded-xl border border-red-300 bg-red-50/50 text-red-700 text-sm font-semibold hover:bg-red-100 focus-visible:ring-2 focus-visible:ring-red-400 outline-none transition-colors dark:border-red-800 dark:bg-red-950/20 dark:text-red-300 dark:hover:bg-red-950/50">
                <StopCircle size={15} aria-hidden /> Stop recurring shifts
            </Link>}
        </section>
    )
}
