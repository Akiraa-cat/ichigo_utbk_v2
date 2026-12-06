import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { createServer } from 'node:http'
import { createApp, createError, defineEventHandler, getRequestURL, toNodeListener } from 'h3'
import { asc, eq, inArray, isNull } from 'drizzle-orm'
import type { Server } from 'node:http'
import { groupKataBakuPairs } from '../app/utils/kataBaku.js'

if (!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required for Materi integration tests.')
process.env.BETTER_AUTH_SECRET = randomUUID() + randomUUID()
process.env.BETTER_AUTH_URL = 'http://localhost:3000'
process.env.NODE_ENV = 'development'

const [
  { auth },
  { closeDatabase, getDatabase },
  { kataBakuPairs, kataBakuProgress, materiContents, materiDrafts, materiFolders, users },
  { default: materiGet },
  { default: folderPost },
  { default: folderPut },
  { default: contentPost },
  { default: contentPut },
  { default: contentDelete },
  { default: kataBakuGet },
  { default: kataBakuProgressPost },
  { default: kataBakuPost },
  { default: kataBakuPut },
  { default: kataBakuDelete },
  { default: kataBakuImport },
  { default: kataBakuAssist },
  { default: draftsGet },
  { default: draftsPost },
  { default: draftsPut },
  { default: draftsDelete },
  { default: draftApprove },
  { default: materiVersionsGet },
  { default: materiVersionRestore },
  { default: checkpointGenerate },
] = await Promise.all([
  import('../server/auth'),
  import('../server/db'),
  import('../server/db/schema'),
  import('../server/api/materi.get'),
  import('../server/api/materi/folders.post'),
  import('../server/api/materi/folders/[id].put'),
  import('../server/api/materi/contents.post'),
  import('../server/api/materi/contents/[id].put'),
  import('../server/api/materi/contents/[id].delete'),
  import('../server/api/kata-baku.get'),
  import('../server/api/kata-baku/progress.post'),
  import('../server/api/kata-baku.post'),
  import('../server/api/kata-baku/[id].put'),
  import('../server/api/kata-baku/[id].delete'),
  import('../server/api/kata-baku/import.post'),
  import('../server/api/kata-baku/assist.post'),
  import('../server/api/materi/drafts.get'),
  import('../server/api/materi/drafts.post'),
  import('../server/api/materi/drafts/[id].put'),
  import('../server/api/materi/drafts/[id].delete'),
  import('../server/api/materi/drafts/[id]/approve.post'),
  import('../server/api/materi/contents/[id]/versions.get'),
  import('../server/api/materi/contents/[id]/versions/[versionId]/restore.post'),
  import('../server/api/checkpoints/generate.post'),
])

const suffix = randomUUID().replace(/-/g, '')
const usersToDelete: string[] = []
const pairsToDelete: string[] = []
let folderToDelete: string | null = null
let publishedContentToDelete: string | null = null
let server: Server | undefined
let baseUrl = ''
const originalFetch = globalThis.fetch
const originalGeminiKey = process.env.GEMINI_API_KEY

async function createAuthSession(email: string, username: string, password: string) {
  const response = await auth.handler(new Request(`${process.env.BETTER_AUTH_URL}/api/auth/sign-up/email`, {
    method: 'POST',
    headers: { origin: process.env.BETTER_AUTH_URL!, 'content-type': 'application/json' },
    body: JSON.stringify({ name: username, email, password, username }),
  }))
  assert.equal(response.status, 200, 'temporary Materi test account should register')
  const body = await response.json() as { user: { id: string } }
  const cookie = response.headers.getSetCookie().find(value => value.includes('session_token='))
  assert.ok(cookie, 'registration should establish a session cookie')
  usersToDelete.push(body.user.id)
  return { userId: body.user.id, cookie: cookie.split(';', 1)[0] }
}

async function apiRequest(path: string, method: string, cookie: string, body?: Record<string, unknown>) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      origin: process.env.BETTER_AUTH_URL!,
      cookie,
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  const data = await response.json().catch(() => null)
  assert.ok(response.ok, `${method} ${path} failed with HTTP ${response.status}: ${JSON.stringify(data)}`)
  return data
}

async function expectApiStatus(
  path: string,
  method: string,
  cookie: string,
  expectedStatus: number,
  body?: Record<string, unknown>,
) {
  const response = await fetch(`${baseUrl}${path}`, {
    method,
    headers: {
      origin: process.env.BETTER_AUTH_URL!,
      cookie,
      ...(body ? { 'content-type': 'application/json' } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  })
  assert.equal(response.status, expectedStatus, `${method} ${path} should return HTTP ${expectedStatus}`)
}

async function main() {
  const db = getDatabase()
  try {
    const app = createApp()
    app.use('/api/materi', defineEventHandler(async (event) => {
      const path = getRequestURL(event).pathname
      const method = event.method
      const dynamic = path.match(/^\/api\/materi\/contents\/([^/]+)$/)
      const folderDynamic = path.match(/^\/api\/materi\/folders\/([^/]+)$/)
      const versionsPath = path.match(/^\/api\/materi\/contents\/([^/]+)\/versions$/)
      const restorePath = path.match(/^\/api\/materi\/contents\/([^/]+)\/versions\/([^/]+)\/restore$/)
      const draftApprovePath = path.match(/^\/api\/materi\/drafts\/([^/]+)\/approve$/)
      const draftDynamic = path.match(/^\/api\/materi\/drafts\/([^/]+)$/)
      if (dynamic) event.context.params = { ...(event.context.params || {}), id: decodeURIComponent(dynamic[1]) }
      if (folderDynamic) event.context.params = { ...(event.context.params || {}), id: decodeURIComponent(folderDynamic[1]) }
      if (versionsPath) event.context.params = { ...(event.context.params || {}), id: decodeURIComponent(versionsPath[1]) }
      if (restorePath) event.context.params = {
        ...(event.context.params || {}),
        id: decodeURIComponent(restorePath[1]),
        versionId: decodeURIComponent(restorePath[2]),
      }
      if (draftApprovePath) event.context.params = { ...(event.context.params || {}), id: decodeURIComponent(draftApprovePath[1]) }
      if (draftDynamic) event.context.params = { ...(event.context.params || {}), id: decodeURIComponent(draftDynamic[1]) }
      if (path === '/api/materi' && method === 'GET') return materiGet(event)
      if (path === '/api/materi/drafts' && method === 'GET') return draftsGet(event)
      if (path === '/api/materi/drafts' && method === 'POST') return draftsPost(event)
      if (path === '/api/materi/folders' && method === 'POST') return folderPost(event)
      if (folderDynamic && method === 'PUT') return folderPut(event)
      if (path === '/api/materi/contents' && method === 'POST') return contentPost(event)
      if (versionsPath && method === 'GET') return materiVersionsGet(event)
      if (restorePath && method === 'POST') return materiVersionRestore(event)
      if (draftApprovePath && method === 'POST') return draftApprove(event)
      if (draftDynamic && method === 'PUT') return draftsPut(event)
      if (draftDynamic && method === 'DELETE') return draftsDelete(event)
      if (dynamic && method === 'PUT') return contentPut(event)
      if (dynamic && method === 'DELETE') return contentDelete(event)
      throw createError({ statusCode: 404, statusMessage: 'Test route not found.' })
    }))
    app.use('/api/kata-baku', defineEventHandler(async (event) => {
      const path = getRequestURL(event).pathname
      const dynamic = path.match(/^\/api\/kata-baku\/([^/]+)$/)
      if (dynamic) event.context.params = { ...(event.context.params || {}), id: decodeURIComponent(dynamic[1]) }
      if (path === '/api/kata-baku' && event.method === 'GET') return kataBakuGet(event)
      if (path === '/api/kata-baku' && event.method === 'POST') return kataBakuPost(event)
      if (path === '/api/kata-baku/progress' && event.method === 'POST') return kataBakuProgressPost(event)
      if (path === '/api/kata-baku/import' && event.method === 'POST') return kataBakuImport(event)
      if (path === '/api/kata-baku/assist' && event.method === 'POST') return kataBakuAssist(event)
      if (dynamic && event.method === 'PUT') return kataBakuPut(event)
      if (dynamic && event.method === 'DELETE') return kataBakuDelete(event)
      throw createError({ statusCode: 404, statusMessage: 'Test route not found.' })
    }))
    app.use('/api/checkpoints', defineEventHandler(async (event) => {
      if (getRequestURL(event).pathname === '/api/checkpoints/generate' && event.method === 'POST') {
        return checkpointGenerate(event)
      }
      throw createError({ statusCode: 404, statusMessage: 'Test checkpoint route not found.' })
    }))
    server = createServer(toNodeListener(app))
    await new Promise<void>((resolve, reject) => {
      server!.once('error', reject)
      server!.listen(0, '127.0.0.1', resolve)
    })
    const address = server.address()
    assert.ok(address && typeof address !== 'string')
    baseUrl = `http://127.0.0.1:${address.port}`

    const password = `Materi-${randomUUID()}-Aa7!`
    const userA = await createAuthSession(`materi-a-${suffix}@example.invalid`, `materi_a_${suffix.slice(0, 14)}`, password)
    const userB = await createAuthSession(`materi-b-${suffix}@example.invalid`, `materi_b_${suffix.slice(0, 14)}`, password)
    const seedRows = await db.select({
      pairId: kataBakuPairs.pairId,
      standardWord: kataBakuPairs.standardWord,
      wordForms: kataBakuPairs.wordForms,
      sortOrder: kataBakuPairs.sortOrder,
    }).from(kataBakuPairs).orderBy(asc(kataBakuPairs.sortOrder))
    assert.equal(seedRows.length, 25, 'the initial Kata Baku library should contain exactly 25 pairs')
    assert.deepEqual(seedRows.map(pair => [
      pair.standardWord,
      pair.wordForms.map(form => form.word),
    ]), [
      ['Abjad', ['Abjat']],
      ['Aktivitas', ['Aktifitas']],
      ['Analisis', ['Analisa']],
      ['Antre', ['Antri']],
      ['Apotek', ['Apotik']],
      ['Asas', ['Azas']],
      ['Atlet', ['Atlit']],
      ['Atmosfer', ['Atmosfir']],
      ['Besok', ['Esok', 'Besuk']],
      ['Cabai', ['Cabe']],
      ['Cendekiawan', ['Cendikiawan']],
      ['Diagnosis', ['Diagnosa']],
      ['Efektif', ['Efektip']],
      ['Ekstrem', ['Ekstrim']],
      ['Februari', ['Pebruari']],
      ['Frekuensi', ['Frekwensi']],
      ['Hakikat', ['Hakekat']],
      ['Ijazah', ['Ijasah']],
      ['Izin', ['Ijin']],
      ['Jadwal', ['Jadual']],
      ['Jenderal', ['Jendral']],
      ['Kaidah', ['Kaedah']],
      ['Karier', ['Karir']],
      ['Kuitansi', ['Kwitansi']],
      ['Risiko', ['Resiko']],
    ], 'the initial Kata Baku dataset must preserve the supplied pairs exactly')
    assert.deepEqual(groupKataBakuPairs(seedRows).map(group => group.pairs.length), [20, 5])
    const oldVocabularyFolder = await db.select({ folderId: materiFolders.folderId }).from(materiFolders)
      .where(eq(materiFolders.folderId, 'materi-bahasa-baku'))
    assert.equal(oldVocabularyFolder.length, 0, 'Bahasa Baku must not remain in the Materi hierarchy')
    const materiLibrary = await apiRequest('/api/materi', 'GET', userB.cookie) as {
      folders: Array<{ folderId: string }>
      contents: Array<{ contentId: string; contentType: string; title: string }>
    }
    assert.equal(materiLibrary.contents.every(content => content.contentType === 'lesson'), true)
    assert.equal(materiLibrary.folders.some(folder => folder.folderId === 'materi-bahasa-baku'), false)
    assert.ok(materiLibrary.contents.some(content => content.title === 'Teorema Pythagoras'))

    const sharedPairsA = await apiRequest('/api/kata-baku', 'GET', userA.cookie) as Array<{
      pairId: string
      standardWord: string
      wordForms: Array<{ word: string; classification: string }>
      progress: {
        masteryStatus: string
        studyAttempts: number
        flashcardsCompleted: number
        correctAnswers: number
        incorrectAnswers: number
      } | null
    }>
    const sharedPairsB = await apiRequest('/api/kata-baku', 'GET', userB.cookie) as typeof sharedPairsA
    assert.equal(sharedPairsA.length, 25)
    assert.deepEqual(sharedPairsA.map(pair => pair.standardWord), sharedPairsB.map(pair => pair.standardWord))
    const besok = sharedPairsA.find(pair => pair.standardWord === 'Besok')
    assert.equal(besok?.wordForms.find(form => form.word === 'Esok')?.classification, 'standard_variant')
    assert.equal(besok?.wordForms.find(form => form.word === 'Besuk')?.classification, 'needs_review')
    const aktivitas = sharedPairsA.find(pair => pair.standardWord === 'Aktivitas')
    assert.ok(aktivitas)
    assert.equal(sharedPairsA.find(pair => pair.pairId === aktivitas.pairId)?.progress, null)
    const preexistingAktivitasProgress = await db.select({ userId: kataBakuProgress.userId })
      .from(kataBakuProgress).where(eq(kataBakuProgress.pairId, aktivitas.pairId))

    await apiRequest('/api/kata-baku/progress', 'POST', userB.cookie, {
      pairId: aktivitas.pairId,
      activity: 'study_answer',
      correct: true,
      userId: userA.userId,
    })
    await apiRequest('/api/kata-baku/progress', 'POST', userB.cookie, {
      pairId: aktivitas.pairId,
      activity: 'flashcard_completed',
    })
    const userBPair = (await apiRequest('/api/kata-baku', 'GET', userB.cookie) as typeof sharedPairsA)
      .find(pair => pair.pairId === aktivitas.pairId)
    assert.deepEqual(userBPair?.progress, {
      masteryStatus: 'unlearned',
      flashcardsCompleted: 1,
      studyAttempts: 1,
      correctAnswers: 1,
      incorrectAnswers: 0,
    }, 'answering study questions must not automatically mark a word mastered')
    await apiRequest('/api/kata-baku/progress', 'POST', userB.cookie, {
      pairId: aktivitas.pairId,
      activity: 'mastery_set',
      mastered: true,
    })
    await apiRequest('/api/kata-baku/progress', 'POST', userB.cookie, {
      pairId: aktivitas.pairId,
      activity: 'study_answer',
      correct: false,
    })
    let updatedUserBPair = (await apiRequest('/api/kata-baku', 'GET', userB.cookie) as typeof sharedPairsA)
      .find(pair => pair.pairId === aktivitas.pairId)
    assert.equal(updatedUserBPair?.progress?.masteryStatus, 'mastered', 'study answers must preserve explicitly set mastery')
    assert.equal(updatedUserBPair?.progress?.studyAttempts, 2)
    await apiRequest('/api/kata-baku/progress', 'POST', userB.cookie, {
      pairId: aktivitas.pairId,
      activity: 'mastery_set',
      mastered: false,
    })
    updatedUserBPair = (await apiRequest('/api/kata-baku', 'GET', userB.cookie) as typeof sharedPairsA)
      .find(pair => pair.pairId === aktivitas.pairId)
    assert.equal(updatedUserBPair?.progress?.masteryStatus, 'unlearned', 'mastery must be reversible')
    const userAPair = (await apiRequest('/api/kata-baku', 'GET', userA.cookie) as typeof sharedPairsA)
      .find(pair => pair.pairId === aktivitas.pairId)
    assert.equal(userAPair?.progress, null, 'client-supplied userId must not affect another user progress')
    const progressRows = await db.select({ userId: kataBakuProgress.userId }).from(kataBakuProgress)
      .where(eq(kataBakuProgress.pairId, aktivitas.pairId))
    assert.deepEqual(
      progressRows.map(row => row.userId).sort(),
      [...preexistingAktivitasProgress.map(row => row.userId), userB.userId].sort(),
      'test user progress should be added without modifying existing owners',
    )

    const newPair = await apiRequest('/api/kata-baku', 'POST', userA.cookie, {
      standardWord: `Tesbaku${suffix.slice(0, 8)}`,
      wordForms: [{ word: `Tesnonbaku${suffix.slice(0, 8)}`, classification: 'nonstandard' }],
      definition: 'Makna uji.',
      exampleUsage: 'Contoh uji.',
    }) as { pairId: string; standardWord: string; groupNumber: number }
    pairsToDelete.push(newPair.pairId)
    assert.ok(newPair.groupNumber > 0)
    const visibleNewPair = (await apiRequest('/api/kata-baku', 'GET', userB.cookie) as typeof sharedPairsA)
      .find(pair => pair.pairId === newPair.pairId)
    assert.equal(visibleNewPair?.standardWord, newPair.standardWord, 'new shared pairs should be visible to other users')
    await expectApiStatus('/api/kata-baku', 'POST', userB.cookie, 409, {
      standardWord: newPair.standardWord.toLowerCase(),
      wordForms: [{ word: 'bentuk lain', classification: 'nonstandard' }],
    })
    await expectApiStatus('/api/kata-baku', 'POST', userA.cookie, 400, {
      standardWord: `Tesverified${suffix.slice(0, 8)}`,
      wordForms: [{ word: `Tesverifiedform${suffix.slice(0, 8)}`, classification: 'nonstandard' }],
      reviewStatus: 'verified',
      kbbiReference: 'https://example.com/dictionary',
    })
    await apiRequest('/api/kata-baku/progress', 'POST', userA.cookie, {
      pairId: newPair.pairId,
      activity: 'mastery_set',
      mastered: true,
    })
    await apiRequest(`/api/kata-baku/${newPair.pairId}`, 'PUT', userB.cookie, {
      standardWord: newPair.standardWord,
      wordForms: [{ word: `Tesnonbaku${suffix.slice(0, 8)}`, classification: 'nonstandard' }],
      definition: 'Arti diperbarui tanpa mengubah progres.',
      exampleUsage: 'Contoh diperbarui.',
    })
    await expectApiStatus(`/api/kata-baku/${newPair.pairId}`, 'PUT', userA.cookie, 409, {
      standardWord: `Identitasberubah${suffix.slice(0, 8)}`,
      wordForms: [{ word: `Pasanganbaru${suffix.slice(0, 8)}`, classification: 'nonstandard' }],
    })
    await apiRequest(`/api/kata-baku/${newPair.pairId}`, 'DELETE', userB.cookie)
    const archivedRow = await db.select({ archivedAt: kataBakuPairs.archivedAt })
      .from(kataBakuPairs).where(eq(kataBakuPairs.pairId, newPair.pairId)).limit(1)
    const retainedProgress = await db.select({ masteryStatus: kataBakuProgress.masteryStatus })
      .from(kataBakuProgress).where(eq(kataBakuProgress.pairId, newPair.pairId))
    assert.ok(archivedRow[0]?.archivedAt, 'deleting should archive the shared pair')
    assert.equal(retainedProgress[0]?.masteryStatus, 'mastered', 'archiving must preserve history and personal mastery')

    const csvResult = await apiRequest('/api/kata-baku/import', 'POST', userA.cookie, {
      items: [
        {
          rowNumber: 2,
          standardWord: `Csvbaku${suffix.slice(0, 8)}`,
          wordForms: [{ word: `Csvnonbaku${suffix.slice(0, 8)}`, classification: 'nonstandard' }],
        },
        {
          rowNumber: 3,
          standardWord: 'Aktivitas',
          wordForms: [{ word: 'Bentukcsv', classification: 'nonstandard' }],
        },
        {
          rowNumber: 4,
          include: false,
          standardWord: `Dikecualikan${suffix.slice(0, 8)}`,
          wordForms: [{ word: `Dikecualikanform${suffix.slice(0, 8)}`, classification: 'nonstandard' }],
        },
        {
          rowNumber: 5,
          standardWord: '',
          wordForms: [],
        },
      ],
    }) as { totalProcessed: number; imported: number; skippedDuplicates: number; invalidRows: number; skippedExcluded: number; needsReview: number }
    const importedPair = (await db.select({ pairId: kataBakuPairs.pairId })
      .from(kataBakuPairs).where(eq(kataBakuPairs.standardWord, `Csvbaku${suffix.slice(0, 8)}`)).limit(1))[0]
    if (importedPair) pairsToDelete.push(importedPair.pairId)
    assert.deepEqual(csvResult, {
      totalProcessed: 4,
      imported: 1,
      skippedDuplicates: 1,
      invalidRows: 1,
      skippedExcluded: 1,
      needsReview: 1,
      errors: [
        {
          rowNumber: 3,
          status: 'duplicate',
          reason: 'Beririsan dengan pasangan "Aktivitas".',
        },
        {
          rowNumber: 5,
          status: 'invalid',
          reason: 'Kata baku wajib diisi (maksimal 200 karakter).',
        },
      ],
      totalPairs: 26,
    })
    assert.ok(importedPair, 'valid CSV rows should be saved')
    const sharedImportedPair = (await apiRequest('/api/kata-baku', 'GET', userB.cookie) as typeof sharedPairsA)
      .find(pair => pair.pairId === importedPair.pairId)
    assert.ok(sharedImportedPair, 'imported pairs should be available to other users')
    const activeGroupRows = await db.select({ groupNumber: kataBakuPairs.groupNumber })
      .from(kataBakuPairs).where(isNull(kataBakuPairs.archivedAt))
    const groupCounts = new Map<number, number>()
    for (const row of activeGroupRows) groupCounts.set(row.groupNumber, (groupCounts.get(row.groupNumber) || 0) + 1)
    assert.ok([...groupCounts.values()].every(count => count <= 20), 'no active card group may exceed 20 pairs')
    await expectApiStatus('/api/kata-baku/import', 'POST', userB.cookie, 400, { items: [] })

    const folder = await apiRequest('/api/materi/folders', 'POST', userA.cookie, {
      name: `Materi Test ${suffix.slice(0, 8)}`,
      parentFolderId: 'materi-matematika',
    }) as { folderId: string }
    folderToDelete = folder.folderId

    const title = `Materi Test ${suffix.slice(0, 10)}`
    const created = await apiRequest('/api/materi/contents', 'POST', userA.cookie, {
      folderId: folder.folderId,
      contentType: 'lesson',
      title,
      contentData: { intro: 'Materi sementara untuk pengujian.' },
    }) as { contentId: string }

    const userBSharedView = await apiRequest('/api/materi', 'GET', userB.cookie) as {
      contents: Array<{ contentId: string; contentType: string }>
    }
    const visibleForB = userBSharedView.contents.find(item => item.contentId === created.contentId)
    assert.equal(visibleForB, undefined, 'user-owned Materi must stay private')

    const updateTitle = `${title}-updated`
    await expectApiStatus(`/api/materi/contents/${created.contentId}`, 'PUT', userB.cookie, 404, {
      folderId: folder.folderId,
      contentType: 'lesson',
      title: updateTitle,
      contentData: { intro: 'Tidak boleh diubah akun lain.' },
    })
    await apiRequest(`/api/materi/contents/${created.contentId}`, 'PUT', userA.cookie, {
      folderId: folder.folderId,
      contentType: 'lesson',
      title: updateTitle,
      contentData: { intro: 'Materi diperbarui pemiliknya.' },
    })
    const manualEditVersions = await apiRequest(`/api/materi/contents/${created.contentId}/versions`, 'GET', userA.cookie) as {
      versions: Array<{ versionNumber: number; title: string }>
    }
    assert.equal(manualEditVersions.versions[0]?.title, title, 'manual edits must preserve the prior version')
    await expectApiStatus(`/api/materi/folders/${folder.folderId}`, 'PUT', userB.cookie, 404, {
      name: `${title}-forbidden`,
    })
    await expectApiStatus('/api/materi/folders', 'POST', userB.cookie, 404, {
      name: `${title}-child`,
      parentFolderId: folder.folderId,
    })
    await expectApiStatus(`/api/materi/contents/${created.contentId}/versions`, 'GET', userB.cookie, 404)
    await expectApiStatus('/api/checkpoints/generate', 'POST', userB.cookie, 404, {
      contentId: created.contentId,
    })

    process.env.GEMINI_API_KEY = 'test-key-for-mocked-materi-generator'
    globalThis.fetch = async (input, init) => {
      const url = input instanceof Request ? input.url : String(input)
      if (!url.includes('generativelanguage.googleapis.com')) return originalFetch(input, init)
      const body = JSON.parse(String(init?.body)) as { contents: Array<{ parts: Array<{ text: string }> }> }
      const prompt = body.contents[0]?.parts[0]?.text || ''
      if (prompt.includes('calon pasangan kata bahasa Indonesia')) {
        const suggestions = {
          items: [{
            standardWord: `Aibaku${suffix.slice(0, 8)}`,
            nonstandardWord: `Ainonbaku${suffix.slice(0, 8)}`,
            definition: 'Saran definisi AI, bukan kutipan kamus.',
            explanation: 'Perlu diperiksa oleh pengguna.',
            confidence: 'high',
            unresolved: false,
          }],
        }
        return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(suggestions) }] } }] }), {
          status: 200,
          headers: { 'content-type': 'application/json' },
        })
      }
      const topicMatch = prompt.match(/Topik: (.+?)\./)
      const topic = topicMatch?.[1] || 'Materi uji'
      const revised = prompt.includes('Revisi seluruh materi') || prompt.includes('Revisi hanya untuk draf berikut')
      const generated = {
        title: revised ? `${topic} - Revisi` : topic,
        intro: 'Materi contoh untuk pengujian alur draf.',
        objectives: ['Memahami konsep utama.'],
        verificationNote: 'Konten uji belum diverifikasi.',
        blocks: [
          { type: 'formula', heading: 'Konsep utama', formula: 'D = ad - bc' },
          { type: 'example', heading: 'Contoh', question: 'Hitung D.', solution: 'Substitusikan koefisien.', answer: 'D' },
          { type: 'practice', heading: 'Latihan', questions: [{ question: 'Apa rumus determinan?', answer: 'ad - bc', explanation: 'Untuk matriks 2 × 2.' }] },
        ],
      }
      return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: JSON.stringify(generated) }] } }] }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      })
    }

    const aiResponse = await apiRequest('/api/kata-baku/assist', 'POST', userA.cookie, {
      words: `input-${suffix.slice(0, 8)}`,
    }) as {
      items: Array<{
        standardWord: string
        nonstandardWord: string
        definition: string
        explanation: string
        confidence: string
        reviewStatus: string
        kbbiReference: string
        sourceNote: string
      }>
      verificationNotice: string
    }
    assert.equal(aiResponse.items.length, 1)
    assert.equal(aiResponse.items[0].reviewStatus, 'review_required')
    assert.equal(aiResponse.items[0].kbbiReference, '')
    assert.match(aiResponse.verificationNotice, /tidak melakukan pencarian KBBI langsung/)
    const beforeAiApproval = await apiRequest('/api/kata-baku', 'GET', userB.cookie) as typeof sharedPairsA
    assert.equal(beforeAiApproval.some(pair => pair.standardWord === aiResponse.items[0].standardWord), false, 'AI suggestions must remain drafts until approved')
    const approvedAiPair = await apiRequest('/api/kata-baku', 'POST', userA.cookie, {
      standardWord: aiResponse.items[0].standardWord,
      wordForms: [{ word: aiResponse.items[0].nonstandardWord, classification: 'needs_review' }],
      definition: aiResponse.items[0].definition,
      reviewNote: aiResponse.items[0].explanation,
      sourceNote: aiResponse.items[0].sourceNote,
      reviewStatus: aiResponse.items[0].reviewStatus,
    }) as { pairId: string; reviewStatus: string }
    pairsToDelete.push(approvedAiPair.pairId)
    assert.equal(approvedAiPair.reviewStatus, 'review_required')
    const afterAiApproval = await apiRequest('/api/kata-baku', 'GET', userB.cookie) as typeof sharedPairsA
    assert.ok(afterAiApproval.some(pair => pair.pairId === approvedAiPair.pairId), 'approved AI suggestions should become shared content')

    const generatedDraft = await apiRequest('/api/materi/drafts', 'POST', userA.cookie, {
      folderId: 'materi-matematika',
      topic: 'Metode Cramer SPLDV',
    }) as { draftId: string; title: string; status: string; contentData: { blocks: unknown[] } }
    assert.equal(generatedDraft.status, 'draft')
    assert.equal(generatedDraft.title, 'Metode Cramer SPLDV')
    assert.equal(generatedDraft.contentData.blocks.length, 3)
    const userADrafts = await apiRequest('/api/materi/drafts', 'GET', userA.cookie) as Array<{ draftId: string }>
    assert.ok(userADrafts.some(draft => draft.draftId === generatedDraft.draftId))
    const userBDrafts = await apiRequest('/api/materi/drafts', 'GET', userB.cookie) as Array<{ draftId: string }>
    assert.equal(userBDrafts.length, 0, 'drafts should be private to their creator')
    await expectApiStatus(`/api/materi/drafts/${generatedDraft.draftId}`, 'PUT', userB.cookie, 404, {
      instructions: 'Ubah contoh.',
    })
    await expectApiStatus(`/api/materi/drafts/${generatedDraft.draftId}/approve`, 'POST', userB.cookie, 404)
    const libraryBeforeApproval = await apiRequest('/api/materi', 'GET', userB.cookie) as {
      contents: Array<{ title: string }>
    }
    assert.equal(libraryBeforeApproval.contents.some(content => content.title === generatedDraft.title), false, 'unapproved drafts must not enter the shared library')

    const revisedDraft = await apiRequest(`/api/materi/drafts/${generatedDraft.draftId}`, 'PUT', userA.cookie, {
      instructions: 'Perjelas pembahasan determinan utama.',
    }) as { draftId: string; title: string; status: string }
    assert.equal(revisedDraft.draftId, generatedDraft.draftId, 'revision should update the existing draft')
    assert.equal(revisedDraft.title, 'Metode Cramer SPLDV - Revisi')
    assert.equal(revisedDraft.status, 'draft')

    const published = await apiRequest(`/api/materi/drafts/${generatedDraft.draftId}/approve`, 'POST', userA.cookie) as {
      contentId: string; reviewStatus: string
    }
    publishedContentToDelete = published.contentId
    assert.equal(published.reviewStatus, 'review_required', 'AI materials must retain a verification warning after approval')
    const approvalRetry = await apiRequest(`/api/materi/drafts/${generatedDraft.draftId}/approve`, 'POST', userA.cookie) as {
      contentId: string
    }
    assert.equal(approvalRetry.contentId, published.contentId, 'repeated approval must not create duplicate shared content')
    const revisionDraft = await apiRequest('/api/materi/drafts', 'POST', userA.cookie, {
      folderId: 'materi-matematika',
      sourceContentId: published.contentId,
      revisionScope: 'section',
      sectionIndex: '0',
      instructions: 'Perbaiki penjelasan rumus di bagian ini.',
    }) as { draftId: string; revisionScope: string; revisionSectionIndex: number }
    assert.equal(revisionDraft.revisionScope, 'section')
    assert.equal(revisionDraft.revisionSectionIndex, 0)
    const revisedContent = await apiRequest(`/api/materi/drafts/${revisionDraft.draftId}/approve`, 'POST', userA.cookie) as {
      contentId: string; title: string
    }
    assert.equal(revisedContent.contentId, published.contentId, 'revision must update the owned source in place')
    const firstHistory = await apiRequest(`/api/materi/contents/${published.contentId}/versions`, 'GET', userA.cookie) as {
      versions: Array<{ versionId: string; versionNumber: number }>
    }
    assert.equal(firstHistory.versions.length, 1)
    assert.equal(firstHistory.versions[0]?.versionNumber, 1)
    await expectApiStatus(`/api/materi/contents/${published.contentId}/versions/${firstHistory.versions[0]?.versionId}/restore`, 'POST', userB.cookie, 404)
    await apiRequest(`/api/materi/contents/${published.contentId}/versions/${firstHistory.versions[0]?.versionId}/restore`, 'POST', userA.cookie)
    const restoredHistory = await apiRequest(`/api/materi/contents/${published.contentId}/versions`, 'GET', userA.cookie) as {
      versions: Array<{ versionNumber: number }>
    }
    assert.equal(restoredHistory.versions.length, 2, 'restoring must retain the version that was active before restore')
    const libraryAfterApproval = await apiRequest('/api/materi', 'GET', userB.cookie) as {
      contents: Array<{ contentId: string; title: string }>
    }
    assert.equal(libraryAfterApproval.contents.some(content => content.contentId === published.contentId), false, 'approved materials should be visible only to their owner')

    const declinedDraft = await apiRequest('/api/materi/drafts', 'POST', userA.cookie, {
      folderId: 'materi-matematika',
      topic: 'Logaritma dasar',
    }) as { draftId: string; title: string }
    await apiRequest(`/api/materi/drafts/${declinedDraft.draftId}`, 'DELETE', userA.cookie)
    const draftsAfterDecline = await apiRequest('/api/materi/drafts', 'GET', userA.cookie) as Array<{ draftId: string }>
    assert.equal(draftsAfterDecline.some(draft => draft.draftId === declinedDraft.draftId), false, 'declined drafts must disappear from the pending list')
    const declinedDraftRow = await db.select({ status: materiDrafts.status }).from(materiDrafts)
      .where(eq(materiDrafts.draftId, declinedDraft.draftId))
      .limit(1)
    assert.equal(declinedDraftRow[0]?.status, 'declined')
    const libraryAfterDecline = await apiRequest('/api/materi', 'GET', userB.cookie) as {
      contents: Array<{ title: string }>
    }
    assert.equal(libraryAfterDecline.contents.some(content => content.title === declinedDraft.title), false, 'declined materials must never be published')

    await expectApiStatus(`/api/materi/contents/${created.contentId}`, 'DELETE', userB.cookie, 404)
    await apiRequest(`/api/materi/contents/${created.contentId}`, 'DELETE', userA.cookie)
    console.log('Materi and Kata Baku integration passed: private ownership, shared legacy library, isolated drafts, revision, approval, and decline.')
  } finally {
    if (server?.listening) await new Promise<void>((resolve, reject) => server!.close(error => error ? reject(error) : resolve()))
    globalThis.fetch = originalFetch
    if (originalGeminiKey === undefined) delete process.env.GEMINI_API_KEY
    else process.env.GEMINI_API_KEY = originalGeminiKey
    if (publishedContentToDelete) await db.delete(materiContents).where(eq(materiContents.contentId, publishedContentToDelete))
    if (pairsToDelete.length) await db.delete(kataBakuPairs).where(inArray(kataBakuPairs.pairId, pairsToDelete))
    if (folderToDelete) await db.delete(materiFolders).where((await import('drizzle-orm')).eq(materiFolders.folderId, folderToDelete))
    if (usersToDelete.length) await db.delete(users).where((await import('drizzle-orm')).inArray(users.id, usersToDelete))
    await closeDatabase()
  }
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Materi integration failed.')
  process.exitCode = 1
})
