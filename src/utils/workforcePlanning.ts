import customFetch from "@/utils/customFetch"
import type { FileRef } from "@/utils/types"

export interface WeekLoad {
  weekStart: string
  targetHours: number
  confirmedHours: number
  pendingHours: number
  scheduledHours: number
  addedHours: number
  projectedHours: number
  remainingHours: number | null
  overTarget: boolean
}
export interface PlanningWorker {
  workerId: string
  fullname: string
  email: string
  phone?: string
  profilePhoto?: FileRef | null
  assigned: boolean
  availability: "available" | "partial" | "unavailable" | "unset"
  availabilityReason?: string | null
  conflict: boolean
  familiarSite: boolean
  weeks: WeekLoad[]
}
export interface WorkforcePlan {
  timezone: string
  currency: string
  weekStart: string
  weekEnd: string
  workers: PlanningWorker[]
  openSlots: number
  suggestedWorkerIds: string[]
  estimatedShiftCost: number | null
}
export interface ShiftPreview {
  jobId?: string
  date: string
  startTime: string
  endTime: string
  site?: string | null
  requiredWorkers: number
  payRate: number
}
export const weeklyWorkloadQuery = (week?: string) => ({
  queryKey: ["workforce-planning", "week", week ?? "current"],
  queryFn: async () => (await customFetch.get<WorkforcePlan>("/availability/workload", { params: week ? { week } : {} })).data,
  staleTime: 0,
})
export const jobWorkforceQuery = (id: string) => ({
  queryKey: ["workforce-planning", "job", id],
  queryFn: async () => (await customFetch.get<WorkforcePlan>(`/availability/jobs/${id}`)).data,
  staleTime: 0,
})
export const previewWorkforceQuery = (shift: ShiftPreview) => ({
  queryKey: ["workforce-planning", "preview", shift],
  queryFn: async () => (await customFetch.post<WorkforcePlan>("/availability/preview", shift)).data,
  staleTime: 0,
})
export const hoursLabel = (hours: number) => `${Math.round(hours * 100) / 100}h`
export const moneyLabel = (value: number, currency: string) => new Intl.NumberFormat("en-GB", { style: "currency", currency }).format(value)
