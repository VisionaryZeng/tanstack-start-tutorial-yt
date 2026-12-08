import { expect, test } from '@tests/e2e/fixtures.ts'
import { loginViaApi, seedUser } from '@tests/helpers/seed'
import {
  errorToast,
  gotoAndWaitHydrated,
  loginViaUI,
  logout,
  signUpViaUI,
  userMenuTrigger,
} from './pages'
import { TEST_PASSWORD } from '@tests/helpers/env-util.ts'

const PROTECTED_ROUTES = [
  '/dashboard',
  '/dashboard/discover',
  '/dashboard/import',
  '/dashboard/items',
  '/dashboard/items/non-existent-id', // 对应 /dashboard/items/$itemId
]

test.describe('注册', () => {
  test('填写表单注册成功，跳转到 /dashboard，刷新后仍是登录态', async ({
    page,
  }) => {
    await signUpViaUI(page, {
      fullName: 'Alice',
      email: 'alice@test.com',
      password: TEST_PASSWORD,
    })

    await expect(page).toHaveURL('/dashboard/import')
    await expect(userMenuTrigger(page)).toBeVisible()

    // 刷新后仍登录，说明 cookie 被保存并被服务端读到
    await page.reload()
    await expect(page).toHaveURL('/dashboard/import')

    await expect(userMenuTrigger(page)).toBeVisible()
  })

  test('邮箱已被注册时，显示错误 toast 并停留在注册页', async ({
    page,
    request,
    baseURL,
  }) => {
    const { email } = await seedUser(request, baseURL!)

    await signUpViaUI(page, {
      fullName: 'Duplicate',
      email,
      password: TEST_PASSWORD,
    })

    await expect(errorToast(page)).toBeVisible()
    await expect(page).toHaveURL(/\/signup/)
  })
})

test.describe('登录', () => {
  test('正确凭证登录成功，跳转到 /dashboard', async ({
    page,
    request,
    baseURL,
  }) => {
    const { email, password } = await seedUser(request, baseURL!, {
      name: 'Bob',
    })

    await loginViaUI(page, { email, password })

    await expect(page).toHaveURL('/dashboard/import')
    await expect(userMenuTrigger(page)).toBeVisible()
  })

  test('密码错误时，显示错误 toast 并停留在登录页', async ({
    page,
    request,
    baseURL,
  }) => {
    const { email } = await seedUser(request, baseURL!)

    await loginViaUI(page, { email, password: 'wrong-password-1' })

    await expect(errorToast(page)).toBeVisible()
    await expect(page).toHaveURL(/\/login/)
    await expect(userMenuTrigger(page)).toHaveCount(0)
  })

  test('邮箱不存在时，显示错误 toast', async ({ page }) => {
    await loginViaUI(page, {
      email: 'nobody@test.com',
      password: TEST_PASSWORD,
    })

    await expect(errorToast(page)).toBeVisible()
    await expect(page).toHaveURL(/\/login/)
  })
})

test.describe('受保护页面', () => {
  for (const route of PROTECTED_ROUTES) {
    test(`未登录访问 ${route} 被重定向到登录页`, async ({ page }) => {
      await gotoAndWaitHydrated(page, route)
      await expect(page).toHaveURL(/\/login/)
    })
  }

  test('已登录可以访问所有受保护页面', async ({ page, request, baseURL }) => {
    const { email, password } = await seedUser(request, baseURL!)
    await loginViaApi(page, baseURL!, email, password)

    for (const route of PROTECTED_ROUTES) {
      await gotoAndWaitHydrated(page, route)
      await expect(page).not.toHaveURL(/\/login/)
    }
  })
})

test.describe('登出', () => {
  test('点击 Logout 后登录态消失，受保护页面重新不可访问', async ({
    page,
    request,
    baseURL,
  }) => {
    const { email, password } = await seedUser(request, baseURL!, {
      name: 'Carol',
    })
    await loginViaApi(page, baseURL!, email, password)

    await gotoAndWaitHydrated(page,'/dashboard')
    await expect(userMenuTrigger(page)).toBeVisible()

    await logout(page)

    await gotoAndWaitHydrated(page,'/dashboard')
    await expect(page).toHaveURL(/\/login/)
  })
})
