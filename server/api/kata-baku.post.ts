import { randomUUID } from 'node:crypto'
import { isNull, sql } from 'drizzle-orm'
import { createError, defineEventHandler, readBody } from 'h3'
import { getDatabase } from '../db'
import { kataBakuPairs } from '../db/schema'
import { requireAuthSession } from '../utils/auth-session'
import { validateKataBakuPairInput } from '../utils/kata-baku'
import { assertNoKataBakuPairConflict, nextKataBakuPlacement } from '../utils/kata-baku-library'

export default defineEventHandler(async (event) => {
  await requireAuthSession(event)
  const input = validateKataBakuPairInput(await readBody(event))
  const db = getDatabase()
  try {
    return await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('kata_baku_library_writes'))`)
      const existingPairs = await tx.select({
        pairId: kataBakuPairs.pairId,
        standardWord: kataBakuPairs.standardWord,
        wordForms: kataBakuPairs.wordForms,
        groupNumber: kataBakuPairs.groupNumber,
        sortOrder: kataBakuPairs.sortOrder,
      }).from(kataBakuPairs).where(isNull(kataBakuPairs.archivedAt))
      assertNoKataBakuPairConflict(input, existingPairs)
      const placement = nextKataBakuPlacement(existingPairs)
      const now = new Date()
      const [saved] = await tx.insert(kataBakuPairs).values({
        pairId: randomUUID(),
        ...placement,
        ...input,
        createdAt: now,
        updatedAt: now,
      }).returning()
      if (!saved) throw createError({ statusCode: 500, statusMessage: 'Pasangan kata gagal disimpan.' })
      return saved
    })
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === '23505') {
      throw createError({ statusCode: 409, statusMessage: 'Kata baku sudah terdaftar. Periksa Daftar Kata.' })
    }
    throw error
  }
})
