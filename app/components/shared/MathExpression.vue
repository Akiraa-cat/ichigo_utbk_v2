<script setup lang="ts">
import { computed } from 'vue'
import katex from 'katex'
import 'katex/dist/katex.min.css'

const props = withDefaults(defineProps<{
  value: string
  display?: boolean
}>(), {
  display: false,
})

const expression = computed(() => String(props.value ?? '')
  .trim()
  .replace(/^\$\$([\s\S]*)\$\$$/, '$1')
  .replace(/^\\\[([\s\S]*)\\\]$/, '$1')
  .replace(/^\\\(([\s\S]*)\\\)$/, '$1')
  .replace(/^\$([^$]*)\$$/, '$1'))

const rendered = computed(() => {
  try {
    return katex.renderToString(expression.value, {
      displayMode: props.display,
      throwOnError: true,
      trust: false,
      strict: 'warn',
      output: 'htmlAndMathml',
    })
  } catch {
    return ''
  }
})
</script>

<template>
  <div v-if="display" class="math-expression math-display" v-html="rendered" />
  <span v-else class="math-expression" v-html="rendered" />
  <span v-if="!rendered" role="status" class="math-expression-fallback">Rumus perlu direvisi.</span>
</template>

<style>
.math-expression {
  min-width: 0;
  color: inherit;
}

.math-display {
  container-type: inline-size;
  max-width: 100%;
  padding: 0.2rem 0;
  font-size: clamp(0.62rem, 3.2cqw, 1rem);
}

.math-display .katex-display {
  max-width: 100%;
  margin: 0.25rem 0;
  overflow: visible;
}

.math-expression-fallback {
  display: inline-block;
  border: 1px solid currentColor;
  border-radius: 0.25rem;
  padding: 0.05rem 0.35rem;
  color: var(--color-primary);
  font-size: 0.8em;
  font-weight: 700;
}
</style>
