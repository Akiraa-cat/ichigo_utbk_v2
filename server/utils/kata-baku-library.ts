import { createError } from 'h3'
import { findKataBakuPairConflict, type KataBakuPairInput } from './kata-baku'

export type ExistingKataBakuPair = {
  pairId: string
  standardWord: string
  wordForms: unknown
  groupNumber: number
  sortOrder: number
  archivedAt?: Date | null
}

export function assertNoKataBakuPairConflict(
  input: KataBakuPairInput,
  existingPairs: ExistingKataBakuPair[],
  excludePairId?: string,
) {
  const conflict = findKataBakuPairConflict(input, existingPairs, excludePairId)
  if (conflict) {
    throw createError({
      statusCode: 409,
      statusMessage: 'Kata ini beririsan dengan pasangan yang sudah ada. Periksa Daftar Kata sebelum menyimpan.',
      data: { existingPairId: conflict.pairId },
    })
  }
}

export function nextKataBakuPlacement(pairs: ExistingKataBakuPair[]) {
  const activePairs = pairs.filter(pair => !pair.archivedAt)
  const counts = new Map<number, number>()
  for (const pair of activePairs) counts.set(pair.groupNumber, (counts.get(pair.groupNumber) || 0) + 1)
  let groupNumber = 1
  while ((counts.get(groupNumber) || 0) >= 20) groupNumber++
  return {
    groupNumber,
    sortOrder: activePairs.reduce((maximum, pair) => Math.max(maximum, pair.sortOrder), 0) + 1,
  }
}
