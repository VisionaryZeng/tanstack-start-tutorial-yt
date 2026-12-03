import { expect, test } from '@playwright/test'
import { resetDb, testDb } from '@tests/helpers/db'

const PASSWORD = process.env.TEST_PASSWORD as string
const uniqueEmail = () => `smoke-${Date.now()}@test.com`

test.beforeEach(async () => {
    await resetDb()
})

test.afterAll(async () => {
    await testDb.$disconnect()
})

test('1. 应用已启动，首页能打开', async ({ page }) => {
    const res = await page.goto('/')
    expect(res?.ok()).toBe(true)
})

test('2. 认证路由已挂载', async ({ request }) => {
    const res = await request.get('/api/auth/get-session')
    expect(res.status()).toBe(200)
    expect(await res.json()).toBeNull() // 未登录时没有会话
})

test('3. 应用连接的是测试库', async ({ request, baseURL }) => {
    const email = uniqueEmail()

    const res = await request.post('/api/auth/sign-up/email', {
        data: { name: 'Smoke', email, password: PASSWORD },
        headers: { origin: baseURL! },
    })
    expect(res.ok()).toBe(true)

    // 用测试库的直连客户端查：查得到，说明应用写的就是测试库
    const user = await testDb.user.findUnique({ where: { email } })
    expect(user).not.toBeNull()
})

test('4. 浏览器能保存并携带会话 cookie', async ({ page, context, baseURL }) => {
    const email = uniqueEmail()

    // page.request 与浏览器上下文共用 cookie 存储
    const res = await page.request.post('/api/auth/sign-up/email', {
        data: { name: 'Smoke', email, password: PASSWORD },
        headers: { origin: baseURL! },
    })
    expect(res.ok()).toBe(true)

    const cookies = await context.cookies()
    expect(cookies.some((c) => c.name.includes('session_token'))).toBe(true)

    // 页面里发请求，验证浏览器真的把 cookie 带到了服务端
    await page.goto('/')
    const session = await page.evaluate(async () => {
        const r = await fetch('/api/auth/get-session')
        return r.json()
    })
    expect(session?.user?.email).toBe(email)
})