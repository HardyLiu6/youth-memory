import { expect, test, type BrowserContext, type Page } from '@playwright/test'
import {
  apiResponse,
  closeContexts,
  createActiveMember,
  type ActiveMemberSession,
} from './support/real-admission'
import { throwWithPrimaryAndCleanupErrors } from './support/real-acceptance-evidence'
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

/** 只把 HTTP 状态和敏感字段否定结论带出浏览器，不将短链或对象元数据带入 E2E 日志。 */
async function revokedAssetAccessEvidence(page: Page, assetId: string) {
  return page.evaluate(async (id) => {
    const uniApi = (window as typeof window & { uni?: { getStorageSync: (key: string) => unknown } }).uni
    const stored = uniApi?.getStorageSync('ym_access_token')
    if (typeof stored !== 'string' || !stored.startsWith('enc:')) {
      return { status: 0, containsSensitiveMediaField: true }
    }
    const token = decodeURIComponent(escape(atob(stored.slice(4))))
    const response = await fetch(`/api/v1/media/${encodeURIComponent(id)}/access-url`, {
      headers: { Authorization: `Bearer ${token}` },
    })
    const body = await response.json().catch(() => null)
    return {
      status: response.status,
      containsSensitiveMediaField: /url|objectKey|bucket/i.test(JSON.stringify(body)),
    }
  }, assetId)
}

test('真实后端名片样式、私有背景替换与跨会话公开投影一致', async ({ browser }) => {
  test.setTimeout(180_000)
  const contexts: BrowserContext[] = []
  let owner: ActiveMemberSession | null = null
  let uploadedBackgroundAssetId = ''
  let primaryError: unknown = null
  const cleanupErrors: unknown[] = []
  let stage = '创建已激活成员'
  const runStage = async <T>(name: string, operation: () => Promise<T>): Promise<T> => {
    stage = name
    console.info(`[profile-card-e2e] stage=${stage}`)
    return test.step(name, operation)
  }
  try {
    owner = await runStage('创建已激活成员', () => createActiveMember(browser))
    contexts.push(owner.adminContext, owner.memberContext)
    const ownerSession = owner
    const ownerPage = ownerSession.memberPage
    await runStage('加载名片编辑页', () => openProfileCard(ownerPage))

    const blueprintSwatch = ownerPage.locator('.bg-swatch[data-bg="BLUEPRINT"]')
    await runStage('确认内置名片纹样可操作', async () => {
      await expect(blueprintSwatch).toHaveCount(1)
      await expect(blueprintSwatch).toBeVisible()
      await expect(blueprintSwatch).toBeEnabled()
    })
    await runStage('选择内置名片纹样', async () => {
      await blueprintSwatch.click()
    })
    const saveButton = ownerPage.locator('.profile-save-button')
    await runStage('等待资料保存依赖就绪', async () => {
      await expect(saveButton).toBeEnabled()
    })
    await runStage('提交内置名片样式', async () => {
      const styleSave = apiResponse(ownerPage, '/api/v1/users/me/card-style', 'PUT')
      await saveButton.click()
      expect((await styleSave).status()).toBe(200)
      await expect(ownerPage.locator('.business-card')).toHaveAttribute('data-bg', 'blueprint')
    })

    await runStage('选择并上传名片背景', async () => {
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
      uploadedBackgroundAssetId = uploadedStyle?.backgroundAssetId as string
    })

    await runStage('切换内置背景并清理资源绑定', async () => {
      await ownerPage.locator('.bg-swatch[data-bg="BLUEPRINT"]').click()
      const replacement = apiResponse(ownerPage, '/api/v1/users/me/card-style', 'PUT')
      await ownerPage.locator('.profile-save-button').click()
      expect((await replacement).status()).toBe(200)
      const builtInStyle = await cardStyle(ownerPage) as { background?: unknown; backgroundAssetId?: unknown } | null
      expect(builtInStyle).toEqual(expect.objectContaining({ background: 'BLUEPRINT', backgroundAssetId: null }))
      const [ownerAccess, activePeerAccess] = await Promise.all([
        revokedAssetAccessEvidence(ownerPage, uploadedBackgroundAssetId),
        revokedAssetAccessEvidence(ownerSession.adminPage, uploadedBackgroundAssetId),
      ])
      expect(ownerAccess).toEqual({ status: 404, containsSensitiveMediaField: false })
      expect(activePeerAccess).toEqual({ status: 404, containsSensitiveMediaField: false })
    })

    await runStage('开启同学录并加载跨会话公开页', async () => {
      await enableDirectory(ownerPage)
      const publicLoad = apiResponse(ownerSession.adminPage, `/api/v1/users/${ownerSession.memberId}`, 'GET')
      await ownerSession.adminPage.goto(`/#/pages/profile/public?userId=${ownerSession.memberId}`)
      expect((await publicLoad).status()).toBe(200)
      await expect(ownerSession.adminPage.locator('.public-hero')).toHaveAttribute('data-background', 'blueprint')
    })
  } catch (error) {
    primaryError = error
  } finally {
    console.info(`[profile-card-e2e] final-stage=${stage}`)
    try {
      await closeContexts(contexts)
    } catch (error) {
      cleanupErrors.push(error)
    }
  }

  if (primaryError) {
    throwWithPrimaryAndCleanupErrors(primaryError, cleanupErrors, '名片 E2E 主流程失败且清理未通过')
  }
  if (cleanupErrors.length) throw new AggregateError(cleanupErrors, '名片 E2E 清理失败')
})
