import { defineComponent, h, nextTick, ref } from 'vue'
import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it, vi } from 'vitest'
import YmAddressCascade from './ym-address-cascade.vue'
import { findAddressByAdcode, type AddressCascadeValue } from './address-data'
import { createAuthoritativeAddressGuard } from '@/modules/food-map/location-edit'

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((resolvePromise) => { resolve = resolvePromise })
  return { promise, resolve }
}

const original = findAddressByAdcode('310115') as AddressCascadeValue
const replacement = findAddressByAdcode('310106') as AddressCascadeValue

function mountControlledAddress(options: {
  validate: (value: AddressCascadeValue) => Promise<boolean>
}) {
  const authoritative = ref({ ...original })
  const payloadDistrict = ref(original.districtCode)
  const guard = createAuthoritativeAddressGuard()
  const root = mount(defineComponent({
    setup() {
      async function select(value: AddressCascadeValue) {
        const token = guard.start()
        const valid = await options.validate(value)
        if (!guard.isCurrent(token)) return
        if (!valid) {
          guard.reject(token)
          return
        }
        authoritative.value = { ...value }
        payloadDistrict.value = value.districtCode
        guard.commit(token)
      }
      return () => h(YmAddressCascade, {
        modelValue: authoritative.value,
        authoritativeRevision: guard.revision.value,
        'onUpdate:modelValue': select,
      })
    },
  }), {
    global: {
      stubs: { picker: true },
    },
  })
  return { root, authoritative, payloadDistrict, guard }
}

async function selectDistrict(root: ReturnType<typeof mountControlledAddress>['root'], index: number) {
  await root.get('select[aria-label="选择区县"]').setValue(String(index))
  await nextTick()
}

describe('YmAddressCascade authoritative rollback', () => {
  it.each(['unopened district', 'directory failure'])(
    'rolls visible selects and payload back after %s',
    async () => {
      const view = mountControlledAddress({ validate: vi.fn(async () => false) })
      await selectDistrict(view.root, 3)
      await flushPromises()

      expect(view.root.get('select[aria-label="选择区县"]').element).toHaveProperty('value', '10')
      expect(view.authoritative.value.districtCode).toBe('310115')
      expect(view.payloadDistrict.value).toBe('310115')
    },
  )

  it('rolls back when the current response becomes stale without a newer address request', async () => {
    const pending = deferred<boolean>()
    const view = mountControlledAddress({ validate: () => pending.promise })
    await selectDistrict(view.root, 3)
    view.guard.invalidate()
    pending.resolve(true)
    await flushPromises()

    expect(view.root.get('select[aria-label="选择区县"]').element).toHaveProperty('value', '10')
    expect(view.payloadDistrict.value).toBe('310115')
  })

  it('commits the visible select and payload only after successful validation', async () => {
    const view = mountControlledAddress({ validate: vi.fn(async () => true) })
    await selectDistrict(view.root, 3)
    await flushPromises()

    expect(view.root.get('select[aria-label="选择区县"]').element).toHaveProperty('value', '3')
    expect(view.authoritative.value).toEqual(replacement)
    expect(view.payloadDistrict.value).toBe('310106')
  })
})
