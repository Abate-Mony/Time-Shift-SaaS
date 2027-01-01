import assert from 'node:assert/strict'
import test from 'node:test'
import { canResolveRoster, replacementCandidates, resolvedRoster } from '../src/components/calendar/conflictResolution.ts'
import { calendarJobLink, calendarEntityLink } from '../src/components/calendar/calendarLinks.ts'
const a = { worker: 'a', email: 'a@example.test', fullname: 'A', status: 'accepted' }
const b = { worker: 'b', email: 'b@example.test', fullname: 'B', status: 'pending', payRate: 16, payRateIsCustom: true }
const declined = { worker: 'd', email: 'd@example.test', status: 'declined' }
const job = { status: 'published', date: '2027-01-02', workers: [a,b,declined] }
const candidate = { workerId: 'c', email: 'c@example.test', fullname: 'C', availability: 'available', assigned: false, conflict: false, weeks: [{ overTarget: false }] }

test('only published, not yet worked shifts and eligible assignments may change', () => {
  assert.equal(canResolveRoster(job, 'a', '2027-01-01'), true)
  for (const modified of [{ ...job, status: 'in-progress' }, { ...job, billingStatus: 'invoiced' }, { ...job, date: '2026-12-31' }, { ...job, workers: [{ ...a, checkedInAt: '2027-01-01T10:00:00Z' }, b] }, { ...job, workers: [{ ...a, pendingApproval: true }, b] }]) {
    assert.equal(canResolveRoster(modified, 'a', '2027-01-01'), false)
  }
  assert.equal(canResolveRoster(job, 'd', '2027-01-01'), false)
})
test('replacement excludes assigned, conflicted, unavailable and over-target workers', () => {
  const workers = [candidate, { ...candidate, workerId: 'a' }, { ...candidate, workerId: 'b' }, { ...candidate, workerId: 'e', conflict: true }, { ...candidate, workerId: 'f', availability: 'unset' }, { ...candidate, workerId: 'g', weeks: [{ overTarget: true }] }]
  assert.deepEqual(replacementCandidates(workers, job, 'a'), [candidate])
})
test('replacing or removing preserves other active workers and rates without reviving terminal rows', () => {
  assert.deepEqual(resolvedRoster(job, 'a'), [b])
  const roster = resolvedRoster(job, 'a', candidate)
  assert.deepEqual(roster.map(w => w.worker), ['b', 'c'])
  assert.equal(roster[0], b)
  assert.equal(roster[1].payRateIsCustom, undefined)
})
test('calendar links preserve UTC date and encode entity ids', () => {
  const url = new URL(calendarJobLink('job-a', '2027-01-02T23:00:00Z'), 'https://example.test')
  assert.deepEqual(Object.fromEntries(url.searchParams), { start: '2027-01-02', end: '2027-01-02', view: 'day', jobId: 'job-a' })
  assert.equal(new URL(calendarEntityLink('recurringJobId', 'a & b'), 'https://example.test').searchParams.get('recurringJobId'), 'a & b')
})
