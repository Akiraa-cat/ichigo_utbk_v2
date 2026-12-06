import { randomUUID } from 'node:crypto'
import {
  and,
  count,
  desc,
  eq,
  exists,
  gte,
  gt,
  inArray,
  isNotNull,
  lte,
  notExists,
  sql,
} from 'drizzle-orm'
import { createError } from 'h3'
import { getDatabase } from '../db'
import {
  miniExamAnswers,
  miniExamAttempts,
  miniExamMissionMaterials,
  miniExamMissionQuestions,
  miniExamMissions,
  miniExamQuestionBank,
  miniExamSchedulerState,
} from '../db/schema'
import {
  getMiniExamDomain,
  getInitialMiniExamAnchor,
  getMiniExamSchedulesForDisplay,
  getMiniExamStatus,
  getJakartaDate,
  getUpcomingMiniExamSchedules,
  MINI_EXAM_DOMAINS,
  MINI_EXAM_LEVELS,
  type MiniExamLevel,
  type MiniExamOptionId,
} from '../utils/mini-exam'

const PAGE_SIZE = 30
const OPTION_IDS: MiniExamOptionId[] = ['A', 'B', 'C', 'D', 'E']

type MissionRow = typeof miniExamMissions.$inferSelect
type AttemptRow = typeof miniExamAttempts.$inferSelect

function parsePage(value: unknown) {
  const page = typeof value === 'string' ? Number(value) : 1
  if (!Number.isInteger(page) || page < 1 || page > 100_000) {
    throw createError({ statusCode: 400, statusMessage: 'Nomor halaman Mini Exam tidak valid.' })
  }
  return page
}

function isValidFilterDate(value: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false
  const date = new Date(`${value}T12:00:00.000Z`)
  return !Number.isNaN(date.getTime()) && getJakartaDate(date) === value
}

function formatMission(
  mission: MissionRow,
  attempt: AttemptRow | undefined,
  now: Date,
  answeredCount = 0,
) {
  const state = getMiniExamStatus({
    availableAt: mission.availableAt,
    deadlineAt: mission.deadlineAt,
    attemptStatus: attempt?.status === 'in_progress' || attempt?.status === 'completed'
      ? attempt.status
      : null,
  }, now)
  return {
    missionId: mission.missionId,
    periodKey: mission.periodKey,
    level: mission.level,
    domain: mission.domain,
    periodStart: mission.periodStart,
    availableAt: mission.availableAt,
    deadlineAt: mission.deadlineAt,
    questionCount: mission.questionCount,
    status: state.status,
    overdueDays: state.overdueDays,
    wasOverdue: attempt?.status === 'completed' && Boolean(attempt.submittedAt && attempt.submittedAt > mission.deadlineAt),
    attemptId: attempt?.attemptId || null,
    attemptStatus: attempt?.status || null,
    score: attempt?.status === 'completed' ? attempt.score : null,
    answeredCount: attempt ? answeredCount : 0,
  }
}

export async function getMiniExamOverview(levelValue: unknown, userId: string, now = new Date()) {
  if (typeof levelValue !== 'string' || !MINI_EXAM_LEVELS.includes(levelValue as MiniExamLevel)) {
    throw createError({ statusCode: 400, statusMessage: 'Level Mini Exam tidak valid.' })
  }
  const level = levelValue as MiniExamLevel
  const db = getDatabase()
  const [counts, latestMissions] = await Promise.all([
    db.select({
      domain: miniExamMissions.domain,
      missionCount: count(),
      overdueCount: sql<number>`count(*) filter (where ${miniExamMissions.deadlineAt} < ${now} and (${miniExamAttempts.attemptId} is null or ${miniExamAttempts.status} = 'in_progress'))`,
      completedCount: sql<number>`count(*) filter (where ${miniExamAttempts.status} = 'completed')`,
    }).from(miniExamMissions)
      .leftJoin(miniExamAttempts, and(
        eq(miniExamAttempts.missionId, miniExamMissions.missionId),
        eq(miniExamAttempts.userId, userId),
      ))
      .where(and(
        eq(miniExamMissions.level, level),
        eq(miniExamMissions.status, 'available'),
        lte(miniExamMissions.availableAt, now),
      ))
      .groupBy(miniExamMissions.domain),
    Promise.all(MINI_EXAM_DOMAINS.map(async domain => {
      const [row] = await db.select({
        mission: miniExamMissions,
        attempt: miniExamAttempts,
      }).from(miniExamMissions)
        .leftJoin(miniExamAttempts, and(
          eq(miniExamAttempts.missionId, miniExamMissions.missionId),
          eq(miniExamAttempts.userId, userId),
        ))
        .where(and(
          eq(miniExamMissions.level, level),
          eq(miniExamMissions.domain, domain.label),
          eq(miniExamMissions.status, 'available'),
          lte(miniExamMissions.availableAt, now),
        ))
        .orderBy(desc(miniExamMissions.periodStart))
        .limit(1)
      return { domainId: domain.id, row }
    })),
  ])
  const countByDomain = new Map(counts.map(item => [item.domain, item]))
  const latestByDomain = new Map(latestMissions.map(item => [item.domainId, item.row]))
  const [schedulerState] = await db.select().from(miniExamSchedulerState)
    .where(eq(miniExamSchedulerState.stateKey, 'publisher')).limit(1)
  const upcoming = getUpcomingMiniExamSchedules(
    schedulerState?.anchorMonday || getInitialMiniExamAnchor(now),
    now,
  )
  return {
    level,
    domains: MINI_EXAM_DOMAINS.map(domain => {
      const summary = countByDomain.get(domain.label)
      const latest = latestByDomain.get(domain.id)
      return {
        ...domain,
        missionCount: summary?.missionCount || 0,
        overdueCount: Number(summary?.overdueCount || 0),
        completedCount: Number(summary?.completedCount || 0),
        latestMission: latest ? formatMission(latest.mission, latest.attempt || undefined, now) : null,
        upcomingAt: upcoming.find(schedule => schedule.level === level && schedule.domainId === domain.id)?.availableAt || null,
      }
    }),
  }
}

export async function listMiniExamMissions(
  userId: string,
  levelValue: unknown,
  domainIdValue: unknown,
  pageValue: unknown,
  now = new Date(),
) {
  const isAllLevels = levelValue === 'all'
  if (typeof levelValue !== 'string' || (!isAllLevels && !MINI_EXAM_LEVELS.includes(levelValue as MiniExamLevel))) {
    throw createError({ statusCode: 400, statusMessage: 'Level Mini Exam tidak valid.' })
  }
  if (typeof domainIdValue !== 'string') throw createError({ statusCode: 400, statusMessage: 'Bidang Mini Exam tidak valid.' })
  const domain = getMiniExamDomain(domainIdValue)
  if (!domain) throw createError({ statusCode: 400, statusMessage: 'Bidang Mini Exam tidak valid.' })
  const page = parsePage(pageValue)
  const offset = (page - 1) * PAGE_SIZE
  const conditions = [
    eq(miniExamMissions.domain, domain.label),
    eq(miniExamMissions.status, 'available'),
    lte(miniExamMissions.availableAt, now),
  ]
  if (!isAllLevels) conditions.push(eq(miniExamMissions.level, levelValue))
  const where = and(...conditions)
  const db = getDatabase()
  const [totalRow] = await db.select({ total: count() }).from(miniExamMissions).where(where)
  const missions = await db.select().from(miniExamMissions).where(where)
    .orderBy(desc(miniExamMissions.periodStart)).limit(PAGE_SIZE).offset(offset)
  const attempts = missions.length
    ? await db.select().from(miniExamAttempts).where(and(
      eq(miniExamAttempts.userId, userId),
      inArray(miniExamAttempts.missionId, missions.map(mission => mission.missionId)),
    )).orderBy(desc(miniExamAttempts.startedAt))
    : []
  const attemptsByMission = new Map<string, AttemptRow>()
  for (const attempt of attempts) {
    if (!attemptsByMission.has(attempt.missionId)) attemptsByMission.set(attempt.missionId, attempt)
  }
  const attemptIds = attempts.map(attempt => attempt.attemptId)
  const answerCounts = attemptIds.length
    ? await db.select({
      attemptId: miniExamAnswers.attemptId,
      answeredCount: count(),
    }).from(miniExamAnswers)
      .where(inArray(miniExamAnswers.attemptId, attemptIds))
      .groupBy(miniExamAnswers.attemptId)
    : []
  const answeredByAttempt = new Map(answerCounts.map(row => [row.attemptId, Number(row.answeredCount)]))
  const materialRows = missions.length
    ? await db.select({
      missionId: miniExamMissionMaterials.missionId,
      snapshot: miniExamMissionMaterials.materialSnapshot,
      questionCount: miniExamMissionMaterials.questionCount,
    }).from(miniExamMissionMaterials)
      .where(inArray(miniExamMissionMaterials.missionId, missions.map(mission => mission.missionId)))
      .orderBy(miniExamMissionMaterials.position)
    : []
  const materialsByMission = new Map<string, Array<{
    materialId: string
    title: string
    subCategory: string
    questionCount: number
  }>>()
  for (const row of materialRows) {
    const group = materialsByMission.get(row.missionId) || []
    group.push({
      materialId: row.snapshot.materialId,
      title: row.snapshot.title,
      subCategory: row.snapshot.subCategory,
      questionCount: row.questionCount,
    })
    materialsByMission.set(row.missionId, group)
  }
  const [schedulerState] = await db.select().from(miniExamSchedulerState)
    .where(eq(miniExamSchedulerState.stateKey, 'publisher')).limit(1)
  const selectedLevel = isAllLevels
    ? undefined
    : MINI_EXAM_LEVELS.find(level => level === levelValue)
  const schedules = getMiniExamSchedulesForDisplay(
    schedulerState?.anchorMonday || getInitialMiniExamAnchor(now),
    now,
    new Set(missions.map(mission => mission.periodKey)),
    domain.id,
    selectedLevel,
  )
  return {
    page,
    pageSize: PAGE_SIZE,
    total: totalRow?.total || 0,
    hasMore: offset + missions.length < (totalRow?.total || 0),
    missions: missions.map((mission) => {
      const attempt = attemptsByMission.get(mission.missionId)
      return {
        ...formatMission(
          mission,
          attempt,
          now,
          attempt ? answeredByAttempt.get(attempt.attemptId) || 0 : 0,
        ),
        materials: materialsByMission.get(mission.missionId) || [],
      }
    }),
    upcoming: page === 1 ? schedules.map(schedule => ({
      status: 'upcoming' as const,
      isDelayed: schedule.isDelayed,
      level: schedule.level,
      domain: schedule.domain,
      periodStart: schedule.periodStart,
      availableAt: schedule.availableAt,
      deadlineAt: schedule.deadlineAt,
    })) : [],
  }
}

export async function getMiniExamMissionDetail(missionId: string, userId: string, now = new Date()) {
  const db = getDatabase()
  const [mission] = await db.select().from(miniExamMissions).where(and(
    eq(miniExamMissions.missionId, missionId),
    eq(miniExamMissions.status, 'available'),
    lte(miniExamMissions.availableAt, now),
  )).limit(1)
  if (!mission) throw createError({ statusCode: 404, statusMessage: 'Misi Mini Exam tidak ditemukan atau belum tersedia.' })
  const [attempt] = await db.select().from(miniExamAttempts).where(and(
    eq(miniExamAttempts.userId, userId),
    eq(miniExamAttempts.missionId, missionId),
  )).orderBy(desc(miniExamAttempts.startedAt)).limit(1)
  const materials = await db.select().from(miniExamMissionMaterials)
    .where(eq(miniExamMissionMaterials.missionId, missionId))
    .orderBy(miniExamMissionMaterials.position)
  return {
    ...formatMission(mission, attempt, now),
    reuseNotes: mission.reuseNotes,
    generationVersion: mission.generationVersion,
    materials: materials.map(item => ({
      ...item.materialSnapshot,
      questionCount: item.questionCount,
    })),
  }
}

export async function startMiniExamAttempt(missionId: string, userId: string, now = new Date()) {
  const db = getDatabase()
  return db.transaction(async (tx) => {
    const [mission] = await tx.select().from(miniExamMissions).where(and(
      eq(miniExamMissions.missionId, missionId),
      eq(miniExamMissions.status, 'available'),
      lte(miniExamMissions.availableAt, now),
    )).for('update').limit(1)
    if (!mission) throw createError({ statusCode: 404, statusMessage: 'Misi Mini Exam tidak ditemukan atau belum tersedia.' })
    const [existing] = await tx.select().from(miniExamAttempts).where(and(
      eq(miniExamAttempts.userId, userId),
      eq(miniExamAttempts.missionId, missionId),
      eq(miniExamAttempts.status, 'in_progress'),
    )).limit(1)
    if (existing) return existing
    const [created] = await tx.insert(miniExamAttempts).values({
      attemptId: randomUUID(),
      userId,
      missionId,
      status: 'in_progress',
      startedAt: now,
    }).onConflictDoNothing().returning()
    if (created) return created
    const [racedAttempt] = await tx.select().from(miniExamAttempts).where(and(
      eq(miniExamAttempts.userId, userId),
      eq(miniExamAttempts.missionId, missionId),
      eq(miniExamAttempts.status, 'in_progress'),
    )).limit(1)
    if (!racedAttempt) throw createError({ statusCode: 500, statusMessage: 'Sesi Mini Exam gagal dibuat.' })
    return racedAttempt
  })
}

async function getOwnedAttempt(attemptId: string, userId: string) {
  const db = getDatabase()
  const query = db.select({
    attempt: miniExamAttempts,
    mission: miniExamMissions,
  }).from(miniExamAttempts)
    .innerJoin(miniExamMissions, eq(miniExamAttempts.missionId, miniExamMissions.missionId))
    .where(and(
      eq(miniExamAttempts.attemptId, attemptId),
      eq(miniExamAttempts.userId, userId),
    ))
    .limit(1)
  const [row] = await query
  if (!row) throw createError({ statusCode: 404, statusMessage: 'Sesi Mini Exam tidak ditemukan.' })
  return row
}

export async function getMiniExamAttempt(attemptId: string, userId: string) {
  const db = getDatabase()
  const { attempt, mission } = await getOwnedAttempt(attemptId, userId)
  if (attempt.status === 'completed') {
    return {
      attemptId: attempt.attemptId,
      status: attempt.status,
      missionId: mission.missionId,
      questionCount: mission.questionCount,
      submittedAt: attempt.submittedAt,
      score: attempt.score,
      questions: [],
    }
  }
  const questions = await db.select({
    questionId: miniExamQuestionBank.questionId,
    position: miniExamMissionQuestions.position,
    question: miniExamQuestionBank.question,
    options: miniExamQuestionBank.options,
    selectedOption: miniExamAnswers.selectedOption,
  }).from(miniExamMissionQuestions)
    .innerJoin(miniExamQuestionBank, eq(miniExamMissionQuestions.questionId, miniExamQuestionBank.questionId))
    .leftJoin(miniExamAnswers, and(
      eq(miniExamAnswers.questionId, miniExamQuestionBank.questionId),
      eq(miniExamAnswers.attemptId, attemptId),
    ))
    .where(eq(miniExamMissionQuestions.missionId, mission.missionId))
    .orderBy(miniExamMissionQuestions.position)
  return {
    attemptId: attempt.attemptId,
    status: attempt.status,
    missionId: mission.missionId,
    level: mission.level,
    domain: mission.domain,
    questionCount: mission.questionCount,
    startedAt: attempt.startedAt,
    deadlineAt: mission.deadlineAt,
    questions,
  }
}

export async function saveMiniExamAnswer(
  attemptId: string,
  userId: string,
  questionIdValue: unknown,
  optionValue: unknown,
  now = new Date(),
) {
  if (typeof questionIdValue !== 'string' || !questionIdValue.trim()
    || typeof optionValue !== 'string' || !OPTION_IDS.includes(optionValue as MiniExamOptionId)) {
    throw createError({ statusCode: 400, statusMessage: 'Jawaban Mini Exam tidak valid.' })
  }
  const db = getDatabase()
  return db.transaction(async (tx) => {
    const [row] = await tx.select({
      attempt: miniExamAttempts,
      mission: miniExamMissions,
    }).from(miniExamAttempts)
      .innerJoin(miniExamMissions, eq(miniExamAttempts.missionId, miniExamMissions.missionId))
      .where(and(
        eq(miniExamAttempts.attemptId, attemptId),
        eq(miniExamAttempts.userId, userId),
      )).for('update').limit(1)
    if (!row) throw createError({ statusCode: 404, statusMessage: 'Sesi Mini Exam tidak ditemukan.' })
    if (row.attempt.status !== 'in_progress') {
      throw createError({ statusCode: 409, statusMessage: 'Jawaban pada misi yang sudah dikumpulkan tidak dapat diubah.' })
    }
    const [question] = await tx.select({ questionId: miniExamMissionQuestions.questionId })
      .from(miniExamMissionQuestions)
      .where(and(
        eq(miniExamMissionQuestions.missionId, row.mission.missionId),
        eq(miniExamMissionQuestions.questionId, questionIdValue),
      )).limit(1)
    if (!question) throw createError({ statusCode: 400, statusMessage: 'Soal tidak termasuk dalam sesi Mini Exam ini.' })
    await tx.insert(miniExamAnswers).values({
      answerId: randomUUID(),
      attemptId,
      questionId: questionIdValue,
      selectedOption: optionValue,
      isCorrect: null,
      createdAt: now,
      updatedAt: now,
    }).onConflictDoUpdate({
      target: [miniExamAnswers.attemptId, miniExamAnswers.questionId],
      set: {
        selectedOption: optionValue,
        isCorrect: null,
        updatedAt: now,
      },
    })
    return { saved: true, questionId: questionIdValue, selectedOption: optionValue, updatedAt: now }
  })
}

export async function submitMiniExamAttempt(attemptId: string, userId: string, now = new Date()) {
  const db = getDatabase()
  return db.transaction(async (tx) => {
    const [row] = await tx.select({
      attempt: miniExamAttempts,
      mission: miniExamMissions,
    }).from(miniExamAttempts)
      .innerJoin(miniExamMissions, eq(miniExamAttempts.missionId, miniExamMissions.missionId))
      .where(and(
        eq(miniExamAttempts.attemptId, attemptId),
        eq(miniExamAttempts.userId, userId),
      )).for('update').limit(1)
    if (!row) throw createError({ statusCode: 404, statusMessage: 'Sesi Mini Exam tidak ditemukan.' })
    if (row.attempt.status === 'completed') {
      return {
        attemptId,
        status: 'completed',
        score: row.attempt.score,
        correctCount: row.attempt.correctCount,
        incorrectCount: row.attempt.incorrectCount,
        accuracy: row.attempt.accuracy,
        submittedAt: row.attempt.submittedAt,
      }
    }
    const questions = await tx.select({
      questionId: miniExamQuestionBank.questionId,
      correctOption: miniExamQuestionBank.correctOption,
    }).from(miniExamMissionQuestions)
      .innerJoin(miniExamQuestionBank, eq(miniExamMissionQuestions.questionId, miniExamQuestionBank.questionId))
      .where(eq(miniExamMissionQuestions.missionId, row.mission.missionId))
      .orderBy(miniExamMissionQuestions.position)
    const answers = await tx.select().from(miniExamAnswers)
      .where(eq(miniExamAnswers.attemptId, attemptId))
    const answerByQuestion = new Map(answers.map(answer => [answer.questionId, answer]))
    const missingIds = questions.filter(question => !answerByQuestion.has(question.questionId))
      .map(question => question.questionId)
    if (missingIds.length) {
      throw createError({
        statusCode: 409,
        statusMessage: `${missingIds.length} soal belum dijawab.`,
        data: { missingCount: missingIds.length, missingQuestionIds: missingIds },
      })
    }
    if (!questions.length || questions.length !== row.mission.questionCount) {
      throw createError({ statusCode: 500, statusMessage: 'Paket soal Mini Exam tidak lengkap.' })
    }

    let correctCount = 0
    for (const question of questions) {
      const answer = answerByQuestion.get(question.questionId)
      if (!answer) continue
      const isCorrect = answer.selectedOption === question.correctOption
      if (isCorrect) correctCount++
      await tx.update(miniExamAnswers).set({ isCorrect, updatedAt: now })
        .where(and(
          eq(miniExamAnswers.attemptId, attemptId),
          eq(miniExamAnswers.questionId, question.questionId),
        ))
    }
    const incorrectCount = questions.length - correctCount
    const score = Math.round(correctCount * 10_000 / questions.length) / 100
    const durationSeconds = Math.max(0, Math.floor((now.getTime() - row.attempt.startedAt.getTime()) / 1000))
    const [completed] = await tx.update(miniExamAttempts).set({
      status: 'completed',
      submittedAt: now,
      durationSeconds,
      score,
      correctCount,
      incorrectCount,
      accuracy: score,
    }).where(and(
      eq(miniExamAttempts.attemptId, attemptId),
      eq(miniExamAttempts.status, 'in_progress'),
    )).returning()
    if (!completed) throw createError({ statusCode: 409, statusMessage: 'Hasil Mini Exam gagal dikunci.' })
    return {
      attemptId,
      status: 'completed',
      score,
      correctCount,
      incorrectCount,
      accuracy: score,
      submittedAt: now,
    }
  })
}

export async function getMiniExamResult(attemptId: string, userId: string) {
  const db = getDatabase()
  const { attempt, mission } = await getOwnedAttempt(attemptId, userId)
  if (attempt.status !== 'completed') {
    throw createError({ statusCode: 409, statusMessage: 'Hasil belum tersedia karena misi belum dikumpulkan.' })
  }
  const [detailRows, materialRows] = await Promise.all([
    db.select({
    questionId: miniExamQuestionBank.questionId,
    position: miniExamMissionQuestions.position,
    isReused: miniExamMissionQuestions.isReused,
    question: miniExamQuestionBank.question,
    materialId: miniExamQuestionBank.materialId,
    options: miniExamQuestionBank.options,
    correctOption: miniExamQuestionBank.correctOption,
    concept: miniExamQuestionBank.concept,
    explanation: miniExamQuestionBank.explanation,
    distractorRationales: miniExamQuestionBank.distractorRationales,
    sourceTier: miniExamQuestionBank.sourceTier,
    difficulty: miniExamQuestionBank.difficulty,
    sourceVersion: miniExamQuestionBank.sourceVersion,
    selectedOption: miniExamAnswers.selectedOption,
    isCorrect: miniExamAnswers.isCorrect,
  }).from(miniExamMissionQuestions)
    .innerJoin(miniExamQuestionBank, eq(miniExamMissionQuestions.questionId, miniExamQuestionBank.questionId))
    .leftJoin(miniExamAnswers, and(
      eq(miniExamAnswers.attemptId, attemptId),
      eq(miniExamAnswers.questionId, miniExamQuestionBank.questionId),
    ))
    .where(eq(miniExamMissionQuestions.missionId, mission.missionId))
    .orderBy(miniExamMissionQuestions.position),
    db.select().from(miniExamMissionMaterials)
      .where(eq(miniExamMissionMaterials.missionId, mission.missionId)),
  ])
  const snapshotsByMaterial = new Map(materialRows.map(item => [item.materialId, item.materialSnapshot]))
  const details = detailRows.map(row => {
    const snapshot = snapshotsByMaterial.get(row.materialId)
    return {
      ...row,
      materialTitle: snapshot?.title || row.materialId,
      subCategory: snapshot?.subCategory || '',
    }
  })
  return {
    attemptId,
    mission: {
      missionId: mission.missionId,
      level: mission.level,
      domain: mission.domain,
      periodStart: mission.periodStart,
      deadlineAt: mission.deadlineAt,
      questionCount: mission.questionCount,
      wasOverdue: Boolean(attempt.submittedAt && attempt.submittedAt > mission.deadlineAt),
      reuseNotes: mission.reuseNotes,
    },
    result: {
      startedAt: attempt.startedAt,
      submittedAt: attempt.submittedAt,
      durationSeconds: attempt.durationSeconds,
      score: attempt.score,
      correctCount: attempt.correctCount,
      incorrectCount: attempt.incorrectCount,
      accuracy: attempt.accuracy,
      totalQuestions: mission.questionCount,
    },
    questions: details,
  }
}

export interface MiniExamHistoryFilters {
  level?: string
  domain?: string
  status?: string
  from?: string
  through?: string
  page?: string
}

export async function getMiniExamHistory(userId: string, filters: MiniExamHistoryFilters, now = new Date()) {
  const page = parsePage(filters.page)
  const conditions = [
    eq(miniExamMissions.status, 'available'),
    lte(miniExamMissions.availableAt, now),
    eq(miniExamAttempts.userId, userId),
    isNotNull(miniExamAttempts.attemptId),
  ]
  if (filters.level) {
    if (!MINI_EXAM_LEVELS.includes(filters.level as MiniExamLevel)) {
      throw createError({ statusCode: 400, statusMessage: 'Filter level Mini Exam tidak valid.' })
    }
    conditions.push(eq(miniExamMissions.level, filters.level))
  }
  if (filters.domain) {
    const domain = getMiniExamDomain(filters.domain)
    if (!domain) throw createError({ statusCode: 400, statusMessage: 'Filter bidang Mini Exam tidak valid.' })
    conditions.push(eq(miniExamMissions.domain, domain.label))
  }
  if (filters.status) {
    switch (filters.status) {
      case 'completed':
        conditions.push(eq(miniExamAttempts.status, 'completed'))
        break
      case 'not_started':
        conditions.push(eq(miniExamAttempts.status, 'in_progress'))
        conditions.push(notExists(
          getDatabase().select({ questionId: miniExamAnswers.questionId })
            .from(miniExamAnswers)
            .where(eq(miniExamAnswers.attemptId, miniExamAttempts.attemptId)),
        ))
        break
      case 'in_progress':
        conditions.push(eq(miniExamAttempts.status, 'in_progress'))
        conditions.push(exists(
          getDatabase().select({ questionId: miniExamAnswers.questionId })
            .from(miniExamAnswers)
            .where(eq(miniExamAnswers.attemptId, miniExamAttempts.attemptId)),
        ))
        break
      case 'correct':
        conditions.push(eq(miniExamAttempts.status, 'completed'))
        conditions.push(gt(miniExamAttempts.correctCount, 0))
        break
      case 'incorrect':
        conditions.push(eq(miniExamAttempts.status, 'completed'))
        conditions.push(gt(miniExamAttempts.incorrectCount, 0))
        break
      case 'overdue':
        conditions.push(eq(miniExamAttempts.status, 'completed'))
        conditions.push(gt(miniExamAttempts.submittedAt, miniExamMissions.deadlineAt))
        break
      default:
        throw createError({ statusCode: 400, statusMessage: 'Filter status Mini Exam tidak valid.' })
    }
  }
  if (filters.from) {
    if (!isValidFilterDate(filters.from)) {
      throw createError({ statusCode: 400, statusMessage: 'Tanggal awal filter tidak valid.' })
    }
    conditions.push(gte(miniExamAttempts.startedAt, new Date(`${filters.from}T00:00:00.000+07:00`)))
  }
  if (filters.through) {
    if (!isValidFilterDate(filters.through)) {
      throw createError({ statusCode: 400, statusMessage: 'Tanggal akhir filter tidak valid.' })
    }
    conditions.push(lte(miniExamAttempts.startedAt, new Date(`${filters.through}T23:59:59.999+07:00`)))
  }
  if (filters.from && filters.through && filters.from > filters.through) {
    throw createError({ statusCode: 400, statusMessage: 'Rentang tanggal filter Mini Exam tidak valid.' })
  }
  const where = and(...conditions)
  const offset = (page - 1) * PAGE_SIZE
  const db = getDatabase()
  const [totalRow, completedStats, allMissionStats] = await Promise.all([
    db.select({ total: count() }).from(miniExamMissions)
      .leftJoin(miniExamAttempts, and(
        eq(miniExamAttempts.missionId, miniExamMissions.missionId),
        eq(miniExamAttempts.userId, userId),
      )).where(where),
    db.select({
      completedCount: count(),
      averageScore: sql<number>`coalesce(avg(${miniExamAttempts.score}), 0)`,
      correctCount: sql<number>`coalesce(sum(${miniExamAttempts.correctCount}), 0)`,
      incorrectCount: sql<number>`coalesce(sum(${miniExamAttempts.incorrectCount}), 0)`,
      totalQuestions: sql<number>`coalesce(sum(${miniExamMissions.questionCount}), 0)`,
    }).from(miniExamAttempts)
      .innerJoin(miniExamMissions, eq(miniExamAttempts.missionId, miniExamMissions.missionId))
      .where(and(
        eq(miniExamAttempts.userId, userId),
        eq(miniExamAttempts.status, 'completed'),
        ...conditions,
      )),
    db.select({
      total: count(),
      overdue: sql<number>`count(*) filter (where ${miniExamAttempts.submittedAt} > ${miniExamMissions.deadlineAt})`,
      inProgress: sql<number>`count(*) filter (where ${miniExamAttempts.status} = 'in_progress')`,
    }).from(miniExamMissions)
      .leftJoin(miniExamAttempts, and(
        eq(miniExamAttempts.missionId, miniExamMissions.missionId),
        eq(miniExamAttempts.userId, userId),
      )).where(and(...conditions)),
  ])
  const missions = await db.select({
    mission: miniExamMissions,
    attempt: miniExamAttempts,
  }).from(miniExamMissions)
    .leftJoin(miniExamAttempts, and(
      eq(miniExamAttempts.missionId, miniExamMissions.missionId),
      eq(miniExamAttempts.userId, userId),
    ))
    .where(where)
    .orderBy(
      desc(sql`coalesce(${miniExamAttempts.submittedAt}, ${miniExamAttempts.startedAt})`),
      desc(miniExamAttempts.startedAt),
    )
    .limit(PAGE_SIZE)
    .offset(offset)
  const total = totalRow[0]?.total || 0
  const historyAttemptIds = missions.flatMap(row => row.attempt ? [row.attempt.attemptId] : [])
  const historyAnswerCounts = historyAttemptIds.length
    ? await db.select({
      attemptId: miniExamAnswers.attemptId,
      answeredCount: count(),
    }).from(miniExamAnswers)
      .where(inArray(miniExamAnswers.attemptId, historyAttemptIds))
      .groupBy(miniExamAnswers.attemptId)
    : []
  const historyAnsweredByAttempt = new Map(
    historyAnswerCounts.map(row => [row.attemptId, Number(row.answeredCount)]),
  )

  return {
    page,
    pageSize: PAGE_SIZE,
    total,
    hasMore: offset + missions.length < total,
    summary: {
      completedCount: completedStats[0]?.completedCount || 0,
      averageScore: Math.round(Number(completedStats[0]?.averageScore || 0) * 100) / 100,
      accuracy: completedStats[0]?.totalQuestions
        ? Math.round(Number(completedStats[0].correctCount) * 10_000
          / Number(completedStats[0].totalQuestions)) / 100
        : 0,
      correctCount: Number(completedStats[0]?.correctCount || 0),
      incorrectCount: Number(completedStats[0]?.incorrectCount || 0),
      totalMissions: total,
      overdueCount: Number(allMissionStats[0]?.overdue || 0),
      availableCount: 0,
      inProgressCount: Number(allMissionStats[0]?.inProgress || 0),
    },
    missions: missions.map(row => ({
      ...formatMission(
        row.mission,
        row.attempt || undefined,
        now,
        historyAnsweredByAttempt.get(row.attempt?.attemptId || '') || 0,
      ),
      submittedAt: row.attempt?.submittedAt || null,
      durationSeconds: row.attempt?.durationSeconds || null,
      correctCount: row.attempt?.correctCount ?? null,
      incorrectCount: row.attempt?.incorrectCount ?? null,
      accuracy: row.attempt?.accuracy ?? null,
    })),
  }
}
