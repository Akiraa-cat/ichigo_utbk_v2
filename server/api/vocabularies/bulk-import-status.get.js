import { createError, defineEventHandler, getQuery } from 'h3'
import { executeAppAction } from '../../services/app-data'
import { requireAuthSession } from '../../utils/auth-session'

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const MAX_BATCH_NUMBER = 20

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const startedAt = Date.now()
  const query = getQuery(event)
  const importId = String(query.import_id || '').trim()
  const batchNumber = Number(query.batch_number)
  if (!UUID_PATTERN.test(importId) || !Number.isInteger(batchNumber) ||
      batchNumber < 1 || batchNumber > MAX_BATCH_NUMBER) {
    throw createError({ statusCode: 400, statusMessage: 'Identitas batch import tidak valid.' })
  }

  try {
    const result = await executeAppAction('getVocabularyImportBatchStatus', {
      import_id: importId,
      batch_number: batchNumber,
    }, session.user.id)
    console.info('[VOCAB-IMPORT-STATUS]', JSON.stringify({
      batch_number: batchNumber,
      batch_status: result?.batch_status || 'unknown',
      duration_ms: Date.now() - startedAt
    }))
    return result
  } catch (error) {
    console.error('[VOCAB-IMPORT-STATUS]', JSON.stringify({
      batch_number: batchNumber,
      status_code: error?.statusCode || error?.status || null,
      duration_ms: Date.now() - startedAt
    }))
    throw error
  }
})
