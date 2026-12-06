import sourceMaterials from '../../docs/mini-exam.json'

export const MINI_EXAM_GENERATOR_VERSION = 1
export const MINI_EXAM_TIME_ZONE = 'Asia/Jakarta'
export const MINI_EXAM_INITIAL_ANCHOR = '2026-12-07'

export const MINI_EXAM_LEVELS = ['fundamental', 'intermediate', 'advanced'] as const
export type MiniExamLevel = typeof MINI_EXAM_LEVELS[number]
export type MiniExamDifficulty = 'easy' | 'medium' | 'hard'
export type MiniExamOptionId = 'A' | 'B' | 'C' | 'D' | 'E'

export const MINI_EXAM_DOMAINS = [
  { id: 'bahasa-indonesia', label: 'Bahasa Indonesia' },
  { id: 'bahasa-inggris', label: 'Bahasa Inggris' },
  { id: 'matematika', label: 'Matematika' },
  { id: 'logika', label: 'Logika' },
] as const

export type MiniExamDomainId = typeof MINI_EXAM_DOMAINS[number]['id']
export type MiniExamPriority = 'core' | 'high' | 'very_high'

export interface MiniExamMaterialSource {
  id: string
  domain: string
  sub_category: string
  title: string
  tier: MiniExamLevel
  priority: MiniExamPriority
  target_questions: number
  drill_mix: Record<MiniExamLevel, number>
  source_version?: number
}

export interface MiniExamMissionSchedule {
  level: MiniExamLevel
  domain: string
  domainId: MiniExamDomainId
  periodStart: string
  periodKey: string
  availableAt: Date
  deadlineAt: Date
}

export interface MiniExamUpcomingSchedule {
  level: MiniExamLevel
  domain: string
  domainId: MiniExamDomainId
  periodKey: string
  periodStart: string
  availableAt: Date
  deadlineAt: Date
}

export interface MiniExamScheduleDisplay extends MiniExamUpcomingSchedule {
  isDelayed: boolean
}

export interface MiniExamStatusInput {
  availableAt: Date
  deadlineAt: Date
  attemptStatus?: 'in_progress' | 'completed' | null
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
}

function isMiniExamLevel(value: unknown): value is MiniExamLevel {
  return typeof value === 'string' && MINI_EXAM_LEVELS.includes(value as MiniExamLevel)
}

export function parseMiniExamMaterial(value: unknown, index = 0): MiniExamMaterialSource {
  if (!isRecord(value)) throw new Error(`Materi Mini Exam ke-${index + 1} bukan objek.`)
  const { id, domain, sub_category, title, tier, priority, target_questions, drill_mix, source_version } = value
  if (typeof id !== 'string' || !id.trim()) throw new Error(`ID materi Mini Exam ke-${index + 1} tidak valid.`)
  if (typeof domain !== 'string' || !MINI_EXAM_DOMAINS.some(item => item.label === domain)) {
    throw new Error(`Domain materi ${id} tidak dikenal.`)
  }
  if (typeof sub_category !== 'string' || !sub_category.trim() || typeof title !== 'string' || !title.trim()) {
    throw new Error(`Subkategori atau judul materi ${id} kosong.`)
  }
  if (!isMiniExamLevel(tier)) throw new Error(`Tier materi ${id} tidak valid.`)
  if (priority !== 'core' && priority !== 'high' && priority !== 'very_high') {
    throw new Error(`Prioritas materi ${id} tidak valid.`)
  }
  if (!Number.isInteger(target_questions) || (target_questions as number) <= 0) {
    throw new Error(`Target inventaris materi ${id} tidak valid.`)
  }
  if (!isRecord(drill_mix)) throw new Error(`Distribusi drill_mix materi ${id} tidak valid.`)
  const drillMix = {} as Record<MiniExamLevel, number>
  for (const level of MINI_EXAM_LEVELS) {
    const count = drill_mix[level]
    if (!Number.isInteger(count) || (count as number) < 0) {
      throw new Error(`Distribusi drill_mix ${level} materi ${id} tidak valid.`)
    }
    drillMix[level] = count as number
  }
  if (Object.keys(drill_mix).some(key => !MINI_EXAM_LEVELS.includes(key as MiniExamLevel))) {
    throw new Error(`Distribusi drill_mix materi ${id} memiliki level tambahan.`)
  }
  if (source_version !== undefined && (!Number.isInteger(source_version) || (source_version as number) < 1)) {
    throw new Error(`Versi materi ${id} tidak valid.`)
  }
  if (MINI_EXAM_LEVELS.reduce((total, level) => total + drillMix[level], 0) !== target_questions) {
    throw new Error(`Jumlah drill_mix materi ${id} tidak sama dengan target_questions.`)
  }
  return {
    id: id.trim(),
    domain,
    sub_category: sub_category.trim(),
    title: title.trim(),
    tier,
    priority,
    target_questions: target_questions as number,
    drill_mix: drillMix,
    source_version: typeof source_version === 'number' ? source_version : 1,
  }
}

export function validateMiniExamSource(source: unknown = sourceMaterials): MiniExamMaterialSource[] {
  if (!Array.isArray(source) || source.length === 0) throw new Error('Sumber materi Mini Exam kosong atau bukan array.')
  const materials = source.map((item, index) => parseMiniExamMaterial(item, index))
  const seenIds = new Set<string>()
  for (const material of materials) {
    if (seenIds.has(material.id)) throw new Error(`ID materi Mini Exam duplikat: ${material.id}.`)
    seenIds.add(material.id)
  }
  for (const domain of MINI_EXAM_DOMAINS) {
    for (const level of MINI_EXAM_LEVELS) {
      if (!materials.some(material => material.domain === domain.label && material.tier === level)) {
        throw new Error(`Sumber Mini Exam tidak memiliki ${domain.label} pada tier ${level}.`)
      }
    }
  }
  return materials
}

export function getMiniExamDomain(domainId: string): typeof MINI_EXAM_DOMAINS[number] | undefined {
  return MINI_EXAM_DOMAINS.find(domain => domain.id === domainId)
}

export function getJakartaDate(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: MINI_EXAM_TIME_ZONE,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).formatToParts(date)
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]))
  return `${values.year}-${values.month}-${values.day}`
}

function addCalendarDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T12:00:00.000Z`)
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}

export function getInitialMiniExamAnchor(_now: Date): string {
  return MINI_EXAM_INITIAL_ANCHOR
}

export function buildMiniExamSchedules(anchorMonday: string, throughDate: string): MiniExamMissionSchedule[] {
  const schedules: MiniExamMissionSchedule[] = []
  for (let periodStart = anchorMonday; periodStart <= throughDate; periodStart = addCalendarDays(periodStart, 7)) {
    const weekNumber = Math.floor(
      (Date.parse(`${periodStart}T00:00:00Z`) - Date.parse(`${anchorMonday}T00:00:00Z`)) / 604_800_000,
    )
    const levels: MiniExamLevel[] = weekNumber % 2 === 0
      ? ['fundamental', 'intermediate', 'advanced']
      : ['fundamental', 'intermediate']

    for (const level of levels) {
      for (const domain of MINI_EXAM_DOMAINS) {
        const deadlineDays = level === 'fundamental' ? 2 : level === 'intermediate' ? 7 : 14
        const deadlineTime = '23:59:59.999'
        const deadlineDate = addCalendarDays(periodStart, deadlineDays)
        schedules.push({
          level,
          domain: domain.label,
          domainId: domain.id,
          periodStart,
          periodKey: `mini-exam:${level}:${domain.id}:${periodStart}`,
          availableAt: new Date(`${periodStart}T00:00:00.000+07:00`),
          deadlineAt: new Date(`${deadlineDate}T${deadlineTime}+07:00`),
        })
      }
    }
  }
  return schedules
}

export function isMiniExamPreGenerationWindow(now: Date): boolean {
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: MINI_EXAM_TIME_ZONE,
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now)
  const values = Object.fromEntries(parts.map(part => [part.type, part.value]))
  return values.weekday === 'Sun' && values.hour === '23'
}

export function getUpcomingMiniExamSchedules(
  anchorMonday: string,
  now: Date,
): MiniExamUpcomingSchedule[] {
  const horizon = addCalendarDays(getJakartaDate(now), 21)
  const nextByIdentity = new Map<string, MiniExamUpcomingSchedule>()
  for (const schedule of buildMiniExamSchedules(anchorMonday, horizon)) {
    if (schedule.availableAt <= now) continue
    const identity = `${schedule.level}:${schedule.domainId}`
    const existing = nextByIdentity.get(identity)
    if (!existing || schedule.availableAt < existing.availableAt) {
      nextByIdentity.set(identity, {
        level: schedule.level,
        domain: schedule.domain,
        domainId: schedule.domainId,
        periodKey: schedule.periodKey,
        periodStart: schedule.periodStart,
        availableAt: schedule.availableAt,
        deadlineAt: schedule.deadlineAt,
      })
    }
  }
  return [...nextByIdentity.values()].sort((left, right) => left.availableAt.getTime() - right.availableAt.getTime())
}

export function getMiniExamSchedulesForDisplay(
  anchorMonday: string,
  now: Date,
  publishedPeriodKeys: ReadonlySet<string>,
  domainId: MiniExamDomainId,
  level?: MiniExamLevel,
): MiniExamScheduleDisplay[] {
  const matchesFilter = (schedule: MiniExamUpcomingSchedule) => (
    schedule.domainId === domainId && (!level || schedule.level === level)
  )
  const latestCurrentByLevel = new Map<MiniExamLevel, MiniExamMissionSchedule>()
  for (const schedule of buildMiniExamSchedules(anchorMonday, getJakartaDate(now))) {
    if (schedule.availableAt > now || schedule.domainId !== domainId || (level && schedule.level !== level)) continue
    const existing = latestCurrentByLevel.get(schedule.level)
    if (!existing || schedule.periodStart > existing.periodStart) {
      latestCurrentByLevel.set(schedule.level, schedule)
    }
  }

  const delayed = [...latestCurrentByLevel.values()]
    .filter(schedule => !publishedPeriodKeys.has(schedule.periodKey))
    .map(schedule => ({ ...schedule, isDelayed: true }))
  const delayedLevels = new Set(delayed.map(schedule => schedule.level))
  const future = getUpcomingMiniExamSchedules(anchorMonday, now)
    .filter(schedule => matchesFilter(schedule) && !delayedLevels.has(schedule.level))
    .map(schedule => ({ ...schedule, isDelayed: false }))
  return [...delayed, ...future]
}

export function getMiniExamStatus(input: MiniExamStatusInput, now: Date) {
  if (input.attemptStatus === 'completed') return { status: 'completed' as const, overdueDays: 0 }
  if (now < input.availableAt) return { status: 'upcoming' as const, overdueDays: 0 }
  if (now > input.deadlineAt) {
    return {
      status: 'overdue' as const,
      overdueDays: Math.max(1, Math.ceil((now.getTime() - input.deadlineAt.getTime()) / 86_400_000)),
    }
  }
  return {
    status: input.attemptStatus === 'in_progress' ? 'in_progress' as const : 'available' as const,
    overdueDays: 0,
  }
}

export function gradeMiniExam(correctCount: number, totalQuestions: number) {
  if (!Number.isInteger(correctCount) || !Number.isInteger(totalQuestions) || totalQuestions < 1
    || correctCount < 0 || correctCount > totalQuestions) {
    throw new Error('Jumlah jawaban Mini Exam tidak valid.')
  }
  const percentage = Math.round(correctCount * 10_000 / totalQuestions) / 100
  return {
    score: percentage,
    accuracy: percentage,
    correctCount,
    incorrectCount: totalQuestions - correctCount,
    totalQuestions,
  }
}
