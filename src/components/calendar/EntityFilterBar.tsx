import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { Building2, Check, ChevronDown, MapPin, Search, Users, X, type LucideIcon } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import customFetch from '@/utils/customFetch'
import type { CreateJobForm } from '@/utils/types'
import { calendarFilterOptions, type CalendarEntityFilters, type FilterOption } from './entityFilters'

const PAGE_SIZE = 100

// Fetch directory pages once per cache lifecycle, not on every filter change.
// The calendar's own job references also populate the menus if a directory
// request fails or an old record has since been removed from the directory.
const directoryQuery = (entity: 'clients' | 'workers' | 'sites') => ({
  queryKey: [entity, 'calendar-filter-options'],
  staleTime: 60_000,
  queryFn: async ({ signal }: { signal: AbortSignal }): Promise<FilterOption[]> => {
    const options: FilterOption[] = []
    let totalPages = 1
    for (let page = 1; page <= totalPages; page++) {
      if (entity === 'workers') {
        const { data } = await customFetch.get<{
          users: { _id: string; fullname: string }[]
          numberOfPage?: number
        }>('/users/users', { params: { role: 'worker', page, limit: PAGE_SIZE }, signal })
        options.push(...data.users.map(user => ({ id: user._id, name: user.fullname })))
        totalPages = data.numberOfPage ?? 1
      } else {
        const { data } = await customFetch.get<{
          clients?: { _id: string; name: string }[]
          sites?: { _id: string; name: string }[]
          totalPages?: number
        }>(`/${entity}`, { params: { page, limit: PAGE_SIZE }, signal })
        options.push(...(data[entity] ?? []).map(item => ({ id: item._id, name: item.name })))
        totalPages = data.totalPages ?? 1
      }
    }
    return options
  },
})

const SearchableFilter = ({
  icon: Icon, label, plural, value, options, onChange, loading,
}: {
  icon: LucideIcon
  label: string
  plural: string
  value: string
  options: FilterOption[]
  onChange: (value: string) => void
  loading: boolean
}) => {
  const [open, setOpen] = useState(false)
  const [query, setQuery] = useState('')
  const allLabel = `All ${plural}`
  const selected = options.find(option => option.id === value)
  const selectedLabel = value ? selected?.name ?? `Selected ${label.toLowerCase()}` : allLabel
  // Don't silently clear a linked filter when a date range has no matching
  // jobs or the directory is still loading.
  const filtered = options.filter(option => option.name.toLowerCase().includes(query.trim().toLowerCase()))
  const choose = (id: string) => {
    onChange(id)
    setOpen(false)
    setQuery('')
  }
  const optionClass = (active: boolean) =>
    `w-full flex items-center justify-between gap-2 rounded-md px-2.5 py-2 text-left text-xs transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${active ? 'bg-primary/10 text-primary font-semibold' : 'text-foreground hover:bg-muted'}`

  return (
    <Popover open={open} onOpenChange={next => { setOpen(next); if (!next) setQuery('') }}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={`Filter by ${label.toLowerCase()}: ${selectedLabel}`}
          title={`${label}: ${selectedLabel}`}
          className={`flex flex-1 sm:flex-none items-center gap-2 h-9 min-w-32 sm:w-40 lg:w-44 xl:w-52 rounded-lg border px-2.5 bg-card text-xs font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 ${value ? 'border-primary/60 text-primary bg-primary/5' : 'border-border text-foreground hover:bg-muted/50'}`}
        >
          <Icon size={14} className={`shrink-0 ${value ? '' : 'text-muted-foreground'}`} aria-hidden />
          <span className="min-w-0 flex-1 truncate text-left">{value ? `${label}: ${selectedLabel}` : allLabel}</span>
          <ChevronDown size={13} className="shrink-0 text-muted-foreground" aria-hidden />
        </button>
      </PopoverTrigger>
      <PopoverContent aria-label={`Filter by ${label.toLowerCase()}`} align="start" className="w-64 max-w-[calc(100vw-2rem)] p-1.5">
        <div className="flex items-center gap-2 rounded-md border border-border px-2.5 mb-1">
          <Search size={13} className="text-muted-foreground shrink-0" aria-hidden />
          <input
            aria-label={`Search ${plural}`}
            placeholder={`Search ${plural}…`}
            value={query}
            onChange={event => setQuery(event.target.value)}
            className="h-8 min-w-0 flex-1 bg-transparent text-xs outline-none placeholder:text-muted-foreground"
          />
        </div>
        <div className="max-h-64 overflow-y-auto">
          <button type="button" aria-pressed={!value} onClick={() => choose('')} className={optionClass(!value)}>
            {allLabel}{!value && <Check size={14} aria-hidden />}
          </button>
          {filtered.map(option => (
            <button key={option.id} type="button" aria-pressed={value === option.id} onClick={() => choose(option.id)} className={optionClass(value === option.id)}>
              <span className="truncate">{option.name}</span>
              {value === option.id && <Check size={14} className="shrink-0" aria-hidden />}
            </button>
          ))}
          {filtered.length === 0 && (
            <p className="px-2.5 py-3 text-xs text-muted-foreground">{loading ? 'Loading…' : `No matching ${plural}`}</p>
          )}
        </div>
      </PopoverContent>
    </Popover>
  )
}

export function EntityFilterBar({ jobs, filters, onChange, onClear }: {
  jobs: CreateJobForm[]
  filters: CalendarEntityFilters
  onChange: (key: keyof CalendarEntityFilters, value: string) => void
  onClear: () => void
}) {
  const clients = useQuery(directoryQuery('clients'))
  const workers = useQuery(directoryQuery('workers'))
  const sites = useQuery(directoryQuery('sites'))
  const options = useMemo(() => calendarFilterOptions(jobs, {
    clients: clients.data ?? [],
    workers: workers.data ?? [],
    sites: sites.data ?? [],
  }), [jobs, clients.data, workers.data, sites.data])
  const filtered = !!(filters.clientId || filters.workerId || filters.siteId || filters.recurringJobId)
  const directoryError = clients.isError || workers.isError || sites.isError

  return (
    <div role="group" aria-label="Filter calendar jobs" className="flex flex-wrap items-center gap-2 px-3 sm:px-5 py-3 border-b border-border">
      <SearchableFilter icon={Building2} label="Client" plural="clients" value={filters.clientId} options={options.clients} onChange={id => onChange('clientId', id)} loading={clients.isLoading} />
      <SearchableFilter icon={Users} label="Worker" plural="workers" value={filters.workerId} options={options.workers} onChange={id => onChange('workerId', id)} loading={workers.isLoading} />
      <SearchableFilter icon={MapPin} label="Site" plural="sites" value={filters.siteId} options={options.sites} onChange={id => onChange('siteId', id)} loading={sites.isLoading} />
      {filters.recurringJobId && <button type="button" onClick={() => onChange('recurringJobId', '')} className="flex items-center gap-2 h-9 px-3 rounded-lg border border-primary/60 bg-primary/5 text-primary text-xs font-medium" aria-label="Clear recurring schedule filter">
        Recurring schedule <X size={13} aria-hidden />
      </button>}
      {filtered && (
        <button type="button" onClick={onClear} className="flex items-center gap-1.5 h-9 px-2 text-xs font-medium text-muted-foreground hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30 rounded-lg">
          <X size={14} aria-hidden /> Clear filters
        </button>
      )}
      {directoryError && <p role="status" className="w-full text-xs text-muted-foreground">Some directory options could not load. Scheduled jobs are still available to filter.</p>}
    </div>
  )
}
