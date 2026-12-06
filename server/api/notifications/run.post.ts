import { createError, defineEventHandler, getHeader } from 'h3'
import { runNotificationScheduler } from '../../services/notification-engine'
import { isAuthorizedNotificationSchedulerRequest } from '../../utils/notification-scheduler-auth'

export default defineEventHandler(async (event) => {
  const secret = process.env.CRON_SECRET
  if (!secret) throw createError({ statusCode: 503, statusMessage: 'Notification scheduler secret belum dikonfigurasi.' })
  if (!isAuthorizedNotificationSchedulerRequest(getHeader(event, 'authorization'), secret)) {
    throw createError({ statusCode: 401, statusMessage: 'Scheduler tidak memiliki otorisasi.' })
  }
  return runNotificationScheduler()
})
