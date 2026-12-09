import type { EditFn } from './Editable'
import { removeItem } from '@/features/resume-templates/engine/lib/sections'

export function runItemDelete(edit: EditFn, sectionKey: string, id: string): void {
  edit((c) => removeItem(c, sectionKey, id))
}
