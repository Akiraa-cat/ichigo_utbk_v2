import { createError, defineEventHandler, getRouterParam } from 'h3'
import { executeAppAction } from '../../services/app-data'

export default defineEventHandler(async (event) => {
  const id = getRouterParam(event, 'id')
  if (!id) throw createError({ statusCode: 400, statusMessage: 'Vocabulary ID wajib diisi.' })
  return executeAppAction('getVocabulary', { vocabulary_id: id })
})
