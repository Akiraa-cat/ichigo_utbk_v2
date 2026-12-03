import 'dotenv/config'
import { createHash } from 'node:crypto'
import ExcelJS from 'exceljs'
import { sql } from 'drizzle-orm'
import { closeDatabase, getDatabase } from '../server/db'
import { higherEducationInstitutions, studyPrograms } from '../server/db/schema'

const SOURCE_NAME = 'Portal Data Pendidikan Tinggi Kemdiktisaintek (PDDikti)'
const SOURCE_UPDATED_AT = '2026-04-13'
const INSTITUTION_SOURCE = {
  url: 'https://data.kemdiktisaintek.go.id/download/datasets/6',
  page: 'https://data.kemdiktisaintek.go.id/dataset/perguruan-tinggi',
  sha256: '94b96d96a219a9f976aedfa956889e9c8ce91e7f52657eeef4f00b7c164bac4f',
}
const PROGRAM_SOURCE = {
  url: 'https://data.kemdiktisaintek.go.id/download/datasets/5',
  page: 'https://data.kemdiktisaintek.go.id/dataset/data-program-studi-pendidikan-tinggi-tahun-2025',
  sha256: 'ed3456e8dfa781f967daa60d278be62c61328012cac1fc0c087e2a7fce27cb69',
}
const DATA_YEAR = 2024
const BATCH_SIZE = 500
const MAX_FILE_BYTES = 10 * 1024 * 1024

type SourceRow = Record<string, string>

function getArgument(name: string) {
  return process.argv.includes(name)
}

async function downloadDataset(source: { url: string; sha256: string }) {
  const response = await fetch(source.url, { signal: AbortSignal.timeout(60_000) })
  if (!response.ok) throw new Error(`Dataset download failed with HTTP ${response.status}.`)
  const contentLength = Number(response.headers.get('content-length') || 0)
  if (contentLength > MAX_FILE_BYTES) throw new Error('Dataset file exceeds the configured size limit.')
  const buffer = Buffer.from(await response.arrayBuffer())
  if (buffer.byteLength > MAX_FILE_BYTES) throw new Error('Dataset file exceeds the configured size limit.')
  const digest = createHash('sha256').update(buffer).digest('hex')
  if (digest !== source.sha256) {
    throw new Error('The official dataset has changed. Review and pin its metadata before importing.')
  }
  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.load(buffer)
  const sheet = workbook.worksheets[0]
  if (!sheet || sheet.rowCount < 2) throw new Error('The official dataset is empty or has an invalid workbook.')
  const headers = sheet.getRow(1).values.slice(1).map(value => String(value ?? '').trim())
  if (headers.some(header => !header)) throw new Error('The official dataset contains an empty column header.')
  const records: SourceRow[] = []
  for (let rowNumber = 2; rowNumber <= sheet.rowCount; rowNumber++) {
    const row = sheet.getRow(rowNumber)
    const record = Object.fromEntries(headers.map((header, index) => {
      const value = row.getCell(index + 1).value
      return [header, String(value ?? '').trim()]
    }))
    if (Object.values(record).some(Boolean)) records.push(record)
  }
  return records
}

function requireField(row: SourceRow, field: string, recordNumber: number) {
  const value = String(row[field] || '').trim()
  if (!value) throw new Error(`Dataset record ${recordNumber} is missing ${field}.`)
  return value
}

function stableProgramId(institutionCode: string, programCode: string, name: string, degree: string) {
  const stableKey = [institutionCode, programCode, name, degree].map(value => value.normalize('NFC')).join('\u0000')
  return createHash('sha256').update(stableKey).digest('hex')
}

async function insertBatches<T extends object>(
  insert: (rows: T[]) => Promise<unknown>,
  rows: T[],
) {
  for (let offset = 0; offset < rows.length; offset += BATCH_SIZE) {
    await insert(rows.slice(offset, offset + BATCH_SIZE))
  }
}

async function main() {
  const apply = getArgument('--apply')
  const databaseUrl = process.env.DATABASE_URL
  if (apply && !databaseUrl?.trim()) {
    throw new Error('DATABASE_URL is required before applying education reference data.')
  }

  const [institutionRows, programRows] = await Promise.all([
    downloadDataset(INSTITUTION_SOURCE),
    downloadDataset(PROGRAM_SOURCE),
  ])
  const institutionsByCode = new Map<string, SourceRow>()
  for (let index = 0; index < institutionRows.length; index++) {
    const row = institutionRows[index]!
    const code = requireField(row, 'npsn', index + 2).replace(/\s+/g, '')
    const name = requireField(row, 'nama_pt', index + 2)
    if (institutionsByCode.has(code)) throw new Error(`Official dataset repeats institution code at record ${index + 2}.`)
    institutionsByCode.set(code, { ...row, npsn: code, nama_pt: name })
  }

  const institutions = [...institutionsByCode.values()].map(row => ({
    institutionId: row.npsn!,
    name: row.nama_pt!,
    institutionCode: row.npsn!,
    institutionType: row.kelompok_1 || null,
    institutionGroup: row.kelompok || null,
    institutionForm: row.nm_bp || null,
    status: null,
    sourceName: SOURCE_NAME,
    sourceUrl: INSTITUTION_SOURCE.page,
    dataYear: DATA_YEAR,
    sourceUpdatedAt: SOURCE_UPDATED_AT,
  }))

  const uniquePrograms = new Map<string, typeof studyPrograms.$inferInsert>()
  for (let index = 0; index < programRows.length; index++) {
    const row = programRows[index]!
    const institutionCode = requireField(row, 'npsn', index + 2).replace(/\s+/g, '')
    if (!institutionsByCode.has(institutionCode)) {
      throw new Error(`Program dataset references an unknown institution at record ${index + 2}.`)
    }
    const programCode = requireField(row, 'kode_prodi', index + 2)
    const name = requireField(row, 'nm_prodi', index + 2)
    const degreeLevel = requireField(row, 'nm_jenj_didik', index + 2)
    const key = [institutionCode, programCode, name, degreeLevel].join('\u0000')
    if (uniquePrograms.has(key)) continue
    uniquePrograms.set(key, {
      studyProgramId: stableProgramId(institutionCode, programCode, name, degreeLevel),
      institutionId: institutionCode,
      name,
      programCode,
      degreeLevel,
      degreeGroup: row.kel_jenj || null,
      status: 'ACTIVE',
      sourceName: SOURCE_NAME,
      sourceUrl: PROGRAM_SOURCE.page,
      dataYear: DATA_YEAR,
      sourceUpdatedAt: SOURCE_UPDATED_AT,
    })
  }
  const programs = [...uniquePrograms.values()]
  if (programs.length === 0 || institutions.length === 0) throw new Error('No education reference rows passed validation.')

  const summary = {
    institutions: institutions.length,
    programs: programs.length,
    duplicateProgramRowsSkipped: programRows.length - programs.length,
    dataYear: DATA_YEAR,
    sourceUpdatedAt: SOURCE_UPDATED_AT,
    mode: apply ? 'apply' : 'dry-run',
  }
  if (!apply) {
    console.log(JSON.stringify(summary, null, 2))
    return
  }

  try {
    const db = getDatabase()
    await db.transaction(async (tx) => {
      await insertBatches(
        rows => tx.insert(higherEducationInstitutions).values(rows).onConflictDoUpdate({
          target: higherEducationInstitutions.institutionId,
          set: {
            name: sql`excluded.name`,
            institutionCode: sql`excluded.institution_code`,
            institutionType: sql`excluded.institution_type`,
            institutionGroup: sql`excluded.institution_group`,
            institutionForm: sql`excluded.institution_form`,
            status: sql`excluded.status`,
            sourceName: sql`excluded.source_name`,
            sourceUrl: sql`excluded.source_url`,
            dataYear: sql`excluded.data_year`,
            sourceUpdatedAt: sql`excluded.source_updated_at`,
          },
        }),
        institutions,
      )
      await insertBatches(
        rows => tx.insert(studyPrograms).values(rows).onConflictDoUpdate({
          target: studyPrograms.studyProgramId,
          set: {
            institutionId: sql`excluded.institution_id`,
            name: sql`excluded.name`,
            programCode: sql`excluded.program_code`,
            degreeLevel: sql`excluded.degree_level`,
            degreeGroup: sql`excluded.degree_group`,
            status: sql`excluded.status`,
            sourceName: sql`excluded.source_name`,
            sourceUrl: sql`excluded.source_url`,
            dataYear: sql`excluded.data_year`,
            sourceUpdatedAt: sql`excluded.source_updated_at`,
          },
        }),
        programs,
      )
    })
    console.log(JSON.stringify(summary, null, 2))
  } finally {
    await closeDatabase()
  }
}

main().catch((error: unknown) => {
  const value = error instanceof Error ? error.message : 'Education reference import failed.'
  const secret = process.env.DATABASE_URL
  console.error(secret ? value.replaceAll(secret, '[redacted]') : value)
  process.exitCode = 1
})
