<script setup>
import { onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { LoaderCircle, Search, X } from '@lucide/vue'

const referenceCache = new Map()
const REFERENCE_CACHE_TTL_MS = 5 * 60 * 1000

function getCachedReferenceResults(key) {
  const cached = referenceCache.get(key)
  if (!cached) return undefined
  if (cached.expiresAt <= Date.now()) {
    referenceCache.delete(key)
    return undefined
  }
  return cached.items
}

function cacheReferenceResults(key, items) {
  if (referenceCache.size >= 100) referenceCache.delete(referenceCache.keys().next().value)
  referenceCache.set(key, { items, expiresAt: Date.now() + REFERENCE_CACHE_TTL_MS })
}

const props = defineProps({
  modelValue: { type: Object, required: true },
  title: { type: String, required: true },
  id: { type: String, required: true },
  optional: { type: Boolean, default: false },
})
const emit = defineEmits(['update:modelValue'])

const root = ref(null)
const institutionId = ref(props.modelValue.institutionId || '')
const institutionName = ref(props.modelValue.institutionName || '')
const institutionQuery = ref(props.modelValue.institutionId ? props.modelValue.institutionName : '')
const programId = ref(props.modelValue.programId || '')
const programName = ref(props.modelValue.programName || '')
const programQuery = ref(props.modelValue.programId ? props.modelValue.programName : '')
const institutionResults = ref([])
const programResults = ref([])
const institutionOpen = ref(false)
const programOpen = ref(false)
const institutionLoading = ref(false)
const programLoading = ref(false)
const searchError = ref('')
const institutionActiveIndex = ref(0)
const programActiveIndex = ref(0)
let institutionTimer
let programTimer
let institutionRequest = 0
let programRequest = 0

watch(() => props.modelValue, (value) => {
  const nextInstitutionId = value?.institutionId ? String(value.institutionId) : ''
  const nextInstitutionName = value?.institutionName ? String(value.institutionName) : ''
  const nextProgramId = value?.programId ? String(value.programId) : ''
  const nextProgramName = value?.programName ? String(value.programName) : ''
  institutionId.value = nextInstitutionId
  institutionName.value = nextInstitutionName
  institutionQuery.value = nextInstitutionName
  programId.value = nextProgramId
  programName.value = nextProgramName
  programQuery.value = nextProgramName
}, { deep: true })

onBeforeUnmount(() => {
  clearTimeout(institutionTimer)
  clearTimeout(programTimer)
  document.removeEventListener('pointerdown', closeOnOutsidePointer)
})

onMounted(() => document.addEventListener('pointerdown', closeOnOutsidePointer))

function closeOnOutsidePointer(event) {
  if (!root.value?.contains(event.target)) {
    institutionOpen.value = false
    programOpen.value = false
  }
}

function handleListKeydown(event, type) {
  const isInstitution = type === 'institution'
  const isOpen = isInstitution ? institutionOpen.value : programOpen.value
  const results = isInstitution ? institutionResults.value : programResults.value
  const activeIndex = isInstitution ? institutionActiveIndex : programActiveIndex
  const choose = isInstitution ? chooseInstitution : chooseProgram

  if (event.key === 'Escape') {
    if (isOpen) {
      event.preventDefault()
      event.stopPropagation()
      if (isInstitution) institutionOpen.value = false
      else programOpen.value = false
    }
    return
  }
  if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
    if (!results.length) return
    event.preventDefault()
    if (isInstitution) institutionOpen.value = true
    else programOpen.value = true
    const direction = event.key === 'ArrowDown' ? 1 : -1
    activeIndex.value = (activeIndex.value + direction + results.length) % results.length
    return
  }
  if (event.key === 'Enter' && isOpen && results[activeIndex.value]) {
    event.preventDefault()
    choose(results[activeIndex.value])
  }
}

function emitSelection() {
  emit('update:modelValue', {
    institutionId: institutionId.value || null,
    institutionName: institutionName.value || '',
    programId: programId.value || null,
    programName: programName.value || '',
  })
}

function handleInstitutionInput(event) {
  const query = event.target.value
  institutionQuery.value = query
  institutionActiveIndex.value = 0
  institutionId.value = ''
  institutionName.value = query
  programId.value = ''
  programName.value = ''
  programQuery.value = ''
  programResults.value = []
  programOpen.value = false
  searchError.value = ''
  emitSelection()
  scheduleInstitutionSearch(query)
}

function scheduleInstitutionSearch(query) {
  clearTimeout(institutionTimer)
  const requestId = ++institutionRequest
  institutionResults.value = []
  institutionOpen.value = query.trim().length >= 2
  if (query.trim().length < 2) {
    institutionLoading.value = false
    return
  }
  const cacheKey = `institutions:${query.trim().toLocaleLowerCase()}`
  const cachedResults = getCachedReferenceResults(cacheKey)
  if (cachedResults !== undefined) {
    institutionResults.value = cachedResults
    institutionLoading.value = false
    return
  }
  institutionLoading.value = true
  institutionTimer = setTimeout(async () => {
    try {
      const result = await $fetch('/api/reference/institutions', { query: { q: query.trim() } })
      cacheReferenceResults(cacheKey, result.items)
      if (requestId === institutionRequest && !institutionId.value) {
        institutionResults.value = result.items
        institutionActiveIndex.value = 0
      }
    } catch {
      if (requestId === institutionRequest) searchError.value = 'Pencarian perguruan tinggi gagal. Coba lagi.'
    } finally {
      if (requestId === institutionRequest) institutionLoading.value = false
    }
  }, 250)
}

function chooseInstitution(item) {
  institutionId.value = item.id
  institutionName.value = item.name
  institutionQuery.value = item.name
  programId.value = ''
  programName.value = ''
  programQuery.value = ''
  institutionResults.value = []
  institutionOpen.value = false
  programResults.value = []
  searchError.value = ''
  emitSelection()
}

function handleProgramInput(event) {
  const query = event.target.value
  programQuery.value = query
  programActiveIndex.value = 0
  programId.value = ''
  programName.value = query
  searchError.value = ''
  emitSelection()
  scheduleProgramSearch(query)
}

function scheduleProgramSearch(query) {
  clearTimeout(programTimer)
  const requestId = ++programRequest
  programResults.value = []
  programOpen.value = Boolean(institutionId.value && query.trim().length >= 2)
  if (!institutionId.value || query.trim().length < 2) {
    programLoading.value = false
    return
  }
  const selectedInstitutionId = institutionId.value
  const cacheKey = `programs:${selectedInstitutionId}:${query.trim().toLocaleLowerCase()}`
  const cachedResults = getCachedReferenceResults(cacheKey)
  if (cachedResults !== undefined) {
    programResults.value = cachedResults
    programLoading.value = false
    return
  }
  programLoading.value = true
  programTimer = setTimeout(async () => {
    try {
      const result = await $fetch(`/api/reference/institutions/${encodeURIComponent(selectedInstitutionId)}/programs`, {
        query: { q: query.trim() },
      })
      cacheReferenceResults(cacheKey, result.items)
      if (requestId === programRequest && selectedInstitutionId === institutionId.value && !programId.value) {
        programResults.value = result.items
        programActiveIndex.value = 0
      }
    } catch {
      if (requestId === programRequest) searchError.value = 'Pencarian program studi gagal. Coba lagi.'
    } finally {
      if (requestId === programRequest) programLoading.value = false
    }
  }, 250)
}

function chooseProgram(item) {
  programId.value = item.id
  programName.value = item.name
  programQuery.value = item.degreeLevel ? `${item.name} (${item.degreeLevel})` : item.name
  programResults.value = []
  programOpen.value = false
  searchError.value = ''
  emitSelection()
}

function clearProgram() {
  programId.value = ''
  programName.value = ''
  programQuery.value = ''
  programResults.value = []
  programOpen.value = false
  searchError.value = ''
  emitSelection()
}

function clearSelection() {
  institutionId.value = ''
  institutionName.value = ''
  institutionQuery.value = ''
  programId.value = ''
  programName.value = ''
  programQuery.value = ''
  institutionResults.value = []
  programResults.value = []
  institutionOpen.value = false
  programOpen.value = false
  searchError.value = ''
  emitSelection()
}
</script>

<template>
  <fieldset ref="root" class="flex flex-col gap-3">
    <legend class="text-sm font-bold text-ink">
      {{ title }}<span v-if="!optional" class="align-super text-[0.65em] leading-none text-primary" aria-label="wajib">&nbsp;*</span>
    </legend>
    <label class="relative flex flex-col gap-1.5 text-xs font-bold uppercase text-ink">
      <span>
        Perguruan tinggi<span v-if="!optional" class="align-super text-[0.65em] leading-none text-primary" aria-hidden="true">&nbsp;*</span>
      </span>
      <span class="relative">
        <Search class="absolute left-3 top-3 w-4 h-4 text-ink-muted pointer-events-none" />
        <input
          :id="`${id}-institution`"
          :value="institutionQuery"
          type="search"
          :aria-required="!optional"
          autocomplete="off"
          role="combobox"
          aria-autocomplete="list"
          :aria-expanded="institutionOpen"
          :aria-controls="`${id}-institution-results`"
          :aria-activedescendant="institutionOpen && institutionResults[institutionActiveIndex] ? `${id}-institution-option-${institutionActiveIndex}` : undefined"
          :aria-label="`${title}: cari perguruan tinggi`"
          placeholder="Ketik minimal 2 karakter"
          class="w-full bg-surface-container text-ink text-sm pl-9 pr-10 py-3 rounded-lg border border-ink/25"
          @input="handleInstitutionInput"
          @focus="institutionOpen = institutionResults.length > 0"
          @keydown="handleListKeydown($event, 'institution')"
        >
        <LoaderCircle v-if="institutionLoading" class="absolute right-3 top-3 w-4 h-4 animate-spin text-ink-muted" />
        <button
          v-else-if="institutionId"
          type="button"
          :aria-label="`Hapus pilihan ${title}`"
          class="absolute right-2 top-2 p-1 text-ink-muted"
          @click="clearSelection"
        >
          <X class="w-4 h-4" />
        </button>
        <div
          v-if="institutionOpen"
          :id="`${id}-institution-results`"
          role="listbox"
          class="absolute top-full left-0 right-0 z-30 mt-1 max-h-56 overflow-y-auto rounded-lg border-2 border-ink bg-surface shadow-lg"
        >
          <button
            v-for="(item, index) in institutionResults"
            :key="item.id"
            :id="`${id}-institution-option-${index}`"
            type="button"
            role="option"
            :aria-selected="institutionId === item.id"
            class="block w-full border-b border-ink/10 px-3 py-2 text-left text-sm last:border-b-0 hover:bg-surface-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
            :class="institutionActiveIndex === index ? 'bg-manga-red-soft/60' : ''"
            @mousedown.prevent
            @mouseenter="institutionActiveIndex = index"
            @click="chooseInstitution(item)"
          >
            <span class="block font-semibold text-ink">{{ item.name }}</span>
            <span class="block text-xs text-ink-muted">{{ [item.form, item.type, item.code].filter(Boolean).join(' · ') }}</span>
          </button>
          <p v-if="!institutionLoading && !institutionResults.length" class="p-3 text-xs text-ink-muted">Tidak ada hasil pada referensi saat ini.</p>
        </div>
      </span>
    </label>

    <label class="relative flex flex-col gap-1.5 text-xs font-bold uppercase text-ink">
      <span>
        Program studi<span v-if="!optional" class="align-super text-[0.65em] leading-none text-primary" aria-hidden="true">&nbsp;*</span>
      </span>
      <span class="relative">
        <Search class="absolute left-3 top-3 w-4 h-4 text-ink-muted pointer-events-none" />
        <input
          :id="`${id}-program`"
          :value="programQuery"
          type="search"
          :aria-required="!optional"
          autocomplete="off"
          role="combobox"
          aria-autocomplete="list"
          :aria-expanded="programOpen"
          :aria-controls="`${id}-program-results`"
          :aria-activedescendant="programOpen && programResults[programActiveIndex] ? `${id}-program-option-${programActiveIndex}` : undefined"
          :aria-label="`${title}: cari program studi`"
          placeholder="Pilih perguruan tinggi terlebih dahulu"
          :disabled="!institutionId"
          class="w-full bg-surface-container text-ink text-sm pl-9 pr-10 py-3 rounded-lg border border-ink/25 disabled:opacity-50"
          @input="handleProgramInput"
          @focus="programOpen = programResults.length > 0"
          @keydown="handleListKeydown($event, 'program')"
        >
        <LoaderCircle v-if="programLoading" class="absolute right-3 top-3 w-4 h-4 animate-spin text-ink-muted" />
        <button
          v-else-if="programId"
          type="button"
          :aria-label="`Hapus program studi ${title}`"
          class="absolute right-2 top-2 p-1 text-ink-muted"
          @click="clearProgram"
        >
          <X class="w-4 h-4" />
        </button>
        <div
          v-if="programOpen"
          :id="`${id}-program-results`"
          role="listbox"
          class="absolute top-full left-0 right-0 z-30 mt-1 max-h-56 overflow-y-auto rounded-lg border-2 border-ink bg-surface shadow-lg"
        >
          <button
            v-for="(item, index) in programResults"
            :key="item.id"
            :id="`${id}-program-option-${index}`"
            type="button"
            role="option"
            :aria-selected="programId === item.id"
            class="block w-full border-b border-ink/10 px-3 py-2 text-left text-sm last:border-b-0 hover:bg-surface-container focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
            :class="programActiveIndex === index ? 'bg-manga-red-soft/60' : ''"
            @mousedown.prevent
            @mouseenter="programActiveIndex = index"
            @click="chooseProgram(item)"
          >
            <span class="block font-semibold text-ink">{{ item.name }}</span>
            <span class="block text-xs text-ink-muted">{{ [item.degreeLevel, item.code].filter(Boolean).join(' · ') }}</span>
          </button>
          <p v-if="!programLoading && !programResults.length" class="p-3 text-xs text-ink-muted">Tidak ada hasil pada perguruan tinggi ini.</p>
        </div>
      </span>
    </label>
    <p v-if="searchError" role="alert" class="text-xs text-primary">{{ searchError }}</p>
    <button
      v-if="optional && (institutionId || institutionQuery || programQuery)"
      type="button"
      class="self-start text-xs font-bold uppercase text-ink-muted underline underline-offset-2"
      @click="clearSelection"
    >
      Kosongkan pilihan kedua
    </button>
  </fieldset>
</template>
