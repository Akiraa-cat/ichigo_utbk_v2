import { createHash, randomUUID } from 'node:crypto'
import { and, count, eq, gte, inArray, isNull, lte, lt, or } from 'drizzle-orm'
import { getDatabase } from '../db'
import {
  miniExamMaterials,
  miniExamMissionMaterials,
  miniExamMissionQuestions,
  miniExamMissions,
  miniExamQuestionBank,
  miniExamSchedulerState,
} from '../db/schema'
import { generateMiniExamQuestions, getMiniExamQuestionHash, type MiniExamGenerationTarget } from './mini-exam-generation'
import {
  buildMiniExamSchedules,
  getJakartaDate,
  getInitialMiniExamAnchor,
  isMiniExamPreGenerationWindow,
  MINI_EXAM_GENERATOR_VERSION,
  MINI_EXAM_LEVELS,
  parseMiniExamMaterial,
  type MiniExamDifficulty,
  type MiniExamLevel,
  type MiniExamMaterialSource,
  type MiniExamOptionId,
} from '../utils/mini-exam'

const REUSE_QUESTION_LIMIT = 3
const MAX_MATERIALS_PER_MISSION = 5
const GENERATION_LEASE_MS = 10 * 60_000
const RETRY_DELAY_MS = 15 * 60_000

const DIFFICULTY_BY_LEVEL: Record<MiniExamLevel, MiniExamDifficulty> = {
  fundamental: 'easy',
  intermediate: 'medium',
  advanced: 'hard',
}
const NATIVE_QUESTIONS_BY_LEVEL: Record<MiniExamLevel, number> = {
  fundamental: 5,
  intermediate: 4,
  advanced: 2,
}
const PRIORITY_WEIGHT: Record<string, number> = { core: 0, high: 1, very_high: 2 }
const OPTION_IDS: MiniExamOptionId[] = ['A', 'B', 'C', 'D', 'E']

type QuestionRow = typeof miniExamQuestionBank.$inferSelect
type MaterialRow = typeof miniExamMaterials.$inferSelect
type MissionRow = typeof miniExamMissions.$inferSelect

function stableHash(value: string) {
  return createHash('sha256').update(value).digest('hex')
}

function sourceMaterial(row: MaterialRow): MiniExamMaterialSource {
  return parseMiniExamMaterial({
    id: row.materialId,
    domain: row.domain,
    sub_category: row.subCategory,
    title: row.title,
    tier: row.tier,
    priority: row.priority,
    target_questions: row.targetQuestions,
    drill_mix: row.drillMix,
    source_version: row.sourceVersion,
  })
}

function snapshotMaterial(material: MiniExamMaterialSource) {
  return {
    materialId: material.id,
    domain: material.domain,
    subCategory: material.sub_category,
    title: material.title,
    tier: material.tier,
    priority: material.priority,
    targetQuestions: material.target_questions,
    sourceVersion: material.source_version || 1,
  }
}

function countCorrectOptions(questions: QuestionRow[]) {
  const counts = new Map<MiniExamOptionId, number>(OPTION_IDS.map(id => [id, 0]))
  for (const question of questions) {
    const option = question.correctOption as MiniExamOptionId
    counts.set(option, (counts.get(option) || 0) + 1)
  }
  return counts
}

function selectionScore(question: QuestionRow, counts: Map<MiniExamOptionId, number>): [number, number] {
  const nextCounts = OPTION_IDS.map(option => (counts.get(option) || 0) + (question.correctOption === option ? 1 : 0))
  return [Math.max(...nextCounts), Math.max(...nextCounts) - Math.min(...nextCounts)]
}

function selectBalancedQuestions(
  candidates: QuestionRow[],
  countNeeded: number,
  seed: string,
  counts: Map<MiniExamOptionId, number>,
  usageByQuestion = new Map<string, number>(),
): QuestionRow[] {
  const available = [...candidates]
  const selected: QuestionRow[] = []
  while (selected.length < countNeeded && available.length) {
    available.sort((left, right) => {
      const leftScore = selectionScore(left, counts)
      const rightScore = selectionScore(right, counts)
      return (usageByQuestion.get(left.questionId) || 0) - (usageByQuestion.get(right.questionId) || 0)
        || leftScore[0] - rightScore[0]
        || leftScore[1] - rightScore[1]
        || stableHash(`${seed}:${left.questionId}`).localeCompare(stableHash(`${seed}:${right.questionId}`))
    })
    const [question] = available.splice(0, 1)
    if (!question) break
    selected.push(question)
    const correctOption = question.correctOption as MiniExamOptionId
    counts.set(correctOption, (counts.get(correctOption) || 0) + 1)
  }
  return selected
}

function hasAcceptableAnswerDistribution(questions: QuestionRow[]) {
  if (questions.length < 5) return true
  const counts = [...countCorrectOptions(questions).values()]
  return Math.max(...counts) <= Math.ceil(questions.length * 0.5)
}

async function selectMissionMaterials(
  domain: string,
  level: MiniExamLevel,
  periodKey: string,
): Promise<MiniExamMaterialSource[]> {
  const db = getDatabase()
  const rows = await db.select().from(miniExamMaterials).where(and(
    eq(miniExamMaterials.domain, domain),
    eq(miniExamMaterials.tier, level),
    eq(miniExamMaterials.isCurrentSource, true),
  ))
  const materials = rows.map(sourceMaterial).filter((material) => (
    material.drill_mix[level] >= NATIVE_QUESTIONS_BY_LEVEL[level]
  ))
  if (!materials.length) throw new Error(`Tidak ada materi ${level} yang memiliki inventaris soal cukup untuk ${domain}.`)

  const usageRows = await db.select({
    materialId: miniExamMissionMaterials.materialId,
    usageCount: count(),
  }).from(miniExamMissionMaterials)
    .innerJoin(miniExamMissions, eq(miniExamMissionMaterials.missionId, miniExamMissions.missionId))
    .where(and(
      eq(miniExamMissions.domain, domain),
      eq(miniExamMissions.level, level),
      eq(miniExamMissions.status, 'available'),
    ))
    .groupBy(miniExamMissionMaterials.materialId)
  const usageById = new Map(usageRows.map(row => [row.materialId, row.usageCount]))
  return materials.sort((left, right) => (
    (usageById.get(left.id) || 0) - (usageById.get(right.id) || 0)
    || (PRIORITY_WEIGHT[left.priority] ?? 9) - (PRIORITY_WEIGHT[right.priority] ?? 9)
    || stableHash(`${periodKey}:${left.id}`).localeCompare(stableHash(`${periodKey}:${right.id}`))
  )).slice(0, MAX_MATERIALS_PER_MISSION)
}

async function getNativeGenerationTargets(materials: MiniExamMaterialSource[], level: MiniExamLevel) {
  const db = getDatabase()
  const difficulty = DIFFICULTY_BY_LEVEL[level]
  const materialIds = materials.map(material => material.id)
  const existing = materialIds.length
    ? await db.select().from(miniExamQuestionBank).where(inArray(miniExamQuestionBank.materialId, materialIds))
    : []
  const usageRows = existing.length
    ? await db.select({
      questionId: miniExamMissionQuestions.questionId,
      usageCount: count(),
    }).from(miniExamMissionQuestions)
      .where(inArray(miniExamMissionQuestions.questionId, existing.map(question => question.questionId)))
      .groupBy(miniExamMissionQuestions.questionId)
    : []
  const usageByQuestion = new Map(usageRows.map(row => [row.questionId, row.usageCount]))
  const targetRows: MiniExamGenerationTarget[] = []
  for (const material of materials) {
    const materialQuestions = existing.filter(question => question.materialId === material.id
      && question.sourceVersion === (material.source_version || 1))
    const countsByDifficulty: Record<MiniExamDifficulty, number> = { easy: 0, medium: 0, hard: 0 }
    for (const question of materialQuestions) {
      countsByDifficulty[question.difficulty as MiniExamDifficulty]++
    }
    if (materialQuestions.length > material.target_questions) {
      throw new Error(`Inventaris soal materi ${material.id} melampaui target sumber.`)
    }
    for (const sourceLevel of MINI_EXAM_LEVELS) {
      const difficultyForSource: MiniExamDifficulty = sourceLevel === 'fundamental'
        ? 'easy'
        : sourceLevel === 'intermediate'
          ? 'medium'
          : 'hard'
      if (countsByDifficulty[difficultyForSource] > material.drill_mix[sourceLevel]) {
        throw new Error(`Inventaris ${difficultyForSource} materi ${material.id} melampaui drill_mix.`)
      }
    }
    const requestedCount = NATIVE_QUESTIONS_BY_LEVEL[level]
    const nativePool = materialQuestions.filter(question => (
      question.sourceTier === material.tier && question.difficulty === difficulty
    ))
    const unseenCount = nativePool.filter(question => !usageByQuestion.get(question.questionId)).length
    const inventoryRemaining = material.target_questions - materialQuestions.length
    const difficultyInventoryRemaining = material.drill_mix[level] - countsByDifficulty[difficulty]
    const missingUnseen = Math.max(0, requestedCount - unseenCount)
    const generateCount = Math.min(missingUnseen, inventoryRemaining, difficultyInventoryRemaining)
    if (nativePool.length + generateCount < requestedCount) {
      throw new Error(`Inventaris materi ${material.id} tidak cukup untuk misi ${level}.`)
    }
    if (generateCount) targetRows.push({ material, difficulty, count: generateCount })
  }
  return targetRows
}

function safeErrorMessage(error: unknown) {
  if (error && typeof error === 'object' && 'statusMessage' in error
    && typeof error.statusMessage === 'string') {
    return error.statusMessage.slice(0, 240)
  }
  return 'Paket misi belum berhasil dibuat. Sistem akan mencoba kembali.'
}

async function claimNextMission(now: Date) {
  const db = getDatabase()
  const today = getJakartaDate(now)
  const preGeneration = isMiniExamPreGenerationWindow(now)
  const throughDate = preGeneration ? getInitialMiniExamAnchor(now) : today
  await db.insert(miniExamSchedulerState).values({
    stateKey: 'publisher',
    anchorMonday: getInitialMiniExamAnchor(now),
    createdAt: now,
    updatedAt: now,
  }).onConflictDoNothing()
  const [state] = await db.select().from(miniExamSchedulerState)
    .where(eq(miniExamSchedulerState.stateKey, 'publisher')).limit(1)
  if (!state) throw new Error('Anchor jadwal Mini Exam tidak dapat dibaca.')

  const schedules = buildMiniExamSchedules(state.anchorMonday, throughDate)
    .filter(schedule => preGeneration
      ? schedule.periodStart === throughDate
      : schedule.availableAt <= now)
  if (!schedules.length) return null
  const existingRows = await db.select().from(miniExamMissions).where(and(
    gte(miniExamMissions.periodStart, state.anchorMonday),
    lte(miniExamMissions.periodStart, throughDate),
  ))
  const existingByKey = new Map(existingRows.map(row => [row.periodKey, row]))
  const staleBefore = new Date(now.getTime() - GENERATION_LEASE_MS)

  for (const schedule of schedules) {
    const existing = existingByKey.get(schedule.periodKey)
    if (existing?.status === 'available' || existing?.status === 'prepared') continue
    if (existing?.status === 'generating'
      && existing.generationStartedAt
      && existing.generationStartedAt > staleBefore) continue
    if (existing?.status === 'failed' && existing.retryAfterAt && existing.retryAfterAt > now) continue

    if (!existing) {
      const [created] = await db.insert(miniExamMissions).values({
        missionId: randomUUID(),
        periodKey: schedule.periodKey,
        level: schedule.level,
        domain: schedule.domain,
        periodStart: schedule.periodStart,
        availableAt: schedule.availableAt,
        deadlineAt: schedule.deadlineAt,
        status: 'generating',
        questionCount: 0,
        generationVersion: MINI_EXAM_GENERATOR_VERSION,
        generationStartedAt: now,
        createdAt: now,
        updatedAt: now,
      }).onConflictDoNothing({ target: miniExamMissions.periodKey }).returning()
      if (created) return { mission: created, schedule }
      continue
    }

    const claimConditions = existing.status === 'failed'
      ? and(
          eq(miniExamMissions.missionId, existing.missionId),
          eq(miniExamMissions.status, 'failed'),
          or(isNull(miniExamMissions.retryAfterAt), lte(miniExamMissions.retryAfterAt, now)),
        )
      : and(
          eq(miniExamMissions.missionId, existing.missionId),
          eq(miniExamMissions.status, 'generating'),
          or(isNull(miniExamMissions.generationStartedAt), lt(miniExamMissions.generationStartedAt, staleBefore)),
        )
    const [claimed] = await db.update(miniExamMissions).set({
      status: 'generating',
      periodStart: schedule.periodStart,
      availableAt: schedule.availableAt,
      deadlineAt: schedule.deadlineAt,
      generationStartedAt: now,
      retryAfterAt: null,
      errorMessage: null,
      updatedAt: now,
    }).where(claimConditions).returning()
    if (claimed) return { mission: claimed, schedule }
  }
  return null
}

async function getReuseCandidates(domain: string, lowerTiers: MiniExamLevel[]) {
  if (!lowerTiers.length) return []
  const db = getDatabase()
  return db.select({
    question: miniExamQuestionBank,
    material: miniExamMaterials,
  }).from(miniExamQuestionBank)
    .innerJoin(miniExamMaterials, eq(miniExamQuestionBank.materialId, miniExamMaterials.materialId))
    .where(and(
      eq(miniExamMaterials.domain, domain),
      inArray(miniExamQuestionBank.sourceTier, lowerTiers),
    ))
}

async function selectReuseQuestions(
  domain: string,
  level: MiniExamLevel,
  periodKey: string,
  selected: QuestionRow[],
): Promise<{ questions: QuestionRow[]; notes: Array<{ sourceTier: string; requested: number; included: number }> }> {
  const lowerTiers: MiniExamLevel[] = level === 'intermediate'
    ? ['fundamental']
    : level === 'advanced'
      ? ['fundamental', 'intermediate']
      : []
  const candidates = await getReuseCandidates(domain, lowerTiers)
  const result: QuestionRow[] = []
  const notes: Array<{ sourceTier: string; requested: number; included: number }> = []
  const selectedIds = new Set(selected.map(question => question.questionId))
  const usage = candidates.length
    ? await getDatabase().select({
      questionId: miniExamMissionQuestions.questionId,
      usageCount: count(),
    }).from(miniExamMissionQuestions)
      .where(inArray(miniExamMissionQuestions.questionId, candidates.map(item => item.question.questionId)))
      .groupBy(miniExamMissionQuestions.questionId)
    : []
  const usageByQuestion = new Map(usage.map(row => [row.questionId, row.usageCount]))
  const correctCounts = countCorrectOptions(selected)

  for (const sourceTier of lowerTiers) {
    const available = candidates
      .filter(item => item.question.sourceTier === sourceTier && !selectedIds.has(item.question.questionId))
      .map(item => item.question)
      .sort((left, right) => (
        (usageByQuestion.get(left.questionId) || 0) - (usageByQuestion.get(right.questionId) || 0)
        || stableHash(`${periodKey}:${left.questionId}`).localeCompare(stableHash(`${periodKey}:${right.questionId}`))
      ))
    const chosen = selectBalancedQuestions(
      available,
      REUSE_QUESTION_LIMIT,
      `${periodKey}:${sourceTier}`,
      correctCounts,
      usageByQuestion,
    )
    for (const question of chosen) selectedIds.add(question.questionId)
    result.push(...chosen)
    notes.push({
      sourceTier,
      requested: REUSE_QUESTION_LIMIT,
      included: chosen.length,
    })
  }
  return { questions: result, notes }
}

async function publishClaimedMission(
  mission: MissionRow,
  schedule: ReturnType<typeof buildMiniExamSchedules>[number],
  now: Date,
) {
  const db = getDatabase()
  const allMaterialRows = await db.select().from(miniExamMaterials).where(and(
    eq(miniExamMaterials.domain, schedule.domain),
    eq(miniExamMaterials.isCurrentSource, true),
  ))
  const materials = await selectMissionMaterials(schedule.domain, schedule.level, schedule.periodKey)
  const targets = await getNativeGenerationTargets(materials, schedule.level)
  const generated = targets.length ? await generateMiniExamQuestions(targets) : { questions: [], provider: null, model: null }
  const publishStats = await db.transaction(async (tx) => {
    if (generated.questions.length) {
      const materialById = new Map(materials.map(material => [material.id, material]))
      await tx.insert(miniExamQuestionBank).values(generated.questions.map(question => {
        const material = materialById.get(question.materialId)
        if (!material) throw new Error('Generator mengembalikan materi di luar misi.')
        return {
          questionId: randomUUID(),
          materialId: material.id,
          sourceTier: material.tier,
          difficulty: question.difficulty,
          question: question.question,
          options: question.options,
          correctOption: question.correctOption,
          concept: question.concept,
          explanation: question.explanation,
          distractorRationales: question.distractorRationales,
          sourceVersion: material.source_version || 1,
          contentHash: getMiniExamQuestionHash(question),
          createdAt: now,
        }
      })).onConflictDoNothing()
    }

    const materialIds = materials.map(material => material.id)
    const bankRows = await tx.select().from(miniExamQuestionBank)
      .where(inArray(miniExamQuestionBank.materialId, materialIds))
    const bankUsageRows = bankRows.length
      ? await tx.select({
        questionId: miniExamMissionQuestions.questionId,
        usageCount: count(),
      }).from(miniExamMissionQuestions)
        .where(inArray(miniExamMissionQuestions.questionId, bankRows.map(question => question.questionId)))
        .groupBy(miniExamMissionQuestions.questionId)
      : []
    const bankUsageByQuestion = new Map(bankUsageRows.map(row => [row.questionId, row.usageCount]))
    const nativeQuestions: QuestionRow[] = []
    const answerCounts = new Map<MiniExamOptionId, number>(OPTION_IDS.map(id => [id, 0]))
    for (const material of materials) {
      const candidates = bankRows.filter(question => question.materialId === material.id
        && question.sourceTier === schedule.level
        && question.sourceVersion === (material.source_version || 1)
        && question.difficulty === DIFFICULTY_BY_LEVEL[schedule.level])
      const chosen = selectBalancedQuestions(
        candidates,
        NATIVE_QUESTIONS_BY_LEVEL[schedule.level],
        schedule.periodKey,
        answerCounts,
        bankUsageByQuestion,
      )
      if (chosen.length !== NATIVE_QUESTIONS_BY_LEVEL[schedule.level]) {
        throw new Error(`Inventaris tervalidasi materi ${material.id} tidak lengkap setelah generasi.`)
      }
      nativeQuestions.push(...chosen)
    }

    const reused = await selectReuseQuestions(schedule.domain, schedule.level, schedule.periodKey, nativeQuestions)
    const questionIds = new Set<string>()
    const packageQuestions = [...nativeQuestions, ...reused.questions]
    for (const question of packageQuestions) {
      if (questionIds.has(question.questionId)) throw new Error('Paket Mini Exam berisi ID soal yang duplikat.')
      questionIds.add(question.questionId)
    }
    if (!packageQuestions.length || packageQuestions.length > 30) {
      throw new Error('Jumlah soal misi Mini Exam harus antara satu dan tiga puluh.')
    }
    if (!hasAcceptableAnswerDistribution(packageQuestions)) {
      throw new Error('Distribusi kunci jawaban akhir misi Mini Exam terlalu berat sebelah.')
    }

    const packageOrder = [...packageQuestions].sort((left, right) => (
      stableHash(`${schedule.periodKey}:${left.questionId}`).localeCompare(stableHash(`${schedule.periodKey}:${right.questionId}`))
    ))
    const materialCount = new Map<string, number>()
    for (const question of packageOrder) {
      materialCount.set(question.materialId, (materialCount.get(question.materialId) || 0) + 1)
    }
    const questionMaterials = new Map(allMaterialRows.map(row => [row.materialId, sourceMaterial(row)]))
    const missingMaterialRows = [...materialCount.keys()].filter(id => !questionMaterials.has(id))
    if (missingMaterialRows.length) {
      const missingRows = await tx.select().from(miniExamMaterials)
        .where(inArray(miniExamMaterials.materialId, missingMaterialRows))
      for (const row of missingRows) questionMaterials.set(row.materialId, sourceMaterial(row))
    }
    const orderedMaterialIds = [...materialCount.keys()].sort((left, right) => (
      packageOrder.findIndex(question => question.materialId === left)
      - packageOrder.findIndex(question => question.materialId === right)
    ))
    const materialValues = orderedMaterialIds.map((materialId, index) => {
      const material = questionMaterials.get(materialId)
      if (!material) throw new Error(`Snapshot materi ${materialId} tidak tersedia.`)
      return {
        missionId: mission.missionId,
        materialId,
        questionCount: materialCount.get(materialId) || 0,
        position: index + 1,
        materialSnapshot: snapshotMaterial(material),
      }
    })

    await tx.insert(miniExamMissionMaterials).values(materialValues)
    await tx.insert(miniExamMissionQuestions).values(packageOrder.map((question, index) => ({
      missionId: mission.missionId,
      questionId: question.questionId,
      position: index + 1,
      isReused: question.sourceTier !== schedule.level,
    })))
    const isAvailable = schedule.availableAt <= now
    const [published] = await tx.update(miniExamMissions).set({
      status: isAvailable ? 'available' : 'prepared',
      questionCount: packageOrder.length,
      reuseNotes: reused.notes,
      publishedAt: isAvailable ? now : null,
      errorMessage: null,
      retryAfterAt: null,
      updatedAt: now,
    }).where(and(
      eq(miniExamMissions.missionId, mission.missionId),
      eq(miniExamMissions.status, 'generating'),
    )).returning()
    if (!published) throw new Error('Status misi berubah sebelum paket dapat diterbitkan.')
    return {
      status: isAvailable ? 'available' as const : 'prepared' as const,
      questionCount: packageOrder.length,
      reuseNotes: reused.notes,
    }
  })

  return {
    missionId: mission.missionId,
    periodKey: schedule.periodKey,
    level: schedule.level,
    domain: schedule.domain,
    status: publishStats.status,
    questionCount: publishStats.questionCount,
    reuseNotes: publishStats.reuseNotes,
  }
}

async function publishPreparedMission(now: Date) {
  const db = getDatabase()
  const [mission] = await db.select().from(miniExamMissions).where(and(
    eq(miniExamMissions.status, 'prepared'),
    lte(miniExamMissions.availableAt, now),
  )).orderBy(miniExamMissions.availableAt).limit(1)
  if (!mission) return null
  const [published] = await db.update(miniExamMissions).set({
    status: 'available',
    publishedAt: now,
    updatedAt: now,
  }).where(and(
    eq(miniExamMissions.missionId, mission.missionId),
    eq(miniExamMissions.status, 'prepared'),
    lte(miniExamMissions.availableAt, now),
  )).returning()
  return published || null
}

export async function runMiniExamPublisher(now = new Date()) {
  const prepared = await publishPreparedMission(now)
  if (prepared) {
    return {
      processed: 1,
      published: 1,
      prepared: 0,
      failed: 0,
      pending: 0,
      missionId: prepared.missionId,
    }
  }

  const claim = await claimNextMission(now)
  if (!claim) return { processed: 0, published: 0, prepared: 0, failed: 0, pending: 0 }

  try {
    const result = await publishClaimedMission(claim.mission, claim.schedule, now)
    return {
      processed: 1,
      published: result.status === 'available' ? 1 : 0,
      prepared: result.status === 'prepared' ? 1 : 0,
      failed: 0,
      pending: result.status === 'prepared' ? 1 : 0,
      mission: result,
    }
  } catch (error) {
    const retryAfterAt = new Date(now.getTime() + RETRY_DELAY_MS)
    await getDatabase().update(miniExamMissions).set({
      status: 'failed',
      errorMessage: safeErrorMessage(error),
      retryAfterAt,
      generationStartedAt: null,
      updatedAt: now,
    }).where(and(
      eq(miniExamMissions.missionId, claim.mission.missionId),
      eq(miniExamMissions.status, 'generating'),
    ))
    console.error('[mini-exam-publisher] Mission generation failed.', {
      missionId: claim.mission.missionId,
      level: claim.schedule.level,
      domain: claim.schedule.domain,
      errorName: error instanceof Error ? error.name : 'unknown',
    })
    return {
      processed: 1,
      published: 0,
      prepared: 0,
      failed: 1,
      pending: 1,
      missionId: claim.mission.missionId,
      error: safeErrorMessage(error),
    }
  }
}
