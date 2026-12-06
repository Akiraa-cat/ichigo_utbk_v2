import edgeDataset from '../../docs/edges.json'
import legacyNodeDataset from '../../docs/nodes.json'
import nodeDataset from '../../docs/nodes_update.json'

export type ExamScope = 'official' | 'observed' | 'foundational' | 'enrichment'
export type KnowledgeNodeType = 'root' | 'category' | 'domain' | 'topic' | 'subtopic' | 'concept'
export type KnowledgeRelationshipType = 'contains' | 'prerequisite_of' | 'applied_in' | 'related_to'

export interface KnowledgeGraphSourceNode {
  id: string
  parent_id: string | null
  level: number
  is_atom: boolean
  title: string
  description: string
}

export interface KnowledgeGraphNode extends KnowledgeGraphSourceNode {
  name: string
  slug: string
  category: string
  node_type: KnowledgeNodeType
  source_references: string[]
  verification_status: string
}

export interface KnowledgeGraphEdge {
  id: string
  source_id: string
  target_id: string
  relationship_type: KnowledgeRelationshipType
  description: string
  evidence_status: string
}

interface LegacyKnowledgeGraphNode {
  id: string
  name: string
  slug: string
  description: string
  level: number
  category: string
  node_type: KnowledgeNodeType
  exam_scope: ExamScope
  parent_id: string | null
  source_references: string[]
  verification_status: string
}

export const KNOWLEDGE_GRAPH_SOURCE_NODES = nodeDataset as KnowledgeGraphSourceNode[]
export const LEGACY_KNOWLEDGE_GRAPH_NODES = legacyNodeDataset as LegacyKnowledgeGraphNode[]
export const LEGACY_KNOWLEDGE_GRAPH_EDGES = edgeDataset as KnowledgeGraphEdge[]
export const LEGACY_KNOWLEDGE_GRAPH_NODE_BY_ID = new Map(
  LEGACY_KNOWLEDGE_GRAPH_NODES.map(node => [node.id, node]),
)

const sourceById = new Map(KNOWLEDGE_GRAPH_SOURCE_NODES.map(node => [node.id, node]))
const parentIdById = new Map<string, string | null>()
for (const node of KNOWLEDGE_GRAPH_SOURCE_NODES) {
  parentIdById.set(node.id, node.parent_id)
}

function getRoot(source: KnowledgeGraphSourceNode): KnowledgeGraphSourceNode {
  let current = source
  const visited = new Set<string>([source.id])
  while (current.parent_id) {
    if (visited.has(current.parent_id)) {
      throw new Error(`Parent cycle in Knowledge Graph at ${current.parent_id}`)
    }
    visited.add(current.parent_id)
    const parent = sourceById.get(current.parent_id)
    if (!parent) break
    current = parent
  }
  return current
}

export const KNOWLEDGE_GRAPH_NODES: KnowledgeGraphNode[] = KNOWLEDGE_GRAPH_SOURCE_NODES.map((source) => {
  const root = getRoot(source)
  const nodeType: KnowledgeNodeType = source.is_atom
    ? 'concept'
    : source.parent_id === null
      ? 'category'
      : source.level === 2
        ? 'domain'
        : source.level === 3
          ? 'topic'
          : 'subtopic'
  return {
    ...source,
    name: source.title,
    slug: source.id,
    category: root.title,
    node_type: nodeType,
    source_references: [],
    verification_status: 'source-of-truth',
  }
})

export const KNOWLEDGE_GRAPH_NODE_BY_ID = new Map(
  KNOWLEDGE_GRAPH_NODES.map(node => [node.id, node]),
)

const childrenByParentId = new Map<string, KnowledgeGraphNode[]>()
for (const node of KNOWLEDGE_GRAPH_NODES) {
  if (!node.parent_id) continue
  const children = childrenByParentId.get(node.parent_id) || []
  children.push(node)
  childrenByParentId.set(node.parent_id, children)
}

export const KNOWLEDGE_GRAPH_EDGES: KnowledgeGraphEdge[] = KNOWLEDGE_GRAPH_NODES
  .filter(node => node.parent_id)
  .map(node => ({
    id: `contains:${node.parent_id}:${node.id}`,
    source_id: node.parent_id!,
    target_id: node.id,
    relationship_type: 'contains',
    description: '',
    evidence_status: 'source-of-truth',
  }))

export function getKnowledgeGraphChildren(parentId: string): KnowledgeGraphNode[] {
  return childrenByParentId.get(parentId) || []
}

export function getKnowledgeGraphParentContext(nodeId: string): KnowledgeGraphNode[] {
  const context: KnowledgeGraphNode[] = []
  const visited = new Set<string>([nodeId])
  let parentId = parentIdById.get(nodeId)
  while (parentId) {
    if (visited.has(parentId)) return []
    visited.add(parentId)
    const parent = KNOWLEDGE_GRAPH_NODE_BY_ID.get(parentId)
    if (!parent) return []
    context.unshift(parent)
    parentId = parent.parent_id
  }
  return context
}

export function getKnowledgeGraphBreadcrumb(nodeId: string): KnowledgeGraphNode[] {
  const node = KNOWLEDGE_GRAPH_NODE_BY_ID.get(nodeId)
  return node ? [...getKnowledgeGraphParentContext(nodeId), node] : []
}

export function getAtomDescendantIds(nodeId: string): string[] {
  const result: string[] = []
  const pending = [...getKnowledgeGraphChildren(nodeId)]
  while (pending.length) {
    const node = pending.pop()
    if (!node) continue
    if (node.is_atom) result.push(node.id)
    else pending.push(...getKnowledgeGraphChildren(node.id))
  }
  return result
}

export interface KnowledgeGraphValidation {
  errors: string[]
  warnings: string[]
  totalNodes: number
  atomNodes: number
  nonAtomNodes: number
  rootIds: string[]
}

export function validateKnowledgeGraphSource(
  input: unknown = KNOWLEDGE_GRAPH_SOURCE_NODES,
): KnowledgeGraphValidation {
  const errors: string[] = []
  const warnings: string[] = []
  if (!Array.isArray(input)) {
    return {
      errors: ['Knowledge Graph source harus berupa array.'],
      warnings,
      totalNodes: 0,
      atomNodes: 0,
      nonAtomNodes: 0,
      rootIds: [],
    }
  }
  const rawNodes = input as unknown[]
  const nodes = rawNodes.filter((value): value is KnowledgeGraphSourceNode => {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      errors.push('Node harus berupa object.')
      return false
    }
    if (typeof (value as Record<string, unknown>).id !== 'string') {
      errors.push('Setiap node harus memiliki ID string.')
      return false
    }
    return true
  })
  if (nodes.length !== rawNodes.length) {
    return {
      errors,
      warnings,
      totalNodes: rawNodes.length,
      atomNodes: 0,
      nonAtomNodes: 0,
      rootIds: [],
    }
  }
  const byId = new Map<string, KnowledgeGraphSourceNode>()
  const duplicateIds = new Set<string>()
  for (const node of nodes) {
    if (byId.has(node.id)) duplicateIds.add(node.id)
    byId.set(node.id, node)
    if (typeof node.id !== 'string' || !node.id.trim()) errors.push('Node ID kosong atau bukan string.')
    if (typeof node.is_atom !== 'boolean') errors.push(`is_atom bukan boolean pada ${node.id}.`)
    if (!Number.isInteger(node.level) || node.level < 1) errors.push(`Level tidak valid pada ${node.id}.`)
    if (typeof node.title !== 'string' || !node.title.trim()) errors.push(`Title kosong pada ${node.id}.`)
    if (typeof node.description !== 'string' || !node.description.trim()) errors.push(`Description kosong pada ${node.id}.`)
    if (node.parent_id !== null && typeof node.parent_id !== 'string') {
      errors.push(`parent_id tidak valid pada ${node.id}.`)
    }
  }
  for (const id of duplicateIds) errors.push(`Duplicate node ID: ${id}`)

  const children = new Map<string, KnowledgeGraphSourceNode[]>()
  const roots: KnowledgeGraphSourceNode[] = []
  for (const node of nodes) {
    if (node.parent_id === null || node.parent_id === '') {
      roots.push(node)
      continue
    }
    const parent = byId.get(node.parent_id)
    if (!parent) {
      errors.push(`Missing parent ${node.parent_id} for ${node.id}`)
      continue
    }
    const siblings = children.get(node.parent_id) || []
    siblings.push(node)
    children.set(node.parent_id, siblings)
  }

  const depthCache = new Map<string, number>()
  const findDepth = (node: KnowledgeGraphSourceNode, visiting = new Set<string>()): number | null => {
    const cached = depthCache.get(node.id)
    if (cached !== undefined) return cached
    if (visiting.has(node.id)) {
      errors.push(`Parent cycle at ${node.id}`)
      return null
    }
    if (node.parent_id === null || node.parent_id === '') {
      depthCache.set(node.id, 1)
      return 1
    }
    const parent = byId.get(node.parent_id)
    if (!parent) return null
    visiting.add(node.id)
    const parentDepth = findDepth(parent, visiting)
    visiting.delete(node.id)
    if (parentDepth === null) return null
    const depth = parentDepth + 1
    depthCache.set(node.id, depth)
    if (node.level !== depth) errors.push(`Level mismatch for ${node.id}: declared ${node.level}, hierarchy depth ${depth}.`)
    return depth
  }
  for (const node of nodes) findDepth(node)

  for (const node of nodes) {
    const nodeChildren = children.get(node.id) || []
    if (node.is_atom && nodeChildren.length) warnings.push(`Atom node has children: ${node.id}`)
    if (!node.is_atom && !nodeChildren.length) warnings.push(`Non-atom node has no children: ${node.id}`)
  }

  return {
    errors,
    warnings,
    totalNodes: nodes.length,
    atomNodes: nodes.filter(node => node.is_atom === true).length,
    nonAtomNodes: nodes.filter(node => node.is_atom === false).length,
    rootIds: roots.map(node => node.id),
  }
}

export function validateKnowledgeGraph(): string[] {
  const report = validateKnowledgeGraphSource()
  const errors = [...report.errors]
  const edgeIds = new Set<string>()
  for (const edge of KNOWLEDGE_GRAPH_EDGES) {
    if (edgeIds.has(edge.id)) errors.push(`Duplicate edge ID: ${edge.id}`)
    edgeIds.add(edge.id)
    if (!KNOWLEDGE_GRAPH_NODE_BY_ID.has(edge.source_id)) errors.push(`Missing edge source ${edge.source_id} for ${edge.id}`)
    if (!KNOWLEDGE_GRAPH_NODE_BY_ID.has(edge.target_id)) errors.push(`Missing edge target ${edge.target_id} for ${edge.id}`)
  }
  return errors
}

const validationReport = validateKnowledgeGraphSource()
if (validationReport.errors.length) {
  throw new Error(`Invalid Knowledge Graph dataset:\n${validationReport.errors.join('\n')}`)
}
