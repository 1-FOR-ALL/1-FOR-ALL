import { useCallback, useEffect, useMemo, useReducer, useRef, type ReactNode } from 'react'
import { useCurrentUser } from '../../auth/currentUserContext'
import { ApiError } from '../../lib/api/client'
import * as api from './api'
import {
  BroadcastsContext,
  type BroadcastsContextValue,
  type EndOutcome,
  type ListScope,
  type LoadState,
  type WatchScope,
} from './broadcastsContext'
import { getBroadcastStatus } from './status'
import * as store from './store'
import type { Broadcast } from './types'
import { validateBroadcastForm } from './validation'

/** 重新讀取的間隔（和示範模式的到期檢查相同） */
export const TICK_MS = 30_000
/** 寫入送出後才取消：後端可能稍後才完成，隔這麼久再重新讀取一次 */
export const RECHECK_MS = 3_000
/** 歷史搜尋：停止輸入這麼久之後才向後端搜尋 */
export const SEARCH_DELAY_MS = 300

interface State {
  now: Date
  /** 後端回傳的清單；null 表示還沒讀到 */
  lists: Record<ListScope, Broadcast[] | null>
  load: Record<ListScope, LoadState>
  /**
   * 不帶搜尋字時有沒有任何歷史廣播；null 表示還不知道（還沒讀到，或被後端拒絕之後還沒重新確認）。
   * 只有不帶搜尋字的讀取回傳空的清單才能斷定「沒有」；不知道時畫面保留搜尋框，使用者才清得掉搜尋字
   */
  hasHistory: boolean | null
  /** 搜尋框裡的文字（還沒送給後端的也算） */
  historyQuery: string
  /** 目前的歷史清單是用哪個搜尋字讀到的（去掉前後空白）；還沒讀到時是 null */
  historyListQuery: string | null
  /**
   * 搜尋失敗的搜尋字（去掉前後空白；清單還是上一個字的結果）。搜尋框暫時改成別的字時仍留著，
   * 改回這個字時不會重新讀取，要靠它恢復「搜尋失敗」與「重試」；重新讀取或讀到資料時清掉
   */
  historyFailedQuery: string | null
  /** 結束請求已經送出、結果還沒回來的廣播 */
  endingIds: ReadonlySet<string>
}

type Action =
  | { type: 'loaded'; scope: ListScope; rows: Broadcast[]; query: string; at: Date }
  | { type: 'failed'; scope: ListScope; query: string }
  /** 後端拒絕（403）：這位登入者不能讀這份清單，已讀到的資料也不能再顯示 */
  | { type: 'forbidden'; scope: ListScope }
  /** 這份清單不再使用，或要從頭讀起：清掉資料，回到讀取中 */
  | { type: 'cleared'; scope: ListScope }
  /** 讀取失敗後重試：還沒有資料時回到讀取中 */
  | { type: 'retrying'; scope: ListScope }
  | { type: 'reset'; at: Date }
  | { type: 'tick'; at: Date }
  | { type: 'query'; text: string }
  /** 結束請求送出 */
  | { type: 'ending'; id: string }
  /** 結束請求的結果回來了；gone 表示後端確認這則廣播已經下線（這次結束成功，或早就下線） */
  | { type: 'endSettled'; id: string; gone: boolean }

const initialState = (at: Date): State => ({
  now: at,
  lists: { live: null, manage: null, history: null },
  load: { live: 'loading', manage: 'loading', history: 'loading' },
  hasHistory: null,
  historyQuery: '',
  historyListQuery: null,
  historyFailedQuery: null,
  endingIds: new Set(),
})

function reducer(state: State, action: Action): State {
  switch (action.type) {
    case 'loaded': {
      const { scope, rows, query } = action
      // 沒有搜尋字的結果才能斷定「完全沒有歷史廣播」；有搜尋字時只能從「有結果」推得「有歷史廣播」
      const hasHistory = scope !== 'history' ? state.hasHistory : query === '' ? rows.length > 0 : rows.length > 0 ? true : state.hasHistory
      return {
        ...state,
        // 一併更新現在時間：剛發布或剛結束的廣播才會立即反映，不必等下一次 tick
        now: action.at,
        lists: { ...state.lists, [scope]: rows },
        load: { ...state.load, [scope]: 'ready' },
        hasHistory,
        ...(scope === 'history' ? { historyListQuery: query, historyFailedQuery: null } : null),
      }
    }
    case 'failed':
      if (state.lists[action.scope] !== null) {
        // 讀到過資料就繼續顯示，不顯示錯誤（定時重新讀取失敗）。
        // 例外：歷史清單是另一個搜尋字的結果，這次失敗的是新搜尋字——畫面上的不是它的結果，要說明搜尋失敗
        if (action.scope !== 'history' || action.query === state.historyListQuery || action.query === state.historyFailedQuery) return state
        return { ...state, historyFailedQuery: action.query }
      }
      // 從未讀到才是讀取失敗；已經被後端拒絕的清單，之後連不上也維持「沒有權限」
      if (state.load[action.scope] === 'error' || state.load[action.scope] === 'forbidden') return state
      return { ...state, load: { ...state.load, [action.scope]: 'error' } }
    case 'forbidden':
      if (state.load[action.scope] === 'forbidden') return state
      return {
        ...state,
        lists: { ...state.lists, [action.scope]: null },
        load: { ...state.load, [action.scope]: 'forbidden' },
        // 搜尋字留著（重試時照樣用它搜尋）；有沒有歷史廣播要等重新讀到才知道
        ...(action.scope === 'history' ? { hasHistory: null, historyListQuery: null, historyFailedQuery: null } : null),
      }
    case 'cleared':
      if (state.lists[action.scope] === null && state.load[action.scope] === 'loading') return state
      return {
        ...state,
        lists: { ...state.lists, [action.scope]: null },
        load: { ...state.load, [action.scope]: 'loading' },
        ...(action.scope === 'history' ? { historyListQuery: null, historyFailedQuery: null } : null),
      }
    case 'retrying':
      if (action.scope === 'history' && state.historyFailedQuery !== null) return { ...state, historyFailedQuery: null }
      if (state.load[action.scope] !== 'error' && state.load[action.scope] !== 'forbidden') return state
      return { ...state, load: { ...state.load, [action.scope]: 'loading' } }
    case 'reset':
      return initialState(action.at)
    case 'tick':
      return { ...state, now: action.at }
    case 'ending':
      return state.endingIds.has(action.id) ? state : { ...state, endingIds: new Set(state.endingIds).add(action.id) }
    case 'endSettled': {
      const endingIds = new Set(state.endingIds)
      endingIds.delete(action.id)
      if (!action.gone) return { ...state, endingIds }
      // 後端已經確認下線：先從管理與播放中的清單拿掉，不等重新讀取。
      // 重新讀取很慢或失敗時，畫面上才不會留著還能再按一次「結束廣播」的舊卡片
      const without = (rows: Broadcast[] | null) => rows && rows.filter((item) => item.id !== action.id)
      return { ...state, endingIds, lists: { ...state.lists, live: without(state.lists.live), manage: without(state.lists.manage) } }
    }
    case 'query':
      // 只記下搜尋框的文字。失敗的搜尋字不在這裡清掉：只改前後空白、或暫時改成別的字又改回來時，
      // 送給後端的搜尋字沒變、不會重新讀取，畫面要回到「搜尋失敗」與「重試」。真的重新讀取時才清掉（見 setHistoryQuery）
      return action.text === state.historyQuery ? state : { ...state, historyQuery: action.text }
  }
}

const zero = (): Record<ListScope, number> => ({ live: 0, manage: 0, history: 0 })

/**
 * 後端模式的廣播資料層（設定了後端網址時）：
 * - 播放中的清單登入後就讀；管理與歷史清單只在頁面 watch 期間讀（一般員工沒有權限讀，主管不在廣播管理時也不必讀）。
 * - 每 30 秒重新讀取一次，分頁在背景時暫停、回到前景立即補讀；自己寫入之後立即重新讀取。
 * - 廣播的狀態以後端回報的為準，不用使用者電腦的時間判斷開始或到期（電腦時間不準也不會提前或延後下線）；
 *   到了開始或結束時間的廣播，下一次重新讀取（最多 30 秒）才會出現或消失。
 * - 後端明確拒絕（403）時清掉那份清單並顯示沒有權限；連線中斷等其他失敗則保留已讀到的資料。
 */
export function ApiBroadcastsProvider({ children }: { children: ReactNode }) {
  const { currentUser } = useCurrentUser()
  const [state, dispatch] = useReducer(reducer, undefined, () => initialState(new Date()))

  /** 各清單已發出的讀取次數；每次讀取拿一個遞增的序號 */
  const issued = useRef(zero())
  /**
   * 各清單已採用的最新序號：序號不大於它的回應都丟棄（較早發出卻較晚回來，或發出之後清單已被清掉、已有新的寫入）。
   * 後端的答覆（讀到資料、明確拒絕）都算採用；沒有答覆的失敗不算
   */
  const applied = useRef(zero())
  /** 各清單有幾個頁面正在使用 */
  const watchers = useRef({ manage: 0, history: 0 })
  /** 已送給後端的搜尋字（去掉前後空白） */
  const query = useRef('')
  const searchTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  /**
   * 進行中的結束請求（廣播 id → 那次請求）。放在資料層而不是管理頁：使用者離開管理頁再回來時請求還在跑，
   * 同一則廣播不能再送一次。登入者換人時整個換掉，前一位的請求回來時不影響下一位
   */
  const endRequests = useRef(new Map<string, Promise<EndOutcome>>())

  const load = useCallback(async (scope: ListScope) => {
    const seq = ++issued.current[scope]
    const q = scope === 'history' ? query.current : ''
    /** 已經採用了更新的答覆：這次的回應不論成功或失敗都丟棄 */
    const superseded = () => seq <= applied.current[scope]
    /** 發出之後搜尋字換了：這份結果（或這次失敗）不是現在要的 */
    const otherQuery = () => scope === 'history' && q !== query.current
    try {
      const rows = await (scope === 'live' ? api.fetchLive() : scope === 'manage' ? api.fetchManage() : api.fetchHistory(q))
      if (superseded() || otherQuery()) return
      applied.current[scope] = seq
      dispatch({ type: 'loaded', scope, rows, query: q, at: new Date() })
    } catch (error) {
      if (superseded()) return
      // 連線中斷等失敗可以繼續顯示已讀到的資料；後端明確拒絕時不行。
      // 拒絕只看序號、不看搜尋字：有沒有權限和搜尋什麼字無關，換了搜尋字之後才回來的拒絕一樣要清掉清單
      if (error instanceof ApiError && error.status === 403) {
        // 拒絕和讀到資料一樣是後端的答覆，要記下序號：比它早發出、卻比它晚回來的成功回應是拒絕之前的資料，不能再放回畫面。
        // 之後才發出的讀取（定時重新讀取、重試）成功時序號較大，權限恢復後清單照常回來
        applied.current[scope] = seq
        dispatch({ type: 'forbidden', scope })
        return
      }
      if (otherQuery()) return
      // 沒有得到答覆（連不上、逾時、伺服器錯誤）不記序號：較早發出的讀取之後成功回來，仍是可以顯示的資料
      dispatch({ type: 'failed', scope, query: q })
    }
  }, [])

  /** 讀取播放中的清單，以及頁面正在使用的清單 */
  const loadAll = useCallback(() => {
    void load('live')
    if (watchers.current.manage > 0) void load('manage')
    if (watchers.current.history > 0) void load('history')
  }, [load])

  /** 丟棄還沒回來的讀取（它們是寫入前、或前一位登入者的資料） */
  const discardPending = useCallback((scope: ListScope) => {
    applied.current[scope] = issued.current[scope]
  }, [])

  // 登入後讀取播放中的清單；登入者換人時清掉前一位的清單，連同頁面正在使用的清單重新讀取
  const owner = useRef<number | null>(null)
  useEffect(() => {
    const previous = owner.current
    owner.current = currentUser.id
    // 同一位登入者（開發模式的 StrictMode 會把 effect 多跑一次）：不必重來
    if (previous === currentUser.id) return
    if (previous === null) {
      // 第一次掛載：頁面的 watch（子元件的 effect 先執行）已經各自讀取，這裡只補播放中的清單
      void load('live')
      return
    }
    for (const scope of ['live', 'manage', 'history'] as const) discardPending(scope)
    // 前一位的搜尋字連同還沒送出的搜尋一起清掉：畫面的搜尋框會回到空白，送給後端的也要一致
    if (searchTimer.current) clearTimeout(searchTimer.current)
    searchTimer.current = null
    query.current = ''
    endRequests.current = new Map()
    dispatch({ type: 'reset', at: new Date() })
    loadAll()
  }, [currentUser.id, load, loadAll, discardPending])

  // 定時重新讀取；分頁在背景時暫停，回到前景立即補讀一次
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === 'hidden') return
      dispatch({ type: 'tick', at: new Date() })
      loadAll()
    }
    const timer = setInterval(refresh, TICK_MS)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [loadAll])

  useEffect(
    () => () => {
      if (searchTimer.current) clearTimeout(searchTimer.current)
    },
    [],
  )

  const watch = useCallback(
    (scope: WatchScope) => {
      watchers.current[scope] += 1
      if (watchers.current[scope] === 1) void load(scope)
      let released = false
      return () => {
        if (released) return
        released = true
        watchers.current[scope] -= 1
        if (watchers.current[scope] > 0) return
        // 沒有頁面在用了：停止讀取並清掉，下次進來從頭讀，不顯示可能已經過時的清單
        discardPending(scope)
        dispatch({ type: 'cleared', scope })
      }
    },
    [load, discardPending],
  )

  const reload = useCallback(
    (scope: ListScope) => {
      // 從未讀到（讀取失敗後按「重試」）時回到讀取中；已有資料則維持畫面，讀到後換成新的
      dispatch({ type: 'retrying', scope })
      void load(scope)
    },
    [load],
  )

  const setHistoryQuery = useCallback(
    (text: string) => {
      dispatch({ type: 'query', text })
      if (searchTimer.current) clearTimeout(searchTimer.current)
      const apply = () => {
        searchTimer.current = null
        const next = text.trim()
        if (next === query.current) return
        query.current = next
        // 要用新的搜尋字重新讀取：上一次失敗的搜尋字不再相關
        dispatch({ type: 'retrying', scope: 'history' })
        if (watchers.current.history > 0) void load('history')
      }
      // 歷史廣播頁已經離開（頁面卸載時清空搜尋字）：不必等，下次進來直接用新的搜尋字
      if (watchers.current.history === 0) apply()
      else searchTimer.current = setTimeout(apply, SEARCH_DELAY_MS)
    },
    [load],
  )

  /** 寫入之後立即重新讀取；寫入前發出、還沒回來的讀取是舊資料，一律丟棄 */
  const refreshAfterWrite = useCallback(() => {
    for (const scope of ['live', 'manage', 'history'] as const) discardPending(scope)
    loadAll()
  }, [discardPending, loadAll])

  /**
   * 寫入結束後重新讀取。請求送出後才取消的（使用者關閉了表單）：中止請求不代表後端停止執行，
   * 立即重新讀取時後端可能還沒做完，所以稍後再讀一次，讓清單反映實際結果。
   */
  const recheckTimers = useRef(new Set<ReturnType<typeof setTimeout>>())
  useEffect(() => {
    const timers = recheckTimers.current
    return () => {
      for (const timer of timers) clearTimeout(timer)
      timers.clear()
    }
  }, [])
  const settleWrite = useCallback(
    <T extends { ok: boolean; reason?: string; sent?: true }>(result: T): T => {
      refreshAfterWrite()
      if (!result.ok && result.reason === 'cancelled' && result.sent) {
        const timer = setTimeout(() => {
          recheckTimers.current.delete(timer)
          refreshAfterWrite()
        }, RECHECK_MS)
        recheckTimers.current.add(timer)
      }
      return result
    },
    [refreshAfterWrite],
  )

  const endBroadcast = useCallback(
    (id: string): Promise<EndOutcome> => {
      const requests = endRequests.current
      const running = requests.get(id)
      if (running) return running
      dispatch({ type: 'ending', id })
      const request = api.endBroadcastById(id).then((result) => {
        // 登入者已經換人：這是前一位的請求，不動新登入者的清單與狀態
        if (endRequests.current !== requests) return result
        requests.delete(id)
        dispatch({ type: 'endSettled', id, gone: result.ok || result.reason === 'already_ended' })
        return settleWrite(result)
      })
      requests.set(id, request)
      return request
    },
    [settleWrite],
  )

  const value = useMemo<BroadcastsContextValue>(() => {
    const { now, lists } = state
    // 清單是不是搜尋框這個字的結果（還沒讀到清單時由 loadState 表示，不算搜尋中）
    const historySearch =
      state.historyListQuery === null || state.historyQuery.trim() === state.historyListQuery
        ? 'ready'
        : state.historyQuery.trim() === state.historyFailedQuery
          ? 'error'
          : 'searching'
    // 找一則廣播（編輯頁與編輯頁籤用）。管理清單讀到之後只看管理清單：它已經沒有這則，就是已下線或不存在，
    // 不能因為另一份清單剛好讀取失敗、還留著舊資料，就當成還能編輯。管理清單還沒讀到時才看其他清單
    const find = (id: string) =>
      lists.manage
        ? lists.manage.find((item) => item.id === id)
        : (lists.live?.find((item) => item.id === id) ?? lists.history?.find((item) => item.id === id))
    return {
      now,
      trustLocalClock: false,
      activeBroadcasts: store.selectActive(lists.manage ?? [], now),
      liveBroadcasts: store.selectLive(lists.live ?? [], now),
      // 可見範圍（管理員看全部、主管只看自己建立的）與搜尋都由後端決定
      historyBroadcasts: store.selectHistory(lists.history ?? [], now),
      // 讀到了清單卻還不知道（被拒絕後用搜尋字重試，這個字沒有結果）時當成有：
      // 畫面保留搜尋框並顯示查無結果，不說「還沒有歷史廣播」
      hasHistory: state.hasHistory ?? state.load.history === 'ready',
      historyQuery: state.historyQuery,
      setHistoryQuery,
      historySearch,
      getBroadcast: find,
      loadState: state.load,
      watch,
      reload,
      // 名額、取代對象與時間都由後端在寫入當下判斷；頁面送出前已用 validateBroadcastForm 檢查過欄位
      publishBroadcast: async (values, { replaceId, signal }) => {
        return settleWrite(await api.createBroadcast(values, replaceId, signal))
      },
      updateBroadcast: async (id, values, base, signal) => {
        // 編輯頁送出前不自己檢查欄位（示範模式由資料層在寫入當下檢查）：這裡先用畫面上的資料檢查一次，
        // 空白、格式錯誤、起訖順序與期間上限可以立即提示；通過後仍以後端的判斷為準
        const original = find(id)
        const startChanged = values.start_mode !== base.start_mode || values.start_at !== base.start_at
        let sending = values
        /** 草稿裡改過的開始時間因為已經開始播放而沒有送出 */
        let startDropped = false
        if (original) {
          const originalIsLive = getBroadcastStatus(original, new Date()) === 'live'
          // now 給 null：不拿這台電腦的時間判斷是否早於現在（電腦時間不準時會擋下合法的修改），由後端在寫入當下判斷
          const errors = validateBroadcastForm(values, { now: null, mode: 'edit', original, originalIsLive })
          if (Object.keys(errors).length > 0) return { ok: false, reason: 'invalid', errors }
          // 已經開始播放：開始時間鎖定。表單開著的期間才開始播放的話，草稿裡可能還留著改過的開始時間，
          // 換回原始值，PATCH 才不會送出 start_at（後端會以 ALREADY_STARTED 拒絕整個請求）；其他欄位的修改照送
          if (originalIsLive && startChanged) {
            sending = { ...values, start_mode: base.start_mode, start_at: base.start_at }
            startDropped = true
            // 只改了開始時間：沒有東西可以送。不能交給 patchBroadcast（沒有改動時它直接回報成功），要說明這次沒有儲存
            const otherChanged = (['message', 'button_text', 'link_url', 'end_at'] as const).some((key) => values[key] !== base[key])
            if (!otherChanged) return { ok: false, reason: 'invalid', errors: {}, startLocked: true, nothingSaved: true }
          }
        }
        const result = settleWrite(await api.patchBroadcast(id, sending, base, signal))
        return result.ok && startDropped ? { ok: true, startNotApplied: true } : result
      },
      endBroadcast,
      endingIds: state.endingIds,
    }
  }, [state, watch, reload, setHistoryQuery, settleWrite, endBroadcast])

  return <BroadcastsContext.Provider value={value}>{children}</BroadcastsContext.Provider>
}
