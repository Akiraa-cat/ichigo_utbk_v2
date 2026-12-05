import { eq } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam } from 'h3'
import { getDatabase } from '../../../db'
import { materiContents } from '../../../db/schema'
import { requireAuthSession } from '../../../utils/auth-session'

export default defineEventHandler(async (event) => {
  await requireAuthSession(event)
  const id = getRouterParam(event, 'id')
  if (!id) throw createError({ statusCode: 400, statusMessage: 'ID konten tidak valid.' })
  const [deleted] = await getDatabase().delete(materiContents)
    .where(eq(materiContents.contentId, id)).returning({ contentId: materiContents.contentId })
  if (!deleted) throw createError({ statusCode: 404, statusMessage: 'Konten tidak ditemukan.' })
  return { deleted: true }
})
