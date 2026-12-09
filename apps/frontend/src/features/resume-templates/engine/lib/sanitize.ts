import DOMPurify from 'dompurify'

/**
 * Sanitize rich-text HTML produced by the TipTap editor before rendering it in
 * templates. We allow only a small set of semantic, ATS-safe inline/block tags.
 */
// `strike` is here because Chromium's execCommand emits it for the canvas
// format bar's strikethrough - it is the same mark as `s`, and leaving it off
// the list meant the strike appeared on screen, painted correctly in the PDF,
// and vanished the moment the field committed.
const ALLOWED_TAGS = [
  'p',
  'br',
  'div',
  'strong',
  'b',
  'em',
  'i',
  'u',
  's',
  'strike',
  'ul',
  'ol',
  'li',
  'a',
  'span',
  'h1',
  'h2',
  'h3',
  'h4',
  'h5',
  'h6',
  'blockquote',
  'code',
  'pre',
  'kbd',
  'sub',
  'sup',
  'hr',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
  'img',
  'details',
  'summary',
  'font',
]
const ALLOWED_ATTR = ['href', 'target', 'rel', 'class', 'style', 'src', 'alt', 'color', 'open']

const SAFE_STYLE_PROPS = new Set([
  'font-size',
  'line-height',
  'font-weight',
  'font-style',
  'text-decoration',
  'text-decoration-line',
  'color',
  'background-color',
  'text-align',
  'list-style-type',
  'margin-left',
  'padding-left',
  'border',
  'border-collapse',
  'width',
])

export function sanitizeHtml(html: string): string {
  if (!html) return ''
  return DOMPurify.sanitize(html, {
    ALLOWED_TAGS,
    ALLOWED_ATTR,
    ALLOW_DATA_ATTR: false,
  })
}

// Force external links to be safe and allow only safe typography CSS properties on style attributes.
if (typeof window !== 'undefined') {
  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    if (node.tagName === 'A') {
      node.setAttribute('target', '_blank')
      node.setAttribute('rel', 'noopener noreferrer nofollow')
    }
    if (node.hasAttribute('style')) {
      const raw = node.getAttribute('style') || ''
      const kept: string[] = []
      for (const decl of raw.split(';')) {
        const idx = decl.indexOf(':')
        if (idx === -1) continue
        const prop = decl.slice(0, idx).trim().toLowerCase()
        const val = decl.slice(idx + 1).trim()
        if (SAFE_STYLE_PROPS.has(prop) && val && !/url\(|expression|javascript:/i.test(val)) {
          kept.push(`${prop}: ${val}`)
        }
      }
      if (kept.length > 0) {
        node.setAttribute('style', kept.join('; '))
      } else {
        node.removeAttribute('style')
      }
    }
  })
}
