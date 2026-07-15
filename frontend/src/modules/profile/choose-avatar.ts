import type { AvatarReplaceResult } from './use-profile'

export type ChooseAvatarResult = AvatarReplaceResult | 'cancelled' | 'picker_failed' | 'upload_failed'

interface ChooseAvatarOptions {
  chooseImage: typeof uni.chooseImage
  replaceAvatar: (filePath: string) => Promise<AvatarReplaceResult>
}

/** 选择单张压缩图片并立即上传；临时路径仅在本次调用栈中使用。 */
export function chooseAndReplaceAvatar(options: ChooseAvatarOptions): Promise<ChooseAvatarResult> {
  return new Promise((resolve) => {
    try {
      options.chooseImage({
        count: 1,
        sizeType: ['compressed'],
        success: async (result) => {
          const filePath = result.tempFilePaths[0]
          if (!filePath) {
            resolve('cancelled')
            return
          }
          try {
            resolve(await options.replaceAvatar(filePath))
          } catch {
            resolve('upload_failed')
          }
        },
        fail: (failure) => resolve(/cancel/i.test(failure.errMsg) ? 'cancelled' : 'picker_failed'),
      })
    } catch {
      resolve('picker_failed')
    }
  })
}
