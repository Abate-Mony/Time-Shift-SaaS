import { useState } from 'react'
import { useNavigate } from 'react-router'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Bell, CalendarClock, CheckCircle2, Clock, FileText, Flag, Info, Palmtree, Settings2, UserX } from 'lucide-react'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { cn } from '@/lib/utils'
import {
    getNotifications,
    markAllNotificationsRead,
    markNotificationRead,
    type NotificationItem,
} from '@/utils/api-request-functions'
import { groupUpdates, timeAgo } from '@/utils/notificationGroups'

type Tab = 'all' | 'action' | 'update'

const ICONS: Record<string, { icon: typeof Bell; bg: string; color: string }> = {
    overtime_review_reminder: { icon: Flag, bg: 'bg-amber-50', color: 'text-amber-600' },
    timesheet_submitted: { icon: Flag, bg: 'bg-amber-50', color: 'text-amber-600' },
    shift_auto_closed: { icon: Clock, bg: 'bg-amber-50', color: 'text-amber-600' },
    missed_shift_detected: { icon: Clock, bg: 'bg-rose-50', color: 'text-rose-600' },
    missed_shift_review_requested: { icon: Clock, bg: 'bg-rose-50', color: 'text-rose-600' },
    time_off_requested: { icon: Palmtree, bg: 'bg-violet-50', color: 'text-violet-600' },
    job_change_request_submitted: { icon: CalendarClock, bg: 'bg-blue-50', color: 'text-blue-600' },
    booking_request_submitted: { icon: CalendarClock, bg: 'bg-blue-50', color: 'text-blue-600' },
    job_declined: { icon: UserX, bg: 'bg-rose-50', color: 'text-rose-600' },
    shift_unfilled: { icon: UserX, bg: 'bg-rose-50', color: 'text-rose-600' },
    shift_unfilled_urgent: { icon: UserX, bg: 'bg-rose-50', color: 'text-rose-600' },
    quote_request_submitted: { icon: FileText, bg: 'bg-blue-50', color: 'text-blue-600' },
    quote_request_unaddressed: { icon: FileText, bg: 'bg-blue-50', color: 'text-blue-600' },
    job_accepted: { icon: CheckCircle2, bg: 'bg-emerald-50', color: 'text-emerald-600' },
    job_completed: { icon: CheckCircle2, bg: 'bg-emerald-50', color: 'text-emerald-600' },
}
const iconFor = (type: string) => ICONS[type] ?? { icon: Info, bg: 'bg-muted', color: 'text-muted-foreground' }

/**
 * Top-bar bell. The badge counts only unread notifications that need the
 * reader to act; the panel lists those first and groups similar updates.
 */
export function NotificationBell() {
    const navigate = useNavigate()
    const queryClient = useQueryClient()
    const [open, setOpen] = useState(false)
    const [tab, setTab] = useState<Tab>('all')

    const { data: counts } = useQuery({
        queryKey: ['notifications', 'unread-count'],
        queryFn: () => getNotifications(1),
        refetchInterval: 60_000,
    })
    // Older servers don't send actionUnreadCount; fall back to all unread.
    const badge = counts?.actionUnreadCount ?? counts?.unreadCount ?? 0
    const actionCount = counts?.actionUnreadCount

    const { data, isLoading } = useQuery({
        queryKey: ['notifications', 'panel', tab],
        queryFn: () => getNotifications(1, tab === 'all' ? undefined : tab),
        enabled: open,
    })
    const items = data?.notifications ?? []
    const isAction = (n: NotificationItem) => n.category === 'action'
    const actions = items.filter(isAction)
    const updates = groupUpdates(items.filter(n => !isAction(n)))

    const refresh = () => queryClient.invalidateQueries({ queryKey: ['notifications'] })
    const readAll = useMutation({ mutationFn: markAllNotificationsRead, onSuccess: refresh })

    const openItems = async (ns: NotificationItem[], link: string | null) => {
        setOpen(false)
        const unread = ns.filter(n => !n.isRead)
        if (unread.length) {
            await Promise.allSettled(unread.map(n => markNotificationRead(n._id)))
            refresh()
        }
        navigate(link ?? '/notifications')
    }

    const go = (to: string) => { setOpen(false); navigate(to) }

    return (
        <Popover open={open} onOpenChange={setOpen}>
            <PopoverTrigger asChild>
                <button
                    aria-label={badge > 0 ? `Notifications, ${badge} need${badge === 1 ? 's' : ''} your attention` : 'Notifications'}
                    className="relative w-9 h-9 rounded-lg flex items-center justify-center text-muted-foreground hover:bg-muted transition-colors"
                >
                    <Bell size={16} />
                    {badge > 0 && (
                        <span className="absolute top-1 right-1 min-w-4 h-4 px-1 flex items-center justify-center bg-rose-500 text-white text-[9px] font-bold rounded-full border-2 border-card">
                            {badge > 9 ? '9+' : badge}
                        </span>
                    )}
                </button>
            </PopoverTrigger>
            <PopoverContent align="end" className="w-[min(420px,calc(100vw-16px))] p-0 overflow-hidden">
                <div className="flex items-center justify-between px-4 py-3 border-b border-[var(--border)]">
                    <p className="text-sm font-bold">Notifications</p>
                    <button
                        onClick={() => readAll.mutate()}
                        disabled={readAll.isPending || (counts?.unreadCount ?? 0) === 0}
                        className="text-xs font-semibold text-[var(--primary)] hover:underline disabled:opacity-40 disabled:no-underline"
                    >
                        Mark all read
                    </button>
                </div>

                <div className="flex gap-1 px-4 pt-2.5 pb-1.5">
                    {([
                        ['all', 'All'],
                        ['action', actionCount ? `Needs action · ${actionCount}` : 'Needs action'],
                        ['update', 'Updates'],
                    ] as const).map(([id, label]) => (
                        <button key={id} onClick={() => setTab(id)}
                            className={cn('h-7 px-2.5 rounded-full text-xs font-semibold transition-colors',
                                tab === id ? 'bg-foreground text-background' : 'text-muted-foreground hover:bg-muted')}>
                            {label}
                        </button>
                    ))}
                </div>

                <div className="max-h-[min(460px,65vh)] overflow-y-auto pb-1">
                    {isLoading ? (
                        <p className="px-4 py-8 text-center text-xs text-muted-foreground">Loading…</p>
                    ) : items.length === 0 ? (
                        <div className="px-4 py-10 text-center">
                            <CheckCircle2 size={20} className="mx-auto text-emerald-500 mb-2" />
                            <p className="text-sm font-semibold">{tab === 'action' ? 'Nothing waiting on you' : 'No notifications'}</p>
                        </div>
                    ) : (
                        <>
                            {actions.length > 0 && tab !== 'update' && (
                                <>
                                    {tab === 'all' && <p className="px-4 pt-2 pb-1 text-[10px] font-bold tracking-wider text-muted-foreground">NEEDS ACTION</p>}
                                    {actions.map(n => <Row key={n._id} items={[n]} onOpen={openItems} />)}
                                </>
                            )}
                            {updates.length > 0 && tab !== 'action' && (
                                <>
                                    {tab === 'all' && <p className="px-4 pt-3 pb-1 text-[10px] font-bold tracking-wider text-muted-foreground">UPDATES</p>}
                                    {updates.map(g => <Row key={g.key} items={g.items} title={g.title} body={g.body} onOpen={openItems} />)}
                                </>
                            )}
                        </>
                    )}
                </div>

                <div className="flex items-center justify-between px-4 py-2.5 border-t border-[var(--border)] text-xs">
                    <button onClick={() => go('/notifications')} className="font-semibold text-[var(--primary)] hover:underline">See all notifications</button>
                    <button onClick={() => go('/settings/notifications')} className="flex items-center gap-1 text-muted-foreground hover:text-foreground">
                        <Settings2 size={12} /> Choose what notifies me
                    </button>
                </div>
            </PopoverContent>
        </Popover>
    )
}

function Row({ items, title, body, onOpen }: {
    items: NotificationItem[]
    title?: string
    body?: string
    onOpen: (items: NotificationItem[], link: string | null) => void
}) {
    const latest = items[0]
    const unread = items.some(n => !n.isRead)
    const { icon: Icon, bg, color } = iconFor(latest.type)
    // A group opens the full list; a single item opens what it's about.
    const link = items.length > 1 ? '/notifications' : latest.link
    return (
        <button
            onClick={() => onOpen(items, link)}
            className={cn('w-full flex items-start gap-2.5 px-4 py-2.5 text-left hover:bg-muted/70 transition-colors', unread && 'bg-blue-50/40')}
        >
            <span className={cn('mt-2 w-1.5 h-1.5 rounded-full shrink-0', unread ? 'bg-blue-500' : 'bg-transparent')} />
            <span className={cn('w-8 h-8 rounded-lg flex items-center justify-center shrink-0', bg)}><Icon size={14} className={color} /></span>
            <span className="flex-1 min-w-0">
                <span className="flex items-center gap-1.5">
                    <span className="text-[13px] font-semibold text-foreground line-clamp-1">{title ?? latest.title}</span>
                    {items.length > 1 && <span className="text-[10px] font-bold bg-muted text-foreground/70 rounded-full px-1.5">{items.length}</span>}
                </span>
                <span className="block text-xs text-muted-foreground line-clamp-2 mt-0.5">{body ?? latest.body}</span>
            </span>
            <span className="text-[11px] text-muted-foreground whitespace-nowrap">{timeAgo(latest.createdAt)}</span>
        </button>
    )
}
