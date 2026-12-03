import { createError, defineEventHandler, readBody } from 'h3'
import { auth } from '../../auth'
import { deleteAccountData } from '../../services/account-deletion'

export default defineEventHandler(async (event) => {
  const headers = new Headers()
  for (const [key, value] of Object.entries(event.node.req.headers)) {
    if (typeof value === 'string') headers.set(key, value)
  }
  const session = await auth.api.getSession({ headers })
  if (!session) throw createError({ statusCode: 401, statusMessage: 'Sesi belum login.' })

  const body = await readBody<{ confirmation?: unknown }>(event)
  if (body?.confirmation !== 'DELETE') {
    throw createError({ statusCode: 400, statusMessage: 'Ketik DELETE untuk mengonfirmasi penghapusan akun.' })
  }

  await deleteAccountData(session.user.id)

  return { success: true }
})
