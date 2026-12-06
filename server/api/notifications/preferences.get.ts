import { eq } from 'drizzle-orm'
import { defineEventHandler } from 'h3'
import { getDatabase } from '../../db'
import { notificationPreferences, pushSubscriptions } from '../../db/schema'
import { requireAuthSession } from '../../utils/auth-session'
import { getNotificationSystemStatus, getVapidPublicKey } from '../../services/notification-engine'

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const db = getDatabase()
  const [preferences] = await db.select().from(notificationPreferences)
    .where(eq(notificationPreferences.userId, session.user.id))
    .limit(1)
  const subscriptions = await db.select({
    subscriptionId: pushSubscriptions.subscriptionId,
    deviceName: pushSubscriptions.deviceName,
    lastUsedAt: pushSubscriptions.lastUsedAt,
  }).from(pushSubscriptions).where(eq(pushSubscriptions.userId, session.user.id))
  return {
    preferences: preferences || {
      globalEnabled: false,
      fundamentalEnabled: true,
      scheduleEnabled: true,
      firstReminderTime: '08:00',
      secondReminderTime: '18:00',
      timezone: 'Asia/Jakarta',
      activeDays: [1, 2, 3, 4, 5, 6, 7],
    },
    subscriptions,
    vapidPublicKey: getVapidPublicKey(),
    notificationsEnabled: await getNotificationSystemStatus(),
  }
})
