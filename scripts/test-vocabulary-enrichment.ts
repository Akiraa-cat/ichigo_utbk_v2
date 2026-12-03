import 'dotenv/config'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { eq, inArray } from 'drizzle-orm'
import { parseVocabularyCsv } from '../app/utils/vocabularyCsv'
import { getExampleTranslationTarget, splitVocabularyText } from '../app/utils/vocabularyHighlight.js'
import { createRequestId } from '../app/utils/requestId.js'
import { closeDatabase, getDatabase } from '../server/db'
import { requestLedger, vocabularyImportBatches, vocabularies, vocabularySynonyms } from '../server/db/schema'
import { executeAppAction } from '../server/services/app-data'
import {
  enrichVocabularyBatch,
  enrichVocabularyById,
  getGeminiConfig,
  requestGeminiVocabularyEnrichment,
  validateGeminiEnrichmentJson,
  VocabularyEnrichmentError,
} from '../server/services/vocabulary-enrichment'

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required for application tests.')

const IPA_PATTERN = /[/[][^/\][\n]{1,40}[ˈˌəɪʊɛæɑɔʌɜʃʒθðŋ][^/\][\n]*[/\]]/

async function runUnitTests() {
  // 1. JSON validation + POS normalization + IPA stripping + synonym dedup
  const validated = validateGeminiEnrichmentJson(
    JSON.stringify({
      part_of_speech: 'Verb',
      translation_id: 'Meninggalkan; menelantarkan /əˈbændən/',
      definition: 'To leave someone or something permanently.',
      example_sentence: 'He abandoned his plans to study abroad.',
      example_translation: 'Dia membatalkan rencananya untuk belajar di luar negeri.',
      example_translation_target: 'membatalkan',
      synonyms: ['Leave', 'abandon', 'Desert', 'leave', 'Forsake'],
    }),
    'Abandon',
    'gemini-3.5-flash-lite',
  )
  assert.equal(validated.part_of_speech, 'VERB')
  assert.equal(validated.translation_id, 'Meninggalkan; menelantarkan')
  assert.deepEqual(validated.synonyms, ['Leave', 'Desert', 'Forsake'])
  assert.equal(validated.enrichment_model, 'gemini-3.5-flash-lite')
  assert.equal(validated.example_translation_target, 'membatalkan')

  const translationParts = splitVocabularyText(
    'Dia MEMBATALKAN rencananya untuk belajar di luar negeri.',
    validated.example_translation_target,
  )
  assert.deepEqual(translationParts, [
    { text: 'Dia ', highlight: false },
    { text: 'MEMBATALKAN', highlight: true },
    { text: ' rencananya untuk belajar di luar negeri.', highlight: false },
  ])
  assert.deepEqual(
    splitVocabularyText('Dia pergi meninggalkan rumah.', 'desert'),
    [{ text: 'Dia pergi meninggalkan rumah.', highlight: false }],
  )
  assert.equal(
    getExampleTranslationTarget('Mereka meninggalkan kapal itu.', '', 'Meninggalkan; menghentikan'),
    'Meninggalkan',
  )
  assert.equal(
    getExampleTranslationTarget('Dia pindah ke desa.', '', 'Meninggalkan; menghentikan'),
    '',
  )
  assert.match(createRequestId(), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i)

  // 2. Gemini request uses configured model & x-goog-api-key header, strips fences
  let capturedUrl = ''
  let capturedKey = ''
  const mockSuccess = await requestGeminiVocabularyEnrichment('Abandon', {
    apiKey: 'test-key-should-not-leak',
    model: 'gemini-3.5-flash-lite',
    fetchImpl: (async (url, init) => {
      capturedUrl = String(url)
      capturedKey = String((init?.headers as Record<string, string>)['x-goog-api-key'] || '')
      return new Response(JSON.stringify({
        candidates: [{
          content: {
            parts: [{
              text: '```json\n{"part_of_speech":"VERB","translation_id":"Meninggalkan; menelantarkan.","definition":"To leave completely.","example_sentence":"They abandoned the ship.","example_translation":"Mereka meninggalkan kapal itu.","example_translation_target":"meninggalkan","synonyms":["Leave","Desert"]}\n```',
            }],
          },
        }],
      }), { status: 200, headers: { 'Content-Type': 'application/json' } })
    }) as typeof fetch,
  })
  assert.ok(capturedUrl.includes('/models/gemini-3.5-flash-lite:generateContent'))
  assert.equal(capturedKey, 'test-key-should-not-leak')
  assert.equal(mockSuccess.part_of_speech, 'VERB')
  assert.deepEqual(mockSuccess.synonyms, ['Leave', 'Desert'])

  // 3. Timeout error handling
  let timeoutCalls = 0
  await assert.rejects(
    () => requestGeminiVocabularyEnrichment('Abandon', {
      apiKey: 'test-key-should-not-leak',
      model: 'gemini-3.5-flash-lite',
      maxRetries: 1,
      sleepImpl: async () => undefined,
      fetchImpl: (async () => {
        timeoutCalls++
        const err = new Error('Timed out')
        err.name = 'TimeoutError'
        throw err
      }) as typeof fetch,
    }),
    (err: unknown) => err instanceof VocabularyEnrichmentError &&
      err.code === 'TIMEOUT' &&
      !err.message.includes('test-key-should-not-leak'),
  )
  assert.equal(timeoutCalls, 2)

  // 4. Rate limit (429) retries and then surfaces RATE_LIMIT without leaking API key
  let rateLimitCalls = 0
  await assert.rejects(
    () => requestGeminiVocabularyEnrichment('Abandon', {
      apiKey: 'test-key-should-not-leak',
      model: 'gemini-3.5-flash-lite',
      maxRateLimitRetries: 1,
      sleepImpl: async () => undefined,
      fetchImpl: (async () => {
        rateLimitCalls++
        return new Response('Too many requests', {
          status: 429,
          headers: { 'Retry-After': '1' },
        })
      }) as typeof fetch,
    }),
    (err: unknown) => err instanceof VocabularyEnrichmentError &&
      err.code === 'RATE_LIMIT' &&
      !err.message.includes('test-key-should-not-leak'),
  )
  assert.equal(rateLimitCalls, 2)

  // 5. CSV parser supports word-only EN CSV and full CSV
  const minimalCsv = parseVocabularyCsv('word\nAbandon\nResilient')
  assert.equal(minimalCsv.valid.length, 2)
  assert.equal(minimalCsv.valid[0]?.language, 'EN')
  assert.equal(minimalCsv.valid[0]?.word, 'Abandon')

  const fullCsv = parseVocabularyCsv(
    'language,word,part_of_speech,definition,synonyms,example_sentence\nEN,Candid,ADJ,Truthful and straightforward,Frank;Honest,She gave a candid answer.',
  )
  assert.equal(fullCsv.valid.length, 1)
  assert.equal(fullCsv.valid[0]?.part_of_speech, 'ADJ')

  console.log('[PASS] Unit tests (JSON validation, translation highlight, request UUID, retries, no-leak, CSV parser)')
}

async function pickUnusedTestWord(db: ReturnType<typeof getDatabase>, candidates: string[]): Promise<string> {
  const existing = await db.select({ wordKey: vocabularies.wordKey }).from(vocabularies)
  const existingSet = new Set(existing.map(row => row.wordKey))
  for (const word of candidates) {
    if (!existingSet.has(word.toLowerCase())) return word
  }
  return `abandonment-${randomUUID().slice(0, 8)}`
}

async function runIntegrationTests() {
  const db = getDatabase()
  const createdIds: string[] = []
  const createdRequestIds: string[] = []
  const createdImportIds: string[] = []
  const config = getGeminiConfig()

  try {
    const idRequestId = randomUUID()
    const idWord = `Uji-${randomUUID().slice(0, 6)}`
    createdRequestIds.push(idRequestId)
    const indonesian = await executeAppAction('saveVocabulary', {
      vocabulary_id: '',
      data: {
        language: 'ID',
        word: idWord,
        part_of_speech: 'NOUN',
        definition: 'Kata untuk pengujian.',
        synonyms: [],
        auto_enrich: false,
      },
      request_id: idRequestId,
    }, 'akiraatsuuu') as { vocabulary_id: string; language: string; enrichment_status: string }
    createdIds.push(indonesian.vocabulary_id)
    assert.equal(indonesian.language, 'ID')
    assert.equal(indonesian.enrichment_status, 'completed')
    console.log('[PASS] Manual Indonesian vocabulary persistence')

    const csvRequestId = randomUUID()
    const csvImportId = randomUUID()
    const csvWord = `CsvTest-${randomUUID().slice(0, 6)}`
    createdRequestIds.push(csvRequestId)
    createdImportIds.push(csvImportId)
    const csvResult = await executeAppAction('bulkImportVocabularyBatch', {
      import_id: csvImportId,
      request_id: csvRequestId,
      batch_number: 1,
      total_rows: 1,
      items: [{
        row_number: 2,
        language: 'EN',
        word: csvWord,
        part_of_speech: 'NOUN',
        translation_id: 'Kata uji',
        definition: 'A vocabulary item used to test CSV batch import.',
        example_sentence: `${csvWord} is a test item.`,
        example_translation: `${csvWord} adalah data uji.`,
        example_translation_target: csvWord,
        synonyms: ['Sample'],
        auto_enrich: false,
      }],
    }, 'akiraatsuuu') as { total_imported: number }
    assert.equal(csvResult.total_imported, 1)
    const csvRows = await db.select().from(vocabularies)
      .where(eq(vocabularies.wordKey, csvWord.toLowerCase()))
    assert.equal(csvRows.length, 1)
    createdIds.push(csvRows[0].vocabularyId)
    console.log('[PASS] CSV batch import persistence regression')

    // A. Live Gemini + DB persistence test (if GEMINI_API_KEY is present)
    if (config.apiKey) {
      const liveWord = await pickUnusedTestWord(db, ['Abandon', 'Ephemeral', 'Ubiquitous', 'Magnanimous', 'Pragmatic'])
      const reqId = randomUUID()
      createdRequestIds.push(reqId)

      const saved = await executeAppAction('saveVocabulary', {
        vocabulary_id: '',
        data: { language: 'EN', word: liveWord, synonyms: [], auto_enrich: true },
        request_id: reqId,
      }, 'akiraatsuuu') as { vocabulary_id: string; enrichment_status: string }
      createdIds.push(saved.vocabulary_id)
      assert.equal(saved.enrichment_status, 'pending')

      const enriched = await enrichVocabularyById(saved.vocabulary_id)
      const vocab = enriched.vocabulary
      if (vocab.enrichment_status !== 'completed') {
        throw new Error(`Live Gemini enrichment failed for "${liveWord}": ${vocab.enrichment_error || 'unknown error'}`)
      }
      assert.ok(vocab.translation_id.length > 0, 'translation_id must be populated')
      assert.ok(vocab.definition.length > 0, 'definition must be populated')
      assert.ok(vocab.example_sentence.length > 0, 'example_sentence must be populated')
      assert.ok(vocab.example_translation.length > 0, 'example_translation must be populated')
      assert.ok(vocab.part_of_speech.length > 0, 'part_of_speech must be populated')
      assert.ok(vocab.synonyms.length > 0, 'synonyms must be saved in vocabulary_synonyms')
      assert.equal(vocab.enrichment_model, config.model)
      assert.ok(vocab.enriched_at.length > 0, 'enriched_at must be populated')

      // Assert no IPA / phonetic symbols anywhere
      for (const field of [vocab.translation_id, vocab.definition, vocab.example_sentence, vocab.example_translation, ...vocab.synonyms]) {
        assert.ok(!IPA_PATTERN.test(field), `Unexpected IPA notation found in: ${field}`)
      }

      // Verify synonyms stored in relational table
      const synRows = await db.select().from(vocabularySynonyms)
        .where(eq(vocabularySynonyms.vocabularyId, saved.vocabulary_id))
      assert.equal(synRows.length, vocab.synonyms.length)

      // B. Ensure completed vocabulary is NEVER re-requested
      let duplicateCalls = 0
      const skippedOutcome = await enrichVocabularyById(saved.vocabulary_id, {
        enricher: async () => {
          duplicateCalls++
          throw new Error('Should not be called for completed vocabulary')
        },
      })
      assert.equal(skippedOutcome.skipped, true)
      assert.equal(duplicateCalls, 0)

      console.log(`[PASS] Live Gemini (${config.model}) enrichment + DB persistence + no-reprocess check for "${liveWord}"`)
    } else {
      console.log('[SKIP] Live Gemini API call skipped because GEMINI_API_KEY is empty')
    }

    // C. Failure preserves original vocabulary + Retry transitions to completed
    const failWord = `TestWord-${randomUUID().slice(0, 6)}`
    const failReqId = randomUUID()
    createdRequestIds.push(failReqId)
    const failSaved = await executeAppAction('saveVocabulary', {
      vocabulary_id: '',
      data: { language: 'EN', word: failWord, synonyms: [], auto_enrich: true },
      request_id: failReqId,
    }, 'akiraatsuuu') as { vocabulary_id: string }
    createdIds.push(failSaved.vocabulary_id)

    const failedOutcome = await enrichVocabularyById(failSaved.vocabulary_id, {
      enricher: async () => {
        throw new VocabularyEnrichmentError('Simulasi timeout Gemini API', 'TIMEOUT')
      },
    })
    assert.equal(failedOutcome.vocabulary.word, failWord)
    assert.equal(failedOutcome.vocabulary.enrichment_status, 'failed')
    assert.ok(failedOutcome.vocabulary.enrichment_error.includes('Simulasi timeout'))

    const retryOutcome = await enrichVocabularyById(failSaved.vocabulary_id, {
      enricher: async () => ({
        part_of_speech: 'NOUN',
        translation_id: 'Kata uji',
        definition: 'A word used for automated testing.',
        example_sentence: `The engineer verified ${failWord} in PostgreSQL.`,
        example_translation: `Insinyur memverifikasi ${failWord} di PostgreSQL.`,
        synonyms: ['Sample', 'Probe'],
        enrichment_model: config.model,
      }),
    })
    assert.equal(retryOutcome.vocabulary.enrichment_status, 'completed')
    assert.equal(retryOutcome.vocabulary.translation_id, 'Kata uji')
    assert.deepEqual(retryOutcome.vocabulary.synonyms, ['Sample', 'Probe'])
    console.log('[PASS] Failure preserves original vocabulary + Retry succeeds')

    // D. Batch processing: bounded concurrency, skip completed, rate-limit pause, resume
    const batchIds: string[] = []
    for (let i = 0; i < 4; i++) {
      const reqId = randomUUID()
      createdRequestIds.push(reqId)
      const word = `BatchTest-${i}-${randomUUID().slice(0, 6)}`
      const row = await executeAppAction('saveVocabulary', {
        vocabulary_id: '',
        data: {
          language: 'EN',
          word,
          // First item is already completed
          ...(i === 0
            ? {
                part_of_speech: 'NOUN',
                translation_id: 'Sudah selesai',
                definition: 'Already enriched item.',
                example_sentence: `${word} is ready.`,
                example_translation: `${word} sudah siap.`,
                synonyms: ['Ready'],
                auto_enrich: false,
              }
            : { synonyms: [], auto_enrich: true }),
        },
        request_id: reqId,
      }, 'akiraatsuuu') as { vocabulary_id: string }
      createdIds.push(row.vocabulary_id)
      batchIds.push(row.vocabulary_id)
    }

    let inFlight = 0
    let maxInFlight = 0
    let callCount = 0
    const partialBatch = await enrichVocabularyBatch({
      vocabularyIds: batchIds,
      limit: 10,
      concurrency: 2,
      minDelayMs: 10,
      enricher: async (word) => {
        inFlight++
        maxInFlight = Math.max(maxInFlight, inFlight)
        callCount++
        try {
          await new Promise(resolve => setTimeout(resolve, 25))
          if (word.startsWith('BatchTest-2-')) {
            throw new VocabularyEnrichmentError('Rate limit hit', 'RATE_LIMIT')
          }
          return {
            part_of_speech: 'ADJ',
            translation_id: `Arti ${word}`,
            definition: `Definition for ${word}.`,
            example_sentence: `Example with ${word}.`,
            example_translation: `Contoh dengan ${word}.`,
            synonyms: ['Equivalent'],
            enrichment_model: config.model,
          }
        } finally {
          inFlight--
        }
      },
    })
    assert.equal(partialBatch.skipped_completed, 1)
    assert.equal(partialBatch.rate_limited, true)
    assert.ok(maxInFlight <= 2, `Expected concurrency <= 2, got ${maxInFlight}`)

    // Resume batch: completed items must be skipped, remaining pending/failed items complete
    let resumedCalls = 0
    const resumedBatch = await enrichVocabularyBatch({
      vocabularyIds: batchIds,
      limit: 10,
      concurrency: 2,
      minDelayMs: 10,
      enricher: async (word) => {
        resumedCalls++
        return {
          part_of_speech: 'ADJ',
          translation_id: `Arti ${word}`,
          definition: `Definition for ${word}.`,
          example_sentence: `Example with ${word}.`,
          example_translation: `Contoh dengan ${word}.`,
          synonyms: ['Equivalent'],
          enrichment_model: config.model,
        }
      },
    })
    assert.ok(resumedBatch.skipped_completed >= 2)
    assert.equal(resumedBatch.failed, 0)
    assert.equal(resumedCalls, resumedBatch.completed)
    assert.ok(resumedCalls >= 1 && resumedCalls <= 2)
    console.log('[PASS] Batch enrichment (concurrency limit, skip completed, rate-limit pause & resume)')
  } finally {
    if (createdIds.length) {
      await db.delete(vocabularies).where(inArray(vocabularies.vocabularyId, createdIds))
    }
    if (createdRequestIds.length) {
      await db.delete(requestLedger).where(inArray(requestLedger.requestId, createdRequestIds))
    }
    if (createdImportIds.length) {
      await db.delete(vocabularyImportBatches).where(inArray(vocabularyImportBatches.importId, createdImportIds))
    }
  }
}

async function main() {
  try {
    await runUnitTests()
    await runIntegrationTests()
    console.log('ALL VOCABULARY ENRICHMENT TESTS PASSED')
  } finally {
    await closeDatabase()
  }
}

main().catch((error) => {
  console.error(error)
  process.exitCode = 1
})
