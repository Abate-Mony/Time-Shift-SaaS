import dayjs from 'dayjs'
import utc from 'dayjs/plugin/utc.js'

dayjs.extend(utc)

/** Calendar deep-links use the same UTC date keys as the calendar API. */
export function calendarJobLink(id: string, date: string | Date) {
  const day = dayjs.utc(date).format('YYYY-MM-DD')
  return '/calendar?' + new URLSearchParams({ start: day, end: day, view: 'day', jobId: id })
}

export function calendarEntityLink(key: 'workerId' | 'siteId' | 'recurringJobId', id: string) {
  return '/calendar?' + new URLSearchParams({ [key]: id, view: 'month' })
}
