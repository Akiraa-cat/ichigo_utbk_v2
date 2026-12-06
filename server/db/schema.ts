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
  primaryKey,
  foreignKey,
} from 'drizzle-orm/pg-core'

const createdAt = (name = 'created_at') => timestamp(name, { withTimezone: true, mode: 'date' })
const updatedAt = (name = 'updated_at') => timestamp(name, { withTimezone: true, mode: 'date' })

export const higherEducationInstitutions = pgTable('higher_education_institutions', {
  institutionId: text('institution_id').primaryKey(),
  name: text('name').notNull(),
  institutionCode: text('institution_code').notNull(),
  institutionType: text('institution_type'),
  institutionGroup: text('institution_group'),
  institutionForm: text('institution_form'),
  status: text('status'),
  sourceName: text('source_name').notNull(),
  sourceUrl: text('source_url').notNull(),
  dataYear: integer('data_year').notNull(),
  sourceUpdatedAt: date('source_updated_at', { mode: 'string' }).notNull(),
}, table => [
  uniqueIndex('higher_education_institutions_code_uq').on(table.institutionCode),
  index('higher_education_institutions_name_lower_idx').on(sql`lower(${table.name})`),
])

export const studyPrograms = pgTable('study_programs', {
  studyProgramId: text('study_program_id').primaryKey(),
  institutionId: text('institution_id').notNull().references(() => higherEducationInstitutions.institutionId, { onDelete: 'restrict', onUpdate: 'cascade' }),
  name: text('name').notNull(),
  programCode: text('program_code').notNull(),
  degreeLevel: text('degree_level'),
  degreeGroup: text('degree_group'),
  status: text('status').notNull(),
  sourceName: text('source_name').notNull(),
  sourceUrl: text('source_url').notNull(),
  dataYear: integer('data_year').notNull(),
  sourceUpdatedAt: date('source_updated_at', { mode: 'string' }).notNull(),
}, table => [
  uniqueIndex('study_programs_id_institution_uq').on(table.studyProgramId, table.institutionId),
  uniqueIndex('study_programs_source_key_uq').on(table.institutionId, table.programCode, table.name, table.degreeLevel),
  index('study_programs_institution_name_lower_idx').on(table.institutionId, sql`lower(${table.name})`),
])

export const users = pgTable('users', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verified').notNull().default(false),
  image: text('image'),
  username: text('username').unique(),
  displayUsername: text('display_username'),
  onboardingCompleted: boolean('onboarding_completed').notNull().default(false),
  mustChangePassword: boolean('must_change_password').notNull().default(false),
  fullName: text('full_name'),
  learningGoal: text('learning_goal'),
  schoolName: text('school_name'),
  educationLevel: text('education_level'),
  graduationYear: integer('graduation_year'),
  targetUniversity: text('target_university'),
  targetMajor: text('target_major'),
  secondTargetUniversity: text('second_target_university'),
  secondTargetMajor: text('second_target_major'),
  universityChoice1Id: text('university_choice_1_id').references(() => higherEducationInstitutions.institutionId, { onDelete: 'restrict', onUpdate: 'cascade' }),
  studyProgramChoice1Id: text('study_program_choice_1_id'),
  universityChoice2Id: text('university_choice_2_id').references(() => higherEducationInstitutions.institutionId, { onDelete: 'restrict', onUpdate: 'cascade' }),
  studyProgramChoice2Id: text('study_program_choice_2_id'),
  targetScore: integer('target_score'),
  targetSubtests: text('target_subtests'),
  reminderPreference: text('reminder_preference'),
  utbkDate: date('utbk_date', { mode: 'string' }).notNull().default('2027-04-23'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, table => [
  foreignKey({
    name: 'users_choice_1_program_institution_fk',
    columns: [table.studyProgramChoice1Id, table.universityChoice1Id],
    foreignColumns: [studyPrograms.studyProgramId, studyPrograms.institutionId],
  }).onDelete('restrict').onUpdate('cascade'),
  foreignKey({
    name: 'users_choice_2_program_institution_fk',
    columns: [table.studyProgramChoice2Id, table.universityChoice2Id],
    foreignColumns: [studyPrograms.studyProgramId, studyPrograms.institutionId],
  }).onDelete('restrict').onUpdate('cascade'),
  check('users_choice_1_pair_chk', sql`(${table.universityChoice1Id} is null) = (${table.studyProgramChoice1Id} is null)`),
  check('users_choice_2_pair_chk', sql`(${table.universityChoice2Id} is null) = (${table.studyProgramChoice2Id} is null)`),
  index('users_university_choice_1_idx').on(table.universityChoice1Id),
  index('users_university_choice_2_idx').on(table.universityChoice2Id),
])

export const authSessions = pgTable('auth_sessions', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
  token: text('token').notNull().unique(),
  expiresAt: timestamp('expires_at', { withTimezone: true, mode: 'date' }).notNull(),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, table => [index('auth_sessions_user_id_idx').on(table.userId)])

export const authAccounts = pgTable('auth_accounts', {
  id: text('id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
  accountId: text('account_id').notNull(),
  providerId: text('provider_id').notNull(),
  accessToken: text('access_token'),
  refreshToken: text('refresh_token'),
  idToken: text('id_token'),
  accessTokenExpiresAt: timestamp('access_token_expires_at', { withTimezone: true, mode: 'date' }),
  refreshTokenExpiresAt: timestamp('refresh_token_expires_at', { withTimezone: true, mode: 'date' }),
  scope: text('scope'),
  password: text('password'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, table => [
  index('auth_accounts_user_id_idx').on(table.userId),
  uniqueIndex('auth_accounts_provider_account_uq').on(table.providerId, table.accountId),
])

export const authVerifications = pgTable('auth_verifications', {
  id: text('id').primaryKey(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: timestamp('expires_at', { withTimezone: true, mode: 'date' }).notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, table => [index('auth_verifications_identifier_idx').on(table.identifier)])

export const settings = pgTable('settings', {
  settingKey: text('setting_key').notNull(),
  settingValue: jsonb('setting_value').notNull(),
  updatedAt: updatedAt(),
  legacyData: jsonb('legacy_data').notNull().default({}),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
}, table => [
  primaryKey({ columns: [table.userId, table.settingKey], name: 'settings_user_key_pk' }),
  index('settings_user_id_idx').on(table.userId),
])

export const applications = pgTable('applications', {
  applicationId: text('application_id').primaryKey(),
  applicationName: text('application_name').notNull(),
  chartColor: text('chart_color'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  legacyData: jsonb('legacy_data').notNull().default({}),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
}, table => [
  uniqueIndex('applications_user_name_lower_uq').on(table.userId, sql`lower(${table.applicationName})`),
  index('applications_user_id_idx').on(table.userId),
])

export const tryoutScores = pgTable('tryout_scores', {
  tryoutId: text('tryout_id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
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
  index('tryout_scores_user_id_idx').on(table.userId),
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
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
  studyDate: date('study_date', { mode: 'string' }).notNull(),
  startTime: time('start_time', { withTimezone: false }),
  durationMinutes: integer('duration_minutes'),
  notes: text('notes'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  legacyData: jsonb('legacy_data').notNull().default({}),
}, table => [
  index('study_sessions_user_id_idx').on(table.userId),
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
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
  scheduleDate: date('schedule_date', { mode: 'string' }).notNull(),
  activityCode: text('activity_code').notNull().references(() => activityTypes.activityCode, { onDelete: 'restrict', onUpdate: 'cascade' }),
  title: text('title'),
  details: text('details'),
  scheduledTime: time('scheduled_time'),
  status: text('status').notNull().default('scheduled'),
  completedAt: timestamp('completed_at', { withTimezone: true, mode: 'date' }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  legacyData: jsonb('legacy_data').notNull().default({}),
}, table => [
  index('schedule_entries_user_id_idx').on(table.userId),
  uniqueIndex('schedule_entries_user_date_activity_uq').on(table.userId, table.scheduleDate, table.activityCode),
  index('schedule_entries_schedule_date_idx').on(table.scheduleDate),
  check('schedule_entries_status_chk', sql`${table.status} in ('scheduled', 'completed', 'cancelled')`),
])

export const notes = pgTable('notes', {
  noteId: text('note_id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
  noteDate: date('note_date', { mode: 'string' }).notNull(),
  category: text('category').notNull(),
  content: text('content').notNull(),
  tryoutId: text('tryout_id').references(() => tryoutScores.tryoutId, { onDelete: 'set null', onUpdate: 'cascade' }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  legacyData: jsonb('legacy_data').notNull().default({}),
}, table => [
  index('notes_user_id_idx').on(table.userId),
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

export const materiFolders = pgTable('materi_folders', {
  folderId: text('folder_id').primaryKey(),
  ownerId: text('owner_id').references(() => users.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
  parentFolderId: text('parent_folder_id'),
  name: text('name').notNull(),
  slug: text('slug').notNull().unique(),
  description: text('description'),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, table => [
  foreignKey({
    name: 'materi_folders_parent_fk',
    columns: [table.parentFolderId],
    foreignColumns: [table.folderId],
  }).onDelete('cascade').onUpdate('cascade'),
  index('materi_folders_parent_sort_idx').on(table.parentFolderId, table.sortOrder),
])

export const materiContents = pgTable('materi_contents', {
  contentId: text('content_id').primaryKey(),
  ownerId: text('owner_id').references(() => users.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
  folderId: text('folder_id').notNull().references(() => materiFolders.folderId, { onDelete: 'cascade', onUpdate: 'cascade' }),
  contentType: text('content_type').notNull().default('lesson'),
  title: text('title').notNull(),
  contentData: jsonb('content_data').notNull().default({}),
  reviewStatus: text('review_status').notNull().default('not_required'),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, table => [
  index('materi_contents_folder_sort_idx').on(table.folderId, table.sortOrder),
  index('materi_contents_type_idx').on(table.contentType),
  check('materi_contents_type_chk', sql`${table.contentType} = 'lesson'`),
  check('materi_contents_review_status_chk', sql`${table.reviewStatus} in ('not_required', 'review_required', 'verified')`),
])

export type KataBakuFormClassification = 'nonstandard' | 'standard_variant' | 'needs_review'
export type KataBakuWordForm = {
  word: string
  classification: KataBakuFormClassification
}

export const kataBakuPairs = pgTable('kata_baku_pairs', {
  pairId: text('pair_id').primaryKey(),
  groupNumber: integer('group_number').notNull().default(1),
  standardWord: text('standard_word').notNull(),
  wordForms: jsonb('word_forms').$type<KataBakuWordForm[]>().notNull().default([]),
  definition: text('definition'),
  exampleUsage: text('example_usage'),
  kbbiReference: text('kbbi_reference'),
  reviewNote: text('review_note'),
  sourceNote: text('source_note'),
  reviewStatus: text('review_status').notNull().default('review_required'),
  sortOrder: integer('sort_order').notNull().default(0),
  archivedAt: timestamp('archived_at', { withTimezone: true, mode: 'date' }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, table => [
  uniqueIndex('kata_baku_pairs_standard_word_uq')
    .on(sql`lower(${table.standardWord})`)
    .where(sql`${table.archivedAt} IS NULL`),
  index('kata_baku_pairs_group_sort_idx').on(table.groupNumber, table.sortOrder),
  index('kata_baku_pairs_sort_idx').on(table.sortOrder, table.standardWord),
  check('kata_baku_pairs_word_forms_array_chk', sql`jsonb_typeof(${table.wordForms}) = 'array'`),
  check('kata_baku_pairs_review_status_chk', sql`${table.reviewStatus} in ('review_required', 'verified')`),
])

export const kataBakuProgress = pgTable('kata_baku_progress', {
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
  pairId: text('pair_id').notNull().references(() => kataBakuPairs.pairId, { onDelete: 'cascade', onUpdate: 'cascade' }),
  masteryStatus: text('mastery_status').notNull().default('unlearned'),
  flashcardsCompleted: integer('flashcards_completed').notNull().default(0),
  studyAttempts: integer('study_attempts').notNull().default(0),
  correctAnswers: integer('correct_answers').notNull().default(0),
  incorrectAnswers: integer('incorrect_answers').notNull().default(0),
  lastReviewedAt: timestamp('last_reviewed_at', { withTimezone: true, mode: 'date' }),
  updatedAt: updatedAt(),
}, table => [
  primaryKey({ columns: [table.userId, table.pairId], name: 'kata_baku_progress_user_pair_pk' }),
  index('kata_baku_progress_pair_idx').on(table.pairId),
  check('kata_baku_progress_mastery_status_chk', sql`${table.masteryStatus} in ('unlearned', 'mastered')`),
  check('kata_baku_progress_counts_chk', sql`${table.flashcardsCompleted} >= 0 and ${table.studyAttempts} >= 0 and ${table.correctAnswers} >= 0 and ${table.incorrectAnswers} >= 0 and ${table.correctAnswers} + ${table.incorrectAnswers} = ${table.studyAttempts}`),
])

export const materiProgress = pgTable('materi_progress', {
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
  contentId: text('content_id').notNull().references(() => materiContents.contentId, { onDelete: 'cascade', onUpdate: 'cascade' }),
  masteryStatus: text('mastery_status').notNull().default('unlearned'),
  attempts: integer('attempts').notNull().default(0),
  correctAttempts: integer('correct_attempts').notNull().default(0),
  lastReviewedAt: timestamp('last_reviewed_at', { withTimezone: true, mode: 'date' }),
  updatedAt: updatedAt(),
}, table => [
  primaryKey({ columns: [table.userId, table.contentId], name: 'materi_progress_user_content_pk' }),
  index('materi_progress_content_idx').on(table.contentId),
  check('materi_progress_mastery_status_chk', sql`${table.masteryStatus} in ('unlearned', 'mastered')`),
  check('materi_progress_attempts_chk', sql`${table.attempts} >= 0 and ${table.correctAttempts} >= 0 and ${table.correctAttempts} <= ${table.attempts}`),
])

export const materiDrafts = pgTable('materi_drafts', {
  draftId: text('draft_id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
  folderId: text('folder_id').notNull().references(() => materiFolders.folderId, { onDelete: 'cascade', onUpdate: 'cascade' }),
  subjectName: text('subject_name').notNull().default('Matematika'),
  folderPath: text('folder_path').notNull().default('Matematika'),
  folderDescription: text('folder_description').notNull().default(''),
  topic: text('topic').notNull(),
  description: text('description'),
  depth: text('depth').notNull().default('intermediate'),
  language: text('language').notNull().default('Bahasa Indonesia'),
  title: text('title').notNull(),
  contentData: jsonb('content_data').notNull(),
  revisionSourceContentId: text('revision_source_content_id').references(() => materiContents.contentId, { onDelete: 'cascade', onUpdate: 'cascade' }),
  revisionTargetContentId: text('revision_target_content_id').references(() => materiContents.contentId, { onDelete: 'cascade', onUpdate: 'cascade' }),
  revisionTargetUpdatedAt: timestamp('revision_target_updated_at', { withTimezone: true, mode: 'date' }),
  revisionScope: text('revision_scope'),
  revisionSectionIndex: integer('revision_section_index'),
  revisionInstructions: text('revision_instructions'),
  status: text('status').notNull().default('draft'),
  publishedContentId: text('published_content_id').references(() => materiContents.contentId, { onDelete: 'cascade', onUpdate: 'cascade' }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, table => [
  index('materi_drafts_user_status_updated_idx').on(table.userId, table.status, table.updatedAt),
  index('materi_drafts_folder_status_idx').on(table.folderId, table.status),
  check('materi_drafts_status_chk', sql`${table.status} in ('draft', 'approved', 'declined')`),
  check('materi_drafts_depth_chk', sql`${table.depth} in ('basic', 'intermediate', 'deep')`),
  check('materi_drafts_revision_scope_chk', sql`${table.revisionScope} is null or ${table.revisionScope} in ('whole', 'section')`),
  check('materi_drafts_revision_target_chk', sql`${table.revisionTargetContentId} is null or ${table.revisionTargetContentId} = ${table.revisionSourceContentId}`),
  check(
    'materi_drafts_approval_content_chk',
    sql`(${table.status} = 'approved' and ${table.publishedContentId} is not null) or (${table.status} <> 'approved' and ${table.publishedContentId} is null)`,
  ),
])

export const materiContentVersions = pgTable('materi_content_versions', {
  versionId: text('version_id').primaryKey(),
  contentId: text('content_id').notNull().references(() => materiContents.contentId, { onDelete: 'cascade', onUpdate: 'cascade' }),
  createdBy: text('created_by').notNull().references(() => users.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
  versionNumber: integer('version_number').notNull(),
  title: text('title').notNull(),
  contentData: jsonb('content_data').notNull(),
  reviewStatus: text('review_status').notNull(),
  changeSummary: text('change_summary').notNull(),
  createdAt: createdAt(),
}, table => [
  uniqueIndex('materi_content_versions_content_number_uq').on(table.contentId, table.versionNumber),
  index('materi_content_versions_content_created_idx').on(table.contentId, table.createdAt),
  check('materi_content_versions_number_chk', sql`${table.versionNumber} > 0`),
  check('materi_content_versions_review_status_chk', sql`${table.reviewStatus} in ('not_required', 'review_required', 'verified')`),
])

export const conceptCheckpointAttempts = pgTable('concept_checkpoint_attempts', {
  attemptId: text('attempt_id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
  nodeId: text('node_id'),
  contentId: text('content_id').references(() => materiContents.contentId, { onDelete: 'cascade', onUpdate: 'cascade' }),
  provider: text('provider'),
  model: text('model'),
  questions: jsonb('questions').notNull(),
  responses: jsonb('responses').notNull().default([]),
  correctCount: integer('correct_count').notNull().default(0),
  totalQuestions: integer('total_questions').notNull(),
  accuracy: real('accuracy'),
  difficultyScores: jsonb('difficulty_scores').notNull().default({}),
  status: text('status').notNull().default('in_progress'),
  masteryStatusAfter: text('mastery_status_after'),
  createdAt: createdAt(),
  completedAt: timestamp('completed_at', { withTimezone: true, mode: 'date' }),
}, table => [
  index('concept_checkpoint_attempts_user_node_created_idx').on(table.userId, table.nodeId, table.createdAt),
  index('concept_checkpoint_attempts_user_content_created_idx').on(table.userId, table.contentId, table.createdAt),
  check(
    'concept_checkpoint_attempts_target_chk',
    sql`(${table.nodeId} is not null and ${table.contentId} is null) or (${table.nodeId} is null and ${table.contentId} is not null)`,
  ),
  check('concept_checkpoint_attempts_status_chk', sql`${table.status} in ('in_progress', 'completed')`),
  check(
    'concept_checkpoint_attempts_counts_chk',
    sql`${table.totalQuestions} between 3 and 5 and ${table.correctCount} >= 0 and ${table.correctCount} <= ${table.totalQuestions}`,
  ),
  check(
    'concept_checkpoint_attempts_accuracy_chk',
    sql`${table.accuracy} is null or (${table.accuracy} >= 0 and ${table.accuracy} <= 100)`,
  ),
  check(
    'concept_checkpoint_attempts_mastery_chk',
    sql`${table.masteryStatusAfter} is null or ${table.masteryStatusAfter} in ('unlearned', 'learning', 'reinforcement', 'mastered')`,
  ),
])

export const conceptMastery = pgTable('concept_mastery', {
  masteryId: text('mastery_id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
  nodeId: text('node_id'),
  contentId: text('content_id').references(() => materiContents.contentId, { onDelete: 'cascade', onUpdate: 'cascade' }),
  masteryStatus: text('mastery_status').notNull().default('unlearned'),
  attempts: integer('attempts').notNull().default(0),
  qualifyingStreak: integer('qualifying_streak').notNull().default(0),
  bestAccuracy: real('best_accuracy'),
  lastAccuracy: real('last_accuracy'),
  lastCompletedAt: timestamp('last_completed_at', { withTimezone: true, mode: 'date' }),
  updatedAt: updatedAt(),
}, table => [
  uniqueIndex('concept_mastery_user_node_uq').on(table.userId, table.nodeId).where(sql`${table.nodeId} is not null`),
  uniqueIndex('concept_mastery_user_content_uq').on(table.userId, table.contentId).where(sql`${table.contentId} is not null`),
  check(
    'concept_mastery_target_chk',
    sql`(${table.nodeId} is not null and ${table.contentId} is null) or (${table.nodeId} is null and ${table.contentId} is not null)`,
  ),
  check(
    'concept_mastery_status_chk',
    sql`${table.masteryStatus} in ('unlearned', 'learning', 'reinforcement', 'mastered')`,
  ),
  check(
    'concept_mastery_counts_chk',
    sql`${table.attempts} >= 0 and ${table.qualifyingStreak} >= 0 and ${table.qualifyingStreak} <= ${table.attempts}`,
  ),
  check(
    'concept_mastery_accuracy_chk',
    sql`(${table.bestAccuracy} is null or (${table.bestAccuracy} >= 0 and ${table.bestAccuracy} <= 100)) and (${table.lastAccuracy} is null or (${table.lastAccuracy} >= 0 and ${table.lastAccuracy} <= 100))`,
  ),
])

export const fundamentalQuestionPackages = pgTable('fundamental_question_packages', {
  packageId: text('package_id').primaryKey(),
  packageDate: date('package_date', { mode: 'string' }).notNull().unique(),
  generatorVersion: integer('generator_version').notNull(),
  questions: jsonb('questions').notNull(),
  createdAt: createdAt().notNull().defaultNow(),
}, table => [
  check('fundamental_question_packages_version_chk', sql`${table.generatorVersion} > 0`),
  index('fundamental_question_packages_date_idx').on(table.packageDate),
])

export const fundamentalDailySessions = pgTable('fundamental_daily_sessions', {
  sessionId: text('session_id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
  packageId: text('package_id').notNull().references(() => fundamentalQuestionPackages.packageId, { onDelete: 'restrict', onUpdate: 'cascade' }),
  sessionDate: date('session_date', { mode: 'string' }).notNull(),
  mode: text('mode').notNull(),
  status: text('status').notNull(),
  answers: jsonb('answers').notNull().default({}),
  answerUpdatedAt: jsonb('answer_updated_at').notNull().default({}),
  startedAt: timestamp('started_at', { withTimezone: true, mode: 'date' }).notNull(),
  deadlineAt: timestamp('deadline_at', { withTimezone: true, mode: 'date' }),
  completedAt: timestamp('completed_at', { withTimezone: true, mode: 'date' }),
  durationSeconds: integer('duration_seconds'),
  timerDurationMinutes: integer('timer_duration_minutes'),
}, table => [
  index('fundamental_daily_sessions_user_date_idx').on(table.userId, table.sessionDate),
  index('fundamental_daily_sessions_package_idx').on(table.packageId),
  uniqueIndex('fundamental_daily_sessions_active_flexible_uq')
    .on(table.userId, table.packageId)
    .where(sql`${table.mode} = 'flexible' and ${table.status} in ('in_progress', 'paused')`),
  check('fundamental_daily_sessions_mode_chk', sql`${table.mode} in ('flexible', 'challenge')`),
  check('fundamental_daily_sessions_status_chk', sql`${table.status} in ('in_progress', 'paused', 'completed', 'abandoned', 'expired')`),
  check('fundamental_daily_sessions_timer_chk', sql`
    (${table.mode} = 'flexible' and ${table.timerDurationMinutes} is null and ${table.deadlineAt} is null)
    or (${table.mode} = 'challenge' and ${table.timerDurationMinutes} between 5 and 60 and ${table.timerDurationMinutes} % 5 = 0 and ${table.deadlineAt} is not null)
  `),
  check('fundamental_daily_sessions_duration_chk', sql`${table.durationSeconds} is null or ${table.durationSeconds} >= 0`),
])

export const fundamentalDailyResults = pgTable('fundamental_daily_results', {
  resultId: text('result_id').primaryKey(),
  sessionId: text('session_id').notNull().unique().references(() => fundamentalDailySessions.sessionId, { onDelete: 'cascade', onUpdate: 'cascade' }),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
  packageId: text('package_id').notNull().references(() => fundamentalQuestionPackages.packageId, { onDelete: 'restrict', onUpdate: 'cascade' }),
  totalQuestions: integer('total_questions').notNull(),
  correctCount: integer('correct_count').notNull(),
  incorrectCount: integer('incorrect_count').notNull(),
  unansweredCount: integer('unanswered_count').notNull(),
  accuracy: real('accuracy').notNull(),
  durationSeconds: integer('duration_seconds').notNull(),
  mode: text('mode').notNull(),
  completionStatus: text('completion_status').notNull(),
  answerDetails: jsonb('answer_details').notNull(),
  submittedAt: timestamp('submitted_at', { withTimezone: true, mode: 'date' }).notNull(),
}, table => [
  index('fundamental_daily_results_user_submitted_idx').on(table.userId, table.submittedAt),
  index('fundamental_daily_results_user_package_idx').on(table.userId, table.packageId),
  check('fundamental_daily_results_total_chk', sql`${table.totalQuestions} = 50`),
  check('fundamental_daily_results_counts_chk', sql`
    ${table.correctCount} >= 0 and ${table.incorrectCount} >= 0 and ${table.unansweredCount} >= 0
    and ${table.correctCount} + ${table.incorrectCount} + ${table.unansweredCount} = ${table.totalQuestions}
  `),
  check('fundamental_daily_results_accuracy_chk', sql`${table.accuracy} between 0 and 100`),
  check('fundamental_daily_results_duration_chk', sql`${table.durationSeconds} >= 0`),
  check('fundamental_daily_results_mode_chk', sql`${table.mode} in ('flexible', 'challenge')`),
  check('fundamental_daily_results_status_chk', sql`${table.completionStatus} in ('completed', 'expired')`),
])

export const fundamentalStreakStates = pgTable('fundamental_streak_states', {
  userId: text('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
  currentStreak: integer('current_streak').notNull().default(0),
  longestStreak: integer('longest_streak').notNull().default(0),
  lastCompletedDate: date('last_completed_date', { mode: 'string' }),
  status: text('status').notNull().default('inactive'),
  updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
}, table => [
  check('fundamental_streak_states_current_chk', sql`${table.currentStreak} >= 0`),
  check('fundamental_streak_states_longest_chk', sql`${table.longestStreak} >= ${table.currentStreak}`),
  check('fundamental_streak_states_status_chk', sql`${table.status} in ('active', 'frozen', 'inactive')`),
])

export const fundamentalStreakMonthlyQuotas = pgTable('fundamental_streak_monthly_quotas', {
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
  yearMonth: text('year_month').notNull(),
  freezeUsed: integer('freeze_used').notNull().default(0),
  restoreUsed: integer('restore_used').notNull().default(0),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
}, table => [
  primaryKey({ columns: [table.userId, table.yearMonth], name: 'fundamental_streak_monthly_quotas_pk' }),
  check('fundamental_streak_monthly_quotas_month_chk', sql`${table.yearMonth} ~ '^\\d{4}-(0[1-9]|1[0-2])$'`),
  check('fundamental_streak_monthly_quotas_freeze_chk', sql`${table.freezeUsed} between 0 and 5`),
  check('fundamental_streak_monthly_quotas_restore_chk', sql`${table.restoreUsed} between 0 and 2`),
])

export const fundamentalStreakDailyRecords = pgTable('fundamental_streak_daily_records', {
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
  recordDate: date('record_date', { mode: 'string' }).notNull(),
  status: text('status').notNull(),
  resultId: text('result_id').references(() => fundamentalDailyResults.resultId, { onDelete: 'set null', onUpdate: 'cascade' }),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
}, table => [
  primaryKey({ columns: [table.userId, table.recordDate], name: 'fundamental_streak_daily_records_pk' }),
  check('fundamental_streak_daily_records_status_chk', sql`${table.status} in ('completed', 'frozen', 'missed')`),
  index('fundamental_streak_daily_records_user_status_idx').on(table.userId, table.status),
])

export const fundamentalStreakTransactions = pgTable('fundamental_streak_transactions', {
  transactionId: text('transaction_id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
  transactionType: text('transaction_type').notNull(),
  relatedDate: date('related_date', { mode: 'string' }).notNull(),
  yearMonth: text('year_month').notNull(),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
}, table => [
  check('fundamental_streak_transactions_type_chk', sql`${table.transactionType} in ('freeze_used', 'restore_used', 'monthly_reset')`),
  uniqueIndex('fundamental_streak_transactions_user_type_date_uq')
    .on(table.userId, table.transactionType, table.relatedDate),
  index('fundamental_streak_transactions_user_created_idx').on(table.userId, table.createdAt),
])

export const miniExamMaterials = pgTable('mini_exam_materials', {
  materialId: text('material_id').primaryKey(),
  domain: text('domain').notNull(),
  subCategory: text('sub_category').notNull(),
  title: text('title').notNull(),
  tier: text('tier').notNull(),
  priority: text('priority').notNull(),
  targetQuestions: integer('target_questions').notNull(),
  drillMix: jsonb('drill_mix').$type<Record<'fundamental' | 'intermediate' | 'advanced', number>>().notNull(),
  isCurrentSource: boolean('is_current_source').notNull().default(true),
  sourceVersion: integer('source_version').notNull().default(1),
  createdAt: createdAt().notNull().defaultNow(),
  updatedAt: updatedAt().notNull().defaultNow(),
}, table => [
  check('mini_exam_materials_tier_chk', sql`${table.tier} in ('fundamental', 'intermediate', 'advanced')`),
  check('mini_exam_materials_priority_chk', sql`${table.priority} in ('core', 'high', 'very_high')`),
  check('mini_exam_materials_target_chk', sql`${table.targetQuestions} > 0`),
  index('mini_exam_materials_domain_tier_idx').on(table.domain, table.tier, table.isCurrentSource),
])

export const miniExamMissions = pgTable('mini_exam_missions', {
  missionId: text('mission_id').primaryKey(),
  periodKey: text('period_key').notNull().unique(),
  level: text('level').notNull(),
  domain: text('domain').notNull(),
  periodStart: date('period_start', { mode: 'string' }).notNull(),
  availableAt: timestamp('available_at', { withTimezone: true, mode: 'date' }).notNull(),
  deadlineAt: timestamp('deadline_at', { withTimezone: true, mode: 'date' }).notNull(),
  status: text('status').notNull(),
  questionCount: integer('question_count').notNull().default(0),
  reuseNotes: jsonb('reuse_notes').$type<Array<{ sourceTier: string; requested: number; included: number }>>().notNull().default([]),
  generationVersion: integer('generation_version').notNull(),
  generationStartedAt: timestamp('generation_started_at', { withTimezone: true, mode: 'date' }),
  retryAfterAt: timestamp('retry_after_at', { withTimezone: true, mode: 'date' }),
  publishedAt: timestamp('published_at', { withTimezone: true, mode: 'date' }),
  errorMessage: text('error_message'),
  createdAt: createdAt().notNull().defaultNow(),
  updatedAt: updatedAt().notNull().defaultNow(),
}, table => [
  check('mini_exam_missions_level_chk', sql`${table.level} in ('fundamental', 'intermediate', 'advanced')`),
  check('mini_exam_missions_status_chk', sql`${table.status} in ('generating', 'prepared', 'available', 'failed')`),
  check('mini_exam_missions_question_count_chk', sql`${table.questionCount} >= 0 and ${table.questionCount} <= 30`),
  check('mini_exam_missions_deadline_chk', sql`${table.deadlineAt} > ${table.availableAt}`),
  index('mini_exam_missions_level_domain_period_idx').on(table.level, table.domain, table.periodStart),
  index('mini_exam_missions_status_period_idx').on(table.status, table.periodStart),
])

export const miniExamMissionMaterials = pgTable('mini_exam_mission_materials', {
  missionId: text('mission_id').notNull().references(() => miniExamMissions.missionId, { onDelete: 'cascade', onUpdate: 'cascade' }),
  materialId: text('material_id').notNull().references(() => miniExamMaterials.materialId, { onDelete: 'restrict', onUpdate: 'cascade' }),
  questionCount: integer('question_count').notNull(),
  position: integer('position').notNull(),
  materialSnapshot: jsonb('material_snapshot').$type<{
    materialId: string
    domain: string
    subCategory: string
    title: string
    tier: string
    priority: string
    targetQuestions: number
    sourceVersion: number
  }>().notNull(),
}, table => [
  primaryKey({ columns: [table.missionId, table.materialId], name: 'mini_exam_mission_materials_pk' }),
  uniqueIndex('mini_exam_mission_materials_position_uq').on(table.missionId, table.position),
  check('mini_exam_mission_materials_count_chk', sql`${table.questionCount} > 0`),
  index('mini_exam_mission_materials_material_idx').on(table.materialId),
])

export const miniExamQuestionBank = pgTable('mini_exam_question_bank', {
  questionId: text('question_id').primaryKey(),
  materialId: text('material_id').notNull().references(() => miniExamMaterials.materialId, { onDelete: 'restrict', onUpdate: 'cascade' }),
  sourceTier: text('source_tier').notNull(),
  difficulty: text('difficulty').notNull(),
  question: text('question').notNull(),
  options: jsonb('options').$type<Array<{ id: 'A' | 'B' | 'C' | 'D' | 'E'; text: string }>>().notNull(),
  correctOption: text('correct_option').notNull(),
  concept: text('concept').notNull(),
  explanation: text('explanation').notNull(),
  distractorRationales: jsonb('distractor_rationales').$type<Record<string, string>>().notNull(),
  sourceVersion: integer('source_version').notNull(),
  contentHash: text('content_hash').notNull(),
  createdAt: createdAt().notNull().defaultNow(),
}, table => [
  check('mini_exam_question_bank_tier_chk', sql`${table.sourceTier} in ('fundamental', 'intermediate', 'advanced')`),
  check('mini_exam_question_bank_difficulty_chk', sql`${table.difficulty} in ('easy', 'medium', 'hard')`),
  check('mini_exam_question_bank_correct_option_chk', sql`${table.correctOption} in ('A', 'B', 'C', 'D', 'E')`),
  uniqueIndex('mini_exam_question_bank_material_version_hash_uq')
    .on(table.materialId, table.sourceVersion, table.contentHash),
  index('mini_exam_question_bank_material_difficulty_idx').on(table.materialId, table.difficulty),
  index('mini_exam_question_bank_source_tier_idx').on(table.sourceTier, table.materialId),
])

export const miniExamMissionQuestions = pgTable('mini_exam_mission_questions', {
  missionId: text('mission_id').notNull().references(() => miniExamMissions.missionId, { onDelete: 'cascade', onUpdate: 'cascade' }),
  questionId: text('question_id').notNull().references(() => miniExamQuestionBank.questionId, { onDelete: 'restrict', onUpdate: 'cascade' }),
  position: integer('position').notNull(),
  isReused: boolean('is_reused').notNull().default(false),
}, table => [
  primaryKey({ columns: [table.missionId, table.questionId], name: 'mini_exam_mission_questions_pk' }),
  uniqueIndex('mini_exam_mission_questions_position_uq').on(table.missionId, table.position),
  check('mini_exam_mission_questions_position_chk', sql`${table.position} between 1 and 30`),
  index('mini_exam_mission_questions_question_idx').on(table.questionId),
])

export const miniExamAttempts = pgTable('mini_exam_attempts', {
  attemptId: text('attempt_id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
  missionId: text('mission_id').notNull().references(() => miniExamMissions.missionId, { onDelete: 'restrict', onUpdate: 'cascade' }),
  status: text('status').notNull(),
  startedAt: timestamp('started_at', { withTimezone: true, mode: 'date' }).notNull(),
  submittedAt: timestamp('submitted_at', { withTimezone: true, mode: 'date' }),
  durationSeconds: integer('duration_seconds'),
  score: real('score'),
  correctCount: integer('correct_count'),
  incorrectCount: integer('incorrect_count'),
  accuracy: real('accuracy'),
}, table => [
  uniqueIndex('mini_exam_attempts_user_mission_in_progress_uq')
    .on(table.userId, table.missionId)
    .where(sql`${table.status} = 'in_progress'`),
  uniqueIndex('mini_exam_attempts_id_mission_uq').on(table.attemptId, table.missionId),
  index('mini_exam_attempts_user_submitted_idx').on(table.userId, table.submittedAt),
  check('mini_exam_attempts_status_chk', sql`${table.status} in ('in_progress', 'completed')`),
  check('mini_exam_attempts_result_chk', sql`
    (${table.status} = 'in_progress' and ${table.submittedAt} is null and ${table.score} is null)
    or (${table.status} = 'completed' and ${table.submittedAt} is not null and ${table.durationSeconds} >= 0
      and ${table.score} between 0 and 100 and ${table.correctCount} >= 0 and ${table.incorrectCount} >= 0
      and ${table.accuracy} between 0 and 100)
  `),
])

export const miniExamAnswers = pgTable('mini_exam_answers', {
  answerId: text('answer_id').primaryKey(),
  attemptId: text('attempt_id').notNull().references(() => miniExamAttempts.attemptId, { onDelete: 'cascade', onUpdate: 'cascade' }),
  questionId: text('question_id').notNull().references(() => miniExamQuestionBank.questionId, { onDelete: 'restrict', onUpdate: 'cascade' }),
  selectedOption: text('selected_option').notNull(),
  isCorrect: boolean('is_correct'),
  createdAt: createdAt().notNull().defaultNow(),
  updatedAt: updatedAt().notNull().defaultNow(),
}, table => [
  uniqueIndex('mini_exam_answers_attempt_question_uq').on(table.attemptId, table.questionId),
  check('mini_exam_answers_option_chk', sql`${table.selectedOption} in ('A', 'B', 'C', 'D', 'E')`),
  index('mini_exam_answers_attempt_idx').on(table.attemptId),
])

export const miniExamSchedulerState = pgTable('mini_exam_scheduler_state', {
  stateKey: text('state_key').primaryKey(),
  anchorMonday: date('anchor_monday', { mode: 'string' }).notNull(),
  createdAt: createdAt().notNull().defaultNow(),
  updatedAt: updatedAt().notNull().defaultNow(),
})

export const knowledgeGraphNodes = pgTable('knowledge_graph_nodes', {
  nodeId: text('node_id').primaryKey(),
  parentId: text('parent_id'),
  level: integer('level').notNull(),
  isAtom: boolean('is_atom').notNull(),
  title: text('title').notNull(),
  description: text('description').notNull(),
  isCurrentSource: boolean('is_current_source').notNull().default(true),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, table => [
  foreignKey({
    name: 'knowledge_graph_nodes_parent_id_fk',
    columns: [table.parentId],
    foreignColumns: [table.nodeId],
  }).onDelete('restrict').onUpdate('cascade'),
  index('knowledge_graph_nodes_parent_idx').on(table.parentId),
  index('knowledge_graph_nodes_atom_idx').on(table.isAtom),
  check('knowledge_graph_nodes_level_chk', sql`${table.level} >= 1`),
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
  userId: text('user_id').references(() => users.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
}, table => [index('request_ledger_user_id_idx').on(table.userId)])

export const vocabularyImportBatches = pgTable('_vocabulary_import_batches', {
  importId: text('import_id').notNull(),
  batchNumber: integer('batch_number').notNull(),
  payloadHash: text('payload_hash').notNull(),
  status: text('status').notNull(),
  state: jsonb('state').notNull(),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
  userId: text('user_id').references(() => users.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
}, table => [
  uniqueIndex('vocabulary_import_batches_import_batch_uq').on(table.importId, table.batchNumber),
  index('vocabulary_import_batches_user_id_idx').on(table.userId),
])

export const notificationPreferences = pgTable('notification_preferences', {
  userId: text('user_id').primaryKey().references(() => users.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
  globalEnabled: boolean('global_enabled').notNull().default(false),
  fundamentalEnabled: boolean('fundamental_enabled').notNull().default(true),
  scheduleEnabled: boolean('schedule_enabled').notNull().default(true),
  firstReminderTime: time('first_reminder_time').notNull().default('08:00'),
  secondReminderTime: time('second_reminder_time').notNull().default('18:00'),
  timezone: text('timezone').notNull().default('Asia/Jakarta'),
  activeDays: jsonb('active_days').notNull().default([1, 2, 3, 4, 5, 6, 7]),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, table => [
  check('notification_preferences_timezone_chk', sql`${table.timezone} = 'Asia/Jakarta' or ${table.timezone} <> ''`),
])

export const pushSubscriptions = pgTable('push_subscriptions', {
  subscriptionId: text('subscription_id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
  endpoint: text('endpoint').notNull(),
  p256dh: text('p256dh').notNull(),
  authKey: text('auth_key').notNull(),
  userAgent: text('user_agent'),
  deviceName: text('device_name'),
  lastUsedAt: timestamp('last_used_at', { withTimezone: true, mode: 'date' }),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, table => [
  uniqueIndex('push_subscriptions_endpoint_uq').on(table.endpoint),
  index('push_subscriptions_user_id_idx').on(table.userId),
])

export const notificationJobs = pgTable('notification_jobs', {
  jobId: text('job_id').primaryKey(),
  userId: text('user_id').notNull().references(() => users.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
  notificationType: text('notification_type').notNull(),
  relatedEntityId: text('related_entity_id'),
  scheduledFor: timestamp('scheduled_for', { withTimezone: true, mode: 'date' }).notNull(),
  sentAt: timestamp('sent_at', { withTimezone: true, mode: 'date' }),
  reminderSequence: integer('reminder_sequence').notNull(),
  deliveryStatus: text('delivery_status').notNull().default('pending'),
  idempotencyKey: text('idempotency_key').notNull(),
  title: text('title').notNull(),
  body: text('body').notNull(),
  destinationUrl: text('destination_url').notNull(),
  payload: jsonb('payload').notNull().default({}),
  errorCode: text('error_code'),
  lastError: text('last_error'),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
}, table => [
  uniqueIndex('notification_jobs_idempotency_uq').on(table.idempotencyKey),
  index('notification_jobs_user_type_idx').on(table.userId, table.notificationType),
  index('notification_jobs_scheduled_status_idx').on(table.scheduledFor, table.deliveryStatus),
  check('notification_jobs_sequence_chk', sql`${table.reminderSequence} in (1, 2)`),
  check('notification_jobs_status_chk', sql`${table.deliveryStatus} in ('pending', 'accepted', 'failed', 'cancelled', 'skipped')`),
])

export const notificationSchedulerState = pgTable('notification_scheduler_state', {
  stateKey: text('state_key').primaryKey(),
  cursorUserId: text('cursor_user_id'),
  leaseToken: text('lease_token'),
  leaseExpiresAt: timestamp('lease_expires_at', { withTimezone: true, mode: 'date' }),
  pausedAt: timestamp('paused_at', { withTimezone: true, mode: 'date' }),
  resumedAt: timestamp('resumed_at', { withTimezone: true, mode: 'date' }),
  updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'date' }).notNull().defaultNow(),
})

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
  userId: text('user_id').references(() => users.id, { onDelete: 'cascade', onUpdate: 'cascade' }),
}, table => [
  uniqueIndex('legacy_sheet_rows_sheet_row_uq').on(table.sheetName, table.sourceRow),
  index('legacy_sheet_rows_sheet_name_idx').on(table.sheetName),
  index('legacy_sheet_rows_user_id_idx').on(table.userId),
])

export const schema = {
  higherEducationInstitutions,
  studyPrograms,
  users,
  authSessions,
  authAccounts,
  authVerifications,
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
  materiFolders,
  materiContents,
  kataBakuPairs,
  kataBakuProgress,
  materiProgress,
  materiDrafts,
  conceptCheckpointAttempts,
  conceptMastery,
  miniExamMaterials,
  miniExamMissions,
  miniExamMissionMaterials,
  miniExamQuestionBank,
  miniExamMissionQuestions,
  miniExamAttempts,
  miniExamAnswers,
  miniExamSchedulerState,
  knowledgeGraphNodes,
  fundamentalQuestionPackages,
  fundamentalDailySessions,
  fundamentalDailyResults,
  requestLedger,
  vocabularyImportBatches,
  reminderLogs,
  notificationPreferences,
  pushSubscriptions,
  notificationJobs,
  notificationSchedulerState,
  legacySheetRows,
}
