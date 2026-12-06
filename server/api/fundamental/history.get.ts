import { and, desc, eq } from 'drizzle-orm'
import { defineEventHandler } from 'h3'
import { getDatabase } from '../../db'
import { fundamentalDailyResults, fundamentalQuestionPackages } from '../../db/schema'
import { parseFundamentalJson } from '../../services/fundamental-daily'
import { getFundamentalStreakSnapshot } from '../../services/fundamental-streak'
import { getJakartaDate, type FundamentalAnswerDetail } from '../../utils/fundamental-daily'
import { requireAuthSession } from '../../utils/auth-session'

export default defineEventHandler(async (event) => {
  const authSession = await requireAuthSession(event)
  const db = getDatabase()
  const results = await db.select({
    resultId: fundamentalDailyResults.resultId,
    date: fundamentalQuestionPackages.packageDate,
    correctCount: fundamentalDailyResults.correctCount,
    incorrectCount: fundamentalDailyResults.incorrectCount,
    unansweredCount: fundamentalDailyResults.unansweredCount,
    accuracy: fundamentalDailyResults.accuracy,
    durationSeconds: fundamentalDailyResults.durationSeconds,
    mode: fundamentalDailyResults.mode,
    completionStatus: fundamentalDailyResults.completionStatus,
    answerDetails: fundamentalDailyResults.answerDetails,
    submittedAt: fundamentalDailyResults.submittedAt,
  }).from(fundamentalDailyResults)
    .innerJoin(fundamentalQuestionPackages, eq(fundamentalQuestionPackages.packageId, fundamentalDailyResults.packageId))
    .where(eq(fundamentalDailyResults.userId, authSession.user.id))
    .orderBy(desc(fundamentalDailyResults.submittedAt))
  const streak = await getFundamentalStreakSnapshot(db, authSession.user.id, getJakartaDate().slice(0, 7))

  const trend = results.slice(0, 30).reverse().map(result => ({
    resultId: result.resultId,
    date: result.date,
    accuracy: result.accuracy,
    score: result.correctCount,
  }))
  const categoryStats = new Map<string, { category: string; correct: number; total: number }>()
  for (const result of results) {
    const details = parseFundamentalJson<FundamentalAnswerDetail[]>(result.answerDetails, [])
    for (const detail of details) {
      const current = categoryStats.get(detail.categoryKey) ?? { category: detail.category, correct: 0, total: 0 }
      current.total++
      if (detail.status === 'correct') current.correct++
      categoryStats.set(detail.categoryKey, current)
    }
  }
  return {
    history: results.map(({ answerDetails: _details, ...result }) => result),
    statistics: results.length === 0 ? null : {
      completedCount: results.length,
      averageAccuracy: Math.round(results.reduce((total, result) => total + result.accuracy, 0) / results.length * 100) / 100,
      averageDurationSeconds: Math.round(results.reduce((total, result) => total + result.durationSeconds, 0) / results.length),
      totalQuestionsWorked: results.reduce((total, result) => total + result.correctCount + result.incorrectCount, 0),
      streak: streak.currentStreak,
      bestCategory: bestCategory(categoryStats, 'best'),
      needsWorkCategory: bestCategory(categoryStats, 'needsWork'),
    },
    trend,
  }
})

function bestCategory(
  categories: Map<string, { category: string; correct: number; total: number }>,
  direction: 'best' | 'needsWork',
) {
  const ranked = [...categories.entries()]
    .map(([key, value]) => ({ key, category: value.category, accuracy: Math.round(value.correct / value.total * 10000) / 100, attempts: value.total }))
    .sort((a, b) => direction === 'best' ? b.accuracy - a.accuracy : a.accuracy - b.accuracy)
  return ranked[0] ?? null
}
