<script setup lang="ts">
withDefaults(defineProps<{
  status: 'active' | 'frozen' | 'inactive'
  size?: number
}>(), {
  size: 24,
})

const colors = {
  active: { outer: '#F04438', middle: '#FF7A30', inner: '#FFD166' },
  frozen: { outer: '#2563EB', middle: '#60A5FA', inner: '#BFDBFE' },
  inactive: { outer: '#64748B', middle: '#94A3B8', inner: '#CBD5E1' },
}
</script>

<template>
  <svg
    :width="size"
    :height="size"
    viewBox="0 0 32 32"
    fill="none"
    aria-hidden="true"
    focusable="false"
  >
    <path
      d="M17.3 2.4c.5 4.7-1.6 6.7-3.1 8.8-1.3-1.4-1.8-2.7-1.8-4.1C8 10.7 5 15.1 5 20.1 5 26.2 9.9 30 16 30s11-3.8 11-9.9c0-6.2-4.2-11-9.7-17.7Z"
      :fill="colors[status].outer"
      stroke="#171717"
      stroke-linejoin="round"
      stroke-width="1.2"
    />
    <path
      d="M17.1 12.2c-.1 2.6-1.2 4-2.3 5.3-.9-.8-1.3-1.6-1.4-2.7-2.1 2.1-3.2 4.1-3.2 6.3 0 3.2 2.4 5.4 5.8 5.4s5.8-2.2 5.8-5.4c0-3.4-2.1-5.9-4.7-8.9Z"
      :fill="colors[status].middle"
    />
    <path
      d="M16.4 19.2c-.2 1.4-.8 2.1-1.5 2.8-.5-.4-.7-.9-.8-1.4-1 1-1.5 1.9-1.5 2.9 0 1.5 1.1 2.5 2.8 2.5s2.8-1 2.8-2.5c0-1.6-.8-2.8-1.8-4.3Z"
      :fill="colors[status].inner"
    />
    <path
      v-if="status === 'active'"
      d="m4.2 13.5 2.1-.7m17.8-7 2-.8"
      stroke="#171717"
      stroke-linecap="round"
      stroke-width="1.4"
    />
    <path
      v-else-if="status === 'frozen'"
      d="M25 12v5m-2.2-2.5h4.4m-3.8-1.3 3.2 3.1m0-3.1-3.2 3.1"
      stroke="#fff"
      stroke-linecap="round"
      stroke-width="1.1"
    />
    <path
      v-else
      d="M22.8 7.3c.8-.6 1-1.5.5-2.2m2.5 1.2c.7-.5.9-1.2.6-1.8"
      stroke="#475569"
      stroke-linecap="round"
      stroke-width="1.3"
    />
  </svg>
</template>
