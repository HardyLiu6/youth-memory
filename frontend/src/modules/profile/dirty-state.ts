export type DirtySnapshot = Record<string, string>

export function toDirtySnapshot(source: Record<string, unknown>): DirtySnapshot {
  return Object.fromEntries(
    Object.entries(source).map(([key, value]) => [key, stableSerialize(value)]),
  )
}

export function countDirtyFields(current: DirtySnapshot, baseline: DirtySnapshot): number {
  const keys = new Set([...Object.keys(current), ...Object.keys(baseline)])
  let count = 0

  for (const key of keys) {
    if (current[key] !== baseline[key]) count += 1
  }

  return count
}

export function hasDirtyFieldsForPrefixes(
  current: DirtySnapshot,
  baseline: DirtySnapshot,
  prefixes: string[],
): boolean {
  const keys = new Set([...Object.keys(current), ...Object.keys(baseline)])
  return [...keys].some(key => (
    prefixes.some(prefix => key.startsWith(prefix))
    && current[key] !== baseline[key]
  ))
}

function stableSerialize(value: unknown): string {
  return JSON.stringify(normalizeValue(value))
}

function normalizeValue(value: unknown): unknown {
  if (value === undefined) return { __ymUndefined: true }
  if (value === null) return null
  if (Array.isArray(value)) return value.map((item) => normalizeValue(item))
  if (typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, item]) => [key, normalizeValue(item)]),
    )
  }
  return value
}
