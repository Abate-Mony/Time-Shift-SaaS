import dayjs from 'dayjs'
import { useQuery } from '@tanstack/react-query'
import { Download, TriangleAlert } from 'lucide-react'
import { Card, Avatar } from '@/components/ui'
import { Button } from '@/components/ui/button'
import { Skeleton } from '@/components/ui/skeleton'
import { TableSkeleton } from '@/components/ui/skeleton-parts'
import { useReportsContext } from '@/layouts/ReportLayout'
import { reportsPayrollQuery } from '@/utils/reports'
import { Link, useSearchParams } from 'react-router'
import { moneyLabel, hoursLabel } from '@/utils/workforcePlanning'

function ReportsPayrollSkeleton() {
  return (
    <div className="flex flex-col gap-4">
      <div className="bg-muted/60 border border-border rounded-xl px-4 py-3 flex items-center gap-3">
        <Skeleton className="w-8 h-8 rounded-full shrink-0" />
        <div className="flex flex-col gap-1.5">
          <Skeleton className="h-3.5 w-48" />
          <Skeleton className="h-3 w-32" />
        </div>
        <Skeleton className="h-8 w-36 rounded-lg ml-auto" />
      </div>
      <Card>
        <TableSkeleton rows={6} columns={5} />
      </Card>
    </div>
  )
}

export function ReportsPayrollPage() {
  const { dateRange } = useReportsContext()
  const [params, setParams] = useSearchParams()
  const workerId = params.get("workerId")
  const monthLabel = dayjs(dateRange.start).format('MMMM YYYY')
  const { data, isPending, isError } = useQuery(reportsPayrollQuery(dateRange))

  if (isPending) return <ReportsPayrollSkeleton />
  if (isError) return <p className="text-sm text-red-500">Failed to load the payroll report.</p>

  const workers = workerId ? data.workers.filter(w => w.workerId === workerId) : data.workers
  const totalPayout = workerId ? workers.reduce((sum, worker) => sum + worker.totalPay, 0) : data.totalPayout
  const comparison = data.labourCost
  const pending = comparison?.pendingOvertimeCount ?? 0
  const money = (value: number) => moneyLabel(value, data.currency ?? "GBP")
  const exportPayroll = () => {
    if (pending && !window.confirm(`${pending} overtime reviews are still pending for this period. Export provisional payroll anyway?`)) return
    const rows = [["Worker", "Email", "Payable hours", "Regular rate", "Approved overtime hours", "Total pay", "Currency"],
      ...workers.map(w => [w.fullname, w.email, String(w.hours), String(w.rate), String(w.overtimeHours), String(w.totalPay), data.currency ?? "GBP"])]
    const csv = rows.map(r => r.map(c => '"' + (/^[=+@-]/.test(c) ? "'" + c : c).replace(/"/g, '""') + '"').join(",")).join("\n")
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8;" }))
    const a = document.createElement("a"); a.href = url; a.download = `payroll-${workerId ? "worker-" : ""}${dateRange.start}-${pending ? "provisional" : "report"}.csv`; a.click(); URL.revokeObjectURL(url)
  }
  return (
    <div className="flex flex-col gap-4">
      {workerId && <div className="flex items-center justify-between rounded-lg border border-border p-3 text-xs"><span>Payroll for {workers[0]?.fullname ?? 'selected worker'} · company-wide overtime warning still applies</span><button onClick={() => setParams(previous => { const next = new URLSearchParams(previous); next.delete('workerId'); return next })} className="text-primary font-semibold hover:underline">Clear worker filter</button></div>}
      {pending > 0 && <div className="rounded-xl border border-amber-200 bg-amber-50 p-4 flex flex-wrap items-center gap-3 text-amber-900">
        <TriangleAlert size={19} className="shrink-0"/>
        <div className="flex-1"><p className="text-sm font-semibold">{pending} unresolved overtime {pending === 1 ? "review" : "reviews"} in this period</p><p className="text-xs">Payroll is provisional until these shifts are reviewed.</p></div>
        <Link to="/approvals?tab=overtime" className="text-sm font-semibold underline underline-offset-2">Review overtime</Link>
      </div>}
      {comparison && !workerId && <Card className="p-4 sm:p-5 space-y-3">
        <div><h2 className="text-base font-semibold">Scheduled vs recorded labour cost</h2><p className="text-xs text-muted-foreground">Scheduled estimates cover assigned workers, including pending assignments. Variance compares completed shifts only; excludes employer taxes and overheads.</p></div>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          {[
            ["Scheduled cost", money(comparison.plannedCost), `${hoursLabel(comparison.scheduledHours)} scheduled`],
            ["Completed shift budget", money(comparison.plannedCompletedCost), `${hoursLabel(comparison.completedScheduledHours)} scheduled`],
            ["Recorded payroll cost", money(comparison.payableCost), `${hoursLabel(comparison.workedHours)} clocked`],
            ["Cost variance", `${comparison.variance > 0 ? "+" : ""}${money(comparison.variance)}`, comparison.variance > 0 ? "Above budget" : comparison.variance < 0 ? "Below budget" : "On budget"],
          ].map(([label,value,sub]) => <div key={label} className="rounded-lg border border-border p-3">
            <p className="text-xs text-muted-foreground">{label}</p><p className="text-lg font-semibold tabular-nums mt-1">{value}</p><p className="text-xs text-muted-foreground">{sub}</p>
          </div>)}
        </div>
      </Card>}
      <div className="bg-blue-50 border border-blue-200 rounded-xl px-4 py-3 flex items-center gap-3">
        <div className="w-8 h-8 rounded-full bg-blue-100 flex items-center justify-center">
          <Download size={14} className="text-blue-600" />
        </div>
        <div>
          <p className="text-sm font-semibold text-blue-900">{pending ? "Provisional payroll" : "Payroll report"} for {monthLabel}</p>
          <p className="text-xs text-blue-700">{workers.length} workers · Total payout: {money(totalPayout)}</p>
        </div>
        <Button size="sm" className="ml-auto" disabled={!workers.length} onClick={exportPayroll}>Download Payroll</Button>
      </div>

      <Card>
        <div className="grid grid-cols-[2fr_1fr_1fr_1fr_1fr] gap-4 px-5 py-3 border-b border-[var(--border)] bg-muted/60">
          {['Worker', 'Hours', 'Rate /hr', 'Overtime', 'Total Pay'].map((h, i) => (
            <p key={i} className="text-xs font-semibold text-muted-foreground uppercase tracking-wide">{h}</p>
          ))}
        </div>
        {workers.length === 0 ? (
          <p className="px-5 py-8 text-sm text-muted-foreground text-center">No completed, paid shifts in {monthLabel}.</p>
        ) : (
          workers.map((w, i) => (
            <div key={w.workerId} className="grid grid-cols-[2fr_1fr_1fr_1fr_1fr] gap-4 px-5 py-3.5 border-b border-[var(--border)] items-center hover:bg-muted/50 transition-colors">
              <div className="flex items-center gap-3">
                <Avatar initials={w.fullname.split(' ').map(n => n[0]).slice(0, 2).join('')} size="sm" index={i} src={w.profilePhoto?.url} />
                <div>
                  <p className="text-sm font-medium text-foreground">{w.fullname}</p>
                  <p className="text-xs text-muted-foreground">{w.email}</p>
                </div>
              </div>
              <p className="text-sm text-foreground font-mono">{w.hours}h</p>
              <p className="text-sm text-foreground font-mono">{money(w.rate)}/hr</p>
              <p className="text-sm text-foreground font-mono">{w.overtimeHours}h</p>
              <p className="text-sm font-semibold text-foreground">{money(w.totalPay)}</p>
            </div>
          ))
        )}
        <div className="grid grid-cols-[2fr_1fr_1fr_1fr_1fr] gap-4 px-5 py-4 bg-muted/60">
          <p className="text-sm font-semibold text-foreground col-span-4">Total Payroll</p>
          <p className="text-base font-bold text-foreground">{money(totalPayout)}</p>
        </div>
      </Card>
    </div>
  )
}
