import { readApiSession } from '../../../auth/apiSession'
import type { Department, User } from '../../../types'
import type { FileArea, FileItem } from '../domain/types'
import { DEPARTMENTS, listArea, listDepartments, type RemoteArea } from './apiCalls'
import { fileItemOf, positiveId } from './apiFiles'
import type { FileStore } from './fileStore'

/**
 * 後端模式的檔案清單（design：「後端模式用另一個 API store，對頁面提供同一份合併清單」）。
 * 進入檔案管理時讀取登入者看得到的每個檔案區（個人、部門、專案），各區一個 GET /api/files，合併成一份清單給頁面篩選。
 * 寫入不經過這裡：actions.ts 在後端模式直接呼叫 API，成功後用 reloadArea 重讀受影響的檔案區。
 */

/** 檔案區的載入狀態；unavailable 是專案還沒接後端（專案 id 不是數字），不送請求 */
export type AreaStatus = 'loading' | 'ready' | 'failed' | 'unavailable'

/** 檔案區的權限：upload = 上傳、新增文件、複製到這裡；createFolder = 新增資料夾 */
export interface AreaAccess {
  upload: boolean
  createFolder: boolean
}

export interface ApiFileStore extends FileStore {
  /**
   * 設定目前的登入者與看得到的專案（null 表示未登入）。換人時先清空再讀；
   * 同一位使用者時只讀新增的專案、移除不在清單的專案。
   */
  setViewer(user: User | null, projectIds: readonly string[]): void
  areaStatus(area: FileArea): AreaStatus
  /** 這個檔案區是否在追蹤中；不在時 areaStatus 也回傳 loading，畫面用它分辨「還沒加入」和「讀取中」 */
  hasArea(area: FileArea): boolean
  /** 後端回傳的這個檔案區的權限（can_upload、can_create_folder）；還沒讀到時為 undefined */
  areaAccess(area: FileArea): AreaAccess | undefined
  /**
   * 頁面要顯示一個不在專案清單裡的專案檔案區（管理員打開封存專案的「檔案」分頁）：加入追蹤並讀取。
   * 已在追蹤中、未登入或不是專案區時什麼都不做；加入的檔案區在 setViewer 更新專案清單時保留，換人時清掉
   */
  watchArea(area: FileArea): void
  /** 重讀一個檔案區（重新載入按鈕、寫入成功後）；不在追蹤中的檔案區會加入追蹤 */
  reloadArea(area: FileArea): Promise<void>
  /** 清單回傳的上傳者姓名 */
  uploaderName(id: number): string | undefined
  /** 目前清單屬於哪位使用者；未登入為 null */
  viewerId(): number | null
  /** FileArea → 後端的檔案區；專案還沒接後端（id 不是數字）時為 null；部門 id 讀不到時丟出錯誤 */
  remoteArea(area: FileArea): Promise<RemoteArea | null>
  /**
   * 目前的登入識別：檔案清單換人（setViewer）或登入憑證改變（登出、換人、同帳號重新登入）後就不同。
   * 寫入開始前記下，送出下一個請求、套用回應、觸發重讀前比對；不同就停止並丟棄回應，
   * 不用新登入者的憑證送出前一位的請求，也不把前一位的結果放進新登入者的清單
   */
  writeSession(): string
  /**
   * 登入憑證改變時呼叫（fileStore 訂閱 subscribeApiSession）：憑證已清除，或屬於另一位使用者時清空清單，
   * 不必等檔案頁重新掛載；之後由 useFileItems 依當次的登入者重新讀取。
   * 同一位使用者換了憑證（重新登入）時保留清單，還在等舊憑證回應的檔案區用新憑證重讀
   * （沒有畫面在用清單時記下來，等檔案頁重新掛載時讀）；同一份憑證重複通知時不重讀。
   */
  syncSession(): void
  /**
   * 分頁重新顯示時呼叫：有畫面在用清單時重讀全部檔案區；
   * 沒有時不讀，記下來等檔案頁重新掛載（setViewer）時對既有的檔案區補讀一次
   */
  onVisible(): void
  /**
   * 寫入成功後：先用後端回應改清單（update 回傳新的項目清單）並通知畫面，再在背景重讀這個檔案區。
   * 回傳背景重讀的 Promise（呼叫端不必等）。較早送出、還沒回來的讀取會被丟棄，不會蓋掉剛改好的內容。
   * session 是寫入開始時的 writeSession()；已不是目前的登入識別時什麼都不做。
   */
  applyWrite(
    session: string,
    area: FileArea,
    update: (items: readonly FileItem[]) => FileItem[],
    uploader?: { id: number; name: string | null },
  ): Promise<void>
}

interface AreaState {
  area: FileArea
  status: AreaStatus
  items: FileItem[]
  /** 最近一次讀取成功時後端回傳的權限 */
  access?: AreaAccess
  /** 每次讀取加一；回應晚到且號碼已換時丟棄 */
  request: number
  /**
   * 最新一次讀取還沒有可用的結果：還沒回來，或回來時登入憑證已換、回應被丟掉。
   * 換憑證時（adoptToken）用新憑證重讀這些檔案區
   */
  inFlight: boolean
}

function areaKey(area: FileArea): string {
  switch (area.type) {
    case 'personal':
      return `personal:${area.ownerId}`
    case 'department':
      return `department:${area.department}`
    case 'project':
      return `project:${area.projectId}`
  }
}

export function createApiFileStore(): ApiFileStore {
  const listeners = new Set<() => void>()
  let viewer: User | null = null
  /** 換人時加一；送出時記下，回應時對不上就丟棄 */
  let generation = 0
  let areas = new Map<string, AreaState>()
  let names = new Map<number, string>()
  let departments: Promise<Map<Department, number>> | null = null
  let snapshot: readonly FileItem[] = []
  let firstLoad: Promise<void> = Promise.resolve()
  let foreignCount = 0
  /** 目前清單所用的登入憑證；同一位使用者換了憑證時用來找出要重讀的檔案區 */
  let knownToken: string | undefined
  /** 沒有畫面在用清單時記下的待重讀檔案區；檔案頁重新掛載（setViewer）時補讀一次 */
  const deferred = new Set<string>()
  /** 由 watchArea 加入、不在專案清單裡的專案檔案區；setViewer 不移除 */
  const watched = new Set<string>()

  function notify() {
    snapshot = [...areas.values()].flatMap((state) => state.items)
    for (const listener of listeners) listener()
  }

  function departmentIds(): Promise<Map<Department, number>> {
    if (!departments) {
      const loading = listDepartments()
      departments = loading
      // 讀不到時下次再讀
      loading.catch(() => {
        if (departments === loading) departments = null
      })
    }
    return departments
  }

  /** FileArea → 後端的檔案區；專案 id 不是數字時為 null（unavailable） */
  async function remoteArea(area: FileArea): Promise<RemoteArea | null> {
    if (area.type === 'personal') return { area: 'personal' }
    if (area.type === 'project') {
      const id = positiveId(area.projectId)
      return id === null ? null : { area: 'project', project_id: id }
    }
    const id = (await departmentIds()).get(area.department)
    if (id === undefined) throw new Error(`後端沒有部門 ${area.department}`)
    return { area: 'department', department_id: id }
  }

  /**
   * 登入憑證屬於另一位使用者（清單還是前一位的）：不能用這份憑證讀寫，
   * 否則讀到的是新登入者的檔案、卻記成前一位的（例如 B 的個人檔案列在 A 的個人區）。
   * 沒有憑證時交給 authorizedRequest 處理（回 401，交回共用登入流程）。
   */
  function foreignCredential(): boolean {
    const session = readApiSession()
    return session !== null && session.user.id !== viewer?.id
  }

  async function load(key: string): Promise<void> {
    const state = areas.get(key)
    if (!state) return
    if (foreignCredential()) return
    const request = ++state.request
    const token = readApiSession()?.token
    state.inFlight = true
    try {
      await read(key, state, request, token)
    } finally {
      // 回來時憑證已換（其他分頁重新登入，這個分頁可能還沒收到通知）：回應已丟掉，保留記錄，等換憑證時重讀
      if (state.request === request && readApiSession()?.token === token) state.inFlight = false
    }
  }

  async function read(key: string, state: AreaState, request: number, token: string | undefined): Promise<void> {
    const mine = generation
    // 每個 await 回來後都確認：沒換人、沒重新讀取，登入憑證也還是送出時那一份（登出、換人、同帳號重新登入都算換了）
    const current = () =>
      mine === generation &&
      areas.get(key) === state &&
      state.request === request &&
      readApiSession()?.token === token &&
      !foreignCredential()
    if (state.area.type === 'project' && positiveId(state.area.projectId) === null) {
      state.status = 'unavailable'
      notify()
      return
    }
    try {
      const remote = await remoteArea(state.area)
      if (!current()) return
      if (remote === null) {
        state.status = 'unavailable'
        notify()
        return
      }
      const listing = await listArea(remote)
      if (!current()) return
      const converted = listing.items.map((value) => fileItemOf(value, state.area))
      state.items = converted.map(({ item }) => item)
      state.access = { upload: listing.canUpload, createFolder: listing.canCreateFolder }
      for (const { item, uploaderName } of converted) if (uploaderName) names.set(item.uploaderId, uploaderName)
      state.status = 'ready'
    } catch {
      if (!current()) return
      // 讀取失敗：保留先前的資料
      state.status = 'failed'
    }
    notify()
  }

  function writeSession(): string {
    // 憑證屬於另一位使用者時每次都回傳不同的值：寫入開始時就對不上，第一個請求前就停止
    if (foreignCredential()) return `foreign:${++foreignCount}`
    return `${generation}:${readApiSession()?.token ?? ''}`
  }

  /** 換人或登出：丟掉前一位的清單與還沒回來的讀取 */
  function reset(user: User | null) {
    generation += 1
    viewer = user
    areas = new Map()
    names = new Map()
    departments = null
    deferred.clear()
    watched.clear()
    knownToken = readApiSession()?.token
    notify()
  }

  /** 有畫面在用清單時立即讀，沒有時記下來，等檔案頁重新掛載時讀 */
  function loadOrDefer(keys: readonly string[]) {
    if (listeners.size > 0) for (const key of keys) void load(key)
    else for (const key of keys) deferred.add(key)
  }

  /**
   * 同一位使用者換了憑證：舊憑證送出的讀取回來時會被丟棄（current 核對憑證），
   * 這些檔案區改用新憑證重讀，否則會一直停在「載入中」。同一份憑證重複通知時什麼都不做
   */
  function adoptToken() {
    const token = readApiSession()?.token
    if (token === knownToken) return
    knownToken = token
    loadOrDefer([...areas].filter(([, state]) => state.inFlight).map(([key]) => key))
  }

  function track(area: FileArea): string {
    const key = areaKey(area)
    if (!areas.has(key)) areas.set(key, { area, status: 'loading', items: [], request: 0, inFlight: false })
    return key
  }

  function viewerAreas(user: User, projectIds: readonly string[]): FileArea[] {
    const list: FileArea[] = [{ type: 'personal', ownerId: user.id }]
    const own = user.role === 'admin' ? DEPARTMENTS : user.department ? [user.department] : []
    for (const department of own) list.push({ type: 'department', department })
    for (const projectId of projectIds) list.push({ type: 'project', projectId })
    return list
  }

  return {
    getSnapshot: () => snapshot,
    subscribe(listener) {
      listeners.add(listener)
      return () => listeners.delete(listener)
    },
    get ready() {
      return firstLoad
    },
    // 後端模式的寫入不經過本機交易：actions.ts 直接呼叫 API
    async transact() {
      return { saved: false as const }
    },
    async commit() {
      return false
    },
    async reload() {
      await Promise.all([...areas.keys()].map(load))
    },
    setViewer(user, projectIds) {
      if (user?.id !== viewer?.id) reset(user)
      if (!user) return
      const wanted = viewerAreas(user, projectIds)
      const wantedKeys = new Set(wanted.map(areaKey))
      // 已在專案清單裡的專案改由清單管理：卡片可能比頁面更早要求讀取（watchArea），之後被封存或移出專案時要能移除
      for (const key of wantedKeys) watched.delete(key)
      let removed = false
      for (const [key, state] of areas) {
        if (state.area.type === 'project' && !wantedKeys.has(key) && !watched.has(key)) {
          areas.delete(key)
          removed = true
        }
      }
      if (removed) notify()
      const added = wanted.filter((area) => !areas.has(areaKey(area))).map(track)
      if (added.length > 0) {
        notify()
        firstLoad = Promise.all(added.map(load)).then(() => undefined)
      }
      // 換了憑證的通知可能還沒到（其他分頁登入）：掛載時也核對一次
      adoptToken()
      // 不在檔案頁時錯過的重讀（分頁重新顯示、換了憑證）：既有的檔案區補讀一次；新加入的檔案區已在上面讀過
      const again = [...deferred].filter((key) => areas.has(key) && !added.includes(key))
      deferred.clear()
      for (const key of again) void load(key)
    },
    areaStatus(area) {
      const state = areas.get(areaKey(area))
      if (state) return state.status
      return area.type === 'project' && positiveId(area.projectId) === null ? 'unavailable' : 'loading'
    },
    hasArea: (area) => areas.has(areaKey(area)),
    areaAccess: (area) => areas.get(areaKey(area))?.access,
    watchArea(area) {
      if (!viewer || area.type !== 'project' || areas.has(areaKey(area))) return
      const key = track(area)
      watched.add(key)
      notify()
      void load(key)
    },
    async reloadArea(area) {
      if (!viewer) return
      const key = track(area)
      const state = areas.get(key)!
      if (state.status === 'failed') {
        state.status = state.items.length > 0 ? 'failed' : 'loading'
        notify()
      }
      await load(key)
    },
    writeSession,
    syncSession() {
      if (!viewer) return
      if (readApiSession() === null || foreignCredential()) reset(null)
      else adoptToken()
    },
    onVisible() {
      loadOrDefer([...areas.keys()])
    },
    applyWrite(session, area, update, uploader) {
      if (!viewer || session !== writeSession()) return Promise.resolve()
      const key = track(area)
      const state = areas.get(key)!
      state.items = update(state.items)
      if (uploader?.name) names.set(uploader.id, uploader.name)
      notify()
      return load(key)
    },
    uploaderName: (id) => names.get(id),
    viewerId: () => viewer?.id ?? null,
    remoteArea,
  }
}
