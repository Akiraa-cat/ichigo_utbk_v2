import { createError, defineEventHandler, readBody } from 'h3'
import { suggestKataBakuPairs } from '../../services/kata-baku-assist'
import { requireAuthSession } from '../../utils/auth-session'
import { normalizeKataBakuWord } from '../../utils/kata-baku'

export default defineEventHandler(async (event) => {
  await requireAuthSession(event)
  const body: unknown = await readBody(event)
  const rawWords = body && typeof body === 'object' && !Array.isArray(body)
    ? (body as Record<string, unknown>).words
    : undefined
  if (typeof rawWords !== 'string' || rawWords.length > 5000) {
    throw createError({ statusCode: 400, statusMessage: 'Masukkan kata dengan panjang maksimal 5.000 karakter.' })
  }
  const words = [...new Set(rawWords
    .split(/[\n,;]+/)
    .map(word => word.trim().replace(/\s+/g, ' '))
    .filter(Boolean)
    .filter((word, index, list) => list.findIndex(item =>
      normalizeKataBakuWord(item) === normalizeKataBakuWord(word),
    ) === index))]
  if (!words.length || words.length > 20 || words.some(word => word.length > 200)) {
    throw createError({ statusCode: 400, statusMessage: 'Masukkan 1 sampai 20 kata, masing-masing maksimal 200 karakter.' })
  }
  const items = await suggestKataBakuPairs(words)
  return {
    items: items.map((item, index) => ({
      ...item,
      wordForms: item.nonstandardWord
        ? [{ word: item.nonstandardWord, classification: 'needs_review' as const }]
        : [],
      kbbiReference: '',
      reviewStatus: 'review_required' as const,
      sourceNote: 'Saran AI; KBBI belum diperiksa langsung. Perlu verifikasi manual sebelum klasifikasi digunakan.',
      proposalId: `${index}-${normalizeKataBakuWord(item.standardWord)}`,
    })),
    verificationNotice: 'AI tidak melakukan pencarian KBBI langsung. Periksa sumber secara manual; confidence bukan verifikasi.',
  }
})
