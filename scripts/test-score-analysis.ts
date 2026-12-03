import assert from 'node:assert/strict'
import {
  buildScoreAnalysisContext,
  requestGeminiScoreAnalysis,
  ScoreAnalysisError,
  validateScoreAnalysisResponse,
} from '../server/services/score-analysis'

const records = [
  {
    date: '2026-03-10',
    application: 'Tryout A',
    overallScore: 650,
    scores: { PU: 700, PPU: 600, PBM: null, PK: 650, LBI: null, LBE: null, PM: null },
  },
  {
    date: '2026-03-01',
    application: 'Tryout B',
    overallScore: 600,
    scores: { PU: 650, PPU: 550, PBM: null, PK: 600, LBI: null, LBE: null, PM: null },
  },
]

const context = buildScoreAnalysisContext({
  selection: 'PU',
  targetScore: 700,
  records,
})
assert.deepEqual(context.statistics.subtests.PU, {
  count: 2,
  average: 675,
  lowest: 650,
  highest: 700,
  change: 50,
})
assert.deepEqual(context.records[0].scores, { PU: 650 })
assert.equal(context.records[0].overallScore, undefined)

assert.deepEqual(validateScoreAnalysisResponse({
  summary: 'Skor PU meningkat pada dua tryout yang tercatat.',
  recommendations: ['Pertahankan jadwal latihan rutin.'],
}), {
  summary: 'Skor PU meningkat pada dua tryout yang tercatat.',
  recommendations: ['Pertahankan jadwal latihan rutin.'],
})
assert.throws(
  () => validateScoreAnalysisResponse({ summary: '', recommendations: [] }),
  ScoreAnalysisError,
)

let capturedBody: Record<string, unknown> | null = null
const response = await requestGeminiScoreAnalysis({
  selection: 'PU',
  targetScore: 700,
  records,
}, {
  apiKey: 'test-key-not-a-real-credential',
  model: 'gemini-test',
  fetchImpl: (async (_url, init) => {
    capturedBody = JSON.parse(String(init?.body)) as Record<string, unknown>
    return new Response(JSON.stringify({
      candidates: [{
        content: {
          parts: [{
            text: JSON.stringify({
              summary: 'Skor PU meningkat pada data yang tersedia.',
              recommendations: ['Tinjau kembali soal yang keliru.'],
            }),
          }],
        },
      }],
    }))
  }) as typeof fetch,
})
assert.equal(response.recommendations.length, 1)
assert.ok(capturedBody)
const serializedRequest = JSON.stringify(capturedBody)
assert.equal(serializedRequest.includes('userId'), false)
assert.equal(serializedRequest.includes('Tryout A'), true)
assert.equal(serializedRequest.includes('"PPU"'), false)

await assert.rejects(
  requestGeminiScoreAnalysis({
    selection: 'AVG',
    targetScore: null,
    records: [{ date: '2026-03-10', application: 'Empty', overallScore: null, scores: {} }],
  }, { apiKey: 'test-key-not-a-real-credential', fetchImpl: fetch }),
  (error: unknown) => error instanceof ScoreAnalysisError && error.code === 'INVALID_RESPONSE',
)

console.info('Score analysis tests passed.')
