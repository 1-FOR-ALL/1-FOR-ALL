import { useState } from 'react'
import { Button } from '../../../components/ui/Button'
import { TabDialog as Dialog } from './TabDialog'
import { TextField } from '../../../components/ui/TextField'
import { fullName } from '../domain/format'
import type { FileItem } from '../domain/types'
import { renameItem } from '../store/actions'
import { useSubmitting } from './useSubmitting'

/** 重新命名（設計稿 5-3）：副檔名固定在欄位旁、不可修改 */
export function RenameDialog({
  item,
  userId,
  onClose,
  onRenamed,
  onSaveFailed,
}: {
  item: FileItem
  /** 改名的人：專案檔案區會用專案目前的成員再檢查一次 */
  userId: number
  onClose: () => void
  onRenamed: (renamed: FileItem) => void
  onSaveFailed: (message: string) => void
}) {
  const [name, setName] = useState(item.name)
  const [error, setError] = useState<string | null>(null)
  const isFolder = item.kind === 'folder'

  const [submitting, run] = useSubmitting()
  const submit = () =>
    run(async () => {
      const result = await renameItem(item.id, name, userId)
      if (result.ok) return onRenamed(result.value)
      if (result.saveFailed) return onSaveFailed(result.error)
      setError(result.error)
    })

  return (
    <Dialog
      title="重新命名"
      width={560}
      onClose={onClose}
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>
            取消
          </Button>
          <Button disabled={submitting} onClick={submit}>
            確定
          </Button>
        </>
      }
    >
      <p className="text-[13px] leading-5 text-ink-2">
        {isFolder ? '原名稱' : '原檔名'}：{fullName(item)}
      </p>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          void submit()
        }}
        className="flex items-start gap-2"
      >
        <TextField
          label={isFolder ? '資料夾名稱 *' : '檔案名稱 *'}
          value={name}
          autoFocus
          className="flex-1"
          onChange={(event) => {
            setName(event.target.value)
            setError(null)
          }}
          error={error ?? undefined}
          hint={isFolder ? undefined : '副檔名不可修改'}
        />
        {!isFolder && item.ext && (
          <span className="mt-5 flex h-9 items-center rounded border border-line bg-paper-soft px-3 font-mono text-[13px] text-ink-2">
            {item.ext}
          </span>
        )}
      </form>
    </Dialog>
  )
}
