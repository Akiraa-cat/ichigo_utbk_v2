import { randomUUID } from 'node:crypto'
import { and, desc, eq, isNull, ne, or } from 'drizzle-orm'
import { createError, defineEventHandler, readBody } from 'h3'
import {
  KNOWLEDGE_GRAPH_NODE_BY_ID,
} from '../../../app/data/knowledgeGraph'
import { getDatabase } from '../../db'
import { conceptCheckpointAttempts, materiContents } from '../../db/schema'
import {
  generateCheckpointQuestions,
  type CheckpointGenerationResult,
} from '../../services/concept-checkpoint-generation'
import {
  CheckpointGeminiRequestError,
  CheckpointProvidersUnavailableError,
} from '../../services/checkpoint-gemini-provider'
import { requireAuthSession } from '../../utils/auth-session'
import {
  parseCheckpointJson,
  validateCheckpointQuestions,
  type CheckpointQuestion,
} from '../../utils/concept-checkpoint'
import { INTEGER_ARITHMETIC_CHECKPOINT } from '../../utils/manual-checkpoint'
import { parseMateriContentData } from '../../utils/materi'

interface CheckpointStartPayload {
  attemptId: string
  source: 'manual' | 'ai'
  provider: string
  model: string | null
  target: { nodeId: string | null; contentId: string | null; title: string }
  questions: Array<Omit<CheckpointQuestion, 'correctAnswer' | 'explanation'> & { selectedAnswer?: string }>
}

const activeStarts = new Map<string, Promise<CheckpointStartPayload>>()

function withoutAnswer(question: CheckpointQuestion) {
  const { correctAnswer: _correctAnswer, explanation: _explanation, ...safeQuestion } = question
  return safeQuestion
}

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const body = await readBody<Record<string, unknown>>(event)
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw createError({ statusCode: 400, statusMessage: 'Target checkpoint tidak valid.' })
  }
  const requestedNodeId = typeof body.nodeId === 'string' ? body.nodeId : null
  const requestedContentId = typeof body.contentId === 'string' ? body.contentId : null
  const hasNode = requestedNodeId !== null
  const hasContent = requestedContentId !== null
  if (hasNode === hasContent) {
    throw createError({ statusCode: 400, statusMessage: 'Pilih satu konsep atau materi untuk checkpoint.' })
  }

  const db = getDatabase()
  let nodeId: string | null = null
  let contentId: string | null = null
  let context: { title: string; description: string; references: string[]; material?: unknown }

  if (requestedNodeId !== null) {
    const node = KNOWLEDGE_GRAPH_NODE_BY_ID.get(requestedNodeId)
    if (!node || node.node_type !== 'concept') {
      throw createError({ statusCode: 404, statusMessage: 'Konsep checkpoint tidak ditemukan.' })
    }
    nodeId = node.id
    const parent = node.parent_id ? KNOWLEDGE_GRAPH_NODE_BY_ID.get(node.parent_id) : undefined
    context = {
      title: node.name,
      description: [node.description, parent ? `Bagian dari: ${parent.name}. ${parent.description}` : ''].filter(Boolean).join('\n'),
      references: node.source_references,
      material: {
        nodeType: node.node_type,
        category: node.category,
        examScope: node.exam_scope,
      },
    }
  } else if (requestedContentId !== null) {
    const [content] = await db.select().from(materiContents)
      .where(and(
        eq(materiContents.contentId, requestedContentId),
        or(isNull(materiContents.ownerId), eq(materiContents.ownerId, session.user.id)),
      )).limit(1)
    if (!content || content.contentType !== 'lesson') {
      throw createError({ statusCode: 404, statusMessage: 'Materi checkpoint tidak ditemukan.' })
    }
    contentId = content.contentId
    context = {
      title: content.title,
      description: `Checkpoint bab materi: ${content.title}`,
      references: [content.title],
      material: parseMateriContentData(content.contentData),
    }
  } else {
    throw createError({ statusCode: 400, statusMessage: 'Pilih satu konsep atau materi untuk checkpoint.' })
  }

  const requestKey = `${session.user.id}:${nodeId || contentId}`
  const activeStart = activeStarts.get(requestKey)
  if (activeStart) return await activeStart

  const start = (async (): Promise<CheckpointStartPayload> => {
    let generated: CheckpointGenerationResult
    let fallbackProvider: 'manual' | 'database-fallback' | null = null
    try {
      generated = await generateCheckpointQuestions(context)
    } catch (error) {
      if (error instanceof CheckpointGeminiRequestError && !error.retryable) {
        throw createError({
          statusCode: error.statusCode === 400 ? 502 : 503,
          statusMessage: error.message,
        })
      }
      if (!(error instanceof CheckpointProvidersUnavailableError)) throw error

      const savedTargetCondition = nodeId
        ? and(
            eq(conceptCheckpointAttempts.userId, session.user.id),
            eq(conceptCheckpointAttempts.nodeId, nodeId),
          )
        : and(
            eq(conceptCheckpointAttempts.userId, session.user.id),
            eq(conceptCheckpointAttempts.contentId, contentId!),
          )
      const [savedAiAttempt] = await db.select().from(conceptCheckpointAttempts)
        .where(and(
          savedTargetCondition,
          or(
            isNull(conceptCheckpointAttempts.provider),
            ne(conceptCheckpointAttempts.provider, 'manual'),
          ),
        ))
        .orderBy(desc(conceptCheckpointAttempts.createdAt))
        .limit(1)
      if (savedAiAttempt) {
        generated = {
          questions: validateCheckpointQuestions(parseCheckpointJson(savedAiAttempt.questions, null)),
          provider: savedAiAttempt.provider === 'gemini-backup' ? 'gemini-backup' : 'gemini-primary',
          model: savedAiAttempt.model,
        }
        fallbackProvider = 'database-fallback'
      } else if (nodeId === INTEGER_ARITHMETIC_CHECKPOINT.nodeId) {
        generated = {
          questions: validateCheckpointQuestions(INTEGER_ARITHMETIC_CHECKPOINT.questions),
          provider: 'gemini-primary',
          model: null,
        }
        fallbackProvider = 'manual'
      } else {
        throw createError({
          statusCode: 503,
          statusMessage: 'Gemini Primary dan Backup tidak tersedia, dan belum ada paket soal tersimpan atau manual untuk target ini. Coba lagi nanti.',
        })
      }
    }

    if (generated.questions.length !== 5) {
      throw createError({ statusCode: 502, statusMessage: 'Checkpoint gagal disiapkan karena jumlah soal tidak valid.' })
    }
    const attemptId = randomUUID()
    const questions = generated.questions.map(question => ({ ...question, id: randomUUID() }))
    const provider = fallbackProvider || generated.provider
    const [attempt] = await db.insert(conceptCheckpointAttempts).values({
      attemptId,
      userId: session.user.id,
      nodeId,
      contentId,
      provider,
      model: generated.model,
      questions,
      responses: [],
      correctCount: 0,
      totalQuestions: questions.length,
      status: 'in_progress',
      createdAt: new Date(),
    }).returning({ attemptId: conceptCheckpointAttempts.attemptId })
    if (!attempt) throw createError({ statusCode: 500, statusMessage: 'Checkpoint gagal disimpan.' })

    return {
      attemptId: attempt.attemptId,
      source: provider === 'manual' ? 'manual' : 'ai',
      provider,
      model: generated.model,
      target: { nodeId, contentId, title: context.title },
      questions: questions.map(withoutAnswer),
    }
  })()
  activeStarts.set(requestKey, start)
  try {
    return await start
  } finally {
    if (activeStarts.get(requestKey) === start) activeStarts.delete(requestKey)
  }
})
