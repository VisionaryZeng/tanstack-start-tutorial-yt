import { loadEnv } from 'vite'
import { assertTestDatabase } from '@tests/helpers/assert-test-db'

export default function globalSetup() {
  const env = loadEnv('test', process.cwd(), '')
  assertTestDatabase(env.DATABASE_URL)
}
