import assert from 'node:assert/strict'
import {
  evaluateCheckpoint,
  getMasteryStatus,
  validateCheckpointQuestions,
  type CheckpointQuestion,
  type CheckpointResponse,
} from '../server/utils/concept-checkpoint'
import { generateCheckpointQuestions } from '../server/services/concept-checkpoint-generation'
import {
  CheckpointGeminiRequestError,
  CheckpointProvidersUnavailableError,
} from '../server/services/checkpoint-gemini-provider'
import { getGeminiConfig } from '../server/services/vocabulary-enrichment'
import katex from 'katex'
import { tokenizeMateriText } from '../app/utils/materiText'
import { INTEGER_ARITHMETIC_CHECKPOINT } from '../server/utils/manual-checkpoint'

function makeQuestions(): CheckpointQuestion[] {
  return validateCheckpointQuestions({
    questions: [
      { question: 'Dasar?', questionType: 'multiple_choice', options: ['1', '2', '3', '4'].map((text, index) => ({ id: 'ABCD'[index], text })), correctAnswer: 'A', explanation: 'Dasar.', difficulty: 'basic', order: 1, topic: 'Definisi', references: [] },
      { question: 'UTBK?', questionType: 'multiple_choice', options: ['5', '6', '7', '8'].map((text, index) => ({ id: 'ABCD'[index], text })), correctAnswer: 'B', explanation: 'Aplikasi.', difficulty: 'utbk', order: 2, topic: 'Penerapan', references: ['Materi'] },
      { question: 'UTBK lanjutan?', questionType: 'multiple_choice', options: ['13', '14', '15', '16'].map((text, index) => ({ id: 'ABCD'[index], text })), correctAnswer: 'A', explanation: 'Aplikasi lanjutan.', difficulty: 'utbk', order: 3, topic: 'Penerapan', references: ['Materi'] },
      { question: 'HOTS?', questionType: 'multiple_choice', options: ['9', '10', '11', '12'].map((text, index) => ({ id: 'ABCD'[index], text })), correctAnswer: 'C', explanation: 'Analisis.', difficulty: 'hots', order: 4, topic: 'Penalaran', references: [] },
      { question: 'HOTS lanjutan?', questionType: 'multiple_choice', options: ['17', '18', '19', '20'].map((text, index) => ({ id: 'ABCD'[index], text })), correctAnswer: 'D', explanation: 'Sintesis.', difficulty: 'hots', order: 5, topic: 'Sintesis', references: [] },
    ],
  })
}

const questions = makeQuestions()
const manualQuestions = validateCheckpointQuestions(INTEGER_ARITHMETIC_CHECKPOINT.questions)
assert.equal(questions.length, 5)
assert.equal(manualQuestions.length, 5)
assert.deepEqual(manualQuestions.map(question => question.difficulty), ['basic', 'utbk', 'utbk', 'hots', 'hots'])
assert.deepEqual([...new Set(manualQuestions.map(question => question.topic))], [...INTEGER_ARITHMETIC_CHECKPOINT.subtopics])
assert.deepEqual(manualQuestions.map(question => question.options.map(option => option.id)), [
  ['A', 'B', 'C', 'D', 'E'],
  ['A', 'B', 'C', 'D', 'E'],
  ['A', 'B', 'C', 'D', 'E'],
  ['A', 'B', 'C', 'D', 'E'],
  ['A', 'B', 'C', 'D', 'E'],
])
assert.deepEqual(manualQuestions.map(question => question.correctAnswer), ['A', 'B', 'A', 'B', 'E'])
for (const question of manualQuestions) {
  for (const text of [question.question, question.explanation, ...question.options.map(option => option.text)]) {
    const equations = tokenizeMateriText(text).filter(segment => segment.type === 'equation')
    if (text === question.question || text === question.explanation) assert.ok(equations.length)
    for (const equation of equations) {
      katex.renderToString(equation.value || '', { throwOnError: true, trust: false })
    }
  }
}
assert.deepEqual(questions.map(question => question.difficulty), ['basic', 'utbk', 'utbk', 'hots', 'hots'])
assert.equal(validateCheckpointQuestions(questions).length, 5, 'stored raw question arrays must be accepted by answer endpoints')
const questionsWithEmptyDiagram = questions.map((question, index) => ({
  ...question,
  ...(index === 0 ? { diagram: null } : {}),
}))
assert.equal(validateCheckpointQuestions(questionsWithEmptyDiagram)[0]!.diagram, undefined,
  'a null diagram means the question has no diagram')
const questionsWithDiagram = questions.map((question, index) => ({
  ...question,
  ...(index === 0 ? { diagram: '<svg viewBox="0 0 10 10"><path d="M0 0L10 10"/></svg>' } : {}),
}))
assert.match(validateCheckpointQuestions(questionsWithDiagram)[0]!.diagram || '', /^<svg/)
assert.throws(() => validateCheckpointQuestions(questions.map((question, index) => ({
  ...question,
  ...(index === 0 ? { diagram: '<svg><script>alert(1)</script></svg>' } : {}),
}))), /Diagram soal nomor 1 tidak valid/)
assert.throws(() => validateCheckpointQuestions({ questions: questions.slice(0, 4) }), /5 soal/)
assert.throws(() => validateCheckpointQuestions({
  questions: questions.map((question, index) => ({
    question: question.question,
    options: question.options,
    correctAnswer: question.correctAnswer,
    explanation: question.explanation,
    difficulty: ['hots', 'utbk', 'utbk', 'basic', 'hots'][index],
    topic: question.topic,
    references: question.references,
  })),
}))
assert.throws(() => validateCheckpointQuestions({
  questions: questions.map((question, index) => ({
    question: index === 4 ? questions[3]!.question : question.question,
    options: question.options,
    correctAnswer: question.correctAnswer,
    explanation: question.explanation,
    difficulty: question.difficulty,
    topic: question.topic,
    references: question.references,
  })),
}), /duplikat/)
assert.throws(() => validateCheckpointQuestions({
  questions: questions.map((question, index) => ({
    question: question.question,
    options: index === 0 ? [{ id: 'A', text: 'Sama' }, { id: 'B', text: 'sama' }, ...question.options.slice(2)] : question.options,
    correctAnswer: question.correctAnswer,
    explanation: question.explanation,
    difficulty: question.difficulty,
    topic: question.topic,
    references: question.references,
  })),
}), /tidak unik/)
const mathematicalNotation = questions.map((question, index) => ({
  ...question,
  question: index === 0 ? 'Hitung 1/2?' : index === 1 ? 'Hitung 12?' : question.question,
  options: index === 0
    ? ['1/2', '12', '-2', '2'].map((text, optionIndex) => ({ id: 'ABCD'[optionIndex] as 'A' | 'B' | 'C' | 'D', text }))
    : question.options,
}))
assert.equal(validateCheckpointQuestions(mathematicalNotation).length, 5,
  'math operators and punctuation must not make distinct questions or choices look duplicated')

const allCorrect: CheckpointResponse[] = questions.map(question => ({
  questionId: question.id,
  answer: question.correctAnswer,
  correct: true,
}))
const goodResult = evaluateCheckpoint(questions, allCorrect)
assert.equal(goodResult.accuracy, 100)
assert.deepEqual(getMasteryStatus(goodResult), { status: 'mastered', qualifyingStreak: 1 })

const missedBasic = allCorrect.map(response => response.questionId === 'question-1'
  ? { ...response, correct: false }
  : response)
const weakResult = evaluateCheckpoint(questions, missedBasic)
assert.equal(weakResult.accuracy, 80)
assert.equal(getMasteryStatus(weakResult).status, 'reinforcement')
const missedHots = allCorrect.map(response => response.questionId === 'question-4'
  ? { ...response, correct: false }
  : response)
const qualifyingResult = evaluateCheckpoint(questions, missedHots)
assert.equal(qualifyingResult.accuracy, 80)
assert.deepEqual(getMasteryStatus(qualifyingResult), { status: 'reinforcement', qualifyingStreak: 0 })

const generationContext = {
  title: 'SPLDV',
  description: 'Sistem persamaan linear dua variabel.',
  references: ['Materi'],
  material: 'Materi SPLDV',
}
const generatedPayload = {
  questions: questions.map(question => ({
    question: question.question,
    questionType: question.questionType,
    options: question.options,
    correctAnswer: question.correctAnswer,
    explanation: question.explanation,
    difficulty: question.difficulty,
    order: question.order,
    topic: question.topic,
    references: question.references,
  })),
}
const generatedResponse = () => new Response(JSON.stringify({
  candidates: [{ content: { parts: [{ text: JSON.stringify(generatedPayload) }] } }],
}), { status: 200, headers: { 'content-type': 'application/json' } })

const originalEnvironment = {
  primaryKey: process.env.GEMINI_API_KEY,
  primaryModel: process.env.GEMINI_MODEL,
  backupKey: process.env.GEMINI_BACKUP_API_KEY,
  backupModel: process.env.GEMINI_BACKUP_MODEL,
}

function configureTestProviders() {
  process.env.GEMINI_API_KEY = 'primary-test-key'
  process.env.GEMINI_MODEL = 'primary-test-model'
  process.env.GEMINI_BACKUP_API_KEY = 'backup-test-key'
  process.env.GEMINI_BACKUP_MODEL = 'backup-test-model'
}

function restoreProviderEnvironment() {
  if (originalEnvironment.primaryKey === undefined) delete process.env.GEMINI_API_KEY
  else process.env.GEMINI_API_KEY = originalEnvironment.primaryKey
  if (originalEnvironment.primaryModel === undefined) delete process.env.GEMINI_MODEL
  else process.env.GEMINI_MODEL = originalEnvironment.primaryModel
  if (originalEnvironment.backupKey === undefined) delete process.env.GEMINI_BACKUP_API_KEY
  else process.env.GEMINI_BACKUP_API_KEY = originalEnvironment.backupKey
  if (originalEnvironment.backupModel === undefined) delete process.env.GEMINI_BACKUP_MODEL
  else process.env.GEMINI_BACKUP_MODEL = originalEnvironment.backupModel
}

function getProviderName(input: RequestInfo | URL, init?: RequestInit) {
  const headers = new Headers(init?.headers)
  const apiKey = headers.get('x-goog-api-key')
  assert.ok(apiKey)
  if (apiKey === 'primary-test-key') return 'primary'
  if (apiKey === 'backup-test-key') return 'backup'
  assert.fail('Unexpected Gemini API key')
}

const noDelay = async () => undefined

async function testPrimarySuccessSkipsBackup() {
  configureTestProviders()
  const requestedProviders: string[] = []
  try {
    const result = await generateCheckpointQuestions(generationContext, {
      sleepImpl: noDelay,
      fetchImpl: async (input, init) => {
        requestedProviders.push(getProviderName(input, init))
        const request = JSON.parse(String(init?.body)) as { contents: Array<{ parts: Array<{ text: string }> }> }
        assert.match(request.contents[0]!.parts[0]!.text, /Materi SPLDV/)
        return generatedResponse()
      },
    })
    assert.equal(result.questions.length, 5)
    assert.equal(result.provider, 'gemini-primary')
    assert.equal(result.model, 'primary-test-model')
    assert.deepEqual(requestedProviders, ['primary'])
  } finally {
    restoreProviderEnvironment()
  }
}

async function testPrimary429UsesBackup() {
  configureTestProviders()
  const requestedProviders: string[] = []
  const prompts: string[] = []
  try {
    const result = await generateCheckpointQuestions(generationContext, {
      sleepImpl: noDelay,
      fetchImpl: async (input, init) => {
        const provider = getProviderName(input, init)
        requestedProviders.push(provider)
        const request = JSON.parse(String(init?.body)) as { contents: Array<{ parts: Array<{ text: string }> }> }
        prompts.push(request.contents[0]!.parts[0]!.text)
        return provider === 'primary' ? new Response('{}', { status: 429 }) : generatedResponse()
      },
    })
    assert.equal(result.provider, 'gemini-backup')
    assert.equal(result.model, 'backup-test-model')
    assert.deepEqual(requestedProviders, ['primary', 'primary', 'backup'])
    assert.ok(prompts.every(prompt => prompt === prompts[0]), 'primary and backup must receive the same prompt')
  } finally {
    restoreProviderEnvironment()
  }
}

async function testPrimaryTimeoutUsesBackup() {
  configureTestProviders()
  const requestedProviders: string[] = []
  try {
    const result = await generateCheckpointQuestions(generationContext, {
      sleepImpl: noDelay,
      fetchImpl: async (input, init) => {
        const provider = getProviderName(input, init)
        requestedProviders.push(provider)
        if (provider === 'primary') throw new DOMException('Timed out.', 'AbortError')
        return generatedResponse()
      },
    })
    assert.equal(result.provider, 'gemini-backup')
    assert.deepEqual(requestedProviders, ['primary', 'primary', 'backup'])
  } finally {
    restoreProviderEnvironment()
  }
}

async function testPrimaryServerErrorUsesBackup() {
  configureTestProviders()
  const requestedProviders: string[] = []
  try {
    const result = await generateCheckpointQuestions(generationContext, {
      sleepImpl: noDelay,
      fetchImpl: async (input, init) => {
        const provider = getProviderName(input, init)
        requestedProviders.push(provider)
        return provider === 'primary' ? new Response('{}', { status: 503 }) : generatedResponse()
      },
    })
    assert.equal(result.provider, 'gemini-backup')
    assert.deepEqual(requestedProviders, ['primary', 'primary', 'backup'])
  } finally {
    restoreProviderEnvironment()
  }
}

async function testBothTransientProvidersFail() {
  configureTestProviders()
  const requestedProviders: string[] = []
  const retryDelays: number[] = []
  try {
    await assert.rejects(
      generateCheckpointQuestions(generationContext, {
        maxAttempts: 3,
        sleepImpl: async milliseconds => { retryDelays.push(milliseconds) },
        fetchImpl: async (input, init) => {
          const provider = getProviderName(input, init)
          requestedProviders.push(provider)
          return new Response('{}', { status: provider === 'primary' ? 429 : 503 })
        },
      }),
      error => error instanceof CheckpointProvidersUnavailableError
        && error.providerErrors.length === 2,
    )
    assert.deepEqual(requestedProviders, ['primary', 'primary', 'primary', 'backup', 'backup', 'backup'])
    assert.deepEqual(retryDelays, [400, 800, 400, 800])
  } finally {
    restoreProviderEnvironment()
  }
}

async function testPrimaryAuthenticationErrorDoesNotFallback() {
  configureTestProviders()
  try {
    for (const status of [400, 401, 403]) {
      const requestedProviders: string[] = []
      await assert.rejects(
        generateCheckpointQuestions(generationContext, {
          sleepImpl: noDelay,
          fetchImpl: async (input, init) => {
            requestedProviders.push(getProviderName(input, init))
            return new Response('{}', { status })
          },
        }),
        error => error instanceof CheckpointGeminiRequestError
          && error.statusCode === status
          && !error.retryable,
      )
      assert.deepEqual(requestedProviders, ['primary'])
    }
  } finally {
    restoreProviderEnvironment()
  }
}

async function testMissingPrimaryConfigDoesNotUseBackup() {
  configureTestProviders()
  process.env.GEMINI_API_KEY = ''
  let calls = 0
  try {
    await assert.rejects(
      generateCheckpointQuestions(generationContext, {
        fetchImpl: async () => {
          calls++
          return generatedResponse()
        },
      }),
      error => Boolean(error && typeof error === 'object'
        && 'statusCode' in error && error.statusCode === 503
        && 'statusMessage' in error && String(error.statusMessage).includes('Gemini Primary belum dikonfigurasi')),
    )
    assert.equal(calls, 0)
  } finally {
    restoreProviderEnvironment()
  }
}

async function testOtherFeaturesKeepPrimaryConfig() {
  configureTestProviders()
  try {
    assert.deepEqual(getGeminiConfig(), {
      apiKey: 'primary-test-key',
      model: 'primary-test-model',
    })
  } finally {
    restoreProviderEnvironment()
  }
}

await testPrimarySuccessSkipsBackup()
await testPrimary429UsesBackup()
await testPrimaryTimeoutUsesBackup()
await testPrimaryServerErrorUsesBackup()
await testBothTransientProvidersFail()
await testPrimaryAuthenticationErrorDoesNotFallback()
await testMissingPrimaryConfigDoesNotUseBackup()
await testOtherFeaturesKeepPrimaryConfig()
console.log('Checkpoint validation, primary/backup fallback, bounded retries, authentication handling, shared primary config, and manual-question validation passed.')
