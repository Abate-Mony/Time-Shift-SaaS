import { Avatar, Input } from "@/components/ui"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { addJobWorkers } from "@/utils/api-request-functions"
import type { CreateJobForm } from "@/utils/types"
import { useMutation, useQuery } from "@tanstack/react-query"
import { Check, Loader2, Search, Users, Sparkles } from "lucide-react"
import { useState } from "react"
import { jobWorkforceQuery, moneyLabel, type PlanningWorker } from "@/utils/workforcePlanning"
import { PlanningHours } from "@/components/PlanningHours"

type AssignedWorker = CreateJobForm["workers"][number]

export default function AssignWorkersModal({ jobId, assignedWorkers, open, onOpenChange }: {
    jobId: string; assignedWorkers: AssignedWorker[]; open: boolean; onOpenChange: (open: boolean) => void
}) {
    const [search, setSearch] = useState("")
    const [selected, setSelected] = useState<string[]>([])
    const [automatic, setAutomatic] = useState(false)
    const { data: plan, isPending, isError, refetch, isFetching } = useQuery({ ...jobWorkforceQuery(jobId), enabled: open })
    const existing = new Set(assignedWorkers.filter(w => !["declined", "cancelled"].includes(w.status ?? "")).map(w => w.email))
    const isAssigned = (w: PlanningWorker) => w.assigned || existing.has(w.email)
    const all = plan?.workers ?? []
    const visibleWorkers = all.filter(w => `${w.fullname} ${w.email}`.toLowerCase().includes(search.trim().toLowerCase()))
    const chosen = all.filter(w => selected.includes(w.workerId) && !isAssigned(w))
    const suggested = all.filter(w => plan?.suggestedWorkerIds.includes(w.workerId) && !isAssigned(w))
    const warning = chosen.some(w => w.conflict || w.availability === "partial" || w.availability === "unavailable" || w.weeks.some(week => week.overTarget))
    const reset = () => { setSelected([]); setSearch(""); setAutomatic(false) }
    const close = (next: boolean) => { if (!next) reset(); onOpenChange(next) }
    const toggle = (w: PlanningWorker) => {
        if (isAssigned(w)) return
        setAutomatic(false)
        setSelected(ids => ids.includes(w.workerId) ? ids.filter(id => id !== w.workerId) : [...ids, w.workerId])
    }
    const allocation = useMutation({
        mutationFn: () => addJobWorkers(jobId, chosen.map(w => ({email: w.email})), automatic),
        onSuccess: ok => {
            if (ok) close(false)
            else { if (automatic) setSelected([]); setAutomatic(false); void refetch() }
        },
    })
    return <Dialog open={open} onOpenChange={close}>
        <DialogContent className="max-w-lg flex flex-col gap-4">
            <DialogHeader><DialogTitle>Add workers</DialogTitle></DialogHeader>
            {plan && <div className="flex flex-wrap items-center gap-2 rounded-lg border border-border bg-muted/30 p-3">
                <div className="flex-1 min-w-0">
                    <p className="text-sm font-semibold">{plan.openSlots} open {plan.openSlots === 1 ? "slot" : "slots"}</p>
                    <p className="text-xs text-muted-foreground">{suggested.length} suitable for auto-fill{plan.estimatedShiftCost != null ? ` · ${moneyLabel(plan.estimatedShiftCost, plan.currency)} estimated per worker` : ""}</p>
                </div>
                <Button type="button" variant="outline" size="sm" disabled={!suggested.length || isFetching || allocation.isPending} onClick={() => {
                    setSelected(suggested.map(w => w.workerId)); setAutomatic(true)
                }}><Sparkles size={14}/> Auto-fill open slots</Button>
            </div>}
            {automatic && <p className="text-xs text-muted-foreground">Recommended workers selected. Review and confirm below; normal assignment and auto-accept settings still apply.</p>}
            {plan && !suggested.length && plan.openSlots > 0 && <p className="text-xs text-muted-foreground">Auto-fill requires explicit availability, no overlapping shifts and enough target hours. You can still select workers manually.</p>}
            <div className="relative">
                <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground"/>
                <Input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search workers..." className="pl-9 h-9"/>
            </div>
            <div className="max-h-[45vh] overflow-y-auto border border-border rounded-xl">
                {isPending ? <div className="py-10 flex justify-center"><Loader2 size={18} className="animate-spin"/></div>
                : isError || !plan?.workers ? <div className="py-6 text-center space-y-2"><p className="text-sm text-muted-foreground">Could not load worker planning.</p><Button size="sm" variant="outline" onClick={() => refetch()}>Retry</Button></div>
                : !visibleWorkers.length ? <div className="py-10 text-center text-xs text-muted-foreground"><Users size={18} className="mx-auto mb-2"/>No workers found</div>
                : visibleWorkers.map((w,i) => {
                    const assigned = isAssigned(w)
                    const checked = selected.includes(w.workerId) || assigned
                    return <button type="button" key={w.workerId} disabled={assigned || allocation.isPending} onClick={() => toggle(w)}
                        className={cn("w-full flex items-start gap-3 px-4 py-3 text-left border-b border-border last:border-0", assigned ? "opacity-60 cursor-not-allowed" : "hover:bg-muted", checked && !assigned && "bg-blue-50/40")}>
                        <Avatar initials={w.fullname.slice(0,2)} size="sm" index={i} src={w.profilePhoto?.url}/>
                        <div className="flex-1 min-w-0">
                            <div className="flex flex-wrap items-center gap-1.5">
                                <p className="text-sm font-medium">{w.fullname}</p>
                                {assigned ? <span className="text-[10px] text-muted-foreground">Already assigned</span>
                                : plan.suggestedWorkerIds.includes(w.workerId) && <span className="rounded-full bg-emerald-100 text-emerald-800 px-1.5 py-0.5 text-[10px] font-semibold">Recommended</span>}
                            </div>
                            <PlanningHours worker={w}/>
                        </div>
                        <div className={cn("w-5 h-5 rounded-full border-2 flex items-center justify-center shrink-0 mt-0.5", checked ? "bg-primary border-primary" : "border-slate-300")}>{checked && <Check size={11} className="text-white"/>}</div>
                    </button>
                })}
            </div>
            {warning && <p className="rounded-lg bg-amber-50 p-2 text-xs text-amber-800">Some selections exceed the weekly target or have scheduling/availability warnings. Review them before confirming.</p>}
            <DialogFooter>
                <Button className="w-full" disabled={!chosen.length || allocation.isPending || isFetching} onClick={() => allocation.mutate()}>
                    {allocation.isPending ? <Loader2 size={14} className="animate-spin"/> : <Check size={14}/>}
                    {chosen.length ? `Confirm ${chosen.length} worker${chosen.length === 1 ? "" : "s"}` : "Select workers to add"}
                </Button>
            </DialogFooter>
        </DialogContent>
    </Dialog>
}
