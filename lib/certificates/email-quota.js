// Server-only: daily email usage for certificate mailing.
// Resend's free plan allows 100 emails/day for the whole account; certificates
// are capped lower (default 50) so the site's other notifications keep working.

export const CERT_SUBJECT_PREFIX = "Your Certificate of Appreciation"
export const ACCOUNT_DAILY_LIMIT = Number(process.env.RESEND_DAILY_LIMIT) || 100
export const CERT_DAILY_LIMIT = Number(process.env.CERT_EMAIL_DAILY_LIMIT) || 50

const DAY_MS = 24 * 60 * 60 * 1000
const sleep = (ms) => new Promise((r) => setTimeout(r, ms))

/**
 * Emails sent in the last 24 hours (rolling window, the conservative reading of
 * "per day"). Reads Resend's email list; falls back to PocketBase `emailed_at`
 * when the API key cannot list emails (sending-only keys).
 */
export async function getEmailUsage({ resend, pb }) {
  const since = Date.now() - DAY_MS
  try {
    let account = 0
    let certificates = 0
    let oldestCert = null
    let after
    for (let page = 0; page < 5; page++) {
      const { data, error } = await resend.emails.list({ limit: 100, ...(after ? { after } : {}) })
      if (error) throw new Error(error.message)
      let reachedOld = false
      for (const e of data?.data || []) {
        const t = new Date(e.created_at).getTime()
        if (t < since) {
          reachedOld = true
          break
        }
        const recipients = Array.isArray(e.to) ? e.to.length : 1
        account += recipients
        if (String(e.subject || "").startsWith(CERT_SUBJECT_PREFIX)) {
          certificates += recipients
          oldestCert = Math.min(oldestCert ?? t, t)
        }
      }
      if (reachedOld || !data?.has_more || !data.data?.length) break
      after = data.data[data.data.length - 1].id
      await sleep(550) // Resend allows 2 requests/second
    }
    return summarize({ certificates, account, oldestCert, source: "resend" })
  } catch (err) {
    const iso = new Date(since).toISOString().replace("T", " ")
    const res = await pb
      .collection("conf_certificates")
      .getList(1, 1, { filter: pb.filter("emailed_at >= {:since}", { since: iso }), fields: "id" })
      .catch(() => ({ totalItems: 0 }))
    return summarize({ certificates: res.totalItems, account: null, oldestCert: null, source: "pocketbase", note: err.message })
  }
}

function summarize({ certificates, account, oldestCert, source, note }) {
  const certRemaining = Math.max(0, CERT_DAILY_LIMIT - certificates)
  const accountRemaining = account == null ? Infinity : Math.max(0, ACCOUNT_DAILY_LIMIT - account)
  return {
    source,
    note: note || null,
    certificatesSent: certificates,
    certificateLimit: CERT_DAILY_LIMIT,
    accountSent: account,
    accountLimit: ACCOUNT_DAILY_LIMIT,
    remaining: Math.min(certRemaining, accountRemaining),
    // when the oldest counted certificate email leaves the 24h window
    nextSlotAt: oldestCert ? new Date(oldestCert + DAY_MS).toISOString() : null,
  }
}
