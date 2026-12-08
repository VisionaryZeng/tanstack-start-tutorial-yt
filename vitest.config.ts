import { defineConfig } from 'vitest/config' // 提供类型提示和自动补全
import { loadEnv } from 'vite'
import { fileURLToPath } from 'node:url'

export default defineConfig(({ mode }) => ({
  resolve: {
    alias: {
      '@': fileURLToPath(new URL('./src', import.meta.url)),
      '@tests': fileURLToPath(new URL('./tests', import.meta.url)),
    },
  },
  test: {
    // 让 describe、it、expect、beforeEach 等不用每个文件都 import，可以直接使用
    globals: true,
    // 测试运行在 Node 环境，没有 window、document
    environment: 'node',
    // loadEnv 读取项目根目录下的 .env、.env.test 等文件： 第三个参数 '' 表示加载所有变量；默认只加载 VITE_ 开头的，结果传给 test.env，Vitest 会把它们写入 process.env
    env: loadEnv(mode, process.cwd(), ''),
    // 整个测试运行开始前执行一次，结束后执行返回的清理函数
    globalSetup: ['./tests/integration/global-setup.ts'],
    // 每个测试文件运行前都会先执行它
    setupFiles: ['./tests/integration/setup-integration.ts'],
    // 指定哪些文件会被当作测试。只匹配这个目录下以 .test.ts 结尾的文件。
    include: ['tests/integration/**/*.test.ts'],
    // 默认 Vitest 会并行跑多个测试文件，设为 false 让文件一个接一个运行，更稳
    fileParallelism: false,
  },
}))
