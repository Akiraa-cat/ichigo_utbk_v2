import { and, eq, isNull, sql } from 'drizzle-orm'
import { createError, defineEventHandler, getRouterParam, readBody } from 'h3'
import { getDatabase } from '../../db'
import { kataBakuPairs, kataBakuProgress } from '../../db/schema'
import { requireAuthSession } from '../../utils/auth-session'
import { normalizeKataBakuWord, parseKataBakuWordForms, validateKataBakuPairInput } from '../../utils/kata-baku'
import { assertNoKataBakuPairConflict, type ExistingKataBakuPair } from '../../utils/kata-baku-library'

export default defineEventHandler(async (event) => {
  await requireAuthSession(event)
  const pairId = getRouterParam(event, 'id')
  if (!pairId) throw createError({ statusCode: 400, statusMessage: 'Pasangan kata tidak valid.' })
  const input = validateKataBakuPairInput(await readBody(event))
  const db = getDatabase()
  return db.transaction(async (tx) => {
    await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('kata_baku_library_writes'))`)
    const [current] = await tx.select().from(kataBakuPairs)
      .where(and(eq(kataBakuPairs.pairId, pairId), isNull(kataBakuPairs.archivedAt)))
      .limit(1)
    if (!current) throw createError({ statusCode: 404, statusMessage: 'Pasangan kata tidak ditemukan.' })

    const existingPairs = await tx.select({
      pairId: kataBakuPairs.pairId,
      standardWord: kataBakuPairs.standardWord,
      wordForms: kataBakuPairs.wordForms,
      groupNumber: kataBakuPairs.groupNumber,
      sortOrder: kataBakuPairs.sortOrder,
    }).from(kataBakuPairs).where(isNull(kataBakuPairs.archivedAt))
    assertNoKataBakuPairConflict(input, existingPairs as ExistingKataBakuPair[], pairId)

    const oldForms = parseKataBakuWordForms(current.wordForms)
    const oldIdentity = [
      normalizeKataBakuWord(current.standardWord),
      ...oldForms.map(form => normalizeKataBakuWord(form.word)),
    ].sort().join('\u0000')
    const newIdentity = [
      normalizeKataBakuWord(input.standardWord),
      ...input.wordForms.map(form => normalizeKataBakuWord(form.word)),
    ].sort().join('\u0000')
    if (oldIdentity !== newIdentity) {
      const [progress] = await tx.select({ pairId: kataBakuProgress.pairId }).from(kataBakuProgress)
        .where(eq(kataBakuProgress.pairId, pairId)).limit(1)
      if (progress) {
        throw createError({
          statusCode: 409,
          statusMessage: 'Bentuk pasangan ini memiliki progres belajar. Arsipkan pasangan lama lalu buat pasangan baru agar progres tidak berpindah ke kata lain.',
        })
      }
    }

    const [updated] = await tx.update(kataBakuPairs).set({
      ...input,
      updatedAt: new Date(),
    }).where(and(eq(kataBakuPairs.pairId, pairId), isNull(kataBakuPairs.archivedAt))).returning()
    if (!updated) throw createError({ statusCode: 409, statusMessage: 'Pasangan kata sudah berubah.' })
    return updated
  })
})
