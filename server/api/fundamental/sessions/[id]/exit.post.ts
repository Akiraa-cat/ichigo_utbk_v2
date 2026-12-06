import { and, eq, inArray } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam } from 'h3'
import { getDatabase } from '../../../../db'
import { fundamentalDailySessions } from '../../../../db/schema'
import { requireAuthSession } from '../../../../utils/auth-session'

export default defineEventHandler(async (event) => {
  const authSession = await requireAuthSession(event)
  const sessionId = getRouterParam(event, 'id')
  if (!sessionId) throw createError({ statusCode: 400, statusMessage: 'ID sesi tidak valid.' })
  const db = getDatabase()
  const [session] = await db.select().from(fundamentalDailySessions)
    .where(and(
      eq(fundamentalDailySessions.sessionId, sessionId),
      eq(fundamentalDailySessions.userId, authSession.user.id),
    )).limit(1)
  if (!session) throw createError({ statusCode: 404, statusMessage: 'Sesi Fundamental Daily tidak ditemukan.' })

  const status = session.mode === 'flexible' ? 'paused' : 'abandoned'
  await db.update(fundamentalDailySessions)
    .set({
      status,
      completedAt: session.mode === 'challenge' ? new Date() : null,
      ...(session.mode === 'challenge' ? { answers: {} } : {}),
    })
    .where(and(
      eq(fundamentalDailySessions.sessionId, sessionId),
      eq(fundamentalDailySessions.userId, authSession.user.id),
      inArray(fundamentalDailySessions.status, ['in_progress', 'paused']),
    ))
  return { status }
})
