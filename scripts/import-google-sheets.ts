import 'dotenv/config'
import ExcelJS from 'exceljs'
import { and, count, eq } from 'drizzle-orm'
import { getDatabase } from '../server/db'
import { encodeLegacyVocabularyImportState } from '../server/utils/vocabulary-import-state'
import {
  activityTypes,
  applications,
  legacySheetRows,
  noteSubtests,
  notes,
  reminderLogs,
  requestLedger,
  scheduleEntries,
  settings,
  studySessionSubtests,
  studySessions,
  tryoutScores,
  vocabularyImportBatches,
  vocabularySynonyms,
  vocabularies,
} from '../server/db/schema'

type ValueKind = 'text' | 'date' | 'time' | 'timestamp' | 'number' | 'integer' | 'boolean' | 'value' | 'json'
const SOURCE_TIMEZONE = process.env.SOURCE_TIMEZONE || 'Asia/Jakarta'

const SHEETS = {
  settings: {
    table: settings,
    keys: ['settingKey'],
    required: ['setting_key', 'setting_value'],
    fields: {
      setting_key: ['settingKey', 'text'],
      setting_value: ['settingValue', 'value'],
      updated_at: ['updatedAt', 'timestamp'],
    },
  },
  applications: {
    table: applications,
    keys: ['applicationId'],
    required: ['application_id', 'application_name'],
    fields: {
      application_id: ['applicationId', 'text'],
      application_name: ['applicationName', 'text'],
      chart_color: ['chartColor', 'text'],
      created_at: ['createdAt', 'timestamp'],
      updated_at: ['updatedAt', 'timestamp'],
    },
  },
  tryout_scores: {
    table: tryoutScores,
    keys: ['tryoutId'],
    required: ['tryout_id', 'tryout_name', 'tryout_date'],
    fields: {
      tryout_id: ['tryoutId', 'text'],
      application_id: ['applicationId', 'text'],
      tryout_name: ['tryoutName', 'text'],
      tryout_date: ['tryoutDate', 'date'],
      PU: ['pu', 'number'],
      PPU: ['ppu', 'number'],
      PBM: ['pbm', 'number'],
      PK: ['pk', 'number'],
      LBI: ['lbi', 'number'],
      LBE: ['lbe', 'number'],
      PM: ['pm', 'number'],
      overall_score: ['overallScore', 'number'],
      notes: ['notes', 'text'],
      created_at: ['createdAt', 'timestamp'],
      updated_at: ['updatedAt', 'timestamp'],
    },
  },
  study_sessions: {
    table: studySessions,
    keys: ['sessionId'],
    required: ['session_id', 'study_date', 'start_time', 'duration_minutes'],
    fields: {
      session_id: ['sessionId', 'text'],
      study_date: ['studyDate', 'date'],
      start_time: ['startTime', 'time'],
      duration_minutes: ['durationMinutes', 'integer'],
      notes: ['notes', 'text'],
      created_at: ['createdAt', 'timestamp'],
      updated_at: ['updatedAt', 'timestamp'],
    },
  },
  study_session_subtests: {
    table: studySessionSubtests,
    keys: ['sessionSubtestId'],
    required: ['session_subtest_id', 'session_id', 'subtest_code'],
    fields: {
      session_subtest_id: ['sessionSubtestId', 'text'],
      session_id: ['sessionId', 'text'],
      subtest_code: ['subtestCode', 'text'],
      created_at: ['createdAt', 'timestamp'],
    },
  },
  activity_types: {
    table: activityTypes,
    keys: ['activityCode'],
    required: ['activity_code', 'activity_name'],
    fields: {
      activity_code: ['activityCode', 'text'],
      activity_name: ['activityName', 'text'],
      background_color: ['backgroundColor', 'text'],
      text_color: ['textColor', 'text'],
      sort_order: ['sortOrder', 'integer'],
      is_active: ['isActive', 'boolean'],
      created_at: ['createdAt', 'timestamp'],
      updated_at: ['updatedAt', 'timestamp'],
    },
  },
  schedule_entries: {
    table: scheduleEntries,
    keys: ['scheduleId'],
    required: ['schedule_id', 'schedule_date', 'activity_code'],
    fields: {
      schedule_id: ['scheduleId', 'text'],
      schedule_date: ['scheduleDate', 'date'],
      activity_code: ['activityCode', 'text'],
      created_at: ['createdAt', 'timestamp'],
      updated_at: ['updatedAt', 'timestamp'],
    },
  },
  notes: {
    table: notes,
    keys: ['noteId'],
    required: ['note_id', 'note_date', 'category', 'content'],
    fields: {
      note_id: ['noteId', 'text'],
      note_date: ['noteDate', 'date'],
      category: ['category', 'text'],
      content: ['content', 'text'],
      tryout_id: ['tryoutId', 'text'],
      created_at: ['createdAt', 'timestamp'],
      updated_at: ['updatedAt', 'timestamp'],
    },
  },
  note_subtests: {
    table: noteSubtests,
    keys: ['noteSubtestId'],
    required: ['note_subtest_id', 'note_id', 'subtest_code'],
    fields: {
      note_subtest_id: ['noteSubtestId', 'text'],
      note_id: ['noteId', 'text'],
      subtest_code: ['subtestCode', 'text'],
      created_at: ['createdAt', 'timestamp'],
    },
  },
  vocabularies: {
    table: vocabularies,
    keys: ['vocabularyId'],
    required: ['vocabulary_id', 'language', 'word', 'part_of_speech', 'definition'],
    fields: {
      vocabulary_id: ['vocabularyId', 'text'],
      language: ['language', 'text'],
      word: ['word', 'text'],
      part_of_speech: ['partOfSpeech', 'text'],
      definition: ['definition', 'text'],
      example_sentence: ['exampleSentence', 'text'],
      created_at: ['createdAt', 'timestamp'],
      updated_at: ['updatedAt', 'timestamp'],
    },
  },
  vocabulary_synonyms: {
    table: vocabularySynonyms,
    keys: ['synonymId'],
    required: ['synonym_id', 'vocabulary_id', 'synonym'],
    fields: {
      synonym_id: ['synonymId', 'text'],
      vocabulary_id: ['vocabularyId', 'text'],
      synonym: ['synonym', 'text'],
      sort_order: ['sortOrder', 'integer'],
      created_at: ['createdAt', 'timestamp'],
    },
  },
  _request_ledger: {
    table: requestLedger,
    keys: ['requestId'],
    required: ['request_id', 'action', 'payload_hash', 'status'],
    fields: {
      request_id: ['requestId', 'text'],
      action: ['action', 'text'],
      payload_hash: ['payloadHash', 'text'],
      status: ['status', 'text'],
      entity_id: ['entityId', 'text'],
      created_at: ['createdAt', 'timestamp'],
      updated_at: ['updatedAt', 'timestamp'],
    },
  },
  _vocabulary_import_batches: {
    table: vocabularyImportBatches,
    keys: ['importId', 'batchNumber'],
    required: ['import_id', 'batch_number', 'payload_hash', 'status'],
    fields: {
      import_id: ['importId', 'text'],
      batch_number: ['batchNumber', 'integer'],
      payload_hash: ['payloadHash', 'text'],
      status: ['status', 'text'],
      state_json: ['state', 'json'],
      created_at: ['createdAt', 'timestamp'],
      updated_at: ['updatedAt', 'timestamp'],
    },
  },
  reminder_logs: {
    table: reminderLogs,
    keys: ['reminderLogId'],
    required: ['reminder_log_id'],
    fields: {
      reminder_log_id: ['reminderLogId', 'text'],
      reminder_key: ['reminderKey', 'text'],
      reminder_type: ['reminderType', 'text'],
      scheduled_for: ['scheduledFor', 'timestamp'],
      chat_id: ['chatId', 'text'],
      status: ['status', 'text'],
      attempt_count: ['attemptCount', 'integer'],
      last_error: ['lastError', 'text'],
      sent_at: ['sentAt', 'timestamp'],
      created_at: ['createdAt', 'timestamp'],
    },
  },
} satisfies Record<string, {
  table: unknown
  required: string[]
  fields: Record<string, [string, ValueKind]>
}>

const IMPORT_ORDER = [
  'settings',
  'applications',
  'activity_types',
  'tryout_scores',
  'study_sessions',
  'study_session_subtests',
  'schedule_entries',
  'notes',
  'note_subtests',
  'vocabularies',
  'vocabulary_synonyms',
  '_request_ledger',
  '_vocabulary_import_batches',
  'reminder_logs',
] as const

function cellValue(value: ExcelJS.CellValue | undefined): unknown {
  if (value === undefined) return null
  if (value instanceof Date) return value
  if (value && typeof value === 'object') {
    if ('result' in value) return cellValue(value.result as ExcelJS.CellValue)
    if ('text' in value) return value.text
    if ('richText' in value) return value.richText.map(part => part.text).join('')
    if ('error' in value) return value.error
    return JSON.parse(JSON.stringify(value))
  }
  return value
}

function archivedCellValue(value: ExcelJS.CellValue | undefined): unknown {
  if (value === undefined || value === null) return null
  if (value instanceof Date) {
    const pad = (part: number) => String(part).padStart(2, '0')
    return {
      type: 'date',
      value: `${value.getUTCFullYear()}-${pad(value.getUTCMonth() + 1)}-${pad(value.getUTCDate())}T${pad(value.getUTCHours())}:${pad(value.getUTCMinutes())}:${pad(value.getUTCSeconds())}`,
    }
  }
  if (value && typeof value === 'object') return JSON.parse(JSON.stringify(value))
  return value
}

function dateValue(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null
  if (value instanceof Date) return value.toISOString().slice(0, 10)
  const text = String(value).trim()
  if (/^\d{4}-\d{2}-\d{2}$/.test(text)) return text
  const parsed = new Date(text)
  if (!Number.isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10)
  throw new Error('Invalid spreadsheet date cell.')
}

function spreadsheetWallClockToUtc(value: Date, timeZone: string): Date {
  const wallClockUtc = Date.UTC(
    value.getUTCFullYear(),
    value.getUTCMonth(),
    value.getUTCDate(),
    value.getUTCHours(),
    value.getUTCMinutes(),
    value.getUTCSeconds(),
    value.getUTCMilliseconds(),
  )
  const formatter = new Intl.DateTimeFormat('en-GB', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  })
  let guess = wallClockUtc
  for (let iteration = 0; iteration < 3; iteration++) {
    const parts = Object.fromEntries(formatter.formatToParts(new Date(guess))
      .filter(part => part.type !== 'literal')
      .map(part => [part.type, Number(part.value)]))
    const representedUtc = Date.UTC(
      parts.year,
      parts.month - 1,
      parts.day,
      parts.hour,
      parts.minute,
      parts.second,
      value.getUTCMilliseconds(),
    )
    const corrected = wallClockUtc - (representedUtc - guess)
    if (corrected === guess) break
    guess = corrected
  }
  return new Date(guess)
}

function timeValue(value: unknown): string | null {
  if (value === null || value === undefined || value === '') return null
  if (value instanceof Date) {
    return `${String(value.getUTCHours()).padStart(2, '0')}:${String(value.getUTCMinutes()).padStart(2, '0')}`
  }
  const text = String(value).trim()
  const match = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(text)
  if (!match) throw new Error('Invalid spreadsheet time cell.')
  return `${match[1].padStart(2, '0')}:${match[2]}`
}

function timestampValue(value: unknown): Date | null {
  if (value === null || value === undefined || value === '') return null
  if (value instanceof Date) return spreadsheetWallClockToUtc(value, SOURCE_TIMEZONE)
  const text = String(value).trim()
  if (/(?:Z|[+-]\d{2}:\d{2})$/i.test(text)) {
    const parsed = new Date(text)
    if (Number.isNaN(parsed.getTime())) throw new Error('Invalid spreadsheet timestamp cell.')
    return parsed
  }
  const wallClock = new Date(`${text.replace(' ', 'T')}Z`)
  if (Number.isNaN(wallClock.getTime())) throw new Error('Invalid spreadsheet timestamp cell.')
  return spreadsheetWallClockToUtc(wallClock, SOURCE_TIMEZONE)
}

function numberValue(value: unknown, kind: 'number' | 'integer'): number | null {
  if (value === null || value === undefined || value === '') return null
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || (kind === 'integer' && !Number.isInteger(parsed))) {
    throw new Error(`Invalid spreadsheet ${kind} cell.`)
  }
  return parsed
}

function booleanValue(value: unknown): boolean | null {
  if (value === null || value === undefined || value === '') return null
  if (typeof value === 'boolean') return value
  if (value === 1 || value === '1' || String(value).trim().toUpperCase() === 'TRUE') return true
  if (value === 0 || value === '0' || String(value).trim().toUpperCase() === 'FALSE') return false
  throw new Error('Invalid spreadsheet boolean cell.')
}

function typedValue(value: unknown, kind: ValueKind): unknown {
  if (value === null || value === undefined) return null
  if (kind === 'date') return dateValue(value)
  if (kind === 'time') return timeValue(value)
  if (kind === 'timestamp') return timestampValue(value)
  if (kind === 'number' || kind === 'integer') return numberValue(value, kind)
  if (kind === 'boolean') return booleanValue(value)
  if (kind === 'value') return value instanceof Date ? dateValue(value) : value
  if (kind === 'json') {
    if (typeof value !== 'string') return value
    if (!value) return ''
    try {
      return JSON.parse(value)
    } catch {
      throw new Error('Expected valid JSON in legacy state_json.')
    }
  }
  return String(value)
}

function legacyStateValue(value: unknown): unknown {
  if (value === null || value === undefined || (typeof value === 'string' && value.trim() === '')) {
    return {}
  }
  if (typeof value !== 'string') {
    throw new Error('state_json must be a JSON object or blank.')
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(value)
  } catch {
    throw new Error('state_json contains invalid JSON.')
  }
  if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('state_json must contain a JSON object.')
  }
  return encodeLegacyVocabularyImportState(value, parsed as Record<string, unknown>)
}

function errorRecord(value: unknown): Record<string, unknown> | undefined {
  return value !== null && typeof value === 'object'
    ? value as Record<string, unknown>
    : undefined
}

function postgresErrorDetails(error: unknown) {
  const visited = new Set<object>()
  let current: unknown = error
  for (let depth = 0; depth < 6; depth++) {
    const record = errorRecord(current)
    if (!record || visited.has(record)) break
    visited.add(record)
    if (typeof record.code === 'string' && /^[0-9A-Z]{5}$/i.test(record.code)) {
      return record
    }
    current = record.cause
  }
  return undefined
}

function safeDatabaseIdentifier(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  return /^[a-zA-Z0-9_.$"]{1,128}$/.test(value) ? value : '[redacted]'
}

function safeLogLabel(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined
  const sanitized = value.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 128)
  return sanitized || undefined
}

function logDatabaseFailure(
  error: unknown,
  context: { worksheet?: string; rowNumber?: number; table?: string } = {},
) {
  const details = postgresErrorDetails(error)
  const detail = typeof details?.detail === 'string' && details.detail
    ? '[redacted]'
    : undefined
  console.error(JSON.stringify({
    event: 'spreadsheet_database_operation_failed',
    worksheet: safeLogLabel(context.worksheet),
    rowNumber: context.rowNumber,
    code: typeof details?.code === 'string' && /^[0-9A-Z]{5}$/i.test(details.code)
      ? details.code
      : undefined,
    constraint: safeDatabaseIdentifier(details?.constraint),
    column: safeDatabaseIdentifier(details?.column),
    table: safeDatabaseIdentifier(details?.table) || safeDatabaseIdentifier(context.table),
    detail,
  }))
}

async function runDatabaseOperation<T>(
  context: { worksheet: string; rowNumber: number; table: string },
  operation: () => Promise<T>,
): Promise<T> {
  try {
    return await operation()
  } catch (error) {
    logDatabaseFailure(error, context)
    throw new Error(
      `Database operation failed for worksheet ${safeLogLabel(context.worksheet) || 'unknown'}, row ${context.rowNumber}.`,
    )
  }
}

function isDatabaseQueryError(error: unknown): boolean {
  const visited = new Set<object>()
  let current: unknown = error
  for (let depth = 0; depth < 6; depth++) {
    const record = errorRecord(current)
    if (!record || visited.has(record)) break
    visited.add(record)
    if (record.name === 'DrizzleQueryError' ||
        (typeof record.message === 'string' && record.message.startsWith('Failed query:'))) {
      return true
    }
    current = record.cause
  }
  return Boolean(postgresErrorDetails(error))
}

function nonEmpty(values: unknown[]) {
  return values.some(value => value !== null && value !== undefined && value !== '')
}

function canonical(value: unknown): string {
  if (value instanceof Date) return JSON.stringify(value.toISOString())
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>
    return `{${Object.keys(record).sort().map(key => `${JSON.stringify(key)}:${canonical(record[key])}`).join(',')}}`
  }
  return JSON.stringify(value) ?? 'null'
}

function sheetRows(worksheet: ExcelJS.Worksheet) {
  const rows: Array<{ rowNumber: number; values: unknown[] }> = []
  for (let rowNumber = 1; rowNumber <= worksheet.rowCount; rowNumber++) {
    const row = worksheet.getRow(rowNumber)
    const values = Array.from({ length: worksheet.columnCount }, (_, index) =>
      archivedCellValue(row.getCell(index + 1).value),
    )
    if (nonEmpty(values)) rows.push({ rowNumber, values })
  }
  return rows
}

function dataRows(worksheet: ExcelJS.Worksheet) {
  const rows: Array<{ rowNumber: number; values: unknown[] }> = []
  for (let rowNumber = 1; rowNumber <= worksheet.rowCount; rowNumber++) {
    const row = worksheet.getRow(rowNumber)
    const values = Array.from({ length: worksheet.columnCount }, (_, index) =>
      cellValue(row.getCell(index + 1).value),
    )
    if (nonEmpty(values)) rows.push({ rowNumber, values })
  }
  return rows
}

function sheetHeaders(worksheet: ExcelJS.Worksheet) {
  return Array.from({ length: worksheet.columnCount }, (_, index) =>
    String(cellValue(worksheet.getRow(4).getCell(index + 1).value) ?? '').trim(),
  ).filter(Boolean)
}

function knownRows(worksheet: ExcelJS.Worksheet, sheetName: keyof typeof SHEETS) {
  const definition = SHEETS[sheetName]
  const headers = Array.from({ length: worksheet.columnCount }, (_, index) =>
    String(cellValue(worksheet.getRow(4).getCell(index + 1).value) ?? '').trim(),
  )
  const nonEmptyHeaders = headers.filter(Boolean)
  const duplicateHeaders = nonEmptyHeaders.filter((header, index) => nonEmptyHeaders.indexOf(header) !== index)
  const missing = definition.required.filter(header => !nonEmptyHeaders.includes(header))
  const rows: Array<{ rowNumber: number; mapped: Record<string, unknown>; source: Record<string, unknown> }> = []
  const rowErrors: string[] = [
    ...(duplicateHeaders.length ? [`duplicate headers: ${[...new Set(duplicateHeaders)].join(', ')}`] : []),
    ...(missing.length ? [`missing required headers: ${missing.join(', ')}`] : []),
  ]
  for (const { rowNumber, values } of dataRows(worksheet)) {
    if (rowNumber < 5 || !nonEmpty(values)) continue
    try {
      const source = Object.fromEntries(headers.map((header, index) => [header, values[index]]).filter(([header]) => header))
      const emptyRequired = definition.required.filter(header =>
        header !== 'setting_value' && (source[header] === null || source[header] === undefined || source[header] === ''),
      )
      if (emptyRequired.length) {
        throw new Error(`Required fields are blank: ${emptyRequired.join(', ')}`)
      }
      const mapped: Record<string, unknown> = {}
      const consumed = new Set<string>()
      for (const [header, [column, kind]] of Object.entries(definition.fields)) {
        if (Object.hasOwn(source, header)) {
          mapped[column] = sheetName === '_vocabulary_import_batches' && header === 'state_json'
            ? legacyStateValue(source[header])
            : typedValue(source[header], kind)
          consumed.add(header)
        }
      }
      if (Object.hasOwn(definition.table, 'legacyData')) {
        mapped.legacyData = Object.fromEntries(Object.entries(source).filter(([key]) => !consumed.has(key)))
      }
      if (sheetName === 'vocabularies' && typeof source.word === 'string') {
        mapped.wordKey = source.word.normalize('NFC').toLowerCase()
      }
      if (sheetName === 'tryout_scores') {
        for (const column of ['pu', 'ppu', 'pbm', 'pk', 'lbi', 'lbe', 'pm', 'overallScore']) {
          const value = mapped[column]
          if (typeof value === 'number' && (value < 100 || value > 1000)) {
            throw new Error('Score is outside the PostgreSQL check constraint range.')
          }
        }
      }
      if (sheetName === 'study_sessions' && typeof mapped.durationMinutes === 'number' &&
          (mapped.durationMinutes < 1 || mapped.durationMinutes > 1440)) {
        throw new Error('Duration is outside the PostgreSQL check constraint range.')
      }
      if (sheetName === 'notes' && !['UTBK', 'RANDOM'].includes(String(mapped.category))) {
        throw new Error('Category is outside the PostgreSQL check constraint values.')
      }
      if (sheetName === 'vocabularies') {
        if (!['EN', 'ID'].includes(String(mapped.language))) {
          throw new Error('Language is outside the PostgreSQL check constraint values.')
        }
        if (!['VERB', 'NOUN', 'ADJ', 'ADV'].includes(String(mapped.partOfSpeech))) {
          throw new Error('Part of speech is outside the PostgreSQL check constraint values.')
        }
      }
      if (sheetName === '_vocabulary_import_batches' && !Object.hasOwn(source, 'state_json')) {
        mapped.state = {}
      }
      if (sheetName === '_request_ledger') mapped.result = null
      rows.push({ rowNumber, mapped, source })
    } catch (error) {
      rowErrors.push(`${sheetName} row ${rowNumber}: ${error instanceof Error ? error.message : 'Invalid source row.'}`)
    }
  }
  return { headers, rows, rowErrors, physicalRows: sheetRows(worksheet) }
}

async function tableCount(db: ReturnType<typeof getDatabase>, table: typeof settings) {
  const [result] = await db.select({ value: count() }).from(table)
  return Number(result.value)
}

function sameValue(expected: unknown, actual: unknown) {
  if (typeof expected === 'string' && /^\d{2}:\d{2}$/.test(expected) &&
      typeof actual === 'string' && /^\d{2}:\d{2}(?::\d{2})?$/.test(actual)) {
    return expected === actual.slice(0, 5)
  }
  return canonical(expected) === canonical(actual)
}

async function main() {
  const args = process.argv.slice(2)
  const fileIndex = args.indexOf('--file')
  const file = fileIndex >= 0 ? args[fileIndex + 1] : ''
  const apply = args.includes('--apply')
  const verify = args.includes('--verify')
  if (apply && verify) throw new Error('Choose either --verify or --apply, not both.')
  if (!file) throw new Error('Usage: npm run db:import -- --file <all-sheets.xlsx> [--apply]')

  const workbook = new ExcelJS.Workbook()
  await workbook.xlsx.readFile(file)
  if (!workbook.worksheets.length) throw new Error('The workbook contains no sheets.')

  const operationalSheets = [
    'settings',
    'applications',
    'tryout_scores',
    'study_sessions',
    'study_session_subtests',
    'activity_types',
    'schedule_entries',
    'notes',
    'note_subtests',
    'vocabularies',
    'vocabulary_synonyms',
  ]
  const workbookSheetNames = new Set(workbook.worksheets.map(sheet => sheet.name))
  const missingOperationalSheets = operationalSheets.filter(name => !workbookSheetNames.has(name))

  const sourceReports: Array<{
    sheet: string
    hidden: boolean
    rows: number
    records_to_import: number
    records_imported: number
    records_skipped: number
    errors: number
    row_errors?: string[]
    primary_key_duplicate_rows?: number
    unique_key_duplicate_rows?: number
    orphan_records: number
    primary_key_status: string
    foreign_key_status: string
    archived_rows: number
    rows_archived: number
    headers: string[]
    target: string
    skip_reason?: string
    exact_duplicate_rows?: number
  }> = []
  const transformed = new Map<string, ReturnType<typeof knownRows>>()
  for (const worksheet of workbook.worksheets) {
    const name = worksheet.name
    if (Object.hasOwn(SHEETS, name)) {
      const converted = knownRows(worksheet, name as keyof typeof SHEETS)
      transformed.set(name, converted)
      sourceReports.push({
        sheet: name,
        hidden: worksheet.state !== 'visible',
        rows: dataRows(worksheet).filter(row => row.rowNumber >= 5).length,
        records_to_import: converted.rows.length,
        records_imported: 0,
        records_skipped: 0,
        errors: converted.rowErrors.length,
        row_errors: converted.rowErrors,
        orphan_records: 0,
        primary_key_status: 'not-checked',
        foreign_key_status: 'not-checked',
        archived_rows: converted.physicalRows.length,
        rows_archived: 0,
        headers: converted.headers,
        target: name,
      })
    } else {
      const rows = sheetRows(worksheet)
      sourceReports.push({
        sheet: name,
        hidden: worksheet.state !== 'visible',
        rows: rows.filter(row => row.rowNumber >= 5).length,
        records_to_import: rows.filter(row => row.rowNumber >= 5).length,
        records_imported: 0,
        records_skipped: 0,
        errors: 0,
        orphan_records: 0,
        primary_key_status: 'not-applicable-archived',
        foreign_key_status: 'not-applicable-archived',
        archived_rows: rows.length,
        rows_archived: 0,
        headers: sheetHeaders(worksheet),
        target: 'legacy_sheet_rows',
      })
    }
  }
  for (const name of missingOperationalSheets) {
    sourceReports.push({
      sheet: name,
      hidden: false,
      rows: 0,
      records_to_import: 0,
      records_imported: 0,
      records_skipped: 0,
      errors: 1,
      row_errors: ['Required operational worksheet is missing.'],
      orphan_records: 0,
      primary_key_status: 'not-checked',
      foreign_key_status: 'not-checked',
      archived_rows: 0,
      rows_archived: 0,
      headers: [],
      target: name,
    })
  }

  const exactMirrors = [
    ['tes_nih', 'vocabularies'],
    ['Copy of vocabulary_synonyms', 'vocabulary_synonyms'],
  ] as const
  for (const [mirrorName, targetName] of exactMirrors) {
    const mirror = workbook.getWorksheet(mirrorName)
    const target = transformed.get(targetName)
    const mirrorReport = sourceReports.find(item => item.sheet === mirrorName)
    if (!mirror || !target || !mirrorReport) continue
    const headers = sheetHeaders(mirror)
    const signatures = new Set(target.rows.map(row => canonical(row.source)))
    const mirrorRows = dataRows(mirror)
      .filter(row => row.rowNumber >= 5 && nonEmpty(row.values))
      .map(({ values }) => Object.fromEntries(headers.map((header, index) => [header, values[index]])))
    const exactCount = mirrorRows.filter(row => signatures.has(canonical(row))).length
    mirrorReport.exact_duplicate_rows = exactCount
    if (exactCount === mirrorRows.length) {
      mirrorReport.records_to_import = 0
      mirrorReport.records_skipped = exactCount
      mirrorReport.skip_reason = `Exact mirror of ${targetName}; every row remains archived in legacy_sheet_rows.`
    } else {
      mirrorReport.skip_reason = `${exactCount} exact duplicate rows; non-matching rows require manual classification before relational import. All rows remain archived.`
      mirrorReport.records_to_import = 0
      mirrorReport.records_skipped = exactCount
      mirrorReport.errors = mirrorRows.length - exactCount
    }
  }

  const sourceRecords = (name: string) => transformed.get(name)?.rows.map(row => row.source) || []
  const sourceIds = (name: string, key: string) => new Set(sourceRecords(name).map(row => String(row[key] ?? '')).filter(Boolean))
  const orphanCounts: Record<string, number> = {}
  const references = [
    ['tryout_scores', 'application_id', 'applications', 'application_id'],
    ['study_session_subtests', 'session_id', 'study_sessions', 'session_id'],
    ['schedule_entries', 'activity_code', 'activity_types', 'activity_code'],
    ['notes', 'tryout_id', 'tryout_scores', 'tryout_id'],
    ['note_subtests', 'note_id', 'notes', 'note_id'],
    ['vocabulary_synonyms', 'vocabulary_id', 'vocabularies', 'vocabulary_id'],
  ] as const
  for (const [sourceTable, field, targetTable, targetField] of references) {
    const targets = sourceIds(targetTable, targetField)
    let count = 0
    for (const row of sourceRecords(sourceTable)) {
      const value = String(row[field] ?? '')
      if (value && !targets.has(value)) {
        count++
      }
    }
    orphanCounts[sourceTable] = (orphanCounts[sourceTable] || 0) + count
  }
  for (const source of sourceReports) {
    source.orphan_records = orphanCounts[source.sheet] || 0
    if (source.orphan_records) source.foreign_key_status = 'failed'
    else if (transformed.has(source.sheet)) source.foreign_key_status = 'passed'
  }

  const duplicateRows = new Map<string, Set<number>>()
  for (const [name, converted] of transformed) {
    const definition = SHEETS[name as keyof typeof SHEETS]
    const sourceKeyFields = definition.keys.map(targetKey =>
      Object.entries(definition.fields).find(([, [column]]) => column === targetKey)?.[0],
    )
    if (sourceKeyFields.some(field => !field)) {
      throw new Error(`${name}: source primary-key mapping is incomplete.`)
    }
    const seen = new Set<string>()
    let duplicates = 0
    const rejectedRows = new Set<number>()
    for (const row of converted.rows) {
      const key = sourceKeyFields.map(field => String(row.source[field!] ?? '')).join('\u0000')
      if (seen.has(key)) {
        duplicates++
        rejectedRows.add(row.rowNumber)
      }
      else seen.add(key)
    }
    duplicateRows.set(name, rejectedRows)
    const source = sourceReports.find(item => item.sheet === name)
    if (source) {
      source.primary_key_duplicate_rows = duplicates
      source.primary_key_status = duplicates ? 'failed' : 'passed'
    }
  }

  const naturalUniqueKeys: Record<string, (row: Record<string, unknown>) => string> = {
    applications: row => String(row.application_name ?? '').toLocaleLowerCase(),
    schedule_entries: row => `${row.schedule_date ?? ''}\u0000${row.activity_code ?? ''}`,
    study_session_subtests: row => `${row.session_id ?? ''}\u0000${row.subtest_code ?? ''}`,
    note_subtests: row => `${row.note_id ?? ''}\u0000${row.subtest_code ?? ''}`,
    vocabularies: row => `${row.language ?? ''}\u0000${String(row.word ?? '').normalize('NFC').toLowerCase()}`,
  }
  for (const [name, keyOf] of Object.entries(naturalUniqueKeys)) {
    const converted = transformed.get(name)
    if (!converted) continue
    const seen = new Set<string>()
    const rejectedRows = duplicateRows.get(name) || new Set<number>()
    let duplicates = 0
    for (const row of converted.rows) {
      const key = keyOf(row.source)
      if (seen.has(key)) {
        duplicates++
        rejectedRows.add(row.rowNumber)
      } else {
        seen.add(key)
      }
    }
    duplicateRows.set(name, rejectedRows)
    const source = sourceReports.find(item => item.sheet === name)
    if (source) {
      source.unique_key_duplicate_rows = duplicates
      if (duplicates) source.primary_key_status = 'failed'
    }
  }
  for (const [name, rejectedRows] of duplicateRows) {
    if (!rejectedRows.size) continue
    const source = sourceReports.find(item => item.sheet === name)
    const converted = transformed.get(name)
    if (!source || !converted) continue
    source.errors += rejectedRows.size
    source.records_skipped += rejectedRows.size
    source.records_to_import = Math.max(0, converted.rows.length - rejectedRows.size)
  }

  const sourceIssueCount = sourceReports.reduce((sum, item) => sum + item.errors + item.orphan_records, 0)
  const databaseMode = !sourceIssueCount && (apply || verify)
  if (databaseMode && !process.env.DATABASE_URL) {
    throw new Error('DATABASE_URL is required for --verify or --apply.')
  }

  let report: Record<string, unknown> = {
    mode: apply ? 'apply' : verify ? 'verify' : 'dry-run',
    source: file,
    sheets: sourceReports,
    orphan_relations: orphanCounts,
    source_issue_count: sourceIssueCount,
    tables: [],
    status: sourceIssueCount
      ? 'source-audit-needs-review'
      : apply ? 'applied-pending-verification' : verify ? 'verification-pending' : 'source-audited',
  }

  if (databaseMode) {
    const db = getDatabase()
    const tableDefinitions = [
      ['settings', settings],
      ['applications', applications],
      ['tryout_scores', tryoutScores],
      ['study_sessions', studySessions],
      ['study_session_subtests', studySessionSubtests],
      ['activity_types', activityTypes],
      ['schedule_entries', scheduleEntries],
      ['notes', notes],
      ['note_subtests', noteSubtests],
      ['vocabularies', vocabularies],
      ['vocabulary_synonyms', vocabularySynonyms],
      ['_request_ledger', requestLedger],
      ['_vocabulary_import_batches', vocabularyImportBatches],
      ['reminder_logs', reminderLogs],
    ] as const
    const before = new Map<string, number>()
    for (const [name, table] of tableDefinitions) before.set(name, await tableCount(db, table as typeof settings))

    if (apply) {
      await db.transaction(async (tx) => {
        for (const name of IMPORT_ORDER) {
          const worksheet = workbook.getWorksheet(name)
          const converted = transformed.get(name)
          if (!worksheet || !converted) continue
          const definition = SHEETS[name]
          const sourceReport = sourceReports.find(item => item.sheet === name)
          for (const row of converted.rows) {
            const inserted = await runDatabaseOperation(
              { worksheet: name, rowNumber: row.rowNumber, table: name },
              () => tx.insert(definition.table as typeof settings)
                .values(row.mapped as never)
                .onConflictDoNothing()
                .returning(),
            )
            if (!inserted.length) {
              const rows = await runDatabaseOperation(
                { worksheet: name, rowNumber: row.rowNumber, table: name },
                () => tx.select().from(definition.table as typeof settings),
              )
              const keys = definition.keys
              const existing = rows.find((item: Record<string, unknown>) => keys.every(key =>
                sameValue(row.mapped[key], item[key]),
              ))
              if (!existing) {
                throw new Error(`${name} row ${row.rowNumber} conflicts with an existing unique value.`)
              }
              const mismatch = Object.keys(row.mapped).find(key =>
                !sameValue(row.mapped[key], existing[key]),
              )
              if (mismatch) {
                throw new Error(`${name} row ${row.rowNumber} conflicts with existing data in ${mismatch}; no records were overwritten.`)
              }
              if (sourceReport) sourceReport.records_skipped++
            } else if (sourceReport) {
              sourceReport.records_imported++
            }
          }
        }

        for (const worksheet of workbook.worksheets) {
          const sourceReport = sourceReports.find(item => item.sheet === worksheet.name)
          for (const row of sheetRows(worksheet)) {
            const archived = {
              sheetName: worksheet.name,
              sourceRow: row.rowNumber,
              sourceValues: row.values,
            }
            const inserted = await runDatabaseOperation(
              { worksheet: worksheet.name, rowNumber: row.rowNumber, table: 'legacy_sheet_rows' },
              () => tx.insert(legacySheetRows).values(archived)
                .onConflictDoNothing().returning(),
            )
            if (!inserted.length) {
              const [existing] = await runDatabaseOperation(
                { worksheet: worksheet.name, rowNumber: row.rowNumber, table: 'legacy_sheet_rows' },
                () => tx.select().from(legacySheetRows).where(and(
                  eq(legacySheetRows.sheetName, worksheet.name),
                  eq(legacySheetRows.sourceRow, row.rowNumber),
                )).limit(1),
              )
              if (!existing || canonical(existing.sourceValues) !== canonical(archived.sourceValues)) {
                throw new Error(`${worksheet.name} source row ${row.rowNumber} conflicts with archived data.`)
              }
            } else if (sourceReport) {
              sourceReport.rows_archived++
            }
          }
        }
      })
    }

    const tableReports = []
    for (const [name, table] of tableDefinitions) {
      const after = await tableCount(db, table as typeof settings)
      const converted = transformed.get(name)
      const sourceCount = converted?.rows.length || 0
      const definition = SHEETS[name as keyof typeof SHEETS]
      const actualRows = await db.select().from(table as typeof settings) as Array<Record<string, unknown>>
      let recordMismatches = 0
      const mismatchedColumns = new Map<string, number>()
      for (const row of converted?.rows || []) {
        const existing = actualRows.find(candidate => definition.keys.every(key =>
          sameValue(row.mapped[key], candidate[key]),
        ))
        if (!existing) {
          recordMismatches++
          continue
        }
        const mismatches = Object.entries(row.mapped)
          .filter(([key, value]) => !sameValue(value, existing[key]))
          .map(([key]) => key)
        if (mismatches.length) {
          recordMismatches++
          for (const key of mismatches) {
            mismatchedColumns.set(key, (mismatchedColumns.get(key) || 0) + 1)
          }
        }
      }
      tableReports.push({
        table: name,
        old_records: sourceCount,
        records_before_run: before.get(name),
        records_after_run: after,
        difference_from_source: after - sourceCount,
        record_mismatches: recordMismatches,
        mismatched_columns: Object.fromEntries(mismatchedColumns),
        status: after === sourceCount && recordMismatches === 0 ? 'matched' : 'mismatch',
      })
    }
    for (const source of sourceReports) {
      if (!workbookSheetNames.has(source.sheet)) continue
      const archivedRows = await db.select().from(legacySheetRows)
        .where(eq(legacySheetRows.sheetName, source.sheet))
      const expectedRows = sheetRows(workbook.getWorksheet(source.sheet)!)
      const actualByRow = new Map(archivedRows.map(row => [row.sourceRow, row]))
      let rowMismatches = 0
      for (const row of expectedRows) {
        const actual = actualByRow.get(row.rowNumber)
        if (!actual || !sameValue(row.values, actual.sourceValues)) rowMismatches++
      }
      const importedRows = archivedRows.length
      tableReports.push({
        table: `legacy_sheet_rows/${source.sheet}`,
        old_records: source.archived_rows,
        new_records: importedRows,
        difference_from_source: importedRows - source.archived_rows,
        row_mismatches: rowMismatches,
        status: importedRows === source.archived_rows && rowMismatches === 0 ? 'matched' : 'mismatch',
      })
    }
    report = {
      ...report,
      tables: tableReports,
      status: sourceIssueCount
        ? 'source-audit-needs-review'
        : tableReports.every(item => item.status === 'matched') ? 'verified' : 'count-mismatch',
    }
  } else if (apply && !sourceIssueCount) {
    throw new Error('DATABASE_URL is required for --apply.')
  }

  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`)
  if (['count-mismatch', 'source-audit-needs-review'].includes(String(report.status))) process.exitCode = 2
}

main().catch((error: unknown) => {
  if (isDatabaseQueryError(error)) {
    logDatabaseFailure(error)
    console.error('Spreadsheet migration failed during a database operation.')
  } else {
    console.error(error instanceof Error ? error.message : 'Spreadsheet migration failed.')
  }
  process.exitCode = 1
})
