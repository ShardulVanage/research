"use client"

// Browser-side certificate workflow: template settings, asset loading,
// issuing records in PocketBase, ZIP download, emailing.
import pb from "@/lib/pocketbase"
import { DEFAULT_SETTINGS, STATIC_LOGOS, VERIFY_BASE_URL, findCategory, mergeSettings } from "./constants"

export { mergeSettings }
import { prepareImage } from "./images"
import { certificateFileName } from "./format"
import { generateCertificateNo, generateVerificationCode } from "./ids"

export const CERT_COLLECTION = "conf_certificates"

export function verifyBaseUrl() {
  return VERIFY_BASE_URL
}

// ---- settings (per conference) ----------------------------------------------

const storageKey = (confId) => `zep-cert-settings:${confId}`

// Conference.certificate_settings (json) when present, else localStorage.
export function loadSettings(conference) {
  if (!conference) return mergeSettings(null)
  if (conference.certificate_settings && typeof conference.certificate_settings === "object") {
    return mergeSettings(conference.certificate_settings)
  }
  try {
    const raw = localStorage.getItem(storageKey(conference.id))
    if (raw) return mergeSettings(JSON.parse(raw))
  } catch {}
  return mergeSettings(null)
}

// Returns "server" when saved on the Conference record, "local" otherwise.
export async function saveSettings(conference, settings) {
  try {
    localStorage.setItem(storageKey(conference.id), JSON.stringify(settings))
  } catch {}
  if (!("certificate_settings" in conference)) return "local"
  await pb.collection("Conference").update(conference.id, { certificate_settings: settings })
  return "server"
}

// ---- assets -------------------------------------------------------------------

export function conferenceLogoFiles(conference) {
  const v = conference?.logo_with_conf_name
  return (Array.isArray(v) ? v : v ? [v] : []).filter(Boolean)
}

export async function buildAssets(settings, conference) {
  const logos = { ...DEFAULT_SETTINGS.logos, ...settings.logos }
  const files = conferenceLogoFiles(conference)
  const logoFile = files.includes(logos.conferenceFile) ? logos.conferenceFile : files[0]
  const showCpd = logos.cpd === "auto" ? !!conference?.cpd_accredited : !!logos.cpd

  const safe = (p) => p.catch((err) => {
    console.warn("Certificate image failed to load:", err)
    return null
  })
  const [zep, cpd, conferenceLogo, ...signatures] = await Promise.all([
    logos.zep ? safe(prepareImage(STATIC_LOGOS.zep, { maxSize: 900 })) : null,
    showCpd ? safe(prepareImage(STATIC_LOGOS.cpd, { maxSize: 360 })) : null,
    logos.conference && logoFile
      ? safe(prepareImage(pb.files.getURL(conference, logoFile), { maxSize: 700 }))
      : null,
    ...(settings.signatures || []).map((sig) =>
      sig.src
        ? safe(prepareImage(sig.src, { maxSize: 500, extract: sig.extract !== false, threshold: sig.threshold ?? 200 }))
        : null
    ),
  ])
  return { zep, cpd, conferenceLogo, signatures }
}

export async function renderForRecipient({ settings, conference, recipient, assets, certificateNo, verificationCode }) {
  const { renderCertificatePdf } = await import("./render") // pdf-lib only loads where certificates are rendered
  return renderCertificatePdf({
    settings,
    conference,
    recipient,
    assets,
    certificateNo,
    verificationCode,
    verifyBaseUrl: verifyBaseUrl(),
  })
}

// ---- issuing --------------------------------------------------------------------

const userIdCache = new Map()
async function findUserIdByEmail(email) {
  if (!email) return ""
  const key = email.toLowerCase()
  if (!userIdCache.has(key)) {
    const id = await pb
      .collection("users")
      .getFirstListItem(pb.filter("email = {:e}", { e: key }), { fields: "id" })
      .then((u) => u.id)
      .catch(() => "")
    userIdCache.set(key, id)
  }
  return userIdCache.get(key)
}

async function findExisting(conference, recipient, type) {
  const filter = recipient.email
    ? pb.filter("conference = {:c} && recipient_email = {:e} && certificate_type = {:t} && name_on_certificate = {:n}", {
        c: conference.id,
        e: recipient.email.toLowerCase(),
        t: type,
        n: recipient.name,
      })
    : pb.filter("conference = {:c} && name_on_certificate = {:n} && certificate_type = {:t}", {
        c: conference.id,
        n: recipient.name,
        t: type,
      })
  return pb.collection(CERT_COLLECTION).getFirstListItem(filter).catch(() => null)
}

/**
 * Renders the certificate and creates (or regenerates) its conf_certificates record.
 * An existing certificate for the same conference + email + category + name keeps its
 * certificate number and verification code.
 */
export async function issueCertificate({ settings, conference, recipient, assets, linkUser = false }) {
  const category = findCategory(recipient.category)
  if (!category) throw new Error(`Unknown category "${recipient.category}"`)

  const existing = await findExisting(conference, recipient, category.type)
  const certificateNo = existing?.certificate_no || generateCertificateNo()
  const verificationCode = existing?.verification_code || generateVerificationCode()

  const bytes = await renderForRecipient({ settings, conference, recipient, assets, certificateNo, verificationCode })
  const fileName = certificateFileName({ name: recipient.name, category: category.label, certificateNo })

  const form = new FormData()
  form.append("conference", conference.id)
  form.append("name_on_certificate", recipient.name)
  form.append("recipient_email", (recipient.email || "").toLowerCase())
  form.append("certificate_type", category.type)
  form.append("role_title", (recipient.roleTitle || "").trim())
  form.append("affiliation", (recipient.affiliation || "").trim())
  form.append("certificate_no", certificateNo)
  form.append("verification_code", verificationCode)
  form.append("issue_date", new Date().toISOString())
  form.append("status", "generated")
  form.append("generation_method", "template")
  // Optional: link to an existing website account with the same email, so the
  // certificate also shows in that user's dashboard. Off by default.
  if (linkUser) {
    const userId = await findUserIdByEmail(recipient.email)
    if (userId) form.append("user", userId)
  }
  form.append("pdf", new Blob([bytes], { type: "application/pdf" }), fileName)

  const record = existing
    ? await pb.collection(CERT_COLLECTION).update(existing.id, form)
    : await pb.collection(CERT_COLLECTION).create(form)
  return { record, bytes, fileName, regenerated: !!existing }
}

// ---- zip / download ------------------------------------------------------------

export function downloadBlob(blob, filename) {
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 2000)
}

// files: [{ name, data: Uint8Array }]. PDFs are already compressed, so store them.
export async function zipFiles(files) {
  const { zipSync } = await import("fflate")
  const entries = {}
  const used = new Set()
  for (const f of files) {
    let name = f.name
    for (let i = 2; used.has(name); i++) name = f.name.replace(/\.pdf$/i, `-${i}.pdf`)
    used.add(name)
    entries[name] = [f.data, { level: 0 }]
  }
  return new Blob([zipSync(entries)], { type: "application/zip" })
}

export function certificatePdfUrl(record) {
  return record?.pdf ? pb.files.getURL(record, Array.isArray(record.pdf) ? record.pdf[0] : record.pdf) : null
}

export function recordFileName(record) {
  return certificateFileName({
    name: record.name_on_certificate || record.expand?.user?.name || "certificate",
    category: record.certificate_type,
    certificateNo: record.certificate_no,
  })
}

// Downloads the stored PDFs of the given records into one ZIP.
export async function zipRecords(records, onProgress) {
  const files = []
  let done = 0
  const queue = records.filter((r) => r.pdf)
  const worker = async () => {
    while (queue.length) {
      const r = queue.shift()
      const res = await fetch(certificatePdfUrl(r))
      if (res.ok) files.push({ name: recordFileName(r), data: new Uint8Array(await res.arrayBuffer()) })
      onProgress?.(++done)
    }
  }
  await Promise.all(Array.from({ length: 4 }, worker))
  return zipFiles(files)
}

// ---- email -------------------------------------------------------------------------

const authHeaders = () => (pb.authStore.token ? { Authorization: `Bearer ${pb.authStore.token}` } : {})

// { certificatesSent, certificateLimit, accountSent, accountLimit, remaining, source, nextSlotAt }
export async function fetchEmailUsage() {
  const res = await fetch("/api/certificates/email", { headers: authHeaders() })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
  return data.usage
}

// Sends in small batches and stops at the daily limit.
// onProgress(results, usage) is called after every batch.
export async function emailCertificates(ids, onProgress) {
  const results = []
  let usage = null
  for (let i = 0; i < ids.length; i += 4) {
    const batch = ids.slice(i, i + 4)
    const res = await fetch("/api/certificates/email", {
      method: "POST",
      headers: { "Content-Type": "application/json", ...authHeaders() },
      body: JSON.stringify({ ids: batch }),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) {
      batch.forEach((id) => results.push({ id, ok: false, error: data.error || `HTTP ${res.status}` }))
      if (res.status === 401 || res.status === 403 || res.status === 500) {
        // configuration / auth problem: stop instead of failing every batch
        ids.slice(i + 4).forEach((id) => results.push({ id, ok: false, error: data.error || "Skipped" }))
        onProgress?.(results, usage)
        break
      }
    } else {
      results.push(...(data.results || []))
      usage = data.usage || usage
      if (data.limitReached && i + 4 < ids.length) {
        ids.slice(i + 4).forEach((id) =>
          results.push({ id, ok: false, limited: true, error: "Daily limit reached — send the rest tomorrow" })
        )
        onProgress?.(results, usage)
        break
      }
    }
    onProgress?.(results, usage)
  }
  return { results, usage }
}
