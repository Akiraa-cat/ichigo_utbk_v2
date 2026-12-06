import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { createError, defineEventHandler, readBody } from 'h3'
import { getDatabase } from '../../db'
import { materiFolders } from '../../db/schema'
import { requireAuthSession } from '../../utils/auth-session'
import { createFolderSlug, validateFolderName } from '../../utils/materi'

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const body = await readBody<Record<string, unknown>>(event)
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw createError({ statusCode: 400, statusMessage: 'Data folder tidak valid.' })
  }
  const name = validateFolderName(body.name)
  const parentFolderId = body.parentFolderId === null || body.parentFolderId === undefined || body.parentFolderId === ''
    ? null
    : String(body.parentFolderId)
  const db = getDatabase()
  if (parentFolderId) {
    const [parent] = await db.select({ id: materiFolders.folderId, ownerId: materiFolders.ownerId }).from(materiFolders)
      .where(eq(materiFolders.folderId, parentFolderId)).limit(1)
    if (!parent) throw createError({ statusCode: 404, statusMessage: 'Folder induk tidak ditemukan.' })
    if (parent.ownerId && parent.ownerId !== session.user.id) {
      throw createError({ statusCode: 404, statusMessage: 'Folder induk tidak ditemukan.' })
    }
  }
  const id = randomUUID()
  const [folder] = await db.insert(materiFolders).values({
    folderId: id,
    ownerId: session.user.id,
    parentFolderId,
    name,
    slug: createFolderSlug(name, id),
    description: typeof body.description === 'string' ? body.description.trim().slice(0, 500) || null : null,
    createdAt: new Date(),
    updatedAt: new Date(),
  }).returning()
  return folder
})
