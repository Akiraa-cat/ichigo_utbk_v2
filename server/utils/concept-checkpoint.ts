import { createError } from 'h3'

export const CHECKPOINT_DIFFICULTIES = ['basic', 'utbk', 'hots'] as const
export type CheckpointDifficulty = typeof CHECKPOINT_DIFFICULTIES[number]
export type CheckpointChoiceId = 'A' | 'B' | 'C' | 'D' | 'E'

export interface CheckpointChoice {
  id: CheckpointChoiceId
  text: string
}

export interface CheckpointQuestion {
  id: string
  question: string
  questionType: 'multiple_choice'
  options: CheckpointChoice[]
  correctAnswer: CheckpointChoiceId
  explanation: string
  difficulty: CheckpointDifficulty
  order: number
  topic: string
  references: string[]
  diagram?: string
}

export interface CheckpointResponse {
  questionId: string
  answer: CheckpointChoiceId
  correct: boolean | null
  answeredAt?: string
}

export interface CheckpointDifficultyScore {
  correct: number
  total: number
}

export interface CheckpointResult {
  correctCount: number
  totalQuestions: number
  accuracy: number
  difficultyScores: Record<CheckpointDifficulty, CheckpointDifficultyScore>
}

export type CheckpointMasteryStatus = 'unlearned' | 'learning' | 'reinforcement' | 'mastered'

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function checkedText(value: unknown, label: string, maxLength: number): string {
  if (typeof value !== 'string' || !value.trim() || value.length > maxLength) {
    throw createError({ statusCode: 502, statusMessage: `Soal checkpoint tidak valid (${label}).` })
  }
  return value.trim()
}

function normalizeComparableText(value: string): string {
  return value.normalize('NFC').toLocaleLowerCase().replace(/\s+/g, '')
}

export function validateCheckpointQuestions(value: unknown): CheckpointQuestion[] {
  const entries = Array.isArray(value)
    ? value
    : isRecord(value) && Array.isArray(value.questions) ? value.questions : null
  if (!entries || entries.length !== 5) {
    const count = entries?.length || 0
    throw createError({
      statusCode: 502,
      statusMessage: `AI menghasilkan ${count} dari 5 soal yang diwajibkan.`,
    })
  }

  let lastDifficultyIndex = -1
  const seenQuestions = new Set<string>()
  const seenIds = new Set<string>()
  const questions = entries.map((entry, index): CheckpointQuestion => {
    if (!isRecord(entry)) {
      throw createError({ statusCode: 502, statusMessage: `Soal checkpoint nomor ${index + 1} tidak valid.` })
    }

    const difficultyValue = typeof entry.difficulty === 'string' ? entry.difficulty.trim().toLowerCase() : ''
    const normalizedDifficulty = difficultyValue === 'dasar' ? 'basic'
      : difficultyValue === 'standar utbk' ? 'utbk'
        : difficultyValue
    const difficultyIndex = CHECKPOINT_DIFFICULTIES.findIndex(difficulty => difficulty === normalizedDifficulty)
    if (difficultyIndex < lastDifficultyIndex || difficultyIndex < 0) {
      throw createError({ statusCode: 502, statusMessage: 'Urutan tingkat kesulitan checkpoint tidak valid.' })
    }
    lastDifficultyIndex = difficultyIndex
    const difficulty = CHECKPOINT_DIFFICULTIES[difficultyIndex]!
    if (entry.order !== undefined && entry.order !== index + 1) {
      throw createError({ statusCode: 502, statusMessage: `Urutan soal nomor ${index + 1} tidak valid.` })
    }
    if (entry.questionType !== undefined && !['multiple_choice', 'multiple-choice', 'mcq'].includes(String(entry.questionType).toLowerCase())) {
      throw createError({ statusCode: 502, statusMessage: `Jenis soal nomor ${index + 1} tidak didukung.` })
    }
    const rawOptions = entry.options ?? entry.choices
    if (!Array.isArray(rawOptions) || ![4, 5].includes(rawOptions.length)) {
      throw createError({ statusCode: 502, statusMessage: `Pilihan jawaban soal nomor ${index + 1} tidak valid.` })
    }

    const options = rawOptions.map((choice, choiceIndex): CheckpointChoice => {
      if (!isRecord(choice)) {
        throw createError({ statusCode: 502, statusMessage: `Pilihan jawaban soal nomor ${index + 1} tidak valid.` })
      }
      const id = (['A', 'B', 'C', 'D', 'E'] as const)[choiceIndex]!
      const actualId = choice.id ?? choice.optionId ?? choice.label
      if (actualId !== id) {
        throw createError({ statusCode: 502, statusMessage: `Label pilihan jawaban soal nomor ${index + 1} tidak berurutan.` })
      }
      return { id, text: checkedText(choice.text ?? choice.value, `pilihan soal ${index + 1}`, 2000) }
    })
    const normalizedOptions = options.map(option => normalizeComparableText(option.text))
    if (new Set(normalizedOptions).size !== options.length) {
      throw createError({ statusCode: 502, statusMessage: `Distraktor soal nomor ${index + 1} tidak unik.` })
    }

    const rawAnswer = entry.correctAnswer ?? entry.answer
    const answer = (['A', 'B', 'C', 'D', 'E'] as const).find(id => id === rawAnswer)
      || options.find(option => option.text === rawAnswer)?.id
    if (!answer) {
      throw createError({ statusCode: 502, statusMessage: `Kunci jawaban soal nomor ${index + 1} tidak valid.` })
    }
    const rawReferences = entry.references ?? []
    if (!Array.isArray(rawReferences) || rawReferences.length > 5
      || rawReferences.some(reference => typeof reference !== 'string' || reference.length > 300)) {
      throw createError({ statusCode: 502, statusMessage: `Referensi soal nomor ${index + 1} tidak valid.` })
    }
    if (entry.diagram != null && (typeof entry.diagram !== 'string'
      || entry.diagram.length > 20_000
      || !/^<svg[\s>]/i.test(entry.diagram.trim())
      || !/<\/svg>\s*$/i.test(entry.diagram.trim())
      || /<!DOCTYPE|<!ENTITY|<script|<foreignObject|\son[a-z]+\s*=|(?:href|src)\s*=/i.test(entry.diagram))) {
      throw createError({ statusCode: 502, statusMessage: `Diagram soal nomor ${index + 1} tidak valid.` })
    }

    const questionText = checkedText(entry.question, `pertanyaan ${index + 1}`, 5000)
    const normalizedQuestion = normalizeComparableText(questionText)
    if (seenQuestions.has(normalizedQuestion)) {
      throw createError({ statusCode: 502, statusMessage: `Soal nomor ${index + 1} duplikat.` })
    }
    seenQuestions.add(normalizedQuestion)
    const id = typeof entry.id === 'string' && entry.id.trim() ? entry.id.trim() : `question-${index + 1}`
    if (seenIds.has(id)) throw createError({ statusCode: 502, statusMessage: `ID soal nomor ${index + 1} duplikat.` })
    seenIds.add(id)
    return {
      id,
      question: questionText,
      questionType: 'multiple_choice',
      options,
      correctAnswer: answer,
      explanation: checkedText(entry.explanation, `pembahasan ${index + 1}`, 5000),
      difficulty,
      order: index + 1,
      topic: checkedText(entry.topic ?? entry.concept, `topik soal ${index + 1}`, 180),
      references: rawReferences.map(reference => String(reference).trim()),
      ...(typeof entry.diagram === 'string' ? { diagram: entry.diagram } : {}),
    }
  })

  if (CHECKPOINT_DIFFICULTIES.some(difficulty => !questions.some(question => question.difficulty === difficulty))) {
    throw createError({ statusCode: 502, statusMessage: 'Checkpoint harus mencakup semua tingkat kesulitan.' })
  }

  return questions
}

export function evaluateCheckpoint(
  questions: readonly CheckpointQuestion[],
  responses: readonly CheckpointResponse[],
): CheckpointResult {
  if (responses.length !== questions.length) {
    throw createError({ statusCode: 400, statusMessage: 'Checkpoint belum dijawab seluruhnya.' })
  }

  const responseByQuestion = new Map(responses.map(response => [response.questionId, response]))
  const difficultyScores: CheckpointResult['difficultyScores'] = {
    basic: { correct: 0, total: 0 },
    utbk: { correct: 0, total: 0 },
    hots: { correct: 0, total: 0 },
  }
  let correctCount = 0
  for (const question of questions) {
    const response = responseByQuestion.get(question.id)
    if (!response) throw createError({ statusCode: 400, statusMessage: 'Checkpoint belum dijawab seluruhnya.' })
    if (response.correct === null) throw createError({ statusCode: 400, statusMessage: 'Jawaban checkpoint belum dinilai.' })
    const level = difficultyScores[question.difficulty]
    level.total++
    if (response.correct) {
      level.correct++
      correctCount++
    }
  }
  return {
    correctCount,
    totalQuestions: questions.length,
    accuracy: Math.round(correctCount / questions.length * 100),
    difficultyScores,
  }
}

export function getMasteryStatus(
  result: CheckpointResult,
): { status: CheckpointMasteryStatus; qualifyingStreak: number } {
  const qualifies = result.totalQuestions === 5 && result.correctCount === 5
  const qualifyingStreak = qualifies ? 1 : 0
  return {
    status: qualifies ? 'mastered' : 'reinforcement',
    qualifyingStreak,
  }
}

export function parseCheckpointJson<T>(value: unknown, fallback: T): T {
  if (typeof value !== 'string') return value as T
  try {
    return JSON.parse(value) as T
  } catch {
    return fallback
  }
}
