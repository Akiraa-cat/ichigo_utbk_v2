import { and, eq } from 'drizzle-orm'
import { createError, defineEventHandler, readBody } from 'h3'
import { auth } from '../auth'
import { getDatabase } from '../db'
import { higherEducationInstitutions, settings, studyPrograms, users } from '../db/schema'

type Choice = {
  institutionId: string
  institutionName: string
  programId: string
  programName: string
} | null

function optionalId(body: Record<string, unknown>, key: string): string | null | undefined {
  if (!Object.prototype.hasOwnProperty.call(body, key)) return undefined
  const value = body[key]
  if (value === null || value === '') return null
  if (typeof value !== 'string' || value.length > 128) {
    throw createError({ statusCode: 400, statusMessage: `Pilihan ${key} tidak valid.` })
  }
  return value
}

function optionalText(body: Record<string, unknown>, key: string, maxLength: number): string | undefined {
  if (!Object.prototype.hasOwnProperty.call(body, key)) return undefined
  const value = body[key]
  if (value === null) return undefined
  if (typeof value !== 'string' || value.length > maxLength) {
    throw createError({ statusCode: 400, statusMessage: `Field ${key} tidak valid.` })
  }
  return value.trim()
}

export default defineEventHandler(async (event) => {
  const headers = new Headers()
  for (const [key, value] of Object.entries(event.node.req.headers)) {
    if (typeof value === 'string') headers.set(key, value)
  }
  const session = await auth.api.getSession({ headers })
  if (!session) throw createError({ statusCode: 401, statusMessage: 'Sesi belum login.' })

  const body = await readBody<Record<string, unknown>>(event)
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw createError({ statusCode: 400, statusMessage: 'Data profil tidak valid.' })
  }

  const name = optionalText(body, 'name', 120)
  const fullName = optionalText(body, 'fullName', 120)
  const learningGoal = optionalText(body, 'learningGoal', 500)
  const schoolName = optionalText(body, 'schoolName', 160)
  const educationLevel = optionalText(body, 'educationLevel', 80)
  const reminderPreference = optionalText(body, 'reminderPreference', 80)
  const targetSubtests = optionalText(body, 'targetSubtests', 500)
  const utbkDate = optionalText(body, 'utbkDate', 10)
  if (name !== undefined && !name) {
    throw createError({ statusCode: 400, statusMessage: 'Nama tidak boleh kosong.' })
  }
  if (utbkDate !== undefined) {
    const parsedDate = /^\d{4}-\d{2}-\d{2}$/.test(utbkDate)
      ? new Date(`${utbkDate}T00:00:00.000Z`)
      : null
    if (!parsedDate || Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== utbkDate) {
      throw createError({ statusCode: 400, statusMessage: 'Tanggal UTBK tidak valid.' })
    }
  }

  const graduationYear = body.graduationYear
  if (graduationYear !== undefined && graduationYear !== null &&
    (typeof graduationYear !== 'number' || !Number.isInteger(graduationYear) || graduationYear < 2000 || graduationYear > 2100)) {
    throw createError({ statusCode: 400, statusMessage: 'Tahun kelulusan tidak valid.' })
  }

  const targetScore = body.targetScore
  if (targetScore !== undefined &&
    (typeof targetScore !== 'number' || !Number.isInteger(targetScore) || targetScore < 100 || targetScore > 1000)) {
    throw createError({ statusCode: 400, statusMessage: 'Target nilai harus berupa bilangan bulat 100–1000.' })
  }

  const onboardingCompleted = body.onboardingCompleted
  if (onboardingCompleted !== undefined && typeof onboardingCompleted !== 'boolean') {
    throw createError({ statusCode: 400, statusMessage: 'Status setup tidak valid.' })
  }

  const choiceFields = [
    ['universityChoice1Id', 'studyProgramChoice1Id'],
    ['universityChoice2Id', 'studyProgramChoice2Id'],
  ] as const
  const hasChoice1 = choiceFields[0].some(key => Object.prototype.hasOwnProperty.call(body, key))
  const hasChoice2 = choiceFields[1].some(key => Object.prototype.hasOwnProperty.call(body, key))
  for (const [institutionKey, programKey] of choiceFields) {
    if (Object.prototype.hasOwnProperty.call(body, institutionKey) !== Object.prototype.hasOwnProperty.call(body, programKey)) {
      throw createError({ statusCode: 400, statusMessage: 'Pilihan perguruan tinggi dan program studi harus dikirim berpasangan.' })
    }
  }

  const db = getDatabase()
  const result = await db.transaction(async (tx) => {
    const [current] = await tx.select().from(users).where(eq(users.id, session.user.id)).limit(1)
    if (!current) throw createError({ statusCode: 404, statusMessage: 'Profil tidak ditemukan.' })

    async function resolveChoice(institutionKey: string, programKey: string): Promise<Choice> {
      const institutionId = optionalId(body, institutionKey)
      const programId = optionalId(body, programKey)
      if (!institutionId && !programId) return null
      if (!institutionId || !programId) {
        throw createError({ statusCode: 400, statusMessage: 'Pilih perguruan tinggi dan program studi yang sesuai.' })
      }

      const [institution] = await tx.select({
        institutionId: higherEducationInstitutions.institutionId,
        name: higherEducationInstitutions.name,
      }).from(higherEducationInstitutions)
        .where(eq(higherEducationInstitutions.institutionId, institutionId))
        .limit(1)
      if (!institution) throw createError({ statusCode: 400, statusMessage: 'Perguruan tinggi tidak ditemukan.' })

      const [program] = await tx.select({
        studyProgramId: studyPrograms.studyProgramId,
        name: studyPrograms.name,
      }).from(studyPrograms)
        .where(and(
          eq(studyPrograms.studyProgramId, programId),
          eq(studyPrograms.institutionId, institutionId),
          eq(studyPrograms.status, 'ACTIVE'),
        ))
        .limit(1)
      if (!program) throw createError({ statusCode: 400, statusMessage: 'Program studi tidak sesuai dengan perguruan tinggi yang dipilih.' })

      return {
        institutionId: institution.institutionId,
        institutionName: institution.name,
        programId: program.studyProgramId,
        programName: program.name,
      }
    }

    async function resolveStoredChoice(institutionId: string, programId: string): Promise<Choice> {
      const [institution] = await tx.select({
        institutionId: higherEducationInstitutions.institutionId,
        name: higherEducationInstitutions.name,
      }).from(higherEducationInstitutions)
        .where(eq(higherEducationInstitutions.institutionId, institutionId))
        .limit(1)
      const [program] = await tx.select({
        studyProgramId: studyPrograms.studyProgramId,
        name: studyPrograms.name,
      }).from(studyPrograms)
        .where(and(
          eq(studyPrograms.studyProgramId, programId),
          eq(studyPrograms.institutionId, institutionId),
        ))
        .limit(1)
      if (!institution || !program) return null
      return {
        institutionId: institution.institutionId,
        institutionName: institution.name,
        programId: program.studyProgramId,
        programName: program.name,
      }
    }

    const choice1 = hasChoice1 ? await resolveChoice(...choiceFields[0]) : undefined
    const choice2 = hasChoice2 ? await resolveChoice(...choiceFields[1]) : undefined
    if (hasChoice1 && !choice1) {
      throw createError({ statusCode: 400, statusMessage: 'Pilihan perguruan tinggi dan program studi pertama wajib diisi.' })
    }

    const completingSetup = onboardingCompleted === true
    const effectiveChoice1 = choice1 === undefined
      ? current.universityChoice1Id && current.studyProgramChoice1Id
        ? await resolveStoredChoice(current.universityChoice1Id, current.studyProgramChoice1Id)
        : null
      : choice1
    const effectiveScore = targetScore === undefined ? current.targetScore : targetScore
    if (completingSetup && (!effectiveChoice1 || effectiveScore === null)) {
      throw createError({ statusCode: 400, statusMessage: 'Pilihan pertama dan target nilai wajib diisi untuk menyelesaikan setup.' })
    }

    const updates = {
      updatedAt: new Date(),
      ...(name !== undefined ? { name } : {}),
      ...(fullName !== undefined ? { fullName } : {}),
      ...(learningGoal !== undefined ? { learningGoal } : {}),
      ...(schoolName !== undefined ? { schoolName } : {}),
      ...(educationLevel !== undefined ? { educationLevel } : {}),
      ...(graduationYear !== undefined ? { graduationYear } : {}),
      ...(reminderPreference !== undefined ? { reminderPreference } : {}),
      ...(targetSubtests !== undefined ? { targetSubtests } : {}),
      ...(utbkDate !== undefined ? { utbkDate } : {}),
      ...(targetScore !== undefined ? { targetScore } : {}),
      ...(choice1 ? {
        universityChoice1Id: choice1.institutionId,
        studyProgramChoice1Id: choice1.programId,
        targetUniversity: choice1.institutionName,
        targetMajor: choice1.programName,
      } : {}),
      ...(choice2 ? {
        universityChoice2Id: choice2.institutionId,
        studyProgramChoice2Id: choice2.programId,
        secondTargetUniversity: choice2.institutionName,
        secondTargetMajor: choice2.programName,
      } : {}),
      ...(hasChoice2 && !choice2 ? {
        universityChoice2Id: null,
        studyProgramChoice2Id: null,
        secondTargetUniversity: null,
        secondTargetMajor: null,
      } : {}),
      ...(completingSetup ? { onboardingCompleted: true } : {}),
    }
    await tx.update(users).set(updates).where(eq(users.id, session.user.id))

    const preferences = [
      ...(targetScore !== undefined ? [{ settingKey: 'target_score', settingValue: targetScore }] : []),
      ...(utbkDate !== undefined ? [{ settingKey: 'utbk_date', settingValue: utbkDate }] : []),
      ...(targetSubtests !== undefined ? [
        { settingKey: 'target_subtests', settingValue: targetSubtests },
        { settingKey: 'focus_subtests', settingValue: targetSubtests },
      ] : []),
      ...(choice1 ? [
        { settingKey: 'target_university', settingValue: choice1.institutionName },
        { settingKey: 'target_major', settingValue: choice1.programName },
      ] : []),
      ...(choice2 ? [
        { settingKey: 'second_target_university', settingValue: choice2.institutionName },
        { settingKey: 'second_target_major', settingValue: choice2.programName },
      ] : []),
      ...(hasChoice2 && !choice2 ? [
        { settingKey: 'second_target_university', settingValue: '' },
        { settingKey: 'second_target_major', settingValue: '' },
      ] : []),
    ]
    for (const preference of preferences) {
      await tx.insert(settings).values({
        userId: session.user.id,
        settingKey: preference.settingKey,
        settingValue: preference.settingValue,
      }).onConflictDoUpdate({
        target: [settings.userId, settings.settingKey],
        set: { settingValue: preference.settingValue, updatedAt: new Date() },
      })
    }

    return { id: current.id, onboardingCompleted: completingSetup || current.onboardingCompleted }
  })

  return result
})
