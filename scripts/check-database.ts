import 'dotenv/config'
import { count, sql } from 'drizzle-orm'
import { getDatabase } from '../server/db'
import {
  activityTypes,
  applications,
  kataBakuPairs,
  kataBakuProgress,
  legacySheetRows,
  materiContents,
  materiDrafts,
  materiFolders,
  materiProgress,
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

async function main() {
  const db = getDatabase()
  const result = await db.execute(sql`
    select
      current_database() as database_name,
      current_setting('server_version') as server_version,
      (select count(*)::int from information_schema.tables
        where table_schema = 'public' and table_type = 'BASE TABLE') as table_count,
      exists (select 1 from information_schema.tables
        where table_schema = 'drizzle' and table_name = '__drizzle_migrations') as has_drizzle_migration_history,
      exists (select 1 from information_schema.tables
        where table_schema = 'public' and table_name = '__drizzle_migrations') as has_public_migration_history
  `)
  const row = result.rows[0] as Record<string, unknown> | undefined
  if (!row) throw new Error('Database check returned no result.')
  const migrationResult = row.has_drizzle_migration_history
    ? await db.execute(sql`select count(*)::int as applied_migrations from drizzle.__drizzle_migrations`)
    : row.has_public_migration_history
      ? await db.execute(sql`select count(*)::int as applied_migrations from public.__drizzle_migrations`)
      : undefined
  const tableEntries = [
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
    ['materi_folders', materiFolders],
    ['materi_contents', materiContents],
    ['materi_progress', materiProgress],
    ['kata_baku_pairs', kataBakuPairs],
    ['kata_baku_progress', kataBakuProgress],
    ['materi_drafts', materiDrafts],
    ['_request_ledger', requestLedger],
    ['_vocabulary_import_batches', vocabularyImportBatches],
    ['reminder_logs', reminderLogs],
    ['legacy_sheet_rows', legacySheetRows],
  ] as const
  const existingTablesResult = await db.execute(sql`
    select table_name from information_schema.tables
    where table_schema = 'public' and table_type = 'BASE TABLE'
  `)
  const existingTableNames = new Set(existingTablesResult.rows.map(item => String(item.table_name)))
  const missingTables = tableEntries.map(([name]) => name).filter(name => !existingTableNames.has(name))
  if (missingTables.length) {
    process.stdout.write(`${JSON.stringify({
      status: 'schema-incomplete',
      database: row.database_name,
      server_version: row.server_version,
      public_table_count: row.table_count,
      has_migration_history: Boolean(row.has_drizzle_migration_history || row.has_public_migration_history),
      applied_migrations: migrationResult?.rows[0]?.applied_migrations ?? 0,
      expected_application_tables: tableEntries.map(([name]) => name),
      missing_tables: missingTables,
    }, null, 2)}\n`)
    return
  }
  const rowCounts: Record<string, number> = {}
  for (const [name, table] of tableEntries) {
    const [countRow] = await db.select({ value: count() }).from(table as typeof settings)
    rowCounts[name] = Number(countRow.value)
  }
  const integrity = await db.execute(sql`
    select 'tryout_scores.application_id' as relation, count(*)::int as orphan_count
      from tryout_scores t left join applications a using (application_id)
      where t.application_id is not null and a.application_id is null
    union all
    select 'study_session_subtests.session_id', count(*)::int
      from study_session_subtests r left join study_sessions s using (session_id)
      where s.session_id is null
    union all
    select 'schedule_entries.activity_code', count(*)::int
      from schedule_entries r left join activity_types a using (activity_code)
      where a.activity_code is null
    union all
    select 'notes.tryout_id', count(*)::int
      from notes n left join tryout_scores t using (tryout_id)
      where n.tryout_id is not null and t.tryout_id is null
    union all
    select 'note_subtests.note_id', count(*)::int
      from note_subtests r left join notes n using (note_id)
      where n.note_id is null
    union all
    select 'vocabulary_synonyms.vocabulary_id', count(*)::int
      from vocabulary_synonyms r left join vocabularies v using (vocabulary_id)
      where v.vocabulary_id is null
    union all
    select 'materi_folders.parent_folder_id', count(*)::int
      from materi_folders f left join materi_folders p on p.folder_id = f.parent_folder_id
      where f.parent_folder_id is not null and p.folder_id is null
    union all
    select 'materi_contents.folder_id', count(*)::int
      from materi_contents c left join materi_folders f using (folder_id)
      where f.folder_id is null
    union all
    select 'materi_progress.user_id/content_id', count(*)::int
      from materi_progress p
      left join users u on u.id = p.user_id
      left join materi_contents c using (content_id)
      where u.id is null or c.content_id is null
    union all
    select 'materi_progress.non-lesson-content', count(*)::int
      from materi_progress p
      join materi_contents c using (content_id)
      where c.content_type <> 'lesson'
    union all
    select 'kata_baku_progress.user_id/pair_id', count(*)::int
      from kata_baku_progress p
      left join users u on u.id = p.user_id
      left join kata_baku_pairs c using (pair_id)
      where u.id is null or c.pair_id is null
    union all
    select 'materi_drafts.user_id/folder_id', count(*)::int
      from materi_drafts d
      left join users u on u.id = d.user_id
      left join materi_folders f on f.folder_id = d.folder_id
      where u.id is null or f.folder_id is null
    union all
    select 'materi_drafts.published_content_id', count(*)::int
      from materi_drafts d
      left join materi_contents c on c.content_id = d.published_content_id
      where d.status = 'approved' and c.content_id is null
  `)
  const orphans = integrity.rows.map(item => ({
    relation: item.relation,
    orphan_count: Number(item.orphan_count),
  }))
  process.stdout.write(`${JSON.stringify({
    status: 'connected',
    database: row.database_name,
    server_version: row.server_version,
    public_table_count: row.table_count,
    applied_migrations: migrationResult?.rows[0]?.applied_migrations ?? 0,
    record_counts: rowCounts,
    orphan_relations: orphans,
    integrity_status: orphans.every(item => item.orphan_count === 0) ? 'valid' : 'orphan-records-found',
  }, null, 2)}\n`)
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Database check failed.')
  process.exitCode = 1
})
