<script setup>
import { computed, ref } from 'vue'
import {
  ArrowLeft,
  ArrowRight,
  BookOpen,
  CheckCircle2,
  FileSpreadsheet,
  LoaderCircle,
  Pencil,
  Plus,
  RotateCw,
  Search,
  Sparkles,
  Trash2,
  Upload,
  X,
} from '@lucide/vue'
import { useKataBakuLibrary } from '~/composables/useKataBakuLibrary.js'
import { getKataBakuProgressSummary } from '~/utils/kataBaku.js'
import {
  getKataBakuCsvRowState,
  kataBakuCsvCandidate,
  KATA_BAKU_CSV_LIMITS,
  parseKataBakuCsv,
  splitKataBakuForms,
} from '~/utils/kataBakuCsv.js'

const { groups, pairs, loading, error: libraryError, reload } = useKataBakuLibrary()
const panel = ref('')
const progressFilter = ref('all')
const editorMode = ref('create')
const form = ref({})
const formError = ref('')
const savingForm = ref(false)
const pendingArchive = ref(null)
const archiveError = ref('')
const archiving = ref(false)

const progress = computed(() => getKataBakuProgressSummary(pairs.value))
const reviewCount = computed(() => pairs.value.filter(pair =>
  pair.wordForms.some(word => word.classification === 'needs_review'),
).length)
const progressFilters = computed(() => [
  { id: 'all', label: 'Semua', count: progress.value.total },
  { id: 'mastered', label: 'Sudah Hafal', count: progress.value.mastered },
  { id: 'unmastered', label: 'Belum Hafal', count: progress.value.unmastered },
])
const progressPairs = computed(() => pairs.value.filter(pair => {
  if (progressFilter.value === 'mastered') return pair.progress?.masteryStatus === 'mastered'
  if (progressFilter.value === 'unmastered') return pair.progress?.masteryStatus !== 'mastered'
  return true
}))

function openEditor(pair) {
  editorMode.value = pair ? 'edit' : 'create'
  form.value = pair
    ? {
        pairId: pair.pairId,
        standardWord: pair.standardWord,
        nonstandardWords: pair.wordForms.map(item => item.word).join(' / '),
        wordForms: pair.wordForms,
        definition: pair.definition || '',
        exampleUsage: pair.exampleUsage || '',
        kbbiReference: pair.kbbiReference || '',
        reviewNote: pair.reviewNote || '',
        sourceNote: pair.sourceNote || '',
        reviewStatus: pair.reviewStatus,
      }
    : {
        standardWord: '',
        nonstandardWords: '',
        definition: '',
        exampleUsage: '',
        kbbiReference: '',
        reviewNote: '',
        sourceNote: '',
        reviewStatus: 'review_required',
      }
  formError.value = ''
  panel.value = 'editor'
}

function closePanel() {
  panel.value = ''
  formError.value = ''
}

async function savePair() {
  const existingClassifications = new Map((form.value.wordForms || []).map(item => [item.word.toLocaleLowerCase('id'), item.classification]))
  const wordForms = splitKataBakuForms(form.value.nonstandardWords)
    .map(word => ({
      word,
      classification: existingClassifications.get(word.toLocaleLowerCase('id')) || 'nonstandard',
    }))
  if (!form.value.standardWord?.trim() || !wordForms.length) {
    formError.value = 'Kata baku dan minimal satu kata tidak baku wajib diisi.'
    return
  }
  savingForm.value = true
  formError.value = ''
  try {
    await $fetch(editorMode.value === 'edit' ? `/api/kata-baku/${form.value.pairId}` : '/api/kata-baku', {
      method: editorMode.value === 'edit' ? 'PUT' : 'POST',
      body: {
        standardWord: form.value.standardWord,
        wordForms,
        definition: form.value.definition,
        exampleUsage: form.value.exampleUsage,
        kbbiReference: form.value.kbbiReference,
        reviewNote: form.value.reviewNote,
        sourceNote: form.value.sourceNote,
        reviewStatus: form.value.reviewStatus,
      },
    })
    closePanel()
    await reload()
  } catch (requestError) {
    formError.value = requestError?.data?.statusMessage || 'Pasangan kata gagal disimpan.'
  } finally {
    savingForm.value = false
  }
}

async function archivePair() {
  if (!pendingArchive.value || archiving.value) return
  archiving.value = true
  archiveError.value = ''
  try {
    await $fetch(`/api/kata-baku/${pendingArchive.value.pairId}`, { method: 'DELETE' })
    pendingArchive.value = null
    await reload()
  } catch (requestError) {
    archiveError.value = requestError?.data?.statusMessage || 'Pasangan kata gagal diarsipkan.'
  } finally {
    archiving.value = false
  }
}

const csvRows = ref([])
const csvTotalRows = ref(0)
const csvError = ref('')
const csvBusy = ref(false)
const csvResult = ref(null)
const csvFileInput = ref(null)
const csvStates = computed(() => csvRows.value.map((row, index) =>
  getKataBakuCsvRowState(row, index, csvRows.value, pairs.value),
))
const csvIncludedCount = computed(() => csvRows.value.filter((row, index) =>
  row.include && csvStates.value[index]?.status === 'valid',
).length)

async function parseCsvFile(file) {
  csvError.value = ''
  csvResult.value = null
  csvRows.value = []
  csvTotalRows.value = 0
  if (!file) return
  if (!/\.csv$/i.test(file.name)) {
    csvError.value = 'Pilih file dengan ekstensi .csv.'
    return
  }
  if (file.size > KATA_BAKU_CSV_LIMITS.maxBytes) {
    csvError.value = 'Ukuran file maksimal 2 MB.'
    return
  }
  try {
    const text = new TextDecoder('utf-8', { fatal: true }).decode(await file.arrayBuffer())
    const preview = parseKataBakuCsv(text, pairs.value)
    csvRows.value = preview.rows
    csvTotalRows.value = preview.totalRows
  } catch (parseError) {
    csvError.value = parseError instanceof TypeError
      ? 'File tidak dapat dibaca sebagai UTF-8.'
      : parseError?.message || 'File CSV tidak dapat dibaca.'
  }
}

function onCsvChange(event) {
  void parseCsvFile(event.target.files?.[0])
}

async function importCsvRows() {
  const items = csvRows.value.map((row) => ({
      rowNumber: row.rowNumber,
      include: row.include,
      standardWord: row.standardWord,
      wordForms: kataBakuCsvCandidate(row).wordForms,
      definition: row.definition,
      exampleUsage: row.exampleUsage,
      kbbiReference: row.kbbiReference,
    }))
  if (!items.length || csvBusy.value) return
  csvBusy.value = true
  csvError.value = ''
  try {
    csvResult.value = await $fetch('/api/kata-baku/import', {
      method: 'POST',
      body: { items },
    })
    await reload()
  } catch (requestError) {
    csvError.value = requestError?.data?.statusMessage || 'Impor CSV gagal.'
  } finally {
    csvBusy.value = false
  }
}

const aiInput = ref('')
const aiBusy = ref(false)
const aiError = ref('')
const aiNotice = ref('')
const aiProposals = ref([])
const aiSaving = ref(false)
const approvedAiCount = computed(() => aiProposals.value.filter(item => item.approved).length)

async function generateAiSuggestions() {
  if (!aiInput.value.trim() || aiBusy.value) return
  aiBusy.value = true
  aiError.value = ''
  aiProposals.value = []
  aiNotice.value = ''
  try {
    const response = await $fetch('/api/kata-baku/assist', {
      method: 'POST',
      body: { words: aiInput.value },
    })
    aiProposals.value = response.items.map(item => ({
      ...item,
      nonstandardWord: item.nonstandardWord || '',
      classification: 'needs_review',
      approved: false,
      editing: false,
      saveError: '',
    }))
    aiNotice.value = response.verificationNotice
  } catch (requestError) {
    aiError.value = requestError?.data?.statusMessage || 'Saran AI gagal dibuat.'
  } finally {
    aiBusy.value = false
  }
}

async function saveApprovedAiSuggestions() {
  const approved = aiProposals.value.filter(item => item.approved && item.nonstandardWord.trim())
  if (!approved.length || aiSaving.value) return
  aiSaving.value = true
  let savedAny = false
  for (const proposal of approved) {
    proposal.saveError = ''
    try {
      await $fetch('/api/kata-baku', {
        method: 'POST',
        body: {
          standardWord: proposal.standardWord,
          wordForms: [{ word: proposal.nonstandardWord, classification: proposal.classification }],
          definition: proposal.definition,
          exampleUsage: '',
          kbbiReference: proposal.kbbiReference,
          reviewNote: proposal.explanation,
          sourceNote: proposal.sourceNote,
          reviewStatus: proposal.reviewStatus,
        },
      })
      aiProposals.value = aiProposals.value.filter(item => item.proposalId !== proposal.proposalId)
      savedAny = true
    } catch (requestError) {
      proposal.saveError = requestError?.data?.statusMessage || 'Pasangan belum tersimpan.'
    }
  }
  if (savedAny) await reload()
  aiSaving.value = false
}

function declineAiSuggestion(proposalId) {
  aiProposals.value = aiProposals.value.filter(item => item.proposalId !== proposalId)
}
</script>

<template>
  <div class="mx-auto flex max-w-5xl flex-col gap-5 pb-8">
    <NuxtLink to="/" class="inline-flex min-h-10 w-fit items-center gap-2 rounded-lg border-2 border-ink bg-surface px-3 py-2 text-xs font-bold manga-shadow-sm hover:bg-manga-red-soft">
      <ArrowLeft class="h-4 w-4" /> Kembali
    </NuxtLink>
    <header class="rounded-xl border-2 border-ink bg-surface p-5 manga-shadow">
      <p class="text-[10px] font-bold uppercase tracking-[0.18em] text-primary">ICHIGO / KOSAKATA INDONESIA</p>
      <h1 class="mt-1 font-bebas text-4xl leading-none text-ink sm:text-5xl">KATA BAKU</h1>
      <p class="mt-3 max-w-2xl text-sm leading-relaxed text-ink-muted">
        Kelola pasangan kata, tinjau hafalan, lalu pilih cara belajar atau membaca daftar kata.
      </p>
      <p v-if="reviewCount" class="mt-3 rounded-lg border border-amber-muted/40 bg-amber-muted/10 px-3 py-2 text-xs leading-relaxed text-ink">
        {{ reviewCount }} pasangan memiliki klasifikasi yang perlu ditinjau dan tidak digunakan sebagai kunci jawaban Study Mode.
      </p>
    </header>

    <p v-if="libraryError" role="alert" class="rounded-lg border border-error/30 bg-error-container px-3 py-2 text-sm text-on-error-container">
      {{ libraryError }}
    </p>

    <section aria-label="Data progres hafalan" class="rounded-xl border-2 border-ink bg-surface p-3 manga-shadow-sm">
      <div class="grid grid-cols-4 gap-2 text-center">
        <div class="rounded-lg bg-surface-container-low p-2">
          <span class="block font-condensed text-xl font-bold">{{ progress.total }}</span>
          <span class="text-[9px] font-bold uppercase text-ink-muted sm:text-[10px]">Total</span>
        </div>
        <div class="rounded-lg bg-tertiary-fixed p-2 text-on-tertiary-fixed">
          <span class="block font-condensed text-xl font-bold">{{ progress.mastered }}</span>
          <span class="text-[9px] font-bold uppercase sm:text-[10px]">Hafal</span>
        </div>
        <div class="rounded-lg bg-surface-container-low p-2">
          <span class="block font-condensed text-xl font-bold">{{ progress.unmastered }}</span>
          <span class="text-[9px] font-bold uppercase text-ink-muted sm:text-[10px]">Belum</span>
        </div>
        <div class="rounded-lg bg-manga-red-soft p-2 text-manga-red-dark">
          <span class="block font-condensed text-xl font-bold">{{ progress.percentage }}%</span>
          <span class="text-[9px] font-bold uppercase sm:text-[10px]">Progres</span>
        </div>
      </div>
      <div class="mt-4 flex flex-wrap gap-2" aria-label="Filter progres hafalan">
        <button
          v-for="filter in progressFilters"
          :key="filter.id"
          type="button"
          :aria-pressed="progressFilter === filter.id"
          class="min-h-10 rounded-lg border-2 px-3 py-2 text-xs font-bold transition-colors"
          :class="progressFilter === filter.id ? 'border-ink bg-primary text-on-primary' : 'border-ink/20 bg-paper text-ink hover:bg-manga-red-soft'"
          @click="progressFilter = filter.id"
        >
          {{ filter.label }} ({{ filter.count }})
        </button>
      </div>
      <details class="mt-3 border-t border-ink/10 pt-2">
        <summary class="cursor-pointer py-1 text-xs font-bold text-ink-muted">
          Rincian kata ({{ progressPairs.length }})
        </summary>
        <div v-if="loading" role="status" class="py-4 text-center text-sm text-ink-muted">Memuat progres...</div>
        <div v-else-if="progressPairs.length" class="max-h-72 divide-y divide-ink/10 overflow-y-auto">
          <article v-for="pair in progressPairs" :key="pair.pairId" class="flex flex-wrap items-center justify-between gap-3 py-2">
            <div class="min-w-0 flex-1">
              <p class="font-condensed text-lg font-bold leading-tight">{{ pair.standardWord }}</p>
              <p class="mt-0.5 break-words text-xs text-ink-muted">
                {{ pair.wordForms.map(form => form.word).join(' · ') || 'Pasangan belum diisi' }}
              </p>
            </div>
            <div class="flex items-center gap-2">
              <span
                class="text-[10px] font-bold uppercase"
                :class="pair.progress?.masteryStatus === 'mastered' ? 'text-emerald-800' : 'text-ink-muted'"
              >
                {{ pair.progress?.masteryStatus === 'mastered' ? 'Hafal' : 'Belum' }}
              </span>
              <button type="button" class="rounded p-2 text-ink-muted hover:bg-manga-red-soft hover:text-primary" :aria-label="`Edit ${pair.standardWord}`" @click="openEditor(pair)">
                <Pencil class="h-4 w-4" />
              </button>
              <button type="button" class="rounded p-2 text-ink-muted hover:bg-error-container hover:text-error" :aria-label="`Arsipkan ${pair.standardWord}`" @click="pendingArchive = pair; archiveError = ''">
                <Trash2 class="h-4 w-4" />
              </button>
            </div>
          </article>
        </div>
        <p v-else class="mt-2 rounded-lg bg-surface-container-low px-3 py-3 text-center text-sm text-ink-muted">
          Tidak ada kata untuk filter ini.
        </p>
      </details>
    </section>

    <section aria-label="Kelola dan pelajari kata baku" class="flex flex-wrap gap-2">
      <button type="button" class="inline-flex min-h-10 items-center gap-2 rounded-lg border-2 border-ink bg-primary px-3 py-2 text-xs font-bold text-on-primary manga-shadow-sm" @click="openEditor()">
        <Plus class="h-4 w-4" /> Tambah Kata
      </button>
      <button type="button" class="inline-flex min-h-10 items-center gap-2 rounded-lg border-2 border-ink bg-surface px-3 py-2 text-xs font-bold manga-shadow-sm hover:bg-manga-red-soft" @click="panel = panel === 'csv' ? '' : 'csv'; csvError = ''">
        <Upload class="h-4 w-4 text-primary" /> Import CSV
      </button>
      <button type="button" class="inline-flex min-h-10 items-center gap-2 rounded-lg border-2 border-ink bg-surface px-3 py-2 text-xs font-bold manga-shadow-sm hover:bg-manga-red-soft" @click="panel = panel === 'ai' ? '' : 'ai'; aiError = ''">
        <Sparkles class="h-4 w-4 text-primary" /> Bantu AI
      </button>
      <NuxtLink to="/kata-baku/daftar" class="inline-flex min-h-10 items-center gap-2 rounded-lg border-2 border-ink bg-surface px-3 py-2 text-xs font-bold manga-shadow-sm hover:bg-manga-red-soft">
        <Search class="h-4 w-4 text-primary" /> Daftar Kata
      </NuxtLink>
    </section>

    <section v-if="panel === 'editor'" class="rounded-xl border-2 border-ink bg-surface p-4 manga-shadow-sm">
      <div class="flex items-center justify-between gap-3">
        <h2 class="font-condensed text-xl font-bold">{{ editorMode === 'edit' ? 'Edit pasangan kata' : 'Tambah pasangan kata' }}</h2>
        <button type="button" aria-label="Tutup form" class="rounded p-2 hover:bg-manga-red-soft" @click="closePanel"><X class="h-4 w-4" /></button>
      </div>
      <form class="mt-3 grid gap-3 sm:grid-cols-2" @submit.prevent="savePair">
        <label class="text-xs font-bold">Kata baku
          <input v-model="form.standardWord" required maxlength="200" class="mt-1 min-h-10 w-full rounded-lg border border-ink/25 bg-paper px-3 text-sm font-normal">
        </label>
        <label class="text-xs font-bold">Kata tidak baku
          <input v-model="form.nonstandardWords" required maxlength="1000" placeholder="Pisahkan variasi dengan /" class="mt-1 min-h-10 w-full rounded-lg border border-ink/25 bg-paper px-3 text-sm font-normal">
        </label>
        <label class="text-xs font-bold sm:col-span-2">Arti / definisi
          <textarea v-model="form.definition" rows="2" maxlength="4000" class="mt-1 w-full rounded-lg border border-ink/25 bg-paper px-3 py-2 text-sm font-normal" />
        </label>
        <label class="text-xs font-bold sm:col-span-2">Contoh penggunaan
          <textarea v-model="form.exampleUsage" rows="2" maxlength="2000" class="mt-1 w-full rounded-lg border border-ink/25 bg-paper px-3 py-2 text-sm font-normal" />
        </label>
        <label class="text-xs font-bold">Referensi KBBI
          <input v-model="form.kbbiReference" type="url" maxlength="1000" placeholder="https://..." class="mt-1 min-h-10 w-full rounded-lg border border-ink/25 bg-paper px-3 text-sm font-normal">
        </label>
        <label class="text-xs font-bold">Status verifikasi
          <select v-model="form.reviewStatus" class="mt-1 min-h-10 w-full rounded-lg border border-ink/25 bg-paper px-3 text-sm font-normal">
            <option value="review_required">Perlu ditinjau</option>
            <option value="verified">Terverifikasi (wajib sertakan referensi)</option>
          </select>
        </label>
        <label class="text-xs font-bold">Catatan penggunaan
          <input v-model="form.reviewNote" maxlength="2000" class="mt-1 min-h-10 w-full rounded-lg border border-ink/25 bg-paper px-3 text-sm font-normal">
        </label>
        <label class="text-xs font-bold">Sumber data
          <input v-model="form.sourceNote" maxlength="1000" class="mt-1 min-h-10 w-full rounded-lg border border-ink/25 bg-paper px-3 text-sm font-normal">
        </label>
        <p v-if="formError" role="alert" class="rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container sm:col-span-2">{{ formError }}</p>
        <div class="flex flex-wrap gap-2 sm:col-span-2">
          <button type="submit" :disabled="savingForm" class="inline-flex min-h-10 items-center gap-2 rounded-lg border-2 border-ink bg-primary px-4 py-2 text-xs font-bold text-on-primary disabled:opacity-50">
            <LoaderCircle v-if="savingForm" class="h-4 w-4 animate-spin" />
            <Plus v-else class="h-4 w-4" />
            {{ savingForm ? 'Menyimpan...' : 'Simpan pasangan' }}
          </button>
          <button type="button" class="min-h-10 rounded-lg border-2 border-ink/20 px-4 py-2 text-xs font-bold" @click="closePanel">Batal</button>
        </div>
      </form>
    </section>

    <section v-if="panel === 'csv'" class="rounded-xl border-2 border-ink bg-surface p-4 manga-shadow-sm">
      <div class="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 class="font-condensed text-xl font-bold">Import pasangan dari CSV</h2>
          <p class="mt-1 text-xs text-ink-muted">Kolom wajib: kata_baku, kata_tidak_baku. Arti, contoh, referensi_kbbi opsional.</p>
        </div>
        <button type="button" aria-label="Tutup import CSV" class="rounded p-2 hover:bg-manga-red-soft" @click="panel = ''"><X class="h-4 w-4" /></button>
      </div>
      <input ref="csvFileInput" type="file" accept=".csv,text/csv" class="mt-3 block w-full text-sm file:mr-3 file:min-h-10 file:rounded-lg file:border-2 file:border-ink file:bg-manga-red-soft file:px-3 file:text-xs file:font-bold" @change="onCsvChange">
      <p v-if="csvError" role="alert" class="mt-3 rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{{ csvError }}</p>
      <p v-if="csvRows.length" class="mt-3 text-xs font-bold text-ink-muted">
        {{ csvIncludedCount }} dari {{ csvTotalRows }} baris siap diimpor. Baris duplikat/invalid dilewati sampai diperbaiki.
      </p>
      <div v-if="csvRows.length" class="mt-3 max-h-[28rem] overflow-auto rounded-lg border border-ink/20">
        <table class="w-full min-w-[900px] border-collapse text-left text-xs">
          <thead class="sticky top-0 bg-manga-red-soft text-manga-red-dark">
            <tr>
              <th class="p-2">Pilih</th><th class="p-2">Kata baku</th><th class="p-2">Kata tidak baku</th><th class="p-2">Arti</th><th class="p-2">Contoh</th><th class="p-2">Referensi KBBI</th><th class="p-2">Status</th>
            </tr>
          </thead>
          <tbody>
            <tr v-for="(row, index) in csvRows" :key="row.rowNumber" class="border-t border-ink/10 align-top">
              <td class="p-2"><input v-model="row.include" type="checkbox" :disabled="csvStates[index]?.status !== 'valid'" :aria-label="`Sertakan baris ${row.rowNumber}`"></td>
              <td class="p-2"><input v-model="row.standardWord" maxlength="200" class="w-32 rounded border border-ink/20 bg-paper px-2 py-1"></td>
              <td class="p-2"><input v-model="row.nonstandardWords" maxlength="1000" class="w-36 rounded border border-ink/20 bg-paper px-2 py-1"></td>
              <td class="p-2"><input v-model="row.definition" maxlength="4000" class="w-40 rounded border border-ink/20 bg-paper px-2 py-1"></td>
              <td class="p-2"><input v-model="row.exampleUsage" maxlength="2000" class="w-40 rounded border border-ink/20 bg-paper px-2 py-1"></td>
              <td class="p-2"><input v-model="row.kbbiReference" maxlength="1000" class="w-40 rounded border border-ink/20 bg-paper px-2 py-1"></td>
              <td class="max-w-48 p-2" :class="csvStates[index]?.status === 'valid' ? 'text-emerald-800' : 'text-error'">
                {{ csvStates[index]?.status === 'valid' ? 'Siap' : csvStates[index]?.status === 'duplicate' ? 'Duplikat' : 'Invalid' }}
                <span v-if="csvStates[index]?.reason" class="mt-1 block text-[10px]">{{ csvStates[index].reason }}</span>
              </td>
            </tr>
          </tbody>
        </table>
      </div>
      <div v-if="csvResult" role="status" class="mt-3 rounded-lg bg-surface-container-low p-3 text-sm">
        <p class="font-bold">Impor selesai: {{ csvResult.totalProcessed }} diproses · {{ csvResult.imported }} berhasil · {{ csvResult.skippedDuplicates }} duplikat · {{ csvResult.skippedExcluded }} dikecualikan · {{ csvResult.invalidRows }} invalid · {{ csvResult.needsReview }} perlu verifikasi.</p>
        <p v-for="item in csvResult.errors" :key="`${item.rowNumber}-${item.status}`" class="mt-1 text-xs text-ink-muted">Baris {{ item.rowNumber }}: {{ item.reason }}</p>
      </div>
      <button type="button" :disabled="!csvIncludedCount || csvBusy" class="mt-3 inline-flex min-h-10 items-center gap-2 rounded-lg border-2 border-ink bg-primary px-4 py-2 text-xs font-bold text-on-primary disabled:opacity-50" @click="importCsvRows">
        <LoaderCircle v-if="csvBusy" class="h-4 w-4 animate-spin" />
        <FileSpreadsheet v-else class="h-4 w-4" />
        {{ csvBusy ? 'Mengimpor...' : `Impor ${csvIncludedCount} baris` }}
      </button>
    </section>

    <section v-if="panel === 'ai'" class="rounded-xl border-2 border-ink bg-surface p-4 manga-shadow-sm">
      <div class="flex items-start justify-between gap-3">
        <div>
          <h2 class="font-condensed text-xl font-bold">Bantu AI — Cari Pasangan Kata</h2>
          <p class="mt-1 text-xs leading-relaxed text-ink-muted">Masukkan satu kata per baris. Saran AI hanya menjadi draf dan perlu diperiksa sebelum dipublikasikan.</p>
        </div>
        <button type="button" aria-label="Tutup bantuan AI" class="rounded p-2 hover:bg-manga-red-soft" @click="panel = ''"><X class="h-4 w-4" /></button>
      </div>
      <textarea v-model="aiInput" rows="3" maxlength="5000" placeholder="Contoh: aktifitas&#10;resiko" class="mt-3 w-full rounded-lg border border-ink/25 bg-paper px-3 py-2 text-sm" />
      <div class="mt-2 flex flex-wrap items-center gap-3">
        <button type="button" :disabled="aiBusy || !aiInput.trim()" class="inline-flex min-h-10 items-center gap-2 rounded-lg border-2 border-ink bg-primary px-4 py-2 text-xs font-bold text-on-primary disabled:opacity-50" @click="generateAiSuggestions">
          <LoaderCircle v-if="aiBusy" class="h-4 w-4 animate-spin" />
          <Sparkles v-else class="h-4 w-4" />
          {{ aiBusy ? 'Menganalisis...' : 'Cari pasangan' }}
        </button>
        <p v-if="aiNotice" class="text-xs text-amber-900">{{ aiNotice }}</p>
      </div>
      <p v-if="aiError" role="alert" class="mt-3 rounded-lg bg-error-container px-3 py-2 text-sm text-on-error-container">{{ aiError }}</p>
      <div v-if="aiProposals.length" class="mt-4 divide-y divide-ink/10">
        <article v-for="proposal in aiProposals" :key="proposal.proposalId" class="py-4">
          <div class="flex flex-wrap items-center justify-between gap-2">
            <label class="inline-flex items-center gap-2 text-xs font-bold">
              <input v-model="proposal.approved" type="checkbox" :disabled="!proposal.nonstandardWord.trim()">
              Setujui untuk disimpan
            </label>
            <span class="text-[10px] font-bold uppercase text-amber-900">
              {{ proposal.unresolved || !proposal.nonstandardWord ? 'Belum ada pasangan pasti' : 'Belum diverifikasi' }} · confidence {{ proposal.confidence }}
            </span>
          </div>
          <div class="mt-3 grid gap-2 sm:grid-cols-2">
            <label class="text-[10px] font-bold uppercase text-ink-muted">Kata baku
              <input v-model="proposal.standardWord" :disabled="!proposal.editing" class="mt-1 min-h-9 w-full rounded border border-ink/20 bg-paper px-2 text-sm font-normal normal-case">
            </label>
            <label class="text-[10px] font-bold uppercase text-ink-muted">Calon kata tidak baku
              <input v-model="proposal.nonstandardWord" :disabled="!proposal.editing" class="mt-1 min-h-9 w-full rounded border border-ink/20 bg-paper px-2 text-sm font-normal normal-case">
            </label>
            <label class="text-[10px] font-bold uppercase text-ink-muted sm:col-span-2">Arti (saran AI, bukan kutipan KBBI)
              <textarea v-model="proposal.definition" :disabled="!proposal.editing" rows="2" class="mt-1 w-full rounded border border-ink/20 bg-paper px-2 py-1 text-sm font-normal normal-case" />
            </label>
            <label class="text-[10px] font-bold uppercase text-ink-muted sm:col-span-2">Catatan konteks
              <textarea v-model="proposal.explanation" :disabled="!proposal.editing" rows="2" class="mt-1 w-full rounded border border-ink/20 bg-paper px-2 py-1 text-sm font-normal normal-case" />
            </label>
            <label class="text-[10px] font-bold uppercase text-ink-muted">Klasifikasi pasangan
              <select v-model="proposal.classification" :disabled="!proposal.editing" class="mt-1 min-h-9 w-full rounded border border-ink/20 bg-paper px-2 text-xs font-normal normal-case">
                <option value="needs_review">Perlu verifikasi</option>
                <option value="nonstandard">Tidak baku (sudah diperiksa)</option>
              </select>
            </label>
            <label class="text-[10px] font-bold uppercase text-ink-muted">Referensi KBBI
              <input v-model="proposal.kbbiReference" :disabled="!proposal.editing" type="url" placeholder="Isi setelah memeriksa sumber" class="mt-1 min-h-9 w-full rounded border border-ink/20 bg-paper px-2 text-xs font-normal normal-case">
            </label>
            <p class="text-[10px] leading-relaxed text-ink-muted sm:col-span-2">{{ proposal.sourceNote }}</p>
          </div>
          <p v-if="proposal.saveError" role="alert" class="mt-2 text-xs text-error">{{ proposal.saveError }}</p>
          <div class="mt-3 flex flex-wrap gap-2">
            <button type="button" class="inline-flex min-h-9 items-center gap-1 rounded-lg border-2 border-ink bg-manga-red-soft px-3 text-xs font-bold" @click="proposal.editing = !proposal.editing; proposal.approved = false">
              <Pencil class="h-3.5 w-3.5" /> {{ proposal.editing ? 'Selesai revisi' : 'Revisi' }}
            </button>
            <button type="button" class="inline-flex min-h-9 items-center gap-1 rounded-lg border-2 border-ink bg-surface px-3 text-xs font-bold" @click="declineAiSuggestion(proposal.proposalId)">
              <X class="h-3.5 w-3.5" /> Tolak
            </button>
          </div>
        </article>
        <button type="button" :disabled="!approvedAiCount || aiSaving" class="mt-3 inline-flex min-h-10 items-center gap-2 rounded-lg border-2 border-ink bg-primary px-4 py-2 text-xs font-bold text-on-primary disabled:opacity-50" @click="saveApprovedAiSuggestions">
          <LoaderCircle v-if="aiSaving" class="h-4 w-4 animate-spin" />
          <CheckCircle2 v-else class="h-4 w-4" />
          {{ aiSaving ? 'Menyimpan...' : `Simpan terpilih (${approvedAiCount})` }}
        </button>
      </div>
    </section>

    <section aria-labelledby="groups-heading">
      <div class="mb-3 flex flex-wrap items-end justify-between gap-2">
        <div>
          <p class="text-[10px] font-bold uppercase tracking-[0.18em] text-primary">BELAJAR</p>
          <h2 id="groups-heading" class="font-condensed text-2xl font-bold">Kartu kata</h2>
        </div>
        <NuxtLink to="/kata-baku/daftar" class="inline-flex items-center gap-1 text-xs font-bold text-primary hover:underline">
          Buka Daftar Kata <ArrowRight class="h-3.5 w-3.5" />
        </NuxtLink>
      </div>
      <div v-if="loading" role="status" class="rounded-xl border-2 border-ink bg-surface p-5 text-sm text-ink-muted manga-shadow-sm">
        Memuat kelompok kartu...
      </div>
      <div v-else-if="groups.length" class="grid gap-4 sm:grid-cols-2">
        <article v-for="group in groups" :key="group.number" class="relative mt-2 rounded-xl border-2 border-ink bg-surface p-4 manga-shadow-sm">
          <span aria-hidden="true" class="absolute -top-2 left-5 h-3 w-20 rounded-t border-2 border-b-0 border-ink bg-primary" />
          <div class="flex items-start justify-between gap-3">
            <div class="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border-2 border-ink bg-manga-red-soft text-primary">
              <BookOpen class="h-5 w-5" />
            </div>
            <span class="rounded-md border border-ink/20 bg-surface-container-low px-2 py-1 text-[10px] font-bold text-ink-muted">{{ group.pairs.length }} pasangan</span>
          </div>
          <h3 class="mt-4 font-condensed text-2xl font-bold text-ink">Kartu Bahasa Baku {{ group.number }}</h3>
          <p class="mt-1 text-xs text-ink-muted">Flash Card untuk menandai hafalan atau Study Mode untuk latihan O/X.</p>
          <div class="mt-4 grid gap-2 border-t border-ink/15 pt-3 sm:grid-cols-2">
            <NuxtLink :to="`/kata-baku/kartu/${group.number}`" class="inline-flex min-h-11 items-center justify-between gap-2 rounded-lg border-2 border-ink bg-surface-container px-3 py-2 text-xs font-bold text-ink hover:bg-manga-red-soft">
              Flash Card <RotateCw class="h-4 w-4 text-primary" />
            </NuxtLink>
            <NuxtLink :to="`/kata-baku/belajar/${group.number}`" class="inline-flex min-h-11 items-center justify-between gap-2 rounded-lg border-2 border-ink bg-primary px-3 py-2 text-xs font-bold text-on-primary hover:brightness-105">
              Study Mode <ArrowRight class="h-4 w-4" />
            </NuxtLink>
          </div>
        </article>
      </div>
      <p v-else class="rounded-xl border border-dashed border-ink/25 bg-surface p-6 text-center text-sm text-ink-muted">Belum ada pasangan kata baku.</p>
    </section>

    <div v-if="pendingArchive" class="fixed inset-0 z-[80] flex items-center justify-center bg-ink/50 p-4" @click.self="pendingArchive = null">
      <section role="alertdialog" aria-modal="true" aria-labelledby="archive-title" class="w-full max-w-md rounded-xl border-2 border-ink bg-surface p-5 manga-shadow">
        <h2 id="archive-title" class="font-condensed text-xl font-bold">Arsipkan pasangan ini?</h2>
        <p class="mt-2 text-sm leading-relaxed text-ink-muted">
          “{{ pendingArchive.standardWord }}” akan disembunyikan dari Daftar Kata, Flash Card, Study Mode, dan sesi mendatang. Progres historis tetap disimpan.
        </p>
        <p v-if="archiveError" role="alert" class="mt-3 text-xs text-error">{{ archiveError }}</p>
        <div class="mt-4 flex justify-end gap-2">
          <button type="button" class="min-h-10 rounded-lg border-2 border-ink/20 px-3 text-xs font-bold" @click="pendingArchive = null">Batal</button>
          <button type="button" :disabled="archiving" class="min-h-10 rounded-lg border-2 border-ink bg-error-container px-3 text-xs font-bold text-on-error-container disabled:opacity-50" @click="archivePair">
            {{ archiving ? 'Mengarsipkan...' : 'Arsipkan' }}
          </button>
        </div>
      </section>
    </div>
  </div>
</template>
