<script setup>
import { computed, ref } from 'vue'
import { ArrowLeft, ArrowRight } from '@lucide/vue'
import { useKataBakuLibrary } from '~/composables/useKataBakuLibrary.js'

definePageMeta({ layout: false })

const route = useRoute()
const { groups, loading, error } = useKataBakuLibrary()
const groupNumber = computed(() => Number(route.params.group))
const group = computed(() => groups.value.find(item => item.number === groupNumber.value))
const index = ref(0)
const isFlipped = ref(false)
const progressError = ref('')
const savingMastery = ref(false)
const completedPairIds = new Set()
const activePair = computed(() => group.value?.pairs[index.value] || null)
const isMastered = computed(() => activePair.value?.progress?.masteryStatus === 'mastered')
const groupMastery = computed(() => ({
  mastered: group.value?.pairs.filter(pair => pair.progress?.masteryStatus === 'mastered').length || 0,
  total: group.value?.pairs.length || 0,
}))

function classificationLabel(classification) {
  if (classification === 'standard_variant') return 'Varian baku'
  if (classification === 'needs_review') return 'Perlu verifikasi'
  return 'Bentuk tidak baku'
}

function flipCard() {
  if (!activePair.value) return
  isFlipped.value = !isFlipped.value
  if (isFlipped.value) void recordCardCompletion(activePair.value.pairId)
}

async function recordCardCompletion(pairId) {
  if (completedPairIds.has(pairId)) return
  completedPairIds.add(pairId)
  progressError.value = ''
  try {
    await $fetch('/api/kata-baku/progress', {
      method: 'POST',
      body: { pairId, activity: 'flashcard_completed' },
    })
    const pair = group.value?.pairs.find(item => item.pairId === pairId)
    if (pair) {
      pair.progress = {
        ...pair.progress,
        flashcardsCompleted: (pair.progress?.flashcardsCompleted || 0) + 1,
      }
    }
  } catch (requestError) {
    completedPairIds.delete(pairId)
    progressError.value = requestError?.data?.statusMessage || 'Progress kartu gagal disimpan.'
  }
}

async function toggleMastery() {
  if (!activePair.value || savingMastery.value) return
  savingMastery.value = true
  progressError.value = ''
  const pair = activePair.value
  const mastered = !isMastered.value
  try {
    const progress = await $fetch('/api/kata-baku/progress', {
      method: 'POST',
      body: { pairId: pair.pairId, activity: 'mastery_set', mastered },
    })
    pair.progress = {
      ...pair.progress,
      masteryStatus: progress.masteryStatus,
      flashcardsCompleted: progress.flashcardsCompleted,
      studyAttempts: progress.studyAttempts,
      correctAnswers: progress.correctAnswers,
      incorrectAnswers: progress.incorrectAnswers,
    }
  } catch (requestError) {
    progressError.value = requestError?.data?.statusMessage || 'Status hafalan gagal disimpan.'
  } finally {
    savingMastery.value = false
  }
}

function navigateCard(direction) {
  const nextIndex = index.value + direction
  if (!group.value || nextIndex < 0 || nextIndex >= group.value.pairs.length) return
  isFlipped.value = false
  index.value = nextIndex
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
        Memuat kartu...
      </div>
      <section v-else-if="group && activePair" class="py-4">
        <div class="mb-3">
          <div class="mb-1.5 flex items-center justify-between gap-3 text-xs font-bold">
            <span class="text-ink-muted">{{ groupMastery.mastered }} / {{ groupMastery.total }} hafal</span>
            <span class="font-mono text-ink">{{ String(index + 1).padStart(2, '0') }} / {{ String(group.pairs.length).padStart(2, '0') }}</span>
          </div>
          <div class="h-1.5 overflow-hidden rounded-full bg-ink/10">
            <div
              class="h-full rounded-full bg-tertiary transition-[width] duration-300 motion-reduce:transition-none"
              :style="{ width: `${groupMastery.total ? groupMastery.mastered / groupMastery.total * 100 : 0}%` }"
            />
          </div>
        </div>

        <button
          type="button"
          class="flip-scene block w-full text-left focus-visible:outline focus-visible:outline-4 focus-visible:outline-offset-4 focus-visible:outline-primary"
          :aria-label="isFlipped ? `Bentuk kata: ${activePair.wordForms.map(form => form.word).join(', ')}` : `Kata baku: ${activePair.standardWord}`"
          :aria-pressed="isFlipped"
          @click="flipCard"
        >
          <div :key="activePair.pairId" :class="['flip-inner', { 'is-flipped': isFlipped }]">
            <div class="flip-face rounded-2xl border-2 border-ink bg-surface p-6 text-center manga-shadow sm:p-10">
              <span class="text-[10px] font-bold uppercase tracking-[0.2em] text-primary">Kata baku</span>
              <span class="mt-5 block break-words font-bebas text-5xl leading-tight text-ink sm:text-6xl">{{ activePair.standardWord }}</span>
            </div>
            <div class="flip-face flip-back rounded-2xl border-2 border-ink bg-manga-red-soft p-6 text-center manga-shadow sm:p-10">
              <span class="text-[10px] font-bold uppercase tracking-[0.2em] text-primary">Bentuk terkait</span>
              <span class="mt-4 flex flex-col items-center gap-3">
                <span v-for="form in activePair.wordForms" :key="form.word" class="flex flex-col items-center">
                  <span class="block break-words font-condensed text-3xl font-bold text-ink">{{ form.word }}</span>
                  <span class="mt-1 text-[9px] font-bold uppercase tracking-wide text-ink-muted">{{ classificationLabel(form.classification) }}</span>
                </span>
              </span>
            </div>
          </div>
        </button>

        <nav aria-label="Navigasi dan status kartu" class="mt-3 grid grid-cols-[2.75rem_minmax(0,1fr)_2.75rem] items-center gap-2">
          <button
            type="button"
            :disabled="index === 0"
            aria-label="Kartu sebelumnya"
            class="inline-flex h-11 w-11 items-center justify-center rounded-lg border-2 border-ink bg-surface manga-shadow-sm disabled:cursor-not-allowed disabled:opacity-40"
            @click="navigateCard(-1)"
          >
            <ArrowLeft class="h-5 w-5" />
          </button>
          <button
            type="button"
            :disabled="savingMastery"
            :aria-pressed="isMastered"
            class="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border-2 border-ink px-2 py-2 text-xs font-bold manga-shadow-sm transition-colors disabled:cursor-wait disabled:opacity-60 sm:text-sm"
            :class="isMastered
              ? 'bg-tertiary-fixed text-on-tertiary-fixed hover:brightness-95'
              : 'bg-surface hover:bg-manga-red-soft'"
            @click="toggleMastery"
          >
            {{ savingMastery ? 'Menyimpan...' : isMastered ? 'Belum Hafal' : 'Sudah Hafal' }}
          </button>
          <button
            type="button"
            :disabled="index === group.pairs.length - 1"
            aria-label="Kartu berikutnya"
            class="inline-flex h-11 w-11 items-center justify-center rounded-lg border-2 border-ink bg-primary text-on-primary manga-shadow-sm disabled:cursor-not-allowed disabled:opacity-40"
            @click="navigateCard(1)"
          >
            <ArrowRight class="h-5 w-5" />
          </button>
        </nav>
        <p v-if="activePair.reviewNote" class="mt-4 rounded-lg border border-amber-muted/40 bg-amber-muted/10 p-3 text-xs leading-relaxed">
          {{ activePair.reviewNote }}
        </p>
        <p v-if="activePair.definition" class="mt-3 text-sm leading-relaxed text-ink-muted">{{ activePair.definition }}</p>
        <p v-if="activePair.exampleUsage" class="mt-2 text-sm italic text-ink-muted">{{ activePair.exampleUsage }}</p>
        <a v-if="activePair.kbbiReference" :href="activePair.kbbiReference" target="_blank" rel="noopener noreferrer" class="mt-3 inline-block text-xs font-bold text-primary underline">
          Referensi KBBI
        </a>
        <p v-if="progressError" role="alert" class="mt-3 text-center text-xs text-primary">{{ progressError }}</p>
      </section>
      <section v-else class="my-auto rounded-xl border-2 border-ink bg-surface p-6 text-center manga-shadow">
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
