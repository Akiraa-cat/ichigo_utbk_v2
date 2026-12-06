<script setup>
import { computed, onMounted, reactive, ref } from 'vue'
import { ArrowLeft, BookOpen, Check, ChevronRight, FolderOpen, FolderPlus, Pencil, Plus, Sparkles, Trash2, X, Sigma, LoaderCircle } from '@lucide/vue'
import { useApp } from '~/composables/useApp'
import MathExpression from '~/components/shared/MathExpression.vue'
import MathText from '~/components/shared/MathText.vue'
import SelectDropdown from '~/components/shared/SelectDropdown.vue'
import SafeSvgDiagram from '~/components/shared/SafeSvgDiagram.vue'
import { isEquationTableColumn } from '~/utils/materiText'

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
const versionPreview = ref(null)
const versions = ref([])
const versionsOpen = ref(false)
const versionsLoading = ref(false)
const versionsError = ref('')
const checkpointMasteryByContent = ref({})
const checkpointProgressError = ref('')
const checkpointMasteryLabels = {
  unlearned: 'Belum Diverifikasi',
  learning: 'Belum Diverifikasi',
  reinforcement: 'Perlu Penguatan',
  mastered: 'Terverifikasi',
}
const aiGeneratorOpen = ref(false)
const aiFolderId = ref('')
const aiTopic = ref('')
const aiDescription = ref('')
const aiDepth = ref('intermediate')
const aiLanguage = ref('Bahasa Indonesia')
const aiGenerating = ref(false)
const aiError = ref('')
const aiActionBusy = ref(false)
const revisionOpen = ref(false)
const revisionInstructions = ref('')
const revisionError = ref('')
const revisionScope = ref('whole')
const revisionSectionIndex = ref('0')
const equationOpen = ref(false)
const equationValue = ref('')
const equationMode = ref('block')
const equationError = ref('')
const moveDialogOpen = ref(false)
const contentBeingMoved = ref(null)
const moveTargetFolderId = ref('')
const movingContent = ref(false)
const moveError = ref('')
const { askConfirm, pushToast } = useApp()
const form = reactive({
  name: '',
  description: '',
  folderId: '',
  title: '',
  contentDataText: '{\n  "intro": "",\n  "blocks": []\n}',
})

const folderById = computed(() => new Map(folders.value.map(folder => [folder.folderId, folder])))
const currentFolder = computed(() => folderById.value.get(currentFolderId.value) || null)
const selectedContent = computed(() => draftPreview.value || versionPreview.value || contents.value.find(content => content.contentId === selectedContentId.value) || null)
const isVersionPreview = computed(() => Boolean(versionPreview.value))
const selectedManagedContent = computed(() => contents.value.find(content => content.contentId === selectedContentId.value)?.canManage || false)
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
const moveDestinationFolders = computed(() => folders.value.filter(folder => folder.folderId !== contentBeingMoved.value?.folderId))
const moveDestinationOptions = computed(() => moveDestinationFolders.value.map(folder => ({
  value: folder.folderId,
  label: folderPath(folder.folderId),
})))
const editorFolderOptions = computed(() => folders.value.map(folder => ({
  value: folder.folderId,
  label: folderPath(folder.folderId),
})))
const equationModeOptions = [
  { value: 'inline', label: 'Inline' },
  { value: 'block', label: 'Block' },
]
const aiDepthOptions = [
  { value: 'basic', label: 'Dasar' },
  { value: 'intermediate', label: 'Menengah' },
  { value: 'deep', label: 'Mendalam' },
]
const currentLessonBlocks = computed(() => Array.isArray(selectedContent.value?.contentData?.blocks)
  ? selectedContent.value.contentData.blocks
  : [])

function folderItemCount(folder) {
  return contents.value.filter(content => content.folderId === folder.folderId).length
}

function openRevision() {
  const context = selectedContent.value?.contentData?.generationContext
  versionsOpen.value = false
  revisionInstructions.value = ''
  revisionScope.value = 'whole'
  revisionSectionIndex.value = '0'
  aiDepth.value = context?.depth || 'intermediate'
  aiLanguage.value = context?.language || 'Bahasa Indonesia'
  revisionError.value = ''
  revisionOpen.value = true
}

async function loadVersions() {
  if (!selectedContent.value?.contentId || !selectedContent.value.canManage) return
  versionsLoading.value = true
  versionsError.value = ''
  try {
    const result = await $fetch(`/api/materi/contents/${encodeURIComponent(selectedContent.value.contentId)}/versions`)
    versions.value = result.versions
  } catch (error) {
    versionsError.value = error?.data?.statusMessage || 'Riwayat versi gagal dimuat.'
  } finally {
    versionsLoading.value = false
  }
}

async function toggleVersionHistory() {
  revisionOpen.value = false
  versionsOpen.value = !versionsOpen.value
  versionPreview.value = null
  if (versionsOpen.value) await loadVersions()
}

function openVersionPreview(version) {
  versionPreview.value = {
    ...version,
    contentId: selectedContentId.value,
    contentType: 'lesson',
    isVersionPreview: true,
  }
}

async function restoreVersion(version) {
  await askConfirm({
    title: 'Pulihkan Versi',
    description: `Versi ${version.versionNumber} akan menjadi materi aktif. Versi aktif saat ini tetap disimpan di riwayat.`,
    cancelLabel: 'Batal',
    confirmLabel: 'Pulihkan versi',
    onConfirm: async () => {
      try {
        await $fetch(`/api/materi/contents/${encodeURIComponent(selectedContentId.value)}/versions/${encodeURIComponent(version.versionId)}/restore`, { method: 'POST' })
        versionPreview.value = null
        await loadMateri()
        await loadVersions()
        pushToast({ type: 'success', title: 'Versi Dipulihkan', subtitle: 'Materi aktif telah diperbarui.' })
        return true
      } catch (error) {
        throw new Error(error?.data?.statusMessage || 'Versi materi gagal dipulihkan.')
      }
    },
  })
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

onMounted(async () => {
  await loadMateri()
  await loadCheckpointProgress()
})

async function loadCheckpointProgress() {
  checkpointProgressError.value = ''
  try {
    const progress = await $fetch('/api/checkpoints/progress')
    checkpointMasteryByContent.value = Object.fromEntries(progress
      .filter(item => item.contentId)
      .map(item => [item.contentId, {
        masteryStatus: item.masteryStatus,
        lastAccuracy: item.lastAccuracy,
        attempts: item.attempts,
      }]))
  } catch {
    checkpointProgressError.value = 'Status checkpoint materi belum dapat dimuat.'
  }
}

async function loadDrafts() {
  if (!currentFolderId.value) {
    drafts.value = []
    return
  }
  try {
    drafts.value = await $fetch('/api/materi/drafts', { query: { folderId: currentFolderId.value } })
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
  versionPreview.value = null
  versionsOpen.value = false
  selectedContentId.value = content.contentId
}

function openDraft(draft) {
  selectedContentId.value = null
  versionPreview.value = null
  versionsOpen.value = false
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
  if (versionPreview.value) {
    versionPreview.value = null
    return
  }
  selectedContentId.value = null
  versionsOpen.value = false
}

function openAiGenerator() {
  aiFolderId.value = currentFolderId.value || ''
  aiTopic.value = ''
  aiDescription.value = ''
  aiDepth.value = 'intermediate'
  aiLanguage.value = 'Bahasa Indonesia'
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
      body: {
        folderId: aiFolderId.value,
        topic: aiTopic.value,
        description: aiDescription.value,
        depth: aiDepth.value,
        language: aiLanguage.value,
      },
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
  if ((!draftPreview.value && !selectedContent.value) || aiActionBusy.value) return
  aiActionBusy.value = true
  revisionError.value = ''
  try {
    const revised = draftPreview.value
      ? await $fetch(`/api/materi/drafts/${encodeURIComponent(draftPreview.value.draftId)}`, {
          method: 'PUT',
          body: { instructions: revisionInstructions.value },
        })
      : await $fetch('/api/materi/drafts', {
          method: 'POST',
          body: {
            folderId: selectedContent.value.folderId,
            sourceContentId: selectedContent.value.contentId,
            revisionScope: revisionScope.value,
            ...(revisionScope.value === 'section' ? { sectionIndex: revisionSectionIndex.value } : {}),
            instructions: revisionInstructions.value,
            depth: aiDepth.value,
            language: aiLanguage.value,
          },
        })
    drafts.value = drafts.value.map(item => item.draftId === revised.draftId ? revised : item)
    if (!drafts.value.some(item => item.draftId === revised.draftId)) drafts.value.unshift(revised)
    revisionOpen.value = false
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
  if (editorType.value === 'content' && (!form.folderId || !form.title.trim())) {
    editorError.value = 'Pilih folder tujuan dan isi judul pelajaran terlebih dahulu.'
    return
  }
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
  await askConfirm({
    title: 'Hapus Folder',
    description: `Folder “${folder.name}” beserta isi dan subfoldernya akan dihapus. Tindakan ini tidak dapat dibatalkan.`,
    cancelLabel: 'Batal',
    confirmLabel: 'Hapus folder',
    onConfirm: async () => {
      try {
        await $fetch(`/api/materi/folders/${encodeURIComponent(folder.folderId)}`, { method: 'DELETE' })
        if (currentFolderId.value === folder.folderId) goToBreadcrumb(-1)
        await loadMateri()
        pushToast({ type: 'success', title: 'Folder Dihapus', subtitle: `Folder “${folder.name}” berhasil dihapus.` })
        return true
      } catch (error) {
        throw new Error(error?.data?.statusMessage || 'Folder gagal dihapus.')
      }
    },
  })
}

async function deleteContent(content) {
  await askConfirm({
    title: 'Hapus Materi',
    description: `Materi “${content.title}” akan dihapus. Tindakan ini tidak dapat dibatalkan.`,
    cancelLabel: 'Batal',
    confirmLabel: 'Hapus materi',
    onConfirm: async () => {
      try {
        await $fetch(`/api/materi/contents/${encodeURIComponent(content.contentId)}`, { method: 'DELETE' })
        selectedContentId.value = null
        await loadMateri()
        pushToast({ type: 'success', title: 'Materi Dihapus', subtitle: `Materi “${content.title}” berhasil dihapus.` })
        return true
      } catch (error) {
        throw new Error(error?.data?.statusMessage || 'Materi gagal dihapus.')
      }
    },
  })
}

function openMoveDialog(content) {
  contentBeingMoved.value = content
  moveTargetFolderId.value = moveDestinationFolders.value[0]?.folderId || ''
  moveError.value = ''
  moveDialogOpen.value = true
}

function closeMoveDialog() {
  if (movingContent.value) return
  moveDialogOpen.value = false
  contentBeingMoved.value = null
  moveTargetFolderId.value = ''
  moveError.value = ''
}

async function moveContentToFolder() {
  const content = contentBeingMoved.value
  const destination = folderById.value.get(moveTargetFolderId.value)
  if (movingContent.value || !content || !destination) {
    moveError.value = 'Pilih folder tujuan yang valid.'
    return
  }
  if (destination.folderId === content.folderId) {
    moveError.value = 'Materi sudah berada di folder tersebut.'
    return
  }

  movingContent.value = true
  moveError.value = ''
  try {
    await $fetch(`/api/materi/contents/${encodeURIComponent(content.contentId)}`, {
      method: 'PUT',
      body: {
        folderId: destination.folderId,
        contentType: content.contentType || 'lesson',
        title: content.title,
        contentData: content.contentData || {},
      },
    })
    const shouldOpenDestination = selectedContentId.value === content.contentId
    if (shouldOpenDestination) currentFolderId.value = destination.folderId
    await loadMateri()
    if (shouldOpenDestination) {
      openContent(contents.value.find(item => item.contentId === content.contentId) || content)
      await loadDrafts()
    }
    moveDialogOpen.value = false
    contentBeingMoved.value = null
    pushToast({
      type: 'success',
      title: 'Materi Dipindahkan',
      subtitle: `“${content.title}” dipindahkan ke ${folderPath(destination.folderId)}.`,
    })
  } catch (error) {
    moveError.value = error?.data?.statusMessage || 'Materi gagal dipindahkan. Coba lagi.'
  } finally {
    movingContent.value = false
  }
}

function openEquationEditor() {
  equationValue.value = ''
  equationMode.value = 'block'
  equationError.value = ''
  equationOpen.value = true
}

function insertEquation() {
  let contentData
  try {
    contentData = JSON.parse(form.contentDataText)
  } catch {
    equationError.value = 'Simpan atau perbaiki JSON konten sebelum menyisipkan persamaan.'
    return
  }
  if (!equationValue.value.trim()) {
    equationError.value = 'Masukkan ekspresi LaTeX terlebih dahulu.'
    return
  }
  if (!contentData || typeof contentData !== 'object' || Array.isArray(contentData)) {
    equationError.value = 'Struktur konten harus berupa objek JSON.'
    return
  }
  if (equationMode.value === 'inline') {
    if (contentData.intro !== undefined && typeof contentData.intro !== 'string') {
      equationError.value = 'Field intro harus berupa teks sebelum menambahkan persamaan inline.'
      return
    }
    contentData.intro = `${contentData.intro || ''}${contentData.intro ? ' ' : ''}\\(${equationValue.value.trim()}\\)`
  } else {
    if (contentData.blocks === undefined) contentData.blocks = []
    if (!Array.isArray(contentData.blocks)) {
      equationError.value = 'Field blocks harus berupa array sebelum menambahkan persamaan block.'
      return
    }
    contentData.blocks.push({
      type: 'formula',
      heading: 'Persamaan',
      formula: equationValue.value.trim(),
    })
  }
  form.contentDataText = JSON.stringify(contentData, null, 2)
  equationOpen.value = false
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
        <button v-if="currentFolderId" type="button" class="inline-flex h-10 items-center gap-2 rounded-lg border-2 border-ink bg-manga-red-soft px-3 text-xs font-bold uppercase text-ink manga-shadow-sm" @click="openAiGenerator">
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
          <div v-if="isVersionPreview" class="flex gap-2">
            <button type="button" class="rounded-lg border-2 border-ink bg-surface-container px-3 py-2 text-xs font-bold text-ink" @click="versionPreview = null">Kembali ke versi aktif</button>
          </div>
          <div v-else-if="!draftPreview" class="flex flex-wrap gap-2">
            <button v-if="selectedContent.canManage" type="button" aria-label="Edit materi" class="rounded border border-ink/20 p-2 text-ink hover:bg-surface-container" @click="openContentEditor(selectedContent)"><Pencil class="h-4 w-4" /></button>
            <button v-if="selectedContent.canManage" type="button" aria-label="Pindahkan materi ke folder" class="rounded border border-ink/20 p-2 text-ink-muted hover:bg-manga-red-soft hover:text-primary" @click="openMoveDialog(selectedContent)"><FolderOpen class="h-4 w-4" /></button>
            <button v-if="selectedContent.canManage" type="button" aria-label="Hapus materi" class="rounded border border-ink/20 p-2 text-primary hover:bg-manga-red-soft" @click="deleteContent(selectedContent)"><Trash2 class="h-4 w-4" /></button>
          </div>
        </div>
        <p v-if="draftPreview" role="status" class="mb-5 rounded-lg border-2 border-ink bg-amber-muted/15 px-3 py-2 text-xs font-bold text-ink">
          PREVIEW DRAF AI · Belum masuk ke perpustakaanmu. Tinjau isi dan rumus sebelum menyetujui.
        </p>
        <p v-if="draftPreview?.contentData?.mathReviewStatus === 'review_required'" role="alert" class="mb-5 rounded-lg border border-primary/40 bg-manga-red-soft p-3 text-xs font-bold text-primary">
          Notasi matematika pada materi ini membutuhkan revisi. Materi belum dapat disetujui.
        </p>
        <p v-else-if="isVersionPreview" role="status" class="mb-5 rounded-lg border-2 border-ink bg-amber-muted/15 px-3 py-2 text-xs font-bold text-ink">
          PREVIEW VERSI {{ selectedContent.versionNumber }} · Materi aktif belum berubah.
        </p>
        <p v-else-if="selectedContent.contentData?.generatedBy === 'ai'" class="mb-5 rounded-lg border border-amber-muted/50 bg-amber-muted/15 px-3 py-2 text-xs font-bold text-ink">
          Materi dibuat dengan AI dan masih perlu diperiksa secara isi.
        </p>
          <p class="text-[10px] font-bold uppercase tracking-widest text-primary">PELAJARAN</p>
          <h2 class="mt-1 font-bebas text-4xl text-ink">{{ selectedContent.title }}</h2>
          <MathText v-if="selectedContent.contentData?.intro" :value="selectedContent.contentData.intro" block class="mt-3 max-w-3xl text-sm leading-relaxed text-ink-muted" />
          <div v-if="selectedContent.contentData?.objectives?.length" class="mt-4 rounded-lg border border-ink/15 bg-surface-container-low p-3">
            <h3 class="font-condensed text-base font-bold text-ink">Tujuan belajar</h3>
            <ul class="mt-2 list-disc space-y-1 pl-5 text-sm text-ink-muted">
              <li v-for="(objective, index) in selectedContent.contentData.objectives" :key="index"><MathText :value="objective" /></li>
            </ul>
          </div>
          <div class="mt-6 flex flex-col gap-6">
            <article v-for="(block, index) in currentLessonBlocks" :key="`${block.type}-${index}`" class="border-t border-ink/10 pt-4">
              <template v-if="block.type === 'text'">
                <h3 class="font-condensed text-xl font-bold text-ink">{{ block.heading }}</h3>
                <MathText :value="block.body" block class="mt-2 max-w-3xl text-sm leading-relaxed text-ink-muted" />
              </template>
              <template v-else-if="block.type === 'formula'">
                <h3 class="font-condensed text-xl font-bold text-ink">{{ block.heading }}</h3>
                <div class="mt-3 min-w-0 max-w-full rounded-lg border-2 border-ink bg-surface-container-low px-3 py-3 text-center text-xl text-primary sm:px-5">
                  <MathExpression :value="block.formula" display />
                </div>
                <MathText v-if="block.caption" :value="block.caption" block class="mt-2 text-xs text-ink-muted" />
              </template>
              <template v-else-if="block.type === 'diagram'">
                <h3 class="font-condensed text-xl font-bold text-ink">{{ block.heading }}</h3>
                <SafeSvgDiagram :source="block.svg" class="mt-3 w-full max-w-2xl overflow-hidden rounded-lg border border-ink/15 bg-surface-container-low p-3" />
                <MathText v-if="block.caption" :value="block.caption" block class="mt-2 text-xs text-ink-muted" />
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
                <MathText :value="block.question" block class="mt-2 text-sm leading-relaxed text-ink" />
                <MathText :value="block.solution" block class="mt-2 min-w-0 max-w-full rounded-lg bg-surface-container-low p-3 text-sm text-ink" />
                <div class="mt-2 flex gap-1 text-sm font-bold text-primary"><span>Jawaban:</span><MathText :value="block.answer" /></div>
              </template>
              <template v-else-if="block.type === 'steps'">
                <h3 class="font-condensed text-xl font-bold text-ink">{{ block.heading }}</h3>
                <ol class="mt-3 list-decimal space-y-2 pl-5 text-sm leading-relaxed text-ink-muted">
                  <li v-for="(step, stepIndex) in block.steps" :key="stepIndex"><MathText :value="step" /></li>
                </ol>
              </template>
              <template v-else-if="block.type === 'table'">
                <h3 class="font-condensed text-xl font-bold text-ink">{{ block.heading }}</h3>
                <div class="mt-3 max-w-full overflow-hidden rounded-lg border border-ink/20">
                  <table class="w-full table-fixed border-collapse text-left text-sm">
                    <thead class="bg-surface-container-low"><tr><th v-for="(header, headerIndex) in block.headers" :key="headerIndex" class="break-words border-b border-ink/20 p-2 font-bold"><MathText :value="header" /></th></tr></thead>
                    <tbody><tr v-for="(row, rowIndex) in block.rows" :key="rowIndex" class="border-t border-ink/10"><td v-for="(cell, cellIndex) in row" :key="cellIndex" class="break-words p-2 align-top"><MathExpression v-if="isEquationTableColumn(block.headers, cellIndex)" :value="cell" display /><MathText v-else :value="cell" /></td></tr></tbody>
                  </table>
                </div>
              </template>
              <template v-else-if="block.type === 'practice'">
                <h3 class="font-condensed text-xl font-bold text-ink">{{ block.heading }}</h3>
                <ol class="mt-3 list-decimal space-y-4 pl-5">
                  <li v-for="(question, questionIndex) in block.questions || []" :key="questionIndex" class="pl-1">
                    <MathText :value="question.question" block class="text-sm leading-relaxed text-ink" />
                    <details v-if="question.answer || question.explanation" class="mt-2 text-xs">
                      <summary class="w-fit cursor-pointer font-bold text-primary">Lihat pembahasan</summary>
                      <p class="mt-2 text-ink-muted"><template v-if="question.answer">Jawaban: <strong><MathText :value="question.answer" /></strong>. </template><MathText :value="question.explanation || ''" /></p>
                    </details>
                  </li>
                </ol>
              </template>
              <template v-else-if="block.type === 'conversation'">
                <h3 class="font-condensed text-xl font-bold text-ink">{{ block.heading }}</h3>
                <ol class="mt-3 flex flex-col gap-2">
                  <li v-for="(line, lineIndex) in block.dialogue || []" :key="lineIndex" class="rounded-lg border border-ink/15 bg-surface-container-low p-3">
                    <p class="text-[10px] font-bold uppercase tracking-wider text-primary">{{ line.speaker }}</p>
                    <MathText :value="line.text" block class="mt-1 text-sm leading-relaxed text-ink" />
                  </li>
                </ol>
                <MathText v-if="block.notes" :value="block.notes" block class="mt-3 text-xs leading-relaxed text-ink-muted" />
              </template>
              <template v-else-if="block.type === 'case_study'">
                <h3 class="font-condensed text-xl font-bold text-ink">{{ block.heading }}</h3>
                <MathText :value="block.scenario" block class="mt-2 rounded-lg bg-surface-container-low p-3 text-sm leading-relaxed text-ink" />
                <h4 class="mt-3 text-xs font-bold uppercase tracking-wider text-primary">Analisis</h4>
                <MathText :value="block.analysis" block class="mt-1 text-sm leading-relaxed text-ink-muted" />
                <MathText v-if="block.conclusion" :value="block.conclusion" block class="mt-3 border-l-2 border-primary pl-3 text-sm font-bold text-ink" />
              </template>
              <pre v-else class="overflow-x-auto rounded-lg bg-surface-container-low p-3 text-xs">{{ JSON.stringify(block, null, 2) }}</pre>
            </article>
          </div>
          <MathText v-if="selectedContent.contentData?.verificationNote" :value="selectedContent.contentData.verificationNote" block class="mt-5 rounded-lg border border-amber-muted/50 bg-amber-muted/15 p-3 text-xs leading-relaxed text-ink" />
          <div v-if="!draftPreview && !isVersionPreview" class="mt-5 grid grid-cols-1 gap-2 border-t border-ink/15 pt-4 sm:grid-cols-2">
            <button type="button" class="min-h-11 rounded-lg border-2 border-ink bg-manga-red-soft px-4 py-2.5 text-xs font-bold uppercase text-ink" @click="openRevision">
              Revisi
            </button>
            <button v-if="selectedManagedContent" type="button" class="min-h-11 rounded-lg border-2 border-ink bg-surface-container px-4 py-2.5 text-xs font-bold uppercase text-ink" @click="toggleVersionHistory">
              {{ versionsOpen ? 'Tutup riwayat versi' : 'Riwayat versi' }}
            </button>
          </div>
          <form v-if="revisionOpen && !isVersionPreview" class="mt-3 border-t-2 border-ink/15 pt-4" @submit.prevent="reviseAiDraft">
            <p v-if="!selectedContent.canManage" class="mb-3 rounded-lg border border-ink/15 bg-surface-container-low p-3 text-xs leading-relaxed text-ink-muted">Materi asal bersifat baca-saja. Setelah disetujui, hasil revisi akan menjadi salinan pribadi dan tidak mengubah materi asal.</p>
            <label class="block text-xs font-bold uppercase text-ink">Cakupan revisi
              <SelectDropdown v-model="revisionScope" :options="[{ value: 'whole', label: 'Seluruh materi' }, { value: 'section', label: 'Bagian tertentu' }]" label="Cakupan revisi" />
            </label>
            <label v-if="revisionScope === 'section'" class="mt-3 block text-xs font-bold uppercase text-ink">Bagian
              <SelectDropdown v-model="revisionSectionIndex" :options="currentLessonBlocks.map((block, index) => ({ value: String(index), label: block.heading || `Bagian ${index + 1}` }))" label="Pilih bagian materi" />
            </label>
            <label class="mt-3 block text-xs font-bold uppercase text-ink">Instruksi revisi<textarea v-model.trim="revisionInstructions" required maxlength="2000" rows="3" placeholder="Contoh: Jelaskan kembali dengan lebih sederhana dan tambahkan contoh yang relevan." class="mt-1 w-full rounded-lg border-2 border-ink/25 bg-surface-container px-3 py-2.5 text-sm font-normal normal-case"></textarea></label>
            <p v-if="revisionError" role="alert" class="mt-2 text-sm text-primary">{{ revisionError }}</p>
            <button type="submit" :disabled="aiActionBusy || !revisionInstructions.trim()" class="mt-3 rounded-lg border-2 border-ink bg-ink px-4 py-2.5 text-xs font-bold uppercase text-white disabled:opacity-50">{{ aiActionBusy ? 'Membuat revisi...' : 'Generate revisi' }}</button>
          </form>
          <section v-if="versionsOpen && selectedManagedContent && !draftPreview" class="mt-6 rounded-xl border-2 border-ink bg-surface-container-low p-4">
            <div class="flex items-start justify-between gap-3">
              <div><p class="text-[10px] font-bold uppercase tracking-widest text-primary">ARSIP MATERI</p><h3 class="mt-1 font-condensed text-lg font-bold text-ink">Riwayat versi</h3></div>
              <button type="button" class="text-xs font-bold text-ink-muted hover:text-primary" @click="versionsOpen = false">Tutup</button>
            </div>
            <p v-if="versionsLoading" role="status" class="mt-3 text-sm text-ink-muted">Memuat riwayat versi...</p>
            <p v-else-if="versionsError" role="alert" class="mt-3 text-sm text-primary">{{ versionsError }}</p>
            <p v-else-if="!versions.length" class="mt-3 text-sm text-ink-muted">Belum ada versi sebelumnya. Versi pertama akan tersimpan saat materi direvisi.</p>
            <ol v-else class="mt-3 divide-y divide-ink/10">
              <li v-for="version in versions" :key="version.versionId" class="flex flex-wrap items-center gap-3 py-3">
                <span class="min-w-0 flex-1">
                  <strong class="block text-sm text-ink">Versi {{ version.versionNumber }} · {{ version.title }}</strong>
                  <span class="block text-xs text-ink-muted">{{ new Date(version.createdAt).toLocaleString('id-ID') }} · {{ version.changeSummary }}</span>
                </span>
                <button type="button" class="rounded border border-ink/20 px-2.5 py-1.5 text-xs font-bold text-ink" @click="openVersionPreview(version)">Lihat</button>
                <button type="button" class="rounded border border-primary/40 px-2.5 py-1.5 text-xs font-bold text-primary" @click="restoreVersion(version)">Pulihkan</button>
              </li>
            </ol>
          </section>
          <section v-if="!draftPreview && !isVersionPreview" class="mt-7 rounded-xl border-2 border-ink bg-surface-container-low p-4 manga-shadow-sm">
            <div class="flex flex-wrap items-start justify-between gap-3">
              <div>
                <p class="text-[10px] font-bold uppercase tracking-widest text-primary">CEK PEMAHAMAN</p>
                <h3 class="mt-1 font-condensed text-xl font-bold text-ink">Concept Checkpoint</h3>
                <p class="mt-1 max-w-xl text-xs leading-relaxed text-ink-muted">Lima soal baru berjenjang dibuat dari bab ini. Hasil evaluasi tersimpan di akunmu.</p>
                <p class="mt-2 text-xs font-bold text-ink">
                  Status: {{ checkpointMasteryLabels[checkpointMasteryByContent[selectedContent.contentId]?.masteryStatus || 'unlearned'] || checkpointMasteryByContent[selectedContent.contentId]?.masteryStatus || 'Belum Diverifikasi' }}
                  <span v-if="checkpointMasteryByContent[selectedContent.contentId]?.lastAccuracy != null"> · Terakhir {{ checkpointMasteryByContent[selectedContent.contentId]?.lastAccuracy }}%</span>
                </p>
                <p v-if="checkpointProgressError" role="status" class="mt-2 text-xs text-primary">{{ checkpointProgressError }}</p>
              </div>
              <NuxtLink :to="{ path: '/checkpoint', query: { contentId: selectedContent.contentId } }" class="inline-flex items-center gap-2 rounded-lg border-2 border-ink bg-primary px-4 py-2.5 text-xs font-bold uppercase text-on-primary">
                <Sparkles class="h-4 w-4" /> Mulai checkpoint
              </NuxtLink>
            </div>
          </section>
          <div v-if="draftPreview" class="mt-6 grid grid-cols-1 gap-2 border-t-2 border-ink/15 pt-4 sm:grid-cols-3">
            <button type="button" :disabled="aiActionBusy || draftPreview.contentData?.mathReviewStatus === 'review_required'" class="inline-flex min-h-11 items-center justify-center gap-1.5 rounded-lg border-2 border-ink bg-secondary px-4 py-2.5 text-xs font-bold uppercase text-on-secondary disabled:opacity-50" @click="approveAiDraft">
              <Check class="h-4 w-4" />
              {{ aiActionBusy ? 'Memproses...' : draftPreview.contentData?.mathReviewStatus === 'review_required' ? 'Rumus perlu revisi' : 'Setujui' }}
            </button>
            <button type="button" :disabled="aiActionBusy" class="min-h-11 rounded-lg border-2 border-ink bg-surface-container px-4 py-2.5 text-xs font-bold uppercase text-ink disabled:opacity-50" @click="revisionOpen = !revisionOpen">
              Revisi
            </button>
            <button type="button" :disabled="aiActionBusy" class="min-h-11 rounded-lg border-2 border-ink bg-primary px-4 py-2.5 text-xs font-bold uppercase text-on-primary disabled:opacity-50" @click="declineAiDraft">
              Tolak
            </button>
          </div>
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
                  <button v-if="folder.canManage" type="button" :aria-label="`Edit folder ${folder.name}`" class="rounded border border-ink/15 p-1.5 text-ink-muted hover:bg-surface-container hover:text-ink" @click="openFolderEditor(folder)"><Pencil class="h-4 w-4" /></button>
                  <button v-if="folder.canManage" type="button" :aria-label="`Hapus folder ${folder.name}`" class="rounded border border-ink/15 p-1.5 text-ink-muted hover:bg-manga-red-soft hover:text-primary" @click="deleteFolder(folder)"><Trash2 class="h-4 w-4" /></button>
                  <button type="button" :aria-label="`Buka folder ${folder.name}`" class="rounded border-2 border-ink bg-primary p-1.5 text-on-primary" @click="openFolder(folder)"><ChevronRight class="h-4 w-4" /></button>
                </span>
              </div>
            </div>
          </article>
        </section>

        <section v-if="drafts.length && !draftPreview" class="rounded-xl border-2 border-ink bg-surface p-4 manga-shadow-sm">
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
            <button v-if="content.canManage" type="button" :aria-label="`Edit ${content.title}`" class="rounded p-2 text-ink-muted hover:bg-surface-container" @click="openContentEditor(content)"><Pencil class="h-4 w-4" /></button>
            <button v-if="content.canManage" type="button" :aria-label="`Pindahkan ${content.title} ke folder`" class="rounded p-2 text-ink-muted hover:bg-manga-red-soft hover:text-primary" @click="openMoveDialog(content)"><FolderOpen class="h-4 w-4" /></button>
            <button v-if="content.canManage" type="button" :aria-label="`Hapus ${content.title}`" class="rounded p-2 text-ink-muted hover:bg-manga-red-soft" @click="deleteContent(content)"><Trash2 class="h-4 w-4" /></button>
          </article>
        </section>
        <p v-if="!childFolders.length && !folderContents.length && !drafts.length" class="rounded-xl border border-dashed border-ink/25 bg-surface p-6 text-center text-sm text-ink-muted">Folder ini belum memiliki subfolder atau materi.</p>
      </template>
    </template>

    <div v-if="moveDialogOpen" class="fixed inset-0 z-[85] flex items-center justify-center bg-ink/60 p-4" @click.self="closeMoveDialog" @keydown.esc="closeMoveDialog">
      <form role="dialog" aria-modal="true" aria-labelledby="move-dialog-title" class="w-full max-w-md rounded-xl border-2 border-ink bg-surface p-5 manga-shadow-lg" @submit.prevent="moveContentToFolder">
        <div class="flex items-start justify-between gap-3">
          <div>
            <p class="text-[10px] font-bold uppercase tracking-widest text-primary">PINDAHKAN MATERI</p>
            <h2 id="move-dialog-title" class="mt-1 font-bebas text-2xl text-ink">Pilih Folder Tujuan</h2>
          </div>
          <button type="button" aria-label="Tutup dialog pindahkan materi" :disabled="movingContent" class="rounded p-1 text-ink-muted hover:bg-surface-container disabled:opacity-50" @click="closeMoveDialog"><X class="h-5 w-5" /></button>
        </div>
        <p class="mt-4 rounded-lg border border-ink/15 bg-surface-container-low p-3 text-sm font-bold text-ink">{{ contentBeingMoved?.title }}</p>
        <label class="mt-4 block text-xs font-bold uppercase text-ink">Folder tujuan
          <SelectDropdown v-model="moveTargetFolderId" :options="moveDestinationOptions" label="Folder tujuan" placeholder="Pilih folder" searchable :disabled="movingContent || !moveDestinationFolders.length" />
        </label>
        <p class="mt-3 text-xs leading-relaxed text-ink-muted">Materi akan dipindahkan ke folder tujuan milikmu atau folder bersama yang dapat diakses.</p>
        <p v-if="moveError" role="alert" class="mt-3 text-sm text-primary">{{ moveError }}</p>
        <div class="mt-5 flex justify-end gap-2 border-t border-ink/10 pt-4">
          <button type="button" :disabled="movingContent" class="rounded-lg border border-ink/25 bg-surface-container px-4 py-2.5 text-xs font-bold uppercase text-ink disabled:opacity-50" @click="closeMoveDialog">Batal</button>
          <button type="submit" :disabled="movingContent || !moveTargetFolderId" class="inline-flex items-center gap-1.5 rounded-lg border-2 border-ink bg-primary px-4 py-2.5 text-xs font-bold uppercase text-on-primary disabled:cursor-wait disabled:opacity-50">
            <LoaderCircle v-if="movingContent" class="h-3.5 w-3.5 animate-spin" />
            <FolderOpen v-else class="h-3.5 w-3.5" />
            {{ movingContent ? 'Memindahkan...' : 'Pindahkan' }}
          </button>
        </div>
      </form>
    </div>

    <div v-if="editorOpen" class="fixed inset-0 z-[80] flex items-center justify-center bg-ink/60 p-4" @click.self="!saving && (editorOpen = false)">
      <form class="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-xl border-2 border-ink bg-surface p-5 manga-shadow-lg" @submit.prevent="saveEditor">
        <div class="flex items-center justify-between"><h2 class="font-bebas text-2xl text-ink">{{ editorType === 'folder' ? editingId ? 'Edit folder' : 'Folder baru' : editingId ? 'Edit materi' : 'Materi baru' }}</h2><button type="button" aria-label="Tutup" :disabled="saving" @click="editorOpen = false"><X class="h-5 w-5" /></button></div>
        <template v-if="editorType === 'folder'">
          <label class="mt-4 block text-xs font-bold uppercase text-ink">Nama folder<input v-model.trim="form.name" required maxlength="100" class="mt-1 w-full rounded-lg border border-ink/25 bg-surface-container px-3 py-2.5 text-sm normal-case"></label>
          <label class="mt-3 block text-xs font-bold uppercase text-ink">Deskripsi<input v-model.trim="form.description" maxlength="500" class="mt-1 w-full rounded-lg border border-ink/25 bg-surface-container px-3 py-2.5 text-sm normal-case"></label>
        </template>
        <template v-else>
          <label class="mt-4 block text-xs font-bold uppercase text-ink">Folder tujuan
            <SelectDropdown v-model="form.folderId" :options="editorFolderOptions" label="Folder tujuan materi" searchable />
          </label>
          <label class="mt-3 block text-xs font-bold uppercase text-ink">Judul pelajaran<input v-model.trim="form.title" required maxlength="180" class="mt-1 w-full rounded-lg border border-ink/25 bg-surface-container px-3 py-2.5 text-sm normal-case"></label>
          <div class="mt-3 flex items-center justify-between gap-2">
            <label for="materi-json" class="text-xs font-bold uppercase text-ink">Konten terstruktur (JSON)</label>
            <button type="button" class="inline-flex items-center gap-1.5 rounded-lg border border-ink/25 bg-surface-container px-2.5 py-1.5 text-xs font-bold text-ink hover:bg-manga-red-soft" @click="openEquationEditor">
              <Sigma class="h-4 w-4 text-primary" /> Equation
            </button>
          </div>
          <textarea id="materi-json" v-model="form.contentDataText" required rows="12" class="mt-1 w-full rounded-lg border border-ink/25 bg-surface-container px-3 py-2.5 font-mono text-xs normal-case"></textarea>
        </template>
        <p v-if="editorError" role="alert" class="mt-3 text-sm text-primary">{{ editorError }}</p>
        <button type="submit" :disabled="saving" class="mt-5 w-full rounded-lg border-2 border-ink bg-primary px-4 py-3 text-xs font-bold uppercase text-on-primary disabled:opacity-50">{{ saving ? 'Menyimpan...' : 'Simpan perubahan' }}</button>
      </form>
    </div>

    <div v-if="equationOpen" class="fixed inset-0 z-[90] flex items-center justify-center bg-ink/60 p-4" @click.self="equationOpen = false">
      <section role="dialog" aria-modal="true" aria-labelledby="equation-title" class="max-h-[90vh] w-full max-w-xl overflow-y-auto rounded-xl border-2 border-ink bg-surface p-5 manga-shadow-lg">
        <div class="flex items-start justify-between gap-3">
          <div><p class="text-[10px] font-bold uppercase tracking-widest text-primary">EDITOR PERSAMAAN</p><h2 id="equation-title" class="mt-1 font-bebas text-2xl text-ink">Equation</h2></div>
          <button type="button" aria-label="Tutup editor equation" class="rounded p-1 text-ink-muted hover:bg-surface-container" @click="equationOpen = false"><X class="h-5 w-5" /></button>
        </div>
        <label class="mt-4 block text-xs font-bold uppercase text-ink">Mode persamaan
          <SelectDropdown v-model="equationMode" :options="equationModeOptions" label="Mode persamaan" />
        </label>
        <label class="mt-3 block text-xs font-bold uppercase text-ink">Ekspresi LaTeX
          <textarea v-model="equationValue" rows="4" spellcheck="false" placeholder="Contoh: x = \frac{D_x}{D}" class="mt-1 w-full rounded-lg border border-ink/25 bg-surface-container px-3 py-2.5 font-mono text-sm normal-case"></textarea>
        </label>
        <div class="mt-3 min-h-20 overflow-x-auto rounded-lg border border-ink/20 bg-white p-4">
          <p class="text-[10px] font-bold uppercase tracking-wider text-ink-muted">Preview</p>
          <div class="mt-2 text-center"><MathExpression v-if="equationValue.trim()" :value="equationValue" :display="equationMode === 'block'" /></div>
          <p v-if="!equationValue.trim()" class="mt-2 text-sm text-ink-muted">Masukkan ekspresi untuk melihat preview.</p>
        </div>
        <p v-if="equationError" role="alert" class="mt-3 text-sm text-primary">{{ equationError }}</p>
        <div class="mt-4 flex justify-end gap-2">
          <button type="button" class="rounded-lg border border-ink/25 bg-surface-container px-4 py-2 text-xs font-bold uppercase" @click="equationOpen = false">Batal</button>
          <button type="button" class="rounded-lg border-2 border-ink bg-primary px-4 py-2 text-xs font-bold uppercase text-on-primary" @click="insertEquation">Sisipkan</button>
        </div>
      </section>
    </div>

    <div v-if="aiGeneratorOpen" class="fixed inset-0 z-[80] flex items-center justify-center bg-ink/60 p-4" @click.self="!aiGenerating && (aiGeneratorOpen = false)">
      <form class="w-full max-w-xl rounded-xl border-2 border-ink bg-surface p-5 manga-shadow-lg" @submit.prevent="generateAiDraft">
        <div class="flex items-start justify-between gap-3">
          <div><p class="text-[10px] font-bold uppercase tracking-widest text-primary">DRAF PRIBADI · BELUM DISIMPAN</p><h2 class="mt-1 font-bebas text-3xl text-ink">Buat Materi dengan AI</h2></div>
          <button type="button" aria-label="Tutup generator AI" :disabled="aiGenerating" class="rounded p-1 text-ink-muted hover:bg-surface-container" @click="aiGeneratorOpen = false"><X class="h-5 w-5" /></button>
        </div>
        <label class="mt-5 block text-xs font-bold uppercase text-ink">Topik materi<input v-model.trim="aiTopic" required minlength="3" maxlength="120" placeholder="Contoh: Metode Cramer SPLDV" class="mt-1 w-full rounded-lg border-2 border-ink/25 bg-surface-container px-3 py-3 text-sm font-normal normal-case"></label>
        <label class="mt-3 block text-xs font-bold uppercase text-ink">Deskripsi spesifik <span class="font-normal normal-case text-ink-muted">(opsional)</span>
          <textarea v-model.trim="aiDescription" maxlength="1000" rows="4" placeholder="Contoh: Jelaskan konsep inti dengan bahasa sederhana, sertakan contoh kontekstual, dan bahas perbedaan istilah yang sering tertukar." class="mt-1 w-full resize-y rounded-lg border-2 border-ink/25 bg-surface-container px-3 py-3 text-sm font-normal normal-case"></textarea>
        </label>
        <p class="mt-1 text-right text-[11px] text-ink-muted">{{ aiDescription.length }}/1000 karakter</p>
        <div class="mt-3 grid gap-3 sm:grid-cols-2">
          <label class="block text-xs font-bold uppercase text-ink">Tingkat kedalaman
            <SelectDropdown v-model="aiDepth" :options="aiDepthOptions" label="Tingkat kedalaman" />
          </label>
          <label class="block text-xs font-bold uppercase text-ink">Bahasa penjelasan
            <input v-model.trim="aiLanguage" required maxlength="80" placeholder="Bahasa Indonesia" class="mt-1 w-full rounded-lg border-2 border-ink/25 bg-surface-container px-3 py-2.5 text-sm font-normal normal-case">
          </label>
        </div>
        <label class="mt-3 block text-xs font-bold uppercase text-ink">Simpan ke folder
          <SelectDropdown v-model="aiFolderId" :options="editorFolderOptions" label="Folder penyimpanan materi AI" searchable />
        </label>
        <p v-if="aiFolderId" class="mt-2 text-xs font-bold text-ink">Konteks bidang: {{ folderPath(aiFolderId) }}</p>
        <p class="mt-3 text-xs leading-relaxed text-ink-muted">Hasil AI akan tersimpan sebagai materi pribadimu setelah disetujui. Periksa isi dan rumus sebelum menerima.</p>
        <p v-if="aiError" role="alert" class="mt-3 text-sm text-primary">{{ aiError }}</p>
        <div class="mt-5 flex flex-wrap justify-end gap-2">
          <button type="button" :disabled="aiGenerating" class="rounded-lg border-2 border-ink bg-surface-container px-4 py-2.5 text-xs font-bold uppercase" @click="aiGeneratorOpen = false">Batal</button>
          <button type="submit" :disabled="aiGenerating || !aiTopic.trim() || !aiFolderId" class="rounded-lg border-2 border-ink bg-primary px-4 py-2.5 text-xs font-bold uppercase text-on-primary disabled:opacity-50"><Sparkles class="mr-1 inline h-4 w-4" />{{ aiGenerating ? 'Menghasilkan...' : 'Generate preview' }}</button>
        </div>
      </form>
    </div>
  </div>
</template>
