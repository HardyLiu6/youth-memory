declare module 'node:fs/promises' {
  export function readFile(path: URL): Promise<Buffer>
}

declare class Buffer extends Uint8Array {
  static alloc(size: number): Buffer
  static concat(buffers: readonly Uint8Array[]): Buffer
  static from(value: string | Uint8Array | readonly number[], encoding?: string): Buffer
  includes(searchElement: number, fromIndex?: number): boolean
  includes(value: Uint8Array): boolean
  write(value: string, offset?: number, encoding?: string): number
  writeUInt16BE(value: number, offset: number): number
  writeUInt32BE(value: number, offset: number): number
}
