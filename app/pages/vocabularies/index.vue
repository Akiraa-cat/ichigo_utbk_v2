<script setup>
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue'
import { ArrowLeft, ArrowRight, ChevronLeft, ChevronRight, Pencil, Plus, RefreshCw, Search, Sparkles, Trash2, X } from '@lucide/vue'
import { getExampleTranslationTarget, splitVocabularyText } from '~/utils/vocabularyHighlight.js'
import { createRequestId } from '~/utils/requestId.js'
import { useApp } from '~/composables/useApp'

const { pushToast, askConfirm } = useApp()
const route = useRoute()
const vocabularyRevision = useState('personal-vocabulary-revision', () => 0)
const language = ref('EN')
const searchInput = ref('')
const search = ref('')
const page = ref(1)
const perPage = 100
const items = ref([])
const alphabetCounts = ref({})
const totalItems = ref(0)
const totalPages = ref(0)
const loading = ref(true)
const searching = ref(false)
const loadPage = ref(0)
const loadPageTotal = ref(0)
const errorMessage = ref('')
const activeLetter = ref('')
const selected = ref(null)
const sheetOpen = ref(false)
const deleting = ref(false)
const detailLoading = ref(false)
const detailError = ref('')
const retryingIds = ref({})
const bulkEnriching = ref(false)
const pendingEnrichmentCount = ref(0)
const alphabetStickySection = ref(null)
const vocabularyList = ref(null)
let alphabetEntries = []
let searchTimer
let loadSequence = 0
let detailRequestSequence = 0
let alphabetScrollFrame
let alphabetResizeFrame
const touchStartY = ref(0)
const observedRevision = ref(vocabularyRevision.value)

const letters = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ'.split('')
const selectedIndex = computed(() => items.value.findIndex(item => item.vocabulary_id === selected.value?.vocabulary_id))

const groups = computed(() => {
  const result = {}
  items.value.forEach(item => {
    const first = String(item.word || '').trim().charAt(0).toUpperCase()
    const key = /^[A-Z]$/.test(first) ? first : '#'
    if (!result[key]) result[key] = []
    result[key].push(item)
  })
  return Object.keys(result).sort().map(letter => ({ letter, items: result[letter] }))
})

async function loadData({ keepItems = false } = {}) {
  const sequence = ++loadSequence
  if (!keepItems) loading.value = true
  else searching.value = true
  loadPage.value = 0
  loadPageTotal.value = 0
  errorMessage.value = ''
  let shouldSetupAlphabetTracking = false
  try {
    const first = await $fetch('/api/vocabularies', {
      query: { language: language.value, search: search.value, page: 1, per_page: perPage, sort: 'word' },
      timeout: 30000,
    })
    if (sequence !== loadSequence) return
    const allItems = [...(first.items || [])]
    const totalPagesAvailable = Number(first.total_pages || 0)
    loadPageTotal.value = totalPagesAvailable
    loadPage.value = 1
    for (let nextPage = 2; nextPage <= totalPagesAvailable; nextPage++) {
      if (sequence !== loadSequence) return
      const next = await $fetch('/api/vocabularies', {
        query: { language: language.value, search: search.value, page: nextPage, per_page: perPage, sort: 'word' },
        timeout: 30000,
      })
      allItems.push(...(next.items || []))
      loadPage.value = nextPage
    }
    if (sequence !== loadSequence) return
    items.value = allItems
    alphabetEntries = []
    alphabetCounts.value = first.alphabet_counts || {}
    totalItems.value = first.total_items || 0
    totalPages.value = totalPagesAvailable
    pendingEnrichmentCount.value = Number(first.pending_enrichment_count || 0)
    window.scrollTo({ top: 0, behavior: 'auto' })
    activeLetter.value = groups.value.find(group => /^[A-Z]$/.test(group.letter))?.letter || ''
    shouldSetupAlphabetTracking = true
  } catch (error) {
    if (error?.name === 'AbortError') return
    errorMessage.value = error?.data?.statusMessage || error?.statusMessage || error?.message || 'Kosakata gagal dimuat.'
  } finally {
    if (sequence === loadSequence) {
      loading.value = false
      searching.value = false
      if (shouldSetupAlphabetTracking) {
        await nextTick()
        setupAlphabetScrollTracking()
      }
    }
  }
}

onBeforeUnmount(() => {
  clearTimeout(searchTimer)
  cancelAnimationFrame(alphabetScrollFrame)
  cancelAnimationFrame(alphabetResizeFrame)
  loadSequence++
})

watch(searchInput, value => {
  clearTimeout(searchTimer)
  searching.value = true
  searchTimer = setTimeout(() => {
    search.value = value.trim()
    page.value = 1
    activeLetter.value = ''
    void loadData({ keepItems: true })
  }, 350)
})
watch(language, () => {
  search.value = searchInput.value.trim()
  page.value = 1
  activeLetter.value = ''
  selected.value = null
  sheetOpen.value = false
  void loadData({ keepItems: items.value.length > 0 })
})

onMounted(async () => {
  await loadData()
  const directDetailId = route.query.detail || route.query.vocabulary_id
  if (typeof directDetailId === 'string' && directDetailId.trim()) {
    openDetailById(directDetailId.trim())
  }
  window.addEventListener('keydown', handleEscape)
  window.addEventListener('scroll', scheduleAlphabetScrollUpdate, { passive: true })
  window.addEventListener('resize', scheduleAlphabetPositionRefresh, { passive: true })
})

onBeforeUnmount(() => {
  window.removeEventListener('keydown', handleEscape)
  window.removeEventListener('scroll', scheduleAlphabetScrollUpdate)
  window.removeEventListener('resize', scheduleAlphabetPositionRefresh)
})

watch([vocabularyRevision, () => route.path], ([revision, path]) => {
  if (path !== '/vocabularies' || revision === observedRevision.value) return
  observedRevision.value = revision
  void loadData({ keepItems: items.value.length > 0 })
})

function handleEscape(event) {
  if (event.key === 'Escape' && sheetOpen.value) closeSheet()
}

function changeLanguage(value) {
  if (language.value !== value) language.value = value
}
function chooseLetter(letter) {
  const available = groups.value.map(group => group.letter)
  if (!available.length) return

  let target = letter
  const letterIndex = letters.indexOf(letter)
  if (!available.includes(letter)) {
    target = letters
      .slice(letterIndex)
      .find(nextLetter => available.includes(nextLetter))
      || [...letters]
        .slice(0, letterIndex)
        .reverse()
        .find(previousLetter => available.includes(previousLetter))
  }
  if (!target) return

  nextTick(() => {
    document.getElementById(`letter-${target}`)?.scrollIntoView({
      behavior: 'smooth',
      block: 'start',
    })
  })
}
function hasLetter(letter) {
  return groups.value.some(group => group.letter === letter)
}

function setupAlphabetScrollTracking() {
  const elements = Array.from(
    vocabularyList.value?.querySelectorAll('[data-vocabulary-letter]') || [],
  )
  alphabetEntries = elements
    .map(element => {
      const rect = element.getBoundingClientRect()
      return {
        letter: element.dataset.vocabularyLetter,
        top: rect.top + window.scrollY,
        bottom: rect.bottom + window.scrollY,
      }
    })
    .filter(entry => /^[A-Z]$/.test(entry.letter))

  if (!alphabetEntries.length) {
    activeLetter.value = ''
    return
  }

  updateActiveLetterFromScroll()
}
function updateActiveLetterFromScroll() {
  alphabetScrollFrame = undefined
  if (!alphabetEntries.length) return

  const stickyRect = alphabetStickySection.value?.getBoundingClientRect()
  const stickyBottom = stickyRect && stickyRect.top <= 0 && stickyRect.bottom > 0
    ? stickyRect.bottom
    : 0
  const readingLine = window.scrollY + stickyBottom
  const viewportBottom = window.scrollY + window.innerHeight

  let low = 0
  let high = alphabetEntries.length
  while (low < high) {
    const middle = Math.floor((low + high) / 2)
    if (alphabetEntries[middle].bottom <= readingLine) low = middle + 1
    else high = middle
  }

  const entry = alphabetEntries[low]
  if (entry && entry.top < viewportBottom && activeLetter.value !== entry.letter) {
    activeLetter.value = entry.letter
  }
}
function scheduleAlphabetScrollUpdate() {
  if (alphabetScrollFrame !== undefined) return
  alphabetScrollFrame = requestAnimationFrame(updateActiveLetterFromScroll)
}
function scheduleAlphabetPositionRefresh() {
  if (alphabetResizeFrame !== undefined) cancelAnimationFrame(alphabetResizeFrame)
  alphabetResizeFrame = requestAnimationFrame(() => {
    alphabetResizeFrame = undefined
    setupAlphabetScrollTracking()
  })
}
function openDetail(item) {
  selected.value = item
  sheetOpen.value = true
  detailError.value = ''
  if (hasCompleteDetail(item, item.vocabulary_id)) {
    detailRequestSequence++
    detailLoading.value = false
    return
  }
  void openDetailById(item.vocabulary_id)
}
function hasCompleteDetail(item, id) {
  return Boolean(
    item &&
    String(item.vocabulary_id) === String(id) &&
    [
      'language',
      'word',
      'part_of_speech',
      'translation_id',
      'definition',
      'example_sentence',
      'example_translation',
      'synonyms',
      'enrichment_status',
    ].every(field => Object.prototype.hasOwnProperty.call(item, field)) &&
    Array.isArray(item.synonyms)
  )
}
async function openDetailById(id) {
  if (!id) return
  sheetOpen.value = true
  const cachedItem = items.value.find(item => String(item.vocabulary_id) === String(id))
  if (hasCompleteDetail(cachedItem, id)) {
    detailRequestSequence++
    selected.value = cachedItem
    detailLoading.value = false
    detailError.value = ''
    return
  }

  selected.value = cachedItem || {
    vocabulary_id: id,
    language: language.value,
    word: '',
    part_of_speech: '',
    translation_id: '',
    definition: '',
    example_sentence: '',
    example_translation: '',
    enrichment_status: 'pending',
    enrichment_error: '',
    synonyms: [],
  }
  const requestSequence = ++detailRequestSequence
  detailLoading.value = true
  detailError.value = ''
  try {
    const detail = await $fetch(`/api/vocabularies/${encodeURIComponent(id)}`, { timeout: 20000 })
    if (
      requestSequence !== detailRequestSequence ||
      !sheetOpen.value ||
      String(selected.value?.vocabulary_id) !== String(id)
    ) return
    const requiredDetailFields = [
      'vocabulary_id',
      'language',
      'word',
      'part_of_speech',
      'definition',
      'example_sentence',
      'synonyms',
    ]
    if (
      !detail ||
      String(detail.vocabulary_id) !== String(id) ||
      !Array.isArray(detail.synonyms) ||
      !requiredDetailFields.every(field => Object.prototype.hasOwnProperty.call(detail, field))
    ) {
      throw new Error('Respons detail kosakata tidak lengkap.')
    }
    selected.value = detail
  } catch (error) {
    if (requestSequence !== detailRequestSequence) return
    detailError.value = error?.data?.statusMessage || error?.statusMessage || error?.message || 'Detail kosakata gagal dimuat.'
    pushToast({ type: 'error', title: 'Gagal Membuka', subtitle: detailError.value })
  } finally {
    if (requestSequence === detailRequestSequence) detailLoading.value = false
  }
}
function closeSheet() {
  sheetOpen.value = false
  detailRequestSequence++
  detailLoading.value = false
  detailError.value = ''
  setTimeout(() => { if (!sheetOpen.value) selected.value = null }, 180)
}
function moveDetail(direction) {
  const index = selectedIndex.value + direction
  if (index >= 0 && index < items.value.length) openDetail(items.value[index])
}
async function deleteSelected() {
  if (!selected.value || deleting.value) return
  await askConfirm({
    title: 'Hapus kosakata?',
    description: 'Kosakata dan semua sinonimnya akan dihapus secara permanen. Tindakan ini tidak dapat dibatalkan.',
    confirmLabel: 'Hapus',
    cancelLabel: 'Batal',
    onConfirm: async () => {
      deleting.value = true
      try {
        await $fetch(`/api/vocabularies/${encodeURIComponent(selected.value.vocabulary_id)}`, { method: 'DELETE', body: { request_id: createRequestId() } })
        const deletedId = String(selected.value.vocabulary_id)
        items.value = items.value.filter(item => String(item.vocabulary_id) !== deletedId)
        alphabetEntries = []
        totalItems.value = Math.max(0, totalItems.value - 1)
        totalPages.value = Math.ceil(totalItems.value / perPage)
        await nextTick()
        setupAlphabetScrollTracking()
        vocabularyRevision.value++
        pushToast({ type: 'success', title: 'Kosakata Dihapus', subtitle: 'Kosakata telah dihapus.' })
        closeSheet()
        return true
      } catch (error) {
        pushToast({ type: 'error', title: 'Gagal Menghapus', subtitle: error?.data?.statusMessage || 'Kosakata gagal dihapus.' })
        return false
      } finally {
        deleting.value = false
      }
    },
  })
}
function applyVocabularyUpdate(updated) {
  if (!updated?.vocabulary_id) return
  const index = items.value.findIndex(item => String(item.vocabulary_id) === String(updated.vocabulary_id))
  if (index >= 0) {
    items.value.splice(index, 1, updated)
  }
  if (selected.value && String(selected.value.vocabulary_id) === String(updated.vocabulary_id)) {
    selected.value = updated
  }
  pendingEnrichmentCount.value = items.value.filter(
    item => item.language === 'EN' && (item.enrichment_status === 'pending' || item.enrichment_status === 'failed'),
  ).length
}
async function retryEnrichment(item) {
  const id = String(item?.vocabulary_id || '').trim()
  if (!id || retryingIds.value[id]) return
  retryingIds.value = { ...retryingIds.value, [id]: true }
  if (selected.value && String(selected.value.vocabulary_id) === id) {
    selected.value = { ...selected.value, enrichment_status: 'processing', enrichment_error: '' }
  }
  try {
    const response = await $fetch(`/api/vocabularies/${encodeURIComponent(id)}/enrich`, {
      method: 'POST',
      timeout: 35000,
    })
    const updated = response?.vocabulary || response
    applyVocabularyUpdate(updated)
    if (updated?.enrichment_status === 'completed') {
      pushToast({ type: 'success', title: 'Enrichment Berhasil', subtitle: `Informasi untuk "${updated.word}" telah diperbarui.` })
    } else {
      pushToast({
        type: 'error',
        title: 'Enrichment Gagal',
        subtitle: updated?.enrichment_error || 'Gemini API belum dapat memproses kosakata ini.',
      })
    }
  } catch (error) {
    const message = error?.data?.statusMessage || error?.statusMessage || error?.message || 'Retry gagal dijalankan.'
    pushToast({ type: 'error', title: 'Retry Gagal', subtitle: message })
    await loadData({ keepItems: items.value.length > 0 })
  } finally {
    const next = { ...retryingIds.value }
    delete next[id]
    retryingIds.value = next
  }
}
async function runPendingBatchEnrichment() {
  if (bulkEnriching.value) return
  bulkEnriching.value = true
  try {
    const response = await $fetch('/api/vocabularies/enrich-batch', {
      method: 'POST',
      body: { limit: 10 },
      timeout: 90000,
    })
    for (const updated of response?.items || []) {
      applyVocabularyUpdate(updated)
    }
    if (typeof response?.remaining_pending === 'number') {
      pendingEnrichmentCount.value = response.remaining_pending
    }
    pushToast({
      type: response?.failed ? 'info' : 'success',
      title: 'Batch Enrichment Selesai',
      subtitle: `${response?.completed || 0} berhasil${response?.failed ? `, ${response.failed} gagal` : ''}.`,
    })
    await loadData({ keepItems: items.value.length > 0 })
  } catch (error) {
    pushToast({
      type: 'error',
      title: 'Batch Enrichment Gagal',
      subtitle: error?.data?.statusMessage || error?.statusMessage || error?.message || 'Gagal memproses batch.',
    })
  } finally {
    bulkEnrichmenting.value = false
  }
}
function goToEdit() {
  navigateTo(`/vocabularies/tulis?vocabulary_id=${encodeURIComponent(selected.value.vocabulary_id)}`)
}
function highlightedParts(sentence) {
  return splitVocabularyText(sentence, selected.value?.word)
}
function highlightedTranslationParts(sentence) {
  return splitVocabularyText(sentence, getExampleTranslationTarget(
    sentence,
    selected.value?.example_translation_target,
    selected.value?.translation_id,
  ))
}
function partOfSpeechLabel(part) {
  if (selected.value?.language === 'ID') {
    return {
      VERB: 'Kata kerja',
      NOUN: 'Kata benda',
      ADJ: 'Kata sifat',
      ADV: 'Kata keterangan',
    }[part] || part
  }
  return {
    VERB: 'Verb · Kata kerja',
    NOUN: 'Noun · Kata benda',
    ADJ: 'Adjective · Kata sifat',
    ADV: 'Adverb · Kata keterangan',
    PREP: 'Preposition · Kata depan',
    CONJ: 'Conjunction · Kata sambung',
    PRON: 'Pronoun · Kata ganti',
    DET: 'Determiner · Penentu',
    INTERJ: 'Interjection · Kata seru',
    PHRASE: 'Phrase · Frasa',
  }[part] || part
}
function isItemLoading(item) {
  const id = String(item?.vocabulary_id || '')
  return Boolean(retryingIds.value[id]) || item?.enrichment_status === 'pending' || item?.enrichment_status === 'processing'
}
function listPreviewText(item) {
  if (item.language === 'EN' && item.translation_id) return item.translation_id
  if (item.definition) return item.definition
  if (isItemLoading(item)) return 'Menghasilkan terjemahan & definisi...'
  if (item.enrichment_status === 'failed') return item.enrichment_error || 'Enrichment gagal — buka untuk retry.'
  return ''
}
function startSwipe(event) {
  touchStartY.value = event.touches?.[0]?.clientY || 0
}
function endSwipe(event) {
  const endY = event.changedTouches?.[0]?.clientY
  if (typeof endY === 'number' && endY - touchStartY.value > 80) closeSheet()
}
</script>

<template>
  <div class="relative mx-auto w-full max-w-3xl overflow-hidden pb-24">
    <div class="pointer-events-none absolute inset-x-0 top-0 -z-10 h-64 bg-[radial-gradient(circle,_rgba(23,23,23,0.07)_1px,_transparent_1.5px)] bg-[length:12px_12px] opacity-60"></div>
    <div class="mb-3 flex items-center justify-between gap-3">
      <NuxtLink to="/" class="inline-flex h-9 items-center gap-1.5 rounded-lg border-2 border-ink bg-surface px-3 text-xs font-bold uppercase manga-shadow-sm"><ArrowLeft class="h-4 w-4" />Kembali</NuxtLink>
    </div>

    <header class="mb-4 pt-1">
      <h1 class="font-bebas text-[32px] leading-none tracking-[0.03em] text-ink">
        KOSAKATA <span class="font-sans text-[17px] font-bold text-primary">語彙</span>
        <span class="ml-1 font-sans text-[12px] font-bold tracking-[0.12em] text-primary">• JURNAL KOSAKATA</span>
      </h1>
      <p class="mt-1 max-w-xl text-[13px] leading-[1.4] text-ink-muted">
        Bangun perbendaharaan kata esensial untuk penalaran literasi UTBK SNBT.
      </p>
    </header>

    <div class="mb-3 flex items-center justify-between rounded-lg border-2 border-ink/15 bg-surface px-3 py-2 shadow-[1px_2px_0_rgba(23,23,23,.85)]">
      <div class="flex items-center gap-2">
        <span class="rounded-sm bg-manga-red-soft px-1.5 py-1 font-bebas text-sm leading-none text-manga-red-dark">{{ totalItems }}</span>
        <span class="text-[11px] font-bold uppercase tracking-wide text-ink">Kosakata Tercatat</span>
      </div>
      <span class="rotate-[-3deg] rounded-sm border-b border-ink/50 bg-manga-red-soft px-2 py-1 text-[9px] font-bold text-manga-red-dark">合格必勝</span>
    </div>

    <div
      v-if="language === 'EN' && pendingEnrichmentCount > 0"
      class="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-lg border-2 border-ink bg-manga-red-soft/60 px-3 py-2.5 manga-shadow-sm"
    >
      <div class="flex items-center gap-2 text-xs font-bold text-ink">
        <Sparkles class="h-4 w-4 shrink-0 text-primary" />
        <span>{{ pendingEnrichmentCount }} kosakata EN menunggu enrichment AI.</span>
      </div>
      <button
        type="button"
        :disabled="bulkEnriching"
        class="inline-flex h-8 items-center gap-1.5 rounded-md border-2 border-ink bg-primary px-3 text-[11px] font-bold uppercase text-on-primary manga-shadow-sm disabled:opacity-50"
        @click="runPendingBatchEnrichment"
      >
        <RefreshCw class="h-3.5 w-3.5" :class="{ 'animate-spin': bulkEnriching }" />
        {{ bulkEnriching ? 'Memproses...' : 'Proses Enrichment' }}
      </button>
    </div>

    <section ref="alphabetStickySection" class="sticky top-0 z-20 -mx-4 mb-4 bg-paper/95 px-4 py-2 backdrop-blur md:mx-0 md:rounded-lg md:border md:border-ink/15 md:p-2">
      <div class="grid grid-cols-2 rounded-md bg-surface-container-high p-1">
        <button v-for="option in [['EN', 'ENGLISH'], ['ID', 'INDONESIA']]" :key="option[0]" type="button" class="h-10 rounded-md border text-xs font-bold uppercase transition-colors" :class="language === option[0] ? 'border-2 border-ink bg-primary text-on-primary shadow-[2px_2px_0_#171717]' : 'border-transparent bg-transparent text-ink-muted'" @click="changeLanguage(option[0])">{{ option[1] }}</button>
      </div>
      <div class="relative mt-2">
        <Search class="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
        <input v-model="searchInput" type="search" placeholder="Cari kosakata atau definisi..." class="h-11 w-full rounded-lg border border-ink/20 bg-surface pl-10 pr-10 text-sm shadow-[1px_2px_0_rgba(23,23,23,.75)] focus:border-primary focus:outline-none">
        <span v-if="searching" class="absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 animate-spin rounded-full border-2 border-primary/25 border-t-primary" aria-label="Memuat hasil pencarian"></span>
      </div>
      <div v-if="loading || searching" class="mt-2 flex items-center gap-2 text-[10px] font-semibold text-ink-muted" role="status" aria-live="polite">
        <span class="h-3 w-3 animate-spin rounded-full border-2 border-primary/25 border-t-primary" aria-hidden="true"></span>
        <span>{{ searching ? 'Memuat hasil pencarian...' : 'Memuat kosakata...' }}</span>
        <span v-if="loadPageTotal > 1 && loadPage" class="ml-auto tabular-nums">{{ loadPage }} / {{ loadPageTotal }} halaman</span>
      </div>
    </section>

    <section v-if="loading" class="space-y-3" aria-live="polite">
      <div v-for="n in 5" :key="n" class="h-20 animate-pulse rounded-xl border border-ink/10 bg-surface-container"></div>
    </section>
    <section v-else-if="errorMessage" class="rounded-xl border-2 border-ink bg-surface p-5 text-center manga-shadow">
      <p class="font-bold text-manga-red-dark">Data tidak dapat dimuat</p>
      <p class="mt-1 text-sm text-ink-muted">{{ errorMessage }}</p>
      <button type="button" class="mt-3 rounded-lg border-2 border-ink bg-primary px-4 py-2 text-xs font-bold text-on-primary" @click="loadData">Coba Lagi</button>
    </section>
    <section v-else-if="!items.length" class="rounded-xl border-2 border-dashed border-ink/30 bg-surface p-8 text-center">
      <h2 class="font-condensed text-xl font-bold uppercase">{{ search ? 'Tidak Ada Hasil Ditemukan' : 'Belum Ada Kosakata' }}</h2>
      <p class="mt-1 text-sm text-ink-muted">{{ search ? 'Coba kata atau sinonim lain.' : 'Tambahkan kata pertama untuk mulai mengumpulkannya.' }}</p>
    </section>

    <div v-else ref="vocabularyList" class="relative pr-8">
      <div v-for="group in groups" :key="group.letter" :id="`letter-${group.letter}`" class="scroll-mt-36">
        <div class="mb-2 mt-4 flex items-end gap-2">
          <h2 class="flex h-9 min-w-9 items-center justify-center rounded-md border-2 border-ink bg-ink px-2 font-bebas text-[24px] leading-none text-white shadow-[2px_2px_0_#D94A50]">{{ group.letter }}</h2>
          <span class="mb-1 h-px flex-1 bg-ink/15"></span>
          <span class="text-[9px] font-bold uppercase text-ink-muted">{{ group.items.length }} KATA</span>
        </div>
        <button v-for="item in group.items" :key="item.vocabulary_id" :data-vocabulary-letter="group.letter" type="button" class="group mb-2 flex w-full items-center gap-3 rounded-[9px] border border-ink/15 bg-surface px-3 py-3 text-left shadow-[1px_2px_0_rgba(23,23,23,.9)] transition-colors hover:bg-manga-red-soft/20" @click="openDetail(item)">
          <span class="min-w-0 flex-1">
            <span class="flex items-center gap-2">
              <span class="font-bebas text-[21px] leading-none tracking-[0.025em] text-ink">{{ item.word }}</span>
              <span v-if="isItemLoading(item)" class="inline-flex items-center gap-1 rounded border border-ink/20 bg-paper px-1.5 py-0.5 text-[9px] font-bold uppercase text-ink-muted">
                <span class="h-2.5 w-2.5 animate-spin rounded-full border border-primary/30 border-t-primary"></span>
                Loading
              </span>
              <span v-else-if="item.enrichment_status === 'failed'" class="rounded border border-error/40 bg-error-container px-1.5 py-0.5 text-[9px] font-bold uppercase text-on-error-container">
                Gagal
              </span>
            </span>
            <span class="mt-1 block line-clamp-2 text-[13px] leading-[1.35] text-ink-muted">{{ listPreviewText(item) }}</span>
          </span>
          <button
            v-if="item.enrichment_status === 'failed' && !isItemLoading(item)"
            type="button"
            class="inline-flex h-8 shrink-0 items-center gap-1 rounded-md border-2 border-ink bg-primary px-2.5 text-[10px] font-bold uppercase text-on-primary shadow-[1.5px_1.5px_0_#171717]"
            @click.stop="retryEnrichment(item)"
          >
            <RefreshCw class="h-3 w-3" /> Retry
          </button>
          <ArrowRight v-else class="h-4 w-4 shrink-0 text-primary/70 transition-transform group-hover:translate-x-0.5" />
        </button>
      </div>
      <nav class="fixed right-1 top-[42%] z-30 max-h-[calc(100vh-180px)] w-7 -translate-y-1/2 overflow-y-auto rounded-full border border-ink/15 bg-surface/95 p-1 shadow-[0_1px_4px_rgba(23,23,23,.12)] md:absolute md:right-0 md:top-0 md:mt-1 md:max-h-[70vh] md:translate-y-0 md:rounded-md md:p-1" aria-label="Navigasi alfabet">
        <button v-for="letter in letters" :key="letter" type="button" :disabled="!hasLetter(letter)" class="flex h-[21px] w-full items-center justify-center rounded-full text-[9px] font-bold md:rounded-sm" :class="hasLetter(letter) ? activeLetter === letter ? 'bg-primary text-on-primary' : 'text-ink hover:text-primary' : 'text-ink/15'" @click="chooseLetter(letter)">{{ letter }}</button>
      </nav>
    </div>

    <NuxtLink to="/vocabularies/tulis" aria-label="Tambah kosakata" class="fixed bottom-5 right-5 z-40 flex h-13 w-13 items-center justify-center rounded-full border-2 border-ink bg-primary text-on-primary shadow-[2px_3px_0_rgba(23,23,23,.22)] transition-transform active:scale-95 md:bottom-8 md:right-8"><Plus class="h-6 w-6" /></NuxtLink>

    <div v-if="sheetOpen" class="fixed inset-0 z-[55] flex items-end justify-center bg-ink/50 md:items-center md:p-4" @click="closeSheet">
      <Transition name="sheet">
        <article v-if="selected" class="w-full max-h-[86vh] overflow-y-auto rounded-t-[18px] border-t-2 border-ink bg-surface px-4 pb-[calc(env(safe-area-inset-bottom,0px)+1.5rem)] pt-2 md:max-w-[390px] md:rounded-[18px] md:border-2" @click.stop @touchstart.passive="startSwipe" @touchend.passive="endSwipe">
          <div class="mx-auto h-1 w-12 rounded-full bg-ink/55 md:hidden"></div>

          <header class="sticky top-0 z-10 -mx-4 flex items-center gap-2 border-b border-ink/10 bg-surface/95 px-4 py-2 backdrop-blur">
            <span class="inline-flex h-8 items-center rounded-[5px] border border-ink bg-ink px-2.5 font-bebas text-[13px] tracking-[0.08em] text-white">
              {{ selected.language }} · {{ selected.language === 'EN' ? 'ENGLISH' : 'INDONESIA' }}
            </span>
            <span class="flex-1"></span>
            <button type="button" title="Hapus kosakata" aria-label="Hapus kosakata" :disabled="deleting" class="flex h-8 w-8 shrink-0 items-center justify-center rounded-[5px] border-2 border-ink bg-primary text-white shadow-[1.5px_1.5px_0_#171717] disabled:opacity-50" @click="deleteSelected">
              <Trash2 class="h-4 w-4" />
            </button>
            <button type="button" title="Ubah kosakata" aria-label="Ubah kosakata" class="flex h-8 w-8 shrink-0 items-center justify-center rounded-[5px] border-2 border-ink bg-surface text-ink shadow-[1.5px_1.5px_0_#171717]" @click="goToEdit">
              <Pencil class="h-4 w-4" />
            </button>
            <button type="button" title="Tutup detail" aria-label="Tutup detail" class="flex h-8 w-8 shrink-0 items-center justify-center rounded-[5px] border-2 border-ink bg-surface text-ink shadow-[1.5px_1.5px_0_#171717]" @click="closeSheet">
              <X class="h-4 w-4" />
            </button>
          </header>

          <div v-if="selected.word" class="pt-3">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <h2 class="font-bebas text-[34px] leading-none tracking-[0.04em] text-ink">{{ selected.word }}</h2>
              <span
                v-if="isItemLoading(selected)"
                class="inline-flex items-center gap-1.5 rounded-[5px] border border-ink/30 bg-paper px-2 py-1 text-[10px] font-bold uppercase text-ink-muted"
              >
                <span class="h-3 w-3 animate-spin rounded-full border-2 border-primary/25 border-t-primary" aria-hidden="true"></span>
                Loading
              </span>
              <span
                v-else-if="selected.enrichment_status === 'failed'"
                class="rounded-[5px] border border-error/40 bg-error-container px-2 py-1 text-[10px] font-bold uppercase text-on-error-container"
              >
                Failed
              </span>
              <span
                v-else-if="selected.language === 'EN' && selected.enrichment_status === 'completed'"
                class="rounded-[5px] border border-tertiary/40 bg-tertiary-fixed px-2 py-1 text-[10px] font-bold uppercase text-on-tertiary-fixed"
              >
                Completed
              </span>
            </div>
            <p v-if="selected.part_of_speech" class="mt-1.5 inline-block rounded-[5px] border border-ink bg-primary px-2.5 py-1 text-[11px] font-bold leading-none text-white">
              {{ partOfSpeechLabel(selected.part_of_speech) }}
            </p>
          </div>

          <div v-if="detailLoading || isItemLoading(selected)" class="mt-3 flex items-center gap-2 rounded-lg border border-ink/15 bg-paper px-3 py-2.5 text-xs font-semibold text-ink-muted" role="status" aria-live="polite">
            <span class="h-3.5 w-3.5 animate-spin rounded-full border-2 border-primary/25 border-t-primary" aria-hidden="true"></span>
            {{ detailLoading ? 'Memuat rincian kosakata...' : 'Menghasilkan informasi kosakata dengan Gemini AI...' }}
          </div>
          <div v-else-if="detailError" class="mt-3 flex items-center justify-between gap-3 rounded-md border border-error/25 bg-error-container px-3 py-2 text-xs text-on-error-container" role="alert">
            <span>{{ detailError }}</span>
            <button type="button" class="shrink-0 font-bold underline" @click="openDetailById(selected.vocabulary_id)">Coba Lagi</button>
          </div>
          <div v-else-if="selected.enrichment_status === 'failed'" class="mt-3 rounded-[7px] border-2 border-ink bg-error-container p-3 text-xs text-on-error-container" role="alert">
            <p class="font-bold uppercase">Enrichment Gagal</p>
            <p class="mt-1 leading-relaxed">{{ selected.enrichment_error || 'Gagal menghasilkan informasi kosakata dari Gemini API.' }}</p>
            <button
              type="button"
              class="mt-2.5 inline-flex h-9 items-center gap-1.5 rounded-md border-2 border-ink bg-primary px-3 text-[11px] font-bold uppercase text-on-primary shadow-[2px_2px_0_#171717]"
              @click="retryEnrichment(selected)"
            >
              <RefreshCw class="h-3.5 w-3.5" /> Retry Enrichment
            </button>
          </div>

          <template v-if="!detailLoading && !detailError">
          <section v-if="selected.language === 'EN' && selected.translation_id" class="mt-4 rounded-[7px] border-2 border-ink bg-surface px-3 py-3 shadow-[3px_3px_0_#171717]">
            <h3 class="text-[12px] font-bold text-primary">
              Terjemahan Indonesia
            </h3>
            <p class="mt-1.5 text-[14px] font-medium leading-[1.55] text-ink">{{ selected.translation_id }}</p>
          </section>

          <section v-if="selected.definition" class="mt-3 rounded-[7px] border-2 border-ink bg-surface px-3 py-3 shadow-[3px_3px_0_#171717]">
            <h3 class="text-[12px] font-bold text-primary">
              {{ selected.language === 'EN' ? 'English definition' : 'Definisi Utama (ID)' }}
            </h3>
            <p class="mt-1.5 text-[13px] leading-[1.55] text-ink">{{ selected.definition }}</p>
          </section>

          <section v-if="selected.example_sentence" class="relative mt-4">
            <div class="mb-2 flex items-center justify-between">
              <h3 class="text-[12px] font-bold text-primary">Contoh kalimat</h3>
            </div>
            <span class="absolute right-2 top-[16px] z-10 rounded-[5px] border border-ink bg-ink px-2 py-1 text-[8px] font-bold text-white">✣ GANBATTE!!</span>
            <div class="relative rounded-[7px] border-2 border-ink bg-surface px-3 py-3 pr-10 shadow-[3px_3px_0_#171717]">
              <p class="text-[13px] italic leading-[1.6] text-ink"><template v-for="(part, index) in highlightedParts(selected.example_sentence)" :key="index"><mark v-if="part.highlight" class="rounded-[3px] bg-primary px-[2px] text-white">{{ part.text }}</mark><template v-else>{{ part.text }}</template></template></p>
            </div>
          </section>

          <section v-if="selected.language === 'EN' && selected.example_translation" class="mt-3 rounded-[7px] border-2 border-ink bg-surface px-3 py-3 shadow-[3px_3px_0_#171717]">
            <h3 class="text-[12px] font-bold text-primary">Terjemahan contoh</h3>
            <p class="mt-1.5 text-[13px] leading-[1.55] text-ink"><template v-for="(part, index) in highlightedTranslationParts(selected.example_translation)" :key="index"><mark v-if="part.highlight" class="rounded-[3px] bg-primary px-[2px] text-white">{{ part.text }}</mark><template v-else>{{ part.text }}</template></template></p>
          </section>

          <section v-if="selected.synonyms?.length" class="mt-4 rounded-[7px] border-2 border-ink bg-surface px-3 py-3 shadow-[3px_3px_0_#171717]">
            <div class="mb-1.5 flex items-center justify-between">
              <h3 class="text-[12px] font-bold text-primary">Sinonim</h3>
              <span class="text-[9px] font-bold uppercase text-ink-muted">{{ selected.synonyms.length }} Kata</span>
            </div>
            <div class="flex flex-wrap gap-1.5">
              <span v-for="(synonym, index) in selected.synonyms" :key="`${synonym}-${index}`" class="inline-flex max-w-full items-center rounded-full border border-ink/15 bg-paper px-2.5 py-1 text-[11px] font-bold leading-tight text-ink">
                {{ synonym }}
              </span>
            </div>
          </section>

          <div class="mt-4 grid grid-cols-2 gap-2">
            <button type="button" :disabled="selectedIndex <= 0" class="flex h-10 items-center justify-center gap-1 rounded-[7px] border-2 border-ink bg-surface text-[10px] font-bold uppercase text-ink shadow-[2px_2px_0_#171717] disabled:opacity-35 disabled:shadow-none" @click="moveDetail(-1)">
              <ChevronLeft class="h-4 w-4" />Sebelumnya
            </button>
            <button type="button" :disabled="selectedIndex < 0 || selectedIndex >= items.length - 1" class="flex h-10 items-center justify-center gap-1 rounded-[7px] border-2 border-ink bg-surface text-[10px] font-bold uppercase text-ink shadow-[2px_2px_0_#171717] disabled:opacity-35 disabled:shadow-none" @click="moveDetail(1)">
              Selanjutnya<ChevronRight class="h-4 w-4" />
            </button>
          </div>
          </template>
        </article>
      </Transition>
    </div>
  </div>
</template>

<style scoped>
.sheet-enter-active, .sheet-leave-active { transition: opacity 180ms ease, transform 180ms ease; }
.sheet-enter-from, .sheet-leave-to { opacity: 0; transform: translateY(24px); }
</style>
