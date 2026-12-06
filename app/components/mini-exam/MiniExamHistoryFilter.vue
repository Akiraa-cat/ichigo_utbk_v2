<script setup lang="ts">
import { Check, ChevronDown } from '@lucide/vue'

interface FilterOption {
  value: string
  label: string
}

const props = defineProps<{
  label: string
  modelValue: string
  options: FilterOption[]
}>()
const emit = defineEmits<{
  'update:modelValue': [value: string]
  change: []
}>()
const root = ref<HTMLElement | null>(null)
const isOpen = ref(false)
const selectedLabel = computed(() => props.options.find(option => option.value === props.modelValue)?.label || '')

function closeOnOutsideClick(event: PointerEvent) {
  if (root.value && !root.value.contains(event.target as Node)) isOpen.value = false
}

function onKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') isOpen.value = false
}

function selectOption(value: string) {
  emit('update:modelValue', value)
  emit('change')
  isOpen.value = false
}

onMounted(() => {
  document.addEventListener('pointerdown', closeOnOutsideClick)
  document.addEventListener('keydown', onKeydown)
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', closeOnOutsideClick)
  document.removeEventListener('keydown', onKeydown)
})
</script>

<template>
  <div ref="root" class="relative min-w-0">
    <span class="mb-1 block text-[10px] font-bold uppercase tracking-wide text-ink-muted">{{ label }}</span>
    <button
      type="button"
      class="flex min-h-[52px] w-full items-center justify-between gap-3 rounded-xl border-2 border-ink bg-paper px-4 text-left text-sm font-semibold text-ink transition-colors hover:bg-manga-red-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
      :aria-expanded="isOpen"
      aria-haspopup="listbox"
      @click="isOpen = !isOpen"
    >
      <span class="truncate">{{ selectedLabel }}</span>
      <ChevronDown class="h-4 w-4 shrink-0 text-primary transition-transform" :class="isOpen ? 'rotate-180' : ''" aria-hidden="true" />
    </button>
    <div
      v-if="isOpen"
      class="absolute left-0 right-0 top-full z-30 mt-1 max-h-64 overflow-y-auto rounded-xl border-2 border-ink bg-surface p-1.5 shadow-[3px_4px_0_rgba(23,23,23,.22)]"
      role="listbox"
      :aria-label="label"
    >
      <button
        v-for="option in options"
        :key="option.value"
        type="button"
        role="option"
        :aria-selected="modelValue === option.value"
        class="flex min-h-10 w-full items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs font-semibold transition-colors"
        :class="modelValue === option.value ? 'bg-manga-red-soft text-manga-red-dark' : 'text-ink hover:bg-paper'"
        @click="selectOption(option.value)"
      >
        <span>{{ option.label }}</span>
        <Check v-if="modelValue === option.value" class="h-4 w-4 shrink-0" aria-hidden="true" />
      </button>
    </div>
  </div>
</template>
