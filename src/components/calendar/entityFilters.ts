import type { CreateJobForm } from '@/utils/types'

export interface CalendarEntityFilters {
  clientId: string
  workerId: string
  siteId: string
  recurringJobId?: string
}

export interface FilterOption {
  id: string
  name: string
}

export type EntityFilterOptions = {
  clients: FilterOption[]
  workers: FilterOption[]
  sites: FilterOption[]
}

// Calendar IDs come from populated references and assignment.worker, not the
// assignment's own _id. A worker's historical/cancelled assignment still
// belongs in their calendar when the corresponding status is selected.
export function matchesCalendarEntities(job: CreateJobForm, filters: CalendarEntityFilters): boolean {
  return (!filters.clientId || job.client?._id === filters.clientId) &&
    (!filters.workerId || (job.workers ?? []).some(worker => worker.worker === filters.workerId)) &&
    (!filters.siteId || job.site === filters.siteId) &&
    (!filters.recurringJobId || job.recurringJob === filters.recurringJobId)
}

function mergeOptions(directory: FilterOption[], scheduled: FilterOption[]): FilterOption[] {
  // Prefer current directory names, but keep inactive/deleted historical
  // references and all entities occurring in the selected date range.
  const options = new Map<string, string>()
  for (const option of [...scheduled, ...directory]) {
    if (option.id && option.name) options.set(option.id, option.name)
  }
  return Array.from(options, ([id, name]) => ({ id, name }))
    .sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
}

export function calendarFilterOptions(
  jobs: CreateJobForm[],
  directory: EntityFilterOptions,
): EntityFilterOptions {
  const clients: FilterOption[] = []
  const workers: FilterOption[] = []
  const sites: FilterOption[] = []
  for (const job of jobs) {
    if (job.client?._id) clients.push({ id: job.client._id, name: job.client.name })
    for (const worker of job.workers ?? []) {
      if (worker.worker) workers.push({ id: worker.worker, name: worker.fullname || 'Former worker' })
    }
    if (job.site) sites.push({ id: job.site, name: job.siteSnapshot?.name || job.location || 'Former site' })
  }
  return {
    clients: mergeOptions(directory.clients, clients),
    workers: mergeOptions(directory.workers, workers),
    sites: mergeOptions(directory.sites, sites),
  }
}
