<script setup lang="ts">
import { ArrowLeft, Clock3, LoaderCircle, Send, User, Volume2, VolumeX, X } from '@lucide/vue'
import { nextTick, watch } from 'vue'
import { onBeforeRouteLeave, onBeforeRouteUpdate } from 'vue-router'
import { useBackgroundMusic } from '~/composables/useBackgroundMusic.js'
import StreakIndicator from '~/components/fundamental/StreakIndicator.vue'

interface Question {
  id: string
  index: number
  categoryKey: string
  category: string
  prompt: string
}

interface SessionData {
  sessionId: string
  date: string
  mode: 'flexible' | 'challenge'
  status: string
  startedAt: string
  deadlineAt: string | null
  timerDurationMinutes: number | null
  answers: Record<string, string>
  questions: Question[]
}

definePageMeta({ layout: 'default' })

const route = useRoute()
const sessionId = computed(() => String(route.params.id))
const { isPlaying, toggleMusic } = useBackgroundMusic()
const session = ref<SessionData | null>(null)
const answers = ref<Record<string, string>>({})
const loading = ref(true)
const submitting = ref(false)
const submitError = ref('')
const musicError = ref('')
const saveError = ref('')
const invalidQuestion = ref<number | null>(null)
const showSubmitConfirm = ref(false)
const showExitConfirm = ref(false)
const finished = ref(false)
const remainingSeconds = ref(0)
const inputElements = new Map<number, HTMLInputElement>()
const pendingSaves = new Map<string, ReturnType<typeof setTimeout>>()
const latestAnswers = new Map<string, string>()
let saveQueue = Promise.resolve()
let timerInterval: ReturnType<typeof setInterval> | undefined
let exitResolver: ((approved: boolean) => void) | null = null
let autoSubmitInProgress = false
let dialogReturnFocus: HTMLElement | null = null

const answeredCount = computed(() => Object.values(answers.value).filter(value => value.trim().length > 0).length)
const remainingCount = computed(() => 50 - answeredCount.value)
const progressPercent = computed(() => answeredCount.value / 50 * 100)
const timerText = computed(() => {
  const minutes = Math.floor(remainingSeconds.value / 60)
  const seconds = remainingSeconds.value % 60
  return `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`
})
const storageKey = computed(() => `fundamental-challenge:${sessionId.value}`)

async function loadSessionData() {
  if (timerInterval) clearInterval(timerInterval)
  timerInterval = undefined
  session.value = null
  answers.value = {}
  loading.value = true
  submitError.value = ''
  saveError.value = ''
  remainingSeconds.value = 0
  autoSubmitInProgress = false
  try {
    session.value = await $fetch<SessionData>(`/api/fundamental/sessions/${sessionId.value}`)
    if (session.value.mode === 'flexible') {
      answers.value = { ...session.value.answers }
    } else {
      try {
        const saved = sessionStorage.getItem(storageKey.value)
        if (saved) {
          const parsed = JSON.parse(saved)
          if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
            answers.value = Object.fromEntries(
              Object.entries(parsed).filter(([key, value]) =>
                session.value?.questions.some(question => question.id === key)
                && typeof value === 'string',
              ),
            ) as Record<string, string>
          }
        }
      } catch {
        sessionStorage.removeItem(storageKey.value)
      }
      updateRemainingTime()
      timerInterval = setInterval(updateRemainingTime, 1000)
    }
  } catch (error) {
    submitError.value = error instanceof Error ? error.message : 'Sesi Fundamental Daily tidak dapat dimuat.'
  } finally {
    loading.value = false
  }
}

onMounted(async () => {
  await loadSessionData()
  document.addEventListener('visibilitychange', updateRemainingTime)
  window.addEventListener('beforeunload', handleBeforeUnload)
  window.addEventListener('pagehide', handlePageHide)
})

watch(sessionId, async () => {
  if (!finished.value) return
  finished.value = false
  await loadSessionData()
})

onBeforeUnmount(() => {
  if (timerInterval) clearInterval(timerInterval)
  for (const timeout of pendingSaves.values()) clearTimeout(timeout)
  document.removeEventListener('visibilitychange', updateRemainingTime)
  window.removeEventListener('beforeunload', handleBeforeUnload)
  window.removeEventListener('pagehide', handlePageHide)
})

async function confirmExitBeforeNavigation() {
  if (submitting.value) return false
  if (finished.value || !session.value) return true
  const approved = await new Promise<boolean>((resolve) => {
    exitResolver = resolve
    showExitConfirm.value = true
  })
  if (!approved) return false
  try {
    await flushPendingFlexibleAnswers()
    await $fetch(`/api/fundamental/sessions/${sessionId.value}/exit`, { method: 'POST' })
    if (session.value.mode === 'challenge') sessionStorage.removeItem(storageKey.value)
    finished.value = true
    return true
  } catch {
    submitError.value = 'Sesi belum berhasil disimpan atau diakhiri. Periksa koneksi lalu coba lagi.'
    return false
  }
}

onBeforeRouteLeave(confirmExitBeforeNavigation)
onBeforeRouteUpdate(confirmExitBeforeNavigation)

function setInputRef(index: number, element: Element | null) {
  if (element instanceof HTMLInputElement) inputElements.set(index, element)
  else inputElements.delete(index)
}

async function handleMusicToggle() {
  musicError.value = ''
  if (!await toggleMusic()) musicError.value = 'Musik tidak dapat diputar. Coba lagi.'
}

function onAnswerInput(question: Question, event: Event) {
  const value = (event.target as HTMLInputElement).value
  answers.value[question.id] = value
  if (invalidQuestion.value === question.index && value.trim()) invalidQuestion.value = null
  saveError.value = ''
  if (session.value?.mode === 'flexible') {
    latestAnswers.set(question.id, value)
    const existing = pendingSaves.get(question.id)
    if (existing) clearTimeout(existing)
    pendingSaves.set(question.id, setTimeout(() => {
      pendingSaves.delete(question.id)
      queueFlexibleSave(question.id, value)
    }, 250))
  } else {
    sessionStorage.setItem(storageKey.value, JSON.stringify(answers.value))
  }
}

function queueFlexibleSave(questionId: string, answer: string) {
  saveQueue = saveQueue.catch(() => undefined).then(async () => {
    await $fetch(`/api/fundamental/sessions/${sessionId.value}`, {
      method: 'PATCH',
      body: { questionId, answer },
    })
    if (latestAnswers.get(questionId) === answer) {
      latestAnswers.delete(questionId)
      saveError.value = ''
    }
  }).catch(() => {
    saveError.value = 'Jawaban belum tersimpan. Periksa koneksi; jawabanmu tetap ada di layar.'
  })
}

async function flushPendingFlexibleAnswers() {
  for (const timeout of pendingSaves.values()) {
    clearTimeout(timeout)
  }
  pendingSaves.clear()
  saveError.value = ''
  for (const [questionId, answer] of latestAnswers) queueFlexibleSave(questionId, answer)
  await saveQueue
  if (saveError.value) throw new Error(saveError.value)
}

function focusNextUnanswered(index: number) {
  if (!session.value) return
  const questions = session.value.questions
  const ordered = [...questions.slice(index), ...questions.slice(0, index)]
  const target = ordered.find(question => !answers.value[question.id]?.trim())
  if (!target) return
  inputElements.get(target.index)?.focus()
  inputElements.get(target.index)?.scrollIntoView({ behavior: 'smooth', block: 'center' })
}

async function validateAndConfirm() {
  if (!session.value || submitting.value) return
  const empty = session.value.questions.find(question => !answers.value[question.id]?.trim())
  if (empty) {
    invalidQuestion.value = empty.index
    await nextTick()
    const input = inputElements.get(empty.index)
    input?.scrollIntoView({ behavior: 'smooth', block: 'center' })
    input?.focus()
    return
  }
  showSubmitConfirm.value = true
}

async function submitResult(autoSubmit = false) {
  if (!session.value || submitting.value || finished.value) return
  submitting.value = true
  submitError.value = ''
  try {
    if (session.value.mode === 'flexible') await flushPendingFlexibleAnswers()
    const result = await $fetch<{ resultId: string }>(`/api/fundamental/sessions/${sessionId.value}/submit`, {
      method: 'POST',
      body: session.value.mode === 'challenge' ? { answers: answers.value, autoSubmit } : {},
    })
    finished.value = true
    showSubmitConfirm.value = false
    sessionStorage.removeItem(storageKey.value)
    await navigateTo(`/fundamental/results/${result.resultId}`)
  } catch (error) {
    submitError.value = error instanceof Error ? error.message : 'Hasil gagal dikirim. Coba lagi.'
    submitting.value = false
    autoSubmitInProgress = false
  }
}

function updateRemainingTime() {
  if (!session.value || session.value.mode !== 'challenge' || !session.value.deadlineAt || finished.value) return
  remainingSeconds.value = Math.max(0, Math.ceil((new Date(session.value.deadlineAt).getTime() - Date.now()) / 1000))
  if (remainingSeconds.value <= 0 && !autoSubmitInProgress) {
    autoSubmitInProgress = true
    void submitResult(true)
  }
}

function handleBeforeUnload(event: BeforeUnloadEvent) {
  if (finished.value || !session.value || loading.value) return
  event.preventDefault()
  event.returnValue = ''
}

function handlePageHide(event: PageTransitionEvent) {
  if (finished.value || !session.value || event.persisted) return
  if (session.value.mode === 'flexible') {
    for (const [questionId, answer] of latestAnswers) {
      void fetch(`/api/fundamental/sessions/${sessionId.value}`, {
        method: 'PATCH',
        credentials: 'same-origin',
        keepalive: true,
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ questionId, answer }),
      })
    }
  }
  void navigator.sendBeacon(`/api/fundamental/sessions/${sessionId.value}/exit`, new Blob([], { type: 'application/json' }))
  if (session.value.mode === 'challenge') sessionStorage.removeItem(storageKey.value)
}

function resolveExit(approved: boolean) {
  showExitConfirm.value = false
  const resolve = exitResolver
  exitResolver = null
  resolve?.(approved)
}

const dateLabel = computed(() => {
  if (!session.value) return ''
  return new Intl.DateTimeFormat('id-ID', { dateStyle: 'long', timeZone: 'Asia/Jakarta' })
    .format(new Date(`${session.value.date}T12:00:00+07:00`))
})

watch([showSubmitConfirm, showExitConfirm], async ([submitOpen, exitOpen], [wasSubmitOpen, wasExitOpen]) => {
  const isOpen = submitOpen || exitOpen
  const wasOpen = wasSubmitOpen || wasExitOpen
  if (isOpen && !wasOpen) {
    dialogReturnFocus = document.activeElement instanceof HTMLElement ? document.activeElement : null
    await nextTick()
    document.querySelector<HTMLElement>('[data-fundamental-dialog] button')?.focus()
  } else if (!isOpen && wasOpen) {
    if (dialogReturnFocus?.isConnected) dialogReturnFocus.focus()
    dialogReturnFocus = null
  }
})

function handleDialogKeydown(event: KeyboardEvent) {
  if (!showSubmitConfirm.value && !showExitConfirm.value) return
  if (event.key === 'Escape') {
    event.preventDefault()
    if (showSubmitConfirm.value) showSubmitConfirm.value = false
    else resolveExit(false)
    return
  }
  if (event.key !== 'Tab') return
  const buttons = [...document.querySelectorAll<HTMLElement>('[data-fundamental-dialog] button')]
    .filter(button => !button.hasAttribute('disabled'))
  if (!buttons.length) return
  const first = buttons[0]!
  const last = buttons[buttons.length - 1]!
  if (event.shiftKey && document.activeElement === first) {
    event.preventDefault()
    last.focus()
  } else if (!event.shiftKey && document.activeElement === last) {
    event.preventDefault()
    first.focus()
  }
}
</script>

<template>
  <div class="flex h-[100dvh] flex-col overflow-hidden bg-paper text-ink">
    <header class="z-10 border-b-2 border-ink bg-surface px-3 pt-safe sm:px-6">
      <div class="mx-auto flex min-h-14 max-w-5xl items-center gap-3">
        <button type="button" class="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border border-ink/20 hover:bg-surface-container focus-visible:outline-2 focus-visible:outline-primary" aria-label="Kembali" @click="navigateTo('/fundamental')">
          <ArrowLeft class="h-5 w-5" aria-hidden="true" />
        </button>
        <div class="min-w-0 flex-1">
          <h1 class="truncate font-condensed text-lg font-bold uppercase leading-tight">Fundamental Daily</h1>
          <p class="text-[10px] font-semibold uppercase tracking-wide text-ink-muted">{{ session?.mode === 'challenge' ? 'Tantang Dirimu' : 'Fleksibel' }} · {{ dateLabel }}</p>
        </div>
        <div class="flex shrink-0 items-center gap-2">
          <StreakIndicator compact />
          <div v-if="session?.mode === 'challenge'" class="flex items-center gap-1.5 rounded-lg border-2 border-ink px-2.5 py-1 font-bold tabular-nums" :aria-label="`Sisa waktu ${timerText}`" role="timer" aria-live="off">
            <Clock3 class="h-4 w-4 text-primary" aria-hidden="true" />
            <span>{{ timerText }}</span>
          </div>
          <button type="button" class="relative inline-flex h-10 w-10 items-center justify-center rounded-full border-2 border-ink manga-shadow-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary" :class="isPlaying ? 'bg-primary text-on-primary' : 'bg-surface-container text-ink hover:bg-manga-red-soft'" :aria-label="isPlaying ? 'Jeda musik' : 'Putar musik'" :title="isPlaying ? 'Jeda musik' : 'Putar musik'" @click="handleMusicToggle">
            <VolumeX v-if="isPlaying" class="h-5 w-5" aria-hidden="true" />
            <Volume2 v-else class="h-5 w-5" aria-hidden="true" />
            <span v-if="isPlaying" class="absolute -right-0.5 -top-0.5 h-2.5 w-2.5 rounded-full border border-ink bg-tertiary-fixed" aria-hidden="true" />
          </button>
          <nav aria-label="Navigasi akun">
            <NuxtLink to="/profile" class="inline-flex h-10 w-10 items-center justify-center rounded-full border-2 border-ink bg-primary text-on-primary manga-shadow-sm hover:brightness-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary" aria-label="Buka profil" title="Profil">
              <User class="h-5 w-5" aria-hidden="true" />
            </NuxtLink>
          </nav>
        </div>
      </div>
      <p v-if="musicError" class="mx-auto max-w-5xl pb-2 text-right text-xs font-semibold text-error" role="alert">{{ musicError }}</p>
      <div class="mx-auto max-w-5xl pb-3">
        <div class="flex items-center justify-between text-xs font-bold">
          <span aria-live="polite">{{ answeredCount }} / 50 terisi</span>
          <span>{{ remainingCount }} tersisa</span>
        </div>
        <div class="mt-1.5 h-2 overflow-hidden rounded-full border border-ink/30 bg-surface-container" role="progressbar" :aria-valuenow="answeredCount" aria-valuemin="0" aria-valuemax="50" :aria-label="`${answeredCount} dari 50 soal terisi`">
          <div class="h-full bg-primary transition-[width]" :style="{ width: `${progressPercent}%` }" />
        </div>
      </div>
    </header>

    <main class="min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 pb-28 pt-3 sm:px-6">
      <div class="mx-auto max-w-5xl">
        <p v-if="loading" class="flex items-center justify-center gap-2 py-20 text-sm text-ink-muted" role="status">
          <LoaderCircle class="h-5 w-5 animate-spin" aria-hidden="true" /> Memuat latihan...
        </p>
        <div v-else-if="submitError && !session" class="mx-auto max-w-lg rounded-xl border-2 border-error bg-error-container p-5 text-sm" role="alert">
          {{ submitError }}
          <NuxtLink to="/fundamental" class="mt-4 inline-block font-bold underline">Kembali ke Fundamental Daily</NuxtLink>
        </div>
        <form v-else-if="session" class="grid gap-2 sm:gap-3" @submit.prevent="validateAndConfirm">
          <section v-for="(question, index) in session.questions" :key="question.id" class="grid grid-cols-[2rem_minmax(0,1fr)] gap-x-2 rounded-lg border border-ink/15 bg-surface px-2.5 py-2.5 sm:grid-cols-[2.5rem_minmax(0,1fr)_minmax(10rem,15rem)] sm:items-center sm:gap-x-4 sm:rounded-xl sm:border-2 sm:p-3">
            <div v-if="index === 0 || question.categoryKey !== session.questions[index - 1]?.categoryKey" class="col-span-2 -mb-1 border-b border-ink/25 pb-1 pt-1 font-condensed text-xs font-bold uppercase tracking-[0.12em] text-primary sm:col-span-3">
              {{ question.category }}
            </div>
            <span class="flex h-8 w-8 items-center justify-center rounded-lg border border-ink/30 bg-paper text-xs font-bold tabular-nums" :class="invalidQuestion === question.index ? 'border-error text-error' : ''">{{ question.index }}</span>
            <label class="min-w-0 self-center text-sm font-medium leading-relaxed sm:pr-2" :for="`answer-${question.index}`"><span class="sr-only">Soal {{ question.index }}: </span><MathText :value="question.prompt" /></label>
            <div class="col-span-2 ml-10 mt-2 sm:col-span-1 sm:ml-0 sm:mt-0">
              <input
                :id="`answer-${question.index}`"
                :ref="element => setInputRef(question.index, element as Element | null)"
                v-model="answers[question.id]"
                type="text"
                :inputmode="question.categoryKey === 'mixed-fractions' ? 'text' : 'decimal'"
                autocomplete="off"
                spellcheck="false"
                :aria-invalid="invalidQuestion === question.index ? 'true' : undefined"
                :aria-describedby="invalidQuestion === question.index ? `error-${question.index}` : undefined"
                class="h-11 w-full rounded-lg border-2 bg-paper px-3 text-base font-semibold tabular-nums text-ink outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20"
                :class="invalidQuestion === question.index ? 'border-error bg-error-container/40' : 'border-ink/35'"
                :placeholder="question.categoryKey === 'mixed-fractions' ? 'Contoh: 7/3' : 'Jawaban'"
                @input="onAnswerInput(question, $event)"
                @keydown.enter.prevent="focusNextUnanswered(index + 1)"
              >
              <p v-if="invalidQuestion === question.index" :id="`error-${question.index}`" class="mt-1 text-xs font-bold text-error" role="alert">Wajib diisi</p>
            </div>
          </section>
          <div class="py-5 text-center text-xs text-ink-muted">Kamu dapat mengisi soal dalam urutan apa pun.</div>
        </form>

        <p v-if="saveError" class="fixed bottom-20 left-3 right-3 z-20 mx-auto max-w-5xl rounded-lg border-2 border-error bg-error-container px-3 py-2 text-xs font-semibold text-error" role="alert">{{ saveError }}</p>
        <p v-if="submitError && session" class="fixed bottom-20 left-3 right-3 z-20 mx-auto max-w-5xl rounded-lg border-2 border-error bg-error-container px-3 py-2 text-xs font-semibold text-error" role="alert">{{ submitError }}</p>
      </div>
    </main>

    <footer class="fixed inset-x-0 bottom-0 z-10 border-t-2 border-ink bg-surface px-3 pb-safe pt-2 sm:px-6">
      <div class="mx-auto flex min-h-14 max-w-5xl items-center justify-between gap-3">
        <span class="hidden text-xs text-ink-muted sm:inline">{{ session?.mode === 'challenge' ? 'Jawaban sementara tersimpan selama sesi' : 'Progres tersimpan otomatis' }}</span>
        <button type="button" class="ml-auto inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border-2 border-ink bg-primary px-4 font-bold uppercase text-on-primary manga-shadow-sm disabled:cursor-wait disabled:opacity-60" :disabled="loading || submitting || !session" @click="validateAndConfirm">
          <LoaderCircle v-if="submitting" class="h-4 w-4 animate-spin" aria-hidden="true" />
          <Send v-else class="h-4 w-4" aria-hidden="true" />
          {{ submitting ? 'Mengirim...' : 'Selesaikan Latihan' }}
        </button>
      </div>
    </footer>

    <div v-if="showSubmitConfirm" data-fundamental-dialog class="fixed inset-0 z-30 flex items-end justify-center bg-ink/60 p-3 sm:items-center" role="alertdialog" aria-modal="true" aria-labelledby="submit-title" aria-describedby="submit-description" @keydown="handleDialogKeydown" @click.self="showSubmitConfirm = false">
      <div class="relative w-full max-w-md rounded-xl border-2 border-ink bg-surface p-5 manga-shadow-lg">
        <h2 id="submit-title" class="font-bebas text-2xl uppercase text-primary">Selesaikan latihan?</h2>
        <p id="submit-description" class="mt-2 text-sm leading-relaxed text-ink-muted">Kamu sudah mengisi seluruh 50 soal. Setelah dikirim, jawaban tidak dapat diubah.</p>
        <div class="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" class="min-h-11 rounded-lg border-2 border-ink bg-surface-container px-4 text-sm font-bold" @click="showSubmitConfirm = false">Periksa Kembali</button>
          <button type="button" class="min-h-11 rounded-lg border-2 border-ink bg-primary px-4 text-sm font-bold text-on-primary disabled:opacity-60" :disabled="submitting" @click="submitResult()">Kirim Hasil</button>
        </div>
      </div>
    </div>

    <div v-if="showExitConfirm" data-fundamental-dialog class="fixed inset-0 z-30 flex items-end justify-center bg-ink/60 p-3 sm:items-center" role="alertdialog" aria-modal="true" aria-labelledby="exit-title" aria-describedby="exit-description" @keydown="handleDialogKeydown" @click.self="resolveExit(false)">
      <div class="relative w-full max-w-md rounded-xl border-2 border-ink bg-surface p-5 manga-shadow-lg">
        <h2 id="exit-title" class="font-bebas text-2xl uppercase text-primary">{{ session?.mode === 'challenge' ? 'Akhiri tantangan?' : 'Keluar dari latihan?' }}</h2>
        <p id="exit-description" class="mt-2 text-sm leading-relaxed text-ink-muted">
          {{ session?.mode === 'challenge'
            ? 'Jika keluar sekarang, seluruh jawaban sementara akan dihapus. Kamu harus mengulang dari awal jika ingin mencoba lagi.'
            : 'Progres dan jawabanmu sudah tersimpan. Kamu dapat melanjutkan latihan ini kapan saja.' }}
        </p>
        <div class="mt-5 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button type="button" class="min-h-11 rounded-lg border-2 border-ink bg-surface-container px-4 text-sm font-bold" @click="resolveExit(false)">{{ session?.mode === 'challenge' ? 'Tetap Mengerjakan' : 'Lanjutkan Latihan' }}</button>
          <button type="button" class="min-h-11 rounded-lg border-2 border-ink bg-primary px-4 text-sm font-bold text-on-primary" @click="resolveExit(true)">Keluar</button>
        </div>
        <button type="button" class="absolute right-4 top-4 h-10 w-10 rounded-lg border border-ink/20" aria-label="Tutup konfirmasi" @click="resolveExit(false)"><X class="mx-auto h-4 w-4" /></button>
      </div>
    </div>
  </div>
</template>
