import { Button } from "@/components/ui/button"
import CustomNavLink from "@/components/ui/link"
import { Scrollable } from "@/components/ui/scrollable"
import { Separator } from "@/components/ui/separator"
import { Plus, Trash2 } from "lucide-react"
import { useQuery } from "@tanstack/react-query"
import { userQuery } from "@/layouts/dashboardlayout"
import { isAdminRole } from "@/utils/roles"
import { Link, Outlet } from "react-router"

const JobLayout = () => {
    const { data } = useQuery(userQuery)
    const showDeletedJobs = isAdminRole(data?.user?.role)
    return (
        <div className="p-6">
            {/* Header */}
            <div className="flex items-start justify-between mb-6">
                <div>
                    <h1 className="text-xl font-semibold text-foreground tracking-tight">Jobs</h1>
                    <p className="text-sm text-muted-foreground mt-0.5">Manage and monitor all work assignments</p>
                </div>
                <Link to={"/create-job?rd_from=job-layout"} state={{ from: "job-layout" }} >
                    <Button variant="link" >
                        <Plus size={14} /> New Job
                    </Button>
                </Link>
            </div>

            <Scrollable className="space-x-1.5" >
                <CustomNavLink show end
                    animateClassName='bg-black/40 p-0 rounded-sm'
                    layoutId="job-layout-links" className="w-fit" to={"/jobs"}>
                    All Jobs
                </CustomNavLink>
                <CustomNavLink
                    animateClassName='bg-black/40 p-0 rounded-sm'
                    show layoutId="job-layout-links" className="w-fit" to={"/jobs/recurring"}>
                    Recurring Jobs
                </CustomNavLink>
                <CustomNavLink
                    animateClassName='bg-black/40 p-0 rounded-sm'
                    show layoutId="job-layout-links" className="w-fit" to={"/jobs/templates"}>
                    Templates
                </CustomNavLink>
                {showDeletedJobs && (
                    <CustomNavLink
                        animateClassName="bg-black/40 p-0 rounded-sm"
                        show layoutId="job-layout-links" className="w-fit" to="/jobs/deleted">
                        <span className="inline-flex items-center gap-1.5"><Trash2 size={13} /> Deleted Jobs</span>
                    </CustomNavLink>
                )}
            </Scrollable>
            <Separator className="h-px bg-black/5" />
            <Outlet />
        </div>
    )
}

export default JobLayout