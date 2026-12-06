<script setup lang="ts">
import { ArrowLeft, ArrowRight, LoaderCircle } from '@lucide/vue'
import { useRoute } from '#imports'
import type { MiniExamDomain, MiniExamMissionSummary } from '~/types/mini-exam'
import { formatMiniExamPeriod } from '~/utils/miniExamDate'

definePageMeta({ layout: 'default' })

interface HistoryResponse {
  page: number
  pageSize: number
  total: number
  hasMore: boolean
  summary: {
    completedCount: number
    averageScore: number
    accuracy: number
    correctCount: number
    incorrectCount: number
    totalMissions: number
    overdueCount: number
    availableCount: number
    inProgressCount: number
  }
  missions: MiniExamMissionSummary[]
}

const domains: MiniExamDomain[] = [
  { id: 'bahasa-indonesia', label: 'Bahasa Indonesia' },
  { id: 'bahasa-inggris', label: 'Bahasa Inggris' },
  { id: 'matematika', label: 'Matematika' },
  { id: 'logika', label: 'Logika' },
]
const levels: Array<{ value: string; label: string }> = [
  { value: '', label: 'Semua level' },
  { value: 'fundamental', label: 'Fundamental' },
  { value: 'intermediate', label: 'Intermediate' },
  { value: 'advanced', label: 'Advanced' },
]
const statuses = [
  { value: '', label: 'Semua status' },
  { value: 'not_started', label: 'Belum dikerjakan' },
  { value: 'in_progress', label: 'Sedang dikerjakan' },
  { value: 'completed', label: 'Selesai' },
  { value: 'correct', label: 'Ada jawaban benar' },
  { value: 'incorrect', label: 'Ada jawaban salah' },
  { value: 'overdue', label: 'Selesai terlambat' },
]
const route = useRoute()
const filters = reactive({
  level: typeof route.query.level === 'string' ? route.query.level : '',
  domain: typeof route.query.domain === 'string' ? route.query.domain : '',
  status: '',
  from: '',
  through: '',
})
const data = ref<HistoryResponse | null>(null)
const missions = ref<MiniExamMissionSummary[]>([])
const currentPage = ref(1)
const loading = ref(true)
const loadingMore = ref(false)
const errorMessage = ref('')

function errorText(error: unknown) {
  const response = error && typeof error === 'object' && 'data' in error ? error.data : null
  return response && typeof response === 'object' && 'statusMessage' in response && typeof response.statusMessage === 'string'
    ? response.statusMessage
    : 'Riwayat Mini Exam belum dapat dimuat. Coba lagi.'
}

async function loadPage(page: number) {
  if (page === 1) loading.value = true
  else loadingMore.value = true
  errorMessage.value = ''
  try {
    const query: Record<string, string> = { page: String(page) }
    for (const [key, value] of Object.entries(filters)) {
      if (value) query[key] = value
    }
    const response = await $fetch<HistoryResponse>('/api/mini-exam/history', { query })
    data.value = response
    missions.value = page === 1 ? response.missions : [...missions.value, ...response.missions]
    currentPage.value = page
  } catch (error) {
    errorMessage.value = errorText(error)
  } finally {
    loading.value = false
    loadingMore.value = false
  }
}

function applyFilters() {
  void loadPage(1)
}

onMounted(() => { void loadPage(1) })

function dateLabel(value: string) {
  return new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeZone: 'Asia/Jakarta' }).format(new Date(value))
}

function statusLabel(mission: MiniExamMissionSummary) {
  if (mission.wasOverdue) return 'Selesai terlambat'
  if (mission.status === 'overdue') return `Terlambat ${mission.overdueDays} hari`
  if (mission.attemptStatus === 'in_progress' && !mission.answeredCount) return 'Belum dikerjakan'
  if (mission.status === 'completed') return 'Selesai'
  if (mission.status === 'in_progress') return 'Sedang dikerjakan'
  if (mission.status === 'upcoming') return 'Akan datang'
  return 'Tersedia'
}

function statusClass(mission: MiniExamMissionSummary) {
  if (mission.status === 'overdue' || mission.wasOverdue) return 'text-error'
  if (mission.status === 'completed') return 'text-on-tertiary-fixed'
  if (mission.status === 'in_progress') return 'text-primary'
  return 'text-ink-muted'
}

function itemHref(mission: MiniExamMissionSummary) {
  return mission.attemptStatus === 'completed' && mission.attemptId
    ? `/mini-exam/results/${mission.attemptId}`
    : mission.attemptId
      ? `/mini-exam/attempts/${mission.attemptId}`
    : `/mini-exam/missions/${mission.missionId}`
}
</script>

<template>
  <div class="mx-auto max-w-5xl px-4 pb-10 pt-5 text-ink md:px-6">
    <section class="rounded-xl border-2 border-ink bg-surface p-5 manga-shadow sm:p-7">
      <p class="text-xs font-bold uppercase tracking-[0.15em] text-primary">Perjalanan latihanmu</p>
      <h1 class="mt-1 font-bebas text-5xl uppercase leading-none">Riwayat Mini Exam</h1>
      <p class="mt-2 text-sm text-ink-muted">Attempt yang tersimpan dari seluruh bidang dan level.</p>
      <NuxtLink
        to="/mini-exam"
        class="mt-4 inline-flex min-h-10 items-center gap-2 rounded-lg border-2 border-ink bg-paper px-3 text-xs font-bold uppercase manga-shadow-sm hover:bg-manga-red-soft"
      >
        <ArrowLeft class="h-4 w-4" aria-hidden="true" /> Kembali ke Mini Exam
      </NuxtLink>
    </section>

    <section v-if="data?.summary" class="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Ringkasan riwayat Mini Exam">
      <article class="rounded-lg border-2 border-ink bg-surface p-3">
        <p class="text-[10px] font-bold uppercase tracking-wide text-ink-muted">Attempt selesai</p>
        <p class="mt-1 font-bebas text-3xl leading-none">{{ data.summary.completedCount }}</p>
      </article>
      <article class="rounded-lg border border-ink/15 bg-surface p-3">
        <p class="text-[10px] font-bold uppercase tracking-wide text-ink-muted">Rata-rata nilai</p>
        <p class="mt-1 font-bebas text-3xl leading-none">{{ data.summary.averageScore }}%</p>
      </article>
      <article class="rounded-lg border border-ink/15 bg-surface p-3">
        <p class="text-[10px] font-bold uppercase tracking-wide text-ink-muted">Akurasi gabungan</p>
        <p class="mt-1 font-bebas text-3xl leading-none">{{ data.summary.accuracy }}%</p>
      </article>
      <article class="rounded-lg border border-ink/15 bg-surface p-3">
        <p class="text-[10px] font-bold uppercase tracking-wide text-ink-muted">Benar / salah</p>
        <p class="mt-1 font-bebas text-3xl leading-none">{{ data.summary.correctCount }} / {{ data.summary.incorrectCount }}</p>
      </article>
    </section>
    <div v-if="data?.summary" class="mt-2 flex flex-wrap gap-2 text-[11px] font-semibold text-ink-muted">
      <span class="rounded-full bg-surface px-3 py-1.5">Total attempt {{ data.summary.totalMissions }}</span>
      <span class="rounded-full bg-error-container px-3 py-1.5 text-error">Terlambat {{ data.summary.overdueCount }}</span>
    </div>

    <section class="mt-5 rounded-xl border-2 border-ink bg-surface p-4 manga-shadow-sm" aria-labelledby="filter-title">
      <h2 id="filter-title" class="font-condensed text-lg font-bold uppercase">Filter riwayat</h2>
      <div class="mt-3 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
        <MiniExamHistoryFilter v-model="filters.level" label="Level" :options="levels" @change="applyFilters" />
        <MiniExamHistoryFilter
          v-model="filters.domain"
          label="Bidang"
          :options="[{ value: '', label: 'Semua bidang' }, ...domains.map(domain => ({ value: domain.id, label: domain.label }))]"
          @change="applyFilters"
        />
        <MiniExamHistoryFilter v-model="filters.status" label="Status" :options="statuses" @change="applyFilters" />
        <label class="text-[10px] font-bold uppercase tracking-wide text-ink-muted">
          Dari tanggal
          <input v-model="filters.from" type="date" class="mt-1 min-h-[60px] w-full rounded-xl border-2 border-ink bg-paper px-4 text-sm font-semibold text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary" @change="applyFilters" />
        </label>
        <label class="text-[10px] font-bold uppercase tracking-wide text-ink-muted">
          Sampai tanggal
          <input v-model="filters.through" type="date" class="mt-1 min-h-[60px] w-full rounded-xl border-2 border-ink bg-paper px-4 text-sm font-semibold text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary" @change="applyFilters" />
        </label>
      </div>
    </section>

    <section class="mt-5" aria-label="Daftar riwayat Mini Exam">
      <p v-if="loading" class="flex items-center gap-2 rounded-xl border-2 border-ink/15 bg-surface p-5 text-sm text-ink-muted" role="status">
        <LoaderCircle class="h-4 w-4 animate-spin" aria-hidden="true" /> Memuat riwayat...
      </p>
      <p v-else-if="errorMessage" class="rounded-xl border-2 border-error bg-error-container p-4 text-sm text-error" role="alert">
        {{ errorMessage }}
        <button type="button" class="ml-2 font-bold underline" @click="loadPage(1)">Coba lagi</button>
      </p>
      <div v-else-if="missions.length" class="grid gap-2">
        <NuxtLink
          v-for="mission in missions"
          :key="mission.attemptId || mission.missionId"
          :to="itemHref(mission)"
          class="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-ink/15 bg-surface p-3 transition-colors hover:border-ink/50 hover:bg-paper"
        >
          <div class="min-w-0">
            <p class="text-[10px] font-bold uppercase tracking-wide text-primary">{{ mission.level }} · {{ mission.domain }}</p>
            <h3 class="mt-1 truncate text-sm font-bold">Periode {{ formatMiniExamPeriod(mission.periodStart, mission.deadlineAt) }}</h3>
            <p class="mt-1 text-[11px] text-ink-muted">{{ mission.questionCount }} soal · Tenggat {{ dateLabel(mission.deadlineAt) }}</p>
          </div>
          <div class="flex items-center gap-3">
            <div class="text-right">
              <p class="text-xs font-bold" :class="statusClass(mission)">{{ statusLabel(mission) }}</p>
              <p v-if="mission.attemptStatus === 'completed'" class="mt-0.5 text-[11px] text-ink-muted">
                {{ mission.score }}% · {{ mission.correctCount }} benar
              </p>
            </div>
            <ArrowRight class="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
          </div>
        </NuxtLink>
      </div>
      <p v-else class="rounded-xl border-2 border-ink/15 bg-surface p-5 text-sm text-ink-muted">
        Tidak ada misi yang cocok dengan filter. Hapus atau ubah filter untuk melihat lebih banyak riwayat.
      </p>
      <button
        v-if="data?.hasMore && !loading"
        type="button"
        class="mt-4 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border-2 border-ink bg-surface px-4 text-xs font-bold uppercase manga-shadow-sm hover:bg-manga-red-soft disabled:opacity-60"
        :disabled="loadingMore"
        @click="loadPage(currentPage + 1)"
      >
        <LoaderCircle v-if="loadingMore" class="h-4 w-4 animate-spin" aria-hidden="true" />
        Muat riwayat sebelumnya
      </button>
    </section>
  </div>
</template>
