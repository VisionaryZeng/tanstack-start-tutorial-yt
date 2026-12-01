import { prisma as testDb } from '@/db'
import { assertTestDatabase } from '@tests/helpers/assert-test-db'

export { testDb }

export async function resetDb() {
  assertTestDatabase(process.env.DATABASE_URL)

  const tables = await testDb.$queryRaw<{ tablename: string }[]>`
        SELECT tablename
        FROM pg_tables
        WHERE schemaname = 'public'
          AND tablename <> '_prisma_migrations'`

  if (tables.length === 0) return

  const list = tables.map((t) => `"${t.tablename}"`).join(', ')
  await testDb.$executeRawUnsafe(`TRUNCATE ${list} RESTART IDENTITY CASCADE`)
}
