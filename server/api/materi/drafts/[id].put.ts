import { and, eq } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam, readBody } from 'h3'
import { getDatabase } from '../../../db'
import { materiDrafts } from '../../../db/schema'
import { generateMateriLesson } from '../../../services/materi-generation'
import { requireAuthSession } from '../../../utils/auth-session'
import { parseMateriContentData, validateMateriDepth } from '../../../utils/materi'

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const draftId = getRouterParam(event, 'id')
  const body = await readBody<Record<string, unknown>>(event)
  if (!draftId || !body || typeof body !== 'object' || Array.isArray(body)
    || typeof body.instructions !== 'string' || !body.instructions.trim() || body.instructions.length > 2000) {
    throw createError({ statusCode: 400, statusMessage: 'Instruksi revisi tidak valid.' })
  }
  const db = getDatabase()
  const [draft] = await db.select().from(materiDrafts)
    .where(and(
      eq(materiDrafts.draftId, draftId),
      eq(materiDrafts.userId, session.user.id),
      eq(materiDrafts.status, 'draft'),
    )).limit(1)
  if (!draft) throw createError({ statusCode: 404, statusMessage: 'Draf tidak ditemukan.' })

  const revised = await generateMateriLesson(draft.topic, {
    description: draft.description,
    depth: validateMateriDepth(draft.depth),
    language: draft.language,
    context: {
      subjectName: draft.subjectName,
      folderPath: draft.folderPath,
      description: draft.folderDescription,
    },
    revision: {
      title: draft.title,
      contentData: parseMateriContentData(draft.contentData),
      instructions: body.instructions.trim(),
      scope: draft.revisionScope === 'section' ? 'section' : 'whole',
      ...(draft.revisionScope === 'section' && draft.revisionSectionIndex !== null
        ? { sectionIndex: draft.revisionSectionIndex }
        : {}),
    },
  })
  const [updated] = await db.update(materiDrafts).set({
    ...revised,
    revisionInstructions: body.instructions.trim(),
    updatedAt: new Date(),
  }).where(and(
    eq(materiDrafts.draftId, draftId),
    eq(materiDrafts.userId, session.user.id),
    eq(materiDrafts.status, 'draft'),
  )).returning()
  if (!updated) throw createError({ statusCode: 409, statusMessage: 'Draf sudah tidak dapat direvisi.' })
  return {
    draftId: updated.draftId,
    folderId: updated.folderId,
    topic: updated.topic,
    title: updated.title,
    contentData: parseMateriContentData(updated.contentData),
    status: updated.status,
    updatedAt: updated.updatedAt,
    subjectName: updated.subjectName,
    folderPath: updated.folderPath,
    folderDescription: updated.folderDescription,
    description: updated.description,
    depth: updated.depth,
    language: updated.language,
    revisionSourceContentId: updated.revisionSourceContentId,
    revisionTargetContentId: updated.revisionTargetContentId,
    revisionScope: updated.revisionScope,
    revisionSectionIndex: updated.revisionSectionIndex,
  }
})
