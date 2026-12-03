import { createError, defineEventHandler, getRouterParam, readBody } from 'h3'
import { executeAppAction } from '../../services/app-data'
import { requireAuthSession } from '../../utils/auth-session'

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const noteId = getRouterParam(event, 'id')
  if (!noteId) {
    throw createError({ statusCode: 400, statusMessage: 'ID catatan wajib diisi.' })
  }

  const payload = await readBody(event)
  return executeAppAction('deleteNote', {
    note_id: noteId,
    request_id: payload?.request_id,
  }, session.user.id)
})
