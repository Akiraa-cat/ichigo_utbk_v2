import { AppError } from './app-error'

const LEGACY_STATE_PREFIX = 'ichigo-utbk-legacy-json-base64:v1:'

function containsNullCharacter(value: unknown): boolean {
  if (typeof value === 'string') return value.includes('\u0000')
  if (Array.isArray(value)) return value.some(containsNullCharacter)
  if (value && typeof value === 'object') {
    return Object.entries(value).some(([key, item]) =>
      key.includes('\u0000') || containsNullCharacter(item),
    )
  }
  return false
}

export function encodeLegacyVocabularyImportState(
  rawJson: string,
  state: Record<string, unknown>,
): Record<string, unknown> | string {
  return containsNullCharacter(state)
    ? `${LEGACY_STATE_PREFIX}${Buffer.from(rawJson, 'utf8').toString('base64')}`
    : state
}

export function readVocabularyImportState(value: unknown): Record<string, unknown> {
  if (typeof value === 'string' && value.startsWith(LEGACY_STATE_PREFIX)) {
    const encoded = value.slice(LEGACY_STATE_PREFIX.length)
    const bytes = Buffer.from(encoded, 'base64')
    if (!encoded || bytes.toString('base64') !== encoded) {
      throw new AppError('Saved vocabulary import state is invalid.')
    }

    const rawJson = bytes.toString('utf8')
    if (!Buffer.from(rawJson, 'utf8').equals(bytes)) {
      throw new AppError('Saved vocabulary import state is invalid.')
    }

    let parsed: unknown
    try {
      parsed = JSON.parse(rawJson)
    } catch {
      throw new AppError('Saved vocabulary import state is invalid.')
    }
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new AppError('Saved vocabulary import state is invalid.')
    }
    return parsed as Record<string, unknown>
  }

  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {}
}
