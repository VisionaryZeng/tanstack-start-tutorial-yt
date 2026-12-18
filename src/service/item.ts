import { prisma } from '@/db.ts'
import { ItemStatus } from '@/generated/prisma/enums.ts'
import { firecrawl } from '@/lib/firecrawl.ts'
import { type extractSchema, firecrawlSchema } from '@/schemas/import.ts'
import type { z } from 'zod'
import type { SearchResultWeb } from 'firecrawl'
import { type BulkScrapeProgress, ProgressStatus } from '@/lib/types.ts'
import { notFound } from '@tanstack/react-router'
import { chat } from '@tanstack/ai'
import { adapter } from '@/lib/openRouter.ts'

export async function scrapeUrlServer(url: string, userId: string) {
  const item = await prisma.savedItem.create({
    data: {
      url: url,
      userId: userId,
      status: ItemStatus.PROCESSING,
    },
  })

  try {
    const result = await firecrawl.scrape(url, {
      formats: [
        'markdown',
        {
          type: 'json',
          schema: firecrawlSchema,
        },
      ],
      onlyMainContent: true,
    })

    const jsonData = result.json as z.infer<typeof extractSchema>
    console.log(`jsonData => ${jsonData.author} | ${jsonData.publishedAt} `)
    let publishedAt = null

    if (jsonData.publishedAt) {
      const parsed = new Date(jsonData.publishedAt)

      if (!isNaN(parsed.getTime())) {
        publishedAt = parsed
      }
    }

    return await prisma.savedItem.update({
      where: {
        id: item.id,
      },
      data: {
        title: result.metadata?.title,
        content: result.markdown,
        ogImage: result.metadata?.ogImage,
        author: jsonData.author,
        publishedAt: publishedAt,
        status: ItemStatus.COMPLETED,
      },
    })
  } catch {
    return await prisma.savedItem.update({
      where: {
        id: item.id,
      },
      data: {
        status: ItemStatus.FAILED,
      },
    })
  }
}

export async function mapUrlServer(url: string, search: string) {
  const result = await firecrawl.map(url, {
    limit: 25,
    search: search,
    location: {
      country: 'US',
      languages: ['en'],
    },
  })
  return result.links
}

export async function searchWebServer(query: string) {
  const result = await firecrawl.search(query, {
    limit: 15,
    location: 'Germany',
    //  最近一年的数据
    tbs: 'qdr:y',
  })

  //  as 用于强制转换类型
  return result.web?.map((item) => ({
    url: (item as SearchResultWeb).url,
    title: (item as SearchResultWeb).title,
    description: (item as SearchResultWeb).description,
  })) as SearchResultWeb[]
}

export async function* bulkScrapeUrlServer(urls: string[], userId: string) {
  const total = urls.length
  for (let i = 0; i < urls.length; i++) {
    const url = urls[i]
    const item = await prisma.savedItem.create({
      data: {
        url: url,
        userId: userId,
        status: ItemStatus.PENDING,
      },
    })

    let process_status: BulkScrapeProgress['status'] = ProgressStatus.SUCCESS

    try {
      const result = await firecrawl.scrape(url, {
        formats: [
          'markdown',
          {
            type: 'json',
            schema: firecrawlSchema,
          },
        ],
        onlyMainContent: true,
      })

      const jsonData = result.json as z.infer<typeof extractSchema>
      console.log(`jsonData => ${jsonData.author} | ${jsonData.publishedAt} `)
      let publishedAt = null

      if (jsonData.publishedAt) {
        const parsed = new Date(jsonData.publishedAt)

        if (!isNaN(parsed.getTime())) {
          publishedAt = parsed
        }
      }

      await prisma.savedItem.update({
        where: {
          id: item.id,
        },
        data: {
          title: result.metadata?.title,
          content: result.markdown,
          ogImage: result.metadata?.ogImage,
          author: jsonData.author,
          publishedAt: publishedAt,
          status: ItemStatus.COMPLETED,
        },
      })
    } catch {
      process_status = ProgressStatus.FAILED
      await prisma.savedItem.update({
        where: {
          id: item.id,
        },
        data: {
          status: ItemStatus.FAILED,
        },
      })
    }

    const process: BulkScrapeProgress = {
      completed: i + 1,
      total: total,
      url: url,
      status: process_status,
    }
    yield process
  }
}

export async function getItemsServer(userId: string) {
  return await prisma.savedItem.findMany({
    where: {
      userId: userId,
    },
    orderBy: {
      createdAt: 'desc',
    },
  })
}

export async function getItemByIdServer(userId: string, id: string) {
  const item = await prisma.savedItem.findUnique({
    where: {
      userId: userId,
      id: id,
    },
  })

  if (!item) {
    throw notFound()
  }

  return item
}

export async function saveSummaryAndGenerateTagsServer(
  data: {
    id: string
    summary: string
  },
  userId: string,
) {
  const existing = await prisma.savedItem.findUnique({
    where: {
      id: data.id,
      userId: userId,
    },
  })

  if (!existing) {
    throw notFound()
  }

  const { text } = await chat({
    adapter,
    systemPrompts: [
      `You are a helpful assistant that extracts relevant tags from content summaries.
Extract 3-5 short, relevant tags that categorize the content.
Return ONLY a comma-separated list of tags, nothing else.
Example: technology, programming, web development, javascript`,
    ],
    messages: [
      {
        role: 'user',
        content: `Extract tags from this summary: \n\n${data.summary}`,
      },
    ],
    threadId: data.id, // 任意稳定 id 即可
    stream: false, // 关键流式，对应原来的 generateText
  })

  const tags = text
    .split(',')
    .map((tag) => tag.trim().toLowerCase())
    .filter((tag) => tag.length > 0)
    .slice(0, 5)

  return await prisma.savedItem.update({
    where: {
      userId: userId,
      id: data.id,
    },
    data: {
      summary: data.summary,
      tags: tags,
    },
  })
}
