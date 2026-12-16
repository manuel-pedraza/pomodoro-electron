// Draws the tomato icon in code: used for the tray at runtime and by scripts/make-icon.ts
// to generate build/icon.png. No image assets to keep in sync, no native image deps.

import { deflateSync } from 'node:zlib'

type RGBA = [number, number, number, number]

/** RGBA pixels of a tomato on a transparent background, antialiased by 4x4 supersampling. */
export function drawTomato(size: number, body: RGBA = [235, 82, 64, 255]): Buffer {
  const px = Buffer.alloc(size * size * 4)
  const leaf: RGBA = [76, 175, 80, 255]
  const S = 4
  const cx = size / 2
  const cy = size * 0.55
  const r = size * 0.4

  const inBody = (x: number, y: number): boolean => {
    const dx = (x - cx) / (r * 1.08)
    const dy = (y - cy) / r
    return dx * dx + dy * dy <= 1
  }
  const inLeaf = (x: number, y: number): boolean => {
    const top = cy - r
    // three small petals + a stem around the top of the body
    const petals = [
      [cx - size * 0.12, top + size * 0.04],
      [cx + size * 0.12, top + size * 0.04],
      [cx, top + size * 0.07]
    ]
    for (const [px0, py0] of petals) {
      const dx = (x - px0!) / (size * 0.11)
      const dy = (y - py0!) / (size * 0.05)
      if (dx * dx + dy * dy <= 1) return true
    }
    return Math.abs(x - cx) <= size * 0.035 && y >= top - size * 0.08 && y <= top + size * 0.04
  }

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let lc = 0
      let bc = 0
      for (let sy = 0; sy < S; sy++) {
        for (let sx = 0; sx < S; sx++) {
          const fx = x + (sx + 0.5) / S
          const fy = y + (sy + 0.5) / S
          if (inLeaf(fx, fy)) lc++
          else if (inBody(fx, fy)) bc++
        }
      }
      const total = S * S
      const cov = (lc + bc) / total
      if (cov === 0) continue
      const c = lc >= bc ? leaf : body
      const i = (y * size + x) * 4
      px[i] = c[0]
      px[i + 1] = c[1]
      px[i + 2] = c[2]
      px[i + 3] = Math.round(c[3] * cov)
    }
  }
  return px
}

const CRC_TABLE = (() => {
  const t = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    t[n] = c >>> 0
  }
  return t
})()

function crc32(buf: Buffer): number {
  let c = 0xffffffff
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff]! ^ (c >>> 8)
  return (c ^ 0xffffffff) >>> 0
}

function chunk(type: string, data: Buffer): Buffer {
  const len = Buffer.alloc(4)
  len.writeUInt32BE(data.length)
  const td = Buffer.concat([Buffer.from(type, 'ascii'), data])
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(crc32(td))
  return Buffer.concat([len, td, crc])
}

/** Minimal PNG encoder for 8-bit RGBA. */
export function encodePng(rgba: Buffer, size: number): Buffer {
  const ihdr = Buffer.alloc(13)
  ihdr.writeUInt32BE(size, 0)
  ihdr.writeUInt32BE(size, 4)
  ihdr[8] = 8 // bit depth
  ihdr[9] = 6 // colour type RGBA
  const raw = Buffer.alloc((size * 4 + 1) * size)
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0 // filter: none
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4)
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', Buffer.alloc(0))
  ])
}

export function tomatoPng(size: number, body?: RGBA): Buffer {
  return encodePng(drawTomato(size, body), size)
}
