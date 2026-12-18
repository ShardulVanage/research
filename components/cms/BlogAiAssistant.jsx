"use client"

import { useMemo, useState } from "react"
import { Check, ChevronDown, ChevronUp, Copy, Image as ImageIcon, Sparkles } from "lucide-react"
import { buildBlogImagePrompt, buildBlogSeoPrompt } from "@/lib/cms/blog-prompts"
import { toast } from "@/lib/toast"

async function copyText(text) {
  if (typeof navigator !== "undefined" && navigator.clipboard?.writeText) {
    await navigator.clipboard.writeText(text)
    return
  }
  const ta = document.createElement("textarea")
  ta.value = text
  ta.setAttribute("readonly", "")
  ta.style.position = "fixed"
  ta.style.opacity = "0"
  document.body.appendChild(ta)
  ta.select()
  document.execCommand("copy")
  document.body.removeChild(ta)
}

function useCopyState(successMessage) {
  const [copied, setCopied] = useState(false)

  async function copy(text) {
    try {
      await copyText(text)
      setCopied(true)
      toast.success(successMessage)
      setTimeout(() => setCopied(false), 2000)
    } catch {
      toast.error("Could not copy to clipboard. Please copy manually from the preview.")
    }
  }

  return { copied, copy }
}

export function CopyBlogImagePromptButton({ values }) {
  const { copied, copy } = useCopyState("16:9 image prompt copied to clipboard.")
  const prompt = useMemo(
    () => buildBlogImagePrompt({ title: values?.Title, author: values?.author }),
    [values?.Title, values?.author],
  )

  return (
    <button
      type="button"
      onClick={() => copy(prompt)}
      className="inline-flex items-center gap-1.5 rounded-lg border border-cyan-200 bg-cyan-50/70 px-3 py-1.5 text-xs font-semibold text-cyan-800 transition hover:bg-cyan-100 dark:border-cyan-800/70 dark:bg-cyan-950/40 dark:text-cyan-300 dark:hover:bg-cyan-900/50"
    >
      {copied ? <Check size={13} /> : <Copy size={13} />}
      {copied ? "Image prompt copied" : "Copy 16:9 AI image prompt"}
    </button>
  )
}

export default function BlogAiAssistant({ values, isNew }) {
  const [open, setOpen] = useState(Boolean(isNew))
  const [tab, setTab] = useState("seo")
  const seoCopy = useCopyState("SEO blog prompt copied to clipboard.")
  const imageCopy = useCopyState("16:9 cover image prompt copied to clipboard.")

  const seoPrompt = useMemo(
    () =>
      buildBlogSeoPrompt({
        title: values?.Title,
        author: values?.author,
        description: values?.Description,
        content: values?.Content,
      }),
    [values?.Title, values?.author, values?.Description, values?.Content],
  )

  const imagePrompt = useMemo(
    () => buildBlogImagePrompt({ title: values?.Title, author: values?.author }),
    [values?.Title, values?.author],
  )

  const draftWords = useMemo(() => {
    const plain = String(values?.Content || "")
      .replace(/<[^>]*>/g, " ")
      .replace(/&nbsp;/gi, " ")
      .trim()
    return plain ? plain.split(/\s+/).length : 0
  }, [values?.Content])

  const hasTitle = Boolean(values?.Title?.trim())
  const hasAuthor = Boolean(values?.author?.trim())
  const activePrompt = tab === "seo" ? seoPrompt : imagePrompt
  const activeCopy = tab === "seo" ? seoCopy : imageCopy

  return (
    <div className="mb-6 overflow-hidden rounded-xl border border-cyan-200/80 bg-gradient-to-br from-cyan-50/60 via-white to-slate-50/60 dark:border-cyan-900/60 dark:from-cyan-950/20 dark:via-slate-900 dark:to-slate-900">
      <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-3">
        <div className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-cyan-600 text-white shadow-xs">
            <Sparkles size={15} />
          </span>
          <div>
            <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
              AI Blog &amp; Banner Prompt Assistant
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Ready-to-use prompts synced with your form fields for SEO writing &amp; 16:9 cover images.
            </p>
          </div>
        </div>

        <div className="flex items-center gap-2">
          {!open && (
            <>
              <button
                type="button"
                onClick={() => seoCopy.copy(seoPrompt)}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-cyan-600 px-3 text-xs font-semibold text-white transition hover:bg-cyan-700"
              >
                {seoCopy.copied ? <Check size={13} /> : <Copy size={13} />}
                {seoCopy.copied ? "Copied!" : "Copy SEO prompt"}
              </button>
              <button
                type="button"
                onClick={() => imageCopy.copy(imagePrompt)}
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 text-xs font-semibold text-slate-700 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
              >
                {imageCopy.copied ? <Check size={13} /> : <ImageIcon size={13} />}
                {imageCopy.copied ? "Copied!" : "Copy image prompt"}
              </button>
            </>
          )}
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={open}
            className="inline-flex h-8 items-center gap-1 rounded-lg border border-slate-200 bg-white px-2.5 text-xs font-medium text-slate-600 transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
          >
            {open ? "Hide" : "Preview"}
            {open ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        </div>
      </div>

      {open && (
        <div className="border-t border-cyan-100 px-4 py-4 dark:border-cyan-900/50">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-800">
              <button
                type="button"
                onClick={() => setTab("seo")}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                  tab === "seo"
                    ? "bg-cyan-600 text-white"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
                }`}
              >
                <Sparkles size={13} /> SEO Blog Prompt
              </button>
              <button
                type="button"
                onClick={() => setTab("image")}
                className={`inline-flex items-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                  tab === "image"
                    ? "bg-cyan-600 text-white"
                    : "text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-white"
                }`}
              >
                <ImageIcon size={13} /> Cover Image Prompt (16:9)
              </button>
            </div>

            <button
              type="button"
              onClick={() => activeCopy.copy(activePrompt)}
              className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-cyan-600 px-3.5 text-xs font-semibold text-white transition hover:bg-cyan-700"
            >
              {activeCopy.copied ? <Check size={13} /> : <Copy size={13} />}
              {activeCopy.copied
                ? "Copied to clipboard!"
                : tab === "seo"
                  ? "Copy SEO Blog Prompt"
                  : "Copy Image Prompt"}
            </button>
          </div>

          {tab === "seo" ? (
            <div className="mt-3 space-y-2.5">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className={`rounded-full px-2.5 py-0.5 font-medium ${hasTitle ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300" : "bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-400"}`}>
                  Title: {hasTitle ? "Included" : "AI will suggest (30–70 chars)"}
                </span>
                <span className="rounded-full bg-slate-100 px-2.5 py-0.5 font-medium text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                  Author: {values?.author?.trim() || "Zep Research (default)"}
                </span>
                <span className={`rounded-full px-2.5 py-0.5 font-medium ${draftWords > 0 ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300" : "bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300"}`}>
                  {draftWords > 0
                    ? `Draft content included (${draftWords} words)`
                    : "Tip: Paste your draft in Content below to include it automatically"}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Formats your post for the Zep Research website view: clean semantic HTML (no H1, no inline styles), answer-first intro, H2/H3 Table of Contents, internal Zep links, and an FAQ schema section. Paste the AI&apos;s HTML output into the Content editor&apos;s <strong>HTML</strong> tab.
              </p>
            </div>
          ) : (
            <div className="mt-3 space-y-2.5">
              <div className="flex flex-wrap items-center gap-2 text-xs">
                <span className={`rounded-full px-2.5 py-0.5 font-medium ${hasAuthor ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300" : "bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300"}`}>
                  Brand (Author): {values?.author?.trim() || "Zep Research (default)"}
                </span>
                <span className={`rounded-full px-2.5 py-0.5 font-medium ${hasTitle ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300" : "bg-amber-50 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300"}`}>
                  Topic (Title): {values?.Title?.trim() || "Fill Title for exact topic"}
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Automatically pulls Brand from <strong>Author</strong> and Topic from <strong>Title</strong> with strict 70% safe-zone composition. Copy and paste straight into your AI image generator, then upload the banner (1200 × 630+ px) below.
              </p>
            </div>
          )}

          <pre className="mt-3 max-h-56 overflow-y-auto whitespace-pre-wrap rounded-lg border border-slate-200 bg-white p-3 font-mono text-[11px] leading-relaxed text-slate-700 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-300">
            {activePrompt}
          </pre>
        </div>
      )}
    </div>
  )
}
