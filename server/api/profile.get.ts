import { createError, defineEventHandler } from 'h3'
import { and, eq, inArray, sql } from 'drizzle-orm'
import { auth } from '../auth'
import { getDatabase } from '../db'
import { higherEducationInstitutions, settings, studyPrograms, users } from '../db/schema'

export default defineEventHandler(async (event) => {
  const headers = new Headers()
  for (const [key, value] of Object.entries(event.node.req.headers)) if (typeof value === 'string') headers.set(key, value)
  const session = await auth.api.getSession({ headers })
  if (!session) throw createError({ statusCode: 401, statusMessage: 'Sesi belum login.' })
  const db = getDatabase()
  const [profile] = await db.select().from(users).where(eq(users.id, session.user.id)).limit(1)
  if (!profile) throw createError({ statusCode: 404, statusMessage: 'Profil tidak ditemukan.' })
  const preferenceRows = await db.select({
    key: settings.settingKey,
    value: settings.settingValue,
  }).from(settings).where(eq(settings.userId, session.user.id))
  const preferences = new Map(preferenceRows.map((row) => {
    let value = row.value
    if (typeof value === 'string') {
      try {
        value = JSON.parse(value)
      } catch {
        // Keep legacy non-JSON setting values readable.
      }
    }
    return [row.key, value]
  }))
  const savedText = (key: string) => {
    const value = preferences.get(key)
    return typeof value === 'string' ? value : ''
  }
  const institutionIds = [
    profile.universityChoice1Id,
    profile.universityChoice2Id,
  ].filter((value): value is string => Boolean(value))
  const programIds = [
    profile.studyProgramChoice1Id,
    profile.studyProgramChoice2Id,
  ].filter((value): value is string => Boolean(value))
  const [institutions, programs] = await Promise.all([
    institutionIds.length
      ? db.select().from(higherEducationInstitutions).where(inArray(higherEducationInstitutions.institutionId, institutionIds))
      : Promise.resolve([]),
    programIds.length
      ? db.select().from(studyPrograms).where(inArray(studyPrograms.studyProgramId, programIds))
      : Promise.resolve([]),
  ])
  const institutionById = new Map(institutions.map(item => [item.institutionId, item]))
  const programById = new Map(programs.map(item => [item.studyProgramId, item]))
  const { id, email, name, username, onboardingCompleted, mustChangePassword, ...data } = profile
  const targetUniversity = data.targetUniversity || savedText('target_university')
  const targetMajor = data.targetMajor || savedText('target_major')
  const targetScore = data.targetScore ?? (() => {
    const value = preferences.get('target_score')
    return typeof value === 'number' ? value : null
  })()
  async function resolveLegacyChoice(institutionName: string, programName: string) {
    if (!institutionName || !programName) return null
    const institutionMatches = await db.select({
      institutionId: higherEducationInstitutions.institutionId,
      name: higherEducationInstitutions.name,
    }).from(higherEducationInstitutions)
      .where(sql`lower(${higherEducationInstitutions.name}) = lower(${institutionName})`)
      .limit(2)
    const [institution] = institutionMatches
    if (institutionMatches.length !== 1 || !institution) return null
    const programMatches = await db.select({
      studyProgramId: studyPrograms.studyProgramId,
      name: studyPrograms.name,
    }).from(studyPrograms)
      .where(and(
        eq(studyPrograms.institutionId, institution.institutionId),
        eq(studyPrograms.status, 'ACTIVE'),
        sql`lower(${studyPrograms.name}) = lower(${programName})`,
      ))
      .limit(2)
    const [program] = programMatches
    if (programMatches.length !== 1 || !program) return null
    return {
      institutionId: institution.institutionId,
      institutionName: institution.name,
      programId: program.studyProgramId,
      programName: program.name,
    }
  }
  const [legacyChoice1, legacyChoice2] = await Promise.all([
    profile.universityChoice1Id ? Promise.resolve(null) : resolveLegacyChoice(targetUniversity, targetMajor),
    profile.universityChoice2Id ? Promise.resolve(null) : resolveLegacyChoice(
      profile.secondTargetUniversity || '',
      profile.secondTargetMajor || '',
    ),
  ])
  const choice1 = legacyChoice1 || {
    institutionId: profile.universityChoice1Id,
    institutionName: institutionById.get(profile.universityChoice1Id || '')?.name || targetUniversity,
    programId: profile.studyProgramChoice1Id,
    programName: programById.get(profile.studyProgramChoice1Id || '')?.name || targetMajor,
  }
  const choice2 = legacyChoice2 || {
    institutionId: profile.universityChoice2Id,
    institutionName: institutionById.get(profile.universityChoice2Id || '')?.name || profile.secondTargetUniversity || '',
    programId: profile.studyProgramChoice2Id,
    programName: programById.get(profile.studyProgramChoice2Id || '')?.name || profile.secondTargetMajor || '',
  }
  return {
    id,
    email,
    name,
    username,
    onboardingCompleted,
    mustChangePassword,
    profile: {
      ...data,
      targetUniversity,
      targetMajor,
      targetScore,
      choice1,
      choice2,
    },
  }
})
