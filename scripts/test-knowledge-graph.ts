import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import {
  getKnowledgeGraphChildren,
  KNOWLEDGE_GRAPH_EDGES,
  KNOWLEDGE_GRAPH_NODE_BY_ID,
  KNOWLEDGE_GRAPH_NODES,
  validateKnowledgeGraph,
} from '../app/data/knowledgeGraph.js'

const expectedCategories = [
  'Fundamental',
  'Penalaran Umum',
  'Pengetahuan dan Pemahaman Umum',
  'Pemahaman Bacaan dan Menulis',
  'Pengetahuan Kuantitatif',
  'Literasi dalam Bahasa Indonesia',
  'Literasi dalam Bahasa Inggris',
  'Penalaran Matematika',
]

assert.equal(KNOWLEDGE_GRAPH_NODES.length, 74)
assert.equal(KNOWLEDGE_GRAPH_EDGES.length, 32)
assert.deepEqual(validateKnowledgeGraph(), [])
assert.equal(new Set(KNOWLEDGE_GRAPH_NODES.map(node => node.id)).size, 74)
assert.equal(new Set(KNOWLEDGE_GRAPH_NODES.map(node => node.slug)).size, 74)

const root = KNOWLEDGE_GRAPH_NODES.find(node => node.node_type === 'root')
assert.ok(root)
assert.equal(root.id, 'ichigo-root')
assert.deepEqual(
  getKnowledgeGraphChildren(root.id).map(node => node.name),
  expectedCategories,
)

const relationCounts = Object.fromEntries(
  ['contains', 'prerequisite_of', 'applied_in', 'related_to'].map(type => [
    type,
    KNOWLEDGE_GRAPH_EDGES.filter(edge => edge.relationship_type === type).length,
  ]),
)
assert.deepEqual(relationCounts, {
  contains: 8,
  prerequisite_of: 16,
  applied_in: 6,
  related_to: 2,
})

const levelAnomaly = KNOWLEDGE_GRAPH_NODE_BY_ID.get('pu-ind-gen-02-a')
assert.ok(levelAnomaly)
assert.equal(levelAnomaly.level, 6)
assert.equal(levelAnomaly.parent_id, 'pu-ind-gen')
assert.equal(KNOWLEDGE_GRAPH_NODE_BY_ID.get(levelAnomaly.parent_id)?.level, 4)

const taxonomy = readFileSync('docs/taxonomy.md', 'utf8')
const taxonomyIds = new Set(
  [...taxonomy.matchAll(/`([A-Z]{2,4}(?:-[A-Z0-9]+)+)`/g)]
    .map(match => match[1]!.toLowerCase()),
)
const datasetIds = new Set(KNOWLEDGE_GRAPH_NODES.map(node => node.id.toLowerCase()))
const matchingIds = [...taxonomyIds].filter(id => datasetIds.has(id))
const missingIds = [...taxonomyIds].filter(id => !datasetIds.has(id))
const datasetOnlyIds = [...datasetIds].filter(id => !taxonomyIds.has(id))
assert.equal(taxonomyIds.size, 334)
assert.equal(matchingIds.length, 65)
assert.equal(missingIds.length, 269)
assert.equal(datasetOnlyIds.length, 9)

const coverageReport = readFileSync('docs/coverage_report.md', 'utf8')
assert.match(coverageReport, /ID cocok pada `nodes\.json` \| 65/)
assert.match(coverageReport, /ID taksonomi yang belum tersedia di dataset node \| 269/)
assert.match(coverageReport, /Node JSON yang tidak tercantum sebagai ID eksplisit taksonomi \| 9/)
assert.match(coverageReport, /pu-ind-gen-02-a/)

console.log('Knowledge Graph dataset validated: 74 nodes, 32 edges, 8 primary categories.')
console.log('Taxonomy audit: 65 matching IDs, 269 missing in JSON, 9 JSON-only nodes.')
