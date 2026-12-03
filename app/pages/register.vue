<script setup>
import { ref } from 'vue'
import { Eye, EyeOff, LoaderCircle } from '@lucide/vue'
import { useAuthSession } from '~/composables/useAuthSession'

definePageMeta({ layout: false })
const form = ref({ username: '', email: '', password: '', confirmPassword: '' })
const showPassword = ref(false)
const showConfirm = ref(false)
const loading = ref(false)
const errorMessage = ref('')
const { refreshSession } = useAuthSession()

async function submit() {
  if (loading.value) return
  if (form.value.password !== form.value.confirmPassword) {
    errorMessage.value = 'Password dan konfirmasi password tidak cocok.'
    return
  }
  if (form.value.password.length < 10) {
    errorMessage.value = 'Password minimal 10 karakter.'
    return
  }
  loading.value = true
  errorMessage.value = ''
  try {
    await $fetch('/api/auth/sign-up/email', {
      method: 'POST',
      body: { name: form.value.username, email: form.value.email, password: form.value.password, username: form.value.username },
    })
    const activeSession = await refreshSession(true)
    if (!activeSession?.user) throw new Error('Session was not established after registration.')
    await navigateTo('/onboarding')
  } catch (error) {
    errorMessage.value = error?.data?.message || 'Registrasi gagal. Periksa data yang dimasukkan.'
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <main class="min-h-screen bg-paper px-4 py-8 flex items-center justify-center">
    <div class="w-full max-w-md border-2 border-ink bg-surface p-5 manga-shadow">
      <p class="text-xs uppercase font-bold text-primary">Ichigo UTBK</p>
      <h1 class="font-bebas text-4xl mt-1">DAFTAR</h1>
      <form class="mt-5 flex flex-col gap-4" @submit.prevent="submit">
        <label class="text-xs font-bold uppercase">Username
          <input v-model.trim="form.username" autocomplete="username" required minlength="3" maxlength="30" pattern="[A-Za-z0-9_]+" class="mt-1 w-full border border-ink/30 rounded-lg px-3 py-3 bg-surface-container" />
        </label>
        <label class="text-xs font-bold uppercase">Email
          <input v-model.trim="form.email" type="email" autocomplete="email" required class="mt-1 w-full border border-ink/30 rounded-lg px-3 py-3 bg-surface-container" />
        </label>
        <label class="text-xs font-bold uppercase">Password
          <span class="mt-1 relative block">
            <input v-model="form.password" :type="showPassword ? 'text' : 'password'" autocomplete="new-password" required minlength="10" maxlength="128" class="w-full border border-ink/30 rounded-lg px-3 py-3 pr-12 bg-surface-container" />
            <button type="button" class="absolute right-3 top-3" :aria-label="showPassword ? 'Sembunyikan password' : 'Tampilkan password'" @click="showPassword = !showPassword">
              <EyeOff v-if="showPassword" class="w-5 h-5" /><Eye v-else class="w-5 h-5" />
            </button>
          </span>
        </label>
        <label class="text-xs font-bold uppercase">Konfirmasi Password
          <span class="mt-1 relative block">
            <input v-model="form.confirmPassword" :type="showConfirm ? 'text' : 'password'" autocomplete="new-password" required minlength="10" maxlength="128" class="w-full border border-ink/30 rounded-lg px-3 py-3 pr-12 bg-surface-container" />
            <button type="button" class="absolute right-3 top-3" :aria-label="showConfirm ? 'Sembunyikan password' : 'Tampilkan password'" @click="showConfirm = !showConfirm">
              <EyeOff v-if="showConfirm" class="w-5 h-5" /><Eye v-else class="w-5 h-5" />
            </button>
          </span>
        </label>
        <p v-if="errorMessage" role="alert" class="text-sm text-primary">{{ errorMessage }}</p>
        <button type="submit" :disabled="loading" class="py-3 rounded-lg border-2 border-ink bg-primary text-on-primary font-bold disabled:opacity-60">
          <LoaderCircle v-if="loading" class="w-5 h-5 inline animate-spin" /> {{ loading ? 'MENDAFTAR...' : 'DAFTAR' }}
        </button>
      </form>
      <NuxtLink to="/login" class="block mt-4 text-sm font-bold underline">Sudah punya akun? Masuk</NuxtLink>
    </div>
  </main>
</template>
