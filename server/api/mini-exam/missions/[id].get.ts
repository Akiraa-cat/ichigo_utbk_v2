import { createError, defineEventHandler, getRouterParam } from 'h3'
import { getMiniExamMissionDetail } from '../../../services/mini-exam'
import { requireAuthSession } from '../../../utils/auth-session'

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const missionId = getRouterParam(event, 'id')
  if (!missionId) throw createError({ statusCode: 400, statusMessage: 'ID misi Mini Exam tidak valid.' })
  return getMiniExamMissionDetail(missionId, session.user.id)
})
