<script setup>
import { computed, ref, watch } from 'vue'
import { ArrowLeft, ArrowRight, CheckCircle2, RotateCcw, X } from '@lucide/vue'
import { useKataBakuLibrary } from '~/composables/useKataBakuLibrary.js'
import {
  createKataBakuStudyRound,
  filterKataBakuPairsByMastery,
  getKataBakuAvailablePairs,
  isKataBakuAnswerCorrect,
} from '~/utils/kataBaku.js'

definePageMeta({ layout: false })

const route = useRoute()
const { groups, loading, error } = useKataBakuLibrary()
const groupNumber = computed(() => Number(route.params.group))
const group = computed(() => groups.value.find(item => item.number === groupNumber.value))
const selectedFilter = ref('all')
const hasStarted = ref(false)
const questions = ref([])
const questionIndex = ref(0)
const isFlipped = ref(false)
const selectedAnswer = ref(null)
const correctCount = ref(0)
const incorrectCount = ref(0)
const progressError = ref('')
const currentQuestion = computed(() => questions.value[questionIndex.value] || null)
const isComplete = computed(() => questions.value.length > 0 && questionIndex.value >= questions.value.length)
const availablePairs = computed(() => getKataBakuAvailablePairs(group.value?.pairs || []))
const filterCounts = computed(() => ({
  all: availablePairs.value.length,
  mastered: availablePairs.value.filter(pair => pair.progress?.masteryStatus === 'mastered').length,
  unmastered: availablePairs.value.filter(pair => pair.progress?.masteryStatus !== 'mastered').length,
}))
const selectedPairs = computed(() => filterKataBakuPairsByMastery(
  group.value?.pairs || [],
  selectedFilter.value,
))
const answerIsCorrect = computed(() => currentQuestion.value && selectedAnswer.value
  ? isKataBakuAnswerCorrect(currentQuestion.value, selectedAnswer.value)
  : null)

function startRound() {
  if (!selectedPairs.value.length) return
  questions.value = createKataBakuStudyRound(selectedPairs.value)
  questionIndex.value = 0
  selectedAnswer.value = null
  isFlipped.value = false
  correctCount.value = 0
  incorrectCount.value = 0
  progressError.value = ''
  hasStarted.value = true
}

watch([loading, group], ([isLoading, activeGroup]) => {
  if (!isLoading && activeGroup) {
    hasStarted.value = false
    questions.value = []
    questionIndex.value = 0
    selectedAnswer.value = null
    isFlipped.value = false
  }
}, { immediate: true })

async function submitAnswer(answer) {
  if (!currentQuestion.value || selectedAnswer.value) return
  selectedAnswer.value = answer
  const correct = isKataBakuAnswerCorrect(currentQuestion.value, answer)
  if (correct) correctCount.value++
  else incorrectCount.value++
  isFlipped.value = true
  progressError.value = ''
  try {
    await $fetch('/api/kata-baku/progress', {
      method: 'POST',
      body: {
        pairId: currentQuestion.value.pairId,
        activity: 'study_answer',
        correct,
      },
    })
  } catch (requestError) {
    progressError.value = requestError?.data?.statusMessage || 'Progress jawaban gagal disimpan.'
  }
}

function nextQuestion() {
  if (!selectedAnswer.value) return
  questionIndex.value++
  selectedAnswer.value = null
  isFlipped.value = false
  progressError.value = ''
}
</script>

<template>
  <main class="min-h-screen bg-paper px-4 py-6 text-ink">
    <div class="mx-auto flex min-h-[calc(100vh-3rem)] max-w-2xl flex-col">
      <header class="flex items-center justify-between gap-3">
        <NuxtLink to="/kata-baku" class="inline-flex min-h-11 items-center gap-2 rounded-lg border-2 border-ink bg-surface px-3 py-2 text-xs font-bold manga-shadow-sm">
          <ArrowLeft class="h-4 w-4" /> Kembali
        </NuxtLink>
        <p v-if="group" class="text-right text-xs font-bold uppercase tracking-wider text-ink-muted">
          Kartu Bahasa Baku {{ group.number }}
        </p>
      </header>

      <div v-if="loading" role="status" class="my-auto rounded-xl border-2 border-ink bg-surface p-5 text-center text-sm text-ink-muted manga-shadow-sm">
        Memuat soal...
      </div>
      <section v-else-if="group && !hasStarted" class="my-auto py-8">
        <div class="rounded-2xl border-2 border-ink bg-surface p-5 manga-shadow sm:p-7">
          <p class="text-[10px] font-bold uppercase tracking-[0.18em] text-primary">PERSIAPAN RONDE</p>
          <h1 class="mt-1 font-bebas text-3xl leading-none">Pilih kata untuk dipelajari</h1>
          <p class="mt-2 text-sm leading-relaxed text-ink-muted">
            Jawaban O/X tidak mengubah status hafalan. Status hanya berubah lewat aksi di Flash Card.
          </p>
          <div class="mt-5 grid gap-2 sm:grid-cols-3">
            <button
              v-for="option in [
                { id: 'all', label: 'Semua', count: filterCounts.all },
                { id: 'mastered', label: 'Sudah Hafal', count: filterCounts.mastered },
                { id: 'unmastered', label: 'Belum Hafal', count: filterCounts.unmastered },
              ]"
              :key="option.id"
              type="button"
              :aria-pressed="selectedFilter === option.id"
              class="flex min-h-12 items-center justify-between gap-2 rounded-lg border-2 border-ink px-3 py-2 text-left text-xs font-bold transition-colors"
              :class="selectedFilter === option.id
                ? 'bg-primary text-on-primary manga-shadow-sm'
                : 'bg-paper text-ink hover:bg-manga-red-soft'"
              @click="selectedFilter = option.id"
            >
              <span>{{ option.label }}</span>
              <span class="font-mono">{{ option.count }}</span>
            </button>
          </div>
          <p v-if="!selectedPairs.length" role="status" class="mt-4 rounded-lg bg-surface-container-low px-3 py-2 text-sm text-ink-muted">
            Tidak ada kata yang tersedia untuk filter {{ selectedFilter === 'mastered' ? 'Sudah Hafal' : selectedFilter === 'unmastered' ? 'Belum Hafal' : 'Semua' }} pada kelompok ini.
          </p>
          <button
            type="button"
            :disabled="!selectedPairs.length"
            class="mt-5 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-lg border-2 border-ink bg-primary px-4 py-3 text-sm font-bold text-on-primary manga-shadow-sm disabled:cursor-not-allowed disabled:opacity-45"
            @click="startRound"
          >
            Mulai latihan · {{ selectedPairs.length }} kata
            <ArrowRight class="h-4 w-4" />
          </button>
        </div>
      </section>
      <section v-else-if="group && questions.length && !isComplete" class="my-auto py-8">
        <div class="mb-5 flex flex-wrap items-center justify-between gap-3">
          <div>
            <p class="font-bebas text-2xl leading-none">STUDY MODE</p>
            <p class="text-xs text-ink-muted">Apakah kata yang tampil merupakan kata baku?</p>
          </div>
          <p class="rounded-md border-2 border-ink bg-surface px-3 py-1.5 font-mono text-sm font-bold manga-shadow-sm">
            {{ String(questionIndex + 1).padStart(2, '0') }} / {{ String(questions.length).padStart(2, '0') }}
          </p>
        </div>
        <div class="mb-4 flex items-center justify-between gap-3 text-xs font-bold uppercase tracking-wide">
          <div class="flex gap-4">
            <span class="text-emerald-800">Benar {{ correctCount }}</span>
            <span class="text-error">Salah {{ incorrectCount }}</span>
          </div>
          <span class="text-ink-muted">{{ Math.round((questionIndex + (selectedAnswer ? 1 : 0)) / questions.length * 100) }}%</span>
        </div>
        <div class="mb-5 h-2 overflow-hidden rounded-full bg-ink/10">
          <div
            class="h-full rounded-full bg-primary transition-[width] duration-300 motion-reduce:transition-none"
            :style="{ width: `${(questionIndex + (selectedAnswer ? 1 : 0)) / questions.length * 100}%` }"
          />
        </div>

        <div class="flip-scene">
          <div :key="currentQuestion.pairId" :class="['flip-inner', { 'is-flipped': isFlipped }]">
            <article class="flip-face rounded-2xl border-2 border-ink bg-surface p-6 text-center manga-shadow sm:p-10">
              <span class="text-[10px] font-bold uppercase tracking-[0.2em] text-primary">Kata yang tampil</span>
              <span class="mt-5 block break-words font-bebas text-5xl leading-tight text-ink sm:text-6xl">{{ currentQuestion.frontWord }}</span>
              <span class="mt-5 text-xs font-semibold text-ink-muted">Pilih O jika baku, X jika tidak baku</span>
            </article>
            <article
              class="flip-face flip-back relative overflow-hidden rounded-2xl border-2 border-ink p-6 text-center manga-shadow sm:p-10"
              :class="answerIsCorrect
                ? 'bg-tertiary-fixed text-on-tertiary-fixed'
                : 'bg-error-container text-on-error-container'"
            >
              <div class="relative z-10 flex flex-col items-center">
                <CheckCircle2 v-if="answerIsCorrect" aria-hidden="true" class="h-10 w-10" />
                <X v-else aria-hidden="true" class="h-10 w-10 stroke-[3]" />
                <span class="mt-2 font-bebas text-3xl leading-none tracking-wide">
                  {{ answerIsCorrect ? 'BENAR!' : 'SALAH!' }}
                </span>
                <span class="mt-4 text-[10px] font-bold uppercase tracking-[0.2em] opacity-80">Pasangan kata</span>
                <span class="mt-2 block break-words font-bebas text-4xl leading-tight sm:text-5xl">{{ currentQuestion.reverseWord }}</span>
                <span class="mt-3 text-xs font-semibold">
                Jawaban yang tepat: {{ currentQuestion.isStandard ? 'O · kata baku' : 'X · bukan kata baku' }}
                </span>
              </div>
            </article>
          </div>
        </div>

        <div v-if="!selectedAnswer" class="mt-5 grid grid-cols-2 gap-3">
          <button type="button" class="min-h-14 rounded-lg border-2 border-ink bg-tertiary-fixed px-4 py-3 text-lg font-bold text-on-tertiary-fixed manga-shadow-sm hover:brightness-95" @click="submitAnswer('O')">
            O <span class="ml-1 text-xs font-medium">Baku</span>
          </button>
          <button type="button" class="min-h-14 rounded-lg border-2 border-ink bg-error-container px-4 py-3 text-lg font-bold text-on-error-container manga-shadow-sm hover:brightness-95" @click="submitAnswer('X')">
            X <span class="ml-1 text-xs font-medium">Tidak baku</span>
          </button>
        </div>
        <div v-else class="mt-5">
          <p
            role="status"
            class="text-center text-sm font-bold"
            :class="answerIsCorrect ? 'text-emerald-800' : 'text-error'"
          >
            {{ answerIsCorrect ? 'Tepat! Pasangannya ada di balik kartu.' : 'Belum tepat. Pelajari pasangan kata ini.' }}
          </p>
          <button type="button" class="mt-4 inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-lg border-2 border-ink bg-primary px-4 py-3 text-sm font-bold text-on-primary manga-shadow-sm" @click="nextQuestion">
            {{ questionIndex === questions.length - 1 ? 'Selesaikan ronde' : 'Soal berikutnya' }}
            <ArrowRight class="h-4 w-4" />
          </button>
        </div>
        <p v-if="progressError" role="alert" class="mt-3 text-center text-xs text-primary">{{ progressError }}</p>
      </section>

      <section v-else-if="isComplete" class="my-auto rounded-2xl border-2 border-ink bg-surface p-6 text-center manga-shadow sm:p-10">
        <p class="text-[10px] font-bold uppercase tracking-[0.2em] text-primary">RONDE SELESAI</p>
        <h1 class="mt-2 font-bebas text-4xl">Hasil Belajar</h1>
        <p class="mt-4 text-lg font-bold">
          <span class="text-emerald-800">Benar {{ correctCount }}</span>
          <span class="mx-2 text-ink-muted">·</span>
          <span class="text-error">Salah {{ incorrectCount }}</span>
        </p>
        <p class="mt-2 text-sm text-ink-muted">{{ questions.length }} pasangan unik telah ditanyakan tanpa pengulangan.</p>
        <button type="button" class="mt-6 inline-flex min-h-12 items-center justify-center gap-2 rounded-lg border-2 border-ink bg-primary px-5 py-3 text-sm font-bold text-on-primary manga-shadow-sm" @click="startRound">
          <RotateCcw class="h-4 w-4" /> Mulai ronde baru
        </button>
      </section>

      <section v-else-if="group && !questions.length" class="my-auto rounded-xl border-2 border-ink bg-surface p-6 text-center manga-shadow">
        <h1 class="font-bebas text-3xl">Belum ada soal terverifikasi</h1>
        <p class="mt-2 text-sm leading-relaxed text-ink-muted">
          Pasangan dalam kelompok ini belum memiliki bentuk yang klasifikasinya cukup jelas untuk digunakan sebagai kunci jawaban.
        </p>
      </section>
      <section v-else-if="!loading" class="my-auto rounded-xl border-2 border-ink bg-surface p-6 text-center manga-shadow">
        <p role="alert" class="text-sm font-bold">{{ error || 'Kelompok kartu tidak ditemukan.' }}</p>
        <NuxtLink to="/kata-baku" class="mt-4 inline-flex rounded-lg border-2 border-ink bg-primary px-4 py-2 text-xs font-bold text-on-primary">Pilih kelompok</NuxtLink>
      </section>
    </div>
  </main>
</template>

<style scoped>
.flip-scene {
  perspective: 1100px;
}

.flip-inner {
  position: relative;
  min-height: 18rem;
  transform-style: preserve-3d;
  transition: transform 620ms cubic-bezier(.2, .75, .2, 1);
}

.flip-inner.is-flipped {
  transform: rotateY(180deg);
}

.flip-face {
  position: absolute;
  inset: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  backface-visibility: hidden;
  -webkit-backface-visibility: hidden;
}

.flip-back {
  transform: rotateY(180deg);
}

@media (prefers-reduced-motion: reduce) {
  .flip-inner {
    transition-duration: 1ms;
  }
}
</style>
