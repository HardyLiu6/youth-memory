import { describe, expect, it, vi } from 'vitest'
import { createCardBackgroundUploadCoordinator } from './card-background-upload'
import { createProfileMutationLock } from './profile-mutation-lock'

function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void
  let reject!: (reason?: unknown) => void
  const promise = new Promise<T>((resolvePromise, rejectPromise) => {
    resolve = resolvePromise
    reject = rejectPromise
  })
  return { promise, resolve, reject }
}

type ChooseOptions = {
  success: (selection: { tempFilePaths: string | string[] }) => void
  fail: (error: { errMsg?: string }) => void
}

function harness(overrides: Partial<{
  chooseImage: (options: ChooseOptions) => void
  upload: (path: string) => Promise<boolean>
  active: () => boolean
}> = {}) {
  const lock = createProfileMutationLock()
  const uploaded = vi.fn()
  const pickerFailed = vi.fn()
  const uploadFailed = vi.fn()
  const coordinator = createCardBackgroundUploadCoordinator({
    lock,
    chooseImage: overrides.chooseImage ?? (() => undefined),
    upload: overrides.upload ?? vi.fn(async () => true),
    isActive: overrides.active ?? (() => true),
    onUploaded: uploaded,
    onPickerFailed: pickerFailed,
    onUploadFailed: uploadFailed,
  })
  return { lock, coordinator, uploaded, pickerFailed, uploadFailed }
}

describe('card background upload coordinator', () => {
  it('uploads the selected path and updates only after the server confirms success', async () => {
    let options!: ChooseOptions
    const upload = vi.fn(async () => true)
    const state = harness({ chooseImage: value => { options = value }, upload })

    const result = state.coordinator.chooseAndUpload()
    expect(state.lock.busy.value).toBe(true)
    expect(state.uploaded).not.toHaveBeenCalled()
    options.success({ tempFilePaths: ['/tmp/background.png'] })

    await expect(result).resolves.toBe('uploaded')
    expect(upload).toHaveBeenCalledExactlyOnceWith('/tmp/background.png')
    expect(state.uploaded).toHaveBeenCalledOnce()
    expect(state.lock.busy.value).toBe(false)
  })

  it('treats an empty selection and chooser cancellation as no-op without an error prompt', async () => {
    let options!: ChooseOptions
    const empty = harness({ chooseImage: value => { options = value } })
    const emptyResult = empty.coordinator.chooseAndUpload()
    options.success({ tempFilePaths: [] })
    await expect(emptyResult).resolves.toBe('cancelled')

    let cancelledOptions!: ChooseOptions
    const cancelled = harness({ chooseImage: value => { cancelledOptions = value } })
    const cancelledResult = cancelled.coordinator.chooseAndUpload()
    cancelledOptions.fail({ errMsg: 'chooseImage:fail cancel' })
    await expect(cancelledResult).resolves.toBe('cancelled')

    for (const state of [empty, cancelled]) {
      expect(state.uploaded).not.toHaveBeenCalled()
      expect(state.pickerFailed).not.toHaveBeenCalled()
      expect(state.uploadFailed).not.toHaveBeenCalled()
    }
  })

  it('keeps chooser and upload failures distinct and uses stable failure callbacks', async () => {
    let chooseFailure!: ChooseOptions
    const picker = harness({ chooseImage: value => { chooseFailure = value } })
    const pickerResult = picker.coordinator.chooseAndUpload()
    chooseFailure.fail({ errMsg: 'chooseImage:fail permission denied' })
    await expect(pickerResult).resolves.toBe('picker_failed')
    expect(picker.pickerFailed).toHaveBeenCalledOnce()
    expect(picker.uploadFailed).not.toHaveBeenCalled()

    let uploadOptions!: ChooseOptions
    const upload = harness({
      chooseImage: value => { uploadOptions = value },
      upload: vi.fn(async () => false),
    })
    const uploadResult = upload.coordinator.chooseAndUpload()
    uploadOptions.success({ tempFilePaths: ['/tmp/background.png'] })
    await expect(uploadResult).resolves.toBe('upload_failed')
    expect(upload.uploadFailed).toHaveBeenCalledOnce()
    expect(upload.pickerFailed).not.toHaveBeenCalled()
  })

  it('coalesces duplicate taps and rejects a background selection while a save owns the lock', async () => {
    let options!: ChooseOptions
    const upload = deferred<boolean>()
    const state = harness({
      chooseImage: value => { options = value },
      upload: () => upload.promise,
    })
    const first = state.coordinator.chooseAndUpload()
    const duplicate = state.coordinator.chooseAndUpload()
    expect(duplicate).toBe(first)
    options.success({ tempFilePaths: ['/tmp/background.png'] })
    upload.resolve(true)
    await expect(first).resolves.toBe('uploaded')

    const releaseSave = state.lock.tryAcquire()
    await expect(state.coordinator.chooseAndUpload()).resolves.toBe('blocked')
    releaseSave?.()
  })

  it('does not write back or show a prompt when disposal wins a late upload response', async () => {
    let options!: ChooseOptions
    const upload = deferred<boolean>()
    let active = true
    const state = harness({
      chooseImage: value => { options = value },
      upload: () => upload.promise,
      active: () => active,
    })
    const result = state.coordinator.chooseAndUpload()
    options.success({ tempFilePaths: ['/tmp/background.png'] })
    active = false
    upload.resolve(true)

    await expect(result).resolves.toBe('disposed')
    expect(state.uploaded).not.toHaveBeenCalled()
    expect(state.pickerFailed).not.toHaveBeenCalled()
    expect(state.uploadFailed).not.toHaveBeenCalled()
    expect(state.lock.busy.value).toBe(false)
  })
})
