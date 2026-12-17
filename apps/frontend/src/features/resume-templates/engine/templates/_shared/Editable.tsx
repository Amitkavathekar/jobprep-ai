"use client"

import { Fragment, createContext, useCallback, useContext, useEffect, useRef, useState } from 'react'
import type { ClipboardEvent, KeyboardEvent } from 'react'
import type { ResumeContent } from '@/features/resume-templates/engine/types/document'
import type { Metadata } from '@/features/resume-templates/engine/types/metadata'
import { RichText } from './atoms'
import { keywordChunks } from '@/features/resume-templates/engine/lib/keywordChunks'
import { sanitizeHtml } from '@/features/resume-templates/engine/lib/sanitize'
import type { Label } from '@/features/resume-templates/engine/i18n/labels'
import { validateTextContent } from '@/utils/resumeValidation'

function toPlainValidationText(raw: string, rich?: boolean): string {
  if (!rich) return (raw || '').trim()
  return (raw || '')
    .replace(/<br\s*\/?>/gi, ' ')
    .replace(/<\/(?:p|div|li)>/gi, ' ')
    .replace(/<[^>]*>/g, '')
    .replace(/&nbsp;/gi, ' ')
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .trim()
}

function getCurrentLineBeforeCaret(root: HTMLElement): string | null {
  if (typeof window === 'undefined') return null
  const sel = window.getSelection()
  if (!sel || sel.rangeCount === 0) return null
  const range = sel.getRangeAt(0)
  if (!root.contains(range.startContainer)) return null
  const preRange = document.createRange()
  preRange.selectNodeContents(root)
  preRange.setEnd(range.startContainer, range.startOffset)
  const frag = preRange.cloneContents()
  const div = document.createElement('div')
  div.appendChild(frag)
  div.querySelectorAll('br').forEach((br) => br.replaceWith('\n'))
  div.querySelectorAll('p, div, li').forEach((blk) => {
    blk.prepend('\n')
  })
  const text = (div.textContent || '').replace(/\u00a0/g, ' ')
  const lines = text.split('\n')
  return lines[lines.length - 1] ?? ''
}

export const ValidationDisabledContext = createContext(false)
export function useValidationDisabled() {
  return useContext(ValidationDisabledContext)
}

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
  validate,
  skipValidation,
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
  validate?: (value: string) => string | null
  skipValidation?: boolean
}) {
  const elRef = useRef<HTMLElement>(null)
  const validationDisabled = useContext(ValidationDisabledContext)
  const runValidate = useCallback(
    (plain: string): string | null => {
      if (skipValidation || validationDisabled) return null
      if (validate) return validate(plain)
      return plain ? validateTextContent(plain, label || placeholder || 'Field') : null
    },
    [label, placeholder, skipValidation, validate, validationDisabled]
  )
  const [liveError, setLiveError] = useState<string | null>(() =>
    edit ? runValidate(toPlainValidationText(value, rich)) : null
  )

  useEffect(() => {
    if (!edit) {
      setLiveError(null)
      return
    }
    const el = elRef.current
    if (el && document.activeElement === el) return
    setLiveError(runValidate(toPlainValidationText(value, rich)))
  }, [edit, rich, runValidate, value])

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
    liveError ? 'rm-invalid-underline' : '',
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
        setLiveError(runValidate(toPlainValidationText(value, rich)))
        el.blur()
      }
      return
    }
    if (e.key === 'Enter' && !e.shiftKey) {
      if (onEnter) {
        e.preventDefault()
        if (rich) {
          const el = elRef.current
          const hasText = Boolean(el && readPlainText(el).trim().length > 0)
          commit()
          if (hasText) {
            onEnter()
          } else {
            el?.blur()
          }
        } else {
          elRef.current?.blur()
          onEnter()
        }
        return
      }
      if (multiline || rich) {
        const el = elRef.current
        const currentLine = el ? getCurrentLineBeforeCaret(el) : null
        const bulletMatch = currentLine?.match(/^([ \t]*(?:[•‣▪▫●◦]|[-*]))([ \t]+)(.*)$/)
        if (bulletMatch && bulletMatch[3].trim().length > 0) {
          e.preventDefault()
          const prefix = `${bulletMatch[1]} `
          if (rich && typeof document.execCommand === 'function') {
            document.execCommand('insertLineBreak', false)
            document.execCommand('insertText', false, prefix)
          } else if (typeof document.execCommand === 'function') {
            document.execCommand('insertText', false, `\n${prefix}`)
          }
          return
        }
      }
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
      aria-invalid={liveError ? true : undefined}
      title={liveError || undefined}
      data-placeholder={placeholder || undefined}
      data-optional={optional ? '' : undefined}
      onFocus={() => engageParent(elRef.current)}
      onInput={() => {
        if (elRef.current) {
          setLiveError(runValidate(readPlainText(elRef.current)))
        }
      }}
      onBlur={() => {
        if (elRef.current) {
          setLiveError(runValidate(readPlainText(elRef.current)))
        }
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
  const validationDisabled = useContext(ValidationDisabledContext)
  const [liveError, setLiveError] = useState<string | null>(() =>
    editMeta && value && !validationDisabled ? validateTextContent(value, 'Section Heading') : null
  )

  useEffect(() => {
    const el = elRef.current
    if (!editMeta) {
      setLiveError(null)
      return
    }
    if (!el || document.activeElement === el) return
    if (el.textContent !== (value || '')) {
      el.textContent = value || ''
    }
    setLiveError(value && !validationDisabled ? validateTextContent(value, 'Section Heading') : null)
  }, [editMeta, validationDisabled, value])

  const T = (as ?? 'span') as 'span'
  if (!editMeta) {
    return <T className={className}>{value}</T>
  }

  const mergedClass = [
    'rm-editable',
    liveError ? 'rm-invalid-underline' : '',
    className ?? '',
  ]
    .filter(Boolean)
    .join(' ')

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
      aria-invalid={liveError ? true : undefined}
      title={liveError || undefined}
      data-placeholder={placeholder || undefined}
      onInput={() => {
        if (elRef.current) {
          const txt = readPlainText(elRef.current)
          setLiveError(txt && !validationDisabled ? validateTextContent(txt, 'Section Heading') : null)
        }
      }}
      onBlur={() => {
        const el = elRef.current
        if (!el) return
        const next = readPlainText(el)
        setLiveError(next && !validationDisabled ? validateTextContent(next, 'Section Heading') : null)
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
            setLiveError(value && !validationDisabled ? validateTextContent(value, 'Section Heading') : null)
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
