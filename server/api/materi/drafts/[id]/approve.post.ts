import { randomUUID } from 'node:crypto'
import { and, eq } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam } from 'h3'
import { getDatabase } from '../../../../db'
import { materiContents, materiDrafts } from '../../../../db/schema'
import { requireAuthSession } from '../../../../utils/auth-session'
import { parseMateriContentData } from '../../../../utils/materi'

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const draftId = getRouterParam(event, 'id')
  if (!draftId) throw createError({ statusCode: 400, statusMessage: 'Draf tidak valid.' })
  const db = getDatabase()

  return db.transaction(async (tx) => {
    const [draft] = await tx.select().from(materiDrafts)
      .where(and(eq(materiDrafts.draftId, draftId), eq(materiDrafts.userId, session.user.id)))
      .for('update')
      .limit(1)
    if (!draft) throw createError({ statusCode: 404, statusMessage: 'Draf tidak ditemukan.' })

    if (draft.status === 'approved' && draft.publishedContentId) {
      const [existing] = await tx.select().from(materiContents)
        .where(eq(materiContents.contentId, draft.publishedContentId))
        .limit(1)
      if (existing) return { ...existing, contentData: parseMateriContentData(existing.contentData) }
      throw createError({ statusCode: 409, statusMessage: 'Materi hasil persetujuan sudah tidak tersedia.' })
    }
    if (draft.status !== 'draft') throw createError({ statusCode: 409, statusMessage: 'Draf ini sudah ditolak.' })

    const now = new Date()
    const contentId = randomUUID()
    const [content] = await tx.insert(materiContents).values({
      contentId,
      folderId: draft.folderId,
      contentType: 'lesson',
      title: draft.title,
      contentData: draft.contentData,
      reviewStatus: 'review_required',
      createdAt: now,
      updatedAt: now,
    }).returning()
    if (!content) throw createError({ statusCode: 500, statusMessage: 'Materi yang disetujui gagal disimpan.' })
    await tx.update(materiDrafts).set({
      status: 'approved',
      publishedContentId: contentId,
      updatedAt: now,
    }).where(eq(materiDrafts.draftId, draftId))
    return { ...content, contentData: parseMateriContentData(content.contentData) }
  })
})
