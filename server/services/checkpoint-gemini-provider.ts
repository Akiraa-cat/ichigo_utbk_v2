import { createError } from 'h3'
import { getGeminiConfig } from './vocabulary-enrichment'

export type CheckpointGeminiProviderName = 'gemini-primary' | 'gemini-backup'

export interface CheckpointGeminiProvider {
  name: CheckpointGeminiProviderName
  apiKey: string
  model: string
}

export class CheckpointGeminiRequestError extends Error {
  constructor(
    message: string,
    readonly provider: CheckpointGeminiProvider,
    readonly retryable: boolean,
    readonly statusCode: number | null,
  ) {
    super(message)
    this.name = 'CheckpointGeminiRequestError'
  }
}

export class CheckpointProvidersUnavailableError extends Error {
  constructor(readonly providerErrors: CheckpointGeminiRequestError[]) {
    super('Gemini Primary dan Backup sedang tidak tersedia.')
    this.name = 'CheckpointProvidersUnavailableError'
  }
}

export interface CheckpointGeminiRequestOptions {
  fetchImpl?: typeof fetch
  sleepImpl?: (milliseconds: number) => Promise<void>
  timeoutMs?: number
  maxAttempts?: number
  responseSchema?: Record<string, unknown>
}

const DEFAULT_TIMEOUT_MS = 120_000
const DEFAULT_MAX_ATTEMPTS = 3
const DEFAULT_RETRY_DELAY_MS = 400

function sleep(milliseconds: number) {
  return new Promise<void>(resolve => setTimeout(resolve, milliseconds))
}

export function getCheckpointGeminiProviders(): {
  primary: CheckpointGeminiProvider
  backup: CheckpointGeminiProvider | null
} {
  const primaryConfig = getGeminiConfig()
  if (!primaryConfig.apiKey) {
    throw createError({
      statusCode: 503,
      statusMessage: 'Gemini Primary belum dikonfigurasi. Isi GEMINI_API_KEY untuk mengaktifkan Concept Checkpoint.',
    })
  }

  const backupApiKey = String(process.env.GEMINI_BACKUP_API_KEY || '').trim()
  const backupModel = String(process.env.GEMINI_BACKUP_MODEL || '').trim() || primaryConfig.model
  return {
    primary: { name: 'gemini-primary', ...primaryConfig },
    backup: backupApiKey
      ? { name: 'gemini-backup', apiKey: backupApiKey, model: backupModel }
      : null,
  }
}

export async function requestCheckpointGemini(
  provider: CheckpointGeminiProvider,
  prompt: string,
  options: CheckpointGeminiRequestOptions = {},
): Promise<unknown> {
  const fetchImpl = options.fetchImpl || fetch
  const sleepImpl = options.sleepImpl || sleep
  const timeoutMs = options.timeoutMs ?? DEFAULT_TIMEOUT_MS
  const maxAttempts = options.maxAttempts ?? DEFAULT_MAX_ATTEMPTS

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const controller = new AbortController()
    const timeout = setTimeout(() => controller.abort(), timeoutMs)
    try {
      const response = await fetchImpl(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(provider.model)}:generateContent`,
        {
          method: 'POST',
          headers: {
            'content-type': 'application/json',
            'x-goog-api-key': provider.apiKey,
          },
          signal: controller.signal,
          body: JSON.stringify({
            contents: [{ parts: [{ text: prompt }] }],
            generationConfig: {
              responseMimeType: 'application/json',
              temperature: 0.15,
              maxOutputTokens: 8192,
              ...(options.responseSchema ? { responseSchema: options.responseSchema } : {}),
            },
          }),
        },
      )

      if (response.ok) {
        try {
          return await response.json()
        } catch {
          throw new CheckpointGeminiRequestError(
            `${provider.name} mengirim respons yang tidak dapat dibaca.`,
            provider,
            false,
            response.status,
          )
        }
      }

      const retryable = response.status === 408 || response.status === 429 || response.status >= 500
      if (!retryable) {
        const detail = response.status === 400
          ? 'Periksa format permintaan dan konfigurasi model.'
          : response.status === 401 || response.status === 403
            ? 'Periksa API key dan izin Gemini pada Google Cloud project.'
            : response.status === 404
              ? 'Periksa nama model yang dikonfigurasi.'
              : 'Periksa konfigurasi Gemini.'
        throw new CheckpointGeminiRequestError(
          `${provider.name} menolak permintaan (HTTP ${response.status}). ${detail}`,
          provider,
          false,
          response.status,
        )
      }

      const error = new CheckpointGeminiRequestError(
        `${provider.name} sementara gagal (HTTP ${response.status}).`,
        provider,
        true,
        response.status,
      )
      if (attempt === maxAttempts) throw error
      await sleepImpl(DEFAULT_RETRY_DELAY_MS * 2 ** (attempt - 1))
    } catch (error) {
      if (error instanceof CheckpointGeminiRequestError) throw error
      const timedOut = controller.signal.aborted
        || (error instanceof Error && error.name === 'AbortError')
      const requestError = new CheckpointGeminiRequestError(
        timedOut
          ? `${provider.name} melewati batas waktu.`
          : `${provider.name} tidak dapat dijangkau.`,
        provider,
        true,
        null,
      )
      if (attempt === maxAttempts) throw requestError
      await sleepImpl(DEFAULT_RETRY_DELAY_MS * 2 ** (attempt - 1))
    } finally {
      clearTimeout(timeout)
    }
  }

  throw new CheckpointGeminiRequestError(
    `${provider.name} gagal setelah beberapa percobaan.`,
    provider,
    true,
    null,
  )
}
