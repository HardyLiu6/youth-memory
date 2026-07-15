export type ChooseAvatarResult = 'success' | 'cancelled' | 'failed'

interface ChooseAvatarOptions {
  chooseImage: typeof uni.chooseImage
  replaceAvatar: (filePath: string) => Promise<boolean>
}

/** 选择单张压缩图片并立即上传；临时路径仅在本次调用栈中使用。 */
export function chooseAndReplaceAvatar(options: ChooseAvatarOptions): Promise<ChooseAvatarResult> {
  return new Promise((resolve) => {
    options.chooseImage({
      count: 1,
      sizeType: ['compressed'],
      success: async (result) => {
        const filePath = result.tempFilePaths[0]
        if (!filePath) {
          resolve('cancelled')
          return
        }
        resolve(await options.replaceAvatar(filePath) ? 'success' : 'failed')
      },
      fail: () => resolve('cancelled'),
    })
  })
}
