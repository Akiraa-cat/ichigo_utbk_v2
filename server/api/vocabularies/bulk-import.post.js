import { createError, defineEventHandler, readBody } from 'h3'
import { executeAppAction } from '../../services/app-data'
import { requireAuthSession } from '../../utils/auth-session'

const IMPORT_LIMITS = {
  MAX_ROWS: 500,
  BATCH_SIZE: 25,
}
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const startedAt = Date.now()
  let batchNumber = 0
  let itemCount = 0
  let outcome = 'error'
  console.info('[VOCAB-IMPORT]', JSON.stringify({ stage: 'request_received' }))

  try {
    const bodyStartedAt = Date.now()
    const payload = await readBody(event)
    const bodyReadMs = Date.now() - bodyStartedAt
    if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
      throw createError({ statusCode: 400, statusMessage: 'Data import tidak valid.' })
    }

    const importId = String(payload.import_id || '').trim()
    const requestId = String(payload.request_id || '').trim()
    batchNumber = Number(payload.batch_number)
    const totalRows = Number(payload.total_rows)
    const items = payload.items
    itemCount = Array.isArray(items) ? items.length : 0

    const validationStartedAt = Date.now()
    if (!UUID_PATTERN.test(importId) || !UUID_PATTERN.test(requestId)) {
      throw createError({ statusCode: 400, statusMessage: 'ID import atau request tidak valid.' })
    }
    if (!Number.isInteger(totalRows) || totalRows < 1 || totalRows > IMPORT_LIMITS.MAX_ROWS) {
      throw createError({ statusCode: 400, statusMessage: 'File maksimal berisi 500 baris data.' })
    }
    if (!Number.isInteger(batchNumber) || batchNumber < 1 ||
        batchNumber > Math.ceil(IMPORT_LIMITS.MAX_ROWS / IMPORT_LIMITS.BATCH_SIZE)) {
      throw createError({ statusCode: 400, statusMessage: 'Nomor batch tidak valid.' })
    }
    if (!Array.isArray(items) || items.length < 1 || items.length > IMPORT_LIMITS.BATCH_SIZE) {
      throw createError({ statusCode: 400, statusMessage: 'Setiap batch harus berisi 1 sampai 25 vocabulary.' })
    }
    if (totalRows < items.length) {
      throw createError({ statusCode: 400, statusMessage: 'Jumlah baris data tidak sesuai dengan batch.' })
    }
    if (items.some(item => !item || typeof item !== 'object' || Array.isArray(item) ||
        !Number.isInteger(Number(item.row_number)) || Number(item.row_number) < 2)) {
      throw createError({ statusCode: 400, statusMessage: 'Nomor baris CSV tidak valid.' })
    }
    console.info('[VOCAB-IMPORT]', JSON.stringify({
      stage: 'batch_validated',
      batch_number: batchNumber,
      item_count: itemCount,
      body_read_ms: bodyReadMs,
      validation_ms: Date.now() - validationStartedAt
    }))

    const backendStartedAt = Date.now()
    const result = await executeAppAction('bulkImportVocabularyBatch', {
      import_id: importId,
      request_id: requestId,
      batch_number: batchNumber,
      total_rows: totalRows,
      items,
    }, session.user.id)
    outcome = 'success'
    console.info('[VOCAB-IMPORT]', JSON.stringify({
      stage: 'batch_confirmed',
      batch_number: batchNumber,
      item_count: itemCount,
      backend_request_ms: Date.now() - backendStartedAt
    }))
    return result
  } catch (error) {
    console.error('[VOCAB-IMPORT]', JSON.stringify({
      stage: 'request_failed',
      batch_number: batchNumber || null,
      item_count: itemCount,
      status_code: error?.statusCode || error?.status || null
    }))
    throw error
  } finally {
    console.info('[VOCAB-IMPORT]', JSON.stringify({
      stage: 'response_returned',
      outcome,
      batch_number: batchNumber || null,
      duration_ms: Date.now() - startedAt
    }))
  }
})
