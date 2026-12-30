import dayjs, { type Dayjs } from "dayjs"
import isoWeek from "dayjs/plugin/isoWeek"
import type { CreateJobForm } from "./types"

dayjs.extend(isoWeek)

// Date filter on a client's Jobs tab. Kept in the URL (?period=… and, for a
// custom range, &from=…&to=…) so a refresh or a shared link keeps it.

export const CLIENT_JOB_PERIODS = [
    { id: "this-week", label: "This week" },
    { id: "last-week", label: "Last week" },
    { id: "this-month", label: "This month" },
    { id: "last-month", label: "Last month" },
    { id: "last-3-months", label: "Last 3 months" },
] as const

export type ClientJobPeriod = (typeof CLIENT_JOB_PERIODS)[number]["id"] | "custom"

const ISO = "YYYY-MM-DD"

export interface DateRange { start: string; end: string }

/** The start/end (inclusive, YYYY-MM-DD) for a preset or a custom range; null when not usable. */
export function clientJobPeriodRange(
    period: string | null,
    custom: { from?: string | null; to?: string | null } = {},
    now: Dayjs = dayjs(),
): DateRange | null {
    switch (period) {
        case "this-week": return { start: now.startOf("isoWeek").format(ISO), end: now.endOf("isoWeek").format(ISO) }
        case "last-week": {
            const w = now.subtract(1, "week")
            return { start: w.startOf("isoWeek").format(ISO), end: w.endOf("isoWeek").format(ISO) }
        }
        case "this-month": return { start: now.startOf("month").format(ISO), end: now.endOf("month").format(ISO) }
        case "last-month": {
            const m = now.subtract(1, "month")
            return { start: m.startOf("month").format(ISO), end: m.endOf("month").format(ISO) }
        }
        case "last-3-months": return { start: now.subtract(2, "month").startOf("month").format(ISO), end: now.endOf("month").format(ISO) }
        case "custom": {
            const from = custom.from && dayjs(custom.from, ISO, true).isValid() ? custom.from : null
            const to = custom.to && dayjs(custom.to, ISO, true).isValid() ? custom.to : null
            if (!from || !to) return null
            return from <= to ? { start: from, end: to } : { start: to, end: from }
        }
        default: return null
    }
}

/** "1–31 Dec", "28 Dec – 3 Jan", "Oct – Dec", "3 Nov 2025 – 14 Jan 2026". */
export function rangeLabel({ start, end }: DateRange, now: Dayjs = dayjs()) {
    const s = dayjs(start), e = dayjs(end)
    const sameYear = s.year() === e.year()
    const showYear = !sameYear || s.year() !== now.year()
    if (s.isSame(s.startOf("month"), "day") && e.isSame(e.endOf("month"), "day") && !s.isSame(e, "month") && sameYear) {
        return `${s.format("MMM")} – ${e.format("MMM")}${showYear ? ` ${e.year()}` : ""}`
    }
    if (s.isSame(e, "day")) return s.format(showYear ? "D MMM YYYY" : "D MMM")
    if (s.isSame(e, "month")) return `${s.format("D")}–${e.format(showYear ? "D MMM YYYY" : "D MMM")}`
    return showYear ? `${s.format("D MMM YYYY")} – ${e.format("D MMM YYYY")}` : `${s.format("D MMM")} – ${e.format("D MMM")}`
}

type WorkerLike = { status?: string; billingStatus?: string; invoice?: string | null; approvedMinutes?: number | null; actualMinutes?: number | null }
type JobLike = Pick<CreateJobForm, "status" | "chargeType" | "billingStatus" | "invoice"> & { workers?: WorkerLike[] }

/** Same rule as the job page's Invoiced / Not invoiced badge. */
export function isJobInvoiced(job: JobLike) {
    if (job.chargeType === "fixed") return job.billingStatus === "invoiced" && !!job.invoice
    return (job.workers ?? []).some(w => w.billingStatus === "invoiced" && !!w.invoice)
}

/** Minutes worked on a job: approved time, else clocked time, for completed assignments. */
export function workedMinutes(job: JobLike) {
    return (job.workers ?? [])
        .filter(w => w.status === "completed")
        .reduce((sum, w) => sum + (w.approvedMinutes ?? w.actualMinutes ?? 0), 0)
}

export function summarisePeriod(jobs: JobLike[]) {
    const completed = jobs.filter(j => j.status === "completed")
    return {
        jobs: jobs.length,
        minutes: completed.reduce((sum, j) => sum + workedMinutes(j), 0),
        notInvoiced: completed.filter(j => !isJobInvoiced(j)).length,
    }
}
