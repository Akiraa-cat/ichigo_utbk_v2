import { createError, defineEventHandler, getQuery } from 'h3'
import { executeAppAction } from '../services/app-data'

export default defineEventHandler(async (event) => {
  const query = getQuery(event)
  const text = (key, fallback = '') => {
    const value = query[key]
    if (value === undefined || value === '') return fallback
    if (typeof value !== 'string') throw createError({ statusCode: 400, statusMessage: `Parameter ${key} tidak valid.` })
    return value.trim()
  }
  const language = text('language', 'EN').toUpperCase()
  const search = text('search')
  const letter = text('letter').toUpperCase()
  const page = Number(text('page', '1'))
  const perPage = Number(text('per_page', '20'))
  const sort = text('sort', 'word')

  if (!['EN', 'ID'].includes(language)) throw createError({ statusCode: 400, statusMessage: 'Bahasa vocabulary tidak valid.' })
  if (search.length > 200) throw createError({ statusCode: 400, statusMessage: 'Pencarian maksimal 200 karakter.' })
  if (letter && !/^[A-Z]$/.test(letter)) throw createError({ statusCode: 400, statusMessage: 'Filter alfabet tidak valid.' })
  if (!Number.isInteger(page) || page < 1) throw createError({ statusCode: 400, statusMessage: 'Parameter page tidak valid.' })
  if (!Number.isInteger(perPage) || perPage < 1 || perPage > 100) throw createError({ statusCode: 400, statusMessage: 'Parameter per_page tidak valid.' })
  if (!['word', 'created_at'].includes(sort)) throw createError({ statusCode: 400, statusMessage: 'Parameter sort tidak valid.' })

  const data = await executeAppAction('listVocabularies', {
    language, search, letter, page, per_page: perPage, sort,
  })
  if (!data || !Array.isArray(data.items) || !Array.isArray(data.items)) {
    throw createError({ statusCode: 500, statusMessage: 'Database mengirim daftar vocabulary dengan format tidak sesuai.' })
  }
  return data
})
