export type FundamentalStreakStatus = 'active' | 'frozen' | 'inactive'
export type FundamentalStreakDayStatus = 'completed' | 'frozen' | 'missed'

export interface FundamentalStreakRecord {
  date: string
  status: FundamentalStreakDayStatus
  resultId?: string | null
}

export interface FundamentalStreakQuota {
  freezeUsed: number
  restoreUsed: number
}

export interface FundamentalStreakModel {
  records: FundamentalStreakRecord[]
  quotas: Record<string, FundamentalStreakQuota>
  currentStreak: number
  longestStreak: number
  lastCompletedDate: string | null
  status: FundamentalStreakStatus
}

export interface RestoreEligibility {
  eligible: boolean
  date: string | null
  pendingDays: number
  reason: 'available' | 'no_missed_day' | 'outside_window' | 'no_prior_streak' | 'freeze_unavailable' | 'restore_quota_exhausted'
}

export function addStreakDays(date: string, days: number) {
  const value = new Date(`${date}T00:00:00Z`)
  value.setUTCDate(value.getUTCDate() + days)
  return value.toISOString().slice(0, 10)
}

export function streakMonth(date: string) {
  return date.slice(0, 7)
}

export function streakDayDifference(later: string, earlier: string) {
  return Math.round((Date.parse(`${later}T00:00:00Z`) - Date.parse(`${earlier}T00:00:00Z`)) / 86_400_000)
}

function recordMap(records: FundamentalStreakRecord[]) {
  return new Map(records.map(record => [record.date, record]))
}

function streakAt(records: Map<string, FundamentalStreakRecord>, referenceDate: string) {
  let count = 0
  let date = referenceDate
  while (true) {
    const record = records.get(date)
    if (!record || record.status === 'missed') break
    if (record.status === 'completed') count++
    date = addStreakDays(date, -1)
  }
  return count
}

function lastStatus(records: Map<string, FundamentalStreakRecord>, today: string): FundamentalStreakStatus {
  const completedToday = records.get(today)?.status === 'completed'
  const yesterday = addStreakDays(today, -1)
  const current = streakAt(records, completedToday ? today : yesterday)
  if (current === 0) return 'inactive'
  return !completedToday && records.get(yesterday)?.status === 'frozen' ? 'frozen' : 'active'
}

export function reconcileMissedStreakDays(model: FundamentalStreakModel, today: string): FundamentalStreakModel {
  const records = recordMap(model.records)
  const quotas = Object.fromEntries(
    Object.entries(model.quotas).map(([month, quota]) => [month, { ...quota }]),
  ) as Record<string, FundamentalStreakQuota>

  if (model.lastCompletedDate) {
    for (let date = addStreakDays(model.lastCompletedDate, 1); date < today; date = addStreakDays(date, 1)) {
      if (records.has(date)) continue
      const month = streakMonth(date)
      const quota = quotas[month] ?? { freezeUsed: 0, restoreUsed: 0 }
      if (quota.freezeUsed < 5) {
        quota.freezeUsed++
        records.set(date, { date, status: 'frozen' })
      } else {
        records.set(date, { date, status: 'missed' })
      }
      quotas[month] = quota
    }
  }

  const currentStreak = model.lastCompletedDate
    ? streakAt(records, records.get(today)?.status === 'completed' ? today : addStreakDays(today, -1))
    : 0
  return {
    ...model,
    records: [...records.values()].sort((a, b) => a.date.localeCompare(b.date)),
    quotas,
    currentStreak,
    status: lastStatus(records, today),
  }
}

export function seedStreakFromCompletedRecords(model: FundamentalStreakModel): FundamentalStreakModel {
  if (model.lastCompletedDate) return model
  const completed = model.records
    .filter(record => record.status === 'completed')
    .sort((a, b) => a.date.localeCompare(b.date))
  const latest = completed[completed.length - 1]
  if (!latest) return model

  const records = recordMap(completed)
  let currentStreak = 0
  for (let date = latest.date; records.get(date)?.status === 'completed'; date = addStreakDays(date, -1)) {
    currentStreak++
  }

  let longestStreak = 0
  let run = 0
  let previousDate: string | null = null
  for (const record of completed) {
    run = previousDate && addStreakDays(previousDate, 1) === record.date ? run + 1 : 1
    longestStreak = Math.max(longestStreak, run)
    previousDate = record.date
  }

  return {
    ...model,
    currentStreak,
    longestStreak: Math.max(model.longestStreak, longestStreak),
    lastCompletedDate: latest.date,
    status: currentStreak ? 'active' : 'inactive',
  }
}

export function completeStreakDay(
  model: FundamentalStreakModel,
  date: string,
  resultId: string,
): FundamentalStreakModel {
  const reconciled = reconcileMissedStreakDays(model, date)
  const records = recordMap(reconciled.records)
  if (records.get(date)?.status === 'completed') {
    return {
      ...reconciled,
      currentStreak: streakAt(records, reconciled.lastCompletedDate ?? date),
      longestStreak: Math.max(reconciled.longestStreak, streakAt(records, reconciled.lastCompletedDate ?? date)),
    }
  }

  records.set(date, { date, status: 'completed', resultId })
  const lastCompletedDate = !reconciled.lastCompletedDate || date > reconciled.lastCompletedDate
    ? date
    : reconciled.lastCompletedDate
  const currentStreak = streakAt(records, lastCompletedDate)
  return {
    ...reconciled,
    records: [...records.values()].sort((a, b) => a.date.localeCompare(b.date)),
    currentStreak,
    longestStreak: Math.max(reconciled.longestStreak, currentStreak),
    lastCompletedDate,
    status: 'active',
  }
}

export function getRestoreEligibility(model: FundamentalStreakModel, today: string): RestoreEligibility {
  const missedRecords = model.records
    .filter(record => record.status === 'missed')
    .sort((a, b) => a.date.localeCompare(b.date))
  if (!missedRecords.length) return { eligible: false, date: null, pendingDays: 0, reason: 'no_missed_day' }
  const pendingMisses = missedRecords.filter((record) => {
    const ageInDays = streakDayDifference(today, record.date)
    return ageInDays >= 1 && ageInDays <= 2
  })
  if (!pendingMisses.length) {
    return { eligible: false, date: missedRecords[missedRecords.length - 1]!.date, pendingDays: 0, reason: 'outside_window' }
  }
  const missedDay = pendingMisses[0]!
  const records = recordMap(model.records)
  let priorCompletions = 0
  for (let date = addStreakDays(missedDay.date, -1); ; date = addStreakDays(date, -1)) {
    const record = records.get(date)
    if (!record || record.status === 'missed') break
    if (record.status === 'completed') priorCompletions++
  }
  if (priorCompletions === 0) {
    return { eligible: false, date: missedDay.date, pendingDays: pendingMisses.length, reason: 'no_prior_streak' }
  }

  const monthQuota = model.quotas[streakMonth(today)] ?? { freezeUsed: 0, restoreUsed: 0 }
  if (5 - monthQuota.freezeUsed < pendingMisses.length) {
    return { eligible: false, date: missedDay.date, pendingDays: pendingMisses.length, reason: 'freeze_unavailable' }
  }
  if (2 - monthQuota.restoreUsed < pendingMisses.length) {
    return { eligible: false, date: missedDay.date, pendingDays: pendingMisses.length, reason: 'restore_quota_exhausted' }
  }
  return { eligible: true, date: missedDay.date, pendingDays: pendingMisses.length, reason: 'available' }
}

export function restoreStreakDay(model: FundamentalStreakModel, today: string): {
  model: FundamentalStreakModel
  eligibility: RestoreEligibility
} {
  const reconciled = reconcileMissedStreakDays(model, today)
  const eligibility = getRestoreEligibility(reconciled, today)
  if (!eligibility.eligible || !eligibility.date) return { model: reconciled, eligibility }

  const records = recordMap(reconciled.records)
  records.set(eligibility.date, { ...records.get(eligibility.date)!, status: 'frozen' })
  const month = streakMonth(today)
  const quota = { ...(reconciled.quotas[month] ?? { freezeUsed: 0, restoreUsed: 0 }) }
  quota.freezeUsed++
  quota.restoreUsed++
  const quotas = { ...reconciled.quotas, [month]: quota }
  const currentStreak = reconciled.lastCompletedDate
    ? streakAt(records, reconciled.lastCompletedDate)
    : 0
  const status = lastStatus(records, today)

  return {
    model: {
      ...reconciled,
      records: [...records.values()].sort((a, b) => a.date.localeCompare(b.date)),
      quotas,
      currentStreak,
      longestStreak: Math.max(reconciled.longestStreak, currentStreak),
      status,
    },
    eligibility,
  }
}
