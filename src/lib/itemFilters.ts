import type { ItemStatus } from '@/generated/prisma/enums.ts'
import type { ItemsSearch } from '@/lib/types.ts'

export type FilterableItem = {
  title: string | null
  tags: string[]
  status: ItemStatus
}

export type ItemFilterOptions = {
  q?: ItemsSearch['q']
  status?: ItemsSearch['status']
}

export function matchesQuery(item: FilterableItem, q: string = '') {
  if (q === '') return true
  const query = q.toLowerCase()
  return (
    (item.title?.toLowerCase().includes(query) ?? false) ||
    item.tags.some((tag) => tag.toLowerCase().includes(query))
  )
}

export function matchesStatus(
  item: FilterableItem,
  status: ItemsSearch['status'] = 'all',
) {
  return status === 'all' || item.status === status
}

export function filterItems<T extends FilterableItem>(
  items: readonly T[],
  { q = '', status = 'all' }: ItemFilterOptions = {},
): T[] {
  return items.filter(
    (item) => matchesQuery(item, q) && matchesStatus(item, status),
  )
}
