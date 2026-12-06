<script setup lang="ts">
import { ArrowLeft, ArrowRight, Award, Clock3, Target } from '@lucide/vue'
import { useRoute } from '#imports'
import type { MiniExamOptionId } from '~/types/mini-exam'

definePageMeta({ layout: 'default' })

interface ResultQuestion {
  questionId: string
  position: number
  isReused: boolean
  question: string
  materialId: string
  materialTitle: string
  subCategory: string
  options: Array<{ id: MiniExamOptionId; text: string }>
  correctOption: MiniExamOptionId
  concept: string
  explanation: string
  distractorRationales: Record<string, string>
  sourceTier: string
  difficulty: string
  sourceVersion: number
  selectedOption: MiniExamOptionId | null
  isCorrect: boolean | null
}

interface ResultResponse {
  mission: {
    missionId: string
    level: string
    domain: string
    periodStart: string
    deadlineAt: string
    questionCount: number
    wasOverdue: boolean
    reuseNotes: Array<{ sourceTier: string; requested: number; included: number }>
  }
  result: {
    startedAt: string
    submittedAt: string
    durationSeconds: number
    score: number
    correctCount: number
    incorrectCount: number
    accuracy: number
    totalQuestions: number
  }
  questions: ResultQuestion[]
}

const route = useRoute()
const attemptId = computed(() => String(route.params.attemptId || ''))
const result = ref<ResultResponse | null>(null)
const loading = ref(true)
const errorMessage = ref('')
const materialAnalysis = computed(() => {
  const grouped = new Map<string, { materialId: string; title: string; correct: number; total: number }>()
  for (const question of result.value?.questions || []) {
    const item = grouped.get(question.materialId) || {
      materialId: question.materialId,
      title: question.materialTitle,
      correct: 0,
      total: 0,
    }
    item.total++
    if (question.isCorrect) item.correct++
    grouped.set(question.materialId, item)
  }
  return [...grouped.values()].map(item => ({
    ...item,
    accuracy: item.total ? Math.round(item.correct * 10_000 / item.total) / 100 : 0,
  }))
})

function errorText(error: unknown) {
  const data = error && typeof error === 'object' && 'data' in error ? error.data : null
  return data && typeof data === 'object' && 'statusMessage' in data && typeof data.statusMessage === 'string'
    ? data.statusMessage
    : 'Hasil Mini Exam belum dapat dimuat. Coba lagi.'
}

async function loadResult() {
  loading.value = true
  errorMessage.value = ''
  try {
    result.value = await $fetch<ResultResponse>(`/api/mini-exam/results/${encodeURIComponent(attemptId.value)}`)
  } catch (error) {
    errorMessage.value = errorText(error)
  } finally {
    loading.value = false
  }
}

onMounted(() => { void loadResult() })

function dateTimeLabel(value: string) {
  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Jakarta',
  }).format(new Date(value))
}

function durationLabel(value: number) {
  const hours = Math.floor(value / 3600)
  const minutes = Math.floor(value % 3600 / 60)
  const seconds = value % 60
  if (hours) return `${hours}j ${minutes}m`
  if (minutes) return `${minutes}m ${seconds}d`
  return `${seconds} detik`
}
</script>

<template>
  <div class="mx-auto max-w-5xl px-4 pb-10 pt-5 text-ink md:px-6">
    <NuxtLink to="/mini-exam" class="inline-flex min-h-10 items-center gap-2 rounded-lg border-2 border-ink bg-surface px-3 text-xs font-bold uppercase manga-shadow-sm hover:bg-manga-red-soft">
      <ArrowLeft class="h-4 w-4" aria-hidden="true" /> Mini Exam
    </NuxtLink>
    <p v-if="loading" class="mt-5 rounded-xl border-2 border-ink/15 bg-surface p-5 text-sm text-ink-muted" role="status">Memuat hasil dan pembahasan...</p>
    <section v-else-if="errorMessage" class="mt-5 rounded-xl border-2 border-error bg-error-container p-5 text-sm text-error" role="alert">
      {{ errorMessage }}
      <button type="button" class="ml-2 font-bold underline" @click="loadResult">Coba lagi</button>
    </section>
    <template v-else-if="result">
      <header class="mt-4 rounded-xl border-2 border-ink bg-surface p-5 manga-shadow sm:p-7">
        <p class="text-xs font-bold uppercase tracking-[0.15em] text-primary">{{ result.mission.level }} · {{ result.mission.domain }}</p>
        <h1 class="mt-1 font-bebas text-5xl uppercase leading-none">Hasil Mini Exam</h1>
        <p class="mt-2 text-sm text-ink-muted">Dikumpulkan {{ dateTimeLabel(result.result.submittedAt) }} WIB</p>
        <p v-if="result.mission.wasOverdue" class="mt-3 inline-flex rounded-full bg-error-container px-3 py-1.5 text-xs font-bold text-error">Diselesaikan setelah tenggat</p>
        <div class="mt-5 grid grid-cols-2 gap-2 sm:grid-cols-4">
          <div class="rounded-lg border-2 border-ink bg-manga-red-soft/50 p-3">
            <p class="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-manga-red-dark"><Award class="h-3.5 w-3.5" aria-hidden="true" /> Nilai</p>
            <p class="mt-1 font-bebas text-4xl leading-none">{{ result.result.score }}%</p>
          </div>
          <div class="rounded-lg border border-ink/15 bg-paper p-3">
            <p class="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-ink-muted"><Target class="h-3.5 w-3.5" aria-hidden="true" /> Akurasi</p>
            <p class="mt-1 font-bebas text-4xl leading-none">{{ result.result.accuracy }}%</p>
          </div>
          <div class="rounded-lg border border-ink/15 bg-paper p-3">
            <p class="text-[10px] font-bold uppercase tracking-wide text-ink-muted">Benar / Salah</p>
            <p class="mt-1 font-bebas text-3xl leading-none">{{ result.result.correctCount }} / {{ result.result.incorrectCount }}</p>
          </div>
          <div class="rounded-lg border border-ink/15 bg-paper p-3">
            <p class="flex items-center gap-1 text-[10px] font-bold uppercase tracking-wide text-ink-muted"><Clock3 class="h-3.5 w-3.5" aria-hidden="true" /> Durasi</p>
            <p class="mt-1 font-bebas text-3xl leading-none">{{ durationLabel(result.result.durationSeconds) }}</p>
          </div>
        </div>
        <p class="mt-3 text-[11px] text-ink-muted">
          Nilai dihitung server-side: jumlah jawaban benar ÷ {{ result.result.totalQuestions }} soal × 100. Setiap soal memiliki bobot yang sama.
        </p>
      </header>

      <section class="mt-5 rounded-xl border-2 border-ink bg-surface p-4 manga-shadow-sm sm:p-5" aria-labelledby="analysis-heading">
        <h2 id="analysis-heading" class="font-condensed text-xl font-bold uppercase">Analisis per materi</h2>
        <div class="mt-3 grid gap-2 sm:grid-cols-2">
          <article v-for="item in materialAnalysis" :key="item.materialId" class="rounded-lg border border-ink/15 bg-paper p-3">
            <div class="flex items-start justify-between gap-3">
              <p class="text-sm font-semibold">{{ item.title }}</p>
              <span class="shrink-0 text-xs font-bold">{{ item.correct }}/{{ item.total }} · {{ item.accuracy }}%</span>
            </div>
            <div class="mt-2 h-1.5 overflow-hidden rounded-full bg-surface-container">
              <div class="h-full rounded-full bg-primary" :style="{ width: `${item.accuracy}%` }" />
            </div>
          </article>
        </div>
      </section>

      <section class="mt-6 space-y-4" aria-labelledby="review-heading">
        <div>
          <p class="text-[10px] font-bold uppercase tracking-[0.15em] text-primary">Kunci dan pembahasan</p>
          <h2 id="review-heading" class="font-bebas text-4xl uppercase leading-none">Review {{ result.questions.length }} Soal</h2>
        </div>
        <article
          v-for="question in result.questions"
          :key="question.questionId"
          :id="`question-${question.position}`"
          class="scroll-mt-24 rounded-xl border-2 border-ink bg-surface p-4 manga-shadow-sm sm:p-5"
        >
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p class="text-xs font-bold uppercase tracking-wide text-primary">Soal {{ question.position }} · {{ question.subCategory }}</p>
              <p class="mt-0.5 text-[10px] text-ink-muted">
                Sumber {{ question.sourceTier }} · {{ question.difficulty }} · versi {{ question.sourceVersion }}{{ question.isReused ? ' · reuse lintas level' : '' }}
              </p>
            </div>
            <span :class="question.isCorrect ? 'bg-tertiary-fixed text-on-tertiary-fixed' : 'bg-error-container text-error'" class="rounded-full px-2.5 py-1 text-[10px] font-bold uppercase">
              {{ question.isCorrect ? 'Benar' : 'Salah' }}
            </span>
          </div>
          <MathText :value="question.question" block class="mt-3 text-sm font-semibold leading-relaxed sm:text-base" />
          <div class="mt-3 space-y-1.5">
            <div
              v-for="option in question.options"
              :key="option.id"
              :class="[
                option.id === question.correctOption ? 'border-tertiary bg-tertiary-fixed/40' : 'border-ink/10 bg-paper',
                option.id === question.selectedOption && !question.isCorrect ? 'border-error bg-error-container' : '',
              ]"
              class="rounded-lg border p-2.5"
            >
              <div class="flex items-start gap-2">
                <span class="flex h-5 w-5 shrink-0 items-center justify-center rounded-full border border-ink/20 bg-surface text-[10px] font-bold">{{ option.id }}</span>
                <MathText :value="option.text" block class="min-w-0 flex-1 text-xs leading-relaxed" />
                <span v-if="option.id === question.selectedOption" class="shrink-0 text-[9px] font-bold uppercase text-ink-muted">Pilihanmu</span>
                <span v-if="option.id === question.correctOption" class="shrink-0 text-[9px] font-bold uppercase text-on-tertiary-fixed">Kunci</span>
              </div>
              <p v-if="option.id !== question.correctOption" class="ml-7 mt-1 text-[11px] leading-relaxed text-ink-muted">
                <strong>{{ option.id === question.selectedOption ? 'Alasan pilihanmu:' : 'Distraktor:' }}</strong>
                <MathText :value="question.distractorRationales[option.id] || ''" />
              </p>
            </div>
          </div>
          <div class="mt-3 rounded-lg border border-ink/10 bg-paper p-3">
            <p class="text-[10px] font-bold uppercase tracking-wide text-primary">Konsep</p>
            <MathText :value="question.concept" block class="mt-1 text-xs leading-relaxed" />
            <MathText :value="question.explanation" block class="mt-1.5 text-xs leading-relaxed text-ink-muted" />
          </div>
        </article>
      </section>

      <NuxtLink to="/mini-exam" class="mt-6 inline-flex min-h-11 items-center gap-2 rounded-lg border-2 border-ink bg-primary px-4 text-xs font-bold uppercase text-on-primary manga-shadow-sm">
        Kembali ke Mini Exam <ArrowRight class="h-4 w-4" aria-hidden="true" />
      </NuxtLink>
    </template>
  </div>
</template>
