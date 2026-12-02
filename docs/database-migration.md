# Google Sheets to Neon migration

## Audit status

The local workbook `document/ichigo_utbk_db.xlsx` was audited alongside
`Code.gs`. It contains 18 worksheets, including hidden support sheets and
duplicate/archive sheets. The approved import to Neon database `ichigo_db` has
completed and passed source-to-destination verification: 354 relational
records and 660 archived worksheet rows match the workbook, with no row
mismatches or orphan relations. All 15 application/archive tables exist and
three Drizzle migrations are recorded. The source spreadsheet was not changed.

## Audited worksheet inventory

Known table headers are on row 4 and records start at row 5. The local workbook
confirmed the listed column names. Types reflect workbook cell types, Apps
Script use, and the relational schema; optional unmapped columns are retained
in `legacy_data`.

| Old sheet | Known columns / likely types | Key and relations | PostgreSQL target and migration handling |
| --- | --- | --- | --- |
| `settings` | `setting_key` text, `setting_value` scalar, `updated_at` timestamp; other headers **verify** | PK `setting_key`; values are read as application settings | `settings`; value stored as JSONB to preserve strings, booleans, and numbers; extra columns retained in `legacy_data` |
| `applications` | `application_id` text, `application_name` text, `chart_color` text, timestamps; extra headers **verify** | PK `application_id`; unique case-insensitive name in app logic | `applications`; ID preserved; other columns retained in `legacy_data` |
| `tryout_scores` | `tryout_id`, `application_id`, `tryout_name`, `tryout_date`, `PU`, `PPU`, `PBM`, `PK`, `LBI`, `LBE`, `PM`, `overall_score`, `notes`, timestamps; verify actual headers | PK `tryout_id`; `application_id` references `applications` | `tryout_scores`; date and scores typed; FK uses `ON DELETE SET NULL`; extras retained |
| `study_sessions` | `session_id`, `study_date`, `start_time`, `duration_minutes`, `notes`, timestamps; verify actual headers | PK `session_id`; 1-to-many with session subtests | `study_sessions`; date/time/integer typed |
| `study_session_subtests` | `session_subtest_id`, `session_id`, `subtest_code`, `created_at`; verify actual headers | PK `session_subtest_id`; FK to sessions; unique session/subtest pair | `study_session_subtests`; FK uses `ON DELETE CASCADE` |
| `activity_types` | `activity_code`, `activity_name`, `background_color`, `text_color`, `sort_order`, `is_active`; verify actual headers | PK `activity_code`; referenced by schedule entries | `activity_types`; all fields preserved, including inactive reference data |
| `schedule_entries` | `schedule_id`, `schedule_date`, `activity_code`, timestamps; verify actual headers | PK `schedule_id`; FK to activity type; unique date/activity pair in app logic | `schedule_entries`; FK uses `ON DELETE RESTRICT` |
| `notes` | `note_id`, `note_date`, `category`, `content`, `tryout_id`, `created_at`, `updated_at` (documented row-4 order) | PK `note_id`; optional FK to tryout; 1-to-many note/subtest relation | `notes`; content text retained, note subtests migrated separately; tryout FK uses `ON DELETE SET NULL` |
| `note_subtests` | `note_subtest_id`, `note_id`, `subtest_code`, `created_at` (documented row-4 order) | PK `note_subtest_id`; FK to notes | `note_subtests`; FK uses `ON DELETE CASCADE` |
| `vocabularies` | `vocabulary_id`, `language`, `word`, `part_of_speech`, `definition`, `example_sentence`, `created_at`, `updated_at` (validated by `setupCheck`) | PK `vocabulary_id`; unique `(language, NFC/lowercase word)` per app import rules | `vocabularies`; IDs retained, normalized key used for duplicate protection, original word retained |
| `vocabulary_synonyms` | `synonym_id`, `vocabulary_id`, `synonym`, `sort_order`, `created_at` (validated by `setupCheck`) | PK `synonym_id`; FK to vocabulary | `vocabulary_synonyms`; FK uses `ON DELETE CASCADE`, order retained |
| `_request_ledger` | `request_id`, `action`, `payload_hash`, `status`, `entity_id`, `created_at`, `updated_at` | PK `request_id`; support/idempotency table created by the old backend | `_request_ledger`; old rows preserved; new requests also store replay result |
| `_vocabulary_import_batches` | `import_id`, `batch_number`, `payload_hash`, `status`, `state_json`, `created_at`, `updated_at` | unique `(import_id, batch_number)`; support/retry state | `_vocabulary_import_batches`; JSON state retained |
| `reminder_logs` (hidden) | `reminder_log_id`, `reminder_key`, `reminder_type`, `scheduled_for`, `chat_id`, `status`, `attempt_count`, `last_error`, `sent_at`, `created_at` | PK `reminder_log_id`; no foreign keys found | `reminder_logs`; nullable values preserved; currently no source records |
| `tes_nih` | Mirrored vocabulary columns | No independent relation | Archive-only in `legacy_sheet_rows`; all 40 rows exactly match rows in `vocabularies`, so importing them relationally would duplicate data |
| `Copy of vocabulary_synonyms` | Mirrored synonym columns | No independent relation | Archive-only in `legacy_sheet_rows`; all 160 rows exactly match primary synonym rows |
| `MULAI DI SINI` | Instruction content and formatting | Not a database table | Preserve non-empty rows in `legacy_sheet_rows` |
| `DASHBOARD` | Dashboard/formula content | Not a database table | Preserve non-empty rows and formula expressions in `legacy_sheet_rows` |

| Worksheet | Source records (excluding preamble/header) | PostgreSQL destination | Audit status |
| --- | ---: | --- | --- |
| `settings` | 16 | `settings` | PASS |
| `applications` | 4 | `applications` | PASS |
| `tryout_scores` | 2 | `tryout_scores` | PASS |
| `study_sessions` | 9 | `study_sessions` | PASS |
| `study_session_subtests` | 20 | `study_session_subtests` | PASS |
| `activity_types` | 12 | `activity_types` | PASS |
| `schedule_entries` | 8 | `schedule_entries` | PASS |
| `notes` | 2 | `notes` | PASS |
| `note_subtests` | 2 | `note_subtests` | PASS |
| `vocabularies` | 64 | `vocabularies` | PASS |
| `vocabulary_synonyms` | 208 | `vocabulary_synonyms` | PASS |
| `_request_ledger` (hidden) | 4 | `_request_ledger` | PASS: compatibility resolver handles legacy `saveSettings` and CSV batch replay |
| `_vocabulary_import_batches` (hidden) | 3 | `_vocabulary_import_batches` | PASS |
| `reminder_logs` (hidden) | 0 | `reminder_logs` | PASS: schema represented; empty source |
| `tes_nih` | 40 | `legacy_sheet_rows` | PASS: exact duplicate mirror |
| `Copy of vocabulary_synonyms` | 160 | `legacy_sheet_rows` | PASS: exact duplicate mirror |
| `MULAI DI SINI` | 25 | `legacy_sheet_rows` | PASS: archived, non-relational |
| `DASHBOARD` | 19 | `legacy_sheet_rows` | PASS: archived, formula content retained |

PK and natural-key duplicate checks for the relational source tables found
none, and all audited foreign-key references had zero orphans. A destination
comparison cannot be performed until the operator configures Neon. Counts in
this inventory are source-only and must not be used as evidence that records
have been imported.

`CONFIG.SHEETS` in `Code.gs` names the eleven original application sheets.
`_request_ledger`, `_vocabulary_import_batches`, and `reminder_logs` are
supporting/hidden sheets present in the workbook. The importer reports missing
required operational sheets and blocks writes rather than treating them as
empty. All other worksheets are archived row-for-row.

## Legacy configuration inventory

| Configuration | Legacy source/value | Migration handling |
| --- | --- | --- |
| Header/data rows | `HEADER_ROW=4`, `DATA_START_ROW=5` | Importer reads those rows and archives all non-empty rows |
| Timezone | `CONFIG.TIMEZONE=Asia/Jakarta`; script property `TIMEZONE` can override it | `.env.example` sets `APP_TIMEZONE` and `SOURCE_TIMEZONE` to the code default. Confirm the old script property before importing timestamps; override `SOURCE_TIMEZONE` if needed |
| Spreadsheet identity | Script property `SPREADSHEET_ID`, or active spreadsheet | Not copied into Nuxt; it is no longer needed at runtime. The actual property value is not present in the repository |
| Subtests | `PU`, `PPU`, `PBM`, `PK`, `LBI`, `LBE`, `PM` | Retained and validated in session/note operations |
| Note categories | `UTBK`, `RANDOM` | Retained and constrained |
| Vocabulary languages / parts of speech | `EN`, `ID`; `VERB`, `NOUN`, `ADJ`, `ADV` | Retained and constrained |
| Pagination | notes default 10/max 50; vocabulary default 20/max 100 | Retained in server query behavior and API validation |
| CSV import | max 2 MB, 500 rows, batch size 25 | Retained by existing CSV UI and PostgreSQL batch importer |
| Retry protection | `_request_ledger`; `_vocabulary_import_batches` | Migrated when present; both are represented in PostgreSQL |

Other Script Properties or operational settings cannot be enumerated from
`Code.gs` alone. Do not copy `SPREADSHEET_ID` or other production identifiers
into the new environment. Confirm whether `TIMEZONE` was overridden and report
any other behavior-affecting script properties before running the import.

## Export the source workbook

1. In Google Sheets, open the source spreadsheet without editing it.
2. Use **File → Download → Microsoft Excel (.xlsx)**. This exports the workbook
   as a local copy and does not change the source spreadsheet.
3. Check that the downloaded workbook contains all visible and hidden sheets.
   Include support sheets `_request_ledger` and `_vocabulary_import_batches` if
   present. Do not rename tabs, remove rows, or trim data.
4. Keep the downloaded file as the source backup. Provide its local path to the
   project operator; do not put it in Git or a publicly accessible location.
5. If XLSX omits hidden tabs or formulas/values are not represented as expected,
   stop and provide an unmodified export of each missing tab plus its original
   sheet name and row-4 header row. Do not run `setupCheck()` against production:
   that function can create missing vocabulary sheets.

The importer reads the exported workbook locally. It uses row 4/row 5+ for the
known legacy tables, stores all non-empty source rows from every sheet (including
the title/header rows) in `legacy_sheet_rows`, and separately imports recognized
records into relational tables. Archived date cells are tagged with their
timezone-free spreadsheet wall-clock value. Blank spreadsheet cells become SQL `NULL` for
typed optional columns; `setting_value` preserves an empty string as an empty
string. Date-only, time-only, timestamp, numeric, boolean/text, Unicode, and JSON
values are converted according to the reviewed table mapping. Timestamp strings
without an explicit offset and XLSX date-time cells are interpreted in
`SOURCE_TIMEZONE` (defaults to the source-code default `Asia/Jakarta`). Check the
old Script Property and set this environment value before dry-running if it was
overridden. Check the dry-run and record report before applying.

Some legacy `_vocabulary_import_batches.state_json` objects contain escaped
U+0000 characters. PostgreSQL `jsonb` cannot represent U+0000 in strings, so
the importer stores only those affected states as a versioned Base64 string
envelope containing the original JSON text. Nuxt decodes that envelope when
reading batch state. This is reversible and preserves the parsed state; the
original worksheet cell is also retained unchanged in `legacy_sheet_rows`.
The PostgreSQL driver returns JSON/JSONB text to Drizzle for a single parse,
preserving scalar JSON strings such as `"true"` as strings rather than
reinterpreting them as booleans.

Use the Neon connection string's `sslmode=verify-full` setting. Neon recommends
full certificate and hostname verification; this also makes the intended
behavior explicit for current and future `pg-connection-string` versions.

## Local migration commands

1. Copy `.env.example` to `.env` and set `DATABASE_URL` to the Neon connection
   string for a **new/empty migration database**. Keep the file untracked and do
   not paste credentials into chat or logs. `DATABASE_URL` is read by server
   code only.
2. Install dependencies with `npm install`.
3. Generate schema migrations after a reviewed schema change:
   `npm run db:generate -- --name <short_name>`.
4. Apply the versioned schema: `npm run db:migrate`.
5. Check connectivity/schema: `npm run db:check`.
6. First run the source-only workbook audit:
   `npm run db:import -- --file "C:\path\to\export.xlsx"`.
   The default dry-run does not read `DATABASE_URL` or connect to a database.
7. Review all source sheet names, headers, row totals, missing fields, orphans,
   duplicate keys, and the report. Resolve discrepancies and confirm the target
   is the intended empty migration database. Only after explicit operator
   approval, the importer requires the `--apply` flag to write:
   `npm run db:import -- --file "C:\path\to\export.xlsx" --apply`.
8. Run the read-only destination comparison and database integrity check:
   `npm run db:import -- --file "C:\path\to\export.xlsx" --verify`
   and `npm run db:check`. Do not call the migration complete until every
   sheet/table count and row comparison matches and there are no orphan relations.

For future imports, `--apply` requires explicit operator approval, a reviewed
export, and valid `DATABASE_URL`. This migration was applied after approval.
Repeated imports are protected by original IDs and `(sheet name, row number)`;
conflicting existing keys are reported instead of overwritten. All relational
rows and raw worksheet archives are written in one workbook-wide transaction.
A failed import during that transaction rolls it back. No import operation
deletes or updates an existing record. Use `--verify` after apply to compare
mapped and archived table counts; it is read-only.

## Completed migration verification

The approved import was run twice. The first run inserted the source records;
the second run inserted zero rows and skipped identical relational records,
confirming idempotency without overwrites. `--verify` reports `verified` for
all relational tables and all 18 worksheet archives. `npm run db:check` reports
15 public tables, three applied migrations, zero orphans, and these row totals:
16 settings, 4 applications, 2 tryout scores, 9 study sessions, 20 session
subtests, 12 activity types, 8 schedules, 2 notes, 2 note subtests, 64
vocabularies, 208 synonyms, 4 request-ledger rows, 3 import-batch rows, 0
reminder logs, and 660 archived rows.

## Recovery and rollback

Before applying production data, retain the original spreadsheet export and use
a dedicated Neon database/branch. Schema rollback is a forward-only Drizzle
migration: create and review a new migration to reverse the intended change.
For a failed data migration, keep the target database, inspect the per-table
report, and re-run the idempotent importer after fixing the issue. If exact
source data must be restored, restore the Neon database from a pre-import Neon
branch/backup; do not delete the source spreadsheet or rely on destructive
down-migrations. No automatic rollback or production recovery was run here.

## Runtime and migrated actions

Nuxt server APIs now use Drizzle/PostgreSQL for settings, applications, tryouts,
study sessions and subtests, activity types, schedules, notes and note subtests,
vocabularies and synonyms, plus the old idempotency and CSV import recovery
ledgers. `Code.gs` remains in the repository as an audit/backup source only; it
is not called by the Nuxt runtime. API response field names and pagination
envelopes are kept compatible with the existing UI.

The local workbook's 18-sheet inventory, source counts, PK/FK checks, and
archive-only mirror classification are verified by dry-run and import
verification. Live Neon row counts and FK integrity are verified. Local GET
smoke tests passed for app data, notes, vocabulary search/filter/pagination,
alphabet indexing, detail/synonyms, and historical batch status. Mutating CRUD
requests were not exercised against the imported database to avoid changing
real user data; no deployment was performed.
