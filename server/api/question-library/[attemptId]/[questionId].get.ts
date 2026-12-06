import { and, eq } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam } from 'h3'
import {
  KNOWLEDGE_GRAPH_NODE_BY_ID,
  LEGACY_KNOWLEDGE_GRAPH_NODE_BY_ID,
} from '../../../../app/data/knowledgeGraph'
import { getDatabase } from '../../../db'
import { conceptCheckpointAttempts, materiContents } from '../../../db/schema'
import { parseCheckpointJson, validateCheckpointQuestions } from '../../../utils/concept-checkpoint'
import { requireAuthSession } from '../../../utils/auth-session'

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const attemptId = getRouterParam(event, 'attemptId')
  const questionId = getRouterParam(event, 'questionId')
  if (!attemptId || !questionId) throw createError({ statusCode: 400, statusMessage: 'Soal tidak ditemukan.' })

  const db = getDatabase()
  const [attempt] = await db.select().from(conceptCheckpointAttempts)
    .where(and(
      eq(conceptCheckpointAttempts.attemptId, attemptId),
      eq(conceptCheckpointAttempts.userId, session.user.id),
    )).limit(1)
  if (!attempt || attempt.status !== 'completed') {
    throw createError({ statusCode: 404, statusMessage: 'Soal tidak ditemukan.' })
  }
  const questions = validateCheckpointQuestions(parseCheckpointJson(attempt.questions, null))
  const question = questions.find(item => item.id === questionId)
  if (!question) throw createError({ statusCode: 404, statusMessage: 'Soal tidak ditemukan.' })

  const responses = parseCheckpointJson<Array<{
    questionId: string
    answer: string
    correct: boolean | null
  }>>(attempt.responses, [])
  const response = responses.find(item => item.questionId === question.id)
  const [content] = attempt.contentId
    ? await db.select({ title: materiContents.title }).from(materiContents)
      .where(eq(materiContents.contentId, attempt.contentId)).limit(1)
    : []

  return {
    questionId: question.id,
    attemptId: attempt.attemptId,
    question: question.question,
    questionType: question.questionType,
    options: question.options,
    correctAnswer: question.correctAnswer,
    explanation: question.explanation,
    difficulty: question.difficulty,
    order: question.order,
    topic: question.topic,
    references: question.references,
    diagram: question.diagram || null,
    nodeId: attempt.nodeId,
    contentId: attempt.contentId,
    sourceTitle: attempt.nodeId
      ? KNOWLEDGE_GRAPH_NODE_BY_ID.get(attempt.nodeId)?.name
        || LEGACY_KNOWLEDGE_GRAPH_NODE_BY_ID.get(attempt.nodeId)?.name
        || 'Knowledge Graph'
      : content?.title || 'Materi',
    source: attempt.provider === 'manual' ? 'manual' : 'ai',
    attemptStatus: attempt.status,
    selectedAnswer: response?.answer || null,
    isCorrect: response?.correct ?? null,
  }
})
