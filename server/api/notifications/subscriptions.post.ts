import { randomUUID } from 'node:crypto'
import { eq } from 'drizzle-orm'
import { createError, defineEventHandler, readBody } from 'h3'
import { getDatabase } from '../../db'
import { pushSubscriptions } from '../../db/schema'
import { requireAuthSession } from '../../utils/auth-session'

export default defineEventHandler(async (event) => {
  const session = await requireAuthSession(event)
  const body = await readBody<Record<string, unknown>>(event)
  const subscription = body?.subscription as Record<string, unknown> | undefined
  if (!subscription || typeof subscription.endpoint !== 'string'
    || !subscription.endpoint.startsWith('https://')) {
    throw createError({ statusCode: 400, statusMessage: 'Push subscription tidak valid.' })
  }
  const keys = subscription.keys as Record<string, unknown> | undefined
  if (!keys || typeof keys.p256dh !== 'string' || typeof keys.auth !== 'string') {
    throw createError({ statusCode: 400, statusMessage: 'Key push subscription tidak lengkap.' })
  }
  const db = getDatabase()
  const now = new Date()
  const [saved] = await db.insert(pushSubscriptions).values({
    subscriptionId: randomUUID(),
    userId: session.user.id,
    endpoint: subscription.endpoint,
    p256dh: keys.p256dh,
    authKey: keys.auth,
    userAgent: typeof body.userAgent === 'string' ? body.userAgent.slice(0, 500) : null,
    deviceName: typeof body.deviceName === 'string' ? body.deviceName.slice(0, 120) : null,
    lastUsedAt: now,
    createdAt: now,
    updatedAt: now,
  }).onConflictDoUpdate({
    target: pushSubscriptions.endpoint,
    set: {
      userId: session.user.id,
      p256dh: keys.p256dh,
      authKey: keys.auth,
      userAgent: typeof body.userAgent === 'string' ? body.userAgent.slice(0, 500) : null,
      deviceName: typeof body.deviceName === 'string' ? body.deviceName.slice(0, 120) : null,
      lastUsedAt: now,
      updatedAt: now,
    },
  }).returning()
  if (!saved) throw createError({ statusCode: 500, statusMessage: 'Subscription gagal disimpan.' })
  return { subscriptionId: saved.subscriptionId }
})
