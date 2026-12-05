import { useApp } from '~/composables/useApp'
import { usePwaInstall } from '~/composables/usePwaInstall'
import { useAuthSession } from '~/composables/useAuthSession'

export default defineNuxtPlugin(() => {
  const { initialized, loadData, resetData } = useApp()
  const { session, status } = useAuthSession()
  const route = useRoute()
  const splashVisible = useState('ichigo-startup-splash', () => true)
  const { initializeInstallDetection, activateInstallUI } = usePwaInstall()

  initializeInstallDetection()

  if (!import.meta.dev && 'serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js', { scope: '/' }).catch((error) => {
      console.error('PWA service worker registration failed.', error)
    })
  }

  const requiresAppData = (path) =>
    !['/login', '/register', '/onboarding', '/change-password', '/profile', '/whiteboard'].includes(path) &&
    !path.startsWith('/vocabularies')

  watch(
    [status, () => session.value?.user?.id, () => route.path],
    ([currentStatus, userId], [previousStatus, previousUserId] = []) => {
      if (previousUserId && previousUserId !== userId) resetData()
      if (currentStatus === 'unauthenticated' && previousStatus !== 'unauthenticated') resetData()
      if (currentStatus === 'authenticated' && userId && requiresAppData(route.path) && !initialized.value) {
        void loadData()
      }
    },
    { immediate: true, flush: 'post' },
  )

  onNuxtReady(() => {
    activateInstallUI()
    const startedAt = Date.now()
    const maxSplashTimer = window.setTimeout(() => {
      splashVisible.value = false
    }, 5000)

    void (async () => {
      const remainingSplashTime = Math.max(0, 2000 - (Date.now() - startedAt))
      if (remainingSplashTime > 0) {
        await new Promise((resolve) => window.setTimeout(resolve, remainingSplashTime))
      }
      window.clearTimeout(maxSplashTimer)
      splashVisible.value = false
    })()
  })
})
