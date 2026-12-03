import { createError, defineEventHandler, getQuery, getRouterParam } from 'h3'
import { executeAppAction } from '../../services/app-data'
import { requireAuthSession } from '../../utils/auth-session'

const READ_ACTIONS = new Set([
  'health',
  'getSettings',
  'listApplications',
  'listTryouts',
  'listSessions',
  'listActivityTypes',
  'listSchedule',
])

export default defineEventHandler(async (event) => {
  const action = getRouterParam(event, 'action') || ''
  if (!READ_ACTIONS.has(action)) {
    throw createError({ statusCode: 404, statusMessage: 'Read action not found.' })
  }
  if (action === 'health') return executeAppAction(action, getQuery(event))
  const session = await requireAuthSession(event)
  return executeAppAction(action, getQuery(event), session.user.id)
})
