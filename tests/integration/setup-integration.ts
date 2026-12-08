import { afterAll, beforeEach } from 'vitest'
import { resetDb, testDb } from '@tests/helpers/db'

// 每个文件前自动清库
beforeEach(async () => {
  await resetDb()
})

afterAll(async () => {
  await testDb.$disconnect()
})
