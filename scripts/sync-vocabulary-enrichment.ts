import 'dotenv/config'
import { asc } from 'drizzle-orm'
import { closeDatabase, getDatabase } from '../server/db'
import { vocabularySynonyms, vocabularies } from '../server/db/schema'
import { getMissingEnglishEnrichmentFields } from '../server/utils/vocabulary-enrichment-audit'
import {
  enrichVocabularyBatch,
  VOCABULARY_ENRICHMENT_STALE_PROCESSING_MS,
} from '../server/services/vocabulary-enrichment'
import { normalizePartOfSpeech } from '../server/utils/vocabulary'

interface Options {
  apply: boolean
  limit?: number
  batchSize: number
  concurrency: number
  delayMs: number
}

function parseOptions(args: string[]): Options {
  const options: Options = {
    apply: false,
    batchSize: 10,
    concurrency: 1,
    delayMs: 5000,
  }
  for (let index = 0; index < args.length; index++) {
    const arg = args[index]
    if (arg === '--apply') options.apply = true
    else if (arg === '--dry-run') options.apply = false
    else if (['--limit', '--batch-size', '--concurrency', '--delay-ms'].includes(arg)) {
      const value = Number(args[++index])
      if (!Number.isInteger(value) || value < 1) throw new Error(`Nilai ${arg} harus berupa bilangan bulat positif.`)
      if (arg === '--limit') options.limit = value
      if (arg === '--batch-size') options.batchSize = Math.min(25, value)
      if (arg === '--concurrency') options.concurrency = Math.min(3, value)
      if (arg === '--delay-ms') options.delayMs = value
    } else {
      throw new Error(`Argumen tidak dikenal: ${arg}`)
    }
  }
  return options
}

function reportSummary<T extends Record<string, unknown>>(report: T) {
  const { english_incomplete: _englishIncomplete, ...summary } = report
  return summary
}

function targetAppearsInTranslation(translation: string, target: string): boolean {
  const escaped = target.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}(?=$|[^\\p{L}\\p{N}])`, 'iu').test(translation)
}

async function auditDatabase() {
  const db = getDatabase()
  const rows = await db.select().from(vocabularies).orderBy(asc(vocabularies.createdAt), asc(vocabularies.vocabularyId))
  const relations = rows.length
    ? await db.select().from(vocabularySynonyms)
      .orderBy(asc(vocabularySynonyms.vocabularyId), asc(vocabularySynonyms.sortOrder))
    : []
  const byId = new Map(rows.map(row => [row.vocabularyId, row]))
  const synonymsById = new Map<string, string[]>()
  const orphanSynonymIds: string[] = []
  for (const relation of relations) {
    if (!byId.has(relation.vocabularyId)) {
      orphanSynonymIds.push(relation.synonymId)
      continue
    }
    const synonyms = synonymsById.get(relation.vocabularyId) || []
    synonyms.push(relation.synonym)
    synonymsById.set(relation.vocabularyId, synonyms)
  }

  const languageCounts: Record<string, number> = {}
  const statusCounts: Record<string, number> = {}
  const missingRawByLanguage: Record<string, Record<string, number>> = {}
  const englishIncomplete: Array<{ id: string; status: string; missing_fields: string[] }> = []
  const indonesianInvalid: Array<{ id: string; invalid_fields: string[] }> = []
  const duplicateWords = new Map<string, string[]>()
  const duplicateSynonymIds: string[] = []
  let emptySynonymCount = 0
  let englishTargetAvailable = 0
  let englishTargetUnavailable = 0
  let englishTargetInvalid = 0

  for (const row of rows) {
    languageCounts[row.language] = (languageCounts[row.language] || 0) + 1
    const statusKey = `${row.language}:${row.enrichmentStatus}`
    statusCounts[statusKey] = (statusCounts[statusKey] || 0) + 1
    const rawFields = [
      'part_of_speech',
      'translation_id',
      'definition',
      'example_sentence',
      'example_translation',
      'enrichment_status',
      'enriched_at',
      'enrichment_model',
    ] as const
    const languageMissing = missingRawByLanguage[row.language] || Object.fromEntries(rawFields.map(field => [field, 0]))
    for (const field of rawFields) {
      const value = row[{
        part_of_speech: 'partOfSpeech',
        translation_id: 'translationId',
        definition: 'definition',
        example_sentence: 'exampleSentence',
        example_translation: 'exampleTranslation',
        enrichment_status: 'enrichmentStatus',
        enriched_at: 'enrichedAt',
        enrichment_model: 'enrichmentModel',
      }[field] as keyof typeof row]
      if (value === null || value === undefined || (typeof value === 'string' && !value.trim())) {
        languageMissing[field]++
      }
    }
    missingRawByLanguage[row.language] = languageMissing

    const synonyms = synonymsById.get(row.vocabularyId) || []
    if (row.language === 'EN') {
      const target = String(row.exampleTranslationTarget || '').trim()
      if (!target) englishTargetUnavailable++
      else if (targetAppearsInTranslation(String(row.exampleTranslation || ''), target)) englishTargetAvailable++
      else {
        englishTargetUnavailable++
        englishTargetInvalid++
      }
      const missing = getMissingEnglishEnrichmentFields({
        word: row.word,
        part_of_speech: row.partOfSpeech,
        translation_id: row.translationId,
        definition: row.definition,
        example_sentence: row.exampleSentence,
        example_translation: row.exampleTranslation,
        enrichment_status: row.enrichmentStatus,
        enriched_at: row.enrichedAt,
        enrichment_model: row.enrichmentModel,
      }, synonyms)
      if (missing.length) {
        englishIncomplete.push({
          id: row.vocabularyId,
          status: row.enrichmentStatus,
          missing_fields: missing,
        })
      }
    } else if (row.language === 'ID') {
      const invalid = []
      if (!String(row.word || '').trim()) invalid.push('word')
      if (!String(row.definition || '').trim()) invalid.push('definition')
      if (!['VERB', 'NOUN', 'ADJ', 'ADV'].includes(normalizePartOfSpeech(row.partOfSpeech) || '')) {
        invalid.push('part_of_speech')
      }
      if (invalid.length) indonesianInvalid.push({ id: row.vocabularyId, invalid_fields: invalid })
    } else {
      indonesianInvalid.push({ id: row.vocabularyId, invalid_fields: ['language'] })
    }

    const key = `${row.language}\u0000${row.wordKey}`
    const duplicates = duplicateWords.get(key) || []
    duplicates.push(row.vocabularyId)
    duplicateWords.set(key, duplicates)

    const seen = new Set<string>()
    for (const synonym of synonyms) {
      const clean = String(synonym || '').trim()
      if (!clean) {
        emptySynonymCount++
        continue
      }
      const synonymKey = clean.normalize('NFC').toLocaleLowerCase()
      if (seen.has(synonymKey)) duplicateSynonymIds.push(row.vocabularyId)
      seen.add(synonymKey)
    }
  }

  const duplicateVocabularyIds = [...duplicateWords.values()].filter(ids => ids.length > 1).flat()
  return {
    rows,
    synonymsById,
    report: {
      total_vocabulary: rows.length,
      by_language: languageCounts,
      enrichment_status_counts: statusCounts,
      enrichment_fields_empty_or_null_by_language: missingRawByLanguage,
      english_complete_count: (languageCounts.EN || 0) - englishIncomplete.length,
      english_incomplete_count: englishIncomplete.length,
      english_incomplete: englishIncomplete,
      english_translation_target_available: englishTargetAvailable,
      english_translation_target_unavailable: englishTargetUnavailable,
      english_translation_target_invalid: englishTargetInvalid,
      indonesian_invalid_count: indonesianInvalid.length,
      indonesian_invalid: indonesianInvalid,
      synonym_relations: relations.length,
      synonyms_missing_for_english: rows.filter(row =>
        row.language === 'EN' && !(synonymsById.get(row.vocabularyId) || []).length,
      ).length,
      empty_synonym_relations: emptySynonymCount,
      duplicate_synonym_vocabularies: [...new Set(duplicateSynonymIds)],
      orphan_synonym_ids: orphanSynonymIds,
      duplicate_vocabulary_ids: [...new Set(duplicateVocabularyIds)],
    },
  }
}

async function main() {
  const options = parseOptions(process.argv.slice(2))
  try {
    const before = await auditDatabase()
    const planned = options.limit
      ? before.report.english_incomplete.slice(0, options.limit)
      : before.report.english_incomplete
    console.log(JSON.stringify({
      mode: options.apply ? 'apply' : 'dry-run',
      options,
      audit_before: options.apply ? reportSummary(before.report) : before.report,
      planned_english_enrichments: planned.length,
    }, null, 2))
    if (!options.apply) return

    const activeProcessingRows = planned.flatMap(item => {
      const row = before.rows.find(candidate => candidate.vocabularyId === item.id)
      return row?.enrichmentStatus === 'processing' && row.updatedAt
        ? [row.updatedAt.getTime()]
        : []
    })
    if (activeProcessingRows.length) {
      const waitMs = Math.max(
        0,
        Math.max(...activeProcessingRows) + VOCABULARY_ENRICHMENT_STALE_PROCESSING_MS - Date.now() + 100,
      )
      if (waitMs > 0) {
        console.log(`Menunggu ${Math.ceil(waitMs / 1000)} detik agar klaim enrichment lama aman dilanjutkan.`)
        await new Promise(resolve => setTimeout(resolve, waitMs))
      }
    }

    for (let offset = 0; offset < planned.length; offset += options.batchSize) {
      const batch = planned.slice(offset, offset + options.batchSize)
      const result = await enrichVocabularyBatch({
        vocabularyIds: batch.map(item => item.id),
        limit: batch.length,
        concurrency: options.concurrency,
        minDelayMs: options.delayMs,
        forceIfIncomplete: true,
      })
      console.log(JSON.stringify({
        progress: `${Math.min(offset + result.processed, planned.length)}/${planned.length}`,
        completed: result.completed,
        failed: result.failed,
        skipped_completed: result.skipped_completed,
        rate_limited: result.rate_limited,
        remaining_pending: result.remaining_pending,
      }))
      if (result.rate_limited) {
        console.error('Rate limit Gemini tercapai; data yang belum selesai tetap dapat dilanjutkan dengan menjalankan kembali script.')
        break
      }
    }

    const after = await auditDatabase()
    const beforeIds = new Set(before.rows.map(row => row.vocabularyId))
    const afterIds = new Set(after.rows.map(row => row.vocabularyId))
    const missingIds = [...beforeIds].filter(id => !afterIds.has(id))
    const addedIds = [...afterIds].filter(id => !beforeIds.has(id))
    const remainingIds = new Set(after.report.english_incomplete.map(item => item.id))
    const repairedCount = before.report.english_incomplete.filter(item => !remainingIds.has(item.id)).length
    const failures = after.report.english_incomplete.map(item => {
      const row = after.rows.find(candidate => candidate.vocabularyId === item.id)
      return {
        id: item.id,
        status: item.status,
        missing_fields: item.missing_fields,
        reason: row?.enrichmentError || 'Field enrichment masih belum lengkap.',
      }
    })
    console.log(JSON.stringify({
      mode: 'final-report',
      audit_after: reportSummary(after.report),
      repaired_count: repairedCount,
      vocabulary_ids_preserved: missingIds.length === 0 && addedIds.length === 0,
      missing_ids: missingIds,
      unexpected_added_ids: addedIds,
      remaining_english_failures: failures,
      status: failures.length || after.report.indonesian_invalid_count ||
        after.report.duplicate_vocabulary_ids.length || after.report.orphan_synonym_ids.length
        ? 'incomplete'
        : 'complete',
    }, null, 2))
    if (failures.length || missingIds.length || addedIds.length ||
        after.report.indonesian_invalid_count || after.report.duplicate_vocabulary_ids.length ||
        after.report.orphan_synonym_ids.length) {
      process.exitCode = 1
    }
  } finally {
    await closeDatabase()
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Sinkronisasi enrichment gagal.')
  process.exitCode = 1
})
