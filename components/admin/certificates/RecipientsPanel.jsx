"use client"

import { useRef, useState } from "react"
import { AlertTriangle, CheckCircle2, Eye, FileSpreadsheet, Loader2, Mail, Plus, Trash2, Upload, XCircle } from "lucide-react"
import { COMMITTEE_CATEGORY, SPEAKER_CATEGORIES, findCategory, isCommittee } from "@/lib/certificates/constants"
import { downloadExcelTemplate, parseRecipientsFile } from "@/lib/certificates/excel"
import { inputCls } from "./DesignPanel"

let seq = 0
export const newRecipient = (data = {}) => ({
  key: `r${Date.now().toString(36)}${seq++}`,
  name: "",
  email: "",
  category: SPEAKER_CATEGORIES[4].label, // Keynote Speaker
  roleTitle: "",
  affiliation: "",
  status: "pending",
  ...data,
})

function StatusBadge({ r }) {
  if (r.status === "working")
    return <span className="inline-flex items-center gap-1 text-xs text-cyan-600"><Loader2 size={12} className="animate-spin" /> Generating</span>
  if (r.status === "error")
    return <span className="inline-flex items-center gap-1 text-xs text-rose-600" title={r.error}><XCircle size={12} /> Failed</span>
  if (r.status === "done") {
    if (r.emailStatus === "sent") return <span className="inline-flex items-center gap-1 text-xs text-emerald-600"><Mail size={12} /> Emailed</span>
    if (r.emailStatus === "error") return <span className="inline-flex items-center gap-1 text-xs text-amber-600" title={r.emailError}><AlertTriangle size={12} /> Email failed</span>
    return <span className="inline-flex items-center gap-1 text-xs text-emerald-600"><CheckCircle2 size={12} /> {r.regenerated ? "Regenerated" : "Generated"}</span>
  }
  return <span className="text-xs text-slate-400">Pending</span>
}

export default function RecipientsPanel({ recipients, setRecipients, previewKey, setPreviewKey, conference, locked }) {
  const fileRef = useRef(null)
  const [importing, setImporting] = useState(false)
  const [importMsg, setImportMsg] = useState(null)

  const update = (key, patch) =>
    setRecipients((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch, status: "pending", error: null, emailStatus: null } : r)))

  async function importFile(file) {
    if (!file) return
    setImporting(true)
    setImportMsg(null)
    try {
      const { recipients: rows, errors } = await parseRecipientsFile(file)
      setRecipients((rs) => [...rs.filter((r) => r.name.trim()), ...rows.map((r) => newRecipient(r))])
      setImportMsg({ count: rows.length, errors, file: file.name })
    } catch (err) {
      setImportMsg({ count: 0, errors: [err.message || "Could not read the file"], file: file.name })
    } finally {
      setImporting(false)
      if (fileRef.current) fileRef.current.value = ""
    }
  }

  const speakers = recipients.filter((r) => !isCommittee(findCategory(r.category))).length

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-5 py-4 dark:border-slate-800">
        <button
          type="button"
          disabled={locked}
          onClick={() => setRecipients((rs) => [...rs, newRecipient()])}
          className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-cyan-700 disabled:opacity-50"
        >
          <Plus size={13} /> Add recipient
        </button>
        <input ref={fileRef} type="file" accept=".xlsx,.xls,.csv" className="hidden" onChange={(e) => importFile(e.target.files?.[0])} />
        <button
          type="button"
          disabled={locked || importing}
          onClick={() => fileRef.current?.click()}
          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          {importing ? <Loader2 size={13} className="animate-spin" /> : <Upload size={13} />} Import Excel / CSV
        </button>
        <button
          type="button"
          onClick={() => downloadExcelTemplate(conference)}
          className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold text-cyan-700 hover:bg-cyan-50 dark:text-cyan-400 dark:hover:bg-cyan-500/10"
        >
          <FileSpreadsheet size={13} /> Download template
        </button>
        {recipients.length > 0 && (
          <button
            type="button"
            disabled={locked}
            onClick={() => window.confirm("Remove all recipients from this list?") && setRecipients([])}
            className="ml-auto inline-flex items-center gap-1 text-xs font-medium text-slate-400 hover:text-rose-600 disabled:opacity-50"
          >
            <Trash2 size={12} /> Clear list
          </button>
        )}
      </div>

      {importMsg && (
        <div className={`mx-5 mt-4 rounded-lg px-3.5 py-2.5 text-xs ${importMsg.errors.length ? "bg-amber-50 text-amber-800 dark:bg-amber-500/10 dark:text-amber-300" : "bg-emerald-50 text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300"}`}>
          <div className="font-semibold">
            Imported {importMsg.count} recipient{importMsg.count === 1 ? "" : "s"} from {importMsg.file}
            {importMsg.errors.length ? ` · ${importMsg.errors.length} row${importMsg.errors.length === 1 ? "" : "s"} need attention` : ""}
          </div>
          {importMsg.errors.length > 0 && (
            <ul className="mt-1 max-h-28 list-disc overflow-auto pl-4">
              {importMsg.errors.map((e, i) => <li key={i}>{e}</li>)}
            </ul>
          )}
        </div>
      )}

      {recipients.length === 0 ? (
        <div className="px-5 py-10 text-center">
          <FileSpreadsheet size={28} className="mx-auto mb-2 text-slate-300 dark:text-slate-600" />
          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">No recipients yet</p>
          <p className="mx-auto mt-1 max-w-sm text-xs text-slate-400">
            Add speakers and committee members one by one, or download the Excel template, fill the Speakers and Committee sheets, and import it.
          </p>
        </div>
      ) : (
        <>
          <div className="px-5 pt-3 text-xs text-slate-400">
            {recipients.length} recipient{recipients.length === 1 ? "" : "s"} · {speakers} speaker{speakers === 1 ? "" : "s"} · {recipients.length - speakers} committee
          </div>
          <div className="space-y-2 px-5 py-3">
            {recipients.map((r) => {
              const cat = findCategory(r.category)
              const committee = isCommittee(cat)
              const active = previewKey === r.key
              return (
                <div
                  key={r.key}
                  className={`rounded-xl border p-3 transition ${active ? "border-cyan-400 bg-cyan-50/40 dark:border-cyan-600 dark:bg-cyan-500/5" : "border-slate-200 dark:border-slate-700"}`}
                >
                  <div className="grid gap-2 sm:grid-cols-2">
                    <input className={inputCls} placeholder="Name as printed (Dr. / Prof. …)" value={r.name} disabled={locked} onChange={(e) => update(r.key, { name: e.target.value })} />
                    <input className={inputCls} type="email" placeholder="Email (for sending)" value={r.email} disabled={locked} onChange={(e) => update(r.key, { email: e.target.value.trim() })} />
                    <select className={inputCls} value={cat?.label || ""} disabled={locked} onChange={(e) => update(r.key, { category: e.target.value })}>
                      {!cat && <option value="">Choose category…</option>}
                      <optgroup label="Speakers">
                        {SPEAKER_CATEGORIES.map((c) => <option key={c.type} value={c.label}>{c.label}</option>)}
                      </optgroup>
                      <optgroup label="Committee">
                        <option value={COMMITTEE_CATEGORY.label}>{COMMITTEE_CATEGORY.label}</option>
                      </optgroup>
                    </select>
                    <input
                      className={inputCls}
                      placeholder={committee ? "Committee role, e.g. Advisory Board Member" : `Role printed (default: ${cat?.label || "category"})`}
                      value={r.roleTitle}
                      disabled={locked}
                      onChange={(e) => update(r.key, { roleTitle: e.target.value })}
                    />
                  </div>
                  <div className="mt-2 flex items-center gap-3">
                    <StatusBadge r={r} />
                    {r.status === "error" && <span className="min-w-0 truncate text-xs text-rose-500" title={r.error}>{r.error}</span>}
                    {r.status === "done" && r.emailStatus === "error" && <span className="min-w-0 truncate text-xs text-amber-600" title={r.emailError}>{r.emailError}</span>}
                    <div className="ml-auto flex items-center gap-1">
                      <button
                        type="button"
                        onClick={() => setPreviewKey(r.key)}
                        className={`inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium ${active ? "text-cyan-700 dark:text-cyan-400" : "text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"}`}
                      >
                        <Eye size={12} /> Preview
                      </button>
                      <button
                        type="button"
                        disabled={locked}
                        onClick={() => setRecipients((rs) => rs.filter((x) => x.key !== r.key))}
                        className="rounded-md p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 disabled:opacity-50 dark:hover:bg-rose-500/10"
                        title="Remove"
                      >
                        <Trash2 size={13} />
                      </button>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>
        </>
      )}
    </div>
  )
}
