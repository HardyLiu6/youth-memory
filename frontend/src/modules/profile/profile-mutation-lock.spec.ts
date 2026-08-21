import { describe, expect, it } from 'vitest'
import { createProfileMutationLock } from './profile-mutation-lock'

describe('profile page mutation lock', () => {
  it('atomically reserves one page mutation and rejects another until the owner releases it', () => {
    const lock = createProfileMutationLock()
    const releaseSave = lock.tryAcquire()

    expect(releaseSave).toBeTypeOf('function')
    expect(lock.busy.value).toBe(true)
    expect(lock.tryAcquire()).toBeNull()

    releaseSave?.()
    expect(lock.busy.value).toBe(false)
    expect(lock.tryAcquire()).toBeTypeOf('function')
  })

  it('does not let a stale release unlock a newer mutation', () => {
    const lock = createProfileMutationLock()
    const firstRelease = lock.tryAcquire()
    firstRelease?.()
    const secondRelease = lock.tryAcquire()

    firstRelease?.()

    expect(lock.busy.value).toBe(true)
    secondRelease?.()
    expect(lock.busy.value).toBe(false)
  })
})
