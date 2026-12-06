<script setup lang="ts">
import { ArrowLeft, ArrowRight, Clock3, HelpCircle, LoaderCircle } from '@lucide/vue'

interface DailyData {
  date: string
  activeSession: { sessionId: string; mode: 'flexible' | 'challenge'; status: string } | null
  completedResult: { resultId: string } | null
}

definePageMeta({ layout: 'default' })

const mode = ref<'flexible' | 'challenge'>('flexible')
const timerMinutes = ref(20)
const helpOpen = ref(false)
const loading = ref(true)
const starting = ref(false)
const errorMessage = ref('')
const daily = ref<DailyData | null>(null)

const categoryCount = 10

onMounted(async () => {
  try {
    daily.value = await $fetch<DailyData>('/api/fundamental/daily')
  } catch {
    errorMessage.value = 'Data latihan belum dapat dimuat. Periksa koneksi lalu coba lagi.'
  } finally {
    loading.value = false
  }
})

function adjustTimer(amount: number) {
  timerMinutes.value = Math.max(5, Math.min(60, timerMinutes.value + amount))
}

async function startPractice() {
  if (starting.value || daily.value?.completedResult) return
  starting.value = true
  errorMessage.value = ''
  try {
    if (mode.value === 'flexible' && daily.value?.activeSession?.mode === 'flexible') {
      await navigateTo(`/fundamental/session/${daily.value.activeSession.sessionId}`)
      return
    }
    const result = await $fetch<{ sessionId: string }>('/api/fundamental/sessions', {
      method: 'POST',
      body: { mode: mode.value, timerDurationMinutes: mode.value === 'challenge' ? timerMinutes.value : null },
    })
    await navigateTo(`/fundamental/session/${result.sessionId}`)
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Sesi latihan gagal dimulai.'
  } finally {
    starting.value = false
  }
}

const dateLabel = computed(() => {
  if (!daily.value?.date) return ''
  return new Intl.DateTimeFormat('id-ID', { dateStyle: 'full', timeZone: 'Asia/Jakarta' })
    .format(new Date(`${daily.value.date}T12:00:00+07:00`))
})
</script>

<template>
  <main class="min-h-screen bg-paper px-4 pb-10 pt-[max(1.25rem,env(safe-area-inset-top))] text-ink">
    <div class="mx-auto max-w-3xl">
      <NuxtLink to="/" class="mb-4 inline-flex min-h-10 items-center gap-2 rounded-lg border-2 border-ink bg-surface px-3 py-2 text-xs font-bold uppercase text-ink manga-shadow-sm hover:bg-manga-red-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
        <ArrowLeft class="h-4 w-4" aria-hidden="true" />
        Kembali
      </NuxtLink>

      <section class="relative mt-0 overflow-hidden rounded-xl border-2 border-ink bg-surface p-5 manga-shadow sm:p-6">
        <div class="pointer-events-none absolute inset-0 manga-dots opacity-[0.06]" aria-hidden="true" />
        <p class="relative text-xs font-bold uppercase tracking-[0.18em] text-primary">Latihan harian · {{ dateLabel }}</p>
        <h1 class="relative mt-1 font-bebas text-5xl uppercase leading-none sm:text-6xl">Fundamental Daily</h1>
        <p class="relative mt-3 max-w-xl text-sm leading-relaxed text-ink-muted">
          Asah ketepatan hitungmu lewat latihan singkat yang mencakup sepuluh konsep matematika dasar.
        </p>

        <div class="relative mt-5 flex flex-wrap gap-2">
          <span class="rounded-full border border-ink bg-paper px-3 py-1.5 text-xs font-bold uppercase tracking-wide">50 soal</span>
          <span class="rounded-full border border-ink bg-paper px-3 py-1.5 text-xs font-bold uppercase tracking-wide">{{ categoryCount }} kategori</span>
        </div>
      </section>

      <section class="mt-5 rounded-xl border-2 border-ink bg-surface p-4 manga-shadow-sm sm:p-5" aria-labelledby="mode-title">
        <div class="flex items-center justify-between gap-3">
          <h2 id="mode-title" class="font-condensed text-xl font-bold uppercase">Pilih mode latihan</h2>
          <button
            type="button"
            class="inline-flex h-10 w-10 items-center justify-center rounded-full border-2 border-ink bg-surface text-ink hover:bg-surface-container focus-visible:outline-2 focus-visible:outline-primary"
            aria-label="Panduan mode latihan"
            :aria-expanded="helpOpen"
            @click="helpOpen = !helpOpen"
          >
            <HelpCircle class="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        <div v-if="helpOpen" class="mt-3 rounded-lg border border-ink/20 bg-paper p-4 text-sm leading-relaxed" role="region" aria-label="Panduan mode">
          <div class="grid gap-4 sm:grid-cols-2">
            <div>
              <h3 class="font-bold">Mode Fleksibel</h3>
              <p class="mt-1 text-ink-muted">Jawaban dan progres tersimpan otomatis. Kamu bisa meninggalkan halaman dan melanjutkan kapan saja, tanpa batas waktu.</p>
            </div>
            <div>
              <h3 class="font-bold">Mode Tantang Dirimu</h3>
              <p class="mt-1 text-ink-muted">Kerjakan 50 soal dalam batas waktu pilihanmu. Jawaban sementara hanya berlaku selama sesi; jika keluar, progres dihapus. Saat waktu habis, hasil dikumpulkan otomatis.</p>
            </div>
          </div>
        </div>

        <div class="mt-4 grid gap-3 sm:grid-cols-2">
          <button
            type="button"
            class="min-h-28 rounded-lg border-2 p-4 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            :class="mode === 'flexible' ? 'border-ink bg-paper manga-shadow-sm' : 'border-ink/20 bg-surface hover:bg-paper'"
            :aria-pressed="mode === 'flexible'"
            @click="mode = 'flexible'"
          >
            <span class="block font-condensed text-xl font-bold uppercase">Fleksibel</span>
            <span class="mt-1 block text-sm text-ink-muted">Kerjakan tanpa batas waktu dan lanjutkan nanti.</span>
          </button>
          <button
            type="button"
            class="min-h-28 rounded-lg border-2 p-4 text-left transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            :class="mode === 'challenge' ? 'border-ink bg-paper manga-shadow-sm' : 'border-ink/20 bg-surface hover:bg-paper'"
            :aria-pressed="mode === 'challenge'"
            @click="mode = 'challenge'"
          >
            <span class="block font-condensed text-xl font-bold uppercase">Tantang Dirimu</span>
            <span class="mt-1 block text-sm text-ink-muted">Uji ketepatanmu dengan batas waktu.</span>
          </button>
        </div>

        <div v-if="mode === 'challenge'" class="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-ink/20 bg-paper p-4">
          <div>
            <p class="text-xs font-bold uppercase tracking-wide text-ink-muted">Durasi tantangan</p>
            <p class="mt-1 flex items-center gap-2 font-bebas text-3xl leading-none">
              <Clock3 class="h-5 w-5 text-primary" aria-hidden="true" />
              {{ timerMinutes }} menit
            </p>
          </div>
          <div class="flex items-center gap-2">
            <button type="button" class="min-h-11 rounded-lg border-2 border-ink bg-surface px-3 text-xs font-bold" :disabled="timerMinutes <= 5" @click="adjustTimer(-5)">−5m</button>
            <button type="button" class="min-h-11 rounded-lg border-2 border-ink bg-surface px-3 text-xs font-bold" :disabled="timerMinutes >= 60" @click="adjustTimer(5)">+5m</button>
          </div>
        </div>

        <p v-if="errorMessage" class="mt-4 text-sm font-semibold text-error" role="alert">{{ errorMessage }}</p>
        <div v-if="daily?.completedResult" class="mt-4 rounded-lg border border-tertiary/40 bg-tertiary-fixed/40 px-4 py-3 text-sm font-semibold text-on-tertiary-fixed" role="status">
          Kamu sudah menyelesaikan misi hari ini, kembali lagi besok!
          <NuxtLink :to="`/fundamental/results/${daily.completedResult.resultId}`" class="ml-1 underline">Lihat hasil</NuxtLink>
        </div>

        <button
          type="button"
          class="mt-5 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-lg border-2 border-ink px-5 font-bold uppercase tracking-wide disabled:cursor-not-allowed disabled:opacity-60 sm:w-auto"
          :class="daily?.completedResult ? 'bg-surface-container text-ink-muted' : 'bg-primary text-on-primary manga-shadow'"
          :disabled="loading || starting || !!daily?.completedResult"
          @click="startPractice"
        >
          <LoaderCircle v-if="loading || starting" class="h-4 w-4 animate-spin" aria-hidden="true" />
          {{ daily?.completedResult ? 'Misi Hari Ini Selesai' : mode === 'flexible' && daily?.activeSession?.mode === 'flexible' ? 'Lanjutkan Latihan' : 'Mulai Latihan' }}
          <ArrowRight v-if="!loading && !starting && !daily?.completedResult" class="h-4 w-4" aria-hidden="true" />
        </button>
      </section>
    </div>
  </main>
</template>
