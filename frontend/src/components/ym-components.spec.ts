import { describe, expect, it } from 'vitest'
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const rootDir = resolve(__dirname, '..', '..')

function functionSource(source: string, name: string) {
  return source.match(
    new RegExp(`function ${name}\\([^)]*\\)(?:\\s*:\\s*[^\\{]+)?\\s*\\{([\\s\\S]*?)\\n\\}`, 'u'),
  )?.[0] ?? ''
}

const componentCases = [
  {
    name: 'ym-page',
    props: ['safeBottom', 'contentClass'],
  },
  {
    name: 'ym-section-title',
    props: ['title', 'subtitle', 'actionText'],
  },
  {
    name: 'ym-memory-card',
    props: ['title', 'description', 'imageUrl', 'meta'],
  },
  {
    name: 'ym-photo-grid',
    props: ['photos'],
  },
  {
    name: 'ym-upload-panel',
    props: ['title', 'description', 'disabled'],
  },
  {
    name: 'ym-empty',
    props: ['title', 'description'],
  },
  {
    name: 'ym-notice',
    props: ['visible', 'title', 'message', 'tone'],
  },
  {
    name: 'ym-scroll-panel',
    props: ['padded'],
  },
  {
    name: 'ym-address-cascade',
    props: ['modelValue'],
  },
  {
    name: 'ym-map-point-picker',
    props: ['center', 'expectedAddress', 'disabled'],
  },
  {
    name: 'ym-dialog',
    props: ['visible', 'title', 'content', 'confirmText', 'cancelText', 'tone'],
  },
  {
    name: 'ym-toast',
    props: ['toasts'],
  },
]

describe('ym business components', () => {
  it.each(componentCases)('$name follows the Vue 3 + SCSS component contract', ({ name, props }) => {
    const file = resolve(rootDir, 'src', 'components', name, `${name}.vue`)

    expect(existsSync(file), `${name} component file should exist`).toBe(true)

    const source = readFileSync(file, 'utf8')

    expect(source).toContain('<script setup lang="ts">')
    expect(source).toContain('<style lang="scss" scoped>')
    expect(source).toContain('defineProps')

    for (const prop of props) {
      expect(source).toContain(prop)
    }
  })

  it('keeps the top navigation search scoped to product functions', () => {
    const source = readFileSync(resolve(rootDir, 'src', 'components', 'ym-topnav', 'ym-topnav.vue'), 'utf8')

    expect(source).toContain('placeholder="搜索功能、页面..."')
    expect(source).toContain("go('/pages/settings/index?section=overview')")
    expect(source).toContain("path: '/pages/settings/index?section=overview'")
    expect(source).toContain("keywords: ['系统设置', '隐私设置', '设置中心', '账号安全', '通知设置']")
    expect(source).not.toContain('placeholder="搜索同学、城市..."')
  })

  it('keeps avatar dropdown labels concise and routes privacy through system settings', () => {
    const source = readFileSync(resolve(rootDir, 'src', 'components', 'ym-topnav', 'ym-topnav.vue'), 'utf8')

    expect(source).toContain('<text>蹭饭资料</text>')
    expect(source).toContain('<text>系统设置</text>')
    expect(source).toContain("go('/pages/settings/index?section=overview')")
    expect(source).not.toContain('<text>我的蹭饭资料</text>')
    expect(source).not.toContain('<text>隐私设置</text>')
  })

  it('does not fabricate navigation counts or unread notification state', () => {
    const source = readFileSync(resolve(rootDir, 'src', 'components', 'ym-topnav', 'ym-topnav.vue'), 'utf8')

    expect(source).not.toMatch(/\bbadge\s*:\s*['"`]\d+['"`]/u)
    expect(source).not.toContain('v-if="link.badge"')
    expect(source).not.toContain('<view class="dot" />')
  })

  it('slides notice messages in from the right edge', () => {
    const source = readFileSync(resolve(rootDir, 'src', 'components', 'ym-notice', 'ym-notice.vue'), 'utf8')

    expect(source).toContain('animation: noticeSlideIn')
    expect(source).toContain('translateX(calc(100% + 40px))')
    expect(source).not.toContain('animation: noticeIn')
  })

  it('renders three directly operable native selects for the complete H5 address chain', () => {
    const source = readFileSync(
      resolve(rootDir, 'src', 'components', 'ym-address-cascade', 'ym-address-cascade.vue'),
      'utf8',
    )
    const template = source.match(/<template>([\s\S]*?)<\/template>/u)?.[1] ?? ''
    const h5Branch = template.match(
      /<!-- #ifdef H5 -->([\s\S]*?)<!-- #endif -->/u,
    )?.[1] ?? ''
    const selectBlocks = [...h5Branch.matchAll(/<select\b[\s\S]*?<\/select>/gu)]
      .map(match => match[0])

    expect(selectBlocks).toHaveLength(3)
    const [provinceSelect = '', citySelect = '', districtSelect = ''] = selectBlocks
    for (const select of selectBlocks) {
      const openingTag = select.match(/<select\b[^>]*>/u)?.[0] ?? ''
      const id = openingTag.match(/\bid="([^"]+)"/u)?.[1]
      const hasAccessibleName = /\baria-label="[^"]+"/u.test(openingTag)
        || Boolean(id && new RegExp(`<label\\b[^>]*\\bfor="${id}"`, 'u').test(h5Branch))

      expect(hasAccessibleName).toBe(true)
      expect(openingTag).toContain('class="ym-address-select"')
      expect(openingTag).not.toContain('@tap=')
      expect(openingTag).not.toContain('@keydown.enter')
      expect(openingTag).not.toContain('@keydown.space')
      expect(select).toContain('<option')
      expect(select).toContain(':value=')
      const placeholder = select.match(/<option\b[^>]*\bvalue=""[^>]*>/u)?.[0] ?? ''
      expect(placeholder).toContain('disabled')
    }

    expect(provinceSelect).toMatch(/(?::value|v-model(?:\.number)?)="pickerValue\[0\]"/u)
    expect(provinceSelect).toContain('@change="onH5ProvinceChange"')
    expect(provinceSelect).toMatch(/v-for="[^"]* in ADDRESS_CASCADE_OPTIONS"/u)
    expect(provinceSelect).toContain('请选择省份')

    expect(citySelect).toMatch(/(?::value|v-model(?:\.number)?)="pickerValue\[1\]"/u)
    expect(citySelect).toContain('@change="onH5CityChange"')
    expect(citySelect.match(/<select\b[^>]*>/u)?.[0] ?? '').toContain(
      ':disabled="!hasSelectedProvince"',
    )
    expect(citySelect).toMatch(/v-for="[^"]* in selectedProvince\.cities"/u)
    expect(citySelect).toContain('请选择城市')

    expect(districtSelect).toMatch(/(?::value|v-model(?:\.number)?)="pickerValue\[2\]"/u)
    expect(districtSelect).toContain('@change="onH5DistrictChange"')
    expect(districtSelect.match(/<select\b[^>]*>/u)?.[0] ?? '').toContain(
      ':disabled="!hasSelectedCity"',
    )
    expect(districtSelect).toMatch(/v-for="[^"]* in selectedCity\.districts"/u)
    expect(districtSelect).toContain('请选择区县')
  })

  it('starts an empty H5 address at disabled placeholders without fabricating Shanghai', () => {
    const source = readFileSync(
      resolve(rootDir, 'src', 'components', 'ym-address-cascade', 'ym-address-cascade.vue'),
      'utf8',
    )
    const propsBlock = source.match(
      /const props = withDefaults\([\s\S]*?\n\)/u,
    )?.[0] ?? ''
    const watcher = source.match(
      /watch\([\s\S]*?\{ immediate: true, deep: true \},\n\)/u,
    )?.[0] ?? ''

    expect(propsBlock).not.toContain('DEFAULT_ADDRESS_VALUE')
    expect(watcher).not.toContain('DEFAULT_ADDRESS_VALUE')
    expect(source).toMatch(/const pickerValue = ref[^(]*\(\[['"]{2},\s*['"]{2},\s*['"]{2}\]\)/u)
    expect(source).toContain('const hasSelectedProvince = computed')
    expect(source).toContain('const hasSelectedCity = computed')
  })

  it('resets dependent H5 levels but emits only after the complete province-city-district chain', () => {
    const source = readFileSync(
      resolve(rootDir, 'src', 'components', 'ym-address-cascade', 'ym-address-cascade.vue'),
      'utf8',
    )
    const provinceChange = functionSource(source, 'onH5ProvinceChange')
    const cityChange = functionSource(source, 'onH5CityChange')
    const districtChange = functionSource(source, 'onH5DistrictChange')
    const commit = functionSource(source, 'commitAddressSelection')

    expect(provinceChange).toMatch(/pickerValue\.value\s*=\s*\[provinceIndex,\s*['"]{2},\s*['"]{2}\]/u)
    expect(provinceChange).not.toContain('commitAddressSelection(')
    expect(provinceChange).not.toContain("emit('")
    expect(cityChange).toMatch(
      /pickerValue\.value\s*=\s*\[pickerValue\.value\[0\],\s*cityIndex,\s*['"]{2}\]/u,
    )
    expect(cityChange).not.toContain('commitAddressSelection(')
    expect(cityChange).not.toContain("emit('")
    expect(districtChange).toMatch(
      /commitAddressSelection\(\[pickerValue\.value\[0\],\s*pickerValue\.value\[1\],\s*districtIndex\]\)/u,
    )
    expect(commit).toMatch(/if\s*\([^\n]*!hasCompleteAddressSelection[^\n]*\)\s*return/u)
    expect(commit).toContain('pickerValue.value = nextIndexes')
    expect(commit).toContain('const nextValue = buildValue(nextIndexes)')
    expect(commit).toContain("emit('update:modelValue', nextValue)")
    expect(commit).toContain("emit('change', nextValue)")
  })

  it('keeps the original multi-column picker only as the non-H5 fallback', () => {
    const source = readFileSync(
      resolve(rootDir, 'src', 'components', 'ym-address-cascade', 'ym-address-cascade.vue'),
      'utf8',
    )
    const template = source.match(/<template>([\s\S]*?)<\/template>/u)?.[1] ?? ''
    const fallbackBranch = template.match(
      /<!-- #ifndef H5 -->([\s\S]*?)<!-- #endif -->/u,
    )?.[1] ?? ''

    expect(fallbackBranch).toContain('<picker')
    expect(fallbackBranch).toContain('mode="multiSelector"')
    expect(fallbackBranch).toContain('@columnchange="onColumnChange"')
    expect(fallbackBranch).toContain('@change="onChange"')
    expect(fallbackBranch).not.toContain('<select')
  })

  it('gives all three H5 address selects a 44px target and solid focus ring', () => {
    const source = readFileSync(
      resolve(rootDir, 'src', 'components', 'ym-address-cascade', 'ym-address-cascade.vue'),
      'utf8',
    )
    const selectRule = source.match(/\.ym-address-select\s*\{([^}]*)\}/u)?.[1] ?? ''
    const focusRule = source.match(
      /\.ym-address-select:focus-visible\s*\{([^}]*)\}/u,
    )?.[1] ?? ''
    const targetHeight = Number(
      selectRule.match(/min-height:\s*(\d+)px/u)?.[1] ?? 0,
    )

    expect(targetHeight).toBeGreaterThanOrEqual(44)
    expect(focusRule).toMatch(/outline:\s*(?:3|4)px solid var\(--ym-focus-ring[^;]*\);/u)
    expect(focusRule).toMatch(/outline-offset:\s*[2-9]px/u)
    expect(focusRule).not.toMatch(/rgba|transparent/u)
  })
})
