import { createError } from 'h3'

export interface MateriContentInput {
  contentType: 'lesson'
  title: string
  contentData: Record<string, unknown>
  reviewStatus: 'not_required' | 'review_required' | 'verified'
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value)
}

function text(value: unknown, field: string, maxLength: number, required = false): string | null {
  if (value === undefined || value === null) {
    if (required) throw createError({ statusCode: 400, statusMessage: `${field} wajib diisi.` })
    return null
  }
  if (typeof value !== 'string') throw createError({ statusCode: 400, statusMessage: `${field} tidak valid.` })
  const result = value.trim()
  if (required && !result) throw createError({ statusCode: 400, statusMessage: `${field} wajib diisi.` })
  if (result.length > maxLength) throw createError({ statusCode: 400, statusMessage: `${field} terlalu panjang.` })
  return result || null
}

export function validateFolderName(value: unknown): string {
  return text(value, 'Nama folder', 100, true)!
}

export function createFolderSlug(name: string, id: string): string {
  const base = name.normalize('NFKD').toLowerCase()
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^\p{L}\p{N}]+/gu, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60) || 'folder'
  return `${base}-${id.slice(0, 8)}`
}

export function isFolderInBranch(
  folders: Array<{ folderId: string; parentFolderId: string | null; slug: string }>,
  folderId: string,
  rootSlug: string,
): boolean {
  const byId = new Map(folders.map(folder => [folder.folderId, folder]))
  const visited = new Set<string>()
  let folder = byId.get(folderId)
  while (folder && !visited.has(folder.folderId)) {
    if (folder.slug === rootSlug) return true
    visited.add(folder.folderId)
    folder = folder.parentFolderId ? byId.get(folder.parentFolderId) : undefined
  }
  return false
}

export function validateMateriTopic(value: unknown): string {
  const topic = text(value, 'Topik materi', 120, true)!
  if (topic.length < 3) throw createError({ statusCode: 400, statusMessage: 'Topik materi minimal 3 karakter.' })
  return topic
}

export function validateMateriDescription(value: unknown): string | null {
  return text(value, 'Deskripsi materi', 1000)
}

export function validateMateriContent(value: unknown): MateriContentInput {
  if (!isRecord(value)) throw createError({ statusCode: 400, statusMessage: 'Konten tidak valid.' })
  if (value.contentType !== undefined && value.contentType !== 'lesson') {
    throw createError({ statusCode: 400, statusMessage: 'Jenis materi tidak valid.' })
  }
  const title = text(value.title, 'Judul', 180, true)!
  const contentDataValue = value.contentData === undefined ? {} : value.contentData
  if (!isRecord(contentDataValue) || JSON.stringify(contentDataValue).length > 100_000) {
    throw createError({ statusCode: 400, statusMessage: 'Data materi tidak valid atau terlalu besar.' })
  }
  const reviewStatus = value.reviewStatus === 'verified'
    ? 'verified'
    : value.reviewStatus === 'review_required'
      ? 'review_required'
      : 'not_required'
  return {
    contentType: 'lesson',
    title,
    contentData: contentDataValue,
    reviewStatus,
  }
}

export function parseMateriContentData(value: unknown): Record<string, unknown> {
  if (typeof value === 'string') {
    try {
      const parsed: unknown = JSON.parse(value)
      return isRecord(parsed) ? parsed : {}
    } catch {
      return {}
    }
  }
  return isRecord(value) ? value : {}
}
