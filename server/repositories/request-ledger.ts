import { createHash } from 'node:crypto'
import { eq, sql } from 'drizzle-orm'
import type { ExtractTablesWithRelations } from 'drizzle-orm'
import type { NodePgTransaction } from 'drizzle-orm/node-postgres'
import { getDatabase } from '../db'
import { requestLedger, schema } from '../db/schema'
import { AppError } from '../utils/app-error'
import { stableJsonStringify } from '../utils/stable-json'

type Transaction = NodePgTransaction<typeof schema, ExtractTablesWithRelations<typeof schema>>

export async function runIdempotentWrite<T>(
  action: string,
  requestId: string,
  payload: unknown,
  operation: (tx: Transaction) => Promise<T>,
  resolveLegacyResult: (tx: Transaction, action: string, entityId: string | null) => Promise<T>,
  legacyPayload: unknown,
  userId: string,
): Promise<T> {
  const payloadHash = createHash('sha256').update(stableJsonStringify({
    user_id: userId,
    payload,
  })).digest('hex')
  const normalizedLegacyPayload = JSON.parse(JSON.stringify(legacyPayload))
  const legacyDigest = createHash('sha256')
    .update(JSON.stringify([action, JSON.parse(stableJsonStringify(normalizedLegacyPayload))]))
    .digest('base64url')
  const legacyHashes = new Set([legacyDigest, `${legacyDigest}=`])
  const db = getDatabase()

  return db.transaction(async (tx) => {
    await tx.execute(sql`select pg_advisory_xact_lock(hashtext(${requestId}))`)
    const [existing] = await tx.select().from(requestLedger)
      .where(eq(requestLedger.requestId, requestId)).limit(1)

    if (existing) {
      const isInitialAccountLegacyRequest = userId === 'akiraatsuuu' && legacyHashes.has(existing.payloadHash)
      if ((existing.userId && existing.userId !== userId) ||
          existing.action !== action ||
          (existing.payloadHash !== payloadHash && !isInitialAccountLegacyRequest)) {
        throw new AppError('request_id was already used with a different action or payload.')
      }
      if (existing.status === 'COMPLETE' && existing.result !== null) {
        return existing.result as T
      }
      if (existing.status === 'COMPLETE') {
        return resolveLegacyResult(tx, action, existing.entityId)
      }
      throw new AppError('An incomplete request with this request_id requires recovery.')
    }

    const now = new Date()
    await tx.insert(requestLedger).values({
      requestId,
      action,
      payloadHash,
      status: 'PENDING',
      userId,
      createdAt: now,
      updatedAt: now,
    })
    const result = await operation(tx)
    await tx.update(requestLedger).set({
      status: 'COMPLETE',
      entityId: getEntityId(result),
      result: result as object,
      updatedAt: new Date(),
    }).where(eq(requestLedger.requestId, requestId))
    return result
  })
}

function getEntityId(result: unknown): string | null {
  if (!result || typeof result !== 'object') return null
  const record = result as Record<string, unknown>
  const id = record.application_id || record.tryout_id || record.session_id ||
    record.schedule_id || record.note_id || record.vocabulary_id
  return id === undefined || id === null ? null : String(id)
}
