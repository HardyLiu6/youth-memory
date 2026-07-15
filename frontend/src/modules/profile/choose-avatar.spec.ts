import { describe, expect, it, vi } from 'vitest'
import { chooseAndReplaceAvatar } from './choose-avatar'

describe('chooseAndReplaceAvatar', () => {
  it('chooses one compressed image and passes only its temporary path to upload', async () => {
    const chooseImage = vi.fn((options: UniApp.ChooseImageOptions) => {
      options.success?.({ tempFilePaths: ['/tmp/photo.png'], tempFiles: [] })
    })
    const replaceAvatar = vi.fn().mockResolvedValue(true)

    expect(await chooseAndReplaceAvatar({ chooseImage, replaceAvatar })).toBe('success')
    expect(chooseImage).toHaveBeenCalledWith(expect.objectContaining({ count: 1, sizeType: ['compressed'] }))
    expect(replaceAvatar).toHaveBeenCalledWith('/tmp/photo.png')
  })

  it('treats picker cancellation as a silent cancellation without uploading', async () => {
    const chooseImage = vi.fn((options: UniApp.ChooseImageOptions) => options.fail?.({ errMsg: 'chooseImage:fail cancel' }))
    const replaceAvatar = vi.fn()

    expect(await chooseAndReplaceAvatar({ chooseImage, replaceAvatar })).toBe('cancelled')
    expect(replaceAvatar).not.toHaveBeenCalled()
  })
})
