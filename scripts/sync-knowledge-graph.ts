import 'dotenv/config'
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { eq } from 'drizzle-orm'
import { validateKnowledgeGraphSource, type KnowledgeGraphSourceNode } from '../app/data/knowledgeGraph'
import { closeDatabase, getDatabase } from '../server/db'
import { knowledgeGraphNodes } from '../server/db/schema'

async function main() {
  const sourcePath = resolve(process.cwd(), 'docs', 'nodes_update.json')
  const sourceData: unknown = JSON.parse(await readFile(sourcePath, 'utf8'))
  const validation = validateKnowledgeGraphSource(sourceData)
  if (validation.errors.length) {
    throw new Error(`Knowledge Graph source validation failed:\n${validation.errors.join('\n')}`)
  }
  const sourceNodes = sourceData as KnowledgeGraphSourceNode[]
  const db = getDatabase()

  try {
    const result = await db.transaction(async (tx) => {
      const existingNodes = await tx.select().from(knowledgeGraphNodes)
      const existingById = new Map(existingNodes.map(node => [node.nodeId, node]))
      const sourceIds = new Set(sourceNodes.map(node => node.id))
      let created = 0
      let updated = 0
      let unchanged = 0
      const now = new Date()

      await tx.update(knowledgeGraphNodes).set({ isCurrentSource: false })
        .where(eq(knowledgeGraphNodes.isCurrentSource, true))

      for (const node of [...sourceNodes].sort((a, b) => a.level - b.level || a.id.localeCompare(b.id))) {
        const existing = existingById.get(node.id)
        const sameContent = existing
          && existing.parentId === node.parent_id
          && existing.level === node.level
          && existing.isAtom === node.is_atom
          && existing.title === node.title
          && existing.description === node.description
          && existing.isCurrentSource

        if (!existing) created++
        else if (sameContent) unchanged++
        else updated++

        await tx.insert(knowledgeGraphNodes).values({
          nodeId: node.id,
          parentId: node.parent_id,
          level: node.level,
          isAtom: node.is_atom,
          title: node.title,
          description: node.description,
          isCurrentSource: true,
          createdAt: existing?.createdAt || now,
          updatedAt: sameContent ? existing.updatedAt : now,
        }).onConflictDoUpdate({
          target: knowledgeGraphNodes.nodeId,
          set: {
            parentId: node.parent_id,
            level: node.level,
            isAtom: node.is_atom,
            title: node.title,
            description: node.description,
            isCurrentSource: true,
            updatedAt: sameContent ? existing.updatedAt : now,
          },
        })
      }

      const preservedAbsent = existingNodes
        .filter(node => node.isCurrentSource && !sourceIds.has(node.nodeId))
        .map(node => node.nodeId)

      return { created, updated, unchanged, preservedAbsent }
    })

    process.stdout.write([
      'Knowledge Graph Sync Report',
      `Total nodes in source       : ${validation.totalNodes}`,
      `Successfully processed     : ${validation.totalNodes}`,
      `Created                     : ${result.created}`,
      `Updated                     : ${result.updated}`,
      `Unchanged                   : ${result.unchanged}`,
      `Atom nodes                  : ${validation.atomNodes}`,
      `Non-atom nodes              : ${validation.nonAtomNodes}`,
      `Root nodes                  : ${validation.rootIds.length}`,
      `Validation warnings         : ${validation.warnings.length}`,
      `Validation errors           : ${validation.errors.length}`,
      `Previously synced IDs absent: ${result.preservedAbsent.length}`,
      ...validation.warnings.map(warning => `Warning: ${warning}`),
      ...(result.preservedAbsent.length
        ? [`Preserved IDs (not deleted): ${result.preservedAbsent.join(', ')}`]
        : []),
      '',
    ].join('\n'))
  } finally {
    await closeDatabase()
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Knowledge Graph synchronization failed.')
  process.exitCode = 1
})
