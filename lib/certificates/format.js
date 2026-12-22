// Pure helpers shared by the PDF renderer, the admin UI and the email route.
import { DEFAULT_SETTINGS, findCategory, isCommittee, roleText } from "./constants"

const MONTHS = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
]

export function ordinal(n) {
  const v = n % 100
  if (v >= 11 && v <= 13) return `${n}th`
  return n + ({ 1: "st", 2: "nd", 3: "rd" }[n % 10] || "th")
}

function parseDate(value) {
  if (!value) return null
  const d = new Date(String(value).replace(" ", "T"))
  return Number.isNaN(d.getTime()) ? null : d
}

// "4th November, 2026" / "4th - 5th November, 2026" / "30th November - 1st December, 2026"
export function formatDateRange(startValue, endValue) {
  const s = parseDate(startValue)
  if (!s) return ""
  const e = parseDate(endValue)
  const day = (d) => ordinal(d.getUTCDate())
  const month = (d) => MONTHS[d.getUTCMonth()]
  const year = (d) => d.getUTCFullYear()
  if (!e || e <= s || e.toISOString().slice(0, 10) === s.toISOString().slice(0, 10)) {
    return `${day(s)} ${month(s)}, ${year(s)}`
  }
  if (year(s) !== year(e)) return `${day(s)} ${month(s)}, ${year(s)} - ${day(e)} ${month(e)}, ${year(e)}`
  if (s.getUTCMonth() !== e.getUTCMonth()) return `${day(s)} ${month(s)} - ${day(e)} ${month(e)}, ${year(e)}`
  return `${day(s)} - ${day(e)} ${month(e)}, ${year(e)}`
}

export function isOnline(conference) {
  return String(conference?.format || "").toLowerCase().trim() === "online"
}

// Values substituted into the certificate body and the email.
export function certificateVariables({ settings = DEFAULT_SETTINGS, conference, recipient }) {
  const dates = settings.datesText?.trim() || formatDateRange(conference?.date, conference?.end_date)
  const venue = settings.venueText?.trim() || conference?.Venue?.trim() || ""
  let held = ""
  if (isOnline(conference) && !settings.venueText?.trim()) held = dates ? `held online on ${dates}` : "held online"
  else held = [dates && `held on ${dates}`, venue && `at ${venue}`].filter(Boolean).join(" ")
  return {
    name: recipient?.name || "",
    role: recipient ? roleText(recipient) : "",
    conference: settings.conferenceTitle?.trim() || conference?.title || "",
    short_form: conference?.short_form || "",
    dates,
    venue,
    held,
  }
}

export function fillTemplate(template, vars) {
  return String(template || "")
    .replace(/\{(\w+)\}/g, (m, k) => (k in vars ? vars[k] : m))
    .replace(/\s+([,.])/g, "$1")
    .replace(/\s{2,}/g, " ")
    .trim()
}

export function bodyTemplateFor(settings, recipient) {
  return isCommittee(findCategory(recipient?.category)) ? settings.bodyCommittee : settings.bodySpeaker
}

export function slugify(s) {
  return String(s || "")
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "certificate"
}

export function certificateFileName({ name, category, certificateNo }) {
  const cat = findCategory(category)
  return `${slugify(name)}_${slugify(cat?.label || category)}_${certificateNo}.pdf`
}
