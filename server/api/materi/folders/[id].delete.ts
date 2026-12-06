import { and, eq } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam } from 'h3'
import { getDatabase } from '../../../db'
import { materiFolders } from '../../../db/schema'
import { requireAuthSession } from '../../../utils/auth-session'

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const id = getRouterParam(event, 'id')
  if (!id) throw createError({ statusCode: 400, statusMessage: 'ID folder tidak valid.' })
  const [deleted] = await getDatabase().delete(materiFolders)
    .where(and(
      eq(materiFolders.folderId, id),
      eq(materiFolders.ownerId, session.user.id),
    )).returning({ folderId: materiFolders.folderId })
  if (!deleted) throw createError({ statusCode: 404, statusMessage: 'Folder tidak ditemukan.' })
  return { deleted: true }
})
