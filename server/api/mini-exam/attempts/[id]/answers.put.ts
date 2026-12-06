import { createError, defineEventHandler, getRouterParam, readBody } from 'h3'
import { saveMiniExamAnswer } from '../../../../services/mini-exam'
import { requireAuthSession } from '../../../../utils/auth-session'

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const attemptId = getRouterParam(event, 'id')
  if (!attemptId) throw createError({ statusCode: 400, statusMessage: 'ID sesi Mini Exam tidak valid.' })
  const body = await readBody<Record<string, unknown>>(event)
  return saveMiniExamAnswer(attemptId, session.user.id, body?.questionId, body?.selectedOption)
})
