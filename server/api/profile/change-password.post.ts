import { createError, defineEventHandler, getRequestHeader, readBody } from 'h3'
import { and, eq, ne } from 'drizzle-orm'
import { hashAuthPassword, trustedOrigins, verifyAuthPassword } from '../../auth'
import { getDatabase } from '../../db'
import { authAccounts, authSessions, users } from '../../db/schema'
import { requireAuthSession } from '../../utils/auth-session'

const attempts = new Map<string, { count: number; resetAt: number }>()

function enforceRateLimit(userId: string) {
  const now = Date.now()
  const current = attempts.get(userId)
  if (!current || current.resetAt <= now) {
    attempts.set(userId, { count: 1, resetAt: now + 60_000 })
    return
  }
  if (current.count >= 20) {
    throw createError({ statusCode: 429, statusMessage: 'Terlalu banyak percobaan. Coba lagi sebentar.' })
  }
  current.count++
}

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event, { allowPasswordChange: true })
  const origin = getRequestHeader(event, 'origin') || getRequestHeader(event, 'referer')
  let requestOrigin: string | null = null
  try {
    requestOrigin = origin ? new URL(origin).origin : null
  } catch {
    requestOrigin = null
  }
  if (!requestOrigin || !trustedOrigins.has(requestOrigin)) {
    throw createError({ statusCode: 403, statusMessage: 'Asal permintaan tidak diizinkan.' })
  }
  enforceRateLimit(session.user.id)

  const body = await readBody(event)
  const currentPassword = typeof body?.currentPassword === 'string' ? body.currentPassword : ''
  const newPassword = typeof body?.newPassword === 'string' ? body.newPassword : ''
  const confirmPassword = typeof body?.confirmPassword === 'string' ? body.confirmPassword : ''
  if (!currentPassword || newPassword.length < 10 || newPassword.length > 128) {
    throw createError({ statusCode: 400, statusMessage: 'Password baru harus berisi 10–128 karakter.' })
  }
  if (newPassword !== confirmPassword) {
    throw createError({ statusCode: 400, statusMessage: 'Konfirmasi password baru tidak cocok.' })
  }
  const db = getDatabase()
  await db.transaction(async (tx) => {
    const [account] = await tx.select().from(authAccounts)
      .where(and(
        eq(authAccounts.userId, session.user.id),
        eq(authAccounts.providerId, 'credential'),
      ))
      .limit(1)
      .for('update')
    if (!account?.password) {
      throw createError({ statusCode: 400, statusMessage: 'Password saat ini tidak valid atau penggantian gagal.' })
    }

    let passwordMatches = false
    try {
      passwordMatches = await verifyAuthPassword(account.password, currentPassword)
    } catch {
      passwordMatches = false
    }
    if (!passwordMatches) {
      throw createError({ statusCode: 400, statusMessage: 'Password saat ini tidak valid atau penggantian gagal.' })
    }

    const now = new Date()
    const newHash = await hashAuthPassword(newPassword)
    const [updatedAccount] = await tx.update(authAccounts)
      .set({ password: newHash, updatedAt: now })
      .where(and(
        eq(authAccounts.id, account.id),
        eq(authAccounts.userId, session.user.id),
        eq(authAccounts.password, account.password),
      ))
      .returning({ id: authAccounts.id })
    if (!updatedAccount) {
      throw createError({ statusCode: 409, statusMessage: 'Password berubah bersamaan. Silakan coba lagi.' })
    }

    const [updatedUser] = await tx.update(users)
      .set({ mustChangePassword: false, updatedAt: now })
      .where(eq(users.id, session.user.id))
      .returning({ id: users.id })
    if (!updatedUser) {
      throw createError({ statusCode: 404, statusMessage: 'Akun tidak ditemukan; perubahan password dibatalkan.' })
    }

    await tx.delete(authSessions).where(and(
      eq(authSessions.userId, session.user.id),
      ne(authSessions.id, session.session.id),
    ))
  })

  return { changed: true, mustChangePassword: false }
})
