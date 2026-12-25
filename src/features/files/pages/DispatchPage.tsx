import { useState, type ReactNode } from 'react'
import { useLocation, useNavigate } from 'react-router'
import { useCurrentUser } from '../../../auth/currentUserContext'
import { Button } from '../../../components/ui/Button'
import { EmptyState } from '../../../components/ui/EmptyState'
import { Pagination } from '../../../components/ui/Pagination'
import type { User } from '../../../types'
import { Breadcrumb, type Crumb } from '../components/Breadcrumb'
import { AreaTabs, SearchBar } from '../components/Browsing'
import { DispatchPeopleDialog } from '../components/DispatchPeopleDialog'
import { FileTable } from '../components/FileTable'
import { MessageDialog } from '../components/MessageDialogs'
import { DepartmentCards, ProjectCards } from '../components/ProjectCards'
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
import { dispatchDeniedLines, dispatchSummary } from '../domain/messages'
import { can } from '../domain/permissions'
import type { FileItem } from '../domain/types'
import { dispatchFiles, MISSING_SOURCE } from '../store/actions'
import { getFileStore } from '../store/fileStore'
import { useFileItems } from '../store/hooks'
import { useSubmitting } from '../components/useSubmitting'
import { filePaths, homeHref, locationSearch, parseLocation, resolveArea, visibleLocation, type FilesLocation } from '../routes'
import { useFilesTabs } from '../tabs/useFilesTabs'

type DialogState =
  | { type: 'people' }
  | { type: 'denied'; item: FileItem }
  | { type: 'done'; count: number; recipients: User[]; notify: boolean }
  | { type: 'failed'; title: string; message: string }

/** 派發檔案（設計稿 6、6-1、6-2、6-3）：勾選檔案 → 選取派發人員 → 複製到對方的個人檔案區 */
export function DispatchPage() {
  const { currentUser } = useCurrentUser()
  const navigate = useNavigate()
  const { leave } = useFilesTabs()
  const { search } = useLocation()
  const items = useFileItems()
  const location: FilesLocation = visibleLocation(parseLocation(search), currentUser)
  const area = resolveArea(location, currentUser)
  const pickedDepartment = location.area === 'department' && !currentUser.department && area !== null
  const projects = useFileProjects(currentUser)
  const project = location.projectId ? projects.find((candidate) => candidate.id === location.projectId) : undefined
  const here = (next: Partial<FilesLocation>) => filePaths.dispatch + locationSearch(next)

  // 換位置時保留勾選；搜尋與頁碼依位置重設
  const [selected, setSelected] = useState<string[]>([])
  const [view, setView] = useState({
    search,
    page: 1,
    keyword: '',
    category: ALL_CATEGORIES,
    applied: null as null | { keyword: string; category: string },
  })
  if (view.search !== search) setView({ search, page: 1, keyword: '', category: ALL_CATEGORIES, applied: null })
  const [dialog, setDialog] = useState<DialogState | null>(null)

  const path = folderPath(items, area, location.folderId)
  const parentId = path.length > 0 ? path[path.length - 1].id : null
  const rows = area
    ? view.applied
      ? searchItems(items, area, view.applied.keyword, view.applied.category)
      : itemsIn(items, area, parentId)
    : []
  const currentPage = clampPage(view.page, rows.length)
  const pageRows = pageSlice(rows, currentPage)
  const selectedItems = selected.map((id) => items.find((item) => item.id === id)).filter((item): item is FileItem => !!item)
  const selectedSet = new Set(selected)

  const crumbs: Crumb[] = []
  if (location.area === 'project' && project) crumbs.push({ label: '專案檔案區', href: here({ area: 'project' }) })
  if (pickedDepartment) crumbs.push({ label: '部門檔案區', href: here({ area: 'department' }) })
  if (area && (path.length > 0 || project || pickedDepartment)) {
    crumbs.push({
      label: project ? project.name : areaLabel(area, projects),
      href: here({ ...location, folderId: null }),
    })
    for (const folder of path) crumbs.push({ label: folder.name, href: here({ ...location, folderId: folder.id }) })
  }

  function toggle(item: FileItem) {
    setSelected((list) => (list.includes(item.id) ? list.filter((id) => id !== item.id) : [...list, item.id]))
  }

  /** 全選：目前這一頁可勾選的檔案 */
  function toggleAll() {
    const pageFiles = pageRows.filter((item) => item.kind !== 'folder').map((item) => item.id)
    const all = pageFiles.every((id) => selectedSet.has(id))
    setSelected((list) => (all ? list.filter((id) => !pageFiles.includes(id)) : [...list, ...pageFiles.filter((id) => !list.includes(id))]))
  }

  function startDispatch() {
    const denied = selectedItems.find((item) => !can(currentUser, 'dispatch', item.area, item).allowed)
    setDialog(denied ? { type: 'denied', item: denied } : { type: 'people' })
  }

  const [, run] = useSubmitting()
  const confirm = (recipients: User[], notify: boolean) =>
    run(async () => {
      const result = await dispatchFiles(
        selected,
        recipients.map((user) => user.id),
        currentUser.id,
        { notify },
      )
      if (result.ok) return setDialog({ type: 'done', count: selected.length, recipients, notify })
      if (result.error === MISSING_SOURCE) {
        // 來源在選好之後被刪除（例如其他分頁）：從勾選中拿掉已不存在的檔案，請使用者重新確認
        const existing = new Set(
          getFileStore()
            .getSnapshot()
            .map((item) => item.id),
        )
        setSelected((list) => list.filter((id) => existing.has(id)))
        return setDialog({ type: 'failed', title: '無法派發', message: result.error })
      }
      setDialog({ type: 'failed', title: '儲存失敗', message: result.error })
    })

  const back = homeHref(location)

  let content: ReactNode
  if (!area && location.area === 'department') {
    content = <DepartmentCards items={items} hrefFor={(departmentId) => here({ area: 'department', departmentId })} />
  } else if (!area) {
    content = <ProjectCards projects={projects} items={items} hrefFor={(projectId) => here({ area: 'project', projectId })} />
  } else if (location.area === 'project' && !project) {
    // 專案看不到、已封存或不存在：不顯示它的檔案
    content = <EmptyState title="找不到此專案" />
  } else if (rows.length === 0) {
    content = <EmptyState title={view.applied ? '查無符合的檔案' : '這裡還沒有檔案'} />
  } else {
    content = (
      <>
        <FileTable
          rows={pageRows}
          dispatchMode
          showUploader={area.type === 'department'}
          selected={selectedSet}
          onToggle={toggle}
          onToggleAll={toggleAll}
          onOpenFolder={(folder) => navigate(here({ ...location, folderId: folder.id }))}
        />
        <div className="grid grid-cols-[1fr_auto_1fr] items-center">
          <p className="text-[13px] leading-5 text-ink-2">共 {rows.length} 筆</p>
          <Pagination page={currentPage} pageCount={pageCountOf(rows.length)} onChange={(page) => setView({ ...view, page })} />
        </div>
      </>
    )
  }

  return (
    <section className="flex flex-col gap-6 p-8">
      <div className="flex min-h-9 flex-wrap items-center justify-between gap-4">
        <h1 className="text-[28px] leading-9 font-black text-ink">派發檔案</h1>
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-[13px] leading-5 text-ink-2">已選取 {selectedItems.length} 個檔案</span>
          <Button variant="secondary" onClick={() => leave(back)}>
            取消
          </Button>
          <Button disabled={selectedItems.length === 0} onClick={startDispatch}>
            派發
          </Button>
        </div>
      </div>
      <AreaTabs user={currentUser} value={location.area} onChange={(value) => navigate(here({ area: value }))} />
      {crumbs.length > 1 && <Breadcrumb crumbs={crumbs} />}
      {area && (
        <SearchBar
          keyword={view.keyword}
          category={view.category}
          categories={categoriesIn(items, area)}
          onKeywordChange={(keyword) => setView({ ...view, keyword })}
          onCategoryChange={(category) => {
            // 分類選定即套用；關鍵字沿用已套用的
            const appliedKeyword = view.applied?.keyword ?? ''
            const applied = category === ALL_CATEGORIES && !appliedKeyword ? null : { keyword: appliedKeyword, category }
            setView({ ...view, category, page: 1, applied })
          }}
          onSubmit={() => setView({ ...view, page: 1, applied: { keyword: view.keyword.trim(), category: view.category } })}
        />
      )}
      {content}

      {dialog?.type === 'people' && (
        <DispatchPeopleDialog files={selectedItems} currentUser={currentUser} onClose={() => setDialog(null)} onConfirm={confirm} />
      )}
      {dialog?.type === 'denied' && (
        <MessageDialog title="權限不足" onClose={() => setDialog(null)}>
          {dispatchDeniedLines(dialog.item).map((line) => (
            <p key={line}>{line}</p>
          ))}
        </MessageDialog>
      )}
      {dialog?.type === 'done' && (
        <MessageDialog title="派發成功" onClose={() => leave(back)} actions={<Button onClick={() => leave(back)}>確定</Button>}>
          <p>{dispatchSummary(dialog.count, dialog.recipients)}</p>
          <p className="text-ink-2">
            {dialog.notify ? '對方會收到通知，檔案會出現在對方的個人檔案區。' : '檔案會出現在對方的個人檔案區。'}
          </p>
        </MessageDialog>
      )}
      {dialog?.type === 'failed' && (
        <MessageDialog title={dialog.title} onClose={() => setDialog(null)}>
          <p>{dialog.message}</p>
        </MessageDialog>
      )}
    </section>
  )
}
