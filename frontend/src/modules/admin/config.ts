/**
 * 管理模块：审核、邀请码、地图治理、媒体治理、审计日志
 * P0 后台治理标签配置。
 */

/** 管理员功能标签页 */
export const ADMIN_TABS = [
  { key: 'users', label: '用户审核' },
  { key: 'invite-codes', label: '邀请码' },
  { key: 'food-map', label: '地图治理' },
  { key: 'media', label: '媒体治理' },
  { key: 'audit-logs', label: '审计日志' },
] as const

export type AdminTabKey = (typeof ADMIN_TABS)[number]['key']
