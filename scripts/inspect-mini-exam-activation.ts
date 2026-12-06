import 'dotenv/config'
import { count, eq, sql } from 'drizzle-orm'
import { closeDatabase, getDatabase } from '../server/db'
import {
  fundamentalQuestionPackages,
  miniExamMaterials,
  miniExamMissions,
  miniExamQuestionBank,
  miniExamSchedulerState,
} from '../server/db/schema'
import { FUNDAMENTAL_GENERATOR_VERSION, validateFundamentalPackage } from '../server/utils/fundamental-daily'

async function main() {
  const connectionString = process.env.DATABASE_URL
  if (!connectionString) throw new Error('DATABASE_URL is not configured.')
  const configuredDatabase = decodeURIComponent(new URL(connectionString).pathname.slice(1))
  if (!/test/i.test(configuredDatabase)) throw new Error('Refusing inspection: DATABASE_URL is not a TEST database.')

  const db = getDatabase()
  const [connectedDatabase] = (await db.execute(sql`select current_database() as name`)).rows as Array<{ name: string }>
  if (!connectedDatabase || !/test/i.test(connectedDatabase.name)) throw new Error('Connected database is not TEST.')

  const [dailyPackage] = await db.select().from(fundamentalQuestionPackages)
    .where(eq(fundamentalQuestionPackages.packageDate, '2026-12-07'))
    .limit(1)
  let dailyAudit: unknown = { exists: false }
  if (dailyPackage) {
    try {
      const questions = typeof dailyPackage.questions === 'string'
        ? JSON.parse(dailyPackage.questions)
        : dailyPackage.questions
      validateFundamentalPackage(questions, {
        requireLatex: dailyPackage.generatorVersion >= FUNDAMENTAL_GENERATOR_VERSION,
        validateLatex: true,
      })
      dailyAudit = {
        exists: true,
        packageId: dailyPackage.packageId,
        generatorVersion: dailyPackage.generatorVersion,
        questionCount: questions.length,
        valid: true,
      }
    } catch (error) {
      dailyAudit = {
        exists: true,
        packageId: dailyPackage.packageId,
        generatorVersion: dailyPackage.generatorVersion,
        valid: false,
        error: error instanceof Error ? error.message : 'Package validation failed.',
      }
    }
  }

  const missions = await db.select({
    missionId: miniExamMissions.missionId,
    periodKey: miniExamMissions.periodKey,
    level: miniExamMissions.level,
    domain: miniExamMissions.domain,
    periodStart: miniExamMissions.periodStart,
    availableAt: miniExamMissions.availableAt,
    deadlineAt: miniExamMissions.deadlineAt,
    status: miniExamMissions.status,
    questionCount: miniExamMissions.questionCount,
  }).from(miniExamMissions).where(eq(miniExamMissions.periodStart, '2026-12-07'))
  const [materialCount] = await db.select({ value: count() }).from(miniExamMaterials)
    .where(eq(miniExamMaterials.isCurrentSource, true))
  const [bankCount] = await db.select({ value: count() }).from(miniExamQuestionBank)
  const [scheduler] = await db.select().from(miniExamSchedulerState)
    .where(eq(miniExamSchedulerState.stateKey, 'publisher'))
    .limit(1)

  console.log(JSON.stringify({
    databaseTarget: 'TEST',
    activationDate: '2026-12-07',
    dailyAudit,
    miniExamMissions: missions,
    missionCount: missions.length,
    currentSourceMaterials: Number(materialCount.value),
    bankQuestions: Number(bankCount.value),
    schedulerAnchor: scheduler?.anchorMonday ?? null,
    geminiPrimaryConfigured: Boolean(process.env.GEMINI_API_KEY?.trim()),
    geminiBackupConfigured: Boolean(process.env.GEMINI_BACKUP_API_KEY?.trim()),
  }, null, 2))
}

main()
  .catch((error: unknown) => {
    console.error(error instanceof Error ? error.message : 'Activation inspection failed.')
    process.exitCode = 1
  })
  .finally(closeDatabase)
