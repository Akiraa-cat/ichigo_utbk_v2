<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { BookOpen, Calculator, Ellipsis, FolderOpen, GitBranch, Languages, PenLine } from '@lucide/vue'

const props = defineProps({
  placement: { type: String, default: 'bottom' },
})

const route = useRoute()
const root = ref(null)
const isOpen = ref(false)
function isRouteActive(path) {
  return route.path === path || route.path.startsWith(`${path}/`)
}
const isActive = computed(() => isRouteActive('/kalkulator') ||
  isRouteActive('/mini-exam') ||
  isRouteActive('/data') ||
  isRouteActive('/vocabularies') ||
  isRouteActive('/kata-baku') ||
  isRouteActive('/knowledge-graph') ||
  isRouteActive('/question-library') ||
  isRouteActive('/whiteboard'))
const menuPosition = computed(() => props.placement === 'top'
  ? 'bottom-full right-0 mb-2'
  : 'right-0 top-full mt-2')

function closeOnOutsideClick(event) {
  if (isOpen.value && root.value && !root.value.contains(event.target)) isOpen.value = false
}

function closeOnEscape(event) {
  if (event.key === 'Escape' && isOpen.value) {
    isOpen.value = false
    root.value?.querySelector('button[aria-haspopup="menu"]')?.focus()
  }
}

function handleMenuKeydown(event) {
  const items = [...(root.value?.querySelectorAll('[role="menuitem"]') || [])]
  if (!items.length) return
  const currentIndex = items.indexOf(document.activeElement)
  let nextIndex = currentIndex
  if (event.key === 'ArrowDown') nextIndex = (currentIndex + 1 + items.length) % items.length
  else if (event.key === 'ArrowUp') nextIndex = (currentIndex - 1 + items.length) % items.length
  else if (event.key === 'Home') nextIndex = 0
  else if (event.key === 'End') nextIndex = items.length - 1
  else return
  event.preventDefault()
  items[nextIndex]?.focus()
}

watch(isOpen, async (value) => {
  if (!value) return
  await nextTick()
  root.value?.querySelector('[role="menuitem"]')?.focus()
})

watch(() => route.fullPath, () => {
  isOpen.value = false
})

onMounted(() => {
  document.addEventListener('pointerdown', closeOnOutsideClick)
  document.addEventListener('keydown', closeOnEscape)
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', closeOnOutsideClick)
  document.removeEventListener('keydown', closeOnEscape)
})
</script>

<template>
  <div ref="root" class="relative">
    <button
      type="button"
      aria-haspopup="menu"
      :aria-expanded="isOpen"
      :class="[
        isActive ? 'bg-primary text-on-primary' : 'text-ink-muted hover:text-ink hover:bg-surface-container',
        props.placement === 'top'
          ? 'min-h-[48px] w-full flex-col gap-0 px-0 py-1 text-[9px] leading-none'
          : 'px-3.5 py-2',
      ]"
      class="flex items-center justify-center gap-1 rounded-lg text-xs uppercase tracking-wider font-bold whitespace-nowrap transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      @click="isOpen = !isOpen"
    >
      <Ellipsis class="h-5 w-5" />
      <span>Lainnya</span>
    </button>
    <Transition
      enter-active-class="transition duration-150 ease-out"
      leave-active-class="transition duration-100 ease-in"
      enter-from-class="opacity-0 -translate-y-1 scale-[0.98]"
      leave-to-class="opacity-0 -translate-y-1 scale-[0.98]"
    >
      <div
        v-if="isOpen"
        role="menu"
        aria-label="Menu lainnya"
        :class="menuPosition"
        class="absolute z-[60] min-w-max rounded-xl border-2 border-ink bg-surface p-1.5 shadow-[3px_4px_0_rgba(23,23,23,.22)]"
        @keydown="handleMenuKeydown"
      >
        <NuxtLink
          to="/mini-exam"
          role="menuitem"
          :aria-current="isRouteActive('/mini-exam') ? 'page' : undefined"
          :class="isRouteActive('/mini-exam') ? 'bg-manga-red-soft text-manga-red-dark' : 'text-ink hover:bg-manga-red-soft'"
          class="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-bold transition-colors focus-visible:bg-manga-red-soft focus-visible:outline-none"
          @click="isOpen = false"
        >
          <BookOpen class="h-4 w-4 text-primary" />
          Mini Exam
        </NuxtLink>
        <NuxtLink
          to="/data"
          role="menuitem"
          :aria-current="isRouteActive('/data') ? 'page' : undefined"
          :class="isRouteActive('/data') ? 'bg-manga-red-soft text-manga-red-dark' : 'text-ink hover:bg-manga-red-soft'"
          class="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-bold transition-colors focus-visible:bg-manga-red-soft focus-visible:outline-none"
          @click="isOpen = false"
        >
          <FolderOpen class="h-4 w-4 text-primary" />
          Data
        </NuxtLink>
        <NuxtLink
          to="/kalkulator"
          role="menuitem"
          :aria-current="isRouteActive('/kalkulator') ? 'page' : undefined"
          :class="isRouteActive('/kalkulator') ? 'bg-manga-red-soft text-manga-red-dark' : 'text-ink hover:bg-manga-red-soft'"
          class="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-bold transition-colors focus-visible:bg-manga-red-soft focus-visible:outline-none"
          @click="isOpen = false"
        >
          <Calculator class="h-4 w-4 text-primary" />
          Kalkulator
        </NuxtLink>
        <NuxtLink
          to="/vocabularies"
          role="menuitem"
          :aria-current="isRouteActive('/vocabularies') ? 'page' : undefined"
          :class="isRouteActive('/vocabularies') ? 'bg-manga-red-soft text-manga-red-dark' : 'text-ink hover:bg-manga-red-soft'"
          class="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-bold transition-colors focus-visible:bg-manga-red-soft focus-visible:outline-none"
          @click="isOpen = false"
        >
          <Languages class="h-4 w-4 text-primary" />
          Vocabulary
        </NuxtLink>
        <NuxtLink
          to="/kata-baku"
          role="menuitem"
          :aria-current="isRouteActive('/kata-baku') ? 'page' : undefined"
          :class="isRouteActive('/kata-baku') ? 'bg-manga-red-soft text-manga-red-dark' : 'text-ink hover:bg-manga-red-soft'"
          class="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-bold transition-colors focus-visible:bg-manga-red-soft focus-visible:outline-none"
          @click="isOpen = false"
        >
          <BookOpen class="h-4 w-4 text-primary" />
          Kata Baku
        </NuxtLink>
        <NuxtLink
          to="/knowledge-graph"
          role="menuitem"
          :aria-current="isRouteActive('/knowledge-graph') ? 'page' : undefined"
          :class="isRouteActive('/knowledge-graph') ? 'bg-manga-red-soft text-manga-red-dark' : 'text-ink hover:bg-manga-red-soft'"
          class="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-bold transition-colors focus-visible:bg-manga-red-soft focus-visible:outline-none"
          @click="isOpen = false"
        >
          <GitBranch class="h-4 w-4 text-primary" />
          Knowledge Graph
        </NuxtLink>
        <NuxtLink
          to="/question-library"
          role="menuitem"
          :aria-current="isRouteActive('/question-library') ? 'page' : undefined"
          :class="isRouteActive('/question-library') ? 'bg-manga-red-soft text-manga-red-dark' : 'text-ink hover:bg-manga-red-soft'"
          class="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-bold transition-colors focus-visible:bg-manga-red-soft focus-visible:outline-none"
          @click="isOpen = false"
        >
          <BookOpen class="h-4 w-4 text-primary" />
          Daftar Soal dan Pembahasan
        </NuxtLink>
        <NuxtLink
          to="/whiteboard"
          role="menuitem"
          :aria-current="isRouteActive('/whiteboard') ? 'page' : undefined"
          :class="isRouteActive('/whiteboard') ? 'bg-manga-red-soft text-manga-red-dark' : 'text-ink hover:bg-manga-red-soft'"
          class="flex items-center gap-2.5 rounded-lg px-3 py-2.5 text-sm font-bold transition-colors focus-visible:bg-manga-red-soft focus-visible:outline-none"
          @click="isOpen = false"
        >
          <PenLine class="h-4 w-4 text-primary" />
          Whiteboard
        </NuxtLink>
      </div>
    </Transition>
  </div>
</template>
