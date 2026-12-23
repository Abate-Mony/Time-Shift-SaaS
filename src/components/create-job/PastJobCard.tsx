// "You've done a job here before" — shown in step 1 under Client and
// Location once both are chosen. Asks before filling anything in: nothing
// changes until the manager clicks "Use these details". Never on a timer.
import { useState } from "react"
import { Check, History, Undo2 } from "lucide-react"
import dayjs from "dayjs"
import { cn } from "@/lib/utils"
import { useCreateJob } from "./CreateJobContext"
import type { PastJob } from "@/utils/pastJobs"

const gbp = (n: number) => `£${n.toFixed(2).replace(/\.00$/, "")}`

function summary(p: PastJob) {
    const charge = p.chargeType === "fixed"
        ? (p.chargeAmount ? `${gbp(p.chargeAmount)} fixed charge` : null)
        : (p.chargeRate ? `${gbp(p.chargeRate)}/hr charge` : null)
    const pay = p.payRate ? `${gbp(p.payRate)}/hr pay` : null
    const who = p.workers.length ? p.workers.map(w => w.fullname).join(", ") : null
    return [`${p.startTime}–${p.endTime}`, pay, charge, who].filter(Boolean).join(" · ")
}

export function PastJobCard() {
    const { pastJobs, pastJobsOffered, pastFill, applyPastJob, undoPastJob, pastDismissed, dismissPastJobs, reopenPastJobs } = useCreateJob()
    const [pickedId, setPickedId] = useState<string | null>(null)

    // Filled in: a quiet confirmation with Undo, until they leave step 1.
    if (pastFill) {
        return (
            <div className="mt-4 flex items-start gap-2.5 rounded-xl border border-emerald-200 bg-emerald-50 px-3.5 py-3 text-sm">
                <Check size={15} className="text-emerald-600 mt-0.5 shrink-0" />
                <div className="flex-1 min-w-0">
                    <p className="text-emerald-900">
                        <span className="font-semibold">Filled in from {pastFill.title}</span> ({dayjs(pastFill.lastDate).format("ddd D MMM")}).
                    </p>
                    <p className="text-xs text-emerald-800/80 mt-0.5">Filled fields are highlighted in blue until you change them.</p>
                </div>
                <button type="button" onClick={undoPastJob} className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-800 hover:underline shrink-0">
                    <Undo2 size={12} /> Undo
                </button>
            </div>
        )
    }

    if (!pastJobsOffered) return null

    // "No thanks": leave a small way back in.
    if (pastDismissed) {
        return (
            <button type="button" onClick={reopenPastJobs} className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-blue-700 hover:underline">
                <History size={12} /> Use details from a past job here
            </button>
        )
    }

    const single = pastJobs.length === 1
    const picked = pastJobs.find(p => p.jobId === pickedId) ?? pastJobs[0]

    return (
        <div className="mt-4 rounded-xl border border-blue-200 bg-blue-50/60 p-4" role="region" aria-label="Past jobs here">
            <p className="flex items-center gap-2 text-sm font-semibold text-blue-950">
                <History size={14} className="text-blue-600" />
                {single ? "You've done a job here before" : "Start from a past job here?"}
            </p>

            {single ? (
                <div className="mt-2 text-sm">
                    <p className="font-semibold text-foreground">
                        {picked.title} <span className="font-normal text-muted-foreground">· last on {dayjs(picked.lastDate).format("ddd D MMM")}</span>
                    </p>
                    <p className="text-xs text-muted-foreground mt-0.5">{summary(picked)}</p>
                </div>
            ) : (
                <div className="mt-2 flex flex-col gap-2" role="radiogroup">
                    {pastJobs.map(p => {
                        const on = p.jobId === picked.jobId
                        return (
                            <button
                                key={p.jobId}
                                type="button"
                                role="radio"
                                aria-checked={on}
                                onClick={() => setPickedId(p.jobId)}
                                className={cn(
                                    "flex items-start gap-2.5 rounded-lg border bg-card px-3 py-2.5 text-left transition-all",
                                    on ? "border-[var(--primary)] ring-2 ring-blue-100" : "border-blue-100 hover:border-blue-300"
                                )}
                            >
                                <span className={cn("mt-0.5 w-4 h-4 rounded-full shrink-0 border-2", on ? "border-[5px] border-[var(--primary)]" : "border-slate-300")} />
                                <span className="min-w-0">
                                    <span className="block text-sm font-semibold text-foreground">
                                        {p.title} <span className="font-normal text-muted-foreground">· {p.count} time{p.count === 1 ? "" : "s"} · last {dayjs(p.lastDate).format("ddd D MMM")}</span>
                                    </span>
                                    <span className="block text-xs text-muted-foreground mt-0.5">{summary(p)}</span>
                                </span>
                            </button>
                        )
                    })}
                </div>
            )}

            <div className="flex flex-wrap gap-2 mt-3">
                <button
                    type="button"
                    onClick={() => applyPastJob(picked)}
                    className="h-8 px-3.5 rounded-lg bg-[var(--primary)] text-white text-xs font-bold hover:bg-primary/90 transition-colors"
                >
                    {single ? "Use these details" : `Use ${picked.title}`}
                </button>
                <button
                    type="button"
                    onClick={dismissPastJobs}
                    className="h-8 px-3.5 rounded-lg border border-[var(--border)] bg-card text-xs font-semibold text-foreground hover:bg-muted transition-colors"
                >
                    No thanks
                </button>
            </div>
            <p className="text-[11px] text-muted-foreground mt-2">Fills in what's still empty — nothing you've typed is replaced. The date is always yours to pick.</p>
        </div>
    )
}
