import { randomUUID } from 'node:crypto'
import { and, eq, or, isNull } from 'drizzle-orm'
import { createError, defineEventHandler, readBody } from 'h3'
import { getDatabase } from '../../db'
import { materiContents, materiDrafts, materiFolders } from '../../db/schema'
import { generateMateriLesson } from '../../services/materi-generation'
import { requireAuthSession } from '../../utils/auth-session'
import {
  getMateriFolderContext,
  parseMateriContentData,
  validateMateriDepth,
  validateMateriDescription,
  validateMateriLanguage,
  validateMateriTopic,
} from '../../utils/materi'

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const body = await readBody<Record<string, unknown>>(event)
  if (!body || typeof body !== 'object' || Array.isArray(body) || typeof body.folderId !== 'string') {
    throw createError({ statusCode: 400, statusMessage: 'Pilih folder tujuan dan masukkan topik materi.' })
  }

  const db = getDatabase()
  const sourceContentId = typeof body.sourceContentId === 'string' ? body.sourceContentId : null
  let source: typeof materiContents.$inferSelect | undefined
  if (sourceContentId) {
    const [found] = await db.select().from(materiContents)
      .where(and(
        eq(materiContents.contentId, sourceContentId),
        or(isNull(materiContents.ownerId), eq(materiContents.ownerId, session.user.id)),
      )).limit(1)
    if (!found) throw createError({ statusCode: 404, statusMessage: 'Materi yang akan direvisi tidak ditemukan.' })
    source = found
    if (source.folderId !== body.folderId) {
      throw createError({ statusCode: 400, statusMessage: 'Materi revisi harus tetap berada di folder asal.' })
    }
  }

  const topic = source ? source.title : validateMateriTopic(body.topic)
  const description = validateMateriDescription(body.description)
  const depth = validateMateriDepth(body.depth)
  const language = validateMateriLanguage(body.language)
  const folders = await db.select({
    folderId: materiFolders.folderId,
    parentFolderId: materiFolders.parentFolderId,
    name: materiFolders.name,
    description: materiFolders.description,
    ownerId: materiFolders.ownerId,
  }).from(materiFolders)
    .where(or(isNull(materiFolders.ownerId), eq(materiFolders.ownerId, session.user.id)))
  const targetFolder = folders.find(folder => folder.folderId === body.folderId)
  const context = getMateriFolderContext(folders, body.folderId)
  if (!targetFolder || !context) throw createError({ statusCode: 404, statusMessage: 'Folder tidak ditemukan.' })

  let revision: {
    title: string
    contentData: unknown
    instructions: string
    scope: 'whole' | 'section'
    sectionIndex?: number
  } | undefined
  let revisionScope: 'whole' | 'section' | null = null
  let revisionSectionIndex: number | null = null
  let revisionInstructions: string | null = null
  let revisionTargetContentId: string | null = null
  let revisionTargetUpdatedAt: Date | null = null
  if (source) {
    const scope = body.revisionScope === undefined ? 'whole' : body.revisionScope
    if (scope !== 'whole' && scope !== 'section') {
      throw createError({ statusCode: 400, statusMessage: 'Bagian revisi tidak valid.' })
    }
    if (typeof body.instructions !== 'string' || !body.instructions.trim() || body.instructions.length > 2000) {
      throw createError({ statusCode: 400, statusMessage: 'Instruksi revisi wajib diisi (maksimal 2.000 karakter).' })
    }
    const sourceData = parseMateriContentData(source.contentData)
    let sectionIndex: number | undefined
    if (scope === 'section') {
      const requestedIndex = typeof body.sectionIndex === 'number' ? body.sectionIndex : Number(body.sectionIndex)
      if (!Number.isInteger(requestedIndex) || !Array.isArray(sourceData.blocks)
        || requestedIndex < 0 || requestedIndex >= sourceData.blocks.length) {
        throw createError({ statusCode: 400, statusMessage: 'Pilih bagian materi yang valid untuk direvisi.' })
      }
      sectionIndex = requestedIndex
      revisionSectionIndex = sectionIndex
    }
    revisionScope = scope
    revisionInstructions = body.instructions.trim()
    revisionTargetContentId = source.ownerId === session.user.id ? source.contentId : null
    revisionTargetUpdatedAt = source.updatedAt
    revision = {
      title: source.title,
      contentData: sourceData,
      instructions: revisionInstructions,
      scope,
      ...(sectionIndex === undefined ? {} : { sectionIndex }),
    }
  }

  const generated = await generateMateriLesson(topic, {
    description,
    depth,
    language,
    context,
    ...(revision ? { revision } : {}),
  })
  const draftId = randomUUID()
  const now = new Date()
  const [draft] = await db.insert(materiDrafts).values({
    draftId,
    userId: session.user.id,
    folderId: targetFolder.folderId,
    subjectName: context.subjectName,
    folderPath: context.folderPath,
    folderDescription: context.description,
    topic,
    description,
    depth,
    language,
    ...generated,
    revisionSourceContentId: source?.contentId || null,
    revisionTargetContentId,
    revisionTargetUpdatedAt,
    revisionScope,
    revisionSectionIndex,
    revisionInstructions,
    status: 'draft',
    createdAt: now,
    updatedAt: now,
  }).returning()
  if (!draft) throw createError({ statusCode: 500, statusMessage: 'Draf materi gagal disimpan.' })
  return {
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
  }
})
