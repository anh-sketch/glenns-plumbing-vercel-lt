#!/usr/bin/env node
/**
 * generate-icons.mjs — deterministic, idempotent brand-icon generator.
 *
 *   npm run icons          (from frontend/)
 *
 * Inputs (committed, hand-authored, the single source of truth):
 *   public/brand/mark-full.svg    512 viewBox, shield + G monogram
 *   public/brand/mark-small.svg   16 viewBox, shield silhouette only
 *
 * Everything under OUTPUTS is generated. Do not hand-edit those files; edit a
 * master and re-run. This is a Vite app, so there is no framework file
 * convention — the icons are plain static assets in public/ and the <link>
 * tags live in index.html.
 *
 * ── Why two masters ────────────────────────────────────────────────────────
 * At 16px the G has roughly 7px to live in. It collapses into a dark donut
 * and simultaneously eats the shield's white mass, so both readings are lost.
 * The bare silhouette stays clean and still reads as a badge. The G is legible
 * from 32px up, which is where SMALL_MAX puts the boundary.
 *
 * icon.png is 192 but uses the small master anyway: it is the raster Google is
 * most likely to fetch and shrink to 16px itself, and a 192px monogram
 * resampled to 16px is muddier than a native silhouette. Both paths were
 * rendered and compared.
 *
 * ── Why sharp is a devDependency here ──────────────────────────────────────
 * Unlike the Next.js properties in this portfolio, nothing in a Vite app pulls
 * in an SVG rasterizer — `require.resolve('sharp')` fails from both the repo
 * root and frontend/. sharp is build-time only and never enters the bundle.
 *
 * ── Why the ICO is written by hand ─────────────────────────────────────────
 * A modern ICO may embed PNG payloads directly, so the container is a 6-byte
 * ICONDIR, one 16-byte ICONDIRENTRY per size, and the PNGs concatenated. No
 * dependency needed. The layout was validated against the ICO this repo
 * already shipped.
 */

import { readFile, writeFile, mkdir } from 'node:fs/promises'
import { existsSync } from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import sharp from 'sharp'

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..')
const p = (...s) => path.join(ROOT, ...s)

/** Sizes at or below this drop the monogram and keep the silhouette. */
const SMALL_MAX = 16

const ICO_SIZES = [16, 32, 48, 64, 128, 256]

/** --color-navy in src/index.css. The icon field colour. */
const FIELD = '#1E3A5F'

/** Android only guarantees a centred circle of this radius on an adaptive icon. */
const MASKABLE_SAFE_RADIUS = 0.4

/**
 * Extra inset for the Android maskable icon.
 *
 * The shield is tall and reaches 43.8% of the edge at full size, so an
 * adaptive-icon crop would clip its point and shoulders. Scaling the master to
 * 88% and padding with the field colour brings it inside the 40% guarantee
 * while the navy still runs to the edge, so no crop shape reveals a seam.
 */
const MASKABLE_SCALE = 0.88

const MASTERS = {
  full: p('public/brand/mark-full.svg'),
  small: p('public/brand/mark-small.svg'),
}

/** [outputPath, pixelSize, forcedVariant?] */
const OUTPUTS = [
  // Google-facing raster: 192 = 48x4, satisfying the multiple-of-48 guidance.
  ['public/icon.png', 192, 'small'],
  // Legacy explicit-size favicons already referenced by index.html.
  ['public/favicon-16x16.png', 16],
  ['public/favicon-32x32.png', 32],
  // Home screen and install surfaces — always rendered large.
  ['public/apple-touch-icon.png', 180, 'full'],
  ['public/icon-192.png', 192, 'full'],
  ['public/icon-512.png', 512, 'full'],
  // Android adaptive icon — see MASKABLE_SCALE.
  ['public/icon-maskable-512.png', 512, 'full', MASKABLE_SCALE],
]

const SVG_BASE_DPI = 96

/**
 * Rasterize a master SVG to a square PNG.
 *
 * Density is derived from the master's intrinsic width because the two masters
 * are 512 and 16 units wide. The small master renders at exactly 1x; the full
 * master at 2x then resampled, which cleans up the shield's curves and the
 * monogram's arc.
 */
async function render(masterPath, size, inset = 1) {
  const svg = await readFile(masterPath)
  const intrinsic = (await sharp(svg).metadata()).width
  const supersample = masterPath === MASTERS.small ? 1 : 2
  const drawn = Math.round(size * inset)
  const target = drawn * supersample
  const density = Math.max(1, (SVG_BASE_DPI * target) / intrinsic)

  let pipe = sharp(svg, { density }).resize(target, target, { fit: 'fill' })
  if (supersample > 1) {
    pipe = sharp(await pipe.png().toBuffer()).resize(drawn, drawn, { kernel: 'lanczos3' })
  }

  if (inset < 1) {
    const pad = size - drawn
    pipe = sharp(await pipe.png().toBuffer()).extend({
      top: Math.floor(pad / 2),
      bottom: Math.ceil(pad / 2),
      left: Math.floor(pad / 2),
      right: Math.ceil(pad / 2),
      background: FIELD,
    })
  }
  return pipe.png({ compressionLevel: 9, palette: false }).toBuffer()
}

const variantFor = (size, forced) => forced ?? (size <= SMALL_MAX ? 'small' : 'full')

/**
 * Build an ICO container from PNG buffers.
 *
 * ICONDIR      : u16 reserved(0), u16 type(1), u16 count
 * ICONDIRENTRY : u8 width, u8 height (0 means 256), u8 colours(0),
 *                u8 reserved(0), u16 planes(1), u16 bitCount(32),
 *                u32 bytesInRes, u32 imageOffset
 * then the payloads in entry order.
 */
function writeIco(entries) {
  const HEADER = 6
  const ENTRY = 16
  const dir = Buffer.alloc(HEADER + ENTRY * entries.length)
  dir.writeUInt16LE(0, 0)
  dir.writeUInt16LE(1, 2)
  dir.writeUInt16LE(entries.length, 4)

  let offset = HEADER + ENTRY * entries.length
  entries.forEach(({ size, buf }, i) => {
    const o = HEADER + i * ENTRY
    dir.writeUInt8(size >= 256 ? 0 : size, o)
    dir.writeUInt8(size >= 256 ? 0 : size, o + 1)
    dir.writeUInt8(0, o + 2)
    dir.writeUInt8(0, o + 3)
    dir.writeUInt16LE(1, o + 4)
    dir.writeUInt16LE(32, o + 6)
    dir.writeUInt32LE(buf.length, o + 8)
    dir.writeUInt32LE(offset, o + 12)
    offset += buf.length
  })

  return Buffer.concat([dir, ...entries.map((e) => e.buf)])
}

/**
 * How far the mark reaches from centre, as a fraction of the edge. Backs the
 * manifest's `maskable` declaration with a measurement instead of a hope.
 */
async function maskableSafeZone(buf) {
  const { data, info } = await sharp(buf).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
  const { width: W, height: H, channels: C } = info
  const field = [0x1e, 0x3a, 0x5f]
  let max = 0
  for (let y = 0; y < H; y++) {
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * C
      const d =
        Math.abs(data[i] - field[0]) +
        Math.abs(data[i + 1] - field[1]) +
        Math.abs(data[i + 2] - field[2])
      if (d > 60) {
        const r = Math.hypot(x - W / 2 + 0.5, y - H / 2 + 0.5)
        if (r > max) max = r
      }
    }
  }
  return max / W
}

/**
 * Contact sheet — the one thing nobody asked for.
 *
 * The icons this replaces were wrong for over a year because nobody looked at
 * them at 16px; checking meant extracting an ICO entry by hand. This commits
 * the answer, so the next person to touch a master sees in the diff exactly
 * what they did to the tab icon. Two rows, because a mark that dies on dark
 * browser chrome dies quietly.
 */
async function contactSheet(samples) {
  const CELL = 112
  const GAP = 12
  const PAD = 16
  const width = PAD * 2 + samples.length * CELL + (samples.length - 1) * GAP
  const height = PAD * 2 + CELL * 2 + GAP
  const split = PAD + CELL + GAP / 2

  const tiles = []
  for (const [i, s] of samples.entries()) {
    const left = PAD + i * (CELL + GAP)
    const up = await sharp(s.buf).resize(CELL, CELL, { kernel: 'nearest' }).png().toBuffer()
    tiles.push({ input: up, left, top: PAD })
    tiles.push({ input: up, left, top: PAD + CELL + GAP })
  }

  const bg = await sharp({ create: { width, height, channels: 4, background: '#FFFFFF' } })
    .composite([
      {
        input: { create: { width, height: height - split, channels: 4, background: '#0C1621' } },
        left: 0,
        top: split,
      },
    ])
    .png()
    .toBuffer()

  return sharp(bg).composite(tiles).png().toBuffer()
}

async function main() {
  for (const [name, file] of Object.entries(MASTERS)) {
    if (!existsSync(file)) {
      console.error(`  missing master (${name}): ${path.relative(ROOT, file)}`)
      process.exit(1)
    }
  }

  const written = []

  const icoEntries = []
  for (const size of ICO_SIZES) {
    icoEntries.push({ size, buf: await render(MASTERS[variantFor(size)], size) })
  }
  const ico = writeIco(icoEntries)
  await writeFile(p('public/favicon.ico'), ico)
  written.push([
    'public/favicon.ico',
    ico.length,
    icoEntries.map((e) => `${e.size}(${variantFor(e.size)})`).join(' '),
  ])

  const smallSvg = await readFile(MASTERS.small)
  await writeFile(p('public/icon.svg'), smallSvg)
  written.push(['public/icon.svg', smallSvg.length, 'vector, silhouette'])

  const rasters = []
  for (const [rel, size, forced, inset = 1] of OUTPUTS) {
    const variant = variantFor(size, forced)
    const buf = await render(MASTERS[variant], size, inset)
    await mkdir(path.dirname(p(rel)), { recursive: true })
    await writeFile(p(rel), buf)
    rasters.push([rel, buf])
    written.push([rel, buf.length, `${size}x${size} ${inset < 1 ? `${variant}, maskable inset` : variant}`])
  }

  const byPath = new Map(rasters)
  const sheet = await contactSheet([
    ...icoEntries.filter((e) => [16, 32, 48].includes(e.size)),
    { size: 192, buf: byPath.get('public/icon.png') },
    { size: 256, buf: icoEntries.find((e) => e.size === 256).buf },
  ])
  await mkdir(p('../docs'), { recursive: true })
  await writeFile(p('../docs/icon-contact-sheet.png'), sheet)
  written.push(['../docs/icon-contact-sheet.png', sheet.length, 'shipped 16/32/48/192/256, light + dark'])

  const w = Math.max(...written.map(([f]) => f.length))
  console.log('\n  generated:\n')
  for (const [file, bytes, note] of written) {
    console.log(`    ${file.padEnd(w)}  ${String(bytes).padStart(7)} B   ${note}`)
  }

  const reach = await maskableSafeZone(byPath.get('public/icon-maskable-512.png'))
  const ok = reach <= MASKABLE_SAFE_RADIUS
  console.log(
    `\n  maskable safe zone: icon-maskable-512 reaches ${(reach * 100).toFixed(1)}% of edge, ` +
      `Android guarantees ${(MASKABLE_SAFE_RADIUS * 100).toFixed(0)}% — ${ok ? 'PASS' : 'FAIL, lower MASKABLE_SCALE'}`,
  )
  console.log('')
  if (!ok) process.exitCode = 1
}

main().catch((err) => {
  console.error(err)
  process.exit(1)
})
