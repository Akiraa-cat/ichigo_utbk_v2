import 'dotenv/config'
import { and, count, eq, sql } from 'drizzle-orm'
import { closeDatabase, getDatabase } from '../server/db'
import {
  fundamentalQuestionPackages,
  miniExamMaterials,
  miniExamMissionQuestions,
  miniExamMissions,
  miniExamQuestionBank,
  miniExamSchedulerState,
} from '../server/db/schema'
import { runMiniExamPublisher } from '../server/services/mini-exam-publisher'
import { FUNDAMENTAL_GENERATOR_VERSION, validateFundamentalPackage } from '../server/utils/fundamental-daily'
import { getJakartaDate, MINI_EXAM_DOMAINS, MINI_EXAM_LEVELS } from '../server/utils/mini-exam'
import { validateMateriLatex } from '../server/utils/materi-latex'

const ACTIVATION_DATE = '2026-12-07'
const OPTION_IDS = ['A', 'B', 'C', 'D', 'E']

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function parseJson<T>(value: unknown): T {
  return (typeof value === 'string' ? JSON.parse(value) : value) as T
}

function looksLikeMath(value: string) {
  return ['=', '+', '-', '−', '×', '÷', '^', '√', '∑', '≤', '≥', '<', '>', '%'].some(token => value.includes(token))
    || /(?<=\d)\/(?=\d)/.test(value)
}

function validateMath(value: string, field: string, required = false, enforcePlainMath = false) {
  if (validateMateriLatex(value).length || (required && !value.includes('\\(') && !value.includes('\\['))) {
    throw new Error(`LaTeX validation failed: ${field}`)
  }
  if (enforcePlainMath && looksLikeMath(value) && !value.includes('\\(') && !value.includes('\\[')) {
    throw new Error(`Mathematical expression is missing LaTeX delimiters: ${field}`)
  }
}

async function auditPublishedMissions(db: ReturnType<typeof getDatabase>, now: Date) {
  const missions = await db.select().from(miniExamMissions)
    .where(eq(miniExamMissions.periodStart, ACTIVATION_DATE))
  const expectedCount = MINI_EXAM_DOMAINS.length * 3
  const reports = []
  for (const mission of missions) {
    const questions = await db.select({
      position: miniExamMissionQuestions.position,
      isReused: miniExamMissionQuestions.isReused,
      sourceTier: miniExamQuestionBank.sourceTier,
      question: miniExamQuestionBank.question,
      options: miniExamQuestionBank.options,
      correctOption: miniExamQuestionBank.correctOption,
      concept: miniExamQuestionBank.concept,
      explanation: miniExamQuestionBank.explanation,
      distractorRationales: miniExamQuestionBank.distractorRationales,
    }).from(miniExamMissionQuestions)
      .innerJoin(miniExamQuestionBank, eq(miniExamQuestionBank.questionId, miniExamMissionQuestions.questionId))
      .where(eq(miniExamMissionQuestions.missionId, mission.missionId))
    if (mission.status !== 'available' || mission.availableAt > now) {
      reports.push({ level: mission.level, domain: mission.domain, status: mission.status, questionCount: mission.questionCount, valid: false })
      continue
    }
    if (questions.length !== mission.questionCount || questions.length < 1 || questions.length > 30) {
      throw new Error(`Published package has an invalid question count: ${mission.periodKey}`)
    }
    const stems = new Set<string>()
    for (const [index, row] of questions.entries()) {
      const options = parseJson<unknown>(row.options)
      const rationales = parseJson<unknown>(row.distractorRationales)
      if (!Array.isArray(options) || options.length !== 5 || !isRecord(rationales)
        || typeof row.concept !== 'string' || !row.concept.trim()
        || typeof row.explanation !== 'string' || !row.explanation.trim()
        || !OPTION_IDS.includes(row.correctOption)) {
        throw new Error(`Published question is incomplete: ${mission.periodKey} #${index + 1}`)
      }
      const optionIds = options.map(option => isRecord(option) ? option.id : null)
      const optionTexts = options.map(option => isRecord(option) && typeof option.text === 'string' ? option.text.trim() : '')
      if (optionIds.some((id, optionIndex) => id !== OPTION_IDS[optionIndex])
        || optionTexts.some(text => !text)
        || new Set(optionTexts.map(text => text.toLocaleLowerCase('id'))).size !== 5) {
        throw new Error(`Published options are invalid: ${mission.periodKey} #${index + 1}`)
      }
      const rationaleIds = Object.keys(rationales)
      if (rationaleIds.length !== 4 || rationaleIds.includes(row.correctOption)
        || rationaleIds.some(id => !OPTION_IDS.includes(id) || typeof rationales[id] !== 'string' || !String(rationales[id]).trim())) {
        throw new Error(`Published distractor explanations are invalid: ${mission.periodKey} #${index + 1}`)
      }
      const normalizedStem = row.question.normalize('NFKC').trim().replace(/\s+/g, ' ').toLocaleLowerCase('id')
      if (stems.has(normalizedStem)) throw new Error(`Duplicate question in published package: ${mission.periodKey}`)
      stems.add(normalizedStem)
      const mathematics = mission.domain === 'Matematika'
      validateMath(row.question, `${mission.periodKey} question`, mathematics, mathematics)
      validateMath(row.concept, `${mission.periodKey} concept`, false, mathematics)
      validateMath(row.explanation, `${mission.periodKey} explanation`, mathematics, mathematics)
      for (const option of optionTexts) validateMath(option, `${mission.periodKey} option`, mathematics && looksLikeMath(option), mathematics)
      for (const rationale of Object.values(rationales)) validateMath(String(rationale), `${mission.periodKey} distractor`, false, mathematics)
      const allowedReuse = mission.level === 'intermediate'
        ? row.sourceTier === 'fundamental'
        : mission.level === 'advanced'
          ? row.sourceTier === 'fundamental' || row.sourceTier === 'intermediate'
          : false
      if (row.isReused !== (row.sourceTier !== mission.level) || (row.isReused && !allowedReuse)) {
        throw new Error(`Question reuse violates level rules: ${mission.periodKey}`)
      }
    }
    reports.push({
      level: mission.level,
      domain: mission.domain,
      status: mission.status,
      questionCount: mission.questionCount,
      deadlineAt: mission.deadlineAt,
      valid: true,
    })
  }
  return { missions, reports, complete: missions.length === expectedCount && reports.every(report => report.valid) }
}

async function main() {
  const connectionString = process.env.DATABASE_URL
  if (!connectionString) throw new Error('DATABASE_URL is not configured.')
  const configuredDatabase = decodeURIComponent(new URL(connectionString).pathname.slice(1))
  if (!/test/i.test(configuredDatabase)) throw new Error('Refusing activation: DATABASE_URL is not a TEST database.')
  if (!process.env.GEMINI_API_KEY?.trim()) throw new Error('Gemini primary provider is not configured.')

  const db = getDatabase()
  const [connectedDatabase] = (await db.execute(sql`select current_database() as name`)).rows as Array<{ name: string }>
  if (!connectedDatabase || !/test/i.test(connectedDatabase.name)) throw new Error('Connected database is not TEST.')
  const [dailyPackage] = await db.select().from(fundamentalQuestionPackages)
    .where(eq(fundamentalQuestionPackages.packageDate, ACTIVATION_DATE))
    .limit(1)
  if (!dailyPackage) throw new Error('The Fundamental Daily package for the activation date is missing.')
  const dailyQuestions = parseJson<Parameters<typeof validateFundamentalPackage>[0]>(dailyPackage.questions)
  validateFundamentalPackage(dailyQuestions, { requireLatex: true, validateLatex: true })

  const [materialCount] = await db.select({ value: count() }).from(miniExamMaterials)
    .where(eq(miniExamMaterials.isCurrentSource, true))
  if (Number(materialCount.value) === 0) throw new Error('No current Mini Exam materials are synchronized.')

  const activationStaleRows = await db.select({ missionId: miniExamMissions.missionId })
    .from(miniExamMissions)
    .where(and(
      eq(miniExamMissions.periodStart, ACTIVATION_DATE),
      eq(miniExamMissions.status, 'generating'),
      eq(miniExamMissions.questionCount, 0),
    ))
  for (const staleRow of activationStaleRows) {
    await db.update(miniExamMissions).set({
      status: 'failed',
      errorMessage: null,
      retryAfterAt: null,
      generationStartedAt: null,
      updatedAt: new Date(),
    }).where(eq(miniExamMissions.missionId, staleRow.missionId))
  }
  const activationFailedRows = await db.select({ missionId: miniExamMissions.missionId })
    .from(miniExamMissions)
    .where(and(
      eq(miniExamMissions.periodStart, ACTIVATION_DATE),
      eq(miniExamMissions.status, 'failed'),
      eq(miniExamMissions.questionCount, 0),
    ))
  for (const failedRow of activationFailedRows) {
    await db.update(miniExamMissions).set({
      status: 'failed',
      errorMessage: null,
      retryAfterAt: null,
      generationStartedAt: null,
      updatedAt: new Date(),
    }).where(eq(miniExamMissions.missionId, failedRow.missionId))
  }

  const expectedCount = MINI_EXAM_DOMAINS.length * MINI_EXAM_LEVELS.length
  for (let invocation = 1; invocation <= expectedCount + 4; invocation++) {
    const now = new Date()
    if (getJakartaDate(now) !== ACTIVATION_DATE) throw new Error('Activation stopped because the Jakarta date changed.')
    const audit = await auditPublishedMissions(db, now)
    if (audit.complete) break
    const result = await runMiniExamPublisher(now)
    console.log(JSON.stringify({ invocation, publisher: result }))
    if (result.processed === 0) break
  }

  const finalNow = new Date()
  const audit = await auditPublishedMissions(db, finalNow)
  console.log(JSON.stringify({
    databaseTarget: 'TEST',
    activationDate: ACTIVATION_DATE,
    fundamentalDaily: {
      packageId: dailyPackage.packageId,
      generatorVersion: dailyPackage.generatorVersion,
      questionCount: dailyQuestions.length,
      valid: true,
    },
    currentSourceMaterials: Number(materialCount.value),
    expectedMissionCount: expectedCount,
    actualMissionCount: audit.missions.length,
    missions: audit.reports,
    allPublishedAndValid: audit.complete,
    geminiBackupConfigured: Boolean(process.env.GEMINI_BACKUP_API_KEY?.trim()),
  }, null, 2))
  if (!audit.complete) process.exitCode = 2
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : 'Mini Exam activation failed.')
    process.exitCode = 1
  })
  .finally(closeDatabase)
