import { eq } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam } from 'h3'
import { getDatabase } from '../../../db'
import { materiFolders } from '../../../db/schema'
import { requireAuthSession } from '../../../utils/auth-session'

export default defineEventHandler(async (event) => {
  await requireAuthSession(event)
  const id = getRouterParam(event, 'id')
  if (!id) throw createError({ statusCode: 400, statusMessage: 'ID folder tidak valid.' })
  const [deleted] = await getDatabase().delete(materiFolders)
    .where(eq(materiFolders.folderId, id)).returning({ folderId: materiFolders.folderId })
  if (!deleted) throw createError({ statusCode: 404, statusMessage: 'Folder tidak ditemukan.' })
  return { deleted: true }
})
