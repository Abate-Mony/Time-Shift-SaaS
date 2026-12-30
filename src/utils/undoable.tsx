import toast from 'react-hot-toast'
import { Check } from 'lucide-react'

// "Do it now, Undo for a few seconds" instead of an "Are you sure?" dialog.
//
// The screen updates straight away (`apply`), but the request is only sent
// when the toast closes (`commit`). Until then nothing has reached the
// server, so no worker or client has been notified, and Undo (`revert`)
// really means nothing happened. Only use this for actions that are safe
// to hold back for a few seconds.

const DEFAULT_DELAY = 8000

// Actions waiting to be sent. If the tab is closed while any are waiting,
// the browser asks "Leave site?" so they aren't silently lost.
const pending = new Map<string, () => void>()

function onBeforeUnload(e: BeforeUnloadEvent) {
    if (pending.size === 0) return
    e.preventDefault()
    // Older browsers need returnValue set to show the prompt.
    e.returnValue = ''
}
if (typeof window !== 'undefined') window.addEventListener('beforeunload', onBeforeUnload)

/** Send every waiting action now, e.g. before something that depends on them. */
export function flushUndoables() {
    for (const send of [...pending.values()]) send()
}

export function runUndoable(opts: {
    /** Toast text, e.g. "Job cancelled". */
    message: string
    /** Optional second line, e.g. who hasn't been told yet. */
    detail?: string
    /** Update the screen now (optimistic). */
    apply?: () => void
    /** Send the real request. Runs once, when the toast closes. */
    commit: () => Promise<unknown>
    /** Put the screen back when Undo is pressed. */
    revert?: () => void
    /** Put the screen back if the request fails. Defaults to `revert`. */
    onError?: (err: unknown) => void
    delayMs?: number
}) {
    const delay = opts.delayMs ?? DEFAULT_DELAY
    const id = `undo-${Math.random().toString(36).slice(2)}`
    let settled = false

    const send = () => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        pending.delete(id)
        toast.dismiss(id)
        opts.commit().catch(err => {
            ;(opts.onError ?? opts.revert)?.(err)
            const msg = (err as { response?: { data?: { msg?: string; message?: string } } })?.response?.data
            toast.error(msg?.msg ?? msg?.message ?? "That didn't go through, so it's been put back. Try again.")
        })
    }

    const undo = () => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        pending.delete(id)
        toast.dismiss(id)
        opts.revert?.()
        toast.success('Undone', { duration: 2000 })
    }

    opts.apply?.()
    const timer = setTimeout(send, delay)
    pending.set(id, send)

    toast.custom(
        t => (
            <div
                role="status"
                className={`${t.visible ? 'animate-in fade-in slide-in-from-bottom-2' : 'animate-out fade-out'} w-[min(440px,calc(100vw-24px))] bg-slate-900 text-white rounded-xl shadow-lg px-4 py-3`}
            >
                <div className="flex items-center gap-3">
                    <Check size={15} className="text-emerald-400 shrink-0" />
                    <div className="flex-1 min-w-0">
                        <p className="text-sm font-medium">{opts.message}</p>
                        {opts.detail && <p className="text-xs text-slate-300 mt-0.5">{opts.detail}</p>}
                    </div>
                    <button onClick={undo} className="text-sm font-bold text-sky-300 hover:text-sky-200 shrink-0 px-1">
                        Undo
                    </button>
                </div>
                <div className="h-0.5 bg-slate-700 rounded mt-2.5 overflow-hidden">
                    <div className="h-full bg-sky-400 origin-left" style={{ animation: `undo-countdown ${delay}ms linear forwards` }} />
                </div>
            </div>
        ),
        { id, duration: delay + 500, position: 'bottom-center' },
    )

    return { undo, send }
}
