import { and, desc, eq } from 'drizzle-orm'
import { defineEventHandler, getQuery } from 'h3'
import { getDatabase } from '../../db'
import { materiDrafts } from '../../db/schema'
import { requireAuthSession } from '../../utils/auth-session'
import { parseMateriContentData } from '../../utils/materi'

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const folderId = typeof getQuery(event).folderId === 'string' ? String(getQuery(event).folderId) : null
  const filters = [
    eq(materiDrafts.userId, session.user.id),
    eq(materiDrafts.status, 'draft'),
    ...(folderId ? [eq(materiDrafts.folderId, folderId)] : []),
  ]
  const drafts = await getDatabase().select().from(materiDrafts)
    .where(and(...filters))
    .orderBy(desc(materiDrafts.updatedAt))
  return drafts.map(draft => ({
    draftId: draft.draftId,
    folderId: draft.folderId,
    subjectName: draft.subjectName,
    folderPath: draft.folderPath,
    folderDescription: draft.folderDescription,
    topic: draft.topic,
    description: draft.description,
    depth: draft.depth,
    language: draft.language,
    title: draft.title,
    contentData: parseMateriContentData(draft.contentData),
    revisionSourceContentId: draft.revisionSourceContentId,
    revisionTargetContentId: draft.revisionTargetContentId,
    revisionScope: draft.revisionScope,
    revisionSectionIndex: draft.revisionSectionIndex,
    status: draft.status,
    updatedAt: draft.updatedAt,
  }))
})
