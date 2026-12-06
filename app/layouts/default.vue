<script setup>
import { useRoute } from '#imports'
import { useApp } from '~/composables/useApp'

const { dataError, canRetryDataError, isLoadingSkeleton, isRefreshing, refreshError, loadData } = useApp()
const currentRoute = useRoute()
const splashVisible = useState('ichigo-startup-splash', () => true)
const isCheckpointRoute = computed(() => currentRoute.path === '/checkpoint')
const isFundamentalRoute = computed(() => currentRoute.path === '/fundamental' || currentRoute.path.startsWith('/fundamental/'))
const hasFundamentalHeader = computed(() => ['/fundamental', '/fundamental/streak', '/fundamental/history'].includes(currentRoute.path))
const isIndependentRoute = computed(() => currentRoute.path.startsWith('/vocabularies') || currentRoute.path.startsWith('/mini-exam') || currentRoute.path === '/whiteboard' || isFundamentalRoute.value)
const isWhiteboardRoute = computed(() => currentRoute.path === '/whiteboard')
const isWhiteboardEditorRoute = computed(() => isWhiteboardRoute.value && typeof currentRoute.query.boardId === 'string' && currentRoute.query.boardId.length > 0)
const isWhiteboardLibraryRoute = computed(() => isWhiteboardRoute.value && !isWhiteboardEditorRoute.value)
const isChromeHiddenRoute = computed(() => isCheckpointRoute.value || isWhiteboardEditorRoute.value || (isFundamentalRoute.value && !hasFundamentalHeader.value))
</script>

<template>
  <div class="min-h-screen bg-paper text-ink flex flex-col">
    <HeaderBar v-if="!isChromeHiddenRoute" />
    <main
      class="flex-1 w-full mx-auto"
      :class="isChromeHiddenRoute
        ? 'max-w-none px-0 pt-0 pb-0'
        : isFundamentalRoute
          ? 'max-w-none px-0 pt-20 pb-0'
          : isWhiteboardLibraryRoute
          ? 'max-w-none px-0 pt-20 pb-0'
          : currentRoute.path.startsWith('/kata-baku') || currentRoute.path === '/data'
            ? 'max-w-6xl px-4 pt-20 pb-4 md:px-6'
            : 'max-w-6xl px-4 pt-20 pb-24 md:px-6 md:pb-12'"
    >
      <template v-if="!isIndependentRoute">
        <div v-show="isLoadingSkeleton">
          <SkeletonCard />
        </div>
        <section
          v-show="!isLoadingSkeleton && dataError"
          class="bg-surface p-5 rounded-xl border-2 border-ink manga-shadow flex flex-col items-center gap-3 text-center"
          role="alert"
        >
          <h1 class="font-bebas text-2xl uppercase text-ink">Data Gagal Dimuat</h1>
          <p class="text-sm text-ink-muted">{{ dataError }}</p>
          <button
            v-if="canRetryDataError"
            type="button"
            class="px-4 py-2 bg-primary text-on-primary rounded-lg border-2 border-ink manga-shadow-sm font-bold"
            @click="loadData"
          >
            Coba Lagi
          </button>
        </section>
        <div v-show="!isLoadingSkeleton && !dataError">
          <div
            v-if="isRefreshing || refreshError"
            class="mb-4 flex items-center justify-between gap-3 rounded-lg border border-ink/15 bg-surface px-3 py-2 text-xs text-ink-muted"
            role="status"
            aria-live="polite"
          >
            <span class="flex items-center gap-2">
              <span v-if="isRefreshing" class="h-3.5 w-3.5 animate-spin motion-reduce:animate-none rounded-full border-2 border-primary/25 border-t-primary" aria-hidden="true" />
              {{ isRefreshing ? 'Memperbarui data...' : `Pembaruan gagal: ${refreshError}` }}
            </span>
            <button v-if="refreshError && canRetryDataError" type="button" class="shrink-0 font-bold text-primary underline" @click="loadData">
              Coba lagi
            </button>
          </div>
          <slot />
        </div>
      </template>
      <slot v-else />
    </main>
    <BottomNav v-if="!isChromeHiddenRoute && !isFundamentalRoute && !isWhiteboardLibraryRoute" />
    <MangaOverlays v-if="!isFundamentalRoute" />
    <StartupSplash v-if="splashVisible && !isFundamentalRoute" />
  </div>
</template>
