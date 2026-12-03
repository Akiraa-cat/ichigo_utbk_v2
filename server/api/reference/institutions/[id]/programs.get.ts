import { and, asc, eq, or, sql } from 'drizzle-orm'
import { createError, defineEventHandler, getQuery, getRouterParam } from 'h3'
import { getDatabase } from '../../../../db'
import { studyPrograms } from '../../../../db/schema'
import { requireAuthSession } from '../../../../utils/auth-session'
import { enforceEducationSearchLimit, parseEducationSearchQuery } from '../../../../utils/education-search-limit'

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  enforceEducationSearchLimit(session.user.id)
  const institutionId = getRouterParam(event, 'id')
  if (!institutionId) throw createError({ statusCode: 400, statusMessage: 'Perguruan tinggi tidak valid.' })
  const query = parseEducationSearchQuery(getQuery(event).q)
  const prefix = `${query}%`
  const rows = await getDatabase().select({
    id: studyPrograms.studyProgramId,
    institutionId: studyPrograms.institutionId,
    name: studyPrograms.name,
    code: studyPrograms.programCode,
    degreeLevel: studyPrograms.degreeLevel,
    degreeGroup: studyPrograms.degreeGroup,
    status: studyPrograms.status,
    dataYear: studyPrograms.dataYear,
    sourceName: studyPrograms.sourceName,
    sourceUpdatedAt: studyPrograms.sourceUpdatedAt,
  }).from(studyPrograms)
    .where(and(
      eq(studyPrograms.institutionId, institutionId),
      or(
        sql`lower(${studyPrograms.name}) like ${prefix} escape '\\'`,
        sql`lower(${studyPrograms.programCode}) like ${prefix} escape '\\'`,
      ),
    ))
    .orderBy(asc(studyPrograms.name))
    .limit(30)

  return { items: rows, limit: 30 }
})
