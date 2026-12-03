import { createError, type H3Event } from 'h3'
import { auth } from '../auth'
import { getDatabase } from '../db'
import { users } from '../db/schema'
import { eq } from 'drizzle-orm'

export async function getFreshAuthSession(event: H3Event) {
  const headers = new Headers()
  for (const [key, value] of Object.entries(event.node.req.headers)) {
    if (typeof value === 'string') headers.set(key, value)
  }
  const session = await auth.api.getSession({ headers })
  if (!session) return null
  const [userState] = await getDatabase().select({
    onboardingCompleted: users.onboardingCompleted,
    mustChangePassword: users.mustChangePassword,
  }).from(users).where(eq(users.id, session.user.id)).limit(1)
  if (!userState) return null
  return {
    ...session,
    user: {
      ...session.user,
      onboardingCompleted: userState.onboardingCompleted,
      mustChangePassword: userState.mustChangePassword,
    },
  }
}

export async function requireAuthSession(event: H3Event, options: { allowPasswordChange?: boolean } = {}) {
  const session = await getFreshAuthSession(event)
  if (!session) throw createError({ statusCode: 401, statusMessage: 'Sesi belum login.' })
  const user = session.user as typeof session.user & { mustChangePassword?: boolean }
  if (user.mustChangePassword && !options.allowPasswordChange) {
    throw createError({ statusCode: 403, statusMessage: 'Ganti password sebelum melanjutkan.' })
  }
  return session
}
