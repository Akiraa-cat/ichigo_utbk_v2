<script setup>
import { computed, onMounted, ref } from 'vue'
import { useAuthSession } from '~/composables/useAuthSession'

definePageMeta({ layout: false })

const step = ref(0)
const saving = ref(false)
const loadingProfile = ref(true)
const errorMessage = ref('')
const choice1 = ref({ institutionId: null, institutionName: '', programId: null, programName: '' })
const choice2 = ref({ institutionId: null, institutionName: '', programId: null, programName: '' })
const targetScore = ref(null)
const steps = ['Welcome', 'University', 'Target Score']
const { refreshSession } = useAuthSession()

onMounted(async () => {
  try {
    const data = await $fetch('/api/profile')
    if (data.profile.choice1?.institutionId && data.profile.choice1?.programId) {
      choice1.value = { ...data.profile.choice1 }
    }
    if (data.profile.choice2?.institutionId && data.profile.choice2?.programId) {
      choice2.value = { ...data.profile.choice2 }
    }
    if (data.profile.targetScore !== null && data.profile.targetScore !== undefined) {
      targetScore.value = Number(data.profile.targetScore)
    }
  } catch (error) {
    errorMessage.value = error?.data?.message || 'Data setup lama gagal dimuat. Coba muat ulang halaman.'
  } finally {
    loadingProfile.value = false
  }
})

const secondChoiceIsEmpty = computed(() =>
  !choice2.value.institutionId && !choice2.value.programId &&
  !choice2.value.institutionName && !choice2.value.programName,
)
const choicesValid = computed(() => {
  const firstIsValid = Boolean(choice1.value.institutionId && choice1.value.programId)
  const secondIsValid = secondChoiceIsEmpty.value ||
    Boolean(choice2.value.institutionId && choice2.value.programId)
  return firstIsValid && secondIsValid
})
const scoreValid = computed(() =>
  Number.isInteger(targetScore.value) && targetScore.value >= 100 && targetScore.value <= 1000,
)
const currentValid = computed(() =>
  step.value === 0 || (step.value === 1 ? choicesValid.value : choicesValid.value && scoreValid.value),
)

function continueSetup() {
  if (saving.value || loadingProfile.value || !currentValid.value) return
  if (step.value < steps.length - 1) {
    step.value++
    errorMessage.value = ''
    return
  }
  void finishSetup()
}

async function finishSetup() {
  if (saving.value || !choicesValid.value || !scoreValid.value) return
  saving.value = true
  errorMessage.value = ''
  try {
    await $fetch('/api/profile', {
      method: 'PUT',
      body: {
        universityChoice1Id: choice1.value.institutionId,
        studyProgramChoice1Id: choice1.value.programId,
        universityChoice2Id: choice2.value.institutionId,
        studyProgramChoice2Id: choice2.value.programId,
        targetScore: targetScore.value,
        onboardingCompleted: true,
      },
    })
    const activeSession = await refreshSession(true)
    if (!activeSession?.user?.onboardingCompleted) {
      throw new Error('Status setup belum tersinkron dengan sesi.')
    }
    await navigateTo('/')
  } catch (error) {
    errorMessage.value = error?.data?.message || 'Gagal menyimpan setup. Silakan coba lagi.'
  } finally {
    saving.value = false
  }
}
</script>

<template>
  <main class="min-h-screen bg-paper px-4 py-8 flex justify-center">
    <div class="w-full max-w-2xl self-start border-2 border-ink bg-surface p-5 sm:p-7 manga-shadow">
      <nav aria-label="Progress setup" class="grid grid-cols-3 gap-2">
        <div
          v-for="(label, index) in steps"
          :key="label"
          class="border-b-2 pb-2 text-[10px] sm:text-xs font-bold uppercase tracking-wide"
          :class="index <= step ? 'border-primary text-primary' : 'border-ink/15 text-ink-muted'"
        >
          0{{ index + 1 }} {{ label }}
        </div>
      </nav>

      <section v-if="step === 0" class="pt-8">
        <p class="text-xs font-bold uppercase tracking-widest text-primary">ICHIGO UTBK</p>
        <h1 class="mt-2 font-bebas text-5xl sm:text-6xl text-ink">Welcome to Ichigo.</h1>
        <p class="mt-2 font-condensed text-2xl text-ink">Let's prepare your next chapter.</p>
        <p class="mt-4 max-w-lg text-sm leading-relaxed text-ink-muted">
          Sebelum mulai belajar, pilih perguruan tinggi dan program studi impianmu, lalu tentukan target nilai UTBK.
        </p>
        <p v-if="loadingProfile" role="status" class="mt-4 text-xs text-ink-muted">Memuat data setup...</p>
        <p v-if="errorMessage" role="alert" class="mt-4 text-sm text-primary">{{ errorMessage }}</p>
        <button
          type="button"
          :disabled="loadingProfile"
          class="mt-8 w-full sm:w-auto px-7 py-3 border-2 border-ink rounded-lg bg-primary text-on-primary font-bold manga-shadow-sm disabled:cursor-wait disabled:opacity-60"
          @click="continueSetup"
        >
          {{ loadingProfile ? 'MEMUAT...' : 'LANJUTKAN' }}
        </button>
      </section>

      <form v-else class="pt-6 flex flex-col gap-5" @submit.prevent="continueSetup">
        <template v-if="step === 1">
          <header>
            <p class="text-xs font-bold uppercase tracking-widest text-primary">02 / PILIHAN TUJUAN</p>
            <h1 class="mt-1 font-bebas text-4xl text-ink">Pilih perguruan tinggi.</h1>
            <p class="mt-1 text-sm text-ink-muted">Pilihan pertama wajib. Pilihan kedua boleh dikosongkan.</p>
          </header>

          <TargetChoicePicker
            id="onboarding-choice-1"
            v-model="choice1"
            title="Pilihan pertama (wajib)"
          />
          <div class="border-t border-ink/15 pt-4">
            <TargetChoicePicker
              id="onboarding-choice-2"
              v-model="choice2"
              title="Pilihan kedua (opsional)"
              optional
            />
          </div>
          <p class="text-xs leading-relaxed text-ink-muted">
            Referensi perguruan tinggi dan program studi: PDDikti, data tahun ajaran 2024. Dataset sumber tidak menyediakan data fakultas.
          </p>
          <p v-if="!choicesValid" role="status" class="text-xs text-primary">
            Pilih perguruan tinggi dan program studi pada pilihan pertama. Pilihan kedua harus lengkap atau dikosongkan.
          </p>
        </template>

        <template v-else>
          <header>
            <p class="text-xs font-bold uppercase tracking-widest text-primary">03 / TARGET NILAI</p>
            <h1 class="mt-1 font-bebas text-4xl text-ink">Target nilaimu berapa nih?</h1>
          </header>

          <section class="border-2 border-ink rounded-xl bg-surface-container p-4">
            <p class="text-xs font-bold uppercase tracking-wide text-ink-muted">Pilihan pertama</p>
            <h2 class="mt-1 font-condensed text-xl font-bold text-ink">{{ choice1.institutionName }}</h2>
            <p class="text-sm text-ink-muted">{{ choice1.programName }}</p>
          </section>

          <section class="border-2 border-ink rounded-xl bg-surface p-4">
            <div class="flex flex-wrap items-center justify-between gap-2">
              <h2 class="font-condensed text-xl font-bold uppercase text-ink">Referensi SNBT 2026</h2>
              <a
                href="https://snpmb.id/utbk-snbt/daya-tampung-snbt"
                target="_blank"
                rel="noopener noreferrer"
                class="text-xs font-bold text-primary underline underline-offset-2"
              >
                SUMBER RESMI
              </a>
            </div>
            <p class="mt-3 text-sm text-ink-muted">
              Statistik per program studi belum tersedia pada referensi lokal yang dapat diverifikasi.
              Halaman SNPMB memuat data daya tampung, tetapi data program belum dapat diakses melalui publikasi unduhan terbuka saat audit.
            </p>
            <ul class="mt-3 flex flex-col gap-1 text-sm text-ink">
              <li>Nilai UTBK minimum: belum tersedia dari sumber resmi yang dapat diverifikasi.</li>
              <li>Daya tampung dan peminat program ini: belum tersedia untuk ditampilkan.</li>
            </ul>
            <p class="mt-3 text-xs leading-relaxed text-ink-muted">
              Kami tidak mengestimasi atau meminta AI menebak angka. Data historis bukan jaminan kelulusan.
            </p>
          </section>

          <label class="flex flex-col gap-1.5 text-xs font-bold uppercase text-ink">
            Target nilai UTBK (100–1000)
            <input
              v-model.number="targetScore"
              type="number"
              min="100"
              max="1000"
              step="1"
              inputmode="numeric"
              required
              class="w-full border border-ink/30 rounded-lg px-3 py-3 bg-surface-container text-base"
            >
          </label>
        </template>

        <p v-if="errorMessage" role="alert" class="text-sm text-primary">{{ errorMessage }}</p>
        <div class="flex gap-3 pt-1">
          <button
            type="button"
            :disabled="saving"
            class="px-5 py-3 border-2 border-ink rounded-lg bg-surface-container font-bold disabled:opacity-50"
            @click="step--; errorMessage = ''"
          >
            KEMBALI
          </button>
          <button
            type="submit"
            :disabled="saving || !currentValid"
            class="flex-1 px-5 py-3 border-2 border-ink rounded-lg bg-primary text-on-primary font-bold disabled:cursor-not-allowed disabled:opacity-50"
          >
            {{ step < steps.length - 1 ? 'LANJUT' : saving ? 'MENYIMPAN...' : 'SELESAIKAN SETUP' }}
          </button>
        </div>
      </form>
    </div>
  </main>
</template>
