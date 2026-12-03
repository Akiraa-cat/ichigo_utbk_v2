<script setup>
import { computed, ref, watch } from 'vue'
import { Check, ChevronDown, ChevronUp, Plus, Sparkles, X } from '@lucide/vue'

const props = defineProps({
  initialValue: { type: Object, default: null },
  saving: Boolean,
  saveError: { type: String, default: '' },
  isEditing: { type: Boolean, default: false },
})
const emit = defineEmits(['save', 'cancel'])

const language = ref(props.initialValue?.language || 'EN')
const word = ref(props.initialValue?.word || '')
const partOfSpeech = ref(props.initialValue?.part_of_speech || '')
const translationId = ref(props.initialValue?.translation_id || '')
const definition = ref(props.initialValue?.definition || '')
const synonyms = ref([...(props.initialValue?.synonyms || [])])
const exampleSentence = ref(props.initialValue?.example_sentence || '')
const exampleTranslation = ref(props.initialValue?.example_translation || '')
const exampleTranslationTarget = ref(props.initialValue?.example_translation_target || '')
const synonymInput = ref('')
const showManualDetails = ref(props.isEditing || (props.initialValue?.language || 'EN') === 'ID')

const initialNormalized = () => ({
  language: props.initialValue?.language || 'EN',
  word: props.initialValue?.word || '',
  partOfSpeech: props.initialValue?.part_of_speech || (props.initialValue?.language === 'ID' ? 'NOUN' : ''),
  translationId: props.initialValue?.translation_id || '',
  definition: props.initialValue?.definition || '',
  synonyms: [...(props.initialValue?.synonyms || [])].map(item => String(item).trim()).filter(Boolean),
  exampleSentence: props.initialValue?.example_sentence || '',
  exampleTranslation: props.initialValue?.example_translation || '',
  exampleTranslationTarget: props.initialValue?.example_translation_target || '',
})
const initialValue = ref(initialNormalized())

watch(() => props.initialValue, () => {
  if (!props.initialValue) return
  initialValue.value = initialNormalized()
  language.value = initialValue.value.language
  word.value = initialValue.value.word
  partOfSpeech.value = initialValue.value.partOfSpeech
  translationId.value = initialValue.value.translationId
  definition.value = initialValue.value.definition
  synonyms.value = [...initialValue.value.synonyms]
  exampleSentence.value = initialValue.value.exampleSentence
  exampleTranslation.value = initialValue.value.exampleTranslation
  exampleTranslationTarget.value = initialValue.value.exampleTranslationTarget
  if (props.isEditing || language.value === 'ID') {
    showManualDetails.value = true
  }
})

const isAutoEnglishMode = computed(() => !props.isEditing && language.value === 'EN')

const normalizedSynonyms = computed(() => {
  const seen = new Set()
  return synonyms.value.map(item => String(item).trim()).filter(item => {
    const key = item.toLowerCase()
    if (!item || seen.has(key)) return false
    seen.add(key)
    return true
  })
})
const dirty = computed(() => {
  const current = {
    language: language.value,
    word: word.value,
    partOfSpeech: partOfSpeech.value,
    translationId: translationId.value,
    definition: definition.value,
    synonyms: normalizedSynonyms.value,
    exampleSentence: exampleSentence.value,
    exampleTranslation: exampleTranslation.value,
    exampleTranslationTarget: exampleTranslationTarget.value,
  }
  return JSON.stringify(current) !== JSON.stringify({
    language: initialValue.value.language,
    word: initialValue.value.word,
    partOfSpeech: initialValue.value.partOfSpeech,
    translationId: initialValue.value.translationId,
    definition: initialValue.value.definition,
    synonyms: [...initialValue.value.synonyms].map(item => String(item).trim()).filter(Boolean),
    exampleSentence: initialValue.value.exampleSentence,
    exampleTranslation: initialValue.value.exampleTranslation,
    exampleTranslationTarget: initialValue.value.exampleTranslationTarget,
  })
})
const partOptions = computed(() => {
  if (language.value === 'ID') {
    return [['VERB', 'Kata Kerja'], ['NOUN', 'Kata Benda'], ['ADJ', 'Kata Sifat'], ['ADV', 'Kata Keterangan']]
  }
  const base = [
    ['VERB', 'Verb · Kata kerja'],
    ['NOUN', 'Noun · Kata benda'],
    ['ADJ', 'Adjective · Kata sifat'],
    ['ADV', 'Adverb · Kata keterangan'],
  ]
  const extra = [
    ['PREP', 'Preposition · Kata depan'],
    ['CONJ', 'Conjunction · Kata sambung'],
    ['PRON', 'Pronoun · Kata ganti'],
    ['DET', 'Determiner · Penentu'],
    ['INTERJ', 'Interjection · Kata seru'],
    ['PHRASE', 'Phrase · Frasa'],
  ]
  if (extra.some(([value]) => value === partOfSpeech.value)) {
    return [...base, ...extra]
  }
  return base
})

watch(language, (nextLanguage) => {
  if (nextLanguage === 'ID') {
    showManualDetails.value = true
    if (!partOptions.value.some(([value]) => value === partOfSpeech.value)) {
      partOfSpeech.value = 'NOUN'
    }
  } else if (!props.isEditing) {
    showManualDetails.value = false
  }
})

function addSynonym() {
  const value = synonymInput.value.trim()
  if (!value) return
  const exists = synonyms.value.some(item => String(item).trim().toLowerCase() === value.toLowerCase())
  if (!exists) synonyms.value.push(value)
  synonymInput.value = ''
}
function removeSynonym(index) {
  synonyms.value.splice(index, 1)
}
function submit() {
  if (isAutoEnglishMode.value && !showManualDetails.value) {
    emit('save', {
      language: 'EN',
      word: word.value.trim(),
      synonyms: [],
      auto_enrich: true,
    })
    return
  }
  emit('save', {
    language: language.value,
    word: word.value.trim(),
    part_of_speech: partOfSpeech.value,
    translation_id: translationId.value.trim(),
    definition: definition.value.trim(),
    synonyms: normalizedSynonyms.value,
    example_sentence: exampleSentence.value.trim(),
    example_translation: exampleTranslation.value.trim(),
    example_translation_target: language.value === 'EN' ? exampleTranslationTarget.value.trim() : '',
    auto_enrich: isAutoEnglishMode.value,
  })
}

defineExpose({ dirty, resetDirty: () => {
  initialValue.value = {
    language: language.value,
    word: word.value,
    partOfSpeech: partOfSpeech.value,
    translationId: translationId.value,
    definition: definition.value,
    synonyms: [...normalizedSynonyms.value],
    exampleSentence: exampleSentence.value,
    exampleTranslation: exampleTranslation.value,
    exampleTranslationTarget: exampleTranslationTarget.value,
  }
} })
</script>

<template>
  <form class="flex flex-col gap-3 pb-8" @submit.prevent="submit">
    <section class="rounded-lg border border-ink/20 bg-surface p-3">
      <h2 class="mb-3 font-condensed text-lg font-bold uppercase text-ink">A. Bahasa</h2>
      <div class="grid grid-cols-2 gap-2">
        <button v-for="option in [['EN', 'ENGLISH'], ['ID', 'INDONESIA']]" :key="option[0]" type="button" :aria-pressed="language === option[0]" class="h-11 rounded-lg border text-xs font-bold uppercase" :class="language === option[0] ? 'border-2 border-ink bg-manga-red-soft text-manga-red-dark manga-shadow-sm' : 'border-ink/25 bg-paper text-ink-muted'" @click="language = option[0]">
          {{ option[1] }}
        </button>
      </div>
    </section>

    <section class="rounded-lg border border-ink/20 bg-surface p-3">
      <label class="block text-xs font-bold uppercase text-ink">
        {{ isAutoEnglishMode ? 'B. Kata Bahasa Inggris' : 'B. Kata' }}
        <input
          v-model="word"
          required
          type="text"
          :placeholder="isAutoEnglishMode ? 'Contoh: Abandon' : ''"
          class="mt-2 h-11 w-full rounded-lg border-2 border-ink/30 bg-paper px-3 text-sm normal-case focus:border-primary focus:outline-none"
        >
      </label>
      <div v-if="isAutoEnglishMode" class="mt-3 rounded-lg border border-ink/20 bg-manga-red-soft/50 p-3 text-xs text-ink">
        <p class="flex items-center gap-1.5 font-bold text-manga-red-dark">
          <Sparkles class="h-4 w-4 shrink-0" />
          Enrichment Otomatis (Gemini AI)
        </p>
        <p class="mt-1 leading-relaxed text-ink-muted">
          Cukup masukkan kata bahasa Inggris. Terjemahan Indonesia, English definition, contoh kalimat, terjemahan contoh, kelas kata, dan sinonim akan dihasilkan otomatis.
        </p>
      </div>
      <button
        v-if="isAutoEnglishMode"
        type="button"
        class="mt-2.5 inline-flex items-center gap-1.5 text-xs font-bold text-primary underline"
        @click="showManualDetails = !showManualDetails"
      >
        <component :is="showManualDetails ? ChevronUp : ChevronDown" class="h-4 w-4" />
        {{ showManualDetails ? 'Sembunyikan detail manual' : 'Isi detail manual (opsional)' }}
      </button>
    </section>

    <template v-if="!isAutoEnglishMode || showManualDetails">
      <section class="rounded-lg border border-ink/20 bg-surface p-3">
        <h2 class="mb-3 font-condensed text-lg font-bold uppercase text-ink">C. Kelas Kata</h2>
        <div class="grid grid-cols-2 gap-2">
          <label v-for="[value, label] in partOptions" :key="value" class="flex cursor-pointer items-center justify-between gap-2 rounded-lg border px-3 py-2.5 text-xs font-bold" :class="partOfSpeech === value ? 'border-2 border-ink bg-manga-red-soft text-manga-red-dark shadow-[1.5px_1.5px_0_#171717]' : 'border-ink/20 bg-paper text-ink-muted'">
            <span>{{ label }}</span>
            <input v-model="partOfSpeech" type="radio" :value="value" class="h-4 w-4 accent-primary">
          </label>
        </div>
      </section>
      <section v-if="language === 'EN'" class="rounded-lg border border-ink/20 bg-surface p-3">
        <label class="block text-xs font-bold uppercase text-ink">Terjemahan Indonesia <span class="font-normal normal-case text-ink-muted">(Opsional saat auto-enrich)</span>
          <textarea v-model="translationId" rows="2" class="mt-2 w-full resize-y rounded-lg border-2 border-ink/30 bg-paper px-3 py-2 text-sm normal-case focus:border-primary focus:outline-none"></textarea>
        </label>
      </section>
      <section class="rounded-lg border border-ink/20 bg-surface p-3">
        <label class="block text-xs font-bold uppercase text-ink">{{ language === 'EN' ? 'D. English Definition' : 'D. Arti / Definisi' }}
          <textarea v-model="definition" :required="language === 'ID'" rows="4" class="mt-2 w-full resize-y rounded-lg border-2 border-ink/30 bg-paper px-3 py-2 text-sm normal-case focus:border-primary focus:outline-none"></textarea>
        </label>
      </section>
      <section class="rounded-lg border border-ink/20 bg-surface p-3">
        <h2 class="mb-3 font-condensed text-lg font-bold uppercase text-ink">E. Sinonim</h2>
        <div class="flex gap-2">
          <input v-model="synonymInput" type="text" placeholder="Tambahkan sinonim" class="h-11 min-w-0 flex-1 rounded-lg border-2 border-ink/30 bg-paper px-3 text-sm" @keydown.enter.prevent="addSynonym">
          <button type="button" aria-label="Tambah sinonim" class="flex h-11 w-11 items-center justify-center rounded-lg border-2 border-ink bg-primary text-on-primary manga-shadow-sm" @click="addSynonym"><Plus class="h-5 w-5" /></button>
        </div>
        <div v-if="synonyms.length" class="mt-3 flex flex-wrap gap-2">
          <span v-for="(synonym, index) in synonyms" :key="`${synonym}-${index}`" class="inline-flex items-center gap-1 rounded-full border border-primary/25 bg-manga-red-soft px-2.5 py-1 text-xs font-bold text-manga-red-dark">
            {{ synonym }} <button type="button" :aria-label="`Hapus sinonim ${synonym}`" @click="removeSynonym(index)"><X class="h-3.5 w-3.5" /></button>
          </span>
        </div>
      </section>
      <section class="rounded-lg border border-ink/20 bg-surface p-3">
        <label class="block text-xs font-bold uppercase text-ink">F. Contoh Kalimat <span class="font-normal normal-case text-ink-muted">(Opsional)</span>
          <textarea v-model="exampleSentence" rows="3" class="mt-2 w-full resize-y rounded-lg border-2 border-ink/30 bg-paper px-3 py-2 text-sm normal-case focus:border-primary focus:outline-none"></textarea>
        </label>
        <label v-if="language === 'EN'" class="mt-3 block text-xs font-bold uppercase text-ink">Terjemahan Contoh <span class="font-normal normal-case text-ink-muted">(Opsional)</span>
          <textarea v-model="exampleTranslation" rows="3" class="mt-2 w-full resize-y rounded-lg border-2 border-ink/30 bg-paper px-3 py-2 text-sm normal-case focus:border-primary focus:outline-none"></textarea>
        </label>
        <label v-if="language === 'EN'" class="mt-3 block text-xs font-bold uppercase text-ink">Padanan Target pada Terjemahan Contoh <span class="font-normal normal-case text-ink-muted">(Opsional, persis seperti di kalimat)</span>
          <input v-model="exampleTranslationTarget" type="text" class="mt-2 h-11 w-full rounded-lg border-2 border-ink/30 bg-paper px-3 text-sm normal-case focus:border-primary focus:outline-none">
        </label>
      </section>
    </template>

    <p v-if="saveError" class="rounded-lg border border-error/30 bg-error-container p-3 text-sm text-on-error-container" role="alert">{{ saveError }}</p>
    <button type="submit" :disabled="saving" class="flex h-12 items-center justify-center gap-2 rounded-xl border-2 border-ink bg-primary px-4 font-condensed text-lg font-bold uppercase tracking-wide text-on-primary manga-shadow disabled:cursor-not-allowed disabled:opacity-60">
      <span v-if="saving" class="h-4 w-4 animate-spin rounded-full border-2 border-white/40 border-t-white"></span>
      <Check v-else class="h-5 w-5" />
      {{ saving ? (isAutoEnglishMode ? 'Menghasilkan kosakata...' : 'Menyimpan...') : 'Simpan Kosakata' }}
    </button>
    <button type="button" class="h-11 rounded-xl border-2 border-ink bg-surface font-condensed font-bold uppercase tracking-wide text-ink" :disabled="saving" @click="emit('cancel')">Batal</button>
  </form>
</template>
