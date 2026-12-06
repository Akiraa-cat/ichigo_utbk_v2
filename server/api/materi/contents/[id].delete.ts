import { and, eq } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam } from 'h3'
import { getDatabase } from '../../../db'
import { materiContents } from '../../../db/schema'
import { requireAuthSession } from '../../../utils/auth-session'

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const id = getRouterParam(event, 'id')
  if (!id) throw createError({ statusCode: 400, statusMessage: 'ID konten tidak valid.' })
  const [deleted] = await getDatabase().delete(materiContents)
    .where(and(
      eq(materiContents.contentId, id),
      eq(materiContents.ownerId, session.user.id),
    )).returning({ contentId: materiContents.contentId })
  if (!deleted) throw createError({ statusCode: 404, statusMessage: 'Konten tidak ditemukan.' })
  return { deleted: true }
})
