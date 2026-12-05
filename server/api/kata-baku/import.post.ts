import { randomUUID } from 'node:crypto'
import { isNull, sql } from 'drizzle-orm'
import { createError, defineEventHandler, readBody } from 'h3'
import { getDatabase } from '../../db'
import { kataBakuPairs } from '../../db/schema'
import { requireAuthSession } from '../../utils/auth-session'
import {
  findKataBakuPairConflict,
  validateKataBakuPairInput,
} from '../../utils/kata-baku'
import { nextKataBakuPlacement } from '../../utils/kata-baku-library'

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

export default defineEventHandler(async (event) => {
  await requireAuthSession(event)
  const body: unknown = await readBody(event)
  if (!isRecord(body) || !Array.isArray(body.items) || !body.items.length || body.items.length > 500) {
    throw createError({ statusCode: 400, statusMessage: 'Impor harus berisi 1 sampai 500 pasangan kata.' })
  }
  const items = body.items as unknown[]

  const db = getDatabase()
  try {
    return await db.transaction(async (tx) => {
      await tx.execute(sql`SELECT pg_advisory_xact_lock(hashtext('kata_baku_library_writes'))`)
      const activePairs = await tx.select({
        pairId: kataBakuPairs.pairId,
        standardWord: kataBakuPairs.standardWord,
        wordForms: kataBakuPairs.wordForms,
        groupNumber: kataBakuPairs.groupNumber,
        sortOrder: kataBakuPairs.sortOrder,
      }).from(kataBakuPairs).where(isNull(kataBakuPairs.archivedAt))
      const knownPairs = [...activePairs]
      const errors: Array<{ rowNumber: number; status: 'invalid' | 'duplicate'; reason: string }> = []
      let imported = 0
      let skippedExcluded = 0
      let needsReview = 0
      const initialCount = activePairs.length
      for (let index = 0; index < items.length; index++) {
        const row = items[index]
        const rowNumber = isRecord(row) && Number.isInteger(row.rowNumber) ? Number(row.rowNumber) : index + 1
        let input
        try {
          if (!isRecord(row)) throw createError({ statusCode: 400, statusMessage: 'Baris CSV tidak valid.' })
          input = validateKataBakuPairInput({
            standardWord: row.standardWord,
            wordForms: row.wordForms,
            definition: row.definition,
            exampleUsage: row.exampleUsage,
            kbbiReference: row.kbbiReference,
            reviewNote: row.reviewNote,
            sourceNote: 'Diimpor dari CSV pengguna; referensi dan klasifikasi belum diverifikasi.',
            reviewStatus: 'review_required',
          })
        } catch (error) {
          if (error && typeof error === 'object' && 'statusCode' in error && error.statusCode === 400) {
            errors.push({
              rowNumber,
              status: 'invalid',
              reason: 'statusMessage' in error && typeof error.statusMessage === 'string'
                ? error.statusMessage
                : 'Baris CSV tidak valid.',
            })
            continue
          }
          throw error
        }

        const conflict = findKataBakuPairConflict(input, knownPairs)
        if (conflict) {
          errors.push({
            rowNumber,
            status: 'duplicate',
            reason: `Beririsan dengan pasangan "${conflict.standardWord}".`,
          })
          continue
        }
        if (isRecord(row) && row.include === false) {
          skippedExcluded++
          continue
        }

        const placement = nextKataBakuPlacement(knownPairs)
        const now = new Date()
        const [saved] = await tx.insert(kataBakuPairs).values({
          pairId: randomUUID(),
          ...placement,
          ...input,
          createdAt: now,
          updatedAt: now,
        }).returning({
          pairId: kataBakuPairs.pairId,
          standardWord: kataBakuPairs.standardWord,
          wordForms: kataBakuPairs.wordForms,
          groupNumber: kataBakuPairs.groupNumber,
          sortOrder: kataBakuPairs.sortOrder,
        })
        if (!saved) throw createError({ statusCode: 500, statusMessage: 'Baris CSV gagal disimpan.' })
        knownPairs.push(saved)
        imported++
        needsReview++
      }

      return {
        totalProcessed: items.length,
        imported,
        skippedDuplicates: errors.filter(item => item.status === 'duplicate').length,
        invalidRows: errors.filter(item => item.status === 'invalid').length,
        skippedExcluded,
        needsReview,
        errors,
        totalPairs: initialCount + imported,
      }
    })
  } catch (error) {
    if (error && typeof error === 'object' && 'code' in error && error.code === '23505') {
      throw createError({ statusCode: 409, statusMessage: 'Data berubah saat impor. Muat ulang Daftar Kata lalu periksa duplikat.' })
    }
    throw error
  }
})
