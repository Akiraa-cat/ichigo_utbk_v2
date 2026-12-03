export const VOCABULARY_IMPORT_CONFIG = Object.freeze({
  MAX_ROWS: 500,
  MAX_FILE_SIZE_MB: 2,
  BATCH_SIZE: 25,
})

const REQUIRED_HEADERS = ['word']
const VALID_PARTS_OF_SPEECH = ['VERB', 'NOUN', 'ADJ', 'ADV', 'PREP', 'CONJ', 'PRON', 'DET', 'INTERJ', 'PHRASE']

function parseCsvRecords(text) {
  const records = []
  let record = []
  let field = ''
  let quoted = false
  let afterQuote = false
  let line = 1
  let recordLine = 1

  const finishField = () => {
    record.push(field)
    field = ''
    afterQuote = false
  }
  const finishRecord = () => {
    finishField()
    records.push({ values: record, line: recordLine })
    record = []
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
      throw new Error(`Format CSV rusak di baris ${line}: karakter ditemukan setelah tanda kutip penutup.`)
    }
    if (character === '"') {
      if (field.length) throw new Error(`Format CSV rusak di baris ${line}: tanda kutip tidak valid.`)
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

  if (quoted) throw new Error(`Format CSV rusak di baris ${recordLine}: tanda kutip tidak ditutup.`)
  if (field.length || record.length || afterQuote) {
    finishField()
    records.push({ values: record, line: recordLine })
  }
  return records
}

function isBlankRecord(record) {
  return record.values.every(value => !String(value || '').trim())
}

function normalizedWord(language, word) {
  return `${language}\u0000${word.trim().normalize('NFC').toLowerCase()}`
}

export function parseVocabularyCsv(text) {
  if (!String(text || '').trim()) throw new Error('CSV kosong.')
  const records = parseCsvRecords(String(text).replace(/^\uFEFF/, ''))
  const headerRecord = records.find(record => !isBlankRecord(record))
  if (!headerRecord) throw new Error('Header CSV tidak ditemukan.')

  const headers = headerRecord.values.map(value => String(value).trim().toLowerCase())
  const positions = Object.create(null)
  headers.forEach((header, index) => {
    if (!header) return
    if (positions[header] !== undefined) throw new Error(`Header "${header}" muncul lebih dari sekali.`)
    positions[header] = index
  })
  const missingHeaders = REQUIRED_HEADERS.filter(header => positions[header] === undefined)
  if (missingHeaders.length) {
    throw new Error(`Header CSV tidak lengkap. Kolom wajib: ${REQUIRED_HEADERS.join(', ')}.`)
  }

  const dataRecords = records
    .filter(record => record !== headerRecord && !isBlankRecord(record))
  if (!dataRecords.length) throw new Error('CSV tidak memiliki baris vocabulary.')
  if (dataRecords.length > VOCABULARY_IMPORT_CONFIG.MAX_ROWS) {
    throw new Error(`Maksimal ${VOCABULARY_IMPORT_CONFIG.MAX_ROWS} baris data per file.`)
  }

  const seen = new Set()
  const valid = []
  const errors = []
  dataRecords.forEach(record => {
    const row = Object.fromEntries(headers.map((header, index) => [header, record.values[index] || '']))
    const problems = []
    if (record.values.length !== headers.length) problems.push('Jumlah kolom tidak sesuai header.')

    const hasLanguageHeader = positions.language !== undefined
    const language = hasLanguageHeader
      ? String(row.language || '').trim().toUpperCase()
      : 'EN'
    const word = String(row.word || '').trim()
    const partOfSpeech = String(row.part_of_speech || '').trim().toUpperCase()
    const definition = String(row.definition || '').trim()
    const translationId = String(row.translation_id || '').trim()
    const exampleTranslation = String(row.example_translation || '').trim()
    if (!language) problems.push('Language wajib diisi.')
    else if (!['EN', 'ID'].includes(language)) problems.push('Language harus EN atau ID.')
    if (!word) problems.push('Word wajib diisi.')
    if (language === 'ID') {
      if (!partOfSpeech) problems.push('Part of speech wajib diisi untuk bahasa ID.')
      else if (!['VERB', 'NOUN', 'ADJ', 'ADV'].includes(partOfSpeech)) {
        problems.push('Part of speech harus VERB, NOUN, ADJ, atau ADV.')
      }
      if (!definition) problems.push('Definition wajib diisi untuk bahasa ID.')
    } else if (partOfSpeech && !VALID_PARTS_OF_SPEECH.includes(partOfSpeech)) {
      problems.push('Part of speech tidak valid.')
    }

    const item = {
      row_number: record.line,
      language,
      word,
      part_of_speech: partOfSpeech,
      translation_id: translationId,
      definition,
      synonyms: String(row.synonyms || '')
        .split(';')
        .map(value => value.trim())
        .filter(Boolean),
      example_sentence: String(row.example_sentence || '').trim(),
      example_translation: exampleTranslation,
    }

    if (!problems.length) {
      const key = normalizedWord(language, word)
      if (seen.has(key)) {
        errors.push({
          ...item,
          status: 'skipped_duplicate',
          reason: 'Duplicate vocabulary in CSV file.',
        })
        return
      }
      seen.add(key)
      valid.push(item)
      return
    }
    errors.push({
      ...item,
      status: 'failed_validation',
      reason: problems.join(' '),
    })
  })

  return { totalRows: dataRecords.length, valid, errors }
}
