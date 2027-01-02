import { subscribeToTaskChanges } from './indexedTaskStorage'

// BroadcastChannel 也會送到同分頁的其他訂閱者。無法開啟頻道時，改由寫入端直接通知清單。
const localChanges = new EventTarget()

export function subscribeToTaskListChanges(reload: () => void) {
  const unsubscribe = subscribeToTaskChanges(reload)
  if (unsubscribe) return unsubscribe
  localChanges.addEventListener('change', reload)
  return () => localChanges.removeEventListener('change', reload)
}

export function notifyLocalTaskChange() {
  localChanges.dispatchEvent(new Event('change'))
}
