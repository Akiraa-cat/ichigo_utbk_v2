import { ref } from 'vue'

declare global {
  interface ScreenOrientation {
    lock(orientation: 'landscape' | 'portrait'): Promise<void>
  }
}

export function useLandscapeOrientation() {
  const message = ref('')
  const isLocked = ref(false)
  let ownsFullscreen = false

  async function lockLandscape(requestFullscreen = false): Promise<boolean> {
    if (!import.meta.client) return false
    const orientation = window.screen.orientation
    if (!orientation || typeof orientation.lock !== 'function') {
      message.value = 'Browser ini tidak mendukung rotasi otomatis. Putar perangkat secara manual.'
      return false
    }

    message.value = ''
    try {
      if (requestFullscreen && !document.fullscreenElement) {
        await document.documentElement.requestFullscreen()
        ownsFullscreen = true
      }
      await orientation.lock('landscape')
      isLocked.value = true
      return true
    } catch {
      if (ownsFullscreen && document.fullscreenElement) {
        try {
          await document.exitFullscreen()
        } catch {
          message.value = 'Fullscreen tidak dapat ditutup. Keluar dari fullscreen secara manual.'
        }
        ownsFullscreen = false
      }
      isLocked.value = false
      if (!message.value) {
        message.value = 'Rotasi otomatis diblokir. Tekan tombol landscape lagi dan pastikan rotasi perangkat aktif.'
      }
      return false
    }
  }

  async function restorePortrait(): Promise<void> {
    if (!import.meta.client) return
    const orientation = window.screen.orientation
    isLocked.value = false
    if (ownsFullscreen && document.fullscreenElement) {
      try {
        await orientation?.lock('portrait')
      } catch {
        orientation?.unlock()
      }
      try {
        await document.exitFullscreen()
        ownsFullscreen = false
      } catch {
        message.value = 'Fullscreen tidak dapat ditutup. Keluar dari fullscreen secara manual.'
      }
    } else {
      orientation?.unlock()
      ownsFullscreen = false
    }
  }

  return { message, isLocked, lockLandscape, restorePortrait }
}
