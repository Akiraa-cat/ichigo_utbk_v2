import assert from 'node:assert/strict'
import {
  completeStreakDay,
  getRestoreEligibility,
  reconcileMissedStreakDays,
  restoreStreakDay,
  seedStreakFromCompletedRecords,
  streakMonth,
  type FundamentalStreakModel,
} from '../server/utils/fundamental-streak'

function emptyModel(): FundamentalStreakModel {
  return {
    records: [],
    quotas: {},
    currentStreak: 0,
    longestStreak: 0,
    lastCompletedDate: null,
    status: 'inactive',
  }
}

const firstDay = completeStreakDay(emptyModel(), '2027-01-01', 'result-1')
assert.equal(firstDay.currentStreak, 1)
assert.equal(firstDay.longestStreak, 1)

const nextDay = completeStreakDay(firstDay, '2027-01-02', 'result-2')
assert.equal(nextDay.currentStreak, 2)
assert.equal(nextDay.longestStreak, 2)

const duplicateCompletion = completeStreakDay(nextDay, '2027-01-02', 'duplicate-result')
assert.equal(duplicateCompletion.currentStreak, 2)
assert.equal(duplicateCompletion.records.length, 2, 'a date can only contribute once')
assert.equal(duplicateCompletion.records[1]?.resultId, 'result-2')

const protectedGap = reconcileMissedStreakDays(nextDay, '2027-01-04')
assert.equal(protectedGap.records.find(record => record.date === '2027-01-03')?.status, 'frozen')
assert.equal(protectedGap.currentStreak, 2, 'a Freeze preserves continuity without adding a streak day')
assert.equal(protectedGap.quotas['2027-01']?.freezeUsed, 1)
assert.equal(protectedGap.status, 'frozen')
const resumed = completeStreakDay(protectedGap, '2027-01-04', 'result-4')
assert.equal(resumed.currentStreak, 3)

const exhaustedQuota = {
  ...nextDay,
  quotas: { '2027-01': { freezeUsed: 5, restoreUsed: 0 } },
}
const broken = reconcileMissedStreakDays(exhaustedQuota, '2027-01-04')
assert.equal(broken.records.find(record => record.date === '2027-01-03')?.status, 'missed')
assert.equal(broken.currentStreak, 0)
assert.equal(broken.status, 'inactive')
const restarted = completeStreakDay(broken, '2027-01-04', 'result-4')
assert.equal(restarted.currentStreak, 1, 'a new completion restarts a broken streak at one')

const fiveFreezeDays = reconcileMissedStreakDays(
  completeStreakDay(emptyModel(), '2027-03-01', 'march-result'),
  '2027-03-08',
)
assert.equal(fiveFreezeDays.quotas['2027-03']?.freezeUsed, 5)
assert.equal(fiveFreezeDays.records.filter(record => record.status === 'frozen').length, 5)
assert.equal(fiveFreezeDays.records.filter(record => record.status === 'missed').length, 1)
assert.equal(fiveFreezeDays.currentStreak, 0)

const gapAcrossMonths = {
  ...completeStreakDay(emptyModel(), '2027-01-31', 'jan-result'),
  quotas: { '2027-01': { freezeUsed: 5, restoreUsed: 0 } },
}
const february = reconcileMissedStreakDays(gapAcrossMonths, '2027-02-02')
assert.equal(february.records.find(record => record.date === '2027-02-01')?.status, 'frozen')
assert.equal(february.quotas['2027-02']?.freezeUsed, 1, 'automatic Freeze uses the missed date month quota')
assert.equal(february.currentStreak, 1)
assert.equal(streakMonth('2027-02-01'), '2027-02')

const restoreCandidate = {
  ...completeStreakDay(emptyModel(), '2027-01-29', 'jan-29'),
  quotas: { '2027-01': { freezeUsed: 5, restoreUsed: 0 } },
}
const afterMissAndResume = completeStreakDay(restoreCandidate, '2027-01-31', 'jan-31')
assert.equal(afterMissAndResume.currentStreak, 1)
const beforeRestore = {
  ...afterMissAndResume,
  quotas: {
    ...afterMissAndResume.quotas,
    '2027-02': { freezeUsed: 0, restoreUsed: 0 },
  },
}
const eligibility = getRestoreEligibility(beforeRestore, '2027-02-01')
assert.equal(eligibility.eligible, true)
assert.equal(eligibility.date, '2027-01-30')
const restored = restoreStreakDay(beforeRestore, '2027-02-01')
assert.equal(restored.eligibility.eligible, true)
assert.equal(restored.model.records.find(record => record.date === '2027-01-30')?.status, 'frozen')
assert.equal(restored.model.currentStreak, 2, 'Restore reconnects the prior streak without counting the frozen date')
assert.equal(restored.model.quotas['2027-02']?.freezeUsed, 1)
assert.equal(restored.model.quotas['2027-02']?.restoreUsed, 1)

const nearRestoreLimit = {
  ...beforeRestore,
  quotas: { ...beforeRestore.quotas, '2027-02': { freezeUsed: 4, restoreUsed: 1 } },
}
const secondAllowedRestore = restoreStreakDay(nearRestoreLimit, '2027-02-01')
assert.equal(secondAllowedRestore.model.quotas['2027-02']?.freezeUsed, 5)
assert.equal(secondAllowedRestore.model.quotas['2027-02']?.restoreUsed, 2)

const consecutiveMisses: FundamentalStreakModel = {
  records: [
    { date: '2027-05-01', status: 'completed' },
    { date: '2027-05-02', status: 'missed' },
    { date: '2027-05-03', status: 'missed' },
  ],
  quotas: { '2027-05': { freezeUsed: 0, restoreUsed: 0 } },
  currentStreak: 0,
  longestStreak: 1,
  lastCompletedDate: '2027-05-01',
  status: 'inactive',
}
const multipleEligibility = getRestoreEligibility(consecutiveMisses, '2027-05-04')
assert.equal(multipleEligibility.eligible, true)
assert.equal(multipleEligibility.date, '2027-05-02', 'multiple missed days must be restored in chronological order')
assert.equal(multipleEligibility.pendingDays, 2)
const firstRestore = restoreStreakDay(consecutiveMisses, '2027-05-04')
assert.equal(firstRestore.model.records.find(record => record.date === '2027-05-02')?.status, 'frozen')
const nextEligibility = getRestoreEligibility(firstRestore.model, '2027-05-04')
assert.equal(nextEligibility.eligible, true)
assert.equal(nextEligibility.date, '2027-05-03')
assert.equal(nextEligibility.pendingDays, 1)
const secondRestore = restoreStreakDay(firstRestore.model, '2027-05-04')
assert.equal(secondRestore.model.records.find(record => record.date === '2027-05-03')?.status, 'frozen')
assert.equal(secondRestore.model.currentStreak, 1)
assert.equal(secondRestore.model.quotas['2027-05']?.freezeUsed, 2)
assert.equal(secondRestore.model.quotas['2027-05']?.restoreUsed, 2)
const insufficientRestoreQuota = getRestoreEligibility({
  ...consecutiveMisses,
  quotas: { '2027-05': { freezeUsed: 0, restoreUsed: 1 } },
}, '2027-05-04')
assert.equal(insufficientRestoreQuota.eligible, false)
assert.equal(insufficientRestoreQuota.reason, 'restore_quota_exhausted')

const outsideWindow = getRestoreEligibility(beforeRestore, '2027-02-02')
assert.equal(outsideWindow.eligible, false)
assert.equal(outsideWindow.reason, 'outside_window')
const noFreeze = getRestoreEligibility({
  ...beforeRestore,
  quotas: { ...beforeRestore.quotas, '2027-02': { freezeUsed: 5, restoreUsed: 0 } },
}, '2027-02-01')
assert.equal(noFreeze.eligible, false)
assert.equal(noFreeze.reason, 'freeze_unavailable')
const restoreQuotaUsed = getRestoreEligibility({
  ...beforeRestore,
  quotas: { ...beforeRestore.quotas, '2027-02': { freezeUsed: 0, restoreUsed: 2 } },
}, '2027-02-01')
assert.equal(restoreQuotaUsed.eligible, false)
assert.equal(restoreQuotaUsed.reason, 'restore_quota_exhausted')

const legacySeed = seedStreakFromCompletedRecords({
  ...emptyModel(),
  records: [
    { date: '2027-04-01', status: 'completed' },
    { date: '2027-04-02', status: 'completed' },
    { date: '2027-04-04', status: 'completed' },
  ],
})
assert.equal(legacySeed.currentStreak, 1)
assert.equal(legacySeed.longestStreak, 2)
assert.equal(legacySeed.lastCompletedDate, '2027-04-04')

console.log('Fundamental streak completion, daily Freeze, reset, Restore window, and quota scenarios passed.')
