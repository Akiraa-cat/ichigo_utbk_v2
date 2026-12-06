import { and, eq, sql } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam, readBody } from 'h3'
import { getDatabase } from '../../../db'
import { fundamentalDailySessions, fundamentalQuestionPackages } from '../../../db/schema'
import { parseFundamentalJson } from '../../../services/fundamental-daily'
import { requireAuthSession } from '../../../utils/auth-session'
import { FUNDAMENTAL_QUESTION_COUNT } from '../../../utils/fundamental-daily'

export default defineEventHandler(async (event) => {
  const authSession = await requireAuthSession(event)
  const sessionId = getRouterParam(event, 'id')
  const body = await readBody<Record<string, unknown>>(event)
  const questionId = typeof body?.questionId === 'string' ? body.questionId : ''
  const answer = typeof body?.answer === 'string' ? body.answer.trim() : ''
  if (!sessionId || !questionId || answer.length > 100) {
    throw createError({ statusCode: 400, statusMessage: 'Jawaban Fundamental Daily tidak valid.' })
  }
  const questionNumber = Number(questionId.slice(-2))
  if (!Number.isInteger(questionNumber) || questionNumber < 1 || questionNumber > FUNDAMENTAL_QUESTION_COUNT) {
    throw createError({ statusCode: 400, statusMessage: 'Nomor soal Fundamental Daily tidak valid.' })
  }

  return getDatabase().transaction(async (tx) => {
    const [session] = await tx.select().from(fundamentalDailySessions)
      .where(and(
        eq(fundamentalDailySessions.sessionId, sessionId),
        eq(fundamentalDailySessions.userId, authSession.user.id),
      )).for('update').limit(1)
    if (!session) throw createError({ statusCode: 404, statusMessage: 'Sesi Fundamental Daily tidak ditemukan.' })
    if (session.mode !== 'flexible' || !['in_progress', 'paused'].includes(session.status)) {
      throw createError({ statusCode: 409, statusMessage: 'Jawaban sesi ini tidak dapat disimpan.' })
    }
    const [packageRow] = await tx.select({
      date: fundamentalQuestionPackages.packageDate,
      version: fundamentalQuestionPackages.generatorVersion,
    }).from(fundamentalQuestionPackages)
      .where(eq(fundamentalQuestionPackages.packageId, session.packageId))
      .limit(1)
    if (!packageRow || questionId !== `${packageRow.date}-v${packageRow.version}-${String(questionNumber).padStart(2, '0')}`) {
      throw createError({ statusCode: 400, statusMessage: 'ID soal tidak sesuai dengan paket latihan.' })
    }
    const currentAnswers = parseFundamentalJson<Record<string, string>>(session.answers, {})
    const updatedAt = parseFundamentalJson<Record<string, string>>(session.answerUpdatedAt, {})
    const answers = { ...(currentAnswers as Record<string, string>), [questionId]: answer }
    const answerUpdatedAt = { ...updatedAt, [questionId]: new Date().toISOString() }
    await tx.update(fundamentalDailySessions)
      .set({ answers, answerUpdatedAt, status: 'in_progress' })
      .where(eq(fundamentalDailySessions.sessionId, sessionId))
    return { saved: true, questionId }
  })
})
