/** Small shared building blocks used by section renderers across all templates. */
import { Fragment, memo, forwardRef, type HTMLAttributes, type ReactNode, type SVGProps } from 'react'
import {
  Mail,
  Phone,
  Globe,
  MapPin,
  Link as LinkIcon,
  Send,
  FileText,
  BookOpen,
  Code2,
  Briefcase,
  GraduationCap,
  PenTool,
  Music,
  type LucideIcon,
} from 'lucide-react'

function makeBrandIcon(displayName: string, paths: ReactNode): LucideIcon {
  const Icon = forwardRef<SVGSVGElement, SVGProps<SVGSVGElement> & { size?: number | string }>(
    ({ size = 24, className, ...props }, ref) => (
      <svg
        ref={ref}
        xmlns="http://www.w3.org/2000/svg"
        width={size}
        height={size}
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
        className={className}
        {...props}
      >
        {paths}
      </svg>
    ),
  )
  Icon.displayName = displayName
  return Icon as unknown as LucideIcon
}

const Linkedin = makeBrandIcon(
  'Linkedin',
  <>
    <path d="M16 8a6 6 0 0 1 6 6v7h-4v-7a2 2 0 0 0-2-2 2 2 0 0 0-2 2v7h-4v-7a6 6 0 0 1 6-6z" />
    <rect width="4" height="12" x="2" y="9" />
    <circle cx="4" cy="4" r="2" />
  </>,
)

const Github = makeBrandIcon(
  'Github',
  <>
    <path d="M15 22v-4a4.8 4.8 0 0 0-1-3.5c3 0 6-2 6-5.5.08-1.25-.27-2.48-1-3.5.28-1.15.28-2.35 0-3.5 0 0-1 0-3 1.5-2.64-.5-5.36-.5-8 0C6 2 5 2 5 2c-.3 1.15-.3 2.35 0 3.5A5.403 5.403 0 0 0 4 9c0 3.5 3 5.5 6 5.5-.39.49-.68 1.05-.85 1.65-.17.6-.22 1.23-.15 1.85v4" />
    <path d="M9 18c-4.51 2-5-2-7-2" />
  </>,
)

const Gitlab = makeBrandIcon(
  'Gitlab',
  <path d="m22 13.29-3.33-10a.42.42 0 0 0-.14-.18.38.38 0 0 0-.22-.11.39.39 0 0 0-.23.07.42.42 0 0 0-.14.18l-2.26 6.67H8.32L6.1 3.26a.42.42 0 0 0-.1-.18.38.38 0 0 0-.26-.08.39.39 0 0 0-.23.07.42.42 0 0 0-.14.18L2 13.29a.74.74 0 0 0 .27.83L12 21l9.69-6.88a.71.71 0 0 0 .31-.83Z" />,
)

const Twitter = makeBrandIcon(
  'Twitter',
  <path d="M22 4s-.7 2.1-2 3.4c1.6 10-9.4 17.3-18 11.6 2.2.1 4.4-.6 6-2C3 15.5.5 9.6 3 5c2.2 2.6 5.6 4.1 9 4-.9-4.2 4-6.6 7-3.8 1.1 0 3-1.2 3-1.2z" />,
)

const Dribbble = makeBrandIcon(
  'Dribbble',
  <>
    <circle cx="12" cy="12" r="10" />
    <path d="M19.13 5.09C15.22 9.14 10 10.44 2.25 10.94" />
    <path d="M21.75 12.84c-6.62-1.41-12.14 1-16.38 6.32" />
    <path d="M8.56 2.75c4.37 6 6 9.42 8 17.72" />
  </>,
)

const Youtube = makeBrandIcon(
  'Youtube',
  <>
    <path d="M2.5 17a24.12 24.12 0 0 1 0-10 2 2 0 0 1 1.4-1.4 49.56 49.56 0 0 1 16.2 0A2 2 0 0 1 21.5 7a24.12 24.12 0 0 1 0 10 2 2 0 0 1-1.4 1.4 49.55 49.55 0 0 1-16.2 0A2 2 0 0 1 2.5 17" />
    <path d="m10 15 5-3-5-3v6Z" />
  </>,
)

const Instagram = makeBrandIcon(
  'Instagram',
  <>
    <rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
    <path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
    <line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
  </>,
)

const Facebook = makeBrandIcon(
  'Facebook',
  <path d="M18 2h-3a5 5 0 0 0-5 5v3H7v4h3v8h4v-8h3l1-4h-4V7a1 1 0 0 1 1-1h3z" />,
)

const Twitch = makeBrandIcon(
  'Twitch',
  <path d="M21 2H3v16h5v4l4-4h5l4-4V2zm-10 9V7m5 4V7" />,
)
import { sanitizeHtml } from '@/features/resume-templates/engine/lib/sanitize'
import { noBreakCompoundsHtml } from '@/features/resume-templates/engine/lib/pdf/hyphens'
import { keywordChunks } from '@/features/resume-templates/engine/lib/keywordChunks'

/** Sanitized rich-text block. */
export const RichText = memo(function RichText({
  html,
  className,
}: {
  html?: string
  className?: string
}) {
  if (!html) return null
  // noBreakCompoundsHtml: the PDF exporter keeps hyphenated words whole
  // (hyphens.ts); rendering from the same processed string keeps the canvas
  // wrapping lines exactly where the export will.
  return <div className={`rm-rich ${className ?? ''}`} dangerouslySetInnerHTML={{ __html: noBreakCompoundsHtml(sanitizeHtml(html)) }} />
})

/** What a meter carries on the editing canvas to be its own control
 *  (sections.tsx Proficiency): a slider's role and handlers on the meter's
 *  root, so the editable meter is the same box, in the same place, as the
 *  printed one. */
type MeterAttrs = HTMLAttributes<HTMLSpanElement>
const meterClass = (base: string, a?: MeterAttrs) => (a?.className ? `${base} ${a.className}` : base)

/** 0–max filled dots (proficiency). */
export function Dots({ value = 0, max = 5, attrs }: { value?: number; max?: number; attrs?: MeterAttrs }) {
  return (
    <span aria-hidden {...attrs} className={meterClass('rm-dots', attrs)}>
      {Array.from({ length: max }).map((_, i) => (
        <span key={i} className={`rm-dot ${i < value ? 'on' : ''}`} />
      ))}
    </span>
  )
}

/** A five-pointed star in a 24-unit box, the shape every meter star draws. */
export const STAR_PATH = 'M12 2.5l2.95 6.3 6.9.75-5.1 4.7 1.4 6.85L12 17.6l-6.15 3.5 1.4-6.85-5.1-4.7 6.9-.75z'

/**
 * 0–max filled stars (proficiency). Each star is an inline SVG path, not the
 * ★ character: no bundled font carries that glyph, so the exporter, which
 * draws decorative text from the embedded font's outlines, printed every
 * star as a crossed missing-glyph box while the canvas showed a system
 * font's star (measured on an imported resume, 2026-09-09). The walker
 * paints inline <svg><path> already (the ring meters use it), with the fill
 * read from the element's colour, so the page and the PDF now draw the
 * same shape.
 */
export function Stars({ value = 0, max = 5, attrs }: { value?: number; max?: number; attrs?: MeterAttrs }) {
  return (
    <span aria-hidden {...attrs} className={meterClass('rm-stars', attrs)}>
      {Array.from({ length: max }).map((_, i) => (
        <span key={i} className={`rm-star ${i < value ? 'on' : ''}`}>
          <svg viewBox="0 0 24 24" focusable="false">
            <path d={STAR_PATH} />
          </svg>
        </span>
      ))}
    </span>
  )
}

/** Horizontal proficiency bar. */
export function LevelBar({ value = 0, max = 5, attrs }: { value?: number; max?: number; attrs?: MeterAttrs }) {
  const pct = Math.max(0, Math.min(100, (value / max) * 100))
  return (
    <span aria-hidden {...attrs} className={meterClass('rm-level-track', attrs)}>
      <span className="rm-level-fill" style={{ width: `${pct}%` }} />
    </span>
  )
}

/** Text a reader sees but a parser must not: year numerals, stats, ring
 *  numbers, running section numbers. aria-hidden makes the painter draw it
 *  as outlines with no text layer, and the Word and ATS builders never emit
 *  it because they read the document, not the page. data-deco says the same
 *  to anything that reads the markup instead. */
export function Deco({
  children,
  className,
  as: Tag = 'span',
}: {
  children: ReactNode
  className?: string
  as?: 'span' | 'div'
}) {
  return (
    <Tag aria-hidden="true" className={className ? `rm-deco ${className}` : 'rm-deco'} data-deco="1">
      {children}
    </Tag>
  )
}

/** Two decimals, and never a negative zero in the markup. */
const round2 = (n: number) => Math.round(n * 100) / 100 || 0

/** A FILLED annular arc for a ring meter: outer radius r + 3, inner r - 3,
 *  swept clockwise from angle a0 to a1 measured from twelve o'clock, as one
 *  path (outer arc, line in, inner arc back, close). One path means the svg
 *  holding it carries a single fill, which is all the painter reads from an
 *  svg root. An empty or backwards sweep is no path at all.
 *
 *  A full turn is a special case: an arc whose two endpoints coincide is
 *  dropped by every renderer (the SVG spec says so, browsers and the
 *  painter's arc conversion both do it), so a sweep of 360 or more is drawn
 *  as two half arcs per radius - the same two-arc circle convention the
 *  walker uses for a <circle>. */
export function ringPath(cx: number, cy: number, r: number, a0: number, a1: number): string {
  const sweep = a1 - a0
  if (!(sweep > 0)) return ''
  const outer = r + 3
  const inner = r - 3
  const rad = (deg: number) => ((deg - 90) * Math.PI) / 180
  const at = (angle: number, radius: number) =>
    `${round2(cx + radius * Math.cos(angle))} ${round2(cy + radius * Math.sin(angle))}`
  const from = rad(a0)
  if (sweep >= 360) {
    const half = rad(a0 + 180)
    return (
      `M ${at(from, outer)} A ${outer} ${outer} 0 1 1 ${at(half, outer)} A ${outer} ${outer} 0 1 1 ${at(from, outer)}` +
      ` L ${at(from, inner)} A ${inner} ${inner} 0 1 0 ${at(half, inner)} A ${inner} ${inner} 0 1 0 ${at(from, inner)} Z`
    )
  }
  const large = sweep > 180 ? 1 : 0
  const to = rad(a1)
  return `M ${at(from, outer)} A ${outer} ${outer} 0 ${large} 1 ${at(to, outer)} L ${at(to, inner)} A ${inner} ${inner} 0 ${large} 0 ${at(from, inner)} Z`
}

export function Chips({ items, className = '' }: { items: string[]; className?: string }) {
  // A keyword that is only whitespace is not a keyword. Blanks are pruned when
  // a chip loses focus, but one that never lost focus - or arrived from an
  // import - reached the page as an EMPTY PILL, and printed as one too.
  const real = (items ?? []).filter((k) => (k || '').trim().length > 0)
  if (!real.length) return null
  return (
    <div className={`rm-chips${className ? ` ${className}` : ''}`}>
      {real.map((k, i) => (
        <span key={i} className="rm-chip">
          {/* A chip too wide for a narrow sidebar has to wrap inside itself,
              and CSS takes any space it finds - including the ones around a
              lone "&". keywordChunks decides which spaces may break; pieces
              rejoin with single spaces and reproduce the keyword exactly. */}
          {keywordChunks(k, '').map((piece, pi) => (
            <Fragment key={pi}>
              {pi > 0 ? ' ' : null}
              {piece.includes(' ') ? <span className="rm-kw-tail">{piece}</span> : piece}
            </Fragment>
          ))}
        </span>
      ))}
    </div>
  )
}

const NETWORK_ICONS: Record<string, LucideIcon> = {
  linkedin: Linkedin,
  github: Github,
  gitlab: Gitlab,
  twitter: Twitter,
  x: Twitter,
  dribbble: Dribbble,
  youtube: Youtube,
  instagram: Instagram,
  facebook: Facebook,
  twitch: Twitch,
  telegram: Send,
  behance: PenTool,
  medium: BookOpen,
  substack: BookOpen,
  'stack overflow': Code2,
  stackoverflow: Code2,
  leetcode: Code2,
  kaggle: Code2,
  scholar: GraduationCap,
  'google scholar': GraduationCap,
  orcid: GraduationCap,
  portfolio: Briefcase,
  website: Globe,
  blog: FileText,
  spotify: Music,
  soundcloud: Music,
  // Reachable only as an explicit choice, so every option in
  // CONTACT_ICON_CHOICES resolves to a real icon.
  mail: Mail,
  phone: Phone,
  link: LinkIcon,
}

/**
 * The icons an author can pick from by hand.
 *
 * Guessing from the network NAME covers the common cases and nothing else: a
 * network the map has never heard of got a generic chain link with no way to
 * change it, which is what "no icon customization" meant. An explicit choice
 * always wins over the guess.
 */
export const CONTACT_ICON_CHOICES: { v: string; label: string; Icon: LucideIcon }[] = [
  { v: '', label: 'Auto', Icon: LinkIcon },
  { v: 'linkedin', label: 'LinkedIn', Icon: Linkedin },
  { v: 'github', label: 'GitHub', Icon: Github },
  { v: 'gitlab', label: 'GitLab', Icon: Gitlab },
  { v: 'x', label: 'X', Icon: Twitter },
  { v: 'instagram', label: 'Instagram', Icon: Instagram },
  { v: 'facebook', label: 'Facebook', Icon: Facebook },
  { v: 'youtube', label: 'YouTube', Icon: Youtube },
  { v: 'twitch', label: 'Twitch', Icon: Twitch },
  { v: 'dribbble', label: 'Dribbble', Icon: Dribbble },
  { v: 'behance', label: 'Behance', Icon: PenTool },
  { v: 'medium', label: 'Writing', Icon: BookOpen },
  { v: 'stackoverflow', label: 'Code', Icon: Code2 },
  { v: 'scholar', label: 'Scholar', Icon: GraduationCap },
  { v: 'portfolio', label: 'Portfolio', Icon: Briefcase },
  { v: 'blog', label: 'Document', Icon: FileText },
  { v: 'telegram', label: 'Telegram', Icon: Send },
  { v: 'website', label: 'Website', Icon: Globe },
  { v: 'mail', label: 'Mail', Icon: Mail },
  { v: 'phone', label: 'Phone', Icon: Phone },
]

export function networkIcon(network?: string): LucideIcon {
  if (!network) return LinkIcon
  return NETWORK_ICONS[network.toLowerCase().trim()] ?? LinkIcon
}

/** The author's explicit choice if they made one, else the guess. */
export function contactIcon(network?: string, override?: string): LucideIcon {
  const key = (override || '').toLowerCase().trim()
  if (key && NETWORK_ICONS[key]) return NETWORK_ICONS[key]
  return networkIcon(network)
}

export const ContactIcons = { Mail, Phone, Globe, MapPin }

/** Strip protocol for cleaner display of URLs. */
/**
 * How a URL should READ on the page. The link's destination is always the full
 * address - this only decides what the reader sees, which used to be forced to
 * one form with no way to ask for another.
 */
export function prettyUrl(url?: string, display: 'pretty' | 'full' | 'short' = 'pretty'): string {
  if (!url) return ''
  const trimmed = url.trim()
  if (display === 'full') return trimmed
  const bare = trimmed.replace(/^https?:\/\//, '').replace(/\/$/, '')
  if (display !== 'short') return bare
  // Drop the host and any leading path segments, keeping the last meaningful
  // one: "linkedin.com/in/someone" reads as "someone".
  const parts = bare.split('/').filter(Boolean)
  return parts.length > 1 ? parts[parts.length - 1] : bare.replace(/^www\./, '')
}

/**
 * The words a link SHOWS - the one rule every renderer must agree on.
 *
 * A link is a display name and a destination. The page prints the name when
 * there is one and the tidied address otherwise; the Word file and the ATS
 * text used to print the address either way, so a site the author had named
 * Portfolio came out of Word as myportfolio.com/work. One document cannot
 * read two ways, so all three now ask this.
 */
export function linkWords(url?: string, label?: string, display: 'pretty' | 'full' | 'short' = 'pretty'): string {
  const named = (label || '').trim()
  return named || prettyUrl(url, display)
}

/**
 * Normalize an email for display: decode stray percent-encoding (e.g. a pasted
 * "%7C" pipe), drop a `mailto:` prefix, and extract the address token if the
 * stored value has surrounding junk. Falls back to a trimmed, leading-symbol-
 * stripped string so we never show "%7C…" or "|…" to the user.
 */
export function cleanEmail(raw?: string): string {
  if (!raw) return ''
  let s = raw.trim().replace(/^mailto:/i, '')
  if (/%[0-9a-f]{2}/i.test(s)) {
    try {
      s = decodeURIComponent(s)
    } catch {
      /* leave as-is */
    }
  }
  const m = s.match(/[A-Za-z0-9._%+\-]+@[A-Za-z0-9.\-]+\.[A-Za-z]{2,}/)
  return m ? m[0] : s.replace(/^[^A-Za-z0-9]+/, '')
}
