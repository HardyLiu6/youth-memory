import { describe, expect, it } from 'vitest'
import { isOffsetDateTime, parseOffsetDateTimeMillis } from './offset-date-time'

describe('OffsetDateTime contract', () => {
  it.each([
    '0001-01-01T00:00:00Z',
    '2027-01-01T00:00Z',
    '2027-01-01T00:00:00+01',
    '2027-01-01T00:00:00+01:30:15',
    '2027-01-01T00:00:00+18:00:00',
    '2028-02-29T23:59:59.123456789-18:00',
    '9999-12-31T23:59:59Z',
  ])('accepts a valid four-digit-year Java OffsetDateTime: %s', (value) => {
    expect(isOffsetDateTime(value)).toBe(true)
    expect(parseOffsetDateTimeMillis(value)).not.toBeNull()
  })

  it.each([
    '0000-01-01T00:00:00Z',
    '+10000-01-01T00:00:00Z',
    '2027-02-29T00:00:00Z',
    '2027-04-31T00:00:00Z',
    '2027-01-01T24:00:00Z',
    '2027-01-01T23:60:00Z',
    '2027-01-01T23:59:60Z',
    '2027-01-01T00:00:00+18:00:01',
    '2027-01-01T00:00:00+08:60',
  ])('rejects malformed or out-of-contract values: %s', (value) => {
    expect(isOffsetDateTime(value)).toBe(false)
    expect(parseOffsetDateTimeMillis(value)).toBeNull()
  })

  it('applies the offset when calculating the instant', () => {
    expect(parseOffsetDateTimeMillis('2027-01-01T01:30:15+01:30:15'))
      .toBe(Date.parse('2027-01-01T00:00:00Z'))
  })
})
