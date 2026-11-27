// The pictures the journal keeps: one larger than LIMIT is made smaller before it is stored, by sharp (libvips).
import sharp from 'sharp'
import type { OutputInfo } from 'sharp'

export const LIMIT = 1024 * 1024 // bytes; a picture up to this size is kept as it came
const SIDE = 2560 // pixels: the longest side of a picture made smaller
const QUALITIES = [85, 70, 55] // WebP, tried in turn until the picture fits

export interface Picture {
  mimeType: string
  data: Buffer
  width: number | null
  height: number | null
}

// What a picture's header says of its size; nothing when sharp cannot read it.
async function sizeOf(data: Buffer): Promise<{ width: number | null; height: number | null }> {
  try {
    const { width, height } = await sharp(data).metadata()
    return { width, height }
  } catch {
    return { width: null, height: null }
  }
}

/**
 * The picture to store: as it came when it is at most LIMIT bytes; else no wider or taller than SIDE pixels, as WebP,
 * at the first quality that fits (the last one tried if none does). One that sharp cannot read, or that would not be
 * smaller, is kept as it came; `failed` then says why.
 */
export async function shrink(mimeType: string, data: Buffer): Promise<Picture & { failed?: unknown }> {
  if (data.length <= LIMIT) return { mimeType, data, ...(await sizeOf(data)) }
  try {
    const resized = sharp(data).resize({ width: SIDE, height: SIDE, fit: 'inside', withoutEnlargement: true })
    let smaller: { data: Buffer; info: OutputInfo } | undefined
    for (const quality of QUALITIES) {
      smaller = await resized.clone().webp({ quality }).toBuffer({ resolveWithObject: true })
      if (smaller.data.length <= LIMIT) break
    }
    if (smaller === undefined || smaller.data.length >= data.length) return { mimeType, data, ...(await sizeOf(data)) }
    return { mimeType: 'image/webp', data: smaller.data, width: smaller.info.width, height: smaller.info.height }
  } catch (err) {
    return { mimeType, data, ...(await sizeOf(data)), failed: err }
  }
}
