"use client"

import { Suspense, useCallback, useEffect, useMemo, useRef, useState } from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { toast } from "sonner"
import { ArrowLeft, Download, FileArchive, Loader2, Mail, Palette, Save, Square, Users, Wand2 } from "lucide-react"
import pb from "@/lib/pocketbase"
import DesignPanel from "@/components/admin/certificates/DesignPanel"
import RecipientsPanel, { newRecipient } from "@/components/admin/certificates/RecipientsPanel"
import EmailUsage, { useEmailUsage } from "@/components/admin/certificates/EmailUsage"
import { findCategory } from "@/lib/certificates/constants"
import {
  buildAssets,
  downloadBlob,
  emailCertificates,
  issueCertificate,
  loadSettings,
  renderForRecipient,
  saveSettings,
  zipFiles,
} from "@/lib/certificates/client"
import { slugify } from "@/lib/certificates/format"

const SAMPLE = { key: "__sample", name: "Dr. Alexander Bull", category: "Keynote Speaker", roleTitle: "" }
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
const recipientsKey = (id) => `zep-cert-recipients:${id}`

function pbErrorMessage(err) {
  const fields = err?.response?.data || err?.data?.data
  const detail =
    fields && typeof fields === "object"
      ? Object.entries(fields)
          .map(([k, v]) => `${k}: ${v?.message || v}`)
          .join("; ")
      : ""
  if (err?.status === 400 && !detail) {
    // PocketBase answers a create/update blocked by the collection rule with a bare 400.
    return "PocketBase rejected the record (400). Check the conf_certificates Create rule allows admins and that the new fields exist."
  }
  return [err?.message || "Failed", detail].filter(Boolean).join(" — ")
}

function GeneratorStudio() {
  const searchParams = useSearchParams()
  const [conferences, setConferences] = useState([])
  const [confId, setConfId] = useState(searchParams.get("conference") || "")
  const [settings, setSettings] = useState(null)
  const [savedJson, setSavedJson] = useState("")
  const [recipients, setRecipients] = useState([])
  const [previewKey, setPreviewKey] = useState(null)
  const [tab, setTab] = useState("design")
  const [assets, setAssets] = useState(null)
  const [previewUrl, setPreviewUrl] = useState(null)
  const [previewError, setPreviewError] = useState(null)
  const [rendering, setRendering] = useState(false)
  const [running, setRunning] = useState(false)
  const [emailing, setEmailing] = useState(false)
  const [progress, setProgress] = useState({ done: 0, total: 0 })
  const stopRef = useRef(false)
  const [linkUser, setLinkUser] = useState(false)
  const emailUsage = useEmailUsage()
  const listConfRef = useRef(null) // conference the current recipient list belongs to

  const conference = conferences.find((c) => c.id === confId) || null

  useEffect(() => {
    pb.collection("Conference")
      .getFullList({ sort: "-date" })
      .then(setConferences)
      .catch((err) => toast.error(`Could not load conferences: ${err.message}`))
  }, [])

  // Load template + saved recipient list when the conference changes.
  useEffect(() => {
    if (!conference) return
    const s = loadSettings(conference)
    setSettings(s)
    setSavedJson(JSON.stringify(s))
    try {
      const saved = JSON.parse(localStorage.getItem(recipientsKey(conference.id)) || "[]")
      setRecipients(Array.isArray(saved) ? saved.map((r) => newRecipient({ ...r, status: "pending" })) : [])
    } catch {
      setRecipients([])
    }
    listConfRef.current = conference.id
    setPreviewKey(null)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [conference?.id])

  // Persist the recipient list (without PDFs) so a reload does not lose an import.
  // Depends on `recipients` only: on a conference switch the old list must not be
  // written under the new conference's key.
  useEffect(() => {
    if (!listConfRef.current) return
    const slim = recipients.map(({ name, email, category, roleTitle, affiliation }) => ({ name, email, category, roleTitle, affiliation }))
    try {
      localStorage.setItem(recipientsKey(listConfRef.current), JSON.stringify(slim))
    } catch {}
  }, [recipients])

  // Images only depend on logos + signatures.
  const assetKey = useMemo(
    () =>
      settings &&
      JSON.stringify({
        c: conference?.id,
        cpd: conference?.cpd_accredited,
        l: settings.logos,
        s: (settings.signatures || []).map((s) => [s.src, s.extract, s.threshold]),
      }),
    [settings, conference]
  )
  useEffect(() => {
    if (!assetKey || !conference) return
    let alive = true
    const t = setTimeout(() => {
      buildAssets(settings, conference).then((a) => alive && setAssets(a))
    }, 300)
    return () => {
      alive = false
      clearTimeout(t)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [assetKey])

  const previewRecipient = recipients.find((r) => r.key === previewKey) || recipients.find((r) => r.name.trim()) || SAMPLE

  // Live preview
  useEffect(() => {
    if (!settings || !conference || !assets) return
    let alive = true
    let url = null
    setRendering(true)
    const t = setTimeout(async () => {
      try {
        const bytes = await renderForRecipient({
          settings,
          conference,
          recipient: previewRecipient.name.trim() ? previewRecipient : { ...previewRecipient, name: SAMPLE.name },
          assets,
          certificateNo: "CERT-PREVIEW00000",
          verificationCode: "PREVIEW0",
        })
        if (!alive) return
        url = URL.createObjectURL(new Blob([bytes], { type: "application/pdf" }))
        setPreviewUrl(url)
        setPreviewError(null)
      } catch (err) {
        if (alive) setPreviewError(err.message)
      } finally {
        if (alive) setRendering(false)
      }
    }, 250)
    return () => {
      alive = false
      clearTimeout(t)
      if (url) setTimeout(() => URL.revokeObjectURL(url), 5000)
    }
  }, [settings, conference, assets, previewRecipient.name, previewRecipient.category, previewRecipient.roleTitle]) // eslint-disable-line react-hooks/exhaustive-deps

  const dirty = settings && JSON.stringify(settings) !== savedJson

  const persistSettings = useCallback(async () => {
    try {
      const where = await saveSettings(conference, settings)
      setSavedJson(JSON.stringify(settings))
      return where
    } catch (err) {
      toast.error(`Template not saved to the conference: ${err.message}`)
      return "error"
    }
  }, [conference, settings])

  async function handleSave() {
    const where = await persistSettings()
    if (where === "server") toast.success("Template saved to this conference")
    else if (where === "local") toast.success("Template saved in this browser", { description: "Add a certificate_settings JSON field to Conference to share it with other admins." })
  }

  const patchRow = (key, patch) => setRecipients((rs) => rs.map((r) => (r.key === key ? { ...r, ...patch } : r)))

  async function handleGenerate() {
    const rows = recipients.filter((r) => r.status !== "done")
    const target = rows.length ? rows : recipients
    if (!target.length) return toast.error("Add at least one recipient")

    const invalid = target.filter((r) => !r.name.trim() || !findCategory(r.category))
    invalid.forEach((r) => patchRow(r.key, { status: "error", error: !r.name.trim() ? "Name is required" : "Choose a category" }))
    const queue = target.filter((r) => !invalid.includes(r))
    if (!queue.length) return

    setRunning(true)
    stopRef.current = false
    setProgress({ done: 0, total: queue.length })
    await persistSettings()

    let freshAssets
    try {
      freshAssets = await buildAssets(settings, conference)
    } catch (err) {
      setRunning(false)
      return toast.error(`Images could not be prepared: ${err.message}`)
    }

    let done = 0
    let failed = 0
    const work = [...queue]
    const worker = async () => {
      while (work.length && !stopRef.current) {
        const r = work.shift()
        patchRow(r.key, { status: "working", error: null })
        try {
          const res = await issueCertificate({ settings, conference, recipient: r, assets: freshAssets, linkUser })
          patchRow(r.key, {
            status: "done",
            recordId: res.record.id,
            bytes: res.bytes,
            fileName: res.fileName,
            regenerated: res.regenerated,
            emailStatus: null,
          })
        } catch (err) {
          failed++
          patchRow(r.key, { status: "error", error: pbErrorMessage(err) })
        }
        setProgress({ done: ++done, total: queue.length })
      }
    }
    await Promise.all(Array.from({ length: 3 }, worker))
    setRunning(false)
    if (stopRef.current) toast.message(`Stopped after ${done} of ${queue.length}`)
    else if (failed) toast.error(`${done - failed} generated, ${failed} failed`, { description: "Hover a failed row to see why." })
    else toast.success(`${done} certificate${done === 1 ? "" : "s"} generated`)
  }

  const doneRows = recipients.filter((r) => r.status === "done" && r.bytes)
  const emailable = doneRows.filter((r) => EMAIL_RE.test(r.email || "") && r.emailStatus !== "sent")

  async function handleZip() {
    const blob = await zipFiles(doneRows.map((r) => ({ name: r.fileName, data: r.bytes })))
    downloadBlob(blob, `${slugify(conference?.short_form || "conference")}-certificates.zip`)
  }

  async function handleEmail() {
    if (!emailable.length) return
    const remaining = emailUsage.usage?.remaining ?? Infinity
    if (remaining <= 0) return toast.error("Daily email limit reached", { description: "Try again once the 24-hour window frees up." })
    const sendNow = emailable.slice(0, remaining)
    const later = emailable.length - sendNow.length
    const ok = window.confirm(
      `Email ${sendNow.length} certificate${sendNow.length === 1 ? "" : "s"} to the recipients' addresses now?\n\nEach person receives only their own certificate.` +
        (later ? `\n\nDaily limit: only ${sendNow.length} of ${emailable.length} can be sent today. The other ${later} stay unsent; send them tomorrow.` : "")
    )
    if (!ok) return
    setEmailing(true)
    const byId = new Map(sendNow.map((r) => [r.recordId, r.key]))
    const { results, usage } = await emailCertificates([...byId.keys()], (res, u) => {
      res.forEach((x) => patchRow(byId.get(x.id), x.ok ? { emailStatus: "sent", emailError: null } : { emailStatus: "error", emailError: x.error }))
      if (u) emailUsage.setUsage(u)
    })
    if (usage) emailUsage.setUsage(usage)
    else emailUsage.refresh()
    setEmailing(false)
    const sent = results.filter((x) => x.ok).length
    const limited = results.filter((x) => x.limited).length + later
    if (sent === results.length && !later) toast.success(`${sent} email${sent === 1 ? "" : "s"} sent`)
    else if (limited) toast.warning(`${sent} sent · ${limited} held back by the daily limit`, { description: "Send the rest tomorrow from here or from the Certificates list." })
    else toast.error(`${sent} sent, ${results.length - sent} failed`, { description: results.find((x) => !x.ok)?.error })
  }

  async function downloadPreview() {
    if (!previewUrl) return
    const blob = await fetch(previewUrl).then((r) => r.blob())
    downloadBlob(blob, `preview-${slugify(previewRecipient.name || "certificate")}.pdf`)
  }

  const pending = recipients.filter((r) => r.status !== "done").length

  return (
    <div className="space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-center gap-3">
        <Link
          href="/admin/certificates"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-500 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-400 dark:hover:bg-slate-800"
        >
          <ArrowLeft size={16} />
        </Link>
        <div className="min-w-0">
          <h1 className="text-lg font-bold text-slate-900 dark:text-white">Certificate generator</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">Speakers and committee members · one editable template per conference</p>
        </div>
        <div className="ml-auto flex w-full items-center gap-2 sm:w-auto">
          <select
            value={confId}
            onChange={(e) => setConfId(e.target.value)}
            disabled={running}
            className="w-full min-w-[280px] rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm font-medium text-slate-900 outline-none focus:border-cyan-500 focus:ring-2 focus:ring-cyan-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 sm:w-[360px]"
          >
            <option value="">Select a conference…</option>
            {conferences.map((c) => (
              <option key={c.id} value={c.id}>
                {c.short_form ? `${c.short_form} — ` : ""}
                {c.title}
                {c.date ? ` (${c.date.slice(0, 10)})` : ""}
              </option>
            ))}
          </select>
        </div>
      </div>

      {!conference || !settings ? (
        <div className="rounded-2xl border border-dashed border-slate-300 bg-white px-6 py-16 text-center dark:border-slate-700 dark:bg-slate-900">
          <Wand2 size={28} className="mx-auto mb-3 text-cyan-500" />
          <h2 className="text-base font-semibold text-slate-900 dark:text-white">Choose a conference to start</h2>
          <p className="mx-auto mt-1 max-w-md text-sm text-slate-500 dark:text-slate-400">
            Logos, CPD hours, dates and venue come from the conference record. You can then adjust colours, text and signatures, and add recipients.
          </p>
        </div>
      ) : (
        <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_minmax(0,1.35fr)]">
          {/* Left: editor */}
          <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center gap-1 border-b border-slate-100 px-3 pt-3 dark:border-slate-800">
              {[
                { k: "design", label: "Template design", icon: Palette },
                { k: "recipients", label: `Recipients (${recipients.length})`, icon: Users },
              ].map(({ k, label, icon: Icon }) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setTab(k)}
                  className={`-mb-px inline-flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-semibold transition ${
                    tab === k
                      ? "border-cyan-600 text-cyan-700 dark:text-cyan-400"
                      : "border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
                  }`}
                >
                  <Icon size={14} /> {label}
                </button>
              ))}
              {tab === "design" && (
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={!dirty}
                  className="mb-1 ml-auto inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-1.5 text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                >
                  <Save size={13} /> {dirty ? "Save template" : "Saved"}
                </button>
              )}
            </div>
            <div className="max-h-[calc(100vh-220px)] overflow-y-auto">
              {tab === "design" ? (
                <DesignPanel settings={settings} onChange={setSettings} conference={conference} />
              ) : (
                <RecipientsPanel
                  recipients={recipients}
                  setRecipients={setRecipients}
                  previewKey={previewKey}
                  setPreviewKey={setPreviewKey}
                  conference={conference}
                  locked={running}
                />
              )}
            </div>
          </div>

          {/* Right: preview + actions */}
          <div className="space-y-4 xl:sticky xl:top-4">
            <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center gap-2 border-b border-slate-100 px-4 py-2.5 dark:border-slate-800">
                <span className="text-sm font-semibold text-slate-900 dark:text-white">Preview</span>
                <span className="truncate text-xs text-slate-500 dark:text-slate-400">
                  {previewRecipient === SAMPLE ? "sample recipient" : previewRecipient.name}
                </span>
                {rendering && <Loader2 size={13} className="animate-spin text-cyan-600" />}
                <button
                  type="button"
                  onClick={downloadPreview}
                  disabled={!previewUrl}
                  className="ml-auto inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-slate-500 hover:bg-slate-100 disabled:opacity-40 dark:hover:bg-slate-800"
                >
                  <Download size={12} /> PDF
                </button>
              </div>
              <div className="relative aspect-[297/210] w-full bg-slate-100 dark:bg-slate-800">
                {previewError ? (
                  <div className="absolute inset-0 flex items-center justify-center p-6 text-center text-sm text-rose-600">{previewError}</div>
                ) : previewUrl ? (
                  <iframe key={previewUrl} title="Certificate preview" src={`${previewUrl}#toolbar=0&navpanes=0&view=Fit`} className="absolute inset-0 h-full w-full border-0" />
                ) : (
                  <div className="absolute inset-0 flex items-center justify-center text-slate-400">
                    <Loader2 size={20} className="animate-spin" />
                  </div>
                )}
              </div>
            </div>

            <div className="rounded-2xl border border-slate-200 bg-white p-4 shadow-sm dark:border-slate-800 dark:bg-slate-900">
              {running ? (
                <div>
                  <div className="mb-2 flex items-center justify-between text-sm">
                    <span className="font-semibold text-slate-900 dark:text-white">
                      Generating {progress.done} / {progress.total}
                    </span>
                    <button
                      type="button"
                      onClick={() => (stopRef.current = true)}
                      className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-rose-600 hover:bg-rose-50 dark:hover:bg-rose-500/10"
                    >
                      <Square size={11} /> Stop
                    </button>
                  </div>
                  <div className="h-2 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                    <div className="h-full rounded-full bg-cyan-600 transition-all" style={{ width: `${progress.total ? (progress.done / progress.total) * 100 : 0}%` }} />
                  </div>
                </div>
              ) : (
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleGenerate}
                    disabled={!recipients.length || emailing}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-cyan-600 px-4 py-2 text-sm font-semibold text-white transition hover:bg-cyan-700 disabled:opacity-50"
                  >
                    <Wand2 size={15} />
                    {pending ? `Generate ${pending} certificate${pending === 1 ? "" : "s"}` : recipients.length ? "Regenerate all" : "Generate"}
                  </button>
                  <button
                    type="button"
                    onClick={handleZip}
                    disabled={!doneRows.length}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3.5 py-2 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                  >
                    <FileArchive size={15} /> Download ZIP{doneRows.length ? ` (${doneRows.length})` : ""}
                  </button>
                  <button
                    type="button"
                    onClick={handleEmail}
                    disabled={!emailable.length || emailing}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-200 bg-emerald-50 px-3.5 py-2 text-sm font-semibold text-emerald-700 hover:bg-emerald-100 disabled:opacity-40 dark:border-emerald-500/30 dark:bg-emerald-500/10 dark:text-emerald-300"
                  >
                    {emailing ? <Loader2 size={15} className="animate-spin" /> : <Mail size={15} />}
                    Email{emailable.length ? ` ${emailable.length}` : ""} recipient{emailable.length === 1 ? "" : "s"}
                  </button>
                </div>
              )}
              <EmailUsage {...emailUsage} onRefresh={emailUsage.refresh} className="mt-3 border-t border-slate-100 pt-3 dark:border-slate-800" />
              <label className="mt-3 flex items-start gap-2 text-xs text-slate-600 dark:text-slate-300">
                <input
                  type="checkbox"
                  className="mt-0.5 h-4 w-4 accent-cyan-600"
                  checked={linkUser}
                  disabled={running}
                  onChange={(e) => setLinkUser(e.target.checked)}
                />
                <span>
                  Link to user accounts (optional)
                  <span className="block text-[11px] text-slate-400 dark:text-slate-500">
                    If a website user has the same email, the certificate also appears in their dashboard. Off: certificates are stored without a user.
                  </span>
                </span>
              </label>
              <p className="mt-3 text-[11px] leading-relaxed text-slate-400 dark:text-slate-500">
                Generating saves each PDF to conf_certificates. Generating again for the same conference, name, email and category replaces the PDF and keeps the certificate number. Issued certificates can be downloaded or emailed later from the Certificates list.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}

export default function CertificateGeneratorPage() {
  return (
    <Suspense fallback={null}>
      <GeneratorStudio />
    </Suspense>
  )
}
