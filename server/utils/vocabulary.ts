import { asc, eq } from 'drizzle-orm'
import type { ExtractTablesWithRelations } from 'drizzle-orm'
import type { NodePgTransaction } from 'drizzle-orm/node-postgres'
import type { getDatabase } from '../db'
import { schema, vocabularies, vocabularySynonyms } from '../db/schema'
import { AppError } from './app-error'

export type Database = ReturnType<typeof getDatabase>
export type Transaction = NodePgTransaction<typeof schema, ExtractTablesWithRelations<typeof schema>>
export type DatabaseExecutor = Database | Transaction

export const VOCABULARY_LANGUAGES = ['EN', 'ID'] as const
export const PARTS_OF_SPEECH = [
  'VERB',
  'NOUN',
  'ADJ',
  'ADV',
  'PREP',
  'CONJ',
  'PRON',
  'DET',
  'INTERJ',
  'PHRASE',
] as const
export const MANUAL_PARTS_OF_SPEECH = ['VERB', 'NOUN', 'ADJ', 'ADV'] as const
export const ENRICHMENT_STATUSES = ['pending', 'processing', 'completed', 'failed'] as const

const POS_ALIASES: Record<string, string> = {
  VERB: 'VERB',
  V: 'VERB',
  'KATA KERJA': 'VERB',
  NOUN: 'NOUN',
  N: 'NOUN',
  'KATA BENDA': 'NOUN',
  ADJ: 'ADJ',
  ADJECTIVE: 'ADJ',
  'KATA SIFAT': 'ADJ',
  ADV: 'ADV',
  ADVERB: 'ADV',
  'KATA KETERANGAN': 'ADV',
  PREP: 'PREP',
  PREPOSITION: 'PREP',
  'KATA DEPAN': 'PREP',
  CONJ: 'CONJ',
  CONJUNCTION: 'CONJ',
  'KATA SAMBUNG': 'CONJ',
  PRON: 'PRON',
  PRONOUN: 'PRON',
  'KATA GANTI': 'PRON',
  DET: 'DET',
  DETERMINER: 'DET',
  ARTICLE: 'DET',
  INTERJ: 'INTERJ',
  INTERJECTION: 'INTERJ',
  'KATA SERU': 'INTERJ',
  PHRASE: 'PHRASE',
  IDIOM: 'PHRASE',
  FRASA: 'PHRASE',
}

export function normalizePartOfSpeech(value: unknown): string | null {
  const raw = String(value || '').trim().toUpperCase().replace(/\.$/, '')
  if (!raw) return null
  return POS_ALIASES[raw] || (PARTS_OF_SPEECH.includes(raw as (typeof PARTS_OF_SPEECH)[number]) ? raw : null)
}

export function legacyFields(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
  return value as Record<string, unknown>
}

export function mapVocabulary(row: typeof vocabularies.$inferSelect, synonyms: string[] = []) {
  return {
    ...legacyFields(row.legacyData),
    vocabulary_id: row.vocabularyId,
    language: row.language,
    word: row.word,
    part_of_speech: row.partOfSpeech || '',
    translation_id: row.translationId || '',
    definition: row.definition || '',
    synonyms,
    example_sentence: row.exampleSentence || '',
    example_translation: row.exampleTranslation || '',
    example_translation_target: row.exampleTranslationTarget || '',
    enrichment_status: row.enrichmentStatus || 'completed',
    enriched_at: row.enrichedAt?.toISOString() || '',
    enrichment_model: row.enrichmentModel || '',
    enrichment_error: row.enrichmentError || '',
    created_at: row.createdAt?.toISOString() || '',
    updated_at: row.updatedAt?.toISOString() || '',
  }
}

export async function loadVocabulary(db: DatabaseExecutor, vocabularyId: string) {
  const [row] = await db.select().from(vocabularies)
    .where(eq(vocabularies.vocabularyId, vocabularyId)).limit(1)
  if (!row) throw new AppError('Vocabulary not found.')
  const relations = await db.select().from(vocabularySynonyms)
    .where(eq(vocabularySynonyms.vocabularyId, vocabularyId))
    .orderBy(asc(vocabularySynonyms.sortOrder))
  return mapVocabulary(row, relations.map((relation: typeof vocabularySynonyms.$inferSelect) => relation.synonym))
}
