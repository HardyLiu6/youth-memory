import { describe, expect, it } from 'vitest'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'

const frontendDoc = readFileSync(resolve(__dirname, '../../../../docs/frontend.md'), 'utf8')
const requirementsDoc = readFileSync(resolve(__dirname, '../../../../docs/requirements.md'), 'utf8')

describe('appearance and public-preview documentation', () => {
  it('documents the root-scoped appearance preference lifecycle and local-data boundary', () => {
    expect(frontendDoc).toContain('外观偏好应用到应用根节点')
    expect(frontendDoc).toContain('应用启动、回到前台和设置变更后')
    expect(frontendDoc).toContain('“跟随系统”响应系统配色；用户或系统任一要求减少动效时，收敛非必要动画和过渡。')
    expect(frontendDoc).toContain('本地存储只保留主题和减少动效，不保存账号可见性或其他敏感字段。')
  })

  it('documents mutually exclusive, keyboard-operable preview tabs', () => {
    expect(requirementsDoc).toContain('基本资料、蹭饭资料、联系方式三个互斥标签页')
    expect(requirementsDoc).toContain('支持指针、Enter/Space、Left/Right/Home/End，遵循 tab/tabpanel 语义')
  })

  it('documents the preview projection and isolation rules', () => {
    expect(requirementsDoc).toContain('联系方式预览只显示已公开项的掩码投影')
    expect(requirementsDoc).toContain('未公开项和完整明文不得进入预览 DOM')
    expect(requirementsDoc).toContain('同学录展示关闭时，公开预览只显示开启提示，不渲染资料、标签页或面板。')
    expect(requirementsDoc).toContain('蹭饭资料未公开时，对应标签页只显示未公开状态，不渲染蹭饭详情。')
  })
})
