import assert from 'node:assert/strict'
import test from 'node:test'
import { calendarFilterOptions, matchesCalendarEntities } from '../src/components/calendar/entityFilters.ts'
import { findIssues } from '../src/components/calendar/calendarUtils.ts'

const all = { clientId: '', workerId: '', siteId: '' }
const job = (id, client, site, workers, overrides = {}) => ({
  _id: id, title: id, date: '2027-01-01', startTime: '10:00', endTime: '12:00',
  status: 'published', requiredWorkers: 1, client, site, workers, ...overrides,
})
const clientA = { _id: 'client-a', name: 'Client A' }
const clientB = { _id: 'client-b', name: 'Client B' }
const worker = { _id: 'assignment-a', worker: 'worker-a', fullname: 'Alex', status: 'accepted' }
const first = job('one', clientA, 'site-a', [worker], { siteSnapshot: { name: 'Site A' } })
const second = job('two', clientB, 'site-b', [{ ...worker, _id: 'assignment-b' }], { startTime: '11:00' })
const third = job('three', clientA, 'site-b', [{ worker: 'worker-b', fullname: 'Blair', status: 'cancelled' }], { status: 'cancelled' })
const unassigned = job('four', null, null, [])

test('all filters are optional and combined using AND', () => {
  const jobs = [first, second, third, unassigned]
  assert.deepEqual(jobs.filter(j => matchesCalendarEntities(j, all)), jobs)
  assert.deepEqual(jobs.filter(j => matchesCalendarEntities(j, { ...all, clientId: 'client-a' })), [first, third])
  assert.deepEqual(jobs.filter(j => matchesCalendarEntities(j, { ...all, workerId: 'worker-a' })), [first, second])
  assert.deepEqual(jobs.filter(j => matchesCalendarEntities(j, { ...all, siteId: 'site-b' })), [second, third])
  assert.deepEqual(jobs.filter(j => matchesCalendarEntities(j, { clientId: 'client-a', workerId: 'worker-a', siteId: 'site-a' })), [first])
  assert.deepEqual(jobs.filter(j => matchesCalendarEntities(j, { clientId: 'client-a', workerId: 'worker-a', siteId: 'site-b' })), [])
})

test('worker filters match worker identity rather than assignment ID and retain cancelled history', () => {
  assert.equal(matchesCalendarEntities(first, { ...all, workerId: 'assignment-a' }), false)
  assert.equal(matchesCalendarEntities(third, { ...all, workerId: 'worker-b' }), true)
  assert.equal(matchesCalendarEntities(unassigned, { ...all, workerId: 'worker-b' }), false)
})

test('directory and historical options are deduplicated, sorted and retained in empty ranges', () => {
  const directory = {
    clients: [{ id: 'client-a', name: 'New Client A' }, { id: 'client-c', name: 'Client C' }],
    workers: [{ id: 'worker-c', name: 'Chris' }],
    sites: [{ id: 'site-c', name: 'Site C' }],
  }
  const options = calendarFilterOptions([first, second, third], directory)
  assert.deepEqual(options.clients, [
    { id: 'client-b', name: 'Client B' }, { id: 'client-c', name: 'Client C' }, { id: 'client-a', name: 'New Client A' },
  ])
  assert.deepEqual(options.workers.map(option => option.id), ['worker-a', 'worker-b', 'worker-c'])
  assert.equal(options.sites.find(option => option.id === 'site-a')?.name, 'Site A')
  assert.ok(options.sites.some(option => option.id === 'site-b'))
  assert.deepEqual(calendarFilterOptions([], directory).sites, directory.sites)
})

test('cross-client overlaps still flag the filtered client job', () => {
  const jobs = [first, second, third]
  const visible = jobs.filter(j => matchesCalendarEntities(j, { ...all, clientId: 'client-a' }))
  const companyIssues = findIssues(jobs)
  assert.ok(visible.some(j => companyIssues.get(j._id)?.some(issue => issue.kind === 'conflict')))
  assert.ok(companyIssues.get(first._id)?.some(issue => issue.detail.includes(second.title)))
  assert.equal(findIssues(visible).has(first._id), false)
})

test('a recurring filter scopes the calendar without hiding external conflicts', () => {
  const recurring = { ...first, recurringJob: 'schedule-a' }
  assert.equal(matchesCalendarEntities(recurring, { ...all, recurringJobId: 'schedule-a' }), true)
  assert.equal(matchesCalendarEntities(second, { ...all, recurringJobId: 'schedule-a' }), false)
  const issues = findIssues([recurring, second])
  assert.deepEqual(issues.get('one').find(i => i.kind === 'conflict').relatedJobId, 'two')
  assert.equal(issues.get('two').find(i => i.kind === 'conflict').workerId, 'worker-a')
})
