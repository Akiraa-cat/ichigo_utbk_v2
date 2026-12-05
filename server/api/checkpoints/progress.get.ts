import { asc, eq } from 'drizzle-orm'
import { defineEventHandler } from 'h3'
import { getDatabase } from '../../db'
import { conceptMastery } from '../../db/schema'
import { requireAuthSession } from '../../utils/auth-session'

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const progress = await getDatabase().select({
    nodeId: conceptMastery.nodeId,
    contentId: conceptMastery.contentId,
    masteryStatus: conceptMastery.masteryStatus,
    attempts: conceptMastery.attempts,
    qualifyingStreak: conceptMastery.qualifyingStreak,
    bestAccuracy: conceptMastery.bestAccuracy,
    lastAccuracy: conceptMastery.lastAccuracy,
    lastCompletedAt: conceptMastery.lastCompletedAt,
  }).from(conceptMastery)
    .where(eq(conceptMastery.userId, session.user.id))
    .orderBy(asc(conceptMastery.updatedAt))
  return progress
})
