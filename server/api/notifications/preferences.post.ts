import { eq } from 'drizzle-orm'
import { createError, defineEventHandler, readBody } from 'h3'
import { getDatabase } from '../../db'
import { notificationPreferences } from '../../db/schema'
import { requireAuthSession } from '../../utils/auth-session'

function timeValue(value: unknown, fallback: string) {
  if (value === undefined) return fallback
  if (typeof value !== 'string' || !/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) {
    throw createError({ statusCode: 400, statusMessage: 'Format waktu pengingat harus HH:mm.' })
  }
  return value
}

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const body = await readBody<Record<string, unknown>>(event)
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw createError({ statusCode: 400, statusMessage: 'Pengaturan notifikasi tidak valid.' })
  }
  const first = timeValue(body.firstReminderTime, '08:00')
  let second = timeValue(body.secondReminderTime, '18:00')
  const firstParts = first.split(':').map(Number)
  const secondParts = second.split(':').map(Number)
  const firstHour = firstParts[0] || 0
  const firstMinute = firstParts[1] || 0
  const secondHour = secondParts[0] || 0
  const secondMinute = secondParts[1] || 0
  if (secondHour * 60 + secondMinute <= firstHour * 60 + firstMinute) {
    throw createError({ statusCode: 400, statusMessage: 'Pengingat kedua harus lebih lambat daripada pengingat pertama.' })
  }
  if (secondHour * 60 + secondMinute > 20 * 60) second = '20:00'
  const timezone = typeof body.timezone === 'string' ? body.timezone.trim() : 'Asia/Jakarta'
  if (!timezone) throw createError({ statusCode: 400, statusMessage: 'Zona waktu tidak valid.' })
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone }).format(new Date())
  } catch {
    throw createError({ statusCode: 400, statusMessage: 'Zona waktu tidak didukung.' })
  }
  const activeDays = Array.isArray(body.activeDays)
    ? [...new Set(body.activeDays.filter((value): value is number => Number.isInteger(value) && value >= 1 && value <= 7))]
    : [1, 2, 3, 4, 5, 6, 7]
  if (!activeDays.length) throw createError({ statusCode: 400, statusMessage: 'Pilih minimal satu hari aktif.' })
  const db = getDatabase()
  const values = {
    globalEnabled: typeof body.globalEnabled === 'boolean' ? body.globalEnabled : false,
    fundamentalEnabled: typeof body.fundamentalEnabled === 'boolean' ? body.fundamentalEnabled : true,
    scheduleEnabled: typeof body.scheduleEnabled === 'boolean' ? body.scheduleEnabled : true,
    firstReminderTime: first,
    secondReminderTime: second,
    timezone,
    activeDays,
    updatedAt: new Date(),
  }
  const [saved] = await db.insert(notificationPreferences).values({
    userId: session.user.id,
    ...values,
  }).onConflictDoUpdate({
    target: notificationPreferences.userId,
    set: values,
  }).returning()
  if (!saved) throw createError({ statusCode: 500, statusMessage: 'Pengaturan notifikasi gagal disimpan.' })
  return saved
})
