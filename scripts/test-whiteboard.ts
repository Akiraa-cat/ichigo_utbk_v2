import assert from 'node:assert/strict'
import { reactive } from 'vue'
import {
  createWhiteboardId,
  createWhiteboardShapePaths,
  eraseWhiteboardStrokes,
  findWhiteboardObjectAtPoint,
  type WhiteboardStroke,
} from '../app/utils/whiteboard'
import {
  createWhiteboardBoardSnapshot,
  elementsToStrokes,
  strokesToElements,
  getUniqueWhiteboardName,
  type WhiteboardBoardRecord,
} from '../app/utils/whiteboardStore'

const strokes: WhiteboardStroke[] = [
  { id: 1, color: '#171717', width: 4, points: [{ x: 0, y: 0 }, { x: 100, y: 0 }] },
  { id: 2, color: '#d9363e', width: 4, points: [{ x: 50, y: 50 }, { x: 70, y: 70 }] },
  { id: 3, color: '#2563eb', width: 4, points: [{ x: 20, y: 10 }] },
]

const erased = eraseWhiteboardStrokes(strokes, { x: 40, y: 2 }, 3, 1)
assert.deepEqual(erased.map(stroke => stroke.id), [2, 3])
assert.equal(strokes.length, 3, 'eraser must not mutate the existing stroke history')

const zoomedErase = eraseWhiteboardStrokes(strokes, { x: 20, y: 10 }, 4, 2)
assert.deepEqual(zoomedErase.map(stroke => stroke.id), [1, 2])

const whiteboardId = createWhiteboardId(values => {
  values.fill(0)
  return values
})
assert.match(whiteboardId, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/)

const rectangle = createWhiteboardShapePaths('rectangle', { x: 10, y: 20 }, { x: 110, y: 70 })
assert.equal(rectangle[0]?.length, 5, 'rectangle path should close')
const equilateral = createWhiteboardShapePaths('triangle-equilateral', { x: 0, y: 0 }, { x: 100, y: 100 })[0]!
const sides = equilateral.slice(0, 3).map((point, index) => {
  const next = equilateral[index + 1]!
  return Math.hypot(next.x - point.x, next.y - point.y)
})
assert.ok(Math.max(...sides) - Math.min(...sides) < 0.001, 'equilateral triangle sides should be equal')
assert.equal(createWhiteboardShapePaths('cube', { x: 0, y: 0 }, { x: 100, y: 100 }).length, 12)

const groupedShape: WhiteboardStroke[] = [
  { id: 8, color: '#171717', width: 3, points: [{ x: 10, y: 10 }, { x: 30, y: 10 }], linear: true, objectId: 'shape-1' },
  { id: 9, color: '#171717', width: 3, points: [{ x: 30, y: 10 }, { x: 30, y: 30 }], linear: true, objectId: 'shape-1' },
]
assert.equal(findWhiteboardObjectAtPoint(groupedShape, { x: 20, y: 10 }, 2), 'shape-1')
assert.equal(findWhiteboardObjectAtPoint(groupedShape, { x: 40, y: 40 }, 2), null)
assert.deepEqual(elementsToStrokes(strokesToElements(groupedShape)), groupedShape, 'shape group metadata should survive document conversion')

const reactiveBoard = reactive<WhiteboardBoardRecord>({
  id: 'board-1',
  userId: 'user-1',
  name: 'Papan',
  document: {
    version: 1,
    elements: [{ type: 'stroke', id: 1, color: '#171717', width: 3, points: [{ x: 1, y: 2 }], linear: true, objectId: 'shape-1' }],
    view: { x: 0, y: 0, k: 1 },
    settings: { color: '#171717', penSize: 3, eraserSize: 20 },
  },
  thumbnail: null,
  createdAt: 1,
  updatedAt: 1,
})
const snapshot = createWhiteboardBoardSnapshot(reactiveBoard)
assert.doesNotThrow(() => structuredClone(snapshot), 'IndexedDB snapshot should not contain Vue proxies')
assert.equal(snapshot.document.elements[0]?.type === 'stroke' ? snapshot.document.elements[0].objectId : null, 'shape-1')

const existingBoardNames = [{ id: 'existing', name: 'Materi' }, { id: 'existing-2', name: 'Materi (1)' }]
assert.equal(getUniqueWhiteboardName('Materi', existingBoardNames), 'Materi (2)')
assert.equal(getUniqueWhiteboardName('materi', existingBoardNames, 'existing'), 'materi')

console.log('Whiteboard id generation, geometry, object hit testing, metadata persistence, eraser behavior, and snapshot cloning passed.')
