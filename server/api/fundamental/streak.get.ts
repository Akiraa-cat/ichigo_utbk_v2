import { createError, defineEventHandler, getQuery } from 'h3'
import { getDatabase } from '../../db'
import { getFundamentalStreakSnapshot } from '../../services/fundamental-streak'
import { getJakartaDate } from '../../utils/fundamental-daily'
import { requireAuthSession } from '../../utils/auth-session'

export default defineEventHandler(async (event) => {
  const authSession = await requireAuthSession(event)
  const query = getQuery(event)
  const month = typeof query.month === 'string' ? query.month : getJakartaDate().slice(0, 7)
  if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(month)) {
    throw createError({ statusCode: 400, statusMessage: 'Bulan kalender streak tidak valid.' })
  }
  return getFundamentalStreakSnapshot(getDatabase(), authSession.user.id, month)
})
