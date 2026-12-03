import { createError, defineEventHandler, getRouterParam } from 'h3'
import { executeAppAction } from '../../services/app-data'
import { requireAuthSession } from '../../utils/auth-session'

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const noteId = getRouterParam(event, 'id')
  if (!noteId) {
    throw createError({ statusCode: 400, statusMessage: 'ID catatan wajib diisi.' })
  }

  return executeAppAction('getNote', { note_id: noteId }, session.user.id)
})
