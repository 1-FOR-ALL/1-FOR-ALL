import { createContext, useContext } from 'react'

/** 頁面是否位於目前顯示的頁籤；保持掛載的背景頁籤為 false。頁籤外渲染的頁面預設為 true */
export const ActiveTabContext = createContext(true)

/** 背景頁籤不得顯示對話框、自行導向或回應全域按鍵 */
export function useIsActiveTab(): boolean {
  return useContext(ActiveTabContext)
}
