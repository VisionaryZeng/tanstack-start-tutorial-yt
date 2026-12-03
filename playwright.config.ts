import { defineConfig, devices } from '@playwright/test'
import { loadEnv } from 'vite'
import { assertTestDatabase } from '@tests/helpers/assert-test-db'

// Playwright 进程自己不会读 .env.test，这里手动加载
Object.assign(process.env, loadEnv('test', process.cwd(), ''))

// 与集成测试共用同一道白名单检查，不是测试库就直接拒绝启动
assertTestDatabase(process.env.DATABASE_URL)

const PORT = 3100 // 刻意避开开发用的 3000
const BASE_URL = `http://localhost:${PORT}`

export default defineConfig({
    testDir: './tests/e2e',
    fullyParallel: false,
    workers: 1, // 共用一个数据库，串行
    retries: process.env.CI ? 1 : 0,
    reporter: [['list'], ['html', { open: 'never' }]],
    use: {
        baseURL: BASE_URL,
        trace: 'on-first-retry',
        headless: !process.env.E2E_HEADED,
        launchOptions: {
            slowMo: !process.env.E2E_HEADED ? 400 : 0, // 每步放慢 400ms，方便看清
        },
    },
    projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
    webServer: {
        command: `pnpm exec vite dev --port ${PORT}`,
        url: BASE_URL,
        reuseExistingServer: false,
        timeout: 120_000,
        env: {
            DATABASE_URL: process.env.DATABASE_URL,
            BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET!,
            BETTER_AUTH_URL: BASE_URL,
        },
    },

})