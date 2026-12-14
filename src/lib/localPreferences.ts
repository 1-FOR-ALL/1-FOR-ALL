export function readLocalPreference(key: string): string | null {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

export function writeLocalPreference(key: string, value: string) {
  try {
    window.localStorage.setItem(key, value)
  } catch {
    // Preferences remain usable in the current page without browser storage.
  }
}

export function removeLocalPreference(key: string) {
  try {
    window.localStorage.removeItem(key)
  } catch {
    // Same as writeLocalPreference: the in-page state still changes.
  }
}
