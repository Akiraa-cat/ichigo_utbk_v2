import { computed, toRefs, watch } from 'vue'
import { createRequestId as makeRequestId } from '~/utils/requestId'
import { useAuthSession } from '~/composables/useAuthSession'

const appDataInFlight = new WeakMap()
const APP_DATA_TIMEOUT_MS = 35000
const SUBTEST_CODES = ['PU', 'PPU', 'PBM', 'PK', 'LBI', 'LBE', 'PM']
const TAB_PATHS = {
  beranda: '/',
  nilai: '/nilai',
  agenda: '/agenda',
  jadwal: '/jadwal',
  materi: '/materi',
  data: '/data',
}

function emptyState() {
  return {
    applications: [],
    platforms: [],
    tryouts: [],
    sessions: [],
    schedules: {},
    scheduleEntries: [],
    activityTypes: [],
    settings: {
      targetDate: '',
      targetScore: null,
      targetUniversity: '',
      targetMajor: '',
      targetChoices: [],
      focusSubtests: [],
      dailyTargetMinutes: null,
      pomodoroMinutes: null,
      timezone: '',
    },
  }
}

const toNumberOrNull = (value) => {
  if (value === '' || value === null || value === undefined) return null
  const number = Number(value)
  return Number.isFinite(number) ? number : null
}

function mapSettings(rawSettings) {
  const targetChoices = [
    {
      institutionId: rawSettings.choice_1_institution_id || null,
      institutionName: rawSettings.choice_1_institution || rawSettings.target_university || '',
      programId: rawSettings.choice_1_program_id || null,
      programName: rawSettings.choice_1_program || rawSettings.target_major || '',
    },
    {
      institutionId: rawSettings.choice_2_institution_id || null,
      institutionName: rawSettings.choice_2_institution || '',
      programId: rawSettings.choice_2_program_id || null,
      programName: rawSettings.choice_2_program || '',
    },
  ].filter((choice) => choice.institutionName && choice.programName)

  return {
    targetDate: rawSettings.exam_date || '',
    targetScore: toNumberOrNull(rawSettings.target_score),
    targetUniversity: targetChoices[0]?.institutionName || rawSettings.target_university || '',
    targetMajor: targetChoices[0]?.programName || rawSettings.target_major || '',
    targetChoices,
    focusSubtests: String(rawSettings.focus_subtests || '')
      .split(',')
      .map((code) => code.trim())
      .filter(Boolean),
    dailyTargetMinutes: toNumberOrNull(rawSettings.daily_study_target),
    pomodoroMinutes: toNumberOrNull(rawSettings.preferred_session_duration),
    timezone: rawSettings.timezone || '',
  }
}

function mapData(data) {
  const applications = data.applications.map((item) => ({
    id: item.application_id,
    name: item.application_name,
    colorHex: item.chart_color,
  }))
  const applicationById = new Map(applications.map((item) => [item.id, item]))
  const activityTypes = data.activityTypes
    .filter((item) => String(item.is_active).toUpperCase() !== 'FALSE')
    .sort((a, b) => Number(a.sort_order || 0) - Number(b.sort_order || 0))
    .map((item) => ({
      code: item.activity_code,
      name: item.activity_name,
      backgroundColor: item.background_color,
      textColor: item.text_color,
      sortOrder: Number(item.sort_order || 0),
    }))
  const schedules = {}
  const scheduleEntries = data.schedules

  scheduleEntries.forEach((item) => {
    if (!schedules[item.schedule_date]) {
      schedules[item.schedule_date] = { date: item.schedule_date, activities: [] }
    }
    schedules[item.schedule_date].activities.push(item.activity_code)
  })

  const settings = mapSettings(data.settings)
  const tryouts = data.tryouts.map((item) => ({
    id: item.tryout_id,
    applicationId: item.application_id,
    applicationName: applicationById.get(item.application_id)?.name,
    applicationColor: applicationById.get(item.application_id)?.colorHex,
    title: item.tryout_name,
    date: item.tryout_date,
    averageScore: toNumberOrNull(item.overall_score),
    scores: Object.fromEntries(
      SUBTEST_CODES.map((code) => [code, toNumberOrNull(item[code])]),
    ),
    notes: item.notes || '',
  }))
  const sessions = data.sessions.map((item) => ({
    id: item.session_id,
    date: item.study_date,
    startTime: item.start_time,
    durationMinutes: toNumberOrNull(item.duration_minutes),
    subtests: item.subtests,
    notes: item.notes || '',
  }))

  return {
    applications,
    platforms: applications,
    tryouts,
    sessions,
    schedules,
    scheduleEntries,
    activityTypes,
    settings,
  }
}

export function useApp() {
  const nuxtApp = useNuxtApp()
  const state = useState('ichigo-app-state', emptyState)
  const { session, clearSession } = useAuthSession()
  const currentRoute = useRoute()
  const initialized = useState('ichigo-app-initialized', () => false)
  const loadedForUserId = useState('ichigo-app-loaded-for-user', () => null)
  const isLoadingSkeleton = useState('ichigo-app-loading', () => true)
  const isRefreshing = useState('ichigo-app-refreshing', () => false)
  const dataError = useState('ichigo-app-error', () => '')
  const canRetryDataError = useState('ichigo-app-can-retry', () => false)
  const refreshError = useState('ichigo-app-refresh-error', () => '')
  const loadRequestId = useState('ichigo-app-load-request', () => 0)
  const pendingRequestIds = useState('ichigo-pending-request-ids', () => ({}))
  const activeTab = useState(
    'ichigo-active-tab',
    () => currentRoute.path.startsWith('/memori')
      ? 'beranda'
      : Object.keys(TAB_PATHS).find((tab) => TAB_PATHS[tab] === currentRoute.path) || 'beranda',
  )
  const toasts = useState('ichigo-toasts', () => [])
  const confirmDialog = useState('ichigo-confirm-dialog', () => null)
  const isAddPlatformOpen = useState('ichigo-add-platform-open', () => false)
  const editingApplication = useState('ichigo-edit-application', () => null)
  const route = computed(() => {
    if (currentRoute.path === '/kalkulator') return { type: 'calculator' }
    if (currentRoute.path === '/settings') return { type: 'settings' }
    if (currentRoute.path.startsWith('/kata-baku')) return { type: 'kata_baku' }
    if (currentRoute.path === '/vocabularies/tulis') return { type: 'vocabulary_form' }
    if (currentRoute.path.startsWith('/vocabularies')) return { type: 'vocabulary' }
    if (currentRoute.path === '/memori') return { type: 'tab', tab: 'beranda' }
    if (currentRoute.path === '/memori/tulis') return { type: 'note_form' }
    if (currentRoute.path.startsWith('/memori/')) return { type: 'note_detail' }
    if (currentRoute.path === '/agenda/session') {
      return {
        type: 'study_form',
        date: currentRoute.query.date,
        sessionId: currentRoute.query.sessionId,
      }
    }
    if (currentRoute.path === '/nilai/tryout') {
      return { type: 'tryout_form', tryoutId: currentRoute.query.tryoutId }
    }
    return {
      type: 'tab',
      tab: Object.keys(TAB_PATHS).find((tab) => TAB_PATHS[tab] === currentRoute.path) || 'beranda',
    }
  })
  const toastTimers = new Map()
  const fields = toRefs(state.value)

  watch(
    () => currentRoute.path,
    () => {
      if (route.value.tab) activeTab.value = route.value.tab
      else if (currentRoute.path.startsWith('/memori')) activeTab.value = 'beranda'
      if (import.meta.client) window.scrollTo({ top: 0, behavior: 'smooth' })
    },
  )

  function dismissToast(id) {
    toasts.value = toasts.value.filter((toast) => toast.id !== id)
    clearTimeout(toastTimers.get(id))
    toastTimers.delete(id)
  }

  function pushToast(toast) {
    const id = `toast-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`
    toasts.value = [...toasts.value.slice(-2), { ...toast, id }]
    if (toast.type !== 'error') {
      toastTimers.set(id, setTimeout(() => dismissToast(id), toast.type === 'warning' ? 6000 : 3600))
    }
  }

  function requestFingerprint(params) {
    return JSON.stringify(params)
  }

  function getRequestId(action, params) {
    const fingerprint = requestFingerprint(params)
    const existing = pendingRequestIds.value[action]
    if (existing?.fingerprint === fingerprint) return existing.requestId
    const requestId = makeRequestId()
    pendingRequestIds.value = {
      ...pendingRequestIds.value,
      [action]: { fingerprint, requestId },
    }
    return requestId
  }

  function completeRequestId(action, params) {
    const current = pendingRequestIds.value[action]
    if (!current || current.fingerprint !== requestFingerprint(params)) return
    const next = { ...pendingRequestIds.value }
    delete next[action]
    pendingRequestIds.value = next
  }

  function resetData() {
    loadRequestId.value++
    Object.assign(state.value, emptyState())
    initialized.value = false
    loadedForUserId.value = null
    isLoadingSkeleton.value = true
    isRefreshing.value = false
    dataError.value = ''
    refreshError.value = ''
    canRetryDataError.value = false
  }

  async function performLoadData(userId) {
    const requestId = ++loadRequestId.value
    const initialLoad = !initialized.value || loadedForUserId.value !== userId
    const requestStartedAt = Date.now()
    if (initialLoad) dataError.value = ''
    else refreshError.value = ''
    canRetryDataError.value = false
    isLoadingSkeleton.value = initialLoad
    isRefreshing.value = !initialLoad
    try {
      const fetchStartedAt = Date.now()
      const data = await $fetch('/api/app-data', { timeout: APP_DATA_TIMEOUT_MS })
      const fetchDuration = Date.now() - fetchStartedAt
      if (requestId !== loadRequestId.value || session.value?.user?.id !== userId) return false
      const mappingStartedAt = Date.now()
      const mappedData = mapData(data)
      const mappingDuration = Date.now() - mappingStartedAt
      Object.assign(state.value, mappedData)
      initialized.value = true
      loadedForUserId.value = userId
      dataError.value = ''
      refreshError.value = ''
      canRetryDataError.value = false
      console.info('[APP-DATA-CLIENT]', JSON.stringify({
        status: 'success',
        total_duration_ms: Date.now() - requestStartedAt,
        fetch_duration_ms: fetchDuration,
        mapping_duration_ms: mappingDuration,
        counts: {
          applications: data.applications.length,
          tryouts: data.tryouts.length,
          sessions: data.sessions.length,
          activity_types: data.activityTypes.length,
          schedules: data.schedules.length
        }
      }))
      return true
    } catch (error) {
      if (requestId !== loadRequestId.value) return false
      const statusCode = Number(error?.statusCode || error?.status || error?.response?.status)
      if (statusCode === 401) {
        clearSession()
        if (import.meta.client) await navigateTo('/login')
        return false
      }
      canRetryDataError.value = !statusCode || [408, 429, 502, 503, 504].includes(statusCode)
      console.warn('[APP-DATA-CLIENT]', JSON.stringify({
        status: 'error',
        total_duration_ms: Date.now() - requestStartedAt,
        status_code: statusCode || null
      }))
      const message = error?.data?.statusMessage || error?.statusMessage || error?.message || 'Data gagal dimuat.'
      if (initialLoad) dataError.value = message
      else refreshError.value = message
      return false
    } finally {
      if (requestId === loadRequestId.value) {
        isLoadingSkeleton.value = false
        isRefreshing.value = false
      }
    }
  }

  function loadData(force = true) {
    const userId = session.value?.user?.id
    if (!userId) return Promise.resolve(false)
    if (!force && initialized.value && loadedForUserId.value === userId) return Promise.resolve(true)

    const existing = appDataInFlight.get(nuxtApp)
    if (existing?.userId === userId) return existing.promise

    const entry = { userId, promise: null }
    entry.promise = performLoadData(userId).finally(() => {
      if (appDataInFlight.get(nuxtApp) === entry) appDataInFlight.delete(nuxtApp)
    })
    appDataInFlight.set(nuxtApp, entry)
    return entry.promise
  }

  async function mutate(action, params) {
    try {
      const response = await requestMutation(action, params)
      const applied = applyMutationResult(action, params, response)
      if (!applied) await loadData()
      return true
    } catch (error) {
      const message = error?.data?.statusMessage || error?.statusMessage || error?.message || 'Perubahan gagal disimpan.'
      pushToast({ type: 'error', title: 'Gagal Menyimpan', subtitle: message })
      return false
    }
  }

  async function requestMutation(action, params) {
    const requestId = getRequestId(action, params)
    const body = { action, ...params, request_id: requestId }
    const result = await $fetch('/api/mutations', {
      method: 'POST',
      body,
      timeout: 30000,
    })
    completeRequestId(action, params)
    return result
  }

  function applyMutationResult(action, params, response) {
    if (action === 'saveSession' && response?.session_id) {
      const saved = {
        id: response.session_id,
        date: response.study_date,
        startTime: response.start_time,
        durationMinutes: toNumberOrNull(response.duration_minutes),
        subtests: response.subtests || [],
        notes: response.notes || '',
      }
      state.value.sessions = [
        ...state.value.sessions.filter((item) => item.id !== saved.id),
        saved,
      ]
      return true
    }

    if (action === 'deleteSession') {
      state.value.sessions = state.value.sessions.filter((item) => item.id !== params.session_id)
      return true
    }

    if (action === 'saveTryout' && response?.tryout_id) {
      const application = state.value.applications.find(
        (item) => item.id === response.application_id,
      )
      const saved = {
        id: response.tryout_id,
        applicationId: response.application_id,
        applicationName: application?.name,
        applicationColor: application?.colorHex,
        title: response.tryout_name,
        date: response.tryout_date,
        averageScore: toNumberOrNull(response.overall_score),
        scores: Object.fromEntries(
          SUBTEST_CODES.map((code) => [code, toNumberOrNull(response[code])]),
        ),
        notes: response.notes || '',
      }
      state.value.tryouts = [
        ...state.value.tryouts.filter((item) => item.id !== saved.id),
        saved,
      ]
      return true
    }

    if (action === 'deleteTryout') {
      state.value.tryouts = state.value.tryouts.filter((item) => item.id !== params.tryout_id)
      return true
    }

    if (action === 'saveApplication' && response?.application_id) {
      const saved = {
        id: response.application_id,
        name: response.application_name,
        colorHex: response.chart_color,
      }
      const applications = [
        ...state.value.applications.filter((item) => item.id !== saved.id),
        saved,
      ]
      state.value.applications = applications
      state.value.platforms = applications
      state.value.tryouts = state.value.tryouts.map((tryout) => {
        const application = applications.find((item) => item.id === tryout.applicationId)
        return {
          ...tryout,
          applicationName: application?.name,
          applicationColor: application?.colorHex,
        }
      })
      return true
    }

    if (action === 'deleteApplication') {
      const applications = state.value.applications.filter((item) => item.id !== params.application_id)
      state.value.applications = applications
      state.value.platforms = applications
      state.value.tryouts = state.value.tryouts.map((tryout) => (
        tryout.applicationId === params.application_id
          ? { ...tryout, applicationName: undefined, applicationColor: undefined }
          : tryout
      ))
      return true
    }

    if (action === 'saveSettings' && response) {
      state.value.settings = mapSettings(response)
      return true
    }
    return false
  }

  function rebuildScheduleIndex() {
    const schedules = {}
    state.value.scheduleEntries.forEach((entry) => {
      if (!schedules[entry.schedule_date]) {
        schedules[entry.schedule_date] = { date: entry.schedule_date, activities: [] }
      }
      schedules[entry.schedule_date].activities.push(entry.activity_code)
    })
    state.value.schedules = schedules
  }

  function navigateTab(tab) {
    activeTab.value = tab
    return navigateTo(TAB_PATHS[tab] || '/')
  }

  function openStudyForm(opts = {}) {
    return navigateTo({
      path: '/agenda/session',
      query: {
        ...(opts.date ? { date: opts.date } : {}),
        ...(opts.sessionId ? { sessionId: opts.sessionId } : {}),
      },
    })
  }

  function openTryoutForm(tryoutId) {
    return navigateTo({
      path: '/nilai/tryout',
      query: tryoutId ? { tryoutId } : {},
    })
  }

  function openSettings() {
    return navigateTo('/settings')
  }

  function getActivity(code) {
    return state.value.activityTypes.find((activity) => activity.code === code)
  }

  function goBackToTab() {
    return navigateTo(TAB_PATHS[activeTab.value] || '/')
  }

  async function saveSession(payload) {
    const saved = await mutate('saveSession', {
      data: {
        ...(payload.id ? { session_id: payload.id } : {}),
        study_date: payload.date,
        start_time: payload.startTime,
        duration_minutes: payload.durationMinutes,
        subtests: payload.subtests,
        notes: payload.notes,
      },
    })
    if (saved) pushToast({ type: 'success', title: 'Sesi Tersimpan', subtitle: 'Data sesi belajar tersimpan di database.' })
    return saved
  }

  async function deleteSession(id) {
    const deleted = await mutate('deleteSession', { session_id: id })
    if (deleted) pushToast({ type: 'success', title: 'Sesi Dihapus', subtitle: 'Catatan sesi belajar telah dihapus.' })
    return deleted
  }

  async function saveTryout(payload) {
    const saved = await mutate('saveTryout', {
      data: {
        ...(payload.id ? { tryout_id: payload.id } : {}),
        application_id: payload.applicationId,
        tryout_name: payload.title,
        tryout_date: payload.date,
        ...payload.scores,
        overall_score: payload.averageScore,
        notes: payload.notes,
      },
    })
    if (saved) pushToast({ type: 'success', title: 'Nilai Tersimpan', subtitle: 'Data tryout tersimpan di database.' })
    return saved
  }

  async function deleteTryout(id) {
    const deleted = await mutate('deleteTryout', { tryout_id: id })
    if (deleted) pushToast({ type: 'success', title: 'Tryout Dihapus', subtitle: 'Catatan nilai telah dihapus.' })
    return deleted
  }

  function openApplicationForm(application = null) {
    editingApplication.value = application
    isAddPlatformOpen.value = true
  }

  async function saveApplication(payload) {
    const saved = await mutate('saveApplication', {
      data: {
        ...(payload.id ? { application_id: payload.id } : {}),
        application_name: payload.name,
        chart_color: payload.colorHex,
      },
    })
    if (saved) pushToast({ type: 'success', title: 'Aplikasi Tersimpan', subtitle: 'Aplikasi tryout tersimpan di database.' })
    return saved
  }

  async function deletePlatform(id) {
    const deleted = await mutate('deleteApplication', { application_id: id })
    if (deleted) pushToast({ type: 'success', title: 'Aplikasi Dihapus', subtitle: 'Data aplikasi telah dihapus.' })
    return deleted
  }

  async function saveDaySchedule(date, activities, options = {}) {
    const currentEntries = state.value.scheduleEntries.filter((entry) => entry.schedule_date === date)
    const currentCodes = new Set(currentEntries.map((entry) => entry.activity_code))
    const selectedCodes = new Set(activities)
    try {
      const removals = currentEntries.filter((entry) => !selectedCodes.has(entry.activity_code))
      const additions = activities.filter((code) => !currentCodes.has(code))
      for (const entry of removals) {
        await requestMutation('deleteScheduleEntry', { schedule_id: entry.schedule_id })
        state.value.scheduleEntries = state.value.scheduleEntries.filter(
          (item) => item.schedule_id !== entry.schedule_id,
        )
        rebuildScheduleIndex()
      }
      for (const code of additions) {
        const saved = await requestMutation('saveScheduleEntry', {
          data: {
            schedule_date: date,
            activity_code: code,
            title: options.title || '',
            details: options.details || '',
            scheduled_time: options.scheduledTime || '',
          },
        })
        if (saved?.schedule_id) {
          state.value.scheduleEntries = [
            ...state.value.scheduleEntries.filter((item) => item.schedule_id !== saved.schedule_id),
            saved,
          ]
          rebuildScheduleIndex()
        }
      }
      pushToast({ type: 'success', title: 'Jadwal Tersimpan', subtitle: 'Perubahan jadwal tersimpan di database.' })
      return true
    } catch (error) {
      const message = error?.data?.statusMessage || error?.statusMessage || error?.message || 'Jadwal gagal disimpan.'
      pushToast({ type: 'error', title: 'Gagal Menyimpan Jadwal', subtitle: message })
      return false
    }
  }

  async function updateSettings(next) {
    const saved = await mutate('saveSettings', {
      settings: {
        exam_date: next.targetDate,
        target_score: next.targetScore,
        focus_subtests: next.focusSubtests.join(','),
        daily_study_target: next.dailyTargetMinutes,
        preferred_session_duration: next.pomodoroMinutes,
      },
    })
    if (saved) pushToast({ type: 'success', title: 'Pengaturan Tersimpan', subtitle: 'Perubahan tersimpan di database.' })
    return saved
  }

  return {
    ...fields,
    initialized,
    loadedForUserId,
    dataError,
    canRetryDataError,
    route,
    activeTab,
    navigateTab,
    openStudyForm,
    openTryoutForm,
    openSettings,
    goBackToTab,
    loadData,
    resetData,
    isRefreshing,
    refreshError,
    getActivity,
    saveSession,
    deleteSession,
    saveTryout,
    deleteTryout,
    openApplicationForm,
    editingApplication,
    saveApplication,
    deletePlatform,
    saveDaySchedule,
    updateSettings,
    toasts,
    pushToast,
    getRequestId,
    completeRequestId,
    dismissToast,
    confirmDialog,
    askConfirm: (dialog) => new Promise((resolve) => {
      confirmDialog.value = { ...dialog, resolve }
    }),
    closeConfirm: (result = false) => {
      const dialog = confirmDialog.value
      confirmDialog.value = null
      dialog?.resolve?.(result)
    },
    isAddPlatformOpen,
    setAddPlatformOpen: (open) => {
      isAddPlatformOpen.value = open
      if (!open) editingApplication.value = null
    },
    isLoadingSkeleton,
  }
}
