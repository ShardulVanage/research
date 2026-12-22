// Renders a speaker / committee certificate to PDF bytes with pdf-lib.
// Runs in the browser and in Node: every image arrives as PNG bytes in `assets`.
import { PDFDocument, StandardFonts, rgb } from "pdf-lib"
import { DEFAULT_SETTINGS, VERIFY_BASE_URL } from "./constants"
import { bodyTemplateFor, certificateVariables, fillTemplate } from "./format"

const W = 841.89 // A4 landscape, points
const H = 595.28
const FRAME = 20 // frame inset
const CONTENT_X = 64 // left/right content margin

function hexToRgb(hex, fallback = "#000000") {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || "").trim()) || /^#?([0-9a-f]{6})$/i.exec(fallback)
  const n = parseInt(m[1], 16)
  return rgb(((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255)
}

// Standard PDF fonts only cover WinAnsi; replace what they cannot encode.
function makeSanitizer() {
  const cache = new Map()
  const ok = (font, ch) => {
    const key = font.name + ch
    if (!cache.has(key)) {
      try {
        font.encodeText(ch)
        cache.set(key, true)
      } catch {
        cache.set(key, false)
      }
    }
    return cache.get(key)
  }
  return (font, text) =>
    Array.from(String(text ?? ""))
      .map((ch) => {
        if (ch === "\n" || ch === "\t") return " "
        if (ok(font, ch)) return ch
        const plain = ch.normalize("NFKD").replace(/[̀-ͯ]/g, "")
        return plain && Array.from(plain).every((c) => ok(font, c)) ? plain : "?"
      })
      .join("")
}

// y measured from the top of the page -> pdf-lib's bottom-left origin
const Y = (top) => H - top

function roundedRectPath(x, y, w, h, r) {
  return `M ${x + r} ${y} H ${x + w - r} Q ${x + w} ${y} ${x + w} ${y + r} V ${y + h - r} Q ${x + w} ${y + h} ${x + w - r} ${y + h} H ${x + r} Q ${x} ${y + h} ${x} ${y + h - r} V ${y + r} Q ${x} ${y} ${x + r} ${y} Z`
}

function fitBox(img, maxW, maxH) {
  const s = Math.min(maxW / img.width, maxH / img.height)
  return { w: img.width * s, h: img.height * s }
}

function trackedWidth(font, text, size, tracking) {
  return font.widthOfTextAtSize(text, size) + tracking * Math.max(0, text.length - 1)
}

function drawTracked(page, text, { font, size, tracking = 0, centerX, top, color }) {
  const total = trackedWidth(font, text, size, tracking)
  let x = centerX - total / 2
  if (!tracking) {
    page.drawText(text, { x, y: Y(top), size, font, color })
    return total
  }
  for (const ch of text) {
    page.drawText(ch, { x, y: Y(top), size, font, color })
    x += font.widthOfTextAtSize(ch, size) + tracking
  }
  return total
}

// ---- rich body text -------------------------------------------------------

// "*accent italic*", "_italic_" -> [{ text, style }]
function parseMarkup(text) {
  const out = []
  const re = /\*([^*]+)\*|_([^_]+)_/g
  let last = 0
  let m
  while ((m = re.exec(text))) {
    if (m.index > last) out.push({ text: text.slice(last, m.index), style: "normal" })
    out.push({ text: m[1] ?? m[2], style: m[1] != null ? "accent" : "italic" })
    last = re.lastIndex
  }
  if (last < text.length) out.push({ text: text.slice(last), style: "normal" })
  return out
}

// Split into words; each word is a list of pieces so a word can mix styles and
// superscript ordinals ("“4th" -> "“4" + sup "th").
function toWords(segments) {
  const words = []
  let current = null
  let pendingSpace = false
  for (const seg of segments) {
    const parts = seg.text.split(/(\s+)/)
    for (const part of parts) {
      if (!part) continue
      if (/^\s+$/.test(part)) {
        pendingSpace = true
        continue
      }
      if (!current || pendingSpace) {
        current = { pieces: [] }
        words.push(current)
        pendingSpace = false
      }
      const re = /(\d+)(st|nd|rd|th)(?![a-z])/gi
      let last = 0
      let m
      while ((m = re.exec(part))) {
        const head = part.slice(last, m.index) + m[1]
        current.pieces.push({ text: head, style: seg.style })
        current.pieces.push({ text: m[2], style: seg.style, sup: true })
        last = re.lastIndex
      }
      if (last < part.length) current.pieces.push({ text: part.slice(last), style: seg.style })
    }
  }
  return words
}

function layoutBody({ words, fonts, size, maxWidth }) {
  const pieceSize = (p) => (p.sup ? size * 0.58 : size)
  const fontFor = (p) => (p.style === "normal" ? fonts.body : fonts.bodyItalic)
  const wordWidth = (w) => w.pieces.reduce((s, p) => s + fontFor(p).widthOfTextAtSize(p.text, pieceSize(p)), 0)
  const spaceW = fonts.body.widthOfTextAtSize(" ", size)
  const lines = []
  let line = { words: [], width: 0 }
  for (const word of words) {
    const ww = wordWidth(word)
    const add = line.words.length ? spaceW + ww : ww
    if (line.words.length && line.width + add > maxWidth) {
      lines.push(line)
      line = { words: [word], width: ww }
    } else {
      line.words.push(word)
      line.width += add
    }
  }
  if (line.words.length) lines.push(line)
  return { lines, spaceW, pieceSize, fontFor }
}

// ---- main -------------------------------------------------------------------

export async function renderCertificatePdf({
  settings = DEFAULT_SETTINGS,
  conference,
  recipient,
  assets = {},
  certificateNo = "CERT-XXXXXXXXXXXX",
  verificationCode = "XXXXXXXX",
  verifyBaseUrl = VERIFY_BASE_URL,
}) {
  const s = { ...DEFAULT_SETTINGS, ...settings, theme: { ...DEFAULT_SETTINGS.theme, ...settings?.theme } }
  const logosCfg = { ...DEFAULT_SETTINGS.logos, ...settings?.logos }
  const pdf = await PDFDocument.create()
  pdf.setTitle(`Certificate - ${recipient?.name || ""}`)
  pdf.setCreator("ZEP Research")
  pdf.setProducer("ZEP Research Certificates")
  const page = pdf.addPage([W, H])

  const fonts = {
    title: await pdf.embedFont(StandardFonts.HelveticaBold),
    sans: await pdf.embedFont(StandardFonts.Helvetica),
    sansBold: await pdf.embedFont(StandardFonts.HelveticaBold),
    name: await pdf.embedFont(StandardFonts.TimesRoman),
    body: await pdf.embedFont(StandardFonts.TimesRoman),
    bodyItalic: await pdf.embedFont(StandardFonts.TimesRomanItalic),
  }
  const clean = makeSanitizer()
  const c = {
    primary: hexToRgb(s.theme.primary, "#0b2a5b"),
    accent: hexToRgb(s.theme.accent, "#2b7fd4"),
    line: hexToRgb(s.theme.line, "#c9a23f"),
    text: hexToRgb(s.theme.text, "#111827"),
    bg: hexToRgb(s.theme.background, "#ffffff"),
    white: rgb(1, 1, 1),
  }

  // Background + decorative swooshes on the right edge
  page.drawRectangle({ x: 0, y: 0, width: W, height: H, color: c.bg })
  if (s.decor) {
    const sw = (d, color, opacity) => page.drawSvgPath(d, { x: 0, y: H, color, opacity })
    sw(`M 520 0 C 640 150, 600 400, 760 ${H} L ${W} ${H} L ${W} 0 Z`, c.accent, 0.035)
    sw(`M 640 0 C 770 150, 700 420, 812 ${H} L ${W} ${H} L ${W} 0 Z`, c.white, 0.75)
    sw(`M 700 0 C 800 170, 760 430, 826 ${H} L ${W} ${H} L ${W} 0 Z`, c.accent, 0.07)
    sw(`M 770 0 C 836 190, 800 420, 836 ${H} L ${W} ${H} L ${W} 0 Z`, c.accent, 0.22)
    sw(`M 806 0 C 846 220, 820 430, 842 ${H} L ${W} ${H} L ${W} 0 Z`, c.accent, 0.55)
    sw(`M ${W} 300 C 834 430, 832 520, 814 ${H} L ${W} ${H} Z`, c.primary, 0.9)
    sw(`M 0 ${H - 46} C 90 ${H - 20}, 160 ${H - 8}, 230 ${H} L 0 ${H} Z`, c.accent, 0.12)
  }
  page.drawSvgPath(roundedRectPath(FRAME, FRAME, W - 2 * FRAME, H - 2 * FRAME, 8), {
    x: 0,
    y: H,
    borderColor: c.primary,
    borderWidth: 1.3,
  })

  // ---- header logos, distributed evenly across the content width ----
  const vars = certificateVariables({ settings: s, conference, recipient })
  const items = []
  if (logosCfg.conference && assets.conferenceLogo) {
    items.push({ kind: "img", asset: assets.conferenceLogo, maxW: 210, maxH: 70 })
  }
  if (logosCfg.zep && assets.zep) items.push({ kind: "img", asset: assets.zep, maxW: 250, maxH: 54 })
  const showCpd = logosCfg.cpd === "auto" ? !!conference?.cpd_accredited : !!logosCfg.cpd
  if (showCpd && assets.cpd) {
    const hours = String(s.cpdHours || conference?.cpd_hours || "").trim()
    items.push({ kind: "cpd", asset: assets.cpd, maxW: 90, maxH: 84, hours })
  }
  for (const it of items) {
    it.img = await pdf.embedPng(it.asset.bytes)
    it.box = fitBox(it.asset, it.maxW, it.maxH)
    it.width = it.box.w
    if (it.kind === "cpd" && it.hours) {
      it.l1 = clean(fonts.sansBold, `${it.hours} CPD`)
      it.l2 = "credit hours"
      it.textW = Math.max(fonts.sansBold.widthOfTextAtSize(it.l1, 13), fonts.sansBold.widthOfTextAtSize(it.l2, 13))
      it.width += 8 + it.textW
    }
  }
  const headerCenter = 82
  if (items.length) {
    const avail = W - 2 * CONTENT_X
    const total = items.reduce((a, it) => a + it.width, 0)
    const scale = total > avail * 0.92 ? (avail * 0.92) / total : 1
    const gap = (avail - total * scale) / (items.length + 1)
    let x = CONTENT_X + gap
    for (const it of items) {
      const w = it.box.w * scale
      const h = it.box.h * scale
      page.drawImage(it.img, { x, y: Y(headerCenter + h / 2), width: w, height: h })
      if (it.l1) {
        const tx = x + w + 8 * scale
        const fs = 13 * scale
        page.drawText(it.l1, { x: tx, y: Y(headerCenter - 2), size: fs, font: fonts.sansBold, color: c.accent })
        page.drawText(it.l2, { x: tx, y: Y(headerCenter + fs + 1), size: fs, font: fonts.sansBold, color: c.accent })
      }
      x += it.width * scale + gap
    }
  }

  // ---- title block ----
  const cx = W / 2
  const noLogos = items.length === 0 ? -40 : 0
  const title = clean(fonts.title, s.title || "")
  let titleSize = 62
  while (titleSize > 30 && trackedWidth(fonts.title, title, titleSize, 2) > W - 2 * CONTENT_X - 40) titleSize -= 2
  drawTracked(page, title, { font: fonts.title, size: titleSize, tracking: 2, centerX: cx, top: 180 + noLogos, color: c.accent })

  const subtitle = clean(fonts.sans, s.subtitle || "")
  if (subtitle) {
    drawTracked(page, subtitle, { font: fonts.sans, size: 16, tracking: 11, centerX: cx, top: 209 + noLogos, color: c.primary })
  }

  const label = clean(fonts.sansBold, s.presentedLabel || "")
  if (label) {
    const lw = fonts.sansBold.widthOfTextAtSize(label, 12.5)
    const pw = Math.max(lw + 90, 330)
    page.drawSvgPath(roundedRectPath(cx - pw / 2, 221 + noLogos, pw, 23, 11.5), { x: 0, y: H, color: c.primary })
    page.drawText(label, { x: cx - lw / 2, y: Y(237 + noLogos), size: 12.5, font: fonts.sansBold, color: c.white })
  }

  // ---- recipient name ----
  const name = clean(fonts.name, recipient?.name || "")
  let nameSize = 40
  while (nameSize > 22 && fonts.name.widthOfTextAtSize(name, nameSize) > 640) nameSize -= 1
  const nameTop = 290 + noLogos
  const nw = fonts.name.widthOfTextAtSize(name, nameSize)
  page.drawText(name, { x: cx - nw / 2, y: Y(nameTop), size: nameSize, font: fonts.name, color: c.primary })
  const ulw = Math.max(nw + 120, 560)
  page.drawLine({ start: { x: cx - ulw / 2, y: Y(nameTop + 10) }, end: { x: cx + ulw / 2, y: Y(nameTop + 10) }, thickness: 0.9, color: c.accent })

  // ---- body ----
  const sigs = (s.signatures || []).slice(0, 4)
  const sigAssets = assets.signatures || []
  const hasSigs = sigs.length > 0
  const bodyTop = nameTop + 16
  const bodyBottom = hasSigs ? 436 : 520
  const text = fillTemplate(bodyTemplateFor(s, recipient), vars)
  const segments = parseMarkup(text).map((seg) => ({
    ...seg,
    text: clean(seg.style === "normal" ? fonts.body : fonts.bodyItalic, seg.text),
  }))
  const words = toWords(segments)
  let size = 22
  let layout
  while (true) {
    layout = layoutBody({ words, fonts, size, maxWidth: 700 })
    if (layout.lines.length * size * 1.3 <= bodyBottom - bodyTop || size <= 11) break
    size -= 0.5
  }
  const lh = size * 1.3
  const blockH = layout.lines.length * lh
  let baseline = bodyTop + (bodyBottom - bodyTop - blockH) / 2 + size * 0.95
  for (const line of layout.lines) {
    let x = cx - line.width / 2
    line.words.forEach((word, wi) => {
      if (wi > 0) x += layout.spaceW
      for (const p of word.pieces) {
        const font = layout.fontFor(p)
        const ps = layout.pieceSize(p)
        page.drawText(p.text, {
          x,
          y: Y(baseline) + (p.sup ? size * 0.38 : 0),
          size: ps,
          font,
          color: p.style === "accent" ? c.accent : c.text,
        })
        x += font.widthOfTextAtSize(p.text, ps)
      }
    })
    baseline += lh
  }

  // ---- signatures ----
  if (hasSigs) {
    const avail = W - 2 * CONTENT_X - 30
    const colW = avail / sigs.length
    for (let i = 0; i < sigs.length; i++) {
      const sig = sigs[i]
      const colX = CONTENT_X + 15 + colW * (i + 0.5)
      const sigName = clean(fonts.sansBold, sig.name || "")
      const t1 = clean(fonts.sans, sig.title || "")
      const t2 = clean(fonts.sans, sig.subtitle || "")
      const nameSz = 12.5
      const tSz = 10.5
      const lineW = Math.min(
        colW - 16,
        Math.max(
          130,
          fonts.sansBold.widthOfTextAtSize(sigName, nameSz),
          fonts.sans.widthOfTextAtSize(t1, tSz),
          fonts.sans.widthOfTextAtSize(t2, tSz)
        ) + 16
      )
      const asset = sigAssets[i]
      if (asset) {
        const img = await pdf.embedPng(asset.bytes)
        const box = fitBox(asset, Math.min(170, colW - 20), 54)
        page.drawImage(img, { x: colX - box.w / 2, y: Y(496), width: box.w, height: box.h })
      }
      if (sigName) {
        const w = fonts.sansBold.widthOfTextAtSize(sigName, nameSz)
        page.drawText(sigName, { x: colX - w / 2, y: Y(503), size: nameSz, font: fonts.sansBold, color: c.primary })
      }
      page.drawLine({ start: { x: colX - lineW / 2, y: Y(508) }, end: { x: colX + lineW / 2, y: Y(508) }, thickness: 1.4, color: c.line })
      if (t1) {
        const w = fonts.sans.widthOfTextAtSize(t1, tSz)
        page.drawText(t1, { x: colX - w / 2, y: Y(522), size: tSz, font: fonts.sans, color: c.text })
      }
      if (t2) {
        const w = fonts.sans.widthOfTextAtSize(t2, tSz)
        page.drawText(t2, { x: colX - w / 2, y: Y(535), size: tSz, font: fonts.sans, color: c.text })
      }
    }
  }

  // ---- footer: certificate number + verification link ----
  if (s.showFooter) {
    const muted = hexToRgb(s.theme.text)
    const left = clean(fonts.sans, `Certificate No: ${certificateNo}`)
    const right = clean(fonts.sans, `Verify: ${verifyBaseUrl.replace(/\/$/, "")}/verify/${verificationCode}`)
    page.drawText(left, { x: FRAME + 14, y: Y(H - FRAME - 9), size: 7.5, font: fonts.sans, color: muted, opacity: 0.6 })
    const rw = fonts.sans.widthOfTextAtSize(right, 7.5)
    page.drawText(right, { x: W - FRAME - 14 - rw - (s.decor ? 40 : 0), y: Y(H - FRAME - 9), size: 7.5, font: fonts.sans, color: muted, opacity: 0.6 })
  }

  return pdf.save()
}
