import dayjs from "dayjs"
import { cn } from "@/lib/utils"
import { hoursLabel, type PlanningWorker, type WeekLoad } from "@/utils/workforcePlanning"

export function WorkloadBar({ week, projected = false }: { week: WeekLoad; projected?: boolean }) {
  const total = projected ? week.projectedHours : week.scheduledHours
  if (!week.targetHours) return <span className="text-xs text-muted-foreground">{hoursLabel(total)} · No target</span>
  return <div className="min-w-0 space-y-1">
    <div className="flex flex-wrap items-center justify-between gap-x-2 text-[11px]">
      <span className="font-medium text-foreground">{hoursLabel(total)} / {hoursLabel(week.targetHours)}</span>
      {total > week.targetHours ? <span className="font-semibold text-amber-700">+{hoursLabel(total-week.targetHours)} over target</span>
        : <span className="text-muted-foreground">{hoursLabel(week.targetHours-total)} remaining</span>}
    </div>
    <div className="h-1.5 bg-muted rounded-full overflow-hidden" role="progressbar" aria-label="Weekly scheduled hours target" aria-valuemin={0} aria-valuemax={week.targetHours} aria-valuenow={Math.min(total,week.targetHours)}>
      <div className={cn("h-full rounded-full", total > week.targetHours ? "bg-amber-500" : "bg-primary")} style={{width:`${Math.min(100,total/week.targetHours*100)}%`}}/>
    </div>
  </div>
}
export function PlanningHours({ worker }: { worker: PlanningWorker }) {
  return <div className="mt-2 space-y-1.5">
    {worker.weeks.map(week => <div key={week.weekStart}>
      {worker.weeks.length > 1 && <p className="text-[10px] text-muted-foreground">Week of {dayjs(week.weekStart).format("D MMM")}</p>}
      <WorkloadBar week={week} projected={week.addedHours > 0}/>
      <p className="mt-0.5 text-[10px] text-muted-foreground">
        {hoursLabel(week.confirmedHours)} confirmed · {hoursLabel(week.pendingHours)} pending
        {week.addedHours > 0 && ` · +${hoursLabel(week.addedHours)} proposed`}
      </p>
    </div>)}
    <div className="flex flex-wrap gap-1 text-[10px]">
      {worker.conflict && <span className="rounded-md bg-red-100 text-red-800 px-1.5 py-0.5 font-semibold">Overlapping shift</span>}
      {worker.availability !== "available" && <span title={worker.availabilityReason ?? undefined} className="rounded-md bg-amber-100 text-amber-800 px-1.5 py-0.5">
        {worker.availability === "unset" ? "Availability not set" : worker.availability === "partial" ? "Partly available" : "Unavailable"}
      </span>}
      {worker.familiarSite && <span className="rounded-md bg-emerald-100 text-emerald-800 px-1.5 py-0.5">Worked at this site</span>}
    </div>
  </div>
}
