<script setup>
import { computed, ref } from 'vue'
import {
  AlertTriangle,
  Check,
  CircleCheck,
  Download,
  FileSpreadsheet,
  RefreshCw,
  Trash2,
  Upload,
  X,
} from '@lucide/vue'
import { parseVocabularyCsv, VOCABULARY_IMPORT_CONFIG } from '~/utils/vocabularyCsv.js'
import { createRequestId } from '~/utils/requestId.js'

const emit = defineEmits(['imported'])
const fileInput = ref(null)
const file = ref(null)
const preview = ref(null)
const fileError = ref('')
const loadingFile = ref(false)
const dragging = ref(false)
const modalOpen = ref(false)
const phase = ref('idle')
const isImporting = ref(false)
const confirmedRows = ref(0)
const importResult = ref(null)
const showErrors = ref(false)
const importContext = ref(null)

const maxBytes = VOCABULARY_IMPORT_CONFIG.MAX_FILE_SIZE_MB * 1024 * 1024
const previewRows = computed(() => preview.value?.valid.slice(0, 20) || [])
const invalidCount = computed(() => preview.value?.errors.length || 0)
const progress = computed(() => {
  const total = preview.value?.valid.length || 0
  if (!total) return 0
  return Math.min(100, Math.floor((confirmedRows.value / total) * 100))
})
const totalBatches = computed(() => Math.ceil(
  (preview.value?.valid.length || 0) / VOCABULARY_IMPORT_CONFIG.BATCH_SIZE,
))
const activeBatch = computed(() => importContext.value
  ? Math.min(importContext.value.nextBatch + 1, totalBatches.value)
  : 0)
const statusMessage = computed(() => ({
  preparing: 'Preparing your data...',
  validating: 'Validating vocabulary...',
  checking: 'Checking the last confirmed batch...',
  importing: 'Importing vocabulary...',
  enriching: 'Enriching English vocabulary with Gemini AI...',
  almost: 'Almost there!',
  'connection-error': 'Connection interrupted. Your confirmed batches are safe.',
  result: 'Import complete.',
}[phase.value] || 'Preparing your data...'))
const currentFileSize = computed(() => {
  if (!file.value) return ''
  if (file.value.size < 1024) return `${file.value.size} B`
  if (file.value.size < 1024 * 1024) return `${(file.value.size / 1024).toFixed(1)} KB`
  return `${(file.value.size / (1024 * 1024)).toFixed(2)} MB`
})
const resultTotals = computed(() => {
  const context = importContext.value
  if (!context) return null
  return {
    total_received: preview.value?.totalRows || 0,
    total_valid: context.backendValid + context.localDuplicateCount,
    total_imported: context.imported,
    total_skipped: context.skipped + context.localDuplicateCount,
    total_failed: context.failed + context.localFailedCount,
    errors: [...(preview.value?.errors || []), ...context.errors]
      .sort((a, b) => Number(a.row_number) - Number(b.row_number)),
    total_failed_validation: [...(preview.value?.errors || []), ...context.errors]
      .filter(item => item.status === 'failed_validation').length,
    total_failed_processing: context.errors
      .filter(item => item.status === 'failed_processing').length,
    enrich_total: context.enrichTotal,
    enrich_completed: context.enrichCompleted,
    enrich_failed: context.pendingEnrichIds.length,
  }
})
const unconfirmedRows = computed(() => Math.max(
  0,
  (preview.value?.valid.length || 0) - confirmedRows.value,
))
const remainingEnrichCount = computed(() => importContext.value?.pendingEnrichIds?.length || 0)

function resetImportState() {
  file.value = null
  preview.value = null
  fileError.value = ''
  phase.value = 'idle'
  confirmedRows.value = 0
  importResult.value = null
  importContext.value = null
  showErrors.value = false
  modalOpen.value = false
  if (fileInput.value) fileInput.value.value = ''
}

async function selectFile(nextFile) {
  if (!nextFile || isImporting.value) return
  resetImportState()
  file.value = nextFile
  if (!/\.csv$/i.test(nextFile.name)) {
    fileError.value = 'Pilih file dengan ekstensi .csv.'
    return
  }
  if (nextFile.size > maxBytes) {
    fileError.value = `Ukuran file maksimal ${VOCABULARY_IMPORT_CONFIG.MAX_FILE_SIZE_MB} MB.`
    return
  }

  loadingFile.value = true
  try {
    const bytes = await nextFile.arrayBuffer()
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    preview.value = parseVocabularyCsv(text)
  } catch (error) {
    fileError.value = error instanceof TypeError
      ? 'File tidak dapat dibaca sebagai UTF-8.'
      : (error?.message || 'File CSV tidak dapat dibaca.')
  } finally {
    loadingFile.value = false
  }
}

function onFileChange(event) {
  void selectFile(event.target.files?.[0])
}

function onDrop(event) {
  dragging.value = false
  void selectFile(event.dataTransfer?.files?.[0])
}

function removeFile() {
  if (isImporting.value) return
  resetImportState()
}

function startImport() {
  if (!preview.value?.valid.length || isImporting.value) return
  importContext.value = {
    importId: createRequestId(),
    requestIds: [],
    nextBatch: 0,
    imported: 0,
    skipped: 0,
    failed: 0,
    backendValid: 0,
    errors: [],
    pendingEnrichIds: [],
    enrichTotal: 0,
    enrichCompleted: 0,
    enrichError: '',
    localDuplicateCount: preview.value.errors.filter(item => item.status === 'skipped_duplicate').length,
    localFailedCount: preview.value.errors.filter(item => item.status === 'failed_validation').length,
  }
  confirmedRows.value = 0
  importResult.value = null
  phase.value = 'preparing'
  modalOpen.value = true
  void sendBatches()
}

async function requestBatch(batchNumber, items, checkStatus) {
  const context = importContext.value
  if (!context.requestIds[batchNumber]) context.requestIds[batchNumber] = createRequestId()
  if (checkStatus) {
    let status
    try {
      status = await $fetch('/api/vocabularies/bulk-import-status', {
        query: {
          import_id: context.importId,
          batch_number: batchNumber + 1,
        },
        timeout: 15000,
      })
    } catch (error) {
      throw new Error(
        `Status batch belum dapat diperiksa: ${error?.data?.statusMessage || error?.statusMessage || error?.message || 'koneksi terputus.'}`,
      )
    }
    if (status?.batch_status === 'complete') return status.result
    if (!['prepared', 'not_found'].includes(status?.batch_status)) {
      throw new Error('Status batch tidak dikenali. Impor belum dilanjutkan.')
    }
  }

  const body = {
    import_id: context.importId,
    request_id: context.requestIds[batchNumber],
    batch_number: batchNumber + 1,
    total_rows: preview.value.totalRows,
    items,
  }
  phase.value = 'importing'
  return $fetch('/api/vocabularies/bulk-import', {
    method: 'POST',
    body,
    timeout: 30000,
  })
}

async function sendBatches({ checkStatus = false } = {}) {
  if (isImporting.value) return
  isImporting.value = true
  phase.value = 'validating'
  const rows = preview.value.valid
  const context = importContext.value

  try {
    while (context.nextBatch * VOCABULARY_IMPORT_CONFIG.BATCH_SIZE < rows.length) {
      const batchNumber = context.nextBatch
      const batch = rows.slice(
        batchNumber * VOCABULARY_IMPORT_CONFIG.BATCH_SIZE,
        (batchNumber + 1) * VOCABULARY_IMPORT_CONFIG.BATCH_SIZE,
      )
      if (checkStatus) phase.value = 'checking'
      else phase.value = 'importing'
      const response = await requestBatch(batchNumber, batch, checkStatus)
      checkStatus = false
      if (!response || Number(response.total_received) !== batch.length ||
          response.batch_status !== 'complete' ||
          !Array.isArray(response.errors) ||
          !Number.isFinite(Number(response.total_imported)) ||
          !Number.isFinite(Number(response.total_skipped)) ||
          !Number.isFinite(Number(response.total_failed))) {
        throw new Error('Respons backend tidak lengkap; batch belum dapat dikonfirmasi.')
      }

      context.imported += Number(response.total_imported || 0)
      context.skipped += Number(response.total_skipped || 0)
      context.failed += Number(response.total_failed || 0)
      context.backendValid += Number(response.total_valid || 0)
      context.errors.push(...response.errors)
      if (Array.isArray(response.pending_vocabulary_ids)) {
        for (const id of response.pending_vocabulary_ids) {
          if (id && !context.pendingEnrichIds.includes(id)) {
            context.pendingEnrichIds.push(id)
          }
        }
        context.enrichTotal = Math.max(context.enrichTotal, context.pendingEnrichIds.length + context.enrichCompleted)
      }
      confirmedRows.value += Number(response.total_received)
      context.nextBatch++
      phase.value = 'validating'
    }

    if (context.pendingEnrichIds.length > 0) {
      await runEnrichmentChunks()
    }

    phase.value = 'almost'
    importResult.value = resultTotals.value
    phase.value = 'result'
    if (context.imported > 0) emit('imported')
  } catch (error) {
    phase.value = 'connection-error'
    fileError.value = error?.data?.statusMessage || error?.statusMessage ||
      error?.message || 'Batch belum dapat dikonfirmasi. Ulangi batch yang sama dengan aman.'
    importResult.value = resultTotals.value
  } finally {
    isImporting.value = false
  }
}

async function runEnrichmentChunks() {
  const context = importContext.value
  if (!context || !context.pendingEnrichIds.length) return
  phase.value = 'enriching'
  context.enrichError = ''
  const ENRICH_CHUNK_SIZE = 6
  const queue = [...context.pendingEnrichIds]

  for (let offset = 0; offset < queue.length; offset += ENRICH_CHUNK_SIZE) {
    const chunk = queue.slice(offset, offset + ENRICH_CHUNK_SIZE)
    const response = await $fetch('/api/vocabularies/enrich-batch', {
      method: 'POST',
      body: { vocabulary_ids: chunk, limit: chunk.length },
      timeout: 90000,
    })
    const completedIds = new Set(
      (response?.items || [])
        .filter(item => item.enrichment_status === 'completed')
        .map(item => String(item.vocabulary_id)),
    )
    context.enrichCompleted += completedIds.size
    context.pendingEnrichIds = context.pendingEnrichIds.filter(id => !completedIds.has(String(id)))

    if (response?.rate_limited) {
      context.enrichError = 'Batas permintaan (rate limit) Gemini API tercapai. Sebagian kosakata yang berhasil sudah tersimpan; lanjutkan enrichment untuk sisanya.'
      break
    }
    if (response?.failed) {
      const failedItem = (response.items || []).find(item => item.enrichment_status === 'failed')
      context.enrichError = failedItem?.enrichment_error || 'Sebagian kosakata gagal diperkaya; kamu bisa melanjutkan retry untuk sisanya.'
    }
  }
}

async function retryEnrichment() {
  if (isImporting.value || !remainingEnrichCount.value) return
  isImporting.value = true
  fileError.value = ''
  try {
    await runEnrichmentChunks()
    importResult.value = resultTotals.value
    phase.value = 'result'
    emit('imported')
  } catch (error) {
    phase.value = 'connection-error'
    fileError.value = error?.data?.statusMessage || error?.statusMessage || error?.message || 'Enrichment belum dapat dilanjutkan.'
    importResult.value = resultTotals.value
  } finally {
    isImporting.value = false
  }
}

function retryImport() {
  if (isImporting.value || !unconfirmedRows.value) return
  fileError.value = ''
  void sendBatches({ checkStatus: true })
}

function closeResult() {
  if (!isImporting.value) modalOpen.value = false
}

function openErrors() {
  showErrors.value = true
}
</script>

<template>
  <div class="flex flex-col gap-3">
    <input ref="fileInput" type="file" accept=".csv,text/csv" class="sr-only" @change="onFileChange">
    <section class="rounded-xl border-2 border-ink bg-surface p-4 manga-shadow">
      <div class="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 class="font-condensed text-xl font-bold uppercase text-ink">Import Vocabulary via CSV</h2>
          <p class="mt-1 max-w-lg text-sm text-ink-muted">Impor sampai 500 baris sekaligus. Untuk bahasa EN, cukup kolom <code class="font-bold">word</code> (atau lengkap) dan Gemini AI akan memperkaya detailnya otomatis.</p>
        </div>
        <a href="/templates/vocabulary-template.csv" download="vocabulary-template.csv" class="inline-flex h-10 shrink-0 items-center gap-2 rounded-lg border-2 border-ink bg-manga-red-soft px-3 text-xs font-bold uppercase text-manga-red-dark manga-shadow-sm">
          <Download class="h-4 w-4" /> Template CSV
        </a>
      </div>

      <div
        v-if="!preview"
        class="mt-4 rounded-xl border-2 border-dashed p-5 text-center transition-colors"
        :class="dragging ? 'border-primary bg-manga-red-soft/60' : 'border-ink/30 bg-paper'"
        @dragover.prevent="dragging = true"
        @dragleave.prevent="dragging = false"
        @drop.prevent="onDrop"
      >
        <div class="mx-auto flex h-12 w-12 items-center justify-center rounded-lg border-2 border-ink bg-manga-red-soft text-primary">
          <FileSpreadsheet class="h-6 w-6" />
        </div>
        <p class="mt-3 font-bold text-ink">Tarik file CSV ke sini</p>
        <p class="mt-1 text-xs text-ink-muted">UTF-8 · Maks. 2 MB · Maks. 500 baris data</p>
        <button type="button" class="mt-4 inline-flex h-10 items-center gap-2 rounded-lg border-2 border-ink bg-primary px-4 text-xs font-bold uppercase text-on-primary manga-shadow-sm" :disabled="loadingFile" @click="fileInput?.click()">
          <Upload class="h-4 w-4" /> Pilih File CSV
        </button>
      </div>

      <div v-if="file" class="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-ink/20 bg-paper p-3">
        <div class="flex min-w-0 items-center gap-3">
          <FileSpreadsheet class="h-5 w-5 shrink-0 text-primary" />
          <div class="min-w-0">
            <p class="truncate text-sm font-bold text-ink">{{ file.name }}</p>
            <p class="text-xs text-ink-muted">{{ currentFileSize }}</p>
          </div>
        </div>
        <div class="flex items-center gap-2">
          <button v-if="!isImporting && !importContext" type="button" class="inline-flex h-9 items-center gap-1.5 rounded-lg border border-ink/30 bg-surface px-3 text-xs font-bold uppercase text-ink" @click="fileInput?.click()">
            <RefreshCw class="h-3.5 w-3.5" /> Ganti
          </button>
          <button v-if="!isImporting && !importContext" type="button" aria-label="Hapus file" class="flex h-9 w-9 items-center justify-center rounded-lg border border-ink/30 bg-surface text-ink" @click="removeFile">
            <Trash2 class="h-4 w-4" />
          </button>
        </div>
      </div>

      <p v-if="loadingFile" class="mt-3 text-sm text-ink-muted" role="status">Membaca file CSV...</p>
      <p v-if="fileError" class="mt-3 rounded-lg border border-error/30 bg-error-container p-3 text-sm text-on-error-container" role="alert">{{ fileError }}</p>
    </section>

    <template v-if="preview">
      <section class="rounded-xl border-2 border-ink bg-surface p-4 manga-shadow">
        <h3 class="font-condensed text-lg font-bold uppercase text-ink">Ringkasan Preview</h3>
        <div class="mt-3 grid grid-cols-3 gap-2">
          <div class="rounded-lg border border-ink/20 bg-paper p-3">
            <p class="text-[10px] font-bold uppercase text-ink-muted">Total Baris</p>
            <p class="mt-1 font-condensed text-2xl font-bold text-ink">{{ preview.totalRows }}</p>
          </div>
          <div class="rounded-lg border border-ink/20 bg-paper p-3">
            <p class="text-[10px] font-bold uppercase text-ink-muted">Valid</p>
            <p class="mt-1 font-condensed text-2xl font-bold text-emerald-700">{{ preview.valid.length }}</p>
          </div>
          <div class="rounded-lg border border-ink/20 bg-paper p-3">
            <p class="text-[10px] font-bold uppercase text-ink-muted">Tidak valid</p>
            <p class="mt-1 font-condensed text-2xl font-bold text-manga-red-dark">{{ invalidCount }}</p>
          </div>
        </div>

        <div v-if="previewRows.length" class="mt-4 overflow-hidden rounded-lg border border-ink/20">
          <div class="overflow-x-auto">
            <table class="w-full min-w-[620px] border-collapse text-left text-xs">
              <thead class="bg-manga-red-soft text-[10px] uppercase text-manga-red-dark">
                <tr>
                  <th class="px-3 py-2">Word</th>
                  <th class="px-3 py-2">Language</th>
                  <th class="px-3 py-2">Part of speech</th>
                  <th class="px-3 py-2">Definition</th>
                  <th class="px-3 py-2 text-center">Synonyms</th>
                </tr>
              </thead>
              <tbody>
                <tr v-for="row in previewRows" :key="`${row.row_number}-${row.word}`" class="border-t border-ink/10">
                  <td class="px-3 py-2 font-bold text-ink">{{ row.word }}</td>
                  <td class="px-3 py-2">{{ row.language }}</td>
                  <td class="px-3 py-2">{{ row.part_of_speech || 'Auto (AI)' }}</td>
                  <td class="max-w-[240px] truncate px-3 py-2">{{ row.definition || 'Auto-enriched by Gemini AI' }}</td>
                  <td class="px-3 py-2 text-center">{{ row.synonyms.length }}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p v-if="preview.valid.length > previewRows.length" class="border-t border-ink/10 px-3 py-2 text-[11px] text-ink-muted">
            Menampilkan {{ previewRows.length }} dari {{ preview.valid.length }} baris valid.
          </p>
        </div>

        <div v-if="preview.errors.length" class="mt-4">
          <h4 class="text-xs font-bold uppercase text-manga-red-dark">Baris yang perlu diperiksa</h4>
          <ul class="mt-2 max-h-48 divide-y divide-ink/10 overflow-y-auto rounded-lg border border-ink/15 bg-paper px-3">
            <li v-for="item in preview.errors" :key="`${item.row_number}-${item.word}-${item.reason}`" class="py-2 text-xs">
              <span class="font-bold text-ink">Baris {{ item.row_number }}<template v-if="item.word"> · {{ item.word }}</template></span>
              <span class="ml-1 text-ink-muted">— {{ item.reason }}</span>
            </li>
          </ul>
        </div>

        <p v-if="importResult" class="mt-4 rounded-lg border border-ink/20 bg-paper p-3 text-sm text-ink">
          Hasil terakhir: {{ importResult.total_imported }} berhasil,
          {{ importResult.total_skipped }} duplikat,
          {{ importResult.total_failed }} gagal.
        </p>
        <div v-if="importResult && !modalOpen && phase === 'result' && !unconfirmedRows" class="mt-3 flex flex-wrap justify-end gap-2">
          <button type="button" class="h-9 rounded-lg border border-ink/30 bg-paper px-3 text-xs font-bold uppercase text-ink" @click="modalOpen = true">View result</button>
          <button type="button" class="h-9 rounded-lg border border-ink bg-surface px-3 text-xs font-bold uppercase text-ink" @click="resetImportState">Import another file</button>
        </div>

        <div class="mt-4 flex flex-col-reverse gap-2 sm:flex-row sm:justify-end">
          <button v-if="!importContext" type="button" class="h-11 rounded-lg border-2 border-ink bg-surface px-4 text-xs font-bold uppercase text-ink" :disabled="isImporting" @click="removeFile">Batalkan Impor</button>
          <button v-if="phase === 'connection-error'" type="button" class="inline-flex h-11 items-center justify-center gap-2 rounded-lg border-2 border-ink bg-primary px-4 text-xs font-bold uppercase text-on-primary manga-shadow-sm" :disabled="isImporting" @click="retryImport">
            <RefreshCw class="h-4 w-4" /> Lanjutkan batch
          </button>
          <button v-else-if="!importContext" type="button" class="h-11 rounded-lg border-2 border-ink bg-primary px-4 text-xs font-bold uppercase text-on-primary manga-shadow-sm disabled:cursor-not-allowed disabled:opacity-50" :disabled="!preview.valid.length || isImporting" @click="startImport">
            Lanjutkan impor ({{ preview.valid.length }})
          </button>
        </div>
      </section>
    </template>

    <div v-if="modalOpen" class="fixed inset-0 z-[70] flex items-end justify-center bg-ink/65 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-labelledby="vocabulary-import-title">
      <section class="import-sheet relative w-full max-w-lg overflow-hidden rounded-t-2xl border-2 border-ink bg-surface shadow-[0_-8px_0_rgba(23,23,23,0.2)] sm:rounded-2xl sm:shadow-[6px_6px_0_#171717]">
        <div class="h-2 bg-primary"></div>
        <div class="max-h-[88dvh] overflow-y-auto p-5 sm:p-6">
          <div class="flex items-start justify-between gap-3">
            <div>
              <p class="text-[10px] font-black uppercase tracking-[0.18em] text-primary">Personal Vocabulary · Batch Import</p>
              <h2 id="vocabulary-import-title" class="mt-1 font-condensed text-3xl font-extrabold uppercase leading-none text-ink">
                {{ phase === 'result' ? 'Import Result' : phase === 'connection-error' ? 'Import Paused' : 'Import In Progress' }}
              </h2>
            </div>
            <button type="button" aria-label="Tutup hasil impor" class="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border-2 border-ink bg-paper text-ink disabled:cursor-not-allowed disabled:opacity-40" :disabled="isImporting" @click="closeResult">
              <X class="h-4 w-4" />
            </button>
          </div>

          <div class="manga-loader mt-5 flex min-h-28 items-center justify-center overflow-hidden rounded-xl border-2 border-ink bg-primary p-4 text-on-primary">
            <div class="loader-panel relative flex h-20 w-20 items-center justify-center rounded-full border-[3px] border-white bg-manga-red-dark">
              <CircleCheck v-if="phase === 'result'" class="h-10 w-10" />
              <AlertTriangle v-else-if="phase === 'connection-error'" class="h-10 w-10" />
              <FileSpreadsheet v-else class="loader-document h-10 w-10" />
            </div>
            <div class="ml-4 max-w-[220px]">
              <p class="font-condensed text-xl font-bold uppercase leading-tight">{{ statusMessage }}</p>
              <p class="mt-1 text-xs text-white/85">{{ file?.name }}</p>
            </div>
          </div>

          <template v-if="phase !== 'result'">
            <p class="mt-4 text-sm text-ink-muted">{{ statusMessage }}</p>
            <div class="mt-3 flex items-center justify-between text-xs font-bold text-ink">
              <span>{{ confirmedRows }} / {{ preview?.valid.length || 0 }} data terkonfirmasi</span>
              <span>{{ progress }}%</span>
            </div>
            <p v-if="importContext && phase === 'enriching'" class="mt-1 text-[11px] font-bold uppercase tracking-wide text-primary">
              Gemini AI Enrichment: {{ importContext.enrichCompleted }} / {{ importContext.enrichTotal }} selesai
            </p>
            <p v-else-if="importContext" class="mt-1 text-[11px] font-bold uppercase tracking-wide text-ink-muted">
              Batch {{ activeBatch }} / {{ totalBatches }}
            </p>
            <div class="mt-2 h-3 overflow-hidden rounded-full border border-ink bg-paper">
              <div class="h-full bg-primary transition-[width] duration-300" :style="{ width: `${progress}%` }"></div>
            </div>
            <div v-if="isImporting" class="mt-3 flex items-center gap-2 text-xs text-ink-muted">
              <span class="h-2 w-2 animate-pulse rounded-full bg-primary"></span>
              Progres berubah setelah backend mengonfirmasi setiap batch.
            </div>
            <div v-if="phase === 'connection-error'" class="mt-4 rounded-lg border border-error/30 bg-error-container p-3 text-sm text-on-error-container" role="alert">
              {{ fileError }}
              <p class="mt-1 text-xs">Belum terkonfirmasi: {{ unconfirmedRows }} baris valid. Batch akan dikirim ulang dengan ID yang sama agar tidak menggandakan data.</p>
            </div>
            <div v-if="importResult" class="mt-4 grid grid-cols-3 gap-2 text-center">
              <div class="rounded-lg border border-ink/15 bg-paper p-2"><p class="text-[9px] font-bold uppercase text-ink-muted">Impor</p><p class="font-condensed text-xl font-bold text-emerald-700">{{ importResult.total_imported }}</p></div>
              <div class="rounded-lg border border-ink/15 bg-paper p-2"><p class="text-[9px] font-bold uppercase text-ink-muted">Duplikat</p><p class="font-condensed text-xl font-bold text-ink-muted">{{ importResult.total_skipped }}</p></div>
              <div class="rounded-lg border border-ink/15 bg-paper p-2"><p class="text-[9px] font-bold uppercase text-ink-muted">Validasi gagal</p><p class="font-condensed text-xl font-bold text-manga-red-dark">{{ importResult.total_failed_validation }}</p></div>
              <div class="rounded-lg border border-ink/15 bg-paper p-2"><p class="text-[9px] font-bold uppercase text-ink-muted">Proses gagal</p><p class="font-condensed text-xl font-bold text-manga-red-dark">{{ importResult.total_failed_processing }}</p></div>
            </div>
          </template>

          <template v-else>
            <p class="mt-4 text-sm text-ink-muted">Ringkasan dikonfirmasi backend untuk data yang diproses.</p>
            <div class="mt-3 grid grid-cols-2 gap-2">
              <div class="rounded-lg border border-ink/15 bg-paper p-3"><p class="text-[10px] font-bold uppercase text-ink-muted">Data diterima</p><p class="font-condensed text-2xl font-bold text-ink">{{ importResult?.total_received }}</p></div>
              <div class="rounded-lg border border-emerald-800/20 bg-emerald-50 p-3"><p class="text-[10px] font-bold uppercase text-emerald-800">Berhasil diimpor</p><p class="font-condensed text-2xl font-bold text-emerald-800">{{ importResult?.total_imported }}</p></div>
              <div class="rounded-lg border border-ink/15 bg-paper p-3"><p class="text-[10px] font-bold uppercase text-ink-muted">Dilewati · duplikat</p><p class="font-condensed text-2xl font-bold text-ink-muted">{{ importResult?.total_skipped }}</p></div>
              <div class="rounded-lg border border-primary/25 bg-manga-red-soft p-3"><p class="text-[10px] font-bold uppercase text-manga-red-dark">Validasi gagal</p><p class="font-condensed text-2xl font-bold text-manga-red-dark">{{ importResult?.total_failed_validation }}</p></div>
              <div class="rounded-lg border border-primary/25 bg-manga-red-soft p-3"><p class="text-[10px] font-bold uppercase text-manga-red-dark">Proses gagal</p><p class="font-condensed text-2xl font-bold text-manga-red-dark">{{ importResult?.total_failed_processing }}</p></div>
              <div v-if="importResult?.enrich_total" class="rounded-lg border border-tertiary/30 bg-tertiary-fixed p-3"><p class="text-[10px] font-bold uppercase text-on-tertiary-fixed">Enrichment AI selesai</p><p class="font-condensed text-2xl font-bold text-on-tertiary-fixed">{{ importResult?.enrich_completed }} / {{ importResult?.enrich_total }}</p></div>
            </div>
            <p v-if="importContext?.enrichError && remainingEnrichCount" class="mt-3 rounded-lg border border-error/30 bg-error-container p-3 text-xs text-on-error-container" role="alert">
              {{ importContext.enrichError }}
            </p>
            <p v-if="unconfirmedRows" class="mt-3 rounded-lg border border-primary/25 bg-manga-red-soft p-3 text-sm text-manga-red-dark">
              {{ unconfirmedRows }} baris belum terkonfirmasi; proses dapat dilanjutkan dengan aman.
            </p>
            <p v-else-if="remainingEnrichCount" class="mt-3 rounded-lg border border-primary/25 bg-manga-red-soft p-3 text-sm text-manga-red-dark">
              {{ remainingEnrichCount }} kosakata belum selesai diperkaya; tekan Lanjutkan Enrichment tanpa memproses ulang yang sudah selesai.
            </p>
          </template>

          <div class="mt-5 flex flex-col gap-2 sm:flex-row sm:justify-end">
            <button v-if="(importResult?.errors?.length || 0) && phase === 'result'" type="button" class="h-10 rounded-lg border border-ink/30 bg-paper px-3 text-xs font-bold uppercase text-ink" @click="openErrors">View errors ({{ importResult.errors.length }})</button>
            <button v-if="phase === 'result' && !unconfirmedRows && !remainingEnrichCount" type="button" class="inline-flex h-10 items-center justify-center gap-2 rounded-lg border-2 border-ink bg-primary px-4 text-xs font-bold uppercase text-on-primary manga-shadow-sm" @click="closeResult"><Check class="h-4 w-4" /> Done</button>
            <button v-if="unconfirmedRows && !isImporting" type="button" class="inline-flex h-10 items-center justify-center gap-2 rounded-lg border-2 border-ink bg-primary px-4 text-xs font-bold uppercase text-on-primary manga-shadow-sm" @click="retryImport"><RefreshCw class="h-4 w-4" /> Lanjutkan impor</button>
            <button v-else-if="remainingEnrichCount && !isImporting" type="button" class="inline-flex h-10 items-center justify-center gap-2 rounded-lg border-2 border-ink bg-primary px-4 text-xs font-bold uppercase text-on-primary manga-shadow-sm" @click="retryEnrichment"><RefreshCw class="h-4 w-4" /> Lanjutkan Enrichment ({{ remainingEnrichCount }})</button>
            <button v-if="phase === 'result' && !unconfirmedRows" type="button" class="h-10 rounded-lg border-2 border-ink bg-surface px-4 text-xs font-bold uppercase text-ink" :disabled="isImporting" @click="resetImportState">Import another file</button>
          </div>
        </div>
      </section>

      <div v-if="showErrors" class="absolute inset-0 z-10 flex items-end justify-center bg-ink/65 sm:items-center sm:p-4" role="dialog" aria-modal="true" aria-label="Import errors" @click.self="showErrors = false">
        <section class="max-h-[82dvh] w-full max-w-lg overflow-y-auto rounded-t-2xl border-2 border-ink bg-surface p-5 manga-shadow-lg sm:rounded-2xl">
          <div class="flex items-center justify-between gap-2">
            <h3 class="font-condensed text-2xl font-bold uppercase text-manga-red-dark">Import errors</h3>
            <button type="button" aria-label="Tutup errors" class="flex h-9 w-9 items-center justify-center rounded-lg border border-ink/25" @click="showErrors = false"><X class="h-4 w-4" /></button>
          </div>
          <ul class="mt-3 divide-y divide-ink/10">
            <li v-for="item in importResult?.errors || []" :key="`${item.row_number}-${item.word}-${item.reason}`" class="py-2 text-xs">
              <p class="font-bold text-ink">Baris {{ item.row_number }} · {{ item.word || '(tanpa word)' }} · {{ item.language || '—' }}</p>
              <p class="mt-0.5 text-ink-muted">{{ item.status }} — {{ item.reason }}</p>
            </li>
          </ul>
        </section>
      </div>
    </div>
  </div>
</template>

<style scoped>
.manga-loader {
  background-image: repeating-linear-gradient(118deg, transparent 0 23px, rgb(255 255 255 / 13%) 24px 26px, transparent 27px 43px);
}

.loader-panel::after {
  position: absolute;
  inset: -8px;
  border: 2px dashed rgb(255 255 255 / 75%);
  border-radius: 9999px;
  content: "";
  animation: panel-turn 7s linear infinite;
}

.loader-document {
  animation: document-bob 1.8s ease-in-out infinite;
}

@keyframes document-bob {
  50% { transform: translateY(-4px) rotate(-4deg); }
}

@keyframes panel-turn {
  to { transform: rotate(360deg); }
}

@media (prefers-reduced-motion: reduce) {
  .loader-panel::after,
  .loader-document {
    animation: none;
  }
}
</style>
