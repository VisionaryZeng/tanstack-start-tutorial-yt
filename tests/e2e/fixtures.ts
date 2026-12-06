import {test as base, expect} from '@playwright/test'
import {resetDb, testDb} from '@tests/helpers/db'

/*let cleanCount = 0
let disconnectCount = 0*/

export const test = base.extend<{ cleanDb: void }, { disconnectDb: void }>({
    // 每个用例前自动清库（对应 beforeEach(resetDb)）
    cleanDb: [
        async ({}, use) => {
            await resetDb()
            await use()
        },
        /* async ({}, use, testInfo) => {
                const id = ++cleanCount
                console.log(`[cleanDb #${id}] before pid=${process.pid} test=${testInfo.title}`)
                await resetDb()
                await use()
                console.log(`[cleanDb #${id}] after`)
            }, */
        {auto: true},
    ],

    // 每个 worker 结束时断开连接（对应 afterAll）
    disconnectDb: [
        async ({}, use) => {
            await use()
            await testDb.$disconnect()
        },

        /* async ({}, use) => {
                const id = ++disconnectCount
                await use()
                await testDb.$disconnect()
                console.log(`[disconnectDb #${id}] $disconnect pid=${process.pid}`)
            }, */

        {scope: 'worker', auto: true},
    ],
})

export {expect}
