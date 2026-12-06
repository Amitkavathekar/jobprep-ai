"use client"

import { Fragment, useCallback, useEffect, useRef } from 'react'
import type { ClipboardEvent, KeyboardEvent } from 'react'
import type { ResumeContent } from '@/features/resume-templates/engine/types/document'
import type { Metadata } from '@/features/resume-templates/engine/types/metadata'
import { RichText } from './atoms'
import { keywordChunks } from '@/features/resume-templates/engine/lib/keywordChunks'
import { sanitizeHtml } from '@/features/resume-templates/engine/lib/sanitize'
import type { Label } from '@/features/resume-templates/engine/i18n/labels'

export type EditFn = (recipe: (c: ResumeContent) => void) => void
export type MetaEditFn = (recipe: (m: Metadata) => void) => void

type Tag = 'span' | 'div' | 'p' | 'li' | 'h1' | 'h2'

const INLINE_TAG_RE = /<\/?(?:b|strong|i|em|u|s|del|strike|span|p|br|ul|ol|li|a)\b/i

function hasInlineTags(value?: string): boolean {
  return Boolean(value && INLINE_TAG_RE.test(value))
}

function readPlainText(el: HTMLElement): string {
  return (el.innerText ?? el.textContent ?? '')
    .replace(/\u00a0/g, ' ')
    .replace(/\r\n/g, '\n')
    .replace(/\n$/, '')
}

function readRichHtml(el: HTMLElement): string {
  const text = (el.innerText ?? el.textContent ?? '').replace(/\u00a0/g, ' ').trim()
  if (!text) return ''
  return sanitizeHtml(el.innerHTML.trim())
}

function readEditableValue(el: HTMLElement, rich?: boolean): string {
  if (rich) return readRichHtml(el)
  return readPlainText(el)
}

function setElementValue(el: HTMLElement, value: string, rich?: boolean) {
  if (rich) {
    const clean = sanitizeHtml(value || '')
    if (el.innerHTML !== clean) {
      el.innerHTML = clean
    }
  } else {
    const next = hasInlineTags(value)
      ? (value || '').replace(/<\/?[a-z][^>]*>/gi, '')
      : value || ''
    if (el.textContent !== next) {
      el.textContent = next
    }
  }
}

function engageParent(el: HTMLElement | null) {
  const parent = el?.closest('.rm-item, .rm-mini')
  if (parent) parent.setAttribute('data-engaged', 'true')
}

function disengageParent(el: HTMLElement | null) {
  const parent = el?.closest('.rm-item, .rm-mini')
  if (parent && !parent.contains(document.activeElement)) {
    parent.removeAttribute('data-engaged')
  }
}

export function Ed({
  edit,
  value,
  apply,
  rich,
  multiline,
  onEnter,
  as,
  className,
  placeholder,
  spellCheck,
  chunk,
  onPasteLines,
  optional,
  label,
  dir,
}: {
  edit?: EditFn
  value: string
  apply: (c: ResumeContent, v: string) => void
  rich?: boolean
  multiline?: boolean
  onEnter?: () => void
  as?: Tag
  className?: string
  placeholder?: Label
  spellCheck?: boolean
  chunk?: boolean
  onPasteLines?: (lines: string[]) => void
  optional?: boolean
  label?: string
  dir?: 'auto'
}) {
  const elRef = useRef<HTMLElement>(null)

  const syncDom = useCallback(() => {
    const el = elRef.current
    if (!el || document.activeElement === el) return
    setElementValue(el, value, rich)
  }, [value, rich])

  useEffect(() => {
    if (!edit) return
    syncDom()
  }, [edit, syncDom])

  const commit = useCallback(() => {
    const el = elRef.current
    if (!el || !edit) return
    const next = readEditableValue(el, rich)
    const prev = rich ? sanitizeHtml(value || '') : value || ''
    if (next !== prev) {
      edit((c) => apply(c, next))
    }
  }, [apply, edit, rich, value])

  useEffect(() => {
    const el = elRef.current
    if (!edit || !el) return
    const onFormatCommit = () => commit()
    el.addEventListener('rm-format-commit', onFormatCommit)
    return () => el.removeEventListener('rm-format-commit', onFormatCommit)
  }, [edit, commit])

  if (!edit) {
    if (dir) return <span dir={dir} className={className}>{value}</span>
    if (rich) return <RichText html={value} className={className} />
    if (chunk && value) {
      const pieces = keywordChunks(value, '')
      const inner = pieces.map((piece, i) => (
        <Fragment key={i}>
          {i > 0 ? ' ' : null}
          {piece.includes(' ') ? <span className="rm-kw-tail">{piece}</span> : piece}
        </Fragment>
      ))
      return className ? <span className={className}>{inner}</span> : <>{inner}</>
    }
    if (as) {
      const T = as
      return <T className={className}>{value}</T>
    }
    return className ? <span className={className}>{value}</span> : <>{value || ''}</>
  }

  const TagName = (as ?? (rich ? 'div' : 'span')) as 'span'
  const mergedClass = [
    'rm-editable',
    rich ? 'rm-rich' : '',
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ')

  const handleKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    if (e.key === 'Escape') {
      e.preventDefault()
      const el = elRef.current
      if (el) {
        setElementValue(el, value, rich)
        el.blur()
      }
      return
    }
    if (e.key === 'Enter' && !multiline && !rich) {
      e.preventDefault()
      elRef.current?.blur()
      onEnter?.()
      return
    }
    if ((e.ctrlKey || e.metaKey) && ['b', 'i', 'u'].includes(e.key.toLowerCase())) {
      window.setTimeout(() => commit(), 0)
    }
  }

  const handlePaste = (e: ClipboardEvent<HTMLElement>) => {
    const plain = e.clipboardData?.getData('text/plain') ?? ''
    if (!plain) return
    const lines = plain
      .split(/\r?\n/)
      .map((l) => l.replace(/^[•\-*▪▫‣●◦>\s]+/, '').trim())
      .filter(Boolean)
    if (onPasteLines && lines.length > 1) {
      e.preventDefault()
      onPasteLines(lines)
      return
    }
    if (!rich) {
      e.preventDefault()
      const textToInsert = multiline ? plain : plain.replace(/\r?\n+/g, ' ')
      if (typeof document.execCommand === 'function') {
        document.execCommand('insertText', false, textToInsert)
      } else if (elRef.current) {
        elRef.current.textContent = (elRef.current.textContent || '') + textToInsert
      }
    }
  }

  return (
    <TagName
      ref={(node: HTMLElement | null) => {
        elRef.current = node
        if (node && document.activeElement !== node) {
          setElementValue(node, value, rich)
        }
      }}
      dir={dir}
      className={mergedClass}
      contentEditable
      suppressContentEditableWarning
      spellCheck={spellCheck ?? true}
      aria-label={label || placeholder || undefined}
      data-placeholder={placeholder || undefined}
      data-optional={optional ? '' : undefined}
      onFocus={() => engageParent(elRef.current)}
      onBlur={() => {
        commit()
        disengageParent(elRef.current)
      }}
      onKeyDown={handleKeyDown}
      onPaste={handlePaste}
    />
  )
}

export function EdMeta({
  editMeta,
  value,
  apply,
  as,
  className,
  placeholder,
}: {
  editMeta?: MetaEditFn
  value: string
  apply: (m: Metadata, v: string) => void
  as?: Tag
  className?: string
  placeholder?: Label
}) {
  const elRef = useRef<HTMLElement>(null)

  useEffect(() => {
    const el = elRef.current
    if (!editMeta || !el || document.activeElement === el) return
    if (el.textContent !== (value || '')) {
      el.textContent = value || ''
    }
  }, [editMeta, value])

  const T = (as ?? 'span') as 'span'
  if (!editMeta) {
    return <T className={className}>{value}</T>
  }

  const mergedClass = ['rm-editable', className ?? ''].filter(Boolean).join(' ')

  return (
    <T
      ref={(node: HTMLElement | null) => {
        elRef.current = node
        if (node && document.activeElement !== node && node.textContent !== (value || '')) {
          node.textContent = value || ''
        }
      }}
      className={mergedClass}
      contentEditable
      suppressContentEditableWarning
      data-placeholder={placeholder || undefined}
      onBlur={() => {
        const el = elRef.current
        if (!el) return
        const next = readPlainText(el)
        if (next !== (value || '')) {
          editMeta((m) => apply(m, next))
        }
      }}
      onKeyDown={(e: KeyboardEvent<HTMLElement>) => {
        if (e.key === 'Escape') {
          e.preventDefault()
          const el = elRef.current
          if (el) {
            el.textContent = value || ''
            el.blur()
          }
          return
        }
        if (e.key === 'Enter') {
          e.preventDefault()
          elRef.current?.blur()
        }
      }}
    />
  )
}
