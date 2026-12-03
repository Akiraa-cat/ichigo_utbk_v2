import { createError, defineEventHandler } from 'h3'
import { getFreshAuthSession } from '../../utils/auth-session'

export default defineEventHandler(async (event) => {
  const result = await getFreshAuthSession(event)
  if (!result) throw createError({ statusCode: 401, statusMessage: 'Sesi belum login.' })
  return {
    user: {
      id: result.user.id,
      name: result.user.name,
      email: result.user.email,
      username: (result.user as Record<string, unknown>).username,
      onboardingCompleted: (result.user as Record<string, unknown>).onboardingCompleted ?? false,
      mustChangePassword: (result.user as Record<string, unknown>).mustChangePassword ?? false,
    },
  }
})
