import type { NotificationItem } from './api-request-functions'

// Similar updates on the same day collapse into one row in the bell panel,
// e.g. "3 workers accepted shifts" instead of three separate lines.

const GROUP_TITLES: Record<string, (n: number) => string> = {
    job_accepted: n => `${n} shifts accepted`,
    job_assigned: n => `${n} shifts assigned`,
    worker_checked_in: n => `${n} clock-ins`,
    worker_checked_out: n => `${n} clock-outs`,
    job_completed: n => `${n} jobs completed`,
    worker_late: n => `${n} late clock-ins`,
    geofence_warning: n => `${n} location warnings`,
}

export interface UpdateGroup {
    key: string
    items: NotificationItem[]
    title?: string
    body?: string
}

const dayOf = (iso: string) => new Date(iso).toDateString()

/** Groups same-type updates from the same day, keeping newest-first order. */
export function groupUpdates(items: NotificationItem[]): UpdateGroup[] {
    const groups: UpdateGroup[] = []
    const byKey = new Map<string, UpdateGroup>()
    for (const n of items) {
        const key = `${n.type}:${dayOf(n.createdAt)}`
        const existing = byKey.get(key)
        if (existing) { existing.items.push(n); continue }
        const group: UpdateGroup = { key: `${key}:${n._id}`, items: [n] }
        byKey.set(key, group)
        groups.push(group)
    }
    for (const g of groups) {
        if (g.items.length < 2) continue
        const titleFor = GROUP_TITLES[g.items[0].type]
        g.title = titleFor ? titleFor(g.items.length) : g.items[0].title
        g.body = `Latest: ${g.items[0].body}`
    }
    return groups
}

export function timeAgo(dateStr: string, now = Date.now()): string {
    const minutes = Math.max(0, Math.round((now - new Date(dateStr).getTime()) / 60_000))
    if (minutes < 1) return 'now'
    if (minutes < 60) return `${minutes}m`
    const hours = Math.round(minutes / 60)
    if (hours < 24) return `${hours}h`
    const days = Math.round(hours / 24)
    return days === 1 ? 'Yesterday' : `${days}d`
}
