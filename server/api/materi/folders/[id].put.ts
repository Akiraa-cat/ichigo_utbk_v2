import { and, eq } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam, readBody } from 'h3'
import { getDatabase } from '../../../db'
import { materiFolders } from '../../../db/schema'
import { requireAuthSession } from '../../../utils/auth-session'
import { validateFolderName } from '../../../utils/materi'

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const id = getRouterParam(event, 'id')
  const body = await readBody<Record<string, unknown>>(event)
  if (!id || !body || typeof body !== 'object' || Array.isArray(body)) {
    throw createError({ statusCode: 400, statusMessage: 'Permintaan folder tidak valid.' })
  }
  const [folder] = await getDatabase().update(materiFolders).set({
    name: validateFolderName(body.name),
    description: typeof body.description === 'string' ? body.description.trim().slice(0, 500) || null : null,
    updatedAt: new Date(),
  }).where(and(
    eq(materiFolders.folderId, id),
    eq(materiFolders.ownerId, session.user.id),
  )).returning()
  if (!folder) throw createError({ statusCode: 404, statusMessage: 'Folder tidak ditemukan.' })
  return folder
})
