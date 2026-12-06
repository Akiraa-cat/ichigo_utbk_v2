<script setup lang="ts">
import { ArrowRight, BookOpen, History } from '@lucide/vue'
import type { MiniExamDomain } from '~/types/mini-exam'

definePageMeta({ layout: 'default' })

const domains: MiniExamDomain[] = [
  { id: 'bahasa-indonesia', label: 'Bahasa Indonesia' },
  { id: 'bahasa-inggris', label: 'Bahasa Inggris' },
  { id: 'matematika', label: 'Matematika' },
  { id: 'logika', label: 'Logika' },
]
</script>

<template>
  <main class="mx-auto max-w-5xl px-4 pb-10 pt-5 text-ink md:px-6">
    <header class="relative overflow-hidden rounded-xl border-2 border-ink bg-surface p-5 manga-shadow sm:p-7">
      <div class="pointer-events-none absolute inset-0 manga-dots opacity-[0.07]" aria-hidden="true" />
      <p class="relative text-xs font-bold uppercase tracking-[0.15em] text-primary">Ichigo · Misi berkala</p>
      <h1 class="relative mt-1 font-bebas text-5xl uppercase leading-none">Mini Exam</h1>
      <p class="relative mt-2 max-w-2xl text-sm leading-relaxed text-ink-muted">
        Pilih bidang untuk melihat misi Fundamental, Intermediate, dan Advanced.
      </p>
    </header>

    <section class="mt-6" aria-labelledby="domain-heading">
      <div class="mb-3 flex items-end justify-between gap-3">
        <div>
          <p class="text-[10px] font-bold uppercase tracking-[0.15em] text-ink-muted">Pilih bidang</p>
          <h2 id="domain-heading" class="font-condensed text-2xl font-bold uppercase">Empat bidang latihan</h2>
        </div>
        <NuxtLink
          to="/mini-exam/history"
          class="inline-flex min-h-10 items-center gap-1.5 rounded-lg border-2 border-ink bg-surface px-3 text-xs font-bold uppercase manga-shadow-sm hover:bg-manga-red-soft"
        >
          <History class="h-4 w-4" aria-hidden="true" /> Riwayat
        </NuxtLink>
      </div>

      <div class="grid gap-3 sm:grid-cols-2">
        <NuxtLink
          v-for="domain in domains"
          :key="domain.id"
          :to="`/mini-exam/${domain.id}`"
          class="group rounded-xl border-2 border-ink bg-surface p-4 manga-shadow-sm transition-transform hover:-translate-y-0.5 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
        >
          <div class="flex items-start justify-between gap-3">
            <div>
              <p class="text-[10px] font-bold uppercase tracking-wider text-primary">Bidang latihan</p>
              <h3 class="mt-1 font-condensed text-xl font-bold uppercase">{{ domain.label }}</h3>
            </div>
            <span class="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg border-2 border-ink bg-manga-red-soft">
              <BookOpen class="h-5 w-5 text-primary" aria-hidden="true" />
            </span>
          </div>
          <p class="mt-4 flex items-center justify-end gap-1 border-t border-ink/10 pt-3 text-xs font-bold uppercase text-primary">
            Buka bidang
            <ArrowRight class="h-3.5 w-3.5 transition-transform group-hover:translate-x-0.5" aria-hidden="true" />
          </p>
        </NuxtLink>
      </div>
    </section>
  </main>
</template>
