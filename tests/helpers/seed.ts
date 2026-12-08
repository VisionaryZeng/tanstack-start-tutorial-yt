import type { APIRequestContext, Page } from '@playwright/test'
import { randomUUIDWithoutHyphen } from '@tests/helpers/UUID-util.ts'
import { TEST_PASSWORD } from '@tests/helpers/env-util.ts'


/** 用接口创建用户。request fixture 的 cookie 与页面隔离，不会让页面变成已登录 */
export async function seedUser(
  request: APIRequestContext,
  baseURL: string,
  overrides: { name?: string; email?: string; password?: string } = {},
) {
  const randomUUID = randomUUIDWithoutHyphen()
  const email = overrides.email ?? `e2e-${randomUUID}@test.com`
  const password = overrides.password ?? TEST_PASSWORD

  const res = await request.post('/api/auth/sign-up/email', {
    data: { name: overrides.name ?? `E2E-${randomUUID}-User`, email, password },
    headers: { origin: baseURL },
  })
  if (!res.ok())
    throw new Error(`造用户失败：${res.status()} ${await res.text()}`)

  return { email, password }
}

/** 用接口登录。page.request 与页面共用 cookie，调用后页面即为已登录状态 */
export async function loginViaApi(
  page: Page,
  baseURL: string,
  email: string,
  password: string,
) {
  const res = await page.request.post('/api/auth/sign-in/email', {
    data: { email, password },
    headers: { origin: baseURL },
  })
  if (!res.ok())
    throw new Error(`接口登录失败：${res.status()} ${await res.text()}`)
}
