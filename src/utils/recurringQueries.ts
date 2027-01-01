import customFetch from '@/utils/customFetch'
import type { RecurringDetail } from '@/utils/recurring'

export type RecurringScheduleDoc = Omit<RecurringDetail, 'occurrences'>

export const recurringJobDetailQuery = (id: string) => ({
    queryKey: ['recurring-job', id],
    queryFn: async () => {
        const { data } = await customFetch.get<{
            schedule: RecurringScheduleDoc
            occurrences: RecurringDetail['occurrences']
            // Optional only to support a frontend deployed before the updated API.
            cancellableUpcomingCount?: number
        }>(`/recurring-jobs/${id}`)
        return data
    },
})
