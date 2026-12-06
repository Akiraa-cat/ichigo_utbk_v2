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
| `npm run db:sync-knowledge-graph` | Validate and transactionally upsert `docs/nodes_update.json` |
| `npm run db:sync-mini-exam-materials` | Validate and sync `docs/mini-exam.json` without deleting historical materials |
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

`docs/nodes_update.json` is the source of truth for Knowledge Graph IDs,
hierarchy, titles, descriptions, levels, and `is_atom`. Only atom nodes can
generate Concept Checkpoint questions. After reviewing a source update, apply
the database migration and run `npm run db:sync-knowledge-graph` against the
TEST database. The sync validates the complete hierarchy in a transaction,
upserts by stable node ID, and marks nodes absent from the source as inactive
instead of deleting them or their learning history.

## Existing features

- UTBK applications and tryout scores with score reports
- Study sessions and subtest relations
- Activity reference data and schedule entries
- Error notes with rich text, tryout references, search, filters, and pagination
- Personal vocabulary with synonyms, detail/search/filter, alphabet counts,
  pagination, and CSV import
- Dynamic Knowledge Graph navigation with atom-only Concept Checkpoints and
  progress aggregated from descendant atoms
- Materi library with user-created subject folders, structured lessons, AI generation, and version history
- Shared Kata Baku library with personal mastery filters, flash cards, O/X
  study, searchable word pairs, pair management, and CSV import
- Settings, PWA installation, and browser-generated tryout PDF reports
- Central Web Push notifications for Fundamental Daily and Study Schedule/Agenda

The authenticated `/api/materi` library contains learning lessons only. Existing
seeded folders and lessons remain shared and read-only; user-created folders and
lessons are private to their owner. AI lesson generation uses the folder path as
subject context, previews results before saving, validates math with KaTeX, and
keeps prior versions when a lesson is revised or restored. Indonesian
standard-word pairs live independently in Kata Baku, with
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

## Notification configuration

The central notification engine supports Web Push for Fundamental Daily and
Study Schedule/Agenda. Configure `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`,
`VAPID_SUBJECT`, and `CRON_SECRET` in server environment variables. Do not
expose the private VAPID key or `CRON_SECRET` to the frontend or logs.
`VAPID_PUBLIC_KEY` is the only VAPID key returned to the browser.
`NOTIFICATIONS_ENABLED` is the backend-wide delivery switch and defaults to
`false` when unset. While false, scheduler runs only record the pause watermark;
they do not create reminder jobs or call the push provider. Test push requests
are rejected server-side as well.

To pause notifications, set `NOTIFICATIONS_ENABLED=false` in Vercel's
server-side Environment Variables and redeploy. Trigger the authenticated
scheduler endpoint once after deployment to record the pause watermark; the
regular external scheduler will also record it on its next run. The profile
shows a paused status while user preferences and subscriptions remain intact.
To resume later, set the value to `true` and redeploy. The first scheduler run
records the resume time and skips reminder slots that passed during the pause;
later scheduled reminder slots continue normally. Do not change individual
user preferences to pause the system.

Vercel Hobby does not support a five-minute Cron Job, so no Vercel Cron is
configured. Set up an external scheduler to send an HTTP `POST` every five
minutes to:

```text
https://<your-production-domain>/api/notifications/run
```

Add this request header in the external scheduler:

```text
Authorization: Bearer <the-same-CRON_SECRET>
```

Set `CRON_SECRET` in the Vercel project's server-side Environment Variables
(Production, and other environments as needed), then redeploy. Add the same
value to the external scheduler's encrypted secret/header configuration; do
not put it in a URL, request body, source control, or client-side environment
variable. The endpoint accepts authenticated `POST` and `GET` requests; use
`POST` for scheduled calls.

Each invocation processes at most 40 delivery attempts or runs for at most
eight seconds. If the response contains `"complete": false`, more work remains
for a later invocation. The JSON summary distinguishes evaluated candidates,
provider-accepted requests, failures, skipped jobs, and duplicates/deferred
retries. HTTP 200 means the scheduler request ran; `providerAccepted` means a
Web Push provider accepted the request, not that a device displayed it.
Failed deliveries are logged and retried after a one-minute backoff. Database
idempotency keys prevent duplicate delivery when the external scheduler calls
the endpoint repeatedly. A response with `"busy": true` means another
invocation holds the scheduler lease; it did not process a batch.

## Mini Exam

`docs/mini-exam.json` is the source of truth for Mini Exam materials. It
currently contains 213 records across Bahasa Indonesia, Bahasa Inggris,
Matematika, and Logika, with Fundamental, Intermediate, and Advanced tiers.
Descriptions, material relationships, and a separate material-complexity field
are not present in the source; the feature does not invent or silently add
materials.

Mini Exam stores versioned material snapshots, generated questions, mission
question relationships, user attempts, and answers in PostgreSQL. `tier`
identifies the material's level, `difficulty` is stored independently on every
question, and `target_questions` plus `drill_mix` cap the question-bank
inventory rather than setting a mission's question count. Since the source does
not define a separate difficulty scale for `drill_mix`, its `fundamental`,
`intermediate`, and `advanced` inventory buckets are conservatively mapped to
easy, medium, and hard question difficulties. Native mission composition uses
five questions per selected Fundamental material, four per Intermediate
material, and two per Advanced material; each mission selects at most five
native materials and can add up to three lower-tier questions per eligible
source tier. Reuse shortages are recorded on the mission rather than filled
with duplicate questions. The resulting package never exceeds 30 questions.

Fundamental and Intermediate missions are scheduled weekly from the fixed
December 7, 2026 anchor; Advanced missions are scheduled every other Monday
from that same anchor. Fundamental deadlines fall on Wednesday at 23:59 WIB,
Intermediate deadlines seven days after publication at 23:59 WIB, and Advanced
deadlines fourteen days after publication at 23:59 WIB. Deadlines, overdue
labels, and displayed times use `Asia/Jakarta`. Between Sunday 23:00 and
midnight WIB, the publisher prepares the next Monday's scheduled missions.
Prepared packages remain hidden from user APIs until their publication time;
the status changes atomically only after the complete package is ready. If the
current cycle is not ready at publication time, its date stays visible as
`Segera Datang`; the folder does not replace it with a later cycle. The publisher
is idempotent and processes at most one mission per scheduler
invocation, so keep the existing external five-minute
`POST /api/notifications/run` job active; it runs Mini Exam publishing alongside
notification delivery. Mission generation uses the existing Gemini provider
configuration (`GEMINI_API_KEY`, with the optional existing backup key),
validates five-option structure, explanations, and mathematical LaTeX before
publication, and retries failed generation after 15 minutes. A valid published
package is immutable across refreshes.

The Mini Exam landing page lists the four domains and a single global history
entry. Domain pages provide an ALL/level filter and Card/List presentation.
History contains saved attempts only; repeating a mission creates a separate
attempt, and earlier results remain available.

After applying migrations to the TEST database, sync the source materials:

```text
npm run db:migrate
npm run db:sync-mini-exam-materials
```

The sync command refuses database names that do not contain `test`; it uses
only `DATABASE_URL`. Keep `ORIGINAL_DATABASE_URL` out of migrations, scripts,
and tests.

## Legacy source and backups

`Code.gs` and the CSV files under `document/` remain in the repository as
historical source, test fixtures, and migration audit material. No production
spreadsheet or its backup is included in this clone. Do not run `setupCheck()`
against the production spreadsheet; it may create missing vocabulary sheets.

The Data page exports the currently filtered Try Out records as an A4 PDF using
jsPDF and AutoTable. PWA assets and configuration remain under `public/`.
