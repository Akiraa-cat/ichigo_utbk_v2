import { eq } from 'drizzle-orm'
import type { getDatabase } from '../db'
import { fundamentalQuestionPackages } from '../db/schema'
import {
  FUNDAMENTAL_GENERATOR_VERSION,
  generateFundamentalPackage,
  validateFundamentalPackage,
  type FundamentalQuestion,
} from '../utils/fundamental-daily'

type Database = ReturnType<typeof getDatabase>

export function parseFundamentalJson<T>(value: unknown, fallback: T): T {
  if (typeof value !== 'string') return value as T
  try {
    return JSON.parse(value) as T
  } catch {
    return fallback
  }
}

export async function ensureFundamentalPackage(db: Database, date: string) {
  const [existing] = await db.select().from(fundamentalQuestionPackages)
    .where(eq(fundamentalQuestionPackages.packageDate, date))
    .limit(1)
  if (existing) {
    return {
      packageId: existing.packageId,
      questions: packageQuestions(existing.questions, date, existing.generatorVersion),
    }
  }

  const questions = generateFundamentalPackage(date)
  await db.insert(fundamentalQuestionPackages).values({
    packageId: `fundamental:${date}:v${FUNDAMENTAL_GENERATOR_VERSION}`,
    packageDate: date,
    generatorVersion: FUNDAMENTAL_GENERATOR_VERSION,
    questions,
    createdAt: new Date(),
  }).onConflictDoNothing()

  const [stored] = await db.select().from(fundamentalQuestionPackages)
    .where(eq(fundamentalQuestionPackages.packageDate, date))
    .limit(1)
  if (!stored) throw new Error('Paket Fundamental Daily gagal disimpan.')
  return {
    packageId: stored.packageId,
    questions: packageQuestions(stored.questions, date, stored.generatorVersion),
  }
}

function packageQuestions(value: unknown, date: string, generatorVersion: number): FundamentalQuestion[] {
  const questions = parseFundamentalJson<FundamentalQuestion[] | null>(value, null)
  if (!questions) throw new Error(`Paket Fundamental Daily ${date} tidak dapat dibaca.`)
  validateFundamentalPackage(questions, {
    requireLatex: generatorVersion >= FUNDAMENTAL_GENERATOR_VERSION,
    validateLatex: false,
  })
  return questions
}
