export interface WhiteboardPoint {
  x: number
  y: number
}

export interface WhiteboardStroke {
  id: number
  color: string
  width: number
  points: WhiteboardPoint[]
  linear?: boolean
  objectId?: string
}

export type WhiteboardShape =
  | 'square'
  | 'rectangle'
  | 'triangle-isosceles'
  | 'triangle-equilateral'
  | 'triangle-right'
  | 'circle'
  | 'cube'
  | 'cuboid'
  | 'cylinder'
  | 'cone'

export const WHITEBOARD_SHAPES: Array<{ id: WhiteboardShape; label: string; group: '2D' | '3D' }> = [
  { id: 'square', label: 'Persegi', group: '2D' },
  { id: 'rectangle', label: 'Persegi panjang', group: '2D' },
  { id: 'triangle-isosceles', label: 'Segitiga sama kaki', group: '2D' },
  { id: 'triangle-equilateral', label: 'Segitiga sama sisi', group: '2D' },
  { id: 'triangle-right', label: 'Segitiga siku-siku', group: '2D' },
  { id: 'circle', label: 'Lingkaran', group: '2D' },
  { id: 'cube', label: 'Kubus', group: '3D' },
  { id: 'cuboid', label: 'Balok', group: '3D' },
  { id: 'cylinder', label: 'Tabung', group: '3D' },
  { id: 'cone', label: 'Kerucut', group: '3D' },
]

export function createWhiteboardId(
  fillRandomValues: (values: Uint8Array) => Uint8Array = values => globalThis.crypto.getRandomValues(values),
): string {
  const bytes = fillRandomValues(new Uint8Array(16))
  bytes[6] = (bytes[6]! & 0x0f) | 0x40
  bytes[8] = (bytes[8]! & 0x3f) | 0x80
  const hex = Array.from(bytes, value => value.toString(16).padStart(2, '0')).join('')
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`
}

function closedPath(points: WhiteboardPoint[]): WhiteboardPoint[] {
  const first = points[0]
  return first ? [...points, first] : points
}

function ellipsePath(cx: number, cy: number, rx: number, ry: number, segments = 40): WhiteboardPoint[] {
  return Array.from({ length: segments + 1 }, (_, index) => {
    const angle = index / segments * Math.PI * 2
    return { x: cx + Math.cos(angle) * rx, y: cy + Math.sin(angle) * ry }
  })
}

export function createWhiteboardShapePaths(
  shape: WhiteboardShape,
  start: WhiteboardPoint,
  end: WhiteboardPoint,
): WhiteboardPoint[][] {
  const left = Math.min(start.x, end.x)
  const right = Math.max(start.x, end.x)
  const top = Math.min(start.y, end.y)
  const bottom = Math.max(start.y, end.y)
  const width = right - left
  const height = bottom - top
  if (width < 2 || height < 2) return []

  if (shape === 'square') {
    const side = Math.min(width, height)
    const x = left + (width - side) / 2
    const y = top + (height - side) / 2
    return [closedPath([{ x, y }, { x: x + side, y }, { x: x + side, y: y + side }, { x, y: y + side }])]
  }
  if (shape === 'rectangle') {
    return [closedPath([{ x: left, y: top }, { x: right, y: top }, { x: right, y: bottom }, { x: left, y: bottom }])]
  }
  if (shape === 'triangle-isosceles') {
    return [closedPath([{ x: (left + right) / 2, y: top }, { x: right, y: bottom }, { x: left, y: bottom }])]
  }
  if (shape === 'triangle-equilateral') {
    const side = Math.min(width, height * 2 / Math.sqrt(3))
    const triangleHeight = side * Math.sqrt(3) / 2
    const cx = (left + right) / 2
    const y = top + (height - triangleHeight) / 2
    return [closedPath([
      { x: cx, y },
      { x: cx + side / 2, y: y + triangleHeight },
      { x: cx - side / 2, y: y + triangleHeight },
    ])]
  }
  if (shape === 'triangle-right') {
    return [closedPath([{ x: left, y: top }, { x: left, y: bottom }, { x: right, y: bottom }])]
  }
  if (shape === 'circle') {
    const radius = Math.min(width, height) / 2
    return [ellipsePath((left + right) / 2, (top + bottom) / 2, radius, radius)]
  }
  if (shape === 'cube') {
    const side = Math.min(width, height) * 0.68
    const offset = side * 0.25
    const x = left + (width - side - offset) / 2
    const y = top + (height - side - offset) / 2
    const rear = [
      { x: x + offset, y },
      { x: x + offset + side, y },
      { x: x + offset + side, y: y + side },
      { x: x + offset, y: y + side },
    ]
    const front = [
      { x, y: y + offset },
      { x: x + side, y: y + offset },
      { x: x + side, y: y + offset + side },
      { x, y: y + offset + side },
    ]
    return [
      ...rear.map((point, index) => [point, rear[(index + 1) % rear.length]!]),
      ...front.map((point, index) => [point, front[(index + 1) % front.length]!]),
      ...front.map((point, index) => [point, rear[index]!]),
    ]
  }
  if (shape === 'cuboid') {
    const frontWidth = width * 0.68
    const frontHeight = height * 0.68
    const offsetX = width * 0.18
    const offsetY = height * 0.18
    const x = left + (width - frontWidth - offsetX) / 2
    const y = top + (height - frontHeight - offsetY) / 2
    const rear = [
      { x: x + offsetX, y },
      { x: x + offsetX + frontWidth, y },
      { x: x + offsetX + frontWidth, y: y + frontHeight },
      { x: x + offsetX, y: y + frontHeight },
    ]
    const front = [
      { x, y: y + offsetY },
      { x: x + frontWidth, y: y + offsetY },
      { x: x + frontWidth, y: y + offsetY + frontHeight },
      { x, y: y + offsetY + frontHeight },
    ]
    return [
      ...rear.map((point, index) => [point, rear[(index + 1) % rear.length]!]),
      ...front.map((point, index) => [point, front[(index + 1) % front.length]!]),
      ...front.map((point, index) => [point, rear[index]!]),
    ]
  }
  if (shape === 'cylinder') {
    const rx = width * 0.42
    const ry = Math.min(height * 0.14, width * 0.2)
    const cx = (left + right) / 2
    const topCenter = top + ry
    const bottomCenter = bottom - ry
    return [
      ellipsePath(cx, topCenter, rx, ry),
      ellipsePath(cx, bottomCenter, rx, ry),
      [{ x: cx - rx, y: topCenter }, { x: cx - rx, y: bottomCenter }],
      [{ x: cx + rx, y: topCenter }, { x: cx + rx, y: bottomCenter }],
    ]
  }

  const rx = width * 0.42
  const ry = Math.min(height * 0.14, width * 0.2)
  const cx = (left + right) / 2
  const baseCenter = bottom - ry
  return [
    ellipsePath(cx, baseCenter, rx, ry),
    [{ x: cx, y: top }, { x: cx - rx, y: baseCenter }],
    [{ x: cx, y: top }, { x: cx + rx, y: baseCenter }],
  ]
}

export function findWhiteboardObjectAtPoint(
  strokes: readonly WhiteboardStroke[],
  point: WhiteboardPoint,
  tolerance: number,
): string | null {
  for (let strokeIndex = strokes.length - 1; strokeIndex >= 0; strokeIndex--) {
    const stroke = strokes[strokeIndex]
    if (!stroke?.objectId || !stroke.points.length) continue
    const threshold = tolerance + stroke.width / 2
    if (stroke.points.length === 1 && distance(point, stroke.points[0]!) <= threshold) return stroke.objectId
    for (let index = 1; index < stroke.points.length; index++) {
      if (distanceToSegment(point, stroke.points[index - 1]!, stroke.points[index]!) <= threshold) {
        return stroke.objectId
      }
    }
  }
  return null
}

function distance(point: WhiteboardPoint, other: WhiteboardPoint) {
  return Math.hypot(point.x - other.x, point.y - other.y)
}

function distanceToSegment(point: WhiteboardPoint, start: WhiteboardPoint, end: WhiteboardPoint) {
  const dx = end.x - start.x
  const dy = end.y - start.y
  if (!dx && !dy) return distance(point, start)
  const projection = Math.max(0, Math.min(1, ((point.x - start.x) * dx + (point.y - start.y) * dy) / (dx * dx + dy * dy)))
  return Math.hypot(point.x - (start.x + projection * dx), point.y - (start.y + projection * dy))
}

export function eraseWhiteboardStrokes(
  strokes: readonly WhiteboardStroke[],
  point: WhiteboardPoint,
  eraserRadius: number,
  zoom: number,
): WhiteboardStroke[] {
  return strokes.filter((stroke) => {
    const threshold = eraserRadius + stroke.width / zoom / 2
    if (stroke.points.length === 1) return distance(point, stroke.points[0]!) > threshold
    for (let index = 1; index < stroke.points.length; index++) {
      if (distanceToSegment(point, stroke.points[index - 1]!, stroke.points[index]!) <= threshold) return false
    }
    return true
  })
}
