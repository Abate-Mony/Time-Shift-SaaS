import { useState } from 'react'
import { Outlet, useOutletContext, useSearchParams } from 'react-router'
import dayjs from 'dayjs'
import { Download, FileText, Lock } from 'lucide-react'
import { Button } from '@/components/ui/button'
import CustomNavLink from '@/components/ui/link'
import { useCompanyPlan } from '@/hooks/useCompanyPlan'
import { Scrollable } from '@/components/ui/scrollable'

export interface DateRange {
  start: string
  end: string
}

// Placeholder until a real "reports summary" endpoint exists — shape is a
// guess at what several report pages might all want (e.g. total hours,
// jobs completed), not a contract anything currently relies on. Each report
// page already fetches its own real data from /reports/* individually
// (see utils/reports.ts); this would only matter if a shared summary ever
// got pulled up into this layout instead.
export interface ReportsSummary {
  totalHours?: number
  jobsCompleted?: number
  activeWorkers?: number
}

export interface ReportsOutletContext {
  dateRange: DateRange
  setDateRange: React.Dispatch<React.SetStateAction<DateRange>>
  // Intentionally always undefined/false for now — there's no shared
  // summary endpoint yet. Wiring one in later only means filling these in
  // here; child pages that already destructure them need no changes.
  sharedSummary?: ReportsSummary
  isSummaryLoading: boolean
}

// Last 6 months, current month first — was a hardcoded July/June/May 2025
// list left over from when this page read from mockData, so it silently
// pointed at an empty window (and every stat showed 0) the moment "now"
// moved past July 2025.
const MONTH_OPTIONS = Array.from({ length: 6 }, (_, i) => {
  const m = dayjs().subtract(i, 'month')
  return { label: m.format('MMMM YYYY'), month: m.format('YYYY-MM') }
})

const monthToRange = (month: string): DateRange => ({
  start: dayjs(month, 'YYYY-MM').startOf('month').format('YYYY-MM-DD'),
  end: dayjs(month, 'YYYY-MM').endOf('month').format('YYYY-MM-DD'),
})

// Monday-start weeks, the same as the dashboard's "Hours This Week".
const mondayOf = (d: dayjs.Dayjs) => d.subtract((d.day() + 6) % 7, 'day').startOf('day')
const weekToRange = (weeksAgo: number): DateRange => {
  const start = mondayOf(dayjs()).subtract(weeksAgo, 'week')
  return { start: start.format('YYYY-MM-DD'), end: start.add(6, 'day').format('YYYY-MM-DD') }
}

// Everything the period picker offers. `value` also works in the URL as
// ?period=… — the dashboard's Hours This Week card links to
// /reports/timesheets?period=this-week.
const PERIOD_OPTIONS: { value: string; label: string; range: () => DateRange }[] = [
  { value: 'this-week', label: 'This week', range: () => weekToRange(0) },
  { value: 'last-week', label: 'Last week', range: () => weekToRange(1) },
  ...MONTH_OPTIONS.map(m => ({ value: m.month, label: m.label, range: () => monthToRange(m.month) })),
]
const DEFAULT_PERIOD = MONTH_OPTIONS[0].month

const NAV_LINKS = [
  { to: '/reports', label: 'Overview', end: true },
  { to: '/reports/payroll', label: 'Payroll' },
  { to: '/reports/timesheets', label: 'Timesheets' },
  { to: '/reports/aging', label: 'Aging' },
  // Locked below Professional — see the "advancedReports" gate.
  { to: '/reports/performance', label: 'Performance', gated: true },
  { to: '/reports/profitability', label: 'Profitability', gated: true },
]

export default function ReportLayout() {
  const [searchParams, setSearchParams] = useSearchParams()
  const [dateRange, setDateRange] = useState<DateRange>(() =>
    (PERIOD_OPTIONS.find(p => p.value === searchParams.get('period')) ?? PERIOD_OPTIONS.find(p => p.value === DEFAULT_PERIOD)!).range()
  )
  const choosePeriod = (value: string) => {
    const option = PERIOD_OPTIONS.find(p => p.value === value)
    if (!option) return
    setDateRange(option.range())
    const next = new URLSearchParams(searchParams)
    next.set('period', value)
    setSearchParams(next, { replace: true })
  }
  const { hasFeature } = useCompanyPlan()
  const canViewAdvancedReports = hasFeature('advancedReports')

  const selectedPeriod =
    PERIOD_OPTIONS.find(p => { const r = p.range(); return r.start === dateRange.start && r.end === dateRange.end })?.value
    ?? DEFAULT_PERIOD

  const context: ReportsOutletContext = {
    dateRange,
    setDateRange,
    sharedSummary: undefined,
    isSummaryLoading: false,
  }

  return (
    <div className="p-6 animate-fade-in">
      <div className="flex items-start justify-between mb-6 flex-wrap gap-3">
        <div>
          <h1 className="text-xl font-semibold text-foreground tracking-tight">Reports</h1>
          <p className="text-sm text-muted-foreground mt-0.5">Workforce analytics and payroll data</p>
        </div>
        <div className="flex gap-2">
          <Button variant="outline" size="sm">
            <Download size={13} /> Export CSV
          </Button>
          <Button variant="outline" size="sm">
            <FileText size={13} /> Export PDF
          </Button>
          <select
            value={selectedPeriod}
            onChange={e => choosePeriod(e.target.value)}
            className="h-9 px-3 border border-[var(--border)] rounded-lg text-sm text-muted-foreground bg-card focus:outline-none appearance-none cursor-pointer"
          >
            {PERIOD_OPTIONS.map(p => (
              <option key={p.value} value={p.value}>{p.label}</option>
            ))}
          </select>
        </div>
      </div>

      <Scrollable direction='row' className="flex items-center gap-1.5 border-b border-[var(--border)]">
        {NAV_LINKS.map(link => (
          link.gated && !canViewAdvancedReports ? (
            // Not a real link — clicking would just land on a locked page
            // (the page itself also checks the plan). The backend rejects
            // /reports/performance & /profitability independently either way.
            <span
              key={link.to}
              title="Upgrade your plan to unlock this"
              className="w-fit px-4 py-2.5 text-sm font-medium text-slate-300 cursor-not-allowed flex items-center gap-1.5"
            >
              {link.label} <Lock size={11} />
            </span>
          ) : (
            <CustomNavLink
              key={link.to}
              to={link.to}
              end={link.end}
              layoutId="report-layout-tabs"
              animateClassName="inset-x-0 bottom-0 h-0.5 bg-[var(--primary)]"
              show
              className="w-fit! px-4 py-2.5 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
              selectedClassName="text-[var(--primary)]! font-semibold"
            >
              {link.label}
            </CustomNavLink>
          )
        ))}
      </Scrollable>

      <div className="mt-6">
        <Outlet context={context} />
      </div>
    </div>
  )
}

export function useReportsContext() {
  return useOutletContext<ReportsOutletContext>()
}
