#!/usr/bin/env node
/**
 * verify-icons.mjs — assert the brand icon layer against a live deployment.
 *
 *   node scripts/verify-icons.mjs https://glennph.com
 *   node scripts/verify-icons.mjs http://localhost:3000
 *
 * Exits non-zero if any check fails, so it works in CI and as a pre-deploy gate.
 * Redirects are followed, so apex and www are separate invocations — run both.
 *
 * Zero dependencies: the ICO and PNG headers are parsed here directly. That is
 * deliberate — a verifier that needs an install is a verifier nobody runs.
 *
 * Checks
 *   1  /favicon.ico  200, an image content-type, and a body that really parses
 *      as an ICO carrying at least 16x16, 32x32 and 48x48. An HTML body is a
 *      hard failure whatever the status code says: a framework 404 page served
 *      as text/html is exactly the bug this file exists to catch.
 *   2  /icon.png     200, image/png, square, edge >= 192 and a multiple of 48.
 *   3  every <link rel="icon"> href in the homepage head actually resolves to
 *      an image. Fetched, not assumed.
 *   4  no served icon SVG smuggles a raster: zero <image elements, zero data:
 *      URIs, checked on the bytes the server returned rather than on the file
 *      in the repo.
 */

const base = (process.argv[2] || '').replace(/\/+$/, '')
if (!base) {
  console.error('usage: node scripts/verify-icons.mjs <base-url>')
  process.exit(2)
}

const results = []
const record = (check, ok, detail) => results.push({ check, ok, detail })

const IMAGE_ICO = /^image\/(x-icon|vnd\.microsoft\.icon)/i

async function get(url) {
  const res = await fetch(url, { redirect: 'follow', headers: { 'user-agent': 'verify-icons' } })
  const buf = Buffer.from(await res.arrayBuffer())
  return { res, buf, type: res.headers.get('content-type') || '', status: res.status }
}

/** Parse an ICO directory. Returns the entry sizes, or null if it is not an ICO. */
function parseIco(buf) {
  if (buf.length < 6) return null
  if (buf.readUInt16LE(0) !== 0 || buf.readUInt16LE(2) !== 1) return null
  const count = buf.readUInt16LE(4)
  if (count === 0 || buf.length < 6 + count * 16) return null
  const sizes = []
  for (let i = 0; i < count; i++) {
    const o = 6 + i * 16
    const w = buf[o] || 256
    const h = buf[o + 1] || 256
    const bytes = buf.readUInt32LE(o + 8)
    const off = buf.readUInt32LE(o + 12)
    if (off + bytes > buf.length) return null
    sizes.push({ w, h })
  }
  return sizes
}

/** Read width/height from a PNG IHDR. */
function pngSize(buf) {
  if (buf.length < 24) return null
  if (buf.readUInt32BE(0) !== 0x89504e47) return null
  if (buf.toString('ascii', 12, 16) !== 'IHDR') return null
  return { w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) }
}

const looksHtml = (buf, type) =>
  /text\/html/i.test(type) || /^\s*<!doctype html|^\s*<html/i.test(buf.toString('utf8', 0, 200))

// ── 1 ───────────────────────────────────────────────────────────────────────
try {
  const { buf, type, status } = await get(`${base}/favicon.ico`)
  if (looksHtml(buf, type)) {
    record(1, false, `/favicon.ico returned HTML (${status}, ${type}) — no ICO is being served`)
  } else if (status !== 200) {
    record(1, false, `/favicon.ico status ${status}`)
  } else if (!IMAGE_ICO.test(type)) {
    record(1, false, `/favicon.ico content-type ${type || '(none)'}`)
  } else {
    const sizes = parseIco(buf)
    if (!sizes) {
      record(1, false, `/favicon.ico body is not a parseable ICO (${buf.length} B)`)
    } else {
      const have = new Set(sizes.map((s) => `${s.w}x${s.h}`))
      const missing = ['16x16', '32x32', '48x48'].filter((s) => !have.has(s))
      record(
        1,
        missing.length === 0,
        missing.length
          ? `ICO missing ${missing.join(', ')} — has ${[...have].join(' ')}`
          : `${buf.length} B, ${sizes.length} entries: ${[...have].join(' ')}`,
      )
    }
  }
} catch (e) {
  record(1, false, `/favicon.ico ${e.message}`)
}

// ── 2 ───────────────────────────────────────────────────────────────────────
try {
  const { buf, type, status } = await get(`${base}/icon.png`)
  if (looksHtml(buf, type)) {
    record(2, false, `/icon.png returned HTML (${status}) — not a PNG`)
  } else if (status !== 200) {
    record(2, false, `/icon.png status ${status}`)
  } else if (!/^image\/png/i.test(type)) {
    record(2, false, `/icon.png content-type ${type || '(none)'}`)
  } else {
    const d = pngSize(buf)
    if (!d) record(2, false, '/icon.png body is not a valid PNG')
    else if (d.w !== d.h) record(2, false, `/icon.png not square: ${d.w}x${d.h}`)
    else if (d.w < 192) record(2, false, `/icon.png edge ${d.w} < 192`)
    else if (d.w % 48 !== 0) record(2, false, `/icon.png edge ${d.w} is not a multiple of 48`)
    else record(2, true, `${d.w}x${d.h}, ${buf.length} B`)
  }
} catch (e) {
  record(2, false, `/icon.png ${e.message}`)
}

// ── 3 + 4 ───────────────────────────────────────────────────────────────────
try {
  const { buf, status } = await get(`${base}/`)
  const html = buf.toString('utf8')
  if (status !== 200) throw new Error(`homepage status ${status}`)

  const links = [...html.matchAll(/<link\b[^>]*>/gi)]
    .map((m) => m[0])
    .filter((tag) => /\brel\s*=\s*["']?icon["']?/i.test(tag))
    .map((tag) => tag.match(/\bhref\s*=\s*["']([^"']+)["']/i)?.[1])
    .filter(Boolean)

  if (!links.length) {
    record(3, false, 'homepage head declares no <link rel="icon">')
    record(4, true, 'no icon SVG served (nothing to check)')
  } else {
    const fetched = []
    for (const href of links) {
      const url = new URL(href, `${base}/`).toString()
      const r = await get(url)
      fetched.push({ href, ...r })
    }
    const bad = fetched.filter((f) => f.status !== 200 || !/^image\//i.test(f.type))
    record(
      3,
      bad.length === 0,
      bad.length
        ? bad.map((b) => `${b.href} -> ${b.status} ${b.type || '(none)'}`).join('; ')
        : `${fetched.length} icon link(s), all 200 + image/*: ${fetched
            .map((f) => `${f.href.split('?')[0]} ${f.type.split(';')[0]}`)
            .join(', ')}`,
    )

    // Linked SVGs, plus a direct probe of the conventional /icon.svg path.
    // The probe matters: a framework may serve an icon SVG without linking it
    // (Next resolves a single icon.* per segment), and an unlinked URL is
    // exactly where a stale raster-in-an-envelope survives a "fix" unnoticed.
    const svgs = fetched.filter((f) => /svg/i.test(f.type))
    for (const path of ['/icon.svg']) {
      if (svgs.some((s) => new URL(s.href, `${base}/`).pathname === path)) continue
      try {
        const probe = await get(`${base}${path}`)
        if (probe.status === 200 && /svg/i.test(probe.type)) svgs.push({ href: path, ...probe })
      } catch {
        /* absent is fine — nothing to assert */
      }
    }

    if (!svgs.length) {
      record(4, true, 'no icon SVG served (nothing to check)')
    } else {
      const offenders = svgs
        .map((s) => {
          const body = s.buf.toString('utf8')
          const imgs = (body.match(/<image[\s/>]/gi) || []).length
          const uris = (body.match(/data:/gi) || []).length
          return { href: s.href, imgs, uris }
        })
        .filter((o) => o.imgs || o.uris)
      record(
        4,
        offenders.length === 0,
        offenders.length
          ? offenders.map((o) => `${o.href}: ${o.imgs} <image, ${o.uris} data URI`).join('; ')
          : `${svgs.length} SVG(s) served, zero embedded rasters`,
      )
    }
  }
} catch (e) {
  record(3, false, e.message)
  record(4, false, 'not evaluated — homepage fetch failed')
}

// ── report ──────────────────────────────────────────────────────────────────
const LABEL = {
  1: 'favicon.ico is a real multi-size ICO',
  2: 'icon.png is square, >=192, multiple of 48',
  3: 'every declared icon href resolves to an image',
  4: 'served icon SVGs embed no raster',
}
results.sort((a, b) => a.check - b.check)
const wl = Math.max(...results.map((r) => LABEL[r.check].length))

console.log(`\n  ${base}\n`)
for (const r of results) {
  console.log(`  ${r.ok ? 'PASS' : 'FAIL'}  ${LABEL[r.check].padEnd(wl)}  ${r.detail}`)
}
const failed = results.filter((r) => !r.ok).length
console.log(`\n  ${results.length - failed}/${results.length} passed\n`)
process.exit(failed ? 1 : 0)
