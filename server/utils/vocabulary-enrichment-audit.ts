import { normalizePartOfSpeech } from './vocabulary'

export interface VocabularyEnrichmentAuditRow {
  word: string
  part_of_speech: string | null
  translation_id: string | null
  definition: string | null
  example_sentence: string | null
  example_translation: string | null
  enrichment_status: string
  enriched_at: Date | string | null
  enrichment_model: string | null
}

export function getMissingEnglishEnrichmentFields(
  row: VocabularyEnrichmentAuditRow,
  synonyms: string[],
): string[] {
  const missing: string[] = []
  if (!String(row.word || '').trim()) missing.push('word')
  if (!normalizePartOfSpeech(row.part_of_speech)) missing.push('part_of_speech')
  for (const field of [
    'translation_id',
    'definition',
    'example_sentence',
    'example_translation',
    'enrichment_model',
  ] as const) {
    if (!String(row[field] || '').trim()) missing.push(field)
  }
  if (row.enrichment_status !== 'completed') missing.push('enrichment_status')
  if (!row.enriched_at || Number.isNaN(new Date(row.enriched_at).getTime())) missing.push('enriched_at')

  const seen = new Set<string>()
  for (const synonym of synonyms) {
    const value = String(synonym || '').trim()
    if (!value) {
      missing.push('empty_synonym')
      break
    }
    const key = value.normalize('NFC').toLocaleLowerCase()
    if (seen.has(key)) {
      missing.push('duplicate_synonyms')
      break
    }
    seen.add(key)
  }
  if (seen.size === 0 && !missing.includes('empty_synonym')) missing.push('synonyms')
  return missing
}
