"use client"

import { useCallback, useEffect, useState } from "react"
import { Mail, RefreshCw } from "lucide-react"
import { fetchEmailUsage } from "@/lib/certificates/client"

export function useEmailUsage() {
  const [usage, setUsage] = useState(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState(null)

  const refresh = useCallback(async () => {
    setLoading(true)
    try {
      setUsage(await fetchEmailUsage())
      setError(null)
    } catch (err) {
      setError(err.message)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    refresh()
  }, [refresh])

  return { usage, setUsage, loading, error, refresh }
}

function Meter({ value, max }) {
  const pct = Math.min(100, (value / max) * 100)
  const tone = pct >= 100 ? "bg-rose-500" : pct >= 80 ? "bg-amber-500" : "bg-emerald-500"
  return (
    <div className="h-1.5 w-24 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
      <div className={`h-full rounded-full ${tone}`} style={{ width: `${pct}%` }} />
    </div>
  )
}

export default function EmailUsage({ usage, loading, error, onRefresh, className = "" }) {
  const time = (iso) => new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })
  return (
    <div className={`flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-slate-500 dark:text-slate-400 ${className}`}>
      <span className="inline-flex items-center gap-1.5 font-semibold text-slate-700 dark:text-slate-200">
        <Mail size={13} /> Emails, last 24h
      </span>
      {error ? (
        <span className="text-rose-500">{error}</span>
      ) : !usage ? (
        <span>{loading ? "Checking Resend…" : "—"}</span>
      ) : (
        <>
          <span className="inline-flex items-center gap-2">
            Certificates <strong className="text-slate-800 dark:text-slate-100">{usage.certificatesSent} / {usage.certificateLimit}</strong>
            <Meter value={usage.certificatesSent} max={usage.certificateLimit} />
          </span>
          {usage.accountSent != null && (
            <span className="inline-flex items-center gap-2">
              Resend account <strong className="text-slate-800 dark:text-slate-100">{usage.accountSent} / {usage.accountLimit}</strong>
              <Meter value={usage.accountSent} max={usage.accountLimit} />
            </span>
          )}
          <span className={usage.remaining ? "" : "font-semibold text-rose-600"}>
            {usage.remaining ? `${usage.remaining} left` : "Limit reached"}
            {!usage.remaining && usage.nextSlotAt ? ` · next slot frees at ${time(usage.nextSlotAt)}` : ""}
          </span>
          {usage.source === "pocketbase" && (
            <span title={usage.note || ""} className="text-amber-600">
              (counted from PocketBase; the Resend key cannot list emails)
            </span>
          )}
        </>
      )}
      <button
        type="button"
        onClick={onRefresh}
        disabled={loading}
        className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 hover:bg-slate-100 disabled:opacity-50 dark:hover:bg-slate-800"
        title="Refresh"
      >
        <RefreshCw size={12} className={loading ? "animate-spin" : ""} />
      </button>
    </div>
  )
}
