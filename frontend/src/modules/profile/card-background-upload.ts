import type { ProfileMutationLock } from './profile-mutation-lock'

export type CardBackgroundUploadResult =
  | 'blocked'
  | 'cancelled'
  | 'picker_failed'
  | 'upload_failed'
  | 'uploaded'
  | 'disposed'

interface ChooseImageOptions {
  count: number
  sizeType: string[]
  success: (selection: { tempFilePaths: string | string[] }) => void
  fail: (error: { errMsg?: string }) => void
}

export interface CardBackgroundUploadCoordinatorOptions {
  lock: ProfileMutationLock
  chooseImage: (options: ChooseImageOptions) => void
  upload: (filePath: string) => Promise<boolean>
  isActive: () => boolean
  onUploaded: () => void
  onPickerFailed: () => void
  onUploadFailed: () => void
}

/**
 * 将选择器和私有背景上传收敛为一个可取消的页面 mutation。
 * 临时路径只在 upload 调用期间存在，任何迟到结果均不得回写已销毁的页面。
 */
export function createCardBackgroundUploadCoordinator(options: CardBackgroundUploadCoordinatorOptions) {
  let inFlight: Promise<CardBackgroundUploadResult> | null = null

  function chooseAndUpload(): Promise<CardBackgroundUploadResult> {
    if (inFlight) return inFlight
    const release = options.lock.tryAcquire()
    if (!release) return Promise.resolve('blocked')

    const operation = new Promise<CardBackgroundUploadResult>((resolve) => {
      const finish = (result: CardBackgroundUploadResult) => resolve(result)
      try {
        options.chooseImage({
          count: 1,
          sizeType: ['compressed'],
          success: (selection) => {
            const filePath = Array.isArray(selection.tempFilePaths)
              ? selection.tempFilePaths[0]
              : selection.tempFilePaths
            if (!filePath) {
              finish('cancelled')
              return
            }
            void options.upload(filePath)
              .then((uploaded) => {
                if (!options.isActive()) {
                  finish('disposed')
                  return
                }
                if (!uploaded) {
                  options.onUploadFailed()
                  finish('upload_failed')
                  return
                }
                options.onUploaded()
                finish('uploaded')
              })
              .catch(() => {
                if (!options.isActive()) {
                  finish('disposed')
                  return
                }
                options.onUploadFailed()
                finish('upload_failed')
              })
          },
          fail: (error) => {
            if (!options.isActive()) {
              finish('disposed')
              return
            }
            if (/cancel/i.test(error.errMsg || '')) {
              finish('cancelled')
              return
            }
            options.onPickerFailed()
            finish('picker_failed')
          },
        })
      } catch {
        if (!options.isActive()) {
          finish('disposed')
          return
        }
        options.onPickerFailed()
        finish('picker_failed')
      }
    }).finally(() => {
      release()
      if (inFlight === operation) inFlight = null
    })
    inFlight = operation
    return operation
  }

  return { chooseAndUpload }
}
