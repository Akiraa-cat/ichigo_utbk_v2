import { defineEventHandler } from 'h3'
import { executeAppAction } from '../services/app-data'
import { requireAuthSession } from '../utils/auth-session'

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  return executeAppAction('getAppData', {}, session.user.id)
})
