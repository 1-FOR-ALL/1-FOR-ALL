import { useCallback, useEffect, useState } from 'react'
import { ApiError } from '../../../lib/api/client'
import type { DocContent, DocTemplate, FileItem } from '../domain/types'
import { getItem } from './apiCalls'

/**
 * 後端模式的文件內文（design：「文件內文在需要時才讀」）：清單不含內文，編輯、預覽、Word、列印需要時才讀 GET /api/files/:id。
 * 以 id + version 快取：文件存成新版本後才重讀。示範模式的內文已在 item.doc 裡，不送請求。
 */

const TEMPLATES: readonly DocTemplate[] = ['blank', 'meeting', 'report', 'notice']
const cache = new Map<string, Promise<DocContent>>()
const keyOf = (item: Pick<FileItem, 'id' | 'version'>) => `${item.id}\n${item.version}`

function contentOf(value: unknown, item: FileItem): DocContent {
  const dto = (typeof value === 'object' && value !== null ? value : {}) as Record<string, unknown>
  if (typeof dto.body !== 'string' && dto.body !== null) throw new ApiError(0, '伺服器回應的格式不正確')
  const template = TEMPLATES.includes(dto.template as DocTemplate) ? (dto.template as DocTemplate) : 'blank'
  return {
    template,
    // 文件的主題就是檔名（後端不另外存標題）
    title: typeof dto.name === 'string' ? dto.name : item.name,
    date: typeof dto.date === 'string' ? dto.date : item.date,
    body: typeof dto.body === 'string' ? dto.body : '',
  }
}

/** 讀取文件內文；同一 id + version 只送一次請求，失敗的結果不快取 */
export function loadDocContent(item: FileItem): Promise<DocContent> {
  if (item.doc) return Promise.resolve(item.doc)
  const key = keyOf(item)
  let pending = cache.get(key)
  if (!pending) {
    pending = getItem(item.id).then((value) => contentOf(value, item))
    cache.set(key, pending)
    pending.catch(() => {
      if (cache.get(key) === pending) cache.delete(key)
    })
  }
  return pending
}

export type DocContentState =
  { status: 'loading' } | { status: 'failed'; error: unknown } | { status: 'ready'; doc: DocContent; version: string }

/**
 * React hook：文件內文與讀取狀態。版本變了（例如別人存了新版）時重讀，
 * 讀到新版之前保留上一版的內文，畫面上的表單不會被換成「載入中…」。
 */
export function useDocContent(item: FileItem): DocContentState & { reload: () => void } {
  const [state, setState] = useState<DocContentState & { key: string; id: string }>(() =>
    item.doc
      ? { status: 'ready', doc: item.doc, version: item.version, key: keyOf(item), id: item.id }
      : { status: 'loading', key: '', id: item.id },
  )
  const [attempt, setAttempt] = useState(0)
  const key = keyOf(item)

  useEffect(() => {
    if (state.key === key && state.status === 'ready') return
    let active = true
    loadDocContent(item).then(
      (doc) => active && setState({ status: 'ready', doc, version: item.version, key, id: item.id }),
      (error) =>
        active &&
        setState((previous) =>
          previous.status === 'ready' && previous.id === item.id ? previous : { status: 'failed', error, key, id: item.id },
        ),
    )
    return () => {
      active = false
    }
    // item 依 key 判斷是否換了文件或版本；attempt 是重新載入
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, attempt])

  const reload = useCallback(() => {
    setState((previous) => (previous.status === 'failed' ? { status: 'loading', key: '', id: previous.id } : previous))
    setAttempt((count) => count + 1)
  }, [])

  if (state.id !== item.id) return { status: 'loading', reload }
  return { ...state, reload }
}

/** 測試用：清除快取 */
export function resetDocContent() {
  cache.clear()
}
