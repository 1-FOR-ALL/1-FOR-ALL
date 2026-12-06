import { SearchX } from 'lucide-react'
import { useState, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { useCurrentUser } from '../../../auth/currentUserContext'
import { Button } from '../../../components/ui/Button'
import { ContentTabs } from '../../../components/ui/ContentTabs'
import { EmptyState } from '../../../components/ui/EmptyState'
import { Pagination } from '../../../components/ui/Pagination'
import { Select } from '../../../components/ui/Select'
import { departmentLabels } from '../../../types'
import { Breadcrumb, type Crumb } from '../components/Breadcrumb'
import { FileTable } from '../components/FileTable'
import { FileDialogs, type FileDialogState } from '../components/FileDialogs'
import { RowMenu } from '../components/RowMenu'
import { ProjectCards } from '../components/ProjectCards'
import { DisabledHint, DoneNotice, PageHeader } from '../components/ui'
import { demoProjects } from '../domain/demoData'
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
import { can } from '../domain/permissions'
import { availability } from '../domain/availability'
import { copyItem } from '../store/actions'
import { downloadItem, type DownloadFormat } from '../store/download'
import { printItem } from '../store/print'
import type { AreaType, FileItem } from '../domain/types'
import { useFileItems } from '../store/hooks'
import { filePaths, homeHref, locationSearch, parseLocation, parseSearch, resolveArea, searchHref, type FilesLocation } from '../routes'

/** 檔案管理首頁（設計稿 1、1-a、1-b、4、4-1、4-2、7） */
export function FilesHomePage() {
  const { search } = useLocation()
  // 位置改變（換檔案區、專案、資料夾）時重設輸入、分頁與提示；搜尋條件本身在網址上
  return <FilesHome key={locationSearch(parseLocation(search))} search={search} />
}

function FilesHome({ search }: { search: string }) {
  const { currentUser } = useCurrentUser()
  const navigate = useNavigate()
  const items = useFileItems()
  const department = currentUser.department

  const parsed = parseLocation(search)
  const location: FilesLocation = parsed.area === 'department' && !department ? { ...parsed, area: 'personal' } : parsed
  const area = resolveArea(location, currentUser.id, department)
  const project = location.projectId ? demoProjects.find((candidate) => candidate.id === location.projectId) : undefined

  const applied = parseSearch(search)
  const [page, setPage] = useState(1)
  const [keyword, setKeyword] = useState(applied?.keyword ?? '')
  const [category, setCategory] = useState(applied?.category ?? ALL_CATEGORIES)
  const [notice, setNotice] = useState<string | null>(null)
  const [dialog, setDialog] = useState<FileDialogState | null>(null)

  const tabs: { value: AreaType; label: string }[] = [
    { value: 'personal', label: '個人檔案區' },
    { value: 'project', label: '專案檔案區' },
  ]
  if (department) tabs.push({ value: 'department', label: `${departmentLabels[department]}檔案區` })

  const path = folderPath(items, location.folderId)
  const parentId = path.length > 0 ? path[path.length - 1].id : null
  const rows = area ? (applied ? searchItems(items, area, applied.keyword, applied.category) : itemsIn(items, area, parentId)) : []
  const currentPage = clampPage(page, rows.length)
  const createFolderPermission = area ? can(currentUser, 'createFolder', area) : null
  const label = area ? areaLabel(area, demoProjects) : '專案檔案區'
  const locationText = `${label} / ${path.length > 0 ? path.map((folder) => folder.name).join(' / ') : '根目錄'}`
  const subpageSearch = locationSearch({ area: location.area, projectId: location.projectId, folderId: parentId })

  const crumbs: Crumb[] = []
  if (location.area === 'project' && project) crumbs.push({ label: '專案檔案區', href: homeHref({ area: 'project' }) })
  if (area && (path.length > 0 || project)) {
    crumbs.push({ label: project ? project.name : label, href: homeHref({ area: location.area, projectId: location.projectId }) })
    for (const folder of path) crumbs.push({ label: folder.name, href: homeHref({ ...location, folderId: folder.id }) })
  }

  /** 點檔名：資料夾進入；檔案沒有開啟權限時顯示「權限不足」，否則預覽 */
  function open(item: FileItem) {
    if (item.kind === 'folder') return navigate(homeHref({ ...location, folderId: item.id }))
    if (!can(currentUser, 'open', item.area, item).allowed) return setDialog({ type: 'openDenied', item })
    runAction(item, 'preview')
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
      case 'copy': {
        const result = copyItem(item.id, currentUser.id)
        if (result.ok) return setNotice(`已建立副本「${fullName(result.value)}」。`)
        return setDialog({ type: 'message', title: '儲存失敗', lines: [result.error] })
      }
    }
  }

  function applySearch() {
    setPage(1)
    navigate(searchHref({ ...location, folderId: parentId }, { keyword: keyword.trim(), category }))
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
  if (!area) {
    content = <ProjectCards projects={demoProjects} items={items} />
  } else if (location.area === 'project' && !project) {
    content = (
      <EmptyState title="找不到此專案" action={<Button onClick={() => navigate(homeHref({ area: 'project' }))}>回到專案清單</Button>} />
    )
  } else {
    const summaryTerm = applied ? applied.keyword || (applied.category === ALL_CATEGORIES ? '全部' : applied.category) : ''
    content = (
      <>
        {notice && <DoneNotice>{notice}</DoneNotice>}
        <form
          role="search"
          className="flex gap-3"
          onSubmit={(event) => {
            event.preventDefault()
            applySearch()
          }}
        >
          <input
            type="search"
            aria-label="搜尋檔名或關鍵字"
            placeholder="搜尋檔名或關鍵字"
            value={keyword}
            onChange={(event) => setKeyword(event.target.value)}
            className="h-9 min-w-0 flex-1 rounded border border-line bg-white px-3 text-[15px] text-ink placeholder:text-ink-3 focus:border-ink focus:outline-none"
          />
          <Select
            aria-label="分類"
            value={category}
            onChange={setCategory}
            options={[{ value: ALL_CATEGORIES, label: '全部分類' }, ...categoriesIn(items, area).map((value) => ({ value, label: value }))]}
          />
          <Button type="submit" variant="secondary">
            搜尋
          </Button>
        </form>
        {applied && (
          <div className="flex items-center justify-between gap-4">
            <p className="text-[15px] leading-6 text-ink">
              找到 {rows.length} 筆符合「{summaryTerm}」的檔案（{label}）
            </p>
            <Button variant="text" onClick={clearSearch}>
              清除搜尋
            </Button>
          </div>
        )}
        {rows.length === 0 ? (
          applied ? (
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
          ) : (
            <EmptyState title="這裡還沒有檔案" description="可以上傳檔案、新增文件或建立資料夾。" />
          )
        ) : (
          <>
            <FileTable
              rows={pageSlice(rows, currentPage)}
              showUploader={area.type === 'department'}
              onOpen={open}
              menu={(item) => (
                <RowMenu
                  label={`${fullName(item)} 的操作`}
                  entries={menuEntries(currentUser, item.area, item, (action) => availability(item, action))}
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
              <DisabledHint hint={createFolderPermission?.allowed === false ? createFolderPermission.reason : null}>
                <Button variant="secondary" disabled={!createFolderPermission?.allowed} onClick={() => setDialog({ type: 'newFolder' })}>
                  新增資料夾
                </Button>
              </DisabledHint>
              <Button variant="secondary" onClick={() => navigate(filePaths.newDocument + subpageSearch)}>
                新增文件
              </Button>
              <Button variant="secondary" onClick={() => navigate(filePaths.dispatch + subpageSearch)}>
                派發
              </Button>
              <Button onClick={() => navigate(filePaths.upload + subpageSearch)}>上傳檔案</Button>
            </>
          ) : null
        }
      />
      <ContentTabs label="檔案區" tabs={tabs} value={location.area} onChange={(value) => navigate(homeHref({ area: value }))} />
      {crumbs.length > 1 && <Breadcrumb crumbs={crumbs} />}
      {content}

      <FileDialogs
        dialog={dialog}
        setDialog={setDialog}
        onDone={setNotice}
        area={area}
        parentId={parentId}
        locationLabel={locationText}
        userId={currentUser.id}
        onDownload={(item, format) => void runDownload(item, format)}
        onPrint={(item) => void runPrint(item)}
      />
    </section>
  )
}
