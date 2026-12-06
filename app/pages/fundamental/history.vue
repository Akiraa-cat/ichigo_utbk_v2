<script setup lang="ts">
import { ArrowLeft, ArrowRight, ChartNoAxesColumn, Clock3, Flame, Target } from '@lucide/vue'

interface HistoryEntry {
  resultId: string
  date: string
  correctCount: number
  incorrectCount: number
  unansweredCount: number
  accuracy: number
  durationSeconds: number
  mode: 'flexible' | 'challenge'
  completionStatus: 'completed' | 'expired'
}

interface Stats {
  completedCount: number
  averageAccuracy: number
  averageDurationSeconds: number
  totalQuestionsWorked: number
  streak: number
  bestCategory: { category: string; accuracy: number; attempts: number } | null
  needsWorkCategory: { category: string; accuracy: number; attempts: number } | null
}

definePageMeta({ layout: 'default' })

const history = ref<HistoryEntry[]>([])
const statistics = ref<Stats | null>(null)
const trend = ref<Array<{ resultId: string; date: string; accuracy: number; score: number }>>([])
const errorMessage = ref('')
const chartPoints = computed(() => trend.value.map((item, index) => {
  const x = trend.value.length < 2 ? 0 : index * 300 / (trend.value.length - 1) + 10
  const y = 100 - item.accuracy
  return { ...item, x, y }
}))
const chartPolyline = computed(() => chartPoints.value.map(point => `${point.x},${point.y}`).join(' '))

onMounted(async () => {
  try {
    const data = await $fetch<{
      history: HistoryEntry[]
      statistics: Stats | null
      trend: Array<{ resultId: string; date: string; accuracy: number; score: number }>
    }>('/api/fundamental/history')
    history.value = data.history
    statistics.value = data.statistics
    trend.value = data.trend
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Riwayat latihan tidak dapat dimuat.'
  }
})

function dateLabel(date: string) {
  return new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeZone: 'Asia/Jakarta' })
    .format(new Date(`${date}T12:00:00+07:00`))
}

function durationLabel(seconds: number) {
  const minutes = Math.floor(seconds / 60)
  return minutes ? `${minutes} menit` : `${seconds} detik`
}
</script>

<template>
  <main class="min-h-screen bg-paper px-4 pb-10 pt-[max(1.25rem,env(safe-area-inset-top))] text-ink">
    <div class="mx-auto max-w-4xl">
      <NuxtLink to="/fundamental" class="mb-4 inline-flex min-h-10 items-center gap-2 rounded-lg border-2 border-ink bg-surface px-3 py-2 text-xs font-bold uppercase text-ink manga-shadow-sm hover:bg-manga-red-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
        <ArrowLeft class="h-4 w-4" aria-hidden="true" /> Kembali
      </NuxtLink>

      <section>
        <p class="text-xs font-bold uppercase tracking-[0.15em] text-primary">Perjalanan latihanmu</p>
        <h1 class="mt-1 font-bebas text-5xl uppercase leading-none">Riwayat & Statistik</h1>
      </section>

      <p v-if="errorMessage" class="mt-6 border-2 border-error bg-error-container p-4 text-sm text-error" role="alert">{{ errorMessage }}</p>
      <p v-else-if="!statistics && history.length === 0" class="mt-6 border-2 border-ink/20 bg-surface p-5 text-sm text-ink-muted" role="status">
        Belum ada latihan selesai. Hasil latihanmu akan muncul di sini.
        <NuxtLink to="/fundamental" class="ml-1 font-bold text-primary underline">Mulai latihan</NuxtLink>
      </p>
      <template v-else-if="statistics">
        <section class="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-5" aria-label="Statistik latihan">
          <div class="border-2 border-ink bg-surface p-3">
            <p class="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-ink-muted"><ChartNoAxesColumn class="h-3.5 w-3.5" /> Selesai</p>
            <p class="mt-1 font-bebas text-3xl leading-none">{{ statistics.completedCount }}</p>
          </div>
          <div class="border-2 border-ink bg-surface p-3">
            <p class="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-ink-muted"><Target class="h-3.5 w-3.5" /> Rata-rata</p>
            <p class="mt-1 font-bebas text-3xl leading-none">{{ statistics.averageAccuracy }}%</p>
          </div>
          <div class="border-2 border-ink bg-surface p-3">
            <p class="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-ink-muted"><Flame class="h-3.5 w-3.5" /> Streak</p>
            <p class="mt-1 font-bebas text-3xl leading-none">{{ statistics.streak }} hari</p>
          </div>
          <div class="border-2 border-ink bg-surface p-3">
            <p class="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-ink-muted"><Clock3 class="h-3.5 w-3.5" /> Durasi rata-rata</p>
            <p class="mt-1 font-bebas text-3xl leading-none">{{ durationLabel(statistics.averageDurationSeconds) }}</p>
          </div>
          <div class="border-2 border-ink bg-surface p-3">
            <p class="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-ink-muted"><Target class="h-3.5 w-3.5" /> Soal terjawab</p>
            <p class="mt-1 font-bebas text-3xl leading-none">{{ statistics.totalQuestionsWorked }}</p>
          </div>
        </section>

        <section class="mt-3 grid gap-2 sm:grid-cols-2">
          <div v-if="statistics.bestCategory" class="border border-ink/25 bg-tertiary-fixed/40 p-3">
            <p class="text-[10px] font-bold uppercase tracking-wide text-on-tertiary-fixed">Kategori terkuat</p>
            <p class="mt-1 text-sm font-bold">{{ statistics.bestCategory.category }} · {{ statistics.bestCategory.accuracy }}%</p>
          </div>
          <div v-if="statistics.needsWorkCategory" class="border border-ink/25 bg-manga-red-soft/60 p-3">
            <p class="text-[10px] font-bold uppercase tracking-wide text-manga-red-dark">Perlu ditingkatkan</p>
            <p class="mt-1 text-sm font-bold">{{ statistics.needsWorkCategory.category }} · {{ statistics.needsWorkCategory.accuracy }}%</p>
          </div>
        </section>

        <section class="mt-8" aria-labelledby="history-title">
          <div v-if="chartPoints.length > 1" class="mb-6 border-2 border-ink bg-surface p-4">
            <h2 class="font-condensed text-xl font-bold uppercase">Tren Akurasi</h2>
            <p class="mt-1 text-xs text-ink-muted">Maksimal 30 latihan terakhir, diurutkan dari lama ke terbaru.</p>
            <svg class="mt-3 block h-auto w-full overflow-visible" viewBox="0 0 320 110" role="img" aria-label="Grafik tren akurasi Fundamental Daily">
              <line x1="10" y1="0" x2="310" y2="0" stroke="currentColor" stroke-opacity=".15" />
              <line x1="10" y1="50" x2="310" y2="50" stroke="currentColor" stroke-opacity=".15" />
              <line x1="10" y1="100" x2="310" y2="100" stroke="currentColor" stroke-opacity=".15" />
              <polyline :points="chartPolyline" fill="none" stroke="currentColor" stroke-width="2.5" class="text-primary" />
              <circle
                v-for="point in chartPoints"
                :key="point.resultId"
                :cx="point.x"
                :cy="point.y"
                r="3.5"
                fill="currentColor"
                class="text-primary"
              >
                <title>{{ dateLabel(point.date) }} · {{ point.accuracy }}% akurasi · {{ point.score }}/50 benar</title>
              </circle>
            </svg>
            <div class="mt-1 flex justify-between text-[10px] text-ink-muted">
              <span>{{ dateLabel(chartPoints[0]!.date) }}</span>
              <span>{{ dateLabel(chartPoints[chartPoints.length - 1]!.date) }}</span>
            </div>
          </div>
          <h2 id="history-title" class="font-condensed text-2xl font-bold uppercase">Latihan sebelumnya</h2>
          <ul class="mt-3 divide-y divide-ink/15 border-y border-ink/20">
            <li v-for="item in history" :key="item.resultId">
              <NuxtLink :to="`/fundamental/results/${item.resultId}`" class="flex min-h-16 items-center justify-between gap-3 py-3 hover:bg-surface/60 focus-visible:outline-2 focus-visible:outline-primary">
                <div class="min-w-0">
                  <p class="font-bold">{{ dateLabel(item.date) }}</p>
                  <p class="mt-0.5 text-xs text-ink-muted">{{ item.mode === 'flexible' ? 'Fleksibel' : 'Tantang Dirimu' }} · {{ durationLabel(item.durationSeconds) }} · {{ item.completionStatus === 'expired' ? 'Waktu habis' : 'Selesai' }}</p>
                </div>
                <div class="flex shrink-0 items-center gap-2 text-right">
                  <span><strong class="font-bebas text-xl">{{ item.correctCount }}/50</strong><span class="ml-1 text-xs text-ink-muted">{{ item.accuracy }}%</span></span>
                  <ArrowRight class="h-4 w-4 text-primary" aria-hidden="true" />
                </div>
              </NuxtLink>
            </li>
          </ul>
        </section>
      </template>
    </div>
  </main>
</template>
