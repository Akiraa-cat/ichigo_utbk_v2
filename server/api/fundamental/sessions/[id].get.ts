import { eq } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam } from 'h3'
import { getDatabase } from '../../../db'
import { fundamentalDailySessions, fundamentalQuestionPackages } from '../../../db/schema'
import { parseFundamentalJson } from '../../../services/fundamental-daily'
import {
  toFundamentalQuestionView,
  type FundamentalQuestion,
} from '../../../utils/fundamental-daily'
import { requireAuthSession } from '../../../utils/auth-session'

export default defineEventHandler(async (event) => {
  const authSession = await requireAuthSession(event)
  const sessionId = getRouterParam(event, 'id')
  if (!sessionId) throw createError({ statusCode: 400, statusMessage: 'ID sesi tidak valid.' })
  const [row] = await getDatabase().select({
    session: fundamentalDailySessions,
    questions: fundamentalQuestionPackages.questions,
  }).from(fundamentalDailySessions)
    .innerJoin(fundamentalQuestionPackages, eq(fundamentalQuestionPackages.packageId, fundamentalDailySessions.packageId))
    .where(eq(fundamentalDailySessions.sessionId, sessionId))
    .limit(1)
  if (!row || row.session.userId !== authSession.user.id) {
    throw createError({ statusCode: 404, statusMessage: 'Sesi Fundamental Daily tidak ditemukan.' })
  }
  if (row.session.status === 'abandoned') {
    throw createError({ statusCode: 410, statusMessage: 'Sesi tantangan ini telah diakhiri.' })
  }
  const questions = parseFundamentalJson<FundamentalQuestion[] | null>(row.questions, null)
  if (!questions) throw createError({ statusCode: 500, statusMessage: 'Paket soal tidak dapat dibaca.' })
  return {
    sessionId: row.session.sessionId,
    date: row.session.sessionDate,
    mode: row.session.mode,
    status: row.session.status,
    startedAt: row.session.startedAt,
    deadlineAt: row.session.deadlineAt,
    timerDurationMinutes: row.session.timerDurationMinutes,
    answers: row.session.mode === 'flexible'
      ? parseFundamentalJson<Record<string, string>>(row.session.answers, {})
      : {},
    questions: toFundamentalQuestionView(questions),
  }
})
