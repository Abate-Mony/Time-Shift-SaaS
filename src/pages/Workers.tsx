import WeeklyWorkload from '@/components/WeeklyWorkload'
import SearchComponent from '@/components/Search'
import { Button } from '@/components/ui/button'
import {
  Drawer,
  DrawerClose,
  DrawerContent,
  DrawerFooter
} from "@/components/ui/drawer"
import { backLinkState } from '@/hooks/useBackLink'
import { cn } from '@/lib/utils'
import customFetch from '@/utils/customFetch'
import type { CurrentShift, User } from '@/utils/types'
import dayjs from 'dayjs'
import { useQuery, type QueryClient } from '@tanstack/react-query'
import { Briefcase, ChevronRight, Clock, Coffee, Mail, MapPin, Phone, TriangleAlert, X } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { Link, useLoaderData, useNavigation, useSearchParams, type LoaderFunctionArgs, type Params } from 'react-router'
import { Avatar, Card, StatusBadge } from '../components/ui'
import { jobs } from '../data/mockData'

import {
  Field,
  FieldContent,
  FieldDescription,
  FieldLabel,
  FieldTitle,
} from "@/components/ui/field"
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group"

function RadioGroupChoiceCard() {
  return (
    <RadioGroup name='role' defaultValue="manager" className="max-w-sm">
      <FieldLabel htmlFor="role" >
        <Field orientation="horizontal" >
          <FieldContent>
            <FieldTitle > Manager</FieldTitle>
            <FieldDescription>
              for managing and scheduling jobs for workers
            </FieldDescription>
          </FieldContent>
          <RadioGroupItem value="manager" id="role" />
        </Field>
      </FieldLabel>
      <FieldLabel htmlFor="pro-plan">
        <Field orientation="horizontal">
          <FieldContent>
            <FieldTitle>Worker</FieldTitle>
            <FieldDescription>for working in site </FieldDescription>
          </FieldContent>
          <RadioGroupItem value="worker" id="pro-plan" />
        </Field>
      </FieldLabel>

    </RadioGroup>
  )
}

import { AnimatePresence, motion, useAnimate } from 'framer-motion'
import { useMediaQuery } from 'react-responsive'
import z from 'zod'

const workersQuery = (params: Params) => {

  const { search,
    sort, page,
    status, date } = params;
  return (
    {


      queryKey: [
        'workers',
        {
          search: search ?? '',
          status: status ?? 'all',
          sort: sort ?? 'asc',
          page: page ?? 1,
          date: date ?? '',
          onShift: params.onShift === 'true'
        }
      ],
      queryFn: async () => {
        // This page is workers-only — managers show up on the Team page
        // instead. The backend narrows /users/users to just `role=worker`.
        const { data } = await customFetch.get<any>('/users/users', {
          params: { ...params, role: 'worker' }
        });
        return data;
      }
    }
  )
}
export const loader = (queryClient: QueryClient) => async ({ request }: LoaderFunctionArgs) => {

  const params = Object.fromEntries([
    ...new URL(request.url).searchParams.entries(),
  ]);
  await queryClient.ensureQueryData(workersQuery(params))
  return ({
    searchValues: { ...params }
  })

}
// "On shift · Linhay Cottage · since 10:58 · 22 m from site"
const OnShiftLine = ({ shift }: { shift: CurrentShift }) => (
  <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
    <span className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 dark:text-emerald-400">
      <span className="relative flex size-2"><span className="absolute inline-flex size-full animate-ping rounded-full bg-emerald-400 opacity-60" /><span className="relative inline-flex size-2 rounded-full bg-emerald-500" /></span>
      {shift.onBreak ? 'On a break' : 'On shift'}
    </span>
    {shift.job?._id && (
      <Link
        to={`/jobs/${shift.job._id}`}
        state={backLinkState('Workers')}
        onClick={e => e.stopPropagation()}
        className="font-medium text-foreground hover:text-blue-700 truncate max-w-[16rem]"
      >
        {shift.job.title}
      </Link>
    )}
    <span className="text-muted-foreground">since {dayjs(shift.checkedInAt).format('HH:mm')}</span>
    {shift.onBreak && <Coffee size={11} className="text-amber-600" />}
    {shift.checkInFlagged ? (
      <span className="inline-flex items-center gap-1 text-amber-700"><TriangleAlert size={11} /> clocked in out of range{shift.checkInDistanceMeters != null ? ` (${Math.round(shift.checkInDistanceMeters)} m)` : ''}</span>
    ) : shift.checkInDistanceMeters != null && (
      <span className="inline-flex items-center gap-1 text-muted-foreground"><MapPin size={11} /> {Math.round(shift.checkInDistanceMeters)} m from site</span>
    )}
  </div>
)

const SelectedWorkerCard = ({ selectedWorker, setSelected, users, scope, workerJobs }: {
  selectedWorker: iUser,
  setSelected: any
  users: iUser[],
  scope: any,
  workerJobs?: any[]
}) => {
  return (
    <motion.div
      key={selectedWorker.email}
      ref={scope}
      initial={{ opacity: 0, y: 100 }}
      animate={{ opacity: 1, y: 0 }}
      className="w-full sm:w-80 shrink-0  ">
      <Card className="p-5 relative md:sticky sm:top-19">
        <div className="flex items-start justify-between mb-4">
          <Avatar initials={selectedWorker?.fullname?.slice(0, 2)} size="xl" index={users.findIndex(w => w._id === selectedWorker._id)} src={selectedWorker?.profilePhoto?.url} />
          <button onClick={() => setSelected(null)} className="w-7 h-7 rounded-lg flex items-center justify-center text-muted-foreground hover:bg-muted transition-colors">
            <X size={14} />
          </button>
        </div>

        <h2 className="text-base font-semibold text-foreground">{selectedWorker.fullname}</h2>
        <p className="text-sm text-muted-foreground mt-0.5">{selectedWorker.role ?? "role"}</p>
        <div className="mt-2"><StatusBadge status={"status"} /></div>

        <div className="mt-4 flex flex-row sm:flex-col gap-2.5">
          <div className="flex items-center gap-2.5 text-sm text-muted-foreground">
            <Mail size={13} className="text-muted-foreground shrink-0" />
            {selectedWorker.email}
          </div>
          <div className="flex items-center gap-2.5 text-sm text-muted-foreground">
            <Phone size={13} className="text-muted-foreground shrink-0" />
            {"phone number"}
          </div>
        </div>

        <div className="mt-5 pt-4 border-t border-[var(--border)] grid grid-cols-3 gap-3 text-center">
          <div>
            <p className="text-lg font-bold text-foreground">{selectedWorker.hoursThisWeek}</p>
            <p className="text-[10px] text-muted-foreground mt-0.5">hrs/week</p>
          </div>
          <div>
            <p className="text-lg font-bold text-foreground">{selectedWorker.jobsCompleted}</p>
            <p className="text-[10px] text-muted-foreground mt-0.5">jobs done</p>
          </div>
          <div className='hidden'>
            <p className="text-lg font-bold text-amber-600">{"selectedWorker.rating"}</p>
            <p className="text-[10px] text-muted-foreground mt-0.5">rating</p>
          </div>
        </div>

        <div className=''>
          <div className="mt-4 pt-4 border-t border-[var(--border)] ">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wide mb-3">Assigned Jobs</p>
            {workerJobs?.length === 0 ? (
              <p className="text-xs text-muted-foreground text-center py-2">No jobs assigned</p>
            ) : (
              <div className="flex flex-col gap-2">
                {workerJobs?.slice(0, 4).map(job => (
                  <div key={job.id} className="flex items-center justify-between gap-2">
                    <p className="text-xs text-foreground font-medium truncate">{job.name}</p>
                    <StatusBadge status={job.status} />
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="mt-4 flex flex-row sm:flex-col gap-2">
            <Link to={`/workers/${selectedWorker._id}/worker-profile`} state={backLinkState('Workers')} className='w-full'>
              <Button size="sm" className="w-full"
              >View Full Profile</Button>
            </Link>
            <Link to={"/create-job"} className='w-full'>
              <Button variant="outline" size="sm" className="w-full">Assign to Job</Button>
            </Link>
          </div>
        </div>
      </Card>
    </motion.div>
  )
}
export const createWorkerSchema = z.object({
  fullname: z.string().min(3, "Full name must be at least 3 characters"),
  email: z.string().email("Please enter a valid email address"),
  password: z.string().min(8, "Password must be at least 8 characters"),

  role: z.enum(["manager", "worker"], {
    invalid_type_error: "Please select a role",
  }),
});

// type CreateWorkerForm = z.infer<typeof createWorkerSchema>;

interface Props {
  className?: string;
  setOpen: React.Dispatch<React.SetStateAction<boolean>>;
}

interface iUser extends User {
  hoursThisWeek: number,
  jobsCompleted: number
}
export function Workers() {

  const navigation = useNavigation();

  const isSearching = navigation.state === "loading";
  const { searchValues } = useLoaderData() as any
  const [selected, setSelected] = useState<string | null>(null)



  const [searchParams, setSearchParams] = useSearchParams()
  const onShift = searchParams.get('onShift') === 'true'
  const setOnShift = (on: boolean) => {
    const next = new URLSearchParams(searchParams)
    if (on) next.set('onShift', 'true'); else next.delete('onShift')
    next.delete('page')
    setSelected(null)
    setSearchParams(next)
  }

  const { users, nHits } = useQuery(workersQuery(searchValues)).data as {
    users: iUser[], nHits: number
  }
  const selectedWorker = users.find(w => w._id === selected)
  const workerJobs = selectedWorker ? jobs.filter(j => j.workers.includes(selectedWorker._id)) : []
  const [open, setOpen] = useState(false)
  const [open_small_device, setOpenSmallDevice] = useState(false)
  const isDesktop = useMediaQuery({ minWidth: 768 })
  const buttonRef = useRef<any>(null)
  const [scope, animate] = useAnimate();
  useEffect(() => {
    animate(scope.current, { x: [20, 0] }, { duration: 0.25 });
  }, [selectedWorker?.email]);
  useEffect(() => {
    setOpenSmallDevice(selectedWorker != null)
  }, [selectedWorker])
  return (
    <div className="p-6 animate-fade-in">
      {/* add new user modal here  */}
   
      <Drawer open={open_small_device && !isDesktop} onOpenChange={setOpenSmallDevice} >

        <DrawerContent className='sm:hidden py-0 '>
          {selectedWorker && (
            <SelectedWorkerCard
              scope={scope}
              selectedWorker={selectedWorker}
              users={users}
              setSelected={setSelected}
              workerJobs={workerJobs}
            />
          )}
          <DrawerFooter className="pt-2">
            <DrawerClose asChild>
              <Button variant="outline">Cancel</Button>
            </DrawerClose>
          </DrawerFooter>
        </DrawerContent>
      </Drawer>

      {/* view worker drawer on small screen ends here  */}
      <div className="flex items-start justify-between mb-6">
        <div>
          <h1 className="text-xl font-semibold text-foreground tracking-tight">Workers</h1>
          <p className="text-sm text-muted-foreground mt-0.5">
            {onShift
              ? `${nHits} ${nHits === 1 ? 'worker' : 'workers'} clocked in right now`
              : `${nHits} workers across all locations`}
          </p>
        </div>
      </div>

      {!onShift && <WeeklyWorkload />}

      {/* All workers / Clocked in now — the dashboard's Workers Active card links to the second */}
      <div className="flex gap-1 bg-muted rounded-xl p-1 mb-4 w-fit" role="tablist">
        {([['all', 'All workers'], ['onShift', 'Clocked in now']] as const).map(([value, label]) => {
          const active = (value === 'onShift') === onShift
          return (
            <button
              key={value}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setOnShift(value === 'onShift')}
              className={cn(
                'inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg text-sm font-semibold transition-colors',
                active ? 'bg-card text-foreground shadow-sm' : 'text-muted-foreground hover:text-foreground'
              )}
            >
              {value === 'onShift' && <span className="size-2 rounded-full bg-emerald-500" />}
              {label}
            </button>
          )
        })}
      </div>

      <div className="flex gap-5">
        {/* List */}
        <AnimatePresence mode='popLayout'>
          <div className="flex-1 min-w-0 transition-all duration-1000">
            {/* Search */}

            <SearchComponent />
            <div className={cn("grid grid-cols-1 gap-3",

              isSearching && "opacity-60"
            )}>
              {users.length === 0 && (
                <Card className="p-10 text-center">
                  <p className="text-sm font-semibold text-foreground">{onShift ? 'Nobody is clocked in right now' : 'No workers found'}</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    {onShift ? 'Workers show up here as soon as they clock in to a shift.' : 'Try a different search.'}
                  </p>
                </Card>
              )}
              {users.map((worker, i) => (
                <Card
                  key={worker._id}
                  onClick={() => {
                    const nextSelected = selected === worker._id ? null : worker._id;
                    setSelected(nextSelected);
                    setOpenSmallDevice(nextSelected !== null ? true : false);
                  }}
                  className={`p-4 transition-all ${selected === worker._id ? 'border-blue-300 ring-1 ring-blue-200' : ''}`}
                >
                  <div className={cn("flex items-center gap-4",

                  )}>
                    <Avatar initials={worker?.fullname.slice(0, 2)} size="lg" index={i} src={worker?.profilePhoto?.url} />
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-0.5">
                        <p className="text-sm font-semibold text-foreground">{worker?.fullname}</p>
                        <StatusBadge status={"active"} />
                      </div>
                      <p className="text-xs text-muted-foreground">{worker?.role} </p>
                      <div className="flex items-center gap-3 mt-2">
                        <span className="flex items-center gap-1 text-xs text-muted-foreground">
                          <Clock size={11} />{worker?.hoursThisWeek}h this week
                        </span>
                        <span className="flex items-center gap-1 text-xs text-muted-foreground">
                          <Briefcase size={11} />{worker?.jobsCompleted} jobs done
                        </span>
                        {/* <span className="flex items-center gap-1 text-xs text-amber-600">
                          <Star size={11} fill="currentColor" />{worker?.lastLogin}
                        </span> */}
                      </div>
                      {worker.currentShift && <OnShiftLine shift={worker.currentShift} />}
                    </div>
                    <div className="flex items-center gap-2">
                      <button className="w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:bg-muted hover:text-muted-foreground transition-colors">
                        <Mail size={14} />
                      </button>
                      <button className="w-8 h-8 rounded-lg flex items-center justify-center text-muted-foreground hover:bg-muted hover:text-muted-foreground transition-colors">
                        <Phone size={14} />
                      </button>
                      <ChevronRight size={14} className={`text-slate-300 transition-transform ${selected === worker._id ? 'rotate-90' : ''}`} />
                    </div>
                  </div>
                </Card>
              ))}
            </div>
          </div>
          <div className='hidden sm:block'>

            {selectedWorker && (
              <SelectedWorkerCard
                scope={scope}
                selectedWorker={selectedWorker}
                users={users}
                setSelected={setSelected}
                workerJobs={workerJobs}
              />
            )}
          </div>
          {/* Worker detail panel */}
        </AnimatePresence>
      </div>
    </div>
  )
}
