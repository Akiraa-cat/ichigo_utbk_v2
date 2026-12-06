import { and, desc, eq, inArray } from 'drizzle-orm'
import { defineEventHandler } from 'h3'
import { getDatabase } from '../../db'
import { fundamentalDailyResults, fundamentalDailySessions, fundamentalQuestionPackages } from '../../db/schema'
import { ensureFundamentalPackage } from '../../services/fundamental-daily'
import { getFundamentalStreakSnapshot } from '../../services/fundamental-streak'
import { getJakartaDate, toFundamentalQuestionView } from '../../utils/fundamental-daily'
import { requireAuthSession } from '../../utils/auth-session'

export default defineEventHandler(async (event) => {
  const authSession = await requireAuthSession(event)
  const db = getDatabase()
  const date = getJakartaDate()
  const dailyPackage = await ensureFundamentalPackage(db, date)
  const sessions = await db.select({
    sessionId: fundamentalDailySessions.sessionId,
    mode: fundamentalDailySessions.mode,
    status: fundamentalDailySessions.status,
    sessionDate: fundamentalDailySessions.sessionDate,
    startedAt: fundamentalDailySessions.startedAt,
  }).from(fundamentalDailySessions)
    .where(and(
      eq(fundamentalDailySessions.userId, authSession.user.id),
      eq(fundamentalDailySessions.mode, 'flexible'),
      inArray(fundamentalDailySessions.status, ['in_progress', 'paused']),
    ))
    .orderBy(desc(fundamentalDailySessions.startedAt))
    .limit(1)
  const [result] = await db.select({
    resultId: fundamentalDailyResults.resultId,
    accuracy: fundamentalDailyResults.accuracy,
    correctCount: fundamentalDailyResults.correctCount,
    submittedAt: fundamentalDailyResults.submittedAt,
  }).from(fundamentalDailyResults)
    .innerJoin(fundamentalQuestionPackages, eq(fundamentalQuestionPackages.packageId, fundamentalDailyResults.packageId))
    .where(and(
      eq(fundamentalDailyResults.userId, authSession.user.id),
      eq(fundamentalQuestionPackages.packageDate, date),
    ))
    .orderBy(desc(fundamentalDailyResults.submittedAt))
    .limit(1)
  const streak = await getFundamentalStreakSnapshot(db, authSession.user.id, date.slice(0, 7), date)

  return {
    date,
    packageId: dailyPackage.packageId,
    questions: toFundamentalQuestionView(dailyPackage.questions),
    activeSession: sessions[0] ?? null,
    completedResult: result ?? null,
    streak: {
      current: streak.currentStreak,
      longest: streak.longestStreak,
      status: streak.status,
    },
  }
})
