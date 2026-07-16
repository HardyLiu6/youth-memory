import { expect, test } from '@playwright/test'
import {
  VISUAL_MEMBER_ID,
  installVisualApiRoutes,
} from './api-routes'

test('视觉夹具以统一响应契约提供认证和公开资料接口', async ({ page }) => {
  await installVisualApiRoutes(page)
  await page.goto('/')

  const result = await page.evaluate(async (memberId) => {
    const [accountResponse, profileResponse] = await Promise.all([
      fetch('/api/v1/auth/me'),
      fetch(`/api/v1/users/${memberId}`),
    ])
    return {
      account: await accountResponse.json(),
      profile: await profileResponse.json(),
    }
  }, VISUAL_MEMBER_ID)

  expect(result.account).toMatchObject({
    code: 0,
    message: 'success',
    data: { accountStatus: 'ACTIVE' },
  })
  expect(result.account.timestamp).toMatch(/^\d{4}-\d{2}-\d{2}T/)
  expect(result.profile).toMatchObject({
    code: 0,
    message: 'success',
    data: { userId: VISUAL_MEMBER_ID, currentCityCode: '110100' },
  })
  expect(JSON.stringify(result)).not.toContain('@')
})
