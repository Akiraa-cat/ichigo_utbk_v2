import { and, desc, eq } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam } from 'h3'
import { getDatabase } from '../../../../db'
import { materiContentVersions, materiContents } from '../../../../db/schema'
import { requireAuthSession } from '../../../../utils/auth-session'

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const contentId = getRouterParam(event, 'id')
  if (!contentId) throw createError({ statusCode: 400, statusMessage: 'Materi tidak valid.' })
  const db = getDatabase()
  const [content] = await db.select({
    contentId: materiContents.contentId,
    title: materiContents.title,
    contentData: materiContents.contentData,
    reviewStatus: materiContents.reviewStatus,
    updatedAt: materiContents.updatedAt,
  }).from(materiContents).where(and(
    eq(materiContents.contentId, contentId),
    eq(materiContents.ownerId, session.user.id),
  )).limit(1)
  if (!content) throw createError({ statusCode: 404, statusMessage: 'Riwayat materi tidak ditemukan.' })

  const versions = await db.select({
    versionId: materiContentVersions.versionId,
    versionNumber: materiContentVersions.versionNumber,
    title: materiContentVersions.title,
    contentData: materiContentVersions.contentData,
    reviewStatus: materiContentVersions.reviewStatus,
    changeSummary: materiContentVersions.changeSummary,
    createdAt: materiContentVersions.createdAt,
  }).from(materiContentVersions)
    .where(eq(materiContentVersions.contentId, contentId))
    .orderBy(desc(materiContentVersions.versionNumber))
  return { current: content, versions }
})
