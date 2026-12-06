import { createError, defineEventHandler, getRouterParam } from 'h3'
import { submitMiniExamAttempt } from '../../../../services/mini-exam'
import { requireAuthSession } from '../../../../utils/auth-session'

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const attemptId = getRouterParam(event, 'id')
  if (!attemptId) throw createError({ statusCode: 400, statusMessage: 'ID sesi Mini Exam tidak valid.' })
  return submitMiniExamAttempt(attemptId, session.user.id)
})
