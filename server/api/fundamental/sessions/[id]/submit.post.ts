import { randomUUID } from 'node:crypto'
import { and, eq } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam, readBody, setResponseHeader } from 'h3'
import { getDatabase } from '../../../../db'
import { fundamentalDailyResults, fundamentalDailySessions, fundamentalQuestionPackages, notificationJobs, users } from '../../../../db/schema'
import { parseFundamentalJson } from '../../../../services/fundamental-daily'
import { syncFundamentalStreakCompletion } from '../../../../services/fundamental-streak'
import { requireAuthSession } from '../../../../utils/auth-session'
import {
  getJakartaDate,
  FUNDAMENTAL_GENERATOR_VERSION,
  scoreFundamentalAnswers,
  validateFundamentalPackage,
  type FundamentalQuestion,
} from '../../../../utils/fundamental-daily'

export default defineEventHandler(async (event) => {
  const requestStartedAt = performance.now()
  const authStartedAt = performance.now()
  const authSession = await requireAuthSession(event)
  const authDuration = performance.now() - authStartedAt
  const sessionId = getRouterParam(event, 'id')
  const body = await readBody<Record<string, unknown>>(event)
  if (!sessionId) throw createError({ statusCode: 400, statusMessage: 'ID sesi tidak valid.' })
  const requestedAnswers = body?.answers
  if (requestedAnswers !== undefined && (
    !requestedAnswers || typeof requestedAnswers !== 'object' || Array.isArray(requestedAnswers)
  )) {
    throw createError({ statusCode: 400, statusMessage: 'Format jawaban Fundamental Daily tidak valid.' })
  }
  const challengeAnswers: Record<string, string> = {}
  if (requestedAnswers && typeof requestedAnswers === 'object' && !Array.isArray(requestedAnswers)) {
    for (const [questionId, answer] of Object.entries(requestedAnswers)) {
      if (typeof answer !== 'string' || answer.length > 100) {
        throw createError({ statusCode: 400, statusMessage: 'Jawaban Fundamental Daily tidak valid.' })
      }
      challengeAnswers[questionId] = answer.trim()
    }
  }

  const db = getDatabase()
  let validationDuration = 0
  let scoringDuration = 0
  const transactionStartedAt = performance.now()
  const result = await db.transaction(async (tx) => {
    const [lockedUser] = await tx.select({ id: users.id }).from(users)
      .where(eq(users.id, authSession.user.id)).for('update').limit(1)
    if (!lockedUser) throw createError({ statusCode: 401, statusMessage: 'Sesi pengguna tidak valid.' })

    const [session] = await tx.select().from(fundamentalDailySessions)
      .where(and(
        eq(fundamentalDailySessions.sessionId, sessionId),
        eq(fundamentalDailySessions.userId, authSession.user.id),
      )).for('update').limit(1)
    if (!session) throw createError({ statusCode: 404, statusMessage: 'Sesi Fundamental Daily tidak ditemukan.' })

    const [existingResult] = await tx.select().from(fundamentalDailyResults)
      .where(eq(fundamentalDailyResults.sessionId, sessionId)).limit(1)
    if (existingResult) return { resultId: existingResult.resultId, alreadySubmitted: true }
    if (!['in_progress', 'paused'].includes(session.status)) {
      throw createError({ statusCode: 409, statusMessage: 'Sesi Fundamental Daily tidak dapat diselesaikan.' })
    }
    const [packageRow] = await tx.select().from(fundamentalQuestionPackages)
      .where(eq(fundamentalQuestionPackages.packageId, session.packageId)).limit(1)
    if (!packageRow) throw createError({ statusCode: 500, statusMessage: 'Paket soal Fundamental Daily tidak ditemukan.' })
    const questions = parseFundamentalJson<FundamentalQuestion[] | null>(packageRow.questions, null)
    if (!questions) throw createError({ statusCode: 500, statusMessage: 'Paket soal Fundamental Daily tidak dapat dibaca.' })
    const validationStartedAt = performance.now()
    validateFundamentalPackage(questions, {
      requireLatex: packageRow.generatorVersion >= FUNDAMENTAL_GENERATOR_VERSION,
      validateLatex: false,
    })
    validationDuration = performance.now() - validationStartedAt

    const submittedAt = new Date()
    const expired = session.mode === 'challenge'
      && session.deadlineAt !== null
      && submittedAt.getTime() >= session.deadlineAt.getTime()
    const answers = session.mode === 'flexible'
      ? parseFundamentalJson<Record<string, unknown>>(session.answers, {})
      : challengeAnswers
    const scoringStartedAt = performance.now()
    const scored = scoreFundamentalAnswers(questions, answers)
    scoringDuration = performance.now() - scoringStartedAt
    if (!expired && scored.unansweredCount > 0) {
      throw createError({
        statusCode: 409,
        statusMessage: 'Jawab seluruh soal sebelum mengirim hasil.',
        data: { unanswered: scored.details.filter(detail => detail.status === 'unanswered').map(detail => detail.index) },
      })
    }

    const durationSeconds = Math.max(0, Math.floor(
      (Math.min(submittedAt.getTime(), session.deadlineAt?.getTime() ?? submittedAt.getTime())
        - session.startedAt.getTime()) / 1000,
    ))
    const resultId = randomUUID()
    const resultValues = {
      resultId,
      sessionId,
      userId: authSession.user.id,
      packageId: session.packageId,
      totalQuestions: questions.length,
      correctCount: scored.correctCount,
      incorrectCount: scored.incorrectCount,
      unansweredCount: scored.unansweredCount,
      accuracy: scored.accuracy,
      durationSeconds,
      mode: session.mode,
      completionStatus: expired ? 'expired' : 'completed',
      answerDetails: scored.details,
      submittedAt,
    }
    await tx.insert(fundamentalDailyResults).values(resultValues)
    await tx.update(fundamentalDailySessions)
      .set({
        status: expired ? 'expired' : 'completed',
        completedAt: submittedAt,
        durationSeconds,
        answers: session.mode === 'flexible' ? answers : {},
      })
      .where(eq(fundamentalDailySessions.sessionId, sessionId))
    if (scored.unansweredCount === 0) {
      await syncFundamentalStreakCompletion(tx, authSession.user.id, getJakartaDate(submittedAt), resultId)
      await tx.update(notificationJobs).set({
        deliveryStatus: 'cancelled',
        updatedAt: submittedAt,
      }).where(and(
        eq(notificationJobs.userId, authSession.user.id),
        eq(notificationJobs.notificationType, 'fundamental_daily'),
        eq(notificationJobs.relatedEntityId, getJakartaDate(submittedAt)),
      ))
    }
    return { resultId, alreadySubmitted: false, completionStatus: resultValues.completionStatus }
  })
  const transactionDuration = performance.now() - transactionStartedAt
  setResponseHeader(event, 'Server-Timing', [
    `auth;dur=${authDuration.toFixed(1)}`,
    `package_validation;dur=${validationDuration.toFixed(1)}`,
    `scoring;dur=${scoringDuration.toFixed(1)}`,
    `transaction;dur=${transactionDuration.toFixed(1)}`,
    `total;dur=${(performance.now() - requestStartedAt).toFixed(1)}`,
  ].join(', '))
  return result
})
