<script setup lang="ts">
import { ArrowLeft, CheckCircle2, XCircle } from '@lucide/vue'
import StreakIndicator from '~/components/fundamental/StreakIndicator.vue'
import { formatFundamentalAnswer } from '~/utils/fundamentalMath'

interface AnswerDetail {
  questionId: string
  index: number
  categoryKey: string
  category: string
  prompt: string
  userAnswer: string
  correctAnswer: string
  answerType?: 'integer' | 'decimal' | 'fraction'
  status: 'correct' | 'incorrect' | 'unanswered'
  explanation: string
}

interface ResultData {
  resultId: string
  date: string
  mode: 'flexible' | 'challenge'
  durationSeconds: number
  correctCount: number
  incorrectCount: number
  unansweredCount: number
  accuracy: number
  completionStatus: 'completed' | 'expired'
  answerDetails: AnswerDetail[]
}

definePageMeta({ layout: 'default' })

const route = useRoute()
const result = ref<ResultData | null>(null)
const loadError = ref('')
const selected = ref<AnswerDetail | null>(null)
const heatmapRows = computed(() => result.value
  ? Array.from({ length: 5 }, (_, row) => result.value!.answerDetails.slice(row * 10, row * 10 + 10))
  : [])

onMounted(async () => {
  try {
    result.value = await $fetch<ResultData>(`/api/fundamental/results/${route.params.id}`)
    selected.value = result.value.answerDetails[0] ?? null
  } catch (error) {
    loadError.value = error instanceof Error ? error.message : 'Hasil Fundamental Daily tidak dapat dimuat.'
  }
})

const dateLabel = computed(() => result.value
  ? new Intl.DateTimeFormat('id-ID', { dateStyle: 'full', timeZone: 'Asia/Jakarta' })
      .format(new Date(`${result.value.date}T12:00:00+07:00`))
  : '')

function formatDuration(seconds: number) {
  const minutes = Math.floor(seconds / 60)
  const remaining = seconds % 60
  return minutes ? `${minutes} menit ${remaining} detik` : `${remaining} detik`
}

function statusLabel(status: AnswerDetail['status']) {
  return status === 'correct' ? 'Benar' : status === 'incorrect' ? 'Salah' : 'Kosong'
}
</script>

<template>
  <main class="min-h-screen bg-paper px-4 pb-10 pt-[max(1.25rem,env(safe-area-inset-top))] text-ink">
    <div class="mx-auto max-w-4xl">
      <header class="flex items-center justify-between border-b-2 border-ink pb-4">
        <NuxtLink to="/fundamental" class="inline-flex min-h-11 items-center gap-2 rounded-lg px-2 text-sm font-bold hover:bg-surface-container focus-visible:outline-2 focus-visible:outline-primary">
          <ArrowLeft class="h-4 w-4" aria-hidden="true" /> Fundamental Daily
        </NuxtLink>
        <div class="flex items-center gap-2">
          <StreakIndicator compact />
          <NuxtLink to="/fundamental/history" class="min-h-11 px-2 py-3 text-sm font-bold text-primary hover:underline">Riwayat</NuxtLink>
        </div>
      </header>

      <p v-if="loadError" class="mt-8 border-2 border-error bg-error-container p-4 text-sm text-error" role="alert">{{ loadError }}</p>
      <p v-else-if="!result" class="mt-8 text-sm text-ink-muted" role="status">Memuat hasil...</p>
      <template v-else>
        <section class="pt-7">
          <p class="text-xs font-bold uppercase tracking-[0.15em] text-primary">{{ dateLabel }}</p>
          <div class="mt-1 flex flex-wrap items-end justify-between gap-3">
            <h1 class="font-bebas text-5xl uppercase leading-none">Hasil Latihan</h1>
            <span class="border-2 border-ink bg-surface px-3 py-1 text-xs font-bold uppercase">{{ result.mode === 'flexible' ? 'Fleksibel' : 'Tantang Dirimu' }}{{ result.completionStatus === 'expired' ? ' · Waktu Habis' : '' }}</span>
          </div>
          <p class="mt-2 text-sm text-ink-muted">Durasi pengerjaan: {{ formatDuration(result.durationSeconds) }}</p>
        </section>

        <section class="mt-6 grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Ringkasan hasil">
          <div class="border-2 border-ink bg-surface p-3">
            <p class="text-[10px] font-bold uppercase tracking-wide text-ink-muted">Skor</p>
            <p class="mt-1 font-bebas text-3xl leading-none">{{ result.correctCount }}<span class="text-base text-ink-muted">/50</span></p>
          </div>
          <div class="border-2 border-ink bg-surface p-3">
            <p class="text-[10px] font-bold uppercase tracking-wide text-ink-muted">Akurasi</p>
            <p class="mt-1 font-bebas text-3xl leading-none">{{ result.accuracy }}%</p>
          </div>
          <div class="border-2 border-ink bg-tertiary-fixed/60 p-3">
            <p class="text-[10px] font-bold uppercase tracking-wide text-on-tertiary-fixed">Benar</p>
            <p class="mt-1 font-bebas text-3xl leading-none text-on-tertiary-fixed">{{ result.correctCount }}</p>
          </div>
          <div class="border-2 border-ink bg-error-container/70 p-3">
            <p class="text-[10px] font-bold uppercase tracking-wide text-error">Salah · Kosong</p>
            <p class="mt-1 font-bebas text-3xl leading-none text-error">{{ result.incorrectCount }} · {{ result.unansweredCount }}</p>
          </div>
        </section>

        <section class="mt-8" aria-labelledby="heatmap-title">
          <div class="flex flex-wrap items-end justify-between gap-2">
            <div>
              <h2 id="heatmap-title" class="font-condensed text-2xl font-bold uppercase">Peta Jawaban</h2>
              <p class="mt-0.5 text-xs text-ink-muted">Pilih nomor soal untuk melihat rincian.</p>
            </div>
            <div class="flex gap-3 text-[11px] font-semibold">
              <span class="inline-flex items-center gap-1"><span class="h-3 w-3 border border-ink/30 bg-[#b8dfc0]" /> Benar</span>
              <span class="inline-flex items-center gap-1"><span class="h-3 w-3 border border-ink/30 bg-[#f0b8b5]" /> Salah / kosong</span>
            </div>
          </div>
          <div class="mt-3 grid grid-cols-10 gap-1.5 sm:gap-2" role="group" aria-label="Heatmap 50 soal, 10 kolom dan 5 baris">
            <template v-for="row in heatmapRows" :key="row[0]?.index">
              <button
                v-for="item in row"
                :key="item.questionId"
                type="button"
                class="aspect-square min-w-0 border border-ink/60 text-[10px] font-bold tabular-nums transition-transform hover:-translate-y-0.5 focus-visible:z-10 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary sm:text-xs"
                :class="[
                  item.status === 'correct' ? 'bg-[#b8dfc0] text-[#173c21]' : 'bg-[#f0b8b5] text-[#5b1116]',
                  selected?.questionId === item.questionId ? 'ring-2 ring-ink ring-offset-1' : '',
                ]"
                :title="`Soal ${item.index}: ${statusLabel(item.status)}`"
                :aria-label="`Soal ${item.index}, ${item.category}, ${statusLabel(item.status)}`"
                :aria-pressed="selected?.questionId === item.questionId"
                @click="selected = item"
              >
                {{ item.index }}
              </button>
            </template>
          </div>
        </section>

        <section v-if="selected" class="mt-5 border-2 border-ink bg-surface p-4 manga-shadow-sm" aria-live="polite">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p class="text-[10px] font-bold uppercase tracking-wide text-ink-muted">{{ selected.category }}</p>
              <h3 class="font-condensed text-lg font-bold">Soal {{ selected.index }}</h3>
            </div>
            <span class="inline-flex items-center gap-1 border border-ink/25 px-2 py-1 text-xs font-bold" :class="selected.status === 'correct' ? 'bg-tertiary-fixed/60 text-on-tertiary-fixed' : 'bg-error-container/70 text-error'">
              <CheckCircle2 v-if="selected.status === 'correct'" class="h-4 w-4" aria-hidden="true" />
              <XCircle v-else class="h-4 w-4" aria-hidden="true" />
              {{ statusLabel(selected.status) }}
            </span>
          </div>
          <div class="mt-3 text-sm font-semibold leading-relaxed"><MathText :value="selected.prompt" /></div>
          <dl class="mt-3 grid gap-2 text-sm sm:grid-cols-2">
            <div><dt class="text-xs font-bold uppercase text-ink-muted">Jawabanmu</dt><dd class="mt-0.5 font-semibold"><MathText v-if="selected.userAnswer" :value="formatFundamentalAnswer(selected.userAnswer, selected.answerType)" /><span v-else>— (kosong)</span></dd></div>
            <div><dt class="text-xs font-bold uppercase text-ink-muted">Jawaban benar</dt><dd class="mt-0.5 font-semibold"><MathText :value="formatFundamentalAnswer(selected.correctAnswer, selected.answerType)" /></dd></div>
          </dl>
          <div class="mt-3 border-t border-ink/15 pt-3 text-sm leading-relaxed text-ink-muted"><strong class="text-ink">Pembahasan:</strong> <MathText :value="selected.explanation" /></div>
        </section>
      </template>
    </div>
  </main>
</template>
