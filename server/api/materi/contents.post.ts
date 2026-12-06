import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { createError, defineEventHandler, readBody } from 'h3'
import { getDatabase } from '../../db'
import { materiContents, materiFolders } from '../../db/schema'
import { requireAuthSession } from '../../utils/auth-session'
import { validateMateriContent } from '../../utils/materi'

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const body = await readBody<Record<string, unknown>>(event)
  if (!body || typeof body !== 'object' || Array.isArray(body) || typeof body.folderId !== 'string') {
    throw createError({ statusCode: 400, statusMessage: 'Folder dan konten wajib dipilih.' })
  }
  const content = validateMateriContent(body)
  const db = getDatabase()
  const [folder] = await db.select({ id: materiFolders.folderId, ownerId: materiFolders.ownerId }).from(materiFolders)
    .where(eq(materiFolders.folderId, body.folderId)).limit(1)
  if (!folder) throw createError({ statusCode: 404, statusMessage: 'Folder tidak ditemukan.' })
  if (folder.ownerId && folder.ownerId !== session.user.id) {
    throw createError({ statusCode: 404, statusMessage: 'Folder tidak ditemukan.' })
  }
  const [saved] = await db.insert(materiContents).values({
    contentId: randomUUID(),
    ownerId: session.user.id,
    folderId: folder.id,
    ...content,
    createdAt: new Date(),
    updatedAt: new Date(),
  }).returning()
  if (!saved) throw createError({ statusCode: 500, statusMessage: 'Materi gagal disimpan.' })
  return saved
})
