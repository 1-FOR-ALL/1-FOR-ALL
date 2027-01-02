import { ChevronRight } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { useCurrentUser } from '../../../auth/currentUserContext'
import { Button } from '../../../components/ui/Button'
import { EmptyState } from '../../../components/ui/EmptyState'
import { Pagination } from '../../../components/ui/Pagination'
import { FileDialogs, type FileDialogState } from '../../files/components/FileDialogs'
import { FileTable } from '../../files/components/FileTable'
import { RowMenu } from '../../files/components/RowMenu'
import { availability } from '../../files/domain/availability'
import { fullName } from '../../files/domain/format'
import { clampPage, itemsIn, pageCountOf, pageSlice } from '../../files/domain/listing'
import { menuEntries, type MenuAction, type MenuEntry } from '../../files/domain/menu'
import { can, canDeleteFolder, denialReason } from '../../files/domain/permissions'
import type { FileItem } from '../../files/domain/types'
import { copyItem } from '../../files/store/actions'
import { downloadItem, type DownloadFormat } from '../../files/store/download'
import { useAreaStatus, useFileItems } from '../../files/store/hooks'
import { AreaStatusNotice } from '../../files/components/AreaStatusNotice'
import { DisabledHint, DoneNotice } from '../../files/components/ui'
import { PROJECT_NOT_CONNECTED } from '../../files/store/apiActions'
import { printItem } from '../../files/store/print'
import { NewDocumentDialog } from '../components/NewDocumentDialog'
import { UploadFilesDialog } from '../components/UploadFilesDialog'
import { editDocumentHref, projectFileArea, projectFilesHref, projectFolderHref, projectStorageLocation } from '../fileLinks'
import { isArchived } from '../access'
import type { Project } from '../types'
import { useProjectPage } from './projectPageContext'

/**
 * 專案頁的檔案分頁：這個專案在檔案管理「專案檔案區」最上層的檔案。
 * 上傳、新增文件和單筆操作（預覽、下載、重新命名、複製、列印、刪除）在這裡完成，資料和檔案管理共用；
 * 編輯文件、進入資料夾、搜尋、新增資料夾、派發到檔案管理做。
 * 封存的專案在檔案管理看不到，所以封存後改成在這個分頁裡進入資料夾，只能檢視。
 * 表格、選單、對話框、權限和寫入都用檔案管理的元件和函式，這裡只把它們組起來。
 */
export function FilesTab() {
  const { project } = useProjectPage()
  // key：切換專案時重新建立，避免上一個專案的頁碼、訊息和開著的對話框留下來
  return <ProjectFiles key={project.id} project={project} />
}

const ARCHIVED_READ_ONLY = '專案已封存，檔案只能檢視'
const WRITE_ACTIONS: ReadonlySet<MenuAction> = new Set(['edit', 'rename', 'copy', 'delete'])

function ProjectFiles({ project }: { project: Project }) {
  const { currentUser } = useCurrentUser()
  const navigate = useNavigate()
  const items = useFileItems()
  const [page, setPage] = useState(1)
  const [folderId, setFolderId] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [dialog, setDialog] = useState<FileDialogState | null>(null)
  const [creating, setCreating] = useState<'upload' | 'document' | null>(null)

  const area = projectFileArea(project.id)
  // 後端模式：檔案區的載入狀態；專案 id 還不是後端的數字 id 時沒有檔案區可以寫入
  const status = useAreaStatus(area)
  const notConnected = status === 'unavailable' ? PROJECT_NOT_CONNECTED : null
  // 上傳與新增文件：依檔案管理的權限（後端模式包含後端的 can_upload，例如不是成員的管理員只能看清單）停用並說明原因
  const uploadHint = notConnected ?? denialReason(can(currentUser, 'upload', area))
  // 封存後只能檢視（預覽、下載、列印）：不能上傳、新增文件、編輯、重新命名、複製、刪除，和任務、成員一致
  const archived = isArchived(project)
  // 目前所在的資料夾，由外到內；只有封存的專案會在這個分頁裡進入資料夾。資料夾不見了（例如被別的分頁刪除）就退回還在的那一層
  const path: FileItem[] = []
  for (let id = archived ? folderId : null; id !== null;) {
    const folder = items.find(
      (item) => item.id === id && item.kind === 'folder' && item.area.type === 'project' && item.area.projectId === project.id,
    )
    if (!folder) {
      path.length = 0
      break
    }
    path.unshift(folder)
    id = folder.parentId
  }
  const parentId = path.at(-1)?.id ?? null
  const rows = itemsIn(items, area, parentId)
  const currentPage = clampPage(page, rows.length)

  function openFolder(id: string | null) {
    setFolderId(id)
    setPage(1)
    setNotice(null)
  }
  const locked = (entry: MenuEntry): MenuEntry =>
    archived && WRITE_ACTIONS.has(entry.action) ? { ...entry, disabledReason: ARCHIVED_READ_ONLY } : entry

  /** 選單動作的分派，對應檔案管理首頁（FilesHomePage）的 runAction */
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
        return navigate(editDocumentHref(item.id))
      case 'rename':
        return setDialog({ type: 'rename', item })
      case 'delete':
        return setDialog({ type: 'delete', item })
      case 'copy':
        return void runCopy(item)
      default: {
        // 檔案管理新增選單動作時，這裡會編譯失敗，提醒補上對應的處理
        const unhandled: never = action
        return unhandled
      }
    }
  }

  async function runCopy(item: FileItem) {
    const result = await copyItem(item.id, currentUser.id)
    if (result.ok) return setNotice(`已建立副本「${fullName(result.value)}」。`)
    setDialog({ type: 'message', title: '儲存失敗', lines: [result.error] })
  }

  async function runDownload(item: FileItem, format: DownloadFormat) {
    const result = await downloadItem(item, format)
    if (result.ok) setDialog({ type: 'downloadDone', name: result.name, size: result.size })
    else setDialog({ type: 'downloadFailed', item, format, error: result.error })
  }

  /** 列印與文件的 PDF 下載：瀏覽器內建列印 */
  async function runPrint(item: FileItem) {
    const result = await printItem(item)
    if (!result.ok) setDialog({ type: 'message', title: '列印失敗', lines: [result.error] })
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <p className="text-[13px] leading-5 text-ink-2">
          {archived ? '專案已封存，檔案只能檢視；復原專案後才能異動。' : '這裡顯示專案檔案區最上層的檔案；搜尋、資料夾、派發請到檔案管理。'}
        </p>
        {/* 封存的專案在檔案管理看不到，所以連「在檔案管理開啟」也不顯示 */}
        {!archived && (
          <div className="flex items-center gap-3">
            <Button variant="secondary" onClick={() => navigate(projectFilesHref(project.id))}>
              在檔案管理開啟
            </Button>
            <DisabledHint hint={uploadHint}>
              <Button variant="secondary" disabled={uploadHint !== null} onClick={() => setCreating('document')}>
                ＋ 新增文件
              </Button>
            </DisabledHint>
            <DisabledHint hint={uploadHint}>
              <Button disabled={uploadHint !== null} onClick={() => setCreating('upload')}>
                上傳檔案
              </Button>
            </DisabledHint>
          </div>
        )}
      </div>
      {notice && <DoneNotice>{notice}</DoneNotice>}
      {path.length > 0 && (
        <nav aria-label="目前位置" className="flex flex-wrap items-center gap-1 text-[15px] leading-6 text-ink-2">
          <button type="button" onClick={() => openFolder(null)} className="hover:text-ink hover:underline">
            專案檔案
          </button>
          {path.map((folder, index) => (
            <span key={folder.id} className="flex items-center gap-1">
              <ChevronRight className="size-4 text-ink-3" strokeWidth={1.5} aria-hidden="true" />
              <span className="sr-only">/</span>
              {index === path.length - 1 ? (
                <span aria-current="location" className="font-bold text-ink">
                  {fullName(folder)}
                </span>
              ) : (
                <button type="button" onClick={() => openFolder(folder.id)} className="hover:text-ink hover:underline">
                  {fullName(folder)}
                </button>
              )}
            </span>
          ))}
        </nav>
      )}
      <AreaStatusNotice area={area} status={status} />
      {status === 'loading' || status === 'unavailable' ? null : rows.length === 0 ? (
        // 第一次讀取就失敗：不知道有沒有檔案，只顯示上面的「無法載入檔案資料」，不說「還沒有檔案」
        status === 'failed' ? null : path.length > 0 ? (
          <EmptyState title="這個資料夾沒有檔案" description="專案已封存，不能再新增檔案。" />
        ) : (
          // 不能上傳時（例如不是成員的管理員）說明原因，不寫「可以上傳檔案或新增文件」
          <EmptyState
            title="這個專案還沒有檔案"
            description={archived ? '專案已封存，不能再新增檔案。' : (uploadHint ?? '可以上傳檔案或新增文件。')}
          />
        )
      ) : (
        <>
          <FileTable
            rows={pageSlice(rows, currentPage)}
            onOpenFolder={(folder) => (archived ? openFolder(folder.id) : navigate(projectFolderHref(project.id, folder.id)))}
            menu={(item) => (
              <RowMenu
                label={`${fullName(item)} 的操作`}
                entries={menuEntries(currentUser, item.area, item, (action) =>
                  item.kind === 'folder' && action === 'delete'
                    ? denialReason(canDeleteFolder(currentUser, items, item))
                    : availability(item, action),
                ).map(locked)}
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

      <FileDialogs
        dialog={dialog}
        setDialog={setDialog}
        onDone={setNotice}
        area={area}
        parentId={parentId}
        locationLabel={`${projectStorageLocation(project).label} / ${path.length > 0 ? path.map(fullName).join(' / ') : '根目錄'}`}
        user={currentUser}
        onDownload={(item, format) => void runDownload(item, format)}
        onPrint={(item) => void runPrint(item)}
      />
      {creating === 'upload' && (
        <UploadFilesDialog project={project} user={currentUser} onClose={() => setCreating(null)} onDone={setNotice} />
      )}
      {creating === 'document' && (
        <NewDocumentDialog project={project} user={currentUser} onClose={() => setCreating(null)} onDone={setNotice} />
      )}
    </div>
  )
}
