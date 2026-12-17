import { useState } from 'react'
import { Button } from '../../../components/ui/Button'
import { TabDialog as Dialog } from './TabDialog'
import { TextField } from '../../../components/ui/TextField'
import type { FileArea, FileItem } from '../domain/types'
import { createFolder } from '../store/actions'
import { useSubmitting } from './useSubmitting'

/** 新增資料夾（設計稿 7、7-1） */
export function NewFolderDialog({
  area,
  parentId,
  locationLabel,
  userId,
  onClose,
  onCreated,
  onSaveFailed,
}: {
  area: FileArea
  parentId: string | null
  /** 「個人檔案區 / 根目錄」 */
  locationLabel: string
  userId: number
  onClose: () => void
  onCreated: (folder: FileItem) => void
  onSaveFailed: (message: string) => void
}) {
  const [name, setName] = useState('')
  const [error, setError] = useState<string | null>(null)

  const [submitting, run] = useSubmitting()
  const submit = () =>
    run(async () => {
      const result = await createFolder(area, parentId, name, userId)
      if (result.ok) return onCreated(result.value)
      if (result.saveFailed) return onSaveFailed(result.error)
      setError(result.error)
    })

  return (
    <Dialog
      title="新增資料夾"
      width={560}
      onClose={onClose}
      actions={
        <>
          <Button variant="secondary" onClick={onClose}>
            取消
          </Button>
          <Button disabled={submitting} onClick={submit}>
            建立
          </Button>
        </>
      }
    >
      <p className="text-[13px] leading-5 text-ink-2">建立在：{locationLabel}</p>
      <form
        onSubmit={(event) => {
          event.preventDefault()
          void submit()
        }}
      >
        <TextField
          label="資料夾名稱 *"
          value={name}
          autoFocus
          onChange={(event) => {
            setName(event.target.value)
            setError(null)
          }}
          error={error ?? undefined}
          hint={error ? undefined : '同一層不可重名，可在資料夾內再建立子資料夾。'}
        />
      </form>
    </Dialog>
  )
}
