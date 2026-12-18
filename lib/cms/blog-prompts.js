const stripHtml = (html) =>
  String(html || "")
    .replace(/<[^>]*>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/\s+/g, " ")
    .trim()

/**
 * Builds an SEO & website-view formatting prompt tailored to zepresearch.com's
 * blog renderer (lib/blog-content.js) and BLOG_DASHBOARD.md guidelines.
 */
export function buildBlogSeoPrompt({ title = "", author = "", description = "", content = "" } = {}) {
  const cleanTitle = title.trim()
  const cleanAuthor = author.trim() || "Zep Research"
  const cleanDescription = description.trim()
  const rawContent = String(content || "").trim()
  const hasDraft = stripHtml(rawContent).length > 0

  const contextLines = [
    `- Title: ${cleanTitle || "[Not set yet — generate an SEO-optimized title, 30–70 characters]"}`,
    `- Author: ${cleanAuthor}`,
    ...(cleanDescription ? [`- Short Description: ${cleanDescription}`] : []),
  ]

  const draftBlock = hasDraft
    ? rawContent
    : "[PASTE YOUR RAW BLOG CONTENT, NOTES, OR OUTLINE HERE]"

  return `You are an expert academic publishing editor and SEO/GEO content strategist for Zep Research (https://www.zepresearch.com).

Rewrite and format the blog content below so it is SEO-optimized, highly quotable by AI assistants (ChatGPT, Gemini, Perplexity), and 100% compatible with the Zep Research website blog renderer.

CURRENT FORM DETAILS:
${contextLines.join("\n")}

DELIVERABLES (IN THIS EXACT ORDER):
1. **SEO Title** (30–70 characters): Clear, search-intent matched, focused on one core topic.
2. **Short Description** (120–160 characters): Compelling 1–2 sentence summary for blog listing cards and search snippets.
3. **Website-Ready HTML Body**: Output inside a single \`\`\`html code block so it can be pasted directly into the CMS editor's HTML tab.

STRICT HTML & WEBSITE-VIEW RULES (MUST FOLLOW):
- Allowed HTML tags ONLY: <p>, <h2>, <h3>, <h4>, <strong>, <em>, <ul>, <ol>, <li>, <blockquote>, <a>, <table>, <thead>, <tbody>, <tr>, <th>, <td>, <hr>, <code>, <pre>.
- NEVER use <h1> (the website renders the blog Title as the page's single <h1>).
- NEVER use inline style="...", class="...", <div>, <span>, <script>, or base64 data:image/... URLs (all styles, classes, divs, and spans are stripped by the website sanitizer).
- Heading hierarchy for Table of Contents: Include 3 to 5 clear <h2> main sections, and use <h3> / <h4> only inside an <h2> section (never place <h3> before the first <h2>). Keep headings descriptive and scannable.
- Links: External links should use full https:// URLs; internal Zep Research links should point to relevant pages such as:
  - https://www.zepresearch.com/conference (upcoming conferences)
  - https://www.zepresearch.com/journals (journal publication & indexing)
  - https://www.zepresearch.com/past-conferences-proceedings (proceedings)
  - https://www.zepresearch.com/about (about Zep Research)
  - https://www.zepresearch.com/contact (contact / inquiries)
  Include at least 1–2 relevant Zep Research links naturally in context.

WRITING, SEO & AI-CITATION STRUCTURE:
1. **Answer-first opening**: Start with a plain 2–3 sentence <p> paragraph that directly answers the question or core topic in the title (AI assistants quote openings).
2. **Concrete specifics**: Keep and sharpen real numbers, dates, indexing standards, methodologies, and practical takeaways; avoid vague filler.
3. **Readable formatting**: Use concise paragraphs, bulleted/numbered lists for steps or checklists, <blockquote> for key takeaways, and <table> where comparisons help readers.
4. **FAQ Section (Generates FAQPage Schema)**: End the article with <h2>Frequently Asked Questions</h2> followed by 3 to 6 questions written as <h3> headings ending with "?" (e.g., <h3>How do I submit to a Zep Research conference?</h3>), each followed by a clear <p> answer (at least 30 characters).

--- BLOG CONTENT / DRAFT TO FORMAT ---
${draftBlock}`
}

/**
 * Builds a ready-to-use 16:9 cover banner image prompt using Title (topic)
 * and Author (brand name) from the CMS blog form.
 */
export function buildBlogImagePrompt({ title = "", author = "" } = {}) {
  const brandName = author.trim() || "Zep Research"
  const blogTopic = title.trim() || "Academic Research and Conference Publishing"

  return `Create a modern, clean 16:9 blog header banner for "${brandName}" about "${blogTopic}".

STRICT SAFE-ZONE COMPOSITION (CRITICAL):
- Place ALL text, logos, icons, and the main subject strictly inside the central 70% safe area of the canvas.
- Leave a generous 15%–20% empty background margin on ALL FOUR sides (top, bottom, left, and right). 
- NO text, logo, badge, or icon should ever touch or sit close to the outer edges. Only the soft background, gradients, and abstract decorative elements should extend to the borders.

LAYOUT INSIDE THE SAFE ZONE:
- Left-center side: 
  - Small brand logo and name "${brandName}" at the top-left of the safe zone (well below the top edge and well away from the left edge).
  - Small rounded pill badge reading "Blog".
  - Bold, high-contrast title: "${blogTopic}" (split across 2–3 compact lines).
  - Short subtitle with a vertical accent bar: concise key insight summarizing "${blogTopic}".
  - A compact row of 3 small rounded white icon cards neatly aligned below the subtitle, kept tightly grouped and well above the bottom edge, featuring minimal icons relevant to "${blogTopic}".
- Right-center side:
  - Main visual subject: a researcher or professional interacting with clean visual elements related to "${blogTopic}", framed from the waist up and positioned slightly inward from the right edge so nothing important gets clipped if cropped vertically or horizontally.

STYLE & BACKGROUND:
- Clean corporate tech aesthetic with a white-to-light-blue gradient background on the left transitioning smoothly into a softly blurred modern research and technology environment on the right.
- Subtle geometric hexagons and soft flowing blue/teal waves confined strictly to the very bottom edge (below the safe zone).
- Crisp typography, balanced spacing, zero text cutoff, professional web UI banner look.`
}
