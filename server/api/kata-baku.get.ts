import { and, asc, eq, isNull } from 'drizzle-orm'
import { defineEventHandler } from 'h3'
import { getDatabase } from '../db'
import { kataBakuPairs, kataBakuProgress } from '../db/schema'
import { requireAuthSession } from '../utils/auth-session'
import { parseKataBakuWordForms } from '../utils/kata-baku'

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const db = getDatabase()
  const rows = await db.select({
    pair: kataBakuPairs,
    progress: kataBakuProgress,
  }).from(kataBakuPairs)
    .leftJoin(kataBakuProgress, and(
      eq(kataBakuProgress.pairId, kataBakuPairs.pairId),
      eq(kataBakuProgress.userId, session.user.id),
    ))
    .where(isNull(kataBakuPairs.archivedAt))
    .orderBy(asc(kataBakuPairs.groupNumber), asc(kataBakuPairs.sortOrder), asc(kataBakuPairs.standardWord))
  return rows.map(({ pair, progress }) => ({
    ...pair,
    wordForms: parseKataBakuWordForms(pair.wordForms),
    progress: progress
      ? {
          masteryStatus: progress.masteryStatus,
          flashcardsCompleted: progress.flashcardsCompleted,
          studyAttempts: progress.studyAttempts,
          correctAnswers: progress.correctAnswers,
          incorrectAnswers: progress.incorrectAnswers,
        }
      : null,
  }))
})
