"use client"

import { useEffect, useRef, useState } from "react"
import { ArrowDown, ArrowUp, ImagePlus, Plus, RotateCcw, Trash2, Wand2 } from "lucide-react"
import { DEFAULT_SETTINGS, MAX_SIGNATURES, SIGNATURE_LIBRARY, THEME_PRESETS } from "@/lib/certificates/constants"
import { certificateVariables } from "@/lib/certificates/format"
import { imageFileToDataUrl, preparedImageUrl } from "@/lib/certificates/images"
import { conferenceLogoFiles } from "@/lib/certificates/client"
import pb from "@/lib/pocketbase"

export const inputCls =
  "w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 outline-none transition focus:border-cyan-500 focus:ring-2 focus:ring-cyan-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:focus:ring-cyan-500/20"
const labelCls = "mb-1 block text-xs font-medium text-slate-600 dark:text-slate-400"

function Section({ title, children, action }) {
  return (
    <section className="border-b border-slate-100 px-5 py-5 last:border-b-0 dark:border-slate-800">
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">{title}</h3>
        {action}
      </div>
      {children}
    </section>
  )
}

function Field({ label, hint, children }) {
  return (
    <label className="block">
      <span className={labelCls}>{label}</span>
      {children}
      {hint && <span className="mt-1 block text-[11px] leading-snug text-slate-400 dark:text-slate-500">{hint}</span>}
    </label>
  )
}

function Toggle({ checked, onChange, label, hint, disabled }) {
  return (
    <label className={`flex items-start gap-3 py-1.5 ${disabled ? "opacity-50" : "cursor-pointer"}`}>
      <input
        type="checkbox"
        className="mt-0.5 h-4 w-4 accent-cyan-600"
        checked={!!checked}
        disabled={disabled}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>
        <span className="block text-sm text-slate-800 dark:text-slate-200">{label}</span>
        {hint && <span className="block text-[11px] text-slate-400 dark:text-slate-500">{hint}</span>}
      </span>
    </label>
  )
}

function ColorInput({ label, value, onChange }) {
  return (
    <label className="flex items-center gap-2 rounded-lg border border-slate-200 px-2 py-1.5 dark:border-slate-700">
      <input type="color" value={value} onChange={(e) => onChange(e.target.value)} className="h-7 w-7 cursor-pointer rounded border-0 bg-transparent p-0" />
      <span className="min-w-0">
        <span className="block text-[11px] text-slate-500 dark:text-slate-400">{label}</span>
        <span className="block font-mono text-xs text-slate-800 dark:text-slate-200">{value}</span>
      </span>
    </label>
  )
}

function SignatureThumb({ sig }) {
  const [url, setUrl] = useState(null)
  const [failed, setFailed] = useState(false)
  useEffect(() => {
    if (!sig.src) return setUrl(null)
    let alive = true
    let created = null
    const t = setTimeout(() => {
      preparedImageUrl(sig.src, { maxSize: 500, extract: sig.extract !== false, threshold: sig.threshold ?? 200 })
        .then((u) => {
          created = u
          if (alive) {
            setUrl(u)
            setFailed(false)
          } else URL.revokeObjectURL(u)
        })
        .catch(() => alive && setFailed(true))
    }, 250)
    return () => {
      alive = false
      clearTimeout(t)
      if (created) URL.revokeObjectURL(created)
    }
  }, [sig.src, sig.extract, sig.threshold])

  return (
    <div
      className="flex h-20 w-full items-center justify-center rounded-lg border border-dashed border-slate-300 dark:border-slate-600"
      style={{ backgroundImage: "repeating-conic-gradient(#f1f5f9 0% 25%, #ffffff 0% 50%)", backgroundSize: "14px 14px" }}
    >
      {failed ? (
        <span className="text-xs text-rose-500">Image failed to load</span>
      ) : url ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={url} alt="" className="max-h-16 max-w-[90%] object-contain" />
      ) : (
        <span className="text-xs text-slate-400">{sig.src ? "Processing…" : "No signature image"}</span>
      )}
    </div>
  )
}

function SignatureCard({ sig, index, count, onChange, onRemove, onMove }) {
  const fileRef = useRef(null)
  const [busy, setBusy] = useState(false)
  const set = (patch) => onChange({ ...sig, ...patch })

  async function upload(file) {
    if (!file) return
    setBusy(true)
    try {
      set({ src: await imageFileToDataUrl(file), extract: true, library: null })
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="rounded-xl border border-slate-200 p-3 dark:border-slate-700">
      <div className="mb-2 flex items-center justify-between">
        <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">Signature {index + 1}</span>
        <div className="flex items-center gap-1">
          <button type="button" disabled={index === 0} onClick={() => onMove(-1)} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30 dark:hover:bg-slate-800" title="Move left">
            <ArrowUp size={14} />
          </button>
          <button type="button" disabled={index === count - 1} onClick={() => onMove(1)} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-700 disabled:opacity-30 dark:hover:bg-slate-800" title="Move right">
            <ArrowDown size={14} />
          </button>
          <button type="button" onClick={onRemove} className="rounded p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-500/10" title="Remove signature">
            <Trash2 size={14} />
          </button>
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-[160px_minmax(0,1fr)]">
        <div className="space-y-2">
          <SignatureThumb sig={sig} />
          <input ref={fileRef} type="file" accept="image/*" className="hidden" onChange={(e) => upload(e.target.files?.[0])} />
          <button
            type="button"
            onClick={() => fileRef.current?.click()}
            disabled={busy}
            className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg border border-slate-200 px-2 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <ImagePlus size={13} /> {busy ? "Reading…" : "Upload photo / scan"}
          </button>
          <select
            className={inputCls + " !py-1.5 text-xs"}
            value=""
            onChange={(e) => {
              const lib = SIGNATURE_LIBRARY.find((l) => l.key === e.target.value)
              if (lib) set({ src: lib.src, name: lib.name, title: lib.title, subtitle: lib.subtitle, extract: true, threshold: 200 })
            }}
          >
            <option value="">Pick from library…</option>
            {SIGNATURE_LIBRARY.map((l) => (
              <option key={l.key} value={l.key}>{l.name}</option>
            ))}
          </select>
        </div>

        <div className="space-y-2">
          <input className={inputCls} placeholder="Name, e.g. Mrs. Priyanka Sahu" value={sig.name || ""} onChange={(e) => set({ name: e.target.value })} />
          <input className={inputCls} placeholder="Line 1, e.g. Director," value={sig.title || ""} onChange={(e) => set({ title: e.target.value })} />
          <input className={inputCls} placeholder="Line 2, e.g. Zep Research, India" value={sig.subtitle || ""} onChange={(e) => set({ subtitle: e.target.value })} />
          <label className="flex items-center gap-2 pt-1 text-xs text-slate-700 dark:text-slate-300">
            <input type="checkbox" className="h-4 w-4 accent-cyan-600" checked={sig.extract !== false} onChange={(e) => set({ extract: e.target.checked })} />
            <Wand2 size={13} className="text-cyan-600" /> Extract signature (remove paper background)
          </label>
          {sig.extract !== false && (
            <label className="block">
              <span className="flex justify-between text-[11px] text-slate-500 dark:text-slate-400">
                <span>Background removal strength</span>
                <span className="font-mono">{sig.threshold ?? 200}</span>
              </span>
              <input
                type="range"
                min={110}
                max={245}
                value={sig.threshold ?? 200}
                onChange={(e) => set({ threshold: Number(e.target.value) })}
                className="w-full accent-cyan-600"
              />
              <span className="block text-[11px] text-slate-400">Lower it if grey paper or shadows remain; raise it if thin strokes disappear.</span>
            </label>
          )}
        </div>
      </div>
    </div>
  )
}

export default function DesignPanel({ settings, onChange, conference }) {
  const set = (patch) => onChange({ ...settings, ...patch })
  const setTheme = (patch) => set({ theme: { ...settings.theme, ...patch, key: patch.key || "custom" } })
  const setLogos = (patch) => set({ logos: { ...settings.logos, ...patch } })
  const vars = certificateVariables({ settings: { ...settings, conferenceTitle: "", datesText: "", venueText: "" }, conference, recipient: null })
  const logoFiles = conferenceLogoFiles(conference)
  const sigs = settings.signatures || []

  const updateSig = (i, next) => set({ signatures: sigs.map((s, j) => (j === i ? next : s)) })
  const moveSig = (i, d) => {
    const next = [...sigs]
    const [x] = next.splice(i, 1)
    next.splice(i + d, 0, x)
    set({ signatures: next })
  }

  return (
    <div>
      <Section
        title="Colour theme"
        action={
          <button
            type="button"
            onClick={() => onChange({ ...DEFAULT_SETTINGS, signatures: settings.signatures })}
            className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-800 dark:hover:text-slate-200"
            title="Reset text, colours and logos (signatures are kept)"
          >
            <RotateCcw size={12} /> Reset design
          </button>
        }
      >
        <div className="mb-3 flex flex-wrap gap-2">
          {THEME_PRESETS.map((p) => (
            <button
              key={p.key}
              type="button"
              onClick={() => set({ theme: { ...p } })}
              className={`flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                settings.theme.key === p.key
                  ? "border-cyan-500 bg-cyan-50 text-cyan-700 dark:bg-cyan-500/10 dark:text-cyan-300"
                  : "border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
              }`}
            >
              <span className="flex">
                <span className="h-3.5 w-3.5 rounded-full border border-white" style={{ background: p.primary }} />
                <span className="-ml-1 h-3.5 w-3.5 rounded-full border border-white" style={{ background: p.accent }} />
              </span>
              {p.label}
            </button>
          ))}
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
          <ColorInput label="Primary" value={settings.theme.primary} onChange={(v) => setTheme({ primary: v })} />
          <ColorInput label="Accent / title" value={settings.theme.accent} onChange={(v) => setTheme({ accent: v })} />
          <ColorInput label="Signature line" value={settings.theme.line} onChange={(v) => setTheme({ line: v })} />
          <ColorInput label="Body text" value={settings.theme.text} onChange={(v) => setTheme({ text: v })} />
          <ColorInput label="Background" value={settings.theme.background} onChange={(v) => setTheme({ background: v })} />
        </div>
        <div className="mt-2">
          <Toggle checked={settings.decor} onChange={(v) => set({ decor: v })} label="Decorative waves on the right edge" />
        </div>
      </Section>

      <Section title="Logos">
        <Toggle
          checked={settings.logos.conference}
          onChange={(v) => setLogos({ conference: v })}
          disabled={!logoFiles.length}
          label="Conference logo"
          hint={logoFiles.length ? "From the conference's logo_with_conf_name" : "This conference has no logo_with_conf_name uploaded"}
        />
        {settings.logos.conference && logoFiles.length > 1 && (
          <div className="mb-2 ml-7 flex flex-wrap gap-2">
            {logoFiles.map((f) => {
              const active = (settings.logos.conferenceFile || logoFiles[0]) === f
              return (
                <button
                  type="button"
                  key={f}
                  onClick={() => setLogos({ conferenceFile: f })}
                  className={`rounded-lg border p-1.5 ${active ? "border-cyan-500 ring-2 ring-cyan-100" : "border-slate-200 dark:border-slate-700"}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={pb.files.getURL(conference, f, { thumb: "0x60" })} alt="" className="h-8 w-auto max-w-[120px] object-contain" />
                </button>
              )
            })}
          </div>
        )}
        <Toggle checked={settings.logos.zep} onChange={(v) => setLogos({ zep: v })} label="ZEP Research logo" />
        <div className="mt-2 grid gap-3 sm:grid-cols-2">
          <Field label="CPD accreditation badge" hint={`Conference record: ${conference?.cpd_accredited ? "CPD accredited" : "not CPD accredited"}`}>
            <select
              className={inputCls}
              value={String(settings.logos.cpd)}
              onChange={(e) => setLogos({ cpd: e.target.value === "auto" ? "auto" : e.target.value === "true" })}
            >
              <option value="auto">Auto (from conference)</option>
              <option value="true">Always show</option>
              <option value="false">Never show</option>
            </select>
          </Field>
          <Field label="CPD hours" hint="Printed as “14 CPD credit hours”">
            <input
              className={inputCls}
              value={settings.cpdHours}
              placeholder={conference?.cpd_hours ? String(conference.cpd_hours) : "e.g. 14"}
              onChange={(e) => set({ cpdHours: e.target.value })}
            />
          </Field>
        </div>
      </Section>

      <Section title="Heading">
        <div className="grid gap-3 sm:grid-cols-2">
          <Field label="Title">
            <input className={inputCls} value={settings.title} onChange={(e) => set({ title: e.target.value })} />
          </Field>
          <Field label="Subtitle">
            <input className={inputCls} value={settings.subtitle} onChange={(e) => set({ subtitle: e.target.value })} />
          </Field>
          <Field label="Ribbon label">
            <input className={inputCls} value={settings.presentedLabel} onChange={(e) => set({ presentedLabel: e.target.value })} />
          </Field>
        </div>
      </Section>

      <Section title="Body text">
        <div className="space-y-3">
          <Field label="Conference name" hint="Leave empty to use the conference title">
            <input className={inputCls} value={settings.conferenceTitle} placeholder={vars.conference} onChange={(e) => set({ conferenceTitle: e.target.value })} />
          </Field>
          <div className="grid gap-3 sm:grid-cols-2">
            <Field label="Dates" hint="Add an end_date field to Conference for multi-day ranges">
              <input className={inputCls} value={settings.datesText} placeholder={vars.dates || "e.g. 4th - 5th November, 2026"} onChange={(e) => set({ datesText: e.target.value })} />
            </Field>
            <Field label="Venue">
              <input className={inputCls} value={settings.venueText} placeholder={vars.venue || "e.g. Tokyo, Japan"} onChange={(e) => set({ venueText: e.target.value })} />
            </Field>
          </div>
          <Field label="Speaker certificates">
            <textarea rows={3} className={inputCls} value={settings.bodySpeaker} onChange={(e) => set({ bodySpeaker: e.target.value })} />
          </Field>
          <Field
            label="Committee certificates"
            hint="Placeholders: {role} {conference} {held} {dates} {venue} {short_form} {name}. *text* = accent italic, _text_ = italic. Ordinals like 4th become superscript."
          >
            <textarea rows={3} className={inputCls} value={settings.bodyCommittee} onChange={(e) => set({ bodyCommittee: e.target.value })} />
          </Field>
          <Toggle checked={settings.showFooter} onChange={(v) => set({ showFooter: v })} label="Print certificate number and verification link" />
        </div>
      </Section>

      <Section
        title={`Signatures (${sigs.length}/${MAX_SIGNATURES})`}
        action={
          sigs.length < MAX_SIGNATURES && (
            <button
              type="button"
              onClick={() => set({ signatures: [...sigs, { id: `sig-${Date.now()}`, name: "", title: "", subtitle: "", src: "", extract: true, threshold: 200 }] })}
              className="inline-flex items-center gap-1 rounded-lg bg-cyan-600 px-2.5 py-1 text-xs font-semibold text-white hover:bg-cyan-700"
            >
              <Plus size={12} /> Add signature
            </button>
          )
        }
      >
        <p className="mb-3 text-[11px] text-slate-400 dark:text-slate-500">
          Optional. Signatures are spaced evenly along the bottom, left to right in this order.
        </p>
        <div className="space-y-3">
          {sigs.map((sig, i) => (
            <SignatureCard
              key={sig.id || i}
              sig={sig}
              index={i}
              count={sigs.length}
              onChange={(next) => updateSig(i, next)}
              onRemove={() => set({ signatures: sigs.filter((_, j) => j !== i) })}
              onMove={(d) => moveSig(i, d)}
            />
          ))}
          {!sigs.length && <p className="text-sm text-slate-400">No signatures. The body text will use the extra space.</p>}
        </div>
      </Section>
    </div>
  )
}
