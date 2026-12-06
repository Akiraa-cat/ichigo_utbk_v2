import { createError } from 'h3'
import { eq } from 'drizzle-orm'
import { getDatabase } from '../db'
import { knowledgeGraphNodes } from '../db/schema'

export interface AtomNodeContext {
  node_id: string
  node_title: string
  node_description: string
  parent_context: Array<{ node_id: string; title: string; description: string }>
  is_atom: true
}

export async function getAtomNodeContext(nodeId: string): Promise<AtomNodeContext> {
  const db = getDatabase()
  const [node] = await db.select().from(knowledgeGraphNodes).where(eq(knowledgeGraphNodes.nodeId, nodeId)).limit(1)
  if (!node || !node.isCurrentSource) {
    throw createError({ statusCode: 404, statusMessage: 'Node Knowledge Graph tidak ditemukan.' })
  }
  if (node.isAtom !== true) {
    throw createError({ statusCode: 400, statusMessage: 'Pilih node atom untuk membuat soal Concept Checkpoint.' })
  }
  if (!node.title.trim() || !node.description.trim()) {
    throw createError({ statusCode: 422, statusMessage: 'Node atom belum memiliki title dan description yang valid.' })
  }

  const parentContext: AtomNodeContext['parent_context'] = []
  const visited = new Set([node.nodeId])
  let parentId = node.parentId
  while (parentId) {
    if (visited.has(parentId) || parentContext.length >= 32) {
      throw createError({ statusCode: 500, statusMessage: 'Hierarki Knowledge Graph tidak valid.' })
    }
    visited.add(parentId)
    const [parent] = await db.select({
      nodeId: knowledgeGraphNodes.nodeId,
      parentId: knowledgeGraphNodes.parentId,
      title: knowledgeGraphNodes.title,
      description: knowledgeGraphNodes.description,
      isCurrentSource: knowledgeGraphNodes.isCurrentSource,
    }).from(knowledgeGraphNodes).where(eq(knowledgeGraphNodes.nodeId, parentId)).limit(1)
    if (!parent || !parent.isCurrentSource) {
      throw createError({ statusCode: 500, statusMessage: 'Parent node Knowledge Graph tidak ditemukan.' })
    }
    parentContext.unshift({
      node_id: parent.nodeId,
      title: parent.title,
      description: parent.description,
    })
    parentId = parent.parentId
  }

  return {
    node_id: node.nodeId,
    node_title: node.title,
    node_description: node.description,
    parent_context: parentContext,
    is_atom: true,
  }
}
