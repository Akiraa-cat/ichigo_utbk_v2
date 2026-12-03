import { createError, defineEventHandler, getRouterParam, readBody } from 'h3'
import { executeAppAction } from '../../services/app-data'
import { normalizePartOfSpeech } from '../../utils/vocabulary'
import { requireAuthSession } from '../../utils/auth-session'

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const id = getRouterParam(event, 'id')
  const payload = await readBody(event)
  if (!id) throw createError({ statusCode: 400, statusMessage: 'Vocabulary ID wajib diisi.' })
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw createError({ statusCode: 400, statusMessage: 'Data vocabulary tidak valid.' })

  const rawPart = String(payload.part_of_speech || '').trim()
  const part = normalizePartOfSpeech(rawPart)
  const data = {
    language: String(payload.language || '').trim().toUpperCase(),
    word: String(payload.word || '').trim(),
    definition: String(payload.definition || '').trim(),
    translation_id: String(payload.translation_id || '').trim(),
    part_of_speech: part || '',
    example_sentence: String(payload.example_sentence || '').trim(),
    example_translation: String(payload.example_translation || '').trim(),
    example_translation_target: String(payload.example_translation_target || '').trim(),
    synonyms: payload.synonyms === undefined || payload.synonyms === null ? [] : payload.synonyms,
  }
  if (!['EN', 'ID'].includes(data.language)) throw createError({ statusCode: 400, statusMessage: 'Bahasa hanya EN atau ID.' })
  if (!data.word) throw createError({ statusCode: 400, statusMessage: 'Word wajib diisi.' })
  if (data.language === 'ID' && !data.definition) throw createError({ statusCode: 400, statusMessage: 'Definition wajib diisi.' })
  if (rawPart && !part) throw createError({ statusCode: 400, statusMessage: 'Part of speech tidak valid.' })
  if (data.language === 'ID' && !part) throw createError({ statusCode: 400, statusMessage: 'Part of speech tidak valid.' })
  if (!Array.isArray(data.synonyms)) throw createError({ statusCode: 400, statusMessage: 'Synonyms harus berupa array.' })

  return executeAppAction('saveVocabulary', {
    vocabulary_id: id,
    data,
    request_id: payload.request_id,
  }, session.user.id)
})
