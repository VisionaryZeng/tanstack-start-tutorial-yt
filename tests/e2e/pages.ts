import type { Page } from '@playwright/test'


export async function gotoAndWaitHydrated(page: Page, url: string) {
  await page.goto(url)
  await page.locator('html[data-hydrated="true"]').waitFor()
}

export async function signUpViaUI(
  page: Page,
  data: { fullName: string; email: string; password: string },
) {
  await gotoAndWaitHydrated(page,'/signup')
  await page.getByLabel(/^full\s*name$/i).fill(data.fullName)
  await page.getByLabel(/^email$/i).fill(data.email)
  await page.getByLabel(/^password$/i).fill(data.password)
  await page
    .getByRole('button', { name: 'Create Account', exact: true })
    .click()
}

export async function loginViaUI(
  page: Page,
  data: { email: string; password: string },
) {
  await gotoAndWaitHydrated(page, '/login')
  await page.getByLabel(/^email$/i).fill(data.email)
  await page.getByLabel(/^password$/i).fill(data.password)
  await page.getByRole('button', { name: 'Login', exact: true }).click()
}

/** 左下角的用户账号入口（点击后展开菜单） */
export const userMenuTrigger = (page: Page) =>
    page.getByTestId('user-menu-trigger')

/** 登出菜单项 */
const logoutItem = (page: Page) =>
  page.getByRole('menuitem', { name: /log\s*out/i })

/** 打开用户菜单并点击 Logout */
export async function logout(page: Page) {
  await userMenuTrigger(page).click()
  await logoutItem(page).click()
}

/** sonner 的错误 toast */
export const errorToast = (page: Page) =>
  page.locator('[data-sonner-toast][data-type="error"]')
