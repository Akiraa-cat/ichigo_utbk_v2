import { and, eq } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam } from 'h3'
import { getDatabase } from '../../../db'
import { fundamentalDailyResults, fundamentalQuestionPackages } from '../../../db/schema'
import { parseFundamentalJson } from '../../../services/fundamental-daily'
import { requireAuthSession } from '../../../utils/auth-session'
import type { FundamentalAnswerDetail } from '../../../utils/fundamental-daily'

export default defineEventHandler(async (event) => {
  const authSession = await requireAuthSession(event)
  const resultId = getRouterParam(event, 'id')
  if (!resultId) throw createError({ statusCode: 400, statusMessage: 'ID hasil tidak valid.' })
  const [result] = await getDatabase().select({
    result: fundamentalDailyResults,
    date: fundamentalQuestionPackages.packageDate,
    generatorVersion: fundamentalQuestionPackages.generatorVersion,
  }).from(fundamentalDailyResults)
    .innerJoin(fundamentalQuestionPackages, eq(fundamentalQuestionPackages.packageId, fundamentalDailyResults.packageId))
    .where(and(
      eq(fundamentalDailyResults.resultId, resultId),
      eq(fundamentalDailyResults.userId, authSession.user.id),
    ))
    .limit(1)
  if (!result) throw createError({ statusCode: 404, statusMessage: 'Hasil Fundamental Daily tidak ditemukan.' })
  return {
    ...result.result,
    date: result.date,
    generatorVersion: result.generatorVersion,
    answerDetails: parseFundamentalJson<FundamentalAnswerDetail[]>(result.result.answerDetails, []),
  }
})
