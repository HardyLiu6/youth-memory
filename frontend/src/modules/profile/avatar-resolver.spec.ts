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
    finishes[0]({ url: 'https://signed.test/old-a', expiresInSeconds: 300 })
    finishes[1]({ url: 'https://signed.test/b', expiresInSeconds: 300 })
    finishes[2]({ url: 'https://signed.test/new-a', expiresInSeconds: 300 })
    await Promise.all([oldA, b, newA])
    expect(resolver.url('u1')).toBe('https://signed.test/new-a')
  })

  it('clears an expired URL, refreshes once, and cancels expiry work on cleanup', async () => {
    const access = vi.fn()
      .mockResolvedValueOnce({ url: 'https://signed.test/first', expiresInSeconds: 2 })
      .mockResolvedValueOnce({ url: 'https://signed.test/refreshed', expiresInSeconds: 300 })
    const resolver = createAvatarResolver(access)
    await resolver.resolve('u1', 'a')
    expect(resolver.url('u1')).toBe('https://signed.test/first')
    await vi.advanceTimersByTimeAsync(2_000)
    expect(access).toHaveBeenCalledTimes(2)
    expect(resolver.url('u1')).toBe('https://signed.test/refreshed')
    resolver.cleanup()
    expect(resolver.url('u1')).toBeUndefined()
    expect(vi.getTimerCount()).toBe(0)
  })

  it('ignores expiry refresh results after reset', async () => {
    let finishRefresh!: (value: { url: string; expiresInSeconds: number }) => void
    const access = vi.fn()
      .mockResolvedValueOnce({ url: 'https://signed.test/first', expiresInSeconds: 1 })
      .mockImplementationOnce(() => new Promise((resolve) => { finishRefresh = resolve }))
    const resolver = createAvatarResolver(access)
    await resolver.resolve('u1', 'a')
    await vi.advanceTimersByTimeAsync(1_000)
    resolver.reset()
    finishRefresh({ url: 'https://signed.test/late-refresh', expiresInSeconds: 300 })
    await Promise.resolve()
    expect(resolver.url('u1')).toBeUndefined()
  })

  it.each(['', 'javascript:alert(1)', 'ftp://files.test/avatar', 'https://'])('rejects unsafe signed URL %s', async (url) => {
    const resolver = createAvatarResolver(async () => ({ url, expiresInSeconds: 300 }))
    await expect(resolver.resolve('u1', 'a')).resolves.toBe(false)
    expect(resolver.url('u1')).toBeUndefined()
  })

  it.each([0, -1, Number.NaN, Number.POSITIVE_INFINITY])('rejects invalid signed URL TTL %s', async (expiresInSeconds) => {
    const resolver = createAvatarResolver(async () => ({
      url: 'https://signed.test/avatar', expiresInSeconds,
    }))
    await expect(resolver.resolve('u1', 'a')).resolves.toBe(false)
    expect(resolver.url('u1')).toBeUndefined()
  })

  it('clamps local signed URL lifetime to 300 seconds', async () => {
    const access = vi.fn()
      .mockResolvedValueOnce({ url: 'https://signed.test/first', expiresInSeconds: 3_600 })
      .mockResolvedValueOnce({ url: 'https://signed.test/refreshed', expiresInSeconds: 300 })
    const resolver = createAvatarResolver(access)
    await resolver.resolve('u1', 'a')
    await vi.advanceTimersByTimeAsync(300_000)
    expect(access).toHaveBeenCalledTimes(2)
    expect(resolver.url('u1')).toBe('https://signed.test/refreshed')
  })

  it('reconciles absent users, cancels renewal, and ignores their late responses', async () => {
    let finish!: (value: any) => void
    const access = vi.fn()
      .mockResolvedValueOnce({ url: 'https://signed.test/keep', expiresInSeconds: 300 })
      .mockImplementationOnce(() => new Promise((resolve) => { finish = resolve }))
    const resolver = createAvatarResolver(access)
    await resolver.resolve('u2', 'keep')
    const pending = resolver.resolve('u1', 'remove')
    resolver.reconcileUsers(['u2'])
    finish({ url: 'https://signed.test/late', expiresInSeconds: 1 })
    await pending
    expect(resolver.url('u1')).toBeUndefined()
    expect(resolver.url('u2')).toBe('https://signed.test/keep')
    await vi.advanceTimersByTimeAsync(1_000)
    expect(access).toHaveBeenCalledTimes(2)
  })
})
