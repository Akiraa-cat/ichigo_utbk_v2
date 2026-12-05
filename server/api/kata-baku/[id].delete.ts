import { and, eq, isNull } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam } from 'h3'
import { getDatabase } from '../../db'
import { kataBakuPairs } from '../../db/schema'
import { requireAuthSession } from '../../utils/auth-session'

export default defineEventHandler(async (event) => {
  await requireAuthSession(event)
  const pairId = getRouterParam(event, 'id')
  if (!pairId) throw createError({ statusCode: 400, statusMessage: 'Pasangan kata tidak valid.' })
  const [archived] = await getDatabase().update(kataBakuPairs).set({
    archivedAt: new Date(),
    updatedAt: new Date(),
  }).where(and(eq(kataBakuPairs.pairId, pairId), isNull(kataBakuPairs.archivedAt))).returning({
    pairId: kataBakuPairs.pairId,
  })
  if (!archived) throw createError({ statusCode: 404, statusMessage: 'Pasangan kata tidak ditemukan.' })
  return { pairId: archived.pairId, archived: true }
})
