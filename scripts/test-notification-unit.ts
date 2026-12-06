import assert from 'node:assert/strict'
import {
  getLocalDate,
  isInternalDestination,
  normalizeSecondTime,
} from '../server/services/notification-engine'

assert.equal(normalizeSecondTime('08:00', '18:00'), 18 * 60)
assert.equal(normalizeSecondTime('19:30', '21:30'), 20 * 60)
assert.equal(normalizeSecondTime('19:30', '19:00'), 19 * 60 + 31)
assert.equal(isInternalDestination('/fundamental'), true)
assert.equal(isInternalDestination('/agenda/session?date=2026-12-06&scheduleId=abc'), true)
assert.equal(isInternalDestination('https://evil.example/path'), false)
assert.equal(isInternalDestination('//evil.example/path'), false)
assert.equal(isInternalDestination('/api/notifications/test'), false)
assert.equal(getLocalDate('Asia/Jakarta', new Date('2026-12-06T08:30:00.000Z')), '2026-12-06')

console.log('Notification unit tests passed.')
