<script setup lang="ts">
import { ArrowLeft, ArrowRight, BookOpen, Clock3, LoaderCircle } from '@lucide/vue'
import { useRoute } from '#imports'
import type { MiniExamLevel, MiniExamMissionSummary } from '~/types/mini-exam'
import { formatMiniExamPeriod } from '~/utils/miniExamDate'

definePageMeta({ layout: 'default' })

interface MissionDetail extends MiniExamMissionSummary {
  reuseNotes: Array<{ sourceTier: string; requested: number; included: number }>
  materials: Array<{
    materialId: string
    title: string
    subCategory: string
    tier: string
    questionCount: number
  }>
}

const route = useRoute()
const mission = ref<MissionDetail | null>(null)
const loading = ref(true)
const starting = ref(false)
const errorMessage = ref('')
const levelLabels: Record<MiniExamLevel, string> = {
  fundamental: 'Fundamental',
  intermediate: 'Intermediate',
  advanced: 'Advanced',
}
const missionId = computed(() => String(route.params.missionId || ''))
const missionFolder = computed(() => {
  const domainPaths: Record<string, string> = {
    'Bahasa Indonesia': 'bahasa-indonesia',
    'Bahasa Inggris': 'bahasa-inggris',
    Matematika: 'matematika',
    Logika: 'logika',
  }
  return mission.value ? `/mini-exam/${domainPaths[mission.value.domain] || 'bahasa-indonesia'}` : '/mini-exam'
})

function errorText(error: unknown) {
  const data = error && typeof error === 'object' && 'data' in error ? error.data : null
  return data && typeof data === 'object' && 'statusMessage' in data && typeof data.statusMessage === 'string'
    ? data.statusMessage
    : 'Informasi misi belum dapat dimuat. Coba lagi.'
}

async function loadMission() {
  loading.value = true
  errorMessage.value = ''
  try {
    mission.value = await $fetch<MissionDetail>(`/api/mini-exam/missions/${encodeURIComponent(missionId.value)}`)
  } catch (error) {
    errorMessage.value = errorText(error)
  } finally {
    loading.value = false
  }
}

onMounted(() => { void loadMission() })

function dateTimeLabel(value: string) {
  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'full',
    timeStyle: 'short',
    timeZone: 'Asia/Jakarta',
  }).format(new Date(value))
}

async function startOrContinue() {
  if (!mission.value) return
  starting.value = true
  errorMessage.value = ''
  try {
    const attempt = await $fetch<{ attemptId: string; status: string }>('/api/mini-exam/attempts', {
      method: 'POST',
      body: { missionId: mission.value.missionId },
    })
    if (attempt.status === 'completed') await navigateTo(`/mini-exam/results/${attempt.attemptId}`)
    else await navigateTo(`/mini-exam/attempts/${attempt.attemptId}`)
  } catch (error) {
    errorMessage.value = errorText(error)
    starting.value = false
  }
}

const actionLabel = computed(() => {
  if (mission.value?.attemptStatus === 'completed') return 'Ulangi misi'
  if (mission.value?.attemptStatus === 'in_progress') return 'Lanjutkan'
  return 'Mulai misi'
})
</script>

<template>
  <div class="mx-auto max-w-4xl px-4 pb-10 pt-5 text-ink md:px-6">
    <NuxtLink
      :to="missionFolder"
      class="inline-flex min-h-10 items-center gap-2 rounded-lg border-2 border-ink bg-surface px-3 text-xs font-bold uppercase manga-shadow-sm hover:bg-manga-red-soft"
    >
      <ArrowLeft class="h-4 w-4" aria-hidden="true" /> Daftar misi
    </NuxtLink>

    <p v-if="loading" class="mt-5 flex items-center gap-2 rounded-xl border-2 border-ink/15 bg-surface p-5 text-sm text-ink-muted" role="status">
      <LoaderCircle class="h-4 w-4 animate-spin" aria-hidden="true" /> Memuat detail misi...
    </p>
    <section v-else-if="errorMessage && !mission" class="mt-5 rounded-xl border-2 border-error bg-error-container p-5 text-sm text-error" role="alert">
      {{ errorMessage }}
      <button type="button" class="ml-2 font-bold underline" @click="loadMission">Coba lagi</button>
    </section>
    <template v-else-if="mission">
      <header class="mt-4 rounded-xl border-2 border-ink bg-surface p-5 manga-shadow sm:p-7">
        <p class="text-xs font-bold uppercase tracking-[0.15em] text-primary">{{ levelLabels[mission.level] }} · {{ mission.domain }}</p>
        <h1 class="mt-1 font-bebas text-5xl uppercase leading-none">Detail Misi</h1>
        <p class="mt-2 text-sm text-ink-muted">Periode {{ formatMiniExamPeriod(mission.periodStart, mission.deadlineAt) }} WIB</p>
        <div class="mt-5 grid gap-2 sm:grid-cols-3">
          <div class="rounded-lg border border-ink/15 bg-paper p-3">
            <p class="text-[10px] font-bold uppercase tracking-wide text-ink-muted">Status</p>
            <p class="mt-1 text-sm font-bold">
              {{ mission.status === 'overdue' ? `Terlambat ${mission.overdueDays} hari` : mission.status === 'completed' ? 'Selesai' : mission.status === 'in_progress' ? 'Sedang dikerjakan' : 'Tersedia' }}
            </p>
          </div>
          <div class="rounded-lg border border-ink/15 bg-paper p-3">
            <p class="text-[10px] font-bold uppercase tracking-wide text-ink-muted">Jumlah soal</p>
            <p class="mt-1 text-sm font-bold">{{ mission.questionCount }} soal pilihan ganda</p>
          </div>
          <div class="rounded-lg border border-ink/15 bg-paper p-3">
            <p class="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-ink-muted"><Clock3 class="h-3.5 w-3.5" aria-hidden="true" /> Tenggat WIB</p>
            <p class="mt-1 text-sm font-bold">{{ dateTimeLabel(mission.deadlineAt) }}</p>
          </div>
        </div>
        <p v-if="mission.wasOverdue" class="mt-3 rounded-lg bg-error-container px-3 py-2 text-xs font-semibold text-error">
          Misi ini diselesaikan setelah tenggat. Riwayat keterlambatan tetap tersimpan.
        </p>
      </header>

      <section class="mt-5 rounded-xl border-2 border-ink bg-surface p-5 manga-shadow-sm" aria-labelledby="materials-title">
        <div class="flex items-center gap-2">
          <BookOpen class="h-5 w-5 text-primary" aria-hidden="true" />
          <h2 id="materials-title" class="font-condensed text-xl font-bold uppercase">Materi yang diujikan</h2>
        </div>
        <ul class="mt-3 divide-y divide-ink/10">
          <li v-for="material in mission.materials" :key="material.materialId" class="flex items-start justify-between gap-4 py-3">
            <div>
              <p class="text-[10px] font-bold uppercase tracking-wide text-primary">{{ material.subCategory }}</p>
              <p class="mt-0.5 text-sm font-semibold">{{ material.title }}</p>
            </div>
            <span class="shrink-0 rounded-full bg-paper px-2.5 py-1 text-[10px] font-bold">{{ material.questionCount }} soal</span>
          </li>
        </ul>
        <p v-if="mission.reuseNotes.some(note => note.included < note.requested)" class="mt-3 rounded-lg border border-ink/15 bg-paper p-3 text-xs text-ink-muted">
          Beberapa soal reuse dari level sebelumnya belum tersedia; sistem tidak membuat duplikasi untuk menggantikannya.
        </p>
      </section>

      <section class="mt-5 rounded-xl border-2 border-ink bg-manga-red-soft/35 p-5">
        <h2 class="font-condensed text-lg font-bold uppercase">Petunjuk pengerjaan</h2>
        <ul class="mt-2 list-inside list-disc space-y-1 text-sm text-ink-muted">
          <li>Pilih satu jawaban untuk setiap soal. Progres tersimpan otomatis dan dapat dilanjutkan dari perangkat lain.</li>
          <li>Jawaban benar dan pembahasan akan terlihat setelah misi dikumpulkan.</li>
          <li>Misi tetap bisa dikerjakan setelah tenggat dan akan ditandai terlambat.</li>
        </ul>
      </section>

      <p v-if="errorMessage" class="mt-4 rounded-lg border border-error bg-error-container p-3 text-sm text-error" role="alert">{{ errorMessage }}</p>
      <button
        type="button"
        class="mt-5 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-lg border-2 border-ink bg-primary px-5 text-sm font-bold uppercase text-on-primary manga-shadow-sm transition-transform hover:-translate-y-0.5 disabled:opacity-60 sm:w-auto"
        :disabled="starting"
        @click="startOrContinue"
      >
        <LoaderCircle v-if="starting" class="h-4 w-4 animate-spin" aria-hidden="true" />
        {{ actionLabel }}
        <ArrowRight v-if="!starting" class="h-4 w-4" aria-hidden="true" />
      </button>
    </template>
  </div>
</template>
