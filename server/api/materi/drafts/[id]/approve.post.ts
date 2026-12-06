import { randomUUID } from 'node:crypto'
import { and, desc, eq } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam } from 'h3'
import { getDatabase } from '../../../../db'
import { materiContentVersions, materiContents, materiDrafts } from '../../../../db/schema'
import { requireAuthSession } from '../../../../utils/auth-session'
import { validateMateriLatex } from '../../../../utils/materi-latex'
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
        .where(and(
          eq(materiContents.contentId, draft.publishedContentId),
          eq(materiContents.ownerId, session.user.id),
        ))
        .limit(1)
      if (existing) return { ...existing, contentData: parseMateriContentData(existing.contentData) }
      throw createError({ statusCode: 409, statusMessage: 'Materi hasil persetujuan sudah tidak tersedia.' })
    }
    if (draft.status !== 'draft') throw createError({ statusCode: 409, statusMessage: 'Draf ini sudah ditolak.' })

    const contentData = parseMateriContentData(draft.contentData)
    const mathErrors = validateMateriLatex(contentData)
    if (mathErrors.length || contentData.mathReviewStatus === 'review_required') {
      throw createError({
        statusCode: 422,
        statusMessage: 'Rumus pada materi perlu diperbaiki sebelum dapat disetujui. Gunakan Revisi untuk memperbaikinya.',
      })
    }

    const now = new Date()
    let content: typeof materiContents.$inferSelect | undefined
    if (draft.revisionTargetContentId) {
      const [current] = await tx.select().from(materiContents)
        .where(and(
          eq(materiContents.contentId, draft.revisionTargetContentId),
          eq(materiContents.ownerId, session.user.id),
        ))
        .for('update')
        .limit(1)
      if (!current) throw createError({ statusCode: 404, statusMessage: 'Materi revisi tidak ditemukan.' })
      if (draft.revisionTargetUpdatedAt
        && current.updatedAt?.getTime() !== draft.revisionTargetUpdatedAt.getTime()) {
        throw createError({ statusCode: 409, statusMessage: 'Materi berubah setelah revisi dimulai. Buka ulang materi dan buat revisi terbaru.' })
      }

      const [latestVersion] = await tx.select({ versionNumber: materiContentVersions.versionNumber })
        .from(materiContentVersions)
        .where(eq(materiContentVersions.contentId, current.contentId))
        .orderBy(desc(materiContentVersions.versionNumber))
        .limit(1)
      await tx.insert(materiContentVersions).values({
        versionId: randomUUID(),
        contentId: current.contentId,
        createdBy: session.user.id,
        versionNumber: (latestVersion?.versionNumber || 0) + 1,
        title: current.title,
        contentData: current.contentData,
        reviewStatus: current.reviewStatus,
        changeSummary: draft.revisionInstructions || 'Versi sebelum revisi AI.',
        createdAt: now,
      })
      const [updated] = await tx.update(materiContents).set({
        title: draft.title,
        contentData,
        reviewStatus: 'review_required',
        updatedAt: now,
      }).where(and(
        eq(materiContents.contentId, current.contentId),
        eq(materiContents.ownerId, session.user.id),
      )).returning()
      content = updated
    } else {
      const [created] = await tx.insert(materiContents).values({
        contentId: randomUUID(),
        ownerId: session.user.id,
        folderId: draft.folderId,
        contentType: 'lesson',
        title: draft.title,
        contentData,
        reviewStatus: 'review_required',
        createdAt: now,
        updatedAt: now,
      }).returning()
      content = created
    }

    if (!content) throw createError({ statusCode: 500, statusMessage: 'Materi yang disetujui gagal disimpan.' })
    await tx.update(materiDrafts).set({
      status: 'approved',
      publishedContentId: content.contentId,
      updatedAt: now,
    }).where(eq(materiDrafts.draftId, draftId))
    return { ...content, contentData: parseMateriContentData(content.contentData) }
  })
})
