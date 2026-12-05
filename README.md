# ICHIGO | UTBK Study Journal

Personal study journal built with Nuxt 4 and Vue 3. Application data is served
by Nuxt Server API and stored in PostgreSQL through Drizzle ORM. The former
`Code.gs` is retained as a frozen audit/backup source and is not used at runtime.

## Development

- Node.js 20.19 or newer
- Copy `.env.example` to `.env` and set `DATABASE_URL` for a development Neon
  branch or local PostgreSQL. Do not commit `.env`; credentials are server-only.
- `npm install`
- `npm run db:migrate`
- `npm run dev`
- `npm run typecheck`
- `npm run build`

See [docs/database-migration.md](./docs/database-migration.md) for the source
sheet inventory, export instructions, migration safety, and recovery procedure.
The historical spreadsheet import remains separate from the runtime PostgreSQL
database and must be audited before it is applied to any target database.

See [docs/education-reference-data.md](./docs/education-reference-data.md) for
the official higher-education reference datasets, import safeguards, and the
current limitations of SNBT program statistics.

## Server and database

- `server/api/` contains the HTTP boundary and retains the existing frontend
  response shapes for app data, settings mutations, notes, and vocabularies.
- `server/services/app-data.ts` implements the business actions migrated from
  `Code.gs`, including write idempotency, relational updates, filtering,
  pagination, alphabet counts, and bulk vocabulary import.
- `server/db/schema.ts` is the Drizzle schema; versioned SQL migrations live in
  `server/db/migrations/`.
- `DATABASE_URL` is read by server-only code. It is not in
  `runtimeConfig.public` and is never sent to the browser.
- No browser storage is used as the source of application data.

Schema and connectivity commands:

| Command | Purpose |
| --- | --- |
| `npm run db:generate -- --name <name>` | Generate a versioned Drizzle migration |
| `npm run db:migrate` | Apply committed Drizzle migrations |
| `npm run db:check` | Verify connection and migration history without printing credentials |
| `npm run db:sync-vocabulary-enrichment` | Audit enrichment completeness without changing data |
| `npm run db:sync-vocabulary-enrichment -- --apply` | Resume incremental Gemini enrichment for incomplete English vocabulary |
| `npm run db:import -- --file <export.xlsx>` | Read-only source audit / import dry run |
| `npm run db:import -- --file <export.xlsx> --apply` | Explicitly apply an audited export |

Never use `--apply` until the export, schema/row report, database target, and
operator approval have all been reviewed. The importer does not delete or
overwrite records and archives all source sheet rows in `legacy_sheet_rows`.

The vocabulary enrichment sync requires `GEMINI_API_KEY` in the server
environment and the latest database migrations. It only enriches incomplete
English entries, preserves existing vocabulary IDs and valid synonym relations,
and can be rerun after interruption. Indonesian entries are audited using their
own required fields and are not sent to Gemini.

Concept Checkpoint uses the same primary `GEMINI_API_KEY` and `GEMINI_MODEL`.
Optionally set `GEMINI_BACKUP_API_KEY` and `GEMINI_BACKUP_MODEL` for a separate
Google Cloud project. The backup is isolated to checkpoint generation and is
tried only after a primary rate limit, timeout, or server error. A matching
manual question set is used if both providers are temporarily unavailable.

## Existing features

- UTBK applications and tryout scores with score reports
- Study sessions and subtest relations
- Activity reference data and schedule entries
- Error notes with rich text, tryout references, search, filters, and pagination
- Personal vocabulary with synonyms, detail/search/filter, alphabet counts,
  pagination, and CSV import
- Shared Materi library with hierarchical folders and structured lessons
- Shared Kata Baku library with personal mastery filters, flash cards, O/X
  study, searchable word pairs, pair management, and CSV import
- Settings, PWA installation, and browser-generated tryout PDF reports

The authenticated `/api/materi` library contains learning lessons only.
Folders and approved learning content are shared; AI-generated lessons remain
private drafts through preview and revision, and only approval publishes shared
content. Indonesian standard-word pairs live independently in Kata Baku, with
per-user card and answer progress. Forms with uncertain classifications are
shown with review notes and excluded from Study Mode answer keys. English
Vocabulary remains the existing personal vocabulary feature. Kata Baku imports
and AI suggestions require review; AI suggestions are drafts until explicitly
approved. The AI helper does not query KBBI directly and does not fabricate
dictionary references or verification claims.

The vocabulary CSV UI accepts UTF-8 files up to 2 MB and 500 non-empty rows. It
previews parsed rows and submits sequential 25-row batches. CSV parsing handles
quoted cells, commas, newlines, and Unicode; PostgreSQL transactions and unique
keys protect each batch, preserve synonyms, and report row-level validation or
duplicate results. Enrichment, persistence, retry, and CSV batch paths are
covered by `npm test` when a PostgreSQL connection is configured.

## Legacy source and backups

`Code.gs` and the CSV files under `document/` remain in the repository as
historical source, test fixtures, and migration audit material. No production
spreadsheet or its backup is included in this clone. Do not run `setupCheck()`
against the production spreadsheet; it may create missing vocabulary sheets.

The Data page exports the currently filtered Try Out records as an A4 PDF using
jsPDF and AutoTable. PWA assets and configuration remain under `public/`.
