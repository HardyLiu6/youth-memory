const OFFSET_DATE_TIME = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2})(?:\.(\d{1,9}))?)?(Z|([+-])(\d{2})(?::(\d{2})(?::(\d{2}))?)?)$/

/** 前端与 Java API 的共同契约只接受 0001 到 9999 的四位年份。 */
export const MIN_OFFSET_DATE_TIME_YEAR = 1
export const MAX_OFFSET_DATE_TIME_YEAR = 9999

function isLeapYear(year: number) {
  return year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
}

/**
 * 解析 Java OffsetDateTime 的常用 ISO 文本；不接受年份 0000 或扩展年份。
 * 返回对应瞬时时间戳，格式或日历字段无效时返回 null。
 */
export function parseOffsetDateTimeMillis(value: string): number | null {
  const match = OFFSET_DATE_TIME.exec(value)
  if (!match) return null
  const year = Number(match[1])
  const month = Number(match[2])
  const day = Number(match[3])
  const hour = Number(match[4])
  const minute = Number(match[5])
  const second = match[6] ? Number(match[6]) : 0
  const millisecond = match[7] ? Number(match[7].padEnd(3, '0').slice(0, 3)) : 0
  const offsetHour = match[8] === 'Z' ? 0 : Number(match[10])
  const offsetMinute = match[8] === 'Z' || !match[11] ? 0 : Number(match[11])
  const offsetSecond = match[8] === 'Z' || !match[12] ? 0 : Number(match[12])
  const daysPerMonth = [31, isLeapYear(year) ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31]
  const validComponents = year >= MIN_OFFSET_DATE_TIME_YEAR
    && year <= MAX_OFFSET_DATE_TIME_YEAR
    && month >= 1
    && month <= 12
    && day >= 1
    && day <= daysPerMonth[month - 1]
    && hour >= 0
    && hour <= 23
    && minute >= 0
    && minute <= 59
    && second >= 0
    && second <= 59
    && offsetHour >= 0
    && offsetHour <= 18
    && offsetMinute >= 0
    && offsetMinute <= 59
    && offsetSecond >= 0
    && offsetSecond <= 59
  if (!validComponents) return null

  const absoluteOffsetSeconds = offsetHour * 3600 + offsetMinute * 60 + offsetSecond
  if (absoluteOffsetSeconds > 18 * 3600) return null
  const localDateTime = new Date(0)
  localDateTime.setUTCFullYear(year, month - 1, day)
  localDateTime.setUTCHours(hour, minute, second, millisecond)
  const offsetSign = match[9] === '-' ? -1 : 1
  const epochMillis = localDateTime.getTime() - offsetSign * absoluteOffsetSeconds * 1000
  return Number.isFinite(epochMillis) ? epochMillis : null
}

export function isOffsetDateTime(value: string): boolean {
  return parseOffsetDateTimeMillis(value) !== null
}
