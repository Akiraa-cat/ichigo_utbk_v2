import 'dotenv/config'
import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { networkInterfaces } from 'node:os'
import { createApp, createError, defineEventHandler, toNodeListener } from 'h3'
import type { Server } from 'node:http'

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required for authentication tests.')
process.env.BETTER_AUTH_SECRET = randomUUID() + randomUUID()
process.env.BETTER_AUTH_URL = 'http://localhost:3000'
process.env.NODE_ENV = 'development'

const [
  { auth },
  { closeDatabase, getDatabase },
  {
    activityTypes,
    applications,
    higherEducationInstitutions,
    legacySheetRows,
    noteSubtests,
    requestLedger,
    scheduleEntries,
    settings,
    studySessionSubtests,
    studySessions,
    studyPrograms,
    tryoutScores,
    users,
    vocabularySynonyms,
    vocabularies,
  },
  { eq, inArray, sql },
  { executeAppAction },
  { redactSessionTokens },
  { default: authSessionGet },
  { default: changePassword },
  { default: profileGet },
  { default: profilePut },
  { default: deleteAccount },
] = await Promise.all([
  import('../server/auth'),
  import('../server/db'),
  import('../server/db/schema'),
  import('drizzle-orm'),
  import('../server/services/app-data'),
  import('../server/utils/auth-response'),
  import('../server/api/auth/session.get'),
  import('../server/api/profile/change-password.post'),
  import('../server/api/profile.get'),
  import('../server/api/profile.put'),
  import('../server/api/profile/delete-account.delete'),
])

const suffix = randomUUID().replace(/-/g, '')
const email = `auth-audit-${suffix}@example.invalid`
const username = `auth_audit_${suffix.slice(0, 18)}`
const secondEmail = `ownership-audit-${suffix}@example.invalid`
const secondUsername = `own_audit_${suffix.slice(0, 18)}`
const originalPassword = `Audit-${randomUUID()}-Aa9!`
const updatedPassword = `Audit-${randomUUID()}-Bb8!`
const baseURL = process.env.BETTER_AUTH_URL
const createdRequestIds: string[] = []
let createdGlobalVocabularyId: string | null = null
let profileServer: Server | undefined
let profileOrigin: string | undefined

async function request(
  path: string,
  method: 'GET' | 'POST',
  body?: Record<string, unknown>,
  cookie?: string,
  origin = baseURL,
) {
  const response = await auth.handler(new Request(`${baseURL}/api/auth${path}`, {
    method,
    headers: {
      origin: origin!,
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...(cookie ? { cookie } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  }))
  return redactSessionTokens(response, `/api/auth${path}`)
}

function sessionCookie(response: Response) {
  const cookie = response.headers.getSetCookie().find(value => value.includes('session_token='))
  assert.ok(cookie, 'authentication response should set an HTTP cookie')
  return cookie.split(';', 1)[0]
}

async function startProfileServer() {
  const app = createApp()
  app.use('/api/auth/session', authSessionGet)
  app.use('/api/profile/change-password', changePassword)
  app.use('/api/profile/delete-account', deleteAccount)
  app.use('/api/profile', defineEventHandler(async (event) => {
    if (event.node.req.method === 'GET') return profileGet(event)
    if (event.node.req.method === 'PUT') return profilePut(event)
    throw createError({ statusCode: 405, statusMessage: 'Method not allowed.' })
  }))
  profileServer = createServer(toNodeListener(app))
  await new Promise<void>((resolve, reject) => {
    profileServer!.once('error', reject)
    profileServer!.listen(0, '127.0.0.1', resolve)
  })
  const address = profileServer.address()
  assert.ok(address && typeof address !== 'string')
  profileOrigin = `http://127.0.0.1:${address.port}`
}

async function profileRequest(path: string, method: string, body?: Record<string, unknown>, cookie?: string) {
  assert.ok(profileOrigin)
  return fetch(`${profileOrigin}${path}`, {
    method,
    headers: {
      origin: baseURL!,
      ...(body ? { 'content-type': 'application/json' } : {}),
      ...(cookie ? { cookie } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
}

async function main() {
  const db = getDatabase()
  try {
    const signup = await request('/sign-up/email', 'POST', {
      name: username,
      email,
      password: originalPassword,
      username,
    })
    if (signup.status !== 200) {
      const error = await signup.clone().json().catch(() => null) as { code?: unknown } | null
      throw new Error(`Registration failed with HTTP ${signup.status} (code: ${String(error?.code || 'unknown')}).`)
    }
    const signupBody = await signup.json() as { user: Record<string, unknown>; token?: unknown }
    assert.equal(signupBody.user.email, email)
    assert.equal(signupBody.user.username, username)
    assert.equal(signupBody.user.onboardingCompleted, false)
    assert.equal(signupBody.user.utbkDate, '2027-04-23')
    assert.equal('token' in signupBody, false, 'registration must not return a session token')
    assert.equal(JSON.stringify(signupBody).includes('password'), false, 'registration response must not expose password data')
    const signupCookie = sessionCookie(signup)
    const ownerId = String(signupBody.user.id)
    await db.update(users).set({ mustChangePassword: true }).where(eq(users.id, ownerId))

    const currentSession = await request('/get-session', 'GET', undefined, signupCookie)
    assert.equal(currentSession.status, 200)
    const sessionBody = await currentSession.json() as { session: Record<string, unknown>; user: Record<string, unknown> }
    assert.equal(sessionBody.user.email, email)
    assert.equal('token' in sessionBody.session, false, 'session endpoint must not return its token')

    const emailLogin = await request('/sign-in/email', 'POST', { email, password: originalPassword })
    assert.equal(emailLogin.status, 200, 'email login should succeed')
    assert.equal('token' in await emailLogin.json() as object, false)

    const usernameLogin = await request('/sign-in/username', 'POST', { username, password: originalPassword })
    assert.equal(usernameLogin.status, 200, 'username login should succeed')
    const loginCookie = sessionCookie(usernameLogin)

    const forcedSessionBeforeChange = await request('/get-session', 'GET', undefined, loginCookie)
    assert.equal(forcedSessionBeforeChange.status, 200)
    assert.equal((await forcedSessionBeforeChange.json() as { user: { mustChangePassword: boolean } }).user.mustChangePassword, true)
    await startProfileServer()
    const changedPassword = await profileRequest('/api/profile/change-password', 'POST', {
      currentPassword: originalPassword,
      newPassword: updatedPassword,
      confirmPassword: updatedPassword,
    }, loginCookie)
    assert.equal(changedPassword.status, 200, 'password change and flag update should succeed')
    assert.deepEqual(await changedPassword.json(), { changed: true, mustChangePassword: false })
    const [passwordChangedUser] = await db.select({ mustChangePassword: users.mustChangePassword })
      .from(users).where(eq(users.id, ownerId)).limit(1)
    assert.equal(passwordChangedUser.mustChangePassword, false, 'password change must persistently clear the flag')
    const profileCookie = loginCookie
    const refreshedSession = await profileRequest('/api/auth/session', 'GET', undefined, profileCookie)
    assert.equal(refreshedSession.status, 200)
    assert.equal((await refreshedSession.json() as { user: { mustChangePassword: boolean } }).user.mustChangePassword, false,
      'session endpoint must immediately read the current database flag')
    const renewedSession = await request('/get-session', 'GET', undefined, profileCookie)
    assert.equal(renewedSession.status, 200, 'password change must keep the active session usable')

    const oldPasswordLogin = await request('/sign-in/email', 'POST', { email, password: originalPassword })
    assert.notEqual(oldPasswordLogin.status, 200, 'old password must no longer work')
    const newPasswordLogin = await request('/sign-in/email', 'POST', { email, password: updatedPassword })
    assert.equal(newPasswordLogin.status, 200, 'new password should work')
    const logoutCookie = sessionCookie(newPasswordLogin)

    const logout = await request('/sign-out', 'POST', {}, logoutCookie)
    assert.equal(logout.status, 200, 'logout should succeed')
    const expiredSession = await request('/get-session', 'GET', undefined, logoutCookie)
    assert.equal(await expiredSession.json(), null, 'logout should invalidate the session')

    const secondSignup = await request('/sign-up/email', 'POST', {
      name: secondUsername,
      email: secondEmail,
      password: originalPassword,
      username: secondUsername,
    }, undefined, undefined, (() => {
      const localAddress = Object.values(networkInterfaces())
        .flatMap(addresses => addresses || [])
        .find(address => !address.internal && address.family === 'IPv4')
      return localAddress
        ? `${new URL(baseURL!).protocol}//${localAddress.address}${new URL(baseURL!).port ? `:${new URL(baseURL!).port}` : ''}`
        : baseURL
    })())
    assert.equal(secondSignup.status, 200, 'second test user registration should succeed')
    const secondUser = await secondSignup.json() as { user: Record<string, unknown> }
    const otherUserId = String(secondUser.user.id)
    await db.update(users).set({ mustChangePassword: true }).where(eq(users.id, otherUserId))
    const secondCookie = sessionCookie(secondSignup)
    const secondForcedSession = await profileRequest('/api/auth/session', 'GET', undefined, secondCookie)
    assert.equal(secondForcedSession.status, 200)
    assert.equal((await secondForcedSession.json() as { user: { mustChangePassword: boolean } }).user.mustChangePassword, true,
      'the forced-change flag must remain per-user')
    await request('/sign-out', 'POST', {}, secondCookie)
    const noteRequestId = randomUUID()
    createdRequestIds.push(noteRequestId)
    const note = await executeAppAction('saveNote', {
      request_id: noteRequestId,
      data: {
        note_date: '2026-12-03',
        category: 'RANDOM',
        content: { type: 'doc', content: [{ type: 'paragraph', content: [{ type: 'text', text: 'Ownership audit' }] }] },
        subtests: [],
      },
    }, ownerId) as { note_id: string }
    await assert.rejects(
      () => executeAppAction('getNote', { note_id: note.note_id }, otherUserId),
      (error: { statusCode?: number }) => error.statusCode === 404,
      'another user must not read the note',
    )
    const updateRequestId = randomUUID()
    createdRequestIds.push(updateRequestId)
    await assert.rejects(
      () => executeAppAction('saveNote', {
        request_id: updateRequestId,
        data: {
          note_id: note.note_id,
          note_date: '2026-12-03',
          category: 'RANDOM',
          content: { type: 'doc', content: [{ type: 'paragraph' }] },
          subtests: [],
        },
      }, otherUserId),
      /Note not found/,
      'another user must not update the note',
    )
    const deleteRequestId = randomUUID()
    createdRequestIds.push(deleteRequestId)
    await executeAppAction('deleteNote', { request_id: deleteRequestId, note_id: note.note_id }, otherUserId)
    const ownerNote = await executeAppAction('getNote', { note_id: note.note_id }, ownerId) as { note_id: string }
    assert.equal(ownerNote.note_id, note.note_id, 'another user must not delete the note')

    assert.equal((await profileRequest('/api/profile', 'GET')).status, 401, 'profile must require an authenticated session')
    const incompleteSetup = await profileRequest('/api/profile', 'PUT', {
      targetScore: 720,
      onboardingCompleted: true,
    }, profileCookie)
    assert.equal(incompleteSetup.status, 400, 'setup must require a first institution and program')

    const [institution] = await db.select({
      id: higherEducationInstitutions.institutionId,
    }).from(higherEducationInstitutions).limit(1)
    assert.ok(institution, 'education reference import should include institutions')
    const [program] = await db.select({
      id: studyPrograms.studyProgramId,
    }).from(studyPrograms)
      .where(eq(studyPrograms.institutionId, institution.id))
      .limit(1)
    assert.ok(program, 'education reference import should include institution programs')
    const [foreignProgram] = await db.select({
      id: studyPrograms.studyProgramId,
    }).from(studyPrograms)
      .where(sql`${studyPrograms.institutionId} <> ${institution.id}`)
      .limit(1)
    assert.ok(foreignProgram, 'education references should include multiple institutions')
    const wrongProgram = await profileRequest('/api/profile', 'PUT', {
      universityChoice1Id: institution.id,
      studyProgramChoice1Id: foreignProgram.id,
      targetScore: 720,
      onboardingCompleted: true,
    }, profileCookie)
    assert.equal(wrongProgram.status, 400, 'the selected study program must belong to its institution')

    const invalidScore = await profileRequest('/api/profile', 'PUT', {
      universityChoice1Id: institution.id,
      studyProgramChoice1Id: program.id,
      targetScore: 1001,
      onboardingCompleted: true,
    }, profileCookie)
    assert.equal(invalidScore.status, 400, 'target scores must be limited to 100–1000')

    const completedSetup = await profileRequest('/api/profile', 'PUT', {
      userId: otherUserId,
      universityChoice1Id: institution.id,
      studyProgramChoice1Id: program.id,
      universityChoice2Id: null,
      studyProgramChoice2Id: null,
      targetScore: 720,
      onboardingCompleted: true,
    }, profileCookie)
    assert.equal(completedSetup.status, 200, 'a valid first-choice setup with an empty second choice should save')
    const savedProfile = await profileRequest('/api/profile', 'GET', undefined, profileCookie)
    assert.equal(savedProfile.status, 200)
    const savedProfileBody = await savedProfile.json() as { onboardingCompleted: boolean; profile: Record<string, unknown> }
    assert.equal(savedProfileBody.onboardingCompleted, true)
    assert.equal(savedProfileBody.profile.targetScore, 720)
    assert.equal(savedProfileBody.profile.universityChoice1Id, institution.id)
    assert.equal(savedProfileBody.profile.studyProgramChoice1Id, program.id)
    assert.equal(savedProfileBody.profile.universityChoice2Id, null)
    const [untouchedOtherUser] = await db.select({ onboardingCompleted: users.onboardingCompleted })
      .from(users).where(eq(users.id, otherUserId)).limit(1)
    assert.equal(untouchedOtherUser.onboardingCompleted, false, 'a client-supplied userId must not affect another account')

    const nullableOptionalProfile = await profileRequest('/api/profile', 'PUT', {
      schoolName: null,
      educationLevel: null,
    }, profileCookie)
    assert.equal(nullableOptionalProfile.status, 200, 'nullable optional profile fields must not block profile updates')

    const globalVocabularyId = randomUUID()
    createdGlobalVocabularyId = globalVocabularyId
    const applicationId = randomUUID()
    const tryoutId = randomUUID()
    const studySessionId = randomUUID()
    const scheduleId = randomUUID()
    await db.insert(vocabularies).values({
      vocabularyId: globalVocabularyId,
      language: 'EN',
      word: `delete-global-${suffix}`,
      wordKey: `delete-global-${suffix}`,
    })
    await db.insert(vocabularySynonyms).values({
      synonymId: randomUUID(),
      vocabularyId: globalVocabularyId,
      synonym: `preserved-${suffix}`,
    })
    await db.insert(applications).values({
      applicationId,
      applicationName: `delete-test-${suffix}`,
      userId: ownerId,
    })
    await db.insert(tryoutScores).values({
      tryoutId,
      applicationId,
      tryoutName: 'Account deletion test',
      tryoutDate: '2026-12-03',
      userId: ownerId,
    })
    await db.insert(studySessions).values({
      sessionId: studySessionId,
      studyDate: '2026-12-03',
      userId: ownerId,
    })
    await db.insert(studySessionSubtests).values({
      sessionSubtestId: randomUUID(),
      sessionId: studySessionId,
      subtestCode: 'PU',
    })
    await db.insert(noteSubtests).values({
      noteSubtestId: randomUUID(),
      noteId: note.note_id,
      subtestCode: 'PU',
    })
    const [activity] = await db.select({ code: activityTypes.activityCode }).from(activityTypes).limit(1)
    assert.ok(activity, 'the test database should contain a shared activity type')
    await db.insert(scheduleEntries).values({
      scheduleId,
      scheduleDate: '2026-12-03',
      activityCode: activity.code,
      userId: ownerId,
    })
    await db.insert(settings).values({
      userId: ownerId,
      settingKey: 'account-delete-test',
      settingValue: 'personal',
    })
    await db.insert(legacySheetRows).values({
      sheetName: `account-delete-${suffix}`,
      sourceRow: 1,
      sourceValues: { personal: true },
      userId: ownerId,
    })

    const rejectedDeletion = await profileRequest('/api/profile/delete-account', 'DELETE', {
      confirmation: 'DELETE ',
    }, profileCookie)
    assert.equal(rejectedDeletion.status, 400, 'account deletion must require the exact confirmation text')
    const [stillPresent] = await db.select({ id: users.id }).from(users).where(eq(users.id, ownerId)).limit(1)
    assert.ok(stillPresent, 'invalid delete confirmation must not delete the account')
    const confirmedDeletion = await profileRequest('/api/profile/delete-account', 'DELETE', {
      confirmation: 'DELETE',
    }, profileCookie)
    assert.equal(confirmedDeletion.status, 200, 'a valid session and exact confirmation should delete the account')
    const [deletedOwner] = await db.select({ id: users.id }).from(users).where(eq(users.id, ownerId)).limit(1)
    const [remainingOtherUser] = await db.select({ id: users.id }).from(users).where(eq(users.id, otherUserId)).limit(1)
    assert.equal(deletedOwner, undefined, 'account deletion should remove only the authenticated account')
    assert.ok(remainingOtherUser, 'account deletion must preserve other users')
    assert.equal((await db.select().from(applications).where(eq(applications.userId, ownerId))).length, 0)
    assert.equal((await db.select().from(tryoutScores).where(eq(tryoutScores.userId, ownerId))).length, 0)
    assert.equal((await db.select().from(studySessions).where(eq(studySessions.userId, ownerId))).length, 0)
    assert.equal((await db.select().from(scheduleEntries).where(eq(scheduleEntries.userId, ownerId))).length, 0)
    assert.equal((await db.select().from(noteSubtests).where(eq(noteSubtests.noteId, note.note_id))).length, 0)
    assert.equal((await db.select().from(vocabularies).where(eq(vocabularies.vocabularyId, globalVocabularyId)).limit(1)).length, 1,
      'account deletion must retain global vocabulary')
    assert.equal((await db.select().from(vocabularySynonyms).where(eq(vocabularySynonyms.vocabularyId, globalVocabularyId))).length, 1)
    const revokedSession = await request('/get-session', 'GET', undefined, profileCookie)
    assert.equal(await revokedSession.json(), null, 'account deletion must invalidate the user session')

    console.log('[PASS] Registration, username/email login, session token redaction, password change, logout, note isolation, and account deletion isolation')
  } finally {
    if (profileServer?.listening) {
      await new Promise<void>((resolve, reject) => profileServer!.close(error => error ? reject(error) : resolve()))
    }
    await db.delete(users).where(inArray(users.email, [email, secondEmail]))
    if (createdRequestIds.length) {
      await db.delete(requestLedger).where(inArray(requestLedger.requestId, createdRequestIds))
    }
    if (createdGlobalVocabularyId) {
      await db.delete(vocabularySynonyms).where(eq(vocabularySynonyms.vocabularyId, createdGlobalVocabularyId))
      await db.delete(vocabularies).where(eq(vocabularies.vocabularyId, createdGlobalVocabularyId))
    }
    await closeDatabase()
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Authentication tests failed.')
  process.exitCode = 1
})
