import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  getAtomDescendantIds,
  getKnowledgeGraphBreadcrumb,
  getKnowledgeGraphChildren,
  KNOWLEDGE_GRAPH_NODES,
  KNOWLEDGE_GRAPH_SOURCE_NODES,
  LEGACY_KNOWLEDGE_GRAPH_NODES,
  validateKnowledgeGraph,
  validateKnowledgeGraphSource,
} from '../app/data/knowledgeGraph.js'

const source = JSON.parse(readFileSync('docs/nodes_update.json', 'utf8')) as Array<{
  id: string
  parent_id: string | null
  level: number
  is_atom: boolean
  title: string
  description: string
}>
const validation = validateKnowledgeGraphSource(source)

assert.deepEqual(validateKnowledgeGraph(), [])
assert.deepEqual(validation.errors, [])
assert.deepEqual(validation.warnings, [])
assert.equal(source.length, 269)
assert.equal(KNOWLEDGE_GRAPH_SOURCE_NODES.length, source.length)
assert.equal(validation.totalNodes, 269)
assert.equal(validation.atomNodes, 181)
assert.equal(validation.nonAtomNodes, 88)
assert.equal(validation.rootIds.length, 8)
assert.equal(new Set(source.map(node => node.id)).size, source.length)
assert.deepEqual(KNOWLEDGE_GRAPH_SOURCE_NODES, source)
assert.equal(KNOWLEDGE_GRAPH_NODES.length, source.length)

const sourceById = new Map(source.map(node => [node.id, node]))
for (const node of source) {
  if (!node.parent_id) {
    assert.equal(node.level, 1, `${node.id} root level`)
    continue
  }
  const parent = sourceById.get(node.parent_id)
  assert.ok(parent, `${node.id} references an existing parent`)
  assert.equal(node.level, parent.level + 1, `${node.id} depth follows parent`)
  assert.ok(KNOWLEDGE_GRAPH_NODES.some(mapped => mapped.id === node.id && mapped.is_atom === node.is_atom))
}

for (const atom of source.filter(node => node.is_atom)) {
  assert.deepEqual(getAtomDescendantIds(atom.id), [])
  assert.equal(getKnowledgeGraphChildren(atom.id).length, 0)
  const breadcrumb = getKnowledgeGraphBreadcrumb(atom.id)
  assert.equal(breadcrumb.at(-1)?.id, atom.id)
  assert.deepEqual(
    breadcrumb.slice(0, -1).map(node => node.id),
    getExpectedAncestorIds(atom, sourceById),
  )
}

const root = source.find(node => node.parent_id === null)
assert.ok(root)
assert.equal(getKnowledgeGraphChildren(root.id).length > 0, true)
assert.equal(
  getAtomDescendantIds(root.id).length,
  source.filter(node => node.is_atom && isDescendant(node, root.id, sourceById)).length,
)

const oldIds = new Set(LEGACY_KNOWLEDGE_GRAPH_NODES.map(node => node.id))
const currentIds = new Set(source.map(node => node.id))
assert.equal(LEGACY_KNOWLEDGE_GRAPH_NODES.length, 74)
assert.equal([...oldIds].filter(id => !currentIds.has(id)).length, 54)

const atomOutsideLevelFour = validateKnowledgeGraphSource([
  { id: 'root', parent_id: null, level: 1, is_atom: false, title: 'Root', description: 'Category' },
  { id: 'atom-level-two', parent_id: 'root', level: 2, is_atom: true, title: 'Atom', description: 'Learning unit' },
])
assert.deepEqual(atomOutsideLevelFour.errors, [])
assert.equal(atomOutsideLevelFour.atomNodes, 1)

const nonAtomLeaf = validateKnowledgeGraphSource([
  { id: 'root', parent_id: null, level: 1, is_atom: false, title: 'Root', description: 'Category' },
  { id: 'deep-non-atom', parent_id: 'root', level: 2, is_atom: false, title: 'Deep', description: 'Still a category' },
])
assert.deepEqual(nonAtomLeaf.errors, [])
assert.deepEqual(nonAtomLeaf.warnings, ['Non-atom node has no children: deep-non-atom'])

const invalidCycle = validateKnowledgeGraphSource([
  { id: 'cycle-a', parent_id: 'cycle-b', level: 2, is_atom: false, title: 'A', description: 'A' },
  { id: 'cycle-b', parent_id: 'cycle-a', level: 2, is_atom: false, title: 'B', description: 'B' },
])
assert.ok(invalidCycle.errors.some(error => error.includes('Parent cycle')))

console.log(`Knowledge Graph validated: ${source.length} source nodes (${validation.atomNodes} atom, ${validation.nonAtomNodes} non-atom), ${validation.rootIds.length} roots.`)
console.log(`Legacy compatibility: ${LEGACY_KNOWLEDGE_GRAPH_NODES.length} old nodes retained for history labels; ${[...oldIds].filter(id => !currentIds.has(id)).length} IDs are absent from the new source.`)

function getExpectedAncestorIds(
  node: { parent_id: string | null },
  byId: Map<string, { id: string; parent_id: string | null }>,
) {
  const ancestors: string[] = []
  let parentId = node.parent_id
  while (parentId) {
    const parent = byId.get(parentId)
    assert.ok(parent)
    ancestors.unshift(parent.id)
    parentId = parent.parent_id
  }
  return ancestors
}

function isDescendant(
  node: { parent_id: string | null },
  ancestorId: string,
  byId: Map<string, { id: string; parent_id: string | null }>,
) {
  let parentId = node.parent_id
  while (parentId) {
    if (parentId === ancestorId) return true
    parentId = byId.get(parentId)?.parent_id || null
  }
  return false
}
