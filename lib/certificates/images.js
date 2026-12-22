"use client"

// Browser-only image preparation for the certificate renderer:
// - downscales large images so every PDF stays small
// - trims transparent margins so logos align by their visible content
// - optional signature extraction: light (paper) pixels become transparent,
//   ink is kept, the result is cropped to the signature.

const cache = new Map()

async function loadBitmap(src) {
  if (src instanceof Blob) return createImageBitmap(src)
  const res = await fetch(src, { mode: "cors" })
  if (!res.ok) throw new Error(`Could not load image (${res.status})`)
  return createImageBitmap(await res.blob())
}

function cropToContent(ctx, w, h) {
  const { data } = ctx.getImageData(0, 0, w, h)
  let minX = w, minY = h, maxX = -1, maxY = -1
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      if (data[(y * w + x) * 4 + 3] > 12) {
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
    }
  }
  if (maxX < 0) return { x: 0, y: 0, w, h }
  const pad = 2
  minX = Math.max(0, minX - pad)
  minY = Math.max(0, minY - pad)
  maxX = Math.min(w - 1, maxX + pad)
  maxY = Math.min(h - 1, maxY + pad)
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 }
}

// threshold: 0-255. Pixels lighter than it are removed; a soft band below it
// fades out so strokes keep anti-aliased edges.
function extractInk(ctx, w, h, threshold) {
  const img = ctx.getImageData(0, 0, w, h)
  const d = img.data
  const soft = 40
  for (let i = 0; i < d.length; i += 4) {
    const lum = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2]
    let a
    if (lum >= threshold) a = 0
    else if (lum <= threshold - soft) a = 1
    else a = (threshold - lum) / soft
    d[i + 3] = Math.round(d[i + 3] * a)
  }
  ctx.putImageData(img, 0, 0)
}

function canvasToPngBytes(canvas) {
  return new Promise((resolve, reject) =>
    canvas.toBlob(async (blob) => {
      if (!blob) return reject(new Error("Image encoding failed"))
      resolve(new Uint8Array(await blob.arrayBuffer()))
    }, "image/png")
  )
}

/**
 * @param {string|Blob} src URL or Blob
 * @param {{maxSize?: number, extract?: boolean, threshold?: number, trim?: boolean}} opts
 * @returns {Promise<{bytes: Uint8Array, width: number, height: number, dataUrl?: string}>}
 */
export async function prepareImage(src, { maxSize = 700, extract = false, threshold = 200, trim = true } = {}) {
  const key = typeof src === "string" ? `${src}|${maxSize}|${extract}|${threshold}|${trim}` : null
  if (key && cache.has(key)) return cache.get(key)

  const promise = (async () => {
    const bmp = await loadBitmap(src)
    // Work at a bounded resolution first (extraction on huge photos is slow).
    const work = Math.min(1, 1600 / Math.max(bmp.width, bmp.height))
    let w = Math.max(1, Math.round(bmp.width * work))
    let h = Math.max(1, Math.round(bmp.height * work))
    const c1 = document.createElement("canvas")
    c1.width = w
    c1.height = h
    const ctx1 = c1.getContext("2d", { willReadFrequently: true })
    ctx1.drawImage(bmp, 0, 0, w, h)
    bmp.close?.()

    if (extract) extractInk(ctx1, w, h, threshold)
    const crop = trim || extract ? cropToContent(ctx1, w, h) : { x: 0, y: 0, w, h }

    const scale = Math.min(1, maxSize / Math.max(crop.w, crop.h))
    const ow = Math.max(1, Math.round(crop.w * scale))
    const oh = Math.max(1, Math.round(crop.h * scale))
    const c2 = document.createElement("canvas")
    c2.width = ow
    c2.height = oh
    const ctx2 = c2.getContext("2d")
    ctx2.imageSmoothingQuality = "high"
    ctx2.drawImage(c1, crop.x, crop.y, crop.w, crop.h, 0, 0, ow, oh)
    const bytes = await canvasToPngBytes(c2)
    return { bytes, width: ow, height: oh }
  })()

  if (key) {
    cache.set(key, promise)
    promise.catch(() => cache.delete(key))
  }
  return promise
}

// Uploaded image -> data URL small enough to keep in template settings.
// The original (not the extracted version) is kept so the threshold can be
// tuned later; extraction runs at render time.
export async function imageFileToDataUrl(file, maxSize = 900) {
  const bmp = await createImageBitmap(file)
  const scale = Math.min(1, maxSize / Math.max(bmp.width, bmp.height))
  const c = document.createElement("canvas")
  c.width = Math.max(1, Math.round(bmp.width * scale))
  c.height = Math.max(1, Math.round(bmp.height * scale))
  const ctx = c.getContext("2d", { willReadFrequently: true })
  ctx.drawImage(bmp, 0, 0, c.width, c.height)
  bmp.close?.()
  const { data } = ctx.getImageData(0, 0, c.width, c.height)
  let hasAlpha = false
  for (let i = 3; i < data.length; i += 4) {
    if (data[i] < 250) {
      hasAlpha = true
      break
    }
  }
  if (hasAlpha) return c.toDataURL("image/png")
  // flatten on white for JPEG
  const flat = document.createElement("canvas")
  flat.width = c.width
  flat.height = c.height
  const fctx = flat.getContext("2d")
  fctx.fillStyle = "#ffffff"
  fctx.fillRect(0, 0, c.width, c.height)
  fctx.drawImage(c, 0, 0)
  return flat.toDataURL("image/jpeg", 0.9)
}

// Object URL of the processed image, for thumbnails in the editor.
export async function preparedImageUrl(src, opts) {
  const { bytes } = await prepareImage(src, opts)
  return URL.createObjectURL(new Blob([bytes], { type: "image/png" }))
}
