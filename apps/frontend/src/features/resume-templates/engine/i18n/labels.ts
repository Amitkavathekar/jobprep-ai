import { useCallback } from 'react'
import { fill } from './fill'
import type { Label } from './verbatim'

export { verbatim, type Label, type LabelText, type Verbatim } from './verbatim'

type Values = Record<string, string | number>

export function useLabel() {
  return useCallback((text: Label, values?: Values): string => (values ? fill(text, values) : text), [])
}

export function label(text: Label, values?: Values): string {
  return values ? fill(text, values) : text
}
