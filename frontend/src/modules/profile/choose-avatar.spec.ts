import { describe, expect, it, vi } from 'vitest'
import { chooseAndReplaceAvatar } from './choose-avatar'

describe('chooseAndReplaceAvatar', () => {
  it('chooses one compressed image and passes only its temporary path to upload', async () => {
    const chooseImage = vi.fn((options: UniApp.ChooseImageOptions) => {
      options.success?.({ tempFilePaths: ['/tmp/photo.png'], tempFiles: [] })
    })
    const replaceAvatar = vi.fn().mockResolvedValue('success')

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

  it.each(['chooseImage:fail auth deny', 'chooseImage:fail system error'])(
    'reports picker failure safely for %s', async (errMsg) => {
      const chooseImage = vi.fn((options: UniApp.ChooseImageOptions) => options.fail?.({ errMsg }))
      expect(await chooseAndReplaceAvatar({ chooseImage, replaceAvatar: vi.fn() })).toBe('picker_failed')
    },
  )

  it('settles as picker_failed when the native picker throws synchronously', async () => {
    const chooseImage = vi.fn((_options: UniApp.ChooseImageOptions): void => { throw new Error('native picker unavailable') })

    await expect(chooseAndReplaceAvatar({ chooseImage, replaceAvatar: vi.fn() })).resolves.toBe('picker_failed')
  })

  it('settles as upload_failed when replaceAvatar rejects', async () => {
    const chooseImage = vi.fn((options: UniApp.ChooseImageOptions) => {
      options.success?.({ tempFilePaths: ['/tmp/photo.png'], tempFiles: [] })
    })
    const replaceAvatar = vi.fn().mockRejectedValue(new Error('private path'))

    await expect(chooseAndReplaceAvatar({ chooseImage, replaceAvatar })).resolves.toBe('upload_failed')
  })
})
