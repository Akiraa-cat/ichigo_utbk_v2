import { createError, defineEventHandler, getRequestURL, readRawBody } from 'h3'
import { auth } from '../../auth'
import { redactSessionTokens } from '../../utils/auth-response'
import { getFreshAuthSession } from '../../utils/auth-session'

export default defineEventHandler(async (event) => {
  const url = getRequestURL(event)
  const method = event.method
  const headers = new Headers()
  for (const [key, value] of Object.entries(event.node.req.headers)) {
    if (typeof value === 'string') headers.set(key, value)
    else if (Array.isArray(value)) headers.set(key, value.join(', '))
  }
  const anonymousAuthPaths = [
    '/api/auth/sign-in/email',
    '/api/auth/sign-in/username',
    '/api/auth/sign-up/email',
    '/api/auth/get-session',
    '/api/auth/sign-out',
  ]
  if (url.pathname === '/api/auth/change-password') {
    throw createError({ statusCode: 404, statusMessage: 'Gunakan endpoint pergantian password akun.' })
  }
  if (!anonymousAuthPaths.includes(url.pathname)) {
    const session = await getFreshAuthSession(event)
    if (!session) throw createError({ statusCode: 401, statusMessage: 'Sesi belum login.' })
    const user = session.user as typeof session.user & { mustChangePassword?: boolean }
    if (user.mustChangePassword && !url.pathname.endsWith('/change-password')) {
      throw createError({ statusCode: 403, statusMessage: 'Ganti password sebelum melanjutkan.' })
    }
  }
  const body = ['GET', 'HEAD'].includes(method) ? undefined : await readRawBody(event)
  const request = new Request(url, { method, headers, body })
  const response = await auth.handler(request)
  return redactSessionTokens(response, url.pathname)
})
