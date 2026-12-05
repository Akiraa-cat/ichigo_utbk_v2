<script setup lang="ts">
import { Check, ChevronDown, Search, X } from '@lucide/vue'
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { useId } from 'vue'

interface SelectOption {
  value: string
  label: string
  disabled?: boolean
}

const props = withDefaults(defineProps<{
  modelValue: string | string[]
  options: SelectOption[]
  label: string
  placeholder?: string
  searchable?: boolean
  multiple?: boolean
  disabled?: boolean
  invalid?: boolean
  searchPlaceholder?: string
  emptyMessage?: string
  applyLabel?: string
}>(), {
  placeholder: 'Pilih...',
  searchable: false,
  multiple: false,
  disabled: false,
  invalid: false,
  searchPlaceholder: 'Cari pilihan...',
  emptyMessage: 'Tidak ada pilihan yang cocok.',
  applyLabel: 'Terapkan',
})

const emit = defineEmits<{
  'update:modelValue': [value: string | string[]]
}>()

const trigger = ref<HTMLButtonElement | null>(null)
const panel = ref<HTMLElement | null>(null)
const searchInput = ref<HTMLInputElement | null>(null)
const open = ref(false)
const searchText = ref('')
const activeIndex = ref(-1)
const pendingValues = ref<string[]>([])
const panelStyle = ref<Record<string, string>>({})
const optionElements = new Map<number, HTMLButtonElement>()
const selectId = useId()
const listId = `${selectId}-options`
const panelId = `${selectId}-panel`

const selectedValues = computed(() => {
  if (Array.isArray(props.modelValue)) return props.modelValue
  return props.modelValue ? [props.modelValue] : []
})

const visibleOptions = computed(() => {
  const query = searchText.value.trim().toLocaleLowerCase()
  return query
    ? props.options.filter(option => option.label.toLocaleLowerCase().includes(query))
    : props.options
})

const triggerText = computed(() => {
  const values = props.multiple ? selectedValues.value : selectedValues.value.slice(0, 1)
  if (!values.length) return props.placeholder
  const labels = values.map(value => props.options.find(option => option.value === value)?.label || value)
  if (props.multiple && labels.length > 1) return `${labels.length} dipilih`
  return labels[0] || props.placeholder
})

function isSelected(value: string) {
  return (props.multiple ? pendingValues.value : selectedValues.value).includes(value)
}

function setOptionElement(index: number, element: Element | null) {
  if (element instanceof HTMLButtonElement) optionElements.set(index, element)
  else optionElements.delete(index)
}

function updatePosition() {
  if (!open.value || !trigger.value || typeof window === 'undefined') return
  const bounds = trigger.value.getBoundingClientRect()
  const gutter = 12
  const panelWidth = Math.min(Math.max(bounds.width, props.searchable ? 240 : bounds.width), window.innerWidth - gutter * 2)
  const left = Math.max(gutter, Math.min(bounds.left, window.innerWidth - panelWidth - gutter))
  const maxHeight = Math.min(360, window.innerHeight - gutter * 2)
  const actualHeight = Math.min(panel.value?.getBoundingClientRect().height || maxHeight, maxHeight)
  const below = window.innerHeight - bounds.bottom - gutter
  const above = bounds.top - gutter
  const placeAbove = below < actualHeight && above > below
  const height = Math.min(maxHeight, placeAbove ? above : below)
  const top = placeAbove
    ? Math.max(gutter, bounds.top - height - 8)
    : Math.min(bounds.bottom + 8, window.innerHeight - height - gutter)

  panelStyle.value = {
    left: `${left}px`,
    top: `${top}px`,
    width: `${panelWidth}px`,
    maxHeight: `${Math.max(80, Math.min(height, window.innerHeight - gutter * 2))}px`,
  }
}

function closeMenu(restoreFocus = false) {
  open.value = false
  searchText.value = ''
  optionElements.clear()
  if (restoreFocus) nextTick(() => trigger.value?.focus())
}

async function openMenu() {
  if (props.disabled || open.value) return
  pendingValues.value = [...selectedValues.value]
  searchText.value = ''
  open.value = true
  const selectedIndex = visibleOptions.value.findIndex(option => selectedValues.value.includes(option.value) && !option.disabled)
  activeIndex.value = selectedIndex >= 0
    ? selectedIndex
    : visibleOptions.value.findIndex(option => !option.disabled)
  await nextTick()
  updatePosition()
  if (props.searchable) searchInput.value?.focus()
  else if (activeIndex.value >= 0) optionElements.get(activeIndex.value)?.focus()
}

function toggleMenu() {
  if (open.value) closeMenu()
  else void openMenu()
}

function toggleOption(option: SelectOption) {
  if (option.disabled) return
  if (!props.multiple) {
    emit('update:modelValue', option.value)
    closeMenu(true)
    return
  }

  const values = new Set(pendingValues.value)
  if (values.has(option.value)) values.delete(option.value)
  else values.add(option.value)
  pendingValues.value = [...values]
  emit('update:modelValue', [...pendingValues.value])
}

function resetMultiple() {
  pendingValues.value = []
  emit('update:modelValue', [])
}

function moveActive(direction: number) {
  const options = visibleOptions.value
  if (!options.length) {
    activeIndex.value = -1
    return
  }
  let next = activeIndex.value
  for (let count = 0; count < options.length; count++) {
    next = (next + direction + options.length) % options.length
    if (!options[next]?.disabled) {
      activeIndex.value = next
      if (!props.searchable) {
        nextTick(() => optionElements.get(next)?.focus())
      } else {
        nextTick(() => optionElements.get(next)?.scrollIntoView({ block: 'nearest' }))
      }
      return
    }
  }
}

function handleKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape') {
    event.preventDefault()
    closeMenu(true)
    return
  }

  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    if (!open.value) {
      void openMenu()
      return
    }
    moveActive(event.key === 'ArrowDown' ? 1 : -1)
    return
  }

  if (event.key === 'Home' || event.key === 'End') {
    if (!open.value) return
    event.preventDefault()
    const options = visibleOptions.value
    const direction = event.key === 'Home' ? 1 : -1
    let index = event.key === 'Home' ? 0 : options.length - 1
    while (index >= 0 && index < options.length && options[index]?.disabled) index += direction
    if (index >= 0 && index < options.length) {
      activeIndex.value = index
      if (!props.searchable) nextTick(() => optionElements.get(index)?.focus())
    }
    return
  }

  if (event.key === 'Enter' && open.value && props.searchable && event.target === searchInput.value) {
    event.preventDefault()
    const option = visibleOptions.value[activeIndex.value]
    if (option) toggleOption(option)
    return
  }

  if ((event.key === 'Enter' || event.key === ' ') && open.value) {
    if (props.searchable && event.target === searchInput.value) return
    event.preventDefault()
    const option = visibleOptions.value[activeIndex.value]
    if (option) toggleOption(option)
  }
}

watch(searchText, () => {
  const selectedIndex = visibleOptions.value.findIndex(option => selectedValues.value.includes(option.value) && !option.disabled)
  activeIndex.value = selectedIndex >= 0
    ? selectedIndex
    : visibleOptions.value.findIndex(option => !option.disabled)
  nextTick(updatePosition)
})

function handleSearchKeydown(event: KeyboardEvent) {
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    event.preventDefault()
    moveActive(event.key === 'ArrowDown' ? 1 : -1)
  } else {
    handleKeydown(event)
  }
}

function onOutsidePointer(event: PointerEvent) {
  const targetNode = event.target
  if (!(targetNode instanceof Node)) return
  if (trigger.value?.contains(targetNode) || panel.value?.contains(targetNode)) return
  closeMenu()
}

onMounted(() => {
  document.addEventListener('pointerdown', onOutsidePointer)
  window.addEventListener('resize', updatePosition)
  window.addEventListener('scroll', updatePosition, true)
})

onBeforeUnmount(() => {
  document.removeEventListener('pointerdown', onOutsidePointer)
  window.removeEventListener('resize', updatePosition)
  window.removeEventListener('scroll', updatePosition, true)
})
</script>

<template>
  <div class="min-w-0">
    <button
      ref="trigger"
      type="button"
      :disabled="disabled"
      :aria-label="label"
      :aria-invalid="invalid || undefined"
      aria-haspopup="listbox"
      :aria-expanded="open"
      :aria-controls="listId"
      class="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg border-2 border-ink bg-surface px-3 py-2 text-left text-sm font-bold text-ink shadow-[2px_2px_0_rgba(23,23,23,.16)] transition-[background-color,box-shadow,transform] hover:bg-surface-container-low focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary active:translate-y-px active:shadow-none disabled:cursor-not-allowed disabled:opacity-50"
      :class="[open ? 'border-primary ring-2 ring-primary/15' : '', invalid ? 'border-primary text-primary' : '']"
      @click="toggleMenu"
      @keydown="handleKeydown"
    >
      <span class="line-clamp-2 min-w-0 break-words" :class="selectedValues.length ? 'text-ink' : 'text-ink-muted'">{{ triggerText }}</span>
      <ChevronDown class="h-4 w-4 shrink-0 transition-transform duration-150" :class="open ? 'rotate-180 text-primary' : 'text-ink-muted'" />
    </button>

    <Teleport to="body">
      <Transition
        enter-active-class="transition duration-100 ease-out"
        leave-active-class="transition duration-75 ease-in"
        enter-from-class="translate-y-1 scale-[.99] opacity-0"
        leave-to-class="translate-y-1 scale-[.99] opacity-0"
      >
        <div
          v-if="open"
          :id="panelId"
          ref="panel"
          :style="panelStyle"
          class="fixed z-[120] flex flex-col overflow-hidden rounded-xl border-2 border-ink bg-surface shadow-[3px_4px_0_rgba(23,23,23,.24)]"
          @keydown="handleKeydown"
        >
          <label v-if="searchable" class="relative m-2 shrink-0">
            <Search class="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
            <input
              ref="searchInput"
              v-model="searchText"
              type="search"
              role="combobox"
              aria-autocomplete="list"
              :aria-expanded="open"
              :aria-controls="listId"
              :aria-activedescendant="activeIndex >= 0 ? `${listId}-option-${activeIndex}` : undefined"
              :aria-label="`Cari ${label.toLocaleLowerCase()}`"
              :placeholder="searchPlaceholder"
              class="min-h-10 w-full rounded-lg border-2 border-ink/20 bg-surface-container-low py-2 pl-9 pr-9 text-sm text-ink outline-none focus:border-primary focus:ring-2 focus:ring-primary/15"
              @keydown="handleSearchKeydown"
            >
            <button
              v-if="searchText"
              type="button"
              aria-label="Hapus pencarian"
              class="absolute right-2 top-1/2 -translate-y-1/2 rounded p-1 text-ink-muted hover:bg-manga-red-soft"
              @click="searchText = ''; searchInput?.focus()"
            >
              <X class="h-3.5 w-3.5" />
            </button>
          </label>

          <div
            :id="listId"
            role="listbox"
            :aria-label="label"
            :aria-multiselectable="multiple || undefined"
            class="min-h-0 flex-1 overflow-y-auto p-1.5 overscroll-contain"
          >
            <button
              v-for="(option, index) in visibleOptions"
              :id="`${listId}-option-${index}`"
              :key="option.value"
              :ref="element => setOptionElement(index, element as Element | null)"
              type="button"
              role="option"
              :aria-selected="isSelected(option.value)"
              :disabled="option.disabled"
              :tabindex="!searchable && activeIndex === index ? 0 : -1"
              class="flex min-h-10 w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary disabled:cursor-not-allowed disabled:opacity-40"
              :class="[
                isSelected(option.value) ? 'bg-manga-red-soft font-bold text-manga-red-dark' : 'text-ink hover:bg-surface-container-low',
                activeIndex === index ? 'ring-1 ring-primary/40' : '',
              ]"
              @mouseenter="activeIndex = index"
              @click="toggleOption(option)"
            >
              <span v-if="multiple" class="grid h-4 w-4 shrink-0 place-items-center rounded border-2" :class="isSelected(option.value) ? 'border-primary bg-primary text-on-primary' : 'border-ink/40 bg-surface'">
                <Check v-if="isSelected(option.value)" class="h-3 w-3" />
              </span>
              <span class="min-w-0 flex-1 break-words">{{ option.label }}</span>
              <Check v-if="!multiple && isSelected(option.value)" class="h-4 w-4 shrink-0 text-primary" />
            </button>
            <p v-if="!visibleOptions.length" class="px-3 py-5 text-center text-xs text-ink-muted">{{ emptyMessage }}</p>
          </div>

          <div v-if="multiple" class="flex shrink-0 justify-between gap-2 border-t-2 border-ink/10 bg-surface-container-low p-2">
            <button type="button" class="min-h-9 rounded-lg px-3 text-xs font-bold uppercase text-ink-muted hover:bg-manga-red-soft hover:text-primary" @click="resetMultiple">
              Reset
            </button>
            <button type="button" class="min-h-9 rounded-lg border-2 border-ink bg-primary px-4 text-xs font-bold uppercase text-on-primary hover:brightness-95" @click="closeMenu(true)">
              {{ applyLabel }}
            </button>
          </div>
        </div>
      </Transition>
    </Teleport>
  </div>
</template>
