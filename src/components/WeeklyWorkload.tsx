import { useState } from "react"
import { useQuery } from "@tanstack/react-query"
import dayjs from "dayjs"
import { ChevronLeft, ChevronRight, Search } from "lucide-react"
import { Link } from "react-router"
import { Card, Avatar } from "@/components/ui"
import { Button } from "@/components/ui/button"
import { weeklyWorkloadQuery, hoursLabel } from "@/utils/workforcePlanning"
import { WorkloadBar } from "@/components/PlanningHours"

export default function WeeklyWorkload() {
  const [week, setWeek] = useState<string>()
  const [filter, setFilter] = useState<"all"|"over"|"under"|"none">("all")
  const [search, setSearch] = useState("")
  const { data, isPending, isError, refetch } = useQuery(weeklyWorkloadQuery(week))
  const rows = data?.workers ?? []
  const totals = rows.reduce((acc,w) => {
    const load = w.weeks[0]
    if (!load) return acc
    acc.scheduled += load.scheduledHours
    acc.confirmed += load.confirmedHours
    acc.pending += load.pendingHours
    acc.target += load.targetHours
    if (load.targetHours > 0) acc.targetedScheduled += load.scheduledHours
    if(load.overTarget) acc.over++
    return acc
  }, {scheduled:0, confirmed:0, pending:0, target:0, targetedScheduled:0, over:0})
  const visible = rows.filter(w => {
    const load = w.weeks[0]
    return w.fullname.toLowerCase().includes(search.toLowerCase()) && (filter === "all" || (filter === "over" && load.overTarget)
      || (filter === "under" && load.targetHours > 0 && load.scheduledHours < load.targetHours) || (filter === "none" && load.targetHours === 0))
  })
  const shift = (weeks: number) => { if (data) setWeek(dayjs(data.weekStart).add(weeks*7,"day").format("YYYY-MM-DD")) }
  return <Card className="mb-5 p-4 sm:p-5 space-y-4">
    <div className="flex flex-wrap justify-between items-center gap-3">
      <div><h2 className="font-semibold text-foreground">Weekly workload</h2><p className="text-xs text-muted-foreground">Published shifts, including pending invitations and claims · {data?.timezone ?? ""}</p></div>
      <div className="flex items-center gap-1">
        <Button size="sm" variant="outline" disabled={!data} aria-label="Previous week" onClick={() => shift(-1)}><ChevronLeft size={14}/></Button>
        <span className="px-1 text-xs font-medium">{data ? `${dayjs(data.weekStart).format("D MMM")} – ${dayjs(data.weekEnd).subtract(1,"day").format("D MMM YYYY")}` : "This week"}</span>
        <Button size="sm" variant="outline" disabled={!data} aria-label="Next week" onClick={() => shift(1)}><ChevronRight size={14}/></Button>
        <Button size="sm" variant="ghost" onClick={() => setWeek(undefined)}>Today</Button>
      </div>
    </div>
    {isPending ? <p className="text-sm text-muted-foreground py-5">Loading workload…</p>
    : isError ? <div className="flex gap-2 items-center"><p className="text-sm text-muted-foreground">Could not load workload.</p><Button size="sm" variant="outline" onClick={() => refetch()}>Retry</Button></div>
    : <>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-2">
        {[
          ["Weekly targets",hoursLabel(totals.target)],
          ["Confirmed",hoursLabel(totals.confirmed)],
          ["Pending",hoursLabel(totals.pending)],
          ["Target utilisation",totals.target > 0 ? `${Math.round(totals.targetedScheduled/totals.target*100)}%` : "—"]
        ].map(([label,value]) => <div key={label} className="p-3 rounded-lg border border-border bg-muted/20"><p className="text-xs text-muted-foreground">{label}</p><p className="text-xl font-semibold tabular-nums mt-1">{value}</p></div>)}
      </div>
      <div className="flex flex-wrap gap-2 justify-between items-center">
        <div className="relative"><Search size={14} className="absolute left-2.5 top-2.5 text-muted-foreground"/><input aria-label="Search workload workers" value={search} onChange={e => setSearch(e.target.value)} placeholder="Search workers" className="h-9 pl-8 pr-3 border border-border rounded-lg bg-card text-sm"/></div>
        <select aria-label="Filter workload" className="h-9 px-3 rounded-lg border border-border bg-card text-sm" value={filter} onChange={e => setFilter(e.target.value as typeof filter)}>
          <option value="all">All workers ({rows.length})</option><option value="over">Over target ({totals.over})</option><option value="under">Below target</option><option value="none">No target</option>
        </select>
      </div>
      <div className="max-h-80 overflow-auto border border-border rounded-lg divide-y divide-border">
        {!visible.length && <p className="py-6 text-center text-sm text-muted-foreground">No matching workers.</p>}
        {visible.map((w,i) => <div key={w.workerId} className="grid grid-cols-[minmax(115px,1fr)_minmax(140px,1.2fr)] gap-3 px-3 py-3 items-center">
          <Link to={`/workers/${w.workerId}/worker-profile`} className="flex gap-2 items-center min-w-0 hover:underline"><Avatar initials={w.fullname.slice(0,2)} size="sm" index={i} src={w.profilePhoto?.url}/><span className="text-sm font-medium truncate">{w.fullname}</span></Link>
          <div className="min-w-0"><WorkloadBar week={w.weeks[0]}/><p className="mt-1 text-[10px] text-muted-foreground">{hoursLabel(w.weeks[0].confirmedHours)} confirmed · {hoursLabel(w.weeks[0].pendingHours)} pending</p></div>
        </div>)}
      </div>
    </>}
  </Card>
}
