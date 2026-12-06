import { and, asc, eq, isNull, or } from 'drizzle-orm'
import { defineEventHandler } from 'h3'
import { getDatabase } from '../db'
import { materiContents, materiFolders } from '../db/schema'
import { requireAuthSession } from '../utils/auth-session'
import { parseMateriContentData } from '../utils/materi'

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const db = getDatabase()
  const [folders, contents] = await Promise.all([
    db.select().from(materiFolders)
      .where(or(isNull(materiFolders.ownerId), eq(materiFolders.ownerId, session.user.id)))
      .orderBy(asc(materiFolders.sortOrder), asc(materiFolders.name)),
    db.select().from(materiContents)
      .where(and(
        eq(materiContents.contentType, 'lesson'),
        or(isNull(materiContents.ownerId), eq(materiContents.ownerId, session.user.id)),
      ))
      .orderBy(asc(materiContents.sortOrder), asc(materiContents.title)),
  ])
  return {
    folders: folders.map(folder => ({ ...folder, canManage: folder.ownerId === session.user.id })),
    contents: contents.map(content => ({
      ...content,
      contentData: parseMateriContentData(content.contentData),
      canManage: content.ownerId === session.user.id,
    })),
  }
})
