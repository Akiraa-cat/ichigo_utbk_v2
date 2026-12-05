import { and, eq, isNull, sql } from 'drizzle-orm'
import { createError, defineEventHandler, readBody } from 'h3'
import { getDatabase } from '../../db'
import { kataBakuPairs, kataBakuProgress } from '../../db/schema'
import { requireAuthSession } from '../../utils/auth-session'
import { validateKataBakuProgressEvent } from '../../utils/kata-baku'

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const progressEvent = validateKataBakuProgressEvent(await readBody(event))
  const db = getDatabase()
  const [pair] = await db.select({ pairId: kataBakuPairs.pairId })
    .from(kataBakuPairs)
    .where(and(eq(kataBakuPairs.pairId, progressEvent.pairId), isNull(kataBakuPairs.archivedAt)))
    .limit(1)
  if (!pair) throw createError({ statusCode: 404, statusMessage: 'Pasangan kata tidak ditemukan.' })

  const now = new Date()
  const isFlashcard = progressEvent.activity === 'flashcard_completed'
  const isMasteryUpdate = progressEvent.activity === 'mastery_set'
  const isMastered = progressEvent.activity === 'mastery_set' && progressEvent.mastered
  const correctIncrement = progressEvent.activity === 'study_answer' && progressEvent.correct ? 1 : 0
  const incorrectIncrement = progressEvent.activity === 'study_answer' && !progressEvent.correct ? 1 : 0
  const initialCorrect = correctIncrement
  const initialIncorrect = incorrectIncrement
  const masteryStatus = isMastered ? 'mastered' : 'unlearned'
  const [progress] = await db.insert(kataBakuProgress).values({
    userId: session.user.id,
    pairId: pair.pairId,
    masteryStatus,
    flashcardsCompleted: isFlashcard ? 1 : 0,
    studyAttempts: progressEvent.activity === 'study_answer' ? 1 : 0,
    correctAnswers: initialCorrect,
    incorrectAnswers: initialIncorrect,
    lastReviewedAt: now,
    updatedAt: now,
  }).onConflictDoUpdate({
    target: [kataBakuProgress.userId, kataBakuProgress.pairId],
    set: isFlashcard
      ? {
          flashcardsCompleted: sql`${kataBakuProgress.flashcardsCompleted} + 1`,
          lastReviewedAt: now,
          updatedAt: now,
        }
      : isMasteryUpdate
      ? {
          masteryStatus,
          lastReviewedAt: now,
          updatedAt: now,
        }
      : {
          studyAttempts: sql`${kataBakuProgress.studyAttempts} + 1`,
          correctAnswers: sql`${kataBakuProgress.correctAnswers} + ${correctIncrement}`,
          incorrectAnswers: sql`${kataBakuProgress.incorrectAnswers} + ${incorrectIncrement}`,
          lastReviewedAt: now,
          updatedAt: now,
        },
  }).returning()
  if (!progress) throw createError({ statusCode: 500, statusMessage: 'Progress kata baku gagal disimpan.' })
  return {
    pairId: progress.pairId,
    masteryStatus: progress.masteryStatus,
    flashcardsCompleted: progress.flashcardsCompleted,
    studyAttempts: progress.studyAttempts,
    correctAnswers: progress.correctAnswers,
    incorrectAnswers: progress.incorrectAnswers,
  }
})
