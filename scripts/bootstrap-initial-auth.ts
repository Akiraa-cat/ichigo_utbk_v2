import 'dotenv/config'
import { randomUUID } from 'node:crypto'
import { Pool } from 'pg'
import { hash } from '@node-rs/argon2'
import type { Algorithm } from '@node-rs/argon2'

const argon2idAlgorithm: Algorithm = 2

async function main() {
  const connectionString = process.env.TARGET_DATABASE_URL
  const password = process.env.INITIAL_PASSWORD
  if (!connectionString || !password) throw new Error('Target database and initial password are required.')
  const pool = new Pool({
    connectionString,
    ssl: connectionString.includes('neon.tech') ? { rejectUnauthorized: true } : undefined,
  })
  try {
    const users = await pool.query(
      'select id, email from users where lower(email)=lower($1) limit 1',
      ['galangjago94@gmail.com'],
    )
    const user = users.rows[0]
    if (!user) throw new Error('Initial user is missing.')
    const existing = await pool.query(
      'select id, account_id from auth_accounts where provider_id=$1 and user_id=$2 limit 1',
      ['credential', user.id],
    )
    if (existing.rowCount) {
      if (existing.rows[0].account_id !== user.id) {
        await pool.query(
          'update auth_accounts set account_id=$1, updated_at=now() where id=$2',
          [user.id, existing.rows[0].id],
        )
      }
      return
    }
    const passwordHash = await hash(password, { algorithm: argon2idAlgorithm })
    const inserted = await pool.query(
      `insert into auth_accounts (id,user_id,account_id,provider_id,password,created_at,updated_at)
       values ($1,$2,$3,$4,$5,now(),now())
       on conflict (provider_id,account_id) do nothing
       returning id`,
      [randomUUID(), user.id, user.id, 'credential', passwordHash],
    )
    if (!inserted.rowCount) throw new Error('Credential account could not be created.')
    await pool.query('update users set must_change_password=true where id=$1', [user.id])
  } finally {
    await pool.end()
  }
}

main().catch((error) => {
  console.error(error instanceof Error ? error.message : 'Initial account bootstrap failed.')
  process.exitCode = 1
})
