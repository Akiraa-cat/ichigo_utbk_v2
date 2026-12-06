<script setup lang="ts">
import StreakIcon from '~/components/fundamental/StreakIcon.vue'

withDefaults(defineProps<{ compact?: boolean }>(), { compact: false })

const streak = ref<{ currentStreak: number; status: 'active' | 'frozen' | 'inactive' } | null>(null)
const loadError = ref(false)

const statusLabel = computed(() => {
  if (!streak.value) return loadError.value ? 'Streak tidak dapat dimuat' : 'Memuat streak'
  if (streak.value.status === 'frozen') return 'Streak dilindungi Freeze'
  if (streak.value.status === 'inactive') return 'Streak tidak aktif'
  return 'Streak aktif'
})

onMounted(async () => {
  try {
    streak.value = await $fetch('/api/fundamental/streak')
  } catch {
    loadError.value = true
  }
})
</script>

<template>
  <NuxtLink
    to="/fundamental/streak"
    class="inline-flex items-center rounded-full border-2 border-ink bg-surface font-bold text-ink manga-shadow-sm transition-transform hover:bg-surface-container active:translate-y-0.5 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
    :class="compact ? 'h-9 gap-1 px-1.5' : 'h-10 gap-1.5 px-2.5'"
    :aria-label="`${statusLabel}: ${streak?.currentStreak ?? '–'} hari. Buka detail streak.`"
    :title="statusLabel"
  >
    <StreakIcon :status="streak?.status ?? 'inactive'" :size="compact ? 21 : 23" />
    <span class="min-w-[1ch] font-bebas text-lg leading-none">{{ streak?.currentStreak ?? '–' }}</span>
    <span class="hidden lg:inline text-[10px] uppercase tracking-wide text-ink-muted">streak</span>
  </NuxtLink>
</template>
