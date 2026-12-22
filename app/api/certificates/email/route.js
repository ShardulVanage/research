import { NextResponse } from "next/server"
import { Resend } from "resend"
import { createServerClient } from "@/lib/pocketbase/server"
import { isAdminUser } from "@/lib/auth/isAdmin"
import { VERIFY_BASE_URL, categoryByType, mergeSettings } from "@/lib/certificates/constants"
import { certificateVariables, certificateFileName } from "@/lib/certificates/format"
import {
  certificateEmailHtml,
  certificateEmailSubject,
  certificateEmailText,
} from "@/lib/certificates/email-template"
import { getEmailUsage } from "@/lib/certificates/email-quota"

export const runtime = "nodejs"
export const maxDuration = 60

const MAX_PER_REQUEST = 10
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

async function authorize(request) {
  const pb = await createServerClient(request)
  const admin = pb.authStore.record || pb.authStore.model
  if (!pb.authStore.isValid || !isAdminUser(admin)) {
    return { error: NextResponse.json({ error: "Forbidden" }, { status: 403 }) }
  }
  if (!process.env.RESEND_API_KEY || !process.env.FROM_EMAIL) {
    return { error: NextResponse.json({ error: "Email is not configured (RESEND_API_KEY / FROM_EMAIL)" }, { status: 500 }) }
  }
  return { pb, resend: new Resend(process.env.RESEND_API_KEY) }
}

// GET -> today's email usage (certificate limit + whole Resend account).
export async function GET(request) {
  const auth = await authorize(request)
  if (auth.error) return auth.error
  return NextResponse.json({ usage: await getEmailUsage(auth) })
}

// POST { ids: string[] } -> emails each certificate PDF to its recipient_email,
// stopping at the daily limit.
export async function POST(request) {
  const auth = await authorize(request)
  if (auth.error) return auth.error
  const { pb, resend } = auth
  const { FROM_EMAIL, ADMIN_EMAIL } = process.env

  const body = await request.json().catch(() => ({}))
  const ids = Array.isArray(body.ids) ? body.ids.filter((x) => typeof x === "string").slice(0, MAX_PER_REQUEST) : []
  if (!ids.length) return NextResponse.json({ error: "ids is required" }, { status: 400 })

  const usage = await getEmailUsage({ resend, pb })
  let remaining = usage.remaining
  await sleep(550) // the usage lookup used Resend requests too
  const results = []

  for (const [i, id] of ids.entries()) {
    if (remaining <= 0) {
      results.push({ id, ok: false, limited: true, error: `Daily limit reached (${usage.certificateLimit} certificate emails per 24 hours)` })
      continue
    }
    try {
      const cert = await pb.collection("conf_certificates").getOne(id, { expand: "conference,user" })
      const to = (cert.recipient_email || cert.expand?.user?.email || "").trim()
      if (!to) throw new Error("No recipient email")
      const pdfName = Array.isArray(cert.pdf) ? cert.pdf[0] : cert.pdf
      if (!pdfName) throw new Error("Certificate has no PDF")

      const pdfRes = await fetch(pb.files.getURL(cert, pdfName))
      if (!pdfRes.ok) throw new Error(`Could not read PDF (${pdfRes.status})`)
      const pdf = Buffer.from(await pdfRes.arrayBuffer())

      const conference = cert.expand?.conference || null
      const settings = mergeSettings(conference?.certificate_settings)
      const category = categoryByType(cert.certificate_type)
      const name = cert.name_on_certificate || cert.expand?.user?.name || "Participant"
      const vars = certificateVariables({
        settings,
        conference,
        recipient: { name, category: category?.label || cert.certificate_type, roleTitle: cert.role_title },
      })
      const verifyUrl = `${VERIFY_BASE_URL}/verify/${cert.verification_code}`
      const data = {
        name,
        role: vars.role,
        conferenceTitle: vars.conference || "ZEP Research Conference",
        conferenceShort: conference?.short_form,
        dates: vars.dates,
        venue: vars.venue,
        certificateNo: cert.certificate_no,
        verificationCode: cert.verification_code,
        verifyUrl,
        primary: settings.theme.primary,
        accent: settings.theme.accent,
      }

      const { error } = await resend.emails.send({
        from: FROM_EMAIL,
        to,
        ...(ADMIN_EMAIL ? { replyTo: ADMIN_EMAIL } : {}),
        subject: certificateEmailSubject(data),
        html: certificateEmailHtml(data),
        text: certificateEmailText(data),
        attachments: [
          {
            filename: certificateFileName({ name, category: category?.label || cert.certificate_type, certificateNo: cert.certificate_no }),
            content: pdf,
          },
        ],
      })
      if (error) throw new Error(error.message || "Resend rejected the email")

      await pb.collection("conf_certificates").update(id, { emailed_at: new Date().toISOString() }).catch(() => {})
      remaining--
      results.push({ id, ok: true, to })
    } catch (err) {
      results.push({ id, ok: false, error: err?.message || "Failed" })
    }
    if (i < ids.length - 1) await sleep(550) // stay under Resend's default 2 requests/second
  }

  const sent = results.filter((r) => r.ok).length
  return NextResponse.json({
    results,
    limitReached: remaining <= 0,
    usage: {
      ...usage,
      certificatesSent: usage.certificatesSent + sent,
      accountSent: usage.accountSent == null ? null : usage.accountSent + sent,
      remaining,
    },
  })
}
