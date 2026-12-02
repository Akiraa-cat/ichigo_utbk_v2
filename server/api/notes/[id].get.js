import { createError, defineEventHandler, getRouterParam } from 'h3'
import { executeAppAction } from '../../services/app-data'

export default defineEventHandler(async (event) => {
  const noteId = getRouterParam(event, 'id')
  if (!noteId) {
    throw createError({ statusCode: 400, statusMessage: 'ID catatan wajib diisi.' })
  }

  return executeAppAction('getNote', { note_id: noteId })
})
