import type { CreateJobForm } from '@/utils/types'
import type { PlanningWorker } from '@/utils/workforcePlanning'

type Assignment = CreateJobForm['workers'][number]

/** Only a not-started, published occurrence is safe for a quick roster edit. */
export function canResolveRoster(job: CreateJobForm, workerId: string, today: string): boolean {
  const timestamp = Date.parse(String(job.date))
  const active = (job.workers ?? []).filter(w => !['declined', 'cancelled'].includes(w.status ?? ''))
  const target = active.find(w => w.worker === workerId)
  return job.status === 'published' && job.billingStatus !== 'invoiced' &&
    Number.isFinite(timestamp) && new Date(timestamp).toISOString().slice(0, 10) >= today &&
    !!target && ['pending', 'accepted'].includes(target.status ?? '') &&
    active.every(w => ['pending', 'accepted'].includes(w.status ?? '') && !w.checkedInAt && !w.checkedOutAt && !w.missedShiftDetectedAt && !!w.email) &&
    !target.pendingApproval && !target.giveawayFrom && !target.giveawayOfferedAt && !target.giveawayTakenBy
}

export function replacementCandidates(workers: PlanningWorker[], job: CreateJobForm, workerId: string) {
  const currentIds = new Set((job.workers ?? []).filter(w => !['declined', 'cancelled'].includes(w.status ?? '')).map(w => w.worker))
  return workers.filter(w => w.workerId !== workerId && !w.assigned && !currentIds.has(w.workerId) &&
    w.availability === 'available' && !w.conflict && !w.weeks.some(week => week.overTarget))
}

/** Don't resend historical declined/cancelled assignments: the API would revive them. */
export function resolvedRoster(job: CreateJobForm, workerId: string, replacement?: PlanningWorker): Assignment[] {
  const remaining = (job.workers ?? []).filter(w => w.worker !== workerId && !['declined', 'cancelled'].includes(w.status ?? ''))
  if (!replacement) return remaining
  return [...remaining, {
    worker: replacement.workerId, fullname: replacement.fullname, email: replacement.email,
    phone: replacement.phone ?? '', status: 'pending', overtimeMinutes: 0, overtimeStatus: 'none',
    missedShiftReviewStatus: 'none', cancellationReason: '', workerNotes: '', managerNotes: '',
    hoursWorked: 0, overtimeHours: 0, payRate: 0, totalPay: 0,
  }]
}
