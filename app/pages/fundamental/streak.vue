<script setup lang="ts">
import { ArrowLeft, CalendarDays, ChevronLeft, ChevronRight, Clock3, LoaderCircle, Snowflake } from '@lucide/vue'
import StreakIcon from '~/components/fundamental/StreakIcon.vue'
import WoodenCrossIcon from '~/components/fundamental/WoodenCrossIcon.vue'

interface StreakSnapshot {
  date: string
  currentStreak: number
  longestStreak: number
  status: 'active' | 'frozen' | 'inactive'
  todayStatus: 'pending' | 'completed' | 'frozen' | 'missed'
  restore: {
    eligible: boolean
    date: string | null
    pendingDays: number
    message: string
  }
  quota: {
    month: string
    freezeUsed: number
    freezeAvailable: number
    freezeLimit: number
    restoreUsed: number
    restoreAvailable: number
    restoreLimit: number
  }
  calendar: {
    month: string
    records: { date: string; status: 'completed' | 'frozen' | 'missed' }[]
  }
  transactions: {
    type: 'freeze_used' | 'restore_used' | 'monthly_reset'
    date: string
    month: string
    createdAt: string
  }[]
}

definePageMeta({ layout: 'default' })

const snapshot = ref<StreakSnapshot | null>(null)
const loading = ref(true)
const restoring = ref(false)
const confirmationOpen = ref(false)
const errorMessage = ref('')
const noticeMessage = ref('')
const selectedDate = ref('')
const confirmationElement = ref<HTMLElement | null>(null)
const confirmButton = ref<HTMLButtonElement | null>(null)
const router = useRouter()
const route = useRoute()

function goBack() {
  const previous = router.options.history.state.back
  if (
    typeof previous === 'string'
    && previous.startsWith('/')
    && previous !== route.path
    && !['/login', '/register'].includes(previous)
  ) {
    router.back()
    return
  }
  void navigateTo('/fundamental')
}

const monthLabel = computed(() => {
  const month = snapshot.value?.calendar.month
  if (!month) return ''
  const [year, value] = month.split('-').map(Number)
  return new Intl.DateTimeFormat('id-ID', { month: 'long', year: 'numeric', timeZone: 'UTC' })
    .format(new Date(Date.UTC(year!, value! - 1, 1)))
})

const calendarDays = computed(() => {
  const month = snapshot.value?.calendar.month
  if (!month || !snapshot.value) return []
  const [year, monthNumber] = month.split('-').map(Number)
  const daysInMonth = new Date(Date.UTC(year!, monthNumber!, 0)).getUTCDate()
  const offset = (new Date(Date.UTC(year!, monthNumber! - 1, 1)).getUTCDay() + 6) % 7
  const records = new Map(snapshot.value.calendar.records.map(record => [record.date, record.status]))
  const cells: ({ date: string; day: number; status: string } | null)[] = Array(offset).fill(null)
  for (let day = 1; day <= daysInMonth; day++) {
    const date = `${month}-${String(day).padStart(2, '0')}`
    const status = records.get(date)
      ?? (date === snapshot.value.date ? 'pending' : date < snapshot.value.date ? 'missed' : 'future')
    cells.push({ date, day, status })
  }
  return cells
})

const selectedDayDescription = computed(() => {
  if (!selectedDate.value) return ''
  const selected = calendarDays.value.find(day => day?.date === selectedDate.value)
  if (!selected) return ''
  const labels: Record<string, string> = {
    completed: 'Latihan selesai',
    frozen: 'Dilindungi Streak Freeze',
    missed: 'Terlewat tanpa perlindungan',
    pending: 'Hari ini belum selesai',
    future: 'Hari mendatang',
  }
  return `${formatDate(selected.date)} · ${labels[selected.status] ?? 'Belum ada aktivitas'}`
})

async function load(month?: string) {
  loading.value = true
  errorMessage.value = ''
  try {
    const url = month ? `/api/fundamental/streak?month=${month}` : '/api/fundamental/streak'
    snapshot.value = await $fetch<StreakSnapshot>(url)
    if (!selectedDate.value) selectedDate.value = snapshot.value.date
  } catch (error) {
    errorMessage.value = error instanceof Error ? error.message : 'Data streak tidak dapat dimuat.'
  } finally {
    loading.value = false
  }
}

async function moveMonth(amount: number) {
  if (!snapshot.value || loading.value) return
  const [year, month] = snapshot.value.calendar.month.split('-').map(Number)
  const next = new Date(Date.UTC(year!, month! - 1 + amount, 1))
  const value = `${next.getUTCFullYear()}-${String(next.getUTCMonth() + 1).padStart(2, '0')}`
  if (value > snapshot.value.date.slice(0, 7)) return
  selectedDate.value = ''
  await load(value)
}

function dayClass(status: string, selected: boolean) {
  const selectedClass = selected ? 'outline outline-2 outline-ink outline-offset-1 ' : ''
  const colors: Record<string, string> = {
    completed: 'border-tertiary/50 bg-tertiary-fixed text-on-tertiary-fixed',
    frozen: 'border-blue-400 bg-blue-100 text-blue-800',
    missed: 'border-slate-400 bg-slate-200 text-slate-700',
    pending: 'border-dashed border-primary bg-surface text-primary',
    future: 'border-ink/10 bg-surface-container text-ink-muted',
  }
  return `${selectedClass}${colors[status] ?? colors.future}`
}

function dayLabel(day: { date: string; day: number; status: string }) {
  const labels: Record<string, string> = {
    completed: 'Latihan selesai',
    frozen: 'Dilindungi Freeze',
    missed: 'Terlewat tanpa perlindungan',
    pending: 'Hari ini belum selesai',
    future: 'Hari mendatang',
  }
  return `${formatDate(day.date)}: ${labels[day.status] ?? 'Belum ada aktivitas'}`
}

function formatDate(date: string) {
  return new Intl.DateTimeFormat('id-ID', { dateStyle: 'medium', timeZone: 'Asia/Jakarta' })
    .format(new Date(`${date}T12:00:00+07:00`))
}

function transactionLabel(type: StreakSnapshot['transactions'][number]['type']) {
  if (type === 'freeze_used') return 'Freeze digunakan'
  if (type === 'restore_used') return 'Restore digunakan'
  return 'Kuota bulanan diatur ulang'
}



async function confirmRestore() {
  if (restoring.value) return
  restoring.value = true
  errorMessage.value = ''
  noticeMessage.value = ''
  try {
    const result = await $fetch<{ restoredDate: string }>('/api/fundamental/streak/restore', { method: 'POST' })
    confirmationOpen.value = false
    noticeMessage.value = `Hari ${formatDate(result.restoredDate)} berhasil dilindungi dengan Streak Freeze.`
    selectedDate.value = ''
    await load(snapshot.value?.calendar.month)
  } catch (error) {
    const responseError = error as { data?: { statusMessage?: string }; statusMessage?: string }
    errorMessage.value = responseError.data?.statusMessage
      ?? responseError.statusMessage
      ?? (error instanceof Error ? error.message : 'Streak tidak dapat dipulihkan.')
    confirmationOpen.value = false
    await load(snapshot.value?.calendar.month)
  } finally {
    restoring.value = false
  }
}

watch(confirmationOpen, async (isOpen) => {
  if (isOpen) {
    await nextTick()
    confirmationElement.value?.querySelector('button')?.focus()
  } else {
    confirmButton.value?.focus()
  }
})

onMounted(() => { void load() })
</script>

<template>
  <main class="min-h-screen bg-paper px-4 pb-10 pt-[max(1.25rem,env(safe-area-inset-top))] text-ink">
    <div class="mx-auto max-w-5xl">
      <button type="button" class="mb-4 inline-flex min-h-10 items-center gap-2 rounded-lg border-2 border-ink bg-surface px-3 py-2 text-xs font-bold uppercase text-ink manga-shadow-sm hover:bg-manga-red-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary" @click="goBack">
        <ArrowLeft class="h-4 w-4" aria-hidden="true" /> Kembali
      </button>

      <section>
        <p class="flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-primary">
          <StreakIcon :status="snapshot?.status ?? 'inactive'" :size="21" />
          Konsistensi Fundamental Daily
        </p>
        <div class="mt-1 flex flex-wrap items-end justify-between gap-3">
          <h1 class="font-bebas text-5xl uppercase leading-none sm:text-6xl">Detail Streak</h1>
          <NuxtLink to="/fundamental" class="inline-flex min-h-10 items-center gap-2 rounded-full border border-ink/20 bg-surface px-4 py-2 text-xs font-bold text-ink transition-colors hover:bg-manga-red-soft focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary">
            <CalendarDays class="h-4 w-4 text-primary" aria-hidden="true" />
            Fundamental Daily
          </NuxtLink>
        </div>
        <p class="mt-3 max-w-2xl text-sm leading-relaxed text-ink-muted">
          Selesaikan 50 soal Fundamental Daily untuk menjaga streak. Jawaban benar tidak menjadi syarat; latihan yang selesai tetap dihitung.
        </p>
      </section>

      <p v-if="errorMessage" class="mt-5 rounded-lg border-2 border-error bg-error-container p-4 text-sm text-error" role="alert">{{ errorMessage }}</p>
      <p v-if="noticeMessage" class="mt-5 rounded-lg border border-tertiary/40 bg-tertiary-fixed/40 p-3 text-sm font-semibold text-on-tertiary-fixed" role="status">{{ noticeMessage }}</p>
      <div v-if="loading && !snapshot" class="mt-8 flex items-center gap-2 text-sm text-ink-muted" role="status">
        <LoaderCircle class="h-4 w-4 animate-spin" aria-hidden="true" /> Memuat detail streak...
      </div>

      <template v-if="snapshot">
        <section class="mt-5 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-4 gap-y-3 rounded-xl border-2 border-ink bg-surface p-4 manga-shadow-sm sm:p-5" aria-label="Ringkasan streak">
          <StreakIcon :status="snapshot.status" :size="48" />
          <div class="grid grid-cols-2 gap-3 sm:gap-6">
            <div>
              <p class="text-[10px] font-bold uppercase tracking-wide text-ink-muted sm:text-xs">Streak aktif</p>
              <p class="mt-0.5 font-bebas text-3xl leading-none sm:text-4xl">{{ snapshot.currentStreak }} <span class="text-base">hari</span></p>
            </div>
            <div>
              <p class="text-[10px] font-bold uppercase tracking-wide text-ink-muted sm:text-xs">Terpanjang</p>
              <p class="mt-0.5 font-bebas text-3xl leading-none sm:text-4xl">{{ snapshot.longestStreak }} <span class="text-base">hari</span></p>
            </div>
          </div>
          <p class="col-span-2 flex items-center gap-2 border-t border-ink/10 pt-3 text-xs sm:text-sm">
            <CalendarDays class="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
            {{ snapshot.todayStatus === 'completed' ? 'Latihan hari ini sudah selesai.' : 'Latihan hari ini belum selesai.' }}
            <span v-if="snapshot.status === 'frozen'" class="font-bold text-blue-700">Streak dilindungi Freeze.</span>
          </p>
        </section>

        <div class="mt-4 grid items-start gap-4 lg:grid-cols-[minmax(0,1.4fr)_minmax(18rem,0.8fr)]">
          <section class="rounded-xl border-2 border-ink bg-surface p-4 manga-shadow-sm sm:p-5" aria-labelledby="streak-calendar-title">
            <div class="flex items-center justify-between gap-3">
              <h2 id="streak-calendar-title" class="flex items-center gap-2 font-condensed text-xl font-bold uppercase">
                <CalendarDays class="h-5 w-5 text-primary" aria-hidden="true" /> {{ monthLabel }}
              </h2>
              <div class="flex shrink-0 items-center gap-1.5">
                <button type="button" class="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-ink/20 bg-paper hover:bg-surface-container" aria-label="Bulan sebelumnya" :disabled="loading" @click="moveMonth(-1)">
                  <ChevronLeft class="h-4 w-4" aria-hidden="true" />
                </button>
                <button type="button" class="inline-flex h-10 w-10 items-center justify-center rounded-lg border border-ink/20 bg-paper hover:bg-surface-container disabled:opacity-40" aria-label="Bulan berikutnya" :disabled="loading || snapshot.calendar.month >= snapshot.date.slice(0, 7)" @click="moveMonth(1)">
                  <ChevronRight class="h-4 w-4" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div class="mt-5 grid grid-cols-7 gap-1.5 text-center text-[10px] font-bold uppercase text-ink-muted sm:gap-2 sm:text-xs" aria-hidden="true">
              <span v-for="day in ['Sen', 'Sel', 'Rab', 'Kam', 'Jum', 'Sab', 'Min']" :key="day">{{ day }}</span>
            </div>
            <div class="mt-2 grid grid-cols-7 gap-1.5 sm:gap-2">
              <span v-for="(day, index) in calendarDays" :key="day?.date ?? `blank-${index}`">
                <button
                  v-if="day"
                  type="button"
                  class="flex aspect-square w-full flex-col items-center justify-center gap-1 rounded-md border text-xs font-bold transition-colors hover:brightness-95 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-primary sm:rounded-lg sm:text-sm"
                  :class="dayClass(day.status, selectedDate === day.date)"
                  :aria-label="dayLabel(day)"
                  :aria-pressed="selectedDate === day.date"
                  :title="dayLabel(day)"
                  @click="selectedDate = day.date"
                >
                  <span>{{ day.day }}</span>
                  <StreakIcon v-if="day.status === 'completed'" status="active" :size="16" />
                  <StreakIcon v-else-if="day.status === 'frozen'" status="frozen" :size="16" />
                  <StreakIcon v-else-if="day.status === 'missed'" status="inactive" :size="16" />
                  <WoodenCrossIcon v-else-if="day.status === 'pending'" :size="14" />
                  <span v-else class="h-3.5 sm:h-4" aria-hidden="true" />
                </button>
                <span v-else class="block aspect-square" aria-hidden="true" />
              </span>
            </div>

            <p v-if="selectedDayDescription" class="mt-4 min-h-11 rounded-lg border border-ink/15 bg-paper px-3 py-3 text-sm" aria-live="polite">
              {{ selectedDayDescription }}
            </p>
            <div class="mt-4 flex flex-wrap gap-x-4 gap-y-2 border-t border-ink/10 pt-3 text-xs text-ink-muted" aria-label="Keterangan kalender">
              <span class="inline-flex items-center gap-1.5"><StreakIcon status="active" :size="16" /> Selesai</span>
              <span class="inline-flex items-center gap-1.5"><StreakIcon status="frozen" :size="16" /> Dilindungi Freeze</span>
              <span class="inline-flex items-center gap-1.5"><StreakIcon status="inactive" :size="16" /> Terlewat</span>
              <span class="inline-flex items-center gap-1.5"><WoodenCrossIcon :size="14" /> Hari ini</span>
            </div>
          </section>

          <aside class="rounded-xl border-2 border-ink bg-surface p-4 manga-shadow-sm sm:p-5" aria-label="Kuota dan riwayat streak">
            <section aria-labelledby="streak-quota-title">
              <h2 id="streak-quota-title" class="font-condensed text-lg font-bold uppercase">Kuota bulan ini</h2>
              <div class="mt-3 grid grid-cols-2 gap-2">
                <div class="rounded-lg bg-blue-50 p-3">
                  <p class="text-[10px] font-bold uppercase tracking-wide text-blue-900">Freeze tersedia</p>
                  <p class="mt-1 font-bebas text-3xl leading-none text-blue-900">{{ snapshot.quota.freezeAvailable }}/{{ snapshot.quota.freezeLimit }}</p>
                  <p class="mt-1 text-[10px] text-blue-900">{{ snapshot.quota.freezeUsed }} digunakan</p>
                </div>
                <div class="rounded-lg bg-paper p-3">
                  <p class="text-[10px] font-bold uppercase tracking-wide text-ink-muted">Restore tersedia</p>
                  <p class="mt-1 font-bebas text-3xl leading-none">{{ snapshot.quota.restoreAvailable }}/{{ snapshot.quota.restoreLimit }}</p>
                  <p class="mt-1 text-[10px] text-ink-muted">{{ snapshot.quota.restoreUsed }} digunakan</p>
                </div>
              </div>
              <p class="mt-3 text-xs leading-relaxed text-ink-muted">
                Freeze otomatis memakai kuota bulan tanggal yang terlewat. Restore memakai kuota bulan saat dipakai dan hanya tersedia dalam 2 hari kalender.
              </p>
            </section>

            <section class="mt-4 border-t border-ink/10 pt-4" aria-labelledby="restore-title">
              <h2 id="restore-title" class="font-condensed text-lg font-bold uppercase">Pulihkan streak</h2>
              <p class="mt-1 text-xs leading-relaxed text-ink-muted">{{ snapshot.restore.message }}</p>
              <p v-if="snapshot.restore.eligible && snapshot.restore.pendingDays > 1" class="mt-2 text-xs font-semibold text-ink-muted">
                {{ snapshot.restore.pendingDays }} hari terlewat perlu dipulihkan; gunakan satu Freeze untuk setiap hari.
              </p>
              <button
                ref="confirmButton"
                type="button"
                class="mt-3 inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-lg border-2 border-ink px-4 text-sm font-bold uppercase transition-colors disabled:cursor-not-allowed disabled:opacity-50"
                :class="snapshot.restore.eligible ? 'bg-primary text-on-primary manga-shadow-sm hover:brightness-105' : 'bg-surface-container text-ink-muted'"
                :disabled="!snapshot.restore.eligible || restoring"
                :title="snapshot.restore.message"
                @click="confirmationOpen = true"
              >
                <Snowflake class="h-4 w-4" aria-hidden="true" />
                {{ snapshot.restore.eligible ? 'Restore Streak · 1 Freeze' : snapshot.restore.message }}
              </button>
            </section>

            <details class="mt-4 border-t border-ink/10 pt-3">
              <summary id="streak-history-title" class="cursor-pointer list-none font-condensed text-base font-bold uppercase focus-visible:outline-2 focus-visible:outline-primary">
                Riwayat Freeze & Restore
              </summary>
              <ul v-if="snapshot.transactions.length" class="mt-2 max-h-56 divide-y divide-ink/10 overflow-y-auto">
                <li v-for="(transaction, index) in snapshot.transactions" :key="`${transaction.type}-${transaction.date}-${index}`" class="flex items-center justify-between gap-3 py-2.5 text-xs">
                  <span class="flex items-center gap-2">
                    <Snowflake v-if="transaction.type !== 'monthly_reset'" class="h-4 w-4 shrink-0 text-blue-600" aria-hidden="true" />
                    <Clock3 v-else class="h-4 w-4 shrink-0 text-ink-muted" aria-hidden="true" />
                    {{ transactionLabel(transaction.type) }}
                  </span>
                  <span class="shrink-0 text-ink-muted">{{ formatDate(transaction.date) }}</span>
                </li>
              </ul>
              <p v-else class="mt-2 text-sm text-ink-muted">Belum ada penggunaan Freeze atau Restore.</p>
            </details>
          </aside>
        </div>
      </template>
    </div>
  </main>

  <div
    v-if="confirmationOpen && snapshot"
    ref="confirmationElement"
    class="fixed inset-0 z-[75] flex items-center justify-center bg-ink/65 p-4"
    role="alertdialog"
    aria-modal="true"
    aria-labelledby="restore-confirm-title"
    aria-describedby="restore-confirm-description"
    @click.self="confirmationOpen = false"
    @keydown.esc="confirmationOpen = false"
  >
    <section class="w-full max-w-sm rounded-xl border-2 border-ink bg-surface p-5 manga-shadow-lg">
      <h2 id="restore-confirm-title" class="font-bebas text-2xl uppercase text-primary">Pulihkan streak?</h2>
      <p id="restore-confirm-description" class="mt-2 text-sm leading-relaxed">
        Gunakan 1 Streak Freeze untuk melindungi hari yang terlewat pada {{ snapshot.restore.date ? formatDate(snapshot.restore.date) : '' }}.
      </p>
      <p v-if="snapshot.restore.pendingDays > 1" class="mt-2 text-xs text-ink-muted">
        Ada {{ snapshot.restore.pendingDays - 1 }} hari terlewat lain. Setiap hari memerlukan Restore dan Freeze tersendiri.
      </p>
      <p class="mt-2 text-xs font-bold text-ink-muted">{{ snapshot.quota.restoreAvailable }}/{{ snapshot.quota.restoreLimit }} Restore tersisa bulan ini.</p>
      <div class="mt-4 flex justify-end gap-2">
        <button type="button" class="min-h-10 rounded-lg border-2 border-ink bg-surface-container px-3 text-xs font-bold" :disabled="restoring" @click="confirmationOpen = false">Batal</button>
        <button type="button" class="inline-flex min-h-10 items-center gap-2 rounded-lg border-2 border-ink bg-primary px-3 text-xs font-bold text-on-primary disabled:opacity-60" :disabled="restoring" @click="confirmRestore">
          <LoaderCircle v-if="restoring" class="h-4 w-4 animate-spin" aria-hidden="true" />
          <Snowflake v-else class="h-4 w-4" aria-hidden="true" />
          {{ restoring ? 'Memulihkan...' : 'Gunakan Freeze' }}
        </button>
      </div>
    </section>
  </div>
</template>
