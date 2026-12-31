import { SearchX } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { useCurrentUser } from '../../../auth/currentUserContext'
import { Button } from '../../../components/ui/Button'
import { EmptyState } from '../../../components/ui/EmptyState'
import { Pagination } from '../../../components/ui/Pagination'
import { Breadcrumb, type Crumb } from '../components/Breadcrumb'
import { AreaTabs, SearchBar } from '../components/Browsing'
import { AreaStatusNotice } from '../components/AreaStatusNotice'
import { FileTable } from '../components/FileTable'
import { PROJECT_NOT_CONNECTED } from '../store/apiActions'
import { FileDialogs, type FileDialogState } from '../components/FileDialogs'
import { RowMenu } from '../components/RowMenu'
import { DepartmentCards, ProjectCards } from '../components/ProjectCards'
import { DisabledHint, DoneNotice, PageHeader } from '../components/ui'
import { useFileProjects } from '../domain/projects'
import {
  ALL_CATEGORIES,
  areaLabel,
  categoriesIn,
  clampPage,
  folderPath,
  itemsIn,
  pageCountOf,
  pageSlice,
  searchItems,
} from '../domain/listing'
import { fullName } from '../domain/format'
import { menuEntries, type MenuAction } from '../domain/menu'
import { can, canDeleteFolder, denialReason } from '../domain/permissions'
import { availability } from '../domain/availability'
import { copyItem } from '../store/actions'
import { downloadItem, type DownloadFormat } from '../store/download'
import { printItem } from '../store/print'
import type { FileItem } from '../domain/types'
import { useAreaStatus, useFileItems } from '../store/hooks'
import { projectPath } from '../../projects/api'
import {
  filePaths,
  homeHref,
  locationSearch,
  parseLocation,
  parseSearch,
  resolveArea,
  searchHref,
  visibleLocation,
  type FilesLocation,
} from '../routes'

/** 檔案管理首頁（設計稿 1、1-a、1-b、4、4-1、4-2、7） */
export function FilesHomePage() {
  const { search } = useLocation()
  // 位置或搜尋條件改變（換檔案區、專案、資料夾、套用或清除搜尋、瀏覽器上一頁）時重設輸入、分頁與提示，
  // 讓搜尋框與分類永遠顯示網址上實際套用的條件
  return <FilesHome key={search} search={search} />
}

function FilesHome({ search }: { search: string }) {
  const { currentUser } = useCurrentUser()
  const navigate = useNavigate()
  const items = useFileItems()
  const location: FilesLocation = visibleLocation(parseLocation(search), currentUser)
  const area = resolveArea(location, currentUser)
  // 管理員在部門檔案區選了某個部門（一般使用者沒有部門清單這一層）
  const pickedDepartment = location.area === 'department' && !currentUser.department && area !== null
  const projects = useFileProjects(currentUser)
  const project = location.projectId ? projects.find((candidate) => candidate.id === location.projectId) : undefined

  const applied = parseSearch(search)
  const [page, setPage] = useState(1)
  const [keyword, setKeyword] = useState(applied?.keyword ?? '')
  const [category, setCategory] = useState(applied?.category ?? ALL_CATEGORIES)
  const [notice, setNotice] = useState<string | null>(null)
  const [dialog, setDialog] = useState<FileDialogState | null>(null)

  const path = folderPath(items, area, location.folderId)
  const parentId = path.length > 0 ? path[path.length - 1].id : null
  const rows = area ? (applied ? searchItems(items, area, applied.keyword, applied.category) : itemsIn(items, area, parentId)) : []
  const currentPage = clampPage(page, rows.length)
  const status = useAreaStatus(area)
  // 專案還沒接後端：沒有檔案區可以寫入
  const notConnected = status === 'unavailable' ? PROJECT_NOT_CONNECTED : null
  const createFolderPermission = area ? can(currentUser, 'createFolder', area) : null
  const createFolderHint = notConnected ?? (createFolderPermission?.allowed === false ? createFolderPermission.reason : null)
  // 上傳與新增文件：後端模式的專案區另外看後端的 can_upload（例如不是成員的管理員只能看清單）
  const uploadPermission = area ? can(currentUser, 'upload', area) : null
  const uploadHint = notConnected ?? (uploadPermission?.allowed === false ? uploadPermission.reason : null)
  const label = area ? areaLabel(area, projects) : location.area === 'department' ? '部門檔案區' : '專案檔案區'
  const locationText = `${label} / ${path.length > 0 ? path.map((folder) => folder.name).join(' / ') : '根目錄'}`
  const subpageSearch = locationSearch({ ...location, folderId: parentId })

  const crumbs: Crumb[] = []
  if (location.area === 'project' && project) crumbs.push({ label: '專案檔案區', href: homeHref({ area: 'project' }) })
  if (pickedDepartment) crumbs.push({ label: '部門檔案區', href: homeHref({ area: 'department' }) })
  if (area && (path.length > 0 || project || pickedDepartment)) {
    crumbs.push({ label: project ? project.name : label, href: homeHref({ ...location, folderId: null }) })
    for (const folder of path) crumbs.push({ label: folder.name, href: homeHref({ ...location, folderId: folder.id }) })
  }

  function runAction(item: FileItem, action: MenuAction) {
    switch (action) {
      case 'preview':
        return setDialog({ type: 'preview', item })
      case 'download':
        return void runDownload(item, 'original')
      case 'downloadWord':
        return void runDownload(item, 'word')
      case 'downloadPdf':
      case 'print':
        return void runPrint(item)
      case 'edit':
        return navigate(filePaths.editDocument(item.id))
      case 'rename':
        return setDialog({ type: 'rename', item })
      case 'delete':
        return setDialog({ type: 'delete', item })
      case 'copy':
        return void runCopy(item)
    }
  }

  async function runCopy(item: FileItem) {
    const result = await copyItem(item.id, currentUser.id)
    if (result.ok) return setNotice(`已建立副本「${fullName(result.value)}」。`)
    setDialog({ type: 'message', title: '儲存失敗', lines: [result.error] })
  }

  function applySearch() {
    setPage(1)
    navigate(searchHref({ ...location, folderId: parentId }, { keyword: keyword.trim(), category }))
  }

  /** 分類選定即套用：沿用已套用的關鍵字（輸入框中尚未按搜尋的文字不套用）；全部分類且無關鍵字等同清除 */
  function applyCategory(next: string) {
    setCategory(next)
    setPage(1)
    const appliedKeyword = applied?.keyword ?? ''
    if (next === ALL_CATEGORIES && !appliedKeyword) return navigate(homeHref({ ...location, folderId: parentId }))
    navigate(searchHref({ ...location, folderId: parentId }, { keyword: appliedKeyword, category: next }))
  }

  function clearSearch() {
    setKeyword('')
    setCategory(ALL_CATEGORIES)
    setPage(1)
    navigate(homeHref({ ...location, folderId: parentId }))
  }

  async function runDownload(item: FileItem, format: DownloadFormat) {
    const result = await downloadItem(item, format)
    if (result.ok) setDialog({ type: 'downloadDone', name: result.name, size: result.size })
    else setDialog({ type: 'downloadFailed', item, format, error: result.error })
  }

  /** 列印與 DOCS 的 PDF 下載：瀏覽器內建列印，不顯示模組自己的列印對話框 */
  async function runPrint(item: FileItem) {
    const result = await printItem(item)
    if (!result.ok) setDialog({ type: 'message', title: '列印失敗', lines: [result.error] })
  }

  let content: ReactNode
  if (!area && location.area === 'department') {
    content = <DepartmentCards items={items} hrefFor={(departmentId) => homeHref({ area: 'department', departmentId })} />
  } else if (!area) {
    content = <ProjectCards projects={projects} items={items} hrefFor={(projectId) => `${projectPath(projectId)}/files`} />
  } else if (location.area === 'project' && !project) {
    content = (
      <EmptyState title="找不到此專案" action={<Button onClick={() => navigate(homeHref({ area: 'project' }))}>回到專案清單</Button>} />
    )
  } else {
    const summaryTerm = applied ? applied.keyword || (applied.category === ALL_CATEGORIES ? '全部' : applied.category) : ''
    content = (
      <>
        {notice && <DoneNotice>{notice}</DoneNotice>}
        <SearchBar
          keyword={keyword}
          category={category}
          categories={categoriesIn(items, area)}
          onKeywordChange={setKeyword}
          onCategoryChange={applyCategory}
          onSubmit={applySearch}
        />
        {applied && (
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <p className="text-[15px] leading-6 wrap-anywhere text-ink">
              找到 {rows.length} 筆符合「{summaryTerm}」的檔案（{label}）
            </p>
            <Button variant="text" onClick={clearSearch}>
              清除搜尋
            </Button>
          </div>
        )}
        <AreaStatusNotice area={area} status={status} />
        {status === 'loading' || status === 'unavailable' ? null : rows.length === 0 ? (
          applied ? (
            // 標題含使用者輸入的關鍵字，長串無空格文字也要能斷行（斷行設定由外層繼承）
            <div className="wrap-anywhere">
              <EmptyState
                icon={SearchX}
                title={`查無符合「${summaryTerm}」的檔案`}
                description="請確認關鍵字是否正確，或改用其他關鍵字、調整分類篩選。"
                action={
                  <Button variant="secondary" onClick={clearSearch}>
                    清除搜尋
                  </Button>
                }
              />
            </div>
          ) : (
            <EmptyState title="這裡還沒有檔案" description="可以上傳檔案、新增文件或建立資料夾。" />
          )
        ) : (
          <>
            <FileTable
              rows={pageSlice(rows, currentPage)}
              showUploader={area.type === 'department'}
              onOpenFolder={(folder) => navigate(homeHref({ ...location, folderId: folder.id }))}
              menu={(item) => (
                <RowMenu
                  label={`${fullName(item)} 的操作`}
                  entries={menuEntries(currentUser, item.area, item, (action) =>
                    item.kind === 'folder' && action === 'delete'
                      ? denialReason(canDeleteFolder(currentUser, items, item))
                      : availability(item, action),
                  )}
                  onSelect={(action) => runAction(item, action)}
                />
              )}
            />
            <div className="grid grid-cols-[1fr_auto_1fr] items-center">
              <p className="text-[13px] leading-5 text-ink-2">共 {rows.length} 筆</p>
              <Pagination page={currentPage} pageCount={pageCountOf(rows.length)} onChange={setPage} />
            </div>
          </>
        )}
      </>
    )
  }

  return (
    <section className="flex flex-col gap-6 p-8">
      <PageHeader
        title="檔案管理"
        actions={
          area && (location.area !== 'project' || project) ? (
            <>
              <DisabledHint hint={createFolderHint}>
                <Button variant="secondary" disabled={createFolderHint !== null} onClick={() => setDialog({ type: 'newFolder' })}>
                  新增資料夾
                </Button>
              </DisabledHint>
              <DisabledHint hint={uploadHint}>
                <Button variant="secondary" disabled={uploadHint !== null} onClick={() => navigate(filePaths.newDocument + subpageSearch)}>
                  新增文件
                </Button>
              </DisabledHint>
              <Button variant="secondary" onClick={() => navigate(filePaths.dispatch + subpageSearch)}>
                派發
              </Button>
              <DisabledHint hint={uploadHint}>
                <Button disabled={uploadHint !== null} onClick={() => navigate(filePaths.upload + subpageSearch)}>
                  上傳檔案
                </Button>
              </DisabledHint>
            </>
          ) : null
        }
      />
      <AreaTabs user={currentUser} value={location.area} onChange={(value) => navigate(homeHref({ area: value }))} />
      {crumbs.length > 1 && <Breadcrumb crumbs={crumbs} />}
      {content}

      <FileDialogs
        dialog={dialog}
        setDialog={setDialog}
        onDone={setNotice}
        area={area}
        parentId={parentId}
        locationLabel={locationText}
        user={currentUser}
        onDownload={(item, format) => void runDownload(item, format)}
        onPrint={(item) => void runPrint(item)}
      />
    </section>
  )
}
