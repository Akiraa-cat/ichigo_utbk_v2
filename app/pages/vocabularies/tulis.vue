<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { ArrowLeft, RefreshCw } from '@lucide/vue'
import { onBeforeRouteLeave } from 'vue-router'
import VocabularyForm from '~/components/vocabulary/VocabularyForm.vue'
import VocabularyCsvImport from '~/components/vocabulary/VocabularyCsvImport.vue'
import { useApp } from '~/composables/useApp'
import { createRequestId } from '~/utils/requestId.js'

const route = useRoute()
const router = useRouter()
const { pushToast } = useApp()
const vocabularyRevision = useState('personal-vocabulary-revision', () => 0)
const vocabularyId = computed(() => typeof route.query.vocabulary_id === 'string' ? route.query.vocabulary_id : '')
const isEditing = computed(() => Boolean(vocabularyId.value))
const form = ref(null)
const entryMode = ref('manual')
const initialValue = ref(null)
const loading = ref(Boolean(vocabularyId.value))
const saving = ref(false)
const pendingSaveRequest = ref(null)
const retrying = ref(false)
const saveError = ref('')
const unsavedDialog = ref(false)
let pendingNavigation = null

onMounted(async () => {
  if (!isEditing.value) {
    initialValue.value = {
      language: 'EN',
      word: '',
      part_of_speech: '',
      translation_id: '',
      definition: '',
      synonyms: [],
      example_sentence: '',
      example_translation: '',
    }
    return
  }
  try {
    const item = await $fetch(`/api/vocabularies/${encodeURIComponent(vocabularyId.value)}`)
    initialValue.value = item
  } catch (error) {
    saveError.value = error?.data?.statusMessage || error?.statusMessage || 'Kosakata gagal dimuat.'
  } finally {
    loading.value = false
  }
})

onBeforeRouteLeave((to) => {
  if (!form.value?.dirty || saving.value) return
  pendingNavigation = to.fullPath
  unsavedDialog.value = true
  return false
})

function beforeUnload(event) {
  if (!saving.value && form.value?.dirty) {
    event.preventDefault()
    event.returnValue = ''
  }
}
onMounted(() => window.addEventListener('beforeunload', beforeUnload))
onBeforeUnmount(() => window.removeEventListener('beforeunload', beforeUnload))

function continueEditing() {
  unsavedDialog.value = false
  pendingNavigation = null
}
function discardChanges() {
  unsavedDialog.value = false
  const navigation = pendingNavigation
  pendingNavigation = null
  form.value?.resetDirty()
  if (navigation) {
    void router.push(navigation)
  } else {
    router.back()
  }
}
async function requestExit() {
  if (!form.value?.dirty || saving.value) {
    router.back()
    return
  }
  unsavedDialog.value = true
}
async function save(payload) {
  if (saving.value) return
  saving.value = true
  saveError.value = ''
  try {
    const fingerprint = JSON.stringify({ vocabulary_id: vocabularyId.value, payload })
    if (pendingSaveRequest.value?.fingerprint !== fingerprint) {
      pendingSaveRequest.value = { fingerprint, requestId: createRequestId() }
    }
    const requestId = pendingSaveRequest.value.requestId
    let saved
    if (isEditing.value) {
      saved = await $fetch(`/api/vocabularies/${encodeURIComponent(vocabularyId.value)}`, {
        method: 'PUT',
        body: { ...payload, request_id: requestId },
      })
    } else {
      saved = await $fetch('/api/vocabularies', {
        method: 'POST',
        body: { ...payload, request_id: requestId },
        timeout: 40000,
      })
    }
    pendingSaveRequest.value = null
    if (saved?.duplicate && saved.vocabulary_id) {
      pushToast({
        type: 'info',
        title: `${saved.word || payload.word} sudah ada di dalam daftar kosakata.`,
        actionLabel: 'Cek',
        onAction: () => navigateTo(`/vocabularies?detail=${encodeURIComponent(saved.vocabulary_id)}`),
      })
      return
    }
    vocabularyRevision.value++
    form.value.resetDirty()
    if (saved?.enrichment_status === 'failed') {
      pushToast({
        type: 'info',
        title: 'Kosakata Tersimpan, Enrichment Gagal',
        subtitle: saved.enrichment_error || 'Tekan Retry untuk menghasilkan informasi kosakata.',
      })
    } else {
      pushToast({ type: 'success', title: 'Kosakata Tersimpan', subtitle: 'Kosakata berhasil disimpan.' })
    }
    if (saved?.vocabulary_id) {
      await navigateTo(`/vocabularies?detail=${encodeURIComponent(saved.vocabulary_id)}`)
    } else {
      await navigateTo('/vocabularies')
    }
  } catch (error) {
    saveError.value = error?.data?.statusMessage || error?.statusMessage || error?.message || 'Kosakata gagal disimpan. Isi formulir tetap tersimpan.'
  } finally {
    saving.value = false
  }
}

async function retryEditEnrichment() {
  if (!isEditing.value || retrying.value) return
  retrying.value = true
  try {
    const response = await $fetch(`/api/vocabularies/${encodeURIComponent(vocabularyId.value)}/enrich`, {
      method: 'POST',
      timeout: 35000,
    })
    const updated = response?.vocabulary || response
    if (updated) {
      initialValue.value = updated
      vocabularyRevision.value++
    }
    if (updated?.enrichment_status === 'completed') {
      pushToast({ type: 'success', title: 'Enrichment Berhasil', subtitle: 'Informasi kosakata berhasil diisi.' })
    } else {
      pushToast({ type: 'error', title: 'Enrichment Gagal', subtitle: updated?.enrichment_error || 'Coba lagi nanti.' })
    }
  } catch (error) {
    pushToast({ type: 'error', title: 'Retry Gagal', subtitle: error?.data?.statusMessage || error?.message || 'Retry gagal.' })
  } finally {
    retrying.value = false
  }
}

function onImportDone() {
  vocabularyRevision.value++
  pushToast({ type: 'success', title: 'Import Vocabulary Selesai', subtitle: 'Data yang dikonfirmasi backend telah diperbarui.' })
}
</script>

<template>
  <div class="mx-auto w-full max-w-2xl">
    <div class="mb-4 flex items-center justify-between gap-2">
      <button type="button" class="inline-flex items-center gap-1.5 rounded-lg border-2 border-ink bg-surface px-3 py-2 text-xs font-bold uppercase manga-shadow-sm" @click="requestExit"><ArrowLeft class="h-4 w-4" />Kembali</button>
      <span class="rounded border border-manga-red/40 bg-manga-red-soft px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide text-manga-red-dark">{{ isEditing ? 'Ubah Kosakata' : 'Draf Baru' }}</span>
    </div>
    <header class="mb-4">
      <span class="mb-1 block text-[9px] font-bold uppercase tracking-[0.14em] text-primary">{{ isEditing ? 'Perbarui Kamus' : 'Kosakata Baru' }}</span>
      <h1 class="font-condensed text-[30px] font-extrabold uppercase leading-none tracking-tight text-ink">{{ isEditing ? 'Ubah Kosakata' : 'Tambah Kosakata' }}</h1>
      <p class="mt-1 text-sm text-ink-muted">{{ isEditing ? 'Perbarui kata atau frasa yang ingin kamu ingat.' : 'Tambahkan satu vocabulary atau impor banyak vocabulary sekaligus.' }}</p>
    </header>
    <section v-if="loading" class="rounded-xl border-2 border-ink bg-surface p-5 text-sm text-ink-muted manga-shadow">Membuka kosakata...</section>
    <section v-else-if="saveError && isEditing && !initialValue" class="rounded-xl border-2 border-ink bg-surface p-5 manga-shadow"><p class="font-bold text-manga-red-dark">Kosakata tidak dapat dibuka.</p><p class="mt-1 text-sm text-ink-muted">{{ saveError }}</p></section>
    <div v-if="!isEditing && initialValue" class="mb-4 grid grid-cols-2 gap-2 rounded-xl border-2 border-ink bg-surface p-1.5 manga-shadow-sm" aria-label="Metode tambah vocabulary">
      <button type="button" class="h-10 rounded-lg border font-condensed text-sm font-bold uppercase tracking-wide" :class="entryMode === 'manual' ? 'border-ink bg-primary text-on-primary manga-shadow-sm' : 'border-transparent bg-paper text-ink-muted'" :aria-pressed="entryMode === 'manual'" @click="entryMode = 'manual'">Manual Input</button>
      <button type="button" class="h-10 rounded-lg border font-condensed text-sm font-bold uppercase tracking-wide" :class="entryMode === 'csv' ? 'border-ink bg-primary text-on-primary manga-shadow-sm' : 'border-transparent bg-paper text-ink-muted'" :aria-pressed="entryMode === 'csv'" @click="entryMode = 'csv'">Import CSV</button>
    </div>
    <div v-if="isEditing && initialValue && initialValue.language === 'EN' && (initialValue.enrichment_status === 'failed' || initialValue.enrichment_status === 'pending')" class="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border-2 border-ink bg-error-container p-3 text-xs text-on-error-container manga-shadow-sm">
      <div>
        <p class="font-bold uppercase">{{ initialValue.enrichment_status === 'failed' ? 'Enrichment AI Gagal' : 'Menunggu Enrichment AI' }}</p>
        <p v-if="initialValue.enrichment_error" class="mt-0.5">{{ initialValue.enrichment_error }}</p>
      </div>
      <button type="button" :disabled="retrying" class="inline-flex h-9 items-center gap-1.5 rounded-lg border-2 border-ink bg-primary px-3 text-[11px] font-bold uppercase text-on-primary manga-shadow-sm disabled:opacity-50" @click="retryEditEnrichment">
        <RefreshCw class="h-3.5 w-3.5" :class="{ 'animate-spin': retrying }" />
        {{ retrying ? 'Memproses...' : 'Retry AI' }}
      </button>
    </div>
    <VocabularyForm v-if="initialValue" v-show="isEditing || entryMode === 'manual'" ref="form" :initial-value="initialValue" :saving="saving" :save-error="saveError" :is-editing="isEditing" @save="save" @cancel="requestExit" />
    <VocabularyCsvImport v-if="!isEditing && initialValue" v-show="entryMode === 'csv'" @imported="onImportDone" />
    <div v-if="unsavedDialog" class="fixed inset-0 z-[60] flex items-center justify-center bg-ink/60 p-4" role="dialog" aria-modal="true" @click="continueEditing">
      <div class="w-full max-w-sm rounded-xl border-2 border-ink bg-surface p-5 manga-shadow-lg" @click.stop>
        <h2 class="font-bebas text-xl uppercase text-primary">Buang perubahan?</h2>
        <p class="mt-2 text-sm text-ink">Apakah kamu yakin ingin membuang perubahan yang belum disimpan?</p>
        <div class="mt-5 flex justify-end gap-2">
          <button type="button" class="rounded-lg border border-ink bg-surface px-3 py-2 text-xs font-bold" @click="continueEditing">Lanjutkan Mengedit</button>
          <button type="button" class="rounded-lg border border-ink bg-primary px-3 py-2 text-xs font-bold text-on-primary" @click="discardChanges">Buang Perubahan</button>
        </div>
      </div>
    </div>
  </div>
</template>
