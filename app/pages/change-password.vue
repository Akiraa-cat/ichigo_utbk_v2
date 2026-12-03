<script setup>
import { ref } from 'vue'
import { Eye, EyeOff, LoaderCircle } from '@lucide/vue'
import { useAuthSession } from '~/composables/useAuthSession'

definePageMeta({ layout: false })
const form = ref({ currentPassword: '', newPassword: '', confirmPassword: '' })
const visible = ref({ current: false, new: false, confirm: false })
const loading = ref(false)
const errorMessage = ref('')
const { refreshSession } = useAuthSession()

async function submit() {
  if (loading.value) return
  if (form.value.newPassword !== form.value.confirmPassword) {
    errorMessage.value = 'Konfirmasi password baru tidak cocok.'
    return
  }
  loading.value = true
  errorMessage.value = ''
  try {
    await $fetch('/api/profile/change-password', { method: 'POST', body: form.value })
    const activeSession = await refreshSession(true)
    if (!activeSession?.user) throw new Error('Session was not available after password update.')
    await navigateTo(activeSession.user.onboardingCompleted ? '/' : '/onboarding')
  } catch (error) {
    errorMessage.value = error?.data?.message || 'Password saat ini tidak valid atau penggantian gagal.'
  } finally {
    loading.value = false
  }
}
</script>

<template>
  <main class="min-h-screen bg-paper px-4 py-8 flex items-center justify-center">
    <div class="w-full max-w-md border-2 border-ink bg-surface p-5 manga-shadow">
      <p class="text-xs uppercase font-bold text-primary">Keamanan Akun</p>
      <h1 class="font-bebas text-4xl mt-1">GANTI PASSWORD</h1>
      <p class="mt-2 text-sm text-ink-muted">Ganti password awal sebelum melanjutkan.</p>
      <form class="mt-5 flex flex-col gap-4" @submit.prevent="submit">
        <label v-for="field in ['current','new','confirm']" :key="field" class="text-xs font-bold uppercase">
          {{ field === 'current' ? 'Password Saat Ini' : field === 'new' ? 'Password Baru' : 'Konfirmasi Password Baru' }}
          <span class="mt-1 relative block">
            <input v-model="form[field === 'current' ? 'currentPassword' : field === 'new' ? 'newPassword' : 'confirmPassword']"
              :type="visible[field] ? 'text' : 'password'" :autocomplete="field === 'current' ? 'current-password' : 'new-password'"
              required :minlength="field === 'current' ? 1 : 10" maxlength="128"
              class="w-full border border-ink/30 rounded-lg px-3 py-3 pr-12 bg-surface-container" />
            <button type="button" class="absolute right-3 top-3" :aria-label="visible[field] ? 'Sembunyikan password' : 'Tampilkan password'" @click="visible[field] = !visible[field]">
              <EyeOff v-if="visible[field]" class="w-5 h-5" /><Eye v-else class="w-5 h-5" />
            </button>
          </span>
        </label>
        <p v-if="errorMessage" role="alert" class="text-sm text-primary">{{ errorMessage }}</p>
        <button type="submit" :disabled="loading" class="py-3 rounded-lg border-2 border-ink bg-primary text-on-primary font-bold disabled:opacity-60">
          <LoaderCircle v-if="loading" class="w-5 h-5 inline animate-spin" /> {{ loading ? 'MENYIMPAN...' : 'SIMPAN PASSWORD' }}
        </button>
      </form>
    </div>
  </main>
</template>
