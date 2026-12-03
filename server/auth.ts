import { networkInterfaces } from 'node:os'
import { betterAuth } from 'better-auth'
import { drizzleAdapter } from 'better-auth/adapters/drizzle'
import { username } from 'better-auth/plugins/username'
import { hash, verify } from '@node-rs/argon2'
import type { Algorithm } from '@node-rs/argon2'
import { getDatabase } from './db'
import { schema } from './db/schema'

const argon2idAlgorithm: Algorithm = 2
const authSecret = process.env.BETTER_AUTH_SECRET
const authBaseURL = process.env.BETTER_AUTH_URL
export const trustedOrigins = new Set<string>()
if (authBaseURL) trustedOrigins.add(new URL(authBaseURL).origin)
if (process.env.NODE_ENV !== 'production') {
  const localBaseURL = new URL(authBaseURL || 'http://localhost:3000')
  const port = localBaseURL.port ? `:${localBaseURL.port}` : ''
  trustedOrigins.add(`${localBaseURL.protocol}//localhost${port}`)
  trustedOrigins.add(`${localBaseURL.protocol}//127.0.0.1${port}`)
  for (const addresses of Object.values(networkInterfaces())) {
    for (const address of addresses || []) {
      if (address.internal || address.family !== 'IPv4') continue
      trustedOrigins.add(`${localBaseURL.protocol}//${address.address}${port}`)
    }
  }
}
if (process.env.NODE_ENV === 'production' && (!authSecret || authSecret.length < 32 || !authBaseURL)) {
  throw new Error('Production authentication requires BETTER_AUTH_SECRET (32+ characters) and BETTER_AUTH_URL.')
}

export function hashAuthPassword(password: string) {
  return hash(password, { algorithm: argon2idAlgorithm })
}

export function verifyAuthPassword(passwordHash: string, password: string) {
  return verify(passwordHash, password)
}

export const auth = betterAuth({
  secret: authSecret,
  baseURL: authBaseURL,
  trustedOrigins: [...trustedOrigins],
  database: drizzleAdapter(getDatabase(), {
    provider: 'pg',
    schema,
    usePlural: false,
  }),
  emailAndPassword: {
    enabled: true,
    minPasswordLength: 10,
    maxPasswordLength: 128,
    password: {
      hash: hashAuthPassword,
      verify: ({ hash: passwordHash, password }) => verifyAuthPassword(passwordHash, password),
    },
  },
  plugins: [
    username({
      minUsernameLength: 3,
      maxUsernameLength: 30,
      usernameValidator: (value) => /^[A-Za-z0-9_]+$/.test(value),
      usernameNormalization: (value) => value.toLowerCase(),
    }),
  ],
  rateLimit: {
    enabled: true,
    window: 60,
    max: 20,
  },
  advanced: {
    useSecureCookies: process.env.NODE_ENV === 'production',
  },
  user: {
    modelName: 'users',
    additionalFields: {
      username: { type: 'string', required: false },
      onboardingCompleted: { type: 'boolean', required: true, defaultValue: false },
      mustChangePassword: { type: 'boolean', required: true, defaultValue: false },
      fullName: { type: 'string', required: false },
      utbkDate: { type: 'string', required: true, defaultValue: '2027-04-23' },
    },
  },
  session: {
    modelName: 'authSessions',
  },
  account: {
    modelName: 'authAccounts',
  },
  verification: {
    modelName: 'authVerifications',
  },
})
