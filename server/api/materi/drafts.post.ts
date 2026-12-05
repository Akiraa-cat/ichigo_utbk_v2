import { randomUUID } from 'node:crypto'
import { createError, defineEventHandler, readBody } from 'h3'
import { getDatabase } from '../../db'
import { materiDrafts, materiFolders } from '../../db/schema'
import { generateMateriLesson } from '../../services/materi-generation'
import { requireAuthSession } from '../../utils/auth-session'
import { isFolderInBranch, parseMateriContentData, validateMateriDescription, validateMateriTopic } from '../../utils/materi'

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const body = await readBody<Record<string, unknown>>(event)
  if (!body || typeof body !== 'object' || Array.isArray(body) || typeof body.folderId !== 'string') {
    throw createError({ statusCode: 400, statusMessage: 'Pilih folder tujuan dan masukkan topik materi.' })
  }
  const topic = validateMateriTopic(body.topic)
  const description = validateMateriDescription(body.description)
  const db = getDatabase()
  const folders = await db.select({
    folderId: materiFolders.folderId,
    parentFolderId: materiFolders.parentFolderId,
    slug: materiFolders.slug,
  }).from(materiFolders)
  if (!isFolderInBranch(folders, body.folderId, 'matematika')) {
    throw createError({ statusCode: 400, statusMessage: 'Materi AI hanya dapat disimpan di folder Matematika.' })
  }
  const generated = await generateMateriLesson(topic, { description })
  const draftId = randomUUID()
  const now = new Date()
  const [draft] = await db.insert(materiDrafts).values({
    draftId,
    userId: session.user.id,
    folderId: body.folderId,
    topic,
    ...generated,
    status: 'draft',
    createdAt: now,
    updatedAt: now,
  }).returning()
  if (!draft) throw createError({ statusCode: 500, statusMessage: 'Draf materi gagal disimpan.' })
  return {
    draftId: draft.draftId,
    folderId: draft.folderId,
    topic: draft.topic,
    title: draft.title,
    contentData: parseMateriContentData(draft.contentData),
    status: draft.status,
    updatedAt: draft.updatedAt,
  }
})
