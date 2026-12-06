import { and, eq } from 'drizzle-orm'
import { defineEventHandler, readBody } from 'h3'
import { getDatabase } from '../../db'
import { pushSubscriptions } from '../../db/schema'
import { requireAuthSession } from '../../utils/auth-session'

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const body = await readBody<Record<string, unknown>>(event)
  const endpoint = typeof body?.endpoint === 'string' ? body.endpoint : null
  if (!endpoint) return { deleted: 0 }
  const result = await getDatabase().delete(pushSubscriptions).where(and(
    eq(pushSubscriptions.userId, session.user.id),
    eq(pushSubscriptions.endpoint, endpoint),
  ))
  return { deleted: result.rowCount || 0 }
})
