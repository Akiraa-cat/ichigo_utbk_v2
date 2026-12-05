import { asc, eq } from 'drizzle-orm'
import { defineEventHandler } from 'h3'
import { getDatabase } from '../db'
import { materiContents, materiFolders } from '../db/schema'
import { requireAuthSession } from '../utils/auth-session'
import { parseMateriContentData } from '../utils/materi'

export default defineEventHandler(async (event) => {
  await requireAuthSession(event)
  const db = getDatabase()
  const [folders, contents] = await Promise.all([
    db.select().from(materiFolders).orderBy(asc(materiFolders.sortOrder), asc(materiFolders.name)),
    db.select().from(materiContents)
      .where(eq(materiContents.contentType, 'lesson'))
      .orderBy(asc(materiContents.sortOrder), asc(materiContents.title)),
  ])
  return {
    folders,
    contents: contents.map(content => ({
      ...content,
      contentData: parseMateriContentData(content.contentData),
    })),
  }
})
