import { and, desc, eq, gte } from 'drizzle-orm'
import { createError, defineEventHandler } from 'h3'
import { getDatabase } from '../../db'
import { notificationJobs } from '../../db/schema'
import { requireAuthSession } from '../../utils/auth-session'
import { getNotificationSystemStatus, sendTestNotification } from '../../services/notification-engine'

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  if (!await getNotificationSystemStatus()) {
    throw createError({ statusCode: 503, statusMessage: 'Notifikasi Ichigo sedang dijeda sementara.' })
  }
  const db = getDatabase()
  const recent = await db.select({ sentAt: notificationJobs.sentAt })
    .from(notificationJobs)
    .where(and(
      eq(notificationJobs.userId, session.user.id),
      eq(notificationJobs.notificationType, 'test'),
      gte(notificationJobs.createdAt, new Date(Date.now() - 60_000)),
    ))
    .orderBy(desc(notificationJobs.createdAt))
  if (recent.length >= 3) {
    throw createError({ statusCode: 429, statusMessage: 'Tunggu sebentar sebelum mengirim uji notifikasi lagi.' })
  }
  return sendTestNotification(session.user.id)
})
