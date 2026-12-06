import { createError, defineEventHandler, readBody } from 'h3'
import { startMiniExamAttempt } from '../../services/mini-exam'
import { requireAuthSession } from '../../utils/auth-session'

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const body = await readBody<Record<string, unknown>>(event)
  if (typeof body?.missionId !== 'string' || !body.missionId.trim()) {
    throw createError({ statusCode: 400, statusMessage: 'ID misi Mini Exam tidak valid.' })
  }
  return startMiniExamAttempt(body.missionId, session.user.id)
})
