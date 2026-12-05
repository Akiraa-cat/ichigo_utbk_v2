<script setup lang="ts">
import { BookOpen, ChevronLeft, ChevronRight, LoaderCircle, Search, SlidersHorizontal, X } from '@lucide/vue'
import { computed, nextTick, onBeforeUnmount, onMounted, reactive, ref, watch } from 'vue'
import MathText from '~/components/shared/MathText.vue'
import SelectDropdown from '~/components/shared/SelectDropdown.vue'
import SafeSvgDiagram from '~/components/shared/SafeSvgDiagram.vue'

definePageMeta({ layout: 'default' })

type Difficulty = 'basic' | 'utbk' | 'hots'
type ResponseStatus = 'answered' | 'unanswered' | 'correct' | 'incorrect'
interface QuestionItem {
  questionId: string
  attemptId: string
  question: string
  topic: string
  difficulty: Difficulty
  order: number
  createdAt: string | null
  nodeId: string | null
  contentId: string | null
  targetId: string
  category: string | null
  attemptStatus: 'completed'
  source: 'manual' | 'ai'
  selectedAnswer: string | null
  isCorrect: boolean | null
  sourceTitle: string
  responseStatus: ResponseStatus
}

interface QuestionDetail {
  questionId: string
  attemptId: string
  question: string
  questionType: 'multiple_choice'
  options: Array<{ id: string; text: string }>
  correctAnswer: string | null
  explanation: string | null
  difficulty: Difficulty
  order: number
  topic: string
  references: string[]
  diagram: string | null
  nodeId: string | null
  contentId: string | null
  sourceTitle: string
  source: 'manual' | 'ai'
  attemptStatus: 'completed'
  selectedAnswer: string | null
  isCorrect: boolean | null
}

const pageSize = 30
const defaultFilters = {
  source: 'all',
  targetId: 'all',
  category: 'all',
  difficulty: 'all',
  status: 'all',
}
const activeFilters = reactive({ ...defaultFilters })
const draftFilters = reactive({ ...defaultFilters })
const searchText = ref('')
const filtersOpen = ref(false)
const filterError = ref('')
const filterTrigger = ref<HTMLButtonElement | null>(null)
const filterCloseButton = ref<HTMLButtonElement | null>(null)
const items = ref<QuestionItem[]>([])
const targetOptions = ref<Array<{ id: string; title: string; type: string }>>([])
const categoryOptions = ref<string[]>([])
const total = ref(0)
const page = ref(1)
const loading = ref(true)
const errorMessage = ref('')
const detailLoading = ref(false)
const detailError = ref('')
const selectedItem = ref<QuestionItem | null>(null)
const detail = ref<QuestionDetail | null>(null)
const difficultyLabels: Record<Difficulty, string> = {
  basic: 'Dasar',
  utbk: 'Standar UTBK',
  hots: 'HOTS',
}
const statusLabels: Record<ResponseStatus, string> = {
  answered: 'Dijawab',
  unanswered: 'Belum dijawab',
  correct: 'Benar',
  incorrect: 'Salah',
}
const pageCount = computed(() => Math.max(1, Math.ceil(total.value / pageSize)))
const activeFilterCount = computed(() => Object.entries(activeFilters)
  .filter(([key, value]) => value !== defaultFilters[key as keyof typeof defaultFilters]).length)
const hasSearchOrFilters = computed(() => Boolean(searchText.value.trim()) || activeFilterCount.value > 0)
const activeFilterSummary = computed(() => {
  const labels = [
    activeFilters.source !== 'all'
      ? activeFilters.source === 'materi' ? 'Materi' : 'Knowledge Graph'
      : '',
    activeFilters.category !== 'all' ? activeFilters.category : '',
    activeFilters.targetId !== 'all' ? targetOptions.value.find(item => item.id === activeFilters.targetId)?.title || '' : '',
    activeFilters.difficulty !== 'all' ? difficultyLabels[activeFilters.difficulty as Difficulty] : '',
    activeFilters.status !== 'all' ? statusLabels[activeFilters.status as ResponseStatus] : '',
  ].filter(Boolean)
  return labels.length > 2 ? `${labels.slice(0, 2).join(' · ')} · +${labels.length - 2} filter` : labels.join(' · ')
})
const formattedCreatedAt = computed(() => {
  if (!detail.value) return ''
  const createdAt = items.value.find(item => item.questionId === detail.value?.questionId
    && item.attemptId === detail.value?.attemptId)?.createdAt
  return createdAt
    ? new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(createdAt))
    : ''
})

let requestSequence = 0
let debounce: ReturnType<typeof setTimeout> | null = null

async function loadQuestions() {
  const sequence = ++requestSequence
  loading.value = true
  errorMessage.value = ''
  try {
    const response = await $fetch<{
      items: QuestionItem[]
      total: number
      targets: Array<{ id: string; title: string; type: string }>
      categories: string[]
    }>('/api/question-library', {
      query: {
        ...activeFilters,
        search: searchText.value,
        page: page.value,
      },
    })
    if (sequence !== requestSequence) return
    items.value = response.items
    total.value = response.total
    targetOptions.value = response.targets
    categoryOptions.value = response.categories
    if (selectedItem.value && !items.value.some(item => item.questionId === selectedItem.value?.questionId
      && item.attemptId === selectedItem.value?.attemptId)) {
      selectedItem.value = null
      detail.value = null
    }
  } catch (error) {
    if (sequence !== requestSequence) return
    errorMessage.value = error instanceof Error ? error.message : 'Daftar soal gagal dimuat.'
  } finally {
    if (sequence === requestSequence) loading.value = false
  }
}

async function openQuestion(item: QuestionItem) {
  selectedItem.value = item
  detail.value = null
  detailLoading.value = true
  detailError.value = ''
  try {
    detail.value = await $fetch<QuestionDetail>(
      `/api/question-library/${encodeURIComponent(item.attemptId)}/${encodeURIComponent(item.questionId)}`,
    )
  } catch (error) {
    detailError.value = error instanceof Error ? error.message : 'Detail soal gagal dimuat.'
  } finally {
    detailLoading.value = false
  }
}

function statusClass(status: ResponseStatus) {
  if (status === 'correct') return 'border-secondary bg-secondary/10 text-secondary'
  if (status === 'incorrect') return 'border-primary bg-manga-red-soft text-primary'
  if (status === 'answered') return 'border-ink/25 bg-surface-container text-ink'
  return 'border-ink/15 bg-surface text-ink-muted'
}

async function openFilters(resetDraft = false) {
  Object.assign(draftFilters, resetDraft ? defaultFilters : activeFilters)
  filterError.value = ''
  filtersOpen.value = true
  await nextTick()
  filterCloseButton.value?.focus()
}

function cancelFilters() {
  Object.assign(draftFilters, activeFilters)
  filterError.value = ''
  filtersOpen.value = false
  nextTick(() => filterTrigger.value?.focus())
}

function resetDraftFilters() {
  Object.assign(draftFilters, defaultFilters)
  filterError.value = ''
}

function applyFilters() {
  const validSource = ['all', 'knowledge-graph', 'materi'].includes(draftFilters.source)
  const validTarget = draftFilters.targetId === 'all' || targetOptions.value.some(option => option.id === draftFilters.targetId)
  const validCategory = draftFilters.category === 'all' || categoryOptions.value.includes(draftFilters.category)
  const validDifficulty = ['all', 'basic', 'utbk', 'hots'].includes(draftFilters.difficulty)
  const validStatus = ['all', 'answered', 'unanswered', 'correct', 'incorrect'].includes(draftFilters.status)
  if (!validSource || !validTarget || !validCategory || !validDifficulty || !validStatus) {
    filterError.value = 'Kombinasi filter tidak valid. Periksa kembali pilihanmu.'
    return
  }
  Object.assign(activeFilters, draftFilters)
  page.value = 1
  filtersOpen.value = false
  filterError.value = ''
  nextTick(() => filterTrigger.value?.focus())
}

watch(searchText, () => {
  page.value = 1
  if (debounce) clearTimeout(debounce)
  debounce = setTimeout(() => void loadQuestions(), 250)
})
watch(activeFilters, () => {
  page.value = 1
  if (debounce) clearTimeout(debounce)
  debounce = setTimeout(() => void loadQuestions(), 250)
}, { deep: true })
watch(page, () => void loadQuestions())
onMounted(loadQuestions)

onBeforeUnmount(() => {
  if (debounce) clearTimeout(debounce)
})
</script>

<template>
  <main class="mx-auto w-full max-w-6xl space-y-5 pb-10">
    <header class="border-b-2 border-ink pb-4">
      <p class="text-[10px] font-black uppercase tracking-[.2em] text-primary">ICHIGO · BANK PRIBADI</p>
      <h1 class="mt-1 font-bebas text-4xl text-ink sm:text-5xl">DAFTAR SOAL & PEMBAHASAN</h1>
      <p class="mt-2 max-w-2xl text-sm leading-relaxed text-ink-muted">Kumpulan soal dari checkpoint yang sudah selesai. Paket tes yang belum dikumpulkan tidak ditampilkan di sini. Soal dan riwayat jawaban hanya dapat diakses oleh pemilik akun.</p>
    </header>

    <section class="rounded-xl border-2 border-ink bg-surface p-4 manga-shadow sm:p-5">
      <div class="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p class="text-[10px] font-bold uppercase tracking-widest text-ink-muted">SOAL TERSIMPAN</p>
          <p class="font-bebas text-3xl text-ink">{{ total }}</p>
        </div>
        <div class="flex w-full min-w-0 gap-2 lg:max-w-2xl">
          <label class="relative min-w-0 flex-1">
            <span class="sr-only">Cari soal</span>
            <Search class="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
            <input v-model="searchText" type="search" maxlength="120" placeholder="Cari soal atau topik" class="min-h-11 w-full rounded-lg border-2 border-ink bg-surface pl-9 pr-10 text-sm text-ink shadow-[2px_2px_0_rgba(23,23,23,.12)] outline-none focus:border-primary focus:ring-2 focus:ring-primary/15">
            <button v-if="searchText" type="button" aria-label="Hapus pencarian" class="absolute right-2 top-1/2 -translate-y-1/2 rounded-md p-1.5 text-ink-muted hover:bg-manga-red-soft hover:text-primary" @click="searchText = ''"><X class="h-4 w-4" /></button>
          </label>
          <button ref="filterTrigger" type="button" :aria-expanded="filtersOpen" aria-haspopup="dialog" class="relative inline-flex min-h-11 shrink-0 items-center gap-2 rounded-lg border-2 border-ink bg-surface px-3 text-xs font-bold uppercase text-ink shadow-[2px_2px_0_rgba(23,23,23,.12)] transition hover:bg-manga-red-soft focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary" @click="openFilters()">
            <SlidersHorizontal class="h-4 w-4 text-primary" />
            <span class="hidden sm:inline">Filter</span>
            <span v-if="activeFilterCount" class="grid min-h-5 min-w-5 place-items-center rounded-full border border-ink bg-primary px-1 text-[10px] font-black text-on-primary">{{ activeFilterCount }}</span>
          </button>
        </div>
      </div>
      <p v-if="activeFilterSummary" class="mt-2 truncate text-[11px] font-semibold text-ink-muted" :title="activeFilterSummary">Filter aktif: {{ activeFilterSummary }}</p>
    </section>

    <div v-if="filtersOpen" class="fixed inset-0 z-[110] bg-ink/45" @click.self="cancelFilters" @keydown.esc.stop.prevent="cancelFilters">
      <section role="dialog" aria-modal="true" aria-labelledby="question-filter-title" class="absolute inset-x-0 bottom-0 flex max-h-[88dvh] flex-col overflow-hidden rounded-t-2xl border-2 border-b-0 border-ink bg-surface shadow-[0_-4px_0_rgba(23,23,23,.2)] pb-[calc(env(safe-area-inset-bottom)_+_0.5rem)] sm:inset-x-auto sm:bottom-auto sm:right-6 sm:top-24 sm:max-h-[calc(100dvh-7rem)] sm:w-[min(92vw,620px)] sm:rounded-xl sm:border-b-2 sm:pb-0 sm:shadow-[4px_5px_0_rgba(23,23,23,.25)]" @keydown.esc.stop.prevent="cancelFilters">
        <header class="flex shrink-0 items-center justify-between border-b-2 border-ink px-4 py-3 sm:px-5">
          <div>
            <p class="text-[9px] font-black uppercase tracking-[.18em] text-primary">PREFERENSI BANK SOAL</p>
            <h2 id="question-filter-title" class="font-bebas text-2xl text-ink">Filter Soal</h2>
          </div>
          <button ref="filterCloseButton" type="button" aria-label="Tutup filter soal" class="grid h-10 w-10 place-items-center rounded-lg border-2 border-ink bg-surface text-ink hover:bg-manga-red-soft" @click="cancelFilters"><X class="h-5 w-5" /></button>
        </header>
        <div class="min-h-0 flex-1 overflow-y-auto overscroll-contain p-4 sm:p-5">
          <div class="grid gap-4 sm:grid-cols-2">
            <label class="block text-xs font-bold uppercase text-ink">Sumber soal
              <SelectDropdown v-model="draftFilters.source" :options="[
                { value: 'all', label: 'Semua sumber' },
                { value: 'knowledge-graph', label: 'Knowledge Graph' },
                { value: 'materi', label: 'Materi' },
              ]" label="Sumber soal" />
            </label>
            <label class="block text-xs font-bold uppercase text-ink">Subtes atau kategori
              <SelectDropdown v-model="draftFilters.category" :options="[
                { value: 'all', label: 'Semua subtes/kategori' },
                ...categoryOptions.map(category => ({ value: category, label: category })),
              ]" label="Subtes atau kategori" searchable />
            </label>
            <label class="block text-xs font-bold uppercase text-ink sm:col-span-2">Materi atau konsep
              <SelectDropdown v-model="draftFilters.targetId" :options="[
                { value: 'all', label: 'Semua materi/konsep' },
                ...targetOptions.map(target => ({ value: target.id, label: target.title })),
              ]" label="Materi atau konsep" searchable />
            </label>
            <label class="block text-xs font-bold uppercase text-ink">Tingkat kesulitan
              <SelectDropdown v-model="draftFilters.difficulty" :options="[
                { value: 'all', label: 'Semua tingkat' },
                { value: 'basic', label: 'Dasar' },
                { value: 'utbk', label: 'Standar UTBK' },
                { value: 'hots', label: 'HOTS' },
              ]" label="Tingkat kesulitan" />
            </label>
            <label class="block text-xs font-bold uppercase text-ink">Status pengerjaan
              <SelectDropdown v-model="draftFilters.status" :options="[
                { value: 'all', label: 'Semua status' },
                { value: 'unanswered', label: 'Belum dikerjakan' },
                { value: 'answered', label: 'Sudah dikerjakan' },
                { value: 'correct', label: 'Benar' },
                { value: 'incorrect', label: 'Salah' },
              ]" label="Status pengerjaan" />
            </label>
          </div>
          <p v-if="filterError" role="alert" class="mt-3 rounded-lg border border-primary/40 bg-manga-red-soft p-2 text-xs text-primary">{{ filterError }}</p>
        </div>
        <footer class="flex shrink-0 justify-between gap-2 border-t-2 border-ink/15 bg-surface-container-low p-3 sm:px-5">
          <button type="button" class="min-h-11 rounded-lg border-2 border-ink bg-surface px-4 text-xs font-bold uppercase text-ink hover:bg-manga-red-soft" @click="resetDraftFilters">Reset</button>
          <button type="button" class="min-h-11 rounded-lg border-2 border-ink bg-primary px-5 text-xs font-bold uppercase text-on-primary shadow-[2px_2px_0_rgba(23,23,23,.2)] hover:brightness-95" @click="applyFilters">Terapkan</button>
        </footer>
      </section>
    </div>

    <p v-if="errorMessage" role="alert" class="rounded-lg border-2 border-primary bg-manga-red-soft p-3 text-sm text-primary">{{ errorMessage }}</p>
    <div v-if="loading && !items.length" role="status" class="rounded-xl border-2 border-ink bg-surface p-6 text-sm font-bold text-ink-muted">
      <LoaderCircle class="mr-2 inline h-4 w-4 animate-spin" /> Memuat daftar soal...
    </div>
    <section v-else-if="!items.length" class="rounded-xl border-2 border-ink bg-surface p-7 text-center manga-shadow">
      <BookOpen class="mx-auto h-9 w-9 text-primary" />
      <h2 class="mt-3 font-bebas text-2xl text-ink">{{ hasSearchOrFilters ? 'Tidak ada soal yang cocok' : 'Belum ada soal tersimpan' }}</h2>
      <p class="mt-1 text-sm text-ink-muted">{{ hasSearchOrFilters ? 'Tidak ada soal yang sesuai dengan pencarian dan filter aktif.' : 'Selesaikan atau mulai checkpoint dari Knowledge Graph atau Materi untuk menambahkan soal ke perpustakaan.' }}</p>
      <div v-if="hasSearchOrFilters" class="mt-4 flex flex-wrap justify-center gap-2">
        <button v-if="searchText" type="button" class="rounded-lg border border-ink/25 bg-surface-container px-3 py-2 text-xs font-bold uppercase text-ink" @click="searchText = ''">Hapus pencarian</button>
        <button v-if="activeFilterCount" type="button" class="rounded-lg border-2 border-ink bg-manga-red-soft px-3 py-2 text-xs font-bold uppercase text-manga-red-dark" @click="openFilters(true)">Atur ulang filter</button>
      </div>
    </section>

    <div v-else class="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(320px,.9fr)]">
      <section class="space-y-3" aria-label="Daftar soal">
        <article
          v-for="item in items"
          :key="`${item.targetId}:${item.question}`"
          class="rounded-xl border-2 p-4 transition-shadow hover:shadow-[3px_4px_0_rgba(23,23,23,.18)]"
          :class="item.responseStatus === 'correct'
            ? 'border-secondary bg-secondary/5'
            : item.responseStatus === 'incorrect'
              ? 'border-primary bg-manga-red-soft/30'
              : 'border-ink bg-surface'"
        >
          <button type="button" class="block w-full text-left" @click="openQuestion(item)">
            <div class="flex items-start justify-between gap-3">
              <div class="min-w-0 flex-1">
                <MathText :value="item.question" block class="line-clamp-3 text-sm font-semibold leading-relaxed text-ink" />
              </div>
              <span class="shrink-0 rounded-md border px-2 py-1 text-[9px] font-black uppercase" :class="statusClass(item.responseStatus)">{{ statusLabels[item.responseStatus] }}</span>
            </div>
            <div class="mt-3 flex flex-wrap gap-1.5">
              <span class="rounded-md border border-ink/15 bg-surface-container-low px-2 py-1 text-[9px] font-bold text-ink">{{ item.sourceTitle }}</span>
              <span class="rounded-md border border-ink/15 bg-surface-container-low px-2 py-1 text-[9px] font-bold text-ink">{{ item.topic }}</span>
              <span class="rounded-md border border-ink/15 bg-surface-container-low px-2 py-1 text-[9px] font-bold text-ink">{{ difficultyLabels[item.difficulty] }}</span>
              <span v-if="item.source === 'manual'" class="rounded-md border border-ink/15 bg-surface-container-low px-2 py-1 text-[9px] font-bold text-ink">Manual</span>
              <span v-if="item.createdAt" class="px-1 py-1 text-[9px] text-ink-muted">{{ new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium' }).format(new Date(item.createdAt)) }}</span>
            </div>
          </button>
        </article>
        <div v-if="pageCount > 1" class="flex items-center justify-between rounded-lg border border-ink/15 bg-surface p-2">
          <button type="button" :disabled="page <= 1" class="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-bold disabled:opacity-40" @click="page--"><ChevronLeft class="h-4 w-4" /> Sebelumnya</button>
          <span class="text-xs font-bold text-ink-muted">Halaman {{ page }} / {{ pageCount }}</span>
          <button type="button" :disabled="page >= pageCount" class="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-bold disabled:opacity-40" @click="page++">Berikutnya <ChevronRight class="h-4 w-4" /></button>
        </div>
      </section>

      <aside class="min-w-0">
        <section v-if="!selectedItem" class="sticky top-20 rounded-xl border-2 border-dashed border-ink/25 bg-surface/70 p-6 text-center text-sm text-ink-muted">
          Pilih soal untuk melihat jawaban dan pembahasannya.
        </section>
        <section v-else class="sticky top-20 max-h-[calc(100vh-6rem)] overflow-y-auto rounded-xl border-2 border-ink bg-surface p-4 manga-shadow sm:p-5">
          <div class="flex items-start justify-between gap-3">
            <div>
              <p class="text-[9px] font-black uppercase tracking-widest text-primary">DETAIL SOAL {{ selectedItem.order }}</p>
              <p class="mt-1 text-xs font-bold text-ink-muted">{{ selectedItem.sourceTitle }} · {{ difficultyLabels[selectedItem.difficulty] }}<span v-if="detail?.source === 'manual'"> · Manual</span></p>
            </div>
            <button type="button" aria-label="Tutup detail soal" class="rounded-md p-1.5 text-ink-muted hover:bg-surface-container" @click="selectedItem = null; detail = null"><X class="h-4 w-4" /></button>
          </div>
          <div v-if="detailLoading" role="status" class="py-8 text-center text-sm text-ink-muted"><LoaderCircle class="mr-2 inline h-4 w-4 animate-spin" />Memuat pembahasan...</div>
          <p v-else-if="detailError" role="alert" class="mt-4 text-sm text-primary">{{ detailError }}</p>
          <template v-else-if="detail">
            <MathText :value="detail.question" block class="mt-4 text-base leading-relaxed text-ink" />
            <SafeSvgDiagram v-if="detail.diagram" :source="detail.diagram" class="mt-3 rounded-lg border border-ink/15 bg-surface-container-low p-2" />
            <div class="mt-4 space-y-2">
              <div v-for="option in detail.options" :key="option.id" class="rounded-lg border-2 p-3 text-sm" :class="option.id === detail.correctAnswer ? 'border-secondary bg-secondary/10' : option.id === detail.selectedAnswer ? 'border-primary bg-manga-red-soft/40' : 'border-ink/15 bg-surface'">
                <span class="mr-1 font-black">{{ option.id }}.</span><MathText :value="option.text" />
                <span v-if="option.id === detail.correctAnswer" class="ml-1 text-[10px] font-black uppercase text-secondary">Kunci jawaban</span>
                <span v-else-if="option.id === detail.selectedAnswer" class="ml-1 text-[10px] font-black uppercase text-primary">Jawabanmu</span>
              </div>
            </div>
            <p class="mt-4 text-[10px] font-bold uppercase tracking-wide text-ink-muted">{{ detail.topic }} · {{ difficultyLabels[detail.difficulty] }}</p>
            <div v-if="detail.explanation" class="mt-4 rounded-lg border-2 border-ink bg-surface-container-low p-4">
              <p class="text-[10px] font-black uppercase tracking-widest text-primary">PEMBAHASAN</p>
              <MathText :value="detail.explanation" block class="mt-2 text-sm leading-relaxed text-ink" />
            </div>
            <p v-else class="mt-4 rounded-lg border border-ink/15 bg-surface-container-low p-3 text-xs text-ink-muted">Kunci jawaban dan pembahasan tersedia setelah tes selesai.</p>
            <p v-if="detail.references.length" class="mt-3 text-[10px] text-ink-muted">Referensi: {{ detail.references.join(' · ') }}</p>
            <p v-if="formattedCreatedAt" class="mt-2 text-[10px] text-ink-muted">Dibuat {{ formattedCreatedAt }}</p>
          </template>
        </section>
      </aside>
    </div>
  </main>
</template>
