// GET /jobs/past-for — the kinds of job previously done for a client (at a
// site, when one is picked), used by the New Job form's
// "You've done a job here before" card.
import customFetch from "./customFetch"

export interface PastJobWorker {
    _id: string
    fullname: string
    email: string
    phone: string
}

export interface PastJob {
    jobId: string
    /** How many jobs of this kind (same name) in the last 6 months */
    count: number
    lastDate: string
    title: string
    description: string
    priority: "low" | "medium" | "high" | "urgent"
    startTime: string
    endTime: string
    requiredWorkers: number
    payRate: number
    chargeType: "hourly" | "fixed"
    chargeRate: number
    chargeAmount: number
    instructions: string
    autoAccept: boolean
    openToClaims: boolean
    requiresApproval: boolean
    workers: PastJobWorker[]
}

export const pastJobsQuery = (clientId: string, siteId: string | null) => ({
    queryKey: ["past-jobs", clientId, siteId ?? "any"],
    queryFn: async () => {
        const { data } = await customFetch.get<{ pastJobs: PastJob[] }>("/jobs/past-for", {
            params: { client: clientId, ...(siteId ? { site: siteId } : {}) },
        })
        return data.pastJobs
    },
    staleTime: 60_000,
})
