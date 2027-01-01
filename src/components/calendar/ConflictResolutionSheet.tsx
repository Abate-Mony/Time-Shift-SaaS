import { useState } from 'react'
import { Link } from 'react-router'
import { AlertTriangle, ArrowRightLeft, CalendarClock, Check, Loader2, UserMinus } from 'lucide-react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import dayjs from 'dayjs'
import toast from 'react-hot-toast'
import { Button, buttonVariants } from '@/components/ui/button'
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from '@/components/ui/sheet'
import { PlanningHours } from '@/components/PlanningHours'
import customFetch from '@/utils/customFetch'
import { updateJobWorkers } from '@/utils/api-request-functions'
import { jobWorkforceQuery } from '@/utils/workforcePlanning'
import type { CreateJobForm } from '@/utils/types'
import { backLinkState } from '@/hooks/useBackLink'
import { findIssues, jobDateStr, type JobIssue } from './calendarUtils'
import { canResolveRoster, replacementCandidates, resolvedRoster } from './conflictResolution'

export type ConflictSelection = { job: CreateJobForm; relatedJob: CreateJobForm; issue: JobIssue }

export function ConflictResolutionSheet({ selection, onClose, returnTo }: {
  selection: ConflictSelection
  onClose: () => void
  returnTo: string
}) {
  const { job, relatedJob, issue } = selection
  const workerId = issue.workerId!
  const [jobId, setJobId] = useState(job._id!)
  const [action, setAction] = useState<'replace' | 'remove'>('replace')
  const [replacementId, setReplacementId] = useState('')
  const [search, setSearch] = useState('')
  const [confirmed, setConfirmed] = useState(false)
  const queryClient = useQueryClient()
  const target = jobId === job._id ? job : relatedJob
  const targetWorker = target.workers.find(w => w.worker === workerId)
  const today = dayjs.utc().format('YYYY-MM-DD')
  const canEdit = canResolveRoster(target, workerId, today)
  const { data: plan, isFetching, isError, refetch } = useQuery({ ...jobWorkforceQuery(jobId), enabled: canEdit })
  const hasStarted = (current: CreateJobForm, timezone: string) => {
    // Company-local scheduled date/time, not the manager's browser timezone.
    const parts = new Intl.DateTimeFormat('en-GB', { timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).formatToParts(new Date())
    const part = (key: string) => parts.find(p => p.type === key)?.value ?? ''
    const local = `${part('year')}-${part('month')}-${part('day')}T${part('hour')}:${part('minute')}`
    return `${jobDateStr(current)}T${current.startTime.slice(0, 5)}` <= local
  }
  const started = !!plan && hasStarted(target, plan.timezone)
  const alternatives = replacementCandidates(plan?.workers ?? [], target, workerId)
  const replacement = alternatives.find(w => w.workerId === replacementId)
  const remainingCount = resolvedRoster(target, workerId).length
  const returnState = backLinkState('Calendar', returnTo)

  const mutation = useMutation({
    mutationFn: async () => {
      // Check live state instead of saving the roster from the calendar's cached list.
      const date = jobDateStr(target)
      const { data: freshCalendar } = await customFetch.get<{ jobs: CreateJobForm[] }>('/calendar', { params: { start: date, end: date } })
      const otherId = jobId === job._id ? relatedJob._id : job._id
      const stillConflicts = findIssues(freshCalendar.jobs).get(jobId)?.some(i => i.kind === 'conflict' && i.workerId === workerId && i.relatedJobId === otherId)
      if (!stillConflicts) throw new Error('This conflict has changed. Close this drawer and check the refreshed calendar.')
      let candidate
      const freshPlan = await queryClient.fetchQuery(jobWorkforceQuery(jobId))
      if (action === 'replace') {
        candidate = freshPlan.workers.find(w => w.workerId === replacementId)
        if (!candidate) throw new Error('The replacement worker is no longer available.')
      }
      const { data: { job: current } } = await customFetch.get<{ job: CreateJobForm }>(`/jobs/${jobId}`)
      if (!canResolveRoster(current, workerId, dayjs.utc().format('YYYY-MM-DD')) ||
        hasStarted(current, freshPlan.timezone) || jobDateStr(current) !== date || current.startTime !== target.startTime || current.endTime !== target.endTime) {
        throw new Error('The job has changed or started. Review the latest job details before editing.')
      }
      if (candidate && !replacementCandidates([candidate], current, workerId).length) throw new Error('The replacement is no longer suitable. Refresh and choose another worker.')
      // The established roster-update API handles pay overrides, assignment history,
      // auto-accept and notifications. Only this occurrence is updated.
      const ok = await updateJobWorkers(jobId, resolvedRoster(current, workerId, candidate),
        action === 'replace' ? 'Worker replaced on this shift' : 'Worker removed from this shift')
      if (!ok) throw new Error('Could not update the shift. Check the details and try again.')
    },
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['calendar'] })
      onClose()
    },
    onError: async error => {
      toast.error(error instanceof Error ? error.message : 'Could not resolve this conflict.')
      await queryClient.invalidateQueries({ queryKey: ['calendar'] })
      void refetch()
    },
  })

  const resetChoice = () => { setReplacementId(''); setConfirmed(false); setSearch('') }
  const chooseJob = (id: string) => { setJobId(id); resetChoice() }
  const chooseAction = (next: 'replace' | 'remove') => { setAction(next); resetChoice() }

  return <Sheet open onOpenChange={open => { if (!open && !mutation.isPending) onClose() }}>
    <SheetContent className="w-full sm:max-w-lg flex flex-col overflow-y-auto p-5 sm:p-6" onEscapeKeyDown={e => { if (mutation.isPending) e.preventDefault() }} onInteractOutside={e => { if (mutation.isPending) e.preventDefault() }}>
      <SheetHeader className="text-left pr-6">
        <SheetTitle>Resolve scheduling conflict</SheetTitle>
        <SheetDescription>{targetWorker?.fullname ?? 'This worker'} is assigned to two overlapping shifts.</SheetDescription>
      </SheetHeader>
      <div className="rounded-lg border border-amber-200 bg-amber-50 dark:bg-amber-950/30 p-3 text-xs text-amber-900 dark:text-amber-200 flex gap-2">
        <AlertTriangle size={16} className="shrink-0" /> Select the shift you want to change. The other shift stays as it is.
      </div>
      <fieldset className="space-y-2" disabled={mutation.isPending}>
        <legend className="text-sm font-semibold mb-2">Which shift should change?</legend>
        {[job, relatedJob].map(item => <label key={item._id} className={`flex items-start gap-3 rounded-xl border p-3 cursor-pointer ${jobId === item._id ? 'border-primary bg-primary/5' : 'border-border'}`}>
          <input type="radio" name="conflict-job" checked={jobId === item._id} onChange={() => chooseJob(item._id!)} className="accent-primary mt-1" />
          <span className="flex-1 min-w-0">
            <span className="block text-sm font-semibold">{item.title}</span>
            <span className="block text-xs text-muted-foreground">{dayjs.utc(item.date).format('ddd D MMM')} · {item.startTime}–{item.endTime}</span>
            <span className="block text-xs text-muted-foreground truncate">{item.client?.name || item.location}</span>
          </span>
          <Link to={`/jobs/${item._id}`} state={returnState} className="text-xs text-primary hover:underline shrink-0">Open job</Link>
        </label>)}
      </fieldset>

      {!canEdit || started ? <p className="rounded-lg bg-muted p-3 text-sm text-muted-foreground">Quick changes are only available for published shifts that have not started and have no active time records or pending claim on this worker. Open the job to review it.</p>
        : <>
          <div className="space-y-2">
            <h3 className="text-sm font-semibold">How would you like to resolve it?</h3>
            <div className="grid grid-cols-2 gap-2">
              <Button variant={action === 'replace' ? 'default' : 'outline'} onClick={() => chooseAction('replace')} disabled={mutation.isPending}><ArrowRightLeft size={14} /> Replace worker</Button>
              <Button variant={action === 'remove' ? 'default' : 'outline'} onClick={() => chooseAction('remove')} disabled={mutation.isPending}><UserMinus size={14} /> Remove worker</Button>
            </div>
            {!mutation.isPending && <Link className={buttonVariants({ variant: 'outline', className: 'w-full' })} to={`/jobs/${jobId}/edit?${new URLSearchParams({ returnTo })}`} state={returnState}><CalendarClock size={14} /> Reschedule shift</Link>}
            <p className="text-xs text-muted-foreground">Rescheduling opens the existing job editor, then returns here to your calendar.</p>
          </div>
          {action === 'replace' ? <div className="space-y-2">
            <div className="flex items-center justify-between"><h3 className="text-sm font-semibold">Suitable replacements</h3><span className="text-xs text-muted-foreground">{alternatives.length} found</span></div>
            <p className="text-xs text-muted-foreground">Available, no overlap, within weekly target. New workers use the job's standard pay rate.</p>
            <input aria-label="Search suitable workers" placeholder="Search workers…" value={search} onChange={e => setSearch(e.target.value)} className="w-full h-9 rounded-lg border border-border bg-background px-3 text-sm" />
            <div className="border border-border rounded-xl max-h-52 overflow-y-auto">
              {isFetching ? <div className="p-4 text-sm text-muted-foreground flex gap-2"><Loader2 size={16} className="animate-spin" /> Checking availability…</div>
              : isError ? <div className="p-3 text-sm">Could not check availability. <button className="underline" onClick={() => refetch()}>Retry</button></div>
              : alternatives.filter(w => w.fullname.toLowerCase().includes(search.toLowerCase())).map(w => <button type="button" key={w.workerId} disabled={mutation.isPending} aria-pressed={w.workerId === replacementId} onClick={() => { setReplacementId(w.workerId); setConfirmed(false) }} className={`flex w-full items-start gap-3 p-3 text-left border-b last:border-b-0 border-border hover:bg-muted ${w.workerId === replacementId ? 'bg-primary/10' : ''}`}>
                <span className="flex-1 min-w-0"><span className="block text-sm font-semibold">{w.fullname}</span><PlanningHours worker={w} /></span>
                {w.workerId === replacementId && <Check size={16} className="text-primary" />}
              </button>)}
              {!isFetching && !isError && alternatives.length === 0 && <p className="p-4 text-sm text-muted-foreground">No suitable replacement found. Try rescheduling or removing the worker.</p>}
            </div>
          </div> : <p className="text-sm rounded-lg bg-muted p-3">
            {targetWorker?.fullname} will be removed from this occurrence only. {remainingCount < (target.requiredWorkers ?? 1) ? `The shift will be understaffed (${remainingCount} of ${target.requiredWorkers ?? 1} workers).` : 'Other assignments will remain unchanged.'}
          </p>}
          {action === 'remove' && (isError || isFetching) && <p className="text-xs text-muted-foreground">{isFetching ? 'Checking the shift…' : 'Could not verify the shift. '} {isError && <button className="underline" onClick={() => refetch()}>Retry</button>}</p>}
          <div className="mt-auto space-y-3 border-t border-border pt-4">
            <label className="flex gap-2 items-start text-xs text-muted-foreground">
              <input type="checkbox" className="accent-primary mt-0.5" checked={confirmed} onChange={e => setConfirmed(e.target.checked)} disabled={mutation.isPending} />
              <span>I confirm the change to <strong>{target.title}</strong> only. Existing assignment notification rules apply.</span>
            </label>
            <Button className="w-full" disabled={!confirmed || mutation.isPending || !plan || isFetching || isError || (action === 'replace' && !replacement)} onClick={() => mutation.mutate()}>
              {mutation.isPending ? <Loader2 size={15} className="animate-spin" /> : <Check size={15} />}
              {action === 'replace' ? 'Confirm replacement' : 'Confirm removal'}
            </Button>
          </div>
        </>}
    </SheetContent>
  </Sheet>
}
