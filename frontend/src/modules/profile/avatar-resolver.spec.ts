import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createAvatarResolver } from './avatar-resolver'

describe('createAvatarResolver', () => {
  beforeEach(() => vi.useFakeTimers())
  afterEach(() => vi.useRealTimers())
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

  it('does not let an old finally delete a same-key request started after reset', async () => {
    const finishes: Array<(value: { url: string; expiresInSeconds: number }) => void> = []
    const access = vi.fn(() => new Promise<{ url: string; expiresInSeconds: number }>((resolve) => finishes.push(resolve)))
    const resolver = createAvatarResolver(access)
    const old = resolver.resolve('u1', 'asset-a')
    resolver.reset()
    const fresh = resolver.resolve('u1', 'asset-a')
    finishes[0]({ url: 'https://signed/old', expiresInSeconds: 300 })
    await old
    const duplicate = resolver.resolve('u1', 'asset-a')
    expect(access).toHaveBeenCalledTimes(2)
    expect(duplicate).toBe(fresh)
    finishes[1]({ url: 'https://signed/fresh', expiresInSeconds: 300 })
    await fresh
    expect(resolver.url('u1')).toBe('https://signed/fresh')
  })

  it('starts a fresh generation when assets change A to B to A', async () => {
    const finishes: Array<(value: { url: string; expiresInSeconds: number }) => void> = []
    const resolver = createAvatarResolver(() => new Promise((resolve) => finishes.push(resolve)))
    const oldA = resolver.resolve('u1', 'a')
    const b = resolver.resolve('u1', 'b')
    const newA = resolver.resolve('u1', 'a')
    expect(newA).not.toBe(oldA)
    expect(finishes).toHaveLength(3)
    finishes[0]({ url: 'old-a', expiresInSeconds: 300 })
    finishes[1]({ url: 'b', expiresInSeconds: 300 })
    finishes[2]({ url: 'new-a', expiresInSeconds: 300 })
    await Promise.all([oldA, b, newA])
    expect(resolver.url('u1')).toBe('new-a')
  })

  it('clears an expired URL, refreshes once, and cancels expiry work on cleanup', async () => {
    const access = vi.fn()
      .mockResolvedValueOnce({ url: 'first', expiresInSeconds: 2 })
      .mockResolvedValueOnce({ url: 'refreshed', expiresInSeconds: 300 })
    const resolver = createAvatarResolver(access)
    await resolver.resolve('u1', 'a')
    expect(resolver.url('u1')).toBe('first')
    await vi.advanceTimersByTimeAsync(2_000)
    expect(access).toHaveBeenCalledTimes(2)
    expect(resolver.url('u1')).toBe('refreshed')
    resolver.cleanup()
    expect(resolver.url('u1')).toBeUndefined()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('ignores expiry refresh results after reset', async () => {
    let finishRefresh!: (value: { url: string; expiresInSeconds: number }) => void
    const access = vi.fn()
      .mockResolvedValueOnce({ url: 'first', expiresInSeconds: 1 })
      .mockImplementationOnce(() => new Promise((resolve) => { finishRefresh = resolve }))
    const resolver = createAvatarResolver(access)
    await resolver.resolve('u1', 'a')
    await vi.advanceTimersByTimeAsync(1_000)
    resolver.reset()
    finishRefresh({ url: 'late-refresh', expiresInSeconds: 300 })
    await Promise.resolve()
    expect(resolver.url('u1')).toBeUndefined()
  })
})
