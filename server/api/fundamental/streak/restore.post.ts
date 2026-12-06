import { createError, defineEventHandler } from 'h3'
import { getDatabase } from '../../../db'
import { restoreFundamentalStreak } from '../../../services/fundamental-streak'
import { requireAuthSession } from '../../../utils/auth-session'

export default defineEventHandler(async (event) => {
  const authSession = await requireAuthSession(event)
  const result = await restoreFundamentalStreak(getDatabase(), authSession.user.id)
  if (!result.restored) {
    throw createError({
      statusCode: 409,
      statusMessage: result.message,
      data: { reason: result.eligibility?.reason },
    })
  }
  return result
})
