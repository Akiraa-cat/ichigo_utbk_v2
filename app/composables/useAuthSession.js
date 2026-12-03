const sessionRequests = new WeakMap()

/**
 * @typedef {{
 *   user: {
 *     id: string
 *     name: string
 *     email: string
 *     username?: string | null
 *     onboardingCompleted: boolean
 *     mustChangePassword: boolean
 *   }
 * }} AuthSession
 */

export function useAuthSession() {
  const nuxtApp = useNuxtApp()
  /** @type {import('vue').Ref<AuthSession | null>} */
  const session = useState('ichigo-auth-session', () => null)
  /** @type {import('vue').Ref<'unknown' | 'loading' | 'authenticated' | 'unauthenticated'>} */
  const status = useState('ichigo-auth-status', () => 'unknown')
  const revision = useState('ichigo-auth-revision', () => 0)

  async function refreshSession(force = false) {
    if (!force && status.value === 'authenticated' && session.value?.user) return session.value
    if (!force && status.value === 'unauthenticated') return null

    const pending = sessionRequests.get(nuxtApp)
    if (pending && !force) return pending

    if (force) revision.value++
    const requestRevision = revision.value
    if (!session.value) status.value = 'loading'

    let request
    request = (async () => {
      try {
        const fetcher = import.meta.server ? useRequestFetch() : $fetch
        const result = await fetcher('/api/auth/session')
        if (requestRevision !== revision.value) return session.value
        session.value = result?.user ? result : null
        status.value = session.value ? 'authenticated' : 'unauthenticated'
        return session.value
      } catch (error) {
        if (requestRevision !== revision.value) return session.value
        const statusCode = Number(error?.statusCode || error?.status || error?.response?.status)
        if (statusCode === 401) {
          session.value = null
          status.value = 'unauthenticated'
          return null
        }
        status.value = session.value ? 'authenticated' : 'unknown'
        throw error
      } finally {
        if (sessionRequests.get(nuxtApp) === request) sessionRequests.delete(nuxtApp)
      }
    })()
    sessionRequests.set(nuxtApp, request)
    return request
  }

  function clearSession() {
    revision.value++
    session.value = null
    status.value = 'unauthenticated'
    sessionRequests.delete(nuxtApp)
  }

  return { session, status, refreshSession, clearSession }
}
