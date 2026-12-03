import { eq, inArray } from 'drizzle-orm'
import { createError } from 'h3'
import { getDatabase } from '../db'
import {
  applications,
  authAccounts,
  authSessions,
  authVerifications,
  legacySheetRows,
  noteSubtests,
  notes,
  requestLedger,
  scheduleEntries,
  settings,
  studySessionSubtests,
  studySessions,
  tryoutScores,
  users,
  vocabularyImportBatches,
} from '../db/schema'

export async function deleteAccountData(userId: string) {
  const db = getDatabase()
  await db.transaction(async (tx) => {
    const [user] = await tx.select({ id: users.id, email: users.email })
      .from(users)
      .where(eq(users.id, userId))
      .limit(1)
    if (!user) throw createError({ statusCode: 404, statusMessage: 'Akun tidak ditemukan.' })

    await tx.delete(studySessionSubtests).where(inArray(
      studySessionSubtests.sessionId,
      tx.select({ sessionId: studySessions.sessionId })
        .from(studySessions)
        .where(eq(studySessions.userId, userId)),
    ))
    await tx.delete(noteSubtests).where(inArray(
      noteSubtests.noteId,
      tx.select({ noteId: notes.noteId })
        .from(notes)
        .where(eq(notes.userId, userId)),
    ))
    await tx.delete(notes).where(eq(notes.userId, userId))
    await tx.delete(tryoutScores).where(eq(tryoutScores.userId, userId))
    await tx.delete(studySessions).where(eq(studySessions.userId, userId))
    await tx.delete(scheduleEntries).where(eq(scheduleEntries.userId, userId))
    await tx.delete(applications).where(eq(applications.userId, userId))
    await tx.delete(settings).where(eq(settings.userId, userId))
    await tx.delete(requestLedger).where(eq(requestLedger.userId, userId))
    await tx.delete(vocabularyImportBatches).where(eq(vocabularyImportBatches.userId, userId))
    await tx.delete(legacySheetRows).where(eq(legacySheetRows.userId, userId))
    await tx.delete(authSessions).where(eq(authSessions.userId, userId))
    await tx.delete(authAccounts).where(eq(authAccounts.userId, userId))
    await tx.delete(authVerifications).where(eq(authVerifications.identifier, user.email))
    await tx.delete(users).where(eq(users.id, userId))
  })
}
