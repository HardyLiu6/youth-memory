import { nextTick, ref } from 'vue'
import { describe, expect, it, vi } from 'vitest'
import { useClassmatesPageFilters } from './classmates-page-filters'

function deferred<T>() {
  let resolve!: (value: T) => void
  const promise = new Promise<T>((done) => { resolve = done })
  return { promise, resolve }
}

function createState() {
  const loading = ref(false)
  const className = ref('')
  const graduationYear = ref<number | ''>('')
  const graduationYearError = ref('')
  const applyAdvancedFilters = vi.fn(async (classInput: string, yearInput: string) => {
    const cleanYear = yearInput.trim()
    if (cleanYear && !/^\d{4}$/u.test(cleanYear)) {
      graduationYearError.value = '毕业年份需为 1990 至 2100 的整数'
      return false
    }
    className.value = classInput.trim()
    graduationYear.value = cleanYear ? Number(cleanYear) : ''
    graduationYearError.value = ''
    return true
  })
  const clearFilters = vi.fn(async () => {
    className.value = ''
    graduationYear.value = ''
    graduationYearError.value = ''
    return true
  })

  const filters = useClassmatesPageFilters({
    loading,
    className,
    graduationYear,
    graduationYearError,
    applyAdvancedFilters,
    clearFilters,
  })

  return {
    loading,
    className,
    graduationYear,
    graduationYearError,
    applyAdvancedFilters,
    clearFilters,
    filters,
  }
}

describe('classmates page advanced-filter interactions', () => {
  it('keeps class and year as drafts until an explicit apply passes the raw text once', async () => {
    const state = createState()
    state.filters.classDraft.value = '  软件 2 班  '
    state.filters.graduationYearDraft.value = ' 2024 '

    expect(state.applyAdvancedFilters).not.toHaveBeenCalled()
    expect(state.className.value).toBe('')
    expect(state.graduationYear.value).toBe('')

    await state.filters.apply()

    expect(state.applyAdvancedFilters).toHaveBeenCalledOnce()
    expect(state.applyAdvancedFilters).toHaveBeenCalledWith('  软件 2 班  ', ' 2024 ')
    expect(state.className.value).toBe('软件 2 班')
    expect(state.graduationYear.value).toBe(2024)
    expect(state.filters.classDraft.value).toBe('  软件 2 班  ')
    expect(state.filters.graduationYearDraft.value).toBe(' 2024 ')
  })

  it('retains invalid draft text and exposes the inline error for correction', async () => {
    const state = createState()
    state.filters.classDraft.value = '软件 2 班'
    state.filters.graduationYearDraft.value = '2024.0'

    expect(await state.filters.apply()).toBe(false)

    expect(state.filters.graduationYearDraft.value).toBe('2024.0')
    expect(state.filters.graduationYearError.value).toBe('毕业年份需为 1990 至 2100 的整数')
  })

  it('derives combined summary labels only from applied class and year state', async () => {
    const state = createState()
    state.filters.classDraft.value = '未应用班级'
    state.filters.graduationYearDraft.value = '2025'

    expect(state.filters.advancedFilterLabels.value).toEqual([])

    state.className.value = '软件 1 班'
    state.graduationYear.value = 2024
    await nextTick()

    expect(state.filters.advancedFilterLabels.value).toEqual([
      '班级：软件 1 班',
      '毕业年份：2024',
    ])
  })

  it('clears both drafts, applied state, and the validation error through one action', async () => {
    const state = createState()
    state.filters.classDraft.value = '软件 2 班'
    state.filters.graduationYearDraft.value = 'bad'
    state.graduationYearError.value = '毕业年份需为 1990 至 2100 的整数'
    state.className.value = '软件 1 班'
    state.graduationYear.value = 2024

    await state.filters.clear()

    expect(state.filters.classDraft.value).toBe('')
    expect(state.filters.graduationYearDraft.value).toBe('')
    expect(state.clearFilters).toHaveBeenCalledOnce()
    expect(state.className.value).toBe('')
    expect(state.graduationYear.value).toBe('')
    expect(state.graduationYearError.value).toBe('')
  })

  it('prevents duplicate apply calls while an apply or directory request is pending', async () => {
    const pending = deferred<boolean>()
    const loading = ref(false)
    const className = ref('')
    const graduationYear = ref<number | ''>('')
    const graduationYearError = ref('')
    const applyAdvancedFilters = vi.fn(() => pending.promise)
    const filters = useClassmatesPageFilters({
      loading,
      className,
      graduationYear,
      graduationYearError,
      applyAdvancedFilters,
      clearFilters: vi.fn(async () => true),
    })

    const first = filters.apply()
    expect(filters.applying.value).toBe(true)
    expect(filters.disabled.value).toBe(true)
    expect(await filters.apply()).toBe(false)
    expect(applyAdvancedFilters).toHaveBeenCalledOnce()

    pending.resolve(true)
    expect(await first).toBe(true)
    expect(filters.applying.value).toBe(false)

    loading.value = true
    expect(await filters.apply()).toBe(false)
    expect(applyAdvancedFilters).toHaveBeenCalledOnce()
  })

  it('releases the apply lock when the delegated request rejects', async () => {
    const loading = ref(false)
    const className = ref('')
    const graduationYear = ref<number | ''>('')
    const graduationYearError = ref('')
    const applyAdvancedFilters = vi.fn()
      .mockRejectedValueOnce(new Error('network'))
      .mockResolvedValueOnce(true)
    const filters = useClassmatesPageFilters({
      loading,
      className,
      graduationYear,
      graduationYearError,
      applyAdvancedFilters,
      clearFilters: vi.fn(async () => true),
    })

    await expect(filters.apply()).rejects.toThrow('network')
    expect(filters.applying.value).toBe(false)
    expect(await filters.apply()).toBe(true)
    expect(applyAdvancedFilters).toHaveBeenCalledTimes(2)
  })
})
