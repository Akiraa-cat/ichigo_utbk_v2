import { asc, or, sql } from 'drizzle-orm'
import { defineEventHandler, getQuery } from 'h3'
import { getDatabase } from '../../db'
import { higherEducationInstitutions } from '../../db/schema'
import { requireAuthSession } from '../../utils/auth-session'
import { enforceEducationSearchLimit, parseEducationSearchQuery } from '../../utils/education-search-limit'

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  enforceEducationSearchLimit(session.user.id)
  const query = parseEducationSearchQuery(getQuery(event).q)
  const prefix = `${query}%`
  const rows = await getDatabase().select({
    id: higherEducationInstitutions.institutionId,
    name: higherEducationInstitutions.name,
    code: higherEducationInstitutions.institutionCode,
    type: higherEducationInstitutions.institutionType,
    group: higherEducationInstitutions.institutionGroup,
    form: higherEducationInstitutions.institutionForm,
    status: higherEducationInstitutions.status,
    dataYear: higherEducationInstitutions.dataYear,
    sourceName: higherEducationInstitutions.sourceName,
    sourceUpdatedAt: higherEducationInstitutions.sourceUpdatedAt,
  }).from(higherEducationInstitutions)
    .where(or(
      sql`lower(${higherEducationInstitutions.name}) like ${prefix} escape '\\'`,
      sql`lower(${higherEducationInstitutions.institutionCode}) like ${prefix} escape '\\'`,
    ))
    .orderBy(asc(higherEducationInstitutions.name))
    .limit(20)

  return { items: rows, limit: 20 }
})
