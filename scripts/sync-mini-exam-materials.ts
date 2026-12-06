import 'dotenv/config'
import { eq } from 'drizzle-orm'
import { closeDatabase, getDatabase } from '../server/db'
import { miniExamMaterials } from '../server/db/schema'
import { validateMiniExamSource } from '../server/utils/mini-exam'

function assertTestDatabaseUrl() {
  const connectionString = process.env.DATABASE_URL
  if (!connectionString) throw new Error('DATABASE_URL TEST belum dikonfigurasi.')
  const url = new URL(connectionString)
  const databaseName = decodeURIComponent(url.pathname.slice(1))
  if (!/test/i.test(databaseName)) {
    throw new Error('Sinkronisasi materi Mini Exam hanya diizinkan ke database TEST.')
  }
}

async function main() {
  assertTestDatabaseUrl()
  const materials = validateMiniExamSource()
  const db = getDatabase()

  try {
    const result = await db.transaction(async (tx) => {
      const currentRows = await tx.select().from(miniExamMaterials)
      const existingById = new Map(currentRows.map(row => [row.materialId, row]))
      const sourceIds = new Set(materials.map(material => material.id))
      const now = new Date()
      let created = 0
      let updated = 0
      let unchanged = 0

      for (const material of materials) {
        const existing = existingById.get(material.id)
        const sameContent = existing
          && existing.domain === material.domain
          && existing.subCategory === material.sub_category
          && existing.title === material.title
          && existing.tier === material.tier
          && existing.priority === material.priority
          && existing.targetQuestions === material.target_questions
          && existing.drillMix.fundamental === material.drill_mix.fundamental
          && existing.drillMix.intermediate === material.drill_mix.intermediate
          && existing.drillMix.advanced === material.drill_mix.advanced

        if (!existing) created++
        else if (sameContent) unchanged++
        else updated++
        const sourceVersion = existing
          ? sameContent ? existing.sourceVersion : existing.sourceVersion + 1
          : 1

        await tx.insert(miniExamMaterials).values({
          materialId: material.id,
          domain: material.domain,
          subCategory: material.sub_category,
          title: material.title,
          tier: material.tier,
          priority: material.priority,
          targetQuestions: material.target_questions,
          drillMix: material.drill_mix,
          isCurrentSource: true,
          sourceVersion,
          createdAt: existing?.createdAt || now,
          updatedAt: sameContent ? existing.updatedAt : now,
        }).onConflictDoUpdate({
          target: miniExamMaterials.materialId,
          set: {
            domain: material.domain,
            subCategory: material.sub_category,
            title: material.title,
            tier: material.tier,
            priority: material.priority,
            targetQuestions: material.target_questions,
            drillMix: material.drill_mix,
            isCurrentSource: true,
            sourceVersion,
            updatedAt: sameContent ? existing.updatedAt : now,
          },
        })
      }

      const absentRows = currentRows.filter(row => row.isCurrentSource && !sourceIds.has(row.materialId))
      for (const row of absentRows) {
        await tx.update(miniExamMaterials)
          .set({ isCurrentSource: false, updatedAt: now })
          .where(eq(miniExamMaterials.materialId, row.materialId))
      }

      return {
        created,
        updated,
        unchanged,
        absentPreserved: absentRows.length,
      }
    })

    console.log(JSON.stringify({
      sourceMaterials: materials.length,
      ...result,
    }))
  } finally {
    await closeDatabase()
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Mini Exam material synchronization failed.')
  process.exitCode = 1
})
