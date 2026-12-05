import { createError, defineEventHandler, readBody } from 'h3'
import { and, eq } from 'drizzle-orm'
import { getDatabase } from '../db'
import { vocabularies } from '../db/schema'
import { executeAppAction } from '../services/app-data'
import { enrichVocabularyById } from '../services/vocabulary-enrichment'
import { normalizePartOfSpeech } from '../utils/vocabulary'
import { requireAuthSession } from '../utils/auth-session'

function validateVocabulary(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw createError({ statusCode: 400, statusMessage: 'Data vocabulary tidak valid.' })
  }
  const language = String(payload.language || 'EN').trim().toUpperCase()
  const word = String(payload.word || '').trim()
  const definition = String(payload.definition || '').trim()
  const translationId = String(payload.translation_id || '').trim()
  const rawPart = String(payload.part_of_speech || '').trim()
  const part = normalizePartOfSpeech(rawPart)
  const synonyms = payload.synonyms === undefined || payload.synonyms === null ? [] : payload.synonyms

  if (!['EN', 'ID'].includes(language)) {
    throw createError({ statusCode: 400, statusMessage: 'Bahasa hanya EN atau ID.' })
  }
  if (!word) {
    throw createError({ statusCode: 400, statusMessage: 'Vocabulary/word wajib diisi.' })
  }
  if (rawPart && !part) {
    throw createError({ statusCode: 400, statusMessage: 'Part of speech tidak valid.' })
  }
  if (language === 'ID') {
    if (!definition) throw createError({ statusCode: 400, statusMessage: 'Definisi wajib diisi.' })
    if (!part) throw createError({ statusCode: 400, statusMessage: 'Part of speech tidak valid.' })
  }
  if (!Array.isArray(synonyms)) {
    throw createError({ statusCode: 400, statusMessage: 'Synonyms harus berupa array.' })
  }

  return {
    language,
    word,
    definition,
    translation_id: translationId,
    part_of_speech: part || '',
    example_sentence: String(payload.example_sentence || '').trim(),
    example_translation: String(payload.example_translation || '').trim(),
    example_translation_target: String(payload.example_translation_target || '').trim(),
    synonyms,
    auto_enrich: payload.auto_enrich !== false,
  }
}

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const payload = await readBody(event)
  const data = validateVocabulary(payload)
  const wordKey = data.word.normalize('NFC').toLowerCase()
  const [existing] = await getDatabase().select({
    vocabulary_id: vocabularies.vocabularyId,
    word: vocabularies.word,
  }).from(vocabularies).where(and(
    eq(vocabularies.language, data.language),
    eq(vocabularies.wordKey, wordKey),
  )).limit(1)
  if (existing) return { duplicate: true, ...existing }

  const saved = await executeAppAction('saveVocabulary', {
    vocabulary_id: '',
    data,
    request_id: payload.request_id,
  }, session.user.id).catch(async (error) => {
    if (error?.message !== 'Duplicate vocabulary' && error?.statusMessage !== 'Duplicate vocabulary') throw error
    const [duplicate] = await getDatabase().select({
      vocabulary_id: vocabularies.vocabularyId,
      word: vocabularies.word,
    }).from(vocabularies).where(and(
      eq(vocabularies.language, data.language),
      eq(vocabularies.wordKey, wordKey),
    )).limit(1)
    if (!duplicate) throw error
    return { duplicate: true, ...duplicate }
  })

  if (saved?.duplicate) return saved

  if (
    saved &&
    saved.language === 'EN' &&
    data.auto_enrich &&
    saved.enrichment_status !== 'completed'
  ) {
    const enrichment = await enrichVocabularyById(saved.vocabulary_id)
    return enrichment.vocabulary
  }

  return saved
})
