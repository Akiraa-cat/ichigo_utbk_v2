import { getGeminiConfig } from './vocabulary-enrichment'

export const SCORE_SUBTESTS = ['PU', 'PPU', 'PBM', 'PK', 'LBI', 'LBE', 'PM'] as const
export type ScoreSubtest = typeof SCORE_SUBTESTS[number]
export type ScoreSelection = 'AVG' | ScoreSubtest

export interface ScoreAnalysisRecord {
  date: string
  application: string
  overallScore: number | null
  scores: Partial<Record<ScoreSubtest, number | null>>
}

export interface ScoreAnalysisInput {
  selection: ScoreSelection
  targetScore: number | null
  records: ScoreAnalysisRecord[]
}

export interface ScoreAnalysisResult {
  summary: string
  recommendations: string[]
}

export class ScoreAnalysisError extends Error {
  readonly code: 'CONFIG_ERROR' | 'TIMEOUT' | 'API_ERROR' | 'INVALID_RESPONSE'

  constructor(message: string, code: ScoreAnalysisError['code']) {
    super(message)
    this.name = 'ScoreAnalysisError'
    this.code = code
  }
}

export interface ScoreAnalysisOptions {
  apiKey?: string
  model?: string
  timeoutMs?: number
  fetchImpl?: typeof fetch
}

function isScore(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 100 && value <= 1000
}

function metric(values: Array<number | null>) {
  const scores = values.filter(isScore)
  if (!scores.length) return null
  const first = scores[0]
  const last = scores[scores.length - 1]
  if (first === undefined || last === undefined) return null
  return {
    count: scores.length,
    average: Math.round(scores.reduce((sum, score) => sum + score, 0) / scores.length * 10) / 10,
    lowest: Math.min(...scores),
    highest: Math.max(...scores),
    change: scores.length > 1 ? last - first : null,
  }
}

export function buildScoreAnalysisContext(input: ScoreAnalysisInput) {
  const records = [...input.records].reverse()
  const selections: ScoreSubtest[] = input.selection === 'AVG'
    ? [...SCORE_SUBTESTS]
    : [input.selection]
  const subtests = Object.fromEntries(selections.map((code) => [
    code,
    metric(records.map((record) => record.scores[code] ?? null)),
  ]))
  const overall = metric(records.map((record) => record.overallScore))
  const relevantRecords = records.map((record) => ({
    date: record.date,
    application: record.application,
    ...(input.selection === 'AVG' ? { overallScore: record.overallScore } : {}),
    scores: Object.fromEntries(selections.map((code) => [code, record.scores[code] ?? null])),
  }))
  const hasScores = Boolean(overall) || Object.values(subtests).some(Boolean)

  return {
    selection: input.selection,
    targetScore: input.targetScore,
    statistics: { overall, subtests },
    records: relevantRecords,
    hasScores,
  }
}

export function validateScoreAnalysisResponse(value: unknown): ScoreAnalysisResult {
  let parsed: unknown = value
  if (typeof value === 'string') {
    const text = value.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/i, '')
    try {
      parsed = JSON.parse(text)
    } catch {
      throw new ScoreAnalysisError('Gemini mengembalikan format analisis yang tidak valid.', 'INVALID_RESPONSE')
    }
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new ScoreAnalysisError('Gemini mengembalikan format analisis yang tidak valid.', 'INVALID_RESPONSE')
  }
  const result = parsed as Record<string, unknown>
  if (typeof result.summary !== 'string' || !result.summary.trim() || result.summary.length > 800) {
    throw new ScoreAnalysisError('Gemini tidak mengembalikan ringkasan yang valid.', 'INVALID_RESPONSE')
  }
  if (!Array.isArray(result.recommendations) || result.recommendations.length > 3 ||
    result.recommendations.some(item => typeof item !== 'string' || !item.trim() || item.length > 240)) {
    throw new ScoreAnalysisError('Gemini tidak mengembalikan rekomendasi yang valid.', 'INVALID_RESPONSE')
  }
  return {
    summary: result.summary.trim(),
    recommendations: result.recommendations.map(item => (item as string).trim()),
  }
}

export async function requestGeminiScoreAnalysis(
  input: ScoreAnalysisInput,
  options: ScoreAnalysisOptions = {},
): Promise<ScoreAnalysisResult> {
  const config = getGeminiConfig()
  const apiKey = (options.apiKey ?? config.apiKey).trim()
  const model = (options.model ?? config.model).trim() || config.model
  const timeoutMs = options.timeoutMs ?? 20_000
  const fetchImpl = options.fetchImpl ?? fetch
  if (!apiKey) throw new ScoreAnalysisError('GEMINI_API_KEY belum dikonfigurasi.', 'CONFIG_ERROR')

  const context = buildScoreAnalysisContext(input)
  if (!context.hasScores) {
    throw new ScoreAnalysisError('Belum ada data skor yang dapat dianalisis.', 'INVALID_RESPONSE')
  }

  const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`
  const requestBody = {
    systemInstruction: {
      parts: [{
        text: 'Kamu adalah pendamping belajar UTBK. Analisis hanya pola yang didukung oleh data yang diberikan. Jangan mengarang skor, tren, penyebab, atau peluang lolos. Hasil bukan prediksi atau nilai resmi.',
      }],
    },
    contents: [{
      role: 'user',
      parts: [{
        text: [
          'Analisis data tryout UTBK terbaru berikut untuk siswa Indonesia.',
          'Gunakan statistik deterministik yang tersedia; jangan hitung ulang atau membuat angka baru.',
          'Jika data terlalu sedikit atau sebagian, nyatakan keterbatasannya secara singkat.',
          'Berikan satu ringkasan dan maksimal tiga rekomendasi praktis, tanpa mengklaim hasil penerimaan kampus.',
          `Data: ${JSON.stringify(context)}`,
        ].join('\n'),
      }],
    }],
    generationConfig: {
      temperature: 0.2,
      responseMimeType: 'application/json',
      responseSchema: {
        type: 'OBJECT',
        properties: {
          summary: { type: 'STRING' },
          recommendations: { type: 'ARRAY', items: { type: 'STRING' } },
        },
        required: ['summary', 'recommendations'],
      },
    },
  }

  let response: Response
  try {
    response = await fetchImpl(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
      body: JSON.stringify(requestBody),
      signal: AbortSignal.timeout(timeoutMs),
    })
  } catch (error) {
    const timedOut = error instanceof Error && (error.name === 'TimeoutError' || error.name === 'AbortError')
    throw new ScoreAnalysisError(
      timedOut ? 'Permintaan analisis Gemini melewati batas waktu.' : 'Gemini tidak dapat dihubungi.',
      timedOut ? 'TIMEOUT' : 'API_ERROR',
    )
  }
  if (!response.ok) throw new ScoreAnalysisError('Gemini gagal memproses analisis.', 'API_ERROR')

  let payload: unknown
  try {
    payload = await response.json()
  } catch {
    throw new ScoreAnalysisError('Gemini mengembalikan respons yang tidak dapat dibaca.', 'INVALID_RESPONSE')
  }
  const text = payload && typeof payload === 'object'
    ? (payload as { candidates?: Array<{ content?: { parts?: Array<{ text?: unknown }> } }> })
      .candidates?.[0]?.content?.parts?.map(part => typeof part.text === 'string' ? part.text : '').join('')
    : ''
  return validateScoreAnalysisResponse(text || '')
}
