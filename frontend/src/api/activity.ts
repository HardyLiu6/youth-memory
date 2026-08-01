import { http } from './request'
import type { MemberActivity, PageData } from '@/types'

/** 可信成员动态 API。 */
export const activityApi = {
  list(params: { page?: number; pageSize?: number } = {}) {
    return http.get<PageData<MemberActivity>>('/activities', {
      page: params.page ?? 1,
      pageSize: params.pageSize ?? 4,
    })
  },
}
