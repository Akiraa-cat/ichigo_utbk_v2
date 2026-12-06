import { runMiniExamPublisher } from './mini-exam-publisher'
import { runNotificationScheduler } from './notification-engine'

export async function runApplicationScheduler(now = new Date()) {
  const [notifications, miniExam] = await Promise.all([
    runNotificationScheduler(now),
    runMiniExamPublisher(now),
  ])
  return { ...notifications, miniExam }
}
