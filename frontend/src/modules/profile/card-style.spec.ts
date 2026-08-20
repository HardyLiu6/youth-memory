import { describe, expect, it } from 'vitest'
import { DEFAULT_CARD_STYLE, projectCardStyleForProfile } from './card-style'
import type { CardStyle } from '@/types'

const permissiveStyle: CardStyle = {
  background: 'CUSTOM',
  backgroundAssetId: 'asset-background',
  accent: 'GREEN',
  avatarShape: 'SQUIRCLE',
  showAvatar: true,
  showRealNameBadge: true,
  showBio: true,
  showCity: true,
  showGraduationYear: true,
  showClassName: true,
  showCurrentStatus: true,
}

describe('server-owned card style', () => {
  it('uses the backend default values exactly', () => {
    expect(DEFAULT_CARD_STYLE).toEqual({
      background: 'GRAIN',
      backgroundAssetId: null,
      accent: 'DEFAULT',
      avatarShape: 'CIRCLE',
      showAvatar: true,
      showRealNameBadge: true,
      showBio: true,
      showCity: true,
      showGraduationYear: true,
      showClassName: true,
      showCurrentStatus: true,
    })
  })

  it('cannot re-enable avatar or real-name badge hidden by profile privacy flags', () => {
    const projected = projectCardStyleForProfile(permissiveStyle, {
      directoryVisible: true,
      showAvatar: false,
      showRealName: false,
    })

    expect(projected.showAvatar).toBe(false)
    expect(projected.showRealNameBadge).toBe(false)
    expect(projected.showBio).toBe(true)
  })

  it('hides both identity surfaces when the directory entry itself is disabled', () => {
    const projected = projectCardStyleForProfile(permissiveStyle, {
      directoryVisible: false,
      showAvatar: true,
      showRealName: true,
    })

    expect(projected.showAvatar).toBe(false)
    expect(projected.showRealNameBadge).toBe(false)
  })
})
