<script setup lang="ts">
import { ArrowLeft, ArrowRight, Check, LoaderCircle, Send, X } from '@lucide/vue'
import { useRoute } from '#imports'
import type { MiniExamOptionId } from '~/types/mini-exam'

definePageMeta({ layout: 'default' })

interface AttemptQuestion {
  questionId: string
  position: number
  question: string
  options: Array<{ id: MiniExamOptionId; text: string }>
  selectedOption: MiniExamOptionId | null
}

interface AttemptResponse {
  attemptId: string
  status: string
  missionId: string
  level?: string
  domain?: string
  questionCount: number
  startedAt?: string
  deadlineAt?: string
  questions: AttemptQuestion[]
}

const route = useRoute()
const attemptId = computed(() => String(route.params.attemptId || ''))
const session = ref<AttemptResponse | null>(null)
const answers = ref<Record<string, MiniExamOptionId>>({})
const activeIndex = ref(0)
const saving = ref(false)
const submitting = ref(false)
const showSubmitConfirm = ref(false)
const loadError = ref('')
const saveError = ref('')

const activeQuestion = computed(() => session.value?.questions[activeIndex.value] || null)
const answeredCount = computed(() => Object.keys(answers.value).length)
const unansweredQuestions = computed(() => session.value?.questions.filter(question => !answers.value[question.questionId]) || [])
const progressPercent = computed(() => session.value?.questionCount
  ? Math.round(answeredCount.value * 100 / session.value.questionCount)
  : 0)

function errorText(error: unknown) {
  const data = error && typeof error === 'object' && 'data' in error ? error.data : null
  return data && typeof data === 'object' && 'statusMessage' in data && typeof data.statusMessage === 'string'
    ? data.statusMessage
    : 'Permintaan Mini Exam belum berhasil. Periksa koneksi, lalu coba lagi.'
}

async function loadAttempt() {
  loadError.value = ''
  try {
    const data = await $fetch<AttemptResponse>(`/api/mini-exam/attempts/${encodeURIComponent(attemptId.value)}`)
    if (data.status === 'completed') {
      await navigateTo(`/mini-exam/results/${encodeURIComponent(attemptId.value)}`, { replace: true })
      return
    }
    session.value = data
    answers.value = Object.fromEntries(
      data.questions
        .filter(question => question.selectedOption)
        .map(question => [question.questionId, question.selectedOption as MiniExamOptionId]),
    )
  } catch (error) {
    loadError.value = errorText(error)
  }
}

onMounted(() => { void loadAttempt() })

function dateTimeLabel(value: string) {
  return new Intl.DateTimeFormat('id-ID', {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Jakarta',
  }).format(new Date(value))
}

async function chooseOption(option: MiniExamOptionId) {
  if (!session.value || !activeQuestion.value || saving.value || submitting.value) return
  const questionId = activeQuestion.value.questionId
  const previous = answers.value[questionId]
  answers.value[questionId] = option
  saving.value = true
  saveError.value = ''
  try {
    await $fetch(`/api/mini-exam/attempts/${encodeURIComponent(attemptId.value)}/answers`, {
      method: 'PUT',
      body: { questionId, selectedOption: option },
    })
  } catch (error) {
    if (previous) answers.value[questionId] = previous
    else delete answers.value[questionId]
    saveError.value = errorText(error)
  } finally {
    saving.value = false
  }
}

function goToQuestion(index: number) {
  if (saving.value || !session.value) return
  activeIndex.value = Math.max(0, Math.min(index, session.value.questions.length - 1))
  saveError.value = ''
}

function requestSubmit() {
  if (saving.value || submitting.value) return
  if (unansweredQuestions.value.length) {
    const firstUnanswered = session.value?.questions.findIndex(question => !answers.value[question.questionId]) ?? -1
    if (firstUnanswered >= 0) activeIndex.value = firstUnanswered
    saveError.value = `${unansweredQuestions.value.length} soal belum dijawab. Lengkapi semua soal sebelum mengumpulkan.`
    return
  }
  showSubmitConfirm.value = true
}

async function submitAttempt() {
  if (!session.value || saving.value || submitting.value) return
  submitting.value = true
  saveError.value = ''
  try {
    await $fetch(`/api/mini-exam/attempts/${encodeURIComponent(attemptId.value)}/submit`, { method: 'POST' })
    showSubmitConfirm.value = false
    await navigateTo(`/mini-exam/results/${encodeURIComponent(attemptId.value)}`)
  } catch (error) {
    const data = error && typeof error === 'object' && 'data' in error ? error.data : null
    if (data && typeof data === 'object' && 'missingQuestionIds' in data && Array.isArray(data.missingQuestionIds)) {
      const missing = new Set(data.missingQuestionIds.filter((id): id is string => typeof id === 'string'))
      const firstIndex = session.value.questions.findIndex(question => missing.has(question.questionId))
      if (firstIndex >= 0) activeIndex.value = firstIndex
    }
    saveError.value = errorText(error)
  } finally {
    submitting.value = false
  }
}

function handleDialogKeydown(event: KeyboardEvent) {
  if (event.key === 'Escape' && !submitting.value) showSubmitConfirm.value = false
}
</script>

<template>
  <div class="mx-auto max-w-5xl px-4 pb-10 pt-5 text-ink md:px-6">
    <NuxtLink
      :to="session ? `/mini-exam/missions/${session.missionId}` : '/mini-exam'"
      class="inline-flex min-h-10 items-center gap-2 rounded-lg border-2 border-ink bg-surface px-3 text-xs font-bold uppercase manga-shadow-sm hover:bg-manga-red-soft"
    >
      <ArrowLeft class="h-4 w-4" aria-hidden="true" /> Detail misi
    </NuxtLink>

    <p v-if="loadError" class="mt-5 rounded-xl border-2 border-error bg-error-container p-5 text-sm text-error" role="alert">
      {{ loadError }}
      <button type="button" class="ml-2 font-bold underline" @click="loadAttempt">Coba lagi</button>
    </p>
    <p v-else-if="!session" class="mt-5 flex items-center gap-2 rounded-xl border-2 border-ink/15 bg-surface p-5 text-sm text-ink-muted" role="status">
      <LoaderCircle class="h-4 w-4 animate-spin" aria-hidden="true" /> Memuat sesi dan progres tersimpan...
    </p>
    <template v-else-if="activeQuestion">
      <header class="mt-4 rounded-xl border-2 border-ink bg-surface p-4 manga-shadow sm:p-5">
        <div class="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p class="text-xs font-bold uppercase tracking-[0.15em] text-primary">{{ session.level }} · {{ session.domain }}</p>
            <h1 class="mt-1 font-condensed text-2xl font-bold uppercase">Mini Exam</h1>
          </div>
          <p v-if="session.deadlineAt" class="rounded-lg border border-ink/15 bg-paper px-3 py-2 text-[11px] font-semibold text-ink-muted">
            Tenggat {{ dateTimeLabel(session.deadlineAt) }} WIB
          </p>
        </div>
        <div class="mt-4 flex items-center justify-between gap-3 text-xs">
          <span class="font-bold uppercase tracking-wide">Progres {{ answeredCount }}/{{ session.questionCount }}</span>
          <span class="text-ink-muted" aria-live="polite">{{ saving ? 'Menyimpan...' : 'Tersimpan otomatis' }}</span>
        </div>
        <div class="mt-2 h-2 overflow-hidden rounded-full bg-surface-container" role="progressbar" :aria-valuenow="progressPercent" aria-valuemin="0" aria-valuemax="100">
          <div class="h-full rounded-full bg-primary transition-[width]" :style="{ width: `${progressPercent}%` }" />
        </div>
      </header>

      <div class="mt-4 grid gap-4 lg:grid-cols-[minmax(0,1fr)_250px]">
        <section class="min-w-0 rounded-xl border-2 border-ink bg-surface p-4 manga-shadow sm:p-6" aria-labelledby="question-title">
          <div class="flex items-center justify-between gap-3">
            <p class="text-xs font-bold uppercase tracking-wider text-primary">Soal {{ activeIndex + 1 }} dari {{ session.questionCount }}</p>
            <span v-if="answers[activeQuestion.questionId]" class="inline-flex items-center gap-1 text-[10px] font-bold uppercase text-on-tertiary-fixed">
              <Check class="h-3.5 w-3.5" aria-hidden="true" /> Terjawab
            </span>
          </div>
          <h2 id="question-title" class="sr-only">Pertanyaan Mini Exam</h2>
          <MathText :value="activeQuestion.question" block class="mt-4 text-base font-semibold leading-relaxed sm:text-lg" />

          <fieldset class="mt-5 space-y-2" :disabled="saving || submitting">
            <legend class="sr-only">Pilih satu jawaban</legend>
            <label
              v-for="option in activeQuestion.options"
              :key="option.id"
              :class="answers[activeQuestion.questionId] === option.id
                ? 'border-primary bg-manga-red-soft/50'
                : 'border-ink/15 bg-paper hover:border-ink/50'"
              class="flex cursor-pointer items-start gap-3 rounded-lg border-2 p-3 transition-colors"
            >
              <input
                type="radio"
                :name="`answer-${activeQuestion.questionId}`"
                :value="option.id"
                :checked="answers[activeQuestion.questionId] === option.id"
                class="mt-0.5 h-4 w-4 accent-primary"
                @change="chooseOption(option.id)"
              />
              <span class="flex h-6 w-6 shrink-0 items-center justify-center rounded-full border border-ink/25 bg-surface text-[11px] font-bold">{{ option.id }}</span>
              <MathText :value="option.text" block class="min-w-0 flex-1 text-sm leading-relaxed" />
            </label>
          </fieldset>

          <p v-if="saveError" class="mt-4 rounded-lg border border-error bg-error-container p-3 text-xs text-error" role="alert">{{ saveError }}</p>
          <p class="mt-4 text-[11px] text-ink-muted" role="status">
            <LoaderCircle v-if="saving" class="mr-1 inline h-3.5 w-3.5 animate-spin" aria-hidden="true" />
            {{ saving ? 'Jawaban sedang disimpan ke akunmu...' : 'Jawaban disimpan otomatis. Kamu bisa lanjutkan dari perangkat lain.' }}
          </p>

          <div class="mt-5 flex flex-wrap items-center justify-between gap-2 border-t border-ink/10 pt-4">
            <button type="button" class="inline-flex min-h-10 items-center gap-1 rounded-lg px-3 text-xs font-bold uppercase hover:bg-surface-container disabled:opacity-40" :disabled="activeIndex === 0 || saving" @click="goToQuestion(activeIndex - 1)">
              <ArrowLeft class="h-4 w-4" aria-hidden="true" /> Sebelumnya
            </button>
            <button type="button" class="inline-flex min-h-10 items-center gap-1 rounded-lg px-3 text-xs font-bold uppercase hover:bg-surface-container disabled:opacity-40" :disabled="activeIndex >= session.questions.length - 1 || saving" @click="goToQuestion(activeIndex + 1)">
              Berikutnya <ArrowRight class="h-4 w-4" aria-hidden="true" />
            </button>
          </div>
        </section>

        <aside class="rounded-xl border-2 border-ink bg-surface p-4 manga-shadow-sm">
          <h2 class="font-condensed text-lg font-bold uppercase">Navigasi soal</h2>
          <p class="mt-1 text-[11px] text-ink-muted">Pilih nomor untuk berpindah.</p>
          <div class="mt-3 grid grid-cols-5 gap-2 sm:grid-cols-6 lg:grid-cols-5">
            <button
              v-for="(question, index) in session.questions"
              :key="question.questionId"
              type="button"
              :aria-label="`Soal ${index + 1}${answers[question.questionId] ? ', sudah dijawab' : ', belum dijawab'}`"
              :aria-current="activeIndex === index ? 'step' : undefined"
              :class="[
                activeIndex === index ? 'border-primary ring-2 ring-primary/25' : 'border-ink/20',
                answers[question.questionId] ? 'bg-tertiary-fixed text-on-tertiary-fixed' : 'bg-paper text-ink-muted',
              ]"
              class="flex aspect-square items-center justify-center rounded-lg border-2 text-xs font-bold disabled:opacity-50"
              :disabled="saving"
              @click="goToQuestion(index)"
            >
              {{ index + 1 }}
            </button>
          </div>
          <p class="mt-4 text-[11px] text-ink-muted">{{ unansweredQuestions.length }} soal belum dijawab</p>
          <button type="button" class="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border-2 border-ink bg-primary px-3 text-xs font-bold uppercase text-on-primary manga-shadow-sm disabled:opacity-60" :disabled="saving || submitting" @click="requestSubmit">
            <Send class="h-4 w-4" aria-hidden="true" /> Kumpulkan
          </button>
        </aside>
      </div>
    </template>

    <div v-if="showSubmitConfirm" class="fixed inset-0 z-[70] flex items-end justify-center bg-ink/60 p-3 sm:items-center" role="alertdialog" aria-modal="true" aria-labelledby="mini-exam-submit-title" aria-describedby="mini-exam-submit-description" @keydown="handleDialogKeydown" @click.self="showSubmitConfirm = false">
      <section class="w-full max-w-md rounded-xl border-2 border-ink bg-surface p-5 manga-shadow-lg">
        <div class="flex items-start justify-between gap-3">
          <div>
            <p class="text-[10px] font-bold uppercase tracking-[0.15em] text-primary">Konfirmasi akhir</p>
            <h2 id="mini-exam-submit-title" class="mt-1 font-bebas text-3xl uppercase">Kumpulkan misi?</h2>
          </div>
          <button type="button" class="flex h-9 w-9 items-center justify-center rounded-lg hover:bg-surface-container" aria-label="Tutup konfirmasi" :disabled="submitting" @click="showSubmitConfirm = false">
            <X class="h-5 w-5" aria-hidden="true" />
          </button>
        </div>
        <p id="mini-exam-submit-description" class="mt-3 text-sm text-ink-muted">
          Semua {{ session?.questionCount }} soal sudah dijawab. Setelah dikumpulkan, jawaban akan dikunci dan hasil bisa langsung dilihat.
        </p>
        <p v-if="saveError" class="mt-3 text-xs text-error" role="alert">{{ saveError }}</p>
        <div class="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" class="min-h-11 rounded-lg border-2 border-ink bg-surface px-4 text-xs font-bold uppercase" :disabled="submitting" @click="showSubmitConfirm = false">Kembali</button>
          <button type="button" class="inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border-2 border-ink bg-primary px-4 text-xs font-bold uppercase text-on-primary" :disabled="submitting" @click="submitAttempt">
            <LoaderCircle v-if="submitting" class="h-4 w-4 animate-spin" aria-hidden="true" />
            {{ submitting ? 'Mengumpulkan...' : 'Ya, kumpulkan' }}
          </button>
        </div>
      </section>
    </div>
  </div>
</template>
