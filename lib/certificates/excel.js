"use client"

// Excel template download + parsing for bulk certificate generation.
import { COMMITTEE_CATEGORY, SPEAKER_CATEGORIES, findCategory } from "./constants"
import { downloadBlob } from "./client"

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

export const SHEET_SPECS = {
  Speakers: {
    columns: ["Name", "Email", "Category", "Role Title", "Affiliation"],
    sample: [
      ["Dr. Alexander Bull", "alexander.bull@example.com", "Keynote Speaker", "", "University of Tokyo, Japan"],
      ["Prof. Mei Tanaka", "mei.tanaka@example.com", "Session Chair", "", "Kyoto University, Japan"],
    ],
  },
  Committee: {
    columns: ["Name", "Email", "Committee Role", "Affiliation"],
    sample: [
      ["Dr. Indubala Krishnan", "indubala@example.com", "Advisory Board Member", "Anna University, India"],
      ["Dr. Ravi Kumar", "ravi.kumar@example.com", "Technical Program Committee Member", ""],
    ],
  },
}

const INSTRUCTIONS = [
  ["ZEP Research - bulk certificate upload"],
  [],
  ["Sheet", "Column", "Required", "Notes"],
  ["Speakers", "Name", "Yes", "Exactly as printed, including salutation (Dr., Prof., Mr., Ms.)"],
  ["Speakers", "Email", "For emailing", "Certificate is mailed here. Rows without email can still be generated and downloaded."],
  ["Speakers", "Category", "Yes", `One of: ${SPEAKER_CATEGORIES.map((c) => c.label).join(", ")}`],
  ["Speakers", "Role Title", "No", "Overrides the role printed on the certificate (e.g. \"Plenary Speaker\"). Leave empty to print the category."],
  ["Speakers", "Affiliation", "No", "Stored with the certificate record; not printed."],
  ["Committee", "Name", "Yes", "Exactly as printed"],
  ["Committee", "Email", "For emailing", ""],
  ["Committee", "Committee Role", "No", `Printed as the role, e.g. "Advisory Board Member". Empty = "${COMMITTEE_CATEGORY.label}".`],
  ["Committee", "Affiliation", "No", ""],
  [],
  ["Keep the header row. Extra columns are ignored. CSV files with the Speakers columns are also accepted."],
]

export async function downloadExcelTemplate(conference) {
  const XLSX = await import("xlsx")
  const wb = XLSX.utils.book_new()
  for (const [name, spec] of Object.entries(SHEET_SPECS)) {
    const ws = XLSX.utils.aoa_to_sheet([spec.columns, ...spec.sample])
    ws["!cols"] = spec.columns.map((c) => ({ wch: c === "Name" || c === "Email" ? 32 : c === "Affiliation" ? 34 : 26 }))
    XLSX.utils.book_append_sheet(wb, ws, name)
  }
  const ins = XLSX.utils.aoa_to_sheet(INSTRUCTIONS)
  ins["!cols"] = [{ wch: 12 }, { wch: 16 }, { wch: 13 }, { wch: 100 }]
  XLSX.utils.book_append_sheet(wb, ins, "Instructions")
  const out = XLSX.write(wb, { bookType: "xlsx", type: "array" })
  const prefix = conference?.short_form ? `${conference.short_form}-` : ""
  downloadBlob(
    new Blob([out], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }),
    `${prefix}certificate-recipients-template.xlsx`
  )
}

const key = (h) => String(h || "").toLowerCase().replace(/[^a-z]/g, "")
const pick = (row, ...names) => {
  for (const n of names) {
    const v = row[n]
    if (v != null && String(v).trim()) return String(v).trim()
  }
  return ""
}

/**
 * Parses an .xlsx/.xls/.csv file into recipients.
 * Sheets whose name contains "committee" are committee members; other sheets
 * need a Category column. The "Instructions" sheet is skipped.
 * @returns {Promise<{recipients: object[], errors: string[]}>}
 */
export async function parseRecipientsFile(file) {
  const XLSX = await import("xlsx")
  const wb = XLSX.read(await file.arrayBuffer(), { type: "array" })
  const recipients = []
  const errors = []

  for (const sheetName of wb.SheetNames) {
    if (/instruction/i.test(sheetName)) continue
    const committeeSheet = /committee/i.test(sheetName)
    const rows = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { defval: "", raw: false })
    rows.forEach((raw, i) => {
      const row = Object.fromEntries(Object.entries(raw).map(([k, v]) => [key(k), v]))
      const rowNo = i + 2 // header is row 1
      const name = pick(row, "name", "fullname", "nameoncertificate")
      const email = pick(row, "email", "emailid", "emailaddress", "mail").toLowerCase()
      const affiliation = pick(row, "affiliation", "organization", "organisation", "institution")
      if (!name && !email) return // blank line
      const where = `${sheetName} row ${rowNo}`
      if (!name) return errors.push(`${where}: missing Name`)
      if (email && !EMAIL_RE.test(email)) errors.push(`${where}: "${email}" is not a valid email (kept without email)`)

      let category
      let roleTitle
      if (committeeSheet) {
        category = COMMITTEE_CATEGORY
        roleTitle = pick(row, "committeerole", "role", "roletitle", "designation", "position")
      } else {
        const rawCat = pick(row, "category", "type", "speakercategory")
        category = findCategory(rawCat)
        if (!category) return errors.push(`${where}: unknown Category "${rawCat || "(empty)"}"`)
        roleTitle = pick(row, "roletitle", "role", "committeerole")
      }
      recipients.push({
        name,
        email: EMAIL_RE.test(email) ? email : "",
        category: category.label,
        roleTitle,
        affiliation,
      })
    })
  }

  if (!recipients.length && !errors.length) errors.push("No rows found. Use the template's column headers.")
  return { recipients, errors }
}
