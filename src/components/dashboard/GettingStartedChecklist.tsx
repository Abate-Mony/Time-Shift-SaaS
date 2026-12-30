import { Link } from 'react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Check } from 'lucide-react'
import customFetch from '@/utils/customFetch'
import { cn } from '@/lib/utils'

type StepId = 'client' | 'worker' | 'job' | 'clockIn' | 'invoice'

interface Checklist {
    steps: { id: StepId; done: boolean }[]
    doneCount: number
    total: number
    show: boolean
}

const STEPS: Record<StepId, { title: string; hint: string; cta?: { label: string; to: string; primary?: boolean } }> = {
    client: { title: 'Add your first client', hint: 'Who you do the work for, and where', cta: { label: 'Add client', to: '/clients/create' } },
    worker: { title: 'Invite a worker', hint: 'They get an email to join and download the app', cta: { label: 'Invite', to: '/team/invite' } },
    job: { title: 'Create your first job', hint: "Pick the client, a time and who's working", cta: { label: 'Create job', to: '/create-job' } },
    clockIn: { title: 'Have a worker clock in', hint: 'They clock in from the OnClockly app when they arrive on site', cta: { label: 'How it works', to: '/help/understanding-attendance-records' } },
    invoice: { title: 'Send your first invoice', hint: 'Bill completed jobs in a couple of clicks', cta: { label: 'Create invoice', to: '/invoices/create' } },
}

const checklistQuery = {
    queryKey: ['onboarding-checklist'],
    queryFn: async () => (await customFetch.get<Checklist>('/companies/onboarding')).data,
    staleTime: 60_000,
}

/**
 * Getting-started checklist for new companies. Steps tick themselves off
 * from real data; it disappears for good once everything is done, or when
 * a manager hides it. Established companies never see it.
 */
export function GettingStartedChecklist() {
    const queryClient = useQueryClient()
    const { data } = useQuery(checklistQuery)
    const hide = useMutation({
        mutationFn: () => customFetch.patch('/companies/onboarding/hide'),
        onMutate: () => queryClient.setQueryData<Checklist>(['onboarding-checklist'], old => old && { ...old, show: false }),
        onError: () => queryClient.invalidateQueries({ queryKey: ['onboarding-checklist'] }),
    })

    if (!data?.show) return null

    // The first step not yet done gets the main button.
    const nextId = data.steps.find(s => !s.done)?.id
    const left = data.total - data.doneCount

    return (
        <section aria-labelledby="getting-started" className="bg-card border border-[var(--border)] rounded-xl px-5 py-4 mb-6">
            <div className="flex items-start justify-between gap-3">
                <div>
                    <h2 id="getting-started" className="text-base font-bold text-foreground">Get set up</h2>
                    <p className="text-xs text-muted-foreground mt-0.5">
                        {data.doneCount} of {data.total} done · {left} step{left === 1 ? '' : 's'} left
                    </p>
                </div>
                <button onClick={() => hide.mutate()} className="text-xs font-semibold text-muted-foreground hover:text-foreground">
                    Hide
                </button>
            </div>
            <div className="h-1.5 bg-muted rounded-full mt-3 mb-2 overflow-hidden" role="progressbar" aria-valuemin={0} aria-valuemax={data.total} aria-valuenow={data.doneCount}>
                <div className="h-full bg-emerald-500 rounded-full transition-all" style={{ width: `${(data.doneCount / data.total) * 100}%` }} />
            </div>
            <ol>
                {data.steps.map(step => {
                    const meta = STEPS[step.id]
                    const isNext = step.id === nextId
                    return (
                        <li key={step.id} className="flex items-center gap-3 py-2.5 border-t border-[var(--border)] first:border-t-0">
                            <span className={cn(
                                'w-5 h-5 rounded-full flex items-center justify-center shrink-0',
                                step.done ? 'bg-emerald-500 text-white' : isNext ? 'border-2 border-[var(--primary)]' : 'border-2 border-slate-300',
                            )}>
                                {step.done && <Check size={12} strokeWidth={3} />}
                            </span>
                            <div className="flex-1 min-w-0">
                                <p className={cn('text-sm font-semibold', step.done && 'text-muted-foreground line-through font-medium')}>{meta.title}</p>
                                {!step.done && <p className="text-xs text-muted-foreground mt-0.5">{meta.hint}</p>}
                            </div>
                            {!step.done && meta.cta && (
                                <Link
                                    to={meta.cta.to}
                                    className={cn('shrink-0 text-xs font-bold rounded-lg',
                                        isNext ? 'h-8 px-3 flex items-center bg-[var(--primary)] text-white hover:bg-primary/90' : 'text-[var(--primary)] hover:underline')}
                                >
                                    {meta.cta.label}
                                </Link>
                            )}
                        </li>
                    )
                })}
            </ol>
        </section>
    )
}
