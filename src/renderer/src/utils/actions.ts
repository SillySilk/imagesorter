import type { Action } from '../../../main/config'

/** What each bindable action is called, everywhere it is shown. */
export const ACTIONS: { value: Action; label: string }[] = [
  { value: 'keep', label: 'Keep' },
  { value: 'reject', label: 'Reject' },
  { value: 'delete', label: 'Delete for good' },
  { value: 'next', label: 'Next' },
  { value: 'previous', label: 'Previous' },
  { value: 'skip', label: 'Skip' },
  { value: 'random', label: 'Random' },
  { value: 'zoom_in', label: 'Zoom in' },
  { value: 'zoom_out', label: 'Zoom out' },
  { value: 'fit_to_page', label: 'Fit to window' },
  { value: 'context_menu', label: 'Menu' },
  { value: 'disabled', label: 'Nothing' }
]

export const actionLabel = (a: Action): string => ACTIONS.find(x => x.value === a)?.label ?? a
