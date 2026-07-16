import { expect, test, type Page } from '@playwright/test'

const homePath = '/#/pages/index/index'
const galleryImagePaths = [
  '/static/images/home-gallery/classmates-bench.jpg',
  '/static/images/home-gallery/graduation-hats.jpg',
  '/static/images/home-gallery/library-building.jpg',
  '/static/images/home-gallery/group-collaboration.jpg',
  '/static/images/home-gallery/youth-living-space.jpg',
  '/static/images/home-gallery/campus-daily-study.jpg',
  '/static/images/home-gallery/campus-building.jpg',
  '/static/images/hero-bg.jpg',
]

function collectImageRequests(page: Page) {
  const imageRequests: string[] = []
  page.on('request', (request) => {
    if (request.resourceType() === 'image') imageRequests.push(request.url())
  })

  return () => {
    const appOrigin = new URL(page.url()).origin
    const externalImageRequests = imageRequests.filter(url => new URL(url).origin !== appOrigin)
    expect(externalImageRequests).toEqual([])
  }
}

async function openStableHome(page: Page) {
  const assertNoExternalImageRequests = collectImageRequests(page)
  const localImageResponses = galleryImagePaths.map(path => page.waitForResponse(response => (
    new URL(response.url()).pathname === path
    && response.status() >= 200
    && response.status() < 300
  )))

  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(homePath)
  await page.waitForLoadState('domcontentloaded')
  await expect(page.locator('.immersive')).toBeVisible()
  await expect(page.getByText('城市分布示意 · 非实时成员数据')).toBeVisible()
  const imageResponses = await Promise.all(localImageResponses)
  expect(imageResponses.every(response => response.ok())).toBe(true)
  await page.waitForFunction(() => Array.from(document.images).every(image => image.complete && image.naturalWidth > 0))
  const imageDimensions = await page.evaluate(async paths => Promise.all(paths.map(path => new Promise<number>((resolve, reject) => {
    const image = new Image()
    image.onload = () => resolve(image.naturalWidth)
    image.onerror = () => reject(new Error(`图片加载失败：${path}`))
    image.src = path
  }))), galleryImagePaths)
  expect(imageDimensions.every(width => width > 0)).toBe(true)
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

  return {
    assertNoExternalImageRequests,
  }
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
    const home = await openStableHome(page)
    await expectNoHorizontalPageOverflow(page)
    await expect(page.locator('.polaroid-wall .polaroid')).toHaveCount(8)
    const renderedImages = await page.locator('.polaroid-img').evaluateAll(elements => elements.map(element => getComputedStyle(element).backgroundImage))
    expect(new Set(renderedImages).size).toBe(8)
    const expectedColumns = viewport.name === 'desktop' ? 4 : 2
    const galleryColumns = await page.locator('.polaroid-wall').evaluate(element => getComputedStyle(element).gridTemplateColumns.split(' ').length)
    expect(galleryColumns).toBe(expectedColumns)

    await expect(page.locator('.nav')).toBeHidden()
    await expect(page.locator('.act-gallery')).toHaveScreenshot(`home-gallery-${viewport.name}.png`)
    await expect(page.locator('.nav')).toBeHidden()
    await expect(page.locator('.act-map')).toHaveScreenshot(`home-map-${viewport.name}.png`)
    home.assertNoExternalImageRequests()
  })
}

test('公开首页自定义控件支持键盘导航与操作', async ({ page }) => {
  const assertNoExternalImageRequests = collectImageRequests(page)
  await page.setViewportSize({ width: 1440, height: 900 })
  await page.emulateMedia({ reducedMotion: 'reduce' })
  await page.goto(homePath)
  await expect(page.locator('.immersive')).toBeVisible()

  await page.keyboard.press('Tab')
  const brandLink = page.getByRole('link', { name: '返回首页开场' })
  await expect(brandLink).toBeFocused()
  await expect(brandLink).toHaveCSS('outline-width', '3px')

  const galleryLink = page.getByRole('link', { name: '时光', exact: true })
  await galleryLink.focus()
  await page.keyboard.press('Enter')
  await expect(galleryLink).toHaveAttribute('aria-current', 'location')

  const mapLink = page.getByRole('link', { name: '地图', exact: true })
  await mapLink.focus()
  await page.keyboard.press('Space')
  await expect(mapLink).toHaveAttribute('aria-current', 'location')

  const secondPin = page.getByRole('button', { name: '选择城市示意点：广州 · 12' })
  await secondPin.focus()
  await page.keyboard.press('Space')
  await expect(secondPin).toHaveAttribute('aria-pressed', 'true')

  const loginLink = page.getByRole('link', { name: '登录档案馆' }).first()
  await loginLink.focus()
  await page.keyboard.press('Enter')
  await expect(page).toHaveURL(/#\/pages\/auth\/index$/u)
  assertNoExternalImageRequests()
})
