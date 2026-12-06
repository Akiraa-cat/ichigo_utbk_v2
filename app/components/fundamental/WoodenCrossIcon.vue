<script setup lang="ts">
withDefaults(defineProps<{ size?: number }>(), { size: 16 })
</script>

<template>
  <svg :width="size" :height="size" viewBox="0 0 16 16" fill="none" aria-hidden="true" focusable="false">
    <path d="M3 3 13 13M13 3 3 13" stroke="#171717" stroke-linecap="round" stroke-width="4.5" />
    <path d="M3 3 13 13" stroke="#A66A38" stroke-linecap="round" stroke-width="2.8" />
    <path d="M13 3 3 13" stroke="#C58A50" stroke-linecap="round" stroke-width="2.8" />
    <path d="m5 5 1 1m5 3 1 1M11 5l-1 1M5 11l-1 1" stroke="#F2D1A0" stroke-linecap="round" stroke-width="0.8" />
  </svg>
</template>
