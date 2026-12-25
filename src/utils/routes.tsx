import ErrorElement from "@/components/ErrorElement";
import { LoginForm } from "@/components/login-form";
import { SignUpForm } from "@/components/signup-form";
import AuthLayout, { authLoader } from "@/layouts/AuthLayout";
import SettingsLayout from "@/layouts/SettingsLayout";
import { WorkerAppLayout, workerRouteLoader } from "@/layouts/workerLayout";
import { queryClient } from "@/lib/queryClient";
import NotFound from "@/pages/404Page";
import ForgotPasswordPage from "@/pages/ForgotPasswordPage";
import ResetPasswordPage from "@/pages/ResetPasswordPage";
import BillingSettings from "@/pages/settings/BillingSettings";
import CompanySettings from "@/pages/settings/CompanySettings";
import EmailSettings from "@/pages/settings/EmailSettings";
import ApiKeysSettings from "@/pages/settings/ApiKeysSettings";
import QuoteLinkSettings from "@/pages/settings/QuoteLinkSettings";
import QuoteWorkflowSettings from "@/pages/settings/QuoteWorkflowSettings";
import InvoicingSettings from "@/pages/settings/InvoicingSettings";
import NotificationSettings from "@/pages/settings/NotificationSettings";
import ProfileSettings from "@/pages/settings/ProfileSettings";
import SecuritySettings from "@/pages/settings/SecuritySettings";
import VerifyEmailPage from "@/pages/VerifyEmailPage";
import ClockScreen from "@/pages/worker/ClockScreenPage";
import EditProfileScreen from "@/pages/worker/EditProfile";
import JobDetailScreen from "@/pages/worker/JobDetailspage";
import JobsScreen from "@/pages/worker/JobScreen";
import OpenShiftsPage from "@/pages/worker/OpenShiftsPage";
import NotificationPreferencesScreen, { loader as notificationPreferencesLoader } from "@/pages/worker/NotificationPreferences";
import ScheduleScreen from "@/pages/worker/ScheduleScreen";
import HomeScreen from "@/pages/worker/WorkerDashboard";
// import ProfileScreen from "@/pages/worker/WorkerProfilepage";
import { NoActiveShift } from "@/components/ui/No_Active_Job";
import InvitationLayout from "@/layouts/AccpetInviteLayout";
import JobLayout from "@/layouts/JobLayout";
import { DeletedJobsPage } from "@/pages/DeletedJobsPage";
import RootLayout from "@/layouts/RootLayout";
import WorkerJobLayout from "@/layouts/WorkerJobLayout";
import AcceptInvitePage from "@/pages/acceptInvites/AcceptInvitePage";
import ExistingUserInvitePage from "@/pages/acceptInvites/ExistingUserInvitePage";
import InvitationStatusPage from "@/pages/acceptInvites/InvitationStatusPage";
import InvitationSuccessPage from "@/pages/acceptInvites/InvitationSuccessPage";
import NewUserInvitePage from "@/pages/acceptInvites/NewUserInvitePage";
import { JobTemplatesPage, loader as jobTemplatesLoader } from "@/pages/JobTemplatesPage";
import RecurringAssignmentPage, { loader as recurringAssignmentsLoader } from "@/pages/worker/RecurringAssignmentPage";
import PublicQuotePage from "@/pages/PublicQuotePage";
import { MaintenancePage } from "@/pages/MaintenancePage";
import { createBrowserRouter, Navigate } from "react-router";
import DashboardLayout from "../layouts/dashboardlayout";
import { Calendar, calendarLoader, ClentBillingPage, ClientDetail, clientDetailLoader, ClientDetailsaJobsPage, ClientDetailsContactsPage, ClientDetailsOverviewPage, ClientDetailsSitesPage, ClientDetailsQuotesPage, ClientDetailsInvoicesPage, ClientDetailsPortalAccessPage, Requests, requestsLoader, RequestDetail, requestDetailLoader, Clients, clientsLoader, clockLoader, CreateClientPage, CreateInvoicePage, createInvoiceLoader, CreateJob, createjobAction, CreateQuote, createQuoteLoader, CreateSitePage, createSitePageLoader, DataAssistant, Dashboard, dashboardLoader, EarningsScreen, OvertimeScreen, DownloadTimesheetScreen, EditJob, editJobAction, HelpArticlePage, HelpArticleScreen, HelpCentre, HelpCentreScreen, InvoiceDetail, invoiceDetailLoader, InvoiceForm, invoiceFormLoader, Invoices, invoicesLoader, JobDetail, Jobs, jobsLoader, Leads, leadsLoader, LeadDetail, leadDetailLoader, loginAction, openShiftsLoader, ProfileScreen, Quotes, quotesLoader, RecurringJobDetail, recurringJobDetailLoader, RecurringJobs, recurringJobsLoader, Settings, settingsLoader, signupAction, singleJobLoader, singleWorkerJobLoader, SiteDetailPage, siteDetailLoader, Sites, sitesLoader, SuspendedAccountPage, Team, teamLoader, TimeOffRequestsPage, timeOffRequestsLoader, workerLoader, WorkerProfile, workerProfileLoader, workerStatsLoader, TeamMemberProfile, teamMemberProfileLoader, Approvals, approvalsLoader, Workers, workersLoader, CheckOutSettings, ChangePlanSettings, Notifications, TeamsCreatepage, teamsCreateLoader, WorkerDocumentsScreen, WorkerTimeOffScreen, WorkHubScreen, ContactManagerScreen, TeamDirectoryScreen, WorkLocationsScreen } from "../pages";

export const router = createBrowserRouter([
    {
        path: "/",
        element: <RootLayout />,
        errorElement: <ErrorElement />,
        children: [

            {
                path: "/",
                element: <DashboardLayout />,
                loader: dashboardLoader(queryClient),
                errorElement: <ErrorElement />,

                children: [
                    {
                        index: true,
                        element: <Dashboard />,

                    },
                    {
                        path: "dashboard",
                        element: <Navigate to="/" replace />,
                    }, {
                        path: "notifications",
                        element: <Notifications />
                    },
                    {
                        path: "create-job",
                        element: <CreateJob />,
                        loader: workersLoader(queryClient),
                        action: createjobAction
                    },
                    {
                        path: "clients",
                        element: <Clients />,
                        loader: clientsLoader(queryClient)
                    },
                    {
                        path: "clients/create",
                        element: <CreateClientPage />,
                    },
                    {
                        path: "clients/:id",
                        element: <ClientDetail />,
                        loader: clientDetailLoader(queryClient),
                        children: [
                            {
                                index: true,
                                element: <Navigate to="overview" replace />
                            },
                            {
                                path: "overview",
                                element: <ClientDetailsOverviewPage />
                            },
                            {
                                path: "contacts",
                                element: <ClientDetailsContactsPage />
                            },
                            {
                                path: "jobs",
                                element: <ClientDetailsaJobsPage />
                            },
                            {
                                path: "sites",
                                element: <ClientDetailsSitesPage />
                            },
                            {
                                path: "quotes",
                                // No props passed — reads client/quotes from
                                // ClientDetail's context, same as the other tabs.
                                element: <ClientDetailsQuotesPage />
                            },
                            {
                                path: "invoices",
                                // No props passed — reads the client from
                                // ClientDetail's context, same as the other
                                // tabs; fetches its own paginated invoices
                                // list separately (/invoices?client=...).
                                element: <ClientDetailsInvoicesPage />
                            },
                            {
                                path: "billing",
                                // No props passed — it reads the client from
                                // ClientDetail's context, same as the other tabs.
                                element: <ClentBillingPage />
                            },
                            {
                                path: "portal-access",
                                // No props passed — reads the client from
                                // ClientDetail's context, same as the other tabs;
                                // fetches its own portal-users list separately.
                                element: <ClientDetailsPortalAccessPage />
                            }
                        ]
                    },
                    {
                        path: "leads",
                        element: <Leads />,
                        loader: leadsLoader(queryClient),
                        errorElement: <ErrorElement />,
                    },
                    {
                        path: "leads/:id",
                        element: <LeadDetail />,
                        loader: leadDetailLoader(queryClient),
                        errorElement: <ErrorElement />,
                    },
                    {
                        path: "jobs",
                        element: <JobLayout />,
                        children: [

                            {
                                index: true,
                                element: <Jobs />,
                                loader: jobsLoader(queryClient)
                            }, {
                                path: "recurring",
                                element: <RecurringJobs />,
                                loader: recurringJobsLoader(queryClient)
                            }, {
                                path: "templates",
                                element: <JobTemplatesPage />,
                                loader: jobTemplatesLoader(queryClient)
                            }, {
                                path: "deleted",
                                element: <DeletedJobsPage />
                            }, {
                                path: "recurring/recurring-job-detail/:id",
                                element: <RecurringJobDetail />,
                                loader: recurringJobDetailLoader(queryClient)
                            }
                        ]

                    },
                    {
                        path: "jobs/:id/edit",
                        element: <EditJob />,
                        loader: singleJobLoader(queryClient),
                        action: editJobAction

                    },
                    {
                        path: "workers",
                        element: <Workers />,
                        loader: workersLoader(queryClient)
                    },
                    {
                        path: "jobs/:id",
                        element: <JobDetail />,
                        loader: singleJobLoader(queryClient),

                    }, {
                        path: "team",
                        element: <Team />,
                        loader: teamLoader(queryClient)
                    }, {
                        path: "time-off",
                        element: <TimeOffRequestsPage />,
                        loader: timeOffRequestsLoader(queryClient),
                        errorElement: <ErrorElement />,
                    }, {
                        // Overtime, missed clock-ins, time off and job changes in one inbox
                        path: "approvals",
                        element: <Approvals />,
                        loader: approvalsLoader(queryClient),
                        errorElement: <ErrorElement />,
                    }, {
                        path: "requests",
                        element: <Requests />,
                        loader: requestsLoader(queryClient),
                        errorElement: <ErrorElement />,
                    }, {
                        path: "requests/:kind/:id",
                        element: <RequestDetail />,
                        loader: requestDetailLoader(queryClient),
                        errorElement: <ErrorElement />,
                    }, {
                        // Booking Requests and Change Requests used to be two
                        // separate pages/sidebar items — merged into "requests"
                        // above. Kept as redirects for anyone with the old URL
                        // bookmarked.
                        path: "booking-requests",
                        element: <Navigate to="/requests" replace />,
                    }, {
                        path: "job-change-requests",
                        element: <Navigate to="/requests" replace />,
                    }, {
                        path: "team/invite",
                        element: <TeamsCreatepage />,
                        loader: teamsCreateLoader(queryClient)
                    },
                    {
                        path: "invoices",
                        element: <Invoices />,
                        loader: invoicesLoader(queryClient),
                        errorElement: <ErrorElement />,
                    },
                    {
                        path: "invoices/new",
                        element: <InvoiceForm />,
                        loader: invoiceFormLoader(queryClient),
                    },
                    {
                        // The primary create path — pick a client + period,
                        // bill whatever's actually ready. "invoices/new"
                        // above stays reachable for one-off manual invoices.
                        path: "invoices/create",
                        element: <CreateInvoicePage />,
                        loader: createInvoiceLoader(queryClient),
                    },
                    {
                        path: "invoices/:id",
                        element: <InvoiceDetail />,
                        loader: invoiceDetailLoader(queryClient),
                    },
                    {
                        path: "invoices/:id/edit",
                        element: <InvoiceForm />,
                        loader: invoiceFormLoader(queryClient),
                    },
                    {
                        path: "quotes",
                        element: <Quotes />,
                        loader: quotesLoader(queryClient),
                        errorElement: <ErrorElement />,
                    },
                    {
                        // Create, edit-draft and view-sent all share one page —
                        // see CreateQuote.tsx's readOnly logic.
                        path: "quotes/create",
                        element: <CreateQuote />,
                        loader: createQuoteLoader(queryClient),
                    },
                    {
                        path: "quotes/:id",
                        element: <CreateQuote />,
                        loader: createQuoteLoader(queryClient),
                    },

                    {
                        path: "calendar",
                        element: <Calendar />,
                        loader: calendarLoader,
                        errorElement: <ErrorElement />,

                    },
                    {
                        path: "calendar",
                        element: <Calendar />,
                    },
                    {
                        path: "sites",
                        element: <Sites />,
                        loader: sitesLoader(queryClient),
                    },
                    {
                        path: "sites/create",
                        element: <CreateSitePage />,
                        loader: createSitePageLoader,
                    },
                    {
                        path: "sites/:id",
                        element: <SiteDetailPage />,
                        loader: siteDetailLoader(queryClient),
                    },
                    {
                        path: "reports",
                        // Lazy: Reports/Analytics pull in recharts (a large
                        // charting lib) that the rest of the app never
                        // needs — split into their own chunk instead of
                        // shipping it to every visitor on every page load.
                        lazy: () => import("@/layouts/ReportLayout").then(m => ({ Component: m.default })),
                        children: [
                            { index: true, lazy: () => import("@/pages/reports/ReportsOverviewPage").then(m => ({ Component: m.ReportsOverviewPage })) },
                            { path: "payroll", lazy: () => import("@/pages/reports/ReportsPayrollPage").then(m => ({ Component: m.ReportsPayrollPage })) },
                            { path: "timesheets", lazy: () => import("@/pages/reports/ReportsTimesheetsPage").then(m => ({ Component: m.ReportsTimesheetsPage })) },
                            { path: "aging", lazy: () => import("@/pages/reports/ReportsAgingPage").then(m => ({ Component: m.ReportsAgingPage })) },
                            { path: "performance", lazy: () => import("@/pages/reports/ReportsPerformancePage").then(m => ({ Component: m.ReportsPerformancePage })) },
                            { path: "profitability", lazy: () => import("@/pages/reports/ReportsProfitabilityPage").then(m => ({ Component: m.ReportsProfitabilityPage })) },
                        ],
                    },
                    {
                        // Pre-existing standalone sidebar link — used to render the
                        // same Reports component defaulted to its Overview tab, so
                        // it never actually reached Timesheets. Now that Timesheets
                        // is a real route, send it there directly.
                        path: "timesheets",
                        element: <Navigate to="/reports/timesheets" replace />,
                    },
                    {
                        path: "analytics",
                        lazy: () => import("@/pages/AnalyticsPage").then(m => ({ Component: m.Analytics, loader: m.loader(queryClient) })),
                        errorElement: <ErrorElement />,
                    },
                    {
                        path: "assistant",
                        element: <DataAssistant />,
                    },
                    {
                        path: "workers/:id/worker-profile",
                        element: <WorkerProfile />,
                        loader: workerStatsLoader(queryClient),
                        errorElement: <ErrorElement />,
                    },
                    {
                        // Owners, admins and managers — the worker profile redirects here for them
                        path: "team/:id/profile",
                        element: <TeamMemberProfile />,
                        loader: teamMemberProfileLoader(queryClient),
                        errorElement: <ErrorElement />,
                    },
                    {
                        // Kept pointing at the real Company Settings page rather
                        // than the new /settings/billing placeholder — that page
                        // has no real content yet, so redirecting here would trade
                        // working billing content for an empty stub.
                        path: "billing",
                        element: <Settings />
                    },
                    {
                        path: "settings",
                        element: <SettingsLayout />,
                        children: [
                            {
                                index: true,
                                element: <Settings />,
                                loader: settingsLoader(queryClient),
                            },
                            { path: "profile", element: <ProfileSettings /> },
                            { path: "company", element: <CompanySettings /> },
                            { path: "notifications", element: <NotificationSettings /> },
                            { path: "invoicing", element: <InvoicingSettings /> },
                            { path: "security", element: <SecuritySettings /> },
                            { path: "email", element: <EmailSettings /> },
                            { path: "api-keys", element: <ApiKeysSettings /> },
                            { path: "quote-link", element: <QuoteLinkSettings /> },
                            { path: "quote-workflow", element: <QuoteWorkflowSettings /> },
                            { path: "billing", element: <BillingSettings /> },
                            { path: "billing/plans", element: <ChangePlanSettings /> },
                            { path: "billing/checkout", element: <CheckOutSettings /> },
                            {
                                path: "*",

                                element: <NotFound />,

                            }
                        ],
                    },
                    {
                        path: "help",
                        element: <HelpCentre />
                    },
                    {
                        path: "help/:articleSlug",
                        element: <HelpArticlePage />
                    },
                    {
                        path: "*",
                        element: <NotFound />
                    }
                ],
            }, {
                path: "auth",
                element: <AuthLayout />,
                loader: authLoader(queryClient),
                children: [
                    {
                        index: true,
                        element: <LoginForm />,
                        action: loginAction
                    }, {
                        path: "login",
                        element: <Navigate to={"/auth"} replace />
                    },
                    {
                        path: "signup",
                        element: <SignUpForm />,
                        action: signupAction

                    },
                    {
                        path: "verify-email",
                        element: <VerifyEmailPage />
                    },
                    {
                        path: "forgot-password",
                        element: <ForgotPasswordPage />
                    },
                    {
                        path: "reset-password",
                        element: <ResetPasswordPage />
                    },

                    {
                        path: "*",
                        element: <NotFound />
                    },
                ]
            },

            {
                // No auth, no dashboard chrome — a client opens this straight
                // from an emailed link. Sibling of /invite/auth/worker below,
                // all direct children of the bare RootLayout.
                path: "q/:token",
                element: <PublicQuotePage />,
            },
            {
                path: "/invite",
                element: <InvitationLayout />,
                children: [
                    // {
                    //     index: true,
                    //     element: <Navigate to="accept" replace />,
                    // },
                    {
                        path: "accept",
                        element: (
                            <AcceptInvitePage />
                        ),
                    },

                    {
                        path: "new-user",
                        element: (
                            <NewUserInvitePage />
                        ),
                    },

                    {
                        path: "existing-user",
                        element: (
                            <ExistingUserInvitePage />
                        ),
                    },

                    {
                        path: "success",
                        element: (
                            <InvitationSuccessPage />
                        ),
                    },

                    {
                        path: "status/:status",
                        element: (
                            <InvitationStatusPage />
                        ),
                    },
                ],
            },
            {
                path: "worker",
                element: <WorkerAppLayout />,
                loader: workerRouteLoader(queryClient),
                errorElement: <ErrorElement />,
                children: [
                    {
                        index: true,
                        element: <HomeScreen />,
                        // Same query as /worker/profile's loader — reused as-is
                        // so it actually awaits ensureQueryData (workerDashboardstats
                        // itself is just query options, not a loader function).
                        loader: workerProfileLoader
                    },
                    {
                        path: "jobs",
                        element: <WorkerJobLayout />,
                        children: [
                            {
                                index: true,
                                element: <Navigate to={"/worker/jobs/my-jobs"} replace />
                            },
                            {
                                loader: workerLoader(queryClient),
                                path: "my-jobs",
                                element: <JobsScreen />
                            }, {

                                path: "recurring-jobs",
                                element: <RecurringAssignmentPage />,
                                loader: recurringAssignmentsLoader(queryClient)
                            }, {
                                path: "open-shifts",
                                element: <OpenShiftsPage />,
                                loader: openShiftsLoader(queryClient)
                            }
                        ]
                    }, {
                        path: "profile",
                        element: <ProfileScreen />,
                        loader: workerProfileLoader
                    },
                    {
                        path: "profile/notifications",
                        element: <NotificationPreferencesScreen />,
                        loader: notificationPreferencesLoader(queryClient)
                    },
                    {
                        path: "profile/edit",
                        element: <EditProfileScreen />
                    },
                    {
                        path: "profile/download-time-sheet",
                        element: <DownloadTimesheetScreen />
                    },
                    {
                        path: "profile/documents",
                        element: <WorkerDocumentsScreen />
                    },
                    {
                        path: "profile/time-off",
                        element: <WorkerTimeOffScreen />
                    },
                    {
                        path: "profile/earnings",
                        element: <EarningsScreen />
                    },
                    {
                        path: "profile/overtime",
                        element: <OvertimeScreen />
                    },
                    {
                        path: "profile/work-hub",
                        element: <WorkHubScreen />
                    },
                    {
                        path: "profile/contact-manager",
                        element: <ContactManagerScreen />
                    },
                    {
                        path: "profile/team",
                        element: <TeamDirectoryScreen />
                    },
                    {
                        path: "profile/locations",
                        element: <WorkLocationsScreen />
                    },
                    {
                        path: "schedule",
                        element: <ScheduleScreen />
                    },
                    {
                        path: "jobs/:id",
                        element: <JobDetailScreen />,
                        loader: singleWorkerJobLoader,
                        errorElement: <ErrorElement />,

                    },
                    {
                        path: "clock",
                        element: <ClockScreen />,
                        loader: clockLoader,
                        errorElement: <ErrorElement />,

                    }, {
                        path: "clock/no-active-job",
                        element: <NoActiveShift />
                    },
                    {
                        path: "help",
                        element: <HelpCentreScreen />
                    },
                    {
                        path: "help/:articleSlug",
                        element: <HelpArticleScreen />
                    },
                    {
                        path: "*",
                        element: <NotFound />
                    }
                ]
            },
            {
                // Deliberately its own top-level route tree, not nested under
                // DashboardLayout — see PlatformLayout.tsx: the platform
                // console is a separate app area with its own sidebar/gate,
                // not a reskinned customer dashboard page. Lazy-loaded, same
                // reasoning as /reports: an internal, rarely-used section
                // shouldn't add to every visitor's main bundle.
                path: "platform",
                lazy: () =>
                    import("@/layouts/PlatformLayout").then((m) => ({
                        Component: m.default,
                        loader: m.platformLoader(queryClient),
                    })),
                errorElement: <ErrorElement />,
                children: [
                    {
                        index: true,
                        lazy: () =>
                            import("@/pages/platform/PlatformOverview").then((m) => ({
                                Component: m.PlatformOverview,
                                loader: m.platformOverviewLoader(queryClient),
                            })),
                    },
                    {
                        path: "companies",
                        lazy: () =>
                            import("@/pages/platform/PlatformCompanies").then((m) => ({
                                Component: m.PlatformCompanies,
                                loader: m.platformCompaniesLoader(queryClient),
                            })),
                    },
                    {
                        path: "companies/:companyId",
                        lazy: () =>
                            import("@/pages/platform/PlatformCompanyDetail").then((m) => ({
                                Component: m.PlatformCompanyDetail,
                                loader: m.platformCompanyDetailLoader(queryClient),
                            })),
                    },
                    {
                        path: "users",
                        lazy: () =>
                            import("@/pages/platform/PlatformUsers").then((m) => ({
                                Component: m.PlatformUsers,
                                loader: m.platformUsersLoader(queryClient),
                            })),
                    },
                    {
                        // Subscriptions/Trials/Usage/Emails have no backend yet
                        // (no billing provider, no trial tracking, no
                        // cross-company telemetry/email rollup) — these are
                        // static preview screens, hence no loader.
                        path: "subscriptions",
                        lazy: () =>
                            import("@/pages/platform/PlatformSubscriptions").then((m) => ({
                                Component: m.PlatformSubscriptions,
                            })),
                    },
                    {
                        path: "trials",
                        lazy: () =>
                            import("@/pages/platform/PlatformTrials").then((m) => ({
                                Component: m.PlatformTrials,
                            })),
                    },
                    {
                        path: "usage",
                        lazy: () =>
                            import("@/pages/platform/PlatformUsage").then((m) => ({
                                Component: m.PlatformUsage,
                                loader: m.platformUsageLoader(queryClient),
                            })),
                    },
                    {
                        path: "emails",
                        lazy: () =>
                            import("@/pages/platform/PlatformEmails").then((m) => ({
                                Component: m.PlatformEmails,
                                loader: m.platformEmailsLoader(queryClient),
                            })),
                    },
                    {
                        path: "users/:userId",
                        lazy: () =>
                            import("@/pages/platform/PlatformUserDetail").then((m) => ({
                                Component: m.PlatformUserDetail,
                                loader: m.platformUserDetailLoader(queryClient),
                            })),
                    },
                    {
                        path: "audit",
                        lazy: () =>
                            import("@/pages/platform/PlatformAudit").then((m) => ({
                                Component: m.PlatformAudit,
                                loader: m.platformAuditLoader(queryClient),
                            })),
                    },
                    {
                        path: "system",
                        lazy: () =>
                            import("@/pages/platform/PlatformSystem").then((m) => ({
                                Component: m.PlatformSystem,
                                loader: m.platformSystemLoader(queryClient),
                            })),
                    },
                    {
                        path: "errors",
                        lazy: () =>
                            import("@/pages/platform/PlatformErrors").then((m) => ({
                                Component: m.PlatformErrors,
                                loader: m.platformErrorsLoader(queryClient),
                            })),
                    },
                    {
                        path: "admins",
                        lazy: () =>
                            import("@/pages/platform/PlatformAdmins").then((m) => ({
                                Component: m.PlatformAdmins,
                                loader: m.platformAdminsLoader(queryClient),
                            })),
                    },
                    {
                        path: "announcements",
                        lazy: () =>
                            import("@/pages/platform/PlatformAnnouncements").then((m) => ({
                                Component: m.PlatformAnnouncements,
                                loader: m.platformAnnouncementsLoader(queryClient),
                            })),
                    },
                    {
                        path: "*",
                        element: <NotFound />,
                    },
                ],
            },
            {
                path: "account/suspended",
                element: <SuspendedAccountPage />
            },

            {
                // Outside every layout (DashboardLayout/PlatformLayout/
                // WorkerAppLayout) — must render even while every protected
                // loader is 503ing. See customFetch.ts's response
                // interceptor, which hard-redirects here.
                path: "maintenance",
                element: <MaintenancePage />
            },

            {
                path: "*",
                element: <NotFound />
            },

        ]
    }

]);