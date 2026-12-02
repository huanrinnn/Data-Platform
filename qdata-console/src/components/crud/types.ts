import type { SelectOption, TreeSelectOption } from 'naive-ui'

/** Declarative filter for the query bar above a list. */
export interface FilterDef {
  key: string
  label: string
  type: 'input' | 'select'
  placeholder?: string
  width?: number
  options?: SelectOption[]
  /** default value; reset() returns to this */
  defaultValue?: string | number | null
}

/** Declarative field for the create/edit drawer. */
export interface FieldDef {
  key: string
  label: string
  type: 'input' | 'number' | 'textarea' | 'select' | 'radio' | 'switch' | 'tree-select'
  placeholder?: string
  required?: boolean
  /** full-width row inside the 2-column layout */
  span?: 1 | 2
  options?: SelectOption[] | TreeSelectOption[]
  disabled?: boolean
  /** edit mode only (e.g. unique keys) */
  disabledOnEdit?: boolean
  help?: string
  min?: number
  max?: number
}

/** Permission codes the page enforces at the button level. */
export interface CrudPerms {
  add?: string
  edit?: string
  remove?: string
  export?: string
}

export interface ExportTarget {
  url: string
  filename: string
  /** body/query actually sent; defaults to the current filter values */
  params?: Record<string, unknown>
}
