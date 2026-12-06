import { defineEventHandler, getQuery } from 'h3'
import { getMiniExamHistory } from '../../services/mini-exam'
import { requireAuthSession } from '../../utils/auth-session'

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const query = getQuery(event)
  return getMiniExamHistory(session.user.id, {
    level: typeof query.level === 'string' ? query.level : undefined,
    domain: typeof query.domain === 'string' ? query.domain : undefined,
    status: typeof query.status === 'string' ? query.status : undefined,
    from: typeof query.from === 'string' ? query.from : undefined,
    through: typeof query.through === 'string' ? query.through : undefined,
    page: typeof query.page === 'string' ? query.page : undefined,
  })
})
