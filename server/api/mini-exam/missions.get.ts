import { defineEventHandler, getQuery } from 'h3'
import { listMiniExamMissions } from '../../services/mini-exam'
import { requireAuthSession } from '../../utils/auth-session'

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const query = getQuery(event)
  return listMiniExamMissions(session.user.id, query.level, query.domain, query.page)
})
