import edgeDataset from '../../docs/edges.json'
import nodeDataset from '../../docs/nodes.json'

export type ExamScope = 'official' | 'observed' | 'foundational' | 'enrichment'
export type KnowledgeNodeType = 'root' | 'category' | 'domain' | 'topic' | 'subtopic' | 'concept'
export type KnowledgeRelationshipType = 'contains' | 'prerequisite_of' | 'applied_in' | 'related_to'

export interface KnowledgeGraphNode {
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

export interface KnowledgeGraphEdge {
  id: string
  source_id: string
  target_id: string
  relationship_type: KnowledgeRelationshipType
  description: string
  evidence_status: string
}

export const KNOWLEDGE_GRAPH_NODES = nodeDataset as KnowledgeGraphNode[]
export const KNOWLEDGE_GRAPH_EDGES = edgeDataset as KnowledgeGraphEdge[]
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

export function getKnowledgeGraphChildren(parentId: string): KnowledgeGraphNode[] {
  return childrenByParentId.get(parentId) || []
}

export function validateKnowledgeGraph(
  nodes: readonly KnowledgeGraphNode[] = KNOWLEDGE_GRAPH_NODES,
  edges: readonly KnowledgeGraphEdge[] = KNOWLEDGE_GRAPH_EDGES,
): string[] {
  const errors: string[] = []
  const byId = new Map<string, KnowledgeGraphNode>()
  const slugs = new Set<string>()
  const edgeIds = new Set<string>()
  const prerequisitesByNode = new Map<string, string[]>()

  for (const node of nodes) {
    if (byId.has(node.id)) errors.push(`Duplicate node ID: ${node.id}`)
    byId.set(node.id, node)
    if (slugs.has(node.slug)) errors.push(`Duplicate node slug: ${node.slug}`)
    slugs.add(node.slug)
    if (!Number.isInteger(node.level) || node.level < 1) {
      errors.push(`Invalid hierarchy level for ${node.id}: ${node.level}`)
    }
    if (!['official', 'observed', 'foundational', 'enrichment'].includes(node.exam_scope)) {
      errors.push(`Invalid exam scope for ${node.id}: ${node.exam_scope}`)
    }
  }

  for (const node of nodes) {
    if (!node.parent_id) continue
    const parent = byId.get(node.parent_id)
    if (!parent) {
      errors.push(`Missing parent ${node.parent_id} for ${node.id}`)
      continue
    }
    if (parent.level >= node.level) {
      errors.push(`Parent level must be lower than child level: ${parent.id} -> ${node.id}`)
    }
  }

  const visiting = new Set<string>()
  const visited = new Set<string>()
  const visit = (node: KnowledgeGraphNode) => {
    if (visiting.has(node.id)) {
      errors.push(`Parent cycle at ${node.id}`)
      return
    }
    if (visited.has(node.id)) return
    visiting.add(node.id)
    const parent = node.parent_id ? byId.get(node.parent_id) : undefined
    if (parent) visit(parent)
    visiting.delete(node.id)
    visited.add(node.id)
  }
  nodes.forEach(visit)

  for (const edge of edges) {
    if (edgeIds.has(edge.id)) errors.push(`Duplicate edge ID: ${edge.id}`)
    edgeIds.add(edge.id)
    if (!byId.has(edge.source_id)) errors.push(`Missing edge source ${edge.source_id} for ${edge.id}`)
    if (!byId.has(edge.target_id)) errors.push(`Missing edge target ${edge.target_id} for ${edge.id}`)
    if (edge.relationship_type === 'prerequisite_of') {
      const targets = prerequisitesByNode.get(edge.source_id) || []
      targets.push(edge.target_id)
      prerequisitesByNode.set(edge.source_id, targets)
    }
    if (!['contains', 'prerequisite_of', 'applied_in', 'related_to'].includes(edge.relationship_type)) {
      errors.push(`Invalid relationship type for ${edge.id}: ${edge.relationship_type}`)
    }
  }

  const activePrerequisites = new Set<string>()
  const visitedPrerequisites = new Set<string>()
  const visitPrerequisites = (id: string) => {
    if (activePrerequisites.has(id)) {
      errors.push(`Prerequisite cycle at ${id}`)
      return
    }
    if (visitedPrerequisites.has(id)) return
    activePrerequisites.add(id)
    for (const targetId of prerequisitesByNode.get(id) || []) {
      visitPrerequisites(targetId)
    }
    activePrerequisites.delete(id)
    visitedPrerequisites.add(id)
  }
  for (const node of nodes) visitPrerequisites(node.id)

  const roots = nodes.filter(node => node.node_type === 'root')
  if (roots.length !== 1) errors.push(`Expected one root node; found ${roots.length}`)
  else {
    const rootChildren = nodes.filter(node => node.parent_id === roots[0]!.id)
    if (rootChildren.length !== 8) errors.push(`Expected eight primary categories; found ${rootChildren.length}`)
    if (rootChildren.filter(node => node.exam_scope === 'foundational').length !== 1) {
      errors.push('Expected one foundational primary category')
    }
  }

  return errors
}

const validationErrors = validateKnowledgeGraph()
if (validationErrors.length) {
  throw new Error(`Invalid Knowledge Graph dataset:\n${validationErrors.join('\n')}`)
}
