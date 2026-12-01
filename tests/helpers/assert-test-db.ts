import { loadEnv } from 'vite'

const signature = (url: string) => {
  const u = new URL(url)
  return `${u.host}${u.pathname}`
}

export function assertTestDatabase(
  url: string | undefined,
): asserts url is string {
  if (!url) throw new Error('DATABASE_URL 未设置，请检查 .env.test')

  // 读取开发环境的连接串（.env.local 等）
  const testUrl = loadEnv('test', process.cwd(), '').DATABASE_URL
  if (signature(url) !== signature(testUrl)) {
    throw new Error(`拒绝执行：当前数据库连接不是指定的测试测试库`)
  }
}
