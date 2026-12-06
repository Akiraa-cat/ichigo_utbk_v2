<script setup>
import { onMounted, ref } from 'vue'
import { AlertTriangle, ArrowLeft, Bell, BellOff, Eye, EyeOff, LoaderCircle, LogOut, Trash2 } from '@lucide/vue'
import { useAuthSession } from '~/composables/useAuthSession'
import { useApp } from '~/composables/useApp'

const emptyChoice = () => ({ institutionId: null, institutionName: '', programId: null, programName: '' })
const SUBTEST_CODES = ['PU', 'PPU', 'PBM', 'PK', 'LBI', 'LBE', 'PM']
const router = useRouter()
const { clearSession, refreshSession, session: authSession } = useAuthSession()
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
const targetScoreInput = ref('')
const initialChoices = ref({ choice1: emptyChoice(), choice2: emptyChoice() })
const password = ref({ currentPassword: '', newPassword: '', confirmPassword: '' })
const visible = ref({ current: false, new: false, confirm: false })
const loading = ref(false)
const profileLoading = ref(true)
const logoutPending = ref(false)
const deletePending = ref(false)
const logoutDialogOpen = ref(false)
const deleteDialogOpen = ref(false)
const deleteConfirmation = ref('')
const message = ref('')
const errorMessage = ref('')
const notificationPermission = ref('default')
const notificationBusy = ref(false)
const notificationTestBusy = ref(false)
const notificationTestMessage = ref('')
const notificationSystemEnabled = ref(false)
const vapidPublicKey = ref('')
const notificationSubscriptionCount = ref(0)
const notificationPreferences = ref({
  globalEnabled: false,
  fundamentalEnabled: true,
  scheduleEnabled: true,
  firstReminderTime: '08:00',
  secondReminderTime: '18:00',
  timezone: 'Asia/Jakarta',
  activeDays: [1, 2, 3, 4, 5, 6, 7],
})

/** @param {unknown} value @returns {value is Record<string, unknown>} */
function isRecord(value) {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

async function loadProfile() {
  if ('Notification' in window) notificationPermission.value = Notification.permission
  profileLoading.value = true
  const controller = new AbortController()
  const timeout = window.setTimeout(() => controller.abort(), 10000)
  try {
    const data = await $fetch('/api/profile', { signal: controller.signal })
    if (!isRecord(data) || !isRecord(data.profile)) {
      throw new Error('Data profil dari server tidak valid. Muat ulang halaman atau coba lagi.')
    }
    const loadedProfile = data.profile
    const loadedChoice1 = isRecord(loadedProfile.choice1) ? loadedProfile.choice1 : {}
    const loadedChoice2 = isRecord(loadedProfile.choice2) ? loadedProfile.choice2 : {}
    const loadedName = typeof data.name === 'string' ? data.name : ''
    const loadedProfileName = typeof loadedProfile.name === 'string' ? loadedProfile.name : ''
    profile.value = {
      name: loadedName || loadedProfileName,
      fullName: (typeof loadedProfile.fullName === 'string' ? loadedProfile.fullName : '') || loadedProfileName || loadedName,
      targetScore: typeof loadedProfile.targetScore === 'number' ? loadedProfile.targetScore : null,
      utbkDate: typeof loadedProfile.utbkDate === 'string' ? loadedProfile.utbkDate : '2027-04-23',
      targetSubtests: [],
      choice1: {
        institutionId: typeof loadedChoice1.institutionId === 'string' ? loadedChoice1.institutionId : null,
        institutionName: typeof loadedChoice1.institutionName === 'string'
          ? loadedChoice1.institutionName
          : typeof loadedProfile.targetUniversity === 'string' ? loadedProfile.targetUniversity : '',
        programId: typeof loadedChoice1.programId === 'string' ? loadedChoice1.programId : null,
        programName: typeof loadedChoice1.programName === 'string'
          ? loadedChoice1.programName
          : typeof loadedProfile.targetMajor === 'string' ? loadedProfile.targetMajor : '',
      },
      choice2: {
        institutionId: typeof loadedChoice2.institutionId === 'string' ? loadedChoice2.institutionId : null,
        institutionName: typeof loadedChoice2.institutionName === 'string'
          ? loadedChoice2.institutionName
          : typeof loadedProfile.secondTargetUniversity === 'string' ? loadedProfile.secondTargetUniversity : '',
        programId: typeof loadedChoice2.programId === 'string' ? loadedChoice2.programId : null,
        programName: typeof loadedChoice2.programName === 'string'
          ? loadedChoice2.programName
          : typeof loadedProfile.secondTargetMajor === 'string' ? loadedProfile.secondTargetMajor : '',
      },
    }
    targetScoreInput.value = profile.value.targetScore === null ? '' : String(profile.value.targetScore)
    profile.value.targetSubtests = String(typeof loadedProfile.targetSubtests === 'string' ? loadedProfile.targetSubtests : '')
      .split(',')
      .map((code) => code.trim())
      .filter((code) => SUBTEST_CODES.includes(code))
    initialChoices.value = {
      choice1: { ...profile.value.choice1 },
      choice2: { ...profile.value.choice2 },
    }
  } catch (error) {
    const fallbackName = authSession.value?.user?.name || ''
    if (fallbackName && !profile.value.fullName) profile.value.fullName = fallbackName
    errorMessage.value = error?.name === 'AbortError'
      ? 'Server terlalu lama memuat profil. Coba muat ulang halaman.'
      : error?.data?.statusMessage || error?.message || 'Profil gagal dimuat. Silakan coba lagi.'
  } finally {
    window.clearTimeout(timeout)
    profileLoading.value = false
  }
}

onMounted(() => {
  void loadProfile()
  void loadNotificationPreferences()
})

function goBack() {
  const previous = router.options.history.state.back
  if (typeof previous === 'string' && previous.startsWith('/') && !['/login', '/register'].includes(previous)) {
    router.back()
    return
  }
  void navigateTo('/')
}

async function loadNotificationPreferences() {
  try {
    const data = await $fetch('/api/notifications/preferences')
    notificationPreferences.value = {
      ...notificationPreferences.value,
      ...data.preferences,
    }
    notificationSystemEnabled.value = data.notificationsEnabled === true
    vapidPublicKey.value = data.vapidPublicKey || ''
    notificationSubscriptionCount.value = data.subscriptions?.length || 0
  } catch (error) {
    notificationTestMessage.value = error?.data?.statusMessage || 'Pengaturan notifikasi belum dapat dimuat.'
  }
}

function normalizeSecondReminder() {
  const first = notificationPreferences.value.firstReminderTime
  let second = notificationPreferences.value.secondReminderTime
  if (second <= first) second = first
  if (second > '20:00') second = '20:00'
  notificationPreferences.value.secondReminderTime = second
}

async function saveNotificationPreferences(enableGlobal) {
  normalizeSecondReminder()
  notificationBusy.value = true
  notificationTestMessage.value = ''
  try {
    const saved = await $fetch('/api/notifications/preferences', {
      method: 'POST',
      body: {
        ...notificationPreferences.value,
        globalEnabled: enableGlobal === undefined
          ? notificationPreferences.value.globalEnabled
          : enableGlobal,
      },
    })
    notificationPreferences.value = {
      ...notificationPreferences.value,
      ...saved,
    }
  } catch (error) {
    notificationTestMessage.value = error?.data?.statusMessage || 'Pengaturan notifikasi gagal disimpan.'
  } finally {
    notificationBusy.value = false
  }
}

function base64UrlToUint8Array(value) {
  const padding = '='.repeat((4 - value.length % 4) % 4)
  const base64 = (value + padding).replace(/-/g, '+').replace(/_/g, '/')
  const raw = atob(base64)
  return Uint8Array.from(raw, character => character.charCodeAt(0))
}

async function ensurePushSubscription() {
  if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) {
    throw new Error('Browser atau perangkat ini tidak mendukung Web Push.')
  }
  if (Notification.permission !== 'granted') {
    throw new Error('Izin notifikasi belum diberikan.')
  }
  if (!vapidPublicKey.value) throw new Error('VAPID public key belum dikonfigurasi oleh server.')
  const registration = await navigator.serviceWorker.register('/sw.js', { scope: '/' })
  await navigator.serviceWorker.ready
  let subscription = await registration.pushManager.getSubscription()
  if (!subscription) {
    subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: base64UrlToUint8Array(vapidPublicKey.value),
    })
  }
  await $fetch('/api/notifications/subscriptions', {
    method: 'POST',
    body: {
      subscription: subscription.toJSON(),
      userAgent: navigator.userAgent,
      deviceName: navigator.platform || 'Perangkat',
    },
  })
  notificationSubscriptionCount.value = Math.max(1, notificationSubscriptionCount.value)
  notificationPermission.value = Notification.permission
}

async function enableNotifications() {
  if (notificationBusy.value) return
  notificationBusy.value = true
  notificationTestMessage.value = ''
  try {
    if (!('Notification' in window)) throw new Error('Browser ini tidak mendukung notifikasi.')
    if (Notification.permission === 'denied') {
      throw new Error('Izin ditolak. Aktifkan izin notifikasi melalui pengaturan situs/browser, lalu coba lagi.')
    }
    if (Notification.permission !== 'granted') {
      const permission = await Notification.requestPermission()
      notificationPermission.value = permission
      if (permission !== 'granted') throw new Error('Izin notifikasi belum diberikan.')
    }
    await saveNotificationPreferences(true)
    await ensurePushSubscription()
    notificationTestMessage.value = 'Notifikasi Ichigo sudah aktif untuk perangkat ini.'
  } catch (error) {
    notificationTestMessage.value = error?.data?.statusMessage || error?.message || 'Notifikasi belum dapat diaktifkan.'
  } finally {
    notificationBusy.value = false
  }
}

async function disableNotifications() {
  if (notificationBusy.value) return
  notificationBusy.value = true
  notificationTestMessage.value = ''
  try {
    await saveNotificationPreferences(false)
    if ('serviceWorker' in navigator) {
      const registration = await navigator.serviceWorker.getRegistration('/')
      const subscription = await registration?.pushManager.getSubscription()
      if (subscription) {
        await $fetch('/api/notifications/subscriptions', {
          method: 'DELETE',
          body: { endpoint: subscription.endpoint },
        })
        await subscription.unsubscribe()
      }
    }
    notificationSubscriptionCount.value = 0
    notificationTestMessage.value = 'Notifikasi Ichigo dinonaktifkan.'
  } catch (error) {
    notificationTestMessage.value = error?.data?.statusMessage || error?.message || 'Notifikasi belum dapat dinonaktifkan.'
  } finally {
    notificationBusy.value = false
  }
}

async function testNotification() {
  if (!notificationSystemEnabled.value) {
    notificationTestMessage.value = 'Notifikasi Ichigo sedang dijeda sementara.'
    return
  }
  if (notificationTestBusy.value) return
  notificationTestBusy.value = true
  notificationTestMessage.value = ''
  try {
    if (Notification.permission !== 'granted') {
      await enableNotifications()
      if (Notification.permission !== 'granted') return
    }
    await ensurePushSubscription()
    await $fetch('/api/notifications/test', { method: 'POST' })
    notificationTestMessage.value = 'Permintaan uji dikirim melalui Web Push. Pesan diterima perangkat jika browser/provider berhasil mengirimnya.'
  } catch (error) {
    notificationTestMessage.value = error?.data?.statusMessage || error?.message || 'Uji notifikasi gagal dikirim.'
  } finally {
    notificationTestBusy.value = false
  }
}

function choiceChanged(key) {
  return JSON.stringify(profile.value[key]) !== JSON.stringify(initialChoices.value[key])
}

async function saveProfile() {
  if (loading.value) return
  const parsedTargetScore = targetScoreInput.value.trim() === ''
    ? null
    : Number(targetScoreInput.value)
  if (parsedTargetScore !== null &&
    (!Number.isInteger(parsedTargetScore) || parsedTargetScore < 100 || parsedTargetScore > 1000)) {
    errorMessage.value = 'Target nilai harus berupa bilangan bulat 100–1000.'
    return
  }
  profile.value.targetScore = parsedTargetScore

  /** @type {Record<string, unknown>} */
  const body = {
    name: profile.value.fullName,
    fullName: profile.value.fullName,
    utbkDate: profile.value.utbkDate,
    targetSubtests: profile.value.targetSubtests.join(','),
    ...(parsedTargetScore !== null ? { targetScore: parsedTargetScore } : {}),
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
  <div class="mx-auto flex w-full max-w-3xl flex-col gap-5 pb-8">
    <header class="relative overflow-hidden rounded-xl border-2 border-ink bg-surface p-4 manga-shadow">
      <div class="absolute inset-0 manga-dots pointer-events-none opacity-15" />
      <div class="relative z-10 flex flex-col gap-2">
        <button type="button" aria-label="Kembali ke halaman sebelumnya" class="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-ink bg-surface-container text-ink manga-shadow-sm" @click="goBack">
          <ArrowLeft class="h-5 w-5" />
        </button>
        <div class="mt-1">
          <p class="text-[10px] font-bold uppercase tracking-[0.18em] text-primary">Ichigo / Akun</p>
          <h1 class="mt-1 font-bebas text-5xl leading-none text-ink">PROFIL & AKUN</h1>
        </div>
      </div>
    </header>
    <div v-if="profileLoading" role="status" class="rounded-xl border-2 border-ink bg-surface p-5 text-sm text-ink-muted manga-shadow">
      Memuat profil...
    </div>
    <div v-else-if="errorMessage && !profile.fullName" role="alert" class="flex flex-col items-start gap-3 rounded-xl border-2 border-primary/30 bg-surface p-4 text-sm text-primary manga-shadow">
      <p>{{ errorMessage }}</p>
      <button type="button" class="rounded-lg border-2 border-ink bg-surface-container px-3 py-2 text-xs font-bold uppercase text-ink" @click="loadProfile">
        Coba muat profil lagi
      </button>
    </div>
    <form v-else class="border-2 border-ink bg-surface manga-shadow p-4 rounded-xl grid sm:grid-cols-2 gap-3" @submit.prevent="saveProfile">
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
        <input v-model="targetScoreInput" type="number" min="100" max="1000" step="1" class="mt-1 w-full border border-ink/30 rounded-lg px-3 py-2.5 bg-surface-container" />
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
    <section class="flex flex-col gap-4 rounded-xl border-2 border-ink bg-surface p-4 manga-shadow">
      <div class="flex items-start justify-between gap-3 border-b border-ink/10 pb-3">
        <div>
          <p class="text-[10px] font-bold uppercase tracking-widest text-primary">Pengingat Belajar</p>
          <h2 class="mt-1 font-condensed text-xl font-bold uppercase text-ink">Notification Settings</h2>
        </div>
        <Bell v-if="notificationPreferences.globalEnabled" class="h-5 w-5 text-primary" />
        <BellOff v-else class="h-5 w-5 text-ink-muted" />
      </div>

      <div class="grid gap-3 rounded-lg border border-ink/15 bg-surface-container-low p-3 sm:grid-cols-2">
        <div>
          <p class="text-xs font-bold text-ink">Izin browser</p>
          <p class="mt-1 text-sm" :class="notificationPermission === 'granted' ? 'text-secondary' : notificationPermission === 'denied' ? 'text-primary' : 'text-ink-muted'">
            {{ notificationPermission === 'granted' ? 'Diizinkan' : notificationPermission === 'denied' ? 'Ditolak — ubah melalui pengaturan situs/browser' : 'Belum diminta' }}
          </p>
        </div>
        <div>
          <p class="text-xs font-bold text-ink">Push subscription</p>
          <p class="mt-1 text-sm text-ink-muted">{{ notificationSubscriptionCount > 0 ? `${notificationSubscriptionCount} perangkat terhubung` : 'Belum terhubung' }}</p>
        </div>
      </div>

      <div v-if="!notificationSystemEnabled" role="status" class="rounded-lg border border-amber-500/40 bg-amber-50 p-3 text-sm text-amber-950">
        <p class="font-bold">Notifikasi sedang dijeda</p>
        <p class="mt-1">Seluruh pengingat sementara dinonaktifkan. Pengaturan dan preferensi notifikasi kamu tetap tersimpan.</p>
      </div>

      <label class="flex items-center justify-between gap-3 rounded-lg border border-ink/15 p-3 text-sm font-bold text-ink">
        Aktifkan notifikasi Ichigo
        <input v-model="notificationPreferences.globalEnabled" type="checkbox" class="h-5 w-5 accent-primary" @change="saveNotificationPreferences(notificationPreferences.globalEnabled)">
      </label>

      <div class="grid gap-3 sm:grid-cols-2">
        <label class="flex items-center gap-2 text-sm font-bold text-ink">
          <input v-model="notificationPreferences.fundamentalEnabled" type="checkbox" class="h-4 w-4 accent-primary" @change="saveNotificationPreferences()">
          Fundamental Daily
        </label>
        <label class="flex items-center gap-2 text-sm font-bold text-ink">
          <input v-model="notificationPreferences.scheduleEnabled" type="checkbox" class="h-4 w-4 accent-primary" @change="saveNotificationPreferences()">
          Jadwal belajar
        </label>
      </div>

      <div class="grid gap-3 sm:grid-cols-2">
        <label class="text-xs font-bold uppercase text-ink">Pengingat pertama
          <input v-model="notificationPreferences.firstReminderTime" type="time" class="mt-1 h-11 w-full rounded-lg border-2 border-ink/25 bg-surface-container px-3 text-sm normal-case" @change="normalizeSecondReminder(); saveNotificationPreferences()">
        </label>
        <label class="text-xs font-bold uppercase text-ink">Pengingat kedua
          <input v-model="notificationPreferences.secondReminderTime" type="time" max="20:00" class="mt-1 h-11 w-full rounded-lg border-2 border-ink/25 bg-surface-container px-3 text-sm normal-case" @change="normalizeSecondReminder(); saveNotificationPreferences()">
        </label>
        <label class="text-xs font-bold uppercase text-ink sm:col-span-2">Zona waktu
          <input v-model="notificationPreferences.timezone" maxlength="80" class="mt-1 h-11 w-full rounded-lg border-2 border-ink/25 bg-surface-container px-3 text-sm normal-case" @change="saveNotificationPreferences()">
        </label>
      </div>
      <p class="text-xs leading-relaxed text-ink-muted">
        Notifikasi hanya dapat diterima setelah izin browser diberikan dan perangkat mendukung Web Push. Pengingat kedua dibatasi maksimal pukul 20.00.
      </p>
      <p v-if="notificationTestMessage" role="status" class="rounded-lg border border-ink/15 bg-surface-container-low px-3 py-2 text-sm text-ink">{{ notificationTestMessage }}</p>
      <div class="grid gap-2 sm:grid-cols-3">
        <button type="button" :disabled="notificationBusy" class="min-h-11 rounded-lg border-2 border-ink bg-primary px-3 text-xs font-bold uppercase text-on-primary disabled:opacity-50" @click="enableNotifications">
          <LoaderCircle v-if="notificationBusy" class="mr-1 inline h-4 w-4 animate-spin" />
          Aktifkan Notifikasi
        </button>
        <button type="button" :disabled="notificationBusy" class="min-h-11 rounded-lg border-2 border-ink bg-surface-container px-3 text-xs font-bold uppercase text-ink disabled:opacity-50" @click="disableNotifications">
          <BellOff class="mr-1 inline h-4 w-4" /> Nonaktifkan
        </button>
        <button type="button" :disabled="notificationTestBusy || !notificationSystemEnabled" class="min-h-11 rounded-lg border-2 border-ink bg-surface px-3 text-xs font-bold uppercase text-ink disabled:opacity-50" @click="testNotification">
          <LoaderCircle v-if="notificationTestBusy" class="mr-1 inline h-4 w-4 animate-spin" />
          Uji Notifikasi
        </button>
      </div>
    </section>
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
</template>
