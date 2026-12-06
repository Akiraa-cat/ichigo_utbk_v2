<script setup lang="ts">
import { ArrowLeft, ArrowRight, Clock3, LayoutGrid, List, LoaderCircle } from '@lucide/vue'
import { useRoute } from '#imports'
import type { MiniExamDomain, MiniExamLevel, MiniExamMissionSummary, MiniExamUpcomingPlaceholder } from '~/types/mini-exam'
import { formatMiniExamPeriod } from '~/utils/miniExamDate'

definePageMeta({ layout: 'default' })

type LevelFilter = 'all' | MiniExamLevel
type LayoutMode = 'card' | 'list'

interface MissionPage {
  page: number
  pageSize: number
  total: number
  hasMore: boolean
  missions: MiniExamMissionSummary[]
  upcoming: MiniExamUpcomingPlaceholder[]
}

const domains: MiniExamDomain[] = [
  { id: 'bahasa-indonesia', label: 'Bahasa Indonesia' },
  { id: 'bahasa-inggris', label: 'Bahasa Inggris' },
  { id: 'matematika', label: 'Matematika' },
  { id: 'logika', label: 'Logika' },
]
const levels: Array<{ value: LevelFilter; label: string }> = [
  { value: 'all', label: 'ALL' },
  { value: 'fundamental', label: 'Fundamental' },
  { value: 'intermediate', label: 'Intermediate' },
  { value: 'advanced', label: 'Advanced' },
]
const levelLabels: Record<MiniExamLevel, string> = {
  fundamental: 'Fundamental',
  intermediate: 'Intermediate',
  advanced: 'Advanced',
}
const route = useRoute()
const domainId = computed(() => String(route.params.domain || ''))
const domain = computed(() => domains.find(item => item.id === domainId.value))
function normalizeLevel(value: unknown): LevelFilter {
  return levels.find(level => level.value === value)?.value || 'all'
}
const selectedLevel = ref<LevelFilter>(normalizeLevel(route.query.level))
const layoutMode = ref<LayoutMode>('card')
const missions = ref<MiniExamMissionSummary[]>([])
const upcoming = ref<MiniExamUpcomingPlaceholder[]>([])
const currentPage = ref(1)
const hasMore = ref(false)
const loading = ref(true)
const loadingMore = ref(false)
const errorMessage = ref('')
const layoutStorageKey = 'mini-exam-mission-layout'

function errorText(error: unknown) {
  const data = error && typeof error === 'object' && 'data' in error ? error.data : null
  return data && typeof data === 'object' && 'statusMessage' in data && typeof data.statusMessage === 'string'
    ? data.statusMessage
    : 'Daftar misi belum dapat dimuat. Coba lagi.'
}

async function loadPage(page: number) {
  if (!domain.value) {
    errorMessage.value = 'Bidang Mini Exam tidak ditemukan.'
    loading.value = false
    return
  }
  if (page === 1) loading.value = true
  else loadingMore.value = true
  errorMessage.value = ''
  try {
    const result = await $fetch<MissionPage>('/api/mini-exam/missions', {
      query: { level: selectedLevel.value, domain: domainId.value, page },
    })
    missions.value = page === 1 ? result.missions : [...missions.value, ...result.missions]
    if (page === 1) upcoming.value = result.upcoming
    currentPage.value = page
    hasMore.value = result.hasMore
  } catch (error) {
    errorMessage.value = errorText(error)
  } finally {
    loading.value = false
    loadingMore.value = false
  }
}

watch([domainId, selectedLevel], () => { void loadPage(1) })

onMounted(() => {
  const savedLayout = localStorage.getItem(layoutStorageKey)
  if (savedLayout === 'card' || savedLayout === 'list') layoutMode.value = savedLayout
  void loadPage(1)
})

watch(layoutMode, value => {
  if (import.meta.client) localStorage.setItem(layoutStorageKey, value)
})

function dateTimeLabel(value: string) {
  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Jakarta',
  }).format(new Date(value))
}

function statusLabel(mission: MiniExamMissionSummary) {
  if (mission.status === 'overdue') return `Terlambat ${mission.overdueDays} hari`
  if (mission.status === 'in_progress') return 'Sedang dikerjakan'
  if (mission.status === 'completed') return 'Selesai'
  return 'Tersedia'
}

function statusClass(mission: MiniExamMissionSummary) {
  if (mission.status === 'overdue') return 'bg-error-container text-error'
  if (mission.status === 'completed') return 'bg-tertiary-fixed/60 text-on-tertiary-fixed'
  if (mission.status === 'in_progress') return 'bg-manga-red-soft text-manga-red-dark'
  return 'bg-surface-container text-ink-muted'
}

function missionHref(mission: MiniExamMissionSummary) {
  if (mission.attemptStatus === 'completed' && mission.attemptId) return `/mini-exam/results/${mission.attemptId}`
  if (mission.attemptStatus === 'in_progress' && mission.attemptId) return `/mini-exam/attempts/${mission.attemptId}`
  return `/mini-exam/missions/${mission.missionId}`
}

</script>

<template>
  <main class="mx-auto max-w-5xl px-4 pb-10 pt-5 text-ink md:px-6">
    <NuxtLink
      to="/mini-exam"
      class="inline-flex min-h-10 items-center gap-2 rounded-lg border-2 border-ink bg-surface px-3 text-xs font-bold uppercase manga-shadow-sm hover:bg-manga-red-soft"
    >
      <ArrowLeft class="h-4 w-4" aria-hidden="true" /> Semua bidang
    </NuxtLink>

    <header class="mt-4 rounded-xl border-2 border-ink bg-surface p-5 manga-shadow sm:p-6">
      <p class="text-xs font-bold uppercase tracking-[0.15em] text-primary">Daftar misi Mini Exam</p>
      <h1 class="mt-1 font-bebas text-5xl uppercase leading-none">{{ domain?.label || 'Bidang tidak ditemukan' }}</h1>
      <p class="mt-2 text-sm leading-relaxed text-ink-muted">
        Pilih level untuk menyaring misi. Misi yang sudah terbit tetap tersedia setelah tenggat.
      </p>
    </header>

    <section v-if="domain" class="mt-5" aria-label="Filter dan tampilan misi">
      <div class="flex flex-col gap-3 rounded-xl border-2 border-ink bg-surface p-3 manga-shadow-sm sm:flex-row sm:items-center sm:justify-between">
        <div class="flex flex-wrap gap-2" role="group" aria-label="Filter level">
          <button
            v-for="level in levels"
            :key="level.value"
            type="button"
            class="min-h-10 rounded-lg border-2 px-3 text-xs font-bold uppercase transition-colors"
            :class="selectedLevel === level.value ? 'border-ink bg-primary text-on-primary manga-shadow-sm' : 'border-ink/20 bg-paper text-ink hover:border-ink'"
            :aria-pressed="selectedLevel === level.value"
            @click="selectedLevel = level.value"
          >
            {{ level.label }}
          </button>
        </div>
        <div class="flex items-center justify-end gap-1" role="group" aria-label="Tampilan daftar misi">
          <span class="mr-2 text-[10px] font-bold uppercase tracking-wide text-ink-muted">Tampilan</span>
          <button
            type="button"
            class="inline-flex h-10 items-center gap-1.5 rounded-lg border-2 px-3 text-xs font-bold"
            :class="layoutMode === 'card' ? 'border-ink bg-manga-red-soft text-primary' : 'border-ink/20 bg-paper text-ink-muted hover:border-ink'"
            :aria-pressed="layoutMode === 'card'"
            title="Tampilan kartu"
            @click="layoutMode = 'card'"
          >
            <LayoutGrid class="h-4 w-4" aria-hidden="true" /> <span class="sr-only sm:not-sr-only">Card</span>
          </button>
          <button
            type="button"
            class="inline-flex h-10 items-center gap-1.5 rounded-lg border-2 px-3 text-xs font-bold"
            :class="layoutMode === 'list' ? 'border-ink bg-manga-red-soft text-primary' : 'border-ink/20 bg-paper text-ink-muted hover:border-ink'"
            :aria-pressed="layoutMode === 'list'"
            title="Tampilan daftar"
            @click="layoutMode = 'list'"
          >
            <List class="h-4 w-4" aria-hidden="true" /> <span class="sr-only sm:not-sr-only">List</span>
          </button>
        </div>
      </div>
    </section>

    <section class="mt-5" aria-label="Daftar misi">
      <p v-if="loading" class="flex items-center gap-2 rounded-xl border-2 border-ink/15 bg-surface p-5 text-sm text-ink-muted" role="status">
        <LoaderCircle class="h-4 w-4 animate-spin" aria-hidden="true" /> Memuat daftar misi...
      </p>
      <p v-else-if="errorMessage" class="rounded-xl border-2 border-error bg-error-container p-4 text-sm text-error" role="alert">
        {{ errorMessage }}
        <button type="button" class="ml-2 font-bold underline" @click="loadPage(1)">Coba lagi</button>
      </p>
      <div v-else>
        <div v-if="upcoming.length" class="mb-3 grid gap-2 sm:grid-cols-2">
          <div
            v-for="item in upcoming"
            :key="`${item.level}-${item.availableAt}`"
            class="rounded-xl border-2 border-dashed border-ink/35 bg-surface-container/50 p-3"
            role="status"
          >
            <div class="flex items-center justify-between gap-2">
              <span
                class="rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide"
                :class="item.isDelayed ? 'bg-error-container text-error' : 'bg-primary/10 text-primary'"
              >
                {{ item.isDelayed ? 'Belum tersedia' : 'Segera datang' }}
              </span>
              <span class="text-[11px] font-semibold text-ink-muted">{{ dateTimeLabel(item.availableAt) }} WIB</span>
            </div>
            <p class="mt-2 font-condensed text-base font-bold uppercase">{{ levelLabels[item.level] }} · Siklus saat ini</p>
            <p v-if="item.isDelayed" class="mt-1 text-[11px] leading-relaxed text-ink-muted">
              Jadwal terbit sudah tiba, tetapi paket soal belum siap sehingga misi belum dapat dikerjakan.
            </p>
          </div>
        </div>

        <div
          v-if="missions.length"
          class="grid gap-3"
          :class="layoutMode === 'card' ? 'sm:grid-cols-2' : 'grid-cols-1'"
        >
          <NuxtLink
            v-for="mission in missions"
            :key="mission.missionId"
            :to="missionHref(mission)"
            class="group rounded-xl border-2 border-ink bg-surface transition-colors hover:bg-paper"
            :class="layoutMode === 'card' ? 'p-4 manga-shadow-sm' : 'flex flex-col gap-2 p-3 sm:flex-row sm:items-center sm:justify-between'"
          >
            <div class="min-w-0">
              <div class="flex flex-wrap items-center gap-2">
                <span class="rounded-full border border-ink/15 bg-paper px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide">{{ levelLabels[mission.level] }}</span>
                <span class="rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide" :class="statusClass(mission)">{{ statusLabel(mission) }}</span>
              </div>
              <h2 class="mt-2 font-condensed text-lg font-bold uppercase">
                Periode {{ formatMiniExamPeriod(mission.periodStart, mission.deadlineAt) }}
              </h2>
              <div class="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-ink-muted">
                <span>{{ mission.questionCount }} soal</span>
                <span class="inline-flex items-center gap-1"><Clock3 class="h-3.5 w-3.5" aria-hidden="true" /> Tenggat {{ dateTimeLabel(mission.deadlineAt) }} WIB</span>
              </div>
              <p v-if="mission.materials?.length" class="mt-2 line-clamp-2 text-xs text-ink-muted">
                {{ mission.materials.map(material => material.subCategory || material.title).join(' · ') }}
              </p>
              <div v-if="mission.attemptStatus" class="mt-3 max-w-md">
                <div class="flex justify-between text-[10px] font-semibold text-ink-muted">
                  <span>{{ mission.attemptStatus === 'completed' ? 'Progres' : 'Soal terjawab' }}</span>
                  <span>{{ mission.answeredCount || 0 }}/{{ mission.questionCount }}</span>
                </div>
                <div class="mt-1 h-2 overflow-hidden rounded-full bg-ink/10">
                  <div
                    class="h-full rounded-full bg-primary"
                    :style="{ width: `${Math.min(100, (mission.answeredCount || 0) / mission.questionCount * 100)}%` }"
                  />
                </div>
              </div>
              <p v-if="mission.wasOverdue" class="mt-1 text-[11px] font-semibold text-error">Diselesaikan setelah tenggat.</p>
            </div>
            <span class="inline-flex min-h-10 shrink-0 items-center justify-center gap-2 rounded-lg border-2 border-ink bg-primary px-4 text-xs font-bold uppercase text-on-primary sm:self-auto">
              {{ mission.attemptStatus === 'completed' ? 'Lihat hasil' : mission.attemptStatus === 'in_progress' ? 'Lanjutkan' : 'Buka misi' }}
              <ArrowRight class="h-4 w-4 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
            </span>
          </NuxtLink>
        </div>
        <div v-else-if="!upcoming.length" class="rounded-xl border-2 border-ink/15 bg-surface p-5 text-sm text-ink-muted">
          Belum ada misi yang terbit pada filter level ini.
        </div>
      </div>

      <button
        v-if="hasMore && !loading"
        type="button"
        class="mt-4 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border-2 border-ink bg-surface px-4 text-xs font-bold uppercase manga-shadow-sm hover:bg-manga-red-soft disabled:opacity-60"
        :disabled="loadingMore"
        @click="loadPage(currentPage + 1)"
      >
        <LoaderCircle v-if="loadingMore" class="h-4 w-4 animate-spin" aria-hidden="true" />
        Muat misi sebelumnya
      </button>
    </section>
  </main>
</template>
