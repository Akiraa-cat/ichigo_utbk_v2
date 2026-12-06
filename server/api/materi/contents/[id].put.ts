import { randomUUID } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { and, desc, eq } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam, readBody } from 'h3'
import { getDatabase } from '../../../db'
import { materiContentVersions, materiContents, materiFolders } from '../../../db/schema'
import { requireAuthSession } from '../../../utils/auth-session'
import { validateMateriContent } from '../../../utils/materi'

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const id = getRouterParam(event, 'id')
  const body = await readBody<Record<string, unknown>>(event)
  if (!id || !body || typeof body !== 'object' || Array.isArray(body) || typeof body.folderId !== 'string') {
    throw createError({ statusCode: 400, statusMessage: 'Permintaan konten tidak valid.' })
  }
  const content = validateMateriContent(body)
  const targetFolderId = body.folderId
  const now = new Date()
  return getDatabase().transaction(async (tx) => {
    const [folder] = await tx.select({ id: materiFolders.folderId, ownerId: materiFolders.ownerId }).from(materiFolders)
      .where(eq(materiFolders.folderId, targetFolderId)).limit(1)
    if (!folder || (folder.ownerId && folder.ownerId !== session.user.id)) {
      throw createError({ statusCode: 404, statusMessage: 'Folder tidak ditemukan.' })
    }

    const [current] = await tx.select().from(materiContents).where(and(
      eq(materiContents.contentId, id),
      eq(materiContents.ownerId, session.user.id),
    )).for('update').limit(1)
    if (!current) throw createError({ statusCode: 404, statusMessage: 'Materi tidak ditemukan.' })

    const nextReviewStatus = body.reviewStatus === undefined ? current.reviewStatus : content.reviewStatus
    const contentChanged = current.title !== content.title
      || !isDeepStrictEqual(current.contentData, content.contentData)
      || current.reviewStatus !== nextReviewStatus
    if (contentChanged) {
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
        changeSummary: 'Versi sebelum diedit pengguna.',
        createdAt: now,
      })
    }

    const [updated] = await tx.update(materiContents).set({
      folderId: folder.id,
      ...content,
      reviewStatus: nextReviewStatus,
      updatedAt: now,
    }).where(and(
      eq(materiContents.contentId, id),
      eq(materiContents.ownerId, session.user.id),
    )).returning()
    if (!updated) throw createError({ statusCode: 404, statusMessage: 'Materi tidak ditemukan.' })
    return updated
  })
})
