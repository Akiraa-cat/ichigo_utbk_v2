import { createError, defineEventHandler, readBody } from 'h3'
import { executeAppAction } from '../services/app-data'
import { requireAuthSession } from '../utils/auth-session'

const ACTIONS = new Set([
  'saveSettings',
  'saveApplication',
  'deleteApplication',
  'saveTryout',
  'deleteTryout',
  'saveSession',
  'deleteSession',
  'saveScheduleEntry',
  'deleteScheduleEntry',
])

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const payload = await readBody(event)
  const action = payload?.action
  if (!ACTIONS.has(action)) {
    throw createError({ statusCode: 400, statusMessage: 'Action API tidak didukung.' })
  }
  return executeAppAction(action, payload, session.user.id)
})
