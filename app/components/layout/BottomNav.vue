<script setup>
import { BookOpen, CalendarDays, Home, LineChart, NotebookTabs } from '@lucide/vue'
import { useApp } from '~/composables/useApp'

const { activeTab, route, navigateTab } = useApp()
const tabs = [
  { id: 'beranda', label: 'Beranda', icon: Home },
  { id: 'nilai', label: 'Nilai', icon: LineChart },
  { id: 'agenda', label: 'Agenda', icon: CalendarDays },
  { id: 'jadwal', label: 'Jadwal', icon: BookOpen },
  { id: 'materi', label: 'Materi', icon: NotebookTabs },
]
</script>

<template>
  <nav
    v-if="route.type === 'tab' && route.tab !== 'data'"
    class="md:hidden fixed bottom-0 left-0 right-0 z-40 pb-safe bg-surface/95 backdrop-blur-xl border-t-2 border-ink shadow-[0_-2px_10px_rgba(0,0,0,0.06)]"
  >
    <div class="grid grid-cols-6 items-center h-16 px-1">
      <button
        v-for="tab in tabs"
        :key="tab.id"
        type="button"
        @click="navigateTab(tab.id)"
        :aria-current="route.type === 'tab' && activeTab === tab.id ? 'page' : undefined"
        :class="route.type === 'tab' && activeTab === tab.id ? 'text-primary font-bold' : 'text-ink-muted hover:text-ink'"
        class="flex flex-col items-center justify-center min-h-[48px] py-1 transition-all cursor-pointer"
      >
        <div class="flex items-center justify-center rounded-full transition-all">
          <component :is="tab.icon" class="w-[22px] h-[22px]" />
        </div>
        <span class="text-[10px] font-bold uppercase tracking-wide mt-0.5 leading-none">
          {{ tab.label }}
        </span>
      </button>
      <MoreMenu placement="top" class="flex justify-center" />
    </div>
  </nav>
</template>
