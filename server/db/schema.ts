import { sql } from 'drizzle-orm'
import {
  check,
  date,
  index,
  integer,
  jsonb,
  pgTable,
  real,
  text,
  time,
  timestamp,
  uniqueIndex,
  boolean,
} from 'drizzle-orm/pg-core'

const createdAt = (name = 'created_at') => timestamp(name, { withTimezone: true, mode: 'date' })
const updatedAt = (name = 'updated_at') => timestamp(name, { withTimezone: true, mode: 'date' })

export const settings = pgTable('settings', {
  settingKey: text('setting_key').primaryKey(),
  settingValue: jsonb('setting_value').notNull(),
  updatedAt: updatedAt(),
  legacyData: jsonb('legacy_data').notNull().default({}),
})

export const applications = pgTable('applications', {
  applicationId: text('application_id').primaryKey(),
  applicationName: text('application_name').notNull(),
  chartColor: text('chart_color'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  legacyData: jsonb('legacy_data').notNull().default({}),
}, table => [
  uniqueIndex('applications_name_lower_uq').on(sql`lower(${table.applicationName})`),
])

export const tryoutScores = pgTable('tryout_scores', {
  tryoutId: text('tryout_id').primaryKey(),
  applicationId: text('application_id').references(() => applications.applicationId, { onDelete: 'set null', onUpdate: 'cascade' }),
  tryoutName: text('tryout_name').notNull(),
  tryoutDate: date('tryout_date', { mode: 'string' }).notNull(),
  pu: real('PU'),
  ppu: real('PPU'),
  pbm: real('PBM'),
  pk: real('PK'),
  lbi: real('LBI'),
  lbe: real('LBE'),
  pm: real('PM'),
  overallScore: real('overall_score'),
  notes: text('notes'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  legacyData: jsonb('legacy_data').notNull().default({}),
}, table => [
  index('tryout_scores_application_id_idx').on(table.applicationId),
  index('tryout_scores_tryout_date_idx').on(table.tryoutDate),
  check('tryout_scores_score_range_chk', sql`
    (${table.pu} is null or ${table.pu} between 100 and 1000) and
    (${table.ppu} is null or ${table.ppu} between 100 and 1000) and
    (${table.pbm} is null or ${table.pbm} between 100 and 1000) and
    (${table.pk} is null or ${table.pk} between 100 and 1000) and
    (${table.lbi} is null or ${table.lbi} between 100 and 1000) and
    (${table.lbe} is null or ${table.lbe} between 100 and 1000) and
    (${table.pm} is null or ${table.pm} between 100 and 1000) and
    (${table.overallScore} is null or ${table.overallScore} between 100 and 1000)
  `),
])

export const studySessions = pgTable('study_sessions', {
  sessionId: text('session_id').primaryKey(),
  studyDate: date('study_date', { mode: 'string' }).notNull(),
  startTime: time('start_time', { withTimezone: false }),
  durationMinutes: integer('duration_minutes'),
  notes: text('notes'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  legacyData: jsonb('legacy_data').notNull().default({}),
}, table => [
  index('study_sessions_study_date_idx').on(table.studyDate),
  check('study_sessions_duration_chk', sql`${table.durationMinutes} is null or ${table.durationMinutes} between 1 and 1440`),
])

export const studySessionSubtests = pgTable('study_session_subtests', {
  sessionSubtestId: text('session_subtest_id').primaryKey(),
  sessionId: text('session_id').notNull().references(() => studySessions.sessionId, { onDelete: 'cascade', onUpdate: 'cascade' }),
  subtestCode: text('subtest_code').notNull(),
  createdAt: createdAt(),
  legacyData: jsonb('legacy_data').notNull().default({}),
}, table => [
  uniqueIndex('study_session_subtests_session_code_uq').on(table.sessionId, table.subtestCode),
  index('study_session_subtests_subtest_code_idx').on(table.subtestCode),
])

export const activityTypes = pgTable('activity_types', {
  activityCode: text('activity_code').primaryKey(),
  activityName: text('activity_name'),
  backgroundColor: text('background_color'),
  textColor: text('text_color'),
  sortOrder: integer('sort_order'),
  isActive: boolean('is_active'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  legacyData: jsonb('legacy_data').notNull().default({}),
})

export const scheduleEntries = pgTable('schedule_entries', {
  scheduleId: text('schedule_id').primaryKey(),
  scheduleDate: date('schedule_date', { mode: 'string' }).notNull(),
  activityCode: text('activity_code').notNull().references(() => activityTypes.activityCode, { onDelete: 'restrict', onUpdate: 'cascade' }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  legacyData: jsonb('legacy_data').notNull().default({}),
}, table => [
  uniqueIndex('schedule_entries_date_activity_uq').on(table.scheduleDate, table.activityCode),
  index('schedule_entries_schedule_date_idx').on(table.scheduleDate),
])

export const notes = pgTable('notes', {
  noteId: text('note_id').primaryKey(),
  noteDate: date('note_date', { mode: 'string' }).notNull(),
  category: text('category').notNull(),
  content: text('content').notNull(),
  tryoutId: text('tryout_id').references(() => tryoutScores.tryoutId, { onDelete: 'set null', onUpdate: 'cascade' }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  legacyData: jsonb('legacy_data').notNull().default({}),
}, table => [
  index('notes_note_date_created_at_idx').on(table.noteDate, table.createdAt),
  index('notes_tryout_id_idx').on(table.tryoutId),
  check('notes_category_chk', sql`${table.category} in ('UTBK', 'RANDOM')`),
])

export const noteSubtests = pgTable('note_subtests', {
  noteSubtestId: text('note_subtest_id').primaryKey(),
  noteId: text('note_id').notNull().references(() => notes.noteId, { onDelete: 'cascade', onUpdate: 'cascade' }),
  subtestCode: text('subtest_code').notNull(),
  createdAt: createdAt(),
  legacyData: jsonb('legacy_data').notNull().default({}),
}, table => [
  uniqueIndex('note_subtests_note_code_uq').on(table.noteId, table.subtestCode),
  index('note_subtests_subtest_code_idx').on(table.subtestCode),
])

export const vocabularies = pgTable('vocabularies', {
  vocabularyId: text('vocabulary_id').primaryKey(),
  language: text('language').notNull(),
  word: text('word').notNull(),
  wordKey: text('word_key').notNull(),
  partOfSpeech: text('part_of_speech'),
  translationId: text('translation_id'),
  definition: text('definition'),
  exampleSentence: text('example_sentence'),
  exampleTranslation: text('example_translation'),
  exampleTranslationTarget: text('example_translation_target'),
  enrichmentStatus: text('enrichment_status').notNull().default('pending'),
  enrichedAt: timestamp('enriched_at', { withTimezone: true, mode: 'date' }),
  enrichmentModel: text('enrichment_model'),
  enrichmentError: text('enrichment_error'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  legacyData: jsonb('legacy_data').notNull().default({}),
}, table => [
  uniqueIndex('vocabularies_language_word_key_uq').on(table.language, table.wordKey),
  index('vocabularies_language_idx').on(table.language),
  index('vocabularies_enrichment_status_idx').on(table.enrichmentStatus),
  index('vocabularies_word_lower_idx').on(sql`lower(${table.word})`),
  check('vocabularies_language_chk', sql`${table.language} in ('EN', 'ID')`),
  check(
    'vocabularies_pos_chk',
    sql`${table.partOfSpeech} is null or ${table.partOfSpeech} in ('VERB', 'NOUN', 'ADJ', 'ADV', 'PREP', 'CONJ', 'PRON', 'DET', 'INTERJ', 'PHRASE')`,
  ),
  check(
    'vocabularies_enrichment_status_chk',
    sql`${table.enrichmentStatus} in ('pending', 'processing', 'completed', 'failed')`,
  ),
])

export const vocabularySynonyms = pgTable('vocabulary_synonyms', {
  synonymId: text('synonym_id').primaryKey(),
  vocabularyId: text('vocabulary_id').notNull().references(() => vocabularies.vocabularyId, { onDelete: 'cascade', onUpdate: 'cascade' }),
  synonym: text('synonym').notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: createdAt(),
  legacyData: jsonb('legacy_data').notNull().default({}),
}, table => [
  index('vocabulary_synonyms_vocabulary_id_sort_idx').on(table.vocabularyId, table.sortOrder),
])

export const requestLedger = pgTable('_request_ledger', {
  requestId: text('request_id').primaryKey(),
  action: text('action').notNull(),
  payloadHash: text('payload_hash').notNull(),
  status: text('status').notNull(),
  entityId: text('entity_id'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  result: jsonb('result'),
})

export const vocabularyImportBatches = pgTable('_vocabulary_import_batches', {
  importId: text('import_id').notNull(),
  batchNumber: integer('batch_number').notNull(),
  payloadHash: text('payload_hash').notNull(),
  status: text('status').notNull(),
  state: jsonb('state').notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, table => [
  uniqueIndex('vocabulary_import_batches_import_batch_uq').on(table.importId, table.batchNumber),
])

export const reminderLogs = pgTable('reminder_logs', {
  reminderLogId: text('reminder_log_id').primaryKey(),
  reminderKey: text('reminder_key'),
  reminderType: text('reminder_type'),
  scheduledFor: timestamp('scheduled_for', { withTimezone: true, mode: 'date' }),
  chatId: text('chat_id'),
  status: text('status'),
  attemptCount: integer('attempt_count'),
  lastError: text('last_error'),
  sentAt: timestamp('sent_at', { withTimezone: true, mode: 'date' }),
  createdAt: createdAt(),
  legacyData: jsonb('legacy_data').notNull().default({}),
}, table => [
  index('reminder_logs_reminder_key_idx').on(table.reminderKey),
  index('reminder_logs_scheduled_for_idx').on(table.scheduledFor),
  index('reminder_logs_status_idx').on(table.status),
])

export const legacySheetRows = pgTable('legacy_sheet_rows', {
  sheetName: text('sheet_name').notNull(),
  sourceRow: integer('source_row').notNull(),
  sourceValues: jsonb('source_values').notNull(),
}, table => [
  uniqueIndex('legacy_sheet_rows_sheet_row_uq').on(table.sheetName, table.sourceRow),
  index('legacy_sheet_rows_sheet_name_idx').on(table.sheetName),
])

export const schema = {
  settings,
  applications,
  tryoutScores,
  studySessions,
  studySessionSubtests,
  activityTypes,
  scheduleEntries,
  notes,
  noteSubtests,
  vocabularies,
  vocabularySynonyms,
  requestLedger,
  vocabularyImportBatches,
  reminderLogs,
  legacySheetRows,
}
