import { createServerFn } from '@tanstack/react-start'
import { bulkImportSchema, singleImportSchema } from '@/schemas/import.ts'
import { z } from 'zod'
import { authFnMiddleware } from '@/middlewares/auth.ts'
import { discoverSearchSchema } from '@/schemas/item.ts'
import {
  bulkScrapeUrlServer,
  getItemByIdServer,
  getItemsServer,
  mapUrlServer,
  saveSummaryAndGenerateTagsServer,
  scrapeUrlServer,
  searchWebServer,
} from '@/service/item.ts'

export const scrapeUrlFn = createServerFn({ method: 'POST' })
  .middleware([authFnMiddleware])
  .validator(singleImportSchema)
  .handler(async ({ data, context }) => {
    return await scrapeUrlServer(data.url, context.session.user.id)
  })

export const mapUrlFn = createServerFn({ method: 'POST' })
  .middleware([authFnMiddleware])
  .validator(bulkImportSchema)
  .handler(async ({ data }) => {
    return await mapUrlServer(data.url, data.search)
  })

export const searchWebFn = createServerFn({ method: 'POST' })
  .middleware([authFnMiddleware])
  .validator(discoverSearchSchema)
  .handler(async ({ data }) => {
    return await searchWebServer(data.query)
  })

export const bulkScrapeUrlFn = createServerFn({ method: 'POST' })
  .middleware([authFnMiddleware])
  .validator(
    z.object({
      urls: z.array(z.url()),
    }),
  )
  .handler(async function* ({ data, context }) {
    console.log(`scrape all URLs ...`)
    yield* bulkScrapeUrlServer(data.urls, context.session.user.id)
  })

// 只要是通过 createServerFn 创建的 Server Function，当在其他地方（特别是客户端）调用它时，它最终返回的必然是一个 Promise
export const getItemsFn = createServerFn({ method: 'GET' })
  .middleware([authFnMiddleware])
  .handler(async ({ context }) => {
    await new Promise((resolve) => setTimeout(resolve, 500))
    return await getItemsServer(context.session.user.id)
  })

export const getItemByIdFn = createServerFn({ method: 'GET' })
  .middleware([authFnMiddleware])
  .validator(z.object({ id: z.string() }))
  .handler(async ({ data, context }) => {
    return await getItemByIdServer(context.session.user.id, data.id)
  })

export const saveSummaryAndGenerateTagsFn = createServerFn({ method: 'POST' })
  .middleware([authFnMiddleware])
  .validator(z.object({ id: z.string(), summary: z.string() }))
  .handler(async ({ data, context }) => {
    return await saveSummaryAndGenerateTagsServer(data, context.session.user.id)
  })
