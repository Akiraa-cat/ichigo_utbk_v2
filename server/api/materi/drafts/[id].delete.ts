import { and, eq } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam } from 'h3'
import { getDatabase } from '../../../db'
import { materiDrafts } from '../../../db/schema'
import { requireAuthSession } from '../../../utils/auth-session'

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const draftId = getRouterParam(event, 'id')
  if (!draftId) throw createError({ statusCode: 400, statusMessage: 'Draf tidak valid.' })

  const db = getDatabase()
  const [draft] = await db.select({ status: materiDrafts.status }).from(materiDrafts)
    .where(and(eq(materiDrafts.draftId, draftId), eq(materiDrafts.userId, session.user.id)))
    .limit(1)
  if (!draft) throw createError({ statusCode: 404, statusMessage: 'Draf tidak ditemukan.' })
  if (draft.status === 'approved') {
    throw createError({ statusCode: 409, statusMessage: 'Materi yang sudah disetujui tidak dapat ditolak sebagai draf.' })
  }
  if (draft.status !== 'declined') {
    await db.update(materiDrafts).set({ status: 'declined', updatedAt: new Date() })
      .where(and(
        eq(materiDrafts.draftId, draftId),
        eq(materiDrafts.userId, session.user.id),
        eq(materiDrafts.status, 'draft'),
      ))
  }
  return { success: true }
})
