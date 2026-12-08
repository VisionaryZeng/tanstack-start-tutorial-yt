import { defineConfig, devices } from '@playwright/test'
import { loadEnv } from 'vite'
import { assertTestDatabase } from '@tests/helpers/assert-test-db'

// Playwright 不像 Vitest 那样有 test.env，它自己不会读 .env.test，所以这里手动加载，并写进当前进程的 process.env
Object.assign(process.env, loadEnv('test', process.cwd(), ''))

// 与集成测试共用同一道白名单检查，不是测试库就直接拒绝启动
assertTestDatabase(process.env.DATABASE_URL)

const PORT = 3100 // 刻意避开开发用的 3000
const BASE_URL = `http://localhost:${PORT}`

export default defineConfig({
  // 只在这个目录下找测试文件，默认匹配 *.spec.ts 和 *.test.ts
  testDir: './tests/e2e',
  // 同一个文件里的用例按顺序执行，不并行
  fullyParallel: false,
  // 共用一个数据库，串行
  workers: 1,
  // 一次性跑多个测试用例时，最多错3个就停止运行
  maxFailures: 3,
  retries: 0,
  // 同时输出两种报告：终端里的列表，以及 HTML 报告（open: 'never' 表示跑完不自动打开浏览器）
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: BASE_URL,
    /*
    用例第一次重试时才录制追踪文件（包含每步的页面快照、网络请求、控制台），
    失败时可以用 pnpm exec playwright show-trace 回放。
    这样平时不产生大文件，失败了又有证据。注意本地 retries 是 0，所以本地不会触发它。
    想在本地失败时也留下追踪，可以改成 'retain-on-failure'
    */
    trace: 'on-first-retry',
    headless: !process.env.E2E_HEADED,
    launchOptions: {
      // 有头模式下每步操作之间停 400 毫秒，方便肉眼看清。无头模式下为 0，不影响速度
      slowMo: !process.env.E2E_HEADED ? 400 : 0,
    },
  },
  // 只在 Chromium 上运行，使用桌面 Chrome 的设备预设（视口大小、user agent 等）。
  // 以后要测 Firefox、Safari 或手机尺寸，往数组里追加项目即可，目前一个就够
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: {
    // 启动命令
    command: `pnpm exec vite dev --port ${PORT}`,
    // 轮询这个地址，返回成功才认为服务已就绪
    url: BASE_URL,
    // 端口上已有服务时不复用，直接报错
    reuseExistingServer: false,
    // 首次启动 Vite 编译较慢，超时会让测试直接失败
    timeout: 120_000,

    /*
     显式把测试库连接串、测试密钥传给应用，并且把 BETTER_AUTH_URL 设成实际访问地址（端口 3100）。
     BETTER_AUTH_URL 不一致会导致 Better Auth 的来源校验失败、cookie 异常。
     显式传入的变量优先级高于应用自己读 .env.local 的结果，这样应用就不会连到开发库。
     * */
    env: {
      DATABASE_URL: process.env.DATABASE_URL,
      BETTER_AUTH_SECRET: process.env.BETTER_AUTH_SECRET!,
      BETTER_AUTH_URL: BASE_URL,
    },
  },
})
