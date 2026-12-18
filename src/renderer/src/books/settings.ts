import type { BookSettings, Config } from '../../../main/config'

/** Persist reading settings. UPDATE_CONFIG, not SET_CONFIG: the latter
 * recomputes the active mode from app_mode (see ConvertStudio). */
export async function saveBookSettings(
  config: Config,
  next: BookSettings,
  dispatch: (a: { type: 'UPDATE_CONFIG'; payload: Config }) => void
): Promise<void> {
  const updated: Config = { ...config, utilities: { ...config.utilities, books: next } }
  dispatch({ type: 'UPDATE_CONFIG', payload: updated })
  await window.api.config.save(updated)
}
