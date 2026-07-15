import { describe, expect, it, vi } from 'vitest'
import { createAvatarResolver } from './avatar-resolver'

describe('createAvatarResolver', () => {
  it('keeps signed URLs in memory and resolves failures without breaking the caller', async () => {
    const storage = vi.spyOn(Storage.prototype, 'setItem')
    const resolver = createAvatarResolver(async (assetId) => {
      if (assetId === 'bad') throw new Error('network')
      return { url: `https://signed/${assetId}`, expiresInSeconds: 300 }
    })

    await expect(resolver.resolve('u1', 'asset-1')).resolves.toBe(true)
    await expect(resolver.resolve('u2', 'bad')).resolves.toBe(false)
    expect(resolver.url('u1')).toBe('https://signed/asset-1')
    expect(resolver.url('u2')).toBeUndefined()
    expect(storage).not.toHaveBeenCalled()
    storage.mockRestore()
  })

  it('ignores stale asset responses and clears state on reset', async () => {
    let finishOld!: (value: { url: string; expiresInSeconds: number }) => void
    const access = vi.fn()
      .mockImplementationOnce(() => new Promise((resolve) => { finishOld = resolve }))
      .mockResolvedValueOnce({ url: 'https://signed/new', expiresInSeconds: 300 })
    const resolver = createAvatarResolver(access)

    const old = resolver.resolve('u1', 'asset-old')
    await resolver.resolve('u1', 'asset-new')
    finishOld({ url: 'https://signed/old', expiresInSeconds: 300 })
    await old
    expect(resolver.url('u1')).toBe('https://signed/new')

    resolver.reset()
    expect(resolver.url('u1')).toBeUndefined()
  })

  it('deduplicates an in-flight user and asset request', async () => {
    let finish!: (value: { url: string; expiresInSeconds: number }) => void
    const access = vi.fn(() => new Promise<{ url: string; expiresInSeconds: number }>((resolve) => { finish = resolve }))
    const resolver = createAvatarResolver(access)
    const first = resolver.resolve('u1', 'asset-1')
    const second = resolver.resolve('u1', 'asset-1')
    finish({ url: 'https://signed/avatar', expiresInSeconds: 300 })
    await Promise.all([first, second])
    expect(access).toHaveBeenCalledTimes(1)
  })
})
