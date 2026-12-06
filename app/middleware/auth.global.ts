import { useAuthSession } from '~/composables/useAuthSession'

export default defineNuxtRouteMiddleware(async (to) => {
  if (to.path === '/vocabularies' || to.path.startsWith('/vocabularies/')) return
  const isAuthPage = to.path === '/login' || to.path === '/register'
  const { session, status, refreshSession } = useAuthSession()
  try {
    if (status.value === 'unknown' || status.value === 'loading') {
      await refreshSession()
    }
  } catch {
    if (!isAuthPage) {
      throw createError({ statusCode: 503, statusMessage: 'Sesi tidak dapat diverifikasi. Coba lagi.' })
    }
  }

  const user = status.value === 'authenticated' ? session.value?.user : null
  if (!user) {
    if (isAuthPage) return undefined
    return navigateTo({ path: '/login', query: { returnTo: to.fullPath } })
  }
  if (isAuthPage) {
    if (user.mustChangePassword) return navigateTo('/change-password')
    return navigateTo(user.onboardingCompleted ? '/' : '/onboarding')
  }
  if (user.mustChangePassword && to.path !== '/change-password') return navigateTo('/change-password')
  if (!user.mustChangePassword && to.path === '/change-password') {
    return navigateTo(user.onboardingCompleted ? '/' : '/onboarding')
  }
  if (!user.onboardingCompleted && to.path !== '/onboarding') return navigateTo('/onboarding')
  if (user.onboardingCompleted && to.path === '/onboarding') return navigateTo('/')
})
