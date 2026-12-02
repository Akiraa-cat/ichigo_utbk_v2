import { createError, defineEventHandler, readBody } from 'h3'
import { executeAppAction } from '../services/app-data'

function validateVocabulary(payload) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw createError({ statusCode: 400, statusMessage: 'Data vocabulary tidak valid.' })
  const language = String(payload.language || '').trim().toUpperCase()
  const word = String(payload.word || '').trim()
  const definition = String(payload.definition || '').trim()
  const part = String(payload.part_of_speech || '').trim().toUpperCase()
  if (!['EN', 'ID'].includes(language)) throw createError({ statusCode: 400, statusMessage: 'Bahasa hanya EN atau ID.' })
  if (!word) throw createError({ statusCode: 400, statusMessage: 'Vocabulary/word wajib diisi.' })
  if (!definition) throw createError({ statusCode: 400, statusMessage: 'Definisi wajib diisi.' })
  if (!['VERB', 'NOUN', 'ADJ', 'ADV'].includes(part)) throw createError({ statusCode: 400, statusMessage: 'Part of speech tidak valid.' })
  if (!Array.isArray(payload.synonyms)) throw createError({ statusCode: 400, statusMessage: 'Synonyms harus berupa array.' })
  return {
    language, word, definition, part_of_speech: part,
    example_sentence: String(payload.example_sentence || '').trim(),
    synonyms: payload.synonyms,
  }
}

export default defineEventHandler(async (event) => {
  const payload = await readBody(event)
  const data = validateVocabulary(payload)
  return executeAppAction('saveVocabulary', {
    vocabulary_id: '',
    data,
    request_id: payload.request_id,
  })
})
