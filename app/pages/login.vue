<script setup>
import { ref } from 'vue'
import { Eye, EyeOff, LoaderCircle } from '@lucide/vue'
import { useAuthSession } from '~/composables/useAuthSession'

definePageMeta({ layout: false })
const identifier = ref('')
const password = ref('')
const showPassword = ref(false)
const loading = ref(false)
const errorMessage = ref('')
const { refreshSession } = useAuthSession()
const route = useRoute()

async function submit() {
  if (loading.value) return
  loading.value = true
  errorMessage.value = ''
  try {
    const payload = identifier.value.includes('@')
      ? { email: identifier.value.trim(), password: password.value }
      : { username: identifier.value.trim(), password: password.value }
    const path = identifier.value.includes('@') ? '/api/auth/sign-in/email' : '/api/auth/sign-in/username'
    await $fetch(path, { method: 'POST', body: payload })
    const activeSession = await refreshSession(true)
    if (!activeSession?.user) throw new Error('Session was not established after login.')
    if (activeSession.user.mustChangePassword) return navigateTo('/change-password')
    const requested = typeof route.query.returnTo === 'string' ? route.query.returnTo : ''
    const safeReturnTo = requested.startsWith('/') && !requested.startsWith('//') && !requested.startsWith('/api/')
      ? requested
      : '/'
    await navigateTo(activeSession.user.onboardingCompleted ? safeReturnTo : '/onboarding')
  } catch (error) {
    const status = error?.statusCode ?? error?.response?.status
    if (status === 400 || status === 401) {
      errorMessage.value = 'Username/email atau password tidak valid.'
    } else if (status === 429) {
      errorMessage.value = 'Terlalu banyak percobaan masuk. Coba lagi beberapa saat.'
    } else {
      errorMessage.value = 'Terjadi gangguan saat menghubungi server. Coba lagi beberapa saat.'
    }
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <main class="min-h-screen bg-paper px-4 py-8 flex items-center justify-center">
    <div class="w-full max-w-md border-2 border-ink bg-surface p-5 manga-shadow">
      <p class="text-xs uppercase font-bold text-primary">Ichigo UTBK</p>
      <h1 class="font-bebas text-4xl mt-1">MASUK</h1>
      <form class="mt-5 flex flex-col gap-4" @submit.prevent="submit">
        <label class="text-xs font-bold uppercase">Username atau Email
          <input v-model.trim="identifier" autocomplete="username" required class="mt-1 w-full border border-ink/30 rounded-lg px-3 py-3 bg-surface-container" />
        </label>
        <label class="text-xs font-bold uppercase">Password
          <span class="mt-1 relative block">
            <input v-model="password" :type="showPassword ? 'text' : 'password'" autocomplete="current-password" required minlength="10" class="w-full border border-ink/30 rounded-lg px-3 py-3 pr-12 bg-surface-container" />
            <button type="button" class="absolute right-3 top-3" :aria-label="showPassword ? 'Sembunyikan password' : 'Tampilkan password'" @click="showPassword = !showPassword">
              <EyeOff v-if="showPassword" class="w-5 h-5" /><Eye v-else class="w-5 h-5" />
            </button>
          </span>
        </label>
        <p v-if="errorMessage" role="alert" class="text-sm text-primary">{{ errorMessage }}</p>
        <button type="submit" :disabled="loading" class="py-3 rounded-lg border-2 border-ink bg-primary text-on-primary font-bold disabled:opacity-60">
          <LoaderCircle v-if="loading" class="w-5 h-5 inline animate-spin" /> {{ loading ? 'MEMASUK...' : 'MASUK' }}
        </button>
      </form>
      <NuxtLink to="/register" class="block mt-4 text-sm font-bold underline">Belum punya akun? Daftar</NuxtLink>
    </div>
  </main>
</template>
