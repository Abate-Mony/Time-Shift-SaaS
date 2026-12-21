import { useEffect, useMemo, useState } from "react"
import { useMutation, useQuery } from "@tanstack/react-query"
import { useNavigate, useOutletContext } from "react-router"
import { AlertCircle, CalendarDays, ChevronLeft, ChevronRight, RotateCcw, Search, Trash2 } from "lucide-react"
import dayjs from "dayjs"
import toast from "react-hot-toast"
import customFetch from "@/utils/customFetch"
import { queryClient } from "@/lib/queryClient"
import { userQuery, type iUser } from "@/layouts/dashboardlayout"
import { isAdminRole } from "@/utils/roles"
import { cn } from "@/lib/utils"
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog"

interface DeletedJob {
  _id: string
  title: string
  date?: string
  startTime?: string
  endTime?: string
  status?: string
  client?: { _id: string; name: string } | string | null
  site?: { _id: string; name: string } | string | null
  deletedAt?: string | null
  deletedBy?: { user: string; name: string } | null
}

interface DeletedJobsResponse {
  success: boolean
  jobs: DeletedJob[]
  totalJobs: number
  totalPages: number
  currentPage: number
}

const PAGE_SIZE = 25

const deletedJobsQuery = (page: number) => ({
  queryKey: ["jobs", "deleted", page] as const,
  queryFn: async () => {
    const { data } = await customFetch.get<DeletedJobsResponse>("/jobs/deleted", {
      params: { page, limit: PAGE_SIZE },
    })
    return data
  },
})

function errorMessage(error: unknown): string {
  const e = error as { response?: { data?: { message?: string; msg?: string } } }
  return e?.response?.data?.message || e?.response?.data?.msg || "Couldn't complete this action. Please try again."
}

const displayDate = (date?: string | null, withTime = false) =>
  date && dayjs(date).isValid()
    ? dayjs(date).format(withTime ? "D MMM YYYY, HH:mm" : "ddd, D MMM YYYY")
    : "Unknown"

const displayName = (value?: { name: string } | string | null) =>
  value && typeof value === "object" ? value.name : "—"

export function DeletedJobsPage() {
  const navigate = useNavigate()
  const context = useOutletContext<{ user?: iUser } | undefined>()
  const { data: currentUser } = useQuery(userQuery)
  const role = context?.user?.role ?? currentUser?.user?.role
  const allowed = isAdminRole(role)
  const [selected, setSelected] = useState<string[]>([])
  const [purgeIds, setPurgeIds] = useState<string[]>([])
  const [page, setPage] = useState(1)
  const [search, setSearch] = useState("")
  const [jobToRestore, setJobToRestore] = useState<DeletedJob | null>(null)
  const { data, isPending, isError, error, refetch, isFetching } = useQuery({
    ...deletedJobsQuery(page),
    enabled: allowed,
  })

  const jobs = data?.jobs ?? []
  // The API currently supports page/limit only. This search applies to the
  // current page, not to every job in the company's recycle bin.
  const visible = useMemo(() => {
    const term = search.trim().toLowerCase()
    if (!term) return jobs
    return jobs.filter(job => [
      job.title, displayName(job.client), displayName(job.site), job.deletedBy?.name,
    ].some(value => value?.toLowerCase().includes(term)))
  }, [jobs, search])

  useEffect(() => {
    if (data && page > 1 && data.totalPages < page) setPage(Math.max(1, data.totalPages))
  }, [data, page])

  const restore = useMutation({
    mutationFn: (id: string) =>
      customFetch.patch<{ success: boolean; restoredAssignments: number }>(`/jobs/${id}/restore`),
    onSuccess: async result => {
      setJobToRestore(null)
      const count = result.data.restoredAssignments ?? 0
      toast.success(count
        ? `Job restored with ${count} worker assignment${count === 1 ? "" : "s"}.`
        : "Job restored successfully.")
      await queryClient.invalidateQueries({ queryKey: ["jobs"] })
      await queryClient.invalidateQueries({ queryKey: ["calendar"] })
    },
    onError: error => toast.error(errorMessage(error)),
  })

  useEffect(() => { setSelected([]) }, [page, search])
  const purge = useMutation({
    mutationFn: async (ids: string[]) => {
      const failures: string[] = []
      let count = 0
      for (const id of ids) {
        try { await customFetch.delete(`/jobs/${id}/permanent`); count++ }
        catch (error) { failures.push(errorMessage(error)) }
      }
      return { count, failures }
    },
    onSuccess: async ({ count, failures }) => {
      setPurgeIds([])
      setSelected([])
      if (count) toast.success(`${count} job(s) permanently deleted.`)
      if (failures.length) toast.error(`${failures.length} job(s) not deleted: ${failures[0]}`)
      await queryClient.invalidateQueries({ queryKey: ["jobs"] })
    },
  })
  const selectedVisible = visible.filter(job => selected.includes(job._id)).map(job => job._id)

  if (role && !allowed) {
    return (
      <div className="rounded-xl border border-[var(--border)] bg-card p-8 text-center">
        <AlertCircle className="mx-auto mb-2 text-muted-foreground" size={24} />
        <h2 className="font-semibold">Restricted access</h2>
        <p className="mt-1 text-sm text-muted-foreground">Only company owners and admins can view deleted jobs.</p>
        <button onClick={() => navigate("/jobs")} className="mt-4 rounded-lg border px-4 py-2 text-sm">Back to jobs</button>
      </div>
    )
  }

  return (
    <div className="flex flex-col gap-4 pb-20 animate-fade-in">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <Trash2 size={20} className="text-muted-foreground" />
            <h1 className="text-xl font-bold">Deleted Jobs</h1>
            {data && <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold">{data.totalJobs}</span>}
          </div>
          <p className="mt-1 text-sm text-muted-foreground">
            Restore deleted jobs or permanently delete eligible records.
          </p>
        </div>
        <button type="button" onClick={() => void refetch()} disabled={!allowed || isFetching}
          className="h-9 inline-flex items-center gap-2 rounded-lg border border-[var(--border)] bg-card px-3 text-sm font-medium hover:bg-muted disabled:opacity-50">
          <RotateCcw size={14} className={cn(isFetching && "animate-spin")} /> Refresh
        </button>
      </div>

      <div className="rounded-lg border border-[var(--border)] bg-muted/40 px-3.5 py-3 text-sm text-muted-foreground">
        Restoring a job can reinstate its eligible worker assignments. Review the job's date and
        staffing first; the server checks for scheduling conflicts before restoring.
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="relative w-full sm:max-w-sm">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" size={15} />
          <input type="search" value={search} onChange={e => setSearch(e.target.value)}
            placeholder="Search this page…" aria-label="Search deleted jobs on this page"
            className="h-9 w-full rounded-lg border border-[var(--border)] bg-card pl-9 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-[var(--primary)]/20" />
        </div>
        <span className="text-xs text-muted-foreground">
          Search applies to this page only · {data?.totalJobs ?? 0} deleted in total
        </span>
      </div>

      {isPending ? (
        <div className="rounded-xl border bg-card p-10 text-center text-sm text-muted-foreground">Loading deleted jobs…</div>
      ) : isError ? (
        <div role="alert" className="rounded-xl border border-red-200 bg-card p-8 text-center">
          <AlertCircle size={24} className="mx-auto mb-2 text-red-600" />
          <p className="font-semibold">Couldn't load deleted jobs</p>
          <p className="mt-1 text-sm text-muted-foreground">{errorMessage(error)}</p>
          <button className="mt-4 h-9 rounded-lg border px-4 text-sm" onClick={() => void refetch()}>Try again</button>
        </div>
      ) : jobs.length === 0 ? (
        <div className="rounded-xl border border-[var(--border)] bg-card p-12 text-center">
          <Trash2 size={28} className="mx-auto mb-3 text-muted-foreground" />
          <p className="font-semibold">Recycle bin is empty</p>
          <p className="mt-1 text-sm text-muted-foreground">No deleted jobs to restore.</p>
        </div>
      ) : visible.length === 0 ? (
        <div className="rounded-xl border border-[var(--border)] bg-card p-10 text-center text-sm text-muted-foreground">
          No deleted jobs on this page match “{search}”.
        </div>
      ) : (
        <div className="overflow-hidden rounded-xl border border-[var(--border)] bg-card">
          {selectedVisible.length > 0 && <div className="flex items-center justify-between gap-2 border-b p-3"><span className="text-sm">{selectedVisible.length} selected</span><button type="button" disabled={purge.isPending} onClick={() => setPurgeIds(selectedVisible)} className="rounded-lg bg-red-600 px-3 py-2 text-sm font-semibold text-white">Delete permanently</button></div>}
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="border-b bg-muted/40 text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-4 py-3"><input type="checkbox" aria-label="Select all visible jobs" checked={visible.length > 0 && selectedVisible.length === visible.length} onChange={e => setSelected(e.target.checked ? visible.map(job => job._id) : [])} /></th>
                  <th className="px-4 py-3">Job / client</th>
                  <th className="px-4 py-3">Scheduled</th>
                  <th className="px-4 py-3">Deleted by</th>
                  <th className="px-4 py-3">Deleted on</th>
                  <th className="px-4 py-3 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--border)]">
                {visible.map(job => (
                  <tr key={job._id} className="hover:bg-muted/30">
                    <td className="px-4 py-3"><input type="checkbox" aria-label={`Select ${job.title}`} checked={selected.includes(job._id)} onChange={e => setSelected(prev => e.target.checked ? [...prev, job._id] : prev.filter(id => id !== job._id))} /></td>
                    <td className="px-4 py-3">
                      <p className="font-semibold">{job.title}</p>
                      <p className="mt-0.5 text-xs text-muted-foreground">{displayName(job.client)}</p>
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-1.5 text-foreground/90">
                        <CalendarDays size={13} className="text-muted-foreground" /> {displayDate(job.date)}
                      </span>
                      {job.startTime && <p className="mt-0.5 text-xs text-muted-foreground">{job.startTime}{job.endTime ? `–${job.endTime}` : ""}</p>}
                    </td>
                    <td className="px-4 py-3">
                      <p className="font-medium">{job.deletedBy?.name || "Not recorded"}</p>
                      {job.deletedBy?.user && <p className="text-[11px] text-muted-foreground" title={job.deletedBy.user}>User ID available</p>}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">{displayDate(job.deletedAt, true)}</td>
                    <td className="px-4 py-3 text-right">
                      <button type="button" onClick={() => setJobToRestore(job)}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-[var(--border)] px-3 text-xs font-semibold hover:bg-muted">
                        <RotateCcw size={13} /> Restore
                      </button>
                      <button type="button" disabled={purge.isPending} onClick={() => setPurgeIds([job._id])} className="ml-2 inline-flex h-8 items-center gap-1 rounded-lg border border-red-300 px-2 text-xs font-semibold text-red-600 hover:bg-red-50"><Trash2 size={13} /> Delete permanently</button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="flex flex-wrap items-center justify-between gap-2 border-t px-4 py-3 text-xs text-muted-foreground">
            <span>Showing {(page - 1) * PAGE_SIZE + 1}–{(page - 1) * PAGE_SIZE + jobs.length} of {data?.totalJobs ?? 0} deleted jobs</span>
            {(data?.totalPages ?? 0) > 1 && (
              <div className="flex items-center gap-2">
                <button type="button" onClick={() => { setPage(p => Math.max(1, p - 1)); setSearch("") }}
                  disabled={page <= 1} className="inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 disabled:opacity-40">
                  <ChevronLeft size={13} /> Previous
                </button>
                <span>Page {page} of {data?.totalPages}</span>
                <button type="button" onClick={() => { setPage(p => p + 1); setSearch("") }}
                  disabled={page >= (data?.totalPages ?? 1)} className="inline-flex h-8 items-center gap-1 rounded-lg border px-2.5 disabled:opacity-40">
                  Next <ChevronRight size={13} />
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      <AlertDialog open={purgeIds.length > 0} onOpenChange={open => { if (!open && !purge.isPending) setPurgeIds([]) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Permanently delete {purgeIds.length} job(s)?</AlertDialogTitle>
            <AlertDialogDescription>This removes eligible jobs and their unworked assignments from the database. This cannot be undone. Jobs with protected records will be rejected.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={purge.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction disabled={purge.isPending} className="bg-red-600 text-white hover:bg-red-700" onClick={e => { e.preventDefault(); purge.mutate(purgeIds) }}>{purge.isPending ? "Deleting…" : "Delete permanently"}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
      <AlertDialog open={!!jobToRestore} onOpenChange={open => { if (!open && !restore.isPending) setJobToRestore(null) }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Restore this job?</AlertDialogTitle>
            <AlertDialogDescription>
              “{jobToRestore?.title}” will return to the active jobs list. Eligible assignments
              may also be restored, which can affect workers' schedules. Existing schedule
              conflicts will block restoration.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="rounded-lg bg-muted/50 p-3 text-sm">
            <p className="font-semibold">{jobToRestore?.title}</p>
            <p className="mt-1 text-muted-foreground">Scheduled: {displayDate(jobToRestore?.date)}</p>
            <p className="text-muted-foreground">Deleted by: {jobToRestore?.deletedBy?.name || "Not recorded"}</p>
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={restore.isPending}>Cancel</AlertDialogCancel>
            <AlertDialogAction type="button" disabled={restore.isPending}
              onClick={e => { e.preventDefault(); if (jobToRestore) restore.mutate(jobToRestore._id) }}>
              {restore.isPending ? "Restoring…" : "Restore job"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}
