import { createError, defineEventHandler, getRouterParam, readBody } from 'h3'
import { executeAppAction } from '../../services/app-data'
import { requireAuthSession } from '../../utils/auth-session'

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const id = getRouterParam(event, 'id')
  const payload = await readBody(event)
  if (!id) throw createError({ statusCode: 400, statusMessage: 'Vocabulary ID wajib diisi.' })
  return executeAppAction('deleteVocabulary', {
    vocabulary_id: id,
    request_id: payload?.request_id,
  }, session.user.id)
})
