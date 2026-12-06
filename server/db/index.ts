import { drizzle } from 'drizzle-orm/node-postgres'
import { Pool, types as pgTypes } from 'pg'
import { schema } from './schema'

const preserveJsonText = (value: string) => value
pgTypes.setTypeParser(pgTypes.builtins.JSON, 'text', preserveJsonText)
pgTypes.setTypeParser(pgTypes.builtins.JSONB, 'text', preserveJsonText)

let pool: Pool | undefined

export class DatabaseConfigurationError extends Error {}

export function getDatabase() {
  const connectionString = process.env.DATABASE_URL
  if (!connectionString) {
    throw new DatabaseConfigurationError('DATABASE_URL must be configured in the server environment.')
  }
  if (!pool) {
    pool = new Pool({
      connectionString,
      max: 10,
      ssl: connectionString.includes('neon.tech')
        ? { rejectUnauthorized: true }
        : undefined,
      onConnect: async (client) => {
        await client.query('SET search_path TO public')
      },
    })
  }
  return drizzle(pool, { schema })
}

export async function closeDatabase() {
  if (!pool) return
  const currentPool = pool
  pool = undefined
  await currentPool.end()
}
