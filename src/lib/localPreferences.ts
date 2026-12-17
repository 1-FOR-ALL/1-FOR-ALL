export function readLocalPreference(key: string): string | null {
  try {
    return window.localStorage.getItem(key)
  } catch {
    return null
  }
}

/** 回傳是否寫進 localStorage；寫不進去時不拋錯 */
export function writeLocalPreference(key: string, value: string): boolean {
  try {
    window.localStorage.setItem(key, value)
    return true
  } catch {
    // Preferences remain usable in the current page without browser storage.
    return false
  }
}

export function removeLocalPreference(key: string) {
  try {
    window.localStorage.removeItem(key)
  } catch {
    // Same as writeLocalPreference: the in-page state still changes.
  }
}
