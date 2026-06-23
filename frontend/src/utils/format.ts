/**
 * 无业务语义的格式化工具
 */

/** 格式化为 YYYY-MM-DD */
export function formatDate(input: string | number | Date): string {
  const d = new Date(input);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

/** 相对时间：短时用相对，超过阈值回退绝对时间 */
export function formatRelativeTime(
  input: string | number | Date,
  now: Date = new Date(),
): string {
  const date = new Date(input);
  const diffMs = now.getTime() - date.getTime();
  const sec = Math.floor(diffMs / 1000);
  if (sec < 60) return '刚刚';
  const min = Math.floor(sec / 60);
  if (min < 60) return `${min} 分钟前`;
  const hour = Math.floor(min / 60);
  if (hour < 24) return `${hour} 小时前`;
  const day = Math.floor(hour / 24);
  if (day < 30) return `${day} 天前`;
  return formatDate(date);
}

/** 资料是否超过 12 个月未更新（卡片展示“资料较久未更新”用） */
export function isStale(updatedAt: string): boolean {
  const updated = new Date(updatedAt).getTime();
  if (Number.isNaN(updated)) return false;
  const twelveMonths = 365 * 24 * 60 * 60 * 1000;
  return Date.now() - updated > twelveMonths;
}
