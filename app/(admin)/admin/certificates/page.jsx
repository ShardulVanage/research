"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { toast } from "sonner"
import { Award, ChevronLeft, ChevronRight, ExternalLink, FileArchive, Loader2, Mail, Search, Trash2, Wand2 } from "lucide-react"
import pb from "@/lib/pocketbase"
import { ALL_CATEGORIES, categoryByType } from "@/lib/certificates/constants"
import { CERT_COLLECTION, certificatePdfUrl, downloadBlob, emailCertificates, zipRecords } from "@/lib/certificates/client"
import { slugify } from "@/lib/certificates/format"
import EmailUsage, { useEmailUsage } from "@/components/admin/certificates/EmailUsage"

const PER_PAGE = 20
const selectCls =
  "rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-800 outline-none focus:border-cyan-500 focus:ring-2 focus:ring-cyan-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
const btnCls =
  "inline-flex items-center gap-1.5 rounded-lg border px-3 py-2 text-xs font-semibold transition disabled:cursor-not-allowed disabled:opacity-40"

function useDebounced(value, ms = 300) {
  const [v, setV] = useState(value)
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms)
    return () => clearTimeout(t)
  }, [value, ms])
  return v
}

export default function AdminCertificatesPage() {
  const [conferences, setConferences] = useState([])
  const [confId, setConfId] = useState("")
  const [type, setType] = useState("")
  const [search, setSearch] = useState("")
  const q = useDebounced(search.trim())
  const [page, setPage] = useState(1)
  const [data, setData] = useState({ items: [], totalItems: 0, totalPages: 1 })
  const [loading, setLoading] = useState(true)
  const [selected, setSelected] = useState(() => new Map()) // id -> record
  const [busy, setBusy] = useState(null) // "zip" | "email" | "delete"
  const [busyText, setBusyText] = useState("")
  const [reloadTick, setReloadTick] = useState(0)
  const emailUsage = useEmailUsage()

  useEffect(() => {
    pb.collection("Conference")
      .getFullList({ sort: "-date", fields: "id,title,short_form,date" })
      .then(setConferences)
      .catch(() => {})
  }, [])

  const filter = useMemo(() => {
    const parts = []
    const params = {}
    if (confId) {
      parts.push("conference = {:conf}")
      params.conf = confId
    }
    if (type) {
      parts.push("certificate_type = {:type}")
      params.type = type
    }
    if (q) {
      parts.push("(name_on_certificate ~ {:q} || recipient_email ~ {:q} || certificate_no ~ {:q} || user.name ~ {:q})")
      params.q = q
    }
    return parts.length ? pb.filter(parts.join(" && "), params) : ""
  }, [confId, type, q])

  useEffect(() => setPage(1), [filter])

  useEffect(() => {
    let alive = true
    setLoading(true)
    pb.collection(CERT_COLLECTION)
      .getList(page, PER_PAGE, { sort: "-created", filter, expand: "user,conference" })
      .then((res) => alive && setData(res))
      .catch((err) => {
        if (!alive) return
        setData({ items: [], totalItems: 0, totalPages: 1 })
        toast.error(`Could not load certificates: ${err.message}`)
      })
      .finally(() => alive && setLoading(false))
    return () => {
      alive = false
    }
  }, [page, filter, reloadTick])

  const reload = () => setReloadTick((t) => t + 1)
  const allOnPageSelected = data.items.length > 0 && data.items.every((r) => selected.has(r.id))

  function toggle(record) {
    setSelected((m) => {
      const n = new Map(m)
      n.has(record.id) ? n.delete(record.id) : n.set(record.id, record)
      return n
    })
  }
  function togglePage() {
    setSelected((m) => {
      const n = new Map(m)
      if (allOnPageSelected) data.items.forEach((r) => n.delete(r.id))
      else data.items.forEach((r) => n.set(r.id, r))
      return n
    })
  }

  // Selected records, or every record matching the filters when nothing is selected.
  async function targetRecords() {
    if (selected.size) return [...selected.values()]
    return pb.collection(CERT_COLLECTION).getFullList({ sort: "-created", filter, expand: "user,conference" })
  }

  const scopeLabel = selected.size ? `${selected.size} selected` : `all ${data.totalItems}`

  async function handleZip() {
    setBusy("zip")
    try {
      const records = await targetRecords()
      const withPdf = records.filter((r) => r.pdf)
      if (!withPdf.length) return toast.error("No PDFs to download")
      const blob = await zipRecords(withPdf, (n) => setBusyText(`${n}/${withPdf.length}`))
      const conf = conferences.find((c) => c.id === confId)
      downloadBlob(blob, `${slugify(conf?.short_form || "zep")}-certificates.zip`)
    } catch (err) {
      toast.error(`ZIP failed: ${err.message}`)
    } finally {
      setBusy(null)
      setBusyText("")
    }
  }

  async function handleEmail(records) {
    setBusy("email")
    try {
      const list = records || (await targetRecords())
      const sendable = list.filter((r) => r.pdf && (r.recipient_email || r.expand?.user?.email))
      const skipped = list.length - sendable.length
      if (!sendable.length) return toast.error("None of these certificates has a recipient email and PDF")
      const remaining = emailUsage.usage?.remaining ?? Infinity
      if (remaining <= 0) return toast.error("Daily email limit reached", { description: "Try again once the 24-hour window frees up." })
      const sendNow = sendable.slice(0, remaining)
      const later = sendable.length - sendNow.length
      const already = sendNow.filter((r) => r.emailed_at).length
      const msg =
        `Email ${sendNow.length} certificate${sendNow.length === 1 ? "" : "s"} to the recipients now?` +
        (already ? `\n\n${already} of them were emailed before and will be sent again.` : "") +
        (skipped ? `\n\n${skipped} without an email address or PDF will be skipped.` : "") +
        (later ? `\n\nDaily limit: ${later} more will not be sent today.` : "")
      if (!window.confirm(msg)) return
      const { results, usage } = await emailCertificates(
        sendNow.map((r) => r.id),
        (res, u) => {
          setBusyText(`${res.length}/${sendNow.length}`)
          if (u) emailUsage.setUsage(u)
        }
      )
      if (usage) emailUsage.setUsage(usage)
      else emailUsage.refresh()
      const sent = results.filter((r) => r.ok).length
      const limited = results.filter((r) => r.limited).length + later
      if (sent === results.length && !later) toast.success(`${sent} email${sent === 1 ? "" : "s"} sent`)
      else if (limited) toast.warning(`${sent} sent · ${limited} held back by the daily limit`, { description: "Filter by “Not sent” tomorrow and send the rest." })
      else toast.error(`${sent} sent, ${results.length - sent} failed`, { description: results.find((r) => !r.ok)?.error })
      reload()
    } catch (err) {
      toast.error(err.message)
    } finally {
      setBusy(null)
      setBusyText("")
    }
  }

  async function handleDelete() {
    if (!selected.size) return
    if (!window.confirm(`Delete ${selected.size} certificate${selected.size === 1 ? "" : "s"}? Their verification links stop working.`)) return
    setBusy("delete")
    let failed = 0
    for (const id of selected.keys()) {
      await pb.collection(CERT_COLLECTION).delete(id).catch(() => failed++)
    }
    setBusy(null)
    setSelected(new Map())
    if (failed) toast.error(`${failed} could not be deleted`, { description: "Check the conf_certificates delete rule allows admins." })
    else toast.success("Deleted")
    reload()
  }

  const from = data.totalItems ? (page - 1) * PER_PAGE + 1 : 0

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3">
        <div className="min-w-0">
          <h1 className="text-lg font-bold text-slate-900 dark:text-white">Certificates</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">Speaker and committee certificates issued by ZEP Research</p>
        </div>
        <Link
          href={`/admin/certificates/generate${confId ? `?conference=${confId}` : ""}`}
          className="ml-auto inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 px-4 py-2 text-sm font-semibold text-white no-underline transition hover:bg-cyan-700"
        >
          <Wand2 size={15} /> Generate certificates
        </Link>
      </div>

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
        {/* Filters */}
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 px-4 py-3 dark:border-slate-800">
          <select className={selectCls + " max-w-[320px]"} value={confId} onChange={(e) => setConfId(e.target.value)}>
            <option value="">All conferences</option>
            {conferences.map((c) => (
              <option key={c.id} value={c.id}>
                {c.short_form ? `${c.short_form} — ` : ""}
                {c.title}
              </option>
            ))}
          </select>
          <select className={selectCls} value={type} onChange={(e) => setType(e.target.value)}>
            <option value="">All categories</option>
            {ALL_CATEGORIES.map((c) => (
              <option key={c.type} value={c.type}>{c.label}</option>
            ))}
          </select>
          <div className="relative min-w-[220px] flex-1">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search name, email or certificate no."
              className={selectCls + " w-full pl-8"}
            />
          </div>
        </div>

        <EmailUsage {...emailUsage} onRefresh={emailUsage.refresh} className="border-b border-slate-100 px-4 py-2.5 dark:border-slate-800" />

        {/* Bulk actions */}
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-100 bg-slate-50/60 px-4 py-2.5 dark:border-slate-800 dark:bg-slate-800/30">
          <span className="mr-1 text-xs text-slate-500 dark:text-slate-400">
            Actions apply to <strong className="text-slate-700 dark:text-slate-200">{scopeLabel}</strong>
            {selected.size > 0 && (
              <button type="button" onClick={() => setSelected(new Map())} className="ml-2 text-cyan-700 hover:underline dark:text-cyan-400">
                clear
              </button>
            )}
          </span>
          <button type="button" onClick={handleZip} disabled={!!busy || !data.totalItems} className={btnCls + " border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"}>
            {busy === "zip" ? <Loader2 size={13} className="animate-spin" /> : <FileArchive size={13} />}
            {busy === "zip" && busyText ? `Zipping ${busyText}` : "Download ZIP"}
          </button>
          <button type="button" onClick={() => handleEmail()} disabled={!!busy || !data.totalItems} className={btnCls + " border-emerald-200 bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300"}>
            {busy === "email" ? <Loader2 size={13} className="animate-spin" /> : <Mail size={13} />}
            {busy === "email" && busyText ? `Sending ${busyText}` : "Send by email"}
          </button>
          <button type="button" onClick={handleDelete} disabled={!!busy || !selected.size} className={btnCls + " ml-auto border-transparent text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10"}>
            {busy === "delete" ? <Loader2 size={13} className="animate-spin" /> : <Trash2 size={13} />} Delete selected
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[860px] text-sm">
            <thead>
              <tr className="border-b border-slate-100 text-left text-[11px] uppercase tracking-wider text-slate-400 dark:border-slate-800">
                <th className="w-10 px-4 py-2.5">
                  <input type="checkbox" className="h-4 w-4 accent-cyan-600" checked={allOnPageSelected} onChange={togglePage} aria-label="Select page" />
                </th>
                <th className="px-2 py-2.5 font-semibold">Recipient</th>
                <th className="px-2 py-2.5 font-semibold">Role</th>
                <th className="px-2 py-2.5 font-semibold">Conference</th>
                <th className="px-2 py-2.5 font-semibold">Certificate No.</th>
                <th className="px-2 py-2.5 font-semibold">Email</th>
                <th className="px-4 py-2.5 text-right font-semibold">Actions</th>
              </tr>
            </thead>
            <tbody>
              {loading ? (
                Array.from({ length: 6 }).map((_, i) => (
                  <tr key={i} className="border-b border-slate-50 dark:border-slate-800/60">
                    <td colSpan={7} className="px-4 py-3">
                      <div className="h-5 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
                    </td>
                  </tr>
                ))
              ) : data.items.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-4 py-14 text-center">
                    <Award size={26} className="mx-auto mb-2 text-slate-300 dark:text-slate-600" />
                    <div className="text-sm font-medium text-slate-700 dark:text-slate-200">No certificates found</div>
                    <div className="mt-1 text-xs text-slate-400">Use “Generate certificates” to issue speaker and committee certificates.</div>
                  </td>
                </tr>
              ) : (
                data.items.map((r) => {
                  const cat = categoryByType(r.certificate_type)
                  const email = r.recipient_email || r.expand?.user?.email || ""
                  const pdfUrl = certificatePdfUrl(r)
                  return (
                    <tr key={r.id} className={`border-b border-slate-50 transition hover:bg-slate-50/70 dark:border-slate-800/60 dark:hover:bg-slate-800/30 ${selected.has(r.id) ? "bg-cyan-50/50 dark:bg-cyan-500/5" : ""}`}>
                      <td className="px-4 py-3">
                        <input type="checkbox" className="h-4 w-4 accent-cyan-600" checked={selected.has(r.id)} onChange={() => toggle(r)} aria-label="Select" />
                      </td>
                      <td className="px-2 py-3">
                        <div className="font-semibold text-slate-900 dark:text-slate-100">{r.name_on_certificate || r.expand?.user?.name || "—"}</div>
                        <div className="text-xs text-slate-400">{email || "no email"}</div>
                      </td>
                      <td className="px-2 py-3">
                        <div className="text-slate-800 dark:text-slate-200">{r.role_title || cat?.label || r.certificate_type || "—"}</div>
                        {r.role_title && cat && <div className="text-xs text-slate-400">{cat.label}</div>}
                      </td>
                      <td className="px-2 py-3 text-slate-600 dark:text-slate-300">{r.expand?.conference?.short_form || r.expand?.conference?.title || "—"}</td>
                      <td className="px-2 py-3 font-mono text-xs text-slate-600 dark:text-slate-300">{r.certificate_no}</td>
                      <td className="px-2 py-3">
                        {r.emailed_at ? (
                          <span className="rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-medium text-emerald-700 dark:bg-emerald-500/10 dark:text-emerald-300">
                            Sent {new Date(r.emailed_at).toLocaleDateString("en-GB", { day: "numeric", month: "short" })}
                          </span>
                        ) : (
                          <span className="rounded-full bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-500 dark:bg-slate-800 dark:text-slate-400">Not sent</span>
                        )}
                      </td>
                      <td className="px-4 py-3">
                        <div className="flex items-center justify-end gap-1">
                          {pdfUrl && (
                            <a href={pdfUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-slate-600 no-underline hover:bg-slate-100 dark:text-slate-300 dark:hover:bg-slate-800">
                              <ExternalLink size={12} /> PDF
                            </a>
                          )}
                          <button
                            type="button"
                            disabled={!!busy || !email || !pdfUrl}
                            onClick={() => handleEmail([r])}
                            className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-emerald-700 hover:bg-emerald-50 disabled:opacity-30 dark:text-emerald-400 dark:hover:bg-emerald-500/10"
                          >
                            <Mail size={12} /> Email
                          </button>
                        </div>
                      </td>
                    </tr>
                  )
                })
              )}
            </tbody>
          </table>
        </div>

        {data.totalPages > 1 && (
          <div className="flex items-center justify-between px-4 py-3 text-xs text-slate-500">
            <span>
              {from}–{Math.min(page * PER_PAGE, data.totalItems)} of {data.totalItems}
            </span>
            <div className="flex items-center gap-1">
              <button type="button" onClick={() => setPage((p) => Math.max(1, p - 1))} disabled={page === 1} className="rounded-md border border-slate-200 p-1.5 disabled:opacity-40 dark:border-slate-700">
                <ChevronLeft size={14} />
              </button>
              <span className="px-2">
                Page {page} / {data.totalPages}
              </span>
              <button type="button" onClick={() => setPage((p) => Math.min(data.totalPages, p + 1))} disabled={page === data.totalPages} className="rounded-md border border-slate-200 p-1.5 disabled:opacity-40 dark:border-slate-700">
                <ChevronRight size={14} />
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  )
}
