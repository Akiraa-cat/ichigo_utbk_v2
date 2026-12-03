import { createError, defineEventHandler, readBody } from 'h3'
import { enrichVocabularyBatch } from '../../services/vocabulary-enrichment'
import { requireAuthSession } from '../../utils/auth-session'

export default defineEventHandler(async (event) => {
  await requireAuthSession(event)
  const payload = await readBody(event).catch(() => ({}))
  if (payload !== undefined && payload !== null && (typeof payload !== 'object' || Array.isArray(payload))) {
    throw createError({ statusCode: 400, statusMessage: 'Payload enrich batch tidak valid.' })
  }

  const vocabularyIds = Array.isArray(payload?.vocabulary_ids)
    ? payload.vocabulary_ids.map(id => String(id || '').trim()).filter(Boolean).slice(0, 25)
    : undefined

  const rawLimit = payload?.limit !== undefined ? Number(payload.limit) : 10
  if (!Number.isInteger(rawLimit) || rawLimit < 1 || rawLimit > 25) {
    throw createError({ statusCode: 400, statusMessage: 'Parameter limit harus antara 1 sampai 25.' })
  }

  return enrichVocabularyBatch({
    vocabularyIds,
    limit: rawLimit,
    concurrency: 2,
    minDelayMs: 350,
  })
})
