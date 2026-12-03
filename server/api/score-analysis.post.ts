import { and, desc, eq } from 'drizzle-orm'
import { createError, defineEventHandler, readBody } from 'h3'
import { getDatabase } from '../db'
import { applications, tryoutScores, users } from '../db/schema'
import {
  requestGeminiScoreAnalysis,
  SCORE_SUBTESTS,
  ScoreAnalysisError,
  type ScoreAnalysisRecord,
  type ScoreSelection,
  type ScoreSubtest,
} from '../services/score-analysis'
import { requireAuthSession } from '../utils/auth-session'

function isScoreSelection(value: unknown): value is ScoreSelection {
  return value === 'AVG' || (typeof value === 'string' && SCORE_SUBTESTS.some(code => code === value))
}

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const body = await readBody<{ application_id?: unknown; subtest?: unknown }>(event)
  const applicationId = body?.application_id
  const selection = body?.subtest ?? 'AVG'

  if (applicationId !== undefined && applicationId !== null &&
    (typeof applicationId !== 'string' || applicationId.length > 128)) {
    throw createError({ statusCode: 400, statusMessage: 'Filter aplikasi tidak valid.' })
  }
  if (!isScoreSelection(selection)) {
    throw createError({ statusCode: 400, statusMessage: 'Filter subtes tidak valid.' })
  }

  const userId = session.user.id
  const db = getDatabase()
  const conditions = [eq(tryoutScores.userId, userId)]
  if (typeof applicationId === 'string' && applicationId) {
    conditions.push(eq(tryoutScores.applicationId, applicationId))
  }
  const [rows, [profile]] = await Promise.all([
    db.select({
      date: tryoutScores.tryoutDate,
      application: applications.applicationName,
      overallScore: tryoutScores.overallScore,
      pu: tryoutScores.pu,
      ppu: tryoutScores.ppu,
      pbm: tryoutScores.pbm,
      pk: tryoutScores.pk,
      lbi: tryoutScores.lbi,
      lbe: tryoutScores.lbe,
      pm: tryoutScores.pm,
    }).from(tryoutScores)
      .leftJoin(applications, and(
        eq(tryoutScores.applicationId, applications.applicationId),
        eq(applications.userId, userId),
      ))
      .where(and(...conditions))
      .orderBy(desc(tryoutScores.tryoutDate), desc(tryoutScores.createdAt))
      .limit(12),
    db.select({ targetScore: users.targetScore }).from(users).where(eq(users.id, userId)).limit(1),
  ])
  if (!rows.length) return { status: 'no_data' as const }

  const records: ScoreAnalysisRecord[] = rows.map((row) => ({
    date: row.date,
    application: row.application || 'Tryout',
    overallScore: row.overallScore,
    scores: {
      PU: row.pu,
      PPU: row.ppu,
      PBM: row.pbm,
      PK: row.pk,
      LBI: row.lbi,
      LBE: row.lbe,
      PM: row.pm,
    },
  }))
  const hasSelectedScore = records.some((record) =>
    selection === 'AVG'
      ? record.overallScore !== null || Object.values(record.scores).some(value => value !== null)
      : record.scores[selection as ScoreSubtest] !== null,
  )
  if (!hasSelectedScore) return { status: 'no_data' as const }

  try {
    const analysis = await requestGeminiScoreAnalysis({
      selection,
      targetScore: profile?.targetScore ?? null,
      records,
    })
    return { status: 'complete' as const, analysis }
  } catch (error) {
    if (error instanceof ScoreAnalysisError) {
      throw createError({
        statusCode: error.code === 'CONFIG_ERROR' ? 503 : error.code === 'API_ERROR' || error.code === 'TIMEOUT' ? 502 : 502,
        statusMessage: error.message,
      })
    }
    throw createError({ statusCode: 500, statusMessage: 'Analisis skor gagal diproses.' })
  }
})
