<script setup lang="ts">
import { ArrowLeft } from '@lucide/vue'
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, type CSSProperties } from 'vue'
import {
  KNOWLEDGE_GRAPH_NODES,
  type KnowledgeGraphNode,
} from '~/data/knowledgeGraph'

definePageMeta({ layout: false })

useHead({
  link: [
    { rel: 'preconnect', href: 'https://fonts.googleapis.com' },
    { rel: 'preconnect', href: 'https://fonts.gstatic.com', crossorigin: '' },
    { rel: 'stylesheet', href: 'https://fonts.googleapis.com/css2?family=Archivo:wght@500;700;800;900&display=swap' },
  ],
})

interface PositionedNode extends KnowledgeGraphNode {
  x: number
  y: number
  tx: number
  ty: number
  s: number
  ts: number
  expanded: boolean
  placed: boolean
  width: number
  height: number
}

interface Viewport {
  x: number
  y: number
  k: number
}

interface PointerPosition {
  x: number
  y: number
}

interface DragState {
  sx: number
  sy: number
  vx: number
  vy: number
  moved: number
  target: EventTarget | null
}

const categoryFills = [
  ['#fff', '#111'],
  ['#111', '#fff'],
  ['#FFD9D6', '#111'],
  ['#E8E4DB', '#111'],
  ['#fff', '#111'],
  ['#111', '#fff'],
  ['#FFD9D6', '#111'],
  ['#E8E4DB', '#111'],
]
const categoryRadii = ['18px', '28px', '10px', '22px']
const categoryNumerals = '一二三四五六七八'

const stage = ref<HTMLElement | null>(null)
const panelElement = ref<HTMLElement | null>(null)
const viewportSize = ref({ width: 0, height: 0 })
const view = ref<Viewport>({ x: 0, y: 0, k: 1 })
const hintVisible = ref(true)
const reduceMotion = ref(false)
const selectedId = ref<string | null>(null)
const relatedIds = ref(new Set<string>())
const ancestorIds = ref(new Set<string>())
const nodes = reactive<PositionedNode[]>(KNOWLEDGE_GRAPH_NODES.map(node => ({
  ...node,
  x: 0,
  y: 0,
  tx: 0,
  ty: 0,
  s: 0,
  ts: 0,
  expanded: node.id === 'ichigo',
  placed: false,
  width: 0,
  height: 0,
})))
const nodeById = new Map(nodes.map(node => [node.id, node]))
const root = nodeById.get('ichigo')!
const primaryNodes = root.childIds
  .map(id => nodeById.get(id))
  .filter((node): node is PositionedNode => Boolean(node))
const selectedNode = computed(() => selectedId.value
  ? nodeById.get(selectedId.value) || null
  : null)
const categoryNode = computed(() => {
  const node = selectedNode.value
  if (!node) return null
  return node.categoryId ? nodeById.get(node.categoryId) || null : null
})
const panelCategory = computed(() => {
  const node = selectedNode.value
  if (!node) return ''
  if (node.level === 0) return 'Pusat'
  if (node.level === 1) return 'Kategori utama'
  return categoryNode.value?.name || 'UTBK'
})
const panelDescription = computed(() => {
  const node = selectedNode.value
  if (!node) return ''
  if (node.description) return node.description
  const parent = node.parentId ? nodeById.get(node.parentId) : null
  const prefix = parent ? `Bagian dari ${parent.name}. ` : ''
  return `${prefix}${node.childIds.length ? `Terdiri dari ${node.childIds.length} subtopik.` : 'Konsep spesifik.'}`
})
const panelRelatedNodes = computed(() => {
  const node = selectedNode.value
  if (!node) return []
  return node.relatedIds
    .map(id => nodeById.get(id))
    .filter((related): related is PositionedNode => Boolean(related))
})
const hierarchyEdges = nodes.filter(node => node.parentId)
const crossEdges = (() => {
  const pairs = new Set<string>()
  const edges: Array<{ source: PositionedNode; target: PositionedNode }> = []
  for (const node of nodes) {
    for (const relatedId of node.relatedIds) {
      const key = [node.id, relatedId].sort().join(':')
      if (pairs.has(key)) continue
      const target = nodeById.get(relatedId)
      if (!target) continue
      pairs.add(key)
      edges.push({ source: node, target })
    }
  }
  return edges
})()

const worldStyle = computed(() => ({
  transform: `translate(${view.value.x}px,${view.value.y}px) scale(${view.value.k})`,
}))
const stageStyle = computed(() => {
  const grid = 28 * view.value.k
  const radius = Math.max(0.7, 1.3 * view.value.k)
  return {
    backgroundImage: `radial-gradient(circle,#c4bcad ${radius}px,transparent ${radius + 0.7}px)`,
    backgroundSize: `${grid}px ${grid}px`,
    backgroundPosition: `${view.value.x}px ${view.value.y}px`,
  }
})

let width = 0
let height = 0
let viewAnimation = 0
let renderFrame = 0
let running = false
let drag: DragState | null = null
let pinch: { distance: number; scale: number } | null = null
const pointers = new Map<number, PointerPosition>()

function isVisible(node: PositionedNode): boolean {
  if (!node.parentId) return true
  const parent = nodeById.get(node.parentId)
  return Boolean(parent?.expanded && isVisible(parent))
}

function syncVisibility() {
  for (const node of nodes) node.ts = isVisible(node) ? 1 : 0
}

function nodeStyle(node: PositionedNode): CSSProperties {
  const dimmed = selectedId.value && !relatedIds.value.has(node.id) ? 0.4 : 1
  const style: CSSProperties = {
    transform: `translate(${node.x}px,${node.y}px) translate(-50%,-50%) scale(${0.35 + 0.65 * node.s})`,
    visibility: node.s < 0.02 ? 'hidden' : 'visible',
    pointerEvents: node.ts ? 'auto' : 'none',
    opacity: node.s * dimmed,
  }
  if (node.level === 1) {
    const index = primaryNodes.findIndex(category => category.id === node.id)
    const fill = categoryFills[index] || ['#fff', '#111']
    style.background = fill[0]
    style.color = fill[1]
    style.borderRadius = categoryRadii[index % categoryRadii.length]
  }
  return style
}

function nodeClasses(node: PositionedNode) {
  return [
    'node',
    `l${Math.min(node.level, 3)}`,
    {
      hk: node.level > 0 && node.childIds.length > 0,
      sel: selectedId.value === node.id,
    },
  ]
}

function edgePath(source: PositionedNode, target: PositionedNode, curve: number) {
  const dx = target.x - source.x
  const dy = target.y - source.y
  return `M${source.x} ${source.y}Q${(source.x + target.x) / 2 - dy * curve} ${(source.y + target.y) / 2 + dx * curve} ${target.x} ${target.y}`
}

function hierarchyEdgeStyle(node: PositionedNode) {
  const parent = node.parentId ? nodeById.get(node.parentId) : null
  if (!parent) return { opacity: 0 }
  const opacity = Math.min(node.s, parent.s)
  const active = selectedId.value && (
    selectedId.value === node.id
    || selectedId.value === parent.id
    || ancestorIds.value.has(node.id)
  )
  return {
    opacity: opacity < 0.02 ? 0 : opacity * (selectedId.value && !active ? 0.28 : 1),
  }
}

function crossEdgeStyle(source: PositionedNode, target: PositionedNode) {
  const opacity = Math.min(source.s, target.s)
  const active = selectedId.value === source.id || selectedId.value === target.id
  return {
    opacity: opacity < 0.02 ? 0 : opacity * (selectedId.value && !active ? 0.2 : 0.95),
  }
}

function getNodeSize(node: PositionedNode) {
  const element = stage.value?.querySelector<HTMLElement>(`[data-node-id="${node.id}"]`)
  return {
    width: element?.offsetWidth || node.width || 140,
    height: element?.offsetHeight || node.height || 48,
  }
}

function relax(list: PositionedNode[]) {
  if (!list.length) return
  const obstacles = nodes.filter(node => node.placed && isVisible(node))
  const gap = 18
  for (let iteration = 0; iteration < 160; iteration++) {
    let moved = false
    for (const a of list) {
      for (const b of obstacles) {
        if (a === b) continue
        const dx = a.tx - b.tx
        const dy = a.ty - b.ty
        const overlapX = (a.width + b.width) / 2 + gap - Math.abs(dx)
        const overlapY = (a.height + b.height) / 2 + gap - Math.abs(dy)
        if (overlapX <= 0 || overlapY <= 0) continue
        const bothMovable = list.includes(b)
        const factor = bothMovable ? 0.5 : 1
        moved = true
        if (overlapX < overlapY) {
          const direction = dx === 0 ? (a.id > b.id ? 1 : -1) : Math.sign(dx)
          a.tx += direction * overlapX * factor
          if (bothMovable) b.tx -= direction * overlapX * factor
        }
        else {
          const direction = dy === 0 ? (a.id > b.id ? 1 : -1) : Math.sign(dy)
          a.ty += direction * overlapY * factor
          if (bothMovable) b.ty -= direction * overlapY * factor
        }
      }
    }
    if (!moved) break
  }
}

function nodeExtent(node: PositionedNode, angle: number) {
  return node.width / 2 * Math.abs(Math.cos(angle))
    + node.height / 2 * Math.abs(Math.sin(angle))
}

function place(node: PositionedNode) {
  node.expanded = true
  const fresh = node.childIds
    .map(id => nodeById.get(id))
    .filter((child): child is PositionedNode => Boolean(child) && !child!.placed)
  if (!fresh.length) return fresh

  const parent = node.parentId ? nodeById.get(node.parentId) : null
  const baseAngle = node.level === 1
    ? Math.atan2(node.ty, node.tx)
    : parent
      ? Math.atan2(node.ty - parent.ty, node.tx - parent.tx)
      : 0
  const childCount = node.childIds.length
  const span = Math.min(Math.PI * 0.85, childCount * 0.62)

  node.childIds.forEach((childId, index) => {
    const child = nodeById.get(childId)
    if (!child || child.placed) return
    const angle = childCount > 1
      ? baseAngle + (index - (childCount - 1) / 2) * span / (childCount - 1)
      : baseAngle
    const distance = nodeExtent(node, angle)
      + nodeExtent(child, angle)
      + (node.level === 1 ? 95 : 72)
    child.x = node.x
    child.y = node.y
    child.tx = node.tx + Math.cos(angle) * distance
    child.ty = node.ty + Math.sin(angle) * distance
    child.placed = true
  })
  return fresh
}

function expand(node: PositionedNode) {
  const fresh = place(node)
  syncVisibility()
  relax(fresh)
  kick()
}

function collapse(node: PositionedNode) {
  node.expanded = false
  syncVisibility()
  const selected = selectedNode.value
  if (selected && !isVisible(selected)) select(node, false)
  kick()
}

function toggle(node: PositionedNode) {
  if (node.expanded) collapse(node)
  else expand(node)
}

function syncHighlights(node: PositionedNode) {
  const ancestors = new Set<string>()
  let parentId = node.parentId
  while (parentId) {
    ancestors.add(parentId)
    parentId = nodeById.get(parentId)?.parentId || null
  }
  ancestorIds.value = ancestors
  const related = new Set<string>([node.id, ...ancestors, ...node.childIds])
  node.relatedIds.forEach(id => related.add(id))
  relatedIds.value = related
}

function partners(node: PositionedNode) {
  return node.relatedIds
    .map(id => nodeById.get(id))
    .filter((related): related is PositionedNode => Boolean(related))
}

async function focus(node: PositionedNode) {
  await nextTick()
  const scale = Math.max(view.value.k, 0.8)
  const panelHeight = width < 768 && selectedId.value
    ? panelElement.value?.offsetHeight || 0
    : 0
  const centerY = (height - panelHeight) / 2 + (width < 768 ? 30 : 0)
  animateView({
    k: scale,
    x: width / 2 - node.tx * scale,
    y: centerY - node.ty * scale,
  })
}

function select(node: PositionedNode, shouldFocus = true) {
  selectedId.value = node.id
  syncHighlights(node)
  if (shouldFocus) focus(node)
  kick()
}

function deselect() {
  selectedId.value = null
  relatedIds.value = new Set()
  ancestorIds.value = new Set()
  kick()
}

async function reveal(node: PositionedNode) {
  const chain: PositionedNode[] = []
  let parentId = node.parentId
  while (parentId) {
    const parent = nodeById.get(parentId)
    if (!parent) break
    chain.unshift(parent)
    parentId = parent.parentId
  }
  chain.forEach(parent => {
    if (!parent.expanded) expand(parent)
  })
  await nextTick()
  select(node)
}

function tap(node: PositionedNode, onBadge: boolean) {
  if (onBadge && node.childIds.length && node.level > 0) {
    toggle(node)
    select(node, false)
    return
  }
  if (node.childIds.length && !node.expanded && node.level > 0) expand(node)
  select(node)
}

function panelToggle() {
  const node = selectedNode.value
  if (!node) return
  toggle(node)
  select(node, false)
  window.setTimeout(() => {
    const current = selectedNode.value
    if (current) focus(current)
  }, 0)
}

function getOverviewView(): Viewport {
  let maxX = 1
  let maxY = 1
  for (const node of primaryNodes) {
    maxX = Math.max(maxX, Math.abs(node.tx) + node.width / 2 + 12)
    maxY = Math.max(maxY, Math.abs(node.ty) + node.height / 2 + 12)
  }
  const scale = Math.max(0.62, Math.min(
    (width - 16) / (2 * maxX),
    (height - 190) / (2 * maxY),
  ) * 0.98)
  const panelHeight = width < 768 && selectedId.value
    ? panelElement.value?.offsetHeight || 0
    : 0
  return {
    k: Math.min(scale, 1),
    x: width / 2,
    y: (height - panelHeight) / 2 + (width < 768 ? 24 : 0),
  }
}

function animateView(target: Viewport, duration = 550) {
  cancelAnimationFrame(viewAnimation)
  if (reduceMotion.value || duration <= 0) {
    view.value = { ...target }
    return
  }
  const from = { ...view.value }
  const startedAt = performance.now()
  const frame = (time: number) => {
    let progress = Math.min(1, (time - startedAt) / duration)
    progress = 1 - (1 - progress) ** 3
    view.value = {
      x: from.x + (target.x - from.x) * progress,
      y: from.y + (target.y - from.y) * progress,
      k: from.k * (target.k / from.k) ** progress,
    }
    if (progress < 1) viewAnimation = requestAnimationFrame(frame)
  }
  viewAnimation = requestAnimationFrame(frame)
}

function backToCenter() {
  animateView(getOverviewView(), 650)
}

function clampScale(scale: number) {
  return Math.min(2.5, Math.max(0.25, scale))
}

function zoomAt(x: number, y: number, factor: number) {
  const nextScale = clampScale(view.value.k * factor)
  const ratio = nextScale / view.value.k
  view.value = {
    x: x - (x - view.value.x) * ratio,
    y: y - (y - view.value.y) * ratio,
    k: nextScale,
  }
}

function zoomBy(factor: number) {
  animateView({
    k: clampScale(view.value.k * factor),
    x: width / 2 - (width / 2 - view.value.x) * factor,
    y: height / 2 - (height / 2 - view.value.y) * factor,
  }, 250)
}

function distance(a: PointerPosition, b: PointerPosition) {
  return Math.hypot(a.x - b.x, a.y - b.y)
}

function onPointerDown(event: PointerEvent) {
  cancelAnimationFrame(viewAnimation)
  hintVisible.value = false
  stage.value?.setPointerCapture(event.pointerId)
  pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
  if (pointers.size === 1) {
    drag = {
      sx: event.clientX,
      sy: event.clientY,
      vx: view.value.x,
      vy: view.value.y,
      moved: 0,
      target: event.target,
    }
  }
  else if (pointers.size === 2) {
    if (drag) drag.moved = 99
    const [first, second] = [...pointers.values()]
    if (first && second) pinch = { distance: distance(first, second), scale: view.value.k }
  }
}

function onPointerMove(event: PointerEvent) {
  if (!pointers.has(event.pointerId)) return
  pointers.set(event.pointerId, { x: event.clientX, y: event.clientY })
  if (pointers.size === 2 && pinch) {
    const [first, second] = [...pointers.values()]
    if (!first || !second) return
    const nextScale = clampScale(pinch.scale * distance(first, second) / pinch.distance)
    zoomAt((first.x + second.x) / 2, (first.y + second.y) / 2, nextScale / view.value.k)
  }
  else if (drag && pointers.size === 1) {
    const deltaX = event.clientX - drag.sx
    const deltaY = event.clientY - drag.sy
    drag.moved = Math.max(drag.moved, Math.hypot(deltaX, deltaY))
    if (drag.moved > 6) {
      view.value = {
        ...view.value,
        x: drag.vx + deltaX,
        y: drag.vy + deltaY,
      }
    }
  }
}

function onPointerUp(event: PointerEvent) {
  if (!pointers.has(event.pointerId)) return
  if (event.type === 'pointerup' && pointers.size === 1 && drag && drag.moved <= 6) {
    const target = drag.target
    const element = target instanceof Element ? target.closest<HTMLElement>('.node') : null
    if (element) {
      const node = nodeById.get(element.dataset.nodeId || '')
      if (node) tap(node, target instanceof Element && Boolean(target.closest('.xb')))
    }
    else if (selectedNode.value) deselect()
  }
  pointers.delete(event.pointerId)
  if (pointers.size < 2) pinch = null
  if (!pointers.size) drag = null
  else if (pointers.size === 1) {
    const remaining = [...pointers.values()][0]
    if (!remaining) return
    drag = {
      sx: remaining.x,
      sy: remaining.y,
      vx: view.value.x,
      vy: view.value.y,
      moved: 99,
      target: stage.value,
    }
  }
}

function onWheel(event: WheelEvent) {
  event.preventDefault()
  cancelAnimationFrame(viewAnimation)
  zoomAt(
    event.clientX,
    event.clientY,
    Math.exp(-event.deltaY * (event.ctrlKey ? 0.01 : 0.0015)),
  )
}

function onNodeKeydown(event: KeyboardEvent, node: PositionedNode) {
  if (event.key === 'Enter' || event.key === ' ') {
    event.preventDefault()
    tap(node, false)
  }
}

function onPanelKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && selectedNode.value) deselect()
}

function animateNodes() {
  let moving = false
  for (const node of nodes) {
    const ease = (current: number, target: number, amount: number) => {
      const delta = target - current
      return Math.abs(delta) < 0.4 ? target : current + delta * amount
    }
    node.x = ease(node.x, node.tx, reduceMotion.value ? 1 : 0.18)
    node.y = ease(node.y, node.ty, reduceMotion.value ? 1 : 0.18)
    node.s = Math.abs(node.ts - node.s) < 0.02
      ? node.ts
      : node.s + (node.ts - node.s) * (reduceMotion.value ? 1 : 0.2)
    if (node.x !== node.tx || node.y !== node.ty || node.s !== node.ts) moving = true
  }
  return moving
}

function renderLoop() {
  if (animateNodes()) renderFrame = requestAnimationFrame(renderLoop)
  else running = false
}

function kick() {
  if (running) return
  running = true
  renderFrame = requestAnimationFrame(renderLoop)
}

function initializeGraph() {
  for (const node of nodes) {
    const element = stage.value?.querySelector<HTMLElement>(`[data-node-id="${node.id}"]`)
    node.width = element?.offsetWidth || 140
    node.height = element?.offsetHeight || 48
  }

  const portrait = width < height
  const radius = [300, 340, 310, 350, 305, 345, 315, 335]
  const offset = [-8, 6, -5, 9, -7, 5, -9, 7]
  root.placed = true
  primaryNodes.forEach((node, index) => {
    const angle = (-90 + index * 45 + offset[index]!) * Math.PI / 180
    node.tx = Math.cos(angle) * radius[index]! * (portrait ? 0.62 : 1.15)
    node.ty = Math.sin(angle) * radius[index]! * (portrait ? 1.22 : 0.92)
    node.placed = true
  })
  relax(primaryNodes)
  syncVisibility()
  root.x = root.tx = 0
  root.y = root.ty = 0
  view.value = getOverviewView()
  kick()
}

function onResize() {
  width = window.innerWidth
  height = window.innerHeight
  viewportSize.value = { width, height }
}

onMounted(async () => {
  width = window.innerWidth
  height = window.innerHeight
  viewportSize.value = { width, height }
  reduceMotion.value = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  await nextTick()
  initializeGraph()
  window.addEventListener('resize', onResize)
  window.addEventListener('keydown', onPanelKeydown)
})

onBeforeUnmount(() => {
  cancelAnimationFrame(viewAnimation)
  cancelAnimationFrame(renderFrame)
  window.removeEventListener('resize', onResize)
  window.removeEventListener('keydown', onPanelKeydown)
})
</script>

<template>
  <main
    ref="stage"
    class="graph-stage"
    :style="stageStyle"
    aria-label="Peta eksplorasi pengetahuan UTBK"
    @pointerdown="onPointerDown"
    @pointermove="onPointerMove"
    @pointerup="onPointerUp"
    @pointercancel="onPointerUp"
    @wheel="onWheel"
  >
    <div class="graph-world" :style="worldStyle">
      <svg class="graph-edges" aria-hidden="true">
        <path
          v-for="node in hierarchyEdges"
          :key="`edge-${node.id}`"
          :d="edgePath(nodeById.get(node.parentId!)!, node, 0.14 * (node.level % 2 ? 1 : -1))"
          class="edge"
          :class="{ act: selectedId === node.id || selectedId === node.parentId || ancestorIds.has(node.id) }"
          :style="hierarchyEdgeStyle(node)"
        />
        <path
          v-for="edge in crossEdges"
          :key="`cross-${edge.source.id}-${edge.target.id}`"
          :d="edgePath(edge.source, edge.target, 0.3)"
          class="edge cross"
          :class="{ act: selectedId === edge.source.id || selectedId === edge.target.id }"
          :style="crossEdgeStyle(edge.source, edge.target)"
        />
      </svg>

      <div
        v-for="node in nodes"
        :key="node.id"
        :data-node-id="node.id"
        :data-x="node.expanded ? '1' : '0'"
        class="node"
        :class="nodeClasses(node)"
        :style="nodeStyle(node)"
        role="button"
        :tabindex="node.ts ? 0 : -1"
        :aria-label="node.name"
        :aria-expanded="node.childIds.length ? node.expanded : undefined"
        @keydown="onNodeKeydown($event, node)"
      >
        <template v-if="node.level === 0">
          <small>いちご · UTBK</small>
          <b>ICHIGO</b>
        </template>
        <template v-else-if="node.level === 1">
          <i class="kj">{{ categoryNumerals[primaryNodes.findIndex(category => category.id === node.id)] }}</i>
          <span>{{ node.name }}</span>
        </template>
        <span v-else>{{ node.name }}</span>
        <span
          v-if="node.childIds.length && node.level > 0"
          class="xb"
          :data-c="`+${node.childIds.length}`"
          aria-hidden="true"
        />
      </div>
    </div>
  </main>

  <div class="graph-title" aria-label="Judul Knowledge Graph">
    <div class="graph-label">
      <span class="graph-label-kanji">知識</span>
      <span>UTBK-SNBT<br>KNOWLEDGE GRAPH</span>
    </div>
    <p v-if="hintVisible" class="graph-hint">
      Seret · cubit · ketuk node; badge + membuka konsep detail
    </p>
    <NuxtLink to="/" class="btn red graph-back-link" aria-label="Kembali ke beranda">
      <ArrowLeft class="h-4 w-4" />
      Kembali
    </NuxtLink>
  </div>

  <div class="graph-controls">
    <button type="button" class="btn red" aria-label="Back to Center" @click="backToCenter">
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" aria-hidden="true">
        <circle cx="12" cy="12" r="3.5" />
        <circle cx="12" cy="12" r="8.5" />
        <path d="M12 1v4M12 19v4M1 12h4M19 12h4" />
      </svg>
      Back to Center
    </button>
    <div class="zoom-row">
      <button type="button" class="btn sq" aria-label="Zoom out" @click="zoomBy(1 / 1.3)">−</button>
      <span class="zoom-label">{{ Math.round(view.k * 100) }}%</span>
      <button type="button" class="btn sq" aria-label="Zoom in" @click="zoomBy(1.3)">+</button>
    </div>
  </div>

  <aside
    ref="panelElement"
    class="graph-panel"
    :data-open="selectedNode ? '1' : '0'"
    aria-live="polite"
    :aria-hidden="!selectedNode"
    :inert="!selectedNode"
    @pointerdown.stop
    @wheel.stop
  >
    <template v-if="selectedNode">
      <div class="panel-top-line" />
      <div class="panel-content">
        <div class="panel-heading">
          <div>
            <p class="panel-eyebrow">LV {{ selectedNode.level + 1 }} · {{ panelCategory }}</p>
            <h2 class="panel-title">{{ selectedNode.name }}</h2>
          </div>
          <button type="button" class="btn sq panel-close" aria-label="Tutup panel" @click="deselect">✕</button>
        </div>
        <p class="panel-description">{{ panelDescription }}</p>

        <div v-if="selectedNode.level > 0" class="panel-status">
          <span class="chip chip-neutral" aria-label="Status progres belum tersedia">
            Progres belum terhubung
          </span>
        </div>

        <template v-if="selectedNode.childIds.length">
          <p class="panel-section-label">SUBTOPIK</p>
          <div class="panel-chip-list">
            <button
              v-for="childId in selectedNode.childIds"
              :key="childId"
              type="button"
              class="chip"
              @click="reveal(nodeById.get(childId)!)"
            >
              {{ nodeById.get(childId)?.name }}
            </button>
          </div>
        </template>

        <template v-if="panelRelatedNodes.length">
          <p class="panel-section-label">TERKAIT ⇢</p>
          <div class="panel-chip-list">
            <button
              v-for="related in panelRelatedNodes"
              :key="related.id"
              type="button"
              class="chip chip-related"
              @click="reveal(related)"
            >
              {{ related.name }}
            </button>
          </div>
        </template>

        <button
          v-if="selectedNode.childIds.length && selectedNode.level > 0"
          type="button"
          class="btn panel-toggle"
          :class="{ red: !selectedNode.expanded }"
          @click="panelToggle"
        >
          {{ selectedNode.expanded ? 'Tutup cabang' : 'Buka cabang' }}
        </button>
      </div>
    </template>
  </aside>
</template>

<style>
:root {
  --graph-red: #e3262e;
  --graph-ink: #111;
  --graph-paper: #fbf8f2;
  color-scheme: light;
}

.graph-stage {
  position: fixed;
  inset: 0;
  overflow: hidden;
  background-color: var(--graph-paper);
  color: var(--graph-ink);
  cursor: grab;
  touch-action: none;
  -webkit-tap-highlight-color: transparent;
}

.graph-stage:active {
  cursor: grabbing;
}

.graph-world {
  position: absolute;
  top: 0;
  left: 0;
  transform-origin: 0 0;
  will-change: transform;
}

.graph-edges {
  position: absolute;
  top: 0;
  left: 0;
  width: 1px;
  height: 1px;
  overflow: visible;
  pointer-events: none;
}

.edge {
  fill: none;
  stroke: var(--graph-ink);
  stroke-width: 3;
  stroke-linecap: round;
}

.edge.act {
  stroke: var(--graph-red);
  stroke-width: 4.5;
}

.edge.cross {
  stroke: #8f8777;
  stroke-width: 2;
  stroke-dasharray: 2 9;
}

.edge.cross.act {
  stroke: var(--graph-red);
}

.node {
  position: absolute;
  top: 0;
  left: 0;
  box-sizing: border-box;
  width: max-content;
  border: 3px solid var(--graph-ink);
  background: #fff;
  --node-shadow: 3px;
  box-shadow: var(--node-shadow) var(--node-shadow) 0 var(--graph-ink);
  color: var(--graph-ink);
  cursor: pointer;
  font-family: Archivo, system-ui, "Segoe UI", sans-serif;
  font-weight: 800;
  line-height: 1.15;
  text-align: center;
  user-select: none;
  -webkit-user-select: none;
  outline: none;
  transition: box-shadow 0.15s;
}

.node:hover {
  box-shadow: calc(var(--node-shadow) + 2px) calc(var(--node-shadow) + 2px) 0 var(--graph-ink);
}

.node.sel {
  box-shadow: var(--node-shadow) var(--node-shadow) 0 var(--graph-red);
  outline: 3px solid var(--graph-red);
  outline-offset: 3px;
}

.node:focus-visible {
  outline: 3px solid var(--graph-red);
  outline-offset: 3px;
}

.node.l0 {
  display: flex;
  width: 150px;
  height: 150px;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  overflow: visible;
  border-width: 5px;
  border-radius: 38px;
  background: var(--graph-red);
  --node-shadow: 8px;
  color: #fff;
}

.node.l0::after {
  position: absolute;
  right: 6px;
  bottom: 6px;
  width: 64px;
  height: 64px;
  border-radius: 0 0 30px 0;
  background: radial-gradient(rgba(255, 255, 255, 0.35) 1.6px, transparent 2px) 0 0 / 7px 7px;
  content: "";
  -webkit-mask: linear-gradient(135deg, transparent 35%, #000);
  mask: linear-gradient(135deg, transparent 35%, #000);
  pointer-events: none;
}

.node.l0 small {
  font-size: 10px;
  font-weight: 700;
  letter-spacing: 0.18em;
}

.node.l0 b {
  margin-top: 2px;
  font-size: 27px;
  font-weight: 900;
  letter-spacing: 0.04em;
}

.node.l1 {
  display: flex;
  max-width: 158px;
  align-items: center;
  gap: 8px;
  padding: 10px 14px;
  border-width: 3.5px;
  --node-shadow: 5px;
  font-size: 14px;
  text-align: left;
}

.kj {
  display: grid;
  width: 22px;
  height: 22px;
  flex: none;
  place-items: center;
  border: 2px solid var(--graph-ink);
  border-radius: 50%;
  background: var(--graph-red);
  color: #fff;
  font-size: 11px;
  font-style: normal;
  font-weight: 900;
}

.node.l2 {
  display: grid;
  max-width: 140px;
  min-height: 34px;
  place-items: center;
  padding: 8px 12px;
  border-radius: 12px;
  font-size: 12.5px;
}

.node.l3 {
  display: grid;
  max-width: 136px;
  min-height: 32px;
  place-items: center;
  padding: 7px 12px;
  border-width: 2.5px;
  border-radius: 999px;
  background: #f6f2ea;
  --node-shadow: 2px;
  font-size: 11.5px;
  font-weight: 700;
}

.xb,
.sb {
  position: absolute;
  display: none;
  place-items: center;
  border: 2px solid var(--graph-ink);
  border-radius: 50%;
  background: #fff;
  color: var(--graph-ink);
  font-size: 10px;
  font-weight: 900;
  line-height: 1;
}

.xb {
  right: -11px;
  bottom: -11px;
  min-width: 20px;
  height: 20px;
  padding: 0 4px;
  border-radius: 999px;
}

.xb::after {
  content: attr(data-c);
}

.node[data-x="1"] .xb {
  background: var(--graph-ink);
  color: #fff;
}

.node[data-x="1"] .xb::after {
  content: "−";
}

.node.hk .xb {
  display: grid;
}

.sb {
  top: -9px;
  right: -9px;
  width: 18px;
  height: 18px;
}

.node[data-st="1"] .sb {
  display: grid;
  background: linear-gradient(90deg, var(--graph-red) 50%, #fff 50%);
}

.node[data-st="2"] .sb {
  display: grid;
  background: var(--graph-ink);
  color: #fff;
}

.node[data-st="2"] .sb::after {
  content: "✓";
}

.graph-title,
.graph-controls {
  position: fixed;
  z-index: 20;
  top: calc(env(safe-area-inset-top, 0px) + 12px);
}

.graph-title {
  left: 12px;
  width: min(230px, calc(100vw - 184px));
  pointer-events: none;
}

.graph-label {
  display: inline-flex;
  align-items: center;
  gap: 8px;
  padding: 6px 10px;
  border-radius: 8px;
  background: #000;
  box-shadow: 3px 3px 0 var(--graph-red);
  color: #fff;
  font-size: 10px;
  font-weight: 900;
  letter-spacing: 0.12em;
  line-height: 1.25;
}

.graph-label-kanji {
  font-size: 14px;
  letter-spacing: 0;
  line-height: 1;
}

.graph-hint {
  max-width: 140px;
  margin: 8px 0 0;
  color: #737373;
  font-size: 11px;
  font-weight: 700;
  line-height: 1.35;
}

.graph-back-link {
  min-height: 34px;
  margin-top: 8px;
  padding: 6px 10px;
  border-width: 2px;
  border-radius: 9px;
  font-size: 10px;
  pointer-events: auto;
  text-decoration: none;
}

.graph-controls {
  right: 12px;
  display: flex;
  align-items: flex-end;
  flex-direction: column;
  gap: 8px;
}

.btn {
  display: inline-flex;
  align-items: center;
  gap: 6px;
  padding: 8px 12px;
  border: 3px solid var(--graph-ink);
  border-radius: 12px;
  background: #fff;
  box-shadow: 3px 3px 0 var(--graph-ink);
  color: var(--graph-ink);
  cursor: pointer;
  font-family: Archivo, system-ui, "Segoe UI", sans-serif;
  font-size: 12px;
  font-weight: 800;
  transition: transform 0.1s, box-shadow 0.1s;
}

.btn:active {
  transform: translate(2px, 2px);
  box-shadow: 1px 1px 0 var(--graph-ink);
}

.btn.red {
  background: var(--graph-red);
  color: #fff;
}

.btn.sq {
  width: 38px;
  height: 38px;
  justify-content: center;
  padding: 0;
  font-size: 18px;
}

.zoom-row {
  display: flex;
  align-items: center;
  gap: 6px;
}

.zoom-label {
  min-width: 46px;
  padding: 8px 4px;
  border: 3px solid #000;
  border-radius: 8px;
  background: #fff;
  font-size: 12px;
  font-weight: 900;
  text-align: center;
}

.graph-panel {
  position: fixed;
  z-index: 30;
  right: 0;
  bottom: 0;
  left: 0;
  max-height: 46vh;
  overflow: auto;
  padding-bottom: env(safe-area-inset-bottom, 0px);
  border: 3px solid var(--graph-ink);
  border-bottom: 0;
  border-radius: 22px 22px 0 0;
  background: #fff;
  box-shadow: 0 -5px 0 var(--graph-red);
  transform: translateY(110%);
  transition: transform 0.35s cubic-bezier(0.2, 0.8, 0.2, 1);
}

.graph-panel[data-open="1"] {
  transform: none;
}

.panel-top-line {
  height: 14px;
  border-bottom: 3px solid var(--graph-ink);
  background: radial-gradient(var(--graph-red) 1.4px, transparent 1.7px) 0 0 / 6px 6px;
}

.panel-content {
  padding: 12px 16px 16px;
  font-family: Archivo, system-ui, "Segoe UI", sans-serif;
}

.panel-heading {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 12px;
}

.panel-eyebrow,
.panel-section-label {
  margin: 0;
  font-size: 10px;
  font-weight: 900;
  letter-spacing: 0.13em;
  text-transform: uppercase;
}

.panel-eyebrow {
  color: var(--graph-red);
}

.panel-title {
  margin: 2px 0 0;
  font-size: 20px;
  font-weight: 900;
  line-height: 1.2;
}

.panel-close {
  width: 34px !important;
  height: 34px !important;
  flex: none;
  font-size: 14px !important;
}

.panel-description {
  margin: 6px 0 0;
  color: #404040;
  font-size: 14px;
  font-weight: 500;
  line-height: 1.4;
}

.panel-status {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
  margin-top: 12px;
}

.chip {
  padding: 3px 10px;
  border: 2.5px solid var(--graph-ink);
  border-radius: 999px;
  background: #fff;
  box-shadow: 2px 2px 0 var(--graph-ink);
  color: var(--graph-ink);
  cursor: pointer;
  font-family: Archivo, system-ui, "Segoe UI", sans-serif;
  font-size: 12px;
  font-weight: 700;
}

.chip:active {
  transform: translate(1px, 1px);
  box-shadow: 1px 1px 0 var(--graph-ink);
}

.chip-neutral {
  border-color: #8f8777;
  box-shadow: 2px 2px 0 #c4bcad;
  color: #6f685c;
  cursor: default;
}

.chip-related {
  border-style: dashed;
}

.panel-section-label {
  margin: 12px 0 6px;
}

.panel-chip-list {
  display: flex;
  flex-wrap: wrap;
  gap: 6px;
}

.panel-toggle {
  margin-top: 12px;
}

@media (min-width: 768px) {
  .graph-panel {
    right: auto;
    bottom: 20px;
    left: 20px;
    width: 380px;
    max-height: 72vh;
    border-bottom: 3px solid var(--graph-ink);
    border-radius: 20px;
    box-shadow: 6px 6px 0 var(--graph-ink);
    transform: translateY(140%);
  }

  .graph-panel[data-open="1"] {
    transform: none;
  }
}

@media (max-width: 370px) {
  .graph-title {
    width: calc(100vw - 158px);
  }

  .graph-label {
    gap: 5px;
    padding: 6px 7px;
    font-size: 8px;
  }

  .graph-back-link {
    padding: 5px 7px;
    font-size: 9px;
  }

  .graph-controls .btn {
    padding-right: 8px;
    padding-left: 8px;
    font-size: 10px;
  }
}

@media (prefers-reduced-motion: reduce) {
  .graph-panel,
  .node {
    transition: none;
  }
}
</style>
