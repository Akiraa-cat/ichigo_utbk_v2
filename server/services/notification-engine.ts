import { randomUUID } from 'node:crypto'
import { and, eq, inArray, isNull, ne, or } from 'drizzle-orm'
import * as webpush from 'web-push'
import type { PushSubscription } from 'web-push'
import { getDatabase } from '../db'
import {
  fundamentalDailyResults,
  fundamentalQuestionPackages,
  notificationJobs,
  notificationPreferences,
  pushSubscriptions,
  scheduleEntries,
  activityTypes,
  users,
} from '../db/schema'

export type NotificationType = 'fundamental_daily' | 'study_schedule' | 'test'

export interface NotificationPayload {
  notificationId: string
  type: NotificationType
  title: string
  body: string
  destinationUrl: string
  relatedEntityId: string | null
  icon: string
  badge: string
}

function localParts(timeZone: string, now = new Date()) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    weekday: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(now)
  const map = Object.fromEntries(parts.map(part => [part.type, part.value]))
  return {
    date: `${map.year || '1970'}-${map.month || '01'}-${map.day || '01'}`,
    minute: Number(map.hour || '0') * 60 + Number(map.minute || '0'),
    weekday: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(map.weekday || 'Sun'),
  }
}

export function getLocalDate(timeZone = 'Asia/Jakarta', now = new Date()) {
  return localParts(timeZone, now).date
}

function minutes(value: string) {
  const match = /^([01]\d|2[0-3]):([0-5]\d)$/.exec(value)
  return match ? Number(match[1]) * 60 + Number(match[2]) : 480
}

export function normalizeSecondTime(first: string, second: string) {
  const firstMinutes = minutes(first)
  const secondMinutes = Math.min(minutes(second), 20 * 60)
  return Math.max(firstMinutes + 1, secondMinutes)
}

function configureWebPush() {
  const publicKey = process.env.VAPID_PUBLIC_KEY?.trim()
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim()
  const subject = process.env.VAPID_SUBJECT?.trim() || 'mailto:admin@ichigo.local'
  if (!publicKey || !privateKey) {
    const error = new Error('Konfigurasi Web Push VAPID belum lengkap.')
    Object.assign(error, { statusCode: 503 })
    throw error
  }
  webpush.setVapidDetails(subject, publicKey, privateKey)
}

export function getVapidPublicKey() {
  return process.env.VAPID_PUBLIC_KEY?.trim() || null
}

export function isInternalDestination(value: string) {
  if (!value.startsWith('/')) return false
  if (value.startsWith('//')) return false
  try {
    const url = new URL(value, 'https://ichigo.local')
    return url.origin === 'https://ichigo.local'
      && url.pathname.length > 1
      && !['/api/', '/auth/'].some(prefix => url.pathname.startsWith(prefix))
  } catch {
    return false
  }
}

function timeString(value: number) {
  return `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`
}

async function deliverJob(
  db: ReturnType<typeof getDatabase>,
  job: typeof notificationJobs.$inferSelect,
) {
  if (!isInternalDestination(job.destinationUrl)) {
    await db.update(notificationJobs).set({
      deliveryStatus: 'failed',
      errorCode: 'INVALID_DESTINATION',
      lastError: 'Deep link notifikasi tidak valid.',
      updatedAt: new Date(),
    }).where(eq(notificationJobs.jobId, job.jobId))
    return
  }

  configureWebPush()
  const subscriptions = await db.select().from(pushSubscriptions)
    .where(eq(pushSubscriptions.userId, job.userId))
  if (!subscriptions.length) {
    await db.update(notificationJobs).set({
      deliveryStatus: 'skipped',
      lastError: 'Pengguna belum memiliki push subscription.',
      updatedAt: new Date(),
    }).where(eq(notificationJobs.jobId, job.jobId))
    return
  }

  const payload: NotificationPayload = {
    notificationId: job.jobId,
    type: job.notificationType as NotificationType,
    title: job.title,
    body: job.body,
    destinationUrl: job.destinationUrl,
    relatedEntityId: job.relatedEntityId,
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
  }

  let accepted = 0
  for (const subscription of subscriptions) {
    try {
      await webpush.sendNotification({
        endpoint: subscription.endpoint,
        keys: { p256dh: subscription.p256dh, auth: subscription.authKey },
      } as PushSubscription, JSON.stringify(payload))
      accepted++
      await db.update(pushSubscriptions).set({
        lastUsedAt: new Date(),
        updatedAt: new Date(),
      }).where(eq(pushSubscriptions.subscriptionId, subscription.subscriptionId))
    } catch (error) {
      const statusCode = (error as { statusCode?: number }).statusCode
      if (statusCode === 404 || statusCode === 410) {
        await db.delete(pushSubscriptions)
          .where(eq(pushSubscriptions.subscriptionId, subscription.subscriptionId))
      }
    }
  }

  await db.update(notificationJobs).set({
    deliveryStatus: accepted > 0 ? 'accepted' : 'failed',
    sentAt: accepted > 0 ? new Date() : null,
    errorCode: accepted > 0 ? null : 'NO_SUBSCRIPTION_ACCEPTED',
    lastError: accepted > 0 ? null : 'Tidak ada subscription yang menerima permintaan push.',
    updatedAt: new Date(),
  }).where(eq(notificationJobs.jobId, job.jobId))
}

async function createAndDeliver(
  db: ReturnType<typeof getDatabase>,
  userId: string,
  type: NotificationType,
  relatedEntityId: string | null,
  sequence: 1 | 2,
  scheduledFor: Date,
  title: string,
  body: string,
  destinationUrl: string,
) {
  if (!isInternalDestination(destinationUrl)) return
  const idempotencyKey = `${userId}:${type}:${relatedEntityId || 'daily'}:${sequence}:${getLocalDate('Asia/Jakarta', scheduledFor)}`
  const [job] = await db.insert(notificationJobs).values({
    jobId: randomUUID(),
    userId,
    notificationType: type,
    relatedEntityId,
    scheduledFor,
    reminderSequence: sequence,
    deliveryStatus: 'pending',
    idempotencyKey,
    title,
    body,
    destinationUrl,
    payload: {
      type,
      relatedEntityId,
      destinationUrl,
      reminderSequence: sequence,
    },
    createdAt: new Date(),
    updatedAt: new Date(),
  }).onConflictDoNothing({ target: notificationJobs.idempotencyKey }).returning()
  if (job) await deliverJob(db, job)
}

export async function runNotificationScheduler(now = new Date()) {
  const db = getDatabase()
  const preferences = await db.select().from(notificationPreferences)
    .where(eq(notificationPreferences.globalEnabled, true))
  let processed = 0

  for (const preference of preferences) {
    const timezone = preference.timezone || 'Asia/Jakarta'
    const local = localParts(timezone, now)
    const activeDays = Array.isArray(preference.activeDays)
      ? preference.activeDays.map(Number).filter(Number.isInteger)
      : [1, 2, 3, 4, 5, 6, 7]
    if (!activeDays.includes(local.weekday === 0 ? 7 : local.weekday)) continue

    const firstTime = preference.firstReminderTime.slice(0, 5)
    const secondMinutes = normalizeSecondTime(firstTime, preference.secondReminderTime.slice(0, 5))
    const secondTime = timeString(secondMinutes)

    if (preference.fundamentalEnabled) {
      const [complete] = await db.select({ resultId: fundamentalDailyResults.resultId })
        .from(fundamentalDailyResults)
        .innerJoin(fundamentalQuestionPackages, eq(fundamentalQuestionPackages.packageId, fundamentalDailyResults.packageId))
        .where(and(
          eq(fundamentalDailyResults.userId, preference.userId),
          eq(fundamentalQuestionPackages.packageDate, local.date),
          eq(fundamentalDailyResults.completionStatus, 'completed'),
        ))
        .limit(1)
      if (!complete) {
        const firstMinute = minutes(firstTime)
        const secondMinute = minutes(secondTime)
        if (local.minute >= firstMinute && local.minute < secondMinute) {
          await createAndDeliver(db, preference.userId, 'fundamental_daily', local.date, 1, now,
            'Fundamental Daily menunggumu!',
            '50 soal fundamental hari ini belum selesai. Luangkan waktu untuk berlatih dan jaga streak-mu.',
            '/fundamental')
          processed++
        } else if (local.minute >= secondMinute) {
          await createAndDeliver(db, preference.userId, 'fundamental_daily', local.date, 2, now,
            'Jangan lupa Fundamental Daily',
            'Latihanmu hari ini masih belum selesai. Selesaikan sebelum hari berganti!',
            '/fundamental')
          processed++
        }
      }
    }

    if (preference.scheduleEnabled) {
      const schedules = await db.select({
        schedule: scheduleEntries,
        activityName: activityTypes.activityName,
      }).from(scheduleEntries)
        .innerJoin(activityTypes, eq(activityTypes.activityCode, scheduleEntries.activityCode))
        .where(and(
          eq(scheduleEntries.userId, preference.userId),
          eq(scheduleEntries.scheduleDate, local.date),
          eq(scheduleEntries.status, 'scheduled'),
          or(isNull(scheduleEntries.completedAt), ne(scheduleEntries.status, 'completed')),
        ))

      for (const row of schedules) {
        const schedule = row.schedule
        const title = schedule.title?.trim() || row.activityName || schedule.activityCode
        const firstMinute = schedule.scheduledTime
          ? minutes(schedule.scheduledTime.slice(0, 5))
          : minutes(firstTime)
        const secondMinute = minutes(secondTime)
        if (local.minute >= firstMinute && local.minute < secondMinute) {
          await createAndDeliver(db, preference.userId, 'study_schedule', schedule.scheduleId, 1, now,
            `Waktunya belajar ${title}`,
            schedule.details?.trim() || `Kamu memiliki jadwal belajar ${title} hari ini. Yuk, mulai sesi belajarmu!`,
            `/agenda/session?date=${encodeURIComponent(schedule.scheduleDate)}&scheduleId=${encodeURIComponent(schedule.scheduleId)}`)
          processed++
        } else if (local.minute >= secondMinute) {
          await createAndDeliver(db, preference.userId, 'study_schedule', schedule.scheduleId, 2, now,
            'Jadwal belajarmu belum selesai',
            `Sesi belajar ${title} masih menunggu. Jangan lupa menyelesaikannya!`,
            `/agenda/session?date=${encodeURIComponent(schedule.scheduleDate)}&scheduleId=${encodeURIComponent(schedule.scheduleId)}`)
          processed++
        }
      }
    }
  }

  return { processed }
}

export async function sendTestNotification(userId: string) {
  const db = getDatabase()
  const [subscription] = await db.select().from(pushSubscriptions)
    .where(eq(pushSubscriptions.userId, userId))
    .limit(1)
  if (!subscription) {
    const error = new Error('Push subscription belum tersedia.')
    Object.assign(error, { statusCode: 409 })
    throw error
  }

  configureWebPush()
  const jobId = randomUUID()
  const payload: NotificationPayload = {
    notificationId: jobId,
    type: 'test',
    title: 'Ichigo Notification Test',
    body: 'Berhasil! Notifikasi Ichigo sudah terhubung ke perangkatmu.',
    destinationUrl: '/profile',
    relatedEntityId: null,
    icon: '/icons/icon-192.png',
    badge: '/icons/icon-192.png',
  }

  await webpush.sendNotification({
    endpoint: subscription.endpoint,
    keys: { p256dh: subscription.p256dh, auth: subscription.authKey },
  } as PushSubscription, JSON.stringify(payload))

  await db.insert(notificationJobs).values({
    jobId,
    userId,
    notificationType: 'test',
    relatedEntityId: null,
    scheduledFor: new Date(),
    sentAt: new Date(),
    reminderSequence: 1,
    deliveryStatus: 'accepted',
    idempotencyKey: `test:${userId}:${jobId}`,
    title: payload.title,
    body: payload.body,
    destinationUrl: payload.destinationUrl,
    payload,
    createdAt: new Date(),
    updatedAt: new Date(),
  })
  await db.update(pushSubscriptions).set({ lastUsedAt: new Date(), updatedAt: new Date() })
    .where(eq(pushSubscriptions.subscriptionId, subscription.subscriptionId))
  return { accepted: true, notificationId: jobId }
}
