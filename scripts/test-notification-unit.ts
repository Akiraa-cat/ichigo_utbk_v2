import assert from 'node:assert/strict'
import {
  createNotificationIdempotencyKey,
  getLocalDate,
  getDueReminderSequence,
  isInternalDestination,
  isNotificationSystemEnabled,
  normalizeSecondTime,
  sendTestNotification,
  wasReminderMissedDuringPause,
} from '../server/services/notification-engine'
import { isAuthorizedNotificationSchedulerRequest } from '../server/utils/notification-scheduler-auth'
import { createServer } from 'node:http'
import { createApp, toNodeListener } from 'h3'
import runGet from '../server/api/notifications/run.get'
import runPost from '../server/api/notifications/run.post'

assert.equal(normalizeSecondTime('08:00', '18:00'), 18 * 60)
assert.equal(normalizeSecondTime('19:30', '21:30'), 20 * 60)
assert.equal(normalizeSecondTime('19:30', '19:00'), 19 * 60 + 31)
assert.equal(normalizeSecondTime('20:30', '21:00'), 20 * 60)
assert.equal(getDueReminderSequence(19 * 60 + 30, 19 * 60, 19 * 60 + 30), 2)
assert.equal(getDueReminderSequence(20 * 60 + 30, 20 * 60 + 30, 20 * 60), 1)
assert.equal(getDueReminderSequence(20 * 60, 20 * 60 + 30, 20 * 60), null)
assert.equal(
  wasReminderMissedDuringPause('2026-12-06', 8 * 60, new Date('2026-12-06T01:30:00.000Z')),
  true,
)
assert.equal(
  wasReminderMissedDuringPause('2026-12-06', 18 * 60, new Date('2026-12-06T01:30:00.000Z')),
  false,
)
assert.equal(
  wasReminderMissedDuringPause('2026-12-07', 8 * 60, new Date('2026-12-06T01:30:00.000Z')),
  false,
)
assert.equal(isInternalDestination('/fundamental'), true)
assert.equal(isInternalDestination('/agenda/session?date=2026-12-06&scheduleId=abc'), true)
assert.equal(isInternalDestination('https://evil.example/path'), false)
assert.equal(isInternalDestination('//evil.example/path'), false)
assert.equal(isInternalDestination('/api/notifications/test'), false)
assert.equal(getLocalDate('Asia/Jakarta', new Date('2026-12-06T08:30:00.000Z')), '2026-12-06')
assert.equal(
  createNotificationIdempotencyKey('user-1', 'fundamental_daily', '2026-12-06', 1, new Date('2026-12-06T08:30:00.000Z')),
  createNotificationIdempotencyKey('user-1', 'fundamental_daily', '2026-12-06', 1, new Date('2026-12-06T09:00:00.000Z')),
)
assert.notEqual(
  createNotificationIdempotencyKey('user-1', 'fundamental_daily', '2026-12-06', 1, new Date('2026-12-06T08:30:00.000Z')),
  createNotificationIdempotencyKey('user-1', 'fundamental_daily', '2026-12-06', 2, new Date('2026-12-06T08:30:00.000Z')),
)
assert.equal(isAuthorizedNotificationSchedulerRequest('Bearer scheduler-secret', 'scheduler-secret'), true)
assert.equal(isAuthorizedNotificationSchedulerRequest('scheduler-secret', 'scheduler-secret'), false)
assert.equal(isAuthorizedNotificationSchedulerRequest('Bearer wrong-secret', 'scheduler-secret'), false)
assert.equal(isAuthorizedNotificationSchedulerRequest('Bearer scheduler-secret', undefined), false)

const previousNotificationSetting = process.env.NOTIFICATIONS_ENABLED
process.env.NOTIFICATIONS_ENABLED = 'false'
assert.equal(isNotificationSystemEnabled(), false)
await assert.rejects(sendTestNotification('test-user'), /dijeda sementara/)
assert.equal(await (await import('../server/services/notification-engine')).getNotificationSystemStatus(), false)
process.env.NOTIFICATIONS_ENABLED = 'true'
assert.equal(isNotificationSystemEnabled(), true)
if (previousNotificationSetting === undefined) delete process.env.NOTIFICATIONS_ENABLED
else process.env.NOTIFICATIONS_ENABLED = previousNotificationSetting

process.env.CRON_SECRET = 'notification-unit-test-secret'
const app = createApp()
app.use('/api/notifications/run', async (event) => {
  if (event.node.req.method === 'POST') return runPost(event)
  return runGet(event)
})
const server = createServer(toNodeListener(app))
await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
const address = server.address()
assert.ok(address && typeof address !== 'string')
try {
  const endpoint = `http://127.0.0.1:${address.port}/api/notifications/run`
  const unauthorized = await fetch(endpoint, { method: 'POST' })
  assert.equal(unauthorized.status, 401)
  const invalidAuthorization = await fetch(endpoint, {
    method: 'POST',
    headers: { authorization: 'Bearer wrong-secret' },
  })
  assert.equal(invalidAuthorization.status, 401)
  delete process.env.CRON_SECRET
  const missingConfiguration = await fetch(endpoint, { method: 'POST' })
  assert.equal(missingConfiguration.status, 503)
} finally {
  await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()))
  delete process.env.CRON_SECRET
}

console.log('Notification unit tests passed.')
