"use client"

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent as ReactMouseEvent,
  type ReactNode,
} from "react"
import { createPortal } from "react-dom"
import { Check, ExternalLink, Link2, Trash2, X } from "lucide-react"
import { useLabel, type Label } from "@/features/resume-templates/engine/i18n/labels"
import { placeMenu } from "@/features/resume-templates/engine/lib/entryLogos"
import { usePopoverA11y } from "./popoverA11y"

function normalizeLinkUrl(raw: string): string {
  const trimmed = raw.trim()
  if (!trimmed) return ""
  if (/^(https?:\/\/|mailto:|tel:)/i.test(trimmed)) return trimmed
  return `https://${trimmed}`
}

function isLikelyCompleteUrl(raw: string): boolean {
  const trimmed = raw.trim()
  if (!trimmed || /\s/.test(trimmed)) return false
  if (/^mailto:[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i.test(trimmed)) return true
  const withProto = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
  try {
    const parsed = new URL(withProto)
    return (
      (parsed.protocol === "http:" || parsed.protocol === "https:") &&
      parsed.hostname.includes(".") &&
      parsed.hostname.length >= 4
    )
  } catch {
    return false
  }
}

export function LinkButton({
  href,
  onChange,
  label,
  text,
  onText,
  onRemove,
  extra,
  renderTrigger,
  hint,
  textPlaceholder,
}: {
  href?: string
  onChange: (v: string) => void
  label: string
  text?: string
  onText?: (v: string) => void
  onRemove?: () => void
  extra?: ReactNode
  renderTrigger?: (
    open: (e: { currentTarget: EventTarget | null; preventDefault: () => void; stopPropagation?: () => void }) => void,
    linked: boolean
  ) => ReactNode
  hint?: string
  textPlaceholder?: Label | string
  clickable?: boolean
}) {
  const L = useLabel()
  const triggerRef = useRef<HTMLButtonElement>(null)
  const menuRef = useRef<HTMLDivElement>(null)
  const urlInputRef = useRef<HTMLInputElement>(null)

  const [menu, setMenu] = useState<{
    top: number
    left: number
    anchor: { top: number; bottom: number; left: number }
  } | null>(null)
  const [urlDraft, setUrlDraft] = useState("")
  const [textDraft, setTextDraft] = useState("")

  const close = useCallback(() => {
    setMenu(null)
  }, [])

  usePopoverA11y(menu != null, close, menuRef, triggerRef)

  useLayoutEffect(() => {
    const el = menuRef.current
    if (!menu || !el) return
    const at = placeMenu(
      menu.anchor,
      { w: el.offsetWidth, h: el.offsetHeight },
      { w: window.innerWidth, h: window.innerHeight }
    )
    if (at.top !== menu.top || at.left !== menu.left) {
      setMenu((prev) => (prev ? { ...prev, ...at } : null))
    }
  }, [menu])

  useEffect(() => {
    if (!menu) return
    const t = setTimeout(() => {
      urlInputRef.current?.focus()
      urlInputRef.current?.select()
    }, 10)
    return () => clearTimeout(t)
  }, [menu])

  const open = useCallback(
    (e: {
      currentTarget: EventTarget | null
      preventDefault: () => void
      stopPropagation?: () => void
    }) => {
      e.preventDefault()
      e.stopPropagation?.()
      const target =
        (e.currentTarget instanceof HTMLElement ? e.currentTarget : null) ??
        triggerRef.current
      if (!target) return
      const rect = target.getBoundingClientRect()
      const anchor = { top: rect.top, bottom: rect.bottom, left: rect.left }
      setUrlDraft((href || "").trim())
      setTextDraft((text || "").trim())
      setMenu({
        ...placeMenu(
          anchor,
          { w: 304, h: 250 },
          { w: window.innerWidth, h: window.innerHeight }
        ),
        anchor,
      })
    },
    [href, text]
  )

  const applyChanges = () => {
    const cleanUrl = urlDraft.trim()
    const normalized = cleanUrl ? normalizeLinkUrl(cleanUrl) : ""
    onChange(normalized)
    if (onText) {
      onText(textDraft.trim())
    }
    setMenu(null)
  }

  const handleRemove = () => {
    if (onRemove) {
      onRemove()
    } else {
      onChange("")
      if (onText) onText("")
    }
    setMenu(null)
  }

  const linked = Boolean((href || "").trim())
  const urlNeedsDomainHint = Boolean(urlDraft.trim()) && !isLikelyCompleteUrl(urlDraft)
  const previewHref =
    urlDraft.trim() && isLikelyCompleteUrl(urlDraft)
      ? normalizeLinkUrl(urlDraft)
      : ""

  return (
    <>
      {renderTrigger ? (
        renderTrigger(open, linked)
      ) : (
        <button
          ref={triggerRef}
          type="button"
          contentEditable={false}
          className={`rm-title-link-btn no-print${linked ? " is-linked" : ""}`}
          onMouseDown={(e) => e.preventDefault()}
          onClick={(e: ReactMouseEvent<HTMLButtonElement>) => open(e)}
          title={
            linked
              ? L("Edit this link: {url}", { url: String(href) })
              : L("Edit this link")
          }
          aria-label={
            linked
              ? L("Edit this link: {url}", { url: String(href) })
              : L("Edit this link")
          }
        >
          <Link2 aria-hidden="true" style={{ width: "0.95em", height: "0.95em" }} />
        </button>
      )}

      {menu &&
        typeof document !== "undefined" &&
        createPortal(
          <>
            <div
              className="fixed inset-0 z-[10040]"
              onMouseDown={(e) => {
                e.stopPropagation()
              }}
              onClick={(e) => {
                e.stopPropagation()
                close()
              }}
            />
            <div
              ref={menuRef}
              role="dialog"
              aria-modal="false"
              aria-label={`Edit link for ${label}`}
              tabIndex={-1}
              onMouseDown={(e) => e.stopPropagation()}
              onClick={(e) => e.stopPropagation()}
              style={{
                position: "fixed",
                top: menu.top,
                left: menu.left,
                zIndex: 10050,
                width: 304,
                maxWidth: "calc(100vw - 24px)",
                borderRadius: 12,
                border: "1px solid rgba(139, 92, 246, 0.35)",
                background: "rgba(15, 16, 36, 0.98)",
                color: "#f8fafc",
                padding: 12,
                boxShadow: "0 18px 44px rgba(0, 0, 0, 0.65)",
                backdropFilter: "blur(14px)",
                fontFamily: "Inter, system-ui, sans-serif",
              }}
            >
              <div
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 8,
                  marginBottom: 8,
                }}
              >
                <span
                  style={{
                    fontSize: 12,
                    fontWeight: 700,
                    color: "#e2e8f0",
                    overflow: "hidden",
                    textOverflow: "ellipsis",
                    whiteSpace: "nowrap",
                  }}
                >
                  Edit Link {label ? `· ${label}` : ""}
                </span>
                <button
                  type="button"
                  onClick={close}
                  aria-label="Close link editor"
                  style={{
                    background: "transparent",
                    border: 0,
                    color: "#94a3b8",
                    cursor: "pointer",
                    padding: 2,
                    display: "inline-flex",
                  }}
                >
                  <X style={{ width: 14, height: 14 }} />
                </button>
              </div>

              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                <div>
                  <label
                    style={{
                      display: "block",
                      fontSize: 11,
                      fontWeight: 600,
                      color: "#94a3b8",
                      marginBottom: 4,
                    }}
                  >
                    Link URL
                  </label>
                  <input
                    ref={urlInputRef}
                    type="url"
                    value={urlDraft}
                    onChange={(e) => setUrlDraft(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault()
                        applyChanges()
                      }
                    }}
                    placeholder="https://github.com/username/repo"
                    style={{
                      width: "100%",
                      padding: "6px 9px",
                      fontSize: 12,
                      borderRadius: 7,
                      border: urlNeedsDomainHint
                        ? "1px solid rgba(251, 191, 36, 0.7)"
                        : "1px solid rgba(255, 255, 255, 0.16)",
                      background: "rgba(255, 255, 255, 0.06)",
                      color: "#ffffff",
                      outline: "none",
                      boxSizing: "border-box",
                    }}
                  />
                  {urlNeedsDomainHint && (
                    <p style={{ margin: "4px 0 0", fontSize: 10.5, color: "#fbbf24" }}>
                      Enter a complete URL (e.g. https://github.com/user/repo)
                    </p>
                  )}
                </div>

                {onText && (
                  <div>
                    <label
                      style={{
                        display: "block",
                        fontSize: 11,
                        fontWeight: 600,
                        color: "#94a3b8",
                        marginBottom: 4,
                      }}
                    >
                      Display Label
                    </label>
                    <input
                      type="text"
                      value={textDraft}
                      onChange={(e) => setTextDraft(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault()
                          applyChanges()
                        }
                      }}
                      placeholder={
                        typeof textPlaceholder === "string"
                          ? textPlaceholder
                          : "GitHub, Live Demo, Verify..."
                      }
                      style={{
                        width: "100%",
                        padding: "6px 9px",
                        fontSize: 12,
                        borderRadius: 7,
                        border: "1px solid rgba(255, 255, 255, 0.16)",
                        background: "rgba(255, 255, 255, 0.06)",
                        color: "#ffffff",
                        outline: "none",
                        boxSizing: "border-box",
                      }}
                    />
                  </div>
                )}

                {hint && (
                  <p style={{ margin: 0, fontSize: 10.5, color: "#94a3b8", lineHeight: 1.35 }}>
                    {hint}
                  </p>
                )}

                {extra && (
                  <div
                    style={{
                      borderTop: "1px solid rgba(255, 255, 255, 0.08)",
                      paddingTop: 8,
                    }}
                  >
                    {extra}
                  </div>
                )}

                <div
                  style={{
                    display: "flex",
                    alignItems: "center",
                    justifyContent: "space-between",
                    gap: 6,
                    paddingTop: 4,
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    {(linked || onRemove) && (
                      <button
                        type="button"
                        onClick={handleRemove}
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 4,
                          padding: "5px 8px",
                          fontSize: 11,
                          fontWeight: 600,
                          borderRadius: 6,
                          border: "1px solid rgba(244, 63, 94, 0.35)",
                          background: "rgba(244, 63, 94, 0.12)",
                          color: "#fda4af",
                          cursor: "pointer",
                        }}
                      >
                        <Trash2 style={{ width: 12, height: 12 }} />
                        Remove
                      </button>
                    )}
                    {previewHref && (
                      <a
                        href={previewHref}
                        target="_blank"
                        rel="noopener noreferrer"
                        style={{
                          display: "inline-flex",
                          alignItems: "center",
                          gap: 4,
                          padding: "5px 8px",
                          fontSize: 11,
                          fontWeight: 600,
                          borderRadius: 6,
                          border: "1px solid rgba(56, 189, 248, 0.3)",
                          background: "rgba(56, 189, 248, 0.1)",
                          color: "#7dd3fc",
                          textDecoration: "none",
                        }}
                      >
                        <ExternalLink style={{ width: 12, height: 12 }} />
                        Open
                      </a>
                    )}
                  </div>

                  <button
                    type="button"
                    onClick={applyChanges}
                    style={{
                      display: "inline-flex",
                      alignItems: "center",
                      gap: 4,
                      padding: "5px 12px",
                      fontSize: 11.5,
                      fontWeight: 700,
                      borderRadius: 6,
                      border: 0,
                      background: "linear-gradient(135deg, #7c3aed, #06b6d4)",
                      color: "#ffffff",
                      cursor: "pointer",
                    }}
                  >
                    <Check style={{ width: 12, height: 12 }} />
                    Save Link
                  </button>
                </div>
              </div>
            </div>
          </>,
          document.body
        )}
    </>
  )
}
