import { auth } from '@/lib/auth'
import { randomUUIDWithoutHyphen } from '@tests/helpers/UUID-util.ts'
import { TEST_PASSWORD } from '@tests/helpers/env-util.ts'


const uniqueUserTestId = () => randomUUIDWithoutHyphen()

function toCookieHeaders(setCookies: string[]) {
  const cookie = setCookies.map((c) => c.split(';')[0]).join('; ')
  return new Headers({ cookie })
}

/** 重新登录，返回带 cookie 的 Headers（可用于模拟同一用户的新会话） */
export async function signInTestUser(
  email: string,
  password: string = TEST_PASSWORD,
) {
  const { headers } = await auth.api.signInEmail({
    body: { email, password },
    returnHeaders: true,
  })
  return toCookieHeaders(headers.getSetCookie())
}

/**
 * 默认的测试用户：走真实注册流程，有密码，并且已登录。
 * 返回的 headers 可直接传给 auth.api.getSession，或带进你的业务函数。
 */
export async function createTestUser(
  overrides: Partial<{ name: string; email: string; password: string }> = {},
) {
  const email = overrides.email ?? `test-${uniqueUserTestId()}@test.com`
  const password = overrides.password ?? TEST_PASSWORD

  const { headers, response } = await auth.api.signUpEmail({
    body: {
      name: overrides.name ?? `test-${uniqueUserTestId()}`,
      email,
      password,
    },
    returnHeaders: true,
  })

  // 注册时没有自动登录（比如开启了邮箱验证）就显式登录一次
  const setCookies = headers.getSetCookie()
  const sessionHeaders = setCookies.length
    ? toCookieHeaders(setCookies)
    : await signInTestUser(email, password)

  return { user: response.user, email, password, headers: sessionHeaders }
}
