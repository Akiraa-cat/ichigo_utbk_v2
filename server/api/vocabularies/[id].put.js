import { createError, defineEventHandler, getRouterParam, readBody } from 'h3'
import { executeAppAction } from '../../services/app-data'

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')
  const payload = await readBody(event)
  if (!id) throw createError({ statusCode: 400, statusMessage: 'Vocabulary ID wajib diisi.' })
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) throw createError({ statusCode: 400, statusMessage: 'Data vocabulary tidak valid.' })

  const data = {
    language: String(payload.language || '').trim().toUpperCase(),
    word: String(payload.word || '').trim(),
    definition: String(payload.definition || '').trim(),
    part_of_speech: String(payload.part_of_speech || '').trim().toUpperCase(),
    example_sentence: String(payload.example_sentence || '').trim(),
    synonyms: payload.synonyms,
  }
  if (!['EN', 'ID'].includes(data.language)) throw createError({ statusCode: 400, statusMessage: 'Bahasa hanya EN atau ID.' })
  if (!data.word || !data.definition) throw createError({ statusCode: 400, statusMessage: 'Word dan definition wajib diisi.' })
  if (!['VERB', 'NOUN', 'ADJ', 'ADV'].includes(data.part_of_speech)) throw createError({ statusCode: 400, statusMessage: 'Part of speech tidak valid.' })
  if (!Array.isArray(data.synonyms)) throw createError({ statusCode: 400, statusMessage: 'Synonyms harus berupa array.' })

  return executeAppAction('saveVocabulary', {
    vocabulary_id: id,
    data,
    request_id: payload.request_id,
  })
})
