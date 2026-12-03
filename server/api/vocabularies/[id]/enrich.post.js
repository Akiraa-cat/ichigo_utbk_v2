import { createError, defineEventHandler, getRouterParam } from 'h3'
import { enrichVocabularyById } from '../../../services/vocabulary-enrichment'
import { AppError } from '../../../utils/app-error'
import { requireAuthSession } from '../../../utils/auth-session'

export default defineEventHandler(async (event) => {
  await requireAuthSession(event)
  const id = getRouterParam(event, 'id')
  if (!id) {
    throw createError({ statusCode: 400, statusMessage: 'Vocabulary ID wajib diisi.' })
  }
  try {
    return await enrichVocabularyById(id)
  } catch (error) {
    if (error instanceof AppError) {
      const statusCode = error.message.toLowerCase().includes('not found') ? 404 : 400
      throw createError({ statusCode, statusMessage: error.message })
    }
    throw error
  }
})
