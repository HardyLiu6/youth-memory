import { expect, test, type Page } from '@playwright/test'

const homePath = '/#/pages/index/index'

async function openStableHome(page: Page) {
  const imageRequests: string[] = []
  page.on('request', (request) => {
    if (request.resourceType() === 'image') imageRequests.push(request.url())
  })

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(homePath)
  await page.waitForLoadState('domcontentloaded')
  await expect(page.locator('.immersive')).toBeVisible()
  await expect(page.getByText('城市分布示意 · 非实时成员数据')).toBeVisible()
  await page.waitForFunction(() => Array.from(document.images).every(image => image.complete))
  await page.addStyleTag({
    content: `
      *, *::before, *::after {
        animation-duration: 0s !important;
        animation-delay: 0s !important;
        transition-duration: 0s !important;
        transition-delay: 0s !important;
        caret-color: transparent !important;
      }
      .progress,
      .nav,
      .scroll-hint {
        display: none !important;
      }
      .reveal,
      .map-city {
        opacity: 1 !important;
        transform: none !important;
      }
      .polaroid { opacity: 1 !important; }
      .polaroid:nth-child(1) { transform: rotate(-3deg) !important; }
      .polaroid:nth-child(2) { transform: rotate(2deg) !important; }
      .polaroid:nth-child(3) { transform: rotate(-1.5deg) !important; }
      .polaroid:nth-child(4) { transform: rotate(2.5deg) !important; }
      .polaroid:nth-child(5) { transform: rotate(1.5deg) !important; }
      .polaroid:nth-child(6) { transform: rotate(-2deg) !important; }
      .polaroid:nth-child(7) { transform: rotate(3deg) !important; }
      .polaroid:nth-child(8) { transform: rotate(-2.5deg) !important; }
      .map-pin {
        opacity: 1 !important;
        transform: translate(-50%, -100%) !important;
      }
    `,
  })
  await page.locator('.nav').evaluate(element => element.remove())
  await page.evaluate(() => document.fonts?.ready)

  const appOrigin = new URL(page.url()).origin
  const externalImageRequests = imageRequests.filter(url => new URL(url).origin !== appOrigin)
  expect(externalImageRequests).toEqual([])
}

async function expectNoHorizontalPageOverflow(page: Page) {
  const dimensions = await page.evaluate(() => ({
    clientWidth: document.documentElement.clientWidth,
    scrollWidth: document.documentElement.scrollWidth,
  }))
  expect(dimensions.scrollWidth).toBeLessThanOrEqual(dimensions.clientWidth)
}

for (const viewport of [
  { name: 'desktop', width: 1440, height: 900 },
  { name: 'mobile', width: 375, height: 844 },
] as const) {
  test(`公开首页${viewport.name === 'desktop' ? '桌面端' : '移动端'}明确示例边界并使用本地图片`, async ({ page }) => {
    await page.setViewportSize({ width: viewport.width, height: viewport.height })
    await openStableHome(page)
    await expectNoHorizontalPageOverflow(page)

    await expect(page.locator('.nav')).toBeHidden()
    await expect(page.locator('.act-gallery')).toHaveScreenshot(`home-gallery-${viewport.name}.png`)
    await expect(page.locator('.nav')).toBeHidden()
    await expect(page.locator('.act-map')).toHaveScreenshot(`home-map-${viewport.name}.png`)
  })
}
