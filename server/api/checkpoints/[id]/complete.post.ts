import { and, eq, sql } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam } from 'h3'
import { randomUUID } from 'node:crypto'
import { getDatabase } from '../../../db'
import { conceptCheckpointAttempts, conceptMastery, users } from '../../../db/schema'
import { requireAuthSession } from '../../../utils/auth-session'
import {
  evaluateCheckpoint,
  getMasteryStatus,
  parseCheckpointJson,
  validateCheckpointQuestions,
  type CheckpointQuestion,
  type CheckpointResponse,
} from '../../../utils/concept-checkpoint'

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const attemptId = getRouterParam(event, 'id')
  if (!attemptId) throw createError({ statusCode: 400, statusMessage: 'ID checkpoint tidak valid.' })
  const db = getDatabase()

  return db.transaction(async (tx) => {
    const [attempt] = await tx.select().from(conceptCheckpointAttempts)
      .where(and(
        eq(conceptCheckpointAttempts.attemptId, attemptId),
        eq(conceptCheckpointAttempts.userId, session.user.id),
      )).for('update').limit(1)
    if (!attempt) throw createError({ statusCode: 404, statusMessage: 'Checkpoint tidak ditemukan.' })

    const questions = validateCheckpointQuestions(parseCheckpointJson(attempt.questions, null))
    const savedResponses = parseCheckpointJson<CheckpointResponse[]>(attempt.responses, [])
    if (attempt.status === 'completed') {
      return completedPayload(attempt, questions, savedResponses)
    }
    if (attempt.totalQuestions !== 5 || questions.length !== 5) {
      throw createError({ statusCode: 500, statusMessage: 'Checkpoint tidak memiliki tepat 5 soal. Mulai checkpoint baru.' })
    }

    const responseByQuestion = new Map(savedResponses.map(response => [response.questionId, response]))
    const unanswered = questions
      .filter(question => !responseByQuestion.has(question.id))
      .map(question => question.order)
    if (unanswered.length) {
      throw createError({
        statusCode: 409,
        statusMessage: `Jawab semua soal terlebih dahulu. Belum dijawab: ${unanswered.join(', ')}.`,
        data: { unanswered },
      })
    }

    const responses: CheckpointResponse[] = questions.map((question) => {
      const saved = responseByQuestion.get(question.id)!
      const correct = saved.answer === question.correctAnswer
      return {
        questionId: question.id,
        answer: saved.answer,
        correct,
        answeredAt: saved.answeredAt,
      }
    })
    const result = evaluateCheckpoint(questions, responses)
    const mastery = getMasteryStatus(result)
    const now = new Date()

    const [lockedUser] = await tx.select({ id: users.id }).from(users)
      .where(eq(users.id, session.user.id)).for('update').limit(1)
    if (!lockedUser) throw createError({ statusCode: 401, statusMessage: 'Sesi pengguna tidak valid.' })

    const targetCondition = attempt.nodeId
      ? and(eq(conceptMastery.userId, session.user.id), eq(conceptMastery.nodeId, attempt.nodeId))
      : and(eq(conceptMastery.userId, session.user.id), eq(conceptMastery.contentId, attempt.contentId!))
    const [previousMastery] = await tx.select().from(conceptMastery)
      .where(targetCondition).for('update').limit(1)
    const masteryValues = {
      masteryStatus: mastery.status,
      attempts: (previousMastery?.attempts || 0) + 1,
      qualifyingStreak: mastery.qualifyingStreak,
      bestAccuracy: Math.max(previousMastery?.bestAccuracy || 0, result.accuracy),
      lastAccuracy: result.accuracy,
      lastCompletedAt: now,
      updatedAt: now,
    }

    if (attempt.nodeId) {
      await tx.insert(conceptMastery).values({
        masteryId: previousMastery?.masteryId || randomUUID(),
        userId: session.user.id,
        nodeId: attempt.nodeId,
        contentId: null,
        ...masteryValues,
      }).onConflictDoUpdate({
        target: [conceptMastery.userId, conceptMastery.nodeId],
        targetWhere: sql`${conceptMastery.nodeId} is not null`,
        set: masteryValues,
      })
    } else {
      await tx.insert(conceptMastery).values({
        masteryId: previousMastery?.masteryId || randomUUID(),
        userId: session.user.id,
        nodeId: null,
        contentId: attempt.contentId,
        ...masteryValues,
      }).onConflictDoUpdate({
        target: [conceptMastery.userId, conceptMastery.contentId],
        targetWhere: sql`${conceptMastery.contentId} is not null`,
        set: masteryValues,
      })
    }

    const [completedAttempt] = await tx.update(conceptCheckpointAttempts).set({
      responses,
      correctCount: result.correctCount,
      totalQuestions: result.totalQuestions,
      accuracy: result.accuracy,
      difficultyScores: result.difficultyScores,
      status: 'completed',
      masteryStatusAfter: mastery.status,
      completedAt: now,
    }).where(eq(conceptCheckpointAttempts.attemptId, attemptId)).returning()
    if (!completedAttempt) throw createError({ statusCode: 500, statusMessage: 'Hasil checkpoint gagal disimpan.' })

    return completedPayload(completedAttempt, questions, responses)
  })
})

function completedPayload(
  attempt: typeof conceptCheckpointAttempts.$inferSelect,
  questions: CheckpointQuestion[],
  responses: CheckpointResponse[],
) {
  const responseByQuestion = new Map(responses.map(response => [response.questionId, response]))
  return {
    status: 'completed' as const,
    source: attempt.provider === 'manual' ? 'manual' : 'ai',
    provider: attempt.provider || 'gemini-primary',
    model: attempt.model,
    questions: questions.map((question) => {
      const response = responseByQuestion.get(question.id)
      if (!response) throw createError({ statusCode: 500, statusMessage: 'Jawaban checkpoint tidak lengkap.' })
      return {
        id: question.id,
        question: question.question,
        questionType: question.questionType,
        options: question.options,
        difficulty: question.difficulty,
        order: question.order,
        topic: question.topic,
        references: question.references,
        ...(question.diagram ? { diagram: question.diagram } : {}),
        feedback: {
          answer: question.correctAnswer,
          explanation: question.explanation,
          selectedAnswer: response.answer,
          correct: response.correct === true,
        },
      }
    }),
    result: {
      correctCount: attempt.correctCount,
      wrongCount: attempt.totalQuestions - attempt.correctCount,
      totalQuestions: attempt.totalQuestions,
      accuracy: attempt.accuracy,
      passed: attempt.correctCount === 5,
      difficultyScores: parseCheckpointJson(attempt.difficultyScores, {}),
      masteryStatus: attempt.masteryStatusAfter,
    },
  }
}
