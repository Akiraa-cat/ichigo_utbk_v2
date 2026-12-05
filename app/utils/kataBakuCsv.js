import { findKataBakuPairConflict, normalizeKataBakuWord } from './kataBaku.js'

export const KATA_BAKU_CSV_LIMITS = Object.freeze({
  maxRows: 500,
  maxBytes: 2 * 1024 * 1024,
})

const REQUIRED_HEADERS = ['kata_baku', 'kata_tidak_baku']
const ALLOWED_HEADERS = new Set([
  ...REQUIRED_HEADERS,
  'arti',
  'contoh',
  'referensi_kbbi',
])

function parseRecords(text) {
  const records = []
  let values = []
  let field = ''
  let quoted = false
  let afterQuote = false
  let line = 1
  let recordLine = 1

  const finishField = () => {
    values.push(field)
    field = ''
    afterQuote = false
  }
  const finishRecord = () => {
    finishField()
    records.push({ values, line: recordLine })
    values = []
    recordLine = line + 1
  }

  for (let index = 0; index < text.length; index++) {
    const character = text[index]
    if (quoted) {
      if (character === '"') {
        if (text[index + 1] === '"') {
          field += '"'
          index++
        } else {
          quoted = false
          afterQuote = true
        }
      } else if (character === '\r' || character === '\n') {
        if (character === '\r' && text[index + 1] === '\n') index++
        field += '\n'
        line++
      } else {
        field += character
      }
      continue
    }

    if (afterQuote && character !== ',' && character !== '\r' && character !== '\n') {
      throw new Error(`Format CSV rusak di baris ${line}.`)
    }
    if (character === '"') {
      if (field.length) throw new Error(`Tanda kutip CSV tidak valid di baris ${line}.`)
      quoted = true
    } else if (character === ',') {
      finishField()
    } else if (character === '\r' || character === '\n') {
      if (character === '\r' && text[index + 1] === '\n') index++
      finishRecord()
      line++
      recordLine = line
    } else {
      field += character
    }
  }

  if (quoted) throw new Error(`Tanda kutip CSV tidak ditutup di baris ${recordLine}.`)
  if (field.length || values.length || afterQuote) {
    finishField()
    records.push({ values, line: recordLine })
  }
  return records
}

export function splitKataBakuForms(value) {
  return String(value || '')
    .split(/[\/;|]/)
    .map(word => word.trim().replace(/\s+/g, ' '))
    .filter(Boolean)
}

export function kataBakuCsvCandidate(row) {
  return {
    standardWord: String(row.standardWord || '').trim().replace(/\s+/g, ' '),
    wordForms: splitKataBakuForms(row.nonstandardWords).map(word => ({
      word,
      classification: 'nonstandard',
    })),
  }
}

function getKataBakuCsvBasicError(row) {
  if (row.parseError) return row.parseError
  const candidate = kataBakuCsvCandidate(row)
  if (!candidate.standardWord || !candidate.wordForms.length) {
    return 'Kata baku dan kata tidak baku wajib diisi.'
  }
  if (candidate.standardWord.length > 200 || candidate.wordForms.some(form => form.word.length > 200)) {
    return 'Setiap kata maksimal 200 karakter.'
  }
  if (row.definition.length > 4000 || row.exampleUsage.length > 2000 || row.kbbiReference.length > 1000) {
    return 'Arti, contoh, atau referensi melebihi batas karakter.'
  }
  if (row.kbbiReference) {
    try {
      const url = new URL(row.kbbiReference)
      if (url.protocol !== 'https:' && url.protocol !== 'http:') {
        return 'Referensi KBBI harus menggunakan HTTP atau HTTPS.'
      }
    } catch {
      return 'Referensi KBBI harus berupa URL yang valid.'
    }
  }
  const normalizedForms = candidate.wordForms.map(form => normalizeKataBakuWord(form.word))
  if (new Set(normalizedForms).size !== normalizedForms.length
    || normalizedForms.includes(normalizeKataBakuWord(candidate.standardWord))) {
    return 'Pasangan mengandung bentuk kata yang sama.'
  }
  return ''
}

export function getKataBakuCsvRowState(row, index, rows, existingPairs) {
  const basicError = getKataBakuCsvBasicError(row)
  if (basicError) return { status: 'invalid', reason: basicError }
  const candidate = kataBakuCsvCandidate(row)
  const earlierIncludedRows = rows.slice(0, index)
    .map((item, earlierIndex) => ({ item, earlierIndex }))
    .filter(({ item }) => item.include && !getKataBakuCsvBasicError(item))
    .map(({ item, earlierIndex }) => ({
      pairId: `csv-row-${earlierIndex}`,
      ...kataBakuCsvCandidate(item),
    }))
  const conflict = findKataBakuPairConflict(candidate, [...existingPairs, ...earlierIncludedRows])
  if (conflict) return { status: 'duplicate', reason: `Beririsan dengan "${conflict.standardWord}".` }
  return { status: 'valid', reason: '' }
}

export function parseKataBakuCsv(text, existingPairs = []) {
  if (!String(text || '').trim()) throw new Error('CSV kosong.')
  const records = parseRecords(String(text).replace(/^\uFEFF/, ''))
  const headerRecord = records.find(record => record.values.some(value => String(value).trim()))
  if (!headerRecord) throw new Error('Header CSV tidak ditemukan.')
  const headers = headerRecord.values.map(value => String(value).trim().toLowerCase())
  const positions = Object.create(null)
  headers.forEach((header, index) => {
    if (!header) throw new Error('Nama kolom CSV tidak boleh kosong.')
    if (positions[header] !== undefined) throw new Error(`Kolom "${header}" muncul lebih dari sekali.`)
    if (!ALLOWED_HEADERS.has(header)) throw new Error(`Kolom "${header}" tidak dikenali.`)
    positions[header] = index
  })
  const missingHeaders = REQUIRED_HEADERS.filter(header => positions[header] === undefined)
  if (missingHeaders.length) throw new Error(`Kolom wajib: ${REQUIRED_HEADERS.join(', ')}.`)

  const dataRecords = records.filter(record => record !== headerRecord
    && record.values.some(value => String(value).trim()))
  if (!dataRecords.length) throw new Error('CSV tidak memiliki baris data.')
  if (dataRecords.length > KATA_BAKU_CSV_LIMITS.maxRows) {
    throw new Error(`Maksimal ${KATA_BAKU_CSV_LIMITS.maxRows} baris per file.`)
  }

  const rows = dataRecords.map((record) => {
    const values = Object.fromEntries(headers.map((header, index) => [header, record.values[index] || '']))
    const parseError = record.values.length !== headers.length ? 'Jumlah kolom tidak sesuai header.' : ''
    const row = {
      rowNumber: record.line,
      standardWord: String(values.kata_baku || '').trim().replace(/\s+/g, ' '),
      nonstandardWords: String(values.kata_tidak_baku || '').trim().replace(/\s+/g, ' '),
      definition: String(values.arti || '').trim(),
      exampleUsage: String(values.contoh || '').trim(),
      kbbiReference: String(values.referensi_kbbi || '').trim(),
      parseError,
      include: !parseError,
    }
    return row
  })

  rows.forEach((row, index) => {
    const state = getKataBakuCsvRowState(row, index, rows, existingPairs)
    if (state.status !== 'valid') row.include = false
  })
  return { totalRows: dataRecords.length, rows }
}
