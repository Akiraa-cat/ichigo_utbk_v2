import { computed, onMounted, ref } from 'vue'
import { groupKataBakuPairs } from '~/utils/kataBaku.js'

export function useKataBakuLibrary() {
  const pairs = ref([])
  const loading = ref(true)
  const error = ref('')
  const groups = computed(() => groupKataBakuPairs(pairs.value))

  async function load() {
    loading.value = true
    error.value = ''
    try {
      pairs.value = await $fetch('/api/kata-baku')
    } catch (requestError) {
      error.value = requestError?.data?.statusMessage || 'Kartu kata baku gagal dimuat.'
    } finally {
      loading.value = false
    }
  }

  onMounted(load)
  return { pairs, groups, loading, error, reload: load }
}
