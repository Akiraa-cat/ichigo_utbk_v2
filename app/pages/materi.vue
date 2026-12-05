<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { ArrowLeft, BookOpen, Check, ChevronRight, FolderOpen, FolderPlus, Pencil, Plus, Sparkles, Trash2, X } from '@lucide/vue'

const folders = ref([])
const contents = ref([])
const loading = ref(true)
const saving = ref(false)
const pageError = ref('')
const currentFolderId = ref(null)
const selectedContentId = ref(null)
const editorOpen = ref(false)
const editorType = ref('folder')
const editingId = ref(null)
const editorError = ref('')
const drafts = ref([])
const draftPreview = ref(null)
const aiGeneratorOpen = ref(false)
const aiFolderId = ref('')
const aiTopic = ref('')
const aiGenerating = ref(false)
const aiError = ref('')
const aiActionBusy = ref(false)
const revisionOpen = ref(false)
const revisionInstructions = ref('')
const revisionError = ref('')
const form = reactive({
  name: '',
  description: '',
  folderId: '',
  title: '',
  contentDataText: '{\n  "intro": "",\n  "blocks": []\n}',
})

const folderById = computed(() => new Map(folders.value.map(folder => [folder.folderId, folder])))
const currentFolder = computed(() => folderById.value.get(currentFolderId.value) || null)
const selectedContent = computed(() => draftPreview.value || contents.value.find(content => content.contentId === selectedContentId.value) || null)
const breadcrumbs = computed(() => {
  const result = []
  let folder = currentFolder.value
  while (folder) {
    result.unshift(folder)
    folder = folder.parentFolderId ? folderById.value.get(folder.parentFolderId) : null
  }
  return result
})
const childFolders = computed(() => folders.value.filter(folder => folder.parentFolderId === currentFolderId.value))
const folderContents = computed(() => contents.value.filter(content => content.folderId === currentFolderId.value))
const isMathematicsBranch = computed(() => breadcrumbs.value.some(folder => folder.slug === 'matematika'))
const mathematicsFolders = computed(() => folders.value.filter(folder => {
  let current = folder
  const visited = new Set()
  while (current && !visited.has(current.folderId)) {
    if (current.slug === 'matematika') return true
    visited.add(current.folderId)
    current = current.parentFolderId ? folderById.value.get(current.parentFolderId) : null
  }
  return false
}))
const currentLessonBlocks = computed(() => Array.isArray(selectedContent.value?.contentData?.blocks)
  ? selectedContent.value.contentData.blocks
  : [])

function folderItemCount(folder) {
  return contents.value.filter(content => content.folderId === folder.folderId).length
}

function folderChildCount(folder) {
  return folders.value.filter(item => item.parentFolderId === folder.folderId).length
}

function folderPath(folderId) {
  const parts = []
  let folder = folderById.value.get(folderId)
  while (folder) {
    parts.unshift(folder.name)
    folder = folder.parentFolderId ? folderById.value.get(folder.parentFolderId) : null
  }
  return parts.join(' / ')
}

async function loadMateri() {
  loading.value = true
  pageError.value = ''
  try {
    const result = await $fetch('/api/materi')
    folders.value = result.folders
    contents.value = result.contents
    if (currentFolderId.value && !result.folders.some(folder => folder.folderId === currentFolderId.value)) {
      currentFolderId.value = null
      selectedContentId.value = null
    }
  } catch (error) {
    pageError.value = error?.data?.statusMessage || 'Materi gagal dimuat. Coba lagi.'
  } finally {
    loading.value = false
  }
}

onMounted(loadMateri)

async function loadDrafts() {
  if (!isMathematicsBranch.value) {
    drafts.value = []
    return
  }
  try {
    drafts.value = await $fetch('/api/materi/drafts')
  } catch (error) {
    pageError.value = error?.data?.statusMessage || 'Draf AI gagal dimuat.'
  }
}

function openFolder(folder) {
  currentFolderId.value = folder.folderId
  selectedContentId.value = null
  draftPreview.value = null
  loadDrafts()
}

function goToBreadcrumb(index) {
  currentFolderId.value = index < 0 ? null : breadcrumbs.value[index].folderId
  selectedContentId.value = null
  draftPreview.value = null
  loadDrafts()
}

function openContent(content) {
  draftPreview.value = null
  selectedContentId.value = content.contentId
}

function openDraft(draft) {
  selectedContentId.value = null
  revisionOpen.value = false
  revisionInstructions.value = ''
  revisionError.value = ''
  draftPreview.value = {
    ...draft,
    contentId: `draft-${draft.draftId}`,
    contentType: 'lesson',
    isDraftPreview: true,
  }
}

function leaveContent() {
  if (draftPreview.value) {
    draftPreview.value = null
    revisionOpen.value = false
    revisionInstructions.value = ''
    return
  }
  selectedContentId.value = null
}

function openAiGenerator() {
  aiFolderId.value = currentFolderId.value || ''
  aiTopic.value = ''
  aiError.value = ''
  aiGeneratorOpen.value = true
}

async function generateAiDraft() {
  if (aiGenerating.value || !aiFolderId.value) return
  aiGenerating.value = true
  aiError.value = ''
  try {
    const draft = await $fetch('/api/materi/drafts', {
      method: 'POST',
      body: { folderId: aiFolderId.value, topic: aiTopic.value },
    })
    drafts.value = [draft, ...drafts.value.filter(item => item.draftId !== draft.draftId)]
    aiGeneratorOpen.value = false
    openDraft(draft)
  } catch (error) {
    aiError.value = error?.data?.statusMessage || 'Materi AI gagal dibuat. Coba lagi.'
  } finally {
    aiGenerating.value = false
  }
}

async function reviseAiDraft() {
  if (!draftPreview.value || aiActionBusy.value) return
  aiActionBusy.value = true
  revisionError.value = ''
  try {
    const revised = await $fetch(`/api/materi/drafts/${encodeURIComponent(draftPreview.value.draftId)}`, {
      method: 'PUT',
      body: { instructions: revisionInstructions.value },
    })
    drafts.value = drafts.value.map(item => item.draftId === revised.draftId ? revised : item)
    openDraft(revised)
  } catch (error) {
    revisionError.value = error?.data?.statusMessage || 'Revisi materi gagal dibuat.'
  } finally {
    aiActionBusy.value = false
  }
}

async function approveAiDraft() {
  if (!draftPreview.value || aiActionBusy.value) return
  aiActionBusy.value = true
  pageError.value = ''
  try {
    const content = await $fetch(`/api/materi/drafts/${encodeURIComponent(draftPreview.value.draftId)}/approve`, { method: 'POST' })
    drafts.value = drafts.value.filter(item => item.draftId !== draftPreview.value.draftId)
    draftPreview.value = null
    await loadMateri()
    openContent(contents.value.find(item => item.contentId === content.contentId) || content)
  } catch (error) {
    pageError.value = error?.data?.statusMessage || 'Materi belum dapat disetujui.'
  } finally {
    aiActionBusy.value = false
  }
}

async function declineAiDraft() {
  if (!draftPreview.value || aiActionBusy.value) return
  aiActionBusy.value = true
  pageError.value = ''
  try {
    await $fetch(`/api/materi/drafts/${encodeURIComponent(draftPreview.value.draftId)}`, { method: 'DELETE' })
    drafts.value = drafts.value.filter(item => item.draftId !== draftPreview.value.draftId)
    draftPreview.value = null
    revisionOpen.value = false
  } catch (error) {
    pageError.value = error?.data?.statusMessage || 'Draf belum dapat ditolak.'
  } finally {
    aiActionBusy.value = false
  }
}

function openFolderEditor(folder = null) {
  editorType.value = 'folder'
  editingId.value = folder?.folderId || null
  form.name = folder?.name || ''
  form.description = folder?.description || ''
  editorError.value = ''
  editorOpen.value = true
}

function openContentEditor(content = null) {
  editorType.value = 'content'
  editingId.value = content?.contentId || null
  form.folderId = content?.folderId || currentFolderId.value || ''
  form.title = content?.title || ''
  form.contentDataText = JSON.stringify(content?.contentData || { intro: '', blocks: [] }, null, 2)
  editorError.value = ''
  editorOpen.value = true
}

async function saveEditor() {
  if (saving.value) return
  saving.value = true
  editorError.value = ''
  try {
    let response
    if (editorType.value === 'folder') {
      const body = {
        name: form.name,
        description: form.description,
        ...(editingId.value ? {} : { parentFolderId: currentFolderId.value }),
      }
      response = await $fetch(editingId.value
        ? `/api/materi/folders/${encodeURIComponent(editingId.value)}`
        : '/api/materi/folders', {
        method: editingId.value ? 'PUT' : 'POST',
        body,
      })
    } else {
      const contentData = JSON.parse(form.contentDataText)
      const body = {
        folderId: form.folderId,
        contentType: 'lesson',
        title: form.title,
        contentData,
      }
      response = await $fetch(editingId.value
        ? `/api/materi/contents/${encodeURIComponent(editingId.value)}`
        : '/api/materi/contents', {
        method: editingId.value ? 'PUT' : 'POST',
        body,
      })
    }
    await loadMateri()
    editorOpen.value = false
    if (editorType.value === 'folder' && !editingId.value) {
      const created = folders.value.find(folder => folder.folderId === response.folderId)
      if (created) openFolder(created)
    } else if (editorType.value === 'content' && response?.contentId) {
      openContent(contents.value.find(content => content.contentId === response.contentId) || response)
    }
  } catch (error) {
    editorError.value = error?.data?.statusMessage || (error instanceof SyntaxError
      ? 'Data materi harus berupa JSON yang valid.'
      : 'Perubahan Materi gagal disimpan.')
  } finally {
    saving.value = false
  }
}

async function deleteFolder(folder) {
  if (!window.confirm(`Hapus folder "${folder.name}" beserta isi dan subfoldernya?`)) return
  try {
    await $fetch(`/api/materi/folders/${encodeURIComponent(folder.folderId)}`, { method: 'DELETE' })
    if (currentFolderId.value === folder.folderId) goToBreadcrumb(-1)
    await loadMateri()
  } catch (error) {
    pageError.value = error?.data?.statusMessage || 'Folder gagal dihapus.'
  }
}

async function deleteContent(content) {
  if (!window.confirm(`Hapus materi "${content.title}"?`)) return
  try {
    await $fetch(`/api/materi/contents/${encodeURIComponent(content.contentId)}`, { method: 'DELETE' })
    selectedContentId.value = null
    await loadMateri()
  } catch (error) {
    pageError.value = error?.data?.statusMessage || 'Materi gagal dihapus.'
  }
}

</script>

<template>
  <div class="mx-auto flex max-w-5xl flex-col gap-5 pb-6">
    <header class="flex flex-wrap items-end justify-between gap-3">
      <div>
        <p class="text-[10px] font-bold uppercase tracking-[0.18em] text-primary">ICHIGO / PERPUSTAKAAN BELAJAR</p>
        <h1 class="mt-1 font-bebas text-4xl leading-none text-ink sm:text-5xl">MATERI</h1>
      </div>
      <div class="flex flex-wrap gap-2">
        <button type="button" class="inline-flex h-10 items-center gap-2 rounded-lg border-2 border-ink bg-surface px-3 text-xs font-bold uppercase manga-shadow-sm" @click="openFolderEditor()">
          <FolderPlus class="h-4 w-4" /> Folder
        </button>
        <button v-if="currentFolder?.slug === 'matematika'" type="button" class="inline-flex h-10 items-center gap-2 rounded-lg border-2 border-ink bg-manga-red-soft px-3 text-xs font-bold uppercase text-ink manga-shadow-sm" @click="openAiGenerator">
          <Sparkles class="h-4 w-4 text-primary" /> Buat Materi dengan AI
        </button>
        <button v-if="currentFolderId" type="button" class="inline-flex h-10 items-center gap-2 rounded-lg border-2 border-ink bg-primary px-3 text-xs font-bold uppercase text-on-primary manga-shadow-sm" @click="openContentEditor()">
          <Plus class="h-4 w-4" /> Materi
        </button>
      </div>
    </header>

    <p v-if="pageError" role="alert" class="rounded-lg border border-error/30 bg-error-container px-3 py-2 text-sm text-on-error-container">{{ pageError }}</p>
    <div v-if="loading" role="status" class="rounded-xl border-2 border-ink bg-surface p-5 text-sm text-ink-muted manga-shadow-sm">Memuat perpustakaan materi...</div>
    <template v-else>
      <nav aria-label="Breadcrumb Materi" class="flex flex-wrap items-center gap-1 text-xs font-bold uppercase">
        <button type="button" class="rounded px-2 py-1 text-ink-muted hover:bg-surface-container hover:text-ink" @click="goToBreadcrumb(-1)">Semua Materi</button>
        <template v-for="(folder, index) in breadcrumbs" :key="folder.folderId">
          <ChevronRight class="h-3.5 w-3.5 text-ink-muted" />
          <button
            type="button"
            :aria-current="index === breadcrumbs.length - 1 ? 'page' : undefined"
            :class="index === breadcrumbs.length - 1 ? 'bg-primary-fixed text-on-primary-fixed-variant' : 'text-ink-muted hover:bg-surface-container'"
            class="rounded px-2 py-1"
            @click="goToBreadcrumb(index)"
          >
            {{ folder.name }}
          </button>
        </template>
      </nav>

      <section v-if="selectedContent" class="rounded-xl border-2 border-ink bg-surface p-4 manga-shadow sm:p-6">
        <div class="mb-5 flex flex-wrap items-center justify-between gap-2 border-b border-ink/15 pb-3">
          <button type="button" class="inline-flex items-center gap-1 text-xs font-bold uppercase text-ink-muted hover:text-primary" @click="leaveContent">
            <ArrowLeft class="h-4 w-4" /> Kembali ke materi
          </button>
          <div v-if="draftPreview" class="flex flex-wrap gap-2">
            <button type="button" :disabled="aiActionBusy" class="rounded-lg border-2 border-ink bg-secondary px-3 py-2 text-xs font-bold text-on-secondary disabled:opacity-50" @click="approveAiDraft">
              <Check class="mr-1 inline h-4 w-4" /> {{ aiActionBusy ? 'Memproses...' : 'Approve' }}
            </button>
            <button type="button" :disabled="aiActionBusy" class="rounded-lg border-2 border-ink bg-surface-container px-3 py-2 text-xs font-bold text-ink disabled:opacity-50" @click="revisionOpen = !revisionOpen">
              Revisi
            </button>
            <button type="button" :disabled="aiActionBusy" class="rounded-lg border-2 border-ink bg-primary px-3 py-2 text-xs font-bold text-on-primary disabled:opacity-50" @click="declineAiDraft">
              Decline
            </button>
          </div>
          <div v-else class="flex gap-2">
            <button type="button" aria-label="Edit materi" class="rounded border border-ink/20 p-2 text-ink hover:bg-surface-container" @click="openContentEditor(selectedContent)"><Pencil class="h-4 w-4" /></button>
            <button type="button" aria-label="Hapus materi" class="rounded border border-ink/20 p-2 text-primary hover:bg-manga-red-soft" @click="deleteContent(selectedContent)"><Trash2 class="h-4 w-4" /></button>
          </div>
        </div>
        <p v-if="draftPreview" role="status" class="mb-5 rounded-lg border-2 border-ink bg-amber-muted/15 px-3 py-2 text-xs font-bold text-ink">
          PREVIEW DRAF AI · Belum masuk ke pustaka bersama. Tinjau rumus dan jawaban sebelum menyetujui.
        </p>
        <p v-else-if="selectedContent.contentData?.generatedBy === 'ai'" class="mb-5 rounded-lg border border-amber-muted/50 bg-amber-muted/15 px-3 py-2 text-xs font-bold text-ink">
          Materi dibuat dengan AI dan masih perlu diverifikasi.
        </p>
          <p class="text-[10px] font-bold uppercase tracking-widest text-primary">PELAJARAN</p>
          <h2 class="mt-1 font-bebas text-4xl text-ink">{{ selectedContent.title }}</h2>
          <p v-if="selectedContent.contentData?.intro" class="mt-3 max-w-3xl text-sm leading-relaxed text-ink-muted">{{ selectedContent.contentData.intro }}</p>
          <div v-if="selectedContent.contentData?.objectives?.length" class="mt-4 rounded-lg border border-ink/15 bg-surface-container-low p-3">
            <h3 class="font-condensed text-base font-bold text-ink">Tujuan belajar</h3>
            <ul class="mt-2 list-disc space-y-1 pl-5 text-sm text-ink-muted">
              <li v-for="(objective, index) in selectedContent.contentData.objectives" :key="index">{{ objective }}</li>
            </ul>
          </div>
          <div class="mt-6 flex flex-col gap-6">
            <article v-for="(block, index) in currentLessonBlocks" :key="`${block.type}-${index}`" class="border-t border-ink/10 pt-4">
              <template v-if="block.type === 'text'">
                <h3 class="font-condensed text-xl font-bold text-ink">{{ block.heading }}</h3>
                <p class="mt-2 max-w-3xl text-sm leading-relaxed text-ink-muted">{{ block.body }}</p>
              </template>
              <template v-else-if="block.type === 'formula'">
                <h3 class="font-condensed text-xl font-bold text-ink">{{ block.heading }}</h3>
                <p class="mt-3 inline-block rounded-lg border-2 border-ink bg-surface-container-low px-5 py-3 font-bebas text-3xl text-primary">{{ block.formula }}</p>
                <p v-if="block.caption" class="mt-2 text-xs text-ink-muted">{{ block.caption }}</p>
              </template>
              <template v-else-if="block.type === 'right_triangle'">
                <h3 class="font-condensed text-xl font-bold text-ink">Segitiga siku-siku</h3>
                <svg viewBox="0 0 300 210" role="img" aria-label="Ilustrasi segitiga siku-siku dengan sisi a, b dan c" class="mt-3 w-full max-w-sm rounded-lg border border-ink/15 bg-surface-container-low p-3">
                  <path d="M45 170 L245 170 L45 40 Z" fill="#ffdad8" fill-opacity=".72" stroke="#171717" stroke-width="4" />
                  <path d="M45 150 L65 150 L65 170" fill="none" stroke="#171717" stroke-width="2" />
                  <text x="135" y="195" text-anchor="middle" font-size="16" font-weight="700" fill="#171717">a = {{ block.labels?.a || 'a' }}</text>
                  <text x="24" y="105" text-anchor="middle" font-size="16" font-weight="700" fill="#171717">b = {{ block.labels?.b || 'b' }}</text>
                  <text x="161" y="92" text-anchor="middle" font-size="16" font-weight="700" fill="#ad2933">c = {{ block.labels?.c || 'c' }}</text>
                </svg>
              </template>
              <template v-else-if="block.type === 'example'">
                <h3 class="font-condensed text-xl font-bold text-ink">{{ block.heading }}</h3>
                <p class="mt-2 text-sm leading-relaxed text-ink">{{ block.question }}</p>
                <p class="mt-2 rounded-lg bg-surface-container-low p-3 font-mono text-sm text-ink">{{ block.solution }}</p>
                <p class="mt-2 text-sm font-bold text-primary">Jawaban: {{ block.answer }}</p>
              </template>
              <template v-else-if="block.type === 'steps'">
                <h3 class="font-condensed text-xl font-bold text-ink">{{ block.heading }}</h3>
                <ol class="mt-3 list-decimal space-y-2 pl-5 text-sm leading-relaxed text-ink-muted">
                  <li v-for="(step, stepIndex) in block.steps" :key="stepIndex">{{ step }}</li>
                </ol>
              </template>
              <template v-else-if="block.type === 'table'">
                <h3 class="font-condensed text-xl font-bold text-ink">{{ block.heading }}</h3>
                <div class="mt-3 overflow-x-auto rounded-lg border border-ink/20">
                  <table class="w-full min-w-[28rem] border-collapse text-left text-sm">
                    <thead class="bg-surface-container-low"><tr><th v-for="(header, headerIndex) in block.headers" :key="headerIndex" class="border-b border-ink/20 p-2 font-bold">{{ header }}</th></tr></thead>
                    <tbody><tr v-for="(row, rowIndex) in block.rows" :key="rowIndex" class="border-t border-ink/10"><td v-for="(cell, cellIndex) in row" :key="cellIndex" class="p-2 align-top">{{ cell }}</td></tr></tbody>
                  </table>
                </div>
              </template>
              <template v-else-if="block.type === 'practice'">
                <h3 class="font-condensed text-xl font-bold text-ink">{{ block.heading }}</h3>
                <ol class="mt-3 list-decimal space-y-4 pl-5">
                  <li v-for="(question, questionIndex) in block.questions || []" :key="questionIndex" class="pl-1">
                    <p class="text-sm leading-relaxed text-ink">{{ question.question }}</p>
                    <details v-if="question.answer || question.explanation" class="mt-2 text-xs">
                      <summary class="w-fit cursor-pointer font-bold text-primary">Lihat pembahasan</summary>
                      <p class="mt-2 text-ink-muted"><template v-if="question.answer">Jawaban: <strong>{{ question.answer }}</strong>. </template>{{ question.explanation }}</p>
                    </details>
                  </li>
                </ol>
              </template>
              <pre v-else class="overflow-x-auto rounded-lg bg-surface-container-low p-3 text-xs">{{ JSON.stringify(block, null, 2) }}</pre>
            </article>
          </div>
          <p v-if="selectedContent.contentData?.verificationNote" class="mt-5 rounded-lg border border-amber-muted/50 bg-amber-muted/15 p-3 text-xs leading-relaxed text-ink">{{ selectedContent.contentData.verificationNote }}</p>
          <form v-if="draftPreview && revisionOpen" class="mt-6 border-t-2 border-ink/15 pt-4" @submit.prevent="reviseAiDraft">
            <label class="block text-xs font-bold uppercase text-ink">Instruksi revisi<textarea v-model.trim="revisionInstructions" required maxlength="2000" rows="3" placeholder="Contoh: Perjelas determinan utama dan tambahkan satu contoh soal." class="mt-1 w-full rounded-lg border-2 border-ink/25 bg-surface-container px-3 py-2.5 text-sm font-normal normal-case"></textarea></label>
            <p v-if="revisionError" role="alert" class="mt-2 text-sm text-primary">{{ revisionError }}</p>
            <button type="submit" :disabled="aiActionBusy || !revisionInstructions.trim()" class="mt-3 rounded-lg border-2 border-ink bg-ink px-4 py-2.5 text-xs font-bold uppercase text-white disabled:opacity-50">{{ aiActionBusy ? 'Membuat revisi...' : 'Generate revisi' }}</button>
          </form>
      </section>

      <template v-else>
        <section v-if="childFolders.length" class="grid grid-cols-1 gap-4 pt-2 sm:grid-cols-2">
          <article v-for="(folder, index) in childFolders" :key="folder.folderId" class="group relative mt-2 min-w-0">
            <span aria-hidden="true" :class="index % 2 ? 'bg-surface-container' : 'bg-primary'" class="absolute -top-2 left-5 z-0 h-3 w-20 rounded-t border-2 border-b-0 border-ink"></span>
            <div class="relative flex h-full min-h-40 flex-col rounded-xl border-2 border-ink bg-surface p-3 manga-shadow-sm transition-transform group-hover:-translate-y-0.5">
              <button type="button" class="block flex-1 text-left" @click="openFolder(folder)">
                <span class="flex items-start justify-between gap-3">
                  <span class="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg border-2 border-ink bg-surface-container text-ink"><FolderOpen class="h-5 w-5" /></span>
                  <span class="rounded-md border border-ink/20 bg-surface-container-low px-2 py-1 text-[10px] font-bold text-ink-muted">{{ folderItemCount(folder) }} materi<span v-if="folderChildCount(folder)"> · {{ folderChildCount(folder) }} folder</span></span>
                </span>
                <span class="mt-4 block font-condensed text-xl font-bold leading-tight text-ink sm:text-2xl">{{ folder.name }}</span>
                <span class="mt-1 block line-clamp-2 text-xs leading-relaxed text-ink-muted">{{ folder.description || 'Buka folder untuk menjelajahi materi.' }}</span>
              </button>
              <div class="mt-3 flex items-center justify-between border-t border-ink/15 pt-2">
                <span class="text-[10px] font-bold uppercase tracking-wider text-ink-muted">Koleksi belajar</span>
                <span class="flex gap-1">
                  <button type="button" :aria-label="`Edit folder ${folder.name}`" class="rounded border border-ink/15 p-1.5 text-ink-muted hover:bg-surface-container hover:text-ink" @click="openFolderEditor(folder)"><Pencil class="h-4 w-4" /></button>
                  <button type="button" :aria-label="`Hapus folder ${folder.name}`" class="rounded border border-ink/15 p-1.5 text-ink-muted hover:bg-manga-red-soft hover:text-primary" @click="deleteFolder(folder)"><Trash2 class="h-4 w-4" /></button>
                  <button type="button" :aria-label="`Buka folder ${folder.name}`" class="rounded border-2 border-ink bg-primary p-1.5 text-on-primary" @click="openFolder(folder)"><ChevronRight class="h-4 w-4" /></button>
                </span>
              </div>
            </div>
          </article>
        </section>

        <section v-if="isMathematicsBranch && drafts.length && !draftPreview" class="rounded-xl border-2 border-ink bg-surface p-4 manga-shadow-sm">
          <h2 class="font-condensed text-lg font-bold text-ink">Draf AI · menunggu persetujuan</h2>
          <div class="mt-3 flex flex-col divide-y divide-ink/10">
            <button v-for="draft in drafts" :key="draft.draftId" type="button" class="flex items-center gap-3 py-3 text-left hover:bg-manga-red-soft/20" @click="openDraft(draft)">
              <Sparkles class="h-5 w-5 shrink-0 text-primary" />
              <span class="min-w-0 flex-1"><span class="block truncate font-bold text-ink">{{ draft.title }}</span><span class="block truncate text-xs text-ink-muted">{{ folderPath(draft.folderId) }} · {{ draft.topic }}</span></span>
              <span class="rounded border border-amber-muted/50 bg-amber-muted/15 px-2 py-1 text-[10px] font-bold uppercase text-ink">Preview</span>
              <ChevronRight class="h-4 w-4 shrink-0 text-ink-muted" />
            </button>
          </div>
        </section>

        <section v-if="folderContents.length" class="flex flex-col gap-3">
          <h2 class="font-condensed text-xl font-bold text-ink">Materi belajar</h2>
          <article v-for="content in folderContents" :key="content.contentId" class="flex items-center gap-3 rounded-xl border-2 border-ink bg-surface p-4 manga-shadow-sm">
            <button type="button" class="flex min-w-0 flex-1 items-center gap-3 text-left" @click="openContent(content)">
              <BookOpen class="h-5 w-5 shrink-0 text-primary" /><span class="min-w-0"><span class="block font-condensed text-lg font-bold text-ink">{{ content.title }}</span><span class="block truncate text-xs text-ink-muted">{{ content.contentData?.intro || 'Buka pelajaran dan latihan.' }}</span></span><ChevronRight class="ml-auto h-4 w-4 shrink-0 text-ink-muted" />
            </button>
            <button type="button" :aria-label="`Edit ${content.title}`" class="rounded p-2 text-ink-muted hover:bg-surface-container" @click="openContentEditor(content)"><Pencil class="h-4 w-4" /></button>
            <button type="button" :aria-label="`Hapus ${content.title}`" class="rounded p-2 text-ink-muted hover:bg-manga-red-soft" @click="deleteContent(content)"><Trash2 class="h-4 w-4" /></button>
          </article>
        </section>
        <p v-if="!childFolders.length && !folderContents.length" class="rounded-xl border border-dashed border-ink/25 bg-surface p-6 text-center text-sm text-ink-muted">Folder ini belum memiliki subfolder atau materi.</p>
      </template>
    </template>

    <div v-if="editorOpen" class="fixed inset-0 z-[80] flex items-center justify-center bg-ink/60 p-4" @click.self="!saving && (editorOpen = false)">
      <form class="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-xl border-2 border-ink bg-surface p-5 manga-shadow-lg" @submit.prevent="saveEditor">
        <div class="flex items-center justify-between"><h2 class="font-bebas text-2xl text-ink">{{ editorType === 'folder' ? editingId ? 'Edit folder' : 'Folder baru' : editingId ? 'Edit materi' : 'Materi baru' }}</h2><button type="button" aria-label="Tutup" :disabled="saving" @click="editorOpen = false"><X class="h-5 w-5" /></button></div>
        <template v-if="editorType === 'folder'">
          <label class="mt-4 block text-xs font-bold uppercase text-ink">Nama folder<input v-model.trim="form.name" required maxlength="100" class="mt-1 w-full rounded-lg border border-ink/25 bg-surface-container px-3 py-2.5 text-sm normal-case"></label>
          <label class="mt-3 block text-xs font-bold uppercase text-ink">Deskripsi<input v-model.trim="form.description" maxlength="500" class="mt-1 w-full rounded-lg border border-ink/25 bg-surface-container px-3 py-2.5 text-sm normal-case"></label>
        </template>
        <template v-else>
          <label class="mt-4 block text-xs font-bold uppercase text-ink">Folder tujuan<select v-model="form.folderId" required class="mt-1 w-full rounded-lg border border-ink/25 bg-surface-container px-3 py-2.5 text-sm normal-case"><option v-for="folder in folders" :key="folder.folderId" :value="folder.folderId">{{ [...breadcrumbs.map(item => item.name), folder.name].join(' / ') }}</option></select></label>
          <label class="mt-3 block text-xs font-bold uppercase text-ink">Judul pelajaran<input v-model.trim="form.title" required maxlength="180" class="mt-1 w-full rounded-lg border border-ink/25 bg-surface-container px-3 py-2.5 text-sm normal-case"></label>
          <label class="mt-3 block text-xs font-bold uppercase text-ink">Konten terstruktur (JSON)<textarea v-model="form.contentDataText" required rows="12" class="mt-1 w-full rounded-lg border border-ink/25 bg-surface-container px-3 py-2.5 font-mono text-xs normal-case"></textarea></label>
        </template>
        <p v-if="editorError" role="alert" class="mt-3 text-sm text-primary">{{ editorError }}</p>
        <button type="submit" :disabled="saving" class="mt-5 w-full rounded-lg border-2 border-ink bg-primary px-4 py-3 text-xs font-bold uppercase text-on-primary disabled:opacity-50">{{ saving ? 'Menyimpan...' : 'Simpan perubahan bersama' }}</button>
      </form>
    </div>

    <div v-if="aiGeneratorOpen" class="fixed inset-0 z-[80] flex items-center justify-center bg-ink/60 p-4" @click.self="!aiGenerating && (aiGeneratorOpen = false)">
      <form class="w-full max-w-xl rounded-xl border-2 border-ink bg-surface p-5 manga-shadow-lg" @submit.prevent="generateAiDraft">
        <div class="flex items-start justify-between gap-3">
          <div><p class="text-[10px] font-bold uppercase tracking-widest text-primary">DRAF PRIVATE · BELUM DIPUBLIKASIKAN</p><h2 class="mt-1 font-bebas text-3xl text-ink">Buat Materi dengan AI</h2></div>
          <button type="button" aria-label="Tutup generator AI" :disabled="aiGenerating" class="rounded p-1 text-ink-muted hover:bg-surface-container" @click="aiGeneratorOpen = false"><X class="h-5 w-5" /></button>
        </div>
        <label class="mt-5 block text-xs font-bold uppercase text-ink">Topik materi<input v-model.trim="aiTopic" required minlength="3" maxlength="120" placeholder="Contoh: Metode Cramer SPLDV" class="mt-1 w-full rounded-lg border-2 border-ink/25 bg-surface-container px-3 py-3 text-sm font-normal normal-case"></label>
        <label class="mt-3 block text-xs font-bold uppercase text-ink">Simpan ke folder<select v-model="aiFolderId" required class="mt-1 w-full rounded-lg border-2 border-ink/25 bg-surface-container px-3 py-3 text-sm font-normal normal-case"><option v-for="folder in mathematicsFolders" :key="folder.folderId" :value="folder.folderId">{{ folderPath(folder.folderId) }}</option></select></label>
        <p class="mt-3 text-xs leading-relaxed text-ink-muted">Hasil AI perlu diperiksa. Materi hanya menjadi konten bersama setelah kamu menekan Approve.</p>
        <p v-if="aiError" role="alert" class="mt-3 text-sm text-primary">{{ aiError }}</p>
        <div class="mt-5 flex flex-wrap justify-end gap-2">
          <button type="button" :disabled="aiGenerating" class="rounded-lg border-2 border-ink bg-surface-container px-4 py-2.5 text-xs font-bold uppercase" @click="aiGeneratorOpen = false">Batal</button>
          <button type="submit" :disabled="aiGenerating || !aiTopic.trim()" class="rounded-lg border-2 border-ink bg-primary px-4 py-2.5 text-xs font-bold uppercase text-on-primary disabled:opacity-50"><Sparkles class="mr-1 inline h-4 w-4" />{{ aiGenerating ? 'Menghasilkan...' : 'Generate preview' }}</button>
        </div>
      </form>
    </div>
  </div>
</template>
