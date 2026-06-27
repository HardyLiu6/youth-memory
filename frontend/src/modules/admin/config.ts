/**
 * 管理模块：审核、邀请码、地图治理、审计日志
 * P0 基础结构，完整实现待后端 admin API 就绪
 */

/** 管理员功能标签页 */
export const ADMIN_TABS = [
  { key: 'users', label: '用户审核' },
  { key: 'invite-codes', label: '邀请码' },
  { key: 'food-map', label: '地图治理' },
  { key: 'audit-logs', label: '审计日志' },
] as const

export type AdminTabKey = (typeof ADMIN_TABS)[number]['key']
