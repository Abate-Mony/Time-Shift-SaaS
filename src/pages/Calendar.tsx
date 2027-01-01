import { ConflictResolutionSheet, type ConflictSelection } from '@/components/calendar/ConflictResolutionSheet'
import { Button } from '@/components/ui/button'
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerDescription,
  DrawerFooter,
  DrawerHeader,
  DrawerTrigger
} from "@/components/ui/drawer"
import FilterButton from '@/components/ui/FilterButton'
import { useFilter } from '@/hooks/CustomLinkFilterHook'
import { queryClient } from '@/lib/queryClient'
import customFetch from '@/utils/customFetch'
import type { CreateJobForm } from '@/utils/types'
import { useQuery } from '@tanstack/react-query'
import dayjs from 'dayjs'
import isoWeek from 'dayjs/plugin/isoWeek'
import utc from 'dayjs/plugin/utc'
import { motion } from "framer-motion"
import { AlertTriangle, ChevronLeft, ChevronRight, Clock, Luggage, MapPin } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useMediaQuery } from 'react-responsive'
import { Link, type LoaderFunctionArgs } from 'react-router'
import { backLinkState } from '@/hooks/useBackLink'
import { Avatar, EmptyState, StatusBadge } from '../components/ui'
import AnimatedHeadLessUi from '@/components/animated-headless-ui'
import { WeekTimeGrid } from '@/components/calendar/WeekTimeGrid'
import { findIssues, jobDateStr, jobSpan, STATUS_FILTERS, type FilterStatus, type JobIssue } from '@/components/calendar/calendarUtils'
import { StatusFilterBar } from '@/components/calendar/StatusFilterBar'
import { EntityFilterBar } from '@/components/calendar/EntityFilterBar'
import { matchesCalendarEntities, type CalendarEntityFilters } from '@/components/calendar/entityFilters'
dayjs.extend(utc)
dayjs.extend(isoWeek)

type ViewMode = 'month' | 'week' | 'day'

const calendarQuery = (params: Record<string, string>) => {
  const start = params.start || dayjs().startOf('month').format('YYYY-MM-DD')
  const end = params.end || dayjs(start).endOf('month').format('YYYY-MM-DD')

  // Fetch the complete date range regardless of display filters: conflicts
  // must still detect overlaps between jobs belonging to different clients.
  return {
    queryKey: ['calendar', { start, end, status: 'all' }],
    queryFn: async () => {
      const { data } = await customFetch.get<{
        jobs: CreateJobForm[]
      }>('/calendar', { params: { start, end } })
      return data
    },
  }
}

export const loader = async ({ request }: LoaderFunctionArgs) => {
  const params = Object.fromEntries([...new URL(request.url).searchParams.entries()])
  await queryClient.ensureQueryData(calendarQuery(params))
  return { searchValues: params }
}

const HIDDEN_KEY = 'onclockly.calendar.hiddenStatuses'

const DAYS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun']
const MONTHS = [
  'January', 'February', 'March', 'April', 'May', 'June',
  'July', 'August', 'September', 'October', 'November', 'December',
]

function getDaysInMonth(year: number, month: number) {
  return new Date(year, month + 1, 0).getDate()
}

function getFirstDayOfMonth(year: number, month: number) {
  const day = new Date(year, month, 1).getDay()
  return day === 0 ? 6 : day - 1
}

function toDateStr(year: number, month: number, day: number) {
  return `${year}-${String(month + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

// Chip styles for the month grid. Cancelled is deliberately the quietest —
// it needs no action, so it shouldn't be the loudest thing on the page.
const jobColors: Record<string, string> = {
  'in-progress': 'bg-blue-600 text-white',
  'published': 'bg-[var(--primary)] text-white',
  'completed': 'bg-emerald-700 text-white',
  'cancelled': 'bg-muted text-muted-foreground line-through',
  'draft': 'bg-card text-foreground border border-dashed border-muted-foreground',
}
const chipClass = (job: CreateJobForm, flagged: boolean) =>
  `${jobColors[job.status ?? ''] ?? jobColors.draft} ${flagged ? 'ring-2 ring-amber-500 ring-inset' : ''}`

type IssueRow = { job: CreateJobForm; issues: JobIssue[] }

const NeedsAttention = ({ rows, companyWide, onResolve }: { rows: IssueRow[]; companyWide: boolean; onResolve: (job: CreateJobForm, issue: JobIssue) => void }) => {
  if (rows.length === 0) return null
  return (
    <div className="bg-card rounded-xl border border-[var(--border)] p-4 mb-3 flex-none">
      <div className="flex items-center justify-between mb-3">
        <h3 className="text-sm font-semibold text-foreground">Needs attention</h3>
        <span className="text-xs font-bold text-amber-900 bg-amber-100 dark:bg-amber-500/20 dark:text-amber-200 rounded-full px-2 py-0.5">
          {rows.length}
        </span>
      </div>
      {companyWide && <p className="text-[11px] text-muted-foreground mb-2">All jobs in this date range</p>}
      <div className="flex flex-col gap-2 max-h-56 overflow-y-auto scrollto">
        {rows.map(({ job, issues }) => (
          <div key={job._id} className="rounded-lg border border-border p-2.5 space-y-2">
            <Link to={`/jobs/${job._id}`} state={backLinkState('Calendar')} className="flex gap-2 items-start hover:underline">
              <AlertTriangle size={14} className="text-amber-600 shrink-0 mt-0.5" aria-hidden />
              <span className="min-w-0">
                <span className="block text-xs font-semibold text-foreground">{job.title}</span>
                <span className="block text-[11px] text-muted-foreground truncate">{dayjs.utc(job.date).format('ddd D')} · {job.startTime}–{job.endTime}</span>
              </span>
            </Link>
            {issues.map((issue, index) => (
              <div key={`${issue.kind}-${issue.relatedJobId ?? ''}-${issue.workerId ?? ''}-${index}`} className="flex flex-wrap justify-between items-center gap-1.5 text-xs">
                <span className="text-amber-900 dark:text-amber-200">{issue.message}</span>
                {issue.kind === 'conflict' && issue.relatedJobId && issue.workerId
                  ? <button type="button" onClick={() => onResolve(job, issue)} className="rounded-md border border-amber-300 px-2 py-1 font-semibold text-amber-800 dark:text-amber-200 hover:bg-amber-100 dark:hover:bg-amber-950">Resolve conflict</button>
                  : <Link to={`/jobs/${job._id}`} state={backLinkState('Calendar')} className="font-semibold text-primary hover:underline">Review</Link>}
              </div>
            ))}
          </div>
        ))}
      </div>
    </div>
  )
}

const DisplayCalendar = ({
  selectedDate,
  selectedJobs,
  issueRows,
  companyWide,
  issues,
  selectedJobId,
  onOpenDay,
  onResolve,
}: {
  selectedDate: string | null
  selectedJobs: CreateJobForm[]
  issueRows: IssueRow[]
  companyWide: boolean
  issues: Map<string, JobIssue[]>
  selectedJobId?: string | null
  onOpenDay?: () => void
  onResolve: (job: CreateJobForm, issue: JobIssue) => void
}) => {
  // Bring the job picked in the grid into view in this panel
  const listRef = useRef<HTMLDivElement>(null)
  useEffect(() => {
    if (!selectedJobId) return
    const el = Array.from(listRef.current?.querySelectorAll<HTMLElement>('[data-job-id]') ?? []).find(node => node.dataset.jobId === selectedJobId)
    el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' })
  }, [selectedJobId, selectedDate])
  return (
    <motion.div
      key={selectedDate}
      initial={{
        opacity: 0.1,
        y: 100

      }}
      animate={{
        opacity: 1,
        y: 0
      }}
      transition={{
        opacity: {
          duration: 0.5
        },
        y: {
          duration: 0.3
        }
      }}
      className='flex flex-col max-h-[calc(100svh-10rem)]   scrollto!'>
      <NeedsAttention rows={issueRows} companyWide={companyWide} onResolve={onResolve} />
      <div ref={listRef} className="bg-card rounded-xl border border-[var(--border)] p-5 flex-1 min-h-48 overflow-y-auto scrollto">
        <div className="flex items-center justify-between gap-2 mb-1">
          <h3 className="text-sm font-semibold text-foreground">
            {selectedDate ? dayjs(selectedDate).format('dddd D MMMM') : 'Select a day'}
          </h3>
          {onOpenDay && selectedDate && (
            <button
              type="button"
              onClick={onOpenDay}
              className="text-xs font-semibold text-[var(--primary)] hover:underline shrink-0"
            >
              Open day →
            </button>
          )}
        </div>
        <p className="text-xs text-muted-foreground mb-4">
          {selectedJobs.length} job{selectedJobs.length !== 1 ? 's' : ''} scheduled
        </p>

        {selectedJobs?.length === 0 ? (
          <EmptyState
            title={companyWide ? 'No matching jobs on this day' : 'No jobs on this day'}
            icon={<Luggage />}
            action={<Link to={`/create-job`}>
              <Button>
                Create job
              </Button>
            </Link>}
          />
        ) : (
          <div className="flex flex-col gap-3">
            {selectedJobs?.map((job) => {
              const assignedWorkers = job?.workers ?? []
              return (
                <Link
                  state={backLinkState('Calendar')}
                  to={`/jobs/${job._id}`}
                  key={job._id}
                  data-job-id={job._id}
                  className={`border rounded-xl p-3.5 transition-colors ${job._id === selectedJobId ? 'border-[var(--primary)] ring-2 ring-[var(--primary)]/30' : 'border-[var(--border)] hover:border-muted-foreground/40'}`}
                >
                  <div className="flex items-start justify-between gap-2 mb-2">
                    <p className="text-xs font-semibold text-foreground leading-snug">
                      {job?.title}
                    </p>
                    <StatusBadge status={job?.status || ''} />
                  </div>
                  {job._id && issues.get(job._id)?.map(i => (
                    <p key={i.kind} className="flex items-start gap-1.5 text-[11px] text-amber-900 dark:text-amber-200 bg-[var(--warning-bg)] rounded-md px-2 py-1 mb-2">
                      <AlertTriangle size={11} className="shrink-0 mt-0.5" aria-hidden />
                      {i.detail}
                    </p>
                  ))}
                  <div className="flex flex-col gap-1.5">
                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <Clock size={11} className="shrink-0" />
                      {job.startTime} – {job.endTime}
                    </div>
                    <div className="flex items-center gap-1.5 text-xs text-muted-foreground">
                      <MapPin size={11} className="shrink-0" />
                      <span className="truncate">{job?.location?.split(',')[0]}</span>
                    </div>
                  </div>
                  {assignedWorkers.length > 0 && (
                    <div className="flex items-center gap-1 mt-3">
                      {assignedWorkers.slice(0, 4).map((w: any, i: number) => (
                        <Avatar
                          key={w._id ?? w.fullname ?? i}
                          initials={w?.fullname?.slice(0, 2) ?? '?'}
                          size="sm"
                          index={i}
                          src={w?.profilePhoto?.url}
                        />
                      ))}
                      {assignedWorkers.length > 4 && (
                        <span className="text-[10px] text-muted-foreground ml-1">
                          +{assignedWorkers.length - 4}
                        </span>
                      )}
                    </div>
                  )}
                </Link>
              )
            })}
          </div>
        )}
      </div>

    </motion.div >
  )
}

export function Calendar() {
  const { searchQuery, handleFiltersChange } = useFilter()

  // Initialise the displayed date / view from the URL, falling back to today
  const startParam = searchQuery.get('start')
  // Explicit links (including a client's calendar shortcut) take precedence
  // over the saved preference. Reject unknown view values.
  const viewParam = searchQuery.get('view') || localStorage.getItem('calendarView')
  const view: ViewMode = viewParam === 'week' || viewParam === 'day' ? viewParam : 'month'
  const [currentDate, setCurrentDate] = useState(() => dayjs(startParam || undefined))

  const year = currentDate.year()
  const month = currentDate.month()

  // Query range depends on which view is active, so switching views (and
  // prev/next within a view) triggers a real refetch of the right window
  const rangeStart =
    view === 'month' ? currentDate.startOf('month')
      : view === 'week' ? currentDate.startOf('isoWeek')
        : currentDate.startOf('day')
  const rangeEnd =
    view === 'month' ? currentDate.endOf('month')
      : view === 'week' ? currentDate.endOf('isoWeek')
        : currentDate.endOf('day')
  const start = rangeStart.format('YYYY-MM-DD')
  const end = rangeEnd.format('YYYY-MM-DD')

  const { data, isLoading } = useQuery(calendarQuery({ start, end }))
  const jobs = useMemo(() => data?.jobs ?? [], [data])
  const clientId = searchQuery.get('clientId') ?? ''
  const workerId = searchQuery.get('workerId') ?? ''
  const siteId = searchQuery.get('siteId') ?? ''
  const recurringJobId = searchQuery.get('recurringJobId') ?? ''
  const linkedJobId = searchQuery.get('jobId')
  const entityFilters = useMemo<CalendarEntityFilters>(() => ({ clientId, workerId, siteId, recurringJobId }), [clientId, workerId, siteId, recurringJobId])
  const hasEntityFilters = !!(clientId || workerId || siteId || recurringJobId)
  const scopedJobs = useMemo(() => jobs.filter(job => matchesCalendarEntities(job, entityFilters)), [jobs, entityFilters])
  const [selectedDate, setSelectedDate] = useState<string | null>(() => {
    const todayKey = dayjs().format('YYYY-MM-DD')
    return todayKey >= start && todayKey <= end ? todayKey : currentDate.format('YYYY-MM-DD')
  })
  const [open, setOpen] = useState(false)
  const [resolution, setResolution] = useState<ConflictSelection | null>(null)
  const [selectedJobId, setSelectedJobId] = useState<string | null>(linkedJobId)
  const openResolution = (job: CreateJobForm, issue: JobIssue) => {
    const relatedJob = jobs.find(item => item._id === issue.relatedJobId)
    if (!relatedJob || !issue.workerId) return
    setOpen(false)
    setResolution({ job, relatedJob, issue })
  }
  // Must match the side detail panel's own breakpoint (`lg:block` below) —
  // otherwise there's a dead range where the drawer is suppressed here but
  // the panel isn't visible yet, and selecting a day shows nothing.
  const isDesktop = useMediaQuery({ minWidth: 1024 })

  useEffect(() => {
    handleFiltersChange({ start, end, view })
  }, [view, start, end])

  // Keep the detail panel within the visible range when moving to another
  // month/week/day or opening a calendar link for a historical period.
  useEffect(() => {
    setSelectedDate(previous =>
      view === 'day' || !previous || previous < start || previous > end
        ? currentDate.format('YYYY-MM-DD')
        : previous)
  }, [view, currentDate, start, end])

  // Compare in UTC — stored dates like 2026-08-09T23:00:00.000Z must land on the 9th,
  // not shift to the 10th via local-timezone conversion
  const getJobsForDate = useCallback(
    (dateStr: string) => scopedJobs.filter(j => jobDateStr(j) === dateStr),
    [scopedJobs],
  )
  // Status filters double as the colour key. Hidden statuses are remembered
  // per browser so e.g. "hide completed" sticks between visits.
  const [hiddenStatuses, setHiddenStatuses] = useState<Set<FilterStatus>>(() => {
    try {
      const saved = JSON.parse(localStorage.getItem(HIDDEN_KEY) ?? '[]')
      return new Set(Array.isArray(saved) ? saved : [])
    } catch {
      return new Set()
    }
  })
  const [onlyIssues, setOnlyIssues] = useState(false)
  const appliedFocusRef = useRef<string | null>(null)
  // A linked job should not disappear just because its status was hidden on
  // the previous calendar visit. Leave the persisted preference unchanged.
  useEffect(() => {
    if (!linkedJobId) { appliedFocusRef.current = null; return }
    if (appliedFocusRef.current === linkedJobId) return
    const target = jobs.find(job => job._id === linkedJobId)
    if (!target) return
    appliedFocusRef.current = linkedJobId
    setSelectedJobId(linkedJobId)
    setSelectedDate(jobDateStr(target))
    setHiddenStatuses(previous => {
      const status = target.status as FilterStatus
      if (!previous.has(status)) return previous
      const next = new Set(previous); next.delete(status); return next
    })
    if (!isDesktop) setOpen(true)
  }, [linkedJobId, jobs, isDesktop])
  const updateHidden = (next: Set<FilterStatus>) => {
    setHiddenStatuses(next)
    try { localStorage.setItem(HIDDEN_KEY, JSON.stringify([...next])) } catch { /* storage unavailable */ }
  }
  const toggleStatus = (status: FilterStatus) => {
    const next = new Set(hiddenStatuses)
    if (next.has(status)) next.delete(status)
    else next.add(status)
    updateHidden(next)
  }

  // Unassigned / understaffed / double-booked jobs in the visible range
  const issues = useMemo(() => findIssues(jobs), [jobs])

  const isVisible = useCallback(
    (job: CreateJobForm) =>
      !hiddenStatuses.has(job.status as FilterStatus) &&
      (!onlyIssues || (!!job._id && issues.has(job._id))),
    [hiddenStatuses, onlyIssues, issues],
  )
  const statusCounts = useMemo(() => {
    const counts = Object.fromEntries(STATUS_FILTERS.map(f => [f.status, 0])) as Record<FilterStatus, number>
    for (const j of scopedJobs) if (j.status && j.status in counts) counts[j.status as FilterStatus]++
    return counts
  }, [scopedJobs])
  const scopedIssueCount = useMemo(() => scopedJobs.filter(job => job._id && issues.has(job._id)).length, [scopedJobs, issues])
  const issueRows = useMemo<IssueRow[]>(
    () =>
      jobs
        .filter(j => j._id && issues.has(j._id))
        .sort((a, b) => jobDateStr(a).localeCompare(jobDateStr(b)) || jobSpan(a).s - jobSpan(b).s)
        .map(job => ({ job, issues: issues.get(job._id!)! })),
    [jobs, issues],
  )

  const getJobsForDay = (day: number) => getJobsForDate(toDateStr(year, month, day))

  const selectedJobs = (selectedDate ? getJobsForDate(selectedDate) : [])
    .filter(isVisible)
    .sort((a, b) => jobSpan(a).s - jobSpan(b).s)

  const days = getDaysInMonth(year, month)
  const firstDay = getFirstDayOfMonth(year, month)
  const weekStartKey = currentDate.startOf('isoWeek').format('YYYY-MM-DD')
  const weekDates = useMemo(
    () => Array.from({ length: 7 }).map((_, i) => dayjs(weekStartKey).add(i, 'day')),
    [weekStartKey],
  )
  const dayKey = currentDate.format('YYYY-MM-DD')
  const dayDates = useMemo(() => [dayjs(dayKey)], [dayKey])

  const navUnit = view

  const clearFocus = () => { setSelectedJobId(null); if (linkedJobId) handleFiltersChange({ jobId: null }) }
  const prev = () => { clearFocus(); setCurrentDate(d => d.subtract(1, navUnit)) }
  const next = () => { clearFocus(); setCurrentDate(d => d.add(1, navUnit)) }
  const goToday = () => {
    clearFocus()
    setCurrentDate(dayjs())
    setSelectedDate(dayjs().format('YYYY-MM-DD'))
  }

  const visibleSelectedJobId = selectedJobs.some(job => job._id === selectedJobId) ? selectedJobId : null
  const changeEntityFilter = (key: keyof CalendarEntityFilters, value: string) => {
    setSelectedJobId(null)
    handleFiltersChange({ [key]: value || null, jobId: null })
  }
  const clearEntityFilters = () => {
    setSelectedJobId(null)
    handleFiltersChange({ clientId: null, workerId: null, siteId: null, recurringJobId: null, jobId: null })
  }

  const selectDay = (dateStr: string) => {
    clearFocus()
    setSelectedDate(dateStr)
    setSelectedJobId(null)
    if (isDesktop) return
    setOpen(true)
  }

  // Clicking a job in the grid shows its day in the panel (drawer on mobile)
  // with that job highlighted; the panel card links through to the job page
  const selectJob = (dateStr: string, jobId: string) => {
    if (linkedJobId) handleFiltersChange({ jobId: null })
    setSelectedDate(dateStr)
    setSelectedJobId(jobId)
    if (isDesktop) return
    setOpen(true)
  }

  const openDay = () => {
    if (!selectedDate) return
    setCurrentDate(dayjs(selectedDate))
    handleFiltersChange({ view: 'day' })
    setOpen(false)
  }

  const today = dayjs()

  const headerTitle = (() => {
    if (view === 'month') return `${MONTHS[month]} ${year}`
    if (view === 'week') {
      const ws = currentDate.startOf('isoWeek')
      const we = currentDate.endOf('isoWeek')
      return ws.month() === we.month()
        ? `${ws.format('MMM D')} – ${we.format('D, YYYY')}`
        : `${ws.format('MMM D')} – ${we.format('MMM D, YYYY')}`
    }
    return currentDate.format('dddd, MMMM D, YYYY')
  })()
  const [hoverIndex, setHoverIndex] = useState<null | number>(null)

  return (
    <div className="px-2 sm:px-4 lg:p-6 animate-fade-in">
      <div className="flex items-start justify-between mb-6">
        <div>
          <h1 className="text-xl font-semibold text-foreground tracking-tight">Calendar</h1>
          <p className="text-sm text-muted-foreground mt-0.5">Visual overview of all scheduled jobs</p>
        </div>
        <div className="flex flex-wrap items-center justify-end gap-2">
          {(['Month', 'Week', 'Day'] as const).map(v => {
            const key = v.toLowerCase() as ViewMode
            return (
              <FilterButton
                name='view'
                show
                layoutId='calendar-filter-button'
                animateClassName='size-full! inset-0! bg-[var(--primary)]'
                value={key}
                key={v}
                onClick={() => {
                  //click on the view button should update the URL with the new view and also update the localStorage with the new view
                  localStorage.setItem('calendarView', key);
                  if (key !== 'month' && selectedDate) setCurrentDate(dayjs(selectedDate));
                }}
                className={`h-8  px-3.5 rounded-lg text-xs font-medium transition-colors ${key === view ? 'text-white' : 'text-muted-foreground hover:bg-muted'
                  }`}
              >
                {v}
              </FilterButton>
            )
          })}
        </div>
      </div>

      <div className="flex gap-5">
        {/* Calendar grid */}
        <motion.div
          initial={{
            opacity: 0.1,
            y: 100

          }}
          animate={{
            opacity: 1,
            y: 0
          }}
          transition={{
            opacity: {
              duration: 0.5
            },
            y: {
              duration: 0.3
            }
          }}
          key={view} className="flex-1 bg-card rounded-xl border border-[var(--border)] overflow-hidden ">
          {/* Date nav */}
          <div className="flex items-center justify-between gap-2 px-3 sm:px-5 py-4 border-b border-[var(--border)]">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={goToday}
                className="h-8 px-3 rounded-lg border border-[var(--border)] text-xs font-semibold text-foreground hover:bg-muted transition-colors"
              >
                Today
              </button>
              <button
                type="button"
                aria-label={`Previous ${view}`}
                onClick={prev}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:bg-muted transition-colors"
              >
                <ChevronLeft size={16} />
              </button>
            </div>
            <h2 className="text-sm font-semibold text-foreground">
              {headerTitle}
              {isLoading && <span className="ml-2 text-xs text-muted-foreground font-normal">loading…</span>}
            </h2>
            <button
              type="button"
              aria-label={`Next ${view}`}
              onClick={next}
              className="w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:bg-muted transition-colors"
            >
              <ChevronRight size={16} />
            </button>
          </div>

          <EntityFilterBar
            jobs={jobs}
            filters={entityFilters}
            onChange={changeEntityFilter}
            onClear={clearEntityFilters}
          />

          <StatusFilterBar
            counts={statusCounts}
            hidden={hiddenStatuses}
            onToggle={toggleStatus}
            issueCount={scopedIssueCount}
            onlyIssues={onlyIssues}
            onToggleIssues={() => setOnlyIssues(v => !v)}
            onReset={() => { updateHidden(new Set()); setOnlyIssues(false) }}
          />

          {view === 'month' && (
            <>
              {/* Day headers */}
              <div className="grid grid-cols-7 border-b border-[var(--border)]">
                {DAYS.map(d => (
                  <div
                    key={d}
                    className="py-2.5 text-center text-xs font-semibold text-muted-foreground uppercase tracking-wide"
                  >
                    {d}
                  </div>
                ))}
              </div>

              {/* Day cells */}
              <div className="grid grid-cols-7">
                {Array.from({ length: firstDay }).map((_, i) => (
                  <div key={`empty-${i}`} className="h-28 border-b border-r border-border" />
                ))}
                {Array.from({ length: days }).map((_, i) => {
                  const day = i + 1
                  const dateStr = toDateStr(year, month, day)
                  const dayJobs = getJobsForDay(day)
                    .filter(isVisible)
                    .sort((a, b) => jobSpan(a).s - jobSpan(b).s)
                  const dayHasIssue = dayJobs.some(j => j._id && issues.has(j._id))
                  const isToday =
                    day === today.date() && month === today.month() && year === today.year()
                  const isSelected = dateStr === selectedDate

                  return (
                    <AnimatedHeadLessUi
                      key={day}
                      animatedClassName='bg-black top-auto bottom-0 h-[2px]!'
                      index={i}
                      hoverIndex={hoverIndex}
                      setHoverIndex={setHoverIndex}
                      layoutId='calendar-headless-ui'
                    >

                      <div
                        key={day}
                        onClick={() => selectDay(dateStr)}
                        className={`h-28 border-b border-r border-border p-2 cursor-pointer transition-colors hover:bg-muted/60 ${isSelected ? 'bg-[var(--primary)]/10' : ''
                          }`}
                      >
                        <div className="flex items-center justify-end gap-1 mb-1">
                          {dayHasIssue && <AlertTriangle size={12} className="text-amber-600 mr-auto" aria-label="Needs attention" />}

                          <span
                            className={`w-7 h-7 rounded-full flex items-center justify-center text-xs font-semibold
                            ${isToday
                                ? 'bg-[var(--primary)] text-white'
                                : isSelected
                                  ? 'bg-[var(--primary)]/15 text-[var(--primary)]'
                                  : 'text-muted-foreground'
                              }`}
                          >
                            {day}
                          </span>
                        </div>
                        <div className="flex flex-col gap-0.5">
                          {dayJobs.slice(0, 2).map(job => (
                            <div
                              key={job._id}
                              title={`${job.startTime}–${job.endTime} ${job.title}`}
                              className={`${chipClass(job, !!job._id && issues.has(job._id))} rounded px-1.5 py-0.5`}
                            >
                              <p className="text-[10px] font-medium truncate">
                                <span className="tabular-nums opacity-80 mr-1">{job.startTime}</span>
                                {job.title?.split('—')[0].trim()}
                              </p>
                            </div>
                          ))}
                          {dayJobs.length > 2 && (
                            <p className="text-[10px] text-muted-foreground font-medium px-1">
                              +{dayJobs.length - 2} more
                            </p>
                          )}
                        </div>
                      </div>
                    </AnimatedHeadLessUi>
                  )
                })}
              </div>
            </>
          )}

          {(view === 'week' || view === 'day') && (
            <WeekTimeGrid
              dates={view === 'week' ? weekDates : dayDates}
              getJobsForDate={getJobsForDate}
              issues={issues}
              selectedDate={selectedDate}
              selectedJobId={visibleSelectedJobId}
              onSelectDay={selectDay}
              onSelectJob={selectJob}
              isVisible={isVisible}
            />
          )}
        </motion.div>

        {/* Day detail panel */}
        <div className="hidden lg:block w-80 shrink-0">
          <DisplayCalendar
            selectedDate={selectedDate}
            selectedJobs={selectedJobs}
            issueRows={issueRows}
            onResolve={openResolution}
            companyWide={hasEntityFilters}
            issues={issues}
            selectedJobId={visibleSelectedJobId}
            onOpenDay={view === 'day' ? undefined : openDay}
          />
        </div>
      </div>

      {/* Mobile drawer */}
      <Drawer open={open} onOpenChange={setOpen}>
        <DrawerTrigger asChild className="hidden">
          <Button variant="outline">Open</Button>
        </DrawerTrigger>
        <DrawerContent>
          <DrawerHeader className="text-left">

            <DrawerDescription />
          </DrawerHeader>
          <div className="px-4">
            <DisplayCalendar
              selectedDate={selectedDate}
              selectedJobs={selectedJobs}
              issueRows={issueRows}
            onResolve={openResolution}
              companyWide={hasEntityFilters}
              issues={issues}
              selectedJobId={visibleSelectedJobId}
              onOpenDay={view === 'day' ? undefined : openDay}
            />
          </div>
          <DrawerFooter className="pt-2">
            <DrawerClose asChild>
              <Button variant="outline">Close</Button>
            </DrawerClose>
          </DrawerFooter>
        </DrawerContent>
      </Drawer>
      {resolution && <ConflictResolutionSheet key={`${resolution.job._id}-${resolution.issue.relatedJobId}-${resolution.issue.workerId}`} selection={resolution} onClose={() => setResolution(null)} returnTo={`/calendar?${searchQuery.toString()}`} />}
    </div>
  )
}