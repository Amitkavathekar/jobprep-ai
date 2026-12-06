import type { ReactNode } from 'react'
import type { Label } from '@/features/resume-templates/engine/i18n/labels'

export function LinkButton({
  href,
  renderTrigger,
}: {
  href?: string
  onChange: (v: string) => void
  label: string
  text?: string
  onText?: (v: string) => void
  onRemove?: () => void
  extra?: ReactNode
  renderTrigger?: (open: (e: { currentTarget: EventTarget | null; preventDefault: () => void }) => void, linked: boolean) => ReactNode
  hint?: string
  textPlaceholder?: Label
  clickable?: boolean
}) {
  if (renderTrigger) {
    return <>{renderTrigger(() => {}, Boolean(href))}</>
  }
  return null
}
