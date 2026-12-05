<script setup>
import { computed, onBeforeUnmount, onMounted, ref } from 'vue'
import { ArrowLeft, Calculator as CalculatorIcon } from '@lucide/vue'
import { evaluateCalculatorExpression, formatCalculatorValue } from '~/utils/calculator.js'

const router = useRouter()
const expression = ref('')
const entry = ref('0')
const lastExpression = ref('')
const evaluated = ref(false)
const inputError = ref('')

const fullExpression = computed(() => expression.value + entry.value)
const display = computed(() => {
  if (entry.value.endsWith('%')) {
    try {
      return formatCalculatorValue(evaluateCalculatorExpression(entry.value))
    } catch {
      return entry.value
    }
  }
  return entry.value
})
const expressionLabel = computed(() => evaluated.value ? lastExpression.value : fullExpression.value)

function calculate() {
  try {
    const result = evaluateCalculatorExpression(fullExpression.value)
    lastExpression.value = fullExpression.value
    entry.value = formatCalculatorValue(result)
    expression.value = ''
    evaluated.value = true
    inputError.value = ''
  } catch (error) {
    inputError.value = error instanceof Error ? error.message : 'Ekspresi tidak valid.'
  }
}

function appendDigit(digit) {
  inputError.value = ''
  if (evaluated.value) {
    expression.value = ''
    entry.value = digit
    lastExpression.value = ''
    evaluated.value = false
    return
  }
  if (entry.value.endsWith('%')) {
    entry.value = digit
    return
  }
  if (entry.value === '0') {
    entry.value = digit
    return
  }
  if (entry.value.length < 24) entry.value += digit
}

function appendDecimal() {
  inputError.value = ''
  if (evaluated.value) {
    expression.value = ''
    entry.value = '0'
    lastExpression.value = ''
    evaluated.value = false
  }
  if (entry.value.endsWith('%')) entry.value = '0'
  if (!entry.value.includes('.') && !entry.value.endsWith('%')) {
    entry.value += '.'
  }
}

function appendOperator(operator) {
  inputError.value = ''
  if (evaluated.value) {
    expression.value = entry.value
    lastExpression.value = ''
    evaluated.value = false
  }
  if (!expression.value && entry.value === '0' && operator === '-') {
    expression.value = '-'
    return
  }
  if (!expression.value && entry.value === '0' && operator !== '-') {
    expression.value = '0'
  } else if (!expression.value) {
    expression.value = entry.value
  }
  if (/[+\-*/]$/.test(expression.value)) expression.value = expression.value.slice(0, -1)
  expression.value += operator
  entry.value = '0'
}

function appendPercent() {
  inputError.value = ''
  if (evaluated.value) {
    expression.value = ''
    lastExpression.value = ''
    evaluated.value = false
  }
  if (!entry.value.endsWith('%')) entry.value += '%'
}

function backspace() {
  inputError.value = ''
  if (evaluated.value) {
    evaluated.value = false
    lastExpression.value = ''
    expression.value = ''
    entry.value = '0'
    return
  }
  if (entry.value.length > 1) {
    entry.value = entry.value.slice(0, -1)
    return
  }
  if (/[+\-*/]$/.test(expression.value)) {
    expression.value = expression.value.slice(0, -1)
    const operand = expression.value.match(/(?:^|[+\-*/])((?:\d+(?:\.\d*)?|\.\d+)%?)$/)
    if (operand) {
      entry.value = operand[1]
      expression.value = expression.value.slice(0, -operand[1].length)
    } else {
      entry.value = '0'
    }
    return
  }
  if (expression.value === '-') expression.value = ''
  entry.value = '0'
}

function clear() {
  expression.value = ''
  entry.value = '0'
  lastExpression.value = ''
  evaluated.value = false
  inputError.value = ''
}

function handleKeydown(event) {
  if (/^\d$/.test(event.key)) {
    event.preventDefault()
    appendDigit(event.key)
  } else if (event.key === '.') {
    event.preventDefault()
    appendDecimal()
  } else if (['+', '-', '*', '/'].includes(event.key)) {
    event.preventDefault()
    appendOperator(event.key)
  } else if (event.key === '%') {
    event.preventDefault()
    appendPercent()
  } else if (event.key === 'Enter' || event.key === '=') {
    event.preventDefault()
    calculate()
  } else if (event.key === 'Backspace') {
    event.preventDefault()
    backspace()
  } else if (event.key === 'Escape' || event.key === 'Delete') {
    event.preventDefault()
    clear()
  }
}

function goBack() {
  if (router.options.history.state.back) router.back()
  else void navigateTo('/')
}

onMounted(() => window.addEventListener('keydown', handleKeydown))
onBeforeUnmount(() => window.removeEventListener('keydown', handleKeydown))

const keys = [
  { label: 'AC', action: clear, kind: 'utility' },
  { label: '⌫', action: backspace, kind: 'utility', aria: 'Hapus satu karakter' },
  { label: '%', action: appendPercent, kind: 'utility' },
  { label: '÷', action: () => appendOperator('/'), kind: 'operator' },
  { label: '7', action: () => appendDigit('7') },
  { label: '8', action: () => appendDigit('8') },
  { label: '9', action: () => appendDigit('9') },
  { label: '×', action: () => appendOperator('*'), kind: 'operator' },
  { label: '4', action: () => appendDigit('4') },
  { label: '5', action: () => appendDigit('5') },
  { label: '6', action: () => appendDigit('6') },
  { label: '−', action: () => appendOperator('-'), kind: 'operator' },
  { label: '1', action: () => appendDigit('1') },
  { label: '2', action: () => appendDigit('2') },
  { label: '3', action: () => appendDigit('3') },
  { label: '+', action: () => appendOperator('+'), kind: 'operator' },
  { label: '0', action: () => appendDigit('0'), wide: true },
  { label: '.', action: appendDecimal },
  { label: '=', action: calculate, kind: 'equals' },
]
</script>

<template>
  <main class="mx-auto w-full max-w-md pb-8">
    <button
      type="button"
      aria-label="Kembali"
      class="mb-4 inline-flex h-10 items-center gap-2 rounded-lg border-2 border-ink bg-surface px-3 text-xs font-bold uppercase text-ink manga-shadow-sm"
      @click="goBack"
    >
      <ArrowLeft class="h-4 w-4" />
      Kembali
    </button>

    <section class="overflow-hidden rounded-xl border-2 border-ink bg-surface manga-shadow">
      <header class="flex items-center gap-2 border-b-2 border-ink/10 px-4 py-3">
        <CalculatorIcon class="h-5 w-5 text-primary" />
        <div>
          <h1 class="font-bebas text-2xl leading-none text-ink">KALKULATOR</h1>
          <p class="mt-1 text-[10px] font-bold uppercase tracking-wider text-ink-muted">Hitung cepat, lanjut belajar.</p>
        </div>
      </header>

      <div class="px-4 pt-4">
        <div class="min-h-32 rounded-lg border border-ink/15 bg-surface-container-low p-3 text-right">
          <p class="min-h-5 break-all text-xs text-ink-muted" aria-live="polite">{{ expressionLabel }}</p>
          <p class="mt-2 min-h-14 break-all font-bebas text-5xl leading-tight tabular-nums text-ink" aria-live="polite">{{ display }}</p>
          <p v-if="inputError" role="alert" class="mt-1 text-xs text-error">{{ inputError }}</p>
        </div>
      </div>

      <div class="grid grid-cols-4 gap-2 p-4">
        <button
          v-for="key in keys"
          :key="key.label"
          type="button"
          :aria-label="key.aria || key.label"
          :class="[
            key.wide ? 'col-span-2' : '',
            key.kind === 'equals' ? 'bg-primary text-on-primary' :
              key.kind === 'operator' ? 'bg-manga-red-soft text-manga-red-dark' :
                key.kind === 'utility' ? 'bg-surface-container-high text-ink' : 'bg-paper text-ink',
          ]"
          class="h-14 rounded-lg border border-ink/25 font-condensed text-xl font-bold transition active:translate-y-0.5 hover:border-primary focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          @click="key.action"
        >
          {{ key.label }}
        </button>
      </div>
      <p class="px-4 pb-4 text-center text-[10px] text-ink-muted">Keyboard: angka, + − × ÷, %, Enter, Backspace, Esc</p>
    </section>
  </main>
</template>
