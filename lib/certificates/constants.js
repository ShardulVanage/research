// Shared constants for speaker / committee certificates.

// Each category maps to a value of the `certificate_type` select on
// `conf_certificates`. "committee member" must exist as a select option.
export const SPEAKER_CATEGORIES = [
  { label: "Guest of Honor", type: "guest of honor" },
  { label: "Organizing Secretary", type: "organizing secretary" },
  { label: "Conference Chair", type: "conference chair" },
  { label: "Conference Co-Chair", type: "conference co-chair" },
  { label: "Keynote Speaker", type: "keynote speakers" },
  { label: "Session Chair", type: "session chair" },
  { label: "Panel Speaker", type: "panel speaker" },
]

export const COMMITTEE_CATEGORY = { label: "Committee Member", type: "committee member" }

export const ALL_CATEGORIES = [...SPEAKER_CATEGORIES, COMMITTEE_CATEGORY]

const norm = (s) => String(s || "").toLowerCase().replace(/[^a-z]/g, "")

// Accepts labels, select values and common spellings ("Guest of Honour",
// "Keynote Speakers", "Co Chair") and returns the category, or null.
export function findCategory(input) {
  const n = norm(input)
  if (!n) return null
  const alias = { guestofhonour: "guestofhonor", keynote: "keynotespeaker", committee: "committeemember" }
  const key = alias[n] || n
  return (
    ALL_CATEGORIES.find((c) => norm(c.label) === key || norm(c.type) === key || norm(c.label) + "s" === key) ||
    null
  )
}

export function categoryByType(type) {
  return ALL_CATEGORIES.find((c) => c.type === type) || null
}

export const isCommittee = (category) => category?.type === COMMITTEE_CATEGORY.type

// Role printed on the certificate: explicit role title wins, else the category label.
export function roleText(recipient) {
  const cat = findCategory(recipient.category)
  return (recipient.roleTitle || "").trim() || cat?.label || "Speaker"
}

// Signatures kept in /public/certificate/signatures. Add new files there and list them here.
export const SIGNATURE_LIBRARY = [
  {
    key: "priyanka-sahu",
    name: "Mrs. Priyanka Sahu",
    title: "Director,",
    subtitle: "Zep Research, India",
    src: "/certificate/signatures/priyanka-sahu.png",
  },
  {
    key: "ankit-rath",
    name: "Ankit Rath",
    title: "",
    subtitle: "Zep Research",
    src: "/certificate/signatures/ankit-rath.png",
  },
]

export const STATIC_LOGOS = {
  zep: "/certificate/zepresearch.png",
  cpd: "/certificate/cpd.png",
}

export const THEME_PRESETS = [
  { key: "ocean", label: "Ocean", primary: "#0b2a5b", accent: "#2b7fd4", line: "#c9a23f", text: "#111827", background: "#f8f8f6" },
  { key: "emerald", label: "Emerald", primary: "#064e3b", accent: "#0d9488", line: "#c9a23f", text: "#111827", background: "#f7faf8" },
  { key: "royal", label: "Royal", primary: "#3b0764", accent: "#7c3aed", line: "#d4a017", text: "#111827", background: "#faf8fc" },
  { key: "crimson", label: "Crimson", primary: "#4c0519", accent: "#be123c", line: "#b8913a", text: "#111827", background: "#fcf9f7" },
  { key: "graphite", label: "Graphite", primary: "#111827", accent: "#475569", line: "#a3824a", text: "#111827", background: "#fafafa" },
]

// Body markup: *text* = italic in accent colour, _text_ = italic in text colour.
// Ordinals such as 4th / 21st are rendered as superscripts automatically.
// Placeholders: {name} {role} {conference} {short_form} {dates} {venue} {held}
export const DEFAULT_SETTINGS = {
  version: 1,
  theme: { ...THEME_PRESETS[0] },
  decor: true,
  title: "CERTIFICATE",
  subtitle: "OF APPRECIATION",
  presentedLabel: "PROUDLY PRESENTED TO :",
  bodySpeaker:
    "In recognition of outstanding contribution as *{role}* at the _“{conference}”_ {held}, organized by ZEP Research.",
  bodyCommittee:
    "In recognition of valuable contribution as *{role}* of the _“{conference}”_ {held}, organized by ZEP Research.",
  conferenceTitle: "", // override; empty = conference.title
  datesText: "", // override; empty = derived from conference date(s)
  venueText: "", // override; empty = conference.Venue
  logos: { conference: true, zep: true, cpd: "auto" }, // cpd: "auto" | true | false
  cpdHours: "", // override; empty = conference.cpd_hours
  signatures: [
    {
      id: "priyanka-sahu",
      name: "Mrs. Priyanka Sahu",
      title: "Director,",
      subtitle: "Zep Research, India",
      src: "/certificate/signatures/priyanka-sahu.png",
      extract: true,
      threshold: 200,
    },
  ],
  showFooter: true,
}

export const MAX_SIGNATURES = 4

// Printed on certificates and used for the email "Verify" button: {VERIFY_BASE_URL}/verify/{code}
export const VERIFY_BASE_URL = "https://publication.zepresearch.com"

// Saved settings (possibly partial / older) merged over the defaults.
export function mergeSettings(saved) {
  const s = saved && typeof saved === "object" ? saved : {}
  return {
    ...DEFAULT_SETTINGS,
    ...s,
    theme: { ...DEFAULT_SETTINGS.theme, ...s.theme },
    logos: { ...DEFAULT_SETTINGS.logos, ...s.logos },
    signatures: Array.isArray(s.signatures) ? s.signatures : DEFAULT_SETTINGS.signatures,
  }
}
