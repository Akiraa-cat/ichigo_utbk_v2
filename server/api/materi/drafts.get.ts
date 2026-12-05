import { and, desc, eq } from 'drizzle-orm'
import { defineEventHandler } from 'h3'
import { getDatabase } from '../../db'
import { materiDrafts } from '../../db/schema'
import { requireAuthSession } from '../../utils/auth-session'
import { parseMateriContentData } from '../../utils/materi'

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const drafts = await getDatabase().select().from(materiDrafts)
    .where(and(eq(materiDrafts.userId, session.user.id), eq(materiDrafts.status, 'draft')))
    .orderBy(desc(materiDrafts.updatedAt))
  return drafts.map(draft => ({
    draftId: draft.draftId,
    folderId: draft.folderId,
    topic: draft.topic,
    title: draft.title,
    contentData: parseMateriContentData(draft.contentData),
    status: draft.status,
    updatedAt: draft.updatedAt,
  }))
})
