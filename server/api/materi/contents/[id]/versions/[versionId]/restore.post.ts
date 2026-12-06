import { randomUUID } from 'node:crypto'
import { and, desc, eq } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam } from 'h3'
import { getDatabase } from '../../../../../../db'
import { materiContentVersions, materiContents } from '../../../../../../db/schema'
import { requireAuthSession } from '../../../../../../utils/auth-session'
import { validateMateriLatex } from '../../../../../../utils/materi-latex'

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const contentId = getRouterParam(event, 'id')
  const versionId = getRouterParam(event, 'versionId')
  if (!contentId || !versionId) throw createError({ statusCode: 400, statusMessage: 'Versi materi tidak valid.' })
  const now = new Date()

  return getDatabase().transaction(async (tx) => {
    const [current] = await tx.select().from(materiContents)
      .where(and(
        eq(materiContents.contentId, contentId),
        eq(materiContents.ownerId, session.user.id),
      ))
      .for('update')
      .limit(1)
    if (!current) throw createError({ statusCode: 404, statusMessage: 'Materi tidak ditemukan.' })

    const [version] = await tx.select().from(materiContentVersions)
      .where(and(
        eq(materiContentVersions.versionId, versionId),
        eq(materiContentVersions.contentId, contentId),
      ))
      .limit(1)
    if (!version) throw createError({ statusCode: 404, statusMessage: 'Versi materi tidak ditemukan.' })
    if (validateMateriLatex(version.contentData).length) {
      throw createError({ statusCode: 422, statusMessage: 'Versi ini memiliki notasi matematika yang perlu diperbaiki dan tidak dapat dipulihkan.' })
    }

    const [latestVersion] = await tx.select({ versionNumber: materiContentVersions.versionNumber })
      .from(materiContentVersions)
      .where(eq(materiContentVersions.contentId, contentId))
      .orderBy(desc(materiContentVersions.versionNumber))
      .limit(1)
    await tx.insert(materiContentVersions).values({
      versionId: randomUUID(),
      contentId,
      createdBy: session.user.id,
      versionNumber: (latestVersion?.versionNumber || 0) + 1,
      title: current.title,
      contentData: current.contentData,
      reviewStatus: current.reviewStatus,
      changeSummary: `Versi aktif sebelum pemulihan versi ${version.versionNumber}.`,
      createdAt: now,
    })
    const [restored] = await tx.update(materiContents).set({
      title: version.title,
      contentData: version.contentData,
      reviewStatus: version.reviewStatus,
      updatedAt: now,
    }).where(and(
      eq(materiContents.contentId, contentId),
      eq(materiContents.ownerId, session.user.id),
    )).returning()
    if (!restored) throw createError({ statusCode: 500, statusMessage: 'Versi materi gagal dipulihkan.' })
    return restored
  })
})
