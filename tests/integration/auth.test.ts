import {describe, expect, it } from 'vitest'
import { auth } from '@/lib/auth'
import {createTestUser, signInTestUser, TEST_PASSWORD} from '@tests/helpers/auth'
import {testDb} from "@tests/helpers/db.ts";

// describe 是 Vitest 提供的分组函数：把若干个相关的测试用例（it）归到同一个名字下面。它本身不做任何断言，只负责组织和命名
describe('注册', () => {
    it('成功注册，并创建用户和密码账号', async () => {
        const res = await auth.api.signUpEmail({
            body: { name: 'A', email: 'a@test.com', password: TEST_PASSWORD },
        })

        expect(res.user.email).toBe('a@test.com')
        expect(await testDb.user.count()).toBe(1)
        expect(await testDb.account.count({ where: { userId: res.user.id } })).toBe(1)
    })

    it('密码不以明文存储', async () => {
        await createTestUser({ email: 'hash@test.com' })

        const account = await testDb.account.findFirstOrThrow({
            where: { user: { email: 'hash@test.com' } },
        })
        expect(account.password).toBeTruthy()
        expect(account.password).not.toBe(TEST_PASSWORD)
    })

    it('注册后自动登录，返回会话 cookie', async () => {
        const { headers } = await createTestUser()
        expect(headers.get('cookie')).toBeTruthy()

        const session = await auth.api.getSession({ headers })
        expect(session).not.toBeNull()
    })

    it('邮箱重复时失败，且不产生第二条用户', async () => {
        await createTestUser({ email: 'dup@test.com' })

        await expect(
            auth.api.signUpEmail({
                body: { name: 'B', email: 'dup@test.com', password: TEST_PASSWORD },
            }),
        ).rejects.toThrow()

        expect(await testDb.user.count({ where: { email: 'dup@test.com' } })).toBe(1)
    })

    it('邮箱大小写不同视为同一个邮箱', async () => {
        await createTestUser({ email: 'case@test.com' })

        await expect(
            auth.api.signUpEmail({
                body: { name: 'B', email: 'CASE@test.com', password: TEST_PASSWORD },
            }),
        ).rejects.toThrow()
    })

    it('邮箱格式非法时失败', async () => {
        await expect(
            auth.api.signUpEmail({
                body: { name: 'C', email: 'not-an-email', password: TEST_PASSWORD },
            }),
        ).rejects.toThrow()
    })

    it('密码太短时失败，且不产生用户', async () => {
        await expect(
            auth.api.signUpEmail({
                body: { name: 'D', email: 'd@test.com', password: '123' },
            }),
        ).rejects.toThrow()

        expect(await testDb.user.count()).toBe(0)
    })
})

describe('登录', () => {
    it('正确凭证登录成功', async () => {
        const { user, email, password } = await createTestUser()

        const headers = await signInTestUser(email, password)
        const session = await auth.api.getSession({ headers })

        expect(session?.user.id).toBe(user.id)
    })

    it('密码错误时失败', async () => {
        const { email } = await createTestUser()
        await expect(signInTestUser(email, 'wrong-password-1')).rejects.toThrow()
    })

    it('邮箱不存在时失败', async () => {
        await expect(signInTestUser('nobody@test.com', TEST_PASSWORD)).rejects.toThrow()
    })

    it('密码错误和邮箱不存在，报错信息一致', async () => {
        const { email } = await createTestUser()

        const wrongPassword = await signInTestUser(email, 'wrong-password-1').catch((e) => e)
        const noUser = await signInTestUser('nobody@test.com', TEST_PASSWORD).catch((e) => e)

        expect(wrongPassword.message).toBe(noUser.message)
    })

    it('同一用户多次登录，产生多个独立会话', async () => {
        const { user, email, password } = await createTestUser()
        await signInTestUser(email, password)

        expect(await testDb.session.count({ where: { userId: user.id } })).toBe(2)
    })
})

describe('会话', () => {
    it('没有 cookie 时取不到会话', async () => {
        expect(await auth.api.getSession({ headers: new Headers() })).toBeNull()
    })

    it('伪造的 cookie 取不到会话', async () => {
        const headers = new Headers({ cookie: 'better-auth.session_token=fake.value' })
        expect(await auth.api.getSession({ headers })).toBeNull()
    })

    it('会话过期后取不到会话', async () => {
        const { user, headers } = await createTestUser()

        await testDb.session.updateMany({
            where: { userId: user.id },
            data: { expiresAt: new Date(Date.now() - 1000) },
        })

        expect(await auth.api.getSession({ headers })).toBeNull()
    })

    it('登出后旧 cookie 失效，且不影响其他会话', async () => {
        const { email, password, headers: first } = await createTestUser()
        const second = await signInTestUser(email, password)

        await auth.api.signOut({ headers: first })

        expect(await auth.api.getSession({ headers: first })).toBeNull()
        expect(await auth.api.getSession({ headers: second })).not.toBeNull()
    })

    it('用户被删除后，旧会话失效', async () => {
        const { user, headers } = await createTestUser()
        await testDb.user.delete({ where: { id: user.id } })
        expect(await auth.api.getSession({ headers })).toBeNull()
    })
})


it('注册后能登录，并能拿到会话', async () => {
    const { user, email, password } = await createTestUser()

    const headers = await signInTestUser(email, password)
    const session = await auth.api.getSession({ headers })

    expect(session?.user.id).toBe(user.id)
})

it('密码错误时登录失败', async () => {
    const { email } = await createTestUser()
    await expect(signInTestUser(email, 'wrong-password-123')).rejects.toThrow()
})

it('没有 cookie 时拿不到会话', async () => {
    const session = await auth.api.getSession({ headers: new Headers() })
    expect(session).toBeNull()
})


it('A 和 B 各自登录，会话互不相同', async () => {
    const alice = await createTestUser({ name: 'Alice' })
    const bob = await createTestUser({ name: 'Bob' })

    const sa = await auth.api.getSession({ headers: alice.headers })
    const sb = await auth.api.getSession({ headers: bob.headers })

    expect(sa?.user.id).toBe(alice.user.id)
    expect(sb?.user.id).toBe(bob.user.id)
    expect(sa?.user.id).not.toBe(sb?.user.id)
})

it('未登录拿不到会话', async () => {
    const session = await auth.api.getSession({ headers: new Headers() })
    expect(session).toBeNull()
})