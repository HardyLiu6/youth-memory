import { computed, ref, type Ref } from 'vue'

interface ClassmatesAdvancedFilterState {
  loading: Ref<boolean>
  className: Ref<string>
  graduationYear: Ref<number | ''>
  graduationYearError: Ref<string>
  applyAdvancedFilters: (classInput: string, yearInput: string) => Promise<boolean> | false
  clearFilters: () => Promise<unknown> | unknown
}

/**
 * 同学录页面筛选草稿编排：输入只留在页面，明确应用后才交给真实查询模块。
 */
export function useClassmatesPageFilters(state: ClassmatesAdvancedFilterState) {
  const classDraft = ref('')
  const graduationYearDraft = ref('')
  const applying = ref(false)
  const disabled = computed(() => state.loading.value || applying.value)
  const advancedFilterLabels = computed(() => {
    const labels: string[] = []
    if (state.className.value) labels.push(`班级：${state.className.value}`)
    if (typeof state.graduationYear.value === 'number') {
      labels.push(`毕业年份：${state.graduationYear.value}`)
    }
    return labels
  })

  async function apply(): Promise<boolean> {
    if (disabled.value) return false
    applying.value = true
    try {
      return await state.applyAdvancedFilters(classDraft.value, graduationYearDraft.value)
    } finally {
      applying.value = false
    }
  }

  async function clear(): Promise<boolean> {
    if (disabled.value) return false
    classDraft.value = ''
    graduationYearDraft.value = ''
    await state.clearFilters()
    return true
  }

  return {
    classDraft,
    graduationYearDraft,
    applying,
    disabled,
    advancedFilterLabels,
    graduationYearError: state.graduationYearError,
    apply,
    clear,
  }
}
