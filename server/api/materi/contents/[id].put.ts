import { eq } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam, readBody } from 'h3'
import { getDatabase } from '../../../db'
import { materiContents, materiFolders } from '../../../db/schema'
import { requireAuthSession } from '../../../utils/auth-session'
import { validateMateriContent } from '../../../utils/materi'

export default defineEventHandler(async (event) => {
  await requireAuthSession(event)
  const id = getRouterParam(event, 'id')
  const body = await readBody<Record<string, unknown>>(event)
  if (!id || !body || typeof body !== 'object' || Array.isArray(body) || typeof body.folderId !== 'string') {
    throw createError({ statusCode: 400, statusMessage: 'Permintaan konten tidak valid.' })
  }
  const content = validateMateriContent(body)
  const db = getDatabase()
  const [folder] = await db.select({ id: materiFolders.folderId }).from(materiFolders)
    .where(eq(materiFolders.folderId, body.folderId)).limit(1)
  if (!folder) throw createError({ statusCode: 404, statusMessage: 'Folder tidak ditemukan.' })
  const [updated] = await db.update(materiContents).set({
    folderId: folder.id,
    ...content,
    updatedAt: new Date(),
  }).where(eq(materiContents.contentId, id)).returning()
  if (!updated) throw createError({ statusCode: 404, statusMessage: 'Materi tidak ditemukan.' })
  return updated
})
