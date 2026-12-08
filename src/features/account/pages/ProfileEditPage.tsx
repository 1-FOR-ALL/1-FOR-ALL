import { useRef, useState, type ChangeEvent } from 'react'
import { useNavigate } from 'react-router'
import { useCurrentUser } from '../../../auth/currentUserContext'
import { Button } from '../../../components/ui/Button'
import { Dialog } from '../../../components/ui/Dialog'
import { TextField } from '../../../components/ui/TextField'
import { AvatarCropDialog } from '../components/AvatarCropDialog'
import { Avatar, Card, ErrorBanner, Page } from '../components/ui'
import { AccountStorageError, type StoredAccount } from '../data/accountStore'
import { useAccount } from '../data/useAccount'
import { departmentText } from '../profileText'
import { accountPaths } from '../routes'
import { useIsActiveTab } from '../tabs/activeTab'
import { avatarFileError, formatMegabytes, normalizePhone, validateEmail, type FieldResult } from '../validation'

/** 頭像在這次編輯中的狀態：沒動、已移除、選了新圖（按儲存才生效） */
type PendingAvatar = { kind: 'unchanged' } | { kind: 'removed' } | { kind: 'selected'; dataUrl: string; fileName: string; size: number }

interface FieldErrors {
  email?: string
  phone?: string
}

type SavedDialog = 'avatar' | 'data' | null

/** 開啟時的值用同樣規則整理後再比較（例如電話補上連字號），格式不合時直接用原值 */
const normalized = (result: FieldResult<string>, raw: string) => (result.ok ? result.value : raw)

/** 編輯資料：人資維護的四欄唯讀；Email、電話可改；頭像上傳、裁切、移除 */
export function ProfileEditPage() {
  const navigate = useNavigate()
  const active = useIsActiveTab()
  const { currentUser } = useCurrentUser()
  const { account, update } = useAccount(currentUser.id)
  const fileInput = useRef<HTMLInputElement>(null)

  const [email, setEmail] = useState(account.email)
  const [phone, setPhone] = useState(account.phone)
  // 開啟（或上次儲存）時的值：儲存時只送出和它不同的欄位，避免用表單上的舊值蓋掉其他分頁剛存的修改
  const [baseline, setBaseline] = useState({ email: account.email, phone: account.phone })
  const [errors, setErrors] = useState<FieldErrors>({})
  const [pending, setPending] = useState<PendingAvatar>({ kind: 'unchanged' })
  const [fileError, setFileError] = useState<string | null>(null)
  const [cropFile, setCropFile] = useState<File | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [saved, setSaved] = useState<SavedDialog>(null)

  const shownAvatar = pending.kind === 'selected' ? pending.dataUrl : pending.kind === 'removed' ? null : account.avatar
  const errorCount = Object.values(errors).filter(Boolean).length

  const pickFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    event.target.value = ''
    if (!file) return
    const error = avatarFileError(file)
    setFileError(error)
    if (!error) setCropFile(file)
  }

  const cropFailed = () => {
    if (cropFile) setFileError(avatarFileError({ name: cropFile.name, type: '', size: cropFile.size }))
    setCropFile(null)
  }

  const save = () => {
    const emailResult = validateEmail(email)
    const phoneResult = normalizePhone(phone)
    const nextErrors: FieldErrors = {
      email: emailResult.ok ? undefined : emailResult.error,
      phone: phoneResult.ok ? undefined : phoneResult.error,
    }
    setErrors(nextErrors)
    if (!emailResult.ok || !phoneResult.ok) return

    const patch: StoredAccount = {}
    if (emailResult.value !== normalized(validateEmail(baseline.email), baseline.email)) patch.email = emailResult.value
    if (phoneResult.value !== normalized(normalizePhone(baseline.phone), baseline.phone)) patch.phone = phoneResult.value
    if (pending.kind === 'selected') patch.avatar = pending.dataUrl
    if (pending.kind === 'removed') patch.avatar = null
    try {
      update(patch)
    } catch (error) {
      if (error instanceof AccountStorageError) {
        setSaveError(error.message)
        return
      }
      throw error
    }
    setSaveError(null)
    setEmail(emailResult.value)
    setPhone(phoneResult.value)
    setBaseline({ email: emailResult.value, phone: phoneResult.value })
    setSaved(pending.kind === 'unchanged' ? 'data' : 'avatar')
  }

  const avatarNote =
    pending.kind === 'selected'
      ? `已選擇 ${pending.fileName}（${formatMegabytes(pending.size)}），按「儲存」後生效`
      : '支援 JPG / PNG，檔案大小 2MB 以內'

  return (
    <Page title="編輯資料">
      <Card className="flex flex-col gap-6">
        <div className="flex items-center gap-6">
          <Avatar name={currentUser.name} src={shownAvatar} size={80} />
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <Button variant="secondary" onClick={() => fileInput.current?.click()}>
                {shownAvatar ? '更換頭像' : '上傳頭像'}
              </Button>
              {shownAvatar && (
                <Button variant="text" onClick={() => setPending({ kind: 'removed' })}>
                  移除
                </Button>
              )}
              <input
                ref={fileInput}
                type="file"
                accept="image/jpeg,image/png"
                className="hidden"
                aria-label="選擇頭像檔案"
                onChange={pickFile}
              />
            </div>
            <p className="text-[13px] leading-5 text-ink-2">{avatarNote}</p>
          </div>
        </div>
        {fileError && <ErrorBanner title="錯誤" message={fileError} />}

        <div className="flex flex-col gap-3 border-t border-line pt-6">
          <p className="text-[13px] leading-5 text-ink-2">以下資料由人資部門維護，如需修改請聯絡人資</p>
          <dl className="grid grid-cols-4 gap-6">
            {(
              [
                ['姓名', currentUser.name],
                ['員工編號', account.employeeNo],
                ['部門', departmentText(currentUser)],
                ['職稱', account.jobTitle || '—'],
              ] as const
            ).map(([label, value]) => (
              <div key={label} className="flex flex-col gap-1">
                <dt className="text-[12px] leading-4 font-bold text-ink-2">{label}</dt>
                <dd className="text-[15px] leading-6">{value}</dd>
              </div>
            ))}
          </dl>
        </div>

        <div className="grid grid-cols-2 gap-6 border-t border-line pt-6">
          <TextField
            label="Email *"
            value={email}
            error={errors.email}
            hint="格式：name@company.com"
            onChange={(event) => {
              setEmail(event.target.value)
              setErrors((current) => ({ ...current, email: undefined }))
            }}
          />
          <TextField
            label="電話 *"
            value={phone}
            error={errors.phone}
            hint="格式：10 碼數字，例：0912345678"
            onChange={(event) => {
              setPhone(event.target.value)
              setErrors((current) => ({ ...current, phone: undefined }))
            }}
          />
        </div>

        {errorCount > 0 && <ErrorBanner title={`有 ${errorCount} 個欄位格式不符`} message="請依欄位下方提示修正後再按「儲存」" />}
        {saveError && <ErrorBanner title="儲存失敗" message={saveError} />}

        <div className="flex justify-end gap-2">
          <Button variant="secondary" className="h-11 px-4" onClick={() => navigate(accountPaths.profile)}>
            取消
          </Button>
          <Button className="h-11 px-4" onClick={save}>
            儲存
          </Button>
        </div>
      </Card>

      {active && cropFile && (
        <AvatarCropDialog
          file={cropFile}
          onCancel={() => setCropFile(null)}
          onError={cropFailed}
          onConfirm={(dataUrl) => {
            setPending({ kind: 'selected', dataUrl, fileName: cropFile.name, size: cropFile.size })
            setFileError(null)
            setCropFile(null)
          }}
        />
      )}

      {active && saved && (
        <Dialog
          title={saved === 'avatar' ? '頭像已更新' : '資料已更新'}
          actions={<Button onClick={() => navigate(accountPaths.profile)}>返回個人資訊頁</Button>}
        >
          <p className="text-[15px] leading-6">{saved === 'avatar' ? '新頭像已套用至個人資訊與帳號資訊。' : '您的個人資訊已成功儲存。'}</p>
        </Dialog>
      )}
    </Page>
  )
}
