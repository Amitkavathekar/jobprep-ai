import '@/features/resume-templates/engine/styles/fonts.css'
import '@/features/resume-templates/engine/styles/fonts-arabic-fallback.css'
import '@/features/resume-templates/engine/styles/artboard.css'
import type { FitVector } from '@/features/resume-templates/engine/lib/fitOnePage'
import './templates.css'
import '@/features/resume-templates/engine/styles/rtl-canvas.css'
import { memo } from 'react'
import type { ResumeDocument } from '@/features/resume-templates/engine/types/document'
import type { RenderMode } from '@/features/resume-templates/engine/types/template'
import { getTemplate } from './registry'
import { Artboard } from './_shared/Artboard'
import type { EditFn, MetaEditFn } from './_shared/Editable'

/** Renders a resume document using its selected template. Passing `edit` turns
 * on inline (WYSIWYG) editing of text directly on the canvas; `editMeta` enables
 * the per-section settings gear. */
export const TemplateRenderer = memo(function TemplateRenderer({
  doc,
  mode = 'preview',
  edit,
  editMeta,
  fitScale = 1,
  fit,
  onAddSection,
  onMoveSection,
  onRemoveSection,
}: {
  doc: ResumeDocument
  mode?: RenderMode
  edit?: EditFn
  editMeta?: MetaEditFn
  fitScale?: number
  /** Magic fit's two scales (type, spacing); wins over fitScale. */
  fit?: FitVector
  onAddSection?: () => void
  onMoveSection?: (sectionKey: string, delta: -1 | 1, inAside?: boolean) => void
  onRemoveSection?: (sectionKey: string, title: string) => void
}) {
  const config = getTemplate(doc.metadata.template)
  if (config.Component) {
    const Custom = config.Component
    return <Custom doc={doc} mode={mode} />
  }
  return (
    <Artboard
      doc={doc}
      config={config}
      mode={mode}
      edit={edit}
      editMeta={editMeta}
      fitScale={fitScale}
      fit={fit}
      onAddSection={onAddSection}
      onMoveSection={onMoveSection}
      onRemoveSection={onRemoveSection}
    />
  )
})
