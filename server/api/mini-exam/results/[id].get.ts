import { createError, defineEventHandler, getRouterParam } from 'h3'
import { getMiniExamResult } from '../../../services/mini-exam'
import { requireAuthSession } from '../../../utils/auth-session'

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const attemptId = getRouterParam(event, 'id')
  if (!attemptId) throw createError({ statusCode: 400, statusMessage: 'ID hasil Mini Exam tidak valid.' })
  return getMiniExamResult(attemptId, session.user.id)
})
