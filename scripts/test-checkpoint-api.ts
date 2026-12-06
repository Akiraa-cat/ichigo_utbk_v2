import 'dotenv/config'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { createApp, createError, defineEventHandler, toNodeListener } from 'h3'
import type { Server } from 'node:http'

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required for checkpoint API tests.')
const originalGeminiEnvironment = {
  apiKey: process.env.GEMINI_API_KEY,
  model: process.env.GEMINI_MODEL,
  backupApiKey: process.env.GEMINI_BACKUP_API_KEY,
  backupModel: process.env.GEMINI_BACKUP_MODEL,
}
process.env.GEMINI_API_KEY = 'checkpoint-api-primary-test-key'
process.env.GEMINI_MODEL = 'checkpoint-api-primary-test-model'
process.env.GEMINI_BACKUP_API_KEY = 'checkpoint-api-backup-test-key'
process.env.GEMINI_BACKUP_MODEL = 'checkpoint-api-backup-test-model'
process.env.BETTER_AUTH_SECRET = randomUUID() + randomUUID()
process.env.BETTER_AUTH_URL = 'http://localhost:3000'
process.env.NODE_ENV = 'development'

const [
  { auth },
  { closeDatabase, getDatabase },
  { users, conceptCheckpointAttempts, conceptMastery, knowledgeGraphNodes },
  { eq, inArray, and },
  { KNOWLEDGE_GRAPH_NODES, LEGACY_KNOWLEDGE_GRAPH_NODES },
  { INTEGER_ARITHMETIC_CHECKPOINT },
  { default: generateCheckpoint },
  { default: checkpointGet },
  { default: checkpointPost },
  { default: checkpointComplete },
  { default: libraryGet },
  { default: libraryDetailGet },
] = await Promise.all([
  import('../server/auth'),
  import('../server/db'),
  import('../server/db/schema'),
  import('drizzle-orm'),
  import('../app/data/knowledgeGraph'),
  import('../server/utils/manual-checkpoint'),
  import('../server/api/checkpoints/generate.post'),
  import('../server/api/checkpoints/[id].get'),
  import('../server/api/checkpoints/[id].post'),
  import('../server/api/checkpoints/[id]/complete.post'),
  import('../server/api/question-library.get'),
  import('../server/api/question-library/[attemptId]/[questionId].get'),
])

const suffix = randomUUID().replace(/-/g, '')
const baseURL = process.env.BETTER_AUTH_URL
const createdUserIds: string[] = []
const createdTestNodeIds: string[] = []
let server: Server | undefined
let origin = ''
let forceInvalidGeneration = false
let aiGenerationCalls = 0
let delayProviderResponses = false
let failProviderRequests = false
let primaryRateLimited = false
const checkpointProvidersCalled: string[] = []
const checkpointPrompts: string[] = []

const generatedQuestions = [
  { question: 'Dasar: nilai x?', questionType: 'multiple_choice', options: ['1', '2', '3', '4'].map((text, index) => ({ id: 'ABCD'[index], text })), correctAnswer: 'A', explanation: 'Substitusi menghasilkan x = 1.', difficulty: 'basic', order: 1, topic: 'Konsep dasar', references: [] },
  { question: 'UTBK: nilai y?', questionType: 'multiple_choice', options: ['5', '6', '7', '8'].map((text, index) => ({ id: 'ABCD'[index], text })), correctAnswer: 'B', explanation: 'Perhitungan menghasilkan y = 6.', difficulty: 'utbk', order: 2, topic: 'Aplikasi', references: [] },
  { question: 'UTBK: hasil operasi?', questionType: 'multiple_choice', options: ['9', '10', '11', '12'].map((text, index) => ({ id: 'ABCD'[index], text })), correctAnswer: 'C', explanation: 'Operasi menghasilkan 11.', difficulty: 'utbk', order: 3, topic: 'Aplikasi', references: [] },
  { question: 'HOTS: simpulan pertama?', questionType: 'multiple_choice', options: ['13', '14', '15', '16'].map((text, index) => ({ id: 'ABCD'[index], text })), correctAnswer: 'D', explanation: 'Analisis menghasilkan 16.', difficulty: 'hots', order: 4, topic: 'Analisis', references: [] },
  { question: 'HOTS: simpulan akhir?', questionType: 'multiple_choice', options: ['17', '18', '19', '20'].map((text, index) => ({ id: 'ABCD'[index], text })), correctAnswer: 'A', explanation: 'Sintesis menghasilkan 17.', difficulty: 'hots', order: 5, topic: 'Sintesis', references: [] },
]

const originalFetch = globalThis.fetch
globalThis.fetch = async (input, init) => {
  const url = new URL(typeof input === 'string' ? input : input instanceof URL ? input.href : input.url)
  if (url.hostname !== 'generativelanguage.googleapis.com') return originalFetch(input, init)
  aiGenerationCalls++
  const providerApiKey = new Headers(init?.headers).get('x-goog-api-key')
  const requestBody = JSON.parse(String(init?.body)) as { contents?: Array<{ parts?: Array<{ text?: string }> }> }
  checkpointPrompts.push(requestBody.contents?.[0]?.parts?.[0]?.text || '')
  const provider = providerApiKey === 'checkpoint-api-primary-test-key' ? 'gemini-primary'
    : providerApiKey === 'checkpoint-api-backup-test-key' ? 'gemini-backup'
      : 'unknown'
  checkpointProvidersCalled.push(provider)
  if (delayProviderResponses) await new Promise(resolve => setTimeout(resolve, 750))
  if (failProviderRequests) return new Response('{}', { status: 503 })
  if (primaryRateLimited && provider === 'gemini-primary') return new Response('{}', { status: 429 })
  return new Response(JSON.stringify({
    candidates: [{ content: { parts: [{ text: JSON.stringify({ questions: forceInvalidGeneration ? generatedQuestions.slice(0, 3) : generatedQuestions }) }] } }],
  }), { status: 200, headers: { 'content-type': 'application/json' } })
}

function sessionCookie(response: Response) {
  const cookie = response.headers.getSetCookie().find(value => value.includes('session_token='))
  assert.ok(cookie, 'signup should set a session cookie')
  return cookie.split(';', 1)[0]!
}

async function signup(username: string) {
  const email = `${username}@example.invalid`
  const response = await auth.handler(new Request(`${baseURL}/api/auth/sign-up/email`, {
    method: 'POST',
    headers: { origin: baseURL!, 'content-type': 'application/json' },
    body: JSON.stringify({ name: username, email, password: `Test-${randomUUID()}-Aa9!`, username }),
  }))
  assert.equal(response.status, 200, 'test user registration should succeed')
  const body = await response.json() as { user: { id: string } }
  createdUserIds.push(body.user.id)
  return { id: body.user.id, cookie: sessionCookie(response) }
}

async function request(path: string, method: 'GET' | 'POST', cookie: string, body?: unknown) {
  return fetch(`${origin}${path}`, {
    method,
    headers: {
      origin: baseURL!,
      cookie,
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
}

async function main() {
  const db = getDatabase()
  try {
    const app = createApp()
    app.use(defineEventHandler((event) => {
      const path = new URL(event.node.req.url || '/', origin).pathname
      if (path === '/api/checkpoints/generate') return generateCheckpoint(event)
      const completionMatch = path.match(/^\/api\/checkpoints\/([^/]+)\/complete$/)
      if (completionMatch) {
        event.context.params = { id: decodeURIComponent(completionMatch[1]!) }
        return checkpointComplete(event)
      }
      const checkpointMatch = path.match(/^\/api\/checkpoints\/([^/]+)$/)
      if (checkpointMatch) {
        event.context.params = { id: decodeURIComponent(checkpointMatch[1]!) }
        if (event.node.req.method === 'GET') return checkpointGet(event)
        if (event.node.req.method === 'POST') return checkpointPost(event)
      }
      if (path === '/api/question-library') return libraryGet(event)
      const detailMatch = path.match(/^\/api\/question-library\/([^/]+)\/([^/]+)$/)
      if (detailMatch) {
        event.context.params = {
          attemptId: decodeURIComponent(detailMatch[1]!),
          questionId: decodeURIComponent(detailMatch[2]!),
        }
        return libraryDetailGet(event)
      }
      throw createError({ statusCode: 404 })
    }))
    server = createServer(toNodeListener(app))
    await new Promise<void>((resolve, reject) => {
      server!.once('error', reject)
      server!.listen(0, '127.0.0.1', resolve)
    })
    const address = server.address()
    assert.ok(address && typeof address !== 'string')
    origin = `http://127.0.0.1:${address.port}`

    const owner = await signup(`checkpoint_${suffix.slice(0, 15)}`)
    const otherUser = await signup(`other_${suffix.slice(0, 18)}`)
    const legacyNode = LEGACY_KNOWLEDGE_GRAPH_NODES.find(node =>
      !KNOWLEDGE_GRAPH_NODES.some(current => current.id === node.id))
    assert.ok(legacyNode, 'legacy graph should retain nodes absent from the current source')
    const legacyAttemptId = randomUUID()
    await db.insert(conceptCheckpointAttempts).values({
      attemptId: legacyAttemptId,
      userId: owner.id,
      nodeId: legacyNode.id,
      contentId: null,
      provider: 'gemini-primary',
      model: 'legacy-test-model',
      questions: generatedQuestions.map((question, index) => ({ ...question, id: `legacy-question-${index}` })),
      responses: [],
      correctCount: 0,
      totalQuestions: 5,
      status: 'in_progress',
    })
    const legacyAttempt = await request(`/api/checkpoints/${legacyAttemptId}`, 'GET', owner.cookie)
    assert.equal(legacyAttempt.status, 200, 'attempts for IDs absent from the new source must remain readable')
    assert.equal((await legacyAttempt.json() as { target: { title: string } }).target.title, legacyNode.name)

    const sourceRoot = KNOWLEDGE_GRAPH_NODES.find(node => node.parent_id === null)
    assert.ok(sourceRoot, 'source Knowledge Graph should contain a root')
    const nodeId = `test-atom-${suffix}`
    const nonAtomIds = [2, 3, 4].map(level => `test-category-${level}-${suffix}`)
    await db.insert(knowledgeGraphNodes).values([
      {
        nodeId,
        parentId: sourceRoot.id,
        level: 2,
        isAtom: true,
        title: 'Integration test atom at level two',
        description: 'Test-only atom verifying eligibility is controlled by is_atom, not level.',
        isCurrentSource: true,
      },
      ...nonAtomIds.map((id, index) => ({
        nodeId: id,
        parentId: index ? nonAtomIds[index - 1]! : sourceRoot.id,
        level: index + 2,
        isAtom: false,
        title: `Integration test non-atom level ${index + 2}`,
        description: 'Test-only category; even the deepest non-atom cannot generate questions.',
        isCurrentSource: true,
      })),
    ])
    createdTestNodeIds.push(nodeId, ...nonAtomIds)

    const callsBeforeNonAtom = aiGenerationCalls
    const rejectedRoot = await request('/api/checkpoints/generate', 'POST', owner.cookie, { nodeId: sourceRoot.id })
    assert.equal(rejectedRoot.status, 400, 'non-atom source roots must not generate checkpoints')
    const rejectedDeepestNonAtom = await request('/api/checkpoints/generate', 'POST', owner.cookie, {
      nodeId: nonAtomIds[2],
    })
    assert.equal(rejectedDeepestNonAtom.status, 400, 'a deepest non-atom must still be rejected')
    assert.equal(aiGenerationCalls, callsBeforeNonAtom, 'non-atom requests must not reach an AI provider')

    delayProviderResponses = true
    const [generated, simultaneousGeneration] = await Promise.all([
      request('/api/checkpoints/generate', 'POST', owner.cookie, { nodeId }),
      request('/api/checkpoints/generate', 'POST', owner.cookie, { nodeId }),
    ])
    delayProviderResponses = false
    assert.equal(generated.status, 200, `checkpoint generation failed: ${await generated.clone().text()}`)
    assert.equal(simultaneousGeneration.status, 200)
    const created = await generated.json() as {
      attemptId: string
      source: string
      provider: string
      model: string | null
      questions: Array<{
        id: string
        question: string
        options: Array<{ id: string; text: string }>
        correctAnswer?: string
        explanation?: string
      }>
    }
    assert.equal((await simultaneousGeneration.json() as typeof created).attemptId, created.attemptId)
    assert.equal(created.questions.length, 5)
    assert.equal(created.provider, 'gemini-primary')
    assert.equal(created.model, 'checkpoint-api-primary-test-model')
    assert.deepEqual(checkpointProvidersCalled, ['gemini-primary'])
    assert.match(checkpointPrompts[0]!, new RegExp(`"node_id":"${nodeId}"`))
    assert.match(checkpointPrompts[0]!, /"is_atom":true/)
    assert.ok(checkpointPrompts[0]!.includes(JSON.stringify(sourceRoot.title)))
    assert.ok(created.questions.every(question => !('correctAnswer' in question) && !('explanation' in question)))
    const callsBeforeDuplicateStart = checkpointProvidersCalled.length
    const duplicateStart = await request('/api/checkpoints/generate', 'POST', owner.cookie, { nodeId })
    assert.equal(duplicateStart.status, 200)
    const restarted = await duplicateStart.json() as typeof created
    assert.notEqual(restarted.attemptId, created.attemptId, 'a new test start must create a fresh attempt')
    assert.equal(checkpointProvidersCalled.length, callsBeforeDuplicateStart + 1)
    const [abandonedAttempt] = await db.select().from(conceptCheckpointAttempts)
      .where(eq(conceptCheckpointAttempts.attemptId, restarted.attemptId))
    assert.equal(abandonedAttempt?.status, 'in_progress', 'unsubmitted generated questions should remain stored')

    const inProgress = await request(`/api/checkpoints/${created.attemptId}`, 'GET', owner.cookie)
    assert.equal(inProgress.status, 200, `checkpoint resume failed: ${await inProgress.clone().text()}`)
    const resumed = await inProgress.json() as { questions: Array<{ id: string; correctAnswer?: string; feedback?: unknown }> }
    assert.ok(resumed.questions.every(question => !('correctAnswer' in question) && !('feedback' in question)))

    for (let index = 0; index < 4; index++) {
      const answer = index === 0 ? 'B' : generatedQuestions[index]!.correctAnswer
      const saved = await request(`/api/checkpoints/${created.attemptId}`, 'POST', owner.cookie, {
        questionId: created.questions[index]!.id,
        answer,
      })
      assert.equal(saved.status, 200)
      assert.deepEqual(await saved.json(), { questionId: created.questions[index]!.id, selectedAnswer: answer, saved: true })
    }
    const incompleteCompletion = await request(`/api/checkpoints/${created.attemptId}/complete`, 'POST', owner.cookie)
    assert.equal(incompleteCompletion.status, 409, 'an attempt with unanswered questions must not complete')
    assert.equal(JSON.stringify(await incompleteCompletion.json()).includes('correctAnswer'), false)
    const lastAnswer = await request(`/api/checkpoints/${created.attemptId}`, 'POST', owner.cookie, {
      questionId: created.questions[4]!.id,
      answer: generatedQuestions[4]!.correctAnswer,
    })
    assert.equal(lastAnswer.status, 200)
    const beforeFinish = await request(`/api/checkpoints/${created.attemptId}`, 'GET', owner.cookie)
    const savedProgress = await beforeFinish.json() as { questions: Array<{ selectedAnswer?: string }> }
    assert.equal(savedProgress.questions[0]?.selectedAnswer, 'B', 'answers should persist when the attempt is resumed')
    assert.equal(JSON.stringify(savedProgress).includes('correctAnswer'), false, 'answer key must remain hidden before completion')

    const ownerLibrary = await request('/api/question-library', 'GET', owner.cookie)
    assert.equal(ownerLibrary.status, 200)
    const hiddenLibrary = await ownerLibrary.json() as { items: Array<{ attemptId: string }> }
    assert.equal(hiddenLibrary.items.length, 0, 'unsubmitted attempts must not appear in the question library')
    const hiddenDetail = await request(`/api/question-library/${created.attemptId}/${created.questions[0]!.id}`, 'GET', owner.cookie)
    assert.equal(hiddenDetail.status, 404, 'unsubmitted questions must not be accessible from question details')

    const unauthorizedAttempt = await request(`/api/checkpoints/${created.attemptId}`, 'GET', otherUser.cookie)
    assert.equal(unauthorizedAttempt.status, 404, 'attempts must not be visible to another user')
    const unauthorizedLibrary = await request('/api/question-library', 'GET', otherUser.cookie)
    assert.equal((await unauthorizedLibrary.json() as { items: unknown[] }).items.length, 0)
    const unauthorizedDetail = await request(`/api/question-library/${created.attemptId}/${created.questions[0]!.id}`, 'GET', otherUser.cookie)
    assert.equal(unauthorizedDetail.status, 404, 'question details must not be visible to another user')

    const completed = await request(`/api/checkpoints/${created.attemptId}/complete`, 'POST', owner.cookie)
    assert.equal(completed.status, 200)
    const failedResult = await completed.json() as { result: { correctCount: number; wrongCount: number; accuracy: number; passed: boolean } }
    assert.equal(failedResult.result.correctCount, 4)
    assert.equal(failedResult.result.wrongCount, 1)
    assert.equal(failedResult.result.accuracy, 80)
    assert.equal(failedResult.result.passed, false)
    const retryComplete = await request(`/api/checkpoints/${created.attemptId}/complete`, 'POST', owner.cookie)
    assert.equal(retryComplete.status, 200, 'completion should be idempotent')
    assert.equal((await retryComplete.json() as typeof failedResult).result.correctCount, 4)

    const ownerLibraryAfterCompletion = await request('/api/question-library', 'GET', owner.cookie)
    const completedLibrary = await ownerLibraryAfterCompletion.json() as {
      items: Array<{ attemptId: string; questionId: string; attemptStatus: string }>
    }
    const savedQuestion = completedLibrary.items.find(item => item.attemptId === created.attemptId)
    assert.ok(savedQuestion, 'completed questions should be available in the owner library')
    assert.ok(completedLibrary.items.every(item => item.attemptStatus === 'completed'))
    const filteredLibrary = await request(`/api/question-library?targetId=${encodeURIComponent(nodeId)}&difficulty=basic`, 'GET', owner.cookie)
    const filteredQuestions = await filteredLibrary.json() as { items: Array<{ targetId: string; difficulty: string }> }
    assert.ok(filteredQuestions.items.length > 0)
    assert.ok(filteredQuestions.items.every(item => item.targetId === nodeId && item.difficulty === 'basic'))

    const visibleDetail = await request(`/api/question-library/${created.attemptId}/${savedQuestion.questionId}`, 'GET', owner.cookie)
    const revealedQuestion = await visibleDetail.json() as { correctAnswer: string; explanation: string }
    const savedQuestionIndex = created.questions.findIndex(question => question.id === savedQuestion.questionId)
    assert.ok(savedQuestionIndex >= 0)
    assert.equal(revealedQuestion.correctAnswer, generatedQuestions[savedQuestionIndex]?.correctAnswer)
    assert.ok(revealedQuestion.explanation)

    const fallbackCallsBefore = checkpointProvidersCalled.length
    failProviderRequests = true
    const databaseFallbackResponse = await request('/api/checkpoints/generate', 'POST', owner.cookie, { nodeId })
    failProviderRequests = false
    assert.equal(databaseFallbackResponse.status, 200, `same-target stored fallback failed: ${await databaseFallbackResponse.clone().text()}`)
    const databaseFallback = await databaseFallbackResponse.json() as typeof created
    assert.equal(databaseFallback.provider, 'database-fallback')
    assert.equal(databaseFallback.model, 'checkpoint-api-primary-test-model')
    assert.deepEqual(databaseFallback.questions.map(question => question.question), created.questions.map(question => question.question))
    assert.notDeepEqual(databaseFallback.questions.map(question => question.id), created.questions.map(question => question.id))
    assert.equal(checkpointProvidersCalled.length - fallbackCallsBefore, 4, 'both providers should retry before using the same-target saved set')
    const fallbackLibrary = await request('/api/question-library', 'GET', owner.cookie)
    assert.ok(!((await fallbackLibrary.json() as { items: Array<{ attemptId: string }> }).items
      .some(item => item.attemptId === databaseFallback.attemptId)), 'unsubmitted fallback attempts must remain hidden')

    const secondAttemptResponse = await request('/api/checkpoints/generate', 'POST', owner.cookie, { nodeId })
    assert.equal(secondAttemptResponse.status, 200)
    const secondAttempt = await secondAttemptResponse.json() as typeof created
    for (let index = 0; index < 5; index++) {
      const saved = await request(`/api/checkpoints/${secondAttempt.attemptId}`, 'POST', owner.cookie, {
        questionId: secondAttempt.questions[index]!.id,
        answer: generatedQuestions[index]!.correctAnswer,
      })
      assert.equal(saved.status, 200)
    }
    const passed = await request(`/api/checkpoints/${secondAttempt.attemptId}/complete`, 'POST', owner.cookie)
    assert.equal(passed.status, 200)
    const passedResult = await passed.json() as { result: { correctCount: number; passed: boolean } }
    assert.equal(passedResult.result.correctCount, 5)
    assert.equal(passedResult.result.passed, true)

    const attempts = await db.select().from(conceptCheckpointAttempts)
      .where(and(eq(conceptCheckpointAttempts.userId, owner.id), eq(conceptCheckpointAttempts.nodeId, nodeId)))
    assert.equal(attempts.length, 4, 'all generated attempts, including unsubmitted packs, must remain stored')
    const masteryRows = await db.select().from(conceptMastery)
      .where(and(eq(conceptMastery.userId, owner.id), eq(conceptMastery.nodeId, nodeId)))
    assert.equal(masteryRows[0]?.attempts, 2)
    assert.equal(masteryRows[0]?.masteryStatus, 'mastered')

    const manualCallsBeforeStart = aiGenerationCalls
    failProviderRequests = true
    const manualStart = await request('/api/checkpoints/generate', 'POST', owner.cookie, {
      nodeId: INTEGER_ARITHMETIC_CHECKPOINT.nodeId,
    })
    failProviderRequests = false
    assert.equal(manualStart.status, 200, `manual checkpoint start failed: ${await manualStart.clone().text()}`)
    const manualCreated = await manualStart.json() as typeof created
    assert.equal(manualCreated.source, 'manual')
    assert.equal(manualCreated.provider, 'manual')
    assert.equal(manualCreated.model, null)
    assert.equal(manualCreated.questions.length, 5)
    assert.ok(manualCreated.questions.every(question => question.options?.length === 5))
    assert.ok(manualCreated.questions.every(question => !('correctAnswer' in question) && !('explanation' in question)))
    assert.equal(aiGenerationCalls - manualCallsBeforeStart, 4, 'both providers should retry before manual fallback')

    const [manualAttempt] = await db.select().from(conceptCheckpointAttempts)
      .where(eq(conceptCheckpointAttempts.attemptId, manualCreated.attemptId))
    assert.equal(manualAttempt?.provider, 'manual')
    for (let index = 0; index < manualCreated.questions.length; index++) {
      const saved = await request(`/api/checkpoints/${manualCreated.attemptId}`, 'POST', owner.cookie, {
        questionId: manualCreated.questions[index]!.id,
        answer: index === 0 ? 'B' : INTEGER_ARITHMETIC_CHECKPOINT.questions[index]!.correctAnswer,
      })
      assert.equal(saved.status, 200)
    }
    const manualProgress = await request(`/api/checkpoints/${manualCreated.attemptId}`, 'GET', owner.cookie)
    const manualProgressBody = await manualProgress.json() as { source: string; questions: Array<{ correctAnswer?: string; feedback?: unknown }> }
    assert.equal(manualProgressBody.source, 'manual')
    assert.ok(manualProgressBody.questions.every(question => !('correctAnswer' in question) && !('feedback' in question)))
    const manualComplete = await request(`/api/checkpoints/${manualCreated.attemptId}/complete`, 'POST', owner.cookie)
    assert.equal(manualComplete.status, 200)
    const manualResult = await manualComplete.json() as {
      source: string
      questions: Array<{ options: Array<{ id: string }>; feedback: { answer: string; explanation: string } }>
      result: { correctCount: number; totalQuestions: number; passed: boolean }
    }
    assert.equal(manualResult.source, 'manual')
    assert.deepEqual(manualResult.result, {
      correctCount: 4,
      wrongCount: 1,
      totalQuestions: 5,
      accuracy: 80,
      passed: false,
      difficultyScores: {
        basic: { correct: 0, total: 1 },
        utbk: { correct: 2, total: 2 },
        hots: { correct: 2, total: 2 },
      },
      masteryStatus: 'reinforcement',
    })
    assert.ok(manualResult.questions.every(question => question.options.length === 5 && question.feedback.explanation))

    const manualLibrary = await request(
      `/api/question-library?targetId=${encodeURIComponent(INTEGER_ARITHMETIC_CHECKPOINT.nodeId)}`,
      'GET',
      owner.cookie,
    )
    const manualLibraryBody = await manualLibrary.json() as {
      total: number
      items: Array<{ attemptId: string; questionId: string; source: string; responseStatus: string }>
    }
    const manualLibraryItems = manualLibraryBody.items.filter(item => item.attemptId === manualCreated.attemptId)
    assert.equal(manualLibraryItems.length, 5)
    assert.equal(manualLibraryBody.total, 5, 'the library should show one copy of the manual question set')
    assert.ok(manualLibraryItems.every(item => item.source === 'manual'))
    assert.equal(
      manualLibraryItems.find(item => item.questionId === manualCreated.questions[0]!.id)?.responseStatus,
      'incorrect',
    )
    const manualDetail = await request(
      `/api/question-library/${manualCreated.attemptId}/${manualLibraryItems[4]!.questionId}`,
      'GET',
      owner.cookie,
    )
    const manualDetailBody = await manualDetail.json() as {
      source: string
      options: Array<{ id: string }>
      correctAnswer: string
      explanation: string
    }
    assert.equal(manualDetailBody.source, 'manual')
    assert.deepEqual(manualDetailBody.options.map(option => option.id), ['A', 'B', 'C', 'D', 'E'])
    assert.equal(manualDetailBody.correctAnswer, 'E')
    assert.ok(manualDetailBody.explanation.includes('Skor baru'))

    failProviderRequests = true
    const manualRetake = await request('/api/checkpoints/generate', 'POST', owner.cookie, {
      nodeId: INTEGER_ARITHMETIC_CHECKPOINT.nodeId,
    })
    failProviderRequests = false
    assert.equal(manualRetake.status, 200)
    const manualRetakeBody = await manualRetake.json() as typeof manualCreated
    assert.notEqual(manualRetakeBody.attemptId, manualCreated.attemptId)
    for (let index = 0; index < manualRetakeBody.questions.length; index++) {
      const saved = await request(`/api/checkpoints/${manualRetakeBody.attemptId}`, 'POST', owner.cookie, {
        questionId: manualRetakeBody.questions[index]!.id,
        answer: INTEGER_ARITHMETIC_CHECKPOINT.questions[index]!.correctAnswer,
      })
      assert.equal(saved.status, 200)
    }
    const manualRetakeComplete = await request(`/api/checkpoints/${manualRetakeBody.attemptId}/complete`, 'POST', owner.cookie)
    assert.equal(manualRetakeComplete.status, 200)
    const manualRetakeResult = await manualRetakeComplete.json() as {
      result: { correctCount: number; passed: boolean }
    }
    assert.equal(manualRetakeResult.result.correctCount, 5)
    assert.equal(manualRetakeResult.result.passed, true)
    const manualAttempts = await db.select().from(conceptCheckpointAttempts)
      .where(and(
        eq(conceptCheckpointAttempts.userId, owner.id),
        eq(conceptCheckpointAttempts.nodeId, INTEGER_ARITHMETIC_CHECKPOINT.nodeId),
      ))
    assert.equal(manualAttempts.length, 2, 'manual retakes must preserve the previous attempt')
    assert.equal(manualAttempts.find(attempt => attempt.attemptId === manualCreated.attemptId)?.status, 'completed')
    const manualLibraryAfterRetake = await request(
      `/api/question-library?targetId=${encodeURIComponent(INTEGER_ARITHMETIC_CHECKPOINT.nodeId)}`,
      'GET',
      owner.cookie,
    )
    const manualLibraryAfterRetakeBody = await manualLibraryAfterRetake.json() as {
      total: number
      items: Array<{ attemptId: string; questionId: string; responseStatus: string }>
    }
    assert.equal(manualLibraryAfterRetakeBody.total, 5, 'manual retakes should not duplicate the library question set')
    assert.ok(manualLibraryAfterRetakeBody.items.every(item => item.attemptId === manualRetakeBody.attemptId))
    assert.equal(
      manualLibraryAfterRetakeBody.items.find(item => item.questionId === manualRetakeBody.questions[0]!.id)?.responseStatus,
      'correct',
      'a correct retake should replace the unique question status from the previous attempt',
    )

    const backupCallsBeforeGeneration = checkpointProvidersCalled.length
    primaryRateLimited = true
    const backupGeneratedResponse = await request('/api/checkpoints/generate', 'POST', owner.cookie, { nodeId })
    primaryRateLimited = false
    assert.equal(backupGeneratedResponse.status, 200)
    const backupGenerated = await backupGeneratedResponse.json() as typeof created
    assert.equal(backupGenerated.provider, 'gemini-backup')
    assert.equal(backupGenerated.model, 'checkpoint-api-backup-test-model')
    assert.deepEqual(checkpointProvidersCalled.slice(backupCallsBeforeGeneration), [
      'gemini-primary',
      'gemini-primary',
      'gemini-backup',
    ])
    const backupResumedResponse = await request(`/api/checkpoints/${backupGenerated.attemptId}`, 'GET', owner.cookie)
    const backupResumed = await backupResumedResponse.json() as typeof created
    assert.equal(backupResumed.provider, 'gemini-backup')
    const [backupAttempt] = await db.select().from(conceptCheckpointAttempts)
      .where(eq(conceptCheckpointAttempts.attemptId, backupGenerated.attemptId))
    assert.equal(backupAttempt?.provider, 'gemini-backup')
    assert.equal(backupAttempt?.model, 'checkpoint-api-backup-test-model')
    for (let index = 0; index < backupGenerated.questions.length; index++) {
      const saved = await request(`/api/checkpoints/${backupGenerated.attemptId}`, 'POST', owner.cookie, {
        questionId: backupGenerated.questions[index]!.id,
        answer: generatedQuestions[index]!.correctAnswer,
      })
      assert.equal(saved.status, 200)
    }
    const backupCompleted = await request(`/api/checkpoints/${backupGenerated.attemptId}/complete`, 'POST', owner.cookie)
    assert.equal(backupCompleted.status, 200)

    const noManualNodeId = KNOWLEDGE_GRAPH_NODES.find(node => node.node_type === 'concept'
      && node.id !== nodeId && node.id !== INTEGER_ARITHMETIC_CHECKPOINT.nodeId)?.id
    assert.ok(noManualNodeId, 'knowledge graph should contain another concept without a manual packet')
    failProviderRequests = true
    const noManualFallback = await request('/api/checkpoints/generate', 'POST', owner.cookie, { nodeId: noManualNodeId })
    failProviderRequests = false
    assert.equal(noManualFallback.status, 503)
    assert.match((await noManualFallback.json() as { statusMessage: string }).statusMessage, /belum ada paket soal tersimpan atau manual/)

    const attemptsBeforeInvalidGeneration = await db.select().from(conceptCheckpointAttempts)
      .where(and(eq(conceptCheckpointAttempts.userId, owner.id), eq(conceptCheckpointAttempts.nodeId, nodeId)))
    const attemptCountBeforeInvalidGeneration = attemptsBeforeInvalidGeneration.length
    forceInvalidGeneration = true
    const invalidGeneration = await request('/api/checkpoints/generate', 'POST', owner.cookie, { nodeId })
    forceInvalidGeneration = false
    assert.equal(invalidGeneration.status, 502, 'invalid AI output should be rejected after bounded retries')
    const attemptCountAfterInvalidGeneration = await db.select().from(conceptCheckpointAttempts)
      .where(and(eq(conceptCheckpointAttempts.userId, owner.id), eq(conceptCheckpointAttempts.nodeId, nodeId)))
    assert.equal(attemptCountAfterInvalidGeneration.length, attemptCountBeforeInvalidGeneration, 'invalid output must not create a test attempt')
    console.log('Checkpoint API integration passed: AI and manual sources, five-option manual questions, persistence, confidentiality, ownership, scoring, library details, and retake history.')
  } finally {
    globalThis.fetch = originalFetch
    if (originalGeminiEnvironment.apiKey === undefined) delete process.env.GEMINI_API_KEY
    else process.env.GEMINI_API_KEY = originalGeminiEnvironment.apiKey
    if (originalGeminiEnvironment.model === undefined) delete process.env.GEMINI_MODEL
    else process.env.GEMINI_MODEL = originalGeminiEnvironment.model
    if (originalGeminiEnvironment.backupApiKey === undefined) delete process.env.GEMINI_BACKUP_API_KEY
    else process.env.GEMINI_BACKUP_API_KEY = originalGeminiEnvironment.backupApiKey
    if (originalGeminiEnvironment.backupModel === undefined) delete process.env.GEMINI_BACKUP_MODEL
    else process.env.GEMINI_BACKUP_MODEL = originalGeminiEnvironment.backupModel
    if (server) await new Promise<void>((resolve, reject) => server!.close(error => error ? reject(error) : resolve()))
    for (const nodeId of [...createdTestNodeIds].reverse()) {
      await db.delete(knowledgeGraphNodes).where(eq(knowledgeGraphNodes.nodeId, nodeId))
    }
    if (createdUserIds.length) {
      await db.delete(users).where(inArray(users.id, createdUserIds))
    }
    await closeDatabase()
  }
}

await main()
