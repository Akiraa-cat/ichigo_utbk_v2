import 'dotenv/config'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { createApp, createError, defineEventHandler, getRequestURL, toNodeListener } from 'h3'
import type { Server } from 'node:http'

function assertTestDatabaseUrl() {
  const connectionString = process.env.DATABASE_URL
  if (!connectionString) throw new Error('DATABASE_URL is required for Fundamental Daily API tests.')
  const databaseName = decodeURIComponent(new URL(connectionString).pathname.slice(1))
  if (!/test/i.test(databaseName)) throw new Error('Fundamental Daily API tests only run against the TEST database.')
}

assertTestDatabaseUrl()
process.env.BETTER_AUTH_SECRET = randomUUID() + randomUUID()
process.env.BETTER_AUTH_URL = 'http://localhost:3000'
process.env.NODE_ENV = 'development'

const [
  { auth },
  { closeDatabase, getDatabase },
  {
    users,
    fundamentalDailySessions,
    fundamentalDailyResults,
    fundamentalStreakDailyRecords,
    fundamentalStreakMonthlyQuotas,
    fundamentalStreakStates,
    fundamentalStreakTransactions,
    fundamentalQuestionPackages,
  },
  { and, eq, inArray },
  { default: dailyGet },
  { default: sessionPost },
  { default: sessionGet },
  { default: sessionPatch },
  { default: sessionExit },
  { default: sessionSubmit },
  { default: historyGet },
  { default: resultGet },
  { default: streakGet },
  { default: streakRestore },
  { getJakartaDate },
  { addStreakDays },
] = await Promise.all([
  import('../server/auth'),
  import('../server/db'),
  import('../server/db/schema'),
  import('drizzle-orm'),
  import('../server/api/fundamental/daily.get'),
  import('../server/api/fundamental/sessions.post'),
  import('../server/api/fundamental/sessions/[id].get'),
  import('../server/api/fundamental/sessions/[id].patch'),
  import('../server/api/fundamental/sessions/[id]/exit.post'),
  import('../server/api/fundamental/sessions/[id]/submit.post'),
  import('../server/api/fundamental/history.get'),
  import('../server/api/fundamental/results/[id].get'),
  import('../server/api/fundamental/streak.get'),
  import('../server/api/fundamental/streak/restore.post'),
  import('../server/utils/fundamental-daily'),
  import('../server/utils/fundamental-streak'),
])

const db = getDatabase()
const createdUserIds: string[] = []
let server: Server | undefined
let origin = ''

function routeParams(event: Parameters<typeof dailyGet>[0], id: string) {
  event.context.params = { id }
}

async function signup(username: string) {
  const response = await auth.handler(new Request(`${process.env.BETTER_AUTH_URL}/api/auth/sign-up/email`, {
    method: 'POST',
    headers: { origin: process.env.BETTER_AUTH_URL!, 'content-type': 'application/json' },
    body: JSON.stringify({
      name: username,
      email: `${username}@example.invalid`,
      password: `Test-${randomUUID()}-Aa9!`,
      username,
    }),
  }))
  assert.equal(response.status, 200, `temporary user signup should succeed: ${await response.clone().text()}`)
  const body = await response.json() as { user: { id: string } }
  createdUserIds.push(body.user.id)
  const cookie = response.headers.getSetCookie().find(value => value.includes('session_token='))
  assert.ok(cookie, 'signup should establish an authenticated session')
  return { userId: body.user.id, cookie: cookie.split(';', 1)[0]! }
}

async function request(path: string, method: string, cookie: string, body?: unknown) {
  return fetch(`${origin}${path}`, {
    method,
    headers: {
      origin: process.env.BETTER_AUTH_URL!,
      cookie,
      ...(body === undefined ? {} : { 'content-type': 'application/json' }),
    },
    ...(body === undefined ? {} : { body: JSON.stringify(body) }),
  })
}

async function main() {
  const app = createApp()
  app.use(defineEventHandler((event) => {
    const path = getRequestURL(event).pathname
    const method = event.node.req.method || 'GET'
    if (path === '/api/fundamental/daily' && method === 'GET') return dailyGet(event)
    if (path === '/api/fundamental/sessions' && method === 'POST') return sessionPost(event)
    const sessionMatch = path.match(/^\/api\/fundamental\/sessions\/([^/]+)(?:\/(submit|exit))?$/)
    if (sessionMatch) {
      routeParams(event, decodeURIComponent(sessionMatch[1]!))
      if (sessionMatch[2] === 'submit' && method === 'POST') return sessionSubmit(event)
      if (sessionMatch[2] === 'exit' && method === 'POST') return sessionExit(event)
      if (!sessionMatch[2] && method === 'GET') return sessionGet(event)
      if (!sessionMatch[2] && method === 'PATCH') return sessionPatch(event)
    }
    if (path === '/api/fundamental/history' && method === 'GET') return historyGet(event)
    if (path === '/api/fundamental/streak' && method === 'GET') return streakGet(event)
    if (path === '/api/fundamental/streak/restore' && method === 'POST') return streakRestore(event)
    const resultMatch = path.match(/^\/api\/fundamental\/results\/([^/]+)$/)
    if (resultMatch && method === 'GET') {
      routeParams(event, decodeURIComponent(resultMatch[1]!))
      return resultGet(event)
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

  const suffix = randomUUID().replace(/-/g, '').slice(0, 18)
  try {
    let submitElapsedMs = 0
    let submitServerTiming = ''
    const owner = await signup(`fd_${suffix.slice(0, 12)}`)
    const other = await signup(`fdo_${suffix.slice(0, 12)}`)
    const dailyResponse = await request('/api/fundamental/daily', 'GET', owner.cookie)
    assert.equal(dailyResponse.status, 200)
    const daily = await dailyResponse.json() as {
      date: string
      questions: Array<{ id: string; answer?: string; answerType?: string }>
      activeSession: unknown
      completedResult: unknown
    }
    assert.equal(daily.questions.length, 50)
    assert.ok(daily.questions.every(question => !('answer' in question) && !('answerType' in question)))
    const [packageRow] = await db.select({ questions: fundamentalQuestionPackages.questions })
      .from(fundamentalQuestionPackages)
      .where(eq(fundamentalQuestionPackages.packageDate, daily.date))
      .limit(1)
    assert.ok(packageRow, 'the current deterministic package should be stored in the database')
    const questions = parseStoredJson(packageRow.questions) as Array<{
      id: string
      answer: string
      answerType: 'integer' | 'decimal' | 'fraction'
    }>

    for (const duration of [4, 65, 21]) {
      const invalidDuration = await request('/api/fundamental/sessions', 'POST', owner.cookie, {
        mode: 'challenge',
        timerDurationMinutes: duration,
      })
      assert.equal(invalidDuration.status, 400, `invalid challenge duration ${duration} must be rejected`)
    }

    const startResponse = await request('/api/fundamental/sessions', 'POST', owner.cookie, { mode: 'flexible' })
    assert.equal(startResponse.status, 200, `flexible session start failed: ${await startResponse.clone().text()}`)
    const flexible = await startResponse.json() as { sessionId: string }
    const duplicateStart = await request('/api/fundamental/sessions', 'POST', owner.cookie, { mode: 'flexible' })
    assert.equal((await duplicateStart.json() as { sessionId: string }).sessionId, flexible.sessionId)

    const notOwned = await request(`/api/fundamental/sessions/${flexible.sessionId}`, 'GET', other.cookie)
    assert.equal(notOwned.status, 404, 'sessions must be private to their owner')
    const correctAnswer = questions[0]!.answer
    const saveAnswer = await request(`/api/fundamental/sessions/${flexible.sessionId}`, 'PATCH', owner.cookie, {
      questionId: questions[0]!.id,
      answer: correctAnswer,
    })
    assert.equal(saveAnswer.status, 200, 'flexible answers should save automatically')
    const [savedFlexible] = await db.select().from(fundamentalDailySessions)
      .where(eq(fundamentalDailySessions.sessionId, flexible.sessionId))
    const answerTimestamps = typeof savedFlexible?.answerUpdatedAt === 'string'
      ? JSON.parse(savedFlexible.answerUpdatedAt) as Record<string, string>
      : savedFlexible?.answerUpdatedAt as Record<string, string>
    assert.ok(Number.isFinite(Date.parse(answerTimestamps[questions[0]!.id]!)), 'flexible answers should record their update time')
    await request(`/api/fundamental/sessions/${flexible.sessionId}`, 'PATCH', owner.cookie, {
      questionId: questions[0]!.id,
      answer: 'wrong',
    })
    const resumedResponse = await request(`/api/fundamental/sessions/${flexible.sessionId}`, 'GET', owner.cookie)
    const resumed = await resumedResponse.json() as { answers: Record<string, string> }
    assert.equal(resumed.answers[questions[0]!.id], 'wrong', 'an edited answer must replace its previous value')

    const incompleteSubmit = await request(`/api/fundamental/sessions/${flexible.sessionId}/submit`, 'POST', owner.cookie, {})
    assert.equal(incompleteSubmit.status, 409, 'manual submission must reject unanswered questions')
    const completeAnswers = Object.fromEntries(questions.map((question, index) => [
      question.id,
      index === 0 ? 'wrong' : question.answer,
    ]))
    await db.update(fundamentalDailySessions)
      .set({ answers: completeAnswers })
      .where(eq(fundamentalDailySessions.sessionId, flexible.sessionId))
    const submitStartedAt = performance.now()
    const completeResponse = await request(`/api/fundamental/sessions/${flexible.sessionId}/submit`, 'POST', owner.cookie, {})
    submitElapsedMs = performance.now() - submitStartedAt
    submitServerTiming = completeResponse.headers.get('server-timing') || ''
    assert.equal(completeResponse.status, 200, `flexible submit failed: ${await completeResponse.clone().text()}`)
    assert.ok(submitServerTiming.includes('transaction;dur='), 'submit should expose server timing metrics')
    const result = await completeResponse.json() as { resultId: string }
    const duplicateSubmit = await request(`/api/fundamental/sessions/${flexible.sessionId}/submit`, 'POST', owner.cookie, {})
    assert.equal((await duplicateSubmit.json() as { resultId: string }).resultId, result.resultId, 'results must be idempotent')

    const resultStartedAt = performance.now()
    const resultResponse = await request(`/api/fundamental/results/${result.resultId}`, 'GET', owner.cookie)
    const resultApiElapsedMs = performance.now() - resultStartedAt
    const completedResult = await resultResponse.json() as {
      correctCount: number
      incorrectCount: number
      unansweredCount: number
      accuracy: number
      answerDetails: Array<{ status: string }>
    }
    assert.deepEqual(
      [completedResult.correctCount, completedResult.incorrectCount, completedResult.unansweredCount, completedResult.accuracy],
      [49, 1, 0, 98],
    )
    assert.equal(completedResult.answerDetails.length, 50)
    assert.equal(completedResult.answerDetails[0]?.status, 'incorrect')
    assert.equal((await request(`/api/fundamental/results/${result.resultId}`, 'GET', other.cookie)).status, 404)
    console.log(`[fundamental-submit-timing] submit_api=${submitElapsedMs.toFixed(1)}ms; server=${submitServerTiming}; result_api=${resultApiElapsedMs.toFixed(1)}ms`)

    const challengeStart = await request('/api/fundamental/sessions', 'POST', owner.cookie, { mode: 'challenge' })
    assert.equal(challengeStart.status, 200)
    const challenge = await challengeStart.json() as { sessionId: string; answers: Record<string, string> }
    assert.deepEqual(challenge.answers, {})
    const [challengeRow] = await db.select().from(fundamentalDailySessions)
      .where(eq(fundamentalDailySessions.sessionId, challenge.sessionId))
    assert.equal(challengeRow?.timerDurationMinutes, 20, 'challenge timer should default to 20 minutes')
    assert.equal(challengeRow?.deadlineAt!.getTime() - challengeRow?.startedAt.getTime()!, 20 * 60_000)
    assert.deepEqual(parseStoredJson(challengeRow?.answerUpdatedAt), {}, 'challenge answer timestamps must not be persisted')
    assert.deepEqual(parseStoredJson(challengeRow?.answers), {}, 'challenge answers must not be persisted')
    const challengeSave = await request(`/api/fundamental/sessions/${challenge.sessionId}`, 'PATCH', owner.cookie, {
      questionId: questions[0]!.id,
      answer: correctAnswer,
    })
    assert.equal(challengeSave.status, 409, 'challenge progress must not be persisted')
    const challengeExit = await request(`/api/fundamental/sessions/${challenge.sessionId}/exit`, 'POST', owner.cookie)
    assert.equal(challengeExit.status, 200)
    const abandonedRead = await request(`/api/fundamental/sessions/${challenge.sessionId}`, 'GET', owner.cookie)
    assert.equal(abandonedRead.status, 410)

    const expiringStart = await request('/api/fundamental/sessions', 'POST', owner.cookie, {
      mode: 'challenge',
      timerDurationMinutes: 5,
    })
    const expiring = await expiringStart.json() as { sessionId: string }
    await db.update(fundamentalDailySessions).set({ deadlineAt: new Date(Date.now() - 1000) })
      .where(eq(fundamentalDailySessions.sessionId, expiring.sessionId))
    const expiredSubmit = await request(`/api/fundamental/sessions/${expiring.sessionId}/submit`, 'POST', owner.cookie, {
      answers: { [questions[0]!.id]: questions[0]!.answer },
    })
    assert.equal(expiredSubmit.status, 200)
    const expiredResult = await expiredSubmit.json() as { resultId: string; completionStatus: string }
    assert.equal(expiredResult.completionStatus, 'expired')
    const expiredDetailResponse = await request(`/api/fundamental/results/${expiredResult.resultId}`, 'GET', owner.cookie)
    const expiredDetail = await expiredDetailResponse.json() as {
      correctCount: number
      unansweredCount: number
      completionStatus: string
    }
    assert.deepEqual([expiredDetail.correctCount, expiredDetail.unansweredCount, expiredDetail.completionStatus], [1, 49, 'expired'])
    await request(`/api/fundamental/sessions/${expiring.sessionId}/submit`, 'POST', owner.cookie, {
      answers: { [questions[0]!.id]: questions[0]!.answer },
    })
    const resultRows = await db.select().from(fundamentalDailyResults)
      .where(and(eq(fundamentalDailyResults.userId, owner.userId), inArray(fundamentalDailyResults.sessionId, [flexible.sessionId, expiring.sessionId])))
    assert.equal(resultRows.length, 2, 'repeated submission must not create duplicate results')

    const historyResponse = await request('/api/fundamental/history', 'GET', owner.cookie)
    const history = await historyResponse.json() as {
      history: Array<{ correctCount: number; incorrectCount: number }>
      statistics: { completedCount: number; averageAccuracy: number; streak: number; totalQuestionsWorked: number }
      trend: Array<{ resultId: string; accuracy: number; score: number }>
    }
    assert.equal(history.history.length, 2)
    assert.equal(history.statistics.completedCount, 2)
    assert.equal(history.statistics.averageAccuracy, 50)
    assert.equal(history.statistics.streak, 1)
    assert.equal(history.statistics.totalQuestionsWorked, history.history.reduce((total, result) => total + result.correctCount + result.incorrectCount, 0))
    assert.equal(history.trend.length, 2)
    assert.deepEqual(
      history.trend.map(point => point.resultId).sort(),
      (await db.select({ resultId: fundamentalDailyResults.resultId }).from(fundamentalDailyResults)
        .where(and(eq(fundamentalDailyResults.userId, owner.userId), inArray(fundamentalDailyResults.sessionId, [flexible.sessionId, expiring.sessionId]))))
        .map(row => row.resultId).sort(),
    )

    const updatedDaily = await request('/api/fundamental/daily', 'GET', owner.cookie)
    assert.ok((await updatedDaily.json() as { completedResult: unknown }).completedResult)
    const streakResponse = await request('/api/fundamental/streak', 'GET', owner.cookie)
    assert.equal(streakResponse.status, 200)
    const streak = await streakResponse.json() as {
      currentStreak: number
      longestStreak: number
      status: string
      quota: { freezeAvailable: number; freezeLimit: number; restoreAvailable: number; restoreLimit: number }
      calendar: { records: Array<{ date: string; status: string }> }
    }
    assert.deepEqual([streak.currentStreak, streak.longestStreak, streak.status], [1, 1, 'active'])
    assert.deepEqual([streak.quota.freezeAvailable, streak.quota.freezeLimit, streak.quota.restoreAvailable, streak.quota.restoreLimit], [5, 5, 2, 2])
    assert.ok(streak.calendar.records.some(record => record.date === daily.date && record.status === 'completed'))

    const today = getJakartaDate()
    const yesterday = addStreakDays(today, -1)
    const twoDaysAgo = addStreakDays(today, -2)
    await db.insert(fundamentalStreakDailyRecords).values([
      { userId: owner.userId, recordDate: twoDaysAgo, status: 'completed', resultId: result.resultId },
      { userId: owner.userId, recordDate: yesterday, status: 'missed', resultId: null },
    ]).onConflictDoUpdate({
      target: [fundamentalStreakDailyRecords.userId, fundamentalStreakDailyRecords.recordDate],
      set: { status: 'missed', resultId: null },
    })
    await db.update(fundamentalStreakStates)
      .set({ currentStreak: 1, longestStreak: 2, lastCompletedDate: today, status: 'active' })
      .where(eq(fundamentalStreakStates.userId, owner.userId))
    await db.update(fundamentalStreakMonthlyQuotas)
      .set({ freezeUsed: 0, restoreUsed: 0 })
      .where(and(
        eq(fundamentalStreakMonthlyQuotas.userId, owner.userId),
        eq(fundamentalStreakMonthlyQuotas.yearMonth, today.slice(0, 7)),
      ))
    const restoreResponse = await request('/api/fundamental/streak/restore', 'POST', owner.cookie)
    assert.equal(restoreResponse.status, 200, `eligible Restore should succeed: ${await restoreResponse.clone().text()}`)
    const [restoredDay] = await db.select().from(fundamentalStreakDailyRecords)
      .where(and(
        eq(fundamentalStreakDailyRecords.userId, owner.userId),
        eq(fundamentalStreakDailyRecords.recordDate, yesterday),
      ))
    assert.equal(restoredDay?.status, 'frozen')
    const [restoredQuota] = await db.select().from(fundamentalStreakMonthlyQuotas)
      .where(and(
        eq(fundamentalStreakMonthlyQuotas.userId, owner.userId),
        eq(fundamentalStreakMonthlyQuotas.yearMonth, today.slice(0, 7)),
      ))
    assert.deepEqual([restoredQuota?.freezeUsed, restoredQuota?.restoreUsed], [1, 1])
    const transactionRows = await db.select().from(fundamentalStreakTransactions)
      .where(eq(fundamentalStreakTransactions.userId, owner.userId))
    assert.ok(transactionRows.some(row => row.transactionType === 'freeze_used' && row.relatedDate === yesterday))
    assert.ok(transactionRows.some(row => row.transactionType === 'restore_used' && row.relatedDate === yesterday))
    const duplicateRestore = await request('/api/fundamental/streak/restore', 'POST', owner.cookie)
    assert.equal(duplicateRestore.status, 409, 'the same missed day cannot be restored twice')

    console.log('Fundamental Daily API, ownership, resume/autosave, timer expiration, scoring, idempotency, history, and statistics passed.')
  } finally {
    await db.delete(users).where(inArray(users.id, createdUserIds))
  }
}

function parseStoredJson(value: unknown): unknown {
  if (typeof value !== 'string') return value
  return JSON.parse(value)
}

try {
  await main()
} finally {
  if (server) await new Promise<void>(resolve => server!.close(() => resolve()))
  await closeDatabase()
}
