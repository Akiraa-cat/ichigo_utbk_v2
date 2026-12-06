import { createHash, randomUUID } from 'node:crypto'
import {
  and,
  asc,
  desc,
  eq,
  inArray,
  sql,
} from 'drizzle-orm'
import type { AnyPgColumn, PgTable } from 'drizzle-orm/pg-core'
import { createError } from 'h3'
import { getDatabase } from '../db'
import { runIdempotentWrite } from '../repositories/request-ledger'
import { AppError } from '../utils/app-error'
import { stableJsonStringify } from '../utils/stable-json'
import { readVocabularyImportState } from '../utils/vocabulary-import-state'
import {
  legacyFields,
  loadVocabulary,
  mapVocabulary,
  normalizePartOfSpeech,
  VOCABULARY_LANGUAGES,
} from '../utils/vocabulary'
import type { Database, DatabaseExecutor, Transaction } from '../utils/vocabulary'
import {
  activityTypes,
  applications,
  higherEducationInstitutions,
  noteSubtests,
  notes,
  scheduleEntries,
  settings,
  studyPrograms,
  studySessionSubtests,
  studySessions,
  tryoutScores,
  vocabularyImportBatches,
  vocabularySynonyms,
  vocabularies,
  users,
  notificationJobs,
} from '../db/schema'

const SUBTEST_CODES = ['PU', 'PPU', 'PBM', 'PK', 'LBI', 'LBE', 'PM']
const NOTE_CATEGORIES = ['UTBK', 'RANDOM']
const BATCH_SIZE = 25
const MAX_IMPORT_ROWS = 500
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

function requireRequestId(value: unknown): string {
  const requestId = String(value || '').trim()
  if (!UUID_PATTERN.test(requestId)) throw new AppError('request_id must be a UUID.')
  return requestId
}

async function idempotentWrite<T>(
  action: string,
  requestIdValue: unknown,
  payload: unknown,
  operation: (tx: Transaction) => Promise<T>,
  userId: string,
): Promise<T> {
  const requestId = requireRequestId(requestIdValue)
  const record = payload && typeof payload === 'object' && !Array.isArray(payload)
    ? payload as Record<string, unknown>
    : {}
  const legacyPayloads: Record<string, unknown> = {
    saveSettings: record.settings || {},
    saveApplication: record.data || {},
    deleteApplication: { application_id: record.application_id },
    saveTryout: record.data || {},
    deleteTryout: { tryout_id: record.tryout_id },
    saveSession: record.data || {},
    deleteSession: { session_id: record.session_id },
    saveScheduleEntry: record.data || {},
    deleteScheduleEntry: { schedule_id: record.schedule_id },
    saveNote: record.data || {},
    deleteNote: { note_id: record.note_id },
    saveVocabulary: record.data || {},
    deleteVocabulary: { vocabulary_id: record.vocabulary_id },
    bulkImportVocabularyBatch: {
      import_id: record.import_id,
      batch_number: record.batch_number,
      total_rows: record.total_rows,
      items: record.items || [],
    },
  }
  return runIdempotentWrite(
    action,
    requestId,
    payload,
    operation,
    (tx, legacyAction, entityId) => resolveLegacyRequestResult<T>(tx, legacyAction, entityId, userId),
    legacyPayloads[action] ?? payload,
    userId,
  )
}

async function resolveLegacyRequestResult<T>(
  tx: Transaction,
  action: string,
  entityId: string | null,
  userId: string,
): Promise<T> {
  let result: unknown
  if (action === 'saveSettings') {
    result = await getSettings(tx, userId)
  } else if (action === 'saveApplication' && entityId) {
    const [row] = await tx.select().from(applications).where(and(eq(applications.applicationId, entityId), eq(applications.userId, userId))).limit(1)
    if (row) result = mapApplication(row)
  } else if (action === 'saveTryout' && entityId) {
    const [row] = await tx.select().from(tryoutScores).where(and(eq(tryoutScores.tryoutId, entityId), eq(tryoutScores.userId, userId))).limit(1)
    if (row) result = mapTryout(row)
  } else if (action === 'saveSession' && entityId) {
    const [row] = await tx.select().from(studySessions).where(and(eq(studySessions.sessionId, entityId), eq(studySessions.userId, userId))).limit(1)
    if (row) {
      const relations = await tx.select().from(studySessionSubtests)
        .where(eq(studySessionSubtests.sessionId, entityId))
      result = mapSession(row, relations.map(item => item.subtestCode))
    }
  } else if (action === 'saveScheduleEntry' && entityId) {
    const [row] = await tx.select().from(scheduleEntries).where(and(eq(scheduleEntries.scheduleId, entityId), eq(scheduleEntries.userId, userId))).limit(1)
    if (row) result = mapSchedule(row)
  } else if (action === 'saveNote' && entityId) {
    result = await loadNote(tx, entityId, userId)
  } else if (action === 'saveVocabulary' && entityId) {
    result = await loadVocabulary(tx, entityId)
  } else if (action === 'bulkImportVocabularyBatch' && entityId) {
    const separator = entityId.lastIndexOf(':')
    if (separator > 0) {
      const importId = entityId.slice(0, separator)
      const batchNumber = Number(entityId.slice(separator + 1))
      const [batch] = await tx.select().from(vocabularyImportBatches).where(and(
        eq(vocabularyImportBatches.importId, importId),
        eq(vocabularyImportBatches.batchNumber, batchNumber),
        eq(vocabularyImportBatches.userId, userId),
      )).limit(1)
      if (batch) result = readVocabularyImportState(batch.state).result
    }
  } else if (action.startsWith('delete') && entityId) {
    result = { deleted: true, id: entityId }
  }
  if (result === undefined || result === null) {
    throw new AppError('Completed legacy request result is no longer available.')
  }
  return result as T
}

function validDate(value: unknown, field: string): string {
  const text = String(value || '')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) throw new AppError(`${field} must use YYYY-MM-DD.`)
  const date = new Date(`${text}T00:00:00.000Z`)
  if (Number.isNaN(date.getTime()) || date.toISOString().slice(0, 10) !== text) {
    throw new AppError(`${field} is not a valid date.`)
  }
  return text
}

function validTime(value: unknown, field: string): string {
  const text = String(value || '')
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(text)) throw new AppError(`${field} must use HH:mm.`)
  return text
}

function optionalNumber(value: unknown, field: string, min: number, max: number): number | null {
  if (value === '' || value === null || value === undefined) return null
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed < min || parsed > max) {
    throw new AppError(`${field} must be between ${min} and ${max}.`)
  }
  return parsed
}

function mapApplication(row: typeof applications.$inferSelect) {
  return {
    ...legacyFields(row.legacyData),
    application_id: row.applicationId,
    application_name: row.applicationName,
    chart_color: row.chartColor,
    created_at: row.createdAt?.toISOString() || '',
    updated_at: row.updatedAt?.toISOString() || '',
  }
}

function mapTryout(row: typeof tryoutScores.$inferSelect) {
  return {
    ...legacyFields(row.legacyData),
    tryout_id: row.tryoutId,
    application_id: row.applicationId || '',
    tryout_name: row.tryoutName,
    tryout_date: row.tryoutDate,
    PU: row.pu,
    PPU: row.ppu,
    PBM: row.pbm,
    PK: row.pk,
    LBI: row.lbi,
    LBE: row.lbe,
    PM: row.pm,
    overall_score: row.overallScore,
    notes: row.notes || '',
    created_at: row.createdAt?.toISOString() || '',
    updated_at: row.updatedAt?.toISOString() || '',
  }
}

function mapSession(row: typeof studySessions.$inferSelect, subtests: string[] = []) {
  return {
    ...legacyFields(row.legacyData),
    session_id: row.sessionId,
    study_date: row.studyDate,
    start_time: row.startTime?.slice(0, 5) || '',
    duration_minutes: row.durationMinutes,
    notes: row.notes || '',
    created_at: row.createdAt?.toISOString() || '',
    updated_at: row.updatedAt?.toISOString() || '',
    subtests,
  }
}

function mapSchedule(row: typeof scheduleEntries.$inferSelect) {
  return {
    ...legacyFields(row.legacyData),
    schedule_id: row.scheduleId,
    schedule_date: row.scheduleDate,
    activity_code: row.activityCode,
    title: row.title || '',
    details: row.details || '',
    scheduled_time: row.scheduledTime?.slice(0, 5) || '',
    status: row.status,
    completed_at: row.completedAt?.toISOString() || null,
    created_at: row.createdAt?.toISOString() || '',
    updated_at: row.updatedAt?.toISOString() || '',
  }
}

function mapActivity(row: typeof activityTypes.$inferSelect) {
  return {
    ...legacyFields(row.legacyData),
    activity_code: row.activityCode,
    activity_name: row.activityName,
    background_color: row.backgroundColor || '',
    text_color: row.textColor || '',
    sort_order: row.sortOrder,
    is_active: row.isActive,
    created_at: row.createdAt?.toISOString() || '',
    updated_at: row.updatedAt?.toISOString() || '',
  }
}

function mapNote(row: typeof notes.$inferSelect, subtests: string[], tryout?: typeof tryoutScores.$inferSelect | null) {
  let content: unknown = null
  try {
    content = JSON.parse(row.content)
  } catch {
    content = null
  }
  return {
    ...legacyFields(row.legacyData),
    note_id: row.noteId,
    note_date: row.noteDate,
    category: row.category,
    content,
    tryout_id: row.tryoutId || '',
    created_at: row.createdAt?.toISOString() || '',
    updated_at: row.updatedAt?.toISOString() || '',
    subtests,
    tryout: tryout ? {
      tryout_id: tryout.tryoutId,
      tryout_name: tryout.tryoutName,
      tryout_date: tryout.tryoutDate,
    } : null,
  }
}

async function getSettings(db: DatabaseExecutor, userId: string) {
  const [rows, [profile]] = await Promise.all([
    db.select().from(settings).where(eq(settings.userId, userId)),
    db.select({
    utbkDate: users.utbkDate,
    targetScore: users.targetScore,
    targetUniversity: users.targetUniversity,
    targetMajor: users.targetMajor,
    secondTargetUniversity: users.secondTargetUniversity,
    secondTargetMajor: users.secondTargetMajor,
    targetSubtests: users.targetSubtests,
    choice1InstitutionId: users.universityChoice1Id,
    choice1ProgramId: users.studyProgramChoice1Id,
    choice1InstitutionName: sql<string | null>`(
      select ${higherEducationInstitutions.name}
      from ${higherEducationInstitutions}
      where ${higherEducationInstitutions.institutionId} = ${users.universityChoice1Id}
    )`.as('choice1_institution_name'),
    choice1ProgramName: sql<string | null>`(
      select ${studyPrograms.name}
      from ${studyPrograms}
      where ${studyPrograms.studyProgramId} = ${users.studyProgramChoice1Id}
    )`.as('choice1_program_name'),
    choice2InstitutionId: users.universityChoice2Id,
    choice2ProgramId: users.studyProgramChoice2Id,
    choice2InstitutionName: sql<string | null>`(
      select ${higherEducationInstitutions.name}
      from ${higherEducationInstitutions}
      where ${higherEducationInstitutions.institutionId} = ${users.universityChoice2Id}
    )`.as('choice2_institution_name'),
    choice2ProgramName: sql<string | null>`(
      select ${studyPrograms.name}
      from ${studyPrograms}
      where ${studyPrograms.studyProgramId} = ${users.studyProgramChoice2Id}
    )`.as('choice2_program_name'),
    }).from(users).where(eq(users.id, userId)).limit(1),
  ])
  const values = Object.fromEntries(rows.map(row => [row.settingKey, row.settingValue]))
  if (!values.timezone) values.timezone = process.env.APP_TIMEZONE || 'Asia/Jakarta'
  if (profile) {
    if (!values.exam_date && profile.utbkDate) values.exam_date = profile.utbkDate
    if (values.target_score === undefined && profile.targetScore !== null) values.target_score = profile.targetScore
    values.choice_1_institution_id = profile.choice1InstitutionId
    values.choice_1_program_id = profile.choice1ProgramId
    values.choice_1_institution = profile.choice1InstitutionName || profile.targetUniversity || ''
    values.choice_1_program = profile.choice1ProgramName || profile.targetMajor || ''
    values.choice_2_institution_id = profile.choice2InstitutionId
    values.choice_2_program_id = profile.choice2ProgramId
    values.choice_2_institution = profile.choice2InstitutionName || profile.secondTargetUniversity || ''
    values.choice_2_program = profile.choice2ProgramName || profile.secondTargetMajor || ''
    if (!values.target_university && profile.targetUniversity) values.target_university = profile.targetUniversity
    if (!values.target_major && profile.targetMajor) values.target_major = profile.targetMajor
    if (profile.targetSubtests !== null && profile.targetSubtests !== undefined) {
      values.focus_subtests = profile.targetSubtests
    }
  }
  return values
}

async function listSessions(db: Database, query: Record<string, unknown> = {}, userId: string) {
  const conditions = []
  conditions.push(eq(studySessions.userId, userId))
  if (query.start_date) conditions.push(sql`${studySessions.studyDate} >= ${String(query.start_date)}`)
  if (query.end_date) conditions.push(sql`${studySessions.studyDate} <= ${String(query.end_date)}`)
  const rows = await db.select().from(studySessions)
    .where(conditions.length ? and(...conditions) : undefined)
  const relations = rows.length
    ? await db.select().from(studySessionSubtests)
      .where(inArray(studySessionSubtests.sessionId, rows.map(row => row.sessionId)))
    : []
  const grouped = new Map<string, string[]>()
  for (const relation of relations) {
    const list = grouped.get(relation.sessionId) || []
    list.push(relation.subtestCode)
    grouped.set(relation.sessionId, list)
  }
  return rows.map(row => mapSession(row, grouped.get(row.sessionId) || []))
}

async function listSchedule(db: Database, query: Record<string, unknown> = {}, userId: string) {
  const conditions = []
  conditions.push(eq(scheduleEntries.userId, userId))
  if (query.start_date) conditions.push(sql`${scheduleEntries.scheduleDate} >= ${String(query.start_date)}`)
  if (query.end_date) conditions.push(sql`${scheduleEntries.scheduleDate} <= ${String(query.end_date)}`)
  const rows = await db.select().from(scheduleEntries)
    .where(conditions.length ? and(...conditions) : undefined)
  return rows.map(mapSchedule)
}

async function appData(db: Database, userId: string) {
  const [settingsData, applicationRows, tryoutRows, sessions, activityRows, schedules] = await Promise.all([
    getSettings(db, userId),
    db.select().from(applications).where(eq(applications.userId, userId)),
    db.select().from(tryoutScores).where(eq(tryoutScores.userId, userId)),
    listSessions(db, {}, userId),
    db.select().from(activityTypes),
    listSchedule(db, {}, userId),
  ])
  return {
    settings: settingsData,
    applications: applicationRows.map(mapApplication),
    tryouts: tryoutRows.map(mapTryout),
    sessions,
    activityTypes: activityRows.map(mapActivity),
    schedules,
  }
}

async function saveSettings(db: Transaction, input: unknown, userId: string) {
  if (!input || typeof input !== 'object' || Array.isArray(input)) throw new AppError('Settings object is required.')
  const values = input as Record<string, unknown>
  const allowed = new Set([
    'exam_date',
    'target_score',
    'focus_subtests',
    'daily_study_target',
    'preferred_session_duration',
    'timezone',
  ])
  for (const key of Object.keys(values)) {
    if (!allowed.has(key)) throw new AppError(`Unknown setting: ${key}`)
  }
  if ('target_score' in values && (
    typeof values.target_score !== 'number' ||
    !Number.isInteger(values.target_score) ||
    values.target_score < 100 ||
    values.target_score > 1000
  )) {
    throw new AppError('target_score must be an integer between 100 and 1000.')
  }
  for (const [key, value] of Object.entries(values)) {
    await db.insert(settings).values({
      userId,
      settingKey: key,
      settingValue: value,
      updatedAt: new Date(),
    }).onConflictDoUpdate({
      target: [settings.userId, settings.settingKey],
      set: { settingValue: value, updatedAt: new Date() },
    })
  }
  const profileValues = {
    utbkDate: typeof values.exam_date === 'string' ? values.exam_date : undefined,
    targetScore: typeof values.target_score === 'number' ? values.target_score : undefined,
    targetUniversity: typeof values.target_university === 'string' ? values.target_university : undefined,
    targetMajor: typeof values.target_major === 'string' ? values.target_major : undefined,
    targetSubtests: typeof values.focus_subtests === 'string' ? values.focus_subtests : undefined,
    updatedAt: new Date(),
  }
  await db.update(users).set(profileValues).where(eq(users.id, userId))
  return getSettings(db, userId)
}

async function saveApplication(db: Transaction, input: Record<string, unknown>, requestId: string, userId: string) {
  const name = String(input.application_name || '').trim()
  if (!name) throw new AppError('application_name is required.')
  const explicitId = String(input.application_id || '').trim()
  const id = explicitId || requestId
  const [duplicate] = await db.select().from(applications)
    .where(and(eq(applications.userId, userId), sql`lower(${applications.applicationName}) = lower(${name})`))
    .limit(1)
  if (duplicate && duplicate.applicationId !== id) throw new AppError('Application name already exists.')
  const [existing] = await db.select().from(applications)
    .where(and(eq(applications.applicationId, id), eq(applications.userId, userId))).limit(1)
  if (explicitId && !existing) throw new AppError('Application not found.')
  const now = new Date()
  const values = {
    applicationId: id,
    userId,
    applicationName: name,
    chartColor: input.chart_color === undefined ? existing?.chartColor || null : String(input.chart_color || ''),
    updatedAt: now,
    legacyData: existing?.legacyData || {},
  }
  const [saved] = existing
    ? await db.update(applications).set(values).where(and(eq(applications.applicationId, id), eq(applications.userId, userId))).returning()
    : await db.insert(applications).values({ ...values, createdAt: now }).returning()
  if (!saved) throw new AppError('Application save returned no record.')
  return mapApplication(saved)
}

async function saveTryout(db: Transaction, input: Record<string, unknown>, requestId: string, userId: string) {
  const explicitId = String(input.tryout_id || '').trim()
  const id = explicitId || requestId
  const name = String(input.tryout_name || '').trim()
  if (!name) throw new AppError('tryout_name is required.')
  const now = new Date()
  const scores = Object.fromEntries(SUBTEST_CODES.map((code) => [
    code.toLowerCase(),
    optionalNumber(input[code], code, 100, 1000),
  ]))
  const overallScore = input.overall_score === undefined
    ? undefined
    : optionalNumber(input.overall_score, 'overall_score', 100, 1000)
  const applicationId = String(input.application_id || '').trim() || null
  if (applicationId) {
    const [application] = await db.select().from(applications).where(and(
      eq(applications.applicationId, applicationId),
      eq(applications.userId, userId),
    )).limit(1)
    if (!application) throw new AppError('Application not found.')
  }
  const [existing] = await db.select().from(tryoutScores)
    .where(and(eq(tryoutScores.tryoutId, id), eq(tryoutScores.userId, userId))).limit(1)
  if (explicitId && !existing) throw new AppError('Tryout not found.')
  const values = {
    tryoutId: id,
    userId,
    applicationId,
    tryoutName: name,
    tryoutDate: validDate(input.tryout_date, 'tryout_date'),
    ...scores,
    ...(overallScore === undefined ? {} : { overallScore }),
    notes: input.notes === undefined ? existing?.notes || '' : String(input.notes || ''),
    updatedAt: now,
    legacyData: existing?.legacyData || {},
  }
  const [saved] = existing
    ? await db.update(tryoutScores).set(values).where(and(eq(tryoutScores.tryoutId, id), eq(tryoutScores.userId, userId))).returning()
    : await db.insert(tryoutScores).values({ ...values, createdAt: now }).returning()
  if (!saved) throw new AppError('Tryout save returned no record.')
  return mapTryout(saved)
}

async function saveSession(db: Transaction, input: Record<string, unknown>, requestId: string, userId: string) {
  const id = String(input.session_id || '').trim() || requestId
  const dateValue = validDate(input.study_date, 'study_date')
  const timeValue = validTime(input.start_time, 'start_time')
  const duration = optionalNumber(input.duration_minutes, 'duration_minutes', 1, 1440)
  const codes = Array.isArray(input.subtests) ? [...new Set(input.subtests)] : []
  for (const code of codes) if (!SUBTEST_CODES.includes(String(code))) throw new AppError(`Invalid subtest: ${code}`)
  const [existing] = await db.select().from(studySessions).where(and(eq(studySessions.sessionId, id), eq(studySessions.userId, userId))).limit(1)
  const now = new Date()
  const values = {
    sessionId: id,
    userId,
    studyDate: dateValue,
    startTime: timeValue,
    durationMinutes: duration,
    notes: String(input.notes || ''),
    updatedAt: now,
    legacyData: existing?.legacyData || {},
  }
  const [saved] = existing
    ? await db.update(studySessions).set(values).where(and(eq(studySessions.sessionId, id), eq(studySessions.userId, userId))).returning()
    : await db.insert(studySessions).values({ ...values, createdAt: now }).returning()
  if (!saved) throw new AppError('Study session save returned no record.')
  await db.delete(studySessionSubtests).where(eq(studySessionSubtests.sessionId, id))
  if (codes.length) {
    await db.insert(studySessionSubtests).values(codes.map((code) => ({
      sessionSubtestId: randomUUID(),
      sessionId: id,
      subtestCode: String(code),
      createdAt: now,
    })))
    const matchingSchedules = await db.select({ scheduleId: scheduleEntries.scheduleId })
      .from(scheduleEntries)
      .where(and(
        eq(scheduleEntries.userId, userId),
        eq(scheduleEntries.scheduleDate, dateValue),
        inArray(scheduleEntries.activityCode, codes.map(String)),
      ))
    if (matchingSchedules.length) {
      const scheduleIds = matchingSchedules.map(item => item.scheduleId)
      await db.update(scheduleEntries).set({
        status: 'completed',
        completedAt: now,
        updatedAt: now,
      }).where(and(
        eq(scheduleEntries.userId, userId),
        eq(scheduleEntries.scheduleDate, dateValue),
        inArray(scheduleEntries.scheduleId, scheduleIds),
      ))
      await db.update(notificationJobs).set({
        deliveryStatus: 'cancelled',
        updatedAt: now,
      }).where(and(
        eq(notificationJobs.userId, userId),
        eq(notificationJobs.notificationType, 'study_schedule'),
        inArray(notificationJobs.relatedEntityId, scheduleIds),
      ))
    }
  }
  return mapSession(saved, codes.map(String))
}

async function saveSchedule(db: Transaction, input: Record<string, unknown>, requestId: string, userId: string) {
  const id = String(input.schedule_id || '').trim() || requestId
  const dateValue = validDate(input.schedule_date, 'schedule_date')
  const code = String(input.activity_code || '')
  const title = typeof input.title === 'string' ? input.title.trim().slice(0, 160) : ''
  const details = typeof input.details === 'string' ? input.details.trim().slice(0, 1000) : ''
  const scheduledTime = typeof input.scheduled_time === 'string'
    ? input.scheduled_time.trim().slice(0, 5)
    : ''
  if (scheduledTime && !/^([01]\d|2[0-3]):[0-5]\d$/.test(scheduledTime)) {
    throw new AppError('scheduled_time must use HH:mm.')
  }
  const statusValue = input.status === 'completed'
    ? 'completed'
    : input.status === 'cancelled'
      ? 'cancelled'
      : 'scheduled'
  const [activity] = await db.select().from(activityTypes)
    .where(eq(activityTypes.activityCode, code)).limit(1)
  if (!activity || String(activity.isActive || '').toUpperCase() === 'FALSE') {
    throw new AppError('Invalid or inactive activity_code.')
  }
  const [duplicate] = await db.select().from(scheduleEntries)
    .where(and(eq(scheduleEntries.scheduleDate, dateValue), eq(scheduleEntries.activityCode, code))).limit(1)
  if (duplicate && duplicate.scheduleId !== id) throw new AppError('This activity already exists on this date.')
  const [existing] = await db.select().from(scheduleEntries).where(and(eq(scheduleEntries.scheduleId, id), eq(scheduleEntries.userId, userId))).limit(1)
  const now = new Date()
  const values = {
    scheduleId: id,
    userId,
    scheduleDate: dateValue,
    activityCode: code,
    title: title || null,
    details: details || null,
    scheduledTime: scheduledTime || null,
    status: statusValue,
    completedAt: statusValue === 'completed' ? (existing?.completedAt || now) : null,
    updatedAt: now,
    legacyData: existing?.legacyData || {},
  }
  const [saved] = existing
    ? await db.update(scheduleEntries).set(values).where(and(eq(scheduleEntries.scheduleId, id), eq(scheduleEntries.userId, userId))).returning()
    : await db.insert(scheduleEntries).values({ ...values, createdAt: now }).returning()
  if (!saved) throw new AppError('Schedule save returned no record.')
  await db.update(notificationJobs).set({
    deliveryStatus: 'cancelled',
    updatedAt: now,
  }).where(and(
    eq(notificationJobs.userId, userId),
    eq(notificationJobs.notificationType, 'study_schedule'),
    eq(notificationJobs.relatedEntityId, id),
    eq(notificationJobs.deliveryStatus, 'pending'),
  ))
  return mapSchedule(saved)
}

function validateNoteContent(value: unknown): string {
  let content = value
  if (typeof value === 'string') {
    try {
      content = JSON.parse(value)
    } catch {
      throw new AppError('Note content must be valid JSON.')
    }
  }
  if (!content || typeof content !== 'object' || Array.isArray(content) ||
      (content as Record<string, unknown>).type !== 'doc') {
    throw new AppError('Invalid rich text document format.')
  }
  const serialized = JSON.stringify(content)
  if (serialized.length > 45000) throw new AppError('Note content is too large.')
  return serialized
}

async function loadNote(db: DatabaseExecutor, noteId: string, userId: string) {
  const [row] = await db.select().from(notes).where(and(eq(notes.noteId, noteId), eq(notes.userId, userId))).limit(1)
  if (!row) throw new AppError('Note not found.')
  const [relations, tryout] = await Promise.all([
    db.select().from(noteSubtests).where(eq(noteSubtests.noteId, noteId)),
    row.tryoutId
      ? db.select().from(tryoutScores).where(and(eq(tryoutScores.tryoutId, row.tryoutId), eq(tryoutScores.userId, userId))).limit(1)
      : Promise.resolve([]),
  ])
  return mapNote(row, relations.map((item: typeof noteSubtests.$inferSelect) => item.subtestCode), tryout[0] || null)
}

async function saveNote(db: Transaction, input: Record<string, unknown>, requestId: string, userId: string) {
  const id = String(input.note_id || '').trim() || requestId
  const dateValue = validDate(input.note_date, 'note_date')
  const category = String(input.category || '').toUpperCase()
  if (!NOTE_CATEGORIES.includes(category)) throw new AppError('Category must be UTBK or RANDOM.')
  const content = validateNoteContent(input.content)
  let codes: string[] = Array.isArray(input.subtests)
    ? [...new Set(input.subtests.map(value => String(value).toUpperCase()))]
    : []
  if (!Array.isArray(input.subtests)) throw new AppError('Subtests must be an array.')
  for (const code of codes) if (!SUBTEST_CODES.includes(code)) throw new AppError(`Invalid subtest: ${code}`)
  let tryoutId = String(input.tryout_id || '').trim() || null
  if (category === 'RANDOM') {
    codes = []
    tryoutId = null
  }
  if (tryoutId) {
    const [tryout] = await db.select().from(tryoutScores).where(and(eq(tryoutScores.tryoutId, tryoutId), eq(tryoutScores.userId, userId))).limit(1)
    if (!tryout) throw new AppError('Selected Try Out does not exist.')
  }
  const [existing] = await db.select().from(notes).where(and(eq(notes.noteId, id), eq(notes.userId, userId))).limit(1)
  if (input.note_id && !existing) throw new AppError('Note not found.')
  const now = new Date()
  const values = {
    noteId: id,
    userId,
    noteDate: dateValue,
    category,
    content,
    tryoutId,
    updatedAt: now,
    legacyData: existing?.legacyData || {},
  }
  if (existing) {
    await db.update(notes).set(values).where(and(eq(notes.noteId, id), eq(notes.userId, userId)))
  } else {
    await db.insert(notes).values({ ...values, createdAt: now })
  }
  await db.delete(noteSubtests).where(eq(noteSubtests.noteId, id))
  if (codes.length) {
    await db.insert(noteSubtests).values(codes.map(code => ({
      noteSubtestId: randomUUID(),
      noteId: id,
      subtestCode: code,
      createdAt: now,
    })))
  }
  return loadNote(db, id, userId)
}

function validateVocabulary(
  input: Record<string, unknown>,
  options: { isUpdate?: boolean } = {},
) {
  const language = String(input.language || '').trim().toUpperCase()
  const word = String(input.word || '').trim()
  const definition = String(input.definition || '').trim()
  const translationId = String(input.translation_id || '').trim()
  const exampleSentence = String(input.example_sentence || '').trim()
  const exampleTranslation = String(input.example_translation || '').trim()
  const exampleTranslationTarget = String(input.example_translation_target || '').trim()
  const rawPartOfSpeech = String(input.part_of_speech || '').trim()
  const partOfSpeech = normalizePartOfSpeech(rawPartOfSpeech)

  if (!VOCABULARY_LANGUAGES.includes(language as (typeof VOCABULARY_LANGUAGES)[number])) {
    throw new AppError('Invalid vocabulary language.')
  }
  if (!word) throw new AppError('word is required.')

  const isMinimalEnglishCreate = !options.isUpdate && language === 'EN'
  if (language === 'ID' || options.isUpdate) {
    if (!definition && !(options.isUpdate && language === 'EN')) {
      throw new AppError('definition is required.')
    }
    if (rawPartOfSpeech && !partOfSpeech) {
      throw new AppError('Invalid part_of_speech.')
    }
    if (language === 'ID' && !partOfSpeech) {
      throw new AppError('Invalid part_of_speech.')
    }
  } else if (rawPartOfSpeech && !partOfSpeech) {
    throw new AppError('Invalid part_of_speech.')
  }

  const rawSynonyms = input.synonyms === undefined || input.synonyms === null ? [] : input.synonyms
  if (!Array.isArray(rawSynonyms)) throw new AppError('synonyms must be an array.')
  const synonyms = [...new Set(rawSynonyms.map(value => String(value || '').trim()).filter(Boolean))]

  const hasCompleteEnrichment = Boolean(
    partOfSpeech &&
    definition &&
    translationId &&
    exampleSentence &&
    exampleTranslation,
  )
  const autoEnrich = input.auto_enrich !== false && language === 'EN' && !hasCompleteEnrichment

  return {
    language,
    word,
    wordKey: word.normalize('NFC').toLowerCase(),
    definition: definition || null,
    translationId: translationId || null,
    partOfSpeech: isMinimalEnglishCreate ? partOfSpeech : (partOfSpeech || null),
    exampleSentence: exampleSentence || null,
    exampleTranslation: exampleTranslation || null,
    exampleTranslationTarget: exampleTranslationTarget || null,
    synonyms,
    autoEnrich,
  }
}

async function saveVocabulary(db: Transaction, vocabularyId: string | undefined, input: Record<string, unknown>) {
  const isUpdate = Boolean(String(vocabularyId || '').trim())
  const data = validateVocabulary(input, { isUpdate })
  const id = String(vocabularyId || '').trim() || randomUUID()
  const [existing] = await db.select().from(vocabularies)
    .where(eq(vocabularies.vocabularyId, id)).limit(1)
  if (vocabularyId && !existing) throw new AppError('Vocabulary not found.')
  const [duplicate] = await db.select().from(vocabularies)
    .where(and(eq(vocabularies.language, data.language), eq(vocabularies.wordKey, data.wordKey))).limit(1)
  if (duplicate && duplicate.vocabularyId !== id) throw new AppError('Duplicate vocabulary')
  const now = new Date()
  const enrichmentStatus = existing
    ? existing.enrichmentStatus
    : (data.autoEnrich ? 'pending' : 'completed')
  const values = {
    vocabularyId: id,
    language: data.language,
    word: data.word,
    wordKey: data.wordKey,
    partOfSpeech: data.partOfSpeech,
    translationId: data.translationId,
    definition: data.definition,
    exampleSentence: data.exampleSentence,
    exampleTranslation: data.exampleTranslation,
    exampleTranslationTarget: data.exampleTranslationTarget,
    enrichmentStatus,
    enrichedAt: existing?.enrichedAt ?? (enrichmentStatus === 'completed' ? now : null),
    enrichmentModel: existing?.enrichmentModel ?? null,
    enrichmentError: existing ? existing.enrichmentError : null,
    updatedAt: now,
    legacyData: existing?.legacyData || {},
  }
  if (existing) await db.update(vocabularies).set(values).where(eq(vocabularies.vocabularyId, id))
  else await db.insert(vocabularies).values({ ...values, createdAt: now })
  await db.delete(vocabularySynonyms).where(eq(vocabularySynonyms.vocabularyId, id))
  if (data.synonyms.length) {
    await db.insert(vocabularySynonyms).values(data.synonyms.map((synonym, index) => ({
      synonymId: randomUUID(),
      vocabularyId: id,
      synonym,
      sortOrder: index + 1,
      createdAt: now,
    })))
  }
  return loadVocabulary(db, id)
}

async function listVocabularies(db: Database, query: Record<string, unknown>) {
  const language = String(query.language || 'EN').trim().toUpperCase()
  if (!VOCABULARY_LANGUAGES.includes(language as (typeof VOCABULARY_LANGUAGES)[number])) {
    throw new AppError('Invalid vocabulary language.')
  }
  const search = String(query.search || '').trim()
  const letter = String(query.letter || '').trim().toUpperCase()
  if (letter && !/^[A-Z]$/.test(letter)) throw new AppError('Invalid letter filter.')
  const page = Math.max(1, Number.parseInt(String(query.page || 1), 10) || 1)
  const perPage = Math.min(100, Math.max(1, Number.parseInt(String(query.per_page || 20), 10) || 20))
  const allRows = await db.select().from(vocabularies).where(eq(vocabularies.language, language))
  const relations = allRows.length
    ? await db.select().from(vocabularySynonyms)
      .where(inArray(vocabularySynonyms.vocabularyId, allRows.map(row => row.vocabularyId)))
      .orderBy(asc(vocabularySynonyms.sortOrder))
    : []
  const synonyms = new Map<string, string[]>()
  for (const relation of relations) {
    const list = synonyms.get(relation.vocabularyId) || []
    list.push(relation.synonym)
    synonyms.set(relation.vocabularyId, list)
  }
  const alphabetCounts: Record<string, number> = Object.fromEntries('ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('').map(letterValue => [letterValue, 0]))
  const alphabetOf = (word: string) => {
    const first = word.trim().charAt(0).toUpperCase()
    return /^[A-Z]$/.test(first) ? first : '#'
  }
  let pendingEnrichmentCount = 0
  for (const item of allRows) {
    const alphabet = alphabetOf(item.word)
    if (alphabetCounts[alphabet] !== undefined) alphabetCounts[alphabet]++
    if (item.language === 'EN' && (item.enrichmentStatus === 'pending' || item.enrichmentStatus === 'failed')) {
      pendingEnrichmentCount++
    }
  }
  const needle = search.toLocaleLowerCase()
  const filtered = allRows.filter((item) => {
    if (letter && alphabetOf(item.word) !== letter) return false
    if (!needle) return true
    return [
      item.word,
      item.translationId || '',
      item.definition || '',
      item.exampleTranslation || '',
      ...(synonyms.get(item.vocabularyId) || []),
    ]
      .some(value => value.toLocaleLowerCase().includes(needle))
  }).sort((a, b) => a.word.toLocaleLowerCase().localeCompare(
    b.word.toLocaleLowerCase(), 'id', { numeric: true, sensitivity: 'base' },
  ))
  const totalItems = filtered.length
  const totalPages = Math.ceil(totalItems / perPage)
  const safePage = totalPages ? Math.min(page, totalPages) : 1
  const items = filtered.slice((safePage - 1) * perPage, safePage * perPage)
    .map(item => mapVocabulary(item, synonyms.get(item.vocabularyId) || []))
  return {
    items,
    current_page: safePage,
    per_page: perPage,
    total_items: totalItems,
    total_pages: totalPages,
    alphabet_counts: alphabetCounts,
    pending_enrichment_count: pendingEnrichmentCount,
  }
}

async function listNotes(db: Database, query: Record<string, unknown>, userId: string) {
  const page = Math.max(1, Number.parseInt(String(query.page || 1), 10) || 1)
  const perPage = Math.min(50, Math.max(1, Number.parseInt(String(query.per_page || 10), 10) || 10))
  const category = String(query.category || '').trim().toUpperCase()
  const subtestCode = String(query.subtest_code || '').trim().toUpperCase()
  const search = String(query.search || '').trim().toLocaleLowerCase()
  if (category && !NOTE_CATEGORIES.includes(category)) throw new AppError('Invalid note category.')
  if (subtestCode && !SUBTEST_CODES.includes(subtestCode)) throw new AppError('Invalid subtest filter.')
  if (category === 'RANDOM' && subtestCode) throw new AppError('Random notes cannot be filtered by subtest.')
  const [noteRows, relationRows, tryoutRows] = await Promise.all([
    db.select().from(notes).where(eq(notes.userId, userId)).orderBy(desc(notes.noteDate), desc(notes.createdAt)),
    db.select().from(noteSubtests),
    db.select().from(tryoutScores).where(eq(tryoutScores.userId, userId)),
  ])
  const relations = new Map<string, string[]>()
  for (const relation of relationRows) {
    const items = relations.get(relation.noteId) || []
    items.push(relation.subtestCode)
    relations.set(relation.noteId, items)
  }
  const tryouts = new Map(tryoutRows.map(row => [row.tryoutId, row]))
  const filtered = noteRows.filter((note) => {
    const codes = relations.get(note.noteId) || []
    const tryout = note.tryoutId ? tryouts.get(note.tryoutId) : undefined
    if (category && note.category !== category) return false
    if (subtestCode && !codes.includes(subtestCode)) return false
    if (search && ![
      note.content,
      note.noteDate,
      note.category,
      tryout?.tryoutName || '',
    ].join(' ').toLocaleLowerCase().includes(search)) return false
    return true
  })
  const totalItems = filtered.length
  const totalPages = Math.ceil(totalItems / perPage)
  const safePage = totalPages ? Math.min(page, totalPages) : 1
  const items = filtered.slice((safePage - 1) * perPage, safePage * perPage)
    .map(note => mapNote(note, relations.get(note.noteId) || [], note.tryoutId ? tryouts.get(note.tryoutId) || null : null))
  return { items, current_page: safePage, per_page: perPage, total_items: totalItems, total_pages: totalPages }
}

async function deleteScheduleEntry(db: Transaction, scheduleId: unknown, userId: string) {
  const value = String(scheduleId || '').trim()
  if (!value) throw new AppError('schedule_id is required.')
  await db.update(notificationJobs).set({
    deliveryStatus: 'cancelled',
    updatedAt: new Date(),
  }).where(and(
    eq(notificationJobs.userId, userId),
    eq(notificationJobs.notificationType, 'study_schedule'),
    eq(notificationJobs.relatedEntityId, value),
  ))
  await db.delete(scheduleEntries).where(and(
    eq(scheduleEntries.scheduleId, value),
    eq(scheduleEntries.userId, userId),
  ))
  return { deleted: true, schedule_id: value, id: value }
}

async function deleteIfExists<TTable extends PgTable, TColumn extends AnyPgColumn>(
  db: Transaction,
  table: TTable,
  idColumn: TColumn,
  id: unknown,
  name: string,
  userId?: string,
) {
  const value = String(id || '').trim()
  if (!value) throw new AppError(`${name} is required.`)
  const ownershipColumn = 'userId' in table ? (table as unknown as { userId: TColumn }).userId : undefined
  const condition = ownershipColumn && userId
    ? and(eq(idColumn, value), eq(ownershipColumn, userId))
    : eq(idColumn, value)
  await db.delete(table).where(condition)
  return { deleted: true, [name]: value, id: value }
}

async function importVocabularyBatch(db: Transaction, payload: Record<string, unknown>, userId: string) {
  const importId = requireRequestId(payload.import_id)
  const batchNumber = Number(payload.batch_number)
  const totalRows = Number(payload.total_rows)
  const items = payload.items
  if (!Number.isInteger(batchNumber) || batchNumber < 1 || batchNumber > 20) throw new AppError('batch_number is invalid.')
  if (!Number.isInteger(totalRows) || totalRows < 1 || totalRows > MAX_IMPORT_ROWS) throw new AppError('CSV row limit exceeded.')
  if (!Array.isArray(items) || items.length < 1 || items.length > BATCH_SIZE || items.length > totalRows) {
    throw new AppError('Vocabulary batch size is invalid.')
  }
  const payloadHash = createHash('sha256').update(stableJsonStringify({
    import_id: importId,
    batch_number: batchNumber,
    total_rows: totalRows,
    items,
  })).digest('hex')
  const legacyBatchDigest = createHash('sha256').update(stableJsonStringify([
    'bulkImportVocabularyBatch',
    {
      import_id: importId,
      batch_number: batchNumber,
      total_rows: totalRows,
      items,
    },
  ])).digest('base64url')
  const [savedBatch] = await db.select().from(vocabularyImportBatches).where(and(
    eq(vocabularyImportBatches.importId, importId),
    eq(vocabularyImportBatches.batchNumber, batchNumber),
    eq(vocabularyImportBatches.userId, userId),
  )).limit(1)
  if (savedBatch) {
    const savedState = readVocabularyImportState(savedBatch.state)
    if (savedState.user_id !== userId && !(savedState.user_id === undefined && userId === 'akiraatsuuu')) {
      throw new AppError('Vocabulary import batch not found.')
    }
    if (savedBatch.payloadHash !== payloadHash &&
        savedBatch.payloadHash !== legacyBatchDigest &&
        savedBatch.payloadHash !== `${legacyBatchDigest}=`) {
      throw new AppError('Batch identity was already used with a different payload.')
    }
    if (savedBatch.status === 'COMPLETE') {
      const state = readVocabularyImportState(savedBatch.state)
      return state.result
    }
    throw new AppError('Vocabulary import batch requires recovery before retry.')
  }
  if (batchNumber > 1) {
    const [previous] = await db.select().from(vocabularyImportBatches).where(and(
      eq(vocabularyImportBatches.importId, importId),
      eq(vocabularyImportBatches.batchNumber, batchNumber - 1),
      eq(vocabularyImportBatches.userId, userId),
    )).limit(1)
    if (!previous || previous.status !== 'COMPLETE') throw new AppError('Vocabulary import batches must be processed sequentially.')
    const previousState = readVocabularyImportState(previous.state)
    if (previousState.user_id !== userId && !(previousState.user_id === undefined && userId === 'akiraatsuuu')) {
      throw new AppError('Vocabulary import batch not found.')
    }
  }
  const existingRows = await db.select({
    vocabularyId: vocabularies.vocabularyId,
    language: vocabularies.language,
    wordKey: vocabularies.wordKey,
  }).from(vocabularies)
  const existingKeys = new Set(existingRows.map((row: { language: string; wordKey: string }) =>
    `${row.language}\u0000${row.wordKey}`,
  ))
  const planned = new Set<string>()
  const errors: Array<Record<string, unknown>> = []
  const imported: Array<Record<string, unknown>> = []
  let totalValid = 0
  const now = new Date()

  for (const item of items) {
    const row = item && typeof item === 'object' && !Array.isArray(item)
      ? item as Record<string, unknown>
      : {}
    let data: ReturnType<typeof validateVocabulary>
    try {
      if (!item || typeof item !== 'object' || Array.isArray(item)) {
        throw new AppError('Vocabulary row must be an object.')
      }
      if (!Number.isInteger(Number(row.row_number)) || Number(row.row_number) < 2) throw new AppError('CSV row number is invalid.')
      data = validateVocabulary({
        ...row,
        synonyms: row.synonyms === undefined || row.synonyms === null ? [] : row.synonyms,
      })
    } catch (error) {
      errors.push({
        row_number: Number(row.row_number) || 0,
        word: String(row.word || '').trim(),
        language: String(row.language || '').trim().toUpperCase(),
        status: 'failed_validation',
        reason: error instanceof Error ? error.message : 'Vocabulary row is invalid.',
      })
      continue
    }

    totalValid++
    const key = `${data.language}\u0000${data.wordKey}`
    if (existingKeys.has(key) || planned.has(key)) {
      errors.push({ row_number: Number(row.row_number), word: data.word, language: data.language, status: 'skipped_duplicate', reason: 'Duplicate vocabulary' })
      continue
    }
    planned.add(key)
    try {
      await db.execute(sql.raw('SAVEPOINT vocabulary_import_row'))
      const vocabularyId = randomUUID()
      const rowEnrichmentStatus = data.autoEnrich ? 'pending' : 'completed'
      await db.insert(vocabularies).values({
        vocabularyId,
        language: data.language,
        word: data.word,
        wordKey: data.wordKey,
        partOfSpeech: data.partOfSpeech,
        translationId: data.translationId,
        definition: data.definition,
        exampleSentence: data.exampleSentence,
        exampleTranslation: data.exampleTranslation,
        exampleTranslationTarget: data.exampleTranslationTarget,
        enrichmentStatus: rowEnrichmentStatus,
        enrichedAt: rowEnrichmentStatus === 'completed' ? now : null,
        createdAt: now,
        updatedAt: now,
      })
      if (data.synonyms.length) {
        await db.insert(vocabularySynonyms).values(data.synonyms.map((synonym, index) => ({
          synonymId: randomUUID(),
          vocabularyId,
          synonym,
          sortOrder: index + 1,
          createdAt: now,
        })))
      }
      await db.execute(sql.raw('RELEASE SAVEPOINT vocabulary_import_row'))
      imported.push({
        vocabulary_id: vocabularyId,
        row_number: Number(row.row_number),
        word: data.word,
        language: data.language,
        enrichment_status: rowEnrichmentStatus,
        status: 'imported',
        reason: '',
      })
      existingKeys.add(key)
    } catch (error) {
      await db.execute(sql.raw('ROLLBACK TO SAVEPOINT vocabulary_import_row'))
      await db.execute(sql.raw('RELEASE SAVEPOINT vocabulary_import_row'))
      planned.delete(key)
      const errorRecord = error && typeof error === 'object'
        ? error as { code?: unknown; cause?: { code?: unknown } }
        : {}
      const isDuplicate = errorRecord.code === '23505' || errorRecord.cause?.code === '23505'
      errors.push({
        row_number: Number(row?.row_number) || 0,
        word: data.word,
        language: data.language,
        status: isDuplicate ? 'skipped_duplicate' : 'failed_processing',
        reason: isDuplicate
          ? 'Duplicate vocabulary'
          : 'Vocabulary row could not be stored.',
      })
    }
  }

  errors.sort((a, b) => Number(a.row_number) - Number(b.row_number))
  const pendingVocabularyIds = imported
    .filter(item => item.enrichment_status === 'pending' && typeof item.vocabulary_id === 'string')
    .map(item => String(item.vocabulary_id))
  const result = {
    import_id: importId,
    batch_number: batchNumber,
    batch_key: `${importId}:${batchNumber}`,
    batch_status: 'complete',
    total_received: items.length,
    total_valid: totalValid,
    total_imported: imported.length,
    total_skipped: errors.filter(item => item.status === 'skipped_duplicate').length,
    total_failed: errors.filter(item => item.status === 'failed_validation' || item.status === 'failed_processing').length,
    pending_vocabulary_ids: pendingVocabularyIds,
    errors,
  }
  await db.insert(vocabularyImportBatches).values({
    importId,
    batchNumber,
    payloadHash,
    status: 'COMPLETE',
    state: { user_id: userId, result, imported },
    userId,
    createdAt: now,
    updatedAt: now,
  })
  return result
}

async function executeAppActionInternal(action: string, payload: Record<string, unknown> = {}, userId: string) {
  if (action === 'health') {
    return {
      status: 'ok',
      application: 'UTBK Study Journal',
      timezone: process.env.APP_TIMEZONE || 'Asia/Jakarta',
    }
  }
  const db = getDatabase()
  const readActions: Record<string, () => Promise<unknown>> = {
    getSettings: () => getSettings(db, userId),
    getAppData: () => appData(db, userId),
    listApplications: async () => (await db.select().from(applications).where(eq(applications.userId, userId))).map(mapApplication),
    listTryouts: async () => (await db.select().from(tryoutScores).where(eq(tryoutScores.userId, userId))).map(mapTryout),
    listSessions: () => listSessions(db, payload, userId),
    listActivityTypes: async () => (await db.select().from(activityTypes)).map(mapActivity),
    listSchedule: () => listSchedule(db, payload, userId),
    listNotes: () => listNotes(db, payload, userId),
    getNote: async () => {
      const id = String(payload.note_id || '')
      if (!id) throw new AppError('note_id is required.')
      return loadNote(db, id, userId)
    },
    listVocabularies: () => listVocabularies(db, payload),
    getVocabulary: async () => {
      const id = String(payload.vocabulary_id || '')
      if (!id) throw new AppError('vocabulary_id is required.')
      return loadVocabulary(db, id)
    },
    getVocabularyImportBatchStatus: async () => {
      const importId = requireRequestId(payload.import_id)
      const batchNumber = Number(payload.batch_number)
      if (!Number.isInteger(batchNumber) || batchNumber < 1 || batchNumber > 20) throw new AppError('batch_number is invalid.')
      const [batch] = await db.select().from(vocabularyImportBatches).where(and(
        eq(vocabularyImportBatches.importId, importId),
        eq(vocabularyImportBatches.batchNumber, batchNumber),
        eq(vocabularyImportBatches.userId, userId),
      )).limit(1)
      const state = batch ? readVocabularyImportState(batch.state) : {}
      if (batch && state.user_id !== userId && !(state.user_id === undefined && userId === 'akiraatsuuu')) {
        return { import_id: importId, batch_number: batchNumber, batch_status: 'not_found' }
      }
      return batch
        ? { import_id: importId, batch_number: batchNumber, batch_status: 'complete', result: state.result }
        : { import_id: importId, batch_number: batchNumber, batch_status: 'not_found' }
    },
  }
  if (readActions[action]) return readActions[action]()

  const requestId = requireRequestId(payload.request_id)
  const data = (payload.data && typeof payload.data === 'object' && !Array.isArray(payload.data)
    ? payload.data
    : {}) as Record<string, unknown>

  return idempotentWrite(action, requestId, payload, async (tx) => {
    switch (action) {
      case 'saveSettings':
        return saveSettings(tx, payload.settings || {}, userId)
      case 'saveApplication':
        return saveApplication(tx, data, requestId, userId)
      case 'deleteApplication':
        return deleteIfExists(tx, applications, applications.applicationId, payload.application_id, 'application_id', userId)
      case 'saveTryout':
        return saveTryout(tx, data, requestId, userId)
      case 'deleteTryout':
        return deleteIfExists(tx, tryoutScores, tryoutScores.tryoutId, payload.tryout_id, 'tryout_id', userId)
      case 'saveSession':
        return saveSession(tx, data, requestId, userId)
      case 'deleteSession':
        return deleteIfExists(tx, studySessions, studySessions.sessionId, payload.session_id, 'session_id', userId)
      case 'saveScheduleEntry':
        return saveSchedule(tx, data, requestId, userId)
      case 'deleteScheduleEntry':
        return deleteScheduleEntry(tx, payload.schedule_id, userId)
      case 'saveNote':
        return saveNote(tx, data, requestId, userId)
      case 'deleteNote':
        return deleteIfExists(tx, notes, notes.noteId, payload.note_id, 'note_id', userId)
      case 'saveVocabulary':
        return saveVocabulary(tx, String(payload.vocabulary_id || '') || undefined, data)
      case 'deleteVocabulary':
        return deleteIfExists(tx, vocabularies, vocabularies.vocabularyId, payload.vocabulary_id, 'vocabulary_id')
      case 'bulkImportVocabularyBatch':
        return importVocabularyBatch(tx, payload, userId)
      default:
        throw new AppError(`Unknown action: ${action}`)
    }
  }, userId)
}

export async function executeAppAction(action: string, payload: Record<string, unknown> = {}, userId?: string) {
  try {
    if (!['health', 'listVocabularies', 'getVocabulary'].includes(action) && !userId) {
      throw new AppError('Authentication required.')
    }
    return await executeAppActionInternal(action, payload, userId || '')
  } catch (error) {
    if (error instanceof AppError) {
      const message = error.message
      const statusCode = /not found/i.test(message)
        ? 404
        : /already exists|duplicate|already used|incomplete|requires recovery/i.test(message)
          ? 409
          : 400
      throw createError({ statusCode, statusMessage: message })
    }
    const databaseError = error && typeof error === 'object'
      ? error as { name?: unknown; code?: unknown }
      : {}
    console.error('[APP-DATA] Unexpected backend failure', {
      error_name: typeof databaseError.name === 'string' ? databaseError.name : 'UnknownError',
      error_code: typeof databaseError.code === 'string' ? databaseError.code : undefined,
    })
    throw createError({ statusCode: 500, statusMessage: 'Internal server error.' })
  }
}
