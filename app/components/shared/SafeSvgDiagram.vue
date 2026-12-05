<script setup lang="ts">
import { onMounted, ref, watch } from 'vue'

const props = defineProps<{ source: unknown }>()
const sanitized = ref('')

const allowedElements = new Set([
  'svg', 'g', 'path', 'line', 'polyline', 'polygon', 'rect', 'circle', 'ellipse',
  'text', 'tspan', 'defs', 'marker',
])
const allowedAttributes = new Set([
  'viewbox', 'width', 'height', 'x', 'y', 'x1', 'y1', 'x2', 'y2',
  'cx', 'cy', 'r', 'rx', 'ry', 'd', 'points', 'fill', 'stroke',
  'stroke-width', 'stroke-dasharray', 'stroke-linecap', 'stroke-linejoin',
  'stroke-opacity', 'fill-opacity', 'opacity', 'transform', 'text-anchor', 'font-size', 'font-weight', 'id',
  'dominant-baseline', 'markerwidth', 'markerheight', 'refx', 'refy',
  'orient', 'markerunits', 'marker-start', 'marker-mid', 'marker-end',
])

function isSafeAttribute(name: string, value: string): boolean {
  if (!allowedAttributes.has(name)) return false
  if (['fill', 'stroke'].includes(name)) {
    return /^(#[0-9a-f]{3,8}|none|black|white|red|blue|green|gray|grey|orange|purple|currentcolor)$/i.test(value.trim())
  }
  if (name.startsWith('marker-')) return /^url\(#[\w-]+\)$/.test(value.trim())
  if (name === 'id') return /^[\w-]{1,80}$/.test(value)
  if (name === 'd' || name === 'points' || name === 'transform' || name === 'viewbox') {
    return value.length <= 6000 && /^[\w\s.,()+\-eE/]+$/.test(value)
  }
  return value.length <= 100 && /^[\w\s.,%#\-]+$/.test(value)
}

function sanitize(source: unknown): string {
  if (typeof source !== 'string' || source.length > 20_000
    || /<!DOCTYPE|<!ENTITY|<\?xml-stylesheet/i.test(source)
    || typeof DOMParser === 'undefined') return ''
  const parsed = new DOMParser().parseFromString(source, 'image/svg+xml')
  const root = parsed.documentElement
  if (parsed.querySelector('parsererror')
    || root.localName.toLowerCase() !== 'svg'
    || (root.namespaceURI && root.namespaceURI !== 'http://www.w3.org/2000/svg')) return ''

  const cleanElement = (element: Element): boolean => {
    const tag = element.localName.toLowerCase()
    if (!allowedElements.has(tag)
      || (element.namespaceURI && element.namespaceURI !== 'http://www.w3.org/2000/svg')) {
      element.remove()
      return false
    }
    for (const attribute of [...element.attributes]) {
      const name = attribute.name.toLowerCase()
      if (!isSafeAttribute(name, attribute.value)) element.removeAttribute(attribute.name)
    }
    for (const child of [...element.children]) cleanElement(child)
    return true
  }

  if (!cleanElement(root)) return ''
  root.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
  root.removeAttribute('width')
  root.removeAttribute('height')
  root.setAttribute('preserveAspectRatio', 'xMidYMid meet')
  return new XMLSerializer().serializeToString(root)
}

function update() {
  sanitized.value = sanitize(props.source)
}

onMounted(update)
watch(() => props.source, update)
</script>

<template>
  <div v-if="sanitized" class="safe-svg-diagram" role="img" aria-label="Diagram matematika" v-html="sanitized" />
  <p v-else class="text-xs text-ink-muted">Diagram tidak dapat ditampilkan dengan aman.</p>
</template>

<style scoped>
.safe-svg-diagram :deep(svg) {
  display: block;
  width: 100%;
  max-height: 28rem;
  margin: 0 auto;
}
</style>
