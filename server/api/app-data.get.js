import { defineEventHandler } from 'h3'
import { executeAppAction } from '../services/app-data'

export default defineEventHandler(async (event) => {
  return executeAppAction('getAppData')
})
