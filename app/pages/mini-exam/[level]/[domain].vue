<script setup lang="ts">
import { useRoute } from '#imports'

const route = useRoute()
await navigateTo({
  path: `/mini-exam/${String(route.params.domain || '')}`,
  query: { level: String(route.params.level || 'all') },
}, { replace: true })
</script>

<template><div /></template>
