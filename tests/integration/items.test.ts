import { beforeEach, describe, expect, it, vi } from 'vitest'
import { isNotFound, isRedirect } from '@tanstack/react-router'
import { getItemByIdFn, getItemsFn } from '@/data/items.ts'
import { authMiddleware } from '@/middlewares/auth.ts'
import { itemsSearchSchema } from '@/schemas/item.ts'
import { ItemStatus } from '@/generated/prisma/enums.ts'
import type { Prisma } from '@/generated/prisma/client.ts'
import type * as ReactStart from '@tanstack/react-start'
import type * as ReactStartServer from '@tanstack/react-start/server'
import { createTestUser } from '@tests/helpers/auth'
import { testDb } from '@tests/helpers/db'

/*
 * 这些 server function 依赖 TanStack Start 的运行时（Vite 编译器会替换
 * createServerFn 的调用，并注入请求上下文）。集成测试里没有这套编译流程，
 * 所以在测试中把 createServerFn 换成一个等价的执行器：依次执行真实中间件
 * （例如 authFnMiddleware）、执行真实 validator，最后调用真实 handler。
 * 同时把 getRequestHeaders 指向当前用例设置的请求头，从而用真实 cookie
 * 走完 Better Auth 的会话校验。
 */
const requestState = vi.hoisted(() => ({
  headers: new Headers(),
}))

type ServerMiddleware = {
  options: {
    server?: (args: {
      data: unknown
      context: Record<string, unknown>
      next: (ctx?: { context?: Record<string, unknown> }) => Promise<unknown>
    }) => unknown
  }
}

type Validator = { parse: (input: unknown) => unknown }

vi.mock('@tanstack/react-start/server', async (importOriginal) => {
  const actual = await importOriginal<typeof ReactStartServer>()
  return {
    ...actual,
    getRequestHeaders: () => requestState.headers,
  }
})

vi.mock('@tanstack/react-start', async (importOriginal) => {
  const actual = await importOriginal<typeof ReactStart>()
  return {
    ...actual,
    createServerFn: () => {
      const middlewares: ServerMiddleware[] = []
      let validator: Validator | undefined

      const builder = {
        middleware(list: ServerMiddleware[]) {
          middlewares.push(...list)
          return builder
        },
        validator(value: Validator) {
          validator = value
          return builder
        },
        handler(
          fn: (args: {
            data: unknown
            context: Record<string, unknown>
          }) => unknown,
        ) {
          return async (opts?: { data?: unknown }) => {
            let data = opts?.data
            let context: Record<string, unknown> = {}

            const run = async (index: number): Promise<unknown> => {
              if (index < middlewares.length) {
                const server = middlewares[index].options.server
                if (!server) return run(index + 1)
                return server({
                  data,
                  context,
                  next: async (nextCtx) => {
                    if (nextCtx?.context) {
                      context = { ...context, ...nextCtx.context }
                    }
                    return run(index + 1)
                  },
                })
              }

              if (validator) data = validator.parse(data)
              return fn({ data, context })
            }

            return run(0)
          }
        },
      }

      return builder
    },
  }
})

function setRequestHeaders(headers: Headers = new Headers()) {
  requestState.headers = headers
}

async function captureError(fn: () => Promise<unknown>) {
  try {
    await fn()
  } catch (error) {
    return error
  }
  throw new Error('预期抛出错误，但函数正常返回了')
}

async function expectRedirectToLogin(fn: () => Promise<unknown>) {
  const error = await captureError(fn)
  expect(isRedirect(error)).toBe(true)
  const redirect = error as Response & { options?: { to?: string } }
  expect(redirect.options?.to).toBe('/login')
}

function createItem(
  userId: string,
  overrides: Partial<Prisma.SavedItemUncheckedCreateInput> = {},
) {
  return testDb.savedItem.create({
    data: {
      userId,
      url: 'https://example.com/article',
      title: '默认标题',
      content: '# 正文',
      summary: '默认摘要',
      tags: ['tag-a'],
      author: '默认作者',
      status: ItemStatus.COMPLETED,
      ogImage: 'https://example.com/og.png',
      publishedAt: new Date('2025-01-02T03:04:05.000Z'),
      ...overrides,
    },
  })
}

beforeEach(() => {
  setRequestHeaders()
})

describe('内容库列表 getItemsFn', () => {
  it('返回当前用户的所有收藏，按创建时间倒序排列', async () => {
    const { user, headers } = await createTestUser()
    setRequestHeaders(headers)

    const older = await createItem(user.id, {
      title: '较早的文章',
      createdAt: new Date('2025-01-01T00:00:00.000Z'),
      updatedAt: new Date('2025-01-01T00:00:00.000Z'),
    })
    const middle = await createItem(user.id, {
      title: '中间的文章',
      createdAt: new Date('2025-01-02T00:00:00.000Z'),
      updatedAt: new Date('2025-01-02T00:00:00.000Z'),
    })
    const newer = await createItem(user.id, {
      title: '最新的文章',
      createdAt: new Date('2025-01-03T00:00:00.000Z'),
      updatedAt: new Date('2025-01-03T00:00:00.000Z'),
    })

    const items = await getItemsFn()

    expect(items.map((item) => item.id)).toEqual([
      newer.id,
      middle.id,
      older.id,
    ])
    expect(items[0]).toMatchObject({
      id: newer.id,
      userId: user.id,
      title: '最新的文章',
      url: 'https://example.com/article',
      status: ItemStatus.COMPLETED,
    })
  })

  it('没有收藏时返回空数组', async () => {
    const { headers } = await createTestUser()
    setRequestHeaders(headers)

    await expect(getItemsFn()).resolves.toEqual([])
  })

  it('用户隔离：Alice 只能看到自己的收藏', async () => {
    const alice = await createTestUser({ name: 'Alice' })
    const bob = await createTestUser({ name: 'Bob' })

    const aliceItem = await createItem(alice.user.id, { title: 'Alice 的文章' })
    await createItem(bob.user.id, { title: 'Bob 的文章' })

    setRequestHeaders(alice.headers)
    const aliceItems = await getItemsFn()
    expect(aliceItems.map((item) => item.id)).toEqual([aliceItem.id])
  })

  it('用户隔离：Bob 只能看到自己的收藏', async () => {
    const alice = await createTestUser({ name: 'Alice' })
    const bob = await createTestUser({ name: 'Bob' })

    await createItem(alice.user.id, { title: 'Alice 的文章' })
    const bobItem = await createItem(bob.user.id, { title: 'Bob 的文章' })

    setRequestHeaders(bob.headers)
    const bobItems = await getItemsFn()
    expect(bobItems.map((item) => item.id)).toEqual([bobItem.id])
  })

  it('未登录时被重定向到 /login', async () => {
    await createTestUser()

    await expectRedirectToLogin(() => getItemsFn())
  })

  it('伪造 cookie 时被重定向到 /login', async () => {
    setRequestHeaders(
      new Headers({ cookie: 'better-auth.session_token=fake.token' }),
    )

    await expectRedirectToLogin(() => getItemsFn())
  })

  it('会话过期时被重定向到 /login', async () => {
    const { user, headers } = await createTestUser()
    await testDb.session.updateMany({
      where: { userId: user.id },
      data: { expiresAt: new Date(Date.now() - 1000) },
    })
    setRequestHeaders(headers)

    await expectRedirectToLogin(() => getItemsFn())
  })
})

describe('列表页搜索参数 itemsSearchSchema', () => {
  it('未传参数时使用默认值：空关键字、全部状态', () => {
    expect(itemsSearchSchema.parse({})).toEqual({
      q: '',
      status: 'all',
    })
  })

  it('保留标题/标签搜索关键字 q', () => {
    expect(itemsSearchSchema.parse({ q: 'react' })).toEqual({
      q: 'react',
      status: 'all',
    })
  })

  it('接受全部合法的状态筛选值', () => {
    for (const status of ['all', ...Object.values(ItemStatus)]) {
      expect(itemsSearchSchema.parse({ status })).toEqual({
        q: '',
        status,
      })
    }
  })

  it('拒绝非法的状态筛选值', () => {
    expect(() => itemsSearchSchema.parse({ status: 'archived' })).toThrow()
  })

  it('拒绝非字符串的搜索关键字', () => {
    expect(() => itemsSearchSchema.parse({ q: 123 })).toThrow()
  })
})

describe('文章详情 getItemByIdFn', () => {
  it('按 id 返回完整字段', async () => {
    const { user, headers } = await createTestUser()
    setRequestHeaders(headers)

    const created = await createItem(user.id, {
      url: 'https://example.com/full',
      title: '完整字段文章',
      content: '# 完整正文',
      summary: '完整摘要',
      tags: ['react', 'testing'],
      author: '张三',
      status: ItemStatus.PROCESSING,
      ogImage: 'https://example.com/full.png',
      publishedAt: new Date('2025-05-06T07:08:09.000Z'),
    })

    const item = await getItemByIdFn({ data: { id: created.id } })

    expect(item).toEqual(created)
  })

  it('不存在的 id 抛出 notFound', async () => {
    const { headers } = await createTestUser()
    setRequestHeaders(headers)

    const error = await captureError(() =>
      getItemByIdFn({ data: { id: 'non-existent-id' } }),
    )
    expect(isNotFound(error)).toBe(true)
  })

  it('他人的 item 视为不存在并抛出 notFound', async () => {
    const alice = await createTestUser({ name: 'Alice' })
    const bob = await createTestUser({ name: 'Bob' })
    const aliceItem = await createItem(alice.user.id, {
      title: 'Alice 私密文章',
    })

    setRequestHeaders(bob.headers)
    const error = await captureError(() =>
      getItemByIdFn({ data: { id: aliceItem.id } }),
    )
    expect(isNotFound(error)).toBe(true)

    // 原数据仍然存在，只是对他人不可见
    expect(
      await testDb.savedItem.findUnique({ where: { id: aliceItem.id } }),
    ).not.toBeNull()
  })

  it('未登录时被重定向到 /login', async () => {
    const { user } = await createTestUser()
    const item = await createItem(user.id)

    await expectRedirectToLogin(() => getItemByIdFn({ data: { id: item.id } }))
  })

  it('未登录且缺少 id 时先被重定向，而不是先报参数校验错误', async () => {
    await expectRedirectToLogin(() =>
      getItemByIdFn({ data: {} as { id: string } }),
    )
  })

  it('id 不是字符串时参数校验失败', async () => {
    const { headers } = await createTestUser()
    setRequestHeaders(headers)

    await expect(
      getItemByIdFn({ data: { id: 123 } as unknown as { id: string } }),
    ).rejects.toThrow()
  })
})

describe('路由请求中间件 authMiddleware', () => {
  const callAuthMiddleware = (path: string, headers = requestState.headers) => {
    // 真实运行时 getRequestHeaders() 读的就是当前请求的请求头
    setRequestHeaders(headers)
    const request = new Request(`http://localhost${path}`, { headers })
    const next = vi.fn(async (_ctx?: unknown) => new Response('ok'))
    const server = authMiddleware.options.server
    if (!server) throw new Error('authMiddleware 缺少 server 实现')
    return {
      next,
      run: () =>
        server({
          request,
          next,
        } as unknown as Parameters<typeof server>[0]),
    }
  }

  it('未登录访问 /dashboard/items 被重定向到 /login', async () => {
    const { next, run } = callAuthMiddleware('/dashboard/items')
    const error = await captureError(() => Promise.resolve(run()))
    expect(isRedirect(error)).toBe(true)
    expect(
      (error as Response & { options?: { to?: string } }).options?.to,
    ).toBe('/login')
    expect(next).not.toHaveBeenCalled()
  })

  it('未登录访问文章详情 /dashboard/items/:id 被重定向到 /login', async () => {
    const { next, run } = callAuthMiddleware('/dashboard/items/some-id')
    const error = await captureError(() => Promise.resolve(run()))
    expect(isRedirect(error)).toBe(true)
    expect(next).not.toHaveBeenCalled()
  })

  it('未登录访问 /api/ai/* 被重定向到 /login', async () => {
    const { next, run } = callAuthMiddleware('/api/ai/summary')
    const error = await captureError(() => Promise.resolve(run()))
    expect(isRedirect(error)).toBe(true)
    expect(next).not.toHaveBeenCalled()
  })

  it('未登录访问公开页面时直接放行', async () => {
    for (const path of ['/login', '/signup', '/']) {
      const { next, run } = callAuthMiddleware(path)
      await run()
      expect(next).toHaveBeenCalledTimes(1)
    }
  })

  it('已登录访问 /dashboard/items 时放行并注入 session', async () => {
    const { user, headers } = await createTestUser()
    const { next, run } = callAuthMiddleware('/dashboard/items', headers)
    await run()

    expect(next).toHaveBeenCalledTimes(1)
    const arg = next.mock.calls[0]?.[0] as
      { context?: { session?: { user?: { id?: string } } } } | undefined
    expect(arg?.context?.session?.user?.id).toBe(user.id)
  })

  it('已登录访问 /api/ai/* 时放行并注入 session', async () => {
    const { user, headers } = await createTestUser()
    const { next, run } = callAuthMiddleware('/api/ai/summary', headers)
    await run()

    expect(next).toHaveBeenCalledTimes(1)
    const arg = next.mock.calls[0]?.[0] as
      { context?: { session?: { user?: { id?: string } } } } | undefined
    expect(arg?.context?.session?.user?.id).toBe(user.id)
  })
})
