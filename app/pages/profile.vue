<script setup>
import { onMounted, ref } from 'vue'
import { AlertTriangle, ArrowLeft, Eye, EyeOff, LoaderCircle, LogOut, Trash2 } from '@lucide/vue'
import { useAuthSession } from '~/composables/useAuthSession'
import { useApp } from '~/composables/useApp'

definePageMeta({ layout: false })

const emptyChoice = () => ({ institutionId: null, institutionName: '', programId: null, programName: '' })
const SUBTEST_CODES = ['PU', 'PPU', 'PBM', 'PK', 'LBI', 'LBE', 'PM']
const router = useRouter()
const { clearSession, refreshSession } = useAuthSession()
const { resetData, settings } = useApp()
const profile = ref({
  name: '',
  fullName: '',
  targetScore: null,
  utbkDate: '2027-04-23',
  targetSubtests: [],
  choice1: emptyChoice(),
  choice2: emptyChoice(),
})
const initialChoices = ref({ choice1: emptyChoice(), choice2: emptyChoice() })
const password = ref({ currentPassword: '', newPassword: '', confirmPassword: '' })
const visible = ref({ current: false, new: false, confirm: false })
const loading = ref(false)
const logoutPending = ref(false)
const deletePending = ref(false)
const logoutDialogOpen = ref(false)
const deleteDialogOpen = ref(false)
const deleteConfirmation = ref('')
const message = ref('')
const errorMessage = ref('')

onMounted(async () => {
  try {
    const data = await $fetch('/api/profile')
    profile.value = { ...profile.value, ...data.profile, name: data.name, fullName: data.profile.fullName || data.name }
    profile.value.targetSubtests = String(data.profile.targetSubtests || '')
      .split(',')
      .map((code) => code.trim())
      .filter((code) => SUBTEST_CODES.includes(code))
    initialChoices.value = {
      choice1: { ...profile.value.choice1 },
      choice2: { ...profile.value.choice2 },
    }
  } catch {
    errorMessage.value = 'Profil gagal dimuat. Silakan coba lagi.'
  }
})

function goBack() {
  const previous = router.options.history.state.back
  if (typeof previous === 'string' && previous.startsWith('/') && !['/login', '/register'].includes(previous)) {
    router.back()
    return
  }
  void navigateTo('/')
}

function choiceChanged(key) {
  return JSON.stringify(profile.value[key]) !== JSON.stringify(initialChoices.value[key])
}

async function saveProfile() {
  if (loading.value) return
  if (profile.value.targetScore !== null &&
    (!Number.isInteger(profile.value.targetScore) || profile.value.targetScore < 100 || profile.value.targetScore > 1000)) {
    errorMessage.value = 'Target nilai harus berupa bilangan bulat 100–1000.'
    return
  }

  /** @type {Record<string, unknown>} */
  const body = {
    name: profile.value.fullName,
    fullName: profile.value.fullName,
    utbkDate: profile.value.utbkDate,
    targetSubtests: profile.value.targetSubtests.join(','),
    ...(profile.value.targetScore !== null ? { targetScore: profile.value.targetScore } : {}),
  }
  for (const key of ['choice1', 'choice2']) {
    if (!choiceChanged(key)) continue
    const choice = profile.value[key]
    if (choice.institutionId && choice.programId) {
      body[key === 'choice1' ? 'universityChoice1Id' : 'universityChoice2Id'] = choice.institutionId
      body[key === 'choice1' ? 'studyProgramChoice1Id' : 'studyProgramChoice2Id'] = choice.programId
    } else if (key === 'choice2' &&
      !choice.institutionId && !choice.programId && !choice.institutionName && !choice.programName) {
      body.universityChoice2Id = null
      body.studyProgramChoice2Id = null
    } else {
      errorMessage.value = 'Pilih perguruan tinggi dan program studi secara lengkap sebelum menyimpan.'
      return
    }
  }

  loading.value = true
  message.value = ''
  errorMessage.value = ''
  try {
    await $fetch('/api/profile', { method: 'PUT', body })
    settings.value = {
      ...settings.value,
      focusSubtests: [...profile.value.targetSubtests],
    }
    initialChoices.value = {
      choice1: { ...profile.value.choice1 },
      choice2: { ...profile.value.choice2 },
    }
    message.value = 'Profil tersimpan.'
  } catch (error) {
    errorMessage.value = error?.data?.message || 'Gagal menyimpan profil.'
  } finally {
    loading.value = false
  }
}

async function changePassword() {
  if (password.value.newPassword !== password.value.confirmPassword) {
    errorMessage.value = 'Konfirmasi password baru tidak cocok.'
    return
  }
  if (password.value.newPassword.length < 10) {
    errorMessage.value = 'Password baru minimal 10 karakter.'
    return
  }
  loading.value = true
  message.value = ''
  errorMessage.value = ''
  try {
    await $fetch('/api/profile/change-password', {
      method: 'POST',
      body: { ...password.value },
    })
    const activeSession = await refreshSession(true)
    if (!activeSession?.user) throw new Error('Session was not available after password update.')
    password.value = { currentPassword: '', newPassword: '', confirmPassword: '' }
    message.value = 'Password berhasil diganti.'
  } catch (error) {
    errorMessage.value = error?.data?.message || 'Password saat ini tidak valid atau penggantian gagal.'
  } finally {
    loading.value = false
  }
}

async function confirmLogout() {
  if (logoutPending.value) return
  logoutPending.value = true
  errorMessage.value = ''
  try {
    await $fetch('/api/auth/sign-out', { method: 'POST', body: {} })
    const remainingSession = await refreshSession(true)
    if (remainingSession?.user) throw new Error('Server session tetap aktif setelah logout.')
    clearSession()
    resetData()
    logoutDialogOpen.value = false
    await navigateTo('/login')
  } catch (error) {
    errorMessage.value = error?.data?.message || 'Logout gagal. Silakan coba lagi.'
  } finally {
    logoutPending.value = false
  }
}

async function deleteAccount() {
  if (deletePending.value || deleteConfirmation.value !== 'DELETE') return
  deletePending.value = true
  errorMessage.value = ''
  try {
    await $fetch('/api/profile/delete-account', {
      method: 'DELETE',
      body: { confirmation: deleteConfirmation.value },
    })
    clearSession()
    await navigateTo('/login')
  } catch (error) {
    errorMessage.value = error?.data?.message || 'Penghapusan akun gagal. Silakan coba lagi.'
    deletePending.value = false
  }
}
</script>

<template>
  <main class="min-h-screen bg-paper px-4 py-5">
  <div class="max-w-3xl mx-auto flex flex-col gap-5 pb-8">
    <header class="border-2 border-ink bg-surface manga-shadow p-4 rounded-xl">
      <div class="flex items-center gap-3">
        <button type="button" aria-label="Kembali ke halaman sebelumnya" class="h-10 w-10 shrink-0 border border-ink/20 bg-surface-container rounded-lg flex items-center justify-center" @click="goBack">
          <ArrowLeft class="w-5 h-5" />
        </button>
        <h1 class="font-bebas text-4xl">PROFIL & AKUN</h1>
      </div>
    </header>
    <form class="border-2 border-ink bg-surface manga-shadow p-4 rounded-xl grid sm:grid-cols-2 gap-3" @submit.prevent="saveProfile">
      <label class="text-xs font-bold uppercase">Nama
        <input v-model.trim="profile.fullName" required class="mt-1 w-full border border-ink/30 rounded-lg px-3 py-2.5 bg-surface-container" />
      </label>
      <TargetChoicePicker
        id="profile-choice-1"
        v-model="profile.choice1"
        title="Pilihan pertama"
        class="sm:col-span-2"
      />
      <TargetChoicePicker
        id="profile-choice-2"
        v-model="profile.choice2"
        title="Pilihan kedua"
        optional
        class="sm:col-span-2"
      />
      <fieldset class="sm:col-span-2">
        <legend class="text-xs font-bold uppercase text-ink">Subtes Utama (Bobot)</legend>
        <p class="mt-1 text-xs text-ink-muted">Pilih subtes yang ingin menjadi fokus utama.</p>
        <div class="mt-2 flex flex-wrap gap-2">
          <button
            v-for="code in SUBTEST_CODES"
            :key="code"
            type="button"
            :aria-pressed="profile.targetSubtests.includes(code)"
            :class="profile.targetSubtests.includes(code)
              ? 'border-primary bg-primary text-on-primary'
              : 'border-ink/25 bg-white text-ink hover:border-primary'"
            class="inline-flex min-w-14 items-center justify-center gap-1 rounded-full border px-3 py-2 text-xs font-bold transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
            @click="profile.targetSubtests = profile.targetSubtests.includes(code)
              ? profile.targetSubtests.filter((item) => item !== code)
              : [...profile.targetSubtests, code]"
          >
            <span v-if="profile.targetSubtests.includes(code)" aria-hidden="true">✓</span>
            {{ code }}
          </button>
        </div>
      </fieldset>
      <label class="text-xs font-bold uppercase">Target nilai UTBK (100–1000)
        <input v-model.number="profile.targetScore" type="number" min="100" max="1000" step="1" class="mt-1 w-full border border-ink/30 rounded-lg px-3 py-2.5 bg-surface-container" />
      </label>
      <label class="text-xs font-bold uppercase sm:col-span-2">Tanggal UTBK
        <input v-model="profile.utbkDate" type="date" class="mt-1 w-full border border-ink/30 rounded-lg px-3 py-2.5 bg-surface-container" />
      </label>
      <p v-if="message" class="sm:col-span-2 text-sm text-secondary">{{ message }}</p>
      <p v-if="errorMessage" role="alert" class="sm:col-span-2 text-sm text-primary">{{ errorMessage }}</p>
      <button type="submit" :disabled="loading" class="sm:col-span-2 py-3 border-2 border-ink rounded-lg bg-primary text-on-primary font-bold">
        <LoaderCircle v-if="loading" class="w-5 h-5 inline animate-spin" /> SIMPAN PROFIL
      </button>
    </form>
    <form class="border-2 border-ink bg-surface manga-shadow p-4 rounded-xl flex flex-col gap-3" @submit.prevent="changePassword">
      <h2 class="font-condensed text-xl font-bold uppercase">Ganti Password</h2>
      <label class="text-xs font-bold uppercase">
        Password Saat Ini
        <span class="mt-1 relative block">
          <input v-model="password.currentPassword"
            :type="visible.current ? 'text' : 'password'" autocomplete="current-password" required minlength="10"
            class="w-full border border-ink/30 rounded-lg px-3 py-2.5 pr-12 bg-surface-container" />
          <button type="button" class="absolute right-3 top-2.5" @click="visible.current = !visible.current">
            <EyeOff v-if="visible.current" class="w-5 h-5" /><Eye v-else class="w-5 h-5" />
          </button>
        </span>
      </label>
      <label class="text-xs font-bold uppercase">
        Password Baru
        <span class="mt-1 relative block">
          <input v-model="password.newPassword"
            :type="visible.new ? 'text' : 'password'" autocomplete="new-password" required minlength="10"
            class="w-full border border-ink/30 rounded-lg px-3 py-2.5 pr-12 bg-surface-container" />
          <button type="button" class="absolute right-3 top-2.5" @click="visible.new = !visible.new">
            <EyeOff v-if="visible.new" class="w-5 h-5" /><Eye v-else class="w-5 h-5" />
          </button>
        </span>
      </label>
      <label class="text-xs font-bold uppercase">
        Konfirmasi Password Baru
        <span class="mt-1 relative block">
          <input v-model="password.confirmPassword"
            :type="visible.confirm ? 'text' : 'password'" autocomplete="new-password" required minlength="10"
            class="w-full border border-ink/30 rounded-lg px-3 py-2.5 pr-12 bg-surface-container" />
          <button type="button" class="absolute right-3 top-2.5" @click="visible.confirm = !visible.confirm">
            <EyeOff v-if="visible.confirm" class="w-5 h-5" /><Eye v-else class="w-5 h-5" />
          </button>
        </span>
      </label>
      <p v-if="message" class="text-sm text-secondary">{{ message }}</p>
      <p v-if="errorMessage" role="alert" class="text-sm text-primary">{{ errorMessage }}</p>
      <button type="submit" :disabled="loading" class="py-3 border-2 border-ink rounded-lg bg-primary text-on-primary font-bold">GANTI PASSWORD</button>
    </form>
    <button type="button" class="py-3 border-2 border-ink rounded-lg bg-surface text-ink font-bold flex items-center justify-center gap-2" @click="logoutDialogOpen = true">
      <LogOut class="w-4 h-4" /> LOGOUT
    </button>
    <section class="border border-primary/40 bg-surface p-4 rounded-xl flex flex-col gap-2">
      <h2 class="font-condensed text-lg font-bold uppercase text-primary">Danger Zone</h2>
      <p class="text-xs leading-relaxed text-ink-muted">
        Penghapusan akun bersifat permanen. Profil, preferensi, data belajar, catatan, jadwal, dan sesi akun milikmu akan dihapus.
        Data vocabulary bersama dan referensi perguruan tinggi tidak akan dihapus.
      </p>
      <button
        type="button"
        class="self-start mt-1 px-3 py-2 border border-primary/50 rounded-lg text-xs font-bold text-primary hover:bg-primary/5"
        @click="deleteDialogOpen = true; deleteConfirmation = ''"
      >
        HAPUS AKUN
      </button>
    </section>

    <div
      v-if="logoutDialogOpen"
      class="fixed inset-0 z-[80] bg-ink/60 backdrop-blur-sm flex items-center justify-center p-4"
      @click.self="!logoutPending && (logoutDialogOpen = false)"
    >
      <section role="dialog" aria-modal="true" aria-labelledby="logout-title" class="w-full max-w-sm bg-surface rounded-xl p-5 border-2 border-ink manga-shadow-lg">
        <h2 id="logout-title" class="font-bebas text-2xl text-ink">Logout dari akun?</h2>
        <p class="mt-2 text-sm text-ink-muted">Yakin ingin keluar dari akun Ichigo?</p>
        <div class="flex justify-end gap-2.5 pt-4 mt-4 border-t border-ink/10">
          <button type="button" :disabled="logoutPending" class="px-4 py-2 bg-surface-container rounded-lg text-xs font-bold border border-ink disabled:opacity-50" @click="logoutDialogOpen = false">
            Cancel
          </button>
          <button type="button" :disabled="logoutPending" class="px-4 py-2 bg-primary text-on-primary rounded-lg text-xs font-bold border border-ink flex items-center gap-1.5 disabled:opacity-50" @click="confirmLogout">
            <LoaderCircle v-if="logoutPending" class="w-3.5 h-3.5 animate-spin" />
            <LogOut v-else class="w-3.5 h-3.5" />
            {{ logoutPending ? 'Logging out...' : 'Yes, Logout' }}
          </button>
        </div>
      </section>
    </div>

    <div
      v-if="deleteDialogOpen"
      class="fixed inset-0 z-[80] bg-ink/60 backdrop-blur-sm flex items-center justify-center p-4"
      @click.self="!deletePending && (deleteDialogOpen = false)"
    >
      <form role="dialog" aria-modal="true" aria-labelledby="delete-title" class="w-full max-w-md bg-surface rounded-xl p-5 border-2 border-ink manga-shadow-lg" @submit.prevent="deleteAccount">
        <div class="flex items-start gap-3">
          <div class="w-10 h-10 rounded-lg bg-primary text-on-primary flex items-center justify-center shrink-0 border-2 border-ink">
            <AlertTriangle class="w-5 h-5" />
          </div>
          <div>
            <h2 id="delete-title" class="font-bebas text-2xl text-primary">Hapus akun secara permanen?</h2>
            <p class="mt-1 text-sm leading-relaxed text-ink-muted">
              Profil, preferensi, aplikasi tryout, skor, catatan, sesi belajar, jadwal, arsip personal, dan sesi login akan dihapus.
              Vocabulary global, sinonim, data pengguna lain, serta referensi kampus tetap aman.
            </p>
          </div>
        </div>
        <label class="mt-4 flex flex-col gap-1.5 text-xs font-bold uppercase text-ink">
          Ketik DELETE untuk melanjutkan
          <input
            v-model="deleteConfirmation"
            type="text"
            autocomplete="off"
            class="w-full border border-ink/30 rounded-lg px-3 py-2.5 bg-surface-container text-sm"
          >
        </label>
        <p v-if="errorMessage" role="alert" class="mt-3 text-sm text-primary">{{ errorMessage }}</p>
        <div class="flex justify-end gap-2.5 pt-4 mt-4 border-t border-ink/10">
          <button type="button" :disabled="deletePending" class="px-4 py-2 bg-surface-container rounded-lg text-xs font-bold border border-ink disabled:opacity-50" @click="deleteDialogOpen = false">
            Batal
          </button>
          <button type="submit" :disabled="deletePending || deleteConfirmation !== 'DELETE'" class="px-4 py-2 bg-primary text-on-primary rounded-lg text-xs font-bold border border-ink flex items-center gap-1.5 disabled:cursor-not-allowed disabled:opacity-50">
            <LoaderCircle v-if="deletePending" class="w-3.5 h-3.5 animate-spin" />
            <Trash2 v-else class="w-3.5 h-3.5" />
            {{ deletePending ? 'Menghapus...' : 'Hapus Akun Permanen' }}
          </button>
        </div>
      </form>
    </div>
  </div>
  </main>
</template>
