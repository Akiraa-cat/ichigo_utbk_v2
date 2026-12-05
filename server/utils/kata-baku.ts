import { createError } from 'h3'
import type { KataBakuFormClassification, KataBakuWordForm } from '../db/schema'

export interface KataBakuPairInput {
  standardWord: string
  wordForms: KataBakuWordForm[]
  definition: string | null
  exampleUsage: string | null
  kbbiReference: string | null
  reviewNote: string | null
  sourceNote: string | null
  reviewStatus: 'review_required' | 'verified'
}

export type KataBakuProgressEvent =
  | { pairId: string; activity: 'flashcard_completed' }
  | { pairId: string; activity: 'mastery_set'; mastered: boolean }
  | { pairId: string; activity: 'study_answer'; correct: boolean }

export function normalizeKataBakuWord(value: string): string {
  return value.trim().normalize('NFC').replace(/\s+/g, ' ').toLocaleLowerCase('id')
}

export function findKataBakuPairConflict(
  candidate: Pick<KataBakuPairInput, 'standardWord' | 'wordForms'>,
  existingPairs: Array<{ pairId: string; standardWord: string; wordForms: unknown }>,
  excludePairId?: string,
) {
  const candidateWords = [
    normalizeKataBakuWord(candidate.standardWord),
    ...candidate.wordForms.map(form => normalizeKataBakuWord(form.word)),
  ]
  for (const pair of existingPairs) {
    if (pair.pairId === excludePairId) continue
    const forms = parseKataBakuWordForms(pair.wordForms)
    const existingWords = [normalizeKataBakuWord(pair.standardWord), ...forms.map(form => normalizeKataBakuWord(form.word))]
    if (candidateWords.some(word => existingWords.includes(word))) return pair
  }
  return null
}

function isClassification(value: unknown): value is KataBakuFormClassification {
  return value === 'nonstandard' || value === 'standard_variant' || value === 'needs_review'
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function optionalPairText(value: unknown, field: string, maxLength: number): string | null {
  if (value === undefined || value === null || value === '') return null
  if (typeof value !== 'string' || value.length > maxLength) {
    throw createError({ statusCode: 400, statusMessage: `${field} tidak valid.` })
  }
  const clean = value.trim().replace(/\s+/g, ' ')
  return clean || null
}

export function validateKataBakuPairInput(value: unknown): KataBakuPairInput {
  if (!isRecord(value)) throw createError({ statusCode: 400, statusMessage: 'Data pasangan kata tidak valid.' })
  if (typeof value.standardWord !== 'string' || !value.standardWord.trim() || value.standardWord.length > 200) {
    throw createError({ statusCode: 400, statusMessage: 'Kata baku wajib diisi (maksimal 200 karakter).' })
  }
  if (!Array.isArray(value.wordForms) || !value.wordForms.length || value.wordForms.length > 10) {
    throw createError({ statusCode: 400, statusMessage: 'Minimal satu kata tidak baku wajib diisi.' })
  }
  const standardWord = value.standardWord.trim().replace(/\s+/g, ' ')
  const wordForms = value.wordForms.map((form) => {
    if (!isRecord(form) || typeof form.word !== 'string' || !form.word.trim() || form.word.length > 200) {
      throw createError({ statusCode: 400, statusMessage: 'Setiap kata tidak baku wajib diisi (maksimal 200 karakter).' })
    }
    const classification = form.classification === undefined ? 'nonstandard' : form.classification
    if (!isClassification(classification)) {
      throw createError({ statusCode: 400, statusMessage: 'Klasifikasi kata tidak valid.' })
    }
    return {
      word: form.word.trim().replace(/\s+/g, ' '),
      classification,
    }
  })
  const uniqueForms = new Set(wordForms.map(form => normalizeKataBakuWord(form.word)))
  if (uniqueForms.size !== wordForms.length || uniqueForms.has(normalizeKataBakuWord(standardWord))) {
    throw createError({ statusCode: 400, statusMessage: 'Pasangan kata tidak boleh berisi bentuk yang sama.' })
  }

  const reviewStatus = value.reviewStatus === undefined ? 'review_required' : value.reviewStatus
  if (reviewStatus !== 'review_required' && reviewStatus !== 'verified') {
    throw createError({ statusCode: 400, statusMessage: 'Status verifikasi tidak valid.' })
  }
  const kbbiReference = optionalPairText(value.kbbiReference, 'Referensi KBBI', 1000)
  if (kbbiReference) {
    let url: URL
    try {
      url = new URL(kbbiReference)
    } catch {
      throw createError({ statusCode: 400, statusMessage: 'Referensi KBBI harus berupa URL yang valid.' })
    }
    if (url.protocol !== 'https:' && url.protocol !== 'http:') {
      throw createError({ statusCode: 400, statusMessage: 'Referensi KBBI harus menggunakan HTTP atau HTTPS.' })
    }
    if (reviewStatus === 'verified' && url.hostname !== 'kbbi.kemdikbud.go.id') {
      throw createError({ statusCode: 400, statusMessage: 'Status terverifikasi hanya dapat digunakan dengan referensi resmi KBBI.' })
    }
  }
  if (reviewStatus === 'verified' && !kbbiReference) {
    throw createError({ statusCode: 400, statusMessage: 'Sertakan referensi KBBI sebelum menandai pasangan sebagai terverifikasi.' })
  }

  return {
    standardWord,
    wordForms,
    definition: optionalPairText(value.definition, 'Arti', 4000),
    exampleUsage: optionalPairText(value.exampleUsage, 'Contoh penggunaan', 2000),
    kbbiReference,
    reviewNote: optionalPairText(value.reviewNote, 'Catatan', 2000),
    sourceNote: optionalPairText(value.sourceNote, 'Sumber', 1000),
    reviewStatus,
  }
}

export function parseKataBakuWordForms(value: unknown): KataBakuWordForm[] {
  let parsed = value
  if (typeof parsed === 'string') {
    try {
      parsed = JSON.parse(parsed)
    } catch {
      throw createError({ statusCode: 500, statusMessage: 'Data bentuk kata baku tidak dapat dibaca.' })
    }
  }
  if (!Array.isArray(parsed)) {
    throw createError({ statusCode: 500, statusMessage: 'Data bentuk kata baku tidak valid.' })
  }
  return parsed.map((form) => {
    if (!isRecord(form) || typeof form.word !== 'string' || !form.word.trim() ||
      !isClassification(form.classification)) {
      throw createError({ statusCode: 500, statusMessage: 'Klasifikasi bentuk kata baku tidak valid.' })
    }
    return {
      word: form.word.trim(),
      classification: form.classification,
    }
  })
}

export function validateKataBakuProgressEvent(value: unknown): KataBakuProgressEvent {
  if (!isRecord(value) || typeof value.pairId !== 'string' || !value.pairId.trim() || value.pairId.length > 200) {
    throw createError({ statusCode: 400, statusMessage: 'Pasangan kata untuk progress tidak valid.' })
  }
  if (value.activity === 'flashcard_completed') {
    return { pairId: value.pairId.trim(), activity: value.activity }
  }
  if (value.activity === 'mastery_set' && typeof value.mastered === 'boolean') {
    return { pairId: value.pairId.trim(), activity: value.activity, mastered: value.mastered }
  }
  if (value.activity === 'study_answer' && typeof value.correct === 'boolean') {
    return { pairId: value.pairId.trim(), activity: value.activity, correct: value.correct }
  }
  throw createError({ statusCode: 400, statusMessage: 'Aktivitas belajar kata baku tidak valid.' })
}
