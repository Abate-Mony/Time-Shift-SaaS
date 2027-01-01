import assert from 'node:assert/strict'
import test from 'node:test'
import { recurringScheduleLink, hasRecurringStopIntent, withoutRecurringStopIntent, describeRecurrence } from '../src/utils/recurring.ts'

test('view and stop links point at the same recurring details route', () => {
  const path = '/jobs/recurring/recurring-job-detail/schedule-123'
  assert.equal(recurringScheduleLink('schedule-123'), path)
  assert.equal(recurringScheduleLink('schedule-123', true), path + '?action=stop')
  assert.equal(recurringScheduleLink('a/b', true), '/jobs/recurring/recurring-job-detail/a%2Fb?action=stop')
})
test('stop intent is consumed once and unrelated query parameters survive', () => {
  assert.equal(hasRecurringStopIntent('?action=stop&rd_from=jobs'), true)
  assert.equal(hasRecurringStopIntent('?action=view'), false)
  assert.equal(hasRecurringStopIntent(''), false)
  const cleaned = withoutRecurringStopIntent('?action=stop&rd_from=jobs')
  assert.equal(cleaned, '?rd_from=jobs')
  assert.equal(hasRecurringStopIntent(cleaned), false)
  assert.equal(withoutRecurringStopIntent('?action=stop'), '')
})
test('recurrence description reflects the schedule rather than the current occurrence', () => {
  assert.equal(describeRecurrence({ frequency: 'weekly', interval: 1, daysOfWeek: [2] }), 'Every Tue')
  assert.equal(describeRecurrence({ frequency: 'daily', interval: 2 }), 'Every 2 days')
})
