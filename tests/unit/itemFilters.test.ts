import { describe, expect, it } from 'vitest'
import { filterItems, matchesQuery, matchesStatus } from '@/lib/itemFilters.ts'
import { ItemStatus } from '@/generated/prisma/enums.ts'
import type { FilterableItem } from '@/lib/itemFilters.ts'

const makeItem = (overrides: Partial<FilterableItem> = {}): FilterableItem => ({
  title: 'React Guide',
  tags: ['react', 'frontend'],
  status: ItemStatus.COMPLETED,
  ...overrides,
})

const items: FilterableItem[] = [
  makeItem({
    title: 'React 入门指南',
    tags: ['React', 'Frontend'],
    status: ItemStatus.COMPLETED,
  }),
  makeItem({
    title: 'TypeScript 进阶',
    tags: ['typescript', 'Tooling'],
    status: ItemStatus.PROCESSING,
  }),
  makeItem({
    title: null,
    tags: ['react', 'tips'],
    status: ItemStatus.PENDING,
  }),
  makeItem({
    title: '失败的收藏',
    tags: [],
    status: ItemStatus.FAILED,
  }),
]

describe('matchesQuery', () => {
  it('空查询匹配任意条目', () => {
    expect(matchesQuery(items[0], '')).toBe(true)
    expect(matchesQuery(makeItem({ title: null, tags: [] }), '')).toBe(true)
  })

  it('按标题匹配', () => {
    expect(matchesQuery(items[0], '入门')).toBe(true)
    expect(matchesQuery(items[1], '入门')).toBe(false)
  })

  it('按标签匹配', () => {
    expect(matchesQuery(items[1], 'tooling')).toBe(true)
    expect(matchesQuery(items[1], 'typescript')).toBe(true)
  })

  it('大小写不敏感（标题与标签）', () => {
    expect(matchesQuery(items[0], 'REACT')).toBe(true)
    expect(matchesQuery(items[0], 'frontend')).toBe(true)
    expect(matchesQuery(items[1], 'TYPESCRIPT')).toBe(true)
  })

  it('标题为空时仍可按标签匹配', () => {
    expect(matchesQuery(items[2], 'react')).toBe(true)
    expect(matchesQuery(items[2], '不存在')).toBe(false)
  })

  it('标题和标签都不匹配时返回 false', () => {
    expect(matchesQuery(items[3], 'react')).toBe(false)
  })
})

describe('matchesStatus', () => {
  it('status=all 匹配任意状态', () => {
    for (const item of items) {
      expect(matchesStatus(item, 'all')).toBe(true)
    }
  })

  it('按各 ItemStatus 精确过滤', () => {
    expect(matchesStatus(items[0], ItemStatus.COMPLETED)).toBe(true)
    expect(matchesStatus(items[0], ItemStatus.PROCESSING)).toBe(false)
    expect(matchesStatus(items[1], ItemStatus.PROCESSING)).toBe(true)
    expect(matchesStatus(items[2], ItemStatus.PENDING)).toBe(true)
    expect(matchesStatus(items[3], ItemStatus.FAILED)).toBe(true)
  })
})

describe('filterItems', () => {
  it('空列表返回空数组', () => {
    expect(filterItems([], { q: '', status: 'all' })).toEqual([])
  })

  it('未传筛选条件时返回全部条目', () => {
    expect(filterItems(items)).toEqual(items)
  })

  it('空查询且 status=all 返回全部条目', () => {
    expect(filterItems(items, { q: '', status: 'all' })).toEqual(items)
  })

  it('按标题匹配过滤', () => {
    expect(filterItems(items, { q: 'TypeScript' })).toEqual([items[1]])
  })

  it('按标签匹配过滤', () => {
    expect(filterItems(items, { q: 'tips' })).toEqual([items[2]])
  })

  it('搜索大小写不敏感', () => {
    expect(filterItems(items, { q: 'REACT' })).toEqual([items[0], items[2]])
  })

  it('按单个状态过滤', () => {
    expect(filterItems(items, { status: ItemStatus.COMPLETED })).toEqual([
      items[0],
    ])
    expect(filterItems(items, { status: ItemStatus.FAILED })).toEqual([
      items[3],
    ])
  })

  it('组合查询与状态条件', () => {
    expect(
      filterItems(items, { q: 'react', status: ItemStatus.PENDING }),
    ).toEqual([items[2]])
    expect(
      filterItems(items, { q: 'react', status: ItemStatus.COMPLETED }),
    ).toEqual([items[0]])
  })

  it('无匹配时返回空数组', () => {
    expect(
      filterItems(items, { q: 'react', status: ItemStatus.FAILED }),
    ).toEqual([])
    expect(filterItems(items, { q: '不存在的关键字' })).toEqual([])
  })

  it('不修改原数组', () => {
    const copy = [...items]
    filterItems(items, { q: 'react' })
    expect(items).toEqual(copy)
  })
})
