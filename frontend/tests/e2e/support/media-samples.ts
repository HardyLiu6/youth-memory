import { readFile } from 'node:fs/promises'

export interface UploadSample {
  name: string
  mimeType: string
  buffer: Buffer
}

const JPEG_PATH = new URL('../../../src/static/images/hero-bg.jpg', import.meta.url)
const PNG_PATH = new URL('../../../src/static/logo.png', import.meta.url)

export async function gpsExifJpeg(): Promise<UploadSample> {
  const source = await readFile(JPEG_PATH)
  const tiff = Buffer.alloc(44)
  tiff.write('MM', 0, 'ascii')
  tiff.writeUInt16BE(0x2a, 2)
  tiff.writeUInt32BE(8, 4)
  tiff.writeUInt16BE(1, 8)
  tiff.writeUInt16BE(0x8825, 10)
  tiff.writeUInt16BE(4, 12)
  tiff.writeUInt32BE(1, 14)
  tiff.writeUInt32BE(26, 18)
  tiff.writeUInt32BE(0, 22)
  tiff.writeUInt16BE(1, 26)
  tiff.writeUInt16BE(0, 28)
  tiff.writeUInt16BE(1, 30)
  tiff.writeUInt32BE(4, 32)
  tiff.set([2, 3, 0, 0], 36)
  tiff.writeUInt32BE(0, 40)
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
  const bytes = Buffer.from(buffer)
  return bytes.includes(Buffer.from('Exif\0\0', 'binary')) && bytes.includes(Buffer.from([0x88, 0x25]))
}
