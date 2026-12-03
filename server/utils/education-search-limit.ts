import { createError } from 'h3'

const WINDOW_MS = 60_000
const MAX_REQUESTS = 60
const MAX_TRACKED_USERS = 5_000
const requestWindows = new Map<string, { startedAt: number; count: number }>()

export function enforceEducationSearchLimit(userId: string) {
  const now = Date.now()
  let window = requestWindows.get(userId)
  if (!window || now - window.startedAt >= WINDOW_MS) {
    window = { startedAt: now, count: 0 }
    requestWindows.set(userId, window)
  }
  if (window.count >= MAX_REQUESTS) {
    throw createError({ statusCode: 429, statusMessage: 'Batas pencarian tercapai. Coba lagi sebentar.' })
  }
  window.count++

  if (requestWindows.size > MAX_TRACKED_USERS) {
    for (const [key, value] of requestWindows) {
      if (now - value.startedAt >= WINDOW_MS) requestWindows.delete(key)
    }
    while (requestWindows.size > MAX_TRACKED_USERS) {
      const oldest = requestWindows.keys().next().value
      if (!oldest) break
      requestWindows.delete(oldest)
    }
  }
}

export function parseEducationSearchQuery(value: unknown) {
  const query = typeof value === 'string' ? value.trim() : ''
  if (query.length < 2 || query.length > 100) {
    throw createError({ statusCode: 400, statusMessage: 'Masukkan pencarian 2 sampai 100 karakter.' })
  }
  return query.replace(/[\\%_]/g, '\\$&').toLocaleLowerCase('id-ID')
}
