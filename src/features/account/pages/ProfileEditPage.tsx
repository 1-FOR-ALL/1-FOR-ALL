import { useRef, useState, type ChangeEvent } from 'react'
import { useNavigate } from 'react-router'
import { useCurrentUser } from '../../../auth/currentUserContext'
import { Button } from '../../../components/ui/Button'
import { Dialog } from '../../../components/ui/Dialog'
import { TextField } from '../../../components/ui/TextField'
import { ApiError, isApiEnabled } from '../../../lib/api/client'
import { AvatarCropDialog } from '../components/AvatarCropDialog'
import { ProfileStatus } from '../components/ProfileStatus'
import { Avatar, Card, ErrorBanner, Page } from '../components/ui'
import { AccountStorageError, type StoredAccount } from '../data/accountStore'
import { useAccount } from '../data/useAccount'
import { removeAvatar, updatePhone, uploadAvatar } from '../data/profileApi'
import { profileOf, readProfileOwner, useProfile } from '../data/useProfile'
import { departmentText } from '../profileText'
import { accountPaths } from '../routes'
import { useIsActiveTab } from '../tabs/activeTab'
import { BACKEND_PHONE_FORMAT_ERROR, avatarFileError, formatMegabytes, validateBackendPhone, validatePhone } from '../validation'

/** 頭像在這次編輯中的狀態：沒動、已移除、選了新圖（按儲存才生效） */
type PendingAvatar = { kind: 'unchanged' } | { kind: 'removed' } | { kind: 'selected'; dataUrl: string; fileName: string; size: number }

interface FieldErrors {
  phone?: string
}

type SavedDialog = 'avatar' | 'data' | null

const UNKNOWN_RESULT = '無法確認是否已儲存，請重新載入確認，或再按一次「儲存」'
const SIGN_IN_UNCONFIRMED = '暫時無法確認登入狀態，請稍後再按一次「儲存」'
const PHONE_SAVED_AVATAR_NOT_SENT = '電話已儲存，頭像尚未送出。請稍後再按一次「儲存」'

/**
 * 後端寫入失敗的提示；401 回傳 null（交給共用的登入流程）。
 * 電話的 400 不在這裡處理（顯示在電話欄位下方）。
 */
function saveErrorMessage(error: unknown, part: 'phone' | 'avatar'): string | null {
  if (!(error instanceof ApiError)) return '伺服器暫時無法儲存，請稍後再試'
  if (error.status === 401) return null
  // 連不上、逾時、回應格式不正確：不知道後端有沒有收到；三支 API 重送結果都相同，可以直接再按一次
  if (error.status === 0) return UNKNOWN_RESULT
  if (error.status === 403 && error.code === 'PASSWORD_CHANGE_REQUIRED') return '請先變更密碼後再修改資料'
  if (part === 'avatar') {
    if (error.status === 413) return '頭像檔案超過 2MB'
    if (error.status === 415) return '頭像只支援 JPG / PNG'
    if (error.status === 400) return '頭像檔案無法上傳，請重新選擇'
  }
  return '伺服器暫時無法儲存，請稍後再試'
}

/**
 * 編輯資料：姓名、員工編號、部門、職稱、Email 唯讀（Email 是登入帳號，只能由人員帳號後臺修改）；
 * 電話選填可改；頭像上傳、裁切、移除。
 * 後端模式：員工編號、職稱、Email、電話、頭像來自後端（GET /api/auth/me）；電話（09XX-XXX-XXX）與頭像存到後端，
 * 先送電話、成功後再送頭像，部分失敗時保留還沒存的部分
 */
export function ProfileEditPage() {
  const navigate = useNavigate()
  const active = useIsActiveTab()
  const { currentUser } = useCurrentUser()
  const { account, update } = useAccount(currentUser.id)
  const api = isApiEnabled()
  const view = useProfile(currentUser.id)
  const profile = profileOf(view)
  const fileInput = useRef<HTMLInputElement>(null)

  const [phone, setPhone] = useState(account.phone)
  // 開啟（或上次儲存）時的電話：沒改就不送出，避免用表單上的舊值蓋掉其他分頁剛存的修改
  const [baselinePhone, setBaselinePhone] = useState(account.phone)
  const [errors, setErrors] = useState<FieldErrors>({})
  const [pending, setPending] = useState<PendingAvatar>({ kind: 'unchanged' })
  const [fileError, setFileError] = useState<string | null>(null)
  const [cropFile, setCropFile] = useState<File | null>(null)
  const [saveError, setSaveError] = useState<string | null>(null)
  const [saved, setSaved] = useState<SavedDialog>(null)
  // 後端模式：電話欄位的內容；null 表示還沒改過，顯示後端的值（個人資料讀到後才有）
  const [apiPhoneInput, setApiPhoneInput] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const savingRef = useRef(false)

  const apiPhone = apiPhoneInput ?? profile?.phone ?? ''
  const shownAvatar = pending.kind === 'selected' ? pending.dataUrl : pending.kind === 'removed' ? null : (profile?.avatarUrl ?? null)
  // 後端模式：欄位和後端的電話一字不差時不檢查格式（後端既有的電話可能不是 09XX-XXX-XXX，只換頭像時不該被擋）；null 表示沒改
  const apiPhoneResult = profile !== undefined && apiPhone.trim() !== profile.phone ? validateBackendPhone(apiPhone) : null
  // 換成要送出的寫法後才比較：同一個號碼的另一種寫法（例如沒有連字號）不算改過
  const apiPhoneChanged =
    profile !== undefined && apiPhoneResult !== null && (!apiPhoneResult.ok || (apiPhoneResult.value ?? '') !== profile.phone)
  // 後端模式：個人資料讀到、且電話或頭像有變動時才能儲存（基準值是共用的個人資料，儲存成功後跟著更新）
  const apiCanSave = profile !== undefined && !saving && (apiPhoneChanged || pending.kind !== 'unchanged')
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

  /** 後端模式的儲存：先送電話、成功後再送頭像；寫入成功的部分更新共用的個人資料 */
  const saveToBackend = async () => {
    if (savingRef.current || !profile) return
    const phoneResult = apiPhoneResult
    setErrors({ phone: phoneResult && !phoneResult.ok ? phoneResult.error : undefined })
    if (phoneResult && !phoneResult.ok) return
    const phoneChanged = apiPhoneChanged
    const phoneValue = phoneResult?.value ?? null
    const avatar = pending
    // 按下儲存時的登入者與憑證：要和這個畫面讀資料用的一致；之後每一步都確認沒有換人、換憑證或登出
    const start = readProfileOwner()
    // 暫時讀不到登入狀態：不送出，但要說明，保留所有修改讓使用者再按一次
    if (start.status === 'unknown') {
      setSaveError(SIGN_IN_UNCONFIRMED)
      return
    }
    if (start.status !== 'known' || start.key !== view.ownerKey) return
    const owner = start.key
    // 寫入前要確實讀到同一個登入者與憑證
    const sameOwner = () => {
      const now = readProfileOwner()
      return now.status === 'known' && now.key === owner
    }
    // 確定已換人、換憑證或登出：不顯示結果，避免新的登入者看到前一個人的結果；只是暫時讀不到時照常顯示
    const ownerChanged = () => {
      const now = readProfileOwner()
      return now.status === 'none' || (now.status === 'known' && now.key !== owner)
    }
    // 寫入結果要套用到送出時的登入者（換人後才回來的結果不套用）
    const applyProfile = view.update
    savingRef.current = true
    setSaving(true)
    setSaveError(null)
    let phoneSaved = false
    try {
      if (phoneChanged) {
        try {
          applyProfile(await updatePhone(phoneValue))
        } catch (error) {
          if (ownerChanged()) return
          if (error instanceof ApiError && error.status === 400) setErrors({ phone: BACKEND_PHONE_FORMAT_ERROR })
          else setSaveError(saveErrorMessage(error, 'phone'))
          return
        }
        phoneSaved = true
        setApiPhoneInput(null)
      }
      // 頭像 API 送出時用的是當下的憑證：換人、換憑證、登出或讀不到登入狀態時不送，避免改到別人的頭像
      if (avatar.kind !== 'unchanged' && !sameOwner()) {
        // 只是暫時讀不到：說明頭像還沒送出，保留選好的頭像；電話已是新的基準值，下次只送頭像
        if (!ownerChanged()) setSaveError(phoneSaved ? PHONE_SAVED_AVATAR_NOT_SENT : SIGN_IN_UNCONFIRMED)
        return
      }
      try {
        if (avatar.kind === 'selected') applyProfile({ avatarUrl: await uploadAvatar(avatar.dataUrl) })
        if (avatar.kind === 'removed') {
          await removeAvatar()
          applyProfile({ avatarUrl: null })
        }
      } catch (error) {
        if (ownerChanged()) return
        const message = saveErrorMessage(error, 'avatar')
        if (message && phoneSaved) {
          // 結果不明時不能說「沒有儲存」
          setSaveError(message === UNKNOWN_RESULT ? `電話已儲存，頭像${UNKNOWN_RESULT}` : `電話已儲存，頭像沒有儲存：${message}`)
        } else setSaveError(message)
        return
      }
      if (ownerChanged()) return
      setApiPhoneInput(null)
      setPending({ kind: 'unchanged' })
      setSaved(avatar.kind === 'unchanged' ? 'data' : 'avatar')
    } finally {
      savingRef.current = false
      setSaving(false)
    }
  }

  const save = () => {
    if (api) {
      void saveToBackend()
      return
    }
    const phoneResult = validatePhone(phone)
    setErrors({ phone: phoneResult.ok ? undefined : phoneResult.error })
    if (!phoneResult.ok) return
    const savedPhone = phoneResult.value

    const patch: StoredAccount = {}
    if (savedPhone !== baselinePhone.trim()) patch.phone = savedPhone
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
    setPhone(savedPhone)
    setBaselinePhone(savedPhone)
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
          <Avatar name={currentUser.name} src={shownAvatar} size={80} onError={view.reportAvatarError} onLoad={view.reportAvatarLoad} />
          <div className="flex flex-col gap-2">
            <div className="flex items-center gap-2">
              <Button variant="secondary" disabled={saving} onClick={() => fileInput.current?.click()}>
                {shownAvatar ? '更換頭像' : '上傳頭像'}
              </Button>
              {shownAvatar && (
                <Button variant="text" disabled={saving} onClick={() => setPending({ kind: 'removed' })}>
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
          <ProfileStatus view={view} onRetry={view.retry} />
          {profile && (
            <dl className="grid grid-cols-4 gap-6">
              {(
                [
                  ['姓名', currentUser.name],
                  ['員工編號', profile.employeeNo],
                  ['部門', departmentText(currentUser)],
                  ['職稱', profile.jobTitle || '—'],
                ] as const
              ).map(([label, value]) => (
                <div key={label} className="flex min-w-0 flex-col gap-1">
                  <dt className="text-[12px] leading-4 font-bold text-ink-2">{label}</dt>
                  <dd className="text-[15px] leading-6 wrap-anywhere">{value}</dd>
                </div>
              ))}
              {/* Email 較長，獨占一列，不擠在四欄的其中一欄 */}
              <div className="col-span-4 flex min-w-0 flex-col gap-1">
                <dt className="text-[12px] leading-4 font-bold text-ink-2">Email</dt>
                <dd className="text-[15px] leading-6 wrap-anywhere">{profile.email || '—'}</dd>
              </div>
            </dl>
          )}
        </div>

        {/* 後端模式：個人資料讀到後才顯示（才知道目前的電話） */}
        {(!api || profile) && (
          <div className="grid grid-cols-2 gap-6 border-t border-line pt-6">
            <TextField
              label="電話"
              value={api ? apiPhone : phone}
              error={errors.phone}
              hint={api ? '選填，格式為 09XX-XXX-XXX' : '選填，只能包含數字、空白與 - +'}
              disabled={saving}
              onChange={(event) => {
                if (api) setApiPhoneInput(event.target.value)
                else setPhone(event.target.value)
                setErrors((current) => ({ ...current, phone: undefined }))
              }}
            />
          </div>
        )}

        {errorCount > 0 && <ErrorBanner title={`有 ${errorCount} 個欄位格式不符`} message="請依欄位下方提示修正後再按「儲存」" />}
        {saveError && <ErrorBanner title="儲存失敗" message={saveError} />}

        <div className="flex justify-end gap-2">
          <Button variant="secondary" className="h-11 px-4" disabled={saving} onClick={() => navigate(accountPaths.profile)}>
            取消
          </Button>
          <Button className="h-11 px-4" disabled={api && !apiCanSave} onClick={save}>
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
