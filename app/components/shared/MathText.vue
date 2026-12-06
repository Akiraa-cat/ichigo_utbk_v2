<script setup lang="ts">
import { computed } from 'vue'
import katex from 'katex'
import 'katex/dist/katex.min.css'
import { tokenizeMateriText } from '~/utils/materiText'

const props = withDefaults(defineProps<{ value: string; block?: boolean }>(), { block: false })
const segments = computed<Array<ReturnType<typeof tokenizeMateriText>[number] & { html?: string }>>(() => tokenizeMateriText(String(props.value ?? '')).map((segment) => {
  if (segment.type !== 'equation' || !segment.value) return segment
  try {
    return {
      ...segment,
      html: katex.renderToString(segment.value, {
        displayMode: Boolean(segment.display),
        throwOnError: true,
        trust: false,
        strict: 'warn',
        output: 'htmlAndMathml',
      }),
    }
  } catch {
    return { type: 'math-error' as const, value: 'Rumus perlu direvisi.' }
  }
}))
</script>

<template>
  <component :is="block ? 'div' : 'span'" class="math-text" :class="{ 'math-text-block': block }">
    <template v-for="(segment, index) in segments" :key="index">
      <br v-if="segment.type === 'break'" />
      <strong v-else-if="segment.type === 'strong'" class="math-text-strong">{{ segment.value }}</strong>
      <span v-else-if="segment.type === 'equation'" class="math-text-equation" :class="{ 'math-text-display': segment.display }" v-html="segment.html" />
      <span v-else-if="segment.type === 'math-error'" role="status" class="math-text-error">{{ segment.value }}</span>
      <span v-else class="math-text-plain">{{ segment.value }}</span>
    </template>
  </component>
</template>

<style>
.math-text-block {
  display: block;
  min-width: 0;
  max-width: 100%;
  overflow-wrap: anywhere;
  container-type: inline-size;
}

.math-text-plain {
  white-space: pre-wrap;
}

.math-text-equation {
  display: inline-block;
  min-width: 0;
  max-width: 100%;
  vertical-align: middle;
  overflow-x: auto;
  overscroll-behavior-x: contain;
}

.math-text-display {
  display: block;
  max-width: 100%;
  margin: 0.25em 0;
  font-size: clamp(0.62rem, 3.2cqw, 1rem);
  text-align: center;
  white-space: normal;
  overflow-x: auto;
  overscroll-behavior-x: contain;
}

.math-text-display .katex-display {
  max-width: 100%;
  margin: 0.2em 0;
  overflow: visible;
}

.math-text-display .katex {
  max-width: 100%;
}

.math-text-strong {
  font-weight: 700;
}

.math-text-error {
  display: inline-block;
  border: 1px solid currentColor;
  border-radius: 0.25rem;
  padding: 0.05rem 0.35rem;
  color: var(--color-primary);
  font-size: 0.8em;
  font-weight: 700;
}
</style>
