import { createError, defineEventHandler, readBody } from 'h3'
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
  const saved = await executeAppAction('saveVocabulary', {
    vocabulary_id: '',
    data,
    request_id: payload.request_id,
  }, session.user.id)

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
