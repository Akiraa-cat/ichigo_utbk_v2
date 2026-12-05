<script setup lang="ts">
import { ArrowLeft, Check, ChevronLeft, ChevronRight, LoaderCircle, Pencil, RotateCcw, Trash2, X } from '@lucide/vue'
import { computed, nextTick, onBeforeUnmount, onMounted, ref } from 'vue'
import { onBeforeRouteLeave } from 'vue-router'
import MathText from '~/components/shared/MathText.vue'
import SafeSvgDiagram from '~/components/shared/SafeSvgDiagram.vue'

definePageMeta({ layout: 'default' })

type CheckpointDifficulty = 'basic' | 'utbk' | 'hots'
type ChoiceId = 'A' | 'B' | 'C' | 'D' | 'E'
interface CheckpointResult {
  correctCount: number
  wrongCount: number
  totalQuestions: number
  accuracy: number
  passed: boolean
  difficultyScores: Record<CheckpointDifficulty, { correct: number; total: number }>
  masteryStatus: string
}

interface CheckpointChoice {
  id: ChoiceId
  text: string
}

interface CheckpointFeedback {
  answer: ChoiceId
  explanation: string
  selectedAnswer: ChoiceId
  correct: boolean
}

interface CheckpointQuestion {
  id: string
  question: string
  questionType: 'multiple_choice'
  options: CheckpointChoice[]
  difficulty: CheckpointDifficulty
  order: number
  topic: string
  references: string[]
  diagram?: string
  selectedAnswer?: ChoiceId
  feedback?: CheckpointFeedback
}

interface CheckpointPayload {
  attemptId: string
  source?: 'manual' | 'ai'
  provider?: string
  model?: string | null
  target: { nodeId: string | null; contentId: string | null; title?: string }
  questions: CheckpointQuestion[]
  status?: 'in_progress' | 'completed'
  result?: CheckpointResult | null
}

interface ScratchPoint {
  x: number
  y: number
}

interface ScratchStroke {
  points: ScratchPoint[]
}

const route = useRoute()
const router = useRouter()
const attemptId = ref('')
const target = ref<CheckpointPayload['target']>({ nodeId: null, contentId: null })
const questions = ref<CheckpointQuestion[]>([])
const currentIndex = ref(0)
const selectedAnswers = ref<Record<string, ChoiceId>>({})
const result = ref<CheckpointResult | null>(null)
const showResults = ref(false)
const loading = ref(true)
const completing = ref(false)
const pageError = ref('')
const saveErrors = ref<Record<string, string>>({})
const savingQuestionIds = ref<string[]>([])
const exitDialogOpen = ref(false)
const finishDialogOpen = ref(false)
const unansweredDialogOpen = ref(false)
const unansweredNumbers = ref<number[]>([])
const allowRouteLeave = ref(false)
const scratchCanvas = ref<HTMLCanvasElement | null>(null)
const scratchMode = ref(false)
const scratchStrokes = ref<ScratchStroke[]>([])
const activeScratchStroke = ref<ScratchStroke | null>(null)
const currentQuestion = computed(() => questions.value[currentIndex.value] || null)
const answeredCount = computed(() => Object.keys(selectedAnswers.value).length)
const progressPercent = computed(() => questions.value.length
  ? Math.round(answeredCount.value / questions.value.length * 100)
  : 0)
const difficultyLabels: Record<CheckpointDifficulty, string> = {
  basic: 'Dasar',
  utbk: 'Standar UTBK',
  hots: 'HOTS',
}
const masteryLabels: Record<string, string> = {
  unlearned: 'Belum Diverifikasi',
  learning: 'Belum Diverifikasi',
  reinforcement: 'Belum Lulus',
  mastered: 'Terverifikasi',
}
const returnPath = computed(() => target.value.nodeId
  ? `/knowledge-graph?nodeId=${encodeURIComponent(target.value.nodeId)}`
  : '/materi')
const hasProgress = computed(() => answeredCount.value > 0
  || scratchStrokes.value.length > 0
  || Boolean(activeScratchStroke.value))
const currentAnswerSaving = computed(() => Boolean(currentQuestion.value
  && savingQuestionIds.value.includes(currentQuestion.value.id)))

const saveTasks = new Map<string, Promise<void>>()
let scratchPointerId: number | null = null
let leaveResolver: ((allow: boolean) => void) | null = null

function getErrorMessage(error: unknown, fallback: string) {
  if (error && typeof error === 'object') {
    const requestError = error as { data?: { statusMessage?: unknown }; message?: unknown }
    if (typeof requestError.data?.statusMessage === 'string') return requestError.data.statusMessage
    if (typeof requestError.message === 'string') return requestError.message
  }
  return fallback
}

function getTargetFromRoute() {
  const nodeId = typeof route.query.nodeId === 'string' ? route.query.nodeId : null
  const contentId = typeof route.query.contentId === 'string' ? route.query.contentId : null
  if (Boolean(nodeId) === Boolean(contentId)) {
    throw new Error('Buka checkpoint dari konsep Knowledge Graph atau materi yang ingin dipelajari.')
  }
  return nodeId ? { nodeId } : { contentId: contentId! }
}

function applyPayload(payload: CheckpointPayload) {
  attemptId.value = payload.attemptId
  target.value = payload.target
  questions.value = payload.questions
  selectedAnswers.value = Object.fromEntries(payload.questions
    .filter(question => question.selectedAnswer || question.feedback?.selectedAnswer)
    .map(question => [question.id, (question.feedback?.selectedAnswer || question.selectedAnswer)!]))
  result.value = payload.result || null
  showResults.value = payload.status === 'completed'
  currentIndex.value = 0
}

async function loadOrStartCheckpoint() {
  loading.value = true
  pageError.value = ''
  try {
    const attempt = typeof route.query.attempt === 'string' ? route.query.attempt : ''
    let payload: CheckpointPayload
    if (attempt) {
      payload = await $fetch<CheckpointPayload>(`/api/checkpoints/${encodeURIComponent(attempt)}`)
    } else {
      const requestTarget = getTargetFromRoute()
      payload = await $fetch<CheckpointPayload>('/api/checkpoints/generate', {
        method: 'POST',
        body: requestTarget,
      })
      await router.replace({ query: { ...route.query, attempt: payload.attemptId } })
    }
    applyPayload(payload)
  } catch (error) {
    pageError.value = getErrorMessage(error, 'Soal gagal dibuat. Belum ada tes yang dimulai. Coba lagi.')
  } finally {
    loading.value = false
  }
}

onMounted(loadOrStartCheckpoint)

function chooseAnswer(answer: ChoiceId) {
  const question = currentQuestion.value
  if (!question || showResults.value || completing.value || question.feedback) return
  selectedAnswers.value[question.id] = answer
  pageError.value = ''
  delete saveErrors.value[question.id]
  if (!savingQuestionIds.value.includes(question.id)) savingQuestionIds.value.push(question.id)

  const previous = saveTasks.get(question.id) || Promise.resolve()
  const task = previous.catch(() => undefined).then(async () => {
    const latestAnswer = selectedAnswers.value[question.id]
    if (!latestAnswer) return
    try {
      await $fetch(`/api/checkpoints/${encodeURIComponent(attemptId.value)}`, {
        method: 'POST',
        body: { questionId: question.id, answer: latestAnswer },
      })
      delete saveErrors.value[question.id]
    } catch (error) {
      saveErrors.value[question.id] = getErrorMessage(error, 'Jawaban belum tersimpan. Pilih kembali jawaban untuk mencoba lagi.')
    }
  }).finally(() => {
    if (saveTasks.get(question.id) === task) {
      saveTasks.delete(question.id)
      savingQuestionIds.value = savingQuestionIds.value.filter(id => id !== question.id)
    }
  })
  saveTasks.set(question.id, task)
}

async function waitForAnswerSaves() {
  await Promise.all([...saveTasks.values()])
  const failedQuestion = questions.value.find(question => saveErrors.value[question.id])
  if (failedQuestion) {
    pageError.value = saveErrors.value[failedQuestion.id]!
    return false
  }
  return true
}

async function goToQuestion(index: number) {
  if (index < 0 || index >= questions.value.length || completing.value) return
  if (!await waitForAnswerSaves()) return
  clearScratchpad()
  currentIndex.value = index
  pageError.value = ''
}

async function goPrevious() {
  await goToQuestion(currentIndex.value - 1)
}

async function goNext() {
  if (currentIndex.value === questions.value.length - 1) {
    await requestFinish()
    return
  }
  await goToQuestion(currentIndex.value + 1)
}

async function requestFinish() {
  if (!await waitForAnswerSaves()) return
  unansweredNumbers.value = questions.value
    .filter(question => !selectedAnswers.value[question.id])
    .map(question => question.order)
  if (unansweredNumbers.value.length) {
    unansweredDialogOpen.value = true
    return
  }
  finishDialogOpen.value = true
}

async function completeCheckpoint() {
  if (completing.value || !await waitForAnswerSaves()) return
  completing.value = true
  pageError.value = ''
  try {
    const completed = await $fetch<{
      status: 'completed'
      source: 'manual' | 'ai'
      provider: string
      model: string | null
      questions: CheckpointQuestion[]
      result: CheckpointResult
    }>(`/api/checkpoints/${encodeURIComponent(attemptId.value)}/complete`, { method: 'POST' })
    questions.value = completed.questions
    selectedAnswers.value = Object.fromEntries(completed.questions.map(question => [
      question.id,
      question.feedback!.selectedAnswer,
    ]))
    result.value = completed.result
    showResults.value = true
    finishDialogOpen.value = false
    exitDialogOpen.value = false
  } catch (error) {
    pageError.value = getErrorMessage(error, 'Tes belum dapat diselesaikan. Periksa jawaban dan coba lagi.')
    finishDialogOpen.value = false
  } finally {
    completing.value = false
  }
}

async function retryCheckpoint() {
  const requestTarget = getTargetFromRoute()
  await router.replace({ query: requestTarget })
  attemptId.value = ''
  questions.value = []
  selectedAnswers.value = {}
  result.value = null
  showResults.value = false
  currentIndex.value = 0
  scratchMode.value = false
  clearScratchpad()
  await loadOrStartCheckpoint()
}

function recommendation() {
  if (result.value?.passed) return 'Seluruh jawaban benar. Konsep ini kini terverifikasi.'
  const firstWrong = questions.value.find(question => question.feedback && !question.feedback.correct)
  return firstWrong
    ? `Pelajari kembali ${firstWrong.topic}, lalu ulangi checkpoint dengan soal baru.`
    : 'Tinjau kembali materi terkait sebelum mengulang checkpoint.'
}

function openExitDialog() {
  exitDialogOpen.value = true
}

async function navigateAfterExit(path: string) {
  exitDialogOpen.value = false
  allowRouteLeave.value = true
  const pendingLeave = leaveResolver
  leaveResolver = null
  if (pendingLeave) {
    pendingLeave(false)
    await nextTick()
  }
  await router.push(path)
}

async function confirmExit() {
  await navigateAfterExit(returnPath.value)
}

async function exitToQuestionLibrary() {
  await navigateAfterExit('/question-library')
}

function cancelExit() {
  exitDialogOpen.value = false
  leaveResolver?.(false)
  leaveResolver = null
}

function goToFirstUnanswered() {
  const missingIndex = questions.value.findIndex(question => unansweredNumbers.value.includes(question.order))
  unansweredDialogOpen.value = false
  if (missingIndex >= 0) void goToQuestion(missingIndex)
}

onBeforeRouteLeave(() => {
  if (allowRouteLeave.value) return true
  if (!showResults.value && !hasProgress.value) return true
  exitDialogOpen.value = true
  return new Promise<boolean>((resolve) => {
    leaveResolver = resolve
  })
})

function redrawScratchpad() {
  const canvas = scratchCanvas.value
  if (!canvas) return
  const rect = canvas.getBoundingClientRect()
  if (!rect.width || !rect.height) return
  const ratio = window.devicePixelRatio || 1
  const width = Math.round(rect.width * ratio)
  const height = Math.round(rect.height * ratio)
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width
    canvas.height = height
  }
  const context = canvas.getContext('2d')
  if (!context) return
  context.clearRect(0, 0, width, height)
  context.strokeStyle = '#171717'
  context.lineWidth = Math.max(2, 2.5 * ratio)
  context.lineCap = 'round'
  context.lineJoin = 'round'
  for (const stroke of [...scratchStrokes.value, ...(activeScratchStroke.value ? [activeScratchStroke.value] : [])]) {
    const first = stroke.points[0]
    if (!first) continue
    context.beginPath()
    context.moveTo(first.x * width, first.y * height)
    for (const point of stroke.points.slice(1)) context.lineTo(point.x * width, point.y * height)
    if (stroke.points.length === 1) context.lineTo(first.x * width + 0.1, first.y * height + 0.1)
    context.stroke()
  }
}

function scratchPoint(event: PointerEvent): ScratchPoint {
  const rect = scratchCanvas.value!.getBoundingClientRect()
  return {
    x: Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)),
    y: Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height)),
  }
}

function onScratchPointerDown(event: PointerEvent) {
  const canvas = scratchCanvas.value
  if (!canvas || scratchPointerId !== null || showResults.value || currentQuestion.value?.feedback) return
  event.preventDefault()
  scratchPointerId = event.pointerId
  canvas.setPointerCapture(event.pointerId)
  activeScratchStroke.value = { points: [scratchPoint(event)] }
  redrawScratchpad()
}

function onScratchPointerMove(event: PointerEvent) {
  if (scratchPointerId !== event.pointerId || !activeScratchStroke.value) return
  event.preventDefault()
  activeScratchStroke.value.points.push(scratchPoint(event))
  redrawScratchpad()
}

function onScratchPointerUp(event: PointerEvent) {
  if (scratchPointerId !== event.pointerId || !activeScratchStroke.value) return
  scratchStrokes.value.push(activeScratchStroke.value)
  activeScratchStroke.value = null
  scratchPointerId = null
  redrawScratchpad()
}

function clearScratchpad() {
  scratchStrokes.value = []
  activeScratchStroke.value = null
  scratchPointerId = null
  nextTick(redrawScratchpad)
}

async function toggleScratchMode() {
  scratchMode.value = !scratchMode.value
  if (scratchMode.value) {
    await nextTick()
    redrawScratchpad()
  }
}

onMounted(() => window.addEventListener('resize', redrawScratchpad))
onBeforeUnmount(() => window.removeEventListener('resize', redrawScratchpad))
</script>

<template>
  <main class="mx-auto w-full max-w-3xl space-y-5 px-4 py-4 sm:px-6">
    <header class="flex items-center justify-between gap-3 border-b-2 border-ink pb-3">
      <button type="button" class="inline-flex items-center gap-2 rounded-lg border border-ink/20 bg-surface px-3 py-2 text-xs font-bold uppercase text-ink hover:bg-manga-red-soft" @click="openExitDialog">
        <ArrowLeft class="h-4 w-4" /> Keluar Tes
      </button>
      <div class="text-right">
        <p class="text-[9px] font-bold uppercase tracking-[.18em] text-primary">ICHIGO · EVALUASI MIKRO</p>
        <h1 class="font-bebas text-2xl leading-none text-ink">CONCEPT CHECKPOINT</h1>
      </div>
    </header>

    <div v-if="loading" role="status" class="rounded-xl border-2 border-ink bg-surface p-6 text-sm font-bold text-ink-muted">
      <LoaderCircle class="mr-2 inline h-4 w-4 animate-spin" /> Menyusun, memvalidasi, dan menyimpan 5 soal...
    </div>
    <div v-else-if="pageError && !questions.length" role="alert" class="rounded-xl border-2 border-ink bg-surface p-5 text-sm text-primary">
      <p>{{ pageError }}</p>
      <button type="button" class="mt-4 rounded-lg border-2 border-ink bg-primary px-4 py-2 text-xs font-bold uppercase text-on-primary" @click="loadOrStartCheckpoint">Coba Lagi</button>
    </div>

    <template v-else-if="questions.length && showResults && result">
      <section class="rounded-xl border-2 border-ink bg-surface p-5 manga-shadow sm:p-7">
        <p class="text-[10px] font-bold uppercase tracking-widest text-primary">HASIL TES</p>
        <h2 class="mt-1 font-bebas text-4xl text-ink">{{ target.title || 'Checkpoint selesai' }}</h2>
        <div class="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div class="rounded-lg border-2 border-ink bg-surface-container-low p-3"><p class="text-[10px] font-bold uppercase text-ink-muted">Benar</p><p class="font-bebas text-3xl text-secondary">{{ result.correctCount }}</p></div>
          <div class="rounded-lg border-2 border-ink bg-surface-container-low p-3"><p class="text-[10px] font-bold uppercase text-ink-muted">Salah</p><p class="font-bebas text-3xl text-primary">{{ result.wrongCount }}</p></div>
          <div class="rounded-lg border-2 border-ink bg-surface-container-low p-3"><p class="text-[10px] font-bold uppercase text-ink-muted">Akurasi</p><p class="font-bebas text-3xl text-ink">{{ result.accuracy }}%</p></div>
          <div class="rounded-lg border-2 border-ink p-3 text-white" :class="result.passed ? 'bg-secondary' : 'bg-primary'"><p class="text-[10px] font-bold uppercase">Status</p><p class="font-condensed text-lg font-bold">{{ result.passed ? 'LULUS' : 'BELUM LULUS' }}</p></div>
        </div>
        <p class="mt-4 rounded-lg border border-ink/15 bg-surface-container-low p-3 text-sm leading-relaxed text-ink">{{ recommendation() }}</p>
        <div class="mt-5 space-y-4">
          <article v-for="question in questions" :key="question.id" class="rounded-lg border-2 p-4" :class="question.feedback?.correct ? 'border-secondary bg-secondary/5' : 'border-primary bg-manga-red-soft/25'">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <h3 class="font-condensed text-base font-bold text-ink">SOAL {{ question.order }}</h3>
              <span class="text-[10px] font-black uppercase" :class="question.feedback?.correct ? 'text-secondary' : 'text-primary'">{{ question.feedback?.correct ? 'BENAR' : 'SALAH' }}</span>
            </div>
            <MathText :value="question.question" block class="mt-2 text-sm leading-relaxed text-ink" />
            <SafeSvgDiagram v-if="question.diagram" :source="question.diagram" class="mt-3 rounded-lg border border-ink/15 bg-surface p-2" />
            <div class="mt-3 space-y-1.5">
              <div v-for="option in question.options" :key="option.id" class="rounded-md border px-2.5 py-2 text-xs" :class="option.id === question.feedback?.answer ? 'border-secondary bg-secondary/10 font-bold' : option.id === question.feedback?.selectedAnswer && !question.feedback?.correct ? 'border-primary bg-primary/10' : 'border-ink/10 bg-surface'">
                <span class="mr-1 font-black">{{ option.id }}.</span><MathText :value="option.text" />
                <span v-if="option.id === question.feedback?.answer" class="ml-1 text-secondary">· Kunci</span>
                <span v-else-if="option.id === question.feedback?.selectedAnswer" class="ml-1 text-primary">· Jawabanmu</span>
              </div>
            </div>
            <p class="mt-3 text-[10px] font-bold uppercase text-ink-muted">{{ question.topic }} · {{ difficultyLabels[question.difficulty] }}</p>
            <p class="mt-1 text-xs text-ink">Jawabanmu: <strong>{{ question.feedback?.selectedAnswer }}</strong> · Kunci: <strong>{{ question.feedback?.answer }}</strong></p>
            <MathText :value="question.feedback?.explanation || ''" block class="mt-2 text-sm leading-relaxed text-ink" />
          </article>
        </div>
        <p v-if="pageError" role="alert" class="mt-3 text-sm text-primary">{{ pageError }}</p>
        <div class="mt-5 flex flex-wrap justify-end gap-2 border-t border-ink/10 pt-4">
          <NuxtLink :to="returnPath" class="rounded-lg border border-ink/25 bg-surface-container px-4 py-2.5 text-xs font-bold uppercase text-ink">Kembali ke Materi</NuxtLink>
          <button type="button" class="inline-flex items-center gap-2 rounded-lg border-2 border-ink bg-primary px-4 py-2.5 text-xs font-bold uppercase text-on-primary" @click="retryCheckpoint">
            <RotateCcw class="h-3.5 w-3.5" /> Ulangi Checkpoint
          </button>
        </div>
      </section>
    </template>

    <section v-else-if="currentQuestion" class="rounded-xl border-2 border-ink bg-surface p-4 manga-shadow sm:p-7">
      <div class="flex items-center justify-between gap-3">
        <div><p class="text-[10px] font-bold uppercase tracking-widest text-primary">TARGET EVALUASI</p><h2 class="font-condensed text-xl font-bold text-ink">{{ target.title }}</h2></div>
        <span class="shrink-0 rounded-full border border-ink/20 bg-surface-container-low px-3 py-1 text-[10px] font-bold uppercase">{{ currentQuestion.order }} / 5</span>
      </div>
      <div class="mt-4 h-2 overflow-hidden rounded-full bg-surface-container"><div class="h-full bg-primary transition-[width] duration-200" :style="{ width: `${progressPercent}%` }" /></div>

      <nav class="mt-4 flex gap-2" aria-label="Navigasi nomor soal">
        <button
          v-for="(question, index) in questions"
          :key="question.id"
          type="button"
          :aria-label="`Buka soal ${question.order}${selectedAnswers[question.id] ? ', sudah dijawab' : ', belum dijawab'}`"
          :aria-current="index === currentIndex ? 'step' : undefined"
          class="grid h-10 min-w-0 flex-1 place-items-center rounded-lg border-2 text-sm font-black transition-colors"
          :class="index === currentIndex ? 'border-ink bg-primary text-on-primary' : selectedAnswers[question.id] ? 'border-secondary bg-secondary/10 text-secondary' : 'border-ink/20 bg-surface text-ink-muted'"
          @click="goToQuestion(index)"
        >
          <span class="flex items-center gap-1">{{ question.order }}<Check v-if="selectedAnswers[question.id]" class="h-3 w-3" /></span>
        </button>
      </nav>

      <div class="mt-5 flex flex-wrap items-center justify-between gap-2">
        <h3 class="font-bebas text-2xl text-ink">SOAL {{ currentQuestion.order }}</h3>
        <div class="flex items-center gap-2">
          <button type="button" :disabled="completing || Boolean(currentQuestion.feedback)" class="inline-flex items-center gap-1.5 rounded-lg border border-ink/25 bg-surface-container px-2.5 py-1.5 text-[10px] font-bold uppercase text-ink disabled:opacity-50" :aria-expanded="scratchMode" @click="toggleScratchMode">
            <Pencil class="h-3.5 w-3.5" /> Coret-coret
          </button>
          <span class="rounded-md border border-ink/20 bg-manga-red-soft px-2.5 py-1 text-[10px] font-black uppercase text-primary">{{ difficultyLabels[currentQuestion.difficulty] }}</span>
        </div>
      </div>
      <p class="mt-1 text-[10px] font-bold uppercase tracking-wide text-ink-muted">Konsep: {{ currentQuestion.topic }}</p>
      <MathText :value="currentQuestion.question" block class="mt-4 text-base leading-relaxed text-ink sm:text-lg" />
      <SafeSvgDiagram v-if="currentQuestion.diagram" :source="currentQuestion.diagram" class="mt-4 rounded-lg border border-ink/15 bg-surface-container-low p-3" />

      <section v-show="scratchMode" class="mt-4 overflow-hidden rounded-lg border-2 border-ink bg-surface-container-low">
        <div class="flex items-center justify-between gap-3 border-b border-ink/15 px-3 py-2">
          <p class="text-[10px] font-bold uppercase tracking-wide text-ink-muted">Coretan sementara · terhapus setelah pindah atau menjawab</p>
          <div class="flex shrink-0 items-center gap-1">
            <button type="button" aria-label="Hapus coretan" class="rounded-md p-1.5 text-ink-muted hover:bg-manga-red-soft hover:text-primary" @click="clearScratchpad"><Trash2 class="h-4 w-4" /></button>
            <button type="button" aria-label="Minimalkan coretan" class="rounded-md p-1.5 text-ink-muted hover:bg-surface-container" @click="toggleScratchMode"><X class="h-4 w-4" /></button>
          </div>
        </div>
        <canvas
          ref="scratchCanvas"
          class="scratchpad-canvas block h-44 w-full bg-white sm:h-52"
          aria-label="Area coret-coret sementara"
          @pointerdown="onScratchPointerDown"
          @pointermove="onScratchPointerMove"
          @pointerup="onScratchPointerUp"
          @pointercancel="onScratchPointerUp"
        />
      </section>

      <fieldset class="mt-5 space-y-2" :disabled="completing || Boolean(currentQuestion.feedback)">
        <legend class="sr-only">Pilih satu jawaban</legend>
        <label v-for="option in currentQuestion.options" :key="option.id" class="flex cursor-pointer items-start gap-3 rounded-lg border-2 p-3 transition-colors" :class="selectedAnswers[currentQuestion.id] === option.id ? 'border-primary bg-manga-red-soft/50' : 'border-ink/15 bg-surface hover:border-ink/40'">
          <input
            type="radio"
            :name="`checkpoint-${currentQuestion.id}`"
            :value="option.id"
            :checked="selectedAnswers[currentQuestion.id] === option.id"
            class="mt-1 accent-primary"
            @change="chooseAnswer(option.id)"
          >
          <span class="grid h-6 w-6 shrink-0 place-items-center rounded border border-ink/25 text-xs font-black">{{ option.id }}</span>
          <MathText :value="option.text" class="min-w-0 flex-1 text-sm leading-relaxed text-ink" />
        </label>
      </fieldset>
      <p v-if="currentAnswerSaving" class="mt-3 text-xs text-ink-muted" role="status"><LoaderCircle class="mr-1 inline h-3.5 w-3.5 animate-spin" />Menyimpan jawaban sementara...</p>
      <p v-if="saveErrors[currentQuestion.id]" role="alert" class="mt-3 text-sm text-primary">{{ saveErrors[currentQuestion.id] }}</p>
      <p v-if="pageError" role="alert" class="mt-3 text-sm text-primary">{{ pageError }}</p>

      <div class="mt-6 flex flex-wrap items-center justify-between gap-2 border-t border-ink/10 pt-4">
        <button type="button" :disabled="currentIndex === 0 || completing" class="inline-flex items-center gap-1 rounded-lg border border-ink/25 bg-surface-container px-3 py-2 text-xs font-bold uppercase disabled:opacity-40" @click="goPrevious"><ChevronLeft class="h-4 w-4" /> Sebelumnya</button>
        <button type="button" :disabled="completing || currentAnswerSaving" class="inline-flex items-center gap-1 rounded-lg border-2 border-ink bg-primary px-4 py-2.5 text-xs font-bold uppercase text-on-primary disabled:opacity-50" @click="goNext">
          {{ currentIndex === questions.length - 1 ? 'Selesaikan Tes' : 'Lanjut' }}
          <LoaderCircle v-if="completing" class="h-4 w-4 animate-spin" /><ChevronRight v-else class="h-4 w-4" />
        </button>
      </div>
    </section>

    <div v-if="exitDialogOpen" class="fixed inset-0 z-[100] grid place-items-center bg-ink/55 p-4" @click.self="cancelExit">
      <section role="dialog" aria-modal="true" aria-labelledby="checkpoint-exit-title" class="w-full max-w-sm rounded-xl border-2 border-ink bg-surface p-5 manga-shadow">
        <h2 id="checkpoint-exit-title" class="font-bebas text-2xl text-ink">{{ showResults ? 'Keluar dari hasil tes?' : 'Keluar dari tes?' }}</h2>
        <p class="mt-2 text-sm leading-relaxed text-ink-muted">{{ showResults ? 'Tes sudah selesai. Pilih kembali ke materi atau buka Daftar Soal dan Pembahasan.' : 'Paket dan jawaban tersimpan di database, tetapi tes yang belum dikumpulkan tidak ditampilkan di Daftar Soal dan Pembahasan. Saat memulai lagi, kamu akan mendapat soal baru. Coretan sementara tidak disimpan.' }}</p>
        <div class="mt-5 flex justify-end gap-2">
          <button type="button" class="rounded-lg border border-ink/25 bg-surface-container px-3 py-2 text-xs font-bold uppercase text-ink" @click="cancelExit">{{ showResults ? 'Lihat Hasil' : 'Lanjutkan Tes' }}</button>
          <template v-if="showResults">
            <button type="button" class="rounded-lg border border-ink/25 bg-surface-container px-3 py-2 text-xs font-bold uppercase text-ink" @click="confirmExit">Kembali ke Materi</button>
            <button type="button" class="rounded-lg border-2 border-ink bg-primary px-3 py-2 text-xs font-bold uppercase text-on-primary" @click="exitToQuestionLibrary">Keluar</button>
          </template>
          <button v-else type="button" class="rounded-lg border-2 border-ink bg-primary px-3 py-2 text-xs font-bold uppercase text-on-primary" @click="confirmExit">Keluar</button>
        </div>
      </section>
    </div>

    <div v-if="unansweredDialogOpen" class="fixed inset-0 z-[100] grid place-items-center bg-ink/55 p-4" @click.self="unansweredDialogOpen = false">
      <section role="dialog" aria-modal="true" aria-labelledby="checkpoint-unanswered-title" class="w-full max-w-sm rounded-xl border-2 border-ink bg-surface p-5 manga-shadow">
        <h2 id="checkpoint-unanswered-title" class="font-bebas text-2xl text-ink">Masih ada soal kosong</h2>
        <p class="mt-2 text-sm text-ink-muted">Jawab soal nomor {{ unansweredNumbers.join(', ') }} sebelum menyelesaikan tes.</p>
        <div class="mt-5 flex justify-end gap-2">
          <button type="button" class="rounded-lg border border-ink/25 bg-surface-container px-3 py-2 text-xs font-bold uppercase text-ink" @click="unansweredDialogOpen = false">Tetap di sini</button>
          <button type="button" class="rounded-lg border-2 border-ink bg-primary px-3 py-2 text-xs font-bold uppercase text-on-primary" @click="goToFirstUnanswered">Kembali Mengerjakan</button>
        </div>
      </section>
    </div>

    <div v-if="finishDialogOpen" class="fixed inset-0 z-[100] grid place-items-center bg-ink/55 p-4" @click.self="finishDialogOpen = false">
      <section role="dialog" aria-modal="true" aria-labelledby="checkpoint-finish-title" class="w-full max-w-sm rounded-xl border-2 border-ink bg-surface p-5 manga-shadow">
        <h2 id="checkpoint-finish-title" class="font-bebas text-2xl text-ink">Selesaikan checkpoint?</h2>
        <p class="mt-2 text-sm leading-relaxed text-ink-muted">Kamu telah menjawab seluruh 5 soal. Setelah tes diselesaikan, jawaban akan diperiksa dan hasil beserta pembahasan akan ditampilkan.</p>
        <div class="mt-5 flex justify-end gap-2">
          <button type="button" :disabled="completing" class="rounded-lg border border-ink/25 bg-surface-container px-3 py-2 text-xs font-bold uppercase text-ink" @click="finishDialogOpen = false">Kembali Mengerjakan</button>
          <button type="button" :disabled="completing" class="inline-flex items-center gap-2 rounded-lg border-2 border-ink bg-primary px-3 py-2 text-xs font-bold uppercase text-on-primary disabled:opacity-50" @click="completeCheckpoint">
            <LoaderCircle v-if="completing" class="h-4 w-4 animate-spin" /> Ya, Selesaikan Tes
          </button>
        </div>
      </section>
    </div>
  </main>
</template>

<style scoped>
.scratchpad-canvas {
  touch-action: none;
  cursor: crosshair;
  background-image: radial-gradient(#17171714 0.7px, transparent 0.7px);
  background-size: 16px 16px;
}
</style>
