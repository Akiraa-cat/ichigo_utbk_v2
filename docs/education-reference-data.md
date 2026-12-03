# Education reference data

## Universities and study programs

The searchable institution and study-program references use downloads from the
Ministry of Higher Education, Science, and Technology's Portal Data Pendidikan
Tinggi:

- [Perguruan Tinggi dataset](https://data.kemdiktisaintek.go.id/dataset/perguruan-tinggi)
- [Data Program Studi Pendidikan Tinggi Tahun 2025 dataset](https://data.kemdiktisaintek.go.id/dataset/data-program-studi-pendidikan-tinggi-tahun-2025)

The source files identify academic-year 2024 data; the portal metadata checked
for this implementation was dated 13 April 2026. The importer pins each file's
SHA-256 digest and refuses changed source files until their metadata is reviewed.
It checks institution codes and program-to-institution references, deduplicates
exact duplicate program rows, imports in batches, and updates only matching
reference IDs. It defaults to a dry run and uses the configured `DATABASE_URL`
only when explicitly applied.

The downloaded datasets provide institution code, name, type/group/form and
study-program code, name, degree, and active-list status. They do not provide
validated faculty names or institution operating status, so those fields are
not fabricated or presented as selectable reference data. No unauthenticated
PDDikti API or scraping is used.

## SNBT statistics

The official [SNPMB Daya Tampung SNBT page](https://snpmb.id/utbk-snbt/daya-tampung-snbt)
was reviewed for SNBT 2026. Its per-program capacity data could not be verified
from an accessible public download during implementation. The application
therefore does not present per-program capacity, applicant counts, competition
ratios, or UTBK scores as facts. It displays this limitation and allows setup
to finish with a manually selected target score.

No AI-generated statistics are used. If a verifiable source becomes available,
the UI can report it with its year and source; AI must summarize only those
retrieved facts and must not fill missing values with estimates or guesses.
The current setup does not depend on AI or an AI service key.
