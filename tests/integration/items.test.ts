import { describe, expect, it } from 'vitest'
import { isNotFound } from '@tanstack/react-router'
import { getItemByIdServer, getItemsServer } from '@/service/item.ts'
import { ItemStatus } from '@/generated/prisma/enums.ts'
import type { Prisma } from '@/generated/prisma/client.ts'
import { createTestUser } from '@tests/helpers/auth'
import { testDb } from '@tests/helpers/db'

async function captureError(fn: () => Promise<unknown>) {
  try {
    await fn()
  } catch (error) {
    return error
  }
  throw new Error('预期抛出错误，但函数正常返回了')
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

describe('内容库列表 getItemsServer', () => {
  it('返回当前用户的所有收藏，按创建时间倒序排列', async () => {
    const { user } = await createTestUser()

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

    const items = await getItemsServer(user.id)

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

  it('返回完整的收藏字段', async () => {
    const { user } = await createTestUser()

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

    const items = await getItemsServer(user.id)

    expect(items).toEqual([created])
  })

  it('没有收藏时返回空数组', async () => {
    const { user } = await createTestUser()

    await expect(getItemsServer(user.id)).resolves.toEqual([])
  })

  it('用户隔离：Alice 只能看到自己的收藏', async () => {
    const alice = await createTestUser({ name: 'Alice' })
    const bob = await createTestUser({ name: 'Bob' })

    const aliceItem = await createItem(alice.user.id, { title: 'Alice 的文章' })
    await createItem(bob.user.id, { title: 'Bob 的文章' })

    const aliceItems = await getItemsServer(alice.user.id)
    expect(aliceItems.map((item) => item.id)).toEqual([aliceItem.id])
  })

  it('用户隔离：Bob 只能看到自己的收藏', async () => {
    const alice = await createTestUser({ name: 'Alice' })
    const bob = await createTestUser({ name: 'Bob' })

    await createItem(alice.user.id, { title: 'Alice 的文章' })
    const bobItem = await createItem(bob.user.id, { title: 'Bob 的文章' })

    const bobItems = await getItemsServer(bob.user.id)
    expect(bobItems.map((item) => item.id)).toEqual([bobItem.id])
  })
})

describe('文章详情 getItemByIdServer', () => {
  it('按 id 返回完整字段，与数据库一致', async () => {
    const { user } = await createTestUser()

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

    const item = await getItemByIdServer(user.id, created.id)
    const fromDb = await testDb.savedItem.findUniqueOrThrow({
      where: { id: created.id },
    })

    expect(item).toEqual(created)
    expect(item).toEqual(fromDb)
  })

  it('不存在的 id 抛出 notFound', async () => {
    const { user } = await createTestUser()

    const error = await captureError(() =>
      getItemByIdServer(user.id, 'non-existent-id'),
    )
    expect(isNotFound(error)).toBe(true)
  })

  it('他人的 item 视为不存在并抛出 notFound', async () => {
    const alice = await createTestUser({ name: 'Alice' })
    const bob = await createTestUser({ name: 'Bob' })
    const aliceItem = await createItem(alice.user.id, {
      title: 'Alice 私密文章',
    })

    const error = await captureError(() =>
      getItemByIdServer(bob.user.id, aliceItem.id),
    )
    expect(isNotFound(error)).toBe(true)

    // 原数据仍然存在，只是对他人不可见
    expect(
      await testDb.savedItem.findUnique({ where: { id: aliceItem.id } }),
    ).not.toBeNull()
  })
})
