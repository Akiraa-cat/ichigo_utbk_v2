import { createError, defineEventHandler, getHeader } from 'h3'
import { runNotificationScheduler } from '../../services/notification-engine'

export default defineEventHandler(async (event) => {
  const secret = process.env.NOTIFICATION_CRON_SECRET?.trim() || process.env.CRON_SECRET?.trim()
  if (!secret) throw createError({ statusCode: 503, statusMessage: 'Notification scheduler secret belum dikonfigurasi.' })
  const authorization = getHeader(event, 'authorization') || ''
  const cronHeader = getHeader(event, 'x-notification-cron-secret') || ''
  if (authorization !== `Bearer ${secret}` && cronHeader !== secret) {
    throw createError({ statusCode: 401, statusMessage: 'Scheduler tidak memiliki otorisasi.' })
  }
  return runNotificationScheduler()
})
