import { readFile } from 'node:fs/promises'

export interface UploadSample {
  name: string
  mimeType: string
  buffer: Buffer
}

export interface ExifGpsCoordinates {
  latitude: number
  longitude: number
}

const JPEG_PATH = new URL('../../../src/static/images/hero-bg.jpg', import.meta.url)
const PNG_PATH = new URL('../../../src/static/logo.png', import.meta.url)

export async function gpsExifJpeg(): Promise<UploadSample> {
  const source = await readFile(JPEG_PATH)
  const tiff = Buffer.alloc(140)
  tiff.write('MM', 0, 'ascii')
  tiff.writeUInt16BE(0x2a, 2)
  tiff.writeUInt32BE(8, 4)
  tiff.writeUInt16BE(1, 8)
  tiff.writeUInt16BE(0x8825, 10)
  tiff.writeUInt16BE(4, 12)
  tiff.writeUInt32BE(1, 14)
  tiff.writeUInt32BE(26, 18)
  tiff.writeUInt32BE(0, 22)
  tiff.writeUInt16BE(5, 26)
  // GPSVersionID = 2.3.0.0
  tiff.writeUInt16BE(0, 28)
  tiff.writeUInt16BE(1, 30)
  tiff.writeUInt32BE(4, 32)
  tiff.set([2, 3, 0, 0], 36)
  // GPSLatitudeRef = N
  tiff.writeUInt16BE(1, 40)
  tiff.writeUInt16BE(2, 42)
  tiff.writeUInt32BE(2, 44)
  tiff.set([0x4e, 0, 0, 0], 48)
  // GPSLatitude = 31°13'49.44" = 31.2304
  tiff.writeUInt16BE(2, 52)
  tiff.writeUInt16BE(5, 54)
  tiff.writeUInt32BE(3, 56)
  tiff.writeUInt32BE(92, 60)
  // GPSLongitudeRef = E
  tiff.writeUInt16BE(3, 64)
  tiff.writeUInt16BE(2, 66)
  tiff.writeUInt32BE(2, 68)
  tiff.set([0x45, 0, 0, 0], 72)
  // GPSLongitude = 121°28'25.32" = 121.4737
  tiff.writeUInt16BE(4, 76)
  tiff.writeUInt16BE(5, 78)
  tiff.writeUInt32BE(3, 80)
  tiff.writeUInt32BE(116, 84)
  tiff.writeUInt32BE(0, 88)
  ;[[31, 1], [13, 1], [4944, 100]].forEach(([numerator, denominator], index) => {
    tiff.writeUInt32BE(numerator, 92 + index * 8)
    tiff.writeUInt32BE(denominator, 96 + index * 8)
  })
  ;[[121, 1], [28, 1], [2532, 100]].forEach(([numerator, denominator], index) => {
    tiff.writeUInt32BE(numerator, 116 + index * 8)
    tiff.writeUInt32BE(denominator, 120 + index * 8)
  })
  const payload = Buffer.concat([Buffer.from('Exif\0\0', 'binary'), tiff])
  const marker = Buffer.alloc(4)
  marker.writeUInt16BE(0xffe1, 0)
  marker.writeUInt16BE(payload.length + 2, 2)
  const buffer = Buffer.concat([source.subarray(0, 2), marker, payload, source.subarray(2)])
  if (!containsExifGps(buffer)) throw new Error('GPS EXIF 测试样本构造失败')
  return { name: 'avatar-location.jpg', mimeType: 'image/jpeg', buffer }
}

export async function pngAvatar(): Promise<UploadSample> {
  return { name: 'avatar-replacement.png', mimeType: 'image/png', buffer: await readFile(PNG_PATH) }
}

export async function rejectedSamples(): Promise<UploadSample[]> {
  const png = await readFile(PNG_PATH)
  const jpeg = await readFile(JPEG_PATH)
  return [
    { name: 'declared-wrong.png', mimeType: 'image/jpeg', buffer: png },
    { name: 'extension-wrong.jpg', mimeType: 'image/png', buffer: png },
    { name: 'invalid.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('not-an-image') },
    {
      name: 'unsupported.gif',
      mimeType: 'image/gif',
      buffer: Buffer.from('R0lGODlhAQABAIAAAAAAAP///ywAAAAAAQABAAACAUwAOw==', 'base64'),
    },
    {
      name: 'oversized.jpg',
      mimeType: 'image/jpeg',
      buffer: Buffer.concat([jpeg, Buffer.alloc(2 * 1024 * 1024 + 1 - jpeg.length)]),
    },
  ]
}

export function containsExifGps(buffer: Uint8Array): boolean {
  return parseExifGps(buffer) !== null
}

/** 严格解析 JPEG APP1 中的 TIFF GPS IFD；任一类型、计数、偏移或分母非法均视为无有效坐标。 */
export function parseExifGps(bytes: Uint8Array): ExifGpsCoordinates | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return null
  const u16be = (offset: number) => (bytes[offset] << 8) | bytes[offset + 1]
  let offset = 2
  while (offset + 4 <= bytes.length && bytes[offset] === 0xff) {
    const marker = bytes[offset + 1]
    if (marker === 0xda || marker === 0xd9) break
    const length = u16be(offset + 2)
    if (length < 2 || offset + 2 + length > bytes.length) return null
    if (marker === 0xe1 && length >= 8
      && String.fromCharCode(...bytes.subarray(offset + 4, offset + 10)) === 'Exif\0\0') {
      const tiffStart = offset + 10
      const segmentEnd = offset + 2 + length
      const tiffLength = segmentEnd - tiffStart
      const little = bytes[tiffStart] === 0x49 && bytes[tiffStart + 1] === 0x49
      const big = bytes[tiffStart] === 0x4d && bytes[tiffStart + 1] === 0x4d
      if (!little && !big) return null
      const u16 = (relative: number) => {
        const absolute = tiffStart + relative
        if (absolute < tiffStart || absolute + 2 > segmentEnd) throw new RangeError()
        return little
          ? bytes[absolute] | (bytes[absolute + 1] << 8)
          : (bytes[absolute] << 8) | bytes[absolute + 1]
      }
      const u32 = (relative: number) => {
        const absolute = tiffStart + relative
        if (absolute < tiffStart || absolute + 4 > segmentEnd) throw new RangeError()
        if (little) {
          return (bytes[absolute] | (bytes[absolute + 1] << 8)
            | (bytes[absolute + 2] << 16) | (bytes[absolute + 3] << 24)) >>> 0
        }
        return ((bytes[absolute] << 24) | (bytes[absolute + 1] << 16)
          | (bytes[absolute + 2] << 8) | bytes[absolute + 3]) >>> 0
      }
      const entries = (ifdOffset: number) => {
        const count = u16(ifdOffset)
        if (count > 64 || ifdOffset + 2 + count * 12 + 4 > tiffLength) throw new RangeError()
        return Array.from({ length: count }, (_, index) => ifdOffset + 2 + index * 12)
      }
      try {
        if (u16(2) !== 0x2a) return null
        const gpsPointerEntry = entries(u32(4)).find(entry => u16(entry) === 0x8825)
        if (gpsPointerEntry === undefined || u16(gpsPointerEntry + 2) !== 4 || u32(gpsPointerEntry + 4) !== 1) return null
        const gpsEntries = entries(u32(gpsPointerEntry + 8))
        const byTag = (tag: number) => gpsEntries.find(entry => u16(entry) === tag)
        const ref = (tag: number) => {
          const entry = byTag(tag)
          if (entry === undefined || u16(entry + 2) !== 2 || u32(entry + 4) !== 2) return null
          return String.fromCharCode(bytes[tiffStart + entry + 8])
        }
        const dms = (tag: number) => {
          const entry = byTag(tag)
          if (entry === undefined || u16(entry + 2) !== 5 || u32(entry + 4) !== 3) return null
          const dataOffset = u32(entry + 8)
          if (dataOffset + 24 > tiffLength) return null
          const values = [0, 1, 2].map((index) => {
            const numerator = u32(dataOffset + index * 8)
            const denominator = u32(dataOffset + index * 8 + 4)
            return denominator === 0 ? Number.NaN : numerator / denominator
          })
          if (!values.every(Number.isFinite) || values[0] > 180 || values[1] >= 60 || values[2] >= 60) return null
          return values[0] + values[1] / 60 + values[2] / 3600
        }
        const latitudeRef = ref(1)
        const longitudeRef = ref(3)
        const latitude = dms(2)
        const longitude = dms(4)
        if (!latitudeRef || !longitudeRef || latitude === null || longitude === null
          || !['N', 'S'].includes(latitudeRef) || !['E', 'W'].includes(longitudeRef)
          || latitude > 90 || longitude > 180) return null
        return {
          latitude: latitudeRef === 'S' ? -latitude : latitude,
          longitude: longitudeRef === 'W' ? -longitude : longitude,
        }
      } catch {
        return null
      }
    }
    offset += length + 2
  }
  return null
}
