import { and, eq } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam, readBody } from 'h3'
import { getDatabase } from '../../db'
import { conceptCheckpointAttempts } from '../../db/schema'
import { requireAuthSession } from '../../utils/auth-session'
import {
  parseCheckpointJson,
  validateCheckpointQuestions,
  type CheckpointChoiceId,
  type CheckpointResponse,
} from '../../utils/concept-checkpoint'

const choiceIds: CheckpointChoiceId[] = ['A', 'B', 'C', 'D', 'E']

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const attemptId = getRouterParam(event, 'id')
  const body = await readBody<Record<string, unknown>>(event)
  const requestedQuestionId = body && typeof body === 'object' && !Array.isArray(body)
    && typeof body.questionId === 'string'
    ? body.questionId
    : null
  const selectedAnswer = body && typeof body === 'object' && !Array.isArray(body)
    ? choiceIds.find(id => id === body.answer)
    : undefined
  if (!attemptId || !body || typeof body !== 'object' || Array.isArray(body)
    || !requestedQuestionId || !selectedAnswer) {
    throw createError({ statusCode: 400, statusMessage: 'Jawaban checkpoint tidak valid.' })
  }

  const db = getDatabase()
  return db.transaction(async (tx) => {
    const [attempt] = await tx.select().from(conceptCheckpointAttempts)
      .where(and(
        eq(conceptCheckpointAttempts.attemptId, attemptId),
        eq(conceptCheckpointAttempts.userId, session.user.id),
      )).for('update').limit(1)
    if (!attempt) throw createError({ statusCode: 404, statusMessage: 'Checkpoint tidak ditemukan.' })
    if (attempt.status !== 'in_progress') {
      throw createError({ statusCode: 409, statusMessage: 'Tes sudah diselesaikan dan jawaban terkunci.' })
    }

    const questions = validateCheckpointQuestions(parseCheckpointJson(attempt.questions, null))
    const question = questions.find(item => item.id === requestedQuestionId)
    if (!question) throw createError({ statusCode: 404, statusMessage: 'Soal checkpoint tidak ditemukan.' })
    const responses = parseCheckpointJson<CheckpointResponse[]>(attempt.responses, [])
    const answeredAt = new Date().toISOString()
    const nextResponses = [
      ...responses.filter(response => response.questionId !== question.id),
      { questionId: question.id, answer: selectedAnswer, correct: null, answeredAt },
    ]

    await tx.update(conceptCheckpointAttempts)
      .set({ responses: nextResponses })
      .where(eq(conceptCheckpointAttempts.attemptId, attemptId))

    return { questionId: question.id, selectedAnswer, saved: true }
  })
})
