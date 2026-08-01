const BUSINESS_COUNT_KEYS = [
  'totalUsers',
  'activeAdmins',
  'nonAdminUsers',
  'userContacts',
  'cityCatalog',
  'foodMapProfiles',
  'foodMapProfileTags',
  'mediaAssets',
  'inviteCodes',
  'adminAuditLogs',
  'contactViewLogs',
  'memberActivityEvents',
]

export function validatePresignedAccess({ accessUrl, responseTtl, expectedMinioPort }) {
  let parsed
  try {
    parsed = new URL(accessUrl)
  } catch {
    throw new Error('Presigned media URL is invalid')
  }
  if (parsed.protocol !== 'http:' || parsed.hostname !== '127.0.0.1'
      || Number(parsed.port) !== expectedMinioPort) {
    throw new Error('Presigned media URL does not use the expected acceptance loopback port')
  }
  if (!Number.isSafeInteger(responseTtl) || responseTtl <= 0 || responseTtl > 300) {
    throw new Error('Presigned media response TTL must be a positive integer not exceeding five minutes')
  }
  const expiryValues = [...parsed.searchParams]
    .filter(([name]) => name.toLowerCase() === 'x-amz-expires')
    .map(([, value]) => value)
  if (expiryValues.length !== 1 || !/^[1-9][0-9]*$/.test(expiryValues[0])) {
    throw new Error('Presigned URL TTL is missing or invalid')
  }
  const signedTtl = Number(expiryValues[0])
  if (!Number.isSafeInteger(signedTtl) || signedTtl > 300 || signedTtl !== responseTtl) {
    throw new Error('Presigned URL TTL must match the bounded response TTL')
  }
  return parsed
}

export function validateMediaFetchResults({ anonymousStatus, signedStatus, signedByteLength }) {
  if (anonymousStatus !== 403) {
    throw new Error('Private acceptance media allowed anonymous access')
  }
  if (signedStatus !== 200 || !Number.isSafeInteger(signedByteLength) || signedByteLength < 1) {
    throw new Error('Signed acceptance media fetch failed')
  }
}

export function validateEmptyBusinessBaseline(counts) {
  validateBusinessCounts(counts)
  if (counts.totalUsers !== 1 || counts.activeAdmins !== 1 || counts.nonAdminUsers !== 0
      || counts.cityCatalog < 1
      || businessRows(counts) !== 0) {
    throw new Error('Acceptance database is not an empty P0 business baseline')
  }
}

export function validateSyntheticMediaTransition(before, after) {
  validateBusinessCounts(before)
  validateBusinessCounts(after)
  for (const key of BUSINESS_COUNT_KEYS) {
    const expected = key === 'mediaAssets' ? before[key] + 1 : before[key]
    if (after[key] !== expected) {
      throw new Error('Synthetic media transition changed an unexpected P0 business count')
    }
  }
}

function validateBusinessCounts(counts) {
  const keys = Object.keys(counts ?? {}).sort()
  if (JSON.stringify(keys) !== JSON.stringify([...BUSINESS_COUNT_KEYS].sort())
      || BUSINESS_COUNT_KEYS.some((key) => !Number.isSafeInteger(counts[key]) || counts[key] < 0)) {
    throw new Error('P0 business count schema is invalid')
  }
}

function businessRows(counts) {
  return counts.userContacts + counts.foodMapProfiles + counts.foodMapProfileTags + counts.mediaAssets
    + counts.inviteCodes + counts.adminAuditLogs + counts.contactViewLogs
    + counts.memberActivityEvents
}
