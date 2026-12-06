import { randomUUID } from 'node:crypto'
import { and, asc, eq, gt, inArray, isNull, lt, ne, or, sql } from 'drizzle-orm'
import * as webpush from 'web-push'
import type { PushSubscription } from 'web-push'
import { getDatabase } from '../db'
import {
  fundamentalDailyResults,
  fundamentalQuestionPackages,
  notificationJobs,
  notificationPreferences,
  notificationSchedulerState,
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

export function isNotificationSystemEnabled() {
  return process.env.NOTIFICATIONS_ENABLED?.trim().toLowerCase() === 'true'
}

export function wasReminderMissedDuringPause(
  reminderDate: string,
  reminderMinute: number,
  resumedAt: Date | null,
) {
  if (!resumedAt) return false
  const resumedLocal = localParts('Asia/Jakarta', resumedAt)
  return resumedLocal.date === reminderDate && reminderMinute < resumedLocal.minute
}

export async function getNotificationSystemStatus() {
  if (!isNotificationSystemEnabled()) return false
  const db = getDatabase()
  const [state] = await db.select({
    pausedAt: notificationSchedulerState.pausedAt,
  }).from(notificationSchedulerState)
    .where(eq(notificationSchedulerState.stateKey, 'scheduler'))
  return Boolean(state && !state.pausedAt)
}

async function isNotificationDispatchAllowed(
  db: ReturnType<typeof getDatabase>,
  scheduledFor: Date,
) {
  if (!isNotificationSystemEnabled()) return false
  const [state] = await db.select({
    pausedAt: notificationSchedulerState.pausedAt,
    resumedAt: notificationSchedulerState.resumedAt,
  }).from(notificationSchedulerState)
    .where(eq(notificationSchedulerState.stateKey, 'scheduler'))
  return Boolean(
    state
    && !state.pausedAt
    && (!state.resumedAt || scheduledFor.getTime() >= state.resumedAt.getTime()),
  )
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
  return Math.min(20 * 60, Math.max(firstMinutes + 1, secondMinutes))
}

export function getDueReminderSequence(currentMinute: number, firstMinute: number, secondMinute: number): 1 | 2 | null {
  if (currentMinute < firstMinute) return null
  if (firstMinute >= secondMinute || currentMinute < secondMinute) return 1
  return 2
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

export function createNotificationIdempotencyKey(
  userId: string,
  type: NotificationType,
  relatedEntityId: string | null,
  sequence: 1 | 2,
  scheduledFor: Date,
) {
  return `${userId}:${type}:${relatedEntityId || 'daily'}:${sequence}:${getLocalDate('Asia/Jakarta', scheduledFor)}`
}

async function deliverJob(
  db: ReturnType<typeof getDatabase>,
  job: typeof notificationJobs.$inferSelect,
): Promise<'accepted' | 'failed' | 'skipped' | 'paused'> {
  if (!await isNotificationDispatchAllowed(db, job.scheduledFor)) return 'paused'
  if (!isInternalDestination(job.destinationUrl)) {
    await db.update(notificationJobs).set({
      deliveryStatus: 'failed',
      errorCode: 'INVALID_DESTINATION',
      lastError: 'Deep link notifikasi tidak valid.',
      updatedAt: new Date(),
    }).where(eq(notificationJobs.jobId, job.jobId))
    return 'failed'
  }

  const subscriptions = await db.select().from(pushSubscriptions)
    .where(eq(pushSubscriptions.userId, job.userId))
  if (!subscriptions.length) {
    await db.update(notificationJobs).set({
      deliveryStatus: 'failed',
      errorCode: 'NO_PUSH_SUBSCRIPTIONS',
      lastError: 'Pengguna belum memiliki push subscription.',
      updatedAt: new Date(),
    }).where(eq(notificationJobs.jobId, job.jobId))
    return 'failed'
  }

  try {
    configureWebPush()
  } catch {
    await db.update(notificationJobs).set({
      deliveryStatus: 'failed',
      errorCode: 'VAPID_CONFIGURATION_ERROR',
      lastError: 'Konfigurasi Web Push belum lengkap.',
      updatedAt: new Date(),
    }).where(eq(notificationJobs.jobId, job.jobId))
    return 'failed'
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
  let failedResults: Array<{ statusCode: number | null }> = []
  let invalid = 0
  for (const subscription of subscriptions) {
    if (!await isNotificationDispatchAllowed(db, job.scheduledFor)) {
      if (accepted === 0) return 'paused'
      break
    }
    try {
      await webpush.sendNotification({
        endpoint: subscription.endpoint,
        keys: { p256dh: subscription.p256dh, auth: subscription.authKey },
      } as PushSubscription, JSON.stringify(payload), { TTL: 60, timeout: 2_000 })
    } catch (error) {
      const statusCode = (error as { statusCode?: number }).statusCode
      if (statusCode === 404 || statusCode === 410) {
        await db.delete(pushSubscriptions)
          .where(eq(pushSubscriptions.subscriptionId, subscription.subscriptionId))
        invalid++
        continue
      }
      failedResults.push({ statusCode: typeof statusCode === 'number' ? statusCode : null })
      continue
    }
    await db.update(pushSubscriptions).set({
      lastUsedAt: new Date(),
      updatedAt: new Date(),
    }).where(eq(pushSubscriptions.subscriptionId, subscription.subscriptionId))
    accepted++
  }
  const firstProviderStatus = failedResults.find(result => result.statusCode)?.statusCode

  const deliveryStatus = accepted > 0 ? 'accepted' : 'failed'
  const errorCode = accepted > 0
    ? null
    : invalid === subscriptions.length
      ? 'NO_VALID_SUBSCRIPTIONS'
      : firstProviderStatus ? `PUSH_HTTP_${firstProviderStatus}` : 'PUSH_DELIVERY_FAILED'
  await db.update(notificationJobs).set({
    deliveryStatus,
    sentAt: accepted > 0 ? new Date() : null,
    errorCode,
    lastError: accepted > 0
      ? null
      : invalid === subscriptions.length
        ? 'Semua push subscription sudah tidak valid.'
        : failedResults.length > 0
          ? firstProviderStatus
            ? `Push provider mengembalikan HTTP ${firstProviderStatus}. Akan dicoba kembali.`
            : 'Push provider gagal dijangkau. Akan dicoba kembali.'
          : 'Tidak ada push subscription yang menerima permintaan.',
    updatedAt: new Date(),
  }).where(eq(notificationJobs.jobId, job.jobId))
  return deliveryStatus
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
  now: Date,
): Promise<'accepted' | 'failed' | 'skipped' | 'duplicate' | 'deferred' | 'paused'> {
  if (!await isNotificationDispatchAllowed(db, scheduledFor)) return 'paused'
  if (!isInternalDestination(destinationUrl)) return 'skipped'
  const idempotencyKey = createNotificationIdempotencyKey(userId, type, relatedEntityId, sequence, scheduledFor)
  const [inserted] = await db.insert(notificationJobs).values({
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
    createdAt: now,
    updatedAt: now,
  }).onConflictDoNothing({ target: notificationJobs.idempotencyKey }).returning()

  if (inserted) return deliverJob(db, inserted)

  const retryBefore = new Date(now.getTime() - 60_000)
  const retryJob = await db.transaction(async (tx) => {
    const [claimed] = await tx.update(notificationJobs).set({
      deliveryStatus: 'pending',
      errorCode: null,
      lastError: null,
      updatedAt: now,
    }).where(and(
      eq(notificationJobs.idempotencyKey, idempotencyKey),
      inArray(notificationJobs.deliveryStatus, ['failed', 'pending']),
      lt(notificationJobs.updatedAt, retryBefore),
    )).returning()
    return claimed
  })
  if (retryJob) return deliverJob(db, retryJob)
  return 'duplicate'
}

export async function runNotificationScheduler(now = new Date()) {
  const db = getDatabase()
  if (!isNotificationSystemEnabled()) {
    await db.update(notificationSchedulerState).set({
      pausedAt: sql`coalesce(${notificationSchedulerState.pausedAt}, ${now})`,
      updatedAt: now,
    }).where(eq(notificationSchedulerState.stateKey, 'scheduler'))
    return {
      paused: true,
      complete: false,
      evaluated: 0,
      attempted: 0,
      providerAccepted: 0,
      failed: 0,
      skipped: 0,
      duplicateOrDeferred: 0,
    }
  }

  const leaseToken = randomUUID()
  const lease = await db.transaction(async (tx) => {
    const [claimed] = await tx.update(notificationSchedulerState).set({
      leaseToken,
      leaseExpiresAt: new Date(now.getTime() + 25_000),
      pausedAt: null,
      resumedAt: sql`case
        when ${notificationSchedulerState.pausedAt} is not null then ${now}
        else ${notificationSchedulerState.resumedAt}
      end`,
      updatedAt: now,
    }).where(and(
      eq(notificationSchedulerState.stateKey, 'scheduler'),
      or(isNull(notificationSchedulerState.leaseExpiresAt), lt(notificationSchedulerState.leaseExpiresAt, now)),
    )).returning()
    return claimed
  })
  if (!lease) {
    return {
      complete: false,
      busy: true,
      evaluated: 0,
      attempted: 0,
      providerAccepted: 0,
      failed: 0,
      skipped: 0,
      duplicateOrDeferred: 0,
      note: 'Scheduler lain sedang memproses batch. Tidak ada pengiriman yang dimulai oleh pemanggilan ini.',
    }
  }

  const summary = {
    evaluated: 0,
    attempted: 0,
    providerAccepted: 0,
    failed: 0,
    skipped: 0,
    duplicateOrDeferred: 0,
    batchLimitReached: false,
    paused: false,
  }
  const batchSize = 40
  const preferenceBatchSize = 50
  const deadline = Date.now() + 7_000
  const reachedBatchLimit = () => summary.attempted >= batchSize || Date.now() >= deadline
  const record = (result: Awaited<ReturnType<typeof createAndDeliver>>) => {
    if (result === 'accepted') summary.providerAccepted++
    else if (result === 'failed') summary.failed++
    else if (result === 'skipped') summary.skipped++
    else if (result === 'paused') summary.paused = true
    else summary.duplicateOrDeferred++
    summary.evaluated++
    if (result !== 'duplicate' && result !== 'deferred' && result !== 'paused') summary.attempted++
  }

  let nextCursor = lease.cursorUserId
  try {
    let preferenceQuery = db.select().from(notificationPreferences)
      .where(lease.cursorUserId
        ? and(
            eq(notificationPreferences.globalEnabled, true),
            gt(notificationPreferences.userId, lease.cursorUserId),
          )
        : eq(notificationPreferences.globalEnabled, true))
      .orderBy(asc(notificationPreferences.userId))
      .limit(preferenceBatchSize + 1)
    let preferenceRows = await preferenceQuery
    if (!preferenceRows.length && lease.cursorUserId) {
      nextCursor = null
      preferenceQuery = db.select().from(notificationPreferences)
        .where(eq(notificationPreferences.globalEnabled, true))
        .orderBy(asc(notificationPreferences.userId))
        .limit(preferenceBatchSize + 1)
      preferenceRows = await preferenceQuery
    }
    const hasLaterPreferences = preferenceRows.length > preferenceBatchSize
    const preferences = preferenceRows.slice(0, preferenceBatchSize)
    let lastCompletedUserId = nextCursor
    let stoppedMidUser = false
    for (const preference of preferences) {
      if (!await isNotificationDispatchAllowed(db, now)) {
        summary.paused = true
        stoppedMidUser = true
        break
      }
      if (reachedBatchLimit()) {
        summary.batchLimitReached = true
        break
      }
      const local = localParts('Asia/Jakarta', now)
      const activeDays = Array.isArray(preference.activeDays)
        ? preference.activeDays.map(Number).filter(Number.isInteger)
        : [1, 2, 3, 4, 5, 6, 7]
      if (!activeDays.includes(local.weekday === 0 ? 7 : local.weekday)) {
        lastCompletedUserId = preference.userId
        continue
      }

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
          let sequence = getDueReminderSequence(local.minute, firstMinute, secondMinute)
          if ((sequence === 1 && wasReminderMissedDuringPause(local.date, firstMinute, lease.resumedAt)) ||
            (sequence === 2 && wasReminderMissedDuringPause(local.date, secondMinute, lease.resumedAt))) {
            sequence = null
          }
          if (sequence === 1) {
            const result = await createAndDeliver(db, preference.userId, 'fundamental_daily', local.date, 1, now,
              'Fundamental Daily menunggumu!',
              '50 soal fundamental hari ini belum selesai. Luangkan waktu untuk berlatih dan jaga streak-mu.',
              '/fundamental', now)
            record(result)
          } else if (sequence === 2) {
            const result = await createAndDeliver(db, preference.userId, 'fundamental_daily', local.date, 2, now,
              'Jangan lupa Fundamental Daily',
              'Latihanmu hari ini masih belum selesai. Selesaikan sebelum hari berganti!',
              '/fundamental', now)
            record(result)
          }
        }
      }

      if (summary.paused) {
        stoppedMidUser = true
        break
      }

      if (preference.scheduleEnabled && reachedBatchLimit()) {
        summary.batchLimitReached = true
        stoppedMidUser = true
        break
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
          if (summary.paused) {
            stoppedMidUser = true
            break
          }
          if (reachedBatchLimit()) {
            summary.batchLimitReached = true
            stoppedMidUser = true
            break
          }
          const schedule = row.schedule
          const title = schedule.title?.trim() || row.activityName || schedule.activityCode
          const firstMinute = schedule.scheduledTime
            ? minutes(schedule.scheduledTime.slice(0, 5))
            : minutes(firstTime)
          const secondMinute = minutes(secondTime)
          let sequence = getDueReminderSequence(local.minute, firstMinute, secondMinute)
          if ((sequence === 1 && wasReminderMissedDuringPause(local.date, firstMinute, lease.resumedAt)) ||
            (sequence === 2 && wasReminderMissedDuringPause(local.date, secondMinute, lease.resumedAt))) {
            sequence = null
          }
          if (sequence === 1) {
            const result = await createAndDeliver(db, preference.userId, 'study_schedule', schedule.scheduleId, 1, now,
              `Waktunya belajar ${title}`,
              schedule.details?.trim() || `Kamu memiliki jadwal belajar ${title} hari ini. Yuk, mulai sesi belajarmu!`,
              `/agenda/session?date=${encodeURIComponent(schedule.scheduleDate)}&scheduleId=${encodeURIComponent(schedule.scheduleId)}`,
              now)
            record(result)
          } else if (sequence === 2) {
            const result = await createAndDeliver(db, preference.userId, 'study_schedule', schedule.scheduleId, 2, now,
              'Jadwal belajarmu belum selesai',
              `Sesi belajar ${title} masih menunggu. Jangan lupa menyelesaikannya!`,
              `/agenda/session?date=${encodeURIComponent(schedule.scheduleDate)}&scheduleId=${encodeURIComponent(schedule.scheduleId)}`,
              now)
            record(result)
          }
        }
      }
      if (summary.batchLimitReached) {
        stoppedMidUser = true
        break
      }
      if (summary.paused) {
        stoppedMidUser = true
        break
      }
      lastCompletedUserId = preference.userId
    }

    if (summary.batchLimitReached) {
      nextCursor = lastCompletedUserId
    } else if (hasLaterPreferences) {
      nextCursor = lastCompletedUserId
    } else if (!stoppedMidUser) {
      nextCursor = null
    }

    return {
      ...summary,
      complete: !summary.paused && !summary.batchLimitReached && !hasLaterPreferences,
      note: 'providerAccepted menghitung permintaan yang diterima Web Push provider, bukan konfirmasi notifikasi tampil di perangkat.',
    }
  } finally {
    await db.update(notificationSchedulerState).set({
      cursorUserId: nextCursor,
      leaseToken: null,
      leaseExpiresAt: null,
      updatedAt: new Date(),
    }).where(and(
      eq(notificationSchedulerState.stateKey, 'scheduler'),
      eq(notificationSchedulerState.leaseToken, leaseToken),
    ))
  }
}

export async function sendTestNotification(userId: string) {
  if (!await getNotificationSystemStatus()) {
    const error = new Error('Notifikasi Ichigo sedang dijeda sementara.')
    Object.assign(error, { statusCode: 503 })
    throw error
  }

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

  if (!await isNotificationDispatchAllowed(db, new Date())) {
    const error = new Error('Notifikasi Ichigo sedang dijeda sementara.')
    Object.assign(error, { statusCode: 503 })
    throw error
  }
  await webpush.sendNotification({
    endpoint: subscription.endpoint,
    keys: { p256dh: subscription.p256dh, auth: subscription.authKey },
  } as PushSubscription, JSON.stringify(payload), { TTL: 60, timeout: 2_000 })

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
