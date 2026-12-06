import { randomUUID } from 'node:crypto'
import { and, desc, eq, gte, lte } from 'drizzle-orm'
import type { getDatabase } from '../db'
import {
  fundamentalStreakDailyRecords,
  fundamentalStreakMonthlyQuotas,
  fundamentalStreakStates,
  fundamentalStreakTransactions,
  users,
} from '../db/schema'
import { getJakartaDate } from '../utils/fundamental-daily'
import {
  completeStreakDay,
  getRestoreEligibility,
  reconcileMissedStreakDays,
  restoreStreakDay,
  seedStreakFromCompletedRecords,
  streakMonth,
  type FundamentalStreakModel,
  type FundamentalStreakQuota,
  type FundamentalStreakRecord,
} from '../utils/fundamental-streak'

type Database = ReturnType<typeof getDatabase>
type Transaction = Parameters<Parameters<Database['transaction']>[0]>[0]

const FREEZE_LIMIT = 5
const RESTORE_LIMIT = 2

async function ensureMonthlyQuota(tx: Transaction, userId: string, month: string) {
  const [created] = await tx.insert(fundamentalStreakMonthlyQuotas).values({
    userId,
    yearMonth: month,
  }).onConflictDoNothing().returning()

  if (created) {
    await tx.insert(fundamentalStreakTransactions).values({
      transactionId: randomUUID(),
      userId,
      transactionType: 'monthly_reset',
      relatedDate: `${month}-01`,
      yearMonth: month,
    }).onConflictDoNothing()
  }

  const [quota] = await tx.select().from(fundamentalStreakMonthlyQuotas)
    .where(and(
      eq(fundamentalStreakMonthlyQuotas.userId, userId),
      eq(fundamentalStreakMonthlyQuotas.yearMonth, month),
    )).for('update').limit(1)
  if (!quota) throw new Error('Kuota bulanan streak gagal dimuat.')
  return quota
}

async function ensureStreakState(tx: Transaction, userId: string) {
  await tx.insert(fundamentalStreakStates).values({ userId }).onConflictDoNothing()
  const [state] = await tx.select().from(fundamentalStreakStates)
    .where(eq(fundamentalStreakStates.userId, userId)).for('update').limit(1)
  if (!state) throw new Error('Status streak Fundamental Daily gagal dimuat.')
  return state
}

async function loadModel(tx: Transaction, userId: string): Promise<{
  model: FundamentalStreakModel
  initialRecords: Map<string, FundamentalStreakRecord>
  initialQuotas: Record<string, FundamentalStreakQuota>
}> {
  const state = await ensureStreakState(tx, userId)
  const records = await tx.select().from(fundamentalStreakDailyRecords)
    .where(eq(fundamentalStreakDailyRecords.userId, userId))
  const quotas = await tx.select().from(fundamentalStreakMonthlyQuotas)
    .where(eq(fundamentalStreakMonthlyQuotas.userId, userId))
  const modelRecords = records.map(record => ({
    date: record.recordDate,
    status: record.status as FundamentalStreakRecord['status'],
    resultId: record.resultId,
  }))
  const modelQuotas = Object.fromEntries(quotas.map(quota => [
    quota.yearMonth,
    { freezeUsed: quota.freezeUsed, restoreUsed: quota.restoreUsed },
  ])) as Record<string, FundamentalStreakQuota>
  const initialRecords = new Map(modelRecords.map(record => [record.date, record]))

  return {
    model: {
      records: modelRecords,
      quotas: modelQuotas,
      currentStreak: state.currentStreak,
      longestStreak: state.longestStreak,
      lastCompletedDate: state.lastCompletedDate,
      status: state.status as FundamentalStreakModel['status'],
    },
    initialRecords,
    initialQuotas: modelQuotas,
  }
}

async function persistModel(
  tx: Transaction,
  userId: string,
  model: FundamentalStreakModel,
  initialRecords: Map<string, FundamentalStreakRecord>,
  initialQuotas: Record<string, FundamentalStreakQuota>,
) {
  const changedToFrozen: FundamentalStreakRecord[] = []
  const newRecords: FundamentalStreakRecord[] = []
  const changedRecords: FundamentalStreakRecord[] = []
  for (const record of model.records) {
    const previous = initialRecords.get(record.date)
    if (!previous) {
      newRecords.push(record)
      if (record.status === 'frozen') changedToFrozen.push(record)
      continue
    }
    if (previous.status !== record.status) {
      changedRecords.push(record)
      if (record.status === 'frozen') changedToFrozen.push(record)
    }
    if (record.status === 'completed' && record.resultId && !previous.resultId) {
      await tx.update(fundamentalStreakDailyRecords)
        .set({ resultId: record.resultId })
        .where(and(
          eq(fundamentalStreakDailyRecords.userId, userId),
          eq(fundamentalStreakDailyRecords.recordDate, record.date),
        ))
    }
  }
  if (newRecords.length) {
    await tx.insert(fundamentalStreakDailyRecords).values(newRecords.map(record => ({
      userId,
      recordDate: record.date,
      status: record.status,
      resultId: record.resultId ?? null,
    }))).onConflictDoNothing()
  }
  for (const record of changedRecords) {
    const previous = initialRecords.get(record.date)
    await tx.update(fundamentalStreakDailyRecords)
      .set({ status: record.status, resultId: record.resultId ?? previous?.resultId ?? null })
      .where(and(
        eq(fundamentalStreakDailyRecords.userId, userId),
        eq(fundamentalStreakDailyRecords.recordDate, record.date),
      ))
  }

  const changedMonths = new Set([
    ...Object.keys(initialQuotas),
    ...Object.keys(model.quotas),
  ])
  for (const month of changedMonths) {
    const current = model.quotas[month] ?? { freezeUsed: 0, restoreUsed: 0 }
    const previous = initialQuotas[month]
    if (previous?.freezeUsed === current.freezeUsed && previous.restoreUsed === current.restoreUsed) continue
    if (!previous && current.freezeUsed === 0 && current.restoreUsed === 0) continue
    if (!previous) await ensureMonthlyQuota(tx, userId, month)
    await tx.update(fundamentalStreakMonthlyQuotas)
      .set({ freezeUsed: current.freezeUsed, restoreUsed: current.restoreUsed })
      .where(and(
        eq(fundamentalStreakMonthlyQuotas.userId, userId),
        eq(fundamentalStreakMonthlyQuotas.yearMonth, month),
      ))
  }

  if (changedToFrozen.length) {
    await tx.insert(fundamentalStreakTransactions).values(changedToFrozen.map(record => ({
      transactionId: randomUUID(),
      userId,
      transactionType: 'freeze_used',
      relatedDate: record.date,
      yearMonth: streakMonth(record.date),
    }))).onConflictDoNothing()
  }

  const longestStreak = Math.max(model.longestStreak, model.currentStreak)
  await tx.update(fundamentalStreakStates)
    .set({
      currentStreak: model.currentStreak,
      longestStreak,
      lastCompletedDate: model.lastCompletedDate,
      status: model.status,
      updatedAt: new Date(),
    })
    .where(eq(fundamentalStreakStates.userId, userId))
}

async function lockUser(tx: Transaction, userId: string) {
  const [user] = await tx.select({ id: users.id }).from(users)
    .where(eq(users.id, userId)).for('update').limit(1)
  if (!user) throw new Error('Sesi pengguna tidak valid.')
}

export async function syncFundamentalStreakCompletion(
  tx: Transaction,
  userId: string,
  date: string,
  resultId: string,
) {
  const loaded = await loadModel(tx, userId)
  const seeded = seedStreakFromCompletedRecords(loaded.model)
  const reconciled = reconcileMissedStreakDays(seeded, date)
  const completed = completeStreakDay(reconciled, date, resultId)
  await persistModel(tx, userId, completed, loaded.initialRecords, loaded.initialQuotas)
}

export async function getFundamentalStreakSnapshot(
  db: Database,
  userId: string,
  selectedMonth: string,
  today = getJakartaDate(),
) {
  return db.transaction(async (tx) => {
    await lockUser(tx, userId)
    const loaded = await loadModel(tx, userId)
    const seeded = seedStreakFromCompletedRecords(loaded.model)
    const reconciled = reconcileMissedStreakDays(seeded, today)
    const quotas = { ...reconciled.quotas }
    const currentMonth = streakMonth(today)
    const currentQuota = await ensureMonthlyQuota(tx, userId, currentMonth)
    quotas[currentMonth] = { freezeUsed: currentQuota.freezeUsed, restoreUsed: currentQuota.restoreUsed }
    const model = { ...reconciled, quotas }
    await persistModel(tx, userId, model, loaded.initialRecords, loaded.initialQuotas)

    const persistedState = await tx.select().from(fundamentalStreakStates)
      .where(eq(fundamentalStreakStates.userId, userId)).limit(1)
    const currentQuotaRow = await tx.select().from(fundamentalStreakMonthlyQuotas)
      .where(and(
        eq(fundamentalStreakMonthlyQuotas.userId, userId),
        eq(fundamentalStreakMonthlyQuotas.yearMonth, currentMonth),
      )).limit(1)
    const monthStart = `${selectedMonth}-01`
    const monthEnd = `${selectedMonth}-${new Date(Date.UTC(
      Number(selectedMonth.slice(0, 4)),
      Number(selectedMonth.slice(5, 7)),
      0,
    )).getUTCDate().toString().padStart(2, '0')}`
    const calendarRecords = await tx.select({
      date: fundamentalStreakDailyRecords.recordDate,
      status: fundamentalStreakDailyRecords.status,
    }).from(fundamentalStreakDailyRecords)
      .where(and(
        eq(fundamentalStreakDailyRecords.userId, userId),
        gte(fundamentalStreakDailyRecords.recordDate, monthStart),
        lte(fundamentalStreakDailyRecords.recordDate, monthEnd),
      ))
      .orderBy(fundamentalStreakDailyRecords.recordDate)
    const transactions = await tx.select({
      type: fundamentalStreakTransactions.transactionType,
      date: fundamentalStreakTransactions.relatedDate,
      month: fundamentalStreakTransactions.yearMonth,
      createdAt: fundamentalStreakTransactions.createdAt,
    }).from(fundamentalStreakTransactions)
      .where(eq(fundamentalStreakTransactions.userId, userId))
      .orderBy(desc(fundamentalStreakTransactions.createdAt))
      .limit(40)
    const finalModel = {
      ...model,
      currentStreak: persistedState[0]?.currentStreak ?? model.currentStreak,
      longestStreak: persistedState[0]?.longestStreak ?? model.longestStreak,
    }
    const eligibility = getRestoreEligibility(finalModel, today)
    const quota = currentQuotaRow[0]

    return {
      date: today,
      currentStreak: finalModel.currentStreak,
      longestStreak: finalModel.longestStreak,
      status: finalModel.status,
      todayStatus: finalModel.records.find(record => record.date === today)?.status ?? 'pending',
      restore: {
        ...eligibility,
        message: restoreReasonMessage(eligibility.reason),
      },
      quota: {
        month: currentMonth,
        freezeUsed: quota?.freezeUsed ?? 0,
        freezeAvailable: FREEZE_LIMIT - (quota?.freezeUsed ?? 0),
        freezeLimit: FREEZE_LIMIT,
        restoreUsed: quota?.restoreUsed ?? 0,
        restoreAvailable: RESTORE_LIMIT - (quota?.restoreUsed ?? 0),
        restoreLimit: RESTORE_LIMIT,
      },
      calendar: { month: selectedMonth, records: calendarRecords },
      transactions,
    }
  })
}

export async function restoreFundamentalStreak(db: Database, userId: string, today = getJakartaDate()) {
  return db.transaction(async (tx) => {
    await lockUser(tx, userId)
    const loaded = await loadModel(tx, userId)
    const seeded = seedStreakFromCompletedRecords(loaded.model)
    const reconciled = reconcileMissedStreakDays(seeded, today)
    const currentMonth = streakMonth(today)
    const currentQuota = await ensureMonthlyQuota(tx, userId, currentMonth)
    const model = {
      ...reconciled,
      quotas: {
        ...reconciled.quotas,
        [currentMonth]: { freezeUsed: currentQuota.freezeUsed, restoreUsed: currentQuota.restoreUsed },
      },
    }
    const restored = restoreStreakDay(model, today)
    if (!restored.eligibility.eligible || !restored.eligibility.date) {
      return { restored: false, eligibility: restored.eligibility, message: restoreReasonMessage(restored.eligibility.reason) }
    }
    await persistModel(tx, userId, restored.model, loaded.initialRecords, loaded.initialQuotas)
    await tx.insert(fundamentalStreakTransactions).values({
      transactionId: randomUUID(),
      userId,
      transactionType: 'restore_used',
      relatedDate: restored.eligibility.date,
      yearMonth: currentMonth,
    }).onConflictDoNothing()
    return { restored: true, restoredDate: restored.eligibility.date }
  })
}

export function restoreReasonMessage(reason: ReturnType<typeof getRestoreEligibility>['reason']) {
  const messages = {
    available: 'Pulihkan streak dengan satu Streak Freeze.',
    no_missed_day: 'Tidak ada hari terlewat untuk dipulihkan.',
    outside_window: 'Periode Restore 2 hari kalender telah berakhir.',
    no_prior_streak: 'Tidak ada streak sebelumnya yang dapat dipulihkan.',
    freeze_unavailable: 'Streak Freeze tidak tersedia.',
    restore_quota_exhausted: 'Batas Restore bulan ini sudah tercapai.',
  } satisfies Record<ReturnType<typeof getRestoreEligibility>['reason'], string>
  return messages[reason]
}
