import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import {
  apiResponse,
  closeContexts,
  createActiveMember,
  type ActiveMemberSession,
} from './support/real-admission'
import { pngAvatar } from './support/media-samples'

const PROFILE_PATH = '/#/pages/profile/index?tab=card'
const SETTINGS_PATH = '/#/pages/settings/index?section=visibility'

async function openProfileCard(page: Page) {
  const profile = apiResponse(page, '/api/v1/users/me', 'GET')
  await page.goto(PROFILE_PATH)
  expect((await profile).status()).toBe(200)
  await expect(page.locator('.business-card')).toBeVisible()
}

async function enableDirectory(page: Page) {
  await page.goto(SETTINGS_PATH)
  const toggle = page.getByRole('switch', { name: '出现在同学录' })
  if (await toggle.getAttribute('aria-checked') !== 'true') {
    const update = apiResponse(page, '/api/v1/users/me', 'PUT')
    await toggle.click()
    expect((await update).status()).toBe(200)
  }
}

async function cardStyle(page: Page) {
  return page.evaluate(async () => {
    const uniApi = (window as typeof window & { uni?: { getStorageSync: (key: string) => unknown } }).uni
    const stored = uniApi?.getStorageSync('ym_access_token')
    if (typeof stored !== 'string' || !stored.startsWith('enc:')) return null
    const token = decodeURIComponent(escape(atob(stored.slice(4))))
    const response = await fetch('/api/v1/users/me', { headers: { Authorization: `Bearer ${token}` } })
    const body = await response.json() as { data?: { cardStyle?: unknown } }
    return body.data?.cardStyle ?? null
  })
}

test('真实后端名片样式、私有背景替换与跨会话公开投影一致', async ({ browser }) => {
  test.setTimeout(180_000)
  const contexts: BrowserContext[] = []
  let owner: ActiveMemberSession | null = null
  try {
    owner = await createActiveMember(browser)
    contexts.push(owner.adminContext, owner.memberContext)
    const ownerPage = owner.memberPage
    await openProfileCard(ownerPage)

    await ownerPage.locator('[data-bg="blueprint"]').click()
    const styleSave = apiResponse(ownerPage, '/api/v1/users/me/card-style', 'PUT')
    await ownerPage.locator('.profile-save-button').click()
    expect((await styleSave).status()).toBe(200)
    await expect(ownerPage.locator('.business-card')).toHaveAttribute('data-bg', 'blueprint')

    const [chooser] = await Promise.all([
      ownerPage.waitForEvent('filechooser'),
      ownerPage.getByRole('button', { name: '上传名片背景' }).click(),
    ])
    const backgroundUpload = apiResponse(ownerPage, '/api/v1/users/me/card-background', 'POST')
    await chooser.setFiles(await pngAvatar())
    expect((await backgroundUpload).status()).toBe(200)
    await expect(ownerPage.locator('.business-card')).toHaveAttribute('data-bg', 'custom')
    const uploadedStyle = await cardStyle(ownerPage) as { background?: unknown; backgroundAssetId?: unknown } | null
    expect(uploadedStyle?.background).toBe('CUSTOM')
    expect(typeof uploadedStyle?.backgroundAssetId).toBe('string')

    await ownerPage.locator('[data-bg="blueprint"]').click()
    const replacement = apiResponse(ownerPage, '/api/v1/users/me/card-style', 'PUT')
    await ownerPage.locator('.profile-save-button').click()
    expect((await replacement).status()).toBe(200)
    const builtInStyle = await cardStyle(ownerPage) as { background?: unknown; backgroundAssetId?: unknown } | null
    expect(builtInStyle).toEqual(expect.objectContaining({ background: 'BLUEPRINT', backgroundAssetId: null }))

    await enableDirectory(ownerPage)
    const publicLoad = apiResponse(owner.adminPage, `/api/v1/users/${owner.memberId}`, 'GET')
    await owner.adminPage.goto(`/#/pages/profile/public?userId=${owner.memberId}`)
    expect((await publicLoad).status()).toBe(200)
    await expect(owner.adminPage.locator('.public-hero')).toHaveAttribute('data-background', 'blueprint')
  } finally {
    await closeContexts(contexts)
  }
})
