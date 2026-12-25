import { useState } from 'react'
import { useLocation } from 'react-router'
import { useQuery } from '@tanstack/react-query'
import { AnimatePresence, motion } from 'framer-motion'
import type { iUser } from '@/layouts/dashboardlayout'
import { cn } from '@/lib/utils'
import { getInitials } from '@/utils/getInitials'
import { logoutUser } from '@/utils/logout'
import { bookingRequestsQuery } from '@/utils/bookingRequests'
import { jobChangeRequestsQuery } from '@/utils/jobChangeRequests'
import { approvalsSummaryQuery } from '@/utils/approvals'
import {
  BarChart3,
  Bell,
  Briefcase,
  Building2,
  Calendar,
  CalendarCheck,
  CalendarOff,
  ChevronDown,
  FileText,
  HelpCircle,
  LayoutDashboard,
  LogOut,
  MapPin,
  Podium,
  Quote,
  Receipt,
  Settings,
  ShieldCheck,
  Sparkles,
  SquareUser,
  Users,
  Zap,
  ClipboardCheck,
} from 'lucide-react'
import { Avatar } from './ui'
import CustomNavLink from './ui/link'
import { Button } from './ui/button'
import { HoverCard, HoverCardContent, HoverCardTrigger } from './ui/hover-card'

// Grouped by theme rather than one flat list — 19 links in a row (the old
// "Main"/"Reporting" split) got hard to scan as items like Leads, Time Off
// and the two request types were added. Dashboard stays ungrouped (no
// header) since it's the landing page, not part of any one theme.
const navGroups: { label: string | null; items: { id: string; label: string; icon: typeof LayoutDashboard }[] }[] = [
  {
    label: null,
    items: [
      { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    ],
  },
  {
    label: 'Scheduling',
    items: [
      { id: 'jobs', label: 'Jobs', icon: Briefcase },
      { id: 'calendar', label: 'Calendar', icon: Calendar },
      { id: 'sites', label: 'Sites', icon: MapPin },
      { id: 'requests', label: 'Requests', icon: CalendarCheck },
      { id: 'approvals', label: 'Approvals', icon: ClipboardCheck },
    ],
  },
  {
    label: 'Team',
    items: [
      { id: 'workers', label: 'Workers', icon: Users },
      { id: 'team', label: 'Teams', icon: MapPin },
      { id: 'time-off', label: 'Time Off', icon: CalendarOff },
    ],
  },
  {
    label: 'Clients',
    items: [
      { id: 'clients', label: 'Client', icon: SquareUser },
      { id: 'leads', label: 'Leads', icon: Podium },
    ],
  },
  {
    label: 'Reporting',
    items: [
      { id: 'reports', label: 'Reports', icon: BarChart3 },
      { id: 'invoices', label: 'Invoices', icon: Receipt },
      { id: 'analytics', label: 'Analytics', icon: Zap },
      { id: 'quotes', label: 'Qoutes', icon: Quote },
      { id: 'assistant', label: 'Assistant', icon: Sparkles },
    ],
  },
]

// One representative icon per group for the collapsed icon-rail — the rail
// only has room for a single icon, not every item in the group (hovering it
// reveals the real items via a flyout).
const GROUP_RAIL_ICON: Record<string, typeof LayoutDashboard> = {
  Scheduling: Calendar,
  Team: Users,
  Clients: SquareUser,
  Reporting: BarChart3,
}

// Which groups are expanded in the full-width sidebar — per-viewer, so kept
// in localStorage rather than component state alone (reload-safe, never
// synced anywhere, matches the "lightweight per-viewer convenience" use of
// browser storage elsewhere in the app).
const EXPANDED_GROUPS_KEY = 'sidebar-expanded-groups'

function readExpandedGroups(): Record<string, boolean> {
  try {
    const raw = localStorage.getItem(EXPANDED_GROUPS_KEY)
    return raw ? JSON.parse(raw) : {}
  } catch {
    return {}
  }
}

function writeExpandedGroups(state: Record<string, boolean>) {
  try {
    localStorage.setItem(EXPANDED_GROUPS_KEY, JSON.stringify(state))
  } catch {
    // Private browsing / disabled storage — groups just default back to
    // expanded next load, nothing breaks.
  }
}

const bottomItems = [
  { id: 'notifications', label: 'Notifications', icon: Bell },
  { id: 'settings', label: 'Settings', icon: Settings },
  { id: 'help', label: 'Help Centre', icon: HelpCircle },
]

interface SidebarProps {

  collapsed?: boolean,
  onToggleSidebar?: () => void,
  user: iUser
}

export function Sidebar({ collapsed, onToggleSidebar, user }: SidebarProps) {
  const location = useLocation()
  const [expandedGroups, setExpandedGroups] = useState<Record<string, boolean>>(readExpandedGroups)

  // How many client-portal requests are waiting for a reply — shown as a
  // badge on the "Requests" nav item so it's visible without opening the
  // page. Polled rather than pushed, same cadence as TopBar's unread-
  // notifications badge.
  const { data: pendingBookingRequests } = useQuery({ ...bookingRequestsQuery('pending'), refetchInterval: 60_000 })
  const { data: pendingJobChangeRequests } = useQuery({ ...jobChangeRequestsQuery('pending'), refetchInterval: 60_000 })
  const requestsPendingCount = (pendingBookingRequests?.length ?? 0) + (pendingJobChangeRequests?.length ?? 0)
  // Everything waiting for a manager (overtime, missed clock-ins, time off, job changes)
  const { data: approvalsSummary } = useQuery({ ...approvalsSummaryQuery(), refetchInterval: 60_000 })
  const NAV_BADGES: Record<string, number> = { requests: requestsPendingCount, approvals: approvalsSummary?.total ?? 0 }

  const isGroupExpanded = (label: string) => expandedGroups[label] ?? true
  const toggleGroup = (label: string) => {
    setExpandedGroups(prev => {
      const next = { ...prev, [label]: !(prev[label] ?? true) }
      writeExpandedGroups(next)
      return next
    })
  }

  // CustomNavLink's own isActive only lights up the exact item clicked —
  // the collapsed rail shows one icon per whole group, so it needs to know
  // if ANY of that group's items is the current route.
  const isGroupActive = (items: { id: string }[]) =>
    items.some(item => location.pathname === `/${item.id}` || location.pathname.startsWith(`/${item.id}/`))

  const fullname = user?.fullname
  const role = user?.role
  return (
    <>
      {
        !collapsed && <div className='fixed inset-0 size-full bg-black/20 lg:hidden z-10'
          onClick={onToggleSidebar}
        />
      }
      <aside className={`${collapsed ? 'lg:w-16 w-0 ' : 'w-60'} z-30 h-dvh bg-[#0F172A] border flex flex-col fixed left-0 top-0 transition-all duration-200`}>
        {/* Logo */}
        <div className='flex flex-1 min-h-0 flex-col'>
          <div className="h-[60px] flex items-center px-5 border-b border-white/6 shrink-0 ">
            {collapsed ? (
              <div className="w-7 h-7 rounded-lg bg-blue-500 flex items-center justify-center">
                <span className="text-white font-bold text-xs">{
                  getInitials((user.company.name || ""), 1)
                }</span>
              </div>
            ) : (
              <div className="flex items-center gap-2.5">
                <div className="w-7 h-7 rounded-lg bg-blue-500 overflow-hidden flex items-center justify-center shrink-0">
                  <span className="text-white font-bold text-xs">
                    <img
                      src={typeof user?.company?.logo === 'string'
                        ? user.company.logo
                        : user?.company?.logo?.url}
                      alt=""
                    />
                  </span>
                </div>
                <span className="text-white font-semibold text-base tracking-tight">{user.company.name}<span className="text-blue-400 hidden">.wrk</span></span>
              </div>
            )}
          </div>

          {/* Company selector */}
          {!collapsed && (
            <div className="px-3 py-3 border-b border-white/[0.06] hidden">
              <button className="w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg hover:bg-white/[0.05] transition-colors group">
                <div className="w-6 h-6 rounded bg-blue-500/20 flex items-center justify-center shrink-0">
                  <Building2 size={12} className="text-blue-400" />
                </div>
                <div className="flex-1 min-w-0 text-left">
                  <p className="text-xs font-medium text-white/90 truncate">{user.company.name}</p>
                  <p className="text-[10px] text-white/40">Enterprise</p>
                </div>
                <ChevronDown size={12} className="text-white/30 group-hover:text-white/50 transition-colors" />
              </button>
            </div>
          )}

          {/* Main nav */}
          <nav className="flex-1 min-h-0 overflow-y-auto  py-3 px-3 flex flex-col gap-0.5">
            {navGroups.map((group, i) => {
              // Dashboard — ungrouped, always a single plain link either way.
              if (!group.label) {
                return (
                  <div key={`group-${i}`} className="flex flex-col gap-0.5">
                    {group.items.map(item => (
                      <CustomNavLink
                        key={item.id}
                        to={item.id}
                        layoutId='side-bar-items'
                        show
                        selectedClassName=''
                        animateClassName="inset-0 size-full bg-gray-500/15"
                        className="w-full text-white/50 hover:text-white/75 px-2.5 hover:bg-white/3 justify-center h-auto items-center gap-2.5 py-2 rounded-lg text-sm transition-colors relative group"
                      >
                        <div className='w-full flex items-center space-x-1.5 h-full justify-between'>
                          <item.icon size={16} className={cn('text-blue-400 group-[.slide-active]:text-current')} />
                          {!collapsed && <span className="flex-1 text-left font-medium">{item.label}</span>}
                        </div>
                      </CustomNavLink>
                    ))}
                  </div>
                )
              }

              const label = group.label

              // Collapsed (icon rail) — the whole group collapses to one
              // icon; hovering (or keyboard-focusing) it reveals all of the
              // group's real items, each with its own icon + label, in a
              // flyout panel to the right.
              if (collapsed) {
                const active = isGroupActive(group.items)
                const RailIcon = GROUP_RAIL_ICON[label] ?? group.items[0].icon
                return (
                  <div key={label} >
                    {i > 1 && <div className="my-2 border-t border-white/[0.06]" />}
                    <HoverCard openDelay={100} closeDelay={100}>
                      <HoverCardTrigger asChild>
                        <button
                          type="button"
                          aria-label={label}
                          className={cn(
                            'w-full flex items-center justify-center h-9 rounded-lg transition-colors',
                            active ? 'bg-white/10' : 'hover:bg-white/5'
                          )}
                        >
                          <RailIcon size={16} className={cn('text-blue-400', active && 'text-white')} />
                        </button>
                      </HoverCardTrigger>
                      {/* Radix positions this `fixed` via Floating UI, so it
                          escapes the nav's overflow-y-auto clipping instead
                          of being cut off like a plain absolutely-positioned
                          div would be. */}
                      <HoverCardContent
                        side="right"
                        align="start"
                        sideOffset={10}
                        className="w-52 bg-[#0F172A] border border-white/10 rounded-xl shadow-xl py-3.5  px-1.5"
                      >
                        <p className="text-[10px] font-semibold text-white/30 uppercase tracking-widest px-2 mb-1">{label}</p>
                        {group.items.map(item => (
                          <CustomNavLink
                            key={item.id}
                            to={item.id}
                            layoutId='side-bar-flyout'
                            show
                            selectedClassName='text-white! bg-white/10'
                            animateClassName="inset-0 size-full bg-gray-500/15"
                            className="w-full text-white/60 hover:text-white/90  gap-x-2 hover:bg-white/5 flex flex-row items-center gap-2.5 px-2.5 py-2 rounded-lg text-sm transition-colors relative group "
                          >
                            <item.icon size={14} className={cn('text-blue-400 inline group-[.slide-active]:text-current mr-2')} />
                            <span className="flex-1 text-left font-medium">{item.label}</span>
                            {!!NAV_BADGES[item.id] && (
                              <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-amber-500 text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                                {NAV_BADGES[item.id]}
                              </span>
                            )}
                          </CustomNavLink>
                        ))}
                      </HoverCardContent>
                    </HoverCard>
                  </div>
                )
              }

              // Expanded — accordion. Collapsed groups default to open so
              // nothing hides on first visit; the choice to close one is
              // remembered via localStorage (see readExpandedGroups).
              const expanded = isGroupExpanded(label)
              return (
                <div key={label} className="flex flex-col gap-0.5">
                  <button
                    type="button"
                    onClick={() => toggleGroup(label)}
                    className="w-full flex items-center justify-between px-2 mb-1 mt-4 group/header"
                  >
                    <span className="text-[10px] font-semibold text-white/25 uppercase tracking-widest group-hover/header:text-white/40 transition-colors">
                      {label} 
                    </span>
                    <ChevronDown size={11} className={cn('text-white/25 transition-transform', !expanded && '-rotate-90')} />
                  </button>
                  <AnimatePresence initial={false}>
                    {expanded && (
                      <motion.div
                        initial={{ height: 0, opacity: 0 }}
                        animate={{ height: 'auto', opacity: 1 }}
                        exit={{ height: 0, opacity: 0 }}
                        transition={{ duration: 0.18 }}
                        className="overflow-hidden flex flex-col gap-0.5"
                      >
                        {group.items.map(item => (
                          <CustomNavLink
                            key={item.id}
                            to={item.id}
                            layoutId='side-bar-items'
                            show
                            selectedClassName=''
                            animateClassName="inset-0 size-full bg-gray-500/15"
                            className="w-full text-white/50 hover:text-white/75 px-2.5 hover:bg-white/3 justify-center h-auto items-center gap-2.5 py-2 rounded-lg text-sm transition-colors relative group"
                          >
                            <div className='w-full flex items-center space-x-1.5 h-full justify-between'>
                              <item.icon size={16} className={cn('text-blue-400 group-[.slide-active]:text-current')} />
                              <span className="flex-1 text-left font-medium">{item.label}</span>
                              {!!NAV_BADGES[item.id] && (
                                <span className="min-w-[18px] h-[18px] px-1 rounded-full bg-amber-500 text-white text-[10px] font-bold flex items-center justify-center shrink-0">
                                  {NAV_BADGES[item.id]}
                                </span>
                              )}
                            </div>
                          </CustomNavLink>
                        ))}
                      </motion.div>
                    )}
                  </AnimatePresence>
                </div>
              )
            })}
          </nav>

          {/* Bottom nav */}
          <div className="border-t border-white/6 px-3 py-3 flex- flex-col gap-0.5  ">
            {/* Platform access is a completely separate authorization axis
                from company role (see utils/types.ts's PlatformRole) —
                shown here only as an entry point into /platform, never as
                another item alongside the tenant nav above. */}
            {!!user?.platformRole && (
              <CustomNavLink
                to="/platform"
                show
                layoutId='side-bar-items'
                selectedClassName=''
                animateClassName="inset-0 size-full bg-gray-500/15"
                className={`w-full  text-white/50 hover:text-white/75 px-2.5 hover:bg-white/3  justify-center  h-auto items-center gap-2.5  py-2 rounded-lg text-sm transition-colors relative group`}
              >
                <div className='w-full flex items-center  space-x-1.5 h-full justify-between '>
                  <ShieldCheck size={16} className={cn('text-blue-400 group-[.slide-active]:text-current')} />
                  {!collapsed && <span className="flex-1 text-left font-medium">Platform</span>}
                </div>
              </CustomNavLink>
            )}
            {bottomItems.map(item => (
              <CustomNavLink
                to={item.id}
                show
                layoutId='side-bar-items'
                selectedClassName=''
                animateClassName="inset-0 size-full bg-gray-500/15"
                className={`w-full  text-white/50 hover:text-white/75 px-2.5 hover:bg-white/3  justify-center  h-auto items-center gap-2.5  py-2 rounded-lg text-sm transition-colors relative group`}

              >
                <div className='w-full flex items-center  space-x-1.5 h-full justify-between '>
                  <item.icon size={16} className={cn('text-blue-400 group-[.slide-active]:text-current')} />
                  {!collapsed && <span className="flex-1 text-left font-medium">{item.label}</span>}
                </div>
              </CustomNavLink>
            ))}
          </div>
        </div>
        {/* User */}

        <div className="border-t  lg:hidden border-white/6 p-3 flex-none h-fit">
          <button className="w-full flex items-center gap-2.5 px-2 py-2 rounded-lg hover:bg-white/5 transition-colors group">
            <Avatar initials={getInitials(fullname)} size="sm" index={0} src={user?.profilePhoto?.url} />
            {!collapsed && (
              <>
                <div className="flex-1 min-w-0 text-left">
                  <p className="text-xs font-medium text-white/80 truncate">{fullname}</p>
                  <p className="text-[10px] text-white/35">{role}</p>
                </div>

                <LogOut size={13} className="text-white/25 group-hover:text-white/50 transition-colors shrink-0"
                  onClick={() => logoutUser()}
                />
              </>
            )}
          </button>
        </div>
      </aside></>
  )
}

