import { expect, it } from 'vitest'
import { testDb } from '@tests/helpers/db'

/*
它不测任何业务逻辑，只验证测试基础设施本身能不能正常工作。
名字来自硬件行业：电路板通电后先看会不会冒烟，不冒烟再做后续检查。
它的价值是：以后测试失败时，你能确定问题出在业务代码，而不是环境没搭好
*/

// it 定义一个测试用例，expect 用来做断言
it('能连上测试库且是空的', async () => {
  // 断言结果等于 0
  expect(await testDb.user.count()).toBe(0)
})
