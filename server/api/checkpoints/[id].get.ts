import { and, eq } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam } from 'h3'
import {
  KNOWLEDGE_GRAPH_NODE_BY_ID,
  LEGACY_KNOWLEDGE_GRAPH_NODE_BY_ID,
} from '../../../app/data/knowledgeGraph'
import { getDatabase } from '../../db'
import { conceptCheckpointAttempts, materiContents } from '../../db/schema'
import { requireAuthSession } from '../../utils/auth-session'
import {
  parseCheckpointJson,
  validateCheckpointQuestions,
  type CheckpointResponse,
} from '../../utils/concept-checkpoint'

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const attemptId = getRouterParam(event, 'id')
  if (!attemptId) throw createError({ statusCode: 400, statusMessage: 'ID checkpoint tidak valid.' })
  const db = getDatabase()
  const [attempt] = await db.select().from(conceptCheckpointAttempts)
    .where(and(
      eq(conceptCheckpointAttempts.attemptId, attemptId),
      eq(conceptCheckpointAttempts.userId, session.user.id),
    )).limit(1)
  if (!attempt) throw createError({ statusCode: 404, statusMessage: 'Checkpoint tidak ditemukan.' })

  const questions = validateCheckpointQuestions(parseCheckpointJson(attempt.questions, null))
  const responses = parseCheckpointJson<CheckpointResponse[]>(attempt.responses, [])
  const responseByQuestion = new Map(responses.map(response => [response.questionId, response]))
  const node = attempt.nodeId
    ? KNOWLEDGE_GRAPH_NODE_BY_ID.get(attempt.nodeId) || LEGACY_KNOWLEDGE_GRAPH_NODE_BY_ID.get(attempt.nodeId)
    : undefined
  const [content] = attempt.contentId
    ? await db.select({ title: materiContents.title }).from(materiContents)
      .where(eq(materiContents.contentId, attempt.contentId)).limit(1)
    : []
  const completed = attempt.status === 'completed'

  return {
    attemptId: attempt.attemptId,
    source: attempt.provider === 'manual' ? 'manual' : 'ai',
    provider: attempt.provider || 'gemini-primary',
    model: attempt.model,
    target: { nodeId: attempt.nodeId, contentId: attempt.contentId, title: node?.name || content?.title },
    questions: questions.map((question) => {
      const { correctAnswer, explanation, ...safeQuestion } = question
      const response = responseByQuestion.get(question.id)
      return {
        ...safeQuestion,
        ...(response ? { selectedAnswer: response.answer } : {}),
        ...(completed && response ? {
          feedback: {
            answer: correctAnswer,
            explanation,
            selectedAnswer: response.answer,
            correct: response.correct === true,
          },
        } : {}),
      }
    }),
    status: attempt.status,
    result: completed ? {
      correctCount: attempt.correctCount,
      wrongCount: attempt.totalQuestions - attempt.correctCount,
      totalQuestions: attempt.totalQuestions,
      accuracy: attempt.accuracy,
      passed: attempt.correctCount === 5,
      difficultyScores: parseCheckpointJson(attempt.difficultyScores, {}),
      masteryStatus: attempt.masteryStatusAfter,
    } : null,
  }
})
