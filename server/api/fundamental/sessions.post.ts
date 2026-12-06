import { randomUUID } from 'node:crypto'
import { and, eq, inArray } from 'drizzle-orm'
import { createError, defineEventHandler, readBody } from 'h3'
import { getDatabase } from '../../db'
import { fundamentalDailySessions, users } from '../../db/schema'
import { ensureFundamentalPackage, parseFundamentalJson } from '../../services/fundamental-daily'
import { getJakartaDate, toFundamentalQuestionView } from '../../utils/fundamental-daily'
import { requireAuthSession } from '../../utils/auth-session'

export default defineEventHandler(async (event) => {
  const authSession = await requireAuthSession(event)
  const body = await readBody<Record<string, unknown>>(event)
  const mode = body?.mode
  const timerDuration = body?.timerDurationMinutes ?? 20
  if (mode !== 'flexible' && mode !== 'challenge') {
    throw createError({ statusCode: 400, statusMessage: 'Pilih mode latihan yang valid.' })
  }
  if (mode === 'challenge' && (
    typeof timerDuration !== 'number'
    || !Number.isInteger(timerDuration)
    || timerDuration < 5
    || timerDuration > 60
    || timerDuration % 5 !== 0
  )) {
    throw createError({ statusCode: 400, statusMessage: 'Durasi tantangan tidak valid.' })
  }

  const db = getDatabase()
  const date = getJakartaDate()
  const dailyPackage = await ensureFundamentalPackage(db, date)
  const packageId = dailyPackage.packageId
  const now = new Date()

  return db.transaction(async (tx) => {
    const [lockedUser] = await tx.select({ id: users.id }).from(users)
      .where(eq(users.id, authSession.user.id)).for('update').limit(1)
    if (!lockedUser) throw createError({ statusCode: 401, statusMessage: 'Sesi pengguna tidak valid.' })

    if (mode === 'flexible') {
      const [existing] = await tx.select().from(fundamentalDailySessions)
        .where(and(
          eq(fundamentalDailySessions.userId, authSession.user.id),
          eq(fundamentalDailySessions.packageId, packageId),
          eq(fundamentalDailySessions.mode, 'flexible'),
          inArray(fundamentalDailySessions.status, ['in_progress', 'paused']),
        )).limit(1)
      if (existing) {
        return {
          sessionId: existing.sessionId,
          mode: existing.mode,
          status: existing.status,
          date,
          startedAt: existing.startedAt,
          deadlineAt: null,
          answers: parseFundamentalJson<Record<string, string>>(existing.answers, {}),
          questions: toFundamentalQuestionView(dailyPackage.questions),
        }
      }
    } else {
      await tx.update(fundamentalDailySessions)
        .set({ status: 'abandoned', completedAt: now })
        .where(and(
          eq(fundamentalDailySessions.userId, authSession.user.id),
          eq(fundamentalDailySessions.packageId, packageId),
          eq(fundamentalDailySessions.mode, 'challenge'),
          eq(fundamentalDailySessions.status, 'in_progress'),
        ))
    }

    const sessionId = randomUUID()
    const deadlineAt = mode === 'challenge'
      ? new Date(now.getTime() + Number(timerDuration) * 60_000)
      : null
    const [created] = await tx.insert(fundamentalDailySessions).values({
      sessionId,
      userId: authSession.user.id,
      packageId,
      sessionDate: date,
      mode,
      status: 'in_progress',
      answers: {},
      startedAt: now,
      deadlineAt,
      timerDurationMinutes: mode === 'challenge' ? Number(timerDuration) : null,
    }).returning()
    if (!created) throw createError({ statusCode: 500, statusMessage: 'Sesi Fundamental Daily gagal dibuat.' })
    return {
      sessionId,
      mode,
      status: 'in_progress',
      date,
      startedAt: now,
      deadlineAt,
      answers: {},
      questions: toFundamentalQuestionView(dailyPackage.questions),
    }
  })
})
