<script setup>
import { computed, ref } from 'vue'
import { ArrowLeft, LoaderCircle, Search } from '@lucide/vue'
import { useKataBakuLibrary } from '~/composables/useKataBakuLibrary.js'

const { pairs, loading, error } = useKataBakuLibrary()
const search = ref('')
const filteredPairs = computed(() => {
  const query = search.value.trim().toLocaleLowerCase('id')
  if (!query) return pairs.value
  return pairs.value.filter(pair => [
    pair.standardWord,
    ...pair.wordForms.map(form => form.word),
    pair.definition,
    pair.exampleUsage,
  ].some(value => String(value || '').toLocaleLowerCase('id').includes(query)))
})

function classificationLabel(classification) {
  if (classification === 'standard_variant') return 'Varian baku'
  if (classification === 'needs_review') return 'Perlu verifikasi'
  return 'Bentuk tidak baku'
}
</script>

<template>
  <div class="mx-auto flex max-w-4xl flex-col gap-4 pb-8">
    <header class="flex flex-col items-start gap-3">
      <NuxtLink to="/kata-baku" class="inline-flex min-h-10 items-center gap-2 rounded-lg border-2 border-ink bg-surface px-3 py-2 text-xs font-bold manga-shadow-sm hover:bg-manga-red-soft">
        <ArrowLeft class="h-4 w-4" /> Kembali
      </NuxtLink>
      <div>
        <p class="text-[10px] font-bold uppercase tracking-[0.18em] text-primary">KATA BAKU / REFERENSI</p>
        <h1 class="mt-1 font-bebas text-4xl leading-none sm:text-5xl">DAFTAR KATA</h1>
      </div>
    </header>

    <label class="relative block">
      <Search class="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-ink-muted" />
      <input v-model="search" type="search" placeholder="Cari kata baku atau bentuk lainnya..." class="min-h-11 w-full rounded-lg border-2 border-ink bg-surface py-2 pl-10 pr-3 text-sm focus:outline-none focus:ring-2 focus:ring-primary/30">
    </label>

    <p v-if="error" role="alert" class="rounded-lg border border-error/30 bg-error-container px-3 py-2 text-sm text-on-error-container">{{ error }}</p>
    <div v-if="loading" role="status" class="flex items-center justify-center gap-2 rounded-xl border-2 border-ink bg-surface p-8 text-sm text-ink-muted manga-shadow-sm">
      <LoaderCircle class="h-4 w-4 animate-spin" /> Memuat daftar kata...
    </div>
    <section v-else class="overflow-hidden rounded-xl border-2 border-ink bg-surface manga-shadow-sm">
      <div class="grid grid-cols-2 border-b-2 border-ink bg-manga-red-soft px-3 py-2.5 text-[10px] font-bold uppercase tracking-wide text-manga-red-dark sm:px-5">
        <h2>Kata baku</h2>
        <h2>Kata tidak baku / bentuk terkait</h2>
      </div>
      <div v-if="filteredPairs.length" class="divide-y divide-ink/10">
        <article v-for="pair in filteredPairs" :key="pair.pairId" class="grid grid-cols-2 gap-3 px-3 py-3 sm:px-5">
          <div class="min-w-0">
            <p class="break-words font-condensed text-lg font-bold leading-tight text-ink">{{ pair.standardWord }}</p>
            <span class="mt-1 inline-block text-[9px] font-bold uppercase tracking-wide text-amber-900">
              {{ pair.reviewStatus === 'verified' ? 'Terverifikasi' : 'Perlu verifikasi' }}
            </span>
            <p v-if="pair.definition" class="mt-1 text-[11px] leading-relaxed text-ink-muted">{{ pair.definition }}</p>
            <p v-if="pair.sourceNote" class="mt-1 text-[10px] leading-relaxed text-ink-muted">{{ pair.sourceNote }}</p>
          </div>
          <div class="min-w-0 space-y-2">
            <p v-for="form in pair.wordForms" :key="form.word" class="break-words text-sm font-semibold leading-tight text-ink">
              {{ form.word }}
              <span class="mt-0.5 block text-[9px] font-bold uppercase tracking-wide text-ink-muted">{{ classificationLabel(form.classification) }}</span>
            </p>
            <p v-if="!pair.wordForms.length" class="text-xs italic text-ink-muted">Belum ada padanan</p>
            <p v-if="pair.reviewNote" class="text-[10px] leading-relaxed text-amber-900">{{ pair.reviewNote }}</p>
          </div>
          <p v-if="pair.exampleUsage" class="col-span-2 text-[11px] italic leading-relaxed text-ink-muted">
            Contoh: {{ pair.exampleUsage }}
          </p>
          <a v-if="pair.kbbiReference" :href="pair.kbbiReference" target="_blank" rel="noopener noreferrer" class="col-span-2 text-[10px] font-bold text-primary underline">
            Buka referensi KBBI
          </a>
        </article>
      </div>
      <p v-else class="p-8 text-center text-sm text-ink-muted">
        {{ search ? 'Tidak ada pasangan yang cocok dengan pencarian.' : 'Belum ada pasangan kata.' }}
      </p>
      <p class="border-t border-ink/10 px-3 py-2 text-[10px] text-ink-muted sm:px-5">
        Menampilkan {{ filteredPairs.length }} dari {{ pairs.length }} pasangan. Membuka daftar tidak mengubah progres hafalan.
      </p>
    </section>
  </div>
</template>
