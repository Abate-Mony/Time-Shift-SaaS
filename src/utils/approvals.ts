// Manager Approvals page data (GET /approvals/*). Read-only: decisions go
// through the existing endpoints (e.g. PATCH /workers/assignments/:id/overtime).
import toast from "react-hot-toast"
import customFetch from "./customFetch"
import { queryClient } from "@/lib/queryClient"

export type OvertimeStatusFilter = "pending" | "approved" | "adjusted" | "rejected" | "all"

export interface ApprovalsSummary {
    counts: { overtime: number; missedShifts: number; timeOff: number; jobChanges: number }
    total: number
    overtime: {
        totalMinutes: number
        overdueCount?: number
        byWorker: { workerId: string; workerName: string; shifts: number; overtimeMinutes: number }[]
    }
}

export interface OvertimeItem {
    assignmentId: string
    worker: { _id: string | null; fullname: string; photoUrl: string | null }
    job: { _id: string; title: string; date: string; startTime: string; endTime: string; location: string }
    checkedInAt: string | null
    checkedOutAt: string | null
    actualMinutes: number
    approvedMinutes: number | null
    overtimeMinutes: number
    payRate: number
    decision: "pending" | "approved" | "adjusted" | "rejected" | null
    ageHours?: number | null
    overdue?: boolean
    hasOpenBreak: boolean
    reviewedBy: string | null
    reviewedAt: string | null
    managerNotes: string | null
}

export interface MissedShiftItem {
    assignmentId: string
    worker: { _id: string | null; fullname: string }
    job: { _id: string; title: string; date: string; startTime: string; endTime: string }
    requestedStartTime: string | null
    requestedEndTime: string | null
    reason: string | null
    note: string
    requestedAt: string | null
}

export interface TimeOffItem {
    id: string
    worker: { _id: string | null; fullname: string }
    startDate: string
    endDate: string
    type: string
    reason: string
    requestedAt: string
}

export interface JobChangeItem {
    id: string
    job: { _id: string; title: string; date: string }
    requestedBy: string
    type: "reschedule" | "cancel"
    reason: string
    requestedAt: string
}

export const approvalsSummaryQuery = () => ({
    queryKey: ["approvals", "summary"],
    queryFn: async () => (await customFetch.get<ApprovalsSummary>("/approvals/summary")).data,
})

export const overtimeApprovalsQuery = (status: OvertimeStatusFilter, month: string | null) => ({
    queryKey: ["approvals", "overtime", status, month ?? "any"],
    queryFn: async () =>
        (await customFetch.get<{ items: OvertimeItem[] }>("/approvals/overtime", {
            params: { status, ...(month ? { month } : {}) },
        })).data.items,
})

export const missedShiftApprovalsQuery = () => ({
    queryKey: ["approvals", "missed-shifts"],
    queryFn: async () => (await customFetch.get<{ items: MissedShiftItem[] }>("/approvals/missed-shifts")).data.items,
})

export const timeOffApprovalsQuery = () => ({
    queryKey: ["approvals", "time-off"],
    queryFn: async () => (await customFetch.get<{ items: TimeOffItem[] }>("/approvals/time-off")).data.items,
})

export const jobChangeApprovalsQuery = () => ({
    queryKey: ["approvals", "job-changes"],
    queryFn: async () => (await customFetch.get<{ items: JobChangeItem[] }>("/approvals/job-changes")).data.items,
})

/**
 * Approve or reject several shifts' overtime, one request each through the
 * same endpoint the job page uses — so each keeps its own rules, activity
 * log entry and worker notification. One summary toast instead of one per shift.
 */
export async function reviewOvertimeInBulk(ids: string[], decision: "approve" | "reject") {
    let done = 0
    const failed: string[] = []
    for (const id of ids) {
        try {
            await customFetch.patch(`/workers/assignments/${id}/overtime`, { decision })
            done++
        } catch {
            failed.push(id)
        }
    }
    if (done) toast.success(`${done} shift${done === 1 ? "" : "s"} ${decision === "approve" ? "approved" : "rejected"}`)
    if (failed.length) toast.error(`${failed.length} couldn't be ${decision === "approve" ? "approved" : "rejected"} — open them to see why`)
    await invalidateApprovals()
    return { done, failed }
}

export const invalidateApprovals = () =>
    Promise.all([
        queryClient.invalidateQueries({ queryKey: ["approvals"] }),
        queryClient.invalidateQueries({ queryKey: ["dashboard-stats"] }),
        queryClient.invalidateQueries({ queryKey: ["job"] }),
    ])

/** "2h 55m", "45m", "3h" */
export function minutesLabel(mins: number) {
    const m = Math.round(Math.abs(mins))
    const h = Math.floor(m / 60)
    const r = m % 60
    return h ? (r ? `${h}h ${r}m` : `${h}h`) : `${r}m`
}
