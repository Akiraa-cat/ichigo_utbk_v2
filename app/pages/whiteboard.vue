<script setup lang="ts">
import { ArrowLeft, Check, Eraser, Hand, LoaderCircle, Pencil, Plus, Redo2, Save, Smartphone, Trash2, Undo2, X, ZoomIn, ZoomOut } from '@lucide/vue'
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'
import { useApp } from '~/composables/useApp'
import { useAuthSession } from '~/composables/useAuthSession'
import { useLandscapeOrientation } from '~/composables/useLandscapeOrientation'
import {
  createWhiteboardId,
  createWhiteboardShapePaths,
  eraseWhiteboardStrokes,
  findWhiteboardObjectAtPoint,
  WHITEBOARD_SHAPES,
  type WhiteboardPoint,
  type WhiteboardShape,
  type WhiteboardStroke,
} from '~/utils/whiteboard'
import {
  deleteWhiteboardBoard,
  elementsToStrokes,
  getUniqueWhiteboardName,
  getWhiteboardBoard,
  listWhiteboardBoards,
  saveWhiteboardBoard,
  strokesToElements,
  type WhiteboardBoardRecord,
} from '~/utils/whiteboardStore'

definePageMeta({ layout: 'default' })

type Tool = 'pen' | 'eraser' | 'pan' | 'zoom' | 'shape' | 'select'
type Point = WhiteboardPoint
type Stroke = WhiteboardStroke
interface Viewport { x: number; y: number; k: number }

const colors = [
  { label: 'Merah', value: '#d9363e' },
  { label: 'Biru', value: '#2563eb' },
  { label: 'Kuning', value: '#eab308' },
  { label: 'Hitam', value: '#171717' },
  { label: 'Hijau', value: '#16834b' },
]
const UNTITLED_BOARD_NAME = 'TANPA JUDUL'
const shapeGroups = ['2D', '3D'] as const
const penSizes = [
  { label: 'Tipis', value: 2 },
  { label: 'Sedang', value: 5 },
  { label: 'Tebal', value: 10 },
]
const eraserSizes = [
  { label: 'Kecil', value: 16 },
  { label: 'Sedang', value: 30 },
  { label: 'Besar', value: 48 },
]

const frame = ref<HTMLElement | null>(null)
const canvas = ref<HTMLCanvasElement | null>(null)
const shapeTrigger = ref<HTMLButtonElement | null>(null)
const shapePopover = ref<HTMLElement | null>(null)
const shapePopoverStyle = ref<Record<string, string>>({})
const route = useRoute()
const router = useRouter()
const tool = ref<Tool>('pen')
const activeShape = ref<WhiteboardShape>('square')
const shapeMenuOpen = ref(false)
const selectedObjectId = ref<string | null>(null)
const activeColor = ref(colors[0]!.value)
const activePenSize = ref(5)
const activeEraserSize = ref(30)
const lockNavigationWhileDrawing = ref(true)
const toolbarMinimized = ref(false)
const view = reactive<Viewport>({ x: 0, y: 0, k: 1 })
const strokes = ref<Stroke[]>([])
const history = ref<Stroke[][]>([[]])
const historyIndex = ref(0)
const clearDialogOpen = ref(false)
const saveStatus = ref<'loading' | 'saved' | 'saving' | 'unsaved' | 'error'>('loading')
const userId = ref('')
const boards = ref<WhiteboardBoardRecord[]>([])
const thumbnailUrls = ref<Record<string, string>>({})
const activeBoard = ref<WhiteboardBoardRecord | null>(null)
const boardName = ref(UNTITLED_BOARD_NAME)
const boardNameInput = ref<HTMLInputElement | null>(null)
const boardDirty = ref(false)
const boardLoading = ref(false)
const boardError = ref('')
const libraryError = ref('')
const exitDialogOpen = ref(false)
const unnamedSaveDialogOpen = ref(false)
const returnToLibraryAfterSave = ref(false)
const renameDialogOpen = ref(false)
const renameTarget = ref<WhiteboardBoardRecord | null>(null)
const renameValue = ref('')
const renameError = ref('')
const pendingNewBoardId = ref('')
const suppressDirty = ref(false)
const baselineSnapshot = ref('')
const boardId = computed(() => typeof route.query.boardId === 'string' ? route.query.boardId : null)
const isLibrary = computed(() => !boardId.value)
const isTouchDevice = ref(false)
const isDrawingTool = computed(() => tool.value === 'pen' || tool.value === 'eraser' || tool.value === 'shape')
const navigationLocked = computed(() => lockNavigationWhileDrawing.value && isDrawingTool.value)
const { session, refreshSession } = useAuthSession()
const { askConfirm } = useApp()
const { message: orientationMessage, isLocked: orientationLocked, lockLandscape, restorePortrait } = useLandscapeOrientation()
const canUndo = computed(() => historyIndex.value > 0)
const canRedo = computed(() => historyIndex.value < history.value.length - 1)
const selectedObjectBounds = computed(() => {
  const objectId = selectedObjectId.value
  if (!objectId) return null
  const points = strokes.value
    .filter(stroke => stroke.objectId === objectId)
    .flatMap(stroke => stroke.points)
  if (!points.length) return null
  const xs = points.map(point => point.x)
  const ys = points.map(point => point.y)
  const padding = 10
  return {
    left: `${view.x + Math.min(...xs) * view.k - padding}px`,
    top: `${view.y + Math.min(...ys) * view.k - padding}px`,
    width: `${(Math.max(...xs) - Math.min(...xs)) * view.k + padding * 2}px`,
    height: `${(Math.max(...ys) - Math.min(...ys)) * view.k + padding * 2}px`,
  }
})
const frameStyle = computed(() => ({
  backgroundSize: `${24 * view.k}px ${24 * view.k}px`,
  backgroundPosition: `${view.x}px ${view.y}px`,
}))

const pointerPositions = new Map<number, Point>()
const pointerTypes = new Map<number, string>()
let activeStroke: Stroke | null = null
let drawingPointerId: number | null = null
let eraseChanged = false
let erasePointerId: number | null = null
let eraseOriginalStrokes: Stroke[] | null = null
let shapePointerId: number | null = null
let shapeStart: Point | null = null
let activeShapeStrokes: Stroke[] = []
let objectDrag: { pointerId: number; objectId: string; start: Point; originals: Stroke[]; moved: boolean } | null = null
let objectResize: {
  pointerId: number
  objectId: string
  start: Point
  anchor: Point
  width: number
  height: number
  originals: Stroke[]
  moved: boolean
} | null = null
let panGesture: { pointerId: number; x: number; y: number; viewX: number; viewY: number } | null = null
let pinchGesture: { distance: number; scale: number; center: Point; worldCenter: Point } | null = null
let resizeObserver: ResizeObserver | null = null
let saveCounter = 0
let lastStylusAt = 0
let routeLeaveResolver: ((decision: 'save' | 'discard' | 'cancel') => void) | null = null

function cloneStrokes(source: Stroke[]) {
  return source.slice()
}

function focusBoardName() {
  unnamedSaveDialogOpen.value = false
  void nextTick(() => {
    boardNameInput.value?.focus()
    boardNameInput.value?.select()
  })
}

function commitHistory() {
  const next = [...history.value.slice(0, historyIndex.value + 1), cloneStrokes(strokes.value)]
  if (next.length > 81) next.shift()
  history.value = next
  historyIndex.value = next.length - 1
}

function undo() {
  if (!canUndo.value) return
  historyIndex.value--
  strokes.value = cloneStrokes(history.value[historyIndex.value] || [])
  draw()
}

function redo() {
  if (!canRedo.value) return
  historyIndex.value++
  strokes.value = cloneStrokes(history.value[historyIndex.value] || [])
  draw()
}

function resizeCanvas() {
  const element = canvas.value
  if (!element) return
  const rect = element.getBoundingClientRect()
  const pixelRatio = window.devicePixelRatio || 1
  element.width = Math.max(1, Math.round(rect.width * pixelRatio))
  element.height = Math.max(1, Math.round(rect.height * pixelRatio))
  draw()
}

function drawStroke(context: CanvasRenderingContext2D, stroke: Stroke) {
  if (!stroke.points.length) return
  context.beginPath()
  context.strokeStyle = stroke.color
  context.fillStyle = stroke.color
  context.lineWidth = stroke.width / view.k
  context.lineCap = stroke.linear ? 'butt' : 'round'
  context.lineJoin = stroke.linear ? 'miter' : 'round'
  const first = stroke.points[0]!
  if (stroke.points.length === 1) {
    context.arc(first.x, first.y, stroke.width / view.k / 2, 0, Math.PI * 2)
    context.fill()
    return
  }
  context.moveTo(first.x, first.y)
  if (stroke.linear) {
    for (let index = 1; index < stroke.points.length; index++) {
      const point = stroke.points[index]!
      context.lineTo(point.x, point.y)
    }
    context.stroke()
    return
  }
  for (let index = 1; index < stroke.points.length; index++) {
    const point = stroke.points[index]!
    const next = stroke.points[index + 1]
    if (!next) {
      context.lineTo(point.x, point.y)
    } else {
      const midpointX = (point.x + next.x) / 2
      const midpointY = (point.y + next.y) / 2
      context.quadraticCurveTo(point.x, point.y, midpointX, midpointY)
    }
  }
  context.stroke()
}

function draw() {
  const element = canvas.value
  const context = element?.getContext('2d')
  if (!element || !context) return
  const pixelRatio = window.devicePixelRatio || 1
  context.setTransform(1, 0, 0, 1, 0, 0)
  context.clearRect(0, 0, element.width, element.height)
  context.setTransform(
    pixelRatio * view.k,
    0,
    0,
    pixelRatio * view.k,
    pixelRatio * view.x,
    pixelRatio * view.y,
  )
  for (const stroke of strokes.value) drawStroke(context, stroke)
  if (activeStroke) drawStroke(context, activeStroke)
  for (const stroke of activeShapeStrokes) drawStroke(context, stroke)
}

function screenToWorld(event: PointerEvent): Point {
  const rect = canvas.value!.getBoundingClientRect()
  return {
    x: (event.clientX - rect.left - view.x) / view.k,
    y: (event.clientY - rect.top - view.y) / view.k,
  }
}

function distance(a: Point, b: Point) {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

function eraseAt(point: Point) {
  const remaining = eraseWhiteboardStrokes(strokes.value, point, activeEraserSize.value / view.k / 2, view.k)
  if (remaining.length !== strokes.value.length) {
    strokes.value = remaining
    eraseChanged = true
    draw()
  }
}

function nextStrokeId() {
  saveCounter++
  return saveCounter
}

function updateShapePreview(start: Point, end: Point) {
  activeShapeStrokes = createWhiteboardShapePaths(activeShape.value, start, end).map(points => ({
    id: 0,
    color: activeColor.value,
    width: activePenSize.value,
    points,
    linear: true,
  }))
  draw()
}

function finishShape() {
  if (!activeShapeStrokes.length) {
    shapeStart = null
    shapePointerId = null
    draw()
    return
  }
  const objectId = createWhiteboardId()
  strokes.value = [
    ...strokes.value,
    ...activeShapeStrokes.map(stroke => ({ ...stroke, id: nextStrokeId(), objectId })),
  ]
  selectedObjectId.value = objectId
  activeShapeStrokes = []
  shapeStart = null
  shapePointerId = null
  commitHistory()
  draw()
}

function cancelObjectDrag() {
  if (!objectDrag) return
  const originals = new Map(objectDrag.originals.map(stroke => [stroke.id, stroke]))
  strokes.value = strokes.value.map(stroke => originals.get(stroke.id) || stroke)
  objectDrag = null
  draw()
}

function cancelObjectResize(event?: PointerEvent) {
  if (!objectResize || (event && objectResize.pointerId !== event.pointerId)) return
  const originals = new Map(objectResize.originals.map(stroke => [stroke.id, stroke]))
  strokes.value = strokes.value.map(stroke => originals.get(stroke.id) || stroke)
  objectResize = null
  draw()
}

function cancelDrawingForGesture() {
  cancelObjectDrag()
  cancelObjectResize()
  if (drawingPointerId !== null) {
    drawingPointerId = null
    activeStroke = null
  }
  if (shapePointerId !== null) {
    shapePointerId = null
    shapeStart = null
    activeShapeStrokes = []
  }
  if (eraseChanged && eraseOriginalStrokes) {
    strokes.value = cloneStrokes(eraseOriginalStrokes)
  }
  erasePointerId = null
  eraseOriginalStrokes = null
  eraseChanged = false
  draw()
}

function createShapePreviewPath(shape: WhiteboardShape) {
  return createWhiteboardShapePaths(shape, { x: 4, y: 4 }, { x: 28, y: 28 })
    .map(points => points.map((point, index) => `${index ? 'L' : 'M'}${point.x} ${point.y}`).join(' '))
}

function updateShapePopoverPosition() {
  if (!shapeMenuOpen.value || !shapeTrigger.value || !shapePopover.value) return
  const bounds = shapeTrigger.value.getBoundingClientRect()
  const gutter = 12
  const panelWidth = Math.min(Math.max(bounds.width, 288), window.innerWidth - gutter * 2)
  const left = Math.max(gutter, Math.min(bounds.left, window.innerWidth - panelWidth - gutter))
  const panelHeight = shapePopover.value.offsetHeight
  const below = window.innerHeight - bounds.bottom - gutter
  const above = bounds.top - gutter
  const placeAbove = below < panelHeight && above > below
  const maxHeight = Math.max(120, Math.min(360, placeAbove ? above : below))
  const top = placeAbove
    ? Math.max(gutter, bounds.top - Math.min(panelHeight, maxHeight) - 8)
    : Math.min(bounds.bottom + 8, window.innerHeight - maxHeight - gutter)
  shapePopoverStyle.value = {
    left: `${left}px`,
    top: `${top}px`,
    width: `${panelWidth}px`,
    maxHeight: `${maxHeight}px`,
  }
}

async function toggleShapePopover() {
  if (shapeMenuOpen.value) {
    closeShapePopover()
    return
  }
  shapeMenuOpen.value = true
  await nextTick()
  updateShapePopoverPosition()
  shapePopover.value?.querySelector<HTMLButtonElement>('button')?.focus()
}

function closeShapePopover(restoreFocus = false) {
  shapeMenuOpen.value = false
  if (restoreFocus) nextTick(() => shapeTrigger.value?.focus())
}

function onShapePopoverOutsidePointer(event: PointerEvent) {
  const target = event.target
  if (!(target instanceof Node)) return
  if (shapeTrigger.value?.contains(target) || shapePopover.value?.contains(target)) return
  closeShapePopover()
}

function onShapePopoverKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    event.preventDefault()
    closeShapePopover(true)
    return
  }
  if (!['ArrowDown', 'ArrowUp', 'ArrowLeft', 'ArrowRight'].includes(event.key)) return
  const buttons = [...(shapePopover.value?.querySelectorAll<HTMLButtonElement>('button') || [])]
  if (!buttons.length) return
  event.preventDefault()
  const currentIndex = buttons.indexOf(document.activeElement as HTMLButtonElement)
  const step = event.key === 'ArrowDown' || event.key === 'ArrowRight' ? 1 : -1
  buttons[(currentIndex + step + buttons.length) % buttons.length]?.focus()
}

function chooseShape(shape: WhiteboardShape) {
  activeShape.value = shape
  tool.value = 'shape'
  closeShapePopover(true)
}

function selectObjectAt(point: Point, pointerId: number) {
  const objectId = findWhiteboardObjectAtPoint(strokes.value, point, 12 / view.k)
  selectedObjectId.value = objectId
  objectDrag = objectId
    ? {
        pointerId,
        objectId,
        start: point,
        originals: strokes.value.filter(stroke => stroke.objectId === objectId),
        moved: false,
      }
    : null
}

function moveSelectedObject(point: Point) {
  if (!objectDrag) return
  const deltaX = point.x - objectDrag.start.x
  const deltaY = point.y - objectDrag.start.y
  if (Math.hypot(deltaX, deltaY) > 0.5) objectDrag.moved = true
  const originals = new Map(objectDrag.originals.map(stroke => [stroke.id, stroke]))
  strokes.value = strokes.value.map((stroke) => {
    const original = originals.get(stroke.id)
    if (!original) return stroke
    return {
      ...original,
      points: original.points.map(originalPoint => ({
        x: originalPoint.x + deltaX,
        y: originalPoint.y + deltaY,
      })),
    }
  })
  draw()
}

function startObjectResize(event: PointerEvent) {
  const objectId = selectedObjectId.value
  if (!objectId || (event.pointerType === 'mouse' && event.button !== 0)) return
  const originals = strokes.value.filter(stroke => stroke.objectId === objectId)
  const points = originals.flatMap(stroke => stroke.points)
  if (!points.length) return
  const xs = points.map(point => point.x)
  const ys = points.map(point => point.y)
  const width = Math.max(...xs) - Math.min(...xs)
  const height = Math.max(...ys) - Math.min(...ys)
  if (!width || !height) return
  event.preventDefault()
  event.stopPropagation()
  ;(event.currentTarget as HTMLButtonElement).setPointerCapture(event.pointerId)
  objectResize = {
    pointerId: event.pointerId,
    objectId,
    start: screenToWorld(event),
    anchor: { x: Math.min(...xs), y: Math.min(...ys) },
    width,
    height,
    originals,
    moved: false,
  }
}

function resizeSelectedObject(event: PointerEvent) {
  if (!objectResize || objectResize.pointerId !== event.pointerId) return
  event.preventDefault()
  event.stopPropagation()
  const resize = objectResize
  const pointer = screenToWorld(event)
  const scaleX = Math.max(0.08, (resize.width + pointer.x - resize.start.x) / resize.width)
  const scaleY = Math.max(0.08, (resize.height + pointer.y - resize.start.y) / resize.height)
  if (Math.hypot(pointer.x - resize.start.x, pointer.y - resize.start.y) > 0.5) {
    resize.moved = true
  }
  const originals = new Map(resize.originals.map(stroke => [stroke.id, stroke]))
  strokes.value = strokes.value.map((stroke) => {
    const original = originals.get(stroke.id)
    if (!original) return stroke
    return {
      ...original,
      points: original.points.map(point => ({
        x: resize.anchor.x + (point.x - resize.anchor.x) * scaleX,
        y: resize.anchor.y + (point.y - resize.anchor.y) * scaleY,
      })),
    }
  })
  draw()
}

function finishObjectResize(event: PointerEvent) {
  if (!objectResize || objectResize.pointerId !== event.pointerId) return
  if (objectResize.moved) commitHistory()
  objectResize = null
}

function deleteSelectedObject() {
  const objectId = selectedObjectId.value
  if (!objectId) return
  strokes.value = strokes.value.filter(stroke => stroke.objectId !== objectId)
  selectedObjectId.value = null
  commitHistory()
  draw()
}

function finishActiveStroke() {
  if (!activeStroke) return
  strokes.value = [...strokes.value, activeStroke]
  activeStroke = null
  drawingPointerId = null
  commitHistory()
  draw()
}

function onPointerDown(event: PointerEvent) {
  const element = canvas.value
  if (!element) return
  const drawingTool = tool.value === 'pen' || tool.value === 'eraser' || tool.value === 'shape'
  if (event.pointerType === 'mouse' && event.button !== 0) return
  if (event.pointerType === 'pen') lastStylusAt = performance.now()
  if (event.pointerType === 'touch' && performance.now() - lastStylusAt < 800) return

  if (pointerPositions.size && drawingTool && lockNavigationWhileDrawing.value) {
    const activePenId = [...pointerTypes.entries()].find(([, pointerType]) => pointerType === 'pen')?.[0]
    const activeTouchId = [...pointerTypes.entries()].find(([, pointerType]) => pointerType === 'touch')?.[0]
    if (event.pointerType === 'touch' && activePenId !== undefined) return
    if (event.pointerType === 'pen' && activeTouchId !== undefined) {
      if (drawingPointerId === activeTouchId || shapePointerId === activeTouchId || erasePointerId === activeTouchId || objectDrag?.pointerId === activeTouchId || objectResize?.pointerId === activeTouchId) {
        cancelDrawingForGesture()
      }
      pointerPositions.delete(activeTouchId)
      pointerTypes.delete(activeTouchId)
    }
  }
  event.preventDefault()
  element.setPointerCapture(event.pointerId)
  pointerPositions.set(event.pointerId, { x: event.clientX, y: event.clientY })
  pointerTypes.set(event.pointerId, event.pointerType)

  if (pointerPositions.size >= 2) {
    cancelDrawingForGesture()
    panGesture = null
    const [first, second] = [...pointerPositions.values()]
    if (!first || !second) return
    const center = { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 }
    pinchGesture = {
      distance: Math.max(1, distance(first, second)),
      scale: view.k,
      center,
      worldCenter: {
        x: (center.x - element.getBoundingClientRect().left - view.x) / view.k,
        y: (center.y - element.getBoundingClientRect().top - view.y) / view.k,
      },
    }
    return
  }

  if (tool.value === 'pan') {
    panGesture = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, viewX: view.x, viewY: view.y }
  } else if (tool.value === 'pen') {
    activeStroke = {
      id: ++saveCounter,
      color: activeColor.value,
      width: activePenSize.value,
      points: [screenToWorld(event)],
    }
    drawingPointerId = event.pointerId
    draw()
  } else if (tool.value === 'eraser') {
    erasePointerId = event.pointerId
    eraseChanged = false
    eraseOriginalStrokes = cloneStrokes(strokes.value)
    eraseAt(screenToWorld(event))
  } else if (tool.value === 'shape') {
    shapePointerId = event.pointerId
    shapeStart = screenToWorld(event)
    updateShapePreview(shapeStart, shapeStart)
  } else if (tool.value === 'select') {
    selectObjectAt(screenToWorld(event), event.pointerId)
  }
}

function onPointerMove(event: PointerEvent) {
  if (!pointerPositions.has(event.pointerId)) return
  pointerPositions.set(event.pointerId, { x: event.clientX, y: event.clientY })
  if (pointerPositions.size >= 2 && pinchGesture && canvas.value) {
    const [first, second] = [...pointerPositions.values()]
    if (!first || !second) return
    const rect = canvas.value.getBoundingClientRect()
    const center = { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 }
    const nextScale = Math.min(3, Math.max(0.25, pinchGesture.scale * distance(first, second) / pinchGesture.distance))
    view.k = nextScale
    view.x = center.x - rect.left - pinchGesture.worldCenter.x * nextScale
    view.y = center.y - rect.top - pinchGesture.worldCenter.y * nextScale
    draw()
    return
  }
  if (panGesture?.pointerId === event.pointerId) {
    view.x = panGesture.viewX + event.clientX - panGesture.x
    view.y = panGesture.viewY + event.clientY - panGesture.y
    draw()
  } else if (drawingPointerId === event.pointerId && activeStroke) {
    const point = screenToWorld(event)
    const previous = activeStroke.points.at(-1)
    if (!previous || distance(previous, point) > 0.6 / view.k) {
      activeStroke.points.push(point)
      draw()
    }
  } else if (shapePointerId === event.pointerId && shapeStart) {
    updateShapePreview(shapeStart, screenToWorld(event))
  } else if (objectDrag?.pointerId === event.pointerId) {
    moveSelectedObject(screenToWorld(event))
  } else if (erasePointerId === event.pointerId) {
    eraseAt(screenToWorld(event))
  }
}

function onPointerUp(event: PointerEvent) {
  if (!pointerPositions.has(event.pointerId)) return
  if (drawingPointerId === event.pointerId) finishActiveStroke()
  if (shapePointerId === event.pointerId) finishShape()
  if (objectDrag?.pointerId === event.pointerId) {
    if (objectDrag.moved) commitHistory()
    objectDrag = null
  }
  if (erasePointerId === event.pointerId) {
    if (eraseChanged) commitHistory()
    erasePointerId = null
    eraseOriginalStrokes = null
    eraseChanged = false
  }
  pointerPositions.delete(event.pointerId)
  pointerTypes.delete(event.pointerId)
  if (pointerPositions.size < 2) pinchGesture = null
  if (!pointerPositions.size) panGesture = null
}

function zoom(factor: number) {
  const element = canvas.value
  if (!element) return
  const rect = element.getBoundingClientRect()
  const center = { x: rect.width / 2, y: rect.height / 2 }
  const nextScale = Math.min(3, Math.max(0.25, view.k * factor))
  const ratio = nextScale / view.k
  view.x = center.x - (center.x - view.x) * ratio
  view.y = center.y - (center.y - view.y) * ratio
  view.k = nextScale
  draw()
}

function onWheel(event: WheelEvent) {
  if (tool.value !== 'zoom') return
  event.preventDefault()
  const nextScale = Math.min(3, Math.max(0.25, view.k * Math.exp(-event.deltaY * 0.001)))
  const ratio = nextScale / view.k
  const rect = canvas.value!.getBoundingClientRect()
  const x = event.clientX - rect.left
  const y = event.clientY - rect.top
  view.x = x - (x - view.x) * ratio
  view.y = y - (y - view.y) * ratio
  view.k = nextScale
  draw()
}

function decodeWhiteboard(raw: string): { strokes: Stroke[]; view: Viewport } {
  const data: unknown = JSON.parse(raw)
  if (!data || typeof data !== 'object' || Array.isArray(data)) throw new Error('Data Whiteboard tidak valid.')
  const saved = data as { strokes?: unknown; view?: unknown }
  if (!Array.isArray(saved.strokes) || saved.strokes.length > 5000) throw new Error('Data goresan Whiteboard tidak valid.')
  let pointCount = 0
  const restored = saved.strokes.map((entry): Stroke | null => {
    if (!entry || typeof entry !== 'object') return null
    const stroke = entry as Partial<Stroke>
    if (typeof stroke.color !== 'string' || !colors.some(color => color.value === stroke.color)) return null
    if (typeof stroke.width !== 'number' || stroke.width < 1 || stroke.width > 12
      || !Array.isArray(stroke.points) || stroke.points.length > 20_000) return null
    const points = stroke.points.filter((point): point is Point => Boolean(point)
      && typeof point.x === 'number' && Number.isFinite(point.x)
      && typeof point.y === 'number' && Number.isFinite(point.y))
    pointCount += points.length
    if (pointCount > 100_000) return null
    const id = Number.isInteger(stroke.id) ? stroke.id! : nextStrokeId()
    saveCounter = Math.max(saveCounter, id)
    return {
      id,
      color: stroke.color,
      width: stroke.width,
      points,
      ...(stroke.linear ? { linear: true } : {}),
      ...(typeof stroke.objectId === 'string' ? { objectId: stroke.objectId } : {}),
    }
  }).filter((stroke): stroke is Stroke => stroke !== null)
  const savedView = saved.view as Partial<Viewport> | undefined
  const restoredView: Viewport = { x: 0, y: 0, k: 1 }
  if (savedView && Number.isFinite(savedView.x) && Number.isFinite(savedView.y) && Number.isFinite(savedView.k)) {
    restoredView.x = savedView.x!
    restoredView.y = savedView.y!
    restoredView.k = Math.min(3, Math.max(0.25, savedView.k!))
  }
  return { strokes: restored, view: restoredView }
}

function restoreWhiteboard(raw: string) {
  const restored = decodeWhiteboard(raw)
  strokes.value = restored.strokes
  selectedObjectId.value = null
  view.x = restored.view.x
  view.y = restored.view.y
  view.k = restored.view.k
  history.value = [cloneStrokes(strokes.value)]
  historyIndex.value = 0
}

async function clearCanvas() {
  if (!clearDialogOpen.value) return
  strokes.value = []
  selectedObjectId.value = null
  commitHistory()
  clearDialogOpen.value = false
  draw()
}

function onKeydown(event: KeyboardEvent) {
  if (isLibrary.value) return
  if (event.key === 'Escape' && clearDialogOpen.value) clearDialogOpen.value = false
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') {
    event.preventDefault()
    if (event.shiftKey) redo()
    else undo()
  }
  if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'y') {
    event.preventDefault()
    redo()
  }
}

function currentSnapshot() {
  return JSON.stringify({
    name: boardName.value,
    elements: strokes.value,
    view: { ...view },
    settings: { color: activeColor.value, penSize: activePenSize.value, eraserSize: activeEraserSize.value },
  })
}

function markDirty() {
  if (suppressDirty.value || !boardId.value) return
  boardDirty.value = currentSnapshot() !== baselineSnapshot.value
  saveStatus.value = boardDirty.value || !boards.value.some(board => board.id === boardId.value) ? 'unsaved' : 'saved'
}

watch(
  [strokes, () => [view.x, view.y, view.k], boardName, activeColor, activePenSize, activeEraserSize],
  markDirty,
  { deep: true, flush: 'sync' },
)

async function ensureUser() {
  const activeSession = session.value || await refreshSession()
  userId.value = activeSession?.user.id || ''
  if (!userId.value) throw new Error('Sesi pengguna tidak tersedia untuk menyimpan Whiteboard.')
}

function revokeThumbnailUrls() {
  for (const url of Object.values(thumbnailUrls.value)) URL.revokeObjectURL(url)
  thumbnailUrls.value = {}
}

async function migrateLegacyBoard() {
  const legacyKey = `ichigo-whiteboard:${userId.value}`
  const legacy = localStorage.getItem(legacyKey)
  if (!legacy) return
  const decoded = decodeWhiteboard(legacy)
  const now = Date.now()
  const legacyBoardId = `legacy:${userId.value}`
  const existing = await getWhiteboardBoard(userId.value, legacyBoardId)
  const board: WhiteboardBoardRecord = {
    id: legacyBoardId,
    userId: userId.value,
    name: 'Papan saya',
    document: {
      version: 1,
      elements: strokesToElements(decoded.strokes),
      view: decoded.view,
      settings: { color: activeColor.value, penSize: activePenSize.value, eraserSize: activeEraserSize.value },
    },
    thumbnail: null,
    createdAt: now,
    updatedAt: now,
  }
  if (!existing) await saveWhiteboardBoard(board)
  localStorage.removeItem(legacyKey)
}

async function loadBoardLibrary() {
  libraryError.value = ''
  saveStatus.value = 'loading'
  try {
    try {
      await migrateLegacyBoard()
    } catch (error) {
      libraryError.value = error instanceof Error ? error.message : 'Papan lama belum berhasil dipindahkan.'
    }
    boards.value = await listWhiteboardBoards(userId.value)
    revokeThumbnailUrls()
    thumbnailUrls.value = Object.fromEntries(boards.value
      .filter(board => board.thumbnail instanceof Blob)
      .map(board => [board.id, URL.createObjectURL(board.thumbnail!)]))
    saveStatus.value = libraryError.value ? 'error' : 'saved'
  } catch (error) {
    libraryError.value = error instanceof Error ? error.message : 'Daftar Whiteboard gagal dimuat.'
    saveStatus.value = 'error'
  }
}

async function loadBoard(id: string) {
  boardLoading.value = true
  boardError.value = ''
  saveStatus.value = 'loading'
  try {
    const board = await getWhiteboardBoard(userId.value, id)
    if (!board) throw new Error('Papan tidak ditemukan atau bukan milik akun ini.')
    if (!Array.isArray(board.document?.elements) || board.document.version !== 1) {
      throw new Error('Format data papan tidak didukung.')
    }
    suppressDirty.value = true
    activeBoard.value = board
    boardName.value = board.name
    restoreWhiteboard(JSON.stringify({
      strokes: elementsToStrokes(board.document.elements),
      view: board.document.view,
    }))
    activeColor.value = board.document.settings?.color || colors[0]!.value
    activePenSize.value = board.document.settings?.penSize || 5
    activeEraserSize.value = board.document.settings?.eraserSize || 30
    baselineSnapshot.value = currentSnapshot()
    boardDirty.value = false
    saveStatus.value = 'saved'
  } catch (error) {
    boardError.value = error instanceof Error ? error.message : 'Papan gagal dibuka.'
    saveStatus.value = 'error'
  } finally {
    await nextTick()
    suppressDirty.value = false
    boardLoading.value = false
    observeFrame()
    resizeCanvas()
  }
}

async function createNewBoard() {
  const now = Date.now()
  const id = createWhiteboardId()
  activeBoard.value = {
    id,
    userId: userId.value,
    name: UNTITLED_BOARD_NAME,
    document: {
      version: 1,
      elements: [],
      view: { x: 0, y: 0, k: 1 },
      settings: { color: activeColor.value, penSize: activePenSize.value, eraserSize: activeEraserSize.value },
    },
    thumbnail: null,
    createdAt: now,
    updatedAt: now,
  }
  pendingNewBoardId.value = id
  suppressDirty.value = true
  boardName.value = UNTITLED_BOARD_NAME
  strokes.value = []
  view.x = 0
  view.y = 0
  view.k = 1
  history.value = [[]]
  historyIndex.value = 0
  selectedObjectId.value = null
  baselineSnapshot.value = currentSnapshot()
  boardDirty.value = false
  boardError.value = ''
  saveStatus.value = 'unsaved'
  await router.push({ path: '/whiteboard', query: { boardId: id } })
  await nextTick()
  suppressDirty.value = false
  observeFrame()
  resizeCanvas()
}

function observeFrame() {
  if (!frame.value) return
  if (!resizeObserver) resizeObserver = new ResizeObserver(resizeCanvas)
  resizeObserver.disconnect()
  resizeObserver.observe(frame.value)
}

function renderThumbnail(): Promise<Blob> {
  return new Promise((resolve, reject) => {
    const source = canvas.value
    if (!source) {
      reject(new Error('Canvas belum siap untuk membuat thumbnail.'))
      return
    }
    const scale = Math.min(1, 640 / source.width, 360 / source.height)
    const thumbnail = document.createElement('canvas')
    thumbnail.width = Math.max(1, Math.round(source.width * scale))
    thumbnail.height = Math.max(1, Math.round(source.height * scale))
    const context = thumbnail.getContext('2d')
    if (!context) {
      reject(new Error('Thumbnail Whiteboard tidak dapat dirender.'))
      return
    }
    context.fillStyle = '#fbf8f2'
    context.fillRect(0, 0, thumbnail.width, thumbnail.height)
    context.fillStyle = '#d7d0c4'
    for (let x = 7; x < thumbnail.width; x += 14) {
      for (let y = 7; y < thumbnail.height; y += 14) {
        context.beginPath()
        context.arc(x, y, 0.8, 0, Math.PI * 2)
        context.fill()
      }
    }
    context.drawImage(source, 0, 0, thumbnail.width, thumbnail.height)
    thumbnail.toBlob((blob) => {
      if (blob) resolve(blob)
      else reject(new Error('Thumbnail Whiteboard gagal dibuat.'))
    }, 'image/webp', 0.76)
  })
}

async function saveActiveBoard(keepUntitledName = false): Promise<boolean> {
  if (!activeBoard.value || !userId.value) return false
  if (saveStatus.value === 'saving') return false
  const requestedName = boardName.value.trim() || UNTITLED_BOARD_NAME
  if (!keepUntitledName && requestedName.toLocaleUpperCase() === UNTITLED_BOARD_NAME) {
    unnamedSaveDialogOpen.value = true
    return false
  }
  unnamedSaveDialogOpen.value = false
  saveStatus.value = 'saving'
  boardError.value = ''
  try {
    const now = Date.now()
    const name = getUniqueWhiteboardName(requestedName, boards.value, activeBoard.value.id)
    const updated: WhiteboardBoardRecord = {
      ...activeBoard.value,
      name,
      document: {
        version: 1,
        elements: strokesToElements(strokes.value),
        view: { ...view },
        settings: { color: activeColor.value, penSize: activePenSize.value, eraserSize: activeEraserSize.value },
      },
      thumbnail: await renderThumbnail(),
      updatedAt: now,
    }
    await saveWhiteboardBoard(updated)
    activeBoard.value = updated
    boardName.value = updated.name
    baselineSnapshot.value = currentSnapshot()
    boardDirty.value = false
    const savedIndex = boards.value.findIndex(board => board.id === updated.id)
    if (savedIndex >= 0) boards.value.splice(savedIndex, 1, updated)
    else boards.value.unshift(updated)
    saveStatus.value = 'saved'
    exitDialogOpen.value = false
    if (returnToLibraryAfterSave.value) {
      returnToLibraryAfterSave.value = false
      await reloadLibrary()
    }
    return true
  } catch (error) {
    boardError.value = error instanceof Error ? error.message : 'Whiteboard gagal disimpan.'
    saveStatus.value = 'error'
    return false
  }
}

async function reloadLibrary() {
  returnToLibraryAfterSave.value = false
  await restorePortrait()
  activeBoard.value = null
  boardDirty.value = false
  await router.push('/whiteboard')
}

async function toggleScreenOrientation() {
  if (!isTouchDevice.value) {
    orientationMessage.value = 'Rotasi layar tersedia pada perangkat mobile yang mendukung kunci orientasi.'
    return
  }
  if (orientationLocked.value) {
    await restorePortrait()
    return
  }
  await lockLandscape(true)
}

function requestExit() {
  if (boardDirty.value) {
    exitDialogOpen.value = true
    return
  }
  void reloadLibrary()
}

async function saveAndExit() {
  exitDialogOpen.value = false
  if (routeLeaveResolver) {
    returnToLibraryAfterSave.value = false
    const resolve = routeLeaveResolver
    routeLeaveResolver = null
    resolve('save')
    return
  }
  returnToLibraryAfterSave.value = true
  await saveActiveBoard()
}

async function discardAndExit() {
  returnToLibraryAfterSave.value = false
  boardDirty.value = false
  exitDialogOpen.value = false
  if (routeLeaveResolver) {
    routeLeaveResolver('discard')
    routeLeaveResolver = null
    return
  }
  await reloadLibrary()
}

function cancelExit() {
  returnToLibraryAfterSave.value = false
  exitDialogOpen.value = false
  if (routeLeaveResolver) {
    routeLeaveResolver('cancel')
    routeLeaveResolver = null
  }
}

function openRename(board: WhiteboardBoardRecord) {
  renameTarget.value = board
  renameValue.value = board.name
  renameError.value = ''
  renameDialogOpen.value = true
}

async function renameBoard() {
  const board = renameTarget.value
  const name = renameValue.value.trim()
  if (!board || !name || name.length > 80) {
    renameError.value = 'Nama papan wajib diisi dan maksimal 80 karakter.'
    return
  }
  try {
    const updated = { ...board, name: getUniqueWhiteboardName(name, boards.value, board.id), updatedAt: Date.now() }
    await saveWhiteboardBoard(updated)
    renameDialogOpen.value = false
    await loadBoardLibrary()
  } catch (error) {
    renameError.value = error instanceof Error ? error.message : 'Nama papan gagal disimpan.'
  }
}

async function removeBoard(board: WhiteboardBoardRecord) {
  await askConfirm({
    title: 'Hapus Papan',
    description: `Papan “${board.name}” dan seluruh goresannya akan dihapus dari browser ini.`,
    cancelLabel: 'Batal',
    confirmLabel: 'Hapus papan',
    onConfirm: async () => {
      try {
        await deleteWhiteboardBoard(userId.value, board.id)
        await loadBoardLibrary()
        return true
      } catch (error) {
        throw new Error(error instanceof Error ? error.message : 'Papan gagal dihapus.')
      }
    },
  })
}

function formatEditedAt(timestamp: number) {
  return new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(timestamp)
}

onBeforeRouteLeave(async () => {
  returnToLibraryAfterSave.value = false
  if (boardId.value && boardDirty.value) {
    exitDialogOpen.value = true
    const decision = await new Promise<'save' | 'discard' | 'cancel'>((resolve) => {
      routeLeaveResolver = resolve
    })
    if (decision === 'cancel') return false
    if (decision === 'save' && !await saveActiveBoard()) return false
  }
  if (boardId.value) await restorePortrait()
  return true
})

watch(boardId, async (id, previousId) => {
  if (!id && previousId) await restorePortrait()
  if (!userId.value || id === previousId) return
  if (!id) {
    activeBoard.value = null
    boardError.value = ''
    await loadBoardLibrary()
    return
  }
  if (pendingNewBoardId.value === id) {
    pendingNewBoardId.value = ''
    await nextTick()
    resizeCanvas()
    return
  }
  await loadBoard(id)
})

onMounted(async () => {
  isTouchDevice.value = window.matchMedia('(pointer: coarse)').matches
  try {
    await ensureUser()
    if (boardId.value) {
      await loadBoard(boardId.value)
    }
    else await loadBoardLibrary()
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Whiteboard tidak dapat dimuat.'
    boardError.value = message
    libraryError.value = message
    saveStatus.value = 'error'
  }
  resizeCanvas()
  observeFrame()
  window.addEventListener('keydown', onKeydown)
  document.addEventListener('pointerdown', onShapePopoverOutsidePointer)
  window.addEventListener('resize', updateShapePopoverPosition)
  window.addEventListener('scroll', updateShapePopoverPosition, true)
})

onBeforeUnmount(() => {
  void restorePortrait()
  resizeObserver?.disconnect()
  window.removeEventListener('keydown', onKeydown)
  document.removeEventListener('pointerdown', onShapePopoverOutsidePointer)
  window.removeEventListener('resize', updateShapePopoverPosition)
  window.removeEventListener('scroll', updateShapePopoverPosition, true)
  revokeThumbnailUrls()
  routeLeaveResolver?.('cancel')
})
</script>

<template>
  <main v-if="isLibrary" class="mx-auto min-h-[calc(100dvh_-_5rem)] w-full max-w-6xl space-y-6 px-4 py-4 md:px-6 md:py-6">
    <header class="flex flex-wrap items-center justify-between gap-4 border-b-2 border-ink pb-4">
      <div class="flex min-w-0 items-center gap-3">
        <button type="button" aria-label="Kembali ke beranda" class="grid h-10 w-10 shrink-0 place-items-center rounded-lg border-2 border-ink bg-surface text-ink manga-shadow-sm hover:bg-manga-red-soft" @click="router.push('/')">
          <ArrowLeft class="h-4 w-4" />
        </button>
        <div>
        <p class="text-[10px] font-bold uppercase tracking-[.18em] text-primary">ICHIGO / RUANG KERJA</p>
        <h1 class="font-bebas text-4xl leading-none text-ink sm:text-5xl">WHITEBOARD</h1>
        <p class="mt-2 text-sm text-ink-muted">Papan kerja tersimpan lokal di browser dan terpisah untuk setiap akun.</p>
        </div>
      </div>
      <button type="button" class="inline-flex h-11 items-center gap-2 rounded-lg border-2 border-ink bg-primary px-4 text-xs font-bold uppercase text-on-primary manga-shadow-sm" @click="createNewBoard">
        <Plus class="h-4 w-4" /> Buat Papan Kosong
      </button>
    </header>

    <p v-if="libraryError" role="alert" class="rounded-lg border border-error/30 bg-error-container px-3 py-2 text-sm text-on-error-container">{{ libraryError }}</p>
    <p v-else-if="saveStatus === 'loading'" role="status" class="rounded-lg border-2 border-ink bg-surface p-4 text-sm text-ink-muted">
      <LoaderCircle class="mr-2 inline h-4 w-4 animate-spin" /> Memuat papan kerja...
    </p>

    <section v-else-if="boards.length" class="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <article v-for="board in boards" :key="board.id" class="group overflow-hidden rounded-xl border-2 border-ink bg-surface manga-shadow-sm">
        <button type="button" class="block w-full text-left" :aria-label="`Buka papan ${board.name}`" @click="router.push({ path: '/whiteboard', query: { boardId: board.id } })">
          <div class="aspect-video overflow-hidden border-b-2 border-ink bg-[#fbf8f2]">
            <img v-if="thumbnailUrls[board.id]" :src="thumbnailUrls[board.id]" :alt="`Preview ${board.name}`" class="h-full w-full object-cover">
            <div v-else class="grid h-full place-items-center bg-[radial-gradient(circle,#d7d0c4_1px,transparent_1.7px)] [background-size:18px_18px] text-[10px] font-bold uppercase tracking-widest text-ink-muted">Canvas Kosong</div>
          </div>
          <div class="p-3">
            <h2 class="truncate font-condensed text-lg font-bold text-ink group-hover:text-primary">{{ board.name }}</h2>
            <p class="mt-1 text-[10px] text-ink-muted">Terakhir diedit · {{ formatEditedAt(board.updatedAt) }}</p>
          </div>
        </button>
        <div class="flex justify-end gap-2 border-t border-ink/10 px-3 py-2">
          <button type="button" class="rounded-md border border-ink/20 bg-surface-container px-3 py-1.5 text-[10px] font-bold uppercase" @click="openRename(board)">Ganti nama</button>
          <button type="button" class="rounded-md border border-ink/20 bg-manga-red-soft px-3 py-1.5 text-[10px] font-bold uppercase text-primary" @click="removeBoard(board)">Hapus</button>
        </div>
      </article>
    </section>
    <section v-else class="rounded-xl border-2 border-dashed border-ink/25 bg-surface p-8 text-center">
      <Pencil class="mx-auto h-8 w-8 text-primary" />
      <h2 class="mt-3 font-bebas text-2xl text-ink">Belum Ada Papan</h2>
      <p class="mt-1 text-sm text-ink-muted">Mulai dari canvas kosong. Simpan papan untuk membuatnya tersedia kembali di daftar ini.</p>
      <button type="button" class="mt-4 rounded-lg border-2 border-ink bg-primary px-4 py-2 text-xs font-bold uppercase text-on-primary" @click="createNewBoard">Buat papan pertama</button>
    </section>

    <div v-if="renameDialogOpen" class="fixed inset-0 z-[90] flex items-center justify-center bg-ink/60 p-4" @click.self="renameDialogOpen = false">
      <form role="dialog" aria-modal="true" aria-labelledby="rename-board-title" class="w-full max-w-sm rounded-xl border-2 border-ink bg-surface p-5 manga-shadow-lg" @submit.prevent="renameBoard">
        <div class="flex items-start justify-between gap-3">
          <h2 id="rename-board-title" class="font-bebas text-2xl text-ink">Ganti Nama Papan</h2>
          <button type="button" aria-label="Tutup dialog ganti nama" class="rounded p-1 text-ink-muted hover:bg-surface-container" @click="renameDialogOpen = false"><X class="h-5 w-5" /></button>
        </div>
        <label class="mt-4 block text-xs font-bold uppercase text-ink">Nama papan
          <input v-model.trim="renameValue" required maxlength="80" class="mt-1 w-full rounded-lg border-2 border-ink/25 bg-surface-container px-3 py-2.5 text-sm font-normal normal-case">
        </label>
        <p v-if="renameError" role="alert" class="mt-2 text-sm text-primary">{{ renameError }}</p>
        <div class="mt-5 flex justify-end gap-2 border-t border-ink/10 pt-4">
          <button type="button" class="rounded-lg border border-ink/25 bg-surface-container px-4 py-2 text-xs font-bold uppercase" @click="renameDialogOpen = false">Batal</button>
          <button type="submit" class="rounded-lg border-2 border-ink bg-primary px-4 py-2 text-xs font-bold uppercase text-on-primary">Simpan Nama</button>
        </div>
      </form>
    </div>
  </main>

  <section v-else class="whiteboard-page flex h-[100dvh] min-h-0 flex-col overflow-hidden">
    <header class="relative z-10 flex min-h-14 items-center justify-between border-b-2 border-ink bg-surface/95 px-3 py-2 backdrop-blur md:px-5">
      <div class="flex items-center gap-2">
        <button type="button" aria-label="Kembali ke daftar papan" class="grid h-9 w-9 place-items-center rounded-lg border border-ink/20 bg-surface-container text-ink hover:bg-manga-red-soft" @click="requestExit">
          <ArrowLeft class="h-4 w-4" />
        </button>
        <div class="min-w-0">
          <p class="text-[9px] font-bold uppercase tracking-[.18em] text-primary">ICHIGO / RUANG KERJA</p>
          <input ref="boardNameInput" v-model.trim="boardName" aria-label="Nama papan" maxlength="80" class="w-40 max-w-[42vw] truncate border-b border-transparent bg-transparent font-bebas text-2xl leading-none text-ink outline-none focus:border-primary sm:w-64">
        </div>
      </div>
      <div class="flex items-center gap-2">
        <button type="button" :aria-pressed="orientationLocked" :aria-label="orientationLocked ? 'Kembalikan layar ke portrait' : 'Putar layar ke landscape'" :title="orientationLocked ? 'Kembalikan layar ke portrait' : 'Putar layar ke landscape'" class="inline-flex h-9 items-center gap-1 rounded-lg border border-ink/20 bg-surface-container px-2 text-[10px] font-bold uppercase text-ink" @click="toggleScreenOrientation">
          <Smartphone class="h-4 w-4 rotate-90" /><span>{{ orientationLocked ? 'Portrait' : 'Putar' }}</span>
        </button>
        <div class="hidden items-center gap-1.5 text-[10px] font-bold text-ink-muted sm:flex" role="status" aria-live="polite">
          <LoaderCircle v-if="saveStatus === 'saving' || saveStatus === 'loading'" class="h-3.5 w-3.5 animate-spin" />
          <Check v-else-if="saveStatus === 'saved'" class="h-3.5 w-3.5 text-secondary" />
          <span>{{ saveStatus === 'loading' ? 'Memuat' : saveStatus === 'saving' ? 'Menyimpan' : saveStatus === 'saved' ? 'Tersimpan' : saveStatus === 'unsaved' ? 'Belum disimpan' : 'Gagal menyimpan' }}</span>
        </div>
        <button type="button" :disabled="saveStatus === 'saving' || saveStatus === 'loading' || (!boardDirty && boards.some(board => board.id === boardId))" class="inline-flex h-9 items-center gap-1 rounded-lg border-2 border-ink bg-primary px-3 text-[10px] font-bold uppercase text-on-primary disabled:opacity-45" @click="saveActiveBoard()">
          <Save class="h-3.5 w-3.5" /><span class="hidden sm:inline">Simpan</span>
        </button>
      </div>
    </header>
    <div v-if="unnamedSaveDialogOpen" class="fixed inset-0 z-[95] flex items-end justify-center bg-ink/60 p-3 sm:items-center sm:p-4" @click.self="unnamedSaveDialogOpen = false">
      <section role="alertdialog" aria-modal="true" aria-labelledby="untitled-board-title" aria-describedby="untitled-board-description" class="w-full max-w-md rounded-xl border-2 border-ink bg-surface p-5 manga-shadow-lg">
        <div class="flex items-start gap-3">
          <div class="grid h-10 w-10 shrink-0 place-items-center rounded-lg border-2 border-ink bg-primary text-on-primary"><Save class="h-5 w-5" /></div>
          <div>
            <h2 id="untitled-board-title" class="font-bebas text-2xl uppercase text-ink">Ganti Nama Papan?</h2>
            <p id="untitled-board-description" class="mt-1 text-sm leading-relaxed text-ink-muted">Nama masih TANPA JUDUL. Sebaiknya beri nama yang mudah dikenali. Jika nama sudah dipakai, nomor akan ditambahkan otomatis.</p>
          </div>
        </div>
        <div class="mt-5 grid grid-cols-1 gap-2 border-t border-ink/10 pt-4 sm:grid-cols-2">
          <button type="button" class="rounded-lg border border-ink/25 bg-surface-container px-3 py-2.5 text-xs font-bold uppercase text-ink" @click="focusBoardName">Ubah nama</button>
          <button type="button" :disabled="saveStatus === 'saving'" class="rounded-lg border-2 border-ink bg-primary px-3 py-2.5 text-xs font-bold uppercase text-on-primary disabled:opacity-50" @click="saveActiveBoard(true)">Simpan TANPA JUDUL</button>
        </div>
      </section>
    </div>
    <p v-if="orientationMessage" role="status" class="mx-3 mt-2 rounded-lg border border-ink/15 bg-surface-container px-3 py-2 text-xs text-ink-muted md:mx-5">{{ orientationMessage }}</p>
    <p v-if="boardError" role="alert" class="mx-3 mt-2 rounded-lg border border-error/30 bg-error-container px-3 py-2 text-xs text-on-error-container md:mx-5">{{ boardError }}</p>
    <div v-if="boardLoading" role="status" class="m-4 rounded-xl border-2 border-ink bg-surface p-5 text-sm text-ink-muted"><LoaderCircle class="mr-2 inline h-4 w-4 animate-spin" /> Membuka papan...</div>
    <div v-else-if="boardError && !activeBoard" class="m-4 rounded-xl border-2 border-ink bg-surface p-5 text-center">
      <button type="button" class="rounded-lg border-2 border-ink bg-primary px-4 py-2 text-xs font-bold uppercase text-on-primary" @click="router.push('/whiteboard')">Kembali ke daftar papan</button>
    </div>

    <div v-else ref="frame" class="whiteboard-frame relative min-h-0 flex-1 overflow-hidden" :style="frameStyle">
      <canvas
        ref="canvas"
        aria-label="Canvas whiteboard. Gunakan alat pena untuk menggambar."
        class="whiteboard-canvas absolute inset-0 h-full w-full"
        :class="tool === 'pan' || tool === 'select' ? 'cursor-grab active:cursor-grabbing' : 'cursor-crosshair'"
        @pointerdown="onPointerDown"
        @pointermove="onPointerMove"
        @pointerup="onPointerUp"
        @pointercancel="onPointerUp"
        @wheel="onWheel"
      />

      <div
        v-if="tool === 'select' && selectedObjectBounds"
        class="selected-object pointer-events-none absolute z-[5] border-2 border-dashed border-primary"
        :style="selectedObjectBounds"
        aria-label="Bentuk terpilih"
      >
        <div class="pointer-events-auto absolute -right-3 -top-3">
          <button type="button" aria-label="Hapus bentuk" title="Hapus bentuk" class="object-control object-control-delete" @click.stop="deleteSelectedObject"><X class="h-4 w-4" /></button>
        </div>
        <button
          type="button"
          aria-label="Seret untuk mengubah ukuran bentuk"
          title="Seret untuk mengubah ukuran"
          class="object-control object-resize-handle pointer-events-auto absolute -bottom-3 -right-3"
          @pointerdown="startObjectResize"
          @pointermove="resizeSelectedObject"
          @pointerup="finishObjectResize"
          @pointercancel="cancelObjectResize"
          @lostpointercapture="cancelObjectResize"
        >
          <svg viewBox="0 0 24 24" class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
            <path d="M7 17 17 7m-7 0h7v7M7 10v7h7" />
          </svg>
        </button>
      </div>

      <div v-if="!toolbarMinimized" class="whiteboard-toolbar absolute left-2 right-2 top-2 z-10 flex max-h-[48vh] flex-wrap items-center gap-2 overflow-auto rounded-xl border-2 border-ink bg-surface/95 p-2 manga-shadow-sm backdrop-blur sm:left-3 sm:right-auto sm:max-w-[min(94vw,820px)] sm:gap-2.5 sm:p-2.5" aria-label="Toolbar whiteboard">
        <div class="flex gap-1">
          <button type="button" title="Mode gambar" aria-label="Mode gambar" :aria-pressed="tool === 'pen'" :class="tool === 'pen' ? 'bg-primary text-on-primary' : 'bg-surface-container text-ink'" class="board-tool" @click="tool = 'pen'"><Pencil class="h-4 w-4" /><span class="hidden sm:inline">Gambar</span></button>
          <button type="button" title="Penghapus" aria-label="Penghapus" :aria-pressed="tool === 'eraser'" :class="tool === 'eraser' ? 'bg-primary text-on-primary' : 'bg-surface-container text-ink'" class="board-tool" @click="tool = 'eraser'"><Eraser class="h-4 w-4" /><span class="hidden sm:inline">Hapus</span></button>
          <button type="button" title="Geser canvas" aria-label="Geser canvas" :aria-pressed="tool === 'pan'" :class="tool === 'pan' ? 'bg-primary text-on-primary' : 'bg-surface-container text-ink'" class="board-tool" @click="tool = 'pan'"><Hand class="h-4 w-4" /><span class="hidden sm:inline">Geser</span></button>
          <button type="button" title="Pilih dan atur bentuk" aria-label="Pilih bentuk untuk dipindahkan, diubah ukuran, atau dihapus" :aria-pressed="tool === 'select'" :class="tool === 'select' ? 'bg-primary text-on-primary' : 'bg-surface-container text-ink'" class="board-tool" @click="tool = 'select'">
            <svg viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><path d="M5 3v15l4-4 3 6 3-1-3-6h6L5 3z" /></svg>
            <span class="hidden sm:inline">Pilih</span>
          </button>
          <button type="button" title="Mode zoom" aria-label="Mode zoom" :aria-pressed="tool === 'zoom'" :class="tool === 'zoom' ? 'bg-primary text-on-primary' : 'bg-surface-container text-ink'" class="board-tool" @click="tool = 'zoom'"><ZoomIn class="h-4 w-4" /><span class="hidden sm:inline">Zoom</span></button>
          <button ref="shapeTrigger" type="button" title="Pilih bentuk" aria-label="Pilih bentuk" :aria-controls="shapeMenuOpen ? 'whiteboard-shape-picker' : undefined" :aria-expanded="shapeMenuOpen" :aria-pressed="tool === 'shape'" :class="tool === 'shape' ? 'bg-primary text-on-primary' : 'bg-surface-container text-ink'" class="board-tool" @click="toggleShapePopover">
            <svg viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3" y="3" width="8" height="8" /><circle cx="17" cy="7" r="4" /><path d="m4 21 5-8 5 8H4Z" /></svg>
            <span class="hidden sm:inline">Bentuk</span>
          </button>
        </div>
        <span class="toolbar-divider" />
        <div v-if="tool === 'pen'" class="flex items-center gap-1" aria-label="Warna pena">
          <button v-for="color in colors" :key="color.value" type="button" :aria-label="color.label" :aria-pressed="activeColor === color.value" :title="color.label" class="color-swatch" :class="{ 'color-swatch-active': activeColor === color.value }" :style="{ backgroundColor: color.value }" @click="activeColor = color.value" />
        </div>
        <div v-if="tool === 'pen'" class="flex gap-1" aria-label="Ketebalan pena">
          <button v-for="size in penSizes" :key="size.value" type="button" :aria-label="`Ukuran ${size.label}`" :aria-pressed="activePenSize === size.value" class="size-button" :class="{ 'size-button-active': activePenSize === size.value }" @click="activePenSize = size.value"><span :style="{ width: `${size.value + 2}px`, height: `${size.value + 2}px` }" /></button>
        </div>
        <div v-if="tool === 'eraser'" class="flex gap-1" aria-label="Ukuran penghapus">
          <button v-for="size in eraserSizes" :key="size.value" type="button" :aria-label="`Penghapus ${size.label}`" :aria-pressed="activeEraserSize === size.value" class="size-button" :class="{ 'size-button-active': activeEraserSize === size.value }" @click="activeEraserSize = size.value"><span :style="{ width: `${Math.min(size.value / 3, 16)}px`, height: `${Math.min(size.value / 3, 16)}px` }" /></button>
        </div>
        <span class="toolbar-divider" />
        <div class="flex gap-1">
          <button type="button" title="Undo" aria-label="Undo" :disabled="!canUndo" class="board-tool" :class="canUndo ? 'bg-surface-container text-ink' : 'bg-surface-container text-ink/35'" @click="undo"><Undo2 class="h-4 w-4" /></button>
          <button type="button" title="Redo" aria-label="Redo" :disabled="!canRedo" class="board-tool" :class="canRedo ? 'bg-surface-container text-ink' : 'bg-surface-container text-ink/35'" @click="redo"><Redo2 class="h-4 w-4" /></button>
        </div>
        <span class="toolbar-divider" />
        <div class="flex items-center gap-1">
          <button type="button" aria-label="Perkecil" :disabled="navigationLocked" class="board-tool bg-surface-container text-ink disabled:opacity-40" @click="zoom(1 / 1.2)"><ZoomOut class="h-4 w-4" /></button>
          <span class="min-w-10 text-center text-[10px] font-black tabular-nums">{{ Math.round(view.k * 100) }}%</span>
          <button type="button" aria-label="Perbesar" :disabled="navigationLocked" class="board-tool bg-surface-container text-ink disabled:opacity-40" @click="zoom(1.2)"><ZoomIn class="h-4 w-4" /></button>
        </div>
        <span class="toolbar-divider" />
        <label class="inline-flex items-center gap-1.5 rounded-md bg-surface-container px-2 py-1.5 text-[9px] font-bold text-ink">
          <input v-model="lockNavigationWhileDrawing" type="checkbox" class="accent-primary">
          Kunci saat menulis
        </label>
        <button type="button" aria-label="Ciutkan toolbar" title="Ciutkan toolbar" class="board-tool bg-surface-container text-ink" @click="closeShapePopover(); toolbarMinimized = true">
          <svg viewBox="0 0 24 24" class="h-4 w-4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 5h18M8 16l4-4 4 4" /></svg>
          <span class="hidden sm:inline">Ciutkan</span>
        </button>
        <button type="button" aria-label="Bersihkan canvas" class="board-tool bg-manga-red-soft text-primary" @click="clearDialogOpen = true"><Trash2 class="h-4 w-4" /><span class="hidden sm:inline">Bersihkan</span></button>
      </div>
      <button v-else type="button" aria-label="Tampilkan toolbar" title="Tampilkan toolbar" class="absolute left-2 top-2 z-10 grid h-10 w-10 place-items-center rounded-lg border-2 border-ink bg-surface/95 text-ink manga-shadow-sm" @click="toolbarMinimized = false">
        <svg viewBox="0 0 24 24" class="h-5 w-5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 5h18M8 10l4 4 4-4" /></svg>
      </button>
      <p class="pointer-events-none absolute bottom-2 left-2 z-[1] rounded-md border border-ink/10 bg-surface/80 px-2 py-1 text-[9px] font-bold text-ink-muted backdrop-blur sm:bottom-3 sm:left-3">Papan disimpan lokal setelah memilih Simpan.</p>
    </div>

    <Teleport to="body">
      <Transition name="shape-popover">
        <section
          v-if="shapeMenuOpen"
          id="whiteboard-shape-picker"
          ref="shapePopover"
          role="dialog"
          aria-label="Pilih bentuk"
          :style="shapePopoverStyle"
          class="shape-popover fixed z-[140] overflow-y-auto rounded-xl border-2 border-ink bg-surface p-3 manga-shadow-lg"
          @keydown="onShapePopoverKeydown"
        >
          <p class="mb-2 text-[10px] font-bold text-ink-muted">Pilih ikon, lalu seret pada papan.</p>
          <div v-for="group in shapeGroups" :key="group" class="mb-3 last:mb-0">
            <h2 class="mb-1.5 px-1 text-[10px] font-black uppercase tracking-wider text-primary">{{ group }}</h2>
            <div class="grid grid-cols-6 gap-1.5">
              <button
                v-for="shape in WHITEBOARD_SHAPES.filter(item => item.group === group)"
                :key="shape.id"
                type="button"
                :aria-label="shape.label"
                :aria-pressed="activeShape === shape.id"
                class="shape-choice"
                :class="activeShape === shape.id ? 'shape-choice-active' : ''"
                @click="chooseShape(shape.id)"
              >
                <svg viewBox="0 0 32 32" class="h-7 w-7" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
                  <path v-for="(path, index) in createShapePreviewPath(shape.id)" :key="index" :d="path" />
                </svg>
              </button>
            </div>
          </div>
        </section>
      </Transition>
    </Teleport>

    <div v-if="exitDialogOpen" class="fixed inset-0 z-[95] flex items-end justify-center bg-ink/60 p-3 sm:items-center sm:p-4" @click.self="cancelExit">
      <section role="alertdialog" aria-modal="true" aria-labelledby="exit-board-title" aria-describedby="exit-board-description" class="w-full max-w-md rounded-xl border-2 border-ink bg-surface p-5 manga-shadow-lg">
        <div class="flex items-start gap-3">
          <div class="grid h-10 w-10 shrink-0 place-items-center rounded-lg border-2 border-ink bg-primary text-on-primary"><Save class="h-5 w-5" /></div>
          <div><h2 id="exit-board-title" class="font-bebas text-2xl uppercase text-ink">Perubahan Belum Disimpan</h2><p id="exit-board-description" class="mt-1 text-sm leading-relaxed text-ink-muted">Simpan perubahan sebelum keluar, atau buang perubahan sejak penyimpanan terakhir.</p></div>
        </div>
        <p v-if="boardError" role="alert" class="mt-3 rounded-md bg-error-container p-2 text-xs text-on-error-container">{{ boardError }}</p>
        <div class="mt-5 grid grid-cols-1 gap-2 border-t border-ink/10 pt-4 sm:grid-cols-3">
          <button type="button" class="rounded-lg border border-ink/25 bg-surface-container px-3 py-2.5 text-xs font-bold uppercase text-ink" @click="cancelExit">Batal</button>
          <button type="button" class="rounded-lg border-2 border-ink bg-manga-red-soft px-3 py-2.5 text-xs font-bold uppercase text-primary" @click="discardAndExit">Buang perubahan</button>
          <button type="button" :disabled="saveStatus === 'saving'" class="inline-flex items-center justify-center gap-1 rounded-lg border-2 border-ink bg-primary px-3 py-2.5 text-xs font-bold uppercase text-on-primary disabled:opacity-50" @click="saveAndExit">
            <LoaderCircle v-if="saveStatus === 'saving'" class="h-3.5 w-3.5 animate-spin" /><Save v-else class="h-3.5 w-3.5" /> Simpan
          </button>
        </div>
      </section>
    </div>

    <div v-if="clearDialogOpen" class="fixed inset-0 z-[90] flex items-center justify-center bg-ink/60 p-4" @click.self="clearDialogOpen = false">
      <section role="alertdialog" aria-modal="true" aria-labelledby="clear-title" aria-describedby="clear-description" class="w-full max-w-sm rounded-xl border-2 border-ink bg-surface p-5 manga-shadow-lg">
        <div class="flex items-start gap-3">
          <div class="grid h-10 w-10 shrink-0 place-items-center rounded-lg border-2 border-ink bg-primary text-on-primary"><Trash2 class="h-5 w-5" /></div>
          <div><h2 id="clear-title" class="font-bebas text-xl uppercase text-primary">Bersihkan Canvas?</h2><p id="clear-description" class="mt-1 text-xs leading-relaxed text-ink-muted">Semua goresan akan dihapus. Aksi ini dapat dibatalkan dengan Undo.</p></div>
        </div>
        <div class="mt-5 flex justify-end gap-2 border-t border-ink/10 pt-4">
          <button type="button" class="rounded-lg border border-ink/25 bg-surface-container px-4 py-2 text-xs font-bold uppercase text-ink" @click="clearDialogOpen = false">Batal</button>
          <button type="button" class="inline-flex items-center gap-1.5 rounded-lg border-2 border-ink bg-primary px-4 py-2 text-xs font-bold uppercase text-on-primary" @click="clearCanvas"><Trash2 class="h-3.5 w-3.5" />Hapus semua</button>
        </div>
      </section>
    </div>
  </section>
</template>

<style scoped>
.whiteboard-frame {
  background-image: radial-gradient(circle, #c4bcad 1.2px, transparent 1.9px);
  touch-action: none;
}

.whiteboard-canvas {
  touch-action: none;
}

.whiteboard-toolbar {
  box-shadow: 3px 4px 0 rgb(23 23 23 / 22%);
}

.shape-popover {
  box-shadow: 5px 6px 0 rgb(23 23 23 / 24%);
  overscroll-behavior: contain;
}

.shape-choice {
  display: grid;
  min-width: 44px;
  min-height: 44px;
  place-items: center;
  border: 1.5px solid rgb(23 23 23 / 24%);
  border-radius: 7px;
  background: #fff;
  color: #171717;
}

.shape-choice:hover,
.shape-choice:focus-visible {
  border-color: #d9363e;
  outline: 2px solid #d9363e;
  outline-offset: 1px;
}

.shape-choice-active {
  border-color: #d9363e;
  background: #fce8e7;
  color: #b4232b;
}

.object-control {
  display: grid;
  width: 30px;
  height: 30px;
  place-items: center;
  border: 2px solid #171717;
  border-radius: 7px;
  background: #fff;
  color: #171717;
  box-shadow: 2px 2px 0 rgb(23 23 23 / 25%);
  touch-action: manipulation;
}

.object-control-delete {
  background: #d9363e;
  color: #fff;
}

.object-resize-handle {
  width: 36px;
  height: 36px;
  cursor: nwse-resize;
  touch-action: none;
}

.shape-popover-enter-active,
.shape-popover-leave-active {
  transition: opacity 120ms ease, transform 120ms ease;
}

.shape-popover-enter-from,
.shape-popover-leave-to {
  opacity: 0;
  transform: translateY(5px) scale(0.98);
}

.board-tool {
  display: inline-flex;
  min-width: 34px;
  height: 34px;
  align-items: center;
  justify-content: center;
  gap: 5px;
  border: 1.5px solid rgb(23 23 23 / 25%);
  border-radius: 7px;
  padding: 0 7px;
  font-size: 10px;
  font-weight: 800;
}

.board-tool:disabled {
  cursor: not-allowed;
}

.color-swatch {
  width: 21px;
  height: 21px;
  border: 2px solid #171717;
  border-radius: 50%;
}

.color-swatch-active {
  outline: 2px solid #d9363e;
  outline-offset: 2px;
}

.size-button {
  display: grid;
  width: 29px;
  height: 30px;
  place-items: center;
  border: 1.5px solid rgb(23 23 23 / 25%);
  border-radius: 6px;
}

.size-button span {
  display: block;
  border-radius: 50%;
  background: #171717;
}

.size-button-active {
  border-color: #d9363e;
  background: #ffdad8;
}

.toolbar-divider {
  width: 1px;
  height: 25px;
  background: rgb(23 23 23 / 18%);
}

@media (max-width: 480px) {
  .whiteboard-toolbar {
    gap: 6px;
  }

  .board-tool {
    min-width: 31px;
    height: 31px;
    padding: 0 5px;
  }

  .color-swatch {
    width: 18px;
    height: 18px;
  }
}
</style>
