import { randomUUID } from 'node:crypto'
import { and, asc, eq, inArray, lt, or } from 'drizzle-orm'
import { getDatabase } from '../db'
import { vocabularies, vocabularySynonyms } from '../db/schema'
import { AppError } from '../utils/app-error'
import {
  loadVocabulary,
  mapVocabulary,
  normalizePartOfSpeech,
  PARTS_OF_SPEECH,
} from '../utils/vocabulary'
import { getMissingEnglishEnrichmentFields } from '../utils/vocabulary-enrichment-audit'

const DEFAULT_GEMINI_MODEL = 'gemini-3.5-flash-lite'
const DEFAULT_TIMEOUT_MS = 25_000
const DEFAULT_BATCH_CONCURRENCY = 2
const DEFAULT_MIN_DELAY_MS = 350
export const VOCABULARY_ENRICHMENT_STALE_PROCESSING_MS = 2 * 60 * 1000
const MAX_SYNONYMS = 6

export type EnrichmentErrorCode =
  | 'CONFIG_ERROR'
  | 'RATE_LIMIT'
  | 'TIMEOUT'
  | 'API_ERROR'
  | 'INVALID_RESPONSE'

export class VocabularyEnrichmentError extends Error {
  readonly code: EnrichmentErrorCode
  readonly retryable: boolean
  readonly statusCode?: number
  readonly retryAfterMs?: number

  constructor(
    message: string,
    code: EnrichmentErrorCode,
    options: { retryable?: boolean; statusCode?: number; retryAfterMs?: number } = {},
  ) {
    super(message)
    this.name = 'VocabularyEnrichmentError'
    this.code = code
    this.retryable = options.retryable ?? (code === 'RATE_LIMIT' || code === 'TIMEOUT')
    this.statusCode = options.statusCode
    this.retryAfterMs = options.retryAfterMs
  }
}

export interface VocabularyEnrichmentPayload {
  part_of_speech: string
  translation_id: string
  definition: string
  example_sentence: string
  example_translation: string
  example_translation_target?: string | null
  synonyms: string[]
  enrichment_model: string
}

export interface GeminiEnrichOptions {
  apiKey?: string
  model?: string
  timeoutMs?: number
  maxRetries?: number
  maxRateLimitRetries?: number
  existingExampleSentence?: string
  fetchImpl?: typeof fetch
  sleepImpl?: (ms: number) => Promise<void>
}

export type EnricherFn = (
  word: string,
  options?: { existingExampleSentence?: string },
) => Promise<VocabularyEnrichmentPayload>

const defaultSleep = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms))

function stripPhoneticArtifacts(text: string): string {
  return text
    // Strip slash-delimited IPA like /əˈbændən/ or [əˈbændən]
    .replace(/\s*[/[][^/\][\n]{1,40}[ˈˌəɪʊɛæɑɔʌɜʃʒθðŋ][^/\][\n]*[/\]]/g, '')
    .replace(/\s*\((?:IPA|phonetic|pronunciation)\s*:[^)]*\)/gi, '')
    .replace(/\s{2,}/g, ' ')
    .trim()
}

function cleanTextField(value: unknown, fieldName: string): string {
  if (typeof value !== 'string') {
    throw new VocabularyEnrichmentError(
      `Respons Gemini tidak menyertakan field "${fieldName}" yang valid.`,
      'INVALID_RESPONSE',
      { retryable: true },
    )
  }
  const cleaned = stripPhoneticArtifacts(value.replace(/\u0000/g, '').trim())
  if (!cleaned) {
    throw new VocabularyEnrichmentError(
      `Respons Gemini mengembalikan "${fieldName}" kosong.`,
      'INVALID_RESPONSE',
      { retryable: true },
    )
  }
  return cleaned
}

function cleanSynonyms(value: unknown, targetWord: string): string[] {
  if (!Array.isArray(value)) {
    throw new VocabularyEnrichmentError(
      'Respons Gemini tidak menyertakan array "synonyms" yang valid.',
      'INVALID_RESPONSE',
      { retryable: true },
    )
  }
  const targetKey = targetWord.normalize('NFC').toLowerCase()
  const seen = new Set<string>()
  const result: string[] = []
  for (const item of value) {
    if (typeof item !== 'string') continue
    const cleaned = stripPhoneticArtifacts(item.replace(/\u0000/g, '').trim())
    if (!cleaned) continue
    const key = cleaned.normalize('NFC').toLowerCase()
    if (key === targetKey || seen.has(key)) continue
    seen.add(key)
    result.push(cleaned)
    if (result.length >= MAX_SYNONYMS) break
  }
  if (!result.length) {
    throw new VocabularyEnrichmentError(
      'Respons Gemini tidak menghasilkan sinonim yang valid.',
      'INVALID_RESPONSE',
      { retryable: true },
    )
  }
  return result
}

function isPhraseInText(text: string, phrase: string): boolean {
  const escaped = phrase.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  return new RegExp(`(^|[^\\p{L}\\p{N}])${escaped}(?=$|[^\\p{L}\\p{N}])`, 'iu').test(text)
}

function cleanTranslationTarget(value: unknown, translation: string): string | null {
  if (typeof value !== 'string') return null
  const target = stripPhoneticArtifacts(value.replace(/\u0000/g, '').trim())
  return target && isPhraseInText(translation, target) ? target : null
}

function parseJsonObjectText(rawText: string): Record<string, unknown> {
  const trimmed = rawText.trim()
  const unfenced = trimmed
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .trim()
  let parsed: unknown
  try {
    parsed = JSON.parse(unfenced)
  } catch {
    throw new VocabularyEnrichmentError(
      'Respons Gemini bukan JSON terstruktur yang valid.',
      'INVALID_RESPONSE',
      { retryable: true },
    )
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new VocabularyEnrichmentError(
      'Format objek JSON dari Gemini tidak sesuai.',
      'INVALID_RESPONSE',
      { retryable: true },
    )
  }
  return parsed as Record<string, unknown>
}

export function validateGeminiEnrichmentJson(
  rawJson: unknown,
  targetWord: string,
  model: string,
): VocabularyEnrichmentPayload {
  const obj = typeof rawJson === 'string'
    ? parseJsonObjectText(rawJson)
    : (rawJson && typeof rawJson === 'object' && !Array.isArray(rawJson)
        ? rawJson as Record<string, unknown>
        : (() => {
            throw new VocabularyEnrichmentError(
              'Format respons Gemini tidak valid.',
              'INVALID_RESPONSE',
              { retryable: true },
            )
          })())

  const partOfSpeech = normalizePartOfSpeech(obj.part_of_speech)
  if (!partOfSpeech) {
    throw new VocabularyEnrichmentError(
      'Respons Gemini mengembalikan part_of_speech yang tidak dikenali.',
      'INVALID_RESPONSE',
      { retryable: true },
    )
  }

  return {
    part_of_speech: partOfSpeech,
    translation_id: cleanTextField(obj.translation_id, 'translation_id'),
    definition: cleanTextField(obj.definition, 'definition'),
    example_sentence: cleanTextField(obj.example_sentence, 'example_sentence'),
    example_translation: cleanTextField(obj.example_translation, 'example_translation'),
    example_translation_target: cleanTranslationTarget(obj.example_translation_target, String(obj.example_translation || '')),
    synonyms: cleanSynonyms(obj.synonyms, targetWord),
    enrichment_model: model,
  }
}

function parseRetryAfterMs(headerValue: string | null): number | undefined {
  if (!headerValue) return undefined
  const seconds = Number(headerValue)
  if (Number.isFinite(seconds) && seconds > 0) {
    return Math.min(seconds * 1000, 60_000)
  }
  const parsedDate = Date.parse(headerValue)
  if (Number.isFinite(parsedDate)) {
    const delta = parsedDate - Date.now()
    if (delta > 0) return Math.min(delta, 60_000)
  }
  return undefined
}

export function getGeminiConfig(): { apiKey: string; model: string } {
  return {
    apiKey: String(process.env.GEMINI_API_KEY || '').trim(),
    model: String(process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL).trim() || DEFAULT_GEMINI_MODEL,
  }
}

export async function requestGeminiVocabularyEnrichment(
  word: string,
  options: GeminiEnrichOptions = {},
): Promise<VocabularyEnrichmentPayload> {
  const cleanWord = String(word || '').trim()
  if (!cleanWord) {
    throw new VocabularyEnrichmentError('Kata bahasa Inggris wajib diisi.', 'INVALID_RESPONSE', {
      retryable: false,
    })
  }

  const config = getGeminiConfig()
  const apiKey = options.apiKey !== undefined ? options.apiKey.trim() : config.apiKey
  const model = (options.model !== undefined ? options.model.trim() : config.model) || DEFAULT_GEMINI_MODEL
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const maxRetries = options.maxRetries ?? options.maxRateLimitRetries ?? 2
  const fetchImpl = options.fetchImpl ?? fetch
  const sleepImpl = options.sleepImpl ?? defaultSleep

  if (!apiKey) {
    throw new VocabularyEnrichmentError(
      'GEMINI_API_KEY belum dikonfigurasi di environment server.',
      'CONFIG_ERROR',
      { retryable: false },
    )
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`
  const existingExample = String(options.existingExampleSentence || '').trim()

  const promptLines = [
    `Analyze the English vocabulary word/phrase: "${cleanWord}".`,
    'Target audience: Indonesian students preparing for UTBK-SNBT English literacy.',
    'Return strictly valid JSON matching the schema with:',
    '1. "part_of_speech": primary grammatical class from VERB, NOUN, ADJ, ADV, PREP, CONJ, PRON, DET, INTERJ, PHRASE (prefer VERB, NOUN, ADJ, ADV for standard words).',
    '2. "translation_id": natural, contextual Indonesian translation(s) separated by "; " when multiple core senses apply (e.g. "Meninggalkan; menelantarkan; menghentikan.").',
    '3. "definition": clear, concise English definition in 1 sentence.',
    existingExample
      ? `4. "example_sentence": keep or refine this English example sentence cleanly: "${existingExample}".`
      : '4. "example_sentence": one natural, clear English sentence using the target word in context.',
    '5. "example_translation": natural, contextual Indonesian translation of "example_sentence" (avoid stiff literal translation).',
    '6. "example_translation_target": the exact Indonesian word or phrase in "example_translation" that translates the target word as used in "example_sentence", including the correct inflected form; use an empty string only if no unambiguous equivalent appears.',
    '7. "synonyms": 2 to 5 relevant English synonyms in title case (do not include the target word itself).',
    'CRITICAL RULES:',
    '- NEVER include phonetic transcriptions, IPA symbols, slash pronunciations (/.../), or pronunciation guides anywhere.',
    '- Do NOT include extra keys or markdown.',
  ]

  const requestBody = {
    systemInstruction: {
      parts: [
        {
          text: 'You are a bilingual English-Indonesian lexicographer. Always return accurate structured JSON without any phonetic transcription or IPA notation.',
        },
      ],
    },
    contents: [
      {
        role: 'user',
        parts: [{ text: promptLines.join('\n') }],
      },
    ],
    generationConfig: {
      temperature: 0.2,
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'OBJECT',
        properties: {
          part_of_speech: {
            type: 'STRING',
            enum: [...PARTS_OF_SPEECH],
          },
          translation_id: { type: 'STRING' },
          definition: { type: 'STRING' },
          example_sentence: { type: 'STRING' },
          example_translation: { type: 'STRING' },
          example_translation_target: { type: 'STRING' },
          synonyms: {
            type: 'ARRAY',
            items: { type: 'STRING' },
          },
        },
        required: [
          'part_of_speech',
          'translation_id',
          'definition',
          'example_sentence',
          'example_translation',
          'example_translation_target',
          'synonyms',
        ],
      },
    },
  }

  for (let attempt = 0; attempt <= maxRetries; attempt++) {
    let response: Response
    try {
      response = await fetchImpl(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-goog-api-key': apiKey,
        },
        body: JSON.stringify(requestBody),
        signal: AbortSignal.timeout(timeoutMs),
      })
    } catch (error) {
      const isTimeout = error instanceof Error &&
        (error.name === 'TimeoutError' || error.name === 'AbortError')
      if (attempt < maxRetries) {
        await sleepImpl(Math.min(1000 * (attempt + 1), 5000))
        continue
      }
      if (isTimeout) {
        throw new VocabularyEnrichmentError(
          'Permintaan ke Gemini API melebihi batas waktu (timeout).',
          'TIMEOUT',
          { retryable: true },
        )
      }
      throw new VocabularyEnrichmentError(
        'Gagal terhubung ke Gemini API.',
        'API_ERROR',
        { retryable: true },
      )
    }

    if (response.status === 429) {
      const retryAfterMs = parseRetryAfterMs(response.headers.get('retry-after')) ?? (1500 * (attempt + 1))
      if (attempt < maxRetries) {
        await sleepImpl(Math.min(retryAfterMs, 5000))
        continue
      }
      throw new VocabularyEnrichmentError(
        'Batas permintaan (rate limit) Gemini API tercapai. Silakan coba lagi sebentar lagi.',
        'RATE_LIMIT',
        { retryable: true, statusCode: 429, retryAfterMs },
      )
    }

    if (response.status >= 500) {
      if (attempt < maxRetries) {
        await sleepImpl(1000 * (attempt + 1))
        continue
      }
      throw new VocabularyEnrichmentError(
        `Layanan Gemini API sementara bermasalah (HTTP ${response.status}).`,
        'API_ERROR',
        { retryable: true, statusCode: response.status },
      )
    }

    if (!response.ok) {
      let providerMessage = ''
      try {
        const errorJson = await response.json() as { error?: { message?: unknown } }
        if (typeof errorJson?.error?.message === 'string') {
          providerMessage = errorJson.error.message.slice(0, 180)
        }
      } catch {
        // Ignore unparseable error body
      }
      throw new VocabularyEnrichmentError(
        providerMessage
          ? `Gemini API menolak permintaan (HTTP ${response.status}): ${providerMessage}`
          : `Gemini API gagal memproses permintaan (HTTP ${response.status}).`,
        'API_ERROR',
        { retryable: false, statusCode: response.status },
      )
    }

    let responseData: Record<string, unknown>
    try {
      responseData = await response.json() as Record<string, unknown>
    } catch {
      if (attempt < maxRetries) {
        await sleepImpl(Math.min(1000 * (attempt + 1), 5000))
        continue
      }
      throw new VocabularyEnrichmentError(
        'Respons Gemini API tidak dapat dibaca sebagai JSON.',
        'INVALID_RESPONSE',
        { retryable: true },
      )
    }

    const candidates = Array.isArray(responseData.candidates) ? responseData.candidates : []
    const firstCandidate = candidates[0] as {
      finishReason?: unknown
      content?: { parts?: Array<{ text?: unknown }> }
    } | undefined

    const rawText = firstCandidate?.content?.parts
      ?.map(part => (typeof part?.text === 'string' ? part.text : ''))
      .join('')
      .trim()

    if (!rawText) {
      if (attempt < maxRetries) {
        await sleepImpl(Math.min(1000 * (attempt + 1), 5000))
        continue
      }
      const reason = typeof firstCandidate?.finishReason === 'string' ? firstCandidate.finishReason : ''
      throw new VocabularyEnrichmentError(
        reason
          ? `Gemini API tidak menghasilkan teks vocabulary (${reason}).`
          : 'Gemini API tidak menghasilkan teks vocabulary.',
        'INVALID_RESPONSE',
        { retryable: true },
      )
    }

    try {
      return validateGeminiEnrichmentJson(rawText, cleanWord, model)
    } catch (error) {
      if (error instanceof VocabularyEnrichmentError && error.retryable && attempt < maxRetries) {
        await sleepImpl(Math.min(1000 * (attempt + 1), 5000))
        continue
      }
      throw error
    }
  }

  throw new VocabularyEnrichmentError(
    'Permintaan ke Gemini API gagal setelah percobaan ulang.',
    'API_ERROR',
    { retryable: true },
  )
}

function getMissingFields(row: typeof vocabularies.$inferSelect, synonyms: string[]) {
  return getMissingEnglishEnrichmentFields({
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
}

export async function enrichVocabularyById(
  vocabularyId: string,
  options: { enricher?: EnricherFn; forceIfIncomplete?: boolean } = {},
) {
  const id = String(vocabularyId || '').trim()
  if (!id) throw new AppError('Vocabulary ID wajib diisi.')

  const db = getDatabase()
  const [current] = await db.select().from(vocabularies)
    .where(eq(vocabularies.vocabularyId, id)).limit(1)
  if (!current) throw new AppError('Vocabulary not found.')

  const currentSynonyms = await db.select().from(vocabularySynonyms)
    .where(eq(vocabularySynonyms.vocabularyId, id))
    .orderBy(asc(vocabularySynonyms.sortOrder))
  const missingFields = current.language === 'EN'
    ? getMissingFields(current, currentSynonyms.map(row => row.synonym))
    : []

  if (
    current.enrichmentStatus === 'completed' &&
    (!options.forceIfIncomplete || missingFields.length === 0)
  ) {
    const item = await loadVocabulary(db, id)
    return { vocabulary: item, skipped: true }
  }

  // Only English vocabularies are enriched via Gemini.
  if (current.language !== 'EN') {
    const item = await loadVocabulary(db, id)
    return { vocabulary: item, skipped: true }
  }

  const staleCutoff = new Date(Date.now() - VOCABULARY_ENRICHMENT_STALE_PROCESSING_MS)
  const claimedAt = new Date()
  const claimConditions = [
    eq(vocabularies.vocabularyId, id),
    or(
      inArray(vocabularies.enrichmentStatus, ['pending', 'failed']),
      and(
        eq(vocabularies.enrichmentStatus, 'processing'),
        lt(vocabularies.updatedAt, staleCutoff),
      ),
      ...(options.forceIfIncomplete ? [eq(vocabularies.enrichmentStatus, 'completed')] : []),
    ),
  ]
  const [claimed] = await db.update(vocabularies)
    .set({
      enrichmentStatus: 'processing',
      enrichmentError: null,
      updatedAt: claimedAt,
    })
    .where(and(...claimConditions))
    .returning()

  if (!claimed) {
    const item = await loadVocabulary(db, id)
    return { vocabulary: item, skipped: item.enrichment_status === 'completed' }
  }

  const enricher = options.enricher ?? ((word, ctx) => requestGeminiVocabularyEnrichment(word, ctx))
  try {
    const existingExample = String(claimed.exampleSentence || '').trim()
    const generated = await enricher(claimed.word, {
      existingExampleSentence: existingExample || undefined,
    })

    const completedAt = new Date()
    const updated = await db.transaction(async (tx) => {
      const existingSynonymsRows = await tx.select().from(vocabularySynonyms)
        .where(eq(vocabularySynonyms.vocabularyId, id))
        .orderBy(asc(vocabularySynonyms.sortOrder))
      const seenSynonyms = new Set<string>()
      const duplicateSynonymIds: string[] = []
      for (const row of existingSynonymsRows) {
        const key = row.synonym.trim().normalize('NFC').toLocaleLowerCase()
        if (!key || seenSynonyms.has(key)) duplicateSynonymIds.push(row.synonymId)
        else seenSynonyms.add(key)
      }
      const additions = generated.synonyms.filter((synonym) => {
        const key = synonym.trim().normalize('NFC').toLocaleLowerCase()
        if (!key || seenSynonyms.has(key)) return false
        seenSynonyms.add(key)
        return true
      })

      const nextPartOfSpeech = normalizePartOfSpeech(claimed.partOfSpeech) || generated.part_of_speech
      const nextDefinition = String(claimed.definition || '').trim() || generated.definition
      const nextExampleSentence = existingExample || generated.example_sentence

      await tx.update(vocabularies)
        .set({
          partOfSpeech: nextPartOfSpeech,
          translationId: String(claimed.translationId || '').trim() || generated.translation_id,
          definition: nextDefinition,
          exampleSentence: nextExampleSentence,
          exampleTranslation: generated.example_translation,
          exampleTranslationTarget: generated.example_translation_target || null,
          enrichmentStatus: 'completed',
          enrichedAt: completedAt,
          enrichmentModel: generated.enrichment_model,
          enrichmentError: null,
          updatedAt: completedAt,
        })
        .where(eq(vocabularies.vocabularyId, id))

      if (duplicateSynonymIds.length) {
        await tx.delete(vocabularySynonyms).where(inArray(vocabularySynonyms.synonymId, duplicateSynonymIds))
      }
      if (additions.length) {
        const nextSortOrder = Math.max(0, ...existingSynonymsRows.map(row => row.sortOrder)) + 1
        await tx.insert(vocabularySynonyms).values(additions.map((synonym, index) => ({
          synonymId: randomUUID(),
          vocabularyId: id,
          synonym,
          sortOrder: nextSortOrder + index,
          createdAt: completedAt,
        })))
      }

      return loadVocabulary(tx, id)
    })

    return { vocabulary: updated, skipped: false }
  } catch (error) {
    const safeError = error instanceof Error
      ? error.message.slice(0, 400)
      : 'Enrichment vocabulary gagal diproses.'
    const failedAt = new Date()
    await db.update(vocabularies)
      .set({
        enrichmentStatus: 'failed',
        enrichmentError: safeError,
        updatedAt: failedAt,
      })
      .where(eq(vocabularies.vocabularyId, id))

    const saved = await loadVocabulary(db, id)
    return {
      vocabulary: saved,
      skipped: false,
      error: safeError,
      error_code: error instanceof VocabularyEnrichmentError ? error.code : 'API_ERROR',
    }
  }
}

export async function enrichVocabularyBatch(options: {
  vocabularyIds?: string[]
  limit?: number
  concurrency?: number
  minDelayMs?: number
  enricher?: EnricherFn
  sleepImpl?: (ms: number) => Promise<void>
  forceIfIncomplete?: boolean
} = {}) {
  const db = getDatabase()
  const limit = Math.min(25, Math.max(1, options.limit ?? 10))
  const concurrency = Math.min(3, Math.max(1, options.concurrency ?? DEFAULT_BATCH_CONCURRENCY))
  const minDelayMs = Math.max(0, options.minDelayMs ?? DEFAULT_MIN_DELAY_MS)
  const sleepImpl = options.sleepImpl ?? defaultSleep

  const requestedIds = Array.isArray(options.vocabularyIds)
    ? [...new Set(options.vocabularyIds.map(id => String(id || '').trim()).filter(Boolean))]
    : []

  const candidates = requestedIds.length
    ? await db.select().from(vocabularies)
      .where(and(
        eq(vocabularies.language, 'EN'),
        inArray(vocabularies.vocabularyId, requestedIds),
      ))
      .orderBy(asc(vocabularies.createdAt), asc(vocabularies.word))
    : await db.select().from(vocabularies)
      .where(and(
        eq(vocabularies.language, 'EN'),
        inArray(vocabularies.enrichmentStatus, ['pending', 'failed']),
      ))
      .orderBy(asc(vocabularies.createdAt), asc(vocabularies.word))
      .limit(limit)

  const candidateSynonymRows = candidates.length
    ? await db.select().from(vocabularySynonyms)
      .where(inArray(vocabularySynonyms.vocabularyId, candidates.map(row => row.vocabularyId)))
      .orderBy(asc(vocabularySynonyms.sortOrder))
    : []
  const synonymsById = new Map<string, string[]>()
  for (const row of candidateSynonymRows) {
    const list = synonymsById.get(row.vocabularyId) || []
    list.push(row.synonym)
    synonymsById.set(row.vocabularyId, list)
  }
  const eligible = candidates.filter((row) =>
    row.enrichmentStatus === 'pending' ||
    row.enrichmentStatus === 'failed' ||
    (options.forceIfIncomplete &&
      getMissingFields(row, synonymsById.get(row.vocabularyId) || []).length > 0),
  )
  const skippedCompleted = candidates.filter(row =>
    row.enrichmentStatus === 'completed' &&
    !eligible.some(item => item.vocabularyId === row.vocabularyId),
  ).length
  const pendingRows = eligible
    .slice(0, limit)

  if (!pendingRows.length) {
    const mapped = candidates.length
      ? await Promise.all(candidates.map(async row => {
          const relations = await db.select().from(vocabularySynonyms)
            .where(eq(vocabularySynonyms.vocabularyId, row.vocabularyId))
            .orderBy(asc(vocabularySynonyms.sortOrder))
          return mapVocabulary(row, relations.map(r => r.synonym))
        }))
      : []
    return {
      processed: 0,
      completed: 0,
      failed: 0,
      skipped_completed: skippedCompleted,
      rate_limited: false,
      remaining_pending: await countRemainingEnrichments(db),
      items: mapped,
    }
  }

  let cursor = 0
  let rateLimited = false
  let lastDispatchAt = 0
  let dispatchChain = Promise.resolve()

  const scheduleSlot = () => {
    const run = dispatchChain.then(async () => {
      if (minDelayMs > 0 && lastDispatchAt > 0) {
        const waitMs = minDelayMs - (Date.now() - lastDispatchAt)
        if (waitMs > 0) await sleepImpl(waitMs)
      }
      lastDispatchAt = Date.now()
    })
    dispatchChain = run.catch(() => undefined)
    return run
  }

  const results: Array<{
    vocabulary: ReturnType<typeof mapVocabulary>
    skipped: boolean
    error?: string
    error_code?: string
  }> = []

  const worker = async () => {
    while (true) {
      if (rateLimited) return
      const index = cursor++
      const target = pendingRows[index]
      if (!target) return
      await scheduleSlot()
      if (rateLimited) return
      const outcome = await enrichVocabularyById(target.vocabularyId, {
        enricher: options.enricher,
        forceIfIncomplete: options.forceIfIncomplete,
      })
      results.push(outcome)
      if (outcome.error_code === 'RATE_LIMIT') {
        rateLimited = true
        return
      }
    }
  }

  await Promise.all(
    Array.from({ length: Math.min(concurrency, pendingRows.length) }, () => worker()),
  )

  const completed = results.filter(item => !item.error && item.vocabulary.enrichment_status === 'completed').length
  const failed = results.filter(item => item.vocabulary.enrichment_status === 'failed').length

  return {
    processed: results.length,
    completed,
    failed,
    skipped_completed: skippedCompleted,
    rate_limited: rateLimited,
    remaining_pending: await countRemainingEnrichments(db),
    items: results.map(item => item.vocabulary),
  }
}

async function countRemainingEnrichments(db: ReturnType<typeof getDatabase>): Promise<number> {
  const rows = await db.select().from(vocabularies).where(eq(vocabularies.language, 'EN'))
  if (!rows.length) return 0
  const synonyms = await db.select().from(vocabularySynonyms)
    .where(inArray(vocabularySynonyms.vocabularyId, rows.map(row => row.vocabularyId)))
  const synonymsById = new Map<string, string[]>()
  for (const row of synonyms) {
    const list = synonymsById.get(row.vocabularyId) || []
    list.push(row.synonym)
    synonymsById.set(row.vocabularyId, list)
  }
  return rows.filter(row => getMissingFields(row, synonymsById.get(row.vocabularyId) || []).length > 0).length
}
