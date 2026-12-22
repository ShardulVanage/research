import { CERT_SUBJECT_PREFIX } from "./email-quota"

// HTML email sent with a speaker / committee certificate attached.
// Table layout + inline styles for Gmail / Outlook.

const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c])

export function certificateEmailSubject({ role, conferenceShort, conferenceTitle }) {
  const conf = conferenceShort || conferenceTitle || "ZEP Research Conference"
  return `${CERT_SUBJECT_PREFIX} – ${role} | ${conf}`
}

export function certificateEmailHtml({
  name,
  role,
  conferenceTitle,
  dates,
  venue,
  certificateNo,
  verificationCode,
  verifyUrl,
  accent = "#2b7fd4",
  primary = "#0b2a5b",
}) {
  const when = [dates, venue].filter(Boolean).join(" · ")
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Your certificate</title>
</head>
<body style="margin:0;padding:0;background:#eef2f7;font-family:Segoe UI,Helvetica,Arial,sans-serif;color:#1f2937;">
<div style="display:none;max-height:0;overflow:hidden;">Thank you for your contribution as ${esc(role)}. Your certificate is attached.</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#eef2f7;padding:32px 12px;">
<tr><td align="center">
  <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:14px;overflow:hidden;box-shadow:0 6px 24px rgba(15,23,42,0.08);">
    <tr><td style="height:6px;background:${accent};line-height:6px;font-size:0;">&nbsp;</td></tr>
    <tr><td align="center" style="padding:28px 32px 8px;">
      <div style="font-size:22px;font-weight:800;color:${primary};letter-spacing:1px;">ZEP RESEARCH</div>
    </td></tr>
    <tr><td align="center" style="padding:12px 32px 0;">
      <div style="font-size:12px;letter-spacing:3px;text-transform:uppercase;color:${accent};font-weight:700;">Certificate of Appreciation</div>
      <h1 style="margin:10px 0 0;font-size:24px;line-height:1.3;color:${primary};font-weight:700;">Thank you, ${esc(name)}</h1>
    </td></tr>
    <tr><td style="padding:20px 40px 0;font-size:15px;line-height:1.7;color:#374151;">
      <p style="margin:0 0 14px;">Dear ${esc(name)},</p>
      <p style="margin:0 0 14px;">On behalf of the organizing committee, we sincerely thank you for your valuable contribution as <strong style="color:${primary};">${esc(role)}</strong> at the <strong>${esc(conferenceTitle)}</strong>${when ? ` (${esc(when)})` : ""}.</p>
      <p style="margin:0;">Your certificate is attached to this email as a PDF. You can also verify it online at any time using the details below.</p>
    </td></tr>
    <tr><td style="padding:24px 40px 0;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;">
        <tr>
          <td style="padding:16px 20px;border-right:1px solid #e2e8f0;" width="50%">
            <div style="font-size:11px;text-transform:uppercase;letter-spacing:1px;color:#94a3b8;font-weight:600;">Certificate No.</div>
            <div style="font-size:14px;font-weight:700;color:#0f172a;font-family:Consolas,Menlo,monospace;margin-top:4px;">${esc(certificateNo)}</div>
          </td>
          <td style="padding:16px 20px;" width="50%">
            <div style="font-size:11px;text-transform:uppercase;letter-spacing:1px;color:#94a3b8;font-weight:600;">Verification Code</div>
            <div style="font-size:14px;font-weight:700;color:#0f172a;font-family:Consolas,Menlo,monospace;margin-top:4px;">${esc(verificationCode)}</div>
          </td>
        </tr>
      </table>
    </td></tr>
    <tr><td align="center" style="padding:24px 40px 8px;">
      <a href="${esc(verifyUrl)}" style="display:inline-block;background:${primary};color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:12px 28px;border-radius:8px;">Verify certificate</a>
    </td></tr>
    <tr><td style="padding:20px 40px 32px;font-size:15px;line-height:1.7;color:#374151;">
      <p style="margin:0 0 4px;">We look forward to welcoming you again at future ZEP Research events.</p>
      <p style="margin:16px 0 0;">Warm regards,<br><strong>Organizing Committee</strong><br>ZEP Research</p>
    </td></tr>
    <tr><td style="background:#f8fafc;border-top:1px solid #e2e8f0;padding:18px 32px;text-align:center;font-size:12px;line-height:1.6;color:#94a3b8;">
      ZEP Research · Pioneering Innovation, Shaping the Future<br>
      <a href="https://www.zepresearch.com" style="color:#64748b;text-decoration:none;">www.zepresearch.com</a>
    </td></tr>
  </table>
</td></tr>
</table>
</body>
</html>`
}

export function certificateEmailText({ name, role, conferenceTitle, certificateNo, verificationCode, verifyUrl }) {
  return `Dear ${name},

Thank you for your valuable contribution as ${role} at the ${conferenceTitle}.

Your certificate is attached as a PDF.
Certificate No: ${certificateNo}
Verification Code: ${verificationCode}
Verify: ${verifyUrl}

Warm regards,
Organizing Committee
ZEP Research`
}
